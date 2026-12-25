import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {access, mkdir, mkdtemp, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {chromium} from 'playwright';
import {createFirstSliceServices} from '@testcenter-rewrite-app/application';
import {createSqliteFirstSliceStorage} from '@testcenter-rewrite-app/sqlite-store';
import {prepareOriginalXmlSchemaValidator} from '../packages/application/dist/packages/application/src/original-xml-schema.js';
import {readNativeSmokeResponse, stopNativeSmokeServer} from './native-monitor-smoke-io.mjs';
import {raceWithSmokeDeadline} from './smoke-deadline.mjs';

const frontend = resolve(process.env.UI_SMOKE_FRONTEND_ROOT || '.');
const schemaCache = resolve(process.env.FIRST_SLICE_XML_SCHEMA_CACHE || '.data/original-xml-schemas');
const scratch = await mkdtemp(join(tmpdir(), 'owned-native-browser-warning-'));
const out = resolve(process.env.UI_SMOKE_ARTIFACT_DIR || scratch, 'native-browser-warning');
const headful = ['1', 'true', 'yes', 'on'].includes((process.env.UI_SMOKE_HEADFUL ?? '').toLowerCase());
const password = 'Owned native browser warning password';
const warningAdmin = 'owned-warning-admin';
const actors = {participant: 'owned-warning-participant', monitor: 'owned-warning-monitor'};
const workspaceGroup = 'WARNING.GROUP';
const checkId = 'WARNING.CHECK';
const browserCard = 'app-native-login-browser-notice mat-card';
const minimumChrome = process.env.FIRST_SLICE_ORIGINAL_UI_VERSION === '19.0' ? 153 : 157;
const outdatedChrome = version => `Ihr Browser Chrome ${version} ist veraltet und könnte zu Fehlern führen. Bitte verwenden Sie eine aktuelle Version.`;
const chromeUserAgent = version => `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${version} Safari/537.36`;
const schema = {SysCheck: 'testcenter-syscheck-xml/18.0', Testtakers: 'testcenter-testtaker-xml/18.0'};
const xml = (type, content) => `<${type} xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:noNamespaceSchemaLocation="https://w3id.org/iqb/spec/${schema[type]}">${content}</${type}>`;
const entries = [
  {label: 'participant', path: '/participant', host: 'app-native-participant-entry'},
  {label: 'monitor', path: '/app/group-monitor', host: 'app-native-monitor-entry'}
];
const markers = [], observations = [], errors = [];
let server, browser, storage, base, workspaceNumber;

function mark(label) {
  markers.push(label);
  console.log(`native_browser_warning=${label}:passed`);
}

async function seed(database) {
  storage = createSqliteFirstSliceStorage(database);
  const {repository} = storage;
  const validator = await prepareOriginalXmlSchemaValidator(schemaCache, false);
  const services = createFirstSliceServices({repository, originalXmlSchemaValidator: validator, xmlSchemaProfile: 'original-19'});
  await services.adminAuth.bootstrapAdminUser({username: warningAdmin, password});
  const tenant = await services.platform.createTenant({tenantKey: 'owned-browser-warning', displayName: 'Owned browser warning'});
  const workspace = await services.platform.createWorkspace({tenantKey: tenant.tenantKey, workspaceKey: 'owned', displayName: 'Owned warning'});
  const scope = {tenantKey: tenant.tenantKey, workspaceKey: workspace.workspaceKey};
  const upload = (fileName, sourceDocument) => services.contentIntake.uploadWorkspaceFile({...scope, fileName, sourceDocument, mediaType: 'application/xml'});
  await upload('check.xml', xml('SysCheck', `<Metadata><Id>${checkId}</Id><Label>Owned warning check</Label></Metadata><Config skipnetwork="true"/>`));
  await upload('people.xml', xml('Testtakers', `<Metadata/><Group id="${workspaceGroup}" label="Owned warning group">` +
    `<Login name="${actors.participant}" pw="${password}" mode="sys-check-login"/>` +
    `<Login name="${actors.monitor}" pw="${password}" mode="monitor-group"/></Group>`));
  workspaceNumber = await repository.getOrCreateOriginalWorkspaceNumber(workspace);
}

async function showEntry(page, entry) {
  await page.goto(base + entry.path);
  await page.locator(`${entry.host} input[name="name"]`).waitFor();
  return page.locator(`${entry.host} ${browserCard}`);
}

async function proveWarning(card, message) {
  if (!message) {
    assert.equal(await card.count(), 0);
    return;
  }
  await card.waitFor();
  assert.equal((await card.locator('mat-card-content').innerText()).trim(), message);
  assert.equal(await card.locator('mat-icon svg').count(), 1);
  assert.equal(await card.getByRole('button').count(), 0);
}

function sessionResponse(page) {
  return page.waitForResponse(response => response.request().method() === 'PUT' && new URL(response.url()).pathname === '/session/login');
}

async function signInDespiteWarning(page, entry, card, message) {
  const advance = page.locator('[data-cy="login-user"]');
  await page.locator('input[name="name"]').fill(actors[entry.label]);
  assert.equal(await advance.isEnabled(), true);
  await advance.click();
  await page.locator('input[name="password"]').fill(password);
  await proveWarning(card, message);
  assert.equal(await advance.isEnabled(), true);
  const pending = sessionResponse(page);
  await advance.click();
  const reply = await pending;
  assert.equal(reply.status(), 200);
  const grant = await reply.json();
  assert.equal(grant.loginName, actors[entry.label]);
  assert.ok(grant.token);
  if (entry.label === 'participant') {
    assert.deepEqual(grant.claims.sysCheck.map(row => [String(row.workspaceId), row.id]), [[String(workspaceNumber), checkId]]);
    await page.waitForURL(url => url.pathname === `/app/check/${workspaceNumber}/${checkId}/w`);
  } else {
    assert.ok(grant.claims.testGroupMonitor.some(row => row.id === workspaceGroup));
    await page.locator('app-native-starter').waitFor();
  }
  await card.waitFor({state: 'detached'});
  const actual = await readNativeSmokeResponse(base + '/session', {headers: {AuthToken: grant.token}});
  assert.equal(actual.status, 200);
  assert.equal(JSON.parse(actual.text).loginName, actors[entry.label]);
  return reply.status();
}

async function probe({name, userAgent, warning, routes, nonblocking = false}) {
  const observation = {name, emulatedUserAgent: !!userAgent, entries: []};
  observations.push(observation);
  for (const entry of entries) {
    const context = await browser.newContext({locale: 'de-DE', viewport: {width: 1280, height: 850}, ...(userAgent ? {userAgent} : {})});
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    page.on('pageerror', error => errors.push({name, entry: entry.label, error: String(error)}));
    try {
      if (routes && entry.label === 'participant') {
        await page.goto(base + '/app/privacy');
        await page.locator('app-native-public-info-page').waitFor();
        assert.equal(await page.locator(browserCard).count(), 0);
        observation.privacyPath = new URL(page.url()).pathname;
        await page.goto(base + '/app/ops');
        await page.locator('app-original-admin-login').waitFor();
        assert.equal(await page.locator(browserCard).count(), 0);
        observation.adminPath = new URL(page.url()).pathname;
      }
      const card = await showEntry(page, entry);
      assert.equal(await page.evaluate(() => localStorage.getItem('testcenter-native-monitor-session')), null);
      const observedAgent = await page.evaluate(() => navigator.userAgent);
      observation.userAgent = observedAgent;
      if (userAgent) assert.equal(observedAgent, userAgent);
      const version = observedAgent.match(/(?:HeadlessChrome|Chrome)\/(\d+\.\d+\.\d+)/u)?.[1];
      assert.ok(version, observedAgent);
      if (!userAgent) assert.equal(Number(version.split('.')[0]), Number(browser.version().split('.')[0]));
      const expected = warning === undefined && Number(version.split('.')[0]) < minimumChrome ? outdatedChrome(version) : warning || null;
      await proveWarning(card, expected);
      const measurement = {entry: entry.label, path: new URL(page.url()).pathname, text: expected, visible: !!expected};
      observation.entries.push(measurement);
      if (nonblocking) {
        await page.screenshot({path: join(out, name + '-' + entry.label + '.png')});
        measurement.nativeSignInStatus = await signInDespiteWarning(page, entry, card, expected);
      }
    } catch (error) {
      await page.screenshot({path: join(out, name + '-' + entry.label + '-failure.png')}).catch(() => {});
      throw error;
    } finally { await context.close(); }
  }
  mark(name);
}

async function proveApplicationWarning() {
  const credentials = await fetch(base + '/api/v1/admin/auth/sign-in', {method: 'POST',
    headers: {'content-type': 'application/json'}, body: JSON.stringify({username: warningAdmin, password})});
  assert.equal(credentials.status, 200);
  const {sessionToken} = await credentials.json();
  const text = 'Wartung am Testcenter. <strong>Bitte später erneut anmelden.</strong>';
  const saved = await fetch(base + '/api/v1/admin/original-interface/application-settings', {method: 'PATCH',
    headers: {'content-type': 'application/json', authorization: 'Bearer ' + sessionToken},
    body: JSON.stringify({globalWarningText: text, globalWarningExpiresAt: null})});
  assert.equal(saved.status, 200);
  await saved.arrayBuffer();

  const belowMinimum = (minimumChrome - 1) + '.0.9000';
  const context = await browser.newContext({locale: 'de-DE', viewport: {width: 390, height: 850}, userAgent: chromeUserAgent(belowMinimum + '.12')});
  try {
    const page = await context.newPage();
    for (const entry of entries) {
      const browserWarning = await showEntry(page, entry);
      await proveWarning(browserWarning, outdatedChrome(belowMinimum));
      const notice = page.locator(entry.host + ' .login-section mat-card[role="alert"]');
      await notice.waitFor();
      assert.equal(await notice.locator('mat-card-content').innerText(), text);
      assert.equal(await notice.locator('strong').count(), 0);
      assert.equal(await notice.getByRole('button').count(), 0);
      assert.equal(await notice.evaluate(card => card.getBoundingClientRect().top >=
        card.closest('.login-section').querySelector('form').getBoundingClientRect().bottom), true);
      assert.equal(await page.getByText(text, {exact: true}).count(), 1);
    }
    await page.goto(base + '/app/privacy');
    await page.locator('app-native-public-info-page').waitFor();
    assert.equal(await page.getByText(text, {exact: true}).count(), 0);
  } finally { await context.close(); }
  mark('application-warning-uses-the-login-card-and-stays-plain-text');
}

await mkdir(out, {recursive: true});
console.log(`owned_artifacts=${out}`);
try {
  await access(join(frontend, 'dist/apps/web/browser/index.html'));
  const database = join(scratch, 'owned.sqlite');
  await seed(database);
  const api = pathToFileURL(resolve('apps/api/dist/apps/api/src/index.js')).href;
  const ownership = new URL('./native-monitor-smoke-io.mjs', import.meta.url).href;
  server = spawn(process.execPath, ['--input-type=module', '-e', `
    import {createProductionApiServer} from ${JSON.stringify(api)};
    import {bindNativeSmokeServerOwner} from ${JSON.stringify(ownership)};
    const server = await createProductionApiServer();
    bindNativeSmokeServerOwner(server);
    server.listen(0, '127.0.0.1', () => process.send({port:server.address().port}));
  `], {cwd: frontend, stdio: ['ignore', 'ignore', 'inherit', 'ipc'], env: {...process.env,
    FIRST_SLICE_STORE: 'sqlite', FIRST_SLICE_SQLITE_FILE: database, FIRST_SLICE_BOOTSTRAP_DEMO: 'false',
    FIRST_SLICE_OPERATOR_AUTH_REQUIRED: 'true', FIRST_SLICE_XML_SCHEMA_PROFILE: 'original-19',
    FIRST_SLICE_XML_SCHEMA_CACHE: schemaCache, FIRST_SLICE_XML_SCHEMA_DOWNLOAD: 'false', REQUIRE_LOGIN_PASSWORD: 'false'}
  });
  const port = await raceWithSmokeDeadline(new Promise((done, reject) => {
    server.once('message', message => done(message.port));
    server.once('error', reject);
    server.once('exit', () => reject(Error('Owned browser warning API exited before listening.')));
  }), 20000, () => { throw Error('Owned browser warning API startup timed out.'); });
  base = `http://127.0.0.1:${port}`;

  browser = await chromium.launch({headless: !headful, channel: process.env.UI_SMOKE_BROWSER_CHANNEL || undefined});
  await probe({name: 'real-browser-user-agent-and-route-scope', routes: true});
  const belowMinimum = (minimumChrome - 1) + '.0.9000';
  await probe({name: 'chrome-below-original-minimum', userAgent: chromeUserAgent(belowMinimum + '.12'), warning: outdatedChrome(belowMinimum)});
  await probe({name: 'chrome-at-inclusive-original-minimum', userAgent: chromeUserAgent(minimumChrome + '.0.1.1'), warning: null});
  await probe({name: 'historical-warning-is-local-and-does-not-block-real-sign-ins', userAgent: chromeUserAgent('90.0.4430.93'),
    warning: outdatedChrome('90.0.4430'), routes: true, nonblocking: true});
  await proveApplicationWarning();
  assert.deepEqual(errors, []);
  await writeFile(join(out, 'result.json'), JSON.stringify({verified: true, browser: browser.version(), headful, markers, observations}, null, 2));
} catch (error) {
  await writeFile(join(out, 'result.json'), JSON.stringify({verified: false, error: String(error), markers, observations, errors}, null, 2));
  throw error;
} finally {
  await browser?.close();
  if (server) await stopNativeSmokeServer(server);
  await storage?.shutdown();
}
