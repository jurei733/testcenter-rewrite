import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { setTimeout as delay } from "node:timers/promises";
import { localDemoSourcePackage } from "../apps/api/dist/apps/api/src/local-demo-bootstrap.js";
import { waitForMaterialDialog } from "./material-dialog-ready.mjs";
import { readNativeSmokeResponse } from "./native-monitor-smoke-io.mjs";
import { launchOwnedNativeParticipant, nativeBrowserReply, nativeFixtureXml as xml, withOwnedNativeParticipantBrowser } from "./native-participant-browser-fixture.mjs";
import { assertOriginalVisualBrowser, loadOriginalVisualReference } from "./qualified-original-visuals.mjs";
import { runtimeErrorContractCases } from "./runtime-error-contract-fixture.mjs";
import { runtimeErrorPlayer } from "./runtime-error-fixture.mjs";

const reference = await loadOriginalVisualReference("original-runtime-error-contract");
assert.equal(reference.referenceRevision, "ee2ab9ab64bd91209ef8534bbe6005838024e46d");
assert.deepEqual(Object.keys(reference.cases), runtimeErrorContractCases.map(scenario => scenario.key));
const requestedCase = process.env.UI_SMOKE_ONLY_CASE;
const cases = runtimeErrorContractCases.filter(scenario => !requestedCase || scenario.key === requestedCase);
assert.ok(cases.length);
const eagerMode = process.env.UI_SMOKE_RUNTIME_DIALOG_FAILURE === "true";
const outputName = `native-runtime-error-contract-${eagerMode ? "late-scripts-blocked" : "normal"}${requestedCase ? `-${requestedCase}` : ""}`;
const tenantKey = "native-runtime-contract";
const bookletName = "OWNED-EXIT";
const unitName = "UNIT-INTRO";
const operatorName = "owned-runtime-operator";
const demo = JSON.parse(localDemoSourcePackage.sourceDocument);
const actor = scenario => `runtime-${scenario.key.toLowerCase()}`;
const workspaceFor = scenario => /^help-(application|login|booklet)-/.exec(scenario.key)?.[1] || scenario.key;
const runtimeLogKey = scenario => `Runtime Error: ${scenario.code}`;
const secondMessage = "Second owned runtime Ω";
const xmlText = value => value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

function customTexts(texts) {
  const rows = Object.entries(texts).map(([key, text]) => `<CustomText key="${key}">${xmlText(text)}</CustomText>`);
  return rows.length ? `<CustomTexts>${rows.join("")}</CustomTexts>` : "";
}

async function seed({services, password}) {
  await services.adminAuth.bootstrapAdminUser({username: operatorName, password});
  await services.platform.createTenant({tenantKey, displayName:"Owned Verona runtime errors"});
  for (const [workspaceKey, entries] of Object.entries(Object.groupBy(cases, workspaceFor))) {
    const [first] = entries;
    await services.platform.createWorkspace({tenantKey, workspaceKey, displayName:workspaceKey});
    const upload = (fileName, sourceDocument, mediaType = "application/xml") => services.contentIntake.uploadWorkspaceFile({
      tenantKey, workspaceKey, fileName, sourceDocument, mediaType
    });
    await upload("testcenter-demo-player-1.0.html", runtimeErrorPlayer(demo.playerEntries[0].html, first), "text/html");
    await upload("unit.xml", xml("Unit", "unit-xml/17.6", `<Metadata><Id>${unitName}</Id><Label>Logo Aufgabe</Label></Metadata>` +
      '<Definition player="testcenter-demo-player@1.0.0">' + demo.bookletEntries[0].unitEntries[0].unitDefinition + '</Definition>'));
    const config = {silent_mode:"FALSE", force_presentation_complete:"ALWAYS", force_response_complete:"ALWAYS", header_hidden:"FALSE",
      toolbar_show_unit_list:"FALSE", toolbar_show_fullscreen_button:"FALSE", toolbar_show_reload_button:"FALSE", navbar_unit_label:"HIDDEN",
      navbar_page_label:"HIDDEN", lock_test_on_termination:"OFF", unit_state_buffer_time:"100", unit_responses_buffer_time:"100"};
    const fields = Object.entries(config).map(([key, value]) => `<Config key="${key}">${value}</Config>`).join("");
    const imported = await upload("booklet.xml", xml("Booklet", "testcenter-booklet-xml/18.0",
      `<Metadata><Id>${bookletName}</Id><Label>Logo Testheft</Label></Metadata>${customTexts(first.bookletCustomTexts)}<BookletConfig>${fields}</BookletConfig>` +
      '<Units><Testlet id="timed" label="Zeitblock"><Restrictions><TimeMax minutes="5" leave="forbidden"/>' +
      `<LockAfterLeaving scope="unit" confirm="true"/></Restrictions><Unit id="${unitName}" label="Logo Aufgabe"/></Testlet></Units>`));
    assert.equal(imported.workspaceAvailability.status, "available");
    const logins = entries.map(scenario => `<Login name="${actor(scenario)}" pw="${password}" mode="run-hot-return">` +
      `<Booklet>${bookletName}</Booklet><ViewSettings><theme>${scenario.theme}</theme></ViewSettings></Login>`);
    await upload("roster.xml", xml("Testtakers", "testcenter-testtaker-xml/18.0", `<Metadata/>${customTexts(first.loginCustomTexts)}` +
      `<Group id="OWNED.RUNTIME.${workspaceKey.toUpperCase()}" label="Exit Group">${logins.join("")}</Group>`));
  }
}

async function nativeSettings(base, password) {
  const request = async (method, path, body, token) => {
    const response = await readNativeSmokeResponse(base + path, { method, headers: { "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) });
    assert.equal(response.status, 200, method + " " + path);
    return JSON.parse(response.text);
  };
  const {sessionToken} = await request("POST", "/api/v1/admin/auth/sign-in", {username:operatorName, password});
  return customTexts => request("PATCH", "/api/v1/admin/application-settings", {customTexts}, sessionToken);
}

function openStateDatabase(db) {
  db.exec("PRAGMA busy_timeout=1000");
  return {
    durable(id) {
      const row = db.prepare(`SELECT t.test_run_id runId,t.original_test_state_json controller,t.locked,u.unit_json unit,
        json_extract(t.original_result_state_json,'$.nativeTestletTimers') timers
        FROM test_runs t JOIN original_test_numbers n ON t.test_run_id=n.test_run_id
        LEFT JOIN original_native_units u ON t.test_run_id=u.test_run_id AND u.unit_name=? WHERE n.test_number=?`).get(unitName, id);
      assert.ok(row);
      const unit = JSON.parse(row.unit || "null");
      return {runId:row.runId, controller:JSON.parse(row.controller || "{}"), locked:row.locked,
        timers:JSON.parse(row.timers || "{}"), progress:unit && {parts:unit.parts,
          presentation:unit.state.PRESENTATION_PROGRESS, response:unit.state.RESPONSE_PROGRESS}, player:unit?.state.PLAYER};
    },
    logs(runId, logKey) {
      return db.prepare("SELECT log_content content FROM participant_test_logs WHERE test_run_id=? AND log_key=? ORDER BY rowid")
        .all(runId, logKey).map(row => JSON.parse(row.content));
    }
  };
}

async function converge(read, predicate, label) {
  let value;
  for (let attempt=0;attempt<120;attempt++) {
    value = await read();
    if (predicate(value)) return value;
    await delay(100);
  }
  assert.ok(predicate(value), label + " did not settle: " + JSON.stringify(value));
}

async function armEagerProof(context, page) {
  if (!eagerMode) return;
  const lateScripts = [];
  const origin = new URL(page.url()).origin;
  const matcher = url => url.origin === origin && /\.(?:mjs|js)$/i.test(url.pathname);
  const blocker = async route => {
    lateScripts.push(new URL(route.request().url()).pathname);
    await route.abort("failed");
  };
  await context.route(matcher, blocker);
  assert.equal(await page.evaluate(async () => {
    try { await import('/owned-blocked-script.js'); }
    catch (error) { return error.name === 'TypeError'; }
    return false;
  }), true);
  return async () => {
    assert.deepEqual(lateScripts, ["/owned-blocked-script.js"]);
    await context.unroute(matcher, blocker);
    return {ownedScriptBlocked:true, dialogScriptRequests:0};
  };
}

async function capture(page, dialog, output, key) {
  await waitForMaterialDialog(page);
  await page.mouse.move(2, 2);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForFunction(() => document.getAnimations().filter(animation =>
    animation.effect?.getComputedTiming().iterations !== Infinity).every(animation => !animation.pending && animation.playState !== "running"));
  await page.screenshot({path:join(output, `${key}-collapsed.png`), fullPage:true});
  return dialog.evaluate(node => {
    const read = element => {
      const box = element.getBoundingClientRect(), style = getComputedStyle(element);
      return {x:box.x, y:box.y, width:box.width, height:box.height, font:style.font, color:style.color, background:style.backgroundColor,
        padding:style.padding, margin:style.margin, borderRadius:style.borderRadius, boxShadow:style.boxShadow};
    };
    const title = node.querySelector("[mat-dialog-title]"), content = node.querySelector("mat-dialog-content"), intro = content.querySelector(":scope > p");
    const buttons = Array.from(node.querySelectorAll("button")).filter(button => getComputedStyle(button).visibility === "visible");
    return {role:node.getAttribute("role"), box:read(node), title:title.textContent.trim(), titleBox:read(title), contentBox:read(content),
      expansion:read(node.querySelector("mat-expansion-panel")), icon:read(title.querySelector("mat-icon")), actions:read(node.querySelector("mat-dialog-actions")),
      introText:intro.innerText.trim(), introWhiteSpace:getComputedStyle(intro).whiteSpace, activeRole:document.activeElement.getAttribute("role"),
      buttons:buttons.map(button => ({text:button.textContent.trim(), box:read(button)}))};
  });
}

function compare(actual, expected, key) {
  for (const field of ["box", "titleBox", "contentBox", "expansion", "icon", "actions", "role", "title"]) {
    assert.deepEqual(actual[field], expected.collapsedDialog[field], `${key}/${field}`);
  }
  assert.deepEqual(actual.buttons, expected.collapsedDialog.buttons.map(({text, box}) => ({text, box})), key);
  assert.equal(actual.introText, expected.introText, `${key}/help-text`);
  assert.equal(actual.introWhiteSpace, expected.introWhiteSpace, `${key}/help-whitespace`);
  assert.equal(actual.activeRole, expected.activeRole);
}

await withOwnedNativeParticipantBrowser({scenario:outputName, seed, async run({browser, base, password, output, read, sqliteFile}) {
  assertOriginalVisualBrowser(browser, reference);
  const settings = await nativeSettings(base, password);
  const db = new DatabaseSync(sqliteFile, {readOnly:true}), {durable, logs} = openStateDatabase(db);
  const states = {}, errors = [];
  let appliedTexts;
  try {
    for (const scenario of cases) {
      const {key, screen} = scenario, expected = reference.cases[key];
      const applicationTexts = JSON.stringify(scenario.applicationCustomTexts);
      if (appliedTexts !== applicationTexts) {
        await settings(scenario.applicationCustomTexts);
        appliedTexts = applicationTexts;
      }
      const viewport = screen === "desktop" ? {width:1280, height:720} : {width:390, height:844};
      const context = await browser.newContext({viewport, locale:"de-DE"});
      const page = await context.newPage();
      page.on("pageerror",error => errors.push({key,error:String(error)}));
      try {
        const {id, token} = await launchOwnedNativeParticipant(page, base, actor(scenario), password, bookletName);
        const path = `/test/${id}`;
        await page.waitForURL(new RegExp(`/app/native-test/${id}/u/1(?:[?#]|$)`));
        const address = page.url();
        const iframe = page.locator("iframe.unitHost"), frame = page.frameLocator("iframe.unitHost");
        const previousFrame = await iframe.elementHandle(), dialog = page.locator("mat-dialog-container");
        const answerField = frame.locator("#demoPlayerAnswer:enabled"), trigger = frame.locator("#ownedRuntimeError");
        await answerField.waitFor();
        const unit = () => read(`${path}/unit/${unitName}/alias/${unitName}`, token);
        await converge(unit, state => state.state.PLAYER === "RUNNING", "Native Unit registration");
        const answer = `Own ${key}\n Ω exact whitespace  `;
        await answerField.fill(answer);
        await frame.locator("#exitPresentation").selectOption("some");
        await frame.locator("#exitResponse").selectOption("none");
        const saved = await converge(unit, state => state.state.PRESENTATION_PROGRESS === "some" &&
          state.state.RESPONSE_PROGRESS === "none" && state.dataParts.answer === answer, "Native Unit progress");
        const before = durable(id);
        const errorCount = () => logs(before.runId, "CONTROLLER").filter(content => content === "ERROR").length;
        const runtimeLogs = () => logs(before.runId, runtimeLogKey(scenario));
        assert.equal(before.controller.CONTROLLER, "RUNNING");
        assert.equal(before.timers.timed.status, "running");
        assert.equal(before.locked, 0);
        assert.equal(errorCount(), 0);
        assert.deepEqual(runtimeLogs(), []);
        await page.evaluate(() => window.postMessage({type:"vopRuntimeErrorNotification", sessionId:"ambient", code:"runtime-error", message:"Unowned"}, "*"));
        await trigger.evaluate(button => {button.dataset.wrongSession = "true"; button.click(); delete button.dataset.wrongSession;});
        await delay(100);
        assert.equal(await dialog.count(), 0);
        assert.deepEqual(runtimeLogs(), []);
        const eagerProof = await armEagerProof(context, page);
        await trigger.click();
        await dialog.waitFor();
        const eagerDialog = await eagerProof?.();
        assert.equal(await previousFrame.evaluate(node => node.isConnected), expected.iframePreserved);
        assert.equal(await iframe.evaluate(node => node.inert), true);
        assert.equal(await page.locator("mat-card").count(), expected.cardCount);
        const collapsed = await capture(page, dialog, output, key);
        states[key] = {collapsed, eagerDialog};
        compare(collapsed, expected, key);
        await page.keyboard.press("Escape");
        assert.equal(await dialog.count(), 1);
        await page.locator(".cdk-overlay-backdrop").click({position:{x:5,y:5}});
        assert.equal(await dialog.count(), 1);
        const details = dialog.getByRole("button", {name:"Fehlerdetails", exact:true});
        await details.press("Enter");
        await dialog.getByRole("button", {name:"Fehlerbericht anzeigen", exact:true}).waitFor();
        const description = async () => dialog.locator("mat-expansion-panel h3 + p").first().evaluate(p => ({html:p.innerHTML,text:p.textContent}));
        assert.deepEqual(await description(), expected.description);
        await trigger.evaluate((button,message) => {button.dataset.message = message; button.click();}, secondMessage);
        const records = await converge(runtimeLogs, rows => rows.length === expected.repeatedRuntimeLogCount, "Runtime diagnostics");
        assert.deepEqual(records, [scenario.message, secondMessage]);
        assert.equal(await dialog.count(), expected.repeatedDialogCount);
        states[key].descriptionAfterRepeated = await description();
        assert.deepEqual(states[key].descriptionAfterRepeated,expected.description);
        for (let index=0;index<5;index++) {
          await page.keyboard.press("Tab");
          assert.equal(await dialog.evaluate(node => node.contains(document.activeElement)), true);
        }
        await converge(errorCount, count => count === expected.controllerErrorWriteCount, "Native Controller error log");
        const failed = durable(id);
        assert.equal(failed.controller.CONTROLLER, "ERROR");
        assert.equal(failed.locked, before.locked);
        assert.deepEqual(failed.timers, before.timers);
        assert.deepEqual(failed.progress, before.progress);
        const reloaded = nativeBrowserReply(page, "GET", path, 200);
        const navigation = page.waitForNavigation({waitUntil:"commit"});
        const priorOrigin = await page.evaluate(() => performance.timeOrigin);
        await dialog.getByRole("button", {name:"Schließen und neu laden", exact:true}).click();
        await navigation;
        assert.equal(await (await reloaded).request().headerValue("authtoken"), token);
        assert.notEqual(await page.evaluate(() => performance.timeOrigin), priorOrigin);
        await page.waitForURL(address);
        await answerField.waitFor();
        await dialog.waitFor({state:"detached"});
        assert.equal(await previousFrame.evaluate(node => node.isConnected).catch(() => false), false);
        assert.equal(await answerField.inputValue(), answer);
        assert.equal(await frame.locator("#exitPresentation").inputValue(), "some");
        assert.equal(await frame.locator("#exitResponse").inputValue(), "none");
        const recovered = await converge(() => durable(id), state => state.controller.CONTROLLER === "RUNNING", "Same native Run recovery");
        assert.equal(recovered.runId, before.runId);
        assert.equal(recovered.locked, before.locked);
        assert.deepEqual(recovered.timers, before.timers);
        assert.deepEqual(recovered.progress, before.progress);
        assert.deepEqual((await unit()).dataParts, saved.dataParts);
        assert.equal(errorCount(), expected.controllerErrorWriteCount);
        assert.deepEqual(runtimeLogs(), records);
        if (scenario.code !== "runtime-error") assert.deepEqual(logs(before.runId, "Runtime Error: runtime-error"), []);
        Object.assign(states[key],{sameRun:true, exactAnswer:true, unchangedTimer:true, firstDescriptionRetained:true, records,
          controllerErrorCount:errorCount(), ignoredAmbientAndWrongSession:true, focusTrapped:true});
        console.log(`original_runtime_error_contract=${key}:passed`);
      } catch (error) {
        await page.screenshot({path:join(output,`${key}-failure.png`), timeout:3000}).catch(() => {});
        throw error;
      } finally {
        await context.close();
      }
    }
    assert.deepEqual(errors, []);
  } finally {
    db.close();
    await writeFile(join(output,"runtime-error-contract.json"),JSON.stringify({states,errors},null,2)+"\n");
  }
}});
