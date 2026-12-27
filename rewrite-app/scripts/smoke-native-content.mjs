import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { access, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
import { stopNativeSmokeServer } from './native-monitor-smoke-io.mjs';
import { raceWithSmokeDeadline } from './smoke-deadline.mjs';
import { waitForMaterialDialog } from './material-dialog-ready.mjs';

const frontend = resolve(process.env.UI_SMOKE_FRONTEND_ROOT || '.');
await access(join(frontend, 'dist/apps/web/browser/index.html'));
const schemaCache = resolve(process.env.FIRST_SLICE_XML_SCHEMA_CACHE || '.data/original-xml-schemas');
const scratch = await mkdtemp(join(tmpdir(), 'owned-native-content-'));
const artifacts = process.env.UI_SMOKE_ARTIFACT_DIR && resolve(process.env.UI_SMOKE_ARTIFACT_DIR, 'native-content');
if (artifacts) await mkdir(artifacts, { recursive: true });
const module = pathToFileURL(resolve('apps/api/dist/apps/api/src/index.js')).href;
const ownership = pathToFileURL(resolve('scripts/native-monitor-smoke-io.mjs')).href;
let server, browser;
async function startFixture(profile) {
  server = spawn(process.execPath, ['--input-type=module', '-e', `
    import { createProductionApiServer } from ${JSON.stringify(module)};
    import { bindNativeSmokeServerOwner } from ${JSON.stringify(ownership)};
    const server = await createProductionApiServer();
    bindNativeSmokeServerOwner(server);
    server.listen(0, '127.0.0.1', () => process.send(server.address().port));
  `], { cwd: frontend, env: {
    ...process.env, FIRST_SLICE_STORE: 'sqlite', FIRST_SLICE_SQLITE_FILE: join(scratch, profile + '.sqlite'),
    FIRST_SLICE_BOOTSTRAP_DEMO: 'true', FIRST_SLICE_OPERATOR_AUTH_REQUIRED: 'true',
    FIRST_SLICE_XML_SCHEMA_PROFILE: profile, FIRST_SLICE_XML_SCHEMA_DOWNLOAD: 'false',
    FIRST_SLICE_XML_SCHEMA_CACHE: schemaCache, FIRST_SLICE_PROOF_OF_WORK_SCOPES: '', REQUIRE_LOGIN_PASSWORD: 'false'
  }, stdio: ['ignore', 'ignore', 'inherit', 'ipc'] });
  const port = await raceWithSmokeDeadline(new Promise((done, reject) => {
    server.once('message', done);
    server.once('error', reject);
    server.once('exit', code => reject(new Error('Owned native content API exited ' + code)));
  }), 20_000, () => { throw new Error('Owned native content API did not start'); });
  return 'http://127.0.0.1:' + port;
}

const requestAt = base => async (method, path, status, token, body) => {
  const response = await fetch(base + path, { method, headers: {
    ...(token ? { Authorization: 'Bearer ' + token } : {}),
    ...(body === undefined ? {} : { 'Content-Type': 'application/json' })
  }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  assert.equal(response.status, status, `${method} ${path}`);
  return response;
};
const signIn = async (request, username, password) =>
  (await (await request('POST', '/api/v1/admin/auth/sign-in', 200, '', { username, password })).json()).sessionToken;

const xml = (type, spec, body) =>
  `<${type} xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:noNamespaceSchemaLocation="https://w3id.org/iqb/spec/${spec}">${body}</${type}>`;
const player = `<!doctype html><html><script type="application/ld+json">${JSON.stringify({
  $schema: 'https://raw.githubusercontent.com/verona-interfaces/metadata/master/verona-module-metadata.json',
  id: 'owned-content-player', version: '6.0.4', specVersion: '6.0', metadataVersion: '2.0', type: 'player',
  name: [{ lang: 'de', value: 'Eigener Player' }]
})}</script><main>Eigener Player</main></html>`;
const unit = xml('Unit', 'unit-xml/17.6',
  '<Metadata><Id>OWNED.UNIT</Id><Label>Aufgabe Ω</Label></Metadata><Definition player="owned-content-player@6.0.4">Aufgabe Ω</Definition>');
const booklet = xml('Booklet', 'testcenter-booklet-xml/18.0',
  '<Metadata><Id>OWNED.BOOK</Id><Label>Testheft Ω</Label></Metadata><Units><Unit id="OWNED.UNIT" label="Aufgabe Ω"/></Units>');
const file = (name, mimeType, value) => ({ name, mimeType, buffer: Buffer.from(value) });
const initial = [
  file('owned-player.html', 'text/html', player), file('owned-unit.xml', 'application/xml', unit),
  file('owned-booklet.xml', 'application/xml', booklet), file('owned-disposable.txt', 'text/plain', 'Disposable workspace resource.\n')
];
const report = { passed: false, browser: '', checks: [], browserErrors: [] };
const mark = name => {
  report.checks.push(name);
  console.log('native_content=' + name + ':passed');
};
const cy = (target, key) => target.locator('[data-cy="' + key + '"]');
const pending = (page, method, path) => {
  const response = page.waitForResponse(item => item.request().method() === method && new URL(item.url()).pathname === path);
  void response.catch(() => {});
  return response;
};

try {
  const base = await startFixture('original-19');
  const request = requestAt(base);
  const root = await signIn(request, 'demo-admin', 'demo-admin-password');
  const tenant = '/api/v1/tenants/demo-tenant';
  const workspaceKey = 'owned-native-content';
  const scope = tenant + '/workspaces/' + workspaceKey;
  const label = 'Eigener Datei-Arbeitsbereich';
  await request('POST', tenant + '/workspaces', 201, root, { workspaceKey, displayName: label });
  const username = 'owned-content-writer';
  const initialPassword = 'Owned-content-initial-' + randomBytes(12).toString('hex');
  const password = 'Owned-content-changed-' + randomBytes(12).toString('hex');
  await request('POST', '/api/v1/admin/users', 201, root, { username, password: initialPassword,
    roleAssignments: [{ role: 'workspace_admin', tenantKey: 'demo-tenant', workspaceKey, accessMode: 'read_write' }] });
  const initialSession = await signIn(request, username, initialPassword);
  await request('POST', '/api/v1/admin/auth/password', 200, initialSession, { password });

  browser = await chromium.launch({ channel: process.env.UI_SMOKE_BROWSER_CHANNEL || undefined,
    headless: process.env.CI === 'true' && process.env.UI_SMOKE_HEADFUL !== 'true' });
  report.browser = browser.version();
  const page = await browser.newPage({ viewport: { width: 1280, height: 844 }, locale: 'de-DE', acceptDownloads: true });
  page.on('pageerror', error => report.browserErrors.push(String(error)));
  await page.goto(base + '/app/ops?ui=original', { waitUntil: 'domcontentloaded' });
  await page.locator('#adminUsername').fill(username);
  await page.locator('#adminPassword').fill(password);
  const signed = pending(page, 'POST', '/api/v1/admin/auth/sign-in');
  await page.locator('#adminSignInButton').click();
  const accepted = await signed;
  assert.equal(accepted.status(), 200);
  const { sessionToken: writer } = await accepted.json();
  await cy(page, 'workspace-card-' + label).getByRole('button').click();
  const readyCatalog = page.locator('#originalWorkspaceFiles[aria-busy="false"]');
  await readyCatalog.waitFor();
  const route = /^\/app\/admin\/([1-9][0-9]*)\/files$/.exec(new URL(page.url()).pathname);
  assert.ok(route);
  const workspace = '/workspace/' + route[1];
  const catalog = async () => (await (await request('GET', scope + '/files', 200, writer)).json()).items.map(item => item.fileName).sort();
  const statistics = async expected => {
    const panels = page.locator('mat-expansion-panel');
    const count = Object.values(expected).reduce((total, entry) => total + entry.count, 0);
    const summary = 'Alle ' + (count === 1 ? '' : count + ' ') + 'Dateien im Arbeitsbereich sind Valide.';
    await page.getByText(summary, {exact: true}).waitFor();
    assert.equal(await panels.count(), Object.keys(expected).length);
    for (const [type, {count, participants}] of Object.entries(expected)) {
      const panel = panels.filter({has: cy(page, 'files-checkAll-' + type)});
      const description = await panel.locator('mat-panel-description span').allTextContents();
      assert.deepEqual(description.map(text => text.trim()), [
        count + (count === 1 ? ' Datei' : ' Dateien'),
        ...(participants === undefined ? [] : [', ' + participants + ' Teilnehmer'])
      ]);
    }
  };
  assert.deepEqual(await catalog(), []);
  await page.getByText('Dieser Arbeitsbereich enthält noch keine Dateien!', { exact: true }).waitFor();

  const upload = async (batch, {status = 201, message} = {}) => {
    const sent = pending(page, 'POST', workspace + '/file');
    await cy(page, 'upload-file-select').setInputFiles(batch);
    const uploaded = await sent;
    assert.equal(uploaded.status(), status);
    assert.equal(await uploaded.request().headerValue('AuthToken'), writer);
    assert.match(await uploaded.request().headerValue('content-type'), /^multipart\/form-data; boundary=/);
    const files = await uploaded.json();
    assert.deepEqual(Object.keys(files).map(path => path.split('/').at(-1)).sort(), batch.map(item => item.name).sort());
    const errors = Object.values(files).flatMap(info => info.error ?? []);
    assert.equal(errors.length === 0, status === 201, JSON.stringify(errors));
    await cy(page, 'close-upload-report').waitFor();
    const reportText = await cy(page, 'upload-report').innerText();
    for (const { name } of batch) assert.ok(reportText.includes(name), name);
    if (message) {
      assert.match(reportText, message);
      assert.match(JSON.stringify(files), message);
    }
    if (status === 207) assert.match(reportText, /Abgelehnt/);
    await cy(page, 'close-upload-report').click();
    await cy(page, 'close-upload-report').waitFor({state: 'hidden'});
    await readyCatalog.waitFor();
  };
  await upload(initial);
  await statistics({Booklet: {count: 1}, Unit: {count: 1}, Resource: {count: 2}});
  mark('owned-workspace-multipart-upload-and-report');

  const paths = ['Booklet/owned-booklet.xml', 'Resource/owned-disposable.txt', 'Resource/owned-player.html', 'Unit/owned-unit.xml'];
  assert.deepEqual(await catalog(), paths);
  const downloadPath = workspace + '/file/Unit/owned-unit.xml';
  const downloaded = page.waitForEvent('download');
  void downloaded.catch(() => {});
  const downloadResponse = pending(page, 'GET', downloadPath);
  await cy(page, 'owned-unit.xml').click();
  const [artifact, reply] = await Promise.all([downloaded, downloadResponse]);
  assert.equal(reply.status(), 200);
  assert.equal(artifact.suggestedFilename(), 'owned-unit.xml');
  assert.deepEqual(await readFile(await artifact.path()), initial[1].buffer);
  assert.equal((await fetch(base + downloadPath)).status, 401);
  mark('workspace-download-delivers-exact-unit-bytes-and-requires-login');

  // Keyboard activation must follow the render that enables deletion.
  // press() by itself can focus the previous control while this one is disabled.
  const deleteFiles = page.locator('button[data-cy="delete-files"]:enabled');
  const select = async name => {
    const row = page.locator('mat-row').filter({ has: cy(page, name) });
    await row.locator('input[type="checkbox"]').check();
  };
  const deleteSelection = async (expected, deleted, used) => {
    await deleteFiles.press('Enter');
    await waitForMaterialDialog(page);
    await page.getByText('Sie haben 2 Dateien ausgewählt. Sollen diese gelöscht werden?', { exact: true }).waitFor();
    const result = pending(page, 'DELETE', workspace + '/files');
    await page.getByRole('dialog').getByRole('button', { name: 'Löschen', exact: true }).click();
    const response = await result;
    assert.equal(response.status(), 207);
    assert.equal(await response.request().headerValue('AuthToken'), writer);
    assert.deepEqual(response.request().postDataJSON().f.sort(), [...expected].sort());
    const body = await response.json();
    assert.deepEqual(body.deleted.sort(), [...deleted].sort());
    assert.deepEqual(body.was_used, used);
    if (used.length) await page.getByText(/1 Dateien werden von anderen verwendet und wurden nicht gelöscht/).waitFor();
    await readyCatalog.waitFor();
  };
  await select('owned-unit.xml');
  await select('owned-disposable.txt');
  await deleteSelection([paths[1], paths[3]], [paths[1]], [paths[3]]);
  assert.deepEqual(await catalog(), [paths[0], paths[2], paths[3]]);
  mark('mixed-deletion-reports-and-keeps-dependent-unit');
  await select('owned-unit.xml');
  await select('owned-booklet.xml');
  await deleteSelection([paths[0], paths[3]], [paths[0], paths[3]], []);
  assert.deepEqual(await catalog(), [paths[2]]);
  await statistics({Resource: {count: 1}});
  mark('co-selected-dependant-and-dependency-are-both-deleted');

  const roster = file('owned-roster.xml', 'application/xml', xml('Testtakers', 'testcenter-testtaker-xml/18.0',
    '<Metadata/><Group id="OWNED.GROUP" label="Lerngruppe Ω"><Login name="owned-reader" mode="run-hot-return">' +
    '<Booklet>OWNED.BOOK</Booklet></Login><Login name="owned-second" mode="run-hot-restart">' +
    '<Booklet>OWNED.BOOK</Booklet></Login></Group>'));
  const check = file('owned-check.xml', 'application/xml', xml('SysCheck', 'testcenter-syscheck-xml/18.0',
    '<Metadata><Id>OWNED.CHECK</Id><Label>Prüfung Ω</Label></Metadata><Config unit="OWNED.UNIT" skipnetwork="true">' +
    '<Q id="device" type="string" prompt="Gerätename"/></Config>'));
  await upload([initial[1], initial[2], roster, check]);
  const expectedFiles = [paths[0], paths[2], 'SysCheck/' + check.name, 'Testtakers/' + roster.name, paths[3]];
  assert.deepEqual(await catalog(), expectedFiles);
  const allTypes = {Booklet: {count: 1}, Unit: {count: 1}, Resource: {count: 1},
    SysCheck: {count: 1}, Testtakers: {count: 1, participants: 2}};
  await statistics(allTypes);
  for (const item of [roster, check]) {
    const download = page.waitForEvent('download');
    void download.catch(() => {});
    await cy(page, item.name).click();
    const artifact = await download;
    assert.equal(artifact.suggestedFilename(), item.name);
    assert.deepEqual(await readFile(await artifact.path()), item.buffer);
  }
  mark('multipart-roster-and-system-check-with-linked-booklet-and-unit-round-trip');

  await upload([initial[2]], {message: /overwritten/});
  const changedId = booklet.replace('OWNED.BOOK', 'OWNED.ALTERNATE');
  await upload([file(initial[2].name, 'application/xml', changedId)], {status: 207, message: /did already exist/});
  await upload([file('duplicate.xml', 'application/xml', booklet)], {status: 207, message: /Duplicate Booklet-Id/});
  await page.reload({waitUntil: 'domcontentloaded'});
  await readyCatalog.waitFor();
  await statistics(allTypes);
  mark('file-type-totals-and-participant-counts-follow-import-delete-and-reload');
  await cy(page, 'files-checkbox-OWNED.BOOK').waitFor();
  assert.deepEqual(await catalog(), expectedFiles);
  const original = page.waitForEvent('download');
  void original.catch(() => {});
  await cy(page, initial[2].name).click();
  assert.deepEqual(await readFile(await (await original).path()), initial[2].buffer);
  // Rejected replacement must not reserve the alternate ID in the catalogue.
  await upload([file('alternate.xml', 'application/xml', changedId)]);
  assert.deepEqual(await catalog(), ['Booklet/alternate.xml', ...expectedFiles]);
  mark('rejected-id-change-keeps-active-booklet-bytes-and-releases-unused-id');
  assert.deepEqual(report.browserErrors, []);
  if (artifacts) await page.screenshot({ path: join(artifacts, 'native-workspace-files.png') });

  // A large catalogue can still be validating a confirmed delete when the
  // operator returns to the starter and signs out. Hold the real request
  // until the browser has received both decisions. Never mock either reply.
  const deletionUrl = base + workspace + '/files';
  const signOutPath = '/api/v1/admin/auth/sign-out';
  const submitted = [];
  page.on('request', r => {
    if (r.url() === deletionUrl && r.method() === 'DELETE') submitted.push(r.postDataJSON().f);
  });
  const logo = cy(page, 'logo');
  const workspaceCard = cy(page, 'workspace-card-' + label);
  await select('alternate.xml');
  await deleteFiles.press('Enter');
  await waitForMaterialDialog(page);
  await cy(page, 'dialog-cancel').click();
  await logo.click();
  await workspaceCard.getByRole('button').click();
  await readyCatalog.waitFor();
  await cy(page, 'files-checkbox-OWNED.ALTERNATE').waitFor();
  assert.deepEqual(await catalog(), ['Booklet/alternate.xml', ...expectedFiles]);
  assert.deepEqual(submitted, []);
  mark('file-deletion-cancelled-before-immediate-return-to-starter');
  const order = [];
  page.on('response', r => {
    if (r.url() === deletionUrl && r.request().method() === 'DELETE') order.push('delete response');
  });
  page.on('request', r => {
    if (r.url() === base + signOutPath && r.method() === 'POST') order.push('sign-out request');
  });
  const releaseDelete = Promise.withResolvers();
  await page.route(deletionUrl, async route => {
    if (route.request().method() === 'DELETE') await releaseDelete.promise;
    await route.continue();
  });
  const dispatch = page.waitForRequest(r => r.method() === 'DELETE' && r.url() === deletionUrl);
  void dispatch.catch(() => {});
  const deletion = pending(page, 'DELETE', workspace + '/files');
  const signedOut = pending(page, 'POST', signOutPath);
  try {
    await select('alternate.xml');
    await deleteFiles.press('Enter');
    await waitForMaterialDialog(page);
    // Leave as soon as the logo accepts pointer input. Waiting for the
    // DELETE here would mask a decision lost during the dialog animation.
    await cy(page, 'dialog-confirm').click();
    await logo.click();
    await workspaceCard.waitFor();
    assert.deepEqual((await dispatch).postDataJSON().f, ['Booklet/alternate.xml']);
    await cy(page, 'account-button').click();
    await cy(page, 'logout-button').click();
    await waitForMaterialDialog(page);
    await page.locator('#originalParticipantLogoutConfirmButton').click();
    await Promise.race([
      page.locator('#originalOperatorStarterHeader[aria-busy="true"]').waitFor(),
      signedOut
    ]);
  } finally {
    releaseDelete.resolve();
  }
  const removed = await deletion;
  assert.equal(removed.status(), 207, 'Signing out must not revoke the writer before the confirmed delete completes');
  assert.deepEqual((await removed.json()).deleted, ['Booklet/alternate.xml']);
  assert.equal((await signedOut).status(), 200);
  assert.deepEqual(order, ['delete response', 'sign-out request']);
  assert.deepEqual(submitted, [['Booklet/alternate.xml']]);
  await page.waitForURL(/\/native-start\/login$/);
  const remaining = await (await request('GET', scope + '/files', 200, root)).json();
  assert.deepEqual(remaining.items.map(item => item.fileName).sort(), expectedFiles);
  assert.deepEqual(report.browserErrors, []);
  mark('file-deletion-survives-immediate-return-to-starter');
  mark('confirmed-file-deletion-completes-before-sign-out-from-starter');
  await browser.close();
  browser = undefined;
  await stopNativeSmokeServer(server);

  // The old gate exercised the supported compatibility parser. Keep those
  // source and release contracts in a separate database under that profile.
  const compatibility = requestAt(await startFixture('legacy-compatibility'));
  const administrator = await signIn(compatibility, 'demo-admin', 'demo-admin-password');
  const demo = tenant + '/workspaces/demo-workspace';
  const sourceDocument = '<Booklet><Metadata><Id>booklet:starter</Id><Label>Starter</Label></Metadata><Units>' +
    '<Unit id="entry" label="Entry"/>' +
    '<Testlet id="participant-route"><Unit id="participant-route" label="Participant Route"><description>Read the participant prompt.</description>' +
    '<prompt>Explain how the starter example works.</prompt></Unit></Testlet>' +
    '<Testlet id="timed-paused"><Unit id="paused" label="Paused Work"><Definition><![CDATA[<section>Answer the direct Testcenter definition prompt.</section>]]></Definition></Unit></Testlet>' +
    '</Units></Booklet>';
  const source = (await (await compatibility('POST', demo + '/source-packages', 201, administrator, {
    fileName: 'starter-source.xml', mediaType: 'application/xml', sourceDocument
  })).json()).sourcePackage;
  const sourcePath = demo + '/source-packages/' + source.sourcePackageId;
  const imported = await (await compatibility('POST', demo + '/import-jobs', 201, administrator, { sourcePackageId: source.sourcePackageId })).json();
  assert.equal(imported.importJob.status, 'completed', JSON.stringify(imported.importJob.diagnostics));
  const release = imported.stagedContentRelease;
  assert.ok(release);
  const detail = (await (await compatibility('GET', sourcePath, 200, administrator)).json()).sourcePackageDetail.sourcePackage;
  assert.equal(detail.sourcePackageId, source.sourcePackageId);
  assert.equal(detail.fileName, 'starter-source.xml');
  const releasePath = demo + '/content-releases/' + release.contentReleaseId;
  const runtime = (await (await compatibility('GET', releasePath, 200, administrator)).json()).contentReleaseDetail.contentRelease.runtimeSnapshot;
  assert.deepEqual(runtime.bookletEntries[0].unitEntries.map(({ displayLabel, description, content }) => [displayLabel, description ?? '', content ?? '']), [
    ['Entry', '', ''],
    ['Participant Route', 'Read the participant prompt.', 'Explain how the starter example works.'],
    ['Paused Work', '', 'Answer the direct Testcenter definition prompt.']
  ]);
  const sourceDownload = await compatibility('GET', sourcePath + '/download', 200, administrator);
  assert.match(sourceDownload.headers.get('content-disposition'), /starter-source\.xml/);
  assert.equal(await sourceDownload.text(), sourceDocument);
  await compatibility('GET', sourcePath, 401, '');
  await compatibility('GET', releasePath, 401, '');
  mark('authorized-source-and-release-details-retain-prompts-and-original-download');

  report.passed = true;
} finally {
  try { await browser?.close(); }
  finally {
    try { if (server) await stopNativeSmokeServer(server); }
    finally {
      if (artifacts) await writeFile(join(artifacts, 'result.json'), JSON.stringify(report, null, 2) + '\n');
      await rm(scratch, { recursive: true, force: true });
    }
  }
}
