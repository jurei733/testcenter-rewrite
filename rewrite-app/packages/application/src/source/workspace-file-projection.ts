import type {
  SourcePackage,
  WorkspaceActivityEvent,
  WorkspaceFileType
} from "@testcenter-rewrite-app/domain";
import { normalizeVeronaMajorMinorVersion } from "./source-assembly.js";
import { decodePersistedSourceDocument } from "./source-document.js";
import { readPersistedSourceText } from "./source-text.js";
import { normalizeCanonicalPlayerResourceId, skipXmlProlog } from "./testcenter-identity.js";
import { validateVeronaPlayerMetadata } from "../verona/verona-player.js";

export function projectOriginalWorkspaceFile(source: SourcePackage) {
    const decoded = decodePersistedSourceDocument(source);
    // Catalogs never inspect ZIP bytes as text. Decoding a large ITCR archive
    // into a throwaway UTF-8 string on every dependency pass is expensive.
    const sourceText=decoded&&!/\.zip$/i.test(source.fileName)?readPersistedSourceText(source,decoded):null;
    return {sourcePackageId:source.sourcePackageId, fileName:source.fileName,
      fileType:/\.xml$/i.test(source.fileName) ? classifyWorkspaceSourcePackage(
        {...source, mediaType:'application/xml', contentStructure:null}, decoded ? {...decoded,mediaType:'application/xml'} : null)
        : /\.zip$/i.test(source.fileName) && !/\.itcr\.zip$/i.test(source.fileName) && !source.fileName.startsWith('Resource/') ? 'Package' as const : 'Resource' as const,
      status:source.status, uploadedAt:source.uploadedAt, fileSizeBytes:decoded?.bytes.byteLength ?? null,
      sourceText,...(decoded&&/\.html$/i.test(source.fileName)?{sourceBytes:decoded.bytes}:{}),
      resourceIdentifier:null};
  }

export const readVeronaPlayerResourceId = (
  playerHtml: string,
  fileName: string
): string | null => {
  // The canonical package API supports historical metadata without $schema.
  // Physical Original files use inspectOriginalHtmlResource in their catalog
  // and reservation gates instead; do not replace this compatibility identity.
  const metadata = validateVeronaPlayerMetadata(playerHtml);
  if (metadata.status === 'valid') {
    const version = normalizeVeronaMajorMinorVersion(metadata.version);
    return version ? `${metadata.id}-${version}` : null;
  }
  return normalizeCanonicalPlayerResourceId(fileName);
};

export const readStandaloneVeronaPlayerResourceId = (
  sourcePackage: SourcePackage
): string | null => {
  const normalizedFileName = sourcePackage.fileName.trim().toLowerCase();
  if (
    (!normalizedFileName.endsWith(".html") &&
      !normalizedFileName.endsWith(".htm")) ||
    normalizedFileName.endsWith(".zip") ||
    !sourcePackage.sourceDocument
  ) {
    return null;
  }
  const playerHtml = readPersistedSourceText(sourcePackage);
  if (playerHtml === null) {
    return null;
  }
  return readVeronaPlayerResourceId(playerHtml, sourcePackage.fileName);
};

export const classifyWorkspaceSourcePackage = (
  sourcePackage: SourcePackage,
  decodedDocument: { mediaType: string; bytes: Buffer } | null
): WorkspaceFileType => {
  const normalizedFileName = sourcePackage.fileName.trim().toLowerCase();
  const normalizedMediaType = (
    decodedDocument?.mediaType ?? sourcePackage.mediaType
  ).toLowerCase();

  if (
    normalizedFileName.endsWith(".itcr.zip") ||
    normalizedMediaType.includes("verona-resource")
  ) {
    return "Resource";
  }
  if (normalizedFileName.endsWith(".zip") || normalizedMediaType.includes("zip")) {
    return "Package";
  }

  const structure = sourcePackage.contentStructure;
  if (
    structure?.systemCheckEntries?.length &&
    structure.bookletEntries.length === 0
  ) {
    return "SysCheck";
  }

  const documentText = readPersistedSourceText(sourcePackage, decodedDocument)
    ?.slice(0, 64 * 1024)
    .trimStart();
  const looksLikeXml =
    normalizedMediaType.includes("xml") ||
    normalizedFileName.endsWith(".xml") ||
    normalizedFileName.endsWith(".manifest") ||
    normalizedFileName.endsWith(".imsmanifest") ||
    documentText?.startsWith("<");

  if (documentText && looksLikeXml) {
    const rootName = skipXmlProlog(documentText)
      .match(/^(?:<!DOCTYPE[^>]*>\s*)?<(?:(?:[A-Za-z_][\w.-]*):)?([A-Za-z_][\w.-]*)\b/i)?.[1]
      ?.toLowerCase();
    if (rootName === "testtakers") {
      return "Testtakers";
    }
    if (rootName === "booklet") {
      return "Booklet";
    }
    if (rootName === "syscheck") {
      return "SysCheck";
    }
    if (rootName === "unit") {
      return "Unit";
    }
    if (rootName === "manifest") {
      return "Package";
    }
  }

  if (
    structure?.bookletEntries.length ||
    (documentText &&
      /["'](?:booklets|bookletEntries)["']\s*:/i.test(documentText))
  ) {
    return "Package";
  }

  return "Resource";
};

export const hasActiveSourcePackageReplacement = (input: {
  sourcePackageId: string;
  sourcePackages: SourcePackage[];
  activityEvents: WorkspaceActivityEvent[];
}): boolean => {
  const sourcePackageById = new Map(
    input.sourcePackages.map(sourcePackage => [
      sourcePackage.sourcePackageId,
      sourcePackage
    ])
  );
  return input.activityEvents.some(activityEvent => {
    if (activityEvent.eventType === 'workspace_file_removed' && activityEvent.subjectId === input.sourcePackageId) return true;
    if (
      activityEvent.eventType !== "source_package_replaced" ||
      activityEvent.subjectId !== input.sourcePackageId
    ) {
      return false;
    }
    const replacementSourcePackageId =
      typeof activityEvent.details.replacementSourcePackageId === "string"
        ? activityEvent.details.replacementSourcePackageId
        : null;
    const replacementSourcePackage = replacementSourcePackageId
      ? sourcePackageById.get(replacementSourcePackageId)
      : null;
    return Boolean(
      replacementSourcePackage && replacementSourcePackage.status !== "rejected"
    );
  });
};
