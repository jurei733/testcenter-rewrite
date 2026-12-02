import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {waitForMaterialDialog} from './material-dialog-ready.mjs';
import {readNativeSmokeResponse} from './native-monitor-smoke-io.mjs';
import {launchOwnedNativeParticipant, nativeBrowserReply, nativeFixtureXml as xml,
  withOwnedNativeParticipantBrowser} from './native-participant-browser-fixture.mjs';

const scenario = 'native-timed-lock-exit';
const booklet = 'OWNED.TIMED.LOCK';
const unit = 'OWNED.TIMED.UNIT';
const block = 'owned-timed-lock';
const actorName = 'owned-timed-lock-participant';
const timerPrompt = 'Diese Zeitgruppe wird beim Verlassen beendet Ω.';
const lockPrompt = 'Diese Aufgabe wird beim Verlassen gesperrt.';
const mergedTitle = 'Sicher, dass du den Test beenden möchtest?';
const responseType = 'owned-timed-lock@1.0';
const answer = '  Eigene Antwort Ω\nZweite Zeile ä  ';
const retainedPart = '{"space":"  Ω  ","ordinal":2}';
const dataParts = {answer, retained: retainedPart};
const lockKeys = ['UNITS_LOCKED_AFTER_LEAVE', 'TESTLETS_LOCKED_AFTER_LEAVE'];
const ownershipHash = text => createHash('sha256').update(text).digest('hex');
const pathname = request => new URL(request.url()).pathname;

const playerName = 'owned-timed-lock-player';
const playerMetadata = JSON.stringify({
  $schema: 'https://raw.githubusercontent.com/verona-interfaces/metadata/master/verona-module-metadata.json',
  id: playerName, version: '6.0.4', specVersion: '6.0', metadataVersion: '2.0',
  type: 'player', name: [{lang: 'de', value: 'Eigener Zeitgruppen-Player'}]
});
const player = '<!doctype html><script type="application/ld+json">' + playerMetadata + '</script>' +
  '<label>Eigene Antwort <textarea disabled></textarea></label><script>' +
  'const answer = document.querySelector("textarea"); let sessionId;' +
  'addEventListener("message", event => {' +
  ' if (event.source !== parent || event.data?.type !== "vopStartCommand") return;' +
  ' sessionId = event.data.sessionId; answer.value = event.data.unitState?.dataParts?.answer ?? "";' +
  ' answer.disabled = false;' +
  '});' +
  'answer.addEventListener("input", () => parent.postMessage({' +
  ' type:"vopStateChangedNotification", sessionId, unitState:{' +
  ' dataParts:{answer:answer.value,retained:' + JSON.stringify(retainedPart) + '},' +
  ' presentationProgress:"complete",responseProgress:"complete",unitStateDataType:' + JSON.stringify(responseType) +
  ' }}, "*"));' +
  'parent.postMessage({type:"vopReadyNotification",metadata:{specVersion:"6.0"}}, "*");</script>';

async function seed({services, password}) {
  const scope = {tenantKey: scenario, workspaceKey: scenario};
  await services.platform.createTenant({tenantKey: scope.tenantKey, displayName: 'Eigene Zeitgruppenprüfung'});
  await services.platform.createWorkspace({...scope, displayName: 'Eigener Arbeitsbereich'});
  const upload = (fileName, sourceDocument, mediaType = 'application/xml') =>
    services.contentIntake.uploadWorkspaceFile({...scope, fileName, sourceDocument, mediaType});
  await upload(playerName + '-6.0.html', player, 'text/html');
  await upload('unit.xml', xml('Unit', 'unit-xml/17.6',
    '<Metadata><Id>' + unit + '</Id><Label>Eigene Zeitgruppenaufgabe</Label></Metadata>' +
    '<Definition player="' + playerName + '@6.0.4">Eigene Zeitgruppenaufgabe</Definition>'));
  const published = await upload('booklet.xml', xml('Booklet', 'testcenter-booklet-xml/18.0',
    '<Metadata><Id>' + booklet + '</Id><Label>Eigene Zeitgruppe</Label></Metadata>' +
    '<BookletConfig><Config key="lock_test_on_termination">OFF</Config>' +
    '<Config key="toolbar_show_time_left">TRUE</Config>' +
    '<Config key="unit_responses_buffer_time">250</Config><Config key="unit_state_buffer_time">250</Config></BookletConfig>' +
    '<Units><Testlet id="' + block + '" label="Eigene Zeitgruppe"><Restrictions>' +
    '<TimeMax minutes="10" leave="confirm"/><LockAfterLeaving scope="unit" confirm="true"/>' +
    '</Restrictions><Unit id="' + unit + '" label="Eigene Zeitgruppenaufgabe"/></Testlet></Units>'));
  assert.equal(published.workspaceAvailability.status, 'available');
  await upload('roster.xml', xml('Testtakers', 'testcenter-testtaker-xml/18.0',
    '<Metadata/><CustomTexts><CustomText key="booklet_warningLeaveTimerBlockTextPrompt">' + timerPrompt + '</CustomText>' +
    '<CustomText key="booklet_warningLeaveTextPrompt-unit">' + lockPrompt + '</CustomText></CustomTexts>' +
    '<Group id="OWNED.TIMED.LOCK.GROUP" label="Eigene Zeitgruppe"><Login mode="run-hot-return" name="' + actorName +
    '" pw="' + password + '"><Booklet>' + booklet + '</Booklet></Login></Group>'));
}

function readDurableRun(sqliteFile, testNumber) {
  const database = new DatabaseSync(sqliteFile, {readOnly: true});
  try {
    database.exec('PRAGMA busy_timeout=1000');
    const row = database.prepare(
      'SELECT t.original_test_state_json AS state, t.locked, u.unit_json AS unit, ' +
      'json_extract(t.original_result_state_json, \'$.nativeTestletTimers\') AS timers ' +
      'FROM original_test_numbers n JOIN test_runs t ON t.test_run_id = n.test_run_id ' +
      'JOIN original_native_units u ON u.test_run_id = t.test_run_id ' +
      'WHERE n.test_number = ? AND u.unit_name = ?').get(testNumber, unit);
    assert.ok(row, 'Native Test and Unit must be persisted.');
    const state = JSON.parse(row.state);
    return {controller: state.CONTROLLER, locked: row.locked,
      leaveLocks: Object.fromEntries(lockKeys.map(key => [key, state[key] ?? null])),
      timer: JSON.parse(row.timers ?? '{}')[block], unit: row.unit};
  } finally {
    database.close();
  }
}

await withOwnedNativeParticipantBrowser({scenario, seed, async run({browser, base, password, output, sqliteFile}) {
  const page = await browser.newPage({viewport: {width: 1280, height: 850}, locale: 'de-DE'});
  page.setDefaultTimeout(20_000);
  const errors = [];
  const transitions = [];
  const checks = [];
  const report = {success: false, browser: browser.version(), checks, transitions, errors};
  page.on('pageerror', error => errors.push({name: error.name, message: error.message}));
  const mark = check => {
    checks.push(check);
    console.log('native_timed_lock_exit=' + check + ':passed');
  };
  let watchedDialogs;
  try {
    const actor = await launchOwnedNativeParticipant(page, base, actorName, password, booklet);
    const testPath = '/test/' + actor.id;
    const unitPath = testPath + '/unit/' + unit;
    await page.waitForURL(url => url.pathname === '/app/native-test/' + actor.id + '/u/1');
    const runningUrl = page.url();
    const frame = page.locator('iframe.unitHost');
    const answerInput = page.frameLocator('iframe.unitHost').getByRole('textbox', {name: 'Eigene Antwort', exact: true});
    await page.locator('[data-cy="time-value"]').waitFor();
    await answerInput.waitFor();
    const frameIdentity = await frame.elementHandle();
    assert.ok(frameIdentity);
    const readUnit = async () => {
      const result = await readNativeSmokeResponse(base + unitPath + '/alias/' + unit, {
        headers: {AuthToken: actor.token, 'X-Native-Unit-Protocol': '1'}
      });
      assert.equal(result.status, 200);
      return JSON.parse(result.text);
    };
    const progress = page.waitForResponse(item => {
      const request = item.request();
      return request.method() === 'PATCH' && pathname(request) === unitPath + '/state' &&
        ['PRESENTATION_PROGRESS', 'RESPONSE_PROGRESS'].every(key =>
          request.postDataJSON().newState.some(row => row.key === key && row.content === 'complete'));
    });
    void progress.catch(() => {});
    const response = nativeBrowserReply(page, 'PUT', unitPath + '/response', 201);
    await answerInput.fill(answer);
    const [savedProgress, savedAnswer] = await Promise.all([progress, response]);
    assert.equal(savedProgress.status(), 200);
    for (const saved of [savedProgress, savedAnswer]) {
      assert.equal(await saved.request().headerValue('authtoken'), actor.token);
    }
    const answerPacket = savedAnswer.request().postDataJSON();
    assert.equal(answerPacket.originalUnitId, unit);
    assert.equal(answerPacket.responseType, responseType);
    assert.deepEqual(answerPacket.dataParts, dataParts);
    assert.ok(Number.isSafeInteger(answerPacket.timeStamp) && answerPacket.timeStamp > 0);
    const beforeUnit = await readUnit();
    assert.deepEqual(beforeUnit.dataParts, dataParts);
    assert.equal(beforeUnit.unitResponseType, responseType);
    assert.equal(beforeUnit.nativeClocks.version, 1);
    assert.deepEqual(beforeUnit.nativeClocks.partClocks,
      {answer: answerPacket.timeStamp, retained: answerPacket.timeStamp});
    for (const key of ['PRESENTATION_PROGRESS', 'RESPONSE_PROGRESS']) {
      const sent = savedProgress.request().postDataJSON().newState.find(row => row.key === key);
      assert.equal(beforeUnit.state[key], 'complete');
      assert.equal(beforeUnit.nativeClocks.stateClocks[key], sent.timeStamp);
    }
    const before = readDurableRun(sqliteFile, actor.id);
    assert.equal(before.controller, 'RUNNING');
    assert.equal(before.locked, 0);
    assert.deepEqual(before.leaveLocks, Object.fromEntries(lockKeys.map(key => [key, null])));
    assert.equal(before.timer.status, 'running');
    assert.ok(before.timer.remainingSeconds > 0);
    assert.ok(before.timer.exitPhase);
    report.durableAnswer = {
      answerSha256: ownershipHash(Buffer.from(beforeUnit.dataParts.answer, 'utf8')),
      retainedSha256: ownershipHash(Buffer.from(beforeUnit.dataParts.retained, 'utf8')),
      unitJsonSha256: ownershipHash(before.unit),
      responseType, clocks: beforeUnit.nativeClocks
    };
    mark('owned-actor-persists-exact-answer-parts-and-clocks-in-the-running-block');

    page.on('request', request => {
      if (request.method() !== 'PATCH') return;
      const path = pathname(request);
      if (path === testPath + '/timer' || path === testPath + '/lock') {
        transitions.push({path, body: request.postDataJSON()});
      } else if (path === testPath + '/state') {
        const relevant = request.postDataJSON().filter(row => row.key === 'CONTROLLER' || lockKeys.includes(row.key));
        if (relevant.length) transitions.push({path, body: relevant});
      }
    });
    watchedDialogs = await page.evaluateHandle(() => {
      const seen = new WeakSet();
      let count = 0;
      const observe = records => {
        for (const record of records) for (const node of record.addedNodes) {
          if (!(node instanceof Element)) continue;
          const dialogs = node.matches('mat-dialog-container') ? [node] : node.querySelectorAll('mat-dialog-container');
          for (const dialog of dialogs) if (!seen.has(dialog)) {
            seen.add(dialog);
            count++;
          }
        }
      };
      const observer = new MutationObserver(observe);
      observer.observe(document.body, {childList: true, subtree: true});
      return {count() { observe(observer.takeRecords()); return count; }, stop() { observer.disconnect(); }};
    });
    const dialogCount = () => watchedDialogs.evaluate(observer => observer.count());
    const logo = page.getByRole('link', {name: 'Gehe zur Startseite', exact: true});
    const dialog = page.locator('mat-dialog-container');
    const expectPrompt = async expectedCount => {
      await waitForMaterialDialog(page);
      assert.equal(await dialog.count(), 1);
      await dialog.getByRole('heading', {name: mergedTitle, exact: true}).waitFor();
      await dialog.getByText(timerPrompt, {exact: true}).waitFor();
      assert.equal(await dialog.getByText(lockPrompt, {exact: true}).count(), 0);
      assert.equal(await dialogCount(), expectedCount);
    };
    await logo.click();
    await expectPrompt(1);
    assert.deepEqual(transitions, []);
    await dialog.getByRole('button', {name: 'Hier bleiben', exact: true}).click();
    await dialog.waitFor({state: 'detached'});
    assert.equal(page.url(), runningUrl);
    assert.equal(await frame.evaluate((current, previous) => current === previous, frameIdentity), true);
    assert.equal(await answerInput.inputValue(), answer);
    assert.deepEqual(await readUnit(), beforeUnit);
    assert.deepEqual(readDurableRun(sqliteFile, actor.id), before);
    assert.equal(await dialogCount(), 1);
    assert.deepEqual(transitions, []);
    mark('stay-keeps-the-same-frame-answer-and-timer-without-a-transition-write');

    await logo.click();
    await expectPrompt(2);
    assert.deepEqual(transitions, []);
    const timerRequest = nativeBrowserReply(page, 'PATCH', testPath + '/timer');
    const termination = page.waitForResponse(item => {
      const request = item.request();
      return request.method() === 'PATCH' && pathname(request) === testPath + '/state' &&
        request.postDataJSON().some(row => row.key === 'CONTROLLER' && row.content === 'TERMINATED');
    });
    void termination.catch(() => {});
    await dialog.getByRole('button', {name: 'Trotzdem weiter', exact: true}).click();
    const [cancelled, terminated] = await Promise.all([timerRequest, termination]);
    assert.equal(cancelled.status(), 200);
    assert.equal(terminated.status(), 200);
    for (const accepted of [cancelled, terminated]) {
      assert.equal(await accepted.request().headerValue('authtoken'), actor.token);
    }
    await page.waitForURL(url => url.pathname === '/app/native-start');
    await page.locator('[data-cy="booklet-' + booklet + '"]').waitFor();
    await frame.waitFor({state: 'detached'});
    assert.equal(await dialog.count(), 0);
    assert.equal(await dialogCount(), 2);
    assert.deepEqual(transitions.map(item => item.path), [testPath + '/timer', testPath + '/state']);
    assert.equal(transitions[0].body.action, 'cancel');
    assert.equal(transitions[0].body.unitAlias, unit);
    assert.equal(transitions[0].body.expectedExitPhase, before.timer.exitPhase);
    assert.deepEqual(transitions[1].body.map(({key, content}) => [key, content]), [['CONTROLLER', 'TERMINATED']]);
    const after = readDurableRun(sqliteFile, actor.id);
    assert.equal(after.controller, 'TERMINATED');
    assert.equal(after.locked, 0);
    assert.deepEqual(after.leaveLocks, before.leaveLocks);
    assert.equal(after.timer.status, 'cancelled');
    assert.equal(after.timer.expiresAt, null);
    assert.equal(after.timer.remainingSeconds, 0);
    assert.equal(after.unit, before.unit);
    assert.deepEqual(await readUnit(), beforeUnit);
    assert.deepEqual(errors, []);
    report.success = true;
    mark('one-timer-cancel-and-termination-return-to-starter-without-a-second-dialog-or-lock');
  } catch (error) {
    report.failure = String(error);
    await page.screenshot({path: join(output, 'failure.png'), fullPage: true}).catch(() => {});
    throw error;
  } finally {
    await watchedDialogs?.evaluate(observer => observer.stop()).catch(() => {});
    await writeFile(join(output, 'result.json'), JSON.stringify(report, null, 2) + '\n');
    await page.context().close();
  }
}});
