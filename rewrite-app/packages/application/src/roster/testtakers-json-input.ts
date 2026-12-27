import { applicationAssetSlotNames, participantCodeInputTypes } from "@testcenter-rewrite-app/domain";

export type TesttakersRosterStructure = {
  groups: Array<{
    groupId: string;
    loginNames: string[];
  }>;
};

export type TesttakersJsonRosterDocument = {
  structure: TesttakersRosterStructure;
  bookletIds: string[];
};

export type TesttakersJsonRosterInspection =
  | { status: "not_testtakers" }
  | { status: "invalid"; reason: string }
  | { status: "valid"; document: TesttakersJsonRosterDocument };

export const asTesttakersJsonObject = (
  value: unknown
): Record<string, unknown> | null =>
  typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;

export const findUnsupportedJsonProperty = (
  value: Record<string, unknown>,
  allowedProperties: readonly string[]
): string | null =>
  Object.keys(value).find(property => !allowedProperties.includes(property)) ??
  null;

export const validateTesttakersJsonAssetAssignments = (
  value: unknown,
  path: string
): string | null => {
  if (value === undefined) {
    return null;
  }
  if (!Array.isArray(value)) {
    return `${path} must be an array when present`;
  }
  const seenSlots = new Set<string>();
  for (const [assetIndex, assetValue] of value.entries()) {
    const assetPath = `${path}[${assetIndex}]`;
    const asset = asTesttakersJsonObject(assetValue);
    if (!asset) {
      return `${assetPath} must be an object`;
    }
    const unsupportedProperty = findUnsupportedJsonProperty(asset, [
      "slot",
      "value"
    ]);
    if (unsupportedProperty) {
      return `${assetPath}.${unsupportedProperty} is not supported`;
    }
    if (
      typeof asset.slot !== "string" ||
      !(applicationAssetSlotNames as readonly string[]).includes(asset.slot)
    ) {
      return `${assetPath}.slot must be a supported application asset slot`;
    }
    if (typeof asset.value !== "string" || !asset.value.trim()) {
      return `${assetPath}.value must be a non-empty string`;
    }
    if (seenSlots.has(asset.slot)) {
      return `${path} must not assign slot '${asset.slot}' more than once`;
    }
    seenSlots.add(asset.slot);
  }
  return null;
};

export const validateTesttakersJsonViewSettings = (
  value: unknown,
  path: string
): string | null => {
  if (value === undefined) {
    return null;
  }
  const viewSettings = asTesttakersJsonObject(value);
  if (!viewSettings) {
    return `${path} must be an object when present`;
  }
  const unsupportedProperty = findUnsupportedJsonProperty(viewSettings, [
    "theme",
    "codeInput",
    "monitorBookletVisibility"
  ]);
  if (unsupportedProperty) {
    return `${path}.${unsupportedProperty} is not supported`;
  }
  if (
    viewSettings.theme !== undefined &&
    typeof viewSettings.theme !== "string"
  ) {
    return `${path}.theme must be a string when present`;
  }
  if (
    viewSettings.monitorBookletVisibility !== undefined &&
    (typeof viewSettings.monitorBookletVisibility !== "string" ||
      !["visible", "collapsed", "hidden"].includes(
        viewSettings.monitorBookletVisibility
      ))
  ) {
    return `${path}.monitorBookletVisibility must be visible, collapsed, or hidden`;
  }
  if (viewSettings.codeInput === undefined) {
    return null;
  }
  const codeInput = asTesttakersJsonObject(viewSettings.codeInput);
  if (!codeInput) {
    return `${path}.codeInput must be an object when present`;
  }
  const unsupportedCodeInputProperty = findUnsupportedJsonProperty(codeInput, [
    "type",
    "length"
  ]);
  if (unsupportedCodeInputProperty) {
    return `${path}.codeInput.${unsupportedCodeInputProperty} is not supported`;
  }
  if (
    typeof codeInput.type !== "string" ||
    !(participantCodeInputTypes as readonly string[]).includes(codeInput.type)
  ) {
    return `${path}.codeInput.type must be a supported code-input type`;
  }
  if (
    codeInput.length !== undefined &&
    (typeof codeInput.length !== "number" ||
      !Number.isSafeInteger(codeInput.length) ||
      codeInput.length < 3)
  ) {
    return `${path}.codeInput.length must be a safe integer of at least 3`;
  }
  return null;
};
