import { compileBookletRuntimePolicy, parseVeronaUnitResponse } from "@testcenter-rewrite-app/contracts";
import { bookletStarterExitDeniedReasons } from "@testcenter-rewrite-app/contracts/booklet-completeness";
import type {
  ParticipantTestLog,
  ParticipantTestLogEntryInput,
  WorkspaceActivityEvent
} from "@testcenter-rewrite-app/domain";
import { FirstSliceError } from "../first-slice-error.js";
import type { FirstSliceRepository } from "../ports/repository-contracts.js";
import type { ParticipantRuntimePort } from "../ports/participant-contracts.js";
import { normalizeTestRun, resolveParticipantExecutionMode } from "../participant-run-projection.js";
import { requireRuntimeUnitForBooklet } from "../participant-scope.js";
import { withEvaluatedBookletStates } from "./booklet-evaluation.js";
import { normalizeTestRunId } from "./delivery-input.js";
import {
  activateCurrentLeaveLock,
  buildLeaveLockTestStateEntry,
  isUnitLeaveLocked,
  resolveCurrentLeaveLock
} from "./leave-lock.js";
import type { ParticipantLogBuilder } from "./participant-log-builder.js";
import {
  normalizeOptionalResponseUnitKey,
  normalizeOptionalUnitResponse,
  normalizeTransientUnitResponses
} from "./progress-input.js";
import { requireParticipantTestRunUnlocked } from "./run-access.js";
import type { RunMutations } from "./run-mutations.js";
import { resetNonSavingTestRunForEntry } from "./run-reentry.js";
import { resolveTestletCompletenessPolicy } from "./testlet-completeness.js";
import {
  buildTestletTimeLeftTestStateEntry,
  testletTimerStateChanged,
  transitionTestletTimersForRunStatus
} from "./testlet-timer.js";
import {
  cancelTestletTimerAfterLeave,
  interruptTestletTimerAfterLeave,
  resolveLeavingTimedTestlet
} from "./timed-leave.js";
import type { WorkspaceActivity } from "../workspace-activity.js";

export type StarterReturnDependencies = {
  repository: Pick<FirstSliceRepository, "getTestRunById">;
  buildWorkspaceActivity: WorkspaceActivity["buildWorkspaceActivity"];
  buildParticipantTestLogs: ParticipantLogBuilder["buildParticipantTestLogs"];
  mutateRuntimeRun: RunMutations["mutateRuntimeRun"];
};

type StarterReturn = Pick<ParticipantRuntimePort, "prepareStarterExit" | "returnToStarter">;

export function createStarterReturn(dependencies: StarterReturnDependencies): StarterReturn {
  const {
    repository,
    buildWorkspaceActivity,
    buildParticipantTestLogs,
    mutateRuntimeRun
  } = dependencies;

  return {
    async prepareStarterExit(input) {
      const testRunId = normalizeTestRunId(input.testRunId);
      const storedRun = await repository.getTestRunById(testRunId);
      if (!storedRun) throw new FirstSliceError(404, "test_run_not_found", `Test run '${testRunId}' was not found.`);
      let timerEffect: "cancelled" | "interrupted" | null = null;
      const result = await mutateRuntimeRun(storedRun, ({ context, testRun, contentRelease, timestamp, reconcileTimers }) => {
        const testLogs: ParticipantTestLog[] = [];
        const activityEvents: WorkspaceActivityEvent[] = [];
        requireParticipantTestRunUnlocked(testRun);
        if (testRun.status !== "running") throw new FirstSliceError(409, "test_run_not_running", "Only a running Run can prepare a starter exit.");
        const currentUnitKey = normalizeOptionalResponseUnitKey(input.currentUnitKey);
        if (!currentUnitKey || currentUnitKey !== testRun.currentUnitKey) {
          throw new FirstSliceError(409, "starter_exit_unit_changed", "The current unit changed before starter exit preparation.");
        }
        const booklet = contentRelease.runtimeSnapshot.bookletEntries.find(candidate => candidate.bookletKey === testRun.bookletKey);
        const executionMode = resolveParticipantExecutionMode(testRun.executionMode);
        const responseUnitKey = input.responseUnitKey === undefined ? currentUnitKey : normalizeOptionalResponseUnitKey(input.responseUnitKey);
        const unitResponse = normalizeOptionalUnitResponse(input.unitResponse);
        if (responseUnitKey) requireRuntimeUnitForBooklet(contentRelease, testRun.bookletKey, responseUnitKey);
        const transient = normalizeTransientUnitResponses(input.transientUnitResponses);
        if (executionMode.saveResponses && Object.keys(transient).length) {
          throw new FirstSliceError(400, "transient_unit_responses_not_allowed", "transientUnitResponses are only accepted for non-saving execution modes.");
        }
        for (const unitKey of Object.keys(transient)) requireRuntimeUnitForBooklet(contentRelease, testRun.bookletKey, unitKey);
        const evaluationRun = executionMode.saveResponses ? testRun : withEvaluatedBookletStates(booklet, {
          ...testRun, unitResponses: {
            ...testRun.unitResponses, ...transient,
            ...(responseUnitKey && unitResponse != null ? { [responseUnitKey]: unitResponse } : {})
          }
        });
        const response = evaluationRun.unitResponses[currentUnitKey];
        const parsed = response === undefined ? null : parseVeronaUnitResponse(response);
        if (executionMode.forceNaviRestrictions && !testRun.monitorNavigationUnlocked && !isUnitLeaveLocked(booklet, evaluationRun, currentUnitKey)) {
          const reasons = bookletStarterExitDeniedReasons({
            policy: resolveTestletCompletenessPolicy(booklet, currentUnitKey, booklet?.policy ?? compileBookletRuntimePolicy({})),
            presentationProgress: parsed ? parsed.unitState.presentationProgress : response === undefined ? undefined : "complete",
            responseProgress: parsed ? parsed.unitState.responseProgress : response === undefined ? undefined : response.trim() ? "complete" : "none"
          });
          if (reasons.length) throw new FirstSliceError(409, "booklet_starter_return_denied", "The current unit is incomplete.", { currentUnitKey, deniedReasons: reasons });
        }
        const timed = resolveLeavingTimedTestlet(booklet, evaluationRun, null);
        const timer = timed ? testRun.testletTimers?.[timed.testletKey] : null;
        if (!timed || timer?.status !== "running") return null;
        const leave = timed.restrictions?.timeMax?.leave;
        timerEffect = leave === "allowed" ? "cancelled" : !executionMode.forceTimeRestrictions ? "interrupted" : null;
        if (!timerEffect) return null;
        let prepared = timerEffect === "cancelled" ? cancelTestletTimerAfterLeave(testRun, timed.testletKey, timestamp)
          : interruptTestletTimerAfterLeave(testRun, timed.testletKey, timestamp);
        if (timerEffect === "interrupted") {
          prepared = normalizeTestRun({
            ...prepared, testletTimers: {
              ...prepared.testletTimers,
              [timed.testletKey]: { ...prepared.testletTimers![timed.testletKey]!, interruptedAtUnitKey: currentUnitKey }
            }
          });
        }
        if (executionMode.saveResponses && timerEffect === "cancelled") {
          testLogs.push(...buildParticipantTestLogs({
            testRun: prepared,
            batches: [{ entries: [buildTestletTimeLeftTestStateEntry(prepared, timestamp)] }]
          }));
        }
        // Neither preparation nor cancelled confirmation may apply a leave lock,
        // stop the Run, or persist a non-saving Player packet.
        return { testRun: prepared, testLogs, activityEvents };
      });
      return { testRun: result.testRun, timerEffect };
    },
    async returnToStarter(input) {
      const testRunId = normalizeTestRunId(input.testRunId);
      const storedTestRun = await repository.getTestRunById(testRunId);

      if (!storedTestRun) {
        throw new FirstSliceError(
          404,
          "test_run_not_found",
          `Test run '${testRunId}' was not found.`
        );
      }

      const result = await mutateRuntimeRun(storedTestRun, ({ context, testRun, contentRelease, timestamp, reconcileTimers }) => {
        const testLogs: ParticipantTestLog[] = [];
        const activityEvents: WorkspaceActivityEvent[] = [];
        if (input.expectedStatus !== undefined && input.expectedStatus !== context.testRun.status) {
          throw new FirstSliceError(409, "starter_exit_state_changed", "The Run status changed before starter exit confirmation.");
        }
        requireParticipantTestRunUnlocked(testRun);
        if (testRun.status === "completed") {
          return null;
        }

        if (input.currentUnitKey !== undefined &&
          normalizeOptionalResponseUnitKey(input.currentUnitKey) !== testRun.currentUnitKey) {
          throw new FirstSliceError(409, "starter_exit_unit_changed", "The current unit changed before starter exit confirmation.");
        }
        const booklet = contentRelease.runtimeSnapshot.bookletEntries.find(
          candidate => candidate.bookletKey === testRun.bookletKey
        );
        const executionMode = resolveParticipantExecutionMode(
          testRun.executionMode
        );
        const pausedStatusExit = testRun.status === "paused";
        const terminatePausedTest = executionMode.saveResponses && booklet?.policy?.display.silentMode === true &&
          (executionMode.forceTimeRestrictions || executionMode.forceNaviRestrictions);
        if (pausedStatusExit && !terminatePausedTest) {
          // Source's visible status page leaves without a termination, timer
          // change, leave lock or new participant test-state write.
          return null;
        }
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
        const returnEvaluationRun = hasTransientEvaluation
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
          : testRun;
        // A logo exit leaves the current unit in the forward direction. Source
        // checks completeness before any timer/leave-lock confirmation, and a
        // direct API caller must not bypass that decision with confirm flags.
        const currentResponse = returnEvaluationRun.currentUnitKey
          ? returnEvaluationRun.unitResponses[returnEvaluationRun.currentUnitKey] : undefined;
        const parsedResponse = currentResponse === undefined ? null : parseVeronaUnitResponse(currentResponse);
        const completenessDeniedReasons = pausedStatusExit || !returnEvaluationRun.currentUnitKey ||
          !executionMode.forceNaviRestrictions || returnEvaluationRun.monitorNavigationUnlocked ||
          isUnitLeaveLocked(booklet, returnEvaluationRun, returnEvaluationRun.currentUnitKey) ? []
          : bookletStarterExitDeniedReasons({
            policy: resolveTestletCompletenessPolicy(booklet, returnEvaluationRun.currentUnitKey, booklet?.policy ?? compileBookletRuntimePolicy({})),
            presentationProgress: parsedResponse ? parsedResponse.unitState.presentationProgress : currentResponse === undefined ? undefined : "complete",
            responseProgress: parsedResponse ? parsedResponse.unitState.responseProgress : currentResponse === undefined ? undefined : currentResponse.trim() ? "complete" : "none"
          });
        if (completenessDeniedReasons.length > 0) {
          throw new FirstSliceError(409, "booklet_starter_return_denied",
            `Run '${testRunId}' cannot return to the starter before completing the current unit.`, {
            currentUnitKey: testRun.currentUnitKey, deniedReasons: completenessDeniedReasons
          });
        }
        const leavingTimedTestlet = pausedStatusExit ? null : resolveLeavingTimedTestlet(
          booklet,
          returnEvaluationRun,
          null
        );
        const leavePolicy =
          leavingTimedTestlet?.restrictions?.timeMax?.leave ?? null;
        if (
          executionMode.forceTimeRestrictions &&
          leavePolicy === "forbidden"
        ) {
          throw new FirstSliceError(
            409,
            "booklet_starter_return_denied",
            `Run '${testRunId}' cannot return to the starter while the active timed block forbids leaving.`,
            {
              currentUnitKey: testRun.currentUnitKey,
              deniedReasons: ["testlet_time_leave_forbidden"]
            }
          );
        }
        if (
          executionMode.forceTimeRestrictions &&
          leavePolicy === "confirm" &&
          !input.confirmTestletTimeLeave
        ) {
          throw new FirstSliceError(
            409,
            "booklet_starter_return_denied",
            `Run '${testRunId}' cannot return to the starter without confirming that the active timed block will be closed.`,
            {
              currentUnitKey: testRun.currentUnitKey,
              deniedReasons: ["testlet_time_leave_confirmation_required"]
            }
          );
        }
        const leavingLock = !pausedStatusExit && executionMode.forceNaviRestrictions &&
          !(executionMode.forceTimeRestrictions && leavePolicy === "confirm")
          ? resolveCurrentLeaveLock(booklet, returnEvaluationRun, null)
          : null;
        if (leavingLock?.confirm && !input.confirmTestletLeaveLock) {
          throw new FirstSliceError(
            409,
            "booklet_starter_return_denied",
            `Run '${testRunId}' cannot return to the starter without confirming that the active leave lock will be applied.`,
            {
              currentUnitKey: testRun.currentUnitKey,
              deniedReasons: ["testlet_leave_confirmation_required"]
            }
          );
        }

        const timeAdjustedRun =
          leavingTimedTestlet &&
            (leavePolicy === "allowed" ||
              (executionMode.forceTimeRestrictions &&
                leavePolicy === "confirm" &&
                input.confirmTestletTimeLeave))
            ? cancelTestletTimerAfterLeave(
              returnEvaluationRun,
              leavingTimedTestlet.testletKey,
              timestamp
            )
            : leavingTimedTestlet && !executionMode.forceTimeRestrictions
              ? interruptTestletTimerAfterLeave(
                returnEvaluationRun,
                leavingTimedTestlet.testletKey,
                timestamp
              )
              : returnEvaluationRun;
        const returnBaseRun = leavingLock
          ? activateCurrentLeaveLock(timeAdjustedRun, leavingLock)
          : timeAdjustedRun;
        const lockOnTermination =
          executionMode.monitorable &&
          booklet?.policy?.completion.lockOnTermination === true;
        const returnedRun = executionMode.saveResponses
          ? normalizeTestRun({
            ...transitionTestletTimersForRunStatus(
              returnBaseRun,
              "paused",
              timestamp
            ),
            locked: lockOnTermination,
            updatedAt: timestamp,
            completedAt: null
          })
          : resetNonSavingTestRunForEntry({
            booklet,
            testRun: returnBaseRun,
            timestamp
          });

        if (executionMode.saveResponses) {
          const returnedStateEntries: ParticipantTestLogEntryInput[] = [];
          if (testletTimerStateChanged(testRun, returnedRun)) {
            returnedStateEntries.push(
              buildTestletTimeLeftTestStateEntry(returnedRun, timestamp)
            );
          }
          if (leavingLock) {
            returnedStateEntries.push(
              buildLeaveLockTestStateEntry({
                booklet,
                testRun: returnedRun,
                leaveLock: leavingLock,
                timestamp: Date.parse(timestamp)
              })
            );
          }
          returnedStateEntries.push({
            key: "CONTROLLER",
            timeStamp: Date.parse(timestamp),
            content: pausedStatusExit
              ? "TERMINATED_PAUSED"
              : lockOnTermination ? "LOCKED" : "TERMINATED"
          });
          if (pausedStatusExit && lockOnTermination) {
            // Source patchLock stores this event separately from CONTROLLER;
            // it keeps the terminal paused state when setting tests.locked.
            returnedStateEntries.push({ key: "BOOKLETLOCKEDbyTESTEE", timeStamp: Date.parse(timestamp), content: "" });
          }
          testLogs.push(...buildParticipantTestLogs({
            testRun: returnedRun,
            batches: [{ entries: returnedStateEntries }]
          }));
        }

        activityEvents.push(buildWorkspaceActivity({
          tenantId: returnedRun.tenantId,
          workspaceId: returnedRun.workspaceId,
          eventType: lockOnTermination
            ? "test_run_locked"
            : "test_run_returned_to_starter",
          subjectType: "test_run",
          subjectId: returnedRun.testRunId,
          summary: lockOnTermination
            ? `Run '${returnedRun.testRunId}' locked after participant termination.`
            : `Run '${returnedRun.testRunId}' returned to the participant starter.`,
          details: {
            currentUnitKey: returnedRun.currentUnitKey,
            lockOnTermination,
            executionMode: executionMode.mode
          }
        }));
        if (leavingLock) {
          activityEvents.push(buildWorkspaceActivity({
            tenantId: returnedRun.tenantId,
            workspaceId: returnedRun.workspaceId,
            eventType: "testlet_leave_lock_activated",
            subjectType: "test_run",
            subjectId: returnedRun.testRunId,
            summary:
              leavingLock.scope === "testlet"
                ? `Block '${leavingLock.testlet.testletKey}' locked while returning to the starter.`
                : `Unit '${leavingLock.unit.unitKey}' locked while returning to the starter.`,
            details: {
              scope: leavingLock.scope,
              testletKey: leavingLock.testlet.testletKey,
              unitKey: leavingLock.unit.unitKey,
              reason: "participant_starter_return"
            }
          }));
        }

        return { testRun: returnedRun, testLogs, activityEvents, controllerEntryActive: false };
      });
      return result.testRun;
    }
  };
}
