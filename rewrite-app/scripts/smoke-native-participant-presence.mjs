import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {launchOwnedNativeParticipant, nativeBrowserReply, withOwnedNativeParticipantBrowser}
  from './native-participant-browser-fixture.mjs';
import {own, booklet, units, answer, groupPath, seed, launchMonitor, controlWebSockets, until}
  from './native-live-monitor-fixture.mjs';
import {recoverPolling} from './native-polling-order-smoke.mjs';

async function verify(originalUiVersion, viewport) {
  const scenario = 'native-participant-presence-' + originalUiVersion + '-' + viewport.width;
  await withOwnedNativeParticipantBrowser({scenario, seed, nativeWebSocket:true, originalUiVersion,
    async run({browser, base, password, output, sqliteFile, read, server}) {
      const errors = [], transitions = [], upgrades = [];
      const receiving = new Set();
      const watch = page => {
        page.setDefaultTimeout(20_000);
        page.on('pageerror', error => errors.push(error.name));
        page.on('websocket', socket => {
          if (new URL(socket.url()).pathname !== '/ws') return;
          socket.on('framereceived', ({payload}) => {
            if (typeof payload === 'string' && payload.includes('"event":"commands"')) receiving.add(page);
          });
        });
      };
      server.on('message', data => {
        if (data.nativeWsUpgrade?.path === '/ws') upgrades.push(data.nativeWsUpgrade.phase);
      });
      const monitor = await browser.newPage({viewport:{width:1280, height:850},locale:'de-DE'});
      const context = await browser.newContext({viewport, locale:'de-DE'});
      const first = await context.newPage();
      watch(monitor);
      watch(first);
      const db = new DatabaseSync(sqliteFile, {readOnly:true});
      db.exec('PRAGMA busy_timeout=5000');
      try {
        const monitorToken = await launchMonitor(monitor, base, password);
        await first.bringToFront();
        const actor = await launchOwnedNativeParticipant(first, base, own.participant, password, booklet);
        const test = '/test/' + actor.id;
        const unit = test + '/unit/' + units[0];
        const player = page => page.frameLocator('iframe.unitHost').getByRole('textbox', {name:'Eigene Antwort'});
        const run = async () => (await read(groupPath(own) + '/test-sessions', monitorToken))
          .find(item => String(item.testId) === actor.id);
        const check = async mode => {
          await until(run, item => item?.testState.CONNECTION === mode, 'server connection ' + mode);
          const row = monitor.locator('tc-test-session.connection_' + mode.toLowerCase() + '[data-test-id="' + actor.id + '"]');
          await row.waitFor();
          assert.equal((await read(test, actor.token)).laststate.CONNECTION, mode);
          transitions.push(mode);
          if (mode === 'LOST') await row.screenshot({path:join(output, 'lost.png')});
        };
        const connectionLog = mode => db.prepare(
          'SELECT timestamp FROM participant_test_logs JOIN original_test_numbers USING(test_run_id) ' +
          'WHERE test_number = ? AND log_key = ? AND log_content = ?'
        ).all(actor.id, '"CONNECTION"', mode).map(row => row.timestamp);
        const losses = () => connectionLog('LOST');
        const checkDisconnect = async count => {
          await until(losses, rows => rows.length >= count, 'a persisted disconnect log');
          // 19.0 writes a zero-clock patch, which cannot replace a newer
          // client state. 19.2 writes server time and retains zero in the log.
          await check(originalUiVersion === '19.2' ? 'LOST' : 'WEBSOCKET');
          assert.deepEqual(losses(), Array(count).fill(0));
        };
        await player(first).waitFor();
        await check('WEBSOCKET');
        const saved = nativeBrowserReply(first, 'PUT', unit + '/response', 201);
        await player(first).fill(answer);
        assert.equal((await saved).request().postDataJSON().dataParts.answer, answer);
        const persisted = (await read(unit, actor.token)).dataParts;
        assert.equal(persisted.answer, answer);
        assert.deepEqual(losses(), []);

        // A tab opened from the running test inherits the session but cannot
        // submit a second answer until the original editing tab is closed.
        const open = async page => {
          const popup = page.waitForEvent('popup');
          await page.evaluate(() => {window.open('about:blank', '_blank');});
          const copy = await popup;
          watch(copy);
          return copy;
        };
        const url = first.url();
        const copy = await open(first);
        const writes = [];
        const observeWrite = request => {
          if (new URL(request.url()).pathname === unit + '/response' && request.method() !== 'GET') writes.push(request.method());
        };
        copy.on('request', observeWrite);
        const copiedRead = nativeBrowserReply(copy, 'GET', test, 200);
        await copy.goto(url, {waitUntil:'domcontentloaded'});
        await copiedRead;
        await until(() => receiving.has(first), Boolean, 'first command channel');
        await assert.rejects(player(copy).waitFor({timeout:1500}), {name:'TimeoutError'});
        assert.ok(!receiving.has(copy));
        await first.bringToFront();
        assert.equal(await player(first).inputValue(), answer);
        // Keep only an idle blank tab for the subsequent navigation. It
        // has no test controller, heartbeat, or WebSocket of its own.
        const next = await open(copy);
        await copy.close();
        await first.bringToFront();
        await check('WEBSOCKET');
        assert.deepEqual(losses(), []);
        await first.close();
        await checkDisconnect(1);

        await controlWebSockets(server, 'offline', true);
        await next.bringToFront();
        next.on('request', observeWrite);
        await next.goto(url);
        await player(next).waitFor();
        assert.equal(await player(next).inputValue(), answer);
        await check('POLLING');
        // The monitor snapshot and the server's upgrade receipts arrive on
        // independent channels. Require both before restoring the connection.
        await until(() => upgrades.includes('offline'), Boolean, 'blocked WebSocket upgrade');
        await controlWebSockets(server, 'reconnected', false);
        await check('WEBSOCKET');
        await until(() => receiving.has(next), Boolean, 'recovered command channel');
        await until(() => upgrades.includes('reconnected'), Boolean, 'restored WebSocket upgrade');
        assert.equal(await player(next).inputValue(), answer);
        assert.deepEqual(writes, []);
        const reopened = originalUiVersion === '19.2' ? await open(next) : undefined;
        await next.close();
        await checkDisconnect(2);
        let recovery;
        if (reopened) {
          reopened.on('request', observeWrite);
          recovery = await recoverPolling({page:reopened, url, test, session:run,
            first:viewport.width === 1280 ? 'state' : 'commands', pollingLog:() => connectionLog('POLLING')});
          await check('WEBSOCKET');
          await until(() => receiving.has(reopened), Boolean, 'live channel after reopening');
          assert.equal(await player(reopened).inputValue(), answer);
          assert.deepEqual(writes, []);
          await reopened.close();
          await checkDisconnect(3);
        }
        assert.deepEqual((await read(unit, actor.token)).dataParts, persisted);
        assert.deepEqual(errors, []);
        await writeFile(join(output, 'result.json'), JSON.stringify(
          {originalUiVersion, viewport, transitions, disconnectClocks:losses(), upgrades, recovery, errors}) + '\n');
        if (recovery) console.log('presence_browser=19.2-' + recovery.first + '-first-live-monitor-and-intact-answer:passed');
        console.log('presence_browser=' + originalUiVersion + '-' + viewport.width +
          '-disconnect-log-monitor-polling-reconnect-and-intact-answer:passed');
      } catch (error) {
        console.error('Presence transitions before failure', transitions);
        await monitor.screenshot({path:join(output, 'monitor-failure.png')}).catch(() => {});
        throw error;
      } finally {
        db.close();
        await context.close();
        await monitor.close();
      }
    }});
}

for (const release of ['19.0', '19.2']) {
  for (const viewport of [{width:1280, height:720}, {width:390, height:844}]) await verify(release, viewport);
}
