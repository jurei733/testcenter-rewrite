import type {
  ParticipantTestLog,
  ParticipantTestLogEntryInput,
  TestRun,
  WorkspaceActivityEvent
} from "@testcenter-rewrite-app/domain";
import { FirstSliceError } from "../first-slice-error.js";
import type { FirstSliceRepository } from "../ports/repository-contracts.js";
import type { ParticipantRuntimePort } from "../ports/participant-contracts.js";
import { resolveParticipantExecutionMode } from "../participant-run-projection.js";
import { requireRuntimeUnitForBooklet } from "../participant-scope.js";
import { withEvaluatedBookletStates } from "./booklet-evaluation.js";
import { resolveBookletNavigationState } from "./booklet-navigation.js";
import { normalizeTestRunId } from "./delivery-input.js";
import { normalizeOptionalParticipantResponseTimestamp } from "./delivery-protocol.js";
import {
  activateCurrentLeaveLock,
  buildLeaveLockTestStateEntry,
  resolveCurrentLeaveLock
} from "./leave-lock.js";
import type { ParticipantLogBuilder } from "./participant-log-builder.js";
import {
  normalizeOptionalResponseUnitKey,
  normalizeOptionalUnitResponse,
  normalizeTransientUnitResponses
} from "./progress-input.js";
import {
  requireParticipantTestRunNotMonitorPaused,
  requireParticipantTestRunUnlocked
} from "./run-access.js";
import type { RunMutations } from "./run-mutations.js";
import { resetNonSavingTestRunForEntry } from "./run-reentry.js";
import {
  buildTestletTimeLeftTestStateEntry,
  closeRunningTestletTimers,
  testletTimerStateChanged,
  transitionTestletTimersForRunStatus
} from "./testlet-timer.js";
import {
  cancelTestletTimerAfterLeave,
  interruptTestletTimerAfterLeave,
  resolveLeavingTimedTestlet
} from "./timed-leave.js";
import type { WorkspaceActivity } from "../workspace-activity.js";

export type RunCompletionDependencies = {
  repository: Pick<FirstSliceRepository, "getTestRunById">;
  buildWorkspaceActivity: WorkspaceActivity["buildWorkspaceActivity"];
  buildParticipantTestLogs: ParticipantLogBuilder["buildParticipantTestLogs"];
  projectCompletedParticipantSession: RunMutations["projectCompletedParticipantSession"];
  orderedParticipantResponse: RunMutations["orderedParticipantResponse"];
  mutateRuntimeRun: RunMutations["mutateRuntimeRun"];
};

type RunCompletion = Pick<ParticipantRuntimePort, "completeRun">;

export function createRunCompletion(dependencies: RunCompletionDependencies): RunCompletion {
  const {
    repository,
    buildWorkspaceActivity,
    buildParticipantTestLogs,
    projectCompletedParticipantSession,
    orderedParticipantResponse,
    mutateRuntimeRun
  } = dependencies;

  return {
    async completeRun(input) {
      const testRunId = normalizeTestRunId(input.testRunId);
      const responseTimestamp = normalizeOptionalParticipantResponseTimestamp(input.responseTimestamp);
      const storedTestRun = await repository.getTestRunById(testRunId);

      if (!storedTestRun) {
        throw new FirstSliceError(
          404,
          "test_run_not_found",
          `Test run '${testRunId}' was not found.`
        );
      }

      let completionView: TestRun | undefined;
      const result = await mutateRuntimeRun(storedTestRun, ({ context, testRun, contentRelease, participantRosterEntry, timestamp }) => {
        const testLogs: ParticipantTestLog[] = [];
        const activityEvents: WorkspaceActivityEvent[] = [];
        requireParticipantTestRunUnlocked(testRun);
        requireParticipantTestRunNotMonitorPaused(testRun);
        if (testRun.status === "completed") {
          return null;
        }
        const booklet = contentRelease.runtimeSnapshot.bookletEntries.find(
          candidate => candidate.bookletKey === testRun.bookletKey
        );
        const executionMode = resolveParticipantExecutionMode(
          testRun.executionMode
        );
        const responseUnitKey =
          input.responseUnitKey === undefined
            ? testRun.currentUnitKey
            : normalizeOptionalResponseUnitKey(input.responseUnitKey);
        const unitResponse = normalizeOptionalUnitResponse(input.unitResponse);
        if (responseUnitKey) {
          requireRuntimeUnitForBooklet(
            contentRelease,
            testRun.bookletKey,
            responseUnitKey
          );
        }
        const transientUnitResponses = normalizeTransientUnitResponses(
          input.transientUnitResponses
        );
        if (
          executionMode.saveResponses &&
          Object.keys(transientUnitResponses).length > 0
        ) {
          throw new FirstSliceError(
            400,
            "transient_unit_responses_not_allowed",
            "transientUnitResponses are only accepted for non-saving execution modes."
          );
        }
        for (const transientUnitKey of Object.keys(transientUnitResponses)) {
          requireRuntimeUnitForBooklet(
            contentRelease,
            testRun.bookletKey,
            transientUnitKey
          );
        }
        const hasTransientEvaluation =
          !executionMode.saveResponses &&
          (Object.keys(transientUnitResponses).length > 0 ||
            Boolean(responseUnitKey && unitResponse != null));
        const responseRun = executionMode.saveResponses && responseUnitKey && unitResponse != null
          ? orderedParticipantResponse({ testRun, unitKey: responseUnitKey, response: unitResponse, responseTimestamp, timestamp })
          : testRun;
        const completionEvaluationRun =
          hasTransientEvaluation
            ? withEvaluatedBookletStates(booklet, {
              ...testRun,
              unitResponses: {
                ...testRun.unitResponses,
                ...transientUnitResponses,
                ...(responseUnitKey && unitResponse != null
                  ? { [responseUnitKey]: unitResponse }
                  : {})
              }
            })
            : withEvaluatedBookletStates(booklet, responseRun);
        const leavingTimedTestlet = resolveLeavingTimedTestlet(
          booklet,
          completionEvaluationRun,
          null
        );
        const leavePolicy =
          leavingTimedTestlet?.restrictions?.timeMax?.leave ?? null;
        if (
          executionMode.forceTimeRestrictions &&
          leavePolicy === "confirm" &&
          !input.confirmTestletTimeLeave
        ) {
          throw new FirstSliceError(
            409,
            "booklet_completion_denied",
            `Run '${testRunId}' cannot be completed without confirming that the active timed block will be closed.`,
            {
              currentUnitKey: testRun.currentUnitKey,
              deniedReasons: [
                "testlet_time_leave_confirmation_required"
              ]
            }
          );
        }
        const leavingLock = executionMode.forceNaviRestrictions
          ? resolveCurrentLeaveLock(booklet, completionEvaluationRun, null)
          : null;
        if (
          leavingLock?.confirm &&
          !input.confirmTestletLeaveLock
        ) {
          throw new FirstSliceError(
            409,
            "booklet_completion_denied",
            `Run '${testRunId}' cannot be completed without confirming that the active leave lock will be applied.`,
            {
              currentUnitKey: testRun.currentUnitKey,
              deniedReasons: [
                "testlet_leave_confirmation_required"
              ]
            }
          );
        }
        const timeAdjustedCompletionRun =
          leavingTimedTestlet &&
            (leavePolicy === "allowed" ||
              (executionMode.forceTimeRestrictions &&
                leavePolicy === "confirm" &&
                input.confirmTestletTimeLeave))
            ? cancelTestletTimerAfterLeave(
              completionEvaluationRun,
              leavingTimedTestlet.testletKey,
              timestamp
            )
            : leavingTimedTestlet && !executionMode.forceTimeRestrictions
              ? interruptTestletTimerAfterLeave(
                completionEvaluationRun,
                leavingTimedTestlet.testletKey,
                timestamp
              )
              : completionEvaluationRun;
        const completionBaseRun = leavingLock
          ? activateCurrentLeaveLock(timeAdjustedCompletionRun, leavingLock)
          : timeAdjustedCompletionRun;
        const navigation = resolveBookletNavigationState(
          contentRelease,
          completionBaseRun
        );
        if (!navigation.canComplete) {
          throw new FirstSliceError(
            409,
            "booklet_completion_denied",
            `Run '${testRunId}' cannot be completed because the current unit completion policy is not satisfied.`,
            {
              currentUnitKey: completionBaseRun.currentUnitKey,
              deniedReasons: navigation.forwardDeniedReasons
            }
          );
        }

        const lockOnTermination =
          executionMode.monitorable &&
          booklet?.policy?.completion.lockOnTermination === true;
        const completedRun: TestRun = {
          ...(lockOnTermination
            ? transitionTestletTimersForRunStatus(
              completionBaseRun,
              "paused",
              timestamp
            )
            : leavingTimedTestlet && !executionMode.forceTimeRestrictions
              ? completionBaseRun
              : closeRunningTestletTimers(completionBaseRun, timestamp)),
          status: lockOnTermination ? "paused" : "completed",
          locked: lockOnTermination,
          currentUnitKey: lockOnTermination
            ? completionBaseRun.currentUnitKey
            : null,
          updatedAt: timestamp,
          completedAt: lockOnTermination ? null : timestamp
        };
        if (!executionMode.saveResponses) {
          completedRun.unitResponses = testRun.unitResponses;
          completedRun.bookletStates = withEvaluatedBookletStates(booklet, {
            ...completedRun,
            unitResponses: testRun.unitResponses
          }).bookletStates;
        }
        const persistedRun = executionMode.saveResponses
          ? completedRun
          : resetNonSavingTestRunForEntry({
            booklet,
            testRun: completedRun,
            timestamp
          });
        if (executionMode.saveResponses) {
          const completedStateEntries: ParticipantTestLogEntryInput[] = [];
          if (testletTimerStateChanged(testRun, completedRun)) {
            completedStateEntries.push(
              buildTestletTimeLeftTestStateEntry(completedRun, timestamp)
            );
          }
          if (leavingLock) {
            completedStateEntries.push(
              buildLeaveLockTestStateEntry({
                booklet,
                testRun: completedRun,
                leaveLock: leavingLock,
                timestamp: Date.parse(timestamp)
              })
            );
          }
          completedStateEntries.push({
            key: "CONTROLLER",
            timeStamp: Date.parse(timestamp),
            content: lockOnTermination ? "LOCKED" : "TERMINATED"
          });
          testLogs.push(...buildParticipantTestLogs({
            testRun: completedRun,
            batches: [{ entries: completedStateEntries }]
          }));
        }

        const participantSession = !lockOnTermination && executionMode.saveResponses
          ? projectCompletedParticipantSession({ context, contentRelease, participantRosterEntry, testRun: persistedRun }) : undefined;

        activityEvents.push(buildWorkspaceActivity({
          tenantId: completedRun.tenantId,
          workspaceId: completedRun.workspaceId,
          eventType: lockOnTermination ? "test_run_locked" : "test_run_completed",
          subjectType: "test_run",
          subjectId: completedRun.testRunId,
          summary: lockOnTermination
            ? `Run '${completedRun.testRunId}' locked after participant termination.`
            : `Run '${completedRun.testRunId}' completed.`,
          details: {
            completedAt: completedRun.completedAt,
            lockOnTermination
          }
        }));
        if (leavingLock) {
          activityEvents.push(buildWorkspaceActivity({
            tenantId: completedRun.tenantId,
            workspaceId: completedRun.workspaceId,
            eventType: "testlet_leave_lock_activated",
            subjectType: "test_run",
            subjectId: completedRun.testRunId,
            summary:
              leavingLock.scope === "testlet"
                ? `Block '${leavingLock.testlet.testletKey}' locked during participant completion.`
                : `Unit '${leavingLock.unit.unitKey}' locked during participant completion.`,
            details: {
              scope: leavingLock.scope,
              testletKey: leavingLock.testlet.testletKey,
              unitKey: leavingLock.unit.unitKey,
              reason: "participant_completion"
            }
          }));
        }

        completionView = completedRun;
        return { testRun: persistedRun, testLogs, activityEvents, controllerEntryActive: false, ...(participantSession ? { participantSession } : {}) };
      });
      return completionView ? { ...completionView, controllerEntry: result.testRun.controllerEntry, stateRevision: result.testRun.stateRevision } : result.testRun;
    }
  };
}
