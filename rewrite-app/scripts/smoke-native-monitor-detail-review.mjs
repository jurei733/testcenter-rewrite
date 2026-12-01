import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {once} from 'node:events';
import {access, mkdir, mkdtemp, rm, writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {readNativeSmokeResponse, stopNativeSmokeServer} from './native-monitor-smoke-io.mjs';
import {createServerRequestFailureGate} from './server-request-failure-gate.mjs';

const runtime = resolve(process.env.UI_SMOKE_FRONTEND_ROOT || '.');
await access(join(runtime, 'dist/apps/web/browser/index.html'));
const require = createRequire(join(runtime, 'package.json'));
const {chromium} = require('playwright');
const {createFirstSliceServices, prepareOriginalXmlSchemaValidator} =
  await import(pathToFileURL(require.resolve('@testcenter-rewrite-app/application')).href);
const {createSqliteFirstSliceStorage} =
  await import(pathToFileURL(require.resolve('@testcenter-rewrite-app/sqlite-store')).href);
const directory = await mkdtemp(join(tmpdir(), 'owned-native-monitor-review-'));
const output = process.env.UI_SMOKE_ARTIFACT_DIR
  ? resolve(process.env.UI_SMOKE_ARTIFACT_DIR, 'native-monitor-detail-review')
  : await mkdtemp(join(tmpdir(), 'native-monitor-detail-review-evidence-'));
const database = join(directory, 'owned.sqlite');
const schemaCache = resolve(process.env.FIRST_SLICE_XML_SCHEMA_CACHE || '.data/original-xml-schemas');
const password = 'Owned native Review ' + randomBytes(18).toString('hex');
const groupName = 'OWNED.REVIEW.GROUP';
const groupLabel = 'Eigene Review-Gruppe';
const foreignGroupLabel = 'Fremde Review-Gruppe';
const booklet = 'OWNED.REVIEW';
const otherBooklet = 'OWNED.OTHER';
const unit = 'OWNED.UNIT';
const alias = 'OWNED.SELECTED';
const responseType = 'owned-monitor-review@1';
const answer = 'Eigene Antwort Ω mit Leerraum  ';
const originalRevision = 'eedae41840cbe90e5547c0211da818bdf620f5aa';
const checks = [];
const errors = [];
const evidence = {};
let server, browser, base, currentPage, passed = false;

const requestGate = createServerRequestFailureGate();
const mark = name => {
  checks.push(name);
  console.log('native_monitor_detail_review=' + name + ':passed');
};
const xml = (type, schema, body) => '<' + type +
  ' xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:noNamespaceSchemaLocation="https://w3id.org/iqb/spec/' +
  schema + '">' + body + '</' + type + '>';
const loginXml = (name, mode) => '<Login name="' + name + '" pw="' + password + '" mode="' + mode +
  '">' + (mode.startsWith('run-') ? '<Booklet>' + booklet + '</Booklet><Booklet>' + otherBooklet + '</Booklet>' : '') + '</Login>';
const playerMetadata = JSON.stringify({
  $schema: 'https://raw.githubusercontent.com/verona-interfaces/metadata/master/verona-module-metadata.json',
  id: 'owned-monitor-review-player', version: '6.0.4', specVersion: '6.0', metadataVersion: '2.0',
  type: 'player', name: [{lang: 'de', value: 'Eigener Review-Player'}]
});
const playerHtml = `<!doctype html><meta charset="utf-8">
<script type="application/ld+json">${playerMetadata}</script>
<label>Eigene Antwort<input disabled></label>
<script>
  const input = document.querySelector('input');
  let sessionId;
  addEventListener('message', event => {
    if (event.source !== parent || event.data?.type !== 'vopStartCommand') return;
    sessionId = event.data.sessionId;
    input.value = event.data.unitState?.dataParts?.answer || '';
    input.disabled = false;
  });
  input.addEventListener('input', event => {
    window.ownedTrustedInput = event.isTrusted;
    parent.postMessage({type:'vopStateChangedNotification', sessionId, unitState:{
      dataParts:{answer:input.value}, unitStateDataType:${JSON.stringify(responseType)},
      presentationProgress:'complete', responseProgress:'complete'
    }}, '*');
  });
  parent.postMessage({type:'vopReadyNotification', metadata:{specVersion:'6.0'}}, '*');
</script>`;

async function seed() {
  const validator = await prepareOriginalXmlSchemaValidator(schemaCache, false);
  const storage = createSqliteFirstSliceStorage(database);
  try {
    const services = createFirstSliceServices({repository: storage.repository,
      originalXmlSchemaValidator: validator, xmlSchemaProfile: 'original-19'});
    for (const [tenantKey, label, roster] of [
      ['owned-review', groupLabel, [['review-owner', 'run-trial'], ['review-commenter', 'run-review'],
        ['review-study', 'monitor-study'], ['review-group', 'monitor-group']]],
      ['foreign-review', foreignGroupLabel, [['review-foreign', 'run-trial'], ['review-foreign-study', 'monitor-study']]]
    ]) {
      await services.platform.createTenant({tenantKey, displayName: label});
      const {workspaceKey} = await services.platform.createWorkspace({tenantKey, workspaceKey: 'review', displayName: label});
      const scope = {tenantKey, workspaceKey};
      const upload = (fileName, sourceDocument, mediaType = 'application/xml') =>
        services.contentIntake.uploadWorkspaceFile({...scope, fileName, sourceDocument, mediaType});
      await upload('owned-monitor-review-player-6.0.html', playerHtml, 'text/html');
      await upload('unit.xml', xml('Unit', 'unit-xml/17.6', '<Metadata><Id>' + unit + '</Id>' +
        '<Label>Eigene Aufgabe</Label></Metadata><Definition player="owned-monitor-review-player@6.0.4">Aufgabe</Definition>'));
      await upload('booklet.xml', xml('Booklet', 'testcenter-booklet-xml/18.0', '<Metadata><Id>' + booklet + '</Id>' +
        '<Label>Eigenes Review-Testheft</Label></Metadata><BookletConfig><Config key="unit_responses_buffer_time">250</Config></BookletConfig>' +
        '<Units><Unit id="' + unit + '" label="Erste Aufgabe"/><Unit id="' + unit + '" alias="' + alias +
        '" label="Ausgewählte Aufgabe"/></Units>'));
      await upload('other-booklet.xml', xml('Booklet', 'testcenter-booklet-xml/18.0', '<Metadata><Id>' + otherBooklet + '</Id>' +
        '<Label>Anderes Testheft</Label></Metadata><Units><Unit id="' + unit + '" label="Andere Aufgabe"/></Units>'));
      await services.workspaceAdminRead.importParticipantRoster({...scope, rosterText:
        xml('Testtakers', 'testcenter-testtaker-xml/18.0', '<Metadata/><Group id="' + groupName + '" label="' + label + '">' +
          roster.map(([name, mode]) => loginXml(name, mode)).join('') + '</Group>')});
    }
  } finally { await storage.shutdown(); }
}

function observed(page, method, path) {
  const result = page.waitForResponse(response => response.request().method() === method &&
    new URL(response.url()).pathname === path);
  void result.catch(() => {});
  return result;
}

async function nativeRequest(method, path, status, token, body) {
  const response = await readNativeSmokeResponse(base + path, {method, headers: {
    ...(token ? {AuthToken: token} : {}),
    ...(body === undefined ? {} : {'Content-Type': 'application/json'})
  }, ...(body === undefined ? {} : {body: JSON.stringify(body)})});
  assert.equal(response.status, status, method + ' ' + path + ' scope');
  return response.text;
}

async function signIn(name) {
  const context = await browser.newContext({viewport: {width: 1280, height: 850}, locale: 'de-DE'});
  const page = currentPage = await context.newPage();
  page.setDefaultTimeout(20_000);
  page.on('pageerror', error => errors.push(String(error)));
  await page.goto(base + '/app/native-start?ui=original');
  await page.getByRole('textbox', {name: 'Anmeldename', exact: true}).fill(name);
  await page.locator('[data-cy=login-user]').click();
  await page.getByLabel('Kennwort', {exact: true}).fill(password);
  const signed = observed(page, 'PUT', '/session/login');
  await page.locator('[data-cy=login-user]').click();
  const response = await signed;
  assert.equal(response.status(), 200);
  const identity = await response.json();
  assert.equal(identity.loginName, name);
  assert.ok(identity.token);
  // The initial Study Monitor login reports group claims. Current workspace
  // access appears in the verified session, as on the native Starter.
  const restored = JSON.parse(await nativeRequest('GET', '/session', 200, identity.token));
  assert.equal(restored.token, identity.token);
  return {page, identity: restored, token: identity.token};
}

async function openTest(actor) {
  const {page} = actor;
  assert.deepEqual(actor.identity.claims.test.map(claim => claim.id).sort(), [otherBooklet, booklet]);
  await page.locator('[data-cy="booklet-' + booklet + '"]').getByRole('button', {name: 'Starten', exact: true}).click();
  await page.waitForURL(/\/native-test\/[1-9][0-9]*(?:\/|$)/u);
  const id = /\/native-test\/([1-9][0-9]*)/u.exec(new URL(page.url()).pathname)?.[1];
  assert.ok(id);
  const input = page.frameLocator('iframe').getByRole('textbox', {name: 'Eigene Antwort'});
  await input.waitFor();
  return {...actor, id, input};
}

async function nextTask(actor) {
  await actor.page.locator('[data-cy=unit-navigation-forward]').click();
  await actor.page.waitForURL(url => url.pathname.endsWith('/native-test/' + actor.id + '/u/2'));
  await actor.input.waitFor();
}

async function leaveUnitComment(actor, path, message) {
  const {page} = actor;
  await page.locator('[data-cy=send-comments]').click();
  const panel = page.locator('tc-review-panel');
  await panel.locator('[data-cy=comment-diag-currentUnit] input').check();
  await panel.locator('[data-cy=comment-diag-comment]').fill(message);
  await panel.locator('[data-cy=comment-diag-priority1] input').check();
  await panel.locator('[data-cy=comment-diag-cat-content] input').check();
  const stored = observed(page, 'PUT', path + '/review');
  await panel.locator('[data-cy=comment-diag-submit]').click();
  const response = await stored;
  assert.equal(response.status(), 201);
  assert.equal(await response.request().headerValue('authtoken'), actor.token);
  const payload = response.request().postDataJSON();
  assert.deepEqual([payload.entry, payload.categories, payload.priority, payload.originalUnitId],
    [message, 'content', 1, unit]);
  const rows = JSON.parse(await nativeRequest('GET', path + '/reviews', 200, actor.token));
  assert.equal(rows.length, 1);
  assert.deepEqual([rows[0].entry, rows[0].categories, rows[0].originalUnitId], [message, 'content', unit]);
}

try {
  await mkdir(output, {recursive: true});
  await seed();
  const api = pathToFileURL(join(runtime, 'apps/api/dist/apps/api/src/index.js')).href;
  const io = new URL('./native-monitor-smoke-io.mjs', import.meta.url).href;
  server = spawn(process.execPath, ['--input-type=module', '-e', [
    'import {createProductionApiServer} from ' + JSON.stringify(api) + ';',
    'import {bindNativeSmokeServerOwner} from ' + JSON.stringify(io) + ';',
    'const api = await createProductionApiServer(); bindNativeSmokeServerOwner(api);',
    "api.listen(0, '127.0.0.1', () => process.send(api.address().port));"
  ].join('\n')], {cwd: runtime, env: {...process.env,
    FIRST_SLICE_STORE: 'sqlite', FIRST_SLICE_SQLITE_FILE: database, FIRST_SLICE_BOOTSTRAP_DEMO: 'false',
    FIRST_SLICE_OPERATOR_AUTH_REQUIRED: 'true', REQUIRE_LOGIN_PASSWORD: 'false',
    FIRST_SLICE_XML_SCHEMA_PROFILE: 'original-19', FIRST_SLICE_XML_SCHEMA_CACHE: schemaCache,
    FIRST_SLICE_XML_SCHEMA_DOWNLOAD: 'false', FIRST_SLICE_PROOF_OF_WORK_SCOPES: '',
    FIRST_SLICE_NATIVE_WEBSOCKET_ENABLED: 'false'
  }, stdio: ['ignore', 'pipe', 'pipe', 'ipc']});
  requestGate.observeStream(server.stdout);
  requestGate.observeStream(server.stderr);
  const startup = new AbortController();
  const port = await Promise.race([
    once(server, 'message', {signal: startup.signal}).then(([value]) => value),
    once(server, 'exit', {signal: startup.signal}).then(([code]) => {throw Error('Owned API startup exited ' + code);}),
    once(AbortSignal.timeout(20_000), 'abort', {signal: startup.signal}).then(() => {throw Error('Owned API startup timed out');})
  ]).finally(() => startup.abort());
  base = 'http://127.0.0.1:' + port;
  browser = await chromium.launch({channel: process.env.UI_SMOKE_BROWSER_CHANNEL?.trim() || undefined,
    headless: process.env.CI === 'true' && process.env.UI_SMOKE_HEADFUL !== 'true'});

  const owner = await openTest(await signIn('review-owner'));
  await nextTask(owner);
  const ownerTest = '/test/' + owner.id;
  const firstPath = ownerTest + '/unit/' + unit;
  const selectedPath = ownerTest + '/unit/' + alias;
  const responseSaved = observed(owner.page, 'PUT', selectedPath + '/response');
  await owner.input.fill(answer);
  assert.equal(await owner.input.evaluate(() => window.ownedTrustedInput), true);
  const saved = await responseSaved;
  assert.equal(saved.status(), 201);
  assert.equal(await saved.request().headerValue('authtoken'), owner.token);
  const answerBody = saved.request().postDataJSON();
  assert.ok(Number.isSafeInteger(answerBody.timeStamp));
  assert.deepEqual(answerBody, {timeStamp: answerBody.timeStamp, dataParts: {answer}, originalUnitId: unit, responseType});
  const readSelected = async () => {
    const {dataParts, unitResponseType} = JSON.parse(await nativeRequest('GET', firstPath + '/alias/' + alias, 200, owner.token));
    return {dataParts, unitResponseType};
  };
  const retained = await readSelected();
  assert.deepEqual(retained.dataParts, {answer});
  assert.equal(retained.unitResponseType, responseType);
  assert.equal(JSON.parse(await nativeRequest('GET', firstPath, 200, owner.token)).dataParts.answer, undefined);
  evidence.selectedTrial = {testNumber: owner.id, unitAlias: alias, originalUnitId: unit, responseType};
  mark('trusted-trial-answer-keeps-exact-native-test-alias-and-response-type');

  const foreign = await openTest(await signIn('review-foreign'));
  assert.notEqual(foreign.id, owner.id);
  const foreignStudy = await signIn('review-foreign-study');
  const foreignWorkspace = String(foreignStudy.identity.claims.studyMonitor[0].id);
  const foreignAggregate = JSON.parse(await nativeRequest('GET', '/workspace/' + foreignWorkspace + '/studyresults', 200, foreignStudy.token));
  assert.deepEqual(foreignAggregate.map(row => [row.groupName, row.groupLabel, row.bookletsStarted]), [[groupName, foreignGroupLabel, 1]]);
  await leaveUnitComment(owner, selectedPath, 'Kommentar zur ausgewählten Aufgabe Ω');
  assert.deepEqual(JSON.parse(await nativeRequest('GET', firstPath + '/reviews', 200, owner.token)), []);
  assert.deepEqual(JSON.parse(await nativeRequest('GET', ownerTest + '/reviews', 200, owner.token)), []);
  mark('selected-unit-comment-stays-separate-from-first-unit-and-booklet');

  const study = await signIn('review-study');
  const workspace = String(study.identity.claims.studyMonitor[0].id);
  assert.notEqual(workspace, foreignWorkspace);
  assert.deepEqual(study.identity.claims.testGroupMonitor.map(claim => claim.id), [groupName]);
  assert.equal(study.identity.claims.test, undefined);
  const studyPath = '/workspace/' + workspace + '/studyresults';
  const studyRead = observed(study.page, 'GET', studyPath);
  await study.page.getByRole('button', {name: 'Studien-Monitor Starten', exact: true}).click();
  const studyResult = await studyRead;
  assert.equal(studyResult.status(), 200);
  assert.equal(await studyResult.request().headerValue('authtoken'), study.token);
  await study.page.getByRole('heading', {name: 'Studienmonitor', exact: true}).waitFor();
  const studyRows = await studyResult.json();
  assert.equal(studyRows.length, 1);
  const [aggregate] = studyRows;
  assert.deepEqual(Object.keys(aggregate).sort(),
    ['bookletsStarted', 'groupLabel', 'groupName', 'lastChange', 'numUnitsAvg', 'numUnitsMax', 'numUnitsMin', 'numUnitsTotal']);
  assert.deepEqual([aggregate.groupName, aggregate.groupLabel, aggregate.bookletsStarted], [groupName, groupLabel, 1]);
  assert.deepEqual([aggregate.numUnitsMin, aggregate.numUnitsMax, aggregate.numUnitsTotal, aggregate.numUnitsAvg],
    [2, 2, 2, 2]);
  const studyTable = study.page.getByRole('table', {name: 'Studienmonitor', exact: true});
  const ownedRow = studyTable.getByRole('row').filter({hasText: groupLabel});
  await ownedRow.waitFor();
  assert.equal(await studyTable.locator('mat-row').count(), 1);
  assert.equal((await ownedRow.locator('mat-cell').allTextContents())[1].trim(), '1');
  assert.doesNotMatch(await studyTable.innerText(), /Fremde Review-Gruppe|review-owner|Eigene Antwort|Kommentar zur/u);
  assert.equal(await ownedRow.getByRole('link').count(), 0);
  assert.equal(await ownedRow.getByRole('button').count(), 0);
  assert.equal(await study.page.locator('[data-cy=send-comments]').count(), 0);
  await study.page.screenshot({path: join(output, 'study-aggregate.png')});
  mark('native-study-monitor-keeps-aggregate-workspace-scope-without-a-private-review-link');

  const monitor = await signIn('review-group');
  assert.equal(monitor.identity.claims.studyMonitor, undefined);
  // Group Monitor has its own booklet previews in the Source Starter. The
  // selected participant's Test, Unit answer and Review remain owner-only.
  const previewClaims = monitor.identity.claims.test.map(claim => claim.id).sort();
  assert.deepEqual(previewClaims, [otherBooklet, booklet]);
  await monitor.page.locator('[data-cy="booklet-' + booklet + '"]').getByRole('button', {name: 'Ansehen', exact: true}).waitFor();
  assert.deepEqual(monitor.identity.claims.testGroupMonitor.map(claim => claim.id), [groupName]);
  const groupPath = '/monitor/group/' + encodeURIComponent(groupName) + '/test-sessions';
  const groupRead = observed(monitor.page, 'GET', groupPath);
  await monitor.page.getByRole('button', {name: 'Gruppen-Monitor Starten', exact: true}).click();
  const groupResult = await groupRead;
  assert.equal(groupResult.status(), 200);
  assert.equal(await groupResult.request().headerValue('authtoken'), monitor.token);
  const groupPacket = await groupResult.json();
  assert.deepEqual(groupPacket.map(row => row.bookletName).sort(), [otherBooklet, booklet]);
  assert.ok(groupPacket.some(row => String(row.testId) === owner.id && row.bookletName === booklet));
  assert.doesNotMatch(JSON.stringify(groupPacket), /review-foreign|Eigene Antwort Ω|Kommentar zur ausgewählten/u);
  assert.ok(groupPacket.every(row => String(row.testId) !== foreign.id));
  const ownerRow = monitor.page.locator('tc-test-session[data-test-id="' + owner.id + '"]');
  await ownerRow.waitFor();
  assert.equal(await ownerRow.getByRole('link').count(), 0);
  assert.equal(await monitor.page.locator('[data-cy=send-comments]').count(), 0);
  assert.doesNotMatch(await ownerRow.innerText(), /Eigene Antwort Ω|Kommentar zur/u);
  await monitor.page.screenshot({path: join(output, 'group-monitor-owned-test.png')});
  mark('native-group-monitor-sees-owned-test-status-without-a-review-link-or-private-content');

  for (const actor of [study, monitor, foreignStudy, foreign]) {
    await nativeRequest('GET', ownerTest, 403, actor.token);
    await nativeRequest('GET', firstPath + '/alias/' + alias, 403, actor.token);
    await nativeRequest('GET', selectedPath + '/reviews', 403, actor.token);
    await nativeRequest('PUT', selectedPath + '/review', 403, actor.token,
      {entry: 'Unzulässiger Review', categories: 'content', priority: 1, originalUnitId: unit});
    await nativeRequest('PUT', selectedPath + '/response', 403, actor.token,
      {...answerBody, dataParts: {answer: 'Unzulässige Antwort'}});
  }
  await nativeRequest('GET', studyPath, 403, monitor.token);
  await nativeRequest('GET', studyPath, 404, foreignStudy.token);
  await nativeRequest('GET', studyPath, 403, owner.token);
  assert.deepEqual(await readSelected(), retained);
  assert.deepEqual(JSON.parse(await nativeRequest('GET', selectedPath + '/reviews', 200, owner.token)).map(row => row.entry),
    ['Kommentar zur ausgewählten Aufgabe Ω']);
  evidence.monitorScopes = {studyWorkspace: workspace, foreignWorkspace, groupName, foreignTestNumber: foreign.id,
    studyAggregate: aggregate, foreignAggregate, previewClaims, nativeGroupResult: groupPacket.map(row => String(row.testId))};
  mark('monitor-and-foreign-actors-cannot-read-or-write-private-native-reviews-and-responses');

  const review = await openTest(await signIn('review-commenter'));
  assert.notEqual(review.id, owner.id);
  await nextTask(review);
  const reviewResponses = [];
  review.page.on('request', request => {
    if (new URL(request.url()).pathname === '/test/' + review.id + '/unit/' + alias + '/response' &&
      request.method() === 'PUT') reviewResponses.push(request.method());
  });
  await review.input.fill('Reviewmodus speichert diese Antwort nicht');
  assert.equal(await review.input.evaluate(() => window.ownedTrustedInput), true);
  await leaveUnitComment(review, '/test/' + review.id + '/unit/' + alias, 'Eigener Reviewmodus');
  assert.deepEqual(reviewResponses, []);
  const reviewUnit = JSON.parse(await nativeRequest('GET', '/test/' + review.id + '/unit/' + unit + '/alias/' + alias, 200, review.token));
  assert.equal(reviewUnit.dataParts.answer, undefined);
  await nativeRequest('GET', selectedPath + '/reviews', 403, review.token);
  assert.deepEqual(await readSelected(), retained);
  evidence.selectedReview = {testNumber: review.id, unitAlias: alias, savedAnswer: false, savedComment: true};
  mark('native-review-mode-owns-its-comment-without-saving-or-borrowing-a-trial-response');
  assert.deepEqual(errors, []);
  requestGate.assertHealthy();
  passed = true;
} catch (error) {
  evidence.failure = String(error);
  await currentPage?.screenshot({path: join(output, 'failure.png')}).catch(() => {});
  throw error;
} finally {
  try {
    await browser?.close();
    if (server) await stopNativeSmokeServer(server);
  } finally {
    await writeFile(join(output, 'result.json'), JSON.stringify({passed, originalRevision, browserVersion: browser?.version(),
      checks, errors, ...evidence}, null, 2) + '\n');
    await rm(directory, {force: true, recursive: true});
  }
}
