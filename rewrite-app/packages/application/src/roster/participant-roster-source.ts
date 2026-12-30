import type { ParticipantRosterSource } from "@testcenter-rewrite-app/contracts/participant-roster";
import type { SourcePackage } from "@testcenter-rewrite-app/domain";
import { readTesttakersRosterStructure } from "./testtakers-identity.js";
import type { TesttakersJsonRosterInspection } from "./testtakers-json-input.js";
import {
  inspectTesttakersJsonRosterDocument,
  readTesttakersJsonRosterDocument
} from "./testtakers-json.js";
import { readPersistedSourceText } from "../source/source-text.js";
import { readTestcenterXmlFileIdentity } from "../source/testcenter-identity.js";
import { readZipEntries } from "../archive/zip-directory.js";
import { decodeBase64ZipSourceDocument } from "../archive/zip-document.js";
import { zipEntryPathIdentity } from "../archive/zip-entry-acceptance.js";
import { readZipEntryText } from "../archive/zip-entry.js";

export const inspectParticipantRosterJsonSource = (
  rosterSource: ParticipantRosterSource
): TesttakersJsonRosterInspection => {
  if (typeof rosterSource === "string") {
    const trimmedSource = rosterSource.trimStart();
    if (!trimmedSource.startsWith("{")) {
      return { status: "not_testtakers" };
    }
    try {
      const parsed = JSON.parse(rosterSource) as unknown;
      if (
        typeof parsed !== "object" ||
        parsed === null ||
        Array.isArray(parsed) ||
        !Object.prototype.hasOwnProperty.call(parsed, "groups")
      ) {
        return { status: "not_testtakers" };
      }
    } catch {
      return { status: "invalid", reason: "the document is not valid JSON" };
    }
    return inspectTesttakersJsonRosterDocument(rosterSource);
  }

  if (
    Array.isArray(rosterSource) ||
    !Object.prototype.hasOwnProperty.call(rosterSource, "groups")
  ) {
    return { status: "not_testtakers" };
  }
  return inspectTesttakersJsonRosterDocument(JSON.stringify(rosterSource));
};

export type ParticipantRosterDocument = {
  sourceFileName: string;
  rosterText: ParticipantRosterSource;
};

export const extractTesttakersRosterDocumentsFromZipSourcePackage = (
  sourcePackage: SourcePackage,
  acceptedEntryPaths?: ReadonlySet<string>
): ParticipantRosterDocument[] => {
  if (
    !sourcePackage.sourceDocument ||
    (!sourcePackage.fileName.toLowerCase().endsWith(".zip") &&
      !sourcePackage.mediaType.toLowerCase().includes("zip"))
  ) {
    return [];
  }

  const zipBuffer = decodeBase64ZipSourceDocument(sourcePackage.sourceDocument);
  const entries = zipBuffer ? readZipEntries(zipBuffer) : null;
  if (!zipBuffer || !entries) {
    return [];
  }

  const rosterDocuments: ParticipantRosterDocument[] = [];
  for (const entry of entries) {
    const normalizedFileName = entry.fileName.toLowerCase();
    if (
      entry.fileName.endsWith("/") ||
      (acceptedEntryPaths &&
        !acceptedEntryPaths.has(zipEntryPathIdentity(entry.fileName))) ||
      (!normalizedFileName.endsWith(".xml") &&
        !normalizedFileName.endsWith(".json"))
    ) {
      continue;
    }
    const rosterText = readZipEntryText(zipBuffer, entry);
    if (
      rosterText &&
      (readTestcenterXmlFileIdentity(rosterText)?.fileType === "Testtakers" ||
        readTesttakersJsonRosterDocument(rosterText))
    ) {
      rosterDocuments.push({
        sourceFileName: entry.fileName,
        rosterText
      });
    }
  }
  return rosterDocuments;
};

type TesttakersRosterIdentityValues = {
  groupIds: Map<string, string>;
  exactGroupIds: Map<string, string>;
  loginNames: Map<string, string>;
};

export const collectTesttakersRosterIdentityValues = (
  sourcePackage: SourcePackage
): TesttakersRosterIdentityValues | null => {
  const rosterDocuments = extractTesttakersRosterDocumentsFromZipSourcePackage(
    sourcePackage
  );
  if (rosterDocuments.length === 0) {
    const sourceDocument = readPersistedSourceText(sourcePackage);
    if (sourceDocument !== null) {
      const xmlStructure = readTesttakersRosterStructure(sourceDocument);
      const jsonStructure = readTesttakersJsonRosterDocument(sourceDocument)
        ?.structure;
      if (xmlStructure || jsonStructure) {
        rosterDocuments.push({
          sourceFileName: sourcePackage.fileName,
          rosterText: sourceDocument
        });
      }
    }
  }
  if (rosterDocuments.length === 0) {
    return null;
  }

  const groupIds = new Map<string, string>();
  const exactGroupIds = new Map<string, string>();
  const loginNames = new Map<string, string>();
  for (const rosterDocument of rosterDocuments) {
    if (typeof rosterDocument.rosterText !== "string") {
      continue;
    }
    const structure =
      readTesttakersRosterStructure(rosterDocument.rosterText) ??
      readTesttakersJsonRosterDocument(rosterDocument.rosterText)?.structure;
    if (!structure) {
      continue;
    }
    for (const group of structure.groups) {
      if (group.groupId) exactGroupIds.set(group.groupId, group.groupId);
      const normalizedGroupId = group.groupId.toLocaleLowerCase("en-US");
      if (normalizedGroupId && !groupIds.has(normalizedGroupId)) {
        groupIds.set(normalizedGroupId, group.groupId);
      }
      for (const loginName of group.loginNames) {
        const normalizedLoginName = loginName.toLocaleLowerCase("en-US");
        if (normalizedLoginName && !loginNames.has(normalizedLoginName)) {
          loginNames.set(normalizedLoginName, loginName);
        }
      }
    }
  }
  return groupIds.size > 0 || loginNames.size > 0
    ? { groupIds, exactGroupIds, loginNames }
    : null;
};
