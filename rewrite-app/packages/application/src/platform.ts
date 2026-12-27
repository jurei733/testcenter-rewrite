import type { AdminAuditEvent, Tenant, Workspace } from "@testcenter-rewrite-app/domain";
import { requireActiveAdminSession, requireAdminRole } from "./admin-access.js";
import type { AdminSessionReader } from "./admin-access.js";
import { requireAdminPasswordConfirmation } from "./admin-password.js";
import { FirstSliceError } from "./first-slice-error.js";
import type { FirstSliceRepository } from "./ports/repository-contracts.js";
import type { PlatformPort } from "./ports/administration-contracts.js";
import {
  formatTenantsCsv,
  formatWorkspacesCsv,
  normalizeWorkspaceDisplayName
} from "./platform-directory.js";
import type { WorkspaceActivity } from "./workspace-activity.js";
import { requireTenant, requireWorkspace } from "./workspace-scope.js";

type PlatformDependencies = {
  repository: AdminSessionReader & Pick<FirstSliceRepository,
    | "deleteWorkspaceAggregate"
    | "getTenantByKey"
    | "getWorkspaceByScope"
    | "listSourcePackagesByWorkspace"
    | "listTenants"
    | "listWorkspacesByTenantId"
    | "saveTenant"
    | "saveWorkspace"
  >;
  now: () => string;
  idGenerator: () => string;
  recordWorkspaceActivity: WorkspaceActivity["recordWorkspaceActivity"];
};

export function createPlatform(dependencies: PlatformDependencies): PlatformPort {
  const { repository, now, idGenerator, recordWorkspaceActivity } = dependencies;

  return {
    async listTenants() {
      return (await repository.listTenants()).sort(
        (left, right) =>
          left.createdAt.localeCompare(right.createdAt) ||
          left.tenantKey.localeCompare(right.tenantKey)
      );
    },
    async exportTenantsCsv() {
      const tenants = await this.listTenants();

      return formatTenantsCsv(tenants);
    },
    async createTenant(input) {
      const existingTenant = await repository.getTenantByKey(input.tenantKey);
      if (existingTenant) {
        throw new FirstSliceError(
          409,
          "tenant_key_conflict",
          `Tenant '${input.tenantKey}' already exists.`
        );
      }

      const tenant: Tenant = {
        tenantId: idGenerator(),
        tenantKey: input.tenantKey,
        displayName: input.displayName,
        status: "active",
        createdAt: now()
      };
      await repository.saveTenant(tenant);
      return tenant;
    },
    async listWorkspaces(input) {
      const tenant = await requireTenant(repository, input.tenantKey);
      const workspaces = await repository.listWorkspacesByTenantId(
        tenant.tenantId
      );
      const directoryItems = await Promise.all(
        workspaces.map(async workspace => {
          const sourcePackages =
            await repository.listSourcePackagesByWorkspace(
              tenant.tenantId,
              workspace.workspaceId
            );
          const latestFileModificationAt =
            sourcePackages
              .map(sourcePackage => sourcePackage.uploadedAt)
              .sort((left, right) => right.localeCompare(left))[0] ?? null;
          return {
            ...workspace,
            latestFileModificationAt
          };
        })
      );
      return directoryItems.sort(
        (left, right) =>
          left.displayName.localeCompare(right.displayName) ||
          left.workspaceKey.localeCompare(right.workspaceKey)
      );
    },
    async exportWorkspacesCsv(input) {
      const workspaces = await this.listWorkspaces(input);

      return formatWorkspacesCsv({
        tenantKey: input.tenantKey,
        items: workspaces
      });
    },
    async createWorkspace(input) {
      const tenant = await requireTenant(repository, input.tenantKey);
      const existingWorkspace = await repository.getWorkspaceByScope(
        input.tenantKey,
        input.workspaceKey
      );

      if (existingWorkspace) {
        throw new FirstSliceError(
          409,
          "workspace_key_conflict",
          `Workspace '${input.workspaceKey}' already exists in tenant '${input.tenantKey}'.`
        );
      }

      const workspace: Workspace = {
        workspaceId: idGenerator(),
        tenantId: tenant.tenantId,
        workspaceKey: input.workspaceKey,
        displayName: normalizeWorkspaceDisplayName(input.displayName),
        status: "active",
        createdAt: now()
      };
      await repository.saveWorkspace({
        tenantKey: input.tenantKey,
        workspaceKey: input.workspaceKey,
        workspace
      });
      await recordWorkspaceActivity({
        tenantId: tenant.tenantId,
        workspaceId: workspace.workspaceId,
        eventType: "workspace_created",
        subjectType: "workspace",
        subjectId: workspace.workspaceId,
        summary: `Workspace '${workspace.workspaceKey}' created.`,
        details: {
          workspaceKey: workspace.workspaceKey,
          displayName: workspace.displayName
        }
      });
      return workspace;
    },
    async updateWorkspace(input) {
      const tenant = await requireTenant(repository, input.tenantKey);
      const workspace = await requireWorkspace(
        repository,
        input.tenantKey,
        input.workspaceKey
      );
      const displayName = normalizeWorkspaceDisplayName(input.displayName);

      const conflictingWorkspace = (
        await repository.listWorkspacesByTenantId(tenant.tenantId)
      ).find(
        candidate =>
          candidate.workspaceId !== workspace.workspaceId &&
          candidate.displayName.toLowerCase() === displayName.toLowerCase()
      );
      if (conflictingWorkspace) {
        throw new FirstSliceError(
          409,
          "workspace_display_name_conflict",
          `Workspace display name '${displayName}' already exists in tenant '${input.tenantKey}'.`
        );
      }

      if (workspace.displayName === displayName) {
        return workspace;
      }

      const updatedWorkspace: Workspace = {
        ...workspace,
        displayName
      };
      await repository.saveWorkspace({
        tenantKey: input.tenantKey,
        workspaceKey: input.workspaceKey,
        workspace: updatedWorkspace
      });
      await recordWorkspaceActivity({
        tenantId: tenant.tenantId,
        workspaceId: workspace.workspaceId,
        eventType: "workspace_updated",
        actorId: input.actorId,
        subjectType: "workspace",
        subjectId: workspace.workspaceId,
        summary: `Workspace '${workspace.workspaceKey}' renamed.`,
        details: {
          workspaceKey: workspace.workspaceKey,
          previousDisplayName: workspace.displayName,
          nextDisplayName: displayName
        }
      });
      return updatedWorkspace;
    },
    async deleteWorkspace(input) {
      const currentSession = await requireActiveAdminSession(repository, input.sessionToken, now());
      requireAdminRole(currentSession.roleAssignments, ["platform_admin"]);
      const workspace = await requireWorkspace(
        repository,
        input.tenantKey,
        input.workspaceKey
      );
      if (input.confirmation !== workspace.workspaceKey) {
        throw new FirstSliceError(
          400,
          "workspace_delete_confirmation_mismatch",
          "Workspace deletion confirmation must exactly match the workspace key."
        );
      }
      requireAdminPasswordConfirmation(currentSession.adminUser, input.confirmationPassword);
      const occurredAt = now();
      const auditEvent: AdminAuditEvent = {
        adminAuditEventId: idGenerator(),
        eventType: "workspace_deleted",
        actorAdminUserId: currentSession.adminUser.adminUserId,
        subjectAdminUserId: null,
        occurredAt,
        summary: `Workspace '${workspace.workspaceKey}' permanently deleted.`,
        details: {
          tenantKey: input.tenantKey,
          workspaceKey: workspace.workspaceKey,
          workspaceId: workspace.workspaceId,
          displayName: workspace.displayName
        }
      };
      const counts = await repository.deleteWorkspaceAggregate({
        tenantKey: input.tenantKey,
        workspaceKey: input.workspaceKey,
        tenantId: workspace.tenantId,
        workspaceId: workspace.workspaceId,
        auditEvent
      });
      if (!counts) {
        throw new FirstSliceError(
          409,
          "workspace_delete_conflict",
          `Workspace '${input.workspaceKey}' changed before it could be deleted.`
        );
      }
      return { workspace, counts };
    }
  };
}
