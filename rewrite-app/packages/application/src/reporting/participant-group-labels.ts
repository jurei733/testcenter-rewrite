import type { ParticipantRosterEntry } from "@testcenter-rewrite-app/domain";

export const resolveParticipantGroupLabel = (
  rosterEntry: Pick<ParticipantRosterEntry, "groupKey" | "groupLabel"> | null | undefined,
  fallbackGroupKey: string
): string => rosterEntry?.groupLabel?.trim() || fallbackGroupKey;

export const buildParticipantGroupLabels = (
  rosterEntries: ParticipantRosterEntry[]
): Map<string, string> => {
  const labels = new Map<string, string>();
  for (const rosterEntry of [...rosterEntries].sort(
    (left, right) =>
      right.importedAt.localeCompare(left.importedAt) ||
      left.loginKey.localeCompare(right.loginKey)
  )) {
    const existingLabel = labels.get(rosterEntry.groupKey);
    if (
      existingLabel === undefined ||
      (existingLabel === rosterEntry.groupKey && rosterEntry.groupLabel?.trim())
    ) {
      labels.set(
        rosterEntry.groupKey,
        resolveParticipantGroupLabel(rosterEntry, rosterEntry.groupKey)
      );
    }
  }
  return labels;
};
