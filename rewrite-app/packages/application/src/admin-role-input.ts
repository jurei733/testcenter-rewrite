import type {
  AdminRole,
  AdminRoleAccessMode,
  AdminRoleAssignment,
  MonitorViewProfile
} from "@testcenter-rewrite-app/domain";
import { FirstSliceError } from "./first-slice-error.js";
import type { FirstSliceRepository } from "./ports/repository-contracts.js";
import { normalizeMonitorViewProfiles } from "./monitor-view-profiles.js";
import { requireTenant, requireWorkspace } from "./workspace-scope.js";

const ADMIN_ROLES: AdminRole[] = [
  "platform_admin",
  "tenant_admin",
  "workspace_admin",
  "study_monitor",
  "group_monitor",
  "system_check"
];

type AdminRoleAssignmentInput = {
  role: AdminRole;
  accessMode?: AdminRoleAccessMode | "RW" | "RO";
  tenantKey?: string | null;
  workspaceKey?: string | null;
  groupKey?: string | null;
  monitorProfiles?: MonitorViewProfile[];
  monitorBookletVisibility?: AdminRoleAssignment["monitorBookletVisibility"];
};

export type ResolvedAdminRoleScope = {
  role: AdminRole;
  accessMode: AdminRoleAccessMode;
  tenantId: string | null;
  workspaceId: string | null;
  groupKey: string | null;
  monitorProfiles: MonitorViewProfile[];
  monitorBookletVisibility: AdminRoleAssignment["monitorBookletVisibility"];
};

const normalizeAdminRole = (value: unknown): AdminRole => {
  if (typeof value !== "string" || !ADMIN_ROLES.includes(value as AdminRole)) {
    throw new FirstSliceError(
      400,
      "admin_role_invalid",
      "Admin role must be a supported role."
    );
  }

  return value as AdminRole;
};

const normalizeAdminRoleAccessMode = (
  value: unknown,
  role: AdminRole
): AdminRoleAccessMode => {
  const normalized = value === undefined ? "read_write" : value;
  const accessMode =
    normalized === "RW"
      ? "read_write"
      : normalized === "RO"
        ? "read_only"
        : normalized;
  if (accessMode !== "read_write" && accessMode !== "read_only") {
    throw new FirstSliceError(
      400,
      "admin_role_access_mode_invalid",
      "Admin role accessMode must be 'read_write', 'read_only', 'RW', or 'RO'."
    );
  }
  if (accessMode === "read_only" && role !== "workspace_admin") {
    throw new FirstSliceError(
      400,
      "admin_role_access_mode_invalid",
      "Read-only access is only supported for workspace admin role assignments."
    );
  }
  return accessMode;
};

const normalizeOptionalScopeKey = (value: unknown, fieldName: string): string | null => {
  if (value === undefined || value === null) {
    return null;
  }

  if (typeof value !== "string") {
    throw new FirstSliceError(
      400,
      "admin_role_scope_invalid",
      `${fieldName} must be a string when provided.`
    );
  }

  return value.trim() || null;
};

export const normalizeAdminRoleAssignmentInputs = (
  value: AdminRoleAssignmentInput[] | undefined
): AdminRoleAssignmentInput[] => {
  if (value === undefined) {
    return [];
  }

  if (!Array.isArray(value)) {
    throw new FirstSliceError(
      400,
      "admin_role_assignments_invalid",
      "Admin role assignments must be an array."
    );
  }

  return value;
};

export const resolveAdminRoleScope = async (
  repository: Pick<FirstSliceRepository, "getTenantByKey" | "getWorkspaceByScope">,
  input: AdminRoleAssignmentInput
): Promise<ResolvedAdminRoleScope> => {
  const role = normalizeAdminRole(input.role);
  const accessMode = normalizeAdminRoleAccessMode(input.accessMode, role);
  const tenantKey = normalizeOptionalScopeKey(input.tenantKey, "tenantKey");
  const workspaceKey = normalizeOptionalScopeKey(input.workspaceKey, "workspaceKey");
  const groupKey = normalizeOptionalScopeKey(input.groupKey, "groupKey");
  const monitorProfiles = normalizeMonitorViewProfiles(input.monitorProfiles);
  const monitorBookletVisibility =
    input.monitorBookletVisibility === "collapsed" ||
    input.monitorBookletVisibility === "hidden"
      ? input.monitorBookletVisibility
      : "visible";

  if (
    input.monitorBookletVisibility !== undefined &&
    input.monitorBookletVisibility !== "visible" &&
    input.monitorBookletVisibility !== "collapsed" &&
    input.monitorBookletVisibility !== "hidden"
  ) {
    throw new FirstSliceError(
      400,
      "admin_monitor_booklet_visibility_invalid",
      "Monitor booklet visibility must be 'visible', 'collapsed', or 'hidden'."
    );
  }

  if (
    input.monitorBookletVisibility !== undefined &&
    role !== "group_monitor" &&
    role !== "study_monitor"
  ) {
    throw new FirstSliceError(
      400,
      "admin_monitor_booklet_visibility_invalid",
      "Monitor booklet visibility may only be assigned to group or study monitor roles."
    );
  }

  if (
    monitorProfiles.length > 0 &&
    role !== "group_monitor" &&
    role !== "study_monitor"
  ) {
    throw new FirstSliceError(
      400,
      "admin_monitor_profiles_invalid",
      "Monitor profiles may only be assigned to group or study monitor roles."
    );
  }

  if (role === "platform_admin") {
    if (tenantKey || workspaceKey || groupKey) {
      throw new FirstSliceError(
        400,
        "admin_role_scope_invalid",
        "Platform admin role assignments must not include tenant, workspace, or group scope."
      );
    }

    return {
      role,
      accessMode,
      tenantId: null,
      workspaceId: null,
      groupKey: null,
      monitorProfiles,
      monitorBookletVisibility
    };
  }

  if (!tenantKey) {
    throw new FirstSliceError(
      400,
      "admin_role_scope_invalid",
      "Tenant-scoped admin roles require tenantKey."
    );
  }

  if (role === "tenant_admin") {
    if (workspaceKey || groupKey) {
      throw new FirstSliceError(
        400,
        "admin_role_scope_invalid",
        "Tenant admin role assignments must not include workspaceKey or groupKey."
      );
    }

    const tenant = await requireTenant(repository, tenantKey);
    return {
      role,
      accessMode,
      tenantId: tenant.tenantId,
      workspaceId: null,
      groupKey: null,
      monitorProfiles,
      monitorBookletVisibility
    };
  }

  if (!workspaceKey) {
    throw new FirstSliceError(
      400,
      "admin_role_scope_invalid",
      "Workspace-scoped role assignments require tenantKey and workspaceKey."
    );
  }

  const workspace = await requireWorkspace(repository, tenantKey, workspaceKey);
  if (role === "group_monitor" && !groupKey) {
    throw new FirstSliceError(
      400,
      "admin_role_scope_invalid",
      "Group monitor role assignments require groupKey."
    );
  }
  if (role !== "group_monitor" && groupKey) {
    throw new FirstSliceError(
      400,
      "admin_role_scope_invalid",
      "Only group monitor role assignments may include groupKey."
    );
  }
  return {
    role,
    accessMode,
    tenantId: workspace.tenantId,
    workspaceId: workspace.workspaceId,
    groupKey: role === "group_monitor" ? groupKey : null,
    monitorProfiles,
    monitorBookletVisibility
  };
};

export const isSameAdminRoleScope = (
  roleAssignment: AdminRoleAssignment,
  scope: ResolvedAdminRoleScope
): boolean =>
  (roleAssignment.role === scope.role || scope.role === 'workspace_admin' && roleAssignment.role === 'native_workspace_opaque') &&
  roleAssignment.tenantId === scope.tenantId &&
  roleAssignment.workspaceId === scope.workspaceId &&
  roleAssignment.groupKey === scope.groupKey;
