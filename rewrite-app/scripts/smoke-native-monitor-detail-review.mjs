import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {once} from 'node:events';
import {access, mkdir, mkdtemp, readFile, rm, writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {readNativeSmokeResponse, stopNativeSmokeServer} from './native-monitor-smoke-io.mjs';
import {createServerRequestFailureGate} from './server-request-failure-gate.mjs';
import {waitForFiniteDocumentAnimations} from './finite-animation-ready.mjs';

const mode = process.argv[2] ?? '--monitor-detail';
const checkName = new Map([
  ['--monitor-detail', 'native-monitor-detail-review'],
  ['--workspace-reports', 'native-monitor-review-reports'],
  ['--unit-detail', 'native-unit-detail-review'],
  ['--run-detail', 'native-run-detail-review'],
  ['--participant-detail', 'native-participant-detail-review']
]).get(mode);
assert.ok(checkName && process.argv.length <= 3);
const reportMode = mode === '--workspace-reports';
const unitMode = mode === '--unit-detail';
const runMode = mode === '--run-detail';
const participantMode = mode === '--participant-detail';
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
  ? resolve(process.env.UI_SMOKE_ARTIFACT_DIR, checkName)
  : await mkdtemp(join(tmpdir(), checkName + '-evidence-'));
const database = join(directory, 'owned.sqlite');
const schemaCache = resolve(process.env.FIRST_SLICE_XML_SCHEMA_CACHE || '.data/original-xml-schemas');
const password = 'Owned native Review ' + randomBytes(18).toString('hex');
const groupName = 'OWNED.REVIEW.GROUP';
const groupLabel = 'Eigene Review-Gruppe';

async function assertNarrowStudyTable(page, table) {
  const region = page.getByRole('region', {name:'Studienergebnisse', exact:true});
  const columns = ['groupName','bookletsStarted','numUnitsMin','numUnitsMax','numUnitsAvg','lastChange'];
  const labels = ['Login-Gruppe','Testhefte gestartet','Aufgaben min','Aufgaben max','Aufgaben Mittelwert','Letzte Änderung'];
  assert.deepEqual((await table.locator('mat-header-cell').allTextContents()).map(text => text.trim()), labels);
  const values = (await table.locator('mat-cell').allTextContents()).map(text => text.trim());
  assert.deepEqual(values.slice(0,5), [groupLabel,'1','2','2','2.0']);
  assert.match(values[5], /^\d{2}\.\d{2}\.\d{4} \d{2}:\d{2}$/);
  const viewport = page.viewportSize();
  for (const width of [320,390,720]) {
    await page.setViewportSize({width,height:844});
    await region.evaluate(node => { node.scrollLeft = 0; });
    await region.focus();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
    for (const [key, order] of [['Tab',columns],['Shift+Tab',columns.slice(0,-1).reverse()]]) {
      for (const column of order) {
        await page.keyboard.press(key);
        const layout = await region.evaluate(async (node, column) => {
          await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
          const viewport = node.getBoundingClientRect();
          const heading = node.querySelector('mat-header-cell.mat-column-' + column);
          const row = node.querySelector('mat-cell.mat-column-' + column);
          const sticky = node.querySelector('mat-cell.mat-column-groupName').getBoundingClientRect();
          const start = column === 'groupName' ? viewport.left : sticky.right;
          function fits(cell) {
            const box = cell.getBoundingClientRect();
            return box.left >= start - 1 && box.right <= viewport.left + node.clientWidth + 1 &&
              cell.scrollWidth <= cell.clientWidth + 1;
          }
          const visible = heading.contains(document.activeElement) && document.activeElement.matches(':focus-visible') &&
            Math.abs(sticky.left - viewport.left) <= 1 && fits(heading) && fits(row);
          return {visible, start, end:viewport.left + node.clientWidth, sticky:sticky.left,
            cells:[heading,row].map(cell => [cell.getBoundingClientRect().x,cell.clientWidth,cell.scrollWidth])};
        }, column);
        assert.ok(layout.visible, width + 'px ' + key + ': preserve the group and reveal ' + column + ' ' + JSON.stringify(layout));
      }
    }
  }
  await page.setViewportSize(viewport);
}
const foreignGroupLabel = 'Fremde Review-Gruppe';
const peerGroup = 'OWNED.REVIEW.PEER';
const peerGroupLabel = 'Weitere Review-Gruppe';
const readerName = 'review-report-reader';
const reportWorkspaces = new Map();
const booklet = 'OWNED.REVIEW';
const otherBooklet = 'OWNED.OTHER';
const unit = 'OWNED.UNIT';
const alias = 'OWNED.SELECTED';
const responseType = 'owned-monitor-review@1';
const firstResponseType = 'owned-unit-detail-text@1';
const pendingName = 'review-unit-pending';
const participantNames = {
  selected: 'review-owner-selected',
  firstUnit: 'review-owner-other-unit',
  unanswered: 'review-owner-unanswered',
  otherPerson: 'review-other-participant'
};
const formatSelector = unitMode
  ? '<label>Antwortformat<select><option value="' + responseType + '">Standardformat</option>' +
    '<option value="' + firstResponseType + '">Textformat</option></select></label>'
  : '';
const answer = 'Eigene Antwort Ω mit Leerraum  ';
const originalRevision = 'eedae41840cbe90e5547c0211da818bdf620f5aa';
const checks = [];
const errors = [];
const evidence = {};
let server, browser, base, currentPage, passed = false;

const requestGate = createServerRequestFailureGate();
const mark = name => {
  checks.push(name);
  console.log(checkName.replaceAll('-', '_') + '=' + name + ':passed');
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
<label>Eigene Antwort<input disabled></label>${formatSelector}
<script>
  const input = document.querySelector('input');
  const format = document.querySelector('select');
  let sessionId;
  addEventListener('message', event => {
    if (event.source !== parent || event.data?.type !== 'vopStartCommand') return;
    sessionId = event.data.sessionId;
    input.value = event.data.unitState?.dataParts?.answer || '';
    window.ownedOpaqueLease = typeof sessionId === 'string' && sessionId.length > 10 &&
      ![${JSON.stringify(unit)}, ${JSON.stringify(alias)}].includes(sessionId);
    input.disabled = false;
  });
  input.addEventListener('input', event => {
    window.ownedTrustedInput = event.isTrusted;
    parent.postMessage({type:'vopStateChangedNotification', sessionId, unitState:{
      dataParts:{answer:input.value}, unitStateDataType:format?.value ?? ${JSON.stringify(responseType)},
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
      const workspace = await services.platform.createWorkspace({tenantKey, workspaceKey: 'review', displayName: label});
      const {workspaceKey} = workspace;
      const scope = {tenantKey, workspaceKey};
      const upload = (fileName, sourceDocument, mediaType = 'application/xml') =>
        services.contentIntake.uploadWorkspaceFile({...scope, fileName, sourceDocument, mediaType});
      await upload('owned-monitor-review-player-6.0.html', playerHtml, 'text/html');
      await upload('unit.xml', xml('Unit', 'unit-xml/17.6', '<Metadata><Id>' + unit + '</Id>' +
        '<Label>Eigene Aufgabe</Label></Metadata><Definition player="owned-monitor-review-player@6.0.4">Aufgabe</Definition>'));
      await upload('booklet.xml', xml('Booklet', 'testcenter-booklet-xml/18.0', '<Metadata><Id>' + booklet + '</Id>' +
        '<Label>Eigenes Review-Testheft</Label></Metadata><BookletConfig><Config key="unit_responses_buffer_time">250</Config>' +
        (participantMode ? '<Config key="unit_state_buffer_time">250</Config>' : '') + '</BookletConfig>' +
        '<Units><Unit id="' + unit + '" label="Erste Aufgabe"/><Unit id="' + unit + '" alias="' + alias +
        '" label="Ausgewählte Aufgabe"/></Units>'));
      await upload('other-booklet.xml', xml('Booklet', 'testcenter-booklet-xml/18.0', '<Metadata><Id>' + otherBooklet + '</Id>' +
        '<Label>Anderes Testheft</Label></Metadata><Units><Unit id="' + unit + '" label="Andere Aufgabe"/></Units>'));
      if (unitMode && tenantKey === 'owned-review') roster.push([pendingName, 'run-trial']);
      if (participantMode && tenantKey === 'owned-review') {
        roster.push(...Object.values(participantNames).map(name => [name, 'run-trial']));
      }
      const peerRoster = reportMode && tenantKey === 'owned-review'
        ? '<Group id="' + peerGroup + '" label="' + peerGroupLabel + '">' + loginXml('review-report-peer', 'run-trial') + '</Group>'
        : '';
      await services.workspaceAdminRead.importParticipantRoster({...scope, rosterText:
        xml('Testtakers', 'testcenter-testtaker-xml/18.0', '<Metadata/><Group id="' + groupName + '" label="' + label + '">' +
          roster.map(([name, mode]) => loginXml(name, mode)).join('') + '</Group>' + peerRoster)});
      if (reportMode) {
        reportWorkspaces.set(tenantKey, await storage.repository.getOrCreateOriginalWorkspaceNumber(workspace));
        if (tenantKey === 'owned-review') {
          const adminName = 'owned-report-root';
          await services.adminAuth.bootstrapAdminUser({username: adminName, password});
          const {adminSession} = await services.adminAuth.signIn({username: adminName, password});
          const initialPassword = 'Owned initial report 9! ' + randomBytes(12).toString('hex');
          await services.adminDirectory.createAdminUser({sessionToken: adminSession.token, username: readerName, password: initialPassword,
            roleAssignments: [{role: 'workspace_admin', ...scope, accessMode: 'read_only'}]});
          const reader = await services.adminAuth.signIn({username: readerName, password: initialPassword});
          await services.adminAuth.changeOwnPassword({sessionToken: reader.adminSession.token, password});
        }
      }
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
    'X-Testcenter-Client-Version': '19.2+',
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

async function openTest(actor, selectedBooklet = booklet, action = 'Starten') {
  const {page} = actor;
  assert.deepEqual(actor.identity.claims.test.map(claim => claim.id).sort(), [otherBooklet, booklet]);
  const opened = observed(page, 'PUT', '/test');
  await page.locator('[data-cy="booklet-' + selectedBooklet + '"]').getByRole('button', {name: action, exact: true}).click();
  const response = await opened;
  assert.equal(response.status(), 201);
  assert.deepEqual(response.request().postDataJSON(), {bookletName: selectedBooklet});
  assert.equal(await response.request().headerValue('authtoken'), actor.token);
  const id = (await response.text()).trim();
  assert.match(id, /^[1-9][0-9]*$/u);
  await page.waitForURL(url => url.pathname.endsWith('/native-test/' + id + '/u/1'));
  const input = page.frameLocator('iframe').getByRole('textbox', {name: 'Eigene Antwort'});
  await input.waitFor();
  return {...actor, id, input};
}

async function nextTask(actor) {
  await actor.page.locator('[data-cy=unit-navigation-forward]').click();
  await actor.page.waitForURL(url => url.pathname.endsWith('/native-test/' + actor.id + '/u/2'));
  await actor.input.waitFor();
}

async function openComments(page) {
  await page.locator('[data-cy=send-comments]').click();
  const panel = page.locator('mat-sidenav.mat-drawer-opened tc-review-panel');
  await panel.waitFor();
  await page.waitForFunction(() => !document.querySelector('mat-sidenav.mat-drawer-animating'));
  await waitForFiniteDocumentAnimations(page);
  return panel;
}

async function showCommentList({page, token}, path) {
  const panel = await openComments(page);
  const list = panel.getByRole('heading', {name: 'Kommentarübersicht', exact: true});
  if (await list.isVisible()) await panel.locator('[data-cy=comment-toolbar-back-to]').click();
  // The form already fetches comments on open. Observe the new request
  // initiated by the overview so its reload cannot cancel the observed body.
  const requested = page.waitForRequest(request =>
    request.method() === 'GET' && new URL(request.url()).pathname === path);
  void requested.catch(() => {});
  await panel.locator('[data-cy=comment-toolbar-show-list]').click();
  const request = await requested;
  const response = await request.response();
  assert.ok(response);
  assert.equal(response.status(), 200);
  assert.equal(await request.headerValue('authtoken'), token);
  const rows = await response.json();
  await list.waitFor();
  return {panel, rows};
}

async function saveComment(actor, path, message, {wholeBooklet = false, category = 'content', priority = 1, reviewer} = {}) {
  const {page} = actor;
  const panel = await openComments(page);
  await panel.locator('[data-cy=comment-toolbar-new-comment]').click();
  const target = wholeBooklet ? 'currentBklt' : 'currentUnit';
  await panel.locator('[data-cy=comment-diag-' + target + '] input').check();
  if (reviewer !== undefined) await panel.locator('[data-cy=comment-diag-reviewer]').fill(reviewer);
  await panel.locator('[data-cy=comment-diag-comment]').fill(message);
  await panel.locator('[data-cy=comment-diag-priority' + priority + '] input').check();
  await panel.locator('[data-cy=comment-diag-cat-' + category + '] input').check();
  const stored = observed(page, 'PUT', path + '/review');
  await panel.locator('[data-cy=comment-diag-submit]').click();
  const response = await stored;
  assert.equal(response.status(), 201);
  assert.equal(await response.request().headerValue('authtoken'), actor.token);
  const payload = response.request().postDataJSON();
  assert.deepEqual([payload.entry, payload.categories, payload.priority, payload.originalUnitId],
    [message, category, priority, unit]);
  if (reviewer !== undefined) assert.equal(payload.reviewer, reviewer);
  const body = await nativeRequest('GET', path + '/reviews', 200, actor.token);
  const rows = JSON.parse(body);
  assert.equal(rows.length, 1);
  const [record] = rows;
  assert.deepEqual([record.entry, record.categories, record.priority], [message, category, priority]);
  if (wholeBooklet) assert.equal(String(record.booklet_id), actor.id);
  else assert.equal(record.originalUnitId, unit);
  if (reviewer !== undefined) assert.equal(record.reviewer, reviewer);
  await panel.waitFor({state: 'detached'});
  const id = /"id":([1-9][0-9]*)/u.exec(body)?.[1];
  assert.ok(id);
  return {id, record};
}

async function readUnitAnswer(actor, selectedUnit) {
  const path = '/test/' + actor.id + '/unit/' + unit + '/alias/' + selectedUnit;
  const {dataParts, unitResponseType} = JSON.parse(await nativeRequest('GET', path, 200, actor.token));
  return {dataParts, unitResponseType};
}

async function saveUnitAnswer(actor, selectedUnit, answer, expectedType) {
  const selectedPath = '/test/' + actor.id + '/unit/' + selectedUnit;
  const responseSaved = observed(actor.page, 'PUT', selectedPath + '/response');
  await actor.input.fill(answer);
  assert.equal(await actor.input.evaluate(() => window.ownedTrustedInput), true);
  const saved = await responseSaved;
  assert.equal(saved.status(), 201);
  assert.equal(await saved.request().headerValue('authtoken'), actor.token);
  const answerBody = saved.request().postDataJSON();
  assert.ok(Number.isSafeInteger(answerBody.timeStamp));
  assert.deepEqual(answerBody, {timeStamp: answerBody.timeStamp, dataParts: {answer}, originalUnitId: unit, responseType: expectedType});
  const retained = await readUnitAnswer(actor, selectedUnit);
  assert.deepEqual(retained, {dataParts: {answer}, unitResponseType: expectedType});
  return {selectedPath, answerBody, retained};
}

async function saveSelectedAnswer(actor, answer) {
  await nextTask(actor);
  const ownerTest = '/test/' + actor.id;
  const firstPath = ownerTest + '/unit/' + unit;
  const saved = await saveUnitAnswer(actor, alias, answer, responseType);
  assert.equal(JSON.parse(await nativeRequest('GET', firstPath, 200, actor.token)).dataParts.answer, undefined);
  return {...saved, ownerTest, firstPath, readSelected: () => readUnitAnswer(actor, alias)};
}

async function exerciseDetail() {
  const owner = await openTest(await signIn('review-owner'));
  const {ownerTest, firstPath, selectedPath, answerBody, readSelected, retained} = await saveSelectedAnswer(owner, answer);
  evidence.selectedTrial = {testNumber: owner.id, unitAlias: alias, originalUnitId: unit, responseType};
  mark('trusted-trial-answer-keeps-exact-native-test-alias-and-response-type');

  const foreign = await openTest(await signIn('review-foreign'));
  assert.notEqual(foreign.id, owner.id);
  const foreignStudy = await signIn('review-foreign-study');
  const foreignWorkspace = String(foreignStudy.identity.claims.studyMonitor[0].id);
  const foreignAggregate = JSON.parse(await nativeRequest('GET', '/workspace/' + foreignWorkspace + '/studyresults', 200, foreignStudy.token));
  assert.deepEqual(foreignAggregate.map(row => [row.groupName, row.groupLabel, row.bookletsStarted]), [[groupName, foreignGroupLabel, 1]]);
  await saveComment(owner, selectedPath, 'Kommentar zur ausgewählten Aufgabe Ω');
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
  await assertNarrowStudyTable(study.page, studyTable);
  mark('native-study-monitor-keyboard-exposes-every-aggregate-alongside-its-group');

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
  await saveComment(review, '/test/' + review.id + '/unit/' + alias, 'Eigener Reviewmodus');
  assert.deepEqual(reviewResponses, []);
  const reviewUnit = JSON.parse(await nativeRequest('GET', '/test/' + review.id + '/unit/' + unit + '/alias/' + alias, 200, review.token));
  assert.equal(reviewUnit.dataParts.answer, undefined);
  await nativeRequest('GET', selectedPath + '/reviews', 403, review.token);
  assert.deepEqual(await readSelected(), retained);
  evidence.selectedReview = {testNumber: review.id, unitAlias: alias, savedAnswer: false, savedComment: true};
  mark('native-review-mode-owns-its-comment-without-saving-or-borrowing-a-trial-response');
}

function readFixtureCsv(csv) {
  // The authored fields contain semicolons and escaped quotes, with no row break.
  const readRow = line => line.split(/;(?=(?:[^"]*"[^"]*")*[^"]*$)/u).map(field => {
    if (field === '') return '';
    assert.match(field, /^"(?:[^"]|"")*"$/u);
    return field.slice(1, -1).replaceAll('""', '"');
  });
  const [header, ...rows] = csv.toString('utf8').slice(1).split('\n').map(readRow);
  return rows.map(fields => {
    assert.equal(fields.length, header.length);
    return Object.fromEntries(header.map((name, index) => [name, fields[index]]));
  });
}

async function exerciseWorkspaceReports() {
  const selectedComment = 'Eigener Berichtskommentar Ω mit ; und "';
  const peerAnswer = 'Antwort aus der nicht ausgewählten Gruppe';
  const peerComment = 'Kommentar aus der nicht ausgewählten Gruppe';
  const selected = await openTest(await signIn('review-owner'));
  const selectedAnswer = await saveSelectedAnswer(selected, answer);
  await saveComment(selected, selectedAnswer.selectedPath, selectedComment);
  const peer = await openTest(await signIn('review-report-peer'));
  const peerSaved = await saveSelectedAnswer(peer, peerAnswer);
  await saveComment(peer, peerSaved.selectedPath, peerComment);
  assert.notEqual(selected.id, peer.id);
  mark('distinct-live-trial-actors-save-answers-and-comments-in-two-groups');

  const workspace = reportWorkspaces.get('owned-review');
  const foreignWorkspace = reportWorkspaces.get('foreign-review');
  assert.match(workspace, /^[1-9][0-9]*$/u);
  assert.notEqual(workspace, foreignWorkspace);
  const report = '/workspace/' + workspace + '/report/';
  const reportQuery = (group, enhanced) => '?' + new URLSearchParams({dataIds: group, useNewVersion: String(enhanced)});
  const study = await signIn('review-study');
  const groupMonitor = await signIn('review-group');
  const aggregate = JSON.parse(await nativeRequest('GET', '/workspace/' + workspace + '/studyresults', 200, study.token));
  assert.deepEqual(aggregate.map(row => row.groupName).sort(), [groupName, peerGroup]);
  for (const actor of [study, groupMonitor, selected]) {
    const forbidden = await nativeRequest('GET', report + 'review' + reportQuery(groupName, true), 403, actor.token);
    assert.doesNotMatch(forbidden, /Berichtskommentar|nicht ausgewählten/u);
  }
  mark('monitor-scope-shows-aggregates-and-keeps-workspace-reports-private');

  const context = await browser.newContext({viewport: {width: 1280, height: 850}, locale: 'de-DE', acceptDownloads: true});
  const page = currentPage = await context.newPage();
  page.setDefaultTimeout(20_000);
  page.on('pageerror', error => errors.push(String(error)));
  await page.goto(base + '/app/ops?ui=original', {waitUntil: 'domcontentloaded'});
  await page.locator('#adminUsername').fill(readerName);
  await page.locator('#adminPassword').fill(password);
  await page.locator('#adminSignInButton').click();
  await page.waitForURL(url => url.pathname === '/app/operator-start');
  await page.locator('[data-cy="workspace-card-' + groupLabel + '"] button').click();
  await page.locator('#originalWorkspaceFiles[aria-busy="false"]').waitFor();
  await page.locator('[data-cy="Ergebnisse/Antworten"]').click();
  await page.waitForURL(url => url.pathname === '/app/admin/' + workspace + '/results');
  const results = page.locator('#originalWorkspaceResults[aria-busy="false"]');
  await results.waitFor();
  await page.getByRole('heading', {name: 'Verwaltung "' + groupLabel + '" (RO)', exact: true}).waitFor();
  assert.equal(await results.locator('mat-row').count(), 2);
  const groupCheckbox = results.locator('mat-row').filter({hasText: groupLabel}).locator('input[type=checkbox]');
  const peerCheckbox = results.locator('mat-row').filter({hasText: peerGroupLabel}).locator('input[type=checkbox]');
  let token;
  const csvReports = new Map();
  for (const [action, type, enhanced] of [
    ['download-responses', 'response', false],
    ['download-comments', 'review', false],
    ['download-comments-newFormat', 'review', true]
  ]) {
    const button = results.locator('[data-cy="' + action + '"]');
    assert.equal(await button.isDisabled(), true);
    await groupCheckbox.check();
    assert.equal(await peerCheckbox.isChecked(), false);
    const requested = observed(page, 'GET', report + type);
    const downloaded = page.waitForEvent('download');
    void downloaded.catch(() => {});
    await button.click();
    const [response, download] = await Promise.all([requested, downloaded]);
    assert.equal(response.status(), 200);
    assert.equal(response.headers()['content-type'], 'text/csv;charset=UTF-8');
    assert.equal(await response.request().headerValue('accept'), 'text/csv');
    assert.equal(await response.request().headerValue('authorization'), null);
    const requestToken = await response.request().headerValue('authtoken');
    assert.ok(requestToken);
    token ??= requestToken;
    assert.equal(requestToken, token);
    const query = new URL(response.url()).searchParams;
    assert.deepEqual([...query].sort(), [...new URLSearchParams(reportQuery(groupName, enhanced))].sort());
    assert.equal(download.suggestedFilename(), 'iqb-testcenter-' + (type === 'response' ? 'responses' : 'reviews') + '.csv');
    const csv = await readFile(await download.path());
    // CDP's text decoding can omit the UTF-8 BOM from response.body().
    const replay = await fetch(response.url(), {headers: {AuthToken: token, Accept: 'text/csv'}, signal: AbortSignal.timeout(15_000)});
    assert.equal(replay.status, 200);
    assert.deepEqual(csv, Buffer.from(await replay.arrayBuffer()));
    assert.deepEqual([...csv.subarray(0, 3)], [0xef, 0xbb, 0xbf]);
    assert.ok(csv.includes(groupName) && csv.includes(alias));
    assert.equal(csv.includes(peerGroup), false);
    assert.equal(csv.includes('review-foreign'), false);
    assert.doesNotMatch(csv.toString('utf8'), /nicht ausgewählten|Fremde Review-Gruppe/u);
    csvReports.set(action, readFixtureCsv(csv));
    await writeFile(join(output, action + '.csv'), csv);
    assert.equal(await groupCheckbox.isChecked(), false);
    assert.equal(await peerCheckbox.isChecked(), false);
    assert.equal(await button.isDisabled(), true);
  }
  await page.screenshot({path: join(output, 'selected-reports-ro.png')});
  mark('native-ro-results-downloads-exact-selected-response-and-both-comment-csv-formats');

  const responses = JSON.parse(await nativeRequest('GET', report + 'response' + reportQuery(groupName, false), 200, token));
  assert.ok(responses.every(row => row.groupname === groupName && row.loginname === 'review-owner' && row.bookletname === booklet));
  const answered = responses.filter(row => row.responses.length > 0);
  assert.equal(answered.length, 1);
  assert.deepEqual([answered[0].unitname, answered[0].originalUnitId, answered[0].responses],
    [alias, unit, [{id: 'answer', content: answer, ts: selectedAnswer.answerBody.timeStamp, responseType}]]);
  const csvAnswered = csvReports.get('download-responses').filter(row => JSON.parse(row.responses).length > 0);
  assert.equal(csvAnswered.length, 1);
  assert.deepEqual([csvAnswered[0].unitname, csvAnswered[0].originalUnitId, JSON.parse(csvAnswered[0].responses)],
    [alias, unit, answered[0].responses]);
  for (const enhanced of [false, true]) {
    const comments = JSON.parse(await nativeRequest('GET', report + 'review' + reportQuery(groupName, enhanced), 200, token));
    assert.equal(comments.length, 1);
    const [comment] = comments;
    assert.deepEqual([comment.groupname, comment.loginname, comment.bookletname, comment.unitname, comment.originalUnitId,
      comment.entry, comment.priority], [groupName, 'review-owner', booklet, alias, unit, selectedComment, 1]);
    if (enhanced) assert.deepEqual([comment.category_content, comment.unitlabel, comment.bookletlabel],
      [true, 'Ausgewählte Aufgabe', 'Eigenes Review-Testheft']);
    else assert.equal(comment['category: content'], 'X');
    const csvComments = csvReports.get(enhanced ? 'download-comments-newFormat' : 'download-comments');
    assert.equal(csvComments.length, 1);
    assert.deepEqual([csvComments[0].unitname, csvComments[0].originalUnitId, csvComments[0].entry,
      csvComments[0][enhanced ? 'category_content' : 'category: content']], [alias, unit, selectedComment, enhanced ? 'TRUE' : 'X']);
  }
  const peerResponse = JSON.parse(await nativeRequest('GET', report + 'response' + reportQuery(peerGroup, false), 200, token));
  const peerComments = JSON.parse(await nativeRequest('GET', report + 'review' + reportQuery(peerGroup, true), 200, token));
  assert.deepEqual(peerResponse.flatMap(row => row.responses.map(part => part.content)), [peerAnswer]);
  assert.deepEqual(peerComments.map(row => row.entry), [peerComment]);
  await nativeRequest('GET', '/workspace/' + foreignWorkspace + '/report/review' + reportQuery(groupName, true), 404, token);
  await nativeRequest('DELETE', '/workspace/' + workspace + '/responses', 403, token, {groups: [groupName]});
  assert.deepEqual(await selectedAnswer.readSelected(), selectedAnswer.retained);
  evidence.selectedReport = {workspace, foreignWorkspace, ownerRun: selected.id, peerRun: peer.id,
    groupName, peerGroup, booklet, alias, originalUnitId: unit, responseType};
  mark('report-json-keeps-exact-typed-answer-review-and-group-identities-with-read-only-scope');
}

async function exerciseUnitDetail() {
  const groupPath = '/monitor/group/' + encodeURIComponent(groupName) + '/test-sessions';
  const monitor = await signIn('review-group');
  const firstPacket = observed(monitor.page, 'GET', groupPath);
  await monitor.page.getByRole('button', {name: 'Gruppen-Monitor Starten', exact: true}).click();
  const start = await firstPacket;
  assert.equal(start.status(), 200);
  assert.equal(await start.request().headerValue('authtoken'), monitor.token);
  const pendingRows = rows => rows.filter(row => row.personLabel === pendingName);
  const pending = pendingRows(await start.json());
  assert.deepEqual(pending.map(row => row.bookletName).sort(), [otherBooklet, booklet]);
  for (const row of pending) {
    assert.deepEqual(row.testState, {status: 'pending'});
    assert.deepEqual(row.unitState, {});
    assert.equal(row.unitName, undefined);
    await monitor.page.locator('tc-test-session[data-test-id="' + row.testId + '"]').waitFor();
  }
  mark('owned-roster-peer-appears-as-two-unopened-booklets-without-a-unit');

  const owner = await openTest(await signIn('review-owner'));
  const page = currentPage = owner.page;
  const assertPlayer = async (target, value) => {
    const title = target === unit ? 'Erste Aufgabe' : 'Ausgewählte Aufgabe';
    const activeInput = page.frameLocator('iframe[title="' + title + '"]').locator('input:enabled');
    await activeInput.waitFor();
    assert.equal(await activeInput.inputValue(), value);
    assert.equal(await activeInput.evaluate(() => window.ownedOpaqueLease), true);
  };
  const firstAnswer = 'Erste Antwort Ä';
  const firstComment = 'Erster Aufgabenkommentar Ä';
  const selectedComment = 'Kommentar für den zweiten Alias Ω';
  await assertPlayer(unit, '');
  await page.frameLocator('iframe').getByLabel('Antwortformat').selectOption({value: firstResponseType});
  const first = await saveUnitAnswer(owner, unit, firstAnswer, firstResponseType);
  await saveComment(owner, first.selectedPath, firstComment);
  await nextTask(owner);
  await assertPlayer(alias, '');
  const selected = await saveUnitAnswer(owner, alias, answer, responseType);
  await saveComment(owner, selected.selectedPath, selectedComment);
  assert.deepEqual(await readUnitAnswer(owner, unit), first.retained);
  assert.deepEqual(await readUnitAnswer(owner, alias), selected.retained);
  mark('one-original-unit-keeps-two-distinct-native-alias-answers-types-and-comments');

  // Native Review reloads the list for the current Unit. Keep the two stored
  // comments present while revisiting their aliases through the real Player.
  const showOwnList = async (target, present, absent) => {
    const {panel, rows} = await showCommentList(owner, '/test/' + owner.id + '/unit/' + target + '/reviews');
    assert.deepEqual(rows.map(row => row.entry), [present]);
    await panel.getByText(present, {exact: true}).waitFor();
    assert.equal(await panel.getByText(absent, {exact: true}).count(), 0);
  };
  // A fresh controller can prefetch a preceding Unit during initialization.
  // Observe both real reads across reload and navigation.
  const unitReadPaths = [];
  evidence.unitReadPaths = unitReadPaths;
  page.on('request', request => {
    const path = new URL(request.url()).pathname;
    if (request.method() === 'GET' && path.startsWith('/test/' + owner.id + '/unit/') && path.includes('/alias/')) {
      unitReadPaths.push(path);
    }
  });
  const firstRead = observed(page, 'GET', '/test/' + owner.id + '/unit/' + unit + '/alias/' + unit);
  const selectedRead = observed(page, 'GET', '/test/' + owner.id + '/unit/' + unit + '/alias/' + alias);
  await page.reload({waitUntil: 'domcontentloaded'});
  const selectedReply = await selectedRead;
  assert.equal(selectedReply.status(), 200);
  assert.equal(await selectedReply.request().headerValue('authtoken'), owner.token);
  assert.equal((await selectedReply.json()).unitResponseType, responseType);
  assert.ok(new URL(page.url()).pathname.endsWith('/native-test/' + owner.id + '/u/2'));
  await assertPlayer(alias, answer);
  await showOwnList(alias, selectedComment, firstComment);
  await page.screenshot({path: join(output, 'selected-unit-review-after-reload.png')});

  await page.locator('[data-cy=unit-navigation-backward]').click();
  await page.waitForURL(url => url.pathname.endsWith('/native-test/' + owner.id + '/u/1'));
  const firstReply = await firstRead;
  assert.equal(firstReply.status(), 200);
  assert.equal(await firstReply.request().headerValue('authtoken'), owner.token);
  assert.equal((await firstReply.json()).unitResponseType, firstResponseType);
  await page.locator('mat-sidenav.mat-drawer-opened').waitFor({state: 'detached'});
  await assertPlayer(unit, firstAnswer);
  await showOwnList(unit, firstComment, selectedComment);
  await page.screenshot({path: join(output, 'first-unit-review-after-navigation.png')});
  mark('reloading-and-switching-units-restores-only-the-selected-answer-and-review-list');

  for (const path of [first.selectedPath, selected.selectedPath]) {
    await nativeRequest('GET', path, 403, monitor.token);
    await nativeRequest('GET', path + '/reviews', 403, monitor.token);
  }
  const after = JSON.parse(await nativeRequest('GET', groupPath, 200, monitor.token));
  const owned = after.find(row => String(row.testId) === owner.id);
  assert.ok(owned);
  assert.doesNotMatch(JSON.stringify(owned), /Erste Antwort Ä|Eigene Antwort Ω|Aufgabenkommentar Ä/u);
  const byId = rows => rows.sort((a, b) => String(a.testId).localeCompare(String(b.testId)));
  assert.deepEqual(byId(pendingRows(after)), byId(pending));
  evidence.unitSelection = {testNumber: owner.id, originalUnitId: unit, aliases: [unit, alias],
    responseTypes: [firstResponseType, responseType], pendingTestNumbers: pending.map(row => String(row.testId))};
  mark('monitor-status-does-not-expose-owner-unit-data-or-change-pending-peer-state');
}

async function exerciseRunDetail() {
  const groupPath = '/monitor/group/' + encodeURIComponent(groupName) + '/test-sessions';
  const monitor = await signIn('review-group');
  const openedGroup = observed(monitor.page, 'GET', groupPath);
  await monitor.page.getByRole('button', {name: 'Gruppen-Monitor Starten', exact: true}).click();
  const snapshot = await openedGroup;
  assert.equal(snapshot.status(), 200);
  assert.equal(await snapshot.request().headerValue('authtoken'), monitor.token);
  const assigned = (await snapshot.json()).filter(row => row.personLabel === 'review-owner');
  assert.deepEqual(assigned.map(row => row.bookletName).sort(), [otherBooklet, booklet]);
  assert.equal(new Set(assigned.map(row => String(row.personId))).size, 1);
  assert.ok(assigned.every(row => row.testState.status === 'pending' && row.unitName === undefined));
  const pending = assigned.find(row => row.bookletName === otherBooklet);

  const owner = await signIn('review-owner');
  const page = currentPage = owner.page;
  const first = await openTest(owner);
  assert.equal(first.id, String(assigned.find(row => row.bookletName === booklet).testId));
  const firstAnswer = await saveUnitAnswer(first, unit, 'Antwort im ersten Testheft Ä', responseType);
  const firstComment = {entry: 'Kommentar zum ersten Lauf Ä', reviewer: 'Erste Autorin Ä', priority: 1, category: 'content'};
  const firstReview = await saveComment(first, '/test/' + first.id, firstComment.entry, {...firstComment, wholeBooklet: true});
  const afterFirst = JSON.parse(await nativeRequest('GET', groupPath, 200, monitor.token));
  assert.deepEqual(afterFirst.find(row => String(row.testId) === String(pending.testId)), pending);
  await monitor.page.locator('tc-test-session[data-test-id="' + pending.testId + '"]').waitFor();
  mark('starter-opens-the-chosen-test-and-leaves-the-other-booklet-pending');

  const choose = async (target, action) => {
    await page.goto(base + '/app/native-start/starter?ui=original', {waitUntil: 'domcontentloaded'});
    return openTest(owner, target, action);
  };
  const requirePlayerAnswer = async (actor, value) => {
    await actor.page.frameLocator('iframe').locator('input:enabled').waitFor();
    assert.equal(await actor.input.inputValue(), value);
    assert.equal(await actor.input.evaluate(() => window.ownedOpaqueLease), true);
  };
  const bookletList = async (actor, expected) => {
    const {panel, rows} = await showCommentList(actor, '/test/' + actor.id + '/reviews');
    assert.deepEqual(rows.map(row => row.entry), expected);
    assert.equal(await panel.locator('[data-cy=comment-list-unit-comments]').count(), 0);
    const entries = panel.locator('[data-cy=comment-list-booklet-comments]');
    await page.waitForFunction(count =>
      document.querySelectorAll('tc-review-panel [data-cy=comment-list-booklet-comments]').length === count, expected.length);
    assert.deepEqual(await entries.allTextContents(), expected);
    return panel;
  };

  const second = await choose(otherBooklet, 'Starten');
  assert.equal(second.id, String(pending.testId));
  assert.notEqual(first.id, second.id);
  await requirePlayerAnswer(second, '');
  const emptyList = await bookletList(second, []);
  await emptyList.getByRole('button', {name: 'Schließen', exact: true}).click();
  await emptyList.waitFor({state: 'detached'});
  const secondAnswer = await saveUnitAnswer(second, unit, 'Antwort im zweiten Testheft Ω', responseType);
  const secondComment = {entry: 'Kommentar zum zweiten Lauf Ω', reviewer: 'Zweiter Autor Ω', priority: 2, category: 'tech'};
  const secondReview = await saveComment(second, '/test/' + second.id, secondComment.entry, {...secondComment, wholeBooklet: true});
  assert.equal(firstReview.record.person_id, secondReview.record.person_id);
  mark('the-second-native-test-keeps-an-independent-answer-and-booklet-comment-for-the-same-person');

  const selectComment = async (actor, comment) => {
    const panel = await bookletList(actor, [comment.entry]);
    await panel.getByText(comment.entry, {exact: true}).click();
    await panel.getByRole('heading', {name: 'Kommentar bearbeiten', exact: true}).waitFor();
    assert.equal(await panel.locator('[data-cy=comment-diag-reviewer]').inputValue(), comment.reviewer);
    assert.equal(await panel.locator('[data-cy=comment-diag-comment]').inputValue(), comment.entry);
    assert.equal(await panel.locator('[data-cy=comment-diag-currentBklt] input').isChecked(), true);
    assert.equal(await panel.locator('[data-cy=comment-diag-currentUnit] input').isDisabled(), true);
    assert.equal(await panel.locator('[data-cy=comment-diag-priority' + comment.priority + '] input').isChecked(), true);
    for (const category of ['tech', 'content', 'design']) {
      assert.equal(await panel.locator('[data-cy=comment-diag-cat-' + category + '] input').isChecked(), category === comment.category);
    }
    return panel;
  };

  const resumedFirst = await choose(booklet, 'Weiter');
  assert.equal(resumedFirst.id, first.id);
  await requirePlayerAnswer(resumedFirst, firstAnswer.retained.dataParts.answer);
  const firstEditor = await selectComment(resumedFirst, firstComment);
  await page.screenshot({path: join(output, 'first-run-selected-comment.png')});
  const editedText = 'Geänderter erster Kommentar Ä';
  await firstEditor.locator('[data-cy=comment-diag-comment]').fill(editedText);
  const patched = observed(page, 'PATCH', '/test/' + first.id + '/review/' + firstReview.id);
  await firstEditor.locator('[data-cy=comment-diag-submit]').click();
  const edited = await patched;
  assert.equal(edited.status(), 200);
  assert.equal(await edited.request().headerValue('authtoken'), owner.token);
  const edit = edited.request().postDataJSON();
  assert.deepEqual([edit.entry, edit.reviewer, edit.priority, edit.categories],
    [editedText, firstComment.reviewer, firstComment.priority, firstComment.category]);
  await firstEditor.waitFor({state: 'detached'});
  mark('selecting-a-saved-run-comment-prefills-its-metadata-and-patches-only-that-exact-review');

  const resumedSecond = await choose(otherBooklet, 'Weiter');
  assert.equal(resumedSecond.id, second.id);
  await requirePlayerAnswer(resumedSecond, secondAnswer.retained.dataParts.answer);
  await selectComment(resumedSecond, secondComment);
  await page.screenshot({path: join(output, 'second-run-unmodified-comment.png')});
  const firstRecords = JSON.parse(await nativeRequest('GET', '/test/' + first.id + '/reviews', 200, owner.token));
  const secondRecords = JSON.parse(await nativeRequest('GET', '/test/' + second.id + '/reviews', 200, owner.token));
  assert.deepEqual(firstRecords.map(row => [String(row.id), row.entry]), [[firstReview.id, editedText]]);
  assert.deepEqual(secondRecords, [secondReview.record]);
  assert.deepEqual(await readUnitAnswer(first, unit), firstAnswer.retained);
  assert.deepEqual(await readUnitAnswer(second, unit), secondAnswer.retained);

  const otherParticipant = await signIn('review-commenter');
  for (const outsider of [monitor, otherParticipant]) {
    for (const actor of [first, second]) {
      await nativeRequest('GET', '/test/' + actor.id + '/reviews', 403, outsider.token);
      await nativeRequest('GET', '/test/' + actor.id + '/unit/' + unit, 403, outsider.token);
    }
  }
  evidence.runSelection = {testNumbers: [first.id, second.id], booklets: [booklet, otherBooklet], sharedUnit: unit,
    reviewNumbers: [firstReview.id, secondReview.id], pendingSnapshotPreserved: true};
  mark('both-resumed-tests-preserve-their-own-response-and-unauthorized-actors-cannot-read-them');
}


async function exerciseParticipantDetail() {
  const {selected, firstUnit, unanswered, otherPerson} = participantNames;
  const activate = async (name, selectedAlias) => {
    const actor = await openTest(await signIn(name));
    if (selectedAlias === alias) await nextTask(actor);
    const label = selectedAlias === alias ? 'Ausgewählte Aufgabe' : 'Erste Aufgabe';
    await actor.page.frameLocator('iframe[title="' + label + '"]').locator('input:enabled').waitFor();
    return actor;
  };
  const saveAnsweredUnit = async (actor, unitAlias, responseText) => {
    const path = '/test/' + actor.id + '/unit/' + unitAlias + '/state';
    const progress = actor.page.waitForResponse(reply => reply.request().method() === 'PATCH' &&
      new URL(reply.url()).pathname === path &&
      reply.request().postDataJSON().newState.some(state => state.key === 'RESPONSE_PROGRESS' && state.content === 'complete'));
    void progress.catch(() => {});
    const answer = await saveUnitAnswer(actor, unitAlias, responseText, responseType);
    const persistedProgress = await progress;
    assert.equal(persistedProgress.status(), 200);
    assert.equal(await persistedProgress.request().headerValue('authtoken'), actor.token);
    return answer;
  };
  const target = await activate(selected, alias);
  const targetText = 'Ausgewählte Teilnehmerantwort Ä';
  const reviewText = 'Kommentar dieser Testperson Ω';
  const saved = await saveAnsweredUnit(target, alias, targetText);
  const review = await saveComment(target, saved.selectedPath, reviewText);
  const withoutAnswer = await activate(unanswered, alias);
  const onFirst = await activate(firstUnit, unit);
  await saveAnsweredUnit(onFirst, unit, 'Antwort aus der ersten Aufgabe');
  const differentParticipant = await activate(otherPerson, alias);
  const differentAnswer = await saveAnsweredUnit(differentParticipant, alias, 'Antwort der anderen Person');
  const foreign = await activate('review-foreign', alias);

  const monitor = await signIn('review-group');
  const page = currentPage = monitor.page;
  await page.setViewportSize({width: 1440, height: 850});
  const groupPath = '/monitor/group/' + encodeURIComponent(groupName) + '/test-sessions';
  const requested = observed(page, 'GET', groupPath);
  await page.getByRole('button', {name: 'Gruppen-Monitor Starten', exact: true}).click();
  const response = await requested;
  assert.equal(response.status(), 200);
  assert.equal(await response.request().headerValue('authtoken'), monitor.token);
  const roster = await response.json();
  const started = [target, onFirst, withoutAnswer, differentParticipant];
  const expectedUnits = [alias, unit, alias, alias];
  const observedPeople = started.map((actor, index) => {
    const row = roster.find(entry => String(entry.testId) === actor.id);
    assert.ok(row);
    assert.deepEqual([row.personLabel, row.groupName, row.bookletName, row.unitName, row.testState.CONTROLLER],
      [actor.identity.loginName, groupName, booklet, expectedUnits[index], 'RUNNING']);
    return row;
  });
  assert.equal(new Set(observedPeople.map(row => String(row.personId))).size, started.length);
  assert.equal(observedPeople[0].unitState.RESPONSE_PROGRESS, 'complete');
  assert.notEqual(observedPeople[2].unitState.RESPONSE_PROGRESS, 'complete');
  assert.equal(observedPeople[3].unitState.RESPONSE_PROGRESS, 'complete');
  assert.ok(roster.every(row => String(row.testId) !== foreign.id));
  assert.doesNotMatch(JSON.stringify(roster), /Ausgewählte Teilnehmerantwort|Kommentar dieser Testperson|Antwort der anderen Person/u);
  const pending = roster.find(row => row.personLabel === selected && row.bookletName === otherBooklet);
  assert.deepEqual([pending?.testState.status, pending?.unitName], ['pending', undefined]);
  assert.equal(String(pending.personId), String(observedPeople[0].personId));
  mark('monitor-preserves-exact-person-test-group-booklet-unit-and-public-response-progress');

  const rows = page.locator('tc-test-session[data-test-id]');
  const row = id => rows.and(page.locator('[data-test-id="' + id + '"]'));
  const requireVisibleIds = async ids => {
    await page.waitForFunction(expected => JSON.stringify([...document.querySelectorAll('tc-test-session[data-test-id]')]
      .map(element => element.getAttribute('data-test-id')).sort()) === JSON.stringify(expected), [...ids].sort());
  };
  await requireVisibleIds(roster.map(entry => String(entry.testId)));
  const settings = () => page.locator('[data-cy=GM_setting_button]').click();
  const showColumn = async flag => {
    await settings();
    await page.locator('[data-cy=GM_columns_button]').click();
    await page.locator('[data-cy=GM_column_' + flag + '_button]').click();
  };
  await showColumn('group');
  await showColumn('unit');
  const search = page.getByRole('searchbox');
  await search.fill('review-owner');
  await row(pending.testId).waitFor();
  await row(differentParticipant.id).waitFor({state: 'detached'});

  const addFilter = async (field, value, name, subValue) => {
    await settings();
    await page.locator('[data-cy=GM_filter_button]').click();
    await page.locator('[data-cy=GM_add_filter_button]').click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('switch', {name: 'Erweiterter Modus', exact: true}).click();
    await dialog.locator('[data-cy=GM_filtersetting_field]').click();
    await page.getByRole('option', {name: field, exact: true}).click();
    await dialog.getByRole('switch', {name: /^nicht$/iu}).click();
    const input = dialog.locator('[data-cy=comment-diag-value]');
    await input.fill(value);
    await input.press('Tab');
    if (subValue) await dialog.locator('[data-cy=comment-diag-subValue]').fill(subValue);
    await dialog.locator('[data-cy=comment-diag-name]').fill(name);
    await dialog.locator('[data-cy=comment-diag-submit]').click();
    await dialog.waitFor({state: 'detached'});
  };
  await addFilter('Detaillierter Teststatus', 'CONTROLLER', 'Laufende Tests', 'RUNNING');
  await requireVisibleIds([target.id, onFirst.id, withoutAnswer.id]);
  mark('native-participant-and-controller-filters-exclude-pending-and-other-participants');

  await addFilter('Aufgaben-Id', alias, 'Ausgewählte Aufgabe');
  await requireVisibleIds([target.id, withoutAnswer.id]);
  const selectedRow = row(target.id);
  const unansweredRow = row(withoutAnswer.id);
  const complete = '.current-unit [data-mat-icon-name=done_all]';
  await selectedRow.locator(complete).waitFor();
  await unansweredRow.locator('.current-unit h2').waitFor();
  assert.equal(await unansweredRow.locator(complete).count(), 0);
  await selectedRow.locator(complete).hover();
  await page.locator('.cdk-overlay-container').getByText('Fertig beantwortet', {exact: true}).waitFor();
  await page.screenshot({path: join(output, 'selected-unit-two-participants.png')});
  mark('native-unit-filter-distinguishes-answered-and-unanswered-people-on-the-same-unit');

  await search.fill(selected);
  await requireVisibleIds([target.id]);
  assert.equal((await selectedRow.locator('.user').innerText()).trim(), selected);
  assert.equal((await selectedRow.locator('.group').innerText()).trim(), groupLabel);
  assert.equal((await selectedRow.locator('.booklet').innerText()).trim(), 'Eigenes Review-Testheft');
  assert.equal((await selectedRow.locator('.current-unit h2').innerText()).trim(), unit);
  await selectedRow.locator('.current-unit h2').hover();
  await page.locator('.cdk-overlay-container').getByText('Ausgewählte Aufgabe', {exact: true}).waitFor();
  assert.equal(await selectedRow.getByRole('link').count(), 0);
  assert.doesNotMatch(await selectedRow.innerText(), /Teilnehmerantwort|Kommentar dieser Testperson/u);
  await page.screenshot({path: join(output, 'selected-participant-status.png')});

  assert.deepEqual(await readUnitAnswer(target, alias), saved.retained);
  assert.deepEqual(await readUnitAnswer(differentParticipant, alias), differentAnswer.retained);
  assert.equal((await readUnitAnswer(withoutAnswer, alias)).dataParts.answer, undefined);
  const record = JSON.parse(await nativeRequest('GET', saved.selectedPath + '/reviews', 200, target.token));
  assert.deepEqual(record, [review.record]);
  assert.deepEqual([String(review.record.person_id), String(review.record.test_id), review.record.unit_name],
    [String(observedPeople[0].personId), target.id, alias]);
  for (const actor of [monitor, withoutAnswer, foreign]) {
    const denied = await nativeRequest('GET', '/test/' + target.id + '/unit/' + unit + '/alias/' + alias, 403, actor.token);
    assert.doesNotMatch(denied, /Teilnehmerantwort/u);
    await nativeRequest('GET', saved.selectedPath + '/reviews', 403, actor.token);
  }
  evidence.participantSelection = {login: selected, test: target.id, person: String(observedPeople[0].personId),
    group: groupName, booklet, alias, unit, incompletePeerTest: withoutAnswer.id, foreignTest: foreign.id};
  mark('filtered-person-owns-the-selected-answer-and-review-without-exposing-them-to-the-monitor');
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

  if (reportMode) await exerciseWorkspaceReports();
  else if (unitMode) await exerciseUnitDetail();
  else if (runMode) await exerciseRunDetail();
  else if (participantMode) await exerciseParticipantDetail();
  else await exerciseDetail();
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
