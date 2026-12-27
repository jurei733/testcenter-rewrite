import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { createInMemoryFirstSliceRepository } from "@testcenter-rewrite-app/memory-store";
import { createFileFirstSliceRepository } from "@testcenter-rewrite-app/file-store";
import { createSqliteFirstSliceRepository } from "@testcenter-rewrite-app/sqlite-store";
import { createPostgresFirstSliceStorage } from "@testcenter-rewrite-app/postgres-store";
import { createFirstSliceServices, type FirstSliceRepository } from "@testcenter-rewrite-app/application";
import type { ParticipantSession, TestRun } from "@testcenter-rewrite-app/domain";
import { createZipBase64 } from "../fixtures/zip.js";
import type { IntegrationHttp } from "../http.js";
import { createIsolatedServer, closeServer } from "../servers.js";

export async function checkCredentialRotation(): Promise<void> {
  const storeKind = process.env.FIRST_SLICE_STORE ?? "memory";
  const directory = mkdtempSync(join(tmpdir(), "participant-access-credentials-"));
  const memoryRepository = createInMemoryFirstSliceRepository();
  let shutdown = async () => {};
  const openRepository = async (): Promise<FirstSliceRepository> => {
    if (storeKind === "file") return createFileFirstSliceRepository(join(directory, "store.json"));
    if (storeKind === "sqlite") return createSqliteFirstSliceRepository(join(directory, "store.sqlite"));
    if (storeKind === "postgres") {
      const storage = await createPostgresFirstSliceStorage(process.env.FIRST_SLICE_POSTGRES_URL!);
      shutdown = storage.shutdown;
      return storage.repository;
    }
    return memoryRepository;
  };
  let repository = await openRepository();
  const fixtureId = randomUUID();
  const tenantId = `credential-tenant-${fixtureId}`;
  const workspaceId = `credential-workspace-${fixtureId}`;
  const stamp = "2026-10-03T12:00:00.000Z";
  const deletion = {
    tenantKey: tenantId, tenantId, workspaceKey: workspaceId, workspaceId,
    auditEvent: { adminAuditEventId: randomUUID(), eventType: "workspace_deleted" as const,
      actorAdminUserId: null, subjectAdminUserId: null, occurredAt: stamp,
      summary: "Remove isolated credential test workspace", details: { workspaceId } }
  };
  const session: ParticipantSession = {
    participantSessionId: randomUUID(), tenantId, workspaceId, contentReleaseId: randomUUID(),
    loginKey: "credential-login", groupKey: "credential-group", executionMode: "run-hot-return",
    status: "launched", participantCode: null, validUntil: null, createdAt: stamp
  };
  assert.ok(typeof session.contentReleaseId === 'string');
  const run: TestRun = {
    testRunId: randomUUID(), participantSessionId: session.participantSessionId, tenantId, workspaceId,
    contentReleaseId: session.contentReleaseId, bookletKey: "credential-booklet", status: "running",
    currentUnitKey: "credential-unit", unitResponses: { "credential-unit": '{"value":"retained answer"}' },
    createdAt: stamp, updatedAt: stamp, completedAt: null
  };
  const invalid = (error: unknown) => typeof error === "object" && error !== null && "errorCode" in error && error.errorCode === "participant_session_invalid";
  const access = () => createFirstSliceServices({ repository }).participantAccess;
  try {
    await repository.saveTenant({ tenantId, tenantKey: tenantId, displayName: tenantId, status: "active", createdAt: stamp });
    await repository.saveWorkspace({ tenantKey: tenantId, workspaceKey: workspaceId,
      workspace: { workspaceId, tenantId, workspaceKey: workspaceId, displayName: workspaceId, status: "active", createdAt: stamp } });
    await repository.saveParticipantSession(session);
    await repository.saveTestRun(run);
    const storedRunBeforeAccess = structuredClone(await repository.getTestRunById(run.testRunId));
    assert.deepEqual(storedRunBeforeAccess?.unitResponses, run.unitResponses);
    assert.equal(await repository.revokeParticipantAccessCredential({ participantSessionId: session.participantSessionId, expectedTokenHash: "missing", updatedAt: stamp }), false);
    assert.equal(await repository.getParticipantAccessCredential(session.participantSessionId), null);
    assert.deepEqual(await access().authorize({ testRunId: run.testRunId, sessionToken: session.participantSessionId }), session);
    await assert.rejects(access().authorize({ testRunId: run.testRunId, sessionToken: "wrong" }), invalid);
    await assert.rejects(access().authorize({ participantSessionId: randomUUID(), testRunId: run.testRunId, sessionToken: session.participantSessionId }), invalid);
    assert.equal(await access().revoke({ participantSessionId: session.participantSessionId, sessionToken: session.participantSessionId }), true);
    assert.equal((await repository.getParticipantAccessCredential(session.participantSessionId))?.tokenHash, null);
    await assert.rejects(access().authorize({ participantSessionId: session.participantSessionId, sessionToken: session.participantSessionId }), invalid);
    const token = await access().issueCredential({ participantSessionId: session.participantSessionId });
    assert.match(token, /^[A-Za-z0-9_-]{43}$/);
    const credential = await repository.getParticipantAccessCredential(session.participantSessionId);
    assert.equal(credential?.tokenHash, createHash("sha256").update(token).digest("hex"));
    assert.doesNotMatch(JSON.stringify(credential), new RegExp(token));
    assert.deepEqual(await access().authorize({ testRunId: run.testRunId, sessionToken: token }), session);
    const resourceToken = await access().issueResourceCredential({ testRunId: run.testRunId, sessionToken: token });
    const resourceAccess = { participantSessionId: session.participantSessionId, resourceToken };
    assert.deepEqual(await access().authorizeResource(resourceAccess), session);
    await assert.rejects(access().authorize({ testRunId: run.testRunId, sessionToken: resourceToken }), invalid);
    const renewedToken = await access().issueCredential({ participantSessionId: session.participantSessionId });
    assert.notEqual(renewedToken, token);
    await assert.rejects(access().authorize({ testRunId: run.testRunId, sessionToken: token }), invalid);
    await assert.rejects(access().authorizeResource(resourceAccess), invalid);
    assert.equal(await repository.revokeParticipantAccessCredential({ participantSessionId: session.participantSessionId, expectedTokenHash: credential!.tokenHash, updatedAt: stamp }), false);
    assert.equal(await repository.revokeParticipantAccessCredential({ participantSessionId: session.participantSessionId, expectedTokenHash: null, updatedAt: stamp }), false);
    assert.deepEqual(await access().authorize({ testRunId: run.testRunId, sessionToken: renewedToken }), session);
    assert.equal(await access().revoke({ participantSessionId: session.participantSessionId, sessionToken: renewedToken }), true);
    await shutdown();
    repository = await openRepository();
    await assert.rejects(access().authorize({ testRunId: run.testRunId, sessionToken: renewedToken }), invalid);
    await assert.rejects(access().authorize({ testRunId: run.testRunId, sessionToken: session.participantSessionId }), invalid);
    const returnedToken = await access().issueCredential({ participantSessionId: session.participantSessionId });
    assert.notEqual(returnedToken, renewedToken);
    assert.deepEqual(await access().authorize({ testRunId: run.testRunId, sessionToken: returnedToken }), session);
    const returnedResourceToken = await access().issueResourceCredential({ testRunId: run.testRunId, sessionToken: returnedToken });
    const returnedResourceAccess = { participantSessionId: session.participantSessionId, resourceToken: returnedResourceToken };
    await shutdown();
    repository = await openRepository();
    assert.deepEqual(await access().authorizeResource(returnedResourceAccess), session);
    const otherSession = { ...session, participantSessionId: randomUUID(), loginKey: "other-credential-login" };
    const otherRun = { ...run, testRunId: randomUUID(), participantSessionId: otherSession.participantSessionId };
    await repository.saveParticipantSession(otherSession);
    await repository.saveTestRun(otherRun);
    await assert.rejects(access().authorize({ testRunId: otherRun.testRunId, sessionToken: returnedToken }), invalid);
    const otherToken = await access().issueCredential({ participantSessionId: otherSession.participantSessionId });
    await assert.rejects(access().authorize({ testRunId: run.testRunId, sessionToken: otherToken }), invalid);
    await assert.rejects(access().authorizeResource({ ...returnedResourceAccess, participantSessionId: otherSession.participantSessionId }), invalid);
    assert.deepEqual(await access().authorize({ testRunId: otherRun.testRunId, sessionToken: otherToken }), otherSession);
    await assert.rejects(access().revoke({ participantSessionId: session.participantSessionId, sessionToken: renewedToken }), invalid);
    assert.deepEqual(await repository.getParticipantSessionById(session.participantSessionId), session);
    assert.deepEqual(await repository.getTestRunById(run.testRunId), storedRunBeforeAccess);
    const expiredSession = { ...session, validUntil: "2000-01-01T00:00:00.000Z" };
    await repository.saveParticipantSession(expiredSession);
    await assert.rejects(access().authorize({ testRunId: run.testRunId, sessionToken: returnedToken }), { errorCode: "participant_access_expired" });
    await assert.rejects(access().issueCredential({ participantSessionId: session.participantSessionId }), { errorCode: "participant_access_expired" });
    await assert.rejects(access().authorizeResource(returnedResourceAccess), { errorCode: "participant_access_expired" });
    await repository.saveParticipantSession(session);
    await repository.deleteWorkspaceAggregate(deletion);
    assert.equal(await repository.getParticipantAccessCredential(session.participantSessionId), null);
    assert.equal(await repository.getParticipantAccessCredential(otherSession.participantSessionId), null);
  } finally {
    await repository.deleteWorkspaceAggregate(deletion);
    await shutdown();
  }
}

export async function checkOwnerRoutes(
  { requestJsonAt }: Pick<IntegrationHttp, "requestJsonAt">
): Promise<void> {
  const isolated = await createIsolatedServer({
    FIRST_SLICE_STORE: "memory", FIRST_SLICE_BOOTSTRAP_DEMO: "false",
    FIRST_SLICE_OPERATOR_AUTH_REQUIRED: "false"
  });
  const stamp = randomUUID();
  const tenantKey = `http-access-${stamp}`;
  const workspaceKey = `http-access-${stamp}`;
  const workspacePath = `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}`;
  const setup = async (path: string, body: unknown) => {
    const result = await requestJsonAt<Record<string, any>>(isolated.baseUrl, path, { method: "POST", body });
    assert.ok(result.status >= 200 && result.status < 300, `${path}: ${result.status}`);
    return result.body;
  };
  const raw = (path: string, method = "GET", sessionToken?: string, body?: unknown) =>
    fetch(isolated.baseUrl + path, {
      method, headers: { "content-type": "application/json", ...(sessionToken ? { authorization: `Bearer ${sessionToken}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body)
    });
  const streamAbort = new AbortController();
  try {
    await setup("/api/v1/platform/tenants", { tenantKey, displayName: tenantKey });
    await setup(`/api/v1/tenants/${tenantKey}/workspaces`, { workspaceKey, displayName: workspaceKey });
    const source = await setup(`${workspacePath}/source-packages`, {
      fileName: "participant-http-access.zip", mediaType: "application/zip",
      sourceDocument: createZipBase64([
        { fileName: "imsmanifest.xml", content: '<manifest xmlns="http://www.imsglobal.org/xsd/imscp_v1p1"><resources><resource identifier="BOOKLET.ACCESS" href="Booklet.xml"/><resource identifier="UNIT.ACCESS" href="Unit.xml"/><resource identifier="Resource.txt" href="Resource.txt"/></resources></manifest>' },
        { fileName: "Booklet.xml", content: '<Booklet><Metadata><Id>BOOKLET.ACCESS</Id><Label>Access booklet</Label></Metadata><Units><Unit id="UNIT.ACCESS"/></Units></Booklet>' },
        { fileName: "Unit.xml", content: '<Unit><Metadata><Id>UNIT.ACCESS</Id><Label>Access unit</Label></Metadata><Definition><![CDATA[<p>Access prompt</p>]]></Definition></Unit>' },
        { fileName: "access.itcr.zip", content: Buffer.from(createZipBase64([
          { fileName: "Resource.txt", content: "resource bytes stay exact" }
        ]), "base64") }
      ])
    });
    const imported = await setup(`${workspacePath}/import-jobs`, { sourcePackageId: source.sourcePackage.sourcePackageId });
    assert.equal(imported.importJob.status, "completed", JSON.stringify(imported.importJob.diagnostics));
    await setup(`${workspacePath}/content-releases/${imported.stagedContentRelease.contentReleaseId}/activate`, {});
    await setup(`${workspacePath}/participant-roster`, {
      rosterText: ["owner-a", "owner-b"].map(loginKey => ({ loginKey, groupKey: "http-access", bookletKey: "BOOKLET.ACCESS", executionMode: "run-hot-return" }))
    });
    const actor = async (loginKey: string) => {
      const result = await requestJsonAt<{ sessionToken: string; participantSession: ParticipantSession }>(
        isolated.baseUrl, "/api/v1/participant/auth/sign-in", { method: "POST", body: { tenantKey, workspaceKey, loginKey } });
      assert.equal(result.status, 200);
      assert.equal(result.headers.get("cache-control"), "private, no-store");
      assert.match(result.body.sessionToken, /^[A-Za-z0-9_-]{43}$/);
      return result.body;
    };
    const owner = await actor("owner-a");
    const other = await actor("owner-b");
    const sessionId = owner.participantSession.participantSessionId;
    const sessionPath = `/api/v1/participant/sessions/${sessionId}`;
    const resumed = await raw(`${sessionPath}/resume`, "POST", owner.sessionToken, {});
    assert.equal(resumed.status, 200);
    const run = (await resumed.json()).testRun as TestRun;
    const runPath = `/api/v1/participant/test-runs/${run.testRunId}`;
    const state = await (await raw(`${sessionPath}/current-state`, "GET", owner.sessionToken)).json();
    const resourceBasePath = state.currentRunState.resourceBasePath as string;
    assert.match(resourceBasePath, /\/resources\/\.access\/r1\.[A-Za-z0-9_-]{43}$/);
    const resourceToken = resourceBasePath.split("/").at(-1)!;
    const resource = await raw(`${resourceBasePath}/access/Resource.txt`);
    assert.equal(resource.status, 200);
    assert.equal(resource.headers.get("cache-control"), "private, no-store");
    assert.equal(await resource.text(), "resource bytes stay exact");
    const encodedResource = await raw(`${resourceBasePath.replace("/.access/", "/%2eaccess/")}/access/Resource.txt`);
    assert.equal(encodedResource.status, 200);
    assert.equal(await encodedResource.text(), "resource bytes stay exact");
    const savedAnswer = '{"answer":"restore this exact value"}';
    const saved = await raw(`${runPath}/save-progress`, "POST", owner.sessionToken, {
      status: "running", responseUnitKey: "UNIT.ACCESS", unitResponse: savedAnswer, deliveryId: "http-access-save-1"
    });
    assert.equal(saved.status, 200);
    const beforeLogout = (await saved.json()).testRun as TestRun;
    const bootstrap = await setup("/api/v1/admin/auth/bootstrap", { username: `http-admin-${stamp}`, displayName: "HTTP access admin", password: "http-access-admin-password" });
    assert.ok(bootstrap.adminUser);
    const admin = await setup("/api/v1/admin/auth/sign-in", { username: `http-admin-${stamp}`, password: "http-access-admin-password" });
    const ownerRoutes: Array<[string, string, unknown?]> = [
      ["GET", `${sessionPath}/runtime-state`], ["GET", `${sessionPath}/current-state`],
      ["GET", `${sessionPath}/events`], ["GET", `${sessionPath}/exports/reviews.csv`],
      ["GET", `${sessionPath}/exports/reviews`],
      ["GET", `${sessionPath}/resources/access/Resource.txt`], ["POST", `${sessionPath}/resume`, {}],
      ["HEAD", `${sessionPath}/resources/access/Resource.txt`],
      ["DELETE", `${sessionPath}/access`],
      ["POST", "/api/v1/participant/starter:launch", { participantSessionId: sessionId }],
      ["POST", `${runPath}/save-progress`, { status: "running", unitResponse: "unauthorized" }],
      ["POST", `${runPath}/test-logs`, { logs: [] }], ["POST", `${runPath}/adaptive-states/state`, {}],
      ["GET", `${runPath}/reviews`], ["POST", `${runPath}/reviews`, {}],
      ["PATCH", `${runPath}/reviews/missing`, {}], ["DELETE", `${runPath}/reviews/missing`],
      ["POST", `${runPath}/testlets/missing/unlock`, {}], ["POST", `${runPath}/resume`, {}],
      ["POST", `${runPath}/return-to-starter`, {}], ["POST", `${runPath}/complete`, {}]
    ];
    for (const deniedToken of [undefined, other.sessionToken, admin.sessionToken, sessionId, resourceToken]) {
      for (const [method, path, body] of ownerRoutes) {
        const denied = await raw(path, method, deniedToken, body);
        assert.equal(denied.status, 401, `${method} ${path} must require the owner's participant credential`);
        if (method === "HEAD") assert.equal(await denied.text(), "");
        else assert.equal((await denied.json()).error, "participant_session_invalid");
      }
    }
    // An owner's token does not bypass the existing execution-mode boundary.
    const reviewDenied = await raw(`${runPath}/reviews`, "GET", owner.sessionToken);
    assert.equal(reviewDenied.status, 403);
    assert.equal((await reviewDenied.json()).error, "participant_review_not_allowed");
    const stream = await fetch(isolated.baseUrl + `${sessionPath}/events`, {
      headers: { authorization: `Bearer ${owner.sessionToken}` }, signal: streamAbort.signal
    });
    assert.equal(stream.status, 200);
    const reader = stream.body!.getReader();
    assert.match(new TextDecoder().decode((await reader.read()).value), /event: snapshot/);
    const logout = await raw(`${sessionPath}/access`, "DELETE", owner.sessionToken);
    assert.equal(logout.status, 205);
    assert.equal(await logout.text(), "");
    const streamClosed = await Promise.race([reader.read(), delay(3_000).then(() => ({ done: false }))]);
    assert.equal(streamClosed.done, true, "Revocation must also terminate an already open participant stream.");
    await reader.cancel();
    assert.equal((await raw(`${resourceBasePath}/access/Resource.txt`)).status, 401);
    for (const [method, path, body] of ownerRoutes) {
      assert.equal((await raw(path, method, owner.sessionToken, body)).status, 401);
    }
    const renewed = await actor("owner-a");
    assert.equal(renewed.participantSession.participantSessionId, sessionId);
    assert.notEqual(renewed.sessionToken, owner.sessionToken);
    const restored = await (await raw(`${sessionPath}/current-state`, "GET", renewed.sessionToken)).json();
    assert.equal(restored.currentRunState.testRun.testRunId, run.testRunId);
    assert.deepEqual(restored.currentRunState.testRun.unitResponses, beforeLogout.unitResponses);
    assert.equal(restored.currentRunState.testRun.unitResponses["UNIT.ACCESS"], savedAnswer);
    assert.equal((await raw(`${sessionPath}/access`, "DELETE", owner.sessionToken)).status, 401);
    assert.equal((await raw(`${sessionPath}/current-state`, "GET", renewed.sessionToken)).status, 200);
    assert.equal((await raw(`${resourceBasePath}/access/Resource.txt`)).status, 401);
    const renewedResource = await raw(`${restored.currentRunState.resourceBasePath}/access/Resource.txt`);
    assert.equal(renewedResource.status, 200);
    assert.equal(await renewedResource.text(), "resource bytes stay exact");
  } finally {
    streamAbort.abort();
    await closeServer(isolated.server);
  }
}

export async function checkTenantRequired(
  { requestJson }: Pick<IntegrationHttp, "requestJson">
): Promise<void> {
  const workspaceKey = "integration-shared-workspace-key";
  const firstTenantKey = "integration-tenant-shared-workspace-a";
  const secondTenantKey = "integration-tenant-shared-workspace-b";

  await requestJson("/api/v1/platform/tenants", {
    method: "POST",
    body: { tenantKey: firstTenantKey, displayName: firstTenantKey }
  });
  await requestJson("/api/v1/platform/tenants", {
    method: "POST",
    body: { tenantKey: secondTenantKey, displayName: secondTenantKey }
  });
  await requestJson(`/api/v1/tenants/${firstTenantKey}/workspaces`, {
    method: "POST",
    body: { workspaceKey, displayName: "Shared A" }
  });
  await requestJson(`/api/v1/tenants/${secondTenantKey}/workspaces`, {
    method: "POST",
    body: { workspaceKey, displayName: "Shared B" }
  });

  for (const tenantKey of [firstTenantKey, secondTenantKey]) {
    const roster = await requestJson(
      `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/participant-roster`,
      {
        method: "POST",
        body: {
          rosterText: [
            {
              loginKey: "ambiguous-short-link-student",
              groupKey: "group:ambiguous-short-link"
            },
            ...(tenantKey === firstTenantKey
              ? [
                  {
                    loginKey: "unique-short-link-student",
                    groupKey: "group:unique-short-link"
                  }
                ]
              : [])
          ]
        }
      }
    );
    assert.equal(roster.status, 201);
  }

  const ambiguousShortLinkSignIn = await requestJson<{
    error: string;
    details: { matchingWorkspaceCount: number };
  }>("/api/v1/participant/auth/sign-in", {
    method: "POST",
    body: { loginKey: "ambiguous-short-link-student" }
  });
  assert.equal(ambiguousShortLinkSignIn.status, 409);
  assert.equal(
    ambiguousShortLinkSignIn.body.error,
    "participant_login_ambiguous"
  );
  assert.equal(
    ambiguousShortLinkSignIn.body.details.matchingWorkspaceCount,
    2
  );

  const uniqueShortLinkSignIn = await requestJson<{ error: string }>(
    "/api/v1/participant/auth/sign-in",
    {
      method: "POST",
      body: { loginKey: "unique-short-link-student" }
    }
  );
  assert.equal(uniqueShortLinkSignIn.status, 409);
  assert.equal(
    uniqueShortLinkSignIn.body.error,
    "workspace_has_no_active_content_release"
  );

  const ambiguousSignIn = await requestJson<{
    error: string;
    details: {
      workspaceKey: string;
      matchingWorkspaceCount: number;
    };
  }>("/api/v1/participant/auth/sign-in", {
    method: "POST",
    body: {
      workspaceKey,
      loginKey: "ambiguous-student"
    }
  });

  assert.equal(ambiguousSignIn.status, 409);
  assert.equal(ambiguousSignIn.body.error, "participant_workspace_ambiguous");
  assert.equal(ambiguousSignIn.body.details.workspaceKey, workspaceKey);
  assert.equal(ambiguousSignIn.body.details.matchingWorkspaceCount, 2);

  const tenantScopedSignIn = await requestJson<{ error: string }>(
    "/api/v1/participant/auth/sign-in",
    {
      method: "POST",
      body: {
        tenantKey: secondTenantKey,
        workspaceKey,
        loginKey: "ambiguous-student"
      }
    }
  );

  assert.equal(tenantScopedSignIn.status, 409);
  assert.equal(
    tenantScopedSignIn.body.error,
    "workspace_has_no_active_content_release"
  );
}

export async function checkResumeOpenSession(
  { requestJson }: Pick<IntegrationHttp, "requestJson">
): Promise<void> {
  const tenantKey = "integration-tenant-session-reentry";
  const workspaceKey = "integration-workspace-session-reentry";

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
      fileName: "reentry.xml",
      mediaType: "application/xml",
      sourceDocument:
        "<assessment><booklet key=\"booklet:reentry\" label=\"Reentry\"><unit key=\"unit-reentry\" label=\"Reentry Unit\" /></booklet></assessment>"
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

  await requestJson(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/content-releases/${importResult.body.stagedContentRelease.contentReleaseId}/activate`,
    {
      method: "POST",
      body: { activatedByActorId: "integration-test" }
    }
  );

  const blankSignIn = await requestJson<{ error: string }>(
    "/api/v1/participant/auth/sign-in",
    {
      method: "POST",
      body: {
        workspaceKey,
        loginKey: "   "
      }
    }
  );

  assert.equal(blankSignIn.status, 400);
  assert.equal(blankSignIn.body.error, "participant_login_key_required");

  const shortLinkUnknownSignIn = await requestJson<{ error: string }>(
    "/api/v1/participant/auth/sign-in",
    {
      method: "POST",
      body: {
        workspaceKey: "   ",
        loginKey: "reentry-student"
      }
    }
  );

  assert.equal(shortLinkUnknownSignIn.status, 401);
  assert.equal(
    shortLinkUnknownSignIn.body.error,
    "participant_login_invalid"
  );

  const invalidTenantSignIn = await requestJson<{ error: string }>(
    "/api/v1/participant/auth/sign-in",
    {
      method: "POST",
      body: {
        tenantKey: 123,
        workspaceKey,
        loginKey: "reentry-student"
      }
    }
  );

  assert.equal(invalidTenantSignIn.status, 400);
  assert.equal(invalidTenantSignIn.body.error, "participant_tenant_key_invalid");

  const firstSignIn = await requestJson<{
    participantSession: {
      participantSessionId: string;
      tenantId: string;
      workspaceId: string;
      loginKey: string;
      groupKey: string;
      status: string;
    };
  }>("/api/v1/participant/auth/sign-in", {
    method: "POST",
    body: {
      tenantKey: ` ${tenantKey} `,
      workspaceKey: ` ${workspaceKey} `,
      loginKey: " reentry-student ",
      groupKey: " group:custom-reentry "
    }
  });
  const secondSignIn = await requestJson<{
    participantSession: { participantSessionId: string; status: string };
  }>("/api/v1/participant/auth/sign-in", {
    method: "POST",
    body: {
      tenantKey,
      workspaceKey,
      loginKey: "reentry-student",
      groupKey: "group:custom-reentry"
    }
  });

  assert.equal(secondSignIn.status, 200);
  assert.ok(firstSignIn.body.participantSession.tenantId);
  assert.ok(firstSignIn.body.participantSession.workspaceId);
  assert.equal(firstSignIn.body.participantSession.loginKey, "reentry-student");
  assert.equal(firstSignIn.body.participantSession.groupKey, "group:custom-reentry");
  assert.equal(
    secondSignIn.body.participantSession.participantSessionId,
    firstSignIn.body.participantSession.participantSessionId
  );
  assert.equal(secondSignIn.body.participantSession.status, "signed_in");

  await requestJson(
    `/api/v1/participant/sessions/${firstSignIn.body.participantSession.participantSessionId}/resume`,
    { method: "POST" }
  );

  const thirdSignIn = await requestJson<{
    participantSession: { participantSessionId: string; status: string };
  }>("/api/v1/participant/auth/sign-in", {
    method: "POST",
    body: {
      tenantKey,
      workspaceKey,
      loginKey: "reentry-student",
      groupKey: "group:custom-reentry"
    }
  });

  assert.equal(
    thirdSignIn.body.participantSession.participantSessionId,
    firstSignIn.body.participantSession.participantSessionId
  );
  assert.equal(thirdSignIn.body.participantSession.status, "launched");

  const participantSessions = await requestJson<{
    items: Array<{ participantSession: { loginKey: string; groupKey: string } }>;
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/participant-sessions`
  );

  assert.equal(participantSessions.status, 200);
  const reentrySession = participantSessions.body.items.find(
    item => item.participantSession.loginKey === "reentry-student"
  )?.participantSession;
  assert.equal(reentrySession?.groupKey, "group:custom-reentry");
  assert.equal(
    participantSessions.body.items.filter(
      item => item.participantSession.loginKey === "reentry-student"
    ).length,
    1
  );
}

export async function checkClosedSession(
  { requestJson }: Pick<IntegrationHttp, "requestJson">
): Promise<void> {
  const tenantKey = "integration-tenant-closed-launch";
  const workspaceKey = "integration-workspace-closed-launch";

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
      fileName: "closed-launch.xml",
      mediaType: "application/xml",
      sourceDocument:
        "<assessment><booklet key=\"booklet:closed\" label=\"Closed\"><unit key=\"unit-closed\" label=\"Closed Unit\" /></booklet></assessment>"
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

  await requestJson(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/content-releases/${importResult.body.stagedContentRelease.contentReleaseId}/activate`,
    {
      method: "POST",
      body: { activatedByActorId: "integration-test" }
    }
  );

  const signIn = await requestJson<{
    participantSession: { participantSessionId: string };
  }>("/api/v1/participant/auth/sign-in", {
    method: "POST",
    body: {
      workspaceKey,
      loginKey: "closed-launch-student"
    }
  });
  const resumed = await requestJson<{
    testRun: { testRunId: string; status: string };
  }>(
    `/api/v1/participant/sessions/${signIn.body.participantSession.participantSessionId}/resume`,
    { method: "POST" }
  );

  assert.equal(resumed.status, 200);
  assert.equal(resumed.body.testRun.status, "running");

  const completed = await requestJson<{
    testRun: { testRunId: string; status: string };
  }>(`/api/v1/participant/test-runs/${resumed.body.testRun.testRunId}/complete`, {
    method: "POST"
  });

  assert.equal(completed.status, 200);
  assert.equal(completed.body.testRun.status, "completed");

  const directLaunch = await requestJson<{ error: string }>(
    "/api/v1/participant/starter:launch",
    {
      method: "POST",
      body: {
        participantSessionId:
          signIn.body.participantSession.participantSessionId
      }
    }
  );

  assert.equal(directLaunch.status, 409);
  assert.equal(directLaunch.body.error, "participant_session_closed");
}
