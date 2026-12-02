import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {
  launchOwnedNativeParticipant, nativeBrowserReply, nativeFixtureXml, withOwnedNativeParticipantBrowser,
} from './native-participant-browser-fixture.mjs';
import {createOwnedSmokeRoutes} from './owned-smoke-routes.mjs';
import {isSupervisedSmokeChild, reportSmokePhase, runSupervisedSmoke} from './supervised-smoke.mjs';

const scenario = process.argv[2] ?? process.env.NATIVE_CONSOLE_CI_SCENARIO;
const outputName = {loading: 'participant-console-loading', debug: 'participant-debug', tabs: 'participant-native-tabs'}[scenario];
assert.ok(outputName, 'Select one native controller smoke scenario.');
const actor = 'owned-console-participant';
const monitorActor = 'owned-console-monitor';
const booklet = 'OWNED.CONSOLE.BOOK';
const unit = 'OWNED.CONSOLE.UNIT';
const playerName = 'owned-console-player';
const cy = (page, id) => page.locator('[data-cy="' + id + '"]');
const answer = page => page.frameLocator('iframe.unitHost').getByRole('textbox', {name: 'Owned answer', exact: true});
const trace = (label, checks) => {
  checks.push(label);
  reportSmokePhase(label);
  console.log('native_console_' + scenario + '=' + label + ':passed');
};

async function seed({services, password}) {
  const {tenantKey} = await services.platform.createTenant({tenantKey: 'owned-console', displayName: 'Owned console'});
  const workspaceKey = 'owned';
  await services.platform.createWorkspace({tenantKey, workspaceKey, displayName: 'Owned console'});
  const upload = (fileName, sourceDocument, mediaType = 'application/xml') =>
    services.contentIntake.uploadWorkspaceFile({tenantKey, workspaceKey, fileName, sourceDocument, mediaType});
  const playerMetadata = JSON.stringify({
    $schema: 'https://raw.githubusercontent.com/verona-interfaces/metadata/master/verona-module-metadata.json',
    id: playerName, version: '6.0.4', specVersion: '6.0', metadataVersion: '2.0',
    type: 'player', name: [{lang: 'en', value: 'Owned console player'}],
  });
  await upload(playerName + '-6.0.html', `<!doctype html>
    <script type="application/ld+json">${playerMetadata}</script><body>
    <label>Owned answer <input disabled></label><script>
    const input = document.querySelector('input');
    let sessionId;
    addEventListener('message', event => {
      if (event.source !== parent || event.data?.type !== 'vopStartCommand') return;
      sessionId = event.data.sessionId;
      input.value = event.data.unitState?.dataParts?.answer || '';
      input.disabled = false;
    });
    input.addEventListener('input', () => parent.postMessage({type:'vopStateChangedNotification', sessionId,
      unitState:{dataParts:{answer:input.value}, presentationProgress:'complete', responseProgress:'complete'}}, '*'));
    parent.postMessage({type:'vopReadyNotification', metadata:{specVersion:'6.0'}}, '*');
    </script></body>`, 'text/html');
  await upload('unit.xml', nativeFixtureXml('Unit', 'unit-xml/17.6',
    '<Metadata><Id>' + unit + '</Id><Label>Owned console unit</Label></Metadata>' +
    '<Definition player="' + playerName + '@6.0.4">Owned definition</Definition>'));
  await upload('booklet.xml', nativeFixtureXml('Booklet', 'testcenter-booklet-xml/18.0',
    '<Metadata><Id>' + booklet + '</Id><Label>Owned native console</Label></Metadata>' +
    '<BookletConfig><Config key="unit_responses_buffer_time">250</Config></BookletConfig>' +
    '<Units><Unit id="' + unit + '" label="Owned console unit"/></Units>'));
  await services.workspaceAdminRead.importParticipantRoster({tenantKey, workspaceKey, rosterText:
    nativeFixtureXml('Testtakers', 'testcenter-testtaker-xml/18.0', '<Metadata/>' +
      '<Profiles><GroupMonitor><Profile id="full" label="Vollständig" view="full" groupColumn="show"/></GroupMonitor></Profiles>' +
      '<Group id="OWNED.CONSOLE" label="Owned native console">' +
      '<Login name="' + actor + '" pw="' + password + '" mode="run-hot-return"><Booklet>' + booklet + '</Booklet></Login>' +
      '<Login name="' + monitorActor + '" pw="' + password + '" mode="monitor-group"><Profile id="full"/></Login></Group>')});
}

async function loading(page, {base, password}, checks) {
  const routePattern = /\/test\/[1-9][0-9]*$/u;
  const requestStarted = Promise.withResolvers();
  const release = Promise.withResolvers();
  const loadingRoutes = createOwnedSmokeRoutes(page);
  await loadingRoutes.route(routePattern, async route => {
    requestStarted.resolve(new URL(route.request().url()).pathname);
    await release.promise;
    await route.continue();
  }, 'owned-test-read');
  try {
    reportSmokePhase('holding the owned Test read');
    const owned = await launchOwnedNativeParticipant(page, base, actor, password, booklet);
    assert.equal(await requestStarted.promise, '/test/' + owned.id);
    assert.equal(await page.locator('iframe.unitHost').count(), 0);
    assert.equal(await page.locator('tc-debug-pane').count(), 0);
    assert.equal(await page.evaluate(() => typeof window.tc), 'undefined');
    trace('authorization-and-loading-do-not-mount-a-player', checks);
    release.resolve();
    await loadingRoutes.drain();
    await answer(page).waitFor();
    assert.equal(await answer(page).inputValue(), '');
    trace('released-owned-load-mounts-the-authenticated-player', checks);
    await page.reload();
    await page.waitForURL(url => url.pathname === '/app/native-test/' + owned.id + '/u/1');
    await answer(page).waitFor();
    trace('exact-test-route-restores-after-a-document-reload', checks);
  } finally {
    release.resolve();
    await loadingRoutes.drain();
  }
}

async function signInMonitor(page, base, password) {
  await page.goto(base + '/app/');
  await page.getByRole('textbox', {name: 'Anmeldename', exact: true}).fill(monitorActor);
  await cy(page, 'login-user').click();
  await page.getByLabel('Kennwort', {exact: true}).fill(password);
  const pending = nativeBrowserReply(page, 'PUT', '/session', 200);
  await cy(page, 'login-user').click();
  const session = await (await pending).json();
  assert.equal(session.loginName, monitorActor);
  assert.ok(session.token);
  return session.token;
}

async function debug(page, {browser, base, password, read}, checks) {
  const owned = await launchOwnedNativeParticipant(page, base, actor, password, booklet);
  await answer(page).waitFor();
  assert.equal(await page.evaluate(() => typeof window.tc), 'undefined');
  const pane = page.locator('tc-debug-pane');
  assert.equal(await pane.count(), 0);
  trace('production-does-not-expose-developer-commands-or-debug-windows', checks);
  const monitor = await browser.newPage();
  const monitorToken = await signInMonitor(monitor, base, password);
  const emit = async (token, argument) => {
    const response = await fetch(base + '/monitor/command', {method: 'PUT',
      headers: {AuthToken: token, 'Content-Type': 'application/json'},
      body: JSON.stringify({keyword: 'debug', arguments: [argument], timestamp: Date.now() / 1000, testIds: [Number(owned.id)]})});
    return response.status;
  };
  assert.equal(await emit(owned.token, 'on'), 403);
  assert.deepEqual(await read('/test/' + owned.id + '/commands', owned.token), []);
  const acknowledgement = nativeBrowserReply(page, 'PATCH', path =>
    path.startsWith('/test/' + owned.id + '/command/') && path.endsWith('/executed'), 200);
  assert.equal(await emit(monitorToken, 'on'), 201);
  await acknowledgement;
  await pane.locator('.tabs').waitFor();
  const tabs = pane.locator('.tabs > div');
  assert.deepEqual((await tabs.allTextContents()).map(text => text.trim()),
    ['main', 'config', 'testmode', 'booklet', 'unit', 'customtexts', 'variables', 'states', 'system', 'tools']);
  const before = await pane.locator('.tab-main').boundingBox();
  assert.ok(before);
  await page.mouse.move(before.x + 8, before.y + 8);
  await page.mouse.down();
  await page.mouse.move(before.x + 84, before.y + 57, {steps: 8});
  await page.mouse.up();
  const after = await pane.locator('.tab-main').boundingBox();
  assert.ok(after.x > before.x + 40 && after.y > before.y + 21);
  for (const [tab, heading] of [['config', 'Booklet-Config'], ['unit', 'Current Unit'], ['tools', 'Tools']]) {
    const toggle = tabs.getByText(tab, {exact: true});
    await toggle.click();
    await pane.getByRole('heading', {name: heading, exact: true}).waitFor();
    await toggle.click();
  }
  trace('only-the-real-monitor-opens-and-controls-the-native-pane', checks);
  const off = nativeBrowserReply(page, 'PATCH', path =>
    path.startsWith('/test/' + owned.id + '/command/') && path.endsWith('/executed'), 200);
  assert.equal(await emit(monitorToken, 'off'), 201);
  await off;
  await pane.waitFor({state: 'detached'});
  await page.reload();
  await answer(page).waitFor();
  assert.equal(await pane.count(), 0);
  assert.equal(await page.evaluate(() => typeof window.tc), 'undefined');
  trace('remote-off-and-production-reload-retire-debug-without-disrupting-the-player', checks);
  await monitor.close();
}

async function tabs(page, {base, password, read}, checks) {
  const owned = await launchOwnedNativeParticipant(page, base, actor, password, booklet);
  const unitPath = '/test/' + owned.id + '/unit/' + unit;
  const responsePath = unitPath + '/response';
  await answer(page).waitFor();
  const save = nativeBrowserReply(page, 'PUT', responsePath, 201);
  await answer(page).fill('Owned source answer');
  assert.equal((await save).request().postDataJSON().dataParts.answer, 'Owned source answer');
  const popupEvent = page.waitForEvent('popup');
  await page.evaluate(() => window.open('about:blank', '_blank'));
  const popup = await popupEvent;
  popup.setDefaultTimeout(20_000);
  const copiedWrites = [];
  popup.on('request', request => {
    if (new URL(request.url()).pathname === responsePath && request.method() !== 'GET') copiedWrites.push(request.method());
  });
  const copiedRead = nativeBrowserReply(popup, 'GET', '/test/' + owned.id, 200);
  await popup.goto(page.url(), {waitUntil: 'domcontentloaded'});
  await copiedRead;
  await assert.rejects(answer(popup).waitFor({timeout: 1500}), {name: 'TimeoutError'});
  assert.equal(await popup.locator('iframe.unitHost').count(), 0);
  assert.deepEqual(copiedWrites, []);
  assert.equal((await read(unitPath, owned.token)).dataParts.answer, 'Owned source answer');
  assert.equal(await answer(page).inputValue(), 'Owned source answer');
  trace('a-real-opener-copy-cannot-take-over-the-live-journal-or-send-an-answer', checks);
  await page.close();
  await popup.reload();
  await answer(popup).waitFor();
  assert.equal(await answer(popup).inputValue(), 'Owned source answer');
  const clonedSave = nativeBrowserReply(popup, 'PUT', responsePath, 201);
  await answer(popup).fill('Owned newer copied-tab answer');
  assert.equal((await clonedSave).request().postDataJSON().dataParts.answer, 'Owned newer copied-tab answer');
  const durable = await read(unitPath, owned.token);
  assert.equal(durable.dataParts.answer, 'Owned newer copied-tab answer');
  assert.deepEqual(copiedWrites, ['PUT']);
  await popup.close();
  trace('after-the-source-releases-ownership-the-copy-reloads-and-saves-exactly-once', checks);
}

if (scenario === 'loading' && !isSupervisedSmokeChild(import.meta.url)) {
  const root = resolve(process.env.UI_SMOKE_ARTIFACT_DIR || '.data/browser-smoke');
  process.exitCode = await runSupervisedSmoke({entry: fileURLToPath(import.meta.url),
    artifactDirectory: join(root, outputName),
    env: {...process.env, UI_SMOKE_ARTIFACT_DIR: root, NATIVE_CONSOLE_CI_SCENARIO: scenario},
    phaseTimeoutMs: 60_000, totalTimeoutMs: 480_000});
} else {
  await withOwnedNativeParticipantBrowser({scenario: outputName, seed, async run(fixture) {
    const checks = [];
    const context = await fixture.browser.newContext({viewport: {width: 1280, height: 900}, locale: 'de-DE'});
    const page = await context.newPage();
    page.setDefaultTimeout(20_000);
    let passed = false;
    try {
      await {loading, debug, tabs}[scenario](page, fixture, checks);
      passed = true;
    } finally {
      await writeFile(join(fixture.output, 'public-failure.json'), JSON.stringify({scenario, passed, checks}) + '\n');
      if (!passed) await page.screenshot({path: join(fixture.output, 'failure.png')}).catch(() => {});
      await context.close();
    }
  }});
}
