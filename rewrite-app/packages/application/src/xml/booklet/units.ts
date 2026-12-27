import type { Element as XmlElement } from "@xmldom/xmldom";
import { createImportDiagnostic } from "../../import-diagnostic.js";
import {
  xmlChildElements,
  xmlChildrenNamed,
  xmlDescendantsNamed,
  xmlElementLocalName
} from "../elements.js";
import { validateUniqueTestcenterXmlValues } from "../unique-values.js";
import { testcenterBookletVariableSourceNames } from "./variable-sources.js";
import { validateRestrictions } from "./restrictions.js";
import type { validateStates } from "./states.js";
import type { ElementChecks, BookletFeatures } from "./checks.js";

function widgetValidator(root: XmlElement, { diagnostics }: ElementChecks) {
  const widgetModels = new Map<string, string>();
  for (const definitions of xmlChildrenNamed(root, "Widgets")) {
    for (const widget of xmlChildrenNamed(definitions, "Widget")) {
      widgetModels.set(widget.getAttribute("id") ?? "", widget.getAttribute("model") ?? "");
    }
  }
  const validateOfferedWidgets = (element: XmlElement): void => {
    const models = new Set<string>();
    for (const id of (element.getAttribute("widgets") ?? "").split(/\s+/u).filter(Boolean)) {
      const model = widgetModels.get(id);
      if (!model || models.has(model)) {
        diagnostics.push(createImportDiagnostic("testcenter_xml_widget_reference_invalid",
          model ? `Multiple widgets of model '${model}' offered together.` : `Widget '${id}' is not defined.`));
      }
      if (model) models.add(model);
    }
  };
  return validateOfferedWidgets;
}
function validateTree(
  root: XmlElement,
  units: XmlElement | undefined,
  stateOptions: ReadonlyMap<string, ReadonlySet<string>>,
  features: BookletFeatures,
  checks: ElementChecks
): void {
  const { diagnostics, sourceFileName, validateElementOnlyContent, validateAttributes } = checks;
  const { supportsWidgets } = features;
  const validateOfferedWidgets = widgetValidator(root, checks);
  const validateUnitTree = (
    container: XmlElement,
    context: string,
    isRoot: boolean
  ): void => {
    validateElementOnlyContent(container, context);
    validateOfferedWidgets(container);
    validateAttributes(
      container,
      [...(isRoot ? [] : ["id", "label"]), ...(supportsWidgets ? ["widgets"] : [])],
      context
    );
    const children = xmlChildElements(container);
    const restrictions = children.filter(
      child => xmlElementLocalName(child) === "Restrictions"
    );
    if (
      restrictions.length > 1 ||
      (restrictions.length === 1 && children[0] !== restrictions[0])
    ) {
      diagnostics.push(
        createImportDiagnostic(
          "testcenter_xml_booklet_units_structure_invalid",
          `Original Testcenter booklet '${sourceFileName}' requires the optional Restrictions block to appear once and before content in ${context}.`
        )
      );
    }
    const contentChildren = children.filter(child =>
      ["Unit", "Testlet"].includes(xmlElementLocalName(child))
    );
    const unsupportedChild = children.find(
      child =>
        !["Restrictions", "Unit", "Testlet"].includes(
          xmlElementLocalName(child)
        )
    );
    if (unsupportedChild || contentChildren.length === 0) {
      diagnostics.push(
        createImportDiagnostic(
          "testcenter_xml_booklet_units_structure_invalid",
          `Original Testcenter booklet '${sourceFileName}' requires ${context} to contain one or more Unit or Testlet elements${unsupportedChild ? ` and does not support child '${xmlElementLocalName(unsupportedChild)}'` : ""}.`
        )
      );
    }
    restrictions.forEach(restriction =>
      validateRestrictions(restriction, context, isRoot, stateOptions, features, checks)
    );
    for (const child of contentChildren) {
      const childName = xmlElementLocalName(child);
      if (childName === "Unit") {
        validateOfferedWidgets(child);
        const unitKey = child.getAttribute("alias")?.trim() ||
          child.getAttribute("id")?.trim() ||
          "unknown";
        validateAttributes(
          child,
          ["id", "label", "labelshort", "alias", ...(supportsWidgets ? ["widgets"] : [])],
          `Unit '${unitKey}'`
        );
        validateElementOnlyContent(child, `Unit '${unitKey}'`);
        if (xmlChildElements(child).length > 0) {
          diagnostics.push(
            createImportDiagnostic(
              "testcenter_xml_booklet_units_structure_invalid",
              `Original Testcenter booklet '${sourceFileName}' contains nested elements in Unit '${unitKey}'.`
            )
          );
        }
        continue;
      }
      const testletKey = child.getAttribute("id")?.trim() || "unknown";
      validateUnitTree(child, `Testlet '${testletKey}'`, false);
    }
  };
  if (units) {
    validateUnitTree(units, "Units", true);
  }
}
function readUnits(
  units: XmlElement | undefined,
  { sourceFileName, diagnostics }: ElementChecks
) {
  const unitEntries = units ? xmlDescendantsNamed(units, "Unit") : [];
  if (!units || unitEntries.length === 0) {
    diagnostics.push(
      createImportDiagnostic(
        "testcenter_xml_units_missing",
        `Original Testcenter booklet '${sourceFileName}' requires Units with at least one Unit.`
      )
    );
  }
  for (const unit of unitEntries) {
    if (!unit.getAttribute("id")?.trim()) {
      diagnostics.push(
        createImportDiagnostic(
          "testcenter_xml_unit_id_missing",
          `Original Testcenter booklet '${sourceFileName}' contains a Unit without an id.`
        )
      );
    }
    if (unit.getAttribute("label") === null) {
      diagnostics.push(
        createImportDiagnostic(
          "testcenter_xml_unit_label_missing",
          `Original Testcenter booklet '${sourceFileName}' contains a Unit without a label.`
        )
      );
    }
  }
  const unitRuntimeKeys = new Set(
    unitEntries.flatMap(unit => {
      const unitId = unit.getAttribute("id")?.trim() ?? "";
      const unitAlias = unit.getAttribute("alias")?.trim() ?? "";
      const runtimeKey = unitAlias || unitId;
      return runtimeKey ? [runtimeKey] : [];
    })
  );
  return { unitRuntimeKeys, unitEntries };
}

function validateStateReferences(
  stateEntries: readonly XmlElement[],
  unitRuntimeKeys: ReadonlySet<string>,
  { sourceFileName, diagnostics }: ElementChecks
): void {
  const adaptiveVariableSources = stateEntries.flatMap(state =>
    testcenterBookletVariableSourceNames.flatMap(sourceName =>
      xmlDescendantsNamed(state, sourceName)
    )
  );
  for (const variableSource of adaptiveVariableSources) {
    const unitKey = variableSource.getAttribute("from")?.trim() ?? "";
    if (unitKey && !unitRuntimeKeys.has(unitKey)) {
      diagnostics.push(
        createImportDiagnostic(
          "testcenter_xml_state_condition_unit_reference_invalid",
          `Original Testcenter booklet '${sourceFileName}' contains adaptive ${xmlElementLocalName(variableSource)} source '${variableSource.getAttribute("of")?.trim() || "unknown"}' whose Unit runtime key '${unitKey}' is not declared in Units.`
        )
      );
    }
  }
}

function validateRuntimeKeys(
  units: XmlElement | undefined,
  unitEntries: readonly XmlElement[],
  { sourceFileName, diagnostics }: ElementChecks
): void {
  const testletEntries = units ? xmlDescendantsNamed(units, "Testlet") : [];
  for (const testlet of testletEntries) {
    const testletKey = testlet.getAttribute("id")?.trim() ?? "";
    if (!testletKey) {
      diagnostics.push(
        createImportDiagnostic(
          "testcenter_xml_testlet_id_missing",
          `Original Testcenter booklet '${sourceFileName}' contains a Testlet without an id.`
        )
      );
    }
    const restrictions = xmlChildrenNamed(testlet, "Restrictions");
    if (restrictions.length > 1) {
      diagnostics.push(
        createImportDiagnostic(
          "testcenter_xml_testlet_restrictions_invalid",
          `Original Testcenter booklet '${sourceFileName}' contains multiple Restrictions blocks for Testlet '${testletKey || "unknown"}'.`
        )
      );
    }
    const restriction = restrictions[0];
    if (!restriction) {
      continue;
    }
  }
  diagnostics.push(
    ...validateUniqueTestcenterXmlValues(
      unitEntries.map(unit => {
        const id = unit.getAttribute("id")?.trim() ?? "";
        const alias = unit.getAttribute("alias")?.trim() ?? "";
        return { value: alias || id, label: "unit runtime key" };
      }),
      "testcenter_xml_unit_key_duplicate",
      sourceFileName
    ),
    ...validateUniqueTestcenterXmlValues(
      testletEntries.map(testlet => ({
        value: testlet.getAttribute("id")?.trim() ?? "",
        label: "testlet id"
      })),
      "testcenter_xml_testlet_id_duplicate",
      sourceFileName
    )
  );
}

export function validateUnits(
  root: XmlElement,
  units: XmlElement | undefined,
  { stateOptions, stateEntries }: ReturnType<typeof validateStates>,
  features: BookletFeatures,
  checks: ElementChecks
): void {
  validateTree(root, units, stateOptions, features, checks);
  const { unitRuntimeKeys, unitEntries } = readUnits(units, checks);
  validateStateReferences(stateEntries, unitRuntimeKeys, checks);
  validateRuntimeKeys(units, unitEntries, checks);
}
