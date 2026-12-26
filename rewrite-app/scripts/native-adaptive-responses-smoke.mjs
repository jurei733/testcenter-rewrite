import assert from 'node:assert/strict';
import {on} from 'node:events';
import {until} from './native-live-monitor-fixture.mjs';
import {localDemoSourcePackage} from '../apps/api/dist/apps/api/src/local-demo-bootstrap.js';
import {
  launchOwnedNativeParticipant, nativeBrowserReply, nativeFixtureXml as xml, withOwnedNativeParticipantBrowser
} from './native-participant-browser-fixture.mjs';

const booklet = 'FORMATTED.BRANCH';
const actor = 'adaptive-forms';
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
    '<Login mode="run-hot-return" name="' + actor + '" pw="' + password + '"><Booklet>' +
    booklet + '</Booklet></Login></Group>'));
}

async function disconnect(server, disconnected) {
  const messages = on(server, 'message', {signal: AbortSignal.timeout(10000)});
  server.send({nativeDisconnected: disconnected});
  for await (const [message] of messages) {
    if (message.nativeDisconnectedReady === disconnected) return;
  }
}

async function checkInterruptedReload({page, decision, id, token, server, read}, trigger) {
  const resource = '/test/' + id + '/unit/' + unit + '/alias/result';
  const route = new URL(page.url()).pathname;
  const answer = JSON.stringify([{id: 'points', status: 'VALUE_CHANGED', value: trigger === 'manual-retry' ? 3 : 8}]);
  const host = page.locator('iframe.unitHost[title="Entscheidung"]');
  const inputBox = await decision.boundingBox();
  const before = await host.boundingBox();
  assert.ok(inputBox && before);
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

async function checkSessionDeadline(page, base, decision) {
  const url = page.url();
  const saved = await decision.inputValue();
  const endpoint = base + '/session';
  const held = Promise.withResolvers();
  let started;
  await page.route(endpoint, async route => {
    if (route.request().method() !== 'GET') return route.continue();
    started = performance.now();
    await held.promise;
    await route.abort().catch(() => {});
  }, {times: 1});
  try {
    await page.reload({waitUntil: 'domcontentloaded'});
    await page.getByRole('heading', {name: 'Verbindung unterbrochen'}).waitFor({timeout: 26000});
    assert.ok(started !== undefined && performance.now() - started >= 19000, 'wait for the actual session timeout');
    assert.equal(page.url(), url);
    assert.equal(await page.locator('iframe.unitHost, input[name="name"]').count(), 0);
  } finally {
    held.resolve();
    await page.unroute(endpoint);
  }
  const session = nativeBrowserReply(page, 'GET', '/session');
  await page.getByRole('button', {name: 'Erneut versuchen', exact: true}).click();
  assert.equal((await session).status(), 200);
  await decision.waitFor();
  assert.equal(page.url(), url);
  assert.equal(await decision.inputValue(), saved);
}

export async function checkAdaptiveResponses(originalUiVersion, browserName = 'chromium', postgresUrl) {
  await withOwnedNativeParticipantBrowser({
    scenario: 'adaptive-formats', seed, originalUiVersion, browserName, postgresUrl, nativeWebSocket: true,
    async run({browser, base, password, server, read}) {
      const page = await browser.newPage();
      page.setDefaultTimeout(15000);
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
        const {id, token} = await launchOwnedNativeParticipant(page, base, actor, password, booklet);
        assert.equal(await page.locator('meta[name="testcenter-original-ui-version"]').getAttribute('content'),
          originalUiVersion);
        const decision = page.frameLocator('iframe.unitHost[title="Entscheidung"]').locator('#demoPlayerAnswer:enabled');
        for (const [content, title] of examples) {
          const pending = nativeBrowserReply(page, 'PUT', '/test/' + id + '/unit/result/response');
          await decision.fill(content);
          const saved = await pending;
          assert.equal(saved.status(), 201);
          assert.equal(saved.request().postDataJSON().dataParts.answer, content);
          await page.locator('[data-cy="unit-navigation-forward"]').click();
          await page.locator('iframe.unitHost:not([title="Entscheidung"])').waitFor();
          assert.equal(await page.locator('iframe.unitHost').getAttribute('title'), title);
          await page.locator('[data-cy="unit-navigation-backward"]').click();
          await decision.waitFor();
          assert.equal(await decision.inputValue(), content);
          await page.reload();
          await decision.waitFor();
          assert.equal(await decision.inputValue(), content);
        }
        for (const trigger of [browserName === 'webkit' ? 'online-after-reload' : 'online-event', 'manual-retry']) {
          await checkInterruptedReload({page, decision, id, token, server, read}, trigger);
          console.log('adaptive_native=' + originalUiVersion + ':interrupted-reload-' + trigger + ':passed');
        }
        await checkSessionDeadline(page, base, decision);
        console.log('adaptive_native=' + originalUiVersion + ':interrupted-reload-session-deadline:passed');
      } finally {
        await page.close();
      }
    }
  });
  console.log('adaptive_native=' + originalUiVersion + ':formatted-responses-branch-and-return:passed');
}
