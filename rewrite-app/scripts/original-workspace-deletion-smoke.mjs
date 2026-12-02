import assert from "node:assert/strict";
import { join } from "node:path";
import { waitForMaterialDialog } from "./material-dialog-ready.mjs";
import { raceWithSmokeDeadline } from "./smoke-deadline.mjs";

export async function signInNativeAdmin(page, baseUrl, username, secret) {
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
export async function runWorkspaceDeletion({ page, workspaceId, workspaceLabel, screen, browserToken, deletions,
  password, wrongPassword, artifacts, assertWorkspaceRetained, assertWorkspaceDeleted }) {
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
  await assertWorkspaceRetained();

  await open();
  await secret.fill(wrongPassword);
  await submit.click();
  const passwordError = page.getByText("Falsches Kennwort.", { exact: true });
  await passwordError.waitFor();
  await page.waitForFunction(() => document.activeElement?.id === "globalConfirmationConfirmButton");
  assert.equal(deletions.length, attempts + 1);
  assert.equal(deletions.at(-1).status(), 403);
  await assertWorkspaceRetained();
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
  await assertWorkspaceDeleted();
  return { workspaceRequests: requests, refreshFaults: readFaults, pendingDialogChecked: screen === "desktop" };
}
