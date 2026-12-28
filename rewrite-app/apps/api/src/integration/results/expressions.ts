import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { CodingSchemeFactory } from "@iqb/responses";
import { CodingScheme } from "@iqbspecs/coding-scheme";
import type { Response as IqbResponse } from "@iqbspecs/response/response.interface.js";
import { originalTestcenterCorpusRoot } from "../fixtures/corpus.js";
import { type ZipFixtureEntry, createZipBase64 } from "../fixtures/zip.js";
import type { IntegrationHttp } from "../http.js";

export async function checkRegexFragments(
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
  const codingPackage = corpus.codingSchemePackages.find(
    candidate => candidate.family === "regex-fragmenting"
  );
  assert.ok(codingPackage);
  const schemeDocument = readFileSync(
    resolve(originalTestcenterCorpusRoot, codingPackage.schemeFixture),
    "utf8"
  );
  const scheme = JSON.parse(schemeDocument) as {
    version?: string;
    variableCodings: Array<{
      id: string;
      alias?: string;
      sourceType: string;
      processing?: string[];
      fragmenting?: string;
      codes: Array<{
        ruleSets: Array<{
          rules: Array<{ fragment?: number; parameters: string[] }>;
        }>;
      }>;
    }>;
  };
  assert.equal(scheme.version, undefined);
  assert.deepEqual(
    scheme.variableCodings.map(variable => [
      variable.sourceType,
      variable.fragmenting,
      variable.processing ?? [],
      variable.codes[0]?.ruleSets[0]?.rules[0]?.fragment
    ]),
    [
      ["BASE", "(\\d+)\\s*(\\w+)", [], 0],
      ["BASE", "(\\d+)\\s*(\\w+)", [], 1],
      ["BASE", "(\\d+)\\s*(\\w+)", ["IGNORE_CASE"], 1]
    ]
  );
  const inputResponses = JSON.parse(
    readFileSync(
      resolve(originalTestcenterCorpusRoot, codingPackage.inputFixture),
      "utf8"
    )
  ) as Array<{ id: string; status: string; value: unknown }>;
  const officialOutcome = JSON.parse(
    readFileSync(
      resolve(originalTestcenterCorpusRoot, codingPackage.outcomeFixture),
      "utf8"
    )
  ) as Array<{
    id: string;
    status: string;
    value: unknown;
    code?: number;
    score?: number;
  }>;
  assert.deepEqual(
    officialOutcome.map(variable => variable.id),
    scheme.variableCodings.map(variable => variable.alias ?? variable.id)
  );

  const statusCondition = (variable: string): string =>
    `<If><Status of="${variable}" from="fragment-unit"/><Is equal="CODING_COMPLETE"/></If>`;
  const numericCondition = (
    source: "Code" | "Score",
    variable: string,
    value: number
  ): string =>
    `<If><${source} of="${variable}" from="fragment-unit"/><Is equal="${value}"/></If>`;
  const codedCondition = (variable: string, code: number): string =>
    numericCondition("Code", variable, code) + statusCondition(variable);
  const stateDefinitions = [
    {
      key: "fragment-route",
      option: "matched",
      conditions:
        codedCondition("b1", 1) +
        codedCondition("b2", 1) +
        codedCondition("b3", 1) +
        numericCondition("Score", "b3", 7)
    },
    {
      key: "fragment-number-code",
      option: "full",
      conditions: codedCondition("b1", 1)
    },
    {
      key: "fragment-number-score",
      option: "one",
      conditions:
        numericCondition("Score", "b1", 1) + statusCondition("b1")
    },
    {
      key: "fragment-unit-code",
      option: "full",
      conditions: codedCondition("b2", 1)
    },
    {
      key: "fragment-unit-score",
      option: "one",
      conditions:
        numericCondition("Score", "b2", 1) + statusCondition("b2")
    },
    {
      key: "fragment-case-code",
      option: "full",
      conditions: codedCondition("b3", 1)
    },
    {
      key: "fragment-case-score",
      option: "seven",
      conditions:
        numericCondition("Score", "b3", 7) + statusCondition("b3")
    },
    {
      key: "fragment-value",
      option: "retained",
      conditions:
        `<If><Value of="b3" from="fragment-unit"/><Is equal="2 kg"/></If>` +
        statusCondition("b3")
    }
  ];
  assert.deepEqual(
    codingPackage.expectedStates,
    Object.fromEntries(
      stateDefinitions.map(state => [state.key, state.option])
    )
  );
  const statesDocument = stateDefinitions
    .map(
      state => `
        <State id="${state.key}" label="${state.key}">
          <Option id="${state.option}" label="${state.option}">${state.conditions}</Option>
          <Option id="pending" label="Pending"/>
        </State>
      `
    )
    .join("");
  const bookletKey = "BOOKLET.IQB.FRAGMENTING";
  const zipPayload = createZipBase64([
    {
      fileName: "export/imsmanifest.xml",
      content: `
        <manifest>
          <resources>
            <resource identifier="${bookletKey}" href="booklets/Booklet-fragmenting.xml"/>
            <resource identifier="UNIT.IQB.FRAGMENTING" href="units/Unit-fragmenting.xml"/>
            <resource identifier="fragmenting.json" href="schemes/fragmenting.json"/>
          </resources>
        </manifest>
      `
    },
    {
      fileName: "export/booklets/Booklet-fragmenting.xml",
      content: `
        <Booklet>
          <Metadata><Id>${bookletKey}</Id><Label>Official IQB Fragmenting</Label></Metadata>
          <States>${statesDocument}</States>
          <Units>
            <Unit id="UNIT.IQB.FRAGMENTING" alias="fragment-unit" label="Fragmenting Unit"/>
            <Testlet id="matched-block">
              <Restrictions><Show if="fragment-route" is="matched"/></Restrictions>
              <Unit id="UNIT.IQB.FRAGMENT-MATCHED" alias="matched-route" label="Matched route"/>
            </Testlet>
            <Testlet id="pending-block">
              <Restrictions><Show if="fragment-route" is="pending"/></Restrictions>
              <Unit id="UNIT.IQB.FRAGMENT-PENDING" alias="pending-route" label="Pending route"/>
            </Testlet>
          </Units>
        </Booklet>
      `
    },
    {
      fileName: "export/units/Unit-fragmenting.xml",
      content: `
        <Unit>
          <Metadata><Id>UNIT.IQB.FRAGMENTING</Id><Label>Official IQB Fragmenting</Label></Metadata>
          <Definition player="verona-player-simple@6.0"><![CDATA[<p>Fragmenting</p>]]></Definition>
          <CodingSchemeRef schemer="iqb-schemer@2.1" schemeType="iqb@2.0">../schemes/fragmenting.json</CodingSchemeRef>
          <BaseVariables>
            <Variable id="b1" type="string"/>
            <Variable id="b2" type="string"/>
            <Variable id="b3" type="string"/>
          </BaseVariables>
        </Unit>
      `
    },
    {
      fileName: "export/schemes/fragmenting.json",
      content: schemeDocument
    }
  ]);
  const tenantKey = "integration-tenant-official-fragmenting";
  const workspaceKey = "integration-workspace-official-fragmenting";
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
      fileName: "official-iqb-fragmenting.zip",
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
              codingScheme?: {
                version?: string;
                variableCodings: Array<{
                  fragmenting?: string;
                  processing?: string[];
                }>;
              };
            }>;
          }>;
        };
      };
    };
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/content-releases/${contentReleaseId}`);
  const importedUnit =
    releaseDetail.body.contentReleaseDetail.contentRelease.runtimeSnapshot
      .bookletEntries[0]?.unitEntries.find(unit => unit.unitKey === "fragment-unit");
  assert.equal(importedUnit?.codingScheme?.version, undefined);
  assert.deepEqual(
    importedUnit?.codingScheme?.variableCodings.map(variable => [
      variable.fragmenting,
      variable.processing ?? []
    ]),
    [
      ["(\\d+)\\s*(\\w+)", []],
      ["(\\d+)\\s*(\\w+)", []],
      ["(\\d+)\\s*(\\w+)", ["IGNORE_CASE"]]
    ]
  );
  const activate = await requestJson(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/content-releases/${contentReleaseId}/activate`,
    { method: "POST", body: {} }
  );
  assert.equal(activate.status, 200);
  const signIn = await requestJson<{
    participantSession: { participantSessionId: string };
  }>("/api/v1/participant/auth/sign-in", {
    method: "POST",
    body: {
      tenantKey,
      workspaceKey,
      loginKey: "official-fragmenting-participant"
    }
  });
  assert.equal(signIn.status, 200);
  const participantSessionId = signIn.body.participantSession.participantSessionId;
  const resume = await requestJson<{
    testRun: {
      testRunId: string;
      bookletStates: Record<string, string>;
    };
  }>(`/api/v1/participant/sessions/${participantSessionId}/resume`, {
    method: "POST",
    body: { bookletKey }
  });
  assert.deepEqual(
    resume.body.testRun.bookletStates,
    Object.fromEntries(stateDefinitions.map(state => [state.key, "pending"]))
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
      currentUnitKey: "fragment-unit",
      status: "running",
      unitResponse: rawPlayerResponse
    }
  });
  assert.equal(saveResult.status, 200);
  assert.deepEqual(
    saveResult.body.testRun.bookletStates,
    codingPackage.expectedStates
  );
  assert.equal(
    saveResult.body.testRun.unitResponses["fragment-unit"],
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
    ["fragment-unit", "matched-route"]
  );
  assert.deepEqual(
    Object.fromEntries(
      currentState.body.currentRunState.adaptiveStates.map(state => [
        state.stateKey,
        state.optionKey
      ])
    ),
    codingPackage.expectedStates
  );
  assert.equal(
    currentState.body.currentRunState.navigation.nextUnitKey,
    "matched-route"
  );
}

export async function checkAliasesAndSubforms(
  { requestJson }: Pick<IntegrationHttp, "requestJson">
): Promise<void> {
  type CodingCase = {
    inputFixture: string;
    outcomeFixture: string;
    expectedStates: Record<string, string>;
  };
  type CodingSchemePackage = CodingCase & {
    family: string;
    schemeFixture: string;
    additionalCases?: Array<CodingCase & { caseId: string }>;
  };
  type SchemeVariable = {
    id: string;
    alias?: string;
    sourceType: string;
  };
  type CodingResponse = {
    id: string;
    status: string;
    value: unknown;
    code?: number;
    score?: number;
  };
  const corpus = JSON.parse(
    readFileSync(resolve(originalTestcenterCorpusRoot, "corpus.json"), "utf8")
  ) as { codingSchemePackages: CodingSchemePackage[] };
  const familyDefinitions = [
    ["rule-matching-processing", "matching", 4],
    ["rule-numeric-range", "numeric-range", 3],
    ["rule-numeric-full-range", "numeric-full-range", 3],
    ["rule-boolean-values", "boolean", 1],
    ["rule-null-values", "null", 1],
    ["rule-empty-values", "empty", 1],
    ["rule-zero-values", "zero", 1],
    ["rule-empty-array", "empty-array", 1],
    ["rule-injected-variables", "injected-vars", 4],
    ["rule-intended-incomplete-statuses", "intended-incomplete", 11],
    ["rule-base-no-value", "base-no-value", 1],
    [
      "rule-base-derived-recoding",
      "base-var-derived-var-same-id",
      1
    ],
    [
      "rule-intended-incomplete-coding",
      "intended-incomplete-case1",
      1
    ],
    ["rule-numeric-match", "numeric-match", 1],
    ["rule-rules-and-joined", "rules-and-joined", 1],
    ["rule-ruleset-else", "ruleset-true", 1],
    ["rule-rulesets-and-joined", "rulesets-and-joined", 1],
    [
      "rule-rulesets-boolean-and-joined",
      "rulesets-boolean-and-joined",
      1
    ],
    ["solver-alias-chain", "derive-solver-case1", 3],
    ["unique-values-processing", "derive-unique-values", 4],
    ["concat-code-chain", "derive-concat-code", 1],
    ["copy-value-unset", "derive-copy-value", 3],
    ["sum-code-derived-coding", "derive-sum-code", 2],
    ["sum-score-partial", "derive-sum-score", 3],
    ["manual-derive-case1", "derive-manual-case1", 1],
    ["manual-derive-case2", "derive-manual-case2", 1],
    ["solver-case2", "derive-solver-case2", 1],
    ["solver-case3", "derive-solver-case3", 1],
    ["solver-same-id-alias", "derive-solver-same-id-alias", 3],
    ["base-aliases", "root-alias", 1],
    ["subform-responses", "root-subforms", 1]
  ] as const;
  const families = familyDefinitions.map(([family, slug, caseCount]) => {
    const codingPackage = corpus.codingSchemePackages.find(
      candidate => candidate.family === family
    );
    assert.ok(codingPackage);
    const schemeDocument = readFileSync(
      resolve(originalTestcenterCorpusRoot, codingPackage.schemeFixture),
      "utf8"
    );
    const scheme = JSON.parse(schemeDocument) as {
      version?: string;
      variableCodings: SchemeVariable[];
    };
    const stateKey = `rules-${slug}-route`;
    const primaryCaseId =
      codingPackage.inputFixture.match(/case(\d+)-input\.json$/)?.[1] ??
      "01";
    const variableCodings = new CodingScheme(scheme).variableCodings;
    const cases = [
      {
        caseId: primaryCaseId.padStart(2, "0"),
        inputFixture: codingPackage.inputFixture,
        outcomeFixture: codingPackage.outcomeFixture,
        expectedStates: codingPackage.expectedStates
      },
      ...(codingPackage.additionalCases ?? [])
    ].map(testCase => {
      const inputResponses = JSON.parse(
        readFileSync(
          resolve(originalTestcenterCorpusRoot, testCase.inputFixture),
          "utf8"
        )
      ) as CodingResponse[];
      const officialOutcome = JSON.parse(
        readFileSync(
          resolve(originalTestcenterCorpusRoot, testCase.outcomeFixture),
          "utf8"
        )
      ) as CodingResponse[];
      const baseVariableKeys = CodingSchemeFactory.getBaseVarsList(
        officialOutcome.map(variable => variable.id),
        variableCodings
      );
      const baseVariableKeySet = new Set(baseVariableKeys);
      const suppliedBaseResponses = inputResponses.filter(response =>
        baseVariableKeySet.has(response.id)
      ) as IqbResponse[];
      const suppliedBaseVariableKeys = new Set(
        suppliedBaseResponses.map(response => response.id)
      );
      const expectedCodingInput = [
        ...suppliedBaseResponses,
        ...baseVariableKeys
          .filter(variableKey => !suppliedBaseVariableKeys.has(variableKey))
          .map(
            variableKey =>
              ({
                id: variableKey,
                status: "UNSET",
                value: null
              }) satisfies IqbResponse
          )
      ];
      const runtimeOutcome = CodingSchemeFactory.code(
        expectedCodingInput,
        variableCodings
      );
      const officialVariableIds = officialOutcome
        .map(variable => variable.id)
        .sort();
      const schemeVariableIds = scheme.variableCodings
        .filter(variable => variable.sourceType !== "BASE_NO_VALUE")
        .map(variable => variable.alias ?? variable.id)
        .sort();
      if (family === "subform-responses") {
        assert.deepEqual(
          [...new Set(officialVariableIds)],
          [...new Set(schemeVariableIds)],
          `${family} case ${testCase.caseId}`
        );
      } else {
        assert.deepEqual(
          officialVariableIds,
          schemeVariableIds,
          `${family} case ${testCase.caseId}`
        );
      }
      return {
        ...testCase,
        caseKey: `case${testCase.caseId}`,
        inputResponses,
        expectedCodingInput,
        officialOutcome,
        routingOutcome:
          family === "subform-responses"
            ? [...new Map(runtimeOutcome.map(response => [response.id, response])).values()]
            : runtimeOutcome
      };
    });
    for (const testCase of cases) {
      const firstMatchingCase = cases.find(
        candidate =>
          JSON.stringify(candidate.routingOutcome) ===
          JSON.stringify(testCase.routingOutcome)
      );
      assert.ok(firstMatchingCase);
      testCase.expectedStates = {
        [stateKey]: firstMatchingCase.caseKey
      };
    }
    assert.equal(cases.length, caseCount);
    return {
      family,
      slug,
      scheme,
      schemeDocument,
      cases,
      bookletKey: `BOOKLET.IQB.RULES.${slug.toUpperCase()}`,
      unitId: `UNIT.IQB.RULES.${slug.toUpperCase()}`,
      unitKey: `rules-${slug}-unit`,
      stateKey
    };
  });
  assert.equal(
    families.reduce((total, family) => total + family.cases.length, 0),
    63
  );

  const escapeXmlAttribute = (value: string): string =>
    value
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&apos;");
  const serializeConditionValue = (value: unknown): string => {
    if (Array.isArray(value)) {
      return JSON.stringify([...value].sort());
    }
    if (value !== null && typeof value === "object") {
      return JSON.stringify(value);
    }
    return String(value);
  };
  const condition = (
    source: "Status" | "Code" | "Score" | "Value",
    variable: string,
    unitKey: string,
    expected: unknown
  ): string =>
    `<If><${source} of="${variable}" from="${unitKey}"/><Is equal="${escapeXmlAttribute(
      serializeConditionValue(expected)
    )}"/></If>`;
  const optionConditions = (
    family: (typeof families)[number],
    outcome: CodingResponse[]
  ): string =>
    outcome
      .map(variable => {
        const valueCondition =
          family.cases.length > 1 ||
          family.slug.startsWith("derive-") ||
          family.slug.startsWith("root-")
            ? condition(
                "Value",
                variable.id,
                family.unitKey,
                variable.value
              )
            : "";
        return (
          condition(
            "Status",
            variable.id,
            family.unitKey,
            variable.status
          ) +
          (variable.code === undefined
            ? ""
            : condition(
                "Code",
                variable.id,
                family.unitKey,
                variable.code
              )) +
          (variable.score === undefined
            ? ""
            : condition(
                "Score",
                variable.id,
                family.unitKey,
                variable.score
              )) +
          valueCondition
        );
      })
      .join("");
  const zipEntries: ZipFixtureEntry[] = [
    {
      fileName: "export/imsmanifest.xml",
      content: `
        <manifest>
          <resources>
            ${families
              .flatMap(family => [
                `<resource identifier="${family.bookletKey}" href="booklets/Booklet-${family.slug}.xml"/>`,
                `<resource identifier="${family.unitId}" href="units/Unit-${family.slug}.xml"/>`,
                `<resource identifier="${family.slug}.json" href="schemes/${family.slug}.json"/>`
              ])
              .join("")}
          </resources>
        </manifest>
      `
    },
    ...families.flatMap(family => {
      const baseVariables = family.scheme.variableCodings.filter(
        variable =>
          variable.sourceType === "BASE" ||
          variable.sourceType === "BASE_NO_VALUE"
      );
      const derivedVariables = family.scheme.variableCodings.filter(
        variable =>
          variable.sourceType !== "BASE" &&
          variable.sourceType !== "BASE_NO_VALUE"
      );
      return [
        {
          fileName: `export/booklets/Booklet-${family.slug}.xml`,
          content: `
            <Booklet>
              <Metadata><Id>${family.bookletKey}</Id><Label>Official IQB ${family.slug} coding</Label></Metadata>
              <States>
                <State id="${family.stateKey}" label="${family.stateKey}">
                  ${family.cases
                    .map(
                      testCase =>
                        `<Option id="${testCase.caseKey}" label="${testCase.caseKey}">${optionConditions(
                          family,
                          testCase.routingOutcome
                        )}</Option>`
                    )
                    .join("")}
                  <Option id="pending" label="Pending"/>
                </State>
              </States>
              <Units>
                <Unit id="${family.unitId}" alias="${family.unitKey}" label="${family.slug} coding unit"/>
                ${family.cases
                  .map(
                    testCase => `
                      <Testlet id="${family.slug}-${testCase.caseKey}-block">
                        <Restrictions><Show if="${family.stateKey}" is="${testCase.caseKey}"/></Restrictions>
                        <Unit id="${family.unitId}.${testCase.caseKey.toUpperCase()}" alias="${family.slug}-${testCase.caseKey}-route" label="${testCase.caseKey} route"/>
                      </Testlet>
                    `
                  )
                  .join("")}
                <Testlet id="${family.slug}-pending-block">
                  <Restrictions><Show if="${family.stateKey}" is="pending"/></Restrictions>
                  <Unit id="${family.unitId}.PENDING" alias="${family.slug}-pending-route" label="Pending route"/>
                </Testlet>
              </Units>
            </Booklet>
          `
        },
        {
          fileName: `export/units/Unit-${family.slug}.xml`,
          content: `
            <Unit>
              <Metadata><Id>${family.unitId}</Id><Label>Official IQB ${family.slug} coding</Label></Metadata>
              <Definition player="verona-player-simple@6.0"><![CDATA[<p>${family.slug} coding</p>]]></Definition>
              <CodingSchemeRef schemer="iqb-schemer@2.1" schemeType="iqb@2.0">../schemes/${family.slug}.json</CodingSchemeRef>
              <BaseVariables>
                ${[
                  ...new Map(
                    baseVariables.map(variable => [
                      variable.alias ?? variable.id,
                      variable
                    ])
                  ).values()
                ]
                  .map(
                    variable =>
                      `<Variable id="${variable.alias ?? variable.id}" type="string"/>`
                  )
                  .join("")}
              </BaseVariables>
              ${derivedVariables.length > 0
                ? `<DerivedVariables>${derivedVariables
                    .map(
                      variable =>
                        `<Variable id="${variable.alias ?? variable.id}" type="number"/>`
                    )
                    .join("")}</DerivedVariables>`
                : ""}
            </Unit>
          `
        },
        {
          fileName: `export/schemes/${family.slug}.json`,
          content: family.schemeDocument
        }
      ];
    })
  ];
  const tenantKey = "integration-tenant-official-rule-methods";
  const workspaceKey = "integration-workspace-official-rule-methods";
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
      fileName: "official-iqb-rule-methods.zip",
      mediaType: "application/zip",
      sourceDocument: `data:application/zip;base64,${createZipBase64(
        zipEntries
      )}`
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
              codingScheme?: {
                version?: string;
                variableCodings: Array<{ sourceType?: string }>;
              };
            }>;
          }>;
        };
      };
    };
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/content-releases/${contentReleaseId}`);
  const importedUnits =
    releaseDetail.body.contentReleaseDetail.contentRelease.runtimeSnapshot
      .bookletEntries.flatMap(booklet => booklet.unitEntries);
  for (const family of families) {
    const importedUnit = importedUnits.find(
      unit => unit.unitKey === family.unitKey
    );
    assert.ok(importedUnit, family.family);
    assert.equal(
      importedUnit.codingScheme?.version,
      family.scheme.version,
      family.family
    );
    assert.deepEqual(
      importedUnit.codingScheme?.variableCodings.map(
        variable => variable.sourceType
      ),
      family.scheme.variableCodings.map(variable => variable.sourceType),
      family.family
    );
  }
  const activate = await requestJson(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/content-releases/${contentReleaseId}/activate`,
    { method: "POST", body: {} }
  );
  assert.equal(activate.status, 200);

  for (const family of families) {
    for (const testCase of family.cases) {
      const signIn = await requestJson<{
        participantSession: { participantSessionId: string };
      }>("/api/v1/participant/auth/sign-in", {
        method: "POST",
        body: {
          tenantKey,
          workspaceKey,
          loginKey: `official-${family.slug}-${testCase.caseKey}-participant`
        }
      });
      assert.equal(signIn.status, 200);
      const participantSessionId =
        signIn.body.participantSession.participantSessionId;
      const resume = await requestJson<{
        testRun: {
          testRunId: string;
          bookletStates: Record<string, string>;
        };
      }>(`/api/v1/participant/sessions/${participantSessionId}/resume`, {
        method: "POST",
        body: { bookletKey: family.bookletKey }
      });
      assert.equal(resume.status, 200);
      assert.deepEqual(
        resume.body.testRun.bookletStates,
        { [family.stateKey]: "pending" },
        `${family.family} ${testCase.caseKey}`
      );
      const rawPlayerResponse = JSON.stringify({
        kind: "verona_unit_state",
        version: 1,
        unitState: {
          unitStateDataType: "iqb-standard@1.0",
          presentationProgress: "complete",
          responseProgress: "complete",
          dataParts: { responses: JSON.stringify(testCase.inputResponses) }
        }
      });
      const saveProgress = () =>
        requestJson<{
          testRun: {
            bookletStates: Record<string, string>;
            unitResponses: Record<string, string>;
          };
        }>(`/api/v1/participant/test-runs/${resume.body.testRun.testRunId}/save-progress`, {
          method: "POST",
          body: {
            currentUnitKey: family.unitKey,
            status: "running",
            unitResponse: rawPlayerResponse
          }
        });
      const originalCoding = CodingSchemeFactory.code;
      let capturedCodingInput: IqbResponse[] | null = null;
      if (
        family.family === "subform-responses" ||
        family.family === "rule-injected-variables"
      ) {
        CodingSchemeFactory.code = function (
          responses,
          variableCodings,
          options
        ): IqbResponse[] {
          capturedCodingInput = structuredClone(responses);
          return originalCoding.call(this, responses, variableCodings, options);
        };
      }
      let saveResult: Awaited<ReturnType<typeof saveProgress>>;
      try {
        saveResult = await saveProgress();
      } finally {
        CodingSchemeFactory.code = originalCoding;
      }
      if (
        family.family === "subform-responses" ||
        family.family === "rule-injected-variables"
      ) {
        assert.deepEqual(
          capturedCodingInput,
          testCase.expectedCodingInput,
          `${family.family} must pass only ordered tracked Base responses to the IQB coder`
        );
      }
      assert.equal(saveResult.status, 200);
      assert.deepEqual(
        saveResult.body.testRun.bookletStates,
        testCase.expectedStates,
        `${family.family} ${testCase.caseKey}`
      );
      assert.equal(
        saveResult.body.testRun.unitResponses[family.unitKey],
        rawPlayerResponse
      );
      const currentState = await requestJson<{
        currentRunState: {
          bookletUnits: Array<{ unitKey: string }>;
          adaptiveStates: Array<{ stateKey: string; optionKey: string }>;
          navigation: { nextUnitKey: string | null };
        };
      }>(`/api/v1/participant/sessions/${participantSessionId}/current-state`);
      const selectedCaseKey = testCase.expectedStates[family.stateKey];
      assert.ok(selectedCaseKey);
      const routeUnitKey = `${family.slug}-${selectedCaseKey}-route`;
      assert.deepEqual(
        currentState.body.currentRunState.bookletUnits.map(
          unit => unit.unitKey
        ),
        [family.unitKey, routeUnitKey],
        `${family.family} ${testCase.caseKey}`
      );
      assert.deepEqual(
        Object.fromEntries(
          currentState.body.currentRunState.adaptiveStates.map(state => [
            state.stateKey,
            state.optionKey
          ])
        ),
        testCase.expectedStates,
        `${family.family} ${testCase.caseKey}`
      );
      assert.equal(
        currentState.body.currentRunState.navigation.nextUnitKey,
        routeUnitKey
      );
    }
  }
}
