import type { ContentRelease, ContentReleaseBookletEntry, TestRun } from "@testcenter-rewrite-app/domain";
import {
  originalParticipantGroupKeysEqual as sameOriginalTestName
} from "../original-participant-group.js";
import { normalizeTestRun } from "../participant-run-projection.js";
import { getTestletTimerRemainingSeconds, resolveVisibleBookletUnits } from "../runtime-booklet-path.js";
import {
  findTestletCodeGate,
  participantControllerUnitAccessible,
  unitBelongsToTestlet
} from "./testlet-access.js";

export const originalUnitAfterTimerExpiry = (booklet: ContentReleaseBookletEntry, run: TestRun, fromUnitAlias: string,
  timers: NonNullable<NonNullable<TestRun["originalResultState"]>["nativeTestletTimers"]>, timestamp: string): string | null => {
  const index = booklet.unitEntries.findIndex(unit => sameOriginalTestName(unit.unitKey, fromUnitAlias));
  const state = run.originalTestState;
  if (index < 0 || !state) return null;
  const field = (key: string, fallback: unknown): unknown => {
    if (!Object.hasOwn(state, key)) return fallback;
    const raw = state[key];
    if (typeof raw !== "string") return null;
    try { return JSON.parse(raw); } catch { return null; }
  };
  const unlocked = field("TESTLETS_CLEARED_CODE", []);
  const locked = field("TESTLETS_LOCKED_AFTER_LEAVE", []);
  const unitLocks = field("UNITS_LOCKED_AFTER_LEAVING", []);
  const bookletStates = field("BOOKLET_STATES", {});
  if (!Array.isArray(unlocked) || !unlocked.every(key => typeof key === "string") ||
      !Array.isArray(locked) || !locked.every(key => typeof key === "string") ||
      !Array.isArray(unitLocks) || !bookletStates || typeof bookletStates !== "object" || Array.isArray(bookletStates)) return null;
  const lockedUnitKeys: string[] = [];
  // Original saves one-based Unit positions for this field, not aliases.
  for (const id of unitLocks) {
    const sequence = typeof id === "number" || typeof id === "string" && /^[1-9]\d*$/.test(id) ? Number(id) : NaN;
    if (!Number.isSafeInteger(sequence) || sequence < 1 || sequence > booklet.unitEntries.length) return null;
    lockedUnitKeys.push(booklet.unitEntries[sequence - 1].unitKey);
  }
  const states = new Map<string, string>();
  for (const [key, option] of Object.entries(bookletStates)) {
    if (typeof option !== "string") return null;
    states.set(key, option);
  }
  const navigationRun = {...run, testletTimers: timers, unlockedTestletKeys: unlocked, lockedTestletKeys: locked, lockedUnitKeys};
  return booklet.unitEntries.slice(index + 1).find(unit =>
    participantControllerUnitAccessible(booklet, navigationRun, unit, timestamp, states))?.unitKey ?? null;
};

export const reconcileExpiredTestletTimers = (
  contentRelease: ContentRelease,
  testRun: TestRun,
  timestamp: string,
  enforceExpiryNavigation: boolean
): { testRun: TestRun; expiredTestletKeys: string[] } => {
  if (testRun.status !== "running") {
    return { testRun, expiredTestletKeys: [] };
  }
  const booklet = contentRelease.runtimeSnapshot.bookletEntries.find(
    candidate => candidate.bookletKey === testRun.bookletKey
  );
  if (!booklet) {
    return { testRun, expiredTestletKeys: [] };
  }
  const expiredTestletKeys = Object.values(testRun.testletTimers ?? {})
    .filter(
      timer =>
        timer.status === "running" &&
        getTestletTimerRemainingSeconds(timer, timestamp) === 0
    )
    .map(timer => timer.testletKey);
  if (expiredTestletKeys.length === 0) {
    return { testRun, expiredTestletKeys };
  }
  const testletTimers = { ...(testRun.testletTimers ?? {}) };
  for (const testletKey of expiredTestletKeys) {
    const timer = testletTimers[testletKey];
    if (!timer) {
      continue;
    }
    testletTimers[testletKey] = {
      ...timer,
      status: "expired",
      remainingSeconds: 0,
      expiresAt: null,
      updatedAt: timestamp,
      endedAt: timestamp
    };
  }

  let currentUnitKey = testRun.currentUnitKey;
  let status: TestRun["status"] = testRun.status;
  let completedAt = testRun.completedAt;
  const activeExpiredTestletKey = expiredTestletKeys.find(testletKey =>
    unitBelongsToTestlet(
      booklet,
      booklet.unitEntries.find(unit => unit.unitKey === testRun.currentUnitKey),
      testletKey
    )
  );
  if (activeExpiredTestletKey && enforceExpiryNavigation) {
    const lastTimedUnitIndex = booklet.unitEntries.reduce(
      (lastIndex, unit, index) =>
        unitBelongsToTestlet(booklet, unit, activeExpiredTestletKey)
          ? index
          : lastIndex,
      -1
    );
    const visibleUnitKeys = new Set(
      resolveVisibleBookletUnits(booklet, testRun).map(unit => unit.unitKey)
    );
    const nextUnit = booklet.unitEntries
      .slice(lastTimedUnitIndex + 1)
      .find(unit => visibleUnitKeys.has(unit.unitKey)) ?? null;
    if (nextUnit) {
      const nextUnitIndex = booklet.unitEntries.findIndex(
        unit => unit.unitKey === nextUnit.unitKey
      );
      const nextGate = findTestletCodeGate({
        booklet,
        testRun: { ...testRun, testletTimers },
        firstUnitIndex: lastTimedUnitIndex + 1,
        lastUnitIndex: nextUnitIndex
      });
      currentUnitKey = nextGate
        ? booklet.unitEntries[lastTimedUnitIndex]?.unitKey ?? null
        : nextUnit.unitKey;
    } else {
      currentUnitKey = null;
      status = "completed";
      completedAt = timestamp;
    }
  }
  return {
    testRun: normalizeTestRun({
      ...testRun,
      status,
      currentUnitKey,
      testletTimers,
      updatedAt: timestamp,
      completedAt
    }),
    expiredTestletKeys
  };
};
