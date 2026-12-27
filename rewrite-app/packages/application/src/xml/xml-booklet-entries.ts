import type { SourcePackageContentStructure } from "@testcenter-rewrite-app/domain";
import { normalizeUnitContent, toDisplayLabel } from "../source/content-normalization.js";
import { decodeXmlTextContent } from "../source/testcenter-identity.js";
import { normalizeManifestToken } from "../source/workspace-references.js";
import type { XmlBookletDetails } from "./xml-booklet-details.js";
import {
  decodeXmlBookletLabel,
  parseXmlAttributes,
  readXmlAttribute,
  readXmlChildText,
  readXmlProjectedChildText,
  xmlNonElementSection
} from "./xml-content-fields.js";
import { readXmlUnitEntryIdentity, readXmlUnitEntryKey } from "./xml-unit-identity.js";

const matchXmlBookletElements = (
  matchableDocument: string,
  bookletTagNames: string
) =>
  matchableDocument.matchAll(new RegExp(
    `<((?:[a-zA-Z_][\\w.-]*:)?(?:${bookletTagNames}))\\b([^>]*)>([\\s\\S]*?)<\\/\\1>`,
    "dgi"
  ));

export const maskXmlNonElementSections = (value: string): string =>
  // Preserve offsets for slicing the original text after matching real tags.
  value.replace(
    new RegExp(xmlNonElementSection.source, "g"),
    section => " ".repeat(section.length)
  );

const xmlBookletUnitPattern =
  /<((?:[a-zA-Z_][\w.-]*:)?(?:unit|unitRef|unit-ref|unitReference|unitDefinition|assessmentItem|assessment-item|assessmentItemRef|assessment-item-ref|itemRef|item-ref|unitFile|unit-file|resource|file|item|task|module))\b([^>]*?)(?:\/>|>([\s\S]*?)<\/\1>)/dgi;

const readXmlMatchedContent = (source: string, match: RegExpMatchArray): string => {
  const range = match.indices?.[3];
  return range ? source.slice(...range) : "";
};

export const collectXmlBookletEntries = (
  sourceDocument: string,
  matchableDocument: string,
  bookletTagNames: string,
  { hierarchies, originalBookletDisplayLabel }: XmlBookletDetails
): SourcePackageContentStructure["bookletEntries"] => {
  const bookletEntries: SourcePackageContentStructure["bookletEntries"] = [];

  const readBookletConfig = (
    bookletContent: string,
    matchableBookletContent: string
  ): Record<string, string> => {
    const configRange = matchableBookletContent.match(
      /<((?:[a-zA-Z_][\w.-]*:)?BookletConfig)\b[^>]*>([\s\S]*?)<\/\1>/id
    )?.indices?.[2];
    if (!configRange) {
      return {};
    }
    const configContent = bookletContent.slice(...configRange);
    return Object.fromEntries(
      [...matchableBookletContent.slice(...configRange).matchAll(
        /<((?:[a-zA-Z_][\w.-]*:)?Config)\b([^>]*?)(?:\/>|>([\s\S]*?)<\/\1>)/dgi
      )].flatMap(configMatch => {
        const attributes = parseXmlAttributes(configMatch[2] ?? "");
        const key = normalizeManifestToken(
          readXmlAttribute(attributes, "key", "name", "id")
        );
        const value = normalizeManifestToken(
          readXmlAttribute(attributes, "value") ??
            decodeXmlTextContent(readXmlMatchedContent(configContent, configMatch))
        );
        return key ? [[key, value] as const] : [];
      })
    );
  };

  for (const bookletMatch of matchXmlBookletElements(matchableDocument, bookletTagNames)) {
    const bookletContent = readXmlMatchedContent(sourceDocument, bookletMatch);
    const matchableBookletContent = bookletMatch[3] ?? "";
    const bookletAttributes = parseXmlAttributes(bookletMatch[2] ?? "");
    const unitEntries: SourcePackageContentStructure["bookletEntries"][number]["unitEntries"] = [];

    for (const unitMatch of matchableBookletContent.matchAll(xmlBookletUnitPattern)) {
      const unitAttributes = parseXmlAttributes(unitMatch[2] ?? "");
      const unitContent = readXmlMatchedContent(bookletContent, unitMatch);
      const unitKey = readXmlUnitEntryKey(unitAttributes, unitContent);
      const originalUnitId = String(
        readXmlAttribute(
          unitAttributes,
          "originalUnitId",
          "originalUnitKey",
          "id"
        ) ?? ""
      ).trim();
      const description = normalizeUnitContent(
        readXmlAttribute(
          unitAttributes,
          "description",
          "summary",
          "instructions"
        ) ?? readXmlChildText(unitContent, "description", "summary", "instructions")
      );
      const content = normalizeUnitContent(
        readXmlAttribute(
          unitAttributes,
          "content",
          "prompt",
          "question",
          "body",
          "itemBody",
          "item-body",
          "definition",
          "text",
          "stimulus",
          "markdown",
          "html"
        ) ??
          readXmlChildText(
            unitContent,
            "content",
            "prompt",
            "question",
            "body",
            "itemBody",
            "item-body",
            "definition",
            "text",
            "stimulus",
            "markdown",
            "html"
          )
      );
      const shortLabel = String(
        readXmlAttribute(unitAttributes, "labelshort", "labelShort") ??
          readXmlChildText(unitContent, "labelshort", "labelShort") ??
          ""
      ).trim();
      const authoredDisplayLabel =
        readXmlAttribute(
          unitAttributes,
          "displayLabel",
          "label",
          "title",
          "name",
          "displayName"
        ) ??
        readXmlProjectedChildText(
          unitContent,
          ["title", "label", "name", "displayName"]
        );
      unitEntries.push({
        unitKey,
        ...(originalUnitId && originalUnitId !== unitKey
          ? { originalUnitId }
          : {}),
        displayLabel:
          authoredDisplayLabel === undefined
            ? shortLabel || toDisplayLabel("Unit", unitKey) || unitKey
            : authoredDisplayLabel.trim(),
        ...(shortLabel ? { shortLabel } : {}),
        ...(description ? { description } : {}),
        ...(content ? { content } : {})
      });
    }

    const bookletKey = String(
        readXmlAttribute(
          bookletAttributes,
          "bookletKey",
          "bookletId",
          "testletKey",
          "testletId",
          "assessmentTestKey",
          "assessmentTestId",
          "identifier",
          "key",
          "id",
          "alias",
          "code"
        ) ??
          readXmlProjectedChildText(
            bookletContent,
            [
              "bookletKey",
              "bookletId",
              "testletKey",
              "testletId",
              "assessmentTestKey",
              "assessmentTestId",
              "assessmentSectionKey",
              "assessmentSectionId",
              "sectionKey",
              "sectionId",
              "identifier",
              "key",
              "id",
              "alias",
              "code"
            ],
            { matchableContent: matchableBookletContent, preserveEmpty: false }
          ) ??
          ""
      ).trim();
    const hierarchy = hierarchies.get(bookletKey);
    const authoredDisplayLabel =
      (bookletMatch[1] === "Booklet" ? originalBookletDisplayLabel : undefined) ??
      readXmlAttribute(
        bookletAttributes,
        "displayLabel",
        "label",
        "title",
        "name",
        "displayName"
      ) ??
      readXmlProjectedChildText(
        bookletContent,
        ["title", "label", "name", "displayName"],
        { matchableContent: matchableBookletContent, decode: decodeXmlBookletLabel }
      );
    bookletEntries.push({
      bookletKey,
      displayLabel:
        authoredDisplayLabel === undefined
          ? toDisplayLabel("Booklet", bookletKey) || bookletKey
          : authoredDisplayLabel.trim(),
      ...(hierarchy && Object.keys(hierarchy.customTexts).length > 0
        ? { customTexts: hierarchy.customTexts }
        : {}),
      config: readBookletConfig(bookletContent, matchableBookletContent),
      ...(hierarchy?.rootRestrictions
        ? { rootRestrictions: hierarchy.rootRestrictions }
        : {}),
      ...(hierarchy?.stateEntries.length
        ? { stateEntries: hierarchy.stateEntries }
        : {}),
      ...(hierarchy?.testletEntries.length
        ? { testletEntries: hierarchy.testletEntries }
        : {}),
      unitEntries: unitEntries.map(unitEntry => {
        const testletPath = hierarchy?.unitTestletPaths.get(unitEntry.unitKey);
        return testletPath?.length
          ? { ...unitEntry, testletPath }
          : unitEntry;
      })
    });
  }

  return bookletEntries;
};

export const collectXmlBookletUnitContentPathCandidates = (
  sourceDocument: string
): Map<string, string[]> => {
  const candidatesByUnitKey = new Map<string, string[]>();

  for (const bookletMatch of matchXmlBookletElements(
    maskXmlNonElementSections(sourceDocument),
    "booklet|testlet|assessmentTest|assessment-test|assessmentSection|assessment-section|section"
  )) {
    const bookletContent = readXmlMatchedContent(sourceDocument, bookletMatch);
    for (const unitMatch of (bookletMatch[3] ?? "").matchAll(xmlBookletUnitPattern)) {
      const unitAttributes = parseXmlAttributes(unitMatch[2] ?? "");
      const unitContent = readXmlMatchedContent(bookletContent, unitMatch);
      const unitKey = readXmlUnitEntryKey(unitAttributes, unitContent);
      const unitIdentity = readXmlUnitEntryIdentity(unitAttributes, unitContent);
      const contentPath = String(
        readXmlAttribute(
          unitAttributes,
          "href",
          "path",
          "src",
          "uri",
          "file",
          "fileName",
          "filename"
        ) ??
          readXmlChildText(
            unitContent,
            "href",
            "path",
            "src",
            "uri",
            "file",
            "fileName",
            "filename"
          ) ??
          (unitIdentity && unitIdentity !== unitKey ? unitIdentity : "")
      ).trim();

      if (!unitKey || !contentPath || unitKey === contentPath) {
        continue;
      }

      const existingCandidates = candidatesByUnitKey.get(unitKey) ?? [];
      candidatesByUnitKey.set(unitKey, [
        ...new Set([...existingCandidates, contentPath])
      ]);
    }
  }

  return candidatesByUnitKey;
};
