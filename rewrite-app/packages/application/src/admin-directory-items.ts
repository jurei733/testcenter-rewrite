import type { AdminRoleAssignment, AdminUser } from "@testcenter-rewrite-app/domain";
import { listAdminRoleAssignmentsForUser } from "./admin-access.js";
import { FirstSliceError } from "./first-slice-error.js";
import type { FirstSliceRepository } from "./ports/repository-contracts.js";

export const requireAdminUser = async (
  repository: Pick<FirstSliceRepository, "getAdminUserById">,
  adminUserId: string
): Promise<AdminUser> => {
  const adminUser = await repository.getAdminUserById(adminUserId);
  if (!adminUser) {
    throw new FirstSliceError(
      404,
      "admin_user_not_found",
      `Admin user '${adminUserId}' was not found.`
    );
  }

  return adminUser;
};

export const summarizeAdminRoleAssignment = (
  roleAssignment: AdminRoleAssignment
): Record<string, string | null> => ({
  roleAssignmentId: roleAssignment.roleAssignmentId,
  role: roleAssignment.role,
  accessMode: roleAssignment.accessMode,
  tenantId: roleAssignment.tenantId,
  workspaceId: roleAssignment.workspaceId,
  groupKey: roleAssignment.groupKey,
  monitorProfileIds: roleAssignment.monitorProfiles
    .map(profile => profile.profileId)
    .join(",")
});

export const createAdminUserDirectoryItem = async (
  repository: Pick<FirstSliceRepository, "listAdminRoleAssignmentsByUserId">,
  adminUser: AdminUser
): Promise<{ adminUser: AdminUser; roleAssignments: AdminRoleAssignment[] }> => ({
  adminUser,
  roleAssignments: await listAdminRoleAssignmentsForUser(
    repository,
    adminUser.adminUserId
  )
});
