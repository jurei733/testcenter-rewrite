import { adminPasswordPolicy } from "@testcenter-rewrite-app/contracts";
import type {
  AdminAccessWindowErrorDetails,
  AdminPasswordPolicy
} from "@testcenter-rewrite-app/contracts";
import type {
  AdminRole,
  AdminRoleAssignment,
  AdminSession,
  AdminSessionStatus,
  AdminUser
} from "@testcenter-rewrite-app/domain";
import {
  listAdminRoleAssignmentsForUser,
  requireActiveAdminSession,
  resolveAdminAccessFailureReason,
  resolveAdminAccessValidUntil
} from "./admin-access.js";
import type { AdminSessionReader } from "./admin-access.js";
import type { AdminAudit } from "./admin-audit.js";
import {
  canDelegateAdminRoleScope,
  canManageAdminUser,
  hasAdminManagementRole,
  requireAdminManagementRole,
  requireDelegatedAdminRead,
  requireDelegatedAdminReadTarget,
  requireManageableAdminUser,
  rolesDelegatableInWorkspace
} from "./admin-delegation.js";
import { summarizeAdminRoleAssignment } from "./admin-directory-items.js";
import { normalizeAdminUsername } from "./admin-input.js";
import {
  hashAdminPassword,
  requireAdminCredentialsPassword,
  requireAdminPassword,
  verifyAdminPassword
} from "./admin-password.js";
import {
  calculateAdminSessionExpiry,
  createAdminSessionToken,
  resolveAdminSessionStatus
} from "./admin-session.js";
import { FirstSliceError } from "./first-slice-error.js";
import type { AdminAuthPort } from "./ports/administration-contracts.js";
import type { FirstSliceRepository } from "./ports/repository-contracts.js";
import { findOriginalAdminIdentity, originalAdminFailureBucket } from "./original-admin-session.js";

type AdminAuthDependencies = {
  repository: AdminSessionReader & Pick<FirstSliceRepository,
    | "getAdminLoginAttempt"
    | "getTenantByKey"
    | "getWorkspaceByScope"
    | "listAdminIdentities"
    | "listAdminSessions"
    | "listAdminUsers"
    | "listTenants"
    | "listWorkspacesByTenantId"
    | "recordAdminLoginFailure"
    | "saveAdminRoleAssignment"
    | "saveAdminSession"
    | "saveAdminUser"
  >;
  now: () => string;
  idGenerator: () => string;

  configuredAdminPasswordPolicy: AdminPasswordPolicy;
  recordAdminAuditEvent: AdminAudit["recordAdminAuditEvent"];

  adminLoginMaxFailures: number;
  adminLoginFailureWindowMs: number;
  adminSessionTtlMs: number;
};

export function createAdminAuth(dependencies: AdminAuthDependencies): AdminAuthPort {
  const {
    repository,
    now,
    idGenerator,
    configuredAdminPasswordPolicy,
    recordAdminAuditEvent,
    adminLoginMaxFailures,
    adminLoginFailureWindowMs,
    adminSessionTtlMs
  } = dependencies;

  return {
    async bootstrapAdminUser(input) {
      const existingAdminUsers = await repository.listAdminUsers();
      if (existingAdminUsers.length > 0) {
        throw new FirstSliceError(
          409,
          "admin_bootstrap_already_completed",
          "Admin bootstrap can only be completed before the first admin user exists."
        );
      }

      const username = normalizeAdminUsername(input.username);
      const password = requireAdminPassword(
        input.password,
        configuredAdminPasswordPolicy
      );
      const displayName = input.displayName?.trim() || username;
      const timestamp = now();
      const adminUser: AdminUser = {
        adminUserId: idGenerator(),
        username,
        displayName,
        passwordHash: hashAdminPassword(password),
        passwordChangeRequired: false,
        status: "active",
        customTexts: {},
        validFrom: null,
        validTo: null,
        validForMinutes: null,
        firstSignedInAt: null,
        createdAt: timestamp
      };
      const platformAdminRoleAssignment: AdminRoleAssignment = {
        roleAssignmentId: idGenerator(),
        adminUserId: adminUser.adminUserId,
        role: "platform_admin",
        accessMode: "read_write",
        tenantId: null,
        workspaceId: null,
        groupKey: null,
        monitorProfiles: [],
        monitorBookletVisibility: "visible",
        createdAt: timestamp
      };

      await repository.saveAdminUser(adminUser);
      await repository.saveAdminRoleAssignment(platformAdminRoleAssignment);
      await recordAdminAuditEvent({
        eventType: "admin_user_bootstrapped",
        subjectAdminUserId: adminUser.adminUserId,
        summary: `Bootstrapped platform admin '${adminUser.username}'.`,
        details: {
          username: adminUser.username,
          roleAssignment: summarizeAdminRoleAssignment(platformAdminRoleAssignment)
        }
      });
      return {
        adminUser,
        roleAssignments: [platformAdminRoleAssignment]
      };
    },
    async signIn(input) {
      const submitted = normalizeAdminUsername(input.username);
      const password = requireAdminCredentialsPassword(input.password);
      // Native user creation preserves the entered spelling. The sign-in
      // form and /session/admin must agree on identity and failure counts,
      // including names with more than one Unicode representation.
      const identities = await (repository.listAdminIdentities?.() ?? repository.listAdminUsers());
      const identity = findOriginalAdminIdentity(identities, submitted);
      const username = originalAdminFailureBucket(identity?.username ?? submitted);
      const timestamp = now();
      const loginAttempt = await repository.getAdminLoginAttempt(username);
      const loginAttemptExpiresAtMs = Date.parse(loginAttempt?.expiresAt ?? "");
      const timestampMs = Date.parse(timestamp);
      if (
        loginAttempt &&
        loginAttempt.failedAttempts >= adminLoginMaxFailures &&
        Number.isFinite(loginAttemptExpiresAtMs) &&
        loginAttemptExpiresAtMs > timestampMs
      ) {
        const retryAfterSeconds = Math.max(
          1,
          Math.ceil((loginAttemptExpiresAtMs - timestampMs) / 1_000)
        );
        await recordAdminAuditEvent({
          eventType: "admin_sign_in_failed",
          subjectAdminUserId: identity?.adminUserId ?? null,
          summary: `Admin sign-in rate limited for '${username}'.`,
          details: {
            username,
            reason: "admin_login_rate_limited",
            failedAttempts: loginAttempt.failedAttempts,
            retryAfterSeconds
          }
        });
        throw new FirstSliceError(
          429,
          "admin_login_rate_limited",
          "Too many failed admin login attempts. Try again later.",
          {
            retryAfterSeconds,
            maxFailures: adminLoginMaxFailures
          }
        );
      }

      const selected = identity ? await repository.getAdminUserById(identity.adminUserId) : null;
      const adminUser = selected && selected.username === identity?.username ? selected : null;
      const signInFailureReason = !adminUser
        ? "admin_user_not_found"
        : adminUser.status !== "active"
          ? "admin_user_not_active"
          : !verifyAdminPassword(password, adminUser.passwordHash)
            ? "password_mismatch"
            : null;
      if (
        !adminUser ||
        adminUser.status !== "active" ||
        signInFailureReason !== null
      ) {
        const failedLoginAttempt = await repository.recordAdminLoginFailure({
          username,
          attemptedAt: timestamp,
          expiresAt: new Date(
            timestampMs + adminLoginFailureWindowMs
          ).toISOString()
        });
        await recordAdminAuditEvent({
          eventType: "admin_sign_in_failed",
          subjectAdminUserId: adminUser?.adminUserId ?? null,
          summary: `Admin sign-in failed for '${username}'.`,
          details: {
            username,
            reason: signInFailureReason,
            adminUserStatus: adminUser?.status ?? null,
            failedAttempts: failedLoginAttempt.failedAttempts,
            loginAttemptExpiresAt: failedLoginAttempt.expiresAt
          }
        });
        throw new FirstSliceError(
          401,
          "admin_credentials_invalid",
          "Admin credentials are invalid."
        );
      }

      const accessFailureReason = resolveAdminAccessFailureReason(
        adminUser,
        timestamp
      );
      if (accessFailureReason) {
        await recordAdminAuditEvent({
          eventType: "admin_sign_in_failed",
          subjectAdminUserId: adminUser.adminUserId,
          summary: `Admin sign-in failed for '${username}'.`,
          details: {
            username,
            reason: accessFailureReason,
            adminUserStatus: adminUser.status
          }
        });
        const expired = accessFailureReason === "admin_access_expired";
        const accessAt = expired
          ? resolveAdminAccessValidUntil(adminUser)
          : adminUser.validFrom;
        throw new FirstSliceError(
          expired ? 410 : 403,
          accessFailureReason,
          expired
            ? "Admin access has expired."
            : "Admin access has not started.",
          {
            accessStatus: expired ? "expired" : "scheduled",
            accessAt: accessAt ?? timestamp,
            customTexts: { ...adminUser.customTexts }
          } satisfies AdminAccessWindowErrorDetails
        );
      }

      const signedInAdminUser =
        adminUser.validForMinutes && !adminUser.firstSignedInAt
          ? { ...adminUser, firstSignedInAt: timestamp }
          : adminUser;
      if (signedInAdminUser !== adminUser) {
        await repository.saveAdminUser(signedInAdminUser);
      }
      const accessValidUntil = resolveAdminAccessValidUntil(signedInAdminUser);
      const adminSession: AdminSession = {
        adminSessionId: idGenerator(),
        adminUserId: signedInAdminUser.adminUserId,
        token: createAdminSessionToken(),
        createdAt: timestamp,
        expiresAt: calculateAdminSessionExpiry(
          timestamp,
          adminSessionTtlMs,
          accessValidUntil
        ),
        revokedAt: null
      };

      // Clear only the failures observed before authentication, in the same
      // write as the session. A concurrent failure must remain in the sink.
      await repository.saveAdminSession(adminSession, loginAttempt ?? undefined);
      const roleAssignments = await listAdminRoleAssignmentsForUser(
        repository,
        signedInAdminUser.adminUserId
      );
      await recordAdminAuditEvent({
        eventType: "admin_sign_in_succeeded",
        actorAdminUserId: signedInAdminUser.adminUserId,
        subjectAdminUserId: signedInAdminUser.adminUserId,
        summary: `Admin '${signedInAdminUser.username}' signed in.`,
        details: {
          username: signedInAdminUser.username,
          adminSessionId: adminSession.adminSessionId,
          accessValidUntil
        }
      });
      return {
        adminUser: signedInAdminUser,
        adminSession,
        roleAssignments
      };
    },
    async getCurrentSession(input) {
      const { includeDelegatedWorkspaces, includeDelegatedTenants } = input;
      const session = await requireActiveAdminSession(repository, input.sessionToken, now(), {
        allowPasswordChangeRequired: true,
        enforceAccessWindow: includeDelegatedWorkspaces || includeDelegatedTenants
      });
      if (!includeDelegatedWorkspaces && !includeDelegatedTenants) return session;
      const { adminUser, roleAssignments } = session;
      if (
        adminUser.passwordChangeRequired || !hasAdminManagementRole(roleAssignments) ||
        roleAssignments.some(assignment => assignment.role === "platform_admin")
      ) {
        return {
          ...session,
          ...(includeDelegatedWorkspaces ? { delegatedWorkspaceChoices: [] } : {}),
          ...(includeDelegatedTenants ? { delegatedTenantChoices: [] } : {})
        };
      }

      const tenantIds = new Set(roleAssignments.filter(assignment =>
        assignment.role === "tenant_admin" ||
        (includeDelegatedWorkspaces && assignment.role === "workspace_admin" &&
          (assignment.accessMode ?? "read_write") === "read_write")
      ).map(assignment => assignment.tenantId));
      const tenants = (await repository.listTenants()).filter(tenant =>
        tenant.status === "active" && tenantIds.has(tenant.tenantId)
      );
      const delegatedTenantChoices = includeDelegatedTenants ? tenants
        .filter(tenant => canDelegateAdminRoleScope(roleAssignments, {
          role: "tenant_admin", tenantId: tenant.tenantId, workspaceId: null
        }))
        .map(tenant => ({ tenantId: tenant.tenantId, tenantKey: tenant.tenantKey, label: tenant.displayName })) : undefined;
      const result = delegatedTenantChoices === undefined ? session : { ...session, delegatedTenantChoices };
      if (!includeDelegatedWorkspaces) return result;

      const workspaceRoles: AdminRole[] = ["study_monitor", "group_monitor", "system_check", "workspace_admin"];
      const scoped = await Promise.all(tenants.map(async tenant => {
        const workspaces = await repository.listWorkspacesByTenantId(tenant.tenantId);
        return workspaces.filter(workspace => workspace.status === "active").flatMap(workspace => {
          const roles = rolesDelegatableInWorkspace(roleAssignments, workspace);
          return roles.length ? [{
            tenantId: tenant.tenantId,
            tenantKey: tenant.tenantKey,
            workspaceId: workspace.workspaceId,
            workspaceKey: workspace.workspaceKey,
            label: workspace.displayName,
            roles
          }] : [];
        });
      }));
      return { ...result, delegatedWorkspaceChoices: scoped.flat() };
    },
    async listAdminSessions(input) {
      const currentSession = await requireActiveAdminSession(
        repository,
        input.sessionToken,
        now(),
        { enforceAccessWindow: !!input.delegatedWorkspace }
      );
      requireAdminManagementRole(currentSession.roleAssignments);

      const nowIso = now();
      const limit = Math.max(1, Math.min(input.limit ?? 100, 500));
      const adminUserIdFilter = input.adminUserId?.trim() || undefined;
      if (input.delegatedWorkspace) {
        await requireDelegatedAdminRead(repository, currentSession, input.delegatedWorkspace,
          requireDelegatedAdminReadTarget(adminUserIdFilter));
      }
      const sessions = (await repository.listAdminSessions()).sort(
        (left, right) =>
          right.createdAt.localeCompare(left.createdAt) ||
          left.adminSessionId.localeCompare(right.adminSessionId)
      );
      const items: Array<{
        adminSession: AdminSession;
        adminUser: AdminUser;
        status: AdminSessionStatus;
      }> = [];

      for (const adminSession of sessions) {
        const status = resolveAdminSessionStatus(adminSession, nowIso);
        if (adminUserIdFilter && adminSession.adminUserId !== adminUserIdFilter) {
          continue;
        }
        if (input.status && status !== input.status) {
          continue;
        }

        const adminUser = await repository.getAdminUserById(
          adminSession.adminUserId
        );
        if (!adminUser) {
          continue;
        }
        const targetRoleAssignments =
          adminUser.adminUserId === currentSession.adminUser.adminUserId
            ? currentSession.roleAssignments
            : await listAdminRoleAssignmentsForUser(
                repository,
                adminUser.adminUserId
              );
        if (
          adminUser.adminUserId !== currentSession.adminUser.adminUserId &&
          !canManageAdminUser(
            currentSession.roleAssignments,
            targetRoleAssignments
          )
        ) {
          continue;
        }

        items.push({ adminSession, adminUser, status });
        if (items.length >= limit) {
          break;
        }
      }

      if (input.delegatedWorkspace) {
        await requireDelegatedAdminRead(repository, await requireActiveAdminSession(repository, input.sessionToken, now(),
          { enforceAccessWindow: true }), input.delegatedWorkspace, adminUserIdFilter);
      }
      return items;
    },
    async revokeAdminSession(input) {
      const currentSession = await requireActiveAdminSession(
        repository,
        input.sessionToken,
        now()
      );
      requireAdminManagementRole(currentSession.roleAssignments);

      const adminSessionId = input.adminSessionId.trim();
      const targetSession = (await repository.listAdminSessions()).find(
        adminSession => adminSession.adminSessionId === adminSessionId
      );
      if (!targetSession) {
        throw new FirstSliceError(
          404,
          "admin_session_not_found",
          "Admin session was not found."
        );
      }
      if (targetSession.adminSessionId === currentSession.adminSession.adminSessionId) {
        throw new FirstSliceError(
          409,
          "admin_self_session_revoke_forbidden",
          "Use sign-out for the active admin session."
        );
      }
      if (targetSession.adminUserId !== currentSession.adminUser.adminUserId) {
        const targetRoleAssignments = await listAdminRoleAssignmentsForUser(
          repository,
          targetSession.adminUserId
        );
        requireManageableAdminUser(
          currentSession.roleAssignments,
          targetRoleAssignments
        );
      }
      if (targetSession.revokedAt !== null) {
        return targetSession;
      }

      const revokedSession: AdminSession = {
        ...targetSession,
        revokedAt: now()
      };
      const targetAdminUser = await repository.getAdminUserById(
        targetSession.adminUserId
      );

      await repository.saveAdminSession(revokedSession);
      await recordAdminAuditEvent({
        eventType: "admin_session_revoked",
        actorAdminUserId: currentSession.adminUser.adminUserId,
        subjectAdminUserId: targetSession.adminUserId,
        summary: `Admin '${currentSession.adminUser.username}' revoked session '${targetSession.adminSessionId}'.`,
        details: {
          targetAdminSessionId: targetSession.adminSessionId,
          targetAdminUserId: targetSession.adminUserId,
          targetUsername: targetAdminUser?.username ?? null,
          actorAdminSessionId: currentSession.adminSession.adminSessionId
        }
      });
      return revokedSession;
    },
    async revokeAdminSessions(input) {
      if (
        !Array.isArray(input.adminSessionIds) ||
        input.adminSessionIds.length < 1 ||
        input.adminSessionIds.length > 50 ||
        input.adminSessionIds.some(
          adminSessionId => typeof adminSessionId !== "string"
        )
      ) {
        throw new FirstSliceError(
          400,
          "admin_session_ids_invalid",
          "adminSessionIds must contain between 1 and 50 session ids."
        );
      }
      const adminSessionIds = Array.from(
        new Set(input.adminSessionIds.map(adminSessionId => adminSessionId.trim()))
      );
      if (
        adminSessionIds.length === 0 ||
        adminSessionIds.length > 50 ||
        adminSessionIds.some(
          adminSessionId => !adminSessionId || adminSessionId.length > 200
        )
      ) {
        throw new FirstSliceError(
          400,
          "admin_session_ids_invalid",
          "adminSessionIds must contain between 1 and 50 distinct non-empty session ids."
        );
      }

      const adminSessions: AdminSession[] = [];
      const failures: Array<{
        adminSessionId: string;
        statusCode: number;
        error: string;
        message: string;
        details: unknown;
      }> = [];
      for (const adminSessionId of adminSessionIds) {
        try {
          adminSessions.push(
            await this.revokeAdminSession({
              sessionToken: input.sessionToken,
              adminSessionId
            })
          );
        } catch (error) {
          if (!(error instanceof FirstSliceError)) {
            throw error;
          }
          failures.push({
            adminSessionId,
            statusCode: error.statusCode,
            error: error.errorCode,
            message: error.message,
            details: error.details
          });
        }
      }
      return {
        requestedCount: adminSessionIds.length,
        adminSessions,
        failures
      };
    },
    async signOut(input) {
      const { adminUser, adminSession } = await requireActiveAdminSession(
        repository,
        input.sessionToken,
        now(),
        { allowPasswordChangeRequired: true }
      );
      const revokedSession: AdminSession = {
        ...adminSession,
        revokedAt: now()
      };

      await repository.saveAdminSession(revokedSession);
      await recordAdminAuditEvent({
        eventType: "admin_sign_out",
        actorAdminUserId: adminUser.adminUserId,
        subjectAdminUserId: adminUser.adminUserId,
        summary: `Admin '${adminUser.username}' signed out.`,
        details: {
          username: adminUser.username,
          adminSessionId: adminSession.adminSessionId
        }
      });
      return revokedSession;
    },
    async changeOwnPassword(input) {
      const currentSession = await requireActiveAdminSession(
        repository,
        input.sessionToken,
        now(),
        { allowPasswordChangeRequired: true }
      );
      if (!currentSession.adminUser.passwordChangeRequired) {
        if (
          typeof input.currentPassword !== "string" ||
          input.currentPassword === "" ||
          input.currentPassword.length > adminPasswordPolicy.maximumLength ||
          !verifyAdminPassword(
            input.currentPassword,
            currentSession.adminUser.passwordHash
          )
        ) {
          throw new FirstSliceError(
            403,
            "admin_current_password_invalid",
            "The current administrator password is invalid."
          );
        }
      }
      const password = requireAdminPassword(
        input.password,
        configuredAdminPasswordPolicy
      );
      const updatedAdminUser: AdminUser = {
        ...currentSession.adminUser,
        passwordHash: hashAdminPassword(password),
        passwordChangeRequired: false
      };
      await repository.saveAdminUser(updatedAdminUser);

      const revokedAt = now();
      const revokedAdminSessionIds: string[] = [];
      for (const adminSession of await repository.listAdminSessions()) {
        if (
          adminSession.adminUserId !== updatedAdminUser.adminUserId ||
          resolveAdminSessionStatus(adminSession, revokedAt) !== "active"
        ) {
          continue;
        }
        await repository.saveAdminSession({
          ...adminSession,
          revokedAt
        });
        revokedAdminSessionIds.push(adminSession.adminSessionId);
      }

      await recordAdminAuditEvent({
        eventType: "admin_password_changed",
        actorAdminUserId: updatedAdminUser.adminUserId,
        subjectAdminUserId: updatedAdminUser.adminUserId,
        summary: `Admin '${updatedAdminUser.username}' changed their password.`,
        details: {
          username: updatedAdminUser.username,
          revokedSessionCount: revokedAdminSessionIds.length,
          revokedAdminSessionIds
        }
      });

      return {
        adminUser: updatedAdminUser,
        revokedAdminSessionIds
      };
    }
  };
}
