import type { Element as XmlElement } from "@xmldom/xmldom";
import type { XmlValidationWithMetadata } from "../validation-input.js";
import { createImportDiagnostic } from "../../import-diagnostic.js";
import { xmlChildElements, xmlChildrenNamed, xmlElementLocalName, xmlElementText } from "../elements.js";
import { validateUniqueTestcenterXmlValues } from "../unique-values.js";
import { isTestcenterXmlId } from "../values.js";
import type { ElementChecks, BookletFeatures } from "./checks.js";

function readSections(
  { root, metadata }: XmlValidationWithMetadata,
  { supportsBookletCustomTexts, supportsAdaptiveBookletStates, supportsWidgets }: BookletFeatures,
  { sourceFileName, diagnostics, validateElementOnlyContent }: ElementChecks
) {
  validateElementOnlyContent(root, "Booklet");
  if (metadata && !xmlElementText(xmlChildrenNamed(metadata, "Id")[0])) {
    diagnostics.push(
      createImportDiagnostic(
        "testcenter_xml_metadata_id_missing",
        `Original Testcenter booklet '${sourceFileName}' requires Metadata/Id.`
      )
    );
  }
  if (metadata && xmlChildrenNamed(metadata, "Label").length === 0) {
    diagnostics.push(
      createImportDiagnostic(
        "testcenter_xml_metadata_label_missing",
        `Original Testcenter booklet '${sourceFileName}' requires Metadata/Label.`
      )
    );
  }

  const allowedDirectChildNames = new Set([
    "Metadata",
    ...(supportsBookletCustomTexts ? ["CustomTexts"] : []),
    "BookletConfig",
    ...(supportsAdaptiveBookletStates ? ["States"] : []),
    ...(supportsWidgets ? ["Widgets"] : []),
    "Units"
  ]);
  for (const child of xmlChildElements(root)) {
    const childName = xmlElementLocalName(child);
    if (!allowedDirectChildNames.has(childName)) {
      diagnostics.push(
        createImportDiagnostic(
          "testcenter_xml_booklet_child_invalid",
          `Original Testcenter booklet '${sourceFileName}' contains unsupported direct child '${childName}'.`
        )
      );
    }
  }
  const metadataContainers = xmlChildrenNamed(root, "Metadata");
  const customTextContainers = xmlChildrenNamed(root, "CustomTexts");
  const bookletConfigContainers = xmlChildrenNamed(root, "BookletConfig");
  const unitsContainers = xmlChildrenNamed(root, "Units");
  if (
    metadataContainers.length > 1 ||
    customTextContainers.length > 1 ||
    bookletConfigContainers.length > 1 ||
    unitsContainers.length > 1
  ) {
    diagnostics.push(
      createImportDiagnostic(
        "testcenter_xml_booklet_child_cardinality_invalid",
        `Original Testcenter booklet '${sourceFileName}' contains repeated Metadata, CustomTexts, BookletConfig, or Units elements.`
      )
    );
  }
  return { metadataContainers, customTextContainers, bookletConfigContainers, unitsContainers };
}

function validateMetadata(
  metadataContainers: readonly XmlElement[],
  {
    sourceFileName,
    diagnostics,
    validateAttributes,
    validateSimpleContent,
    validateElementOnlyContent
  }: ElementChecks
): void {
  for (const metadataContainer of metadataContainers) {
    validateElementOnlyContent(metadataContainer, "Metadata");
    validateAttributes(metadataContainer, [], "Metadata");
    const metadataChildren = xmlChildElements(metadataContainer);
    const metadataChildRanks = new Map([
      ["Id", 0],
      ["Label", 1],
      ["Description", 2]
    ]);
    let previousMetadataChildRank = -1;
    for (const child of metadataChildren) {
      const childName = xmlElementLocalName(child);
      const rank = metadataChildRanks.get(childName);
      if (rank === undefined) {
        diagnostics.push(
          createImportDiagnostic(
            "testcenter_xml_booklet_metadata_child_invalid",
            `Original Testcenter booklet '${sourceFileName}' contains unsupported Metadata child '${childName}'.`
          )
        );
        continue;
      }
      validateAttributes(child, [], `Metadata/${childName}`);
      validateSimpleContent(child, `Metadata/${childName}`);
      if (rank < previousMetadataChildRank) {
        diagnostics.push(
          createImportDiagnostic(
            "testcenter_xml_booklet_metadata_sequence_invalid",
            `Original Testcenter booklet '${sourceFileName}' contains Metadata children outside schema order.`
          )
        );
        break;
      }
      previousMetadataChildRank = rank;
    }
    if (
      xmlChildrenNamed(metadataContainer, "Id").length !== 1 ||
      xmlChildrenNamed(metadataContainer, "Label").length !== 1 ||
      xmlChildrenNamed(metadataContainer, "Description").length > 1
    ) {
      diagnostics.push(
        createImportDiagnostic(
          "testcenter_xml_booklet_metadata_cardinality_invalid",
          `Original Testcenter booklet '${sourceFileName}' requires one Metadata/Id, one Metadata/Label, and at most one Metadata/Description.`
        )
      );
    }
  }
}

function validateCustomTexts(
  customTextContainers: readonly XmlElement[],
  {
    sourceFileName,
    diagnostics,
    validateAttributes,
    validateSimpleContent,
    validateElementOnlyContent
  }: ElementChecks
): void {
  for (const customTextContainer of customTextContainers) {
    validateElementOnlyContent(customTextContainer, "CustomTexts");
    validateAttributes(customTextContainer, [], "CustomTexts");
    const children = xmlChildElements(customTextContainer);
    if (
      children.length === 0 ||
      children.some(child => xmlElementLocalName(child) !== "CustomText")
    ) {
      diagnostics.push(
        createImportDiagnostic(
          "testcenter_xml_booklet_custom_text_structure_invalid",
          `Original Testcenter booklet '${sourceFileName}' requires CustomTexts to contain one or more CustomText elements only.`
        )
      );
    }
    for (const customText of children.filter(
      child => xmlElementLocalName(child) === "CustomText"
    )) {
      const key = customText.getAttribute("key")?.trim() ?? "";
      validateAttributes(customText, ["key"], "CustomText");
      validateSimpleContent(customText, "CustomText");
      if (!key || !isTestcenterXmlId(key)) {
        diagnostics.push(
          createImportDiagnostic(
            "testcenter_xml_booklet_custom_text_key_invalid",
            `Original Testcenter booklet '${sourceFileName}' contains CustomText key '${key || "missing"}', which is not a valid XML ID.`
          )
        );
      }
    }
  }
}

function validateConfig(
  bookletConfigContainers: readonly XmlElement[],
  {
    sourceFileName,
    diagnostics,
    validateAttributes,
    validateSimpleContent,
    validateElementOnlyContent
  }: ElementChecks
): void {
  for (const bookletConfigContainer of bookletConfigContainers) {
    validateElementOnlyContent(bookletConfigContainer, "BookletConfig");
    validateAttributes(bookletConfigContainer, [], "BookletConfig");
    for (const child of xmlChildElements(bookletConfigContainer)) {
      const childName = xmlElementLocalName(child);
      if (childName !== "Config") {
        diagnostics.push(
          createImportDiagnostic(
            "testcenter_xml_booklet_config_child_invalid",
            `Original Testcenter booklet '${sourceFileName}' contains unsupported BookletConfig child '${childName}'.`
          )
        );
        continue;
      }
      const key = child.getAttribute("key")?.trim() ?? "";
      validateAttributes(child, ["key"], "BookletConfig/Config");
      validateSimpleContent(child, "BookletConfig/Config");
      if (!key || !isTestcenterXmlId(key)) {
        diagnostics.push(
          createImportDiagnostic(
            "testcenter_xml_booklet_config_key_invalid",
            `Original Testcenter booklet '${sourceFileName}' contains Config key '${key || "missing"}', which is not a valid XML ID.`
          )
        );
      }
    }
  }
}

function validateSchemaIds(
  metadataId: string,
  { customTextContainers, bookletConfigContainers }: ReturnType<typeof readSections>,
  { sourceFileName, diagnostics }: ElementChecks
): void {
  diagnostics.push(
    ...validateUniqueTestcenterXmlValues(
      [
        ...(metadataId
          ? [{ value: metadataId, label: "Booklet schema ID" }]
          : []),
        ...customTextContainers.flatMap(container =>
          xmlChildrenNamed(container, "CustomText")
        ).map(element => ({
          value: element.getAttribute("key")?.trim() ?? "",
          label: "Booklet schema ID"
        })),
        ...bookletConfigContainers.flatMap(container =>
          xmlChildrenNamed(container, "Config")
        ).map(element => ({
          value: element.getAttribute("key")?.trim() ?? "",
          label: "Booklet schema ID"
        }))
      ],
      "testcenter_xml_booklet_schema_id_duplicate",
      sourceFileName
    )
  );
}

export function validateStructure(
  input: XmlValidationWithMetadata,
  features: BookletFeatures,
  checks: ElementChecks
): XmlElement | undefined {
  const sections = readSections(input, features, checks);
  validateMetadata(sections.metadataContainers, checks);
  validateCustomTexts(sections.customTextContainers, checks);
  validateConfig(sections.bookletConfigContainers, checks);
  validateSchemaIds(input.metadataId, sections, checks);
  return sections.unitsContainers[0];
}
