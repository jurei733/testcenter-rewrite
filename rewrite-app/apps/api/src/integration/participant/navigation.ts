import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { originalTestcenterCorpusRoot } from "../fixtures/corpus.js";
import type { IntegrationHttp } from "../http.js";

export async function checkBookletConfiguration(
  { requestJson }: Pick<IntegrationHttp, "requestJson">
): Promise<void> {
  const tenantKey = "integration-tenant-booklet-policy";
  const workspaceKey = "integration-workspace-booklet-policy";
  const bookletKey = "BOOKLET.POLICY";
  const firstUnitKey = "UNIT.POLICY.1";
  const secondUnitKey = "UNIT.POLICY.2";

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
      fileName: "booklet-policy.xml",
      mediaType: "application/xml",
      sourceDocument: `
        <Booklet>
          <Metadata><Id>${bookletKey}</Id><Label>Policy Booklet</Label></Metadata>
          <BookletConfig>
            <Config key="force_presentation_complete">ALWAYS</Config>
            <Config key="force_response_complete">ON</Config>
            <Config key="browserBehaviour">preventNav</Config>
            <Config key="unit_menu">FULL</Config>
            <Config key="unit_navibuttons">FORWARD_ONLY</Config>
            <Config key="navbar_unit_label">LABEL</Config>
            <Config key="allow_player_to_terminate_test">LAST_UNIT</Config>
            <Config key="pagingMode">concat-scroll</Config>
            <Config key="logPolicy">debug</Config>
            <Config key="restore_current_page_on_return">ON</Config>
          </BookletConfig>
          <Units>
            <Unit id="${firstUnitKey}" label="Policy Unit One" />
            <Unit id="${secondUnitKey}" label="Policy Unit Two" />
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
  assert.equal(importResult.status, 201);
  const contentReleaseId = importResult.body.stagedContentRelease?.contentReleaseId;
  assert.ok(contentReleaseId);
  const activated = await requestJson(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/content-releases/${contentReleaseId}/activate`,
    { method: "POST", body: {} }
  );
  assert.equal(activated.status, 200);

  const signIn = await requestJson<{
    participantSession: { participantSessionId: string };
  }>("/api/v1/participant/auth/sign-in", {
    method: "POST",
    body: { tenantKey, workspaceKey, loginKey: "policy-participant" }
  });
  assert.equal(signIn.status, 200);
  const participantSessionId = signIn.body.participantSession.participantSessionId;
  const resumed = await requestJson<{
    testRun: { testRunId: string; currentUnitKey: string | null };
  }>(`/api/v1/participant/sessions/${participantSessionId}/resume`, {
    method: "POST",
    body: { bookletKey }
  });
  assert.equal(resumed.status, 200);
  assert.equal(resumed.body.testRun.currentUnitKey, firstUnitKey);
  const testRunId = resumed.body.testRun.testRunId;

  const unitResponse = (
    presentationProgress: "none" | "some" | "complete",
    responseProgress: "none" | "some" | "complete",
    currentPage: string,
    sharedParameters?: Array<{ key: string; value: string }>
  ): string =>
    JSON.stringify({
      kind: "verona_unit_state",
      version: 1,
      unitState: { presentationProgress, responseProgress },
      playerState: {
        currentPage,
        ...(sharedParameters ? { sharedParameters } : {})
      }
    });
  const save = (currentUnitKey: string, response?: string) =>
    requestJson<{
      testRun?: { currentUnitKey: string | null };
      error?: string;
      details?: { deniedReasons?: string[]; direction?: string };
    }>(`/api/v1/participant/test-runs/${testRunId}/save-progress`, {
      method: "POST",
      body: {
        currentUnitKey,
        status: "running",
        ...(response !== undefined ? { unitResponse: response } : {})
      }
    });
  const currentState = () =>
    requestJson<{
      currentRunState: {
        testRun: {
          sharedParameters: Array<{ key: string; value: string }>;
        };
        booklet: {
          policy: {
            navigation: {
              requirePresentationComplete: string;
              requireResponseComplete: string;
              unitMenuEnabled: boolean;
              unitControls: string;
              unitLabel: string;
              unitListEnabled: boolean;
              playerEnd: string;
            };
            player: {
              pagingMode: string;
              logPolicy: string;
              restoreCurrentPageOnReturn: boolean;
              pageNavigation: {
                labelMode: string;
                controlsHidden: boolean;
              };
            };
          };
        };
        navigation: {
          canGoPrevious: boolean;
          canGoNext: boolean;
          canComplete: boolean;
          canPlayerEnd: boolean;
          backwardDeniedReasons: string[];
          forwardDeniedReasons: string[];
        };
        availableActions: string[];
      };
    }>(`/api/v1/participant/sessions/${participantSessionId}/current-state`);

  assert.equal(
    (
      await save(
        firstUnitKey,
        unitResponse("some", "none", "page-2", [
          { key: "avatar", value: "blue" },
          { key: "language", value: "de" }
        ])
      )
    ).status,
    200
  );
  const blockedState = await currentState();
  assert.deepEqual(blockedState.body.currentRunState.booklet.policy.navigation, {
    requirePresentationComplete: "always",
    requireResponseComplete: "forward",
    browserNavigation: "prevent",
    unitMenuEnabled: true,
    unitControls: "forward_only",
    unitLabel: "label",
    unitListEnabled: false,
    backwardButton: "hidden",
    forwardButton: "hidden",
    playerEnd: "last_unit"
  });
  assert.deepEqual(blockedState.body.currentRunState.booklet.policy.player, {
    loadingMode: "lazy",
    logPolicy: "debug",
    pagingMode: "concat-scroll",
    restoreCurrentPageOnReturn: true,
    pageNavigation: { labelMode: "index", controlsHidden: false }
  });
  assert.deepEqual(blockedState.body.currentRunState.navigation.forwardDeniedReasons, [
    "presentation_incomplete",
    "response_incomplete"
  ]);
  assert.equal(blockedState.body.currentRunState.navigation.canGoNext, false);
  assert.equal(blockedState.body.currentRunState.navigation.canComplete, false);
  assert.equal(blockedState.body.currentRunState.availableActions.includes("complete"), false);
  assert.deepEqual(blockedState.body.currentRunState.testRun.sharedParameters, [
    { key: "avatar", value: "blue" },
    { key: "language", value: "de" }
  ]);

  const blockedForward = await save(secondUnitKey);
  assert.equal(blockedForward.status, 409);
  assert.equal(blockedForward.body.error, "booklet_navigation_denied");
  assert.equal(blockedForward.body.details?.direction, "forward");
  assert.deepEqual(blockedForward.body.details?.deniedReasons, [
    "presentation_incomplete",
    "response_incomplete"
  ]);
  const blockedCompletion = await requestJson<{ error: string }>(
    `/api/v1/participant/test-runs/${testRunId}/complete`,
    { method: "POST", body: {} }
  );
  assert.equal(blockedCompletion.status, 409);
  assert.equal(blockedCompletion.body.error, "booklet_completion_denied");

  assert.equal(
    (
      await save(
        firstUnitKey,
        unitResponse("complete", "complete", "page-3", [
          { key: "avatar", value: "green" },
          { key: "difficulty", value: "high" }
        ])
      )
    ).status,
    200
  );
  const readyFirstState = await currentState();
  assert.equal(readyFirstState.body.currentRunState.navigation.canGoNext, true);
  assert.equal(readyFirstState.body.currentRunState.navigation.canComplete, true);
  assert.equal(readyFirstState.body.currentRunState.navigation.canPlayerEnd, false);
  assert.deepEqual(readyFirstState.body.currentRunState.testRun.sharedParameters, [
    { key: "avatar", value: "green" },
    { key: "language", value: "de" },
    { key: "difficulty", value: "high" }
  ]);
  assert.equal((await save(secondUnitKey)).status, 200);
  const lateFirstResponse = unitResponse("complete", "complete", "page-4");
  const lateFirstSave = await requestJson<{
    testRun: {
      currentUnitKey: string | null;
      unitResponses: Record<string, string>;
    };
  }>(`/api/v1/participant/test-runs/${testRunId}/save-progress`, {
    method: "POST",
    body: {
      responseUnitKey: firstUnitKey,
      status: "running",
      unitResponse: lateFirstResponse
    }
  });
  assert.equal(lateFirstSave.status, 200);
  assert.equal(lateFirstSave.body.testRun.currentUnitKey, secondUnitKey);
  // Original State::applyPatch retains fields absent from a later patch.
  // Updating the current page must preserve the previously reported parameters.
  assert.equal(
    lateFirstSave.body.testRun.unitResponses[firstUnitKey],
    unitResponse("complete", "complete", "page-4", [
      { key: "avatar", value: "green" },
      { key: "difficulty", value: "high" }
    ])
  );
  assert.equal(
    (await save(secondUnitKey, unitResponse("some", "none", "page-1"))).status,
    200
  );
  const blockedBackward = await save(firstUnitKey);
  assert.equal(blockedBackward.status, 409);
  assert.deepEqual(blockedBackward.body.details?.deniedReasons, [
    "presentation_incomplete"
  ]);
  assert.equal(blockedBackward.body.details?.direction, "backward");

  assert.equal(
    (await save(secondUnitKey, unitResponse("complete", "complete", "page-2"))).status,
    200
  );
  const readyLastState = await currentState();
  assert.equal(readyLastState.body.currentRunState.navigation.canPlayerEnd, true);
  const completed = await requestJson<{ testRun: { status: string } }>(
    `/api/v1/participant/test-runs/${testRunId}/complete`,
    { method: "POST", body: {} }
  );
  assert.equal(completed.status, 200);
  assert.equal(completed.body.testRun.status, "completed");
}

export async function checkStarterLock(
  { requestJson, issueMonitorCommandAndExecute }: Pick<IntegrationHttp, "requestJson" | "issueMonitorCommandAndExecute">
): Promise<void> {
  const tenantKey = "integration-tenant-termination-lock";
  const workspaceKey = "integration-workspace-termination-lock";
  const bookletKey = "BOOKLET.TERMINATION.LOCK";
  const unitKey = "UNIT.TERMINATION.LOCK";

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
      fileName: "termination-lock.xml",
      mediaType: "application/xml",
      sourceDocument: `
        <Booklet>
          <Metadata><Id>${bookletKey}</Id><Label>Termination Lock</Label></Metadata>
          <BookletConfig>
            <Config key="lock_test_on_termination">ON</Config>
          </BookletConfig>
          <Units><Unit id="${unitKey}" label="Termination Unit" /></Units>
        </Booklet>
      `
    }
  });
  const imported = await requestJson<{
    stagedContentRelease: { contentReleaseId: string } | null;
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/import-jobs`, {
    method: "POST",
    body: { sourcePackageId: sourcePackage.body.sourcePackage.sourcePackageId }
  });
  const contentReleaseId = imported.body.stagedContentRelease?.contentReleaseId;
  assert.ok(contentReleaseId);
  assert.equal(
    (
      await requestJson(
        `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/content-releases/${contentReleaseId}/activate`,
        { method: "POST", body: {} }
      )
    ).status,
    200
  );

  const signIn = await requestJson<{
    participantSession: { participantSessionId: string };
  }>("/api/v1/participant/auth/sign-in", {
    method: "POST",
    body: { tenantKey, workspaceKey, loginKey: "termination-lock-participant" }
  });
  const participantSessionId = signIn.body.participantSession.participantSessionId;
  const resumed = await requestJson<{
    testRun: { testRunId: string; currentUnitKey: string | null };
  }>(`/api/v1/participant/sessions/${participantSessionId}/resume`, {
    method: "POST",
    body: { bookletKey }
  });
  const testRunId = resumed.body.testRun.testRunId;

  const terminated = await requestJson<{
    testRun: {
      status: string;
      locked?: boolean;
      currentUnitKey: string | null;
      completedAt: string | null;
    };
    runtimeState: { runtimeStatus: string; availableAction: string };
  }>(`/api/v1/participant/test-runs/${testRunId}/return-to-starter`, {
    method: "POST",
    body: {}
  });
  assert.equal(terminated.status, 200);
  assert.equal(terminated.body.testRun.status, "paused");
  assert.equal(terminated.body.testRun.locked, true);
  assert.equal(terminated.body.testRun.currentUnitKey, unitKey);
  assert.equal(terminated.body.testRun.completedAt, null);
  assert.equal(terminated.body.runtimeState.runtimeStatus, "locked");
  assert.equal(terminated.body.runtimeState.availableAction, "none");

  const lockedRuntime = await requestJson<{
    runtimeState: { runtimeStatus: string; availableAction: string };
  }>(`/api/v1/participant/sessions/${participantSessionId}/runtime-state`);
  assert.equal(lockedRuntime.body.runtimeState.runtimeStatus, "locked");
  assert.equal(lockedRuntime.body.runtimeState.availableAction, "none");
  assert.equal(
    (
      await requestJson<{ error: string }>(
        `/api/v1/participant/test-runs/${testRunId}/resume`,
        { method: "POST" }
      )
    ).body.error,
    "test_run_locked"
  );

  const unlock = await issueMonitorCommandAndExecute<{
    command: { testRun: { locked?: boolean; status: string } };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/monitor/open-runs/${testRunId}/commands`,
    { method: "POST", body: { commandType: "unlock_test" } }
  );
  assert.equal(unlock.status, 200);
  assert.equal(unlock.body.command.testRun.locked, false);
  assert.equal(unlock.body.command.testRun.status, "paused");

  const resumedAfterUnlock = await requestJson<{
    testRun: { status: string; locked?: boolean; currentUnitKey: string | null };
  }>(`/api/v1/participant/test-runs/${testRunId}/resume`, { method: "POST" });
  assert.equal(resumedAfterUnlock.status, 200);
  assert.equal(resumedAfterUnlock.body.testRun.status, "running");
  assert.equal(resumedAfterUnlock.body.testRun.locked, false);
  assert.equal(resumedAfterUnlock.body.testRun.currentUnitKey, unitKey);
}

export async function checkNestedTimers(
  { requestJson }: Pick<IntegrationHttp, "requestJson">
): Promise<void> {
  const tenantKey = "integration-tenant-nested-runtime";
  const workspaceKey = "integration-workspace-nested-runtime";
  const bookletKey = "BookletId";
  const fixture = readFileSync(
    resolve(
      originalTestcenterCorpusRoot,
      "booklets/TestBookletNestedRuntime.xml"
    ),
    "utf8"
  );
  // Byte-exact TestBookletXML from frontend/src/app/test-controller/test/test-data.ts
  // at the current Original revision 21796aa50a185f3d63709a56673dedc546626e78.
  assert.equal(
    createHash("sha256").update(fixture).digest("hex"),
    "60f8567bd9fd82f67c280d3d32547fb44d7d8c6020dcd7a5b671943a3df6fb5d"
  );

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
      fileName: "TestBookletNestedRuntime.xml",
      mediaType: "application/xml",
      sourceDocument: fixture
    }
  });
  const importResult = await requestJson<{
    stagedContentRelease: { contentReleaseId: string } | null;
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/import-jobs`, {
    method: "POST",
    body: { sourcePackageId: sourcePackage.body.sourcePackage.sourcePackageId }
  });
  assert.equal(importResult.status, 201);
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
    body: { tenantKey, workspaceKey, loginKey: "nested-runtime-participant" }
  });
  const participantSessionId = signIn.body.participantSession.participantSessionId;
  const resumed = await requestJson<{
    testRun: {
      testRunId: string;
      currentUnitKey: string | null;
      testletTimers?: Record<
        string,
        { status: string; durationSeconds: number }
      >;
    };
  }>(`/api/v1/participant/sessions/${participantSessionId}/resume`, {
    method: "POST",
    body: { bookletKey }
  });
  assert.equal(resumed.status, 200);
  assert.equal(resumed.body.testRun.currentUnitKey, "u1");
  assert.deepEqual(Object.keys(resumed.body.testRun.testletTimers ?? {}), ["[0]"]);
  assert.equal(resumed.body.testRun.testletTimers?.["[0]"]?.status, "running");
  assert.equal(
    resumed.body.testRun.testletTimers?.["[0]"]?.durationSeconds,
    600
  );
  const testRunId = resumed.body.testRun.testRunId;

  const response = (
    presentationProgress: "some" | "complete",
    responseProgress: "none" | "complete"
  ) =>
    JSON.stringify({
      kind: "verona_unit_state",
      version: 1,
      unitState: { presentationProgress, responseProgress },
      playerState: {}
    });
  const save = (currentUnitKey: string, unitResponse?: string) =>
    requestJson<{
      testRun?: {
        currentUnitKey: string | null;
        testletTimers?: Record<string, { status: string }>;
      };
      error?: string;
      details?: { deniedReasons?: string[] };
    }>(`/api/v1/participant/test-runs/${testRunId}/save-progress`, {
      method: "POST",
      body: {
        currentUnitKey,
        status: "running",
        ...(unitResponse !== undefined ? { unitResponse } : {})
      }
    });

  const blockedByRootCompleteness = await save("u2");
  assert.equal(blockedByRootCompleteness.status, 409);
  assert.deepEqual(blockedByRootCompleteness.body.details?.deniedReasons, [
    "response_incomplete",
    "testlet_code_required"
  ]);
  assert.equal((await save("u1", response("some", "complete"))).status, 200);
  const blockedByOuterCode = await save("u2");
  assert.equal(blockedByOuterCode.status, 409);
  assert.deepEqual(blockedByOuterCode.body.details?.deniedReasons, [
    "testlet_code_required"
  ]);

  const outerUnlock = await requestJson<{
    testRun: {
      currentUnitKey: string | null;
      unlockedTestletKeys?: string[];
      testletTimers?: Record<string, { status: string }>;
    };
  }>(`/api/v1/participant/test-runs/${testRunId}/testlets/t1/unlock`, {
    method: "POST",
    body: { code: "D" }
  });
  assert.equal(outerUnlock.status, 200);
  assert.equal(outerUnlock.body.testRun.currentUnitKey, "u2");
  assert.deepEqual(outerUnlock.body.testRun.unlockedTestletKeys, ["t1"]);
  assert.deepEqual(Object.keys(outerUnlock.body.testRun.testletTimers ?? {}), [
    "[0]"
  ]);

  assert.equal((await save("u2", response("some", "complete"))).status, 200);
  const blockedByInnerCode = await save("u3");
  assert.equal(blockedByInnerCode.status, 409);
  assert.deepEqual(blockedByInnerCode.body.details?.deniedReasons, [
    "testlet_code_required"
  ]);
  const innerUnlock = await requestJson<{
    testRun: {
      currentUnitKey: string | null;
      unlockedTestletKeys?: string[];
      testletTimers?: Record<string, { status: string }>;
    };
  }>(`/api/v1/participant/test-runs/${testRunId}/testlets/t2/unlock`, {
    method: "POST",
    body: { code: "d" }
  });
  assert.equal(innerUnlock.status, 200);
  assert.equal(innerUnlock.body.testRun.currentUnitKey, "u3");
  assert.deepEqual(innerUnlock.body.testRun.unlockedTestletKeys, ["t1", "t2"]);
  assert.deepEqual(Object.keys(innerUnlock.body.testRun.testletTimers ?? {}), [
    "[0]"
  ]);

  assert.equal((await save("u3", response("some", "none"))).status, 200);
  const blockedByInnerPresentation = await save("u4");
  assert.equal(blockedByInnerPresentation.status, 409);
  assert.deepEqual(blockedByInnerPresentation.body.details?.deniedReasons, [
    "presentation_incomplete"
  ]);
  assert.equal((await save("u3", response("complete", "none"))).status, 200);
  assert.equal((await save("u4")).status, 200);

  assert.equal((await save("u4", response("some", "none"))).status, 200);
  const blockedByRestoredRootCompleteness = await save("u5");
  assert.equal(blockedByRestoredRootCompleteness.status, 409);
  assert.deepEqual(
    blockedByRestoredRootCompleteness.body.details?.deniedReasons,
    ["response_incomplete"]
  );
  assert.equal((await save("u4", response("some", "complete"))).status, 200);
  const enteredFinalUnit = await save("u5");
  assert.equal(enteredFinalUnit.status, 200);
  assert.equal(enteredFinalUnit.body.testRun?.currentUnitKey, "u5");
  assert.deepEqual(Object.keys(enteredFinalUnit.body.testRun?.testletTimers ?? {}), [
    "[0]"
  ]);
}

export async function checkCompleteness(
  { requestJson, issueMonitorCommandAndExecute }: Pick<IntegrationHttp, "requestJson" | "issueMonitorCommandAndExecute">
): Promise<void> {
  const tenantKey = "integration-tenant-testlet-completeness";
  const workspaceKey = "integration-workspace-testlet-completeness";
  const bookletKey = "BOOKLET.TESTLET-COMPLETENESS";
  const firstUnitKey = "UNIT.OVERRIDE.1";
  const secondUnitKey = "UNIT.OVERRIDE.2";
  const globalFirstUnitKey = "UNIT.GLOBAL.1";
  const globalSecondUnitKey = "UNIT.GLOBAL.2";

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
      fileName: "booklet-testlet-completeness.xml",
      mediaType: "application/xml",
      sourceDocument: `
        <Booklet>
          <Metadata>
            <Id>${bookletKey}</Id>
            <Label>Testlet Completeness Booklet</Label>
          </Metadata>
          <BookletConfig>
            <Config key="force_presentation_complete">ALWAYS</Config>
            <Config key="force_response_complete">ON</Config>
          </BookletConfig>
          <Units>
            <Testlet id="outer-override" label="Outer Override">
              <Restrictions>
                <DenyNavigationOnIncomplete presentation="OFF" />
              </Restrictions>
              <Testlet id="inner-override" label="Inner Override">
                <Restrictions>
                  <DenyNavigationOnIncomplete response="ALWAYS" />
                </Restrictions>
                <Unit id="${firstUnitKey}" label="Override One" />
                <Unit id="${secondUnitKey}" label="Override Two" />
              </Testlet>
            </Testlet>
            <Testlet id="global-fallback" label="Global Fallback">
              <Unit id="${globalFirstUnitKey}" label="Global One" />
              <Unit id="${globalSecondUnitKey}" label="Global Two" />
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
  assert.equal(importResult.status, 201);
  const contentReleaseId = importResult.body.stagedContentRelease?.contentReleaseId;
  assert.ok(contentReleaseId);

  const contentRelease = await requestJson<{
    contentReleaseDetail: {
      contentRelease: {
        runtimeSnapshot: {
          bookletEntries: Array<{
            testletEntries?: Array<{
              testletKey: string;
              restrictions?: {
                denyNavigationOnIncomplete?: {
                  presentation?: string;
                  response?: string;
                };
              };
            }>;
          }>;
        };
      };
    };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/content-releases/${contentReleaseId}`
  );
  assert.deepEqual(
    contentRelease.body.contentReleaseDetail.contentRelease.runtimeSnapshot
      .bookletEntries[0]?.testletEntries?.map(testlet => [
        testlet.testletKey,
        testlet.restrictions?.denyNavigationOnIncomplete ?? null
      ]),
    [
      ["outer-override", { presentation: "off" }],
      ["inner-override", { response: "always" }],
      ["global-fallback", null]
    ]
  );

  const activated = await requestJson(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/content-releases/${contentReleaseId}/activate`,
    { method: "POST", body: {} }
  );
  assert.equal(activated.status, 200);
  const signIn = await requestJson<{
    participantSession: { participantSessionId: string };
  }>("/api/v1/participant/auth/sign-in", {
    method: "POST",
    body: {
      tenantKey,
      workspaceKey,
      loginKey: "testlet-completeness-participant"
    }
  });
  const participantSessionId = signIn.body.participantSession.participantSessionId;
  const resumed = await requestJson<{
    testRun: { testRunId: string; currentUnitKey: string | null };
  }>(`/api/v1/participant/sessions/${participantSessionId}/resume`, {
    method: "POST",
    body: { bookletKey }
  });
  assert.equal(resumed.body.testRun.currentUnitKey, firstUnitKey);
  const testRunId = resumed.body.testRun.testRunId;
  const response = (
    presentationProgress: "some" | "complete",
    responseProgress: "none" | "some" | "complete"
  ) =>
    JSON.stringify({
      kind: "verona_unit_state",
      version: 1,
      unitState: { presentationProgress, responseProgress },
      playerState: {}
    });
  const save = (currentUnitKey: string, unitResponse?: string) =>
    requestJson<{
      testRun?: { currentUnitKey: string | null };
      error?: string;
      details?: { direction?: string; deniedReasons?: string[] };
    }>(`/api/v1/participant/test-runs/${testRunId}/save-progress`, {
      method: "POST",
      body: {
        currentUnitKey,
        status: "running",
        ...(unitResponse !== undefined ? { unitResponse } : {})
      }
    });
  const currentState = () =>
    requestJson<{
      currentRunState: {
        navigation: {
          backwardDeniedReasons: string[];
          forwardDeniedReasons: string[];
        };
      };
    }>(`/api/v1/participant/sessions/${participantSessionId}/current-state`);

  assert.equal(
    (await save(firstUnitKey, response("some", "none"))).status,
    200
  );
  assert.deepEqual(
    (await currentState()).body.currentRunState.navigation.forwardDeniedReasons,
    ["response_incomplete"]
  );
  const blockedOverrideForward = await save(secondUnitKey);
  assert.equal(blockedOverrideForward.status, 409);
  assert.deepEqual(blockedOverrideForward.body.details?.deniedReasons, [
    "response_incomplete"
  ]);

  assert.equal(
    (await save(firstUnitKey, response("some", "complete"))).status,
    200
  );
  assert.equal((await save(secondUnitKey)).status, 200);
  assert.equal(
    (await save(secondUnitKey, response("some", "some"))).status,
    200
  );
  const blockedOverrideBackward = await save(firstUnitKey);
  assert.equal(blockedOverrideBackward.status, 409);
  assert.equal(blockedOverrideBackward.body.details?.direction, "backward");
  assert.deepEqual(blockedOverrideBackward.body.details?.deniedReasons, [
    "response_incomplete"
  ]);

  assert.equal(
    (await save(secondUnitKey, response("some", "complete"))).status,
    200
  );
  assert.equal((await save(globalFirstUnitKey)).status, 200);
  assert.equal(
    (await save(globalFirstUnitKey, response("some", "none"))).status,
    200
  );
  const globalState = await currentState();
  assert.deepEqual(
    globalState.body.currentRunState.navigation.forwardDeniedReasons,
    ["presentation_incomplete", "response_incomplete"]
  );
  assert.deepEqual(
    globalState.body.currentRunState.navigation.backwardDeniedReasons,
    ["presentation_incomplete"]
  );
  const blockedGlobalForward = await save(globalSecondUnitKey);
  assert.equal(blockedGlobalForward.status, 409);
  assert.deepEqual(blockedGlobalForward.body.details?.deniedReasons, [
    "presentation_incomplete",
    "response_incomplete"
  ]);
  const monitorUnlock = await issueMonitorCommandAndExecute<{
    command: { testRun: { monitorNavigationUnlocked?: boolean } };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/monitor/open-runs/${testRunId}/commands`,
    {
      method: "POST",
      body: { commandType: "unlock_navigation", actorId: "policy-monitor" }
    }
  );
  assert.equal(monitorUnlock.status, 200);
  assert.equal(monitorUnlock.body.command.testRun.monitorNavigationUnlocked, true);
  assert.equal((await save(globalSecondUnitKey)).status, 200);
  assert.equal(
    (await save(globalSecondUnitKey, response("some", "none"))).status,
    200
  );
  const monitorLock = await issueMonitorCommandAndExecute<{
    command: { testRun: { monitorNavigationUnlocked?: boolean } };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/monitor/open-runs/${testRunId}/commands`,
    {
      method: "POST",
      body: { commandType: "lock_navigation", actorId: "policy-monitor" }
    }
  );
  assert.equal(monitorLock.status, 200);
  assert.equal(monitorLock.body.command.testRun.monitorNavigationUnlocked, false);
  const blockedAfterMonitorLock = await save(globalFirstUnitKey);
  assert.equal(blockedAfterMonitorLock.status, 409);
  assert.deepEqual(blockedAfterMonitorLock.body.details?.deniedReasons, [
    "presentation_incomplete"
  ]);
}
