import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {dirname, join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {nativeBrowserReply, withOwnedNativeParticipantBrowser} from './native-participant-browser-fixture.mjs';

const root = 'owned-bulk-root';
const tenantKey = 'owned-bulk';
const foreignTenant = 'owned-foreign';
const workspaceKey = 'owned';
const admin = '/api/v1/admin';
const names = {
  first: 'selected-first',
  second: 'selected-second',
  matchingA: 'matching-alpha',
  matchingB: 'matching-beta',
  foreign: 'matching-foreign',
  readonly: 'unselected-reader',
  writable: 'unselected-writer',
  peer: 'unselected-superadmin'
};

async function seed({services, password}) {
  await services.adminAuth.bootstrapAdminUser({username: root, password});
  for (const key of [tenantKey, foreignTenant]) {
    await services.platform.createTenant({tenantKey: key, displayName: key});
    await services.platform.createWorkspace({tenantKey: key, workspaceKey, displayName: 'Arbeitsbereich ' + key});
  }
}

function http(base) {
  return async (path, status, {token, native, body, method = body === undefined ? 'GET' : 'POST'} = {}) => {
    const reply = await fetch(base + path, {method, headers: {
      ...(token ? (native ? {AuthToken: token} : {Authorization: 'Bearer ' + token}) : {}),
      ...(body === undefined ? {} : {'Content-Type': 'application/json'})
    }, ...(body === undefined ? {} : {body: JSON.stringify(body)})});
    const bytes = await reply.text();
    assert.equal(reply.status, status, method + ' ' + path + ' ' + bytes.slice(0, 150));
    return reply.headers.get('content-type')?.includes('application/json') ? JSON.parse(bytes) : bytes;
  };
}

function snapshot(sqliteFile) {
  const db = new DatabaseSync(sqliteFile, {readOnly: true});
  try {
    db.exec('PRAGMA busy_timeout=1000');
    const users = db.prepare(`SELECT admin_user_id AS id, username, status FROM admin_users ORDER BY username`)
      .all().map(row => ({...row}));
    const statement = db.prepare(`SELECT admin_user_id AS id, admin_number AS number FROM original_admin_numbers ORDER BY admin_user_id`);
    statement.setReadBigInts(true);
    const numbers = statement.all().map(row => ({id: row.id, number: String(row.number)}));
    const sessions = db.prepare(`SELECT admin_session_id AS id, admin_user_id AS user, revoked_at AS revoked
      FROM admin_sessions ORDER BY admin_session_id`).all().map(row => ({...row}));
    const roles = db.prepare(`SELECT role_assignment_id AS id, admin_user_id AS user, role, access_mode AS accessMode,
        tenant_id AS tenant, workspace_id AS workspace FROM admin_role_assignments ORDER BY role_assignment_id`)
      .all().map(row => ({...row}));
    return {users, numbers, sessions, roles};
  } finally {db.close();}
}

function withoutUsers(before, accounts) {
  const ids = new Set(accounts.map(account => account.id));
  return {
    users: before.users.filter(item => !ids.has(item.id)),
    numbers: before.numbers.filter(item => !ids.has(item.id)),
    sessions: before.sessions.filter(item => !ids.has(item.user)),
    roles: before.roles.filter(item => !ids.has(item.user))
  };
}

async function browserSignIn(page, base, username, password) {
  await page.goto(base + '/app/ops?ui=original');
  const accepted = nativeBrowserReply(page, 'POST', admin + '/auth/sign-in', 200);
  await page.locator('#adminUsername').fill(username);
  await page.locator('#adminPassword').fill(password);
  await page.locator('#adminSignInButton').click();
  const identity = await (await accepted).json();
  await page.waitForURL(url => url.pathname === '/app/operator-start');
  return identity;
}

await withOwnedNativeParticipantBrowser({scenario: 'native-admin-bulk-delete', seed,
  async run({browser, base, password, output, sqliteFile}) {
    const request = http(base);
    const errors = [];
    let lastPage;
    let stage = 'owner and admin fixture';
    const page = async width => {
      lastPage = await browser.newPage({viewport: {width, height: 844}, locale: 'de-DE'});
      lastPage.setDefaultTimeout(15000);
      lastPage.on('pageerror', error => errors.push(String(error)));
      return lastPage;
    };
    try {
      const session = (username, password) => request(admin + '/auth/sign-in', 200, {body: {username, password}});
      const setup = await session(root, password);
      const adminPage = await page(1280);
      const owner = await browserSignIn(adminPage, base, root, password);
      const token = owner.sessionToken;
      assert.notEqual(token, setup.sessionToken);
      const api = (path, status = 200, options) => request(path, status, {token, ...options});
      const native = (path, status = 200, options) => api(path, status, {native: true, ...options});
      const role = (tenant, mode) => ({role: 'workspace_admin', tenantKey: tenant, workspaceKey, accessMode: mode});
      const passwords = password + ' new';
      const accounts = {};
      for (const [key, username] of Object.entries(names)) {
        const assignments = key === 'peer' ? [{role: 'platform_admin'}] : [
          role(key === 'foreign' ? foreignTenant : tenantKey, key === 'readonly' ? 'read_only' : 'read_write')
        ];
        const created = await api(admin + '/users', 201, {body: {username, password, roleAssignments: assignments, confirmationPassword: password}});
        const initial = await session(username, password);
        await request(admin + '/auth/password', 200, {token: initial.sessionToken, body: {password: passwords}});
        const sessions = [await session(username, passwords), await session(username, passwords)];
        accounts[key] = {username, id: created.adminUser.adminUserId, sessions};
      }
      const active = await page(390);
      const assigned = await browserSignIn(active, base, names.first, passwords);
      accounts.first.sessions.push(assigned);
      await active.locator('[data-cy="workspace-card-Arbeitsbereich ' + tenantKey + '"] button').click();
      await active.locator('#originalWorkspaceFiles[aria-busy=false]').waitFor();

      stage = 'current numeric directory and grouped membership';
      lastPage = adminPage;
      await adminPage.locator('[data-cy=goto-superadmin-settings]').click();
      const directory = adminPage.locator('#originalSystemAdministration[aria-busy=false]');
      await directory.waitFor();
      await adminPage.locator('[data-cy="superadmin-tabs:users"]').click();
      const all = await native('/users');
      const baseline = snapshot(sqliteFile);
      const number = id => baseline.numbers.find(item => item.id === id)?.number;
      const ownerNumber = number(owner.adminUser.adminUserId);
      assert.match(ownerNumber, /^[1-9][0-9]*$/u);
      const row = account => directory.locator('[data-admin-id="' + account.number + '"]');
      for (const account of Object.values(accounts)) {
        account.number = number(account.id);
        assert.ok(all.some(item => String(item.id) === account.number && item.name === account.username));
        await row(account).getByText(account.username + (account.username === names.peer ? ' *' : ''), {exact: true}).waitFor();
        assert.ok(baseline.sessions.filter(item => item.user === account.id && !item.revoked).length >= 2);
        assert.equal(baseline.roles.filter(item => item.user === account.id).length, 1);
      }
      const select = new URLSearchParams({username: 'matching-', status: 'active', role: 'workspace_admin', tenantKey, workspaceKey});
      const matchPath = admin + '/users?' + select.toString();
      const limited = await api(matchPath + '&limit=1');
      assert.equal(limited.items.length, 1);
      const matching = (await api(matchPath + '&limit=100')).items.map(item => item.adminUser.adminUserId);
      assert.deepEqual(matching.sort(), [accounts.matchingA.id, accounts.matchingB.id].sort());
      const capture = matching.map(id => baseline.numbers.find(item => item.id === id).number);
      assert.ok(!capture.includes(accounts.foreign.number));

      stage = 'actual native confirmation cancel and server step-up';
      const mutations = [];
      adminPage.on('request', request => {
        if (new URL(request.url()).pathname === '/users' && request.method() === 'DELETE') {
          mutations.push(request.postDataJSON().u);
        }
      });
      await row(accounts.first).click();
      await row(accounts.second).click();
      const deleteButton = adminPage.locator('[data-cy=delete-user]');
      await deleteButton.click();
      const dialog = adminPage.locator('mat-dialog-container').filter({has: adminPage.locator('#globalConfirmationPasswordInput')});
      await dialog.waitFor();
      await dialog.getByRole('heading', {name: 'Löschen von Administrator:innen', exact: true}).waitFor();
      assert.equal((await dialog.locator('#globalConfirmationMessage > p').first().textContent()).trim(),
        'Soll Administrator:in "' + names.second + '" gelöscht werden?');
      assert.equal(await dialog.locator('#globalConfirmationConfirmButton').isDisabled(), true);
      await dialog.locator('#globalConfirmationCancelButton').click();
      await dialog.waitFor({state: 'detached'});
      assert.deepEqual(mutations, []);
      const selected = [accounts.first, accounts.second];
      const requested = selected.map(account => account.number);
      const audit = async () => (await api(admin + '/audit-events?eventType=admin_user_deleted&limit=100')).items;
      const beforeAudit = await audit();
      assert.equal(beforeAudit.length, 0);
      const erase = async (ids, confirmation, expected) => {
        const pending = nativeBrowserReply(adminPage, 'DELETE', '/users');
        const result = await adminPage.evaluate(async ({ids, confirmation, token}) => {
          const reply = await fetch('/users', {method: 'DELETE', cache: 'no-store', credentials: 'omit',
            headers: {AuthToken: token, 'Content-Type': 'application/json'},
            body: JSON.stringify({u: ids, ...confirmation === undefined ? {} : {p: confirmation}})});
          return {status: reply.status, text: await reply.text()};
        }, {ids, confirmation, token});
        const receipt = await pending;
        assert.equal(result.status, expected);
        assert.equal(receipt.status(), expected);
        assert.equal(await receipt.request().headerValue('authtoken'), token);
        assert.deepEqual(receipt.request().postDataJSON().u, ids);
        return result.text;
      };
      const deleteRequest = {method: 'DELETE', body: {u: requested, p: password}};
      await request('/users', 401, {native: true, ...deleteRequest});
      for (const key of ['readonly', 'writable']) {
        await native('/users', 403, {...deleteRequest, token: accounts[key].sessions[0].sessionToken});
      }
      assert.match(await erase(requested, undefined, 400), /Provide Password for security reasons/u);
      assert.equal(await erase(requested, 'incorrect confirmation', 403), 'Invalid password for user ' + ownerNumber);
      assert.match(await erase([accounts.first.number, ownerNumber, accounts.second.number], password, 409), /cannot delete their own account/u);
      assert.deepEqual(snapshot(sqliteFile), baseline);
      assert.deepEqual(await audit(), beforeAudit);

      stage = 'exact multi-account native deletion';
      const missing = '99999999';
      assert.ok(!baseline.numbers.some(item => item.number === missing));
      assert.equal(await erase([...requested, requested[0], missing], password, 200), '');
      const afterSelected = snapshot(sqliteFile);
      assert.deepEqual(afterSelected, withoutUsers(baseline, selected));
      const surviving = all.filter(item => !requested.includes(String(item.id)));
      assert.deepEqual(await native('/users'), surviving);
      const firstAudit = await audit();
      const verifyAudit = (events, deleted) => {
        assert.equal(events.length, deleted.length);
        for (const account of deleted) {
          const event = events.find(item => item.subjectAdminUserId === account.id);
          assert.ok(event);
          assert.equal(event.eventType, 'admin_user_deleted');
          assert.equal(event.actorAdminUserId, owner.adminUser.adminUserId);
          assert.deepEqual(event.details, {native: true, adminNumber: account.number, username: account.username});
        }
      };
      verifyAudit(firstAudit, selected);
      const verifyRetired = async deleted => {
        for (const {username, sessions} of deleted) {
          for (const retired of sessions) {
            await request(admin + '/auth/current-session', 401, {token: retired.sessionToken});
            await request('/session', 403, {native: true, token: retired.sessionToken});
          }
          await request(admin + '/auth/sign-in', 401, {body: {username, password: passwords}});
        }
      };
      await verifyRetired(selected);
      lastPage = active;
      await active.reload();
      await active.locator('#adminSignInButton').waitFor();
      assert.equal(await active.locator('#originalWorkspaceFiles').count(), 0);

      stage = 'all matching operation limited to an exact captured set';
      lastPage = adminPage;
      const allMatching = [accounts.matchingA, accounts.matchingB];
      assert.deepEqual((await api(matchPath + '&limit=100')).items.map(item => item.adminUser.adminUserId).sort(), matching);
      assert.equal(await erase(capture, password, 200), '');
      assert.deepEqual(snapshot(sqliteFile), withoutUsers(baseline, [...selected, ...allMatching]));
      assert.deepEqual((await api(matchPath + '&limit=100')).items, []);
      assert.deepEqual(await native('/users'), surviving.filter(item => !capture.includes(String(item.id))));
      await verifyRetired(allMatching);
      const events = await audit();
      verifyAudit(events, [...selected, ...allMatching]);
      const survivors = [accounts.foreign, accounts.readonly, accounts.writable, accounts.peer];
      for (const survivor of survivors) {
        const current = await request(admin + '/auth/current-session', 200, {token: survivor.sessions[0].sessionToken});
        assert.equal(current.adminUser.adminUserId, survivor.id);
      }
      await api(admin + '/auth/current-session');
      const remainingSessionList = await api(admin + '/auth/sessions?limit=100');
      assert.equal(remainingSessionList.items.some(item => [...selected, ...allMatching].some(account =>
        account.id === item.adminUser.adminUserId)), false);
      assert.deepEqual(mutations, [requested, requested, [accounts.first.number, ownerNumber, accounts.second.number],
        [...requested, requested[0], missing], capture]);
      const refreshed = nativeBrowserReply(adminPage, 'GET', '/users', 200);
      await adminPage.reload();
      assert.equal(await (await refreshed).request().headerValue('authtoken'), token);
      await directory.waitFor();
      for (const survivor of survivors) await row(survivor).waitFor();
      for (const gone of [...selected, ...allMatching]) assert.equal(await row(gone).count(), 0);
      assert.deepEqual(errors, []);
      await adminPage.screenshot({path: join(output, 'native-admin-bulk-survivors.png')});
      const cleanup = [...selected, ...allMatching].map(account => ({number: account.number, userId: account.id,
        removedSessions: baseline.sessions.filter(item => item.user === account.id).length,
        removedRoles: baseline.roles.filter(item => item.user === account.id).length}));
      await writeFile(join(output, 'result.json'), JSON.stringify({browser: browser.version(), passed: true,
        nativeBulkTransport: 'DELETE /users', selected: requested, matching: capture, cleanup,
        cancelledSingleConfirmation: true, authorizationChecked: true, mixedSelfBatchAtomic: true,
        unrelatedUsersAndSessionsPreserved: true, errors}, null, 2) + '\n');
      console.log('native_admin_bulk_delete=selection,captured-matching,step-up,atomic-scope,sessions,audit:passed');
    } catch (error) {
      const artifacts = process.env.UI_SMOKE_ARTIFACT_DIR ? dirname(output) : output;
      await lastPage?.screenshot({path: join(artifacts, 'failure.png')}).catch(() => undefined);
      await writeFile(join(artifacts, 'failure.json'), JSON.stringify({stage, error: String(error), errors}, null, 2) + '\n');
      throw new Error(stage, {cause: error});
    }
  }
});
