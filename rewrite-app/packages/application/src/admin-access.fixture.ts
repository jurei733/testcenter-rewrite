import type { AdminRoleAssignment } from "@testcenter-rewrite-app/domain";
import type { AdminSessionReader } from "./admin-access.js";

export const adminStamp = "2026-03-01T10:00:00.000Z";
export const adminUserId = "admin";

type Access = Pick<AdminRoleAssignment, "role" | "accessMode"> &
  Partial<Pick<AdminRoleAssignment, "tenantId" | "workspaceId" | "groupKey">>;

export function adminReader(calls: string[], access?: Access): AdminSessionReader {
  return {
    async getAdminSessionByToken(token) {
      calls.push("session");
      return {
        token, adminUserId, adminSessionId: "session", createdAt: adminStamp,
        expiresAt: "2026-03-01T11:00:00.000Z", revokedAt: null
      };
    },
    async getAdminUserById() {
      calls.push("user");
      return {
        adminUserId, username: "admin", displayName: "Admin", status: "active", customTexts: {},
        validFrom: null, validTo: null, validForMinutes: null, firstSignedInAt: null,
        passwordHash: "", passwordChangeRequired: false, createdAt: adminStamp
      };
    },
    async listAdminRoleAssignmentsByUserId() {
      calls.push("roles");
      return access ? [{
        adminUserId, roleAssignmentId: "role", createdAt: adminStamp,
        tenantId: null, workspaceId: null, groupKey: null,
        monitorProfiles: [], monitorBookletVisibility: "visible", ...access
      }] : [];
    }
  };
}
