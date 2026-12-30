import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Pool } from "pg";
import type { AdminSignInResponse } from "@testcenter-rewrite-app/contracts";
import type { IntegrationHttp } from "../http.js";
import { createIsolatedServer, closeServer } from "../servers.js";
import { assertSecurityHeaders } from "../assertions.js";

export async function checkParticipantEvents(
  {
    participantHttpHeaders,
    requestJsonAt,
    requestTextAt,
    issueMonitorCommandAndExecuteAt
  }: Pick<IntegrationHttp,
    | "participantHttpHeaders"
    | "requestJsonAt"
    | "requestTextAt"
    | "issueMonitorCommandAndExecuteAt"
  >
): Promise<void> {
  const isolated = await createIsolatedServer({
    FIRST_SLICE_STORE: "memory",
    FIRST_SLICE_BOOTSTRAP_DEMO: "true"
  });
  const abortController = new AbortController();

  try {
    const participantSignIn = await requestJsonAt<{
      participantSession: { participantSessionId: string };
    }>(isolated.baseUrl, "/api/v1/participant/auth/sign-in", {
      method: "POST",
      body: {
        workspaceKey: "demo-workspace",
        loginKey: "student-demo"
      }
    });
    const participantSessionId =
      participantSignIn.body.participantSession.participantSessionId;
    const resumed = await requestJsonAt<{
      testRun: { testRunId: string; status: string };
    }>(
      isolated.baseUrl,
      `/api/v1/participant/sessions/${participantSessionId}/resume`,
      { method: "POST" }
    );
    assert.equal(resumed.body.testRun.status, "running");

    const streamResponse = await fetch(
      `${isolated.baseUrl}/api/v1/participant/sessions/${participantSessionId}/events`,
      {
        headers: { accept: "text/event-stream", ...participantHttpHeaders(isolated.baseUrl,
          `/api/v1/participant/sessions/${participantSessionId}/events`) },
        signal: abortController.signal
      }
    );
    assert.equal(streamResponse.status, 200);
    assert.equal(
      streamResponse.headers.get("content-type"),
      "text/event-stream; charset=utf-8"
    );
    assert.equal(
      streamResponse.headers.get("cache-control"),
      "no-cache, no-transform"
    );
    assert.equal(streamResponse.headers.get("x-accel-buffering"), "no");
    assertSecurityHeaders(streamResponse);
    assert.ok(streamResponse.body);

    const reader = streamResponse.body!.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    const readEvent = async (
      expectedEventType: "snapshot" | "change"
    ): Promise<{
      eventType: string;
      sequence: number;
      participantSessionId: string;
      testRunId: string;
      revision: string;
      connectionId: string;
    }> => {
      const deadline = Date.now() + 5_000;
      while (Date.now() < deadline) {
        let boundary = buffer.indexOf("\n\n");
        while (boundary >= 0) {
          const frame = buffer.slice(0, boundary);
          buffer = buffer.slice(boundary + 2);
          const eventType = frame
            .split("\n")
            .find(line => line.startsWith("event: "))
            ?.slice("event: ".length);
          const data = frame
            .split("\n")
            .find(line => line.startsWith("data: "))
            ?.slice("data: ".length);
          if (eventType === expectedEventType && data) {
            return JSON.parse(data) as {
              eventType: string;
              sequence: number;
              participantSessionId: string;
              testRunId: string;
              revision: string;
              connectionId: string;
            };
          }
          boundary = buffer.indexOf("\n\n");
        }

        const remainingMs = deadline - Date.now();
        const chunk = await new Promise<ReadableStreamReadResult<Uint8Array>>(
          (resolve, reject) => {
            const timeout = setTimeout(
              () => reject(new Error(`Timed out waiting for ${expectedEventType}.`)),
              remainingMs
            );
            void reader.read().then(
              result => {
                clearTimeout(timeout);
                resolve(result);
              },
              error => {
                clearTimeout(timeout);
                reject(error);
              }
            );
          }
        );
        if (chunk.done) {
          throw new Error(
            `Participant event stream closed before ${expectedEventType}.`
          );
        }
        buffer += decoder.decode(chunk.value, { stream: true });
      }
      throw new Error(`Timed out waiting for ${expectedEventType}.`);
    };

    const snapshot = await readEvent("snapshot");
    assert.equal(snapshot.eventType, "snapshot");
    assert.equal(snapshot.sequence, 1);
    assert.equal(snapshot.participantSessionId, participantSessionId);
    assert.equal(snapshot.testRunId, resumed.body.testRun.testRunId);
    assert.match(snapshot.revision, /^[a-f0-9]{64}$/);
    assert.match(snapshot.connectionId, /^[a-f0-9-]{36}$/);
    const acknowledgementPath = `/api/v1/participant/sessions/${participantSessionId}/events/acknowledgements`;
    const acknowledgement = { testRunId: snapshot.testRunId, connectionId: snapshot.connectionId };
    assert.equal((await fetch(`${isolated.baseUrl}${acknowledgementPath}`, {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(acknowledgement)
    })).status, 401, "Lease renewals require the existing participant credential.");
    assert.equal((await requestJsonAt(isolated.baseUrl, acknowledgementPath, {
      method: "POST", body: { ...acknowledgement, testRunId: "foreign-run" }
    })).status, 409);
    assert.equal((await requestJsonAt(isolated.baseUrl, acknowledgementPath, {
      method: "POST", body: { ...acknowledgement, connectionId: "unknown" }
    })).status, 400);
    assert.equal((await requestJsonAt(isolated.baseUrl, acknowledgementPath, {
      method: "POST", body: acknowledgement
    })).status, 200);
    const openRunsPath = "/api/v1/tenants/demo-tenant/workspaces/demo-workspace/monitor/open-runs";
    const connection = async () => {
      const result = await requestJsonAt<{ items: Array<{ testRunId: string; testState: { CONNECTION?: string } }> }>(
        isolated.baseUrl, openRunsPath);
      return result.body.items.find(run => run.testRunId === snapshot.testRunId)?.testState.CONNECTION;
    };
    assert.equal(await connection(), "WEBSOCKET");

    const pause = await issueMonitorCommandAndExecuteAt<{
      command: { testRun: { status: string } };
    }>(
      isolated.baseUrl,
      `/api/v1/tenants/demo-tenant/workspaces/demo-workspace/monitor/open-runs/${resumed.body.testRun.testRunId}/commands`,
      {
        method: "POST",
        body: { commandType: "pause", actorId: "participant-stream-test" }
      }
    );
    assert.equal(pause.body.command.testRun.status, "paused");

    const change = await readEvent("change");
    assert.equal(change.eventType, "change");
    assert.equal(change.sequence, 2);
    assert.equal(change.participantSessionId, participantSessionId);
    assert.equal(change.testRunId, resumed.body.testRun.testRunId);
    assert.notEqual(change.revision, snapshot.revision);
    abortController.abort();
    const lostDeadline = Date.now() + 5_000;
    while (await connection() !== "LOST" && Date.now() < lostDeadline) {
      await new Promise(resolve => setTimeout(resolve, 25));
    }
    assert.equal(await connection(), "LOST", "A real stream close records server-side loss.");
    assert.equal((await requestJsonAt(isolated.baseUrl, acknowledgementPath, {
      method: "POST", body: acknowledgement
    })).status, 409, "An old token cannot revive the closed stream.");
    await requestJsonAt(isolated.baseUrl,
      `/api/v1/participant/sessions/${participantSessionId}/current-state`);
    assert.equal(await connection(), "POLLING", "A real participant read restores polling after loss.");
    const connectionLogs = await requestTextAt(isolated.baseUrl,
      `/api/v1/tenants/demo-tenant/workspaces/demo-workspace/exports/logs.csv?testRunId=${snapshot.testRunId}&logKey=CONNECTION`);
    assert.equal(connectionLogs.status, 200);
    assert.ok(connectionLogs.body.includes('"0";"""CONNECTION"" : LOST"'));
    assert.ok(connectionLogs.body.includes('"0";"""CONNECTION"" : POLLING"'));
    const completed = await issueMonitorCommandAndExecuteAt(isolated.baseUrl,
      `${openRunsPath}/${snapshot.testRunId}/commands`, {
        method: "POST", body: { commandType: "complete", actorId: "participant-stream-test" }
      });
    assert.equal(completed.status, 200);
    const closedStream = await requestJsonAt<{ error: string }>(isolated.baseUrl,
      `/api/v1/participant/sessions/${participantSessionId}/events`);
    assert.equal(closedStream.status, 409, "An ended run is unavailable, not a server failure.");
    assert.equal(closedStream.body.error, "participant_connection_unavailable");
  } finally {
    abortController.abort();
    await closeServer(isolated.server);
  }
}

export async function checkMonitorEvents(
  { requestJsonAt, issueMonitorCommandAndExecuteAt }: Pick<IntegrationHttp, "requestJsonAt" | "issueMonitorCommandAndExecuteAt">
): Promise<void> {
  const isolated = await createIsolatedServer({
    FIRST_SLICE_STORE: "memory",
    FIRST_SLICE_BOOTSTRAP_DEMO: "true",
    FIRST_SLICE_OPERATOR_AUTH_REQUIRED: "true"
  });
  const abortController = new AbortController();

  try {
    const signIn = await requestJsonAt<{
      sessionToken: string;
      adminSession: { adminSessionId: string };
    }>(
      isolated.baseUrl,
      "/api/v1/admin/auth/sign-in",
      {
        method: "POST",
        body: {
          username: "demo-admin",
          password: "demo-admin-password"
        }
      }
    );
    assert.equal(signIn.status, 200);
    const authorization = `Bearer ${signIn.body.sessionToken}`;

    const participantSignIn = await requestJsonAt<{
      participantSession: { participantSessionId: string };
    }>(isolated.baseUrl, "/api/v1/participant/auth/sign-in", {
      method: "POST",
      body: {
        workspaceKey: "demo-workspace",
        loginKey: "student-demo"
      }
    });
    const resumed = await requestJsonAt<{
      testRun: { testRunId: string; status: string };
    }>(
      isolated.baseUrl,
      `/api/v1/participant/sessions/${participantSignIn.body.participantSession.participantSessionId}/resume`,
      { method: "POST" }
    );
    assert.equal(resumed.body.testRun.status, "running");

    const streamResponse = await fetch(
      `${isolated.baseUrl}/api/v1/tenants/demo-tenant/workspaces/demo-workspace/monitor/events`,
      {
        headers: {
          accept: "text/event-stream",
          authorization
        },
        signal: abortController.signal
      }
    );
    assert.equal(streamResponse.status, 200);
    assert.equal(
      streamResponse.headers.get("content-type"),
      "text/event-stream; charset=utf-8"
    );
    assert.equal(
      streamResponse.headers.get("cache-control"),
      "no-cache, no-transform"
    );
    assert.equal(streamResponse.headers.get("x-accel-buffering"), "no");
    assertSecurityHeaders(streamResponse);
    assert.ok(streamResponse.body);

    const reader = streamResponse.body!.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    const readEvent = async (
      expectedEventType: "snapshot" | "change"
    ): Promise<{
      eventType: string;
      sequence: number;
      tenantKey: string;
      workspaceKey: string;
      revision: string;
      openRunCount: number;
    }> => {
      const deadline = Date.now() + 5_000;
      while (Date.now() < deadline) {
        let boundary = buffer.indexOf("\n\n");
        while (boundary >= 0) {
          const frame = buffer.slice(0, boundary);
          buffer = buffer.slice(boundary + 2);
          const eventType = frame
            .split("\n")
            .find(line => line.startsWith("event: "))
            ?.slice("event: ".length);
          const data = frame
            .split("\n")
            .find(line => line.startsWith("data: "))
            ?.slice("data: ".length);
          if (eventType === expectedEventType && data) {
            return JSON.parse(data) as {
              eventType: string;
              sequence: number;
              tenantKey: string;
              workspaceKey: string;
              revision: string;
              openRunCount: number;
            };
          }
          boundary = buffer.indexOf("\n\n");
        }

        const remainingMs = deadline - Date.now();
        const chunk = await new Promise<ReadableStreamReadResult<Uint8Array>>(
          (resolve, reject) => {
            const timeout = setTimeout(
              () => reject(new Error(`Timed out waiting for ${expectedEventType}.`)),
              remainingMs
            );
            void reader.read().then(
              result => {
                clearTimeout(timeout);
                resolve(result);
              },
              error => {
                clearTimeout(timeout);
                reject(error);
              }
            );
          }
        );
        if (chunk.done) {
          throw new Error(
            `Monitor event stream closed before ${expectedEventType}.`
          );
        }
        buffer += decoder.decode(chunk.value, { stream: true });
      }
      throw new Error(`Timed out waiting for ${expectedEventType}.`);
    };

    const snapshot = await readEvent("snapshot");
    assert.equal(snapshot.eventType, "snapshot");
    assert.equal(snapshot.sequence, 1);
    assert.equal(snapshot.tenantKey, "demo-tenant");
    assert.equal(snapshot.workspaceKey, "demo-workspace");
    assert.match(snapshot.revision, /^[a-f0-9]{64}$/);
    assert.equal(snapshot.openRunCount, 1);

    const pause = await issueMonitorCommandAndExecuteAt<{
      command: { testRun: { status: string } };
    }>(
      isolated.baseUrl,
      `/api/v1/tenants/demo-tenant/workspaces/demo-workspace/monitor/open-runs/${resumed.body.testRun.testRunId}/commands`,
      {
        method: "POST",
        headers: { authorization },
        body: { commandType: "pause", actorId: "stream-test" }
      }
    );
    assert.equal(pause.body.command.testRun.status, "paused");

    const change = await readEvent("change");
    assert.equal(change.eventType, "change");
    assert.equal(change.sequence, 2);
    assert.notEqual(change.revision, snapshot.revision);
    assert.equal(change.openRunCount, 1);

    const replacementSignIn = await requestJsonAt<{ sessionToken: string }>(
      isolated.baseUrl,
      "/api/v1/admin/auth/sign-in",
      {
        method: "POST",
        body: {
          username: "demo-admin",
          password: "demo-admin-password"
        }
      }
    );
    const revoked = await requestJsonAt<{ adminSession: { revokedAt: string } }>(
      isolated.baseUrl,
      `/api/v1/admin/auth/sessions/${signIn.body.adminSession.adminSessionId}`,
      {
        method: "DELETE",
        headers: {
          authorization: `Bearer ${replacementSignIn.body.sessionToken}`
        }
      }
    );
    assert.equal(revoked.status, 200);
    assert.ok(revoked.body.adminSession.revokedAt);

    const streamClosed = await new Promise<boolean>((resolve, reject) => {
      const timeout = setTimeout(
        () => reject(new Error("Monitor stream stayed open after session revocation.")),
        5_000
      );
      const readUntilClosed = (): void => {
        void reader.read().then(
          result => {
            if (result.done) {
              clearTimeout(timeout);
              resolve(true);
              return;
            }
            readUntilClosed();
          },
          error => {
            clearTimeout(timeout);
            reject(error);
          }
        );
      };
      readUntilClosed();
    });
    assert.equal(streamClosed, true);
  } finally {
    abortController.abort();
    await closeServer(isolated.server);
  }
}

export async function checkMonitorRosterCounts(
  { requestJson }: Pick<IntegrationHttp, "requestJson">
): Promise<void> {
  const tenantKey = "integration-tenant-roster-monitor";
  const workspaceKey = "integration-workspace-roster-monitor";

  await requestJson("/api/v1/platform/tenants", {
    method: "POST",
    body: { tenantKey, displayName: tenantKey }
  });
  await requestJson(`/api/v1/tenants/${tenantKey}/workspaces`, {
    method: "POST",
    body: { workspaceKey, displayName: workspaceKey }
  });

  await requestJson(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/participant-roster`,
    {
      method: "POST",
      body: {
        rosterText: [
          "monitor-a,group:monitor-alpha,booklet:starter,Monitor Alpha",
          "monitor-b,group:monitor-beta,booklet:starter,Monitor Beta"
        ].join("\n")
      }
    }
  );

  const summary = await requestJson<{
    studyMonitorSummary: {
      expectedParticipantCount: number;
      rosterEntryCount: number;
      participantSessionCount: number;
      notStartedCount: number;
      notStartedParticipants: Array<{
        loginKey: string;
        groupKey: string;
        bookletKey: string | null;
        displayName: string | null;
      }>;
      groups: Array<{
        groupKey: string;
        expectedParticipantCount: number;
        rosterEntryCount: number;
        participantSessionCount: number;
        notStartedCount: number;
      }>;
      bookletProgress: Array<{
        bookletKey: string;
        expectedParticipantCount: number;
        rosterEntryCount: number;
        participantSessionCount: number;
        testRunCount: number;
        notStartedCount: number;
      }>;
    };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/study-monitor/summary`
  );

  assert.equal(summary.status, 200);
  assert.equal(summary.body.studyMonitorSummary.expectedParticipantCount, 2);
  assert.equal(summary.body.studyMonitorSummary.rosterEntryCount, 2);
  assert.equal(summary.body.studyMonitorSummary.participantSessionCount, 0);
  assert.equal(summary.body.studyMonitorSummary.notStartedCount, 2);
  assert.deepEqual(
    summary.body.studyMonitorSummary.notStartedParticipants.map(entry => ({
      loginKey: entry.loginKey,
      groupKey: entry.groupKey,
      bookletKey: entry.bookletKey,
      displayName: entry.displayName
    })),
    [
      {
        loginKey: "monitor-a",
        groupKey: "group:monitor-alpha",
        bookletKey: "booklet:starter",
        displayName: "Monitor Alpha"
      },
      {
        loginKey: "monitor-b",
        groupKey: "group:monitor-beta",
        bookletKey: "booklet:starter",
        displayName: "Monitor Beta"
      }
    ]
  );
  assert.deepEqual(
    summary.body.studyMonitorSummary.groups.map(group => ({
      groupKey: group.groupKey,
      expectedParticipantCount: group.expectedParticipantCount,
      rosterEntryCount: group.rosterEntryCount,
      participantSessionCount: group.participantSessionCount,
      notStartedCount: group.notStartedCount
    })),
    [
      {
        groupKey: "group:monitor-alpha",
        expectedParticipantCount: 1,
        rosterEntryCount: 1,
        participantSessionCount: 0,
        notStartedCount: 1
      },
      {
        groupKey: "group:monitor-beta",
        expectedParticipantCount: 1,
        rosterEntryCount: 1,
        participantSessionCount: 0,
        notStartedCount: 1
      }
    ]
  );
  assert.deepEqual(
    summary.body.studyMonitorSummary.bookletProgress.map(booklet => ({
      bookletKey: booklet.bookletKey,
      expectedParticipantCount: booklet.expectedParticipantCount,
      rosterEntryCount: booklet.rosterEntryCount,
      participantSessionCount: booklet.participantSessionCount,
      testRunCount: booklet.testRunCount,
      notStartedCount: booklet.notStartedCount
    })),
    [
      {
        bookletKey: "booklet:starter",
        expectedParticipantCount: 2,
        rosterEntryCount: 2,
        participantSessionCount: 0,
        testRunCount: 0,
        notStartedCount: 2
      }
    ]
  );

  const groupDetail = await requestJson<{
    studyMonitorGroup: {
      expectedParticipantCount: number;
      rosterEntryCount: number;
      participantSessionCount: number;
      notStartedCount: number;
      rosterEntries: Array<{ loginKey: string; displayName: string | null }>;
    };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/study-monitor/groups/group%3Amonitor-alpha`
  );

  assert.equal(groupDetail.status, 200);
  assert.equal(groupDetail.body.studyMonitorGroup.expectedParticipantCount, 1);
  assert.equal(groupDetail.body.studyMonitorGroup.rosterEntryCount, 1);
  assert.equal(groupDetail.body.studyMonitorGroup.participantSessionCount, 0);
  assert.equal(groupDetail.body.studyMonitorGroup.notStartedCount, 1);
  assert.equal(
    groupDetail.body.studyMonitorGroup.rosterEntries[0]?.loginKey,
    "monitor-a"
  );

  const bookletDetail = await requestJson<{
    studyMonitorBooklet: {
      expectedParticipantCount: number;
      rosterEntryCount: number;
      participantSessionCount: number;
      testRunCount: number;
      notStartedCount: number;
      rosterEntries: Array<{ loginKey: string; displayName: string | null }>;
    };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/study-monitor/booklets/booklet%3Astarter`
  );

  assert.equal(bookletDetail.status, 200);
  assert.equal(bookletDetail.body.studyMonitorBooklet.expectedParticipantCount, 2);
  assert.equal(bookletDetail.body.studyMonitorBooklet.rosterEntryCount, 2);
  assert.equal(bookletDetail.body.studyMonitorBooklet.participantSessionCount, 0);
  assert.equal(bookletDetail.body.studyMonitorBooklet.testRunCount, 0);
  assert.equal(bookletDetail.body.studyMonitorBooklet.notStartedCount, 2);
  assert.deepEqual(
    bookletDetail.body.studyMonitorBooklet.rosterEntries.map(entry => ({
      loginKey: entry.loginKey,
      displayName: entry.displayName
    })),
    [
      { loginKey: "monitor-a", displayName: "Monitor Alpha" },
      { loginKey: "monitor-b", displayName: "Monitor Beta" }
    ]
  );
}

export async function checkMonitorBookletDetails(
  { requestJsonAt }: Pick<IntegrationHttp, "requestJsonAt">
): Promise<void> {
  const directory = mkdtempSync(join(tmpdir(), "owned-monitor-detail-"));
  const schema = "owned_monitor_detail_" + randomUUID().replaceAll("-", "");
  let isolated: Awaited<ReturnType<typeof createIsolatedServer>> | undefined;
  let pool: Pool | undefined, created = false;
  try {
    let postgresUrl: string | undefined;
    if (process.env.FIRST_SLICE_STORE === "postgres") {
      pool = new Pool({connectionString: process.env.FIRST_SLICE_POSTGRES_URL});
      await pool.query(`CREATE SCHEMA "${schema}"`); created = true;
      const url = new URL(process.env.FIRST_SLICE_POSTGRES_URL!);
      url.searchParams.set("options", "-c search_path=" + schema); postgresUrl = url.toString();
    }
    isolated = await createIsolatedServer({
      FIRST_SLICE_OPERATOR_AUTH_REQUIRED: "true", FIRST_SLICE_BOOTSTRAP_DEMO: "true",
      FIRST_SLICE_FILE: join(directory, "owned.json"), FIRST_SLICE_SQLITE_FILE: join(directory, "owned.sqlite"),
      ...(postgresUrl ? {FIRST_SLICE_POSTGRES_URL: postgresUrl} : {})
    });
    const ownedBaseUrl = isolated.baseUrl;
    const signedIn = await requestJsonAt<AdminSignInResponse>(ownedBaseUrl, "/api/v1/admin/auth/sign-in", {
      method: "POST", body: {username: "demo-admin", password: "demo-admin-password"}
    });
    assert.equal(signedIn.status, 200);
    const headers = {authorization: `Bearer ${signedIn.body.sessionToken}`};
    const post = (path: string, body: unknown, participantToken?: string) => requestJsonAt<any>(ownedBaseUrl, path, {
      method: "POST", headers: participantToken ? {authorization: `Bearer ${participantToken}`} : headers, body
    });
    const workspaceKey = `owned-monitor-assignments-${randomUUID()}`;
    assert.equal((await post("/api/v1/tenants/demo-tenant/workspaces", {workspaceKey, displayName: "Owned monitor assignments"})).status, 201);
    const scope = `/api/v1/tenants/demo-tenant/workspaces/${workspaceKey}`;
    const source = await post(scope + "/source-packages", {fileName: "owned-monitor.json", mediaType: "application/json", contentStructure: {
      bookletEntries: [
        {bookletKey: "OWN.A", displayLabel: "First booklet", unitEntries: [
          {unitKey: "SHARED", displayLabel: "Shared Unit"}, {unitKey: "ONLY.A", displayLabel: "Only first"}]},
        {bookletKey: "OWN.B", displayLabel: "Additional booklet", unitEntries: [
          {unitKey: "SHARED", displayLabel: "Shared Unit"}, {unitKey: "ONLY.B", displayLabel: "Only additional"}]},
        {bookletKey: "UNASSIGNED", displayLabel: "Unassigned", unitEntries: [{unitKey: "OTHER", displayLabel: "Other"}]}
      ]
    }});
    assert.equal(source.status, 201);
    const imported = await post(scope + "/import-jobs", {sourcePackageId: source.body.sourcePackage.sourcePackageId});
    assert.equal(imported.body.importJob.status, "completed");
    assert.equal((await post(scope + `/content-releases/${imported.body.stagedContentRelease.contentReleaseId}/activate`, {})).status, 200);
    const roster = await post(scope + "/participant-roster", {rosterText: JSON.stringify({metadata: {}, groups: [{id: "owned", label: "Owned group", logins: [
      {name: "owned-multi", mode: "run-hot-return", booklets: [{id: "OWN.A"}, {id: "OWN.B", state: "variant:one"}, {id: "OWN.B", state: "variant:two"}]},
      {name: "owned-first-only", mode: "run-hot-return", booklets: [{id: "OWN.A"}]},
      {name: "owned-primary-b", mode: "run-hot-return", booklets: [{id: "OWN.B"}]},
      {name: "owned-preview", mode: "run-review", booklets: [{id: "OWN.B"}]}
    ]}]})});
    assert.equal(roster.status, 201, JSON.stringify(roster.body));
    const detailPath = scope + "/study-monitor/booklets/OWN.B";
    assert.equal((await requestJsonAt(ownedBaseUrl, detailPath)).status, 401);
    const read = (path: string) => requestJsonAt<any>(ownedBaseUrl, path, {headers});
    const detail = await read(detailPath), summary = await read(scope + "/study-monitor/summary");
    assert.equal(detail.status, 200);
    const before = detail.body.studyMonitorBooklet;
    const progress = summary.body.studyMonitorSummary.bookletProgress.find((row: {bookletKey: string}) => row.bookletKey === "OWN.B");
    assert.equal(before.expectedParticipantCount, progress.expectedParticipantCount);
    assert.equal(before.expectedParticipantCount, 2); assert.equal(before.rosterEntryCount, 2);
    assert.equal(before.notStartedCount, 2); assert.equal(before.participantSessionCount, 0); assert.equal(before.testRunCount, 0);
    assert.deepEqual(before.rosterEntries.map((row: {loginKey: string}) => row.loginKey), ["owned-multi", "owned-primary-b"]);
    assert.deepEqual(before.unitProgress.map((row: {unitKey: string; rosterExpectedCount: number; missingResponseCount: number}) =>
      [row.unitKey, row.rosterExpectedCount, row.missingResponseCount]), [["ONLY.B", 2, 2], ["SHARED", 2, 2]]);
    assert.equal((await read(scope + "/study-monitor/booklets/UNASSIGNED")).status, 404);
    const identity = await post("/api/v1/participant/auth/sign-in", {tenantKey: "demo-tenant", workspaceKey, loginKey: "owned-multi"});
    assert.equal(identity.status, 200);
    const launched = await post("/api/v1/participant/starter:launch", {participantSessionId: identity.body.participantSession.participantSessionId,
      bookletKey: "OWN.B#variant:one"}, identity.body.sessionToken);
    assert.equal(launched.status, 200);
    const after = (await read(detailPath)).body.studyMonitorBooklet;
    assert.equal(after.expectedParticipantCount, 2); assert.equal(after.rosterEntryCount, 2);
    assert.equal(after.notStartedCount, 1); assert.equal(after.participantSessionCount, 1); assert.equal(after.testRunCount, 1);
    assert.deepEqual(after.unitProgress.map((row: {unitKey: string; expectedRunCount: number; rosterExpectedCount: number}) =>
      [row.unitKey, row.expectedRunCount, row.rosterExpectedCount]), [["ONLY.B", 2, 1], ["SHARED", 2, 1]]);
  } finally {
    try {if (isolated) await closeServer(isolated.server);}
    finally {
      try {if (created) await pool!.query(`DROP SCHEMA "${schema}" CASCADE`);}
      finally {try {await pool?.end();} finally {rmSync(directory, {recursive: true, force: true});}}
    }
  }
}

export async function checkParticipantSessionList(
  { requestJson, requestText }: Pick<IntegrationHttp, "requestJson" | "requestText">
): Promise<void> {
  const tenantKey = "integration-tenant-sessions";
  const workspaceKey = "integration-workspace-sessions";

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
      fileName: "session.xml",
      mediaType: "application/xml",
      sourceDocument:
        "<assessment><booklet key=\"booklet:session\" label=\"Session\"><unit key=\"unit-session\" label=\"Session Unit\" /></booklet></assessment>"
    }
  });
  const importResult = await requestJson<{
    stagedContentRelease: { contentReleaseId: string };
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/import-jobs`, {
    method: "POST",
    body: {
      sourcePackageId: sourcePackage.body.sourcePackage.sourcePackageId
    }
  });

  const contentReleaseId = importResult.body.stagedContentRelease.contentReleaseId;
  await requestJson(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/content-releases/${contentReleaseId}/activate`,
    {
      method: "POST",
      body: { activatedByActorId: "integration-test" }
    }
  );

  const signIn = await requestJson<{
    participantSession: { participantSessionId: string; loginKey: string };
  }>("/api/v1/participant/auth/sign-in", {
    method: "POST",
    body: {
      workspaceKey,
      loginKey: "session-student"
    }
  });
  const resumedRun = await requestJson<{
    testRun: { testRunId: string; status: string };
  }>(
    `/api/v1/participant/sessions/${signIn.body.participantSession.participantSessionId}/resume`,
    { method: "POST" }
  );
  const signedInOnly = await requestJson<{
    participantSession: { participantSessionId: string; loginKey: string };
  }>("/api/v1/participant/auth/sign-in", {
    method: "POST",
    body: {
      workspaceKey,
      loginKey: "session-student-waiting"
    }
  });

  const participantSessions = await requestJson<{
    items: Array<{
      participantSession: {
        loginKey: string;
        participantSessionId: string;
        groupKey: string;
        status: string;
      };
      latestTestRun: { testRunId: string; bookletKey: string; status: string } | null;
      contentRelease: { contentReleaseId: string; status: string } | null;
    }>;
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/participant-sessions`
  );

  assert.equal(participantSessions.status, 200);
  assert.equal(participantSessions.body.items.length, 2);
  const resumedSessionItem = participantSessions.body.items.find(
    item =>
      item.participantSession.participantSessionId ===
      signIn.body.participantSession.participantSessionId
  );
  assert.notEqual(resumedSessionItem, undefined);
  assert.equal(
    resumedSessionItem?.participantSession.loginKey,
    "session-student"
  );
  assert.equal(
    resumedSessionItem?.latestTestRun?.testRunId,
    resumedRun.body.testRun.testRunId
  );
  assert.equal(
    resumedSessionItem?.latestTestRun?.status,
    "running"
  );
  assert.equal(
    resumedSessionItem?.latestTestRun?.bookletKey,
    "booklet:session"
  );
  assert.equal(
    resumedSessionItem?.contentRelease?.contentReleaseId,
    contentReleaseId
  );
  assert.equal(resumedSessionItem?.contentRelease?.status, "active");

  const loginFilteredSessions = await requestJson<typeof participantSessions.body>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/participant-sessions?loginKey=session-student`
  );

  assert.equal(loginFilteredSessions.status, 200);
  assert.equal(loginFilteredSessions.body.items.length, 1);
  assert.equal(
    loginFilteredSessions.body.items[0]?.participantSession.participantSessionId,
    signIn.body.participantSession.participantSessionId
  );

  const groupFilteredSessions = await requestJson<typeof participantSessions.body>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/participant-sessions?groupKey=group%3Asession-student-waiting`
  );

  assert.equal(groupFilteredSessions.status, 200);
  assert.equal(groupFilteredSessions.body.items.length, 1);
  assert.equal(
    groupFilteredSessions.body.items[0]?.participantSession.participantSessionId,
    signedInOnly.body.participantSession.participantSessionId
  );

  const launchedSessions = await requestJson<typeof participantSessions.body>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/participant-sessions?status=launched`
  );

  assert.equal(launchedSessions.status, 200);
  assert.equal(launchedSessions.body.items.length, 1);
  assert.equal(
    launchedSessions.body.items[0]?.participantSession.participantSessionId,
    signIn.body.participantSession.participantSessionId
  );

  const bookletFilteredSessions = await requestJson<typeof participantSessions.body>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/participant-sessions?bookletKey=booklet%3Asession`
  );

  assert.equal(bookletFilteredSessions.status, 200);
  assert.equal(bookletFilteredSessions.body.items.length, 1);
  assert.equal(
    bookletFilteredSessions.body.items[0]?.participantSession.participantSessionId,
    signIn.body.participantSession.participantSessionId
  );
  assert.equal(
    bookletFilteredSessions.body.items[0]?.latestTestRun?.bookletKey,
    "booklet:session"
  );

  const releaseFilteredSessions = await requestJson<typeof participantSessions.body>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/participant-sessions?contentReleaseId=${contentReleaseId}&limit=1`
  );

  assert.equal(releaseFilteredSessions.status, 200);
  assert.equal(releaseFilteredSessions.body.items.length, 1);
  assert.equal(
    releaseFilteredSessions.body.items[0]?.contentRelease?.contentReleaseId,
    contentReleaseId
  );

  const participantSessionsCsv = await requestText(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/exports/participant-sessions.csv?bookletKey=booklet%3Asession&limit=10`
  );

  assert.equal(participantSessionsCsv.status, 200);
  assert.match(
    participantSessionsCsv.body,
    /^tenantKey,workspaceKey,participantSessionId,loginKey,groupKey,groupLabel,executionMode,sessionStatus,createdAt,contentReleaseId,releaseLabel,latestTestRunId,latestBookletKey,latestRunStatus,latestCurrentUnitKey,latestRunUpdatedAt,rosterBookletKey,rosterDisplayName,validUntil\n/
  );
  assert.match(participantSessionsCsv.body, /booklet:session/);
  assert.equal(participantSessionsCsv.body.trim().split("\n").length, 2);

  const invalidParticipantSessionStatus = await requestJson<{ error: string }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/participant-sessions?status=unsupported`
  );

  assert.equal(invalidParticipantSessionStatus.status, 400);
  assert.equal(
    invalidParticipantSessionStatus.body.error,
    "participant_session_status_invalid"
  );

  const invalidParticipantSessionLimit = await requestJson<{ error: string }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/participant-sessions?limit=0`
  );

  assert.equal(invalidParticipantSessionLimit.status, 400);
  assert.equal(
    invalidParticipantSessionLimit.body.error,
    "participant_session_limit_invalid"
  );

  const participantSessionDetail = await requestJson<{
    participantSessionDetail: {
      participantSession: { participantSessionId: string; loginKey: string };
      contentRelease: { contentReleaseId: string; status: string } | null;
      testRuns: Array<{ testRunId: string; status: string }>;
      runSummaries: Array<{
        testRun: { testRunId: string; status: string };
        responseCount: number;
        reviewCount: number;
      }>;
      responseCount: number;
      reviewCount: number;
      reviews: Array<{ reviewId: string }>;
    };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/participant-sessions/${signIn.body.participantSession.participantSessionId}`
  );

  assert.equal(participantSessionDetail.status, 200);
  assert.equal(
    participantSessionDetail.body.participantSessionDetail.participantSession.loginKey,
    "session-student"
  );
  assert.equal(
    participantSessionDetail.body.participantSessionDetail.contentRelease?.contentReleaseId,
    contentReleaseId
  );
  assert.equal(
    participantSessionDetail.body.participantSessionDetail.testRuns[0]?.testRunId,
    resumedRun.body.testRun.testRunId
  );
  assert.equal(participantSessionDetail.body.participantSessionDetail.responseCount, 0);
  assert.equal(participantSessionDetail.body.participantSessionDetail.reviewCount, 0);
  assert.equal(participantSessionDetail.body.participantSessionDetail.reviews.length, 0);
  assert.equal(
    participantSessionDetail.body.participantSessionDetail.runSummaries[0]?.testRun
      .testRunId,
    resumedRun.body.testRun.testRunId
  );
  assert.equal(
    participantSessionDetail.body.participantSessionDetail.runSummaries[0]
      ?.responseCount,
    0
  );
  assert.equal(
    participantSessionDetail.body.participantSessionDetail.runSummaries[0]?.reviewCount,
    0
  );

  const activityEvents = await requestJson<{
    items: Array<{
      activityEvent: { eventType: string; subjectId: string };
    }>;
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/activity-events`
  );

  assert.equal(activityEvents.status, 200);
  assert.equal(
    activityEvents.body.items.some(
      item =>
        item.activityEvent.eventType === "participant_signed_in" &&
        item.activityEvent.subjectId ===
          signIn.body.participantSession.participantSessionId
    ),
    true
  );
  assert.equal(
    activityEvents.body.items.some(
      item =>
        item.activityEvent.eventType === "participant_session_resumed" &&
        item.activityEvent.subjectId === resumedRun.body.testRun.testRunId
    ),
    true
  );

  const signedInActivityEvents = await requestJson<{
    items: Array<{ activityEvent: { eventType: string } }>;
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/activity-events?eventType=participant_signed_in`
  );

  assert.equal(signedInActivityEvents.status, 200);
  assert.equal(signedInActivityEvents.body.items.length > 0, true);
  assert.equal(
    signedInActivityEvents.body.items.every(
      item => item.activityEvent.eventType === "participant_signed_in"
    ),
    true
  );

  const sessionActivityEvents = await requestJson<{
    items: Array<{
      activityEvent: { subjectType: string; subjectId: string };
    }>;
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/activity-events?subjectType=participant_session&subjectId=${signIn.body.participantSession.participantSessionId}`
  );

  assert.equal(sessionActivityEvents.status, 200);
  assert.equal(sessionActivityEvents.body.items.length, 1);
  assert.equal(
    sessionActivityEvents.body.items[0]?.activityEvent.subjectType,
    "participant_session"
  );
  assert.equal(
    sessionActivityEvents.body.items[0]?.activityEvent.subjectId,
    signIn.body.participantSession.participantSessionId
  );

  const limitedActivityEvents = await requestJson<{ items: unknown[] }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/activity-events?limit=1`
  );

  assert.equal(limitedActivityEvents.status, 200);
  assert.equal(limitedActivityEvents.body.items.length, 1);

  const invalidActivityEventType = await requestJson<{ error: string }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/activity-events?eventType=unsupported`
  );

  assert.equal(invalidActivityEventType.status, 400);
  assert.equal(
    invalidActivityEventType.body.error,
    "workspace_activity_event_type_invalid"
  );

  const invalidActivitySubjectType = await requestJson<{ error: string }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/activity-events?subjectType=unsupported`
  );

  assert.equal(invalidActivitySubjectType.status, 400);
  assert.equal(
    invalidActivitySubjectType.body.error,
    "workspace_activity_subject_type_invalid"
  );

  const invalidActivityLimit = await requestJson<{ error: string }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/activity-events?limit=0`
  );

  assert.equal(invalidActivityLimit.status, 400);
  assert.equal(invalidActivityLimit.body.error, "workspace_activity_limit_invalid");
}

export async function checkBulkCommands(
  { requestJsonAt, issueMonitorCommandAndExecuteAt }: Pick<IntegrationHttp, "requestJsonAt" | "issueMonitorCommandAndExecuteAt">
): Promise<void> {
  const isolated = await createIsolatedServer({
    FIRST_SLICE_STORE: process.env.FIRST_SLICE_STORE ?? "memory",
    FIRST_SLICE_BOOTSTRAP_DEMO: "true",
    FIRST_SLICE_OPERATOR_AUTH_REQUIRED: "false"
  });

  try {
    // Implicit bulk scopes must use a private workspace: Source termination
    // intentionally leaves earlier tests' Runs resumable in a shared database.
    const tenantKey = `owned-bulk-${randomUUID()}`, workspaceKey = "owned-bulk";
    const workspacePath = `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}`;
    assert.equal((await requestJsonAt(isolated.baseUrl, "/api/v1/platform/tenants", { method: "POST", body: { tenantKey, displayName: "Owned bulk fixture" } })).status, 201);
    assert.equal((await requestJsonAt(isolated.baseUrl, `/api/v1/tenants/${tenantKey}/workspaces`, { method: "POST", body: { workspaceKey, displayName: "Owned bulk fixture" } })).status, 201);
    const source = await requestJsonAt<{ sourcePackage: { sourcePackageId: string } }>(isolated.baseUrl, workspacePath + "/source-packages", { method: "POST", body: { fileName: "owned-bulk.json", mediaType: "application/json", contentStructure: { bookletEntries: [{ bookletKey: "booklet:demo", displayLabel: "Owned bulk", unitEntries: [{ unitKey: "owned-bulk-unit", displayLabel: "Owned unit", content: "Owned bulk fixture" }] }] } } });
    assert.equal(source.status, 201);
    const imported = await requestJsonAt<{ stagedContentRelease: { contentReleaseId: string } }>(isolated.baseUrl, workspacePath + "/import-jobs", { method: "POST", body: { sourcePackageId: source.body.sourcePackage.sourcePackageId } });
    assert.equal(imported.status, 201);
    assert.equal((await requestJsonAt(isolated.baseUrl, workspacePath + `/content-releases/${imported.body.stagedContentRelease.contentReleaseId}/activate`, { method: "POST", body: {} })).status, 200);
    const rosterImport = await requestJsonAt<{ updatedCount: number }>(
      isolated.baseUrl,
      `${workspacePath}/participant-roster`,
      {
        method: "POST",
        body: {
          rosterText: [
            "loginKey,groupKey,bookletKey,displayName",
            "bulk-one,group:bulk,booklet:demo,Bulk One",
            "bulk-two,group:bulk,booklet:demo,Bulk Two"
          ].join("\n")
        }
      }
    );
    assert.equal(rosterImport.status, 201);

    const runIds: string[] = [];
    for (const loginKey of ["bulk-one", "bulk-two"]) {
      const signIn = await requestJsonAt<{
        participantSession: { participantSessionId: string };
      }>(isolated.baseUrl, "/api/v1/participant/auth/sign-in", {
        method: "POST",
        body: {
          tenantKey: tenantKey,
          workspaceKey: workspaceKey,
          loginKey
        }
      });
      assert.equal(signIn.status, 200);
      const resumed = await requestJsonAt<{
        testRun: { testRunId: string; status: string };
      }>(
        isolated.baseUrl,
        `/api/v1/participant/sessions/${signIn.body.participantSession.participantSessionId}/resume`,
        { method: "POST" }
      );
      assert.equal(resumed.status, 200);
      runIds.push(resumed.body.testRun.testRunId);
    }

    const invalidBulk = await issueMonitorCommandAndExecuteAt<{ error: string }>(
      isolated.baseUrl,
      `${workspacePath}/monitor/open-runs/commands`,
      {
        method: "POST",
        body: { commandType: "pause", testRunIds: [] }
      }
    );
    assert.equal(invalidBulk.status, 400);
    assert.equal(invalidBulk.body.error, "monitor_bulk_test_run_ids_invalid");

    const paused = await issueMonitorCommandAndExecuteAt<{
      requestedCount: number;
      succeededCount: number;
      failedCount: number;
      commands: Array<{
        commandType: string;
        actorId: string | null;
        testRun: { testRunId: string; status: string };
      }>;
      failures: Array<{
        testRunId: string;
        statusCode: number;
        error: string;
      }>;
    }>(
      isolated.baseUrl,
      `${workspacePath}/monitor/open-runs/commands`,
      {
        method: "POST",
        body: {
          commandType: "pause",
          actorId: "bulk-operator",
          testRunIds: [runIds[0], "missing-bulk-run", runIds[1], runIds[0]]
        }
      }
    );
    assert.equal(paused.status, 200);
    assert.equal(paused.body.requestedCount, 3);
    assert.equal(paused.body.succeededCount, 2);
    assert.equal(paused.body.failedCount, 1);
    assert.deepEqual(
      paused.body.commands.map(command => command.testRun.testRunId),
      runIds
    );
    assert.equal(
      paused.body.commands.every(command => command.testRun.status === "paused"),
      true
    );
    assert.equal(
      paused.body.commands.every(command => command.actorId === "bulk-operator"),
      true
    );
    assert.equal(paused.body.failures[0]?.testRunId, "missing-bulk-run");
    assert.equal(paused.body.failures[0]?.statusCode, 404);
    assert.equal(paused.body.failures[0]?.error, "test_run_not_found");

    const resumed = await issueMonitorCommandAndExecuteAt<{
      succeededCount: number;
      failedCount: number;
      commands: Array<{ testRun: { status: string } }>;
    }>(
      isolated.baseUrl,
      `${workspacePath}/monitor/open-runs/commands`,
      {
        method: "POST",
        body: {
          commandType: "resume",
          actorId: "bulk-operator",
          testRunIds: runIds
        }
      }
    );
    assert.equal(resumed.status, 200);
    assert.equal(resumed.body.succeededCount, 2);
    assert.equal(resumed.body.failedCount, 0);
    assert.equal(
      resumed.body.commands.every(command => command.testRun.status === "running"),
      true
    );

    const commandHistory = await requestJsonAt<{
      items: Array<{
        activityEvent: { actorId: string | null; subjectId: string | null };
      }>;
    }>(
      isolated.baseUrl,
      `${workspacePath}/activity-events?eventType=monitor_run_command_issued&limit=10`
    );
    assert.equal(commandHistory.status, 200);
    const bulkCommandHistory = commandHistory.body.items.filter(
      item => item.activityEvent.actorId === "bulk-operator"
    );
    assert.equal(bulkCommandHistory.length, 4);
    assert.deepEqual(
      bulkCommandHistory
        .map(item => item.activityEvent.subjectId)
        .sort(),
      [...runIds, ...runIds].sort()
    );

    const lockBeforeFinish = await issueMonitorCommandAndExecuteAt<{
      commands: Array<{ testRun: { locked: boolean } }>;
    }>(
      isolated.baseUrl,
      `${workspacePath}/monitor/open-runs/commands`,
      {
        method: "POST",
        body: {
          commandType: "lock_test",
          testRunIds: [runIds[0]]
        }
      }
    );
    assert.equal(lockBeforeFinish.status, 200);
    assert.equal(lockBeforeFinish.body.commands[0]?.testRun.locked, true);

    const invalidFinishScope = await issueMonitorCommandAndExecuteAt<{ error: string }>(
      isolated.baseUrl,
      `${workspacePath}/monitor/open-runs/commands`,
      {
        method: "POST",
        body: {
          commandType: "pause",
          scope: "all_unlocked_open_runs"
        }
      }
    );
    assert.equal(invalidFinishScope.status, 400);
    assert.equal(invalidFinishScope.body.error, "monitor_bulk_scope_invalid");

    const finished = await issueMonitorCommandAndExecuteAt<{
      requestedCount: number;
      succeededCount: number;
      failedCount: number;
      commands: Array<{
        commandType: string;
        testRun: { testRunId: string; status: string; locked: boolean };
      }>;
    }>(
      isolated.baseUrl,
      `${workspacePath}/monitor/open-runs/commands`,
      {
        method: "POST",
        body: {
          commandType: "complete_and_lock",
          actorId: "finish-all-operator",
          scope: "all_unlocked_open_runs"
        }
      }
    );
    assert.equal(finished.status, 200);
    assert.equal(finished.body.requestedCount, 1);
    assert.equal(finished.body.succeededCount, 1);
    assert.equal(finished.body.failedCount, 0);
    assert.equal(finished.body.commands[0]?.commandType, "complete_and_lock");
    assert.equal(finished.body.commands[0]?.testRun.testRunId, runIds[1]);
    assert.equal(finished.body.commands[0]?.testRun.status, "paused");
    assert.equal(finished.body.commands[0]?.testRun.locked, true);

    const finishedAgain = await issueMonitorCommandAndExecuteAt<{
      requestedCount: number;
      succeededCount: number;
      failedCount: number;
    }>(
      isolated.baseUrl,
      `${workspacePath}/monitor/open-runs/commands`,
      {
        method: "POST",
        body: {
          commandType: "complete_and_lock",
          scope: "all_unlocked_open_runs"
        }
      }
    );
    assert.equal(finishedAgain.status, 200);
    assert.equal(finishedAgain.body.requestedCount, 0);
    assert.equal(finishedAgain.body.succeededCount, 0);
    assert.equal(finishedAgain.body.failedCount, 0);
  } finally {
    await closeServer(isolated.server);
  }
}
