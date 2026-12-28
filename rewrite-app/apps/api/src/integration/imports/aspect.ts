import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { originalTestcenterCorpusRoot, readBrotliBase64Fixture } from "../fixtures/corpus.js";
import { createZipBase64, readStoredZipTextEntries } from "../fixtures/zip.js";
import type { IntegrationHttp } from "../http.js";

export async function checkAspectPlayer(
  { requestJson }: Pick<IntegrationHttp, "requestJson">
): Promise<void> {
  type PlayerUnitPackage = {
    unitKey: string;
    unitFixture: string;
    definitionFixture: string;
    definitionEncoding: "utf8" | "brotli-base64";
    metadataReferenceFixture?: string;
    metadataReferenceEncoding?: "base64";
    metadataReferenceSha256?: string;
    unitSha256: string;
    definitionSha256: string;
  };
  type ImportedPlayerUnit = {
    unitKey: string;
    playerKey?: string;
    unitDefinition?: string;
    unitDefinitionType?: string;
  };
  type PlayerPackage = {
    bookletFixture: string;
    playerFixture: string;
    bookletKey: string;
    playerKey: string;
    playerModuleVersion: string;
    playerApiVersion: string;
    playerSha256: string;
    roster: {
      fixture: string;
      sha256: string;
      groupKey: string;
      participantLoginKeys: string[];
      operationalLoginKeys: string[];
      customTexts: Record<string, string>;
    };
    units: PlayerUnitPackage[];
  };
  const corpus = JSON.parse(
    readFileSync(resolve(originalTestcenterCorpusRoot, "corpus.json"), "utf8")
  ) as { playerPackages: PlayerPackage[] };
  const expectation = corpus.playerPackages[0];
  assert.ok(expectation);
  const bookletDocument = readFileSync(
    resolve(originalTestcenterCorpusRoot, expectation.bookletFixture),
    "utf8"
  );
  const unitPackages = expectation.units.map(unit => {
    const unitDocument = readFileSync(
      resolve(originalTestcenterCorpusRoot, unit.unitFixture),
      "utf8"
    );
    const definitionDocument =
      unit.definitionEncoding === "brotli-base64"
        ? readBrotliBase64Fixture(
            resolve(originalTestcenterCorpusRoot, unit.definitionFixture)
          )
        : readFileSync(
            resolve(originalTestcenterCorpusRoot, unit.definitionFixture),
            "utf8"
          );
    assert.equal(
      createHash("sha256").update(unitDocument.trim()).digest("hex"),
      unit.unitSha256
    );
    assert.equal(
      createHash("sha256").update(definitionDocument.trim()).digest("hex"),
      unit.definitionSha256
    );
    const metadataReferenceDocument = unit.metadataReferenceFixture
      ? Buffer.from(
          readFileSync(
            resolve(
              originalTestcenterCorpusRoot,
              unit.metadataReferenceFixture
            ),
            "utf8"
          ).trim(),
          "base64"
        ).toString("utf8")
      : null;
    if (metadataReferenceDocument !== null) {
      assert.equal(unit.metadataReferenceEncoding, "base64");
      assert.equal(
        createHash("sha256")
          .update(metadataReferenceDocument)
          .digest("hex"),
        unit.metadataReferenceSha256
      );
    }
    return {
      ...unit,
      unitDocument,
      definitionDocument,
      metadataReferenceDocument
    };
  });
  assert.equal(unitPackages.length, 3);
  const playerDocument = readBrotliBase64Fixture(
    resolve(originalTestcenterCorpusRoot, expectation.playerFixture)
  );
  assert.equal(
    createHash("sha256").update(playerDocument).digest("hex"),
    expectation.playerSha256
  );
  assert.match(
    playerDocument,
    new RegExp(`"version"\\s*:\\s*"${expectation.playerModuleVersion}"`)
  );
  assert.match(
    playerDocument,
    new RegExp(`"specVersion"\\s*:\\s*"${expectation.playerApiVersion}"`)
  );

  const zipPayload = createZipBase64(
    [
      {
        fileName: "export/imsmanifest.xml",
        content: `
          <manifest xmlns="http://www.imsglobal.org/xsd/imscp_v1p1">
            <resources>
              <resource identifier="${expectation.bookletKey}" href="booklets/Booklet.xml" />
              ${unitPackages
                .flatMap(unit => [
                  `<resource identifier="${unit.unitKey}" href="units/${unit.unitKey}.xml" />`,
                  `<resource identifier="${unit.unitKey}.voud" href="units/${unit.unitKey}.voud" />`,
                  ...(unit.metadataReferenceDocument === null
                    ? []
                    : [
                        `<resource identifier="${unit.unitKey}.vomd" href="units/${unit.unitKey}.vomd" />`
                      ])
                ])
                .join("\n              ")}
              <resource identifier="${expectation.playerKey}" href="players/iqb-player-aspect-2.12.3.html" />
            </resources>
          </manifest>
        `
      },
      {
        fileName: "export/booklets/Booklet.xml",
        content: bookletDocument
      },
      ...unitPackages.flatMap(unit => [
        {
          fileName: `export/units/${unit.unitKey}.xml`,
          content: unit.unitDocument
        },
        {
          fileName: `export/units/${unit.unitKey}.voud`,
          content: unit.definitionDocument
        },
        ...(unit.metadataReferenceDocument === null
          ? []
          : [
              {
                fileName: `export/units/${unit.unitKey}.vomd`,
                content: unit.metadataReferenceDocument
              }
            ])
      ]),
      {
        fileName: "export/players/iqb-player-aspect-2.12.3.html",
        content: playerDocument
      }
    ],
    { compressionMethod: 8 }
  );
  const tenantKey = "integration-tenant-original-aspect-package";
  const workspaceKey = "integration-workspace-original-aspect-package";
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
      fileName: "original-aspect-player.zip",
      mediaType: "application/zip",
      sourceDocument: `data:application/zip;base64,${zipPayload}`
    }
  });
  assert.equal(sourcePackage.status, 201);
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
    importResult.body.importJob.diagnostics.some(
      diagnostic => diagnostic.severity === "error"
    ),
    false,
    JSON.stringify(importResult.body.importJob.diagnostics)
  );
  assert.equal(importResult.body.importJob.status, "completed");
  const contentReleaseId = importResult.body.stagedContentRelease?.contentReleaseId;
  assert.ok(contentReleaseId);

  const releaseDetail = await requestJson<{
    contentReleaseDetail: {
      contentRelease: {
        runtimeSnapshot: {
          bookletEntries: Array<{
            bookletKey: string;
            unitEntries: ImportedPlayerUnit[];
          }>;
          playerEntries?: Array<{ playerKey: string; html: string }>;
        };
      };
    };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/content-releases/${contentReleaseId}`
  );
  const snapshot =
    releaseDetail.body.contentReleaseDetail.contentRelease.runtimeSnapshot;
  const aspectBooklet = snapshot.bookletEntries.find(
    booklet => booklet.bookletKey === expectation.bookletKey
  );
  assert.ok(aspectBooklet);
  assert.deepEqual(
    aspectBooklet.unitEntries.map(unit => unit.unitKey),
    unitPackages.map(unit => unit.unitKey)
  );
  for (const expectedUnit of unitPackages) {
    const aspectUnit: ImportedPlayerUnit | undefined =
      aspectBooklet.unitEntries.find(
        unit => unit.unitKey === expectedUnit.unitKey
      );
    assert.ok(aspectUnit);
    assert.equal(aspectUnit.playerKey, expectation.playerKey);
    assert.equal(aspectUnit.unitDefinition, expectedUnit.definitionDocument.trim());
    assert.equal(aspectUnit.unitDefinitionType, expectation.playerKey);
  }
  assert.deepEqual(snapshot.playerEntries, [
    { playerKey: expectation.playerKey, html: playerDocument }
  ]);

  const activation = await requestJson(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}` +
      `/content-releases/${contentReleaseId}/activate`,
    { method: "POST", body: {} }
  );
  assert.equal(activation.status, 200);

  const rosterDocument = readFileSync(
    resolve(originalTestcenterCorpusRoot, expectation.roster.fixture),
    "utf8"
  );
  assert.equal(
    createHash("sha256").update(rosterDocument).digest("hex"),
    expectation.roster.sha256
  );
  const rosterImport = await requestJson<{
    items: Array<{
      loginKey: string;
      groupKey: string;
      bookletKey: string | null;
      executionMode?: string;
      passwordRequired: boolean;
      customTexts?: Record<string, string>;
      validationWarnings: Array<{ code: string }>;
    }>;
    operationalLoginCandidates: Array<{
      loginKey: string;
      loginMode: string;
      groupKey: string | null;
      groupLabel?: string | null;
      passwordRequired: boolean;
    }>;
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/participant-roster`,
    {
      method: "POST",
      body: { rosterText: rosterDocument }
    }
  );
  assert.equal(rosterImport.status, 201);
  assert.deepEqual(
    new Set(rosterImport.body.items.map(item => item.loginKey)),
    new Set(expectation.roster.participantLoginKeys)
  );
  for (const item of rosterImport.body.items) {
    assert.equal(item.groupKey, expectation.roster.groupKey);
    assert.equal(item.bookletKey, expectation.bookletKey);
    assert.deepEqual(item.customTexts, expectation.roster.customTexts);
    assert.deepEqual(item.validationWarnings, []);
  }
  const rosterByLoginKey = new Map(
    rosterImport.body.items.map(item => [item.loginKey, item])
  );
  assert.equal(rosterByLoginKey.get("testuser1")?.passwordRequired, false);
  assert.equal(rosterByLoginKey.get("testuser2")?.passwordRequired, true);
  assert.equal(
    rosterByLoginKey.get("testuser-review")?.executionMode,
    "run-review"
  );
  assert.deepEqual(
    rosterImport.body.operationalLoginCandidates.map(
      candidate => candidate.loginKey
    ),
    expectation.roster.operationalLoginKeys
  );
  const operationalLogin = rosterImport.body.operationalLoginCandidates[0];
  assert.equal(operationalLogin?.loginKey, "testuser-monitor");
  assert.equal(operationalLogin?.loginMode, "monitor-group");
  assert.equal(operationalLogin?.groupKey, expectation.roster.groupKey);
  assert.equal(operationalLogin?.passwordRequired, true);

  type AspectSignInResponse = {
    participantSession: {
      participantSessionId: string;
      executionMode?: string;
    };
    participantRosterEntry: {
      customTexts?: Record<string, string>;
    } | null;
  };
  const signIn = (loginKey: string, password?: string) =>
    requestJson<AspectSignInResponse>("/api/v1/participant/auth/sign-in", {
      method: "POST",
      body: {
        tenantKey,
        workspaceKey,
        loginKey,
        ...(password === undefined ? {} : { password })
      }
    });

  const missingPassword = await signIn("testuser2");
  assert.equal(missingPassword.status, 401);
  assert.equal(
    (missingPassword.body as unknown as { error: string }).error,
    "participant_password_invalid"
  );
  const passwordSignIn = await signIn("testuser2", "user123");
  assert.equal(passwordSignIn.status, 200);
  assert.equal(
    passwordSignIn.body.participantSession.executionMode,
    "run-hot-return"
  );

  const passwordlessSignIn = await signIn("testuser1");
  assert.equal(passwordlessSignIn.status, 200);
  assert.deepEqual(
    passwordlessSignIn.body.participantRosterEntry?.customTexts,
    expectation.roster.customTexts
  );
  const participantSessionId =
    passwordlessSignIn.body.participantSession.participantSessionId;
  const resume = await requestJson<{
    testRun: { currentUnitKey: string | null; executionMode?: string };
  }>(`/api/v1/participant/sessions/${participantSessionId}/resume`, {
    method: "POST",
    body: { bookletKey: expectation.bookletKey }
  });
  assert.equal(resume.status, 200);
  assert.equal(resume.body.testRun.currentUnitKey, unitPackages[0]?.unitKey);
  assert.equal(resume.body.testRun.executionMode, "run-hot-return");
  const currentState = await requestJson<{
    currentRunState: {
      currentUnit?: {
        unitKey: string;
        player?: { playerKey: string } | null;
      };
    };
  }>(`/api/v1/participant/sessions/${participantSessionId}/current-state`);
  assert.equal(
    currentState.body.currentRunState.currentUnit?.unitKey,
    unitPackages[0]?.unitKey
  );
  assert.equal(
    currentState.body.currentRunState.currentUnit?.player?.playerKey,
    expectation.playerKey
  );

  const reviewSignIn = await signIn("testuser-review", "user123");
  assert.equal(reviewSignIn.status, 200);
  assert.equal(reviewSignIn.body.participantSession.executionMode, "run-review");
}

export async function checkAspectBooklets(
  { requestJson }: Pick<IntegrationHttp, "requestJson">
): Promise<void> {
  type CurrentAspectPackage = {
    booklets: Array<{
      fixture: string;
      bookletKey: string;
      unitKeys: string[];
    }>;
    units: Array<{
      fixture: string;
      unitKey: string;
      definitionFixture: string;
      definitionEncoding: "utf8" | "base64" | "brotli-base64";
      metadataReferenceFixture?: string;
    }>;
    player: { fixture: string; playerKey: string };
    roster: {
      fixture: string;
      groupKey: string;
      participantLoginKeys: string[];
      operationalLoginKeys: string[];
      assignments: Record<string, string[]>;
    };
  };
  const corpus = JSON.parse(
    readFileSync(resolve(originalTestcenterCorpusRoot, "corpus.json"), "utf8")
  ) as { currentOriginalAspectPackage: CurrentAspectPackage };
  const expectation = corpus.currentOriginalAspectPackage;
  const readBase64Fixture = (fixture: string): string =>
    Buffer.from(
      readFileSync(resolve(originalTestcenterCorpusRoot, fixture), "utf8").trim(),
      "base64"
    ).toString("utf8");
  const booklets = expectation.booklets.map(booklet => ({
    ...booklet,
    document: readBase64Fixture(booklet.fixture)
  }));
  const units = expectation.units.map(unit => ({
    ...unit,
    document: readBase64Fixture(unit.fixture),
    definition:
      unit.definitionEncoding === "brotli-base64"
        ? readBrotliBase64Fixture(
            resolve(originalTestcenterCorpusRoot, unit.definitionFixture)
          )
        : unit.definitionEncoding === "base64"
          ? readBase64Fixture(unit.definitionFixture)
          : readFileSync(
              resolve(originalTestcenterCorpusRoot, unit.definitionFixture),
              "utf8"
            ),
    metadataReference: unit.metadataReferenceFixture
      ? Buffer.from(
          readFileSync(
            resolve(originalTestcenterCorpusRoot, unit.metadataReferenceFixture),
            "utf8"
          ).trim(),
          "base64"
        ).toString("utf8")
      : null
  }));
  const playerDocument = readBrotliBase64Fixture(
    resolve(originalTestcenterCorpusRoot, expectation.player.fixture)
  );
  const zipPayload = createZipBase64(
    [
      {
        fileName: "export/imsmanifest.xml",
        content: `
          <manifest xmlns="http://www.imsglobal.org/xsd/imscp_v1p1">
            <resources>
              ${booklets
                .map(
                  booklet =>
                    `<resource identifier="${booklet.bookletKey}" href="booklets/${booklet.bookletKey}.xml" />`
                )
                .join("\n              ")}
              ${units
                .flatMap(unit => [
                  `<resource identifier="${unit.unitKey}" href="units/${unit.unitKey}.xml" />`,
                  `<resource identifier="${unit.unitKey}.voud" href="units/${unit.unitKey}.voud" />`,
                  ...(unit.metadataReference === null
                    ? []
                    : [
                        `<resource identifier="${unit.unitKey}.vomd" href="units/${unit.unitKey}.vomd" />`
                      ])
                ])
                .join("\n              ")}
              <resource identifier="${expectation.player.playerKey}" href="players/iqb-player-aspect-2.12.3.html" />
            </resources>
          </manifest>
        `
      },
      ...booklets.map(booklet => ({
        fileName: `export/booklets/${booklet.bookletKey}.xml`,
        content: booklet.document
      })),
      ...units.flatMap(unit => [
        {
          fileName: `export/units/${unit.unitKey}.xml`,
          content: unit.document
        },
        {
          fileName: `export/units/${unit.unitKey}.voud`,
          content: unit.definition
        },
        ...(unit.metadataReference === null
          ? []
          : [
              {
                fileName: `export/units/${unit.unitKey}.vomd`,
                content: unit.metadataReference
              }
            ])
      ]),
      {
        fileName: "export/players/iqb-player-aspect-2.12.3.html",
        content: playerDocument
      }
    ],
    { compressionMethod: 8 }
  );

  const tenantKey = "integration-tenant-current-original-aspect";
  const workspaceKey = "integration-workspace-current-original-aspect";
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
      fileName: "current-original-aspect.zip",
      mediaType: "application/zip",
      sourceDocument: `data:application/zip;base64,${zipPayload}`
    }
  });
  assert.equal(sourcePackage.status, 201);
  const imported = await requestJson<{
    importJob: {
      status: string;
      diagnostics: Array<{ severity: string; code: string }>;
    };
    stagedContentRelease: { contentReleaseId: string } | null;
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/import-jobs`, {
    method: "POST",
    body: { sourcePackageId: sourcePackage.body.sourcePackage.sourcePackageId }
  });
  assert.equal(
    imported.body.importJob.status,
    "completed",
    JSON.stringify(imported.body.importJob.diagnostics)
  );
  assert.equal(
    imported.body.importJob.diagnostics.some(
      diagnostic => diagnostic.severity === "error"
    ),
    false
  );
  const contentReleaseId = imported.body.stagedContentRelease?.contentReleaseId;
  assert.ok(contentReleaseId);
  const release = await requestJson<{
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
        };
      };
    };
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/content-releases/${contentReleaseId}`);
  const snapshot = release.body.contentReleaseDetail.contentRelease.runtimeSnapshot;
  assert.deepEqual(
    snapshot.bookletEntries.map(booklet => [
      booklet.bookletKey,
      booklet.unitEntries.map(unit => unit.unitKey)
    ]),
    expectation.booklets.map(booklet => [booklet.bookletKey, booklet.unitKeys])
  );
  for (const booklet of snapshot.bookletEntries) {
    assert.ok(
      booklet.unitEntries.every(unit => {
        const expectedUnit = units.find(candidate => candidate.unitKey === unit.unitKey);
        return (
          unit.playerKey === expectation.player.playerKey &&
          unit.unitDefinition === expectedUnit?.definition.trim()
        );
      })
    );
  }
  const activated = await requestJson(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/content-releases/${contentReleaseId}/activate`,
    { method: "POST", body: {} }
  );
  assert.equal(activated.status, 200);

  const rosterDocument = readBase64Fixture(expectation.roster.fixture);
  const roster = await requestJson<{
    items: Array<{
      loginKey: string;
      groupKey: string;
      bookletKeys?: string[];
      viewSettings?: {
        theme?: string;
        codeInput?: { type: string; length: number };
      };
      validationWarnings: unknown[];
    }>;
    operationalLoginCandidates: Array<{ loginKey: string }>;
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/participant-roster`, {
    method: "POST",
    body: { rosterText: rosterDocument }
  });
  assert.equal(roster.status, 201);
  assert.deepEqual(
    roster.body.items.map(entry => entry.loginKey).sort(),
    [...expectation.roster.participantLoginKeys].sort()
  );
  assert.ok(
    roster.body.items.every(
      entry =>
        entry.groupKey === expectation.roster.groupKey &&
        entry.validationWarnings.length === 0
    )
  );
  assert.deepEqual(
    roster.body.operationalLoginCandidates.map(entry => entry.loginKey),
    expectation.roster.operationalLoginKeys
  );
  assert.deepEqual(
    roster.body.items.find(entry => entry.loginKey === "testuser1")?.bookletKeys,
    expectation.roster.assignments.testuser1
  );
  assert.deepEqual(
    roster.body.items.find(entry => entry.loginKey === "testuser2")?.viewSettings,
    { theme: "Sekundar", codeInput: { type: "keypad-symbols-alt", length: 3 } }
  );

  const missingCode = await requestJson<{ error: string }>(
    "/api/v1/participant/auth/sign-in",
    {
      method: "POST",
      body: { tenantKey, workspaceKey, loginKey: "testuser1" }
    }
  );
  assert.equal(missingCode.status, 409);
  assert.equal(missingCode.body.error, "participant_code_required");
  const signedIn = await requestJson<{
    participantSession: { participantSessionId: string; participantCode: string };
    booklets: Array<{ sourceBookletKey: string }>;
  }>("/api/v1/participant/auth/sign-in", {
    method: "POST",
    body: {
      tenantKey,
      workspaceKey,
      loginKey: "testuser1",
      participantCode: "xxx"
    }
  });
  assert.equal(signedIn.status, 200);
  assert.equal(signedIn.body.participantSession.participantCode, "xxx");
  assert.deepEqual(
    signedIn.body.booklets.map(booklet => booklet.sourceBookletKey),
    ["booklet1", "booklet2"]
  );
  const resumed = await requestJson<{
    testRun: { bookletKey: string };
  }>(
    `/api/v1/participant/sessions/${signedIn.body.participantSession.participantSessionId}/resume`,
    { method: "POST", body: { bookletKey: "booklet2" } }
  );
  assert.equal(resumed.status, 200);
  assert.equal(resumed.body.testRun.bookletKey, "booklet2");
  const state = await requestJson<{
    currentRunState: { bookletUnits: Array<{ unitKey: string }> };
  }>(
    `/api/v1/participant/sessions/${signedIn.body.participantSession.participantSessionId}/current-state`
  );
  assert.deepEqual(
    state.body.currentRunState.bookletUnits.map(unit => unit.unitKey),
    expectation.booklets.find(booklet => booklet.bookletKey === "booklet2")?.unitKeys
  );
}

export async function checkLooseAspectMetadata(
  { baseUrl, requestJson }: Pick<IntegrationHttp, "baseUrl" | "requestJson">
): Promise<void> {
  type PlayerUnitPackage = {
    unitKey: string;
    unitFixture: string;
    definitionFixture: string;
    definitionEncoding: "utf8" | "brotli-base64";
    metadataReferenceFixture?: string;
    metadataReferenceEncoding?: "base64";
    metadataReferenceSha256?: string;
  };
  type PlayerPackage = {
    bookletFixture: string;
    playerFixture: string;
    bookletKey: string;
    playerKey: string;
    units: PlayerUnitPackage[];
  };
  const corpus = JSON.parse(
    readFileSync(resolve(originalTestcenterCorpusRoot, "corpus.json"), "utf8")
  ) as { playerPackages: PlayerPackage[] };
  const expectation = corpus.playerPackages[0];
  assert.ok(expectation);

  const readDefinition = (unit: PlayerUnitPackage): string =>
    unit.definitionEncoding === "brotli-base64"
      ? readBrotliBase64Fixture(
          resolve(originalTestcenterCorpusRoot, unit.definitionFixture)
        )
      : readFileSync(
          resolve(originalTestcenterCorpusRoot, unit.definitionFixture),
          "utf8"
        );
  const readMetadataReference = (unit: PlayerUnitPackage): string | null => {
    if (!unit.metadataReferenceFixture) {
      return null;
    }
    const stored = readFileSync(
      resolve(originalTestcenterCorpusRoot, unit.metadataReferenceFixture),
      "utf8"
    );
    const document =
      unit.metadataReferenceEncoding === "base64"
        ? Buffer.from(stored.trim(), "base64")
        : Buffer.from(stored, "utf8");
    assert.equal(
      createHash("sha256").update(document).digest("hex"),
      unit.metadataReferenceSha256
    );
    return document.toString("utf8");
  };
  const files = [
    {
      fileName: "booklet1.xml",
      mediaType: "application/xml",
      sourceDocument: readFileSync(
        resolve(originalTestcenterCorpusRoot, expectation.bookletFixture),
        "utf8"
      )
    },
    ...expectation.units.flatMap(unit => {
      const metadataReference = readMetadataReference(unit);
      return [
        {
          fileName: `${unit.unitKey}.xml`,
          mediaType: "application/xml",
          sourceDocument: readFileSync(
            resolve(originalTestcenterCorpusRoot, unit.unitFixture),
            "utf8"
          )
        },
        {
          fileName: `${unit.unitKey}.voud`,
          mediaType: "application/json",
          sourceDocument: readDefinition(unit)
        },
        ...(metadataReference === null
          ? []
          : [
              {
                fileName: `${unit.unitKey}.vomd`,
                mediaType: "application/json",
                sourceDocument: metadataReference
              }
            ])
      ];
    }),
    {
      fileName: "iqb-player-aspect-2.12.3.html",
      mediaType: "text/html",
      sourceDocument: readBrotliBase64Fixture(
        resolve(originalTestcenterCorpusRoot, expectation.playerFixture)
      )
    }
  ];
  assert.equal(files.length, 10);

  const tenantKey = "integration-tenant-loose-aspect-metadata";
  const workspaceKey = "integration-workspace-loose-aspect-metadata";
  await requestJson("/api/v1/platform/tenants", {
    method: "POST",
    body: { tenantKey, displayName: tenantKey }
  });
  await requestJson(`/api/v1/tenants/${tenantKey}/workspaces`, {
    method: "POST",
    body: { workspaceKey, displayName: workspaceKey }
  });

  const sourcePackages: Array<{
    sourcePackageId: string;
    fileName: string;
  }> = [];
  for (const file of files) {
    const upload = await requestJson<{
      sourcePackage: { sourcePackageId: string; fileName: string };
    }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages`, {
      method: "POST",
      body: file
    });
    assert.equal(upload.status, 201, file.fileName);
    sourcePackages.push(upload.body.sourcePackage);
  }

  const imported = await requestJson<{
    importJob: {
      sourcePackageId: string;
      status: string;
      diagnostics: Array<{ code: string; severity: string; message: string }>;
    };
    stagedContentRelease: { contentReleaseId: string } | null;
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/import-jobs`, {
    method: "POST",
    body: { sourcePackageId: sourcePackages[0]!.sourcePackageId }
  });
  assert.equal(imported.status, 201);
  assert.equal(
    imported.body.importJob.status,
    "completed",
    JSON.stringify(imported.body.importJob.diagnostics)
  );
  assert.ok(imported.body.stagedContentRelease?.contentReleaseId);
  assert.notEqual(
    imported.body.importJob.sourcePackageId,
    sourcePackages[0]!.sourcePackageId
  );

  const detail = await requestJson<{
    sourcePackageDetail: {
      sourcePackage: { fileName: string; mediaType: string };
      dependencyGraph: { edges: Array<{ relationshipType: string }> };
    };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}` +
      `/source-packages/${imported.body.importJob.sourcePackageId}`
  );
  assert.equal(
    detail.body.sourcePackageDetail.sourcePackage.fileName,
    "booklet1.workspace-dependencies.zip"
  );
  assert.equal(
    detail.body.sourcePackageDetail.sourcePackage.mediaType,
    "application/zip"
  );
  assert.equal(
    detail.body.sourcePackageDetail.dependencyGraph.edges.filter(
      edge => edge.relationshipType === "assembled_from"
    ).length,
    files.length
  );

  const download = await fetch(
    `${baseUrl}/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}` +
      `/source-packages/${imported.body.importJob.sourcePackageId}/download`
  );
  assert.equal(download.status, 200);
  const snapshotEntries = readStoredZipTextEntries(
    Buffer.from(await download.arrayBuffer())
  );
  assert.equal(snapshotEntries.size, files.length + 1);
  for (const unit of expectation.units.filter(
    candidate => candidate.metadataReferenceFixture
  )) {
    assert.equal(
      snapshotEntries.get(`${unit.unitKey}.vomd`),
      readMetadataReference(unit),
      unit.unitKey
    );
  }

  const missingMetadataUnit = await requestJson<{
    sourcePackage: { sourcePackageId: string };
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages`, {
    method: "POST",
    body: {
      fileName: "missing-meta-unit.xml",
      mediaType: "application/xml",
      sourceDocument: `
        <Unit>
          <Metadata>
            <Id>missing-meta-unit</Id>
            <Label>Missing metadata reference</Label>
            <Reference>missing-meta-unit.vomd</Reference>
          </Metadata>
          <Definition player="${expectation.playerKey}"><![CDATA[<p>Inline</p>]]></Definition>
        </Unit>
      `
    }
  });
  assert.equal(missingMetadataUnit.status, 201);
  const missingMetadataBooklet = await requestJson<{
    sourcePackage: { sourcePackageId: string };
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages`, {
    method: "POST",
    body: {
      fileName: "missing-meta-booklet.xml",
      mediaType: "application/xml",
      sourceDocument: `
        <Booklet>
          <Metadata><Id>missing-meta-booklet</Id><Label>Missing metadata</Label></Metadata>
          <Units><Unit id="missing-meta-unit" label="Missing metadata" /></Units>
        </Booklet>
      `
    }
  });
  assert.equal(missingMetadataBooklet.status, 201);
  const blocked = await requestJson<{
    importJob: {
      status: string;
      diagnostics: Array<{ code: string; message: string }>;
    };
    stagedContentRelease: null;
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/import-jobs`, {
    method: "POST",
    body: {
      sourcePackageId:
        missingMetadataBooklet.body.sourcePackage.sourcePackageId
    }
  });
  assert.equal(blocked.status, 201);
  assert.equal(blocked.body.importJob.status, "failed");
  assert.equal(blocked.body.stagedContentRelease, null);
  assert.deepEqual(
    blocked.body.importJob.diagnostics.map(diagnostic => diagnostic.code),
    ["source_document_workspace_dependency_incomplete"]
  );
  assert.match(
    blocked.body.importJob.diagnostics[0]?.message ?? "",
    /missing-meta-unit\.vomd/
  );
}
