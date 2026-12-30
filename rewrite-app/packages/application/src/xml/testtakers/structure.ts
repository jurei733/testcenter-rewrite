import type { Element as XmlElement } from "@xmldom/xmldom";
import { createImportDiagnostic } from "../../import-diagnostic.js";
import { xmlChildElements, xmlChildrenNamed, xmlElementLocalName } from "../elements.js";
import { validateUniqueTestcenterXmlValues } from "../unique-values.js";
import { isTestcenterXmlId } from "../values.js";
import type { RosterChecks } from "./checks.js";
import type { RosterFeatures } from "./schema.js";

export function validateRosterStructure(
  root: XmlElement,
  {
    sourceFileName,
    diagnostics,
    validateElementOnlyContent,
    validateAttributes,
    validateSimpleContent
  }: RosterChecks,
  { supportsMonitorProfiles, rosterSchemaLabel }: RosterFeatures
) {
  validateElementOnlyContent(root, "Testtakers");
  const directChildren = xmlChildElements(root);
  const directChildRanks = new Map([
    ["Metadata", 0],
    ["CustomTexts", 1],
    ["Profiles", 2],
    ["Group", 3]
  ]);
  let previousDirectChildRank = -1;
  for (const child of directChildren) {
    const childName = xmlElementLocalName(child);
    const rank = directChildRanks.get(childName);
    if (rank === undefined) {
      diagnostics.push(
        createImportDiagnostic(
          "testcenter_xml_testtakers_child_invalid",
          `Original Testcenter roster '${sourceFileName}' contains unsupported direct child '${childName}'.`
        )
      );
      continue;
    }
    if (rank < previousDirectChildRank) {
      diagnostics.push(
        createImportDiagnostic(
          "testcenter_xml_testtakers_sequence_invalid",
          `Original Testcenter roster '${sourceFileName}' contains direct children outside schema order.`
        )
      );
      break;
    }
    previousDirectChildRank = rank;
  }
  const metadataContainers = xmlChildrenNamed(root, "Metadata");
  const customTextContainers = xmlChildrenNamed(root, "CustomTexts");
  const profileContainers = xmlChildrenNamed(root, "Profiles");
  if (!supportsMonitorProfiles && profileContainers.length > 0) {
    diagnostics.push(
      createImportDiagnostic(
        "testcenter_xml_monitor_profiles_version_invalid",
        `Original Testcenter roster '${sourceFileName}' contains Profiles, which are not supported by schema ${rosterSchemaLabel}.`
      )
    );
  }
  if (
    metadataContainers.length > 1 ||
    customTextContainers.length > 1 ||
    profileContainers.length > 1
  ) {
    diagnostics.push(
      createImportDiagnostic(
        "testcenter_xml_testtakers_child_cardinality_invalid",
        `Original Testcenter roster '${sourceFileName}' contains repeated Metadata, CustomTexts, or Profiles elements.`
      )
    );
  }
  for (const metadataContainer of metadataContainers) {
    validateElementOnlyContent(metadataContainer, "Metadata");
    validateAttributes(metadataContainer, [], "Metadata");
    const metadataChildren = xmlChildElements(metadataContainer);
    for (const child of metadataChildren) {
      const childName = xmlElementLocalName(child);
      if (childName !== "Description") {
        diagnostics.push(
          createImportDiagnostic(
            "testcenter_xml_metadata_child_invalid",
            `Original Testcenter roster '${sourceFileName}' contains unsupported Metadata child '${childName}'.`
          )
        );
        continue;
      }
      validateAttributes(child, [], "Metadata/Description");
      validateSimpleContent(child, "Metadata/Description");
    }
    if (xmlChildrenNamed(metadataContainer, "Description").length > 1) {
      diagnostics.push(
        createImportDiagnostic(
          "testcenter_xml_metadata_description_cardinality_invalid",
          `Original Testcenter roster '${sourceFileName}' contains repeated Metadata/Description elements.`
        )
      );
    }
  }
  for (const customTextContainer of customTextContainers) {
    validateElementOnlyContent(customTextContainer, "CustomTexts");
    validateAttributes(customTextContainer, [], "CustomTexts");
    const children = xmlChildElements(customTextContainer);
    if (children.length === 0) {
      diagnostics.push(
        createImportDiagnostic(
          "testcenter_xml_custom_texts_cardinality_invalid",
          `Original Testcenter roster '${sourceFileName}' contains CustomTexts without a CustomText.`
        )
      );
    }
    for (const child of children) {
      const childName = xmlElementLocalName(child);
      if (childName !== "CustomText") {
        diagnostics.push(
          createImportDiagnostic(
            "testcenter_xml_custom_texts_child_invalid",
            `Original Testcenter roster '${sourceFileName}' contains unsupported CustomTexts child '${childName}'.`
          )
        );
        continue;
      }
      validateAttributes(child, ["key"], "CustomTexts/CustomText");
      validateSimpleContent(child, "CustomTexts/CustomText");
    }
  }
  for (const profileContainer of profileContainers) {
    validateElementOnlyContent(profileContainer, "Profiles");
    validateAttributes(profileContainer, [], "Profiles");
    const children = xmlChildElements(profileContainer);
    for (const child of children) {
      const childName = xmlElementLocalName(child);
      if (childName !== "GroupMonitor") {
        diagnostics.push(
          createImportDiagnostic(
            "testcenter_xml_profiles_child_invalid",
            `Original Testcenter roster '${sourceFileName}' contains unsupported Profiles child '${childName}'.`
          )
        );
      }
    }
    if (xmlChildrenNamed(profileContainer, "GroupMonitor").length > 1) {
      diagnostics.push(
        createImportDiagnostic(
          "testcenter_xml_profiles_child_cardinality_invalid",
          `Original Testcenter roster '${sourceFileName}' contains multiple Profiles/GroupMonitor elements.`
        )
      );
    }
  }
  return { customTextContainers, profileContainers };
}

export function validateCustomTexts(
  customTextContainers: readonly XmlElement[],
  { sourceFileName, diagnostics }: RosterChecks,
  { supportsUnrestrictedLoginAndCustomTextIds, rosterSchemaLabel }: RosterFeatures
): XmlElement[] {
  const customTexts = customTextContainers.flatMap(container =>
    xmlChildrenNamed(container, "CustomText")
  );
  for (const customText of customTexts) {
    const customTextKey = customText.getAttribute("key")?.trim() ?? "";
    if (!customTextKey) {
      diagnostics.push(
        createImportDiagnostic(
          "testcenter_xml_custom_text_key_missing",
          `Original Testcenter roster '${sourceFileName}' contains CustomText without a key.`
        )
      );
    } else if (
      !supportsUnrestrictedLoginAndCustomTextIds &&
      !isTestcenterXmlId(customTextKey)
    ) {
      diagnostics.push(
        createImportDiagnostic(
          "testcenter_xml_custom_text_key_invalid",
          `Original Testcenter roster '${sourceFileName}' contains CustomText key '${customTextKey}', which is not a valid XML ID for schema ${rosterSchemaLabel}.`
        )
      );
    }
  }
  diagnostics.push(
    ...validateUniqueTestcenterXmlValues(
      customTexts.map(customText => ({
        value: customText.getAttribute("key")?.trim() ?? "",
        label: "custom text key"
      })),
      "testcenter_xml_custom_text_key_duplicate",
      sourceFileName
    )
  );
  return customTexts;
}
