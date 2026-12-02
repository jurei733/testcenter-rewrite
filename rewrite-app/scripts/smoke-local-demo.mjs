import assert from "node:assert/strict";
import { createServer } from "node:net";
import { rm, mkdir } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { spawn } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
import { chromium } from "playwright";
import { localDemoSourcePackage } from "../apps/api/dist/apps/api/src/local-demo-bootstrap.js";
import { signInNativeAdmin } from "./original-workspace-deletion-smoke.mjs";
import { nativeBrowserReply, nativeFixtureXml } from "./native-participant-browser-fixture.mjs";

const appRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const npmCommand = process.platform === "win32" ? "npm.cmd" : "npm";
const sqliteFile = resolve(appRoot, process.env.LOCAL_DEMO_SMOKE_SQLITE_FILE ?? ".data/local-demo-smoke.sqlite");
const demoWorkspace = "/api/v1/tenants/demo-tenant/workspaces/demo-workspace";
const loginKey = "student-demo";
const groupKey = "group:student-demo";

const portProbe = createServer();
await new Promise((done, reject) => {
  portProbe.once("error", reject);
  portProbe.listen(0, "127.0.0.1", done);
});
const port = portProbe.address().port;
await new Promise((done, reject) => portProbe.close(error => error ? reject(error) : done()));
const base = "http://127.0.0.1:" + port;
const env = { ...process.env, FIRST_SLICE_STORE: "sqlite", FIRST_SLICE_SQLITE_FILE: sqliteFile };

await mkdir(dirname(sqliteFile), { recursive: true });
await Promise.all(["", "-shm", "-wal", "-journal"].map(suffix => rm(sqliteFile + suffix, { force: true })));
const migration = spawn(npmCommand, ["run", "db:migrate:sqlite:built"], { cwd: appRoot, env, stdio: "inherit" });
await new Promise((done, reject) => {
  migration.once("error", reject);
  migration.once("exit", code => code === 0 ? done() : reject(Error("Demo migration failed: " + code)));
});

const api = spawn(process.execPath, ["scripts/with-build-metadata.mjs", npmCommand, "run", "start:api"], {
  cwd: appRoot,
  stdio: "inherit",
  env: { ...env, PORT: String(port), FIRST_SLICE_OPERATOR_AUTH_REQUIRED: "true", FIRST_SLICE_BOOTSTRAP_DEMO: "true",
    FIRST_SLICE_PROOF_OF_WORK_SCOPES: "", FIRST_SLICE_XML_SCHEMA_PROFILE: "original-19", REQUIRE_LOGIN_PASSWORD: "false" }
});
const closed = new Promise((done, reject) => {
  api.once("error", reject);
  api.once("exit", done);
});
void closed.catch(() => {});

async function request(path, { token, status = 200, method = "GET", body } = {}) {
  const reply = await fetch(base + path, { method, headers: {
    ...(token ? { authorization: "Bearer " + token } : {}),
    ...(body === undefined ? {} : { "content-type": "application/json" })
  }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  if (reply.status !== status) {
    throw Error(method + " " + path + " returned " + reply.status + ": " + (await reply.text()).slice(0, 360));
  }
  return reply;
}
const json = async (path, options) => (await request(path, options)).json();
let browser;
try {
  for (let attempt = 0; ; attempt++) {
    try {
      await request("/readyz");
      break;
    } catch (error) {
      if (attempt === 119 || api.exitCode !== null) throw error;
      await delay(250);
    }
  }
  const { build, storage } = await json("/manifest");
  assert.ok(build.commitSha);
  assert.match(build.builtAt, /^\d{4}-\d{2}-\d{2}T/);
  assert.equal(storage.kind, "sqlite");
  assert.ok(storage.schemaVersion > 0);

  const participant = await json("/api/v1/participant/auth/sign-in", {
    method: "POST", body: { tenantKey: "demo-tenant", workspaceKey: "demo-workspace", loginKey }
  });
  const sessionId = participant.participantSession.participantSessionId;
  assert.ok(sessionId);
  assert.equal(participant.participantSession.groupKey, groupKey);
  const credentials = { token: participant.sessionToken };
  const sessionPath = "/api/v1/participant/sessions/" + sessionId;
  const { testRun } = await json(sessionPath + "/resume", { ...credentials, method: "POST" });
  assert.equal(testRun.status, "running");
  assert.equal(testRun.bookletKey, "booklet:demo");
  assert.equal(testRun.currentUnitKey, "unit-intro");
  const save = await json("/api/v1/participant/test-runs/" + testRun.testRunId + "/save-progress", {
    ...credentials, method: "POST", body: {
      currentUnitKey: "unit-intro", status: "running", unitResponse: "Intro answer from demo API smoke"
    }
  });
  assert.equal(save.testRun.unitResponses["unit-intro"], "Intro answer from demo API smoke");
  const readBack = await json(sessionPath + "/current-state", credentials);
  assert.equal(readBack.currentRunState.testRun.testRunId, testRun.testRunId);
  assert.equal(readBack.currentRunState.testRun.unitResponses["unit-intro"], save.testRun.unitResponses["unit-intro"]);

  browser = await chromium.launch({ channel: process.env.UI_SMOKE_BROWSER_CHANNEL || undefined });
  const operator = await browser.newPage({ viewport: { width: 390, height: 844 }, locale: "de-DE" });
  operator.setDefaultTimeout(15_000);
  const prematureRead = [];
  const track = response => { if (response.status() === 401) prematureRead.push(new URL(response.url()).pathname); };
  operator.on("response", track);
  await operator.goto(base + "/app");
  await operator.getByRole("textbox", { name: "Anmeldename", exact: true }).waitFor();
  await operator.getByRole("button", { name: "Adminbereich", exact: true }).click();
  await operator.locator("#originalAdminLogin").waitFor();
  operator.off("response", track);
  assert.deepEqual(prematureRead, []);
  assert.equal(await operator.locator("#originalSystemAdministration").count(), 0);
  assert.equal(await operator.evaluate(() => document.documentElement.scrollWidth), 390);
  await request(demoWorkspace + "/source-packages", { status: 401 });
  const admin = { token: await signInNativeAdmin(operator, base, "demo-admin", "demo-admin-password") };
  await operator.locator('[data-cy="goto-superadmin-settings"]').click();
  await operator.locator('#originalSystemAdministration[aria-busy="false"]').waitFor();
  await operator.locator('[data-cy="superadmin-tabs:workspaces"]').click();
  await operator.getByText("Demo Workspace", { exact: true }).waitFor();

  const expectCsv = async (path, ...columns) => {
    const reply = await request(path, admin);
    assert.match(reply.headers.get("content-type"), /^text\/csv/u);
    const content = await reply.text();
    for (const column of columns) assert.ok(content.includes(column), path + " lacks " + column);
    return content;
  };
  await expectCsv("/api/v1/platform/tenants.csv", "tenantKey,displayName", "demo-tenant");
  await expectCsv("/api/v1/tenants/demo-tenant/workspaces.csv", "tenantKey,workspaceKey", "demo-workspace");
  await expectCsv(demoWorkspace + "/exports/participant-roster.csv", loginKey, "Demo Group");
  await expectCsv(demoWorkspace + "/exports/participant-sessions.csv", loginKey, sessionId);
  await expectCsv(demoWorkspace + "/exports/open-runs.csv", loginKey, "unit-intro");
  await expectCsv(demoWorkspace + "/exports/responses.csv", "Intro answer from demo API smoke");
  const { item: { review } } = await json(demoWorkspace + "/reviews", {
    ...admin, method: "POST", status: 201, body: {
      participantSessionId: sessionId, testRunId: testRun.testRunId, unitKey: "unit-intro",
      reviewerId: "operator-ui", category: "content", priority: 1, comment: "Demo review"
    }
  });
  const reviewPath = demoWorkspace + "/reviews/" + encodeURIComponent(review.reviewId);
  await json(reviewPath, { ...admin, method: "PATCH", body: { comment: "Updated demo review" } });
  await expectCsv(demoWorkspace + "/exports/reviews.csv", "Updated demo review", "operator-ui");
  assert.equal((await json(reviewPath, { ...admin, method: "DELETE" })).deletedReviewId, review.reviewId);
  assert.deepEqual((await json(demoWorkspace + "/reviews", admin)).items, []);
  await expectCsv(demoWorkspace + "/exports/logs.csv", loginKey);
  await json(demoWorkspace + "/results/groups/" + encodeURIComponent(groupKey), { ...admin, method: "DELETE" });
  assert.deepEqual((await json(demoWorkspace + "/responses/detailed?groupKey=" + encodeURIComponent(groupKey), admin)).items, []);
  const { studyMonitorSummary } = await json(demoWorkspace + "/study-monitor/summary", admin);
  const group = studyMonitorSummary.groups.find(item => item.groupKey === groupKey);
  assert.equal(group.groupLabel, "Demo Group");
  assert.equal(group.testRunCount, 0);
  const filtered = await expectCsv(demoWorkspace +
    "/exports/study-monitor-participants.csv?loginKey=student-demo&unitKey=unit-intro&testRunStatus=not_started&answerState=missing&limit=1",
  loginKey, "Demo Group", "unit-intro", "not_started");
  assert.equal(filtered.trim().split("\n").length, 2);

  // The shipped demo's canonical package also supplies the actual Verona bytes
  // for this authored native Booklet in an independently owned workspace.
  const nativeWorkspace = "/api/v1/tenants/demo-tenant/workspaces/native-demo-smoke";
  await json("/api/v1/tenants/demo-tenant/workspaces", { ...admin, method: "POST", status: 201,
    body: { workspaceKey: "native-demo-smoke", displayName: "Native Demo Smoke" } });
  const demo = JSON.parse(localDemoSourcePackage.sourceDocument);
  const upload = (fileName, sourceDocument, mediaType = "application/xml") => json(nativeWorkspace + "/files",
    { ...admin, method: "POST", status: 201, body: { fileName, sourceDocument, mediaType } });
  await upload("testcenter-demo-player-1.0.html", demo.playerEntries[0].html, "text/html");
  const demoUnits = demo.bookletEntries[0].unitEntries.slice(0, 2);
  for (const unit of demoUnits) {
    await upload(unit.unitKey + ".xml", nativeFixtureXml("Unit", "unit-xml/17.6",
      "<Metadata><Id>" + unit.unitKey + "</Id><Label>" + unit.displayLabel + "</Label></Metadata>" +
      '<Definition player="testcenter-demo-player@1.0.0">' + unit.unitDefinition + "</Definition>"));
  }
  await upload("booklet.xml", nativeFixtureXml("Booklet", "testcenter-booklet-xml/18.0",
    "<Metadata><Id>NATIVE-DEMO</Id><Label>Native Demo</Label></Metadata>" +
    '<BookletConfig><Config key="toolbar_show_unit_list">TRUE</Config>' +
    '<Config key="unit_responses_buffer_time">250</Config></BookletConfig><Units>' +
    demoUnits.map(unit => '<Unit id="' + unit.unitKey + '" label="' + unit.displayLabel + '"/>').join("") + "</Units>"));
  await json(nativeWorkspace + "/participant-roster", { ...admin, method: "POST", status: 201, body: { rosterText:
    nativeFixtureXml("Testtakers", "testcenter-testtaker-xml/18.0",
      '<Metadata/><Group id="native-demo" label="Native demo"><Login name="native-demo-smoke" mode="run-hot-return"><Booklet>NATIVE-DEMO</Booklet></Login></Group>')
  }});
  const learner = await browser.newPage({ locale: "de-DE" });
  learner.setDefaultTimeout(15_000);
  await learner.goto(base + "/app");
  await learner.getByRole("textbox", { name: "Anmeldename", exact: true }).fill("native-demo-smoke");
  const signedIn = nativeBrowserReply(learner, "PUT", "/session/login", 200);
  const started = nativeBrowserReply(learner, "PUT", "/test", 201);
  await learner.locator('[data-cy="login-user"]').click();
  const nativeIdentity = await (await signedIn).json();
  assert.equal(nativeIdentity.loginName, "native-demo-smoke");
  assert.deepEqual(nativeIdentity.claims.test.map(row => row.id), ["NATIVE-DEMO"]);
  const testNumber = await (await started).text();
  assert.match(testNumber, /^[1-9][0-9]*$/u);
  const player = learner.frameLocator("iframe.unitHost");
  await player.locator("#demoPlayerTitle").filter({ hasText: "Welcome to the interactive demo" }).waitFor();
  const answer = "Intro answer from native browser smoke";
  const saved = nativeBrowserReply(learner, "PUT", path => path.startsWith("/test/" + testNumber + "/unit/") &&
    path.endsWith("/response"), 201);
  await player.locator("#demoPlayerAnswer").fill(answer);
  assert.ok(JSON.stringify((await saved).request().postDataJSON().dataParts).includes(answer));
  await learner.locator('[data-cy="unit-navigation-forward"]').click();
  await player.locator("#demoPlayerTitle").filter({ hasText: "Practice response persistence" }).waitFor();
  await learner.locator('[data-cy="unit-navigation-backward"]').click();
  await player.locator("#demoPlayerTitle").filter({ hasText: "Welcome to the interactive demo" }).waitFor();
  await player.locator("#demoPlayerAnswer").waitFor();
  await learner.reload();
  await player.locator("#demoPlayerAnswer").waitFor();
  assert.equal(await player.locator("#demoPlayerAnswer").inputValue(), answer);

  await request("/api/v1/admin/auth/sign-out", { ...admin, method: "POST" });
  await request("/api/v1/admin/auth/current-session", { ...admin, status: 401 });
  process.stdout.write("Local demo bootstrap, protected native UI, Verona restoration, results and CSV checks passed.\n");
} finally {
  await browser?.close();
  if (api.exitCode === null) {
    api.kill("SIGTERM");
    const deadline = AbortSignal.timeout(5_000);
    const forceStop = () => api.kill("SIGKILL");
    deadline.addEventListener("abort", forceStop, { once: true });
    try { await closed; } finally { deadline.removeEventListener("abort", forceStop); }
  }
}
