import assert from "node:assert/strict";
import test from "node:test";
import { adminPasswordPolicy } from "@testcenter-rewrite-app/contracts";
import { adminReader, adminStamp } from "./admin-access.fixture.js";
import { createAdminDirectory } from "./admin-directory.js";

const unexpected = (): never => assert.fail("Unexpected directory operation");

function fixture(platformAdmin: boolean) {
  const calls: string[] = [];
  const directory = createAdminDirectory({
    repository: {
      ...adminReader(calls, platformAdmin ? { role: "platform_admin", accessMode: "read_write" } : undefined),
      async getTenantByKey(key) { calls.push("tenant " + key); return null; },
      deleteAdminRoleAssignment: unexpected,
      deleteAdminUser: unexpected,
      getAdminUserByUsername: unexpected,
      getWorkspaceByScope: unexpected,
      getWorkspaceByWorkspaceKey: unexpected,
      listAdminAuditEvents: unexpected,
      listAdminSessions: unexpected,
      listAdminUsers: unexpected,
      saveAdminRoleAssignment: unexpected,
      saveAdminSession: unexpected,
      saveAdminUser: unexpected
    },
    now: () => adminStamp,
    idGenerator: unexpected,
    configuredAdminPasswordPolicy: adminPasswordPolicy,
    recordAdminAuditEvent: unexpected
  });
  return { calls, directory };
}

test("directory access requires a management role before any tenant filter is evaluated", async () => {
  const { calls, directory } = fixture(false);
  await assert.rejects(directory.listAdminUsers({ sessionToken: "token", tenantKey: "unknown" }),
    { statusCode: 403, errorCode: "admin_role_required" });
  assert.deepEqual(calls, ["session", "user", "roles"]);
});

test("unknown tenant filters stop the directory query before loading users", async () => {
  const { calls, directory } = fixture(true);
  assert.deepEqual(await directory.listAdminUsers({ sessionToken: "token", tenantKey: " unknown " }), []);
  assert.deepEqual(calls, ["session", "user", "roles", "tenant unknown"]);
});
