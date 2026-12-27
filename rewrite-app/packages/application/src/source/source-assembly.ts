import type { SourcePackage } from "@testcenter-rewrite-app/domain";
import {
  MAX_EXTRACTED_RESOURCE_BYTES,
  MAX_EXTRACTED_RESOURCE_TOTAL_BYTES,
  isSafeRelativeArchivePath,
  normalizeZipEntryPath
} from "../archive/archive-input.js";
import { FirstSliceError } from "../first-slice-error.js";
import { inspectOriginalHtmlResource } from "../original-resource-metadata.js";
import { decodePersistedSourceDocument } from "./source-document.js";
import { detectSourceTextByteEncoding, readDeclaredXmlEncoding } from "./source-text-signature.js";
import {
  decodeSourceTextBytes,
  readPersistedSourceText,
  readSourceTextMimeCharset
} from "./source-text.js";
import { createStoredZipArchive } from "../archive/stored-zip.js";
import type { SourcePackageAssemblyEntry } from "../archive/stored-zip.js";
import { isXmlEncodingCompatibleWithDetectedBytes, validateXmlEncoding } from "../xml/xml-encoding.js";

export const encodeUnicodeSourceTextForAssembly = (sourceDocument: string): Buffer =>
  Buffer.from(
    sourceDocument.replace(
      /^(\s*<\?xml[ \t\r\n][^>]*\bencoding\s*=\s*)(["'])[^"']+\2/i,
      "$1$2utf-8$2"
    ),
    "utf8"
  );

const isTextualSourcePackageForAssembly = (
  sourcePackage: SourcePackage,
  decodedMediaType: string
): boolean => {
  const mediaType =
    decodedMediaType.split(";", 1)[0]?.trim().toLowerCase() ?? "";
  return (
    mediaType.startsWith("text/") ||
    /(?:xml|json|javascript)$/.test(mediaType) ||
    /\.(?:css|csv|html?|js|json|md|txt|xml|xsd)$/i.test(sourcePackage.fileName)
  );
};

const normalizeSourcePackageAssemblyPath = (fileName: string): string => {
  const trimmedFileName = fileName.trim();
  const normalizedPath = normalizeZipEntryPath(trimmedFileName);
  if (!isSafeRelativeArchivePath(trimmedFileName, false)) {
    throw new FirstSliceError(
      400,
      "source_package_assembly_path_invalid",
      `Source package file name '${fileName}' is not a safe relative archive path.`
    );
  }
  return normalizedPath;
};

const xmlAttribute = (value: string): string =>
  value
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");

export const collectAssemblyResourceIdentifiers = (
  entry: SourcePackageAssemblyEntry,
  originalFileIds = false
): string[] => {
  const fileName = entry.fileName;
  const baseName = fileName.split("/").at(-1) ?? fileName;
  const stem = baseName.replace(/\.(?:html?|xml|json)$/i, "");
  const identifiers = new Set([fileName, baseName, stem].filter(Boolean));
  const text = decodeSourceTextBytes(entry.bytes);
  if (originalFileIds && /\.html?$/i.test(baseName)) {
    // Native Unit FileIDs and the catalog must resolve to the same physical
    // Player, including filename-derived IDs when Source ignores its schema.
    const resource = inspectOriginalHtmlResource(fileName, text, entry.bytes);
    if (resource.errors.length === 0) identifiers.add(resource.identifier);
  }
  if (/^\s*(?:<\?xml[^>]*>\s*)?<(?:Booklet|Unit|SysCheck)\b/i.test(text)) {
    const metadataId = text.match(
      /<Metadata\b[^>]*>[\s\S]*?<Id\b[^>]*>([^<]+)<\/Id>/i
    )?.[1]?.trim();
    if (metadataId) {
      identifiers.add(metadataId);
    }
  }
  let hasJsonLdMetadata = false;
  for (const metadataMatch of text.matchAll(
    /<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi
  )) {
    hasJsonLdMetadata = true;
    try {
      const metadata = JSON.parse(metadataMatch[1] ?? "") as {
        id?: unknown;
        "@id"?: unknown;
        version?: unknown;
      };
      const rawId = metadata.id ?? metadata["@id"];
      const id = typeof rawId === "string" ? rawId.trim() : "";
      const moduleVersion =
        typeof metadata.version === "string"
          ? normalizeVeronaMajorMinorVersion(metadata.version)
          : null;
      if (id) {
        identifiers.add(id);
        if (moduleVersion) {
          identifiers.add(`${id}@${moduleVersion}`);
          identifiers.add(`${id}-${moduleVersion}`);
        }
      }
    } catch {
      // Player metadata validation reports malformed JSON during the normal import.
    }
  }
  if (!hasJsonLdMetadata && /\.html?$/i.test(baseName)) {
    // Historical Testcenter players use names such as
    // IQBVisualUnitPlayerV2.99.2.html while Units reference the unversioned stem.
    const legacyVersionedPlayerName = stem.match(
      /^(.+)\.(\d+)\.(\d+)(?:\.(\d+))?(?:[-+][0-9A-Za-z.-]+)?$/
    );
    if (legacyVersionedPlayerName?.[1]) {
      identifiers.add(legacyVersionedPlayerName[1]);
    }
  }
  return [...identifiers];
};

export const createAssemblyManifest = (
  entries: SourcePackageAssemblyEntry[],
  originalFileIds = false
): string => {
  const resources: string[] = [];
  const identifiers = new Map<string, string>();
  for (const entry of entries) {
    for (const identifier of collectAssemblyResourceIdentifiers(entry, originalFileIds)) {
      const normalizedIdentifier = identifier.toLowerCase();
      if (identifiers.has(normalizedIdentifier)) {
        continue;
      }
      identifiers.set(normalizedIdentifier, entry.fileName);
      resources.push(
        `    <resource identifier="${xmlAttribute(identifier)}" href="${xmlAttribute(entry.fileName)}" />`
      );
    }
  }
  return [
    '<?xml version="1.0" encoding="utf-8"?>',
    '<manifest identifier="testcenter-rewrite-assembly">',
    "  <resources>",
    ...resources,
    "  </resources>",
    "</manifest>"
  ].join("\n");
};

const assembleSourcePackageMemberBytes = (
  sourcePackage: SourcePackage,
  decodedDocument: { bytes: Buffer; mediaType: string }
): Buffer => {
  const { bytes, mediaType } = decodedDocument;
  const encodedXml = /\.xml$/i.test(sourcePackage.fileName) &&
    /^data:/i.test(sourcePackage.sourceDocument ?? "");
  if (!encodedXml) {
    const sourceText = isTextualSourcePackageForAssembly(sourcePackage, mediaType)
      ? readPersistedSourceText(sourcePackage, decodedDocument)
      : null;
    return sourceText === null ? bytes : encodeUnicodeSourceTextForAssembly(sourceText);
  }

  const charset = readSourceTextMimeCharset(mediaType);
  if (!charset) {
    return bytes;
  }

  const sourceText = decodeSourceTextBytes(bytes, mediaType);
  if (readDeclaredXmlEncoding(sourceText)) {
    return bytes;
  }

  const [encodingError] = validateXmlEncoding(bytes, sourceText, sourcePackage.fileName, mediaType);
  if (encodingError) {
    const archiveText = decodeSourceTextBytes(bytes);
    if (validateXmlEncoding(bytes, archiveText, sourcePackage.fileName).length === 0) {
      // ZIP members carry no MIME charset. Without this check the archive
      // would accept a member the standalone XML importer rejects.
      throw new FirstSliceError(409, encodingError.code, encodingError.message);
    }
    return bytes;
  }

  // Only a valid MIME-only encoding needs transcoding before ZIP validation.
  return detectSourceTextByteEncoding(bytes) ||
    isXmlEncodingCompatibleWithDetectedBytes(charset, "utf-8")
    ? bytes
    : Buffer.from(sourceText, "utf8");
};

export const assembleSourcePackageArchive = (
  sourcePackages: SourcePackage[],
  originalFileIds = false
): { archive: Buffer; members: SourcePackageAssemblyEntry[] } => {
  const members = sourcePackages.map(sourcePackage => {
    const decodedDocument = decodePersistedSourceDocument(sourcePackage);
    if (!decodedDocument) {
      throw new FirstSliceError(
        409,
        "source_package_assembly_document_missing",
        `Source package '${sourcePackage.sourcePackageId}' has no readable source document.`
      );
    }
    const bytes = assembleSourcePackageMemberBytes(sourcePackage, decodedDocument);
    if (bytes.length > MAX_EXTRACTED_RESOURCE_BYTES) {
      throw new FirstSliceError(
        413,
        "source_package_assembly_member_too_large",
        `Source package '${sourcePackage.fileName}' exceeds the 20 MiB assembly member limit.`
      );
    }
    return {
      sourcePackageId: sourcePackage.sourcePackageId,
      fileName: normalizeSourcePackageAssemblyPath(sourcePackage.fileName),
      bytes
    };
  });
  const duplicateFileNames = members.filter(
    (member, index) =>
      members.findIndex(
        candidate => candidate.fileName.toLowerCase() === member.fileName.toLowerCase()
      ) !== index
  );
  if (duplicateFileNames.length > 0) {
    throw new FirstSliceError(
      409,
      "source_package_assembly_file_name_duplicate",
      `Assembly contains duplicate archive path '${duplicateFileNames[0]!.fileName}'.`
    );
  }
  const totalBytes = members.reduce((total, member) => total + member.bytes.length, 0);
  if (totalBytes > MAX_EXTRACTED_RESOURCE_TOTAL_BYTES) {
    throw new FirstSliceError(
      413,
      "source_package_assembly_too_large",
      "Selected source packages exceed the 50 MiB assembly limit."
    );
  }
  const hasManifest = members.some(member =>
    /(?:^|\/)(?:imsmanifest|manifest)\.xml$/i.test(member.fileName)
  );
  const archiveEntries = [
    ...(hasManifest
      ? []
      : [
          {
            fileName: "imsmanifest.xml",
            bytes: Buffer.from(createAssemblyManifest(members, originalFileIds), "utf8")
          }
        ]),
    ...members.map(member => ({ fileName: member.fileName, bytes: member.bytes }))
  ];
  return { archive: createStoredZipArchive(archiveEntries), members };
};

export const normalizeVeronaMajorMinorVersion = (version: string): string | null => {
  const match = version.match(
    /^(\d+)(?:\.(\d+))?(?:\.\d+)?(?:[-+][0-9A-Za-z.-]+)?$/
  );
  return match
    ? `${Number.parseInt(match[1] ?? "", 10)}.${Number.parseInt(match[2] ?? "0", 10)}`
    : null;
};
