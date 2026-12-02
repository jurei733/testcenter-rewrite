import assert from 'node:assert/strict';
import {readFile, writeFile} from 'node:fs/promises';
import {dirname, join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {nativeBrowserReply, withOwnedNativeParticipantBrowser} from './native-participant-browser-fixture.mjs';

const root = 'owned-access-root';
const operator = 'owned-scope-operator';
const tenantKey = 'owned-access';
const foreignTenant = 'owned-foreign';
const primary = {tenantKey, workspaceKey: 'primary', label: 'Eigener Arbeitsbereich'};
const secondary = {tenantKey, workspaceKey: 'secondary', label: 'Weiterer Arbeitsbereich'};
const foreign = {tenantKey: foreignTenant, workspaceKey: 'foreign', label: 'Fremder Arbeitsbereich'};
const baseFile = 'owned-original.bin';
const writeFileName = 'owned-written.bin';
const bytes = Buffer.from([80, 0, 0xff, 0x7f, 0xc3, 0xa4]);
const written = Buffer.from([87, 0, 0x7f, 0xc3, 0xb6]);
const fileType = 'application/octet-stream';

async function seed({services, password}) {
  await services.adminAuth.bootstrapAdminUser({username: root, password});
  await services.platform.createTenant({tenantKey, displayName: 'Owned access tenant'});
  await services.platform.createTenant({tenantKey: foreignTenant, displayName: 'Foreign access tenant'});
  for (const workspace of [primary, secondary, foreign]) {
    const {tenantKey, workspaceKey, label} = workspace;
    await services.platform.createWorkspace({tenantKey, workspaceKey, displayName: label});
    await services.contentIntake.uploadWorkspaceFile({tenantKey, workspaceKey, fileName: baseFile,
      sourceDocument: 'data:' + fileType + ';base64,' + bytes.toString('base64'), mediaType: fileType});
  }
}

function exactNumber(sqliteFile, type, id) {
  const db = new DatabaseSync(sqliteFile, {readOnly: true});
  try {
    db.exec('PRAGMA busy_timeout=1000');
    const query = type === 'admin'
      ? 'SELECT admin_number AS number FROM original_admin_numbers WHERE admin_user_id = ?'
      : 'SELECT workspace_number AS number FROM original_workspace_numbers WHERE workspace_id = ?';
    const statement = db.prepare(query);
    statement.setReadBigInts(true);
    const row = statement.get(id);
    assert.ok(row, 'Expected a persisted native numeric identity');
    return String(row.number);
  } finally {db.close();}
}

function http(base) {
  return async (path, status, {token, native = false, method, body} = {}) => {
    method ??= body === undefined ? 'GET' : 'POST';
    const multipart = body instanceof FormData;
    const response = await fetch(base + path, {method, headers: {
      ...(token ? (native ? {AuthToken: token} : {Authorization: 'Bearer ' + token}) : {}),
      ...(body === undefined || multipart ? {} : {'Content-Type': 'application/json'})
    }, ...(body === undefined ? {} : {body: multipart ? body : JSON.stringify(body)})});
    const result = await response.text();
    assert.equal(response.status, status, method + ' ' + path + ' ' + result.slice(0, 150));
    return response.headers.get('content-type')?.includes('application/json') ? JSON.parse(result) : result;
  };
}

function multipart(fileName, data) {
  const body = new FormData();
  body.append('file[]', new Blob([data], {type: fileType}), fileName);
  return body;
}

const adminPath = '/api/v1/admin';
const files = page => page.locator('#originalWorkspaceFiles[aria-busy="false"]');
const card = (page, workspace) => page.locator('[data-cy="workspace-card-' + workspace.label + '"] button');
const numeric = workspace => '/workspace/' + workspace.number;
const browserPath = workspace => '/app/admin/' + workspace.number + '/files';
const nativeFile = (workspace, name) => numeric(workspace) + '/file/Resource/' + name;
const assignmentsOf = (item, workspace) => item.roleAssignments.filter(role =>
  role.workspaceId === workspace.workspaceId && role.tenantId === workspace.tenantId && role.role === 'workspace_admin');

async function browserSignIn(page, base, credentials) {
  await page.goto(base + '/app/ops?ui=original');
  await page.locator('#adminUsername').fill(credentials.username);
  await page.locator('#adminPassword').fill(credentials.password);
  const signed = nativeBrowserReply(page, 'POST', adminPath + '/auth/sign-in', 200);
  await page.locator('#adminSignInButton').click();
  const identity = await (await signed).json();
  await page.waitForURL(url => url.pathname === '/app/operator-start');
  return identity.sessionToken;
}

async function nativeReadonly(page) {
  await files(page).waitFor();
  await page.getByRole('button', {name: baseFile, exact: true}).waitFor();
  assert.equal(await page.locator('[data-cy=upload-files]').isDisabled(), true);
  await page.locator('[data-cy=files-checkAll-Resource] input').check();
  assert.equal(await page.locator('[data-cy=delete-files]').isDisabled(), true);
}

async function deniedBookmark(page, base, workspace) {
  const fileRequests = [];
  const observed = request => {
    const path = new URL(request.url()).pathname;
    if (path.startsWith(numeric(workspace) + '/')) fileRequests.push(path);
  };
  page.on('request', observed);
  try {
    await page.goto(base + browserPath(workspace) + '?ui=original');
    const dialog = page.getByRole('dialog', {name: 'Daten/Objekt nicht gefunden.'});
    await dialog.waitFor();
    assert.equal(await page.locator('#originalWorkspaceFileFrame,[data-cy=upload-files]').count(), 0);
    assert.deepEqual(fileRequests, []);
    await dialog.locator('[data-cy=close]').click();
    await page.waitForURL(url => url.pathname === '/app/operator-start');
  } finally {page.off('request', observed);}
}

await withOwnedNativeParticipantBrowser({scenario: 'native-admin-workspace-access', seed,
  async run({browser, base, password, output, sqliteFile}) {
    const request = http(base);
    const errors = [];
    let lastPage;
    let stage = 'administrator and workspace identity';
    const page = async width => {
      lastPage = await browser.newPage({viewport: {width, height: 844}, locale: 'de-DE'});
      lastPage.setDefaultTimeout(15000);
      lastPage.on('pageerror', error => errors.push(String(error)));
      return lastPage;
    };
    try {
      const session = (username, password) => request(adminPath + '/auth/sign-in', 200, {body: {username, password}});
      const setup = await session(root, password);
      const admin = await page(1280);
      const rootToken = await browserSignIn(admin, base, {username: root, password});
      assert.notEqual(rootToken, setup.sessionToken);
      const rootApi = (path, status = 200, options) => request(path, status, {token: rootToken, ...options});
      const original = (path, status = 200, options) => rootApi(path, status, {native: true, ...options});
      const created = await rootApi(adminPath + '/users', 201, {body: {username: operator, password,
        roleAssignments: [{role: 'workspace_admin', tenantKey, workspaceKey: secondary.workspaceKey, accessMode: 'read_only'}]}});
      const userId = created.adminUser.adminUserId;
      assert.ok(userId);
      assert.equal(created.adminUser.passwordChangeRequired, true);
      const temporary = await session(operator, password);
      const operatorPassword = password + ' new';
      await request(adminPath + '/auth/password', 200, {token: temporary.sessionToken, body: {password: operatorPassword}});
      const userDirectory = await original('/users');
      const workspaceDirectory = await original('/workspaces');
      const userNumber = exactNumber(sqliteFile, 'admin', userId);
      assert.ok(userDirectory.some(item => String(item.id) === userNumber && item.name === operator));
      const load = async workspace => {
        const {items} = await rootApi('/api/v1/tenants/' + workspace.tenantKey + '/workspaces');
        const created = items.find(item => item.workspaceKey === workspace.workspaceKey);
        const number = exactNumber(sqliteFile, 'workspace', created.workspaceId);
        assert.ok(workspaceDirectory.some(item => String(item.id) === number && item.name === workspace.label));
        return {...workspace, ...created, number};
      };
      const target = await load(primary);
      const anchor = await load(secondary);
      const outside = await load(foreign);
      const absent = {...primary, number: '99999999'};
      assert.ok(workspaceDirectory.every(item => String(item.id) !== absent.number));
      const scoped = await page(390);
      const token = await browserSignIn(scoped, base, {username: operator, password: operatorPassword});
      const operatorWire = (path, status, options) => request(path, status, {token, native: true, ...options});
      const roster = async () => (await rootApi(adminPath + '/users')).items.find(item => item.adminUser.adminUserId === userId);
      const rights = async (targetMode, targetAssignmentId) => {
        const current = await roster();
        assert.equal(current.adminUser.status, 'active');
        const expected = targetMode ? [targetMode] : [];
        const assigned = assignmentsOf(current, target);
        assert.deepEqual(assigned.map(role => role.accessMode), expected);
        if (targetAssignmentId) assert.equal(assigned[0].roleAssignmentId, targetAssignmentId);
        assert.deepEqual(assignmentsOf(current, anchor).map(role => role.accessMode), ['read_only']);
        assert.deepEqual(assignmentsOf(current, outside), []);
        return assigned[0]?.roleAssignmentId;
      };

      stage = 'initial unassigned and missing access';
      await card(scoped, anchor).waitFor();
      assert.equal(await card(scoped, target).count(), 0);
      assert.equal(await card(scoped, outside).count(), 0);
      await rights(null);
      await request(numeric(target) + '/files', 401, {native: true});
      for (const inaccessible of [target, outside, absent]) {
        await operatorWire(numeric(inaccessible) + '/files', 404);
        await deniedBookmark(scoped, base, inaccessible);
      }
      await operatorWire('/user/' + userNumber + '/workspaces', 403);
      await operatorWire('/workspace/' + target.number + '/users', 403, {method: 'PATCH', body: {u: [{id: userNumber, role: 'RW'}]}});

      stage = 'native Systemverwaltung user matrix';
      lastPage = admin;
      await admin.locator('[data-cy=goto-superadmin-settings]').click();
      const directory = admin.locator('#originalSystemAdministration[aria-busy="false"]');
      await directory.waitFor();
      const userPath = '/user/' + userNumber + '/workspaces';
      const workspacePath = '/workspace/' + target.number + '/users';
      const matrices = {
        user: {section: 'users', path: userPath, select: '[data-admin-id="' + userNumber + '"]', peer: target.number, key: 'ws'},
        workspace: {section: 'workspaces', path: workspacePath, select: '[data-workspace-id="' + target.number + '"]', peer: userNumber, key: 'u'}
      };
      const select = async matrix => {
        await admin.locator('[data-cy="superadmin-tabs:' + matrix.section + '"]').click();
        const refreshed = nativeBrowserReply(admin, 'GET', matrix.path, 200);
        await admin.locator(matrix.select).click();
        const reply = await refreshed;
        assert.equal(await reply.request().headerValue('authtoken'), rootToken);
        await directory.waitFor();
        const permission = (await reply.json()).find(item => String(item.id) === matrix.peer);
        assert.ok(permission);
        return permission;
      };
      const checkboxes = matrix => {
        if (matrix.section === 'users') return {
          ro: admin.locator('[data-cy="workspace-' + target.number + '-role-ro"] input'),
          rw: admin.locator('[data-cy="workspace-' + target.number + '-role-rw"] input')
        };
        const row = admin.locator('.directory-permissions mat-row').filter({hasText: operator});
        return {ro: row.getByRole('checkbox', {name: 'Nur Lesen', exact: true}),
          rw: row.getByRole('checkbox', {name: 'Lesen und Schreiben', exact: true})};
      };
      const uiRole = async (matrix, mode) => {
        const {ro, rw} = checkboxes(matrix);
        assert.equal(await ro.isChecked(), mode === 'RO' || mode === 'RW');
        assert.equal(await rw.isChecked(), mode === 'RW');
      };
      const save = async (matrix, mode) => {
        const written = nativeBrowserReply(admin, 'PATCH', matrix.path);
        await admin.locator('[data-cy=save]').click();
        const response = await written;
        assert.equal(response.status(), 200);
        assert.equal(await response.request().headerValue('authtoken'), rootToken);
        const body = response.request().postDataJSON()[matrix.key];
        assert.equal(body.find(item => String(item.id) === matrix.peer)?.role, mode);
        if (matrix.section === 'users') {
          assert.equal(body.find(item => String(item.id) === anchor.number)?.role, 'RO');
          assert.equal(body.find(item => String(item.id) === outside.number)?.role, '');
        }
        await directory.waitFor();
        await uiRole(matrix, mode);
      };

      assert.equal((await select(matrices.user)).role, '');
      await uiRole(matrices.user, '');
      await checkboxes(matrices.user).ro.check();
      await save(matrices.user, 'RO');
      const assignmentId = await rights('read_only');

      stage = 'read-only numeric workspace';
      lastPage = scoped;
      await scoped.reload();
      await card(scoped, target).click();
      await scoped.waitForURL(url => url.pathname === browserPath(target));
      await nativeReadonly(scoped);
      await operatorWire(numeric(target) + '/files', 200);
      await operatorWire(numeric(target) + '/file', 403, {body: multipart('denied.bin', written)});
      await operatorWire(numeric(target) + '/files', 403, {method: 'DELETE', body: {f: ['Resource/' + baseFile]}});
      const download = scoped.waitForEvent('download');
      const read = nativeBrowserReply(scoped, 'GET', nativeFile(target, baseFile), 200);
      await scoped.getByRole('button', {name: baseFile, exact: true}).click();
      assert.equal(await (await read).request().headerValue('authtoken'), token);
      assert.deepEqual(await readFile(await (await download).path()), bytes);

      stage = 'workspace matrix read-write grant and real file upload';
      lastPage = admin;
      assert.equal((await select(matrices.workspace)).role, 'RO');
      await checkboxes(matrices.workspace).rw.check();
      await save(matrices.workspace, 'RW');
      await rights('read_write', assignmentId);
      lastPage = scoped;
      await scoped.reload();
      await files(scoped).waitFor();
      assert.equal(await scoped.locator('[data-cy=upload-files]').isEnabled(), true);
      const upload = nativeBrowserReply(scoped, 'POST', numeric(target) + '/file');
      await scoped.locator('[data-cy=upload-file-select]').setInputFiles({name: writeFileName, mimeType: fileType, buffer: written});
      const receipt = await upload;
      assert.equal(receipt.status(), 201, await receipt.text());
      assert.equal(await receipt.request().headerValue('authtoken'), token);
      await scoped.locator('[data-cy=close-upload-report]').click();
      await scoped.getByRole('button', {name: writeFileName, exact: true}).waitFor();

      stage = 'user matrix downgrade and stale browser write denial';
      lastPage = admin;
      assert.equal((await select(matrices.user)).role, 'RW');
      await checkboxes(matrices.user).rw.uncheck();
      await save(matrices.user, 'RO');
      await rights('read_only', assignmentId);
      // The exact operator session allowed the previous upload. After a role
      // downgrade it cannot write again even before refreshing the browser.
      await operatorWire(numeric(target) + '/file', 403, {body: multipart('former-writer.bin', written)});
      await operatorWire(numeric(target) + '/files', 403, {method: 'DELETE', body: {f: ['Resource/' + writeFileName]}});
      lastPage = scoped;
      await scoped.reload();
      await nativeReadonly(scoped);
      await scoped.getByRole('button', {name: writeFileName, exact: true}).waitFor();

      stage = 'workspace matrix revoke and protected refresh';
      lastPage = admin;
      assert.equal((await select(matrices.workspace)).role, 'RO');
      await checkboxes(matrices.workspace).ro.uncheck();
      await save(matrices.workspace, '');
      await rights(null);
      await operatorWire(numeric(target) + '/files', 404);
      await operatorWire(nativeFile(target, writeFileName), 404);
      await operatorWire(numeric(target) + '/file', 404, {body: multipart('revoked.bin', written)});
      await operatorWire(numeric(anchor) + '/files', 200);
      lastPage = scoped;
      await deniedBookmark(scoped, base, target);
      await card(scoped, anchor).waitFor();
      assert.equal(await card(scoped, target).count(), 0);
      assert.equal(await card(scoped, outside).count(), 0);

      stage = 'regrant and persisted cross-matrix refresh';
      lastPage = admin;
      assert.equal((await select(matrices.user)).role, '');
      await checkboxes(matrices.user).ro.check();
      await save(matrices.user, 'RO');
      const restoredAssignmentId = await rights('read_only');
      assert.notEqual(restoredAssignmentId, assignmentId);
      await admin.reload();
      await directory.waitFor();
      assert.equal((await select(matrices.workspace)).role, 'RO');
      await uiRole(matrices.workspace, 'RO');
      await admin.screenshot({path: join(output, 'workspace-permission-matrix.png')});
      lastPage = scoped;
      await scoped.reload();
      await card(scoped, target).click();
      await nativeReadonly(scoped);
      await scoped.getByRole('button', {name: writeFileName, exact: true}).waitFor();
      assert.equal(await scoped.getByRole('button', {name: /denied\.bin|former-writer\.bin|revoked\.bin/u}).count(), 0);
      const restored = await fetch(base + nativeFile(target, writeFileName), {headers: {AuthToken: token}});
      assert.equal(restored.status, 200);
      assert.deepEqual(Buffer.from(await restored.arrayBuffer()), written);
      assert.deepEqual(errors, []);
      await scoped.screenshot({path: join(output, 'workspace-read-only.png')});
      await writeFile(join(output, 'result.json'), JSON.stringify({browser: browser.version(), passed: true,
        nativeUser: userNumber, nativeWorkspace: target.number, retainedWorkspace: anchor.number, foreignWorkspace: outside.number,
        transitions: ['none', 'RO', 'RW', 'RO', 'none', 'RO'], assignmentId, restoredAssignmentId,
        anonymousRejected: true, workspaceScopeHidden: true, staleWriteDenied: true, reloadedActorRestored: true, errors}, null, 2) + '\n');
      console.log('native_admin_workspace_access=both-matrices,workspace-ownership,ro-rw-files,revocation,refresh:passed');
    } catch (error) {
      const artifacts = process.env.UI_SMOKE_ARTIFACT_DIR ? dirname(output) : output;
      await lastPage?.screenshot({path: join(artifacts, 'failure.png')}).catch(() => undefined);
      await writeFile(join(artifacts, 'failure.json'), JSON.stringify({stage, error: String(error), errors}, null, 2) + '\n');
      throw new Error(stage, {cause: error});
    }
  }
});
