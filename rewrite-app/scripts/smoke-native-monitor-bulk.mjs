import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {dirname, join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {launchOwnedNativeParticipant, nativeBrowserReply, nativeFixtureXml as xml,
  withOwnedNativeParticipantBrowser} from './native-participant-browser-fixture.mjs';

const tenantKey = 'owned-monitor-bulk';
const owned = {tenantKey, workspaceKey: 'owned', group: 'OWNED.BULK', monitor: 'owned-bulk-monitor',
  booklet: 'OWNED.BULK.BOOK', people: ['owned-alpha', 'owned-beta', 'owned-decoy', 'owned-pending']};
const foreign = {tenantKey, workspaceKey: 'foreign', group: 'FOREIGN.BULK', monitor: 'foreign-bulk-monitor',
  booklet: 'FOREIGN.BULK.BOOK', people: ['foreign-person']};
const unit = 'BULK.UNIT';
let pendingId;

async function seed({services, password}) {
  await services.platform.createTenant({tenantKey, displayName: 'Owned bulk control'});
  const metadata = JSON.stringify({
    $schema: 'https://raw.githubusercontent.com/verona-interfaces/metadata/master/verona-module-metadata.json',
    id: 'owned-bulk-player', version: '6.0.4', specVersion: '6.0', metadataVersion: '2.0', type: 'player',
    name: [{lang: 'de', value: 'Eigener Player'}]
  });
  const player = `<!doctype html><script type="application/ld+json">${metadata}</script><main>Eigene Aufgabe</main><script>
    addEventListener('message', event => {
      if (event.source === parent && event.data?.type === 'vopStartCommand') document.querySelector('main').textContent = 'Aufgabe läuft';
    });
    parent.postMessage({type:'vopReadyNotification',metadata:{specVersion:'6.0'}}, '*');
  </script>`;
  for (const scope of [owned, foreign]) {
    const {tenantKey, workspaceKey} = scope;
    await services.platform.createWorkspace({tenantKey, workspaceKey, displayName: 'Arbeitsbereich ' + workspaceKey});
    const upload = (fileName, sourceDocument, mediaType = 'application/xml') =>
      services.contentIntake.uploadWorkspaceFile({tenantKey, workspaceKey, fileName, sourceDocument, mediaType});
    await upload('owned-bulk-player-6.0.html', player, 'text/html');
    await upload('owned-unit.xml', xml('Unit', 'unit-xml/17.6',
      '<Metadata><Id>' + unit + '</Id><Label>Eigene Aufgabe</Label></Metadata>' +
      '<Definition player="owned-bulk-player@6.0.4">Aufgabe</Definition>'));
    const assembled = await upload('owned-booklet.xml', xml('Booklet', 'testcenter-booklet-xml/18.0',
      '<Metadata><Id>' + scope.booklet + '</Id><Label>Eigenes Testheft</Label></Metadata>' +
      '<BookletConfig><Config key="test_state_buffer_time">250</Config></BookletConfig>' +
      '<Units><Unit id="' + unit + '" label="Eigene Aufgabe"/></Units>'));
    assert.equal(assembled.workspaceAvailability.status, 'available');
    const people = scope.people.map(name => '<Login name="' + name + '" pw="' + password +
      '" mode="run-hot-return"><Booklet>' + scope.booklet + '</Booklet></Login>');
    await upload('owned-roster.xml', xml('Testtakers', 'testcenter-testtaker-xml/18.0',
      '<Metadata/><Profiles><GroupMonitor><Profile id="full" label="Vollständig" view="full" groupColumn="show" ' +
      'bookletColumn="show" unitColumn="show"/></GroupMonitor></Profiles>' +
      '<Group id="' + scope.group + '" label="Eigene Gruppe">' + people.join('') +
      '<Login name="' + scope.monitor + '" pw="' + password + '" mode="monitor-group"><Profile id="full"/></Login></Group>'));
  }
  const pending = await services.originalSession.login({name: owned.people[3], password});
  pendingId = await services.originalTest.create({token: pending.token, bookletName: owned.booklet});
}

function persisted(sqliteFile) {
  const db = new DatabaseSync(sqliteFile, {readOnly: true});
  try {
    db.exec('PRAGMA busy_timeout=1000');
    const runs = db.prepare(`SELECT n.test_number AS number, n.test_run_id AS runId, n.participant_session_id AS person,
      n.workspace_id AS workspace, r.locked, json_extract(r.original_result_state_json,'$.lastOpenedAt') AS opened,
      json_extract(r.original_test_state_json,'$.CONTROLLER') AS controller
      FROM original_test_numbers n JOIN test_runs r ON n.test_run_id=r.test_run_id ORDER BY n.test_number`)
      .all().map(row => ({...row}));
    const commands = db.prepare(`SELECT command_number AS command, test_number AS number, test_run_id AS runId,
      participant_session_id AS person, commander_participant_session_id AS actor, keyword, executed
      FROM original_native_commands ORDER BY command_number, test_number`).all().map(row => ({...row}));
    const lockLogs = db.prepare(`SELECT n.test_number AS number, l.log_content AS actor, l.timestamp, l.original_timestamp AS original
      FROM participant_test_logs l JOIN original_test_numbers n ON n.test_run_id=l.test_run_id
      WHERE l.log_key='locked by monitor' ORDER BY n.test_number`).all().map(row => ({...row}));
    const actor = db.prepare('SELECT participant_session_id AS id, person_number AS number FROM original_person_numbers WHERE original_login_key=?')
      .get(owned.monitor);
    return {runs, commands, lockLogs, actor};
  } finally {db.close();}
}

const snapshotPath = scope => '/monitor/group/' + scope.group + '/test-sessions';
const lockPath = scope => '/monitor/group/' + scope.group + '/tests/lock';
const unlockPath = scope => '/monitor/group/' + scope.group + '/tests/unlock';

async function monitorLogin(page, base, scope, password) {
  await page.goto(base + '/app/group-monitor/' + scope.group + '?ui=original');
  const submit = page.locator('[data-cy=login-user]');
  await page.getByRole('textbox', {name: 'Anmeldename', exact: true}).fill(scope.monitor);
  await submit.click();
  await page.getByLabel('Kennwort', {exact: true}).fill(password);
  const authorization = nativeBrowserReply(page, 'PUT', path => path === '/session/login' || path === '/session', 200);
  await submit.click();
  const identity = await (await authorization).json();
  assert.equal(identity.loginName, scope.monitor);
  const listed = nativeBrowserReply(page, 'GET', snapshotPath(scope), 200);
  await page.locator('[data-cy=gm-card-0]').getByRole('button', {name: 'Gruppen-Monitor Starten', exact: true}).click();
  await page.waitForURL(url => url.pathname === '/app/group-monitor/' + scope.group + '/full');
  const reply = await listed;
  assert.equal(await reply.request().headerValue('authtoken'), identity.token);
  return {token: identity.token, list: await reply.json()};
}

async function nativeMutation(base, path, status, token, body, method = 'POST') {
  const reply = await fetch(base + path, {method, headers: {
    ...(token ? {AuthToken: token} : {}),
    'Content-Type': 'application/json'
  }, body: JSON.stringify(body)});
  const message = await reply.text();
  assert.equal(reply.status, status, path + ' ' + message);
  return message;
}

await withOwnedNativeParticipantBrowser({scenario: 'native-monitor-bulk', seed,
  async run({browser, base, password, output, sqliteFile, read}) {
    const errors = [];
    let lastPage;
    let stage = 'native started and unopened Tests';
    const page = async (width = 1280) => {
      lastPage = await browser.newPage({viewport: {width, height: 844}, locale: 'de-DE'});
      lastPage.setDefaultTimeout(20000);
      lastPage.on('pageerror', error => errors.push(String(error)));
      return lastPage;
    };
    const start = async (scope, index, width) => {
      const tab = await page(width);
      const actor = await launchOwnedNativeParticipant(tab, base, scope.people[index], password, scope.booklet);
      const player = tab.frameLocator('iframe.unitHost');
      await player.getByText('Aufgabe läuft', {exact: true}).waitFor();
      return {...actor, tab, player};
    };
    try {
      const first = await start(owned, 0, 390);
      const second = await start(owned, 1, 1280);
      const decoy = await start(owned, 2, 390);
      const outside = await start(foreign, 0, 1280);
      const ownIds = [first.id, second.id, decoy.id, pendingId];
      const selected = [first.id, second.id].sort();
      assert.equal(new Set([...ownIds, outside.id]).size, 5);
      const originalRuns = persisted(sqliteFile).runs;
      const run = (snapshot, id) => snapshot.runs.find(item => item.number === id);
      assert.equal(originalRuns.find(item => item.number === pendingId).opened, null);
      assert.notEqual(originalRuns.find(item => item.number === first.id).workspace,
        originalRuns.find(item => item.number === outside.id).workspace);

      stage = 'native monitor scopes and selection';
      const otherMonitor = await page();
      const foreignActor = await monitorLogin(otherMonitor, base, foreign, password);
      assert.deepEqual(foreignActor.list.map(row => String(row.testId)), [outside.id]);
      const monitor = await page();
      const operator = await monitorLogin(monitor, base, owned, password);
      assert.deepEqual(operator.list.map(row => String(row.testId)).sort(), ownIds.sort());
      assert.equal(operator.list.find(row => String(row.testId) === pendingId).testState.status, 'pending');
      const row = id => monitor.locator('tc-test-session[data-test-id="' + id + '"]');
      const box = id => row(id).getByRole('checkbox');
      const select = monitor.locator('[data-cy=GM_control_all_tests]').getByRole('switch');
      if (await select.getAttribute('aria-checked') === 'true') await select.click();
      for (const id of ownIds) await row(id).waitFor();
      assert.equal(await box(pendingId).isDisabled(), true);
      assert.equal(await box(pendingId).isChecked(), false);
      const checked = async () => (await monitor.locator('tc-test-session').evaluateAll(rows => rows
        .filter(row => row.querySelector('input[type=checkbox]:checked'))
        .map(row => row.getAttribute('data-test-id')))).sort();
      const chooseBoth = async () => {
        await box(first.id).check();
        await box(second.id).check();
        assert.deepEqual(await checked(), selected);
      };
      const clearBoth = async () => {
        await box(first.id).uncheck();
        await box(second.id).uncheck();
        assert.deepEqual(await checked(), []);
        await monitor.locator('[data-cy=GM_pause_button]:disabled').waitFor();
      };

      stage = 'negative group, role and mixed command checks';
      const commandPath = '/monitor/command';
      const commandData = ids => ({keyword: 'pause', arguments: [], timestamp: Date.now() / 1000, testIds: ids.map(Number)});
      await read(snapshotPath(owned), foreignActor.token, 403);
      await read(snapshotPath(foreign), operator.token, 403);
      await nativeMutation(base, lockPath(owned), 401, undefined, {testIds: [Number(first.id)]});
      await nativeMutation(base, lockPath(owned), 403, first.token, {testIds: [Number(first.id)]});
      await nativeMutation(base, lockPath(owned), 403, foreignActor.token, {testIds: [Number(first.id)]});
      await nativeMutation(base, lockPath(owned), 404, operator.token, {testIds: [Number(outside.id)]});
      await nativeMutation(base, unlockPath(owned), 403, foreignActor.token, {testIds: [Number(first.id)]});
      await nativeMutation(base, commandPath, 403, first.token, commandData([first.id]), 'PUT');
      await nativeMutation(base, commandPath, 404, operator.token, commandData([first.id, outside.id]), 'PUT');
      assert.deepEqual(persisted(sqliteFile).commands, []);
      assert.deepEqual(persisted(sqliteFile).lockLogs, []);

      stage = 'two actual scoped pause acknowledgements';
      const issued = [];
      const command = async (control, keyword) => {
        assert.deepEqual(await checked(), selected);
        assert.equal(await box(pendingId).isDisabled(), true);
        const sent = nativeBrowserReply(monitor, 'PUT', commandPath);
        const acknowledgements = [first, second].map(actor => nativeBrowserReply(actor.tab, 'PATCH',
          path => path.startsWith('/test/' + actor.id + '/command/') && path.endsWith('/executed')));
        await monitor.locator('[data-cy=' + control + ']').click();
        const posted = await sent;
        assert.equal(posted.status(), 201);
        assert.equal(await posted.request().headerValue('authtoken'), operator.token);
        const body = posted.request().postDataJSON();
        assert.equal(body.keyword, keyword);
        assert.deepEqual(body.testIds.map(String).sort(), selected);
        assert.deepEqual(body.arguments, []);
        const replies = await Promise.all(acknowledgements);
        for (const [index, response] of replies.entries()) {
          assert.equal(response.status(), 200);
          assert.equal(await response.request().headerValue('authtoken'), [first, second][index].token);
        }
        const ids = replies.map(response => new URL(response.url()).pathname.split('/').at(-2));
        assert.equal(new Set(ids).size, 1, 'Both participants acknowledged the same command with independent owned check-ins');
        issued.push({keyword, command: ids[0], ids: body.testIds.map(String)});
      };
      await chooseBoth();
      const sessionOrder = () => monitor.locator('tc-test-session').evaluateAll(rows =>
        rows.map(row => row.getAttribute('data-test-id')));
      const ascending = [first.id, second.id, decoy.id, pendingId];
      assert.deepEqual(await sessionOrder(), ascending);
      const loginColumn = monitor.locator('th[mat-sort-header="personLabel"]');
      await loginColumn.click();
      await monitor.locator('th[mat-sort-header="personLabel"][aria-sort="descending"]').waitFor();
      assert.deepEqual(await sessionOrder(), ascending.slice().reverse());
      await monitor.getByRole('button', {name: 'Nach Auswahl sortieren', exact: true}).click();
      await monitor.locator('th.selection-header[aria-sort="ascending"]').waitFor();
      assert.deepEqual((await sessionOrder()).slice(0, 2).sort(), selected);
      await command('GM_pause_button', 'pause');
      for (const actor of [first, second]) {
        await monitor.locator('tc-test-session.paused[data-test-id="' + actor.id + '"]').waitFor();
        assert.equal((await read('/test/' + actor.id, actor.token)).laststate.CONTROLLER, 'PAUSED');
      }
      assert.equal((await read('/test/' + decoy.id, decoy.token)).laststate.CONTROLLER, 'RUNNING');

      assert.deepEqual((await sessionOrder()).slice(0, 2).sort(), selected);
      await loginColumn.click();
      await monitor.locator('th[mat-sort-header="personLabel"][aria-sort="ascending"]').waitFor();
      assert.deepEqual(await sessionOrder(), ascending);
      assert.deepEqual(await checked(), selected);
      stage = 'native selected lock and durable actor attribution';
      await clearBoth();
      await chooseBoth();
      const lock = nativeBrowserReply(monitor, 'POST', lockPath(owned));
      const ids = await checked();
      const returned = await monitor.evaluate(async ({path, ids, token}) => {
        const response = await fetch(path, {method: 'POST', headers: {AuthToken: token, 'Content-Type': 'application/json'},
          body: JSON.stringify({testIds: ids.map(Number)})});
        await response.text();
        return response.status;
      }, {path: lockPath(owned), ids, token: operator.token});
      const lockReply = await lock;
      assert.equal(returned, 200);
      assert.equal(lockReply.status(), 200);
      assert.equal(await lockReply.request().headerValue('authtoken'), operator.token);
      assert.deepEqual(lockReply.request().postDataJSON().testIds.map(String).sort(), selected);
      for (const actor of [first, second]) {
        await monitor.locator('tc-test-session.locked[data-test-id="' + actor.id + '"]').waitFor();
        await read('/test/' + actor.id, actor.token, 423);
      }
      const locked = persisted(sqliteFile);
      const expectedLock = locked.runs.filter(value => value.locked).map(value => value.number).sort();
      assert.deepEqual(expectedLock, selected);
      assert.ok(locked.actor?.number);
      assert.deepEqual(locked.lockLogs, selected.map(number => ({number, actor: locked.actor.number, timestamp: 0, original: 0})));

      stage = 'native Unlock skips an unlocked checked decoy';
      await clearBoth();
      await chooseBoth();
      await box(decoy.id).check();
      const unlock = nativeBrowserReply(monitor, 'POST', unlockPath(owned));
      await monitor.locator('[data-cy=GM_lock_button]').click();
      const released = await unlock;
      assert.equal(released.status(), 200);
      assert.equal(await released.request().headerValue('authtoken'), operator.token);
      assert.deepEqual(released.request().postDataJSON().testIds.map(String).sort(), selected);
      for (const actor of [first, second]) {
        await monitor.locator('tc-test-session.locked[data-test-id="' + actor.id + '"]').waitFor({state: 'detached'});
      }
      assert.deepEqual(persisted(sqliteFile).runs.filter(value => value.locked), []);
      await box(decoy.id).uncheck();

      stage = 'two real résumé acknowledgements and unrelated Tests intact';
      await clearBoth();
      await chooseBoth();
      await command('GM_forward_button', 'resume');
      for (const actor of [first, second]) {
        await monitor.locator('tc-test-session.paused[data-test-id="' + actor.id + '"]').waitFor({state: 'detached'});
        await actor.player.getByText('Aufgabe läuft', {exact: true}).waitFor();
        assert.equal((await read('/test/' + actor.id, actor.token)).laststate.CONTROLLER, 'RUNNING');
      }
      const final = persisted(sqliteFile);
      assert.equal(final.commands.length, 4);
      for (const {keyword, command} of issued) {
        const actual = final.commands.filter(value => value.keyword === keyword);
        assert.deepEqual(actual.map(value => value.number).sort(), selected);
        for (const row of actual) {
          const identity = originalRuns.find(run => run.number === row.number);
          assert.deepEqual([row.command, row.runId, row.person, row.actor, row.executed],
            [command, identity.runId, identity.person, final.actor.id, 1]);
        }
      }
      assert.deepEqual(final.lockLogs, locked.lockLogs);
      assert.equal(run(final, pendingId).opened, null);
      assert.equal(run(final, pendingId).controller, null);
      assert.equal(run(final, decoy.id).controller, 'RUNNING');
      assert.equal(run(final, outside.id).controller, 'RUNNING');
      assert.equal(await box(pendingId).isDisabled(), true);
      assert.deepEqual(errors, []);
      await monitor.screenshot({path: join(output, 'selected-bulk-tests.png')});
      await writeFile(join(output, 'result.json'), JSON.stringify({browser: browser.version(), passed: true,
        selected, decoyId: decoy.id, foreignId: outside.id, pendingId, issued, lockLogs: final.lockLogs,
        unlockSkippedCheckedRunningDecoy: true, exactScopePreserved: true, errors}, null, 2) + '\n');
      console.log('native_monitor_bulk=two-selected,exact-lock-unlock,acknowledged,unopened-and-foreign-preserved:passed');
    } catch (error) {
      const artifacts = process.env.UI_SMOKE_ARTIFACT_DIR ? dirname(output) : output;
      await lastPage?.screenshot({path: join(artifacts, 'failure.png')}).catch(() => undefined);
      await writeFile(join(artifacts, 'failure.json'), JSON.stringify({stage, error: String(error), errors}, null, 2) + '\n');
      throw new Error(stage, {cause: error});
    }
  }
});
