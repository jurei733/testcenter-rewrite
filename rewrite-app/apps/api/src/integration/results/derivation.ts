import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { originalTestcenterCorpusRoot } from "../fixtures/corpus.js";
import { createZipBase64 } from "../fixtures/zip.js";
import type { IntegrationHttp } from "../http.js";

export async function checkAdaptiveCoding(
  { requestJson }: Pick<IntegrationHttp, "requestJson">
): Promise<void> {
  const tenantKey = "integration-tenant-adaptive-coding";
  const workspaceKey = "integration-workspace-adaptive-coding";
  const bookletKey = "BOOKLET.ADAPTIVE.CODING";
  const createBaseCoding = (
    id: string,
    matches: Array<{ value: string; code: number; score: number }>
  ) => ({
    id,
    alias: id,
    label: "",
    sourceType: "BASE",
    sourceParameters: { solverExpression: "", processing: [] },
    deriveSources: [],
    processing: [],
    fragmenting: "",
    manualInstruction: "",
    codeModel: "NONE",
    codes: [
      ...matches.map(match => ({
        id: match.code,
        type: match.score === 100 ? "FULL_CREDIT" : "PARTIAL_CREDIT",
        label: "",
        score: match.score,
        ruleSetOperatorAnd: false,
        ruleSets: [
          {
            ruleOperatorAnd: true,
            rules: [{ method: "MATCH", parameters: [match.value] }]
          }
        ],
        manualInstruction: ""
      })),
      {
        id: 0,
        type: "RESIDUAL_AUTO",
        label: "",
        score: 0,
        ruleSetOperatorAnd: false,
        ruleSets: [],
        manualInstruction: ""
      }
    ]
  });
  const codingSchemeDocument = JSON.stringify({
    version: "3.0",
    variableCodings: [
      createBaseCoding("var1", [{ value: "a", code: 1, score: 100 }]),
      createBaseCoding("var2", [
        { value: "a", code: 1, score: 100 },
        { value: "b", code: 2, score: 50 }
      ]),
      {
        id: "derived_var",
        alias: "derived_var",
        label: "",
        sourceType: "SUM_SCORE",
        sourceParameters: { solverExpression: "", processing: [] },
        deriveSources: ["var1", "var2"],
        processing: [],
        codeModel: "NONE",
        manualInstruction: "",
        page: "",
        codes: []
      }
    ]
  });
  const zipPayload = createZipBase64([
    {
      fileName: "export/imsmanifest.xml",
      content: `
        <manifest>
          <resources>
            <resource identifier="${bookletKey}" href="booklets/Booklet-adaptive-coding.xml" />
            <resource identifier="UNIT.DECISION" href="units/Unit-decision.xml" />
          </resources>
        </manifest>
      `
    },
    {
      fileName: "export/booklets/Booklet-adaptive-coding.xml",
      content: `
        <Booklet>
          <Metadata><Id>${bookletKey}</Id><Label>Adaptive Coding Booklet</Label></Metadata>
          <States>
            <State id="route" label="Server-coded route">
              <Option id="professional" label="Professional">
                <If><Value of="derived_var" from="decision-unit"/><Is greaterThan="149"/></If>
                <If><Code of="var2" from="decision-unit"/><Is equal="2"/></If>
                <If><Score of="var1" from="decision-unit"/><Is greaterThan="99"/></If>
              </Option>
              <Option id="basic" label="Basic"/>
            </State>
            <State id="coding-status" label="Server coding status">
              <Option id="complete" label="Coding complete">
                <If><Status of="var1" from="decision-unit"/><Is equal="CODING_COMPLETE"/></If>
              </Option>
              <Option id="pending" label="Coding pending"/>
            </State>
            <State id="coding-rank" label="Server coding rank">
              <Option id="complete" label="Past coding errors">
                <If><Status of="var1" from="decision-unit"/><Is greaterThan="10"/></If>
              </Option>
              <Option id="pending" label="Before coding complete"/>
            </State>
            <State id="initial-status" label="Initial response status">
              <Option id="unset" label="Not answered">
                <If><Status of="var1" from="decision-unit"/><Is equal="UNSET"/></If>
              </Option>
              <Option id="answered" label="Answered"/>
            </State>
            <State id="initial-value" label="Initial response value">
              <Option id="null" label="No value">
                <If><Value of="var1" from="decision-unit"/><Is equal="null"/></If>
              </Option>
              <Option id="answered" label="Has value"/>
            </State>
            <State id="initial-score" label="Initial score fallback">
              <Option id="fallback" label="Fallback score">
                <If><Score of="var1" from="decision-unit" or="17"/><Is equal="17"/></If>
              </Option>
              <Option id="scored" label="Coded score"/>
            </State>
          </States>
          <Units>
            <Unit id="UNIT.DECISION" alias="decision-unit" label="Decision Unit"/>
            <Testlet id="professional-block">
              <Restrictions><Show if="route" is="professional"/></Restrictions>
              <Unit id="UNIT.PROFESSIONAL" alias="professional-unit" label="Professional Unit"/>
            </Testlet>
            <Testlet id="basic-block">
              <Restrictions><Show if="route" is="basic"/></Restrictions>
              <Unit id="UNIT.BASIC" alias="basic-unit" label="Basic Unit"/>
            </Testlet>
          </Units>
        </Booklet>
      `
    },
    {
      fileName: "export/units/Unit-decision.xml",
      content: `
        <Unit>
          <Metadata><Id>UNIT.DECISION</Id><Label>Decision Unit</Label></Metadata>
          <Definition player="verona-player-simple@6.0"><![CDATA[<p>Decision</p>]]></Definition>
          <CodingSchemeRef schemer="iqb-schemer@2.1" schemeType="iqb@3.0">../schemes/coding-scheme.vocs.json</CodingSchemeRef>
          <BaseVariables>
            <Variable id="var1" type="string"/>
            <Variable id="var2" type="string"/>
          </BaseVariables>
          <DerivedVariables><Variable id="derived_var" type="number"/></DerivedVariables>
        </Unit>
      `
    },
    {
      fileName: "export/schemes/coding-scheme.vocs.json",
      content: codingSchemeDocument
    }
  ]);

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
      fileName: "adaptive-coding-export.zip",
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
            unitEntries: Array<{
              unitKey: string;
              codingScheme?: { version?: string; variableCodings: unknown[] };
            }>;
          }>;
        };
      };
    };
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/content-releases/${contentReleaseId}`);
  const decisionUnit =
    releaseDetail.body.contentReleaseDetail.contentRelease.runtimeSnapshot
      .bookletEntries[0]?.unitEntries.find(unit => unit.unitKey === "decision-unit");
  assert.equal(decisionUnit?.codingScheme?.version, "3.0");
  assert.equal(decisionUnit?.codingScheme?.variableCodings.length, 3);

  await requestJson(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/content-releases/${contentReleaseId}/activate`,
    { method: "POST", body: {} }
  );
  const signIn = await requestJson<{
    participantSession: { participantSessionId: string };
  }>("/api/v1/participant/auth/sign-in", {
    method: "POST",
    body: { tenantKey, workspaceKey, loginKey: "adaptive-coding-participant" }
  });
  const participantSessionId = signIn.body.participantSession.participantSessionId;
  const resume = await requestJson<{
    testRun: { testRunId: string; bookletStates: Record<string, string> };
  }>(`/api/v1/participant/sessions/${participantSessionId}/resume`, {
    method: "POST",
    body: { bookletKey }
  });
  assert.deepEqual(resume.body.testRun.bookletStates, {
    route: "basic",
    "coding-status": "pending",
    "coding-rank": "pending",
    "initial-status": "unset",
    "initial-value": "null",
    "initial-score": "fallback"
  });

  const rawPlayerResponse = JSON.stringify({
    kind: "verona_unit_state",
    version: 1,
    unitState: {
      unitStateDataType: "iqb-standard@1.0",
      presentationProgress: "complete",
      responseProgress: "complete",
      dataParts: {
        firstSubform: JSON.stringify([
          {
            id: "var1",
            status: "VALUE_CHANGED",
            value: "not-a",
            subform: "form-a"
          },
          {
            id: "var2",
            status: "VALUE_CHANGED",
            value: "a",
            subform: "form-a"
          }
        ]),
        secondSubform: JSON.stringify([
          {
            id: "var1",
            status: "VALUE_CHANGED",
            value: "a",
            subform: "form-b"
          },
          {
            id: "var2",
            status: "VALUE_CHANGED",
            value: "b",
            subform: "form-b"
          }
        ])
      }
    }
  });
  const saveResult = await requestJson<{
    testRun: {
      bookletStates: Record<string, string>;
      unitResponses: Record<string, string>;
    };
  }>(`/api/v1/participant/test-runs/${resume.body.testRun.testRunId}/save-progress`, {
    method: "POST",
    body: {
      currentUnitKey: "decision-unit",
      status: "running",
      unitResponse: rawPlayerResponse
    }
  });
  assert.equal(saveResult.status, 200);
  assert.deepEqual(saveResult.body.testRun.bookletStates, {
    route: "professional",
    "coding-status": "complete",
    "coding-rank": "complete",
    "initial-status": "answered",
    "initial-value": "answered",
    "initial-score": "scored"
  });
  assert.equal(
    saveResult.body.testRun.unitResponses["decision-unit"],
    rawPlayerResponse
  );

  const currentState = await requestJson<{
    currentRunState: {
      bookletUnits: Array<{ unitKey: string }>;
      adaptiveStates: Array<{ stateKey: string; optionKey: string }>;
    };
  }>(`/api/v1/participant/sessions/${participantSessionId}/current-state`);
  assert.deepEqual(
    currentState.body.currentRunState.bookletUnits.map(unit => unit.unitKey),
    ["decision-unit", "professional-unit"]
  );
  assert.deepEqual(currentState.body.currentRunState.adaptiveStates, [
    {
      stateKey: "route",
      displayLabel: "Server-coded route",
      optionKey: "professional",
      optionLabel: "Professional",
      automaticOptionKey: "professional",
      automaticOptionLabel: "Professional",
      overrideOptionKey: null,
      options: [
        { optionKey: "professional", displayLabel: "Professional" },
        { optionKey: "basic", displayLabel: "Basic" }
      ]
    },
    {
      stateKey: "coding-status",
      displayLabel: "Server coding status",
      optionKey: "complete",
      optionLabel: "Coding complete",
      automaticOptionKey: "complete",
      automaticOptionLabel: "Coding complete",
      overrideOptionKey: null,
      options: [
        { optionKey: "complete", displayLabel: "Coding complete" },
        { optionKey: "pending", displayLabel: "Coding pending" }
      ]
    },
    {
      stateKey: "coding-rank",
      displayLabel: "Server coding rank",
      optionKey: "complete",
      optionLabel: "Past coding errors",
      automaticOptionKey: "complete",
      automaticOptionLabel: "Past coding errors",
      overrideOptionKey: null,
      options: [
        { optionKey: "complete", displayLabel: "Past coding errors" },
        { optionKey: "pending", displayLabel: "Before coding complete" }
      ]
    },
    {
      stateKey: "initial-status",
      displayLabel: "Initial response status",
      optionKey: "answered",
      optionLabel: "Answered",
      automaticOptionKey: "answered",
      automaticOptionLabel: "Answered",
      overrideOptionKey: null,
      options: [
        { optionKey: "unset", displayLabel: "Not answered" },
        { optionKey: "answered", displayLabel: "Answered" }
      ]
    },
    {
      stateKey: "initial-value",
      displayLabel: "Initial response value",
      optionKey: "answered",
      optionLabel: "Has value",
      automaticOptionKey: "answered",
      automaticOptionLabel: "Has value",
      overrideOptionKey: null,
      options: [
        { optionKey: "null", displayLabel: "No value" },
        { optionKey: "answered", displayLabel: "Has value" }
      ]
    },
    {
      stateKey: "initial-score",
      displayLabel: "Initial score fallback",
      optionKey: "scored",
      optionLabel: "Coded score",
      automaticOptionKey: "scored",
      automaticOptionLabel: "Coded score",
      overrideOptionKey: null,
      options: [
        { optionKey: "fallback", displayLabel: "Fallback score" },
        { optionKey: "scored", displayLabel: "Coded score" }
      ]
    }
  ]);
}

export async function checkSolverCoding(
  { requestJson }: Pick<IntegrationHttp, "requestJson">
): Promise<void> {
  type CodingSchemePackage = {
    schemeFixture: string;
    inputFixture: string;
    outcomeFixture: string;
    expectedStates: Record<string, string>;
  };
  const corpus = JSON.parse(
    readFileSync(resolve(originalTestcenterCorpusRoot, "corpus.json"), "utf8")
  ) as { codingSchemePackages: CodingSchemePackage[] };
  const expectation = corpus.codingSchemePackages[0];
  assert.ok(expectation);
  const codingSchemeDocument = readFileSync(
    resolve(originalTestcenterCorpusRoot, expectation.schemeFixture),
    "utf8"
  );
  const inputResponses = JSON.parse(
    readFileSync(
      resolve(originalTestcenterCorpusRoot, expectation.inputFixture),
      "utf8"
    )
  ) as Array<{ id: string; status: string; value: unknown }>;
  const officialOutcome = JSON.parse(
    readFileSync(
      resolve(originalTestcenterCorpusRoot, expectation.outcomeFixture),
      "utf8"
    )
  ) as Array<{
    id: string;
    status: string;
    value: unknown;
    code?: number;
    score?: number;
  }>;
  assert.deepEqual(officialOutcome, [
    {
      id: "b1_alias",
      status: "CODING_COMPLETE",
      value: "111",
      code: 1,
      score: 1
    },
    { id: "b2_alias", status: "CODING_INCOMPLETE", value: "10" },
    {
      id: "b3_alias",
      status: "CODING_COMPLETE",
      value: "555",
      code: 1,
      score: 7
    },
    { id: "d1", value: 1124, status: "NO_CODING" },
    { id: "d2", value: null, status: "DERIVE_ERROR" },
    { id: "d3", value: null, status: "DERIVE_ERROR" },
    {
      id: "d4",
      value: 111.01801801801801,
      status: "NO_CODING"
    },
    { id: "d5", value: null, status: "DERIVE_ERROR" }
  ]);

  const tenantKey = "integration-tenant-official-solver";
  const workspaceKey = "integration-workspace-official-solver";
  const bookletKey = "BOOKLET.IQB.SOLVER";
  const zipPayload = createZipBase64([
    {
      fileName: "export/imsmanifest.xml",
      content: `
        <manifest>
          <resources>
            <resource identifier="${bookletKey}" href="booklets/Booklet-solver.xml" />
            <resource identifier="UNIT.IQB.SOLVER" href="units/Unit-solver.xml" />
            <resource identifier="solver.json" href="schemes/solver.json" />
          </resources>
        </manifest>
      `
    },
    {
      fileName: "export/booklets/Booklet-solver.xml",
      content: `
        <Booklet>
          <Metadata><Id>${bookletKey}</Id><Label>Official IQB Solver</Label></Metadata>
          <States>
            <State id="solver-value" label="Chained solver value">
              <Option id="calculated" label="Calculated">
                <If><Value of="d1" from="decision-unit"/><Is greaterThan="1123"/></If>
              </Option>
              <Option id="pending" label="Pending"/>
            </State>
            <State id="solver-error" label="Solver error">
              <Option id="derive-error" label="Derive error">
                <If><Status of="d2" from="decision-unit"/><Is equal="DERIVE_ERROR"/></If>
              </Option>
              <Option id="pending" label="Pending"/>
            </State>
            <State id="solver-decimal" label="Solver decimal">
              <Option id="calculated" label="Calculated">
                <If><Value of="d4" from="decision-unit"/><Is greaterThan="111"/></If>
              </Option>
              <Option id="pending" label="Pending"/>
            </State>
            <State id="alias-code" label="Alias code">
              <Option id="coded" label="Coded">
                <If><Code of="b1_alias" from="decision-unit"/><Is equal="1"/></If>
              </Option>
              <Option id="pending" label="Pending"/>
            </State>
            <State id="alias-score" label="Alias score">
              <Option id="scored" label="Scored">
                <If><Score of="b3_alias" from="decision-unit"/><Is greaterThan="6"/></If>
              </Option>
              <Option id="pending" label="Pending"/>
            </State>
          </States>
          <Units>
            <Unit id="UNIT.IQB.SOLVER" alias="decision-unit" label="Solver Decision Unit"/>
            <Testlet id="calculated-block">
              <Restrictions><Show if="solver-value" is="calculated"/></Restrictions>
              <Unit id="UNIT.CALCULATED" alias="calculated-unit" label="Calculated Route"/>
            </Testlet>
            <Testlet id="pending-block">
              <Restrictions><Show if="solver-value" is="pending"/></Restrictions>
              <Unit id="UNIT.PENDING" alias="pending-unit" label="Pending Route"/>
            </Testlet>
          </Units>
        </Booklet>
      `
    },
    {
      fileName: "export/units/Unit-solver.xml",
      content: `
        <Unit>
          <Metadata><Id>UNIT.IQB.SOLVER</Id><Label>Official IQB Solver Unit</Label></Metadata>
          <Definition player="verona-player-simple@6.0"><![CDATA[<p>Solver</p>]]></Definition>
          <CodingSchemeRef schemer="iqb-schemer@2.1" schemeType="iqb@2.0">../schemes/solver.json</CodingSchemeRef>
          <BaseVariables>
            <Variable id="b1_alias" type="string"/>
            <Variable id="b2_alias" type="string"/>
            <Variable id="b3_alias" type="string"/>
          </BaseVariables>
          <DerivedVariables>
            <Variable id="d1" type="number"/>
            <Variable id="d2" type="number"/>
            <Variable id="d3" type="boolean"/>
            <Variable id="d4" type="number"/>
            <Variable id="d5" type="number"/>
          </DerivedVariables>
        </Unit>
      `
    },
    {
      fileName: "export/schemes/solver.json",
      content: codingSchemeDocument
    }
  ]);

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
      fileName: "official-iqb-solver.zip",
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
  assert.equal(
    importResult.body.importJob.status,
    "completed",
    JSON.stringify(importResult.body.importJob.diagnostics)
  );
  assert.deepEqual(importResult.body.importJob.diagnostics, []);
  const contentReleaseId = importResult.body.stagedContentRelease?.contentReleaseId;
  assert.ok(contentReleaseId);

  const releaseDetail = await requestJson<{
    contentReleaseDetail: {
      contentRelease: {
        runtimeSnapshot: {
          bookletEntries: Array<{
            unitEntries: Array<{
              unitKey: string;
              codingScheme?: { version?: string; variableCodings: unknown[] };
            }>;
          }>;
        };
      };
    };
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/content-releases/${contentReleaseId}`);
  const decisionUnit =
    releaseDetail.body.contentReleaseDetail.contentRelease.runtimeSnapshot
      .bookletEntries[0]?.unitEntries.find(unit => unit.unitKey === "decision-unit");
  assert.equal(decisionUnit?.codingScheme?.version, undefined);
  assert.equal(decisionUnit?.codingScheme?.variableCodings.length, 8);

  const activate = await requestJson(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/content-releases/${contentReleaseId}/activate`,
    { method: "POST", body: {} }
  );
  assert.equal(activate.status, 200);
  const signIn = await requestJson<{
    participantSession: { participantSessionId: string };
  }>("/api/v1/participant/auth/sign-in", {
    method: "POST",
    body: { tenantKey, workspaceKey, loginKey: "official-solver-participant" }
  });
  assert.equal(signIn.status, 200);
  const participantSessionId = signIn.body.participantSession.participantSessionId;
  const resume = await requestJson<{
    testRun: { testRunId: string; bookletStates: Record<string, string> };
  }>(`/api/v1/participant/sessions/${participantSessionId}/resume`, {
    method: "POST",
    body: { bookletKey }
  });
  assert.deepEqual(resume.body.testRun.bookletStates, {
    "solver-value": "pending",
    "solver-error": "pending",
    "solver-decimal": "pending",
    "alias-code": "pending",
    "alias-score": "pending"
  });

  const rawPlayerResponse = JSON.stringify({
    kind: "verona_unit_state",
    version: 1,
    unitState: {
      unitStateDataType: "iqb-standard@1.0",
      presentationProgress: "complete",
      responseProgress: "complete",
      dataParts: { responses: JSON.stringify(inputResponses) }
    }
  });
  const saveResult = await requestJson<{
    testRun: {
      bookletStates: Record<string, string>;
      unitResponses: Record<string, string>;
    };
  }>(`/api/v1/participant/test-runs/${resume.body.testRun.testRunId}/save-progress`, {
    method: "POST",
    body: {
      currentUnitKey: "decision-unit",
      status: "running",
      unitResponse: rawPlayerResponse
    }
  });
  assert.equal(saveResult.status, 200);
  assert.deepEqual(saveResult.body.testRun.bookletStates, expectation.expectedStates);
  assert.equal(
    saveResult.body.testRun.unitResponses["decision-unit"],
    rawPlayerResponse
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
    ["decision-unit", "calculated-unit"]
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
    "calculated-unit"
  );
}

export async function checkUniqueValues(
  { requestJson }: Pick<IntegrationHttp, "requestJson">
): Promise<void> {
  type CodingSchemePackage = {
    family: string;
    schemeFixture: string;
    inputFixture: string;
    outcomeFixture: string;
    expectedStates: Record<string, string>;
  };
  const corpus = JSON.parse(
    readFileSync(resolve(originalTestcenterCorpusRoot, "corpus.json"), "utf8")
  ) as { codingSchemePackages: CodingSchemePackage[] };
  const expectation = corpus.codingSchemePackages.find(
    codingPackage => codingPackage.family === "unique-values-processing"
  );
  assert.ok(expectation);
  const codingSchemeDocument = readFileSync(
    resolve(originalTestcenterCorpusRoot, expectation.schemeFixture),
    "utf8"
  );
  const inputResponses = JSON.parse(
    readFileSync(
      resolve(originalTestcenterCorpusRoot, expectation.inputFixture),
      "utf8"
    )
  ) as Array<{ id: string; status: string; value: unknown }>;
  const officialOutcome = JSON.parse(
    readFileSync(
      resolve(originalTestcenterCorpusRoot, expectation.outcomeFixture),
      "utf8"
    )
  ) as Array<{
    id: string;
    status: string;
    value: unknown;
    code?: number;
    score?: number;
  }>;
  const outcomeById = new Map(
    officialOutcome.map(variable => [variable.id, variable])
  );
  assert.deepEqual(outcomeById.get("d1"), {
    id: "d1",
    value: null,
    status: "DERIVE_ERROR"
  });
  assert.deepEqual(outcomeById.get("d3"), {
    id: "d3",
    value: true,
    status: "CODING_COMPLETE",
    code: 1,
    score: 7
  });
  assert.deepEqual(
    ["d2", "d4", "d5", "d6", "d7"].map(variableKey => [
      variableKey,
      outcomeById.get(variableKey)?.value,
      outcomeById.get(variableKey)?.status
    ]),
    [
      ["d2", true, "NO_CODING"],
      ["d4", false, "NO_CODING"],
      ["d5", true, "NO_CODING"],
      ["d6", false, "NO_CODING"],
      ["d7", true, "NO_CODING"]
    ]
  );

  const states = [
    {
      key: "dependency-error",
      label: "Dependency error",
      option: "derive-error",
      optionLabel: "Derive error",
      source: "Status",
      variable: "d1",
      comparison: 'equal="DERIVE_ERROR"'
    },
    {
      key: "plain-uniqueness",
      label: "Plain uniqueness",
      option: "unique",
      optionLabel: "Unique",
      source: "Value",
      variable: "d2",
      comparison: 'equal="true"'
    },
    {
      key: "derived-code",
      label: "Derived code",
      option: "coded",
      optionLabel: "Coded",
      source: "Code",
      variable: "d3",
      comparison: 'equal="1"'
    },
    {
      key: "derived-score",
      label: "Derived score",
      option: "scored",
      optionLabel: "Scored",
      source: "Score",
      variable: "d3",
      comparison: 'greaterThan="6"'
    },
    {
      key: "all-spaces",
      label: "Remove all spaces",
      option: "duplicate",
      optionLabel: "Duplicate",
      source: "Value",
      variable: "d4",
      comparison: 'equal="false"'
    },
    {
      key: "dispensable-spaces",
      label: "Remove dispensable spaces",
      option: "unique",
      optionLabel: "Unique",
      source: "Value",
      variable: "d5",
      comparison: 'equal="true"'
    },
    {
      key: "numeric-processing",
      label: "Numeric processing",
      option: "duplicate",
      optionLabel: "Duplicate",
      source: "Value",
      variable: "d6",
      comparison: 'equal="false"'
    },
    {
      key: "combined-processing",
      label: "Combined processing",
      option: "unique",
      optionLabel: "Unique",
      source: "Value",
      variable: "d7",
      comparison: 'equal="true"'
    }
  ] as const;
  const statesDocument = states
    .map(state => `
      <State id="${state.key}" label="${state.label}">
        <Option id="${state.option}" label="${state.optionLabel}">
          <If><${state.source} of="${state.variable}" from="decision-unit"/><Is ${state.comparison}/></If>
        </Option>
        <Option id="pending" label="Pending"/>
      </State>
    `)
    .join("");
  const tenantKey = "integration-tenant-official-unique-values";
  const workspaceKey = "integration-workspace-official-unique-values";
  const bookletKey = "BOOKLET.IQB.UNIQUE-VALUES";
  const zipPayload = createZipBase64([
    {
      fileName: "export/imsmanifest.xml",
      content: `
        <manifest>
          <resources>
            <resource identifier="${bookletKey}" href="booklets/Booklet-unique-values.xml" />
            <resource identifier="UNIT.IQB.UNIQUE-VALUES" href="units/Unit-unique-values.xml" />
            <resource identifier="unique-values.json" href="schemes/unique-values.json" />
          </resources>
        </manifest>
      `
    },
    {
      fileName: "export/booklets/Booklet-unique-values.xml",
      content: `
        <Booklet>
          <Metadata><Id>${bookletKey}</Id><Label>Official IQB Unique Values</Label></Metadata>
          <States>${statesDocument}</States>
          <Units>
            <Unit id="UNIT.IQB.UNIQUE-VALUES" alias="decision-unit" label="Unique Values Decision Unit"/>
            <Testlet id="processed-block">
              <Restrictions><Show if="dispensable-spaces" is="unique"/></Restrictions>
              <Unit id="UNIT.PROCESSED" alias="processed-unit" label="Processed Route"/>
            </Testlet>
            <Testlet id="pending-block">
              <Restrictions><Show if="dispensable-spaces" is="pending"/></Restrictions>
              <Unit id="UNIT.PENDING" alias="pending-unit" label="Pending Route"/>
            </Testlet>
          </Units>
        </Booklet>
      `
    },
    {
      fileName: "export/units/Unit-unique-values.xml",
      content: `
        <Unit>
          <Metadata><Id>UNIT.IQB.UNIQUE-VALUES</Id><Label>Official IQB Unique Values Unit</Label></Metadata>
          <Definition player="verona-player-simple@6.0"><![CDATA[<p>Unique Values</p>]]></Definition>
          <CodingSchemeRef schemer="iqb-schemer@2.1" schemeType="iqb@2.0">../schemes/unique-values.json</CodingSchemeRef>
          <BaseVariables>
            <Variable id="b1" type="string"/>
            <Variable id="b2" type="string"/>
            <Variable id="b3" type="string"/>
          </BaseVariables>
          <DerivedVariables>
            <Variable id="d1" type="boolean"/>
            <Variable id="d2" type="boolean"/>
            <Variable id="d3" type="boolean"/>
            <Variable id="d4" type="boolean"/>
            <Variable id="d5" type="boolean"/>
            <Variable id="d6" type="boolean"/>
            <Variable id="d7" type="boolean"/>
          </DerivedVariables>
        </Unit>
      `
    },
    {
      fileName: "export/schemes/unique-values.json",
      content: codingSchemeDocument
    }
  ]);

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
      fileName: "official-iqb-unique-values.zip",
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
  assert.equal(
    importResult.body.importJob.status,
    "completed",
    JSON.stringify(importResult.body.importJob.diagnostics)
  );
  assert.deepEqual(importResult.body.importJob.diagnostics, []);
  const contentReleaseId = importResult.body.stagedContentRelease?.contentReleaseId;
  assert.ok(contentReleaseId);

  const releaseDetail = await requestJson<{
    contentReleaseDetail: {
      contentRelease: {
        runtimeSnapshot: {
          bookletEntries: Array<{
            unitEntries: Array<{
              unitKey: string;
              codingScheme?: { version?: string; variableCodings: unknown[] };
            }>;
          }>;
        };
      };
    };
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/content-releases/${contentReleaseId}`);
  const decisionUnit =
    releaseDetail.body.contentReleaseDetail.contentRelease.runtimeSnapshot
      .bookletEntries[0]?.unitEntries.find(unit => unit.unitKey === "decision-unit");
  assert.equal(decisionUnit?.codingScheme?.version, undefined);
  assert.equal(decisionUnit?.codingScheme?.variableCodings.length, 10);

  await requestJson(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/content-releases/${contentReleaseId}/activate`,
    { method: "POST", body: {} }
  );
  const signIn = await requestJson<{
    participantSession: { participantSessionId: string };
  }>("/api/v1/participant/auth/sign-in", {
    method: "POST",
    body: { tenantKey, workspaceKey, loginKey: "official-unique-values-participant" }
  });
  const participantSessionId = signIn.body.participantSession.participantSessionId;
  const resume = await requestJson<{
    testRun: { testRunId: string; bookletStates: Record<string, string> };
  }>(`/api/v1/participant/sessions/${participantSessionId}/resume`, {
    method: "POST",
    body: { bookletKey }
  });
  assert.deepEqual(
    resume.body.testRun.bookletStates,
    Object.fromEntries(states.map(state => [state.key, "pending"]))
  );

  const rawPlayerResponse = JSON.stringify({
    kind: "verona_unit_state",
    version: 1,
    unitState: {
      unitStateDataType: "iqb-standard@1.0",
      presentationProgress: "complete",
      responseProgress: "complete",
      dataParts: { responses: JSON.stringify(inputResponses) }
    }
  });
  const saveResult = await requestJson<{
    testRun: {
      bookletStates: Record<string, string>;
      unitResponses: Record<string, string>;
    };
  }>(`/api/v1/participant/test-runs/${resume.body.testRun.testRunId}/save-progress`, {
    method: "POST",
    body: {
      currentUnitKey: "decision-unit",
      status: "running",
      unitResponse: rawPlayerResponse
    }
  });
  assert.equal(saveResult.status, 200);
  assert.deepEqual(saveResult.body.testRun.bookletStates, expectation.expectedStates);
  assert.equal(
    saveResult.body.testRun.unitResponses["decision-unit"],
    rawPlayerResponse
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
    ["decision-unit", "processed-unit"]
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
    "processed-unit"
  );
}
