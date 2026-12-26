import assert from 'node:assert/strict';
import {on} from 'node:events';
import {until} from './native-live-monitor-fixture.mjs';
import {localDemoSourcePackage} from '../apps/api/dist/apps/api/src/local-demo-bootstrap.js';
import {
  launchOwnedNativeParticipant, nativeBrowserReply, nativeFixtureXml as xml, withOwnedNativeParticipantBrowser
} from './native-participant-browser-fixture.mjs';

const booklet = 'FORMATTED.BRANCH';
const actor = 'adaptive-forms';
const firstVisit = 'first-visit';
const unit = 'FORMATTED.UNIT';

// Exercise JSON produced by two different serializers. The input field
// shows the exact wire format again on return to the decision Unit.
const examples = [
  ['[{ "id" : "points", "status" : "VALUE_CHANGED", "value" : 8 }]', 'Bonus'],
  ['[{"id":"poi\\u006ets","status":"VALUE_CHANGED","value":2}]', 'Basis']
];

async function seed({services, password}) {
  const scope = {tenantKey: 'formatting', workspaceKey: 'adaptive'};
  await services.platform.createTenant({tenantKey: scope.tenantKey, displayName: 'Test'});
  await services.platform.createWorkspace({...scope, displayName: 'Verzweigung'});
  const put = (fileName, sourceDocument, mediaType = 'application/xml') =>
    services.contentIntake.uploadWorkspaceFile({...scope, fileName, sourceDocument, mediaType});
  const [{playerKey, html}] = JSON.parse(localDemoSourcePackage.sourceDocument).playerEntries;
  // IQB 19.0 and 19.2 recognise version 2 module metadata by its schema URL.
  const moduleHtml = html.replace('"metadataVersion": "2.0"',
    '"$schema": "https://raw.githubusercontent.com/verona-interfaces/metadata/master/verona-module-metadata.json", ' +
    '"metadataVersion": "2.0"');
  assert.notEqual(moduleHtml, html);
  const player = moduleHtml.replace('dataParts: { answer: answer.value }',
    'unitStateDataType: "iqb-standard@1.0", dataParts: { answer: answer.value }');
  assert.notEqual(player, moduleHtml);
  await put('testcenter-demo-player-1.0.html', player, 'text/html');
  await put('Format.xml', xml('Unit', 'unit-xml/17.6',
    '<Metadata><Id>' + unit + '</Id><Label>Wert</Label></Metadata>' +
    '<Definition player="' + playerKey + '">Antwort</Definition>' +
    '<BaseVariables><Variable id="points" type="number"/></BaseVariables>'));
  const block = id => '<Testlet id="block-' + id + '"><Restrictions>' +
    '<Show if="route" is="' + id.toLowerCase() + '"/></Restrictions><Unit id="' + unit +
    '" alias="choice-' + id + '" label="' + id + '"/></Testlet>';
  const book = await put('Branch.xml', xml('Booklet', 'testcenter-booklet-xml/18.0',
    '<Metadata><Id>' + booklet + '</Id><Label>Verzweigung</Label></Metadata>' +
    '<BookletConfig><Config key="unit_responses_buffer_time">250</Config></BookletConfig>' +
    '<States><State id="route" label="Weg"><Option id="bonus" label="Bonus">' +
    '<If><Value of="points" from="result"/><Is greaterThan="5"/></If>' +
    '</Option><Option id="basis" label="Basis"/></State></States>' +
    '<Units><Unit id="' + unit + '" alias="result" label="Entscheidung"/>' +
    block('Bonus') + block('Basis') + '</Units>'));
  assert.equal(book.workspaceAvailability.status, 'available', JSON.stringify(book.workspaceAvailability));
  await put('Group.xml', xml('Testtakers', 'testcenter-testtaker-xml/18.0',
    '<Metadata/><Group id="format" label="Gruppe">' +
    [actor, firstVisit].map(name => '<Login mode="run-hot-return" name="' + name + '" pw="' +
      password + '"><Booklet>' + booklet + '</Booklet></Login>').join('') + '</Group>'));
}

async function disconnect(server, disconnected) {
  const messages = on(server, 'message', {signal: AbortSignal.timeout(10000)});
  server.send({nativeDisconnected: disconnected});
  for await (const [message] of messages) {
    if (message.nativeDisconnectedReady === disconnected) return;
  }
}

async function savedField(page, decision) {
  const host = page.locator('iframe.unitHost[title="Entscheidung"]');
  const inputBox = await decision.boundingBox();
  const before = await host.boundingBox();
  assert.ok(inputBox && before);
  return {host, inputBox, before};
}

async function checkFirstLoad(page, decision) {
  await decision.waitFor();
  await page.waitForFunction(() => !!navigator.serviceWorker?.controller);
  const chunks = await page.evaluate(() => [...new Set(performance.getEntriesByType('resource')
    .map(entry => entry.name).filter(name => /^\/app\/chunk-[A-Z0-9]{8}\.js$/.test(new URL(name).pathname)))]);
  assert.ok(chunks.length > 0);
  // waitForFunction checks the truthiness of its callback result. A
  // Promise for false can therefore finish the wait before any copy.
  await until(() => page.evaluate(async files => {
    const name = (await caches.keys()).find(key => key.startsWith('testcenter-rewrite-app-shell-'));
    if (!name) return files.length;
    const cached = new Set((await (await caches.open(name)).keys()).map(file => file.url));
    return files.filter(url => !cached.has(url)).length;
  }, chunks), missing => missing === 0, 'all first-visit application chunks in the worker cache');
}

async function confirmRestoredInput({page, decision, id, token, read, field}, answer, route) {
  const {host, inputBox, before} = field;
  const resource = '/test/' + id + '/unit/' + unit + '/alias/result';
  await host.waitFor();
  await page.waitForFunction(() => window.adaptivePlayerReady);
  assert.equal(new URL(page.url()).pathname, route);
  await until(() => read(resource, token), result => result.dataParts.answer === answer, 'saved answer after reconnection');
  // Use native input at the same field position. On Firefox the automation
  // frame handle can be lost when a worker restores the document offline.
  // The actual keyboard edit must extend the entire restored value.
  const after = await host.boundingBox();
  assert.ok(after);
  assert.equal(after.width, before.width);
  assert.equal(after.height, before.height);
  await page.mouse.click(after.x + inputBox.x - before.x + inputBox.width / 2,
    after.y + inputBox.y - before.y + inputBox.height / 2);
  assert.equal(await host.evaluate(element => element === document.activeElement), true);
  await page.keyboard.press('End');
  const edited = answer + ' ';
  const update = page.waitForResponse(item =>
    item.request().method() === 'PUT' && new URL(item.url()).pathname === '/test/' + id + '/unit/result/response' &&
    item.request().postDataJSON().dataParts.answer === edited);
  void update.catch(() => {});
  await page.keyboard.type(' ');
  await page.waitForFunction(text => window.adaptiveEdit === text, edited);
  assert.equal((await update).status(), 201);
  await page.reload();
  await decision.waitFor();
  assert.equal(await decision.inputValue(), edited);
}

async function checkInterruptedReload({page, decision, id, token, server, read}, trigger) {
  const resource = '/test/' + id + '/unit/' + unit + '/alias/result';
  const route = new URL(page.url()).pathname;
  const answer = JSON.stringify([{id: 'points', status: 'VALUE_CHANGED', value: trigger === 'manual-retry' ? 3 : 8}]);
  const field = await savedField(page, decision);
  assert.notEqual((await read(resource, token)).dataParts.answer, answer);
  await page.waitForFunction(() => !!navigator.serviceWorker?.controller);
  await disconnect(server, true);
  try {
    if (trigger === 'online-event') await page.context().setOffline(true);
    const failed = page.waitForEvent('requestfailed', request => request.method() === 'PUT' &&
      new URL(request.url()).pathname === '/test/' + id + '/unit/result/response' && request.postDataJSON().dataParts.answer === answer);
    void failed.catch(() => {});
    await decision.fill(answer);
    await failed;
    assert.equal(await decision.inputValue(), answer);
    assert.equal((await page.reload()).fromServiceWorker(), true);
    await page.getByRole('heading', {name: 'Verbindung unterbrochen'}).waitFor();
    assert.equal(new URL(page.url()).pathname, route);
    assert.equal(await page.locator('iframe.unitHost, input[name="name"]').count(), 0);
    // Playwright WebKit can reject a simulated offline navigation before
    // dispatching the worker's fetch event. The server stays disconnected
    // throughout the reload. Switch the device flag on the retry page.
    if (trigger === 'online-after-reload') await page.context().setOffline(true);
  } finally {
    await disconnect(server, false);
  }
  const session = nativeBrowserReply(page, 'GET', '/session');
  if (trigger !== 'manual-retry') await page.context().setOffline(false);
  else await page.getByRole('button', {name: 'Erneut versuchen', exact: true}).click();
  assert.equal((await session).status(), 200);
  await confirmRestoredInput({page, decision, id, token, read, field}, answer, route);
}

async function checkSessionDeadline({page, server, decision, id, token, read}) {
  const field = await savedField(page, decision);
  const url = page.url();
  const saved = await decision.inputValue();
  const messages = on(server, 'message', {signal: AbortSignal.timeout(15000)});
  server.send({nativeStallSession: true});
  let started;
  for await (const [message] of messages) {
    if (message.nativeStallReady) await page.reload({waitUntil: 'domcontentloaded'});
    if (message.nativeSessionStalledAt) {
      started = message.nativeSessionStalledAt;
      break;
    }
  }
  await page.getByRole('heading', {name: 'Verbindung unterbrochen'}).waitFor({timeout: 26000});
  assert.ok(started !== undefined && Date.now() - started >= 19000, 'wait for the actual session timeout');
  assert.equal(page.url(), url);
  assert.equal(await page.locator('iframe.unitHost, input[name="name"]').count(), 0);
  const session = nativeBrowserReply(page, 'GET', '/session');
  await page.getByRole('button', {name: 'Erneut versuchen', exact: true}).click();
  assert.equal((await session).status(), 200);
  await confirmRestoredInput({page, decision, id, token, read, field}, saved, new URL(url).pathname);
  assert.equal(page.url(), url);
}

async function checkBranches({page, decision, id, token, server, read}, originalUiVersion, browserName) {
  const savedLocation = alias => until(() => read('/test/' + id, token),
    result => result.laststate?.CURRENT_UNIT_ID === alias, 'server location ' + alias);
  for (const [content, title] of examples) {
    const pending = nativeBrowserReply(page, 'PUT', '/test/' + id + '/unit/result/response');
    await decision.fill(content);
    const saved = await pending;
    assert.equal(saved.status(), 201);
    assert.equal(saved.request().postDataJSON().dataParts.answer, content);
    await page.locator('[data-cy="unit-navigation-forward"]').click();
    await page.locator('iframe.unitHost:not([title="Entscheidung"])').waitFor();
    assert.equal(await page.locator('iframe.unitHost').getAttribute('title'), title);
    const choice = 'choice-' + title;
    const followUp = page.frameLocator('iframe.unitHost').locator('#demoPlayerAnswer:enabled');
    await followUp.waitFor();
    await savedLocation(choice);
    // Both branches reuse the same Unit. Check the actual second
    // answer and its alias before navigating back to the decision.
    assert.equal(await followUp.inputValue(), '');
    const reply = JSON.stringify([{id: 'points', status: 'VALUE_CHANGED', value: title === 'Bonus' ? 1 : 9}]);
    const recorded = nativeBrowserReply(page, 'PUT', '/test/' + id + '/unit/' + choice + '/response');
    await followUp.fill(reply);
    assert.equal((await recorded).status(), 201);
    const resource = '/test/' + id + '/unit/' + unit + '/alias/' + choice;
    assert.equal((await read(resource, token)).dataParts.answer, reply);
    assert.equal(await page.locator('iframe.unitHost').getAttribute('title'), title);
    await page.locator('[data-cy="unit-navigation-backward"]').click();
    await decision.waitFor();
    assert.equal(await decision.inputValue(), content);
    await savedLocation('result');
    await page.reload();
    await decision.waitFor();
    assert.equal(await decision.inputValue(), content);
    await savedLocation('result');
    assert.equal((await read(resource, token)).dataParts.answer, reply);
  }
  for (const trigger of [browserName === 'webkit' ? 'online-after-reload' : 'online-event', 'manual-retry']) {
    await checkInterruptedReload({page, decision, id, token, server, read}, trigger);
    console.log('adaptive_native=' + originalUiVersion + ':interrupted-reload-' + trigger + ':passed');
  }
  await checkSessionDeadline({page, server, decision, id, token, read});
  console.log('adaptive_native=' + originalUiVersion + ':interrupted-reload-session-deadline:passed');
}

async function startRun({browser, base, password, server, read}, user, originalUiVersion, browserName, check) {
  const page = await browser.newPage();
  page.setDefaultTimeout(15000);
  const browserErrors = [];
  const failedWrites = new Set();
  page.on('requestfailed', request => {
    if (request.method() === 'PUT') failedWrites.add(request.url());
  });
  page.on('pageerror', error => browserErrors.push(error));
  try {
    await page.addInitScript(() => {
      if (window !== window.top) return;
      window.adaptivePlayerReady = false;
      window.addEventListener('message', event => {
        if (event.source !== document.querySelector('iframe.unitHost')?.contentWindow) return;
        if (event.data?.type === 'vopReadyNotification') window.adaptivePlayerReady = true;
        if (event.data?.type === 'vopStateChangedNotification') {
          window.adaptiveEdit = event.data.unitState?.dataParts?.answer;
        }
      });
    });
    const {id, token} = await launchOwnedNativeParticipant(page, base, user, password, booklet);
    assert.equal(await page.locator('meta[name="testcenter-original-ui-version"]').getAttribute('content'),
      originalUiVersion);
    const decision = page.frameLocator('iframe.unitHost[title="Entscheidung"]').locator('#demoPlayerAnswer:enabled');
    await checkFirstLoad(page, decision);
    await check({page, decision, server, id, token, read}, originalUiVersion, browserName);
    // WebKit can report the deliberately disconnected PUT twice, as
    // a request failure and as a diagnostic on the document itself.
    // Match it to the exact observed write, never a failed asset.
    const expected = new URL('/test/' + id + '/unit/result/response', base);
    const unexpected = browserErrors.filter(error => !(
      browserName === 'webkit' && failedWrites.has(expected.href) &&
      error.name === 'Fetch API cannot load http' &&
      error.message.endsWith(expected.host + expected.pathname + ' due to access control checks.')
    ));
    assert.deepEqual(unexpected.map(error => error.name), [], 'no unexpected errors during offline and branch changes');
  } finally {
    await page.close();
  }
}

export async function checkAdaptiveResponses(originalUiVersion, browserName = 'chromium', postgresUrl) {
  await withOwnedNativeParticipantBrowser({
    scenario: 'adaptive-formats', seed, originalUiVersion, browserName, postgresUrl, nativeWebSocket: true,
    async run(fixture) {
      // Isolate first-visit recovery from the initial branch choice.
      // Neither case may reuse the other participant's offline journal,
      // HTTP cache or previously loaded choice.
      await startRun(fixture, firstVisit, originalUiVersion, browserName, async run => {
        await checkInterruptedReload(run, 'manual-retry');
      });
      console.log('adaptive_native=' + originalUiVersion + ':first-load-offline-and-recover:passed');
      await startRun(fixture, actor, originalUiVersion, browserName, checkBranches);
    }
  });
  console.log('adaptive_native=' + originalUiVersion + ':formatted-responses-branch-and-return:passed');
}
