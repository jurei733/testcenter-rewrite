import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {compareReports, verifyCommandDownload} from './compare-iqb-browser-reports.mjs';

// Only control the timing of the optional external file. The reference
// replaces its observed input nodes when this file arrives. Let its own
// IntersectionObservers run first. Never substitute a response or a message.
export async function releaseAfterFirstPaint(page, measurements) {
  await page.route('**/sample_resource_package/file.text', async (route) => {
    const observed = {painted: false};
    measurements.push(observed);
    try {
      const field = page.frameLocator('iframe.unitHost').locator('input[name="required-text-field"]');
      observed.painted = await field.evaluate(
        (input) =>
          new Promise((resolve) => {
            const timer = setTimeout(() => finish(false), 5000);
            const observer = new IntersectionObserver((entries) => {
              if (entries[0].isIntersecting) requestAnimationFrame(() => finish(input.isConnected));
            });
            const finish = (result) => {
              observer.disconnect();
              clearTimeout(timer);
              resolve(result);
            };
            observer.observe(input);
          }),
        undefined,
        {timeout: 7000}
      );
    } finally {
      await route.continue();
    }
  });
}

export async function runMonitorCommands({
  participant,
  monitor,
  admin,
  base,
  prefix,
  checks,
  step,
  passed,
  by,
  responseFor,
  field,
  sampleReady,
  answer,
  row,
  id,
  version,
  rewrite,
  restart,
  suffix,
  startCoded
}) {
  const receipts = new Set();
  const send = async (keyword, args, click) => {
    const [issued, executed] = await Promise.all([
      responseFor(monitor, 'PUT', base + '/monitor/command'),
      participant.waitForResponse(
        (item) =>
          item.request().method() === 'PATCH' &&
          item.url().startsWith(base + '/test/' + id + '/command/') &&
          item.url().endsWith('/executed')
      ),
      click()
    ]);
    assert.equal(issued.status(), 201);
    assert.equal(executed.status(), 200);
    const request = issued.request().postDataJSON();
    const receipt = executed.url().slice((base + '/test/' + id + '/command/').length);
    assert.match(receipt, /^[1-9]\d*\/executed$/);
    assert.equal(receipts.has(receipt), false);
    receipts.add(receipt);
    assert.equal(request.keyword, keyword);
    assert.deepEqual(request.arguments, args);
    assert.deepEqual(request.testIds.map(String), [id]);
    passed();
  };
  const jump = async (alias, name) => {
    step(monitor, 'Jump to ' + name);
    await row.locator('.unit').getByText(name, {exact: true}).click();
    await row.locator('.testlet.selected').waitFor();
    const jumpButton = by(monitor, 'GM_jump_button');
    const destination = (await jumpButton.locator('.emph').textContent()).trim();
    assert.match(destination, /^Block [1-9]\d*$/);
    const sent = version === '19.2.0' ? 'Springe zu ' + destination + ' an' : 'Springe zu an';
    await Promise.all([
      send('goto', ['id', alias, ''], () => jumpButton.click()),
      monitor.locator('#message-panel tc-alert').filter({hasText:sent}).first().waitFor()
    ]);
  };
  const write = async (element, text, unit) => {
    await element.waitFor();
    assert.equal(await element.inputValue(), '');
    const [saved] = await Promise.all([
      participant.waitForResponse(
        (item) =>
          item.request().method() === 'PUT' &&
          item.url().endsWith('/response') &&
          item.request().postData()?.includes(text)
      ),
      element.fill(text).then(() => element.press('Tab'))
    ]);
    assert.equal(saved.status(), 201);
    assert.equal(saved.url(), base + '/test/' + id + '/unit/' + unit + '/response');
    passed();
  };

  step(monitor, 'Open all units in the full monitor');
  await by(monitor, 'GM_setting_button').click();
  await by(monitor, 'GM_activity_button').click();
  await by(monitor, 'GM_display_option_full').click();
  await row.locator('.units.full').waitFor();
  passed();
  const timed = participant.frameLocator('iframe.unitHost').locator('input[name="var1"]');
  await jump('UNIT.SAMPLE-2', '2nd Sample Unit');
  step(participant, 'Write in the code and time restricted unit');
  await write(timed, 'Zeitprobe762', 'UNIT.SAMPLE-2');
  await jump('an_alias', 'Sample Unit Again');
  step(participant, 'Write a different answer for the alias');
  await sampleReady();
  await write(field, 'Antwort716', 'an_alias');
  step(monitor, 'Lock the test and terminate');
  await by(monitor, 'GM_end_button').click();
  await send('terminate', ['lock'], () => by(monitor, 'dialog-confirm').click());
  step(participant, 'Check that the test is closed');
  await participant.locator('iframe.unitHost').waitFor({state: 'detached'});
  await by(participant, 'booklet-BOOKLET.SAMPLE-1').waitFor();
  passed();

  step(monitor, 'Unlock just the selected test');
  await by(monitor, 'gm-card-0').locator('button').click();
  await row.waitFor();
  await row.locator('.units-container.locked').waitFor();
  const manual = by(row, 'GM-tt-checkbox');
  if (!(await manual.isVisible())) await by(monitor, 'GM_control_all_tests').click();
  if (!(await manual.locator('input').isChecked())) await manual.click();
  const [unlocked, notice] = await Promise.all([
    responseFor(monitor, 'POST', base + '/monitor/group/' + prefix + '-sample_group/tests/unlock'),
    monitor.locator('#message-panel tc-alert').filter({hasText:/Test entsperren an/i}).first().innerText(),
    by(monitor, 'GM_lock_button').click()
  ]);
  assert.equal(notice.includes('neu gestartet'), version === '19.0.0');
  assert.equal(unlocked.status(), 200);
  assert.deepEqual(unlocked.request().postDataJSON().testIds.map(String), [id]);
  let liveUnlock = true;
  try {
    await row.locator('.units-container:not(.locked)').waitFor({timeout: 5000});
  } catch (error) {
    // IQB 19.0 postUnlock broadcasts the pre-write snapshot. Require a live
    // update from both Rewrite profiles and the corrected IQB reference.
    if (
      rewrite ||
      version !== '19.0.0' ||
      error.name !== 'TimeoutError' ||
      !(await row.locator('.units-container.locked').isVisible())
    )
      throw error;
    liveUnlock = false;
  }
  await monitor.reload({waitUntil: 'domcontentloaded'});
  await row.locator('.units-container:not(.locked)').waitFor();
  passed();

  step(participant, 'Restore the last answer after unlock');
  await participant.reload({waitUntil: 'domcontentloaded'});
  await by(participant, 'booklet-BOOKLET.SAMPLE-1').locator('button').click();
  await sampleReady();
  assert.equal(await field.inputValue(), 'Antwort716');
  passed();

  step(admin, 'Open the three-unit report');
  await by(admin, 'Ergebnisse/Antworten').click();
  const group = admin.locator('mat-row').filter({has: admin.getByText('Primary Sample Group', {exact: true})});
  await group.waitFor();
  const cell = async (column) => (await group.locator('.mat-column-' + column).innerText()).trim();
  assert.equal(await cell('bookletsStarted'), '1');
  for (const column of ['numUnitsMin', 'numUnitsMax']) assert.equal(await cell(column), '3');
  passed();
  const exports = {};
  for (const type of ['responses', 'logs']) {
    step(admin, 'Export ' + type + ' after the mixed commands');
    await group.locator('mat-checkbox').click();
    const [file] = await Promise.all([admin.waitForEvent('download'), by(admin, 'download-' + type).click()]);
    assert.equal(file.suggestedFilename(), 'iqb-testcenter-' + type + '.csv');
    assert.equal(await file.failure(), null);
    exports[type] = verifyCommandDownload(await readFile(await file.path(), 'utf8'), type, prefix, answer, suffix);
    passed();
  }
  if (restart) {
    const fresh = await startCoded();
    step(fresh.page, 'Verify an independent new session after signing in again');
    assert.notEqual(fresh.suffix, suffix);
    assert.notEqual(fresh.testId, id);
    const newField = await sampleReady(fresh.page);
    assert.equal(await newField.inputValue(), '');
    passed();
  }
  return {checks, liveUnlock, version, restart, ...exports};
}

export function compareMonitorCommands(iqb, rewrite) {
  assert.equal(iqb.restart, rewrite.restart);
  assert.equal(iqb.checks.length, iqb.restart ? 28 : 26);
  assert.equal(iqb.version, rewrite.version);
  assert.equal(rewrite.liveUnlock, true);
  assert.equal(typeof iqb.liveUnlock, 'boolean');
  assert.ok(iqb.liveUnlock || iqb.version === '19.0.0');
  assert.equal(iqb.resourceSchedule, rewrite.resourceSchedule);
  assert.deepEqual(iqb.logs.timeline, rewrite.logs.timeline);
  const expectedPaints = iqb.resourceSchedule === 'after-paint' ? (iqb.restart ? 6 : 5) : 0;
  for (const result of [iqb, rewrite]) {
    assert.equal(result.measurements.length, expectedPaints);
    assert.ok(result.measurements.every((item) => item.painted === true));
  }
  return {
    ...compareReports(iqb, rewrite, true),
    timeline: rewrite.logs.timeline,
    mode: iqb.restart ? 'run-hot-restart' : 'run-hot-return',
    resourceSchedule: iqb.resourceSchedule,
    confirmedPaintsPerSide: expectedPaints,
    liveUnlock: {iqb: iqb.liveUnlock, rewrite: rewrite.liveUnlock}
  };
}
