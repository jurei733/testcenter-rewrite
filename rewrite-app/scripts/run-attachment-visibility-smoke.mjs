import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {access, mkdtemp, mkdir, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {basename, join, resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {listPath, seedAttachmentWorkspace} from './native-attachment-smoke-fixture.mjs';
import {launchAttachmentVisibilityBrowser, waitForBrowserObservation} from './native-attachment-visibility-browser.mjs';
import {bindNativeSmokeServerOwner, stopNativeSmokeServer} from './native-monitor-smoke-io.mjs';
import {raceWithSmokeDeadline} from './smoke-deadline.mjs';

// A genuine headed window and trusted document transitions are required.
// The named Y4M device supplies only camera pixels.
const frontendRoot = resolve(process.env.UI_SMOKE_FRONTEND_ROOT || '.');
await access(join(frontendRoot, 'dist/apps/web/browser/index.html'));
const scratch = await mkdtemp(join(tmpdir(), 'owned-native-attachment-visibility-'));
const failureArtifacts = process.env.UI_SMOKE_ARTIFACT_DIR ? resolve(process.env.UI_SMOKE_ARTIFACT_DIR) : scratch;
const artifacts = join(failureArtifacts, 'native-attachment-visibility');
await mkdir(artifacts, {recursive: true});
console.log('owned_artifacts=' + artifacts);
const database = join(scratch, 'owned.sqlite');
const film = join(scratch, 'visibility-camera.y4m');
const schemaCache = resolve(process.env.FIRST_SLICE_XML_SCHEMA_CACHE || '.data/original-xml-schemas');
const password = 'Owned native attachment visibility monitor password';
const manager = {tenant: 'demo-tenant', workspace: 'owned-visible-attachment', group: 'experimental-visible-attachment',
  label: 'Eigene Sichtbarkeitsgruppe Ω', person: 'owned-visible-photo-person', login: 'owned-visible-photo-monitor'};
const route = '/app/attachment-manager/' + encodeURIComponent(manager.group);
const markers = [], errors = [], windowStates = [], snapshots = {};
let server, page, base, rootToken, loginProof, windowId, originalState;

function mark(key) {
  markers.push(key);
  console.log('native_attachment_visibility=' + key + ':passed');
}

async function request(path, {method = 'GET', token = rootToken, native = false, body, status = 200} = {}) {
  const headers = {};
  if (token) headers[native ? 'AuthToken' : 'Authorization'] = native ? token : 'Bearer ' + token;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const reply = await fetch(base + path, {method, signal: AbortSignal.timeout(15000), headers,
    body: body === undefined ? undefined : JSON.stringify(body)});
  assert.equal(reply.status, status, method + ' ' + path);
  return reply;
}
const json = async (path, options) => (await request(path, options)).json();
const native = (path, token, options = {}) => request(path, {...options, native: true, token});
const rows = target => json(listPath(target), {native: true, token: target.token});

async function signInMonitor() {
  const requests = new Set(), responses = new Map(), finished = new Set();
  page.on('Network.requestWillBeSent', ({requestId, request}) => {
    if (request.method === 'PUT' && request.url === base + '/session/login') requests.add(requestId);
  });
  page.on('Network.responseReceived', ({requestId, response}) => {
    if (requests.has(requestId)) responses.set(requestId, response.status);
  });
  page.on('Network.loadingFinished', ({requestId}) => {
    if (requests.has(requestId)) finished.add(requestId);
  });
  await page.call('Network.enable');
  await page.call('Page.navigate', {url: base + '/app/native-start/login'});
  await page.click('.login-section input[name="name"]');
  await page.call('Input.insertText', {text: manager.login});
  await page.click('[data-cy="login-user"]');
  await page.click('.login-section input[name="password"]');
  await page.call('Input.insertText', {text: password});
  const firstStep = new Set(requests);
  await page.click('[data-cy="login-user"]');
  const login = await waitForBrowserObservation(
    () => [...responses].find(([id]) => finished.has(id) && !firstStep.has(id)), Boolean, 'actual native monitor login response');
  assert.equal(login[1], 200);
  const {body, base64Encoded} = await page.call('Network.getResponseBody', {requestId: login[0]});
  const identity = JSON.parse(base64Encoded ? Buffer.from(body, 'base64').toString('utf8') : body);
  assert.equal(identity.loginName, manager.login);
  assert.ok(identity.token);
  const groups = identity.claims.attachmentManager?.map(claim => claim.id);
  assert.deepEqual(groups, [manager.group]);
  manager.token = identity.token;
  loginProof = {status: login[1], loginName: identity.loginName, authorizedGroups: groups};
}

function waitForPage(fn, description, ...args) {
  return waitForBrowserObservation(() => page.evaluate(fn, ...args), Boolean, description);
}

function snapshot() {
  return page.evaluate(() => {
    const video = document.querySelector('#attachmentCaptureVideo');
    const stream = video?.srcObject;
    const tracks = stream?.getVideoTracks() ?? [];
    const probe = window.ownedAttachmentVisibility;
    return {
      path: location.pathname,
      visibility: document.visibilityState,
      hidden: document.hidden,
      focused: document.hasFocus(),
      cameraActive: Boolean(document.querySelector('.camera-shell.active')),
      stream: stream ? {width: video.videoWidth, height: video.videoHeight,
        trackStates: tracks.map(track => track.readyState), trackLabels: tracks.map(track => track.label)} : null,
      firstTrackStates: probe?.first?.getTracks().map(track => track.readyState) ?? [],
      resumedTrackStates: probe?.resumed?.getTracks().map(track => track.readyState) ?? [],
      sameDocument: probe ? probe.document === document : null,
      distinctStream: Boolean(probe?.first && probe?.resumed && probe.first !== probe.resumed),
      trustedEvents: probe?.events ?? []
    };
  });
}

async function noteWindow(phase, expected) {
  let observed;
  try {
    await waitForBrowserObservation(async () => {
      ({bounds: observed} = await page.call('Browser.getWindowBounds', {windowId}));
      return observed.windowState;
    }, state => state === expected, 'native ' + phase + ' window state ' + expected);
  } finally {
    if (observed) windowStates.push({phase, ...observed});
  }
}

function restore() {
  return page.call('Browser.setWindowBounds', {windowId, bounds: {windowState: originalState}});
}

function waitForLiveNamedCamera() {
  return waitForBrowserObservation(snapshot, state => state.visibility === 'visible' && state.focused &&
    state.cameraActive && state.stream?.width === 1280 && state.stream?.height === 720 &&
    state.stream.trackStates.includes('live') && state.stream.trackLabels.some(label => label.includes(basename(film))),
    'focused visible route and live selected Y4M video');
}

async function proveRealWindowLifecycle() {
  const window = await page.call('Browser.getWindowForTarget', {targetId: page.targetId});
  windowId = window.windowId;
  originalState = window.bounds.windowState || 'normal';
  assert.notEqual(originalState, 'minimized');
  await page.call('Page.bringToFront');
  await waitForPage(() => document.visibilityState === 'visible' && document.hasFocus(), 'the real foreground document');
  await page.evaluate(() => {
    const probe = window.ownedAttachmentVisibility = {document, events: []};
    document.addEventListener('visibilitychange', event => probe.events.push({
      state: document.visibilityState, hidden: document.hidden, trusted: event.isTrusted, at: performance.now()
    }));
  });
  await page.click('#startAttachmentCameraButton');
  await waitForLiveNamedCamera();
  await page.evaluate(() => {
    window.ownedAttachmentVisibility.first = document.querySelector('#attachmentCaptureVideo').srcObject;
  });
  snapshots.before = await snapshot();
  await noteWindow('before', originalState);
  mark('focused-visible-native-capture-has-live-camera');

  await page.call('Browser.setWindowBounds', {windowId, bounds: {windowState: 'minimized'}});
  await noteWindow('minimized', 'minimized');
  snapshots.released = await waitForBrowserObservation(snapshot, state => state.hidden && state.visibility === 'hidden' &&
    state.trustedEvents.some(event => event.trusted && event.hidden && event.state === 'hidden') &&
    state.firstTrackStates.length > 0 && state.firstTrackStates.every(status => status === 'ended') &&
    state.stream === null && !state.cameraActive,
    'trusted hidden event, detached video, and ended original camera tracks');
  mark('trusted-os-hidden-event-releases-and-detaches-original-tracks');

  await restore();
  await noteWindow('restored', originalState);
  // Restoring a macOS window can leave it visible behind another application.
  // Request actual focus, retaining the trusted OS events and stream checks.
  if (process.platform === 'darwin') await page.call('Page.bringToFront');
  await waitForLiveNamedCamera();
  await page.evaluate(() => {
    window.ownedAttachmentVisibility.resumed = document.querySelector('#attachmentCaptureVideo').srcObject;
  });
  snapshots.resumed = await snapshot();
  assert.ok(snapshots.resumed.sameDocument && snapshots.resumed.distinctStream);
  assert.ok(snapshots.resumed.firstTrackStates.every(status => status === 'ended'));
  const hidden = snapshots.resumed.trustedEvents.find(event => event.trusted && event.hidden && event.state === 'hidden');
  assert.ok(hidden && snapshots.resumed.trustedEvents.some(event => event.trusted && !event.hidden &&
    event.state === 'visible' && event.at > hidden.at), 'A trusted restored event must follow the actual hide.');
  await page.screenshot(join(artifacts, 'restored-native-capture.png'));
  mark('real-restore-reacquires-a-new-camera-stream-in-same-document');

  const settings = '#attachmentCaptureCard button[aria-label="Einstellungen"]';
  if (await page.evaluate(selector => Boolean(document.querySelector(selector)), settings)) await page.click(settings);
  await page.click('#backToAttachmentManager');
  snapshots.afterExit = await waitForBrowserObservation(snapshot, state => state.path === route + '/attachment-overview' &&
    state.sameDocument && state.resumedTrackStates.length > 0 &&
    state.resumedTrackStates.every(status => status === 'ended') && state.stream === null,
    'retired resumed camera on native return to attachment overview');
  mark('native-route-exit-retires-resumed-camera');
}

try {
  const api = pathToFileURL(join(frontendRoot, 'apps/api/dist/apps/api/src/index.js')).href;
  const owner = new URL('./native-monitor-smoke-io.mjs', import.meta.url).href;
  server = spawn(process.execPath, ['--input-type=module', '-e', [
    'import {createProductionApiServer} from ' + JSON.stringify(api) + ';',
    'import {bindNativeSmokeServerOwner} from ' + JSON.stringify(owner) + ';',
    'const server=await createProductionApiServer();bindNativeSmokeServerOwner(server);',
    "server.listen(0,'127.0.0.1',()=>process.send({port:server.address().port}));"
  ].join('\n')], {cwd: frontendRoot, stdio: ['ignore', 'ignore', 'inherit', 'ipc'],
    env: {...process.env, FIRST_SLICE_STORE: 'sqlite', FIRST_SLICE_SQLITE_FILE: database,
      FIRST_SLICE_BOOTSTRAP_DEMO: 'true', FIRST_SLICE_OPERATOR_AUTH_REQUIRED: 'true', FIRST_SLICE_PROOF_OF_WORK_SCOPES: '',
      FIRST_SLICE_XML_SCHEMA_PROFILE: 'original-19', FIRST_SLICE_XML_SCHEMA_CACHE: schemaCache,
      FIRST_SLICE_XML_SCHEMA_DOWNLOAD: 'false', REQUIRE_LOGIN_PASSWORD: 'false'}});
  const port = await raceWithSmokeDeadline(new Promise((done, reject) => {
    server.once('message', message => done(message.port));
    server.once('error', reject);
    server.once('exit', () => reject(Error('Owned API exited before readiness.')));
  }), 20000, () => { throw Error('Owned attachment API startup timed out.'); });
  base = 'http://127.0.0.1:' + port;
  rootToken = (await json('/api/v1/admin/auth/sign-in', {token: null, method: 'POST',
    body: {username: 'demo-admin', password: 'demo-admin-password'}})).sessionToken;
  await seedAttachmentWorkspace([manager], {request, json, native, rows, password, canManage: () => true});
  await native(listPath(manager), null, {status: 401});
  const seededRows = await rows(manager);
  // Keep the scanner active across both window events with a real frame containing no QR.
  const pixels = 1280 * 720;
  await writeFile(film, Buffer.concat([
    Buffer.from('YUV4MPEG2 W1280 H720 F5:1 Ip A1:1 C420jpeg\nFRAME\n', 'ascii'),
    Buffer.alloc(pixels, 180), Buffer.alloc(pixels / 2, 128)
  ]), {flag: 'wx'});

  page = await launchAttachmentVisibilityBrowser({frontendRoot, profile: join(scratch, 'profile'), film});
  page.on('Runtime.exceptionThrown', ({exceptionDetails}) => errors.push(exceptionDetails.exception?.description ?? exceptionDetails.text));
  await page.call('Runtime.enable');
  await signInMonitor();
  await page.click('button.starter', 'Anhänge verwalten');
  await waitForPage(path => location.pathname === path && document.querySelectorAll('app-native-attachment-overview tr[mat-row]').length > 0,
    'the scoped native attachment overview', route + '/attachment-overview');
  const tools = 'app-native-attachment-overview .corner-menu button[aria-label="Anhang hinzufügen"]';
  if (await page.evaluate(selector => Boolean(document.querySelector(selector)), tools)) await page.click(tools);
  await page.click('app-native-attachment-overview a', '^\\s*Seite aufnehmen\\s*$');
  await waitForPage(path => location.pathname === path && Boolean(document.querySelector('#startAttachmentCameraButton')),
    'the scoped native capture route', route + '/capture-image');
  const before = await rows(manager);
  assert.deepEqual(before, seededRows);
  await proveRealWindowLifecycle();
  assert.deepEqual(await rows(manager), before);
  assert.deepEqual(errors, []);
  await page.screenshot(join(artifacts, 'restored-native-overview.png'));
  await writeFile(join(artifacts, 'results.json'), JSON.stringify({verified: true, browser: page.version, headed: true,
    driver: 'direct loopback CDP', cameraFixture: basename(film), loginProof, anonymousAttachmentListStatus: 401,
    markers, windowStates, snapshots, unchangedOwnedAttachmentRows: before.length}, null, 2));
} catch (error) {
  if (page) {
    snapshots.failure = await snapshot().catch(() => null);
    await page.screenshot(join(failureArtifacts, 'failure.png')).catch(() => {});
  }
  await writeFile(join(failureArtifacts, 'failure.json'), JSON.stringify({error: String(error), markers, windowStates,
    snapshots, pageErrors: errors}, null, 2)).catch(() => {});
  throw error;
} finally {
  if (windowId !== undefined) await restore().catch(() => {});
  try {
    await page?.close();
  } finally {
    if (server) await stopNativeSmokeServer(server);
  }
}
