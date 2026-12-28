export const normalizeExactFilter = (value: string | undefined): string | undefined => {
  const normalizedValue = value?.trim();
  return normalizedValue ? normalizedValue : undefined;
};

export const resolveOperatorReadLimit = (
  limit: number | undefined,
  maximum = 500
): number => Math.max(1, Math.min(limit ?? maximum, maximum));

export type RosterFilters = {
  loginKey?: string;
  groupKey?: string;
  groupKeys?: string[];
  bookletKey?: string;
};

export function normalizeRosterFilters(input: RosterFilters): RosterFilters {
  return {
    loginKey: normalizeExactFilter(input.loginKey),
    groupKey: normalizeExactFilter(input.groupKey),
    groupKeys: input.groupKeys
      ?.map(groupKey => normalizeExactFilter(groupKey))
      .filter((groupKey): groupKey is string => Boolean(groupKey)),
    bookletKey: normalizeExactFilter(input.bookletKey)
  };
}

export type RunFilters = {
  participantSessionId?: string;
  testRunId?: string;
  unitKey?: string;
};

export function normalizeRunFilters(input: RunFilters): RunFilters {
  return {
    participantSessionId: normalizeExactFilter(input.participantSessionId),
    testRunId: normalizeExactFilter(input.testRunId),
    unitKey: normalizeExactFilter(input.unitKey)
  };
}
