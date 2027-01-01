import { parseVeronaUnitResponse } from "@testcenter-rewrite-app/contracts";
import type { OriginalNativeUnit } from "@testcenter-rewrite-app/domain";
import { formatOriginalUnitStateReport, type OriginalResponseReportRecord } from "../original-workspace-report-wire.js";

type Answer = Pick<OriginalResponseReportRecord, "responses" | "laststate">;
type NativeParts = Pick<OriginalNativeUnit, "parts">;
type NativeState = Pick<OriginalNativeUnit, "state" | "stateClocks" | "stateInitialized">;

// The Player and the versioned export both use the last stored part's type.
// Sorting for an IQB download must never change that choice, or the stored order.
export function nativeDataParts({ parts }: NativeParts): Array<[string, string | null]> {
  return parts.map(part => [part.id, part.content]);
}

export function nativeResponseType({ parts }: NativeParts) {
  return parts.at(-1)?.responseType;
}

export function nativeReportState(unit: NativeState): string | null | undefined {
  if (unit.stateInitialized || Object.keys(unit.state).length || Object.keys(unit.stateClocks).length) {
    return formatOriginalUnitStateReport(unit.state);
  }
  // An explicitly absent state is exportable. Missing history requires a caller-specific error.
  return unit.stateInitialized === false ? null : undefined;
}

export function nativeReportAnswer(
  { parts }: NativeParts, laststate: string | null, compare: (a: string, b: string) => number
): Answer {
  const responses = parts.map(part => ({...part})).sort((a, b) => compare(a.id, b.id));
  return {responses, laststate};
}

// Only the legacy archive has a single run timestamp. Never infer native clocks from it.
export function legacyReportAnswer(response: string | undefined, ts: number): Answer {
  if (response === undefined) return {responses: [], laststate: null};
  const parsed = parseVeronaUnitResponse(response);
  if (!parsed) return {responses: [{id: "all", content: response, ts, responseType: ""}], laststate: ""};
  const {dataParts, ...state} = parsed.unitState;
  const responseType = String(state.unitStateDataType ?? "");
  return {
    responses: Object.entries(dataParts ?? {}).map(([id, content]) => ({id, content, ts, responseType})),
    laststate: Object.keys(state).length ? JSON.stringify(state) : ""
  };
}
