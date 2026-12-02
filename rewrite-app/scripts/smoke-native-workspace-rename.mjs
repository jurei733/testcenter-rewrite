import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {dirname, join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {fetchHeldSmokeRoute} from './fetch-held-smoke-route.mjs';
import {raceWithSmokeDeadline} from './smoke-deadline.mjs';
import {nativeBrowserReply, withOwnedNativeParticipantBrowser} from './native-participant-browser-fixture.mjs';

const root = 'owned-rename-root';
const reader = 'owned-rename-reader';
const writer = 'owned-rename-writer';
const tenantKey = 'owned-rename';
const otherTenantKey = 'owned-rename-foreign';
const admin = '/api/v1/admin';
const platform = '/api/v1/platform';
const workspaces = tenant => '/api/v1/tenants/' + tenant + '/workspaces';
const cases = [1280, 390].map(width => ({width, targetKey: 'target-' + width, otherKey: 'neighbor-' + width,
  oldName: 'Atlas ' + width, otherName: 'Birke ' + width, conflict: 'Belegter Name ' + width,
  finalName: 'Zielname Ä ' + width}));

async function seed({services, password}) {
  await services.adminAuth.bootstrapAdminUser({username: root, password});
  await services.platform.createTenant({tenantKey, displayName: 'Eigener Mandant'});
  await services.platform.createTenant({tenantKey: otherTenantKey, displayName: 'Fremder Mandant'});
  for (const {targetKey, otherKey, oldName, otherName} of cases) {
    await services.platform.createWorkspace({tenantKey, workspaceKey: targetKey, displayName: oldName});
    await services.platform.createWorkspace({tenantKey: otherTenantKey, workspaceKey: otherKey, displayName: otherName});
  }
}

function persisted(sqliteFile) {
  const db = new DatabaseSync(sqliteFile, {readOnly: true});
  try {
    db.exec('PRAGMA busy_timeout=1000');
    const ids = db.prepare('SELECT workspace_id AS id, workspace_number AS number FROM original_workspace_numbers');
    ids.setReadBigInts(true);
    const numbers = new Map(ids.all().map(row => [row.id, String(row.number)]));
    const audits = db.prepare(`SELECT actor_admin_user_id AS actor, subject_admin_user_id AS subject, details_json AS details
      FROM admin_audit_events WHERE event_type='workspace_renamed' ORDER BY occurred_at, admin_audit_event_id`).all()
      .map(row => ({actor: row.actor, subject: row.subject, ...JSON.parse(row.details)}));
    return {numbers, audits};
  } finally {db.close();}
}

function http(base) {
  return async (path, status, {token, native, body, method = body === undefined ? 'GET' : 'POST'} = {}) => {
    const reply = await fetch(base + path, {method, headers: {
      ...(token ? (native ? {AuthToken: token} : {Authorization: 'Bearer ' + token}) : {}),
      ...(body === undefined ? {} : {'Content-Type': 'application/json'})
    }, ...(body === undefined ? {} : {body: JSON.stringify(body)})});
    const bytes = await reply.text();
    assert.equal(reply.status, status, method + ' ' + path + ' ' + bytes.slice(0, 150));
    return {headers: reply.headers, ...(reply.headers.get('content-type')?.includes('application/json') ? {json: JSON.parse(bytes)} : {bytes})};
  };
}

async function signIn(page, base, credentials) {
  await page.goto(base + '/app/ops?ui=original');
  const signed = nativeBrowserReply(page, 'POST', admin + '/auth/sign-in', 200);
  await page.locator('#adminUsername').fill(credentials.username);
  await page.locator('#adminPassword').fill(credentials.password);
  await page.locator('#adminSignInButton').click();
  const identity = await (await signed).json();
  await page.waitForURL(url => url.pathname === '/app/operator-start');
  return identity;
}

async function workspaceOperator(request, rootToken, username, initialPassword, accessMode) {
  const signIn = password => request(admin + '/auth/sign-in', 200, {body: {username, password}});
  await request(admin + '/users', 201, {token: rootToken, body: {username, password: initialPassword,
    roleAssignments: cases.map(({targetKey: workspaceKey}) => ({role: 'workspace_admin', tenantKey, workspaceKey, accessMode}))}});
  const temp = (await signIn(initialPassword)).json.sessionToken;
  const password = initialPassword + ' new';
  await request(admin + '/auth/password', 200, {token: temp, body: {password}});
  return {username, password, token: (await signIn(password)).json.sessionToken};
}

function visibleFocus(locator) {
  return locator.evaluate(element => {
    const box = element.getBoundingClientRect();
    const focused = document.activeElement === element && element.matches(':focus-visible');
    return focused && box.width > 0 && box.height > 0 && box.left >= 0 && box.top >= 0 &&
      box.right <= innerWidth && box.bottom <= innerHeight &&
      element.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2));
  });
}

async function exercise({browser, base, password, output, sqliteFile, request, setup, readonly, writable, scenario, errors}) {
  const {width, targetKey, otherKey, oldName, otherName, conflict, finalName} = scenario;
  const page = await browser.newPage({viewport: {width, height: 844}, locale: 'de-DE', timezoneId: 'Europe/Berlin',
    deviceScaleFactor: 1, colorScheme: 'light'});
  page.setDefaultTimeout(15000);
  page.on('pageerror', error => errors.push(String(error)));
  let releaseHeld = () => {};
  let stage = 'native directory';
  try {
    const session = await signIn(page, base, {username: root, password});
    const administrator = session.adminUser.adminUserId;
    const token = session.sessionToken;
    assert.notEqual(token, setup.sessionToken);
    const original = (path, status = 200, options) => request(path, status, {token, native: true, ...options});
    const canonical = (path, status = 200) => request(path, status, {token});
    const load = async (tenant, key) => (await canonical(workspaces(tenant))).json.items.find(item => item.workspaceKey === key);
    const target = await load(tenantKey, targetKey);
    const other = await load(otherTenantKey, otherKey);
    await original('/workspaces');
    const {numbers} = persisted(sqliteFile);
    const number = numbers.get(target.workspaceId);
    const otherNumber = numbers.get(other.workspaceId);
    assert.match(number, /^[1-9][0-9]*$/u);
    assert.match(otherNumber, /^[1-9][0-9]*$/u);
    assert.notEqual(number, otherNumber);
    const path = '/workspace/' + number;
    const overview = workspaces(tenantKey) + '/' + targetKey;
    const audit = () => persisted(sqliteFile).audits.filter(item => item.workspaceNumber === number);
    const snapshot = async () => {
      const list = (await original('/workspaces')).json;
      const rows = [number, otherNumber].map(id => list.find(row => String(row.id) === id));
      assert.ok(rows.every(Boolean));
      const grants = await Promise.all([path, '/workspace/' + otherNumber].map(route => original(route + '/users').then(value => value.json)));
      return {rows, grants};
    };

    const baseline = await snapshot();
    const storedAudit = audit();
    const renameOptions = {method: 'PATCH', body: {name: 'Unzulässiger Name ' + width}};
    await request(path, 401, {native: true, ...renameOptions});
    await original(path, 403, {...renameOptions, token: readonly.token});
    await original(path, 403, {...renameOptions, token: writable.token});
    const absent = '99999999';
    assert.ok(![...numbers.values()].includes(absent));
    await original('/workspace/' + absent, 400, renameOptions);
    assert.deepEqual(await snapshot(), baseline);
    assert.deepEqual(audit(), storedAudit);
    assert.equal((await canonical(overview)).json.workspaceOverview.workspace.displayName, oldName);

    const attempts = [];
    page.on('request', request => {
      if (new URL(request.url()).pathname === path && request.method() === 'PATCH') attempts.push(request.postDataJSON());
    });
    await page.locator('[data-cy=goto-superadmin-settings]').click();
    const directory = page.locator('#originalSystemAdministration[aria-busy="false"]');
    await directory.waitFor();
    await page.locator('[data-cy="superadmin-tabs:workspaces"]').click();
    const row = id => directory.locator('[data-workspace-id="' + id + '"]');
    await row(number).getByText(oldName, {exact: true}).waitFor();
    await row(otherNumber).getByText(otherName, {exact: true}).waitFor();
    const grant = nativeBrowserReply(page, 'GET', path + '/users', 200);
    await row(number).click();
    const grants = await (await grant).json();
    assert.deepEqual(grants, baseline.grants[0]);
    assert.deepEqual(grants.filter(item => [reader, writer].includes(item.name)).map(item => [item.name, item.role]),
      [[reader, 'RO'], [writer, 'RW']]);

    stage = 'cancel without writing';
    const rename = page.locator('[data-cy=rename-workspace]');
    const dialog = page.getByRole('dialog').filter({has: page.locator('#originalAdministrationName')});
    const field = dialog.locator('#originalAdministrationName');
    await rename.press('Enter');
    await field.waitFor();
    assert.equal(await field.inputValue(), '');
    await field.fill('ab');
    await dialog.locator('#originalAdministrationEditorSave:disabled').waitFor();
    await field.fill('Nicht speichern');
    await page.keyboard.press('Escape');
    await dialog.waitFor({state: 'detached'});
    assert.equal(await visibleFocus(rename), true);
    assert.deepEqual(attempts, []);
    assert.deepEqual(await snapshot(), baseline);
    assert.deepEqual(audit(), storedAudit);

    stage = 'real stale-directory conflict';
    await page.keyboard.press('Enter');
    await field.waitFor();
    const originalEditor = await dialog.elementHandle();
    await original('/workspace/' + otherNumber, 200, {token: setup.sessionToken, method: 'PATCH', body: {name: conflict}});
    await row(otherNumber).getByText(otherName, {exact: true}).waitFor();
    const before = await snapshot();
    assert.equal(before.rows[1].name, conflict);
    assert.deepEqual(before.grants, baseline.grants);
    const rejected = nativeBrowserReply(page, 'PATCH', path);
    await field.fill(conflict);
    await field.press('Enter');
    const denial = await rejected;
    assert.equal(denial.status(), 409);
    assert.equal(await denial.request().headerValue('authtoken'), token);
    assert.equal(await denial.text(), 'Workspace with name `' + conflict + '` already exists!');
    const error = dialog.getByRole('alert');
    await error.getByText('Dieser Name ist bereits vergeben. Geben Sie einen anderen Namen ein.', {exact: true}).waitFor();
    assert.equal(await originalEditor.evaluate(element => element.isConnected), true);
    assert.equal(await field.inputValue(), conflict);
    assert.equal(await field.isEditable(), true);
    assert.equal(await field.getAttribute('aria-describedby'), 'originalAdministrationEditorError');
    assert.equal(await visibleFocus(field), true);
    assert.deepEqual(await snapshot(), before);
    assert.deepEqual(audit(), storedAudit);
    await page.screenshot({path: join(output, width + '-rename-conflict.png')});

    stage = 'keyboard retry and duplicate mutation guard';
    await page.keyboard.press('Home');
    await page.keyboard.press('Shift+End');
    await page.keyboard.insertText(finalName);
    assert.equal(await field.inputValue(), finalName);

    const held = Promise.withResolvers();
    const returned = Promise.withResolvers();
    releaseHeld = returned.resolve;
    void held.promise.catch(() => {});
    await page.route(base + path, async route => {
      if (route.request().method() !== 'PATCH') return route.continue();
      try {
        const response = await fetchHeldSmokeRoute(route);
        held.resolve(response.status());
        await returned.promise;
        await route.fulfill({response});
      } catch (error) {held.reject(error); throw error;}
    });
    const accepted = nativeBrowserReply(page, 'PATCH', path);
    await field.press('Enter');
    assert.equal(await raceWithSmokeDeadline(held.promise, 8000, () => {throw Error('The successful server response was never held');}), 200);
    await dialog.locator('#originalAdministrationEditorSave:disabled').waitFor();
    for (let attempt = 0; attempt < 4; attempt++) await page.keyboard.press('Enter');
    await page.keyboard.press('Escape');
    assert.equal(await originalEditor.evaluate(element => element.isConnected), true);
    assert.equal(await field.isEditable(), false);
    assert.deepEqual(attempts, [{name: conflict}, {name: finalName}]);
    releaseHeld();
    const success = await accepted;
    assert.equal(success.status(), 200);
    assert.equal(await success.request().headerValue('authtoken'), token);
    await dialog.waitFor({state: 'detached'});
    await row(number).getByText(finalName, {exact: true}).waitFor();
    await row(otherNumber).getByText(conflict, {exact: true}).waitFor();
    await page.getByText('Arbeitsbereich geändert', {exact: true}).waitFor();
    const add = page.locator('[data-cy=add-workspace]');
    await page.waitForFunction(() => document.activeElement?.getAttribute('data-cy') === 'add-workspace');
    assert.equal(await visibleFocus(add), true);
    await page.screenshot({path: join(output, width + '-rename-success.png')});
    await page.keyboard.press('Enter');
    await dialog.getByRole('heading', {name: 'Neuer Arbeitsbereich', exact: true}).waitFor();
    await page.keyboard.press('Escape');
    await dialog.waitFor({state: 'detached'});

    stage = 'protected audit and browser reload';
    const after = await snapshot();
    assert.deepEqual(after, {rows: [{...before.rows[0], name: finalName}, before.rows[1]], grants: before.grants});
    const updated = (await canonical(overview)).json.workspaceOverview.workspace;
    assert.deepEqual([updated.workspaceKey, updated.workspaceId, updated.tenantId, updated.displayName],
      [targetKey, target.workspaceId, target.tenantId, finalName]);
    assert.deepEqual(audit(), [...storedAudit, {actor: administrator, subject: null, native: true,
      tenantId: target.tenantId, workspaceId: target.workspaceId, workspaceNumber: number}]);
    assert.equal(persisted(sqliteFile).numbers.get(target.workspaceId), number);
    const tenantCsv = await canonical(platform + '/tenants.csv');
    const workspaceCsv = await canonical(workspaces(tenantKey) + '.csv');
    assert.match(tenantCsv.headers.get('content-disposition'), /tenants\.csv/u);
    assert.match(tenantCsv.bytes, /^tenantKey,displayName,status,tenantId,createdAt/u);
    assert.match(workspaceCsv.headers.get('content-disposition'), /owned-rename-workspaces\.csv/u);
    assert.match(workspaceCsv.bytes, /^tenantKey,workspaceKey,displayName,status,workspaceId,createdAt,latestFileModificationAt/u);
    assert.ok(workspaceCsv.bytes.includes('"' + targetKey + '","' + finalName + '"'));
    assert.equal(workspaceCsv.bytes.includes('"' + otherKey + '"'), false);

    const reloaded = nativeBrowserReply(page, 'GET', '/workspaces', 200);
    await page.reload();
    assert.equal(await (await reloaded).request().headerValue('authtoken'), token);
    await row(number).getByText(finalName, {exact: true}).waitFor();
    assert.equal(await row(number).getByText(oldName, {exact: true}).count(), 0);
    assert.deepEqual(attempts, [{name: conflict}, {name: finalName}]);

    stage = 'scoped operator reopening renamed numeric identity';
    const operator = await browser.newPage({viewport: {width, height: 844}, locale: 'de-DE'});
    operator.setDefaultTimeout(15000);
    operator.on('pageerror', error => errors.push(String(error)));
    try {
      const scoped = await signIn(operator, base, writable);
      const card = operator.locator('[data-cy="workspace-card-' + finalName + '"] button');
      await card.click();
      await operator.waitForURL(url => url.pathname === '/app/admin/' + number + '/files');
      await operator.locator('#originalWorkspaceFiles[aria-busy=false]').waitFor();
      await original(path, 403, {...renameOptions, token: scoped.sessionToken});
      assert.deepEqual(await snapshot(), after);
    } finally {await operator.close();}
    console.log('native_workspace_rename=' + width + ':real-409:keyboard-retry:one-write:exact-scope-reload');
    return {width, exactWorkspace: number, pairedForeignWorkspace: otherNumber, attempts,
      statuses: [409, 200], successfulAuditCount: audit().length - storedAudit.length,
      editorRetainedConflictAndFocus: true, sameNumericIdentityAfterReload: true, scopedWriteDenied: true};
  } catch (error) {
    const artifacts = process.env.UI_SMOKE_ARTIFACT_DIR ? dirname(output) : output;
    await page.screenshot({path: join(artifacts, 'failure.png')}).catch(() => undefined);
    await writeFile(join(artifacts, 'failure.json'), JSON.stringify({width, stage, error: String(error), errors}, null, 2) + '\n');
    throw new Error(width + ' ' + stage, {cause: error});
  } finally {
    releaseHeld();
    await page.unrouteAll({behavior: 'ignoreErrors'});
    await page.close();
  }
}

await withOwnedNativeParticipantBrowser({scenario: 'native-workspace-rename', seed,
  async run({browser, base, password, output, sqliteFile}) {
    const request = http(base);
    const setup = (await request(admin + '/auth/sign-in', 200, {body: {username: root, password}})).json;
    const readonly = await workspaceOperator(request, setup.sessionToken, reader, password, 'read_only');
    const writable = await workspaceOperator(request, setup.sessionToken, writer, password, 'read_write');
    const errors = [];
    const results = [];
    for (const scenario of cases) {
      results.push(await exercise({browser, base, password, output, sqliteFile, request, setup, readonly, writable, scenario, errors}));
    }
    assert.deepEqual(errors, []);
    await writeFile(join(output, 'result.json'), JSON.stringify({browser: browser.version(), passed: true, results, errors}, null, 2) + '\n');
  }
});
