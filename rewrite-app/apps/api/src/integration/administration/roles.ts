import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { createInMemoryFirstSliceRepository } from "@testcenter-rewrite-app/memory-store";
import { createFileFirstSliceRepository } from "@testcenter-rewrite-app/file-store";
import { createSqliteFirstSliceStorage } from "@testcenter-rewrite-app/sqlite-store";
import { createPostgresFirstSliceStorage } from "@testcenter-rewrite-app/postgres-store";
import { createFirstSliceServices, type FirstSliceRepository } from "@testcenter-rewrite-app/application";
import type { IntegrationHttp } from "../http.js";
import { createIsolatedServer, closeServer } from "../servers.js";

export async function checkActingPassword(
  { requestJsonAt }: Pick<IntegrationHttp, "requestJsonAt">
): Promise<void> {
  const isolated = await createIsolatedServer({
    FIRST_SLICE_STORE: "memory"
  });
  const actingPassword = "platform-step-up-secret";

  try {
    const bootstrap = await requestJsonAt<{
      adminUser: { adminUserId: string };
    }>(isolated.baseUrl, "/api/v1/admin/auth/bootstrap", {
      method: "POST",
      body: {
        username: "platform.step.up.admin",
        password: actingPassword
      }
    });
    assert.equal(bootstrap.status, 201);

    const signIn = await requestJsonAt<{ sessionToken: string }>(
      isolated.baseUrl,
      "/api/v1/admin/auth/sign-in",
      {
        method: "POST",
        body: {
          username: "platform.step.up.admin",
          password: actingPassword
        }
      }
    );
    assert.equal(signIn.status, 200);
    const adminHeaders = {
      authorization: `Bearer ${signIn.body.sessionToken}`
    };

    const missingCreateConfirmation = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      "/api/v1/admin/users",
      {
        method: "POST",
        headers: adminHeaders,
        body: {
          username: "platform.create.missing",
          password: "platform-create-secret",
          roleAssignments: [{ role: "platform_admin" }]
        }
      }
    );
    assert.equal(missingCreateConfirmation.status, 400);
    assert.equal(
      missingCreateConfirmation.body.error,
      "admin_password_confirmation_required"
    );

    const invalidCreateConfirmation = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      "/api/v1/admin/users",
      {
        method: "POST",
        headers: adminHeaders,
        body: {
          username: "platform.create.invalid",
          password: "platform-create-secret",
          confirmationPassword: "wrong-platform-password",
          roleAssignments: [{ role: "platform_admin" }]
        }
      }
    );
    assert.equal(invalidCreateConfirmation.status, 403);
    assert.equal(
      invalidCreateConfirmation.body.error,
      "admin_password_confirmation_invalid"
    );

    const createdPlatformAdmin = await requestJsonAt<{
      adminUser: { adminUserId: string };
      roleAssignments: Array<{ role: string }>;
    }>(isolated.baseUrl, "/api/v1/admin/users", {
      method: "POST",
      headers: adminHeaders,
      body: {
        username: "platform.create.confirmed",
        password: "platform-create-secret",
        confirmationPassword: actingPassword,
        roleAssignments: [{ role: "platform_admin" }]
      }
    });
    assert.equal(createdPlatformAdmin.status, 201);
    assert.equal(createdPlatformAdmin.body.roleAssignments[0]?.role, "platform_admin");

    const unassignedTarget = await requestJsonAt<{
      adminUser: { adminUserId: string };
    }>(isolated.baseUrl, "/api/v1/admin/users", {
      method: "POST",
      headers: adminHeaders,
      body: {
        username: "platform.assignment.target",
        password: "platform-target-secret"
      }
    });
    assert.equal(unassignedTarget.status, 201);
    const targetPath = `/api/v1/admin/users/${unassignedTarget.body.adminUser.adminUserId}/role-assignments`;

    const missingAssignConfirmation = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      targetPath,
      {
        method: "POST",
        headers: adminHeaders,
        body: { role: "platform_admin" }
      }
    );
    assert.equal(missingAssignConfirmation.status, 400);
    assert.equal(
      missingAssignConfirmation.body.error,
      "admin_password_confirmation_required"
    );

    const invalidAssignConfirmation = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      targetPath,
      {
        method: "POST",
        headers: adminHeaders,
        body: {
          role: "platform_admin",
          confirmationPassword: "wrong-platform-password"
        }
      }
    );
    assert.equal(invalidAssignConfirmation.status, 403);
    assert.equal(
      invalidAssignConfirmation.body.error,
      "admin_password_confirmation_invalid"
    );

    const assignedPlatformRole = await requestJsonAt<{
      roleAssignments: Array<{ role: string; roleAssignmentId: string }>;
    }>(isolated.baseUrl, targetPath, {
      method: "POST",
      headers: adminHeaders,
      body: {
        role: "platform_admin",
        confirmationPassword: actingPassword
      }
    });
    assert.equal(assignedPlatformRole.status, 200);
    const platformRoleAssignmentId = assignedPlatformRole.body.roleAssignments.find(
      roleAssignment => roleAssignment.role === "platform_admin"
    )?.roleAssignmentId;
    assert.ok(platformRoleAssignmentId);

    const revokePath = `${targetPath}/${platformRoleAssignmentId}`;
    const missingRevokeConfirmation = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      revokePath,
      {
        method: "DELETE",
        headers: adminHeaders
      }
    );
    assert.equal(missingRevokeConfirmation.status, 400);
    assert.equal(
      missingRevokeConfirmation.body.error,
      "admin_password_confirmation_required"
    );

    const invalidRevokeConfirmation = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      revokePath,
      {
        method: "DELETE",
        headers: adminHeaders,
        body: { confirmationPassword: "wrong-platform-password" }
      }
    );
    assert.equal(invalidRevokeConfirmation.status, 403);
    assert.equal(
      invalidRevokeConfirmation.body.error,
      "admin_password_confirmation_invalid"
    );

    const revokedPlatformRole = await requestJsonAt<{
      roleAssignments: Array<{ role: string }>;
    }>(isolated.baseUrl, revokePath, {
      method: "DELETE",
      headers: adminHeaders,
      body: { confirmationPassword: actingPassword }
    });
    assert.equal(revokedPlatformRole.status, 200);
    assert.equal(
      revokedPlatformRole.body.roleAssignments.some(
        roleAssignment => roleAssignment.role === "platform_admin"
      ),
      false
    );

    const directory = await requestJsonAt<{
      items: Array<{
        adminUser: { username: string };
        roleAssignments: Array<{ role: string }>;
      }>;
    }>(isolated.baseUrl, "/api/v1/admin/users", { headers: adminHeaders });
    assert.equal(directory.status, 200);
    assert.equal(
      directory.body.items.some(
        item =>
          item.adminUser.username === "platform.create.missing" ||
          item.adminUser.username === "platform.create.invalid"
      ),
      false
    );

    const audit = await requestJsonAt<{
      items: Array<{ details: Record<string, unknown> }>;
    }>(isolated.baseUrl, "/api/v1/admin/audit-events", {
      headers: adminHeaders
    });
    assert.equal(audit.status, 200);
    assert.equal(
      audit.body.items.filter(
        item => item.details["platformRoleStepUpConfirmed"] === true
      ).length >= 3,
      true
    );
    assert.equal(JSON.stringify(audit.body).includes(actingPassword), false);
    assert.equal(
      JSON.stringify(audit.body).includes("wrong-platform-password"),
      false
    );
  } finally {
    await closeServer(isolated.server);
  }
}

export async function checkSignInCounters(): Promise<void> {
  const credentials = { username: "reset.admin", password: "correct-admin-secret" };
  const alternateSpelling = { ...credentials, username: " RESET.ADMIN " };
  const other = { username: "other.admin", password: "other-admin-secret" };
  const wrongPassword = "incorrect-admin-secret";
  const timestamp = "2026-12-11T12:00:00.000Z";
  const check = async (repository: FirstSliceRepository) => {
    let newerFailurePending = false;
    const services = createFirstSliceServices({
      now: () => timestamp,
      adminLoginMaxFailures: 2,
      adminLoginFailureWindowMs: 60_000,
      repository: {
        ...repository,
        async saveAdminSession(session, earlierLoginAttempt) {
          if (newerFailurePending) {
            newerFailurePending = false;
            assert.ok(earlierLoginAttempt);
            assert.equal(earlierLoginAttempt.username, credentials.username);
            await repository.recordAdminLoginFailure({
              username: credentials.username,
              attemptedAt: earlierLoginAttempt.updatedAt,
              expiresAt: earlierLoginAttempt.expiresAt
            });
          }
          await repository.saveAdminSession(session, earlierLoginAttempt);
        }
      }
    });
    const { adminAuth, adminDirectory } = services;
    await adminAuth.bootstrapAdminUser(credentials);
    const first = await adminAuth.signIn(credentials);
    await adminDirectory.createAdminUser({ ...other, sessionToken: first.adminSession.token });
    const fail = (username: string) => assert.rejects(
      adminAuth.signIn({ username, password: wrongPassword }),
      { errorCode: "admin_credentials_invalid" }
    );
    await fail(other.username);
    const otherAttempt = await repository.getAdminLoginAttempt(other.username);
    assert.equal(otherAttempt?.failedAttempts, 1);

    for (let cycle = 0; cycle < 3; cycle += 1) {
      await fail(credentials.username);
      assert.equal((await repository.getAdminLoginAttempt(credentials.username))?.failedAttempts, 1);
      const signedIn = await adminAuth.signIn(alternateSpelling);
      assert.equal(signedIn.adminUser.adminUserId, first.adminUser.adminUserId);
      assert.equal(await repository.getAdminLoginAttempt(credentials.username), null);
      assert.deepEqual(await repository.getAdminLoginAttempt(other.username), otherAttempt);
    }
    assert.equal((await repository.getAdminSessionByToken(first.adminSession.token))?.revokedAt, null);

    await fail(other.username);
    await assert.rejects(adminAuth.signIn(other), { errorCode: "admin_login_rate_limited" });

    await fail(credentials.username);
    const previousAttempt = await repository.getAdminLoginAttempt(credentials.username);
    assert.ok(previousAttempt);
    if (kind === "sqlite" || kind === "postgres") {
      const conflictingSession = { ...first.adminSession, adminSessionId: randomUUID() };
      await assert.rejects(repository.saveAdminSession(conflictingSession, previousAttempt));
      assert.deepEqual(await repository.getAdminLoginAttempt(credentials.username), previousAttempt);
      assert.deepEqual(await repository.getAdminSessionByToken(first.adminSession.token), first.adminSession);
    }
    newerFailurePending = true;
    await adminAuth.signIn(credentials);
    assert.equal(newerFailurePending, false);
    const currentAttempt = await repository.getAdminLoginAttempt(credentials.username);
    assert.equal(currentAttempt?.failedAttempts, 2);
    assert.equal(currentAttempt?.updatedAt, previousAttempt.updatedAt);
    assert.equal(currentAttempt?.expiresAt, previousAttempt.expiresAt);
    await assert.rejects(adminAuth.signIn(alternateSpelling), { errorCode: "admin_login_rate_limited" });
    assert.deepEqual(await repository.getAdminLoginAttempt(credentials.username), currentAttempt);
  };

  const kind = process.env.FIRST_SLICE_STORE;
  if (kind === "postgres") {
    assert.ok(process.env.FIRST_SLICE_POSTGRES_URL, "PostgreSQL login-sink tests require an owned test database.");
    const script = pathToFileURL(resolve("scripts", "postgres-test-scope.mjs")).href;
    const { withPostgresTestScope } = await import(script);
    await withPostgresTestScope(process.env.FIRST_SLICE_POSTGRES_URL, async (url: string) => {
      const store = await createPostgresFirstSliceStorage(url);
      try {
        await check(store.repository);
      } finally {
        await store.shutdown();
      }
    });
  } else {
    const directory = mkdtempSync(join(tmpdir(), "canonical-admin-login-reset-"));
    const sqlite = kind === "sqlite" ? createSqliteFirstSliceStorage(join(directory, "store.sqlite")) : undefined;
    try {
      await check(sqlite?.repository ?? (kind === "file"
        ? createFileFirstSliceRepository(join(directory, "store.json"))
        : createInMemoryFirstSliceRepository()));
    } finally {
      await sqlite?.shutdown();
      rmSync(directory, { recursive: true, force: true });
    }
  }
}

export async function checkDeleteAdmin(
  { requestJson }: Pick<IntegrationHttp, "requestJson">
): Promise<void> {
  let platformSignIn = await requestJson<{
    adminUser: { adminUserId: string };
    sessionToken: string;
  }>("/api/v1/admin/auth/sign-in", {
    method: "POST",
    body: {
      username: "integration.admin",
      password: "integration-secret"
    }
  });
  if (platformSignIn.status === 401) {
    const bootstrap = await requestJson("/api/v1/admin/auth/bootstrap", {
      method: "POST",
      body: {
        username: "integration.admin",
        displayName: "Integration Admin",
        password: "integration-secret"
      }
    });
    assert.equal(bootstrap.status, 201);
    platformSignIn = await requestJson<{
      adminUser: { adminUserId: string };
      sessionToken: string;
    }>("/api/v1/admin/auth/sign-in", {
      method: "POST",
      body: {
        username: "integration.admin",
        password: "integration-secret"
      }
    });
  }
  assert.equal(platformSignIn.status, 200);

  const tenantKey = "admin-deletion-tenant";
  const workspaceKey = "admin-deletion-workspace";
  const tenant = await requestJson("/api/v1/platform/tenants", {
    method: "POST",
    body: { tenantKey, displayName: "Admin Deletion Tenant" }
  });
  assert.equal(tenant.status, 201);
  const workspace = await requestJson(
    `/api/v1/tenants/${tenantKey}/workspaces`,
    {
      method: "POST",
      body: { workspaceKey, displayName: "Admin Deletion Workspace" }
    }
  );
  assert.equal(workspace.status, 201);

  const selfDeletion = await requestJson<{ error: string }>(
    `/api/v1/admin/users/${platformSignIn.body.adminUser.adminUserId}`,
    {
      method: "DELETE",
      headers: {
        authorization: `Bearer ${platformSignIn.body.sessionToken}`
      }
    }
  );
  assert.equal(selfDeletion.status, 409);
  assert.equal(selfDeletion.body.error, "admin_self_delete_forbidden");

  const victim = await requestJson<{
    adminUser: { adminUserId: string; username: string };
    roleAssignments: Array<{ roleAssignmentId: string }>;
  }>("/api/v1/admin/users", {
    method: "POST",
    headers: {
      authorization: `Bearer ${platformSignIn.body.sessionToken}`
    },
    body: {
      username: "delete.me",
      password: "delete-me-secret",
      roleAssignments: [
        {
          role: "workspace_admin",
          tenantKey,
          workspaceKey
        }
      ]
    }
  });
  assert.equal(victim.status, 201);
  assert.equal(victim.body.roleAssignments.length, 1);

  const victimSignIn = await requestJson<{
    sessionToken: string;
    adminSession: { adminSessionId: string };
  }>("/api/v1/admin/auth/sign-in", {
    method: "POST",
    body: { username: "delete.me", password: "delete-me-secret" }
  });
  assert.equal(victimSignIn.status, 200);

  const missingDeletionSession = await requestJson<{ error: string }>(
    `/api/v1/admin/users/${victim.body.adminUser.adminUserId}`,
    { method: "DELETE" }
  );
  assert.equal(missingDeletionSession.status, 401);
  assert.equal(missingDeletionSession.body.error, "admin_session_missing");

  for (const [confirmationPassword, status, error] of [
    [undefined, 400, "admin_password_confirmation_required"],
    ["incorrect-deletion-password", 403, "admin_password_confirmation_invalid"],
    ["delete-me-secret", 403, "admin_password_confirmation_invalid"],
    ["x".repeat(61), 403, "admin_password_confirmation_invalid"]
  ] as const) {
    const rejected = await requestJson<{ error: string }>(
      `/api/v1/admin/users/${victim.body.adminUser.adminUserId}`,
      {
        method: "DELETE",
        headers: { authorization: `Bearer ${platformSignIn.body.sessionToken}` },
        body: { confirmationPassword }
      }
    );
    assert.equal(rejected.status, status);
    assert.equal(rejected.body.error, error);
    assert.equal(JSON.stringify(rejected.body).includes("incorrect-deletion-password"), false);
    const retainedSession = await requestJson("/api/v1/admin/auth/current-session", {
      headers: { authorization: `Bearer ${victimSignIn.body.sessionToken}` }
    });
    assert.equal(retainedSession.status, 200, "Rejected step-up must retain the account and its live session.");
  }
  const auditBeforeDeletion = await requestJson<{ items: unknown[] }>(
    `/api/v1/admin/audit-events?eventType=admin_user_deleted&subjectAdminUserId=${victim.body.adminUser.adminUserId}`,
    { headers: { authorization: `Bearer ${platformSignIn.body.sessionToken}` } }
  );
  assert.equal(auditBeforeDeletion.status, 200);
  assert.equal(auditBeforeDeletion.body.items.length, 0);

  const deletion = await requestJson<{
    adminUserId: string;
    username: string;
    deletedRoleAssignmentCount: number;
    deletedSessionCount: number;
  }>(`/api/v1/admin/users/${victim.body.adminUser.adminUserId}`, {
    method: "DELETE",
    body: { confirmationPassword: "integration-secret" },
    headers: {
      authorization: `Bearer ${platformSignIn.body.sessionToken}`
    }
  });
  assert.equal(deletion.status, 200);
  assert.deepEqual(deletion.body, {
    adminUserId: victim.body.adminUser.adminUserId,
    username: "delete.me",
    deletedRoleAssignmentCount: 1,
    deletedSessionCount: 1
  });

  const deletedSession = await requestJson<{ error: string }>(
    "/api/v1/admin/auth/current-session",
    {
      headers: { authorization: `Bearer ${victimSignIn.body.sessionToken}` }
    }
  );
  assert.equal(deletedSession.status, 401);
  assert.equal(deletedSession.body.error, "admin_session_invalid");

  const deletedSignIn = await requestJson<{ error: string }>(
    "/api/v1/admin/auth/sign-in",
    {
      method: "POST",
      body: { username: "delete.me", password: "delete-me-secret" }
    }
  );
  assert.equal(deletedSignIn.status, 401);
  assert.equal(deletedSignIn.body.error, "admin_credentials_invalid");

  const directory = await requestJson<{
    items: Array<{ adminUser: { adminUserId: string } }>;
  }>("/api/v1/admin/users?username=delete.me", {
    headers: {
      authorization: `Bearer ${platformSignIn.body.sessionToken}`
    }
  });
  assert.equal(directory.status, 200);
  assert.equal(directory.body.items.length, 0);

  const deletionAudit = await requestJson<{
    items: Array<{
      eventType: string;
      subjectAdminUserId: string | null;
      details: Record<string, unknown>;
    }>;
  }>(
    `/api/v1/admin/audit-events?eventType=admin_user_deleted&subjectAdminUserId=${victim.body.adminUser.adminUserId}`,
    {
      headers: {
        authorization: `Bearer ${platformSignIn.body.sessionToken}`
      }
    }
  );
  assert.equal(deletionAudit.status, 200);
  assert.equal(deletionAudit.body.items.length, 1);
  assert.equal(
    deletionAudit.body.items[0]?.subjectAdminUserId,
    victim.body.adminUser.adminUserId
  );
  assert.equal(
    deletionAudit.body.items[0]?.details["deletedRoleAssignmentCount"],
    1
  );
  assert.equal(deletionAudit.body.items[0]?.details["deletedSessionCount"], 1);
  assert.equal(JSON.stringify(deletionAudit.body).includes("integration-secret"), false);
  assert.equal(JSON.stringify(deletionAudit.body).includes("confirmationPassword"), false);

  const repeatedDeletion = await requestJson<{ error: string }>(
    `/api/v1/admin/users/${victim.body.adminUser.adminUserId}`,
    {
      method: "DELETE",
      headers: {
        authorization: `Bearer ${platformSignIn.body.sessionToken}`
      }
    }
  );
  assert.equal(repeatedDeletion.status, 404);
  assert.equal(repeatedDeletion.body.error, "admin_user_not_found");
}

export async function checkDeleteWorkspace(
  { baseUrl, requestJson, completeRequiredAdminPasswordChangeAt }: Pick<IntegrationHttp, "baseUrl" | "requestJson" | "completeRequiredAdminPasswordChangeAt">
): Promise<void> {
  const tenantKey = "workspace-delete-store-tenant";
  const workspaceKey = "workspace-delete-store-workspace";
  let signIn = await requestJson<{ sessionToken: string }>("/api/v1/admin/auth/sign-in", {
    method: "POST", body: { username: "integration.admin", password: "integration-secret" }
  });
  if (signIn.status === 401) {
    const bootstrap = await requestJson("/api/v1/admin/auth/bootstrap", {
      method: "POST", body: { username: "integration.admin", displayName: "Integration Admin", password: "integration-secret" }
    });
    assert.equal(bootstrap.status, 201);
    signIn = await requestJson<{ sessionToken: string }>("/api/v1/admin/auth/sign-in", {
      method: "POST", body: { username: "integration.admin", password: "integration-secret" }
    });
  }
  assert.equal(signIn.status, 200);
  const adminHeaders = { authorization: `Bearer ${signIn.body.sessionToken}` };

  const tenant = await requestJson<{ tenant: { tenantKey: string } }>(
    "/api/v1/platform/tenants",
    {
      method: "POST",
      body: { tenantKey, displayName: "Workspace Delete Store Tenant" }
    }
  );
  assert.equal(tenant.status, 201);

  const workspace = await requestJson<{
    workspace: { workspaceKey: string; workspaceId: string };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces`,
    {
      method: "POST",
      body: { workspaceKey, displayName: "Workspace Delete Store Fixture" }
    }
  );
  assert.equal(workspace.status, 201);

  const sourcePackage = await requestJson<{
    sourcePackage: { sourcePackageId: string };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages`,
    {
      method: "POST",
      body: {
        fileName: "workspace-delete-store-fixture.txt",
        mediaType: "text/plain",
        sourceDocument: "Workspace deletion store fixture"
      }
    }
  );
  assert.equal(sourcePackage.status, 201);

  const workspacePath = `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}`;
  const anonymousDeletion = await requestJson<{ error: string }>(workspacePath, {
    method: "DELETE", body: { confirmation: workspaceKey, confirmationPassword: "integration-secret" }
  });
  assert.equal(anonymousDeletion.status, 401, "Even diagnostic auth-off mode requires a session for irreversible workspace deletion.");
  assert.equal(anonymousDeletion.body.error, "admin_session_missing");
  const scopedUser = await requestJson("/api/v1/admin/users", {
    method: "POST", headers: adminHeaders,
    body: { username: "workspace.delete.scoped", password: "scoped-delete-secret",
      roleAssignments: [{ role: "workspace_admin", tenantKey, workspaceKey }] }
  });
  assert.equal(scopedUser.status, 201);
  const scopedSignIn = await requestJson<{ sessionToken: string }>("/api/v1/admin/auth/sign-in", {
    method: "POST", body: { username: "workspace.delete.scoped", password: "scoped-delete-secret" }
  });
  assert.equal(scopedSignIn.status, 200);
  const scopedSessionToken = await completeRequiredAdminPasswordChangeAt(
    baseUrl, scopedSignIn.body.sessionToken, "workspace.delete.scoped", "scoped-delete-final-secret"
  );
  const scopedDeletion = await requestJson<{ error: string }>(workspacePath, {
    method: "DELETE", headers: { authorization: `Bearer ${scopedSessionToken}` },
    body: { confirmation: workspaceKey, confirmationPassword: "scoped-delete-final-secret" }
  });
  assert.equal(scopedDeletion.status, 403, "Auth-off mode must not bypass the platform administrator requirement.");
  assert.equal(scopedDeletion.body.error, "admin_role_required");
  for (const [confirmationPassword, status, error] of [
    [undefined, 400, "admin_password_confirmation_required"],
    ["incorrect-workspace-password", 403, "admin_password_confirmation_invalid"],
    ["x".repeat(61), 403, "admin_password_confirmation_invalid"]
  ] as const) {
    const rejected = await requestJson<{ error: string }>(workspacePath, {
      method: "DELETE", headers: adminHeaders,
      body: { confirmation: workspaceKey, confirmationPassword }
    });
    assert.equal(rejected.status, status);
    assert.equal(rejected.body.error, error);
    assert.equal((await requestJson(workspacePath)).status, 200, "A rejected step-up must retain the workspace.");
    assert.equal((await requestJson(`${workspacePath}/source-packages/${sourcePackage.body.sourcePackage.sourcePackageId}`)).status, 200,
      "A rejected step-up must retain source data.");
  }

  const deletion = await requestJson<{
    deletion: {
      workspace: { workspaceKey: string; workspaceId: string };
      counts: {
        deletedWorkspaceCount: number;
        deletedActivityEventCount: number;
        deletedSourcePackageCount: number;
      };
    };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}`,
    {
      method: "DELETE",
      headers: adminHeaders,
      body: { confirmation: workspaceKey, confirmationPassword: "integration-secret" }
    }
  );
  assert.equal(deletion.status, 200);
  assert.equal(deletion.body.deletion.workspace.workspaceKey, workspaceKey);
  assert.equal(
    deletion.body.deletion.workspace.workspaceId,
    workspace.body.workspace.workspaceId
  );
  assert.equal(deletion.body.deletion.counts.deletedWorkspaceCount, 1);
  assert.equal(deletion.body.deletion.counts.deletedSourcePackageCount, 1);
  assert.ok(deletion.body.deletion.counts.deletedActivityEventCount >= 2);

  const missingWorkspace = await requestJson<{ error: string }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}`
  );
  assert.equal(missingWorkspace.status, 404);
  assert.equal(missingWorkspace.body.error, "workspace_not_found");

}
