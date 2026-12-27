import { isSupportedVeronaPlayerApiVersion } from "@testcenter-rewrite-app/contracts";
import type { ImportJobDiagnostic } from "@testcenter-rewrite-app/domain";
import {
  collectTestcenterAdaptiveVariableReferences,
  collectTestcenterVariableIds
} from "../source/adaptive-variables.js";
import type { TestcenterAdaptiveVariableReference } from "../source/adaptive-variables.js";
import {
  MAX_EXTRACTED_RESOURCE_BYTES,
  isSafeRelativeArchivePath,
  normalizeZipEntryPath
} from "./archive-input.js";
import { createImportDiagnostic } from "../import-diagnostic.js";
import {
  collectTesttakersBookletReferences,
  readTesttakersRosterStructure
} from "../roster/testtakers-identity.js";
import {
  inspectTesttakersJsonRosterDocument,
  looksLikeTesttakersJsonFileName
} from "../roster/testtakers-json.js";
import { normalizeVeronaMajorMinorVersion } from "../source/source-assembly.js";
import { decodeSourceTextBytes } from "../source/source-text.js";
import { readTestcenterXmlFileIdentity } from "../source/testcenter-identity.js";
import { workspaceDependencyReferenceKeys } from "../source/workspace-references.js";
import { parseSystemCheckSourceDocument } from "../source/system-check-document.js";
import {
  extractZipUnitCodingSchemeReference,
  findZipUnitCodingSchemeEntry,
  parseUnitCodingSchemeDocument
} from "../source/unit-coding-scheme.js";
import {
  extractDeclaredTestcenterUnitCrossReferences,
  extractZipUnitDefinition
} from "../source/unit-references.js";
import { parseVeronaPlayerReferenceForMetadata, validateVeronaPlayerMetadata } from "../verona/verona-player.js";
import { readVeronaPlayerResourceId } from "../source/workspace-file-projection.js";
import {
  collectXmlManifestResourceIdentifiers,
  collectXmlManifestResources
} from "../xml/xml-manifest-resources.js";
import { validateTestcenterXmlSourceDocument } from "../xml/xml-source-validation.js";
import type { XmlValidationContext } from "../xml/xml-source-validation.js";
import {
  collectSchemaDeclaredTestcenterBookletUnitReferences,
  parseTestcenterXmlRoot
} from "../xml/booklet-unit-references.js";
import type { TestcenterBookletUnitReference } from "../xml/booklet-unit-references.js";
import { xmlChildrenNamed, xmlElementLocalName, xmlElementText } from "../xml/elements.js";
import { usesOriginalTestcenterVariablesRef } from "../xml/testcenter-schema-profile.js";
import { validateXmlEncoding } from "../xml/xml-encoding.js";
import { zipEntryPathIdentity } from "./zip-entry-acceptance.js";
import { readZipEntryBuffer, readZipEntryText } from "./zip-entry.js";
import type { ZipManifestExtractionResult } from "./zip-manifest.js";
import { findZipEntryByPath, resolveZipResourcePathCandidates } from "./zip-unit-content.js";
import {
  findXmlManifestResource,
  findZipUnitPlayerEntry,
  findZipUnitReferencedEntry
} from "./zip-unit-references.js";

export const validateZipXmlEntries = (
  manifestExtraction: Extract<ZipManifestExtractionResult, { status: "found" }>,
  context: XmlValidationContext
): ImportJobDiagnostic[] => {
  const diagnostics: ImportJobDiagnostic[] = [];
  const validatedPlayerKeys = new Set<string>();
  const xmlIdentitySourceFileByKey = new Map<string, string>();
  const rosterGroupSourceByKey = new Map<
    string,
    { value: string; sourceFileName: string }
  >();
  const rosterLoginSourceByKey = new Map<
    string,
    { value: string; sourceFileName: string }
  >();
  const zipEntrySourceFileByPath = new Map<string, string>();
  for (const entry of manifestExtraction.entries) {
    if (!isSafeRelativeArchivePath(entry.fileName, entry.fileName.endsWith("/"))) {
      diagnostics.push(
        createImportDiagnostic(
          "source_document_zip_entry_path_invalid",
          `Source package ZIP entry '${entry.fileName}' is not a safe relative archive path.`
        )
      );
      continue;
    }
    if (entry.fileName.endsWith("/")) {
      continue;
    }
    const normalizedPath = normalizeZipEntryPath(entry.fileName);
    const identityKey = normalizedPath.toLowerCase();
    const existingSourceFile = zipEntrySourceFileByPath.get(identityKey);
    if (existingSourceFile) {
      diagnostics.push(
        createImportDiagnostic(
          "source_document_zip_entry_name_duplicate",
          `Source package ZIP entries '${existingSourceFile}' and '${entry.fileName}' use the same case-insensitive archive path.`
        )
      );
    } else {
      zipEntrySourceFileByPath.set(identityKey, entry.fileName);
    }
  }
  const manifestResources = collectXmlManifestResources(
    manifestExtraction.manifestText
  );
  const manifestResourceIdentifierByKey = new Map<string, string>();
  for (const resourceIdentifier of collectXmlManifestResourceIdentifiers(
    manifestExtraction.manifestText
  )) {
    const identityKey = resourceIdentifier.toLowerCase();
    const existingIdentifier = manifestResourceIdentifierByKey.get(identityKey);
    if (existingIdentifier) {
      diagnostics.push(
        createImportDiagnostic(
          "source_document_manifest_resource_id_duplicate",
          `Source package manifest '${manifestExtraction.manifestFileName}' declares duplicate case-insensitive resource identifiers '${existingIdentifier}' and '${resourceIdentifier}'.`
        )
      );
    } else {
      manifestResourceIdentifierByKey.set(identityKey, resourceIdentifier);
    }
  }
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
        usesResponseVariables: usesOriginalTestcenterVariablesRef(root, context.profile)
      });
    }
  }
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
  for (const entry of manifestExtraction.entries) {
    if (
      entry.fileName.endsWith("/") ||
      !entry.fileName.toLowerCase().endsWith(".xml")
    ) {
      continue;
    }

    const sourceBytes = readZipEntryBuffer(
      manifestExtraction.zipBuffer,
      entry,
      MAX_EXTRACTED_RESOURCE_BYTES
    );
    const sourceDocument = sourceBytes
      ? decodeSourceTextBytes(sourceBytes)
      : null;
    if (!sourceBytes || sourceDocument === null) {
      diagnostics.push(
        createImportDiagnostic(
          "source_document_zip_xml_unreadable",
          `Source package ZIP XML entry '${entry.fileName}' failed its compression, size, or checksum integrity check.`
        )
      );
      continue;
    }
    const encodingDiagnostics = validateXmlEncoding(
      sourceBytes,
      sourceDocument,
      entry.fileName
    );
    diagnostics.push(...encodingDiagnostics);
    if (
      encodingDiagnostics.some(diagnostic => diagnostic.severity === "error")
    ) {
      continue;
    }
    diagnostics.push(
      ...validateTestcenterXmlSourceDocument(sourceDocument, entry.fileName, context,
        zipEntryPathIdentity(entry.fileName) === zipEntryPathIdentity(manifestExtraction.manifestFileName))
    );
    const xmlFileIdentity = readTestcenterXmlFileIdentity(sourceDocument);
    let hasDuplicateXmlIdentity = false;
    if (xmlFileIdentity) {
      const identityKey =
        `${xmlFileIdentity.fileType}:${xmlFileIdentity.id}`.toUpperCase();
      const existingIdentitySourceFile =
        xmlIdentitySourceFileByKey.get(identityKey);
      if (existingIdentitySourceFile) {
        hasDuplicateXmlIdentity = true;
        const identityDescription =
          xmlFileIdentity.source === "roster"
            ? "the same case-insensitive group and login assignments"
            : `duplicate ${xmlFileIdentity.fileType} id '${xmlFileIdentity.id}'`;
        diagnostics.push(
          createImportDiagnostic(
            `testcenter_xml_${xmlFileIdentity.fileType.toLowerCase()}_id_duplicate`,
            `Original Testcenter ZIP entries '${existingIdentitySourceFile}' and '${entry.fileName}' contain ${identityDescription}.`
          )
        );
      } else {
        xmlIdentitySourceFileByKey.set(identityKey, entry.fileName);
      }
    }
    if (
      xmlFileIdentity?.fileType === "Testtakers" &&
      !hasDuplicateXmlIdentity
    ) {
      const rosterStructure = readTesttakersRosterStructure(sourceDocument);
      const registerRosterValues = (
        values: string[],
        valueLabel: "group id" | "login name",
        diagnosticCode:
          | "testcenter_xml_group_id_cross_file_duplicate"
          | "testcenter_xml_login_name_cross_file_duplicate",
        sourceByKey: Map<
          string,
          { value: string; sourceFileName: string }
        >
      ): void => {
        const valuesInCurrentFile = new Set<string>();
        for (const value of values) {
          const identityKey = value.toLowerCase();
          if (!identityKey || valuesInCurrentFile.has(identityKey)) {
            continue;
          }
          valuesInCurrentFile.add(identityKey);
          const existingSource = sourceByKey.get(identityKey);
          if (existingSource) {
            diagnostics.push(
              createImportDiagnostic(
                diagnosticCode,
                `Original Testcenter ZIP entries '${existingSource.sourceFileName}' and '${entry.fileName}' reuse Testtakers ${valueLabel} '${value}' (first declared as '${existingSource.value}'), which must be unique case-insensitively across files.`
              )
            );
          } else {
            sourceByKey.set(identityKey, {
              value,
              sourceFileName: entry.fileName
            });
          }
        }
      };
      if (rosterStructure) {
        registerRosterValues(
          rosterStructure.groups.map(group => group.groupId),
          "group id",
          "testcenter_xml_group_id_cross_file_duplicate",
          rosterGroupSourceByKey
        );
        registerRosterValues(
          rosterStructure.groups.flatMap(group => group.loginNames),
          "login name",
          "testcenter_xml_login_name_cross_file_duplicate",
          rosterLoginSourceByKey
        );
      }
    }
    for (const systemCheck of parseSystemCheckSourceDocument(sourceDocument)) {
      if (!systemCheck.unitKey) {
        continue;
      }
      const unitResource = findXmlManifestResource(
        manifestResources,
        systemCheck.unitKey
      );
      const unitEntry = unitResource
        ? findZipEntryByPath(
            manifestExtraction.entries,
            resolveZipResourcePathCandidates(
              manifestExtraction.manifestFileName,
              unitResource.key
            )
          )
        : null;
      if (!unitEntry) {
        diagnostics.push(
          createImportDiagnostic(
            "source_document_system_check_unit_missing",
            `System-check ZIP entry '${entry.fileName}' references missing unit '${systemCheck.unitKey}'.`
          )
        );
      }
    }
    const unitDefinition = extractZipUnitDefinition(sourceDocument);
    const declaredUnitReferences =
      extractDeclaredTestcenterUnitCrossReferences(sourceDocument);
    const playerEntry = unitDefinition.playerKey
      ? findZipUnitPlayerEntry(
          manifestExtraction,
          entry,
          unitDefinition.playerKey,
          manifestResources
        )
      : null;
    if (declaredUnitReferences?.playerKey && !playerEntry) {
      diagnostics.push(
        createImportDiagnostic(
          "source_document_unit_player_missing",
          `Unit ZIP entry '${entry.fileName}' references missing player '${declaredUnitReferences.playerKey}'.`
        )
      );
    }
    if (declaredUnitReferences?.definitionReference) {
      const definitionEntry = findZipUnitReferencedEntry(
        manifestExtraction,
        entry,
        declaredUnitReferences.definitionReference,
        manifestResources
      );
      if (!definitionEntry) {
        diagnostics.push(
          createImportDiagnostic(
            "source_document_unit_definition_missing",
            `Unit ZIP entry '${entry.fileName}' references missing definition '${declaredUnitReferences.definitionReference}'.`
          )
        );
      } else if (
        readZipEntryText(manifestExtraction.zipBuffer, definitionEntry) === null
      ) {
        diagnostics.push(
          createImportDiagnostic(
            "source_document_unit_definition_unreadable",
            `Unit definition ZIP entry '${definitionEntry.fileName}' could not be read.`
          )
        );
      }
    }
    if (declaredUnitReferences?.variablesReference) {
      const variablesEntry = findZipUnitReferencedEntry(
        manifestExtraction,
        entry,
        declaredUnitReferences.variablesReference,
        manifestResources
      );
      if (!variablesEntry) {
        diagnostics.push(
          createImportDiagnostic(
            "source_document_unit_variables_missing",
            `Unit ZIP entry '${entry.fileName}' references missing variables resource '${declaredUnitReferences.variablesReference}'.`
          )
        );
      } else if (
        readZipEntryText(manifestExtraction.zipBuffer, variablesEntry) === null
      ) {
        diagnostics.push(
          createImportDiagnostic(
            "source_document_unit_variables_unreadable",
            `Unit variables ZIP entry '${variablesEntry.fileName}' could not be read.`
          )
        );
      }
    }
    for (const resourceReference of
      declaredUnitReferences?.playerResourceReferences ?? []) {
      if (
        !findZipUnitReferencedEntry(
          manifestExtraction,
          entry,
          resourceReference,
          manifestResources
        )
      ) {
        diagnostics.push(
          createImportDiagnostic(
            "source_document_unit_player_resource_missing",
            `Unit ZIP entry '${entry.fileName}' references missing player resource '${resourceReference}'.`
          )
        );
      }
    }
    if (
      unitDefinition.playerKey &&
      !validatedPlayerKeys.has(unitDefinition.playerKey.toLowerCase())
    ) {
      validatedPlayerKeys.add(unitDefinition.playerKey.toLowerCase());
      if (playerEntry) {
        const playerHtml = readZipEntryText(
          manifestExtraction.zipBuffer,
          playerEntry
        );
        if (playerHtml === null) {
          diagnostics.push(
            createImportDiagnostic(
              "source_document_player_unreadable",
              `Verona player ZIP entry '${playerEntry.fileName}' could not be read.`
            )
          );
        } else {
          const metadata = validateVeronaPlayerMetadata(playerHtml);
          if (metadata.status === "invalid") {
            diagnostics.push(
              createImportDiagnostic(
                "source_document_player_metadata_invalid",
                `Verona player ZIP entry '${playerEntry.fileName}' ${metadata.reason}.`
              )
            );
          } else if (metadata.status === "unsupported") {
            diagnostics.push(
              createImportDiagnostic(
                "source_document_player_metadata_version_unsupported",
                `Verona player ZIP entry '${playerEntry.fileName}' ${metadata.reason}.`
              )
            );
          } else if (metadata.status === "missing") {
            diagnostics.push(
              createImportDiagnostic(
                "source_document_player_metadata_missing",
                `Verona player ZIP entry '${playerEntry.fileName}' has no application/ld+json metadata; unit reference '${unitDefinition.playerKey}' may identify a module version but cannot prove Verona API compatibility, so the runtime ready handshake remains authoritative.`,
                "warning"
              )
            );
          } else if (
            metadata.status === "valid" &&
            !isSupportedVeronaPlayerApiVersion(metadata.specVersion)
          ) {
            diagnostics.push(
              createImportDiagnostic(
                "source_document_player_api_version_unsupported",
                `Verona player ZIP entry '${playerEntry.fileName}' declares unsupported API version '${metadata.specVersion}'.`
              )
            );
          } else if (metadata.status === "valid") {
            if (metadata.compatibilityWarnings?.length) {
              diagnostics.push(
                createImportDiagnostic(
                  "source_document_player_metadata_compatibility",
                  `Verona player ZIP entry '${playerEntry.fileName}' uses supported metadata compatibility extensions: ${metadata.compatibilityWarnings.join("; ")}.`,
                  "warning"
                )
              );
            }
            const playerReference = parseVeronaPlayerReferenceForMetadata(
              unitDefinition.playerKey,
              metadata.id
            );
            const referencedModuleVersion = playerReference.moduleVersion
              ? normalizeVeronaMajorMinorVersion(playerReference.moduleVersion)
              : null;
            const declaredModuleVersion = normalizeVeronaMajorMinorVersion(
              metadata.version
            );
            if (
              referencedModuleVersion &&
              declaredModuleVersion &&
              referencedModuleVersion !== declaredModuleVersion
            ) {
              diagnostics.push(
                createImportDiagnostic(
                  "source_document_player_version_mismatch",
                  `Unit ZIP entry '${entry.fileName}' references player module version '${playerReference.moduleVersion}', but '${playerEntry.fileName}' declares module version '${metadata.version}'.`
                )
              );
            } else if (
              metadata.id &&
              playerReference.id &&
              playerReference.id.toLowerCase() !== metadata.id.toLowerCase()
            ) {
              diagnostics.push(
                createImportDiagnostic(
                  "source_document_player_identity_mismatch",
                  `Unit ZIP entry '${entry.fileName}' references player '${unitDefinition.playerKey}', but '${playerEntry.fileName}' declares id '${metadata.id}'.`
                )
              );
            }
          }
        }
      }
    }
    const codingSchemeReference =
      extractZipUnitCodingSchemeReference(sourceDocument);
    if (!codingSchemeReference) {
      continue;
    }
    if (!codingSchemeReference.reference) {
      // Original Unit 17.6 permits a schemer-only CodingSchemeRef. It selects
      // the external/default schemer without declaring a packaged scheme.
      continue;
    }
    const codingSchemeEntry = findZipUnitCodingSchemeEntry(
      manifestExtraction,
      entry,
      codingSchemeReference.reference,
      manifestResources
    );
    if (!codingSchemeEntry) {
      diagnostics.push(
        createImportDiagnostic(
          "source_document_coding_scheme_missing",
          `Unit ZIP entry '${entry.fileName}' references missing coding scheme '${codingSchemeReference.reference}'.`
        )
      );
      continue;
    }
    const codingSchemeDocument = readZipEntryText(
      manifestExtraction.zipBuffer,
      codingSchemeEntry
    );
    if (codingSchemeDocument === null) {
      diagnostics.push(
        createImportDiagnostic(
          "source_document_coding_scheme_unreadable",
          `Coding scheme ZIP entry '${codingSchemeEntry.fileName}' could not be read.`
        )
      );
      continue;
    }
    const parsedCodingScheme = parseUnitCodingSchemeDocument(
      codingSchemeDocument
    );
    if (parsedCodingScheme.status !== "valid") {
      diagnostics.push(
        createImportDiagnostic(
          parsedCodingScheme.status === "unsupported"
            ? "source_document_coding_scheme_version_unsupported"
            : "source_document_coding_scheme_invalid",
          parsedCodingScheme.status === "unsupported"
            ? `Coding scheme ZIP entry '${codingSchemeEntry.fileName}' uses a newer unsupported major version.`
            : `Coding scheme ZIP entry '${codingSchemeEntry.fileName}' is not a valid IQB coding scheme.`
        )
      );
    }
  }
  const playerSourceFileByResourceId = new Map<string, string>();
  for (const entry of manifestExtraction.entries) {
    if (
      entry.fileName.endsWith("/") ||
      !/\.html?$/i.test(entry.fileName)
    ) {
      continue;
    }
    const playerHtml = readZipEntryText(
      manifestExtraction.zipBuffer,
      entry
    );
    if (playerHtml === null) {
      continue;
    }
    const playerResourceId = readVeronaPlayerResourceId(
      playerHtml,
      entry.fileName
    );
    if (!playerResourceId) {
      continue;
    }
    const identityKey = playerResourceId.toUpperCase();
    const existingSourceFile = playerSourceFileByResourceId.get(identityKey);
    if (existingSourceFile) {
      diagnostics.push(
        createImportDiagnostic(
          "testcenter_resource_id_duplicate",
          `Original Testcenter ZIP entries '${existingSourceFile}' and '${entry.fileName}' contain duplicate Verona player resource id '${playerResourceId}'.`
        )
      );
    } else {
      playerSourceFileByResourceId.set(identityKey, entry.fileName);
    }
  }
  return diagnostics;
};
