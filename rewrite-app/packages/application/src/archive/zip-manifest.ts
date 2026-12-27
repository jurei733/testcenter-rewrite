import { MAX_EXTRACTED_RESOURCE_BYTES } from "./archive-input.js";
import type { SourcePackageAssemblyEntry } from "./stored-zip.js";
import { createAssemblyManifest } from "../source/source-assembly.js";
import { decodeSourceTextBytes } from "../source/source-text.js";
import { skipXmlProlog } from "../source/testcenter-identity.js";
import { readZipEntries } from "./zip-directory.js";
import type { ZipEntry } from "./zip-directory.js";
import { decodeBase64ZipSourceDocument } from "./zip-document.js";
import { readZipEntryBuffer, readZipEntryText } from "./zip-entry.js";

export type ZipManifestExtractionResult =
  | {
      status: "found";
      manifestText: string;
      manifestFileName: string;
      zipBuffer: Buffer;
      entries: ZipEntry[];
    }
  | { status: "invalid_zip" }
  | { status: "manifest_unreadable" }
  | { status: "manifest_missing" };

const MAX_EXTRACTED_MANIFEST_BYTES = 5 * 1024 * 1024;

const createManifestlessZipAssemblyManifest = (
  zipBuffer: Buffer,
  entries: ZipEntry[]
): string | null => {
  let hasTestcenterRuntimeRoot = false;
  const members: SourcePackageAssemblyEntry[] = entries.map((entry, index) => {
    const shouldInspectText = /\.(?:html?|xml)$/i.test(entry.fileName);
    const bytes = shouldInspectText
      ? readZipEntryBuffer(zipBuffer, entry, MAX_EXTRACTED_RESOURCE_BYTES)
      : null;
    if (
      bytes &&
      /\.xml$/i.test(entry.fileName) &&
      /^<(?:(?:[A-Za-z_][\w.-]*):)?(?:Booklet|Unit|Testtakers|SysCheck)\b/i.test(
        skipXmlProlog(decodeSourceTextBytes(bytes))
      )
    ) {
      hasTestcenterRuntimeRoot = true;
    }
    return {
      sourcePackageId: `archive-entry-${index + 1}`,
      fileName: entry.fileName,
      bytes: bytes ?? Buffer.alloc(0)
    };
  });

  return hasTestcenterRuntimeRoot ? createAssemblyManifest(members) : null;
};

export const extractXmlManifestFromZipSourceDocument = (
  sourceDocument: string
): ZipManifestExtractionResult => {
  const zipBuffer = decodeBase64ZipSourceDocument(sourceDocument);
  if (!zipBuffer) {
    return { status: "invalid_zip" };
  }

  const zipEntries = readZipEntries(zipBuffer);
  if (!zipEntries) {
    return { status: "invalid_zip" };
  }
  const entries = zipEntries.filter(
    entry => !entry.fileName.endsWith("/")
  );
  const isNamedManifestEntry = (entry: ZipEntry): boolean =>
    /(?:^|\/)(?:imsmanifest|manifest)\.xml$/i.test(entry.fileName);
  const candidates = entries
    .filter(entry => entry.fileName.toLowerCase().endsWith(".xml"))
    .sort(
      (left, right) =>
        Number(isNamedManifestEntry(right)) -
        Number(isNamedManifestEntry(left))
    );

  let foundUnreadableCandidate = false;
  let foundUnreadableNamedManifest = false;
  for (const entry of candidates) {
    const text = readZipEntryText(
      zipBuffer,
      entry,
      MAX_EXTRACTED_MANIFEST_BYTES
    );
    if (!text) {
      foundUnreadableCandidate = true;
      foundUnreadableNamedManifest ||= isNamedManifestEntry(entry);
      continue;
    }
    if (text?.trimStart().startsWith("<") && /<[^>]*manifest\b/i.test(text)) {
      return {
        status: "found",
        manifestText: text,
        manifestFileName: entry.fileName,
        zipBuffer,
        entries
      };
    }
  }

  if (!foundUnreadableNamedManifest) {
    const syntheticManifest = createManifestlessZipAssemblyManifest(
      zipBuffer,
      entries
    );
    if (syntheticManifest) {
      return {
        status: "found",
        manifestText: syntheticManifest,
        manifestFileName: "",
        zipBuffer,
        entries
      };
    }
  }

  return {
    status: foundUnreadableCandidate ? "manifest_unreadable" : "manifest_missing"
  };
};
