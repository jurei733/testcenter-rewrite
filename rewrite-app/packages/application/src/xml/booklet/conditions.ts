import type { Element as XmlElement } from "@xmldom/xmldom";
import type { ImportJobDiagnostic } from "@testcenter-rewrite-app/domain";
import { createImportDiagnostic } from "../../import-diagnostic.js";
import {
  xmlChildElements,
  xmlElementDirectText,
  xmlElementLocalName,
  xmlUnsupportedAttributeNames
} from "../elements.js";
import { isTestcenterXmlFloat } from "../values.js";
import { testcenterBookletVariableSourceNames } from "./variable-sources.js";

const testcenterBookletAggregateSourceNames = [
  "Code",
  "Value",
  "Score"
] as const;

function conditionChecks(sourceFileName: string, context: string, diagnostics: ImportJobDiagnostic[]) {
  const validateAttributes = (
    element: XmlElement,
    allowedAttributeNames: readonly string[],
    elementContext: string
  ): void => {
    for (const attributeName of xmlUnsupportedAttributeNames(
      element,
      new Set(allowedAttributeNames)
    )) {
      diagnostics.push(
        createImportDiagnostic(
          "testcenter_xml_booklet_attribute_invalid",
          `Original Testcenter booklet '${sourceFileName}' contains unsupported attribute '${attributeName}' on ${elementContext} for ${context}.`
        )
      );
    }
  };
  const validateElementOnlyContent = (
    element: XmlElement,
    elementContext: string
  ): void => {
    if (xmlElementDirectText(element)) {
      diagnostics.push(
        createImportDiagnostic(
          "testcenter_xml_booklet_element_content_invalid",
          `Original Testcenter booklet '${sourceFileName}' contains character data in element-only ${elementContext} for ${context}.`
        )
      );
    }
  };
  return { sourceFileName, context, diagnostics, validateAttributes, validateElementOnlyContent };
}

type ConditionChecks = ReturnType<typeof conditionChecks>;

function readOperands(
  condition: XmlElement,
  { sourceFileName, context, diagnostics, validateAttributes, validateElementOnlyContent }: ConditionChecks
) {
  validateElementOnlyContent(condition, "If");
  validateAttributes(condition, [], "If");
  const children = xmlChildElements(condition);
  const sourceNames = [
    ...testcenterBookletVariableSourceNames,
    "Sum",
    "Median",
    "Mean",
    "Count"
  ];
  const sourceElements = children.filter(child =>
    sourceNames.includes(xmlElementLocalName(child) as typeof sourceNames[number])
  );
  const expressionElements = children.filter(
    child => xmlElementLocalName(child) === "Is"
  );
  const sourceElement = sourceElements[0];
  const expressionElement = expressionElements[0];
  if (
    children.length !== 2 ||
    sourceElements.length !== 1 ||
    expressionElements.length !== 1 ||
    children[0] !== sourceElement ||
    children[1] !== expressionElement
  ) {
    diagnostics.push(
      createImportDiagnostic(
        "testcenter_xml_state_condition_structure_invalid",
        `Original Testcenter booklet '${sourceFileName}' contains an invalid If structure for ${context}; exactly one source followed by one Is expression is required.`
      )
    );
  }
  return { sourceElement, expressionElement };
}

function checkSource(
  sourceElement: XmlElement | undefined,
  stateKey: string,
  optionKey: string,
  { sourceFileName, context, diagnostics, validateAttributes, validateElementOnlyContent }: ConditionChecks
): void {
  const validateVariableSource = (variableSource: XmlElement): void => {
    const sourceName = xmlElementLocalName(variableSource);
    validateAttributes(
      variableSource,
      sourceName === "Score" ? ["of", "from", "or"] : ["of", "from"],
      sourceName
    );
    if (xmlChildElements(variableSource).length > 0) {
      diagnostics.push(
        createImportDiagnostic(
          "testcenter_xml_state_condition_structure_invalid",
          `Original Testcenter booklet '${sourceFileName}' contains nested elements in ${sourceName} for ${context}.`
        )
      );
    }
    if (
      sourceName === "Score" &&
      (variableSource.getAttribute("of") === null ||
        variableSource.getAttribute("from") === null)
    ) {
      diagnostics.push(
        createImportDiagnostic(
          "testcenter_xml_state_condition_variable_reference_invalid",
          `Original Testcenter booklet '${sourceFileName}' contains a Score source without both 'of' and 'from' for ${context}.`
        )
      );
    }
    const defaultValue = variableSource.getAttribute("or");
    if (defaultValue !== null && !isTestcenterXmlFloat(defaultValue)) {
      diagnostics.push(
        createImportDiagnostic(
          "testcenter_xml_state_condition_number_invalid",
          `Original Testcenter booklet '${sourceFileName}' contains invalid numeric fallback '${defaultValue}' for ${context}.`
        )
      );
    }
  };

  if (sourceElement) {
    const sourceName = xmlElementLocalName(sourceElement);
    if ((testcenterBookletVariableSourceNames as readonly string[]).includes(sourceName)) {
      validateVariableSource(sourceElement);
    } else if (["Sum", "Median", "Mean"].includes(sourceName)) {
      validateElementOnlyContent(sourceElement, sourceName);
      validateAttributes(sourceElement, [], sourceName);
      const aggregateSources = xmlChildElements(sourceElement);
      const aggregateSourceNames = new Set(
        aggregateSources.map(xmlElementLocalName)
      );
      if (
        aggregateSources.length < 2 ||
        aggregateSourceNames.size !== 1 ||
        !aggregateSources.every(source =>
          (testcenterBookletAggregateSourceNames as readonly string[]).includes(
            xmlElementLocalName(source)
          )
        )
      ) {
        diagnostics.push(
          createImportDiagnostic(
            "testcenter_xml_state_condition_aggregation_invalid",
            `Original Testcenter booklet '${sourceFileName}' requires ${sourceName} in ${context} to contain at least two variable sources of one type.`
          )
        );
      }
      aggregateSources
        .filter(source =>
          (testcenterBookletAggregateSourceNames as readonly string[]).includes(
            xmlElementLocalName(source)
          )
        )
        .forEach(validateVariableSource);
    } else if (sourceName === "Count") {
      validateElementOnlyContent(sourceElement, sourceName);
      validateAttributes(sourceElement, [], sourceName);
      const nestedChildren = xmlChildElements(sourceElement);
      if (
        nestedChildren.length < 2 ||
        nestedChildren.some(child => xmlElementLocalName(child) !== "If")
      ) {
        diagnostics.push(
          createImportDiagnostic(
            "testcenter_xml_state_condition_aggregation_invalid",
            `Original Testcenter booklet '${sourceFileName}' requires Count in ${context} to contain at least two If conditions.`
          )
        );
      }
      for (const nestedCondition of nestedChildren.filter(
        child => xmlElementLocalName(child) === "If"
      )) {
        diagnostics.push(
          ...validateTestcenterBookletCondition(
            nestedCondition,
            sourceFileName,
            stateKey,
            optionKey
          )
        );
      }
    }
  }
}

function checkExpression(
  expressionElement: XmlElement | undefined,
  { sourceFileName, context, diagnostics, validateAttributes }: ConditionChecks
): void {
  if (expressionElement) {
    const comparisonNames = [
      "equal",
      "notEqual",
      "greaterThan",
      "lowerThan"
    ] as const;
    validateAttributes(expressionElement, comparisonNames, "Is");
    if (xmlChildElements(expressionElement).length > 0) {
      diagnostics.push(
        createImportDiagnostic(
          "testcenter_xml_state_condition_structure_invalid",
          `Original Testcenter booklet '${sourceFileName}' contains nested elements in Is for ${context}.`
        )
      );
    }
    // The XSD permits an attribute-free Is element, and the Original parser
    // deliberately turns it into zero executable comparisons.
    for (const comparisonName of ["greaterThan", "lowerThan"] as const) {
      const comparisonValue = expressionElement.getAttribute(comparisonName);
      if (
        comparisonValue !== null &&
        !isTestcenterXmlFloat(comparisonValue)
      ) {
        diagnostics.push(
          createImportDiagnostic(
            "testcenter_xml_state_condition_number_invalid",
            `Original Testcenter booklet '${sourceFileName}' contains invalid numeric comparison '${comparisonValue}' for ${context}.`
          )
        );
      }
    }
  }
}

export const validateTestcenterBookletCondition = (
  condition: XmlElement,
  sourceFileName: string,
  stateKey: string,
  optionKey: string
): ImportJobDiagnostic[] => {
  const diagnostics: ImportJobDiagnostic[] = [];
  const context = `Option '${optionKey || "unknown"}' in State '${stateKey || "unknown"}'`;
  const checks = conditionChecks(sourceFileName, context, diagnostics);
  const { sourceElement, expressionElement } = readOperands(condition, checks);
  checkSource(sourceElement, stateKey, optionKey, checks);
  checkExpression(expressionElement, checks);
  return diagnostics;
};
