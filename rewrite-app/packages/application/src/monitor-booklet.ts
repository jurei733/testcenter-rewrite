import { parseVeronaUnitResponse } from "@testcenter-rewrite-app/contracts";
import type {
  ContentRelease,
  ContentReleaseBookletEntry,
  MonitorBookletError,
  MonitorTestletTimer,
  OpenMonitorRun,
  TestRun
} from "@testcenter-rewrite-app/domain";
import { normalizeTestRun } from "./participant-run-projection.js";
import {
  getTestletTimerRemainingSeconds,
  resolveBookletTestletEntry,
  resolveTimedTestletForUnit,
  resolveVisibleBookletUnits
} from "./runtime-booklet-path.js";

type OpenMonitorBookletResolution = {
  booklet: ContentReleaseBookletEntry | undefined;
  error: MonitorBookletError | null;
};

const isOpenMonitorRecord = (
  value: unknown
): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isOpenMonitorOptionalRecordArray = (value: unknown): boolean =>
  value === undefined ||
  (Array.isArray(value) && value.every(entry => isOpenMonitorRecord(entry)));

const isStructurallyReadableMonitorBooklet = (
  value: Record<string, unknown>
): boolean =>
  typeof value.bookletKey === "string" &&
  value.bookletKey.trim().length > 0 &&
  typeof value.displayLabel === "string" &&
  Array.isArray(value.unitEntries) &&
  value.unitEntries.every(
    unit =>
      isOpenMonitorRecord(unit) &&
      typeof unit.unitKey === "string" &&
      typeof unit.displayLabel === "string" &&
      (unit.testletPath === undefined ||
        (Array.isArray(unit.testletPath) &&
          unit.testletPath.every(testletKey => typeof testletKey === "string")))
  ) &&
  isOpenMonitorOptionalRecordArray(value.testletEntries) &&
  (value.testletEntries === undefined ||
    (value.testletEntries as Array<Record<string, unknown>>).every(
      testlet =>
        typeof testlet.testletKey === "string" &&
        typeof testlet.displayLabel === "string"
    )) &&
  isOpenMonitorOptionalRecordArray(value.stateEntries) &&
  (value.stateEntries === undefined ||
    (value.stateEntries as Array<Record<string, unknown>>).every(
      state =>
        typeof state.stateKey === "string" &&
        typeof state.displayLabel === "string" &&
        Array.isArray(state.options) &&
        state.options.length > 0 &&
        state.options.every(
          option =>
            isOpenMonitorRecord(option) &&
            typeof option.optionKey === "string" &&
            typeof option.displayLabel === "string" &&
            Array.isArray(option.conditions)
        )
    ));

const resolveOpenMonitorBooklet = (
  contentRelease: ContentRelease | null,
  testRun: TestRun
): OpenMonitorBookletResolution => {
  const bookletKey = String(testRun.bookletKey ?? "").trim();
  if (!bookletKey) {
    return { booklet: undefined, error: "missing-id" };
  }
  if (!contentRelease) {
    return { booklet: undefined, error: "general" };
  }
  const runtimeSnapshot = (contentRelease as { runtimeSnapshot?: unknown })
    .runtimeSnapshot;
  if (!isOpenMonitorRecord(runtimeSnapshot)) {
    return { booklet: undefined, error: "general" };
  }
  const bookletEntries = runtimeSnapshot.bookletEntries;
  if (!Array.isArray(bookletEntries)) {
    return { booklet: undefined, error: "general" };
  }
  const rawBooklet = bookletEntries.find(
    entry =>
      isOpenMonitorRecord(entry) && entry.bookletKey === bookletKey
  );
  if (!rawBooklet) {
    return { booklet: undefined, error: "missing-file" };
  }
  if (
    !isOpenMonitorRecord(rawBooklet) ||
    !isStructurallyReadableMonitorBooklet(rawBooklet)
  ) {
    return { booklet: undefined, error: "xml" };
  }
  return {
    booklet: rawBooklet as ContentReleaseBookletEntry,
    error: null
  };
};

/** Classifies the original group-monitor booklet load failures without hiding the run. */
export const resolveOpenMonitorBookletError = (
  contentRelease: ContentRelease | null,
  testRun: TestRun
): MonitorBookletError | null =>
  resolveOpenMonitorBooklet(contentRelease, testRun).error;

export const resolveOpenMonitorRunLocation = (
  contentRelease: ContentRelease | null,
  testRun: TestRun,
  testletTimers: readonly MonitorTestletTimer[]
): Pick<
  OpenMonitorRun,
  | "bookletLabel"
  | "bookletSpecies"
  | "bookletError"
  | "currentUnitLabel"
  | "unitPath"
  | "currentBlockKey"
  | "currentBlockLabel"
  | "blockNavigationTargets"
> => {
  const bookletResolution = resolveOpenMonitorBooklet(contentRelease, testRun);
  const booklet = bookletResolution.booklet;
  if (bookletResolution.error) {
    return {
      bookletLabel: testRun.bookletKey || undefined,
      bookletSpecies: null,
      bookletError: bookletResolution.error,
      currentUnitLabel: testRun.currentUnitKey,
      unitPath: [],
      currentBlockKey: null,
      currentBlockLabel: null,
      blockNavigationTargets: []
    };
  }
  try {
    const unit = booklet?.unitEntries.find(
      entry => entry.unitKey === testRun.currentUnitKey
    );
    const currentBlockKey = unit?.testletPath?.at(-1) ?? null;
    const currentBlock = currentBlockKey
      ? booklet?.testletEntries?.find(
          entry => entry.testletKey === currentBlockKey
        )
      : null;
    const visibleUnits = resolveVisibleBookletUnits(booklet, testRun);
    const testletsByKey = new Map(
      (booklet?.testletEntries ?? []).map(testlet => [
        testlet.testletKey,
        testlet
      ])
    );
    const unitResponses = normalizeTestRun(testRun).unitResponses;
    const unitPath: OpenMonitorRun["unitPath"] = visibleUnits.map(
      visibleUnit => {
        const blockKey = visibleUnit.testletPath?.[0] ?? null;
        const response = unitResponses[visibleUnit.unitKey] ?? "";
        const veronaResponse = parseVeronaUnitResponse(response);
        return {
          unitKey: visibleUnit.unitKey,
          unitLabel: visibleUnit.displayLabel,
          blockKey,
          blockLabel: blockKey
            ? testletsByKey.get(blockKey)?.displayLabel ?? blockKey
            : null,
          current: visibleUnit.unitKey === testRun.currentUnitKey,
          answered: veronaResponse
            ? (veronaResponse.unitState.responseProgress != null &&
                veronaResponse.unitState.responseProgress !== "none") ||
              Object.keys(veronaResponse.unitState.dataParts ?? {}).length > 0
            : Boolean(response.trim())
        };
      }
    );
    const blockNavigationTargets: NonNullable<
      OpenMonitorRun["blockNavigationTargets"]
    > = [];
    const navigationTargetsByBlock = new Map(
      blockNavigationTargets.map(target => [target.blockKey, target])
    );
    for (const visibleUnit of visibleUnits) {
      const blockKey = visibleUnit.testletPath?.[0];
      if (!blockKey) {
        continue;
      }
      const existingTarget = navigationTargetsByBlock.get(blockKey);
      if (existingTarget) {
        existingTarget.unitKeys.push(visibleUnit.unitKey);
        continue;
      }
      const timedTestlet = resolveTimedTestletForUnit(
        booklet,
        visibleUnit.unitKey
      );
      const target = {
        blockKey,
        blockLabel: testletsByKey.get(blockKey)?.displayLabel ?? blockKey,
        targetUnitKey: visibleUnit.unitKey,
        unitKeys: [visibleUnit.unitKey],
        timeMaxMinutes: timedTestlet?.restrictions?.timeMax?.minutes ?? null,
        timer: timedTestlet
          ? testletTimers.find(
              candidate => candidate.testletKey === timedTestlet.testletKey
            ) ?? null
          : null
      };
      blockNavigationTargets.push(target);
      navigationTargetsByBlock.set(blockKey, target);
    }
    return {
      bookletLabel: booklet?.displayLabel ?? testRun.bookletKey,
      bookletSpecies: booklet
        ? `species: ${(booklet.testletEntries ?? []).filter(
            entry => !entry.parentTestletKey
          ).length}`
        : null,
      bookletError: null,
      currentUnitLabel: unit?.displayLabel ?? testRun.currentUnitKey,
      unitPath,
      currentBlockKey,
      currentBlockLabel: currentBlock?.displayLabel ?? currentBlockKey,
      blockNavigationTargets
    };
  } catch {
    return {
      bookletLabel: testRun.bookletKey || undefined,
      bookletSpecies: null,
      bookletError: "xml",
      currentUnitLabel: testRun.currentUnitKey,
      unitPath: [],
      currentBlockKey: null,
      currentBlockLabel: null,
      blockNavigationTargets: []
    };
  }
};

export const buildMonitorTestletTimers = (
  contentRelease: ContentRelease | null,
  testRun: TestRun,
  timestamp: string
): MonitorTestletTimer[] => {
  const normalizedTestRun = normalizeTestRun(testRun);
  const booklet = contentRelease?.runtimeSnapshot.bookletEntries.find(
    candidate => candidate.bookletKey === normalizedTestRun.bookletKey
  );
  const activeTimedTestlet = resolveTimedTestletForUnit(
    booklet,
    normalizedTestRun.currentUnitKey
  );
  const testletOrder = new Map(
    (booklet?.testletEntries ?? []).map((testlet, index) => [
      testlet.testletKey,
      index
    ])
  );

  return Object.values(normalizedTestRun.testletTimers ?? {})
    .map(timer => {
      const testlet = resolveBookletTestletEntry(booklet, timer.testletKey);
      return {
        ...timer,
        displayLabel: testlet?.displayLabel ?? timer.testletKey,
        remainingSeconds: getTestletTimerRemainingSeconds(timer, timestamp),
        current: activeTimedTestlet?.testletKey === timer.testletKey,
        leave: testlet?.restrictions?.timeMax?.leave ?? null
      };
    })
    .sort(
      (left, right) =>
        (testletOrder.get(left.testletKey) ?? Number.MAX_SAFE_INTEGER) -
          (testletOrder.get(right.testletKey) ?? Number.MAX_SAFE_INTEGER) ||
        left.testletKey.localeCompare(right.testletKey)
    );
};
