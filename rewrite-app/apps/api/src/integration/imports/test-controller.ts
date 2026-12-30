import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { originalTestcenterCorpusRoot, readBrotliBase64Fixture } from "../fixtures/corpus.js";
import { createZipBase64 } from "../fixtures/zip.js";
import type { IntegrationHttp } from "../http.js";
import { createIsolatedServer, closeServer } from "../servers.js";

export async function checkControllerPackage(
  { requestJsonAt }: Pick<IntegrationHttp, "requestJsonAt">
): Promise<void> {
  type TestControllerPackage = {
    bookletKeys: string[];
    units: Array<[fixture: string, unitKey: string]>;
    player: { fixture: string; playerKey: string };
    roster: {
      fixture: string;
      encoding: "base64";
      groups: Array<{
        groupKey: string;
        participants: Array<
          [loginKey: string, executionMode: string, bookletKey: string]
        >;
      }>;
    };
  };
  type CurrentTestControllerPackage = {
    booklets: Array<[fixture: string, bookletKey: string, sha256: string]>;
    units: Array<[fixture: string, unitKey: string]>;
    player: {
      fixture: string;
      encoding: "brotli-base64";
      playerKey: string;
    };
    roster: {
      fixture: string;
      encoding: "base64";
      participantCount: number;
      groups: TestControllerPackage["roster"]["groups"];
    };
  };
  type ExecutionModeState = {
    mode: string;
    alwaysNewSession: boolean;
    monitorable: boolean;
    canReview: boolean;
    saveResponses: boolean;
    forceTimeRestrictions: boolean;
    forceNaviRestrictions: boolean;
    showCode: boolean;
    showTimeLeft: boolean;
    showUnitMenu: boolean;
    receiveRemoteCommands: boolean;
  };

  const corpus = JSON.parse(
    readFileSync(resolve(originalTestcenterCorpusRoot, "corpus.json"), "utf8")
  ) as {
    currentOriginalTestControllerPackage: CurrentTestControllerPackage;
  };
  const expectation = corpus.currentOriginalTestControllerPackage;
  assert.ok(expectation);
  const currentUnitListBookletKeys = new Set([
    "Cy-Bklt_TC-5",
    "Cy-Bklt_TC-9",
    "Cy-Bklt_TC-10",
    "Cy-Bklt_TC-11a",
    "Cy-Bklt_TC-11b",
    "Cy-Bklt_TC-15",
    "Cy-Bklt_TC-16",
    "Cy-Bklt_TC-17a",
    "Cy-Bklt_TC-17b"
  ]);
  const booklets = expectation.booklets.map(([fixture, bookletKey]) => {
    const content = Buffer.from(
      readFileSync(resolve(originalTestcenterCorpusRoot, fixture), "utf8").trim(),
      "base64"
    ).toString("utf8");
    const displayLabel = content.match(/<Label>([^<]+)<\/Label>/)?.[1];
    assert.ok(displayLabel, `Missing official Controller label ${bookletKey}`);
    if (currentUnitListBookletKeys.has(bookletKey)) {
      assert.match(
        content,
        /<Config key="toolbar_show_unit_list">TRUE<\/Config>/
      );
      assert.doesNotMatch(content, /key="unit_menu"/);
    }
    const unitKeys = Array.from(content.matchAll(/<Unit\b([^>]*)\/?\s*>/g), match => {
      const attributes = match[1] ?? "";
      const unitKey = attributes.match(/\bid="([^"]+)"/)?.[1];
      assert.ok(unitKey, `Missing Unit id in ${bookletKey}`);
      return attributes.match(/\balias="([^"]+)"/)?.[1] ?? unitKey;
    });
    return {
      fixture,
      bookletKey,
      displayLabel,
      unitKeys,
      content,
      packagePath: `booklets/${bookletKey.replace("Cy-Bklt_", "CY_Bklt_")}.xml`
    };
  });
  assert.equal(booklets.length, 27);

  const requestedStore = process.env.FIRST_SLICE_STORE;
  const isolatedStore = requestedStore === "file" || requestedStore === "sqlite"
    ? requestedStore
    : "memory";
  const isolatedEnvironment: Record<string, string> = {
    FIRST_SLICE_STORE: isolatedStore,
    FIRST_SLICE_OPERATOR_AUTH_REQUIRED: "false",
    FIRST_SLICE_BOOTSTRAP_DEMO: "false"
  };
  if (isolatedStore === "file") {
    isolatedEnvironment.FIRST_SLICE_FILE = `${
      process.env.FIRST_SLICE_FILE ?? ".data/first-slice.json"
    }.${process.pid}.original-test-controller`;
  }
  if (isolatedStore === "sqlite") {
    isolatedEnvironment.FIRST_SLICE_SQLITE_FILE = `${
      process.env.FIRST_SLICE_SQLITE_FILE ?? ".data/first-slice.sqlite"
    }.${process.pid}.original-test-controller.sqlite`;
  }
  const isolated = await createIsolatedServer(isolatedEnvironment);

  try {
    const tenantKey = "integration-tenant-original-test-controller";
    const workspaceKey = "integration-workspace-original-test-controller";
    assert.equal(
      (
        await requestJsonAt(isolated.baseUrl, "/api/v1/platform/tenants", {
          method: "POST",
          body: { tenantKey, displayName: tenantKey }
        })
      ).status,
      201
    );
    assert.equal(
      (
        await requestJsonAt(
          isolated.baseUrl,
          `/api/v1/tenants/${tenantKey}/workspaces`,
          {
            method: "POST",
            body: { workspaceKey, displayName: workspaceKey }
          }
        )
      ).status,
      201
    );

    const bookletDocuments = booklets;
    const unitDocuments = expectation.units.map(([fixture, unitKey], index) => ({
      fixture,
      unitKey,
      packagePath: `units/CY_Unit${index + 100}.xml`,
      content: Buffer.from(
        readFileSync(resolve(originalTestcenterCorpusRoot, fixture), "utf8").trim(),
        "base64"
      ).toString("utf8")
    }));
    const playerDocument = readBrotliBase64Fixture(
      resolve(originalTestcenterCorpusRoot, expectation.player.fixture)
    );
    const manifestResources = [
      ...booklets.map(
        booklet =>
          `<resource identifier="${booklet.bookletKey}" href="${booklet.packagePath}" />`
      ),
      ...unitDocuments.map(
        unit => `<resource identifier="${unit.unitKey}" href="${unit.packagePath}" />`
      ),
      `<resource identifier="${expectation.player.playerKey}" href="players/verona-player-simple-6.0.html" />`
    ].join("\n");
    const zipPayload = createZipBase64([
      {
        fileName: "export/imsmanifest.xml",
        content: `
          <manifest xmlns="http://www.imsglobal.org/xsd/imscp_v1p1">
            <resources>${manifestResources}</resources>
          </manifest>
        `
      },
      ...bookletDocuments.map(booklet => ({
        fileName: `export/${booklet.packagePath}`,
        content: booklet.content
      })),
      ...unitDocuments.map(unit => ({
        fileName: `export/${unit.packagePath}`,
        content: unit.content
      })),
      {
        fileName: "export/players/verona-player-simple-6.0.html",
        content: playerDocument
      }
    ]);
    const sourcePackage = await requestJsonAt<{
      sourcePackage: { sourcePackageId: string };
    }>(
      isolated.baseUrl,
      `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages`,
      {
        method: "POST",
        body: {
          fileName: "original-test-controller.zip",
          mediaType: "application/zip",
          sourceDocument: `data:application/zip;base64,${zipPayload}`
        }
      }
    );
    assert.equal(sourcePackage.status, 201);
    const imported = await requestJsonAt<{
      importJob: {
        status: string;
        diagnostics: Array<{ code: string; severity: string }>;
      };
      stagedContentRelease: { contentReleaseId: string } | null;
    }>(
      isolated.baseUrl,
      `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/import-jobs`,
      {
        method: "POST",
        body: {
          sourcePackageId: sourcePackage.body.sourcePackage.sourcePackageId
        }
      }
    );
    assert.equal(
      imported.body.importJob.status,
      "completed",
      JSON.stringify(imported.body.importJob.diagnostics)
    );
    assert.deepEqual(imported.body.importJob.diagnostics, []);
    const contentReleaseId = imported.body.stagedContentRelease?.contentReleaseId;
    assert.ok(contentReleaseId);

    const release = await requestJsonAt<{
      contentReleaseDetail: {
        contentRelease: {
          runtimeSnapshot: {
            bookletEntries: Array<{
              bookletKey: string;
              displayLabel: string;
              policy?: {
                navigation: { unitMenuEnabled: boolean };
              };
              unitEntries: Array<{
                unitKey: string;
                playerKey?: string;
              }>;
            }>;
            playerEntries?: Array<{ playerKey: string; html: string }>;
          };
        };
      };
    }>(
      isolated.baseUrl,
      `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/content-releases/${contentReleaseId}`
    );
    const runtimeSnapshot =
      release.body.contentReleaseDetail.contentRelease.runtimeSnapshot;
    assert.equal(runtimeSnapshot.bookletEntries.length, 27);
    for (const expectedBooklet of booklets) {
      const importedBooklet = runtimeSnapshot.bookletEntries.find(
        candidate => candidate.bookletKey === expectedBooklet.bookletKey
      );
      assert.ok(importedBooklet);
      assert.equal(importedBooklet.displayLabel, expectedBooklet.displayLabel);
      if (currentUnitListBookletKeys.has(expectedBooklet.bookletKey)) {
        assert.equal(
          importedBooklet.policy?.navigation.unitMenuEnabled,
          true,
          expectedBooklet.bookletKey
        );
      }
      assert.deepEqual(
        importedBooklet.unitEntries.map(unit => unit.unitKey),
        expectedBooklet.unitKeys
      );
      assert.ok(
        importedBooklet.unitEntries.every(
          unit => unit.playerKey === expectation.player.playerKey
        )
      );
    }
    assert.deepEqual(runtimeSnapshot.playerEntries, [
      { playerKey: expectation.player.playerKey, html: playerDocument }
    ]);
    assert.equal(
      (
        await requestJsonAt(
          isolated.baseUrl,
          `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/content-releases/${contentReleaseId}/activate`,
          { method: "POST", body: { activatedByActorId: "original-controller-gate" } }
        )
      ).status,
      200
    );

    const rosterXml = Buffer.from(
      readFileSync(
        resolve(originalTestcenterCorpusRoot, expectation.roster.fixture),
        "utf8"
      ).trim(),
      expectation.roster.encoding
    ).toString("utf8");
    const rosterImport = await requestJsonAt<{
      items: Array<{
        loginKey: string;
        groupKey: string;
        executionMode?: string;
        bookletKey: string | null;
        passwordRequired: boolean;
        validationWarnings: Array<{ code: string }>;
      }>;
      operationalLoginCandidates: unknown[];
    }>(
      isolated.baseUrl,
      `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/participant-roster`,
      { method: "POST", body: { rosterText: rosterXml } }
    );
    assert.equal(rosterImport.status, 201);
    assert.equal(rosterImport.body.items.length, expectation.roster.participantCount);
    assert.deepEqual(rosterImport.body.operationalLoginCandidates, []);
    const rosterByLoginKey = new Map(
      rosterImport.body.items.map(item => [item.loginKey, item])
    );
    for (const group of expectation.roster.groups) {
      for (const [loginKey, executionMode, bookletKey] of group.participants) {
        const participant = rosterByLoginKey.get(loginKey);
        assert.ok(participant);
        assert.equal(participant.groupKey, group.groupKey);
        assert.equal(participant.executionMode, executionMode);
        assert.equal(participant.bookletKey, bookletKey);
        assert.equal(participant.passwordRequired, true);
        assert.deepEqual(participant.validationWarnings, []);
      }
    }

    const start = async (loginKey: string, bookletKey: string) => {
      const signIn = await requestJsonAt<{
        participantSession: {
          participantSessionId: string;
          executionMode?: string;
        };
        participantRosterEntry: {
          viewSettings?: {
            theme?: string;
            codeInput?: { type: string; length?: number };
            monitorBookletVisibility?: string;
          };
        };
      }>(isolated.baseUrl, "/api/v1/participant/auth/sign-in", {
        method: "POST",
        body: { tenantKey, workspaceKey, loginKey, password: "123" }
      });
      assert.equal(signIn.status, 200);
      const participantSessionId =
        signIn.body.participantSession.participantSessionId;
      const resumed = await requestJsonAt<{
        testRun: {
          testRunId: string;
          executionMode?: string;
          currentUnitKey: string | null;
          unlockedTestletKeys?: string[];
          testletTimers?: Record<string, unknown>;
          unitResponses: Record<string, string>;
        };
      }>(
        isolated.baseUrl,
        `/api/v1/participant/sessions/${participantSessionId}/resume`,
        { method: "POST", body: { bookletKey } }
      );
      assert.equal(resumed.status, 200);
      assert.equal(
        resumed.body.testRun.executionMode,
        signIn.body.participantSession.executionMode
      );
      const state = await requestJsonAt<{
        currentRunState: {
          executionMode: ExecutionModeState;
          availableActions: string[];
          booklet: {
            policy: {
              navigation: { unitMenuEnabled: boolean };
              timing: { showTimeLeft: boolean };
            };
          };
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
      }>(
        isolated.baseUrl,
        `/api/v1/participant/sessions/${participantSessionId}/current-state`
      );
      assert.equal(state.status, 200);
      return {
        signIn,
        participantSessionId,
        testRun: resumed.body.testRun,
        currentRunState: state.body.currentRunState
      };
    };

    const demo = await start("Test_Ctrl-1b", "Cy-Bklt_TC-1b");
    assert.equal(demo.currentRunState.executionMode.mode, "run-demo");
    assert.equal(demo.currentRunState.executionMode.monitorable, false);
    assert.equal(demo.currentRunState.executionMode.saveResponses, false);
    assert.equal(demo.currentRunState.executionMode.forceTimeRestrictions, false);
    assert.equal(demo.currentRunState.executionMode.forceNaviRestrictions, false);
    assert.equal(demo.currentRunState.executionMode.showCode, true);
    assert.equal(
      demo.currentRunState.booklet.policy.navigation.unitMenuEnabled,
      true
    );
    assert.equal(demo.currentRunState.booklet.policy.timing.showTimeLeft, false);
    assert.deepEqual(demo.testRun.unlockedTestletKeys, []);
    assert.deepEqual(demo.testRun.testletTimers, {});
    assert.deepEqual(demo.currentRunState.navigation.nextTestletGate, {
      testletKey: "Tslt1",
      displayLabel: "Aufgabenblock",
      prompt: "Bitte gib das Freigabewort ein.",
      visibleCode: "Hase"
    });

    const review = await start("Test_Ctrl-2a", "Cy-Bklt_TC-2a");
    assert.equal(review.currentRunState.executionMode.mode, "run-review");
    assert.equal(review.currentRunState.executionMode.monitorable, false);
    assert.equal(review.currentRunState.executionMode.canReview, true);
    assert.equal(review.currentRunState.executionMode.saveResponses, false);
    assert.equal(review.currentRunState.executionMode.showCode, true);
    assert.equal(
      review.currentRunState.booklet.policy.navigation.unitMenuEnabled,
      true
    );
    assert.equal(review.currentRunState.booklet.policy.timing.showTimeLeft, true);
    assert.equal(review.currentRunState.availableActions.includes("review"), true);
    assert.deepEqual(review.testRun.unlockedTestletKeys, []);
    assert.deepEqual(review.testRun.testletTimers, {});
    assert.equal(review.currentRunState.navigation.nextTestletGate, null);

    const reviewTextCode = await start("Test_Ctrl-2b", "Cy-Bklt_TC-2b");
    assert.deepEqual(reviewTextCode.signIn.body.participantRosterEntry.viewSettings, {
      theme: "Primar",
      codeInput: { type: "text-field", length: 4 },
      monitorBookletVisibility: "hidden"
    });
    assert.deepEqual(reviewTextCode.currentRunState.navigation.nextTestletGate, {
      testletKey: "Tslt1",
      displayLabel: "Aufgabenblock",
      prompt: "Bitte gib das Freigabewort ein.",
      visibleCode: "Hase"
    });

    const reviewSymbolCode = await start("Test_Ctrl-2c", "Cy-Bklt_TC-2c");
    assert.deepEqual(reviewSymbolCode.signIn.body.participantRosterEntry.viewSettings, {
      theme: "Primar",
      codeInput: { type: "keypad-symbols", length: 4 },
      monitorBookletVisibility: "hidden"
    });
    assert.equal(
      reviewSymbolCode.currentRunState.navigation.nextTestletGate?.visibleCode,
      "123"
    );

    const reviewCompleteness = await start("Test_Ctrl-2d", "Cy-Bklt_TC-2d");
    const reviewIncompleteResponse = JSON.stringify({
      kind: "verona_unit_state",
      version: 1,
      unitState: {
        presentationProgress: "none",
        responseProgress: "none"
      }
    });
    const reviewCompletenessProgress = await requestJsonAt(
      isolated.baseUrl,
      `/api/v1/participant/test-runs/${reviewCompleteness.testRun.testRunId}/save-progress`,
      {
        method: "POST",
        body: {
          currentUnitKey: "CY-Unit.Sample-100",
          responseUnitKey: "CY-Unit.Sample-100",
          unitResponse: reviewIncompleteResponse,
          status: "running",
          transientUnitResponses: {
            "CY-Unit.Sample-100": reviewIncompleteResponse
          }
        }
      }
    );
    assert.equal(
      reviewCompletenessProgress.status,
      200,
      JSON.stringify(reviewCompletenessProgress.body)
    );
    const reviewCompletenessState = await requestJsonAt<{
      currentRunState: {
        navigation: {
          forwardDeniedReasons: string[];
          forwardAdvisoryReasons: string[];
        };
      };
    }>(
      isolated.baseUrl,
      `/api/v1/participant/sessions/${reviewCompleteness.participantSessionId}/current-state`
    );
    assert.deepEqual(
      reviewCompletenessState.body.currentRunState.navigation.forwardDeniedReasons,
      []
    );
    assert.deepEqual(
      reviewCompletenessState.body.currentRunState.navigation.forwardAdvisoryReasons,
      ["response_incomplete"]
    );

    const hotReturn = await start("Test_Ctrl-3", "Cy-Bklt_TC-3");
    assert.equal(hotReturn.currentRunState.executionMode.mode, "run-hot-return");
    assert.equal(hotReturn.currentRunState.executionMode.alwaysNewSession, false);
    assert.equal(hotReturn.currentRunState.executionMode.monitorable, true);
    assert.equal(hotReturn.currentRunState.executionMode.saveResponses, true);
    assert.equal(hotReturn.currentRunState.executionMode.forceTimeRestrictions, true);
    assert.equal(hotReturn.currentRunState.executionMode.forceNaviRestrictions, true);
    assert.equal(hotReturn.currentRunState.executionMode.showCode, false);
    assert.deepEqual(hotReturn.testRun.unlockedTestletKeys, []);
    assert.deepEqual(hotReturn.testRun.testletTimers, {});
    assert.deepEqual(hotReturn.currentRunState.navigation.nextTestletGate, {
      testletKey: "Tslt1",
      displayLabel: "Aufgabenblock",
      prompt: "Bitte gib das Freigabewort ein.",
      visibleCode: null
    });
    const savedHotReturn = await requestJsonAt<{
      testRun: { unitResponses: Record<string, string> };
    }>(
      isolated.baseUrl,
      `/api/v1/participant/test-runs/${hotReturn.testRun.testRunId}/save-progress`,
      {
        method: "POST",
        body: {
          currentUnitKey: "CY-Unit.Sample-100",
          unitResponse: "official Controller hot-return response",
          status: "running"
        }
      }
    );
    assert.equal(savedHotReturn.status, 200);
    assert.equal(
      savedHotReturn.body.testRun.unitResponses["CY-Unit.Sample-100"],
      "official Controller hot-return response"
    );
    const blockedHotReturn = await requestJsonAt<{
      error: string;
      details?: { deniedReasons?: string[] };
    }>(
      isolated.baseUrl,
      `/api/v1/participant/test-runs/${hotReturn.testRun.testRunId}/save-progress`,
      {
        method: "POST",
        body: { currentUnitKey: "CY-Unit.Sample-101", status: "running" }
      }
    );
    assert.equal(blockedHotReturn.status, 409);
    assert.equal(blockedHotReturn.body.error, "booklet_navigation_denied");
    assert.deepEqual(blockedHotReturn.body.details?.deniedReasons, [
      "testlet_code_required"
    ]);
    const unlockedHotReturn = await requestJsonAt<{
      testRun: {
        currentUnitKey: string | null;
        unlockedTestletKeys?: string[];
        testletTimers?: Record<string, unknown>;
      };
    }>(
      isolated.baseUrl,
      `/api/v1/participant/test-runs/${hotReturn.testRun.testRunId}/testlets/Tslt1/unlock`,
      { method: "POST", body: { code: "hase" } }
    );
    assert.equal(unlockedHotReturn.status, 200);
    assert.equal(
      unlockedHotReturn.body.testRun.currentUnitKey,
      "CY-Unit.Sample-101"
    );
    assert.deepEqual(unlockedHotReturn.body.testRun.unlockedTestletKeys, [
      "Tslt1"
    ]);
    assert.ok(unlockedHotReturn.body.testRun.testletTimers?.Tslt1);

    const resumedHotReturn = await start("Test_Ctrl-3", "Cy-Bklt_TC-3");
    assert.equal(
      resumedHotReturn.participantSessionId,
      hotReturn.participantSessionId
    );
    assert.equal(
      resumedHotReturn.testRun.testRunId,
      hotReturn.testRun.testRunId
    );
    assert.equal(
      resumedHotReturn.testRun.unitResponses["CY-Unit.Sample-100"],
      "official Controller hot-return response"
    );

    const hotRestart = await start("Test_Ctrl-7", "Cy-Bklt_TC-4");
    assert.equal(hotRestart.currentRunState.executionMode.mode, "run-hot-restart");
    assert.equal(hotRestart.currentRunState.executionMode.alwaysNewSession, true);
    assert.equal(hotRestart.currentRunState.executionMode.monitorable, true);
    assert.equal(hotRestart.currentRunState.executionMode.saveResponses, true);
    const savedHotRestart = await requestJsonAt<{
      testRun: { unitResponses: Record<string, string> };
    }>(
      isolated.baseUrl,
      `/api/v1/participant/test-runs/${hotRestart.testRun.testRunId}/save-progress`,
      {
        method: "POST",
        body: {
          currentUnitKey: "CY-Unit.Sample-100",
          unitResponse: "official Controller hot-restart response",
          status: "running"
        }
      }
    );
    assert.equal(
      savedHotRestart.body.testRun.unitResponses["CY-Unit.Sample-100"],
      "official Controller hot-restart response"
    );
    const restartedHotRun = await start("Test_Ctrl-7", "Cy-Bklt_TC-4");
    assert.notEqual(
      restartedHotRun.participantSessionId,
      hotRestart.participantSessionId
    );
    assert.notEqual(
      restartedHotRun.testRun.testRunId,
      hotRestart.testRun.testRunId
    );
    assert.deepEqual(restartedHotRun.testRun.unitResponses, {});

    for (const [testRunId, expectedModes] of [
      [demo.testRun.testRunId, []],
      [review.testRun.testRunId, []],
      [resumedHotReturn.testRun.testRunId, ["run-hot-return"]],
      [restartedHotRun.testRun.testRunId, ["run-hot-restart"]]
    ] as Array<[string, string[]]>) {
      const openRuns = await requestJsonAt<{
        items: Array<{ testRunId: string; executionMode: string }>;
      }>(
        isolated.baseUrl,
        `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/monitor/open-runs?testRunId=${testRunId}`
      );
      assert.deepEqual(
        openRuns.body.items.map(item => item.executionMode),
        expectedModes
      );
    }
  } finally {
    await closeServer(isolated.server);
  }
}
