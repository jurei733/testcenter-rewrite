import type {
  BookletLeaveRestriction,
  BookletRootRestrictions,
  BookletStateCondition,
  BookletStateVariableSource,
  SourcePackageBookletStateEntry,
  SourcePackageTestletEntry
} from "@testcenter-rewrite-app/domain";
import { DOMParser } from "@xmldom/xmldom";
import type { Document as XmlDocument, Element as XmlElement } from "@xmldom/xmldom";
import { toDisplayLabel } from "../source/content-normalization.js";
import type { XmlSchemaProfile } from "../original-xml-schema.js";
import {
  xmlChildElements,
  xmlChildrenNamed,
  xmlDescendantsNamed,
  xmlElementDirectText,
  xmlElementLocalName,
  xmlElementText
} from "./elements.js";
import { parseTestcenterXmlBoolean } from "./values.js";

type XmlBookletHierarchy = {
  customTexts: Record<string, string>;
  rootRestrictions?: BookletRootRestrictions;
  stateEntries: SourcePackageBookletStateEntry[];
  testletEntries: SourcePackageTestletEntry[];
  unitTestletPaths: Map<string, string[]>;
};

export type XmlBookletDetails = {
  hierarchies: Map<string, XmlBookletHierarchy>;
  originalBookletDisplayLabel?: string;
};

export const collectXmlBookletDetails = (
  sourceDocument: string,
  profile: XmlSchemaProfile
): XmlBookletDetails => {
  const hierarchies = new Map<string, XmlBookletHierarchy>();
  let document: XmlDocument | null = null;
  try {
    document = new DOMParser({
      onError() {
        // Package payloads can contain non-XML resource files. They are ignored here
        // and validated by their own import path instead of leaking parser diagnostics.
      }
    }).parseFromString(sourceDocument, "application/xml");
  } catch {
    return { hierarchies };
  }
  const root = document?.documentElement;
  if (!root) {
    return { hierarchies };
  }
  const bookletElements = [
    ...(xmlElementLocalName(root).toLowerCase() === "booklet" ? [root] : []),
    ...xmlDescendantsNamed(root, "Booklet")
  ];

  let originalBookletDisplayLabel: string | undefined;
  for (const booklet of bookletElements) {
    const metadata = xmlChildrenNamed(booklet, "Metadata")[0];
    if (profile === "original-19" && booklet === root && root.nodeName === "Booklet" && !root.namespaceURI && metadata) {
      const label = xmlChildrenNamed(metadata, "Label")[0];
      if (label) {
        originalBookletDisplayLabel = xmlElementDirectText(label).replace(/\s+/g, " ");
      }
    }
    const bookletKey =
      booklet.getAttribute("id")?.trim() ||
      (metadata ? xmlElementText(xmlChildrenNamed(metadata, "Id")[0]) : "");
    const units = xmlChildrenNamed(booklet, "Units")[0];
    if (!bookletKey || !units) {
      continue;
    }
    const customTextContainer = xmlChildrenNamed(booklet, "CustomTexts")[0];
    const customTexts = Object.fromEntries(
      (customTextContainer
        ? xmlChildrenNamed(customTextContainer, "CustomText")
        : []
      ).flatMap(customText => {
        const key = customText.getAttribute("key")?.trim() ?? "";
        return key ? [[key, String(customText.textContent ?? "")] as const] : [];
      })
    );
    const testletEntries: SourcePackageTestletEntry[] = [];
    const unitTestletPaths = new Map<string, string[]>();
    const normalizeLeaveRestriction = (
      value: string | null
    ): BookletLeaveRestriction | undefined => {
      switch (value?.trim().toUpperCase()) {
        case "ALWAYS":
          return "always";
        case "ON":
          return "forward";
        case "OFF":
          return "off";
        default:
          return undefined;
      }
    };

    const parseVariableSource = (
      sourceElement: XmlElement
    ): BookletStateVariableSource | null => {
      const type = xmlElementLocalName(sourceElement);
      if (
        type !== "Code" &&
        type !== "Value" &&
        type !== "Status" &&
        type !== "Score"
      ) {
        return null;
      }
      const variableKey = sourceElement.getAttribute("of")?.trim() || "";
      const unitKey = sourceElement.getAttribute("from")?.trim() || "";
      return {
        type,
        variableKey,
        unitKey,
        defaultValue: sourceElement.getAttribute("or")?.trim() || "0"
      };
    };
    const parseCondition = (ifElement: XmlElement): BookletStateCondition[] => {
      const expressionElement = xmlChildrenNamed(ifElement, "Is")[0];
      if (!expressionElement) {
        return [];
      }
      const sourceElement = [...xmlChildElements(ifElement)].reverse().find(child =>
        [
          "Code",
          "Value",
          "Status",
          "Score",
          "Sum",
          "Median",
          "Mean",
          "Count"
        ].includes(xmlElementLocalName(child))
      );
      if (!sourceElement) {
        return [];
      }
      const sourceType = xmlElementLocalName(sourceElement);
      let source: BookletStateCondition["source"] | null =
        parseVariableSource(sourceElement);
      if (sourceType === "Sum" || sourceType === "Median" || sourceType === "Mean") {
        const sources = xmlChildElements(sourceElement).flatMap(child => {
          const parsed = parseVariableSource(child);
          return parsed ? [parsed] : [];
        });
        source = { type: sourceType, sources };
      } else if (sourceType === "Count") {
        source = {
          type: "Count",
          conditions: xmlChildrenNamed(sourceElement, "If").flatMap(parseCondition)
        };
      }
      if (!source) {
        return [];
      }
      return (["equal", "notEqual", "greaterThan", "lowerThan"] as const)
        .flatMap(expressionType => {
          const value = expressionElement.getAttribute(expressionType);
          return value == null
            ? []
            : [{ source, expression: { type: expressionType, value } }];
        });
    };
    const statesElement = xmlChildrenNamed(booklet, "States")[0];
    const stateEntries: SourcePackageBookletStateEntry[] = statesElement
      ? xmlChildrenNamed(statesElement, "State").flatMap(stateElement => {
          const stateKey = stateElement.getAttribute("id")?.trim() || "";
          if (!stateKey) {
            return [];
          }
          const options = xmlChildElements(stateElement).flatMap(optionElement => {
            const optionElementName = xmlElementLocalName(optionElement);
            if (optionElementName !== "Option" && optionElementName !== "DefaultOption") {
              return [];
            }
            const optionKey = optionElement.getAttribute("id")?.trim() || "";
            return optionKey
              ? [{
                  optionKey,
                  displayLabel:
                    optionElement.getAttribute("label")?.trim() || optionKey,
                  conditions: xmlChildrenNamed(optionElement, "If").flatMap(parseCondition)
                }]
              : [];
          });
          return options.length > 0
            ? [{
                stateKey,
                displayLabel: stateElement.getAttribute("label")?.trim() || stateKey,
                options
              }]
            : [];
        })
      : [];
    const rootRestrictionsElement = xmlChildrenNamed(units, "Restrictions")[0];
    const rootTimeMaxElement = rootRestrictionsElement
      ? xmlChildrenNamed(rootRestrictionsElement, "TimeMax")[0]
      : undefined;
    const rootDenyNavigationElement = rootRestrictionsElement
      ? xmlChildrenNamed(
          rootRestrictionsElement,
          "DenyNavigationOnIncomplete"
        )[0]
      : undefined;
    const rootTimeMaxMinutes = Number(
      rootTimeMaxElement?.getAttribute("minutes")?.trim() ?? ""
    );
    const rootTimeMaxLeave = rootTimeMaxElement?.getAttribute("leave")?.trim();
    const rootDenyPresentation = normalizeLeaveRestriction(
      rootDenyNavigationElement?.getAttribute("presentation") ?? null
    );
    const rootDenyResponse = normalizeLeaveRestriction(
      rootDenyNavigationElement?.getAttribute("response") ?? null
    );
    const rootRestrictions: BookletRootRestrictions = {
      ...(Number.isFinite(rootTimeMaxMinutes) && rootTimeMaxMinutes > 0
        ? {
            timeMax: {
              minutes: rootTimeMaxMinutes,
              leave:
                rootTimeMaxLeave === "forbidden" ||
                rootTimeMaxLeave === "allowed"
                  ? rootTimeMaxLeave
                  : "confirm"
            }
          }
        : {}),
      ...(rootDenyPresentation || rootDenyResponse
        ? {
            denyNavigationOnIncomplete: {
              ...(rootDenyPresentation
                ? { presentation: rootDenyPresentation }
                : {}),
              ...(rootDenyResponse ? { response: rootDenyResponse } : {})
            }
          }
        : {})
    };

    const visitContainer = (
      container: XmlElement,
      testletPath: string[]
    ): void => {
      for (let index = 0; index < container.childNodes.length; index += 1) {
        const node = container.childNodes.item(index);
        if (!node || node.nodeType !== 1) {
          continue;
        }
        const element = node as XmlElement;
        const elementName = xmlElementLocalName(element).toLowerCase();
        if (elementName === "unit") {
          const unitKey =
            element.getAttribute("alias")?.trim() ||
            element.getAttribute("id")?.trim() ||
            "";
          if (unitKey && testletPath.length > 0) {
            unitTestletPaths.set(unitKey, [...testletPath]);
          }
          continue;
        }
        if (elementName !== "testlet") {
          continue;
        }

        const testletKey = element.getAttribute("id")?.trim() || "";
        if (!testletKey) {
          continue;
        }
        const restrictionsElement = xmlChildrenNamed(element, "Restrictions")[0];
        const codeElement = restrictionsElement
          ? xmlChildrenNamed(restrictionsElement, "CodeToEnter")[0]
          : undefined;
        const showElement = restrictionsElement
          ? xmlChildrenNamed(restrictionsElement, "Show")[0]
          : undefined;
        const timeMaxElement = restrictionsElement
          ? xmlChildrenNamed(restrictionsElement, "TimeMax")[0]
          : undefined;
        const denyNavigationElement = restrictionsElement
          ? xmlChildrenNamed(restrictionsElement, "DenyNavigationOnIncomplete")[0]
          : undefined;
        const lockAfterLeavingElement = restrictionsElement
          ? xmlChildrenNamed(restrictionsElement, "LockAfterLeaving")[0]
          : undefined;
        const code = codeElement?.getAttribute("code")?.trim() || "";
        const timeMaxMinutes = Number(
          timeMaxElement?.getAttribute("minutes")?.trim() ?? ""
        );
        const timeMaxLeave = timeMaxElement?.getAttribute("leave")?.trim();
        const denyPresentation = normalizeLeaveRestriction(
          denyNavigationElement?.getAttribute("presentation") ?? null
        );
        const denyResponse = normalizeLeaveRestriction(
          denyNavigationElement?.getAttribute("response") ?? null
        );
        const lockScope = lockAfterLeavingElement?.getAttribute("scope")?.trim();
        const restrictions: NonNullable<
          SourcePackageTestletEntry["restrictions"]
        > = {
          ...(showElement?.getAttribute("if")?.trim() &&
          showElement.getAttribute("is")?.trim()
            ? {
                show: {
                  stateKey: showElement.getAttribute("if")!.trim(),
                  optionKey: showElement.getAttribute("is")!.trim()
                }
              }
            : {}),
          ...(code
            ? {
                codeToEnter: {
                  code,
                  prompt:
                    xmlElementText(codeElement) || "Enter the block code."
                }
              }
            : {}),
          ...(Number.isFinite(timeMaxMinutes) && timeMaxMinutes > 0
            ? {
                timeMax: {
                  minutes: timeMaxMinutes,
                  leave:
                    timeMaxLeave === "forbidden" || timeMaxLeave === "allowed"
                      ? timeMaxLeave
                      : "confirm"
                }
              }
            : {}),
          ...(denyPresentation || denyResponse
            ? {
                denyNavigationOnIncomplete: {
                  ...(denyPresentation
                    ? { presentation: denyPresentation }
                    : {}),
                  ...(denyResponse ? { response: denyResponse } : {})
                }
              }
            : {}),
          ...(lockAfterLeavingElement
            ? {
                lockAfterLeaving: {
                  confirm:
                    parseTestcenterXmlBoolean(
                      lockAfterLeavingElement.getAttribute("confirm")
                    ) ?? false,
                  scope: lockScope === "unit" ? "unit" : "testlet"
                }
              }
            : {})
        };
        testletEntries.push({
          testletKey,
          displayLabel:
            element.getAttribute("label")?.trim() ||
            toDisplayLabel("Block", testletKey) ||
            testletKey,
          parentTestletKey: testletPath.at(-1) ?? null,
          ...(Object.keys(restrictions).length > 0 ? { restrictions } : {})
        });
        visitContainer(element, [...testletPath, testletKey]);
      }
    };

    visitContainer(units, []);
    hierarchies.set(bookletKey, {
      customTexts,
      ...(Object.keys(rootRestrictions).length > 0 ? { rootRestrictions } : {}),
      stateEntries,
      testletEntries,
      unitTestletPaths
    });
  }

  return { hierarchies, originalBookletDisplayLabel };
};
