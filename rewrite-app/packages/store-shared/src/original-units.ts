import type { OriginalNativeUnit } from "@testcenter-rewrite-app/domain";

// Both drivers return unit_json in query order. Parsing creates detached records.
export function originalUnitsFromRows(rows: readonly Record<string, unknown>[]): OriginalNativeUnit[] {
  return rows.map(row => JSON.parse(String(row.unit_json)));
}

export function originalUnitRunIds(units: readonly OriginalNativeUnit[]): string[] {
  return [...new Set(units.map(unit => unit.testRunId))];
}
