import type { Element as XmlElement } from "@xmldom/xmldom";
import { createImportDiagnostic } from "../../import-diagnostic.js";
import { xmlChildElements, xmlChildrenNamed, xmlElementLocalName, xmlElementText } from "../elements.js";
import { isTestcenterXmlInteger } from "../values.js";
import type { RosterChecks } from "./checks.js";
import type { RosterFeatures } from "./schema.js";

function validateCodeInput(
  codeInput: XmlElement,
  loginName: string,
  {
    sourceFileName,
    diagnostics,
    validateElementOnlyContent,
    validateAttributes,
    validateSimpleContent
  }: RosterChecks
): void {
  validateElementOnlyContent(
    codeInput,
    `ViewSettings/codeInput for login '${loginName}'`
  );
  validateAttributes(
    codeInput,
    [],
    `ViewSettings/codeInput for login '${loginName}'`
  );
  const codeInputChildren = xmlChildElements(codeInput);
  for (const child of codeInputChildren) {
    const childName = xmlElementLocalName(child);
    if (!["type", "length"].includes(childName)) {
      diagnostics.push(
        createImportDiagnostic(
          "testcenter_xml_login_code_input_child_invalid",
          `Original Testcenter roster '${sourceFileName}' contains unsupported ViewSettings/codeInput child '${childName}' for login '${loginName}'.`
        )
      );
    }
  }
  const codeInputTypes = xmlChildrenNamed(codeInput, "type");
  const codeInputLengths = xmlChildrenNamed(codeInput, "length");
  if (codeInputTypes.length !== 1 || codeInputLengths.length > 1) {
    diagnostics.push(
      createImportDiagnostic(
        "testcenter_xml_login_code_input_cardinality_invalid",
        `Original Testcenter roster '${sourceFileName}' requires one ViewSettings/codeInput/type and at most one length for login '${loginName}'.`
      )
    );
  }
  for (const type of codeInputTypes) {
    validateAttributes(
      type,
      [],
      `ViewSettings/codeInput/type for login '${loginName}'`
    );
    validateSimpleContent(
      type,
      `ViewSettings/codeInput/type for login '${loginName}'`
    );
    const value = String(type.textContent ?? "");
    if (
      ![
        "text-field",
        "keypad-symbols",
        "keypad-symbols-alt",
        "keypad-numbers"
      ].includes(value)
    ) {
      diagnostics.push(
        createImportDiagnostic(
          "testcenter_xml_login_code_input_type_invalid",
          `Original Testcenter roster '${sourceFileName}' contains invalid ViewSettings/codeInput/type '${value}' for login '${loginName}'.`
        )
      );
    }
  }
  for (const length of codeInputLengths) {
    validateAttributes(
      length,
      [],
      `ViewSettings/codeInput/length for login '${loginName}'`
    );
    validateSimpleContent(
      length,
      `ViewSettings/codeInput/length for login '${loginName}'`
    );
    const value = xmlElementText(length);
    if (
      !isTestcenterXmlInteger(value) ||
      !Number.isSafeInteger(Number(value)) ||
      Number(value) < 3
    ) {
      diagnostics.push(
        createImportDiagnostic(
          "testcenter_xml_login_code_input_length_invalid",
          `Original Testcenter roster '${sourceFileName}' contains invalid ViewSettings/codeInput/length '${value}' for login '${loginName}'.`
        )
      );
    }
  }
}

function validateBookletVisibility(
  viewSetting: XmlElement,
  visibilityElements: readonly XmlElement[],
  loginName: string,
  { sourceFileName, diagnostics, validateAttributes, validateSimpleContent }: RosterChecks
): void {
  for (const visibilityElement of visibilityElements) {
    validateAttributes(
      visibilityElement,
      [],
      `ViewSettings/monitorBookletVisibility for login '${loginName}'`
    );
    validateSimpleContent(
      visibilityElement,
      `ViewSettings/monitorBookletVisibility for login '${loginName}'`
    );
  }
  const attributeVisibility = viewSetting.getAttribute(
    "monitorBookletVisibility"
  );
  if (attributeVisibility !== null && visibilityElements.length > 0) {
    diagnostics.push(
      createImportDiagnostic(
        "testcenter_xml_login_view_settings_cardinality_invalid",
        `Original Testcenter roster '${sourceFileName}' contains both legacy ViewSettings/@monitorBookletVisibility and the current child element for login '${loginName}'.`
      )
    );
  }
  const visibility =
    visibilityElements.length > 0
      ? String(visibilityElements[0]?.textContent ?? "")
      : attributeVisibility;
  if (
    visibility !== null &&
    !["visible", "collapsed", "hidden"].includes(visibility)
  ) {
    diagnostics.push(
      createImportDiagnostic(
        "testcenter_xml_login_booklet_visibility_invalid",
        `Original Testcenter roster '${sourceFileName}' contains invalid ViewSettings/@monitorBookletVisibility '${visibility}' for login '${loginName}'.`
      )
    );
  }
}

export function validateLoginViewSettings(
  login: XmlElement,
  loginName: string,
  checks: RosterChecks,
  { supportsLoginViewSettings, supportsNestedLoginViewSettings, rosterSchemaLabel }: RosterFeatures
): void {
  const {
    sourceFileName,
    diagnostics,
    validateElementOnlyContent,
    validateAttributes,
    validateSimpleContent
  } = checks;
  const viewSettings = xmlChildrenNamed(login, "ViewSettings");
  if (viewSettings.length > 1) {
    diagnostics.push(
      createImportDiagnostic(
        "testcenter_xml_login_view_settings_cardinality_invalid",
        `Original Testcenter roster '${sourceFileName}' contains repeated ViewSettings for login '${login.getAttribute("name")?.trim() || "unknown"}'.`
      )
    );
  }
  for (const viewSetting of viewSettings) {
    validateElementOnlyContent(
      viewSetting,
      `ViewSettings for login '${loginName}'`
    );
    if (!supportsLoginViewSettings) {
      diagnostics.push(
        createImportDiagnostic(
          "testcenter_xml_login_view_settings_version_invalid",
          `Original Testcenter roster '${sourceFileName}' contains ViewSettings for login '${loginName}', which are not supported by schema ${rosterSchemaLabel}.`
        )
      );
    }
    validateAttributes(
      viewSetting,
      supportsNestedLoginViewSettings
        ? []
        : ["monitorBookletVisibility"],
      `ViewSettings for login '${loginName}'`
    );
    const viewSettingChildren = xmlChildElements(viewSetting);
    if (
      viewSettingChildren.length > 0 &&
      !supportsNestedLoginViewSettings
    ) {
      diagnostics.push(
        createImportDiagnostic(
          "testcenter_xml_login_view_settings_children_version_invalid",
          `Original Testcenter roster '${sourceFileName}' contains nested ViewSettings for login '${loginName}', which are not supported by schema ${rosterSchemaLabel}.`
        )
      );
    }
    for (const child of viewSettingChildren) {
      const childName = xmlElementLocalName(child);
      if (!["theme", "codeInput", "monitorBookletVisibility"].includes(childName)) {
        diagnostics.push(
          createImportDiagnostic(
            "testcenter_xml_login_view_settings_child_invalid",
            `Original Testcenter roster '${sourceFileName}' contains unsupported ViewSettings child '${childName}' for login '${loginName}'.`
          )
        );
      }
    }
    const themes = xmlChildrenNamed(viewSetting, "theme");
    const codeInputs = xmlChildrenNamed(viewSetting, "codeInput");
    const visibilityElements = xmlChildrenNamed(
      viewSetting,
      "monitorBookletVisibility"
    );
    for (const [elements, childName] of [
      [themes, "theme"],
      [codeInputs, "codeInput"],
      [visibilityElements, "monitorBookletVisibility"]
    ] as const) {
      if (elements.length > 1) {
        diagnostics.push(
          createImportDiagnostic(
            "testcenter_xml_login_view_settings_cardinality_invalid",
            `Original Testcenter roster '${sourceFileName}' contains repeated ViewSettings/${childName} for login '${loginName}'.`
          )
        );
      }
    }
    for (const theme of themes) {
      validateAttributes(theme, [], `ViewSettings/theme for login '${loginName}'`);
      validateSimpleContent(
        theme,
        `ViewSettings/theme for login '${loginName}'`
      );
    }
    for (const codeInput of codeInputs) {
      validateCodeInput(codeInput, loginName, checks);
    }
    validateBookletVisibility(viewSetting, visibilityElements, loginName, checks);
  }
}
