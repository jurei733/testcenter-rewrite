import { loadOriginalVisualReference, assertOriginalVisualBrowser, overlayOriginalVisuals } from "./qualified-original-visuals.mjs";
import { originalBrowserSource } from "./original-browser-reference.mjs";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { access, mkdir, mkdtemp, readFile, readdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";

// These fixtures own their API/database/address; no interactive test is reset.
const frontendRoot = resolve(process.env.UI_SMOKE_FRONTEND_ROOT || ".");
const noticeReference = await loadOriginalVisualReference("original-login-notices");
const readNotice = element => {
  const box = el => { const rect = el.getBoundingClientRect(), style = getComputedStyle(el);
    return { x: rect.x, y: rect.y, width: rect.width, height: rect.height, color: style.color,
      font: style.font, margin: style.margin, display: style.display }; };
  const host = box(element), icon = box(element.querySelector(".mat-icon"));
  icon.x -= host.x; icon.y -= host.y;
  host.x = host.y = 0;
  return { text: element.textContent.trim(), host, icon };
};
await access(join(frontendRoot, "dist/apps/web/browser/index.html"));
const artifacts = process.env.UI_SMOKE_ARTIFACT_DIR
  ? resolve(process.env.UI_SMOKE_ARTIFACT_DIR, "original-admin-login")
  : await mkdtemp(join(tmpdir(), "testcenter-original-admin-login-"));
await mkdir(artifacts, {recursive:true});
process.stdout.write(`owned_artifacts=${artifacts}\n`);
const proof = ["1", "true"].includes(String(process.env.UI_SMOKE_ADMIN_PROOF_OF_WORK));
const serverModule = pathToFileURL(resolve("apps/api/dist/apps/api/src/index.js")).href;
const server = spawn(process.execPath, ["--input-type=module", "-e", `
  import { createProductionApiServer } from ${JSON.stringify(serverModule)};
  const server = await createProductionApiServer();
  server.listen(0, '127.0.0.1', () => process.send({ port: server.address().port }));
  process.once('SIGTERM', () => server.close(() => process.exit(0)));
`], { cwd: frontendRoot, stdio: ["ignore", "ignore", "inherit", "ipc"], env: {
  ...process.env, APP_BUILD_SHA: "963c8ab1d37f170f394257aa07437dbd6d935295",
    PORT: "4310", FIRST_SLICE_STORE: "sqlite",
  FIRST_SLICE_SQLITE_FILE: join(artifacts, "store.sqlite"), FIRST_SLICE_BOOTSTRAP_DEMO: "true",
  FIRST_SLICE_OPERATOR_AUTH_REQUIRED: "true", FIRST_SLICE_PROOF_OF_WORK_SCOPES: proof ? "admin" : "",
  ...(proof ? { FIRST_SLICE_PROOF_OF_WORK_SECRET: "owned-original-admin-challenge-secret-not-production",
    FIRST_SLICE_PROOF_OF_WORK_MAX_NUMBER: "1000" } : {})
} });
let baseUrl, token, browser;
const password = "demo-admin-password";
const waitForOperatorStarter = async page => {
  await page.waitForURL(url => url.pathname === "/app/operator-start");
  await page.locator("app-original-operator-starter .cards[aria-busy=false]").waitFor();
};
const api = async (path, body, method = body === undefined ? "GET" : "POST") => {
  const response = await fetch(`${baseUrl}${path}`, { method, headers: {
    ...(body === undefined ? {} : { "content-type": "application/json" }),
    ...(token ? { authorization: `Bearer ${token}` } : {})
  }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  assert.ok(response.ok, `${method} ${path}: ${response.status}`); return response.json();
};
try {
  const port = await new Promise((done, reject) => {
    const timeout = setTimeout(() => reject(Error("Owned API readiness timeout.")), 20_000);
    server.once("error", error => { clearTimeout(timeout); reject(error); });
    server.once("exit", () => { clearTimeout(timeout); reject(Error("Owned API exited.")); });
    server.once("message", message => { clearTimeout(timeout); assert.ok(Number.isInteger(message.port)); done(message.port); });
  });
  baseUrl = `http://127.0.0.1:${port}`;
  assert.equal((await fetch(`${baseUrl}/readyz`)).status, 200);
  const credentials = { username: "demo-admin", password };
  if (proof) {
    // Setup only. Browser logins below solve their own real server challenges,
    // never receive this setup token or a pre-authenticated localStorage fixture.
    const challenge = await api("/api/v1/system/proof-of-work/challenges", { scope: "admin", credentials });
    let number;
    for (let candidate = 0; candidate <= challenge.maxNumber; candidate++) {
      if (createHash("sha256").update(challenge.salt + candidate).digest("hex") === challenge.challenge) { number = candidate; break; }
    }
    assert.notEqual(number, undefined); credentials.proofOfWork = { admin: { token: challenge.token, number } };
  }
  token = (await api("/api/v1/admin/auth/sign-in", credentials)).sessionToken;
  const headful = ["1", "true", "yes", "on"].includes(String(process.env.UI_SMOKE_HEADFUL || "").toLowerCase());
  const headless = process.env.CI === "true" && !headful;
  browser = await chromium.launch({ headless,
    ...(process.env.UI_SMOKE_BROWSER_CHANNEL ? { channel: process.env.UI_SMOKE_BROWSER_CHANNEL } : {}),
    args: ["--host-resolver-rules=MAP testcenter-proof.insecure 127.0.0.1"] });
  assertOriginalVisualBrowser(browser, noticeReference);
  // The pinned Original rounds its normal line height differently in the
  // measured macOS headless renderers. Keep the headed and Linux references.
  const macHeadless = noticeReference.macArm64HeadlessHttpsAdmin;
  const useMacHeadless = headless && process.platform === "darwin" && process.arch === "arm64" &&
    macHeadless.browserVersions.includes(browser.version());
  if (useMacHeadless) assert.equal(macHeadless.referenceCommit, originalBrowserSource.commit);
  let browserChallenges = 0;
  for (const theme of ["Primar", "Sekundar", "Erwachsene"]) {
    const { applicationSettings } = await api("/api/v1/admin/application-settings", { themeName: theme }, "PATCH");
    const loginTitle = `${applicationSettings.appTitle} | Anmelden`;
    for (const mode of ["original", "rewrite"]) {
      for (const [screen, width, height] of [["desktop", 1280, 720], ["mobile", 390, 844]]) {
        const context = await browser.newContext({ viewport: { width, height }, serviceWorkers: "block" });
        const page = await context.newPage(), credentialRequests = [];
        await page.bringToFront();
        page.on("request", request => {
          if (request.method() === "POST" && ["/api/v1/admin/auth/sign-in", "/api/v1/system/proof-of-work/challenges"].includes(new URL(request.url()).pathname)) credentialRequests.push(request);
        });
        const insecureUrl = new URL(`/app/ops?ui=${mode}&returnUrl=%2Fworkspace`, baseUrl);
        insecureUrl.hostname = "testcenter-proof.insecure";
        await page.goto(insecureUrl.href, { waitUntil: "networkidle" });
        assert.equal(await page.evaluate(() => window.isSecureContext), false, "Use a real insecure origin, not a mocked security flag.");
        await page.locator("#adminUsername").fill("demo-admin"); await page.locator("#adminPassword").fill(password);
        const submit = page.locator("#adminSignInButton"), notice = page.locator('[data-cy="login-insecure-context"]');
        if (proof) {
          await notice.waitFor(); assert.equal(await notice.innerText(), "Die Anmeldung ist nur über eine verschlüsselte Verbindung (HTTPS) möglich. Bitte wenden Sie sich an den Betreiber dieses Servers.");
          if (mode === "original") {
            const source = noticeReference.measurements[`${theme}-${screen}`].httpsAdmin;
            const expected = useMacHeadless ? overlayOriginalVisuals(source, macHeadless.measurements) : source;
            await page.evaluate(() => document.fonts.ready);
            const actual = await notice.evaluate(readNotice);
            if (screen === "mobile") {
              assert.equal(actual.host.font, expected.host.font);
              assert.equal(actual.icon.color, expected.icon.color);
              assert.deepEqual([actual.icon.width, actual.icon.height], [24, 24]);
              assert.ok(await notice.evaluate(element => {
                const text = document.createRange();
                text.selectNodeContents(element.querySelector(".vertical-align-middle > span:last-child"));
                const lines = [...text.getClientRects()];
                return lines.length > 0 && lines.every(rect =>
                  rect.left >= 0 && rect.right <= innerWidth && rect.top >= 0 && rect.bottom <= innerHeight);
              }), "All lines of the HTTPS warning must fit the mobile viewport.");
            } else {
              assert.deepEqual(actual, expected);
            }
          }
          assert.equal(await submit.isDisabled(), true);
          await page.locator("#adminPassword").press("Enter");
          await page.locator("form").evaluate(form => form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
          assert.equal(credentialRequests.length, 0, "Disabled and direct form submissions must send neither credentials nor challenges.");
          assert.equal(await submit.isDisabled(), true);
        } else {
          assert.equal(await notice.count(), 0); assert.equal(await submit.isDisabled(), false);
          const authenticated = page.waitForResponse(response => new URL(response.url()).pathname === "/api/v1/admin/auth/sign-in" && response.ok());
          await submit.click(); assert.equal((await authenticated).status(), 200);
          await waitForOperatorStarter(page); assert.equal(credentialRequests.length, 1);
        }
        await page.bringToFront();
        await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
        const captureName = `${theme}-${screen}-${mode}-insecure-${proof ? "blocked" : "inactive"}`;
        try {
          await page.screenshot({ path: join(artifacts, `${captureName}.png`), fullPage: false });
        } catch (error) {
          const packet = await page.evaluate(() => ({ url:location.pathname, ready:document.readyState,
            visibility:document.visibilityState, focus:document.hasFocus(),
            viewport:{width:innerWidth,height:innerHeight,visual:visualViewport?.toJSON?.() ??
              {width:visualViewport?.width,height:visualViewport?.height,scale:visualViewport?.scale,pageTop:visualViewport?.pageTop}},
            root:document.querySelector("app-root")?.getBoundingClientRect().toJSON(),
            workspace:document.querySelector("app-original-operator-starter")?.getBoundingClientRect().toJSON(),
            animations:document.getAnimations().map(a=>({pending:a.pending,state:a.playState,timing:a.effect?.getComputedTiming()}))
          }));
          await writeFile(join(artifacts, `${captureName}-capture-failure.json`), JSON.stringify({error:String(error),...packet},null,2));
          console.error(`admin_capture_failure=${JSON.stringify(packet)}`);
          throw error;
        }
        await context.close();
        process.stdout.write(`insecure_admin_entry=${theme}/${screen}/${mode}/${proof ? "blocked-no-request" : "inactive-authorized"}:passed\n`);
      }
    }
    for (const [screen, width, height] of [["desktop", 1280, 720], ["mobile", 390, 844], ["toolbar-small", 599, 844], ["toolbar-large", 600, 844]]) {
      const context = await browser.newContext({ viewport: { width, height } });
      const page = await context.newPage(); const errors = [], signIns = [];
      await page.bringToFront();
      page.on("pageerror", error => errors.push(String(error)));
      page.on("console", message => { if (message.type() === "error" && /TypeError|ReferenceError|SyntaxError|NG\d{4}/u.test(message.text())) errors.push(message.text()); });
      page.on("response", response => {
        const path = new URL(response.url()).pathname;
        if (path === "/api/v1/admin/auth/sign-in" && response.request().method() === "POST") signIns.push(response);
        if (path === "/api/v1/system/proof-of-work/challenges" && response.ok()) browserChallenges++;
      });
      await page.goto(`${baseUrl}/app/ops?ui=original&returnUrl=%2Fworkspace`, { waitUntil: "networkidle" });
      const root = page.locator("#originalAdminLogin"); await root.waitFor();
      assert.equal(await page.title(), loginTitle, "The native admin login claims its browser tab title.");
      await page.getByText("Version Rewrite (963c8ab1d37f)", { exact: true }).waitFor();
      await page.evaluate(() => document.fonts.ready);
      const geometry = await root.evaluate(element => {
        const b = element.getBoundingClientRect(), card = element.querySelector("mat-card");
        const footerElement = document.querySelector("#originalApplicationFooter");
        const footer = footerElement.getBoundingClientRect();
        const withinFooter = box => box.width > 0 && box.left >= 0 && box.right <= innerWidth &&
          box.top >= footer.top && box.bottom <= footer.bottom;
        const links = Array.from(footerElement.querySelectorAll("nav a"));
        const footerLinksReachable = links.length === 3 && links.every(link => {
          const box = link.getBoundingClientRect();
          return withinFooter(box) &&
            link.contains(document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2));
        });
        const scroller = element.closest(".home-stage"), border = getComputedStyle(scroller);
        const horizontalScrollbarHeight = scroller.offsetHeight - scroller.clientHeight -
          parseFloat(border.borderTopWidth) - parseFloat(border.borderBottomWidth);
        const versionText = document.createRange();
        versionText.selectNodeContents(footerElement.querySelector(".version-label"));
        const cardBox = card.getBoundingClientRect();
        return { width: b.width, height: b.height, horizontalScrollbarHeight, footer: [footer.y, footer.height],
          footerVersionVisible: withinFooter(versionText.getBoundingClientRect()), footerLinksReachable,
          header: document.querySelector("#participantApplicationHeader").getBoundingClientRect().height,
          cardWidth: cardBox.width, cardFits: cardBox.left >= 0 && cardBox.right <= innerWidth,
          cardColor: getComputedStyle(card).backgroundColor,
          heading: element.querySelector("mat-card-title").textContent.trim(),
          extraHero: Boolean(document.querySelector(".hero")), extraNavigation: Boolean(document.querySelector(".view-nav")),
          passwordSuffix: Boolean(element.querySelector(".mat-mdc-form-field-icon-suffix")) };
      });
      assert.equal(geometry.height, height - (width < 600 ? 56 : 64) - geometry.footer[1] - 14 - geometry.horizontalScrollbarHeight);
      assert.ok(Math.abs(geometry.width - width * .98) <= 1 / 64);
      assert.equal(geometry.footer[0] + geometry.footer[1], height, "The footer ends at the viewport bottom");
      assert.ok(geometry.footerVersionVisible, "The complete build identifier fits inside the footer");
      assert.ok(geometry.footerLinksReachable, "All three footer links fit and are reachable by pointer");
      if (width === 390) {
        assert.ok(geometry.footer[1] > 56, "The long build identifier and footer links wrap on a narrow screen");
      } else {
        assert.deepEqual(geometry.footer, [height - 56, 56]);
      }
      assert.equal(geometry.header, width < 600 ? 56 : 64);
      assert.equal(geometry.cardFits, true);
      if (screen !== "mobile") assert.equal(geometry.cardWidth, 400);
      assert.equal(geometry.cardColor, "rgb(255, 255, 255)");
      assert.equal(geometry.heading, "Admin-Bereich");
      assert.equal(geometry.extraHero, false); assert.equal(geometry.extraNavigation, false); assert.equal(geometry.passwordSuffix, false);
      const name = page.locator("#adminUsername"), pw = page.locator("#adminPassword"), submit = page.locator("#adminSignInButton");
      await name.fill("ab"); await pw.fill("owned-wrong-password"); assert.equal(await submit.isDisabled(), true);
      assert.equal(signIns.length, 0); await name.fill(`unknown-${theme}-${screen}`);
      await pw.evaluate(input => input.dispatchEvent(new KeyboardEvent("keyup", { key: "A", modifierCapsLock: true, bubbles: true })));
      await page.getByText("Feststelltaste ist aktiviert!", { exact: true }).waitFor();
      await pw.evaluate(input => input.dispatchEvent(new KeyboardEvent("keyup", { key: "B", bubbles: true })));
      await page.getByText("Feststelltaste ist aktiviert!", { exact: true }).waitFor({ state: "detached" });
      await submit.click(); await page.locator('[data-cy="login-problem:400"]').waitFor();
      assert.equal(signIns.length, 1); assert.equal(signIns[0].status(), 401);
      assert.equal(await name.inputValue(), ""); assert.equal(await pw.inputValue(), "");
      assert.equal(await submit.isDisabled(), true);
      assert.equal(await page.title(), loginTitle, "Invalid credentials leave the admin login title active.");
      await page.bringToFront();
      await page.screenshot({ path: join(artifacts, `${theme}-${screen}-wrong.png`) });
      await name.fill("demo-admin"); await pw.fill(password);
      const pending = (() => { let resolve; const promise = new Promise(done => { resolve = done; }); return { promise, resolve }; })();
      let reached;
      const acknowledged = new Promise(done => { reached = done; });
      await page.route("**/api/v1/admin/auth/sign-in", async route => {
        const response = await route.fetch(); reached(response); await pending.promise; await route.fulfill({ response });
      });
      await submit.click(); assert.equal((await acknowledged).status(), 200);
      assert.equal(await submit.isDisabled(), true); assert.equal(await pw.getAttribute("readonly"), "");
      // Enter on the readonly field still reaches ngSubmit: the controller,
      // not just a disabled mouse target, must reject that duplicate.
      await pw.press("Enter"); assert.equal(signIns.length, 1);
      pending.resolve(); await waitForOperatorStarter(page);
      assert.equal(signIns.length, 2);
      const identity = await signIns[1].json(); assert.equal(identity.adminUser.username, "demo-admin"); assert.ok(identity.sessionToken);
      await page.locator("#originalAdminLogin").waitFor({ state: "detached" });
      assert.equal(await page.title(), applicationSettings.appTitle, "The operator starter no longer carries the admin login subtitle.");
      assert.equal(await page.evaluate(secret => Object.keys(localStorage).some(key => localStorage.getItem(key)?.includes(secret)), password), false);
      assert.deepEqual(errors, []); await context.close();
      process.stdout.write(`original_admin_login=${theme}/${screen}:passed\n`);
    }
  }
  const infoContext = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const infoPage = await infoContext.newPage();
  const adminEntry = `${baseUrl}/app/ops?ui=original&returnUrl=%2Fworkspace`;
  await infoPage.goto(adminEntry, { waitUntil: "networkidle" });
  for (const [label, path, heading] of [
    ["Barrierefreiheit", "accessibility", "Barrierefreiheit"],
    ["Datenschutz", "privacy", "Datenschutz"],
    ["Impressum", "legal-notice", "Rechtliches"],
  ]) {
    const link = infoPage.locator("#originalApplicationFooter").getByRole("link", { name: label, exact: true });
    await link.click();
    await infoPage.waitForURL(`${baseUrl}/app/native-info/${path}`);
    await infoPage.getByRole("heading", { name: heading, exact: true }).waitFor();
    await infoPage.goBack();
    await infoPage.waitForURL(adminEntry);
    await infoPage.locator("#originalAdminLogin").waitFor();
  }
  await infoContext.close();
  process.stdout.write("original_admin_login=mobile-public-info-links:passed\n");
  for (const [name, window, expectedCode, copy] of [
    ["scheduled", { validFrom: new Date(Date.now() + 86_400_000).toISOString() }, 401, "Anmeldung abgelehnt. Anmeldedaten sind noch nicht freigeben."],
    ["expired", { validTo: new Date(Date.now() - 86_400_000).toISOString() }, 410, "Anmeldedaten sind abgelaufen"]
  ]) {
    await api("/api/v1/admin/users", { username: `owned.${name}`, password: "owned-window-password", ...window,
      roleAssignments: [{ role: "workspace_admin", tenantKey: "demo-tenant", workspaceKey: "demo-workspace" }] });
    const context = await browser.newContext(), page = await context.newPage();
    await page.goto(`${baseUrl}/app/ops?ui=original`, { waitUntil: "networkidle" });
    await page.locator("#adminUsername").fill(`owned.${name}`); await page.locator("#adminPassword").fill("owned-window-password");
    await page.locator("#adminSignInButton").click();
    await page.locator(`[data-cy="login-problem:${expectedCode}"]`).filter({ hasText: copy }).waitFor();
    assert.equal(await page.locator("#adminPassword").inputValue(), "");
    await page.locator('[data-cy="login-testtaker-form"]').click();
    await page.waitForURL(url => url.pathname === "/app/native-start");
    await page.locator("app-native-participant-entry").getByRole("heading", { name: "Anmeldenamen eingeben" }).waitFor();
    await context.close();
    process.stdout.write(`original_admin_window=${name}:passed\n`);
  }
  const browserRoot = join(frontendRoot, "dist/apps/web/browser");
  const blankContext = await browser.newContext(), blankPage = await blankContext.newPage();
  await blankPage.goto(`${baseUrl}/app/ops?ui=original`, { waitUntil: "networkidle" });
  await blankPage.locator("#adminUsername").fill("   "); await blankPage.locator("#adminPassword").fill("owned-wrong-password");
  await blankPage.locator("#adminSignInButton").click();
  await blankPage.locator('[data-cy="login-problem:400"]').filter({ hasText: "Anmeldedaten sind nicht gültig." }).waitFor();
  assert.equal(await blankPage.locator("#adminPassword").inputValue(), "");
  await blankContext.close(); process.stdout.write("original_admin_login=blank-normalized-name-rejected:passed\n");
  // A real acknowledged session is not a failed login merely because the
  // following asset list is unavailable. The original return URL must survive.
  const assetContext = await browser.newContext(), assetPage = await assetContext.newPage();
  let assetReads = 0;
  await assetPage.route("**/api/v1/admin/application-assets", route => {
    assetReads++; return route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ error: "owned_asset_read_failed", message: "Owned read failure after authentication" }) });
  });
  await assetPage.goto(`${baseUrl}/app/ops?ui=original&returnUrl=%2Fworkspace`, { waitUntil: "networkidle" });
  await assetPage.locator("#adminUsername").fill("demo-admin"); await assetPage.locator("#adminPassword").fill(password);
  const authenticated = assetPage.waitForResponse(response => new URL(response.url()).pathname === "/api/v1/admin/auth/sign-in" && response.ok());
  await assetPage.locator("#adminSignInButton").click(); const acknowledgedIdentity = await (await authenticated).json();
  await waitForOperatorStarter(assetPage);
  assert.ok(assetReads > 0); assert.ok(acknowledgedIdentity.sessionToken);
  const retained = await fetch(`${baseUrl}/api/v1/admin/auth/current-session`, { headers: { authorization: `Bearer ${acknowledgedIdentity.sessionToken}` } });
  assert.equal(retained.status, 200);
  await assetContext.close(); process.stdout.write("original_admin_login=acknowledged-session-after-failed-asset-read:passed\n");
  const chunks = (await readdir(browserRoot)).filter(name => /^chunk-.*\.js$/u.test(name));
  // The parent template also mentions the element tag. Abort only the actual
  // component definition, not an arbitrary first filename/parent route chunk.
  const componentChunks = (await Promise.all(chunks.map(async name => ({ name,
    contains: /selectors:\s*\[\[\s*"app-original-admin-login"\s*\]\]/u.test(await readFile(join(browserRoot, name), "utf8"))
  })))).filter(candidate => candidate.contains);
  assert.equal(componentChunks.length, 1, "Original administrator renderer must have one actual lazy definition.");
  const componentChunk = componentChunks[0];
  const fallbackContext = await browser.newContext({ serviceWorkers: "block" });
  const fallback = await fallbackContext.newPage(); let blocked = 0, requests = 0;
  fallback.on("request", request => { if (new URL(request.url()).pathname === "/api/v1/admin/auth/sign-in") requests++; });
  await fallback.route(`**/${componentChunk.name}`, route => { blocked++; return route.abort("failed"); });
  await fallback.goto(`${baseUrl}/app/ops?ui=original`, { waitUntil: "networkidle" });
  await fallback.getByRole("alert").filter({ hasText: "Die Anmeldung konnte nicht geladen werden." }).waitFor();
  assert.equal(await fallback.locator("#adminSignInButton").count(), 0);
  assert.ok(blocked > 0); assert.equal(requests, 0); await fallbackContext.close();
  if (proof) assert.ok(browserChallenges >= 24, "Every browser credential attempt must solve its own admin challenge.");
  process.stdout.write(`original_admin_login=failed-chunk-visible-error; browser_challenges=${browserChallenges}\n`);
} finally {
  await browser?.close().catch(() => undefined);
  if (server.exitCode === null) {
    const stopped = new Promise(done => server.once("exit", done)); server.kill("SIGTERM");
    await Promise.race([stopped, delay(5_000)]); if (server.exitCode === null) { server.kill("SIGKILL"); await stopped; }
  }
  process.stdout.write("owned_api=shutdown\n");
}
