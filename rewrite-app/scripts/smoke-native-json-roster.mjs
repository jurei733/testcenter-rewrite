import assert from 'node:assert/strict';
import {readFile, writeFile} from 'node:fs/promises';
import {dirname, join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {launchOwnedNativeParticipant, nativeBrowserReply, nativeFixtureXml as xml,
  withOwnedNativeParticipantBrowser} from './native-participant-browser-fixture.mjs';

const tenantKey = 'owned-rosters';
const workspaceKey = 'owned';
const workspaceLabel = 'Arbeitsbereich der Teilnehmerlisten';
const scope = {tenantKey, workspaceKey};
const rosterPath = '/api/v1/tenants/' + tenantKey + '/workspaces/' + workspaceKey + '/participant-roster';
const exportPath = rosterPath.replace('/participant-roster', '/exports/participant-roster.csv');
const operator = 'owned-roster-operator';
const writer = 'owned-roster-writer';
const reader = 'owned-roster-reader';
const booklet = 'OWNED.BOOKLET';
const unit = 'OWNED.UNIT';
const check = 'OWNED.CHECK';
const group = 'OWNED.GROUP';
const plain = 'Teilnahme Ä';
const coded = 'owned-coded-person';
const empty = 'owned-no-booklet';
const protectedName = 'owned-password-person';
const monitor = 'owned-group-monitor';
const systemCheck = 'owned-system-check';
const code = 'EigenerCode';
const physicalFile = 'owned-testtakers.xml';

async function seed({services, password}) {
  await services.adminAuth.bootstrapAdminUser({username: operator, password});
  await services.platform.createTenant({tenantKey, displayName: 'Owned rosters'});
  await services.platform.createWorkspace({...scope, displayName: workspaceLabel});
  const upload = (fileName, sourceDocument, mediaType = 'application/xml') =>
    services.contentIntake.uploadWorkspaceFile({...scope, fileName, sourceDocument, mediaType});
  const metadata = JSON.stringify({
    $schema: 'https://raw.githubusercontent.com/verona-interfaces/metadata/master/verona-module-metadata.json',
    id: 'owned-roster-player', version: '6.0.4', specVersion: '6.0', metadataVersion: '2.0', type: 'player',
    name: [{lang: 'de', value: 'Eigener Player'}]
  });
  const player = `<!doctype html><script type="application/ld+json">${metadata}</script><main>Eigene Aufgabe</main><script>
    addEventListener('message', event => {
      if (event.source === parent && event.data?.type === 'vopStartCommand') document.querySelector('main').textContent = 'Aufgabe läuft';
    });
    parent.postMessage({type:'vopReadyNotification',metadata:{specVersion:'6.0'}}, '*');
  </script>`;
  await upload('owned-roster-player-6.0.html', player, 'text/html');
  await upload('owned-unit.xml', xml('Unit', 'unit-xml/17.6',
    '<Metadata><Id>' + unit + '</Id><Label>Eigene Aufgabe</Label></Metadata>' +
    '<Definition player="owned-roster-player@6.0.4">Aufgabe</Definition>'));
  const assembled = await upload('owned-booklet.xml', xml('Booklet', 'testcenter-booklet-xml/18.0',
    '<Metadata><Id>' + booklet + '</Id><Label>Eigenes Testheft</Label></Metadata><Units><Unit id="' +
    unit + '" label="Eigene Aufgabe"/></Units>'));
  assert.equal(assembled.workspaceAvailability.status, 'available');
  await upload('owned-check.xml', xml('SysCheck', 'testcenter-syscheck-xml/18.0',
    '<Metadata><Id>' + check + '</Id><Label>Eigener Systemcheck</Label></Metadata>' +
    '<Config skipnetwork="true" savekey="owned-key"><Q id="device" type="string" prompt="Eigenes Gerät"/></Config>'));
}

function physicalRoster(password) {
  return xml('Testtakers', 'testcenter-testtaker-xml/18.0',
    '<Metadata><Description>Eigene Teilnehmerliste</Description></Metadata>' +
    '<CustomTexts><CustomText key="gm_headline">Eigene Gruppenübersicht</CustomText></CustomTexts>' +
    '<Profiles><GroupMonitor><Profile id="all" label="Alle Tests" view="small" blockColumn="hide" autoselectNextBlock="yes">' +
    '<Filter label="Ein Name" type="substring" field="personLabel" value="unused" not="true"/>' +
    '</Profile><Profile id="details" label="Einzelheiten" view="full"/></GroupMonitor></Profiles>' +
    '<Group id="' + group + '" label="Eigene Gruppe" validFor="45">' +
    '<Login name="' + plain + '" mode="run-hot-return"><Booklet>' + booklet + '</Booklet></Login>' +
    '<Login name="' + coded + '" mode="run-hot-return"><Booklet codes="' + code + '">' + booklet + '</Booklet></Login>' +
    '<Login name="' + empty + '" mode="run-hot-return"/>' +
    '<Login name="' + protectedName + '" pw="' + password + '" mode="run-hot-return"><Booklet>' + booklet + '</Booklet></Login>' +
    '<Login name="' + monitor + '" pw="' + password + '" mode="monitor-group"><Profile id="all"/><Profile id="details"/>' +
    '<ViewSettings><monitorBookletVisibility>collapsed</monitorBookletVisibility></ViewSettings></Login>' +
    '<Login name="' + systemCheck + '" pw="' + password + '" mode="sys-check-login"/>' +
    '</Group>');
}

function nativeRuns(sqliteFile) {
  const db = new DatabaseSync(sqliteFile, {readOnly: true});
  try {
    db.exec('PRAGMA busy_timeout=1000');
    return db.prepare(`SELECT n.test_number AS number, n.test_run_id AS runId, n.participant_session_id AS personId,
      s.login_key AS loginKey, s.group_key AS groupKey, r.booklet_key AS bookletKey
      FROM original_test_numbers n JOIN participant_sessions s ON n.participant_session_id=s.participant_session_id
      JOIN test_runs r ON n.test_run_id=r.test_run_id ORDER BY n.test_number`).all().map(row => ({...row}));
  } finally {db.close();}
}

function http(base) {
  return async (path, status, {token, native, body, method = body === undefined ? 'GET' : 'POST'} = {}) => {
    const form = body instanceof FormData;
    const response = await fetch(base + path, {method, headers: {
      ...(token ? (native ? {AuthToken: token} : {Authorization: 'Bearer ' + token}) : {}),
      ...(body === undefined || form ? {} : {'Content-Type': 'application/json'})
    }, ...(body === undefined ? {} : {body: form ? body : JSON.stringify(body)})});
    const bytes = await response.text();
    assert.equal(response.status, status, method + ' ' + path + ' ' + bytes.slice(0, 170));
    return {headers: response.headers, ...(response.headers.get('content-type')?.includes('application/json') ? {json: JSON.parse(bytes)} : {bytes})};
  };
}

async function workspaceCredentials(request, adminToken, username, initialPassword, accessMode) {
  await request('/api/v1/admin/users', 201, {token: adminToken, body: {username, password: initialPassword,
    roleAssignments: [{role: 'workspace_admin', ...scope, accessMode}]}});
  const {sessionToken: token} = (await request('/api/v1/admin/auth/sign-in', 200,
    {body: {username, password: initialPassword}})).json;
  const password = initialPassword + ' new';
  await request('/api/v1/admin/auth/password', 200, {token, body: {password}});
  return {username, password};
}

async function nativeSignIn(page, base, name, password) {
  await page.goto(base + '/app/');
  await page.getByRole('textbox', {name: 'Anmeldename', exact: true}).fill(name);
  const submit = page.locator('[data-cy=login-user]');
  await submit.click();
  await page.getByLabel('Kennwort', {exact: true}).fill(password);
  const accepted = nativeBrowserReply(page, 'PUT', path => path === '/session/login' || path === '/session', 200);
  await submit.click();
  const identity = await (await accepted).json();
  assert.equal(identity.loginName, name);
  return identity;
}

async function originalLink(page, base, name, expected) {
  const response = nativeBrowserReply(page, 'PUT', '/session/login');
  const target = new URL('/#/' + encodeURIComponent(name), base);
  assert.equal(decodeURIComponent(target.hash.slice(2)), name);
  assert.equal(target.search, '');
  await page.goto(target.toString(), {waitUntil: 'domcontentloaded'});
  const reply = await response;
  assert.equal(reply.status(), expected);
  assert.deepEqual(reply.request().postDataJSON(), {name});
  assert.equal(await reply.request().headerValue('authtoken'), null);
  return reply;
}

async function verifyLaunch(page, start, actor) {
  const reply = await start;
  assert.equal(reply.status(), 201);
  assert.deepEqual(reply.request().postDataJSON(), {bookletName: booklet});
  assert.equal(await reply.request().headerValue('authtoken'), actor.token);
  const number = (await reply.text()).trim();
  assert.match(number, /^[1-9][0-9]*$/u);
  await page.waitForURL(url => url.pathname === '/app/native-test/' + number + '/u/1');
  await page.frameLocator('iframe.unitHost').getByText('Aufgabe läuft', {exact: true}).waitFor();
  return {number, name: actor.loginName, token: actor.token};
}

await withOwnedNativeParticipantBrowser({scenario: 'native-json-roster', seed,
  async run({browser, base, password, output, sqliteFile}) {
    const request = http(base);
    const errors = [];
    let lastPage;
    let stage = 'administrator sign-in';
    const page = async (width = 1280) => {
      lastPage = await browser.newPage({viewport: {width, height: 844}, locale: 'de-DE'});
      lastPage.setDefaultTimeout(15000);
      lastPage.on('pageerror', error => errors.push(String(error)));
      return lastPage;
    };
    try {
      const {sessionToken: adminToken} = (await request('/api/v1/admin/auth/sign-in', 200,
        {body: {username: operator, password}})).json;
      const writable = await workspaceCredentials(request, adminToken, writer, password, 'read_write');
      const admin = await page();
      await admin.goto(base + '/app/ops?ui=original');
      await admin.locator('#adminUsername').fill(writable.username);
      await admin.locator('#adminPassword').fill(writable.password);
      const authenticated = nativeBrowserReply(admin, 'POST', '/api/v1/admin/auth/sign-in', 200);
      await admin.locator('#adminSignInButton').click();
      const {sessionToken: token} = await (await authenticated).json();
      await admin.waitForURL(url => url.pathname === '/app/operator-start');
      const card = admin.locator('[data-cy="workspace-card-' + workspaceLabel + '"] button');
      await card.click();
      const files = admin.locator('#originalWorkspaceFiles[aria-busy=false]');
      await files.waitFor();
      const number = new URL(admin.url()).pathname.match(/^\/app\/admin\/([1-9][0-9]*)\/files$/u)?.[1];
      assert.ok(number);

      stage = 'protected compatibility import';
      const tsv = ['login\tgroup\tbooklet\tname',
        'legacy-ada\tgroup:tsv\t' + booklet + '\tÄda TSV', 'legacy-ben\tgroup:tsv\t\tBen TSV'].join('\n');
      const json = JSON.stringify({groups: [{groupKey: 'group:json-entry', booklets: [{bookletKey: booklet,
        participants: [{loginKey: 'legacy-json', displayName: 'Json Entry', executionMode: 'run-review'}]}]}]});
      await request(rosterPath, 401, {body: {rosterText: json}});
      await request(rosterPath, 401);
      await request(exportPath, 401);
      const importedTsv = (await request(rosterPath, 201, {token, body: {rosterText: tsv}})).json;
      const importedJson = (await request(rosterPath, 201, {token, body: {rosterText: json}})).json;
      assert.deepEqual([importedTsv.importedCount, importedJson.importedCount], [2, 1]);
      const row = value => [value.loginKey, value.groupKey, value.bookletKey, value.displayName, value.executionMode];
      assert.deepEqual(importedTsv.items.map(row), [['legacy-ada', 'group:tsv', booklet, 'Äda TSV', 'run-hot-return'],
        ['legacy-ben', 'group:tsv', null, 'Ben TSV', 'run-hot-return']]);
      assert.deepEqual(importedJson.items.map(row), [...importedTsv.items.map(row),
        ['legacy-json', 'group:json-entry', booklet, 'Json Entry', 'run-review']]);
      assert.deepEqual(importedJson.items.slice(0, 2).map(item => item.participantRosterEntryId),
        importedTsv.items.map(item => item.participantRosterEntryId));
      const beforePhysical = (await request(rosterPath, 200, {token})).json;
      assert.deepEqual(beforePhysical.items, importedJson.items);
      await request(rosterPath, 400, {token, body: {rosterText: '{"groups":"not a roster"}'}});
      assert.deepEqual((await request(rosterPath, 200, {token})).json, beforePhysical);
      assert.deepEqual(nativeRuns(sqliteFile), []);
      const compatibility = await page(390);
      const deniedCompatibility = await originalLink(compatibility, base, 'legacy-json', 400);
      assert.match(await deniedCompatibility.text(), /No Login for/);
      assert.equal(await compatibility.locator('iframe.unitHost').count(), 0);

      stage = 'scoped native file import and download';
      lastPage = admin;
      const readable = await workspaceCredentials(request, adminToken, reader, password, 'read_only');
      const {sessionToken: readerToken} = (await request('/api/v1/admin/auth/sign-in', 200,
        {body: readable})).json;
      await request(rosterPath, 403, {token: readerToken, body: {rosterText: json}});

      const source = physicalRoster(password);
      const file = Buffer.from(source);
      const nativeWorkspace = '/workspace/' + number;
      const multipart = new FormData();
      multipart.append('file', new Blob([file], {type: 'application/xml'}), physicalFile);
      await request(nativeWorkspace + '/file', 403, {token: readerToken, native: true, body: multipart});
      const uploaded = nativeBrowserReply(admin, 'POST', nativeWorkspace + '/file');
      await admin.locator('[data-cy=upload-file-select]').setInputFiles({name: physicalFile, mimeType: 'application/xml', buffer: file});
      const report = await uploaded;
      assert.equal(report.status(), 201, await report.text());
      assert.equal(await report.request().headerValue('authtoken'), token);
      assert.match(await report.request().headerValue('content-type'), /^multipart\/form-data; boundary=/u);
      await admin.locator('[data-cy=close-upload-report]').click();
      const rosterTitle = admin.locator('mat-panel-title').getByText('Teilnehmerlisten', {exact: true});
      await files.locator(rosterTitle).waitFor();
      const rosterPanel = files.locator('mat-expansion-panel').filter({has: rosterTitle});
      const fileButton = rosterPanel.getByRole('button', {name: physicalFile, exact: true});
      await fileButton.waitFor();
      const download = admin.waitForEvent('download');
      const actualFile = nativeBrowserReply(admin, 'GET', nativeWorkspace + '/file/Testtakers/' + physicalFile);
      await fileButton.click();
      const received = await download;
      assert.equal(received.suggestedFilename(), physicalFile);
      assert.deepEqual(await readFile(await received.path()), file);
      assert.equal((await actualFile).status(), 200);

      stage = 'saved roster and CSV';
      const saved = (await request(rosterPath, 200, {token})).json;
      for (const imported of beforePhysical.items) assert.ok(saved.items.some(candidate => candidate.participantRosterEntryId === imported.participantRosterEntryId));
      assert.ok(saved.items.some(item => item.loginKey === plain && item.groupKey === group && item.bookletKey === booklet && item.validForMinutes === 45));
      const [groupMonitor, systemChecker] = [monitor, systemCheck].map(name => saved.operationalLoginCandidates.find(item => item.loginKey === name));
      assert.deepEqual([groupMonitor.loginMode, systemChecker.loginMode], ['monitor-group', 'sys-check-login']);
      assert.deepEqual([groupMonitor.profileIds, groupMonitor.monitorBookletVisibility, groupMonitor.validForMinutes], [['all','details'], 'collapsed', 45]);
      assert.equal(groupMonitor.customTexts.gm_headline, 'Eigene Gruppenübersicht');
      assert.equal(JSON.stringify(saved).includes(password), false);
      const exported = await request(exportPath, 200, {token});
      assert.equal(exported.headers.get('content-type'), 'text/csv; charset=utf-8');
      assert.match(exported.headers.get('content-disposition'), /owned-participant-roster\.csv/u);
      assert.match(exported.bytes, /^tenantKey,workspaceKey,participantRosterEntryId,loginKey,executionMode,groupKey,/u);
      for (const item of saved.items) assert.ok(exported.bytes.includes('"' + item.loginKey + '"'));
      for (const value of ['Äda TSV', 'Ben TSV', 'Json Entry', 'group:json-entry', booklet]) assert.ok(exported.bytes.includes('"' + value + '"'));
      assert.equal(exported.bytes.includes(password), false);
      assert.equal(exported.bytes.includes('"' + monitor + '"'), false);
      assert.deepEqual(nativeRuns(sqliteFile), []);

      stage = 'direct native link';
      const directPage = await page(390);
      const directStart = nativeBrowserReply(directPage, 'PUT', '/test');
      const directIdentity = await (await originalLink(directPage, base, plain, 200)).json();
      assert.deepEqual(directIdentity.access.test, [booklet]);
      const directRun = await verifyLaunch(directPage, directStart, directIdentity);
      await request(rosterPath, 401, {token: directRun.token});

      stage = 'code protected native link';
      const codedPage = await page(390);
      const beforeCode = await (await originalLink(codedPage, base, coded, 200)).json();
      assert.deepEqual(beforeCode.flags, ['codeRequired']);
      assert.deepEqual(beforeCode.claims, {});
      await request('/test', 403, {token: beforeCode.token, native: true, method: 'PUT', body: {bookletName: booklet}});
      assert.equal(nativeRuns(sqliteFile).length, 1);
      const codeInput = codedPage.getByRole('textbox', {name: 'Code', exact: true});
      await codeInput.fill(code);
      const codedStart = nativeBrowserReply(codedPage, 'PUT', '/test');
      const permission = nativeBrowserReply(codedPage, 'PUT', '/session/person', 200);
      await codedPage.getByRole('button', {name: 'Anmelden', exact: true}).click();
      const afterCode = await (await permission).json();
      assert.equal(afterCode.loginName, coded);
      assert.notEqual(afterCode.token, beforeCode.token);
      const codedRun = await verifyLaunch(codedPage, codedStart, afterCode);

      stage = 'empty and password protected native links';
      const emptyPage = await page();
      const defaultItem = await (await originalLink(emptyPage, base, empty, 200)).json();
      assert.deepEqual(defaultItem.claims, {});
      await emptyPage.getByText('Für diese Anmeldung wurde kein Test gefunden.', {exact: true}).waitFor();
      assert.equal(await emptyPage.locator('iframe.unitHost').count(), 0);
      assert.equal(nativeRuns(sqliteFile).length, 2);

      const passwordPage = await page();
      assert.match(await (await originalLink(passwordPage, base, protectedName, 400)).text(), /with this password/u);
      assert.equal(nativeRuns(sqliteFile).length, 2);
      const protectedActor = await launchOwnedNativeParticipant(passwordPage, base, protectedName, password, booklet);
      await passwordPage.frameLocator('iframe.unitHost').getByText('Aufgabe läuft', {exact: true}).waitFor();
      const protectedRun = {number: protectedActor.id, name: protectedName, token: protectedActor.token};

      stage = 'group monitor role';
      const monitorPage = await page();
      const monitorActor = await nativeSignIn(monitorPage, base, monitor, password);
      assert.ok(monitorActor.claims.testGroupMonitor.some(item => item.id === group));
      const sessionsPath = '/monitor/group/' + group + '/test-sessions';
      const snapshot = nativeBrowserReply(monitorPage, 'GET', sessionsPath, 200);
      await monitorPage.locator('[data-cy=gm-card-0]').getByRole('button', {name: 'Gruppen-Monitor Starten', exact: true}).click();
      await monitorPage.waitForURL(url => url.pathname === '/app/group-monitor/' + group + '/all');
      const rows = await (await snapshot).json();
      const expected = [directRun, codedRun, protectedRun];
      assert.deepEqual(rows.map(item => String(item.testId)).sort(), expected.map(item => item.number).sort());
      await monitorPage.getByRole('heading', {name: 'IQB-Testcenter Eigene Gruppenübersicht - Eigene Gruppe', exact: true}).waitFor();

      stage = 'system check role';
      const checkPage = await page();
      const checkActor = await nativeSignIn(checkPage, base, systemCheck, password);
      assert.deepEqual(checkActor.claims.sysCheck.map(item => [String(item.workspaceId), item.id]), [[number, check]]);
      const checkPath = '/app/check/' + number + '/' + check + '/w';
      await checkPage.waitForURL(url => url.pathname === checkPath);
      await checkPage.getByText('Eigener Systemcheck', {exact: true}).first().waitFor();

      const native = nativeRuns(sqliteFile);
      assert.deepEqual(native.map(item => [String(item.number), item.loginKey, item.groupKey, item.bookletKey]),
        expected.map(item => [item.number, item.name, group, booklet]));
      assert.equal(new Set(native.map(item => item.personId)).size, 3);
      assert.equal(new Set(native.map(item => item.runId)).size, 3);

      stage = 'owned and foreign numeric bookmarks';
      const bookmark = base + '/#' + '/t/' + directRun.number + '/u/1';
      const target = '/test/' + directRun.number;
      const ownerRead = nativeBrowserReply(directPage, 'GET', target, 200);
      await directPage.goto(bookmark);
      assert.equal(await (await ownerRead).request().headerValue('authtoken'), directRun.token);
      await directPage.frameLocator('iframe.unitHost').getByText('Aufgabe läuft', {exact: true}).waitFor();
      const foreignRead = nativeBrowserReply(codedPage, 'GET', target);
      await codedPage.goto(bookmark);
      const denied = await foreignRead;
      assert.equal(denied.status(), 403);
      assert.equal(await denied.request().headerValue('authtoken'), codedRun.token);
      assert.equal(await codedPage.locator('iframe.unitHost').count(), 0);

      assert.deepEqual(nativeRuns(sqliteFile), native);
      assert.deepEqual(errors, []);
      await admin.screenshot({path: join(output, 'native-workspace-roster.png')});
      await writeFile(join(output, 'result.json'), JSON.stringify({browser: browser.version(), passed: true,
        tenantKey, workspaceKey, numericWorkspace: number, compatibilityRows: beforePhysical.items.map(row),
        nativeRosterRows: saved.items.length, exactNativeRuns: native, profileIds: groupMonitor.profileIds,
        sourceBookmarkCases: ['encoded-direct-login', 'code-protected-direct-login', 'password-required', 'no-booklet', 'owned-numeric-run'],
        foreignBookmarkRejected: true, errors}, null, 2) + '\n');
      console.log('native_json_roster=protected-json-tsv-xml,scoped-native-modes,source-bookmarks,exact-run-ownership:passed');
    } catch (error) {
      const artifacts = process.env.UI_SMOKE_ARTIFACT_DIR ? dirname(output) : output;
      await lastPage?.screenshot({path: join(artifacts, 'failure.png')}).catch(() => undefined);
      await writeFile(join(artifacts, 'failure.json'), JSON.stringify({stage, error: String(error), errors}, null, 2) + '\n');
      throw new Error(stage, {cause: error});
    }
  }
});
