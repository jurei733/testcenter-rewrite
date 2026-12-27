import { FirstSliceError } from "@testcenter-rewrite-app/application";
import type { FirstSliceRepository, FirstSliceServices } from "@testcenter-rewrite-app/application";
import type { GetSystemCheckAccessResponse } from "@testcenter-rewrite-app/contracts";
import type { AdminRoleAssignment } from "@testcenter-rewrite-app/domain";
import type { IncomingMessage } from "node:http";
import type { OperatorAccessScope } from "./monitor-access.js";
import { readBearerToken } from "./bearer-token.js";
import { describeOperatorAccessScope } from "./monitor-access.js";

export type WorkspaceAccessReader = Pick<FirstSliceRepository, "getTenantByKey" | "getWorkspaceByScope">;
export type SystemCheckRoleReader = Pick<FirstSliceRepository, "listAdminUsers" | "listAdminRoleAssignmentsByUserId">;
export type SystemCheckScopeReader = Pick<FirstSliceRepository, "listTenants" | "listWorkspacesByTenantId">;

export type WorkspaceReadAccess = {
  config: { operatorAuthRequired: boolean };
  repository: WorkspaceAccessReader;
  services: { adminAuth: Pick<FirstSliceServices["adminAuth"], "getCurrentSession"> };
};

export const resolveOperatorAdminAccess = async (
  repository: WorkspaceAccessReader,
  roleAssignments: AdminRoleAssignment[],
  scope: OperatorAccessScope,
  resolvedWorkspace?: { tenantId: string; workspaceId: string }
): Promise<AdminRoleAssignment["accessMode"] | null> => {
  if (roleAssignments.some(roleAssignment => roleAssignment.role === "platform_admin")) {
    return "read_write";
  }

  if (scope.kind === "platform") {
    return null;
  }

  const tenant =
    resolvedWorkspace ?? await repository.getTenantByKey(scope.tenantKey);
  if (!tenant) {
    return null;
  }

  if (
    roleAssignments.some(
      roleAssignment =>
        roleAssignment.role === "tenant_admin" &&
        roleAssignment.tenantId === tenant.tenantId
    )
  ) {
    return "read_write";
  }

  if (scope.kind === "tenant") {
    return null;
  }

  const workspace =
    resolvedWorkspace ??
    await repository.getWorkspaceByScope(scope.tenantKey, scope.workspaceKey);
  if (!workspace) {
    return null;
  }

  const workspaceAdminAssignments = roleAssignments.filter(
    roleAssignment =>
      roleAssignment.role === "workspace_admin" &&
      roleAssignment.workspaceId === workspace.workspaceId
  );
  if (
    workspaceAdminAssignments.some(
      roleAssignment => roleAssignment.accessMode !== "read_only"
    )
  ) {
    return "read_write";
  }
  return workspaceAdminAssignments.length > 0 ? "read_only" : null;
};

export const verifyCurrentWorkspaceReadAccess = (
  runtime: WorkspaceReadAccess,
  request: IncomingMessage,
  tenantKey: string,
  workspaceKey: string
) => {
  if (!runtime.config.operatorAuthRequired) return undefined;

  return async (target: { tenantId: string; workspaceId: string }): Promise<void> => {
    const sessionToken = readBearerToken(request);
    if (!sessionToken) {
      throw new FirstSliceError(
        401, "admin_session_missing", "Admin bearer session is required."
      );
    }

    const workspace = await runtime.repository.getWorkspaceByScope(tenantKey, workspaceKey);
    const { roleAssignments } = await runtime.services.adminAuth.getCurrentSession({ sessionToken });
    const scope = { kind: "workspace", tenantKey, workspaceKey } as const;
    if (
      !workspace ||
      workspace.tenantId !== target.tenantId ||
      workspace.workspaceId !== target.workspaceId ||
      !await resolveOperatorAdminAccess(runtime.repository, roleAssignments, scope, workspace)
    ) {
      throw new FirstSliceError(
        403, "admin_role_required", "The admin session does not have the required role.", {
          requiredRoles: ["platform_admin", "tenant_admin", "workspace_admin"],
          scope: describeOperatorAccessScope(scope)
        }
      );
    }
  };
};

export const hasSystemCheckAccess = async (input: {
  repository: Pick<FirstSliceRepository, "getWorkspaceByScope">;
  roleAssignments: AdminRoleAssignment[];
  tenantKey: string;
  workspaceKey: string;
}): Promise<boolean> => {
  const workspace = await input.repository.getWorkspaceByScope(
    input.tenantKey,
    input.workspaceKey
  );
  return Boolean(
    workspace &&
      input.roleAssignments.some(
        roleAssignment =>
          roleAssignment.role === "system_check" &&
          roleAssignment.workspaceId === workspace.workspaceId
      )
  );
};

export const listSystemCheckRoleAssignments = async (
  repository: SystemCheckRoleReader
): Promise<AdminRoleAssignment[]> => {
  const adminUsers = await repository.listAdminUsers();
  const roleAssignments = await Promise.all(
    adminUsers.map(adminUser =>
      repository.listAdminRoleAssignmentsByUserId(adminUser.adminUserId)
    )
  );
  return roleAssignments
    .flat()
    .filter(roleAssignment => roleAssignment.role === "system_check");
};

export const resolveSystemCheckAuthorizedScopes = async (
  repository: SystemCheckScopeReader,
  roleAssignments: AdminRoleAssignment[]
): Promise<GetSystemCheckAccessResponse["authorizedScopes"]> => {
  const tenants = await repository.listTenants();
  const workspacesByTenant = await Promise.all(
    tenants.map(async tenant => ({
      tenant,
      workspaces: await repository.listWorkspacesByTenantId(tenant.tenantId)
    }))
  );
  const scopes = new Map<string, GetSystemCheckAccessResponse["authorizedScopes"][number]>();
  for (const roleAssignment of roleAssignments) {
    if (!roleAssignment.tenantId || !roleAssignment.workspaceId) {
      continue;
    }
    const tenantEntry = workspacesByTenant.find(
      entry => entry.tenant.tenantId === roleAssignment.tenantId
    );
    const workspace = tenantEntry?.workspaces.find(
      item => item.workspaceId === roleAssignment.workspaceId
    );
    if (!tenantEntry || !workspace) {
      continue;
    }
    const scope = {
      tenantKey: tenantEntry.tenant.tenantKey,
      workspaceKey: workspace.workspaceKey
    };
    scopes.set(`${scope.tenantKey}\u0000${scope.workspaceKey}`, scope);
  }
  return Array.from(scopes.values()).sort(
    (left, right) =>
      left.tenantKey.localeCompare(right.tenantKey) ||
      left.workspaceKey.localeCompare(right.workspaceKey)
  );
};
