import type { SourcePackage } from "@testcenter-rewrite-app/domain";
import { normalizeZipEntryPath } from "../archive/archive-input.js";
import type { XmlSchemaProfile } from "../original-xml-schema.js";
import {
  collectAssemblyResourceIdentifiers,
  encodeUnicodeSourceTextForAssembly
} from "./source-assembly.js";
import { decodePersistedSourceDocument } from "./source-document.js";
import type { SourcePackageAssemblyEntry } from "../archive/stored-zip.js";
import {
  collectLooseSourcePackageDependencyReferences,
  workspaceDependencyReferenceKeys
} from "./workspace-references.js";

export type WorkspaceDependencyCandidate = {
  sourcePackage: SourcePackage; identifierKeys: Set<string>;
  normalizedFileName: string; normalizedFileBaseName: string;
};

export const projectWorkspaceDependencyCandidate = (
  sourcePackage: SourcePackage, originalFileIds = false
): WorkspaceDependencyCandidate | null => {
  const decodedDocument = decodePersistedSourceDocument(sourcePackage);
  if (!decodedDocument) {
    return null;
  }
  const assemblyEntry: SourcePackageAssemblyEntry = {
    sourcePackageId: sourcePackage.sourcePackageId,
    fileName: sourcePackage.fileName.trim().replace(/\\/g, "/"),
    bytes: /^data:/i.test(sourcePackage.sourceDocument ?? "")
      ? decodedDocument.bytes
      : encodeUnicodeSourceTextForAssembly(sourcePackage.sourceDocument ?? "")
  };
  const normalizedFileName = normalizeZipEntryPath(
    assemblyEntry.fileName
  ).toLowerCase();
  const normalizedMediaType = sourcePackage.mediaType.toLowerCase();
  const metadataReadable =
    normalizedMediaType.startsWith("text/") ||
    normalizedMediaType.includes("json") ||
    normalizedMediaType.includes("xml") ||
    /\.(?:html?|json|xml|manifest|imsmanifest)$/i.test(normalizedFileName);
  const fileBaseName =
    assemblyEntry.fileName.split("/").at(-1) ?? assemblyEntry.fileName;
  const identifierKeys = new Set(
    (metadataReadable
      ? collectAssemblyResourceIdentifiers(assemblyEntry, originalFileIds)
      : [assemblyEntry.fileName, fileBaseName]
    ).flatMap(workspaceDependencyReferenceKeys)
  );
  return {
    sourcePackage,
    identifierKeys,
    normalizedFileName,
    normalizedFileBaseName:
      normalizedFileName.split("/").at(-1) ?? normalizedFileName
  };
};

export type WorkspaceDependencyAnalysis = {
  literalUnits: ReadonlySet<string>;
  candidate: typeof projectWorkspaceDependencyCandidate;
  references(source: SourcePackage, originalFileIds?: boolean): string[];
};

/** Reuse derived metadata only inside one synchronous workspace snapshot.
 * FileID modes stay separate; no decoded archive buffers are retained. */
export const createWorkspaceDependencyAnalysis = (
  xmlSchemaProfile: XmlSchemaProfile, literalUnits: ReadonlySet<string>
): WorkspaceDependencyAnalysis => {
  const candidates = new WeakMap<SourcePackage, Map<boolean, WorkspaceDependencyCandidate | null>>();
  const references = new WeakMap<SourcePackage, Map<boolean, string[]>>();
  return {
    literalUnits,
    candidate(source, originalFileIds = false) {
      let modes = candidates.get(source);
      if (!modes) {modes = new Map(); candidates.set(source, modes);}
      if (!modes.has(originalFileIds)) modes.set(originalFileIds, projectWorkspaceDependencyCandidate(source, originalFileIds));
      return modes.get(originalFileIds)!;
    },
    references(source, originalFileIds = false) {
      let modes = references.get(source);
      if (!modes) {modes = new Map(); references.set(source, modes);}
      if (!modes.has(originalFileIds)) {
        modes.set(originalFileIds, collectLooseSourcePackageDependencyReferences(source, originalFileIds, xmlSchemaProfile, literalUnits.has(source.sourcePackageId)));
      }
      return modes.get(originalFileIds)!;
    }
  };
};
