import type { ContentReleasePlayerEntry, SourcePackageUnitEntry } from "@testcenter-rewrite-app/domain";
import { DOMParser } from "@xmldom/xmldom";
import type { Document as XmlDocument } from "@xmldom/xmldom";
import { normalizeRuntimeDocument, normalizeUnitContent } from "../source/content-normalization.js";
import { normalizeSourcePackageUnitEntry } from "../source/content-structure.js";
import { decodeXmlTextContent } from "../source/testcenter-identity.js";
import {
  extractZipUnitCodingSchemeReference,
  findZipUnitCodingSchemeEntry,
  parseUnitCodingSchemeDocument
} from "../source/unit-coding-scheme.js";
import { extractZipUnitDefinition } from "../source/unit-references.js";
import type { XmlManifestResource } from "../xml/xml-manifest-resources.js";
import { xmlChildrenNamed, xmlElementLocalName, xmlElementText } from "../xml/elements.js";
import { isXmlReplacementCharacterWarning } from "../xml/testcenter-schema-profile.js";
import type { ZipEntry } from "./zip-directory.js";
import { readZipEntryText } from "./zip-entry.js";
import type { ZipManifestExtractionResult } from "./zip-manifest.js";
import { extractZipUnitContent } from "./zip-unit-content.js";
import {
  extractZipUnitAttachmentRequests,
  extractZipUnitDescription,
  findZipUnitPlayerEntry,
  findZipUnitReferencedEntry
} from "./zip-unit-references.js";

export const parseStandaloneZipUnitEntry = (
  sourceDocument: string
): SourcePackageUnitEntry | null => {
  const parserErrors: string[] = [];
  let document: XmlDocument | null = null;
  try {
    document = new DOMParser({
      onError(level, message) {
        if (!isXmlReplacementCharacterWarning(level, message)) {
          parserErrors.push(message);
        }
      }
    }).parseFromString(sourceDocument, "application/xml");
  } catch {
    return null;
  }
  const root = document?.documentElement;
  if (
    parserErrors.length > 0 ||
    !root ||
    xmlElementLocalName(root).toLowerCase() !== "unit"
  ) {
    return null;
  }
  const metadata = xmlChildrenNamed(root, "Metadata")[0];
  const unitKey = xmlElementText(xmlChildrenNamed(metadata ?? root, "Id")[0]);
  if (!unitKey) {
    return null;
  }
  const unitDefinition = extractZipUnitDefinition(sourceDocument);
  const description = extractZipUnitDescription(sourceDocument);
  const content = extractZipUnitContent(sourceDocument);
  const requestedAttachments =
    extractZipUnitAttachmentRequests(sourceDocument);
  const labelElement = xmlChildrenNamed(metadata ?? root, "Label")[0];
  return normalizeSourcePackageUnitEntry(
    {
      unitKey,
      displayLabel: labelElement ? xmlElementText(labelElement) : unitKey,
      ...(description ? { description } : {}),
      ...(content ? { content } : {}),
      ...(unitDefinition.playerKey
        ? { playerKey: unitDefinition.playerKey }
        : {}),
      ...(unitDefinition.unitDefinition
        ? { unitDefinition: unitDefinition.unitDefinition }
        : {}),
      ...(unitDefinition.unitDefinitionType
        ? { unitDefinitionType: unitDefinition.unitDefinitionType }
        : {}),
      ...(requestedAttachments.length > 0 ? { requestedAttachments } : {})
    },
    true
  );
};

export const hydrateZipUnitEntry = (input: {
  unitEntry: SourcePackageUnitEntry;
  sourceDocument: string;
  referencedEntry: ZipEntry;
  manifestExtraction: Extract<ZipManifestExtractionResult, { status: "found" }>;
  manifestResources: Map<string, XmlManifestResource>;
  playerEntriesByKey: Map<string, ContentReleasePlayerEntry>;
}): SourcePackageUnitEntry => {
  const unitDefinition = extractZipUnitDefinition(input.sourceDocument);
  const codingSchemeReference =
    extractZipUnitCodingSchemeReference(input.sourceDocument);
  const codingSchemeEntry = codingSchemeReference?.reference
    ? findZipUnitCodingSchemeEntry(
        input.manifestExtraction,
        input.referencedEntry,
        codingSchemeReference.reference,
        input.manifestResources
      )
    : null;
  const codingSchemeDocument = codingSchemeEntry
    ? readZipEntryText(input.manifestExtraction.zipBuffer, codingSchemeEntry)
    : null;
  const codingSchemeResult = codingSchemeDocument
    ? parseUnitCodingSchemeDocument(codingSchemeDocument)
    : null;
  const definitionEntry = unitDefinition.reference
    ? findZipUnitReferencedEntry(
        input.manifestExtraction,
        input.referencedEntry,
        unitDefinition.reference,
        input.manifestResources
      )
    : null;
  const definitionDocument = definitionEntry
    ? readZipEntryText(input.manifestExtraction.zipBuffer, definitionEntry)
    : null;
  const runtimeUnitDefinition = normalizeRuntimeDocument(
    definitionDocument ?? unitDefinition.unitDefinition
  );
  const definitionContent = definitionDocument
    ? normalizeUnitContent(decodeXmlTextContent(definitionDocument))
    : null;
  const content =
    input.unitEntry.content ??
    definitionContent ??
    extractZipUnitContent(input.sourceDocument);
  const description = input.unitEntry.description
    ? null
    : extractZipUnitDescription(input.sourceDocument);
  const requestedAttachments = extractZipUnitAttachmentRequests(
    input.sourceDocument
  );
  const playerEntry = unitDefinition.playerKey
    ? findZipUnitPlayerEntry(
        input.manifestExtraction,
        input.referencedEntry,
        unitDefinition.playerKey,
        input.manifestResources
      )
    : null;
  const playerHtml = playerEntry
    ? readZipEntryText(input.manifestExtraction.zipBuffer, playerEntry)
    : null;
  if (unitDefinition.playerKey && playerHtml) {
    input.playerEntriesByKey.set(unitDefinition.playerKey, {
      playerKey: unitDefinition.playerKey,
      html: playerHtml
    });
  }
  return {
    ...input.unitEntry,
    ...(description ? { description } : {}),
    ...(content ? { content } : {}),
    ...(unitDefinition.playerKey ? { playerKey: unitDefinition.playerKey } : {}),
    ...(runtimeUnitDefinition ? { unitDefinition: runtimeUnitDefinition } : {}),
    ...(unitDefinition.unitDefinitionType
      ? { unitDefinitionType: unitDefinition.unitDefinitionType }
      : {}),
    ...(codingSchemeResult?.status === "valid"
      ? { codingScheme: codingSchemeResult.codingScheme }
      : {}),
    ...(requestedAttachments.length > 0 ? { requestedAttachments } : {})
  };
};
