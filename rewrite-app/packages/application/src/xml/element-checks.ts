import type { Element as XmlElement } from "@xmldom/xmldom";
import type { ImportJobDiagnostic } from "@testcenter-rewrite-app/domain";
import { createImportDiagnostic } from "../import-diagnostic.js";
import {
  xmlChildElements,
  xmlElementDirectText,
  xmlElementLocalName,
  xmlUnsupportedAttributeNames
} from "./elements.js";

const documentMessages = {
  testtakers: {
    label: "roster",
    attribute: "testcenter_xml_testtakers_attribute_invalid",
    simpleContent: "testcenter_xml_testtakers_simple_content_invalid",
    elementContent: "testcenter_xml_testtakers_element_content_invalid"
  },
  syscheck: {
    label: "system check",
    attribute: "testcenter_xml_syscheck_attribute_invalid",
    simpleContent: "testcenter_xml_syscheck_simple_content_invalid",
    elementContent: "testcenter_xml_syscheck_element_content_invalid"
  },
  unit: {
    label: "unit",
    attribute: "testcenter_xml_unit_attribute_invalid",
    simpleContent: "testcenter_xml_unit_simple_content_invalid",
    elementContent: "testcenter_xml_unit_element_content_invalid"
  },
  booklet: {
    label: "booklet",
    attribute: "testcenter_xml_booklet_attribute_invalid",
    simpleContent: "testcenter_xml_booklet_simple_content_invalid",
    elementContent: "testcenter_xml_booklet_element_content_invalid"
  }
} as const;

export function createElementChecks(
  kind: keyof typeof documentMessages,
  sourceFileName: string,
  diagnostics: ImportJobDiagnostic[]
) {
  const messages = documentMessages[kind];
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
          messages.attribute,
          `Original Testcenter ${messages.label} '${sourceFileName}' contains unsupported attribute '${attributeName}' on ${context}.`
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
          messages.simpleContent,
          `Original Testcenter ${messages.label} '${sourceFileName}' contains nested element '${xmlElementLocalName(nestedChildren[0])}' in text-only ${context}.`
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
          messages.elementContent,
          `Original Testcenter ${messages.label} '${sourceFileName}' contains character data in element-only ${context}.`
        )
      );
    }
  };
  return {
    sourceFileName,
    diagnostics,
    validateAttributes,
    validateSimpleContent,
    validateElementOnlyContent
  };
}

export type ElementChecks = ReturnType<typeof createElementChecks>;
