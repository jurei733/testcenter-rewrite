import assert from "node:assert/strict";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { waitForMaterialDialog } from "./material-dialog-ready.mjs";

export function openStateDatabase(db, unitName) {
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

export async function converge(read, predicate, label) {
  let value;
  for (let attempt=0;attempt<120;attempt++) {
    value = await read();
    if (predicate(value)) return value;
    await delay(100);
  }
  assert.ok(predicate(value), label + " did not settle: " + JSON.stringify(value));
}

export async function armEagerProof(context, page, enabled) {
  if (!enabled) return;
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

export async function capture(page, dialog, output, key) {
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

export function compare(actual, expected, key) {
  for (const field of ["box", "titleBox", "contentBox", "expansion", "icon", "actions", "role", "title"]) {
    assert.deepEqual(actual[field], expected.collapsedDialog[field], `${key}/${field}`);
  }
  assert.deepEqual(actual.buttons, expected.collapsedDialog.buttons.map(({text, box}) => ({text, box})), key);
  assert.equal(actual.introText, expected.introText, `${key}/help-text`);
  assert.equal(actual.introWhiteSpace, expected.introWhiteSpace, `${key}/help-whitespace`);
  assert.equal(actual.activeRole, expected.activeRole);
}
