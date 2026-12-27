import type {
  ContentReleaseRuntimeSnapshot,
  ImportJobDiagnostic,
  SourcePackage
} from "@testcenter-rewrite-app/domain";
import { hasStructuredContent } from "./content-normalization.js";
import { normalizeContentStructure } from "./content-structure.js";
import { createImportDiagnostic } from "../import-diagnostic.js";
import { normalizeParsedJsonContentStructure } from "./json-content.js";
import { extractNestedResourcePackages } from "../archive/nested-resources.js";
import { inspectTesttakersJsonRosterDocument } from "../roster/testtakers-json.js";
import { decodePersistedSourceDocument } from "./source-document.js";
import { readPersistedSourceText } from "./source-text.js";
import { normalizeParsedXmlContentStructure } from "../xml/xml-content.js";
import { validateTestcenterXmlSourceDocument } from "../xml/xml-source-validation.js";
import type { XmlValidationContext } from "../xml/xml-source-validation.js";
import { validateXmlEncoding } from "../xml/xml-encoding.js";
import { normalizeParsedZipXmlContentStructure } from "../archive/zip-content.js";
import { quarantineInvalidZipEntryGraphs } from "../archive/zip-entry-acceptance.js";
import { extractXmlManifestFromZipSourceDocument } from "../archive/zip-manifest.js";
import { validateZipXmlEntries } from "../archive/zip-xml-validation.js";

const deriveRuntimeSnapshotFromSourceDocument = (
  sourcePackage: SourcePackage,
  context: XmlValidationContext
): {
  runtimeSnapshot: ContentReleaseRuntimeSnapshot | null;
  diagnostics: ImportJobDiagnostic[];
  acceptedZipEntryPaths?: string[];
} => {
  if (!sourcePackage.sourceDocument) {
    return {
      runtimeSnapshot: null,
      diagnostics: []
    };
  }

  const normalizedMediaType = sourcePackage.mediaType.toLowerCase();
  const normalizedFileName = sourcePackage.fileName.toLowerCase();
  const looksLikeZipPackage =
    normalizedMediaType.includes("zip") || normalizedFileName.endsWith(".zip");
  const decodedPersistedDocument = looksLikeZipPackage
    ? null
    : decodePersistedSourceDocument(sourcePackage);
  const hasEncodedSourceBytes = /^data:/i.test(sourcePackage.sourceDocument);
  const decodedSourceDocument = looksLikeZipPackage
    ? sourcePackage.sourceDocument
    : readPersistedSourceText(sourcePackage, decodedPersistedDocument) ??
      sourcePackage.sourceDocument;
  const sourceDocumentText = decodedSourceDocument.trimStart();
  const looksLikeJsonDocument =
    sourceDocumentText.startsWith("{") || sourceDocumentText.startsWith("[");
  const looksLikeXmlDocument = sourceDocumentText.startsWith("<");

  if (
    normalizedMediaType.includes("json") ||
    normalizedFileName.endsWith(".json") ||
    looksLikeJsonDocument
  ) {
    const rosterInspection = inspectTesttakersJsonRosterDocument(
      decodedSourceDocument,
      sourcePackage.fileName
    );
    if (rosterInspection.status === "invalid") {
      return {
        runtimeSnapshot: null,
        diagnostics: [
          createImportDiagnostic(
            "source_document_testtakers_json_invalid",
            `Testtakers JSON source package '${sourcePackage.fileName}' is structurally invalid: ${rosterInspection.reason}.`
          )
        ]
      };
    }
    try {
      const parsedJson = JSON.parse(decodedSourceDocument);
      return {
        runtimeSnapshot: normalizeParsedJsonContentStructure(parsedJson),
        diagnostics: []
      };
    } catch {
      return {
        runtimeSnapshot: null,
        diagnostics: [
          createImportDiagnostic(
            "source_document_json_invalid",
            `Source package '${sourcePackage.fileName}' contained invalid JSON in sourceDocument.`
          )
        ]
      };
    }
  }

  if (
    normalizedMediaType.includes("xml") ||
    normalizedFileName.endsWith(".xml") ||
    normalizedFileName.endsWith(".imsmanifest") ||
    normalizedFileName.endsWith(".manifest") ||
    looksLikeXmlDocument
  ) {
    const encodingDiagnostics =
      decodedPersistedDocument && hasEncodedSourceBytes
        ? validateXmlEncoding(
            decodedPersistedDocument.bytes,
            decodedSourceDocument,
            sourcePackage.fileName,
            decodedPersistedDocument.mediaType
          )
        : [];
    const diagnostics = [
      ...encodingDiagnostics,
      ...(encodingDiagnostics.some(
        diagnostic => diagnostic.severity === "error"
      )
        ? []
        : validateTestcenterXmlSourceDocument(
            decodedSourceDocument,
            sourcePackage.fileName,
            context
          ))
    ];
    if (diagnostics.some(diagnostic => diagnostic.severity === "error")) {
      return { runtimeSnapshot: null, diagnostics };
    }
    return {
      runtimeSnapshot: normalizeParsedXmlContentStructure(decodedSourceDocument, context.profile),
      diagnostics
    };
  }

  if (looksLikeZipPackage) {
    const manifestExtraction = extractXmlManifestFromZipSourceDocument(
      sourcePackage.sourceDocument
    );
    if (manifestExtraction.status === "found") {
      const fullZipDiagnostics = validateZipXmlEntries(manifestExtraction, context);
      const hasPackageWideDiagnostic = fullZipDiagnostics.some(diagnostic =>
        [
          "source_document_zip_entry_path_invalid",
          "source_document_zip_entry_name_duplicate",
          "source_document_manifest_resource_id_duplicate",
          "testcenter_xml_group_id_cross_file_duplicate",
          "testcenter_xml_login_name_cross_file_duplicate",
          "testcenter_resource_id_duplicate"
        ].includes(diagnostic.code) ||
        /^testcenter_xml_(?:booklet|unit|syscheck|testtakers)_id_duplicate$/.test(
          diagnostic.code
        )
      );
      const entryAcceptance = quarantineInvalidZipEntryGraphs(
        manifestExtraction, context
      );
      const canRetainAcceptedMembers =
        !hasPackageWideDiagnostic &&
        entryAcceptance.rejectedEntryPaths.length > 0 &&
        entryAcceptance.hasAcceptedRetainableEntry;
      const acceptedManifestExtraction = canRetainAcceptedMembers
        ? entryAcceptance.manifestExtraction
        : manifestExtraction;
      const resourceExtraction = extractNestedResourcePackages(
        acceptedManifestExtraction
      );
      const diagnostics = [
        ...(canRetainAcceptedMembers ? entryAcceptance.diagnostics : []),
        ...(canRetainAcceptedMembers
          ? validateZipXmlEntries(acceptedManifestExtraction, context)
          : fullZipDiagnostics),
        ...resourceExtraction.diagnostics
      ];
      if (diagnostics.some(diagnostic => diagnostic.severity === "error")) {
        return { runtimeSnapshot: null, diagnostics };
      }
      const runtimeSnapshot = normalizeParsedZipXmlContentStructure(
        acceptedManifestExtraction,
        context.profile
      );
      const retainsStandaloneTestcenterEntries =
        entryAcceptance.rejectedEntryPaths.length === 0 &&
        entryAcceptance.hasAcceptedRetainableEntry &&
        entryAcceptance.hasAcceptedTestcenterEntry;
      const acceptedRuntimeSnapshot =
        runtimeSnapshot ??
        (canRetainAcceptedMembers || retainsStandaloneTestcenterEntries
          ? { bookletEntries: [] }
          : null);
      return {
        runtimeSnapshot:
          acceptedRuntimeSnapshot && resourceExtraction.resourceEntries.length > 0
            ? {
                ...acceptedRuntimeSnapshot,
                resourceEntries: resourceExtraction.resourceEntries
              }
            : acceptedRuntimeSnapshot,
        diagnostics,
        ...(canRetainAcceptedMembers || retainsStandaloneTestcenterEntries
          ? {
              acceptedZipEntryPaths:
                entryAcceptance.acceptedEntryPaths
            }
          : {})
      };
    }

    return {
      runtimeSnapshot: null,
      diagnostics: [
        manifestExtraction.status === "invalid_zip"
          ? createImportDiagnostic(
              "source_document_zip_invalid",
              `Source package '${sourcePackage.fileName}' did not contain a readable ZIP sourceDocument.`
            )
          : manifestExtraction.status === "manifest_unreadable"
            ? createImportDiagnostic(
                "source_document_zip_manifest_unreadable",
                `Source package '${sourcePackage.fileName}' contained an XML manifest candidate that could not be read from its ZIP sourceDocument.`
              )
          : createImportDiagnostic(
              "source_document_zip_manifest_missing",
              `Source package '${sourcePackage.fileName}' did not contain a readable XML manifest in its ZIP sourceDocument.`
            )
      ]
    };
  }

  return {
    runtimeSnapshot: null,
    diagnostics: [
      createImportDiagnostic(
        "source_document_media_type_unsupported",
        `Source package '${sourcePackage.fileName}' provided sourceDocument for unsupported mediaType '${sourcePackage.mediaType}'.`
      )
    ]
  };
};

export const buildRuntimeSnapshot = (
  sourcePackage: SourcePackage,
  context: XmlValidationContext
): {
  runtimeSnapshot: ContentReleaseRuntimeSnapshot | null;
  diagnostics: ImportJobDiagnostic[];
  acceptedZipEntryPaths?: string[];
} => {
  // A caller-authored projection cannot bypass validation of the uploaded
  // source. In strict mode the validated document is authoritative.
  if (context.profile === "original-19" && sourcePackage.sourceDocument) {
    const derived = deriveRuntimeSnapshotFromSourceDocument(sourcePackage, context);
    return derived.runtimeSnapshot || derived.diagnostics.some(item => item.severity === "error")
      ? derived
      : { ...derived, diagnostics: [...derived.diagnostics,
          createImportDiagnostic("source_document_runtime_structure_invalid",
            "The validated source document does not contain a supported runtime structure.")] };
  }
  if (hasStructuredContent(sourcePackage.contentStructure)) {
    const preservesAuthoredEmptyXmlLabels =
      typeof sourcePackage.sourceDocument === "string" &&
      !sourcePackage.mediaType.toLowerCase().includes("json");
    const normalized = normalizeContentStructure(
      sourcePackage.contentStructure,
      preservesAuthoredEmptyXmlLabels
    );
    if (normalized) {
      return {
        runtimeSnapshot: normalized,
        diagnostics: []
      };
    }

    return {
      runtimeSnapshot: null,
      diagnostics: [
        createImportDiagnostic(
          "source_package_content_structure_invalid",
          `Source package '${sourcePackage.fileName}' provided contentStructure, but it did not contain at least one valid booklet with units.`
        )
      ]
    };
  }

  if (sourcePackage.sourceDocument) {
    const derivedFromSourceDocument = deriveRuntimeSnapshotFromSourceDocument(
      sourcePackage, context
    );
    if (derivedFromSourceDocument.runtimeSnapshot) {
      return {
        runtimeSnapshot: derivedFromSourceDocument.runtimeSnapshot,
        diagnostics: derivedFromSourceDocument.diagnostics,
        ...(derivedFromSourceDocument.acceptedZipEntryPaths
          ? {
              acceptedZipEntryPaths:
                derivedFromSourceDocument.acceptedZipEntryPaths
            }
          : {})
      };
    }

    return {
      runtimeSnapshot: null,
      diagnostics:
        derivedFromSourceDocument.diagnostics.length > 0
          ? derivedFromSourceDocument.diagnostics
          : [
              createImportDiagnostic(
                "source_document_runtime_structure_invalid",
                `Source package '${sourcePackage.fileName}' contained a sourceDocument, but no valid booklet/unit runtime structure could be derived from it.`
              )
            ]
    };
  }

  const baseLabel = sourcePackage.fileName.replace(/\.[^.]+$/, "");

  return {
    runtimeSnapshot: {
      bookletEntries: [
        {
          bookletKey: `booklet:${baseLabel}`,
          displayLabel: `${baseLabel} Booklet`,
          unitEntries: [
            {
              unitKey: "unit-1",
              displayLabel: "Introduction Unit",
              content: "Read the introduction and confirm that you are ready to begin."
            },
            {
              unitKey: "unit-2",
              displayLabel: "Practice Unit",
              content: "Use this practice unit to check that responses can be saved."
            },
            {
              unitKey: "unit-3",
              displayLabel: "Assessment Unit",
              content: "Enter the response for the assessment unit."
            },
            {
              unitKey: "unit-4",
              displayLabel: "Wrap-Up Unit",
              content: "Review your work and complete the test when you are finished."
            }
          ]
        }
      ]
    },
    diagnostics: []
  };
};
