import type { ParticipantRosterEntry } from "@testcenter-rewrite-app/domain";
import { FirstSliceError } from "../first-slice-error.js";

export const assertParticipantAccessWindow = (
  rosterEntry: Pick<ParticipantRosterEntry, "validFrom" | "validTo"> | null,
  timestamp: string,
  sessionValidUntil?: string | null
): void => {
  const timestampMs = Date.parse(timestamp);
  const validTo = rosterEntry?.validTo ?? null;
  const effectiveValidUntil = [validTo, sessionValidUntil]
    .filter((value): value is string => Boolean(value))
    .sort()[0] ?? null;
  if (
    effectiveValidUntil &&
    Number.isFinite(timestampMs) &&
    Date.parse(effectiveValidUntil) < timestampMs
  ) {
    throw new FirstSliceError(
      410,
      "participant_access_expired",
      `Participant access expired at '${effectiveValidUntil}'.`,
      { validUntil: effectiveValidUntil }
    );
  }
  const validFrom = rosterEntry?.validFrom ?? null;
  if (
    validFrom &&
    Number.isFinite(timestampMs) &&
    Date.parse(validFrom) > timestampMs
  ) {
    throw new FirstSliceError(
      401,
      "participant_access_not_started",
      `Participant access starts at '${validFrom}'.`,
      { validFrom }
    );
  }
};
