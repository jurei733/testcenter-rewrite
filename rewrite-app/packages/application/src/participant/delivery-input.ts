import { FirstSliceError } from "../first-slice-error.js";

export const normalizeParticipantSessionId = (value: unknown): string => {
  if (typeof value !== "string" || value.trim() === "") {
    throw new FirstSliceError(
      400,
      "participant_session_id_required",
      "participantSessionId is required."
    );
  }

  return value.trim();
};

export const normalizeTestRunId = (value: unknown): string => {
  if (typeof value !== "string" || value.trim() === "") {
    throw new FirstSliceError(
      400,
      "test_run_id_required",
      "testRunId is required."
    );
  }

  return value.trim();
};

export const normalizeOptionalParticipantDeliveryId = (
  value: unknown
): string | undefined => {
  if (value === undefined || value === null) {
    return undefined;
  }
  if (
    typeof value !== "string" ||
    !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,199}$/.test(value.trim())
  ) {
    throw new FirstSliceError(
      400,
      "participant_delivery_id_invalid",
      "deliveryId must contain 1–200 URL-safe identifier characters when provided."
    );
  }
  return value.trim();
};
