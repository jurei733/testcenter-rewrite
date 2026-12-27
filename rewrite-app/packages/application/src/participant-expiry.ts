import type { ParticipantRosterEntry } from "@testcenter-rewrite-app/domain";

export const resolveParticipantSessionValidUntil = (
  rosterEntry: Pick<ParticipantRosterEntry, "validTo" | "validForMinutes"> | null,
  createdAt: string
): string | null => {
  if (!rosterEntry) {
    return null;
  }
  const candidates = [
    rosterEntry.validTo ? Date.parse(rosterEntry.validTo) : Number.NaN,
    rosterEntry.validForMinutes
      ? Date.parse(createdAt) + rosterEntry.validForMinutes * 60_000
      : Number.NaN
  ].filter(Number.isFinite);
  return candidates.length > 0
    ? new Date(Math.min(...candidates)).toISOString()
    : null;
};
