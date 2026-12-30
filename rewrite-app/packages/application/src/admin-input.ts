import type { AdminUserAccessStatus } from "@testcenter-rewrite-app/contracts";
import type { AdminUser, AdminUserStatus } from "@testcenter-rewrite-app/domain";
import { resolveAdminAccessFailureReason } from "./admin-access.js";
import { FirstSliceError } from "./first-slice-error.js";

const ADMIN_USER_STATUSES: AdminUserStatus[] = ["active", "disabled"];

export const normalizeAdminUsername = (value: unknown): string => {
  if (typeof value !== "string" || value.trim() === "") {
    throw new FirstSliceError(
      400,
      "admin_username_required",
      "Admin username is required."
    );
  }

  return value.trim().toLowerCase();
};

export const normalizeAdminDisplayName = (
  value: unknown,
  fallbackDisplayName: string
): string => {
  if (value === undefined || value === null) {
    return fallbackDisplayName;
  }

  if (typeof value !== "string") {
    throw new FirstSliceError(
      400,
      "admin_display_name_invalid",
      "Admin display name must be a string."
    );
  }

  return value.trim() || fallbackDisplayName;
};

export const normalizeAdminCustomTexts = (value: unknown): Record<string, string> => {
  if (value === undefined || value === null) {
    return {};
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new FirstSliceError(
      400,
      "admin_custom_texts_invalid",
      "Admin custom texts must be a key-value object."
    );
  }
  const entries = Object.entries(value);
  if (entries.length > 250) {
    throw new FirstSliceError(
      400,
      "admin_custom_texts_too_large",
      "Admin custom texts must not contain more than 250 keys."
    );
  }
  const customTexts: Array<[string, string]> = [];
  let totalBytes = 0;
  for (const [rawKey, rawValue] of entries) {
    const key = rawKey.trim();
    if (
      !/^[A-Za-z_][A-Za-z0-9_.-]*$/.test(key) ||
      key.length > 120 ||
      typeof rawValue !== "string"
    ) {
      throw new FirstSliceError(
        400,
        "admin_custom_texts_invalid",
        `Admin custom text key '${rawKey || "missing"}' or its value is invalid.`
      );
    }
    const text = rawValue;
    const valueBytes = Buffer.byteLength(text, "utf8");
    totalBytes += Buffer.byteLength(key, "utf8") + valueBytes;
    if (valueBytes > 10_000 || totalBytes > 250_000) {
      throw new FirstSliceError(
        400,
        "admin_custom_texts_too_large",
        "Admin custom texts exceed the supported size limit."
      );
    }
    customTexts.push([key, text]);
  }
  return Object.fromEntries(customTexts);
};

export const normalizeAdminUserStatus = (value: unknown): AdminUserStatus => {
  if (
    typeof value !== "string" ||
    !ADMIN_USER_STATUSES.includes(value as AdminUserStatus)
  ) {
    throw new FirstSliceError(
      400,
      "admin_user_status_invalid",
      "Admin user status must be 'active' or 'disabled'."
    );
  }

  return value as AdminUserStatus;
};

const normalizeOptionalAdminAccessTimestamp = (
  value: unknown,
  fieldName: "validFrom" | "validTo"
): string | null => {
  if (value === undefined || value === null || value === "") {
    return null;
  }
  if (typeof value !== "string" || !Number.isFinite(Date.parse(value))) {
    throw new FirstSliceError(
      400,
      "admin_access_window_invalid",
      `${fieldName} must be a valid ISO timestamp when provided.`
    );
  }
  return new Date(Date.parse(value)).toISOString();
};

const normalizeOptionalAdminValidForMinutes = (value: unknown): number | null => {
  if (value === undefined || value === null || value === "") {
    return null;
  }
  if (
    typeof value !== "number" ||
    !Number.isInteger(value) ||
    value < 1 ||
    value > 5_256_000
  ) {
    throw new FirstSliceError(
      400,
      "admin_access_window_invalid",
      "validForMinutes must be an integer from 1 through 5256000 when provided."
    );
  }
  return value;
};

export const normalizeAdminAccessWindow = (input: {
  validFrom?: unknown;
  validTo?: unknown;
  validForMinutes?: unknown;
}): Pick<AdminUser, "validFrom" | "validTo" | "validForMinutes"> => {
  const validFrom = normalizeOptionalAdminAccessTimestamp(
    input.validFrom,
    "validFrom"
  );
  const validTo = normalizeOptionalAdminAccessTimestamp(input.validTo, "validTo");
  if (validFrom && validTo && Date.parse(validFrom) > Date.parse(validTo)) {
    throw new FirstSliceError(
      400,
      "admin_access_window_invalid",
      "validFrom must not be later than validTo."
    );
  }
  return {
    validFrom,
    validTo,
    validForMinutes: normalizeOptionalAdminValidForMinutes(
      input.validForMinutes
    )
  };
};

export const resolveAdminUserAccessStatus = (
  adminUser: AdminUser,
  timestamp: string
): AdminUserAccessStatus => {
  const failureReason = resolveAdminAccessFailureReason(adminUser, timestamp);
  if (failureReason === "admin_access_not_started") {
    return "scheduled";
  }
  return failureReason === "admin_access_expired" ? "expired" : "available";
};
