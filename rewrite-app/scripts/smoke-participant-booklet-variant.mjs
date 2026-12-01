import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { access, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { chromium } from 'playwright';
import { readNativeSmokeResponse, stopNativeSmokeServer } from './native-monitor-smoke-io.mjs';
import { raceWithSmokeDeadline } from './smoke-deadline.mjs';

const frontend = resolve(process.env.UI_SMOKE_FRONTEND_ROOT || '.');
await access(join(frontend, 'dist/apps/web/browser/index.html'));
const scratch = await mkdtemp(join(tmpdir(), 'testcenter-native-variant-'));
const artifacts = resolve(process.env.UI_SMOKE_ARTIFACT_DIR || scratch, 'native-participant-variant');
await mkdir(artifacts, { recursive: true });
console.log('owned_artifacts=' + artifacts);

const server = spawn(process.execPath, ['--input-type=module', '-e', `
  import {createProductionApiServer} from ${JSON.stringify(new URL('../apps/api/dist/apps/api/src/index.js', import.meta.url).href)};
  import {bindNativeSmokeServerOwner} from ${JSON.stringify(new URL('./native-monitor-smoke-io.mjs', import.meta.url).href)};
  const server = await createProductionApiServer();
  bindNativeSmokeServerOwner(server);
  server.listen(0, '127.0.0.1', () => process.send({port:server.address().port}));
`], { cwd: frontend, env: {
  ...process.env, FIRST_SLICE_STORE: 'sqlite', FIRST_SLICE_SQLITE_FILE: join(scratch, 'store.sqlite'),
  FIRST_SLICE_BOOTSTRAP_DEMO: 'true', FIRST_SLICE_OPERATOR_AUTH_REQUIRED: 'true',
  FIRST_SLICE_PROOF_OF_WORK_SCOPES: '', REQUIRE_LOGIN_PASSWORD: 'false',
  FIRST_SLICE_XML_SCHEMA_PROFILE: 'original-19', FIRST_SLICE_XML_SCHEMA_DOWNLOAD: 'false',
  FIRST_SLICE_XML_SCHEMA_CACHE: process.env.FIRST_SLICE_XML_SCHEMA_CACHE || join(frontend, '.data/original-xml-schemas')
}, stdio: ['ignore', 'ignore', 'inherit', 'ipc'] });

const booklet = 'OWNED.VARIANT';
const entryBooklet = 'OWNED.ENTRY';
const unit = 'OWNED.VARIANT.UNIT';
const alias = 'answer-unit';
const modes = ['run-demo', 'run-review', 'run-simulation'];
const advanced = booklet + '#level:advanced';
const beginner = booklet + '#level:beginner';
const locker = page => page.locator('.unit-lock-code');
const answer = page => page.frameLocator('iframe').getByRole('textbox', { name: 'Owned answer', exact: true });
const sessionKey = 'testcenter-native-monitor-session';
const evidence = [];
const errors = [];
let browser, base, operatorToken;

const pathOf = message => new URL(message.url()).pathname;
function responseFor(page, method, path, filter = () => true) {
  const pending = page.waitForResponse(response => response.request().method() === method &&
    (typeof path === 'string' ? pathOf(response) === path : path.test(pathOf(response))) && filter(response));
  void pending.catch(() => {});
  return pending;
}
const exactRoute = id => new RegExp('/app/native-test/' + id + '/u/1(?:[?#]|$)');
const card = (page, name) => page.locator('[data-cy="booklet-' + name + '"]');

async function api(method, path, body, { token, status = 200, operator = false } = {}) {
  const response = await readNativeSmokeResponse(base + path, { method, headers: {
    ...(token ? { AuthToken: token } : {}), ...(operator && operatorToken ? { Authorization: 'Bearer ' + operatorToken } : {}),
    ...(body === undefined ? {} : { 'Content-Type': 'application/json' })
  }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  assert.equal(response.status, status, method + ' ' + path + ' returned ' + response.status +
    (response.ok ? '' : ' ' + response.text));
  return response.text;
}

function xml(type, body) {
  const schema = { Unit: 'unit-xml/17.6', Booklet: 'testcenter-booklet-xml/18.0', Testtakers: 'testcenter-testtaker-xml/18.0' }[type];
  return '<' + type + ' xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" ' +
    'xsi:noNamespaceSchemaLocation="https://w3id.org/iqb/spec/' + schema + '">' + body + '</' + type + '>';
}

async function seed() {
  const create = (path, body) => api('POST', path, body, { operator: true, status: 201 });
  operatorToken = JSON.parse(await api('POST', '/api/v1/admin/auth/sign-in', {
    username: 'demo-admin', password: 'demo-admin-password'
  })).sessionToken;
  const tenant = '/api/v1/tenants/demo-tenant/workspaces';
  await create(tenant, { workspaceKey: 'owned-native-variant', displayName: 'Owned native variants' });
  const workspace = tenant + '/owned-native-variant';
  const upload = async (fileName, sourceDocument, mediaType = 'application/xml') => {
    const { importJob } = JSON.parse(await create(workspace + '/files', { fileName, sourceDocument, mediaType }));
    assert.notEqual(importJob?.status, 'failed', fileName + ': ' + JSON.stringify(importJob?.diagnostics));
  };
  const metadata = {
    $schema: 'https://raw.githubusercontent.com/verona-interfaces/metadata/master/verona-module-metadata.json',
    id: 'owned-variant-player', version: '1.0.0', specVersion: '6.0', metadataVersion: '2.0',
    type: 'player', name: [{ lang: 'de', value: 'Own variant Player' }],
    description: [{ lang: 'de', value: 'Owned fixture' }]
  };
  await upload('owned-variant-player-1.0.html', `<!doctype html><script type="application/ld+json">${JSON.stringify(metadata)}</script>
    <body><label>Owned answer <input disabled></label><label>Owned local draft <input></label><script>
    const answer=document.querySelector('input');let sessionId;
    addEventListener('message',e=>{
      if(e.source!==parent||e.data?.type!=='vopStartCommand')return;
      sessionId=e.data.sessionId;
      answer.value=e.data.unitState?.dataParts?.owned??'';
      answer.disabled=false;
      document.body.dataset.started='true';
    });
    answer.addEventListener('input',()=>parent.postMessage({type:'vopStateChangedNotification',sessionId,
      unitState:{dataParts:{owned:answer.value},presentationProgress:'complete',responseProgress:'some'}},'*'));
    parent.postMessage({type:'vopReadyNotification',metadata:{specVersion:'6.0'}},'*');
    </script>`, 'text/html');
  await upload('VariantUnit.xml', xml('Unit', '<Metadata><Id>' + unit + '</Id><Label>Owned variant unit</Label></Metadata>' +
    '<Definition player="owned-variant-player@1.0.0">Owned definition</Definition>' +
    '<BaseVariables><Variable id="value" type="integer"/></BaseVariables>'));
  const unitNode = '<Unit id="' + unit + '" alias="' + alias + '" label="Owned answer"/>';
  await upload('Variants.xml', xml('Booklet', '<Metadata><Id>' + booklet + '</Id><Label>Owned variants</Label></Metadata>' +
    '<BookletConfig><Config key="browserBehaviour">preventNav</Config><Config key="toolbar_show_reload_button">TRUE</Config></BookletConfig>' +
    '<States><State id="level" label="Level"><Option id="advanced" label="Advanced">' +
    '<If><Value of="value" from="answer-unit" /><Is greaterThan="1" /></If></Option>' +
    '<Option id="beginner" label="Beginner"/></State></States><Units>' + unitNode + '</Units>'));
  await upload('Entry.xml', xml('Booklet', '<Metadata><Id>' + entryBooklet + '</Id><Label>Owned transient entry</Label></Metadata>' +
    '<BookletConfig><Config key="toolbar_show_time_left">TRUE</Config></BookletConfig>' +
    '<Units><Testlet id="entry-block"><Restrictions><CodeToEnter code="ENTRY-CODE">Owned code</CodeToEnter>' +
    '<TimeMax minutes="5" leave="allowed"/></Restrictions>' + unitNode + '</Testlet></Units>'));
  const assignment = state => '<Booklet' + (state ? ' state="level:' + state + '"' : '') + '>' +
    (state ? booklet : entryBooklet) + '</Booklet>';
  const rosterText = xml('Testtakers', '<Metadata/><Group id="OWNED.VARIANTS" label="Owned variants">' +
    '<Login mode="run-hot-return" name="owned-variants">' + assignment('advanced') + assignment('beginner') + '</Login>' +
    '<Login mode="monitor-group" name="owned-variant-monitor"/>' +
    '<Login mode="run-hot-return" name="owned-other-actor">' + assignment('advanced') + '</Login>' +
    modes.map(mode => '<Login mode="' + mode + '" name="owned-' + mode + '">' + assignment('') + '</Login>').join('') +
    '</Group>');
  await create(workspace + '/participant-roster', { rosterText });
}

async function withPage(run) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  page.setDefaultTimeout(20_000);
  page.on('pageerror', error => errors.push(error.message));
  const wire = [];
  page.on('response', response => {
    if (pathOf(response).startsWith('/test/')) wire.push([response.request().method(), pathOf(response), response.status(),
      ...(pathOf(response).endsWith('/response') ? [response.request().postDataJSON()] : [])]);
  });
  try {
    await run(page);
  } catch (error) {
    await page.screenshot({ path: join(artifacts, 'failure.png'), fullPage: true }).catch(() => undefined);
    await writeFile(join(artifacts, 'partial-evidence.json'), JSON.stringify({ evidence, errors, wire, message: error.message }, null, 2));
    throw error;
  } finally {
    await context.close();
  }
}

async function signIn(page, name, path = '/app/native-start/login') {
  await page.goto(base + path);
  await page.locator('input[name=name]').fill(name);
  const signedIn = responseFor(page, 'PUT', '/session/login');
  await page.locator('[data-cy=login-user]').click();
  assert.equal((await signedIn).status(), 200);
  await page.waitForFunction(key => localStorage.getItem(key), sessionKey);
  return page.evaluate(key => localStorage.getItem(key), sessionKey);
}

async function open(page, action, assignment, expected = {}) {
  const creation = responseFor(page, 'PUT', '/test');
  const read = responseFor(page, 'GET', /^\/test\/[1-9]\d*$/);
  await action();
  const created = await creation;
  const id = (await created.text()).trim();
  assert.deepEqual(created.request().postDataJSON(), { bookletName: assignment });
  assert.equal(created.status(), 201, id);
  assert.match(id, /^[1-9]\d*$/);
  const opened = await read;
  assert.equal(pathOf(opened), '/test/' + id);
  assert.equal(opened.status(), 200);
  const test = await opened.json();
  assert.equal(String(test.mode).toLowerCase(), expected.mode || 'run-hot-return');
  assert.deepEqual(test.presetBookletStates, expected.states || []);
  if (expected.id !== undefined) assert.equal(id, expected.id);
  await page.waitForURL(exactRoute(id));
  return id;
}

async function inputValue(page, value) {
  const field = answer(page);
  await field.waitFor();
  await page.frameLocator('iframe').locator('body[data-started=true]').waitFor();
  assert.equal(await field.inputValue(), value);
}

function responsePath(id) {
  return '/test/' + id + '/unit/' + alias + '/response';
}

async function save(page, id, value) {
  const written = responseFor(page, 'PUT', responsePath(id), response =>
    response.request().postDataJSON()?.dataParts?.owned === value);
  await answer(page).fill(value);
  const reply = await written;
  assert.equal(reply.status(), 201, await reply.text());
}

async function leave(page) {
  await page.getByRole('link', { name: 'Gehe zur Startseite', exact: true }).click();
  await page.locator('[data-cy=dialog-confirm]').click();
  await page.waitForURL(/\/app\/native-start(?:[?#]|$)/);
  assert.equal(await page.locator('iframe').count(), 0);
}

async function reload(page, id, value) {
  const read = responseFor(page, 'GET', '/test/' + id);
  await page.reload({ waitUntil: 'domcontentloaded' });
  assert.equal((await read).status(), 200);
  await page.waitForURL(exactRoute(id));
  await inputValue(page, value);
}

try {
  const ready = new Promise((done, reject) => {
    server.once('error', reject);
    server.once('exit', code => reject(new Error('Owned native variant API exited (' + code + ').')));
    server.once('message', ({ port }) => done(port));
  });
  const port = await raceWithSmokeDeadline(ready, 20_000, () => { throw Error('Owned native variant API startup timed out.'); });
  base = 'http://127.0.0.1:' + port;
  await seed();
  const headful = /^(1|true|yes|on)$/i.test(process.env.UI_SMOKE_HEADFUL || '');
  browser = await chromium.launch({ headless: process.env.CI === 'true' && !headful,
    channel: process.env.UI_SMOKE_BROWSER_CHANNEL || undefined });

  await withPage(async page => {
    const token = await signIn(page, 'owned-variants');
    assert.notEqual(token, operatorToken);
    const select = (name, label = 'Starten') => () => card(page, name).getByRole('button', { name: label, exact: true }).click();
    const first = await open(page, select(advanced), advanced, { states: { level: 'advanced' } });
    const firstValue = 'Owned advanced answer ä/β';
    await inputValue(page, '');
    await save(page, first, firstValue);
    await leave(page);
    const second = await open(page, select(beginner), beginner, { states: { level: 'beginner' } });
    assert.notEqual(second, first);
    const secondValue = 'Independent beginner answer 漢字';
    await inputValue(page, '');
    await save(page, second, secondValue);
    await reload(page, second, secondValue);
    await leave(page);
    await open(page, select(advanced, 'Weiter'), advanced, { id: first, states: { level: 'advanced' } });
    await inputValue(page, firstValue);

    const selectedUrl = page.url();
    // Navigation guards must keep the original live player during genuine
    // popstate navigation. The synthetic entry supplies the history destination.
    const draft = page.frameLocator('iframe').getByRole('textbox', { name: 'Owned local draft', exact: true });
    await draft.fill('Still local ä/β');
    const outsidePath = '/app/native-start/login';
    await page.evaluate(path => {
      const current = location.href;
      window.variantPlayer = document.querySelector('iframe');
      history.pushState(history.state, '', path);
      history.pushState(history.state, '', current);
      window.variantHistory = [];
      addEventListener('popstate', () => window.variantHistory.push(location.pathname));
    }, outsidePath);
    await page.goBack();
    await page.waitForFunction(path => window.variantHistory.includes(path), outsidePath);
    await page.waitForURL(selectedUrl);
    await page.evaluate(path => history.pushState(history.state, '', path), outsidePath);
    await page.goBack();
    await page.waitForURL(selectedUrl);
    await page.goForward();
    await page.waitForFunction(path => window.variantHistory.filter(entry => entry === path).length === 2, outsidePath);
    await page.waitForURL(selectedUrl);
    assert.equal(await page.evaluate(() => window.variantPlayer === document.querySelector('iframe')), true);
    await inputValue(page, firstValue);
    assert.equal(await draft.inputValue(), 'Still local ä/β');
    await page.screenshot({ path: join(artifacts, 'native-protected-navigation.png') });

    // A competing accepted native response leaves the selected variant unchanged.
    const saveCompeting = async value => {
      await api('PUT', responsePath(second), { timeStamp: Date.now(), originalUnitId: unit, dataParts: { owned: value } },
        { token, status: 201 });
      const read = JSON.parse(await api('GET', '/test/' + second + '/unit/' + unit + '/alias/' + alias, undefined, { token }));
      assert.equal(read.dataParts.owned, value);
    };
    await saveCompeting('Newer background beginner answer');
    await reload(page, first, firstValue);
    const monitor = await browser.newPage();
    try {
      monitor.setDefaultTimeout(20_000);
      const monitorToken = await signIn(monitor, 'owned-variant-monitor', '/app/group-monitor/OWNED.VARIANTS');
      assert.notEqual(monitorToken, token);
      const command = async keyword => {
        const acknowledged = responseFor(page, 'PATCH', new RegExp('^/test/' + first + '/command/[1-9]\\d*/executed$'));
        await api('PUT', '/monitor/command', { keyword, arguments: [], timestamp: Math.floor(Date.now() / 1000),
          testIds: [first] }, { token: monitorToken, status: 201 });
        const receipt = await acknowledged;
        assert.equal(receipt.status(), 200);
        assert.deepEqual(receipt.request().postDataJSON(), {});
        return pathOf(receipt);
      };
      const paused = await command('pause');
      await page.getByText('Der Test wurde kurz angehalten.', { exact: true }).waitFor();
      assert.equal(await answer(page).isVisible(), false);
      await saveCompeting('Newer beginner answer while advanced paused');
      const resumed = await command('resume');
      assert.notEqual(paused, resumed);
      await inputValue(page, firstValue);
      await page.waitForURL(exactRoute(first));
      await saveCompeting('Newer beginner answer after advanced resumed');
      await inputValue(page, firstValue);
    } finally {
      await monitor.close();
    }

    await api('PATCH', '/test/' + second + '/lock', { timeStamp: Date.now(), message: 'Test completed' }, { token });
    await api('PUT', '/test', { bookletName: beginner }, { token, status: 423 });
    await reload(page, first, firstValue);
    await page.screenshot({ path: join(artifacts, 'native-selected-variant.png') });
    evidence.push({ test: 'variants', first, second, sameActor: true, presetStates: ['advanced', 'beginner'],
      playerRetainedOnHistory: true, selectedAnswerAfterCompetingWrite: true,
      scopedPauseResumeAcknowledged: true, otherCompletionDoesNotCloseSelected: true });

    const stranger = await browser.newPage();
    try {
      stranger.setDefaultTimeout(20_000);
      const actorRead = responseFor(stranger, 'PUT', '/test');
      const actorToken = await signIn(stranger, 'owned-other-actor');
      const created = await actorRead;
      assert.equal(created.status(), 201);
      const actorRun = (await created.text()).trim();
      assert.notEqual(actorRun, first);
      assert.notEqual(actorToken, token);
      await stranger.waitForURL(exactRoute(actorRun));
      await inputValue(stranger, '');
      await api('GET', '/test/' + first, undefined, { token: actorToken, status: 403 });
      await api('DELETE', '/session', undefined, { token: actorToken, status: 205 });
      await api('GET', '/test/' + actorRun, undefined, { token: actorToken, status: 403 });
      await inputValue(page, firstValue);
      evidence.push({ test: 'actor-boundary', actorRun, readSelectedDenied: true, retiredActorDenied: true });
    } finally {
      await stranger.close();
    }
  });

  for (const mode of modes) await withPage(async page => {
    const run = await open(page, async () => {
      await signIn(page, 'owned-' + mode);
      const entry = card(page, entryBooklet);
      const choice = await Promise.race([
        page.waitForURL(/\/app\/native-test\//).then(() => 'automatic'),
        entry.waitFor().then(() => 'card')
      ]);
      if (choice === 'card') await entry.getByRole('button', { name: 'Starten', exact: true }).click();
    }, entryBooklet, { mode });
    await locker(page).waitFor();
    await locker(page).locator('[data-cy=code-input]').fill('ENTRY-CODE');
    await locker(page).getByRole('button', { name: 'Weiter', exact: true }).click();
    await inputValue(page, '');
    const writes = [];
    page.on('request', request => {
      if (/^(PUT|PATCH)$/.test(request.method()) &&
          new RegExp('^/test/' + run + '/(?:state|unit/[^/]+/(?:state|response))$').test(pathOf(request))) {
        writes.push(pathOf(request));
      }
    });
    const value = 'Owned unsaved answer ä/β ' + mode;
    await answer(page).fill(value);
    await inputValue(page, value);
    await page.locator('[data-cy=time-value]').waitFor();
    const read = responseFor(page, 'GET', '/test/' + run);
    await page.reload({ waitUntil: 'domcontentloaded' });
    const reopened = await read;
    assert.equal(reopened.status(), 200);
    const restored = await reopened.json();
    assert.equal(String(restored.mode).toLowerCase(), mode);
    assert.deepEqual(restored.laststate, [], 'Transient mode must not reload durable Controller state.');
    await page.waitForURL(exactRoute(run));
    await locker(page).waitFor();
    assert.equal(await page.locator('[data-cy=time-value]').count(), 0);
    await locker(page).locator('[data-cy=code-input]').fill('ENTRY-CODE');
    await locker(page).getByRole('button', { name: 'Weiter', exact: true }).click();
    await inputValue(page, '');
    await page.locator('[data-cy=time-value]').waitFor();
    assert.deepEqual(writes, []);
    assert.equal(await page.evaluate(value => [localStorage, sessionStorage].some(storage =>
      Object.values(storage).some(item => item.includes(value))), value), false);
    await page.screenshot({ path: join(artifacts, mode + '.png') });
    evidence.push({ test: mode, run, codeRequiredAfterReload: true, responseWrites: writes.length, transientAnswerCleared: true });
  });

  assert.deepEqual(errors, []);
  await writeFile(join(artifacts, 'evidence.json'), JSON.stringify({ evidence, errors }, null, 2));
  console.log('native_participant_variant=passed ' + evidence.map(item => item.test).join(','));
} finally {
  await browser?.close();
  await stopNativeSmokeServer(server);
  if (process.env.UI_SMOKE_ARTIFACT_DIR) await rm(scratch, { recursive: true, force: true });
  console.log('owned_api=shutdown');
}
