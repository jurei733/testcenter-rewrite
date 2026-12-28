import type { ImportJobDiagnostic } from "@testcenter-rewrite-app/domain";
import { DOMParser } from "@xmldom/xmldom";
import type { Document as XmlDocument, Element as XmlElement } from "@xmldom/xmldom";
import { createImportDiagnostic } from "../import-diagnostic.js";
import { getTestcenterXmlSchemaLocation } from "../original-xml-schema.js";
import type {
  OriginalXmlRoot,
  OriginalXmlSchemaValidator,
  XmlSchemaProfile
} from "../original-xml-schema.js";
import { normalizeParticipantAccessBoundary } from "../participant-access-window.js";
import { validateBookletDocument } from "./booklet/document.js";
import {
  xmlChildElements,
  xmlChildrenNamed,
  xmlElementLocalName,
  xmlElementText
} from "./elements.js";
import {
  isUnsupportedFutureTestcenterSchemaVersion,
  latestSupportedOriginalTestcenterSchemaVersion,
  parseTestcenterSchemaVersion
} from "./schema-version.js";
import { validateSysCheckDocument } from "./system-check.js";
import {
  declaresTestcenterXmlSchemaProfile,
  isXmlReplacementCharacterWarning
} from "./testcenter-schema-profile.js";
import { validateTesttakersDocument } from "./testtakers/document.js";
import { validateUnitDocument } from "./unit.js";
import { isTestcenterXmlId } from "./values.js";

export type XmlValidationContext = {
  profile: XmlSchemaProfile;
  validateSchema?: OriginalXmlSchemaValidator;
  includeSyntaxDetails?: boolean;
};

const xmlUnsupportedTestcenterRootAttributeNames = (
  element: XmlElement
): string[] => {
  const unsupportedAttributeNames: string[] = [];
  for (let index = 0; index < element.attributes.length; index += 1) {
    const attribute = element.attributes.item(index);
    if (
      !attribute ||
      attribute.name === "xmlns" ||
      attribute.name.startsWith("xmlns:") ||
      (attribute.namespaceURI ===
        "http://www.w3.org/2001/XMLSchema-instance" &&
        attribute.localName === "noNamespaceSchemaLocation")
    ) {
      continue;
    }
    unsupportedAttributeNames.push(attribute.name);
  }
  return unsupportedAttributeNames;
};

const xmlFirstUnsupportedTestcenterElementNamespace = (
  root: XmlElement,
  canonicalRootName: string
): XmlElement | undefined => {
  const findUnsupportedElement = (
    element: XmlElement,
    insideUntypedUnitPayload: boolean
  ): XmlElement | undefined => {
    for (const child of xmlChildElements(element)) {
      if (child.namespaceURI && !insideUntypedUnitPayload) {
        return child;
      }
      const childName = xmlElementLocalName(child);
      const parentName = xmlElementLocalName(element);
      const childStartsUntypedUnitPayload =
        canonicalRootName === "Unit" &&
        !child.namespaceURI &&
        ((parentName === "Value" && ["label", "value"].includes(childName)) ||
          (parentName === "ValuePositionLabels" &&
            childName === "ValuePositionLabel"));
      const unsupportedDescendant = findUnsupportedElement(
        child,
        insideUntypedUnitPayload || childStartsUntypedUnitPayload
      );
      if (unsupportedDescendant) {
        return unsupportedDescendant;
      }
    }
    return undefined;
  };
  return findUnsupportedElement(root, false);
};

export const validateTestcenterXmlSourceDocument = (
  sourceDocument: string,
  sourceFileName: string,
  context: XmlValidationContext,
  allowPackageManifest = false
): ImportJobDiagnostic[] => {
  if (/<!DOCTYPE\b/i.test(sourceDocument)) {
    return [
      createImportDiagnostic(
        "source_document_xml_doctype_unsupported",
        `Source package '${sourceFileName}' contains a DOCTYPE declaration, which is not accepted for import.`
      )
    ];
  }

  let parserError: { message: string; level?: string; lineNumber?: number } | undefined;
  let document: XmlDocument | null = null;
  try {
    document = new DOMParser({
      onError(level, message, handler: { locator?: { lineNumber?: number } } | undefined) {
        if (!isXmlReplacementCharacterWarning(level, message)) {
          parserError ??= { level, message, lineNumber: handler?.locator?.lineNumber };
        }
      }
    }).parseFromString(sourceDocument, "application/xml");
  } catch (error) {
    parserError ??= { message: error instanceof Error ? error.message : String(error) };
  }

  if (parserError || !document?.documentElement) {
    let detail: string | undefined;
    let location = "";
    if (parserError && context.includeSyntaxDetails) {
      detail = parserError.message.replace(/\s+/g, " ").trim().slice(0, 240);
      const { lineNumber } = parserError;
      if (lineNumber !== undefined && Number.isSafeInteger(lineNumber) && lineNumber > 0) {
        location = ` near line ${lineNumber}`;
      }
    } else if (parserError && context.profile === "legacy-compatibility") {
      detail = parserError.level ? `${parserError.level}: ${parserError.message}` : parserError.message;
    }
    return [
      createImportDiagnostic(
        "source_document_xml_malformed",
        `Source package '${sourceFileName}' contained malformed XML${location}${detail ? `: ${detail}` : "."}`
      )
    ];
  }

  const root = document.documentElement;
  const rootName = xmlElementLocalName(root);
  const canonicalRootName = ["Booklet", "Unit", "Testtakers", "SysCheck"].find(
    candidate => candidate.toLowerCase() === rootName.toLowerCase()
  );
  if (!canonicalRootName) {
    // A selected, well-formed resource manifest has its own graph validation.
    // DOCTYPE and malformed XML have already been rejected above.
    if (allowPackageManifest && rootName === "manifest") return [];
    return context.profile === "original-19"
      ? [createImportDiagnostic("testcenter_xml_root_invalid",
          "Original Testcenter XML requires Booklet, Unit, Testtakers or SysCheck as its root element.")]
      : [];
  }

  const schemaLocation = getTestcenterXmlSchemaLocation(root);
  if (context.profile === "original-19") {
    const schemaProblem = context.validateSchema
      ? context.validateSchema(canonicalRootName as OriginalXmlRoot, schemaLocation, sourceDocument,
          { reportConstraints: context.includeSyntaxDetails === true })
      : { code: "testcenter_xml_schema_validator_unavailable",
          message: "The Original Testcenter XSD validator has not been provisioned." };
    if (schemaProblem) {
      return [createImportDiagnostic(schemaProblem.code, schemaProblem.message)];
    }
  }
  if (context.profile === "legacy-compatibility" && !declaresTestcenterXmlSchemaProfile(root)) {
    return [];
  }

  const diagnostics: ImportJobDiagnostic[] = [];
  if (!schemaLocation) {
    diagnostics.push(
      createImportDiagnostic(
        "testcenter_xml_schema_reference_missing",
        `Original Testcenter ${canonicalRootName} '${sourceFileName}' has no XSD reference; the locally pinned ${latestSupportedOriginalTestcenterSchemaVersion.major}.${latestSupportedOriginalTestcenterSchemaVersion.minor} compatibility profile is used instead.`,
        "warning"
      )
    );
  }
  if (rootName !== canonicalRootName) {
    diagnostics.push(
      createImportDiagnostic(
        "testcenter_xml_root_invalid",
        `Original Testcenter XML '${sourceFileName}' must use root element '${canonicalRootName}' with matching case.`
      )
    );
  }
  if (root.namespaceURI) {
    diagnostics.push(
      createImportDiagnostic(
        "testcenter_xml_root_namespace_invalid",
        `Original Testcenter XML '${sourceFileName}' must use root element '${canonicalRootName}' without a namespace, but found '${root.namespaceURI}'.`
      )
    );
  }
  const namespacedSchemaElement = root.namespaceURI
    ? undefined
    : xmlFirstUnsupportedTestcenterElementNamespace(root, canonicalRootName);
  if (namespacedSchemaElement) {
    diagnostics.push(
      createImportDiagnostic(
        "testcenter_xml_element_namespace_invalid",
        `Original Testcenter ${canonicalRootName} '${sourceFileName}' contains schema element '${namespacedSchemaElement.nodeName}' in unsupported namespace '${namespacedSchemaElement.namespaceURI}'.`
      )
    );
  }
  const w3idSchemaSlugPattern = {
    Booklet: "testcenter-booklet-xml",
    Unit: "(?:unit-xml|testcenter-unit-xml)",
    Testtakers: "testcenter-testtaker-xml",
    SysCheck: "testcenter-syscheck-xml"
  }[canonicalRootName];
  const isSupportedSchemaReference =
    new RegExp(
      `(?:^|/)definitions/v?o?_?${canonicalRootName}\\.xsd(?:[?#].*)?$`
    ).test(schemaLocation) ||
    new RegExp(
      `^https://w3id\\.org/iqb/spec/${w3idSchemaSlugPattern}/\\d+\\.\\d+(?:\\.\\d+)?(?:[?#].*)?$`,
      "i"
    ).test(schemaLocation);
  if (schemaLocation && !isSupportedSchemaReference) {
    diagnostics.push(
      createImportDiagnostic(
        "testcenter_xml_schema_reference_invalid",
        `Original Testcenter XML '${sourceFileName}' references schema '${schemaLocation}', which does not match '${canonicalRootName}'.`
      )
    );
  }
  const declaredSchemaVersion = parseTestcenterSchemaVersion(schemaLocation);
  if (
    declaredSchemaVersion &&
    isUnsupportedFutureTestcenterSchemaVersion(declaredSchemaVersion) &&
    !(schemaLocation.includes("w3id.org/iqb/spec/") && declaredSchemaVersion.major === 18 && ((canonicalRootName === "Booklet" && declaredSchemaVersion.minor <= 1) ||
      (canonicalRootName === "Testtakers" && declaredSchemaVersion.minor <= 3)))
  ) {
    diagnostics.push(
      createImportDiagnostic(
        "testcenter_xml_schema_version_unsupported",
        `Original Testcenter ${canonicalRootName} '${sourceFileName}' declares schema ${declaredSchemaVersion.major}.${declaredSchemaVersion.minor}, but this rewrite supports schemas only through ${latestSupportedOriginalTestcenterSchemaVersion.major}.${latestSupportedOriginalTestcenterSchemaVersion.minor}.`
      )
    );
  }

  for (const attributeName of xmlUnsupportedTestcenterRootAttributeNames(root)) {
    diagnostics.push(
      createImportDiagnostic(
        "testcenter_xml_root_attribute_invalid",
        `Original Testcenter ${canonicalRootName} '${sourceFileName}' contains unsupported root attribute '${attributeName}'.`
      )
    );
  }

  const metadata = xmlChildrenNamed(root, "Metadata")[0];
  const metadataId = metadata
    ? xmlElementText(xmlChildrenNamed(metadata, "Id")[0])
    : "";
  if (!metadata) {
    diagnostics.push(
      createImportDiagnostic(
        "testcenter_xml_metadata_missing",
        `Original Testcenter XML '${sourceFileName}' requires a direct Metadata element.`
      )
    );
  }
  if (metadata && canonicalRootName !== "Testtakers") {
    if (metadataId && !isTestcenterXmlId(metadataId)) {
      diagnostics.push(
        createImportDiagnostic(
          "testcenter_xml_metadata_id_invalid",
          `Original Testcenter ${canonicalRootName} '${sourceFileName}' contains Metadata/Id '${metadataId}', which is not a valid XML ID.`
        )
      );
    }
  }

  if (canonicalRootName === "Booklet") {
    validateBookletDocument({ root, sourceFileName, schemaLocation, metadata, metadataId, diagnostics });
  }

  if (canonicalRootName === "Unit") {
    validateUnitDocument({ root, sourceFileName, schemaLocation, metadata, metadataId, diagnostics });
  }

  if (canonicalRootName === "SysCheck") {
    validateSysCheckDocument({ root, sourceFileName, schemaLocation, metadata, metadataId, diagnostics });
  }

  if (canonicalRootName === "Testtakers") {
    validateTesttakersDocument(
      { root, sourceFileName, schemaLocation, diagnostics },
      normalizeParticipantAccessBoundary
    );
  }

  return diagnostics;
};
