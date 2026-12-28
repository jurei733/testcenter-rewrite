import assert from "node:assert/strict";
import { rmSync } from "node:fs";
import { resolve } from "node:path";
import type { IntegrationHttp } from "../http.js";
import { createIsolatedServer, closeServer } from "../servers.js";

export async function checkCommandDelivery(
  { requestJsonAt, issueMonitorCommandAndExecuteAt }: Pick<IntegrationHttp, "requestJsonAt" | "issueMonitorCommandAndExecuteAt">
): Promise<void> {
  const requestedStore = process.env.FIRST_SLICE_STORE;
  const isolatedStore = requestedStore === "file" || requestedStore === "sqlite"
    ? requestedStore
    : "memory";
  const storagePath = resolve(
    ".data",
    `monitor-command-logs-${process.pid}.${isolatedStore === "file" ? "json" : "sqlite"}`
  );
  const isolatedEnvironment: Record<string, string> = {
    FIRST_SLICE_STORE: isolatedStore,
    FIRST_SLICE_BOOTSTRAP_DEMO: "true",
    FIRST_SLICE_OPERATOR_AUTH_REQUIRED: "true"
  };
  if (isolatedStore === "file") {
    isolatedEnvironment.FIRST_SLICE_FILE = storagePath;
  } else if (isolatedStore === "sqlite") {
    isolatedEnvironment.FIRST_SLICE_SQLITE_FILE = storagePath;
  }
  const isolated = await createIsolatedServer(isolatedEnvironment);

  try {
    const signIn = await requestJsonAt<{
      sessionToken: string;
      adminUser: { adminUserId: string };
    }>(isolated.baseUrl, "/api/v1/admin/auth/sign-in", {
      method: "POST",
      body: {
        username: "demo-admin",
        password: "demo-admin-password"
      }
    });

    assert.equal(signIn.status, 200);
    const authorization = `Bearer ${signIn.body.sessionToken}`;
    const monitorActorId = signIn.body.adminUser.adminUserId;

    const participantSignIn = await requestJsonAt<{
      participantSession: {
        participantSessionId: string;
        loginKey: string;
        groupKey: string;
      };
    }>(isolated.baseUrl, "/api/v1/participant/auth/sign-in", {
      method: "POST",
      body: {
        workspaceKey: "demo-workspace",
        loginKey: "student-demo"
      }
    });

    assert.equal(participantSignIn.status, 200);

    const resumed = await requestJsonAt<{
      testRun: { testRunId: string; status: string; bookletKey: string };
    }>(
      isolated.baseUrl,
      `/api/v1/participant/sessions/${participantSignIn.body.participantSession.participantSessionId}/resume`,
      { method: "POST" }
    );

    assert.equal(resumed.status, 200);
    assert.equal(resumed.body.testRun.status, "running");
    assert.equal(resumed.body.testRun.bookletKey, "booklet:demo");

    const commandPath = `/api/v1/tenants/demo-tenant/workspaces/demo-workspace/monitor/open-runs/${resumed.body.testRun.testRunId}/commands`;
    const pauseCommand = await issueMonitorCommandAndExecuteAt<{
      command: {
        commandId: string;
        commandType: string;
        actorId: string | null;
        previousStatus: string;
        testRun: {
          testRunId: string;
          status: string;
          pauseSource?: string;
        };
        participantSession: { participantSessionId: string; loginKey: string };
      };
    }>(isolated.baseUrl, commandPath, {
      method: "POST",
      headers: { authorization },
      body: {
        commandType: "pause",
        actorId: "operator-demo"
      }
    });

    assert.equal(pauseCommand.status, 200);
    assert.equal(pauseCommand.body.command.commandType, "pause");
    assert.equal(pauseCommand.body.command.actorId, monitorActorId);
    assert.equal(pauseCommand.body.command.previousStatus, "running");
    assert.equal(pauseCommand.body.command.testRun.status, "paused");
    assert.equal(pauseCommand.body.command.testRun.pauseSource, "monitor");
    assert.equal(
      pauseCommand.body.command.participantSession.participantSessionId,
      participantSignIn.body.participantSession.participantSessionId
    );

    const stateAfterMonitorPause = await requestJsonAt<{
      currentRunState: {
        availableActions: string[];
        testRun: {
          status: string;
          pauseSource?: string;
          currentUnitKey: string | null;
          unitResponses: Record<string, string>;
        };
      };
    }>(
      isolated.baseUrl,
      `/api/v1/participant/sessions/${participantSignIn.body.participantSession.participantSessionId}/current-state`
    );
    assert.equal(stateAfterMonitorPause.status, 200);
    assert.equal(stateAfterMonitorPause.body.currentRunState.testRun.status, "paused");
    assert.equal(
      stateAfterMonitorPause.body.currentRunState.testRun.pauseSource,
      "monitor"
    );
    assert.equal(
      stateAfterMonitorPause.body.currentRunState.availableActions.includes("resume"),
      false
    );
    assert.equal(
      stateAfterMonitorPause.body.currentRunState.availableActions.includes(
        "save_progress"
      ),
      false
    );
    assert.equal(
      stateAfterMonitorPause.body.currentRunState.availableActions.includes(
        "complete"
      ),
      false
    );

    const testLogsBeforePausedStarterReturn = await requestJsonAt<{
      items: Array<{ testLog: { logKey: string; logContent: string } }>;
    }>(isolated.baseUrl, "/api/v1/tenants/demo-tenant/workspaces/demo-workspace/test-logs", {headers: {authorization}});
    assert.equal(testLogsBeforePausedStarterReturn.status, 200);

    const returnToStarterDuringMonitorPause = await requestJsonAt<{
      testRun: { status: string; pauseSource?: string };
      runtimeState: {
        runtimeStatus: string;
        availableAction: string;
        latestTestRun: { status: string; pauseSource?: string } | null;
      };
    }>(
      isolated.baseUrl,
      `/api/v1/participant/test-runs/${resumed.body.testRun.testRunId}/return-to-starter`,
      { method: "POST" }
    );
    assert.equal(returnToStarterDuringMonitorPause.status, 200);
    assert.equal(returnToStarterDuringMonitorPause.body.testRun.status, "paused");
    assert.equal(
      returnToStarterDuringMonitorPause.body.testRun.pauseSource,
      "monitor"
    );
    assert.equal(
      returnToStarterDuringMonitorPause.body.runtimeState.runtimeStatus,
      "in_progress"
    );
    assert.equal(
      returnToStarterDuringMonitorPause.body.runtimeState.availableAction,
      "resume"
    );
    assert.equal(
      returnToStarterDuringMonitorPause.body.runtimeState.latestTestRun
        ?.pauseSource,
      "monitor"
    );

    const testLogsAfterPausedStarterReturn = await requestJsonAt<{
      items: Array<{ testLog: { logKey: string; logContent: string } }>;
    }>(
      isolated.baseUrl,
      "/api/v1/tenants/demo-tenant/workspaces/demo-workspace/test-logs",
      { headers: { authorization } }
    );
    assert.equal(testLogsAfterPausedStarterReturn.status, 200);
    assert.equal(
      testLogsAfterPausedStarterReturn.body.items.some(
        item =>
          item.testLog.logKey === "CONTROLLER" &&
          item.testLog.logContent === "TERMINATED_PAUSED"
      ),
      false
    );
    assert.deepEqual(testLogsAfterPausedStarterReturn.body.items, testLogsBeforePausedStarterReturn.body.items,
      "Source's visible pause status page leaves without termination or another test-state write.");

    const participantResumeDuringMonitorPause = await requestJsonAt<{
      error: string;
    }>(
      isolated.baseUrl,
      `/api/v1/participant/test-runs/${resumed.body.testRun.testRunId}/resume`,
      { method: "POST" }
    );
    assert.equal(participantResumeDuringMonitorPause.status, 409);
    assert.equal(
      participantResumeDuringMonitorPause.body.error,
      "test_run_monitor_paused"
    );

    const participantCompleteDuringMonitorPause = await requestJsonAt<{
      error: string;
    }>(
      isolated.baseUrl,
      `/api/v1/participant/test-runs/${resumed.body.testRun.testRunId}/complete`,
      { method: "POST" }
    );
    assert.equal(participantCompleteDuringMonitorPause.status, 409);
    assert.equal(
      participantCompleteDuringMonitorPause.body.error,
      "test_run_monitor_paused"
    );

    const sessionResumeDuringMonitorPause = await requestJsonAt<{
      testRun: { status: string; pauseSource?: string };
    }>(
      isolated.baseUrl,
      `/api/v1/participant/sessions/${participantSignIn.body.participantSession.participantSessionId}/resume`,
      { method: "POST" }
    );
    assert.equal(sessionResumeDuringMonitorPause.status, 200);
    assert.equal(sessionResumeDuringMonitorPause.body.testRun.status, "paused");
    assert.equal(
      sessionResumeDuringMonitorPause.body.testRun.pauseSource,
      "monitor"
    );

    const staleSaveDuringMonitorPause = await requestJsonAt<{
      testRun: {
        status: string;
        pauseSource?: string;
        currentUnitKey: string | null;
        unitResponses: Record<string, string>;
      };
    }>(
      isolated.baseUrl,
      `/api/v1/participant/test-runs/${resumed.body.testRun.testRunId}/save-progress`,
      {
        method: "POST",
        body: {
          deliveryId: "monitor-pause-buffered-save",
          responseUnitKey: "unit-intro",
          status: "running",
          unitResponse: "Buffered before monitor pause"
        }
      }
    );
    assert.equal(staleSaveDuringMonitorPause.status, 200);
    assert.equal(staleSaveDuringMonitorPause.body.testRun.status, "paused");
    assert.equal(staleSaveDuringMonitorPause.body.testRun.pauseSource, "monitor");
    assert.equal(
      staleSaveDuringMonitorPause.body.testRun.currentUnitKey,
      stateAfterMonitorPause.body.currentRunState.testRun.currentUnitKey
    );
    assert.equal(
      staleSaveDuringMonitorPause.body.testRun.unitResponses["unit-intro"],
      "Buffered before monitor pause"
    );

    const openRunsAfterPause = await requestJsonAt<{
      items: Array<{
        testRunId: string;
        participantSessionId: string;
        status: string;
        loginKey: string;
        groupKey: string;
        bookletKey: string;
        bookletSpecies: string | null;
        bookletError: string | null;
        currentUnitKey: string | null;
      }>;
    }>(
      isolated.baseUrl,
      `/api/v1/tenants/demo-tenant/workspaces/demo-workspace/monitor/open-runs?loginKey=student-demo&groupKey=group%3Astudent-demo&bookletKey=booklet%3Ademo&participantSessionId=${participantSignIn.body.participantSession.participantSessionId}&testRunId=${resumed.body.testRun.testRunId}&status=paused&limit=1`,
      { headers: { authorization } }
    );

    assert.equal(openRunsAfterPause.status, 200);
    assert.equal(openRunsAfterPause.body.items[0]?.testRunId, resumed.body.testRun.testRunId);
    assert.equal(
      openRunsAfterPause.body.items[0]?.participantSessionId,
      participantSignIn.body.participantSession.participantSessionId
    );
    assert.equal(openRunsAfterPause.body.items[0]?.status, "paused");
    assert.equal(openRunsAfterPause.body.items[0]?.loginKey, "student-demo");
    assert.equal(openRunsAfterPause.body.items[0]?.groupKey, "group:student-demo");
    assert.equal(openRunsAfterPause.body.items[0]?.bookletKey, "booklet:demo");
    assert.equal(openRunsAfterPause.body.items[0]?.bookletSpecies, "species: 0");
    assert.equal(openRunsAfterPause.body.items[0]?.bookletError, null);

    const openRunsBySpecies = await requestJsonAt<{ items: unknown[] }>(
      isolated.baseUrl,
      "/api/v1/tenants/demo-tenant/workspaces/demo-workspace/monitor/open-runs?bookletSpecies=species%3A%200",
      { headers: { authorization } }
    );
    assert.equal(openRunsBySpecies.status, 200);
    assert.equal(openRunsBySpecies.body.items.length, 1);

    const openRunsByOtherSpecies = await requestJsonAt<{ items: unknown[] }>(
      isolated.baseUrl,
      "/api/v1/tenants/demo-tenant/workspaces/demo-workspace/monitor/open-runs?bookletSpecies=species%3A%209",
      { headers: { authorization } }
    );
    assert.equal(openRunsByOtherSpecies.status, 200);
    assert.equal(openRunsByOtherSpecies.body.items.length, 0);

    const unlockNavigationCommand = await issueMonitorCommandAndExecuteAt<{
      command: {
        commandType: string;
        previousStatus: string;
        testRun: { status: string; monitorNavigationUnlocked?: boolean };
      };
    }>(isolated.baseUrl, commandPath, {
      method: "POST",
      headers: { authorization },
      body: {
        commandType: "unlock_navigation",
        actorId: "operator-demo"
      }
    });
    assert.equal(unlockNavigationCommand.status, 200);
    assert.equal(
      unlockNavigationCommand.body.command.commandType,
      "unlock_navigation"
    );
    assert.equal(unlockNavigationCommand.body.command.previousStatus, "paused");
    assert.equal(unlockNavigationCommand.body.command.testRun.status, "paused");
    assert.equal(
      unlockNavigationCommand.body.command.testRun.monitorNavigationUnlocked,
      true
    );

    const lockNavigationCommand = await issueMonitorCommandAndExecuteAt<{
      command: {
        commandType: string;
        previousStatus: string;
        testRun: { status: string; monitorNavigationUnlocked?: boolean };
      };
    }>(isolated.baseUrl, commandPath, {
      method: "POST",
      headers: { authorization },
      body: {
        commandType: "lock_navigation",
        actorId: "operator-demo"
      }
    });
    assert.equal(lockNavigationCommand.status, 200);
    assert.equal(
      lockNavigationCommand.body.command.commandType,
      "lock_navigation"
    );
    assert.equal(lockNavigationCommand.body.command.previousStatus, "paused");
    assert.equal(lockNavigationCommand.body.command.testRun.status, "paused");
    assert.equal(
      lockNavigationCommand.body.command.testRun.monitorNavigationUnlocked,
      false
    );

    const lockTestCommand = await issueMonitorCommandAndExecuteAt<{
      command: {
        commandType: string;
        previousLocked: boolean;
        testRun: { status: string; locked?: boolean };
      };
    }>(isolated.baseUrl, commandPath, {
      method: "POST",
      headers: { authorization },
      body: {
        commandType: "lock_test",
        actorId: "operator-demo"
      }
    });
    assert.equal(lockTestCommand.status, 200);
    assert.equal(lockTestCommand.body.command.commandType, "lock_test");
    assert.equal(lockTestCommand.body.command.previousLocked, false);
    assert.equal(lockTestCommand.body.command.testRun.status, "paused");
    assert.equal(lockTestCommand.body.command.testRun.locked, true);

    const blockedParticipantResume = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      `/api/v1/participant/test-runs/${resumed.body.testRun.testRunId}/resume`,
      { method: "POST" }
    );
    assert.equal(blockedParticipantResume.status, 423);
    assert.equal(blockedParticipantResume.body.error, "test_run_locked");

    const lockedRuntimeState = await requestJsonAt<{
      runtimeState: {
        runtimeStatus: string;
        availableAction: string;
        latestTestRun: { locked?: boolean };
        booklets: Array<{ status: string }>;
      };
    }>(
      isolated.baseUrl,
      `/api/v1/participant/sessions/${participantSignIn.body.participantSession.participantSessionId}/runtime-state`
    );
    assert.equal(lockedRuntimeState.status, 200);
    assert.equal(lockedRuntimeState.body.runtimeState.runtimeStatus, "locked");
    assert.equal(lockedRuntimeState.body.runtimeState.availableAction, "none");
    assert.equal(lockedRuntimeState.body.runtimeState.latestTestRun.locked, true);
    assert.equal(lockedRuntimeState.body.runtimeState.booklets[0]?.status, "locked");

    const lockedOpenRuns = await requestJsonAt<{
      items: Array<{ testRunId: string; locked?: boolean }>;
    }>(
      isolated.baseUrl,
      "/api/v1/tenants/demo-tenant/workspaces/demo-workspace/monitor/open-runs",
      { headers: { authorization } }
    );
    assert.equal(lockedOpenRuns.status, 200);
    assert.equal(
      lockedOpenRuns.body.items.find(
        item => item.testRunId === resumed.body.testRun.testRunId
      )?.locked,
      true
    );

    const unlockTestCommand = await issueMonitorCommandAndExecuteAt<{
      command: {
        commandType: string;
        previousLocked: boolean;
        testRun: { status: string; locked?: boolean };
      };
    }>(isolated.baseUrl, commandPath, {
      method: "POST",
      headers: { authorization },
      body: {
        commandType: "unlock_test",
        actorId: "operator-demo"
      }
    });
    assert.equal(unlockTestCommand.status, 200);
    assert.equal(unlockTestCommand.body.command.commandType, "unlock_test");
    assert.equal(unlockTestCommand.body.command.previousLocked, true);
    assert.equal(unlockTestCommand.body.command.testRun.status, "paused");
    assert.equal(unlockTestCommand.body.command.testRun.locked, false);

    const resumeCommand = await issueMonitorCommandAndExecuteAt<{
      command: {
        commandType: string;
        previousStatus: string;
        testRun: { status: string; pauseSource?: string };
      };
    }>(isolated.baseUrl, commandPath, {
      method: "POST",
      headers: { authorization },
      body: {
        commandType: "resume",
        actorId: "operator-demo"
      }
    });

    assert.equal(resumeCommand.status, 200);
    assert.equal(resumeCommand.body.command.commandType, "resume");
    assert.equal(resumeCommand.body.command.previousStatus, "paused");
    assert.equal(resumeCommand.body.command.testRun.status, "running");
    assert.equal(resumeCommand.body.command.testRun.pauseSource, undefined);

    const missingTimeTarget = await issueMonitorCommandAndExecuteAt<{ error: string }>(
      isolated.baseUrl,
      commandPath,
      {
        method: "POST",
        headers: { authorization },
        body: { commandType: "set_testlet_time", remainingSeconds: 60 }
      }
    );
    assert.equal(missingTimeTarget.status, 400);
    assert.equal(
      missingTimeTarget.body.error,
      "monitor_time_target_unit_required"
    );

    const invalidTime = await issueMonitorCommandAndExecuteAt<{ error: string }>(
      isolated.baseUrl,
      commandPath,
      {
        method: "POST",
        headers: { authorization },
        body: {
          commandType: "set_testlet_time",
          targetUnitKey: "unit-finish",
          remainingSeconds: 0
        }
      }
    );
    assert.equal(invalidTime.status, 400);
    assert.equal(
      invalidTime.body.error,
      "monitor_time_remaining_seconds_invalid"
    );

    const nonTimedTarget = await issueMonitorCommandAndExecuteAt<{ error: string }>(
      isolated.baseUrl,
      commandPath,
      {
        method: "POST",
        headers: { authorization },
        body: {
          commandType: "set_testlet_time",
          targetUnitKey: "unit-finish",
          remainingSeconds: 60
        }
      }
    );
    assert.equal(nonTimedTarget.status, 400);
    assert.equal(nonTimedTarget.body.error, "monitor_time_target_not_timed");

    const nonTimedGotoRestoration = await issueMonitorCommandAndExecuteAt<{ error: string }>(
      isolated.baseUrl,
      commandPath,
      {
        method: "POST",
        headers: { authorization },
        body: {
          commandType: "goto",
          targetUnitKey: "unit-finish",
          remainingSeconds: 60
        }
      }
    );
    assert.equal(nonTimedGotoRestoration.status, 400);
    assert.equal(
      nonTimedGotoRestoration.body.error,
      "monitor_goto_time_target_not_timed"
    );

    const missingGotoTarget = await issueMonitorCommandAndExecuteAt<{ error: string }>(
      isolated.baseUrl,
      commandPath,
      {
        method: "POST",
        headers: { authorization },
        body: {
          commandType: "goto",
          actorId: "operator-demo"
        }
      }
    );
    assert.equal(missingGotoTarget.status, 400);
    assert.equal(
      missingGotoTarget.body.error,
      "monitor_goto_target_unit_required"
    );

    const invalidGotoTarget = await issueMonitorCommandAndExecuteAt<{ error: string }>(
      isolated.baseUrl,
      commandPath,
      {
        method: "POST",
        headers: { authorization },
        body: {
          commandType: "goto",
          targetUnitKey: "unit-missing",
          actorId: "operator-demo"
        }
      }
    );
    assert.equal(invalidGotoTarget.status, 400);
    assert.equal(
      invalidGotoTarget.body.error,
      "monitor_goto_target_unit_invalid"
    );

    const gotoCommand = await issueMonitorCommandAndExecuteAt<{
      command: {
        commandType: string;
        previousStatus: string;
        testRun: { status: string; currentUnitKey: string | null };
      };
    }>(isolated.baseUrl, commandPath, {
      method: "POST",
      headers: { authorization },
      body: {
        commandType: "goto",
        targetUnitKey: "unit-finish",
        actorId: "operator-demo"
      }
    });
    assert.equal(gotoCommand.status, 200);
    assert.equal(gotoCommand.body.command.commandType, "goto");
    assert.equal(gotoCommand.body.command.previousStatus, "running");
    assert.equal(gotoCommand.body.command.testRun.status, "running");
    assert.equal(
      gotoCommand.body.command.testRun.currentUnitKey,
      "unit-finish"
    );

    const completeCommand = await issueMonitorCommandAndExecuteAt<{
      command: {
        commandType: string;
        previousStatus: string;
        testRun: {
          status: string;
          locked?: boolean;
          currentUnitKey: string | null;
          completedAt: string | null;
        };
        participantSession: { status: string };
      };
    }>(isolated.baseUrl, commandPath, {
      method: "POST",
      headers: { authorization },
      body: {
        commandType: "complete_and_lock",
        actorId: "operator-demo"
      }
    });

    assert.equal(completeCommand.status, 200);
    assert.equal(completeCommand.body.command.commandType, "complete_and_lock");
    assert.equal(completeCommand.body.command.previousStatus, "running");
    assert.equal(completeCommand.body.command.testRun.status, "paused");
    assert.equal(completeCommand.body.command.testRun.locked, true);
    assert.equal(completeCommand.body.command.testRun.currentUnitKey, "unit-finish");
    assert.equal(completeCommand.body.command.testRun.completedAt, null);
    assert.equal(completeCommand.body.command.participantSession.status, "signed_in");

    const originalMonitorCommandLogs = await requestJsonAt<{
      items: Array<{
        testLog: {
          logKey: string;
          logContent: string;
          unitKey: string | null;
        };
      }>;
    }>(
      isolated.baseUrl,
      `/api/v1/tenants/demo-tenant/workspaces/demo-workspace/test-logs?testRunId=${resumed.body.testRun.testRunId}&limit=100`,
      { headers: { authorization } }
    );
    assert.equal(originalMonitorCommandLogs.status, 200);
    const executedCommandLogs = originalMonitorCommandLogs.body.items.filter(
      item => item.testLog.logKey === "command executed"
    );
    assert.deepEqual(
      new Set(executedCommandLogs.map(item => item.testLog.logContent)),
      new Set([
        "pause",
        "resume",
        "goto id unit-finish",
        "terminate lock"
      ])
    );
    assert.equal(executedCommandLogs.length, 4);
    const lockedByMonitorLogs = originalMonitorCommandLogs.body.items.filter(
      item => item.testLog.logKey === "locked by monitor"
    );
    assert.deepEqual(
      lockedByMonitorLogs.map(item => item.testLog.logContent),
      [monitorActorId, monitorActorId]
    );
    assert.ok(
      [...executedCommandLogs, ...lockedByMonitorLogs].every(
        item => item.testLog.unitKey === null
      )
    );

    const lockedResume = await requestJsonAt<{ error: string }>(isolated.baseUrl,
      `/api/v1/participant/sessions/${participantSignIn.body.participantSession.participantSessionId}/resume`,
      { method: "POST" });
    assert.equal(lockedResume.status, 423);
    assert.equal(lockedResume.body.error, "test_run_locked");

    // Final completion is a separate participant operation. Its closed-Run
    // guard still rejects subsequently issued monitor commands.
    assert.equal((await issueMonitorCommandAndExecuteAt(isolated.baseUrl, commandPath,
      { method: "POST", headers: { authorization }, body: { commandType: "unlock_test" } })).status, 200);
    assert.equal((await requestJsonAt(isolated.baseUrl,
      `/api/v1/participant/test-runs/${resumed.body.testRun.testRunId}/complete`, { method: "POST" })).status, 200);
    const repeatCommand = await issueMonitorCommandAndExecuteAt<{ error: string }>(
      isolated.baseUrl,
      commandPath,
      {
        method: "POST",
        headers: { authorization },
        body: {
          commandType: "resume",
          actorId: "operator-demo"
        }
      }
    );

    assert.equal(repeatCommand.status, 409);
    assert.equal(repeatCommand.body.error, "test_run_already_completed");

    const openRunsAfterComplete = await requestJsonAt<{
      items: Array<{ testRunId: string; status: string; loginKey: string }>;
    }>(
      isolated.baseUrl,
      "/api/v1/tenants/demo-tenant/workspaces/demo-workspace/monitor/open-runs",
      { headers: { authorization } }
    );

    assert.equal(openRunsAfterComplete.status, 200);
    assert.equal(
      openRunsAfterComplete.body.items.some(
        item => item.testRunId === resumed.body.testRun.testRunId
      ),
      false
    );

    const commandActivity = await requestJsonAt<{
      items: Array<{
        activityEvent: {
          eventType: string;
          actorId: string | null;
          subjectId: string;
          details: {
            commandId?: string;
            commandType?: string;
            previousStatus?: string;
            nextStatus?: string;
            previousLocked?: boolean;
            locked?: boolean;
            completedAt?: string | null;
            previousUnitKey?: string | null;
            targetUnitKey?: string | null;
            previousNavigationUnlocked?: boolean;
            navigationUnlocked?: boolean;
            participantSessionId?: string;
            loginKey?: string;
            groupKey?: string;
            bookletKey?: string;
            displayName?: string | null;
          };
        };
      }>;
    }>(
      isolated.baseUrl,
      "/api/v1/tenants/demo-tenant/workspaces/demo-workspace/activity-events?eventType=monitor_run_command_issued&limit=20",
      { headers: { authorization } }
    );

    assert.equal(commandActivity.status, 200);
    assert.equal(commandActivity.body.items.shift()?.activityEvent.details.commandType, "unlock_test");
    assert.equal(commandActivity.body.items.length, 8);
    assert.deepEqual(
      commandActivity.body.items.map(item => item.activityEvent.details.commandType),
      [
        "complete_and_lock",
        "goto",
        "resume",
        "unlock_test",
        "lock_test",
        "lock_navigation",
        "unlock_navigation",
        "pause"
      ]
    );
    assert.equal(
      commandActivity.body.items[0]?.activityEvent.actorId,
      monitorActorId
    );
    assert.equal(
      commandActivity.body.items[0]?.activityEvent.subjectId,
      resumed.body.testRun.testRunId
    );
    assert.equal(commandActivity.body.items[0]?.activityEvent.details.previousStatus, "running");
    assert.equal(commandActivity.body.items[0]?.activityEvent.details.nextStatus, "running");
    assert.equal(commandActivity.body.items[0]?.activityEvent.details.previousLocked, false);
    assert.equal(commandActivity.body.items[0]?.activityEvent.details.locked, false);
    assert.equal(commandActivity.body.items[0]?.activityEvent.details.loginKey, "student-demo");
    assert.equal(
      commandActivity.body.items[0]?.activityEvent.details.participantSessionId,
      participantSignIn.body.participantSession.participantSessionId
    );
    assert.equal(
      commandActivity.body.items[0]?.activityEvent.details.groupKey,
      participantSignIn.body.participantSession.groupKey
    );
    assert.equal(
      commandActivity.body.items[0]?.activityEvent.details.bookletKey,
      resumed.body.testRun.bookletKey
    );
    assert.equal(
      commandActivity.body.items[0]?.activityEvent.details.displayName,
      "Demo Student"
    );
    assert.equal(
      commandActivity.body.items[1]?.activityEvent.details.targetUnitKey,
      "unit-finish"
    );
    assert.equal(
      commandActivity.body.items[5]?.activityEvent.details
        .previousNavigationUnlocked,
      true
    );
    assert.equal(
      commandActivity.body.items[5]?.activityEvent.details.navigationUnlocked,
      false
    );
    assert.deepEqual(
      commandActivity.body.items.map(item => item.activityEvent.details.bookletKey),
      [
        "booklet:demo",
        "booklet:demo",
        "booklet:demo",
        "booklet:demo",
        "booklet:demo",
        "booklet:demo",
        "booklet:demo",
        "booklet:demo"
      ]
    );
  } finally {
    await closeServer(isolated.server);
    if (isolatedStore !== "memory") {
      for (const suffix of ["", "-shm", "-wal", "-journal"]) {
        rmSync(`${storagePath}${suffix}`, { force: true });
      }
    }
  }
}
