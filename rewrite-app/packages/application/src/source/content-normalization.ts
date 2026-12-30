import type {
  SourcePackageContentStructure,
  UnitAttachmentRequest,
  UnitCodingScheme
} from "@testcenter-rewrite-app/domain";
import { compareOriginalParticipantGroupKeys } from "../original-participant-group.js";
import { normalizeManifestToken } from "./workspace-references.js";

export const toDisplayLabel = (prefix: string, key: string | null): string | null => {
  if (!key) {
    return null;
  }

  const normalized = key.replace(/[-_:]/g, " ");
  return `${prefix} ${normalized}`;
};

export const hasStructuredContent = (
  contentStructure: SourcePackageContentStructure | null | undefined
): contentStructure is SourcePackageContentStructure =>
  Boolean(
    contentStructure &&
      ((Array.isArray(contentStructure.bookletEntries) &&
        contentStructure.bookletEntries.length > 0) ||
        (Array.isArray(contentStructure.systemCheckEntries) &&
          contentStructure.systemCheckEntries.length > 0))
  );

export const normalizeManifestLabel = (
  value: unknown,
  fallbackPrefix: string,
  key: string,
  preserveExplicitEmpty = false
): string => {
  if (preserveExplicitEmpty && typeof value === "string") {
    return value.trim();
  }
  const label = normalizeManifestToken(value);
  return label || toDisplayLabel(fallbackPrefix, key) || key;
};

export const normalizeUnitContent = (value: unknown): string | undefined => {
  const content = String(value ?? "")
    .replace(/\s+/g, " ")
    .trim();
  return content || undefined;
};

export const normalizeRuntimeDocument = (value: unknown): string | undefined => {
  const document = typeof value === "string" ? value.trim() : "";
  return document || undefined;
};

export const normalizeUnitCodingScheme = (value: unknown): UnitCodingScheme | null => {
  const rawScheme = Array.isArray(value)
    ? { variableCodings: value }
    : typeof value === "object" && value !== null
      ? (value as Record<string, unknown>)
      : null;
  if (
    !rawScheme ||
    !Array.isArray(rawScheme.variableCodings) ||
    !rawScheme.variableCodings.every(
      variableCoding =>
        typeof variableCoding === "object" &&
        variableCoding !== null &&
        !Array.isArray(variableCoding)
    )
  ) {
    return null;
  }
  const version =
    typeof rawScheme.version === "string" ? rawScheme.version.trim() : "";
  return {
    ...(version ? { version } : {}),
    variableCodings: rawScheme.variableCodings as Array<Record<string, unknown>>
  };
};

export const normalizeUnitAttachmentRequests = (
  value: unknown,
  fromOriginalXml = false
): UnitAttachmentRequest[] => {
  if (!Array.isArray(value)) {
    return [];
  }
  const requests: UnitAttachmentRequest[] = [];
  for (const candidate of value) {
    if (typeof candidate !== "object" || candidate === null) {
      continue;
    }
    const record = candidate as Record<string, unknown>;
    const variableId = normalizeManifestToken(record.variableId);
    const attachmentType = normalizeManifestToken(record.attachmentType);
    if (!variableId) {
      continue;
    }
    requests.push({variableId, attachmentType});
  }
  if (!fromOriginalXml) {
    return [...new Map(requests.map(request => [request.variableId.toLowerCase(), request])).values()];
  }
  // Stable sorting groups equivalent IDs while keeping their first XML declaration first.
  const byVariableId = [...requests].sort((left, right) =>
    compareOriginalParticipantGroupKeys(left.variableId, right.variableId)
  );
  const firstDeclarations = new Set(byVariableId.filter((request, index) =>
    index === 0 || compareOriginalParticipantGroupKeys(byVariableId[index - 1]!.variableId, request.variableId) !== 0
  ));
  return requests.filter(request => firstDeclarations.has(request));
};
