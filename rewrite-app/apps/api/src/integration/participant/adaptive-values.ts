import assert from "node:assert/strict";
import type { IntegrationHttp } from "../http.js";

export async function checkMeanOrder(
  { requestJson }: Pick<IntegrationHttp, "requestJson">
): Promise<void> {
  const tenantKey = "integration-tenant-adaptive-mean-order";
  const workspaceKey = "integration-workspace-adaptive-mean-order";
  const bookletKey = "BOOKLET.ADAPTIVE.MEAN-ORDER";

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
      fileName: "Booklet-adaptive-mean-order.xml",
      mediaType: "application/xml",
      sourceDocument: `
        <Booklet>
          <Metadata><Id>${bookletKey}</Id><Label>Adaptive Mean Order</Label></Metadata>
          <States>
            <State id="mean-route" label="Mean route">
              <Option id="original" label="Original evaluation order">
                <If>
                  <Mean>
                    <Value of="first" from="decision-unit"/>
                    <Value of="second" from="decision-unit"/>
                    <Value of="third" from="decision-unit"/>
                  </Mean>
                  <Is equal="754.86914"/>
                </If>
              </Option>
              <Option id="sum-first" label="Sum-first evaluation order">
                <If>
                  <Mean>
                    <Value of="first" from="decision-unit"/>
                    <Value of="second" from="decision-unit"/>
                    <Value of="third" from="decision-unit"/>
                  </Mean>
                  <Is equal="754.869141"/>
                </If>
              </Option>
              <Option id="pending" label="Pending"/>
            </State>
          </States>
          <Units>
            <Unit id="UNIT.MEAN.DECISION" alias="decision-unit" label="Decision Unit"/>
            <Testlet id="original-block">
              <Restrictions><Show if="mean-route" is="original"/></Restrictions>
              <Unit id="UNIT.MEAN.ORIGINAL" alias="original-route" label="Original Route"/>
            </Testlet>
            <Testlet id="sum-first-block">
              <Restrictions><Show if="mean-route" is="sum-first"/></Restrictions>
              <Unit id="UNIT.MEAN.SUM-FIRST" alias="sum-first-route" label="Sum-first Route"/>
            </Testlet>
            <Testlet id="pending-block">
              <Restrictions><Show if="mean-route" is="pending"/></Restrictions>
              <Unit id="UNIT.MEAN.PENDING" alias="pending-route" label="Pending Route"/>
            </Testlet>
          </Units>
        </Booklet>
      `
    }
  });
  assert.equal(sourcePackage.status, 201);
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
  const contentReleaseId = importResult.body.stagedContentRelease?.contentReleaseId;
  assert.ok(contentReleaseId);
  const activation = await requestJson(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/content-releases/${contentReleaseId}/activate`,
    { method: "POST", body: {} }
  );
  assert.equal(activation.status, 200);

  const signIn = await requestJson<{
    participantSession: { participantSessionId: string };
  }>("/api/v1/participant/auth/sign-in", {
    method: "POST",
    body: { tenantKey, workspaceKey, loginKey: "adaptive-mean-order-participant" }
  });
  assert.equal(signIn.status, 200);
  const participantSessionId = signIn.body.participantSession.participantSessionId;
  const resume = await requestJson<{
    testRun: { testRunId: string; bookletStates: Record<string, string> };
  }>(`/api/v1/participant/sessions/${participantSessionId}/resume`, {
    method: "POST",
    body: { bookletKey }
  });
  assert.equal(resume.status, 200);
  assert.deepEqual(resume.body.testRun.bookletStates, {
    "mean-route": "pending"
  });

  const unitResponse = JSON.stringify({
    kind: "verona_unit_state",
    version: 1,
    unitState: {
      unitStateDataType: "iqb-standard@1.0",
      presentationProgress: "complete",
      responseProgress: "complete",
      dataParts: {
        responses: JSON.stringify([
          { id: "first", status: "VALUE_CHANGED", value: 310.433898 },
          { id: "second", status: "VALUE_CHANGED", value: 979.473635 },
          { id: "third", status: "VALUE_CHANGED", value: 974.69989 }
        ])
      }
    }
  });
  const saved = await requestJson<{
    testRun: { bookletStates: Record<string, string> };
  }>(`/api/v1/participant/test-runs/${resume.body.testRun.testRunId}/save-progress`, {
    method: "POST",
    body: {
      currentUnitKey: "decision-unit",
      status: "running",
      unitResponse
    }
  });
  assert.equal(saved.status, 200);
  assert.deepEqual(saved.body.testRun.bookletStates, {
    "mean-route": "original"
  });

  const currentState = await requestJson<{
    currentRunState: {
      bookletUnits: Array<{ unitKey: string }>;
      navigation: { nextUnitKey: string | null };
    };
  }>(`/api/v1/participant/sessions/${participantSessionId}/current-state`);
  assert.deepEqual(
    currentState.body.currentRunState.bookletUnits.map(unit => unit.unitKey),
    ["decision-unit", "original-route"]
  );
  assert.equal(
    currentState.body.currentRunState.navigation.nextUnitKey,
    "original-route"
  );
}

export async function checkValueComparison(
  { requestJson }: Pick<IntegrationHttp, "requestJson">
): Promise<void> {
  const tenantKey = "integration-tenant-adaptive-esoteric-values";
  const workspaceKey = "integration-workspace-adaptive-esoteric-values";
  const bookletKey = "BOOKLET.ADAPTIVE.ESOTERIC-VALUES";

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
      fileName: "Booklet-adaptive-esoteric-values.xml",
      mediaType: "application/xml",
      sourceDocument: `
        <Booklet>
          <Metadata><Id>${bookletKey}</Id><Label>Adaptive Esoteric Values</Label></Metadata>
          <States>
            <State id="valid-values" label="Valid values">
              <Option id="matched" label="Matched">
                <If><Value of="null-value" from="decision-unit"/><Is equal="null"/></If>
                <If><Value of="boolean-value" from="decision-unit"/><Is equal="false"/></If>
                <If><Value of="number-array" from="decision-unit"/><Is equal="[0,2,3]"/></If>
                <If><Value of="string-array" from="decision-unit"/><Is equal="[&quot;an&quot;,&quot;array&quot;,&quot;s&quot;,&quot;string&quot;,&quot;this&quot;]"/></If>
                <If>
                  <Sum><Value of="nan-source" from="decision-unit"/></Sum>
                  <Is equal="NaN"/>
                </If>
                <If>
                  <Sum><Value of="infinity-source" from="decision-unit"/></Sum>
                  <Is equal="Infinity"/>
                </If>
              </Option>
              <Option id="pending" label="Pending"/>
            </State>
            <State id="malformed-object" label="Malformed object">
              <Option id="empty" label="Incorrect empty-string coercion">
                <If><Value of="object-value" from="decision-unit"/><Is equal=""/></If>
              </Option>
              <Option id="preserved" label="Preserved"/>
            </State>
          </States>
          <Units>
            <Unit id="UNIT.ESOTERIC.DECISION" alias="decision-unit" label="Decision Unit"/>
          </Units>
        </Booklet>
      `
    }
  });
  assert.equal(sourcePackage.status, 201);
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
  const contentReleaseId = importResult.body.stagedContentRelease?.contentReleaseId;
  assert.ok(contentReleaseId);
  const activation = await requestJson(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/content-releases/${contentReleaseId}/activate`,
    { method: "POST", body: {} }
  );
  assert.equal(activation.status, 200);

  const signIn = await requestJson<{
    participantSession: { participantSessionId: string };
  }>("/api/v1/participant/auth/sign-in", {
    method: "POST",
    body: { tenantKey, workspaceKey, loginKey: "adaptive-esoteric-participant" }
  });
  assert.equal(signIn.status, 200);
  const participantSessionId = signIn.body.participantSession.participantSessionId;
  const resume = await requestJson<{
    testRun: { testRunId: string; bookletStates: Record<string, string> };
  }>(`/api/v1/participant/sessions/${participantSessionId}/resume`, {
    method: "POST",
    body: { bookletKey }
  });
  assert.equal(resume.status, 200);
  assert.deepEqual(resume.body.testRun.bookletStates, {
    "valid-values": "pending",
    "malformed-object": "preserved"
  });

  const unitResponse = JSON.stringify({
    kind: "verona_unit_state",
    version: 1,
    unitState: {
      unitStateDataType: "iqb-standard@1.0",
      presentationProgress: "complete",
      responseProgress: "complete",
      dataParts: {
        responses: JSON.stringify([
          { id: "null-value", status: "VALUE_CHANGED", value: null },
          { id: "boolean-value", status: "VALUE_CHANGED", value: false },
          { id: "number-array", status: "VALUE_CHANGED", value: [0, 2, 3] },
          {
            id: "string-array",
            status: "VALUE_CHANGED",
            value: ["this", "s", "an", "string", "array"]
          },
          { id: "nan-source", status: "VALUE_CHANGED", value: "not-a-number" },
          { id: "infinity-source", status: "VALUE_CHANGED", value: "Infinity" },
          {
            id: "object-value",
            status: "VALUE_CHANGED",
            value: { malformed: true }
          }
        ])
      }
    }
  });
  const saved = await requestJson<{
    testRun: { bookletStates: Record<string, string> };
  }>(`/api/v1/participant/test-runs/${resume.body.testRun.testRunId}/save-progress`, {
    method: "POST",
    body: {
      currentUnitKey: "decision-unit",
      status: "running",
      unitResponse
    }
  });
  assert.equal(saved.status, 200);
  assert.deepEqual(saved.body.testRun.bookletStates, {
    "valid-values": "matched",
    "malformed-object": "preserved"
  });

  const currentState = await requestJson<{
    currentRunState: {
      testRun: { bookletStates: Record<string, string> };
      adaptiveStates: Array<{
        stateKey: string;
        optionKey: string;
        automaticOptionKey: string;
      }>;
    };
  }>(`/api/v1/participant/sessions/${participantSessionId}/current-state`);
  assert.equal(currentState.status, 200);
  assert.deepEqual(currentState.body.currentRunState.testRun.bookletStates, {
    "valid-values": "matched",
    "malformed-object": "preserved"
  });
  assert.deepEqual(
    currentState.body.currentRunState.adaptiveStates.map(state => [
      state.stateKey,
      state.optionKey,
      state.automaticOptionKey
    ]),
    [
      ["valid-values", "matched", "matched"],
      ["malformed-object", "preserved", "preserved"]
    ]
  );
}

export async function checkStandardResponses(
  { requestJson }: Pick<IntegrationHttp, "requestJson">
): Promise<void> {
  const tenantKey = "integration-tenant-adaptive-iqb-standard-version";
  const workspaceKey = "integration-workspace-adaptive-iqb-standard-version";
  const bookletKey = "BOOKLET.ADAPTIVE.IQB-STANDARD-VERSION";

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
      fileName: "Booklet-adaptive-iqb-standard-version.xml",
      mediaType: "application/xml",
      sourceDocument: `
        <Booklet>
          <Metadata>
            <Id>${bookletKey}</Id>
            <Label>Adaptive IQB-standard Version</Label>
          </Metadata>
          <States>
            <State id="route" label="Response route">
              <Option id="answered" label="Answered">
                <If>
                  <Value of="answer" from="decision-unit"/>
                  <Is equal="route-me"/>
                </If>
              </Option>
              <Option id="pending" label="Pending"/>
            </State>
            <State id="status-route" label="Response status route">
              <Option id="unset" label="Unset">
                <If>
                  <Status of="answer" from="decision-unit"/>
                  <Is equal="UNSET"/>
                </If>
              </Option>
              <Option id="other" label="Other"/>
            </State>
          </States>
          <Units>
            <Unit id="UNIT.VERSION.DECISION" alias="decision-unit" label="Decision Unit"/>
            <Testlet id="answered-block">
              <Restrictions><Show if="route" is="answered"/></Restrictions>
              <Unit id="UNIT.VERSION.ANSWERED" alias="answered-route" label="Answered Route"/>
            </Testlet>
            <Testlet id="pending-block">
              <Restrictions><Show if="route" is="pending"/></Restrictions>
              <Unit id="UNIT.VERSION.PENDING" alias="pending-route" label="Pending Route"/>
            </Testlet>
          </Units>
        </Booklet>
      `
    }
  });
  assert.equal(sourcePackage.status, 201);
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
  const contentReleaseId = importResult.body.stagedContentRelease?.contentReleaseId;
  assert.ok(contentReleaseId);
  const activation = await requestJson(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/content-releases/${contentReleaseId}/activate`,
    { method: "POST", body: {} }
  );
  assert.equal(activation.status, 200);

  const runVersion = async (
    loginKey: string,
    responseType: string,
    responseStatus = "VALUE_CHANGED"
  ) => {
    const signIn = await requestJson<{
      participantSession: { participantSessionId: string };
    }>("/api/v1/participant/auth/sign-in", {
      method: "POST",
      body: { tenantKey, workspaceKey, loginKey }
    });
    assert.equal(signIn.status, 200);
    const participantSessionId = signIn.body.participantSession.participantSessionId;
    const resume = await requestJson<{
      testRun: { testRunId: string; bookletStates: Record<string, string> };
    }>(`/api/v1/participant/sessions/${participantSessionId}/resume`, {
      method: "POST",
      body: { bookletKey }
    });
    assert.equal(resume.status, 200);
    assert.deepEqual(resume.body.testRun.bookletStates, {
      route: "pending",
      "status-route": "unset"
    });

    const unitResponse = JSON.stringify({
      kind: "verona_unit_state",
      version: 1,
      unitState: {
        unitStateDataType: responseType,
        presentationProgress: "complete",
        responseProgress: "complete",
        dataParts: {
          responses: JSON.stringify([
            { id: "answer", status: responseStatus, value: "route-me" }
          ])
        }
      }
    });
    const saved = await requestJson<{
      testRun: {
        bookletStates: Record<string, string>;
        unitResponses: Record<string, string>;
      };
    }>(`/api/v1/participant/test-runs/${resume.body.testRun.testRunId}/save-progress`, {
      method: "POST",
      body: {
        currentUnitKey: "decision-unit",
        status: "running",
        unitResponse
      }
    });
    assert.equal(saved.status, 200);
    assert.equal(saved.body.testRun.unitResponses["decision-unit"], unitResponse);
    const currentState = await requestJson<{
      currentRunState: {
        bookletUnits: Array<{ unitKey: string }>;
        navigation: { nextUnitKey: string | null };
      };
    }>(`/api/v1/participant/sessions/${participantSessionId}/current-state`);
    assert.equal(currentState.status, 200);
    return {
      bookletStates: saved.body.testRun.bookletStates,
      unitKeys: currentState.body.currentRunState.bookletUnits.map(
        unit => unit.unitKey
      ),
      nextUnitKey: currentState.body.currentRunState.navigation.nextUnitKey
    };
  };

  const versionTwo = await runVersion(
    "adaptive-iqb-standard-version-2",
    "iqb-standard@2.0"
  );
  assert.deepEqual(versionTwo, {
    bookletStates: { route: "pending", "status-route": "unset" },
    unitKeys: ["decision-unit", "pending-route"],
    nextUnitKey: "pending-route"
  });

  const uppercaseVersionOne = await runVersion(
    "adaptive-iqb-standard-version-uppercase",
    "IQB-STANDARD@1.1"
  );
  assert.deepEqual(uppercaseVersionOne, {
    bookletStates: { route: "pending", "status-route": "unset" },
    unitKeys: ["decision-unit", "pending-route"],
    nextUnitKey: "pending-route"
  });

  const emptyStatusVersionOne = await runVersion(
    "adaptive-iqb-standard-version-empty-status",
    "iqb-standard@1.1",
    ""
  );
  assert.deepEqual(emptyStatusVersionOne, {
    bookletStates: { route: "answered", "status-route": "other" },
    unitKeys: ["decision-unit", "answered-route"],
    nextUnitKey: "answered-route"
  });

  const versionOne = await runVersion(
    "adaptive-iqb-standard-version-1",
    "iqb-standard@1.1"
  );
  assert.deepEqual(versionOne, {
    bookletStates: { route: "answered", "status-route": "other" },
    unitKeys: ["decision-unit", "answered-route"],
    nextUnitKey: "answered-route"
  });
}
