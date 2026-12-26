import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {localDemoSourcePackage} from '../apps/api/dist/apps/api/src/local-demo-bootstrap.js';
import {launchOwnedNativeParticipant, nativeBrowserReply, nativeFixtureXml as xml,
  withOwnedNativeParticipantBrowser} from './native-participant-browser-fixture.mjs';

const scenario = 'native-nested-expiry';
const unit = 'EXPIRY.UNIT';
const cases = [
  {target: 'previous', before: true, after: false},
  {target: 'end', before: false, after: false},
  {target: 'end-locked', before: false, after: false, lock: true},
  {target: 'next', before: true, after: true}
].map(item => ({...item, login: 'clock-' + item.target, booklet: 'EXPIRY.' + item.target.toUpperCase()}));
const reference = (alias, label) =>
  '<Unit id="' + unit + '" alias="' + alias + '" label="' + label + '"/>';
const leaf = (alias, label) =>
  '<Testlet id="block-' + alias + '" label="' + label + '">' + reference(alias, label) + '</Testlet>';

async function seed({services, password}) {
  const scope = {tenantKey: scenario, workspaceKey: scenario};
  await services.platform.createTenant({tenantKey: scope.tenantKey, displayName: 'Zeitprüfung'});
  await services.platform.createWorkspace({...scope, displayName: 'Zeitprüfung'});
  const upload = (fileName, sourceDocument, mediaType = 'application/xml') =>
    services.contentIntake.uploadWorkspaceFile({...scope, fileName, sourceDocument, mediaType});
  const demo = JSON.parse(localDemoSourcePackage.sourceDocument);
  await upload('testcenter-demo-player-1.0.html', demo.playerEntries[0].html, 'text/html');
  await upload('unit.xml', xml('Unit', 'unit-xml/17.6',
    '<Metadata><Id>' + unit + '</Id><Label>Zeitaufgabe</Label></Metadata>' +
    '<Definition player="testcenter-demo-player@1.0.0" type="application/vnd.testcenter.demo+json"><![CDATA[' +
    demo.bookletEntries[0].unitEntries[0].unitDefinition + ']]></Definition>'));
  for (const {before, after, booklet, lock} of cases) {
    const file = await upload(booklet + '.xml', xml('Booklet', 'testcenter-booklet-xml/18.0',
      '<Metadata><Id>' + booklet + '</Id><Label>' + booklet + '</Label></Metadata>' +
      '<BookletConfig><Config key="lock_test_on_termination">' + (lock ? 'ON' : 'OFF') + '</Config>' +
      '<Config key="toolbar_show_time_left">TRUE</Config><Config key="toolbar_show_unit_list">TRUE</Config>' +
      '<Config key="unit_responses_buffer_time">250</Config><Config key="test_state_buffer_time">150</Config>' +
      '</BookletConfig><Units>' + (before ? leaf('first', 'Start') + leaf('before', 'Einstieg') : '') +
      '<Testlet id="timed" label="Zeitgruppe"><Restrictions><TimeMax minutes="0.3" leave="allowed"/></Restrictions>' +
      leaf('current', 'Zeitaufgabe') + leaf('sibling', 'Zweite Zeitaufgabe') + '</Testlet>' +
      (after ? leaf('after', 'Abschluss') : '') + '</Units>'));
    assert.equal(file.workspaceAvailability.status, 'available');
  }
  await upload('roster.xml', xml('Testtakers', 'testcenter-testtaker-xml/18.0',
    '<Metadata/><Group id="OWNED.EXPIRY" label="Zeitgruppe">' + cases.map(({login, booklet}) =>
      '<Login name="' + login + '" pw="' + password + '" mode="run-hot-return"><Booklet>' +
      booklet + '</Booklet></Login>').join('') + '</Group>'));
}

function persisted(sqliteFile, number) {
  const db = new DatabaseSync(sqliteFile, {readOnly: true});
  try {
    db.exec('PRAGMA busy_timeout=1000');
    const row = db.prepare(
      'SELECT t.original_test_state_json AS state, t.locked, u.unit_json AS unit, ' +
      'json_extract(t.original_result_state_json, \'$.nativeTestletTimers\') AS timers ' +
      'FROM original_test_numbers n JOIN test_runs t ON t.test_run_id = n.test_run_id ' +
      'JOIN original_native_units u ON u.test_run_id = t.test_run_id ' +
      'WHERE n.test_number = ? AND u.unit_name = ?').get(number, 'current');
    assert.ok(row);
    return {state: JSON.parse(row.state), locked: row.locked,
      timers: JSON.parse(row.timers), unit: JSON.parse(row.unit)};
  } finally { db.close(); }
}

function timerReply(page, action) {
  const pending = page.waitForResponse(item => item.request().method() === 'PATCH' &&
    new URL(item.url()).pathname.endsWith('/timer') && item.request().postDataJSON().action === action);
  void pending.catch(() => {});
  return pending;
}

async function exercise({browser, base, password, output, sqliteFile}, {target, before, login, booklet, lock}, version) {
  const page = await browser.newPage({viewport: {width: 1280, height: 850}, locale: 'de-DE'});
  page.setDefaultTimeout(25_000);
  const errors = [], routes = [], actions = [], expiryReceipts = [];
  const evidence = {version, target, errors, routes, actions, passed: false};
  page.on('pageerror', error => errors.push(error.name));
  page.on('framenavigated', frame => {
    if (frame === page.mainFrame()) routes.push(new URL(frame.url()).pathname);
  });
  page.on('response', response => {
    if (response.request().method() === 'PATCH' && new URL(response.url()).pathname.endsWith('/timer')) {
      const {action} = response.request().postDataJSON();
      actions.push([action, response.status()]);
      if (action === 'expire') {
        const receipt = response.json();
        void receipt.catch(() => {});
        expiryReceipts.push(receipt);
      }
    }
  });
  const title = text => page.locator('[data-cy="unit-title"]').getByText(text, {exact: true});
  const timer = page.locator('[data-cy="time-value"]');
  const input = page.frameLocator('iframe.unitHost').locator('#demoPlayerAnswer');
  try {
    const entered = timerReply(page, 'enter');
    const {id} = await launchOwnedNativeParticipant(page, base, login, password, booklet);
    if (before) {
      await title('Start').waitFor();
      await page.locator('[data-cy="unit-navigation-forward"]').click();
      await title('Einstieg').waitFor();
      await page.locator('[data-cy="unit-navigation-forward"]').click();
    }
    await title('Zeitaufgabe').waitFor();
    await timer.waitFor();
    const clock = await (await entered).json();
    assert.equal(clock.testletKey, 'timed');
    assert.equal(Date.parse(clock.expiresAt) - Date.parse(clock.startedAt), 18_000);
    const answer = 'Zeitgruppe Ω ' + target;
    const saved = nativeBrowserReply(page, 'PUT', path => path.endsWith('/response'), 201);
    await input.fill(answer);
    assert.equal((await saved).request().postDataJSON().dataParts.answer, answer);
    const resume = timerReply(page, 'enter');
    await page.reload();
    await title('Zeitaufgabe').waitFor();
    const restored = await (await resume).json();
    assert.equal(restored.startedAt, clock.startedAt);
    assert.equal(restored.expiresAt, clock.expiresAt);
    assert.ok(restored.remainingMilliseconds > 0 && restored.remainingMilliseconds < clock.remainingMilliseconds);
    await timer.waitFor();
    evidence.display = (await timer.innerText()).trim();
    assert.match(evidence.display, /^Verbleibende Zeit: 0:(0[1-9]|1[0-8])$/);
    await input.waitFor();
    assert.equal(await input.inputValue(), answer);
    await timerReply(page, 'expire');
    await timer.waitFor({state: 'hidden'});
    const ended = target === 'end' || target === 'end-locked';
    if (ended) {
      await page.waitForURL(url => url.pathname === '/app/native-start', {timeout: 8_000});
      await page.locator('[data-cy="booklet-' + booklet + '"]').waitFor();
      assert.equal(await page.locator('iframe.unitHost').count(), 0);
    } else {
      await title(target === 'next' ? 'Abschluss' : 'Einstieg').waitFor({timeout: 8_000});
      assert.equal(await page.getByText(/Navigation zu Aufgabe NaN/).count(), 0);
      await page.locator('[data-cy="unit-menu"]').click();
      for (const label of ['Zeitaufgabe', 'Zweite Zeitaufgabe']) {
        const button = page.locator('[data-cy="unit-menu-unitbutton-' + label + '"]');
        await button.waitFor();
        assert.equal(await button.isDisabled(), true);
      }
    }
    const row = persisted(sqliteFile, id);
    assert.deepEqual(Object.keys(row.timers), ['timed']);
    assert.equal(row.timers.timed.status, 'expired');
    assert.equal(row.timers.timed.remainingSeconds, 0);
    assert.equal(row.state.CONTROLLER, ended ? 'TERMINATED' : 'RUNNING');
    assert.equal(row.locked, lock ? 1 : 0);
    assert.equal(row.unit.parts.find(part => part.id === 'answer')?.content, answer);
    // The local deadline can fire while the server still reports time.
    // The controller then waits for that balance and checks the same clock again.
    const receipts = await Promise.all(expiryReceipts);
    assert.ok(receipts.length > 0);
    assert.deepEqual(actions, [['enter', 200], ['enter', 200], ...receipts.map(() => ['expire', 200])]);
    let remaining = restored.remainingMilliseconds;
    for (const [index, receipt] of receipts.entries()) {
      assert.equal(receipt.testletKey, clock.testletKey);
      assert.equal(receipt.startedAt, clock.startedAt);
      assert.equal(receipt.expiresAt, clock.expiresAt);
      const last = index === receipts.length - 1;
      assert.equal(receipt.status, last ? 'expired' : 'running');
      assert.ok(Number.isSafeInteger(receipt.remainingMilliseconds));
      assert.ok(last ? receipt.remainingMilliseconds === 0 :
        receipt.remainingMilliseconds > 0 && receipt.remainingMilliseconds < remaining);
      remaining = receipt.remainingMilliseconds;
    }
    evidence.remainingMilliseconds = receipts.map(receipt => receipt.remainingMilliseconds);
    assert.ok(!routes.some(route => /\/u\/(null|undefined)$/.test(route)));
    assert.deepEqual(errors, []);
    evidence.passed = true;
    console.log('native_nested_expiry=' + version + ':' + target + ':passed');
  } catch (error) {
    await page.screenshot({path: join(output, target + '.png')}).catch(() => {});
    throw error;
  } finally {
    await writeFile(join(output, target + '.json'), JSON.stringify(evidence, null, 2) + '\n');
    await page.close();
  }
}

for (const originalUiVersion of ['19.0', '19.2']) {
  await withOwnedNativeParticipantBrowser({
    scenario: scenario + '-' + originalUiVersion, seed, originalUiVersion,
    async run(fixture) {
      for (const item of cases) await exercise(fixture, item, originalUiVersion);
    }
  });
}
