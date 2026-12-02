import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { access, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { chromium } from "playwright";
import { raceWithSmokeDeadline } from "./smoke-deadline.mjs";
import { loadOriginalVisualReference, assertOriginalVisualBrowser, assertOriginalVisualCase } from "./qualified-original-visuals.mjs";
import { localDemoSourcePackage } from "../apps/api/dist/apps/api/src/local-demo-bootstrap.js";
import { completenessPlayer } from "./exit-completeness-fixture.mjs";
import { createServerRequestFailureGate } from "./server-request-failure-gate.mjs";
import { readNativeSmokeResponse, stopNativeSmokeServer } from "./native-monitor-smoke-io.mjs";

const root = resolve(process.env.UI_SMOKE_FRONTEND_ROOT || ".");
await access(join(root, "dist/apps/web/browser/index.html"));
const reference = await loadOriginalVisualReference("original-paused-exit");
assert.equal(reference.referenceRevision, "ee2ab9ab64bd91209ef8534bbe6005838024e46d");
const requestedCases = process.env.UI_SMOKE_ONLY_CASE?.split(",");
const cases = Object.entries(reference.cases).filter(([key]) => !requestedCases || requestedCases.includes(key));
if (requestedCases) assert.deepEqual(cases.map(([key]) => key).sort(), [...requestedCases].sort());
const scratch = await mkdtemp(join(tmpdir(), "testcenter-paused-exit-"));
const sqliteFile = join(scratch, "own.sqlite");
const artifacts = resolve(process.env.UI_SMOKE_ARTIFACT_DIR || scratch, "original-paused-exit");
await mkdir(artifacts, { recursive: true });
console.log("owned_artifacts=" + artifacts);
const failureGate = createServerRequestFailureGate();
const server = spawn(process.execPath, ["--input-type=module", "-e", `
  import {createProductionApiServer} from ${JSON.stringify(new URL("../apps/api/dist/apps/api/src/index.js", import.meta.url).href)};
  import {bindNativeSmokeServerOwner} from ${JSON.stringify(new URL("./native-monitor-smoke-io.mjs", import.meta.url).href)};
  const server = await createProductionApiServer();
  bindNativeSmokeServerOwner(server);
  server.listen(0, "127.0.0.1", () => process.send({port:server.address().port}));
`], { cwd: root, env: {
  ...process.env, FIRST_SLICE_STORE: "sqlite", FIRST_SLICE_SQLITE_FILE: sqliteFile,
  FIRST_SLICE_BOOTSTRAP_DEMO: "true", FIRST_SLICE_OPERATOR_AUTH_REQUIRED: "true", FIRST_SLICE_PROOF_OF_WORK_SCOPES: "",
  FIRST_SLICE_XML_SCHEMA_PROFILE: "original-19", FIRST_SLICE_XML_SCHEMA_DOWNLOAD: "false", REQUIRE_LOGIN_PASSWORD: "false",
  FIRST_SLICE_XML_SCHEMA_CACHE: process.env.FIRST_SLICE_XML_SCHEMA_CACHE || join(root, ".data/original-xml-schemas")
}, stdio: ["ignore", "pipe", "pipe", "ipc"] });
failureGate.observeStream(server.stdout);
failureGate.observeStream(server.stderr);

const tenant = "/api/v1/tenants/demo-tenant/workspaces";
const operatorPassword = "demo-admin-password";
const demo = JSON.parse(localDemoSourcePackage.sourceDocument);
const player = completenessPlayer(demo.playerEntries[0].html);
const states = {};
const errors = [];
let browser, base, operator;
const sessionKey = "testcenter-native-monitor-session";
const pathOf = message => new URL(message.url()).pathname;

async function request(method, path, body, { token, status = 200, admin = false } = {}) {
  const result = await readNativeSmokeResponse(base + path, { method, headers: {
    ...(token ? { AuthToken: token } : {}), ...(admin ? { Authorization: "Bearer " + operator } : {}),
    ...(body === undefined ? {} : { "Content-Type": "application/json" })
  }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  assert.equal(result.status, status, method + " " + path + ": " + result.status + " " + result.text);
  return result.text;
}

function xml(type, schema, body) {
  return `<${type} xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:noNamespaceSchemaLocation="https://w3id.org/iqb/spec/${schema}">${body}</${type}>`;
}

async function setup(key, mode, leave, silent, locked) {
  const workspaceKey = "paused-" + key.toLowerCase();
  await request("POST", tenant, { workspaceKey, displayName: workspaceKey }, { admin: true, status: 201 });
  const workspace = tenant + "/" + workspaceKey;
  const upload = async (fileName, sourceDocument, mediaType = "application/xml") => {
    const { importJob } = JSON.parse(await request("POST", workspace + "/files",
      { fileName, sourceDocument, mediaType }, { admin: true, status: 201 }));
    assert.notEqual(importJob?.status, "failed", fileName + ": " + JSON.stringify(importJob?.diagnostics));
  };
  await upload("testcenter-demo-player-1.0.html", player, "text/html");
  await upload("Unit.xml", xml("Unit", "unit-xml/17.6",
    '<Metadata><Id>UNIT-INTRO</Id><Label>Logo Aufgabe</Label></Metadata>' +
    '<Definition player="testcenter-demo-player@1.0.0">' + demo.bookletEntries[0].unitEntries[0].unitDefinition + '</Definition>'));
  const config = {
    silent_mode: silent ? "TRUE" : "FALSE", force_presentation_complete: "ALWAYS", force_response_complete: "ALWAYS",
    header_hidden: "FALSE", toolbar_show_unit_list: "FALSE", toolbar_show_fullscreen_button: "FALSE",
    toolbar_show_reload_button: "FALSE", navbar_unit_label: "HIDDEN", navbar_page_label: "HIDDEN",
    lock_test_on_termination: locked ? "ON" : "OFF"
  };
  await upload("Booklet.xml", xml("Booklet", "testcenter-booklet-xml/18.0",
    '<Metadata><Id>OWNED-EXIT</Id><Label>Logo Testheft</Label></Metadata><BookletConfig>' +
    Object.entries(config).map(([field, value]) => `<Config key="${field}">${value}</Config>`).join("") +
    '</BookletConfig><Units><Testlet id="timed" label="Zeitblock"><Restrictions>' +
    `<TimeMax minutes="5" leave="${leave}"/><LockAfterLeaving scope="unit" confirm="true"/>` +
    '</Restrictions><Unit id="UNIT-INTRO" label="Logo Aufgabe"/></Testlet></Units>'));
  await request("POST", workspace + "/participant-roster", { rosterText: xml("Testtakers", "testcenter-testtaker-xml/18.0",
    '<Metadata/><Group id="OWNED.EXIT" label="Exit Group">' +
    ['exit-person', 'foreign-person'].map(name =>
      `<Login mode="${mode}" name="${name}"><Booklet>OWNED-EXIT</Booklet></Login>`).join("") +
    '<Login mode="monitor-group" name="exit-monitor"/>' + '</Group>') }, { admin: true, status: 201 });
  return { workspace, workspaceKey };
}

async function login(page, name, path = "/app/native-start/login") {
  await page.goto(base + path);
  await page.locator("input[name=name]").fill(name);
  const response = waitResponse(page, "PUT", "/session/login");
  await page.locator("[data-cy=login-user]").click();
  assert.equal((await response).status(), 200);
  await page.waitForFunction(key => localStorage.getItem(key), sessionKey);
  return page.evaluate(key => localStorage.getItem(key), sessionKey);
}

function waitResponse(page, method, path, predicate = () => true) {
  const response = page.waitForResponse(item =>
    item.request().method() === method &&
    (typeof path === "string" ? pathOf(item) === path : path.test(pathOf(item))) && predicate(item));
  void response.catch(() => {});
  return response;
}

function storedExitState(testNumber) {
  const database = new DatabaseSync(sqliteFile, { readOnly: true });
  try {
    database.exec("PRAGMA busy_timeout=1000");
    const row = database.prepare(`
      SELECT run.locked, json_extract(run.original_result_state_json, '$.nativeTestletTimers') timers,
        run.locked_unit_keys_json lockedUnits, run.locked_testlet_keys_json lockedTestlets, unit.unit_json unit
      FROM original_test_numbers number
      JOIN test_runs run ON run.test_run_id = number.test_run_id
      JOIN original_native_units unit ON unit.test_run_id = run.test_run_id
      WHERE number.test_number = ? AND unit.unit_name = 'UNIT-INTRO'
    `).get(testNumber);
    assert.ok(row, "The selected native run and incomplete response must be persisted.");
    return { ...row };
  } finally {
    database.close();
  }
}

async function surfaceOf(card, recordedCaption) {
  return card.evaluate((node, caption) => {
    const read = element => {
      const box = element.getBoundingClientRect(), style = getComputedStyle(element);
      return { x: box.x, y: box.y, width: box.width, height: box.height, font: style.font, color: style.color,
        background: style.backgroundColor, padding: style.padding, margin: style.margin, border: style.border,
        borderRadius: style.borderRadius, boxShadow: style.boxShadow };
    };
    const liveCaption = node.querySelector("p b");
    const liveText = liveCaption.textContent;
    // The historical Source screenshot used a mocked AccessSet with only the
    // Login name. Measure that fixture caption with the real actor unchanged.
    if (caption !== undefined) liveCaption.textContent = caption;
    try {
      return { card: read(node), title: { text: node.querySelector("mat-card-title").textContent, box: read(node.querySelector("mat-card-title")) },
        paragraphs: [...node.querySelectorAll("p")].map(p => ({ text: p.textContent.trim(), box: read(p), bold: read(p.querySelector("b")) })),
        toolbar: read(document.querySelector('[data-cy="unit-screenheader"]')) };
    } finally {
      if (caption !== undefined) liveCaption.textContent = liveText;
    }
  }, recordedCaption);
}

function compareSurface(key, surface, expected) {
  const compareBox = (actual, wanted, label) => {
    for (const part of ["x", "y", "width", "height"])
      assert.ok(Math.abs(actual[part] - wanted[part]) <= 0.6, `${key}/${label}/${part}: ${actual[part]} vs ${wanted[part]}`);
    for (const part of ["font", "color", "background", "padding", "margin", "border", "borderRadius", "boxShadow"])
      assert.equal(actual[part], wanted[part], `${key}/${label}/${part}`);
  };
  compareBox(surface.card, expected.card, "card");
  compareBox(surface.toolbar, expected.toolbar, "toolbar");
  assert.equal(surface.title.text, expected.title.text);
  compareBox(surface.title.box, expected.title.box, "title");
  assert.equal(surface.paragraphs.length, expected.paragraphs.length);
  for (let i = 0; i < expected.paragraphs.length; i++) {
    assert.equal(surface.paragraphs[i].text, expected.paragraphs[i].text);
    compareBox(surface.paragraphs[i].box, expected.paragraphs[i].box, "paragraph-" + i);
    compareBox(surface.paragraphs[i].bold, expected.paragraphs[i].bold, "bold-" + i);
  }
}

async function checkCase(key, expected) {
  assertOriginalVisualCase(reference, key);
  const [, mode, theme, screen, leave, silentText] = key.match(
    /^(run-hot-return|run-hot-restart)-(Primar|Sekundar|Erwachsene)-(desktop|mobile)-(allowed|confirm|forbidden)-(false|true)(?:-locked)?$/);
  const silent = silentText === "true", locked = key.endsWith("-locked");
  const { workspaceKey, workspace } = await setup(key, mode, leave, silent, locked);
  await request("PATCH", "/api/v1/admin/application-settings", { themeName: theme }, { admin: true });
  const viewport = screen === "desktop" ? { width: 1280, height: 720 } : { width: 390, height: 844 };
  const context = await browser.newContext({ viewport, locale: "de-DE" });
  const page = await context.newPage();
  page.setDefaultTimeout(20_000);
  page.on("pageerror", error => errors.push({ key, error: String(error) }));
  states[key] = {};
  try {
    const created = waitResponse(page, "PUT", "/test");
    const opened = waitResponse(page, "GET", /^\/test\/[1-9]\d*$/);
    const token = await login(page, "exit-person");
    const start = await created;
    assert.equal(start.status(), 201);
    assert.deepEqual(start.request().postDataJSON(), { bookletName: "OWNED-EXIT" });
    const run = (await start.text()).trim();
    assert.match(run, /^[1-9]\d*$/);
    const path = "/test/" + run;
    const openedTest = await opened;
    assert.equal(pathOf(openedTest), path);
    assert.equal(openedTest.status(), 200);
    assert.equal(String((await openedTest.json()).mode).toLowerCase(), mode);
    await page.waitForURL(new RegExp("/app/native-test/" + run + "/u/1(?:[?#]|$)"));
    const frame = page.frameLocator("iframe");
    const value = "Exact paused " + key + " Ω  whitespace";
    const saved = waitResponse(page, "PUT", path + "/unit/UNIT-INTRO/response",
      response => response.request().postDataJSON()?.dataParts?.answer === value);
    await frame.locator("#demoPlayerAnswer").fill(value);
    await frame.locator("#exitPresentation").selectOption("some");
    await frame.locator("#exitResponse").selectOption("none");
    assert.equal((await saved).status(), 201);
    const unit = () => request("GET", path + "/unit/UNIT-INTRO", undefined, { token }).then(JSON.parse);
    const durable = () => request("GET", path, undefined, { token }).then(JSON.parse);

    const otherContext = await browser.newContext();
    try {
      const monitor = await otherContext.newPage();
      monitor.setDefaultTimeout(20_000);
      const monitorToken = await login(monitor, "exit-monitor", "/app/group-monitor/OWNED.EXIT");
      assert.notEqual(monitorToken, token);
      const pauseAck = waitResponse(page, "PATCH", new RegExp("^" + path + "/command/[1-9]\\d*/executed$"));
      const pauseSaved = waitResponse(page, "PATCH", path + "/state",
        response => response.request().postDataJSON()?.some(row => row.key === "CONTROLLER" && row.content === "PAUSED"));
      await request("PUT", "/monitor/command", { keyword: "pause", arguments: [], timestamp: Math.floor(Date.now() / 1000),
        testIds: [run] }, { token: monitorToken, status: 201 });
      assert.equal((await pauseAck).status(), 200);
      assert.equal((await pauseSaved).status(), 200);
      await request("DELETE", "/session", undefined, { token: monitorToken, status: 205 });
    } finally {
      await otherContext.close();
    }

    const card = page.locator("mat-card.mat-card-box").filter({ hasText: "Der Test wurde kurz angehalten." });
    await card.waitFor();
    await page.locator("iframe").waitFor({ state: "detached" });
    await page.evaluate(() => document.fonts.ready);
    assert.equal(await page.locator('[data-cy="time-value"]').count(), 0);
    assert.equal(await card.getByRole("button").count(), 0);
    const before = await durable();
    const beforeUnit = await unit();
    const storedBefore = storedExitState(run);
    assert.equal(storedBefore.locked, 0);
    assert.equal(before.laststate.CONTROLLER, "PAUSED");
    assert.equal(beforeUnit.dataParts.answer, value);
    assert.equal(beforeUnit.state.PRESENTATION_PROGRESS, "some");
    assert.equal(beforeUnit.state.RESPONSE_PROGRESS, "none");
    await page.waitForFunction(() => document.getAnimations().filter(animation =>
      animation.effect?.getComputedTiming().iterations !== Infinity).every(animation => !animation.pending && animation.playState !== "running"));
    const access = JSON.parse(await request("GET", "/session", undefined, { token }));
    assert.equal(access.loginName, "exit-person");
    if (mode === "run-hot-restart") assert.match(access.displayName, /^Exit Group\/exit-person\/[a-z0-9_-]{8}$/);
    else assert.equal(access.displayName, "Exit Group/exit-person");
    const liveSurface = await surfaceOf(card);
    assert.equal(liveSurface.paragraphs[0].text, 'Angemeldet als "' + access.displayName + '"');
    await page.screenshot({ path: join(artifacts, key + "-paused.png"), fullPage: true });
    const recordedCaption = expected.pausedSurface.paragraphs[0].text;
    assert.equal(recordedCaption, 'Angemeldet als "exit-person"');
    const surface = await surfaceOf(card, recordedCaption);
    states[key].pausedSurface = surface;
    states[key].liveSurface = liveSurface;
    states[key].captionFixture = { live: liveSurface.paragraphs[0].text, recorded: recordedCaption };
    assert.deepEqual(await surfaceOf(card), liveSurface);

    const foreign = JSON.parse(await request("PUT", "/session/login", { name: "foreign-person", password: "" }));
    const probe = [{ key: "CONTROLLER", content: "TERMINATED_PAUSED", timeStamp: Date.now() }];
    await request("PATCH", path + "/state", probe, { status: 401 });
    await request("PATCH", path + "/state", probe, { token: foreign.token, status: 403 });
    await request("DELETE", "/session", undefined, { token: foreign.token, status: 205 });
    assert.deepEqual((await durable()).laststate, before.laststate);

    const mutations = [];
    page.on("request", item => {
      if (item.method() === "PATCH" && [path + "/state", path + "/lock", path + "/timer"].includes(pathOf(item)))
        mutations.push({ path: pathOf(item), body: item.postDataJSON() });
    });
    const logo = page.getByRole("link", { name: "Gehe zur Startseite", exact: true });
    await logo.click();
    if (silent) {
      const dialog = page.locator("mat-dialog-container");
      await dialog.waitFor();
      assert.equal((await dialog.locator("h2").textContent()).trim(), expected.confirmation.title);
      assert.equal((await dialog.locator("mat-dialog-content").textContent()).trim(), expected.confirmation.content);
      assert.deepEqual((await dialog.getByRole("button").allTextContents()).map(text => text.trim()),
        expected.confirmation.buttons.map(button => button.text));
      await page.screenshot({ path: join(artifacts, key + "-confirmation.png"), fullPage: true });
      await dialog.locator('[data-cy="dialog-cancel"]').click();
      await dialog.waitFor({ state: "detached" });
      await card.waitFor();
      assert.deepEqual(mutations, []);
      assert.deepEqual((await durable()).laststate, before.laststate);
      await logo.click();
      await dialog.locator('[data-cy="dialog-confirm"]').click();
    }
    await page.waitForURL(/\/app\/(?:native-start(?:\/starter)?|r\/starter)(?:[?#]|$)/);
    const starterCard = page.locator('[data-cy="booklet-OWNED-EXIT"]');
    await starterCard.waitFor();
    assert.deepEqual(await page.locator('[data-cy^="toast-text-"]').allTextContents(), expected.left.notices);
    const statePatches = mutations.filter(item => item.path === path + "/state").flatMap(item => item.body);
    const stablePatch = ({ key, content }) => ({ key, content });
    assert.deepEqual(statePatches.map(stablePatch), expected.left.statePatches.flat().map(stablePatch));
    const lock = mutations.filter(item => item.path === path + "/lock");
    assert.deepEqual(lock.map(item => item.body.message), (expected.left.lockRequests || []).map(item => item.message));
    assert.equal(mutations.filter(item => item.path === path + "/timer").length, 0);
    if (silent && locked) {
      await request("GET", path, undefined, { token, status: 423 });
      assert.equal(await starterCard.getByRole("button").isDisabled(), true);
    } else {
      const after = await durable();
      assert.equal(after.laststate.CONTROLLER, silent ? "TERMINATED_PAUSED" : "PAUSED");
      assert.equal(after.laststate.TESTLETS_TIMELEFT, before.laststate.TESTLETS_TIMELEFT);
      assert.deepEqual(await unit(), beforeUnit);
    }
    assert.deepEqual(storedExitState(run), { ...storedBefore, locked: silent && locked ? 1 : 0 });
    states[key].native = { testNumber: run, mode, statePatches: statePatches.map(stablePatch),
      lockMessages: lock.map(item => item.body.message), verifiedActorScope: true, locked: silent && locked,
      timerAndIncompleteResponsePreserved: true };
    await request("DELETE", "/session", undefined, { token, status: 205 });
    await request("DELETE", workspace, { confirmation: workspaceKey, confirmationPassword: operatorPassword }, { admin: true });
    compareSurface(key, surface, expected.pausedSurface);
    console.log("original_paused_exit=" + key + ":passed");
  } catch (error) {
    states[key].error = error.message;
    states[key].route = new URL(page.url()).pathname;
    await page.screenshot({ path: join(artifacts, key + "-failure.png"), fullPage: true }).catch(() => undefined);
    throw error;
  } finally {
    await context.close();
  }
}

try {
  const ready = new Promise((done, reject) => {
    server.once("error", reject);
    server.once("exit", () => reject(Error("Owned API exited before startup")));
    server.once("message", ({ port }) => done(port));
  });
  const port = await raceWithSmokeDeadline(ready, 20_000, () => { throw Error("Owned API did not start"); });
  base = "http://127.0.0.1:" + port;
  operator = JSON.parse(await request("POST", "/api/v1/admin/auth/sign-in", {
    username: "demo-admin", password: operatorPassword
  })).sessionToken;
  browser = await chromium.launch({ headless: process.env.CI === "true" && process.env.UI_SMOKE_HEADFUL !== "true",
    channel: process.env.UI_SMOKE_BROWSER_CHANNEL || undefined });
  assertOriginalVisualBrowser(browser, reference);
  for (const [key, expected] of cases) await checkCase(key, expected);
  assert.deepEqual(errors, []);
  failureGate.assertHealthy();
} finally {
  await writeFile(join(artifacts, "paused-exit.json"), JSON.stringify({ states, errors }, null, 2));
  await browser?.close();
  await stopNativeSmokeServer(server);
  if (process.env.UI_SMOKE_ARTIFACT_DIR) await rm(scratch, { recursive: true, force: true });
  failureGate.assertHealthy();
  console.log("owned_api=shutdown");
}
