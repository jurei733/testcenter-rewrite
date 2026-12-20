import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {fetchHeldSmokeRoute} from './fetch-held-smoke-route.mjs';
import {launchOwnedNativeParticipant, nativeBrowserReply, nativeFixtureXml as xml,
  withOwnedNativeParticipantBrowser} from './native-participant-browser-fixture.mjs';
import {raceWithSmokeDeadline} from './smoke-deadline.mjs';

const tenantKey = 'owned-monitor-finish';
const owned = {workspaceKey: 'owned', group: 'OWNED.FINISH', monitor: 'owned-finish-monitor',
  groupLabel: 'Erhebungsgruppe Nord – eigener Prüfsatz mit langem Gruppennamen',
  booklet: 'OWNED.FINISH.BOOK', people: ['finish-visible', 'finish-hidden', 'finish-offline', 'finish-prelocked', 'finish-pending']};
const foreign = {workspaceKey: 'foreign', group: 'FOREIGN.FINISH', monitor: 'foreign-finish-monitor',
  booklet: 'FOREIGN.FINISH.BOOK', people: ['finish-foreign']};
const unit = 'FINISH.UNIT';
const block = 'FINISH.BLOCK';
const fixture = {};
const ids = values => values.map(String).sort();
const snapshotPath = scope => '/monitor/group/' + scope.group + '/test-sessions';
const lockPath = '/monitor/group/' + owned.group + '/tests/lock';
const commandPath = '/monitor/command';

async function seed({services, password}) {
  await services.platform.createTenant({tenantKey, displayName: 'Owned finish control'});
  const metadata = JSON.stringify({
    $schema: 'https://raw.githubusercontent.com/verona-interfaces/metadata/master/verona-module-metadata.json',
    id: 'owned-finish-player', version: '6.0.4', specVersion: '6.0', metadataVersion: '2.0', type: 'player',
    name: [{lang: 'de', value: 'Eigener Player'}]
  });
  const player = `<!doctype html><script type="application/ld+json">${metadata}</script><main>Eigene Aufgabe</main><script>
    addEventListener('message', event => {
      if (event.source === parent && event.data?.type === 'vopStartCommand') document.querySelector('main').textContent = 'Aufgabe läuft';
    });
    parent.postMessage({type:'vopReadyNotification',metadata:{specVersion:'6.0'}}, '*');
  </script>`;
  for (const {workspaceKey, group, groupLabel = 'Eigene Gruppe', monitor, booklet, people} of [owned, foreign]) {
    await services.platform.createWorkspace({tenantKey, workspaceKey, displayName: 'Arbeitsbereich ' + workspaceKey});
    const upload = (fileName, sourceDocument, mediaType = 'application/xml') =>
      services.contentIntake.uploadWorkspaceFile({tenantKey, workspaceKey, fileName, sourceDocument, mediaType});
    await upload('owned-finish-player-6.0.html', player, 'text/html');
    await upload('owned-unit.xml', xml('Unit', 'unit-xml/17.6',
      '<Metadata><Id>' + unit + '</Id><Label>Eigene Aufgabe</Label></Metadata>' +
      '<Definition player="owned-finish-player@6.0.4">Aufgabe</Definition>'));
    const assembled = await upload('owned-booklet.xml', xml('Booklet', 'testcenter-booklet-xml/18.0',
      '<Metadata><Id>' + booklet + '</Id><Label>Eigenes Testheft</Label></Metadata>' +
      '<BookletConfig><Config key="test_state_buffer_time">250</Config></BookletConfig>' +
      '<Units><Testlet id="' + block + '" label="Zeitblock"><Restrictions><TimeMax minutes="10"/></Restrictions>' +
      '<Unit id="' + unit + '" label="Eigene Aufgabe"/></Testlet></Units>'));
    assert.equal(assembled.workspaceAvailability.status, 'available');
    const logins = people.map(name => '<Login name="' + name + '" pw="' + password +
      '" mode="run-hot-return"><Booklet>' + booklet + '</Booklet></Login>');
    await upload('owned-roster.xml', xml('Testtakers', 'testcenter-testtaker-xml/18.0',
      '<Metadata/><Profiles><GroupMonitor><Profile id="full" label="Vollständig" view="full" groupColumn="show" ' +
      'bookletColumn="show" unitColumn="show"/></GroupMonitor></Profiles>' +
      '<Group id="' + group + '" label="' + groupLabel + '">' + logins.join('') +
      '<Login name="' + monitor + '" pw="' + password + '" mode="monitor-group"><Profile id="full"/></Login></Group>'));
  }
  for (const [index, kind] of ['offline', 'prelocked', 'pending'].entries()) {
    const {token} = await services.originalSession.login({name: owned.people[index + 2], password});
    const testNumber = await services.originalTest.create({token, bookletName: owned.booklet});
    fixture[kind] = testNumber;
    if (kind === 'pending') continue;
    await services.originalTest.read({token, testNumber});
    const fields = {CURRENT_UNIT_ID: unit, CONTROLLER: 'RUNNING'};
    if (kind === 'prelocked') fields.CONNECTION = 'POLLING';
    await services.originalTest.patchState({token, testNumber, patch: Object.entries(fields).map(([key, content], field) =>
      ({key, content, timeStamp: 100 + field}))});
    if (kind === 'prelocked') await services.originalTest.patchLock({token, testNumber, body: {
      timeStamp: 200, message: 'Fixture already locked'
    }});
  }
}

function persisted(sqliteFile) {
  const db = new DatabaseSync(sqliteFile, {readOnly: true});
  try {
    db.exec('PRAGMA busy_timeout=1000');
    const runs = db.prepare(`SELECT n.test_number AS number, n.test_run_id AS runId, n.participant_session_id AS person,
      n.workspace_id AS workspace, r.locked, json_extract(r.original_result_state_json,'$.lastOpenedAt') AS opened,
      json_extract(r.original_test_state_json,'$.CONTROLLER') AS controller,
      json_extract(r.original_test_state_json,'$.CONNECTION') AS connection
      FROM original_test_numbers n JOIN test_runs r ON n.test_run_id=r.test_run_id ORDER BY n.test_number`)
      .all().map(row => ({...row}));
    const commands = db.prepare(`SELECT command_number AS command, test_number AS number, test_run_id AS runId,
      participant_session_id AS person, commander_participant_session_id AS actor, keyword, executed,
      arguments_json AS commandArgs FROM original_native_commands ORDER BY command_number, test_number`).all().map(row => ({...row}));
    const lockLogs = db.prepare(`SELECT n.test_number AS number, l.log_content AS actor, l.timestamp, l.original_timestamp AS original
      FROM participant_test_logs l JOIN original_test_numbers n ON n.test_run_id=l.test_run_id
      WHERE l.log_key='locked by monitor' ORDER BY n.test_number`).all().map(row => ({...row}));
    const actor = db.prepare('SELECT participant_session_id AS id, person_number AS number FROM original_person_numbers WHERE original_login_key=?')
      .get(owned.monitor);
    return {runs, commands, lockLogs, actor};
  } finally {db.close();}
}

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

await withOwnedNativeParticipantBrowser({scenario: 'native-monitor-finish-all', seed,
  async run({browser, base, password, output, sqliteFile, read}) {
    const errors = [];
    const wire = [];
    const report = {passed: false};
    let activePage;
    let stage = 'actual timed, open and unopened native tests';
    const page = async (width = 1280) => {
      activePage = await browser.newPage({viewport: {width, height: 844}, locale: 'de-DE'});
      activePage.setDefaultTimeout(20000);
      activePage.on('pageerror', error => errors.push(String(error)));
      return activePage;
    };
    const start = async (scope, index, width) => {
      const tab = await page(width);
      const timer = nativeBrowserReply(tab, 'PATCH', path => /^\/test\/[1-9][0-9]*\/timer$/u.test(path), 200);
      const actor = await launchOwnedNativeParticipant(tab, base, scope.people[index], password, scope.booklet);
      await tab.waitForURL(url => url.pathname === '/app/native-test/' + actor.id + '/u/1');
      const player = tab.frameLocator('iframe.unitHost').getByText('Aufgabe läuft', {exact: true});
      await player.waitFor();
      const timerReply = await timer;
      assert.equal(new URL(timerReply.url()).pathname, '/test/' + actor.id + '/timer');
      const clock = await timerReply.json();
      assert.equal(clock.testletKey, block);
      assert.ok(clock.remainingMilliseconds > 0 && clock.remainingMilliseconds <= 600_000);
      return {...actor, tab, player};
    };
    const record = (data, id) => {
      const result = data.runs.find(row => row.number === id);
      assert.ok(result, 'Missing persisted native test ' + id);
      return result;
    };
    try {
      const visible = await start(owned, 0, 390);
      const hidden = await start(owned, 1, 1280);
      const outside = await start(foreign, 0, 390);
      const active = [visible, hidden];
      const ownIds = ids([visible.id, hidden.id, fixture.offline, fixture.prelocked, fixture.pending]);
      assert.equal(new Set([...ownIds, outside.id]).size, 6);

      stage = 'original scoped monitor and foreign actor admission';
      const other = await page();
      const outsider = await monitorLogin(other, base, foreign, password);
      assert.deepEqual(outsider.list.map(row => String(row.testId)), [outside.id]);
      const monitor = await page();
      monitor.on('request', request => {
        const path = new URL(request.url()).pathname;
        if ([snapshotPath(owned), lockPath, commandPath].includes(path)) wire.push({path, method: request.method()});
      });
      const operator = await monitorLogin(monitor, base, owned, password);
      assert.deepEqual(ids(operator.list.map(row => row.testId)), ownIds);
      const finish = monitor.locator('[data-cy=GM_end_button]');
      const dialog = monitor.locator('mat-dialog-container');
      const cancel = dialog.locator('[data-cy=dialog-cancel]');
      const finishGeometry = () => finish.evaluate(button => {
        const bounds = button.getBoundingClientRect();
        const bottomTarget = document.elementFromPoint(bounds.left + bounds.width / 2, bounds.bottom - 3);
        return {
          viewportHeight: document.documentElement.clientHeight,
          buttonTop: bounds.top,
          buttonBottom: bounds.bottom,
          bottomTargetAvailable: button.contains(bottomTarget)
        };
      });
      stage = 'desktop search shares the status row and leaves the finish action visible';
      await monitor.getByRole('searchbox', {name: 'Teilnehmende suchen', exact: true}).waitFor();
      await finish.waitFor();
      const header = monitor.locator('.monitor-header');
      report.desktopHeader = await header.evaluate(row => {
        const bounds = selector => row.querySelector(selector).getBoundingClientRect();
        const search = bounds('.participant-search');
        const menu = bounds('.corner-menu');
        return {overlap: Math.min(search.bottom, menu.bottom) - Math.max(search.top, menu.top),
          gap: menu.left - search.right};
      });
      report.desktopFinish = await finishGeometry();
      const stateIcon = monitor.locator('tc-test-session .super-state .unit-badge').first();
      await stateIcon.waitFor();
      report.splitLayout = {
        statusMargin: await stateIcon.evaluate(icon => getComputedStyle(icon).marginInlineStart),
        footerSpace: await finish.evaluate(button =>
          button.closest('mat-drawer').getBoundingClientRect().bottom - button.getBoundingClientRect().bottom)
      };
      assert.equal(report.splitLayout.statusMargin, '0px', 'Status icons must align with the identity heading');
      assert.ok(report.splitLayout.footerSpace >= 30, 'Leave the full toolbar inset below the finish action');
      assert.ok(report.desktopHeader.overlap > 0 && report.desktopHeader.gap >= 0,
        'The search and status controls must fit next to one another in the desktop monitor');
      assert.ok(report.desktopFinish.buttonTop >= 0 && report.desktopFinish.buttonBottom <= report.desktopFinish.viewportHeight &&
        report.desktopFinish.bottomTargetAvailable, 'The desktop finish action must be fully in view');
      stage = 'finish action remains visible below a wrapped heading';
      await monitor.setViewportSize({width: 390, height: 844});
      await monitor.locator('.group-monitor-toolbar.compact-heading').waitFor();
      await monitor.getByRole('heading', {name: new RegExp(owned.groupLabel, 'u')}).waitFor();
      report.narrowFinish = await finishGeometry();
      assert.ok(report.narrowFinish.buttonBottom <= report.narrowFinish.viewportHeight &&
        report.narrowFinish.bottomTargetAvailable, 'The wrapped heading must leave all of the finish action visible and reachable');
      await monitor.screenshot({path: join(output, 'finish-action-narrow.png')});
      await finish.focus();
      await monitor.keyboard.press('Enter');
      await dialog.getByText('Testdurchführung beenden', {exact: true}).waitFor();
      await monitor.screenshot({path: join(output, 'finish-dialog-narrow.png')});
      await cancel.click();
      await dialog.waitFor({state: 'detached'});

      stage = 'finish action remains reachable in a short monitor window';
      await monitor.setViewportSize({width: 320, height: 568});
      await finish.scrollIntoViewIfNeeded();
      report.shortNarrowFinish = await finishGeometry();
      assert.ok(report.shortNarrowFinish.buttonTop >= 0 &&
        report.shortNarrowFinish.buttonBottom <= report.shortNarrowFinish.viewportHeight &&
        report.shortNarrowFinish.bottomTargetAvailable, 'The finish action must be reachable after scrolling the short monitor window');
      await monitor.setViewportSize({width: 1280, height: 844});
      stage = 'owned monitor and foreign actor admission';
      const state = id => operator.list.find(row => String(row.testId) === id).testState;
      for (const actor of active) {
        assert.equal(state(actor.id).CONTROLLER, 'RUNNING');
        assert.equal(state(actor.id).CONNECTION, 'POLLING');
      }
      assert.equal(state(fixture.pending).status, 'pending');
      assert.equal(state(fixture.prelocked).status, 'locked');
      assert.equal(state(fixture.offline).CONTROLLER, 'RUNNING');
      assert.ok(!['POLLING', 'WEBSOCKET'].includes(state(fixture.offline).CONNECTION));
      await read(snapshotPath(owned), outsider.token, 403);
      await read(snapshotPath(foreign), operator.token, 403);
      const denied = await fetch(base + lockPath, {method: 'POST', headers: {
        AuthToken: outsider.token, 'Content-Type': 'application/json'
      }, body: JSON.stringify({testIds: [Number(visible.id)]})});
      assert.equal(denied.status, 403);
      await denied.text();
      const baseline = persisted(sqliteFile);
      assert.equal(record(baseline, fixture.pending).opened, null);
      assert.equal(record(baseline, fixture.prelocked).locked, 1);
      assert.notEqual(record(baseline, fixture.offline).opened, null);
      assert.notEqual(record(baseline, visible.id).workspace, record(baseline, outside.id).workspace);
      assert.deepEqual(baseline.commands, []);
      assert.deepEqual(baseline.lockLogs, []);

      stage = 'visible filter, manual selection and cancelled confirmation';
      const row = id => monitor.locator('tc-test-session[data-test-id="' + id + '"]');
      for (const id of ownIds) await row(id).waitFor();
      const select = monitor.locator('[data-cy=GM_control_all_tests]').getByRole('switch');
      if (await select.getAttribute('aria-checked') === 'true') await select.click();
      const checked = async () => ids(await monitor.locator('tc-test-session').evaluateAll(rows => rows
        .filter(row => row.querySelector('input[type=checkbox]:checked')).map(row => row.getAttribute('data-test-id'))));
      const search = monitor.getByRole('searchbox', {name: 'Teilnehmende suchen', exact: true});
      await search.fill(owned.people[0]);
      await row(hidden.id).waitFor({state: 'detached'});
      await row(visible.id).getByRole('checkbox').check();
      assert.deepEqual(await checked(), [visible.id]);
      const confirm = monitor.locator('[data-cy=dialog-confirm]');
      await finish.click();
      await dialog.getByText('Testdurchführung beenden', {exact: true}).waitFor();
      await dialog.getByText('Achtung! Diese Aktion sperrt und beendet sämtliche Tests dieser Sitzung.', {exact: true}).waitFor();
      assert.equal((await confirm.textContent()).trim(), 'Ja, ich möchte die Testdurchführung beenden');
      const writes = () => wire.filter(item => item.path === lockPath || item.path === commandPath);
      await monitor.screenshot({path: join(output, 'finish-confirmation.png')});
      await cancel.click();
      await dialog.waitFor({state: 'detached'});
      assert.deepEqual(await checked(), [visible.id]);
      assert.equal(await row(hidden.id).count(), 0);
      assert.deepEqual(writes(), []);
      assert.deepEqual(persisted(sqliteFile).runs, baseline.runs);

      stage = 'single confirmed complete scoped snapshot';
      const lock = nativeBrowserReply(monitor, 'POST', lockPath);
      const terminate = nativeBrowserReply(monitor, 'PUT', commandPath);
      const acknowledgements = active.map(actor => nativeBrowserReply(actor.tab, 'PATCH',
        path => path.startsWith('/test/' + actor.id + '/command/') && path.endsWith('/executed')));
      const pattern = base + snapshotPath(owned);
      const gate = Promise.withResolvers();
      const received = Promise.withResolvers();
      void received.promise.catch(() => {});
      const statePath = '/test/' + hidden.id + '/state';
      const checkpointArrived = Promise.withResolvers();
      const releaseCheckpoint = Promise.withResolvers();
      const releaseTerminate = Promise.withResolvers();
      const isPeriodicCheckpoint = request => {
        if (request.method() !== 'PATCH' || new URL(request.url()).pathname !== statePath) return false;
        const updates = request.postDataJSON();
        return updates.length > 0 && updates.every(update => update.key === 'TESTLETS_TIMELEFT');
      };
      let heldCheckpoint;
      const checkpointHandler = async route => {
        if (!heldCheckpoint && isPeriodicCheckpoint(route.request())) {
          heldCheckpoint = route.request();
          checkpointArrived.resolve(heldCheckpoint);
          await releaseCheckpoint.promise;
        }
        await route.continue();
      };
      let gateReleased = false;
      const handler = async route => {
        try {
          const reply = await fetchHeldSmokeRoute(route);
          assert.equal(reply.status(), 200);
          received.resolve({rows: await reply.json(), token: await route.request().headerValue('authtoken')});
          await gate.promise;
          await route.fulfill({response: reply});
        } catch (error) {
          received.reject(error);
          if (!gateReleased) errors.push(String(error));
        }
      };
      try {
        stage = 'hold an actual timer checkpoint from the active filtered participant';
        await hidden.tab.route(base + statePath, checkpointHandler);
        const checkpoint = await raceWithSmokeDeadline(checkpointArrived.promise, 20_000, () => {
          throw Error('The active participant did not emit a periodic timer checkpoint');
        });
        const checkpointReply = hidden.tab.waitForResponse(reply => reply.request() === checkpoint);
        void checkpointReply.catch(() => {});
        await monitor.route(base + commandPath, async route => {
          if (route.request().method() === 'PUT') await releaseTerminate.promise;
          await route.continue();
        });
        await finish.click();
        await confirm.waitFor();
        await monitor.route(pattern, handler);
        const boundary = wire.length;
        await confirm.click();
        const held = await raceWithSmokeDeadline(received.promise, 15_000, () => {
          throw Error('Finish confirmation did not request a real native snapshot');
        });
        assert.equal(held.token, operator.token);
        assert.deepEqual(ids(held.rows.map(item => item.testId)), ownIds);
        await dialog.waitFor({state: 'detached'});
        await monitor.locator('#shield').waitFor();
        await monitor.screenshot({path: join(output, 'finish-waiting-for-scoped-snapshot.png')});
        await assert.rejects(finish.click({trial: true, timeout: 350}), {name: 'TimeoutError'});
        await finish.focus();
        await monitor.keyboard.press('Enter');
        assert.equal(await dialog.count(), 0);
        assert.deepEqual(writes(), []);
        assert.deepEqual(persisted(sqliteFile).commands, []);
        gateReleased = true;
        gate.resolve();

        stage = 'lock, discard a stale timer checkpoint, then terminate the exact connected recipients';
        const locked = await lock;
        assert.equal(locked.status(), 200);
        assert.equal(await locked.request().headerValue('authtoken'), operator.token);
        const expectedLock = ids([visible.id, hidden.id, fixture.offline]);
        assert.deepEqual(ids(locked.request().postDataJSON().testIds), expectedLock);
        releaseCheckpoint.resolve();
        const timerState = await checkpointReply;
        assert.equal(timerState.status(), 200);
        const checkpointResult = JSON.parse((await timerState.headerValue('x-native-state-result')) ?? 'null');
        assert.equal(checkpointResult?.currentSuperseded ?? checkpointResult?.superseded, true);
        const commandsBeforeRelease = persisted(sqliteFile).commands;
        assert.deepEqual(commandsBeforeRelease, []);
        report.periodicCheckpoint = {testId: hidden.id, superseded: true, commandsBeforeRelease: commandsBeforeRelease.length};
        releaseTerminate.resolve();
        const dispatched = await terminate;
        assert.equal(dispatched.status(), 201);
        assert.equal(await dispatched.request().headerValue('authtoken'), operator.token);
        const command = dispatched.request().postDataJSON();
        const expectedTerminate = ids(active.map(actor => actor.id));
        assert.equal(command.keyword, 'terminate');
        assert.deepEqual(command.arguments, ['lock']);
        assert.deepEqual(ids(command.testIds), expectedTerminate);
        const ordered = wire.slice(boundary);
        assert.equal(ordered[0]?.path, snapshotPath(owned));
        assert.deepEqual(writes(), [{method: 'POST', path: lockPath}, {method: 'PUT', path: commandPath}]);
        const replies = await Promise.all(acknowledgements);
        const commandIds = [];
        for (const [index, reply] of replies.entries()) {
          assert.equal(reply.status(), 200);
          assert.equal(await reply.request().headerValue('authtoken'), active[index].token);
          commandIds.push(new URL(reply.url()).pathname.split('/').at(-2));
        }
        assert.equal(new Set(commandIds).size, 1);
        assert.match(commandIds[0], /^[1-9][0-9]*$/u);
        Object.assign(report, {expectedLock, expectedTerminate, commandId: commandIds[0]});
      } finally {
        gateReleased = true;
        gate.resolve();
        releaseCheckpoint.resolve();
        releaseTerminate.resolve();
        await hidden.tab.unroute(base + statePath, checkpointHandler);
        await monitor.unrouteAll({behavior: 'ignoreErrors'});
      }

      stage = 'native chooser, terminal Starter and durable boundary';
      await monitor.waitForURL(url => url.pathname === '/app/group-monitor');
      await monitor.locator('[data-cy=gm-card-0]').getByRole('button', {name: 'Gruppen-Monitor Starten', exact: true}).click();
      for (const id of ownIds) await row(id).waitFor();
      assert.equal(await row(outside.id).count(), 0);
      await search.waitFor({state: 'visible'});
      assert.equal(await search.inputValue(), '');
      for (const actor of active) {
        const card = actor.tab.locator('[data-cy="booklet-' + owned.booklet + '"]').getByRole('button');
        await card.getByText('Fertig', {exact: true}).waitFor();
        assert.equal(await card.isDisabled(), true);
        assert.equal(await actor.tab.getByText('Testzustand geändert', {exact: true}).count(), 0);
        assert.equal(await actor.tab.locator('iframe.unitHost').count(), 0);
        await read('/test/' + actor.id, actor.token, 423);
      }
      await outside.player.waitFor();
      assert.equal((await read('/test/' + outside.id, outside.token)).laststate.CONTROLLER, 'RUNNING');
      const final = persisted(sqliteFile);
      for (const actor of active) {
        const run = record(final, actor.id);
        assert.equal(run.locked, 1);
        assert.equal(run.controller, 'TERMINATED');
        assert.equal(run.opened, record(baseline, actor.id).opened);
      }
      assert.deepEqual(record(final, fixture.offline), {...record(baseline, fixture.offline), locked: 1});
      for (const id of [fixture.prelocked, fixture.pending, outside.id]) assert.deepEqual(record(final, id), record(baseline, id));
      assert.deepEqual(ids(final.lockLogs.map(item => item.number)), report.expectedLock);
      for (const log of final.lockLogs) {
        assert.equal(String(log.actor), String(final.actor.number));
        assert.equal(log.timestamp, 0);
        assert.equal(log.original, 0);
      }
      assert.deepEqual(final.commands.map(({number}) => number).sort(), report.expectedTerminate);
      for (const command of final.commands) {
        const run = record(final, command.number);
        assert.deepEqual(command, {command: report.commandId, number: run.number, runId: run.runId,
          person: run.person, actor: final.actor.id, keyword: 'terminate', executed: 1, commandArgs: '["lock"]'});
      }
      assert.deepEqual(errors, []);
      await monitor.screenshot({path: join(output, 'finish-completed-native-monitor.png')});
      Object.assign(report, {passed: true, pending: fixture.pending, offline: fixture.offline, prelocked: fixture.prelocked,
        foreign: outside.id, lockLogs: final.lockLogs, commands: final.commands});
      console.log('native-monitor-finish-all passed ' + output);
    } catch (error) {
      Object.assign(report, {stage, error: String(error), url: activePage?.url(), errors});
      if (activePage) await activePage.screenshot({path: join(output, 'failure.png')}).catch(() => {});
      throw error;
    } finally {await writeFile(join(output, 'result.json'), JSON.stringify({...report, wire}, null, 2) + '\n');}
  }
});
