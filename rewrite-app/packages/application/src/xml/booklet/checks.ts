import type { Element as XmlElement } from "@xmldom/xmldom";
import type { ImportJobDiagnostic } from "@testcenter-rewrite-app/domain";
import { createImportDiagnostic } from "../../import-diagnostic.js";
import {
  xmlChildElements,
  xmlElementDirectText,
  xmlElementLocalName,
  xmlUnsupportedAttributeNames
} from "../elements.js";
import { parseTestcenterSchemaVersion, testcenterSchemaVersionSupports } from "../schema-version.js";

export function bookletFeatures(schemaLocation: string) {
  const bookletSchemaVersion = parseTestcenterSchemaVersion(schemaLocation);
  const bookletSchemaSupports = (
    major: number,
    minor: number,
    patch = 0
  ): boolean =>
    testcenterSchemaVersionSupports(
      bookletSchemaVersion,
      major,
      minor,
      patch
    );
  const supportsWidgets = bookletSchemaSupports(18, 1);
  const supportsBookletCustomTexts = bookletSchemaSupports(13, 3);
  const supportsAdaptiveBookletStates = bookletSchemaSupports(15, 4);
  const supportsFractionalTimeMax = bookletSchemaSupports(16, 3);
  const supportsAllowedTimeMaxLeave = bookletSchemaSupports(16, 3);
  const supportsTimeMaxLeave = bookletSchemaSupports(15, 1, 6);
  return {
    supportsWidgets,
    supportsBookletCustomTexts,
    supportsAdaptiveBookletStates,
    supportsFractionalTimeMax,
    supportsAllowedTimeMaxLeave,
    supportsTimeMaxLeave
  };
}

export type BookletFeatures = ReturnType<typeof bookletFeatures>;

export function createElementChecks(sourceFileName: string, diagnostics: ImportJobDiagnostic[]) {
  const validateAttributes = (
    element: XmlElement,
    allowedAttributeNames: readonly string[],
    context: string
  ): void => {
    for (const attributeName of xmlUnsupportedAttributeNames(
      element,
      new Set(allowedAttributeNames)
    )) {
      diagnostics.push(
        createImportDiagnostic(
          "testcenter_xml_booklet_attribute_invalid",
          `Original Testcenter booklet '${sourceFileName}' contains unsupported attribute '${attributeName}' on ${context}.`
        )
      );
    }
  };
  const validateSimpleContent = (
    element: XmlElement,
    context: string
  ): void => {
    const nestedChildren = xmlChildElements(element);
    if (nestedChildren.length > 0) {
      diagnostics.push(
        createImportDiagnostic(
          "testcenter_xml_booklet_simple_content_invalid",
          `Original Testcenter booklet '${sourceFileName}' contains nested element '${xmlElementLocalName(nestedChildren[0])}' in text-only ${context}.`
        )
      );
    }
  };
  const validateElementOnlyContent = (
    element: XmlElement,
    context: string
  ): void => {
    if (xmlElementDirectText(element)) {
      diagnostics.push(
        createImportDiagnostic(
          "testcenter_xml_booklet_element_content_invalid",
          `Original Testcenter booklet '${sourceFileName}' contains character data in element-only ${context}.`
        )
      );
    }
  };
  return { sourceFileName, diagnostics, validateAttributes, validateSimpleContent, validateElementOnlyContent };
}

export type ElementChecks = ReturnType<typeof createElementChecks>;
