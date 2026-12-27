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
import { validateUniqueTestcenterXmlValues } from "./unique-values.js";
import { isTestcenterXmlId, isTestcenterXmlInteger, parseTestcenterXmlBoolean } from "./values.js";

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
          "testcenter_xml_syscheck_attribute_invalid",
          `Original Testcenter system check '${sourceFileName}' contains unsupported attribute '${attributeName}' on ${context}.`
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
          "testcenter_xml_syscheck_simple_content_invalid",
          `Original Testcenter system check '${sourceFileName}' contains nested element '${xmlElementLocalName(nestedChildren[0])}' in text-only ${context}.`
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
          "testcenter_xml_syscheck_element_content_invalid",
          `Original Testcenter system check '${sourceFileName}' contains character data in element-only ${context}.`
        )
      );
    }
  };
  return { sourceFileName, diagnostics, validateAttributes, validateSimpleContent, validateElementOnlyContent };
}

type ElementChecks = ReturnType<typeof createElementChecks>;

function validateStructure(
  { root, metadata }: XmlValidationWithMetadata,
  {
    sourceFileName,
    diagnostics,
    validateAttributes,
    validateSimpleContent,
    validateElementOnlyContent
  }: ElementChecks
): XmlElement | undefined {
  validateElementOnlyContent(root, "SysCheck");
  if (metadata && !xmlElementText(xmlChildrenNamed(metadata, "Id")[0])) {
    diagnostics.push(
      createImportDiagnostic(
        "testcenter_xml_metadata_id_missing",
        `Original Testcenter system check '${sourceFileName}' requires Metadata/Id.`
      )
    );
  }
  if (metadata && xmlChildrenNamed(metadata, "Label").length === 0) {
    diagnostics.push(
      createImportDiagnostic(
        "testcenter_xml_metadata_label_missing",
        `Original Testcenter system check '${sourceFileName}' requires Metadata/Label.`
      )
    );
  }
  const directChildren = xmlChildElements(root);
  let previousDirectChildRank = -1;
  for (const child of directChildren) {
    const childName = xmlElementLocalName(child);
    if (!["Metadata", "Config"].includes(childName)) {
      diagnostics.push(
        createImportDiagnostic(
          "testcenter_xml_syscheck_child_invalid",
          `Original Testcenter system check '${sourceFileName}' contains unsupported direct child '${childName}'.`
        )
      );
      continue;
    }
    const rank = childName === "Metadata" ? 0 : 1;
    if (rank < previousDirectChildRank) {
      diagnostics.push(
        createImportDiagnostic(
          "testcenter_xml_syscheck_sequence_invalid",
          `Original Testcenter system check '${sourceFileName}' contains direct children outside schema order.`
        )
      );
      break;
    }
    previousDirectChildRank = rank;
  }
  const metadataContainers = xmlChildrenNamed(root, "Metadata");
  const configs = xmlChildrenNamed(root, "Config");
  if (metadataContainers.length > 1 || configs.length > 1) {
    diagnostics.push(
      createImportDiagnostic(
        "testcenter_xml_syscheck_child_cardinality_invalid",
        `Original Testcenter system check '${sourceFileName}' contains repeated Metadata or Config elements.`
      )
    );
  }
  for (const metadataContainer of metadataContainers) {
    validateElementOnlyContent(metadataContainer, "Metadata");
    validateAttributes(metadataContainer, [], "Metadata");
    const metadataChildren = xmlChildElements(metadataContainer);
    const metadataChildRanks = new Map([
      ["Id", 0],
      ["Label", 1],
      ["Description", 2]
    ]);
    let previousMetadataChildRank = -1;
    for (const child of metadataChildren) {
      const childName = xmlElementLocalName(child);
      const rank = metadataChildRanks.get(childName);
      if (rank === undefined) {
        diagnostics.push(
          createImportDiagnostic(
            "testcenter_xml_syscheck_metadata_child_invalid",
            `Original Testcenter system check '${sourceFileName}' contains unsupported Metadata child '${childName}'.`
          )
        );
        continue;
      }
      validateAttributes(child, [], `Metadata/${childName}`);
      validateSimpleContent(child, `Metadata/${childName}`);
      if (rank < previousMetadataChildRank) {
        diagnostics.push(
          createImportDiagnostic(
            "testcenter_xml_syscheck_metadata_sequence_invalid",
            `Original Testcenter system check '${sourceFileName}' contains Metadata children outside schema order.`
          )
        );
        break;
      }
      previousMetadataChildRank = rank;
    }
    if (
      xmlChildrenNamed(metadataContainer, "Id").length !== 1 ||
      xmlChildrenNamed(metadataContainer, "Label").length !== 1 ||
      xmlChildrenNamed(metadataContainer, "Description").length > 1
    ) {
      diagnostics.push(
        createImportDiagnostic(
          "testcenter_xml_syscheck_metadata_cardinality_invalid",
          `Original Testcenter system check '${sourceFileName}' requires one Metadata/Id, one Metadata/Label, and at most one Metadata/Description.`
        )
      );
    }
  }
  return configs[0];
}

function validateConfig(
  config: XmlElement,
  { sourceFileName, diagnostics, validateAttributes, validateElementOnlyContent }: ElementChecks
): void {
  validateElementOnlyContent(config, "Config");
  validateAttributes(config, ["unit", "savekey", "skipnetwork"], "Config");
  const skipNetwork = config.getAttribute("skipnetwork");
  if (
    skipNetwork !== null &&
    parseTestcenterXmlBoolean(skipNetwork) === null
  ) {
    diagnostics.push(
      createImportDiagnostic(
        "testcenter_xml_syscheck_skip_network_invalid",
        `Original Testcenter system check '${sourceFileName}' contains invalid Config/@skipnetwork '${skipNetwork}'.`
      )
    );
  }
  const configChildren = xmlChildElements(config);
  const configChildRanks = new Map([
    ["UploadSpeed", 0],
    ["DownloadSpeed", 1],
    ["CustomText", 2],
    ["Q", 3]
  ]);
  let previousRank = -1;
  for (const child of configChildren) {
    const childName = xmlElementLocalName(child);
    const rank = configChildRanks.get(childName);
    if (rank === undefined) {
      diagnostics.push(
        createImportDiagnostic(
          "testcenter_xml_syscheck_config_child_invalid",
          `Original Testcenter system check '${sourceFileName}' contains unsupported Config child '${childName}'.`
        )
      );
      continue;
    }
    if (rank < previousRank) {
      diagnostics.push(
        createImportDiagnostic(
          "testcenter_xml_syscheck_config_sequence_invalid",
          `Original Testcenter system check '${sourceFileName}' contains Config children outside schema order.`
        )
      );
      break;
    }
    previousRank = rank;
  }
}

function validateSpeeds(
  config: XmlElement,
  { sourceFileName, diagnostics, validateAttributes, validateSimpleContent }: ElementChecks
): void {
  for (const speedName of ["UploadSpeed", "DownloadSpeed"]) {
    const speeds = xmlChildrenNamed(config, speedName);
    if (speeds.length > 1) {
      diagnostics.push(
        createImportDiagnostic(
          "testcenter_xml_syscheck_speed_cardinality_invalid",
          `Original Testcenter system check '${sourceFileName}' contains multiple ${speedName} elements.`
        )
      );
    }
    for (const speed of speeds) {
      validateAttributes(
        speed,
        [
          "min",
          "good",
          "maxDevianceBytesPerSecond",
          "maxErrorsPerSequence",
          "maxSequenceRepetitions"
        ],
        speedName
      );
      validateSimpleContent(speed, speedName);
      for (const attributeName of [
        "min",
        "good",
        "maxDevianceBytesPerSecond",
        "maxErrorsPerSequence",
        "maxSequenceRepetitions"
      ]) {
        const value = speed.getAttribute(attributeName);
        if (
          (attributeName === "min" && value === null) ||
          // The XSD declares xs:integer, not a JavaScript safe integer.
          // Native Syscheck JSON preserves Source's PHP int64 conversion.
          (value !== null && !isTestcenterXmlInteger(value))
        ) {
          diagnostics.push(
            createImportDiagnostic(
              "testcenter_xml_syscheck_speed_integer_invalid",
              `Original Testcenter system check '${sourceFileName}' contains invalid ${speedName}/@${attributeName} '${value ?? "missing"}'.`
            )
          );
        }
      }
    }
  }
}

function validateQuestions(
  config: XmlElement,
  { sourceFileName, diagnostics, validateAttributes, validateSimpleContent }: ElementChecks
): void {
  const questions = xmlChildrenNamed(config, "Q");
  const questionTypes = new Set([
    "string",
    "select",
    "header",
    "check",
    "text",
    "radio"
  ]);
  for (const question of questions) {
    const questionId = question.getAttribute("id")?.trim() ?? "";
    validateAttributes(
      question,
      ["type", "prompt", "id", "required"],
      `question '${questionId || "unknown"}'`
    );
    validateSimpleContent(question, `question '${questionId || "unknown"}'`);
    if (!questionId) {
      diagnostics.push(
        createImportDiagnostic(
          "testcenter_xml_syscheck_question_id_missing",
          `Original Testcenter system check '${sourceFileName}' contains a question without an id.`
        )
      );
    }
    const questionType = question.getAttribute("type") ?? "";
    if (!questionTypes.has(questionType)) {
      diagnostics.push(
        createImportDiagnostic(
          "testcenter_xml_syscheck_question_type_invalid",
          `Original Testcenter system check '${sourceFileName}' contains invalid question type '${questionType || "missing"}' for '${questionId || "unknown"}'.`
        )
      );
    }
    const required = question.getAttribute("required");
    if (required !== null && parseTestcenterXmlBoolean(required) === null) {
      diagnostics.push(
        createImportDiagnostic(
          "testcenter_xml_syscheck_question_required_invalid",
          `Original Testcenter system check '${sourceFileName}' contains invalid question required value '${required}' for '${questionId || "unknown"}'.`
        )
      );
    }
  }
  diagnostics.push(
    ...validateUniqueTestcenterXmlValues(
      questions.map(question => ({
        value: question.getAttribute("id")?.trim() ?? "",
        label: "question id"
      })),
      "testcenter_xml_syscheck_question_id_duplicate",
      sourceFileName
    )
  );
}

function validateCustomTexts(
  config: XmlElement,
  metadataId: string,
  { sourceFileName, diagnostics, validateAttributes, validateSimpleContent }: ElementChecks
): void {
  const customTexts = xmlChildrenNamed(config, "CustomText");
  for (const customText of customTexts) {
    const customTextKey = customText.getAttribute("key")?.trim() ?? "";
    validateAttributes(customText, ["key"], "CustomText");
    validateSimpleContent(customText, "CustomText");
    if (!customTextKey) {
      diagnostics.push(
        createImportDiagnostic(
          "testcenter_xml_syscheck_custom_text_key_missing",
          `Original Testcenter system check '${sourceFileName}' contains CustomText without a key.`
        )
      );
    } else if (!isTestcenterXmlId(customTextKey)) {
      diagnostics.push(
        createImportDiagnostic(
          "testcenter_xml_syscheck_custom_text_key_invalid",
          `Original Testcenter system check '${sourceFileName}' contains CustomText key '${customTextKey}', which is not a valid XML ID.`
        )
      );
    }
  }
  diagnostics.push(
    ...validateUniqueTestcenterXmlValues(
      customTexts.map(customText => ({
        value: customText.getAttribute("key")?.trim() ?? "",
        label: "custom text key"
      })),
      "testcenter_xml_syscheck_custom_text_key_duplicate",
      sourceFileName
    )
  );
  if (
    metadataId &&
    customTexts.some(
      customText =>
        customText.getAttribute("key")?.trim() === metadataId
    )
  ) {
    diagnostics.push(
      createImportDiagnostic(
        "testcenter_xml_syscheck_schema_id_duplicate",
        `Original Testcenter system check '${sourceFileName}' contains CustomText/@key '${metadataId}', which duplicates Metadata/Id in the document-wide XML ID space.`
      )
    );
  }
}

export function validateSysCheckDocument(input: XmlValidationWithMetadata): void {
  const checks = createElementChecks(input.sourceFileName, input.diagnostics);
  const config = validateStructure(input, checks);
  if (!config) return;

  validateConfig(config, checks);
  validateSpeeds(config, checks);
  validateQuestions(config, checks);
  validateCustomTexts(config, input.metadataId, checks);
}
