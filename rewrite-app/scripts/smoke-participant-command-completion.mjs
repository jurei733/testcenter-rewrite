import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {launchOwnedNativeParticipant, nativeBrowserReply, nativeFixtureXml as xml,
  withOwnedNativeParticipantBrowser} from './native-participant-browser-fixture.mjs';
import {raceWithSmokeDeadline} from './smoke-deadline.mjs';
import {createSmokeRouteFailureGate, describeSmokeRouteFailure} from './smoke-route-failure-gate.mjs';

const tenantKey = 'owned-terminal-command';
const workspaceKey = 'native';
const targetGroup = 'COMMAND.OWNED';
const siblingGroup = 'COMMAND.SIBLING';
const targetName = 'owned-terminal-target';
const siblingName = 'owned-terminal-sibling';
const monitorName = 'owned-terminal-monitor';
const booklet = 'COMMAND.BOOK';
const unit = 'COMMAND.UNIT';
const terminalKey = 'command executed';
const terminalCommand = 'terminate lock';

async function seed({services, password}) {
  await services.platform.createTenant({tenantKey, displayName: 'Owned terminal completion'});
  await services.platform.createWorkspace({tenantKey, workspaceKey, displayName: 'Owned commands'});
  const upload = (fileName, sourceDocument, mediaType = 'application/xml') =>
    services.contentIntake.uploadWorkspaceFile({tenantKey, workspaceKey, fileName, sourceDocument, mediaType});
  const metadata = JSON.stringify({
    $schema: 'https://raw.githubusercontent.com/verona-interfaces/metadata/master/verona-module-metadata.json',
    id: 'owned-command-player', version: '6.0.4', specVersion: '6.0', metadataVersion: '2.0',
    type: 'player', name: [{lang: 'de', value: 'Eigener Player'}]
  });
  const player = [
    '<!doctype html><script type="application/ld+json">' + metadata + '</script><body>Eigene Aufgabe<script>',
    'addEventListener("message",event=>{if(event.source===parent&&event.data?.type==="vopStartCommand")',
    'document.body.dataset.started="true";});',
    'parent.postMessage({type:"vopReadyNotification",metadata:{specVersion:"6.0"}},"*");',
    '</script></body>'
  ].join('');
  await upload('owned-command-player-6.0.html', player, 'text/html');
  await upload('unit.xml', xml('Unit', 'unit-xml/17.6',
    '<Metadata><Id>' + unit + '</Id><Label>Eigene Aufgabe</Label></Metadata>' +
    '<Definition player="owned-command-player@6.0.4">Aufgabe</Definition>'));
  await upload('booklet.xml', xml('Booklet', 'testcenter-booklet-xml/18.0',
    '<Metadata><Id>' + booklet + '</Id><Label>Eigener Befehlsabschluss</Label></Metadata>' +
    '<BookletConfig><Config key="test_state_buffer_time">250</Config></BookletConfig>' +
    '<Units><Unit id="' + unit + '" label="Eigene Aufgabe"/></Units>'));
  const login = name => '<Login name="' + name + '" pw="' + password +
    '" mode="run-hot-return"><Booklet>' + booklet + '</Booklet></Login>';
  await upload('roster.xml', xml('Testtakers', 'testcenter-testtaker-xml/18.0',
    '<Metadata/><Profiles><GroupMonitor><Profile id="full" label="Vollständig" view="full"/></GroupMonitor></Profiles>' +
    '<Group id="' + targetGroup + '" label="Eigene Testgruppe">' + login(targetName) +
    '<Login name="' + monitorName + '" pw="' + password + '" mode="monitor-group"><Profile id="full"/></Login></Group>' +
    '<Group id="' + siblingGroup + '" label="Weitere Testgruppe">' + login(siblingName) + '</Group>'));
}

function persisted(file, testId) {
  const database = new DatabaseSync(file, {readOnly: true});
  try {
    database.exec('PRAGMA busy_timeout=1000');
    const run = database.prepare(
      'SELECT n.test_run_id, r.status, r.locked, r.current_unit_key FROM original_test_numbers n ' +
      'JOIN test_runs r ON r.test_run_id=n.test_run_id WHERE n.test_number=?'
    ).get(testId);
    assert.ok(run);
    const commands = database.prepare(
      'SELECT command_number, keyword, executed FROM original_native_commands WHERE test_number=? ORDER BY command_number'
    ).all(testId);
    const logs = database.prepare(
      'SELECT participant_test_log_id, log_content, timestamp FROM participant_test_logs ' +
      'WHERE test_run_id=? AND log_key=?'
    ).all(run.test_run_id, terminalKey);
    return {run, commands, logs};
  } finally {database.close();}
}

function hasExpectedTerminalPackets({id, body, count}) {
  return Object.keys(localStorage).filter(key => key.startsWith('testcenter-native-test-journal:v1:'))
    .flatMap(key => JSON.parse(localStorage.getItem(key)).entries)
    .filter(row => row.id === id && row.kind === 'log' && row.phase === 'ready' && row.payload === body)
    .length === count;
}

await withOwnedNativeParticipantBrowser({scenario: 'participant-command-completion', seed,
  async run({browser, base, password, output, sqliteFile, read}) {
    const errors = [], checks = [], packets = [];
    const routeGate = createSmokeRouteFailureGate();
    const servedLock = Promise.withResolvers(), releaseLock = Promise.withResolvers();
    const firstLog = Promise.withResolvers(), abandonReply = Promise.withResolvers();
    const recoveredLog = Promise.withResolvers();
    const mark = value => {
      checks.push(value);
      console.log('native_participant_command_completion=' + value + ':passed');
    };
    const awaitObserved = (handle, name) => raceWithSmokeDeadline(handle.promise, 20_000, () => {
      throw routeGate.failure(Error('Awaiting ' + name + ' timed out'));
    });
    let targetPage, context;
    try {
      const ownedPage = async () => {
        const tab = await browser.newPage({viewport: {width: 1280, height: 844}, locale: 'de-DE'});
        tab.setDefaultTimeout(20_000);
        tab.on('pageerror', error => errors.push(String(error)));
        return tab;
      };
      targetPage = await ownedPage();
      context = targetPage.context();
      const siblingPage = await ownedPage();
      const target = await launchOwnedNativeParticipant(targetPage, base, targetName, password, booklet);
      const sibling = await launchOwnedNativeParticipant(siblingPage, base, siblingName, password, booklet);
      const player = page => page.frameLocator('iframe.unitHost').locator('body[data-started=true]');
      await player(targetPage).waitFor();
      await player(siblingPage).waitFor();
      assert.notEqual(target.id, sibling.id);
      const targetPath = '/test/' + target.id;
      const siblingPath = '/test/' + sibling.id;
      await read(targetPath, sibling.token, 403);
      await read(siblingPath, target.token, 403);
      assert.equal((await read(siblingPath, sibling.token)).laststate.CONTROLLER, 'RUNNING');

      const monitor = await ownedPage();
      await monitor.goto(base + '/app/group-monitor/' + targetGroup + '?ui=original');
      const submit = monitor.locator('[data-cy=login-user]');
      await monitor.getByRole('textbox', {name: 'Anmeldename', exact: true}).fill(monitorName);
      await submit.click();
      await monitor.getByLabel('Kennwort', {exact: true}).fill(password);
      const signed = nativeBrowserReply(monitor, 'PUT', '/session', 200);
      await submit.click();
      const monitorActor = await (await signed).json();
      assert.equal(monitorActor.loginName, monitorName);
      assert.notEqual(monitorActor.token, target.token);
      const group = nativeBrowserReply(monitor, 'GET', '/monitor/group/' + targetGroup + '/test-sessions', 200);
      await monitor.getByRole('button', {name: 'Gruppen-Monitor Starten', exact: true}).click();
      const groupReply = await group;
      assert.equal(await groupReply.request().headerValue('authtoken'), monitorActor.token);
      assert.deepEqual((await groupReply.json()).map(row =>
        [String(row.testId), row.personLabel, row.bookletName]), [[target.id, targetName, booklet]]);
      await monitor.locator('tc-test-session[data-test-id="' + target.id + '"]').waitFor();
      await read(targetPath, monitorActor.token, 403);
      mark('native-participant-and-monitor-use-distinct-owned-credentials-and-selected-tests');

      let lockRequests = 0;
      await context.route(base + targetPath + '/lock', routeGate.wrap('held lock reply after server commit', async route => {
        assert.equal(route.request().method(), 'PATCH');
        assert.equal(await route.request().headerValue('authtoken'), target.token);
        assert.equal(route.request().postDataJSON().message, 'BOOKLETLOCKEDbyOPERATOR');
        const response = await route.fetch();
        assert.equal(response.status(), 200);
        lockRequests += 1;
        servedLock.resolve();
        await releaseLock.promise;
        await route.fulfill({response});
      }));

      await context.route(base + targetPath + '/log', routeGate.wrap('owned terminal completion reply', async route => {
        const request = route.request();
        const body = request.postData();
        if (request.method() !== 'PUT' || !request.postDataJSON()?.some(row =>
          row.key === terminalKey && row.content === terminalCommand)) {
          await route.continue();
          return;
        }
        assert.equal(await request.headerValue('authtoken'), target.token);
        assert.equal(await request.headerValue('authorization'), null);
        const delivery = await request.headerValue('x-native-delivery-id');
        assert.match(delivery, /^[a-f0-9-]{36}$/u);
        const response = await route.fetch();
        assert.equal(response.status(), 201);
        const packet = {body, delivery, backendStatus: response.status()};
        packets.push(packet);
        if (packets.length === 1) {
          firstLog.resolve(packet);
          // Keep the accepted reply away from the old document until a real reload abandons its request.
          await abandonReply.promise;
          await route.abort('aborted');
        } else {
          await route.fulfill({response});
          recoveredLog.resolve(packet);
        }
      }));

      const sent = nativeBrowserReply(monitor, 'PUT', '/monitor/command', 201);
      const ack = nativeBrowserReply(targetPage, 'PATCH', path =>
        path.startsWith(targetPath + '/command/') && path.endsWith('/executed'), 200);
      await monitor.locator('[data-cy=GM_end_button]').click();
      await monitor.locator('[data-cy=dialog-confirm]').click();
      const issued = (await sent).request();
      assert.equal(await issued.headerValue('authtoken'), monitorActor.token);
      const {keyword, arguments: args, testIds} = issued.postDataJSON();
      assert.deepEqual([keyword, args, testIds.map(String)], ['terminate', ['lock'], [target.id]]);
      const receipt = await ack;
      assert.equal(await receipt.request().headerValue('authtoken'), target.token);
      assert.equal(receipt.request().postData(), '{}');
      const commandNumber = new URL(receipt.url()).pathname.split('/').at(-2);
      await awaitObserved(servedLock, 'the persisted owned lock');
      const locked = persisted(sqliteFile, target.id);
      assert.equal(locked.run.locked, 1);
      assert.deepEqual(locked.commands.map(row => [row.command_number, row.keyword, row.executed]), [[commandNumber, 'terminate', 1]]);
      assert.deepEqual(locked.logs, []);
      assert.deepEqual(packets, []);
      await read(targetPath, target.token, 423);
      assert.equal(new URL(targetPage.url()).pathname.startsWith('/app/native-test/' + target.id + '/'), true);
      mark('accepted-monitor-finish-locks-the-exact-test-before-terminal-continuation');
      const releasedAt = Date.now();
      releaseLock.resolve();

      const first = await awaitObserved(firstLog, 'the server-committed terminal completion');
      const entries = JSON.parse(first.body);
      assert.equal(entries.length, 1);
      assert.deepEqual([entries[0].key, entries[0].content], [terminalKey, terminalCommand]);
      assert.ok(Number.isSafeInteger(entries[0].timeStamp) && entries[0].timeStamp >= releasedAt);
      assert.deepEqual(persisted(sqliteFile, target.id).logs.map(row => [row.log_content, row.timestamp]),
        [[JSON.stringify(terminalCommand), entries[0].timeStamp]]);
      await targetPage.waitForURL(url => url.pathname === '/app/native-start');
      const packet = {id: first.delivery, body: first.body};
      await targetPage.waitForFunction(hasExpectedTerminalPackets, {...packet, count: 1});
      const beforeReload = persisted(sqliteFile, target.id);
      const documentStart = await targetPage.evaluate(() => performance.timeOrigin);
      assert.equal(packets.length, 1);
      mark('real-terminal-log-commits-after-continuation-and-retains-the-unanswered-delivery');

      await targetPage.reload({waitUntil: 'domcontentloaded'});
      assert.notEqual(await targetPage.evaluate(() => performance.timeOrigin), documentStart);
      abandonReply.resolve();
      const replay = await awaitObserved(recoveredLog, 'the durable Starter replay');
      assert.deepEqual(replay, first);
      await targetPage.locator('[data-cy="booklet-' + booklet + '"] button:disabled').waitFor();
      assert.equal(await targetPage.locator('iframe.unitHost').count(), 0);
      await targetPage.waitForFunction(hasExpectedTerminalPackets, {...packet, count: 0});
      assert.equal(lockRequests, 1);
      assert.equal(packets.length, 2);
      const afterReload = persisted(sqliteFile, target.id);
      assert.deepEqual(afterReload, beforeReload);
      const siblingAfter = persisted(sqliteFile, sibling.id);
      assert.equal(siblingAfter.run.locked, 0);
      assert.deepEqual(siblingAfter.commands, []);
      assert.deepEqual(siblingAfter.logs, []);
      await player(siblingPage).waitFor();
      assert.equal((await read(siblingPath, sibling.token)).laststate.CONTROLLER, 'RUNNING');
      assert.deepEqual(errors, []);
      routeGate.assertHealthy();
      await targetPage.screenshot({path: join(output, 'locked-starter.png')});
      mark('hard-reload-replays-the-exact-delivery-and-clears-it-without-reexecution');
      await writeFile(join(output, 'report.json'), JSON.stringify({verified: true, browser: browser.version(), checks,
        selectedTest: target.id, siblingTest: sibling.id, commandNumber, lockRequests,
        completionRequests: packets.length, retainedTimestamp: entries[0].timeStamp, releasedAt,
        browserDocumentReplaced: true, exactSqliteLogCount: afterReload.logs.length}, null, 2) + '\n');
    } catch (error) {
      await targetPage?.screenshot({path: join(output, 'failure.png')}).catch(() => {});
      await writeFile(join(output, 'failure.json'), JSON.stringify({error: describeSmokeRouteFailure(routeGate.failure(error)),
        checks, packets, errors}, null, 2) + '\n');
      throw routeGate.failure(error);
    } finally {
      routeGate.beginCleanup();
      releaseLock.resolve();
      abandonReply.resolve();
      await context?.unrouteAll({behavior: 'wait'});
      await routeGate.settle();
    }
  }
});
