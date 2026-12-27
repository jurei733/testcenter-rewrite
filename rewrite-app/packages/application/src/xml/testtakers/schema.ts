import { parseTestcenterSchemaVersion, testcenterSchemaVersionSupports } from "../schema-version.js";

export function rosterFeatures(schemaLocation: string) {
  const rosterSchemaVersion = parseTestcenterSchemaVersion(schemaLocation);
  const rosterSchemaSupports = (
    major: number,
    minor: number,
    patch = 0
  ): boolean =>
    testcenterSchemaVersionSupports(
      rosterSchemaVersion,
      major,
      minor,
      patch
    );
  const supportsStudyMonitorMode = rosterSchemaSupports(14, 7);
  const supportsUnrestrictedLoginAndCustomTextIds = rosterSchemaSupports(
    15,
    1
  );
  const supportsSimulationMode = rosterSchemaSupports(15, 1);
  const supportsSystemCheckLoginMode = rosterSchemaSupports(15, 2);
  const supportsMonitorProfiles = rosterSchemaSupports(15, 3);
  const supportsBookletStatePresets = rosterSchemaSupports(15, 4);
  const supportsExtendedMonitorProfiles = rosterSchemaSupports(15, 4);
  const supportsLoginViewSettings = rosterSchemaSupports(17, 6);
  const supportsNestedLoginViewSettings = rosterSchemaSupports(18, 0);
  const supportsAssetAssignments = rosterSchemaSupports(18, 0);
  const rosterSchemaLabel = rosterSchemaVersion
    ? `${rosterSchemaVersion.major}.${rosterSchemaVersion.minor}`
    : "unknown";
  const supportedLoginModes = new Set([
    "run-hot-return",
    "run-hot-restart",
    "run-trial",
    "run-review",
    "run-demo",
    "monitor-group"
  ]);
  if (supportsStudyMonitorMode) {
    supportedLoginModes.add("monitor-study");
  }
  if (supportsSimulationMode) {
    supportedLoginModes.add("run-simulation");
  }
  if (supportsSystemCheckLoginMode) {
    supportedLoginModes.add("sys-check-login");
  }

  return {
    rosterSchemaLabel,
    rosterSchemaSupports,
    supportsUnrestrictedLoginAndCustomTextIds,
    supportsMonitorProfiles,
    supportsBookletStatePresets,
    supportsExtendedMonitorProfiles,
    supportsLoginViewSettings,
    supportsNestedLoginViewSettings,
    supportsAssetAssignments,
    supportedLoginModes
  };
}

export type RosterFeatures = ReturnType<typeof rosterFeatures>;
