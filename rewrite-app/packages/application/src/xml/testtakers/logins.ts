import type { Element as XmlElement } from "@xmldom/xmldom";
import { testcenterXmlSchemaInstanceNamespace } from "../../original-xml-schema.js";
import { createImportDiagnostic } from "../../import-diagnostic.js";
import { xmlChildElements, xmlChildrenNamed, xmlElementLocalName } from "../elements.js";
import { isTestcenterXmlId, testcenterXmlSchemaStatePresetPattern } from "../values.js";
import type { RosterChecks } from "./checks.js";
import type { RosterFeatures } from "./schema.js";
import { validateLoginViewSettings } from "./view-settings.js";

function validateLoginReferences(
  login: XmlElement,
  loginName: string,
  monitorProfileIds: ReadonlySet<string>,
  { sourceFileName, diagnostics, validateAttributes, validateSimpleContent }: RosterChecks,
  { rosterSchemaLabel, supportsMonitorProfiles, supportsBookletStatePresets }: RosterFeatures
): void {
  const loginBooklets = xmlChildrenNamed(login, "Booklet");
  const loginProfiles = xmlChildrenNamed(login, "Profile");
  if (!supportsMonitorProfiles && loginProfiles.length > 0) {
    diagnostics.push(
      createImportDiagnostic(
        "testcenter_xml_monitor_profiles_version_invalid",
        `Original Testcenter roster '${sourceFileName}' assigns monitor Profiles to login '${loginName}', which is not supported by schema ${rosterSchemaLabel}.`
      )
    );
  }
  if (loginBooklets.length > 0 && loginProfiles.length > 0) {
    diagnostics.push(
      createImportDiagnostic(
        "testcenter_xml_login_assignment_choice_invalid",
        `Original Testcenter roster '${sourceFileName}' mixes Booklet and Profile assignments for login '${login.getAttribute("name")?.trim() || "unknown"}'.`
      )
    );
  }
  for (const booklet of loginBooklets) {
    // Generated rosters may repeat the Booklet XSD hint on an assignment.
    // Only the root selects the schema. Never resolve a nested location.
    const schemaHint = booklet.getAttributeNodeNS(
      testcenterXmlSchemaInstanceNamespace, "noNamespaceSchemaLocation"
    );
    validateAttributes(
      booklet,
      schemaHint ? ["codes", "state", schemaHint.name] : ["codes", "state"],
      `Booklet assignment for login '${loginName}'`
    );
    validateSimpleContent(
      booklet,
      `Booklet assignment for login '${loginName}'`
    );
    const state = booklet.getAttribute("state");
    if (state !== null && !supportsBookletStatePresets) {
      diagnostics.push(
        createImportDiagnostic(
          "testcenter_xml_booklet_state_version_invalid",
          `Original Testcenter roster '${sourceFileName}' contains Booklet/@state for login '${loginName}', which is not supported by schema ${rosterSchemaLabel}.`
        )
      );
    }
    if (
      state !== null &&
      !testcenterXmlSchemaStatePresetPattern.test(state.trim())
    ) {
      diagnostics.push(
        createImportDiagnostic(
          "testcenter_xml_booklet_state_preset_invalid",
          `Original Testcenter roster '${sourceFileName}' contains invalid Booklet/@state '${state}' for login '${login.getAttribute("name")?.trim() || "unknown"}'.`
        )
      );
    }
  }
  for (const profileReference of loginProfiles) {
    validateAttributes(
      profileReference,
      ["id"],
      `Profile assignment for login '${loginName}'`
    );
    validateSimpleContent(
      profileReference,
      `Profile assignment for login '${loginName}'`
    );
    const profileId = profileReference.getAttribute("id")?.trim() ?? "";
    if (!profileId) {
      diagnostics.push(
        createImportDiagnostic(
          "testcenter_xml_monitor_profile_reference_id_missing",
          `Original Testcenter roster '${sourceFileName}' contains a Profile reference without an id for login '${login.getAttribute("name")?.trim() || "unknown"}'.`
        )
      );
    } else if (!monitorProfileIds.has(profileId)) {
      diagnostics.push(
        createImportDiagnostic(
          "testcenter_xml_monitor_profile_reference_missing",
          `Original Testcenter roster '${sourceFileName}' references unknown monitor Profile '${profileId}' for login '${login.getAttribute("name")?.trim() || "unknown"}'.`
        )
      );
    }
  }
}

export function validateLogin(
  login: XmlElement,
  monitorProfileIds: ReadonlySet<string>,
  checks: RosterChecks,
  features: RosterFeatures
): void {
  const {
    sourceFileName,
    diagnostics,
    validateElementOnlyContent,
    validateAttributes,
    validateAssetAssignments
  } = checks;
  const { supportsUnrestrictedLoginAndCustomTextIds, rosterSchemaLabel, supportedLoginModes } = features;
  const loginName = login.getAttribute("name")?.trim() || "unknown";
  validateElementOnlyContent(login, `Login '${loginName}'`);
  validateAttributes(
    login,
    ["name", "pw", "mode", "monitorcode"],
    `Login '${loginName}'`
  );
  const loginChildren = xmlChildElements(login);
  let viewSettingsSeen = false;
  let assetAssignmentsSeen = false;
  for (const child of loginChildren) {
    const childName = xmlElementLocalName(child);
    if (
      !["Booklet", "Profile", "AssetAssignments", "ViewSettings"].includes(
        childName
      )
    ) {
      diagnostics.push(
        createImportDiagnostic(
          "testcenter_xml_login_child_invalid",
          `Original Testcenter roster '${sourceFileName}' contains unsupported Login child '${childName}' for '${login.getAttribute("name")?.trim() || "unknown"}'.`
        )
      );
      continue;
    }
    if (childName === "ViewSettings") {
      viewSettingsSeen = true;
    } else if (childName === "AssetAssignments") {
      if (viewSettingsSeen) {
        diagnostics.push(
          createImportDiagnostic(
            "testcenter_xml_login_sequence_invalid",
            `Original Testcenter roster '${sourceFileName}' contains AssetAssignments after ViewSettings for login '${loginName}'.`
          )
        );
        break;
      }
      assetAssignmentsSeen = true;
    } else if (viewSettingsSeen) {
      diagnostics.push(
        createImportDiagnostic(
          "testcenter_xml_login_sequence_invalid",
          `Original Testcenter roster '${sourceFileName}' contains an assignment after ViewSettings for login '${login.getAttribute("name")?.trim() || "unknown"}'.`
        )
      );
      break;
    } else if (assetAssignmentsSeen) {
      diagnostics.push(
        createImportDiagnostic(
          "testcenter_xml_login_sequence_invalid",
          `Original Testcenter roster '${sourceFileName}' contains a Booklet or Profile assignment after AssetAssignments for login '${loginName}'.`
        )
      );
      break;
    }
  }
  validateAssetAssignments(login, `login '${loginName}'`);
  const authoredLoginName = login.getAttribute("name")?.trim() ?? "";
  if (!authoredLoginName) {
    diagnostics.push(
      createImportDiagnostic(
        "testcenter_xml_login_name_missing",
        `Original Testcenter roster '${sourceFileName}' contains a Login without a name.`
      )
    );
  } else if (
    !supportsUnrestrictedLoginAndCustomTextIds &&
    !isTestcenterXmlId(authoredLoginName)
  ) {
    diagnostics.push(
      createImportDiagnostic(
        "testcenter_xml_login_name_invalid",
        `Original Testcenter roster '${sourceFileName}' contains Login name '${authoredLoginName}', which is not a valid XML ID for schema ${rosterSchemaLabel}.`
      )
    );
  }
  const mode = login.getAttribute("mode");
  if (mode !== null && !supportedLoginModes.has(mode)) {
    diagnostics.push(
      createImportDiagnostic(
        "testcenter_xml_login_mode_invalid",
        `Original Testcenter roster '${sourceFileName}' contains login mode '${mode}', which is not supported by schema ${rosterSchemaLabel}.`
      )
    );
  }

  validateLoginReferences(login, loginName, monitorProfileIds, checks, features);
  validateLoginViewSettings(login, loginName, checks, features);
}
