import type {
  ParticipantRunCommandEffect,
  ParticipantTestLogEntryInput,
  TestRun,
  WorkspaceActivityEvent
} from "@testcenter-rewrite-app/domain";
import { FirstSliceError } from "../first-slice-error.js";
import type { FirstSliceRepository } from "../ports/repository-contracts.js";
import type { ParticipantRuntimePort } from "../ports/participant-contracts.js";
import {
  participantControllerDispatchSuperseded,
  validParticipantControllerDispatch
} from "../participant-controller-dispatch.js";
import { ParticipantNativeCommandError } from "../participant-native-command.js";
import { ParticipantRunCommandApplicationError } from "../participant-run-commands.js";
import { normalizeTestRun, resolveParticipantExecutionMode } from "../participant-run-projection.js";
import { projectSupersededParticipantTermination } from "../participant-terminal-continuation.js";
import { normalizeParticipantSessionId, normalizeTestRunId } from "./delivery-input.js";
import { requireCommandCompletionProtocol } from "./delivery-protocol.js";
import { formatOriginalMonitorCommandLogContent } from "./monitor-command-input.js";
import type { ParticipantLogBuilder } from "./participant-log-builder.js";
import { getSelectedParticipantSessionRun } from "./participant-session-scope.js";
import type { ParticipantSessions } from "./participant-sessions.js";
import { projectParticipantRunCommand } from "./run-command.js";
import type { SerializeTestRunMutation } from "./run-mutation-queue.js";
import type { RuntimeReleases } from "./runtime-releases.js";
import {
  activateCurrentTestletTimer,
  buildTestletTimeLeftTestStateEntry,
  testletTimerStateChanged
} from "./testlet-timer.js";
import { getTestletTimerRemainingSeconds } from "../runtime-booklet-path.js";

export type ParticipantCommandsDependencies = {
  repository: Pick<FirstSliceRepository,
    | "acknowledgeParticipantRunCommand"
    | "applyParticipantRunCommand"
    | "getContentReleaseById"
    | "getTestRunById"
    | "listPendingParticipantRunCommands"
    | "listTestRunsByParticipantSessionId"
  >;
  idGenerator: () => string;
  now: () => string;
  requireRuntimeContentRelease: RuntimeReleases["requireRuntimeContentRelease"];
  serializeTestRunMutation: SerializeTestRunMutation;
  buildParticipantTestLogs: ParticipantLogBuilder["buildParticipantTestLogs"];
  requireAccessibleParticipantSession: ParticipantSessions["requireAccessibleParticipantSession"];
};

type ParticipantCommands = Pick<ParticipantRuntimePort,
  | "listPendingCommands"
  | "acknowledgeCommand"
  | "executeCommand"
>;

export function createParticipantCommands(dependencies: ParticipantCommandsDependencies): ParticipantCommands {
  const {
    repository,
    idGenerator,
    now,
    requireRuntimeContentRelease,
    serializeTestRunMutation,
    buildParticipantTestLogs,
    requireAccessibleParticipantSession
  } = dependencies;

  return {
    async listPendingCommands(input) {
      const session = await requireAccessibleParticipantSession(normalizeParticipantSessionId(input.participantSessionId));
      const run = await getSelectedParticipantSessionRun(repository, session, normalizeTestRunId(input.testRunId));
      if (!run || !resolveParticipantExecutionMode(run.executionMode).receiveRemoteCommands) return [];
      return repository.listPendingParticipantRunCommands({
        tenantId: session.tenantId, workspaceId: session.workspaceId,
        participantSessionId: session.participantSessionId, testRunId: run.testRunId
      });
    },
    async acknowledgeCommand(input) {
      const session = await requireAccessibleParticipantSession(normalizeParticipantSessionId(input.participantSessionId));
      const run = await getSelectedParticipantSessionRun(repository, session, normalizeTestRunId(input.testRunId));
      if (!run || !resolveParticipantExecutionMode(run.executionMode).receiveRemoteCommands) {
        throw new FirstSliceError(409, "participant_commands_disabled", "This Run does not receive remote commands.");
      }
      const commandId = input.commandId?.trim();
      if (!commandId || commandId.length > 160) {
        throw new FirstSliceError(400, "invalid_participant_command_id", "A command identifier is required.");
      }
      const command = await repository.acknowledgeParticipantRunCommand({
        tenantId: session.tenantId, workspaceId: session.workspaceId,
        participantSessionId: session.participantSessionId, testRunId: run.testRunId,
        commandId, acknowledgedAt: now()
      });
      if (!command) throw new FirstSliceError(404, "participant_command_not_found", "The command was not found in the selected Run.");
      return command;
    },
    async executeCommand(input) {
      requireCommandCompletionProtocol(input.commandCompletion);
      if (input.controllerDispatch !== undefined && !validParticipantControllerDispatch(input.controllerDispatch)) {
        throw new FirstSliceError(400, "participant_controller_dispatch_invalid", "The controller dispatch is invalid.");
      }
      const session = await requireAccessibleParticipantSession(normalizeParticipantSessionId(input.participantSessionId));
      const selected = await getSelectedParticipantSessionRun(repository, session, normalizeTestRunId(input.testRunId));
      if (!selected || !resolveParticipantExecutionMode(selected.executionMode).receiveRemoteCommands) {
        throw new FirstSliceError(409, "participant_commands_disabled", "This Run does not receive remote commands.");
      }
      const commandId = input.commandId?.trim();
      if (!commandId || commandId.length > 160) throw new FirstSliceError(400, "invalid_participant_command_id", "A command identifier is required.");
      if (input.controllerStatus !== undefined && !["RUNNING", "PAUSED", "ERROR", "TERMINATED", "TERMINATED_PAUSED"].includes(input.controllerStatus) ||
          input.terminationNoop !== undefined && (input.terminationNoop !== true || input.controllerStatus !== "TERMINATED")) {
        throw new FirstSliceError(400, "participant_command_controller_status_invalid", "The observed controller status is invalid.");
      }
      const contentRelease = await requireRuntimeContentRelease(repository, selected.contentReleaseId);
      const executedAt = now();
      try {
        const result = await serializeTestRunMutation(selected.testRunId, () => repository.applyParticipantRunCommand({
          tenantId: session.tenantId, workspaceId: session.workspaceId, participantSessionId: session.participantSessionId,
          testRunId: selected.testRunId, commandId, executedAt
        }, context => {
          const project = (): ParticipantRunCommandEffect => {
          if (input.terminationNoop && (!context.command.effectsDeferred || !["complete", "complete_and_lock"].includes(context.command.commandType))) {
            throw new FirstSliceError(400, "participant_command_controller_status_invalid", "Only a deferred terminal command can take the terminal early return.");
          }
          // Legacy records already changed the Run at issuance. Do not repeat their effects.
          if (!context.command.effectsDeferred) return { testRun: context.testRun, testLogs: [], activityEvents: [] };
          const { command, participantSession } = context;
          const testRun = normalizeTestRun(context.testRun);
          const mode = resolveParticipantExecutionMode(testRun.executionMode);
          if (!mode.receiveRemoteCommands) throw new FirstSliceError(409, "participant_commands_disabled", "This Run does not receive remote commands.");
          if (input.terminationNoop) {
            const content = formatOriginalMonitorCommandLogContent({ commandType: command.commandType, targetUnitKey: command.targetUnitKey,
              reopenedClosedTestlet: false, remainingSeconds: command.remainingSeconds });
            return { terminationNoop: true, testRun: context.testRun,
              testLogs: mode.saveResponses && content ? buildParticipantTestLogs({ testRun: context.testRun,
                batches: [{ entries: [{ key: "command executed", timeStamp: Date.parse(executedAt), content }] }] }) : [], activityEvents: [] };
          }
          if (command.commandType !== "debug" && participantControllerDispatchSuperseded(context.testRun, input.controllerDispatch)) {
            const content = formatOriginalMonitorCommandLogContent({ commandType: command.commandType, targetUnitKey: command.targetUnitKey,
              reopenedClosedTestlet: false, remainingSeconds: command.remainingSeconds });
            if (input.commandCompletion === "browser-v1" && ["complete", "complete_and_lock"].includes(command.commandType)) {
              const entries: ParticipantTestLogEntryInput[] = [{ key: "command executed", timeStamp: Date.parse(executedAt), content: content ?? "" }];
              if (command.commandType === "complete_and_lock") entries.unshift({ key: "locked by monitor", timeStamp: Date.parse(executedAt), content: command.actorId ?? "" });
              return { ...projectSupersededParticipantTermination(context.testRun, participantSession, command.commandType === "complete_and_lock", executedAt),
                testLogs: mode.saveResponses ? buildParticipantTestLogs({ testRun: context.testRun, batches: [{ entries }] }) : [], activityEvents: [] };
            }
            return { testRun: context.testRun, superseded: true, controllerDispatch: input.controllerDispatch,
              testLogs: mode.saveResponses && content ? buildParticipantTestLogs({ testRun: context.testRun,
                batches: [{ entries: [{ key: "command executed", timeStamp: Date.parse(executedAt), content }] }] }) : [], activityEvents: [] };
          }
          if (command.commandType === "debug") {
            // Debug changes the browser pane only. It must not resume an
            // ERROR/paused controller, restart timers or rewrite Run data.
            const content = formatOriginalMonitorCommandLogContent({ commandType: "debug", debugArguments: command.debugArguments,
              targetUnitKey: null, reopenedClosedTestlet: false, remainingSeconds: null })!;
            return { testRun: context.testRun,
              testLogs: mode.saveResponses ? buildParticipantTestLogs({ testRun: context.testRun,
                batches: [{ entries: [{ key: "command executed", timeStamp: Date.parse(executedAt), content }] }] }) : [],
              activityEvents: [{ activityEventId: idGenerator(), tenantId: testRun.tenantId, workspaceId: testRun.workspaceId,
                eventType: "monitor_run_command_executed", actorId: command.actorId, subjectType: "test_run", subjectId: testRun.testRunId,
                occurredAt: executedAt, summary: `Monitor command 'debug' executed for run '${testRun.testRunId}'.`,
                details: { commandId: command.commandId, commandType: "debug", debugArguments: command.debugArguments ?? [],
                  previousStatus: testRun.status, nextStatus: testRun.status, previousUnitKey: testRun.currentUnitKey,
                  currentUnitKey: testRun.currentUnitKey, participantSessionId: participantSession.participantSessionId } }] };
          }
          const projected = projectParticipantRunCommand({ contentRelease, testRun, commandType: command.commandType,
            targetUnitKey: command.targetUnitKey, remainingSeconds: command.remainingSeconds, timestamp: executedAt, controllerStatus: input.controllerStatus });
          const terminal = command.commandType === "complete" || command.commandType === "complete_and_lock";
          const activated = terminal || command.commandType === "resume" ? { testRun: projected.testRun, startedTestletKey: projected.startedTestletKey ?? null }
            : activateCurrentTestletTimer(contentRelease, projected.testRun, executedAt);
          // Runtime normalization supplies defaults for legacy snapshots,
          // but a command must retain the stored immutable assignment and
          // execution-mode identities under the repository's strict guard.
          const nextRun: TestRun = { ...activated.testRun,
            executionMode: context.testRun.executionMode,
            bookletAssignmentKey: context.testRun.bookletAssignmentKey };
          const logs: ParticipantTestLogEntryInput[] = [];
          const previousController = input.controllerStatus ?? testRun.status.toUpperCase();
          const controller = terminal ? previousController === "PAUSED" ? "TERMINATED_PAUSED" : "TERMINATED" : nextRun.status.toUpperCase();
          if (terminal || controller !== previousController) logs.push({ key: "CONTROLLER", timeStamp: Date.parse(executedAt), content: controller });
          if (nextRun.currentUnitKey !== testRun.currentUnitKey) logs.push({ key: "CURRENT_UNIT_ID", timeStamp: Date.parse(executedAt), content: nextRun.currentUnitKey ?? "" });
          if (testletTimerStateChanged(testRun, nextRun)) logs.unshift(buildTestletTimeLeftTestStateEntry(nextRun, executedAt));
          const reopened = command.commandType === "goto" && projected.adjustedTestletKey != null && command.remainingSeconds != null &&
            projected.previousTimer != null && (projected.previousTimer.status === "expired" || projected.previousTimer.status === "cancelled" ||
            getTestletTimerRemainingSeconds(projected.previousTimer, executedAt) <= 0);
          const logContent = formatOriginalMonitorCommandLogContent({ commandType: command.commandType, targetUnitKey: command.targetUnitKey,
            reopenedClosedTestlet: reopened, remainingSeconds: command.remainingSeconds });
          if (logContent) logs.push({ key: "command executed", timeStamp: Date.parse(executedAt), content: logContent });
          if (command.commandType === "complete_and_lock") logs.push({ key: "locked by monitor", timeStamp: Date.parse(executedAt), content: command.actorId ?? "" });
          const activityEvents: WorkspaceActivityEvent[] = [{ activityEventId: idGenerator(), tenantId: testRun.tenantId,
            workspaceId: testRun.workspaceId, eventType: "monitor_run_command_executed", actorId: command.actorId, subjectType: "test_run",
            subjectId: testRun.testRunId, occurredAt: executedAt, summary: `Monitor command '${command.commandType}' executed for run '${testRun.testRunId}'.`,
            details: { commandId: command.commandId, commandType: command.commandType, previousStatus: testRun.status, nextStatus: nextRun.status,
              previousLocked: testRun.locked === true, locked: nextRun.locked === true, targetUnitKey: command.targetUnitKey,
              targetTestletKey: projected.adjustedTestletKey, previousTimerStatus: projected.previousTimer?.status ?? null,
              previousRemainingSeconds: projected.previousTimer ? getTestletTimerRemainingSeconds(projected.previousTimer, executedAt) : null,
              remainingSeconds: command.remainingSeconds } }];
          const timerKey = activated.startedTestletKey ?? (reopened ? projected.adjustedTestletKey : null);
          if (timerKey) activityEvents.push({ activityEventId: idGenerator(), tenantId: testRun.tenantId, workspaceId: testRun.workspaceId,
            eventType: "testlet_timer_started", actorId: command.actorId, subjectType: "test_run", subjectId: testRun.testRunId,
            occurredAt: executedAt, summary: `Timed block '${timerKey}' started for run '${testRun.testRunId}'.`,
            details: { testletKey: timerKey, durationSeconds: nextRun.testletTimers?.[timerKey]?.durationSeconds ?? command.remainingSeconds,
              expiresAt: nextRun.testletTimers?.[timerKey]?.expiresAt ?? null, currentUnitKey: nextRun.currentUnitKey, restoredByMonitor: reopened } });
          return { testRun: nextRun, controllerDispatch: input.controllerDispatch,
            ...(["lock_test", "unlock_test"].includes(command.commandType) ? {originalResultModifiedAt: executedAt} : {}),
            testLogs: mode.saveResponses ? buildParticipantTestLogs({ testRun: nextRun, batches: [{ entries: logs }] }) : [],
            activityEvents, ...(terminal || ["pause", "resume", "goto"].includes(command.commandType)
              ? { controllerEntryActive: !terminal, participantSession: { ...participantSession, status: terminal ? "signed_in" as const : "launched" as const } } : {}) };
          };
          const effect = project();
          if (input.commandCompletion === "browser-v1" && context.command.effectsDeferred) {
            const completion = effect.testLogs.find(log => log.logKey === "command executed");
            effect.commandCompletion = "browser-v1";
            effect.commandCompletionContent = completion?.logContent ?? "";
            effect.testLogs = effect.testLogs.filter(log => log.logKey !== "command executed");
          }
          return effect;
        }));
        if (!result) throw new FirstSliceError(404, "participant_command_not_found", "The command was not found in the selected Run.");
        if (Boolean(result.command.terminationNoop) !== Boolean(input.terminationNoop)) {
          throw new FirstSliceError(409, "participant_command_application_conflict", "An executed terminal command cannot change its early-return decision.");
        }
        return { ...result, ...(result.command.commandCompletion === "browser-v1" && !result.command.terminationNoop &&
          ["complete", "complete_and_lock"].includes(result.command.commandType) ? { terminalContinuation: true as const } : {}),
          ...(input.controllerDispatch ? { controllerDispatch: input.controllerDispatch,
          ...(input.controllerDispatch.sequence < (result.testRun.controllerDispatches?.[input.controllerDispatch.controllerId] ?? 0) ? { superseded: true as const } : {}) } : {}) };
      } catch (error) {
        if (error instanceof ParticipantRunCommandApplicationError) throw new FirstSliceError(409, error.errorCode, error.message);
        if (error instanceof ParticipantNativeCommandError) throw new FirstSliceError(409, error.errorCode, error.message);
        throw error;
      }
    }
  };
}
