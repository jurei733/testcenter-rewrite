import assert from 'node:assert/strict';
import {on} from 'node:events';
import {parseArgs} from 'node:util';
import {checkStoredResponse, checkReopenedPlayer} from './native-answer-snapshot.mjs';
import {writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {
  launchOwnedNativeParticipant, nativeBrowserReply, nativeFixtureXml, withOwnedNativeParticipantBrowser
} from './native-participant-browser-fixture.mjs';
import {publishOriginalSample, similarBooklet, tenantKey, workspaceKey} from './original-sample-fixture.mjs';
import {checkAnswer, confirmedRows} from './native-answer-export.mjs';

const standardModes = ['visible', 'return', 'confirmed', 'unsent', 'sent', 'untouched'];
const group = 'OWNED.EXPORT';
const booklet = similarBooklet.bookletKey;
const [first, second] = similarBooklet.unitKeys;
const user = mode => 'export-' + mode;
const field = 'input[name="required-text-field"]';

async function seed({services, password}) {
  const put = await publishOriginalSample(services, similarBooklet);
  const roster = modes.map(mode =>
    '<Login name="' + user(mode) + '" pw="' + password + '" mode="run-hot-return">' +
    '<Booklet>' + booklet + '</Booklet></Login>').join('');
  await put('Testtakers.xml', nativeFixtureXml('Testtakers', 'testcenter-testtaker-xml/18.0',
    '<Metadata/><Group id="' + group + '" label="Export">' + roster + '</Group>'));
  const signIn = async (username, pw) => (await services.adminAuth.signIn({username, password: pw})).adminSession.token;
  await services.adminAuth.bootstrapAdminUser({username: 'export-root', password});
  const username = 'export-reader';
  const initial = password + '!';
  await services.adminDirectory.createAdminUser({
    sessionToken: await signIn('export-root', password), username, password: initial,
    roleAssignments: [{role: 'workspace_admin', tenantKey, workspaceKey, accessMode: 'read_only'}]
  });
  await services.adminAuth.changeOwnPassword({sessionToken: await signIn(username, initial), password});
  const token = await signIn(username, password);
  const {workspaceId} = await services.originalWorkspaceAdministration.context({tenantKey, workspaceKey, token});
  return {token, workspaceId};
}

function observe(page) {
  const requests = new Map();
  page.on('request', request => {
    const path = new URL(request.url()).pathname;
    const match = path.match(/^\/test\/\d+\/unit\/([^/]+)\/(response|state)$/);
    if (!match || !['PUT', 'PATCH'].includes(request.method())) return;
    const [, unit, kind] = match;
    const body = request.postData() ?? '';
    const revision = body.includes('changed-') ? 'changed' : body.includes('initial-') ? 'initial' : 'automatic';
    requests.set(request, {unit, kind, revision, sent: true});
  });
  page.on('response', response => {
    const event = requests.get(response.request());
    if (event) event.status = response.status();
  });
  return requests;
}

async function editAndConfirm(page, input, path, value) {
  const [response] = await Promise.all([
    page.waitForResponse(item => new URL(item.url()).pathname === path + '/response' &&
      item.request().method() === 'PUT' && item.request().postData()?.includes(value)),
    (async () => {
      await input.fill(value);
      await input.press('Tab');
    })()
  ]);
  assert.equal(response.status(), 201);
  assert.equal(await response.finished(), null);
}

async function sendWithoutConfirmation(server, input, path, value, observeRetry) {
  const messages = on(server, 'message', {signal: AbortSignal.timeout(20000)});
  server.send({nativeStallAnswer: path, observeRetry});
  for await (const [message] of messages) {
    if (message.nativeAnswerReady === path) {
      await input.fill(value);
      await input.press('Tab');
    }
    if (message.nativeAnswerReceived === path) return;
  }
  assert.fail('The server did not receive the changed answer.');
}

async function closeAndVerifyRetry(context, server, path) {
  const events = on(server, 'message', {signal: AbortSignal.timeout(20000)});
  try {
    await context.close();
    for await (const [message] of events) {
      if (message.nativeAnswerRetried !== path) continue;
      assert.equal(message.status, 201);
      return;
    }
    assert.fail('The server did not finish the retry while closing the page.');
  } finally {
    await events.return();
  }
}

async function drainUnitWrites(server, tag, quietMs = 0) {
  const events = on(server, 'message', {signal: AbortSignal.timeout(20000)});
  server.send({nativeDrainUnits: tag, quietMs});
  for await (const [message] of events) {
    if (message.nativeUnitDrained === tag) return message.unitSequence;
  }
  assert.fail('Cannot compare exports until the closed tab’s writes have completed.');
}

async function closeAt({browser, base, password, server}, mode) {
  const context = await browser.newContext({locale: 'de-DE', viewport: {width: 1366, height: 900}});
  const page = await context.newPage();
  const events = observe(page);
  const by = name => page.locator('[data-cy="' + name + '"]');
  const frame = page.frameLocator('iframe.unitHost');
  const input = frame.locator(field);
  const initial = 'initial-' + mode;
  const changed = 'changed-' + mode;
  let retryPath;
  try {
    const {id} = await launchOwnedNativeParticipant(page, base, user(mode), password, booklet);
    const path = '/test/' + id + '/unit/';
    await frame.locator('[data-cy=legend-about]').waitFor();
    await by('page-navigation-forward').click();
    await input.waitFor();
    if (mode !== 'untouched') await editAndConfirm(page, input, path + first, initial);
    if (mode === 'sent' || mode === 'retry') {
      const route = path + first + '/response';
      await sendWithoutConfirmation(server, input, route, changed, mode === 'retry');
      // The first attempt is in flight. Prevent a final WebKit retry from
      // turning the interrupted-write case into a successful save.
      if (mode === 'retry') retryPath = route;
      else if (browser.browserType().name() === 'webkit') await context.setOffline(true);
    } else if (mode === 'unsent') {
      // WebKit can submit a final blur event while closing the page, after
      // Playwright's request observer has already retired. Cut its transport
      // before the edit so this case really stops before dispatch.
      if (browser.browserType().name() === 'webkit') await context.setOffline(true);
      await input.fill(changed);
      assert.equal(await input.inputValue(), changed);
    } else {
      const confirmed = mode === 'confirmed';
      if (confirmed) await editAndConfirm(page, input, path + first, changed);
      const automatic = confirmed ? [
        nativeBrowserReply(page, 'PATCH', path + second + '/state', 200),
        nativeBrowserReply(page, 'PUT', path + second + '/response', 201)
      ] : [];
      await by('unit-navigation-forward').click();
      await frame.locator('input[name="var1"]').waitFor({state: 'visible'});
      if (confirmed) {
        for (const response of await Promise.all(automatic)) assert.equal(await response.finished(), null);
      }
      if (mode === 'return' || confirmed) {
        await by('unit-navigation-backward').click();
        await input.waitFor({state: 'attached'});
        assert.equal(await input.inputValue(), confirmed ? changed : initial);
      }
    }
    const journal = await page.evaluate(id => Object.keys(localStorage)
      .filter(key => key.startsWith('testcenter-native-unit-journal:v1:'))
      .map(key => JSON.parse(localStorage.getItem(key)))
      .filter(record => record.testId === id)
      .flatMap(record => record.entries.filter(entry => entry.kind === 'response').map(entry => ({
        unit: entry.unitAlias, phase: entry.phase,
        revision: entry.payload.includes('changed-') ? 'changed' : entry.payload.includes('initial-') ? 'initial' : 'automatic'
      }))), id);
    const expected = mode === 'untouched' ? null : mode === 'confirmed' || retryPath ? changed : initial;
    return {id, events, journal, expected};
  } finally {
    if (retryPath) await closeAndVerifyRetry(context, server, retryPath);
    else await context.close();
  }
}

async function verify(mode, fixture, admin) {
  const {browser, base, password, read} = fixture;
  const {id, events, journal, expected} = await closeAt(fixture, mode);
  const heldAtServer = mode === 'sent' || mode === 'retry';
  if (heldAtServer) assert.ok(journal.some(item => item.unit === first && item.revision === 'changed'));
  const writes = [...events.values()];
  if (mode === 'unsent') assert.ok(!writes.some(event => event.revision === 'changed'));
  if (heldAtServer) {
    const changes = writes.filter(event => event.unit === first && event.kind === 'response' && event.revision === 'changed');
    assert.equal(changes.length, 1);
    assert.equal(changes[0].status, undefined);
  }
  if (expected) assert.ok(writes.some(event => event.unit === first && event.kind === 'response' &&
    event.status === 201 && event.revision === (mode === 'confirmed' ? 'changed' : 'initial')));
  // Two exports are two transactions. Compare the same snapshot and fail if another write races them.
  // WebKit can deliver a burst of writes from the old tab more than a second
  // after context.close() resolves. Require silence after the last handler.
  const quietMs = browser.browserType().name() === 'webkit' ? 2000 : 300;
  const sequence = await drainUnitWrites(fixture.server, mode + '-before', quietMs);
  const result = await confirmedRows({base, group, ...admin});
  assert.equal(await drainUnitWrites(fixture.server, mode + '-after'), sequence, 'Unit changed during export');
  const own = [...result].filter(([, row]) => row.loginname === user(mode));
  assert.ok(own.every(([, row]) => row.bookletname === booklet && [first, second].includes(row.unitname)));
  const units = new Map(own.map(([, row]) => [row.unitname, row]));
  assert.equal(units.size, own.length);
  for (const {unit, kind, status} of writes) {
    if (kind === 'state' && status === 200) assert.ok(units.get(unit)?.laststate, unit);
    if (kind === 'response' && status === 201) assert.ok(units.get(unit)?.responses.length, unit);
  }
  if (mode === 'confirmed') {
    for (const [kind, status] of [['state', 200], ['response', 201]]) {
      assert.ok(writes.some(event => event.unit === second && event.kind === kind && event.status === status));
    }
  }
  const parts = expected && checkAnswer(units.get(first), expected);
  if (!expected) {
    for (const [, row] of own) assert.ok(!row.responses.some(part => part.content?.includes('VALUE_CHANGED')));
  }

  const firstStored = await checkStoredResponse(fixture, id, first, units.get(first), expected);
  await checkStoredResponse(fixture, id, second, units.get(second), null);
  assert.equal(await drainUnitWrites(fixture.server, mode + '-stored'), sequence, 'Unit changed during storage check');

  // Read the same test through a fresh login, without the previous browser's local journal.
  const page = await browser.newPage();
  try {
    const entry = await launchOwnedNativeParticipant(page, base, user(mode), password, booklet);
    assert.equal(entry.id, id);
    if (mode === 'return' || mode === 'confirmed') {
      const current = await read('/test/' + id, entry.token);
      assert.equal(current.laststate.CURRENT_UNIT_ID, first, 'Reopen at last visible Unit after immediate close');
    }
    const saved = await read('/test/' + id + '/unit/' + first, entry.token);
    if (expected) assert.deepEqual(saved.dataParts, parts);
    else assert.ok(!saved.dataParts?.answers?.includes('VALUE_CHANGED'));
    await checkReopenedPlayer(page, field, expected);
  } finally {
    await page.close();
  }
  return {mode, journal, expected, firstStored, quietMs, sequence, databaseChecked: true,
    reopenedPlayerChecked: true, secondVisible: !heldAtServer && mode !== 'unsent',
    heldAtServer, retryCompletedAtServer: mode === 'retry', writes, rows: own.map(([key, row]) =>
    ({key, unit: row.unitname, state: Boolean(row.laststate), parts: row.responses.map(part => part.id)}))};
}

const {values} = parseArgs({options: {
  'retry-on-close': {type: 'boolean'}, matrix: {type: 'boolean'}, browser: {type: 'string'}, store: {type: 'string'}, profile: {type: 'string'}
}});
const retry = values['retry-on-close'];
assert.ok(!retry || values.browser === 'webkit', 'Use --browser webkit for the online retry check.');
const modes = retry ? ['retry'] : standardModes;
const browsers = ['chromium', 'firefox', 'webkit'];
const stores = ['sqlite', 'postgres'];
const profiles = ['19.0', '19.2'];
assert.ok(!values.matrix || Object.keys(values).length === 1, 'Run the full matrix or select a specific combination');
const selected = (list, key) => {
  const value = values[key];
  if (value !== undefined) assert.ok(list.includes(value), 'Unsupported ' + key);
  return value ? [value] : values.matrix || key === 'profile' ? list : [list[0]];
};
const selectedStores = selected(stores, 'store');
if (selectedStores.includes('postgres')) {
  assert.ok(process.env.FIRST_SLICE_POSTGRES_URL, 'Set FIRST_SLICE_POSTGRES_URL to a disposable database');
}

async function runCombination(browserName, store, originalUiVersion) {
  const suffix = Object.keys(values).length ? '-' + browserName + '-' + store : '';
  let admin;
  await withOwnedNativeParticipantBrowser({
    scenario: 'native-answer-export-' + originalUiVersion + suffix + (retry ? '-retry' : ''),
    browserName, originalUiVersion,
    postgresUrl: store === 'postgres' ? process.env.FIRST_SLICE_POSTGRES_URL : undefined,
    nativeWebSocket: true,
    async seed(input) { admin = await seed(input); },
    async run(options) {
      assert.equal(options.storageKind, store);
      const results = [];
      for (const mode of modes) {
        const observed = await verify(mode, options, admin);
        results.push(observed);
        console.log('native_answer_export=' + originalUiVersion + suffix + '-' + mode + ':passed');
      }
      const evidence = {originalUiVersion, browserName, browserVersion: options.browser.version(), store, results};
      await writeFile(join(options.output, 'result.json'), JSON.stringify(evidence, null, 2) + '\n');
    }
  });
}

for (const browser of selected(browsers, 'browser')) {
  for (const store of selectedStores) {
    for (const profile of selected(profiles, 'profile')) await runCombination(browser, store, profile);
  }
}
