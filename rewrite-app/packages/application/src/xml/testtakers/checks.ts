import type { Element as XmlElement } from "@xmldom/xmldom";
import type { ImportJobDiagnostic } from "@testcenter-rewrite-app/domain";
import { createImportDiagnostic } from "../../import-diagnostic.js";
import {
  xmlChildElements,
  xmlChildrenNamed,
  xmlElementDirectText,
  xmlElementLocalName,
  xmlElementText,
  xmlUnsupportedAttributeNames
} from "../elements.js";
import { validateUniqueTestcenterXmlValues } from "../unique-values.js";
import type { RosterFeatures } from "./schema.js";

export function createRosterChecks(
  sourceFileName: string,
  diagnostics: ImportJobDiagnostic[],
  { supportsAssetAssignments, rosterSchemaLabel }: RosterFeatures
) {
  const validateAttributes = (
    element: XmlElement,
    allowedAttributeNames: readonly string[],
    context: string
  ): void => {
    for (const attributeName of xmlUnsupportedAttributeNames(
      element,
      new Set(allowedAttributeNames)
    )) {
      diagnostics.push(
        createImportDiagnostic(
          "testcenter_xml_testtakers_attribute_invalid",
          `Original Testcenter roster '${sourceFileName}' contains unsupported attribute '${attributeName}' on ${context}.`
        )
      );
    }
  };
  const validateSimpleContent = (
    element: XmlElement,
    context: string
  ): void => {
    const nestedChildren = xmlChildElements(element);
    if (nestedChildren.length > 0) {
      diagnostics.push(
        createImportDiagnostic(
          "testcenter_xml_testtakers_simple_content_invalid",
          `Original Testcenter roster '${sourceFileName}' contains nested element '${xmlElementLocalName(nestedChildren[0])}' in text-only ${context}.`
        )
      );
    }
  };
  const validateElementOnlyContent = (
    element: XmlElement,
    context: string
  ): void => {
    if (xmlElementDirectText(element)) {
      diagnostics.push(
        createImportDiagnostic(
          "testcenter_xml_testtakers_element_content_invalid",
          `Original Testcenter roster '${sourceFileName}' contains character data in element-only ${context}.`
        )
      );
    }
  };

  const validateAssetAssignments = (
    parent: XmlElement,
    context: string
  ): void => {
    const containers = xmlChildrenNamed(parent, "AssetAssignments");
    if (containers.length > 1) {
      diagnostics.push(
        createImportDiagnostic(
          "testcenter_xml_asset_assignments_cardinality_invalid",
          `Original Testcenter roster '${sourceFileName}' contains repeated AssetAssignments for ${context}.`
        )
      );
    }
    for (const container of containers) {
      validateElementOnlyContent(
        container,
        `AssetAssignments for ${context}`
      );
      if (!supportsAssetAssignments) {
        diagnostics.push(
          createImportDiagnostic(
            "testcenter_xml_asset_assignments_version_invalid",
            `Original Testcenter roster '${sourceFileName}' contains AssetAssignments for ${context}, which are not supported by schema ${rosterSchemaLabel}.`
          )
        );
      }
      validateAttributes(container, [], `AssetAssignments for ${context}`);
      const assets = xmlChildElements(container);
      for (const asset of assets) {
        if (xmlElementLocalName(asset) !== "Asset") {
          diagnostics.push(
            createImportDiagnostic(
              "testcenter_xml_asset_assignments_child_invalid",
              `Original Testcenter roster '${sourceFileName}' contains unsupported AssetAssignments child '${xmlElementLocalName(asset)}' for ${context}.`
            )
          );
          continue;
        }
        validateAttributes(asset, ["slot"], `Asset for ${context}`);
        validateSimpleContent(asset, `Asset for ${context}`);
        if (!asset.getAttribute("slot")?.trim()) {
          diagnostics.push(
            createImportDiagnostic(
              "testcenter_xml_asset_slot_missing",
              `Original Testcenter roster '${sourceFileName}' contains an Asset without a slot for ${context}.`
            )
          );
        }
        if (!xmlElementText(asset).trim()) {
          diagnostics.push(
            createImportDiagnostic(
              "testcenter_xml_asset_name_missing",
              `Original Testcenter roster '${sourceFileName}' contains an Asset without a filename for ${context}.`
            )
          );
        }
      }
      diagnostics.push(
        ...validateUniqueTestcenterXmlValues(
          assets
            .filter(asset => xmlElementLocalName(asset) === "Asset")
            .map(asset => ({
              value: asset.getAttribute("slot")?.trim() ?? "",
              label: "asset slot"
            })),
          "testcenter_xml_asset_slot_duplicate",
          sourceFileName
        )
      );
    }
  };

  return {
    sourceFileName,
    diagnostics,
    validateAttributes,
    validateSimpleContent,
    validateElementOnlyContent,
    validateAssetAssignments
  };
}

export type RosterChecks = ReturnType<typeof createRosterChecks>;
