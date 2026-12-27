import type { Element as XmlElement } from "@xmldom/xmldom";
import { createImportDiagnostic } from "../../import-diagnostic.js";
import { xmlChildElements, xmlChildrenNamed, xmlElementLocalName } from "../elements.js";
import {
  isPositiveTestcenterXmlNumber,
  isTestcenterXmlInteger,
  parseTestcenterXmlBoolean
} from "../values.js";
import type { ElementChecks, BookletFeatures } from "./checks.js";

function validateOrder(
  restriction: XmlElement,
  context: string,
  isRoot: boolean,
  { supportsAdaptiveBookletStates }: BookletFeatures,
  { sourceFileName, diagnostics, validateAttributes, validateElementOnlyContent }: ElementChecks
): void {
  validateElementOnlyContent(restriction, `Restrictions for ${context}`);
  validateAttributes(restriction, [], `Restrictions for ${context}`);
  const allowedChildNames = isRoot
    ? ["TimeMax", "DenyNavigationOnIncomplete"]
    : [
        "CodeToEnter",
        "TimeMax",
        ...(supportsAdaptiveBookletStates ? ["Show"] : []),
        "DenyNavigationOnIncomplete",
        ...(supportsAdaptiveBookletStates ? ["LockAfterLeaving"] : [])
      ];
  const childRanks = new Map(
    allowedChildNames.map((childName, index) => [childName, index])
  );
  const children = xmlChildElements(restriction);
  let previousRank = -1;
  for (const child of children) {
    const childName = xmlElementLocalName(child);
    const rank = childRanks.get(childName);
    if (rank === undefined) {
      diagnostics.push(
        createImportDiagnostic(
          "testcenter_xml_testlet_restrictions_structure_invalid",
          `Original Testcenter booklet '${sourceFileName}' contains unsupported restriction '${childName}' for ${context}.`
        )
      );
      continue;
    }
    if (!isRoot && rank < previousRank) {
      diagnostics.push(
        createImportDiagnostic(
          "testcenter_xml_testlet_restrictions_structure_invalid",
          `Original Testcenter booklet '${sourceFileName}' contains restrictions outside schema order for ${context}.`
        )
      );
    }
    previousRank = Math.max(previousRank, rank);
  }
  for (const childName of allowedChildNames.filter(
    childName => childName !== "Show"
  )) {
    if (xmlChildrenNamed(restriction, childName).length > 1) {
      diagnostics.push(
        createImportDiagnostic(
          "testcenter_xml_testlet_restrictions_structure_invalid",
          `Original Testcenter booklet '${sourceFileName}' contains multiple ${childName} restrictions for ${context}.`
        )
      );
    }
  }
}

function validateAccess(
  restriction: XmlElement,
  context: string,
  stateOptions: ReadonlyMap<string, ReadonlySet<string>>,
  {
    sourceFileName,
    diagnostics,
    validateAttributes,
    validateSimpleContent,
    validateElementOnlyContent
  }: ElementChecks
): void {
  for (const codeToEnter of xmlChildrenNamed(restriction, "CodeToEnter")) {
    validateAttributes(codeToEnter, ["code"], `CodeToEnter for ${context}`);
    validateSimpleContent(codeToEnter, `CodeToEnter for ${context}`);
  }
  for (const show of xmlChildrenNamed(restriction, "Show")) {
    validateAttributes(show, ["if", "is"], `Show for ${context}`);
    validateSimpleContent(show, `Show for ${context}`);
    validateElementOnlyContent(show, `Show for ${context}`);
    const stateKey = show.getAttribute("if")?.trim() ?? "";
    const optionKey = show.getAttribute("is")?.trim() ?? "";
    if (!stateKey || !stateOptions.has(stateKey)) {
      diagnostics.push(
        createImportDiagnostic(
          "testcenter_xml_show_state_invalid",
          `Original Testcenter booklet '${sourceFileName}' contains Show state reference '${stateKey || "missing"}' for ${context}, but that State is not defined.`
        )
      );
      continue;
    }
    if (!optionKey || !stateOptions.get(stateKey)?.has(optionKey)) {
      diagnostics.push(
        createImportDiagnostic(
          "testcenter_xml_show_option_invalid",
          `Original Testcenter booklet '${sourceFileName}' contains Show option reference '${optionKey || "missing"}' for State '${stateKey}' and ${context}, but that Option is not defined.`
        )
      );
    }
  }
}

function validateTime(
  restriction: XmlElement,
  context: string,
  { supportsTimeMaxLeave, supportsFractionalTimeMax, supportsAllowedTimeMaxLeave }: BookletFeatures,
  {
    sourceFileName,
    diagnostics,
    validateAttributes,
    validateSimpleContent,
    validateElementOnlyContent
  }: ElementChecks
): void {
  for (const timeMax of xmlChildrenNamed(restriction, "TimeMax")) {
    validateElementOnlyContent(timeMax, `TimeMax for ${context}`);
    validateAttributes(
      timeMax,
      supportsTimeMaxLeave ? ["minutes", "leave"] : ["minutes"],
      `TimeMax for ${context}`
    );
    validateSimpleContent(timeMax, `TimeMax for ${context}`);
    const minutes = timeMax.getAttribute("minutes");
    const leave = timeMax.getAttribute("leave");
    const validMinutes =
      minutes === null ||
      (supportsFractionalTimeMax
        ? isPositiveTestcenterXmlNumber(minutes)
        : isTestcenterXmlInteger(minutes) && Number(minutes) > 0);
    if (!validMinutes) {
      diagnostics.push(
        createImportDiagnostic(
          "testcenter_xml_time_max_invalid",
          `Original Testcenter booklet '${sourceFileName}' contains invalid TimeMax minutes '${minutes}' for ${context}.`
        )
      );
    }
    if (
      leave !== null &&
      supportsTimeMaxLeave &&
      !(supportsAllowedTimeMaxLeave
        ? ["forbidden", "confirm", "allowed"]
        : ["forbidden", "confirm"]
      ).includes(leave)
    ) {
      diagnostics.push(
        createImportDiagnostic(
          "testcenter_xml_time_max_leave_invalid",
          `Original Testcenter booklet '${sourceFileName}' contains invalid TimeMax leave policy '${leave}' for ${context}.`
        )
      );
    }
  }
}

function validateNavigation(
  restriction: XmlElement,
  context: string,
  {
    sourceFileName,
    diagnostics,
    validateAttributes,
    validateSimpleContent,
    validateElementOnlyContent
  }: ElementChecks
): void {
  for (const denyNavigation of xmlChildrenNamed(
    restriction,
    "DenyNavigationOnIncomplete"
  )) {
    validateAttributes(
      denyNavigation,
      ["presentation", "response"],
      `DenyNavigationOnIncomplete for ${context}`
    );
    validateSimpleContent(
      denyNavigation,
      `DenyNavigationOnIncomplete for ${context}`
    );
    for (const attributeName of ["presentation", "response"] as const) {
      const value = denyNavigation.getAttribute(attributeName);
      if (value !== null && !["ON", "OFF", "ALWAYS"].includes(value)) {
        diagnostics.push(
          createImportDiagnostic(
            "testcenter_xml_navigation_restriction_invalid",
            `Original Testcenter booklet '${sourceFileName}' contains invalid ${attributeName} completion policy '${value}' for ${context}.`
          )
        );
      }
    }
  }
  for (const lockAfterLeaving of xmlChildrenNamed(
    restriction,
    "LockAfterLeaving"
  )) {
    validateElementOnlyContent(
      lockAfterLeaving,
      `LockAfterLeaving for ${context}`
    );
    validateAttributes(
      lockAfterLeaving,
      ["confirm", "scope"],
      `LockAfterLeaving for ${context}`
    );
    validateSimpleContent(lockAfterLeaving, `LockAfterLeaving for ${context}`);
    const confirm = lockAfterLeaving.getAttribute("confirm");
    const scope = lockAfterLeaving.getAttribute("scope");
    if (confirm !== null && parseTestcenterXmlBoolean(confirm) === null) {
      diagnostics.push(
        createImportDiagnostic(
          "testcenter_xml_lock_after_leaving_confirm_invalid",
          `Original Testcenter booklet '${sourceFileName}' contains invalid LockAfterLeaving confirm value '${confirm}' for ${context}.`
        )
      );
    }
    if (scope !== null && !["unit", "testlet"].includes(scope)) {
      diagnostics.push(
        createImportDiagnostic(
          "testcenter_xml_lock_after_leaving_scope_invalid",
          `Original Testcenter booklet '${sourceFileName}' contains invalid LockAfterLeaving scope '${scope}' for ${context}.`
        )
      );
    }
  }
}

export function validateRestrictions(
  restriction: XmlElement,
  context: string,
  isRoot: boolean,
  stateOptions: ReadonlyMap<string, ReadonlySet<string>>,
  features: BookletFeatures,
  checks: ElementChecks
): void {
  validateOrder(restriction, context, isRoot, features, checks);
  validateAccess(restriction, context, stateOptions, checks);
  validateTime(restriction, context, features, checks);
  validateNavigation(restriction, context, checks);
}
