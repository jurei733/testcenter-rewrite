import type { AdminSession, AdminSessionStatus } from "@testcenter-rewrite-app/domain";
import { randomBytes } from "node:crypto";

export const createAdminSessionToken = (): string => randomBytes(32).toString("base64url");

export const calculateAdminSessionExpiry = (
  createdAt: string,
  sessionTtlMs: number,
  accessValidUntil: string | null = null
): string => {
  const sessionExpiryMs = Date.parse(createdAt) + sessionTtlMs;
  const accessExpiryMs = accessValidUntil
    ? Date.parse(accessValidUntil)
    : Number.NaN;
  return new Date(
    Number.isFinite(accessExpiryMs)
      ? Math.min(sessionExpiryMs, accessExpiryMs)
      : sessionExpiryMs
  ).toISOString();
};

export const resolveAdminSessionStatus = (
  adminSession: AdminSession,
  nowIso: string
): AdminSessionStatus => {
  if (adminSession.revokedAt !== null) {
    return "revoked";
  }

  return Date.parse(adminSession.expiresAt) <= Date.parse(nowIso)
    ? "expired"
    : "active";
};
