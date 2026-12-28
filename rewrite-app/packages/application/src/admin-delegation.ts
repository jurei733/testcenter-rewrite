import type { DelegatedAdminReadScope } from "@testcenter-rewrite-app/contracts";
import type { AdminRole, AdminRoleAssignment } from "@testcenter-rewrite-app/domain";
import { listAdminRoleAssignmentsForUser, requireActiveAdminSession } from "./admin-access.js";
import type { DelegatedAdminWorkspace } from "./delegated-admin-audit.js";
import { FirstSliceError } from "./first-slice-error.js";
import type { FirstSliceRepository } from "./ports/repository-contracts.js";

export const hasAdminManagementRole = (
  roleAssignments: AdminRoleAssignment[]
): boolean =>
  roleAssignments.some(
    roleAssignment =>
      roleAssignment.role === "platform_admin" ||
      roleAssignment.role === "tenant_admin" ||
      (roleAssignment.role === "workspace_admin" &&
        (roleAssignment.accessMode ?? "read_write") === "read_write")
  );

export const requireAdminManagementRole = (
  roleAssignments: AdminRoleAssignment[]
): void => {
  if (!hasAdminManagementRole(roleAssignments)) {
    throw new FirstSliceError(
      403,
      "admin_role_required",
      "The admin session does not have an administrative delegation role.",
      {
        requiredRoles: ["platform_admin", "tenant_admin", "workspace_admin"]
      }
    );
  }
};

type AdminDelegationScope = Pick<
  AdminRoleAssignment,
  "role" | "tenantId" | "workspaceId"
>;

export const canDelegateAdminRoleScope = (
  actorRoleAssignments: AdminRoleAssignment[],
  targetScope: AdminDelegationScope
): boolean => {
  if (
    actorRoleAssignments.some(
      roleAssignment => roleAssignment.role === "platform_admin"
    )
  ) {
    return true;
  }

  if (
    targetScope.role !== "platform_admin" &&
    targetScope.tenantId !== null &&
    actorRoleAssignments.some(
      roleAssignment =>
        roleAssignment.role === "tenant_admin" &&
        roleAssignment.tenantId === targetScope.tenantId
    )
  ) {
    return true;
  }

  return (
    targetScope.tenantId !== null &&
    targetScope.workspaceId !== null &&
    ["study_monitor", "group_monitor", "system_check"].includes(
      targetScope.role
    ) &&
    actorRoleAssignments.some(
      roleAssignment =>
        roleAssignment.role === "workspace_admin" &&
        (roleAssignment.accessMode ?? "read_write") === "read_write" &&
        roleAssignment.tenantId === targetScope.tenantId &&
        roleAssignment.workspaceId === targetScope.workspaceId
    )
  );
};

export const requireAdminDelegationScope = (
  actorRoleAssignments: AdminRoleAssignment[],
  targetScope: AdminDelegationScope
): void => {
  if (!canDelegateAdminRoleScope(actorRoleAssignments, targetScope)) {
    throw new FirstSliceError(
      403,
      "admin_delegation_scope_required",
      "The admin session cannot manage the requested admin scope.",
      {
        role: targetScope.role,
        tenantId: targetScope.tenantId,
        workspaceId: targetScope.workspaceId
      }
    );
  }
};

const delegatedWorkspaceAdminRoles: readonly AdminRole[] = ["study_monitor", "group_monitor", "system_check", "workspace_admin"];

export const rolesDelegatableInWorkspace = (
  actorRoles: AdminRoleAssignment[],
  scope: { tenantId: string; workspaceId: string }
): AdminRole[] => delegatedWorkspaceAdminRoles.filter(role => canDelegateAdminRoleScope(actorRoles, { ...scope, role }));

const delegatedAdminReadDenied = () => new FirstSliceError(
  403, "admin_delegation_scope_required", "The admin session cannot read the requested delegated scope."
);

type DelegatedAdminRead = DelegatedAdminWorkspace & { actorAdminUserId: string };

export const hasExclusiveDelegatedTarget = (
  scope: DelegatedAdminRead,
  adminUserId: string,
  roles: AdminRoleAssignment[]
): boolean => adminUserId !== scope.actorAdminUserId && roles.length > 0 && roles.every(role =>
  role.tenantId === scope.tenantId && role.workspaceId === scope.workspaceId &&
  scope.roles.some(allowed => allowed === role.role)
);

export const requireDelegatedAdminRead = async (
  repository: Pick<FirstSliceRepository,
    | "getAdminUserById"
    | "getTenantByKey"
    | "getWorkspaceByScope"
    | "listAdminRoleAssignmentsByUserId"
  >,
  session: Awaited<ReturnType<typeof requireActiveAdminSession>>,
  selection: DelegatedAdminReadScope,
  targetAdminUserId?: string
): Promise<DelegatedAdminRead> => {
  const { adminUser, roleAssignments } = session;
  if (adminUser.passwordChangeRequired || !hasAdminManagementRole(roleAssignments) ||
      roleAssignments.some(role => role.role === "platform_admin")) throw delegatedAdminReadDenied();
  const tenant = await repository.getTenantByKey(selection.tenantKey);
  const workspace = await repository.getWorkspaceByScope(selection.tenantKey, selection.workspaceKey);
  if (tenant?.status !== "active" || workspace?.status !== "active" || tenant.tenantId !== workspace.tenantId) {
    throw delegatedAdminReadDenied();
  }
  const roles = rolesDelegatableInWorkspace(roleAssignments, workspace);
  if (!roles.length) throw delegatedAdminReadDenied();
  const scope = { tenantId: workspace.tenantId, workspaceId: workspace.workspaceId, roles, actorAdminUserId: adminUser.adminUserId };
  if (targetAdminUserId !== undefined) {
    const target = await repository.getAdminUserById(targetAdminUserId);
    if (!target || !hasExclusiveDelegatedTarget(scope, targetAdminUserId,
      await listAdminRoleAssignmentsForUser(repository, targetAdminUserId))) throw delegatedAdminReadDenied();
  }
  return scope;
};

export const requireDelegatedAdminReadTarget = (id: string | undefined): string => {
  if (!id) throw new FirstSliceError(400, "delegated_admin_scope_invalid", "An exact target account is required.");
  return id;
};

export const canManageAdminUser = (
  actorRoleAssignments: AdminRoleAssignment[],
  targetRoleAssignments: AdminRoleAssignment[]
): boolean =>
  actorRoleAssignments.some(
    roleAssignment => roleAssignment.role === "platform_admin"
  ) ||
  (targetRoleAssignments.length > 0 &&
    targetRoleAssignments.every(roleAssignment =>
      canDelegateAdminRoleScope(actorRoleAssignments, roleAssignment)
    ));

export const requireManageableAdminUser = (
  actorRoleAssignments: AdminRoleAssignment[],
  targetRoleAssignments: AdminRoleAssignment[]
): void => {
  if (!canManageAdminUser(actorRoleAssignments, targetRoleAssignments)) {
    throw new FirstSliceError(
      403,
      "admin_delegation_scope_required",
      "The admin session cannot manage the requested admin user."
    );
  }
};
