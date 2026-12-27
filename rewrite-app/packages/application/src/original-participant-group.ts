import type { OriginalParticipantGroup } from "@testcenter-rewrite-app/domain";

// Source uses german2_ci: de-DE-u-ks-level2, case insensitive and accent sensitive.
// Compare within a locked workspace instead of inventing a lowercase Unicode key.
const groupCollator = new Intl.Collator("de-DE-u-ks-level2", { usage: "sort", sensitivity: "accent" });

export const compareOriginalParticipantGroupKeys = (left: string, right: string): number => groupCollator.compare(left, right);

export const originalParticipantGroupKeysEqual = (left: string, right: string): boolean =>
  compareOriginalParticipantGroupKeys(left, right) === 0;

/** Match one selection against many stored keys with the original collation. */
export function createOriginalGroupKeyMatcher(selection: ReadonlySet<string>): (groupKey: string) => boolean {
  const keys = [...selection].sort(compareOriginalParticipantGroupKeys);
  return groupKey => {
    let low = 0, high = keys.length - 1;
    while (low <= high) {
      const middle = (low + high) >>> 1;
      const comparison = compareOriginalParticipantGroupKeys(keys[middle]!, groupKey);
      if (comparison === 0) return true;
      if (comparison < 0) low = middle + 1;
      else high = middle - 1;
    }
    return false;
  };
}

export const prepareOriginalParticipantGroup = (input: {
  tenantId: string;
  workspaceId: string;
  groupKey: string;
  groupLabel: string;
  createdAt: string;
}): OriginalParticipantGroup => {
  if ([input.tenantId, input.workspaceId, input.groupKey].some(value => typeof value !== "string" || !value.length) ||
      typeof input.groupLabel !== "string" || !input.groupLabel.length || typeof input.createdAt !== "string" ||
      !Number.isFinite(Date.parse(input.createdAt))) {
    throw new TypeError("Original participant group requires a scope, name, label and server timestamp.");
  }
  return {
    tenantId: input.tenantId, workspaceId: input.workspaceId,
    groupKey: input.groupKey, groupLabel: input.groupLabel,
    createdAt: input.createdAt, lastModifiedAt: input.createdAt
  };
};
