import type { ListAdminUsersResponse } from "@testcenter-rewrite-app/contracts";
import type { AdminRole } from "@testcenter-rewrite-app/domain";
import { parseJsonDocument } from "./rewrite-app-shell.readers";
import type { ShellOpsState } from "./rewrite-app-shell.state";

export function isAdminAccessWindowValid(
  validFromInput: unknown,
  validToInput: unknown,
  validForMinutesInput: unknown
): boolean {
  const validFrom = String(validFromInput ?? "").trim();
  const validTo = String(validToInput ?? "").trim();
  const validForMinutes = String(validForMinutesInput ?? "").trim();
  const parsedValidFrom = validFrom === "" ? null : Date.parse(validFrom);
  const parsedValidTo = validTo === "" ? null : Date.parse(validTo);

  if (
    (parsedValidFrom !== null && !Number.isFinite(parsedValidFrom)) ||
    (parsedValidTo !== null && !Number.isFinite(parsedValidTo)) ||
    (parsedValidFrom !== null &&
      parsedValidTo !== null &&
      parsedValidFrom > parsedValidTo)
  ) {
    return false;
  }

  if (validForMinutes === "") {
    return true;
  }
  const parsedValidForMinutes = Number(validForMinutes);
  return (
    Number.isInteger(parsedValidForMinutes) &&
    parsedValidForMinutes >= 1 &&
    parsedValidForMinutes <= 5_256_000
  );
}

export function isScopedAdminRoleInputComplete(
  role: AdminRole,
  tenantKey: string,
  workspaceKey: string,
  groupKey: string
): boolean {
  if (role === "platform_admin") {
    return true;
  }

  if (role === "tenant_admin") {
    return tenantKey.trim() !== "";
  }

  if (role === "group_monitor") {
    return (
      tenantKey.trim() !== "" &&
      workspaceKey.trim() !== "" &&
      groupKey.trim() !== ""
    );
  }

  return tenantKey.trim() !== "" && workspaceKey.trim() !== "";
}

export function describeAdminRoleTarget(
  ops: Pick<ShellOpsState,
    "adminRoleRole" | "adminRoleTenantKey" | "adminRoleAccessMode" | "adminRoleWorkspaceKey" | "adminRoleGroupKey">
): string {
  const role = ops.adminRoleRole;
  if (role === "platform_admin") {
    return role;
  }
  if (role === "tenant_admin") {
    return `${role} / ${ops.adminRoleTenantKey.trim() || "missing tenant"}`;
  }
  return [
    role,
    ops.adminRoleAccessMode,
    ops.adminRoleTenantKey.trim() || "missing tenant",
    ops.adminRoleWorkspaceKey.trim() || "missing workspace",
    ...(role === "group_monitor"
      ? [ops.adminRoleGroupKey.trim() || "missing group"]
      : [])
  ].join(" / ");

}

export function revokesPlatformRole(
  ops: Pick<ShellOpsState, "adminUsersView" | "adminRevokeTargetUserId" | "adminRevokeRoleAssignmentId">
): boolean {
  const payload = parseJsonDocument<ListAdminUsersResponse>(
    ops.adminUsersView
  );
  return Boolean(
    payload?.items.some(item =>
      item.adminUser.adminUserId ===
        ops.adminRevokeTargetUserId.trim() &&
      item.roleAssignments.some(
        roleAssignment =>
          roleAssignment.roleAssignmentId ===
            ops.adminRevokeRoleAssignmentId.trim() &&
          roleAssignment.role === "platform_admin"
      )
    )
  );

}

export function isMonitorRole(role: AdminRole): boolean {
  return role === "study_monitor" || role === "group_monitor";
}
