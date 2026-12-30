import type {
  AdminRole,
  AdminRoleAssignment,
  AdminSession,
  AdminUser
} from "@testcenter-rewrite-app/domain";
import { FirstSliceError } from "./first-slice-error.js";
import type { FirstSliceRepository } from "./ports/repository-contracts.js";

export type AdminSessionReader = Pick<FirstSliceRepository,
  "getAdminSessionByToken" | "getAdminUserById" | "listAdminRoleAssignmentsByUserId"
>;

export const resolveAdminAccessValidUntil = (adminUser: AdminUser): string | null => {
  const candidates = [
    adminUser.validTo ? Date.parse(adminUser.validTo) : Number.NaN,
    adminUser.validForMinutes && adminUser.firstSignedInAt
      ? Date.parse(adminUser.firstSignedInAt) +
        adminUser.validForMinutes * 60_000
      : Number.NaN
  ].filter(Number.isFinite);
  return candidates.length > 0
    ? new Date(Math.min(...candidates)).toISOString()
    : null;
};

export const resolveAdminAccessFailureReason = (
  adminUser: AdminUser,
  timestamp: string
): "admin_access_not_started" | "admin_access_expired" | null => {
  const timestampMs = Date.parse(timestamp);
  if (
    adminUser.validFrom &&
    Number.isFinite(timestampMs) &&
    Date.parse(adminUser.validFrom) > timestampMs
  ) {
    return "admin_access_not_started";
  }
  const validUntil = resolveAdminAccessValidUntil(adminUser);
  return validUntil && Date.parse(validUntil) <= timestampMs
    ? "admin_access_expired"
    : null;
};

export const listAdminRoleAssignmentsForUser = async (
  repository: Pick<FirstSliceRepository, "listAdminRoleAssignmentsByUserId">,
  adminUserId: string
): Promise<AdminRoleAssignment[]> =>
  (await repository.listAdminRoleAssignmentsByUserId(adminUserId))
    .map(roleAssignment => ({
      ...roleAssignment,
      accessMode: roleAssignment.accessMode ?? "read_write",
      monitorBookletVisibility:
        roleAssignment.monitorBookletVisibility ?? "visible"
    }))
    .sort((left, right) => left.createdAt.localeCompare(right.createdAt));

export const requireActiveAdminSession = async (
  repository: AdminSessionReader,
  sessionToken: string,
  nowIso: string,
  options: { allowPasswordChangeRequired?: boolean; enforceAccessWindow?: boolean } = {}
): Promise<{
  adminUser: AdminUser;
  adminSession: AdminSession;
  roleAssignments: AdminRoleAssignment[];
}> => {
  if (!sessionToken.trim()) {
    throw new FirstSliceError(
      401,
      "admin_session_missing",
      "Admin bearer session is required."
    );
  }

  const adminSession = await repository.getAdminSessionByToken(sessionToken);
  if (
    !adminSession ||
    adminSession.revokedAt !== null ||
    Date.parse(adminSession.expiresAt) <= Date.parse(nowIso)
  ) {
    throw new FirstSliceError(
      401,
      "admin_session_invalid",
      "Admin session is invalid or expired."
    );
  }

  const adminUser = await repository.getAdminUserById(adminSession.adminUserId);
  if (!adminUser || adminUser.status !== "active") {
    throw new FirstSliceError(
      401,
      "admin_session_invalid",
      "Admin session is invalid or expired."
    );
  }

  if(options.enforceAccessWindow && resolveAdminAccessFailureReason(adminUser,nowIso))throw new FirstSliceError(401,'admin_session_invalid','Admin session is invalid or expired.');

  const roleAssignments = await listAdminRoleAssignmentsForUser(
    repository,
    adminUser.adminUserId
  );

  if (
    adminUser.passwordChangeRequired &&
    !options.allowPasswordChangeRequired &&
    !roleAssignments.some(
      roleAssignment => roleAssignment.role === "platform_admin"
    ) &&
    roleAssignments.some(
      roleAssignment =>
        roleAssignment.role === "tenant_admin" ||
        roleAssignment.role === "workspace_admin"
    )
  ) {
    throw new FirstSliceError(
      403,
      "admin_password_change_required",
      "The administrator-set password must be changed before continuing.",
      {
        adminUserId: adminUser.adminUserId,
        username: adminUser.username
      }
    );
  }

  return { adminUser, adminSession, roleAssignments };
};

export const requireAdminRole = (
  roleAssignments: AdminRoleAssignment[],
  requiredRoles: AdminRole[]
): void => {
  if (!roleAssignments.some(roleAssignment => requiredRoles.some(role => role === roleAssignment.role))) {
    throw new FirstSliceError(
      403,
      "admin_role_required",
      "The admin session does not have the required role.",
      { requiredRoles }
    );
  }
};
