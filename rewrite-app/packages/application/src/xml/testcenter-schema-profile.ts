import type { Element as XmlElement } from "@xmldom/xmldom";
import {
  getTestcenterXmlSchemaLocation,
  inspectOriginalXmlSchemaReference,
  testcenterXmlSchemaInstanceNamespace
} from "../original-xml-schema.js";
import type { XmlSchemaProfile } from "../original-xml-schema.js";
import { xmlChildrenNamed, xmlElementText } from "./elements.js";

// Original 19 accepts VariablesRef in its Unit XSD but does not resolve it
// as a workspace file. Its booklet evaluates variables from Player responses.
export const usesOriginalTestcenterVariablesRef = (
  root: XmlElement,
  profile: XmlSchemaProfile
): boolean =>
  profile === "original-19" &&
  Boolean(xmlElementText(xmlChildrenNamed(root, "VariablesRef")[0])) &&
  "schema" in inspectOriginalXmlSchemaReference("Unit", getTestcenterXmlSchemaLocation(root));

export const declaresTestcenterXmlSchemaProfile = (root: XmlElement): boolean =>
  Boolean(getTestcenterXmlSchemaLocation(root)) ||
  Array.from(
    { length: root.attributes.length },
    (_, index) => root.attributes.item(index)
  ).some(
    attribute =>
      attribute?.namespaceURI === "http://www.w3.org/2000/xmlns/" &&
      attribute.value === testcenterXmlSchemaInstanceNamespace
  );

// Raw-byte validation diagnoses decoder substitutions first. An authored
// U+FFFD is valid XML; xmldom's heuristic warning does not make it malformed.
export const isXmlReplacementCharacterWarning = (level: string, message: string): boolean =>
  level === "warning" && message === "Unicode replacement character detected, source encoding issues?";
