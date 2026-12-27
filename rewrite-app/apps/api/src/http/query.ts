import { FirstSliceError } from "@testcenter-rewrite-app/application";
import { MAX_SELECTED_RESULT_GROUPS } from "@testcenter-rewrite-app/contracts/original-group-results";
import type { ServerResponse } from "node:http";
import { URL } from "node:url";
import { sendError } from "./responses.js";

export const decodeRouteGroup = (value: string | undefined): string | null =>
  value ? decodeURIComponent(value) : null;

export const readOptionalQueryValue = (url: URL, key: string): string | undefined =>
  url.searchParams.get(key)?.trim() || undefined;

export const parseSystemCheckReportQuery = (
  url: URL,
  response: ServerResponse
): { ok: true; checkId?: string; checkIds?: string[] } | { ok: false } => {
  const supplied = url.searchParams.getAll("checkId");
  const checkIds = [...new Set(supplied.map(value => value.trim()).filter(Boolean))];
  // Preserve the historical single blank filter, but never let an explicit
  // multi-selection of blank IDs turn into a workspace-wide export.
  if (supplied.length > 1 && checkIds.length === 0) {
    sendError(response, 400, "system_check_report_check_ids_invalid",
      "A selected system-check filter must contain a nonempty check ID.");
    return { ok: false };
  }
  return checkIds.length > 1 ? { ok: true, checkIds } : { ok: true, checkId: checkIds[0] };
};

export const parseGroupKeyQuery = (
  url: URL,
  response: ServerResponse
): { ok: true; groupKey?: string; groupKeys?: string[] } | { ok: false } => {
  const groupKeys = Array.from(
    new Set(
      url.searchParams
        .getAll("groupKey")
        .map(value => value.trim())
        .filter(Boolean)
    )
  );
  if (groupKeys.length > 100) {
    sendError(
      response,
      400,
      "group_key_filter_invalid",
      "At most 100 distinct groupKey filters are supported."
    );
    return { ok: false };
  }
  return groupKeys.length > 1
    ? { ok: true, groupKeys }
    : { ok: true, groupKey: groupKeys[0] };
};

export const parseSelectedResultGroupKeys = (body: unknown): string[] => {
  const keys = body && typeof body === "object" && "groupKeys" in body ? body.groupKeys : undefined;
  if (
    !Array.isArray(keys) || !keys.length || keys.length > MAX_SELECTED_RESULT_GROUPS ||
    !keys.every(key => typeof key === "string" && key.length > 0 && key === key.trim())
  ) {
    throw new FirstSliceError(
      400, "group_key_filter_invalid",
      `Select between 1 and ${MAX_SELECTED_RESULT_GROUPS} exact, nonempty group keys.`
    );
  }
  return [...new Set<string>(keys)];
};

export const parseOperatorReadLimit = (
  url: URL,
  response: ServerResponse,
  error: string,
  message: string,
  maximum = 500
): { ok: true; limit?: number } | { ok: false } => {
  const limitRawValue = readOptionalQueryValue(url, "limit");
  const limit = limitRawValue ? Number.parseInt(limitRawValue, 10) : undefined;
  if (
    limitRawValue &&
    (!/^\d+$/.test(limitRawValue) || !limit || limit < 1 || limit > maximum)
  ) {
    sendError(response, 400, error, message);
    return { ok: false };
  }

  return { ok: true, limit };
};
