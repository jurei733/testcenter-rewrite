import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {access, mkdir, mkdtemp, rm} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {readNativeSmokeResponse, stopNativeSmokeServer} from './native-monitor-smoke-io.mjs';
import {createServerRequestFailureGate} from './server-request-failure-gate.mjs';

export const nativeFixtureXml = (tag, schema, body) =>
  `<${tag} xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:noNamespaceSchemaLocation="https://w3id.org/iqb/spec/${schema}">${body}</${tag}>`;

export function nativeBrowserReply(page, method, path, status) {
  const pending = page.waitForResponse(item => (typeof path === 'string' ? new URL(item.url()).pathname === path : path(new URL(item.url()).pathname)) &&
    item.request().method() === method && (status === undefined || item.status() === status));
  void pending.catch(() => {});
  return pending;
}

export async function launchOwnedNativeParticipant(page, base, user, password, booklet) {
  await page.goto(base + '/app/');
  return signInOwnedNativeParticipant(page, user, password, booklet);
}

export async function signInOwnedNativeParticipant(page, user, password, booklet) {
  const started = nativeBrowserReply(page, 'PUT', '/test');
  await page.getByRole('textbox', {name: 'Anmeldename', exact: true}).fill(user);
  const submit = page.locator('[data-cy=login-user]');
  await submit.click();
  await page.getByLabel('Kennwort', {exact: true}).fill(password);
  const challenge = nativeBrowserReply(page, 'POST', '/session/challenge');
  const signed = nativeBrowserReply(page, 'PUT', '/session');
  await submit.click();
  assert.equal((await challenge).status(), 200);
  const session = await signed;
  assert.equal(session.status(), 200);
  const identity = await session.json();
  assert.equal(identity.loginName, user);
  assert.deepEqual(identity.claims.test.map(claim => claim.id), [booklet]);
  const opened = await started;
  assert.equal(opened.status(), 201);
  assert.deepEqual(opened.request().postDataJSON(), {bookletName: booklet});
  assert.equal(await opened.request().headerValue('authtoken'), identity.token);
  const id = (await opened.text()).trim();
  assert.match(id, /^[1-9][0-9]*$/u);
  return {id, token: identity.token};
}

export async function withOwnedNativeParticipantBrowser(options) {
  if (!options.postgresUrl) return runOwnedNativeParticipantBrowser(options);
  const {withPostgresTestScope} = await import('./postgres-test-scope.mjs');
  return withPostgresTestScope(options.postgresUrl, postgresUrl =>
    runOwnedNativeParticipantBrowser({...options, postgresUrl}));
}

async function runOwnedNativeParticipantBrowser({scenario, seed, run, nativeWebSocket = false, postgresUrl, originalUiVersion, browserName = 'chromium'}) {
  const app = resolve(process.env.UI_SMOKE_FRONTEND_ROOT || '.');
  await access(join(app, 'dist/apps/web/browser/index.html'));
  const require = createRequire(join(app, 'package.json'));
  if (!['chromium', 'firefox', 'webkit'].includes(browserName)) throw new Error('Unsupported browser: ' + browserName);
  const engine = require('playwright')[browserName];
  const {createFirstSliceServices, prepareOriginalXmlSchemaValidator} =
    await import(pathToFileURL(require.resolve('@testcenter-rewrite-app/application')).href);
  const scratch = await mkdtemp(join(tmpdir(), 'owned-' + scenario + '-'));
  const output = process.env.UI_SMOKE_ARTIFACT_DIR ? resolve(process.env.UI_SMOKE_ARTIFACT_DIR, scenario)
    : await mkdtemp(join(tmpdir(), scenario + '-evidence-'));
  await mkdir(output, {recursive: true});
  const sqliteFile = join(scratch, 'owned.sqlite');
  const storeEnvironment = postgresUrl
    ? {FIRST_SLICE_STORE: 'postgres', FIRST_SLICE_POSTGRES_URL: postgresUrl}
    : {FIRST_SLICE_STORE: 'sqlite', FIRST_SLICE_SQLITE_FILE: sqliteFile};
  const schemaCache = resolve(process.env.FIRST_SLICE_XML_SCHEMA_CACHE || '.data/original-xml-schemas');
  const password = 'Owned native ' + randomBytes(18).toString('hex');
  const gate = createServerRequestFailureGate();
  let server, browser;
  try {
    const validator = await prepareOriginalXmlSchemaValidator(schemaCache, false);
    const storageModule = postgresUrl ? '@testcenter-rewrite-app/postgres-store' : '@testcenter-rewrite-app/sqlite-store';
    const storageFactory = await import(pathToFileURL(require.resolve(storageModule)).href);
    const storage = postgresUrl
      ? await storageFactory.createPostgresFirstSliceStorage(postgresUrl)
      : storageFactory.createSqliteFirstSliceStorage(sqliteFile);
    try {
      const services = createFirstSliceServices({repository: storage.repository,
        originalXmlSchemaValidator: validator, xmlSchemaProfile: 'original-19'});
      await seed({services, password});
    } finally {await storage.shutdown();}
    const api = pathToFileURL(join(app, 'apps/api/dist/apps/api/src/index.js')).href;
    const argumentsForServer = nativeWebSocket
      ? [fileURLToPath(new URL('./native-websocket-server.mjs', import.meta.url))]
      : ['--input-type=module', '-e', `
      import {createProductionApiServer} from ${JSON.stringify(api)};
      import {bindNativeSmokeServerOwner} from ${JSON.stringify(new URL('./native-monitor-smoke-io.mjs', import.meta.url).href)};
      const server = await createProductionApiServer();
      bindNativeSmokeServerOwner(server);
      server.listen(0, '127.0.0.1', () => process.send(server.address().port));
    `];
    server = spawn(process.execPath, argumentsForServer, {cwd: app, env: {...process.env, ...storeEnvironment,
      FIRST_SLICE_BOOTSTRAP_DEMO: 'false', FIRST_SLICE_OPERATOR_AUTH_REQUIRED: 'true', REQUIRE_LOGIN_PASSWORD: 'false',
      ...(originalUiVersion ? { FIRST_SLICE_ORIGINAL_UI_VERSION: originalUiVersion } : {}),
      FIRST_SLICE_XML_SCHEMA_PROFILE: 'original-19', FIRST_SLICE_XML_SCHEMA_CACHE: schemaCache, FIRST_SLICE_XML_SCHEMA_DOWNLOAD: 'false',
      FIRST_SLICE_PROOF_OF_WORK_SCOPES: 'participant', FIRST_SLICE_PROOF_OF_WORK_SECRET: randomBytes(32).toString('hex'),
      FIRST_SLICE_PROOF_OF_WORK_PREVIOUS_SECRET: '', FIRST_SLICE_PROOF_OF_WORK_MAX_NUMBER: '12',
      FIRST_SLICE_PROOF_OF_WORK_TTL_MS: '60000', FIRST_SLICE_NATIVE_WEBSOCKET_ENABLED: String(nativeWebSocket)},
    stdio: ['ignore', 'pipe', 'pipe', 'ipc']});
    gate.observeStream(server.stdout);
    gate.observeStream(server.stderr);
    const startup = new AbortController();
    const port = await Promise.race([once(server, 'message', {signal: startup.signal}).then(([value]) => nativeWebSocket ? value.port : value),
      once(server, 'exit', {signal: startup.signal}).then(([code]) => {throw Error('Owned API startup exited ' + code);}),
      once(AbortSignal.timeout(20_000), 'abort', {signal: startup.signal}).then(() => {throw Error('Owned API startup timed out');})])
      .finally(() => startup.abort());
    const base = 'http://127.0.0.1:' + port;
    const read = async (path, token, status = 200) => {
      const response = await readNativeSmokeResponse(base + path, {headers: {AuthToken: token}});
      assert.equal(response.status, status, path);
      return response.ok ? JSON.parse(response.text) : undefined;
    };
    browser = await engine.launch({
      channel: browserName === 'chromium' ? process.env.UI_SMOKE_BROWSER_CHANNEL?.trim() || undefined : undefined,
      headless: process.env.CI === 'true' && process.env.UI_SMOKE_HEADFUL !== 'true'});
    await run({browser, base, password, output, read, storageKind: storeEnvironment.FIRST_SLICE_STORE,
      ...(postgresUrl ? {postgresUrl} : {sqliteFile}),
      ...(nativeWebSocket ? {server} : {})});
    gate.assertHealthy();
  } finally {
    try {
      await browser?.close();
      if (server) await stopNativeSmokeServer(server);
    } finally {await rm(scratch, {recursive: true, force: true});}
  }
}
