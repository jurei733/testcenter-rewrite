import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { DatabaseSync } from "node:sqlite";
import { createHash } from "node:crypto";
import { mkdir, readFile, rm } from "node:fs/promises";
import { createServer as createNetServer } from "node:net";
import { dirname, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { brotliDecompressSync } from "node:zlib";

import { chromium } from "playwright";
import { nativeFixtureXml, nativeBrowserReply } from "./native-participant-browser-fixture.mjs";
import { checkAdaptiveResponses } from "./native-adaptive-responses-smoke.mjs";

const store = process.env.FIRST_SLICE_STORE ?? "sqlite";
const serverEntry = resolve("apps/api/dist/apps/api/src/index.js");
const fixtureRoot = resolve("test-fixtures/original-testcenter");

const crc32Table = Array.from({ length: 256 }, (_, value) => {
  let crc = value;
  for (let bit = 0; bit < 8; bit += 1) {
    crc = (crc & 1) !== 0 ? 0xedb88320 ^ (crc >>> 1) : crc >>> 1;
  }
  return crc >>> 0;
});

const crc32 = content => {
  let crc = 0xffffffff;
  for (const byte of content) {
    crc = crc32Table[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
};

const createStoredZipBuffer = entries => {
  const localFileHeaders = [];
  const centralDirectoryHeaders = [];
  let offset = 0;

  for (const entry of entries) {
    const fileName = Buffer.from(entry.fileName, "utf8");
    const content = Buffer.from(entry.content);
    const checksum = crc32(content);
    const localHeader = Buffer.alloc(30 + fileName.length);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(0x0800, 6);
    localHeader.writeUInt32LE(checksum, 14);
    localHeader.writeUInt32LE(content.length, 18);
    localHeader.writeUInt32LE(content.length, 22);
    localHeader.writeUInt16LE(fileName.length, 26);
    fileName.copy(localHeader, 30);
    localFileHeaders.push(localHeader, content);

    const centralDirectoryHeader = Buffer.alloc(46 + fileName.length);
    centralDirectoryHeader.writeUInt32LE(0x02014b50, 0);
    centralDirectoryHeader.writeUInt16LE(20, 4);
    centralDirectoryHeader.writeUInt16LE(20, 6);
    centralDirectoryHeader.writeUInt16LE(0x0800, 8);
    centralDirectoryHeader.writeUInt32LE(checksum, 16);
    centralDirectoryHeader.writeUInt32LE(content.length, 20);
    centralDirectoryHeader.writeUInt32LE(content.length, 24);
    centralDirectoryHeader.writeUInt16LE(fileName.length, 28);
    centralDirectoryHeader.writeUInt32LE(offset, 42);
    fileName.copy(centralDirectoryHeader, 46);
    centralDirectoryHeaders.push(centralDirectoryHeader);
    offset += localHeader.length + content.length;
  }

  const centralDirectory = Buffer.concat(centralDirectoryHeaders);
  const endOfCentralDirectory = Buffer.alloc(22);
  endOfCentralDirectory.writeUInt32LE(0x06054b50, 0);
  endOfCentralDirectory.writeUInt16LE(entries.length, 8);
  endOfCentralDirectory.writeUInt16LE(entries.length, 10);
  endOfCentralDirectory.writeUInt32LE(centralDirectory.length, 12);
  endOfCentralDirectory.writeUInt32LE(offset, 16);
  return Buffer.concat([
    ...localFileHeaders,
    centralDirectory,
    endOfCentralDirectory
  ]);
};

const allocatePort = () =>
  new Promise((resolvePromise, reject) => {
    const server = createNetServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (!address || typeof address === "string") {
        reject(new Error("Could not allocate an adaptive runtime smoke port."));
        return;
      }
      server.close(error =>
        error ? reject(error) : resolvePromise(address.port)
      );
    });
  });

const pollReady = async url => {
  const deadline = Date.now() + 20_000;
  let lastError;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(url);
      assert.equal(response.status, 200);
      return;
    } catch (error) {
      lastError = error;
      await delay(250);
    }
  }
  throw lastError ?? new Error(`Timed out waiting for ${url}`);
};

async function sendJson(url, body, { token, status = 201 } = {}) {
  const response = await fetch(url, { method: "POST", headers: {
    "content-type": "application/json", ...(token ? { authorization: "Bearer " + token } : {})
  }, body: JSON.stringify(body) });
  assert.equal(response.status, status, url + ": " + (response.status === status ? "" : (await response.text()).slice(0, 9000)));
  return response;
}
async function pollUntil(predicate, description) {
  const deadline = Date.now() + 15_000;
  do {
    if (predicate()) return;
    await delay(50);
  } while (Date.now() < deadline);
  throw Error("Timed out: " + description);
}

const stopChild = child =>
  new Promise(resolvePromise => {
    if (child.exitCode !== null) {
      resolvePromise();
      return;
    }
    const timeout = setTimeout(() => child.kill("SIGKILL"), 2_000);
    child.once("exit", () => {
      clearTimeout(timeout);
      resolvePromise();
    });
    child.kill("SIGTERM");
  });

const sqliteFile = resolve(
  process.env.FIRST_SLICE_SQLITE_FILE ??
    "./.data/ui-smoke-adaptive-runtime.sqlite"
);
if (store === "sqlite") {
  process.env.FIRST_SLICE_SQLITE_FILE = sqliteFile;
  await mkdir(dirname(sqliteFile), { recursive: true });
  await Promise.all(
    [sqliteFile, `${sqliteFile}-wal`, `${sqliteFile}-shm`, `${sqliteFile}-journal`].map(
      filePath => rm(filePath, { force: true })
    )
  );
}

const port = await allocatePort();
const baseUrl = `http://127.0.0.1:${port}`;
const child = spawn(process.execPath, [serverEntry], {
  stdio: "inherit",
  env: { ...process.env, PORT: String(port), FIRST_SLICE_STORE: store,
    FIRST_SLICE_XML_SCHEMA_PROFILE: "original-19", FIRST_SLICE_OPERATOR_AUTH_REQUIRED: "true",
    FIRST_SLICE_BOOTSTRAP_DEMO: "true", FIRST_SLICE_PROOF_OF_WORK_SCOPES: "", REQUIRE_LOGIN_PASSWORD: "false" }
});
let browser;

try {
  await pollReady(`${baseUrl}/readyz`);
  browser = await chromium.launch({
    headless: true,
    channel: process.env.UI_SMOKE_BROWSER_CHANNEL || undefined
  });
  console.log(`adaptive_runtime_browser=${browser.version()}`);
  const page = await browser.newPage();
  const corpus = JSON.parse(
    await readFile(resolve(fixtureRoot, "corpus.json"), "utf8")
  );
  const adaptivePackage = corpus.currentOriginalAdaptivePackage;
  assert.ok(adaptivePackage);
  assert.equal(
    adaptivePackage.sourceCommit,
    "a5a6d25a72990d667300804c337cc5b500b01d2f"
  );

  const originalBookletDocument = await readFile(
    resolve(fixtureRoot, adaptivePackage.booklet.fixture),
    "utf8"
  );
  assert.equal(
    createHash("sha256").update(originalBookletDocument).digest("hex"),
    adaptivePackage.booklet.sha256
  );
  const professionalShow = '          <Show if="level" is="professional" />';
  const restrictedProfessional = [
    '          <CodeToEnter code="route" />',
    '          <TimeMax minutes="2" leave="allowed" />',
    professionalShow,
    '          <DenyNavigationOnIncomplete response="ON" />',
    '          <LockAfterLeaving confirm="false" scope="testlet" />'
  ].join("\n");
  const restrictedBookletDocument = originalBookletDocument
    .replace("</BookletConfig>", [
      '<Config key="toolbar_show_time_left">TRUE</Config>',
      '<Config key="unit_responses_buffer_time">250</Config>',
      '<Config key="unit_state_buffer_time">250</Config>',
      '<Config key="test_state_buffer_time">250</Config>',
      "</BookletConfig>"
    ].join("\n"))
    .replace(professionalShow, restrictedProfessional)
    .replace(
      "  </Units>",
      [
        '    <Unit id="UNIT.SAMPLE-2" label="Finish Unit" labelshort="F" alias="finish-unit" />',
        "  </Units>"
      ].join("\n")
    );
  assert.match(restrictedBookletDocument, /CodeToEnter code="route"/);
  assert.match(restrictedBookletDocument, /alias="finish-unit"/);
  const expiringBookletKey = `${adaptivePackage.booklet.bookletKey}-expiry`;
  const expiringBookletDocument = restrictedBookletDocument
    .replace(`<Id>${adaptivePackage.booklet.bookletKey}</Id>`, `<Id>${expiringBookletKey}</Id>`)
    .replace('TimeMax minutes="2"', 'TimeMax minutes="0.2"');
  assert.ok(expiringBookletDocument.includes(`<Id>${expiringBookletKey}</Id>`));
  assert.match(expiringBookletDocument, /TimeMax minutes="0\.2"/);
  // Keep the original conditions and unit list without the timer and
  // code restrictions added for the separate expiry scenarios.
  const manualKey = adaptivePackage.booklet.bookletKey + "-manual";
  const manualBooklet = originalBookletDocument.replace(
    `<Id>${adaptivePackage.booklet.bookletKey}</Id>`, `<Id>${manualKey}</Id>`
  );
  const manualModes = ["run-demo", "run-review", "run-trial"];

  const [originalUnitDocument, codingSchemeBase64, playerBase64] = await Promise.all([
    readFile(resolve(fixtureRoot, adaptivePackage.unit.fixture), "utf8"),
    readFile(resolve(fixtureRoot, adaptivePackage.codingScheme.fixture), "utf8"),
    readFile(resolve(fixtureRoot, adaptivePackage.player.fixture), "utf8")
  ]);
  assert.equal(
    createHash("sha256").update(originalUnitDocument).digest("hex"),
    adaptivePackage.unit.sha256
  );
  const unitDocument = originalUnitDocument.replace(
    '<input id="var1"',
    '<input required id="var1"'
  );
  assert.notEqual(unitDocument, originalUnitDocument);
  const codingSchemeDocument = Buffer.from(
    codingSchemeBase64.trim(),
    "base64"
  ).toString("utf8");
  assert.equal(
    createHash("sha256").update(codingSchemeDocument).digest("hex"),
    adaptivePackage.codingScheme.sha256
  );
  const playerDocument = brotliDecompressSync(
    Buffer.from(playerBase64, "base64")
  ).toString("utf8");
  assert.equal(
    createHash("sha256").update(playerDocument).digest("hex"),
    adaptivePackage.player.sha256
  );
  const sourcePackage = createStoredZipBuffer([
    {
      fileName: "export/booklets/CY_Bklt_Adap-1.xml",
      content: restrictedBookletDocument
    },
    { fileName: "export/booklets/Adaptive-Timed-Expiry.xml", content: expiringBookletDocument },
    { fileName: "export/booklets/Adaptive-Manual.xml", content: manualBooklet },
    { fileName: "export/units/Unit2.xml", content: unitDocument },
    {
      fileName: "export/schemes/coding-scheme.vocs.json",
      content: codingSchemeDocument
    },
    {
      fileName: "export/players/verona-player-simple-6.0.html",
      content: playerDocument
    }
  ]);

  const admin = await sendJson(`${baseUrl}/api/v1/admin/auth/sign-in`, {
    username: "demo-admin", password: "demo-admin-password"
  }, { status: 200 });
  const token = (await admin.json()).sessionToken;
  const tenantKey = "demo-tenant";
  const workspaceKey = "adaptive-runtime-smoke";
  const loginKey = "adaptive-runtime-participant";
  const bookletKey = adaptivePackage.booklet.bookletKey;
  const expiryScenarios = [
    { mode: "run-hot-return", nextUnit: "Finish Unit", locked: true },
    { mode: "run-simulation", nextUnit: "Finish Unit", locked: true },
    { mode: "run-demo", nextUnit: "Ⓒ Professional Unit", locked: false },
    { mode: "run-review", nextUnit: "Ⓒ Professional Unit", locked: false }
  ];
  await sendJson(`${baseUrl}/api/v1/tenants/${tenantKey}/workspaces`, {
    workspaceKey, displayName: "Adaptive runtime smoke"
  }, { token });
  const workspaceUrl = `${baseUrl}/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}`;
  const upload = await sendJson(workspaceUrl + "/files", {
    fileName: "current-adaptive-runtime-browser-smoke.zip",
    mediaType: "application/zip",
    sourceDocument: `data:application/zip;base64,${sourcePackage.toString("base64")}`
  }, { token });
  const archive = (await upload.json()).archiveReport;
  assert.ok(archive, "The native upload must classify the whole official adaptive package.");
  assert.equal(archive.rejectedCount, 0, JSON.stringify(archive));
  assert.equal(archive.importedCount, 6);
  await sendJson(workspaceUrl + "/participant-roster", { rosterText:
    nativeFixtureXml("Testtakers", "testcenter-testtaker-xml/18.0",
      '<Metadata/><Group id="adaptive-runtime" label="Adaptive Runtime">' +
      '<Login name="' + loginKey + '" mode="run-hot-restart"><Booklet>' + bookletKey + '</Booklet></Login>' +
      '<Login name="adaptive-immediate" mode="run-hot-restart"><Booklet>' + bookletKey + '</Booklet></Login>' +
      manualModes.map(mode => `<Login name="manual-${mode}" mode="${mode}">` +
        `<Booklet state="bonus:yes">${manualKey}</Booklet><Booklet state="bonus:no">${manualKey}</Booklet></Login>`).join("") +
      expiryScenarios.map(({ mode }) => '<Login name="adaptive-' + mode + '" mode="' + mode +
        '"><Booklet>' + expiringBookletKey + '</Booklet></Login>').join("") + '</Group>')
  }, { token });
  const start = async (target, user, booklet, bonus = null) => {
    target.setDefaultTimeout(15_000);
    await target.goto(baseUrl + "/app");
    await target.getByRole("textbox", { name: "Anmeldename", exact: true }).fill(user);
    const signed = nativeBrowserReply(target, "PUT", "/session/login");
    const opened = nativeBrowserReply(target, "PUT", "/test", 201);
    await target.locator('[data-cy="login-user"]').click();
    const response = await signed;
    assert.equal(response.status(), 200, await response.text());
    const identity = await response.json();
    assert.equal(identity.loginName, user);
    const key = booklet.toUpperCase();
    const choices = bonus ? [key + "#bonus:yes", key + "#bonus:no"] : [key];
    assert.deepEqual(identity.claims.test.map(row => row.id), choices);
    if (identity.claims.review || choices.length > 1) {
      const selected = bonus ? key + "#bonus:" + bonus : key;
      await target.locator('[data-cy="booklet-' + selected + '"]').getByRole("button").click();
    }
    const id = await (await opened).text();
    assert.match(id, /^[1-9][0-9]*$/u);
    return id;
  };
  const nav = target => target.locator('[data-cy="unit-navigation-forward"]');
  const menu = target => target.locator('[data-cy="unit-menu"]');
  const unitButton = (target, title) => target.locator('[data-cy="unit-menu-unitbutton-' + title + '"]');
  const player = target => target.frameLocator("iframe.unitHost");
  const currentTitle = (target, title) => target.locator("iframe.unitHost").and(target.locator('[title="' + title + '"]'));
  const time = target => target.locator('[data-cy="time-value"]');
  const timerPath = id => "/test/" + id + "/timer";
  const clockReply = (target, id, action) => {
    const pending = target.waitForResponse(response => response.request().method() === "PATCH" &&
      new URL(response.url()).pathname === timerPath(id) && response.request().postDataJSON().action === action);
    void pending.catch(() => {});
    return pending;
  };
  const routeByScore = async target => {
    const frame = player(target);
    for (const id of ["var3", "var4"]) {
      await frame.locator("#" + id).fill("3");
      await frame.locator("#" + id).dispatchEvent("keyup", { key: "3", code: "Digit3" });
    }
  };
  const readState = id => {
    const database = new DatabaseSync(sqliteFile, { readOnly: true });
    try {
      database.exec("PRAGMA busy_timeout=1000");
      const row = database.prepare(
        'SELECT t.original_test_state_json AS state, t.test_run_id AS runId, ' +
        "json_extract(t.original_result_state_json, '$.nativeTestletTimers') AS timers " +
        'FROM original_test_numbers n JOIN test_runs t ON t.test_run_id=n.test_run_id WHERE n.test_number=?'
      ).get(id);
      assert.ok(row, "Native adaptive run must exist.");
      const { parts } = database.prepare(
        "SELECT coalesce(sum(json_array_length(unit_json, '$.parts')), 0) AS parts " +
        "FROM original_native_units WHERE test_run_id=?"
      ).get(row.runId);
      return { runId: row.runId, state: JSON.parse(row.state), timers: JSON.parse(row.timers ?? "{}"), parts };
    } finally { database.close(); }
  };
  const enterProfessional = async (target, id, clickNext = () => nav(target).click()) => {
    await clickNext();
    const lock = target.locator("tc-code-input.unit-lock-code");
    await lock.waitFor();
    assert.equal(await time(target).count(), 0);
    assert.equal(Object.keys(readState(id).timers).length, 0);
    const enter = clockReply(target, id, "enter");
    await lock.locator("input").fill("route");
    await lock.getByRole("button", { name: "Weiter", exact: true }).click();
    const response = await enter;
    assert.equal(response.status(), 200, await response.text());
    await player(target).locator("#var1").waitFor();
    await time(target).waitFor();
    return response.json();
  };

  const testNumber = await start(page, loginKey, bookletKey);
  await currentTitle(page, "Decision Unit").waitFor();
  await player(page).locator("#var3").waitFor();
  await menu(page).click();
  await unitButton(page, "Ⓐ Beginner Unit").waitFor();
  assert.equal(await unitButton(page, "Ⓒ Professional Unit").count(), 0);
  assert.equal(await unitButton(page, "Ⓑ Advanced Unit").count(), 0);
  await menu(page).click();
  await routeByScore(page);
  await menu(page).click();
  await unitButton(page, "Ⓒ Professional Unit").waitFor();
  assert.equal(await unitButton(page, "Ⓐ Beginner Unit").count(), 0);
  await menu(page).click();
  const clock = await enterProfessional(page, testNumber);
  assert.equal(clock.testletKey, "stage1-professional");
  assert.equal(Date.parse(clock.expiresAt) - Date.parse(clock.startedAt), 120_000);
  const partial = page.waitForResponse(response => response.request().method() === "PATCH" &&
    new URL(response.url()).pathname === "/test/" + testNumber + "/unit/professional-unit/state" &&
    response.request().postDataJSON().newState.some(row => row.key === "RESPONSE_PROGRESS" && row.content === "some"));
  void partial.catch(() => {});
  await player(page).locator("#var2").fill("Partly answered");
  await player(page).locator("#var2").dispatchEvent("keyup", { key: "d", code: "KeyD" });
  assert.equal((await partial).status(), 200);
  await nav(page).click();
  const denied = page.getByRole("dialog");
  await denied.waitFor();
  assert.match(await denied.innerText(), /Es müssen erst alle Teilaufgaben bearbeitet werden./u);
  assert.equal(readState(testNumber).timers["stage1-professional"].status, "running");
  await denied.getByRole("button").last().click();
  const saved = nativeBrowserReply(page, "PUT", path => path.startsWith("/test/" + testNumber + "/unit/") &&
    path.endsWith("/response"), 201);
  await player(page).locator("#var1").fill("complete");
  await player(page).locator("#var1").dispatchEvent("keyup", { key: "e", code: "KeyE" });
  await saved;
  await nav(page).click();
  await currentTitle(page, "Finish Unit").waitFor();
  await time(page).waitFor({ state: "hidden" });
  await menu(page).click();
  assert.equal(await unitButton(page, "Ⓒ Professional Unit").isDisabled(), true);
  await menu(page).click();
  await pollUntil(() => {
    const { state, timers } = readState(testNumber);
    return state.CURRENT_UNIT_ID === "finish-unit" && timers["stage1-professional"]?.status === "cancelled";
  }, "Durable native timer cancellation and transition to Finish Unit");
  const { state: finalState, runId } = readState(testNumber);
  assert.equal(JSON.parse(finalState.BOOKLET_STATES).level, "professional");
  assert.ok(JSON.parse(finalState.TESTLETS_CLEARED_CODE).includes("stage1-professional"));
  assert.ok(JSON.parse(finalState.TESTLETS_LOCKED_AFTER_LEAVE).includes("stage1-professional"));
  const logs = await fetch(workspaceUrl + "/test-logs?testRunId=" + encodeURIComponent(runId) + "&limit=100",
    { headers: { authorization: "Bearer " + token } });
  assert.equal(logs.status, 200);
  assert.ok((await logs.json()).items.length > 0);
  console.log("adaptive_native=auto-branch-code-incomplete-leave-lock:passed");

  // Leave directly from the second input, without opening the unit menu
  // or waiting for the keyboard debounce to choose the correct testlet.
  const immediate = await browser.newContext();
  try {
    const learner = await immediate.newPage();
    const id = await start(learner, "adaptive-immediate", bookletKey);
    await currentTitle(learner, "Decision Unit").waitFor();
    await player(learner).locator("#var3").waitFor();
    const button = await nav(learner).boundingBox();
    assert.ok(button);
    // Both inputs are necessary to exceed 2. A single correct value must
    // never allow the branch to hide a lost second edit.
    for (const [field, value] of [["var3", "1"], ["var4", "2"]]) {
      await player(learner).locator("#" + field).pressSequentially(value);
    }
    const entered = await enterProfessional(learner, id,
      () => learner.mouse.click(button.x + button.width / 2, button.y + button.height / 2));
    assert.equal(entered.testletKey, "stage1-professional");
    await currentTitle(learner, "Ⓒ Professional Unit").waitFor();
    console.log("adaptive_native=immediate-branch-after-last-input:passed");
    const database = new DatabaseSync(sqliteFile, {readOnly: true});
    try {
      database.exec("PRAGMA busy_timeout=1000");
      const readDecision = database.prepare(
        "SELECT u.unit_json AS unit FROM original_test_numbers n JOIN original_native_units u " +
        "ON n.test_run_id = u.test_run_id WHERE n.test_number = ? AND u.unit_name = 'decision-unit'"
      );
      await pollUntil(() => {
        const row = readDecision.get(id);
        const content = row && JSON.parse(row.unit).parts.find(part => part.id === "answers")?.content;
        if (!content) return false;
        const values = JSON.parse(content);
        return [["var3", "1"], ["var4", "2"]].every(([field, value]) => values.some(
          entry => entry.id === field && entry.value === value && entry.status === "VALUE_CHANGED"));
      }, "Both answers saved in the decision unit");
    } finally { database.close(); }
    console.log("adaptive_native=both-inputs-saved-after-immediate-branch:passed");
  } finally {
    await immediate.close();
  }

  const manualMenu = learner => {
    const lists = async (level, bonus) => {
      await unitButton(learner, level).waitFor();
      await unitButton(learner, "Ⓧ Bonus Unit").waitFor({state: bonus ? "visible" : "hidden"});
      const titles = await learner.locator('[data-cy^="unit-menu-unitbutton-"]').evaluateAll(buttons =>
        buttons.map(button => button.getAttribute("data-cy").slice("unit-menu-unitbutton-".length)));
      assert.deepEqual(titles, ["Decision Unit", level, ...(bonus ? ["Ⓧ Bonus Unit"] : [])]);
    };
    const change = async (key, value) => {
      const option = learner.locator(`[data-cy="select-booklet-state:${key}:${value}"]`);
      await learner.locator(`[data-cy="select-booklet-state:${key}"]`).click();
      await option.click();
      await option.waitFor({state: "hidden"});
    };
    return {lists, change};
  };

  for (const mode of manualModes) {
    const context = await browser.newContext();
    try {
      const learner = await context.newPage();
      const id = await start(learner, "manual-" + mode, manualKey, "yes");
      await currentTitle(learner, "Decision Unit").waitFor();
      await player(learner).locator("#var3").waitFor();
      await menu(learner).click();
      const {lists, change} = manualMenu(learner);
      await lists("Ⓐ Beginner Unit", true);
      await change("bonus", "no");
      await lists("Ⓐ Beginner Unit", false);
      await change("level", "advanced");
      await lists("Ⓑ Advanced Unit", false);
      await change("level", "professional");
      await lists("Ⓒ Professional Unit", false);
      await change("bonus", "yes");
      await lists("Ⓒ Professional Unit", true);
      console.log("adaptive_native=" + mode + ":manual-level-and-bonus-options:passed");
      await unitButton(learner, "Ⓒ Professional Unit").click();
      await currentTitle(learner, "Ⓒ Professional Unit").waitFor();
      await player(learner).locator("#var3").waitFor();
      await nav(learner).click();
      await currentTitle(learner, "Ⓧ Bonus Unit").waitFor();
      await player(learner).locator("#var3").waitFor();
      assert.deepEqual(readState(id).timers, {});
      console.log("adaptive_native=" + mode + ":manual-path-opens-professional-and-bonus:passed");
      const database = new DatabaseSync(sqliteFile, { readOnly: true });
      try {
        database.exec("PRAGMA busy_timeout=1000");
        const transitions = database.prepare(
          "SELECT log_content AS value FROM participant_test_logs " +
          "WHERE test_run_id = ? AND log_key = 'BOOKLET_STATES' ORDER BY timestamp, rowid"
        );
        const { runId } = readState(id);
        const trial = mode === "run-trial";
        const expected = trial ? [
          {level: "beginner", bonus: "yes"}, {level: "beginner", bonus: "no"},
          {level: "advanced", bonus: "no"}, {level: "professional", bonus: "no"},
          {level: "professional", bonus: "yes"}
        ] : [];
        if (trial) {
          await pollUntil(() => readState(id).state?.CURRENT_UNIT_ID === "bonus-unit" &&
            transitions.all(runId).length >= expected.length, "Trial state transitions and bonus navigation");
        }
        const state = readState(id).state?.BOOKLET_STATES;
        assert.deepEqual(state && JSON.parse(state), expected.at(-1));
        assert.deepEqual(transitions.all(runId).map(row => JSON.parse(JSON.parse(row.value))), expected);
        console.log("adaptive_native=" + mode + ":manual-state-history:passed");
      } finally {database.close();}
    } finally {await context.close();}
  }

  for (const mode of manualModes) {
    const context = await browser.newContext();
    try {
      const learner = await context.newPage();
      const id = await start(learner, "manual-" + mode, manualKey, "no");
      const {lists, change} = manualMenu(learner);
      await currentTitle(learner, "Decision Unit").waitFor();
      await player(learner).locator("#var3").waitFor();
      await menu(learner).click();
      await lists("Ⓐ Beginner Unit", false);
      await change("level", "professional");
      await change("bonus", "yes");
      await lists("Ⓒ Professional Unit", true);
      await unitButton(learner, "Ⓒ Professional Unit").click();
      await currentTitle(learner, "Ⓒ Professional Unit").waitFor();
      await player(learner).locator("#var3").waitFor();
      await menu(learner).click();
      await change("level", "advanced");
      await lists("Ⓑ Advanced Unit", true);
      // Changing the menu must not unload the open task. The next click
      // uses the new path even though the previous unit is no longer listed.
      assert.equal(await currentTitle(learner, "Ⓒ Professional Unit").isVisible(), true);
      await nav(learner).click();
      await currentTitle(learner, "Ⓑ Advanced Unit").waitFor();
      await player(learner).locator("#var3").waitFor();
      console.log("adaptive_native=" + mode + ":manual-change-while-unit-is-open:passed");
      if (mode === "run-trial") {
        await pollUntil(() => readState(id).state?.CURRENT_UNIT_ID === "advanced-unit",
          "Trial records the new active unit before reload");
      }
      await learner.reload();
      const resumed = mode === "run-trial" ? "Ⓐ Beginner Unit" : "Decision Unit";
      await currentTitle(learner, resumed).waitFor();
      await player(learner).locator("#var3").waitFor();
      await menu(learner).click();
      await lists("Ⓐ Beginner Unit", false);
      console.log("adaptive_native=" + mode + ":reload-restores-no-bonus-preset:passed");
    } finally {await context.close();}
  }

  for (const { mode, nextUnit, locked } of expiryScenarios) {
    const context = await browser.newContext();
    try {
      const learner = await context.newPage();
      const saves = [];
      learner.on("request", request => {
        if (request.method() === "PUT" && new URL(request.url()).pathname.endsWith("/response")) saves.push(request);
      });
      const id = await start(learner, "adaptive-" + mode, expiringBookletKey);
      await player(learner).locator("#var3").waitFor();
      if (mode === "run-review" || mode === "run-demo") {
        await menu(learner).click();
        await unitButton(learner, "Ⓐ Beginner Unit").waitFor();
        await learner.locator('[data-cy="select-booklet-state:level"]').click();
        await learner.locator('[data-cy="select-booklet-state:level:professional"]').click();
        await unitButton(learner, "Ⓒ Professional Unit").waitFor();
        assert.equal(await unitButton(learner, "Ⓐ Beginner Unit").count(), 0);
        await menu(learner).click();
      } else {
        await routeByScore(learner);
        await menu(learner).click();
        await unitButton(learner, "Ⓒ Professional Unit").waitFor();
        assert.equal(await learner.locator('[data-cy="select-booklet-state:level"]').count(), 0);
        await menu(learner).click();
      }
      const entered = await enterProfessional(learner, id);
      assert.equal(Date.parse(entered.expiresAt) - Date.parse(entered.startedAt), 12_000);
      const expiry = clockReply(learner, id, "expire");
      if (mode === "run-hot-return") {
        const resume = clockReply(learner, id, "enter");
        await learner.reload();
        await currentTitle(learner, "Ⓒ Professional Unit").waitFor();
        const restored = await (await resume).json();
        assert.equal(restored.startedAt, entered.startedAt);
        assert.equal(restored.expiresAt, entered.expiresAt);
        await time(learner).waitFor();
      }
      assert.equal((await expiry).status(), 200);
      await time(learner).waitFor({ state: "hidden", timeout: 22_000 });
      await currentTitle(learner, nextUnit).waitFor();
      const { timers, parts } = readState(id);
      assert.equal(timers["stage1-professional"].status, "expired");
      assert.deepEqual(Object.keys(timers), ["stage1-professional"]);
      await menu(learner).click();
      assert.equal(await unitButton(learner, "Ⓒ Professional Unit").isDisabled(), locked);
      if (mode === "run-hot-return") {
        assert.ok(saves.length > 0 && parts > 0);
      } else {
        assert.equal(saves.length, 0, mode + " must keep answers local");
        assert.equal(parts, 0, mode + " must not produce response parts");
      }
      console.log("adaptive_native=" + mode + ":expiry:" + (locked ? "locked" : "advisory") + ":passed");
    } finally {
      await context.close();
    }
  }
} finally {
  await browser?.close();
  await stopChild(child);
}

for (const profile of ["19.0", "19.2"]) await checkAdaptiveResponses(profile);
process.stdout.write("Adaptive native browser smoke passed current routing and composed restrictions.\n");
