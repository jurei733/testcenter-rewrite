import { raceWithSmokeDeadline } from "./smoke-deadline.mjs";
import { nativeFixtureXml } from "./native-participant-browser-fixture.mjs";
import { prepareMixedStarterReference, starterReferenceBooklet, uploadStarterReferenceBooklets } from "./native-starter-reference-fixture.mjs";
import { loadOriginalVisualReference, assertOriginalVisualBrowser } from "./qualified-original-visuals.mjs";
import { waitForStarterScrollReadiness } from "./starter-scroll-ready.mjs";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { access, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";

// Source geometry: IQB Testcenter c35cff81 starter/test-card and styles.css.
// Own the API/SQLite. Never consume or reset the interactive participant DB.
const frontendRoot = resolve(process.env.UI_SMOKE_FRONTEND_ROOT || ".");
await access(join(frontendRoot, "dist/apps/web/browser/index.html"));
const artifacts = await mkdtemp(join(tmpdir(), "testcenter-original-participant-starter-"));
process.stdout.write(`owned_artifacts=${artifacts}\n`);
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
  stdio: ["ignore", "ignore", "inherit", "ipc"]
});
let browser;
const errors = [];
const metrics = {};
const toastMetrics = {};
const toastReference = await loadOriginalVisualReference("original-starter-review-toasts");
assert.equal(toastReference.referenceRevision,"ee2ab9ab64bd91209ef8534bbe6005838024e46d");
assert.equal(Object.keys(toastReference.states).length,18);
const closeEnough = (actual, expected, name) =>
  assert.ok(Math.abs(actual - expected) <= 1 / 32, `${name}: ${actual} != ${expected}`);
const labels = ["Alpha Booklet", "Beta Booklet", "Gamma Booklet"];
const actionTexts = {
  booklet_starterStartTestButtonLabel: "Los geht’s",
  booklet_starterContinueTestButtonLabel: "Jetzt fortsetzen",
  booklet_starterLockedTestButtonLabel: "Teil abgeschlossen"
};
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
  const operatorToken = token;
  const fixtures = {};
  const continuingAnswer = "Owned exact continuing starter answer Ω  ";
  const native = async (method, path, status, actor, body) => {
    const response = await fetch(baseUrl + path, { method, headers: {
      ...(actor ? { AuthToken: actor } : {}),
      ...(body === undefined ? {} : { "Content-Type": "application/json" })
    }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    const text = await response.text();
    assert.equal(response.status, status, `${method} ${path}: ${text.slice(0, 360)}`);
    return text;
  };
  for (const state of ["fresh", "mixed", "long", "review"]) {
    const workspaceKey = `original-starter-${state}`;
    const names = state === "long" ? [
      "Eine längere Bezeichnung mit mehreren Worten, die die verfügbare Breite der Original-Karte überschreitet und vollständig umbricht.",
      `UntrennbaresTestheft${"a".repeat(140)}`, labels[2]
    ] : labels;
    await api("/api/v1/tenants/demo-tenant/workspaces", { workspaceKey, displayName: `Starter ${state}` });
    const workspace = `/api/v1/tenants/demo-tenant/workspaces/${workspaceKey}`;
    await uploadStarterReferenceBooklets(api, workspace, names);
    const texts = state === "mixed" ? actionTexts : {};
    const loginName = workspaceKey;
    await api(`${workspace}/participant-roster`, {
      rosterText: nativeFixtureXml("Testtakers", "testcenter-testtaker-xml/18.0",
        "<Metadata/>" + (Object.keys(texts).length ? `<CustomTexts>${Object.entries(texts).map(([key, value]) =>
          `<CustomText key="${key}">${value}</CustomText>`).join("")}</CustomTexts>` : "") +
        `<Group id="reference" label="Reference"><Login mode="${state === "review" ? "run-review" : "run-hot-return"}" name="${loginName}">` +
        names.map((_, index) => `<Booklet>${starterReferenceBooklet(index)}</Booklet>`).join("") +
        "</Login></Group>")
    });
    fixtures[state] = { loginName, names };
    if (state === "mixed") {
      await prepareMixedStarterReference(baseUrl, loginName);
      const identity = JSON.parse(await native("PUT", "/session/login", 200, "", { name: loginName, password: "" }));
      const firstRun = await native("PUT", "/test", 201, identity.token, { bookletName: starterReferenceBooklet(0) });
      assert.match(firstRun, /^[1-9][0-9]*$/u);
      const unitPath = `/test/${firstRun}/unit/REFERENCE-UNIT`;
      await native("GET", unitPath + "/alias/REFERENCE-UNIT", 200, identity.token);
      await native("PATCH", unitPath + "/state", 200, identity.token, { originalUnitId: "REFERENCE-UNIT", newState: [] });
      await native("PUT", unitPath + "/response", 201, identity.token,
        { originalUnitId: "REFERENCE-UNIT", timeStamp: 10, dataParts: { owned: continuingAnswer }, responseType: "owned" });
      Object.assign(fixtures[state], { firstRun, unitPath });
    }
  }
  const headful = ["1", "true", "yes", "on"].includes(String(process.env.UI_SMOKE_HEADFUL || "").toLowerCase());
  browser = await chromium.launch({ headless: process.env.CI === "true" && !headful });
  assertOriginalVisualBrowser(browser, toastReference);
  for (const theme of ["Primar", "Sekundar", "Erwachsene"]) {
    await api("/api/v1/admin/application-settings", { themeName: theme }, "PATCH");
    for (const [state, fixture] of Object.entries(fixtures)) {
      for (const [screen, width, height] of [
        ["desktop", 1280, 720], ["mobile", 390, 844], ["toolbar-small", 599, 844], ["toolbar-large", 600, 844]
      ]) {
        const context = await browser.newContext({ viewport: { width, height }, locale: "de-DE" });
        const page = await context.newPage();
        page.on("pageerror", error => errors.push(String(error)));
        await page.goto(baseUrl + "/app/native-start/login");
        await page.getByLabel("Anmeldename", { exact: true }).fill(fixture.loginName);
        const signedIn = page.waitForResponse(response =>
          new URL(response.url()).pathname === "/session/login" && response.request().method() === "PUT");
        await page.getByRole("button", { name: "Weiter", exact: true }).click();
        const identityResponse = await signedIn;
        assert.equal(identityResponse.status(), 200);
        const identity = await identityResponse.json();
        assert.equal(identity.loginName, fixture.loginName);
        assert.ok(identity.token);
        assert.notEqual(identity.token, operatorToken);
        const root = page.locator("app-native-starter");
        await root.locator("mat-card").first().waitFor();
        await page.locator("[data-cy=account-button]").waitFor();
        await page.evaluate(() => document.fonts.ready);
        const id = `${theme}-${state}-${screen}`;
        const scrollReadiness = await waitForStarterScrollReadiness(page, "app-native-starter");
        const geometry = await root.evaluate(element => {
          const rect = node => {
            const box = node.getBoundingClientRect();
            return { x: box.x, y: box.y, width: box.width, height: box.height };
          };
          const intro = element.querySelector(".intro");
          const cards = [...element.querySelectorAll("mat-card")];
          const stage = element.closest(".native-login-outlet");
          const review = element.querySelector("[data-cy=review-download]");
          const scroll = element.querySelector(".scroll-button");
          return {
            root: rect(element), intro: rect(intro), introGap: getComputedStyle(intro).gap,
            companion: rect(intro.querySelector(".companion-image")),
            introParagraphs: [...intro.querySelectorAll("p")].map(paragraph => ({
              ...rect(paragraph), lineHeight: getComputedStyle(paragraph).lineHeight,
              margins: [getComputedStyle(paragraph).marginTop, getComputedStyle(paragraph).marginBottom]
            })),
            cardContainer: rect(element.querySelector(".cards")),
            cardGap: getComputedStyle(element.querySelector(".cards")).gap,
            cards: cards.map(card => {
              const style = getComputedStyle(card);
              const button = card.querySelector("button");
              const icon = card.querySelector(".mat-icon");
              return { ...rect(card), key: card.closest("tc-test-card").getAttribute("data-cy"), title: card.querySelector("mat-card-header p").textContent,
                paragraph: rect(card.querySelector("mat-card-header p")),
                paragraphLineHeight: getComputedStyle(card.querySelector("p")).lineHeight,
                actions: rect(card.querySelector("mat-card-actions")), actionButton: rect(button),
                label: button.innerText.trim(), disabled: button.disabled,
                buttonOpacity: getComputedStyle(button).opacity,
                icon: rect(icon), iconOverflow: getComputedStyle(icon).overflow,
                border: style.borderTopWidth, borderStyle: style.borderTopStyle,
                borderColor: style.borderTopColor, radius: style.borderRadius,
                primary: getComputedStyle(document.documentElement).getPropertyValue("--mat-sys-primary").trim(),
                padding: [style.paddingTop, style.paddingRight, style.paddingBottom, style.paddingLeft], gap: style.gap };
            }),
            stage: { ...rect(stage), overflowY: getComputedStyle(stage).overflowY,
              clientWidth: stage.clientWidth, scrollTop: stage.scrollTop,
              maxScroll: stage.scrollHeight - stage.clientHeight },
            page: { ...rect(document.querySelector("app-native-participant-entry")), overflow: getComputedStyle(document.querySelector("app-native-participant-entry")).overflow },
            sentinelHeight: element.querySelector(".sentinel").getBoundingClientRect().height,
            toolbarHeight: document.querySelector("[data-cy=header]").getBoundingClientRect().height,
            account: rect(document.querySelector("[data-cy=account-button]")),
            review: review && { ...rect(review), border: getComputedStyle(review).borderTopWidth,
              borderStyle: getComputedStyle(review).borderTopStyle },
            scroll: scroll && { ...rect(scroll), font: getComputedStyle(scroll).fontFamily,
              icon: rect(scroll.querySelector(".mat-icon")) }
          };
        });
        metrics[id] = geometry;
        await writeFile(join(artifacts, "metrics.json"), JSON.stringify(metrics, null, 2));
        assert.equal(geometry.toolbarHeight, width < 600 ? 56 : 64);
        assert.deepEqual(geometry.account, { x: 24, y: (geometry.toolbarHeight - 40) / 2, width: 40, height: 40 });
        assert.equal(geometry.page.height, height);
        assert.equal(geometry.stage.overflowY, "auto");
        // Keep both ordinary and Review booklet cards readable on narrow screens.
        const contentWidth = Math.min(684, geometry.stage.clientWidth - 32);
        assert.equal(geometry.cardContainer.width, contentWidth);
        // Linux may reserve a non-overlay scrollbar; center in the actual
        // Source scrolling content box, not the operating system's viewport.
        closeEnough(geometry.root.width, geometry.stage.clientWidth, "Source scrolling content width");
        closeEnough(geometry.cardContainer.x, geometry.root.x + (geometry.root.width - contentWidth) / 2, "Starter content centering");
        assert.equal(geometry.intro.width, contentWidth);
        assert.equal(geometry.introGap, "24px");
        assert.equal(geometry.cardGap, "24px");
        assert.deepEqual([geometry.companion.width, geometry.companion.height], [94, 94]);
        closeEnough(geometry.intro.height, Math.max(94,
          geometry.introParagraphs.reduce((sum, paragraph) => sum + paragraph.height + 32, 0)), "Source flex-column intro");
        for (const paragraph of geometry.introParagraphs) {
          assert.equal(paragraph.lineHeight, "normal");
          assert.deepEqual(paragraph.margins, ["16px", "16px"]);
        }
        assert.equal(geometry.cards.length, 3);
        for (const [index, card] of geometry.cards.entries()) {
          assert.equal(card.key, "booklet-" + starterReferenceBooklet(index));
          assert.equal(card.title, fixture.names[index]);
          assert.equal(card.width, contentWidth);
          assert.equal(card.border, "1px");
          assert.equal(card.borderStyle, "solid");
          assert.equal(card.radius, "4px");
          assert.deepEqual(card.padding, ["16px", "24px", "16px", "24px"]);
          assert.equal(card.gap, "24px");
          assert.equal(card.paragraphLineHeight, "normal");
          assert.equal(card.actions.height, 56);
          closeEnough(card.height, card.paragraph.height + 32 + 56 + 32 + 2, "Source card height");
          assert.equal(card.icon.width, 18);
          assert.ok(card.icon.height >= 18 && card.icon.height < 27);
          assert.equal(card.iconOverflow, "hidden");
          assert.equal(card.buttonOpacity, "1");
          if (index) closeEnough(card.y - geometry.cards[index - 1].y - geometry.cards[index - 1].height, 24, "Source card gap");
        }
        assert.equal(geometry.sentinelHeight, 1);
        if (state === "mixed") {
          assert.deepEqual(geometry.cards.map(card => [card.label, card.disabled]), [
            [actionTexts.booklet_starterContinueTestButtonLabel, false],
            [actionTexts.booklet_starterLockedTestButtonLabel, true],
            [actionTexts.booklet_starterStartTestButtonLabel, false]
          ]);
        } else {
          assert.deepEqual(geometry.cards.map(card => [card.label, card.disabled]),
            labels.map(() => ["Starten", false]));
        }
        assert.equal(Boolean(geometry.review), state === "review");
        if (geometry.review) {
          assert.equal(geometry.review.border, "1px");
          assert.equal(geometry.review.borderStyle, "solid");
          assert.equal(geometry.review.height, 40);
        }
        await page.screenshot({ path: join(artifacts, `${id}.png`), animations: "disabled" });
        if (!scrollReadiness.sentinelIntersecting) {
          const scroll = root.getByRole("button", { name: "Unten geht es weiter", exact: true });
          await scroll.waitFor();
          await scroll.focus();
          await page.evaluate(() => {
            const stage = document.querySelector("app-native-starter").closest(".native-login-outlet");
            const original = stage.scrollBy.bind(stage);
            stage.starterScrollCalls = [];
            stage.scrollBy = options => { stage.starterScrollCalls.push(options); original(options); };
          });
          await page.keyboard.press("Enter");
          await page.waitForFunction(() => {
            const stage = document.querySelector("app-native-starter").closest(".native-login-outlet");
            // Source removes the scroll button once the sentinel is visible;
            // that shrinks the intrinsic content and can reduce maxScroll.
            const expected = Math.min(300, stage.scrollHeight - stage.clientHeight);
            return stage.scrollTop > 0 && Math.abs(stage.scrollTop - expected) <= 1;
          });
          assert.deepEqual(await page.evaluate(() => document.querySelector("app-native-starter")
            .closest(".native-login-outlet").starterScrollCalls), [{ top: 300, behavior: "smooth" }]);
        } else if (geometry.stage.maxScroll > 1) {
          // Padding after a visible sentinel can still add to the scroll range.
          const stage = geometry.stage;
          for (const card of geometry.cards.filter(card => !card.disabled)) {
            const button = card.actionButton;
            assert.ok(button.x >= stage.x && button.x + button.width <= stage.x + stage.clientWidth &&
              button.y >= stage.y && button.y + button.height <= stage.y + stage.height,
            `${id}: ${card.key} must be fully in view when the scroll hint is hidden`);
          }
        }
        if (theme === "Primar" && screen === "desktop" && state === "mixed") {
          await page.locator("[data-cy=account-button]").hover();
          closeEnough((await page.locator("[data-cy=account-button]").boundingBox()).y, geometry.account.y, "Source account hover must not lift");
          const path = "/test";
          let requested = 0;
          let release;
          const gate = new Promise(done => { release = done; });
          let observeRequest;
          const requestSeen = new Promise(done => { observeRequest = done; });
          await context.route(`**${path}`, async route => {
            assert.equal(route.request().method(), "PUT");
            assert.deepEqual(route.request().postDataJSON(), { bookletName: starterReferenceBooklet(0) });
            requested++;
            observeRequest();
            await gate;
            await route.continue();
          });
          const resume = root.getByRole("button", { name: actionTexts.booklet_starterContinueTestButtonLabel, exact: true });
          await resume.click();
          await raceWithSmokeDeadline(requestSeen, 10_000, () => { throw new Error("Starter resume did not reach the owned boundary."); });
          await page.waitForFunction(() => {
            const buttons = [...document.querySelectorAll("app-native-starter mat-card button")];
            return buttons.length === 3 && buttons.every(button => button.disabled);
          });
          await page.keyboard.press("Enter");
          assert.equal(requested, 1, "A pending starter submit must not issue a duplicate request.");
          const resumed = page.waitForResponse(response => new URL(response.url()).pathname === path);
          release();
          const response = await resumed;
          assert.equal(response.status(), 201);
          assert.equal(requested, 1);
          assert.equal(await response.text(), fixture.firstRun);
          const retained = JSON.parse(await native("GET", fixture.unitPath + "/alias/REFERENCE-UNIT", 200, identity.token));
          assert.equal(retained.dataParts.owned, continuingAnswer);
          await root.waitFor({ state: "detached" });
          await context.unroute(`**${path}`);
        }
        if (["desktop","mobile"].includes(screen) && state === "review") {
          const path = "/reviews/export";
          const download = root.getByRole("button", { name: "Reviews downloaden", exact: true });
          const stack = page.locator('[data-cy="toast-container"]');
          const toast = stack.locator(".toast");
          const expectDownload = async activate => {
            const downloaded = page.waitForResponse(response => new URL(response.url()).pathname === path);
            await activate();
            const response = await downloaded;
            assert.equal(response.status(),204);
            assert.equal((await response.request().allHeaders()).authtoken, identity.token);
          };
          const captureToast = async phase => {
            await page.evaluate(() => document.fonts.ready);
            const value = await stack.evaluate(element => {
              const rect = node => {const r=node.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height};};
              const style = node => {const s=getComputedStyle(node);return {font:s.font,color:s.color,
                background:s.backgroundColor,padding:s.padding,gap:s.gap,border:s.border,radius:s.borderRadius,
                cursor:s.cursor,transform:s.transform,boxSizing:s.boxSizing};};
              return {box:rect(element),style:style(element),items:[...element.querySelectorAll(".toast")].map(item => ({
                box:rect(item),style:style(item),text:{value:item.querySelector(".toast-text").textContent.trim(),
                  box:rect(item.querySelector(".toast-text")),style:style(item.querySelector(".toast-text"))},
                action:{value:item.querySelector("button").textContent.trim(),box:rect(item.querySelector("button")),
                  style:style(item.querySelector("button"))}}))};
            });
            toastMetrics[`${id}-${phase}`] = value;
            await writeFile(join(artifacts,"toast-metrics.json"),JSON.stringify(toastMetrics,null,2));
            await page.screenshot({path:join(artifacts,`${id}-toast-${phase}.png`)});
            assert.deepEqual(value,toastReference.states[`${id}-${phase}`],`${id}: actual Source ${phase} toast`);
          };
          await expectDownload(() => download.click());
          await toast.filter({hasText:"Keine Kommentare verfügbar."}).waitFor();
          assert.equal(await stack.getAttribute("aria-live"),"polite");
          assert.equal(await toast.count(),1);
          await captureToast("single");
          assert.equal(await download.evaluate(button=>button===document.activeElement),true);
          await expectDownload(() => page.keyboard.press("Enter"));
          await toast.nth(1).waitFor();
          await captureToast("stacked");
          await stack.locator('[data-cy="toast-action-0"]').click();
          await page.waitForFunction(()=>document.querySelectorAll('[data-cy="toast-container"] .toast').length===1);
          await captureToast("dismissed-first");
          await toast.waitFor({state:"detached"});
        }
        assert.equal(await page.evaluate(() => Object.keys(localStorage).some(key =>
          localStorage.getItem(key)?.includes("demo-admin-password"))), false);
        await context.close();
        process.stdout.write(`original_starter=${id}:passed\n`);
      }
    }
  }
  await writeFile(join(artifacts, "metrics.json"), JSON.stringify(metrics, null, 2));
  assert.deepEqual(errors, []);
  assert.equal(Object.keys(toastMetrics).length,18);
  process.stdout.write("Original starter: 48 geometry/state fixtures, exact saved answer, pending guard, 18 current Source toast comparisons and authorized empty review exports.\n");
} finally {
  await browser?.close().catch(() => undefined);
  if (server.exitCode === null) {
    const stopped = new Promise(done => server.once("exit", done));
    server.kill("SIGTERM");
    await Promise.race([stopped, delay(5_000)]);
    if (server.exitCode === null) { server.kill("SIGKILL"); await stopped; }
  }
  process.stdout.write("owned_api=shutdown\n");
}
