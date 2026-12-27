import { normalizeZipEntryPath } from "./archive-input.js";
import { normalizeUnitContent } from "../source/content-normalization.js";
import { normalizeManifestUriPathToken } from "../source/workspace-references.js";
import { readXmlChildText } from "../xml/xml-content-fields.js";
import type { ZipEntry } from "./zip-directory.js";

export const resolveZipResourcePathCandidates = (
  manifestFileName: string,
  resourcePath: string
): string[] => {
  const normalizedResourcePath = normalizeManifestUriPathToken(resourcePath);
  const directPath = normalizeZipEntryPath(normalizedResourcePath);
  const manifestPath = normalizeZipEntryPath(manifestFileName);
  const manifestDirectory = manifestPath.includes("/")
    ? manifestPath.slice(0, manifestPath.lastIndexOf("/"))
    : "";
  const relativePath = normalizeZipEntryPath(
    manifestDirectory
      ? `${manifestDirectory}/${normalizedResourcePath}`
      : normalizedResourcePath
  );

  return [...new Set([directPath, relativePath].filter(Boolean))];
};

export const findZipEntryByPath = (
  entries: ZipEntry[],
  candidatePaths: string[]
): ZipEntry | null => {
  const entriesByPath = new Map(
    entries.map(entry => [normalizeZipEntryPath(entry.fileName), entry])
  );
  const entriesByLowercasePath = new Map(
    entries.map(entry => [normalizeZipEntryPath(entry.fileName).toLowerCase(), entry])
  );

  for (const candidatePath of candidatePaths) {
    const normalizedCandidatePath = normalizeZipEntryPath(candidatePath);
    const entry =
      entriesByPath.get(normalizedCandidatePath) ??
      entriesByLowercasePath.get(normalizedCandidatePath.toLowerCase());
    if (entry) {
      return entry;
    }
  }

  return null;
};

export type ZipResourcePathCandidate = {
  baseFileName: string;
  resourcePath: string;
};

export const extractZipUnitContent = (sourceDocument: string): string | null => {
  const hasDefinitionReference =
    /<((?:[a-zA-Z_][\w.-]*:)?DefinitionRef)\b/i.test(sourceDocument);
  const content = normalizeUnitContent(
    readXmlChildText(
      sourceDocument,
      "itemBody",
      "item-body",
      "body",
      "content",
      "prompt",
      "question",
      "text",
      "stimulus",
      "markdown",
      "html",
      "Definition",
      "definition"
    ) ?? (hasDefinitionReference ? "" : sourceDocument)
  );
  return content || null;
};

export type ZipUnitDefinition = {
  playerKey: string | null;
  reference: string | null;
  unitDefinition: string | null;
  unitDefinitionType: string | null;
};
