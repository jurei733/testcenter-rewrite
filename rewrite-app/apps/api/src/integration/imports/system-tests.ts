import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { originalTestcenterCorpusRoot, readBrotliBase64Fixture } from "../fixtures/corpus.js";
import { createZipBase64 } from "../fixtures/zip.js";
import type { IntegrationHttp } from "../http.js";

export async function checkStarsGraph(
  { requestJson }: Pick<IntegrationHttp, "requestJson">
): Promise<void> {
  type PinnedFixture = {
    fixture: string;
    sha256: string;
  };
  type CurrentStarsPackage = {
    player: PinnedFixture & {
      playerKey: string;
      playerModuleVersion: string;
      playerApiVersion: string;
    };
    unit: PinnedFixture & { unitKey: string };
    definition: PinnedFixture;
    metadata: PinnedFixture;
    booklet: PinnedFixture & {
      bookletKey: string;
      unitKey: string;
      unitCount: number;
      aliases: string[];
    };
    roster: PinnedFixture & {
      groupKey: string;
      participantLogins: Array<[loginKey: string, executionMode: string]>;
    };
  };
  const corpus = JSON.parse(
    readFileSync(resolve(originalTestcenterCorpusRoot, "corpus.json"), "utf8")
  ) as { currentOriginalStarsPackage: CurrentStarsPackage };
  const stars = corpus.currentOriginalStarsPackage;
  const playerDocument = readBrotliBase64Fixture(
    resolve(originalTestcenterCorpusRoot, stars.player.fixture)
  );
  const definitionDocument = Buffer.from(
    readFileSync(
      resolve(originalTestcenterCorpusRoot, stars.definition.fixture),
      "utf8"
    ).trim(),
    "base64"
  );
  const metadataDocument = Buffer.from(
    readFileSync(
      resolve(originalTestcenterCorpusRoot, stars.metadata.fixture),
      "utf8"
    ).trim(),
    "base64"
  );
  const unitDocument = readFileSync(
    resolve(originalTestcenterCorpusRoot, stars.unit.fixture)
  );
  const bookletDocument = readFileSync(
    resolve(originalTestcenterCorpusRoot, stars.booklet.fixture)
  );
  const rosterDocument = readFileSync(
    resolve(originalTestcenterCorpusRoot, stars.roster.fixture)
  );
  for (const [document, fixture] of [
    [playerDocument, stars.player],
    [definitionDocument, stars.definition],
    [metadataDocument, stars.metadata],
    [unitDocument, stars.unit],
    [bookletDocument, stars.booklet],
    [rosterDocument, stars.roster]
  ] as const) {
    assert.equal(
      createHash("sha256").update(document).digest("hex"),
      fixture.sha256
    );
  }

  const zipPayload = createZipBase64([
    {
      fileName: "export/imsmanifest.xml",
      content: `
        <manifest>
          <resources>
            <resource identifier="${stars.booklet.bookletKey}" href="booklets/CY_Bklt_Stars.xml" />
            <resource identifier="${stars.unit.unitKey}" href="units/CY-StarsUnit-001.xml" />
            <resource identifier="${stars.unit.unitKey}.voud" href="units/CY-StarsUnit-001.voud" />
            <resource identifier="${stars.unit.unitKey}.vomd" href="units/CY-StarsUnit-001.vomd" />
            <resource identifier="${stars.player.playerKey}" href="players/iqb-player-stars-0.6.40.html" />
          </resources>
        </manifest>
      `
    },
    {
      fileName: "export/booklets/CY_Bklt_Stars.xml",
      content: bookletDocument.toString("utf8")
    },
    {
      fileName: "export/units/CY-StarsUnit-001.xml",
      content: unitDocument.toString("utf8")
    },
    {
      fileName: "export/units/CY-StarsUnit-001.voud",
      content: definitionDocument.toString("utf8")
    },
    {
      fileName: "export/units/CY-StarsUnit-001.vomd",
      content: metadataDocument.toString("utf8")
    },
    {
      fileName: "export/players/iqb-player-stars-0.6.40.html",
      content: playerDocument
    }
  ]);
  const tenantKey = "integration-tenant-current-original-stars";
  const workspaceKey = "integration-workspace-current-original-stars";
  await requestJson("/api/v1/platform/tenants", {
    method: "POST",
    body: { tenantKey, displayName: tenantKey }
  });
  await requestJson(`/api/v1/tenants/${tenantKey}/workspaces`, {
    method: "POST",
    body: { workspaceKey, displayName: workspaceKey }
  });
  const workspaceUrl =
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}`;
  const sourcePackage = await requestJson<{
    sourcePackage: { sourcePackageId: string };
  }>(`${workspaceUrl}/source-packages`, {
    method: "POST",
    body: {
      fileName: "current-original-stars.zip",
      mediaType: "application/zip",
      sourceDocument: `data:application/zip;base64,${zipPayload}`
    }
  });
  const importResult = await requestJson<{
    importJob: {
      status: string;
      diagnostics: Array<{ severity: string; code: string }>;
    };
    stagedContentRelease: { contentReleaseId: string } | null;
  }>(`${workspaceUrl}/import-jobs`, {
    method: "POST",
    body: { sourcePackageId: sourcePackage.body.sourcePackage.sourcePackageId }
  });
  assert.equal(importResult.status, 201);
  assert.equal(
    importResult.body.importJob.status,
    "completed",
    JSON.stringify(importResult.body.importJob.diagnostics)
  );
  assert.equal(
    importResult.body.importJob.diagnostics.some(
      diagnostic => diagnostic.severity === "error"
    ),
    false,
    JSON.stringify(importResult.body.importJob.diagnostics)
  );
  const contentReleaseId =
    importResult.body.stagedContentRelease?.contentReleaseId;
  assert.ok(contentReleaseId);

  const releaseDetail = await requestJson<{
    contentReleaseDetail: {
      contentRelease: {
        runtimeSnapshot: {
          bookletEntries: Array<{
            bookletKey: string;
            unitEntries: Array<{
              unitKey: string;
              originalUnitId?: string;
              displayLabel: string;
              playerKey?: string;
              unitDefinition?: string;
            }>;
          }>;
          playerEntries?: Array<{ playerKey: string; html: string }>;
        };
      };
    };
  }>(`${workspaceUrl}/content-releases/${contentReleaseId}`);
  const snapshot =
    releaseDetail.body.contentReleaseDetail.contentRelease.runtimeSnapshot;
  const booklet = snapshot.bookletEntries.find(
    entry => entry.bookletKey === stars.booklet.bookletKey
  );
  assert.ok(booklet);
  assert.equal(booklet.unitEntries.length, stars.booklet.unitCount);
  assert.deepEqual(
    booklet.unitEntries.map(unit => unit.unitKey),
    stars.booklet.aliases
  );
  assert.ok(
    booklet.unitEntries.every(
      unit =>
        unit.originalUnitId === stars.booklet.unitKey &&
        unit.playerKey === stars.player.playerKey &&
        unit.unitDefinition === definitionDocument.toString("utf8").trim()
    )
  );
  assert.equal(snapshot.playerEntries?.[0]?.playerKey, stars.player.playerKey);
  assert.match(snapshot.playerEntries?.[0]?.html ?? "", /"version"\s*:\s*"0\.6\.40"/);

  const activation = await requestJson(
    `${workspaceUrl}/content-releases/${contentReleaseId}/activate`,
    { method: "POST", body: {} }
  );
  assert.equal(activation.status, 200);
  const rosterImport = await requestJson<{
    items: Array<{
      loginKey: string;
      groupKey: string;
      groupLabel?: string | null;
      bookletKey: string | null;
      executionMode?: string;
      passwordRequired: boolean;
      viewSettings?: {
        theme?: string;
        codeInput?: { type: string; length?: number };
      };
      validationWarnings: Array<{ code: string }>;
    }>;
  }>(`${workspaceUrl}/participant-roster`, {
    method: "POST",
    body: { rosterText: rosterDocument.toString("utf8") }
  });
  assert.equal(rosterImport.status, 201, JSON.stringify(rosterImport.body));
  assert.deepEqual(
    rosterImport.body.items.map(item => [item.loginKey, item.executionMode]),
    stars.roster.participantLogins
  );
  assert.ok(
    rosterImport.body.items.every(
      item =>
        item.groupKey === stars.roster.groupKey &&
        item.bookletKey === stars.booklet.bookletKey &&
        item.passwordRequired &&
        item.viewSettings?.theme === "Primar" &&
        item.viewSettings.codeInput?.type === "keypad-symbols-alt" &&
        item.viewSettings.codeInput.length === 3 &&
        item.validationWarnings.length === 0
    )
  );

  const signIn = await requestJson<{
    participantSession: {
      participantSessionId: string;
      executionMode?: string;
    };
    participantRosterEntry: {
      viewSettings?: {
        theme?: string;
        codeInput?: { type: string; length?: number };
      };
    };
  }>("/api/v1/participant/auth/sign-in", {
    method: "POST",
    body: {
      tenantKey,
      workspaceKey,
      loginKey: "stars-3",
      password: "123"
    }
  });
  assert.equal(signIn.status, 200);
  assert.equal(signIn.body.participantSession.executionMode, "run-hot-return");
  assert.deepEqual(signIn.body.participantRosterEntry.viewSettings, {
    theme: "Primar",
    codeInput: { type: "keypad-symbols-alt", length: 3 }
  });
  const participantSessionId =
    signIn.body.participantSession.participantSessionId;
  const resume = await requestJson<{
    testRun: { currentUnitKey: string | null; executionMode?: string };
  }>(`/api/v1/participant/sessions/${participantSessionId}/resume`, {
    method: "POST",
    body: { bookletKey: stars.booklet.bookletKey }
  });
  assert.equal(resume.status, 200);
  assert.equal(resume.body.testRun.currentUnitKey, "1");
  assert.equal(resume.body.testRun.executionMode, "run-hot-return");
  const currentState = await requestJson<{
    currentRunState: {
      currentUnit?: {
        unitKey: string;
        player?: { playerKey: string; moduleVersion?: string } | null;
      };
    };
  }>(`/api/v1/participant/sessions/${participantSessionId}/current-state`);
  assert.equal(currentState.body.currentRunState.currentUnit?.unitKey, "1");
  assert.equal(
    currentState.body.currentRunState.currentUnit?.player?.playerKey,
    stars.player.playerKey
  );
}

export async function checkSpeedtestGraph(
  { requestJson }: Pick<IntegrationHttp, "requestJson">
): Promise<void> {
  type PinnedFixture = {
    fixture: string;
    encoding?: "base64" | "brotli-base64";
    sha256: string;
  };
  type CurrentSpeedPackage = {
    player: PinnedFixture & {
      playerKey: string;
      playerModuleVersion: string;
      playerApiVersion: string;
    };
    units: Array<
      PinnedFixture & {
        unitKey: string;
        definitionFixture: string;
        definitionEncoding: "base64" | "brotli-base64";
        definitionSha256: string;
      }
    >;
    booklet: PinnedFixture & {
      bookletKey: string;
      unitKeys: string[];
      originalUnitIds: string[];
      testletIds: string[];
      timedUnitKeys: string[];
      timeMaxMinutes: number;
      timeMaxLeave: "confirm";
    };
    roster: PinnedFixture & {
      groupKey: string;
      participantLogins: Array<[loginKey: string, executionMode: string]>;
    };
  };
  const corpus = JSON.parse(
    readFileSync(resolve(originalTestcenterCorpusRoot, "corpus.json"), "utf8")
  ) as { currentOriginalSpeedPackage: CurrentSpeedPackage };
  const speed = corpus.currentOriginalSpeedPackage;
  const readPinnedFixture = (fixture: PinnedFixture): Buffer => {
    if (fixture.encoding === "brotli-base64") {
      return Buffer.from(
        readBrotliBase64Fixture(
          resolve(originalTestcenterCorpusRoot, fixture.fixture)
        ),
        "utf8"
      );
    }
    const document = readFileSync(
      resolve(originalTestcenterCorpusRoot, fixture.fixture)
    );
    return fixture.encoding === "base64"
      ? Buffer.from(document.toString("utf8").trim(), "base64")
      : document;
  };
  const playerDocument = readPinnedFixture(speed.player);
  const unitDocuments = speed.units.map(unit => readPinnedFixture(unit));
  const definitionDocuments = speed.units.map(unit =>
    readPinnedFixture({
      fixture: unit.definitionFixture,
      encoding: unit.definitionEncoding,
      sha256: unit.definitionSha256
    })
  );
  const bookletDocument = readPinnedFixture(speed.booklet);
  const rosterDocument = readPinnedFixture(speed.roster);
  for (const [document, fixture] of [
    [playerDocument, speed.player],
    ...unitDocuments.map((document, index) => [document, speed.units[index]] as const),
    [bookletDocument, speed.booklet],
    [rosterDocument, speed.roster]
  ] as const) {
    assert.equal(
      createHash("sha256").update(document).digest("hex"),
      fixture.sha256
    );
  }
  for (const [definitionDocument, unit] of definitionDocuments.map(
    (document, index) => [document, speed.units[index]] as const
  )) {
    assert.equal(
      createHash("sha256").update(definitionDocument).digest("hex"),
      unit.definitionSha256
    );
  }

  const zipPayload = createZipBase64([
    {
      fileName: "export/imsmanifest.xml",
      content: `
        <manifest>
          <resources>
            <resource identifier="${speed.booklet.bookletKey}" href="booklets/CY_Bklt_Speed.xml" />
            <resource identifier="${speed.units[0]?.unitKey}" href="units/CY-SpeedUnit-001.xml" />
            <resource identifier="${speed.units[0]?.unitKey}.voud" href="units/CY-SpeedUnit-001.voud" />
            <resource identifier="${speed.units[1]?.unitKey}" href="units/CY-SpeedUnit-002.xml" />
            <resource identifier="${speed.units[1]?.unitKey}.voud" href="units/CY-SpeedUnit-002.voud" />
            <resource identifier="${speed.player.playerKey}" href="players/iqb-player-speedtest-9.9.99-cypress.html" />
          </resources>
        </manifest>
      `
    },
    {
      fileName: "export/booklets/CY_Bklt_Speed.xml",
      content: bookletDocument.toString("utf8")
    },
    {
      fileName: "export/units/CY-SpeedUnit-001.xml",
      content: unitDocuments[0]?.toString("utf8") ?? ""
    },
    {
      fileName: "export/units/CY-SpeedUnit-001.voud",
      content: definitionDocuments[0]?.toString("utf8") ?? ""
    },
    {
      fileName: "export/units/CY-SpeedUnit-002.xml",
      content: unitDocuments[1]?.toString("utf8") ?? ""
    },
    {
      fileName: "export/units/CY-SpeedUnit-002.voud",
      content: definitionDocuments[1]?.toString("utf8") ?? ""
    },
    {
      fileName: "export/players/iqb-player-speedtest-9.9.99-cypress.html",
      content: playerDocument
    }
  ]);
  const tenantKey = "integration-tenant-current-original-speed";
  const workspaceKey = "integration-workspace-current-original-speed";
  await requestJson("/api/v1/platform/tenants", {
    method: "POST",
    body: { tenantKey, displayName: tenantKey }
  });
  await requestJson(`/api/v1/tenants/${tenantKey}/workspaces`, {
    method: "POST",
    body: { workspaceKey, displayName: workspaceKey }
  });
  const workspaceUrl =
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}`;
  const sourcePackage = await requestJson<{
    sourcePackage: { sourcePackageId: string };
  }>(`${workspaceUrl}/source-packages`, {
    method: "POST",
    body: {
      fileName: "current-original-speed.zip",
      mediaType: "application/zip",
      sourceDocument: `data:application/zip;base64,${zipPayload}`
    }
  });
  const importResult = await requestJson<{
    importJob: {
      status: string;
      diagnostics: Array<{ severity: string; code: string }>;
    };
    stagedContentRelease: { contentReleaseId: string } | null;
  }>(`${workspaceUrl}/import-jobs`, {
    method: "POST",
    body: { sourcePackageId: sourcePackage.body.sourcePackage.sourcePackageId }
  });
  assert.equal(importResult.status, 201);
  assert.equal(
    importResult.body.importJob.status,
    "completed",
    JSON.stringify(importResult.body.importJob.diagnostics)
  );
  assert.equal(
    importResult.body.importJob.diagnostics.some(
      diagnostic => diagnostic.severity === "error"
    ),
    false,
    JSON.stringify(importResult.body.importJob.diagnostics)
  );
  const contentReleaseId =
    importResult.body.stagedContentRelease?.contentReleaseId;
  assert.ok(contentReleaseId);

  const releaseDetail = await requestJson<{
    contentReleaseDetail: {
      contentRelease: {
        runtimeSnapshot: {
          bookletEntries: Array<{
            bookletKey: string;
            testletEntries?: Array<Record<string, unknown>>;
            unitEntries: Array<{
              unitKey: string;
              originalUnitId?: string;
              testletPath?: string[];
              playerKey?: string;
              unitDefinition?: string;
            }>;
          }>;
          playerEntries?: Array<{
            playerKey: string;
            moduleVersion?: string;
            apiVersion?: string;
            html: string;
          }>;
        };
      };
    };
  }>(`${workspaceUrl}/content-releases/${contentReleaseId}`);
  const snapshot =
    releaseDetail.body.contentReleaseDetail.contentRelease.runtimeSnapshot;
  const booklet = snapshot.bookletEntries.find(
    entry => entry.bookletKey === speed.booklet.bookletKey
  );
  assert.ok(booklet);
  assert.deepEqual(
    booklet.unitEntries.map(unit => unit.unitKey),
    speed.booklet.unitKeys
  );
  assert.deepEqual(
    booklet.unitEntries.map(unit => unit.originalUnitId ?? unit.unitKey),
    speed.booklet.originalUnitIds
  );
  assert.deepEqual(
    booklet.unitEntries.map(unit => unit.testletPath ?? []),
    [
      [],
      [speed.booklet.testletIds[0]],
      [],
      [speed.booklet.testletIds[1]],
      [],
      [speed.booklet.testletIds[2]],
      []
    ]
  );
  assert.deepEqual(
    booklet.testletEntries,
    speed.booklet.testletIds.map(testletKey => ({
      testletKey,
      displayLabel: "First Block",
      parentTestletKey: null,
      restrictions: {
        timeMax: {
          minutes: speed.booklet.timeMaxMinutes,
          leave: speed.booklet.timeMaxLeave
        }
      }
    }))
  );
  assert.ok(
    booklet.unitEntries.every(unit => unit.playerKey === speed.player.playerKey)
  );
  assert.deepEqual(
    booklet.unitEntries.map(unit => unit.unitDefinition),
    [
      definitionDocuments[1]?.toString("utf8"),
      definitionDocuments[0]?.toString("utf8"),
      definitionDocuments[1]?.toString("utf8"),
      definitionDocuments[0]?.toString("utf8"),
      definitionDocuments[1]?.toString("utf8"),
      definitionDocuments[0]?.toString("utf8"),
      definitionDocuments[1]?.toString("utf8")
    ].map(definition => definition?.trim())
  );
  const player = snapshot.playerEntries?.find(
    entry => entry.playerKey === speed.player.playerKey
  );
  assert.equal(player?.playerKey, speed.player.playerKey);
  assert.match(player?.html ?? "", /"version"\s*:\s*"9\.9\.99-cypress"/);

  const activation = await requestJson(
    `${workspaceUrl}/content-releases/${contentReleaseId}/activate`,
    { method: "POST", body: {} }
  );
  assert.equal(activation.status, 200);
  const rosterImport = await requestJson<{
    items: Array<{
      loginKey: string;
      groupKey: string;
      bookletKey: string | null;
      executionMode?: string;
      passwordRequired: boolean;
      validationWarnings: Array<{ code: string }>;
    }>;
  }>(`${workspaceUrl}/participant-roster`, {
    method: "POST",
    body: { rosterText: rosterDocument.toString("utf8") }
  });
  assert.equal(rosterImport.status, 201, JSON.stringify(rosterImport.body));
  assert.deepEqual(
    rosterImport.body.items.map(item => [item.loginKey, item.executionMode]),
    speed.roster.participantLogins
  );
  assert.ok(
    rosterImport.body.items.every(
      item =>
        item.groupKey === speed.roster.groupKey &&
        item.bookletKey === speed.booklet.bookletKey &&
        item.passwordRequired &&
        item.validationWarnings.length === 0
    )
  );

  const signIn = await requestJson<{
    participantSession: {
      participantSessionId: string;
      executionMode?: string;
    };
  }>("/api/v1/participant/auth/sign-in", {
    method: "POST",
    body: {
      tenantKey,
      workspaceKey,
      loginKey: "speed-1",
      password: "123"
    }
  });
  assert.equal(signIn.status, 200);
  assert.equal(signIn.body.participantSession.executionMode, "run-hot-restart");
  const participantSessionId =
    signIn.body.participantSession.participantSessionId;
  const resume = await requestJson<{
    testRun: { currentUnitKey: string | null; executionMode?: string };
  }>(`/api/v1/participant/sessions/${participantSessionId}/resume`, {
    method: "POST",
    body: { bookletKey: speed.booklet.bookletKey }
  });
  assert.equal(resume.status, 200);
  assert.equal(resume.body.testRun.currentUnitKey, speed.booklet.unitKeys[0]);
  assert.equal(resume.body.testRun.executionMode, "run-hot-restart");
  const currentState = await requestJson<{
    currentRunState: {
      currentUnit?: {
        unitKey: string;
        player?: { playerKey: string; moduleVersion?: string } | null;
      };
    };
  }>(`/api/v1/participant/sessions/${participantSessionId}/current-state`);
  assert.equal(
    currentState.body.currentRunState.currentUnit?.unitKey,
    speed.booklet.unitKeys[0]
  );
  assert.equal(
    currentState.body.currentRunState.currentUnit?.player?.playerKey,
    speed.player.playerKey
  );
}

export async function checkDanDefinitionReferences(
  { requestJson }: Pick<IntegrationHttp, "requestJson">
): Promise<void> {
  type LegacyTestbedPackage = {
    playerFixture: string;
    playerKey: string;
    playerModuleVersion: string;
    playerApiVersion: string;
    playerSourceUrl: string;
    playerSha256: string;
    unitFixture: string;
    unitSourceUrl: string;
    unitSha256: string;
  };
  type DanFamilyPackage = {
    family: string;
    definitionFixture: string;
    definitionSourceUrl: string;
    definitionSha256: string;
    legacyTestbedPackage?: LegacyTestbedPackage;
  };
  const corpus = JSON.parse(
    readFileSync(resolve(originalTestcenterCorpusRoot, "corpus.json"), "utf8")
  ) as { veronaPlayerFamilyPackages: DanFamilyPackage[] };
  const dan = corpus.veronaPlayerFamilyPackages.find(
    playerPackage => playerPackage.family === "DAN visual assessment"
  );
  assert.ok(dan);
  const legacy = dan.legacyTestbedPackage;
  assert.ok(legacy);
  const playerDocument = readBrotliBase64Fixture(
    resolve(originalTestcenterCorpusRoot, legacy.playerFixture)
  );
  const unitDocument = readFileSync(
    resolve(originalTestcenterCorpusRoot, legacy.unitFixture)
  );
  const definitionBuffer = Buffer.from(
    readFileSync(
      resolve(originalTestcenterCorpusRoot, dan.definitionFixture),
      "utf8"
    ).trim(),
    "base64"
  );
  assert.equal(
    createHash("sha256").update(playerDocument).digest("hex"),
    legacy.playerSha256,
    legacy.playerSourceUrl
  );
  assert.equal(
    createHash("sha256").update(unitDocument).digest("hex"),
    legacy.unitSha256,
    legacy.unitSourceUrl
  );
  assert.equal(
    createHash("sha256").update(definitionBuffer).digest("hex"),
    dan.definitionSha256,
    dan.definitionSourceUrl
  );

  const bookletKey = "BOOKLET.OFFICIAL.DAN-TESTBED";
  const unitKey = "G231mm";
  const zipPayload = createZipBase64([
    {
      fileName: "export/imsmanifest.xml",
      content: `
        <manifest>
          <resources>
            <resource identifier="${bookletKey}" href="booklets/Booklet.xml" />
            <resource identifier="${unitKey}" href="units/G231mm.xml" />
            <resource identifier="${legacy.playerKey}" href="players/IQBVisualUnitPlayerV2.99.2.html" />
          </resources>
        </manifest>
      `
    },
    {
      fileName: "export/booklets/Booklet.xml",
      content: `
        <Booklet>
          <Metadata><Id>${bookletKey}</Id><Label>Historical DAN Testbed</Label></Metadata>
          <Units><Unit id="${unitKey}" label="Sprachliche Mittel MM" /></Units>
        </Booklet>
      `
    },
    {
      fileName: "export/units/G231mm.xml",
      content: unitDocument.toString("utf8")
    },
    {
      fileName: "export/units/G231mm.voud",
      content: definitionBuffer.toString("utf8")
    },
    {
      fileName: "export/players/IQBVisualUnitPlayerV2.99.2.html",
      content: playerDocument
    }
  ]);
  const tenantKey = "integration-tenant-historical-dan-testbed";
  const workspaceKey = "integration-workspace-historical-dan-testbed";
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
      fileName: "historical-dan-testbed.zip",
      mediaType: "application/zip",
      sourceDocument: `data:application/zip;base64,${zipPayload}`
    }
  });
  const importResult = await requestJson<{
    importJob: {
      status: string;
      diagnostics: Array<{ severity: string; code: string }>;
    };
    stagedContentRelease: { contentReleaseId: string } | null;
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/import-jobs`, {
    method: "POST",
    body: { sourcePackageId: sourcePackage.body.sourcePackage.sourcePackageId }
  });
  assert.equal(importResult.status, 201);
  assert.equal(
    importResult.body.importJob.status,
    "completed",
    JSON.stringify(importResult.body.importJob.diagnostics)
  );
  assert.ok(importResult.body.stagedContentRelease?.contentReleaseId);
  assert.equal(
    importResult.body.importJob.diagnostics.some(
      diagnostic => diagnostic.severity === "error"
    ),
    false,
    JSON.stringify(importResult.body.importJob.diagnostics)
  );
  assert.equal(
    importResult.body.importJob.diagnostics.some(
      diagnostic =>
        diagnostic.code === "source_document_player_metadata_missing" &&
        diagnostic.severity === "warning"
    ),
    true,
    JSON.stringify(importResult.body.importJob.diagnostics)
  );

  const contentReleaseId = importResult.body.stagedContentRelease?.contentReleaseId;
  assert.ok(contentReleaseId);
  const releaseDetail = await requestJson<{
    contentReleaseDetail: {
      contentRelease: {
        runtimeSnapshot: {
          bookletEntries: Array<{
            bookletKey: string;
            unitEntries: Array<{
              unitKey: string;
              playerKey?: string;
              unitDefinition?: string;
            }>;
          }>;
          playerEntries?: Array<{ playerKey: string }>;
        };
      };
    };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/content-releases/${contentReleaseId}`
  );
  const snapshot =
    releaseDetail.body.contentReleaseDetail.contentRelease.runtimeSnapshot;
  const importedUnit = snapshot.bookletEntries
    .find(booklet => booklet.bookletKey === bookletKey)
    ?.unitEntries.find(unit => unit.unitKey === unitKey);
  assert.equal(importedUnit?.playerKey, legacy.playerKey);
  assert.equal(importedUnit?.unitDefinition, definitionBuffer.toString("utf8"));
  assert.equal(snapshot.playerEntries?.[0]?.playerKey, legacy.playerKey);
}

export async function checkLooseDanGraph(
  { requestJson }: Pick<IntegrationHttp, "requestJson">
): Promise<void> {
  type HistoricalDanPackage = {
    family: string;
    definitionFixture: string;
    legacyTestbedPackage?: {
      playerFixture: string;
      playerKey: string;
      unitFixture: string;
    };
  };
  const corpus = JSON.parse(
    readFileSync(resolve(originalTestcenterCorpusRoot, "corpus.json"), "utf8")
  ) as { veronaPlayerFamilyPackages: HistoricalDanPackage[] };
  const dan = corpus.veronaPlayerFamilyPackages.find(
    playerPackage => playerPackage.family === "DAN visual assessment"
  );
  assert.ok(dan?.legacyTestbedPackage);
  const legacy = dan.legacyTestbedPackage;
  const bookletKey = "BOOKLET.LOOSE.DAN-TESTBED";
  const unitKey = "G231mm";
  const tenantKey = "integration-tenant-loose-historical-dan";
  const workspaceKey = "integration-workspace-loose-historical-dan";
  await requestJson("/api/v1/platform/tenants", {
    method: "POST",
    body: { tenantKey, displayName: tenantKey }
  });
  await requestJson(`/api/v1/tenants/${tenantKey}/workspaces`, {
    method: "POST",
    body: { workspaceKey, displayName: workspaceKey }
  });

  const files = [
    {
      fileName: "Booklet.xml",
      mediaType: "application/xml",
      sourceDocument: `
        <Booklet>
          <Metadata><Id>${bookletKey}</Id><Label>Loose historical DAN</Label></Metadata>
          <Units><Unit id="${unitKey}" label="Sprachliche Mittel MM" /></Units>
        </Booklet>
      `
    },
    {
      fileName: "G231mm.xml",
      mediaType: "application/xml",
      sourceDocument: readFileSync(
        resolve(originalTestcenterCorpusRoot, legacy.unitFixture),
        "utf8"
      )
    },
    {
      fileName: "G231mm.voud",
      mediaType: "application/json",
      sourceDocument: Buffer.from(
        readFileSync(
          resolve(originalTestcenterCorpusRoot, dan.definitionFixture),
          "utf8"
        ).trim(),
        "base64"
      ).toString("utf8")
    },
    {
      fileName: "IQBVisualUnitPlayerV2.99.2.html",
      mediaType: "text/html",
      sourceDocument: readBrotliBase64Fixture(
        resolve(originalTestcenterCorpusRoot, legacy.playerFixture)
      )
    }
  ];
  const sourcePackages: Array<{ sourcePackageId: string }> = [];
  for (const file of files) {
    const upload = await requestJson<{
      sourcePackage: { sourcePackageId: string };
    }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages`, {
      method: "POST",
      body: file
    });
    assert.equal(upload.status, 201);
    sourcePackages.push(upload.body.sourcePackage);
  }

  const automaticImport = await requestJson<{
    importJob: {
      sourcePackageId: string;
      status: string;
      diagnostics: Array<{ severity: string; code: string }>;
    };
    stagedContentRelease: { contentReleaseId: string } | null;
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/import-jobs`, {
    method: "POST",
    body: { sourcePackageId: sourcePackages[0]!.sourcePackageId }
  });
  assert.equal(automaticImport.status, 201);
  assert.equal(
    automaticImport.body.importJob.status,
    "completed",
    JSON.stringify(automaticImport.body.importJob.diagnostics)
  );
  assert.equal(
    automaticImport.body.importJob.diagnostics.some(
      diagnostic => diagnostic.severity === "error"
    ),
    false,
    JSON.stringify(automaticImport.body.importJob.diagnostics)
  );
  assert.notEqual(
    automaticImport.body.importJob.sourcePackageId,
    sourcePackages[0]!.sourcePackageId
  );
  const contentReleaseId =
    automaticImport.body.stagedContentRelease?.contentReleaseId;
  assert.ok(contentReleaseId);

  const snapshotDetail = await requestJson<{
    sourcePackageDetail: {
      sourcePackage: { fileName: string; mediaType: string };
      dependencyGraph: { edges: Array<{ relationshipType: string }> };
    };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}` +
      `/source-packages/${automaticImport.body.importJob.sourcePackageId}`
  );
  assert.equal(
    snapshotDetail.body.sourcePackageDetail.sourcePackage.fileName,
    "Booklet.workspace-dependencies.zip"
  );
  assert.equal(
    snapshotDetail.body.sourcePackageDetail.sourcePackage.mediaType,
    "application/zip"
  );
  assert.equal(
    snapshotDetail.body.sourcePackageDetail.dependencyGraph.edges.filter(
      edge => edge.relationshipType === "assembled_from"
    ).length,
    files.length
  );

  const releaseDetail = await requestJson<{
    contentReleaseDetail: {
      contentRelease: {
        runtimeSnapshot: {
          bookletEntries: Array<{
            bookletKey: string;
            unitEntries: Array<{
              unitKey: string;
              playerKey?: string;
              unitDefinition?: string;
            }>;
          }>;
          playerEntries?: Array<{ playerKey: string }>;
        };
      };
    };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}` +
      `/content-releases/${contentReleaseId}`
  );
  const snapshot =
    releaseDetail.body.contentReleaseDetail.contentRelease.runtimeSnapshot;
  const importedUnit = snapshot.bookletEntries
    .find(booklet => booklet.bookletKey === bookletKey)
    ?.unitEntries.find(unit => unit.unitKey === unitKey);
  assert.equal(importedUnit?.playerKey, legacy.playerKey);
  assert.match(importedUnit?.unitDefinition ?? "", /"canvasElement4"/);
  assert.equal(snapshot.playerEntries?.[0]?.playerKey, legacy.playerKey);

  const competingPlayer = await requestJson<{
    sourcePackage: { sourcePackageId: string };
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages`, {
    method: "POST",
    body: {
      ...files[3],
      fileName: "IQBVisualUnitPlayerV2.99.1.html"
    }
  });
  assert.equal(competingPlayer.status, 201);
  const ambiguousImport = await requestJson<{
    importJob: {
      status: string;
      diagnostics: Array<{ code: string; message: string }>;
    };
    stagedContentRelease: null;
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/import-jobs`, {
    method: "POST",
    body: { sourcePackageId: sourcePackages[0]!.sourcePackageId }
  });
  assert.equal(ambiguousImport.status, 201);
  assert.equal(ambiguousImport.body.importJob.status, "failed");
  assert.equal(ambiguousImport.body.stagedContentRelease, null);
  assert.deepEqual(
    ambiguousImport.body.importJob.diagnostics.map(diagnostic => diagnostic.code),
    ["source_document_workspace_dependency_ambiguous"]
  );
  const ambiguousMessage =
    ambiguousImport.body.importJob.diagnostics[0]?.message ?? "";
  assert.match(ambiguousMessage, /IQBVisualUnitPlayerV2\.99\.1\.html/);
  assert.match(ambiguousMessage, /IQBVisualUnitPlayerV2\.99\.2\.html/);
}
