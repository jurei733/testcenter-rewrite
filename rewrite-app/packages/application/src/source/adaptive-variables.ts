import type { Element as XmlElement } from "@xmldom/xmldom";
import { parseTestcenterXmlRoot } from "../xml/booklet-unit-references.js";
import { testcenterBookletVariableSourceNames } from "../xml/booklet/variable-sources.js";
import {
  xmlChildrenNamed,
  xmlDescendantsNamed,
  xmlElementLocalName,
  xmlElementText
} from "../xml/elements.js";

export const collectTestcenterVariableIds = (root: XmlElement): Set<string> => {
  const variableIds = new Set<string>();
  for (const containerName of ["BaseVariables", "DerivedVariables"]) {
    const containers = [
      ...(xmlElementLocalName(root) === containerName ? [root] : []),
      ...xmlDescendantsNamed(root, containerName)
    ];
    for (const container of containers) {
      for (const variable of xmlDescendantsNamed(container, "Variable")) {
        const variableId = variable.getAttribute("id")?.trim() ?? "";
        if (variableId) {
          variableIds.add(variableId);
        }
      }
    }
  }
  return variableIds;
};

export type TestcenterAdaptiveVariableReference = {
  bookletFileName: string;
  bookletId: string;
  unitRuntimeKey: string;
  unitId: string;
  variableId: string;
  sourceType: string;
};

export const collectTestcenterAdaptiveVariableReferences = (
  sourceDocument: string,
  bookletFileName: string
): TestcenterAdaptiveVariableReference[] => {
  const root = parseTestcenterXmlRoot(sourceDocument);
  if (!root || xmlElementLocalName(root) !== "Booklet") {
    return [];
  }
  const metadata = xmlChildrenNamed(root, "Metadata")[0];
  const bookletId = xmlElementText(xmlChildrenNamed(metadata ?? root, "Id")[0]);
  const units = xmlChildrenNamed(root, "Units")[0];
  const unitIdByRuntimeKey = new Map<string, string>();
  for (const unit of units ? xmlDescendantsNamed(units, "Unit") : []) {
    const unitId = unit.getAttribute("id")?.trim() ?? "";
    const unitRuntimeKey = unit.getAttribute("alias")?.trim() || unitId;
    if (unitId && unitRuntimeKey && !unitIdByRuntimeKey.has(unitRuntimeKey)) {
      unitIdByRuntimeKey.set(unitRuntimeKey, unitId);
    }
  }
  const states = xmlChildrenNamed(root, "States")[0];
  if (!states) {
    return [];
  }
  const comparisonNames = [
    "equal",
    "notEqual",
    "greaterThan",
    "lowerThan"
  ] as const;
  const belongsToExecutableCondition = (source: XmlElement): boolean => {
    let ancestor = source.parentNode;
    while (ancestor && ancestor !== states) {
      if (ancestor.nodeType === 1) {
        const ancestorElement = ancestor as XmlElement;
        if (xmlElementLocalName(ancestorElement) === "If") {
          const expression = xmlChildrenNamed(ancestorElement, "Is")[0];
          return Boolean(
            expression &&
              comparisonNames.some(
                comparisonName =>
                  expression.getAttribute(comparisonName) !== null
              )
          );
        }
      }
      ancestor = ancestor.parentNode;
    }
    return false;
  };
  return testcenterBookletVariableSourceNames.flatMap(sourceType =>
    xmlDescendantsNamed(states, sourceType)
      .filter(belongsToExecutableCondition)
      .flatMap(source => {
        const unitRuntimeKey = source.getAttribute("from")?.trim() ?? "";
        const variableId = source.getAttribute("of")?.trim() ?? "";
        const unitId = unitIdByRuntimeKey.get(unitRuntimeKey) ?? "";
        return unitRuntimeKey && variableId && unitId
          ? [{
              bookletFileName,
              bookletId,
              unitRuntimeKey,
              unitId,
              variableId,
              sourceType
            }]
          : [];
      })
  );
};
