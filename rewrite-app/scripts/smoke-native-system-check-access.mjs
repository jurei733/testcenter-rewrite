import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {access, mkdir, mkdtemp, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright';
import {createSqliteFirstSliceStorage} from '@testcenter-rewrite-app/sqlite-store';
import {createFirstSliceServices} from '@testcenter-rewrite-app/application';
import {prepareOriginalXmlSchemaValidator} from '../packages/application/dist/packages/application/src/original-xml-schema.js';
import {sourceReply, systemCheckXml} from './native-system-check-fixture.mjs';
import {raceWithSmokeDeadline} from './smoke-deadline.mjs';
import {stopNativeSmokeServer} from './native-monitor-smoke-io.mjs';

const scratch = await mkdtemp(join(tmpdir(), 'owned-native-system-check-access-'));
const out = resolve(process.env.UI_SMOKE_ARTIFACT_DIR || scratch, 'native-system-check-access');
const frontend = resolve(process.env.UI_SMOKE_FRONTEND_ROOT || '.');
const schemaCache = resolve(process.env.FIRST_SLICE_XML_SCHEMA_CACHE || '.data/original-xml-schemas');
const headful = ['1', 'true', 'yes', 'on'].includes((process.env.UI_SMOKE_HEADFUL ?? '').toLowerCase());
const database = join(scratch, 'owned.sqlite');
const actor = 'owned-system-check-access';
const monitor = 'owned-system-check-monitor';
const password = 'Owned Systemcheck access password';
const saveKey = 'owned-access-save-key';
const check = 'ACCESS.CHECK';
const choices = ['ACCESS.ADDITIONAL', check];
const markers = [], browserErrors = [], wire = [], api = [];
let base, storage, server, browser, page;

const mark = label => { markers.push(label); console.log(`native_system_check_access=${label}:passed`); };
const configPath = (workspace, id = check) => `/workspace/${workspace.number}/sys-check/${id}`;
const checkPage = workspace => `/app/check/${workspace.number}/${check}/w`;
const matches = (response, method, path) => response.request().method() === method && new URL(response.url()).pathname === path;
const login = async (target, secret) => {
  await target.locator('input[name="name"]').fill(actor);
  await target.locator('[data-cy="login-user"]').click();
  await target.locator('input[name="password"]').fill(secret);
  const result = target.waitForResponse(response => matches(response, 'PUT', '/session/login'));
  await target.locator('[data-cy="login-user"]').click();
  return result;
};
async function request(method, path, status, {token, owner, body} = {}) {
  const response = await fetch(base + path, {method, signal: AbortSignal.timeout(15000), headers: {
    ...(token ? {AuthToken: token} : {}), ...(body ? {'Content-Type': 'application/json'} : {})
  }, ...(body ? {body: JSON.stringify(body)} : {})});
  api.push({method, path, status: response.status, ...(owner ? {owner} : {})});
  assert.equal(response.status, status, `${method} ${path}`);
  return response;
}

await mkdir(out, {recursive: true});
console.log(`owned_artifacts=${out}`);
try {
  await access(join(frontend, 'dist/apps/web/browser/index.html'));
  storage = createSqliteFirstSliceStorage(database);
  const {repository} = storage;
  const validator = await prepareOriginalXmlSchemaValidator(schemaCache, false);
  const services = createFirstSliceServices({repository, originalXmlSchemaValidator: validator, xmlSchemaProfile: 'original-19'});
  const tenant = await services.platform.createTenant({tenantKey: 'owned-system-check', displayName: 'Owned Systemcheck'});
  const otherTenant = await services.platform.createTenant({tenantKey: 'owned-system-check-other', displayName: 'Other owned tenant'});

  async function seed(owner, workspaceKey, label) {
    const workspace = await services.platform.createWorkspace({tenantKey: owner.tenantKey, workspaceKey, displayName: label});
    const number = await repository.getOrCreateOriginalWorkspaceNumber(workspace);
    const upload = (fileName, sourceDocument) => services.contentIntake.uploadWorkspaceFile({tenantKey: owner.tenantKey,
      workspaceKey, fileName, sourceDocument, mediaType: 'application/xml'});
    await upload('check.xml', systemCheckXml('SysCheck', `<Metadata><Id>${check}</Id><Label>${label}</Label></Metadata>` +
      `<Config skipnetwork="true" savekey="${saveKey}"><Q id="device" type="string" prompt="Owned device" required="true"/></Config>`));
    return {workspace, number, upload, label};
  }
  const own = await seed(tenant, 'own', 'Owned authorized check');
  const sibling = await seed(tenant, 'sibling', 'Sibling workspace check');
  const foreign = await seed(otherTenant, 'foreign', 'Foreign tenant check');
  await own.upload('additional.xml', systemCheckXml('SysCheck', '<Metadata><Id>ACCESS.ADDITIONAL</Id><Label>Owned additional check</Label></Metadata><Config skipnetwork="true"/>'));
  await own.upload('people.xml', systemCheckXml('Testtakers', `<Metadata/><Group id="ACCESS.GROUP" label="Owned Group">` +
    `<Login name="${actor}" pw="${password}" mode="sys-check-login"/><Login name="${monitor}" pw="${password}" mode="monitor-group"/></Group>`));
  const reports = async ({workspace}) => (await repository.listWorkspaceActivityEventsByWorkspace(workspace.tenantId, workspace.workspaceId))
    .filter(event => event.eventType === 'system_check_report_saved').map(event => event.details.report);

  server = spawn(process.execPath, [fileURLToPath(new URL('./native-system-check-server.mjs', import.meta.url))], {
    cwd: frontend, stdio: ['ignore', 'ignore', 'inherit', 'ipc'], env: {...process.env,
      FIRST_SLICE_STORE: 'sqlite', FIRST_SLICE_SQLITE_FILE: database, FIRST_SLICE_BOOTSTRAP_DEMO: 'false',
      FIRST_SLICE_OPERATOR_AUTH_REQUIRED: 'true', FIRST_SLICE_XML_SCHEMA_PROFILE: 'original-19',
      FIRST_SLICE_XML_SCHEMA_CACHE: schemaCache, FIRST_SLICE_XML_SCHEMA_DOWNLOAD: 'false', REQUIRE_LOGIN_PASSWORD: 'false'}
  });
  const port = await raceWithSmokeDeadline(new Promise((done, reject) => {
    server.once('message', message => done(message.port));
    server.once('error', reject);
    server.once('exit', () => reject(Error('Owned Systemcheck server exited before listening.')));
  }), 20000, () => { throw Error('Owned Systemcheck server startup timed out.'); });
  base = `http://127.0.0.1:${port}`;

  assert.equal(await (await request('GET', '/sys-check-mode', 200)).json(), true);
  const directory = await (await request('GET', '/sys-checks', 200)).json();
  assert.deepEqual(directory.map(row => `${row.workspaceId}:${row.name}`).sort(),
    [`${own.number}:ACCESS.ADDITIONAL`, `${own.number}:${check}`, `${sibling.number}:${check}`, `${foreign.number}:${check}`].sort());
  assert.equal((await request('PUT', configPath(own) + '/report', 400, {body: {title: 'Anonymous denied'}})).headers.get('test-mode'), 'NO');
  const credentials = {username: 'owned-system-check-policy-admin', password: 'Owned Systemcheck policy password'};
  await services.adminAuth.bootstrapAdminUser(credentials);
  const {adminUser} = await services.adminAuth.signIn(credentials);
  await repository.saveAdminRoleAssignment({roleAssignmentId: randomUUID(), adminUserId: adminUser.adminUserId,
    role: 'system_check', accessMode: 'read_write', tenantId: own.workspace.tenantId, workspaceId: own.workspace.workspaceId,
    groupKey: null, createdAt: new Date().toISOString()});
  await request('PUT', configPath(own) + '/report', 401, {body: {title: 'Anonymous denied', keyPhrase: saveKey}});
  assert.deepEqual(await reports(own), []);
  mark('private-directory-mode-and-configured-policy-deny-anonymous-saves');

  browser = await chromium.launch({headless: !headful, channel: process.env.UI_SMOKE_BROWSER_CHANNEL || undefined});
  page = await browser.newPage({viewport: {width: 1280, height: 850}, locale: 'de-DE'});
  page.setDefaultTimeout(15000);
  page.on('pageerror', error => browserErrors.push(String(error)));
  page.on('request', request => {
    const path = new URL(request.url()).pathname;
    if (path.startsWith('/session') || path.startsWith('/sys-check') || path.includes('/sys-check/')) {
      wire.push({method: request.method(), path, nativeToken: !!request.headers().authtoken, bearer: !!request.headers().authorization});
    }
  });
  await page.goto(base + '/app/native-start/login');
  const failed = await login(page, 'Owned invalid password');
  assert.equal(failed.status(), 400);
  await page.getByText('Anmeldedaten sind nicht gültig. Bitte noch einmal versuchen!', {exact: true}).waitFor();
  assert.equal(await failed.headerValue('test-mode'), 'NO');
  assert.equal(await page.locator('[data-cy^="syscheck-"]').count(), 0);
  assert.equal(await page.evaluate(() => localStorage.getItem('testcenter-native-monitor-session')), null);
  await page.screenshot({path: join(out, 'failed-login.png')});
  mark('invalid-login-does-not-establish-native-access');

  const signedIn = await login(page, password);
  assert.equal(signedIn.status(), 200);
  const session = await signedIn.json();
  assert.deepEqual(Object.keys(session.claims), ['sysCheck']);
  assert.deepEqual(session.claims.sysCheck.map(row => `${row.workspaceId}:${row.id}`).sort(), choices.map(id => `${own.number}:${id}`));
  const checkChoice = page.locator(`[data-cy="syscheck-${check}"]`);
  await checkChoice.waitFor();
  assert.equal(await page.locator('[data-cy^="syscheck-"]').count(), 2);
  await page.screenshot({path: join(out, 'scoped-starter.png')});
  mark('private-xml-roster-grants-only-its-numeric-workspace-claims');

  const monitorToken = (await services.originalSession.login({name: monitor, password})).token;
  assert.equal(sourceReply('config-monitor').status, 200);
  assert.equal(sourceReply('save-as-monitor-source-counterexample').status, 201);
  assert.equal(sourceReply('save-own-no-save-key-authenticated').status, 201);
  await request('GET', configPath(own), 403, {token: monitorToken, owner: 'monitor'});
  await request('PUT', configPath(own) + '/report', 403, {token: monitorToken, owner: 'monitor', body: {title: 'Monitor denied'}});
  await request('PUT', configPath(own, 'ACCESS.ADDITIONAL') + '/report', 409, {token: session.token, owner: 'check-actor', body: {title: 'No save key'}});
  await request('GET', configPath(own, 'MISSING'), sourceReply('config-missing').status, {token: session.token, owner: 'check-actor'});
  for (const workspace of [sibling, foreign]) {
    await page.goto(base + checkPage(workspace));
    await page.getByRole('alert').filter({hasText: 'Diese Anmeldung ist für den gewählten Systemcheck nicht berechtigt.'}).waitFor();
    assert.equal(await page.locator('app-system-check-view').count(), 0);
    assert.equal(wire.some(row => row.path === configPath(workspace)), false);
    await request('GET', configPath(workspace), 403, {token: session.token, owner: 'check-actor'});
    await request('PUT', configPath(workspace) + '/report', 403, {token: session.token, owner: 'check-actor', body: {title: 'Foreign denied'}});
    assert.deepEqual(await reports(workspace), []);
  }
  assert.deepEqual(await reports(own), []);
  await page.screenshot({path: join(out, 'foreign-workspace-denied.png')});
  mark('wrong-role-foreign-workspace-and-no-save-key-cannot-write');

  await page.getByRole('link', {name: 'Gehe zur Startseite'}).click();
  const loaded = page.waitForResponse(response => matches(response, 'GET', configPath(own)));
  await checkChoice.click();
  const configReply = await loaded;
  assert.equal(configReply.status(), 200);
  assert.equal((await configReply.text()).includes(saveKey), false);
  await page.waitForURL(url => url.pathname === checkPage(own));
  const next = page.locator('#syscheck-next-step');
  await next.click();
  await page.waitForURL(/\/q$/);
  await next.click();
  await page.waitForURL(/\/r$/);
  const save = page.locator('#saveSystemCheckReportButton');
  await save.waitFor();
  assert.equal(await save.isDisabled(), true);
  await page.locator('#syscheck-previous-step').click();
  await page.locator('#device').fill('Owned answered device');
  await next.click();
  await page.waitForURL(/\/r$/);
  const saved = page.waitForResponse(response => matches(response, 'PUT', configPath(own) + '/report'));
  await save.click();
  const savedReply = await saved;
  assert.equal(savedReply.status(), sourceReply('save-own-check-with-key-authenticated').status);
  assert.equal(await savedReply.text(), '');
  const sent = savedReply.request().postDataJSON();
  assert.equal('title' in sent || 'keyPhrase' in sent, false);
  const persisted = await reports(own);
  assert.equal(persisted.length, 1);
  assert.equal(persisted[0].title, actor);
  assert.equal(persisted[0].checkId, check);
  assert.ok(persisted[0].questionnaire.some(answer => answer.value === 'Owned answered device'));
  await page.getByRole('heading', {name: 'Bericht gespeichert', exact: true}).waitFor();
  await page.locator('#globalConfirmationConfirmButton').click();
  await page.waitForURL(url => url.pathname === '/app/native-start');
  await checkChoice.waitFor();
  mark('required-answer-and-forced-title-persist-through-native-save');

  await page.reload();
  await checkChoice.waitFor();
  const logoutReply = page.waitForResponse(response => matches(response, 'DELETE', '/session'));
  await page.locator('app-native-account-menu .account-button').click();
  await page.locator('[data-cy="logout-button"]').click();
  await page.locator('#originalParticipantLogoutConfirmButton').click();
  assert.equal((await logoutReply).status(), sourceReply('logout-syscheck').status);
  await page.locator('input[name="name"]').waitFor();
  assert.equal(await page.locator('[data-cy^="syscheck-"]').count(), 0);
  await request('GET', '/session', sourceReply('session-after-logout').status, {token: session.token, owner: 'revoked-check-actor'});
  await request('GET', configPath(own), sourceReply('config-invalid').status, {token: session.token, owner: 'revoked-check-actor'});
  assert.deepEqual(await reports(own), persisted);
  assert.ok(wire.every(row => !row.bearer));
  assert.ok(wire.some(row => row.path === configPath(own) + '/report' && row.nativeToken));
  assert.deepEqual(browserErrors, []);
  mark('native-sign-out-removes-claims-and-revokes-credential');
  await writeFile(join(out, 'result.json'), JSON.stringify({verified: true, browser: browser.version(), headful, markers, wire, api}, null, 2));
} catch (error) {
  await page?.screenshot({path: join(out, 'failure.png')}).catch(() => {});
  await writeFile(join(out, 'result.json'), JSON.stringify({verified: false, error: String(error), markers, wire, api, browserErrors}, null, 2));
  throw error;
} finally {
  await browser?.close();
  if (server) await stopNativeSmokeServer(server);
  await storage?.shutdown();
}
