import { raceWithSmokeDeadline } from "./smoke-deadline.mjs";
import { loadOriginalVisualReference, assertOriginalVisualBrowser } from "./qualified-original-visuals.mjs";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { access, mkdir, mkdtemp, readdir, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";
import { createServerRequestFailureGate } from "./server-request-failure-gate.mjs";

// Source header link and settled tooltip, plus real authorized Starter entry.
// Own the API/SQLite. Never consume or reset the interactive participant DB.
const frontendRoot = resolve(process.env.UI_SMOKE_FRONTEND_ROOT || ".");
const browserRoot = join(frontendRoot, "dist/apps/web/browser");
await access(join(browserRoot, "index.html"));
const artifacts = process.env.UI_SMOKE_ARTIFACT_DIR ?
  resolve(process.env.UI_SMOKE_ARTIFACT_DIR, "original-header") : await mkdtemp(join(tmpdir(), "testcenter-original-header-"));
await mkdir(artifacts, { recursive: true });
process.stdout.write(`owned_artifacts=${artifacts}\n`);
const serverFailureGate = createServerRequestFailureGate();
const apiModule = pathToFileURL(resolve("apps/api/dist/apps/api/src/index.js")).href;
const server = spawn(process.execPath, ["--input-type=module", "-e", `
  import { createProductionApiServer } from ${JSON.stringify(apiModule)};
  const server = await createProductionApiServer();
  server.listen(0, "127.0.0.1", () => process.send({ port: server.address().port }));
  process.once("SIGTERM", () => server.close(() => process.exit(0)));
`], {
  cwd: frontendRoot,
  env: { ...process.env, PORT: "4310", FIRST_SLICE_STORE: "sqlite",
    FIRST_SLICE_SQLITE_FILE: join(artifacts, "store.sqlite"), FIRST_SLICE_BOOTSTRAP_DEMO: "true",
    FIRST_SLICE_OPERATOR_AUTH_REQUIRED: "true", FIRST_SLICE_PROOF_OF_WORK_SCOPES: "",
    FIRST_SLICE_XML_SCHEMA_PROFILE: "original-19", REQUIRE_LOGIN_PASSWORD: "false" },
  stdio: ["ignore", "pipe", "pipe", "ipc"]
});
serverFailureGate.observeStream(server.stdout);
serverFailureGate.observeStream(server.stderr);
const serverClosed = new Promise(done => server.once("close", done));
let browser;
const errors = [];
const metrics = {};
const reference = await loadOriginalVisualReference("original-header-logo");
assert.equal(reference.referenceRevision, "ee2ab9ab64bd91209ef8534bbe6005838024e46d");
const fixtures = {};
try {
  const port = await new Promise((done, reject) => {
    const timer = setTimeout(() => reject(new Error("Owned API startup timed out.")), 20_000);
    server.once("message", message => { clearTimeout(timer); done(message.port); });
    server.once("error", error => { clearTimeout(timer); reject(error); });
    server.once("exit", () => { clearTimeout(timer); reject(new Error("Owned API exited before ready.")); });
  });
  const baseUrl = `http://127.0.0.1:${port}`;
  let token;
  const api = async (path, body, method = body === undefined ? "GET" : "POST") => {
    const response = await fetch(`${baseUrl}${path}`, { method,
      headers: { ...(body === undefined ? {} : { "content-type": "application/json" }),
        ...(token ? { authorization: `Bearer ${token}` } : {}) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    assert.ok(response.ok, `${method} ${path}: ${response.status}`);
    return response.status === 204 ? null : response.json();
  };
  token = (await api("/api/v1/admin/auth/sign-in", {
    username: "demo-admin", password: "demo-admin-password"
  })).sessionToken;
  const xml = (root, schema, body) => `<${root} xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:noNamespaceSchemaLocation="https://w3id.org/iqb/spec/${schema}">${body}</${root}>`;
  const native = async (method, path, actor, body, expected = 200) => {
    const response = await fetch(baseUrl + path, { method,
      headers: { ...(actor ? { AuthToken: actor } : {}), ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    assert.equal(response.status, expected, method + " " + path);
    if (expected >= 400) return await response.text();
    return response.headers.get("content-type")?.includes("json") ? response.json() : response.text();
  };
  const entry = baseUrl + "/app/native-start/login";
  const entryName = page => page.getByRole("textbox", { name: "Anmeldename", exact: true });
  const entryPassword = page => page.getByLabel("Kennwort", { exact: true });
  const logoLink = page => page.getByRole("link", { name: "Gehe zur Startseite", exact: true });
  const login = async (page, actor) => {
    await entryName(page).fill(actor);
    const [response] = await Promise.all([
      page.waitForResponse(response => response.request().method() === "PUT" &&
        new URL(response.url()).pathname === "/session/login"),
      page.getByRole("button", { name: "Weiter", exact: true }).click()
    ]);
    assert.equal(response.status(), 200);
    const identity = await response.json();
    assert.equal(identity.loginName, actor);
    return identity;
  };
  const playerName = "owned-header-player-6.0.html";
  const playerMeta = { $schema: "https://raw.githubusercontent.com/verona-interfaces/metadata/master/verona-module-metadata.json",
    id: "owned-header-player", version: "6.0.4", specVersion: "6.0", metadataVersion: "2.0", type: "player",
    name: [{ lang: "de", value: "Owned header player" }], description: [{ lang: "de", value: "Owned header fixture" }] };
  for (const mode of ["run-hot-return", "run-demo", "run-review", "run-simulation"]) {
    const workspaceKey = `header-${mode}`, workspace = `/api/v1/tenants/demo-tenant/workspaces/${workspaceKey}`;
    const actor = `header-person-${mode}`, other = `header-other-${mode}`;
    await api("/api/v1/tenants/demo-tenant/workspaces", { workspaceKey, displayName: mode });
    const upload = (fileName, sourceDocument, mediaType = "application/xml") =>
      api(workspace + "/files", { fileName, sourceDocument, mediaType });
    await upload(playerName, `<script type="application/ld+json">${JSON.stringify(playerMeta)}</script><main>Owned header fixture</main>`, "text/html");
    await upload("unit.xml", xml("Unit", "unit-xml/17.6",
      '<Metadata><Id>HEADER.UNIT</Id><Label>Owned header unit</Label></Metadata><Definition player="owned-header-player@6.0.4">Owned header definition</Definition>'));
    for (const [index, label] of [[0, "Owner first"], [1, "Owner second"], [2, "Other first"], [3, "Other second"]]) {
      await upload(`booklet-${index}.xml`, xml("Booklet", "testcenter-booklet-xml/18.0",
        `<Metadata><Id>HEADER.BOOK.${index}</Id><Label>${label}</Label></Metadata><Units><Unit id="HEADER.UNIT" label="Owned header unit"/></Units>`));
    }
    const coded = mode === "run-hot-return" ? `<Login mode="${mode}" name="header-code"><Booklet codes="HeaderCode">HEADER.BOOK.0</Booklet></Login>` : "";
    await api(workspace + "/participant-roster", { rosterText: xml("Testtakers", "testcenter-testtaker-xml/18.0",
      `<Metadata/><Group id="header-${mode}" label="${mode}"><Login mode="${mode}" name="${actor}"><Booklet>HEADER.BOOK.0</Booklet><Booklet>HEADER.BOOK.1</Booklet></Login><Login mode="${mode}" name="${other}"><Booklet>HEADER.BOOK.2</Booklet><Booklet>HEADER.BOOK.3</Booklet></Login>${coded}</Group>`) });
    fixtures[mode] = { actor, other };
  }
  const headful = ["1", "true", "yes", "on"].includes(String(process.env.UI_SMOKE_HEADFUL || "").toLowerCase());
  browser = await chromium.launch({ headless: process.env.CI === "true" && !headful,
    ...(process.env.UI_SMOKE_BROWSER_CHANNEL ? { channel: process.env.UI_SMOKE_BROWSER_CHANNEL } : {}) });
  assertOriginalVisualBrowser(browser, reference);

  for (const theme of ["Primar", "Sekundar", "Erwachsene"]) {
    await api("/api/v1/admin/application-settings", { themeName: theme }, "PATCH");
    for (const [screen,width,height] of [["desktop",1280,720],["mobile",390,844],["toolbar-small",599,844],["toolbar-large",600,844]]) {
      const context = await browser.newContext({viewport:{width,height},locale:"de-DE"});
      const page = await context.newPage();
      page.on("pageerror", e=>errors.push(String(e)));
      await page.goto(entry, {waitUntil:"networkidle"});
      const logo = logoLink(page), name = entryName(page);
      await logo.waitFor(); await name.waitFor(); await page.evaluate(()=>document.fonts.ready);
      assert.equal(await logo.evaluate(e=>e.tagName),"A");
      assert.equal(await logo.getAttribute('aria-label'),"Gehe zur Startseite");
      assert.equal(await logo.locator('img').getAttribute('alt'),"Logo der Anwendung");
      const href=new URL(await logo.getAttribute('href'),baseUrl);
      assert.equal(href.pathname, "/app/native-start/login");
      assert.equal(href.search, "");
      await page.bringToFront();
      await logo.hover();
      const tooltip = page.locator('.mat-mdc-tooltip-surface');
      metrics[`${theme}-${screen}`]=await tooltip.evaluate(async element=>{
        const panel = element.closest(".mat-mdc-tooltip") ?? element;
        const animations = panel.getAnimations({ subtree: true })
          .filter(animation => animation.effect?.getComputedTiming().iterations !== Infinity);
        await Promise.all(animations.map(animation => animation.finished));
        if (!element.isConnected) throw new Error("The focused logo tooltip closed before measurement.");
        const b=element.getBoundingClientRect(),st=getComputedStyle(element);
        return {text:element.textContent.trim(),x:b.x,y:b.y,width:b.width,height:b.height,color:st.color,background:st.backgroundColor,font:st.font,lineHeight:st.lineHeight,padding:st.padding,borderRadius:st.borderRadius};
      });
      assert.deepEqual(metrics[`${theme}-${screen}`], reference.measurements[`${theme}-${screen}`]);
      await page.screenshot({path:join(artifacts,`${theme}-${screen}-tooltip.png`),fullPage:true});
      await page.mouse.move(0,height/2);await tooltip.waitFor({state:"hidden"});
      await name.fill(`owned-header-${theme}-${screen}`);
      await page.getByRole('button',{name:'Weiter',exact:true}).click();await entryPassword(page).waitFor();
      await entryPassword(page).fill('owned-password');
      await logo.focus();await page.keyboard.press('Enter');await page.waitForLoadState('networkidle');await name.waitFor();
      assert.equal(await name.inputValue(),"");assert.equal(await page.evaluate(()=>document.activeElement.tagName),"BODY");
      assert.equal(await entryPassword(page).count(),0);
      const persisted=await page.evaluate(()=>JSON.parse(localStorage.getItem('testcenter-rewrite-app-shell')||'{}'));
      assert.ok(!JSON.stringify(persisted).includes("owned-password"));
      await name.fill('owned-modified-reset');
      const [popup]=await Promise.all([context.waitForEvent('page'),logo.click({modifiers:['ControlOrMeta']})]);
      popup.on('pageerror',e=>errors.push(String(e)));
      for (const tab of [popup, page]) {
        await tab.waitForURL(entry, { waitUntil: "domcontentloaded" });
        const freshName = entryName(tab);
        await freshName.waitFor();
        assert.equal(await freshName.inputValue(), "");
      }
      await popup.close();await context.close();console.log(`original_header_login=${theme}/${screen}:passed`);
      const adminContext = await browser.newContext({ viewport: {width, height}, locale: "de-DE" });
      const adminPage = await adminContext.newPage(); adminPage.on("pageerror", error => errors.push(String(error)));
      await adminPage.goto(`${baseUrl}/app/ops?ui=original`, {waitUntil:"networkidle"});
      await adminPage.locator("#adminUsername").fill("owned-header-admin");
      await adminPage.locator("#adminPassword").fill("owned-admin-password");
      const adminLogo = adminPage.locator("#participantApplicationLogoButton");
      await adminLogo.focus(); await adminPage.keyboard.press("Enter");
      await adminPage.waitForLoadState("networkidle"); await entryName(adminPage).waitFor();
      assert.equal(await entryName(adminPage).inputValue(), "");
      await adminPage.goto(`${baseUrl}/app/ops?ui=original`, {waitUntil:"networkidle"});
      await adminPage.locator("#adminUsername").fill("owned-modified-admin");
      const adminDestination = new URL(await adminLogo.getAttribute("href"), baseUrl);
      assert.equal(adminDestination.origin, baseUrl);
      assert.equal(adminDestination.pathname, "/app/participant");
      adminDestination.pathname = "/app/native-start/dispatch";
      const [adminPopup] = await Promise.all([adminContext.waitForEvent("page"), adminLogo.click({modifiers:["ControlOrMeta"]})]);
      adminPopup.on("pageerror", error => errors.push(String(error)));
      for (const tab of [adminPopup, adminPage]) {
        await tab.waitForURL(adminDestination.href, { waitUntil: "domcontentloaded" });
        const freshName = entryName(tab);
        await freshName.waitFor();
        assert.equal(await freshName.inputValue(), "");
      }
      await adminContext.close(); console.log(`original_header_admin=${theme}/${screen}:passed`);
    }
  }
  // Hold a real response and the real cold notice module to cover the interval
  // between the newer Footer navigation starting and the old view retiring.
  const noticeChunks = [];
  for (const file of await readdir(browserRoot)) {
    if (/^chunk-.*\.js$/u.test(file) && (await readFile(join(browserRoot,file),"utf8")).includes("app-native-public-info-page")) {
      noticeChunks.push(file);
    }
  }
  assert.equal(noticeChunks.length, 1, "Expected one compiled native public notice module");
  const coded = await browser.newPage({ viewport: { width: 390, height: 844 }, locale: "de-DE", serviceWorkers: "block" });
  const logoutHeld = Promise.withResolvers(), releaseLogout = Promise.withResolvers();
  const noticeHeld = Promise.withResolvers(), releaseNotice = Promise.withResolvers();
  try {
    await coded.goto(entry);
    const partial = await login(coded, "header-code");
    await coded.locator("app-native-code-login").waitFor();
    await coded.getByRole("textbox", { name: "Code", exact: true }).fill("Unsubmitted");
    await coded.route(baseUrl + "/session", async route => {
      if (route.request().method() !== "DELETE") return route.continue();
      const owner = await route.request().headerValue("AuthToken");
      const response = await route.fetch();
      logoutHeld.resolve({ status: response.status(), sameOwner: owner === partial.token });
      await releaseLogout.promise;
      await route.fulfill({ response });
    });
    await coded.route(baseUrl + "/app/" + noticeChunks[0], async route => {
      noticeHeld.resolve();
      await releaseNotice.promise;
      await route.continue();
    });
    const logoutReply = coded.waitForResponse(response => response.request().method() === "DELETE" &&
      new URL(response.url()).pathname === "/session");
    void logoutReply.catch(() => undefined);
    await logoLink(coded).click();
    assert.deepEqual(await raceWithSmokeDeadline(logoutHeld.promise, 5000, () => {
      throw new Error("Logo did not revoke the partial code session");
    }), { status: 205, sameOwner: true });
    await entryName(coded).waitFor();
    assert.equal(await entryName(coded).inputValue(), "");
    assert.equal(await coded.locator("app-native-code-login").count(), 0);
    assert.equal(await coded.evaluate(() => localStorage.getItem("testcenter-native-monitor-session")), null);
    await coded.getByRole("link", { name: "Datenschutz", exact: true }).click();
    await raceWithSmokeDeadline(noticeHeld.promise, 5000, () => {
      throw new Error("Footer did not start lazy notice navigation");
    });
    releaseLogout.resolve();
    const reply = await logoutReply;
    assert.equal(reply.status(), 205);
    await reply.finished();
    await coded.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
    releaseNotice.resolve();
    await coded.waitForURL(baseUrl + "/app/native-info/privacy", { timeout: 5000 });
    await coded.getByRole("heading", { name: "Datenschutz", exact: true }).waitFor();
    const remaining = await native("GET", "/session", partial.token);
    assert.equal(remaining.loginName, partial.loginName);
    assert.ok(remaining.flags.includes("codeRequired"));
    assert.equal(remaining.claims.test, undefined);
    console.log("original_header_partial_code=reset-owned-session-and-retain-newer-footer-navigation:passed");
  } finally {
    releaseLogout.resolve();
    releaseNotice.resolve();
    await coded.close();
  }

  // A stale local form cannot erase credentials another tab has since established.
  const tabs = await browser.newContext();
  const stale = await tabs.newPage(), signed = await tabs.newPage();
  await stale.goto(entry);
  await entryName(stale).fill("owned-stale-header");
  await stale.getByRole("button", { name: "Weiter", exact: true }).click();
  await entryPassword(stale).waitFor();
  await signed.goto(entry);
  const signedActor = await login(signed, fixtures["run-hot-return"].actor);
  await signed.locator("app-native-starter tc-test-card").nth(1).waitFor();
  await logoLink(stale).focus();
  await stale.keyboard.press("Enter");
  await entryName(stale).waitFor();
  assert.equal(await entryName(stale).inputValue(), "");
  assert.equal(await signed.evaluate(() => localStorage.getItem("testcenter-native-monitor-session")), signedActor.token);
  assert.equal((await native("GET", "/session", signedActor.token)).loginName, signedActor.loginName);
  await tabs.close();
  console.log("original_header_other_tab_login=preserved:passed");

  // A real server-created login response can arrive after the form was reset.
  const cancelled = await browser.newPage();
  await cancelled.goto(entry);
  const issued = Promise.withResolvers(), release = Promise.withResolvers();
  await cancelled.route("**/session/login", async route => {
    const response = await route.fetch();
    issued.resolve(response.status());
    await release.promise;
    await route.fulfill({ response });
  });
  try {
    await entryName(cancelled).fill(fixtures["run-hot-return"].actor);
    await cancelled.getByRole("button", { name: "Weiter", exact: true }).click();
    assert.equal(await issued.promise, 200);
    await logoLink(cancelled).click();
    await cancelled.waitForFunction(() => document.querySelector('input[name="name"]')?.value === "");
    assert.equal(await entryName(cancelled).inputValue(), "");
    const retired = cancelled.waitForResponse(response => response.request().method() === "DELETE" &&
      new URL(response.url()).pathname === "/session");
    release.resolve();
    assert.equal((await retired).status(), 205);
    assert.equal(await cancelled.evaluate(() => localStorage.getItem("testcenter-native-monitor-session")), null);
    assert.equal(await cancelled.locator("app-native-starter").count(), 0);
  } finally {
    release.resolve();
    await cancelled.close();
  }
  console.log("original_header_late_login=retired:passed");

  for (const [mode, fixture] of Object.entries(fixtures)) {
    for (const hasRun of [false, true]) {
      const context = await browser.newContext({ viewport: { width:1280, height:720 }, locale:"de-DE" });
      const page = await context.newPage();
      page.on("pageerror", error => errors.push(String(error)));
      await page.goto(entry);
      const identity = await login(page, fixture.actor);
      const ownCards = page.locator("app-native-starter tc-test-card");
      await ownCards.nth(1).waitFor();
      assert.equal(await ownCards.count(), 2);
      const actor = identity.token;
      let activePath, before, journal;
      if (hasRun) {
        const testId = await native("PUT", "/test", actor, { bookletName: "HEADER.BOOK.0" }, 201);
        assert.match(testId, /^[1-9][0-9]*$/u);
        activePath = "/test/" + testId;
        await native("GET", activePath, actor);
        await native("PATCH", activePath + "/state", actor,
          [{ key: "CONTROLLER", content: "RUNNING", timeStamp: 10 },
            { key: "CURRENT_UNIT_ID", content: "HEADER.UNIT", timeStamp: 10 }]);
        await native("PATCH", activePath + "/unit/HEADER.UNIT/state", actor, { originalUnitId: "HEADER.UNIT", newState: [] });
        await native("PUT", activePath + "/unit/HEADER.UNIT/response", actor,
          { originalUnitId: "HEADER.UNIT", timeStamp: 10, dataParts: { owned: `Saved header answer ${mode}` }, responseType: "owned-header" }, 201);
        before = await native("GET", activePath + "/unit/HEADER.UNIT/alias/HEADER.UNIT", actor);
        assert.equal(before.dataParts.owned, `Saved header answer ${mode}`);
        journal = await page.evaluate(async ({ actor, testId }) => {
          const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(actor));
          const identity = Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, "0")).join("");
          const key = "testcenter-native-unit-journal:v1:" + identity + ":" + testId + ":" + crypto.randomUUID();
          const queuedAt = Date.now();
          const document = { version: 1, actor: identity, testId, revision: 1, entries: [{
            id: crypto.randomUUID(), kind: "response", originalUnitId: "HEADER.UNIT", unitAlias: "HEADER.UNIT", queuedAt, phase: "staged",
            payload: JSON.stringify({ originalUnitId: "HEADER.UNIT", timeStamp: queuedAt,
              dataParts: { owned: "Pending response from this tab" }, responseType: "owned-header" })
          }] };
          const ready = Promise.withResolvers(), lease = Promise.withResolvers();
          window.releaseOwnedHeaderJournal = lease.resolve;
          const value = JSON.stringify(document);
          void navigator.locks.request(key, async () => {
            localStorage.setItem(key, value);
            ready.resolve();
            await lease.promise;
          });
          await ready.promise;
          return { key, value };
        }, { actor, testId });
      }
      const beforeClaims = (await native("GET", "/session", actor)).claims.test;
      const logo = logoLink(page);
      const href = new URL(await logo.getAttribute("href"), baseUrl);
      assert.equal(href.pathname, "/app/native-start/starter");
      assert.equal(href.search, "");
      let popups = 0;
      context.on("page", () => popups++);
      const requests = [];
      const record = request => {
        const path = new URL(request.url()).pathname;
        if (/^\/(?:session|test)(?:\/|$)/u.test(path)) requests.push({ method: request.method(), path });
      };
      page.on("request", record);
      await logo.evaluate(element => element.addEventListener("click", event => setTimeout(() => {
        window.ownedHeaderClick = { defaultPrevented: event.defaultPrevented, trusted: event.isTrusted };
      }, 0), { once: true }));
      await logo.click({ modifiers: ["ControlOrMeta"] });
      await page.waitForFunction(() => window.ownedHeaderClick !== undefined);
      assert.deepEqual(await page.evaluate(() => window.ownedHeaderClick), { defaultPrevented: true, trusted: true });
      assert.equal(popups, 0);
      assert.deepEqual(requests.filter(request => request.method !== "GET"), []);

      const copy = await context.newPage();
      copy.on("pageerror", error => errors.push(String(error)));
      copy.on("request", record);
      await copy.goto(href.href, { waitUntil:"networkidle" });
      const copiedCards = copy.locator("app-native-starter tc-test-card");
      await copiedCards.nth(1).waitFor();
      assert.ok((await copiedCards.first().innerText()).includes("Owner first"));
      assert.equal(await copy.locator("iframe").count(), 0);
      assert.ok(requests.some(request => request.method === "GET" && request.path === "/session"));
      assert.deepEqual(requests.filter(request => request.method !== "GET"), []);
      assert.deepEqual((await native("GET", "/session", actor)).claims.test, beforeClaims);
      if (journal) {
        assert.equal(await copy.evaluate(key => localStorage.getItem(key), journal.key), journal.value);
        assert.deepEqual(await native("GET", activePath + "/unit/HEADER.UNIT/alias/HEADER.UNIT", actor), before);
      }
      await copy.close();

      const foreign = await browser.newPage({ viewport: { width:1280, height:720 }, locale:"de-DE" });
      foreign.on("pageerror", error => errors.push(String(error)));
      await foreign.goto(href.href, { waitUntil:"networkidle" });
      assert.equal(await foreign.locator("app-native-starter tc-test-card").count(), 0);
      assert.equal(await foreign.evaluate(async () => (await fetch("/session")).status), 401);
      const other = await login(foreign, fixture.other);
      assert.notEqual(other.token, actor);
      await foreign.goto(href.href, { waitUntil:"networkidle" });
      const foreignCards = foreign.locator("app-native-starter tc-test-card");
      await foreignCards.nth(1).waitFor();
      assert.ok((await foreignCards.first().innerText()).includes("Other first"));
      assert.equal(await foreign.getByText("Owner first", { exact: true }).count(), 0);
      if (activePath) await native("GET", activePath, other.token, undefined, 403);
      await foreign.close();
      if (journal) await page.evaluate(() => window.releaseOwnedHeaderJournal());
      await context.close();
      console.log(`original_header_readonly_starter=${mode}/${hasRun ? "running" : "fresh"}:passed`);
    }
  }
  assert.deepEqual(errors,[]);
  await writeFile(join(artifacts,'header-metrics.json'),JSON.stringify({metrics,errors},null,2));
} finally {
  await browser?.close();
  if (server.exitCode === null) {
    const stopped=new Promise(done=>server.once('exit',done));server.kill('SIGTERM');
    await raceWithSmokeDeadline(stopped,5000,()=>undefined);if(server.exitCode===null){server.kill('SIGKILL');await stopped;}
  }
  await serverClosed;
  console.log('owned_api=shutdown');
  serverFailureGate.assertHealthy();
}
