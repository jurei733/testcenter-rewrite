import type { Element as XmlElement } from "@xmldom/xmldom";
import { createImportDiagnostic } from "../../import-diagnostic.js";
import { xmlChildElements, xmlChildrenNamed, xmlElementLocalName } from "../elements.js";
import { validateUniqueTestcenterXmlValues } from "../unique-values.js";
import { parseTestcenterXmlBoolean } from "../values.js";
import type { RosterChecks } from "./checks.js";
import type { RosterFeatures } from "./schema.js";

function collectProfiles(
  profileContainers: readonly XmlElement[],
  { sourceFileName, diagnostics, validateElementOnlyContent, validateAttributes }: RosterChecks
): XmlElement[] {
  const groupMonitorContainers = profileContainers.flatMap(container =>
    xmlChildrenNamed(container, "GroupMonitor")
  );
  for (const groupMonitorContainer of groupMonitorContainers) {
    validateElementOnlyContent(
      groupMonitorContainer,
      "Profiles/GroupMonitor"
    );
    validateAttributes(groupMonitorContainer, [], "Profiles/GroupMonitor");
    for (const child of xmlChildElements(groupMonitorContainer)) {
      const childName = xmlElementLocalName(child);
      if (childName !== "Profile") {
        diagnostics.push(
          createImportDiagnostic(
            "testcenter_xml_group_monitor_child_invalid",
            `Original Testcenter roster '${sourceFileName}' contains unsupported GroupMonitor child '${childName}'.`
          )
        );
      }
    }
  }
  return groupMonitorContainers.flatMap(container =>
    xmlChildrenNamed(container, "Profile")
  );
}

function validateMonitorFilters(
  profileChildren: readonly XmlElement[],
  profileId: string,
  monitorFilterFields: ReadonlySet<string>,
  { sourceFileName, diagnostics, validateAttributes, validateSimpleContent }: RosterChecks,
  { supportsExtendedMonitorProfiles, rosterSchemaLabel }: RosterFeatures
): void {
  for (const filter of profileChildren.filter(
    child => xmlElementLocalName(child) === "Filter"
  )) {
    validateAttributes(
      filter,
      ["label", "field", "type", "value", "subValue", "not"],
      `monitor Filter in Profile '${profileId || "unknown"}'`
    );
    validateSimpleContent(
      filter,
      `monitor Filter in Profile '${profileId || "unknown"}'`
    );
    const field = filter.getAttribute("field");
    if (
      !supportsExtendedMonitorProfiles &&
      (filter.getAttribute("subValue") !== null ||
        field === "bookletStates")
    ) {
      diagnostics.push(
        createImportDiagnostic(
          "testcenter_xml_monitor_filter_version_invalid",
          `Original Testcenter roster '${sourceFileName}' contains extended monitor Filter settings for '${profileId || "unknown"}', which are not supported by schema ${rosterSchemaLabel}.`
        )
      );
    }
    if (field !== null && !monitorFilterFields.has(field)) {
      diagnostics.push(
        createImportDiagnostic(
          "testcenter_xml_monitor_filter_field_invalid",
          `Original Testcenter roster '${sourceFileName}' contains invalid monitor Filter/@field '${field}' for '${profileId || "unknown"}'.`
        )
      );
    }
    const type = filter.getAttribute("type");
    if (type !== null && !["equal", "substring", "regex"].includes(type)) {
      diagnostics.push(
        createImportDiagnostic(
          "testcenter_xml_monitor_filter_type_invalid",
          `Original Testcenter roster '${sourceFileName}' contains invalid monitor Filter/@type '${type}' for '${profileId || "unknown"}'.`
        )
      );
    }
    const not = filter.getAttribute("not");
    if (not !== null && parseTestcenterXmlBoolean(not) === null) {
      diagnostics.push(
        createImportDiagnostic(
          "testcenter_xml_monitor_filter_not_invalid",
          `Original Testcenter roster '${sourceFileName}' contains invalid monitor Filter/@not '${not}' for '${profileId || "unknown"}'.`
        )
      );
    }
  }
}

/** Report profile problems first, then expose the authored IDs for later login checks. */
export function validateMonitorProfiles(
  profileContainers: readonly XmlElement[],
  checks: RosterChecks,
  features: RosterFeatures
): ReadonlySet<string> {
  const { sourceFileName, diagnostics, validateAttributes, validateElementOnlyContent } = checks;
  const { rosterSchemaLabel, rosterSchemaSupports, supportsExtendedMonitorProfiles } = features;
  const monitorProfiles = collectProfiles(profileContainers, checks);
  const monitorProfileIds = new Set(
    monitorProfiles
      .map(profile => profile.getAttribute("id")?.trim() ?? "")
      .filter(Boolean)
  );
  const monitorColumnAttributes = [
    "blockColumn",
    "unitColumn",
    "groupColumn",
    "bookletColumn"
  ];
  const monitorFilterFields = new Set([
    ...(rosterSchemaSupports(18, 2) ? ["loginName", "code"] : []),
    "bookletLabel",
    "personLabel",
    "state",
    "blockLabel",
    "groupName",
    "bookletId",
    "unitId",
    "unitLabel",
    "blockId",
    "testState",
    "mode",
    "bookletSpecies",
    "bookletStates"
  ]);
  for (const profile of monitorProfiles) {
    const profileId = profile.getAttribute("id")?.trim() ?? "";
    validateElementOnlyContent(
      profile,
      `monitor Profile '${profileId || "unknown"}'`
    );
    validateAttributes(
      profile,
      [
        "id",
        "label",
        "blockColumn",
        "unitColumn",
        "groupColumn",
        "bookletColumn",
        "bookletStatesColumns",
        ...(rosterSchemaSupports(18, 3) ? ["hiddenControls"] : []),
        "view",
        "filterPending",
        "filterLocked",
        "autoselectNextBlock"
      ],
      `monitor Profile '${profileId || "unknown"}'`
    );
    if (
      !supportsExtendedMonitorProfiles &&
      ["bookletStatesColumns", "autoselectNextBlock"].some(
        attributeName => profile.getAttribute(attributeName) !== null
      )
    ) {
      diagnostics.push(
        createImportDiagnostic(
          "testcenter_xml_monitor_profile_version_invalid",
          `Original Testcenter roster '${sourceFileName}' contains extended monitor Profile settings for '${profileId || "unknown"}', which are not supported by schema ${rosterSchemaLabel}.`
        )
      );
    }
    if (!profileId) {
      diagnostics.push(
        createImportDiagnostic(
          "testcenter_xml_monitor_profile_id_missing",
          `Original Testcenter roster '${sourceFileName}' contains a monitor Profile without an id.`
        )
      );
    }
    for (const attributeName of monitorColumnAttributes) {
      const value = profile.getAttribute(attributeName);
      if (value !== null && value !== "show" && value !== "hide") {
        diagnostics.push(
          createImportDiagnostic(
            "testcenter_xml_monitor_profile_setting_invalid",
            `Original Testcenter roster '${sourceFileName}' contains invalid Profile/@${attributeName} '${value}' for '${profileId || "unknown"}'.`
          )
        );
      }
    }
    const view = profile.getAttribute("view");
    if (view !== null && !["full", "medium", "small"].includes(view)) {
      diagnostics.push(
        createImportDiagnostic(
          "testcenter_xml_monitor_profile_setting_invalid",
          `Original Testcenter roster '${sourceFileName}' contains invalid Profile/@view '${view}' for '${profileId || "unknown"}'.`
        )
      );
    }
    for (const attributeName of [
      "filterPending",
      "filterLocked",
      "autoselectNextBlock"
    ]) {
      const value = profile.getAttribute(attributeName);
      if (value !== null && value !== "yes" && value !== "no") {
        diagnostics.push(
          createImportDiagnostic(
            "testcenter_xml_monitor_profile_setting_invalid",
            `Original Testcenter roster '${sourceFileName}' contains invalid Profile/@${attributeName} '${value}' for '${profileId || "unknown"}'.`
          )
        );
      }
    }
    const profileChildren = xmlChildElements(profile);
    for (const child of profileChildren) {
      const childName = xmlElementLocalName(child);
      if (childName !== "Filter") {
        diagnostics.push(
          createImportDiagnostic(
            "testcenter_xml_monitor_profile_child_invalid",
            `Original Testcenter roster '${sourceFileName}' contains unsupported monitor Profile child '${childName}' for '${profileId || "unknown"}'.`
          )
        );
      }
    }
    validateMonitorFilters(profileChildren, profileId, monitorFilterFields, checks, features);
  }
  diagnostics.push(
    ...validateUniqueTestcenterXmlValues(
      monitorProfiles.map(profile => ({
        value: profile.getAttribute("id")?.trim() ?? "",
        label: "monitor profile id"
      })),
      "testcenter_xml_monitor_profile_id_duplicate",
      sourceFileName
    )
  );

  return monitorProfileIds;
}
