import type { ContentRelease, TestRun } from "@testcenter-rewrite-app/domain";
import { FirstSliceError } from "../first-slice-error.js";
import { normalizeTestRun } from "../participant-run-projection.js";
import { resolveTimedTestletForUnit } from "../runtime-booklet-path.js";
import { unitBelongsToTestlet } from "./testlet-access.js";

export const applyMonitorNavigationUnlock = (input: {
  contentRelease: ContentRelease;
  testRun: TestRun;
  timestamp: string;
}): TestRun => {
  const booklet = input.contentRelease.runtimeSnapshot.bookletEntries.find(
    candidate => candidate.bookletKey === input.testRun.bookletKey
  );
  const codeProtectedTestletKeys =
    booklet?.testletEntries
      ?.filter(testlet => Boolean(testlet.restrictions?.codeToEnter?.code))
      .map(testlet => testlet.testletKey) ?? [];

  return normalizeTestRun({
    ...input.testRun,
    monitorNavigationUnlocked: true,
    unlockedTestletKeys: Array.from(
      new Set([
        ...(input.testRun.unlockedTestletKeys ?? []),
        ...codeProtectedTestletKeys
      ])
    ),
    lockedTestletKeys: [],
    lockedUnitKeys: [],
    updatedAt: input.timestamp
  });
};

export const applyMonitorNavigationLock = (input: {
  testRun: TestRun;
  timestamp: string;
}): TestRun =>
  normalizeTestRun({
    ...input.testRun,
    monitorNavigationUnlocked: false,
    updatedAt: input.timestamp
  });

export const applyMonitorSetTestletTime = (input: {
  contentRelease: ContentRelease;
  testRun: TestRun;
  targetUnitKey: string;
  remainingSeconds: number;
  timestamp: string;
}): {
  testRun: TestRun;
  testletKey: string;
  previousTimer: NonNullable<TestRun["testletTimers"]>[string] | null;
} => {
  const booklet = input.contentRelease.runtimeSnapshot.bookletEntries.find(
    candidate => candidate.bookletKey === input.testRun.bookletKey
  );
  const targetUnit = booklet?.unitEntries.find(
    candidate => candidate.unitKey === input.targetUnitKey
  );
  if (!targetUnit) {
    throw new FirstSliceError(
      400,
      "monitor_time_target_unit_invalid",
      `Unit '${input.targetUnitKey}' does not belong to booklet '${input.testRun.bookletKey}'.`
    );
  }
  const timedTestlet = resolveTimedTestletForUnit(booklet, input.targetUnitKey);
  if (!timedTestlet) {
    throw new FirstSliceError(
      400,
      "monitor_time_target_not_timed",
      `Unit '${input.targetUnitKey}' does not belong to a timed testlet.`
    );
  }

  const previousTimer =
    input.testRun.testletTimers?.[timedTestlet.testletKey] ?? null;
  const currentUnit = booklet?.unitEntries.find(
    candidate => candidate.unitKey === input.testRun.currentUnitKey
  );
  const targetIsCurrent = Boolean(
    booklet &&
      unitBelongsToTestlet(booklet, currentUnit, timedTestlet.testletKey)
  );
  const status =
    input.testRun.status === "running" && targetIsCurrent ? "running" : "paused";
  const timestampMs = Date.parse(input.timestamp);
  const expiresAt =
    status === "running" && Number.isFinite(timestampMs)
      ? new Date(timestampMs + input.remainingSeconds * 1_000).toISOString()
      : null;
  return {
    testRun: normalizeTestRun({
      ...input.testRun,
      testletTimers: {
        ...(input.testRun.testletTimers ?? {}),
        [timedTestlet.testletKey]: {
          testletKey: timedTestlet.testletKey,
          status,
          durationSeconds: input.remainingSeconds,
          remainingSeconds: input.remainingSeconds,
          startedAt: input.timestamp,
          expiresAt,
          updatedAt: input.timestamp,
          endedAt: null
        }
      },
      updatedAt: input.timestamp
    }),
    testletKey: timedTestlet.testletKey,
    previousTimer
  };
};
