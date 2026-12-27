import { FirstSliceError } from "@testcenter-rewrite-app/application";
import type { FirstSliceRepository } from "@testcenter-rewrite-app/application";
import type { AdminRoleAssignment } from "@testcenter-rewrite-app/domain";
import type { IncomingMessage } from "node:http";
import type { RouteRuntime } from "../index.js";
import { readBearerToken } from "./bearer-token.js";
import { describeOperatorAccessScope } from "./monitor-access.js";

export type OperatorAccessScope =
  | { kind: "platform" }
  | { kind: "tenant"; tenantKey: string }
  | { kind: "workspace"; tenantKey: string; workspaceKey: string };

export const resolveOperatorAdminAccess = async (
  repository: FirstSliceRepository,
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
  runtime: RouteRuntime,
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
