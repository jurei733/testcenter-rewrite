import { parseTestcenterSchemaVersion, testcenterSchemaVersionSupports } from "../schema-version.js";

export function bookletFeatures(schemaLocation: string) {
  const bookletSchemaVersion = parseTestcenterSchemaVersion(schemaLocation);
  const bookletSchemaSupports = (
    major: number,
    minor: number,
    patch = 0
  ): boolean =>
    testcenterSchemaVersionSupports(
      bookletSchemaVersion,
      major,
      minor,
      patch
    );
  const supportsWidgets = bookletSchemaSupports(18, 1);
  const supportsBookletCustomTexts = bookletSchemaSupports(13, 3);
  const supportsAdaptiveBookletStates = bookletSchemaSupports(15, 4);
  const supportsFractionalTimeMax = bookletSchemaSupports(16, 3);
  const supportsAllowedTimeMaxLeave = bookletSchemaSupports(16, 3);
  const supportsTimeMaxLeave = bookletSchemaSupports(15, 1, 6);
  return {
    supportsWidgets,
    supportsBookletCustomTexts,
    supportsAdaptiveBookletStates,
    supportsFractionalTimeMax,
    supportsAllowedTimeMaxLeave,
    supportsTimeMaxLeave
  };
}

export type BookletFeatures = ReturnType<typeof bookletFeatures>;

export type { ElementChecks } from "../element-checks.js";
