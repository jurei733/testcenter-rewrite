import type { VeronaStateChangedNotification } from "@testcenter-rewrite-app/contracts";

const isPlainRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" &&
  (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null);

const isDenseArrayOf = (value: unknown, accepts: (item: unknown) => boolean): boolean => {
  if (!Array.isArray(value)) return false;
  const keys = Object.keys(value);
  return keys.length === value.length && keys.every((key, index) => key === String(index)) && value.every(accepts);
};

const isJsonValue = (value: unknown, seen: WeakSet<object>, remainingDepth: number): boolean => {
  if (value === null || typeof value === "string" || typeof value === "boolean") return true;
  if (typeof value === "number") return Number.isFinite(value);
  if (!Array.isArray(value) && !isPlainRecord(value)) return false;
  // Structured clone permits cycles and shared subgraphs. Serialization must
  // terminate without expanding shared references or iterating sparse arrays.
  if (remainingDepth === 0 || seen.has(value)) return false;
  seen.add(value);
  const accepts = (item: unknown) => isJsonValue(item, seen, remainingDepth - 1);
  return Array.isArray(value)
    ? isDenseArrayOf(value, accepts)
    : Object.values(value).every(item => item === undefined || accepts(item));
};

const isProgress = (value: unknown): boolean =>
  value === undefined || value === "none" || value === "some" ||
  value === "complete" || value === "complete-and-valid";

export const isSystemCheckMediaStateNotification = (
  notification: VeronaStateChangedNotification,
  startedSessionId: string,
  apiVersion: string
): boolean => {
  if (!isPlainRecord(notification) || !startedSessionId || notification.sessionId !== startedSessionId) return false;
  const { unitState, playerState, log } = notification;
  if (unitState !== undefined) {
    if (!isPlainRecord(unitState) || !isJsonValue(unitState, new WeakSet(), 64)) return false;
    const { dataParts, unitStateDataType, presentationProgress, responseProgress } = unitState;
    if (
      (unitStateDataType !== undefined && typeof unitStateDataType !== "string") ||
      !isProgress(presentationProgress) || !isProgress(responseProgress)
    ) return false;
    if (dataParts !== undefined) {
      if (!isPlainRecord(dataParts)) return false;
      const stringParts = Number.parseInt(apiVersion, 10) >= 4;
      if (!Object.values(dataParts).every(value => stringParts ? typeof value === "string" : value !== undefined)) return false;
    }
  }

  if (playerState !== undefined) {
    if (!isPlainRecord(playerState)) return false;
    const { currentPage, validPages, sharedParameters } = playerState;
    if (currentPage !== undefined && typeof currentPage !== "string" && !Number.isSafeInteger(currentPage)) return false;
    if (validPages !== undefined && !(Array.isArray(validPages)
      ? isDenseArrayOf(validPages, page => isPlainRecord(page) && typeof page.id === "string" &&
          (page.label === undefined || typeof page.label === "string"))
      : isPlainRecord(validPages) && Object.values(validPages).every(label => typeof label === "string")
    )) return false;
    if (sharedParameters !== undefined && !isDenseArrayOf(sharedParameters, item =>
      isPlainRecord(item) && typeof item.key === "string" && typeof item.value === "string"
    )) return false;
  }

  return log === undefined || isDenseArrayOf(log, entry =>
    isPlainRecord(entry) && typeof entry.key === "string" && typeof entry.content === "string" &&
    typeof entry.timeStamp === "number" && Number.isSafeInteger(entry.timeStamp) &&
    entry.timeStamp >= 0 && entry.timeStamp <= 8_640_000_000_000_000
  );
};
