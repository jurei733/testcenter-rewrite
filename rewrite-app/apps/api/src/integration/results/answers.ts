import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import {
  productionApiRoutes,
  resolveRoutePath,
  type GetRuntimeConfigResponse
} from "@testcenter-rewrite-app/contracts";
import type { TestRun } from "@testcenter-rewrite-app/domain";
import type { IntegrationHttp } from "../http.js";
import { createIsolatedServer, closeServer } from "../servers.js";

export async function checkLargeParticipantProgress(
  { participantHttpHeaders, requestJsonAt }: Pick<IntegrationHttp, "participantHttpHeaders" | "requestJsonAt">
): Promise<void> {
  const requestedStore = process.env.FIRST_SLICE_STORE;
  const isolatedStore =
    requestedStore === "file" ||
    requestedStore === "sqlite" ||
    requestedStore === "postgres"
      ? requestedStore
      : "memory";
  const participantLoginKey = `large-progress-${process.pid}`;
  const isolatedEnvironment: Record<string, string> = {
    FIRST_SLICE_STORE: isolatedStore,
    FIRST_SLICE_BOOTSTRAP_DEMO: "true",
    FIRST_SLICE_OPERATOR_AUTH_REQUIRED: "false",
    FIRST_SLICE_MAX_JSON_BODY_BYTES: "1024",
    FIRST_SLICE_MAX_PARTICIPANT_PROGRESS_JSON_BODY_BYTES: String(
      3 * 1024 * 1024
    )
  };
  if (isolatedStore === "file") {
    isolatedEnvironment.FIRST_SLICE_FILE = `${
      process.env.FIRST_SLICE_FILE ?? ".data/first-slice.json"
    }.${process.pid}.large-participant-progress`;
  }
  if (isolatedStore === "sqlite") {
    isolatedEnvironment.FIRST_SLICE_SQLITE_FILE = `${
      process.env.FIRST_SLICE_SQLITE_FILE ?? ".data/first-slice.sqlite"
    }.${process.pid}.large-participant-progress.sqlite`;
  }
  const isolated = await createIsolatedServer(isolatedEnvironment);

  try {
    const config = await requestJsonAt<GetRuntimeConfigResponse>(
      isolated.baseUrl,
      productionApiRoutes.system.getRuntimeConfig
    );
    assert.equal(config.status, 200);
    assert.equal(config.body.runtimeConfig.maxJsonBodyBytes, 1024);
    assert.equal(
      config.body.runtimeConfig.maxParticipantProgressJsonBodyBytes,
      3 * 1024 * 1024
    );
    assert.equal(
      config.body.runtimeConfig.environment
        .firstSliceMaxParticipantProgressJsonBodyBytesPresent,
      true
    );

    const oversizedOrdinaryCommand = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      productionApiRoutes.admin.signIn,
      {
        method: "POST",
        body: {
          username: "demo-admin",
          password: "x".repeat(2 * 1024)
        }
      }
    );
    assert.equal(oversizedOrdinaryCommand.status, 413);
    assert.equal(
      oversizedOrdinaryCommand.body.error,
      "request_body_too_large"
    );

    const rosterImport = await requestJsonAt<{
      items: Array<{ loginKey: string }>;
    }>(
      isolated.baseUrl,
      "/api/v1/tenants/demo-tenant/workspaces/demo-workspace/participant-roster",
      {
        method: "POST",
        body: {
          rosterText: {
            participants: [
              {
                login: participantLoginKey,
                group: "group:large-progress",
                booklet: "booklet:demo"
              }
            ]
          }
        }
      }
    );
    assert.equal(rosterImport.status, 201);
    assert.equal(
      rosterImport.body.items.some(item => item.loginKey === participantLoginKey),
      true
    );

    const participantSignIn = await requestJsonAt<{
      participantSession: { participantSessionId: string };
    }>(isolated.baseUrl, productionApiRoutes.participant.signIn, {
      method: "POST",
      body: {
        workspaceKey: "demo-workspace",
        loginKey: participantLoginKey
      }
    });
    assert.equal(participantSignIn.status, 200);

    const resumed = await requestJsonAt<{
      testRun: { testRunId: string; currentUnitKey: string | null };
    }>(
      isolated.baseUrl,
      resolveRoutePath(productionApiRoutes.participant.resumeSession, {
        participantSessionId:
          participantSignIn.body.participantSession.participantSessionId
      }),
      { method: "POST" }
    );
    assert.equal(resumed.status, 200);
    assert.equal(resumed.body.testRun.currentUnitKey, "unit-intro");

    const largeGeoGebraState = JSON.stringify({
      unitState: {
        dataParts: {
          response: JSON.stringify({
            id: "geogebra-state",
            value: "G".repeat(2 * 1024 * 1024)
          })
        },
        presentationProgress: "complete",
        responseProgress: "complete"
      }
    });
    const saved = await requestJsonAt<{
      testRun: { unitResponses: Record<string, string> };
    }>(
      isolated.baseUrl,
      resolveRoutePath(productionApiRoutes.participant.saveProgress, {
        testRunId: resumed.body.testRun.testRunId
      }),
      {
        method: "POST",
        body: {
          deliveryId: "integration-large-geogebra-state",
          currentUnitKey: "unit-intro",
          status: "running",
          unitResponse: largeGeoGebraState
        }
      }
    );
    assert.equal(saved.status, 200);
    assert.equal(
      saved.body.testRun.unitResponses["unit-intro"],
      largeGeoGebraState
    );

    const rejected = await fetch(
      `${isolated.baseUrl}${resolveRoutePath(
        productionApiRoutes.participant.saveProgress,
        { testRunId: resumed.body.testRun.testRunId }
      )}`,
      {
        method: "POST",
        headers: { "content-type": "application/json", ...participantHttpHeaders(isolated.baseUrl,
          resolveRoutePath(productionApiRoutes.participant.saveProgress, { testRunId: resumed.body.testRun.testRunId })) },
        body: JSON.stringify({
          currentUnitKey: "unit-intro",
          status: "running",
          unitResponse: "X".repeat(3 * 1024 * 1024)
        })
      }
    );
    assert.equal(rejected.status, 413);
    assert.deepEqual(await rejected.json(), {
      error: "request_body_too_large",
      message: "Request body exceeds the configured JSON payload limit.",
      details: { maxJsonBodyBytes: 3 * 1024 * 1024 }
    });

    const restored = await requestJsonAt<{
      currentRunState: {
        testRun: { unitResponses: Record<string, string> };
      };
    }>(
      isolated.baseUrl,
      resolveRoutePath(productionApiRoutes.participant.getCurrentRunState, {
        participantSessionId:
          participantSignIn.body.participantSession.participantSessionId
      })
    );
    assert.equal(restored.status, 200);
    assert.equal(
      restored.body.currentRunState.testRun.unitResponses["unit-intro"],
      largeGeoGebraState
    );

    const completed = await requestJsonAt<{
      testRun: { status: string };
    }>(
      isolated.baseUrl,
      resolveRoutePath(productionApiRoutes.participant.completeRun, {
        testRunId: resumed.body.testRun.testRunId
      }),
      { method: "POST" }
    );
    assert.equal(completed.status, 200);
    assert.equal(completed.body.testRun.status, "completed");
  } finally {
    await closeServer(isolated.server);
  }
}

export async function checkReplacementAnswers(
  { requestJson, uploadMinimalOriginalUnitDependencies }: Pick<IntegrationHttp, "requestJson" | "uploadMinimalOriginalUnitDependencies">
): Promise<void> {
  const tenantKey = "integration-log-replacement";
  const workspaceKey = "log-replacement";
  const scope = `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}`;
  assert.equal((await requestJson("/api/v1/platform/tenants", {
    method: "POST", body: {tenantKey, displayName: tenantKey}
  })).status, 201);
  assert.equal((await requestJson(`/api/v1/tenants/${tenantKey}/workspaces`, {
    method: "POST", body: {workspaceKey, displayName: workspaceKey}
  })).status, 201);
  await uploadMinimalOriginalUnitDependencies(tenantKey, workspaceKey, ["UNIT.LOG"]);
  const source = await requestJson<{sourcePackage: {sourcePackageId: string}}>(`${scope}/source-packages`, {
    method: "POST", body: {
      fileName: "log-replacement.xml", mediaType: "application/xml",
      sourceDocument: '<Booklet><Metadata><Id>LOG.BOOKLET</Id><Label>Log replacement</Label></Metadata><Units><Unit id="UNIT.LOG" /></Units></Booklet>'
    }
  });
  assert.equal(source.status, 201);
  const imported = await requestJson<{stagedContentRelease: {contentReleaseId: string}}>(`${scope}/import-jobs`, {
    method: "POST", body: {sourcePackageId: source.body.sourcePackage.sourcePackageId}
  });
  assert.equal(imported.status, 201);
  assert.ok(imported.body.stagedContentRelease);
  assert.equal((await requestJson(`${scope}/content-releases/${imported.body.stagedContentRelease.contentReleaseId}/activate`, {
    method: "POST", body: {}
  })).status, 200);
  assert.equal((await requestJson(`${scope}/participant-roster`, {
    method: "POST", body: {rosterText: "loginKey,groupKey,bookletKey,executionMode\nlog-owner,log-group,LOG.BOOKLET,run-hot-return\nlog-other,log-group,LOG.BOOKLET,run-hot-return"}
  })).status, 201);
  const start = async (loginKey: string) => {
    const signedIn = await requestJson<{sessionToken: string; participantSession: {participantSessionId: string}}>(
      "/api/v1/participant/auth/sign-in", {method: "POST", body: {tenantKey, workspaceKey, loginKey}}
    );
    assert.equal(signedIn.status, 200);
    const resumed = await requestJson<{testRun: TestRun}>(
      `/api/v1/participant/sessions/${signedIn.body.participantSession.participantSessionId}/resume`,
      {method: "POST", body: {bookletKey: "LOG.BOOKLET"}}
    );
    assert.equal(resumed.status, 200);
    return {testRunId: resumed.body.testRun.testRunId, sessionToken: signedIn.body.sessionToken};
  };
  const owner = await start("log-owner");
  const path = `/api/v1/participant/test-runs/${owner.testRunId}/save-progress`;
  const event = {key: "REPLACEMENT_EVENT", content: "same event Ω", timeStamp: 1_791_411_000_000};
  const oldLogs = [
    {unitKey: "UNIT.LOG", originalUnitId: "UNIT.LOG", entries: [{...event}]},
    {unitKey: null, originalUnitId: null, entries: [{...event}]}
  ];
  const save = (deliveryId: string, unitResponse: string, logs: unknown) => requestJson<{testRun: TestRun; error?: string}>(path, {
    method: "POST", body: {deliveryId, responseUnitKey: "UNIT.LOG", status: "running", unitResponse, logs}
  });
  assert.equal((await save("legacy-packet", "older answer", oldLogs)).status, 200);
  // These identifiers match legacy server IDs even after batch reorder. Two
  // distinct new events keep separate rows despite identical time/content.
  const replacementLogs = [
    {...oldLogs[1]!, entries: [{...event, clientEntryId: "legacy-packet:log:1"}]},
    {...oldLogs[0]!, entries: [{...event, clientEntryId: "legacy-packet:log:0"}]},
    {unitKey: null, originalUnitId: null, entries: [
      {...event, clientEntryId: "new-event-a"}, {...event, clientEntryId: "new-event-b"}
    ]}
  ];
  const latestResponse = "latest exact answer\n ä🙂 \u0000 ";
  const saved = await save("new-packet", latestResponse, replacementLogs);
  assert.equal(saved.status, 200);
  assert.equal(saved.body.testRun.unitResponses["UNIT.LOG"], latestResponse);
  assert.equal((await save("another-retry-packet", latestResponse, replacementLogs)).status, 200);
  const readLogs = (testRunId: string) => requestJson<{items: Array<{testLog: {
    participantTestLogId: string; unitKey: string | null; logContent: string
  }}>}>(`${scope}/test-logs?testRunId=${testRunId}&logKey=REPLACEMENT_EVENT&limit=100`);
  const logs = await readLogs(owner.testRunId);
  assert.equal(logs.status, 200);
  assert.equal(logs.body.items.length, 4);
  assert.deepEqual(logs.body.items.map(item => item.testLog.participantTestLogId).sort(), [
    `delivery:${owner.testRunId}:legacy-packet:log:0`, `delivery:${owner.testRunId}:legacy-packet:log:1`,
    `delivery:${owner.testRunId}:new-event-a`, `delivery:${owner.testRunId}:new-event-b`
  ].sort());
  assert.equal(logs.body.items.filter(item => item.testLog.unitKey === "UNIT.LOG").length, 1);
  for (const clientEntryId of [null, 12, "", "has space", "x".repeat(211)]) {
    const invalid = await save("invalid-entry-id", "must never overwrite the answer", [{
      unitKey: null, originalUnitId: null, entries: [{...event, clientEntryId}]
    }]);
    assert.equal(invalid.status, 400);
    assert.equal(invalid.body.error, "participant_test_log_entry_id_invalid");
  }
  const other = await start("log-other");
  const otherPath = `/api/v1/participant/test-runs/${other.testRunId}/save-progress`;
  const denied = await requestJson<{error: string}>(otherPath, {
    method: "POST", headers: {authorization: `Bearer ${owner.sessionToken}`},
    body: {deliveryId: "other-run-packet", responseUnitKey: "UNIT.LOG", status: "running", unitResponse: "unauthorized", logs: replacementLogs}
  });
  assert.equal(denied.status, 401);
  assert.equal(denied.body.error, "participant_session_invalid");
  assert.equal((await requestJson(otherPath, {
    method: "POST", body: {deliveryId: "other-run-packet", responseUnitKey: "UNIT.LOG", status: "running", unitResponse: "other exact answer", logs: replacementLogs}
  })).status, 200);
  assert.equal((await readLogs(other.testRunId)).body.items.length, 4, "Entry identities remain scoped to the authorized Run.");
  assert.deepEqual((await readLogs(owner.testRunId)).body.items, logs.body.items, "Rejected IDs and another Run must leave the original log rows unchanged.");
  const preserved = await requestJson<{currentRunState: {testRun: TestRun}}>(
    `/api/v1/participant/sessions/${saved.body.testRun.participantSessionId}/current-state`
  );
  assert.equal(preserved.status, 200);
  assert.equal(preserved.body.currentRunState.testRun.unitResponses["UNIT.LOG"], latestResponse);
}

export async function checkGroupResultDeletion(
  { requestJson }: Pick<IntegrationHttp, "requestJson">
): Promise<void> {
  // The broad demo-bootstrap scenario above intentionally uses Memory. This
  // independent scenario uses the suite's actual configured durable adapter.
  let signedIn = await requestJson<{ sessionToken: string }>(productionApiRoutes.admin.signIn, {
    method: "POST", body: { username: "integration.admin", password: "integration-secret" }
  });
  if (signedIn.status === 401) {
    assert.equal((await requestJson(productionApiRoutes.admin.bootstrap, {
      method: "POST", body: { username: "integration.admin", displayName: "Integration Admin", password: "integration-secret" }
    })).status, 201);
    signedIn = await requestJson<{ sessionToken: string }>(productionApiRoutes.admin.signIn, {
      method: "POST", body: { username: "integration.admin", password: "integration-secret" }
    });
  }
  assert.equal(signedIn.status, 200);
  const headers = { authorization: `Bearer ${signedIn.body.sessionToken}` };
  const fixture = randomUUID();
  const tenantKey = `group-delete-${fixture}`;
  const workspaceKey = `group-delete-${fixture}`;
  const path = `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}`;
  assert.equal((await requestJson("/api/v1/platform/tenants", {
    method: "POST", headers, body: { tenantKey, displayName: "Owned group deletion" }
  })).status, 201);
  assert.equal((await requestJson(`/api/v1/tenants/${tenantKey}/workspaces`, {
    method: "POST", headers, body: { workspaceKey, displayName: "Owned group deletion" }
  })).status, 201);
  const source = await requestJson<{ sourcePackage: { sourcePackageId: string } }>(`${path}/source-packages`, {
    method: "POST", headers, body: { fileName: "owned.json", mediaType: "application/json", contentStructure: {
      bookletEntries: [{ bookletKey: "owned-booklet", displayLabel: "Owned result fixture",
        unitEntries: [{ unitKey: "owned-unit", displayLabel: "Owned unit", content: "Owned result fixture" }] }]
    } }
  });
  assert.equal(source.status, 201);
  const imported = await requestJson<{ stagedContentRelease: { contentReleaseId: string } }>(`${path}/import-jobs`, {
    method: "POST", headers, body: { sourcePackageId: source.body.sourcePackage.sourcePackageId }
  });
  assert.equal(imported.status, 201);
  assert.equal((await requestJson(`${path}/content-releases/${imported.body.stagedContentRelease.contentReleaseId}/activate`, {
    method: "POST", headers, body: { activatedByActorId: "owned-group-deletion" }
  })).status, 200);
  assert.equal((await requestJson(`${path}/participant-roster`, {
    method: "POST", headers, body: { rosterText: '<Testtakers>' +
      '<Group id="deleted-group"><Login name="deleted-student" mode="run-hot-return"><Booklet>owned-booklet</Booklet></Login></Group>' +
      '<Group id="retained-group"><Login name="retained-student" mode="run-hot-return"><Booklet>owned-booklet</Booklet></Login></Group>' +
      '</Testtakers>' }
  })).status, 201);
  const runs: Array<{ loginKey: string; participantSessionId: string; testRunId: string; answer: string }> = [];
  for (const loginKey of ["deleted-student", "retained-student"]) {
    const identity = await requestJson<{ participantSession: { participantSessionId: string } }>(productionApiRoutes.participant.signIn, {
      method: "POST", body: { tenantKey, workspaceKey, loginKey }
    });
    assert.equal(identity.status, 200);
    const participantSessionId = identity.body.participantSession.participantSessionId;
    const launched = await requestJson<{ testRun: { testRunId: string } }>(`/api/v1/participant/sessions/${participantSessionId}/resume`, {
      method: "POST", body: {}
    });
    assert.equal(launched.status, 200);
    const testRunId = launched.body.testRun.testRunId;
    const answer = `Exact saved answer Ä/β · ${loginKey}`;
    const saved = await requestJson<{ testRun: { unitResponses: Record<string, string> } }>(`/api/v1/participant/test-runs/${testRunId}/save-progress`, {
      method: "POST", body: { status: "running", currentUnitKey: "owned-unit", unitResponse: answer }
    });
    assert.equal(saved.status, 200);
    assert.deepEqual(saved.body.testRun.unitResponses, { "owned-unit": answer });
    assert.equal((await requestJson(`${path}/reviews`, { method: "POST", headers,
      body: { participantSessionId, testRunId, unitKey: "owned-unit", reviewerId: "owned-reviewer", category: "owned", comment: `Owned ${loginKey} review` }
    })).status, 201);
    runs.push({ loginKey, participantSessionId, testRunId, answer });
  }
  const [deleted, retained] = runs;
  assert.ok(deleted && retained);
  const before = await requestJson<{ items: Array<{ groupKey: string; responseCount: number; reviewCount: number; testLogCount: number }> }>(`${path}/results/groups`, { headers });
  assert.equal(before.status, 200);
  assert.deepEqual(before.body.items.map(item => item.groupKey).sort(), ["deleted-group", "retained-group"]);
  assert.ok(before.body.items.every(item => item.responseCount === 1 && item.reviewCount === 1 && item.testLogCount > 0));
  const removal = await requestJson<{ deletion: { deletedTestRunIds: string[]; deletedTestRunCount: number; deletedResponseCount: number; deletedReviewCount: number; deletedTestLogCount: number } }>(`${path}/results/groups`, {
    method: "DELETE", headers, body: { groupKeys: ["deleted-group"], confirmation: workspaceKey }
  });
  assert.equal(removal.status, 200);
  assert.deepEqual(removal.body.deletion.deletedTestRunIds, [deleted.testRunId]);
  assert.equal(removal.body.deletion.deletedTestRunCount, 1);
  assert.equal(removal.body.deletion.deletedResponseCount, 1);
  assert.equal(removal.body.deletion.deletedReviewCount, 1);
  assert.ok(removal.body.deletion.deletedTestLogCount > 0);
  const staleSave = await requestJson<{ error: string }>(`/api/v1/participant/test-runs/${deleted.testRunId}/save-progress`, {
    method: "POST", body: { status: "running", currentUnitKey: "owned-unit", unitResponse: "Must not recreate deleted results." }
  });
  assert.equal(staleSave.status, 401);
  assert.equal(staleSave.body.error, "participant_session_invalid");
  for (const report of ["responses/detailed", "reviews", "test-logs"]) {
    const deletedReport = await requestJson<{ items: unknown[] }>(`${path}/${report}?groupKey=deleted-group`, { headers });
    assert.equal(deletedReport.status, 200, report);
    assert.deepEqual(deletedReport.body.items, [], report);
  }
  const remaining = await requestJson<typeof before.body>(`${path}/results/groups`, { headers });
  assert.equal(remaining.status, 200);
  assert.deepEqual(remaining.body.items.map(item => item.groupKey), ["retained-group"]);
  assert.equal(remaining.body.items[0]?.responseCount, 1);
  assert.equal(remaining.body.items[0]?.reviewCount, 1);
  const retainedState = await requestJson<{ currentRunState: { testRun: { testRunId: string; unitResponses: Record<string, string> } } }>(
    `/api/v1/participant/sessions/${retained.participantSessionId}/current-state?testRunId=${retained.testRunId}`
  );
  assert.equal(retainedState.status, 200);
  assert.equal(retainedState.body.currentRunState.testRun.testRunId, retained.testRunId);
  assert.deepEqual(retainedState.body.currentRunState.testRun.unitResponses, { "owned-unit": retained.answer });
}
