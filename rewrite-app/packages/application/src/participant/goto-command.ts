import type { ContentRelease, TestRun } from "@testcenter-rewrite-app/domain";
import { FirstSliceError } from "../first-slice-error.js";
import { normalizeTestRun } from "../participant-run-projection.js";
import { resolveTimedTestletForUnit, resolveVisibleBookletUnits } from "../runtime-booklet-path.js";
import { transitionTestletTimersForRunStatus } from "./testlet-timer.js";
import { cancelTestletTimerAfterLeave } from "./timed-leave.js";

export const applyMonitorGoto = (input: {
  contentRelease: ContentRelease;
  testRun: TestRun;
  targetUnitKey: string;
  remainingSeconds?: number | null;
  timestamp: string;
}): {
  testRun: TestRun;
  restoredTestletKey: string | null;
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
      "monitor_goto_target_unit_invalid",
      `Unit '${input.targetUnitKey}' does not belong to booklet '${input.testRun.bookletKey}'.`
    );
  }
  if (
    !resolveVisibleBookletUnits(booklet, input.testRun).some(
      unit => unit.unitKey === input.targetUnitKey
    )
  ) {
    throw new FirstSliceError(
      409,
      "monitor_goto_target_unit_hidden",
      `Unit '${input.targetUnitKey}' is not part of the run's active adaptive route.`
    );
  }

  let nextRun = transitionTestletTimersForRunStatus(
    input.testRun,
    "running",
    input.timestamp
  );
  const currentTimedTestlet = resolveTimedTestletForUnit(
    booklet,
    nextRun.currentUnitKey
  );
  const targetTimedTestlet = resolveTimedTestletForUnit(
    booklet,
    input.targetUnitKey
  );
  if (input.remainingSeconds != null && !targetTimedTestlet) {
    throw new FirstSliceError(
      400,
      "monitor_goto_time_target_not_timed",
      `Unit '${input.targetUnitKey}' does not belong to a timed testlet.`
    );
  }
  const previousTargetTimer = targetTimedTestlet
    ? nextRun.testletTimers?.[targetTimedTestlet.testletKey] ?? null
    : null;
  if (
    currentTimedTestlet &&
    currentTimedTestlet.testletKey !== targetTimedTestlet?.testletKey
  ) {
    nextRun = cancelTestletTimerAfterLeave(
      nextRun,
      currentTimedTestlet.testletKey,
      input.timestamp
    );
  }
  if (
    targetTimedTestlet &&
    targetTimedTestlet.testletKey !== currentTimedTestlet?.testletKey
  ) {
    const testletTimers = { ...(nextRun.testletTimers ?? {}) };
    if (input.remainingSeconds != null) {
      testletTimers[targetTimedTestlet.testletKey] = {
        testletKey: targetTimedTestlet.testletKey,
        status: "paused",
        durationSeconds: input.remainingSeconds,
        remainingSeconds: input.remainingSeconds,
        startedAt: previousTargetTimer?.startedAt ?? input.timestamp,
        expiresAt: null,
        updatedAt: input.timestamp,
        endedAt: null
      };
    } else {
      delete testletTimers[targetTimedTestlet.testletKey];
    }
    nextRun = normalizeTestRun({
      ...nextRun,
      testletTimers,
      updatedAt: input.timestamp
    });
  } else if (targetTimedTestlet && input.remainingSeconds != null) {
    nextRun = normalizeTestRun({
      ...nextRun,
      testletTimers: {
        ...(nextRun.testletTimers ?? {}),
        [targetTimedTestlet.testletKey]: {
          testletKey: targetTimedTestlet.testletKey,
          status: "paused",
          durationSeconds: input.remainingSeconds,
          remainingSeconds: input.remainingSeconds,
          startedAt: previousTargetTimer?.startedAt ?? input.timestamp,
          expiresAt: null,
          updatedAt: input.timestamp,
          endedAt: null
        }
      },
      updatedAt: input.timestamp
    });
  }

  const targetTestletKeys = targetUnit.testletPath ?? [];
  return {
    testRun: normalizeTestRun({
      ...nextRun,
      status: "running",
      currentUnitKey: input.targetUnitKey,
      unlockedTestletKeys: Array.from(
        new Set([...(nextRun.unlockedTestletKeys ?? []), ...targetTestletKeys])
      ),
      lockedTestletKeys: (nextRun.lockedTestletKeys ?? []).filter(
        testletKey => !targetTestletKeys.includes(testletKey)
      ),
      lockedUnitKeys: (nextRun.lockedUnitKeys ?? []).filter(
        unitKey => unitKey !== input.targetUnitKey
      ),
      updatedAt: input.timestamp
    }),
    restoredTestletKey:
      input.remainingSeconds != null ? targetTimedTestlet?.testletKey ?? null : null,
    previousTimer:
      input.remainingSeconds != null ? previousTargetTimer : null
  };
};
