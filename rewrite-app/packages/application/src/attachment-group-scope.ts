import type { AdminRoleAssignment } from "@testcenter-rewrite-app/domain";

type AttachmentGroupAssignment = Pick<AdminRoleAssignment, "accessMode" | "groupKey">;

export function attachmentGroupKeys(
  assignments: readonly AttachmentGroupAssignment[],
  write: boolean
): string[] {
  const permittedAssignments = write
    ? assignments.filter(assignment => assignment.accessMode === "read_write")
    : assignments;
  return [...new Set(permittedAssignments.flatMap(assignment =>
    assignment.groupKey ? [assignment.groupKey] : []
  ))].sort();
}
