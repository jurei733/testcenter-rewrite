import assert from "node:assert/strict";
import {
  adminPasswordPolicy,
  productionApiRoutes,
  type AdminSignInResponse,
  type BootstrapAdminUserResponse,
  type CreateAdminUserResponse,
  type GetRuntimeConfigResponse
} from "@testcenter-rewrite-app/contracts";
import type { IntegrationHttp } from "../http.js";
import { createIsolatedServer, closeServer } from "../servers.js";
import { assertSecurityHeaders } from "../assertions.js";

export async function checkPasswordPolicy(
  { requestJsonAt }: Pick<IntegrationHttp, "requestJsonAt">
): Promise<void> {
  const configuredPattern = "^(?=.*[A-Z])(?=.*\\d).+$";
  const isolated = await createIsolatedServer({
    FIRST_SLICE_STORE: "memory",
    FIRST_SLICE_ADMIN_PASSWORD_MIN_LENGTH: "12",
    FIRST_SLICE_ADMIN_PASSWORD_PATTERN: configuredPattern
  });
  try {
    const config = await requestJsonAt<GetRuntimeConfigResponse>(
      isolated.baseUrl,
      productionApiRoutes.system.getRuntimeConfig
    );
    assert.equal(config.status, 200);
    assert.deepEqual(config.body.runtimeConfig.adminPasswordPolicy, {
      minimumLength: 12,
      maximumLength: 60,
      pattern: configuredPattern
    });
    assert.equal(
      config.body.runtimeConfig.environment
        .firstSliceAdminPasswordMinLengthPresent,
      true
    );
    assert.equal(
      config.body.runtimeConfig.environment
        .firstSliceAdminPasswordPatternPresent,
      true
    );

    for (const [password, violation] of [
      ["Aa1short", "minimum_length"],
      ["lowercase-password-123", "pattern"]
    ] as const) {
      const rejected = await requestJsonAt<{
        error: string;
        details: { violation: string; pattern: string };
      }>(isolated.baseUrl, productionApiRoutes.admin.bootstrap, {
        method: "POST",
        body: { username: "policy.admin", password }
      });
      assert.equal(rejected.status, 400);
      assert.equal(rejected.body.error, "admin_password_policy_violation");
      assert.equal(rejected.body.details.violation, violation);
      assert.equal(rejected.body.details.pattern, configuredPattern);
    }

    const bootstrapPassword = "PolicyAdmin123!";
    const bootstrap = await requestJsonAt<BootstrapAdminUserResponse>(
      isolated.baseUrl,
      productionApiRoutes.admin.bootstrap,
      {
        method: "POST",
        body: { username: "policy.admin", password: bootstrapPassword }
      }
    );
    assert.equal(bootstrap.status, 201);

    const signIn = await requestJsonAt<AdminSignInResponse>(
      isolated.baseUrl,
      productionApiRoutes.admin.signIn,
      {
        method: "POST",
        body: { username: "policy.admin", password: bootstrapPassword }
      }
    );
    assert.equal(signIn.status, 200);
    const authorization = `Bearer ${signIn.body.sessionToken}`;

    const rejectedCreate = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      productionApiRoutes.admin.createUser,
      {
        method: "POST",
        headers: { authorization },
        body: {
          username: "policy.target",
          password: "lowercase-password-123",
          roleAssignments: []
        }
      }
    );
    assert.equal(rejectedCreate.status, 400);
    assert.equal(rejectedCreate.body.error, "admin_password_policy_violation");

    const created = await requestJsonAt<CreateAdminUserResponse>(
      isolated.baseUrl,
      productionApiRoutes.admin.createUser,
      {
        method: "POST",
        headers: { authorization },
        body: {
          username: "policy.target",
          password: "PolicyTarget123!",
          roleAssignments: []
        }
      }
    );
    assert.equal(created.status, 201);

    const rejectedReset = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      productionApiRoutes.admin.resetPassword.replace(
        ":adminUserId",
        encodeURIComponent(created.body.adminUser.adminUserId)
      ),
      {
        method: "POST",
        headers: { authorization },
        body: { password: "lowercase-password-456" }
      }
    );
    assert.equal(rejectedReset.status, 400);
    assert.equal(rejectedReset.body.error, "admin_password_policy_violation");

    const rejectedOwnChange = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      productionApiRoutes.admin.changeOwnPassword,
      {
        method: "POST",
        headers: { authorization },
        body: {
          currentPassword: bootstrapPassword,
          password: "lowercase-password-789"
        }
      }
    );
    assert.equal(rejectedOwnChange.status, 400);
    assert.equal(
      rejectedOwnChange.body.error,
      "admin_password_policy_violation"
    );
  } finally {
    await closeServer(isolated.server);
  }
}

export async function checkBootstrapAndSessions(
  { baseUrl, requestJson }: Pick<IntegrationHttp, "baseUrl" | "requestJson">
): Promise<void> {
  const maximumLengthAdminPassword = "r".repeat(
    adminPasswordPolicy.maximumLength
  );
  const overlongAdminPassword = "p".repeat(
    adminPasswordPolicy.maximumLength + 1
  );
  const rejectedOverlongBootstrap = await requestJson<{ error: string }>(
    "/api/v1/admin/auth/bootstrap",
    {
      method: "POST",
      body: {
        username: "Overlong.Bootstrap",
        password: overlongAdminPassword
      }
    }
  );
  assert.equal(rejectedOverlongBootstrap.status, 400);
  assert.equal(
    rejectedOverlongBootstrap.body.error,
    "admin_password_policy_violation"
  );

  const bootstrap = await requestJson<{
    adminUser: {
      adminUserId: string;
      username: string;
      displayName: string;
      status: string;
      passwordHash?: string;
    };
    roleAssignments: Array<{
      roleAssignmentId: string;
      adminUserId: string;
      role: string;
      tenantId: string | null;
      workspaceId: string | null;
    }>;
  }>("/api/v1/admin/auth/bootstrap", {
    method: "POST",
    body: {
      username: "Integration.Admin",
      displayName: "Integration Admin",
      password: "integration-secret"
    }
  });

  assert.equal(bootstrap.status, 201);
  assert.equal(bootstrap.body.adminUser.username, "integration.admin");
  assert.equal(bootstrap.body.adminUser.displayName, "Integration Admin");
  assert.equal(bootstrap.body.adminUser.status, "active");
  assert.equal(bootstrap.body.adminUser.passwordHash, undefined);
  assert.equal(bootstrap.body.roleAssignments.length, 1);
  assert.equal(bootstrap.body.roleAssignments[0]?.role, "platform_admin");
  assert.equal(
    bootstrap.body.roleAssignments[0]?.adminUserId,
    bootstrap.body.adminUser.adminUserId
  );
  assert.equal(bootstrap.body.roleAssignments[0]?.tenantId, null);
  assert.equal(bootstrap.body.roleAssignments[0]?.workspaceId, null);

  const duplicateBootstrap = await requestJson<{ error: string }>(
    "/api/v1/admin/auth/bootstrap",
    {
      method: "POST",
      body: {
        username: "Second.Admin",
        password: "integration-secret"
      }
    }
  );

  assert.equal(duplicateBootstrap.status, 409);
  assert.equal(duplicateBootstrap.body.error, "admin_bootstrap_already_completed");

  const rejectedSignIn = await requestJson<{ error: string }>(
    "/api/v1/admin/auth/sign-in",
    {
      method: "POST",
      body: {
        username: "integration.admin",
        password: "wrong-secret"
      }
    }
  );

  assert.equal(rejectedSignIn.status, 401);
  assert.equal(rejectedSignIn.body.error, "admin_credentials_invalid");

  const signIn = await requestJson<{
    adminUser: { adminUserId: string; username: string };
    adminSession: { adminSessionId: string; token?: string; revokedAt: string | null };
    roleAssignments: Array<{ role: string }>;
    sessionToken: string;
  }>("/api/v1/admin/auth/sign-in", {
    method: "POST",
    body: {
      username: "integration.admin",
      password: "integration-secret"
    }
  });

  assert.equal(signIn.status, 200);
  assert.equal(signIn.body.adminUser.adminUserId, bootstrap.body.adminUser.adminUserId);
  assert.equal(typeof signIn.body.sessionToken, "string");
  assert.ok(signIn.body.sessionToken.length > 20);
  assert.equal(signIn.body.adminSession.token, undefined);
  assert.equal(signIn.body.adminSession.revokedAt, null);
  assert.equal(signIn.body.roleAssignments[0]?.role, "platform_admin");

  const missingSession = await requestJson<{ error: string }>(
    "/api/v1/admin/auth/current-session"
  );

  assert.equal(missingSession.status, 401);
  assert.equal(missingSession.body.error, "admin_session_missing");

  const currentSession = await requestJson<{
    adminUser: { adminUserId: string; username: string };
    adminSession: { adminSessionId: string; token?: string; revokedAt: string | null };
    roleAssignments: Array<{ role: string }>;
  }>("/api/v1/admin/auth/current-session", {
    headers: {
      authorization: `Bearer ${signIn.body.sessionToken}`
    }
  });

  assert.equal(currentSession.status, 200);
  assert.equal(
    currentSession.body.adminSession.adminSessionId,
    signIn.body.adminSession.adminSessionId
  );
  assert.equal(currentSession.body.adminSession.token, undefined);
  assert.equal(currentSession.body.adminSession.revokedAt, null);
  assert.equal(currentSession.body.roleAssignments[0]?.role, "platform_admin");

  const missingSessionListSession = await requestJson<{ error: string }>(
    "/api/v1/admin/auth/sessions"
  );

  assert.equal(missingSessionListSession.status, 401);
  assert.equal(missingSessionListSession.body.error, "admin_session_missing");

  const adminSessions = await requestJson<{
    items: Array<{
      adminSession: {
        adminSessionId: string;
        adminUserId: string;
        token?: string;
        revokedAt: string | null;
      };
      adminUser: { adminUserId: string; username: string; passwordHash?: string };
      status: string;
    }>;
  }>("/api/v1/admin/auth/sessions?status=active&limit=1", {
    headers: {
      authorization: `Bearer ${signIn.body.sessionToken}`
    }
  });

  assert.equal(adminSessions.status, 200);
  assert.equal(adminSessions.body.items.length, 1);
  assert.equal(
    adminSessions.body.items[0]?.adminSession.adminSessionId,
    signIn.body.adminSession.adminSessionId
  );
  assert.equal(adminSessions.body.items[0]?.adminSession.token, undefined);
  assert.equal(adminSessions.body.items[0]?.adminUser.passwordHash, undefined);
  assert.equal(adminSessions.body.items[0]?.status, "active");

  const secondSignIn = await requestJson<{
    sessionToken: string;
    adminSession: { adminSessionId: string; token?: string; revokedAt: string | null };
  }>("/api/v1/admin/auth/sign-in", {
    method: "POST",
    body: {
      username: "integration.admin",
      password: "integration-secret"
    }
  });

  assert.equal(secondSignIn.status, 200);
  assert.notEqual(secondSignIn.body.sessionToken, signIn.body.sessionToken);

  const missingAdminSessionBatchSession = await requestJson<{ error: string }>(
    "/api/v1/admin/auth/sessions:revoke",
    {
      method: "POST",
      body: {
        adminSessionIds: [secondSignIn.body.adminSession.adminSessionId]
      }
    }
  );
  assert.equal(missingAdminSessionBatchSession.status, 401);
  assert.equal(missingAdminSessionBatchSession.body.error, "admin_session_missing");

  const invalidAdminSessionBatch = await requestJson<{ error: string }>(
    "/api/v1/admin/auth/sessions:revoke",
    {
      method: "POST",
      headers: {
        authorization: `Bearer ${signIn.body.sessionToken}`
      },
      body: { adminSessionIds: [] }
    }
  );
  assert.equal(invalidAdminSessionBatch.status, 400);
  assert.equal(invalidAdminSessionBatch.body.error, "admin_session_ids_invalid");

  const thirdSignIn = await requestJson<{
    sessionToken: string;
    adminSession: { adminSessionId: string };
  }>("/api/v1/admin/auth/sign-in", {
    method: "POST",
    body: {
      username: "integration.admin",
      password: "integration-secret"
    }
  });
  const fourthSignIn = await requestJson<{
    sessionToken: string;
    adminSession: { adminSessionId: string };
  }>("/api/v1/admin/auth/sign-in", {
    method: "POST",
    body: {
      username: "integration.admin",
      password: "integration-secret"
    }
  });
  assert.equal(thirdSignIn.status, 200);
  assert.equal(fourthSignIn.status, 200);

  const revokedSessionBatch = await requestJson<{
    requestedCount: number;
    adminSessions: Array<{ adminSessionId: string; token?: string }>;
    failures: Array<{
      adminSessionId: string;
      statusCode: number;
      error: string;
    }>;
  }>("/api/v1/admin/auth/sessions:revoke", {
    method: "POST",
    headers: {
      authorization: `Bearer ${signIn.body.sessionToken}`
    },
    body: {
      adminSessionIds: [
        thirdSignIn.body.adminSession.adminSessionId,
        "missing-admin-session",
        signIn.body.adminSession.adminSessionId,
        thirdSignIn.body.adminSession.adminSessionId,
        fourthSignIn.body.adminSession.adminSessionId
      ]
    }
  });
  assert.equal(revokedSessionBatch.status, 200);
  assert.equal(revokedSessionBatch.body.requestedCount, 4);
  assert.deepEqual(
    revokedSessionBatch.body.adminSessions.map(session => session.adminSessionId),
    [
      thirdSignIn.body.adminSession.adminSessionId,
      fourthSignIn.body.adminSession.adminSessionId
    ]
  );
  assert.equal(
    revokedSessionBatch.body.adminSessions.every(session => session.token === undefined),
    true
  );
  assert.deepEqual(
    revokedSessionBatch.body.failures.map(failure => ({
      adminSessionId: failure.adminSessionId,
      statusCode: failure.statusCode,
      error: failure.error
    })),
    [
      {
        adminSessionId: "missing-admin-session",
        statusCode: 404,
        error: "admin_session_not_found"
      },
      {
        adminSessionId: signIn.body.adminSession.adminSessionId,
        statusCode: 409,
        error: "admin_self_session_revoke_forbidden"
      }
    ]
  );

  for (const revokedToken of [
    thirdSignIn.body.sessionToken,
    fourthSignIn.body.sessionToken
  ]) {
    const revokedBatchSessionCurrent = await requestJson<{ error: string }>(
      "/api/v1/admin/auth/current-session",
      { headers: { authorization: `Bearer ${revokedToken}` } }
    );
    assert.equal(revokedBatchSessionCurrent.status, 401);
    assert.equal(revokedBatchSessionCurrent.body.error, "admin_session_invalid");
  }

  const missingAdminSessionRevokeSession = await requestJson<{ error: string }>(
    `/api/v1/admin/auth/sessions/${secondSignIn.body.adminSession.adminSessionId}`,
    { method: "DELETE" }
  );

  assert.equal(missingAdminSessionRevokeSession.status, 401);
  assert.equal(missingAdminSessionRevokeSession.body.error, "admin_session_missing");

  const selfSessionRevoke = await requestJson<{ error: string }>(
    `/api/v1/admin/auth/sessions/${signIn.body.adminSession.adminSessionId}`,
    {
      method: "DELETE",
      headers: {
        authorization: `Bearer ${signIn.body.sessionToken}`
      }
    }
  );

  assert.equal(selfSessionRevoke.status, 409);
  assert.equal(
    selfSessionRevoke.body.error,
    "admin_self_session_revoke_forbidden"
  );

  const revokedOtherSession = await requestJson<{
    adminSession: { adminSessionId: string; token?: string; revokedAt: string | null };
  }>(`/api/v1/admin/auth/sessions/${secondSignIn.body.adminSession.adminSessionId}`, {
    method: "DELETE",
    headers: {
      authorization: `Bearer ${signIn.body.sessionToken}`
    }
  });

  assert.equal(revokedOtherSession.status, 200);
  assert.equal(
    revokedOtherSession.body.adminSession.adminSessionId,
    secondSignIn.body.adminSession.adminSessionId
  );
  assert.equal(revokedOtherSession.body.adminSession.token, undefined);
  assert.equal(typeof revokedOtherSession.body.adminSession.revokedAt, "string");

  const revokedOtherSessionCurrent = await requestJson<{ error: string }>(
    "/api/v1/admin/auth/current-session",
    {
      headers: {
        authorization: `Bearer ${secondSignIn.body.sessionToken}`
      }
    }
  );

  assert.equal(revokedOtherSessionCurrent.status, 401);
  assert.equal(revokedOtherSessionCurrent.body.error, "admin_session_invalid");

  const revokedAdminSessions = await requestJson<{
    items: Array<{ adminSession: { adminSessionId: string }; status: string }>;
  }>("/api/v1/admin/auth/sessions?status=revoked", {
    headers: {
      authorization: `Bearer ${signIn.body.sessionToken}`
    }
  });

  assert.equal(revokedAdminSessions.status, 200);
  assert.equal(
    revokedAdminSessions.body.items.some(
      item =>
        item.adminSession.adminSessionId ===
          secondSignIn.body.adminSession.adminSessionId &&
        item.status === "revoked"
    ),
    true
  );

  const adminSessionsCsvResponse = await fetch(
    `${baseUrl}/api/v1/admin/auth/sessions.csv?status=revoked`,
    {
      headers: {
        authorization: `Bearer ${signIn.body.sessionToken}`,
        accept: "text/csv"
      }
    }
  );
  const adminSessionsCsvBody = await adminSessionsCsvResponse.text();

  assert.equal(adminSessionsCsvResponse.status, 200);
  assertSecurityHeaders(adminSessionsCsvResponse);
  assert.match(
    adminSessionsCsvResponse.headers.get("content-type") ?? "",
    /text\/csv/
  );
  assert.match(
    adminSessionsCsvResponse.headers.get("content-disposition") ?? "",
    /admin-sessions\.csv/
  );
  assert.match(
    adminSessionsCsvBody,
    /^"adminSessionId","adminUserId","username","displayName","userStatus","sessionStatus","createdAt","expiresAt","revokedAt"/
  );
  assert.match(adminSessionsCsvBody, /"revoked"/);
  assert.equal(adminSessionsCsvBody.includes(secondSignIn.body.sessionToken), false);

  const missingAdminSessionsCsvSession = await requestJson<{ error: string }>(
    "/api/v1/admin/auth/sessions.csv"
  );

  assert.equal(missingAdminSessionsCsvSession.status, 401);
  assert.equal(missingAdminSessionsCsvSession.body.error, "admin_session_missing");

  const missingAdminSessionRevokeTarget = await requestJson<{ error: string }>(
    "/api/v1/admin/auth/sessions/missing-session",
    {
      method: "DELETE",
      headers: {
        authorization: `Bearer ${signIn.body.sessionToken}`
      }
    }
  );

  assert.equal(missingAdminSessionRevokeTarget.status, 404);
  assert.equal(
    missingAdminSessionRevokeTarget.body.error,
    "admin_session_not_found"
  );

  const invalidAdminSessionStatus = await requestJson<{ error: string }>(
    "/api/v1/admin/auth/sessions?status=unsupported",
    {
      headers: {
        authorization: `Bearer ${signIn.body.sessionToken}`
      }
    }
  );

  assert.equal(invalidAdminSessionStatus.status, 400);
  assert.equal(
    invalidAdminSessionStatus.body.error,
    "admin_session_status_invalid"
  );

  const invalidAdminSessionLimit = await requestJson<{ error: string }>(
    "/api/v1/admin/auth/sessions?limit=0",
    {
      headers: {
        authorization: `Bearer ${signIn.body.sessionToken}`
      }
    }
  );

  assert.equal(invalidAdminSessionLimit.status, 400);
  assert.equal(invalidAdminSessionLimit.body.error, "admin_session_limit_invalid");

  const missingDirectorySession = await requestJson<{ error: string }>(
    "/api/v1/admin/users"
  );

  assert.equal(missingDirectorySession.status, 401);
  assert.equal(missingDirectorySession.body.error, "admin_session_missing");

  const missingAuditSession = await requestJson<{ error: string }>(
    "/api/v1/admin/audit-events"
  );

  assert.equal(missingAuditSession.status, 401);
  assert.equal(missingAuditSession.body.error, "admin_session_missing");

  const adminUsers = await requestJson<{
    items: Array<{
      adminUser: { adminUserId: string; username: string; passwordHash?: string };
      roleAssignments: Array<{ roleAssignmentId: string; role: string }>;
    }>;
  }>("/api/v1/admin/users", {
    headers: {
      authorization: `Bearer ${signIn.body.sessionToken}`
    }
  });

  assert.equal(adminUsers.status, 200);
  assert.equal(adminUsers.body.items.length, 1);
  assert.equal(
    adminUsers.body.items[0]?.adminUser.adminUserId,
    bootstrap.body.adminUser.adminUserId
  );
  assert.equal(adminUsers.body.items[0]?.adminUser.username, "integration.admin");
  assert.equal(adminUsers.body.items[0]?.adminUser.passwordHash, undefined);
  assert.equal(
    adminUsers.body.items[0]?.roleAssignments[0]?.role,
    "platform_admin"
  );

  const selfRevokePlatformRole = await requestJson<{ error: string }>(
    `/api/v1/admin/users/${bootstrap.body.adminUser.adminUserId}/role-assignments/${adminUsers.body.items[0]?.roleAssignments[0]?.roleAssignmentId}`,
    {
      method: "DELETE",
      headers: {
        authorization: `Bearer ${signIn.body.sessionToken}`
      }
    }
  );

  assert.equal(selfRevokePlatformRole.status, 409);
  assert.equal(
    selfRevokePlatformRole.body.error,
    "admin_self_revoke_platform_role_forbidden"
  );

  const adminTenantKey = "admin-directory-tenant";
  const adminWorkspaceKey = "admin-directory-workspace";
  await requestJson("/api/v1/platform/tenants", {
    method: "POST",
    body: { tenantKey: adminTenantKey, displayName: "Admin Directory Tenant" }
  });
  await requestJson(`/api/v1/tenants/${adminTenantKey}/workspaces`, {
    method: "POST",
    body: {
      workspaceKey: adminWorkspaceKey,
      displayName: "Admin Directory Workspace"
    }
  });

  const listedTenants = await requestJson<{
    items: Array<{ tenantKey: string; displayName: string }>;
  }>("/api/v1/platform/tenants");

  assert.equal(listedTenants.status, 200);
  assert.equal(
    listedTenants.body.items.some(
      tenant =>
        tenant.tenantKey === adminTenantKey &&
        tenant.displayName === "Admin Directory Tenant"
    ),
    true
  );

  const listedWorkspaces = await requestJson<{
    items: Array<{ workspaceKey: string; displayName: string }>;
  }>(`/api/v1/tenants/${adminTenantKey}/workspaces`);

  assert.equal(listedWorkspaces.status, 200);
  assert.equal(listedWorkspaces.body.items.length, 1);
  assert.equal(listedWorkspaces.body.items[0]?.workspaceKey, adminWorkspaceKey);
  assert.equal(
    listedWorkspaces.body.items[0]?.displayName,
    "Admin Directory Workspace"
  );

  const rejectedOverlongAdminUser = await requestJson<{ error: string }>(
    "/api/v1/admin/users",
    {
      method: "POST",
      headers: {
        authorization: `Bearer ${signIn.body.sessionToken}`
      },
      body: {
        username: "overlong.workspace.admin",
        password: overlongAdminPassword,
        roleAssignments: [
          {
            role: "workspace_admin",
            tenantKey: adminTenantKey,
            workspaceKey: adminWorkspaceKey
          }
        ]
      }
    }
  );
  assert.equal(rejectedOverlongAdminUser.status, 400);
  assert.equal(
    rejectedOverlongAdminUser.body.error,
    "admin_password_policy_violation"
  );

  const createdAdminUser = await requestJson<{
    adminUser: {
      adminUserId: string;
      username: string;
      displayName: string;
      status: string;
      passwordHash?: string;
    };
    roleAssignments: Array<{
      roleAssignmentId: string;
      role: string;
      accessMode: string;
      tenantId: string | null;
      workspaceId: string | null;
    }>;
  }>("/api/v1/admin/users", {
    method: "POST",
    headers: {
      authorization: `Bearer ${signIn.body.sessionToken}`
    },
    body: {
      username: "Workspace.Admin",
      displayName: "Workspace Admin",
      password: "workspace-secret",
      roleAssignments: [
        {
          role: "workspace_admin",
          tenantKey: adminTenantKey,
          workspaceKey: adminWorkspaceKey
        }
      ]
    }
  });

  assert.equal(createdAdminUser.status, 201);
  assert.equal(createdAdminUser.body.adminUser.username, "workspace.admin");
  assert.equal(createdAdminUser.body.adminUser.displayName, "Workspace Admin");
  assert.equal(createdAdminUser.body.adminUser.status, "active");
  assert.equal(createdAdminUser.body.adminUser.passwordHash, undefined);
  assert.equal(createdAdminUser.body.roleAssignments.length, 1);
  assert.equal(createdAdminUser.body.roleAssignments[0]?.role, "workspace_admin");
  assert.equal(createdAdminUser.body.roleAssignments[0]?.accessMode, "read_write");
  assert.equal(typeof createdAdminUser.body.roleAssignments[0]?.tenantId, "string");
  assert.equal(
    typeof createdAdminUser.body.roleAssignments[0]?.workspaceId,
    "string"
  );

  const invalidAdminAccessWindow = await requestJson<{ error: string }>(
    "/api/v1/admin/users",
    {
      method: "POST",
      headers: {
        authorization: `Bearer ${signIn.body.sessionToken}`
      },
      body: {
        username: "invalid.access.window",
        password: "invalid-access-window-secret",
        validFrom: "2999-01-02T00:00:00.000Z",
        validTo: "2999-01-01T00:00:00.000Z",
        roleAssignments: [
          {
            role: "workspace_admin",
            tenantKey: adminTenantKey,
            workspaceKey: adminWorkspaceKey
          }
        ]
      }
    }
  );

  assert.equal(invalidAdminAccessWindow.status, 400);
  assert.equal(
    invalidAdminAccessWindow.body.error,
    "admin_access_window_invalid"
  );

  const invalidAdminAccessWindowUpdate = await requestJson<{ error: string }>(
    `/api/v1/admin/users/${createdAdminUser.body.adminUser.adminUserId}`,
    {
      method: "PATCH",
      headers: {
        authorization: `Bearer ${signIn.body.sessionToken}`
      },
      body: {
        validFrom: "2999-01-02T00:00:00.000Z",
        validTo: "2999-01-01T00:00:00.000Z"
      }
    }
  );
  assert.equal(invalidAdminAccessWindowUpdate.status, 400);
  assert.equal(
    invalidAdminAccessWindowUpdate.body.error,
    "admin_access_window_invalid"
  );

  const invalidAdminCustomTextsUpdate = await requestJson<{ error: string }>(
    `/api/v1/admin/users/${createdAdminUser.body.adminUser.adminUserId}`,
    {
      method: "PATCH",
      headers: {
        authorization: `Bearer ${signIn.body.sessionToken}`
      },
      body: {
        customTexts: {
          "invalid key": "This key must be rejected."
        }
      }
    }
  );
  assert.equal(invalidAdminCustomTextsUpdate.status, 400);
  assert.equal(
    invalidAdminCustomTextsUpdate.body.error,
    "admin_custom_texts_invalid"
  );

  const futureAccessAdmin = await requestJson<{
    adminUser: {
      adminUserId: string;
      validFrom: string | null;
      firstSignedInAt: string | null;
    };
  }>("/api/v1/admin/users", {
    method: "POST",
    headers: {
      authorization: `Bearer ${signIn.body.sessionToken}`
    },
    body: {
      username: "future.access.admin",
      password: "future-access-secret",
      validFrom: "2999-01-01T00:00:00.000Z",
      customTexts: {
        gm_selection_text_scheduled: "Monitor available from $date"
      },
      roleAssignments: [
        {
          role: "workspace_admin",
          tenantKey: adminTenantKey,
          workspaceKey: adminWorkspaceKey
        }
      ]
    }
  });

  assert.equal(futureAccessAdmin.status, 201);
  assert.equal(
    futureAccessAdmin.body.adminUser.validFrom,
    "2999-01-01T00:00:00.000Z"
  );
  assert.equal(futureAccessAdmin.body.adminUser.firstSignedInAt, null);
  const futureAccessWrongPassword = await requestJson<{ error: string }>(
    "/api/v1/admin/auth/sign-in",
    {
      method: "POST",
      body: {
        username: "future.access.admin",
        password: "wrong-future-access-secret"
      }
    }
  );
  assert.equal(futureAccessWrongPassword.status, 401);
  assert.equal(
    futureAccessWrongPassword.body.error,
    "admin_credentials_invalid"
  );
  const futureAccessSignIn = await requestJson<{
    error: string;
    details: {
      accessStatus: string;
      accessAt: string;
      customTexts: Record<string, string>;
    };
  }>(
    "/api/v1/admin/auth/sign-in",
    {
      method: "POST",
      body: {
        username: "future.access.admin",
        password: "future-access-secret"
      }
    }
  );
  assert.equal(futureAccessSignIn.status, 403);
  assert.equal(futureAccessSignIn.body.error, "admin_access_not_started");
  assert.equal(futureAccessSignIn.body.details.accessStatus, "scheduled");
  assert.equal(
    futureAccessSignIn.body.details.accessAt,
    "2999-01-01T00:00:00.000Z"
  );
  assert.equal(
    futureAccessSignIn.body.details.customTexts.gm_selection_text_scheduled,
    "Monitor available from $date"
  );

  const expiredAccessAdmin = await requestJson<{
    adminUser: {
      adminUserId: string;
      validTo: string | null;
      firstSignedInAt: string | null;
    };
  }>("/api/v1/admin/users", {
    method: "POST",
    headers: {
      authorization: `Bearer ${signIn.body.sessionToken}`
    },
    body: {
      username: "expired.access.admin",
      password: "expired-access-secret",
      validTo: "2000-01-01T00:00:00.000Z",
      customTexts: {
        gm_selection_text_expired: "Monitor expired at %date"
      },
      roleAssignments: [
        {
          role: "workspace_admin",
          tenantKey: adminTenantKey,
          workspaceKey: adminWorkspaceKey
        }
      ]
    }
  });

  assert.equal(expiredAccessAdmin.status, 201);
  assert.equal(
    expiredAccessAdmin.body.adminUser.validTo,
    "2000-01-01T00:00:00.000Z"
  );
  const expiredAccessWrongPassword = await requestJson<{ error: string }>(
    "/api/v1/admin/auth/sign-in",
    {
      method: "POST",
      body: {
        username: "expired.access.admin",
        password: "wrong-expired-access-secret"
      }
    }
  );
  assert.equal(expiredAccessWrongPassword.status, 401);
  assert.equal(
    expiredAccessWrongPassword.body.error,
    "admin_credentials_invalid"
  );
  const expiredAccessSignIn = await requestJson<{
    error: string;
    details: {
      accessStatus: string;
      accessAt: string;
      customTexts: Record<string, string>;
    };
  }>(
    "/api/v1/admin/auth/sign-in",
    {
      method: "POST",
      body: {
        username: "expired.access.admin",
        password: "expired-access-secret"
      }
    }
  );
  assert.equal(expiredAccessSignIn.status, 410);
  assert.equal(expiredAccessSignIn.body.error, "admin_access_expired");
  assert.equal(expiredAccessSignIn.body.details.accessStatus, "expired");
  assert.equal(
    expiredAccessSignIn.body.details.accessAt,
    "2000-01-01T00:00:00.000Z"
  );
  assert.equal(
    expiredAccessSignIn.body.details.customTexts.gm_selection_text_expired,
    "Monitor expired at %date"
  );

  const scheduledPasswordHandoffAdmins = await requestJson<{
    items: Array<{ adminUser: { adminUserId: string; username: string } }>;
  }>("/api/v1/admin/users?accessStatus=scheduled&passwordChangeRequired=true", {
    headers: {
      authorization: `Bearer ${signIn.body.sessionToken}`
    }
  });
  assert.equal(scheduledPasswordHandoffAdmins.status, 200);
  assert.deepEqual(
    scheduledPasswordHandoffAdmins.body.items.map(
      item => item.adminUser.adminUserId
    ),
    [futureAccessAdmin.body.adminUser.adminUserId]
  );

  const expiredPasswordHandoffAdmins = await requestJson<{
    items: Array<{ adminUser: { adminUserId: string; username: string } }>;
  }>("/api/v1/admin/users?accessStatus=expired&passwordChangeRequired=true", {
    headers: {
      authorization: `Bearer ${signIn.body.sessionToken}`
    }
  });
  assert.equal(expiredPasswordHandoffAdmins.status, 200);
  assert.deepEqual(
    expiredPasswordHandoffAdmins.body.items.map(
      item => item.adminUser.adminUserId
    ),
    [expiredAccessAdmin.body.adminUser.adminUserId]
  );

  const availableCompletedHandoffs = await requestJson<{
    items: Array<{ adminUser: { adminUserId: string; username: string } }>;
  }>("/api/v1/admin/users?accessStatus=available&passwordChangeRequired=false", {
    headers: {
      authorization: `Bearer ${signIn.body.sessionToken}`
    }
  });
  assert.equal(availableCompletedHandoffs.status, 200);
  assert.deepEqual(
    availableCompletedHandoffs.body.items.map(
      item => item.adminUser.adminUserId
    ),
    [bootstrap.body.adminUser.adminUserId]
  );

  const firstLoginWindowValidTo = new Date(
    Date.now() + 10 * 60_000
  ).toISOString();
  const firstLoginWindowAdmin = await requestJson<{
    adminUser: {
      validTo: string | null;
      validForMinutes: number | null;
      firstSignedInAt: string | null;
    };
  }>("/api/v1/admin/users", {
    method: "POST",
    headers: {
      authorization: `Bearer ${signIn.body.sessionToken}`
    },
    body: {
      username: "first.login.window.admin",
      password: "first-login-window-secret",
      validTo: firstLoginWindowValidTo,
      validForMinutes: 45,
      roleAssignments: [
        {
          role: "workspace_admin",
          tenantKey: adminTenantKey,
          workspaceKey: adminWorkspaceKey
        }
      ]
    }
  });

  assert.equal(firstLoginWindowAdmin.status, 201);
  assert.equal(
    firstLoginWindowAdmin.body.adminUser.validTo,
    firstLoginWindowValidTo
  );
  assert.equal(firstLoginWindowAdmin.body.adminUser.validForMinutes, 45);
  assert.equal(firstLoginWindowAdmin.body.adminUser.firstSignedInAt, null);
  const firstLoginWindowSignIn = await requestJson<{
    adminUser: { validForMinutes: number; firstSignedInAt: string };
    adminSession: { createdAt: string; expiresAt: string };
    sessionToken: string;
  }>("/api/v1/admin/auth/sign-in", {
    method: "POST",
    body: {
      username: "first.login.window.admin",
      password: "first-login-window-secret"
    }
  });

  assert.equal(firstLoginWindowSignIn.status, 200);
  assert.equal(firstLoginWindowSignIn.body.adminUser.validForMinutes, 45);
  assert.ok(firstLoginWindowSignIn.body.adminUser.firstSignedInAt);
  assert.equal(
    firstLoginWindowSignIn.body.adminUser.firstSignedInAt,
    firstLoginWindowSignIn.body.adminSession.createdAt
  );
  assert.equal(
    Date.parse(firstLoginWindowSignIn.body.adminSession.expiresAt),
    Date.parse(firstLoginWindowValidTo)
  );
  assert.ok(firstLoginWindowSignIn.body.sessionToken.length > 20);

  const duplicateRoleAssignment = await requestJson<{
    roleAssignments: Array<{ role: string; accessMode: string }>;
  }>(
    `/api/v1/admin/users/${createdAdminUser.body.adminUser.adminUserId}/role-assignments`,
    {
      method: "POST",
      headers: {
        authorization: `Bearer ${signIn.body.sessionToken}`
      },
      body: {
        role: "workspace_admin",
        accessMode: "RO",
        tenantKey: adminTenantKey,
        workspaceKey: adminWorkspaceKey
      }
    }
  );

  assert.equal(duplicateRoleAssignment.status, 200);
  assert.equal(
    duplicateRoleAssignment.body.roleAssignments.filter(
      roleAssignment => roleAssignment.role === "workspace_admin"
    ).length,
    1
  );
  assert.equal(
    duplicateRoleAssignment.body.roleAssignments.find(
      roleAssignment => roleAssignment.role === "workspace_admin"
    )?.accessMode,
    "read_only"
  );

  const restoredWriteRoleAssignment = await requestJson<{
    roleAssignments: Array<{ role: string; accessMode: string }>;
  }>(
    `/api/v1/admin/users/${createdAdminUser.body.adminUser.adminUserId}/role-assignments`,
    {
      method: "POST",
      headers: {
        authorization: `Bearer ${signIn.body.sessionToken}`
      },
      body: {
        role: "workspace_admin",
        accessMode: "RW",
        tenantKey: adminTenantKey,
        workspaceKey: adminWorkspaceKey
      }
    }
  );
  assert.equal(
    restoredWriteRoleAssignment.body.roleAssignments.find(
      roleAssignment => roleAssignment.role === "workspace_admin"
    )?.accessMode,
    "read_write"
  );

  const assignedTenantRole = await requestJson<{
    roleAssignments: Array<{ roleAssignmentId: string; role: string }>;
  }>(
    `/api/v1/admin/users/${createdAdminUser.body.adminUser.adminUserId}/role-assignments`,
    {
      method: "POST",
      headers: {
        authorization: `Bearer ${signIn.body.sessionToken}`
      },
      body: {
        role: "tenant_admin",
        tenantKey: adminTenantKey
      }
    }
  );

  assert.equal(assignedTenantRole.status, 200);
  const tenantRoleAssignmentId = assignedTenantRole.body.roleAssignments.find(
    roleAssignment => roleAssignment.role === "tenant_admin"
  )?.roleAssignmentId;
  assert.ok(
    tenantRoleAssignmentId,
    "Expected tenant admin role assignment to be created."
  );
  assert.equal(
    assignedTenantRole.body.roleAssignments.filter(
      roleAssignment => roleAssignment.role === "tenant_admin"
    ).length,
    1
  );

  const revokedTenantRole = await requestJson<{
    roleAssignments: Array<{ roleAssignmentId: string; role: string }>;
  }>(
    `/api/v1/admin/users/${createdAdminUser.body.adminUser.adminUserId}/role-assignments/${tenantRoleAssignmentId}`,
    {
      method: "DELETE",
      headers: {
        authorization: `Bearer ${signIn.body.sessionToken}`
      }
    }
  );

  assert.equal(revokedTenantRole.status, 200);
  assert.equal(
    revokedTenantRole.body.roleAssignments.some(
      roleAssignment => roleAssignment.role === "tenant_admin"
    ),
    false
  );
  assert.equal(
    revokedTenantRole.body.roleAssignments.some(
      roleAssignment => roleAssignment.role === "workspace_admin"
    ),
    true
  );

  const missingTenantRoleRevoke = await requestJson<{ error: string }>(
    `/api/v1/admin/users/${createdAdminUser.body.adminUser.adminUserId}/role-assignments/${tenantRoleAssignmentId}`,
    {
      method: "DELETE",
      headers: {
        authorization: `Bearer ${signIn.body.sessionToken}`
      }
    }
  );

  assert.equal(missingTenantRoleRevoke.status, 404);
  assert.equal(
    missingTenantRoleRevoke.body.error,
    "admin_role_assignment_not_found"
  );

  const rejectedOverlongReset = await requestJson<{ error: string }>(
    `/api/v1/admin/users/${createdAdminUser.body.adminUser.adminUserId}/password`,
    {
      method: "POST",
      headers: {
        authorization: `Bearer ${signIn.body.sessionToken}`
      },
      body: { password: overlongAdminPassword }
    }
  );
  assert.equal(rejectedOverlongReset.status, 400);
  assert.equal(
    rejectedOverlongReset.body.error,
    "admin_password_policy_violation"
  );

  const resetPassword = await requestJson<{
    adminUser: {
      adminUserId: string;
      username: string;
      passwordChangeRequired: boolean;
      passwordHash?: string;
    };
  }>(`/api/v1/admin/users/${createdAdminUser.body.adminUser.adminUserId}/password`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${signIn.body.sessionToken}`
    },
    body: { password: maximumLengthAdminPassword }
  });

  assert.equal(resetPassword.status, 200);
  assert.equal(
    resetPassword.body.adminUser.adminUserId,
    createdAdminUser.body.adminUser.adminUserId
  );
  assert.equal(resetPassword.body.adminUser.passwordHash, undefined);
  assert.equal(resetPassword.body.adminUser.passwordChangeRequired, true);

  const oldPasswordSignIn = await requestJson<{ error: string }>(
    "/api/v1/admin/auth/sign-in",
    {
      method: "POST",
      body: {
        username: "workspace.admin",
        password: "workspace-secret"
      }
    }
  );

  assert.equal(oldPasswordSignIn.status, 401);
  assert.equal(oldPasswordSignIn.body.error, "admin_credentials_invalid");

  const resetPasswordSignIn = await requestJson<{
    sessionToken: string;
    adminSession: { adminSessionId: string };
    adminUser: { passwordChangeRequired: boolean };
  }>(
    "/api/v1/admin/auth/sign-in",
    {
      method: "POST",
      body: {
        username: "workspace.admin",
        password: maximumLengthAdminPassword
      }
    }
  );

  assert.equal(resetPasswordSignIn.status, 200);
  assert.ok(resetPasswordSignIn.body.sessionToken.length > 20);
  assert.equal(resetPasswordSignIn.body.adminUser.passwordChangeRequired, true);

  const blockedPasswordChangeRequiredDirectory = await requestJson<{
    error: string;
  }>("/api/v1/admin/users", {
    headers: {
      authorization: `Bearer ${resetPasswordSignIn.body.sessionToken}`
    }
  });
  assert.equal(blockedPasswordChangeRequiredDirectory.status, 403);
  assert.equal(
    blockedPasswordChangeRequiredDirectory.body.error,
    "admin_password_change_required"
  );

  const rejectedOverlongOwnPassword = await requestJson<{ error: string }>(
    "/api/v1/admin/auth/password",
    {
      method: "POST",
      headers: {
        authorization: `Bearer ${resetPasswordSignIn.body.sessionToken}`
      },
      body: { password: overlongAdminPassword }
    }
  );
  assert.equal(rejectedOverlongOwnPassword.status, 400);
  assert.equal(
    rejectedOverlongOwnPassword.body.error,
    "admin_password_policy_violation"
  );

  const stillBlockedAfterRejectedPassword = await requestJson<{
    error: string;
  }>("/api/v1/admin/users", {
    headers: {
      authorization: `Bearer ${resetPasswordSignIn.body.sessionToken}`
    }
  });
  assert.equal(stillBlockedAfterRejectedPassword.status, 403);
  assert.equal(
    stillBlockedAfterRejectedPassword.body.error,
    "admin_password_change_required"
  );

  const changedOwnPassword = await requestJson<{
    adminUser: { passwordChangeRequired: boolean };
    revokedAdminSessionIds: string[];
  }>("/api/v1/admin/auth/password", {
    method: "POST",
    headers: {
      authorization: `Bearer ${resetPasswordSignIn.body.sessionToken}`
    },
    body: { password: "workspace-secret-final" }
  });
  assert.equal(changedOwnPassword.status, 200);
  assert.equal(changedOwnPassword.body.adminUser.passwordChangeRequired, false);
  assert.equal(
    changedOwnPassword.body.revokedAdminSessionIds.includes(
      resetPasswordSignIn.body.adminSession.adminSessionId
    ),
    true
  );

  const changedPasswordSignIn = await requestJson<{
    sessionToken: string;
    adminSession: { adminSessionId: string };
    adminUser: { passwordChangeRequired: boolean };
  }>("/api/v1/admin/auth/sign-in", {
    method: "POST",
    body: {
      username: "workspace.admin",
      password: "workspace-secret-final"
    }
  });
  assert.equal(changedPasswordSignIn.status, 200);
  assert.equal(changedPasswordSignIn.body.adminUser.passwordChangeRequired, false);

  for (const currentPassword of [undefined, "workspace-secret-wrong"]) {
    const rejectedVoluntaryPasswordChange = await requestJson<{ error: string }>(
      "/api/v1/admin/auth/password",
      {
        method: "POST",
        headers: {
          authorization: `Bearer ${changedPasswordSignIn.body.sessionToken}`
        },
        body: {
          ...(currentPassword === undefined ? {} : { currentPassword }),
          password: "workspace-secret-voluntary"
        }
      }
    );
    assert.equal(rejectedVoluntaryPasswordChange.status, 403);
    assert.equal(
      rejectedVoluntaryPasswordChange.body.error,
      "admin_current_password_invalid"
    );
  }

  const voluntaryPasswordChange = await requestJson<{
    adminUser: { passwordChangeRequired: boolean };
    revokedAdminSessionIds: string[];
  }>("/api/v1/admin/auth/password", {
    method: "POST",
    headers: {
      authorization: `Bearer ${changedPasswordSignIn.body.sessionToken}`
    },
    body: {
      currentPassword: "workspace-secret-final",
      password: "workspace-secret-voluntary"
    }
  });
  assert.equal(voluntaryPasswordChange.status, 200);
  assert.equal(voluntaryPasswordChange.body.adminUser.passwordChangeRequired, false);
  assert.equal(
    voluntaryPasswordChange.body.revokedAdminSessionIds.includes(
      changedPasswordSignIn.body.adminSession.adminSessionId
    ),
    true
  );

  const rejectedPreviousVoluntaryPassword = await requestJson<{ error: string }>(
    "/api/v1/admin/auth/sign-in",
    {
      method: "POST",
      body: {
        username: "workspace.admin",
        password: "workspace-secret-final"
      }
    }
  );
  assert.equal(rejectedPreviousVoluntaryPassword.status, 401);
  assert.equal(
    rejectedPreviousVoluntaryPassword.body.error,
    "admin_credentials_invalid"
  );

  const voluntaryPasswordSignIn = await requestJson<{
    sessionToken: string;
    adminSession: { adminSessionId: string };
    adminUser: { passwordChangeRequired: boolean };
  }>("/api/v1/admin/auth/sign-in", {
    method: "POST",
    body: {
      username: "workspace.admin",
      password: "workspace-secret-voluntary"
    }
  });
  assert.equal(voluntaryPasswordSignIn.status, 200);
  assert.equal(voluntaryPasswordSignIn.body.adminUser.passwordChangeRequired, false);

  const scheduledAdminUser = await requestJson<{
    adminUser: {
      validFrom: string | null;
      validTo: string | null;
      validForMinutes: number | null;
    };
  }>(`/api/v1/admin/users/${createdAdminUser.body.adminUser.adminUserId}`, {
    method: "PATCH",
    headers: {
      authorization: `Bearer ${signIn.body.sessionToken}`
    },
    body: {
      validFrom: "2999-01-01T00:00:00.000Z",
      validForMinutes: 45
    }
  });
  assert.equal(scheduledAdminUser.status, 200);
  assert.equal(
    scheduledAdminUser.body.adminUser.validFrom,
    "2999-01-01T00:00:00.000Z"
  );
  assert.equal(scheduledAdminUser.body.adminUser.validTo, null);
  assert.equal(scheduledAdminUser.body.adminUser.validForMinutes, 45);

  const scheduledAdminCurrentSession = await requestJson<{ error: string }>(
    "/api/v1/admin/auth/current-session",
    {
      headers: {
        authorization: `Bearer ${changedPasswordSignIn.body.sessionToken}`
      }
    }
  );
  assert.equal(scheduledAdminCurrentSession.status, 401);
  assert.equal(scheduledAdminCurrentSession.body.error, "admin_session_invalid");

  const restoredAdminAccessWindow = await requestJson<{
    adminUser: {
      validFrom: string | null;
      validTo: string | null;
      validForMinutes: number | null;
    };
  }>(`/api/v1/admin/users/${createdAdminUser.body.adminUser.adminUserId}`, {
    method: "PATCH",
    headers: {
      authorization: `Bearer ${signIn.body.sessionToken}`
    },
    body: {
      validFrom: null,
      validTo: null,
      validForMinutes: null
    }
  });
  assert.equal(restoredAdminAccessWindow.status, 200);
  assert.equal(restoredAdminAccessWindow.body.adminUser.validFrom, null);
  assert.equal(restoredAdminAccessWindow.body.adminUser.validTo, null);
  assert.equal(restoredAdminAccessWindow.body.adminUser.validForMinutes, null);

  const updatedAdminCustomTexts = await requestJson<{
    adminUser: { customTexts: Record<string, string> };
  }>(`/api/v1/admin/users/${createdAdminUser.body.adminUser.adminUserId}`, {
    method: "PATCH",
    headers: {
      authorization: `Bearer ${signIn.body.sessionToken}`
    },
    body: {
      customTexts: {
        gm_headline: "Updated workspace headline",
        gm_control_pause: "Hold workspace tests",
        empty_value: "   "
      }
    }
  });
  assert.equal(updatedAdminCustomTexts.status, 200);
  assert.deepEqual(updatedAdminCustomTexts.body.adminUser.customTexts, {
    gm_headline: "Updated workspace headline",
    gm_control_pause: "Hold workspace tests",
    empty_value: "   "
  });

  const accessWindowRestoredSignIn = await requestJson<{
    sessionToken: string;
    adminSession: { adminSessionId: string };
    adminUser: { customTexts: Record<string, string> };
  }>("/api/v1/admin/auth/sign-in", {
    method: "POST",
    body: {
      username: "workspace.admin",
      password: "workspace-secret-voluntary"
    }
  });
  assert.equal(accessWindowRestoredSignIn.status, 200);
  assert.deepEqual(accessWindowRestoredSignIn.body.adminUser.customTexts, {
    gm_headline: "Updated workspace headline",
    gm_control_pause: "Hold workspace tests",
    empty_value: "   "
  });

  const selfDisable = await requestJson<{ error: string }>(
    `/api/v1/admin/users/${bootstrap.body.adminUser.adminUserId}`,
    {
      method: "PATCH",
      headers: {
        authorization: `Bearer ${signIn.body.sessionToken}`
      },
      body: { status: "disabled" }
    }
  );

  assert.equal(selfDisable.status, 409);
  assert.equal(selfDisable.body.error, "admin_self_disable_forbidden");

  const disabledAdminUser = await requestJson<{
    adminUser: { displayName: string; status: string };
  }>(`/api/v1/admin/users/${createdAdminUser.body.adminUser.adminUserId}`, {
    method: "PATCH",
    headers: {
      authorization: `Bearer ${signIn.body.sessionToken}`
    },
    body: {
      displayName: "Disabled Workspace Admin",
      status: "disabled"
    }
  });

  assert.equal(disabledAdminUser.status, 200);
  assert.equal(
    disabledAdminUser.body.adminUser.displayName,
    "Disabled Workspace Admin"
  );
  assert.equal(disabledAdminUser.body.adminUser.status, "disabled");

  const disabledAdminCurrentSession = await requestJson<{ error: string }>(
    "/api/v1/admin/auth/current-session",
    {
      headers: {
        authorization: `Bearer ${accessWindowRestoredSignIn.body.sessionToken}`
      }
    }
  );

  assert.equal(disabledAdminCurrentSession.status, 401);
  assert.equal(disabledAdminCurrentSession.body.error, "admin_session_invalid");

  const disabledAdminRevokedSessions = await requestJson<{
    items: Array<{ adminSession: { adminSessionId: string }; status: string }>;
  }>("/api/v1/admin/auth/sessions?status=revoked", {
    headers: {
      authorization: `Bearer ${signIn.body.sessionToken}`
    }
  });

  assert.equal(disabledAdminRevokedSessions.status, 200);
  assert.equal(
    disabledAdminRevokedSessions.body.items.some(
      item =>
        item.adminSession.adminSessionId ===
          accessWindowRestoredSignIn.body.adminSession.adminSessionId &&
        item.status === "revoked"
    ),
    true
  );

  const disabledSignIn = await requestJson<{ error: string }>(
    "/api/v1/admin/auth/sign-in",
    {
      method: "POST",
      body: {
        username: "workspace.admin",
        password: "workspace-secret-voluntary"
      }
    }
  );

  assert.equal(disabledSignIn.status, 401);
  assert.equal(disabledSignIn.body.error, "admin_credentials_invalid");

  const filteredDisabledWorkspaceAdmins = await requestJson<{
    items: Array<{
      adminUser: { adminUserId: string; username: string; status: string };
      roleAssignments: Array<{ role: string }>;
    }>;
  }>(
    `/api/v1/admin/users?username=workspace&status=disabled&role=workspace_admin&tenantKey=${adminTenantKey}&workspaceKey=${adminWorkspaceKey}&limit=1`,
    {
      headers: {
        authorization: `Bearer ${signIn.body.sessionToken}`
      }
    }
  );

  assert.equal(filteredDisabledWorkspaceAdmins.status, 200);
  assert.equal(filteredDisabledWorkspaceAdmins.body.items.length, 1);
  assert.equal(
    filteredDisabledWorkspaceAdmins.body.items[0]?.adminUser.adminUserId,
    createdAdminUser.body.adminUser.adminUserId
  );
  assert.equal(
    filteredDisabledWorkspaceAdmins.body.items[0]?.adminUser.status,
    "disabled"
  );
  assert.equal(
    filteredDisabledWorkspaceAdmins.body.items[0]?.roleAssignments[0]?.role,
    "workspace_admin"
  );

  const adminUsersCsvResponse = await fetch(
    `${baseUrl}/api/v1/admin/users.csv?username=workspace&status=disabled&accessStatus=available&passwordChangeRequired=false&role=workspace_admin&tenantKey=${adminTenantKey}&workspaceKey=${adminWorkspaceKey}&limit=1`,
    {
      headers: {
        authorization: `Bearer ${signIn.body.sessionToken}`,
        accept: "text/csv"
      }
    }
  );
  const adminUsersCsvBody = await adminUsersCsvResponse.text();

  assert.equal(adminUsersCsvResponse.status, 200);
  assertSecurityHeaders(adminUsersCsvResponse);
  assert.match(
    adminUsersCsvResponse.headers.get("content-type") ?? "",
    /text\/csv/
  );
  assert.match(
    adminUsersCsvResponse.headers.get("content-disposition") ?? "",
    /admin-users\.csv/
  );
  assert.match(
    adminUsersCsvBody,
    /^"adminUserId","username","displayName","status","passwordChangeRequired","validFrom","validTo","validForMinutes","firstSignedInAt","createdAt","roleAssignments"/
  );
  assert.match(adminUsersCsvBody, /"workspace\.admin"/);
  assert.match(adminUsersCsvBody, /"disabled"/);
  assert.match(adminUsersCsvBody, /workspace_admin/);
  assert.equal(adminUsersCsvBody.includes("workspace-secret"), false);

  const missingAdminUsersCsvSession = await requestJson<{ error: string }>(
    "/api/v1/admin/users.csv"
  );

  assert.equal(missingAdminUsersCsvSession.status, 401);
  assert.equal(missingAdminUsersCsvSession.body.error, "admin_session_missing");

  const invalidAdminUserStatus = await requestJson<{ error: string }>(
    "/api/v1/admin/users?status=unsupported",
    {
      headers: {
        authorization: `Bearer ${signIn.body.sessionToken}`
      }
    }
  );

  assert.equal(invalidAdminUserStatus.status, 400);
  assert.equal(invalidAdminUserStatus.body.error, "admin_user_status_invalid");

  const invalidAdminAccessStatus = await requestJson<{ error: string }>(
    "/api/v1/admin/users?accessStatus=unsupported",
    {
      headers: {
        authorization: `Bearer ${signIn.body.sessionToken}`
      }
    }
  );
  assert.equal(invalidAdminAccessStatus.status, 400);
  assert.equal(
    invalidAdminAccessStatus.body.error,
    "admin_access_status_invalid"
  );

  const invalidAdminPasswordChangeFilter = await requestJson<{ error: string }>(
    "/api/v1/admin/users?passwordChangeRequired=maybe",
    {
      headers: {
        authorization: `Bearer ${signIn.body.sessionToken}`
      }
    }
  );
  assert.equal(invalidAdminPasswordChangeFilter.status, 400);
  assert.equal(
    invalidAdminPasswordChangeFilter.body.error,
    "admin_password_change_required_filter_invalid"
  );

  const invalidAdminRole = await requestJson<{ error: string }>(
    "/api/v1/admin/users?role=unsupported",
    {
      headers: {
        authorization: `Bearer ${signIn.body.sessionToken}`
      }
    }
  );

  assert.equal(invalidAdminRole.status, 400);
  assert.equal(invalidAdminRole.body.error, "admin_role_invalid");

  const invalidAdminUserLimit = await requestJson<{ error: string }>(
    "/api/v1/admin/users?limit=0",
    {
      headers: {
        authorization: `Bearer ${signIn.body.sessionToken}`
      }
    }
  );

  assert.equal(invalidAdminUserLimit.status, 400);
  assert.equal(invalidAdminUserLimit.body.error, "admin_user_limit_invalid");

  const adminAuditEvents = await requestJson<{
    items: Array<{
      eventType: string;
      actorAdminUserId: string | null;
      subjectAdminUserId: string | null;
      summary: string;
      details: Record<string, unknown>;
    }>;
  }>("/api/v1/admin/audit-events", {
    headers: {
      authorization: `Bearer ${signIn.body.sessionToken}`
    }
  });

  assert.equal(adminAuditEvents.status, 200);
  const adminAuditEventTypes = new Set(
    adminAuditEvents.body.items.map(item => item.eventType)
  );
  assert.equal(adminAuditEventTypes.has("admin_user_bootstrapped"), true);
  assert.equal(adminAuditEventTypes.has("admin_sign_in_failed"), true);
  assert.equal(adminAuditEventTypes.has("admin_sign_in_succeeded"), true);
  assert.equal(adminAuditEventTypes.has("admin_session_revoked"), true);
  assert.equal(adminAuditEventTypes.has("admin_user_created"), true);
  assert.equal(adminAuditEventTypes.has("admin_role_assigned"), true);
  assert.equal(adminAuditEventTypes.has("admin_role_revoked"), true);
  assert.equal(adminAuditEventTypes.has("admin_password_reset"), true);
  assert.equal(adminAuditEventTypes.has("admin_password_changed"), true);
  assert.equal(adminAuditEventTypes.has("admin_user_updated"), true);
  assert.deepEqual(
    adminAuditEvents.body.items
      .filter(
        item =>
          item.eventType === "admin_session_revoked" &&
          [
            thirdSignIn.body.adminSession.adminSessionId,
            fourthSignIn.body.adminSession.adminSessionId
          ].includes(String(item.details["targetAdminSessionId"]))
      )
      .map(item => String(item.details["targetAdminSessionId"]))
      .sort(),
    [
      thirdSignIn.body.adminSession.adminSessionId,
      fourthSignIn.body.adminSession.adminSessionId
    ].sort()
  );
  assert.equal(
    adminAuditEvents.body.items.some(
      item =>
        item.eventType === "admin_user_updated" &&
        item.subjectAdminUserId === createdAdminUser.body.adminUser.adminUserId &&
        item.summary.includes("workspace.admin") &&
        item.details["revokedSessionCount"] === 1 &&
        Array.isArray(item.details["revokedSessionIds"]) &&
        item.details["revokedSessionIds"].includes(
          accessWindowRestoredSignIn.body.adminSession.adminSessionId
        )
    ),
    true
  );
  const adminCustomTextsUpdateAuditEvent = adminAuditEvents.body.items.find(
    item =>
      item.eventType === "admin_user_updated" &&
      item.subjectAdminUserId === createdAdminUser.body.adminUser.adminUserId &&
      item.details["previousCustomTextCount"] === 0 &&
      item.details["nextCustomTextCount"] === 3 &&
      Array.isArray(item.details["changedCustomTextKeys"]) &&
      item.details["changedCustomTextKeys"].length === 3
  );
  assert.ok(adminCustomTextsUpdateAuditEvent);
  assert.deepEqual(
    [
      ...(adminCustomTextsUpdateAuditEvent.details[
        "changedCustomTextKeys"
      ] as string[])
    ].sort(),
    ["empty_value", "gm_control_pause", "gm_headline"]
  );
  assert.equal(
    JSON.stringify(adminCustomTextsUpdateAuditEvent.details).includes(
      "Updated workspace headline"
    ),
    false
  );
  assert.equal(
    JSON.stringify(adminCustomTextsUpdateAuditEvent.details).includes(
      "Hold workspace tests"
    ),
    false
  );
  assert.equal(
    adminAuditEvents.body.items.some(
      item =>
        item.eventType === "admin_user_updated" &&
        item.subjectAdminUserId === createdAdminUser.body.adminUser.adminUserId &&
        item.details["previousValidFrom"] === null &&
        item.details["nextValidFrom"] === "2999-01-01T00:00:00.000Z" &&
        item.details["nextValidForMinutes"] === 45 &&
        item.details["revokedSessionCount"] === 1 &&
        Array.isArray(item.details["revokedSessionIds"]) &&
        item.details["revokedSessionIds"].includes(
          voluntaryPasswordSignIn.body.adminSession.adminSessionId
        )
    ),
    true
  );
  assert.equal(
    adminAuditEvents.body.items.some(
      item =>
        item.eventType === "admin_sign_in_failed" &&
        item.subjectAdminUserId === createdAdminUser.body.adminUser.adminUserId &&
        item.details["username"] === "workspace.admin" &&
        item.details["reason"] === "admin_user_not_active"
    ),
    true
  );
  assert.equal(JSON.stringify(adminAuditEvents.body).includes("workspace-secret"), false);

  const subjectAuditEvents = await requestJson<{
    items: Array<{ subjectAdminUserId: string | null }>;
  }>(
    `/api/v1/admin/audit-events?subjectAdminUserId=${createdAdminUser.body.adminUser.adminUserId}`,
    {
      headers: {
        authorization: `Bearer ${signIn.body.sessionToken}`
      }
    }
  );

  assert.equal(subjectAuditEvents.status, 200);
  assert.equal(subjectAuditEvents.body.items.length > 0, true);
  assert.equal(
    subjectAuditEvents.body.items.every(
      item => item.subjectAdminUserId === createdAdminUser.body.adminUser.adminUserId
    ),
    true
  );

  const limitedAuditEvents = await requestJson<{ items: unknown[] }>(
    "/api/v1/admin/audit-events?limit=1",
    {
      headers: {
        authorization: `Bearer ${signIn.body.sessionToken}`
      }
    }
  );

  assert.equal(limitedAuditEvents.status, 200);
  assert.equal(limitedAuditEvents.body.items.length, 1);

  const auditCsvResponse = await fetch(
    `${baseUrl}/api/v1/admin/audit-events.csv?eventType=admin_user_updated&subjectAdminUserId=${createdAdminUser.body.adminUser.adminUserId}&limit=1`,
    {
      headers: {
        authorization: `Bearer ${signIn.body.sessionToken}`,
        accept: "text/csv"
      }
    }
  );
  const auditCsvBody = await auditCsvResponse.text();

  assert.equal(auditCsvResponse.status, 200);
  assertSecurityHeaders(auditCsvResponse);
  assert.match(
    auditCsvResponse.headers.get("content-type") ?? "",
    /text\/csv/
  );
  assert.match(
    auditCsvResponse.headers.get("content-disposition") ?? "",
    /admin-audit-events\.csv/
  );
  assert.match(
    auditCsvBody,
    /^"adminAuditEventId","eventType","occurredAt","actorAdminUserId","subjectAdminUserId","summary","details"/
  );
  assert.match(auditCsvBody, /"admin_user_updated"/);
  assert.match(auditCsvBody, new RegExp(createdAdminUser.body.adminUser.adminUserId));
  assert.equal(auditCsvBody.includes("workspace-secret"), false);

  const missingAuditCsvSession = await requestJson<{ error: string }>(
    "/api/v1/admin/audit-events.csv"
  );

  assert.equal(missingAuditCsvSession.status, 401);
  assert.equal(missingAuditCsvSession.body.error, "admin_session_missing");

  const invalidAuditEventType = await requestJson<{ error: string }>(
    "/api/v1/admin/audit-events?eventType=unsupported",
    {
      headers: {
        authorization: `Bearer ${signIn.body.sessionToken}`
      }
    }
  );

  assert.equal(invalidAuditEventType.status, 400);
  assert.equal(
    invalidAuditEventType.body.error,
    "admin_audit_event_type_invalid"
  );

  const invalidAuditLimit = await requestJson<{ error: string }>(
    "/api/v1/admin/audit-events?limit=0",
    {
      headers: {
        authorization: `Bearer ${signIn.body.sessionToken}`
      }
    }
  );

  assert.equal(invalidAuditLimit.status, 400);
  assert.equal(invalidAuditLimit.body.error, "admin_audit_limit_invalid");

  const signOut = await requestJson<{
    adminSession: { adminSessionId: string; revokedAt: string | null };
  }>("/api/v1/admin/auth/sign-out", {
    method: "POST",
    headers: {
      authorization: `Bearer ${signIn.body.sessionToken}`
    }
  });

  assert.equal(signOut.status, 200);
  assert.equal(signOut.body.adminSession.adminSessionId, signIn.body.adminSession.adminSessionId);
  assert.equal(typeof signOut.body.adminSession.revokedAt, "string");

  const revokedSession = await requestJson<{ error: string }>(
    "/api/v1/admin/auth/current-session",
    {
      headers: {
        authorization: `Bearer ${signIn.body.sessionToken}`
      }
    }
  );

  assert.equal(revokedSession.status, 401);
  assert.equal(revokedSession.body.error, "admin_session_invalid");
}
