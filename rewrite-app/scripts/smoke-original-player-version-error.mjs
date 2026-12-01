import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { setTimeout as delay } from "node:timers/promises";
import { localDemoSourcePackage } from "../apps/api/dist/apps/api/src/local-demo-bootstrap.js";
import { waitForMaterialDialog } from "./material-dialog-ready.mjs";
import {
  launchOwnedNativeParticipant, nativeBrowserReply, nativeFixtureXml as xml, withOwnedNativeParticipantBrowser
} from "./native-participant-browser-fixture.mjs";
import { playerVersionErrorPlayer } from "./player-version-error-fixture.mjs";
import { assertOriginalVisualBrowser, loadOriginalVisualReference } from "./qualified-original-visuals.mjs";
import { raceWithSmokeDeadline } from "./smoke-deadline.mjs";

const reference = await loadOriginalVisualReference("original-player-version-error");
assert.equal(reference.referenceRevision, "ee2ab9ab64bd91209ef8534bbe6005838024e46d");
const requestedCase = process.env.UI_SMOKE_ONLY_CASE;
const cases = Object.entries(reference.cases).filter(([key]) => !requestedCase || key === requestedCase);
assert.ok(cases.length);
const casePattern = /^(missing|unsupported)-run-hot-return-(Primar|Sekundar|Erwachsene)-(desktop|mobile)-forbidden-false$/;
const tenantKey = "native-version-error";
const bookletName = "OWNED-EXIT";
const unitName = "UNIT-INTRO";
const seedAnswers = new Map();
const demo = JSON.parse(localDemoSourcePackage.sourceDocument);
const desktop = { width: 1280, height: 720 };
const mobile = { width: 390, height: 844 };
const referenceFields = ["box", "titleBox", "contentBox", "expansion", "icon", "actions"];
const saveFailure = process.env.UI_SMOKE_RUNTIME_SAVE_FAILURE;
const logFailure = process.env.UI_SMOKE_VERSION_LOG_FAILURE;
const laterScriptsUnavailable = process.env.UI_SMOKE_RUNTIME_DIALOG_FAILURE === "true";
const deliveryFailure = saveFailure || logFailure;
const mode = saveFailure ? `save-${saveFailure}` : logFailure ? `log-${logFailure}` :
  laterScriptsUnavailable ? "eager-dialog" : "native";
const scenario = "original-player-version-error-" + mode + (requestedCase ? "-" + requestedCase : "");
assert.ok(!deliveryFailure || ["delay", "reject"].includes(deliveryFailure));
assert.ok(!saveFailure || !logFailure);
const actorName = key => key.toLowerCase();
const exactAnswer = key => `Previously saved ${key} Ω  whitespace`;

async function seed({ services, password }) {
  await services.platform.createTenant({ tenantKey, displayName: "Owned Verona errors" });
  for (const variant of ["missing", "unsupported"]) {
    const keys = cases.map(([key]) => key).filter(key => key.startsWith(variant + "-"));
    if (!keys.length) continue;
    const workspaceKey = variant;
    await services.platform.createWorkspace({ tenantKey, workspaceKey, displayName: variant });
    const upload = (fileName, sourceDocument, mediaType = "application/xml") => services.contentIntake.uploadWorkspaceFile({
      tenantKey, workspaceKey, fileName, sourceDocument, mediaType
    });
    const playerDelay = laterScriptsUnavailable || logFailure ? 2500 : 0;
    const player = playerVersionErrorPlayer(demo.playerEntries[0].html, variant, playerDelay);
    await upload("testcenter-demo-player-1.0.html", player, "text/html");
    await upload("unit.xml", xml("Unit", "unit-xml/17.6", `<Metadata><Id>${unitName}</Id><Label>Logo Aufgabe</Label></Metadata>` +
      '<Definition player="testcenter-demo-player@1.0.0">' + demo.bookletEntries[0].unitEntries[0].unitDefinition + '</Definition>'));
    const settings = { silent_mode: "FALSE", force_presentation_complete: "ALWAYS", force_response_complete: "ALWAYS",
      toolbar_show_unit_list: "FALSE", toolbar_show_fullscreen_button: "FALSE", toolbar_show_reload_button: "FALSE",
      navbar_unit_label: "HIDDEN", navbar_page_label: "HIDDEN", lock_test_on_termination: "OFF",
      unit_state_buffer_time: "100", unit_responses_buffer_time: "100" };
    const configuration = Object.entries(settings).map(([key, value]) => `<Config key="${key}">${value}</Config>`).join("");
    const imported = await upload("booklet.xml", xml("Booklet", "testcenter-booklet-xml/18.0",
      `<Metadata><Id>${bookletName}</Id><Label>Logo Testheft</Label></Metadata><BookletConfig>${configuration}</BookletConfig>` +
      `<Units><Testlet id="timed" label="Zeitblock"><Restrictions><TimeMax minutes="5" leave="forbidden"/>` +
      `<LockAfterLeaving scope="unit" confirm="true"/></Restrictions><Unit id="${unitName}" label="Logo Aufgabe"/></Testlet></Units>`));
    assert.equal(imported.workspaceAvailability.status, "available");
    const logins = keys.map(key => {
      const [, , theme] = key.match(casePattern);
      return `<Login name="${actorName(key)}" pw="${password}" mode="run-hot-return"><Booklet>${bookletName}</Booklet>` +
        `<ViewSettings><theme>${theme}</theme></ViewSettings></Login>`;
    });
    await upload("roster.xml", xml("Testtakers", "testcenter-testtaker-xml/18.0",
      `<Metadata/><Group id="OWNED.VERSION.${variant.toUpperCase()}" label="Exit Group">${logins.join("")}</Group>`));
    for (const key of keys) {
      const identity = await services.originalSession.login({ name: actorName(key), password });
      const testNumber = await services.originalTest.create({ token: identity.token, bookletName });
      const unit = { token: identity.token, testNumber, unitName };
      await services.originalUnit.patchState({ ...unit, body: { originalUnitId: unitName, newState: [
        { key: "PRESENTATION_PROGRESS", content: "some", timeStamp: 11 },
        { key: "RESPONSE_PROGRESS", content: "none", timeStamp: 12 }
      ] } });
      const answer = exactAnswer(key);
      await services.originalUnit.putResponse({ ...unit, body: { dataParts: { answer }, timeStamp: 13, responseType: "" } });
      seedAnswers.set(key, testNumber);
    }
  }
}

function persisted(db, id) {
  const row = db.prepare(`SELECT t.original_test_state_json controller, t.locked, t.test_run_id runId,
    json_extract(t.original_result_state_json,'$.nativeTestletTimers') timers, u.unit_json unit,
    (SELECT COUNT(*) FROM participant_test_logs l
     WHERE l.test_run_id=t.test_run_id AND l.log_key='CONTROLLER' AND l.log_content='"ERROR"') errorCount
    FROM test_runs t JOIN original_test_numbers n ON t.test_run_id=n.test_run_id
    JOIN original_native_units u ON t.test_run_id=u.test_run_id AND u.unit_name=? WHERE n.test_number=?`).get(unitName, id);
  assert.ok(row);
  const unit = JSON.parse(row.unit);
  return { ...row, controller: JSON.parse(row.controller || "{}"), timers: JSON.parse(row.timers || "{}"),
    unit: { parts: unit.parts, presentation: unit.state.PRESENTATION_PROGRESS, response: unit.state.RESPONSE_PROGRESS } };
}

async function waitErrorCount(db, id, count) {
  let state;
  for (let attempt = 0; attempt < 120; attempt++) {
    state = persisted(db, id);
    if (state.errorCount === count) return state;
    await delay(100);
  }
  assert.equal(state.errorCount, count, `Expected ${count} durable controller errors for test ${id}.`);
}

async function measure(page, dialog, output, key, phase) {
  await waitForMaterialDialog(page);
  // The reference is unhovered. A reloaded mobile dialog can place its
  // action directly under the pointer left behind by the reload click.
  await page.mouse.move(2, 2);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForFunction(() => document.getAnimations().filter(animation =>
    animation.effect?.getComputedTiming().iterations !== Infinity).every(animation => !animation.pending && animation.playState !== "running"));
  await page.screenshot({path:join(output, `${key}-${phase}.png`), fullPage:true});
  return dialog.evaluate(node => {
    const read = element => {
      const box = element.getBoundingClientRect(), style = getComputedStyle(element);
      return { x: box.x, y: box.y, width: box.width, height: box.height, font: style.font, color: style.color,
        background: style.backgroundColor, padding: style.padding, margin: style.margin, borderRadius: style.borderRadius, boxShadow: style.boxShadow };
    };
    const title = node.querySelector("[mat-dialog-title]"), content = node.querySelector("mat-dialog-content");
    const buttons = Array.from(node.querySelectorAll("button")).filter(button => getComputedStyle(button).visibility === "visible");
    return { role: node.getAttribute("role"), box: read(node), title: title.textContent.trim(), titleBox: read(title),
      contentBox: read(content), introText: content.querySelector(":scope > p").textContent.trim(), expansion: read(node.querySelector("mat-expansion-panel")),
      icon: read(title.querySelector("mat-icon")), actions: read(node.querySelector("mat-dialog-actions")),
      buttons: buttons.map(button => ({ text: button.textContent.trim(), box: read(button) })) };
  });
}

function compare(actual, expected, key) {
  for (const field of referenceFields) assert.deepEqual(actual[field], expected.collapsedDialog[field], `${key}/${field}`);
  assert.deepEqual(actual.buttons, expected.collapsedDialog.buttons.map(({text, box}) => ({text, box})), key);
  assert.equal(actual.role, expected.collapsedDialog.role);
  assert.equal(actual.title, expected.collapsedDialog.title);
  assert.equal(actual.introText, expected.introText);
}

function installFault(context, id) {
  if (!deliveryFailure) return;
  const go = Promise.withResolvers(), arrived = Promise.withResolvers();
  const attempts = [];
  const requests = new WeakMap();
  context.on("response", response => {
    const attempt = requests.get(response.request());
    if (attempt) attempt.status = response.status();
  });
  context.on("requestfailed", request => {
    const attempt = requests.get(request);
    if (attempt) attempt.failure = request.failure()?.errorText;
  });
  let armed = true, targeted;
  const path = saveFailure ? `/test/${id}/unit/${unitName}/state` : `/test/${id}/state`;
  const install = context.route(url => url.pathname === path, async route => {
    const request = route.request();
    if (request.method() !== "PATCH") return route.continue();
    const body = request.postDataJSON();
    const rows = saveFailure ? body.newState : body;
    const expected = saveFailure ? { key: "PLAYER", content: "LOADING" } : { key: "CONTROLLER", content: "ERROR" };
    const delivery = await request.headerValue("x-native-delivery-id");
    if (!targeted && rows.some(row => row.key === expected.key && row.content === expected.content)) targeted = delivery;
    if (!targeted || delivery !== targeted) return route.continue();
    const attempt = { delivery, body, phase: armed ? "fault" : "recovery" };
    assert.match(delivery, /^[0-9a-f-]{36}$/);
    requests.set(request, attempt);
    attempts.push(attempt);
    arrived.resolve();
    if (!armed) {
      const response = await route.fetch();
      attempt.status = response.status();
      return route.fulfill({response});
    }
    if (deliveryFailure === "reject") return route.fulfill({ status:503, contentType:"application/json", body:'{"error":"owned_unavailable"}' });
    await go.promise;
    // The original document can cancel its held request in pagehide. It is
    // the replay from the new document that must deliver the retained packet.
    await route.abort("failed").catch(() => {});
  });
  return {
    install, arrived: arrived.promise, attempts,
    release() { armed = false; go.resolve(); }
  };
}

async function proveEagerDialog(context, page) {
  if (!laterScriptsUnavailable) return;
  const lateScripts = [];
  const matcher = /(?:owned-blocked-script|chunk-[A-Z0-9]+)\.js(?:\?|$)/i;
  const blocker = async route => {
    lateScripts.push(new URL(route.request().url()).pathname);
    await route.abort("failed");
  };
  await context.route(matcher, blocker);
  const negativeControl = await page.evaluate(async () => {
    try { await import('/owned-blocked-script.js'); }
    catch (error) { return error.name === 'TypeError'; }
    return false;
  });
  assert.equal(negativeControl, true);
  return async () => {
    await context.unroute(matcher, blocker);
    assert.deepEqual(lateScripts, ["/owned-blocked-script.js"]);
    return {ownedScriptBlocked:true, dialogScriptRequests:0};
  };
}

await withOwnedNativeParticipantBrowser({scenario, seed, async run({browser, base, password, output, read, sqliteFile}) {
  assertOriginalVisualBrowser(browser, reference);
  const db = new DatabaseSync(sqliteFile, {readOnly:true});
  db.exec("PRAGMA busy_timeout=1000");
  const states = {}, errors = [];
  try {
    for (const [key, expected] of cases) {
      const [,variant,,screen] = key.match(casePattern);
      const context = await browser.newContext({viewport:screen === "desktop" ? desktop : mobile, locale:"de-DE"});
      const page = await context.newPage();
      page.on("pageerror",error => errors.push({key,error:String(error)}));
      const id = seedAnswers.get(key);
      const before = persisted(db, id);
      assert.equal(before.errorCount, 0);
      assert.deepEqual(before.unit, {presentation:"some", response:"none",
        parts:[{id:"answer", content:exactAnswer(key), ts:13, responseType:""}]});
      const fault = installFault(context, id);
      await fault?.install;
      try {
        const actor = await launchOwnedNativeParticipant(page, base, actorName(key), password, bookletName);
        assert.equal(actor.id, id);
        const path = `/test/${id}`;
        await page.waitForURL(new RegExp(`/app/native-test/${id}/u/1(?:[?#]|$)`));
        const address = page.url();
        const iframe = page.locator("iframe.unitHost"), frame = page.frameLocator("iframe.unitHost");
        const priorFrame = await iframe.elementHandle();
        await frame.locator("#demoPlayerAnswer").waitFor();
        const finishEagerCheck = await proveEagerDialog(context, page);
        const dialog = page.locator("mat-dialog-container");
        const heading = dialog.getByRole("heading", {name:expected.collapsedDialog.title, exact:true});
        await heading.waitFor();
        const eagerDialog = await finishEagerCheck?.();
        assert.equal(await frame.locator("#demoPlayerAnswer").isDisabled(), true);
        assert.equal(await page.locator("mat-card").count(), expected.cardCount);
        if (fault) await raceWithSmokeDeadline(fault.arrived, 10_000, () => { throw Error("No native write reached the fault control"); });
        const collapsed = await measure(page, dialog, output, key, "collapsed");
        states[key] = {variant, collapsed, eagerDialog, fault: fault?.attempts};
        compare(collapsed, expected, key);
        assert.equal(await page.evaluate(() => document.activeElement.getAttribute("role")), expected.activeRole);
        await page.keyboard.press("Escape");
        await page.locator(".cdk-overlay-backdrop").click({position:{x:5,y:5}});
        assert.equal(await dialog.count(), 1);
        for (let i=0; i<5; i++) {
          await page.keyboard.press("Tab");
          assert.equal(await dialog.evaluate(node => node.contains(document.activeElement)), true);
        }
        const details = dialog.getByRole("button", {name:"Fehlerdetails", exact:true});
        await details.press("Enter");
        await dialog.getByRole("button", {name:"Fehlerbericht anzeigen", exact:true}).waitFor();
        await dialog.getByRole("heading", {name:`Fehlerbericht: ${expected.collapsedDialog.title}`, exact:true}).waitFor();
        assert.equal(await dialog.locator("mat-expansion-panel h3 + p").textContent(), expected.errorDescription);
        const first = logFailure ? persisted(db,id) : await waitErrorCount(db,id,1);
        assert.equal(first.errorCount, logFailure ? 0 : 1);
        if (!logFailure) assert.equal(first.controller.CONTROLLER, "ERROR");
        assert.equal(first.timers.timed.status, "running");
        assert.deepEqual(first.unit, before.unit);
        assert.equal(first.locked, 0);
        if (fault && deliveryFailure === "reject") {
          const rejected = () => fault.attempts.filter(attempt => attempt.status === 503).length;
          for (let attempt=0; rejected()<3 && attempt<80; attempt++) await delay(100);
          assert.ok(rejected()>=3, "The rejected native delivery must retry.");
        }
        const loaded = nativeBrowserReply(page,"GET",path,200);
        const previousOrigin = await page.evaluate(() => performance.timeOrigin);
        const navigated = page.waitForNavigation({waitUntil:"commit"});
        await dialog.getByRole("button",{name:"Schließen und neu laden",exact:true}).click();
        await navigated;
        fault?.release();
        assert.equal(await (await loaded).request().headerValue("authtoken"),actor.token);
        await page.waitForURL(address);
        assert.notEqual(await page.evaluate(() => performance.timeOrigin), previousOrigin);
        await heading.waitFor();
        assert.equal(await priorFrame.evaluate(node => node.isConnected).catch(() => false), false);
        assert.equal(await iframe.count(), 1);
        assert.equal(await frame.locator("#demoPlayerAnswer").isDisabled(), true);
        compare(await measure(page,dialog,output,key,"reloaded"), expected,key);
        const after = await waitErrorCount(db, id, 2);
        assert.equal(after.runId, first.runId);
        assert.equal(after.controller.CONTROLLER, "ERROR");
        assert.equal(after.locked, first.locked);
        assert.deepEqual(after.timers, first.timers);
        assert.deepEqual(after.unit, before.unit);
        assert.equal((await read(`${path}/unit/${unitName}/alias/${unitName}`, actor.token)).dataParts.answer, exactAnswer(key));
        if (fault) {
          const recovered = () => fault.attempts.some(attempt => attempt.phase === "recovery" && attempt.status === 200);
          for (let attempt=0; !recovered() && attempt<80; attempt++) await delay(100);
          assert.ok(recovered(), "The same native delivery must replay after reload.");
          if (deliveryFailure === "delay") {
            assert.ok(fault.attempts.find(attempt => attempt.phase === "fault")?.failure, "The original in-flight write did not fail.");
          }
          for (const attempt of fault.attempts) assert.deepEqual(attempt.body, fault.attempts[0].body);
        }
        Object.assign(states[key],{sameRun:true, unchangedTimer:true, exactAnswer:true, errorCount:after.errorCount,
          errorCountBeforeReload:first.errorCount, initialErrorCount:before.errorCount, blockedEscapeAndBackdrop:true});
        console.log(`original_player_version_error=${key}:passed`);
      } catch (error) {
        await page.screenshot({path:join(output, `${key}-failure.png`), timeout:3000}).catch(() => {});
        throw error;
      } finally {
        fault?.release();
        await context.close();
      }
    }
    assert.deepEqual(errors,[]);
  } finally {
    db.close();
    await writeFile(join(output,"player-version-error.json"),JSON.stringify({states,errors},null,2)+"\n");
  }
}});
