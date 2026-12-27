import { mergeVeronaSharedParameters, parseVeronaUnitResponse } from "@testcenter-rewrite-app/contracts";
import type { ParticipantTestLogEntryInput, TestRun } from "@testcenter-rewrite-app/domain";
import { FirstSliceError } from "../first-slice-error.js";
import type { FirstSliceRepository } from "../ports/repository-contracts.js";
import type { ParticipantRuntimePort } from "../ports/participant-contracts.js";
import { normalizeTestRun, resolveParticipantExecutionMode } from "../participant-run-projection.js";
import { requireRuntimeUnitForBooklet } from "../participant-scope.js";
import {
  buildBookletStatesTestStateEntry,
  buildSharedParametersTestStateEntry,
  hasAdaptiveResponseChange,
  hasCompleteBookletStatesSnapshot,
  withEvaluatedBookletStates
} from "./booklet-evaluation.js";
import { requireBookletNavigationAllowed } from "./booklet-navigation.js";
import {
  normalizeOptionalParticipantDeliveryId,
  normalizeTestRunId
} from "./delivery-input.js";
import {
  normalizeOptionalParticipantResponseTimestamp,
  participantProgressPayloadSha256
} from "./delivery-protocol.js";
import {
  activateCurrentLeaveLock,
  buildLeaveLockTestStateEntry,
  resolveCurrentLeaveLock
} from "./leave-lock.js";
import type { ParticipantLogBuilder } from "./participant-log-builder.js";
import { findParticipantRosterEntryByLoginKey } from "./participant-lookup.js";
import type { ParticipantSessions } from "./participant-sessions.js";
import { assertParticipantAccessWindow } from "./participant-window.js";
import {
  normalizeOptionalCurrentUnitKey,
  normalizeOptionalResponseUnitKey,
  normalizeOptionalUnitResponse,
  normalizeTestRunProgressStatus,
  normalizeTransientUnitResponses
} from "./progress-input.js";
import { requireParticipantTestRunUnlocked } from "./run-access.js";
import type { SerializeTestRunMutation } from "./run-mutation-queue.js";
import type { RunMutations } from "./run-mutations.js";
import type { RuntimeReleases } from "./runtime-releases.js";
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

export type ParticipantProgressDependencies = {
  repository: Pick<FirstSliceRepository,
    | "getContentReleaseById"
    | "getTestRunById"
    | "listParticipantRosterEntriesByWorkspace"
    | "mutateParticipantRun"
    | "saveParticipantTestLogs"
  >;
  now: () => string;
  requireRuntimeContentRelease: RuntimeReleases["requireRuntimeContentRelease"];
  serializeTestRunMutation: SerializeTestRunMutation;
  buildWorkspaceActivity: WorkspaceActivity["buildWorkspaceActivity"];
  buildParticipantTestLogs: ParticipantLogBuilder["buildParticipantTestLogs"];
  requireAccessibleParticipantSession: ParticipantSessions["requireAccessibleParticipantSession"];
  prepareEffectiveTestletTimerState: RunMutations["prepareEffectiveTestletTimerState"];
  orderedParticipantResponse: RunMutations["orderedParticipantResponse"];
};

type ParticipantProgress = Pick<ParticipantRuntimePort, "saveProgress" | "saveTestLogs">;

export function createParticipantProgress(dependencies: ParticipantProgressDependencies): ParticipantProgress {
  const {
    repository,
    now,
    requireRuntimeContentRelease,
    serializeTestRunMutation,
    buildWorkspaceActivity,
    buildParticipantTestLogs,
    requireAccessibleParticipantSession,
    prepareEffectiveTestletTimerState,
    orderedParticipantResponse
  } = dependencies;

  return {
    async saveProgress(input) {
      const testRunId = normalizeTestRunId(input.testRunId);
      const responseTimestamp = normalizeOptionalParticipantResponseTimestamp(input.responseTimestamp);
      const responseOnly = input.responseOnly === undefined ? false : input.responseOnly;
      if (typeof responseOnly !== "boolean" || responseOnly && (
        input.currentUnitKey !== undefined || !normalizeOptionalResponseUnitKey(input.responseUnitKey) ||
        input.confirmTestletTimeLeave !== undefined && input.confirmTestletTimeLeave !== false ||
        input.confirmTestletLeaveLock !== undefined && input.confirmTestletLeaveLock !== false
      )) {
        throw new FirstSliceError(400, "participant_response_delivery_invalid",
          "Response-only deliveries require an explicit responseUnitKey and cannot request navigation or leave confirmations.");
      }
      return serializeTestRunMutation(testRunId, async () => {
        const deliveryId = normalizeOptionalParticipantDeliveryId(
          input.deliveryId
        );
        const storedTestRun = await repository.getTestRunById(testRunId);

      if (!storedTestRun) {
        throw new FirstSliceError(
          404,
          "test_run_not_found",
          `Test run '${testRunId}' was not found.`
        );
      }

      const parent = await requireAccessibleParticipantSession(storedTestRun.participantSessionId);
      const participantRosterEntry = await findParticipantRosterEntryByLoginKey(repository, parent.tenantId, parent.workspaceId, parent.loginKey);

      const contentRelease = await requireRuntimeContentRelease(
        repository,
        storedTestRun.contentReleaseId
      );
      if (input.logs != null && !Array.isArray(input.logs)) {
        throw new FirstSliceError(
          400,
          "participant_test_logs_invalid",
          "Participant test logs must be an array."
        );
      }
      const incomingLogBatches = input.logs ?? [];
      for (const batch of incomingLogBatches) {
        const unitKey =
          batch?.unitKey == null ? null : String(batch.unitKey).trim() || null;
        if (unitKey) {
          requireRuntimeUnitForBooklet(
            contentRelease,
            storedTestRun.bookletKey,
            unitKey
          );
        }
      }
      let timerCompletedBeforeProgress = false;
      const result = await repository.mutateParticipantRun({ ...storedTestRun, deliveryId }, context => {
      const timestamp = now();
      assertParticipantAccessWindow(participantRosterEntry, timestamp, context.participantSession.validUntil);
      const before = prepareEffectiveTestletTimerState({ contentRelease, context, participantRosterEntry, timestamp });
      const testRun = normalizeTestRun(before.effect.testRun);
      const executionMode = resolveParticipantExecutionMode(
        testRun.executionMode
      );
      const deliveryPayload = {
        status: normalizeTestRunProgressStatus(input.status),
        currentUnitKey: input.currentUnitKey,
        responseUnitKey: input.responseUnitKey,
        confirmTestletTimeLeave: input.confirmTestletTimeLeave ?? false,
        confirmTestletLeaveLock: input.confirmTestletLeaveLock ?? false,
        ...(executionMode.saveResponses ? {
          unitResponse: normalizeOptionalUnitResponse(input.unitResponse), responseTimestamp,
          transientUnitResponses: input.transientUnitResponses, logs: incomingLogBatches
        } : {})
      };
      const legacyPayloadSha256 = deliveryId ? participantProgressPayloadSha256(deliveryPayload) : undefined;
      const payloadSha256 = responseOnly && deliveryId
        ? participantProgressPayloadSha256({ ...deliveryPayload, responseOnly: true }) : legacyPayloadSha256;
      if (context.progressDelivery) {
        // Upgraded outbox transport can acknowledge the same legacy request.
        // A newly accepted response-only receipt still binds its delivery mode.
        if (context.progressDelivery.payloadSha256 !== payloadSha256 &&
          (!responseOnly || context.progressDelivery.payloadSha256 !== legacyPayloadSha256)) {
          throw new FirstSliceError(409, "participant_delivery_conflict", "An accepted deliveryId cannot be reused for different progress.");
        }
        return before.changed ? before.effect : null;
      }
      // Original's owned response/state writes remain valid after a booklet
      // lock. Response-only packets cannot navigate, resume, unlock or replace
      // the accepted controller projection; late buffered answers still save.
      if (!responseOnly) requireParticipantTestRunUnlocked(testRun);
      const booklet = contentRelease.runtimeSnapshot.bookletEntries.find(
        candidate => candidate.bookletKey === testRun.bookletKey
      );
      if (testRun.status === "completed") {
        timerCompletedBeforeProgress = true;
        return before.changed ? before.effect : null;
      }

      const hasCurrentUnitKeyInput = input.currentUnitKey !== undefined;
      const nextCurrentUnitKey = hasCurrentUnitKeyInput
        ? normalizeOptionalCurrentUnitKey(input.currentUnitKey)
        : testRun.currentUnitKey;
      const monitorPauseActive =
        testRun.status === "paused" && testRun.pauseSource === "monitor";
      if (
        monitorPauseActive &&
        hasCurrentUnitKeyInput &&
        nextCurrentUnitKey !== testRun.currentUnitKey
      ) {
        throw new FirstSliceError(
          409,
          "test_run_monitor_paused",
          `Test run '${testRunId}' is paused by a monitor and cannot navigate until the monitor resumes it.`
        );
      }
      let nextUnitResponse = normalizeOptionalUnitResponse(input.unitResponse);
      const hasResponseUnitKeyInput = input.responseUnitKey !== undefined;
      const responseUnitKey = hasResponseUnitKeyInput
        ? normalizeOptionalResponseUnitKey(input.responseUnitKey)
        : hasCurrentUnitKeyInput
          ? nextCurrentUnitKey
          : testRun.currentUnitKey;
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
      const responseRun = executionMode.saveResponses && responseUnitKey && nextUnitResponse != null
        ? orderedParticipantResponse({ testRun, unitKey: responseUnitKey, response: nextUnitResponse, responseTimestamp, timestamp })
        : testRun;
      if (executionMode.saveResponses && responseUnitKey && nextUnitResponse != null) {
        nextUnitResponse = responseRun.unitResponses[responseUnitKey]!;
      }
      const hasAdaptiveInput =
        Object.keys(transientUnitResponses).length > 0 ||
        Boolean(
          responseUnitKey && nextUnitResponse != null &&
          (!executionMode.saveResponses ||
            hasAdaptiveResponseChange(testRun.unitResponses[responseUnitKey], nextUnitResponse))
        );
      // Use the same effective snapshot to authorize and commit navigation.
      let evaluationRun = responseRun;
      if (hasAdaptiveInput || !responseRun.bookletStates ||
          !hasCompleteBookletStatesSnapshot(booklet, responseRun)) {
        const unitResponses = executionMode.saveResponses
          ? responseRun.unitResponses
          : {
              ...responseRun.unitResponses,
              ...transientUnitResponses,
              ...(responseUnitKey && nextUnitResponse != null
                ? { [responseUnitKey]: nextUnitResponse }
                : {})
            };
        evaluationRun = withEvaluatedBookletStates(booklet, { ...responseRun, unitResponses });
      }
      let navigationTestRun = responseRun;
      let activatedLeaveLock: ReturnType<
        typeof resolveCurrentLeaveLock
      > = null;
      if (nextCurrentUnitKey && !monitorPauseActive) {
        requireRuntimeUnitForBooklet(
          contentRelease,
          testRun.bookletKey,
          nextCurrentUnitKey
        );
        requireBookletNavigationAllowed({
          contentRelease,
          testRun: evaluationRun,
          targetUnitKey: nextCurrentUnitKey,
          confirmTestletTimeLeave: input.confirmTestletTimeLeave,
          confirmTestletLeaveLock: input.confirmTestletLeaveLock
        });
        const leavingTimedTestlet = resolveLeavingTimedTestlet(
          booklet,
          testRun,
          nextCurrentUnitKey
        );
        const leavePolicy =
          leavingTimedTestlet?.restrictions?.timeMax?.leave ?? null;
        if (
          leavingTimedTestlet &&
          (leavePolicy === "allowed" ||
            (executionMode.forceTimeRestrictions &&
              leavePolicy === "confirm" &&
              input.confirmTestletTimeLeave))
        ) {
          navigationTestRun = cancelTestletTimerAfterLeave(
            navigationTestRun,
            leavingTimedTestlet.testletKey,
            timestamp
          );
        } else if (
          leavingTimedTestlet &&
          !executionMode.forceTimeRestrictions
        ) {
          navigationTestRun = interruptTestletTimerAfterLeave(
            navigationTestRun,
            leavingTimedTestlet.testletKey,
            timestamp
          );
        }
        activatedLeaveLock = executionMode.forceNaviRestrictions
          ? resolveCurrentLeaveLock(
              booklet,
              testRun,
              nextCurrentUnitKey
            )
          : null;
        if (activatedLeaveLock) {
          navigationTestRun = activateCurrentLeaveLock(
            navigationTestRun,
            activatedLeaveLock
          );
        }
      }

      const reportedSharedParameters =
        nextUnitResponse == null
          ? undefined
          : parseVeronaUnitResponse(nextUnitResponse)?.playerState
              ?.sharedParameters;
      const nextSharedParameters = executionMode.saveResponses ? navigationTestRun.sharedParameters : mergeVeronaSharedParameters(
        navigationTestRun.sharedParameters, reportedSharedParameters
      );
      const requestedStatus = normalizeTestRunProgressStatus(input.status);
      const nextStatus = responseOnly ? testRun.status : monitorPauseActive ? "paused" : requestedStatus;
      const statusAdjustedRun = responseOnly ? navigationTestRun : transitionTestletTimersForRunStatus(
        navigationTestRun,
        monitorPauseActive ? "paused" : requestedStatus,
        timestamp
      );

      const updatedRun: TestRun = {
        ...statusAdjustedRun,
        status: nextStatus,
        pauseSource:
          responseOnly ? testRun.pauseSource : nextStatus === "paused"
            ? monitorPauseActive
              ? "monitor"
              : "participant"
            : undefined,
        currentUnitKey: nextCurrentUnitKey,
        bookletStates: evaluationRun.bookletStates,
        sharedParameters: nextSharedParameters,
        updatedAt: timestamp
      };
      const logTimestamp = Date.parse(timestamp);
      const runtimeLogBatches: Array<{
        unitKey?: string | null;
        originalUnitId?: string | null;
        entries: ParticipantTestLogEntryInput[];
      }> = [];
      const testStateEntries: ParticipantTestLogEntryInput[] = [];
      if (
        responseUnitKey &&
        nextUnitResponse != null &&
        Object.keys(updatedRun.bookletStates ?? {}).length > 0
      ) {
        testStateEntries.push(
          buildBookletStatesTestStateEntry(updatedRun, timestamp)
        );
      }
      if (
        JSON.stringify(updatedRun.sharedParameters ?? []) !==
        JSON.stringify(testRun.sharedParameters ?? [])
      ) {
        testStateEntries.push(
          buildSharedParametersTestStateEntry(updatedRun, timestamp)
        );
      }
      if (testletTimerStateChanged(testRun, updatedRun)) {
        testStateEntries.push(
          buildTestletTimeLeftTestStateEntry(updatedRun, timestamp)
        );
      }
      if (nextCurrentUnitKey !== testRun.currentUnitKey) {
        testStateEntries.push({
          key: "CURRENT_UNIT_ID",
          timeStamp: logTimestamp,
          content: nextCurrentUnitKey ?? ""
        });
      }
      if (nextStatus !== testRun.status) {
        testStateEntries.push({
          key: "CONTROLLER",
          timeStamp: logTimestamp,
          content: nextStatus.toUpperCase()
        });
      }
      if (activatedLeaveLock) {
        testStateEntries.push(
          buildLeaveLockTestStateEntry({
            booklet,
            testRun: updatedRun,
            leaveLock: activatedLeaveLock,
            timestamp: logTimestamp
          })
        );
      }
      if (testStateEntries.length > 0) {
        runtimeLogBatches.push({ entries: testStateEntries });
      }
      if (responseUnitKey && nextUnitResponse != null) {
        runtimeLogBatches.push({
          unitKey: responseUnitKey,
          originalUnitId: responseUnitKey,
          entries: [{
            key: "RESPONSE_SAVED",
            timeStamp: logTimestamp,
            content: `${nextUnitResponse.length} characters`
          }]
        });
      }
      const participantTestLogs = executionMode.saveResponses
        ? buildParticipantTestLogs({
            testRun: updatedRun,
            deliveryId,
            batches: [...incomingLogBatches, ...runtimeLogBatches]
          })
        : [];
      const after = prepareEffectiveTestletTimerState({ contentRelease, participantRosterEntry, timestamp,
        context: { ...context, testRun: { ...updatedRun, executionMode: context.testRun.executionMode,
          bookletAssignmentKey: context.testRun.bookletAssignmentKey } } });
      const effectiveRun = after.effect.testRun;
      const activityEvents = [...before.effect.activityEvents, ...after.effect.activityEvents];
      activityEvents.push(buildWorkspaceActivity({
        ...(deliveryId
          ? {
              activityEventId:
                `delivery:${updatedRun.testRunId}:${deliveryId}:activity:progress`
            }
          : {}),
        tenantId: effectiveRun.tenantId,
        workspaceId: effectiveRun.workspaceId,
        eventType: "test_run_progress_saved",
        subjectType: "test_run",
        subjectId: effectiveRun.testRunId,
        summary: `Progress saved for run '${effectiveRun.testRunId}'.`,
        details: {
          status: effectiveRun.status,
          currentUnitKey: effectiveRun.currentUnitKey,
          bookletStates: effectiveRun.bookletStates,
          executionMode: executionMode.mode,
          responsesPersisted: executionMode.saveResponses
        }
      }));
      if (activatedLeaveLock) {
        activityEvents.push(buildWorkspaceActivity({
          ...(deliveryId
            ? {
                activityEventId:
                  `delivery:${updatedRun.testRunId}:${deliveryId}:activity:leave-lock`
              }
            : {}),
          tenantId: effectiveRun.tenantId,
          workspaceId: effectiveRun.workspaceId,
          eventType: "testlet_leave_lock_activated",
          subjectType: "test_run",
          subjectId: effectiveRun.testRunId,
          summary:
            activatedLeaveLock.scope === "testlet"
              ? `Block '${activatedLeaveLock.testlet.testletKey}' locked after it was left.`
              : `Unit '${activatedLeaveLock.unit.unitKey}' locked after it was left.`,
          details: {
            scope: activatedLeaveLock.scope,
            testletKey: activatedLeaveLock.testlet.testletKey,
            unitKey: activatedLeaveLock.unit.unitKey,
            nextUnitKey: effectiveRun.currentUnitKey
          }
        }));
      }
      const participantSession = after.effect.participantSession ?? before.effect.participantSession;
      return { testRun: effectiveRun,
        testLogs: [...before.effect.testLogs, ...participantTestLogs, ...after.effect.testLogs], activityEvents,
        ...(executionMode.saveResponses && (hasCurrentUnitKeyInput || testStateEntries.length) ? {originalResultTestStateAt: timestamp} : {}),
        ...(deliveryId && payloadSha256 ? { progressDelivery: {
          testRunId, participantSessionId: context.testRun.participantSessionId,
          tenantId: context.testRun.tenantId, workspaceId: context.testRun.workspaceId,
          contentReleaseId: context.testRun.contentReleaseId, deliveryId, payloadSha256, acceptedAt: timestamp
        } } : {}),
        ...(participantSession ? { participantSession } : {}) };
      });
      if (!result) throw new FirstSliceError(409, "test_run_scope_changed", "The selected Run no longer belongs to its participant scope.");
      if (timerCompletedBeforeProgress) throw new FirstSliceError(409, "test_run_already_completed", `Test run '${testRunId}' is already completed.`);
      return normalizeTestRun(result.testRun);
      });
    },
    async saveTestLogs(input) {
      const testRunId = normalizeTestRunId(input.testRunId);
      const deliveryId = normalizeOptionalParticipantDeliveryId(
        input.deliveryId
      );
      const storedTestRun = await repository.getTestRunById(testRunId);
      if (!storedTestRun) {
        throw new FirstSliceError(
          404,
          "test_run_not_found",
          `Test run '${testRunId}' was not found.`
        );
      }

      await requireAccessibleParticipantSession(
        storedTestRun.participantSessionId
      );
      const contentRelease = await requireRuntimeContentRelease(
        repository,
        storedTestRun.contentReleaseId
      );
      if (!Array.isArray(input.logs)) {
        throw new FirstSliceError(
          400,
          "participant_test_logs_invalid",
          "Participant test logs must be an array."
        );
      }
      for (const batch of input.logs) {
        const unitKey =
          batch?.unitKey == null ? null : String(batch.unitKey).trim() || null;
        if (unitKey) {
          requireRuntimeUnitForBooklet(
            contentRelease,
            storedTestRun.bookletKey,
            unitKey
          );
        }
      }

      const testRun = normalizeTestRun(storedTestRun);
      const executionMode = resolveParticipantExecutionMode(
        testRun.executionMode
      );
      if (!executionMode.saveResponses) {
        return 0;
      }
      const participantTestLogs = buildParticipantTestLogs({
        testRun,
        deliveryId,
        batches: input.logs
      });
      if (participantTestLogs.length > 0) {
        await repository.saveParticipantTestLogs(participantTestLogs);
      }
      return participantTestLogs.length;
    }
  };
}
