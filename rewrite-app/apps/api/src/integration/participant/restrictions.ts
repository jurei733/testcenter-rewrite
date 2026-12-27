import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
import type { IntegrationHttp } from "../http.js";

export async function checkTestletCode(
  { requestJson, issueMonitorCommandAndExecute }: Pick<IntegrationHttp, "requestJson" | "issueMonitorCommandAndExecute">
): Promise<void> {
  const tenantKey = "integration-tenant-testlet-code";
  const workspaceKey = "integration-workspace-testlet-code";
  const bookletKey = "BOOKLET.CODE-GATE";
  const entryTestletKey = "entry-block";
  const testletKey = "protected-block";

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
      fileName: "Booklet-code-gate.xml",
      mediaType: "application/xml",
      sourceDocument: `
        <Booklet>
          <Metadata><Id>${bookletKey}</Id><Label>Code Gate Booklet</Label></Metadata>
          <Units>
            <Testlet id="${entryTestletKey}" label="Entry Block">
              <Restrictions>
                <CodeToEnter code="Wolf">Enter the initial block code.</CodeToEnter>
              </Restrictions>
              <Unit id="UNIT.INTRO" label="Introduction" />
            </Testlet>
            <Testlet id="${testletKey}" label="Protected Block">
              <Restrictions>
                <CodeToEnter code="Hase">Enter the supervisor-provided block code.</CodeToEnter>
                <TimeMax minutes="1.5" leave="confirm" />
              </Restrictions>
              <Unit id="UNIT.PROTECTED" label="Protected Unit" />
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
  const contentRelease = await requestJson<{
    contentReleaseDetail: {
      contentRelease: {
        runtimeSnapshot: {
          bookletEntries: Array<{
            testletEntries?: Array<Record<string, unknown>>;
            unitEntries: Array<{ unitKey: string; testletPath?: string[] }>;
          }>;
        };
      };
    };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/content-releases/${contentReleaseId}`
  );
  const importedBooklet =
    contentRelease.body.contentReleaseDetail.contentRelease.runtimeSnapshot
      .bookletEntries[0];
  assert.deepEqual(importedBooklet?.testletEntries, [
    {
      testletKey: entryTestletKey,
      displayLabel: "Entry Block",
      parentTestletKey: null,
      restrictions: {
        codeToEnter: {
          code: "Wolf",
          prompt: "Enter the initial block code."
        }
      }
    },
    {
      testletKey,
      displayLabel: "Protected Block",
      parentTestletKey: null,
      restrictions: {
        codeToEnter: {
          code: "Hase",
          prompt: "Enter the supervisor-provided block code."
        },
        timeMax: { minutes: 1.5, leave: "confirm" }
      }
    }
  ]);
  assert.deepEqual(
    importedBooklet?.unitEntries.map(unit => [unit.unitKey, unit.testletPath ?? []]),
    [
      ["UNIT.INTRO", [entryTestletKey]],
      ["UNIT.PROTECTED", [testletKey]],
      ["UNIT.FINISH", []]
    ]
  );
  await requestJson(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/content-releases/${contentReleaseId}/activate`,
    { method: "POST", body: {} }
  );
  const signIn = await requestJson<{
    participantSession: { participantSessionId: string };
  }>("/api/v1/participant/auth/sign-in", {
    method: "POST",
    body: { tenantKey, workspaceKey, loginKey: "code-gate-participant" }
  });
  const participantSessionId = signIn.body.participantSession.participantSessionId;
  const resume = await requestJson<{
    testRun: { testRunId: string; currentUnitKey: string | null };
  }>(`/api/v1/participant/sessions/${participantSessionId}/resume`, {
    method: "POST",
    body: { bookletKey }
  });
  const testRunId = resume.body.testRun.testRunId;
  assert.equal(resume.body.testRun.currentUnitKey, null);

  const initialState = await requestJson<{
    currentRunState: {
      booklet: { testlets: Array<Record<string, unknown>> };
      navigation: {
        canGoNext: boolean;
        forwardDeniedReasons: string[];
        nextTestletGate: Record<string, unknown> | null;
      };
    };
  }>(`/api/v1/participant/sessions/${participantSessionId}/current-state`);
  assert.equal(initialState.body.currentRunState.navigation.canGoNext, false);
  assert.deepEqual(initialState.body.currentRunState.navigation.nextTestletGate, {
    testletKey: entryTestletKey,
    displayLabel: "Entry Block",
    prompt: "Enter the initial block code.",
    visibleCode: null
  });
  assert.equal(
    JSON.stringify(initialState.body.currentRunState.booklet.testlets).includes(
      "Wolf"
    ),
    false
  );

  const blockedInitialJump = await requestJson<{
    error: string;
    details?: { deniedReasons?: string[] };
  }>(`/api/v1/participant/test-runs/${testRunId}/save-progress`, {
    method: "POST",
    body: { currentUnitKey: "UNIT.PROTECTED", status: "running" }
  });
  assert.equal(blockedInitialJump.status, 409);
  assert.equal(blockedInitialJump.body.error, "booklet_navigation_denied");
  assert.deepEqual(blockedInitialJump.body.details?.deniedReasons, [
    "testlet_code_required"
  ]);

  const entryUnlock = await requestJson<{
    testRun: { currentUnitKey: string | null; unlockedTestletKeys?: string[] };
  }>(
    `/api/v1/participant/test-runs/${testRunId}/testlets/${entryTestletKey}/unlock`,
    { method: "POST", body: { code: "WOLF" } }
  );
  assert.equal(entryUnlock.status, 200);
  assert.equal(entryUnlock.body.testRun.currentUnitKey, "UNIT.INTRO");
  assert.deepEqual(entryUnlock.body.testRun.unlockedTestletKeys, [entryTestletKey]);

  const stateBeforeUnlock = await requestJson<{
    currentRunState: {
      booklet: { testlets: Array<Record<string, unknown>> };
      navigation: {
        canGoNext: boolean;
        forwardDeniedReasons: string[];
        nextTestletGate: Record<string, unknown> | null;
      };
    };
  }>(`/api/v1/participant/sessions/${participantSessionId}/current-state`);
  assert.equal(stateBeforeUnlock.body.currentRunState.navigation.canGoNext, false);
  assert.deepEqual(
    stateBeforeUnlock.body.currentRunState.navigation.forwardDeniedReasons,
    ["testlet_code_required"]
  );
  assert.deepEqual(stateBeforeUnlock.body.currentRunState.navigation.nextTestletGate, {
    testletKey,
    displayLabel: "Protected Block",
    prompt: "Enter the supervisor-provided block code.",
    visibleCode: null
  });
  assert.equal(
    JSON.stringify(stateBeforeUnlock.body.currentRunState.booklet.testlets).includes(
      "Hase"
    ),
    false
  );

  const blockedNavigation = await requestJson<{
    error: string;
    details?: { deniedReasons?: string[] };
  }>(`/api/v1/participant/test-runs/${testRunId}/save-progress`, {
    method: "POST",
    body: { currentUnitKey: "UNIT.PROTECTED", status: "running" }
  });
  assert.equal(blockedNavigation.status, 409);
  assert.equal(blockedNavigation.body.error, "booklet_navigation_denied");
  assert.deepEqual(blockedNavigation.body.details?.deniedReasons, [
    "testlet_code_required"
  ]);

  const wrongCode = await requestJson<{ error: string }>(
    `/api/v1/participant/test-runs/${testRunId}/testlets/${testletKey}/unlock`,
    { method: "POST", body: { code: "wrong" } }
  );
  assert.equal(wrongCode.status, 403);
  assert.equal(wrongCode.body.error, "testlet_unlock_code_invalid");

  const unlocked = await requestJson<{
    testRun: {
      currentUnitKey: string | null;
      unlockedTestletKeys?: string[];
    };
  }>(`/api/v1/participant/test-runs/${testRunId}/testlets/${testletKey}/unlock`, {
    method: "POST",
    body: { code: "hase" }
  });
  assert.equal(unlocked.status, 200);
  assert.equal(unlocked.body.testRun.currentUnitKey, "UNIT.PROTECTED");
  assert.deepEqual(unlocked.body.testRun.unlockedTestletKeys, [
    entryTestletKey,
    testletKey
  ]);

  const replayedUnlock = await requestJson<{
    testRun: { unlockedTestletKeys?: string[] };
  }>(`/api/v1/participant/test-runs/${testRunId}/testlets/${testletKey}/unlock`, {
    method: "POST",
    body: { code: "hAsE" }
  });
  assert.equal(replayedUnlock.status, 200);
  assert.deepEqual(replayedUnlock.body.testRun.unlockedTestletKeys, [
    entryTestletKey,
    testletKey
  ]);

  const codeUnlockLogs = await requestJson<{
    items: Array<{
      testLog: {
        unitKey: string | null;
        originalUnitId: string | null;
        logKey: string;
        logContent: string;
      };
    }>;
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/test-logs?testRunId=${testRunId}&logKey=TESTLETS_CLEARED_CODE&limit=100`
  );
  assert.equal(codeUnlockLogs.status, 200);
  assert.deepEqual(
    codeUnlockLogs.body.items.map(item => ({
      unitKey: item.testLog.unitKey,
      originalUnitId: item.testLog.originalUnitId,
      logKey: item.testLog.logKey,
      unlockedTestletKeys: JSON.parse(item.testLog.logContent) as string[]
    })),
    [
      {
        unitKey: null,
        originalUnitId: null,
        logKey: "TESTLETS_CLEARED_CODE",
        unlockedTestletKeys: [entryTestletKey, testletKey]
      },
      {
        unitKey: null,
        originalUnitId: null,
        logKey: "TESTLETS_CLEARED_CODE",
        unlockedTestletKeys: [entryTestletKey]
      }
    ]
  );

  const stateAfterUnlock = await requestJson<{
    currentRunState: {
      currentUnit: { unitKey: string | null; testletPath: string[] };
      testRun: { unlockedTestletKeys?: string[] };
      navigation: { nextTestletGate: unknown };
    };
  }>(`/api/v1/participant/sessions/${participantSessionId}/current-state`);
  assert.equal(
    stateAfterUnlock.body.currentRunState.currentUnit.unitKey,
    "UNIT.PROTECTED"
  );
  assert.deepEqual(
    stateAfterUnlock.body.currentRunState.currentUnit.testletPath,
    [testletKey]
  );
  assert.deepEqual(stateAfterUnlock.body.currentRunState.testRun.unlockedTestletKeys, [
    entryTestletKey,
    testletKey
  ]);
  assert.equal(stateAfterUnlock.body.currentRunState.navigation.nextTestletGate, null);

  const monitorParticipant = await requestJson<{
    participantSession: { participantSessionId: string };
  }>("/api/v1/participant/auth/sign-in", {
    method: "POST",
    body: { tenantKey, workspaceKey, loginKey: "monitor-code-override" }
  });
  const monitorRun = await requestJson<{
    testRun: { testRunId: string; currentUnitKey: string | null };
  }>(
    `/api/v1/participant/sessions/${monitorParticipant.body.participantSession.participantSessionId}/resume`,
    { method: "POST", body: { bookletKey } }
  );
  assert.equal(monitorRun.body.testRun.currentUnitKey, null);
  const monitorUnlock = await issueMonitorCommandAndExecute<{
    command: {
      commandType: string;
      testRun: {
        currentUnitKey: string | null;
        unlockedTestletKeys?: string[];
        monitorNavigationUnlocked?: boolean;
      };
    };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/monitor/open-runs/${monitorRun.body.testRun.testRunId}/commands`,
    {
      method: "POST",
      body: {
        commandType: "unlock_navigation",
        actorId: "code-monitor"
      }
    }
  );
  assert.equal(monitorUnlock.status, 200);
  assert.equal(monitorUnlock.body.command.commandType, "unlock_navigation");
  assert.equal(monitorUnlock.body.command.testRun.currentUnitKey, null);
  assert.equal(
    monitorUnlock.body.command.testRun.monitorNavigationUnlocked,
    true
  );
  assert.deepEqual(
    monitorUnlock.body.command.testRun.unlockedTestletKeys,
    [entryTestletKey, testletKey]
  );
  const monitorUnlockedEntry = await requestJson<{
    testRun: { currentUnitKey: string | null };
  }>(
    `/api/v1/participant/test-runs/${monitorRun.body.testRun.testRunId}/save-progress`,
    {
      method: "POST",
      body: { currentUnitKey: "UNIT.PROTECTED", status: "running" }
    }
  );
  assert.equal(monitorUnlockedEntry.status, 200);
  assert.equal(
    monitorUnlockedEntry.body.testRun.currentUnitKey,
    "UNIT.PROTECTED"
  );
}

export async function checkRootRestrictions(
  { requestJson, issueMonitorCommandAndExecute }: Pick<IntegrationHttp, "requestJson" | "issueMonitorCommandAndExecute">
): Promise<void> {
  const tenantKey = "integration-tenant-root-restrictions";
  const workspaceKey = "integration-workspace-root-restrictions";
  const bookletKey = "BOOKLET.ROOT-RESTRICTIONS";

  await requestJson("/api/v1/platform/tenants", {
    method: "POST",
    body: { tenantKey, displayName: tenantKey }
  });
  await requestJson(`/api/v1/tenants/${tenantKey}/workspaces`, {
    method: "POST",
    body: { workspaceKey, displayName: workspaceKey }
  });
  for (const [unitId, unitLabel] of [
    ["UNIT.ROOT-1", "Root Unit One"],
    ["UNIT.ROOT-2", "Root Unit Two"]
  ] as const) {
    const unitSource = await requestJson<{
      sourcePackage: { sourcePackageId: string };
    }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages`, {
      method: "POST",
      body: {
        fileName: `${unitId}.xml`,
        mediaType: "application/xml",
        sourceDocument: `
          <Unit>
            <Metadata><Id>${unitId}</Id><Label>${unitLabel}</Label></Metadata>
            <Definition player="">${unitLabel} content</Definition>
          </Unit>
        `
      }
    });
    assert.equal(unitSource.status, 201);
  }
  const sourcePackage = await requestJson<{
    sourcePackage: { sourcePackageId: string };
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages`, {
    method: "POST",
    body: {
      fileName: "Booklet-root-restrictions.xml",
      mediaType: "application/xml",
      sourceDocument: `
        <Booklet xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
          xsi:noNamespaceSchemaLocation="https://raw.githubusercontent.com/iqb-berlin/testcenter/17.6.0/definitions/vo_Booklet.xsd">
          <Metadata><Id>${bookletKey}</Id><Label>Root Restricted Booklet</Label></Metadata>
          <Units>
            <Restrictions>
              <TimeMax minutes="1" leave="forbidden" />
              <DenyNavigationOnIncomplete response="ALWAYS" />
            </Restrictions>
            <Unit id="UNIT.ROOT-1" label="Root Unit One" />
            <Testlet id="inner-timed" label="Inner Timed Block">
              <Restrictions><TimeMax minutes="0.01" leave="allowed" /></Restrictions>
              <Unit id="UNIT.ROOT-2" label="Root Unit Two" />
            </Testlet>
          </Units>
        </Booklet>
      `
    }
  });
  const importResult = await requestJson<{
    stagedContentRelease: {
      contentReleaseId: string;
      runtimeSnapshot: {
        bookletEntries: Array<{
          rootRestrictions?: {
            timeMax?: { minutes: number; leave: string };
            denyNavigationOnIncomplete?: { response?: string };
          };
        }>;
      };
    } | null;
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/import-jobs`, {
    method: "POST",
    body: { sourcePackageId: sourcePackage.body.sourcePackage.sourcePackageId }
  });
  const contentReleaseId = importResult.body.stagedContentRelease?.contentReleaseId;
  assert.ok(contentReleaseId);
  assert.deepEqual(
    importResult.body.stagedContentRelease?.runtimeSnapshot.bookletEntries[0]
      ?.rootRestrictions,
    {
      timeMax: { minutes: 1, leave: "forbidden" },
      denyNavigationOnIncomplete: { response: "always" }
    }
  );
  await requestJson(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/content-releases/${contentReleaseId}/activate`,
    { method: "POST", body: {} }
  );
  const signIn = await requestJson<{
    participantSession: { participantSessionId: string };
  }>("/api/v1/participant/auth/sign-in", {
    method: "POST",
    body: { tenantKey, workspaceKey, loginKey: "root-restrictions-participant" }
  });
  const participantSessionId = signIn.body.participantSession.participantSessionId;
  const resume = await requestJson<{
    testRun: {
      testRunId: string;
      currentUnitKey: string | null;
      testletTimers?: Record<string, { status: string; durationSeconds: number }>;
    };
  }>(`/api/v1/participant/sessions/${participantSessionId}/resume`, {
    method: "POST",
    body: { bookletKey }
  });
  const testRunId = resume.body.testRun.testRunId;
  assert.equal(resume.body.testRun.currentUnitKey, "UNIT.ROOT-1");
  assert.deepEqual(resume.body.testRun.testletTimers?.["[0]"], {
    ...resume.body.testRun.testletTimers?.["[0]"],
    testletKey: "[0]",
    status: "running",
    durationSeconds: 60,
    remainingSeconds: 60,
    endedAt: null
  });
  assert.equal(resume.body.testRun.testletTimers?.["inner-timed"], undefined);

  const blockedForward = await requestJson<{
    error: string;
    details?: { deniedReasons?: string[] };
  }>(`/api/v1/participant/test-runs/${testRunId}/save-progress`, {
    method: "POST",
    body: { currentUnitKey: "UNIT.ROOT-2", status: "running" }
  });
  assert.equal(blockedForward.status, 409);
  assert.deepEqual(blockedForward.body.details?.deniedReasons, [
    "response_incomplete"
  ]);
  const completeResponse = JSON.stringify({
    kind: "verona_unit_state",
    version: 1,
    unitState: {
      presentationProgress: "complete",
      responseProgress: "complete"
    }
  });
  await requestJson(`/api/v1/participant/test-runs/${testRunId}/save-progress`, {
    method: "POST",
    body: {
      currentUnitKey: "UNIT.ROOT-1",
      status: "running",
      unitResponse: completeResponse
    }
  });
  const enteredSecondUnit = await requestJson<{
    testRun: { currentUnitKey: string | null; testletTimers?: Record<string, unknown> };
  }>(`/api/v1/participant/test-runs/${testRunId}/save-progress`, {
    method: "POST",
    body: { currentUnitKey: "UNIT.ROOT-2", status: "running" }
  });
  assert.equal(enteredSecondUnit.status, 200);
  assert.equal(enteredSecondUnit.body.testRun.currentUnitKey, "UNIT.ROOT-2");
  assert.equal(enteredSecondUnit.body.testRun.testletTimers?.["inner-timed"], undefined);
  await requestJson(`/api/v1/participant/test-runs/${testRunId}/save-progress`, {
    method: "POST",
    body: {
      currentUnitKey: "UNIT.ROOT-2",
      status: "running",
      unitResponse: completeResponse
    }
  });
  const blockedCompletion = await requestJson<{
    error: string;
    details?: { deniedReasons?: string[] };
  }>(`/api/v1/participant/test-runs/${testRunId}/complete`, {
    method: "POST",
    body: {}
  });
  assert.equal(blockedCompletion.status, 409);
  assert.deepEqual(blockedCompletion.body.details?.deniedReasons, [
    "testlet_time_leave_forbidden"
  ]);

  const shortenedTimer = await issueMonitorCommandAndExecute<{
    command: { testRun: { testletTimers?: Record<string, {
      durationSeconds: number; status: string; expiresAt: string | null;
    }> } };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/monitor/open-runs/${testRunId}/commands`,
    {
      method: "POST",
      body: {
        commandType: "set_testlet_time",
        targetUnitKey: "UNIT.ROOT-2",
        remainingSeconds: 1,
        actorId: "root-timer-monitor"
      }
    }
  );
  assert.equal(shortenedTimer.status, 200);
  assert.equal(
    shortenedTimer.body.command.testRun.testletTimers?.["[0]"]?.durationSeconds,
    1
  );
  const rootTimer = shortenedTimer.body.command.testRun.testletTimers?.["[0]"];
  assert.equal(rootTimer?.status, "running");
  assert.ok(rootTimer?.expiresAt, "The active root timer must have an authoritative expiry");
  const expiresAtMs = Date.parse(rootTimer.expiresAt);
  assert.ok(Number.isFinite(expiresAtMs), "The root timer expiry must be a valid timestamp");
  // Services keep operation timestamps strictly monotonic. A fast in-memory
  // suite can temporarily put that clock ahead of the client's wall clock,
  // so the command's returned deadline, not a blind 1.1-second sleep, governs
  // when the same unchanged completion/expired-state assertions are valid.
  const untilExpiryMs = Math.max(0, expiresAtMs - Date.now());
  assert.ok(untilExpiryMs < 10_000, "A one-second timer must not acquire an unbounded future deadline");
  await delay(untilExpiryMs + 20);
  const stateAfterExpiry = await requestJson<{
    currentRunState: {
      testRun: {
        status: string;
        currentUnitKey: string | null;
        testletTimers?: Record<string, { status: string }>;
      };
      activeTestletTimer: unknown;
    };
  }>(`/api/v1/participant/sessions/${participantSessionId}/current-state`);
  assert.equal(stateAfterExpiry.body.currentRunState.testRun.status, "completed");
  assert.equal(stateAfterExpiry.body.currentRunState.testRun.currentUnitKey, null);
  assert.equal(
    stateAfterExpiry.body.currentRunState.testRun.testletTimers?.["[0]"]?.status,
    "expired"
  );
  assert.equal(stateAfterExpiry.body.currentRunState.activeTestletTimer, null);
}

export async function checkExpiredTimeLimit(
  { requestJson }: Pick<IntegrationHttp, "requestJson">
): Promise<void> {
  const tenantKey = "integration-tenant-testlet-time-leave";
  const workspaceKey = "integration-workspace-testlet-time-leave";
  const bookletKey = "BOOKLET.TIME-LEAVE";
  const confirmNavigationTestletKey = "confirm-navigation-block";
  const allowedTestletKey = "allowed-block";
  const confirmCompletionTestletKey = "confirm-completion-block";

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
      fileName: "Booklet-time-leave.xml",
      mediaType: "application/xml",
      sourceDocument: `
        <Booklet>
          <Metadata><Id>${bookletKey}</Id><Label>Time Leave Booklet</Label></Metadata>
          <Units>
            <Unit id="UNIT.INTRO" label="Introduction" />
            <Testlet id="${confirmNavigationTestletKey}" label="Confirm Navigation">
              <Restrictions>
                <TimeMax minutes="5" leave="confirm" />
              </Restrictions>
              <Unit id="UNIT.CONFIRM.NAVIGATION" label="Confirm Navigation Unit" />
            </Testlet>
            <Unit id="UNIT.BETWEEN" label="Between" />
            <Testlet id="${allowedTestletKey}" label="Allowed Leave">
              <Restrictions>
                <TimeMax minutes="5" leave="allowed" />
              </Restrictions>
              <Unit id="UNIT.ALLOWED" label="Allowed Unit" />
            </Testlet>
            <Testlet id="${confirmCompletionTestletKey}" label="Confirm Completion">
              <Restrictions>
                <TimeMax minutes="5" leave="confirm" />
              </Restrictions>
              <Unit id="UNIT.CONFIRM.COMPLETION" label="Confirm Completion Unit" />
            </Testlet>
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
    body: { tenantKey, workspaceKey, loginKey: "time-leave-participant" }
  });
  const resume = await requestJson<{
    testRun: { testRunId: string };
  }>(
    `/api/v1/participant/sessions/${signIn.body.participantSession.participantSessionId}/resume`,
    { method: "POST", body: { bookletKey } }
  );
  const testRunId = resume.body.testRun.testRunId;

  const enterConfirmNavigation = await requestJson<{
    testRun: {
      testletTimers?: Record<string, { status: string }>;
    };
  }>(`/api/v1/participant/test-runs/${testRunId}/save-progress`, {
    method: "POST",
    body: { currentUnitKey: "UNIT.CONFIRM.NAVIGATION", status: "running" }
  });
  assert.equal(
    enterConfirmNavigation.body.testRun.testletTimers?.[
      confirmNavigationTestletKey
    ]?.status,
    "running"
  );

  const unconfirmedNavigation = await requestJson<{
    error: string;
    details?: { deniedReasons?: string[] };
  }>(`/api/v1/participant/test-runs/${testRunId}/save-progress`, {
    method: "POST",
    body: { currentUnitKey: "UNIT.BETWEEN", status: "running" }
  });
  assert.equal(unconfirmedNavigation.status, 409);
  assert.equal(unconfirmedNavigation.body.error, "booklet_navigation_denied");
  assert.deepEqual(unconfirmedNavigation.body.details?.deniedReasons, [
    "testlet_time_leave_confirmation_required"
  ]);

  const confirmedNavigation = await requestJson<{
    testRun: {
      currentUnitKey: string | null;
      testletTimers?: Record<string, { status: string }>;
    };
  }>(`/api/v1/participant/test-runs/${testRunId}/save-progress`, {
    method: "POST",
    body: {
      currentUnitKey: "UNIT.BETWEEN",
      status: "running",
      confirmTestletTimeLeave: true
    }
  });
  assert.equal(confirmedNavigation.body.testRun.currentUnitKey, "UNIT.BETWEEN");
  assert.equal(
    confirmedNavigation.body.testRun.testletTimers?.[
      confirmNavigationTestletKey
    ]?.status,
    "cancelled"
  );

  const blockedReentry = await requestJson<{
    error: string;
    details?: { deniedReasons?: string[] };
  }>(`/api/v1/participant/test-runs/${testRunId}/save-progress`, {
    method: "POST",
    body: { currentUnitKey: "UNIT.CONFIRM.NAVIGATION", status: "running" }
  });
  assert.equal(blockedReentry.status, 409);
  assert.deepEqual(blockedReentry.body.details?.deniedReasons, [
    "testlet_time_closed"
  ]);

  await requestJson(`/api/v1/participant/test-runs/${testRunId}/save-progress`, {
    method: "POST",
    body: { currentUnitKey: "UNIT.ALLOWED", status: "running" }
  });
  const leftAllowedBlock = await requestJson<{
    testRun: {
      currentUnitKey: string | null;
      testletTimers?: Record<string, { status: string }>;
    };
  }>(`/api/v1/participant/test-runs/${testRunId}/save-progress`, {
    method: "POST",
    body: { currentUnitKey: "UNIT.CONFIRM.COMPLETION", status: "running" }
  });
  assert.equal(
    leftAllowedBlock.body.testRun.testletTimers?.[allowedTestletKey]?.status,
    "cancelled"
  );
  assert.equal(
    leftAllowedBlock.body.testRun.testletTimers?.[
      confirmCompletionTestletKey
    ]?.status,
    "running"
  );

  const unconfirmedCompletion = await requestJson<{
    error: string;
    details?: { deniedReasons?: string[] };
  }>(`/api/v1/participant/test-runs/${testRunId}/complete`, {
    method: "POST",
    body: {}
  });
  assert.equal(unconfirmedCompletion.status, 409);
  assert.equal(unconfirmedCompletion.body.error, "booklet_completion_denied");
  assert.deepEqual(unconfirmedCompletion.body.details?.deniedReasons, [
    "testlet_time_leave_confirmation_required"
  ]);

  const confirmedCompletion = await requestJson<{
    testRun: {
      status: string;
      testletTimers?: Record<string, { status: string }>;
    };
  }>(`/api/v1/participant/test-runs/${testRunId}/complete`, {
    method: "POST",
    body: { confirmTestletTimeLeave: true }
  });
  assert.equal(confirmedCompletion.status, 200);
  assert.equal(confirmedCompletion.body.testRun.status, "completed");
  assert.equal(
    confirmedCompletion.body.testRun.testletTimers?.[
      confirmCompletionTestletKey
    ]?.status,
    "cancelled"
  );
}

export async function checkLeaveLock(
  { requestJson, issueMonitorCommandAndExecute }: Pick<IntegrationHttp, "requestJson" | "issueMonitorCommandAndExecute">
): Promise<void> {
  const tenantKey = "integration-tenant-testlet-leave-lock";
  const workspaceKey = "integration-workspace-testlet-leave-lock";
  const bookletKey = "BOOKLET.LEAVE-LOCK";
  const unitLockTestletKey = "unit-lock-block";
  const testletLockTestletKey = "testlet-lock-block";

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
      fileName: "Booklet-leave-lock.xml",
      mediaType: "application/xml",
      sourceDocument: `
        <Booklet>
          <Metadata><Id>${bookletKey}</Id><Label>Leave Lock Booklet</Label></Metadata>
          <Units>
            <Testlet id="${unitLockTestletKey}" label="Unit Lock Block">
              <Restrictions>
                <LockAfterLeaving confirm="true" scope="unit" />
              </Restrictions>
              <Unit id="UNIT.LOCK.1" label="Lock Unit One" />
              <Unit id="UNIT.LOCK.2" label="Lock Unit Two" />
            </Testlet>
            <Testlet id="${testletLockTestletKey}" label="Testlet Lock Block">
              <Restrictions>
                <LockAfterLeaving confirm="false" scope="testlet" />
              </Restrictions>
              <Unit id="UNIT.BLOCK.1" label="Block Unit One" />
              <Unit id="UNIT.BLOCK.2" label="Block Unit Two" />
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
    body: { tenantKey, workspaceKey, loginKey: "leave-lock-participant" }
  });
  const participantSessionId = signIn.body.participantSession.participantSessionId;
  const resume = await requestJson<{
    testRun: { testRunId: string; currentUnitKey: string | null };
  }>(`/api/v1/participant/sessions/${participantSessionId}/resume`, {
    method: "POST",
    body: { bookletKey }
  });
  const testRunId = resume.body.testRun.testRunId;
  assert.equal(resume.body.testRun.currentUnitKey, "UNIT.LOCK.1");

  const initialState = await requestJson<{
    currentRunState: {
      activeLeaveLock: {
        scope: string;
        confirm: boolean;
        unitKey: string;
      } | null;
      booklet: {
        testlets: Array<{
          testletKey: string;
          lockAfterLeaving: { scope: string; confirm: boolean } | null;
        }>;
      };
    };
  }>(`/api/v1/participant/sessions/${participantSessionId}/current-state`);
  assert.deepEqual(initialState.body.currentRunState.activeLeaveLock, {
    testletKey: unitLockTestletKey,
    displayLabel: "Unit Lock Block",
    unitKey: "UNIT.LOCK.1",
    unitDisplayLabel: "Lock Unit One",
    scope: "unit",
    confirm: true
  });
  assert.deepEqual(
    initialState.body.currentRunState.booklet.testlets.map(testlet => [
      testlet.testletKey,
      testlet.lockAfterLeaving
    ]),
    [
      [unitLockTestletKey, { confirm: true, scope: "unit" }],
      [testletLockTestletKey, { confirm: false, scope: "testlet" }]
    ]
  );

  const unconfirmedUnitLeave = await requestJson<{
    error: string;
    details?: { deniedReasons?: string[] };
  }>(`/api/v1/participant/test-runs/${testRunId}/save-progress`, {
    method: "POST",
    body: { currentUnitKey: "UNIT.LOCK.2", status: "running" }
  });
  assert.equal(unconfirmedUnitLeave.status, 409);
  assert.deepEqual(unconfirmedUnitLeave.body.details?.deniedReasons, [
    "testlet_leave_confirmation_required"
  ]);

  const firstUnitLeave = await requestJson<{
    testRun: {
      currentUnitKey: string | null;
      lockedUnitKeys?: string[];
    };
  }>(`/api/v1/participant/test-runs/${testRunId}/save-progress`, {
    method: "POST",
    body: {
      currentUnitKey: "UNIT.LOCK.2",
      status: "running",
      confirmTestletLeaveLock: true
    }
  });
  assert.equal(firstUnitLeave.body.testRun.currentUnitKey, "UNIT.LOCK.2");
  assert.deepEqual(firstUnitLeave.body.testRun.lockedUnitKeys, ["UNIT.LOCK.1"]);

  const blockedUnitReentry = await requestJson<{
    error: string;
    details?: { deniedReasons?: string[] };
  }>(`/api/v1/participant/test-runs/${testRunId}/save-progress`, {
    method: "POST",
    body: { currentUnitKey: "UNIT.LOCK.1", status: "running" }
  });
  assert.equal(blockedUnitReentry.status, 409);
  assert.deepEqual(blockedUnitReentry.body.details?.deniedReasons, [
    "testlet_leave_locked"
  ]);

  await requestJson(`/api/v1/participant/test-runs/${testRunId}/save-progress`, {
    method: "POST",
    body: {
      currentUnitKey: "UNIT.BLOCK.1",
      status: "running",
      confirmTestletLeaveLock: true
    }
  });
  const withinTestlet = await requestJson<{
    testRun: { lockedTestletKeys?: string[] };
  }>(`/api/v1/participant/test-runs/${testRunId}/save-progress`, {
    method: "POST",
    body: { currentUnitKey: "UNIT.BLOCK.2", status: "running" }
  });
  assert.deepEqual(withinTestlet.body.testRun.lockedTestletKeys, []);

  const leftTestlet = await requestJson<{
    testRun: {
      currentUnitKey: string | null;
      lockedTestletKeys?: string[];
      lockedUnitKeys?: string[];
    };
  }>(`/api/v1/participant/test-runs/${testRunId}/save-progress`, {
    method: "POST",
    body: { currentUnitKey: "UNIT.FINISH", status: "running" }
  });
  assert.equal(leftTestlet.body.testRun.currentUnitKey, "UNIT.FINISH");
  assert.deepEqual(leftTestlet.body.testRun.lockedTestletKeys, [
    testletLockTestletKey
  ]);
  assert.deepEqual(leftTestlet.body.testRun.lockedUnitKeys, [
    "UNIT.LOCK.1",
    "UNIT.LOCK.2"
  ]);

  const participantLeaveLockLogs = await requestJson<{
    items: Array<{
      testLog: { logKey: string; logContent: string; unitKey: string | null };
    }>;
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/test-logs?testRunId=${testRunId}&limit=100`
  );
  assert.deepEqual(
    new Set(
      participantLeaveLockLogs.body.items
        .filter(item => item.testLog.logKey === "UNITS_LOCKED_AFTER_LEAVE")
        .map(item => item.testLog.logContent)
    ),
    new Set(["[1]", "[1,2]"])
  );
  assert.deepEqual(
    participantLeaveLockLogs.body.items
      .filter(item => item.testLog.logKey === "TESTLETS_LOCKED_AFTER_LEAVE")
      .map(item => item.testLog.logContent),
    [`["${testletLockTestletKey}"]`]
  );
  assert.ok(
    participantLeaveLockLogs.body.items
      .filter(item =>
        item.testLog.logKey === "UNITS_LOCKED_AFTER_LEAVE" ||
        item.testLog.logKey === "TESTLETS_LOCKED_AFTER_LEAVE"
      )
      .every(item => item.testLog.unitKey === null)
  );

  const stateAfterReload = await requestJson<{
    currentRunState: {
      bookletUnits: Array<{ unitKey: string; isLocked: boolean }>;
      navigation: { previousUnitKey: string | null; canGoPrevious: boolean };
    };
  }>(`/api/v1/participant/sessions/${participantSessionId}/current-state`);
  assert.deepEqual(
    stateAfterReload.body.currentRunState.bookletUnits.map(unit => [
      unit.unitKey,
      unit.isLocked
    ]),
    [
      ["UNIT.LOCK.1", true],
      ["UNIT.LOCK.2", true],
      ["UNIT.BLOCK.1", true],
      ["UNIT.BLOCK.2", true],
      ["UNIT.FINISH", false]
    ]
  );
  assert.equal(
    stateAfterReload.body.currentRunState.navigation.previousUnitKey,
    null
  );
  assert.equal(stateAfterReload.body.currentRunState.navigation.canGoPrevious, false);

  const blockedTestletReentry = await requestJson<{
    error: string;
    details?: { deniedReasons?: string[] };
  }>(`/api/v1/participant/test-runs/${testRunId}/save-progress`, {
    method: "POST",
    body: { currentUnitKey: "UNIT.BLOCK.1", status: "running" }
  });
  assert.equal(blockedTestletReentry.status, 409);
  assert.deepEqual(blockedTestletReentry.body.details?.deniedReasons, [
    "testlet_leave_locked"
  ]);

  const monitorGoto = await issueMonitorCommandAndExecute<{
    command: {
      commandType: string;
      actorId: string | null;
      previousStatus: string;
      testRun: {
        status: string;
        currentUnitKey: string | null;
        lockedTestletKeys?: string[];
        lockedUnitKeys?: string[];
      };
    };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/monitor/open-runs/${testRunId}/commands`,
    {
      method: "POST",
      body: {
        commandType: "goto",
        targetUnitKey: "UNIT.BLOCK.1",
        actorId: "leave-lock-monitor"
      }
    }
  );
  assert.equal(monitorGoto.status, 200);
  assert.equal(monitorGoto.body.command.commandType, "goto");
  assert.equal(monitorGoto.body.command.actorId, "leave-lock-monitor");
  assert.equal(monitorGoto.body.command.previousStatus, "running");
  assert.equal(monitorGoto.body.command.testRun.status, "running");
  assert.equal(
    monitorGoto.body.command.testRun.currentUnitKey,
    "UNIT.BLOCK.1"
  );
  assert.deepEqual(monitorGoto.body.command.testRun.lockedTestletKeys, []);
  assert.deepEqual(monitorGoto.body.command.testRun.lockedUnitKeys, [
    "UNIT.LOCK.1",
    "UNIT.LOCK.2"
  ]);
  const monitorUnlock = await issueMonitorCommandAndExecute<{
    command: {
      commandType: string;
      testRun: {
        monitorNavigationUnlocked?: boolean;
        lockedTestletKeys?: string[];
        lockedUnitKeys?: string[];
      };
    };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/monitor/open-runs/${testRunId}/commands`,
    {
      method: "POST",
      body: {
        commandType: "unlock_navigation",
        actorId: "leave-lock-monitor"
      }
    }
  );
  assert.equal(monitorUnlock.status, 200);
  assert.equal(monitorUnlock.body.command.commandType, "unlock_navigation");
  assert.equal(monitorUnlock.body.command.testRun.monitorNavigationUnlocked, true);
  assert.deepEqual(monitorUnlock.body.command.testRun.lockedTestletKeys, []);
  assert.deepEqual(monitorUnlock.body.command.testRun.lockedUnitKeys, []);
  const monitorUnlockedNavigation = await requestJson<{
    testRun: { currentUnitKey: string | null };
  }>(`/api/v1/participant/test-runs/${testRunId}/save-progress`, {
    method: "POST",
    body: { currentUnitKey: "UNIT.BLOCK.2", status: "running" }
  });
  assert.equal(
    monitorUnlockedNavigation.body.testRun.currentUnitKey,
    "UNIT.BLOCK.2"
  );

  const completionSignIn = await requestJson<{
    participantSession: { participantSessionId: string };
  }>("/api/v1/participant/auth/sign-in", {
    method: "POST",
    body: { tenantKey, workspaceKey, loginKey: "leave-lock-completion" }
  });
  const completionResume = await requestJson<{
    testRun: { testRunId: string };
  }>(
    `/api/v1/participant/sessions/${completionSignIn.body.participantSession.participantSessionId}/resume`,
    { method: "POST", body: { bookletKey } }
  );
  const completionRunId = completionResume.body.testRun.testRunId;
  const unconfirmedCompletion = await requestJson<{
    error: string;
    details?: { deniedReasons?: string[] };
  }>(`/api/v1/participant/test-runs/${completionRunId}/complete`, {
    method: "POST",
    body: {}
  });
  assert.equal(unconfirmedCompletion.status, 409);
  assert.deepEqual(unconfirmedCompletion.body.details?.deniedReasons, [
    "testlet_leave_confirmation_required"
  ]);
  const confirmedCompletion = await requestJson<{
    testRun: { status: string; lockedUnitKeys?: string[] };
  }>(`/api/v1/participant/test-runs/${completionRunId}/complete`, {
    method: "POST",
    body: { confirmTestletLeaveLock: true }
  });
  assert.equal(confirmedCompletion.body.testRun.status, "completed");
  assert.deepEqual(confirmedCompletion.body.testRun.lockedUnitKeys, [
    "UNIT.LOCK.1"
  ]);

  const completionLeaveLockLogs = await requestJson<{
    items: Array<{ testLog: { logKey: string; logContent: string } }>;
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/test-logs?testRunId=${completionRunId}&limit=100`
  );
  assert.ok(
    completionLeaveLockLogs.body.items.some(item =>
      item.testLog.logKey === "UNITS_LOCKED_AFTER_LEAVE" &&
      item.testLog.logContent === "[1]"
    )
  );

  const lockActivities = await requestJson<{
    items: Array<{ activityEvent: { eventType: string } }>;
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/activity-events?eventType=testlet_leave_lock_activated`
  );
  assert.equal(lockActivities.body.items.length, 4);
}
