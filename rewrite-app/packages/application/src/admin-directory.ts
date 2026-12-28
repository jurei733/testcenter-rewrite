import type { AdminPasswordPolicy } from "@testcenter-rewrite-app/contracts";
import type { AdminAuditEvent, AdminRoleAssignment, AdminUser } from "@testcenter-rewrite-app/domain";
import {
  listAdminRoleAssignmentsForUser,
  requireActiveAdminSession,
  resolveAdminAccessFailureReason,
  resolveAdminAccessValidUntil
} from "./admin-access.js";
import type { AdminSessionReader } from "./admin-access.js";
import type { AdminAudit } from "./admin-audit.js";
import {
  canManageAdminUser,
  hasExclusiveDelegatedTarget,
  requireAdminDelegationScope,
  requireAdminManagementRole,
  requireDelegatedAdminRead,
  requireDelegatedAdminReadTarget,
  requireManageableAdminUser
} from "./admin-delegation.js";
import {
  createAdminUserDirectoryItem,
  requireAdminUser,
  summarizeAdminRoleAssignment
} from "./admin-directory-items.js";
import {
  normalizeAdminAccessWindow,
  normalizeAdminCustomTexts,
  normalizeAdminDisplayName,
  normalizeAdminUserStatus,
  normalizeAdminUsername,
  resolveAdminUserAccessStatus
} from "./admin-input.js";
import {
  hashAdminPassword,
  requireAdminPassword,
  requireAdminPasswordConfirmation
} from "./admin-password.js";
import {
  isSameAdminRoleScope,
  normalizeAdminRoleAssignmentInputs,
  resolveAdminRoleScope
} from "./admin-role-input.js";
import type { ResolvedAdminRoleScope } from "./admin-role-input.js";
import { resolveAdminSessionStatus } from "./admin-session.js";
import { scopedDelegatedAdminAuditEvent } from "./delegated-admin-audit.js";
import { FirstSliceError } from "./first-slice-error.js";
import type { AdminDirectoryPort } from "./ports/administration-contracts.js";
import type { FirstSliceRepository } from "./ports/repository-contracts.js";

type AdminDirectoryDependencies = {
  repository: AdminSessionReader & Pick<FirstSliceRepository,
    | "deleteAdminRoleAssignment"
    | "deleteAdminUser"
    | "getAdminUserByUsername"
    | "getTenantByKey"
    | "getWorkspaceByScope"
    | "getWorkspaceByWorkspaceKey"
    | "listAdminAuditEvents"
    | "listAdminSessions"
    | "listAdminUsers"
    | "saveAdminRoleAssignment"
    | "saveAdminSession"
    | "saveAdminUser"
  >;
  now: () => string;
  idGenerator: () => string;

  configuredAdminPasswordPolicy: AdminPasswordPolicy;
  recordAdminAuditEvent: AdminAudit["recordAdminAuditEvent"];
};

export function createAdminDirectory(dependencies: AdminDirectoryDependencies): AdminDirectoryPort {
  const {
    repository,
    now,
    idGenerator,
    configuredAdminPasswordPolicy,
    recordAdminAuditEvent
  } = dependencies;

  return {
    async listAdminUsers(input) {
      const currentSession = await requireActiveAdminSession(
        repository,
        input.sessionToken,
        now(),
        { enforceAccessWindow: !!input.delegatedWorkspace }
      );
      requireAdminManagementRole(currentSession.roleAssignments);
      if (input.delegatedWorkspace) {
        await requireDelegatedAdminRead(repository, currentSession, input.delegatedWorkspace);
      }
      const usernameFilter = input.username?.trim().toLowerCase() || undefined;
      const accessStatusTimestamp = now();
      const limit = Math.max(1, Math.min(input.limit ?? 100, 500));
      const tenantFilterKey = input.tenantKey?.trim() || undefined;
      const workspaceFilterKey = input.workspaceKey?.trim() || undefined;
      const tenantFilter = tenantFilterKey
        ? await repository.getTenantByKey(tenantFilterKey)
        : null;
      if (tenantFilterKey && !tenantFilter) {
        return [];
      }
      const workspaceFilter = workspaceFilterKey
        ? tenantFilterKey
          ? await repository.getWorkspaceByScope(
              tenantFilterKey,
              workspaceFilterKey
            )
          : await repository.getWorkspaceByWorkspaceKey(workspaceFilterKey)
        : null;
      if (workspaceFilterKey && !workspaceFilter) {
        return [];
      }

      const adminUsers = (await repository.listAdminUsers()).sort(
        (left, right) =>
          left.createdAt.localeCompare(right.createdAt) ||
          left.username.localeCompare(right.username)
      );

      const directoryItems = await Promise.all(
        adminUsers.map(async adminUser => ({
          adminUser,
          roleAssignments: await listAdminRoleAssignmentsForUser(
            repository,
            adminUser.adminUserId
          )
        }))
      );

      const delegated = input.delegatedWorkspace && await requireDelegatedAdminRead(repository,
        await requireActiveAdminSession(repository, input.sessionToken, now(), { enforceAccessWindow: true }), input.delegatedWorkspace);
      return directoryItems
        .filter(item => {
          const accessStatus = resolveAdminUserAccessStatus(
            item.adminUser,
            accessStatusTimestamp
          );
          return (
            (delegated ? hasExclusiveDelegatedTarget(delegated, item.adminUser.adminUserId, item.roleAssignments)
              : item.adminUser.adminUserId === currentSession.adminUser.adminUserId ||
                canManageAdminUser(currentSession.roleAssignments, item.roleAssignments)) &&
            (!usernameFilter || item.adminUser.username.includes(usernameFilter)) &&
            (!input.status || item.adminUser.status === input.status) &&
            (!input.accessStatus || accessStatus === input.accessStatus) &&
            (input.passwordChangeRequired === undefined ||
              item.adminUser.passwordChangeRequired ===
                input.passwordChangeRequired) &&
            (!input.role ||
              item.roleAssignments.some(
                roleAssignment => roleAssignment.role === input.role
              )) &&
            (!tenantFilter ||
              item.roleAssignments.some(
                roleAssignment => roleAssignment.tenantId === tenantFilter.tenantId
              )) &&
            (!workspaceFilter ||
              item.roleAssignments.some(
                roleAssignment =>
                  roleAssignment.workspaceId === workspaceFilter.workspaceId
              ))
          );
        })
        .slice(0, limit);
    },
    async createAdminUser(input) {
      const currentSession = await requireActiveAdminSession(
        repository,
        input.sessionToken,
        now()
      );
      requireAdminManagementRole(currentSession.roleAssignments);

      const username = normalizeAdminUsername(input.username);
      const existingAdminUser = await repository.getAdminUserByUsername(username);
      if (existingAdminUser) {
        throw new FirstSliceError(
          409,
          "admin_username_conflict",
          `Admin username '${username}' already exists.`
        );
      }

      const password = requireAdminPassword(
        input.password,
        configuredAdminPasswordPolicy
      );
      const timestamp = now();
      const accessWindow = normalizeAdminAccessWindow(input);
      const adminUser: AdminUser = {
        adminUserId: idGenerator(),
        username,
        displayName: normalizeAdminDisplayName(input.displayName, username),
        passwordHash: hashAdminPassword(password),
        passwordChangeRequired: true,
        status: "active",
        customTexts: normalizeAdminCustomTexts(input.customTexts),
        ...accessWindow,
        firstSignedInAt: null,
        createdAt: timestamp
      };
      const requestedRoleAssignments = normalizeAdminRoleAssignmentInputs(
        input.roleAssignments
      );
      if (
        requestedRoleAssignments.length === 0 &&
        !currentSession.roleAssignments.some(
          roleAssignment => roleAssignment.role === "platform_admin"
        )
      ) {
        throw new FirstSliceError(
          403,
          "admin_delegation_scope_required",
          "Delegated admins must create users with at least one manageable role assignment."
        );
      }

      const resolvedRoleScopes: ResolvedAdminRoleScope[] = [];
      for (const requestedRoleAssignment of requestedRoleAssignments) {
        const scope = await resolveAdminRoleScope(repository, requestedRoleAssignment);
        requireAdminDelegationScope(currentSession.roleAssignments, scope);
        if (
          resolvedRoleScopes.some(existingScope =>
            existingScope.role === scope.role &&
            existingScope.tenantId === scope.tenantId &&
            existingScope.workspaceId === scope.workspaceId &&
            existingScope.groupKey === scope.groupKey
          )
        ) {
          continue;
        }
        resolvedRoleScopes.push(scope);
      }

      if (
        resolvedRoleScopes.some(scope => scope.role === "platform_admin")
      ) {
        requireAdminPasswordConfirmation(
          currentSession.adminUser,
          input.confirmationPassword
        );
      }

      await repository.saveAdminUser(adminUser);

      const savedRoleAssignments: AdminRoleAssignment[] = [];
      for (const scope of resolvedRoleScopes) {
        const roleAssignment: AdminRoleAssignment = {
          roleAssignmentId: idGenerator(),
          adminUserId: adminUser.adminUserId,
          role: scope.role,
          accessMode: scope.accessMode,
          tenantId: scope.tenantId,
          workspaceId: scope.workspaceId,
          groupKey: scope.groupKey,
          monitorProfiles: scope.monitorProfiles,
          monitorBookletVisibility: scope.monitorBookletVisibility,
          createdAt: timestamp
        };
        await repository.saveAdminRoleAssignment(roleAssignment);
        savedRoleAssignments.push(roleAssignment);
      }

      const directoryItem = await createAdminUserDirectoryItem(repository, adminUser);
      await recordAdminAuditEvent({
        eventType: "admin_user_created",
        actorAdminUserId: currentSession.adminUser.adminUserId,
        subjectAdminUserId: adminUser.adminUserId,
        summary: `Admin '${currentSession.adminUser.username}' created user '${adminUser.username}'.`,
        details: {
          username: adminUser.username,
          displayName: adminUser.displayName,
          status: adminUser.status,
          validFrom: adminUser.validFrom,
          validTo: adminUser.validTo,
          validForMinutes: adminUser.validForMinutes,
          customTextCount: Object.keys(adminUser.customTexts).length,
          platformRoleStepUpConfirmed: resolvedRoleScopes.some(
            scope => scope.role === "platform_admin"
          ),
          roleAssignments: savedRoleAssignments.map(summarizeAdminRoleAssignment)
        }
      });

      return directoryItem;
    },
    async updateAdminUser(input) {
      const currentSession = await requireActiveAdminSession(
        repository,
        input.sessionToken,
        now()
      );
      requireAdminManagementRole(currentSession.roleAssignments);

      const adminUser = await requireAdminUser(repository, input.adminUserId);
      const targetRoleAssignments = await listAdminRoleAssignmentsForUser(
        repository,
        adminUser.adminUserId
      );
      if (adminUser.adminUserId !== currentSession.adminUser.adminUserId) {
        requireManageableAdminUser(
          currentSession.roleAssignments,
          targetRoleAssignments
        );
      }
      const nextStatus =
        input.status === undefined
          ? adminUser.status
          : normalizeAdminUserStatus(input.status);
      const accessWindowUpdateRequested =
        input.validFrom !== undefined ||
        input.validTo !== undefined ||
        input.validForMinutes !== undefined;
      const nextAccessWindow = accessWindowUpdateRequested
        ? normalizeAdminAccessWindow({
            validFrom:
              input.validFrom === undefined
                ? adminUser.validFrom
                : input.validFrom,
            validTo:
              input.validTo === undefined ? adminUser.validTo : input.validTo,
            validForMinutes:
              input.validForMinutes === undefined
                ? adminUser.validForMinutes
                : input.validForMinutes
          })
        : {
            validFrom: adminUser.validFrom,
            validTo: adminUser.validTo,
            validForMinutes: adminUser.validForMinutes
          };
      if (
        nextStatus === "disabled" &&
        adminUser.adminUserId === currentSession.adminUser.adminUserId
      ) {
        throw new FirstSliceError(
          409,
          "admin_self_disable_forbidden",
          "The active admin user cannot disable their own account."
        );
      }

      const updatedAdminUser: AdminUser = {
        ...adminUser,
        displayName:
          input.displayName === undefined
            ? adminUser.displayName
            : normalizeAdminDisplayName(input.displayName, adminUser.username),
        status: nextStatus,
        customTexts:
          input.customTexts === undefined
            ? adminUser.customTexts
            : normalizeAdminCustomTexts(input.customTexts),
        ...nextAccessWindow
      };
      const changedCustomTextKeys = [
        ...new Set([
          ...Object.keys(adminUser.customTexts),
          ...Object.keys(updatedAdminUser.customTexts)
        ])
      ].filter(
        key =>
          adminUser.customTexts[key] !== updatedAdminUser.customTexts[key]
      );
      await repository.saveAdminUser(updatedAdminUser);

      const revokedSessionIds: string[] = [];
      const shortenedSessionIds: string[] = [];
      const accessWindowChanged =
        adminUser.validFrom !== updatedAdminUser.validFrom ||
        adminUser.validTo !== updatedAdminUser.validTo ||
        adminUser.validForMinutes !== updatedAdminUser.validForMinutes;
      if (nextStatus === "disabled" || accessWindowChanged) {
        const sessionBoundaryTimestamp = now();
        const accessFailureReason = accessWindowChanged
          ? resolveAdminAccessFailureReason(
              updatedAdminUser,
              sessionBoundaryTimestamp
            )
          : null;
        const accessValidUntil = accessWindowChanged
          ? resolveAdminAccessValidUntil(updatedAdminUser)
          : null;
        for (const adminSession of await repository.listAdminSessions()) {
          if (
            adminSession.adminUserId !== updatedAdminUser.adminUserId ||
            resolveAdminSessionStatus(
              adminSession,
              sessionBoundaryTimestamp
            ) !== "active"
          ) {
            continue;
          }
          if (nextStatus !== "disabled" && !accessFailureReason) {
            if (
              !accessValidUntil ||
              Date.parse(accessValidUntil) >= Date.parse(adminSession.expiresAt)
            ) {
              continue;
            }
            await repository.saveAdminSession({
              ...adminSession,
              expiresAt: accessValidUntil
            });
            shortenedSessionIds.push(adminSession.adminSessionId);
            continue;
          }
          await repository.saveAdminSession({
            ...adminSession,
            revokedAt: sessionBoundaryTimestamp
          });
          revokedSessionIds.push(adminSession.adminSessionId);
        }
      }

      const directoryItem = await createAdminUserDirectoryItem(
        repository,
        updatedAdminUser
      );
      await recordAdminAuditEvent({
        eventType: "admin_user_updated",
        actorAdminUserId: currentSession.adminUser.adminUserId,
        subjectAdminUserId: updatedAdminUser.adminUserId,
        summary: `Admin '${currentSession.adminUser.username}' updated user '${updatedAdminUser.username}'.`,
        details: {
          username: updatedAdminUser.username,
          previousDisplayName: adminUser.displayName,
          nextDisplayName: updatedAdminUser.displayName,
          previousStatus: adminUser.status,
          nextStatus: updatedAdminUser.status,
          previousCustomTextCount: Object.keys(adminUser.customTexts).length,
          nextCustomTextCount: Object.keys(updatedAdminUser.customTexts)
            .length,
          changedCustomTextKeys,
          previousValidFrom: adminUser.validFrom,
          nextValidFrom: updatedAdminUser.validFrom,
          previousValidTo: adminUser.validTo,
          nextValidTo: updatedAdminUser.validTo,
          previousValidForMinutes: adminUser.validForMinutes,
          nextValidForMinutes: updatedAdminUser.validForMinutes,
          revokedSessionCount: revokedSessionIds.length,
          revokedSessionIds,
          shortenedSessionCount: shortenedSessionIds.length,
          shortenedSessionIds
        }
      });

      return directoryItem;
    },
    async deleteAdminUser(input) {
      const currentSession = await requireActiveAdminSession(
        repository,
        input.sessionToken,
        now()
      );
      requireAdminManagementRole(currentSession.roleAssignments);

      const adminUser = await requireAdminUser(repository, input.adminUserId);
      if (adminUser.adminUserId === currentSession.adminUser.adminUserId) {
        throw new FirstSliceError(
          409,
          "admin_self_delete_forbidden",
          "The active admin user cannot delete their own account."
        );
      }
      const targetRoleAssignments = await listAdminRoleAssignmentsForUser(
        repository,
        adminUser.adminUserId
      );
      requireManageableAdminUser(
        currentSession.roleAssignments,
        targetRoleAssignments
      );

      requireAdminPasswordConfirmation(currentSession.adminUser, input.confirmationPassword);
      const deletion = await repository.deleteAdminUser(adminUser.adminUserId);
      await recordAdminAuditEvent({
        eventType: "admin_user_deleted",
        actorAdminUserId: currentSession.adminUser.adminUserId,
        subjectAdminUserId: adminUser.adminUserId,
        summary: `Admin '${currentSession.adminUser.username}' deleted user '${adminUser.username}'.`,
        details: {
          username: adminUser.username,
          displayName: adminUser.displayName,
          status: adminUser.status,
          roleAssignments: targetRoleAssignments.map(
            summarizeAdminRoleAssignment
          ),
          ...deletion
        }
      });

      return {
        adminUserId: adminUser.adminUserId,
        username: adminUser.username,
        ...deletion
      };
    },
    async resetAdminUserPassword(input) {
      const currentSession = await requireActiveAdminSession(
        repository,
        input.sessionToken,
        now()
      );
      requireAdminManagementRole(currentSession.roleAssignments);

      const adminUser = await requireAdminUser(repository, input.adminUserId);
      const targetRoleAssignments = await listAdminRoleAssignmentsForUser(
        repository,
        adminUser.adminUserId
      );
      if (adminUser.adminUserId !== currentSession.adminUser.adminUserId) {
        requireManageableAdminUser(
          currentSession.roleAssignments,
          targetRoleAssignments
        );
      }
      const password = requireAdminPassword(
        input.password,
        configuredAdminPasswordPolicy
      );
      const updatedAdminUser: AdminUser = {
        ...adminUser,
        passwordHash: hashAdminPassword(password),
        passwordChangeRequired:
          adminUser.adminUserId === currentSession.adminUser.adminUserId
            ? false
            : true
      };
      await repository.saveAdminUser(updatedAdminUser);

      const directoryItem = await createAdminUserDirectoryItem(
        repository,
        updatedAdminUser
      );
      await recordAdminAuditEvent({
        eventType: "admin_password_reset",
        actorAdminUserId: currentSession.adminUser.adminUserId,
        subjectAdminUserId: updatedAdminUser.adminUserId,
        summary: `Admin '${currentSession.adminUser.username}' reset password for '${updatedAdminUser.username}'.`,
        details: {
          username: updatedAdminUser.username,
          passwordChangeRequired: updatedAdminUser.passwordChangeRequired
        }
      });

      return directoryItem;
    },
    async assignAdminRole(input) {
      const currentSession = await requireActiveAdminSession(
        repository,
        input.sessionToken,
        now()
      );
      requireAdminManagementRole(currentSession.roleAssignments);

      const adminUser = await requireAdminUser(repository, input.adminUserId);
      const scope = await resolveAdminRoleScope(repository, input);
      const existingRoleAssignments = await listAdminRoleAssignmentsForUser(
        repository,
        adminUser.adminUserId
      );
      requireManageableAdminUser(
        currentSession.roleAssignments,
        existingRoleAssignments
      );
      requireAdminDelegationScope(currentSession.roleAssignments, scope);
      if (scope.role === "platform_admin") {
        requireAdminPasswordConfirmation(
          currentSession.adminUser,
          input.confirmationPassword
        );
      }
      const existingRoleAssignment = existingRoleAssignments.find(roleAssignment =>
        isSameAdminRoleScope(roleAssignment, scope)
      );
      if (
        existingRoleAssignment &&
        existingRoleAssignment.role === scope.role &&
        input.monitorProfiles === undefined &&
        input.monitorBookletVisibility === undefined &&
        input.accessMode === undefined
      ) {
        return { adminUser, roleAssignments: existingRoleAssignments };
      }

      if (existingRoleAssignment) {
        const {nativeWorkspaceRole:_retiredNativeRole,...previousRoleAssignment}=existingRoleAssignment;
        const updatedRoleAssignment: AdminRoleAssignment = {
          ...previousRoleAssignment,
          role:scope.role,
          accessMode: scope.accessMode,
          monitorProfiles:
            input.monitorProfiles === undefined
              ? existingRoleAssignment.monitorProfiles
              : scope.monitorProfiles,
          monitorBookletVisibility:
            input.monitorBookletVisibility === undefined
              ? existingRoleAssignment.monitorBookletVisibility
              : scope.monitorBookletVisibility
        };
        await repository.saveAdminRoleAssignment(updatedRoleAssignment);
        const directoryItem = await createAdminUserDirectoryItem(repository, adminUser);
        await recordAdminAuditEvent({
          eventType: "admin_role_assigned",
          actorAdminUserId: currentSession.adminUser.adminUserId,
          subjectAdminUserId: adminUser.adminUserId,
          summary: `Admin '${currentSession.adminUser.username}' updated '${updatedRoleAssignment.role}' for '${adminUser.username}'.`,
          details: {
            username: adminUser.username,
            platformRoleStepUpConfirmed:
              updatedRoleAssignment.role === "platform_admin",
            roleAssignment: summarizeAdminRoleAssignment(updatedRoleAssignment)
          }
        });
        return directoryItem;
      }

      const roleAssignment: AdminRoleAssignment = {
        roleAssignmentId: idGenerator(),
        adminUserId: adminUser.adminUserId,
        role: scope.role,
        accessMode: scope.accessMode,
        tenantId: scope.tenantId,
        workspaceId: scope.workspaceId,
        groupKey: scope.groupKey,
        monitorProfiles: scope.monitorProfiles,
        monitorBookletVisibility: scope.monitorBookletVisibility,
        createdAt: now()
      };
      await repository.saveAdminRoleAssignment(roleAssignment);

      const directoryItem = await createAdminUserDirectoryItem(repository, adminUser);
      await recordAdminAuditEvent({
        eventType: "admin_role_assigned",
        actorAdminUserId: currentSession.adminUser.adminUserId,
        subjectAdminUserId: adminUser.adminUserId,
        summary: `Admin '${currentSession.adminUser.username}' assigned '${roleAssignment.role}' to '${adminUser.username}'.`,
        details: {
          username: adminUser.username,
          platformRoleStepUpConfirmed: roleAssignment.role === "platform_admin",
          roleAssignment: summarizeAdminRoleAssignment(roleAssignment)
        }
      });

      return directoryItem;
    },
    async revokeAdminRole(input) {
      const currentSession = await requireActiveAdminSession(
        repository,
        input.sessionToken,
        now()
      );
      requireAdminManagementRole(currentSession.roleAssignments);

      const adminUser = await requireAdminUser(repository, input.adminUserId);
      const existingRoleAssignments = await listAdminRoleAssignmentsForUser(
        repository,
        adminUser.adminUserId
      );
      const roleAssignment = existingRoleAssignments.find(
        candidate => candidate.roleAssignmentId === input.roleAssignmentId
      );
      if (!roleAssignment) {
        throw new FirstSliceError(
          404,
          "admin_role_assignment_not_found",
          `Role assignment '${input.roleAssignmentId}' was not found for admin user '${adminUser.adminUserId}'.`
        );
      }
      if (
        adminUser.adminUserId === currentSession.adminUser.adminUserId &&
        roleAssignment.role === "platform_admin"
      ) {
        throw new FirstSliceError(
          409,
          "admin_self_revoke_platform_role_forbidden",
          "The active admin user cannot revoke their own platform admin role."
        );
      }
      if (adminUser.adminUserId === currentSession.adminUser.adminUserId) {
        throw new FirstSliceError(
          409,
          "admin_self_role_revoke_forbidden",
          "The active admin user cannot revoke their own admin role."
        );
      }
      requireManageableAdminUser(
        currentSession.roleAssignments,
        existingRoleAssignments
      );
      requireAdminDelegationScope(
        currentSession.roleAssignments,
        roleAssignment
      );
      if (roleAssignment.role === "platform_admin") {
        requireAdminPasswordConfirmation(
          currentSession.adminUser,
          input.confirmationPassword
        );
      }

      await repository.deleteAdminRoleAssignment(roleAssignment.roleAssignmentId);

      const directoryItem = await createAdminUserDirectoryItem(repository, adminUser);
      await recordAdminAuditEvent({
        eventType: "admin_role_revoked",
        actorAdminUserId: currentSession.adminUser.adminUserId,
        subjectAdminUserId: adminUser.adminUserId,
        summary: `Admin '${currentSession.adminUser.username}' revoked '${roleAssignment.role}' from '${adminUser.username}'.`,
        details: {
          username: adminUser.username,
          platformRoleStepUpConfirmed: roleAssignment.role === "platform_admin",
          roleAssignment: summarizeAdminRoleAssignment(roleAssignment)
        }
      });

      return directoryItem;
    },
    async listAdminAuditEvents(input) {
      const currentSession = await requireActiveAdminSession(
        repository,
        input.sessionToken,
        now(),
        { enforceAccessWindow: !!input.delegatedWorkspace }
      );
      requireAdminManagementRole(currentSession.roleAssignments);
      const limit = Math.max(1, Math.min(input.limit ?? 100, 500));

      const compareEvents = (left: AdminAuditEvent, right: AdminAuditEvent) =>
        right.occurredAt.localeCompare(left.occurredAt) || right.adminAuditEventId.localeCompare(left.adminAuditEventId);
      if (input.delegatedWorkspace) {
        const subject = requireDelegatedAdminReadTarget(input.subjectAdminUserId);
        await requireDelegatedAdminRead(repository, currentSession, input.delegatedWorkspace, subject);
        const stored = await repository.listAdminAuditEvents();
        const scope = await requireDelegatedAdminRead(repository,
          await requireActiveAdminSession(repository, input.sessionToken, now(), { enforceAccessWindow: true }), input.delegatedWorkspace, subject);
        return stored.flatMap(event => {
          if ((input.eventType && event.eventType !== input.eventType) ||
              (input.actorAdminUserId && event.actorAdminUserId !== input.actorAdminUserId)) return [];
          const scoped = scopedDelegatedAdminAuditEvent(event, scope, subject);
          return scoped ? [scoped] : [];
        }).sort(compareEvents).slice(0, limit);
      }

      const visibleAdminUserIds = new Set<string>([
        currentSession.adminUser.adminUserId
      ]);
      if (
        !currentSession.roleAssignments.some(
          roleAssignment => roleAssignment.role === "platform_admin"
        )
      ) {
        for (const adminUser of await repository.listAdminUsers()) {
          const targetRoleAssignments = await listAdminRoleAssignmentsForUser(
            repository,
            adminUser.adminUserId
          );
          if (
            canManageAdminUser(
              currentSession.roleAssignments,
              targetRoleAssignments
            )
          ) {
            visibleAdminUserIds.add(adminUser.adminUserId);
          }
        }
      }
      const canViewAllAuditEvents = currentSession.roleAssignments.some(
        roleAssignment => roleAssignment.role === "platform_admin"
      );

      return (await repository.listAdminAuditEvents())
        .filter(
          auditEvent =>
            (canViewAllAuditEvents ||
              (auditEvent.actorAdminUserId !== null &&
                visibleAdminUserIds.has(auditEvent.actorAdminUserId)) ||
              (auditEvent.subjectAdminUserId !== null &&
                visibleAdminUserIds.has(auditEvent.subjectAdminUserId))) &&
            (!input.eventType || auditEvent.eventType === input.eventType) &&
            (!input.actorAdminUserId ||
              auditEvent.actorAdminUserId === input.actorAdminUserId) &&
            (!input.subjectAdminUserId ||
              auditEvent.subjectAdminUserId === input.subjectAdminUserId)
        )
        .sort(compareEvents)
        .slice(0, limit);
    }
  };
}
