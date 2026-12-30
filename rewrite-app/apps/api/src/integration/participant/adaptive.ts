import assert from "node:assert/strict";
import type { IntegrationHttp } from "../http.js";

export async function checkAdaptiveStates(
  { baseUrl, requestJson, requestTextAt, issueMonitorCommandAndExecute }: Pick<IntegrationHttp,
    | "baseUrl"
    | "requestJson"
    | "requestTextAt"
    | "issueMonitorCommandAndExecute"
  >
): Promise<void> {
  const tenantKey = "integration-tenant-adaptive-testlets";
  const workspaceKey = "integration-workspace-adaptive-testlets";
  const bookletKey = "BOOKLET.ADAPTIVE";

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
      fileName: "Booklet-adaptive.xml",
      mediaType: "application/xml",
      sourceDocument: `
        <Booklet>
          <Metadata><Id>${bookletKey}</Id><Label>Adaptive Booklet</Label></Metadata>
          <BookletConfig><Config key="unit_menu">FULL</Config></BookletConfig>
          <States>
            <State id="level" label="Difficulty">
              <Option id="professional" label="Professional">
                <If>
                  <Count>
                    <If><Value of="derived_var" from="decision-unit"/><Is greaterThan="150"/></If>
                    <If>
                      <Sum>
                        <Value of="var3" from="decision-unit"/>
                        <Value of="var4" from="decision-unit"/>
                        <Value of="var5" from="decision-unit"/>
                      </Sum>
                      <Is greaterThan="2"/>
                    </If>
                  </Count>
                  <Is greaterThan="0"/>
                </If>
              </Option>
              <Option id="advanced" label="Advanced">
                <If><Value of="derived_var" from="decision-unit"/><Is greaterThan="-1"/></If>
              </Option>
              <Option id="beginner" label="Beginner"/>
            </State>
            <State id="quality" label="Coding Quality">
              <Option id="gold" label="Gold">
                <If><Code of="coded" from="decision-unit"/><Is greaterThan="1"/></If>
                <If><Score of="coded" from="decision-unit"/><Is greaterThan="4"/></If>
                <If><Status of="coded" from="decision-unit"/><Is equal="CODING_COMPLETE"/></If>
              </Option>
              <Option id="basic" label="Basic"/>
            </State>
            <State id="numeric" label="Numeric Route">
              <Option id="high" label="High">
                <If>
                  <Mean>
                    <Value of="var3" from="decision-unit"/>
                    <Value of="var4" from="decision-unit"/>
                  </Mean>
                  <Is greaterThan="2"/>
                </If>
                <If>
                  <Median>
                    <Value of="var3" from="decision-unit"/>
                    <Value of="var4" from="decision-unit"/>
                    <Value of="var5" from="decision-unit"/>
                  </Median>
                  <Is greaterThan="2"/>
                </If>
              </Option>
              <Option id="low" label="Low"/>
            </State>
          </States>
          <Units>
            <Unit id="UNIT.DECISION" alias="decision-unit" label="Decision Unit"/>
            <Testlet id="stage">
              <Testlet id="professional-block" label="Professional Block">
                <Restrictions><Show if="level" is="professional"/></Restrictions>
                <Unit id="UNIT.PROFESSIONAL" alias="professional-unit" label="Professional Unit"/>
              </Testlet>
              <Testlet id="advanced-block" label="Advanced Block">
                <Restrictions><Show if="level" is="advanced"/></Restrictions>
                <Unit id="UNIT.ADVANCED" alias="advanced-unit" label="Advanced Unit"/>
              </Testlet>
              <Testlet id="beginner-block" label="Beginner Block">
                <Restrictions><Show if="level" is="beginner"/></Restrictions>
                <Unit id="UNIT.BEGINNER" alias="beginner-unit" label="Beginner Unit"/>
              </Testlet>
            </Testlet>
            <Testlet id="quality-block" label="Quality Block">
              <Restrictions><Show if="quality" is="gold"/></Restrictions>
              <Unit id="UNIT.QUALITY" alias="quality-unit" label="Quality Unit"/>
            </Testlet>
            <Testlet id="numeric-block" label="Numeric Block">
              <Restrictions><Show if="numeric" is="high"/></Restrictions>
              <Unit id="UNIT.NUMERIC" alias="numeric-unit" label="Numeric Unit"/>
            </Testlet>
            <Unit id="UNIT.FINISH" alias="finish-unit" label="Finish Unit"/>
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

  const releaseDetail = await requestJson<{
    contentReleaseDetail: {
      contentRelease: {
        runtimeSnapshot: {
          bookletEntries: Array<{
            stateEntries?: Array<{ stateKey: string; options: unknown[] }>;
            testletEntries?: Array<{
              testletKey: string;
              restrictions?: { show?: { stateKey: string; optionKey: string } };
            }>;
          }>;
        };
      };
    };
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/content-releases/${contentReleaseId}`);
  const importedBooklet =
    releaseDetail.body.contentReleaseDetail.contentRelease.runtimeSnapshot.bookletEntries[0];
  assert.deepEqual(
    importedBooklet?.stateEntries?.map(state => [state.stateKey, state.options.length]),
    [["level", 3], ["quality", 2], ["numeric", 2]]
  );
  assert.deepEqual(
    importedBooklet?.testletEntries
      ?.filter(testlet => testlet.restrictions?.show)
      .map(testlet => [testlet.testletKey, testlet.restrictions?.show]),
    [
      ["professional-block", { stateKey: "level", optionKey: "professional" }],
      ["advanced-block", { stateKey: "level", optionKey: "advanced" }],
      ["beginner-block", { stateKey: "level", optionKey: "beginner" }],
      ["quality-block", { stateKey: "quality", optionKey: "gold" }],
      ["numeric-block", { stateKey: "numeric", optionKey: "high" }]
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
    body: { tenantKey, workspaceKey, loginKey: "adaptive-participant" }
  });
  const participantSessionId = signIn.body.participantSession.participantSessionId;
  const resume = await requestJson<{
    testRun: {
      testRunId: string;
      currentUnitKey: string | null;
      bookletStates: Record<string, string>;
    };
  }>(`/api/v1/participant/sessions/${participantSessionId}/resume`, {
    method: "POST",
    body: { bookletKey }
  });
  assert.equal(resume.status, 200);
  assert.equal(resume.body.testRun.currentUnitKey, "decision-unit");
  // The original Testloader registers tracked variables as UNSET/null. Numeric
  // Value comparisons convert that null to zero, so 0 > -1 selects advanced.
  assert.deepEqual(resume.body.testRun.bookletStates, {
    level: "advanced",
    quality: "basic",
    numeric: "low"
  });
  const testRunId = resume.body.testRun.testRunId;
  const readState = () => requestJson<{
    currentRunState: {
      testRun: { bookletStates: Record<string, string> };
      bookletUnits: Array<{ unitKey: string }>;
      adaptiveStates: Array<{ stateKey: string; optionKey: string }>;
      navigation: { nextUnitKey: string | null; canGoNext: boolean };
    };
  }>(`/api/v1/participant/sessions/${participantSessionId}/current-state`);

  const initialState = await readState();
  assert.deepEqual(initialState.body.currentRunState.testRun.bookletStates, {
    level: "advanced",
    quality: "basic",
    numeric: "low"
  });
  assert.deepEqual(
    initialState.body.currentRunState.bookletUnits.map(unit => unit.unitKey),
    ["decision-unit", "advanced-unit", "finish-unit"]
  );
  assert.deepEqual(
    initialState.body.currentRunState.adaptiveStates.map(state => [
      state.stateKey,
      state.optionKey
    ]),
    [["level", "advanced"], ["quality", "basic"], ["numeric", "low"]]
  );
  assert.equal(initialState.body.currentRunState.navigation.nextUnitKey, "advanced-unit");

  const hiddenJump = await requestJson<{
    error: string;
    details?: { deniedReasons?: string[] };
  }>(`/api/v1/participant/test-runs/${testRunId}/save-progress`, {
    method: "POST",
    body: { currentUnitKey: "professional-unit", status: "running" }
  });
  assert.equal(hiddenJump.status, 409);
  assert.equal(hiddenJump.body.error, "booklet_navigation_denied");
  assert.deepEqual(hiddenJump.body.details?.deniedReasons, ["adaptive_unit_hidden"]);

  const hiddenMonitorGoto = await issueMonitorCommandAndExecute<{ error: string }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/monitor/open-runs/${testRunId}/commands`,
    {
      method: "POST",
      body: {
        commandType: "goto",
        targetUnitKey: "professional-unit",
        actorId: "adaptive-monitor"
      }
    }
  );
  assert.equal(hiddenMonitorGoto.status, 409);
  assert.equal(hiddenMonitorGoto.body.error, "monitor_goto_target_unit_hidden");

  const adaptiveResponse = JSON.stringify({
    kind: "verona_unit_state",
    version: 1,
    unitState: {
      unitStateDataType: "iqb-standard@1.0",
      presentationProgress: "complete",
      responseProgress: "complete",
      dataParts: {
        responses: JSON.stringify([
          { id: "derived_var", status: "VALUE_CHANGED", value: 20 },
          { id: "var3", status: "VALUE_CHANGED", value: 3 },
          { id: "var4", status: "VALUE_CHANGED", value: 3 },
          { id: "var5", status: "VALUE_CHANGED", value: 3 },
          {
            id: "coded",
            status: "CODING_COMPLETE",
            value: "answer",
            code: 2,
            score: 5
          }
        ])
      }
    }
  });
  const savedDecision = await requestJson<{
    testRun: { bookletStates: Record<string, string> };
  }>(
    `/api/v1/participant/test-runs/${testRunId}/save-progress`,
    {
      method: "POST",
      body: {
        deliveryId: "adaptive-decision-state",
        currentUnitKey: "decision-unit",
        status: "running",
        unitResponse: adaptiveResponse
      }
    }
  );
  assert.equal(savedDecision.status, 200);
  assert.deepEqual(savedDecision.body.testRun.bookletStates, {
    level: "professional",
    quality: "gold",
    numeric: "high"
  });
  const replayedDecision = await requestJson<{
    testRun: { bookletStates: Record<string, string> };
  }>(
    `/api/v1/participant/test-runs/${testRunId}/save-progress`,
    {
      method: "POST",
      body: {
        deliveryId: "adaptive-decision-state",
        currentUnitKey: "decision-unit",
        status: "running",
        unitResponse: adaptiveResponse
      }
    }
  );
  assert.equal(replayedDecision.status, 200);
  assert.deepEqual(replayedDecision.body.testRun.bookletStates, {
    level: "professional",
    quality: "gold",
    numeric: "high"
  });

  const bookletStateLogs = await requestJson<{
    items: Array<{
      testLog: {
        unitKey: string | null;
        originalUnitId: string | null;
        logKey: string;
        logContent: string;
      };
    }>;
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/test-logs?testRunId=${testRunId}&logKey=BOOKLET_STATES&limit=100`
  );
  assert.equal(bookletStateLogs.status, 200);
  assert.deepEqual(
    bookletStateLogs.body.items.map(item => ({
      unitKey: item.testLog.unitKey,
      originalUnitId: item.testLog.originalUnitId,
      logKey: item.testLog.logKey,
      bookletStates: JSON.parse(item.testLog.logContent) as Record<string, string>
    })),
    [
      {
        unitKey: null,
        originalUnitId: null,
        logKey: "BOOKLET_STATES",
        bookletStates: {
          level: "professional",
          quality: "gold",
          numeric: "high"
        }
      },
      {
        unitKey: null,
        originalUnitId: null,
        logKey: "BOOKLET_STATES",
        bookletStates: {
          level: "advanced",
          quality: "basic",
          numeric: "low"
        }
      }
    ]
  );

  const routedState = await readState();
  assert.deepEqual(routedState.body.currentRunState.testRun.bookletStates, {
    level: "professional",
    quality: "gold",
    numeric: "high"
  });
  assert.deepEqual(
    routedState.body.currentRunState.bookletUnits.map(unit => unit.unitKey),
    [
      "decision-unit",
      "professional-unit",
      "quality-unit",
      "numeric-unit",
      "finish-unit"
    ]
  );
  assert.deepEqual(
    routedState.body.currentRunState.adaptiveStates.map(state => [
      state.stateKey,
      state.optionKey
    ]),
    [["level", "professional"], ["quality", "gold"], ["numeric", "high"]]
  );
  assert.equal(routedState.body.currentRunState.navigation.nextUnitKey, "professional-unit");
  assert.equal(routedState.body.currentRunState.navigation.canGoNext, true);

  const hiddenFallbackJump = await requestJson<{
    error: string;
    details?: { deniedReasons?: string[] };
  }>(`/api/v1/participant/test-runs/${testRunId}/save-progress`, {
    method: "POST",
    body: { currentUnitKey: "beginner-unit", status: "running" }
  });
  assert.equal(hiddenFallbackJump.status, 409);
  assert.deepEqual(hiddenFallbackJump.body.details?.deniedReasons, [
    "adaptive_unit_hidden"
  ]);
  const enteredRoute = await requestJson<{
    testRun: { currentUnitKey: string | null };
  }>(`/api/v1/participant/test-runs/${testRunId}/save-progress`, {
    method: "POST",
    body: { currentUnitKey: "professional-unit", status: "running" }
  });
  assert.equal(enteredRoute.status, 200);
  assert.equal(enteredRoute.body.testRun.currentUnitKey, "professional-unit");

  const monitorRun = await requestJson<{
    studyMonitorRun: {
      testRun: { bookletStates: Record<string, string> };
      expectedUnitCount: number;
      answeredExpectedUnitCount: number;
      missingExpectedUnitCount: number;
      unexpectedResponseCount: number;
      adaptiveStates: Array<{ stateKey: string; optionKey: string }>;
      units: Array<{ unitKey: string; expected: boolean }>;
    };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/study-monitor/runs/${testRunId}`
  );
  assert.equal(monitorRun.status, 200);
  assert.deepEqual(monitorRun.body.studyMonitorRun.testRun.bookletStates, {
    level: "professional",
    quality: "gold",
    numeric: "high"
  });
  assert.deepEqual(
    monitorRun.body.studyMonitorRun.units.map(unit => [unit.unitKey, unit.expected]),
    [
      ["decision-unit", true],
      ["professional-unit", true],
      ["quality-unit", true],
      ["numeric-unit", true],
      ["finish-unit", true]
    ]
  );
  assert.equal(monitorRun.body.studyMonitorRun.expectedUnitCount, 5);
  assert.equal(monitorRun.body.studyMonitorRun.answeredExpectedUnitCount, 1);
  assert.equal(monitorRun.body.studyMonitorRun.missingExpectedUnitCount, 4);
  assert.equal(monitorRun.body.studyMonitorRun.unexpectedResponseCount, 0);
  assert.deepEqual(
    monitorRun.body.studyMonitorRun.adaptiveStates.map(state => [
      state.stateKey,
      state.optionKey
    ]),
    [["level", "professional"], ["quality", "gold"], ["numeric", "high"]]
  );

  const monitorRunCsv = await requestTextAt(
    baseUrl,
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/exports/study-monitor-runs/${testRunId}.csv`
  );
  assert.equal(monitorRunCsv.status, 200);
  assert.match(
    monitorRunCsv.body,
    /"adaptiveStates"|adaptiveStates/
  );
  assert.match(
    monitorRunCsv.body,
    /level.*professional.*quality.*gold.*numeric.*high/
  );

  const monitorParticipants = await requestJson<{
    studyMonitorParticipantMatrix: {
      rows: Array<{ loginKey: string; unitKey: string; expected: boolean }>;
    };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/study-monitor/participants`
  );
  assert.deepEqual(
    monitorParticipants.body.studyMonitorParticipantMatrix.rows
      .filter(row => row.loginKey === "adaptive-participant")
      .map(row => [row.unitKey, row.expected]),
    [
      ["decision-unit", true],
      ["finish-unit", true],
      ["numeric-unit", true],
      ["professional-unit", true],
      ["quality-unit", true]
    ]
  );

  const monitorSummary = await requestJson<{
    studyMonitorSummary: {
      unitProgress: Array<{
        unitKey: string;
        expectedRunCount: number;
        missingResponseCount: number;
      }>;
    };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/study-monitor/summary`
  );
  assert.deepEqual(
    monitorSummary.body.studyMonitorSummary.unitProgress.map(unit => [
      unit.unitKey,
      unit.expectedRunCount,
      unit.missingResponseCount
    ]),
    [
      ["decision-unit", 1, 0],
      ["finish-unit", 1, 1],
      ["numeric-unit", 1, 1],
      ["professional-unit", 1, 1],
      ["quality-unit", 1, 1]
    ]
  );

  const hiddenMonitorUnit = await requestJson<{ error: string }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/study-monitor/units/beginner-unit`
  );
  assert.equal(hiddenMonitorUnit.status, 404);
  assert.equal(hiddenMonitorUnit.body.error, "study_monitor_unit_not_found");

  const presetRoster = await requestJson<{
    items: Array<{
      loginKey: string;
      bookletStatePresets?: Record<string, Record<string, string>>;
      bookletAssignments?: Array<{
        assignmentKey: string;
        bookletKey: string;
        statePreset: Record<string, string>;
      }>;
      validationWarnings: Array<{ code: string }>;
    }>;
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/participant-roster`, {
    method: "POST",
    body: {
      rosterText: [
        "<Testtakers>",
        "  <Group id=\"adaptive-preset-group\">",
        "    <Login mode=\"run-hot-return\" name=\"adaptive-preset-participant\">",
        `      <Booklet state="level:advanced;quality:basic;numeric:low">${bookletKey}</Booklet>`,
        "    </Login>",
        "    <Login mode=\"run-hot-return\" name=\"adaptive-variant-participant\">",
        `      <Booklet state="level:advanced;quality:basic;numeric:low">${bookletKey}</Booklet>`,
        `      <Booklet state="level:beginner;quality:basic;numeric:low">${bookletKey}</Booklet>`,
        "    </Login>",
        "  </Group>",
        "</Testtakers>"
      ].join("\n")
    }
  });
  const presetRosterEntry = presetRoster.body.items.find(
    item => item.loginKey === "adaptive-preset-participant"
  );
  assert.deepEqual(presetRosterEntry?.bookletStatePresets, {
    [bookletKey]: { level: "advanced", quality: "basic", numeric: "low" }
  });
  assert.deepEqual(presetRosterEntry?.validationWarnings, []);
  const variantRosterEntry = presetRoster.body.items.find(
    item => item.loginKey === "adaptive-variant-participant"
  );
  assert.deepEqual(
    variantRosterEntry?.bookletAssignments?.map(
      assignment => assignment.assignmentKey
    ),
    [
      `${bookletKey}#level:advanced;quality:basic;numeric:low`,
      `${bookletKey}#level:beginner;quality:basic;numeric:low`
    ]
  );

  const presetSignIn = await requestJson<{
    participantSession: { participantSessionId: string };
  }>("/api/v1/participant/auth/sign-in", {
    method: "POST",
    body: {
      tenantKey,
      workspaceKey,
      loginKey: "adaptive-preset-participant"
    }
  });
  const presetSessionId = presetSignIn.body.participantSession.participantSessionId;
  const presetResume = await requestJson<{
    testRun: {
      testRunId: string;
      presetBookletStates?: Record<string, string>;
      bookletStates: Record<string, string>;
    };
  }>(`/api/v1/participant/sessions/${presetSessionId}/resume`, {
    method: "POST",
    body: {}
  });
  assert.deepEqual(presetResume.body.testRun.presetBookletStates, {
    level: "advanced",
    quality: "basic",
    numeric: "low"
  });
  assert.deepEqual(presetResume.body.testRun.bookletStates, {
    level: "advanced",
    quality: "basic",
    numeric: "low"
  });
  const presetRunId = presetResume.body.testRun.testRunId;

  const readPresetState = () => requestJson<{
    currentRunState: {
      testRun: { bookletStates: Record<string, string> };
      bookletUnits: Array<{ unitKey: string }>;
      adaptiveStates: Array<{ stateKey: string; optionKey: string }>;
    };
  }>(`/api/v1/participant/sessions/${presetSessionId}/current-state`);
  const initialPresetState = await readPresetState();
  assert.deepEqual(
    initialPresetState.body.currentRunState.bookletUnits.map(unit => unit.unitKey),
    ["decision-unit", "advanced-unit", "finish-unit"]
  );
  assert.deepEqual(
    initialPresetState.body.currentRunState.adaptiveStates.map(state => [
      state.stateKey,
      state.optionKey
    ]),
    [["level", "advanced"], ["quality", "basic"], ["numeric", "low"]]
  );

  await requestJson(`/api/v1/participant/test-runs/${presetRunId}/save-progress`, {
    method: "POST",
    body: {
      currentUnitKey: "decision-unit",
      status: "running",
      unitResponse: adaptiveResponse
    }
  });
  const routedPresetState = await readPresetState();
  assert.deepEqual(routedPresetState.body.currentRunState.testRun.bookletStates, {
    level: "advanced",
    quality: "basic",
    numeric: "low"
  });
  assert.deepEqual(
    routedPresetState.body.currentRunState.bookletUnits.map(unit => unit.unitKey),
    ["decision-unit", "advanced-unit", "finish-unit"]
  );

  const presetMonitorRun = await requestJson<{
    studyMonitorRun: {
      testRun: { bookletStates: Record<string, string> };
      adaptiveStates: Array<{ stateKey: string; optionKey: string }>;
      expectedUnitCount: number;
    };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/study-monitor/runs/${presetRunId}`
  );
  assert.equal(presetMonitorRun.body.studyMonitorRun.expectedUnitCount, 3);
  assert.deepEqual(presetMonitorRun.body.studyMonitorRun.testRun.bookletStates, {
    level: "advanced",
    quality: "basic",
    numeric: "low"
  });
  assert.deepEqual(
    presetMonitorRun.body.studyMonitorRun.adaptiveStates.map(state => [
      state.stateKey,
      state.optionKey
    ]),
    [["level", "advanced"], ["quality", "basic"], ["numeric", "low"]]
  );

  const variantSignIn = await requestJson<{
    participantSession: { participantSessionId: string };
    booklets: Array<{
      bookletKey: string;
      sourceBookletKey: string;
      statePreset: Record<string, string>;
      status: string;
    }>;
  }>("/api/v1/participant/auth/sign-in", {
    method: "POST",
    body: { tenantKey, workspaceKey, loginKey: "adaptive-variant-participant" }
  });
  const variantSessionId =
    variantSignIn.body.participantSession.participantSessionId;
  assert.deepEqual(
    variantSignIn.body.booklets.map(booklet => [
      booklet.bookletKey,
      booklet.sourceBookletKey,
      booklet.status
    ]),
    [
      [`${bookletKey}#level:advanced;quality:basic;numeric:low`, bookletKey, "available"],
      [`${bookletKey}#level:beginner;quality:basic;numeric:low`, bookletKey, "available"]
    ]
  );

  const firstVariantAssignmentKey = variantSignIn.body.booklets[0]!.bookletKey;
  const firstVariantRun = await requestJson<{
    testRun: {
      testRunId: string;
      bookletKey: string;
      bookletAssignmentKey: string;
      presetBookletStates: Record<string, string>;
      bookletStates: Record<string, string>;
    };
  }>(`/api/v1/participant/sessions/${variantSessionId}/resume`, {
    method: "POST",
    body: { bookletKey: firstVariantAssignmentKey }
  });
  assert.equal(firstVariantRun.body.testRun.bookletKey, bookletKey);
  assert.equal(
    firstVariantRun.body.testRun.bookletAssignmentKey,
    firstVariantAssignmentKey
  );
  assert.equal(firstVariantRun.body.testRun.presetBookletStates.level, "advanced");
  assert.equal(firstVariantRun.body.testRun.bookletStates.level, "advanced");
  const exactVariantAnswer = "Owned variant answer: ä/β, exact bytes retained";
  const savedVariant = await requestJson<{ testRun: { unitResponses: Record<string, string> } }>(
    `/api/v1/participant/test-runs/${firstVariantRun.body.testRun.testRunId}/save-progress`,
    { method: "POST", body: { currentUnitKey: "decision-unit", unitResponse: exactVariantAnswer, status: "running" } }
  );
  assert.equal(savedVariant.status, 200);
  const returnedVariant = await requestJson<{ testRun: { status: string } }>(
    `/api/v1/participant/test-runs/${firstVariantRun.body.testRun.testRunId}/return-to-starter`,
    { method: "POST", body: {} }
  );
  assert.equal(returnedVariant.status, 200);
  assert.equal(returnedVariant.body.testRun.status, "paused");
  const resumedVariant = await requestJson<{
    testRun: {
      testRunId: string;
      status: string;
      bookletAssignmentKey: string;
      unitResponses: Record<string, string>;
      presetBookletStates: Record<string, string>;
      bookletStates: Record<string, string>;
    };
  }>(`/api/v1/participant/sessions/${variantSessionId}/resume`, {
    method: "POST", body: { bookletKey: firstVariantAssignmentKey }
  });
  assert.equal(resumedVariant.status, 200, "The same preset assignment must resume its exact existing run.");
  assert.equal(resumedVariant.body.testRun.testRunId, firstVariantRun.body.testRun.testRunId);
  assert.equal(resumedVariant.body.testRun.status, "running");
  assert.equal(resumedVariant.body.testRun.bookletAssignmentKey, firstVariantAssignmentKey);
  assert.deepEqual(resumedVariant.body.testRun.unitResponses, { "decision-unit": exactVariantAnswer });
  assert.deepEqual(resumedVariant.body.testRun.presetBookletStates, firstVariantRun.body.testRun.presetBookletStates);
  assert.deepEqual(resumedVariant.body.testRun.bookletStates, firstVariantRun.body.testRun.bookletStates);
  await requestJson(`/api/v1/participant/test-runs/${firstVariantRun.body.testRun.testRunId}/return-to-starter`,
    { method: "POST", body: {} });
  const otherVariantWhileOpen = await requestJson<{ testRun: { testRunId: string; bookletAssignmentKey: string } }>(
    `/api/v1/participant/sessions/${variantSessionId}/resume`,
    { method: "POST", body: { bookletKey: variantSignIn.body.booklets[1]!.bookletKey } }
  );
  assert.equal(otherVariantWhileOpen.status, 200, "A safely left unfinished variant cannot block another assigned variant.");
  assert.notEqual(otherVariantWhileOpen.body.testRun.testRunId, firstVariantRun.body.testRun.testRunId);
  assert.equal(otherVariantWhileOpen.body.testRun.bookletAssignmentKey, variantSignIn.body.booklets[1]!.bookletKey);
  const exactOtherVariantAnswer = "Independent beginner bytes: 漢字/β  ";
  await requestJson(`/api/v1/participant/test-runs/${otherVariantWhileOpen.body.testRun.testRunId}/save-progress`,
    { method: "POST", body: { currentUnitKey: "decision-unit", unitResponse: exactOtherVariantAnswer, status: "running" } });
  await requestJson(`/api/v1/participant/test-runs/${otherVariantWhileOpen.body.testRun.testRunId}/return-to-starter`,
    { method: "POST", body: {} });
  const switchedBack = await requestJson<{ testRun: { testRunId: string; unitResponses: Record<string, string> } }>(
    `/api/v1/participant/sessions/${variantSessionId}/resume`,
    { method: "POST", body: { bookletKey: firstVariantAssignmentKey } });
  assert.equal(switchedBack.status, 200);
  assert.equal(switchedBack.body.testRun.testRunId, firstVariantRun.body.testRun.testRunId);
  assert.deepEqual(switchedBack.body.testRun.unitResponses, { "decision-unit": exactVariantAnswer });
  await requestJson(
    `/api/v1/participant/test-runs/${firstVariantRun.body.testRun.testRunId}/complete`,
    { method: "POST", body: {} }
  );

  const variantRuntimeAfterFirst = await requestJson<{
    runtimeState: {
      runtimeStatus: string;
      booklets: Array<{ bookletKey: string; status: string }>;
    };
  }>(`/api/v1/participant/sessions/${variantSessionId}/runtime-state`);
  assert.equal(
    variantRuntimeAfterFirst.body.runtimeState.runtimeStatus,
    "in_progress"
  );
  assert.deepEqual(
    variantRuntimeAfterFirst.body.runtimeState.booklets.map(booklet => [
      booklet.bookletKey,
      booklet.status
    ]),
    [
      [firstVariantAssignmentKey, "completed"],
      [`${bookletKey}#level:beginner;quality:basic;numeric:low`, "in_progress"]
    ]
  );

  const secondVariantAssignmentKey =
    variantRuntimeAfterFirst.body.runtimeState.booklets[1]!.bookletKey;
  const secondVariantRun = await requestJson<{
    testRun: {
      testRunId: string;
      bookletAssignmentKey: string;
      presetBookletStates: Record<string, string>;
      bookletStates: Record<string, string>;
    };
  }>(`/api/v1/participant/sessions/${variantSessionId}/resume`, {
    method: "POST",
    body: { bookletKey: secondVariantAssignmentKey }
  });
  assert.equal(
    secondVariantRun.body.testRun.bookletAssignmentKey,
    secondVariantAssignmentKey
  );
  assert.equal(secondVariantRun.body.testRun.presetBookletStates.level, "beginner");
  assert.equal(secondVariantRun.body.testRun.bookletStates.level, "beginner");
  assert.equal(secondVariantRun.body.testRun.testRunId, otherVariantWhileOpen.body.testRun.testRunId);
  const exactOtherVariantState = await requestJson<{ currentRunState: { testRun: { unitResponses: Record<string, string> } } }>(
    `/api/v1/participant/sessions/${variantSessionId}/current-state?testRunId=${secondVariantRun.body.testRun.testRunId}`);
  assert.deepEqual(exactOtherVariantState.body.currentRunState.testRun.unitResponses, { "decision-unit": exactOtherVariantAnswer });
  const variantOpenRuns = await requestJson<{
    items: Array<{
      testRunId: string;
      bookletKey: string;
      bookletAssignmentKey: string;
      bookletStates: Record<string, string>;
    }>;
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/monitor/open-runs?loginKey=adaptive-variant-participant`
  );
  assert.equal(variantOpenRuns.status, 200);
  assert.equal(variantOpenRuns.body.items.length, 1);
  assert.equal(
    variantOpenRuns.body.items[0]?.testRunId,
    secondVariantRun.body.testRun.testRunId
  );
  assert.equal(variantOpenRuns.body.items[0]?.bookletKey, bookletKey);
  assert.equal(
    variantOpenRuns.body.items[0]?.bookletAssignmentKey,
    secondVariantAssignmentKey
  );
  assert.equal(variantOpenRuns.body.items[0]?.bookletStates.level, "beginner");

  const variantOpenRunsCsv = await requestTextAt(
    baseUrl,
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/exports/open-runs.csv?loginKey=adaptive-variant-participant`
  );
  assert.equal(variantOpenRunsCsv.status, 200);
  assert.match(variantOpenRunsCsv.body, /bookletStates/);
  assert.match(
    variantOpenRunsCsv.body,
    /level.*beginner.*quality.*basic.*numeric.*low/
  );
}
