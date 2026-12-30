export const createVeronaPlayerMetadataV2 = (
  overrides: Record<string, unknown> = {}
): string => JSON.stringify({
  type: "player",
  id: "verona-player-simple",
  name: [{ lang: "en", value: "Simple Verona Player" }],
  version: "6.0.4",
  specVersion: "6.0",
  metadataVersion: "2.0",
  ...overrides
});

export const createVeronaPlayerMetadataV3 = (
  overrides: Record<string, unknown> = {}
): string => JSON.stringify({
  type: "PLAYER",
  id: "verona-player-simple",
  name: [{ lang: "en", value: "Simple Verona Player" }],
  version: "6.0.4",
  specVersion: "6.0",
  metadataVersion: "3.1",
  ...overrides
});

export const createLegacyVeronaPlayerMetadata = (
  overrides: Record<string, unknown> = {}
): string => JSON.stringify({
  "@context": "https://w3id.org/iqb/verona-modules",
  "@type": "player",
  "@id": "verona-player-simple",
  name: { en: "Simple Verona Player" },
  version: "2.1.0",
  apiVersion: "3.0.0",
  ...overrides
});

export const createExperimentalVeronaPlayerMetadata = (
  overrides: Record<string, unknown> = {}
): string => JSON.stringify({
  "$schema": "https://example.test/verona-module-metadata.json",
  type: "player",
  id: "verona-player-simple",
  name: [{ lang: "en", value: "Simple Verona Player" }],
  version: "4.0.0",
  specVersion: "4.0",
  notSupportedFeatures: [],
  ...overrides
});
