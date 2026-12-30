import type {
  AdminUserDirectoryItem,
  ListAdminSessionsResponse,
  PublicAdminSession,
  PublicAdminUser
} from "@testcenter-rewrite-app/contracts";
import type {
  AdminAuditEvent,
  AdminSession,
  AdminSessionStatus,
  AdminUser
} from "@testcenter-rewrite-app/domain";

const escapeCsvCell = (value: unknown): string => {
  if (value == null) {
    return "";
  }

  const text = typeof value === "string" ? value : JSON.stringify(value) ?? "";
  return `"${text.replace(/"/g, "\"\"")}"`;
};

export const formatAdminAuditEventsCsv = (items: AdminAuditEvent[]): string => {
  const rows: unknown[][] = [
    [
      "adminAuditEventId",
      "eventType",
      "occurredAt",
      "actorAdminUserId",
      "subjectAdminUserId",
      "summary",
      "details"
    ]
  ];

  for (const item of items) {
    rows.push([
      item.adminAuditEventId,
      item.eventType,
      item.occurredAt,
      item.actorAdminUserId ?? "",
      item.subjectAdminUserId ?? "",
      item.summary,
      item.details
    ]);
  }

  return `${rows.map(row => row.map(escapeCsvCell).join(",")).join("\n")}\n`;
};

export const formatAdminUsersCsv = (items: AdminUserDirectoryItem[]): string => {
  const rows: unknown[][] = [
    [
      "adminUserId",
      "username",
      "displayName",
      "status",
      "passwordChangeRequired",
      "validFrom",
      "validTo",
      "validForMinutes",
      "firstSignedInAt",
      "createdAt",
      "roleAssignments"
    ]
  ];

  for (const item of items) {
    rows.push([
      item.adminUser.adminUserId,
      item.adminUser.username,
      item.adminUser.displayName,
      item.adminUser.status,
      item.adminUser.passwordChangeRequired,
      item.adminUser.validFrom,
      item.adminUser.validTo,
      item.adminUser.validForMinutes,
      item.adminUser.firstSignedInAt,
      item.adminUser.createdAt,
      item.roleAssignments
    ]);
  }

  return `${rows.map(row => row.map(escapeCsvCell).join(",")).join("\n")}\n`;
};

export const formatAdminSessionsCsv = (
  items: ListAdminSessionsResponse["items"]
): string => {
  const rows: unknown[][] = [
    [
      "adminSessionId",
      "adminUserId",
      "username",
      "displayName",
      "userStatus",
      "sessionStatus",
      "createdAt",
      "expiresAt",
      "revokedAt"
    ]
  ];

  for (const item of items) {
    rows.push([
      item.adminSession.adminSessionId,
      item.adminSession.adminUserId,
      item.adminUser.username,
      item.adminUser.displayName,
      item.adminUser.status,
      item.status,
      item.adminSession.createdAt,
      item.adminSession.expiresAt,
      item.adminSession.revokedAt
    ]);
  }

  return `${rows.map(row => row.map(escapeCsvCell).join(",")).join("\n")}\n`;
};

export const toPublicAdminUser = (adminUser: AdminUser): PublicAdminUser => {
  return {
    adminUserId: adminUser.adminUserId,
    username: adminUser.username,
    displayName: adminUser.displayName,
    passwordChangeRequired: adminUser.passwordChangeRequired,
    status: adminUser.status,
    customTexts: { ...adminUser.customTexts },
    validFrom: adminUser.validFrom,
    validTo: adminUser.validTo,
    validForMinutes: adminUser.validForMinutes,
    firstSignedInAt: adminUser.firstSignedInAt,
    createdAt: adminUser.createdAt
  };
};

export const toPublicAdminSession = (
  adminSession: AdminSession
): PublicAdminSession => {
  return {
    adminSessionId: adminSession.adminSessionId,
    adminUserId: adminSession.adminUserId,
    createdAt: adminSession.createdAt,
    expiresAt: adminSession.expiresAt,
    revokedAt: adminSession.revokedAt
  };
};

export const toAdminUserDirectoryItem = (item: {
  adminUser: AdminUser;
  roleAssignments: AdminUserDirectoryItem["roleAssignments"];
}): AdminUserDirectoryItem => ({
  adminUser: toPublicAdminUser(item.adminUser),
  roleAssignments: item.roleAssignments
});

export const toAdminSessionDirectoryItem = (item: {
  adminSession: AdminSession;
  adminUser: AdminUser;
  status: AdminSessionStatus;
}) => ({
  adminSession: toPublicAdminSession(item.adminSession),
  adminUser: toPublicAdminUser(item.adminUser),
  status: item.status
});
