import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { productionApiRoutes } from "@testcenter-rewrite-app/contracts";
import { originalTestcenterCorpusRoot, readBrotliBase64Fixture } from "../fixtures/corpus.js";
import { createZipBase64 } from "../fixtures/zip.js";
import type { IntegrationHttp } from "../http.js";
import { createIsolatedServer, closeServer } from "../servers.js";

export async function checkOfficialBookletConfiguration(
  { requestJsonAt }: Pick<IntegrationHttp, "requestJsonAt">
): Promise<void> {
  type BookletExpectation = {
    fixture: string;
    bookletKey: string;
    displayLabel: string;
    unitKeys: string[];
  };
  type BookletConfigPackage = {
    bookletKeys: string[];
    units: Array<[fixture: string, unitKey: string]>;
    player: { fixture: string; playerKey: string };
    roster: {
      fixture: string;
      encoding: "base64";
      groupKey: string;
      participants: Array<
        [loginKey: string, executionMode: string, bookletKey: string]
      >;
    };
  };
  type RuntimePolicy = {
    navigation: {
      requirePresentationComplete: string;
      requireResponseComplete: string;
      browserNavigation: string;
      unitMenuEnabled: boolean;
      unitControls: string;
      unitLabel: string;
      unitListEnabled: boolean;
      backwardButton: string;
      forwardButton: string;
      playerEnd: string;
    };
    player: {
      loadingMode: string;
      logPolicy: string;
      pagingMode: string;
      restoreCurrentPageOnReturn: boolean;
      pageNavigation: {
        labelMode: string;
        controlsHidden: boolean;
      };
    };
    completion: { lockOnTermination: boolean };
    display: {
      headerHidden: boolean;
      headerContent: string;
      toolbarUnitLabel: string;
      unitTitle: boolean;
      fullscreenPrompt: boolean;
      fullscreenButton: boolean;
      reloadButton: boolean;
      silentMode: boolean;
    };
    timing: { showTimeLeft: boolean; warningMinutes: number[] };
    persistence: {
      unitResponsesBufferMs: number;
      unitStateBufferMs: number;
      testStateBufferMs: number;
    };
  };
  type TimerState = {
    testletKey: string;
    status: string;
    durationSeconds: number;
    remainingSeconds: number;
    startedAt: string;
    expiresAt: string | null;
    updatedAt: string;
    endedAt: string | null;
  };

  const corpus = JSON.parse(
    readFileSync(resolve(originalTestcenterCorpusRoot, "corpus.json"), "utf8")
  ) as {
    booklets: BookletExpectation[];
    systemBooklets: BookletExpectation[];
    bookletConfigPackages: BookletConfigPackage[];
  };
  const expectation = corpus.bookletConfigPackages[0];
  assert.ok(expectation);
  const bookletCorpus = [...corpus.booklets, ...corpus.systemBooklets];
  const booklets = expectation.bookletKeys.map(bookletKey => {
    const booklet = bookletCorpus.find(
      candidate => candidate.bookletKey === bookletKey
    );
    assert.ok(booklet, `Missing official Booklet Config fixture ${bookletKey}`);
    return booklet;
  });
  assert.equal(booklets.length, 4);

  const defaultPersistence = {
    unitResponsesBufferMs: 5_000,
    unitStateBufferMs: 6_000,
    testStateBufferMs: 1_000
  };
  const expectedPolicies: Record<string, RuntimePolicy> = {
    "Cy-Bklt_BkltConfig-1": {
      navigation: {
        requirePresentationComplete: "off",
        requireResponseComplete: "off",
        browserNavigation: "standard",
        unitMenuEnabled: false,
        unitControls: "both",
        unitLabel: "label",
        unitListEnabled: false,
        backwardButton: "hidden",
        forwardButton: "hidden",
        playerEnd: "always"
      },
      player: {
        loadingMode: "lazy",
        logPolicy: "rich",
        pagingMode: "buttons",
        restoreCurrentPageOnReturn: false,
        pageNavigation: { labelMode: "list", controlsHidden: false }
      },
      completion: { lockOnTermination: false },
      display: {
        headerHidden: false,
        headerContent: "none",
        toolbarUnitLabel: "label",
        unitTitle: true,
        fullscreenPrompt: false,
        fullscreenButton: false,
        reloadButton: false,
        silentMode: false
      },
      timing: { showTimeLeft: false, warningMinutes: [0.01] },
      persistence: defaultPersistence
    },
    "Cy-Bklt_BkltConfig-2": {
      navigation: {
        requirePresentationComplete: "off",
        requireResponseComplete: "off",
        browserNavigation: "standard",
        unitMenuEnabled: true,
        unitControls: "hidden",
        unitLabel: "hidden",
        unitListEnabled: false,
        backwardButton: "hidden",
        forwardButton: "hidden",
        playerEnd: "never"
      },
      player: {
        loadingMode: "lazy",
        logPolicy: "rich",
        pagingMode: "buttons",
        restoreCurrentPageOnReturn: true,
        pageNavigation: { labelMode: "hidden", controlsHidden: false }
      },
      completion: { lockOnTermination: true },
      display: {
        headerHidden: false,
        headerContent: "unit",
        toolbarUnitLabel: "hidden",
        unitTitle: false,
        fullscreenPrompt: true,
        fullscreenButton: true,
        reloadButton: false,
        silentMode: false
      },
      timing: { showTimeLeft: true, warningMinutes: [1] },
      persistence: defaultPersistence
    },
    "Cy-Bklt_BkltConfig-3": {
      navigation: {
        requirePresentationComplete: "off",
        requireResponseComplete: "off",
        browserNavigation: "standard",
        unitMenuEnabled: false,
        unitControls: "both",
        unitLabel: "label",
        unitListEnabled: false,
        backwardButton: "hidden",
        forwardButton: "hidden",
        playerEnd: "last_unit"
      },
      player: {
        loadingMode: "lazy",
        logPolicy: "rich",
        pagingMode: "buttons",
        restoreCurrentPageOnReturn: false,
        pageNavigation: { labelMode: "index", controlsHidden: false }
      },
      completion: { lockOnTermination: false },
      display: {
        headerHidden: false,
        headerContent: "booklet",
        toolbarUnitLabel: "label",
        unitTitle: true,
        fullscreenPrompt: false,
        fullscreenButton: false,
        reloadButton: false,
        silentMode: false
      },
      timing: { showTimeLeft: false, warningMinutes: [5, 1] },
      persistence: defaultPersistence
    },
    "Cy-Bklt_BkltConfig-4": {
      navigation: {
        requirePresentationComplete: "off",
        requireResponseComplete: "off",
        browserNavigation: "standard",
        unitMenuEnabled: false,
        unitControls: "both",
        unitLabel: "label",
        unitListEnabled: false,
        backwardButton: "hidden",
        forwardButton: "hidden",
        playerEnd: "always"
      },
      player: {
        loadingMode: "lazy",
        logPolicy: "rich",
        pagingMode: "buttons",
        restoreCurrentPageOnReturn: false,
        pageNavigation: { labelMode: "index", controlsHidden: false }
      },
      completion: { lockOnTermination: false },
      display: {
        headerHidden: false,
        headerContent: "block",
        toolbarUnitLabel: "label",
        unitTitle: true,
        fullscreenPrompt: false,
        fullscreenButton: false,
        reloadButton: false,
        silentMode: false
      },
      timing: { showTimeLeft: false, warningMinutes: [5, 1] },
      persistence: defaultPersistence
    }
  };
  const projectPolicy = (policy: RuntimePolicy): RuntimePolicy => ({
    navigation: policy.navigation,
    player: policy.player,
    completion: policy.completion,
    display: policy.display,
    timing: policy.timing,
    persistence: policy.persistence
  });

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
    }.${process.pid}.original-booklet-config`;
  }
  if (isolatedStore === "sqlite") {
    isolatedEnvironment.FIRST_SLICE_SQLITE_FILE = `${
      process.env.FIRST_SLICE_SQLITE_FILE ?? ".data/first-slice.sqlite"
    }.${process.pid}.original-booklet-config.sqlite`;
  }
  const isolated = await createIsolatedServer(isolatedEnvironment);

  try {
    const tenantKey = "integration-tenant-original-booklet-config";
    const workspaceKey = "integration-workspace-original-booklet-config";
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

    const bookletDocuments = booklets.map(booklet => ({
      ...booklet,
      content: readFileSync(
        resolve(originalTestcenterCorpusRoot, booklet.fixture),
        "utf8"
      )
    }));
    const unitDocuments = expectation.units.map(([fixture, unitKey]) => ({
      fixture,
      unitKey,
      content: readFileSync(resolve(originalTestcenterCorpusRoot, fixture), "utf8")
    }));
    const playerDocument = readFileSync(
      resolve(originalTestcenterCorpusRoot, expectation.player.fixture),
      "utf8"
    );
    const manifestResources = [
      ...booklets.map(
        booklet =>
          `<resource identifier="${booklet.bookletKey}" href="${booklet.fixture}" />`
      ),
      ...unitDocuments.map(
        unit => `<resource identifier="${unit.unitKey}" href="${unit.fixture}" />`
      ),
      `<resource identifier="${expectation.player.playerKey}" href="${expectation.player.fixture}" />`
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
        fileName: `export/${booklet.fixture}`,
        content: booklet.content
      })),
      ...unitDocuments.map(unit => ({
        fileName: `export/${unit.fixture}`,
        content: unit.content
      })),
      {
        fileName: `export/${expectation.player.fixture}`,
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
          fileName: "original-booklet-config.zip",
          mediaType: "application/zip",
          sourceDocument: `data:application/zip;base64,${zipPayload}`
        }
      }
    );
    assert.equal(sourcePackage.status, 201);
    const imported = await requestJsonAt<{
      importJob: { status: string; diagnostics: Array<{ code: string }> };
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
              policy: RuntimePolicy;
              unitEntries: Array<{
                unitKey: string;
                originalUnitId?: string;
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
    assert.equal(runtimeSnapshot.bookletEntries.length, 4);
    for (const expectedBooklet of booklets) {
      const importedBooklet = runtimeSnapshot.bookletEntries.find(
        candidate => candidate.bookletKey === expectedBooklet.bookletKey
      );
      assert.ok(importedBooklet);
      assert.equal(importedBooklet.displayLabel, expectedBooklet.displayLabel);
      assert.deepEqual(
        importedBooklet.unitEntries.map(unit => unit.unitKey),
        expectedBooklet.unitKeys
      );
      assert.ok(
        importedBooklet.unitEntries.every(
          unit => unit.playerKey === expectation.player.playerKey
        )
      );
      if (expectedBooklet.bookletKey === "Cy-Bklt_BkltConfig-3") {
        assert.deepEqual(
          importedBooklet.unitEntries.map(unit => [
            unit.unitKey,
            unit.originalUnitId ?? unit.unitKey
          ]),
          [
            ["CY-Unit.Sample-101", "CY-Unit.Sample-101"],
            ["cpy", "CY-Unit.Sample-101"]
          ]
        );
      }
      assert.deepEqual(
        projectPolicy(importedBooklet.policy),
        expectedPolicies[expectedBooklet.bookletKey]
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
          { method: "POST", body: { activatedByActorId: "original-booklet-config-gate" } }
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
    assert.equal(rosterImport.body.items.length, 4);
    assert.deepEqual(rosterImport.body.operationalLoginCandidates, []);
    const rosterByLoginKey = new Map(
      rosterImport.body.items.map(item => [item.loginKey, item])
    );
    for (const [loginKey, executionMode, bookletKey] of
      expectation.roster.participants) {
      const participant = rosterByLoginKey.get(loginKey);
      assert.ok(participant);
      assert.equal(participant.groupKey, expectation.roster.groupKey);
      assert.equal(participant.executionMode, executionMode);
      assert.equal(participant.bookletKey, bookletKey);
      assert.equal(participant.passwordRequired, true);
      assert.deepEqual(participant.validationWarnings, []);
    }

    const start = async (loginKey: string, bookletKey: string) => {
      const signIn = await requestJsonAt<{
        participantSession: {
          participantSessionId: string;
          executionMode?: string;
        };
      }>(isolated.baseUrl, "/api/v1/participant/auth/sign-in", {
        method: "POST",
        body: { tenantKey, workspaceKey, loginKey, password: "123" }
      });
      assert.equal(signIn.status, 200);
      assert.equal(signIn.body.participantSession.executionMode, "run-hot-restart");
      const participantSessionId =
        signIn.body.participantSession.participantSessionId;
      const resumed = await requestJsonAt<{
        testRun: {
          testRunId: string;
          currentUnitKey: string | null;
          testletTimers?: Record<string, TimerState>;
        };
      }>(
        isolated.baseUrl,
        `/api/v1/participant/sessions/${participantSessionId}/resume`,
        { method: "POST", body: { bookletKey } }
      );
      assert.equal(resumed.status, 200);
      const state = await requestJsonAt<{
        currentRunState: {
          booklet: { policy: RuntimePolicy };
          navigation: { canPlayerEnd: boolean; canComplete: boolean };
          activeTestletTimer: (TimerState & {
            displayLabel: string;
            leave: string;
            showTimeLeft: boolean;
            warningMinutes: number[];
          }) | null;
        };
      }>(
        isolated.baseUrl,
        `/api/v1/participant/sessions/${participantSessionId}/current-state`
      );
      assert.equal(state.status, 200);
      assert.deepEqual(
        projectPolicy(state.body.currentRunState.booklet.policy),
        expectedPolicies[bookletKey]
      );
      return {
        participantSessionId,
        testRun: resumed.body.testRun,
        currentRunState: state.body.currentRunState
      };
    };

    const configOne = await start(
      "Bklt_Config-1",
      "Cy-Bklt_BkltConfig-1"
    );
    const preloadedConfigOne = await requestJsonAt<{
      currentRunState: {
        bookletAssets?: {
          units: Array<{ unitKey: string; playerKey: string }>;
          players: Array<{ playerKey: string }>;
        };
      };
    }>(
      isolated.baseUrl,
      `/api/v1/participant/sessions/${configOne.participantSessionId}/current-state?includeBookletAssets=true`
    );
    assert.equal(preloadedConfigOne.status, 200);
    assert.deepEqual(
      preloadedConfigOne.body.currentRunState.bookletAssets?.units.map(
        unit => unit.unitKey
      ),
      booklets.find(booklet => booklet.bookletKey === "Cy-Bklt_BkltConfig-1")
        ?.unitKeys
    );
    assert.deepEqual(
      preloadedConfigOne.body.currentRunState.bookletAssets?.players.map(
        player => player.playerKey
      ),
      [expectation.player.playerKey]
    );
    assert.equal(configOne.testRun.currentUnitKey, "CY-Unit.Sample-101");
    assert.equal(configOne.currentRunState.navigation.canPlayerEnd, true);
    assert.equal(configOne.currentRunState.navigation.canComplete, true);
    assert.equal(configOne.currentRunState.activeTestletTimer?.durationSeconds, 3);
    assert.equal(configOne.currentRunState.activeTestletTimer?.showTimeLeft, false);
    assert.deepEqual(
      configOne.currentRunState.activeTestletTimer?.warningMinutes,
      [0.01]
    );
    const completedConfigOne = await requestJsonAt<{
      testRun: {
        status: string;
        locked: boolean;
        currentUnitKey: string | null;
      };
    }>(
      isolated.baseUrl,
      `/api/v1/participant/test-runs/${configOne.testRun.testRunId}/complete`,
      { method: "POST", body: { confirmTestletTimeLeave: true } }
    );
    assert.equal(completedConfigOne.status, 200);
    assert.deepEqual(
      {
        status: completedConfigOne.body.testRun.status,
        locked: completedConfigOne.body.testRun.locked,
        currentUnitKey: completedConfigOne.body.testRun.currentUnitKey
      },
      { status: "completed", locked: false, currentUnitKey: null }
    );

    const configTwo = await start(
      "Bklt_Config-2",
      "Cy-Bklt_BkltConfig-2"
    );
    assert.equal(configTwo.testRun.currentUnitKey, "CY-Unit.Sample-101");
    assert.equal(configTwo.currentRunState.navigation.canPlayerEnd, false);
    assert.equal(configTwo.currentRunState.navigation.canComplete, true);
    assert.equal(configTwo.currentRunState.activeTestletTimer?.durationSeconds, 120);
    assert.equal(configTwo.currentRunState.activeTestletTimer?.showTimeLeft, true);
    assert.deepEqual(
      configTwo.currentRunState.activeTestletTimer?.warningMinutes,
      [1]
    );
    const lockedConfigTwo = await requestJsonAt<{
      testRun: {
        status: string;
        locked: boolean;
        currentUnitKey: string | null;
        testletTimers?: Record<string, TimerState>;
      };
    }>(
      isolated.baseUrl,
      `/api/v1/participant/test-runs/${configTwo.testRun.testRunId}/complete`,
      { method: "POST", body: { confirmTestletTimeLeave: true } }
    );
    assert.equal(lockedConfigTwo.status, 200);
    assert.deepEqual(
      {
        status: lockedConfigTwo.body.testRun.status,
        locked: lockedConfigTwo.body.testRun.locked,
        currentUnitKey: lockedConfigTwo.body.testRun.currentUnitKey,
        timerStatus: lockedConfigTwo.body.testRun.testletTimers?.Tslt1?.status
      },
      {
        status: "paused",
        locked: true,
        currentUnitKey: "CY-Unit.Sample-101",
        timerStatus: "cancelled"
      }
    );

    const configThree = await start(
      "Bklt_Config-3",
      "Cy-Bklt_BkltConfig-3"
    );
    assert.equal(configThree.currentRunState.navigation.canPlayerEnd, false);
    const movedConfigThree = await requestJsonAt<{
      testRun: { currentUnitKey: string | null };
    }>(
      isolated.baseUrl,
      `/api/v1/participant/test-runs/${configThree.testRun.testRunId}/save-progress`,
      { method: "POST", body: { currentUnitKey: "cpy", status: "running" } }
    );
    assert.equal(movedConfigThree.status, 200);
    assert.equal(movedConfigThree.body.testRun.currentUnitKey, "cpy");
    const configThreeLastState = await requestJsonAt<{
      currentRunState: {
        currentUnit: {
          unitKey: string | null;
          displayLabel: string;
          testletPath: string[];
        };
        navigation: { canPlayerEnd: boolean };
      };
    }>(
      isolated.baseUrl,
      `/api/v1/participant/sessions/${configThree.participantSessionId}/current-state`
    );
    const configThreeLastUnit =
      configThreeLastState.body.currentRunState.currentUnit;
    assert.equal(configThreeLastUnit.unitKey, "cpy");
    assert.equal(configThreeLastUnit.displayLabel, "Aufgabe2");
    assert.deepEqual(configThreeLastUnit.testletPath, ["Tslt1"]);
    assert.equal(
      configThreeLastState.body.currentRunState.navigation.canPlayerEnd,
      true
    );

    const configFour = await start(
      "Bklt_Config-4",
      "Cy-Bklt_BkltConfig-4"
    );
    assert.equal(configFour.currentRunState.navigation.canPlayerEnd, true);
    assert.equal(
      configFour.currentRunState.booklet.policy.display.headerContent,
      "block"
    );

    const completedOpenRuns = await requestJsonAt<{ items: unknown[] }>(
      isolated.baseUrl,
      `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/monitor/open-runs?testRunId=${configOne.testRun.testRunId}`
    );
    assert.deepEqual(completedOpenRuns.body.items, []);
    const lockedOpenRuns = await requestJsonAt<{
      items: Array<{ status: string; locked: boolean; executionMode: string }>;
    }>(
      isolated.baseUrl,
      `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/monitor/open-runs?testRunId=${configTwo.testRun.testRunId}`
    );
    assert.deepEqual(
      lockedOpenRuns.body.items.map(item => [
        item.status,
        item.locked,
        item.executionMode
      ]),
      [["paused", true, "run-hot-restart"]]
    );
  } finally {
    await closeServer(isolated.server);
  }
}

export async function checkCurrentBookletConfiguration(
  { requestJsonAt }: Pick<IntegrationHttp, "requestJsonAt">
): Promise<void> {
  type BookletFixture = {
    fixture: string;
    bookletKey: string;
  };
  type CurrentBookletConfigPackage = {
    bookletKeys: string[];
    currentBookletOverrides: Array<{
      fixture: string;
      encoding: "base64";
      bookletKey: string;
    }>;
    units: Array<[fixture: string, unitKey: string, sha256: string]>;
    player: {
      fixture: string;
      encoding: "brotli-base64";
      playerKey: string;
    };
    roster: {
      fixture: string;
      encoding: "base64";
      groupKey: string;
      participantCount: number;
      loginPrefix: string;
      password: string;
      executionMode: string;
    };
  };
  type RuntimePolicy = {
    navigation: { browserNavigation: string; unitLabel: string };
    display: { fullscreenPrompt: boolean; toolbarUnitLabel: string; headerContent: string };
  };

  const corpus = JSON.parse(
    readFileSync(resolve(originalTestcenterCorpusRoot, "corpus.json"), "utf8")
  ) as {
    booklets: BookletFixture[];
    systemBooklets: BookletFixture[];
    currentOriginalBookletConfigPackage: CurrentBookletConfigPackage;
  };
  const expectation = corpus.currentOriginalBookletConfigPackage;
  const overrideByKey = new Map(
    expectation.currentBookletOverrides.map(booklet => [booklet.bookletKey, booklet])
  );
  const pinnedBookletByKey = new Map(
    [...corpus.booklets, ...corpus.systemBooklets].map(booklet => [booklet.bookletKey, booklet])
  );
  const bookletDocuments = expectation.bookletKeys.map((bookletKey, index) => {
    const override = overrideByKey.get(bookletKey);
    const pinned = pinnedBookletByKey.get(bookletKey);
    assert.ok(override || pinned, `Missing current Booklet Config fixture ${bookletKey}`);
    return {
      bookletKey,
      fileName: `booklets/CY_Bklt_BkltConfig_${index + 1}.xml`,
      content: override
        ? Buffer.from(
            readFileSync(
              resolve(originalTestcenterCorpusRoot, override.fixture),
              "utf8"
            ).trim(),
            override.encoding
          ).toString("utf8")
        : readFileSync(
            resolve(originalTestcenterCorpusRoot, pinned!.fixture),
            "utf8"
          )
    };
  });
  const unitDocuments = expectation.units.map(([fixture, unitKey], index) => ({
    unitKey,
    fileName: `units/CY_Unit${index + 100}.xml`,
    content: Buffer.from(
      readFileSync(resolve(originalTestcenterCorpusRoot, fixture), "utf8").trim(),
      "base64"
    ).toString("utf8")
  }));
  const playerDocument = readBrotliBase64Fixture(
    resolve(originalTestcenterCorpusRoot, expectation.player.fixture)
  );
  const playerFileName = "players/verona-player-simple-6.0.html";

  const requestedStore = process.env.FIRST_SLICE_STORE;
  const isolatedStore = requestedStore === "file" || requestedStore === "sqlite"
    ? requestedStore
    : "memory";
  const isolatedEnvironment: Record<string, string> = {
    FIRST_SLICE_STORE: isolatedStore,
    FIRST_SLICE_OPERATOR_AUTH_REQUIRED: "false",
    FIRST_SLICE_BOOTSTRAP_DEMO: "false",
    FIRST_SLICE_XML_SCHEMA_PROFILE: "original-19",
    FIRST_SLICE_XML_SCHEMA_DOWNLOAD: "false"
  };
  if (isolatedStore === "file") {
    isolatedEnvironment.FIRST_SLICE_FILE = `${
      process.env.FIRST_SLICE_FILE ?? ".data/first-slice.json"
    }.${process.pid}.current-original-booklet-config`;
  }
  if (isolatedStore === "sqlite") {
    isolatedEnvironment.FIRST_SLICE_SQLITE_FILE = `${
      process.env.FIRST_SLICE_SQLITE_FILE ?? ".data/first-slice.sqlite"
    }.${process.pid}.current-original-booklet-config.sqlite`;
  }
  const isolated = await createIsolatedServer(isolatedEnvironment);

  try {
    const configuration = await requestJsonAt<{
      runtimeConfig: { xmlSchema: { profile: string; validatedByXsd: boolean } };
    }>(isolated.baseUrl, productionApiRoutes.system.getRuntimeConfig);
    assert.equal(configuration.body.runtimeConfig.xmlSchema.profile, "original-19");
    assert.equal(configuration.body.runtimeConfig.xmlSchema.validatedByXsd, true);
    const tenantKey = "integration-tenant-current-original-booklet-config";
    const workspaceKey = "integration-workspace-current-original-booklet-config";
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

    // Current Original workspace ZIP: byte-exact Booklets/Units/Player,
    // without an extra IMS migration manifest requiring compatibility mode.
    const zipPayload = createZipBase64([
      ...bookletDocuments.map(booklet => ({
        fileName: `export/${booklet.fileName}`,
        content: booklet.content,
        compressionMethod: 8 as const
      })),
      ...unitDocuments.map(unit => ({
        fileName: `export/${unit.fileName}`,
        content: unit.content,
        compressionMethod: 8 as const
      })),
      {
        fileName: `export/${playerFileName}`,
        content: playerDocument,
        compressionMethod: 8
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
          fileName: "current-original-booklet-config.zip",
          mediaType: "application/zip",
          sourceDocument: `data:application/zip;base64,${zipPayload}`
        }
      }
    );
    assert.equal(sourcePackage.status, 201);
    const imported = await requestJsonAt<{
      importJob: { status: string; diagnostics: Array<{ code: string }> };
      stagedContentRelease: { contentReleaseId: string } | null;
    }>(
      isolated.baseUrl,
      `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/import-jobs`,
      {
        method: "POST",
        body: { sourcePackageId: sourcePackage.body.sourcePackage.sourcePackageId }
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
              policy: RuntimePolicy;
              unitEntries: Array<{ unitKey: string; playerKey?: string; shortLabel?: string }>;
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
    assert.equal(runtimeSnapshot.bookletEntries.length, 56);
    assert.deepEqual(
      new Set(runtimeSnapshot.bookletEntries.map(booklet => booklet.bookletKey)),
      new Set(expectation.bookletKeys)
    );
    assert.deepEqual(
      new Set(
        runtimeSnapshot.bookletEntries.flatMap(booklet =>
          booklet.unitEntries.map(unit => unit.unitKey)
        )
      ),
      new Set([
        "CY-Unit.Sample-101",
        "CY-Unit.Sample-102",
        "CY-Unit.Sample-104",
        "cpy",
        "xyz"
      ])
    );
    assert.ok(
      runtimeSnapshot.bookletEntries.every(booklet =>
        booklet.unitEntries.every(unit => unit.playerKey === expectation.player.playerKey)
      )
    );
    assert.equal(
      runtimeSnapshot.bookletEntries.find(
        booklet => booklet.bookletKey === "Cy-Bklt_BkltConfig-1"
      )?.policy.display.fullscreenPrompt,
      false
    );
    assert.equal(
      runtimeSnapshot.bookletEntries.find(
        booklet => booklet.bookletKey === "Cy-Bklt_BkltConfig-2"
      )?.policy.display.fullscreenPrompt,
      true
    );
    assert.equal(
      runtimeSnapshot.bookletEntries.find(
        booklet => booklet.bookletKey === "Cy-Bklt_BkltConfig-3"
      )?.policy.navigation.browserNavigation,
      "standard"
    );
    assert.equal(
      runtimeSnapshot.bookletEntries.find(
        booklet => booklet.bookletKey === "Cy-Bklt_BkltConfig-4"
      )?.policy.navigation.browserNavigation,
      "prevent"
    );
    const labelCases: Array<{
      suffix: number; toolbar?: string; navigation?: string; header?: string;
      shortLabels: Array<string | undefined>;
    }> = [
      { suffix: 40, toolbar: "label", shortLabels: ["1", "2"] },
      { suffix: 41, toolbar: "hidden", shortLabels: ["1", "2"] },
      { suffix: 52, toolbar: "label_short", shortLabels: ["A1", "A2"] },
      { suffix: 53, toolbar: "label_short", shortLabels: [undefined, "A2"] },
      { suffix: 54, navigation: "label_short", shortLabels: ["A1", "A2"] },
      { suffix: 55, header: "unit_short", shortLabels: ["A1", "A2"] },
      { suffix: 56, header: "unit_short", shortLabels: [undefined, "A2"] }
    ];
    for (const labelCase of labelCases) {
      const booklet = runtimeSnapshot.bookletEntries.find(entry => entry.bookletKey === `Cy-Bklt_BkltConfig-${labelCase.suffix}`);
      assert.ok(booklet);
      assert.deepEqual(booklet.unitEntries.map(unit => unit.shortLabel), labelCase.shortLabels);
      if (labelCase.toolbar) assert.equal(booklet.policy.display.toolbarUnitLabel, labelCase.toolbar);
      if (labelCase.navigation) assert.equal(booklet.policy.navigation.unitLabel, labelCase.navigation);
      if (labelCase.header) assert.equal(booklet.policy.display.headerContent, labelCase.header);
    }
    assert.deepEqual(runtimeSnapshot.playerEntries, [
      { playerKey: expectation.player.playerKey, html: playerDocument }
    ]);
    assert.equal(
      (
        await requestJsonAt(
          isolated.baseUrl,
          `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/content-releases/${contentReleaseId}/activate`,
          { method: "POST", body: { activatedByActorId: "current-booklet-config-gate" } }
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
      rosterImport.body.items.map(participant => [participant.loginKey, participant])
    );
    for (let suffix = 1; suffix <= expectation.roster.participantCount; suffix += 1) {
      const loginKey = `${expectation.roster.loginPrefix}${suffix}`;
      const participant = rosterByLoginKey.get(loginKey);
      assert.ok(participant, loginKey);
      assert.equal(participant.loginKey, `${expectation.roster.loginPrefix}${suffix}`);
      assert.equal(participant.groupKey, expectation.roster.groupKey);
      assert.equal(participant.executionMode, expectation.roster.executionMode);
      assert.equal(participant.bookletKey, `Cy-Bklt_BkltConfig-${suffix}`);
      assert.equal(participant.passwordRequired, true);
      assert.deepEqual(participant.validationWarnings, []);
    }

    for (const suffix of [1, 27, 51, 52, 53, 54, 55, 56]) {
      const loginKey = `${expectation.roster.loginPrefix}${suffix}`;
      const bookletKey = `Cy-Bklt_BkltConfig-${suffix}`;
      const signIn = await requestJsonAt<{
        participantSession: {
          participantSessionId: string;
          executionMode?: string;
        };
        booklets: Array<{ bookletKey: string }>;
      }>(isolated.baseUrl, "/api/v1/participant/auth/sign-in", {
        method: "POST",
        body: {
          tenantKey,
          workspaceKey,
          loginKey,
          password: expectation.roster.password
        }
      });
      assert.equal(signIn.status, 200);
      assert.equal(
        signIn.body.participantSession.executionMode,
        expectation.roster.executionMode
      );
      assert.deepEqual(
        signIn.body.booklets.map(booklet => booklet.bookletKey),
        [bookletKey]
      );
      const resumed = await requestJsonAt<{ testRun: { bookletKey: string } }>(
        isolated.baseUrl,
        `/api/v1/participant/sessions/${signIn.body.participantSession.participantSessionId}/resume`,
        { method: "POST", body: { bookletKey } }
      );
      assert.equal(resumed.status, 200);
      assert.equal(resumed.body.testRun.bookletKey, bookletKey);
    }
  } finally {
    await closeServer(isolated.server);
  }
}
