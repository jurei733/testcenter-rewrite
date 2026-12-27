import { DOMParser } from "@xmldom/xmldom";
import type { Document as XmlDocument } from "@xmldom/xmldom";
import { normalizeRuntimeDocument } from "./content-normalization.js";
import { decodeXmlAttributeValue, decodeXmlTextContent } from "./testcenter-identity.js";
import { normalizeManifestToken } from "./workspace-references.js";
import { parseXmlAttributes, readXmlAttribute } from "../xml/xml-content-fields.js";
import {
  xmlChildElements,
  xmlChildrenNamed,
  xmlElementLocalName,
  xmlElementText
} from "../xml/elements.js";
import { isXmlReplacementCharacterWarning } from "../xml/testcenter-schema-profile.js";
import type { ZipUnitDefinition } from "../archive/zip-unit-content.js";

export const extractZipUnitDefinition = (
  sourceDocument: string
): ZipUnitDefinition => {
  const definitionMatch = sourceDocument.match(
    /<((?:[a-zA-Z_][\w.-]*:)?(DefinitionRef|Definition))\b([^>]*?)(?:\/>|>([\s\S]*?)<\/\1>)/i
  );
  if (!definitionMatch) {
    return {
      playerKey: null,
      reference: null,
      unitDefinition: null,
      unitDefinitionType: null
    };
  }

  const attributes = parseXmlAttributes(definitionMatch[3] ?? "");
  const playerKey = normalizeManifestToken(
    readXmlAttribute(attributes, "player", "playerId", "playerKey", "type")
  );
  const rawContent = definitionMatch[4] ?? "";
  const reference =
    definitionMatch[2]?.toLowerCase() === "definitionref"
      ? normalizeManifestToken(
          readXmlAttribute(
            attributes,
            "href",
            "path",
            "src",
            "uri",
            "file",
            "fileName",
            "filename"
          ) ?? decodeXmlTextContent(rawContent)
        )
      : "";
  const cdata = rawContent.match(/^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/i)?.[1];
  const inlineDefinition =
    definitionMatch[2]?.toLowerCase() === "definition"
      ? normalizeRuntimeDocument(cdata ?? decodeXmlAttributeValue(rawContent.trim()))
      : undefined;

  return {
    playerKey: playerKey || null,
    reference: reference || null,
    unitDefinition: inlineDefinition ?? null,
    unitDefinitionType: playerKey || null
  };
};

type DeclaredTestcenterUnitCrossReferences = {
  playerKey: string | null;
  definitionReference: string | null;
  variablesReference: string | null;
  playerResourceReferences: string[];
};

export const extractDeclaredTestcenterUnitCrossReferences = (
  sourceDocument: string
): DeclaredTestcenterUnitCrossReferences | null => {
  const parserErrors: string[] = [];
  let document: XmlDocument | null = null;
  try {
    document = new DOMParser({
      onError(level, message) {
        if (!isXmlReplacementCharacterWarning(level, message)) {
          parserErrors.push(message);
        }
      }
    }).parseFromString(sourceDocument, "application/xml");
  } catch {
    return null;
  }
  if (parserErrors.length > 0 || !document?.documentElement) {
    return null;
  }

  const root = document.documentElement;
  const schemaLocation =
    root.getAttributeNS(
      "http://www.w3.org/2001/XMLSchema-instance",
      "noNamespaceSchemaLocation"
    ) || root.getAttribute("xsi:noNamespaceSchemaLocation");
  if (
    xmlElementLocalName(root) !== "Unit" ||
    !/(?:^|\/)definitions\/vo_Unit\.xsd(?:[?#].*)?$/i.test(schemaLocation ?? "")
  ) {
    return null;
  }

  const definition =
    xmlChildrenNamed(root, "DefinitionRef")[0] ??
    xmlChildrenNamed(root, "Definition")[0];
  const playerKey = definition?.getAttribute("player")?.trim() || null;
  const definitionReferenceAttribute = definition
    ? ["href", "path", "src", "uri", "file", "fileName", "filename"]
        .map(attributeName => definition.getAttribute(attributeName)?.trim())
        .find(Boolean)
    : undefined;
  const definitionReference =
    definition && xmlElementLocalName(definition) === "DefinitionRef"
      ? definitionReferenceAttribute || xmlElementText(definition) || null
      : null;
  const variablesReference =
    xmlElementText(xmlChildrenNamed(root, "VariablesRef")[0]) || null;
  const dependencies = xmlChildrenNamed(root, "Dependencies")[0];
  const playerResourceReferences = dependencies
    ? xmlChildElements(dependencies)
        .filter(dependency => {
          const dependencyName = xmlElementLocalName(dependency);
          const target = dependency.getAttribute("for")?.trim();
          return (
            ["File", "file"].includes(dependencyName) &&
            (!target || target === "player")
          );
        })
        .map(xmlElementText)
        .filter(Boolean)
    : [];

  return {
    playerKey,
    definitionReference: definitionReference || null,
    variablesReference,
    playerResourceReferences: [...new Set(playerResourceReferences)]
  };
};
