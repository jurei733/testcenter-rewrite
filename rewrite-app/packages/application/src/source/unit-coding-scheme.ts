import { CodingScheme } from "@iqbspecs/coding-scheme";
import type { UnitCodingScheme } from "@testcenter-rewrite-app/domain";
import { normalizeUnitCodingScheme } from "./content-normalization.js";
import { decodeXmlTextContent } from "./testcenter-identity.js";
import { normalizeManifestToken } from "./workspace-references.js";
import { parseXmlAttributes, readXmlAttribute } from "../xml/xml-content-fields.js";
import { collectXmlManifestResources } from "../xml/xml-manifest-resources.js";
import type { ZipEntry } from "../archive/zip-directory.js";
import type { ZipManifestExtractionResult } from "../archive/zip-manifest.js";
import { findZipEntryByPath, resolveZipResourcePathCandidates } from "../archive/zip-unit-content.js";
import { findXmlManifestResource } from "../archive/zip-unit-references.js";

type ZipUnitCodingSchemeReference = {
  reference: string;
  schemer: string | null;
  schemeType: string | null;
};

export const extractZipUnitCodingSchemeReference = (
  sourceDocument: string
): ZipUnitCodingSchemeReference | null => {
  const referenceMatch = sourceDocument.match(
    /<((?:[a-zA-Z_][\w.-]*:)?CodingSchemeRef)\b([^>]*?)(?:\/>|>([\s\S]*?)<\/\1>)/i
  );
  if (!referenceMatch) {
    return null;
  }
  const attributes = parseXmlAttributes(referenceMatch[2] ?? "");
  const reference = normalizeManifestToken(
    readXmlAttribute(
      attributes,
      "href",
      "path",
      "src",
      "uri",
      "file",
      "fileName",
      "filename"
    ) ?? decodeXmlTextContent(referenceMatch[3] ?? "")
  );
  return {
    reference,
    schemer:
      normalizeManifestToken(readXmlAttribute(attributes, "schemer")) || null,
    schemeType:
      normalizeManifestToken(
        readXmlAttribute(attributes, "schemeType", "type")
      ) || null
  };
};

export const parseUnitCodingSchemeDocument = (
  sourceDocument: string
):
  | { status: "valid"; codingScheme: UnitCodingScheme }
  | { status: "invalid" | "unsupported" } => {
  try {
    const codingScheme = normalizeUnitCodingScheme(JSON.parse(sourceDocument));
    if (!codingScheme) {
      return { status: "invalid" };
    }
    if (codingScheme.version && !/^\d+\.\d+$/.test(codingScheme.version)) {
      return { status: "invalid" };
    }
    if (CodingScheme.checkVersion(codingScheme) === "MAJOR_GREATER") {
      return { status: "unsupported" };
    }
    const normalizedScheme = new CodingScheme(codingScheme);
    const structurallyUsable = normalizedScheme.variableCodings.every(
      variableCoding =>
        typeof variableCoding.id === "string" &&
        typeof variableCoding.alias === "string" &&
        typeof variableCoding.sourceType === "string" &&
        typeof variableCoding.sourceParameters === "object" &&
        variableCoding.sourceParameters !== null &&
        Array.isArray(variableCoding.deriveSources) &&
        Array.isArray(variableCoding.codes)
    );
    return structurallyUsable
      ? {
          status: "valid",
          codingScheme: {
            ...(codingScheme.version ? { version: codingScheme.version } : {}),
            variableCodings: normalizedScheme.variableCodings as unknown as Array<
              Record<string, unknown>
            >
          }
        }
      : { status: "invalid" };
  } catch {
    return { status: "invalid" };
  }
};

export const findZipUnitCodingSchemeEntry = (
  manifestExtraction: Extract<ZipManifestExtractionResult, { status: "found" }>,
  unitEntry: ZipEntry,
  reference: string,
  manifestResources = collectXmlManifestResources(
    manifestExtraction.manifestText
  )
): ZipEntry | null => {
  const manifestResource = findXmlManifestResource(manifestResources, reference);
  return findZipEntryByPath(manifestExtraction.entries, [
    ...resolveZipResourcePathCandidates(unitEntry.fileName, reference),
    ...resolveZipResourcePathCandidates(
      manifestExtraction.manifestFileName,
      manifestResource?.key ?? reference
    )
  ]);
};
