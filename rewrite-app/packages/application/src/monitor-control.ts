import type {
  MonitorRunCommandResult,
  ParticipantTestLog,
  ParticipantTestLogEntryInput,
  TestRun,
  TestRunStatus,
  WorkspaceActivityEvent
} from "@testcenter-rewrite-app/domain";
import { FirstSliceError } from "./first-slice-error.js";
import type { FirstSliceRepository } from "./ports/repository-contracts.js";
import type { MonitorControlPort } from "./ports/monitor-contracts.js";
import { normalizeTestRun, resolveParticipantExecutionMode } from "./participant-run-projection.js";
import { normalizeTestRunId } from "./participant/delivery-input.js";
import { applyMonitorGoto } from "./participant/goto-command.js";
import {
  formatOriginalMonitorCommandLogContent,
  normalizeMonitorGotoTargetUnitKey,
  normalizeMonitorRunCommandType,
  normalizeMonitorTimeRemainingSeconds,
  normalizeMonitorTimeTargetUnitKey
} from "./participant/monitor-command-input.js";
import {
  applyMonitorNavigationLock,
  applyMonitorNavigationUnlock,
  applyMonitorSetTestletTime
} from "./participant/navigation-command.js";
import type { ParticipantLogBuilder } from "./participant/participant-log-builder.js";
import {
  projectParticipantRunCommand,
  resumeParticipantControllerRun
} from "./participant/run-command.js";
import type { RunMutations } from "./participant/run-mutations.js";
import {
  buildTestletTimeLeftTestStateEntry,
  closeRunningTestletTimers,
  testletTimerStateChanged,
  transitionTestletTimersForRunStatus
} from "./participant/testlet-timer.js";
import { getTestletTimerRemainingSeconds } from "./runtime-booklet-path.js";
import type { WorkspaceActivity } from "./workspace-activity.js";
import { requireWorkspace } from "./workspace-scope.js";

type MonitorControlDependencies = {
  repository: Pick<FirstSliceRepository, "getTenantByKey" | "getTestRunById" | "getWorkspaceByScope">;
  idGenerator: () => string;
  mutateRuntimeRun: RunMutations["mutateRuntimeRun"];
  projectCompletedParticipantSession: RunMutations["projectCompletedParticipantSession"];
  buildParticipantTestLogs: ParticipantLogBuilder["buildParticipantTestLogs"];
  buildWorkspaceActivity: WorkspaceActivity["buildWorkspaceActivity"];
};

export function createMonitorControl(dependencies: MonitorControlDependencies): MonitorControlPort {
  const {
    repository,
    mutateRuntimeRun,
    idGenerator,
    buildWorkspaceActivity,
    buildParticipantTestLogs,
    projectCompletedParticipantSession
  } = dependencies;

  return {
    async issueRunCommand(input) {
      const workspace = await requireWorkspace(
        repository,
        input.tenantKey,
        input.workspaceKey
      );
      const testRunId = normalizeTestRunId(input.testRunId);
      const commandType = normalizeMonitorRunCommandType(input.commandType);
      if (input.debugArguments !== undefined && (commandType !== "debug" || !Array.isArray(input.debugArguments) ||
        !input.debugArguments.every(argument => typeof argument === "string"))) {
        throw new FirstSliceError(400, "monitor_debug_arguments_invalid", "Debug arguments must be an array of strings on a debug command.");
      }
      const debugArguments = commandType === "debug" ? [...input.debugArguments ?? []] : undefined;
      const targetUnitKey =
        commandType === "goto"
          ? normalizeMonitorGotoTargetUnitKey(input.targetUnitKey)
          : commandType === "set_testlet_time"
            ? normalizeMonitorTimeTargetUnitKey(input.targetUnitKey)
            : null;
      const remainingSeconds =
        commandType === "set_testlet_time" ||
          (commandType === "goto" && input.remainingSeconds != null)
          ? normalizeMonitorTimeRemainingSeconds(input.remainingSeconds)
          : null;
      const actorId =
        typeof input.actorId === "string" && input.actorId.trim()
          ? input.actorId.trim()
          : null;
      const storedTestRun = await repository.getTestRunById(testRunId);

      if (!storedTestRun) {
        throw new FirstSliceError(
          404,
          "test_run_not_found",
          `Test run '${testRunId}' was not found.`
        );
      }

      const storedNormalizedRun = normalizeTestRun(storedTestRun);
      if (
        storedNormalizedRun.tenantId !== workspace.tenantId ||
        storedNormalizedRun.workspaceId !== workspace.workspaceId
      ) {
        throw new FirstSliceError(
          404,
          "test_run_not_found",
          `Test run '${testRunId}' was not found in workspace '${input.workspaceKey}'.`
        );
      }

      const executionMode = resolveParticipantExecutionMode(
        storedNormalizedRun.executionMode
      );
      if (!executionMode.receiveRemoteCommands) {
        throw new FirstSliceError(
          409,
          "monitor_run_commands_disabled",
          `Execution mode '${executionMode.mode}' does not accept monitor commands.`,
          { executionMode: executionMode.mode }
        );
      }

      if (["pause", "resume", "goto", "complete", "complete_and_lock", "debug"].includes(commandType)) {
        let issued: MonitorRunCommandResult | undefined;
        const result = await mutateRuntimeRun(storedNormalizedRun, ({ context, testRun, contentRelease, participantRosterEntry, timestamp }) => {
          const mode = resolveParticipantExecutionMode(testRun.executionMode);
          if (!mode.receiveRemoteCommands) throw new FirstSliceError(409, "monitor_run_commands_disabled", `Execution mode '${mode.mode}' does not accept monitor commands.`);
          if (testRun.status === "completed") throw new FirstSliceError(409, "test_run_already_completed", `Test run '${testRunId}' is already completed.`);
          if (commandType !== "debug") projectParticipantRunCommand({ contentRelease, testRun, commandType, targetUnitKey, remainingSeconds, timestamp });
          const participantSession = context.participantSession;
          const commandId = idGenerator();
          const commandInput = {
            tenantId: workspace.tenantId, workspaceId: workspace.workspaceId,
            participantSessionId: participantSession.participantSessionId, testRunId, commandId, commandType, targetUnitKey,
            remainingSeconds, actorId, issuedAt: timestamp, effectsDeferred: true as const,
            ...(debugArguments ? { debugArguments } : {})
          };
          const activityEvents = [buildWorkspaceActivity({
            tenantId: workspace.tenantId, workspaceId: workspace.workspaceId,
            eventType: "monitor_run_command_issued", actorId, subjectType: "test_run", subjectId: testRunId,
            summary: `Monitor command '${commandType}' issued for run '${testRunId}'.`,
            details: {
              commandId, commandType, previousStatus: testRun.status, nextStatus: testRun.status,
              previousLocked: testRun.locked === true, locked: testRun.locked === true, participantSessionId: participantSession.participantSessionId,
              loginKey: participantSession.loginKey, groupKey: participantSession.groupKey, bookletKey: testRun.bookletKey, targetUnitKey, remainingSeconds,
              displayName: participantRosterEntry?.displayName ?? null, effectsDeferred: true,
              ...(debugArguments ? { debugArguments } : {})
            }
          })];
          issued = {
            commandId, commandType, actorId, issuedAt: timestamp, previousStatus: testRun.status,
            previousLocked: testRun.locked === true, testRun, participantSession,
            ...(debugArguments ? { debugArguments } : {})
          };
          return { testRun: commandType === "debug" ? context.testRun : testRun, activityEvents, commandInput };
        }, { reconcileBefore: false, participantAccess: false });
        if (!issued) throw new Error("Monitor intent projection did not produce a receipt.");
        return { ...issued, testRun: result.testRun, participantSession: result.participantSession };
      }
      let issued: MonitorRunCommandResult | undefined;
      const result = await mutateRuntimeRun(storedNormalizedRun, ({ context, testRun, contentRelease, participantRosterEntry, timestamp, reconcileTimers }) => {
        const issuedAt = timestamp;
        const testLogs: ParticipantTestLog[] = [];
        const activityEvents: WorkspaceActivityEvent[] = [];
        const executionMode = resolveParticipantExecutionMode(testRun.executionMode);
        if (!executionMode.receiveRemoteCommands) throw new FirstSliceError(409, "monitor_run_commands_disabled", `Execution mode '${executionMode.mode}' does not accept monitor commands.`);
        if (testRun.status === "completed") {
          throw new FirstSliceError(
            409,
            "test_run_already_completed",
            `Test run '${testRunId}' is already completed.`
          );
        }

        const participantSession = context.participantSession;
        let nextStatus: TestRunStatus = testRun.status;
        if (commandType === "pause") {
          nextStatus = "paused";
        } else if (commandType === "resume" || commandType === "goto") {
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
              ...closeRunningTestletTimers(testRun, issuedAt),
              status: "completed",
              locked: commandType === "complete_and_lock",
              currentUnitKey: null,
              updatedAt: issuedAt,
              completedAt: issuedAt
            }
            : commandType === "lock_test"
              ? normalizeTestRun({
                ...testRun,
                locked: true,
                updatedAt: issuedAt
              })
              : commandType === "unlock_test"
                ? normalizeTestRun({
                  ...testRun,
                  locked: false,
                  updatedAt: issuedAt
                })
                : commandType === "goto" && targetUnitKey
                  ? (() => {
                    const adjusted = applyMonitorGoto({
                      contentRelease,
                      testRun,
                      targetUnitKey,
                      remainingSeconds,
                      timestamp: issuedAt
                    });
                    adjustedTestletKey = adjusted.restoredTestletKey;
                    previousTimer = adjusted.previousTimer;
                    return adjusted.testRun;
                  })()
                  : commandType === "unlock_navigation"
                    ? applyMonitorNavigationUnlock({
                      contentRelease,
                      testRun,
                      timestamp: issuedAt
                    })
                    : commandType === "lock_navigation"
                      ? applyMonitorNavigationLock({
                        testRun,
                        timestamp: issuedAt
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
                            timestamp: issuedAt
                          });
                          adjustedTestletKey = adjusted.testletKey;
                          previousTimer = adjusted.previousTimer;
                          return adjusted.testRun;
                        })()
                        : commandType === "resume"
                          ? resumeParticipantControllerRun(contentRelease, testRun, issuedAt).testRun
                          : transitionTestletTimersForRunStatus(
                          testRun,
                          nextStatus as Extract<
                            TestRunStatus,
                            "running" | "paused"
                          >,
                          issuedAt
                        );
        const nextTestRun = normalizeTestRun({
          ...transitionedTestRun,
          pauseSource:
            commandType === "pause"
              ? "monitor"
              : commandType === "resume" ||
                commandType === "goto" ||
                commandType === "complete" ||
                commandType === "complete_and_lock"
                ? undefined
                : transitionedTestRun.pauseSource
        });
        const monitorTestLogEntries: ParticipantTestLogEntryInput[] = [];
        if (nextTestRun.status !== testRun.status) {
          monitorTestLogEntries.push({
            key: "CONTROLLER",
            timeStamp: Date.parse(issuedAt),
            content:
              nextTestRun.status === "completed"
                ? "TERMINATED"
                : nextTestRun.status.toUpperCase()
          });
        }
        if (nextTestRun.locked !== testRun.locked) {
          monitorTestLogEntries.push({
            key: "CONTROLLER",
            timeStamp: Date.parse(issuedAt),
            content: nextTestRun.locked
              ? "LOCKED"
              : nextTestRun.status.toUpperCase()
          });
        }
        if (nextTestRun.currentUnitKey !== testRun.currentUnitKey) {
          monitorTestLogEntries.push({
            key: "CURRENT_UNIT_ID",
            timeStamp: Date.parse(issuedAt),
            content: nextTestRun.currentUnitKey ?? ""
          });
        }
        if (testletTimerStateChanged(testRun, nextTestRun)) {
          monitorTestLogEntries.unshift(
            buildTestletTimeLeftTestStateEntry(nextTestRun, issuedAt)
          );
        }
        const reopenedClosedTestlet =
          commandType === "goto" &&
          adjustedTestletKey != null &&
          remainingSeconds != null &&
          previousTimer != null &&
          (previousTimer.status === "expired" ||
            previousTimer.status === "cancelled" ||
            getTestletTimerRemainingSeconds(previousTimer, issuedAt) <= 0);
        const originalCommandLogContent = formatOriginalMonitorCommandLogContent({
          commandType,
          targetUnitKey,
          reopenedClosedTestlet,
          remainingSeconds
        });
        if (originalCommandLogContent) {
          monitorTestLogEntries.push({
            key: "command executed",
            timeStamp: Date.parse(issuedAt),
            content: originalCommandLogContent
          });
        }
        if (commandType === "lock_test" || commandType === "complete_and_lock") {
          monitorTestLogEntries.push({
            key: "locked by monitor",
            timeStamp: Date.parse(issuedAt),
            content: actorId ?? ""
          });
        }
        if (executionMode.saveResponses && monitorTestLogEntries.length > 0) {
          testLogs.push(...buildParticipantTestLogs({
            testRun: nextTestRun,
            batches: [{ entries: monitorTestLogEntries }]
          }));
        }
        const effectiveNextTestRun =
          commandType === "complete" || commandType === "complete_and_lock"
            ? nextTestRun
            : reconcileTimers(nextTestRun);
        if (
          reopenedClosedTestlet &&
          adjustedTestletKey &&
          remainingSeconds != null &&
          previousTimer
        ) {
          const restoredTimer =
            effectiveNextTestRun.testletTimers?.[adjustedTestletKey];
          activityEvents.push(buildWorkspaceActivity({
            tenantId: effectiveNextTestRun.tenantId,
            workspaceId: effectiveNextTestRun.workspaceId,
            eventType: "testlet_timer_started",
            actorId,
            subjectType: "test_run",
            subjectId: effectiveNextTestRun.testRunId,
            summary: `Timed block '${adjustedTestletKey}' reopened by monitor for run '${effectiveNextTestRun.testRunId}'.`,
            details: {
              testletKey: adjustedTestletKey,
              durationSeconds: restoredTimer?.durationSeconds ?? remainingSeconds,
              expiresAt: restoredTimer?.expiresAt ?? null,
              currentUnitKey: effectiveNextTestRun.currentUnitKey,
              restoredByMonitor: true
            }
          }));
        }
        const nextParticipantSession = commandType === "complete" || commandType === "complete_and_lock"
          ? projectCompletedParticipantSession({ context, contentRelease, participantRosterEntry, testRun: effectiveNextTestRun }) : participantSession;

        const commandId = idGenerator();
        const commandInput = commandType !== "complete" && commandType !== "complete_and_lock" ? {
          tenantId: workspace.tenantId, workspaceId: workspace.workspaceId,
          participantSessionId: participantSession.participantSessionId, testRunId,
          commandId, commandType, targetUnitKey, remainingSeconds, actorId, issuedAt
        } : undefined;
        activityEvents.push(buildWorkspaceActivity({
          tenantId: workspace.tenantId,
          workspaceId: workspace.workspaceId,
          eventType: "monitor_run_command_issued",
          actorId,
          subjectType: "test_run",
          subjectId: testRunId,
          summary: `Monitor command '${commandType}' issued for run '${testRunId}'.`,
          details: {
            commandId,
            commandType,
            previousStatus: testRun.status,
            nextStatus: effectiveNextTestRun.status,
            previousLocked: testRun.locked === true,
            locked: effectiveNextTestRun.locked === true,
            completedAt: effectiveNextTestRun.completedAt ?? null,
            previousUnitKey: testRun.currentUnitKey,
            targetUnitKey,
            targetTestletKey: adjustedTestletKey,
            previousTimerStatus: previousTimer?.status ?? null,
            previousRemainingSeconds: previousTimer
              ? getTestletTimerRemainingSeconds(previousTimer, issuedAt)
              : null,
            remainingSeconds,
            previousNavigationUnlocked:
              testRun.monitorNavigationUnlocked === true,
            navigationUnlocked:
              effectiveNextTestRun.monitorNavigationUnlocked === true,
            participantSessionId: participantSession.participantSessionId,
            loginKey: participantSession.loginKey,
            groupKey: participantSession.groupKey,
            bookletKey: testRun.bookletKey,
            displayName: participantRosterEntry?.displayName ?? null
          }
        }));

        issued = {
          commandId,
          commandType,
          actorId,
          issuedAt,
          previousStatus: testRun.status,
          previousLocked: testRun.locked === true,
          testRun: effectiveNextTestRun,
          participantSession: nextParticipantSession
        };
        return {
          testRun: effectiveNextTestRun, testLogs, activityEvents,
          ...(["lock_test", "unlock_test"].includes(commandType) ? {originalResultModifiedAt: issuedAt} : {}),
          ...(nextParticipantSession !== participantSession ? { participantSession: nextParticipantSession } : {}),
          ...(commandInput ? { commandInput } : {})
        };
      }, { participantAccess: false });
      if (!issued) throw new Error("Monitor command projection did not produce a receipt.");
      return { ...issued, testRun: result.testRun, participantSession: result.participantSession };
    },
    async issueRunCommands(input) {
      const commands: MonitorRunCommandResult[] = [];
      const failures: Array<{
        testRunId: string;
        statusCode: number;
        error: string;
        message: string;
        details: unknown;
      }> = [];
      for (const testRunId of input.testRunIds) {
        try {
          commands.push(
            await this.issueRunCommand({
              tenantKey: input.tenantKey,
              workspaceKey: input.workspaceKey,
              testRunId,
              commandType: input.commandType,
              debugArguments: input.debugArguments,
              actorId: input.actorId,
              targetUnitKey: input.targetUnitKey,
              remainingSeconds: input.remainingSeconds
            })
          );
        } catch (error) {
          if (!(error instanceof FirstSliceError)) {
            throw error;
          }
          failures.push({
            testRunId,
            statusCode: error.statusCode,
            error: error.errorCode,
            message: error.message,
            details: error.details
          });
        }
      }
      return { commands, failures };
    }
  };
}
