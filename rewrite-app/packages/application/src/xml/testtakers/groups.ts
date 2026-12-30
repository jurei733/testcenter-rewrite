import type { Element as XmlElement } from "@xmldom/xmldom";
import { createImportDiagnostic } from "../../import-diagnostic.js";
import { xmlChildElements, xmlChildrenNamed, xmlElementLocalName } from "../elements.js";
import { validateUniqueTestcenterXmlValues } from "../unique-values.js";
import { isTestcenterXmlInteger } from "../values.js";
import type { RosterChecks } from "./checks.js";
import type { RosterFeatures } from "./schema.js";

export type NormalizeAccessBoundary = (value: string | null) => string | null;

function validateGroupAccess(
  group: XmlElement,
  normalizeParticipantAccessBoundary: NormalizeAccessBoundary,
  { sourceFileName, diagnostics }: RosterChecks
): void {
  const normalizedAccessBoundaries = new Map<string, string>();
  for (const attributeName of ["validFrom", "validTo"]) {
    const value = group.getAttribute(attributeName);
    if (value === null) {
      continue;
    }
    const normalized = normalizeParticipantAccessBoundary(value);
    if (
      !/^\p{Nd}{1,2}\/\p{Nd}{1,2}\/\p{Nd}{2,4}[\p{P}\p{Z}\p{C}]\p{Nd}{1,2}:\p{Nd}{2}$/u.test(
        value
      ) ||
      !normalized
    ) {
      diagnostics.push(
        createImportDiagnostic(
          "testcenter_xml_group_access_boundary_invalid",
          `Original Testcenter roster '${sourceFileName}' contains invalid Group/@${attributeName} '${value}' for '${group.getAttribute("id")?.trim() || "unknown"}'.`
        )
      );
    } else {
      normalizedAccessBoundaries.set(attributeName, normalized);
    }
  }
  const validFrom = normalizedAccessBoundaries.get("validFrom");
  const validTo = normalizedAccessBoundaries.get("validTo");
  if (validFrom && validTo && Date.parse(validFrom) > Date.parse(validTo)) {
    diagnostics.push(
      createImportDiagnostic(
        "testcenter_xml_group_access_window_invalid",
        `Original Testcenter roster '${sourceFileName}' contains Group/@validFrom after Group/@validTo for '${group.getAttribute("id")?.trim() || "unknown"}'.`
      )
    );
  }
  const validFor = group.getAttribute("validFor");
  if (
    validFor !== null &&
    (!isTestcenterXmlInteger(validFor) ||
      !Number.isSafeInteger(Number(validFor)))
  ) {
    diagnostics.push(
      createImportDiagnostic(
        "testcenter_xml_group_valid_for_invalid",
        `Original Testcenter roster '${sourceFileName}' contains invalid Group/@validFor '${validFor}' for '${group.getAttribute("id")?.trim() || "unknown"}'.`
      )
    );
  }
}

export function validateGroups(
  groups: readonly XmlElement[],
  customTexts: readonly XmlElement[],
  normalizeParticipantAccessBoundary: NormalizeAccessBoundary,
  checks: RosterChecks,
  { supportsUnrestrictedLoginAndCustomTextIds }: RosterFeatures
): XmlElement[] {
  const {
    sourceFileName,
    diagnostics,
    validateElementOnlyContent,
    validateAttributes,
    validateAssetAssignments
  } = checks;
  if (groups.length === 0) {
    diagnostics.push(
      createImportDiagnostic(
        "testcenter_xml_groups_missing",
        `Original Testcenter roster '${sourceFileName}' requires at least one Group.`
      )
    );
  }
  const logins = groups.flatMap(group => xmlChildrenNamed(group, "Login"));
  if (!supportsUnrestrictedLoginAndCustomTextIds) {
    diagnostics.push(
      ...validateUniqueTestcenterXmlValues(
        [
          ...customTexts.map(customText => ({
            value: customText.getAttribute("key")?.trim() ?? "",
            label: "schema ID"
          })),
          ...logins.map(login => ({
            value: login.getAttribute("name")?.trim() ?? "",
            label: "schema ID"
          }))
        ],
        "testcenter_xml_testtakers_schema_id_duplicate",
        sourceFileName
      )
    );
  }
  for (const group of groups) {
    const groupId = group.getAttribute("id")?.trim() || "unknown";
    validateElementOnlyContent(group, `Group '${groupId}'`);
    validateAttributes(
      group,
      ["id", "label", "validFrom", "validTo", "validFor"],
      `Group '${groupId}'`
    );
    const groupChildren = xmlChildElements(group);
    let loginSeen = false;
    for (const child of groupChildren) {
      const childName = xmlElementLocalName(child);
      if (!["AssetAssignments", "Login"].includes(childName)) {
        diagnostics.push(
          createImportDiagnostic(
            "testcenter_xml_group_child_invalid",
            `Original Testcenter roster '${sourceFileName}' contains unsupported Group child '${childName}' for '${group.getAttribute("id")?.trim() || "unknown"}'.`
          )
        );
      } else if (childName === "Login") {
        loginSeen = true;
      } else if (loginSeen) {
        diagnostics.push(
          createImportDiagnostic(
            "testcenter_xml_group_sequence_invalid",
            `Original Testcenter roster '${sourceFileName}' contains AssetAssignments after a Login for Group '${group.getAttribute("id")?.trim() || "unknown"}'.`
          )
        );
      }
    }
    validateAssetAssignments(
      group,
      `Group '${group.getAttribute("id")?.trim() || "unknown"}'`
    );
    if (xmlChildrenNamed(group, "Login").length === 0) {
      diagnostics.push(
        createImportDiagnostic(
          "testcenter_xml_group_logins_missing",
          `Original Testcenter roster '${sourceFileName}' requires Group '${group.getAttribute("id")?.trim() || "unknown"}' to contain at least one Login.`
        )
      );
    }
    if (!group.getAttribute("id")?.trim()) {
      diagnostics.push(
        createImportDiagnostic(
          "testcenter_xml_group_id_missing",
          `Original Testcenter roster '${sourceFileName}' contains a Group without an id.`
        )
      );
    }
    if (group.getAttribute("label") === null) {
      diagnostics.push(
        createImportDiagnostic(
          "testcenter_xml_group_label_missing",
          `Original Testcenter roster '${sourceFileName}' contains a Group without a label.`
        )
      );
    }
    validateGroupAccess(group, normalizeParticipantAccessBoundary, checks);
  }
  return logins;
}
