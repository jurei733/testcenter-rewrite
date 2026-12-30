import type { UnitAttachmentRequest } from "@testcenter-rewrite-app/domain";
import { DOMParser } from "@xmldom/xmldom";
import type { Document as XmlDocument } from "@xmldom/xmldom";
import { normalizeZipEntryPath } from "./archive-input.js";
import { normalizeUnitAttachmentRequests, normalizeUnitContent } from "../source/content-normalization.js";
import { normalizeManifestUriPathToken } from "../source/workspace-references.js";
import { normalizeWorkspacePlayerResourceId } from "../workspace-file-catalog.js";
import { readXmlChildText } from "../xml/xml-content-fields.js";
import type { XmlManifestResource } from "../xml/xml-manifest-resources.js";
import { xmlChildrenNamed, xmlElementLocalName } from "../xml/elements.js";
import { isXmlReplacementCharacterWarning } from "../xml/testcenter-schema-profile.js";
import type { ZipEntry } from "./zip-directory.js";
import type { ZipManifestExtractionResult } from "./zip-manifest.js";
import { findZipEntryByPath, resolveZipResourcePathCandidates } from "./zip-unit-content.js";

export const findXmlManifestResource = (
  resources: Map<string, XmlManifestResource>,
  reference: string | null
): XmlManifestResource | null => {
  if (!reference) {
    return null;
  }
  const direct = resources.get(reference);
  if (direct) {
    return direct;
  }
  const normalizedReference = reference.toLowerCase();
  return (
    [...resources.entries()].find(
      ([identifier]) => identifier.toLowerCase() === normalizedReference
    )?.[1] ?? null
  );
};

export const findZipUnitReferencedEntry = (
  manifestExtraction: Extract<ZipManifestExtractionResult, { status: "found" }>,
  unitEntry: ZipEntry,
  reference: string,
  manifestResources: Map<string, XmlManifestResource>
): ZipEntry | null => {
  const manifestResource = findXmlManifestResource(manifestResources, reference);
  const directEntry = findZipEntryByPath(manifestExtraction.entries, [
    ...resolveZipResourcePathCandidates(unitEntry.fileName, reference),
    ...(manifestResource
      ? resolveZipResourcePathCandidates(
          manifestExtraction.manifestFileName,
          manifestResource.key
        )
      : [])
  ]);
  if (directEntry) {
    return directEntry;
  }

  const referenceFileName = normalizeZipEntryPath(
    normalizeManifestUriPathToken(reference)
  )
    .split("/")
    .at(-1)
    ?.toLowerCase();
  if (!referenceFileName) {
    return null;
  }
  const basenameMatches = manifestExtraction.entries.filter(
    entry =>
      normalizeZipEntryPath(entry.fileName).split("/").at(-1)?.toLowerCase() ===
      referenceFileName
  );
  return basenameMatches.length === 1 ? basenameMatches[0]! : null;
};

export const findZipUnitPlayerEntry = (
  manifestExtraction: Extract<ZipManifestExtractionResult, { status: "found" }>,
  unitEntry: ZipEntry,
  playerKey: string,
  manifestResources: Map<string, XmlManifestResource>
): ZipEntry | null => {
  const exact = (
    findZipUnitReferencedEntry(
      manifestExtraction,
      unitEntry,
      playerKey,
      manifestResources
    ) ??
    findZipUnitReferencedEntry(
      manifestExtraction,
      unitEntry,
      `${playerKey}.html`,
      manifestResources
    )
  );
  if (exact) return exact;
  const normalized = normalizeWorkspacePlayerResourceId(playerKey);
  if (!normalized || normalized === playerKey) return null;
  // Source identifies stored Players by module + major/minor. Use that same
  // identifier for ZIP hydration and metadata validation, after exact aliases.
  return findZipUnitReferencedEntry(manifestExtraction, unitEntry, normalized, manifestResources) ??
    findZipUnitReferencedEntry(manifestExtraction, unitEntry, `${normalized}.html`, manifestResources);
};

export const extractZipUnitDescription = (sourceDocument: string): string | null => {
  const description = normalizeUnitContent(
    readXmlChildText(
      sourceDocument,
      "description",
      "summary",
      "instructions",
      "title",
      "label"
    )
  );
  return description || null;
};

export const extractZipUnitAttachmentRequests = (
  sourceDocument: string
): UnitAttachmentRequest[] => {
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
    return [];
  }
  const root = document?.documentElement;
  if (
    parserErrors.length > 0 ||
    !root ||
    xmlElementLocalName(root).toLowerCase() !== "unit"
  ) {
    return [];
  }
  const baseVariables = xmlChildrenNamed(root, "BaseVariables")[0];
  if (!baseVariables) {
    return [];
  }
  return normalizeUnitAttachmentRequests(
    xmlChildrenNamed(baseVariables, "Variable")
      .filter(variable => variable.getAttribute("type")?.trim() === "attachment")
      .map(variable => ({
        variableId: variable.getAttribute("id"),
        attachmentType: variable.getAttribute("format")
      })),
    true
  );
};
