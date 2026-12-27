import assert from "node:assert/strict";
import { test } from "node:test";
import { loadWebModule } from "./test-web-module.mjs";

const roles = await loadWebModule(new URL("../apps/web/src/app/", import.meta.url), "admin-role-input");

test("administration role scope depends on tenant, workspace and group", () => {
  const valid = roles.isScopedAdminRoleInputComplete;
  assert.equal(valid("platform_admin", "", "", ""), true);
  assert.equal(valid("tenant_admin", "A", "", ""), true);
  assert.equal(valid("workspace_admin", "A", " ", ""), false);
  assert.equal(valid("study_monitor", "A", "B", ""), true);
  assert.equal(valid("group_monitor", "A", "B", " "), false);
  assert.equal(valid("group_monitor", "A", "B", "G"), true);
  assert.equal(roles.isMonitorRole("group_monitor"), true);
  assert.equal(roles.isMonitorRole("workspace_admin"), false);
  assert.equal(roles.describeAdminRoleTarget({
    adminRoleRole: "group_monitor", adminRoleAccessMode: "read", adminRoleTenantKey: " A ",
    adminRoleWorkspaceKey: " B ", adminRoleGroupKey: ""
  }), "group_monitor / read / A / B / missing group");
});

test("administration access windows allow the boundary and reject inverted dates or fractional minutes", () => {
  const valid = roles.isAdminAccessWindowValid;
  assert.equal(valid("2026-03-01", "2026-03-01", "5256000"), true);
  assert.equal(valid("2026-03-02", "2026-03-01", ""), false);
  assert.equal(valid("", "", "5256001"), false);
  assert.equal(valid("", "", "1.5"), false);
  assert.equal(valid("", "", ""), true);
});

test("a platform role can only be revoked for the matching user and assignment", () => {
  const ops = {
    adminUsersView: JSON.stringify({ items: [{
      adminUser: { adminUserId: "a" }, roleAssignments: [{ roleAssignmentId: "r", role: "platform_admin" }]
    }] }),
    adminRevokeTargetUserId: " a ",
    adminRevokeRoleAssignmentId: "r"
  };
  assert.equal(roles.revokesPlatformRole(ops), true);
  assert.equal(roles.revokesPlatformRole({ ...ops, adminRevokeTargetUserId: "b" }), false);
  assert.equal(roles.revokesPlatformRole({ ...ops, adminRevokeRoleAssignmentId: "s" }), false);
});
