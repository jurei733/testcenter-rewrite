/**
 * The API can omit an unchanged hour. Both the API and editor use midnight
 * for an explicitly cleared hour. The caller owns validation and time zones.
 */
export function resolveWarningHour(hour: string | null | undefined, previousHour?: number): number {
  if (hour === undefined) return previousHour ?? 0;
  if (hour === null || hour === "") return 0;
  return Number(hour);
}
