import {
  isParticipantCommandCompletionRequest,
  isParticipantControllerTimerInterruptionRequest,
  participantNativeCommandKeywords
} from "@testcenter-rewrite-app/contracts/participant-native-command";
import type { ParticipantTestLogEntryInput } from "@testcenter-rewrite-app/domain";
import { FirstSliceError } from "../first-slice-error.js";
import type { FirstSliceRepository } from "../ports/repository-contracts.js";
import type { ParticipantRuntimePort } from "../ports/participant-contracts.js";
import {
  participantControllerDispatchSuperseded,
  validParticipantControllerDispatch
} from "../participant-controller-dispatch.js";
import { legacyTimerInterruptionBalance, withLegacyTimerPreparation } from "../participant-legacy-timer.js";
import { ParticipantNativeCommandError } from "../participant-native-command.js";
import { ParticipantRunCommandApplicationError } from "../participant-run-commands.js";
import type { ParticipantRunMutationEffect } from "../participant-run-mutation.js";
import { normalizeTestRun, resolveParticipantExecutionMode } from "../participant-run-projection.js";
import { projectSupersededParticipantTermination } from "../participant-terminal-continuation.js";
import { normalizeParticipantSessionId, normalizeTestRunId } from "./delivery-input.js";
import {
  nativeCommandPayloadSha256,
  participantProgressPayloadSha256,
  requireCommandCompletionProtocol
} from "./delivery-protocol.js";
import type { ParticipantLogBuilder } from "./participant-log-builder.js";
import { findParticipantRosterEntryByLoginKey } from "./participant-lookup.js";
import { getSelectedParticipantSessionRun } from "./participant-session-scope.js";
import type { ParticipantSessions } from "./participant-sessions.js";
import { assertParticipantAccessWindow } from "./participant-window.js";
import { projectParticipantControllerCommand } from "./run-command.js";
import type { SerializeTestRunMutation } from "./run-mutation-queue.js";
import type { RuntimeReleases } from "./runtime-releases.js";
import {
  buildTestletTimeLeftTestStateEntry,
  testletTimerStateChanged
} from "./testlet-timer.js";
import { resolveTimedTestletForUnit } from "../runtime-booklet-path.js";

export type ControllerCommandsDependencies = {
  repository: Pick<FirstSliceRepository,
    | "applyParticipantRunCommand"
    | "getContentReleaseById"
    | "getTestRunById"
    | "listParticipantRosterEntriesByWorkspace"
    | "listTestRunsByParticipantSessionId"
    | "mutateParticipantRun"
  >;
  now: () => string;
  requireRuntimeContentRelease: RuntimeReleases["requireRuntimeContentRelease"];
  serializeTestRunMutation: SerializeTestRunMutation;
  buildParticipantTestLogs: ParticipantLogBuilder["buildParticipantTestLogs"];
  requireAccessibleParticipantSession: ParticipantSessions["requireAccessibleParticipantSession"];
};

type ControllerCommands = Pick<ParticipantRuntimePort,
  | "interruptControllerTimer"
  | "executeNativeCommand"
  | "completeCommand"
>;

export function createControllerCommands(dependencies: ControllerCommandsDependencies): ControllerCommands {
  const {
    repository,
    now,
    requireRuntimeContentRelease,
    serializeTestRunMutation,
    buildParticipantTestLogs,
    requireAccessibleParticipantSession
  } = dependencies;

  return {
    async interruptControllerTimer(input) {
      if (!isParticipantControllerTimerInterruptionRequest(input)) throw new FirstSliceError(400,
        "participant_controller_timer_interruption_invalid", "A controller timer interruption requires its immutable timer identity, balance and dispatch.");
      const request = structuredClone(input);
      const session = await requireAccessibleParticipantSession(normalizeParticipantSessionId(request.participantSessionId));
      const selected = await getSelectedParticipantSessionRun(repository, session, normalizeTestRunId(request.testRunId));
      if (!selected) throw new FirstSliceError(404, "test_run_not_found", "The selected Run was not found.");
      if (selected.contentReleaseId !== request.contentReleaseId || selected.bookletKey !== request.bookletKey) {
        throw new FirstSliceError(409, "test_run_scope_changed", "The timer interruption belongs to another immutable content snapshot.");
      }
      const release = await requireRuntimeContentRelease(repository, selected.contentReleaseId);
      if (release.tenantId !== selected.tenantId || release.workspaceId !== selected.workspaceId) {
        throw new FirstSliceError(404, "test_run_not_found", "The selected Run's content was not found.");
      }
      const booklet = release.runtimeSnapshot.bookletEntries.find(entry => entry.bookletKey === selected.bookletKey);
      const timed = booklet && resolveTimedTestletForUnit(booklet, request.unitKey);
      if (!timed || timed.testletKey !== request.testletKey) throw new FirstSliceError(400,
        "participant_controller_timer_interruption_invalid", "The interrupted timer must belong to the observed Unit.");
      const roster = await findParticipantRosterEntryByLoginKey(repository, session.tenantId, session.workspaceId, session.loginKey);
      const deliveryId = `controller-timer:${request.deliveryId}`;
      const payloadSha256 = participantProgressPayloadSha256({ kind: "participant-controller-timer-interruption/v1", ...request });
      let acceptedAt = "";
      const result = await serializeTestRunMutation(selected.testRunId, () => repository.mutateParticipantRun({ ...selected, deliveryId }, context => {
        if (context.progressDelivery) {
          if (context.progressDelivery.payloadSha256 !== payloadSha256) throw new FirstSliceError(409,
            "participant_delivery_conflict", "An accepted timer interruption cannot change its timer, balance or dispatch.");
          acceptedAt = context.progressDelivery.acceptedAt;
          return null;
        }
        const timestamp = now(); acceptedAt = timestamp;
        assertParticipantAccessWindow(roster, timestamp, context.participantSession.validUntil);
        if (context.testRun.status === "completed") throw new FirstSliceError(400,
          "participant_controller_timer_interruption_completed", "The selected Run is completed.");
        if (context.testRun.bookletAssignmentKey !== selected.bookletAssignmentKey) throw new FirstSliceError(409,
          "test_run_scope_changed", "The timer interruption belongs to another immutable assignment.");
        const timer = context.testRun.testletTimers?.[request.testletKey];
        if (timer && request.remainingSeconds > timer.durationSeconds) throw new FirstSliceError(400,
          "participant_controller_timer_interruption_invalid", "The interrupted balance cannot exceed the timer's authored duration.");
        // This receipt precedes the answer drain. It must not advance the
        // command state highwater or alter Run/controller/parent state.
        const legacy = request.legacyCommand;
        const legacyHash = legacy ? participantProgressPayloadSha256({ kind: "participant-native-command/v1", keyword: legacy.keyword,
          arguments: legacy.arguments, controllerStatus: legacy.controllerStatus, timeStamp: legacy.timeStamp }) : undefined;
        const legacyBalance = timer ? legacyTimerInterruptionBalance({ run: context.testRun, timer, request, payloadSha256: legacyHash, timestamp }) : undefined;
        const current = !participantControllerDispatchSuperseded(context.testRun, request.controllerDispatch) &&
          context.testRun.currentUnitKey === request.unitKey && timer?.status === "running" &&
          (timer.startedAt === request.startedAt && timer.expiresAt === request.expiresAt || legacyBalance !== undefined);
        const testRun = current ? normalizeTestRun({ ...context.testRun,
          testletTimers: { ...context.testRun.testletTimers, [request.testletKey]: { ...timer,
            status: "paused", remainingSeconds: legacyBalance ?? Math.min(timer.remainingSeconds, request.remainingSeconds),
            expiresAt: null, updatedAt: timestamp, endedAt: null, interruptedAtUnitKey: request.unitKey } }, updatedAt: timestamp }) : context.testRun;
        return { testRun, testLogs: [], activityEvents: [],
          progressDelivery: { testRunId: context.testRun.testRunId, participantSessionId: context.testRun.participantSessionId,
            tenantId: context.testRun.tenantId, workspaceId: context.testRun.workspaceId, contentReleaseId: context.testRun.contentReleaseId,
            deliveryId, payloadSha256, acceptedAt: timestamp } };
      }));
      if (!result) throw new FirstSliceError(409, "test_run_scope_changed", "The selected Run's scope changed.");
      return { ...request, scope: { tenantId: result.testRun.tenantId, workspaceId: result.testRun.workspaceId,
        participantSessionId: result.testRun.participantSessionId, testRunId: result.testRun.testRunId,
        contentReleaseId: result.testRun.contentReleaseId, bookletKey: result.testRun.bookletKey }, acceptedAt, applied: result.applied };
    },
    async executeNativeCommand(input) {
      requireCommandCompletionProtocol(input.commandCompletion);
      if (input.controllerDispatch !== undefined && !validParticipantControllerDispatch(input.controllerDispatch)) {
        throw new FirstSliceError(400, "participant_controller_dispatch_invalid", "The controller dispatch is invalid.");
      }
      if (!participantNativeCommandKeywords.includes(input.keyword) || !Array.isArray(input.arguments) ||
          input.arguments.some(argument => typeof argument !== "string") ||
          !["LOADING", "RUNNING", "PAUSED", "ERROR", "TERMINATED", "TERMINATED_PAUSED"].includes(input.controllerStatus) ||
          input.terminationNoop !== undefined && (input.terminationNoop !== true || input.keyword !== "terminate" || input.controllerStatus !== "TERMINATED") ||
          !Number.isSafeInteger(input.timeStamp) || input.timeStamp < 0 ||
          typeof input.contentReleaseId !== "string" || !input.contentReleaseId || typeof input.bookletKey !== "string" || !input.bookletKey ||
          typeof input.deliveryId !== "string" || !/^[A-Za-z0-9_-]{1,160}$/.test(input.deliveryId)) {
        throw new FirstSliceError(400, "participant_native_command_invalid", "A native command requires its immutable identifier, keyword, string arguments, controller status and timestamp.");
      }
      const request = structuredClone(input);
      const session = await requireAccessibleParticipantSession(normalizeParticipantSessionId(request.participantSessionId));
      const selected = await getSelectedParticipantSessionRun(repository, session, normalizeTestRunId(request.testRunId));
      if (!selected) throw new FirstSliceError(404, "test_run_not_found", "The selected Run was not found.");
      if (selected.contentReleaseId !== request.contentReleaseId || selected.bookletKey !== request.bookletKey) {
        throw new FirstSliceError(409, "test_run_scope_changed", "The native command belongs to another immutable content snapshot.");
      }
      const release = await requireRuntimeContentRelease(repository, selected.contentReleaseId);
      if (release.tenantId !== selected.tenantId || release.workspaceId !== selected.workspaceId) {
        throw new FirstSliceError(404, "test_run_not_found", "The selected Run's content was not found.");
      }
      const booklet = release.runtimeSnapshot.bookletEntries.find(entry => entry.bookletKey === selected.bookletKey);
      if (!booklet) throw new FirstSliceError(404, "booklet_not_found", "The selected Run's booklet was not found.");
      const roster = await findParticipantRosterEntryByLoginKey(repository, session.tenantId, session.workspaceId, session.loginKey);
      const deliveryId = `console:${request.deliveryId}`;
      const payloadSha256 = nativeCommandPayloadSha256(request);
      let executedAt = "";
      try {
        const result = await serializeTestRunMutation(selected.testRunId, () => repository.mutateParticipantRun({ ...selected, deliveryId }, context => {
          const project = (): ParticipantRunMutationEffect | null => {
          if (context.progressDelivery) {
            if (context.progressDelivery.payloadSha256 !== payloadSha256) throw new FirstSliceError(409,
              "participant_delivery_conflict", "An accepted native command cannot change its arguments or observed identity.");
            executedAt = context.progressDelivery.acceptedAt;
            return null;
          }
          const timestamp = now(); executedAt = timestamp;
          assertParticipantAccessWindow(roster, timestamp, context.participantSession.validUntil);
          if (context.testRun.bookletKey !== selected.bookletKey || context.testRun.bookletAssignmentKey !== selected.bookletAssignmentKey) {
            throw new FirstSliceError(409, "test_run_scope_changed", "The selected Run's immutable assignment changed.");
          }
          if (request.terminationNoop) {
            if (context.testRun.status === "completed") throw new FirstSliceError(400, "participant_native_run_completed", "The selected Run is completed.");
            // Log the accepted early return without advancing the state-effect
            // highwater: an earlier real Terminate may still await its buffers.
            return { terminationNoop: true, testRun: context.testRun,
              testLogs: resolveParticipantExecutionMode(context.testRun.executionMode).saveResponses ? buildParticipantTestLogs({ testRun: context.testRun,
                deliveryId, batches: [{ entries: [{ key: "command executed", timeStamp: request.timeStamp, content: [request.keyword, ...request.arguments].join(" ") }] }] }) : [],
              activityEvents: [], progressDelivery: { testRunId: context.testRun.testRunId, participantSessionId: context.testRun.participantSessionId,
                tenantId: context.testRun.tenantId, workspaceId: context.testRun.workspaceId, contentReleaseId: context.testRun.contentReleaseId,
                deliveryId, payloadSha256, acceptedAt: timestamp } };
          }
          const observedController = request.controllerDispatch || request.controllerStatus === "TERMINATED" || request.controllerStatus === "TERMINATED_PAUSED" ? request.controllerStatus : request.controllerStatus === "ERROR" ? "ERROR" :
            request.controllerStatus === "PAUSED" || context.testRun.status === "paused" ? "PAUSED" : request.controllerStatus;
          const projected = projectParticipantControllerCommand({ contentRelease: release, testRun: context.testRun, timestamp,
            request: { ...request, controllerStatus: observedController }, workerStep: ["goto", "resume"].includes(request.keyword) }).testRun;
          if (participantControllerDispatchSuperseded(context.testRun, request.controllerDispatch)) {
            if (request.keyword === "terminate" && request.commandCompletion === "browser-v1") {
              const entries: ParticipantTestLogEntryInput[] = [{ key: "command executed", timeStamp: request.timeStamp, content: [request.keyword, ...request.arguments].join(" ") }];
              if (request.arguments.includes("lock")) entries.unshift({ key: "BOOKLETLOCKEDbyOPERATOR", timeStamp: Date.parse(timestamp), content: "" });
              return { ...projectSupersededParticipantTermination(context.testRun, context.participantSession, request.arguments.includes("lock"), timestamp),
                testLogs: resolveParticipantExecutionMode(context.testRun.executionMode).saveResponses ? buildParticipantTestLogs({ testRun: context.testRun, deliveryId, batches: [{ entries }] }) : [],
                activityEvents: [], progressDelivery: { testRunId: context.testRun.testRunId, participantSessionId: context.testRun.participantSessionId,
                  tenantId: context.testRun.tenantId, workspaceId: context.testRun.workspaceId, contentReleaseId: context.testRun.contentReleaseId,
                  deliveryId, payloadSha256, acceptedAt: timestamp } };
            }
            return { testRun: context.testRun, superseded: true, controllerDispatch: request.controllerDispatch,
              testLogs: resolveParticipantExecutionMode(context.testRun.executionMode).saveResponses ? buildParticipantTestLogs({ testRun: context.testRun,
                deliveryId, batches: [{ entries: [{ key: "command executed", timeStamp: request.timeStamp, content: [request.keyword, ...request.arguments].join(" ") }] }] }) : [],
              activityEvents: [], progressDelivery: { testRunId: context.testRun.testRunId, participantSessionId: context.testRun.participantSessionId,
                tenantId: context.testRun.tenantId, workspaceId: context.testRun.workspaceId, contentReleaseId: context.testRun.contentReleaseId,
                deliveryId, payloadSha256, acceptedAt: timestamp } };
          }
          const nextRun = withLegacyTimerPreparation({ before: context.testRun,
            after: { ...projected, executionMode: context.testRun.executionMode, bookletAssignmentKey: context.testRun.bookletAssignmentKey },
            request, payloadSha256, testletKey: resolveTimedTestletForUnit(booklet, context.testRun.currentUnitKey)?.testletKey ?? null });
          const terminal = request.keyword === "terminate";
          const controller = terminal ? observedController === "PAUSED" ? "TERMINATED_PAUSED" : "TERMINATED" : nextRun.status.toUpperCase();
          const entries: ParticipantTestLogEntryInput[] = [];
          if (controller !== observedController) entries.push({ key: "CONTROLLER", timeStamp: request.timeStamp, content: controller });
          if (testletTimerStateChanged(context.testRun, nextRun)) entries.push(buildTestletTimeLeftTestStateEntry(nextRun, timestamp));
          for (const [field, key] of [["unlockedTestletKeys", "TESTLETS_CLEARED_CODE"], ["lockedTestletKeys", "TESTLETS_LOCKED_AFTER_LEAVE"], ["lockedUnitKeys", "UNITS_LOCKED_AFTER_LEAVE"]] as const) {
            if (JSON.stringify(context.testRun[field] ?? []) !== JSON.stringify(nextRun[field] ?? [])) entries.push({ key, timeStamp: request.timeStamp, content: JSON.stringify(nextRun[field] ?? []) });
          }
          if (nextRun.currentUnitKey !== context.testRun.currentUnitKey) entries.push({ key: "CURRENT_UNIT_ID", timeStamp: request.timeStamp, content: nextRun.currentUnitKey ?? "" });
          if (terminal && request.arguments.includes("lock")) entries.push({ key: "BOOKLETLOCKEDbyOPERATOR", timeStamp: request.timeStamp, content: "" });
          entries.push({ key: "command executed", timeStamp: request.timeStamp, content: [request.keyword, ...request.arguments].join(" ") });
          return { testRun: nextRun, controllerEntryActive: !terminal, controllerDispatch: request.controllerDispatch,
            participantSession: { ...context.participantSession, status: terminal ? "signed_in" : "launched" },
            testLogs: resolveParticipantExecutionMode(context.testRun.executionMode).saveResponses ? buildParticipantTestLogs({ testRun: nextRun, deliveryId, batches: [{ entries }] }) : [],
            activityEvents: [{ activityEventId: `delivery:${nextRun.testRunId}:${deliveryId}:activity:native`, tenantId: nextRun.tenantId,
              workspaceId: nextRun.workspaceId, eventType: "participant_command_executed", actorId: null, subjectType: "test_run", subjectId: nextRun.testRunId,
              occurredAt: timestamp, summary: `Participant console command '${request.keyword}' executed.`,
              details: { deliveryId: request.deliveryId, keyword: request.keyword, arguments: request.arguments,
                previousStatus: context.testRun.status, nextStatus: nextRun.status, currentUnitKey: nextRun.currentUnitKey } }],
            progressDelivery: { testRunId: nextRun.testRunId, participantSessionId: nextRun.participantSessionId, tenantId: nextRun.tenantId,
              workspaceId: nextRun.workspaceId, contentReleaseId: nextRun.contentReleaseId, deliveryId, payloadSha256, acceptedAt: timestamp } };
          };
          const effect = project();
          if (effect && request.commandCompletion === "browser-v1") effect.testLogs = effect.testLogs.filter(log => log.logKey !== "command executed");
          return effect;
        }));
        if (!result) throw new FirstSliceError(409, "test_run_scope_changed", "The selected Run's scope changed.");
        return { ...request, scope: { tenantId: result.testRun.tenantId, workspaceId: result.testRun.workspaceId,
          participantSessionId: result.testRun.participantSessionId, testRunId: result.testRun.testRunId,
          contentReleaseId: result.testRun.contentReleaseId, bookletKey: result.testRun.bookletKey },
          executedAt, applied: result.applied,
          ...(request.keyword === "terminate" && !request.terminationNoop && request.commandCompletion === "browser-v1" ? { terminalContinuation: true as const } : {}),
          ...(result.superseded || request.controllerDispatch && request.controllerDispatch.sequence < (result.testRun.controllerDispatches?.[request.controllerDispatch.controllerId] ?? 0)
            ? { superseded: true as const } : {}), testRun: result.testRun, participantSession: result.participantSession };
      } catch (error) {
        if (error instanceof ParticipantNativeCommandError) throw new FirstSliceError(400, error.errorCode, error.message);
        throw error;
      }
    },
    async completeCommand(input) {
      if (!input || !isParticipantCommandCompletionRequest({ testRunId: input.testRunId, contentReleaseId: input.contentReleaseId,
        bookletKey: input.bookletKey, timeStamp: input.timeStamp, command: input.command })) {
        throw new FirstSliceError(400, "participant_command_completion_invalid", "A completion requires its accepted command, immutable Run and completion timestamp.");
      }
      const session = await requireAccessibleParticipantSession(normalizeParticipantSessionId(input.participantSessionId));
      const selected = await getSelectedParticipantSessionRun(repository, session, normalizeTestRunId(input.testRunId));
      if (!selected || selected.contentReleaseId !== input.contentReleaseId || selected.bookletKey !== input.bookletKey) {
        throw new FirstSliceError(409, "test_run_scope_changed", "The command completion belongs to another immutable Run.");
      }
      const command = structuredClone(input.command);
      let content: string, identity: string;
      if (command.kind === "native") {
        const request = command.request;
        if (!request || request.commandCompletion !== "browser-v1" ||
          !["testRunId", "contentReleaseId", "bookletKey"].every(key => request[key as "testRunId"] === input[key as "testRunId"]) ||
          !participantNativeCommandKeywords.includes(request.keyword) || !Array.isArray(request.arguments) || !request.arguments.every(value => typeof value === "string") ||
          !Number.isSafeInteger(request.timeStamp) || request.timeStamp < 0 || typeof request.deliveryId !== "string" || !/^[A-Za-z0-9_-]{1,160}$/.test(request.deliveryId) ||
          !["LOADING", "RUNNING", "PAUSED", "ERROR", "TERMINATED", "TERMINATED_PAUSED"].includes(request.controllerStatus) ||
          request.controllerDispatch !== undefined && !validParticipantControllerDispatch(request.controllerDispatch) ||
          request.terminationNoop !== undefined && (request.terminationNoop !== true || request.keyword !== "terminate" || request.controllerStatus !== "TERMINATED")) {
          throw new FirstSliceError(400, "participant_command_completion_invalid", "The native completion proof is invalid.");
        }
        await serializeTestRunMutation(selected.testRunId, () => repository.mutateParticipantRun({ ...selected, deliveryId: `console:${request.deliveryId}` }, context => {
          if (!context.progressDelivery || context.progressDelivery.payloadSha256 !== nativeCommandPayloadSha256(request)) {
            throw new FirstSliceError(409, "participant_command_not_applied", "Only the exact accepted native command can complete.");
          }
          return null;
        }));
        content = [request.keyword, ...request.arguments].join(" "); identity = request.deliveryId;
      } else {
        if (typeof command.commandId !== "string" || !command.commandId.trim() || command.commandId.length > 160) {
          throw new FirstSliceError(400, "participant_command_completion_invalid", "A remote command identifier is required.");
        }
        const application = await serializeTestRunMutation(selected.testRunId, () => repository.applyParticipantRunCommand({
          ...selected, commandId: command.commandId, executedAt: now()
        }, () => { throw new FirstSliceError(409, "participant_command_not_applied", "Only an already applied command can complete."); })).catch(error => {
          if (error instanceof ParticipantRunCommandApplicationError) throw new FirstSliceError(409, "participant_command_not_applied", "Only an already applied command can complete.");
          throw error;
        });
        if (!application?.command.executedAt || application.command.commandCompletion !== "browser-v1" || typeof application.command.commandCompletionContent !== "string") {
          throw new FirstSliceError(409, "participant_command_not_applied", "The accepted command does not use browser completion.");
        }
        content = application.command.commandCompletionContent; identity = command.commandId;
      }
      const deliveryId = `command-completion:${participantProgressPayloadSha256({ kind: command.kind, identity })}`;
      const payloadSha256 = participantProgressPayloadSha256({ kind: "participant-command-completion/v1", command, timeStamp: input.timeStamp });
      let acceptedAt = "";
      const result = await serializeTestRunMutation(selected.testRunId, () => repository.mutateParticipantRun({ ...selected, deliveryId }, context => {
        if (context.progressDelivery) {
          if (context.progressDelivery.payloadSha256 !== payloadSha256) throw new FirstSliceError(409, "participant_delivery_conflict", "An accepted command completion cannot change its timestamp or identity.");
          acceptedAt = context.progressDelivery.acceptedAt; return null;
        }
        acceptedAt = now();
        return { testRun: context.testRun, activityEvents: [],
          testLogs: resolveParticipantExecutionMode(context.testRun.executionMode).saveResponses && content ? buildParticipantTestLogs({
            testRun: context.testRun, deliveryId, batches: [{ entries: [{ key: "command executed", timeStamp: input.timeStamp, content }] }]
          }) : [],
          progressDelivery: { testRunId: selected.testRunId, participantSessionId: selected.participantSessionId,
            tenantId: selected.tenantId, workspaceId: selected.workspaceId, contentReleaseId: selected.contentReleaseId, deliveryId, payloadSha256, acceptedAt } };
      }));
      if (!result) throw new FirstSliceError(409, "test_run_scope_changed", "The command completion's Run no longer exists.");
      return { testRunId: input.testRunId, contentReleaseId: input.contentReleaseId, bookletKey: input.bookletKey,
        command, timeStamp: input.timeStamp, scope: { tenantId: selected.tenantId, workspaceId: selected.workspaceId,
          participantSessionId: session.participantSessionId, testRunId: selected.testRunId, contentReleaseId: selected.contentReleaseId, bookletKey: selected.bookletKey },
        acceptedAt, applied: result.applied };
    }
  };
}
