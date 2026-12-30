import assert from "node:assert/strict";
import test from "node:test";
import { adminPasswordPolicy } from "@testcenter-rewrite-app/contracts";
import type { AdminAuditEvent, AdminSession } from "@testcenter-rewrite-app/domain";
import { adminReader, adminStamp, adminUserId } from "./admin-access.fixture.js";
import { createAdminAudit } from "./admin-audit.js";
import { createAdminAuth } from "./admin-auth.js";

const unexpected = (): never => assert.fail("Unexpected directory or credentials operation");

function fixture() {
  const calls: string[] = [];
  const events: AdminAuditEvent[] = [];
  let stamp = Date.parse(adminStamp);
  const dependencies = {
    now: () => new Date(stamp++).toISOString(),
    idGenerator: () => "audit-1",
    repository: {
      ...adminReader(calls, { role: "platform_admin", accessMode: "read_write" }),
      async saveAdminSession(session: AdminSession) { calls.push("revoke " + session.revokedAt); },
      async saveAdminAuditEvent(event: AdminAuditEvent) { calls.push("audit"); events.push(event); },
      getAdminLoginAttempt: unexpected,
      getTenantByKey: unexpected,
      getWorkspaceByScope: unexpected,
      listAdminIdentities: unexpected,
      listAdminSessions: unexpected,
      listAdminUsers: unexpected,
      listTenants: unexpected,
      listWorkspacesByTenantId: unexpected,
      recordAdminLoginFailure: unexpected,
      saveAdminRoleAssignment: unexpected,
      saveAdminUser: unexpected
    }
  };
  const auth = createAdminAuth({
    ...dependencies,
    ...createAdminAudit(dependencies),
    configuredAdminPasswordPolicy: adminPasswordPolicy,
    adminLoginMaxFailures: 3,
    adminLoginFailureWindowMs: 60000,
    adminSessionTtlMs: 3600000
  });
  return { calls, auth, events };
}

test("platform admins have no delegated choices and do not load tenant lists", async () => {
  const { calls, auth } = fixture();
  const session = await auth.getCurrentSession({
    sessionToken: "token", includeDelegatedWorkspaces: true, includeDelegatedTenants: true
  });
  assert.deepEqual(session.delegatedWorkspaceChoices, []);
  assert.deepEqual(session.delegatedTenantChoices, []);
  assert.deepEqual(calls, ["session", "user", "roles"]);
});

test("sign-out revokes the active session before recording the audit event on the shared clock", async () => {
  const { calls, auth, events } = fixture();
  const session = await auth.signOut({ sessionToken: "token" });
  assert.equal(session.revokedAt, "2026-03-01T10:00:00.001Z");
  assert.deepEqual(calls, ["session", "user", "roles", "revoke " + session.revokedAt, "audit"]);
  assert.deepEqual(events, [{
    adminAuditEventId: "audit-1", eventType: "admin_sign_out", actorAdminUserId: adminUserId,
    subjectAdminUserId: adminUserId, occurredAt: "2026-03-01T10:00:00.002Z",
    summary: "Admin 'admin' signed out.", details: { username: "admin", adminSessionId: "session" }
  }]);
});
