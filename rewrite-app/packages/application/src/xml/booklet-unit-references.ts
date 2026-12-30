import { DOMParser } from "@xmldom/xmldom";
import type { Element as XmlElement } from "@xmldom/xmldom";
import {
  declaresTestcenterXmlSchemaProfile,
  isXmlReplacementCharacterWarning
} from "./testcenter-schema-profile.js";
import {
  xmlChildrenNamed,
  xmlDescendantsNamed,
  xmlElementLocalName,
  xmlElementText
} from "./elements.js";

export const parseTestcenterXmlRoot = (sourceDocument: string): XmlElement | null => {
  const parserErrors: string[] = [];
  try {
    const document = new DOMParser({
      onError(level, message) {
        if (!isXmlReplacementCharacterWarning(level, message)) {
          parserErrors.push(message);
        }
      }
    }).parseFromString(sourceDocument, "application/xml");
    return parserErrors.length === 0 ? document?.documentElement ?? null : null;
  } catch {
    return null;
  }
};

export type TestcenterBookletUnitReference = {
  bookletFileName: string;
  bookletId: string;
  unitId: string;
};

export const collectTestcenterBookletUnitReferences = (
  sourceDocument: string,
  bookletFileName: string
): TestcenterBookletUnitReference[] => {
  const root = parseTestcenterXmlRoot(sourceDocument);
  if (!root || xmlElementLocalName(root) !== "Booklet") {
    return [];
  }
  const metadata = xmlChildrenNamed(root, "Metadata")[0];
  const bookletId = xmlElementText(xmlChildrenNamed(metadata ?? root, "Id")[0]);
  const units = xmlChildrenNamed(root, "Units")[0];
  const seenUnitIds = new Set<string>();
  return (units ? xmlDescendantsNamed(units, "Unit") : []).flatMap(unit => {
    const unitId = unit.getAttribute("id")?.trim() ?? "";
    const identityKey = unitId.toLowerCase();
    if (!unitId || seenUnitIds.has(identityKey)) {
      return [];
    }
    seenUnitIds.add(identityKey);
    return [{ bookletFileName, bookletId, unitId }];
  });
};

export const collectSchemaDeclaredTestcenterBookletUnitReferences = (
  sourceDocument: string,
  bookletFileName: string
): TestcenterBookletUnitReference[] => {
  const root = parseTestcenterXmlRoot(sourceDocument);
  return root && declaresTestcenterXmlSchemaProfile(root)
    ? collectTestcenterBookletUnitReferences(sourceDocument, bookletFileName)
    : [];
};
