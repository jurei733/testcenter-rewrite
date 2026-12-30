import type { SourcePackageSystemCheckEntry } from "@testcenter-rewrite-app/domain";
import { DOMParser } from "@xmldom/xmldom";
import type { Document as XmlDocument, Element as XmlElement } from "@xmldom/xmldom";
import { skipXmlProlog } from "./testcenter-identity.js";
import { xmlChildrenNamed, xmlElementLocalName, xmlElementText } from "../xml/elements.js";
import { parseTestcenterXmlBoolean } from "../xml/values.js";

export const parseSystemCheckSourceDocument = (
  sourceDocument: string
): SourcePackageSystemCheckEntry[] => {
  if (!/^<SysCheck(?:\s|>)/i.test(skipXmlProlog(sourceDocument))) {
    return [];
  }
  let document: XmlDocument | null = null;
  try {
    document = new DOMParser({
      onError() {
        // Malformed SysCheck candidates are handled as non-matches here and by
        // the dedicated XML validation path without leaking parser diagnostics.
      }
    }).parseFromString(sourceDocument, "application/xml");
  } catch {
    return [];
  }
  const root = document?.documentElement;
  if (!root || xmlElementLocalName(root).toLowerCase() !== "syscheck") {
    return [];
  }
  const metadata = xmlChildrenNamed(root, "Metadata")[0];
  const config = xmlChildrenNamed(root, "Config")[0];
  const checkId = xmlElementText(xmlChildrenNamed(metadata ?? root, "Id")[0]);
  if (!checkId) {
    return [];
  }
  const readAttribute = (element: XmlElement | undefined, name: string): string => {
    if (!element) {
      return "";
    }
    const exact = element.getAttribute(name);
    if (exact !== null) {
      return exact.trim();
    }
    for (let index = 0; index < element.attributes.length; index += 1) {
      const attribute = element.attributes.item(index);
      if (attribute && attribute.name.toLowerCase() === name.toLowerCase()) {
        return attribute.value.trim();
      }
    }
    return "";
  };
  const readInteger = (
    element: XmlElement | undefined,
    name: string
  ): number => {
    const value = Number.parseInt(readAttribute(element, name), 10);
    return Number.isFinite(value) ? value : 0;
  };
  const readSpeed = (
    name: "UploadSpeed" | "DownloadSpeed"
  ): SourcePackageSystemCheckEntry["uploadSpeed"] => {
    const element = config ? xmlChildrenNamed(config, name)[0] : undefined;
    return {
      min: readInteger(element, "min"),
      good: readInteger(element, "good"),
      maxDevianceBytesPerSecond: readInteger(
        element,
        "maxDevianceBytesPerSecond"
      ),
      maxErrorsPerSequence: readInteger(
        element,
        "maxErrorsPerSequence"
      ),
      maxSequenceRepetitions: readInteger(
        element,
        "maxSequenceRepetitions"
      ),
      sequenceSizes: xmlElementText(element)
        .split(",")
        .flatMap(value => {
          const parsed = Number.parseInt(value.trim(), 10);
          return Number.isFinite(parsed) && parsed > 0 ? [parsed] : [];
        })
    };
  };
  const validQuestionTypes = new Set([
    "string",
    "select",
    "header",
    "check",
    "text",
    "radio"
  ]);
  const questions: SourcePackageSystemCheckEntry["questions"] = config
    ? xmlChildrenNamed(config, "Q").flatMap(question => {
        const id = readAttribute(question, "id");
        const type = readAttribute(question, "type").toLowerCase();
        if (!id || !validQuestionTypes.has(type)) {
          return [];
        }
        return [{
          id,
          type: type as SourcePackageSystemCheckEntry["questions"][number]["type"],
          prompt: readAttribute(question, "prompt"),
          required:
            parseTestcenterXmlBoolean(readAttribute(question, "required")) ===
            true,
          options: xmlElementText(question)
            .split("#")
            .map(value => value.trim())
            .filter(Boolean)
        }];
      })
    : [];
  const customTexts = Object.fromEntries(
    (config ? xmlChildrenNamed(config, "CustomText") : []).flatMap(element => {
      const key = readAttribute(element, "key");
      return key ? [[key, String(element.textContent ?? "")]] : [];
    })
  );
  const unitKey = readAttribute(config, "unit");
  const saveKey = readAttribute(config, "savekey");
  const labelElement = xmlChildrenNamed(metadata ?? root, "Label")[0];
  return [{
    checkId,
    displayLabel: labelElement ? xmlElementText(labelElement) : checkId,
    ...(xmlElementText(xmlChildrenNamed(metadata ?? root, "Description")[0])
      ? {
          description: xmlElementText(
            xmlChildrenNamed(metadata ?? root, "Description")[0]
          )
        }
      : {}),
    ...(unitKey ? { unitKey } : {}),
    ...(saveKey ? { saveKey } : {}),
    skipNetwork:
      parseTestcenterXmlBoolean(readAttribute(config, "skipnetwork")) === true,
    uploadSpeed: readSpeed("UploadSpeed"),
    downloadSpeed: readSpeed("DownloadSpeed"),
    customTexts,
    questions
  }];
};
