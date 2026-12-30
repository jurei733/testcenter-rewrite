import type { Element as XmlElement } from "@xmldom/xmldom";
import { createImportDiagnostic } from "../../import-diagnostic.js";
import { xmlChildElements, xmlChildrenNamed, xmlElementLocalName } from "../elements.js";
import { validateUniqueTestcenterXmlValues } from "../unique-values.js";
import { testcenterXmlSchemaStateIdPattern } from "../values.js";
import { validateTestcenterBookletCondition } from "./conditions.js";
import type { ElementChecks } from "./checks.js";

function readStates(
  root: XmlElement,
  { sourceFileName, diagnostics, validateAttributes, validateElementOnlyContent }: ElementChecks
): XmlElement[] {
  const statesContainers = xmlChildrenNamed(root, "States");
  if (statesContainers.length > 1) {
    diagnostics.push(
      createImportDiagnostic(
        "testcenter_xml_states_cardinality_invalid",
        `Original Testcenter booklet '${sourceFileName}' contains multiple States elements.`
      )
    );
  }
  const stateEntries = statesContainers[0]
    ? xmlChildrenNamed(statesContainers[0], "State")
    : [];
  for (const statesContainer of statesContainers) {
    validateElementOnlyContent(statesContainer, "States");
    validateAttributes(statesContainer, [], "States");
    const unsupportedStateChild = xmlChildElements(statesContainer).find(
      child => xmlElementLocalName(child) !== "State"
    );
    if (unsupportedStateChild) {
      diagnostics.push(
        createImportDiagnostic(
          "testcenter_xml_state_structure_invalid",
          `Original Testcenter booklet '${sourceFileName}' contains unsupported States child '${xmlElementLocalName(unsupportedStateChild)}'.`
        )
      );
    }
  }
  return stateEntries;
}

function readOptions(
  state: XmlElement,
  stateKey: string,
  { sourceFileName, diagnostics }: ElementChecks
): XmlElement[] {
  const stateChildren = xmlChildElements(state);
  // Current Original schemas use the first condition-free Option as the
  // fallback and reject the retired DefaultOption element. The permissive
  // schema-free parser below still understands that historical spelling.
  const options = stateChildren.filter(
    option => xmlElementLocalName(option) === "Option"
  );
  const unsupportedOptionChild = stateChildren.find(
    option => xmlElementLocalName(option) !== "Option"
  );
  if (unsupportedOptionChild) {
    diagnostics.push(
      createImportDiagnostic(
        "testcenter_xml_state_structure_invalid",
        `Original Testcenter booklet '${sourceFileName}' contains unsupported State child '${xmlElementLocalName(unsupportedOptionChild)}' in State '${stateKey || "unknown"}'.`
      )
    );
  }
  if (options.length === 0) {
    diagnostics.push(
      createImportDiagnostic(
        "testcenter_xml_state_options_missing",
        `Original Testcenter booklet '${sourceFileName}' requires State '${stateKey || "unknown"}' to contain at least one Option.`
      )
    );
  }
  return options;
}

function validateOptions(
  options: readonly XmlElement[],
  stateKey: string,
  { sourceFileName, diagnostics, validateAttributes, validateElementOnlyContent }: ElementChecks
): Set<string> {
  const optionKeys = new Set<string>();
  for (const option of options) {
    const optionElementName = xmlElementLocalName(option);
    const rawOptionKey = option.getAttribute("id") ?? "";
    const optionKey = rawOptionKey.trim();
    validateElementOnlyContent(
      option,
      `${optionElementName} '${optionKey || "unknown"}' in State '${stateKey || "unknown"}'`
    );
    validateAttributes(
      option,
      ["id", "label"],
      `${optionElementName} '${optionKey || "unknown"}' in State '${stateKey || "unknown"}'`
    );
    if (!optionKey) {
      diagnostics.push(
        createImportDiagnostic(
          "testcenter_xml_state_option_id_missing",
          `Original Testcenter booklet '${sourceFileName}' contains an Option without an id in State '${stateKey || "unknown"}'.`
        )
      );
      continue;
    }
    if (
      rawOptionKey !== optionKey ||
      !testcenterXmlSchemaStateIdPattern.test(optionKey)
    ) {
      diagnostics.push(
        createImportDiagnostic(
          "testcenter_xml_state_option_id_invalid",
          `Original Testcenter booklet '${sourceFileName}' contains invalid Option id '${rawOptionKey}' in State '${stateKey || "unknown"}'.`
        )
      );
    }
    optionKeys.add(optionKey);
    const optionChildren = xmlChildElements(option);
    if (optionChildren.some(child => xmlElementLocalName(child) !== "If")) {
      diagnostics.push(
        createImportDiagnostic(
          "testcenter_xml_state_condition_structure_invalid",
          `Original Testcenter booklet '${sourceFileName}' contains an unsupported child in ${optionElementName} '${optionKey || "unknown"}' of State '${stateKey || "unknown"}'.`
        )
      );
    }
    for (const condition of optionChildren.filter(
      child => xmlElementLocalName(child) === "If"
    )) {
      diagnostics.push(
        ...validateTestcenterBookletCondition(
          condition,
          sourceFileName,
          stateKey,
          optionKey
        )
      );
    }
  }
  if (
    options.length > 0 &&
    !options.some(option => xmlChildrenNamed(option, "If").length === 0)
  ) {
    diagnostics.push(
      createImportDiagnostic(
        "testcenter_xml_state_fallback_option_missing",
        `Original Testcenter booklet '${sourceFileName}' requires State '${stateKey || "unknown"}' to contain at least one Option without conditions.`
      )
    );
  }
  return optionKeys;
}

export function validateStates(root: XmlElement, checks: ElementChecks) {
  const { diagnostics, sourceFileName, validateElementOnlyContent, validateAttributes } = checks;
  const stateEntries = readStates(root, checks);
  const stateOptions = new Map<string, Set<string>>();
  for (const state of stateEntries) {
    const rawStateKey = state.getAttribute("id") ?? "";
    const stateKey = rawStateKey.trim();
    validateElementOnlyContent(state, `State '${stateKey || "unknown"}'`);
    validateAttributes(state, ["id", "label"], `State '${stateKey || "unknown"}'`);
    if (!stateKey) {
      diagnostics.push(
        createImportDiagnostic(
          "testcenter_xml_state_id_missing",
          `Original Testcenter booklet '${sourceFileName}' contains a State without an id.`
        )
      );
    } else if (
      rawStateKey !== stateKey ||
      !testcenterXmlSchemaStateIdPattern.test(stateKey)
    ) {
      diagnostics.push(
        createImportDiagnostic(
          "testcenter_xml_state_id_invalid",
          `Original Testcenter booklet '${sourceFileName}' contains invalid State id '${rawStateKey}'.`
        )
      );
    }
    const options = readOptions(state, stateKey, checks);
    const optionKeys = validateOptions(options, stateKey, checks);
    if (stateKey && !stateOptions.has(stateKey)) {
      stateOptions.set(stateKey, optionKeys);
    }
    diagnostics.push(
      ...validateUniqueTestcenterXmlValues(
        options.map(option => ({
          value: option.getAttribute("id")?.trim() ?? "",
          label: `option id in State '${stateKey || "unknown"}'`
        })),
        "testcenter_xml_state_option_id_duplicate",
        sourceFileName
      )
    );
  }
  diagnostics.push(
    ...validateUniqueTestcenterXmlValues(
      stateEntries.map(state => ({
        value: state.getAttribute("id")?.trim() ?? "",
        label: "state id"
      })),
      "testcenter_xml_state_id_duplicate",
      sourceFileName
    )
  );
  return { stateEntries, stateOptions };
}
