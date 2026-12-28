type TestcenterSchemaVersion = {
  major: number;
  minor: number;
  patch: number;
};

export const parseTestcenterSchemaVersion = (
  schemaLocation: string
): TestcenterSchemaVersion | null => {
  const match = schemaLocation.match(
    /(?:^|\/)(\d+)\.(\d+)(?:\.(\d+))?(?:\/definitions\/|(?:[?#].*)?$)/i
  );
  if (!match) {
    return null;
  }
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3] ?? 0)
  };
};

export const testcenterSchemaVersionSupports = (
  version: TestcenterSchemaVersion | null,
  major: number,
  minor: number,
  patch = 0
): boolean =>
  version === null ||
  version.major > major ||
  (version.major === major &&
    (version.minor > minor ||
      (version.minor === minor && version.patch >= patch)));

export const latestSupportedOriginalTestcenterSchemaVersion = {
  major: 18,
  minor: 0
} as const;

export const isUnsupportedFutureTestcenterSchemaVersion = (
  version: { major: number; minor: number }
): boolean =>
  version.major > latestSupportedOriginalTestcenterSchemaVersion.major ||
  (version.major === latestSupportedOriginalTestcenterSchemaVersion.major &&
    version.minor > latestSupportedOriginalTestcenterSchemaVersion.minor);
