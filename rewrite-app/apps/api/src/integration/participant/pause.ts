import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
import type { IntegrationHttp } from "../http.js";
import { ISO_DATE_REGEX } from "../fixtures/dates.js";

export async function checkTimedTestletPause(
  { requestJson, requestText, issueMonitorCommandAndExecute }: Pick<IntegrationHttp, "requestJson" | "requestText" | "issueMonitorCommandAndExecute">
): Promise<void> {
  const tenantKey = "integration-tenant-testlet-timer";
  const workspaceKey = "integration-workspace-testlet-timer";
  const bookletKey = "BOOKLET.TIMER";
  const testletKey = "timed-block";
  const authoredTimerDurationSeconds = 6;

  await requestJson("/api/v1/platform/tenants", {
    method: "POST",
    body: { tenantKey, displayName: tenantKey }
  });
  await requestJson(`/api/v1/tenants/${tenantKey}/workspaces`, {
    method: "POST",
    body: { workspaceKey, displayName: workspaceKey }
  });
  const sourcePackage = await requestJson<{
    sourcePackage: { sourcePackageId: string };
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages`, {
    method: "POST",
    body: {
      fileName: "Booklet-timer.xml",
      mediaType: "application/xml",
      sourceDocument: `
        <Booklet>
          <Metadata><Id>${bookletKey}</Id><Label>Timer Booklet</Label></Metadata>
          <BookletConfig>
            <Config key="unit_show_time_left">ON</Config>
            <Config key="unit_time_left_warnings">1,0.5</Config>
          </BookletConfig>
          <Units>
            <Unit id="UNIT.INTRO" label="Introduction" />
            <Testlet id="${testletKey}" label="Timed Block">
              <Restrictions>
                <TimeMax minutes="0.1" leave="forbidden" />
              </Restrictions>
              <Unit id="UNIT.TIMED" label="Timed Unit" />
            </Testlet>
            <Unit id="UNIT.FINISH" label="Finish" />
          </Units>
        </Booklet>
      `
    }
  });
  const importResult = await requestJson<{
    stagedContentRelease: { contentReleaseId: string } | null;
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/import-jobs`, {
    method: "POST",
    body: { sourcePackageId: sourcePackage.body.sourcePackage.sourcePackageId }
  });
  const contentReleaseId = importResult.body.stagedContentRelease?.contentReleaseId;
  assert.ok(contentReleaseId);
  await requestJson(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/content-releases/${contentReleaseId}/activate`,
    { method: "POST", body: {} }
  );
  const signIn = await requestJson<{
    participantSession: { participantSessionId: string };
  }>("/api/v1/participant/auth/sign-in", {
    method: "POST",
    body: { tenantKey, workspaceKey, loginKey: "timer-participant" }
  });
  const participantSessionId = signIn.body.participantSession.participantSessionId;
  const resume = await requestJson<{
    testRun: { testRunId: string; currentUnitKey: string | null };
  }>(`/api/v1/participant/sessions/${participantSessionId}/resume`, {
    method: "POST",
    body: { bookletKey }
  });
  const testRunId = resume.body.testRun.testRunId;
  assert.equal(resume.body.testRun.currentUnitKey, "UNIT.INTRO");

  const entered = await requestJson<{
    testRun: {
      currentUnitKey: string | null;
      testletTimers?: Record<
        string,
        {
          status: string;
          durationSeconds: number;
          remainingSeconds: number;
          startedAt: string;
          expiresAt: string | null;
        }
      >;
    };
  }>(`/api/v1/participant/test-runs/${testRunId}/save-progress`, {
    method: "POST",
    body: { currentUnitKey: "UNIT.TIMED", status: "running" }
  });
  assert.equal(entered.status, 200);
  assert.equal(entered.body.testRun.currentUnitKey, "UNIT.TIMED");
  assert.equal(entered.body.testRun.testletTimers?.[testletKey]?.status, "running");
  assert.equal(
    entered.body.testRun.testletTimers?.[testletKey]?.durationSeconds,
    authoredTimerDurationSeconds
  );
  assert.match(
    entered.body.testRun.testletTimers?.[testletKey]?.expiresAt ?? "",
    ISO_DATE_REGEX
  );

  const currentUnitResponse = JSON.stringify({
    kind: "verona_unit_state",
    version: 1,
    unitState: {
      presentationProgress: "complete",
      responseProgress: "some"
    },
    playerState: {
      currentPage: "page-2",
      validPages: [
        { id: "page-1", label: "Introduction" },
        { id: "page-2", label: "Review" }
      ]
    }
  });
  const savedCurrentUnitState = await requestJson(
    `/api/v1/participant/test-runs/${testRunId}/save-progress`,
    {
      method: "POST",
      body: {
        responseUnitKey: "UNIT.TIMED",
        unitResponse: currentUnitResponse,
        status: "running"
      }
    }
  );
  assert.equal(savedCurrentUnitState.status, 200);

  const blockedLeave = await requestJson<{
    error: string;
    details?: { deniedReasons?: string[] };
  }>(`/api/v1/participant/test-runs/${testRunId}/save-progress`, {
    method: "POST",
    body: { currentUnitKey: "UNIT.FINISH", status: "running" }
  });
  assert.equal(blockedLeave.status, 409);
  assert.equal(blockedLeave.body.error, "booklet_navigation_denied");
  assert.deepEqual(blockedLeave.body.details?.deniedReasons, [
    "testlet_time_leave_forbidden"
  ]);

  const paused = await requestJson<{
    testRun: {
      status: string;
      testletTimers?: Record<
        string,
        { status: string; remainingSeconds: number; expiresAt: string | null }
      >;
    };
  }>(`/api/v1/participant/test-runs/${testRunId}/save-progress`, {
    method: "POST",
    body: { status: "paused" }
  });
  assert.equal(paused.status, 200);
  assert.equal(paused.body.testRun.status, "paused");
  assert.equal(paused.body.testRun.testletTimers?.[testletKey]?.status, "paused");
  const pausedRemainingSeconds =
    paused.body.testRun.testletTimers?.[testletKey]?.remainingSeconds;
  assert.ok(
    typeof pausedRemainingSeconds === "number" &&
      pausedRemainingSeconds > 0 &&
      pausedRemainingSeconds <= authoredTimerDurationSeconds
  );
  assert.equal(paused.body.testRun.testletTimers?.[testletKey]?.expiresAt, null);

  const controllerErrorAt = Date.now() + 1_000;
  const monitorStateRequestStartedAt = Date.now();
  const savedMonitorTestState = await requestJson<{ savedCount: number }>(
    `/api/v1/participant/test-runs/${testRunId}/test-logs`,
    {
      method: "POST",
      body: {
        deliveryId: `monitor-test-state-error:${testRunId}`,
        logs: [
          {
            entries: [
              {
                key: "CONTROLLER",
                content: "ERROR",
                timeStamp: controllerErrorAt
              },
              {
                key: "CONTROLLER",
                content: "RUNNING",
                timeStamp: controllerErrorAt - 1
              },
              {
                key: "CONNECTION",
                content: "LOST",
                timeStamp: controllerErrorAt
              },
              {
                key: "UNBOUNDED_CLIENT_KEY",
                content: "must-not-project",
                timeStamp: controllerErrorAt
              }
            ]
          },
          {
            unitKey: "UNIT.TIMED",
            entries: [
              {
                key: "CONTROLLER",
                content: "RUNNING",
                timeStamp: controllerErrorAt + 10
              }
            ]
          }
        ]
      }
    }
  );
  assert.equal(savedMonitorTestState.status, 200);
  assert.equal(savedMonitorTestState.body.savedCount, 5);

  const openRunsWithTimer = await requestJson<{
    items: Array<{
      testRunId: string;
      bookletLabel: string;
      bookletSpecies: string | null;
      currentUnitKey: string | null;
      currentUnitLabel: string | null;
      currentUnitState: {
        presentationProgress: string | null;
        responseProgress: string | null;
        currentPageId: string | null;
        currentPageLabel: string | null;
        currentPageIndex: number | null;
        pageCount: number | null;
      } | null;
      currentBlockKey: string | null;
      currentBlockLabel: string | null;
      testState: Record<string, string>;
      updatedAt: string;
      blockNavigationTargets: Array<{
        blockKey: string;
        targetUnitKey: string;
        timeMaxMinutes: number | null;
        timer: {
          testletKey: string;
          status: string;
          remainingSeconds: number;
        } | null;
      }>;
      activeTestletTimer: {
        testletKey: string;
        displayLabel: string;
        status: string;
        durationSeconds: number;
        remainingSeconds: number;
        startedAt: string;
        expiresAt: string | null;
        updatedAt: string;
        endedAt: string | null;
        current: boolean;
        leave: string | null;
      } | null;
    }>;
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/monitor/open-runs?testRunId=${testRunId}`
  );
  assert.equal(openRunsWithTimer.status, 200);
  assert.equal(
    openRunsWithTimer.body.items[0]?.testState.CONTROLLER,
    "ERROR",
    "The newest test-wide controller state must win over older and unit-scoped values."
  );
  assert.equal(openRunsWithTimer.body.items[0]?.testState.CONNECTION, "LOST");
  assert.deepEqual(openRunsWithTimer.body.items[0]?.currentUnitState, {
    presentationProgress: "complete",
    responseProgress: "some",
    currentPageId: "page-2",
    currentPageLabel: "Review",
    currentPageIndex: 1,
    pageCount: 2
  });
  assert.ok(
    Date.parse(openRunsWithTimer.body.items[0]?.updatedAt ?? "") >=
      monitorStateRequestStartedAt,
    "Monitor activity must advance when a test-wide state update is recorded."
  );
  assert.equal(
    openRunsWithTimer.body.items[0]?.testState.UNBOUNDED_CLIENT_KEY,
    undefined,
    "Arbitrary client log keys must not inflate the live monitor read model."
  );
  assert.deepEqual(
    {
      bookletLabel: openRunsWithTimer.body.items[0]?.bookletLabel,
      bookletSpecies: openRunsWithTimer.body.items[0]?.bookletSpecies,
      currentUnitKey: openRunsWithTimer.body.items[0]?.currentUnitKey,
      currentUnitLabel: openRunsWithTimer.body.items[0]?.currentUnitLabel,
      currentBlockKey: openRunsWithTimer.body.items[0]?.currentBlockKey,
      currentBlockLabel: openRunsWithTimer.body.items[0]?.currentBlockLabel
    },
    {
      bookletLabel: "Timer Booklet",
      bookletSpecies: "species: 1",
      currentUnitKey: "UNIT.TIMED",
      currentUnitLabel: "Timed Unit",
      currentBlockKey: testletKey,
      currentBlockLabel: "Timed Block"
    }
  );
  const monitorTimer = openRunsWithTimer.body.items[0]?.activeTestletTimer;
  assert.ok(monitorTimer);
  const timedNavigationTarget =
    openRunsWithTimer.body.items[0]?.blockNavigationTargets.find(
      target => target.targetUnitKey === "UNIT.TIMED"
    );
  assert.deepEqual(
    timedNavigationTarget
      ? {
          blockKey: timedNavigationTarget.blockKey,
          timeMaxMinutes: timedNavigationTarget.timeMaxMinutes,
          timerTestletKey: timedNavigationTarget.timer?.testletKey,
          timerStatus: timedNavigationTarget.timer?.status,
          timerRemainingSeconds:
            timedNavigationTarget.timer?.remainingSeconds
        }
      : null,
    {
      blockKey: testletKey,
      timeMaxMinutes: authoredTimerDurationSeconds / 60,
      timerTestletKey: testletKey,
      timerStatus: "paused",
      timerRemainingSeconds: pausedRemainingSeconds
    }
  );
  assert.deepEqual(
    {
      ...monitorTimer,
      updatedAt: "<timestamp>"
    },
    {
      testletKey,
      displayLabel: "Timed Block",
      status: "paused",
      durationSeconds: authoredTimerDurationSeconds,
      remainingSeconds: pausedRemainingSeconds,
      startedAt: entered.body.testRun.testletTimers?.[testletKey]?.startedAt,
      expiresAt: null,
      updatedAt: "<timestamp>",
      endedAt: null,
      current: true,
      leave: "forbidden"
    }
  );
  assert.match(monitorTimer.updatedAt, ISO_DATE_REGEX);

  const savedControllerRecovery = await requestJson<{ savedCount: number }>(
    `/api/v1/participant/test-runs/${testRunId}/test-logs`,
    {
      method: "POST",
      body: {
        deliveryId: `monitor-test-state-recovery:${testRunId}`,
        logs: [{
          entries: [{
            key: "CONTROLLER",
            content: "RUNNING",
            timeStamp: controllerErrorAt + 1
          }]
        }]
      }
    }
  );
  assert.equal(savedControllerRecovery.status, 200);
  assert.equal(savedControllerRecovery.body.savedCount, 1);
  const openRunsAfterControllerRecovery = await requestJson<{
    items: Array<{ testState: Record<string, string> }>;
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/monitor/open-runs?testRunId=${testRunId}`
  );
  assert.equal(
    openRunsAfterControllerRecovery.body.items[0]?.testState.CONTROLLER,
    "RUNNING"
  );

  const studyMonitorRunWithTimer = await requestJson<{
    studyMonitorRun: {
      testletTimers: Array<typeof monitorTimer>;
    };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/study-monitor/runs/${testRunId}`
  );
  assert.equal(studyMonitorRunWithTimer.status, 200);
  assert.deepEqual(
    studyMonitorRunWithTimer.body.studyMonitorRun.testletTimers,
    [monitorTimer]
  );

  const openRunsTimerCsv = await requestText(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/exports/open-runs.csv?testRunId=${testRunId}`
  );
  assert.equal(openRunsTimerCsv.status, 200);
  assert.match(
    openRunsTimerCsv.body,
    /^tenantKey,workspaceKey,participantSessionId,testRunId,loginKey,groupKey,executionMode,bookletKey,bookletLabel,bookletSpecies,bookletError,bookletAssignmentKey,bookletStates,testState,status,locked,currentUnitKey,currentUnitLabel,currentBlockKey,currentBlockLabel,activeTestletTimer,updatedAt,rosterBookletKey,rosterDisplayName,currentUnitState\n/
  );
  assert.match(openRunsTimerCsv.body, /Timed Block/);
  assert.match(openRunsTimerCsv.body, /CONTROLLER.*RUNNING/);
  assert.match(openRunsTimerCsv.body, /presentationProgress.*complete/);

  const studyMonitorTimerCsv = await requestText(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/exports/study-monitor-runs/${testRunId}.csv`
  );
  assert.equal(studyMonitorTimerCsv.status, 200);
  assert.match(
    studyMonitorTimerCsv.body,
    /^tenantKey,workspaceKey,generatedAt,testRunId,participantSessionId,loginKey,groupKey,groupLabel,displayName,bookletKey,bookletLabel,testRunStatus,currentUnitKey,adaptiveStates,testletTimers,unitKey,unitLabel,expected,current,answered,responseLength,reviewCount,response\n/
  );
  assert.match(studyMonitorTimerCsv.body, /Timed Block/);

  await delay(1_100);
  const stateWhilePaused = await requestJson<{
    currentRunState: {
      currentUnit: { unitKey: string | null };
      activeTestletTimer: {
        status: string;
        remainingSeconds: number;
        showTimeLeft: boolean;
        warningMinutes: number[];
      } | null;
    };
  }>(`/api/v1/participant/sessions/${participantSessionId}/current-state`);
  assert.equal(stateWhilePaused.body.currentRunState.currentUnit.unitKey, "UNIT.TIMED");
  assert.deepEqual(stateWhilePaused.body.currentRunState.activeTestletTimer, {
    testletKey,
    displayLabel: "Timed Block",
    status: "paused",
    durationSeconds: authoredTimerDurationSeconds,
    remainingSeconds: pausedRemainingSeconds,
    startedAt: entered.body.testRun.testletTimers?.[testletKey]?.startedAt,
    expiresAt: null,
    leave: "forbidden",
    showTimeLeft: true,
    warningMinutes: [1, 0.5]
  });

  const resumed = await requestJson<{
    testRun: {
      status: string;
      testletTimers?: Record<
        string,
        { status: string; remainingSeconds: number; expiresAt: string | null }
      >;
    };
  }>(`/api/v1/participant/test-runs/${testRunId}/resume`, {
    method: "POST",
    body: {}
  });
  assert.equal(resumed.status, 200);
  assert.equal(resumed.body.testRun.status, "running");
  assert.equal(resumed.body.testRun.testletTimers?.[testletKey]?.status, "running");
  assert.match(
    resumed.body.testRun.testletTimers?.[testletKey]?.expiresAt ?? "",
    ISO_DATE_REGEX
  );
  const resumedRemainingSeconds =
    resumed.body.testRun.testletTimers?.[testletKey]?.remainingSeconds;
  assert.ok(
    typeof resumedRemainingSeconds === "number" && resumedRemainingSeconds > 0
  );

  await delay((resumedRemainingSeconds + 0.25) * 1_000);
  const stateAfterExpiry = await requestJson<{
    currentRunState: {
      currentUnit: { unitKey: string | null };
      testRun: {
        testletTimers?: Record<
          string,
          { status: string; remainingSeconds: number; endedAt: string | null }
        >;
      };
      activeTestletTimer: unknown;
    };
  }>(`/api/v1/participant/sessions/${participantSessionId}/current-state`);
  assert.equal(stateAfterExpiry.status, 200);
  assert.equal(stateAfterExpiry.body.currentRunState.currentUnit.unitKey, "UNIT.FINISH");
  assert.equal(stateAfterExpiry.body.currentRunState.activeTestletTimer, null);
  assert.equal(
    stateAfterExpiry.body.currentRunState.testRun.testletTimers?.[testletKey]?.status,
    "expired"
  );
  assert.equal(
    stateAfterExpiry.body.currentRunState.testRun.testletTimers?.[testletKey]
      ?.remainingSeconds,
    0
  );
  assert.match(
    stateAfterExpiry.body.currentRunState.testRun.testletTimers?.[testletKey]
      ?.endedAt ?? "",
    ISO_DATE_REGEX
  );

  const blockedReentry = await requestJson<{
    error: string;
    details?: { deniedReasons?: string[] };
  }>(`/api/v1/participant/test-runs/${testRunId}/save-progress`, {
    method: "POST",
    body: { currentUnitKey: "UNIT.TIMED", status: "running" }
  });
  assert.equal(blockedReentry.status, 409);
  assert.equal(blockedReentry.body.error, "booklet_navigation_denied");
  assert.deepEqual(blockedReentry.body.details?.deniedReasons, [
    "testlet_time_closed"
  ]);

  const monitorUnlock = await issueMonitorCommandAndExecute<{
    command: {
      testRun: {
        monitorNavigationUnlocked?: boolean;
        testletTimers?: Record<string, { status: string }>;
      };
    };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/monitor/open-runs/${testRunId}/commands`,
    {
      method: "POST",
      body: {
        commandType: "unlock_navigation",
        actorId: "timer-monitor"
      }
    }
  );
  assert.equal(monitorUnlock.status, 200);
  assert.equal(monitorUnlock.body.command.testRun.monitorNavigationUnlocked, true);
  assert.equal(
    monitorUnlock.body.command.testRun.testletTimers?.[testletKey]?.status,
    "expired"
  );
  const stillBlockedReentry = await requestJson<{
    error: string;
    details?: { deniedReasons?: string[] };
  }>(`/api/v1/participant/test-runs/${testRunId}/save-progress`, {
    method: "POST",
    body: { currentUnitKey: "UNIT.TIMED", status: "running" }
  });
  assert.equal(stillBlockedReentry.status, 409);
  assert.deepEqual(stillBlockedReentry.body.details?.deniedReasons, [
    "testlet_time_closed"
  ]);

  const restoredTimer = await issueMonitorCommandAndExecute<{
    command: {
      commandType: string;
      previousStatus: string;
      testRun: {
        status: string;
        currentUnitKey: string | null;
        testletTimers?: Record<
          string,
          {
            status: string;
            durationSeconds: number;
            remainingSeconds: number;
            startedAt: string;
            expiresAt: string | null;
            updatedAt: string;
            endedAt: string | null;
          }
        >;
      };
    };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/monitor/open-runs/${testRunId}/commands`,
    {
      method: "POST",
      body: {
        commandType: "set_testlet_time",
        targetUnitKey: "UNIT.TIMED",
        remainingSeconds: 1,
        actorId: "timer-monitor"
      }
    }
  );
  assert.equal(restoredTimer.status, 200);
  assert.equal(restoredTimer.body.command.commandType, "set_testlet_time");
  assert.equal(restoredTimer.body.command.previousStatus, "running");
  assert.equal(restoredTimer.body.command.testRun.status, "running");
  assert.equal(restoredTimer.body.command.testRun.currentUnitKey, "UNIT.FINISH");
  assert.deepEqual(restoredTimer.body.command.testRun.testletTimers?.[testletKey], {
    testletKey,
    status: "paused",
    durationSeconds: 1,
    remainingSeconds: 1,
    startedAt:
      restoredTimer.body.command.testRun.testletTimers?.[testletKey]?.startedAt,
    expiresAt: null,
    updatedAt:
      restoredTimer.body.command.testRun.testletTimers?.[testletKey]?.updatedAt,
    endedAt: null
  });
  const restoredReentry = await requestJson<{
    testRun: {
      currentUnitKey: string | null;
      testletTimers?: Record<string, { status: string; expiresAt: string | null }>;
    };
  }>(`/api/v1/participant/test-runs/${testRunId}/save-progress`, {
    method: "POST",
    body: { currentUnitKey: "UNIT.TIMED", status: "running" }
  });
  assert.equal(restoredReentry.status, 200);
  assert.equal(restoredReentry.body.testRun.currentUnitKey, "UNIT.TIMED");
  assert.equal(
    restoredReentry.body.testRun.testletTimers?.[testletKey]?.status,
    "running"
  );
  assert.match(
    restoredReentry.body.testRun.testletTimers?.[testletKey]?.expiresAt ?? "",
    ISO_DATE_REGEX
  );
  await delay(1_100);
  const stateAfterRestoredExpiry = await requestJson<{
    currentRunState: {
      currentUnit: { unitKey: string | null };
      testRun: { testletTimers?: Record<string, { status: string }> };
    };
  }>(`/api/v1/participant/sessions/${participantSessionId}/current-state`);
  assert.equal(
    stateAfterRestoredExpiry.body.currentRunState.currentUnit.unitKey,
    "UNIT.FINISH"
  );
  assert.equal(
    stateAfterRestoredExpiry.body.currentRunState.testRun.testletTimers?.[
      testletKey
    ]?.status,
    "expired"
  );

  const monitorReopenedTimer = await issueMonitorCommandAndExecute<{
    command: {
      testRun: {
        currentUnitKey: string | null;
        status: string;
        testletTimers?: Record<
          string,
          {
            status: string;
            durationSeconds: number;
            remainingSeconds: number;
            expiresAt: string | null;
          }
        >;
      };
    };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/monitor/open-runs/${testRunId}/commands`,
    {
      method: "POST",
      body: {
        commandType: "goto",
        targetUnitKey: "UNIT.TIMED",
        remainingSeconds: 10,
        actorId: "timer-monitor"
      }
    }
  );
  assert.equal(monitorReopenedTimer.status, 200);
  assert.equal(
    monitorReopenedTimer.body.command.testRun.currentUnitKey,
    "UNIT.TIMED"
  );
  assert.equal(monitorReopenedTimer.body.command.testRun.status, "running");
  assert.equal(
    monitorReopenedTimer.body.command.testRun.testletTimers?.[testletKey]
      ?.status,
    "running"
  );
  assert.equal(
    monitorReopenedTimer.body.command.testRun.testletTimers?.[testletKey]
      ?.durationSeconds,
    10
  );
  assert.equal(
    monitorReopenedTimer.body.command.testRun.testletTimers?.[testletKey]
      ?.remainingSeconds,
    10
  );
  assert.match(
    monitorReopenedTimer.body.command.testRun.testletTimers?.[testletKey]
      ?.expiresAt ?? "",
    ISO_DATE_REGEX
  );

  const batchReopenedTimer = await issueMonitorCommandAndExecute<{
    succeededCount: number;
    failedCount: number;
    commands: Array<{
      testRun: {
        currentUnitKey: string | null;
        testletTimers?: Record<
          string,
          { status: string; durationSeconds: number; remainingSeconds: number }
        >;
      };
    }>;
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/monitor/open-runs/commands`,
    {
      method: "POST",
      body: {
        commandType: "goto",
        testRunIds: [testRunId],
        targetUnitKey: "UNIT.TIMED",
        remainingSeconds: 20,
        actorId: "timer-monitor-batch"
      }
    }
  );
  assert.equal(batchReopenedTimer.status, 200);
  assert.equal(batchReopenedTimer.body.succeededCount, 1);
  assert.equal(batchReopenedTimer.body.failedCount, 0);
  assert.equal(
    batchReopenedTimer.body.commands[0]?.testRun.currentUnitKey,
    "UNIT.TIMED"
  );
  const batchTimer =
    batchReopenedTimer.body.commands[0]?.testRun.testletTimers?.[testletKey];
  assert.deepEqual(
    batchTimer
      ? {
          status: batchTimer.status,
          durationSeconds: batchTimer.durationSeconds,
          remainingSeconds: batchTimer.remainingSeconds
        }
      : null,
    { status: "running", durationSeconds: 20, remainingSeconds: 20 }
  );

  const monitorActivity = await requestJson<{
    items: Array<{
      activityEvent: {
        eventType: string;
        details: {
          commandType?: string;
          targetUnitKey?: string | null;
          targetTestletKey?: string | null;
          previousTimerStatus?: string | null;
          previousRemainingSeconds?: number | null;
          remainingSeconds?: number | null;
          nextStatus?: string;
        };
      };
    }>;
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/activity-events?limit=100`
  );
  const setTimeActivity = monitorActivity.body.items.find(
    item => item.activityEvent.details.commandType === "set_testlet_time"
  );
  const gotoRestorationActivity = monitorActivity.body.items.find(
    item =>
      item.activityEvent.details.commandType === "goto" &&
      item.activityEvent.eventType === "monitor_run_command_executed" &&
      item.activityEvent.details.remainingSeconds === 10
  );
  assert.ok(gotoRestorationActivity);
  assert.equal(
    gotoRestorationActivity.activityEvent.details.targetTestletKey,
    testletKey
  );
  assert.equal(
    gotoRestorationActivity.activityEvent.details.previousTimerStatus,
    "expired"
  );
  assert.ok(setTimeActivity);
  assert.deepEqual(
    {
      commandType: setTimeActivity.activityEvent.details.commandType,
      targetUnitKey: setTimeActivity.activityEvent.details.targetUnitKey,
      targetTestletKey: setTimeActivity.activityEvent.details.targetTestletKey,
      previousTimerStatus:
        setTimeActivity.activityEvent.details.previousTimerStatus,
      previousRemainingSeconds:
        setTimeActivity.activityEvent.details.previousRemainingSeconds,
      remainingSeconds: setTimeActivity.activityEvent.details.remainingSeconds,
      nextStatus: setTimeActivity.activityEvent.details.nextStatus
    },
    {
      commandType: "set_testlet_time",
      targetUnitKey: "UNIT.TIMED",
      targetTestletKey: testletKey,
      previousTimerStatus: "expired",
      previousRemainingSeconds: 0,
      remainingSeconds: 1,
      nextStatus: "running"
    }
  );

  const startedActivity = await requestJson<{
    items: Array<{ activityEvent: { eventType: string } }>;
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/activity-events?eventType=testlet_timer_started`
  );
  const expiredActivity = await requestJson<{
    items: Array<{ activityEvent: { eventType: string } }>;
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/activity-events?eventType=testlet_timer_expired`
  );
  assert.equal(startedActivity.body.items.length, 2);
  assert.equal(expiredActivity.body.items.length, 2);

  const timerStateLogs = await requestJson<{
    items: Array<{
      testLog: {
        unitKey: string | null;
        originalUnitId: string | null;
        logKey: string;
        logContent: string;
      };
    }>;
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/test-logs?testRunId=${testRunId}&logKey=TESTLETS_TIMELEFT&limit=100`
  );
  assert.equal(timerStateLogs.status, 200);
  assert.equal(timerStateLogs.body.items.length, 8);
  assert.equal(
    timerStateLogs.body.items.every(
      item =>
        item.testLog.unitKey === null &&
        item.testLog.originalUnitId === null &&
        item.testLog.logKey === "TESTLETS_TIMELEFT"
    ),
    true
  );
  const timerStateMinutes = timerStateLogs.body.items.map(item =>
    (JSON.parse(item.testLog.logContent) as Record<string, number>)[testletKey]
  );
  for (const expectedMinutes of [
    authoredTimerDurationSeconds / 60,
    0,
    1 / 60,
    10 / 60,
    20 / 60
  ]) {
    assert.ok(
      timerStateMinutes.includes(expectedMinutes),
      `Expected a TESTLETS_TIMELEFT snapshot with ${expectedMinutes} minutes.`
    );
  }
}
