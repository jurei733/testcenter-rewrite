import type { ImportJobDiagnostic } from "@testcenter-rewrite-app/domain";
import { createImportDiagnostic } from "../import-diagnostic.js";
import { collectTesttakersBookletReferences } from "../roster/testtakers-identity.js";
import { extractDeclaredTestcenterUnitCrossReferences } from "../source/unit-references.js";
import type { XmlManifestResource } from "../xml/xml-manifest-resources.js";
import type { XmlValidationContext } from "../xml/xml-source-validation.js";
import { readZipEntryText } from "./zip-entry.js";
import type { ZipManifestExtractionResult } from "./zip-manifest.js";
import { findZipUnitReferencedEntry } from "./zip-unit-references.js";
import {
  collectTestcenterAdaptiveVariableReferences,
  collectTestcenterVariableIds
} from "../source/adaptive-variables.js";
import type { TestcenterAdaptiveVariableReference } from "../source/adaptive-variables.js";
import {
  inspectTesttakersJsonRosterDocument,
  looksLikeTesttakersJsonFileName
} from "../roster/testtakers-json.js";
import { workspaceDependencyReferenceKeys } from "../source/workspace-references.js";
import {
  collectSchemaDeclaredTestcenterBookletUnitReferences,
  parseTestcenterXmlRoot
} from "../xml/booklet-unit-references.js";
import type { TestcenterBookletUnitReference } from "../xml/booklet-unit-references.js";
import { xmlChildrenNamed, xmlElementLocalName, xmlElementText } from "../xml/elements.js";
import { usesOriginalTestcenterVariablesRef } from "../xml/testcenter-schema-profile.js";

type ZipReferenceInput = {
  manifestExtraction: Extract<ZipManifestExtractionResult, { status: "found" }>;
  manifestResources: Map<string, XmlManifestResource>;
  profile: XmlValidationContext["profile"];
};

function collectXmlReferences({manifestExtraction, manifestResources, profile}: ZipReferenceInput) {
  const unitVariablesById = new Map<
    string,
    { sourceFileName: string; variableIds: Set<string>; usesResponseVariables: boolean }
  >();
  const availableUnitReferenceKeys = new Set<string>();
  const adaptiveVariableReferences: TestcenterAdaptiveVariableReference[] = [];
  const bookletUnitReferences: TestcenterBookletUnitReference[] = [];
  const bookletSourceFileById = new Map<string, string>();
  const testtakersBookletReferences: Array<{
    bookletId: string;
    sourceFileName: string;
  }> = [];
  for (const entry of manifestExtraction.entries) {
    if (
      entry.fileName.endsWith("/") ||
      !entry.fileName.toLowerCase().endsWith(".xml")
    ) {
      continue;
    }
    const sourceDocument = readZipEntryText(
      manifestExtraction.zipBuffer,
      entry
    );
    if (sourceDocument === null) {
      continue;
    }
    adaptiveVariableReferences.push(
      ...collectTestcenterAdaptiveVariableReferences(
        sourceDocument,
        entry.fileName
      )
    );
    const root = parseTestcenterXmlRoot(sourceDocument);
    if (!root) {
      continue;
    }
    const rootName = xmlElementLocalName(root);
    if (rootName === "Booklet") {
      bookletUnitReferences.push(
        ...collectSchemaDeclaredTestcenterBookletUnitReferences(
          sourceDocument,
          entry.fileName
        )
      );
      const metadata = xmlChildrenNamed(root, "Metadata")[0];
      const bookletId = xmlElementText(
        xmlChildrenNamed(metadata ?? root, "Id")[0]
      );
      if (bookletId && !bookletSourceFileById.has(bookletId.toLowerCase())) {
        bookletSourceFileById.set(bookletId.toLowerCase(), entry.fileName);
      }
    } else if (rootName === "Testtakers") {
      testtakersBookletReferences.push(
        ...collectTesttakersBookletReferences(root).map(bookletId => ({
          bookletId,
          sourceFileName: entry.fileName
        }))
      );
    }
    if (rootName !== "Unit") {
      continue;
    }
    const metadata = xmlChildrenNamed(root, "Metadata")[0];
    const unitId = xmlElementText(xmlChildrenNamed(metadata ?? root, "Id")[0]);
    if (!unitId) {
      continue;
    }
    availableUnitReferenceKeys.add(unitId.toLowerCase());
    for (const referenceKey of workspaceDependencyReferenceKeys(entry.fileName)) {
      availableUnitReferenceKeys.add(referenceKey);
    }
    const variableIds = collectTestcenterVariableIds(root);
    const declaredUnitReferences =
      extractDeclaredTestcenterUnitCrossReferences(sourceDocument);
    if (declaredUnitReferences?.variablesReference) {
      const variablesEntry = findZipUnitReferencedEntry(
        manifestExtraction,
        entry,
        declaredUnitReferences.variablesReference,
        manifestResources
      );
      const variablesDocument = variablesEntry
        ? readZipEntryText(manifestExtraction.zipBuffer, variablesEntry)
        : null;
      const variablesRoot = variablesDocument
        ? parseTestcenterXmlRoot(variablesDocument)
        : null;
      if (variablesRoot) {
        for (const variableId of collectTestcenterVariableIds(variablesRoot)) {
          variableIds.add(variableId);
        }
      }
    }
    if (!unitVariablesById.has(unitId.toLowerCase())) {
      unitVariablesById.set(unitId.toLowerCase(), {
        sourceFileName: entry.fileName,
        variableIds,
        usesResponseVariables: usesOriginalTestcenterVariablesRef(root, profile)
      });
    }
  }
  return {
    unitVariablesById, availableUnitReferenceKeys, adaptiveVariableReferences,
    bookletUnitReferences, bookletSourceFileById, testtakersBookletReferences
  };
}

/** Keep roster syntax errors before missing booklets, units and adaptive variables.
 * Quarantine runs separately and rechecks dependencies after removing invalid files.
 */
export function validateZipReferences(input: ZipReferenceInput): ImportJobDiagnostic[] {
  const {manifestExtraction} = input;
  const diagnostics: ImportJobDiagnostic[] = [];
  const {
    unitVariablesById, availableUnitReferenceKeys, adaptiveVariableReferences,
    bookletUnitReferences, bookletSourceFileById, testtakersBookletReferences
  } = collectXmlReferences(input);

  for (const entry of manifestExtraction.entries) {
    if (
      entry.fileName.endsWith("/") ||
      !entry.fileName.toLowerCase().endsWith(".json")
    ) {
      continue;
    }
    const sourceDocument = readZipEntryText(
      manifestExtraction.zipBuffer,
      entry
    );
    const rosterInspection = sourceDocument
      ? inspectTesttakersJsonRosterDocument(sourceDocument, entry.fileName)
      : looksLikeTesttakersJsonFileName(entry.fileName)
        ? {
            status: "invalid" as const,
            reason: "the ZIP entry could not be read"
          }
        : { status: "not_testtakers" as const };
    if (rosterInspection.status === "invalid") {
      diagnostics.push(
        createImportDiagnostic(
          "source_document_testtakers_json_invalid",
          `Testtakers JSON ZIP entry '${entry.fileName}' is structurally invalid: ${rosterInspection.reason}.`
        )
      );
      continue;
    }
    if (rosterInspection.status !== "valid") {
      continue;
    }
    testtakersBookletReferences.push(
      ...rosterInspection.document.bookletIds.map(bookletId => ({
        bookletId,
        sourceFileName: entry.fileName
      }))
    );
  }
  const reportedMissingBookletIds = new Set<string>();
  for (const reference of testtakersBookletReferences) {
    const bookletIdentityKey = reference.bookletId.toLowerCase();
    if (
      !bookletSourceFileById.has(bookletIdentityKey) &&
      !reportedMissingBookletIds.has(bookletIdentityKey)
    ) {
      reportedMissingBookletIds.add(bookletIdentityKey);
      diagnostics.push(
        createImportDiagnostic(
          "source_document_testtakers_booklet_missing",
          `Testtakers ZIP entry '${reference.sourceFileName}' references missing Booklet ID '${reference.bookletId}'.`
        )
      );
    }
  }
  for (const reference of bookletUnitReferences) {
    if (
      !workspaceDependencyReferenceKeys(reference.unitId).some(referenceKey =>
        availableUnitReferenceKeys.has(referenceKey)
      )
    ) {
      diagnostics.push(
        createImportDiagnostic(
          "source_document_booklet_unit_missing",
          `Booklet ZIP entry '${reference.bookletFileName}' (${reference.bookletId || "unknown"}) references missing Unit ID '${reference.unitId}'.`
        )
      );
    }
  }
  for (const reference of adaptiveVariableReferences) {
    const unitVariables = unitVariablesById.get(reference.unitId.toLowerCase());
    if (
      unitVariables &&
      !unitVariables.usesResponseVariables &&
      !unitVariables.variableIds.has(reference.variableId)
    ) {
      diagnostics.push(
        createImportDiagnostic(
          "source_document_adaptive_variable_missing",
          `Adaptive ${reference.sourceType} source '${reference.variableId}' in booklet ZIP entry '${reference.bookletFileName}' (` +
            `${reference.bookletId || "unknown"}) uses Unit runtime key '${reference.unitRuntimeKey}', but Unit '${reference.unitId}' ` +
            `in '${unitVariables.sourceFileName}' does not declare that variable.`
        )
      );
    }
  }
  return diagnostics;
}
