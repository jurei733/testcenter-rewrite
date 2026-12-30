import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { GetRuntimeConfigResponse } from "@testcenter-rewrite-app/contracts";
import { createZipBase64 } from "../fixtures/zip.js";
import type { IntegrationHttp } from "../http.js";
import { createIsolatedServer, closeServer } from "../servers.js";

export async function checkAccessWindows(
  { requestJsonAt, issueMonitorCommandAndExecuteAt }: Pick<IntegrationHttp, "requestJsonAt" | "issueMonitorCommandAndExecuteAt">
): Promise<void> {
  const isolated = await createIsolatedServer({
    FIRST_SLICE_STORE: process.env.FIRST_SLICE_STORE ?? "memory",
    FIRST_SLICE_BOOTSTRAP_DEMO: "true",
    FIRST_SLICE_OPERATOR_AUTH_REQUIRED: "false"
  });

  try {
    const nowMs = Date.now();
    const future = new Date(nowMs + 60 * 60_000).toISOString();
    const past = new Date(nowMs - 60_000).toISOString();

    const rosterImport = await requestJsonAt<{
      items: Array<{
        loginKey: string;
        validFrom: string | null;
        validForMinutes: number | null;
      }>;
    }>(
      isolated.baseUrl,
      "/api/v1/tenants/demo-tenant/workspaces/demo-workspace/participant-roster",
      {
        method: "POST",
        body: {
          rosterText: {
            participants: [
              {
                login: "scheduled-access",
                group: "group:access",
                booklet: "booklet:demo",
                validFrom: future
              },
              {
                login: "expired-access",
                group: "group:access",
                booklet: "booklet:demo",
                validTo: past
              },
              {
                login: "relative-access",
                group: "group:access",
                booklet: "booklet:demo",
                validForMinutes: 10
              }
            ]
          }
        }
      }
    );
    assert.equal(rosterImport.status, 201);
    assert.equal(
      rosterImport.body.items.find(item => item.loginKey === "scheduled-access")
        ?.validFrom,
      future
    );
    assert.equal(
      rosterImport.body.items.find(item => item.loginKey === "relative-access")
        ?.validForMinutes,
      10
    );

    const scheduledSignIn = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      "/api/v1/participant/auth/sign-in",
      {
        method: "POST",
        body: {
          tenantKey: "demo-tenant",
          workspaceKey: "demo-workspace",
          loginKey: "scheduled-access"
        }
      }
    );
    assert.equal(scheduledSignIn.status, 401);
    assert.equal(scheduledSignIn.body.error, "participant_access_not_started");

    const expiredSignIn = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      "/api/v1/participant/auth/sign-in",
      {
        method: "POST",
        body: {
          tenantKey: "demo-tenant",
          workspaceKey: "demo-workspace",
          loginKey: "expired-access"
        }
      }
    );
    assert.equal(expiredSignIn.status, 410);
    assert.equal(expiredSignIn.body.error, "participant_access_expired");

    const relativeSignIn = await requestJsonAt<{
      participantSession: {
        participantSessionId: string;
        createdAt: string;
        validUntil: string | null;
      };
    }>(isolated.baseUrl, "/api/v1/participant/auth/sign-in", {
      method: "POST",
      body: {
        tenantKey: "demo-tenant",
        workspaceKey: "demo-workspace",
        loginKey: "relative-access"
      }
    });
    assert.equal(relativeSignIn.status, 200);
    assert.equal(
      Date.parse(relativeSignIn.body.participantSession.validUntil ?? "") -
        Date.parse(relativeSignIn.body.participantSession.createdAt),
      10 * 60_000
    );

    const launched = await requestJsonAt<{
      testRun: { testRunId: string };
    }>(
      isolated.baseUrl,
      `/api/v1/participant/sessions/${relativeSignIn.body.participantSession.participantSessionId}/resume`,
      { method: "POST" }
    );
    assert.equal(launched.status, 200);
    const completed = await issueMonitorCommandAndExecuteAt<{
      command: { testRun: { status: string } };
    }>(
      isolated.baseUrl,
      `/api/v1/tenants/demo-tenant/workspaces/demo-workspace/monitor/open-runs/${launched.body.testRun.testRunId}/commands`,
      {
        method: "POST",
        body: { commandType: "complete" }
      }
    );
    assert.equal(completed.status, 200);
    assert.equal(completed.body.command.testRun.status, "paused");

    const secondRelativeSignIn = await requestJsonAt<{
      participantSession: {
        participantSessionId: string;
        validUntil: string | null;
      };
    }>(isolated.baseUrl, "/api/v1/participant/auth/sign-in", {
      method: "POST",
      body: {
        tenantKey: "demo-tenant",
        workspaceKey: "demo-workspace",
        loginKey: "relative-access"
      }
    });
    assert.equal(secondRelativeSignIn.status, 200);
    assert.equal(
      secondRelativeSignIn.body.participantSession.participantSessionId,
      relativeSignIn.body.participantSession.participantSessionId
    );
    assert.equal(
      secondRelativeSignIn.body.participantSession.validUntil,
      relativeSignIn.body.participantSession.validUntil
    );

    const shortenedRoster = await requestJsonAt<{ updatedCount: number }>(
      isolated.baseUrl,
      "/api/v1/tenants/demo-tenant/workspaces/demo-workspace/participant-roster",
      {
        method: "POST",
        body: {
          rosterText: {
            participants: [
              {
                login: "relative-access",
                group: "group:access",
                booklet: "booklet:demo",
                validTo: past,
                validForMinutes: 10
              }
            ]
          }
        }
      }
    );
    assert.equal(shortenedRoster.status, 201);
    assert.equal(shortenedRoster.body.updatedCount, 1);

    const blockedResume = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      `/api/v1/participant/sessions/${secondRelativeSignIn.body.participantSession.participantSessionId}/resume`,
      { method: "POST" }
    );
    assert.equal(blockedResume.status, 410);
    assert.equal(blockedResume.body.error, "participant_access_expired");
  } finally {
    await closeServer(isolated.server);
  }
}

export async function checkLoginPasswordPolicy(
  { requestJsonAt }: Pick<IntegrationHttp, "requestJsonAt">
): Promise<void> {
  const store = process.env.FIRST_SLICE_STORE === "sqlite" ? "sqlite" : "file";
  const directory = mkdtempSync(join(tmpdir(), "testcenter-login-password-policy-"));
  const environment = {
    FIRST_SLICE_STORE: store,
    FIRST_SLICE_FILE: join(directory, "store.json"),
    FIRST_SLICE_SQLITE_FILE: join(directory, "store.sqlite"),
    FIRST_SLICE_OPERATOR_AUTH_REQUIRED: "false",
    FIRST_SLICE_BOOTSTRAP_DEMO: "true",
    REQUIRE_LOGIN_PASSWORD: "false"
  };
  let isolated = await createIsolatedServer(environment);
  const scope = "/api/v1/tenants/demo-tenant/workspaces/demo-workspace";
  const credentials = {
    tenantKey: "demo-tenant", workspaceKey: "demo-workspace", loginKey: "student-demo"
  };
  try {
    const defaultLogin = await requestJsonAt<unknown>(isolated.baseUrl,
      "/api/v1/participant/auth/sign-in", { method: "POST", body: credentials });
    assert.equal(defaultLogin.status, 200, "Default remains passwordless-compatible.");
    await closeServer(isolated.server);
    isolated = await createIsolatedServer({ ...environment,
      FIRST_SLICE_BOOTSTRAP_DEMO: "false", REQUIRE_LOGIN_PASSWORD: "true" });
    const config = await requestJsonAt<GetRuntimeConfigResponse>(
      isolated.baseUrl, "/diagnostics/config");
    assert.equal(config.body.runtimeConfig.participantLoginProtection.requirePassword, true);

    for (const path of ["/api/v1/participant/auth/sign-in", "/api/v1/participant/starter:launch"]) {
      for (const password of [undefined, "invented-password"]) {
        const rejected = await requestJsonAt<{ error: string }>(isolated.baseUrl, path,
          { method: "POST", body: { ...credentials, password } });
        assert.equal(rejected.status, 401);
        assert.equal(rejected.body.error, "participant_password_invalid");
      }
    }

    const importRoster = (rosterText: string) => requestJsonAt<{
      error?: string; details?: { loginKeys: string[] };
      importedCount: number;
      operationalLoginCandidates: Array<{ loginKey: string; passwordRequired: boolean }>;
    }>(isolated.baseUrl, `${scope}/participant-roster`, { method: "POST", body: { rosterText } });
    const protectedRoster = await importRoster(
      "loginKey,groupKey,bookletKey,pw\npolicy-protected,policy-group,booklet:demo,correct-secret");
    assert.equal(protectedRoster.status, 201);
    const systemCheckException = await importRoster(
      '<Testtakers><Group id="checks"><Login mode="sys-check-login" name="passwordless-check" /></Group></Testtakers>');
    assert.equal(systemCheckException.status, 201);
    assert.deepEqual(systemCheckException.body.operationalLoginCandidates.map(candidate => ({
      loginKey: candidate.loginKey, passwordRequired: candidate.passwordRequired
    })), [{ loginKey: "passwordless-check", passwordRequired: false }]);
    const beforeInvalid = await requestJsonAt<unknown>(isolated.baseUrl, `${scope}/participant-roster`);
    const modes = ["run-demo", "run-review", "run-hot-return", "run-hot-restart",
      "run-trial", "run-simulation", "monitor-study", "monitor-group"];
    const invalidXml = `<Testtakers><Group id="policy-group">${modes.map((mode, index) =>
      `<Login mode="${mode}" name="passwordless-${index}"><Booklet>booklet:demo</Booklet></Login>`
    ).join("")}</Group></Testtakers>`;
    for (const rosterText of [
      invalidXml,
      "loginKey,groupKey,bookletKey,pw\npolicy-protected,policy-group,booklet:demo,replacement-secret\ninvalid-csv,policy-group,booklet:demo,",
      JSON.stringify([{ loginKey: "invalid-json", groupKey: "policy-group", bookletKey: "booklet:demo" }])
    ]) {
      const rejected = await importRoster(rosterText);
      assert.equal(rejected.status, 400);
      assert.equal(rejected.body.error, "participant_roster_password_required");
      assert.ok(rejected.body.details?.loginKeys.length);
      const afterInvalid = await requestJsonAt<unknown>(isolated.baseUrl, `${scope}/participant-roster`);
      assert.deepEqual(afterInvalid.body, beforeInvalid.body, "No partial roster/candidate writes.");
    }

    const source = await requestJsonAt<{ sourcePackage: { sourcePackageId: string } }>(
      isolated.baseUrl, `${scope}/source-packages`, { method: "POST", body: {
        fileName: "password-policy.zip", mediaType: "application/zip",
        sourceDocument: `data:application/zip;base64,${createZipBase64([
          { fileName: "Testtakers.xml", content: invalidXml }
        ])}`,
        contentStructure: { bookletEntries: [{ bookletKey: "policy-booklet", displayLabel: "Policy",
          unitEntries: [{ unitKey: "policy-unit", displayLabel: "Policy Unit" }] }] }
      } });
    assert.equal(source.status, 201);
    const failedPackage = await requestJsonAt<{
      importJob: { status: string; diagnostics: Array<{ code: string; message: string }> };
      stagedContentRelease: unknown;
    }>(isolated.baseUrl, `${scope}/import-jobs`, { method: "POST",
      body: { sourcePackageId: source.body.sourcePackage.sourcePackageId } });
    assert.equal(failedPackage.body.importJob.status, "failed");
    assert.equal(failedPackage.body.stagedContentRelease, null);
    assert.ok(failedPackage.body.importJob.diagnostics.some(diagnostic =>
      diagnostic.code === "source_document_testtakers_import_failed" &&
      diagnostic.message.includes("participant_roster_password_required")),
      JSON.stringify(failedPackage.body.importJob.diagnostics));
    const afterPackage = await requestJsonAt<unknown>(isolated.baseUrl, `${scope}/participant-roster`);
    assert.deepEqual(afterPackage.body, beforeInvalid.body);

    const protectedCredentials = { ...credentials, loginKey: "policy-protected" };
    const invalidPassword = await requestJsonAt<{ error: string }>(isolated.baseUrl,
      "/api/v1/participant/auth/sign-in", { method: "POST", body: protectedCredentials });
    assert.equal(invalidPassword.status, 401);
    const allowed = await requestJsonAt<unknown>(isolated.baseUrl,
      "/api/v1/participant/starter:launch", { method: "POST",
        body: { ...protectedCredentials, password: "correct-secret" } });
    assert.equal(allowed.status, 200, "Rejected import did not replace the stored password.");
    assert.equal(JSON.stringify(afterPackage.body).includes("correct-secret"), false);
    await closeServer(isolated.server);
    isolated = await createIsolatedServer({ ...environment, FIRST_SLICE_BOOTSTRAP_DEMO: "false" });
    const restoredDefault = await requestJsonAt<unknown>(isolated.baseUrl,
      "/api/v1/participant/auth/sign-in", { method: "POST", body: credentials });
    assert.equal(restoredDefault.status, 200, "Switching policy never deletes existing logins/sessions.");
  } finally {
    await closeServer(isolated.server);
    rmSync(directory, { recursive: true, force: true });
  }
}

export async function checkEmptyRoster(
  { requestJsonAt }: Pick<IntegrationHttp, "requestJsonAt">
): Promise<void> {
  const isolated = await createIsolatedServer({ FIRST_SLICE_STORE: "memory",
    FIRST_SLICE_BOOTSTRAP_DEMO: "false", FIRST_SLICE_OPERATOR_AUTH_REQUIRED: "false",
    REQUIRE_LOGIN_PASSWORD: "true" });
  const tenantKey = "policy-tenant";
  const workspaceKey = "policy-workspace";
  const scope = `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}`;
  try {
    assert.equal((await requestJsonAt<unknown>(isolated.baseUrl, "/api/v1/platform/tenants",
      { method: "POST", body: { tenantKey, displayName: tenantKey } })).status, 201);
    assert.equal((await requestJsonAt<unknown>(isolated.baseUrl, `/api/v1/tenants/${tenantKey}/workspaces`,
      { method: "POST", body: { workspaceKey, displayName: workspaceKey } })).status, 201);
    const source = await requestJsonAt<{ sourcePackage: { sourcePackageId: string } }>(
      isolated.baseUrl, `${scope}/source-packages`, { method: "POST", body: {
        fileName: "policy.json", mediaType: "application/json",
        contentStructure: { bookletEntries: [{ bookletKey: "policy-booklet", displayLabel: "Policy",
          unitEntries: [{ unitKey: "policy-unit", displayLabel: "Policy Unit" }] }] }
      } });
    assert.equal(source.status, 201);
    const imported = await requestJsonAt<{ stagedContentRelease: { contentReleaseId: string } }>(
      isolated.baseUrl, `${scope}/import-jobs`, { method: "POST",
        body: { sourcePackageId: source.body.sourcePackage.sourcePackageId } });
    assert.equal(imported.status, 201);
    const activated = await requestJsonAt<unknown>(isolated.baseUrl,
      `${scope}/content-releases/${imported.body.stagedContentRelease.contentReleaseId}/activate`,
      { method: "POST", body: { activatedByActorId: "policy-acceptance" } });
    assert.equal(activated.status, 200);
    const refused = await requestJsonAt<{ error: string }>(isolated.baseUrl,
      "/api/v1/participant/starter:launch", { method: "POST",
        body: { tenantKey, workspaceKey, loginKey: "unregistered", password: "invented-password" } });
    assert.equal(refused.status, 401);
    assert.equal(refused.body.error, "participant_password_invalid");
    const sessions = await requestJsonAt<{ items: unknown[] }>(isolated.baseUrl,
      `${scope}/participant-sessions`);
    assert.deepEqual(sessions.body.items, [], "No session was created by the fallback.");
  } finally {
    await closeServer(isolated.server);
  }
}

export async function checkConfigurationRejection(): Promise<void> {
  for (const environment of [
    { REQUIRE_LOGIN_PASSWORD: "perhaps", FIRST_SLICE_BOOTSTRAP_DEMO: "false" },
    { REQUIRE_LOGIN_PASSWORD: "true", FIRST_SLICE_BOOTSTRAP_DEMO: "true" }
  ]) {
    await assert.rejects(createIsolatedServer({ FIRST_SLICE_STORE: "memory", ...environment }),
      /REQUIRE_LOGIN_PASSWORD/);
  }
}

export async function checkLoginCounterReset(
  { requestJsonAt }: Pick<IntegrationHttp, "requestJsonAt">
): Promise<void> {
  const isolatedStore = process.env.FIRST_SLICE_STORE ?? "memory";
  const temporaryDirectory = mkdtempSync(join(tmpdir(), "participant-login-reset-"));
  const environment = {
    FIRST_SLICE_STORE: isolatedStore,
    FIRST_SLICE_FILE: join(temporaryDirectory, "store.json"),
    FIRST_SLICE_SQLITE_FILE: join(temporaryDirectory, "store.sqlite"),
    FIRST_SLICE_BOOTSTRAP_DEMO: "false",
    FIRST_SLICE_OPERATOR_AUTH_REQUIRED: "false",
    FIRST_SLICE_PARTICIPANT_LOGIN_MAX_FAILURES: "4",
    FIRST_SLICE_PARTICIPANT_LOGIN_FAILURE_WINDOW_MS: "60000"
  };
  let isolated = await createIsolatedServer(environment);
  const tenantKey = `login-reset-${Date.now()}`;
  const workspaceKey = "login-reset-workspace";
  const scope = `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}`;
  try {
    // PostgreSQL uses the suite database. Keep this test's starter-created runs
    // outside the demo workspace used by later all-open-runs command gates.
    assert.equal((await requestJsonAt<unknown>(isolated.baseUrl,
      "/api/v1/platform/tenants", { method: "POST",
        body: { tenantKey, displayName: "Login Reset Acceptance" } })).status, 201);
    assert.equal((await requestJsonAt<unknown>(isolated.baseUrl,
      `/api/v1/tenants/${tenantKey}/workspaces`, { method: "POST",
        body: { workspaceKey, displayName: "Login Reset Acceptance" } })).status, 201);
    const source = await requestJsonAt<{ sourcePackage: { sourcePackageId: string } }>(
      isolated.baseUrl, `${scope}/source-packages`, { method: "POST", body: {
        fileName: "login-reset.json", mediaType: "application/json",
        contentStructure: { bookletEntries: [{ bookletKey: "reset-booklet", displayLabel: "Reset",
          unitEntries: [{ unitKey: "reset-unit", displayLabel: "Reset Unit" }] }] }
      } });
    assert.equal(source.status, 201);
    const importedContent = await requestJsonAt<{ stagedContentRelease: { contentReleaseId: string } }>(
      isolated.baseUrl, `${scope}/import-jobs`, { method: "POST",
        body: { sourcePackageId: source.body.sourcePackage.sourcePackageId } });
    assert.equal(importedContent.status, 201);
    assert.equal((await requestJsonAt<unknown>(isolated.baseUrl,
      `${scope}/content-releases/${importedContent.body.stagedContentRelease.contentReleaseId}/activate`,
      { method: "POST", body: { activatedByActorId: "login-reset-acceptance" } })).status, 200);
    const imported = await requestJsonAt<unknown>(isolated.baseUrl,
      `${scope}/participant-roster`, {
        method: "POST", body: { rosterText: [
          "loginKey,groupKey,bookletKey,displayName,pw,executionMode",
          "reset-reuse,reset-group,reset-booklet,Reuse,correct-secret,run-hot-return",
          "reset-fresh,reset-group,reset-booklet,Fresh,correct-secret,run-hot-restart",
          "reset-other,reset-group,reset-booklet,Other,other-secret,run-hot-return"
        ].join("\n") }
      });
    assert.equal(imported.status, 201);
    const signIn = (loginKey: string, password: string, starter = false) =>
      requestJsonAt<{ error?: string; participantSession?: { participantSessionId: string } }>(
        isolated.baseUrl,
        starter ? "/api/v1/participant/starter:launch" : "/api/v1/participant/auth/sign-in",
        { method: "POST", body: { tenantKey, workspaceKey,
          loginKey, password } });
    for (let attempt = 0; attempt < 4; attempt += 1) {
      assert.equal((await signIn("reset-other", "wrong-secret")).status, 401);
    }
    for (const loginKey of ["reset-reuse", "reset-fresh"]) {
      // Both entry routes contribute to the same durable counter.
      assert.equal((await signIn(loginKey, "wrong-secret")).status, 401);
      assert.equal((await signIn(loginKey, "wrong-secret", true)).status, 401);
      const firstSuccess = await signIn(loginKey, "correct-secret");
      assert.equal(firstSuccess.status, 200);
      if (isolatedStore !== "memory") {
        await closeServer(isolated.server);
        isolated = await createIsolatedServer(environment);
      }
      // Three failures must still fit after success, also after durable restart.
      for (let attempt = 0; attempt < 3; attempt += 1) {
        assert.equal((await signIn(loginKey, "wrong-secret", attempt === 1)).status, 401);
      }
      const secondSuccess = await signIn(loginKey, "correct-secret", true);
      assert.equal(secondSuccess.status, 200);
      if (loginKey === "reset-reuse") {
        assert.equal(secondSuccess.body.participantSession?.participantSessionId,
          firstSuccess.body.participantSession?.participantSessionId);
      } else {
        assert.notEqual(secondSuccess.body.participantSession?.participantSessionId,
          firstSuccess.body.participantSession?.participantSessionId);
      }
      // The reusable-session return path must reset too, not just session creation.
      for (let attempt = 0; attempt < 4; attempt += 1) {
        const refused = await signIn(loginKey, "wrong-secret");
        assert.equal(refused.status, 401);
        assert.equal(refused.body.error, "participant_password_invalid");
      }
      const blocked = await signIn(loginKey, "correct-secret");
      assert.equal(blocked.status, 429, "Success cannot bypass an active lockout.");
      assert.equal(blocked.body.error, "participant_login_rate_limited");
      const otherBlocked = await signIn("reset-other", "other-secret");
      assert.equal(otherBlocked.status, 429, "Reset must not clear another login's counter.");
    }
  } finally {
    await closeServer(isolated.server);
    rmSync(temporaryDirectory, { recursive: true, force: true });
  }
}

export async function checkReusableCodes(
  { requestJsonAt }: Pick<IntegrationHttp, "requestJsonAt">
): Promise<void> {
  const isolated = await createIsolatedServer({
    FIRST_SLICE_STORE: process.env.FIRST_SLICE_STORE ?? "memory",
    FIRST_SLICE_BOOTSTRAP_DEMO: "true",
    FIRST_SLICE_OPERATOR_AUTH_REQUIRED: "false"
  });

  try {
    const rosterXml = [
      "<Testtakers>",
      "  <Group id=\"group:participant-code\">",
      "    <Login mode=\"run-hot-return\" name=\"participant-code-user\" pw=\"participant-secret\">",
      "      <Booklet codes=\"AlPhA\">booklet:demo</Booklet>",
      "      <Booklet codes=\"beta\">booklet:other</Booklet>",
      "      <Booklet>booklet:shared</Booklet>",
      "    </Login>",
      "  </Group>",
      "</Testtakers>"
    ].join("\n");
    const rosterImport = await requestJsonAt<{ updatedCount: number }>(
      isolated.baseUrl,
      "/api/v1/tenants/demo-tenant/workspaces/demo-workspace/participant-roster",
      {
        method: "POST",
        body: {
          rosterText: rosterXml
        }
      }
    );
    assert.equal(rosterImport.status, 201);

    const wrongLoginCase = await requestJsonAt<{ error: string }>(isolated.baseUrl,
      "/api/v1/participant/auth/sign-in", { method: "POST", body: {
        tenantKey: "demo-tenant", workspaceKey: "demo-workspace",
        loginKey: "PARTICIPANT-CODE-USER", password: "participant-secret",
        participantCode: "alpha"
      } });
    assert.equal(wrongLoginCase.status, 401);
    assert.equal(wrongLoginCase.body.error, "participant_login_invalid");
    const wrongPasswordCase = await requestJsonAt<{ error: string }>(isolated.baseUrl,
      "/api/v1/participant/auth/sign-in", { method: "POST", body: {
        tenantKey: "demo-tenant", workspaceKey: "demo-workspace",
        loginKey: "participant-code-user", password: "PARTICIPANT-SECRET",
        participantCode: "alpha"
      } });
    assert.equal(wrongPasswordCase.status, 401);
    assert.equal(wrongPasswordCase.body.error, "participant_password_invalid");

    const missingPassword = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      "/api/v1/participant/auth/sign-in",
      {
        method: "POST",
        body: {
          tenantKey: "demo-tenant",
          workspaceKey: "demo-workspace",
          loginKey: "participant-code-user"
        }
      }
    );
    assert.equal(missingPassword.status, 401);
    assert.equal(missingPassword.body.error, "participant_password_invalid");

    const missingCode = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      "/api/v1/participant/auth/sign-in",
      {
        method: "POST",
        body: {
          tenantKey: "demo-tenant",
          workspaceKey: "demo-workspace",
          loginKey: "participant-code-user",
          password: "participant-secret"
        }
      }
    );
    assert.equal(missingCode.status, 409);
    assert.equal(missingCode.body.error, "participant_code_required");

    const invalidCode = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      "/api/v1/participant/auth/sign-in",
      {
        method: "POST",
        body: {
          tenantKey: "demo-tenant",
          workspaceKey: "demo-workspace",
          loginKey: "participant-code-user",
          password: "participant-secret",
          participantCode: "wrong"
        }
      }
    );
    assert.equal(invalidCode.status, 400);
    assert.equal(invalidCode.body.error, "participant_code_invalid");

    const signInWithCode = async (participantCode: string) =>
      requestJsonAt<{
        participantSession: {
          participantSessionId: string;
          participantCode: string | null;
        };
        participantRosterEntry: {
          bookletAssignments: Array<{
            bookletKey: string;
            accessCodes?: string[];
          }>;
        } | null;
        booklets: Array<{ sourceBookletKey: string }>;
      }>(isolated.baseUrl, "/api/v1/participant/auth/sign-in", {
        method: "POST",
        body: {
          tenantKey: "demo-tenant",
          workspaceKey: "demo-workspace",
          loginKey: "participant-code-user",
          password: "participant-secret",
          participantCode
        }
      });

    const alpha = await signInWithCode("ALPHA");
    assert.equal(alpha.status, 200);
    assert.equal(alpha.body.participantSession.participantCode, "AlPhA");
    assert.deepEqual(
      alpha.body.booklets.map(booklet => booklet.sourceBookletKey),
      ["booklet:demo"]
    );
    assert.deepEqual(
      alpha.body.participantRosterEntry?.bookletAssignments.map(
        assignment => assignment.bookletKey
      ),
      ["booklet:demo", "booklet:shared"]
    );
    assert.equal(
      alpha.body.participantRosterEntry?.bookletAssignments.some(
        assignment => "accessCodes" in assignment
      ),
      false
    );

    const alphaReentry = await signInWithCode("alpha");
    assert.equal(alphaReentry.status, 200);
    assert.equal(
      alphaReentry.body.participantSession.participantSessionId,
      alpha.body.participantSession.participantSessionId
    );
    assert.deepEqual(alphaReentry.body.booklets, alpha.body.booklets);
    assert.deepEqual(
      alphaReentry.body.participantRosterEntry,
      alpha.body.participantRosterEntry
    );

    const mixedReentry = await signInWithCode("  aLpHa  ");
    assert.equal(mixedReentry.status, 200);
    assert.equal(mixedReentry.body.participantSession.participantSessionId,
      alpha.body.participantSession.participantSessionId);

    const beta = await signInWithCode("BeTa");
    assert.equal(beta.status, 200);
    assert.equal(beta.body.participantSession.participantCode, "beta");
    assert.deepEqual(
      beta.body.participantRosterEntry?.bookletAssignments.map(
        assignment => assignment.bookletKey
      ),
      ["booklet:other", "booklet:shared"]
    );
    assert.notEqual(
      beta.body.participantSession.participantSessionId,
      alpha.body.participantSession.participantSessionId
    );
    const reimported = await requestJsonAt<unknown>(isolated.baseUrl,
      "/api/v1/tenants/demo-tenant/workspaces/demo-workspace/participant-roster", {
        method: "POST", body: { rosterText: rosterXml.replace("AlPhA", "ALPHA") }
      });
    assert.equal(reimported.status, 201);
    const legacyReentry = await signInWithCode("aLpHa");
    assert.equal(legacyReentry.status, 200);
    assert.equal(legacyReentry.body.participantSession.participantSessionId,
      alpha.body.participantSession.participantSessionId,
      "An older session with differently cased stored code must remain reusable.");
    assert.equal(legacyReentry.body.participantSession.participantCode, "AlPhA",
      "Re-entry does not rewrite the stored participant identity.");
    assert.deepEqual(legacyReentry.body.booklets, alpha.body.booklets);
  } finally {
    await closeServer(isolated.server);
  }
}
