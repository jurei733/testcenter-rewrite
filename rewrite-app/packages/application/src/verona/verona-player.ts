import { readVeronaLegacyHtmlMetadata } from "@testcenter-rewrite-app/contracts";
import { normalizeVeronaMajorMinorVersion } from "../source/source-assembly.js";
import { veronaMetadataIdentifierPattern, veronaMetadataSemverPattern } from "./verona-metadata-fields.js";
import type { VeronaPlayerMetadataValidation } from "./verona-metadata-fields.js";
import {
  validateExperimentalVeronaPlayerMetadataDocument,
  validateLegacyVeronaPlayerMetadataDocument,
  validateVeronaPlayerMetadataDocument
} from "./verona-metadata-versions.js";
import { parseXmlAttributes, readXmlAttribute } from "../xml/xml-content-fields.js";

const parseVeronaPlayerReference = (
  playerKey: string
): { id: string; moduleVersion: string | null } => {
  const versionSeparator = playerKey.lastIndexOf("@");
  if (versionSeparator <= 0) {
    return { id: playerKey.trim(), moduleVersion: null };
  }
  const moduleVersion = playerKey.slice(versionSeparator + 1).trim();
  return {
    id: playerKey.slice(0, versionSeparator).trim(),
    moduleVersion: moduleVersion || null
  };
};

export const parseVeronaPlayerReferenceForMetadata = (
  playerKey: string,
  declaredPlayerId: string
): { id: string; moduleVersion: string | null } => {
  const reference = parseVeronaPlayerReference(playerKey);
  if (
    reference.moduleVersion ||
    reference.id.toLowerCase() === declaredPlayerId.toLowerCase()
  ) {
    return reference;
  }
  const legacyPrefix = `${declaredPlayerId}-`;
  if (!reference.id.toLowerCase().startsWith(legacyPrefix.toLowerCase())) {
    return reference;
  }
  const legacyModuleVersion = reference.id.slice(legacyPrefix.length);
  return normalizeVeronaMajorMinorVersion(legacyModuleVersion)
    ? { id: declaredPlayerId, moduleVersion: legacyModuleVersion }
    : reference;
};

export const validateVeronaPlayerMetadata = (
  playerHtml: string
): VeronaPlayerMetadataValidation => {
  const metadataScripts = [...playerHtml.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)]
    .filter(scriptMatch => {
      const attributes = parseXmlAttributes(scriptMatch[1] ?? "");
      return (
        readXmlAttribute(attributes, "type")?.trim().toLowerCase() ===
        "application/ld+json"
      );
    });
  if (metadataScripts.length === 0) {
    const legacyMetadata = readVeronaLegacyHtmlMetadata(playerHtml);
    if (
      legacyMetadata &&
      veronaMetadataIdentifierPattern.test(legacyMetadata.id)
    ) {
      if (!veronaMetadataSemverPattern.test(legacyMetadata.version)) {
        return {
          status: "invalid",
          reason: "historical HTML player metadata data-version must use SemVer MAJOR.MINOR.PATCH notation"
        };
      }
      const specVersion = normalizeVeronaMajorMinorVersion(
        legacyMetadata.apiVersion
      );
      if (!specVersion) {
        return {
          status: "invalid",
          reason: "historical HTML player metadata data-api-version must use a numeric Verona version"
        };
      }
      return {
        status: "valid",
        id: legacyMetadata.id,
        version: legacyMetadata.version,
        specVersion,
        metadataVersion: "legacy-html-meta"
      };
    }
    return { status: "missing" };
  }

  let invalidJson = false;
  for (const scriptMatch of metadataScripts) {
    try {
      const parsed = JSON.parse((scriptMatch[2] ?? "").trim()) as unknown;
      if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
        continue;
      }
      const metadata = parsed as Record<string, unknown>;
      const metadataType = metadata.type ?? metadata["@type"];
      if (
        typeof metadataType !== "string" ||
        metadataType.toLowerCase() !== "player"
      ) {
        continue;
      }
      if (metadata.type === undefined && metadata["@type"] !== undefined) {
        return validateLegacyVeronaPlayerMetadataDocument(metadata);
      }
      if (
        metadata.metadataVersion === undefined &&
        metadata["$schema"] !== undefined
      ) {
        return validateExperimentalVeronaPlayerMetadataDocument(metadata);
      }
      return validateVeronaPlayerMetadataDocument(metadata);
    } catch {
      invalidJson = true;
    }
  }

  return {
    status: "invalid",
    reason: invalidJson
      ? "application/ld+json metadata is not valid JSON"
      : "application/ld+json metadata does not describe a Verona player"
  };
};
