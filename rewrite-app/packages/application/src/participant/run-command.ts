import { evaluateAdaptiveStates } from "@testcenter-rewrite-app/contracts/participant-debug-runtime";
import type {
  ParticipantNativeCommandRequest
} from "@testcenter-rewrite-app/contracts/participant-native-command";
import type {
  ContentRelease,
  MonitorRunCommandType,
  TestRun,
  TestRunStatus
} from "@testcenter-rewrite-app/domain";
import { FirstSliceError } from "../first-slice-error.js";
import { applyMonitorGoto } from "./goto-command.js";
import {
  applyMonitorNavigationLock,
  applyMonitorNavigationUnlock,
  applyMonitorSetTestletTime
} from "./navigation-command.js";
import { projectParticipantNativeCommand } from "../participant-native-command.js";
import { normalizeTestRun } from "../participant-run-projection.js";
import { getTestletTimerRemainingSeconds, resolveTimedTestletForUnit } from "../runtime-booklet-path.js";
import { participantControllerUnitAccessible } from "./testlet-access.js";
import { activateCurrentTestletTimer, transitionTestletTimersForRunStatus } from "./testlet-timer.js";
import { cancelTestletTimerAfterLeave, interruptTestletTimerAfterLeave } from "./timed-leave.js";

export const projectParticipantControllerCommand = (input: {
  contentRelease: ContentRelease; testRun: TestRun; timestamp: string;
  request: Pick<ParticipantNativeCommandRequest, "keyword" | "arguments" | "controllerStatus">;
  workerStep?: boolean;
}): { testRun: TestRun; startedTestletKey: string | null } => {
  const { contentRelease, testRun, timestamp, request } = input;
  const booklet = contentRelease.runtimeSnapshot.bookletEntries.find(entry => entry.bookletKey === testRun.bookletKey);
  if (!booklet) throw new FirstSliceError(404, "booklet_not_found", "The selected Run's booklet was not found.");
  const states = new Map(evaluateAdaptiveStates(booklet, testRun).map(state => [state.stateKey, state.optionKey]));
  let startedTestletKey: string | null = null;
  const nextRun = projectParticipantNativeCommand({ request, booklet, testRun, timestamp,
    timedKey: unitKey => resolveTimedTestletForUnit(booklet, unitKey)?.testletKey ?? null,
    remaining: timer => getTestletTimerRemainingSeconds(timer, timestamp),
    interrupt: (run, key) => interruptTestletTimerAfterLeave(run, key, timestamp, input.workerStep),
    cancel: (run, key) => cancelTestletTimerAfterLeave(run, key, timestamp),
    activate: run => {
      const activated = activateCurrentTestletTimer(contentRelease, run, timestamp, true);
      startedTestletKey = activated.startedTestletKey;
      return activated.testRun;
    },
    accessible: (run, unit) => participantControllerUnitAccessible(booklet, run, unit, timestamp, states)
  });
  return { testRun: nextRun, startedTestletKey };
};

export const resumeParticipantControllerRun = (contentRelease: ContentRelease, testRun: TestRun, timestamp: string) =>
  projectParticipantControllerCommand({ contentRelease, testRun, timestamp,
    request: { keyword: "resume", arguments: [], controllerStatus: testRun.status === "paused" ? "PAUSED" : "RUNNING" } });

/** Project a received controller command without writing outside its store lock. */
export const projectParticipantRunCommand = (input: {
  contentRelease: ContentRelease; testRun: TestRun; commandType: MonitorRunCommandType;
  targetUnitKey: string | null; remainingSeconds: number | null; timestamp: string; controllerStatus?: string;
}): { testRun: TestRun; adjustedTestletKey: string | null; previousTimer: NonNullable<TestRun["testletTimers"]>[string] | null; startedTestletKey?: string | null } => {
  const { contentRelease, testRun, commandType, targetUnitKey, remainingSeconds, timestamp, controllerStatus } = input;
  if (commandType === "resume") return { ...resumeParticipantControllerRun(contentRelease, testRun, timestamp), adjustedTestletKey: null, previousTimer: null };
  let nextStatus: TestRunStatus = testRun.status;
  if (commandType === "pause") {
    nextStatus = "paused";
  } else if (commandType === "goto") {
    nextStatus = "running";
  } else if (
    commandType === "complete" ||
    commandType === "complete_and_lock"
  ) {
    nextStatus = "completed";
  }
  let adjustedTestletKey: string | null = null;
  let previousTimer: NonNullable<TestRun["testletTimers"]>[string] | null =
    null;
  const transitionedTestRun: TestRun =
    commandType === "complete" || commandType === "complete_and_lock"
      ? {
          ...transitionTestletTimersForRunStatus(testRun, "paused", timestamp),
          status: "paused",
          locked: commandType === "complete_and_lock" || testRun.locked === true,
          updatedAt: timestamp,
          completedAt: null
        }
      : commandType === "lock_test"
        ? normalizeTestRun({
            ...testRun,
            locked: true,
            updatedAt: timestamp
          })
        : commandType === "unlock_test"
          ? normalizeTestRun({
              ...testRun,
              locked: false,
              updatedAt: timestamp
            })
          : commandType === "goto" && targetUnitKey
            ? (() => {
                const adjusted = applyMonitorGoto({
                  contentRelease,
                  testRun,
                  targetUnitKey,
                  remainingSeconds,
                  timestamp: timestamp
                });
                adjustedTestletKey = adjusted.restoredTestletKey;
                previousTimer = adjusted.previousTimer;
                return adjusted.testRun;
              })()
            : commandType === "unlock_navigation"
              ? applyMonitorNavigationUnlock({
                  contentRelease,
                  testRun,
                  timestamp: timestamp
                })
              : commandType === "lock_navigation"
                ? applyMonitorNavigationLock({
                    testRun,
                    timestamp: timestamp
                  })
                : commandType === "set_testlet_time" &&
                    targetUnitKey &&
                    remainingSeconds
                  ? (() => {
                      const adjusted = applyMonitorSetTestletTime({
                        contentRelease,
                        testRun,
                        targetUnitKey,
                        remainingSeconds,
                        timestamp: timestamp
                      });
                      adjustedTestletKey = adjusted.testletKey;
                      previousTimer = adjusted.previousTimer;
                      return adjusted.testRun;
                    })()
                  : transitionTestletTimersForRunStatus(
                      testRun,
                      nextStatus as Extract<
                        TestRunStatus,
                        "running" | "paused"
                      >,
                      timestamp
                    );
  const nextTestRun = normalizeTestRun({
    ...transitionedTestRun,
    pauseSource:
      commandType === "complete" || commandType === "complete_and_lock"
        ? (controllerStatus ?? testRun.status.toUpperCase()) === "PAUSED" ? "monitor" : "participant"
        : commandType === "pause"
        ? "monitor"
        : commandType === "goto"
          ? undefined
          : transitionedTestRun.pauseSource
  });

  return { testRun: nextTestRun, adjustedTestletKey, previousTimer };
};
