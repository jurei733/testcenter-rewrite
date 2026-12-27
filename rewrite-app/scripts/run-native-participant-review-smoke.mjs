import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {once} from 'node:events';
import {access, mkdir, mkdtemp, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {pathToFileURL} from 'node:url';
import {chromium} from 'playwright';
import {createFirstSliceServices} from '@testcenter-rewrite-app/application';
import {createSqliteFirstSliceStorage} from '@testcenter-rewrite-app/sqlite-store';
import {prepareOriginalXmlSchemaValidator} from '../packages/application/dist/packages/application/src/original-xml-schema.js';
import {readNativeSmokeResponse, stopNativeSmokeServer} from './native-monitor-smoke-io.mjs';
import {runNativeParticipantReviewSmoke} from './native-participant-review-smoke.mjs';
import {checkReviewSaveOrder} from './native-review-save-order.mjs';
import {createServerRequestFailureGate} from './server-request-failure-gate.mjs';

const app = resolve(process.env.UI_SMOKE_FRONTEND_ROOT || '.');
await access(join(app, 'dist/apps/web/browser/index.html'));
const scratch = await mkdtemp(join(tmpdir(), 'owned-native-review-'));
const output = process.env.UI_SMOKE_ARTIFACT_DIR
  ? resolve(process.env.UI_SMOKE_ARTIFACT_DIR, 'native-participant-review')
  : await mkdtemp(join(tmpdir(), 'native-participant-review-evidence-'));
await mkdir(output, {recursive: true});
const file = join(scratch, 'owned.sqlite');
const schemaCache = resolve(process.env.FIRST_SLICE_XML_SCHEMA_CACHE || '.data/original-xml-schemas');
const password = 'Owned native review ' + randomBytes(18).toString('hex');
const xml = (type, schema, body) => `<${type} xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:noNamespaceSchemaLocation="https://w3id.org/iqb/spec/${schema}">${body}</${type}>`;

async function seed() {
  const validator = await prepareOriginalXmlSchemaValidator(schemaCache, false);
  const storage = createSqliteFirstSliceStorage(file);
  try {
    const services = createFirstSliceServices({repository: storage.repository,
      originalXmlSchemaValidator: validator, xmlSchemaProfile: 'original-19'});
    const {tenantKey} = await services.platform.createTenant({tenantKey: 'owned-review', displayName: 'Owned review'});
    const {workspaceKey} = await services.platform.createWorkspace({tenantKey, workspaceKey: 'owned', displayName: 'Owned review'});
    const scope = {tenantKey, workspaceKey};
    const upload = (fileName, sourceDocument, mediaType = 'application/xml') =>
      services.contentIntake.uploadWorkspaceFile({...scope, fileName, sourceDocument, mediaType});
    await upload('owned-player.html', `<!doctype html><html>
<script type="application/ld+json">{"$schema":"https://raw.githubusercontent.com/verona-interfaces/metadata/master/verona-module-metadata.json","id":"owned-review-player","version":"1.2.3","specVersion":"6.0","metadataVersion":"2.0","type":"player","name":[{"lang":"de","value":"Owned review player"}]}</script>
<body><label>Owned answer <input disabled></label><script>
addEventListener('message', event => {
  if (event.source === parent && event.data?.type === 'vopStartCommand') {
    document.querySelector('input').disabled = false;
  }
});
parent.postMessage({type:'vopReadyNotification', metadata:{specVersion:'6.0'}}, '*');
</script></body></html>`, 'text/html');
    await upload('unit.xml', xml('Unit', 'unit-xml/17.6', '<Metadata><Id>OWNED.UNIT</Id><Label>Owned Unit</Label></Metadata><Definition player="owned-review-player@1.2.3">Owned definition</Definition>'));
    await upload('booklet.xml', xml('Booklet', 'testcenter-booklet-xml/18.0', '<Metadata><Id>OWNED.BROWSER</Id><Label>Owned Review Booklet</Label></Metadata><Units><Unit id="OWNED.UNIT" label="Owned Unit"/><Unit id="OWNED.UNIT" alias="OWNED.SECOND" label="Owned Second Unit"/></Units>'));
    await upload('other-booklet.xml', xml('Booklet', 'testcenter-booklet-xml/18.0', '<Metadata><Id>OWNED.OTHER</Id><Label>Owned Other Booklet</Label></Metadata><Units><Unit id="OWNED.UNIT" label="Owned Other Unit"/></Units>'));
    await services.workspaceAdminRead.importParticipantRoster({...scope, rosterText: xml('Testtakers', 'testcenter-testtaker-xml/18.0',
      `<Metadata/><Group id="OWNED.REVIEWS" label="Owned reviews">${['trial', 'review'].map(mode =>
        `<Login name="native-review-${mode}" pw="${password}" mode="run-${mode}"><Booklet>OWNED.BROWSER</Booklet><Booklet>OWNED.OTHER</Booklet></Login>`).join('')}
        <Login name="review-order" pw="${password}" mode="run-trial"><Booklet>OWNED.BROWSER</Booklet></Login></Group>`)});
  } finally {await storage.shutdown();}
  // Number sequences are seeded only inside the disposable database. Actual
  // reviews and their identifiers still come from ordinary browser actions.
  const db = new DatabaseSync(file);
  try {
    assert.equal(db.prepare('UPDATE original_native_review_counters SET last_number = ?').run('9007199254740992').changes, 2);
  } finally {db.close();}
}

const checks = [], errors = [];
const gate = createServerRequestFailureGate();
const mark = name => {
  checks.push(name);
  console.log('native_participant_review=' + name + ':passed');
};
let server, browser, passed = false;
try {
  await seed();
  const api = pathToFileURL(resolve('apps/api/dist/apps/api/src/index.js')).href;
  server = spawn(process.execPath, ['--input-type=module', '-e', `
    import {createProductionApiServer} from ${JSON.stringify(api)};
    import {bindNativeSmokeServerOwner} from ${JSON.stringify(new URL('./native-monitor-smoke-io.mjs', import.meta.url).href)};
    const server = await createProductionApiServer();
    bindNativeSmokeServerOwner(server);
    server.listen(0, '127.0.0.1', () => process.send(server.address().port));
  `], {cwd: app, env: {...process.env, FIRST_SLICE_STORE: 'sqlite', FIRST_SLICE_SQLITE_FILE: file,
    FIRST_SLICE_BOOTSTRAP_DEMO: 'false', FIRST_SLICE_OPERATOR_AUTH_REQUIRED: 'true', REQUIRE_LOGIN_PASSWORD: 'false',
    FIRST_SLICE_XML_SCHEMA_PROFILE: 'original-19', FIRST_SLICE_XML_SCHEMA_CACHE: schemaCache, FIRST_SLICE_XML_SCHEMA_DOWNLOAD: 'false',
    FIRST_SLICE_PROOF_OF_WORK_SCOPES: 'participant', FIRST_SLICE_PROOF_OF_WORK_SECRET: randomBytes(32).toString('hex'),
    FIRST_SLICE_PROOF_OF_WORK_PREVIOUS_SECRET: '', FIRST_SLICE_PROOF_OF_WORK_MAX_NUMBER: '12',
    FIRST_SLICE_PROOF_OF_WORK_TTL_MS: '60000', FIRST_SLICE_NATIVE_WEBSOCKET_ENABLED: 'false'},
  stdio: ['ignore', 'pipe', 'pipe', 'ipc']});
  gate.observeStream(server.stdout);
  gate.observeStream(server.stderr);
  const startup = new AbortController();
  const port = await Promise.race([once(server, 'message', {signal: startup.signal}).then(([value]) => value),
    once(server, 'exit', {signal: startup.signal}).then(([code]) => {throw Error('Owned API startup exited ' + code);}),
    once(AbortSignal.timeout(20_000), 'abort', {signal: startup.signal}).then(() => {throw Error('Owned API startup timed out');})])
    .finally(() => startup.abort());
  const base = 'http://127.0.0.1:' + port;
  const denied = await readNativeSmokeResponse(base + '/reviews/export', {headers: {Accept: 'text/csv'}});
  assert.equal(denied.status, 401);
  mark('native-csv-export-requires-an-authenticated-actor');
  browser = await chromium.launch({channel: process.env.UI_SMOKE_BROWSER_CHANNEL?.trim() || undefined,
    headless: process.env.CI === 'true' && process.env.UI_SMOKE_HEADFUL !== 'true'});
  await runNativeParticipantReviewSmoke({browser, base, password, out: output, mark, errors});
  await checkReviewSaveOrder({browser, base, password, errors, mark});
  assert.deepEqual(errors, []);
  gate.assertHealthy();
  passed = true;
} finally {
  try {
    await browser?.close();
    if (server) await stopNativeSmokeServer(server);
  } finally {
    await writeFile(join(output, 'result.json'), JSON.stringify({passed, browserVersion: browser?.version(), checks, errors}, null, 2) + '\n');
    await rm(scratch, {force: true, recursive: true});
  }
}
