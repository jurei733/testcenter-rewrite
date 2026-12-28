import { DOMParser } from "@xmldom/xmldom";
import type { Document as XmlDocument, Element as XmlElement } from "@xmldom/xmldom";
import { createHash } from "node:crypto";
import type { TesttakersRosterStructure } from "./testtakers-json-input.js";
import { readTesttakersJsonRosterDocument } from "./testtakers-json.js";
import { xmlChildrenNamed, xmlElementLocalName, xmlElementText } from "../xml/elements.js";

export const collectTesttakersBookletReferences = (
  root: XmlElement
): string[] => {
  if (xmlElementLocalName(root).toLowerCase() !== "testtakers") {
    return [];
  }
  const bookletIds = new Set<string>();
  for (const group of xmlChildrenNamed(root, "Group")) {
    for (const login of xmlChildrenNamed(group, "Login")) {
      for (const booklet of xmlChildrenNamed(login, "Booklet")) {
        const bookletId = xmlElementText(booklet).replace(/\s/g, "");
        if (bookletId) {
          bookletIds.add(bookletId);
        }
      }
    }
  }
  return [...bookletIds];
};

export const readTesttakersRosterStructure = (
  sourceDocument: string
): TesttakersRosterStructure | null => {
  const parserErrors: string[] = [];
  let document: XmlDocument | null = null;
  try {
    document = new DOMParser({
      onError(level, message) {
        if (level === "error" || level === "fatalError") {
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
    xmlElementLocalName(root).toLowerCase() !== "testtakers"
  ) {
    return null;
  }

  const groups = xmlChildrenNamed(root, "Group").map(group => {
    const groupId = group.getAttribute("id")?.trim() ?? "";
    const loginNames = xmlChildrenNamed(group, "Login")
      .map(login => login.getAttribute("name")?.trim() ?? "");
    return { groupId, loginNames };
  });
  if (
    groups.length === 0 ||
    groups.some(
      group =>
        !group.groupId ||
        group.loginNames.length === 0 ||
        group.loginNames.some(loginName => !loginName)
    )
  ) {
    return null;
  }
  return { groups };
};

type TesttakersRosterIdentity = {
  fileType: "Testtakers";
  id: string;
  source: "roster";
};

const createTesttakersRosterIdentity = (
  rosterStructure: TesttakersRosterStructure | null
): TesttakersRosterIdentity | null => {
  if (!rosterStructure) {
    return null;
  }
  const groupIdentities = rosterStructure.groups.map(group => ({
    groupId: group.groupId.toLowerCase(),
    loginNames: group.loginNames.map(loginName => loginName.toLowerCase()).sort()
  }));
  groupIdentities.sort((left, right) =>
    left.groupId.localeCompare(right.groupId)
  );
  const rosterDigest = createHash("sha256")
    .update(JSON.stringify(groupIdentities))
    .digest("hex");
  return {
    fileType: "Testtakers",
    id: `roster:${rosterDigest}`,
    source: "roster"
  };
};

export const readTesttakersRosterIdentity = (
  sourceDocument: string
): TesttakersRosterIdentity | null =>
  createTesttakersRosterIdentity(readTesttakersRosterStructure(sourceDocument));

export const readTesttakersJsonRosterIdentity = (
  sourceDocument: string
): TesttakersRosterIdentity | null =>
  createTesttakersRosterIdentity(
    readTesttakersJsonRosterDocument(sourceDocument)?.structure ?? null
  );
