import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { spawn } from "node:child_process";
import { access, mkdir, mkdtemp, readdir, readFile, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { chromium } from "playwright";
import { bindNativeSmokeServerOwner, stopNativeSmokeServer } from "./native-monitor-smoke-io.mjs";
import { waitForMaterialDialog } from "./material-dialog-ready.mjs";
import { runOriginalAdminDeletionSmoke } from "./original-admin-deletion-smoke.mjs";
import { raceWithSmokeDeadline } from "./smoke-deadline.mjs";

// Real API, owned disposable database, no private interactive-session writes.
const frontendRoot = resolve(process.env.UI_SMOKE_FRONTEND_ROOT || ".");
await access(join(frontendRoot, "dist/apps/web/browser/index.html"));
const root = await mkdtemp(join(tmpdir(), "testcenter-deletion-confirmation-"));
const artifacts = process.env.UI_SMOKE_ARTIFACT_DIR ? resolve(process.env.UI_SMOKE_ARTIFACT_DIR, "deletion-confirmation") : root;
await mkdir(artifacts, { recursive: true });
console.log(`owned_artifacts=${artifacts}`);
const serverModule = pathToFileURL(resolve("apps/api/dist/apps/api/src/index.js")).href;
const ownerModule = new URL("./native-monitor-smoke-io.mjs", import.meta.url).href;
const server = spawn(process.execPath, ["--input-type=module", "-e", `
  import { createProductionApiServer } from ${JSON.stringify(serverModule)};
  import { bindNativeSmokeServerOwner } from ${JSON.stringify(ownerModule)};
  const server = await createProductionApiServer();
  bindNativeSmokeServerOwner(server);
  server.listen(0, "127.0.0.1", () => process.send({ port: server.address().port }));
`], {
  cwd: frontendRoot,
  env: { ...process.env, PORT: "4310", FIRST_SLICE_STORE: "sqlite",
    FIRST_SLICE_SQLITE_FILE: join(root, "store.sqlite"), FIRST_SLICE_BOOTSTRAP_DEMO: "true",
    FIRST_SLICE_OPERATOR_AUTH_REQUIRED: "true", FIRST_SLICE_PROOF_OF_WORK_SCOPES: "" },
  stdio: ["ignore", "ignore", "inherit", "ipc"]
});
let browser, token, baseUrl, nativeIndex;
const password = "demo-admin-password", wrongPassword = "owned-wrong-confirmation-password";
const results = [];
const api = async (path, body, method = body === undefined ? "GET" : "POST", session = token) => {
  const response = await fetch(`${baseUrl}${path}`, { method,
    headers: { ...(body === undefined ? {} : { "content-type": "application/json" }),
      ...(session ? { authorization: `Bearer ${session}` } : {}) }, signal: AbortSignal.timeout(15000),
    ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  assert.ok(response.ok, `${method} ${path}: ${response.status}`);
  return response.json();
};
const nativeDirectory = async path => {
  const response = await fetch(baseUrl + path, { headers: { AuthToken: token }, signal: AbortSignal.timeout(15000) });
  assert.equal(response.status, 200);
  return response.json();
};
async function signIn(page, username, secret) {
  page.setDefaultTimeout(15000);
  await page.goto(`${baseUrl}/app/ops?ui=original`, { waitUntil: "domcontentloaded" });
  await page.locator("#adminUsername").fill(username);
  await page.locator("#adminPassword").fill(secret);
  const signed = page.waitForResponse(response => response.request().method() === "POST" && new URL(response.url()).pathname === "/api/v1/admin/auth/sign-in");
  void signed.catch(() => {});
  await page.locator("#adminSignInButton").click();
  const reply = await signed;
  assert.equal(reply.status(), 200);
  await page.waitForURL(url => url.pathname === "/app/operator-start");
  return (await reply.json()).sessionToken;
}
async function runWorkspaceDeletion({ page, workspaceId, workspaceLabel, workspacePath, sources, screen, browserToken, deletions }) {
  const surface = page.locator('#originalSystemAdministration[aria-busy="false"]');
  await surface.waitFor();
  const workspaces = page.locator('[data-cy="superadmin-tabs:workspaces"]');
  await workspaces.focus();
  await workspaces.press("Enter");
  await page.waitForURL(url => url.pathname === "/app/ops" && url.searchParams.get("adminSection") === "workspaces");
  const trigger = page.locator('[data-cy="delete-workspace"]');
  await trigger.waitFor();
  assert.equal(await trigger.isDisabled(), true);
  const row = page.locator(`[data-workspace-id="${workspaceId}"]`);
  await row.getByText(workspaceLabel, { exact: true }).waitFor();
  await row.press("Enter");
  await trigger.and(page.locator(":enabled")).waitFor();

  const backdrop = page.locator("#globalConfirmationBackdrop");
  const secret = page.locator("#globalConfirmationPasswordInput");
  const submit = page.locator("#globalConfirmationConfirmButton");
  const cancel = page.locator("#globalConfirmationCancelButton");
  const open = async () => {
    await trigger.press("Enter");
    await waitForMaterialDialog(page);
    await page.waitForFunction(() => document.activeElement?.id === "globalConfirmationPasswordInput");
    assert.equal(await secret.inputValue(), "");
  };
  const restored = () => page.waitForFunction(() => document.activeElement?.getAttribute("data-cy") === "delete-workspace");
  const attempts = deletions.length;
  await open();
  await page.getByRole("heading", { name: "Löschen von Arbeitsbereichen", exact: true }).waitFor();
  await page.getByText(`Arbeitsbereich "${workspaceLabel}" löschen?`, { exact: true }).waitFor();
  assert.equal((await submit.textContent()).trim(), "Arbeitsbereich(e) löschen");
  assert.equal(await page.locator(".original-password-confirmation-dialog .mat-mdc-dialog-surface").evaluate(element => getComputedStyle(element).backgroundColor), "rgb(255, 255, 255)");
  assert.equal(await secret.getAttribute("type"), "password");
  assert.equal(await submit.isDisabled(), true);
  await secret.fill("123456");
  assert.equal(await submit.isDisabled(), true);
  await secret.fill("1234567");
  assert.equal(await submit.isEnabled(), true);
  await page.keyboard.press("Shift+Tab");
  await page.waitForFunction(() => document.activeElement?.id === "globalConfirmationCancelButton");
  await page.keyboard.press("Tab");
  await page.waitForFunction(() => document.activeElement?.id === "globalConfirmationPasswordInput");
  await page.keyboard.press("Escape");
  await backdrop.waitFor({ state: "detached" });
  await restored();

  await open();
  await cancel.click();
  await backdrop.waitFor({ state: "detached" });
  await restored();
  assert.equal(deletions.length, attempts, "Cancel never issues a DELETE.");
  assert.deepEqual((await api(`${workspacePath}/source-packages`)).items, sources.items);

  await open();
  await secret.fill(wrongPassword);
  await submit.click();
  const passwordError = page.getByText("Falsches Kennwort.", { exact: true });
  await passwordError.waitFor();
  await page.waitForFunction(() => document.activeElement?.id === "globalConfirmationConfirmButton");
  assert.equal(deletions.length, attempts + 1);
  assert.equal(deletions.at(-1).status(), 403);
  assert.deepEqual((await api(`${workspacePath}/source-packages`)).items, sources.items);
  await secret.fill(password);
  await passwordError.waitFor({ state: "detached" });
  await page.screenshot({ path: join(artifacts, `original-${screen}-workspace-confirmation.png`) });

  const directoryPath = url => url.pathname === "/workspaces";
  let release, started, readFaults = 0;
  const pending = new Promise(done => { release = done; });
  const held = new Promise(done => { started = done; });
  await page.route(directoryPath, async route => {
    if (screen === "desktop" && route.request().method() === "DELETE") {
      const response = await route.fetch();
      started();
      await pending;
      await route.fulfill({ response });
    } else if (screen === "mobile" && route.request().method() === "GET" && readFaults === 0) {
      readFaults++;
      await route.fulfill({ status: 503, body: "Owned refresh fault" });
    } else await route.continue();
  });
  try {
    await submit.click();
    if (screen === "desktop") {
      await raceWithSmokeDeadline(held, 10000, () => { throw Error("Pending native workspace DELETE was not observed."); });
      await page.locator("#globalConfirmationPasswordInput[readonly]").waitFor();
      assert.equal(await submit.isDisabled(), true);
      assert.equal(await cancel.isDisabled(), true);
      await secret.press("Enter");
      await page.keyboard.press("Escape");
      await page.locator(".cdk-overlay-backdrop").click({ position: { x: 1, y: 1 } });
      assert.equal(await backdrop.count(), 1, "Pending deletion cannot close or submit twice.");
    }
  } finally { release(); }
  await backdrop.waitFor({ state: "detached" });
  await row.waitFor({ state: "detached" });
  assert.equal(await trigger.isDisabled(), true);
  if (screen === "mobile") {
    await page.locator("#originalAdministrationError").getByText(/Liste konnte nicht neu geladen werden/u).waitFor();
    assert.equal(readFaults, 1);
  }
  await page.unroute(directoryPath);
  await page.reload({ waitUntil: "domcontentloaded" });
  await surface.waitFor();
  await trigger.waitFor();
  assert.equal(await row.count(), 0);
  assert.equal(await backdrop.count(), 0);
  assert.equal(await page.locator("#originalAdministrationError").count(), 0);
  const requests = [];
  for (const response of deletions.slice(attempts)) {
    const request = response.request();
    assert.equal(await request.headerValue("AuthToken"), browserToken);
    assert.equal(await request.headerValue("Authorization"), null);
    requests.push({ path: new URL(response.url()).pathname, status: response.status(), ids: request.postDataJSON().ws });
  }
  assert.deepEqual(requests, [
    { path: "/workspaces", status: 403, ids: [workspaceId] }, { path: "/workspaces", status: 200, ids: [workspaceId] }
  ]);
  const deleted = await fetch(baseUrl + workspacePath, { headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(15000) });
  assert.equal(deleted.status, 404);
  assert.equal((await nativeDirectory("/workspaces")).some(item => String(item.id) === workspaceId), false);
  return { workspaceRequests: requests, refreshFaults: readFaults, pendingDialogChecked: screen === "desktop" };
}
try {
  const port = await new Promise((done, reject) => {
    const timeout = setTimeout(() => reject(Error("Owned deletion API did not become ready.")), 20_000);
    server.once("error", error => { clearTimeout(timeout); reject(error); });
    server.once("exit", () => { clearTimeout(timeout); reject(Error("Owned deletion API exited before readiness.")); });
    server.once("message", message => {
      clearTimeout(timeout);
      if (!Number.isInteger(message?.port) || message.port < 1) reject(Error("Invalid owned deletion API address."));
      else done(message.port);
    });
  });
  baseUrl = `http://127.0.0.1:${port}`;
  assert.equal((await fetch(`${baseUrl}/readyz`)).status, 200);
  token = (await api("/api/v1/admin/auth/sign-in", { username: "demo-admin", password })).sessionToken;
  nativeIndex = new DatabaseSync(join(root, "store.sqlite"), {readOnly:true});
  nativeIndex.exec("PRAGMA busy_timeout=5000");
  const nativeAdminId = async id => {
    await nativeDirectory("/users");
    // Read this disposable database's actual native index; labels and UUID
    // casts cannot establish a native account identity.
    const statement = nativeIndex.prepare('SELECT admin_number FROM original_admin_numbers WHERE admin_user_id=?');
    statement.setReadBigInts(true);
    const row = statement.get(id);assert.ok(row,'Owned account must have a persisted native ID.');
    return String(row.admin_number);
  };
  const headful = ["1", "true", "yes", "on"].includes(String(process.env.UI_SMOKE_HEADFUL || "").toLowerCase());
  browser = await chromium.launch({ headless: process.env.CI === "true" && !headful,
    ...process.env.UI_SMOKE_BROWSER_CHANNEL?{channel:process.env.UI_SMOKE_BROWSER_CHANNEL}:{} });
  for (const [screen, width, height] of [["desktop", 1280, 720], ["mobile", 390, 844]]) {
    const workspaceKey = `delete-original-${screen}`;
    const workspaceLabel = `Owned ${screen} deletion workspace`;
    const workspacePath = `/api/v1/tenants/demo-tenant/workspaces/${workspaceKey}`;
    const { workspace } = await api("/api/v1/tenants/demo-tenant/workspaces", { workspaceKey, displayName: workspaceLabel });
    const nativeWorkspaces = await nativeDirectory("/workspaces");
    const matches = nativeWorkspaces.filter(row => row.name === workspaceLabel);
    assert.equal(matches.length, 1);
    const workspaceId = String(matches[0].id);
    assert.match(workspaceId, /^[1-9][0-9]*$/u);
    await api(`${workspacePath}/source-packages`, {
      fileName: "owned-delete-fixture.txt", mediaType: "text/plain", sourceDocument: "Retain until successful step-up"
    });
    const sources = await api(`${workspacePath}/source-packages`);
    assert.equal(sources.items.length, 1);
    const role = { role: "workspace_admin", tenantKey: "demo-tenant", workspaceKey };
    const users = [];
    for (const number of [1, 2]) users.push(await api("/api/v1/admin/users", {
      username: `delete.original.${screen}.${number}`, password: "owned-victim-password", roleAssignments: [role]
    }));
    const readerUsername = `delete.original.${screen}.reader`;
    const readerInitialPassword = "Owned-deletion-reader-initial-9!";
    const readerPassword = "Owned-deletion-reader-changed-9!";
    const reader = await api("/api/v1/admin/users", {
      username: readerUsername, password: readerInitialPassword, roleAssignments: [{ ...role, accessMode: "read_only" }]
    });
    assert.ok(reader.roleAssignments.some(assignment => assignment.workspaceId === workspace.workspaceId && assignment.accessMode === "read_only"));
    const first = await api("/api/v1/admin/auth/sign-in", { username: readerUsername, password: readerInitialPassword });
    await api("/api/v1/admin/auth/password", { password: readerPassword }, "POST", first.sessionToken);

    const context = await browser.newContext({ viewport: { width, height } });
    const page = await context.newPage();
    const errors = [], deletions = [];
    page.on("pageerror", error => errors.push(String(error)));
    page.on("console", message => {
      if (message.type() === "error" && /TypeError|ReferenceError|SyntaxError|NG\d{4}/u.test(message.text())) errors.push(message.text());
    });
    page.on("response", response => { if (response.request().method() === "DELETE") deletions.push(response); });
    try {
      const browserToken = await signIn(page, "demo-admin", password);
      await page.locator('[data-cy="goto-superadmin-settings"]').click();
      const nativeUserIds = [];
      for (const user of users) nativeUserIds.push(await nativeAdminId(user.adminUser.adminUserId));
      await runOriginalAdminDeletionSmoke({ page, users, nativeUserIds, api, password, wrongPassword, screen, deletions });
      const userRequests = deletions.map(response => ({
        path: new URL(response.url()).pathname, status: response.status(), ids: response.request().postDataJSON().u
      }));
      for (const response of deletions) assert.equal(await response.request().headerValue("AuthToken"), browserToken);

      const readerContext = await browser.newContext({ viewport: { width, height } });
      try {
        const readerPage = await readerContext.newPage();
        const readerToken = await signIn(readerPage, readerUsername, readerPassword);
        assert.equal(await readerPage.locator('[data-cy="goto-superadmin-settings"]').count(), 0);
        await readerPage.locator(`[data-cy="workspace-card-${workspaceLabel}"] button`).click();
        await readerPage.locator('#originalWorkspaceFiles[aria-busy="false"]').waitFor();
        assert.equal(new URL(readerPage.url()).pathname, `/app/admin/${workspaceId}/files`);
        await readerPage.getByRole("heading", { name: `Verwaltung "${workspaceLabel}" (RO)` }).waitFor();
        const denied = await fetch(`${baseUrl}/workspaces`, {
          method: "DELETE", headers: { AuthToken: readerToken, "Content-Type": "application/json" },
          body: JSON.stringify({ ws: [workspaceId], p: readerPassword }), signal: AbortSignal.timeout(15000)
        });
        assert.equal(denied.status, 403);
        assert.equal(await denied.text(), "Only SuperAdmins can do that!");
        assert.deepEqual((await api(`${workspacePath}/source-packages`)).items, sources.items);
      } finally { await readerContext.close(); }

      await page.locator('[data-cy="goto-superadmin-settings"]').click();
      const result = await runWorkspaceDeletion({
        page, workspaceId, workspaceLabel, workspacePath, sources, screen, browserToken, deletions
      });
      const directory = await api("/api/v1/admin/users?limit=100");
      const retainedReader = directory.items.find(item => item.adminUser.adminUserId === reader.adminUser.adminUserId);
      assert.ok(retainedReader, "Deleting the workspace must retain its former administrator.");
      assert.ok(retainedReader.roleAssignments.every(assignment => assignment.workspaceId !== workspace.workspaceId));
      const audit = await api("/api/v1/admin/audit-events?limit=100");
      const workspaceEvents = audit.items.filter(event => event.eventType === "workspace_deleted" && event.details.workspaceId === workspace.workspaceId);
      assert.equal(workspaceEvents.length, 1);
      assert.equal(workspaceEvents[0].details.native, true);
      assert.equal(workspaceEvents[0].details.workspaceNumber, workspaceId);
      assert.equal(JSON.stringify(audit).includes(wrongPassword), false);
      assert.equal(JSON.stringify(audit).includes("confirmationPassword"), false);
      assert.equal(await page.evaluate(secret => Object.keys(localStorage).some(key => localStorage.getItem(key)?.includes(secret)), wrongPassword), false);
      assert.equal(await page.evaluate(() => Object.keys(localStorage).some(key => localStorage.getItem(key)?.includes("confirmationPassword"))), false);
      assert.deepEqual(errors, []);
      results.push({ screen, workspaceId, readOnlyNativeFilesAndDeletionDenied: true, userRequests, ...result });
      console.log(`deletion_confirmation=original-${screen}:passed`);
    } catch (error) {
      await page.screenshot({ path: join(artifacts, `original-${screen}-failure.png`) }).catch(() => {});
      throw error;
    } finally { await context.close(); }
  }
  // A failed lazy Original renderer may not strand the confirmation, issue a
  // DELETE, lose the selection or surface an unhandled chunk-load rejection.
  const frontendDirectory = join(frontendRoot, "dist/apps/web/browser");
  let originalRendererChunk;
  for (const name of await readdir(frontendDirectory)) {
    if (/^chunk-.*\.js$/u.test(name) && (await readFile(join(frontendDirectory, name), "utf8")).includes("app-original-password-confirmation-dialog")) {
      originalRendererChunk = name; break;
    }
  }
  assert.ok(originalRendererChunk, "Find the actual built Original renderer for the fault-injection gate.");
  const fallbackUser = await api("/api/v1/admin/users", { username: "owned.chunk-fallback", password: "owned-victim-password",
    roleAssignments: [{ role: "workspace_admin", tenantKey: "demo-tenant", workspaceKey: "demo-workspace" }] });
  // This gate targets a failed network module, not a module already supplied
  // by the offline worker. Page routing cannot intercept worker-owned fetches.
  const fallbackContext = await browser.newContext({ serviceWorkers: "block" }); const fallbackPage = await fallbackContext.newPage();
  const fallbackErrors = [], fallbackDeletes = [];
  fallbackPage.on("pageerror", error => fallbackErrors.push(String(error)));
  fallbackPage.on("response", response => { if (response.request().method() === "DELETE") fallbackDeletes.push(response); });
  let blockedChunks = 0;
  await fallbackPage.route(`**/app/${originalRendererChunk}`, async route => { blockedChunks++; await route.abort("failed"); });
  await signIn(fallbackPage, "demo-admin", password);
  await fallbackPage.locator('[data-cy="goto-superadmin-settings"]').click();
  await fallbackPage.locator('#originalSystemAdministration[aria-busy="false"]').waitFor();
  await fallbackPage.locator('[data-admin-id="' + await nativeAdminId(fallbackUser.adminUser.adminUserId) + '"]').click();
  await fallbackPage.locator('[data-cy="delete-user"]').click();
  await fallbackPage.waitForFunction(() => document.activeElement?.id === "globalConfirmationPasswordInput");
  try { await fallbackPage.locator("#globalConfirmationConfirmButton").filter({ hasText: "Administrator:in löschen" }).waitFor(); }
  catch (error) {
    console.log(JSON.stringify({ originalRendererChunk, blockedChunks, fallbackErrors, currentDialog: await fallbackPage.locator("#globalConfirmationBackdrop").innerText() }));
    await fallbackPage.screenshot({ path: join(artifacts, "original-renderer-fallback-failure.png") }); throw error;
  }
  assert.ok(blockedChunks > 0); assert.equal(await fallbackPage.locator(".original-password-confirmation-dialog").count(), 0);
  await fallbackPage.locator("#globalConfirmationPasswordInput").fill(password);
  await fallbackPage.locator("#globalConfirmationCancelButton").click();
  await fallbackPage.locator("#globalConfirmationBackdrop").waitFor({ state: "detached" });
  assert.equal(fallbackDeletes.length, 0); assert.deepEqual(fallbackErrors, []);
  assert.ok((await api("/api/v1/admin/users?limit=100")).items.some(item => item.adminUser.adminUserId === fallbackUser.adminUser.adminUserId));
  assert.equal(await fallbackPage.locator('[data-cy="delete-user"]').isEnabled(), true);
  await fallbackContext.close(); console.log("deletion_confirmation=original-renderer-chunk-fallback:passed");
  await writeFile(join(artifacts, "results.json"), JSON.stringify({
    verified: true, scenarios: results, originalRendererChunkFallback: { blockedChunks, deletions: fallbackDeletes.length }
  }, null, 2));
} finally {
  nativeIndex?.close();
  await browser?.close();
  await stopNativeSmokeServer(server);
}
