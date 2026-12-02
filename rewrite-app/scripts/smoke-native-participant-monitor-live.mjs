import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {on} from 'node:events';
import {dirname, join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {DatabaseSync} from 'node:sqlite';
import {launchOwnedNativeParticipant, nativeBrowserReply, nativeFixtureXml as xml,
  withOwnedNativeParticipantBrowser} from './native-participant-browser-fixture.mjs';
import {readNativeSmokeResponse} from './native-monitor-smoke-io.mjs';

const tenantKey = 'owned-monitor-live';
const own = {group: 'LIVE.OWNED', workspaceKey: 'live-owned', participant: 'live-selected', monitor: 'live-monitor'};
const outside = {group: 'LIVE.OUTSIDE', workspaceKey: 'live-outside', participant: 'live-foreign'};
const pendingParticipant = 'live-unopened';
const booklet = 'LIVE.BOOKLET';
const units = ['LIVE.ALPHA', 'LIVE.BETA'];
const pausedText = 'Bitte auf die Fortsetzung durch die Testleitung warten.';
const answer = 'Gespeicherte Teilantwort Ω';
const groupPath = scope => '/monitor/group/' + scope.group;

const metadata = JSON.stringify({
  $schema: 'https://raw.githubusercontent.com/verona-interfaces/metadata/master/verona-module-metadata.json',
  id: 'owned-live-player', version: '6.0.5', specVersion: '6.0', metadataVersion: '2.0',
  type: 'player', name: [{lang: 'de', value: 'Eigener Live-Player'}]
});
const playerContent = `<!doctype html><script type="application/ld+json">${metadata}</script>
  <label>Eigene Antwort <input disabled></label><button disabled>Seite Review anzeigen</button>
  <script>
    const input = document.querySelector('input'), next = document.querySelector('button');
    let sessionId, currentPage;
    const validPages = [{id:'page-1', label:'Aufgabe'}, {id:'page-2', label:'Review'}];
    addEventListener('message', event => {
      if (event.source !== parent || event.data?.type !== 'vopStartCommand') return;
      sessionId = event.data.sessionId;
      const startIndex = event.data.playerConfig?.startPage ?? '';
      currentPage = validPages[Number(startIndex)]?.id ?? 'page-1';
      input.value = event.data.unitState?.dataParts?.answer ?? '';
      input.disabled = next.disabled = false;
      document.body.dataset.startPage = String(startIndex);
      document.body.dataset.started = 'true';
    });
    const save = () => parent.postMessage({type:'vopStateChangedNotification', sessionId,
      playerState:{validPages, currentPage}, unitState:{dataParts:{answer:input.value},
      presentationProgress:'complete',responseProgress:'some',unitStateDataType:'owned-live'}}, '*');
    next.addEventListener('click', () => {currentPage = 'page-2'; save();});
    input.addEventListener('input', save);
    parent.postMessage({type:'vopReadyNotification',metadata:{specVersion:'6.0'}}, '*');
  </script>`;

async function seed({services, password}) {
  await services.platform.createTenant({tenantKey, displayName: 'Eigene Live-Monitor-Prüfung'});
  for (const scope of [own, outside]) {
    const location = {tenantKey, workspaceKey: scope.workspaceKey};
    await services.platform.createWorkspace({...location, displayName: scope.workspaceKey});
    const upload = (fileName, sourceDocument, mediaType = 'application/xml') =>
      services.contentIntake.uploadWorkspaceFile({...location, fileName, sourceDocument, mediaType});
    await upload('owned-live-player-6.0.html', playerContent, 'text/html');
    for (const id of units) {
      await upload(id + '.xml', xml('Unit', 'unit-xml/17.6',
        `<Metadata><Id>${id}</Id><Label>${id}</Label></Metadata><Definition player="owned-live-player@6.0.5">${id}</Definition>`));
    }
    const source = await upload('live-booklet.xml', xml('Booklet', 'testcenter-booklet-xml/18.0',
      `<Metadata><Id>${booklet}</Id><Label>Live-Monitor-Aufgaben</Label></Metadata><BookletConfig>
      <Config key="navbar_forward_button">UNITS</Config><Config key="restore_current_page_on_return">ON</Config>
      <Config key="unit_responses_buffer_time">250</Config><Config key="unit_state_buffer_time">250</Config>
      <Config key="test_state_buffer_time">250</Config></BookletConfig>
      <Units><Unit id="${units[0]}" label="Aufgabe A" labelshort="A"/><Unit id="${units[1]}" label="Aufgabe B" labelshort="B"/></Units>`));
    assert.equal(source.workspaceAvailability.status, 'available');
    const logins = (scope === own ? [scope.participant, pendingParticipant] : [scope.participant]).map(name =>
      `<Login name="${name}" pw="${password}" mode="run-hot-return"><Booklet>${booklet}</Booklet></Login>`);
    if (scope.monitor) logins.push(`<Login name="${scope.monitor}" pw="${password}" mode="monitor-group"><Profile id="full"/></Login>`);
    await upload('live-roster.xml', xml('Testtakers','testcenter-testtaker-xml/18.0',
      `<Metadata/><CustomTexts><CustomText key="booklet_pausedmessage">${pausedText}</CustomText></CustomTexts>
      <Profiles><GroupMonitor><Profile id="full" label="Vollständig" view="full" groupColumn="show" bookletColumn="show"
      unitColumn="show"/></GroupMonitor></Profiles><Group id="${scope.group}" label="${scope.group}">${logins.join('')}</Group>`));
  }
  const pending = await services.originalAuthentication.login({name: pendingParticipant, password});
  await services.originalTest.create({token: pending.token, bookletName: booklet});
}

async function launchMonitor(page, base, password) {
  await page.goto(base + '/app/group-monitor/' + own.group);
  const submit = page.locator('[data-cy=login-user]');
  await page.getByRole('textbox', {name: 'Anmeldename', exact: true}).fill(own.monitor);
  await submit.click();
  await page.getByLabel('Kennwort', {exact: true}).fill(password);
  const challenge = nativeBrowserReply(page, 'POST', '/session/challenge', 200);
  const accepted = nativeBrowserReply(page, 'PUT', '/session', 200);
  await submit.click();
  await challenge;
  const reply = await accepted;
  assert.equal(reply.status(), 200);
  const session = await reply.json();
  assert.equal(session.loginName, own.monitor);
  const snapshot = nativeBrowserReply(page, 'GET', groupPath(own) + '/test-sessions', 200);
  await page.locator('[data-cy=gm-card-0]').getByRole('button', {name: 'Gruppen-Monitor Starten', exact: true}).click();
  await page.waitForURL(url => url.pathname === '/app/group-monitor/' + own.group + '/full');
  assert.ok(await (await snapshot).request().headerValue('authtoken') === session.token);
  return session.token;
}

function commandRows(sqliteFile) {
  const database = new DatabaseSync(sqliteFile, {readOnly: true});
  try {
    const rows = database.prepare('SELECT test_number, keyword, executed FROM original_native_commands ORDER BY command_number, test_number');
    rows.setReadBigInts(true);
    return rows.all().map(row => [String(row.test_number), row.keyword, Number(row.executed)]);
  } finally {database.close();}
}

async function until(read, matches, label) {
  const deadline = Date.now() + 20_000;
  while (Date.now() < deadline) {
    const value = await read();
    if (matches(value)) return value;
    await delay(100);
  }
  throw Error('Timed out waiting for ' + label);
}

await withOwnedNativeParticipantBrowser({scenario:'native-participant-monitor-live', seed, nativeWebSocket:true,
  async run({browser, base, password, output, sqliteFile, read, server}) {
    const markers = [], errors = [], requests = [];
    const socketEvidence = [];
    server.on('message', message => {
      if (message.nativeWsUpgrade) socketEvidence.push(message.nativeWsUpgrade);
    });
    const controlWebSockets = async (phase, blocked) => {
      const messages = on(server,'message',{signal:AbortSignal.timeout(10_000)});
      server.send({nativeWsControl:{phase,blocked}});
      for await (const [message] of messages) {
        if (message.nativeWsControlReady === phase) return;
      }
    };
    let lastPage;
    const mark = name => {markers.push(name); console.log('native_participant_monitor_live=' + name + ':passed');};
    const newPage = async role => {
      const page = await browser.newPage({viewport:{width:1280,height:850},locale:'de-DE'});
      page.setDefaultTimeout(20_000);
      page.on('pageerror', error => errors.push({role, error:error.name}));
      page.on('request', request => {
        const path = new URL(request.url()).pathname;
        if (path === '/monitor/command' || path.endsWith('/tests/lock')) requests.push({role,path,method:request.method()});
      });
      lastPage = page;
      return page;
    };
    const begin = async (page, scope) => {
      const actor = await launchOwnedNativeParticipant(page,base,scope.participant,password,booklet);
      await page.waitForURL(url => url.pathname === '/app/native-test/' + actor.id + '/u/1');
      const player = page.frameLocator('iframe.unitHost');
      await player.locator('body[data-started=true]').waitFor();
      return {...actor, player};
    };
    try {
      await controlWebSockets('fallback',true);
      const peerPage = await newPage('other-workspace');
      const peer = await begin(peerPage, outside);
      const participant = await newPage('participant');
      // Keep native participant focus stable while a second browser window
      // drives the Monitor. The test is about connection and controller states.
      const activeWindow = await participant.context().newCDPSession(participant);
      await activeWindow.send('Emulation.setFocusEmulationEnabled',{enabled:true});
      let commandFrames = 0;
      participant.on('websocket', socket => {
        if (new URL(socket.url()).pathname !== '/ws') return;
        socket.on('framereceived', ({payload}) => {
          if (typeof payload === 'string' && payload.includes('"event":"commands"')) commandFrames++;
        });
      });
      const actor = await begin(participant, own);
      const monitor = await newPage('monitor');
      const monitorToken = await launchMonitor(monitor, base, password);
      const rows = () => read(groupPath(own) + '/test-sessions', monitorToken);
      const selected = async () => (await rows()).find(row => String(row.testId) === actor.id);
      const ownTest = () => read('/test/' + actor.id, actor.token);
      const selectedRow = monitor.locator('tc-test-session[data-test-id="' + actor.id + '"]');
      const input = actor.player.getByRole('textbox', {name:'Eigene Antwort', exact:true});
      const stateWrite = async (key, content) => {
        const response = await readNativeSmokeResponse(base + '/test/' + actor.id + '/state', {
          method:'PATCH', headers:{AuthToken:actor.token,'Content-Type':'application/json'},
          body:JSON.stringify([{key,content,timeStamp:Date.now()}])
        });
        assert.equal(response.status,200);
      };
      const focusParticipant = async () => {
        await participant.bringToFront();
        await until(ownTest,value => value.laststate.FOCUS !== 'HAS_NOT','participant focus');
      };
      const state = (className) => monitor.locator('tc-test-session.' + className + '[data-test-id="' + actor.id + '"]');
      const initialRows = await rows();
      assert.equal(initialRows.length, 2);
      assert.ok(initialRows.some(row => String(row.testId) === actor.id && row.personLabel === own.participant));
      const waiting = initialRows.find(row => row.personLabel === pendingParticipant);
      assert.ok(waiting && waiting.testState.status === 'pending');
      await read(groupPath(outside) + '/test-sessions', monitorToken, 403);
      await read(groupPath(own) + '/test-sessions', actor.token, 403);
      await read('/test/' + actor.id, peer.token, 403);
      await selectedRow.waitFor();
      mark('authenticated-monitor-sees-only-its-current-test-and-unopened-peer');

      lastPage = participant;
      await focusParticipant();
      await state('connection_polling').waitFor();
      assert.ok(socketEvidence.some(row => row.phase === 'fallback' && row.path === '/ws'));
      assert.equal(commandFrames,0);
      assert.equal((await ownTest()).laststate.CONNECTION, 'POLLING');
      assert.equal((await selected()).testState.CONNECTION, 'POLLING');
      await participant.locator('[data-cy=unit-navigation-forward]').click();
      await participant.waitForURL(url => url.pathname === '/app/native-test/' + actor.id + '/u/2');
      await actor.player.locator('body[data-started=true]').waitFor();
      const responseSaved = nativeBrowserReply(participant,'PUT','/test/' + actor.id + '/unit/' + units[1] + '/response',201);
      await actor.player.getByRole('button', {name:'Seite Review anzeigen',exact:true}).click();
      await input.fill(answer);
      assert.ok(await (await responseSaved).request().headerValue('authtoken') === actor.token);
      const progress = await until(selected, value => value?.unitName === units[1] &&
        value.unitState?.CURRENT_PAGE_NR === 'page-2' && value.unitState?.RESPONSE_PROGRESS === 'some', 'second Unit and exact Player progress');
      assert.equal(progress.unitState.PAGE_COUNT, '2');
      assert.equal(progress.unitState.CURRENT_PAGE_ID, '1');
      assert.equal(progress.unitState.PRESENTATION_PROGRESS, 'complete');
      await selectedRow.locator('.current-unit h2', {hasText:units[1]}).waitFor();
      await selectedRow.locator('.units .unit.current', {hasText:'B'}).waitFor();
      await selectedRow.locator('.current-unit .mat-badge-content', {hasText:'page-2'}).waitFor();
      mark('polling-fallback-projects-the-authoritative-unit-and-real-player-progress');

      await participant.evaluate(() => {window.ownedLiveFrame = document.querySelector('iframe.unitHost');});
      await controlWebSockets('recovered',false);
      await until(() => commandFrames, count => count > 0, 'real native command channel after reconnect');
      await until(ownTest, value => value.laststate.CONNECTION === 'WEBSOCKET','participant WebSocket recovery');
      await state('connection_websocket').waitFor();
      assert.ok(socketEvidence.some(row => row.phase === 'recovered' && row.path === '/ws'));
      assert.equal((await selected()).testState.CONNECTION, 'WEBSOCKET');
      assert.equal(await participant.evaluate(() => window.ownedLiveFrame.isConnected &&
        window.ownedLiveFrame === document.querySelector('iframe.unitHost')), true);
      assert.equal(await input.inputValue(), answer);
      mark('fresh-websocket-negotiation-recovers-without-reload-or-player-replacement');

      lastPage = monitor;
      const autoSelect = monitor.locator('[data-cy=GM_control_all_tests]').getByRole('switch');
      if (await autoSelect.getAttribute('aria-checked') === 'true') await autoSelect.click();
      await selectedRow.getByRole('checkbox').check();
      const commandPath = path => path.startsWith('/test/' + actor.id + '/command/') && path.endsWith('/executed');
      const verifyDispatch = async (reply, keyword) => {
        assert.equal(reply.status(),201);
        assert.ok(await reply.request().headerValue('authtoken') === monitorToken);
        assert.equal(await reply.request().headerValue('authorization'),null);
        const packet = reply.request().postDataJSON();
        assert.equal(packet.keyword,keyword);
        assert.deepEqual(packet.testIds.map(String),[actor.id]);
      };
      const applyCommand = async (control, keyword, expectedState) => {
        const issued = nativeBrowserReply(monitor,'PUT','/monitor/command');
        const ack = nativeBrowserReply(participant,'PATCH',commandPath,200);
        await monitor.locator('[data-cy=' + control + ']').click();
        await verifyDispatch(await issued,keyword);
        assert.ok(await (await ack).request().headerValue('authtoken') === actor.token);
        await until(ownTest,value => value.laststate.CONTROLLER === expectedState,expectedState);
      };
      await applyCommand('GM_pause_button','pause','PAUSED');
      await state('paused').waitFor();
      lastPage = participant;
      await participant.getByText(pausedText,{exact:true}).waitFor();
      await participant.locator('iframe.unitHost').waitFor({state:'detached'});
      assert.equal(await participant.getByRole('button',{name:/Fortsetzen/i}).count(),0);
      assert.equal(await participant.evaluate(() => window.ownedLiveFrame.isConnected),false);
      mark('owned-acknowledged-monitor-pause-removes-player-and-participant-resume-actions');

      await applyCommand('GM_forward_button','resume','RUNNING');
      await actor.player.locator('body[data-started=true]').waitFor();
      assert.equal(await input.inputValue(),answer);
      assert.equal(await actor.player.locator('body').getAttribute('data-start-page'),'1');
      assert.equal(await participant.evaluate(() => window.ownedLiveFrame !== document.querySelector('iframe.unitHost')),true);
      await focusParticipant();
      await state('connection_websocket').waitFor();
      assert.equal((await selected()).unitName, units[1]);
      mark('owned-monitor-resume-restores-the-right-unit-page-and-durable-partial-answer');

      await applyCommand('GM_pause_button','pause','PAUSED');
      await participant.getByText(pausedText,{exact:true}).waitFor();
      assert.equal((await participant.reload({waitUntil:'domcontentloaded'})).status(),200);
      await participant.getByText(pausedText,{exact:true}).waitFor();
      assert.equal(await participant.locator('iframe.unitHost').count(),0);
      const unitForward = participant.locator('[data-cy=unit-navigation-forward]');
      await unitForward.waitFor();
      const navigationButtons = participant.locator('tc-navigation-control button, [data-cy=separate-unit-forward-button], [data-cy=separate-unit-backward-button]');
      assert.ok(await navigationButtons.evaluateAll(buttons => buttons.every(button => button.disabled)));
      mark('hard-reload-of-paused-participant-disables-navigation');

      await applyCommand('GM_forward_button','resume','RUNNING');
      await actor.player.locator('body[data-started=true]').waitFor();
      assert.equal(await participant.locator('[data-cy=unit-navigation-backward]').isEnabled(),true);
      assert.equal(await input.inputValue(),answer);
      await focusParticipant();
      await state('connection_websocket').waitFor();
      mark('monitor-resume-after-reload-enables-participant-navigation');

      lastPage = monitor;
      const offsetClock = minutes => monitor.evaluate(offset => {
        window.ownedMonitorDateNow ??= Date.now;
        Date.now = () => window.ownedMonitorDateNow() + offset * 60_000;
      },minutes);
      await offsetClock(6);
      await stateWrite('OWNED_MONITOR_PROBE','idle-projection');
      await state('idle').waitFor();
      await stateWrite('CONTROLLER','ERROR');
      await state('error').waitFor();
      assert.equal((await selected()).testState.CONTROLLER,'ERROR');
      await stateWrite('CONTROLLER','RUNNING');
      await state('idle').waitFor();
      assert.equal((await selected()).testState.CONTROLLER,'RUNNING');
      await offsetClock(0);
      await stateWrite('OWNED_MONITOR_PROBE','live-projection');
      await state('connection_websocket').waitFor();
      mark('live-native-monitor-projects-idle-error-precedence-and-recovery');

      const lockPath = groupPath(own) + '/tests/lock';
      const finish = monitor.locator('[data-cy=GM_end_button]');
      await finish.click();
      const dialog = monitor.getByRole('dialog');
      await dialog.getByText('Testdurchführung beenden',{exact:true}).waitFor();
      await dialog.getByText('Achtung! Diese Aktion sperrt und beendet sämtliche Tests dieser Sitzung.',{exact:true}).waitFor();
      await dialog.locator('[data-cy=dialog-cancel]').click();
      await dialog.waitFor({state:'detached'});
      assert.equal(requests.filter(row => row.path === lockPath).length,0);
      const pauseResumeCommands = ['pause','resume','pause','resume'].map(keyword => [actor.id,keyword,1]);
      assert.deepEqual(commandRows(sqliteFile),pauseResumeCommands);
      const locked = nativeBrowserReply(monitor,'POST',lockPath);
      const issued = nativeBrowserReply(monitor,'PUT','/monitor/command');
      const ack = nativeBrowserReply(participant,'PATCH',commandPath,200);
      await finish.click();
      await dialog.getByText('Testdurchführung beenden',{exact:true}).waitFor();
      await dialog.locator('[data-cy=dialog-confirm]').click();
      const lock = await locked;
      assert.equal(lock.status(),200);
      assert.ok(await lock.request().headerValue('authtoken') === monitorToken);
      await verifyDispatch(await issued,'terminate');
      assert.ok(await (await ack).request().headerValue('authtoken') === actor.token);
      lastPage = participant;
      await participant.waitForURL(url => url.pathname === '/app/native-start');
      const card = participant.locator('[data-cy="booklet-' + booklet + '"]');
      await card.waitFor();
      await until(() => card.getByRole('button').isDisabled(), Boolean, 'locked Starter entry');
      assert.equal(await participant.locator('iframe.unitHost').count(),0);
      assert.equal(await participant.locator('[data-cy=unit-navigation-forward]').count(),0);
      assert.equal(await participant.locator('tc-test-controller').count(),0);
      await read('/test/' + actor.id,actor.token,423);
      const final = await rows();
      const finished = final.find(row => String(row.testId) === actor.id);
      assert.equal(finished.testState.status,'locked');
      assert.equal(finished.testState.CONTROLLER,'TERMINATED');
      assert.deepEqual(final.find(row => row.personLabel === pendingParticipant).testState,waiting.testState);
      assert.equal((await read('/test/' + peer.id,peer.token)).laststate.CONTROLLER,'RUNNING');
      await peer.player.getByRole('textbox',{name:'Eigene Antwort',exact:true}).waitFor();
      assert.deepEqual(commandRows(sqliteFile),[...pauseResumeCommands,[actor.id,'terminate',1]]);
      mark('native-finish-cancel-is-inert-and-confirmation-locks-only-the-eligible-owned-test');
      assert.deepEqual(errors,[]);
      await writeFile(join(output,'result.json'), JSON.stringify({success:true,browser:browser.version(),
        markers, upgrades:socketEvidence, commandFrames, commands:commandRows(sqliteFile), errors},null,2) + '\n');
    } catch (error) {
      const evidence = process.env.UI_SMOKE_ARTIFACT_DIR ? dirname(output) : output;
      await writeFile(join(evidence,'failure.json'),JSON.stringify({
        phase:markers.at(-1),error:String(error).split('\nCall log:')[0],markers,errors,requests,upgrades:socketEvidence
      },null,2) + '\n');
      await lastPage?.screenshot({path:join(evidence,'failure.png')}).catch(() => {});
      throw error;
    }
  }
});
