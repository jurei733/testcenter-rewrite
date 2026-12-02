import assert from "node:assert/strict";
import { test } from "node:test";
import type { AdminAuditEvent } from "@testcenter-rewrite-app/domain";
import { scopedDelegatedAdminAuditEvent, type DelegatedAdminWorkspace } from "./delegated-admin-audit.js";

const scope: DelegatedAdminWorkspace = { tenantId: "tenant-a", workspaceId: "workspace-a", roles: ["system_check"] };
const assignment = { roleAssignmentId: "role-a", role: "system_check", accessMode: "read_only",
  tenantId: scope.tenantId, workspaceId: scope.workspaceId };
const event: AdminAuditEvent = { adminAuditEventId: "audit-a", eventType: "admin_role_assigned",
  actorAdminUserId: "operator", subjectAdminUserId: "account", occurredAt: "2026-01-02T03:04:05.000Z",
  summary: "A system check role was assigned.", details: { roleAssignment: assignment } };

test("delegated audit matches the stored role scope and target rather than actor visibility", () => {
  const scoped = (audit: AdminAuditEvent, subject = "account") => scopedDelegatedAdminAuditEvent(audit, scope, subject);
  assert.deepEqual(scoped(event), event);
  assert.equal(scoped(event, "operator"), undefined);
  assert.equal(scoped({ ...event, details: { roleAssignment: { ...assignment, workspaceId: "other-workspace" } } }), undefined);
  assert.equal(scoped({ ...event, details: { roleAssignment: { ...assignment, tenantId: "other-tenant" } } }), undefined);
  assert.equal(scoped({ ...event, details: { roleAssignment: { ...assignment, role: "workspace_admin" } } }), undefined);
  assert.equal(scoped({ ...event, eventType: "admin_sign_in_succeeded" }), undefined);
});

test("an exact native role event is safe and a mixed creation snapshot stays private", () => {
  const native: AdminAuditEvent = { ...event, eventType: "admin_role_revoked", details: { native: true,
    ...assignment, unscopedDetails: "private" } };
  assert.deepEqual(scopedDelegatedAdminAuditEvent(native, scope, "account")?.details, { roleAssignment: assignment });
  const created: AdminAuditEvent = { ...event, eventType: "admin_user_created", details: { roleAssignments: [assignment],
    unrelatedDetails: "private" } };
  assert.deepEqual(scopedDelegatedAdminAuditEvent(created, scope, "account")?.details, { roleAssignments: [assignment] });
  const mixed: AdminAuditEvent = { ...created, details: { roleAssignments: [assignment, { ...assignment, workspaceId: "workspace-b" }] } };
  assert.equal(scopedDelegatedAdminAuditEvent(mixed, scope, "account"), undefined);
});
