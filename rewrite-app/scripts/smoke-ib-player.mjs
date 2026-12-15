import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { access, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { setTimeout as delay } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import { brotliDecompressSync } from 'node:zlib';
import { chromium } from 'playwright';
import { workspaceZip } from './workspace-zip-fixture.mjs';
import { withChromiumIbRuntime } from './chromium-ib-runtime.mjs';
import { captureChromiumFrameDiagnostics } from './chromium-frame-diagnostics.mjs';

const frontend = resolve(process.env.UI_SMOKE_FRONTEND_ROOT || '.');
await access(join(frontend, 'dist/apps/web/browser/index.html'));
const scratch = await mkdtemp(join(tmpdir(), 'owned-native-ib-'));
const artifacts = process.env.UI_SMOKE_ARTIFACT_DIR
  ? resolve(process.env.UI_SMOKE_ARTIFACT_DIR, 'native-ib-player')
  : await mkdtemp(join(tmpdir(), 'testcenter-native-ib-result-'));
await mkdir(artifacts, { recursive: true });
process.stdout.write(`owned_artifacts=${artifacts}\n`);
const receipt = { success: false, stages: [], resourceResponses: [], browserErrors: [] };
const mark = stage => { receipt.stages.push(stage); console.log('native_ib_stage=' + stage); };
const xml = (name, schema, body) => `<${name} xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:noNamespaceSchemaLocation="https://w3id.org/iqb/spec/${schema}">${body}</${name}>`;
const hash = data => createHash('sha256').update(data).digest('hex');
const redact = value => String(value).replace(/\/file\/[^/\s]+/g, '/file/<capability>');
const fixtureRoot = resolve('test-fixtures/original-testcenter');
const sqliteFile = join(scratch, 'owned.sqlite');
const xmlSchemaCache = resolve(process.env.FIRST_SLICE_XML_SCHEMA_CACHE || '.data/original-xml-schemas');
Object.assign(process.env, {
  FIRST_SLICE_STORE: 'sqlite', FIRST_SLICE_SQLITE_FILE: sqliteFile,
  FIRST_SLICE_BOOTSTRAP_DEMO: 'false', FIRST_SLICE_OPERATOR_AUTH_REQUIRED: 'true',
  FIRST_SLICE_XML_SCHEMA_PROFILE: 'original-19', FIRST_SLICE_XML_SCHEMA_DOWNLOAD: 'false',
  FIRST_SLICE_XML_SCHEMA_CACHE: xmlSchemaCache,
  REQUIRE_LOGIN_PASSWORD: 'false', FIRST_SLICE_PROOF_OF_WORK_SCOPES: ''
});

let server, browser, context, page;
try {
  const { createProductionApiServer } = await import(pathToFileURL(resolve('apps/api/dist/apps/api/src/index.js')));
  process.chdir(frontend);
  server = await createProductionApiServer();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`;
  const post = async (path, body, status, token) => {
    const response = await fetch(base + path, { method: 'POST', headers: {
      'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {})
    }, body: JSON.stringify(body), signal: AbortSignal.timeout(20000) });
    const payload = await response.json();
    assert.equal(response.status, status, path + ': ' + (payload.error || payload.message || 'unexpected status'));
    return payload;
  };
  const credentials = { username: 'owned-ib-root', password: 'Owned IB admin pass-1!' };
  await post('/api/v1/admin/auth/bootstrap', { ...credentials, displayName: 'Owned IB admin' }, 201);
  const { sessionToken } = await post('/api/v1/admin/auth/sign-in', credentials, 200);
  const corpus = JSON.parse(await readFile(join(fixtureRoot, 'corpus.json'), 'utf8'));
  const source = corpus.veronaPlayerFamilyPackages.find(item => item.family === 'IB ItemBuilder migration study');
  const player = brotliDecompressSync(Buffer.from(await readFile(join(fixtureRoot, source.playerFixture), 'utf8'), 'base64'));
  const definition = await readFile(join(fixtureRoot, source.definitionFixture), 'utf8');
  const resource = Buffer.from(await readFile(join(fixtureRoot, source.resourceFixture), 'utf8'), 'base64');
  assert.deepEqual([hash(player), hash(definition), hash(resource)], [source.playerSha256, source.definitionSha256, source.resourceSha256]);
  receipt.corpus = { playerCommit: source.sourceCommit, runtimeCommit: source.runtimeSourceCommit, playerHash: source.playerSha256,
    definitionHash: source.definitionSha256, resourceHash: source.resourceSha256 };

  const tenantKey = 'owned-native-ib', workspaceKey = 'ib', actor = 'student-official-ib';
  const booklet = 'BOOKLET.OFFICIAL.IB-0.2', unit = 'UNIT.OFFICIAL.IB-SIMPLE';
  await post('/api/v1/platform/tenants', { tenantKey, displayName: 'Owned IB' }, 201, sessionToken);
  const workspace = '/api/v1/tenants/' + tenantKey + '/workspaces';
  await post(workspace, { workspaceKey, displayName: 'Owned IB' }, 201, sessionToken);
  const archive = workspaceZip([
    ['Booklet.xml', xml('Booklet', 'testcenter-booklet-xml/18.0', `<Metadata><Id>${booklet}</Id><Label>Official IB ItemBuilder migration study</Label></Metadata><Units><Unit id="${unit}" label="IB Simple sample"/></Units>`)],
    ['Simple.xml', xml('Unit', 'unit-xml/17.6', `<Metadata><Id>${unit}</Id><Label>IB Simple sample</Label></Metadata><Definition player="${source.playerKey}"><![CDATA[${definition}]]></Definition><Dependencies><File for="player">${source.requiredResourceId}</File></Dependencies>`)],
    ['verona-player-ib-0.2.0.html', player],
    ['IB_SAMPLE_2025.itcr.zip', resource],
    ['Testtakers.xml', xml('Testtakers', 'testcenter-testtaker-xml/18.0', `<Metadata/><Group id="Owned.IB" label="Owned IB group"><Login name="${actor}" mode="run-hot-return"><Booklet>${booklet}</Booklet></Login></Group>`)]
  ].map(([name, bytes]) => [name, Buffer.from(bytes)]));
  const imported = await post(workspace + '/' + workspaceKey + '/files', { fileName: 'official-ib.zip', mediaType: 'application/zip', sourceDocument: 'data:application/zip;base64,' + archive.toString('base64') }, 201, sessionToken);
  receipt.intake = { archiveReport: imported.archiveReport, workspaceAvailability: imported.workspaceAvailability };
  assert.equal(imported.archiveReport.rejectedCount, 0, JSON.stringify(imported.archiveReport));
  assert.equal(imported.archiveReport.importedCount, 5);
  assert.equal(imported.workspaceAvailability.status, 'available');
  mark('owned-xsd-validated-packaged-ib-imported-and-available');

  const headful = ['1', 'true', 'yes', 'on'].includes(String(process.env.UI_SMOKE_HEADFUL || '').toLowerCase());
  browser = await chromium.launch({ channel: process.env.UI_SMOKE_BROWSER_CHANNEL || undefined,
    headless: process.env.CI === 'true' && !headful });
  receipt.browser = browser.version();
  context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  page = await context.newPage();
  page.setDefaultTimeout(16000);
  page.on('pageerror', error => receipt.browserErrors.push(redact(error)));
  let operatorCredentialLeaks = 0;
  page.on('request', request => {
    const requestHeaders = request.headers();
    if (requestHeaders.authorization === `Bearer ${sessionToken}` || requestHeaders.authtoken === sessionToken) operatorCredentialLeaks++;
  });
  await page.goto(base + '/app/');
  await page.getByRole('textbox', { name: 'Anmeldename' }).fill(actor);
  const signIn = page.waitForResponse(item => item.request().method() === 'PUT' && new URL(item.url()).pathname === '/session/login');
  const opened = page.waitForResponse(item => item.request().method() === 'GET' && /^\/test\/[1-9]\d*$/.test(new URL(item.url()).pathname));
  await page.getByRole('button', { name: 'Weiter', exact: true }).click();
  const access = await signIn;
  assert.equal(access.status(), 200);
  const actorAccess = await access.json();
  assert.deepEqual(actorAccess.access.test, [booklet]);
  const start = page.locator(`[data-cy="booklet-${booklet}"] button`);
  await Promise.race([start.waitFor(), page.waitForURL(/\/native-test\//)]);
  if (!new URL(page.url()).pathname.includes('/native-test/')) await start.click();
  await page.waitForURL(/\/native-test\/[1-9]\d*\/u\/1$/);
  receipt.path = new URL(page.url()).pathname;
  mark('ordinary-native-login-opened-owned-ib-test');
  const test = await opened;
  assert.equal(test.status(), 200);
  const testPath = new URL(test.url()).pathname;
  const { workspaceId: workspaceNumber } = await test.json();
  const scope = { groupToken: actorAccess.groupToken, workspaceNumber };
  const resourceWitness = async (runtime, phase) => {
    const resources = await runtime.reloadResources();
    for (const response of [resources.document, resources.script]) {
      assert.equal(response.headers['x-testcenter-resource-adapter'], 'ib-opaque-parent-origin-v1');
      assert.equal(response.headers.vary, 'Sec-Fetch-Dest');
      receipt.resourceResponses.push({ phase, path: redact(new URL(response.url).pathname), status: response.status,
        resourceType: response.type, contentType: response.headers['content-type'], frameId: response.frameId,
        loaderId: response.loaderId, adapter: response.headers['x-testcenter-resource-adapter'] });
    }
    return resources.document;
  };
  const rawRoot = `/file/${encodeURIComponent(scope.groupToken)}/ws_${workspaceNumber}/Resource/`;
  for (const [member, digest] of [
    ['IB_SAMPLE_2025.itcr.zip', source.resourceSha256],
    ['IB_SAMPLE_2025/runtimes/ib-runtime.9.9.0.html', '80ab4da7e66af31bb51c8f59f32447cff6ce6a08218aa1f98266eddb0fb41f9d'],
    ['IB_SAMPLE_2025/runtimes/9.9.0/main.220e1b93.js', '126598c5211ed8cf88858fda0fcfee40f8cb454f83cae03919a3956e09b8f008']
  ]) {
    const raw = await fetch(base + rawRoot + member, { signal: AbortSignal.timeout(10000) });
    assert.equal(raw.status, 200);
    assert.equal(raw.headers.get('x-testcenter-resource-adapter'), null);
    assert.equal(hash(Buffer.from(await raw.arrayBuffer())), digest);
  }
  mark('ordinary-native-resource-downloads-preserve-pinned-package-and-members');

  const visibleControls = async runtime => {
    await runtime.waitVisible('input[type=checkbox]');
    await runtime.waitVisible('input[type=text]');
    return runtime.evaluate(`({
      checked: document.querySelector('input[type=checkbox]').checked,
      text: document.querySelector('input[type=text]').value
    })`);
  };
  const blank = { checked: false, text: '' };
  receipt.controls = {};
  const before = await withChromiumIbRuntime(context, page, scope, async runtime => {
    await runtime.waitVisible('input[type=checkbox]');
    return resourceWitness(runtime, 'before-input');
  });
  await assert.rejects(withChromiumIbRuntime(context, page, { ...scope, groupToken: scope.groupToken + '-foreign' },
    () => assert.fail('Foreign runtime must fail before dispatching pointer input.')), /selected native group and workspace/u);
  await withChromiumIbRuntime(context, page, scope, async runtime => {
    assert.deepEqual(runtime.identity, { frameId: before.frameId, loaderId: before.loaderId });
    assert.deepEqual(await runtime.evaluate("[...document.querySelectorAll('button')].map(button => button.textContent)"), ['Next Task', 'Cancel Task']);
    receipt.controls.initial = await visibleControls(runtime);
    assert.deepEqual(receipt.controls.initial, blank);
    const player = page.locator('iframe.unitHost');
    await player.evaluate(element => {
      const rect = element.getBoundingClientRect();
      const cover = document.createElement('div');
      cover.id = 'ib-pointer-proof-cover';
      Object.assign(cover.style, { position: 'fixed', left: `${rect.x}px`, top: `${rect.y}px`,
        width: `${rect.width}px`, height: `${rect.height}px`, zIndex: '2147483647' });
      document.body.append(cover);
    });
    try {
      await assert.rejects(runtime.click('input[type=checkbox]'), /Player must not be covered/u);
      assert.equal(await runtime.evaluate("document.querySelector('input[type=checkbox]').checked"), false);
    } finally { await page.locator('#ib-pointer-proof-cover').evaluate(element => element.remove()); }
    await runtime.click('input[type=checkbox]');
    assert.equal(await runtime.evaluate("document.querySelector('input[type=checkbox]').checked"), true);
    await runtime.click('input[type=text]');
    await page.keyboard.type('7');
    await page.keyboard.press('Tab');
    receipt.controls.beforeReload = await visibleControls(runtime);
    assert.deepEqual(receipt.controls.beforeReload, { checked: true, text: '7' });
    const events = await runtime.inputEvents();
    for (const inputType of ['checkbox', 'text']) assert.ok(events.some(event => event.type === 'input' && event.inputType === inputType && event.trusted));
    await player.screenshot({ path: join(artifacts, 'interactive-player.png') });
  });
  mark('trusted-checkbox-and-text-events-on-the-official-opaque-runtime');

  const unitRead = testPath + '/unit/' + unit + '/alias/' + unit;
  const readUnit = async () => {
    const response = await fetch(base + unitRead, { headers: { AuthToken: actorAccess.token }, signal: AbortSignal.timeout(10000) });
    assert.equal(response.status, 200);
    return response.json();
  };
  const interactions = value => JSON.parse(value.dataParts.scores || '[]').find(score => score.id === 'nbUserInteractions')?.value ?? -1;
  const saved = await (async () => {
    const deadline = Date.now() + 12000;
    while (Date.now() < deadline) {
      const current = await readUnit();
      if (current.dataParts.variables && interactions(current) >= 2) return current;
      await delay(150);
    }
    throw new Error('Both real IB input interactions did not persist before reload.');
  })();
  assert.equal(saved.unitResponseType, source.unitStateType);
  receipt.variables = JSON.parse(saved.dataParts.variables).map(({ id, value }) => ({ id, value }));
  assert.deepEqual(receipt.variables, [{ id: 'VarA', value: 0 }]);
  const verifyPartTypes = () => {
    const database = new DatabaseSync(sqliteFile, { readOnly: true });
    try {
      const rows = database.prepare('SELECT unit_json FROM original_native_units WHERE original_native_units.unit_name = ? COLLATE NOCASE').all(unit);
      assert.equal(rows.length, 1, 'Only the owned native unit record may provide part-type evidence.');
      const parts = JSON.parse(rows[0].unit_json).parts;
      for (const id of ['variables', 'scores']) assert.equal(parts.find(part => part.id === id)?.responseType, source.unitStateType);
    } finally { database.close(); }
  };
  verifyPartTypes();
  mark('real-native-http-returns-persisted-variables-and-scores');

  await page.addInitScript(() => {
    if (window !== window.top) return;
    const gate = { ready: false, armed: false, scores: [] };
    window.__ownedIbGate = gate;
    const add = window.setTimeout.bind(window);
    const cancel = window.clearTimeout.bind(window);
    const pending = new Map();
    window.addEventListener('message', event => {
      const player = document.querySelector('iframe.unitHost');
      if (!player || event.source !== player.contentWindow || !event.isTrusted) return;
      if (event.data?.type === 'vopReadyNotification') gate.ready = true;
      if (event.data?.type === 'vopStateChangedNotification') {
        const scores = event.data.unitState?.dataParts?.scores;
        if (typeof scores === 'string') gate.scores.push(scores);
      }
    }, { capture: true });
    window.setTimeout = (callback, timeout, ...args) => {
      if (!gate.ready || gate.armed || timeout !== 0 || typeof callback !== 'function') return add(callback, timeout, ...args);
      const proceed = () => {
        if (!gate.armed) { pending.set(first, add(proceed, 10)); return; }
        pending.delete(first);
        callback(...args);
      };
      const first = add(proceed, 0);
      pending.set(first, first);
      return first;
    };
    window.clearTimeout = id => { cancel(pending.get(id) ?? id); pending.delete(id); };
  });
  const reloadUnit = async () => {
    const beforeReload = await page.evaluate(() => performance.timeOrigin);
    const freshRead = page.waitForResponse(item => item.request().method() === 'GET' && new URL(item.url()).pathname === unitRead);
    await page.reload();
    const response = await freshRead;
    assert.equal(response.status(), 200);
    assert.equal((await response.request().allHeaders()).authtoken, actorAccess.token);
    assert.notEqual(await page.evaluate(() => performance.timeOrigin), beforeReload);
    await page.waitForURL(url => url.pathname === receipt.path);
    assert.equal(new URL(page.url()).pathname, receipt.path);
    const reentered = await response.json();
    assert.equal(reentered.dataParts.variables, saved.dataParts.variables);
    return reentered;
  };
  const observeStart = async evaluatePlayer => {
    await evaluatePlayer(`(() => {
      window.__ownedIbStart = [];
      window.addEventListener('message', event => {
        if (event.source === window.parent && event.data?.type === 'vopStartCommand') {
          window.__ownedIbStart.push({ trusted: event.isTrusted, state: structuredClone(event.data.unitState) });
        }
      }, { capture: true });
      return true;
    })()`);
    await page.evaluate(() => { window.__ownedIbGate.armed = true; });
  };
  const verifyStart = async (runtime, reentered) => {
    await runtime.waitVisible('input[type=text]');
    const restored = await runtime.evaluatePlayer('window.__ownedIbStart ?? null');
    const start = restored?.find(packet => packet.trusted && packet.state?.dataParts);
    assert.ok(start, 'The rebound opaque Player must receive a genuine native Start.');
    assert.deepEqual(start.state.dataParts, reentered.dataParts);
    assert.equal(start.state.presentationProgress, reentered.state.PRESENTATION_PROGRESS);
    assert.equal(start.state.responseProgress, reentered.state.RESPONSE_PROGRESS);
    return { trusted: start.trusted, parts: Object.keys(start.state.dataParts), matchedExactWireParts: true };
  };

  const reentered = await reloadUnit();
  assert.ok(interactions(reentered) >= interactions(saved));
  await withChromiumIbRuntime(context, page, scope, async runtime => {
    receipt.observedStart = await verifyStart(runtime, reentered);
    // IQB 19.0 and 19.2 pass the persisted parts to this pinned IB 0.2
    // snapshot. It starts a fresh task and later emits its own new scores.
    receipt.controls.afterReload = await visibleControls(runtime);
    assert.deepEqual(receipt.controls.afterReload, blank);
    const deadline = Date.now() + 15000;
    let updated;
    while (Date.now() < deadline) {
      const current = await readUnit();
      assert.equal(current.dataParts.variables, saved.dataParts.variables);
      const reported = await page.evaluate(() => window.__ownedIbGate.scores);
      if (reported.includes(current.dataParts.scores)) {
        updated = current;
        break;
      }
      assert.ok(interactions(current) >= interactions(saved), 'Stored interactions changed before a matching Player report.');
      await delay(150);
    }
    assert.ok(updated, 'Expected a persisted score report from the rebound IB Player.');
    assert.equal(interactions(updated), 0);
    receipt.interactions = { saved: interactions(saved), reentered: interactions(reentered), reportedAgain: interactions(updated) };
    receipt.controls.afterScoreUpdate = await visibleControls(runtime);
    assert.deepEqual(receipt.controls.afterScoreUpdate, blank);
    mark('ib-simple-visible-controls-and-player-score-reset-match-original');
    await page.screenshot({ path: join(artifacts, 'restored-player.png') });
    await resourceWitness(runtime, 'after-native-reload');
  }, 25000, observeStart);
  const after = await readUnit();
  assert.equal(after.dataParts.variables, saved.dataParts.variables);
  assert.equal(interactions(after), 0);
  assert.equal(after.unitResponseType, source.unitStateType);
  // A second page load must read the new score from storage and deliver it
  // to a new Player, even when the controls look identical to the first reload.
  const reportedScores = await page.evaluate(() => window.__ownedIbGate.scores);
  const secondRead = await reloadUnit();
  assert.ok(reportedScores.includes(secondRead.dataParts.scores), 'Expected the complete scores reported by the previous Player.');
  assert.equal(interactions(secondRead), 0);
  assert.equal(secondRead.unitResponseType, source.unitStateType);
  await withChromiumIbRuntime(context, page, scope, async runtime => {
    receipt.secondStart = await verifyStart(runtime, secondRead);
    receipt.interactions.secondReload = interactions(secondRead);
    receipt.controls.secondReload = await visibleControls(runtime);
    assert.deepEqual(receipt.controls.secondReload, blank);
    mark('ib-simple-second-reload-delivers-persisted-replacement-scores');
  }, 25000, observeStart);
  verifyPartTypes();
  assert.equal(operatorCredentialLeaks, 0);
  assert.deepEqual(receipt.browserErrors, []);
  mark('new-native-document-refetched-owned-unit-and-retained-persisted-ib-state');
  receipt.success = true;
} catch (error) {
  if (page) {
    receipt.frames = page.frames().map(frame => ({ name: frame.name(), path: redact(frame.url()) }));
    receipt.visible = await page.locator('body').innerText().catch(() => undefined);
    await captureChromiumFrameDiagnostics(context, page, line => process.stderr.write(redact(line) + '\n')).catch(() => undefined);
    await page.screenshot({ path: join(artifacts, 'failure.png') }).catch(() => undefined);
  }
  receipt.error = redact(error);
  throw error;
} finally {
  await browser?.close();
  if (server) await new Promise(done => server.close(done));
  await rm(scratch, { recursive: true, force: true });
  await writeFile(join(artifacts, 'result.json'), JSON.stringify(receipt, null, 2) + '\n');
}
