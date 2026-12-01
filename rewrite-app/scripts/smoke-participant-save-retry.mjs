import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {writeFile} from 'node:fs/promises';
import {dirname, join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {launchOwnedNativeParticipant, nativeBrowserReply, nativeFixtureXml as xml,
  withOwnedNativeParticipantBrowser} from './native-participant-browser-fixture.mjs';

const tenantKey = 'owned-save-retry';
const workspaceKey = 'owned';
const booklet = 'OWNED.RETRY';
const unit = 'OWNED.UNIT';
const secondaryUnit = 'OWNED.SECOND';
const responseType = 'owned-retry@1';
const journalPrefix = 'testcenter-native-unit-journal:v1:';
const cases = [1280, 390].flatMap(width => [0, 60_000].map(skew => ({width, skew, login: 'retry-' + width + '-' + skew})));

async function seed({services, password}) {
  await services.platform.createTenant({tenantKey, displayName: 'Owned save retry'});
  await services.platform.createWorkspace({tenantKey, workspaceKey, displayName: 'Owned save retry'});
  const upload = (fileName, sourceDocument, mediaType = 'application/xml') =>
    services.contentIntake.uploadWorkspaceFile({tenantKey, workspaceKey, fileName, sourceDocument, mediaType});
  const metadata = JSON.stringify({
    $schema: 'https://raw.githubusercontent.com/verona-interfaces/metadata/master/verona-module-metadata.json',
    id: 'owned-retry-player', version: '6.0.4', specVersion: '6.0', metadataVersion: '2.0', type: 'player',
    name: [{lang: 'de', value: 'Eigener Player'}]
  });
  const player = `<!doctype html><html><script type="application/ld+json">${metadata}</script><body>
    <label>Eigene Antwort<textarea id="answer" disabled></textarea></label>
    <script>
      const answer = document.querySelector('#answer');
      let sessionId;
      addEventListener('message', event => {
        if (event.source !== parent || event.data?.type !== 'vopStartCommand') return;
        sessionId = event.data.sessionId;
        answer.value = event.data.unitState?.dataParts?.answer || '';
        answer.disabled = false;
        document.body.dataset.started = 'true';
      });
      answer.addEventListener('input', event => {
        window.ownedTrustedInput = event.isTrusted;
        parent.postMessage({type:'vopStateChangedNotification', sessionId,
          unitState:{dataParts:{answer:answer.value}, unitStateDataType:'${responseType}',
            presentationProgress:'complete', responseProgress:'complete'}}, '*');
      });
      parent.postMessage({type:'vopReadyNotification', metadata:{specVersion:'6.0'}}, '*');
    </script></body></html>`;
  await upload('owned-retry-player-6.0.html', player, 'text/html');
  await upload('owned-unit.xml', xml('Unit', 'unit-xml/17.6',
    '<Metadata><Id>' + unit + '</Id><Label>Eigene Aufgabe</Label></Metadata>' +
    '<Definition player="owned-retry-player@6.0.4">Aufgabe</Definition>'));
  const assembled = await upload('owned-booklet.xml', xml('Booklet', 'testcenter-booklet-xml/18.0',
    '<Metadata><Id>' + booklet + '</Id><Label>Eigenes Testheft</Label></Metadata>' +
    '<BookletConfig><Config key="unit_responses_buffer_time">250</Config></BookletConfig>' +
    '<Units><Unit id="' + unit + '" label="Eigene Aufgabe"/><Unit id="' + unit +
    '" alias="' + secondaryUnit + '" label="Zweite Aufgabe"/></Units>'));
  assert.equal(assembled.workspaceAvailability.status, 'available');
  const logins = [...cases.map(row => row.login), 'foreign'].map(login =>
    '<Login name="' + login + '" pw="' + password + '" mode="run-hot-return"><Booklet>' + booklet + '</Booklet></Login>');
  await upload('owned-roster.xml', xml('Testtakers', 'testcenter-testtaker-xml/18.0',
    '<Metadata/><Group id="OWNED.RETRY" label="Eigene Gruppe">' + logins.join('') + '</Group>'));
}

function identity(sqliteFile, number) {
  const db = new DatabaseSync(sqliteFile, {readOnly: true});
  try {
    db.exec('PRAGMA busy_timeout=1000');
    const row = db.prepare(`SELECT test_run_id AS testRunId, participant_session_id AS participantSessionId
      FROM original_test_numbers WHERE test_number = ?`).get(number);
    assert.ok(row);
    return {...row};
  } finally {db.close();}
}

function unitPath(number, alias = unit) {
  return '/test/' + number + '/unit/' + alias;
}

async function nativeResponse(base, actor, path, status, method = 'GET', body) {
  const reply = await fetch(base + path, {method, headers: {AuthToken: actor.token, 'X-Native-Unit-Protocol': '1',
    ...(body === undefined ? {} : {'Content-Type': 'application/json'})},
    ...(body === undefined ? {} : {body: JSON.stringify(body)})});
  assert.equal(reply.status, status, method + ' ' + path);
  const bytes = await reply.text();
  return method === 'GET' && reply.ok ? JSON.parse(bytes) : bytes;
}

async function foregroundPage(browser, width, skew, errors) {
  const context = await browser.newContext({viewport: {width, height: width === 1280 ? 720 : 844},
    locale: 'de-DE'});
  await context.addInitScript(skew => {
    const realNow = Date.now.bind(Date);
    Date.now = () => realNow() - skew;
    if (window !== window.top) return;
    // Let Chrome reject a registration for a missing same-origin Worker.
    // Playwright's global registration stub also runs inside the opaque Player.
    const worker = navigator.serviceWorker;
    const register = worker.register.bind(worker);
    worker.register = async (url, options) => {
      const missing = new URL(url, location.href);
      missing.pathname = '/app/owned-service-worker-unavailable.js';
      try {
        return await register(missing, options);
      } catch (error) {
        window.ownedWorkerUnavailable = true;
        throw error;
      }
    };
    window.ownedConnectivity = [];
    for (const type of ['offline', 'online']) addEventListener(type, event => {
      window.ownedConnectivity.push({type, trusted: event.isTrusted});
    });
  }, skew);
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  page.on('pageerror', error => errors.push(String(error)));
  return {context, page};
}

async function start(page, base, login, password) {
  const actor = await launchOwnedNativeParticipant(page, base, login, password, booklet);
  await page.waitForURL(new RegExp('/native-test/' + actor.id + '/u/1(?:[?]|$)'));
  const player = page.frameLocator('iframe.unitHost');
  await player.locator('body[data-started=true]').waitFor();
  await page.waitForFunction(() => window.ownedWorkerUnavailable === true);
  assert.deepEqual(await page.evaluate(async () => ({
    controller: Boolean(navigator.serviceWorker.controller), registered: (await navigator.serviceWorker.getRegistrations()).length
  })), {controller: false, registered: 0});
  return {...actor, player, bookmark: page.url()};
}

function connectivity(page, online, count) {
  return page.waitForFunction(({online, count}) => navigator.onLine === online &&
    window.ownedConnectivity.filter(event => event.trusted && event.type === (online ? 'online' : 'offline')).length === count,
  {online, count});
}

function journalEntry(page, testId, id) {
  return page.waitForFunction(({testId, id, journalPrefix}) => {
    for (const key of Object.keys(localStorage)) {
      if (!key.startsWith(journalPrefix)) continue;
      const document = JSON.parse(localStorage.getItem(key));
      const entry = document.testId === testId && document.entries.find(row => row.id === id);
      if (entry) return {entry, key};
    }
    return false;
  }, {testId, id, journalPrefix}).then(handle => handle.jsonValue());
}

async function exercise({browser, base, password, sqliteFile, foreign, width, skew, login, errors, output}) {
  const {context, page} = await foregroundPage(browser, width, skew, errors);
  let releaseHeld;
  const gate = new Promise(release => { releaseHeld = release; });
  try {
    const actor = await start(page, base, login, password);
    const originalIdentity = identity(sqliteFile, actor.id);
    assert.notEqual(actor.id, foreign.id);
    assert.notEqual(originalIdentity.participantSessionId, foreign.participantSessionId);
    assert.notEqual(originalIdentity.testRunId, foreign.testRunId);
    const primaryPath = unitPath(actor.id);
    const secondaryPath = unitPath(actor.id, secondaryUnit);
    const secondaryRead = primaryPath + '/alias/' + secondaryUnit;
    await nativeResponse(base, actor, unitPath(foreign.id), 403);
    await nativeResponse(base, foreign, primaryPath, 403);
    await nativeResponse(base, foreign, primaryPath + '/response', 403, 'PUT',
      {timeStamp: Date.now(), dataParts: {answer: 'Fremder Schreibversuch'}, originalUnitId: unit, responseType});

    // Original orders each data part by its captured timestamp. Advance a
    // separate part on the server while a slow device has an answer to save.
    let serverClock;
    if (skew) {
      serverClock = Date.now();
      await nativeResponse(base, actor, primaryPath + '/state', 200, 'PATCH', {newState: [], originalUnitId: unit});
      await nativeResponse(base, actor, primaryPath + '/response', 201, 'PUT',
        {timeStamp: serverClock, dataParts: {clockControl: 'Zeitstempel vom Server'}, originalUnitId: unit, responseType});
      assert.ok(await page.evaluate(() => Date.now()) < serverClock);
    }

    const answer = 'Eigene Antwort ' + width + '/' + skew + '\n ä🙂 Leerraum  ';
    const input = actor.player.locator('#answer');
    const responseUrl = base + primaryPath + '/response';
    const attempts = [];
    let phase = 'offline';
    await page.route(responseUrl, async route => {
      const request = route.request();
      if (request.method() !== 'PUT' || request.postDataJSON()?.dataParts?.answer !== answer) {
        await route.continue();
        return;
      }
      attempts.push({phase, request});
      if (phase === 'hold') {
        phase = 'held';
        await gate;
        await route.abort('failed');
      } else if (phase === 'accept') {
        await route.continue();
      } else {
        await route.abort('internetdisconnected');
      }
    });
    const firstFailure = page.waitForEvent('requestfailed', {predicate: request =>
      request.url() === responseUrl && request.method() === 'PUT' && request.postDataJSON()?.dataParts?.answer === answer});
    void firstFailure.catch(() => {});
    await context.setOffline(true);
    await connectivity(page, false, 1);
    await input.fill(answer);
    assert.equal(await input.evaluate(() => window.ownedTrustedInput), true);
    const failed = await firstFailure;
    const deliveryId = await failed.headerValue('x-native-delivery-id');
    assert.match(deliveryId ?? '', /^[0-9a-f-]{36}$/u);
    assert.equal(await failed.headerValue('authtoken'), actor.token);
    const failedBody = failed.postData();
    const data = JSON.parse(failedBody);
    assert.ok(Number.isSafeInteger(data.timeStamp));
    assert.deepEqual(data, {timeStamp: data.timeStamp, dataParts: {answer}, originalUnitId: unit, responseType});
    const captured = await journalEntry(page, actor.id, deliveryId);
    assert.equal(captured.entry.phase, 'ready');
    assert.equal(captured.entry.payload, failedBody);
    assert.equal(captured.entry.unitAlias, unit);
    assert.equal(captured.entry.originalUnitId, unit);
    if (skew) assert.ok(data.timeStamp < serverClock);
    const during = await nativeResponse(base, actor, primaryPath, 200);
    assert.equal(during.dataParts.answer, undefined);

    phase = 'hold';
    await context.setOffline(false);
    await connectivity(page, true, 1);
    await page.waitForFunction(() => window.ownedConnectivity.length === 2);
    // The test route records the actual in-flight request before awaiting the
    // gate. It cannot settle while the second real connectivity cycle runs.
    const holding = async () => {
      const deadline = Date.now() + 5000;
      while (!attempts.some(attempt => attempt.phase === 'hold') && Date.now() < deadline) {
        await new Promise(resolve => setTimeout(resolve, 10));
      }
      return attempts.find(attempt => attempt.phase === 'hold')?.request;
    };
    const held = await holding();
    assert.ok(held, 'The same foreground delivery must be in flight after reconnect');
    assert.equal(await held.headerValue('x-native-delivery-id'), deliveryId);
    assert.equal(held.postData(), failedBody);

    // Independent durable entry in the same actual owned journal. Native Unit
    // data parts are UTF-8 strings, so represent NUL inside its JSON payload.
    const anotherAnswer = JSON.stringify('Zweite Antwort ' + width + '/' + skew + '\n ä🙂\u0000 Leerraum  ');
    const secondary = {...captured.entry, id: randomUUID(), unitAlias: secondaryUnit,
      payload: JSON.stringify({...data, dataParts: {answer: anotherAnswer}})};
    await page.evaluate(({key, deliveryId, secondary}) => {
      const journal = JSON.parse(localStorage.getItem(key));
      if (!journal?.entries.some(row => row.id === deliveryId)) throw Error('Expected the original durable delivery');
      journal.entries.push(secondary);
      localStorage.setItem(key, JSON.stringify(journal));
    }, {key: captured.key, deliveryId, secondary});
    const secondSaved = nativeBrowserReply(page, 'PUT', secondaryPath + '/response', 201);
    await context.setOffline(true);
    await connectivity(page, false, 2);
    await context.setOffline(false);
    await connectivity(page, true, 2);
    const pending = await journalEntry(page, actor.id, deliveryId);
    assert.deepEqual(pending, captured);
    const saved = nativeBrowserReply(page, 'PUT', primaryPath + '/response', 201);
    phase = 'accept';
    releaseHeld();
    const primaryReceipt = await saved;
    const secondReceipt = await secondSaved;
    for (const [receipt, id, bytes] of [[primaryReceipt, deliveryId, failedBody], [secondReceipt, secondary.id, secondary.payload]]) {
      assert.equal(await receipt.request().headerValue('authtoken'), actor.token);
      assert.equal(await receipt.request().headerValue('x-native-delivery-id'), id);
      assert.equal(receipt.request().postData(), bytes);
    }
    await page.waitForFunction(({testId, ids, journalPrefix}) => Object.keys(localStorage)
      .filter(key => key.startsWith(journalPrefix)).map(key => JSON.parse(localStorage.getItem(key)))
      .every(document => document.testId !== testId || !document.entries.some(entry => ids.includes(entry.id))),
    {testId: actor.id, ids: [deliveryId, secondary.id], journalPrefix});
    assert.ok(attempts.length >= 3);
    for (const {request} of attempts) {
      assert.equal(await request.headerValue('x-native-delivery-id'), deliveryId);
      assert.equal(request.postData(), failedBody);
    }

    const persistedPrimary = await nativeResponse(base, actor, primaryPath, 200);
    const persistedSecondary = await nativeResponse(base, actor, secondaryRead, 200);
    assert.equal(persistedPrimary.dataParts.answer, answer);
    assert.equal(persistedSecondary.dataParts.answer, anotherAnswer);
    assert.equal(persistedPrimary.nativeClocks.partClocks.answer, data.timeStamp);
    if (skew) {
      assert.equal(persistedPrimary.dataParts.clockControl, 'Zeitstempel vom Server');
      assert.equal(persistedPrimary.nativeClocks.partClocks.clockControl, serverClock);
      await nativeResponse(base, actor, primaryPath + '/response', 201, 'PUT',
        {timeStamp: data.timeStamp, dataParts: {clockControl: 'Ältere Änderung'}, originalUnitId: unit, responseType});
      const afterStaleWrite = await nativeResponse(base, actor, primaryPath, 200);
      assert.deepEqual(afterStaleWrite.dataParts, persistedPrimary.dataParts);
      assert.deepEqual(afterStaleWrite.nativeClocks.partClocks, persistedPrimary.nativeClocks.partClocks);
    }
    await page.unrouteAll({behavior: 'wait'});
    const restored = nativeBrowserReply(page, 'GET', '/test/' + actor.id, 200);
    await page.reload();
    assert.equal(await (await restored).request().headerValue('authtoken'), actor.token);
    await page.waitForURL(actor.bookmark);
    await actor.player.locator('body[data-started=true]').waitFor();
    assert.equal(await input.inputValue(), answer);
    assert.deepEqual(identity(sqliteFile, actor.id), originalIdentity);
    assert.equal((await nativeResponse(base, actor, secondaryRead, 200)).dataParts.answer, anotherAnswer);
    console.log('native_save_retry=' + width + ':skew-' + skew + ':same-delivery:same-session-run:exact-answers');
    return {width, skew, nativeId: actor.id, ...originalIdentity, serverClock, successfulExactRetries: 2,
      trustedInput: true, trustedConnectivity: true, serviceWorkerBlocked: true, foreignReadWriteDenied: true,
      primaryRestored: true, secondaryPersisted: true};
  } catch (error) {
    await page.screenshot({path: join(output, 'failure.png')}).catch(() => undefined);
    throw error;
  } finally {
    releaseHeld();
    await context.close();
  }
}

await withOwnedNativeParticipantBrowser({scenario: 'native-participant-save-retry', seed,
  async run({browser, base, password, output, sqliteFile}) {
    const evidence = [];
    const errors = [];
    const artifactRoot = process.env.UI_SMOKE_ARTIFACT_DIR ? dirname(output) : output;
    const {context, page} = await foregroundPage(browser, 1280, 0, errors);
    try {
      const foreign = await start(page, base, 'foreign', password);
      Object.assign(foreign, identity(sqliteFile, foreign.id));
      const foreignPath = unitPath(foreign.id);
      const initial = nativeBrowserReply(page, 'PUT', foreignPath + '/response', 201);
      const progress = page.waitForResponse(reply => new URL(reply.url()).pathname === foreignPath + '/state' &&
        reply.request().method() === 'PATCH' && reply.status() === 200 &&
        reply.request().postDataJSON()?.newState?.some(row => row.key === 'RESPONSE_PROGRESS' && row.content === 'complete'));
      void progress.catch(() => {});
      await foreign.player.locator('#answer').fill('Antwort der anderen Person');
      await initial;
      await progress;
      await context.close();
      const foreignTestPath = '/test/' + foreign.id;
      const foreignTest = await nativeResponse(base, foreign, foreignTestPath, 200);
      const before = await nativeResponse(base, foreign, foreignPath, 200);
      for (const scenario of cases) {
        evidence.push(await exercise({browser, base, password, sqliteFile, foreign, errors, output: artifactRoot, ...scenario}));
      }
      assert.deepEqual(await nativeResponse(base, foreign, foreignTestPath, 200), foreignTest);
      assert.deepEqual(await nativeResponse(base, foreign, foreignPath, 200), before);
      assert.deepEqual(identity(sqliteFile, foreign.id),
        {testRunId: foreign.testRunId, participantSessionId: foreign.participantSessionId});
      assert.deepEqual(errors, []);
      assert.equal(evidence.length, 4);
      await writeFile(join(output, 'evidence.json'), JSON.stringify({browser: browser.version(), evidence, errors, foreignUnchanged: true}, null, 2) + '\n');
      console.log('native_save_retry=4:passed; foreign_session_run=unchanged');
    } catch (error) {
      await writeFile(join(artifactRoot, 'failure.json'), JSON.stringify({error: String(error), evidence, errors}, null, 2) + '\n');
      throw error;
    } finally {await context.close();}
  }
});
