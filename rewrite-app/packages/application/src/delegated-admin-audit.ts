import type { AdminAuditEvent, AdminRole } from "@testcenter-rewrite-app/domain";

export type DelegatedAdminWorkspace = {
  tenantId: string;
  workspaceId: string;
  roles: readonly AdminRole[];
};

/** Old account-wide events carry no workspace provenance. Only admit events whose
 * persisted role snapshot is entirely within this operator's delegated scope. */
export function scopedDelegatedAdminAuditEvent(
  event: AdminAuditEvent,
  workspace: DelegatedAdminWorkspace,
  subjectAdminUserId: string
): AdminAuditEvent | undefined {
  if (event.subjectAdminUserId !== subjectAdminUserId) return undefined;
  const scopedAssignment = (assignment: unknown) => {
    if (!assignment || typeof assignment !== "object") return undefined;
    const { roleAssignmentId, role, accessMode, tenantId, workspaceId, groupKey } = assignment as Record<string, unknown>;
    if (tenantId !== workspace.tenantId || workspaceId !== workspace.workspaceId ||
        typeof roleAssignmentId !== "string" || !roleAssignmentId ||
        !workspace.roles.some(allowed => allowed === role) ||
        (accessMode !== "read_write" && accessMode !== "read_only")) return undefined;
    return { roleAssignmentId, role, accessMode, tenantId, workspaceId,
      ...(typeof groupKey === "string" ? { groupKey } : {}) };
  };

  if (event.eventType === "admin_user_created") {
    if (!Array.isArray(event.details.roleAssignments) || !event.details.roleAssignments.length) return undefined;
    const roleAssignments = event.details.roleAssignments.map(scopedAssignment);
    if (roleAssignments.some(assignment => !assignment)) return undefined;
    return { ...event, details: { roleAssignments } };
  }

  if (event.eventType === "admin_role_assigned" || event.eventType === "admin_role_revoked") {
    const assignment = scopedAssignment(event.details.native === true ? event.details : event.details.roleAssignment);
    if (assignment) return { ...event, details: { roleAssignment: assignment } };
  }
  return undefined;
}
