import assert from 'node:assert/strict';
import {on} from 'node:events';
import {observeOfflineErrors} from './offline-browser-errors.mjs';
import {until} from './native-live-monitor-fixture.mjs';
import {localDemoSourcePackage} from '../apps/api/dist/apps/api/src/local-demo-bootstrap.js';
import {
  launchOwnedNativeParticipant, nativeBrowserReply, nativeFixtureXml as xml, withOwnedNativeParticipantBrowser
} from './native-participant-browser-fixture.mjs';

const booklet = 'FORMATTED.BRANCH';
const actor = 'adaptive-forms';
const firstVisit = 'first-visit';
const quota = 'quota-visit';
const onlineQuota = 'online-quota';
const growingQuota = 'growing-quota';
const extraFull = 'both-full';
const localRecovery = 'local-recovery';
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
    [actor, firstVisit, quota, onlineQuota, growingQuota, extraFull, localRecovery].map(name => '<Login mode="run-hot-return" name="' + name + '" pw="' +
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

async function checkInterruptedReload({page, decision, id, token, server, read, observer}, trigger) {
  const resource = '/test/' + id + '/unit/' + unit + '/alias/result';
  const route = new URL(page.url()).pathname;
  const answer = JSON.stringify([{id: 'points', status: 'VALUE_CHANGED', value: trigger === 'manual-retry' ? 3 : 8}]);
  const field = await savedField(page, decision);
  assert.notEqual((await read(resource, token)).dataParts.answer, answer);
  await page.waitForFunction(() => !!navigator.serviceWorker?.controller);
  await disconnect(server, true);
  try {
    observer.begin(id);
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
    observer.end();
    await disconnect(server, false);
  }
  const session = nativeBrowserReply(page, 'GET', '/session');
  if (trigger !== 'manual-retry') await page.context().setOffline(false);
  else await page.getByRole('button', {name: 'Erneut versuchen', exact: true}).click();
  assert.equal((await session).status(), 200);
  await confirmRestoredInput({page, decision, id, token, read, field}, answer, route);
}

// Use a disposable origin. The application cannot retain any additional
// localStorage entries, including the derived BOOKLET_STATES checkpoint.
async function fillStorage(page, {name = 'localStorage', requireEmptyJournal = false} = {}) {
  const full = await page.waitForFunction(({name, requireEmptyJournal}) => {
    // Test startup can stage a new packet after the previous browser round trip.
    // Check and fill in one task so a reserved block cannot mask the tab fallback.
    if (requireEmptyJournal && [localStorage, sessionStorage].some(store =>
      Object.keys(store).some(key => /^testcenter-native-(test|unit)-journal:/.test(key)))) return false;
    const storage = window[name];
    const keys = [];
    let used = 0;
    for (let size = 1024 * 1024; size >= 8; size /= 2) {
      for (let tries = 0; tries < 12; tries++) {
        const key = 'adaptive-quota-' + keys.length;
        if (storage.getItem(key) !== null || used > 10 * 1024 * 1024) throw Error('Unexpected origin quota');
        try {
          storage.setItem(key, 'x'.repeat(size));
        } catch (error) {
          if (error.name !== 'QuotaExceededError') throw error;
          break;
        }
        keys.push(key);
        used += size;
      }
    }
    try {
      storage.setItem('adaptive-quota-probe', 'x'.repeat(1024));
      throw Error('The storage quota probe unexpectedly succeeded');
    } catch (error) {
      if (error.name !== 'QuotaExceededError') throw error;
      return keys;
    }
  }, {name, requireEmptyJournal});
  const keys = await full.jsonValue();
  await full.dispose();
  assert.ok(keys.length);
  return () => page.evaluate(({name, keys}) => keys.forEach(key => window[name].removeItem(key)), {name, keys});
}

async function checkOnlineStorage({page, decision, id, token, read}) {
  const content = JSON.stringify([{id: 'points', status: 'VALUE_CHANGED', value: 8}]);
  const settled = () => page.waitForFunction(() => [localStorage, sessionStorage].every(storage =>
    !Object.keys(storage).some(key => /^testcenter-native-(test|unit)-journal:/.test(key))) &&
    window.dispatchEvent(new Event('beforeunload', {cancelable: true})));
  const storedInTab = () => page.evaluate(() => Object.keys(sessionStorage)
    .filter(key => key.startsWith('testcenter-native-test-journal:'))
    .some(key => JSON.parse(sessionStorage.getItem(key)).entries.some(row =>
      row.kind === 'state' && JSON.parse(row.payload).some(state => state.key === 'BOOKLET_STATES'))));
  const persisted = alias => until(() => read('/test/' + id, token),
    result => result.laststate?.CURRENT_UNIT_ID === alias &&
      JSON.parse(result.laststate.BOOKLET_STATES ?? '{}').route === 'bonus', 'online storage ' + alias);
  const stage = '/test/' + id + '/state';
  const saved = '/test/' + id + '/unit/result/response';
  const seen = [];
  const errors = page.locator('app-error');
  await decision.click();
  await settled();
  const free = await fillStorage(page, {requireEmptyJournal: true});
  try {
    // Sample the secondary journal at dispatch, before the real server
    // acknowledges the change. Every intercepted request continues unmodified.
    await page.route(url => url.pathname === stage, async route => {
      try {
        const request = route.request();
        if (request.method() === 'PATCH' && request.postDataJSON().some(entry => entry.key === 'BOOKLET_STATES')) {
          seen.push(await storedInTab());
        }
      } finally {
        await route.continue();
      }
    });
    const pending = nativeBrowserReply(page, 'PUT', saved);
    await decision.fill(content);
    const reply = await pending;
    assert.equal(reply.status(), 201);
    assert.equal(reply.request().postDataJSON().dataParts.answer, content);
    await persisted('result');
    await settled();
    assert.deepEqual(seen, [true]);
    assert.equal(await errors.count(), 0);
    await page.locator('[data-cy="unit-navigation-forward"]').click();
    await page.locator('iframe.unitHost[title="Bonus"]').waitFor();
    await persisted('choice-Bonus');
    await settled();
    // Hold the initial state of the reopened Unit. A click while the
    // request is active must remain guarded and finish after its receipt.
    const path = '/test/' + id + '/unit/choice-Bonus/state';
    const {promise, resolve} = Promise.withResolvers();
    await page.route(url => url.pathname === path, async route => {
      await promise;
      await route.continue();
    }, {times: 1});
    const initial = page.waitForRequest(request =>
      request.method() === 'PATCH' && new URL(request.url()).pathname === path);
    try {
      await page.reload();
      await page.locator('iframe.unitHost[title="Bonus"]').waitFor();
      await initial;
      assert.equal(await errors.count(), 0);
      await page.locator('[data-cy="unit-navigation-backward"]').click();
      assert.equal(await page.evaluate(() =>
        window.dispatchEvent(new Event('beforeunload', {cancelable: true}))), false);
      assert.equal(await page.locator('iframe.unitHost').getAttribute('title'), 'Bonus');
    } finally {
      resolve();
    }
    await decision.waitFor();
    assert.equal(await decision.inputValue(), content);
    await persisted('result');
    await settled();
    assert.equal(await errors.count(), 0);
    assert.equal(await page.evaluate(() => {
      try { localStorage.setItem('adaptive-quota-still-full', 'x'.repeat(1024)); return false; }
      catch (error) { return error.name === 'QuotaExceededError'; }
    }), true);
  } finally {
    await free();
  }
}

async function checkGrowingStorage({page, decision, id, token, read, opening}) {
  const content = JSON.stringify([{id: 'points', status: 'VALUE_CHANGED', value: 8}]);
  const stage = '/test/' + id + '/state';
  const seen = await until(() => opening.seen, Boolean, 'first state request');
  assert.equal(new URL(seen.url()).pathname, stage);
  const initialId = seen.headers()['x-native-delivery-id'];
  assert.ok(initialId);
  await decision.click();
  await page.waitForFunction(() => !Object.keys(localStorage).some(k => k.startsWith('testcenter-native-unit-journal:')));
  const free = await fillStorage(page);
  try {
    const saved = nativeBrowserReply(page, 'PUT', '/test/' + id + '/unit/result/response');
    await decision.fill(content);
    assert.equal((await saved).status(), 201);
    const queued = await page.waitForFunction(first => {
      if (document.querySelector('app-error')) return 'unexpected error';
      const entries = Object.keys(localStorage).filter(k => k.startsWith('testcenter-native-test-journal:'))
        .flatMap(k => JSON.parse(localStorage.getItem(k)).entries);
      return entries.some(row => row.id === first && row.phase === 'ready') &&
        entries.some(row => row.kind === 'state' && row.phase === 'ready' &&
          JSON.parse(row.payload).some(state => state.key === 'BOOKLET_STATES'));
    }, initialId);
    assert.equal(await queued.jsonValue(), true, 'both the first state and the adaptive choice must remain queued');
    await queued.dispose();
    opening.release.resolve();
    await until(() => read('/test/' + id, token), result =>
      JSON.parse(result.laststate.BOOKLET_STATES ?? '{}').route === 'bonus', 'choice after the first state receipt');
    await page.locator('[data-cy="unit-navigation-forward"]').click();
    await page.locator('iframe.unitHost[title="Bonus"]').waitFor();
    await page.locator('[data-cy="unit-navigation-backward"]').click();
    await decision.waitFor();
    assert.equal(await decision.inputValue(), content);
    assert.equal(await page.locator('app-error').count(), 0);
    await page.waitForFunction(() => [localStorage, sessionStorage].every(s =>
      !Object.keys(s).some(k => /^testcenter-native-(test|unit)-journal:/.test(k))));
    await page.reload();
    await decision.waitFor();
    assert.equal(await decision.inputValue(), content);
    assert.equal(await page.locator('app-error').count(), 0);
  } finally {
    await free();
  }
}

async function checkExhausted(run, storageFirst) {
  const release = await fillStorage(run.page, {name: 'sessionStorage'});
  try { await checkFullStorage(run, storageFirst); } finally { await release(); }
}

async function checkFullStorage({page, decision, id, token, server, read}, storageFirst = false) {
  const origin = new URL(page.url()).origin;
  const cdp = await page.context().newCDPSession(page);
  const path = '/test/' + id + '/unit/result/response';
  const delivery = request => request.method() === 'PUT' && new URL(request.url()).pathname === path;
  const answer = JSON.stringify([{id: 'points', status: 'VALUE_CHANGED', value: 8}]);
  const rejected = [];
  const accepted = [];
  page.on('requestfailed', request => { if (delivery(request)) rejected.push(request); });
  // A reload can hand a locally secured answer to the service worker.
  page.context().on('response', response => { if (delivery(response.request())) accepted.push(response); });
  const guarded = () => page.evaluate(() => !window.dispatchEvent(new Event('beforeunload', {cancelable: true})));
  const dialog = page.locator('app-error');
  const retry = dialog.getByRole('button', {name: 'Erneut speichern', exact: true});
  const reload = dialog.getByRole('button', {name: 'Schließen und neu laden', exact: true});
  await cdp.send('Storage.overrideQuotaForOrigin', {origin, quotaSize: 1024});
  const info = await cdp.send('Storage.getUsageAndQuota', {origin});
  assert.ok(info.overrideActive && info.usage > info.quota);
  await decision.click();
  // Start with the initial Test and Unit updates acknowledged. An arriving
  // receipt could otherwise free storage while the answer is being entered.
  await page.waitForFunction(() => !Object.keys(localStorage).some(key =>
    key.startsWith('testcenter-native-test-journal:') || key.startsWith('testcenter-native-unit-journal:')));
  const free = await fillStorage(page);
  await disconnect(server, true);
  try {
    await decision.fill(answer);
    await page.waitForFunction(content => window.adaptiveEdit === content, answer);
    await dialog.waitFor();
    assert.equal(await guarded(), true, 'the test must have reproduced a non-durable answer');
    assert.equal(await reload.count(), 0, 'reload cannot be the recovery action for an unsecured answer');
    assert.match(await dialog.getByRole('alert').innerText(), /Tab geöffnet lassen/);
    await retry.waitFor();
    await until(() => rejected.length, count => count === 5, 'all response attempts offline');
    assert.ok(rejected.every(request => request.postDataJSON().dataParts.answer === answer));
    assert.equal(new Set(rejected.map(request => request.postData())).size, 1);
    assert.equal(await guarded(), true);
    assert.equal(await decision.inputValue(), answer);
    await retry.click();
    await dialog.getByText('Die Antwort konnte noch nicht gesichert werden.', {exact: false}).waitFor();
    assert.equal(await reload.count(), 0);
    assert.equal(await guarded(), true);
    assert.equal(accepted.length, 0);
    if (storageFirst) {
      // Reconnect the browser while the test server is still unreachable.
      // The online event may persist the answer but cannot acknowledge it.
      await page.context().setOffline(true);
      await free();
      await page.context().setOffline(false);
      await reload.waitFor();
      const saved = await page.evaluate(() => Object.keys(localStorage)
        .filter(key => key.startsWith('testcenter-native-unit-journal:'))
        .flatMap(key => JSON.parse(localStorage.getItem(key)).entries)
        .filter(row => row.kind === 'response' && row.phase === 'ready')
        .map(row => row.payload));
      assert.deepEqual(saved, [rejected[0].postData()]);
      assert.equal(accepted.length, 0);
    } else {
      // Keep the storage limits in force until the manual retry has a receipt.
      // Releasing storage here can legitimately replace the retry button.
      await disconnect(server, false);
      await retry.click();
      await reload.waitFor();
      await until(() => accepted.length, count => count > 0, 'answer after retry');
      assert.equal(accepted[0].request().serviceWorker(), null);
    }
    assert.equal(await guarded(), false);
  } finally {
    await disconnect(server, false);
    await free();
    await cdp.send('Storage.overrideQuotaForOrigin', {origin});
    await cdp.detach();
  }
  await reload.click();
  await dialog.waitFor({state: 'hidden'});
  await decision.waitFor();
  await until(() => accepted.length, count => count > 0, 'answer after recovery');
  assert.equal(accepted[0].status(), 201);
  assert.equal(accepted[0].request().postData(), rejected[0].postData());
  assert.equal(await decision.inputValue(), answer);
  assert.equal((await read('/test/' + id + '/unit/' + unit + '/alias/result', token)).dataParts.answer, answer);
  await page.locator('[data-cy="unit-navigation-forward"]').click();
  await page.locator('iframe.unitHost[title="Bonus"]').waitFor();
  assert.equal(accepted.length, 1);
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

async function checkBranches({page, decision, id, token, server, read, observer}, originalUiVersion, browserName) {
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
    await checkInterruptedReload({page, decision, id, token, server, read, observer}, trigger);
    console.log('adaptive_native=' + originalUiVersion + ':interrupted-reload-' + trigger + ':passed');
  }
  await checkSessionDeadline({page, server, decision, id, token, read});
  console.log('adaptive_native=' + originalUiVersion + ':interrupted-reload-session-deadline:passed');
}

async function startRun({browser, base, password, server, read}, user, originalUiVersion, browserName, check) {
  const page = await browser.newPage();
  page.setDefaultTimeout(15000);
  const observer = observeOfflineErrors(page, browserName);
  const opening = user === growingQuota ? {seen: null, release: Promise.withResolvers()} : null;
  try {
    if (opening) {
      await page.route(/\/test\/\d+\/state$/, async route => {
        opening.seen = route.request();
        await opening.release.promise;
        await route.continue();
      }, {times: 1});
    }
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
    await check({page, decision, server, id, token, read, observer, opening}, originalUiVersion, browserName);
    assert.deepEqual(observer.errors.map(error => error.name), [], 'no unexpected errors during offline and branch changes');
  } finally {
    opening?.release.resolve();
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
      if (browserName === 'chromium') {
        await startRun(fixture, onlineQuota, originalUiVersion, browserName, checkOnlineStorage);
        console.log('adaptive_native=' + originalUiVersion + ':quota-online-reload-and-branch:passed');
        await startRun(fixture, growingQuota, originalUiVersion, browserName, checkGrowingStorage);
        console.log('adaptive_native=' + originalUiVersion + ':quota-during-first-state:passed');
        await startRun(fixture, quota, originalUiVersion, browserName, run => checkFullStorage(run));
        console.log('adaptive_native=' + originalUiVersion + ':quota-offline-retry-and-branch:passed');
        await startRun(fixture, extraFull, originalUiVersion, browserName, run => checkExhausted(run, false));
        await startRun(fixture, localRecovery, originalUiVersion, browserName, run => checkExhausted(run, true));
        console.log('adaptive_native=' + originalUiVersion + ':quota-both-stores-offline:passed');
      }
      await startRun(fixture, actor, originalUiVersion, browserName, checkBranches);
    }
  });
  console.log('adaptive_native=' + originalUiVersion + ':formatted-responses-branch-and-return:passed');
}
