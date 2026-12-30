import type { AdminRoleAssignment } from "@testcenter-rewrite-app/domain";

export type OperatorAccessMode =
  | "admin"
  | "admin_read_only"
  | "study_monitor"
  | "group_monitor"
  | "system_check"
  | "unassigned";

export const resolveOperatorAccessMode = (
  roleAssignments: ReadonlyArray<
    Pick<AdminRoleAssignment, "role"> &
      Partial<Pick<AdminRoleAssignment, "accessMode">>
  >
): OperatorAccessMode => {
  if (
    roleAssignments.some(
      ({ role, accessMode }) =>
        role === "platform_admin" ||
        role === "tenant_admin" ||
        (role === "workspace_admin" && accessMode !== "read_only")
    )
  ) {
    return "admin";
  }
  if (roleAssignments.some(({ role }) => role === "workspace_admin")) {
    return "admin_read_only";
  }
  if (roleAssignments.some(({ role }) => role === "study_monitor")) {
    return "study_monitor";
  }
  if (roleAssignments.some(({ role }) => role === "group_monitor")) {
    return "group_monitor";
  }
  if (roleAssignments.some(({ role }) => role === "system_check")) {
    return "system_check";
  }
  return "unassigned";
};
