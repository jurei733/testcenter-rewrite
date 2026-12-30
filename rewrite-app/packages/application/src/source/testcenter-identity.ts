import type { SourcePackage } from "@testcenter-rewrite-app/domain";
import { readPersistedSourceText } from "./source-text.js";
import { readTesttakersJsonRosterIdentity, readTesttakersRosterIdentity } from "../roster/testtakers-identity.js";

export type TestcenterFileIdentity = {
  fileType: "Booklet" | "Unit" | "SysCheck" | "Testtakers";
  id: string;
  source: "metadata" | "roster";
};

// Inspect only the prolog. A processing instruction may contain "?" and
// markup-like text. Leave the original bytes intact for validation and storage.
export const skipXmlProlog = (text: string): string => {
  const section = /\s*(?:<\?[\s\S]*?\?>|<!--[\s\S]*?-->)/y;
  let offset = 0;
  while (section.test(text)) offset = section.lastIndex;
  return text.slice(offset).trimStart();
};

export const readTestcenterXmlFileIdentity = (
  sourceDocument: string
): TestcenterFileIdentity | null => {
  const documentHead = sourceDocument.slice(0, 256 * 1024);
  if (/<!DOCTYPE\b/i.test(documentHead)) {
    return null;
  }
  const body = skipXmlProlog(documentHead);
  const rootName = body.match(/^<(?:(?:[A-Za-z_][\w.-]*):)?([A-Za-z_][\w.-]*)\b/i)?.[1];
  const fileType = (["Booklet", "Unit", "SysCheck", "Testtakers"] as const).find(
    candidate => candidate.toLowerCase() === rootName?.toLowerCase()
  );
  if (!fileType) {
    return null;
  }
  const metadataContent = body
    .replace(/<!--[\s\S]*?-->/g, "")
    .match(
      /<((?:[A-Za-z_][\w.-]*:)?Metadata)\b[^>]*>([\s\S]*?)<\/\1>/i
    )?.[2];
  const encodedId = metadataContent?.match(
    /<((?:[A-Za-z_][\w.-]*:)?Id)\b[^>]*>([\s\S]*?)<\/\1>/i
  )?.[2];
  const id = encodedId ? decodeXmlTextContent(encodedId).trim() : "";
  if (id) {
    return { fileType, id, source: "metadata" };
  }
  return fileType === "Testtakers"
    ? readTesttakersRosterIdentity(sourceDocument)
    : null;
};

export const readStandaloneTestcenterFileIdentity = (
  sourcePackage: SourcePackage
): TestcenterFileIdentity | null => {
  const normalizedFileName = sourcePackage.fileName.trim().toLowerCase();
  const normalizedMediaType = sourcePackage.mediaType.trim().toLowerCase();
  if (
    normalizedFileName.endsWith(".zip") ||
    normalizedMediaType.includes("zip")
  ) {
    return null;
  }
  const persistedDocument = sourcePackage.sourceDocument;
  if (!persistedDocument) {
    return null;
  }
  const sourceDocument = readPersistedSourceText(sourcePackage);
  if (sourceDocument === null) {
    return null;
  }
  return (
    readTestcenterXmlFileIdentity(sourceDocument) ??
    readTesttakersJsonRosterIdentity(sourceDocument)
  );
};

export const normalizeCanonicalPlayerResourceId = (reference: string): string | null => {
  const baseName = reference.split(/[\\/]/).at(-1) ?? reference;
  const stem = baseName.replace(/\.html?$/i, '');
  const versioned = /^(.+?)[@-](\d+)\.(\d+)(?:\.\d+)?(?:[-+][0-9A-Za-z.-]+)?$/.exec(stem);
  return versioned?.[1] ? `${versioned[1]}-${Number.parseInt(versioned[2]!,10)}.${Number.parseInt(versioned[3]!,10)}` : null;
};

export const decodeXmlAttributeValue = (value: string): string =>
  value
    .replace(/&quot;/g, "\"")
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");

export const decodeXmlTextContent = (value: string): string =>
  decodeXmlAttributeValue(
    value
      .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ")
      .trim()
  );
