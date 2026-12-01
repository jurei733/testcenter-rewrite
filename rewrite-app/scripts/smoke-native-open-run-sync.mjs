import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {dirname, join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {launchOwnedNativeParticipant, nativeBrowserReply, nativeFixtureXml as xml,
  withOwnedNativeParticipantBrowser} from './native-participant-browser-fixture.mjs';

const tenantKey = 'owned-open-sync';
const owned = {tenantKey, workspaceKey: 'owned', group: 'OWNED.SYNC', monitor: 'owned-sync-monitor',
  booklet: 'OWNED.SYNC.BOOK', people: ['owned-sync-target', 'owned-sync-decoy']};
const foreign = {tenantKey, workspaceKey: 'foreign', group: 'FOREIGN.SYNC', monitor: 'foreign-sync-monitor',
  booklet: 'FOREIGN.SYNC.BOOK', people: ['foreign-sync-person']};
const first = 'SYNC.FIRST';
const second = 'SYNC.SECOND';
const block = 'SYNC.BLOCK';
const answer = 'Antwort der ausgewählten Person Ω';

async function seed({services, password}) {
  await services.platform.createTenant({tenantKey, displayName: 'Owned synchronization'});
  const metadata = JSON.stringify({
    $schema: 'https://raw.githubusercontent.com/verona-interfaces/metadata/master/verona-module-metadata.json',
    id: 'owned-sync-player', version: '6.0.4', specVersion: '6.0', metadataVersion: '2.0', type: 'player',
    name: [{lang: 'de', value: 'Eigener Player'}]
  });
  const player = `<!doctype html><script type="application/ld+json">${metadata}</script><body>
    <label>Eigene Antwort<textarea id="answer" disabled></textarea></label>
    <script>
      const answer = document.querySelector('#answer');
      let sessionId;
      addEventListener('message', event => {
        if (event.source !== parent || event.data?.type !== 'vopStartCommand') return;
        sessionId = event.data.sessionId;
        answer.value = event.data.unitState?.dataParts?.answer || '';
        answer.disabled = false;
        document.body.dataset.started = 'true';
      });
      answer.addEventListener('input', () => parent.postMessage({type:'vopStateChangedNotification', sessionId,
        unitState:{dataParts:{answer:answer.value}, unitStateDataType:'owned-sync', presentationProgress:'complete',
          responseProgress:'complete'}}, '*'));
      parent.postMessage({type:'vopReadyNotification',metadata:{specVersion:'6.0'}}, '*');
    </script></body>`;
  for (const scope of [owned, foreign]) {
    const {tenantKey, workspaceKey} = scope;
    await services.platform.createWorkspace({tenantKey, workspaceKey, displayName: 'Bereich ' + workspaceKey});
    const upload = (fileName, sourceDocument, mediaType = 'application/xml') =>
      services.contentIntake.uploadWorkspaceFile({tenantKey, workspaceKey, fileName, sourceDocument, mediaType});
    await upload('owned-sync-player-6.0.html', player, 'text/html');
    for (const [id, label] of [[first, 'Erste Aufgabe'], [second, 'Zweite Aufgabe']]) {
      await upload(id + '.xml', xml('Unit', 'unit-xml/17.6',
        '<Metadata><Id>' + id + '</Id><Label>' + label + '</Label></Metadata>' +
        '<Definition player="owned-sync-player@6.0.4">' + label + '</Definition>'));
    }
    const source = await upload(scope.booklet + '.xml', xml('Booklet', 'testcenter-booklet-xml/18.0',
      '<Metadata><Id>' + scope.booklet + '</Id><Label>Synchronisierungstest</Label></Metadata>' +
      '<BookletConfig><Config key="unit_responses_buffer_time">250</Config><Config key="unit_state_buffer_time">250</Config>' +
      '<Config key="test_state_buffer_time">250</Config><Config key="toolbar_show_time_left">TRUE</Config></BookletConfig>' +
      '<Units><Testlet id="' + block + '" label="Zeitblock"><Restrictions><TimeMax minutes="10"/></Restrictions>' +
      '<Unit id="' + first + '" label="Erste Aufgabe"/><Unit id="' + second + '" label="Zweite Aufgabe"/></Testlet></Units>'));
    assert.equal(source.workspaceAvailability.status, 'available');
    const logins = scope.people.map(name => '<Login name="' + name + '" pw="' + password +
      '" mode="run-hot-return"><Booklet>' + scope.booklet + '</Booklet></Login>');
    await upload('roster.xml', xml('Testtakers', 'testcenter-testtaker-xml/18.0',
      '<Metadata/><Profiles><GroupMonitor><Profile id="full" label="Vollständig" view="full" groupColumn="show" ' +
      'bookletColumn="show" blockColumn="show" unitColumn="show"/></GroupMonitor></Profiles>' +
      '<Group id="' + scope.group + '" label="Eigene Testgruppe">' + logins.join('') +
      '<Login name="' + scope.monitor + '" pw="' + password + '" mode="monitor-group"><Profile id="full"/></Login></Group>'));
  }
}

function persisted(sqliteFile) {
  const db = new DatabaseSync(sqliteFile, {readOnly: true});
  try {
    db.exec('PRAGMA busy_timeout=1000');
    const select = db.prepare(`SELECT n.test_number AS number, n.test_run_id AS runId, n.participant_session_id AS personId,
      n.workspace_id AS workspaceId, s.group_key AS groupName, s.original_login_key AS personLabel,
      r.booklet_key AS bookletName, r.original_test_state_json AS state FROM original_test_numbers n
      JOIN participant_sessions s ON n.participant_session_id=s.participant_session_id
      JOIN test_runs r ON n.test_run_id=r.test_run_id ORDER BY n.test_number`);
    select.setReadBigInts(true);
    const runs = select.all().map(row => ({...row, number: String(row.number), state: JSON.parse(row.state)}));
    const commands = db.prepare(`SELECT test_number AS number, command_number AS commandNumber, keyword, executed
      FROM original_native_commands ORDER BY command_number, test_number`).all().map(row => ({...row}));
    return {runs, commands};
  } finally {db.close();}
}

function monitorPath(scope) {
  return '/monitor/group/' + scope.group + '/test-sessions';
}

async function nativeMonitor(page, base, scope, password) {
  await page.goto(base + '/app/group-monitor/' + scope.group + '?ui=original');
  const submit = page.locator('[data-cy=login-user]');
  await page.getByRole('textbox', {name: 'Anmeldename', exact: true}).fill(scope.monitor);
  await submit.click();
  await page.getByLabel('Kennwort', {exact: true}).fill(password);
  const accepted = nativeBrowserReply(page, 'PUT', path => path === '/session/login' || path === '/session', 200);
  await submit.click();
  const identity = await (await accepted).json();
  assert.equal(identity.loginName, scope.monitor);
  const snapshot = nativeBrowserReply(page, 'GET', monitorPath(scope), 200);
  await page.locator('[data-cy=gm-card-0]').getByRole('button', {name: 'Gruppen-Monitor Starten', exact: true}).click();
  await page.waitForURL(url => url.pathname === '/app/group-monitor/' + scope.group + '/full');
  const initial = await snapshot;
  assert.equal(await initial.request().headerValue('authtoken'), identity.token);
  return {token: identity.token, list: await initial.json()};
}

function liveRow(page, scope, id, fields) {
  const snapshot = page.waitForResponse(async response => {
    if (new URL(response.url()).pathname !== monitorPath(scope) || response.request().method() !== 'GET' || response.status() !== 200) return false;
    const rows = await response.json();
    return rows.some(row => String(row.testId) === id && row.unitName === fields.unitName &&
      row.testState?.CONTROLLER === fields.CONTROLLER && (!fields.answered || row.unitState?.RESPONSE_PROGRESS === 'complete'));
  });
  void snapshot.catch(() => {});
  return snapshot;
}

await withOwnedNativeParticipantBrowser({scenario: 'native-open-run-sync', seed,
  async run({browser, base, password, output, sqliteFile, read}) {
    const errors = [];
    let lastPage;
    let stage = 'actual started native tests';
    const page = async (width = 1280) => {
      lastPage = await browser.newPage({viewport: {width, height: 844}, locale: 'de-DE'});
      lastPage.setDefaultTimeout(20000);
      lastPage.on('pageerror', error => errors.push(String(error)));
      return lastPage;
    };
    const start = async (scope, index, width) => {
      const tab = await page(width);
      const timer = nativeBrowserReply(tab, 'PATCH', path => /^\/test\/[1-9][0-9]*\/timer$/u.test(path), 200);
      const name = scope.people[index];
      const actor = await launchOwnedNativeParticipant(tab, base, name, password, scope.booklet);
      await tab.waitForURL(url => url.pathname === '/app/native-test/' + actor.id + '/u/1');
      const player = tab.frameLocator('iframe.unitHost');
      await player.locator('body[data-started=true]').waitFor();
      const clock = await (await timer).json();
      assert.equal(clock.testletKey, block);
      assert.ok(clock.remainingMilliseconds > 0 && clock.remainingMilliseconds <= 600_000);
      const row = persisted(sqliteFile).runs.find(row => row.number === actor.id);
      assert.deepEqual([row.personLabel, row.groupName, row.bookletName], [name, scope.group, scope.booklet]);
      return {...actor, tab, player, row, name};
    };
    try {
      const target = await start(owned, 0, 390);
      const decoy = await start(owned, 1, 1280);
      const outside = await start(foreign, 0, 390);
      assert.equal(new Set([target.id, decoy.id, outside.id]).size, 3);
      assert.notEqual(target.row.runId, decoy.row.runId);
      assert.notEqual(target.row.personId, decoy.row.personId);
      assert.equal(target.row.workspaceId, decoy.row.workspaceId);
      assert.notEqual(target.row.workspaceId, outside.row.workspaceId);

      stage = 'genuine scoped Monitor projection';
      const monitor = await page();
      const wires = [];
      monitor.on('request', request => {
        const path = new URL(request.url()).pathname;
        if (path.startsWith('/monitor/') || path.startsWith('/booklet/')) wires.push({method: request.method(), path});
      });
      const authorized = await nativeMonitor(monitor, base, owned, password);
      assert.deepEqual(authorized.list.map(row => String(row.testId)).sort(), [target.id, decoy.id].sort());
      for (const actor of [target, decoy]) {
        const observed = authorized.list.find(row => String(row.testId) === actor.id);
        assert.deepEqual([observed.personLabel, observed.groupName, observed.bookletName], [actor.name, owned.group, owned.booklet]);
      }
      const row = id => monitor.locator('tc-test-session[data-test-id="' + id + '"]');
      const targetRow = row(target.id);
      const decoyRow = row(decoy.id);
      const current = (session, name) => session.locator('.current-unit').getByText(name, {exact: true}).waitFor();
      await targetRow.locator('.user').getByText(target.name, {exact: true}).waitFor();
      await decoyRow.locator('.user').getByText(decoy.name, {exact: true}).waitFor();
      await current(targetRow, first);
      await current(decoyRow, first);
      const bulk = monitor.locator('[data-cy=GM_control_all_tests]').getByRole('switch');
      if (await bulk.getAttribute('aria-checked') === 'true') await bulk.click();
      const chooseTarget = targetRow.getByRole('checkbox');
      const chooseDecoy = decoyRow.getByRole('checkbox');
      await chooseDecoy.check();
      assert.equal(await chooseTarget.isChecked(), false);
      await monitor.locator('[data-cy=GM_search_button]').click();
      const quick = monitor.locator('input[type=text]').last();
      await quick.fill(target.name);
      await decoyRow.waitFor({state: 'detached'});
      const pauseControl = monitor.locator('[data-cy=GM_pause_button]');
      await monitor.locator('[data-cy=GM_pause_button]:disabled').waitFor();
      await quick.fill('');
      await current(decoyRow, first);
      assert.equal(await chooseDecoy.isChecked(), false);
      await chooseTarget.check();
      assert.equal(await chooseTarget.isChecked(), true);

      stage = 'selected scope held through live navigation and response';
      const navigation = liveRow(monitor, owned, target.id, {unitName: second, CONTROLLER: 'RUNNING'});
      await target.tab.locator('[data-cy=unit-navigation-forward]').click();
      await target.tab.waitForURL(url => url.pathname === '/app/native-test/' + target.id + '/u/2');
      await target.player.locator('body[data-started=true]').waitFor();
      const moved = await navigation;
      assert.equal(await moved.request().headerValue('authtoken'), authorized.token);
      await current(targetRow, second);
      await current(decoyRow, first);
      assert.equal(await chooseTarget.isChecked(), true);
      assert.equal(await chooseDecoy.isChecked(), false);
      const progress = liveRow(monitor, owned, target.id, {unitName: second, CONTROLLER: 'RUNNING', answered: true});
      const saved = nativeBrowserReply(target.tab, 'PUT', '/test/' + target.id + '/unit/' + second + '/response', 201);
      await target.player.locator('#answer').fill(answer);
      const savedReply = await saved;
      assert.equal(await savedReply.request().headerValue('authtoken'), target.token);
      assert.equal(savedReply.request().postDataJSON().dataParts.answer, answer);
      const snapshot = await (await progress).json();
      const selectedRow = snapshot.find(row => String(row.testId) === target.id);
      assert.deepEqual([selectedRow.groupName, selectedRow.personLabel, selectedRow.bookletName, selectedRow.unitName],
        [owned.group, target.name, owned.booklet, second]);
      assert.equal(JSON.stringify(snapshot).includes(answer), false);
      assert.equal((await read('/test/' + target.id + '/unit/' + second, target.token)).dataParts.answer, answer);
      assert.equal((await read('/test/' + decoy.id, decoy.token)).laststate.CURRENT_UNIT_ID, first);
      assert.equal((await read('/test/' + outside.id, outside.token)).laststate.CURRENT_UNIT_ID, first);
      const selectedMapping = persisted(sqliteFile).runs.find(row => row.number === target.id);
      assert.deepEqual([selectedMapping.runId, selectedMapping.personId, selectedMapping.workspaceId, selectedMapping.state.CURRENT_UNIT_ID],
        [target.row.runId, target.row.personId, target.row.workspaceId, second]);

      stage = 'denied foreign group, actor and command scope';
      const foreignMonitor = await page();
      const outsider = await nativeMonitor(foreignMonitor, base, foreign, password);
      assert.deepEqual(outsider.list.map(row => String(row.testId)), [outside.id]);
      await read(monitorPath(owned), outsider.token, 403);
      await read(monitorPath(foreign), authorized.token, 403);
      assert.equal((await fetch(base + monitorPath(owned))).status, 401);
      await read(monitorPath(owned), target.token, 403);
      await read('/test/' + target.id + '/unit/' + second, outside.token, 403);
      await read('/test/' + target.id + '/unit/' + second, authorized.token, 403);
      const forged = await fetch(base + '/monitor/command', {method: 'PUT',
        headers: {AuthToken: outsider.token, 'Content-Type': 'application/json'},
        body: JSON.stringify({keyword: 'pause', arguments: [], timestamp: Date.now() / 1000, testIds: [Number(outside.id), Number(target.id)]})});
      assert.equal(forged.status, 404);
      await forged.text();
      assert.deepEqual(persisted(sqliteFile).commands, []);
      assert.ok(wires.every(entry => !entry.path.includes(foreign.group) && !entry.path.includes(foreign.booklet)));
      assert.ok(wires.some(entry => entry.method === 'GET' && entry.path.startsWith('/booklet/')));

      stage = 'selected numeric dispatch and durable acknowledgement';
      lastPage = monitor;
      const dispatch = async (control, keyword, controller) => {
        assert.equal(await chooseTarget.isChecked(), true);
        assert.equal(await chooseDecoy.isChecked(), false);
        await current(targetRow, second);
        const live = liveRow(monitor, owned, target.id, {unitName: second, CONTROLLER: controller});
        const made = nativeBrowserReply(monitor, 'PUT', '/monitor/command');
        const ack = nativeBrowserReply(target.tab, 'PATCH', path => path.startsWith('/test/' + target.id + '/command/') && path.endsWith('/executed'));
        await control.click();
        const posted = await made;
        assert.equal(posted.status(), 201);
        assert.equal(await posted.request().headerValue('authtoken'), authorized.token);
        const command = posted.request().postDataJSON();
        assert.equal(command.keyword, keyword);
        assert.deepEqual(command.testIds.map(String), [target.id]);
        const actualAck = await ack;
        assert.equal(actualAck.status(), 200);
        assert.equal(await actualAck.request().headerValue('authtoken'), target.token);
        await live;
        assert.equal((await read('/test/' + target.id, target.token)).laststate.CONTROLLER, controller);
        assert.equal((await read('/test/' + decoy.id, decoy.token)).laststate.CONTROLLER, 'RUNNING');
        assert.equal((await read('/test/' + outside.id, outside.token)).laststate.CONTROLLER, 'RUNNING');
      };
      await dispatch(pauseControl, 'pause', 'PAUSED');
      await monitor.locator('tc-test-session.paused[data-test-id="' + target.id + '"]').waitFor();
      assert.equal(await target.tab.locator('iframe.unitHost').count(), 0);
      await dispatch(monitor.locator('[data-cy=GM_forward_button]'), 'resume', 'RUNNING');
      await target.player.locator('body[data-started=true]').waitFor();
      assert.equal(await target.player.locator('#answer').inputValue(), answer);
      assert.equal(await chooseTarget.isChecked(), true);
      assert.equal(await chooseDecoy.isChecked(), false);
      const final = persisted(sqliteFile);
      assert.deepEqual(final.commands.map(row => [String(row.number), row.keyword, row.executed]),
        [[target.id, 'pause', 1], [target.id, 'resume', 1]]);
      assert.equal(final.runs.find(row => row.number === target.id).state.CURRENT_UNIT_ID, second);
      assert.equal(final.runs.find(row => row.number === decoy.id).state.CURRENT_UNIT_ID, first);
      assert.equal(final.runs.find(row => row.number === outside.id).state.CURRENT_UNIT_ID, first);
      assert.deepEqual(errors, []);
      await monitor.screenshot({path: join(output, 'selected-live-test.png')});
      await writeFile(join(output, 'result.json'), JSON.stringify({browser: browser.version(), passed: true,
        nativeTargetId: target.id, nativeDecoyId: decoy.id, foreignId: outside.id, canonicalRun: target.row.runId,
        canonicalPerson: target.row.personId, exactLatestUnit: second, staleSelectionCleared: true, selectedAcrossPolling: true,
        commandDestinations: final.commands.map(row => [row.number, row.keyword, row.executed]),
        foreignGroupActorAndMutationRejected: true, errors}, null, 2) + '\n');
      console.log('native_open_run_sync=exact-selection,live-navigation,private-answer,scoped-dispatch,acknowledgements:passed');
    } catch (error) {
      const artifacts = process.env.UI_SMOKE_ARTIFACT_DIR ? dirname(output) : output;
      await lastPage?.screenshot({path: join(artifacts, 'failure.png')}).catch(() => undefined);
      await writeFile(join(artifacts, 'failure.json'), JSON.stringify({stage, error: String(error), errors}, null, 2) + '\n');
      throw new Error(stage, {cause: error});
    }
  }
});
