export function normalizeStudyMonitorMatrixVisibleLimit(value: string): number {
  const limit = Number.parseInt(value, 10);
  return Number.isFinite(limit) ? Math.max(1, Math.min(limit, 200)) : 25;
}
