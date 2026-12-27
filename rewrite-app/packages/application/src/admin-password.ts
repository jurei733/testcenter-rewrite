import { adminPasswordPolicy, getAdminPasswordPolicyViolation } from "@testcenter-rewrite-app/contracts";
import type { AdminPasswordPolicy } from "@testcenter-rewrite-app/contracts";
import type { AdminUser } from "@testcenter-rewrite-app/domain";
import { FirstSliceError } from "./first-slice-error.js";
import { hashPassword, verifyPassword } from "./password-hash.js";

export const requireAdminPassword = (
  value: unknown,
  policy: AdminPasswordPolicy
): string => {
  const violation =
    typeof value === "string"
      ? getAdminPasswordPolicyViolation(value, policy)
      : "minimum_length";
  if (typeof value !== "string" || violation !== null) {
    const message =
      violation === "pattern"
        ? `Admin password must match the configured pattern '${policy.pattern}'.`
        : violation === "maximum_length"
          ? `Admin password must contain no more than ${policy.maximumLength} characters.`
          : `Admin password must contain at least ${policy.minimumLength} characters.`;
    throw new FirstSliceError(
      400,
      "admin_password_policy_violation",
      message,
      {
        violation,
        minimumLength: policy.minimumLength,
        maximumLength: policy.maximumLength,
        pattern: policy.pattern
      }
    );
  }

  return value;
};

export const requireAdminCredentialsPassword = (value: unknown): string => {
  if (typeof value !== "string" || value === "") {
    throw new FirstSliceError(
      401,
      "admin_credentials_invalid",
      "Admin credentials are invalid."
    );
  }

  return value;
};

export const hashAdminPassword = hashPassword;

export const verifyAdminPassword = verifyPassword;

export const requireAdminPasswordConfirmation = (
  adminUser: AdminUser,
  value: unknown
): void => {
  if (typeof value !== "string" || value === "") {
    throw new FirstSliceError(
      400,
      "admin_password_confirmation_required",
      "The acting administrator password is required for this sensitive action."
    );
  }
  if (
    value.length > adminPasswordPolicy.maximumLength ||
    !verifyAdminPassword(value, adminUser.passwordHash)
  ) {
    throw new FirstSliceError(
      403,
      "admin_password_confirmation_invalid",
      "The acting administrator password is invalid."
    );
  }
};
