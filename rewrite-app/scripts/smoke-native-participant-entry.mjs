import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {access, mkdir, mkdtemp, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {pathToFileURL} from 'node:url';
import {chromium} from 'playwright';
import {readNativeSmokeResponse, stopNativeSmokeServer} from './native-monitor-smoke-io.mjs';
import {createServerRequestFailureGate} from './server-request-failure-gate.mjs';
import {checkToolbarWidget, uploadToolbarWidget} from './native-toolbar-widget.mjs';
import {checkPlayerLoading} from './native-player-loading.mjs';

const app = resolve(process.env.UI_SMOKE_FRONTEND_ROOT || '.');
await access(join(app, 'dist/apps/web/browser/index.html'));
const scratch = await mkdtemp(join(tmpdir(), 'owned-native-entry-'));
const output = process.env.UI_SMOKE_ARTIFACT_DIR
  ? resolve(process.env.UI_SMOKE_ARTIFACT_DIR, 'native-participant-entry') : undefined;
if (output) await mkdir(output, {recursive: true});
const file = join(scratch, 'owned.sqlite');
const api = pathToFileURL(resolve('apps/api/dist/apps/api/src/index.js')).href;
const io = pathToFileURL(resolve('scripts/native-monitor-smoke-io.mjs')).href;
const gate = createServerRequestFailureGate();
const server = spawn(process.execPath, ['--input-type=module', '-e', `
  import {createProductionApiServer} from ${JSON.stringify(api)};
  import {bindNativeSmokeServerOwner} from ${JSON.stringify(io)};
  const server = await createProductionApiServer();
  bindNativeSmokeServerOwner(server);
  server.listen(0, '127.0.0.1', () => process.send(server.address().port));
`], {cwd: app, env: {...process.env, FIRST_SLICE_STORE: 'sqlite', FIRST_SLICE_SQLITE_FILE: file,
  FIRST_SLICE_BOOTSTRAP_DEMO: 'false', FIRST_SLICE_OPERATOR_AUTH_REQUIRED: 'true', REQUIRE_LOGIN_PASSWORD: 'false',
  FIRST_SLICE_XML_SCHEMA_PROFILE: 'original-19', FIRST_SLICE_PROOF_OF_WORK_SCOPES: 'participant',
  FIRST_SLICE_PROOF_OF_WORK_SECRET: randomBytes(32).toString('hex'), FIRST_SLICE_PROOF_OF_WORK_PREVIOUS_SECRET: '',
  FIRST_SLICE_PROOF_OF_WORK_MAX_NUMBER: '12', FIRST_SLICE_NATIVE_WEBSOCKET_ENABLED: 'false'},
stdio: ['ignore', 'pipe', 'pipe', 'ipc']});
gate.observeStream(server.stdout);
gate.observeStream(server.stderr);
const report = {passed: false, checks: [], browserErrors: [], requests: []};
let browser, page;
const mark = name => {
  report.checks.push(name);
  console.log('native_participant_entry=' + name + ':passed');
};
const cy = (target, key) => target.locator(`[data-cy="${key}"]`);
const answer = target => target.frameLocator('iframe.unitHost').getByRole('textbox', {name: 'Owned answer', exact: true});
const matchRoute = (request, method, path) => request.method() === method && new URL(request.url()).pathname === path;
const reply = (target, method, path) => {
  const pending = target.waitForResponse(item => matchRoute(item.request(), method, path));
  void pending.catch(() => {});
  return pending;
};

try {
  const startup = new AbortController();
  const port = await Promise.race([once(server, 'message', {signal: startup.signal}).then(([value]) => value),
    once(server, 'exit', {signal: startup.signal}).then(([code]) => {throw Error('Owned API startup exited ' + code);}),
    once(AbortSignal.timeout(20_000), 'abort', {signal: startup.signal}).then(() => {throw Error('Owned API startup timed out');})])
    .finally(() => startup.abort());
  const base = 'http://127.0.0.1:' + port;
  const request = async (method, path, status, {body, operator, actor} = {}) => {
    const result = await readNativeSmokeResponse(base + path, {method, headers: {
      ...(body === undefined ? {} : {'Content-Type': 'application/json'}),
      ...(operator ? {Authorization: 'Bearer ' + operator} : {}), ...(actor ? {AuthToken: actor} : {})},
    ...(body === undefined ? {} : {body: JSON.stringify(body)})});
    assert.equal(result.status, status, `${method} ${path}`);
    if (result.text && result.ok) return JSON.parse(result.text);
  };
  const credentials = {username: 'owned-native-entry', password: 'Owned-entry-' + randomBytes(18).toString('hex')};
  await request('POST', '/api/v1/admin/auth/bootstrap', 201, {body: credentials});
  const {sessionToken: operator} = await request('POST', '/api/v1/admin/auth/sign-in', 200, {body: credentials});
  const tenantKey = 'owned-native-entry', workspaceKey = 'owned';
  const scope = '/api/v1/tenants/' + tenantKey;
  await request('POST', '/api/v1/platform/tenants', 201, {operator, body: {tenantKey, displayName: 'Owned entry'}});
  await request('POST', scope + '/workspaces', 201, {operator, body: {workspaceKey, displayName: 'Owned entry'}});
  const workspace = scope + '/workspaces/' + workspaceKey;
  const upload = (fileName, sourceDocument, mediaType = 'application/xml') =>
    request('POST', workspace + '/files', 201, {operator, body: {fileName, sourceDocument, mediaType}});
  const xml = (tag, schema, body) => `<${tag} xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:noNamespaceSchemaLocation="https://w3id.org/iqb/spec/${schema}">${body}</${tag}>`;
  await upload('owned-entry-player-6.0.html', `<!doctype html><html>
<script type="application/ld+json">{"$schema":"https://raw.githubusercontent.com/verona-interfaces/metadata/master/verona-module-metadata.json","id":"owned-entry-player","version":"6.0.4","specVersion":"6.0","metadataVersion":"2.0","type":"player","name":[{"lang":"de","value":"Owned Entry Player"}]}</script>
<body><label>Owned answer <input disabled></label><script>
const answer = document.querySelector('input');
let sessionId;
addEventListener('message', event => {
  if (event.source !== parent || event.data?.type !== 'vopStartCommand') return;
  sessionId = event.data.sessionId;
  answer.value = event.data.unitState?.dataParts?.owned || '';
  answer.disabled = false;
});
answer.addEventListener('input', () => parent.postMessage({type:'vopStateChangedNotification', sessionId,
  unitState:{dataParts:{owned:answer.value}, presentationProgress:'complete', responseProgress:'complete'}}, '*'));
parent.postMessage({type:'vopReadyNotification', metadata:{specVersion:'6.0'}}, '*');
</script></body></html>`, 'text/html');
  const unitId = 'OWNED.UNIT';
  await upload('owned-unit.xml', xml('Unit', 'unit-xml/17.6',
    `<Metadata><Id>${unitId}</Id><Label>Owned unit</Label></Metadata><Definition player="owned-entry-player@6.0.4">Owned definition</Definition>`));
  const returnBooklet = 'OWNED.RETURN', terminalBooklet = 'OWNED.TERMINAL';
  for (const [id, lock] of [[returnBooklet, 'OFF'], [terminalBooklet, 'ON']]) {
    await upload(id + '.xml', xml('Booklet', 'testcenter-booklet-xml/18.0', `<Metadata><Id>${id}</Id><Label>${id}</Label></Metadata><BookletConfig><Config key="unit_responses_buffer_time">120000</Config><Config key="toolbar_show_unit_list">TRUE</Config><Config key="lock_test_on_termination">${lock}</Config></BookletConfig><Units><Unit id="${unitId}" label="Owned unit"/></Units>`));
  }
  await uploadToolbarWidget({upload, xml});
  const password = 'Owned entry password';
  await request('POST', workspace + '/participant-roster', 201, {operator, body: {rosterText:
    xml('Testtakers', 'testcenter-testtaker-xml/18.0', `<Metadata/><Group id="OWNED.ENTRY" label="Owned entry">
      <Login name="owned-return" pw="${password}" mode="run-hot-return"><Booklet>${returnBooklet}</Booklet></Login>
      <Login name="owned-restart" pw="${password}" mode="run-hot-restart"><Booklet>${returnBooklet}</Booklet></Login>
      <Login name="owned-terminal" pw="${password}" mode="run-hot-return"><Booklet>${terminalBooklet}</Booklet></Login>
      <Login name="owned-widget" mode="run-hot-return"><Booklet>OWNED.WIDGET</Booklet></Login>
    </Group>`)}});
  browser = await chromium.launch({channel: process.env.UI_SMOKE_BROWSER_CHANNEL?.trim() || undefined,
    headless: process.env.CI === 'true' && process.env.UI_SMOKE_HEADFUL !== 'true'});
  report.browserVersion = browser.version();
  const newPage = async lane => {
    page = await browser.newPage({viewport: {width: 1280, height: 720}, locale: 'de-DE'});
    page.setDefaultTimeout(15_000);
    page.on('pageerror', error => report.browserErrors.push(error.message));
    page.on('response', item => {
      const {pathname} = new URL(item.url());
      if (/^\/(?:session|test)(?:\/|$)/u.test(pathname)) report.requests.push({lane, method: item.request().method(), path: pathname, status: item.status()});
    });
    return page;
  };
  const login = async (target, name, booklet) => {
    await target.goto(base + '/app/');
    await target.getByRole('textbox', {name: 'Anmeldename', exact: true}).fill(name);
    await cy(target, 'login-user').click();
    await target.getByLabel('Kennwort', {exact: true}).fill(password);
    const pending = reply(target, 'PUT', '/session');
    await cy(target, 'login-user').click();
    const accepted = await pending;
    assert.equal(accepted.status(), 200);
    const actor = await accepted.json();
    assert.equal(actor.loginName, name);
    assert.deepEqual(actor.claims.test.map(claim => claim.id), [booklet]);
    return actor.token;
  };
  const enter = async (target, start, booklet, actor) => {
    const opened = await start;
    assert.equal(opened.status(), 201);
    assert.deepEqual(opened.request().postDataJSON(), {bookletName: booklet});
    assert.equal(await opened.request().headerValue('authtoken'), actor);
    const id = (await opened.text()).trim();
    assert.match(id, /^[1-9][0-9]*$/u);
    await target.waitForURL(new RegExp(`/native-test/${id}/u/1(?:\\?|$)`));
    await answer(target).locator('xpath=self::input[not(@disabled)]').waitFor();
    return id;
  };
  const start = async (target, name, booklet) => {
    const opened = reply(target, 'PUT', '/test');
    const actor = await login(target, name, booklet);
    return {actor, id: await enter(target, opened, booklet, actor)};
  };
  const unitPath = id => `/test/${id}/unit/${unitId}`;
  const data = (id, actor) => request('GET', unitPath(id) + '/alias/' + unitId, 200, {actor});
  const card = (target, booklet) => cy(target, 'booklet-' + booklet).getByRole('button');
  const cardLabel = (target, booklet, label) => card(target, booklet).getByText(label, {exact: true}).waitFor();
  const leaveDialog = target => target.getByRole('dialog').filter({hasText: 'Sicher, dass du den Test beenden möchtest?'});

  const returnPage = await newPage('hot-return');
  const retained = await checkPlayerLoading(returnPage, () => start(returnPage, 'owned-return', returnBooklet));
  mark('held-player-visible-loading-progress-portrait-landscape-and-desktop');
  assert.equal(await returnPage.title(), 'IQB-Testcenter | Owned unit');
  const draft = 'Owned autosaved draft Ω  ';
  await answer(returnPage).fill(draft);
  assert.equal((await data(retained.id, retained.actor)).dataParts?.owned, undefined);
  await returnPage.getByRole('link', {name: 'Gehe zur Startseite'}).click();
  await leaveDialog(returnPage).waitFor();
  await leaveDialog(returnPage).getByRole('button', {name: 'Abbrechen', exact: true}).click();
  await leaveDialog(returnPage).waitFor({state: 'hidden'});
  assert.equal(await answer(returnPage).inputValue(), draft);
  const saved = reply(returnPage, 'PUT', unitPath(retained.id) + '/response');
  await returnPage.getByRole('link', {name: 'Gehe zur Startseite'}).click();
  await leaveDialog(returnPage).getByRole('button', {name: 'Bestätigen', exact: true}).click();
  assert.equal((await saved).status(), 201);
  await cardLabel(returnPage, returnBooklet, 'Weiter');
  assert.equal(await returnPage.title(), 'IQB-Testcenter | Testauswahl');
  mark('login-opening-unit-and-return-to-starter-update-the-tab-title');
  assert.equal((await data(retained.id, retained.actor)).dataParts.owned, draft);
  assert.equal(await returnPage.locator('iframe.unitHost').count(), 0);
  await returnPage.reload();
  await cardLabel(returnPage, returnBooklet, 'Weiter');
  assert.equal(report.requests.filter(item => item.lane === 'hot-return' && item.method === 'PUT' && item.path === '/test').length, 1);
  const continued = reply(returnPage, 'PUT', '/test');
  await card(returnPage, returnBooklet).click();
  assert.equal(await enter(returnPage, continued, returnBooklet, retained.actor), retained.id);
  assert.equal(await answer(returnPage).inputValue(), draft);
  mark('protected-single-booklet-auto-start-cancel-or-confirm-leave-flush-and-manual-same-run-resume');
  await returnPage.context().close();

  const restartBefore = await newPage('hot-restart-first');
  const first = await start(restartBefore, 'owned-restart', returnBooklet);
  await answer(restartBefore).fill('Owned earlier independent answer');
  await cy(restartBefore, 'unit-menu').click();
  await cy(restartBefore, 'endTest').click();
  await card(restartBefore, returnBooklet).waitFor();
  assert.equal((await data(first.id, first.actor)).dataParts.owned, 'Owned earlier independent answer');
  await restartBefore.context().close();
  const restartAfter = await newPage('hot-restart-fresh');
  const fresh = await start(restartAfter, 'owned-restart', returnBooklet);
  assert.notEqual(fresh.id, first.id);
  assert.equal(await answer(restartAfter).inputValue(), '');
  mark('protected-fresh-hot-restart-creates-a-different-run-with-empty-player-state');
  await restartAfter.context().close();

  const terminal = await newPage('terminal');
  const finished = await start(terminal, 'owned-terminal', terminalBooklet);
  const bookmark = terminal.url();
  const finalAnswer = 'Owned completion answer Ω  ';
  await answer(terminal).fill(finalAnswer);
  assert.equal((await data(finished.id, finished.actor)).dataParts?.owned, undefined);
  const terminalSaved = reply(terminal, 'PUT', unitPath(finished.id) + '/response');
  const completed = reply(terminal, 'PATCH', `/test/${finished.id}/lock`);
  await cy(terminal, 'unit-menu').click();
  await cy(terminal, 'endTest').click();
  assert.equal((await terminalSaved).status(), 201);
  assert.equal((await completed).status(), 200);
  await cardLabel(terminal, terminalBooklet, 'Fertig');
  assert.equal(await card(terminal, terminalBooklet).isDisabled(), true);
  await request('GET', '/test/' + finished.id, 423, {actor: finished.actor});
  const db = new DatabaseSync(file, {readOnly: true});
  try {
    db.exec('PRAGMA busy_timeout=1000');
    const run = db.prepare('SELECT r.test_run_id, r.locked, r.original_test_state_json FROM test_runs r JOIN original_test_numbers n ON r.test_run_id = n.test_run_id WHERE n.test_number = ?').get(finished.id);
    assert.equal(run.locked, 1);
    assert.equal(JSON.parse(run.original_test_state_json).CONTROLLER, 'TERMINATED');
    const unit = db.prepare('SELECT unit_json FROM original_native_units WHERE test_run_id = ? AND unit_name = ?').get(run.test_run_id, unitId);
    assert.equal(JSON.parse(unit.unit_json).parts.find(part => part.id === 'owned')?.content, finalAnswer);
  } finally {db.close();}

  await terminal.reload();
  await cardLabel(terminal, terminalBooklet, 'Fertig');
  assert.equal(await card(terminal, terminalBooklet).isDisabled(), true);
  assert.equal(await terminal.locator('iframe.unitHost').count(), 0);
  assert.equal(report.requests.filter(item => item.lane === 'terminal' && item.method === 'PUT' && item.path === '/test').length, 1);
  const preBookmark = report.requests.length;
  const locked = reply(terminal, 'GET', '/test/' + finished.id);
  await terminal.goto(bookmark);
  assert.equal((await locked).status(), 423);
  await terminal.waitForURL(new RegExp(`/native-test/${finished.id}$`));
  assert.equal(await terminal.locator('iframe.unitHost').count(), 0);
  await terminal.getByRole('link', {name: 'Gehe zur Startseite'}).click();
  await cardLabel(terminal, terminalBooklet, 'Fertig');
  assert.equal(await card(terminal, terminalBooklet).isDisabled(), true);
  const afterBookmark = report.requests.slice(preBookmark);
  assert.ok(afterBookmark.some(item => item.path === '/test/' + finished.id && item.status === 423));
  assert.ok(afterBookmark.every(item => item.method === 'GET'));
  mark('explicit-native-finish-persisted-answer-and-lock-keep-starter-and-stale-bookmark-safe');
  await checkToolbarWidget({page: await newPage('widget'), base, file, answer});
  mark('toolbar-widget-close-label-per-unit-state-preview-reload-and-logs');
  assert.deepEqual(report.browserErrors, []);
  gate.assertHealthy();
  report.passed = true;
} catch (error) {
  report.error = error.message;
  report.url = page && !page.isClosed() ? page.url() : undefined;
  if (output && page && !page.isClosed()) await page.screenshot({path: join(output, 'failure.png')}).catch(() => {});
  throw error;
} finally {
  try {
    await browser?.close();
    await stopNativeSmokeServer(server);
  } finally {
    if (output) await writeFile(join(output, 'result.json'), JSON.stringify(report, null, 2) + '\n');
    await rm(scratch, {recursive: true, force: true});
  }
}
