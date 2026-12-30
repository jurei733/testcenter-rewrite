import type { SourcePackage } from "@testcenter-rewrite-app/domain";
import { DOMParser } from "@xmldom/xmldom";
import type { Document as XmlDocument, Element as XmlElement } from "@xmldom/xmldom";
import { normalizeZipEntryPath } from "../archive/archive-input.js";
import { collectSchemaDeclaredTestcenterBookletUnitReferences } from "../xml/booklet-unit-references.js";
import type { TestcenterBookletUnitReference } from "../xml/booklet-unit-references.js";
import type { XmlSchemaProfile } from "../original-xml-schema.js";
import { decodePersistedSourceDocument } from "./source-document.js";
import { readPersistedSourceText } from "./source-text.js";
import { normalizeCanonicalPlayerResourceId } from "./testcenter-identity.js";
import {
  isXmlReplacementCharacterWarning,
  usesOriginalTestcenterVariablesRef
} from "../xml/testcenter-schema-profile.js";
import { collectTesttakersBookletReferences } from "../roster/testtakers-identity.js";
import { readTesttakersJsonRosterDocument } from "../roster/testtakers-json.js";
import { normalizeWorkspacePlayerResourceId } from "../workspace-file-catalog.js";
import {
  xmlChildElements,
  xmlChildrenNamed,
  xmlDescendantsNamed,
  xmlElementLocalName,
  xmlElementText
} from "../xml/elements.js";

export const normalizeManifestToken = (value: unknown): string =>
  String(value ?? "").trim();

export const normalizeManifestUriPathToken = (value: unknown): string => {
  const manifestToken = normalizeManifestToken(value);
  const suffixStart = manifestToken.search(/[?#]/);
  const pathToken = suffixStart >= 0
    ? manifestToken.slice(0, suffixStart)
    : manifestToken;
  try {
    return decodeURI(pathToken);
  } catch {
    // Keep malformed percent escapes literal so they cannot redirect lookup.
    return pathToken;
  }
};

export const collectLooseSourcePackageDependencyReferences = (
  sourcePackage: SourcePackage,
  originalFileIds = false,
  xmlSchemaProfile: XmlSchemaProfile = "legacy-compatibility",
  literalResourceNames = false
): string[] => {
  if (sourcePackage.fileName.toLowerCase().endsWith(".zip") || sourcePackage.mediaType.toLowerCase().includes("zip")) return [];
  const decodedDocument = decodePersistedSourceDocument(sourcePackage);
  if (!decodedDocument) return [];

  const sourceDocument = readPersistedSourceText(sourcePackage, decodedDocument);
  if (sourceDocument === null) {
    return [];
  }
  const jsonRosterDocument = readTesttakersJsonRosterDocument(sourceDocument);
  if (jsonRosterDocument) {
    return jsonRosterDocument.bookletIds;
  }
  if (
    !sourceDocument.trimStart().startsWith("<") ||
    /<!DOCTYPE\b/i.test(sourceDocument)
  ) {
    return [];
  }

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
    return [];
  }
  if (parserErrors.length > 0 || !document?.documentElement) {
    return [];
  }

  const root = document.documentElement;
  const rootName = xmlElementLocalName(root).toLowerCase();
  const references = new Set<string>();
  const addReference = (value: string | null | undefined): void => {
    const normalizedValue = value?.trim();
    if (normalizedValue) {
      references.add(normalizedValue);
    }
  };

  if (rootName === "booklet") {
    const units = xmlChildrenNamed(root, "Units")[0];
    for (const unit of units ? xmlDescendantsNamed(units, "Unit") : []) {
      addReference(unit.getAttribute("id"));
    }
  }

  if (rootName === "unit") {
    const addResource = (element: XmlElement, allowAttribute = false) => {
      const attribute = allowAttribute && ["href", "path", "src", "uri", "file", "fileName", "filename"]
        .map(name => element.getAttribute(name)).find(Boolean);
      if (attribute) addReference(attribute);
      else if (literalResourceNames && element.textContent) references.add(element.textContent);
      else addReference(xmlElementText(element));
    };
    // IQB's native Unit relations do not include Metadata/Reference.
    // Only the explicit source-package import assembles that companion
    // document. Runtime dependencies below still apply to both paths.
    if (!originalFileIds) {
      const metadata = xmlChildrenNamed(root, "Metadata")[0];
      addReference(xmlElementText(xmlChildrenNamed(metadata, "Reference")[0]));
    }
    const definition =
      xmlChildrenNamed(root, "DefinitionRef")[0] ??
      xmlChildrenNamed(root, "Definition")[0];
    const playerReference = definition?.getAttribute("player");
    addReference(playerReference ? (originalFileIds
      ? normalizeWorkspacePlayerResourceId(playerReference)
      : normalizeCanonicalPlayerResourceId(playerReference)) ?? playerReference : null);
    if (definition && xmlElementLocalName(definition) === "DefinitionRef") {
      addResource(definition, true);
    }
    if (!usesOriginalTestcenterVariablesRef(root, xmlSchemaProfile)) {
      addReference(xmlElementText(xmlChildrenNamed(root, "VariablesRef")[0]));
    }
    const codingSchemeReference = xmlChildrenNamed(root, "CodingSchemeRef")[0];
    if (codingSchemeReference) addResource(codingSchemeReference, true);
    const dependencies = xmlChildrenNamed(root, "Dependencies")[0];
    for (const dependency of dependencies
      ? xmlChildElements(dependencies)
      : []) {
      // The Original runtime follows only player files. Canonical assembly
      // retains the full authored file graph, including editor and coding files.
      if (
        xmlElementLocalName(dependency).toLowerCase() === "file" &&
        (!originalFileIds || !dependency.hasAttribute("for") || dependency.getAttribute("for") === "player")
      ) {
        addResource(dependency);
      }
    }
  }

  if (rootName === "syscheck") {
    addReference(xmlChildrenNamed(root, "Config")[0]?.getAttribute("unit"));
  }

  if (rootName === "testtakers") {
    for (const bookletId of collectTesttakersBookletReferences(root)) {
      addReference(bookletId);
    }
  }

  return [...references];
};

export const collectLooseSchemaDeclaredBookletUnitReferences = (
  sourcePackage: SourcePackage
): TestcenterBookletUnitReference[] => {
  if (sourcePackage.fileName.toLowerCase().endsWith(".zip") || sourcePackage.mediaType.toLowerCase().includes("zip")) return [];
  const decodedDocument = decodePersistedSourceDocument(sourcePackage);
  if (!decodedDocument) return [];
  const sourceDocument = readPersistedSourceText(sourcePackage, decodedDocument);
  return sourceDocument === null
    ? []
    : collectSchemaDeclaredTestcenterBookletUnitReferences(
        sourceDocument,
        sourcePackage.fileName
      );
};

export const workspaceDependencyReferenceKeys = (reference: string): string[] => {
  const normalizedReference = reference.trim().replace(/\\/g, "/");
  const normalizedUriPath = normalizeManifestUriPathToken(normalizedReference);
  const normalizedPath = normalizeZipEntryPath(normalizedUriPath);
  const baseName = normalizedUriPath.split("/").at(-1) ?? normalizedUriPath;
  return [normalizedReference, normalizedPath, baseName]
    .map(value => value.trim().toLowerCase())
    .filter((value, index, values) => value && values.indexOf(value) === index);
};
