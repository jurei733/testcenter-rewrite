export const normalizeExactFilter = (value: string | undefined): string | undefined => {
  const normalizedValue = value?.trim();
  return normalizedValue ? normalizedValue : undefined;
};

export const resolveOperatorReadLimit = (
  limit: number | undefined,
  maximum = 500
): number => Math.max(1, Math.min(limit ?? maximum, maximum));
