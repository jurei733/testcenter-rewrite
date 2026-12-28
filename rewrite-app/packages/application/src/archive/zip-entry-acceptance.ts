import type { ImportJobDiagnostic } from "@testcenter-rewrite-app/domain";
import type { Element as XmlElement } from "@xmldom/xmldom";
import { MAX_EXTRACTED_RESOURCE_BYTES, normalizeZipEntryPath } from "./archive-input.js";
import { createImportDiagnostic } from "../import-diagnostic.js";
import { collectTesttakersBookletReferences } from "../roster/testtakers-identity.js";
import {
  inspectTesttakersJsonRosterDocument,
  looksLikeTesttakersJsonFileName,
  readTesttakersJsonRosterDocument
} from "../roster/testtakers-json.js";
import { workspaceDependencyReferenceKeys } from "../source/workspace-references.js";
import { extractDeclaredTestcenterUnitCrossReferences } from "../source/unit-references.js";
import { collectXmlManifestResources } from "../xml/xml-manifest-resources.js";
import { validateTestcenterXmlSourceDocument } from "../xml/xml-source-validation.js";
import type { XmlValidationContext } from "../xml/xml-source-validation.js";
import {
  collectTestcenterBookletUnitReferences,
  parseTestcenterXmlRoot
} from "../xml/booklet-unit-references.js";
import { xmlChildrenNamed, xmlElementLocalName, xmlElementText } from "../xml/elements.js";
import { declaresTestcenterXmlSchemaProfile } from "../xml/testcenter-schema-profile.js";
import { validateXmlEncoding } from "../xml/xml-encoding.js";
import type { ZipEntry } from "./zip-directory.js";
import { readZipEntryBuffer, readZipEntryText } from "./zip-entry.js";
import type { ZipManifestExtractionResult } from "./zip-manifest.js";
import { findZipUnitPlayerEntry, findZipUnitReferencedEntry } from "./zip-unit-references.js";

type ZipEntryAcceptanceResult = {
  manifestExtraction: Extract<ZipManifestExtractionResult, { status: "found" }>;
  diagnostics: ImportJobDiagnostic[];
  acceptedEntryPaths: string[];
  rejectedEntryPaths: string[];
  hasAcceptedRetainableEntry: boolean;
  hasAcceptedTestcenterEntry: boolean;
};

export const zipEntryPathIdentity = (fileName: string): string =>
  normalizeZipEntryPath(fileName).toLowerCase();

export const quarantineInvalidZipEntryGraphs = (
  manifestExtraction: Extract<ZipManifestExtractionResult, { status: "found" }>,
  context: XmlValidationContext
): ZipEntryAcceptanceResult => {
  const rejectedEntryPaths = new Set<string>();
  const directlyRejectedXmlEntryPaths = new Set<string>();
  const diagnostics: ImportJobDiagnostic[] = [];
  const manifestPathIdentity = manifestExtraction.manifestFileName
    ? zipEntryPathIdentity(manifestExtraction.manifestFileName)
    : null;
  const rejectEntry = (
    entry: ZipEntry,
    entryDiagnostics: ImportJobDiagnostic[]
  ): void => {
    rejectedEntryPaths.add(zipEntryPathIdentity(entry.fileName));
    diagnostics.push(
      ...entryDiagnostics.map(diagnostic => ({
        ...diagnostic,
        severity: "warning" as const
      }))
    );
  };

  for (const entry of manifestExtraction.entries) {
    if (entry.fileName.endsWith("/")) {
      continue;
    }
    const entryPathIdentity = zipEntryPathIdentity(entry.fileName);
    if (entryPathIdentity === manifestPathIdentity) {
      // The named manifest defines the graph itself. Its integrity remains a
      // package-wide gate and is validated after member quarantine.
      continue;
    }
    if (entry.fileName.toLowerCase().endsWith(".xml")) {
      const sourceBytes = readZipEntryBuffer(
        manifestExtraction.zipBuffer,
        entry,
        MAX_EXTRACTED_RESOURCE_BYTES
      );
      const sourceDocument = sourceBytes
        ? readZipEntryText(manifestExtraction.zipBuffer, entry)
        : null;
      const encodingDiagnostics =
        sourceBytes && sourceDocument !== null
          ? validateXmlEncoding(
              sourceBytes,
              sourceDocument,
              entry.fileName
            )
          : [];
      const entryDiagnostics = !sourceBytes || sourceDocument === null
        ? [
            createImportDiagnostic(
              "source_document_zip_xml_unreadable",
              `Source package ZIP XML entry '${entry.fileName}' failed its compression, size, encoding, or checksum integrity check.`
            )
          ]
        : [
            ...encodingDiagnostics,
            ...(encodingDiagnostics.some(
              diagnostic => diagnostic.severity === "error"
            )
              ? []
              : validateTestcenterXmlSourceDocument(
                  sourceDocument,
                  entry.fileName,
                  context
                ))
          ];
      const entryErrors = entryDiagnostics.filter(
        diagnostic => diagnostic.severity === "error"
      );
      if (entryErrors.length > 0) {
        directlyRejectedXmlEntryPaths.add(entryPathIdentity);
        rejectEntry(entry, entryErrors);
      }
      continue;
    }
    if (!entry.fileName.toLowerCase().endsWith(".json")) {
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
      rejectEntry(entry, [
        createImportDiagnostic(
          "source_document_testtakers_json_invalid",
          `Testtakers JSON ZIP entry '${entry.fileName}' was rejected: ${rosterInspection.reason}.`
        )
      ]);
    }
  }

  const acceptedExtraction = (): Extract<
    ZipManifestExtractionResult,
    { status: "found" }
  > => ({
    ...manifestExtraction,
    entries: manifestExtraction.entries.filter(
      entry => !rejectedEntryPaths.has(zipEntryPathIdentity(entry.fileName))
    )
  });
  const acceptedXmlEntries = (): Array<{
    entry: ZipEntry;
    sourceDocument: string;
    root: XmlElement;
  }> =>
    acceptedExtraction().entries.flatMap(entry => {
      if (
        entry.fileName.endsWith("/") ||
        !entry.fileName.toLowerCase().endsWith(".xml")
      ) {
        return [];
      }
      const sourceDocument = readZipEntryText(
        manifestExtraction.zipBuffer,
        entry
      );
      const root = sourceDocument
        ? parseTestcenterXmlRoot(sourceDocument)
        : null;
      return sourceDocument && root ? [{ entry, sourceDocument, root }] : [];
    });

  // Unit dependencies are evaluated first. Once a Unit is quarantined, every
  // Booklet using it and every Testtakers roster using those Booklets is
  // removed by the following two passes.
  const quarantinedUnitIds = new Set<string>();
  for (const { entry, sourceDocument, root } of acceptedXmlEntries()) {
    if (xmlElementLocalName(root) !== "Unit") {
      continue;
    }
    const declaredReferences =
      extractDeclaredTestcenterUnitCrossReferences(sourceDocument);
    if (!declaredReferences) {
      continue;
    }
    const extraction = acceptedExtraction();
    const manifestResources = collectXmlManifestResources(
      extraction.manifestText
    );
    const missingDiagnostics: ImportJobDiagnostic[] = [];
    if (
      declaredReferences.playerKey &&
      !findZipUnitPlayerEntry(
        extraction,
        entry,
        declaredReferences.playerKey,
        manifestResources
      )
    ) {
      missingDiagnostics.push(
        createImportDiagnostic(
          "source_document_unit_player_missing",
          `Unit ZIP entry '${entry.fileName}' was rejected because player '${declaredReferences.playerKey}' is unavailable after validating the archive.`
        )
      );
    }
    for (const [reference, code, label] of [
      [
        declaredReferences.definitionReference,
        "source_document_unit_definition_missing",
        "definition"
      ],
      [
        declaredReferences.variablesReference,
        "source_document_unit_variables_missing",
        "variables resource"
      ]
    ] as const) {
      if (
        reference &&
        !findZipUnitReferencedEntry(
          extraction,
          entry,
          reference,
          manifestResources
        )
      ) {
        missingDiagnostics.push(
          createImportDiagnostic(
            code,
            `Unit ZIP entry '${entry.fileName}' was rejected because ${label} '${reference}' is unavailable after validating the archive.`
          )
        );
      }
    }
    for (const reference of declaredReferences.playerResourceReferences) {
      if (
        !findZipUnitReferencedEntry(
          extraction,
          entry,
          reference,
          manifestResources
        )
      ) {
        missingDiagnostics.push(
          createImportDiagnostic(
            "source_document_unit_player_resource_missing",
            `Unit ZIP entry '${entry.fileName}' was rejected because player resource '${reference}' is unavailable after validating the archive.`
          )
        );
      }
    }
    if (missingDiagnostics.length > 0) {
      const metadata = xmlChildrenNamed(root, "Metadata")[0];
      const unitId = xmlElementText(
        xmlChildrenNamed(metadata ?? root, "Id")[0]
      );
      if (unitId) {
        quarantinedUnitIds.add(unitId.toLowerCase());
      }
      rejectEntry(entry, missingDiagnostics);
    }
  }

  const availableUnitReferenceKeys = new Set<string>();
  for (const { entry, sourceDocument, root } of acceptedXmlEntries()) {
    if (xmlElementLocalName(root) !== "Unit") {
      continue;
    }
    const metadata = xmlChildrenNamed(root, "Metadata")[0];
    const unitId = xmlElementText(xmlChildrenNamed(metadata ?? root, "Id")[0]);
    if (unitId) {
      availableUnitReferenceKeys.add(unitId.toLowerCase());
    }
    for (const referenceKey of workspaceDependencyReferenceKeys(entry.fileName)) {
      availableUnitReferenceKeys.add(referenceKey);
    }
  }
  for (const { entry, sourceDocument, root } of acceptedXmlEntries()) {
    if (xmlElementLocalName(root) !== "Booklet") {
      continue;
    }
    const schemaDeclared = declaresTestcenterXmlSchemaProfile(root);
    if (
      !schemaDeclared &&
      directlyRejectedXmlEntryPaths.size === 0 &&
      quarantinedUnitIds.size === 0
    ) {
      // Schema-less legacy Booklets can deliberately contain route shells with
      // no separate Unit file. Only promote their unresolved references to a
      // quarantine dependency when another XML member was actually rejected,
      // matching the Original's mixed-archive cascade without invalidating
      // those established legacy shells.
      continue;
    }
    const unresolvedUnitReferences = collectTestcenterBookletUnitReferences(
      sourceDocument,
      entry.fileName
    ).filter(
      reference =>
        !workspaceDependencyReferenceKeys(reference.unitId).some(referenceKey =>
          availableUnitReferenceKeys.has(referenceKey)
        )
    );
    const missingUnitReferences =
      schemaDeclared || directlyRejectedXmlEntryPaths.size > 0
        ? unresolvedUnitReferences
        : unresolvedUnitReferences.filter(reference =>
            quarantinedUnitIds.has(reference.unitId.toLowerCase())
          );
    if (missingUnitReferences.length > 0) {
      rejectEntry(
        entry,
        missingUnitReferences.map(reference =>
          createImportDiagnostic(
            "source_document_booklet_unit_missing",
            `Booklet ZIP entry '${entry.fileName}' (${reference.bookletId || "unknown"}) was rejected because Unit ID '${reference.unitId}' is unavailable after validating the archive.`
          )
        )
      );
    }
  }

  const availableBookletIds = new Set<string>();
  for (const { root } of acceptedXmlEntries()) {
    if (xmlElementLocalName(root) !== "Booklet") {
      continue;
    }
    const metadata = xmlChildrenNamed(root, "Metadata")[0];
    const bookletId = xmlElementText(
      xmlChildrenNamed(metadata ?? root, "Id")[0]
    );
    if (bookletId) {
      availableBookletIds.add(bookletId.toLowerCase());
    }
  }
  const rejectRosterWithMissingBooklets = (
    entry: ZipEntry,
    bookletIds: string[]
  ): void => {
    const missingBookletIds = [
      ...new Map(
        bookletIds
          .filter(bookletId => !availableBookletIds.has(bookletId.toLowerCase()))
          .map(bookletId => [bookletId.toLowerCase(), bookletId])
      ).values()
    ];
    if (missingBookletIds.length > 0) {
      rejectEntry(
        entry,
        missingBookletIds.map(bookletId =>
          createImportDiagnostic(
            "source_document_testtakers_booklet_missing",
            `Testtakers ZIP entry '${entry.fileName}' was rejected because Booklet ID '${bookletId}' is unavailable after validating the archive.`
          )
        )
      );
    }
  };
  for (const { entry, root } of acceptedXmlEntries()) {
    if (xmlElementLocalName(root) === "Testtakers") {
      rejectRosterWithMissingBooklets(
        entry,
        collectTesttakersBookletReferences(root)
      );
    }
  }
  for (const entry of acceptedExtraction().entries) {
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
    const rosterDocument = sourceDocument
      ? readTesttakersJsonRosterDocument(sourceDocument)
      : null;
    if (rosterDocument) {
      rejectRosterWithMissingBooklets(entry, rosterDocument.bookletIds);
    }
  }

  const filteredExtraction = acceptedExtraction();
  const acceptedEntries = filteredExtraction.entries.filter(
    entry => !entry.fileName.endsWith("/")
  );
  const hasAcceptedTestcenterEntry = acceptedXmlEntries().some(({ root }) =>
    ["Booklet", "Unit", "Testtakers", "SysCheck"].includes(
      xmlElementLocalName(root)
    )
  );
  const acceptedXmlRecords = acceptedXmlEntries();
  const hasAcceptedRetainableEntry = acceptedEntries.some(entry => {
    if (zipEntryPathIdentity(entry.fileName) === manifestPathIdentity) {
      return false;
    }
    const xmlRecord = acceptedXmlRecords.find(
      record =>
        zipEntryPathIdentity(record.entry.fileName) ===
        zipEntryPathIdentity(entry.fileName)
    );
    if (xmlRecord) {
      const rootName = xmlElementLocalName(xmlRecord.root);
      if (["Unit", "Testtakers", "SysCheck"].includes(rootName)) {
        return true;
      }
      return rootName === "Booklet" &&
        collectTestcenterBookletUnitReferences(
          xmlRecord.sourceDocument,
          entry.fileName
        ).length > 0;
    }
    if (entry.fileName.toLowerCase().endsWith(".xml")) {
      return false;
    }
    if (entry.fileName.toLowerCase().endsWith(".json")) {
      const sourceDocument = readZipEntryText(
        manifestExtraction.zipBuffer,
        entry
      );
      return !sourceDocument ||
        inspectTesttakersJsonRosterDocument(sourceDocument, entry.fileName)
          .status === "not_testtakers";
    }
    return true;
  });
  return {
    manifestExtraction: filteredExtraction,
    diagnostics,
    acceptedEntryPaths: acceptedEntries.map(entry => entry.fileName),
    rejectedEntryPaths: manifestExtraction.entries
      .filter(entry => rejectedEntryPaths.has(zipEntryPathIdentity(entry.fileName)))
      .map(entry => entry.fileName),
    hasAcceptedRetainableEntry,
    hasAcceptedTestcenterEntry
  };
};
