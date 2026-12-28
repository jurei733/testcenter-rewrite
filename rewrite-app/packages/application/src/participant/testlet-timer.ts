import { compileBookletRuntimePolicy } from "@testcenter-rewrite-app/contracts";
import type {
  ContentRelease,
  ParticipantCurrentRunState,
  ParticipantTestLogEntryInput,
  TestRun
} from "@testcenter-rewrite-app/domain";
import { normalizeTestRun, resolveParticipantExecutionMode } from "../participant-run-projection.js";
import { getTestletTimerRemainingSeconds, resolveTimedTestletForUnit } from "../runtime-booklet-path.js";
import { participantCurrentUnitParentLocked } from "./testlet-access.js";

export const buildTestletTimeLeftTestStateEntry = (
  testRun: TestRun,
  timestamp: string
): ParticipantTestLogEntryInput => ({
  key: "TESTLETS_TIMELEFT",
  timeStamp: Date.parse(timestamp),
  content: JSON.stringify(
    Object.fromEntries(
      Object.entries(testRun.testletTimers ?? {}).map(([testletKey, timer]) => [
        testletKey,
        getTestletTimerRemainingSeconds(timer, timestamp) / 60
      ])
    )
  )
});

export const testletTimerStateChanged = (
  previousRun: TestRun,
  nextRun: TestRun
): boolean =>
  JSON.stringify(previousRun.testletTimers ?? {}) !==
  JSON.stringify(nextRun.testletTimers ?? {});

export const activateCurrentTestletTimer = (
  contentRelease: ContentRelease,
  testRun: TestRun,
  timestamp: string,
  explicitEntry = false
): { testRun: TestRun; startedTestletKey: string | null } => {
  if (testRun.status !== "running" || !testRun.currentUnitKey) {
    return { testRun, startedTestletKey: null };
  }
  const booklet = contentRelease.runtimeSnapshot.bookletEntries.find(
    candidate => candidate.bookletKey === testRun.bookletKey
  );
  const timedTestlet = resolveTimedTestletForUnit(
    booklet,
    testRun.currentUnitKey
  );
  const timeMax = timedTestlet?.restrictions?.timeMax;
  if (!timedTestlet || !timeMax) {
    return { testRun, startedTestletKey: null };
  }
  if (participantCurrentUnitParentLocked(booklet, testRun, timestamp)) {
    return { testRun, startedTestletKey: null };
  }
  const existingTimer = testRun.testletTimers?.[timedTestlet.testletKey];
  if (existingTimer?.status === "running") {
    return { testRun, startedTestletKey: null };
  }
  if ((existingTimer?.status === "expired" || existingTimer?.status === "cancelled") &&
      (!explicitEntry || resolveParticipantExecutionMode(testRun.executionMode).forceTimeRestrictions)) {
    return { testRun, startedTestletKey: null };
  }
  if (existingTimer?.status === "paused" &&
      existingTimer.interruptedAtUnitKey === testRun.currentUnitKey && !explicitEntry) {
    return {testRun, startedTestletKey: null};
  }
  const timestampMs = Date.parse(timestamp);
  const durationSeconds = existingTimer
    ? Math.max(1, existingTimer.durationSeconds)
    : Math.max(1, Math.ceil(timeMax.minutes * 60));
  const remainingSeconds = existingTimer
    ? existingTimer.remainingSeconds > 0
      ? Math.min(durationSeconds, Math.max(1, existingTimer.remainingSeconds))
      : explicitEntry ? durationSeconds : 1
    : durationSeconds;
  const expiresAt = Number.isFinite(timestampMs)
    ? new Date(timestampMs + remainingSeconds * 1_000).toISOString()
    : timestamp;
  return {
    testRun: normalizeTestRun({
      ...testRun,
      testletTimers: {
        ...(testRun.testletTimers ?? {}),
        [timedTestlet.testletKey]: {
          testletKey: timedTestlet.testletKey,
          status: "running",
          durationSeconds,
          remainingSeconds,
          startedAt: existingTimer?.startedAt ?? timestamp,
          expiresAt,
          updatedAt: timestamp,
          endedAt: null
        }
      },
      updatedAt: timestamp
    }),
    startedTestletKey: existingTimer ? null : timedTestlet.testletKey
  };
};

export const transitionTestletTimersForRunStatus = (
  testRun: TestRun,
  nextStatus: Extract<TestRun["status"], "running" | "paused">,
  timestamp: string
): TestRun => {
  if (testRun.status === nextStatus) {
    return testRun;
  }
  const timestampMs = Date.parse(timestamp);
  const testletTimers = Object.fromEntries(
    Object.entries(testRun.testletTimers ?? {}).map(([testletKey, timer]) => {
      if (nextStatus === "paused" && timer.status === "running") {
        const remainingSeconds = getTestletTimerRemainingSeconds(timer, timestamp);
        return [
          testletKey,
          {
            ...timer,
            status: "paused",
            remainingSeconds,
            expiresAt: null,
            updatedAt: timestamp
          }
        ];
      }
      if (
        nextStatus === "running" &&
        timer.status === "paused" &&
        remainingSecondsForTimer(timer) > 0
      ) {
        const remainingSeconds = remainingSecondsForTimer(timer);
        return [
          testletKey,
          {
            ...timer,
            status: "running",
            interruptedAtUnitKey: undefined,
            remainingSeconds,
            expiresAt: Number.isFinite(timestampMs)
              ? new Date(timestampMs + remainingSeconds * 1_000).toISOString()
              : timestamp,
            updatedAt: timestamp
          }
        ];
      }
      return [testletKey, timer];
    })
  );
  return normalizeTestRun({
    ...testRun,
    status: nextStatus,
    testletTimers,
    updatedAt: timestamp
  });
};

export const closeRunningTestletTimers = (
  testRun: TestRun,
  timestamp: string
): TestRun => {
  const testletTimers = Object.fromEntries(
    Object.entries(testRun.testletTimers ?? {}).map(([testletKey, timer]) => [
      testletKey,
      timer.status === "running" || timer.status === "paused"
        ? {
            ...timer,
            status: "cancelled",
            remainingSeconds: 0,
            expiresAt: null,
            updatedAt: timestamp,
            endedAt: timestamp
          }
        : timer
    ])
  ) as NonNullable<TestRun["testletTimers"]>;
  return normalizeTestRun({ ...testRun, testletTimers });
};

const remainingSecondsForTimer = (
  timer: NonNullable<TestRun["testletTimers"]>[string]
): number => Math.max(0, Math.ceil(timer.remainingSeconds));

export const resolveActiveTestletTimer = (
  contentRelease: ContentRelease,
  testRun: TestRun,
  timestamp: string
): ParticipantCurrentRunState["activeTestletTimer"] => {
  const booklet = contentRelease.runtimeSnapshot.bookletEntries.find(
    candidate => candidate.bookletKey === testRun.bookletKey
  );
  const testlet = resolveTimedTestletForUnit(booklet, testRun.currentUnitKey);
  const timer = testlet ? testRun.testletTimers?.[testlet.testletKey] : null;
  const timeMax = testlet?.restrictions?.timeMax;
  const timingPolicy = (
    booklet?.policy ?? compileBookletRuntimePolicy({})
  ).timing;
  const executionMode = resolveParticipantExecutionMode(testRun.executionMode);
  if (
    !testlet ||
    !timer ||
    !timeMax ||
    (timer.status !== "running" && timer.status !== "paused")
  ) {
    return null;
  }
  return {
    testletKey: testlet.testletKey,
    displayLabel: testlet.displayLabel,
    status: timer.status,
    durationSeconds: timer.durationSeconds,
    remainingSeconds: getTestletTimerRemainingSeconds(timer, timestamp),
    startedAt: timer.startedAt,
    expiresAt: timer.expiresAt,
    leave: timeMax.leave,
    showTimeLeft: timingPolicy.showTimeLeft || executionMode.showTimeLeft,
    warningMinutes: timingPolicy.warningMinutes
  };
};
