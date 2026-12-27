import assert from "node:assert/strict";
import { test } from "node:test";
import { loadShellModules, makeShell } from "./shell-runtime.mjs";

const shell = await loadShellModules(new URL("../apps/web/src/app/", import.meta.url));

test("stored shell fields include role and view changes without leaking passwords or new state properties", () => {
  const { host, args } = makeShell(shell);
  args.opsState.adminCreateRole = "system_check";
  args.opsState.adminPassword = "private-example";
  args.opsState.adminResetPassword = "private-example";
  args.runtimeState.participantPassword = "private-example";
  args.opsState.extraValue = "private-example";
  host.activeView = "ops";
  host.showRawDebug = true;
  host.unlisted = "private-example";
  const saved = shell.createPersistedShellState(host);
  assert.equal(shell.SHELL_STORAGE_KEY, "testcenter-rewrite-app-shell");
  assert.equal(saved.adminCreateRole, "system_check");
  assert.equal(saved.activeView, "ops");
  assert.equal(saved.showRawDebug, true);
  assert.doesNotMatch(JSON.stringify(saved), /private-example/);
  const reopened = makeShell(shell);
  shell.applyHydratedShellState(reopened.host, JSON.parse(JSON.stringify(saved)));
  assert.equal(reopened.args.opsState.adminCreateRole, "system_check");
  assert.equal(reopened.args.getActiveView(), "ops");
  assert.equal(reopened.args.getShowRawDebug(), true);
  assert.equal(reopened.args.opsState.adminPassword, "");
  assert.equal(reopened.args.runtimeState.participantPassword, "");
});

test("shell snapshots redact sensitive roster data while keeping ordinary documents", () => {
  const { host } = makeShell(shell);
  const document = "<assessment/>";
  for (const source of ['<Login pw="example"/>', '{"passwort":"example"}', "name,password,group"]) {
    host.sourceDocument = host.entryRosterText = source;
    const saved = shell.createPersistedShellState(host);
    assert.equal(saved.sourceDocument, "");
    assert.equal(saved.entryRosterText, "");
    assert.equal(host.entryRosterText, source);
  }
  host.sourceDocument = document;
  assert.equal(shell.createPersistedShellState(host).sourceDocument, document);
});

test("hydration supports legacy navigation, missing roles, visibility defaults and false values", () => {
  const { host, args } = makeShell(shell);
  const before = shell.createPersistedShellState(host);
  shell.applyHydratedShellState(host, {
    currentUnitKey: "legacy", adminCreateRole: null, adminCreateMonitorBookletVisibility: "hidden",
    adminRoleMonitorBookletVisibility: "unexpected", autoRefreshEnabled: false, autoRefreshSeconds: 0,
    adminUsername: 0, workspaceKey: true, sourcePackageId: { invalid: true }, adminPassword: "ignored"
  });
  assert.equal(host.monitorTargetUnitKey, "legacy");
  assert.equal(host.adminCreateRole, before.adminCreateRole);
  assert.equal(host.adminCreateMonitorBookletVisibility, "hidden");
  assert.equal(host.adminRoleMonitorBookletVisibility, "visible");
  assert.equal(host.autoRefreshEnabled, false);
  assert.equal(host.autoRefreshSeconds, 0);
  assert.equal(host.adminUsername, "0");
  assert.equal(host.workspaceKey, "true");
  assert.equal(host.sourcePackageId, before.sourcePackageId);
  assert.equal(args.opsState.adminPassword, "");
  shell.applyHydratedShellState(host, { currentUnitKey: "current", monitorTargetUnitKey: "chosen" });
  assert.equal(host.monitorTargetUnitKey, "chosen");
});

test("cleared session values remain cleared across independent shell instances", () => {
  const first = makeShell(shell);
  const next = makeShell(shell);
  first.host.adminSessionToken = "synthetic-session";
  first.host.adminCreateRole = "system_check";
  assert.equal(next.host.adminSessionToken, "");
  assert.equal(next.host.adminCreateRole, "workspace_admin");
  first.args.opsState.adminSessionToken = "";
  shell.applyHydratedShellState(next.host, shell.createPersistedShellState(first.host));
  assert.equal(next.args.opsState.adminSessionToken, "");
  next.host.adminCreateRole = "workspace_admin";
  assert.equal(first.args.opsState.adminCreateRole, "system_check");
});
