import type {
  ContentReleaseBookletEntry,
  SourcePackageTestletEntry,
  SourcePackageUnitEntry,
  TestRun
} from "@testcenter-rewrite-app/domain";
import { normalizeTestRun } from "../participant-run-projection.js";
import {
  getTestletTimerRemainingSeconds,
  originalBookletRootTestletKey,
  resolveBookletRootTestlet,
  resolveTimedTestletForUnit
} from "../runtime-booklet-path.js";
import { unitBelongsToTestlet } from "./testlet-access.js";

export const findClosedTimedTestlet = (
  booklet: ContentReleaseBookletEntry | undefined,
  testRun: TestRun,
  unit: SourcePackageUnitEntry | undefined
): SourcePackageTestletEntry | null => {
  if (!booklet || !unit) {
    return null;
  }
  const rootTimer = testRun.testletTimers?.[originalBookletRootTestletKey];
  if (
    booklet.rootRestrictions?.timeMax &&
    (rootTimer?.status === "expired" || rootTimer?.status === "cancelled")
  ) {
    return resolveBookletRootTestlet(booklet);
  }
  for (const testletKey of unit.testletPath ?? []) {
    const timer = testRun.testletTimers?.[testletKey];
    if (timer?.status === "expired" || timer?.status === "cancelled") {
      return (
        booklet.testletEntries?.find(
          candidate => candidate.testletKey === testletKey
        ) ?? null
      );
    }
  }
  return null;
};

export const resolveLeavingTimedTestlet = (
  booklet: ContentReleaseBookletEntry | undefined,
  testRun: TestRun,
  targetUnitKey: string | null
): SourcePackageTestletEntry | null => {
  const timedTestlet = resolveTimedTestletForUnit(
    booklet,
    testRun.currentUnitKey
  );
  const timer = timedTestlet
    ? testRun.testletTimers?.[timedTestlet.testletKey]
    : null;
  if (
    !timedTestlet ||
    !timer ||
    (timer.status !== "running" && timer.status !== "paused")
  ) {
    return null;
  }
  if (!targetUnitKey) {
    return timedTestlet;
  }
  const targetUnit = booklet?.unitEntries.find(
    candidate => candidate.unitKey === targetUnitKey
  );
  return targetUnit &&
    booklet &&
    unitBelongsToTestlet(booklet, targetUnit, timedTestlet.testletKey)
    ? null
    : timedTestlet;
};

export const isLeavingForbiddenTimedTestlet = (
  booklet: ContentReleaseBookletEntry | undefined,
  testRun: TestRun,
  targetUnitKey: string | null
): boolean =>
  resolveLeavingTimedTestlet(booklet, testRun, targetUnitKey)?.restrictions
    ?.timeMax?.leave === "forbidden";

export const cancelTestletTimerAfterLeave = (
  testRun: TestRun,
  testletKey: string,
  timestamp: string
): TestRun => {
  const timer = testRun.testletTimers?.[testletKey];
  if (!timer || (timer.status !== "running" && timer.status !== "paused")) {
    return testRun;
  }
  return normalizeTestRun({
    ...testRun,
    testletTimers: {
      ...(testRun.testletTimers ?? {}),
      [testletKey]: {
        ...timer,
        status: "cancelled",
        remainingSeconds: 0,
        expiresAt: null,
        updatedAt: timestamp,
        endedAt: timestamp
      }
    },
    updatedAt: timestamp
  });
};

export const interruptTestletTimerAfterLeave = (
  testRun: TestRun,
  testletKey: string,
  timestamp: string,
  workerStep = false
): TestRun => {
  const timer = testRun.testletTimers?.[testletKey];
  if (!timer || (timer.status !== "running" && timer.status !== "paused")) {
    return testRun;
  }
  const remainingSeconds = Math.max(0, getTestletTimerRemainingSeconds(timer, timestamp) - (workerStep && timer.status === "running" ? 1 : 0));
  return normalizeTestRun({
    ...testRun,
    testletTimers: {
      ...(testRun.testletTimers ?? {}),
      [testletKey]: {
        ...timer,
        status: "paused",
        remainingSeconds,
        expiresAt: null,
        updatedAt: timestamp,
        endedAt: null,
        ...(workerStep && timer.status === "running" && testRun.currentUnitKey
          ? { interruptedAtUnitKey: testRun.currentUnitKey } : {})
      }
    },
    updatedAt: timestamp
  });
};
