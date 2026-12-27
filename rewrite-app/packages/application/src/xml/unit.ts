import type { Element as XmlElement } from "@xmldom/xmldom";
import type { ImportJobDiagnostic } from "@testcenter-rewrite-app/domain";
import type { XmlValidationWithMetadata } from "./validation-input.js";
import { createImportDiagnostic } from "./../import-diagnostic.js";
import {
  xmlChildElements,
  xmlChildrenNamed,
  xmlElementDirectText,
  xmlElementLocalName,
  xmlElementText,
  xmlUnsupportedAttributeNames
} from "./elements.js";
import { parseTestcenterSchemaVersion, testcenterSchemaVersionSupports } from "./schema-version.js";
import { validateUniqueTestcenterXmlValues } from "./unique-values.js";
import {
  isTestcenterXmlDateTime,
  isTestcenterXmlId,
  parseTestcenterXmlBoolean,
  testcenterXmlSchemaVariableFormatPattern
} from "./values.js";

function unitFeatures(schemaLocation: string) {
  const schemaVersion = parseTestcenterSchemaVersion(schemaLocation);
  const unitSchemaSupports = (
    major: number,
    minor: number,
    patch = 0
  ): boolean =>
    testcenterSchemaVersionSupports(schemaVersion, major, minor, patch);
  const supportsTranscriptAndReference = unitSchemaSupports(14, 9);
  const supportsExtendedVariableIds = unitSchemaSupports(14, 10);
  const supportsVariablesRef = unitSchemaSupports(14, 10);
  const supportsVariablePage = unitSchemaSupports(14, 10);
  const supportsValuePositionLabels = unitSchemaSupports(15, 1, 6);
  const supportsVariableAlias = unitSchemaSupports(15, 3);
  const supportsJsonVariableTypes = unitSchemaSupports(15, 5);
  const unitNotesMetadata = schemaVersion !== null && unitSchemaSupports(17, 6)
    ? ["UnitCommentsRef", "UnitRichNotesRef"]
    : [];
  return {
    schemaVersion,
    supportsTranscriptAndReference,
    supportsExtendedVariableIds,
    supportsVariablesRef,
    supportsVariablePage,
    supportsValuePositionLabels,
    supportsVariableAlias,
    supportsJsonVariableTypes,
    unitNotesMetadata
  };
}

type UnitFeatures = ReturnType<typeof unitFeatures>;
type UnitVariable = { element: XmlElement; id: string };

function createElementChecks(sourceFileName: string, diagnostics: ImportJobDiagnostic[]) {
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
          "testcenter_xml_unit_attribute_invalid",
          `Original Testcenter unit '${sourceFileName}' contains unsupported attribute '${attributeName}' on ${context}.`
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
          "testcenter_xml_unit_simple_content_invalid",
          `Original Testcenter unit '${sourceFileName}' contains nested element '${xmlElementLocalName(nestedChildren[0])}' in text-only ${context}.`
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
          "testcenter_xml_unit_element_content_invalid",
          `Original Testcenter unit '${sourceFileName}' contains character data in element-only ${context}.`
        )
      );
    }
  };
  return { sourceFileName, diagnostics, validateAttributes, validateSimpleContent, validateElementOnlyContent };
}

type ElementChecks = ReturnType<typeof createElementChecks>;

function validateMetadata(
  { root, metadata }: XmlValidationWithMetadata,
  { supportsTranscriptAndReference, schemaVersion }: UnitFeatures,
  {
    sourceFileName,
    diagnostics,
    validateAttributes,
    validateSimpleContent,
    validateElementOnlyContent
  }: ElementChecks
): void {
  validateElementOnlyContent(root, "Unit");
  if (metadata && !xmlElementText(xmlChildrenNamed(metadata, "Id")[0])) {
    diagnostics.push(
      createImportDiagnostic(
        "testcenter_xml_metadata_id_missing",
        `Original Testcenter unit '${sourceFileName}' requires Metadata/Id.`
      )
    );
  }
  if (metadata && xmlChildrenNamed(metadata, "Label").length === 0) {
    diagnostics.push(
      createImportDiagnostic(
        "testcenter_xml_metadata_label_missing",
        `Original Testcenter unit '${sourceFileName}' requires Metadata/Label.`
      )
    );
  }
  const metadataContainers = xmlChildrenNamed(root, "Metadata");
  for (const metadataContainer of metadataContainers) {
    validateElementOnlyContent(metadataContainer, "Metadata");
    validateAttributes(metadataContainer, ["lastChange"], "Metadata");
    const metadataChildRanks = new Map([
      ["Id", 0],
      ["Label", 1],
      ["Description", 2],
      ...(supportsTranscriptAndReference
        ? ([
            ["Transcript", 3],
            ["Reference", 4]
          ] as Array<[string, number]>)
        : []),
      ["Lastchange", 5]
    ]);
    let previousMetadataChildRank = -1;
    for (const child of xmlChildElements(metadataContainer)) {
      const childName = xmlElementLocalName(child);
      const rank = metadataChildRanks.get(childName);
      if (rank === undefined) {
        diagnostics.push(
          createImportDiagnostic(
            ["Transcript", "Reference"].includes(childName)
              ? "testcenter_xml_unit_metadata_child_version_invalid"
              : "testcenter_xml_unit_metadata_child_invalid",
            ["Transcript", "Reference"].includes(childName)
              ? `Original Testcenter unit '${sourceFileName}' contains Metadata/${childName}, which is not supported by schema ${schemaVersion?.major}.${schemaVersion?.minor}.`
              : `Original Testcenter unit '${sourceFileName}' contains unsupported Metadata child '${childName}'.`
          )
        );
        continue;
      }
      validateAttributes(child, [], `Metadata/${childName}`);
      validateSimpleContent(child, `Metadata/${childName}`);
      if (rank < previousMetadataChildRank) {
        diagnostics.push(
          createImportDiagnostic(
            "testcenter_xml_unit_metadata_sequence_invalid",
            `Original Testcenter unit '${sourceFileName}' contains Metadata children outside schema order.`
          )
        );
        break;
      }
      previousMetadataChildRank = rank;
      if (
        childName === "Lastchange" &&
        !isTestcenterXmlDateTime(xmlElementText(child))
      ) {
        diagnostics.push(
          createImportDiagnostic(
            "testcenter_xml_unit_last_change_invalid",
            `Original Testcenter unit '${sourceFileName}' contains invalid Metadata/Lastchange '${xmlElementText(child)}'.`
          )
        );
      }
    }
    const optionalMetadataChildNames = [
      "Description",
      "Transcript",
      "Reference",
      "Lastchange"
    ];
    if (
      xmlChildrenNamed(metadataContainer, "Id").length !== 1 ||
      xmlChildrenNamed(metadataContainer, "Label").length !== 1 ||
      optionalMetadataChildNames.some(
        childName => xmlChildrenNamed(metadataContainer, childName).length > 1
      )
    ) {
      diagnostics.push(
        createImportDiagnostic(
          "testcenter_xml_unit_metadata_cardinality_invalid",
          `Original Testcenter unit '${sourceFileName}' requires one Metadata/Id, one Metadata/Label, and at most one optional Metadata field of each supported type.`
        )
      );
    }
  }
}

function validateDefinitions(
  root: XmlElement,
  { sourceFileName, diagnostics, validateAttributes, validateSimpleContent }: ElementChecks
): XmlElement[] {
  const definitions = [
    ...xmlChildrenNamed(root, "Definition"),
    ...xmlChildrenNamed(root, "DefinitionRef")
  ];
  if (definitions.length !== 1 || !definitions[0]?.getAttribute("player")?.trim()) {
    diagnostics.push(
      createImportDiagnostic(
        "testcenter_xml_definition_invalid",
        `Original Testcenter unit '${sourceFileName}' requires exactly one Definition or DefinitionRef with a player attribute.`
      )
    );
  }
  for (const definition of definitions) {
    validateAttributes(
      definition,
      ["player", "editor", "type", "lastChange"],
      xmlElementLocalName(definition)
    );
    validateSimpleContent(definition, xmlElementLocalName(definition));
  }
  return definitions;
}

function validateUnitChildren(
  root: XmlElement,
  { supportsVariablesRef, unitNotesMetadata, schemaVersion }: UnitFeatures,
  { sourceFileName, diagnostics, validateAttributes, validateSimpleContent }: ElementChecks
): void {
  const allowedUnitChildren = new Set([
    "Metadata",
    "Definition",
    "DefinitionRef",
    "CodingSchemeRef",
    "Dependencies",
    "BaseVariables",
    "DerivedVariables"
  ]);
  if (supportsVariablesRef) {
    allowedUnitChildren.add("VariablesRef");
  }
  for (const childName of unitNotesMetadata) {
    allowedUnitChildren.add(childName);
    for (const child of xmlChildrenNamed(root, childName)) {
      validateAttributes(child, [], childName);
      validateSimpleContent(child, childName);
    }
  }
  for (const child of xmlChildElements(root)) {
    const childName = xmlElementLocalName(child);
    if (!allowedUnitChildren.has(childName)) {
      diagnostics.push(
        createImportDiagnostic(
          childName === "VariablesRef"
            ? "testcenter_xml_unit_child_version_invalid"
            : "testcenter_xml_unit_child_invalid",
          childName === "VariablesRef"
            ? `Original Testcenter unit '${sourceFileName}' contains VariablesRef, which is not supported by schema ${schemaVersion?.major}.${schemaVersion?.minor}.`
            : `Original Testcenter unit '${sourceFileName}' contains unsupported direct child '${childName}'.`
        )
      );
    }
  }
  for (const childName of [
    "Metadata",
    "CodingSchemeRef",
    "Dependencies",
    "VariablesRef",
    "BaseVariables",
    "DerivedVariables",
    ...unitNotesMetadata
  ]) {
    if (xmlChildrenNamed(root, childName).length > 1) {
      diagnostics.push(
        createImportDiagnostic(
          "testcenter_xml_unit_child_cardinality_invalid",
          `Original Testcenter unit '${sourceFileName}' contains multiple ${childName} elements.`
        )
      );
    }
  }
}

function validateReferences(
  { root, metadata }: XmlValidationWithMetadata,
  definitions: readonly XmlElement[],
  { sourceFileName, diagnostics, validateAttributes, validateSimpleContent }: ElementChecks
): void {
  const validateLastChange = (
    element: XmlElement | undefined,
    label: string
  ): void => {
    const lastChange = element?.getAttribute("lastChange");
    if (lastChange !== null && lastChange !== undefined && !isTestcenterXmlDateTime(lastChange)) {
      diagnostics.push(
        createImportDiagnostic(
          "testcenter_xml_unit_last_change_invalid",
          `Original Testcenter unit '${sourceFileName}' contains invalid ${label} lastChange '${lastChange}'.`
        )
      );
    }
  };
  validateLastChange(metadata, "Metadata");
  validateLastChange(definitions[0], xmlElementLocalName(definitions[0] ?? root));

  const codingSchemeReference = xmlChildrenNamed(root, "CodingSchemeRef")[0];
  if (codingSchemeReference) {
    validateAttributes(
      codingSchemeReference,
      ["schemer", "schemeType", "lastChange"],
      "CodingSchemeRef"
    );
    validateSimpleContent(codingSchemeReference, "CodingSchemeRef");
    if (!codingSchemeReference.getAttribute("schemer")?.trim()) {
      diagnostics.push(
        createImportDiagnostic(
          "testcenter_xml_coding_scheme_schemer_missing",
          `Original Testcenter unit '${sourceFileName}' requires CodingSchemeRef/@schemer.`
        )
      );
    }
    validateLastChange(codingSchemeReference, "CodingSchemeRef");
  }
  const variablesReference = xmlChildrenNamed(root, "VariablesRef")[0];
  if (variablesReference) {
    validateAttributes(variablesReference, ["lastChange"], "VariablesRef");
    validateSimpleContent(variablesReference, "VariablesRef");
  }
  validateLastChange(variablesReference, "VariablesRef");
  if (variablesReference && !xmlElementText(variablesReference)) {
    diagnostics.push(
      createImportDiagnostic(
        "source_document_variables_reference_invalid",
        `Original Testcenter unit '${sourceFileName}' contains a VariablesRef without a resource path.`
      )
    );
  }
}

function validateDependencies(
  root: XmlElement,
  {
    sourceFileName,
    diagnostics,
    validateAttributes,
    validateSimpleContent,
    validateElementOnlyContent
  }: ElementChecks
): void {
  const dependencies = xmlChildrenNamed(root, "Dependencies")[0];
  if (dependencies) {
    validateElementOnlyContent(dependencies, "Dependencies");
    validateAttributes(dependencies, [], "Dependencies");
  }
  for (const dependency of dependencies ? xmlChildElements(dependencies) : []) {
    const dependencyName = xmlElementLocalName(dependency);
    if (!["File", "file", "Service"].includes(dependencyName)) {
      diagnostics.push(
        createImportDiagnostic(
          "testcenter_xml_dependency_element_invalid",
          `Original Testcenter unit '${sourceFileName}' contains unsupported dependency element '${dependencyName}'.`
        )
      );
      continue;
    }
    validateAttributes(dependency, ["for"], dependencyName);
    validateSimpleContent(dependency, dependencyName);
    const target = dependency.getAttribute("for");
    if (
      target !== null &&
      !["player", "editor", "schemer", "coder"].includes(target)
    ) {
      diagnostics.push(
        createImportDiagnostic(
          "testcenter_xml_dependency_target_invalid",
          `Original Testcenter unit '${sourceFileName}' contains invalid dependency target '${target}'.`
        )
      );
    }
  }
}

function readVariables(
  root: XmlElement,
  { supportsExtendedVariableIds, supportsJsonVariableTypes }: UnitFeatures,
  { sourceFileName, diagnostics, validateAttributes, validateElementOnlyContent }: ElementChecks
) {
const variableContainers = [
  ...xmlChildrenNamed(root, "BaseVariables"),
  ...xmlChildrenNamed(root, "DerivedVariables")
];
for (const container of variableContainers) {
  validateElementOnlyContent(
    container,
    xmlElementLocalName(container)
  );
  validateAttributes(container, [], xmlElementLocalName(container));
  for (const child of xmlChildElements(container)) {
    if (xmlElementLocalName(child) !== "Variable") {
      diagnostics.push(
        createImportDiagnostic(
          "testcenter_xml_variable_container_child_invalid",
          `Original Testcenter unit '${sourceFileName}' contains unsupported ${xmlElementLocalName(container)} child '${xmlElementLocalName(child)}'.`
        )
      );
    }
  }
}
const variables = variableContainers
  .flatMap(container => xmlChildrenNamed(container, "Variable"))
  .map(element => {
    const authoredId = element.getAttribute("id") ?? "";
    // Before 14.10, xs:ID collapses XML whitespace before length and uniqueness checks.
    const id = supportsExtendedVariableIds
      ? authoredId
      : authoredId.replace(/[\t\n\r ]+/gu, " ").replace(/^ | $/gu, "");
    return { element, id };
  });
const variableTypes = new Set([
  "string",
  "integer",
  "number",
  "boolean",
  "attachment"
]);
if (supportsJsonVariableTypes) {
  variableTypes.add("json");
  variableTypes.add("no-value");
}
const maximumVariableIdLength = supportsExtendedVariableIds ? 50 : 20;
  return { variables, maximumVariableIdLength, variableTypes };
}

function validateVariableAttributes(
  { element: variable, id: variableId }: UnitVariable,
  { supportsVariablePage, supportsVariableAlias, supportsExtendedVariableIds, schemaVersion }: UnitFeatures,
  { maximumVariableIdLength, variableTypes }: ReturnType<typeof readVariables>,
  { sourceFileName, diagnostics, validateAttributes, validateElementOnlyContent }: ElementChecks
): void {
  validateElementOnlyContent(
    variable,
    `Variable '${variableId || "unknown"}'`
  );
  validateAttributes(
    variable,
    [
      "id",
      "type",
      "format",
      "multiple",
      "nullable",
      ...(supportsVariablePage ? ["page"] : []),
      ...(supportsVariableAlias ? ["alias"] : [])
    ],
    `Variable '${variableId || "unknown"}'`
  );
  if (
    !variableId.trim() ||
    [...variableId].length > maximumVariableIdLength ||
    (!supportsExtendedVariableIds && !isTestcenterXmlId(variableId))
  ) {
    diagnostics.push(
      createImportDiagnostic(
        "testcenter_xml_variable_id_invalid",
        `Original Testcenter unit '${sourceFileName}' contains a Variable with an id outside the 1–${maximumVariableIdLength} character range for its schema.`
      )
    );
  }
  const variableType = variable.getAttribute("type") ?? "";
  if (!variableTypes.has(variableType)) {
    diagnostics.push(
      createImportDiagnostic(
        "testcenter_xml_variable_type_invalid",
        `Original Testcenter unit '${sourceFileName}' contains invalid Variable type '${variableType || "missing"}' for '${variableId || "unknown"}'.`
      )
    );
  }
  const format = variable.getAttribute("format");
  if (
    format !== null &&
    !testcenterXmlSchemaVariableFormatPattern.test(format)
  ) {
    diagnostics.push(
      createImportDiagnostic(
        "testcenter_xml_variable_format_invalid",
        `Original Testcenter unit '${sourceFileName}' contains invalid Variable format '${format}' for '${variableId || "unknown"}'.`
      )
    );
  }
  for (const booleanAttribute of ["multiple", "nullable"]) {
    const value = variable.getAttribute(booleanAttribute);
    if (value !== null && parseTestcenterXmlBoolean(value) === null) {
      diagnostics.push(
        createImportDiagnostic(
          "testcenter_xml_variable_boolean_invalid",
          `Original Testcenter unit '${sourceFileName}' contains invalid Variable ${booleanAttribute} value '${value}' for '${variableId || "unknown"}'.`
        )
      );
    }
  }
  const page = variable.getAttribute("page");
  if (page !== null && !supportsVariablePage) {
    diagnostics.push(
      createImportDiagnostic(
        "testcenter_xml_variable_attribute_version_invalid",
        `Original Testcenter unit '${sourceFileName}' contains Variable/@page for '${variableId || "unknown"}', which is not supported by schema ${schemaVersion?.major}.${schemaVersion?.minor}.`
      )
    );
  } else if (page !== null && !/^[0-9A-Za-z_]*$/.test(page)) {
    diagnostics.push(
      createImportDiagnostic(
        "testcenter_xml_variable_page_invalid",
        `Original Testcenter unit '${sourceFileName}' contains invalid Variable page '${page}' for '${variableId || "unknown"}'.`
      )
    );
  }
  if (variable.getAttribute("alias") !== null && !supportsVariableAlias) {
    diagnostics.push(
      createImportDiagnostic(
        "testcenter_xml_variable_attribute_version_invalid",
        `Original Testcenter unit '${sourceFileName}' contains Variable/@alias for '${variableId || "unknown"}', which is not supported by schema ${schemaVersion?.major}.${schemaVersion?.minor}.`
      )
    );
  }
}

function validateVariableChildren(
  { element: variable, id: variableId }: UnitVariable,
  { schemaVersion, supportsValuePositionLabels }: UnitFeatures,
  { sourceFileName, diagnostics }: ElementChecks
) {
  const valuesElements = xmlChildrenNamed(variable, "Values");
  const positionLabelElements = xmlChildrenNamed(
    variable,
    "ValuePositionLabels"
  );
  if (valuesElements.length > 1 || positionLabelElements.length > 1) {
    diagnostics.push(
      createImportDiagnostic(
        "testcenter_xml_variable_children_invalid",
        `Original Testcenter unit '${sourceFileName}' contains repeated Variable value metadata for '${variableId || "unknown"}'.`
      )
    );
  }
  const variableChildren = xmlChildElements(variable);
  const allowedVariableChildren = new Set(["Values"]);
  if (supportsValuePositionLabels) {
    allowedVariableChildren.add("ValuePositionLabels");
  }
  let previousVariableChildRank = -1;
  for (const child of variableChildren) {
    const childName = xmlElementLocalName(child);
    if (!allowedVariableChildren.has(childName)) {
      diagnostics.push(
        createImportDiagnostic(
          childName === "ValuePositionLabels"
            ? "testcenter_xml_variable_child_version_invalid"
            : "testcenter_xml_variable_child_invalid",
          childName === "ValuePositionLabels"
            ? `Original Testcenter unit '${sourceFileName}' contains ValuePositionLabels for '${variableId || "unknown"}', which is not supported by schema ${schemaVersion?.major}.${schemaVersion?.minor}.`
            : `Original Testcenter unit '${sourceFileName}' contains unsupported Variable child '${childName}' for '${variableId || "unknown"}'.`
        )
      );
      continue;
    }
    const rank = childName === "Values" ? 0 : 1;
    if (rank < previousVariableChildRank) {
      diagnostics.push(
        createImportDiagnostic(
          "testcenter_xml_variable_children_invalid",
          `Original Testcenter unit '${sourceFileName}' contains Variable value metadata outside schema order for '${variableId || "unknown"}'.`
        )
      );
      break;
    }
    previousVariableChildRank = rank;
  }
  const complete = valuesElements[0]?.getAttribute("complete");
  if (complete !== null && complete !== undefined && parseTestcenterXmlBoolean(complete) === null) {
    diagnostics.push(
      createImportDiagnostic(
        "testcenter_xml_variable_values_complete_invalid",
        `Original Testcenter unit '${sourceFileName}' contains invalid Values/@complete '${complete}' for '${variableId || "unknown"}'.`
      )
    );
  }
  return { valuesElements, positionLabelElements };
}

function validateValues(
  valuesElements: readonly XmlElement[],
  variableId: string,
  { sourceFileName, diagnostics, validateAttributes, validateElementOnlyContent }: ElementChecks
): void {
  for (const values of valuesElements) {
    validateElementOnlyContent(
      values,
      `Values for '${variableId || "unknown"}'`
    );
    validateAttributes(values, ["complete"], `Values for '${variableId || "unknown"}'`);
    const valueElements = xmlChildElements(values);
    if (
      valueElements.length === 0 ||
      valueElements.some(value => xmlElementLocalName(value) !== "Value")
    ) {
      diagnostics.push(
        createImportDiagnostic(
          "testcenter_xml_variable_value_structure_invalid",
          `Original Testcenter unit '${sourceFileName}' contains invalid Values children for '${variableId || "unknown"}'.`
        )
      );
    }
    for (const value of valueElements.filter(
      item => xmlElementLocalName(item) === "Value"
    )) {
      validateElementOnlyContent(
        value,
        `Value for '${variableId || "unknown"}'`
      );
      validateAttributes(value, [], `Value for '${variableId || "unknown"}'`);
      const valueChildElements = xmlChildElements(value);
      const valueChildren = valueChildElements.map(xmlElementLocalName);
      if (
        valueChildren.length !== 2 ||
        valueChildren[0] !== "label" ||
        valueChildren[1] !== "value"
      ) {
        diagnostics.push(
          createImportDiagnostic(
            "testcenter_xml_variable_value_structure_invalid",
            `Original Testcenter unit '${sourceFileName}' contains a Value without the required label/value sequence for '${variableId || "unknown"}'.`
          )
        );
      }
    }
  }
}

function validatePositionLabels(
  positionLabelElements: readonly XmlElement[],
  variableId: string,
  { sourceFileName, diagnostics, validateAttributes, validateElementOnlyContent }: ElementChecks
): void {
  for (const positionLabels of positionLabelElements) {
    validateElementOnlyContent(
      positionLabels,
      `ValuePositionLabels for '${variableId || "unknown"}'`
    );
    validateAttributes(
      positionLabels,
      [],
      `ValuePositionLabels for '${variableId || "unknown"}'`
    );
    const labelChildren = xmlChildElements(positionLabels);
    if (
      labelChildren.length === 0 ||
      labelChildren.some(
        label => xmlElementLocalName(label) !== "ValuePositionLabel"
      )
    ) {
      diagnostics.push(
        createImportDiagnostic(
          "testcenter_xml_variable_value_structure_invalid",
          `Original Testcenter unit '${sourceFileName}' contains invalid ValuePositionLabels children for '${variableId || "unknown"}'.`
        )
      );
    }
  }
}

function validateVariableIds(
  variables: readonly UnitVariable[],
  metadataId: string,
  { supportsExtendedVariableIds }: UnitFeatures,
  { sourceFileName, diagnostics }: ElementChecks
): void {
  diagnostics.push(
    ...validateUniqueTestcenterXmlValues(
      variables.map(({ id }) => ({
        value: id,
        label: "variable id"
      })),
      "testcenter_xml_variable_id_duplicate",
      sourceFileName
    )
  );
  if (
    !supportsExtendedVariableIds &&
    metadataId &&
    variables.some(({ id }) => id === metadataId)
  ) {
    diagnostics.push(
      createImportDiagnostic(
        "testcenter_xml_unit_schema_id_duplicate",
        `Original Testcenter unit '${sourceFileName}' contains Variable/@id '${metadataId}', which duplicates Metadata/Id in the document-wide XML ID space.`
      )
    );
  }
}

function validateVariables(
  { root, metadataId }: XmlValidationWithMetadata,
  features: UnitFeatures,
  checks: ElementChecks
): void {
  const group = readVariables(root, features, checks);
  for (const variable of group.variables) {
    validateVariableAttributes(variable, features, group, checks);
    const { valuesElements, positionLabelElements } = validateVariableChildren(variable, features, checks);
    validateValues(valuesElements, variable.id, checks);
    validatePositionLabels(positionLabelElements, variable.id, checks);
  }
  validateVariableIds(group.variables, metadataId, features, checks);
}

export function validateUnitDocument(input: XmlValidationWithMetadata): void {
  const features = unitFeatures(input.schemaLocation);
  const checks = createElementChecks(input.sourceFileName, input.diagnostics);
  validateMetadata(input, features, checks);
  const definitions = validateDefinitions(input.root, checks);
  validateUnitChildren(input.root, features, checks);
  validateReferences(input, definitions, checks);
  validateDependencies(input.root, checks);
  validateVariables(input, features, checks);
}
