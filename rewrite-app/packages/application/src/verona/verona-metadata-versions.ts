import { normalizeVeronaMajorMinorVersion } from "../source/source-assembly.js";
import {
  asVeronaMetadataRecord,
  findUnexpectedVeronaMetadataProperty,
  isVeronaMetadataUri,
  validateVeronaLanguageTaggedStrings,
  validateVeronaMetadataCode,
  validateVeronaMetadataDependencies,
  validateVeronaMetadataMaintainer,
  veronaMetadataIdentifierPattern,
  veronaMetadataMajorMinorPattern,
  veronaMetadataSemverPattern
} from "./verona-metadata-fields.js";
import type { VeronaPlayerMetadataValidation } from "./verona-metadata-fields.js";

export const validateVeronaPlayerMetadataDocument = (
  metadata: Record<string, unknown>
): VeronaPlayerMetadataValidation => {
  const metadataVersion =
    typeof metadata.metadataVersion === "string"
      ? metadata.metadataVersion
      : "";
  const metadataVersionMatch = metadataVersion.match(
    veronaMetadataMajorMinorPattern
  );
  if (!metadataVersionMatch) {
    return {
      status: "invalid",
      reason: "player metadata must declare metadataVersion as MAJOR.MINOR"
    };
  }
  const metadataMajor = Number.parseInt(metadataVersionMatch[1] ?? "", 10);
  const metadataMinor = Number.parseInt(metadataVersionMatch[2] ?? "", 10);
  if (
    metadataMajor < 1 ||
    metadataMajor > 3 ||
    (metadataMajor === 3 && metadataMinor > 1)
  ) {
    return {
      status: "unsupported",
      metadataVersion,
      reason: `declares unsupported metadataVersion '${metadataVersion}'`
    };
  }

  const strict = metadataMajor === 3;
  const compatibilityWarnings: string[] = [];
  if (strict) {
    const allowedProperties = new Set([
      "$schema",
      "id",
      "name",
      "type",
      ...(metadataMinor >= 1 ? ["model"] : []),
      "description",
      "version",
      "specVersion",
      "metadataVersion",
      "dependencies",
      "maintainer",
      "code",
      "notSupportedFeatures"
    ]);
    const unexpectedProperty = findUnexpectedVeronaMetadataProperty(
      metadata,
      allowedProperties
    );
    if (unexpectedProperty) {
      return {
        status: "invalid",
        reason: `player metadata contains unsupported property '${unexpectedProperty}' for metadataVersion '${metadataVersion}'`
      };
    }
    if (metadata["$schema"] !== undefined) {
      if (!isVeronaMetadataUri(metadata["$schema"])) {
        return {
          status: "invalid",
          reason: "player metadata field '$schema' must be an absolute URI"
        };
      }
      compatibilityWarnings.push(
        "retains the legacy '$schema' instance property"
      );
    }
  }

  const expectedType = strict ? "PLAYER" : "player";
  const usesLegacyPlayerType = strict && metadata.type === "player";
  if (metadata.type !== expectedType && !usesLegacyPlayerType) {
    return {
      status: "invalid",
      reason: `player metadata field 'type' must be '${expectedType}' for metadataVersion '${metadataVersion}'`
    };
  }
  if (usesLegacyPlayerType) {
    compatibilityWarnings.push(
      "uses the legacy lowercase 'player' module type"
    );
  }
  const id = typeof metadata.id === "string" ? metadata.id : "";
  if (!veronaMetadataIdentifierPattern.test(id)) {
    return {
      status: "invalid",
      reason: "player metadata field 'id' must start with a letter and contain only letters, digits, underscores, or hyphens"
    };
  }
  const nameError = validateVeronaLanguageTaggedStrings(
    metadata.name,
    "name",
    strict
  );
  if (nameError) {
    return { status: "invalid", reason: nameError };
  }
  if (metadata.description !== undefined) {
    const descriptionError = validateVeronaLanguageTaggedStrings(
      metadata.description,
      "description",
      strict
    );
    if (descriptionError) {
      return { status: "invalid", reason: descriptionError };
    }
  }
  const version = typeof metadata.version === "string" ? metadata.version : "";
  if (!veronaMetadataSemverPattern.test(version)) {
    return {
      status: "invalid",
      reason: "player metadata field 'version' must use SemVer MAJOR.MINOR.PATCH notation"
    };
  }
  const specVersion =
    typeof metadata.specVersion === "string"
      ? metadata.specVersion
      : "";
  if (!veronaMetadataMajorMinorPattern.test(specVersion)) {
    return {
      status: "invalid",
      reason: "player metadata field 'specVersion' must use MAJOR.MINOR notation"
    };
  }
  if (metadata.model !== undefined && typeof metadata.model !== "string") {
    return {
      status: "invalid",
      reason: "player metadata field 'model' must be a string"
    };
  }
  if (metadata.notSupportedFeatures !== undefined) {
    const features = metadata.notSupportedFeatures;
    const supportedFeatures = new Set([
      "focus-notify",
      "log-policy",
      "paging-mode",
      "navigation-denied",
      "variable-data"
    ]);
    if (
      !Array.isArray(features) ||
      features.length === 0 ||
      new Set(features).size !== features.length ||
      features.some(
        feature => typeof feature !== "string" || !supportedFeatures.has(feature)
      )
    ) {
      return {
        status: "invalid",
        reason: "player metadata field 'notSupportedFeatures' must be a non-empty unique list of known feature keys"
      };
    }
    if (strict) {
      compatibilityWarnings.push(
        "retains the legacy 'notSupportedFeatures' property"
      );
    }
  }
  const dependencies =
    strict && asVeronaMetadataRecord(metadata.dependencies)
      ? [metadata.dependencies]
      : metadata.dependencies;
  if (dependencies !== metadata.dependencies) {
    compatibilityWarnings.push(
      "uses a singleton dependency object instead of an array"
    );
  }
  const dependenciesError = validateVeronaMetadataDependencies(
    dependencies,
    metadataMajor
  );
  if (dependenciesError) {
    return { status: "invalid", reason: dependenciesError };
  }
  const maintainerError = validateVeronaMetadataMaintainer(
    metadata.maintainer,
    strict
  );
  if (maintainerError) {
    return { status: "invalid", reason: maintainerError };
  }
  const codeError = validateVeronaMetadataCode(metadata.code, strict);
  if (codeError) {
    return { status: "invalid", reason: codeError };
  }

  return {
    status: "valid",
    id,
    version,
    specVersion,
    metadataVersion,
    ...(compatibilityWarnings.length > 0
      ? { compatibilityWarnings }
      : {})
  };
};

export const validateExperimentalVeronaPlayerMetadataDocument = (
  metadata: Record<string, unknown>
): VeronaPlayerMetadataValidation => {
  if (metadata.type !== "player") {
    return {
      status: "invalid",
      reason: "experimental player metadata field 'type' must be 'player'"
    };
  }
  if (!isVeronaMetadataUri(metadata["$schema"])) {
    return {
      status: "invalid",
      reason: "experimental player metadata field '$schema' must be an absolute URI"
    };
  }

  const id = typeof metadata.id === "string" ? metadata.id : "";
  if (!veronaMetadataIdentifierPattern.test(id)) {
    return {
      status: "invalid",
      reason: "experimental player metadata field 'id' must start with a letter and contain only letters, digits, underscores, or hyphens"
    };
  }
  const nameError = validateVeronaLanguageTaggedStrings(
    metadata.name,
    "name",
    false
  );
  if (nameError) {
    return { status: "invalid", reason: nameError };
  }
  if (metadata.description !== undefined) {
    const descriptionError = validateVeronaLanguageTaggedStrings(
      metadata.description,
      "description",
      false
    );
    if (descriptionError) {
      return { status: "invalid", reason: descriptionError };
    }
  }

  const version = typeof metadata.version === "string" ? metadata.version : "";
  if (!veronaMetadataSemverPattern.test(version)) {
    return {
      status: "invalid",
      reason: "experimental player metadata field 'version' must use SemVer MAJOR.MINOR.PATCH notation"
    };
  }
  const specVersion =
    typeof metadata.specVersion === "string" ? metadata.specVersion : "";
  if (!veronaMetadataMajorMinorPattern.test(specVersion)) {
    return {
      status: "invalid",
      reason: "experimental player metadata field 'specVersion' must use MAJOR.MINOR notation"
    };
  }

  if (metadata.notSupportedFeatures !== undefined) {
    const features = metadata.notSupportedFeatures;
    if (
      !Array.isArray(features) ||
      new Set(features).size !== features.length ||
      features.some(feature => typeof feature !== "string")
    ) {
      return {
        status: "invalid",
        reason: "experimental player metadata field 'notSupportedFeatures' must be a unique string list"
      };
    }
  }
  const dependenciesError = validateVeronaMetadataDependencies(
    metadata.dependencies,
    2
  );
  if (dependenciesError) {
    return { status: "invalid", reason: dependenciesError };
  }
  const maintainerError = validateVeronaMetadataMaintainer(
    metadata.maintainer,
    false
  );
  if (maintainerError) {
    return { status: "invalid", reason: maintainerError };
  }
  const codeError = validateVeronaMetadataCode(metadata.code, false);
  if (codeError) {
    return { status: "invalid", reason: codeError };
  }

  return {
    status: "valid",
    id,
    version,
    specVersion,
    metadataVersion: "experimental-jsonld"
  };
};

export const validateLegacyVeronaPlayerMetadataDocument = (
  metadata: Record<string, unknown>
): VeronaPlayerMetadataValidation => {
  if (
    typeof metadata["@type"] !== "string" ||
    metadata["@type"].toLowerCase() !== "player"
  ) {
    return {
      status: "invalid",
      reason: "legacy player metadata field '@type' must be 'player'"
    };
  }
  if (
    metadata["@context"] !== undefined &&
    !isVeronaMetadataUri(metadata["@context"])
  ) {
    return {
      status: "invalid",
      reason: "legacy player metadata field '@context' must be an absolute URI"
    };
  }

  const id = typeof metadata["@id"] === "string" ? metadata["@id"] : "";
  if (!veronaMetadataIdentifierPattern.test(id)) {
    return {
      status: "invalid",
      reason: "legacy player metadata field '@id' must start with a letter and contain only letters, digits, underscores, or hyphens"
    };
  }
  const version = typeof metadata.version === "string" ? metadata.version : "";
  if (!veronaMetadataSemverPattern.test(version)) {
    return {
      status: "invalid",
      reason: "legacy player metadata field 'version' must use SemVer MAJOR.MINOR.PATCH notation"
    };
  }
  const apiVersion =
    typeof metadata.apiVersion === "string" ? metadata.apiVersion : "";
  const normalizedSpecVersion = normalizeVeronaMajorMinorVersion(apiVersion);
  if (!normalizedSpecVersion) {
    return {
      status: "invalid",
      reason: "legacy player metadata field 'apiVersion' must use a numeric Verona version"
    };
  }

  for (const fieldName of ["name", "description"] as const) {
    if (metadata[fieldName] === undefined) {
      if (fieldName === "name") {
        return {
          status: "invalid",
          reason: "legacy player metadata field 'name' must be a language map"
        };
      }
      continue;
    }
    const languageMap = asVeronaMetadataRecord(metadata[fieldName]);
    if (
      !languageMap ||
      Object.keys(languageMap).length === 0 ||
      Object.entries(languageMap).some(
        ([language, value]) =>
          !/^[a-z]{2}$/i.test(language) ||
          typeof value !== "string" ||
          value.length === 0
      )
    ) {
      return {
        status: "invalid",
        reason: `legacy player metadata field '${fieldName}' must be a non-empty language map`
      };
    }
  }

  if (metadata.notSupportedFeatures !== undefined) {
    const features = metadata.notSupportedFeatures;
    if (
      !Array.isArray(features) ||
      features.some(feature => typeof feature !== "string")
    ) {
      return {
        status: "invalid",
        reason: "legacy player metadata field 'notSupportedFeatures' must be a string list"
      };
    }
  }

  return {
    status: "valid",
    id,
    version,
    specVersion: normalizedSpecVersion,
    metadataVersion: "legacy-jsonld"
  };
};
