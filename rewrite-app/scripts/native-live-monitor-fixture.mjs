import assert from 'node:assert/strict';
import {on} from 'node:events';
import {setTimeout as delay} from 'node:timers/promises';
import {nativeBrowserReply, nativeFixtureXml as xml} from './native-participant-browser-fixture.mjs';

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

async function until(read, matches, label) {
  const deadline = Date.now() + 20_000;
  while (Date.now() < deadline) {
    const value = await read();
    if (matches(value)) return value;
    await delay(100);
  }
  throw Error('Timed out waiting for ' + label);
}

async function controlWebSockets(server, phase, blocked) {
  const messages = on(server,'message',{signal:AbortSignal.timeout(10_000)});
  server.send({nativeWsControl:{phase,blocked}});
  for await (const [message] of messages) {
    if (message.nativeWsControlReady === phase) return;
  }
}

export {own, outside, pendingParticipant, booklet, units, pausedText, answer, groupPath,
  seed, launchMonitor, controlWebSockets, until};
