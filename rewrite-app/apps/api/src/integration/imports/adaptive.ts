import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { originalTestcenterCorpusRoot, readBrotliBase64Fixture } from "../fixtures/corpus.js";
import { createZipBase64 } from "../fixtures/zip.js";
import type { IntegrationHttp } from "../http.js";

export async function checkAdaptiveZip(
  { requestJson }: Pick<IntegrationHttp, "requestJson">
): Promise<void> {
  type AdaptiveDependencyPackage = {
    bookletFixture: string;
    unitFixture: string;
    codingSchemeFixture: string;
    playerFixture: string;
    bookletKey: string;
    decisionUnitKey: string;
    playerKey: string;
    rawResponses: Array<{ id: string; status: string; value: unknown }>;
    expectedStates: Record<string, string>;
    expectedVisibleUnitKeys: string[];
  };
  const corpus = JSON.parse(
    readFileSync(resolve(originalTestcenterCorpusRoot, "corpus.json"), "utf8")
  ) as {
    adaptiveDependencyPackages: AdaptiveDependencyPackage[];
  };
  const expectation = corpus.adaptiveDependencyPackages[0];
  assert.ok(expectation);
  const bookletDocument = readFileSync(
    resolve(originalTestcenterCorpusRoot, expectation.bookletFixture),
    "utf8"
  );
  const unitDocument = readFileSync(
    resolve(originalTestcenterCorpusRoot, expectation.unitFixture),
    "utf8"
  );
  const codingSchemeDocument = readFileSync(
    resolve(originalTestcenterCorpusRoot, expectation.codingSchemeFixture),
    "utf8"
  );
  const playerDocument = readFileSync(
    resolve(originalTestcenterCorpusRoot, expectation.playerFixture),
    "utf8"
  );
  const createAdaptiveZipPayload = (
    bookletContent: string,
    options: {
      unitContent?: string;
      variablesContent?: string;
    } = {}
  ): string =>
    createZipBase64([
      {
        fileName: "export/imsmanifest.xml",
        content: `
          <manifest xmlns="http://www.imsglobal.org/xsd/imscp_v1p1">
            <resources>
              <resource identifier="${expectation.bookletKey}" href="booklets/Booklet2.xml" />
              <resource identifier="UNIT.SAMPLE-2" href="units/Unit2.xml" />
              <resource identifier="coding-scheme.vocs.json" href="schemes/coding-scheme.vocs.json" />
              <resource identifier="${expectation.playerKey}" href="players/verona-player-simple-6.0.html" />
              ${options.variablesContent ? '<resource identifier="variables.xml" href="units/variables.xml" />' : ""}
            </resources>
          </manifest>
        `
      },
      {
        fileName: "export/booklets/Booklet2.xml",
        content: bookletContent
      },
      {
        fileName: "export/units/Unit2.xml",
        content: options.unitContent ?? unitDocument
      },
      ...(options.variablesContent
        ? [{
            fileName: "export/units/variables.xml",
            content: options.variablesContent
          }]
        : []),
      {
        fileName: "export/schemes/coding-scheme.vocs.json",
        content: codingSchemeDocument
      },
      {
        fileName: "export/players/verona-player-simple-6.0.html",
        content: playerDocument
      }
    ]);
  const zipPayload = createAdaptiveZipPayload(bookletDocument);

  const tenantKey = "integration-tenant-original-adaptive-package";
  const workspaceKey = "integration-workspace-original-adaptive-package";
  await requestJson("/api/v1/platform/tenants", {
    method: "POST",
    body: { tenantKey, displayName: tenantKey }
  });
  await requestJson(`/api/v1/tenants/${tenantKey}/workspaces`, {
    method: "POST",
    body: { workspaceKey, displayName: workspaceKey }
  });
  const invalidVariablePackage = await requestJson<{
    sourcePackage: { sourcePackageId: string };
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages`, {
    method: "POST",
    body: {
      fileName: "original-adaptive-missing-variable.zip",
      mediaType: "application/zip",
      sourceDocument: `data:application/zip;base64,${createAdaptiveZipPayload(
        bookletDocument.replace('of="derived_var"', 'of="missing_var"')
      )}`
    }
  });
  const invalidVariableImport = await requestJson<{
    importJob: { status: string; diagnostics: Array<{ code: string }> };
    stagedContentRelease: null;
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/import-jobs`, {
    method: "POST",
    body: {
      sourcePackageId:
        invalidVariablePackage.body.sourcePackage.sourcePackageId
    }
  });
  assert.equal(invalidVariableImport.status, 201);
  assert.equal(invalidVariableImport.body.importJob.status, "failed");
  assert.ok(
    invalidVariableImport.body.importJob.diagnostics.some(
      diagnostic =>
        diagnostic.code === "source_document_adaptive_variable_missing"
    )
  );
  assert.equal(invalidVariableImport.body.stagedContentRelease, null);

  const emptyExpressionBookletDocument = bookletDocument.replace(
    '<If><Value of="derived_var" from="decision-unit" /><Is greaterThan="99" /></If>',
    '<If><Value of="missing_var" from="decision-unit" /><Is /></If>'
  );
  assert.notEqual(emptyExpressionBookletDocument, bookletDocument);
  const emptyExpressionPackage = await requestJson<{
    sourcePackage: { sourcePackageId: string };
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages`, {
    method: "POST",
    body: {
      fileName: "original-adaptive-empty-expression.zip",
      mediaType: "application/zip",
      sourceDocument: `data:application/zip;base64,${createAdaptiveZipPayload(
        emptyExpressionBookletDocument
      )}`
    }
  });
  const emptyExpressionImport = await requestJson<{
    importJob: { status: string; diagnostics: Array<{ code: string }> };
    stagedContentRelease: {
      runtimeSnapshot: {
        bookletEntries: Array<{
          stateEntries?: Array<{
            stateKey: string;
            options: Array<{
              optionKey: string;
              conditions: unknown[];
            }>;
          }>;
        }>;
      };
    } | null;
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/import-jobs`, {
    method: "POST",
    body: {
      sourcePackageId: emptyExpressionPackage.body.sourcePackage.sourcePackageId
    }
  });
  assert.equal(emptyExpressionImport.status, 201);
  assert.equal(
    emptyExpressionImport.body.importJob.status,
    "completed",
    JSON.stringify(emptyExpressionImport.body.importJob.diagnostics)
  );
  assert.deepEqual(emptyExpressionImport.body.importJob.diagnostics, []);
  const emptyExpressionOption =
    emptyExpressionImport.body.stagedContentRelease?.runtimeSnapshot
      .bookletEntries[0]?.stateEntries?.find(state => state.stateKey === "level")
      ?.options.find(option => option.optionKey === "advanced");
  assert.deepEqual(
    emptyExpressionOption?.conditions,
    [],
    "An empty Is must not retain its non-executable variable dependency."
  );

  const externalVariablesDocument = `
    <Variables>
      <BaseVariables>
        ${[1, 2, 3, 4, 5, 6]
          .map(id => `<Variable id="var${id}" type="string" />`)
          .join("\n")}
      </BaseVariables>
      <DerivedVariables>
        <Variable id="derived_var" type="number" />
      </DerivedVariables>
    </Variables>
  `;
  const externalVariablesUnitDocument = unitDocument
    .replace(/\s*<BaseVariables>[\s\S]*?<\/BaseVariables>/, "")
    .replace(
      /\s*<DerivedVariables>[\s\S]*?<\/DerivedVariables>/,
      "\n\n  <VariablesRef>variables.xml</VariablesRef>"
    );
  const externalVariablesPackage = await requestJson<{
    sourcePackage: { sourcePackageId: string };
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages`, {
    method: "POST",
    body: {
      fileName: "original-adaptive-external-variables.zip",
      mediaType: "application/zip",
      sourceDocument: `data:application/zip;base64,${createAdaptiveZipPayload(
        bookletDocument,
        {
          unitContent: externalVariablesUnitDocument,
          variablesContent: externalVariablesDocument
        }
      )}`
    }
  });
  const externalVariablesImport = await requestJson<{
    importJob: { status: string; diagnostics: Array<{ code: string }> };
    stagedContentRelease: { contentReleaseId: string } | null;
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/import-jobs`, {
    method: "POST",
    body: {
      sourcePackageId:
        externalVariablesPackage.body.sourcePackage.sourcePackageId
    }
  });
  assert.equal(externalVariablesImport.status, 201);
  assert.equal(
    externalVariablesImport.body.importJob.status,
    "completed",
    JSON.stringify(externalVariablesImport.body.importJob.diagnostics)
  );
  assert.ok(externalVariablesImport.body.stagedContentRelease?.contentReleaseId);

  const sourcePackage = await requestJson<{
    sourcePackage: { sourcePackageId: string };
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages`, {
    method: "POST",
    body: {
      fileName: "original-adaptive-dependencies.zip",
      mediaType: "application/zip",
      sourceDocument: `data:application/zip;base64,${zipPayload}`
    }
  });
  const importResult = await requestJson<{
    importJob: { status: string; diagnostics: Array<{ code: string }> };
    stagedContentRelease: { contentReleaseId: string } | null;
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/import-jobs`, {
    method: "POST",
    body: { sourcePackageId: sourcePackage.body.sourcePackage.sourcePackageId }
  });
  assert.equal(importResult.status, 201);
  assert.equal(importResult.body.importJob.status, "completed");
  assert.deepEqual(importResult.body.importJob.diagnostics, []);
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
              codingScheme?: { version?: string; variableCodings: unknown[] };
            }>;
          }>;
          playerEntries?: Array<{ playerKey: string; html: string }>;
        };
      };
    };
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/content-releases/${contentReleaseId}`);
  const runtimeSnapshot =
    releaseDetail.body.contentReleaseDetail.contentRelease.runtimeSnapshot;
  const booklet = runtimeSnapshot.bookletEntries.find(
    candidate => candidate.bookletKey === expectation.bookletKey
  );
  assert.ok(booklet);
  assert.equal(booklet.unitEntries.length, 5);
  assert.ok(
    booklet.unitEntries.every(
      unit =>
        unit.playerKey === expectation.playerKey &&
        unit.unitDefinition?.includes("<input id=\"var1\"") &&
        unit.codingScheme?.version === "3.0" &&
        unit.codingScheme.variableCodings.length === 7
    )
  );
  assert.deepEqual(runtimeSnapshot.playerEntries, [
    { playerKey: expectation.playerKey, html: playerDocument }
  ]);

  await requestJson(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/content-releases/${contentReleaseId}/activate`,
    { method: "POST", body: {} }
  );
  const signIn = await requestJson<{
    participantSession: { participantSessionId: string };
  }>("/api/v1/participant/auth/sign-in", {
    method: "POST",
    body: {
      tenantKey,
      workspaceKey,
      loginKey: "original-adaptive-participant"
    }
  });
  const participantSessionId = signIn.body.participantSession.participantSessionId;
  const resume = await requestJson<{
    testRun: { testRunId: string; bookletStates: Record<string, string> };
  }>(`/api/v1/participant/sessions/${participantSessionId}/resume`, {
    method: "POST",
    body: { bookletKey: expectation.bookletKey }
  });
  assert.deepEqual(resume.body.testRun.bookletStates, {
    level: "beginner",
    bonus: "no"
  });
  const rawPlayerResponse = JSON.stringify({
    kind: "verona_unit_state",
    version: 1,
    unitState: {
      unitStateDataType: "iqb-standard@1.0",
      presentationProgress: "complete",
      responseProgress: "complete",
      dataParts: {
        responses: JSON.stringify(expectation.rawResponses)
      }
    }
  });
  const saveResult = await requestJson<{
    testRun: { bookletStates: Record<string, string> };
  }>(`/api/v1/participant/test-runs/${resume.body.testRun.testRunId}/save-progress`, {
    method: "POST",
    body: {
      currentUnitKey: expectation.decisionUnitKey,
      status: "running",
      unitResponse: rawPlayerResponse
    }
  });
  assert.equal(saveResult.status, 200);
  assert.deepEqual(
    saveResult.body.testRun.bookletStates,
    expectation.expectedStates
  );
  const currentState = await requestJson<{
    currentRunState: {
      bookletUnits: Array<{ unitKey: string }>;
      adaptiveStates: Array<{ stateKey: string; optionKey: string }>;
      navigation: { nextUnitKey: string | null };
    };
  }>(`/api/v1/participant/sessions/${participantSessionId}/current-state`);
  assert.deepEqual(
    currentState.body.currentRunState.bookletUnits.map(unit => unit.unitKey),
    expectation.expectedVisibleUnitKeys
  );
  assert.deepEqual(
    Object.fromEntries(
      currentState.body.currentRunState.adaptiveStates.map(state => [
        state.stateKey,
        state.optionKey
      ])
    ),
    expectation.expectedStates
  );
  assert.equal(
    currentState.body.currentRunState.navigation.nextUnitKey,
    "professional-unit"
  );
}

export async function checkAdaptiveRoutes(
  { requestJson }: Pick<IntegrationHttp, "requestJson">
): Promise<void> {
  type AdaptivePackage = {
    booklet: {
      fixture: string;
      bookletKey: string;
      unitKeys: string[];
      defaultStates: Record<string, string>;
      professionalStates: Record<string, string>;
      professionalVisibleUnitKeys: string[];
      advancedStates: Record<string, string>;
      advancedVisibleUnitKeys: string[];
      bonusReviewStates: Record<string, string>;
      bonusReviewVisibleUnitKeys: string[];
    };
    unit: { fixture: string; unitKey: string };
    codingScheme: { fixture: string; version: string };
    player: { fixture: string; playerKey: string };
    roster: {
      fixture: string;
      groupKey: string;
      participants: Array<[loginKey: string, executionMode: string]>;
      assignments: Record<string, string[]>;
    };
    routingResponses: {
      professional: Array<{ id: string; status: string; value: unknown }>;
      advanced: Array<{ id: string; status: string; value: unknown }>;
    };
  };
  const corpus = JSON.parse(
    readFileSync(resolve(originalTestcenterCorpusRoot, "corpus.json"), "utf8")
  ) as { currentOriginalAdaptivePackage: AdaptivePackage };
  const expectation = corpus.currentOriginalAdaptivePackage;
  const bookletDocument = readFileSync(
    resolve(originalTestcenterCorpusRoot, expectation.booklet.fixture),
    "utf8"
  );
  const unitDocument = readFileSync(
    resolve(originalTestcenterCorpusRoot, expectation.unit.fixture),
    "utf8"
  );
  const codingSchemeDocument = Buffer.from(
    readFileSync(
      resolve(originalTestcenterCorpusRoot, expectation.codingScheme.fixture),
      "utf8"
    ).trim(),
    "base64"
  ).toString("utf8");
  const playerDocument = readBrotliBase64Fixture(
    resolve(originalTestcenterCorpusRoot, expectation.player.fixture)
  );
  const rosterDocument = readFileSync(
    resolve(originalTestcenterCorpusRoot, expectation.roster.fixture),
    "utf8"
  );
  const packagePayload = createZipBase64([
    {
      fileName: "export/imsmanifest.xml",
      content: `
        <manifest xmlns="http://www.imsglobal.org/xsd/imscp_v1p1">
          <resources>
            <resource identifier="${expectation.booklet.bookletKey}" href="booklets/CY_Bklt_Adap-1.xml" />
            <resource identifier="${expectation.unit.unitKey}" href="units/Unit2.xml" />
            <resource identifier="coding-scheme.vocs.json" href="schemes/coding-scheme.vocs.json" />
            <resource identifier="${expectation.player.playerKey}" href="players/verona-player-simple-6.0.html" />
          </resources>
        </manifest>
      `
    },
    {
      fileName: "export/booklets/CY_Bklt_Adap-1.xml",
      content: bookletDocument
    },
    { fileName: "export/units/Unit2.xml", content: unitDocument },
    {
      fileName: "export/schemes/coding-scheme.vocs.json",
      content: codingSchemeDocument
    },
    {
      fileName: "export/players/verona-player-simple-6.0.html",
      content: playerDocument
    }
  ]);

  const tenantKey = "integration-tenant-current-original-adaptive";
  const workspaceKey = "integration-workspace-current-original-adaptive";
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
      fileName: "current-original-adaptive.zip",
      mediaType: "application/zip",
      sourceDocument: `data:application/zip;base64,${packagePayload}`
    }
  });
  assert.equal(sourcePackage.status, 201);
  const imported = await requestJson<{
    importJob: { status: string; diagnostics: Array<{ severity: string }> };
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
              codingScheme?: { version?: string; variableCodings: unknown[] };
            }>;
          }>;
          playerEntries?: Array<{ playerKey: string; html: string }>;
        };
      };
    };
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/content-releases/${contentReleaseId}`);
  const snapshot = release.body.contentReleaseDetail.contentRelease.runtimeSnapshot;
  const booklet = snapshot.bookletEntries.find(
    candidate => candidate.bookletKey === expectation.booklet.bookletKey
  );
  assert.ok(booklet);
  assert.deepEqual(
    booklet.unitEntries.map(unit => unit.unitKey),
    expectation.booklet.unitKeys
  );
  assert.ok(
    booklet.unitEntries.every(
      unit =>
        unit.playerKey === expectation.player.playerKey &&
        unit.codingScheme?.version === expectation.codingScheme.version &&
        unit.codingScheme.variableCodings.length === 7
    )
  );
  assert.deepEqual(snapshot.playerEntries, [
    { playerKey: expectation.player.playerKey, html: playerDocument }
  ]);

  const activated = await requestJson(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/content-releases/${contentReleaseId}/activate`,
    { method: "POST", body: {} }
  );
  assert.equal(activated.status, 200);
  const roster = await requestJson<{
    items: Array<{
      loginKey: string;
      groupKey: string;
      executionMode?: string;
      bookletAssignments?: Array<{
        assignmentKey: string;
        statePreset: Record<string, string>;
      }>;
      validationWarnings: unknown[];
    }>;
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/participant-roster`, {
    method: "POST",
    body: { rosterText: rosterDocument }
  });
  assert.equal(roster.status, 201);
  assert.deepEqual(
    roster.body.items.map(entry => [entry.loginKey, entry.executionMode]),
    expectation.roster.participants
  );
  assert.ok(
    roster.body.items.every(
      entry =>
        entry.groupKey === expectation.roster.groupKey &&
        entry.validationWarnings.length === 0
    )
  );
  for (const entry of roster.body.items) {
    assert.deepEqual(
      entry.bookletAssignments?.map(assignment => assignment.assignmentKey),
      expectation.roster.assignments[entry.loginKey]
    );
  }

  const signIn = async (loginKey: string) => {
    const result = await requestJson<{
      participantSession: { participantSessionId: string };
      booklets: Array<{ bookletKey: string; status: string }>;
    }>("/api/v1/participant/auth/sign-in", {
      method: "POST",
      body: { tenantKey, workspaceKey, loginKey, password: "123" }
    });
    assert.equal(result.status, 200);
    return result.body;
  };
  const readState = (participantSessionId: string) =>
    requestJson<{
      currentRunState: {
        testRun: {
          bookletStates: Record<string, string>;
          bookletStateOverrides: Record<string, string>;
        };
        bookletUnits: Array<{ unitKey: string }>;
        navigation: { nextUnitKey: string | null };
      };
    }>(`/api/v1/participant/sessions/${participantSessionId}/current-state`);
  const unitResponse = (
    responses: Array<{ id: string; status: string; value: unknown }>
  ) =>
    JSON.stringify({
      kind: "verona_unit_state",
      version: 1,
      unitState: {
        unitStateDataType: "iqb-standard@1.0",
        presentationProgress: "complete",
        responseProgress: "complete",
        dataParts: { responses: JSON.stringify(responses) }
      }
    });

  const hotRestart = await signIn("Adap-1");
  assert.deepEqual(
    hotRestart.booklets.map(bookletCandidate => [
      bookletCandidate.bookletKey,
      bookletCandidate.status
    ]),
    [[expectation.booklet.bookletKey, "available"]]
  );
  const hotRestartSessionId = hotRestart.participantSession.participantSessionId;
  const resumed = await requestJson<{
    testRun: { testRunId: string; bookletStates: Record<string, string> };
  }>(`/api/v1/participant/sessions/${hotRestartSessionId}/resume`, {
    method: "POST",
    body: { bookletKey: expectation.booklet.bookletKey }
  });
  assert.equal(resumed.status, 200);
  assert.deepEqual(resumed.body.testRun.bookletStates, expectation.booklet.defaultStates);
  const defaultState = await readState(hotRestartSessionId);
  assert.deepEqual(
    defaultState.body.currentRunState.bookletUnits.map(unit => unit.unitKey),
    ["decision-unit", "beginner-unit"]
  );

  const saveRoute = async (
    responses: Array<{ id: string; status: string; value: unknown }>
  ) => {
    const saved = await requestJson<{
      testRun: { bookletStates: Record<string, string> };
    }>(`/api/v1/participant/test-runs/${resumed.body.testRun.testRunId}/save-progress`, {
      method: "POST",
      body: {
        currentUnitKey: "decision-unit",
        status: "running",
        unitResponse: unitResponse(responses)
      }
    });
    assert.equal(saved.status, 200);
    return saved.body.testRun.bookletStates;
  };
  assert.deepEqual(
    await saveRoute(expectation.routingResponses.professional),
    expectation.booklet.professionalStates
  );
  const professionalState = await readState(hotRestartSessionId);
  assert.deepEqual(
    professionalState.body.currentRunState.bookletUnits.map(unit => unit.unitKey),
    expectation.booklet.professionalVisibleUnitKeys
  );
  assert.equal(professionalState.body.currentRunState.navigation.nextUnitKey, "professional-unit");

  assert.deepEqual(
    await saveRoute(expectation.routingResponses.advanced),
    expectation.booklet.advancedStates
  );
  const advancedState = await readState(hotRestartSessionId);
  assert.deepEqual(
    advancedState.body.currentRunState.bookletUnits.map(unit => unit.unitKey),
    expectation.booklet.advancedVisibleUnitKeys
  );
  assert.equal(advancedState.body.currentRunState.navigation.nextUnitKey, "advanced-unit");

  const review = await signIn("Adap-2");
  assert.deepEqual(
    review.booklets.map(bookletCandidate => bookletCandidate.bookletKey),
    expectation.roster.assignments["Adap-2"]
  );
  const reviewSessionId = review.participantSession.participantSessionId;
  const reviewRun = await requestJson<{
    testRun: {
      testRunId: string;
      bookletStates: Record<string, string>;
      presetBookletStates: Record<string, string>;
    };
  }>(`/api/v1/participant/sessions/${reviewSessionId}/resume`, {
    method: "POST",
    body: { bookletKey: expectation.roster.assignments["Adap-2"]![0] }
  });
  assert.equal(reviewRun.status, 200);
  assert.deepEqual(
    reviewRun.body.testRun.bookletStates,
    expectation.booklet.bonusReviewStates
  );
  assert.deepEqual(reviewRun.body.testRun.presetBookletStates, { bonus: "yes" });
  const reviewPresetState = await readState(reviewSessionId);
  assert.deepEqual(
    reviewPresetState.body.currentRunState.bookletUnits.map(unit => unit.unitKey),
    expectation.booklet.bonusReviewVisibleUnitKeys
  );

  for (const [stateKey, optionKey] of [
    ["level", "advanced"],
    ["bonus", "no"]
  ] as const) {
    const overridden = await requestJson<{
      testRun: { bookletStateOverrides: Record<string, string> };
    }>(`/api/v1/participant/test-runs/${reviewRun.body.testRun.testRunId}/adaptive-states/${stateKey}`, {
      method: "POST",
      body: { optionKey }
    });
    assert.equal(overridden.status, 200);
  }
  const overriddenReviewState = await readState(reviewSessionId);
  assert.deepEqual(
    overriddenReviewState.body.currentRunState.testRun.bookletStates,
    expectation.booklet.advancedStates
  );
  assert.deepEqual(
    overriddenReviewState.body.currentRunState.testRun.bookletStateOverrides,
    expectation.booklet.advancedStates
  );
  assert.deepEqual(
    overriddenReviewState.body.currentRunState.bookletUnits.map(unit => unit.unitKey),
    expectation.booklet.advancedVisibleUnitKeys
  );
}

export async function checkAdaptiveRoutingRestrictions(
  { requestJson }: Pick<IntegrationHttp, "requestJson">
): Promise<void> {
  type CurrentAdaptivePackage = {
    sourceCommit: string;
    booklet: {
      fixture: string;
      sourcePath: string;
      sha256: string;
      bookletKey: string;
    };
    unit: { fixture: string; unitKey: string };
    codingScheme: { fixture: string };
    player: { fixture: string; playerKey: string };
    routingResponses: {
      professional: Array<{ id: string; status: string; value: unknown }>;
    };
  };
  const corpus = JSON.parse(
    readFileSync(resolve(originalTestcenterCorpusRoot, "corpus.json"), "utf8")
  ) as { currentOriginalAdaptivePackage: CurrentAdaptivePackage };
  const expectation = corpus.currentOriginalAdaptivePackage;
  const originalBookletDocument = readFileSync(
    resolve(originalTestcenterCorpusRoot, expectation.booklet.fixture),
    "utf8"
  );
  assert.equal(
    createHash("sha256").update(originalBookletDocument).digest("hex"),
    expectation.booklet.sha256,
    expectation.booklet.sourcePath
  );
  assert.equal(
    expectation.sourceCommit,
    "a5a6d25a72990d667300804c337cc5b500b01d2f"
  );

  const professionalShow =
    '          <Show if="level" is="professional" />';
  const restrictedProfessional = [
    '          <CodeToEnter code="route" />',
    '          <TimeMax minutes="2" leave="allowed" />',
    professionalShow,
    '          <DenyNavigationOnIncomplete response="ON" />',
    '          <LockAfterLeaving confirm="false" scope="testlet" />'
  ].join("\n");
  const restrictedBookletDocument = originalBookletDocument
    .replace(professionalShow, restrictedProfessional)
    .replace(
      "  </Units>",
      [
        '    <Unit id="UNIT.SAMPLE-2" label="Finish Unit" labelshort="F" alias="finish-unit" />',
        "  </Units>"
      ].join("\n")
    );
  assert.notEqual(restrictedBookletDocument, originalBookletDocument);
  assert.match(restrictedBookletDocument, /<CodeToEnter code="route" \/>/);
  assert.match(restrictedBookletDocument, /alias="finish-unit"/);

  const unitDocument = readFileSync(
    resolve(originalTestcenterCorpusRoot, expectation.unit.fixture),
    "utf8"
  );
  const codingSchemeDocument = Buffer.from(
    readFileSync(
      resolve(originalTestcenterCorpusRoot, expectation.codingScheme.fixture),
      "utf8"
    ).trim(),
    "base64"
  ).toString("utf8");
  const playerDocument = readBrotliBase64Fixture(
    resolve(originalTestcenterCorpusRoot, expectation.player.fixture)
  );
  const packagePayload = createZipBase64([
    {
      fileName: "export/imsmanifest.xml",
      content: `
        <manifest xmlns="http://www.imsglobal.org/xsd/imscp_v1p1">
          <resources>
            <resource identifier="${expectation.booklet.bookletKey}" href="booklets/CY_Bklt_Adap-1.xml" />
            <resource identifier="${expectation.unit.unitKey}" href="units/Unit2.xml" />
            <resource identifier="coding-scheme.vocs.json" href="schemes/coding-scheme.vocs.json" />
            <resource identifier="${expectation.player.playerKey}" href="players/verona-player-simple-6.0.html" />
          </resources>
        </manifest>
      `
    },
    {
      fileName: "export/booklets/CY_Bklt_Adap-1.xml",
      content: restrictedBookletDocument
    },
    { fileName: "export/units/Unit2.xml", content: unitDocument },
    {
      fileName: "export/schemes/coding-scheme.vocs.json",
      content: codingSchemeDocument
    },
    {
      fileName: "export/players/verona-player-simple-6.0.html",
      content: playerDocument
    }
  ]);

  const tenantKey = "integration-tenant-adaptive-restrictions";
  const workspaceKey = "integration-workspace-adaptive-restrictions";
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
      fileName: "current-adaptive-runtime-restrictions.zip",
      mediaType: "application/zip",
      sourceDocument: `data:application/zip;base64,${packagePayload}`
    }
  });
  assert.equal(sourcePackage.status, 201);
  const imported = await requestJson<{
    importJob: { status: string; diagnostics: Array<{ severity: string }> };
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
            unitEntries: Array<{ unitKey: string }>;
            testletEntries?: Array<{
              testletKey: string;
              restrictions?: {
                show?: { stateKey: string; optionKey: string };
                codeToEnter?: { code: string };
                timeMax?: { minutes: number; leave: string };
                denyNavigationOnIncomplete?: { response?: string };
                lockAfterLeaving?: { confirm: boolean; scope: string };
              };
            }>;
          }>;
        };
      };
    };
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/content-releases/${contentReleaseId}`);
  const runtimeBooklet =
    release.body.contentReleaseDetail.contentRelease.runtimeSnapshot
      .bookletEntries[0];
  assert.ok(runtimeBooklet);
  assert.deepEqual(
    runtimeBooklet.unitEntries.map(unit => unit.unitKey),
    [
      "decision-unit",
      "professional-unit",
      "advanced-unit",
      "beginner-unit",
      "bonus-unit",
      "finish-unit"
    ]
  );
  const professionalTestlet = runtimeBooklet.testletEntries?.find(
    testlet => testlet.testletKey === "stage1-professional"
  );
  assert.deepEqual(professionalTestlet?.restrictions, {
    show: { stateKey: "level", optionKey: "professional" },
    codeToEnter: { code: "route", prompt: "Enter the block code." },
    timeMax: { minutes: 2, leave: "allowed" },
    denyNavigationOnIncomplete: { response: "forward" },
    lockAfterLeaving: { confirm: false, scope: "testlet" }
  });

  const activated = await requestJson(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/content-releases/${contentReleaseId}/activate`,
    { method: "POST", body: {} }
  );
  assert.equal(activated.status, 200);
  const signedIn = await requestJson<{
    participantSession: { participantSessionId: string };
  }>("/api/v1/participant/auth/sign-in", {
    method: "POST",
    body: {
      tenantKey,
      workspaceKey,
      loginKey: "adaptive-runtime-participant"
    }
  });
  const participantSessionId =
    signedIn.body.participantSession.participantSessionId;
  const resumed = await requestJson<{
    testRun: {
      testRunId: string;
      currentUnitKey: string | null;
      bookletStates: Record<string, string>;
      testletTimers?: Record<string, unknown>;
    };
  }>(`/api/v1/participant/sessions/${participantSessionId}/resume`, {
    method: "POST",
    body: { bookletKey: expectation.booklet.bookletKey }
  });
  assert.equal(resumed.status, 200);
  assert.equal(resumed.body.testRun.currentUnitKey, "decision-unit");
  assert.deepEqual(resumed.body.testRun.bookletStates, {
    level: "beginner",
    bonus: "no"
  });
  assert.deepEqual(resumed.body.testRun.testletTimers ?? {}, {});
  const testRunId = resumed.body.testRun.testRunId;

  const readState = () => requestJson<{
    currentRunState: {
      testRun: {
        bookletStates: Record<string, string>;
        testletTimers?: Record<
          string,
          { status: string; durationSeconds: number }
        >;
        lockedTestletKeys?: string[];
      };
      bookletUnits: Array<{ unitKey: string }>;
      navigation: { nextUnitKey: string | null };
    };
  }>(`/api/v1/participant/sessions/${participantSessionId}/current-state`);
  const initialState = await readState();
  assert.deepEqual(
    initialState.body.currentRunState.bookletUnits.map(unit => unit.unitKey),
    ["decision-unit", "beginner-unit", "finish-unit"]
  );
  assert.equal(
    initialState.body.currentRunState.navigation.nextUnitKey,
    "beginner-unit"
  );
  assert.deepEqual(
    initialState.body.currentRunState.testRun.testletTimers ?? {},
    {}
  );

  const unitResponse = (
    responses: Array<{ id: string; status: string; value: unknown }>,
    responseProgress: "none" | "complete"
  ) =>
    JSON.stringify({
      kind: "verona_unit_state",
      version: 1,
      unitState: {
        unitStateDataType: "iqb-standard@1.0",
        presentationProgress: "complete",
        responseProgress,
        dataParts: { responses: JSON.stringify(responses) }
      }
    });
  const routed = await requestJson<{
    testRun: { bookletStates: Record<string, string> };
  }>(`/api/v1/participant/test-runs/${testRunId}/save-progress`, {
    method: "POST",
    body: {
      currentUnitKey: "decision-unit",
      status: "running",
      unitResponse: unitResponse(
        expectation.routingResponses.professional,
        "complete"
      )
    }
  });
  assert.equal(routed.status, 200);
  assert.deepEqual(routed.body.testRun.bookletStates, {
    level: "professional",
    bonus: "no"
  });
  const professionalState = await readState();
  assert.deepEqual(
    professionalState.body.currentRunState.bookletUnits.map(
      unit => unit.unitKey
    ),
    ["decision-unit", "professional-unit", "finish-unit"]
  );
  assert.equal(
    professionalState.body.currentRunState.navigation.nextUnitKey,
    "professional-unit"
  );
  assert.deepEqual(
    professionalState.body.currentRunState.testRun.testletTimers ?? {},
    {}
  );

  const blockedByCode = await requestJson<{
    details?: { deniedReasons?: string[] };
  }>(`/api/v1/participant/test-runs/${testRunId}/save-progress`, {
    method: "POST",
    body: { currentUnitKey: "professional-unit", status: "running" }
  });
  assert.equal(blockedByCode.status, 409);
  assert.deepEqual(blockedByCode.body.details?.deniedReasons, [
    "testlet_code_required"
  ]);

  const unlocked = await requestJson<{
    testRun: {
      currentUnitKey: string | null;
      unlockedTestletKeys?: string[];
      testletTimers?: Record<
        string,
        { status: string; durationSeconds: number }
      >;
    };
  }>(
    `/api/v1/participant/test-runs/${testRunId}/testlets/stage1-professional/unlock`,
    { method: "POST", body: { code: "ROUTE" } }
  );
  assert.equal(unlocked.status, 200);
  assert.equal(unlocked.body.testRun.currentUnitKey, "professional-unit");
  assert.deepEqual(unlocked.body.testRun.unlockedTestletKeys, [
    "stage1-professional"
  ]);
  assert.deepEqual(
    {
      status:
        unlocked.body.testRun.testletTimers?.["stage1-professional"]?.status,
      durationSeconds:
        unlocked.body.testRun.testletTimers?.["stage1-professional"]
          ?.durationSeconds
    },
    { status: "running", durationSeconds: 120 }
  );

  const blockedByCompleteness = await requestJson<{
    details?: { deniedReasons?: string[] };
  }>(`/api/v1/participant/test-runs/${testRunId}/save-progress`, {
    method: "POST",
    body: { currentUnitKey: "finish-unit", status: "running" }
  });
  assert.equal(blockedByCompleteness.status, 409);
  assert.deepEqual(blockedByCompleteness.body.details?.deniedReasons, [
    "response_incomplete"
  ]);
  const afterDeniedLeave = await readState();
  assert.equal(
    afterDeniedLeave.body.currentRunState.testRun.testletTimers?.[
      "stage1-professional"
    ]?.status,
    "running"
  );
  assert.deepEqual(
    afterDeniedLeave.body.currentRunState.testRun.lockedTestletKeys ?? [],
    []
  );

  const savedProfessional = await requestJson(
    `/api/v1/participant/test-runs/${testRunId}/save-progress`,
    {
      method: "POST",
      body: {
        currentUnitKey: "professional-unit",
        status: "running",
        unitResponse: unitResponse([], "complete")
      }
    }
  );
  assert.equal(savedProfessional.status, 200);
  const enteredFinish = await requestJson<{
    testRun: {
      currentUnitKey: string | null;
      lockedTestletKeys?: string[];
      testletTimers?: Record<string, { status: string }>;
    };
  }>(`/api/v1/participant/test-runs/${testRunId}/save-progress`, {
    method: "POST",
    body: { currentUnitKey: "finish-unit", status: "running" }
  });
  assert.equal(enteredFinish.status, 200);
  assert.equal(enteredFinish.body.testRun.currentUnitKey, "finish-unit");
  assert.deepEqual(enteredFinish.body.testRun.lockedTestletKeys, [
    "stage1-professional"
  ]);
  assert.equal(
    enteredFinish.body.testRun.testletTimers?.["stage1-professional"]?.status,
    "cancelled"
  );

  const blockedReentry = await requestJson<{
    details?: { deniedReasons?: string[] };
  }>(`/api/v1/participant/test-runs/${testRunId}/save-progress`, {
    method: "POST",
    body: { currentUnitKey: "professional-unit", status: "running" }
  });
  assert.equal(blockedReentry.status, 409);
  assert.ok(
    blockedReentry.body.details?.deniedReasons?.includes(
      "testlet_leave_locked"
    )
  );
  assert.ok(
    blockedReentry.body.details?.deniedReasons?.includes("testlet_time_closed")
  );

  const testLogs = await requestJson<{
    items: Array<{ testLog: { logKey: string } }>;
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/test-logs?testRunId=${testRunId}&limit=100`
  );
  const logKeys = new Set(
    testLogs.body.items.map(item => item.testLog.logKey)
  );
  for (const logKey of [
    "BOOKLET_STATES",
    "TESTLETS_CLEARED_CODE",
    "TESTLETS_TIMELEFT",
    "TESTLETS_LOCKED_AFTER_LEAVE"
  ]) {
    assert.equal(logKeys.has(logKey), true, logKey);
  }
}
