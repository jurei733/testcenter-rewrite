import type { TestRunStatus } from "@testcenter-rewrite-app/domain";
import { FirstSliceError } from "../first-slice-error.js";

const TEST_RUN_PROGRESS_STATUSES: Array<
  Extract<TestRunStatus, "running" | "paused">
> = ["running", "paused"];

export const normalizeTestRunProgressStatus = (
  value: unknown
): Extract<TestRunStatus, "running" | "paused"> => {
  if (
    typeof value !== "string" ||
    !TEST_RUN_PROGRESS_STATUSES.includes(
      value as Extract<TestRunStatus, "running" | "paused">
    )
  ) {
    throw new FirstSliceError(
      400,
      "test_run_progress_status_invalid",
      "Test run progress status must be 'running' or 'paused'."
    );
  }

  return value as Extract<TestRunStatus, "running" | "paused">;
};

export const normalizeOptionalRuntimeBookletKey = (value: unknown): string | undefined => {
  if (value === undefined || value === null) {
    return undefined;
  }

  if (typeof value !== "string") {
    throw new FirstSliceError(
      400,
      "booklet_key_invalid",
      "bookletKey must be a string when provided."
    );
  }

  return value.trim() || undefined;
};

export const normalizeOptionalCurrentUnitKey = (value: unknown): string | null => {
  if (value === undefined || value === null) {
    return null;
  }

  if (typeof value !== "string") {
    throw new FirstSliceError(
      400,
      "current_unit_key_invalid",
      "currentUnitKey must be a string when provided."
    );
  }

  return value.trim() || null;
};

export const normalizeOptionalResponseUnitKey = (value: unknown): string | null => {
  if (value === undefined || value === null) {
    return null;
  }

  if (typeof value !== "string") {
    throw new FirstSliceError(
      400,
      "response_unit_key_invalid",
      "responseUnitKey must be a string when provided."
    );
  }

  return value.trim() || null;
};

export const normalizeOptionalUnitResponse = (value: unknown): string | null => {
  if (value === undefined || value === null) {
    return null;
  }

  if (typeof value !== "string") {
    throw new FirstSliceError(
      400,
      "unit_response_invalid",
      "unitResponse must be a string when provided."
    );
  }

  return value;
};

export const normalizeTransientUnitResponses = (
  value: unknown
): Record<string, string> => {
  if (value === undefined || value === null) {
    return {};
  }
  if (typeof value !== "object" || Array.isArray(value)) {
    throw new FirstSliceError(
      400,
      "transient_unit_responses_invalid",
      "transientUnitResponses must be an object when provided."
    );
  }
  return Object.fromEntries(
    Object.entries(value).map(([unitKey, response]) => {
      const normalizedUnitKey = unitKey.trim();
      if (!normalizedUnitKey || typeof response !== "string") {
        throw new FirstSliceError(
          400,
          "transient_unit_responses_invalid",
          "Every transient response must use a non-empty Unit key and string value."
        );
      }
      return [normalizedUnitKey, response];
    })
  );
};
