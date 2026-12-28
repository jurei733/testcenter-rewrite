import assert from "node:assert/strict";
import type { IntegrationHttp } from "../http.js";

export async function checkExecutionModes(
  { requestJson, requestText, issueMonitorCommandAndExecute }: Pick<IntegrationHttp, "requestJson" | "requestText" | "issueMonitorCommandAndExecute">
): Promise<void> {
  const tenantKey = "integration-tenant-execution-modes";
  const workspaceKey = "integration-workspace-execution-modes";
  const bookletKey = "BOOKLET.EXECUTION-MODES";
  const protectedTestletKey = "protected-testlet";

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
      fileName: "Booklet-execution-modes.xml",
      mediaType: "application/xml",
      sourceDocument: `
        <Booklet>
          <Metadata>
            <Id>${bookletKey}</Id>
            <Label>Execution Modes</Label>
          </Metadata>
          <BookletConfig>
            <Config key="force_response_complete">ON</Config>
          </BookletConfig>
          <States>
            <State id="route" label="Adaptive Route">
              <Option id="alternate" label="Alternate">
                <If><Value of="decision" from="UNIT.INTRO"/><Is equal="alternate"/></If>
              </Option>
              <Option id="basic" label="Basic" />
            </State>
          </States>
          <Units>
            <Testlet id="intro-testlet" label="Introduction Testlet">
              <Restrictions>
                <LockAfterLeaving confirm="false" scope="unit" />
              </Restrictions>
              <Unit id="UNIT.INTRO" label="Introduction" />
            </Testlet>
            <Testlet id="${protectedTestletKey}" label="Protected Testlet">
              <Restrictions>
                <CodeToEnter code="Mode-Code">Supervisor code</CodeToEnter>
                <TimeMax minutes="5" leave="forbidden" />
              </Restrictions>
              <Unit id="UNIT.PROTECTED" label="Protected Unit" />
            </Testlet>
            <Testlet id="basic-route" label="Basic Route">
              <Restrictions><Show if="route" is="basic" /></Restrictions>
              <Unit id="UNIT.BASIC" alias="basic-unit" label="Basic Unit" />
            </Testlet>
            <Testlet id="alternate-route" label="Alternate Route">
              <Restrictions><Show if="route" is="alternate" /></Restrictions>
              <Unit id="UNIT.ALTERNATE" alias="alternate-unit" label="Alternate Unit" />
            </Testlet>
            <Unit id="UNIT.FINISH" label="Finish" />
          </Units>
        </Booklet>
      `
    }
  });
  const importResult = await requestJson<{
    stagedContentRelease: { contentReleaseId: string };
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/import-jobs`, {
    method: "POST",
    body: { sourcePackageId: sourcePackage.body.sourcePackage.sourcePackageId }
  });
  await requestJson(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/content-releases/${importResult.body.stagedContentRelease.contentReleaseId}/activate`,
    { method: "POST", body: { activatedByActorId: "execution-mode-test" } }
  );

  const roster = await requestJson<{
    items: Array<{ loginKey: string; executionMode?: string }>;
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/participant-roster`, {
    method: "POST",
    body: {
      rosterText: [
        "<Testtakers>",
        '  <Group id="execution-mode-group">',
        `    <Login mode="run-demo" name="mode-demo"><Booklet>${bookletKey}</Booklet></Login>`,
        `    <Login mode="run-hot-return" name="mode-hot-return"><Booklet>${bookletKey}</Booklet></Login>`,
        `    <Login mode="run-hot-restart" name="mode-hot-restart"><Booklet>${bookletKey}</Booklet></Login>`,
        `    <Login mode="run-review" name="mode-review"><Booklet>${bookletKey}</Booklet></Login>`,
        `    <Login mode="run-trial" name="mode-trial"><Booklet>${bookletKey}</Booklet></Login>`,
        `    <Login mode="run-simulation" name="mode-simulation"><Booklet>${bookletKey}</Booklet></Login>`,
        "  </Group>",
        "</Testtakers>"
      ].join("\n")
    }
  });
  assert.equal(roster.status, 201);
  assert.deepEqual(
    roster.body.items.map(item => [item.loginKey, item.executionMode]),
    [
      ["mode-demo", "run-demo"],
      ["mode-hot-restart", "run-hot-restart"],
      ["mode-hot-return", "run-hot-return"],
      ["mode-review", "run-review"],
      ["mode-simulation", "run-simulation"],
      ["mode-trial", "run-trial"]
    ]
  );

  const start = async (loginKey: string) => {
    const signIn = await requestJson<{
      participantSession: {
        participantSessionId: string;
        executionMode?: string;
      };
    }>("/api/v1/participant/auth/sign-in", {
      method: "POST",
      body: { tenantKey, workspaceKey, loginKey }
    });
    assert.equal(signIn.status, 200);
    const participantSessionId =
      signIn.body.participantSession.participantSessionId;
    const resumed = await requestJson<{
      testRun: {
        testRunId: string;
        executionMode?: string;
        currentUnitKey: string | null;
        unlockedTestletKeys?: string[];
        testletTimers?: Record<string, unknown>;
        unitResponses: Record<string, string>;
      };
    }>(`/api/v1/participant/sessions/${participantSessionId}/resume`, {
      method: "POST"
    });
    assert.equal(resumed.status, 200);
    const state = await requestJson<{
      currentRunState: {
        availableActions: string[];
        executionMode: {
          mode: string;
          monitorable: boolean;
          saveResponses: boolean;
          forceTimeRestrictions: boolean;
          forceNaviRestrictions: boolean;
          showCode: boolean;
          showTimeLeft: boolean;
          showUnitMenu: boolean;
          receiveRemoteCommands: boolean;
        };
        booklet: {
          policy: {
            navigation: { unitMenuEnabled: boolean };
            timing: { showTimeLeft: boolean };
          };
        };
        adaptiveStates: Array<{
          stateKey: string;
          optionKey: string;
          automaticOptionKey: string;
          overrideOptionKey: string | null;
        }>;
        bookletUnits: Array<{ unitKey: string }>;
        navigation: {
          backwardDeniedReasons: string[];
          forwardDeniedReasons: string[];
          backwardAdvisoryReasons: string[];
          forwardAdvisoryReasons: string[];
          nextTestletGate: {
            testletKey: string;
            displayLabel: string;
            prompt: string;
            visibleCode: string | null;
          } | null;
        };
      };
    }>(`/api/v1/participant/sessions/${participantSessionId}/current-state`);
    assert.equal(state.status, 200);
    assert.equal(
      state.body.currentRunState.executionMode.mode,
      signIn.body.participantSession.executionMode
    );
    assert.equal(
      resumed.body.testRun.executionMode,
      signIn.body.participantSession.executionMode
    );
    return {
      participantSessionId,
      testRunId: resumed.body.testRun.testRunId,
      testRun: resumed.body.testRun,
      currentRunState: state.body.currentRunState
    };
  };

  const demo = await start("mode-demo");
  assert.deepEqual(demo.currentRunState.executionMode, {
    mode: "run-demo",
    label: "Nur Ansicht (Demo)",
    alwaysNewSession: true,
    monitorable: false,
    canReview: false,
    saveResponses: false,
    forceTimeRestrictions: false,
    forceNaviRestrictions: false,
    showCode: true,
    showTimeLeft: false,
    showUnitMenu: false,
    receiveRemoteCommands: false,
    canChangeStateOptions: true
  });
  assert.deepEqual(demo.testRun.unlockedTestletKeys, []);
  const secondDemoEntry = await start("mode-demo");
  assert.notEqual(secondDemoEntry.participantSessionId, demo.participantSessionId);
  assert.notEqual(secondDemoEntry.testRunId, demo.testRunId);
  assert.deepEqual(secondDemoEntry.testRun.unitResponses, {});
  assert.deepEqual(demo.testRun.testletTimers, {});
  assert.deepEqual(demo.currentRunState.navigation.forwardDeniedReasons, [
    "testlet_code_required"
  ]);
  assert.deepEqual(demo.currentRunState.navigation.forwardAdvisoryReasons, [
    "response_incomplete"
  ]);
  assert.deepEqual(demo.currentRunState.navigation.nextTestletGate, {
    testletKey: protectedTestletKey,
    displayLabel: "Protected Testlet",
    prompt: "Supervisor code",
    visibleCode: "Mode-Code"
  });
  assert.equal(
    demo.currentRunState.availableActions.includes("change_state_options"),
    true
  );
  const blockedDemoNavigation = await requestJson<{
    error: string;
    details?: { deniedReasons?: string[] };
  }>(`/api/v1/participant/test-runs/${demo.testRunId}/save-progress`, {
    method: "POST",
    body: { currentUnitKey: "UNIT.PROTECTED", status: "running" }
  });
  assert.equal(blockedDemoNavigation.status, 409);
  assert.equal(blockedDemoNavigation.body.error, "booklet_navigation_denied");
  assert.deepEqual(blockedDemoNavigation.body.details?.deniedReasons, [
    "testlet_code_required"
  ]);
  const unlockedDemo = await requestJson<{
    testRun: { unlockedTestletKeys: string[]; currentUnitKey: string | null };
  }>(
    `/api/v1/participant/test-runs/${demo.testRunId}/testlets/${protectedTestletKey}/unlock`,
    { method: "POST", body: { code: "mode-code" } }
  );
  assert.equal(unlockedDemo.status, 200);
  assert.deepEqual(unlockedDemo.body.testRun.unlockedTestletKeys, [
    protectedTestletKey
  ]);
  assert.equal(unlockedDemo.body.testRun.currentUnitKey, "UNIT.PROTECTED");
  const demoTimedNavigation = await requestJson<{
    testRun: {
      currentUnitKey: string | null;
      testletTimers?: Record<
        string,
        { status: string; durationSeconds: number; expiresAt: string | null }
      >;
    };
  }>(`/api/v1/participant/test-runs/${demo.testRunId}/save-progress`, {
    method: "POST",
    body: { currentUnitKey: "UNIT.PROTECTED", status: "running" }
  });
  assert.equal(demoTimedNavigation.status, 200);
  assert.equal(demoTimedNavigation.body.testRun.currentUnitKey, "UNIT.PROTECTED");
  assert.equal(
    demoTimedNavigation.body.testRun.testletTimers?.[protectedTestletKey]
      ?.status,
    "running"
  );
  assert.equal(
    demoTimedNavigation.body.testRun.testletTimers?.[protectedTestletKey]
      ?.durationSeconds,
    300
  );
  assert.ok(
    demoTimedNavigation.body.testRun.testletTimers?.[protectedTestletKey]
      ?.expiresAt
  );
  const demoTimedState = await requestJson<{
    currentRunState: {
      activeTestletTimer: { testletKey: string; status: string } | null;
      executionMode: { forceTimeRestrictions: boolean };
      navigation: { forwardAdvisoryReasons: string[] };
    };
  }>(`/api/v1/participant/sessions/${demo.participantSessionId}/current-state`);
  assert.deepEqual(demoTimedState.body.currentRunState.activeTestletTimer, {
    ...demoTimedState.body.currentRunState.activeTestletTimer,
    testletKey: protectedTestletKey,
    status: "running"
  });
  assert.equal(
    demoTimedState.body.currentRunState.executionMode.forceTimeRestrictions,
    false
  );
  assert.deepEqual(
    demoTimedState.body.currentRunState.navigation.forwardAdvisoryReasons,
    ["response_incomplete", "testlet_time_leave_forbidden"]
  );
  const demoLeftTimedBlock = await requestJson<{
    testRun: {
      currentUnitKey: string | null;
      testletTimers?: Record<
        string,
        {
          status: string;
          remainingSeconds: number;
          expiresAt: string | null;
        }
      >;
    };
  }>(`/api/v1/participant/test-runs/${demo.testRunId}/save-progress`, {
    method: "POST",
    body: { currentUnitKey: "UNIT.INTRO", status: "running" }
  });
  assert.equal(demoLeftTimedBlock.status, 200);
  assert.equal(demoLeftTimedBlock.body.testRun.currentUnitKey, "UNIT.INTRO");
  const interruptedDemoTimer =
    demoLeftTimedBlock.body.testRun.testletTimers?.[protectedTestletKey];
  assert.equal(interruptedDemoTimer?.status, "paused");
  assert.equal(interruptedDemoTimer?.expiresAt, null);
  assert.ok(
    Number.isInteger(interruptedDemoTimer?.remainingSeconds) &&
      (interruptedDemoTimer?.remainingSeconds ?? 0) > 0 &&
      (interruptedDemoTimer?.remainingSeconds ?? 0) <= 300
  );
  const resumedDemoTimer = await requestJson<{
    testRun: {
      currentUnitKey: string | null;
      testletTimers?: Record<
        string,
        {
          status: string;
          remainingSeconds: number;
          expiresAt: string | null;
        }
      >;
    };
  }>(`/api/v1/participant/test-runs/${demo.testRunId}/save-progress`, {
    method: "POST",
    body: { currentUnitKey: "UNIT.PROTECTED", status: "running" }
  });
  assert.equal(resumedDemoTimer.status, 200);
  assert.equal(resumedDemoTimer.body.testRun.currentUnitKey, "UNIT.PROTECTED");
  assert.equal(
    resumedDemoTimer.body.testRun.testletTimers?.[protectedTestletKey]?.status,
    "running"
  );
  assert.ok(
    resumedDemoTimer.body.testRun.testletTimers?.[protectedTestletKey]?.expiresAt
  );
  assert.equal(
    resumedDemoTimer.body.testRun.testletTimers?.[protectedTestletKey]
      ?.remainingSeconds,
    interruptedDemoTimer?.remainingSeconds
  );
  const demoStarterReturn = await requestJson<{
    testRun: {
      testRunId: string;
      status: string;
      currentUnitKey: string | null;
      unitResponses: Record<string, string>;
      unlockedTestletKeys?: string[];
      testletTimers?: Record<string, unknown>;
    };
    runtimeState: {
      runtimeStatus: string;
      availableAction: string;
      booklets: Array<{ status: string }>;
    };
  }>(`/api/v1/participant/test-runs/${demo.testRunId}/return-to-starter`, {
    method: "POST",
    body: {
      responseUnitKey: "UNIT.PROTECTED",
      unitResponse: "Ephemeral demo response",
      transientUnitResponses: {
        "UNIT.PROTECTED": "Ephemeral demo response"
      }
    }
  });
  assert.equal(demoStarterReturn.status, 200);
  assert.equal(demoStarterReturn.body.testRun.testRunId, demo.testRunId);
  assert.equal(demoStarterReturn.body.testRun.status, "running");
  assert.equal(demoStarterReturn.body.testRun.currentUnitKey, "UNIT.INTRO");
  assert.deepEqual(demoStarterReturn.body.testRun.unitResponses, {});
  assert.deepEqual(demoStarterReturn.body.testRun.unlockedTestletKeys, []);
  assert.deepEqual(demoStarterReturn.body.testRun.testletTimers, {});
  assert.equal(demoStarterReturn.body.runtimeState.runtimeStatus, "in_progress");
  assert.equal(demoStarterReturn.body.runtimeState.availableAction, "resume");
  assert.deepEqual(
    demoStarterReturn.body.runtimeState.booklets.map(booklet => booklet.status),
    ["in_progress"]
  );
  const demoUnlockAfterStarterReturn = await requestJson(
    `/api/v1/participant/test-runs/${demo.testRunId}/testlets/${protectedTestletKey}/unlock`,
    { method: "POST", body: { code: "mode-code" } }
  );
  assert.equal(demoUnlockAfterStarterReturn.status, 200);
  assert.equal(demo.currentRunState.adaptiveStates[0]?.stateKey, "route");
  assert.equal(demo.currentRunState.adaptiveStates[0]?.optionKey, "basic");
  assert.equal(
    demo.currentRunState.adaptiveStates[0]?.automaticOptionKey,
    "basic"
  );
  assert.equal(demo.currentRunState.adaptiveStates[0]?.overrideOptionKey, null);
  const invalidDemoRoute = await requestJson<{ error: string }>(
    `/api/v1/participant/test-runs/${demo.testRunId}/adaptive-states/route`,
    { method: "POST", body: { optionKey: "unknown" } }
  );
  assert.equal(invalidDemoRoute.status, 400);
  assert.equal(
    invalidDemoRoute.body.error,
    "participant_adaptive_state_option_invalid"
  );
  const selectedDemoRoute = await requestJson<{
    testRun: {
      bookletStates: Record<string, string>;
      bookletStateOverrides: Record<string, string>;
    };
  }>(
    `/api/v1/participant/test-runs/${demo.testRunId}/adaptive-states/route`,
    { method: "POST", body: { optionKey: "alternate" } }
  );
  assert.equal(selectedDemoRoute.status, 200);
  assert.deepEqual(selectedDemoRoute.body.testRun.bookletStates, {
    route: "alternate"
  });
  assert.deepEqual(selectedDemoRoute.body.testRun.bookletStateOverrides, {
    route: "alternate"
  });
  const savedDemoProgress = await requestJson<{
    testRun: {
      bookletStates: Record<string, string>;
      bookletStateOverrides: Record<string, string>;
    };
  }>(`/api/v1/participant/test-runs/${demo.testRunId}/save-progress`, {
    method: "POST",
    body: {
      currentUnitKey: "UNIT.INTRO",
      unitResponse: "automatic evaluation must not replace the override",
      status: "running"
    }
  });
  assert.deepEqual(savedDemoProgress.body.testRun.bookletStates, {
    route: "alternate"
  });
  assert.deepEqual(savedDemoProgress.body.testRun.bookletStateOverrides, {
    route: "alternate"
  });
  const selectedDemoState = await requestJson<{
    currentRunState: {
      adaptiveStates: Array<{
        optionKey: string;
        automaticOptionKey: string;
        overrideOptionKey: string | null;
      }>;
      bookletUnits: Array<{ unitKey: string }>;
    };
  }>(`/api/v1/participant/sessions/${demo.participantSessionId}/current-state`);
  assert.equal(
    selectedDemoState.body.currentRunState.adaptiveStates[0]?.optionKey,
    "alternate"
  );
  assert.equal(
    selectedDemoState.body.currentRunState.adaptiveStates[0]?.automaticOptionKey,
    "basic"
  );
  assert.equal(
    selectedDemoState.body.currentRunState.adaptiveStates[0]?.overrideOptionKey,
    "alternate"
  );
  assert.equal(
    selectedDemoState.body.currentRunState.bookletUnits.some(
      unit => unit.unitKey === "alternate-unit"
    ),
    true
  );
  assert.equal(
    selectedDemoState.body.currentRunState.bookletUnits.some(
      unit => unit.unitKey === "basic-unit"
    ),
    false
  );
  const navigatedDemo = await requestJson<{
    testRun: {
      currentUnitKey: string | null;
      bookletStateOverrides: Record<string, string>;
    };
  }>(`/api/v1/participant/test-runs/${demo.testRunId}/save-progress`, {
    method: "POST",
    body: { currentUnitKey: "alternate-unit", status: "running" }
  });
  assert.equal(navigatedDemo.status, 200);
  assert.equal(navigatedDemo.body.testRun.currentUnitKey, "alternate-unit");
  const reopenedDemo = await requestJson<{
    testRun: {
      testRunId: string;
      currentUnitKey: string | null;
      bookletStateOverrides: Record<string, string>;
      unitResponses: Record<string, string>;
      unlockedTestletKeys?: string[];
      testletTimers?: Record<string, unknown>;
    };
  }>(`/api/v1/participant/sessions/${demo.participantSessionId}/resume`, {
    method: "POST"
  });
  assert.equal(reopenedDemo.status, 200);
  assert.equal(reopenedDemo.body.testRun.testRunId, demo.testRunId);
  assert.equal(reopenedDemo.body.testRun.currentUnitKey, "UNIT.INTRO");
  assert.deepEqual(reopenedDemo.body.testRun.bookletStateOverrides, {
    route: "alternate"
  });
  assert.deepEqual(reopenedDemo.body.testRun.unitResponses, {});
  assert.deepEqual(reopenedDemo.body.testRun.unlockedTestletKeys, []);
  assert.deepEqual(reopenedDemo.body.testRun.testletTimers, {});
  const reopenedDemoState = await requestJson<{
    currentRunState: {
      navigation: {
        forwardDeniedReasons: string[];
        nextTestletGate: { visibleCode: string | null } | null;
      };
    };
  }>(`/api/v1/participant/sessions/${demo.participantSessionId}/current-state`);
  assert.deepEqual(
    reopenedDemoState.body.currentRunState.navigation.forwardDeniedReasons,
    ["testlet_code_required"]
  );
  assert.equal(
    reopenedDemoState.body.currentRunState.navigation.nextTestletGate?.visibleCode,
    "Mode-Code"
  );
  const reopenedDemoUnlock = await requestJson(
    `/api/v1/participant/test-runs/${demo.testRunId}/testlets/${protectedTestletKey}/unlock`,
    { method: "POST", body: { code: "mode-code" } }
  );
  assert.equal(reopenedDemoUnlock.status, 200);
  const demoAtFinish = await requestJson<{
    testRun: { currentUnitKey: string | null };
  }>(`/api/v1/participant/test-runs/${demo.testRunId}/save-progress`, {
    method: "POST",
    body: { currentUnitKey: "UNIT.FINISH", status: "running" }
  });
  assert.equal(demoAtFinish.status, 200);
  assert.equal(demoAtFinish.body.testRun.currentUnitKey, "UNIT.FINISH");
  const completedDemo = await requestJson<{
    testRun: {
      testRunId: string;
      status: string;
      currentUnitKey: string | null;
      unitResponses: Record<string, string>;
      completedAt: string | null;
    };
  }>(`/api/v1/participant/test-runs/${demo.testRunId}/complete`, {
    method: "POST"
  });
  assert.equal(completedDemo.status, 200);
  assert.equal(completedDemo.body.testRun.testRunId, demo.testRunId);
  assert.equal(completedDemo.body.testRun.status, "completed");
  assert.equal(completedDemo.body.testRun.currentUnitKey, null);
  assert.deepEqual(completedDemo.body.testRun.unitResponses, {});
  assert.ok(completedDemo.body.testRun.completedAt);
  const demoAfterCompletion = await requestJson<{
    currentRunState: {
      participantSession: { status: string };
      testRun: {
        testRunId: string;
        status: string;
        currentUnitKey: string | null;
        completedAt: string | null;
        unitResponses: Record<string, string>;
        unlockedTestletKeys?: string[];
        testletTimers?: Record<string, unknown>;
        lockedTestletKeys?: string[];
        lockedUnitKeys?: string[];
      };
      booklets: Array<{ status: string }>;
      availableActions: string[];
    };
  }>(`/api/v1/participant/sessions/${demo.participantSessionId}/current-state`);
  assert.equal(demoAfterCompletion.status, 200);
  assert.equal(demoAfterCompletion.body.currentRunState.participantSession.status, "launched");
  assert.equal(demoAfterCompletion.body.currentRunState.testRun.testRunId, demo.testRunId);
  assert.equal(demoAfterCompletion.body.currentRunState.testRun.status, "running");
  assert.equal(
    demoAfterCompletion.body.currentRunState.testRun.currentUnitKey,
    "UNIT.INTRO"
  );
  assert.equal(demoAfterCompletion.body.currentRunState.testRun.completedAt, null);
  assert.deepEqual(demoAfterCompletion.body.currentRunState.testRun.unitResponses, {});
  assert.deepEqual(
    demoAfterCompletion.body.currentRunState.testRun.unlockedTestletKeys,
    []
  );
  assert.deepEqual(demoAfterCompletion.body.currentRunState.testRun.testletTimers, {});
  assert.deepEqual(
    demoAfterCompletion.body.currentRunState.testRun.lockedTestletKeys,
    []
  );
  assert.deepEqual(demoAfterCompletion.body.currentRunState.testRun.lockedUnitKeys, []);
  assert.deepEqual(
    demoAfterCompletion.body.currentRunState.booklets.map(booklet => booklet.status),
    ["in_progress"]
  );
  assert.equal(
    demoAfterCompletion.body.currentRunState.availableActions.includes("save_progress"),
    true
  );
  const rerunDemo = await requestJson<{
    testRun: { testRunId: string; status: string; currentUnitKey: string | null };
  }>(`/api/v1/participant/sessions/${demo.participantSessionId}/resume`, {
    method: "POST"
  });
  assert.equal(rerunDemo.status, 200);
  assert.equal(rerunDemo.body.testRun.testRunId, demo.testRunId);
  assert.equal(rerunDemo.body.testRun.status, "running");
  assert.equal(rerunDemo.body.testRun.currentUnitKey, "UNIT.INTRO");

  const review = await start("mode-review");
  assert.equal(review.currentRunState.executionMode.saveResponses, false);
  assert.equal(review.currentRunState.executionMode.forceNaviRestrictions, false);
  assert.equal(review.currentRunState.executionMode.forceTimeRestrictions, false);
  assert.equal(review.currentRunState.executionMode.showCode, true);
  assert.equal(
    review.currentRunState.booklet.policy.navigation.unitMenuEnabled,
    true
  );
  assert.equal(review.currentRunState.booklet.policy.timing.showTimeLeft, true);
  assert.deepEqual(review.testRun.unlockedTestletKeys, []);
  assert.deepEqual(review.testRun.testletTimers, {});
  assert.deepEqual(review.currentRunState.navigation.forwardDeniedReasons, [
    "testlet_code_required"
  ]);
  assert.deepEqual(review.currentRunState.navigation.forwardAdvisoryReasons, [
    "response_incomplete"
  ]);
  assert.equal(
    review.currentRunState.navigation.nextTestletGate?.visibleCode,
    "Mode-Code"
  );
  const unlockedReview = await requestJson<{
    testRun: { unlockedTestletKeys: string[]; currentUnitKey: string | null };
  }>(
    `/api/v1/participant/test-runs/${review.testRunId}/testlets/${protectedTestletKey}/unlock`,
    { method: "POST", body: { code: "mode-code" } }
  );
  assert.equal(unlockedReview.status, 200);
  assert.deepEqual(unlockedReview.body.testRun.unlockedTestletKeys, [
    protectedTestletKey
  ]);
  assert.equal(review.currentRunState.availableActions.includes("review"), true);
  assert.equal(
    review.currentRunState.availableActions.includes("change_state_options"),
    true
  );
  const emptyParticipantReviewCsv = await requestText(
    `/api/v1/participant/sessions/${review.participantSessionId}/exports/reviews.csv`
  );
  assert.equal(emptyParticipantReviewCsv.status, 204);
  assert.equal(emptyParticipantReviewCsv.cacheControl, "private, no-store");
  assert.equal(emptyParticipantReviewCsv.body, "");
  const negotiatedReviewPath = `/api/v1/participant/sessions/${review.participantSessionId}/exports/reviews`;
  const emptyReviewJson = await requestJson<unknown[]>(negotiatedReviewPath, {
    headers: { accept: "application/xml, APPLICATION/JSON; charset=utf-8, text/csv" }
  });
  assert.equal(emptyReviewJson.status, 200);
  assert.deepEqual(emptyReviewJson.body, []);
  const emptyReviewDefault = await requestText(negotiatedReviewPath, {
    headers: { accept: "text/html, */*;q=0.8" }
  });
  assert.equal(emptyReviewDefault.status, 204);
  assert.equal(emptyReviewDefault.cacheControl, "private, no-store");
  const emptyReviewJsonDownload = await requestText(negotiatedReviewPath, {
    headers: { accept: "application/json" }
  });
  assert.equal(emptyReviewJsonDownload.status, 200);
  assert.equal(emptyReviewJsonDownload.body.trim(), "[]");
  assert.equal(emptyReviewJsonDownload.cacheControl, "private, no-store");
  const invalidParticipantReviewPriority = await requestJson<{ error: string }>(
    `/api/v1/participant/test-runs/${review.testRunId}/reviews`,
    {
      method: "POST",
      body: { priority: 4, categories: ["tech"], comment: "Invalid priority" }
    }
  );
  assert.equal(invalidParticipantReviewPriority.status, 400);
  assert.equal(
    invalidParticipantReviewPriority.body.error,
    "review_priority_invalid"
  );
  const createdParticipantReview = await requestJson<{
    review: {
      reviewId: string;
      testRunId: string;
      participantSessionId: string;
      unitKey: string | null;
      originalUnitId: string | null;
      page: number | null;
      pageLabel: string | null;
      userAgent: string | null;
      reviewerId: string;
      category: string;
      categories: string[];
      priority: number;
      comment: string;
    };
  }>(`/api/v1/participant/test-runs/${review.testRunId}/reviews`, {
    method: "POST",
    headers: { "user-agent": "participant-review-agent/1.0" },
    body: {
      unitKey: "basic-unit",
      page: 2,
      pageLabel: "Task 2b",
      reviewerId: "Mode Reviewer",
      categories: ["tech", "content"],
      priority: 1,
      comment: "Participant-authored review"
    }
  });
  assert.equal(createdParticipantReview.status, 201);
  assert.equal(createdParticipantReview.body.review.testRunId, review.testRunId);
  assert.equal(
    createdParticipantReview.body.review.participantSessionId,
    review.participantSessionId
  );
  assert.equal(createdParticipantReview.body.review.unitKey, "basic-unit");
  assert.equal(
    createdParticipantReview.body.review.originalUnitId,
    "UNIT.BASIC"
  );
  assert.equal(createdParticipantReview.body.review.page, 2);
  assert.equal(createdParticipantReview.body.review.pageLabel, "Task 2b");
  assert.equal(
    createdParticipantReview.body.review.userAgent,
    "participant-review-agent/1.0"
  );
  assert.equal(createdParticipantReview.body.review.category, "tech content");
  assert.deepEqual(createdParticipantReview.body.review.categories, [
    "tech",
    "content"
  ]);
  assert.equal(createdParticipantReview.body.review.priority, 1);
  const participantReviews = await requestJson<{
    items: Array<{
      reviewId: string;
      priority: number;
      categories: string[];
      page: number | null;
      pageLabel: string | null;
      originalUnitId: string | null;
      userAgent: string | null;
      comment: string;
    }>;
  }>(`/api/v1/participant/test-runs/${review.testRunId}/reviews`);
  assert.deepEqual(
    participantReviews.body.items.map(item => [
      item.reviewId,
      item.priority,
      item.categories,
      item.page,
      item.pageLabel,
      item.originalUnitId,
      item.userAgent,
      item.comment
    ]),
    [
      [
        createdParticipantReview.body.review.reviewId,
        1,
        ["tech", "content"],
        2,
        "Task 2b",
        "UNIT.BASIC",
        "participant-review-agent/1.0",
        "Participant-authored review"
      ]
    ]
  );
  const updatedParticipantReview = await requestJson<{
    review: {
      unitKey: string | null;
      page: number | null;
      pageLabel: string | null;
      originalUnitId: string | null;
      userAgent: string | null;
      category: string;
      categories: string[];
      priority: number;
      comment: string;
    };
  }>(
    `/api/v1/participant/test-runs/${review.testRunId}/reviews/${createdParticipantReview.body.review.reviewId}`,
    {
      method: "PATCH",
      body: {
        unitKey: null,
        categories: ["content", "design"],
        priority: 2,
        comment: "Updated participant-authored review"
      }
    }
  );
  assert.equal(updatedParticipantReview.status, 200);
  assert.equal(updatedParticipantReview.body.review.unitKey, null);
  assert.equal(updatedParticipantReview.body.review.page, null);
  assert.equal(updatedParticipantReview.body.review.pageLabel, null);
  assert.equal(
    updatedParticipantReview.body.review.originalUnitId,
    "UNIT.BASIC"
  );
  assert.equal(
    updatedParticipantReview.body.review.userAgent,
    "participant-review-agent/1.0"
  );
  assert.equal(updatedParticipantReview.body.review.category, "content design");
  assert.deepEqual(updatedParticipantReview.body.review.categories, [
    "content",
    "design"
  ]);
  assert.equal(updatedParticipantReview.body.review.priority, 2);
  assert.equal(
    updatedParticipantReview.body.review.comment,
    "Updated participant-authored review"
  );
  const deletedParticipantReview = await requestJson<{
    deletedReviewId: string;
  }>(
    `/api/v1/participant/test-runs/${review.testRunId}/reviews/${createdParticipantReview.body.review.reviewId}`,
    { method: "DELETE" }
  );
  assert.equal(deletedParticipantReview.status, 200);
  assert.equal(
    deletedParticipantReview.body.deletedReviewId,
    createdParticipantReview.body.review.reviewId
  );
  const deniedDemoReview = await requestJson<{ error: string }>(
    `/api/v1/participant/test-runs/${demo.testRunId}/reviews`,
    {
      method: "POST",
      body: { category: "general", comment: "Must be rejected" }
    }
  );
  assert.equal(deniedDemoReview.status, 403);
  assert.equal(deniedDemoReview.body.error, "participant_review_not_allowed");
  const deniedDemoReviewCsv = await requestJson<{ error: string }>(
    `/api/v1/participant/sessions/${demo.participantSessionId}/exports/reviews.csv`
  );
  assert.equal(deniedDemoReviewCsv.status, 403);
  assert.equal(deniedDemoReviewCsv.body.error, "participant_review_not_allowed");
  const reviewSave = await requestJson<{
    testRun: {
      currentUnitKey: string | null;
      unitResponses: Record<string, string>;
      testletTimers?: Record<string, unknown>;
    };
  }>(`/api/v1/participant/test-runs/${review.testRunId}/save-progress`, {
    method: "POST",
    body: {
      currentUnitKey: "UNIT.FINISH",
      unitResponse: "Review response must remain ephemeral",
      status: "running",
      logs: [
        {
          unitKey: "UNIT.INTRO",
          entries: [
            { key: "PLAYER_EVENT", timeStamp: 1_700_000_000_000, content: "review" }
          ]
        }
      ]
    }
  });
  assert.equal(reviewSave.status, 200);
  assert.equal(reviewSave.body.testRun.currentUnitKey, "UNIT.FINISH");
  assert.deepEqual(reviewSave.body.testRun.unitResponses, {});
  assert.equal(
    Object.keys(reviewSave.body.testRun.testletTimers ?? {}).includes(
      protectedTestletKey
    ),
    true
  );
  const retainedReview = await requestJson<{
    review: { reviewId: string };
  }>(`/api/v1/participant/test-runs/${review.testRunId}/reviews`, {
    method: "POST",
    body: { category: "general", comment: "Retained across review re-entry" }
  });
  assert.equal(retainedReview.status, 201);
  const reopenedReview = await requestJson<{
    testRun: {
      testRunId: string;
      currentUnitKey: string | null;
      unitResponses: Record<string, string>;
      unlockedTestletKeys?: string[];
      testletTimers?: Record<string, unknown>;
    };
    runtimeState: { runtimeStatus: string; availableAction: string };
  }>(`/api/v1/participant/test-runs/${review.testRunId}/return-to-starter`, {
    method: "POST",
    body: {
      responseUnitKey: "UNIT.FINISH",
      unitResponse: "Review response must remain ephemeral",
      transientUnitResponses: {
        "UNIT.FINISH": "Review response must remain ephemeral"
      }
    }
  });
  assert.equal(reopenedReview.status, 200);
  assert.equal(reopenedReview.body.testRun.testRunId, review.testRunId);
  assert.equal(reopenedReview.body.testRun.currentUnitKey, "UNIT.INTRO");
  assert.deepEqual(reopenedReview.body.testRun.unitResponses, {});
  assert.deepEqual(reopenedReview.body.testRun.unlockedTestletKeys, []);
  assert.deepEqual(reopenedReview.body.testRun.testletTimers, {});
  assert.equal(reopenedReview.body.runtimeState.runtimeStatus, "in_progress");
  assert.equal(reopenedReview.body.runtimeState.availableAction, "resume");
  const reviewsAfterReentry = await requestJson<{
    items: Array<{ reviewId: string; comment: string }>;
  }>(`/api/v1/participant/test-runs/${review.testRunId}/reviews`);
  assert.deepEqual(
    reviewsAfterReentry.body.items.map(item => [item.reviewId, item.comment]),
    [[retainedReview.body.review.reviewId, "Retained across review re-entry"]]
  );
  const reviewLogs = await requestJson<{ items: unknown[] }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/test-logs?testRunId=${review.testRunId}`
  );
  assert.deepEqual(reviewLogs.body.items, []);
  const reviewOpenRuns = await requestJson<{ items: unknown[] }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/monitor/open-runs?testRunId=${review.testRunId}`
  );
  assert.deepEqual(reviewOpenRuns.body.items, []);
  const rejectedReviewCommand = await issueMonitorCommandAndExecute<{ error: string }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/monitor/open-runs/${review.testRunId}/commands`,
    { method: "POST", body: { commandType: "pause", actorId: "mode-monitor" } }
  );
  assert.equal(rejectedReviewCommand.status, 409);
  assert.equal(
    rejectedReviewCommand.body.error,
    "monitor_run_commands_disabled"
  );

  const trial = await start("mode-trial");
  assert.equal(trial.currentRunState.executionMode.monitorable, true);
  assert.equal(trial.currentRunState.executionMode.saveResponses, true);
  assert.equal(trial.currentRunState.executionMode.forceNaviRestrictions, false);
  assert.equal(trial.currentRunState.executionMode.forceTimeRestrictions, false);
  assert.equal(trial.currentRunState.executionMode.receiveRemoteCommands, false);
  assert.equal(trial.currentRunState.availableActions.includes("review"), true);
  assert.equal(
    trial.currentRunState.availableActions.includes("change_state_options"),
    true
  );
  assert.equal(
    trial.currentRunState.booklet.policy.navigation.unitMenuEnabled,
    true
  );
  assert.equal(trial.currentRunState.booklet.policy.timing.showTimeLeft, true);
  assert.deepEqual(trial.currentRunState.navigation.forwardDeniedReasons, [
    "testlet_code_required"
  ]);
  assert.deepEqual(trial.currentRunState.navigation.forwardAdvisoryReasons, [
    "response_incomplete"
  ]);
  assert.equal(
    trial.currentRunState.navigation.nextTestletGate?.visibleCode,
    "Mode-Code"
  );
  const unlockedTrial = await requestJson<{
    testRun: { unlockedTestletKeys: string[]; currentUnitKey: string | null };
  }>(
    `/api/v1/participant/test-runs/${trial.testRunId}/testlets/${protectedTestletKey}/unlock`,
    { method: "POST", body: { code: "mode-code" } }
  );
  assert.equal(unlockedTrial.status, 200);
  assert.deepEqual(unlockedTrial.body.testRun.unlockedTestletKeys, [
    protectedTestletKey
  ]);
  const trialSave = await requestJson<{
    testRun: {
      currentUnitKey: string | null;
      unitResponses: Record<string, string>;
      testletTimers?: Record<
        string,
        { status: string; durationSeconds: number }
      >;
    };
  }>(`/api/v1/participant/test-runs/${trial.testRunId}/save-progress`, {
    method: "POST",
    body: {
      currentUnitKey: "UNIT.PROTECTED",
      unitResponse: "Trial response is durable",
      status: "running"
    }
  });
  assert.equal(trialSave.status, 200);
  assert.equal(
    trialSave.body.testRun.unitResponses["UNIT.PROTECTED"],
    "Trial response is durable"
  );
  assert.equal(
    trialSave.body.testRun.testletTimers?.[protectedTestletKey]?.status,
    "running"
  );
  assert.equal(
    trialSave.body.testRun.testletTimers?.[protectedTestletKey]
      ?.durationSeconds,
    300
  );
  const interruptedTrialTimer = await requestJson<{
    testRun: {
      currentUnitKey: string | null;
      testletTimers?: Record<
        string,
        { status: string; remainingSeconds: number; expiresAt: string | null }
      >;
    };
  }>(`/api/v1/participant/test-runs/${trial.testRunId}/save-progress`, {
    method: "POST",
    body: { currentUnitKey: "UNIT.FINISH", status: "running" }
  });
  const pausedTrialTimer =
    interruptedTrialTimer.body.testRun.testletTimers?.[protectedTestletKey];
  assert.equal(interruptedTrialTimer.body.testRun.currentUnitKey, "UNIT.FINISH");
  assert.equal(pausedTrialTimer?.status, "paused");
  assert.equal(pausedTrialTimer?.expiresAt, null);
  assert.ok((pausedTrialTimer?.remainingSeconds ?? 0) > 0);
  const resumedTrialTimer = await requestJson<{
    testRun: {
      currentUnitKey: string | null;
      testletTimers?: Record<
        string,
        { status: string; remainingSeconds: number; expiresAt: string | null }
      >;
    };
  }>(`/api/v1/participant/test-runs/${trial.testRunId}/save-progress`, {
    method: "POST",
    body: { currentUnitKey: "UNIT.PROTECTED", status: "running" }
  });
  assert.equal(resumedTrialTimer.body.testRun.currentUnitKey, "UNIT.PROTECTED");
  assert.equal(
    resumedTrialTimer.body.testRun.testletTimers?.[protectedTestletKey]?.status,
    "running"
  );
  assert.equal(
    resumedTrialTimer.body.testRun.testletTimers?.[protectedTestletKey]
      ?.remainingSeconds,
    pausedTrialTimer?.remainingSeconds
  );
  assert.ok(
    resumedTrialTimer.body.testRun.testletTimers?.[protectedTestletKey]
      ?.expiresAt
  );
  const trialReview = await requestJson<{
    review: { reviewId: string; testRunId: string; reviewerId: string };
  }>(`/api/v1/participant/test-runs/${trial.testRunId}/reviews`, {
    method: "POST",
    body: {
      category: "general",
      comment: "Trial participant review"
    }
  });
  assert.equal(trialReview.status, 201);
  assert.equal(trialReview.body.review.testRunId, trial.testRunId);
  assert.equal(trialReview.body.review.reviewerId, "mode-trial");
  const reviewParticipantCsv = await requestText(
    `/api/v1/participant/sessions/${review.participantSessionId}/exports/reviews.csv`
  );
  assert.equal(reviewParticipantCsv.status, 200);
  assert.equal(reviewParticipantCsv.cacheControl, "private, no-store");
  assert.match(reviewParticipantCsv.contentType ?? "", /^text\/csv/);
  assert.match(reviewParticipantCsv.body, /^"groupname";"loginname";"code";/);
  assert.match(reviewParticipantCsv.body, /category_general/);
  assert.match(reviewParticipantCsv.body, /"mode-review"/);
  assert.match(reviewParticipantCsv.body, /"Retained across review re-entry"/);
  assert.doesNotMatch(reviewParticipantCsv.body, /"mode-trial"/);
  assert.doesNotMatch(reviewParticipantCsv.body, /"Trial participant review"/);
  const negotiatedReviewJson = await requestJson<Array<Record<string, unknown>>>(negotiatedReviewPath, {
    headers: { accept: "application/json; charset=utf-8, text/csv" }
  });
  assert.equal(negotiatedReviewJson.status, 200);
  assert.ok(negotiatedReviewJson.body.length > 0);
  assert.equal(negotiatedReviewJson.body.every(row => row.loginname === "mode-review"), true);
  assert.equal(negotiatedReviewJson.body.some(row => row.entry === "Retained across review re-entry"), true);
  assert.equal(negotiatedReviewJson.body.some(row => row.entry === "Trial participant review"), false);
  assert.equal(negotiatedReviewJson.body.every(row => typeof row.category_general === "boolean"), true);
  for (const accept of ["TEXT/CSV;charset=utf-8, application/json", "application/xml, text/csv", "*/*"]) {
    const negotiatedCsv = await requestText(negotiatedReviewPath, { headers: { accept } });
    assert.equal(negotiatedCsv.status, 200);
    assert.equal(negotiatedCsv.cacheControl, "private, no-store");
    assert.equal(negotiatedCsv.body, reviewParticipantCsv.body);
    assert.match(negotiatedCsv.contentType ?? "", /^text\/csv/);
  }
  const fixedCsv = await requestText(`/api/v1/participant/sessions/${review.participantSessionId}/exports/reviews.csv`, {
    headers: { accept: "application/json" }
  });
  assert.equal(fixedCsv.body, reviewParticipantCsv.body, "Explicit .csv downloads retain their existing contract.");
  const deniedDemoJson = await requestJson<{ error: string }>(
    `/api/v1/participant/sessions/${demo.participantSessionId}/exports/reviews`, {
      headers: { accept: "application/json" }
    }
  );
  assert.equal(deniedDemoJson.status, 403);
  assert.equal(deniedDemoJson.body.error, "participant_review_not_allowed");
  const trialParticipantCsv = await requestText(
    `/api/v1/participant/sessions/${trial.participantSessionId}/exports/reviews.csv`
  );
  assert.equal(trialParticipantCsv.status, 200);
  assert.match(trialParticipantCsv.body, /"mode-trial"/);
  assert.match(trialParticipantCsv.body, /"Trial participant review"/);
  assert.doesNotMatch(trialParticipantCsv.body, /"mode-review"/);
  assert.doesNotMatch(
    trialParticipantCsv.body,
    /"Retained across review re-entry"/
  );
  const trialOpenRuns = await requestJson<{
    items: Array<{ testRunId: string; executionMode: string }>;
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/monitor/open-runs?testRunId=${trial.testRunId}`
  );
  assert.deepEqual(
    trialOpenRuns.body.items.map(item => [item.testRunId, item.executionMode]),
    [[trial.testRunId, "run-trial"]]
  );
  const rejectedTrialCommand = await issueMonitorCommandAndExecute<{ error: string }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/monitor/open-runs/${trial.testRunId}/commands`,
    { method: "POST", body: { commandType: "pause", actorId: "mode-monitor" } }
  );
  assert.equal(rejectedTrialCommand.status, 409);
  assert.equal(rejectedTrialCommand.body.error, "monitor_run_commands_disabled");

  const simulation = await start("mode-simulation");
  assert.equal(simulation.currentRunState.executionMode.saveResponses, false);
  assert.equal(simulation.currentRunState.executionMode.forceNaviRestrictions, true);
  assert.equal(simulation.currentRunState.executionMode.forceTimeRestrictions, true);
  assert.equal(simulation.currentRunState.executionMode.showCode, false);
  assert.deepEqual(simulation.testRun.unlockedTestletKeys, []);
  assert.equal(
    simulation.currentRunState.navigation.nextTestletGate?.visibleCode,
    null
  );
  const blockedSimulationNavigation = await requestJson<{
    error: string;
    details?: { deniedReasons?: string[] };
  }>(`/api/v1/participant/test-runs/${simulation.testRunId}/save-progress`, {
    method: "POST",
    body: { currentUnitKey: "UNIT.FINISH", status: "running" }
  });
  assert.equal(blockedSimulationNavigation.status, 409);
  assert.equal(
    blockedSimulationNavigation.body.error,
    "booklet_navigation_denied"
  );
  assert.deepEqual(blockedSimulationNavigation.body.details?.deniedReasons, [
    "response_incomplete",
    "testlet_code_required"
  ]);
  const unlockedSimulation = await requestJson<{
    testRun: { unlockedTestletKeys: string[]; currentUnitKey: string | null };
  }>(
    `/api/v1/participant/test-runs/${simulation.testRunId}/testlets/${protectedTestletKey}/unlock`,
    { method: "POST", body: { code: "mode-code" } }
  );
  assert.equal(unlockedSimulation.status, 200);
  assert.deepEqual(unlockedSimulation.body.testRun.unlockedTestletKeys, [
    protectedTestletKey
  ]);
  assert.equal(unlockedSimulation.body.testRun.currentUnitKey, "UNIT.INTRO");
  const transientSimulationResponse = JSON.stringify({
    kind: "verona_unit_state",
    version: 1,
    unitState: {
      unitStateDataType: "iqb-standard@1.0",
      dataParts: {
        responses: JSON.stringify([
          {
            id: "decision",
            status: "VALUE_CHANGED",
            value: "alternate"
          }
        ])
      },
      presentationProgress: "complete",
      responseProgress: "complete"
    }
  });
  const transientSimulationNavigation = await requestJson<{
    testRun: {
      currentUnitKey: string | null;
      unitResponses: Record<string, string>;
      bookletStates?: Record<string, string>;
      testletTimers?: Record<string, unknown>;
      lockedUnitKeys?: string[];
    };
  }>(`/api/v1/participant/test-runs/${simulation.testRunId}/save-progress`, {
    method: "POST",
    body: {
      currentUnitKey: "UNIT.PROTECTED",
      responseUnitKey: "UNIT.INTRO",
      unitResponse: transientSimulationResponse,
      transientUnitResponses: {
        "UNIT.INTRO": transientSimulationResponse
      },
      status: "running"
    }
  });
  assert.equal(transientSimulationNavigation.status, 200);
  assert.equal(
    transientSimulationNavigation.body.testRun.currentUnitKey,
    "UNIT.PROTECTED"
  );
  assert.deepEqual(transientSimulationNavigation.body.testRun.unitResponses, {});
  assert.deepEqual(transientSimulationNavigation.body.testRun.bookletStates, {
    route: "alternate"
  });
  assert.equal(
    transientSimulationNavigation.body.testRun.testletTimers?.[
      protectedTestletKey
    ] != null,
    true
  );
  assert.deepEqual(
    transientSimulationNavigation.body.testRun.lockedUnitKeys,
    ["UNIT.INTRO"]
  );
  const simulationLogs = await requestJson<{ items: unknown[] }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/test-logs?testRunId=${simulation.testRunId}`
  );
  assert.deepEqual(simulationLogs.body.items, []);
  const reopenedSimulation = await requestJson<{
    testRun: {
      testRunId: string;
      currentUnitKey: string | null;
      bookletStates?: Record<string, string>;
      unlockedTestletKeys?: string[];
      testletTimers?: Record<string, unknown>;
      lockedTestletKeys?: string[];
      lockedUnitKeys?: string[];
    };
  }>(`/api/v1/participant/sessions/${simulation.participantSessionId}/resume`, {
    method: "POST"
  });
  assert.equal(reopenedSimulation.status, 200);
  assert.equal(reopenedSimulation.body.testRun.testRunId, simulation.testRunId);
  assert.equal(reopenedSimulation.body.testRun.currentUnitKey, "UNIT.INTRO");
  assert.deepEqual(reopenedSimulation.body.testRun.bookletStates, {
    route: "basic"
  });
  assert.deepEqual(reopenedSimulation.body.testRun.unlockedTestletKeys, []);
  assert.deepEqual(reopenedSimulation.body.testRun.testletTimers, {});
  assert.deepEqual(reopenedSimulation.body.testRun.lockedTestletKeys, []);
  assert.deepEqual(reopenedSimulation.body.testRun.lockedUnitKeys, []);

  const hotReturnFirst = await requestJson<{
    participantSession: { participantSessionId: string; executionMode?: string };
  }>("/api/v1/participant/auth/sign-in", {
    method: "POST",
    body: { tenantKey, workspaceKey, loginKey: "mode-hot-return" }
  });
  const hotReturnSecond = await requestJson<typeof hotReturnFirst.body>(
    "/api/v1/participant/auth/sign-in",
    {
      method: "POST",
      body: { tenantKey, workspaceKey, loginKey: "mode-hot-return" }
    }
  );
  assert.equal(hotReturnFirst.body.participantSession.executionMode, "run-hot-return");
  assert.equal(
    hotReturnSecond.body.participantSession.participantSessionId,
    hotReturnFirst.body.participantSession.participantSessionId
  );

  const hotRestartFirst = await requestJson<{
    participantSession: { participantSessionId: string; executionMode?: string };
  }>("/api/v1/participant/auth/sign-in", {
    method: "POST",
    body: { tenantKey, workspaceKey, loginKey: "mode-hot-restart" }
  });
  const hotRestartSecond = await requestJson<typeof hotRestartFirst.body>(
    "/api/v1/participant/auth/sign-in",
    {
      method: "POST",
      body: { tenantKey, workspaceKey, loginKey: "mode-hot-restart" }
    }
  );
  assert.equal(
    hotRestartFirst.body.participantSession.executionMode,
    "run-hot-restart"
  );
  assert.notEqual(
    hotRestartSecond.body.participantSession.participantSessionId,
    hotRestartFirst.body.participantSession.participantSessionId
  );

  const studyMonitorMatrix = await requestJson<{
    studyMonitorParticipantMatrix: { rows: Array<{ loginKey: string }> };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/study-monitor/participants`
  );
  assert.equal(studyMonitorMatrix.status, 200);
  assert.deepEqual(
    [
      ...new Set(
        studyMonitorMatrix.body.studyMonitorParticipantMatrix.rows.map(
          row => row.loginKey
        )
      )
    ].sort(),
    ["mode-hot-restart", "mode-hot-return", "mode-trial"]
  );

  const hiddenReviewParticipant = await requestJson<{ error: string }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/study-monitor/participants/mode-review`
  );
  assert.equal(hiddenReviewParticipant.status, 404);
  assert.equal(
    hiddenReviewParticipant.body.error,
    "study_monitor_participant_not_found"
  );

  const studyMonitorGroup = await requestJson<{
    studyMonitorGroup: {
      rosterEntries: Array<{ loginKey: string }>;
    };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/study-monitor/groups/execution-mode-group`
  );
  assert.deepEqual(
    studyMonitorGroup.body.studyMonitorGroup.rosterEntries.map(
      rosterEntry => rosterEntry.loginKey
    ),
    ["mode-hot-restart", "mode-hot-return", "mode-trial"]
  );

  const studyMonitorBooklet = await requestJson<{
    studyMonitorBooklet: {
      rosterEntries: Array<{ loginKey: string }>;
    };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/study-monitor/booklets/${bookletKey}`
  );
  assert.deepEqual(
    studyMonitorBooklet.body.studyMonitorBooklet.rosterEntries.map(
      rosterEntry => rosterEntry.loginKey
    ),
    ["mode-hot-restart", "mode-hot-return", "mode-trial"]
  );

  const studyMonitorUnit = await requestJson<{
    studyMonitorUnit: {
      rosterEntries: Array<{ loginKey: string }>;
    };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/study-monitor/units/UNIT.INTRO`
  );
  assert.deepEqual(
    studyMonitorUnit.body.studyMonitorUnit.rosterEntries.map(
      rosterEntry => rosterEntry.loginKey
    ),
    ["mode-hot-restart", "mode-hot-return"]
  );

  const hiddenReviewRun = await requestJson<{ error: string }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/study-monitor/runs/${review.testRunId}`
  );
  assert.equal(hiddenReviewRun.status, 404);
  assert.equal(hiddenReviewRun.body.error, "study_monitor_run_not_found");
  const visibleTrialRun = await requestJson<{
    studyMonitorRun: {
      reviewCount: number;
      testRun: { testRunId: string; executionMode?: string };
    };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/study-monitor/runs/${trial.testRunId}`
  );
  assert.equal(visibleTrialRun.status, 200);
  assert.equal(
    visibleTrialRun.body.studyMonitorRun.testRun.executionMode,
    "run-trial"
  );
  assert.equal(visibleTrialRun.body.studyMonitorRun.reviewCount, 1);

  const hotReturnRun = await requestJson<{
    testRun: { testRunId: string; currentUnitKey: string | null };
  }>(
    `/api/v1/participant/sessions/${hotReturnFirst.body.participantSession.participantSessionId}/resume`,
    { method: "POST" }
  );
  const hotReturnStarter = await requestJson<{
    testRun: {
      testRunId: string;
      status: string;
      currentUnitKey: string | null;
      completedAt: string | null;
      lockedUnitKeys?: string[];
    };
    runtimeState: {
      runtimeStatus: string;
      availableAction: string;
      booklets: Array<{ status: string }>;
    };
  }>(
    `/api/v1/participant/test-runs/${hotReturnRun.body.testRun.testRunId}/return-to-starter`,
    { method: "POST", body: {} }
  );
  assert.equal(hotReturnStarter.status, 200);
  assert.equal(
    hotReturnStarter.body.testRun.testRunId,
    hotReturnRun.body.testRun.testRunId
  );
  assert.equal(hotReturnStarter.body.testRun.status, "paused");
  assert.equal(
    hotReturnStarter.body.testRun.currentUnitKey,
    hotReturnRun.body.testRun.currentUnitKey
  );
  assert.equal(hotReturnStarter.body.testRun.completedAt, null);
  assert.ok(hotReturnStarter.body.testRun.lockedUnitKeys?.includes("UNIT.INTRO"));
  assert.equal(hotReturnStarter.body.runtimeState.runtimeStatus, "in_progress");
  assert.equal(hotReturnStarter.body.runtimeState.availableAction, "resume");
  assert.deepEqual(
    hotReturnStarter.body.runtimeState.booklets.map(booklet => booklet.status),
    ["in_progress"]
  );
  const resumedHotReturn = await requestJson<{
    testRun: { testRunId: string; status: string; currentUnitKey: string | null };
  }>(
    `/api/v1/participant/test-runs/${hotReturnRun.body.testRun.testRunId}/resume`,
    { method: "POST", body: {} }
  );
  assert.equal(resumedHotReturn.status, 200);
  assert.equal(
    resumedHotReturn.body.testRun.testRunId,
    hotReturnRun.body.testRun.testRunId
  );
  assert.equal(resumedHotReturn.body.testRun.status, "running");
  assert.equal(
    resumedHotReturn.body.testRun.currentUnitKey,
    "UNIT.PROTECTED"
  );
  const unlockedHotReturn = await requestJson<{
    testRun: { currentUnitKey: string | null };
  }>(
    `/api/v1/participant/test-runs/${hotReturnRun.body.testRun.testRunId}/testlets/${protectedTestletKey}/unlock`,
    { method: "POST", body: { code: "mode-code" } }
  );
  assert.equal(unlockedHotReturn.status, 200);
  // Returning to Starter left the introductory leave-once Unit locked.
  // Original's UnitActivateGuard resumes at the next accessible code-entry Unit;
  // unlocking that block must retain the resumed position.
  assert.equal(hotReturnRun.body.testRun.currentUnitKey, "UNIT.INTRO");
  assert.equal(unlockedHotReturn.body.testRun.currentUnitKey, resumedHotReturn.body.testRun.currentUnitKey);
  const hotReturnAtProtected = await requestJson<{
    testRun: { currentUnitKey: string | null };
  }>(
    `/api/v1/participant/test-runs/${hotReturnRun.body.testRun.testRunId}/save-progress`,
    {
      method: "POST",
      body: {
        currentUnitKey: "UNIT.PROTECTED",
        responseUnitKey: "UNIT.INTRO",
        unitResponse: JSON.stringify({
          kind: "verona_unit_state",
          version: 1,
          unitState: {
            presentationProgress: "complete",
            responseProgress: "complete"
          }
        }),
        status: "running"
      }
    }
  );
  assert.equal(hotReturnAtProtected.status, 200);
  assert.equal(hotReturnAtProtected.body.testRun.currentUnitKey, "UNIT.PROTECTED");
  const blockedHotReturnStarter = await requestJson<{
    error: string;
    details?: { deniedReasons?: string[] };
  }>(
    `/api/v1/participant/test-runs/${hotReturnRun.body.testRun.testRunId}/return-to-starter`,
    { method: "POST", body: {} }
  );
  assert.equal(blockedHotReturnStarter.status, 409);
  assert.equal(
    blockedHotReturnStarter.body.error,
    "booklet_starter_return_denied"
  );
  assert.deepEqual(blockedHotReturnStarter.body.details?.deniedReasons, [
    "testlet_time_leave_forbidden"
  ]);
  const hotReturnState = await requestJson<{
    currentRunState: {
      availableActions: string[];
      currentUnit: { unitKey: string | null };
    };
  }>(
    `/api/v1/participant/sessions/${hotReturnFirst.body.participantSession.participantSessionId}/current-state`
  );
  assert.equal(
    hotReturnState.body.currentRunState.availableActions.includes(
      "change_state_options"
    ),
    false
  );
  assert.equal(
    hotReturnState.body.currentRunState.currentUnit.unitKey,
    "UNIT.PROTECTED"
  );
  const deniedHotStateChange = await requestJson<{ error: string }>(
    `/api/v1/participant/test-runs/${hotReturnRun.body.testRun.testRunId}/adaptive-states/route`,
    { method: "POST", body: { optionKey: "alternate" } }
  );
  assert.equal(deniedHotStateChange.status, 403);
  assert.equal(
    deniedHotStateChange.body.error,
    "participant_state_option_change_not_allowed"
  );
}
