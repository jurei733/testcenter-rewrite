import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { request as proxyRequest } from 'node:http';
import { createServer as createHttpsServer, request as httpsRequest } from 'node:https';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { brotliDecompressSync } from 'node:zlib';
import { chromium } from 'playwright';
import { createSqliteFirstSliceStorage } from '@testcenter-rewrite-app/sqlite-store';
import { createFirstSliceServices } from '@testcenter-rewrite-app/application';
import { prepareOriginalXmlSchemaValidator } from '../packages/application/dist/packages/application/src/original-xml-schema.js';
import { createProductionApiServer } from '../apps/api/dist/apps/api/src/index.js';
import { createSystemCheckMediaServer } from '../apps/api/dist/apps/api/src/system-check-media-ingress.js';
import { parseSystemCheckMedia } from '../apps/api/dist/apps/api/src/system-check-media.js';
import { appHost, mediaHost, loopbackPort, prepareOwnedBrowserTls } from './system-check-media-https-fixture.mjs';
import { proveSystemCheckMediaRelease } from './system-check-media-release-smoke.mjs';
import { setupNativeSystemCheck, systemCheckRoster, systemCheckXml } from './native-system-check-fixture.mjs';

const digest = value => createHash('sha256').update(value).digest('hex');
const directory = await mkdtemp(join(tmpdir(), 'owned-system-check-media-'));
const servers = [];
let browser, storage, ownedTls;
const listen = async (server, port = 0) => {
  servers.push(server);
  await new Promise((done, reject) => server.listen(port, '127.0.0.1', done).once('error', reject));
  return server.address().port;
};

const readOwnedHttps = ({port, host, ca, path, method = 'GET', headers, body}) => new Promise((resolve, reject) => {
  const request = httpsRequest({
    hostname: '127.0.0.1', port, servername: host, path, method, ca, headers: {host: `${host}:${port}`, ...headers}
  }, response => {
    const chunks = [];
    response.on('data', chunk => chunks.push(chunk));
    response.once('end', () => resolve({
      status: response.statusCode, headers: response.headers, body: Buffer.concat(chunks).toString('utf8')
    }));
    response.once('error', reject);
  });
  request.once('error', reject).end(body);
});

const observeMediaHandoff = (context, origin) => context.addInitScript(mediaOrigin => {
  if (self !== top) {
    if (location.origin !== mediaOrigin) return;
    window.ownedStateRequests = [];
    addEventListener('message', event => {
      if (event.data?.type === 'tcSystemCheckGetState' && window.ownedHoldState) {
        window.ownedStateRequests.push(event);
        event.stopImmediatePropagation();
        document.documentElement.dataset.ownedStateRequests = String(window.ownedStateRequests.length);
      }
    });
    return;
  }
  window.ownedMediaHandoff = { acknowledgements: [], nativeMedia: null, nextClick: null };
  addEventListener('click', event => {
    if (event.target.closest?.('#syscheck-next-step')) {
      window.ownedMediaHandoff.nextClick = { at: Date.now(), trusted: event.isTrusted };
    }
  }, true);
  addEventListener('message', event => {
    const frame = document.querySelector('#originalSystemCheckUnit iframe');
    if (event.origin !== mediaOrigin || event.source !== frame?.contentWindow) return;
    if (event.data?.ownedProtocolChecksComplete === true) window.ownedProtocolChecksComplete = true;
    if (event.data?.type === 'tcSystemCheckState') {
      const acknowledgement = {at: Date.now(), id: event.data.requestId};
      window.ownedMediaHandoff.acknowledgements.push(acknowledgement);
      void window.captureOwnedMediaAcknowledgement?.(acknowledgement);
    }
    const media = event.data?.unitState?.dataParts?.v06Media;
    if (event.data?.type === 'vopStateChangedNotification' && typeof media === 'string') {
      window.ownedMediaHandoff.nativeMedia = JSON.parse(media);
    }
  });
}, origin);

const gateSnapshot = frame => frame.locator('body').evaluate(() => {
  window.ownedStateRequests = [];
  delete document.documentElement.dataset.ownedStateRequests;
  window.ownedHoldState = true;
});

const heldRequest = (frame, index) => frame.locator(`html[data-owned-state-requests="${index + 1}"]`)
  .evaluate((_, index) => window.ownedStateRequests[index].data, index);

const releaseSnapshot = (frame, index) => frame.locator('body').evaluate((_, index) => {
  const { data, origin, source } = window.ownedStateRequests[index];
  window.ownedHoldState = false;
  dispatchEvent(new MessageEvent('message', { data, origin, source }));
  window.ownedHoldState = true;
}, index);

try {
  const augmentationFile = new URL('../test-fixtures/system-check-media/augmentation.htm', import.meta.url);
  const fixture = new URL('../test-fixtures/original-testcenter/', import.meta.url);
  const player = brotliDecompressSync(Buffer.from(await readFile(new URL('players/verona-player-simple-6.0.5.html.br.base64', fixture), 'utf8'), 'base64'));
  const definition = Buffer.concat([
    await readFile(new URL('definitions/SAMPLE_UNITCONTENTS.HTM', fixture)), Buffer.from('\n'), await readFile(augmentationFile)
  ]);

  ownedTls = await prepareOwnedBrowserTls(directory);
  const tls = ownedTls.appTls;
  const mediaRequests = [];
  const mediaPort = await loopbackPort();
  let backendPort;
  const appPort = await listen(createHttpsServer(tls, (incoming, outgoing) => {
    const forwarded = proxyRequest({
      hostname: '127.0.0.1', port: backendPort, method: incoming.method, path: incoming.url, headers: incoming.headers
    }, response => {
      outgoing.writeHead(response.statusCode, response.headers);
      response.pipe(outgoing);
    });
    forwarded.on('error', () => outgoing.destroy());
    incoming.pipe(forwarded);
  }));
  const appOrigin = 'https://' + appHost + ':' + appPort;
  const mediaOrigin = 'https://' + mediaHost + ':' + mediaPort;

  const db = join(directory, 'system-check.sqlite');
  const schemaCache = resolve(process.env.FIRST_SLICE_XML_SCHEMA_CACHE ?? '.data/original-xml-schemas');
  storage = createSqliteFirstSliceStorage(db);
  const validator = await prepareOriginalXmlSchemaValidator(schemaCache, false);
  const services = createFirstSliceServices({
    repository: storage.repository, originalXmlSchemaValidator: validator, xmlSchemaProfile: 'original-19'
  });
  const setup = await setupNativeSystemCheck(services, storage.repository);
  await setup.upload('people.xml', systemCheckRoster());
  assert.equal(await services.originalSystemCheck.mode(), true);
  const checkId = 'V06.MEDIA';
  const controlId = 'V06.OPAQUE';
  const unitId = 'V06.MEDIA.UNIT';
  await setup.upload('verona-player-simple-6.0.html', player.toString('utf8'), 'text/html');
  await setup.upload('v06-media.htm', definition.toString('utf8'), 'text/html');
  await setup.upload('v06-unit.xml', systemCheckXml('Unit', '<Metadata><Id>' + unitId
    + '</Id><Label>V06 Media</Label></Metadata><DefinitionRef player="verona-player-simple-6.0">v06-media.htm</DefinitionRef>'));
  for (const id of [checkId, controlId]) {
    await setup.upload(id.toLowerCase() + '.xml', systemCheckXml('SysCheck', '<Metadata><Id>' + id + '</Id><Label>'
      + id + '</Label></Metadata><Config unit="' + unitId + '" skipnetwork="true" savekey="owned-key">'
      + '<Q id="feedback" type="string" prompt="Synthetic feedback"/></Config>'));
  }

  const settings = {
    appOrigin, mediaOrigin, workspaceNumber: setup.workspaceNumber, checkId,
    playerSha256: digest(player), definitionSha256: digest(definition), mediaTlsSpkiSha256: ownedTls.mediaTls.pin
  };
  Object.assign(process.env, {
    FIRST_SLICE_SYSTEM_CHECK_MEDIA: JSON.stringify(settings),
    FIRST_SLICE_PUBLIC_NATIVE_API_BASE_URL: appOrigin,
    FIRST_SLICE_STORE: 'sqlite', FIRST_SLICE_SQLITE_FILE: db, FIRST_SLICE_XML_SCHEMA_CACHE: schemaCache,
    FIRST_SLICE_XML_SCHEMA_PROFILE: 'original-19', FIRST_SLICE_XML_SCHEMA_DOWNLOAD: 'false',
    FIRST_SLICE_BOOTSTRAP_DEMO: 'false', FIRST_SLICE_OPERATOR_AUTH_REQUIRED: 'true',
    FIRST_SLICE_PROOF_OF_WORK_SCOPES: '', REQUIRE_LOGIN_PASSWORD: 'false'
  });
  const mediaServer = createSystemCheckMediaServer(parseSystemCheckMedia(process.env.FIRST_SLICE_SYSTEM_CHECK_MEDIA), player, ownedTls.mediaTls);
  mediaServer.prependListener('request', request => {
    if (!request.headers['sec-ch-ua']) return;
    mediaRequests.push({
      path: request.url, site: request.headers['sec-fetch-site'], destination: request.headers['sec-fetch-dest'],
      cookiePresent: 'cookie' in request.headers,
      tokenPresent: 'authtoken' in request.headers || 'authorization' in request.headers,
      referrerPresent: 'referer' in request.headers
    });
  });
  await listen(mediaServer, mediaPort);
  let backend = await createProductionApiServer();
  backendPort = await listen(backend);
  const disableMedia = async () => {
    await new Promise((done, reject) => backend.close(error => error ? reject(error) : done()));
    servers.splice(servers.indexOf(backend), 1);
    delete process.env.FIRST_SLICE_SYSTEM_CHECK_MEDIA;
    backend = await createProductionApiServer();
    backendPort = await listen(backend);
  };

  browser = await chromium.launch({
    channel: process.env.UI_SMOKE_BROWSER_CHANNEL ?? 'chrome',
    args: [...ownedTls.chromeArgs, '--use-fake-device-for-media-stream']
  });
  const defaultPolicy = 'camera=(self), geolocation=(), microphone=()';
  const mediaPolicy = 'camera=(self "' + mediaOrigin + '"), geolocation=(), microphone=(self "' + mediaOrigin + '")';
  const checkPath = '/app/check/' + settings.workspaceNumber + '/' + checkId;
  const documents = {};
  for (const [method, path] of [
    ['GET', '/app/'], ['GET', '/app/native-start'], ['GET', '/app/operator-start'],
    ...['w', 'n', 'q', 'r', 'u', 'u/'].map(step => ['GET', checkPath + '/' + step]),
    ['HEAD', checkPath + '/u'], ['GET', checkPath.replace(checkId, controlId) + '/u']
  ]) {
    const {status, headers, body} = await readOwnedHttps({port: appPort, host: appHost, ca: tls.cert, method, path});
    assert.equal(status, 200, path);
    const extended = path === checkPath + '/u';
    assert.equal(headers['permissions-policy'], extended ? mediaPolicy : defaultPolicy, path);
    assert.equal(headers['cache-control'], extended ? 'private, no-store' : 'no-cache', path);
    assert.equal(headers.vary, extended ? '*' : undefined, path);
    if (method === 'GET') assert.equal(body.includes('name="testcenter-system-check-media"'), extended, path);
    else assert.equal(body, '', path);
    documents[method + ' ' + path] = {policy: extended ? 'media' : 'default', cache: headers['cache-control']};
  }
  const cases = {};
  const runCase = async (name, options) => {
    const context = await browser.newContext({viewport: {width: 1280, height: 850}});
    try {
      if (options.permission !== 'prompt') {
        await context.grantPermissions(options.permission === 'granted' ? ['camera', 'microphone'] : [], {origin: appOrigin});
      }
      await context.addCookies([
        {name: 'owned_v06_cookie', value: 'present', url: appOrigin, secure: true, sameSite: 'Strict'},
        {name: 'owned_v06_http_only', value: 'present', url: appOrigin, secure: true, httpOnly: true, sameSite: 'None'}
      ]);
      if (options.report || options.handoffControl) {
        await observeMediaHandoff(context, mediaOrigin);
      }
      if (options.report || options.roundTrip) {
        await context.addInitScript(expectedParent => {
          if (self === top) return;
          addEventListener('message', event => {
            if (event.source === parent && event.origin === expectedParent && event.data?.type === 'vopStartCommand') {
              window.ownedStartSession = event.data.sessionId;
            }
          });
        }, appOrigin);
      }
      if (options.allowOverride !== undefined) {
        await context.addInitScript(allowOverride => {
          const setAttribute = Element.prototype.setAttribute;
          Element.prototype.setAttribute = function(name, value) {
            if (this.id === 'participantVeronaPlayerFrame' && name === 'allow') return setAttribute.call(this, name, allowOverride);
            return setAttribute.call(this, name, value);
          };
        }, options.allowOverride);
      }
      const page = await context.newPage();
      page.setDefaultTimeout(12000);
      const reportRequests = [];
      const observedReportAcknowledgements = [];
      if (options.report) {
        await page.exposeFunction('captureOwnedMediaAcknowledgement', acknowledgement => {
          observedReportAcknowledgements.push(acknowledgement);
        });
      }
      page.on('request', request => {
        if (request.method() === 'PUT' && request.url().endsWith('/' + checkId + '/report')) {
          reportRequests.push(request);
        }
      });
      const landing = await page.goto(appOrigin + '/app/native-start');
      assert.equal(landing.headers()['permissions-policy'], defaultPolicy);
      const landingDocument = await page.evaluate(() => performance.timeOrigin);
      if (options.roundTrip) await page.waitForFunction(() => !!navigator.serviceWorker.controller);
      await page.locator('[name="name"]').fill('r98-syscheck');
      await page.locator('[data-cy="login-user"]').click();
      await page.locator('[name="password"]').fill('owned-r98-theme-password');
      await page.locator('[data-cy="login-user"]').click();
      const id = options.opaque ? controlId : checkId;
      const unitResponse = page.waitForResponse(response => new URL(response.url()).pathname.endsWith('/' + id + '/unit-and-player'));
      await page.locator('[data-cy="syscheck-' + id + '"]').click();
      const unit = await (await unitResponse).json();
      assert.equal(digest(unit.player), settings.playerSha256);
      assert.equal(digest(unit.def), settings.definitionSha256);
      const mediaUrl = mediaOrigin + '/' + settings.playerSha256 + '.html';
      if (options.opaque) {
        assert.equal(unit.mediaPlayer, undefined);
      } else {
        const {identity, ...playerLocation} = unit.mediaPlayer;
        assert.match(identity, /^[a-f0-9]{64}$/u);
        assert.deepEqual(playerLocation, {appOrigin, url: mediaUrl});
      }
      await page.locator('#syscheck-next-step:not([disabled])').waitFor();
      assert.equal(await page.evaluate(() => performance.timeOrigin), landingDocument);
      const networkDocument = options.opaque ? null : page.waitForResponse(response =>
        new URL(response.url()).pathname === checkPath + '/u' && response.request().isNavigationRequest());
      await page.locator('#syscheck-next-step').click();
      await page.waitForURL(/\/u$/);
      if (networkDocument) {
        const response = await networkDocument;
        assert.equal(response.fromServiceWorker(), false);
        assert.equal(response.headers()['permissions-policy'], mediaPolicy);
        assert.equal(response.headers()['cache-control'], 'private, no-store');
      }
      const iframe = page.locator('#originalSystemCheckUnit iframe');
      const frame = iframe.contentFrame();
      await frame.locator('#player-info').waitFor();
      assert.equal(await page.evaluate(start => performance.timeOrigin === start, landingDocument), !!options.opaque);
      const sandbox = await iframe.getAttribute('sandbox');
      const allow = await iframe.getAttribute('allow');
      if (options.opaque) {
        assert.ok(await iframe.getAttribute('srcdoc'));
        assert.ok(!sandbox.includes('allow-same-origin') && !allow.includes('camera'));
      } else {
        assert.equal(await iframe.getAttribute('srcdoc'), null);
        assert.equal(await iframe.getAttribute('src'), mediaUrl);
        assert.equal(sandbox, 'allow-scripts allow-same-origin');
        assert.equal(allow, options.allowOverride ?? ('camera ' + mediaOrigin + '; microphone ' + mediaOrigin));
      }
      const switchPage = async (index, ready) => {
        await page.locator('[data-cy="page-navigation-' + index + '"] button:enabled').press('Space');
        await ready.waitFor();
      };
      if (options.roundTrip) {
        const isMediaDocument = page => page.evaluate(() => ({
          marker: !!document.querySelector('meta[name="testcenter-system-check-media"]'),
          microphone: document.featurePolicy.allowsFeature('microphone')
        }));
        const sessionToken = () => page.evaluate(() => localStorage.getItem('testcenter-native-monitor-session'));
        const startedSession = async () => {
          await frame.locator('body').evaluate(() => new Promise(resolve => {
            if (window.ownedStartSession) resolve();
            else addEventListener('message', event => {
              if (event.data?.type === 'vopStartCommand') resolve();
            });
          }));
          return frame.locator('body').evaluate(() => window.ownedStartSession);
        };
        const token = await sessionToken();
        const firstSession = await startedSession();
        assert.match(firstSession, /^[0-9a-f-]{36}$/);
        assert.deepEqual(await isMediaDocument(page), {marker: true, microphone: true});
        await page.locator('#syscheck-next-step').click();
        const feedback = page.locator('#feedback');
        await feedback.fill('Synthetic answer across both documents');
        assert.deepEqual(await isMediaDocument(page), {marker: false, microphone: false});
        assert.ok(token);
        assert.equal(await sessionToken(), token);

        await page.locator('#syscheck-previous-step').click();
        await frame.locator('#player-info').waitFor();
        const secondSession = await startedSession();
        assert.match(secondSession, /^[0-9a-f-]{36}$/);
        assert.notEqual(secondSession, firstSession);
        await page.locator('#syscheck-next-step').click();
        await feedback.waitFor();
        assert.equal(await feedback.inputValue(), 'Synthetic answer across both documents');
        assert.equal(await sessionToken(), token);

        await page.locator('#syscheck-previous-step').click();
        await frame.locator('#player-info').waitFor();
        await page.getByRole('link', {name: 'Gehe zur Startseite'}).click();
        await page.waitForURL(/native-start/);
        assert.deepEqual(await isMediaDocument(page), {marker: false, microphone: false});
        assert.equal(await sessionToken(), token);

        const cache = await page.evaluate(async path => {
          const response = await fetch(path);
          const shell = await caches.open('testcenter-rewrite-app-shell-v3');
          let protectedPutRejected = false;
          try { await shell.put(path, response); } catch (error) { protectedPutRejected = error instanceof TypeError; }
          const items = await shell.keys();
          return {
            protectedPutRejected,
            unitIsCached: items.some(item => new URL(item.url).pathname === path),
            shellPolicy: (await shell.match('/app/')).headers.get('permissions-policy')
          };
        }, checkPath + '/u');
        assert.deepEqual(cache, {protectedPutRejected: true, unitIsCached: false, shellPolicy: defaultPolicy});
        await page.evaluate(async policy => {
          const legacyCache = await caches.open('testcenter-rewrite-app-shell-v2');
          await legacyCache.put('/app/', new Response('<!doctype html><title>Synthetic legacy shell</title>', {
            headers: {'content-type': 'text/html', 'permissions-policy': policy}
          }));
        }, mediaPolicy);
        await context.setOffline(true);
        const offlinePage = await context.newPage();
        const fallback = await offlinePage.goto(appOrigin + '/app/operator-start');
        assert.equal(fallback.fromServiceWorker(), true);
        assert.equal(fallback.headers()['permissions-policy'], defaultPolicy);
        assert.deepEqual(await isMediaDocument(offlinePage), {marker: false, microphone: false});
        await assert.rejects(offlinePage.goto(appOrigin + checkPath + '/u'), /net::ERR_/);
        cases[name] = {
          sameNativeSession: true, distinctNonemptyFrameSessions: true, questionnaireRestored: true,
          restrictedAfterLogo: true, offlineFallbackRestrictedWithLegacyCache: true, offlineUnitUnavailable: true, cache
        };
        return;
      }
      if (options.report) {
        const input = frame.locator('input[name="required-text-field"]');
        await switchPage(1, input);
        await input.fill('Owned V06 media answer');
        await input.press('Tab');
        const melody = frame.locator('#melody-state');
        await switchPage(2, frame.locator('#melody-play'));
        await frame.locator('#melody-play').click();
        await melody.filter({hasText: 'playing'}).waitFor();
        await melody.filter({hasText: 'stop (20/20)'}).waitFor({timeout: 25000});
      }
      await switchPage(6, frame.locator('#v06-camera'));
      const parentSession = await page.evaluate(() => ({
        cookie: document.cookie.includes('owned_v06_cookie='),
        nativeToken: Boolean(localStorage.getItem('testcenter-native-monitor-session'))
      }));
      assert.deepEqual(parentSession, {cookie: true, nativeToken: true});
      const isolation = await frame.locator('body').evaluate(async () => {
        const allowed = operation => {try { return Boolean(operation()); } catch { return false; }};
        const sessionKey = 'testcenter-native-monitor-session';
        return {
          origin: self.origin,
          secure: isSecureContext,
          parentDomReadable: allowed(() => parent.document.body),
          parentStorageReadable: allowed(() => parent.localStorage.getItem(sessionKey)),
          cookieReadable: allowed(() => document.cookie.includes('owned_v06_')),
          tokenInFrameStorage: allowed(() => localStorage.getItem(sessionKey)),
          cameraPolicy: document.featurePolicy.allowsFeature('camera'),
          microphonePolicy: document.featurePolicy.allowsFeature('microphone'),
          cameraPermission: (await navigator.permissions.query({name: 'camera'})).state,
          microphonePermission: (await navigator.permissions.query({name: 'microphone'})).state
        };
      });
      assert.equal(isolation.origin, options.opaque ? 'null' : mediaOrigin);
      assert.equal(isolation.secure, true);
      for (const field of ['parentDomReadable', 'parentStorageReadable', 'cookieReadable', 'tokenInFrameStorage']) {
        assert.equal(isolation[field], false, field);
      }
      const delegated = !options.opaque && options.allowOverride === undefined;
      assert.equal(isolation.cameraPolicy, delegated);
      assert.equal(isolation.microphonePolicy, delegated);
      const result = cases[name] = {sandbox, allow, isolation};
      if (options.permission === 'denied') {
        assert.equal(isolation.cameraPermission, 'denied');
        assert.equal(isolation.microphonePermission, 'denied');
      }
      if (options.permission === 'prompt') {
        assert.equal(isolation.cameraPermission, 'prompt');
        assert.equal(isolation.microphonePermission, 'prompt');
        return;
      }
      const next = page.locator('#syscheck-next-step');
      const pending = page.locator('#originalSystemCheckUnitTitle [role="status"]');
      const reportButton = page.locator('#saveSystemCheckReportButton');
      if (options.handoffControl) {
        await gateSnapshot(frame);
        await next.click();
        const first = await heldRequest(frame, 0);
        await pending.waitFor();
        await frame.locator('body').evaluate(() => {
          const {data, origin, source} = window.ownedStateRequests[0];
          const response = {
            type: 'tcSystemCheckState', sessionId: data.sessionId, requestId: data.requestId,
            dataParts: {v06Media: '{"bogus":true}'}, unitStateDataType: 'iqb-standard@1.3'
          };
          for (const invalid of [
            {...response, sessionId: 'another-unit'},
            {...response, requestId: 'another-request'},
            {...response, dataParts: ['not-a-record']},
            {...response, dataParts: {v06Media: {bogus: true}}}
          ]) source.postMessage(invalid, origin);
        });
        await page.evaluate(({requestId, sessionId, origin}) => {
          const frame = document.querySelector('#originalSystemCheckUnit iframe');
          const data = {
            type: 'tcSystemCheckState', sessionId, requestId,
            dataParts: { v06Media: '{"bogus":true}' }, unitStateDataType: 'iqb-standard@1.3'
          };
          dispatchEvent(new MessageEvent('message', {data, origin, source: window}));
          dispatchEvent(new MessageEvent('message', {data, origin: location.origin, source: frame.contentWindow}));
        }, {...first, origin: mediaOrigin});
        await page.waitForFunction(() => window.ownedMediaHandoff.acknowledgements.length === 4);
        assert.equal(await next.isDisabled(), true);
        const timeout = page.locator('#originalSystemCheckUnitTitle [role="alert"]');
        await timeout.filter({hasText: 'nicht bestätigt'}).waitFor();
        assert.match(page.url(), /\/u$/);
        assert.equal(await iframe.count(), 1);
        assert.equal(await reportButton.count(), 0);
        assert.equal(await next.isEnabled(), true);

        await next.click();
        const retry = await heldRequest(frame, 1);
        assert.notEqual(retry.requestId, first.requestId);
        await pending.waitFor();
        await releaseSnapshot(frame, 0);
        await page.waitForFunction(id =>
          window.ownedMediaHandoff.acknowledgements.filter(ack => ack.id === id).length === 4, first.requestId);
        assert.equal(await next.isDisabled(), true);
        await page.locator('#syscheck-previous-step').click();
        await page.waitForURL(/\/w$/);
        await iframe.waitFor({state: 'detached'});
        assert.equal(await pending.count(), 0);
        assert.equal(await reportButton.count(), 0);
        assert.equal(reportRequests.length, 0);

        // A direct same-document URL change cannot skip the confirmed snapshot.
        await page.evaluate(() => {
          history.pushState(null, '', location.pathname.replace(/\/w$/, '/r'));
          dispatchEvent(new PopStateEvent('popstate', {state: history.state}));
        });
        await page.waitForURL(/\/u$/);
        await frame.locator('#v06-camera').waitFor({state: 'attached'});
        assert.equal(await reportButton.count(), 0);
        await gateSnapshot(frame);
        await next.click();
        await heldRequest(frame, 0);
        await pending.waitFor();
        await page.getByRole('link', {name: 'Gehe zur Startseite'}).click();
        await page.waitForURL(/\/native-start$/);
        await iframe.waitFor({state: 'detached'});
        assert.equal(reportRequests.length, 0);
        const events = await storage.repository.listWorkspaceActivityEventsByWorkspace(setup.ids.tenantId, setup.ids.workspaceId);
        assert.equal(events.filter(event => event.eventType === 'system_check_report_saved').length, 1);
        result.handoff = {
          invalidAcknowledgementsIgnored: ['wrong source', 'wrong origin', 'wrong session', 'wrong request', 'array dataParts', 'non-string data part'],
          timeoutStayedOnUnit: true, retryAvailable: true, freshRequestId: true, timedOutAcknowledgementIgnoredOnRetry: true,
          backAbortedPendingHandoff: true, directReportRouteReturnedToUnit: true, exitAbortedPendingHandoff: true, reportRequests: 0
        };
        return;
      }
      const output = frame.locator('#v06-results');
      for (const kind of options.report ? ['video', 'camera'] : ['camera', 'microphone']) {
        await frame.locator('#v06-' + kind).click();
        await output.filter({hasText: '"' + kind + '"'}).waitFor();
      }
      if (options.report) {
        await page.waitForFunction(() => window.ownedMediaHandoff.nativeMedia?.camera);
        await gateSnapshot(frame);
        await frame.locator('body').evaluate(() => {
          const send = Message.send._send;
          Message.send._send = message => {
            const media = message.unitState?.dataParts?.v06Media;
            if (typeof media === 'string' && JSON.parse(media).microphone) {
              window.ownedWithheldNativeMedia = Date.now();
              document.dispatchEvent(new Event('ownedNativeMediaWithheld'));
              return;
            }
            send(message);
          };
        });
        const bounds = await next.boundingBox();
        assert.ok(bounds);
        await frame.locator('#v06-microphone').click();
        const { media: capture, at: visibleAt } = await output.evaluate(node => {
          const read = () => {
            const media = JSON.parse(node.textContent || '{}');
            return media.microphone ? { media, at: Date.now() } : null;
          };
          return read() ?? new Promise(resolve => {
            const observer = new MutationObserver(() => {
              const visible = read();
              if (visible) { observer.disconnect(); resolve(visible); }
            });
            observer.observe(node, {childList: true});
          });
        });
        await page.mouse.click(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
        result.capture = capture;
        const { requestId } = await heldRequest(frame, 0);
        await pending.waitFor();
        const withheldAt = await frame.locator('body').evaluate(() => {
          if (window.ownedWithheldNativeMedia) return window.ownedWithheldNativeMedia;
          return new Promise(resolve => document.addEventListener('ownedNativeMediaWithheld', () =>
            resolve(window.ownedWithheldNativeMedia), {once: true}));
        });
        assert.ok(withheldAt);
        assert.equal(await next.isDisabled(), true);
        assert.equal(await reportButton.count(), 0);
        assert.equal(reportRequests.length, 0);
        const before = await page.evaluate(() => window.ownedMediaHandoff);
        assert.deepEqual(Object.keys(before.nativeMedia).sort(), ['camera', 'video']);
        assert.equal(before.nextClick.trusted, true);
        assert.ok(visibleAt <= before.nextClick.at);
        assert.equal(before.acknowledgements.length, 0);
        assert.equal(capture.camera.status, 'sampled');
        assert.equal(capture.camera.frames, 5);
        assert.ok(capture.camera.distinctFrames >= 2);
        assert.equal(capture.microphone.status, 'sampled');
        assert.ok(capture.microphone.peak > 0.001);
        assert.equal(capture.video.status, 'sampled');
        assert.equal(capture.video.ended, true);
        // Malformed Verona messages must neither change page controls nor advance the pending handoff.
        const pageButtons = page.locator('[data-cy^="page-navigation-"] button');
        const pageLabels = await pageButtons.allTextContents();
        assert.ok(pageLabels.length > 0);
        await frame.locator('body').evaluate((_body, parentOrigin) => {
          const send = payload => parent.postMessage({
            type: 'vopStateChangedNotification', sessionId: window.ownedStartSession,
            unitState: {dataParts: {unexpected: 'synthetic negative test'}},
            playerState: {currentPage: 'owned-invalid', validPages: {'owned-invalid': 'Unexpected synthetic page'}},
            ...payload
          }, parentOrigin);
          send({sessionId: ''});
          send({sessionId: 'unrelated-synthetic-session'});
          send({unitState: {dataParts: {unexpected: 1n}}});
          send({playerState: {currentPage: []}});
          send({log: [null]});
          parent.postMessage({ownedProtocolChecksComplete: true}, parentOrigin);
        }, appOrigin);
        await page.waitForFunction(() => window.ownedProtocolChecksComplete);
        assert.deepEqual(await pageButtons.allTextContents(), pageLabels);
        assert.equal(await next.isDisabled(), true);
        assert.equal(reportRequests.length, 0);
        await releaseSnapshot(frame, 0);
        await page.waitForURL(/\/q$/);
        await page.locator('#feedback').fill('Synthetic feedback for the report');
        await page.locator('#syscheck-next-step').click();
        await page.waitForURL(/\/r$/);
        const sent = page.waitForResponse(response => response.request().method() === 'PUT' && response.url().endsWith('/' + checkId + '/report'));
        await reportButton.click();
        assert.equal((await sent).status(), 201);
        assert.equal(reportRequests.length, 1);
        const ack = observedReportAcknowledgements.find(item => item.id === requestId);
        assert.ok(ack);
        assert.ok(before.nextClick.at <= ack.at);
        await page.locator('#globalConfirmationTitle').waitFor();
        const events = await storage.repository.listWorkspaceActivityEventsByWorkspace(setup.ids.tenantId, setup.ids.workspaceId);
        const reports = events.filter(event => event.eventType === 'system_check_report_saved');
        assert.equal(reports.length, 1);
        const report = reports[0].details.report;
        assert.ok(report.environment.some(entry => entry.id === 'screen-size'));
        assert.ok(report.questionnaire.some(entry => entry.id === 'feedback' && entry.value === 'Synthetic feedback for the report'));
        const byId = Object.fromEntries(report.responses.map(part => [part.id, JSON.parse(part.content)]));
        assert.deepEqual(byId.v06Media, capture);
        assert.equal(byId.unexpected, undefined);
        result.invalidMediaStateIgnored = true;
        assert.deepEqual(byId.audio, {soundOn: false, position: 19, length: 20});
        assert.ok(byId.answers.some(answer => answer.id === 'required-text-field' && answer.value === 'Owned V06 media answer'));
        result.report = {
          status: 201, confirmation: true, storedMatchingMedia: true, storedAnswer: true, dataParts: Object.keys(byId).sort(),
          storedEnvironment: true, storedQuestionnaire: true, reportedMedia: byId.v06Media,
          reportRequests: reportRequests.length
        };
        result.handoff = {
          trustedNextClick: true, userWaitInserted: false, nativeMicrophoneDelivered: false, matchingAcknowledgement: true,
          stayedOnUnitUntilAcknowledgement: true, nativePartsBeforeAcknowledgement: Object.keys(before.nativeMedia).sort(),
          visibleToClickMs: before.nextClick.at - visibleAt, visibleToWithheldNativeEventMs: withheldAt - visibleAt,
          clickToAcknowledgementMs: ack.at - before.nextClick.at
        };
        // The server accepted the report while the success dialog is still open.
        // A reload must not offer the same confirmed draft as a fresh save.
        await page.reload();
        await page.waitForURL(/\/native-start(?:[/?#]|$)/);
        assert.equal(reportRequests.length, 1);
        const afterReload = await storage.repository.listWorkspaceActivityEventsByWorkspace(setup.ids.tenantId, setup.ids.workspaceId);
        assert.equal(afterReload.filter(event => event.eventType === 'system_check_report_saved').length, 1);
        result.report.reloadRetiredDraft = true;
      } else {
        const capture = result.capture = JSON.parse(await output.innerText());
        assert.equal(capture.camera.name, options.opaque ? 'SecurityError' : 'NotAllowedError');
        assert.equal(capture.microphone.name, options.opaque ? 'SecurityError' : 'NotAllowedError');
      }
    } finally {
      await context.close();
    }
  };

  await runCase('document-and-session-round-trip', {permission: 'prompt', roundTrip: true});
  await runCase('fresh-browser-permission', {permission: 'prompt'});
  await runCase('configured-origin-granted', {permission: 'granted', report: true});
  await runCase('handoff-failure-retry-abort', {permission: 'granted', handoffControl: true});
  await runCase('browser-consent-denied', {permission: 'denied'});
  await runCase('missing-frame-delegation', {permission: 'granted', allowOverride: ''});
  await runCase('wrong-frame-delegation-origin', {
    permission: 'granted', allowOverride: 'camera ' + appOrigin + '; microphone ' + appOrigin
  });
  await runCase('unconfigured-opaque-check', {permission: 'granted', opaque: true});

  const page = await browser.newPage();
  const mediaPath = '/' + settings.playerSha256 + '.html';
  const alternateAppPort = await listen(createHttpsServer(tls, (request, response) => {
    response.setHeader('content-type', 'text/html; charset=utf-8');
    response.end('<!doctype html><iframe referrerpolicy="no-referrer" src="' + mediaOrigin + mediaPath + '"></iframe>');
  }));
  const cspError = page.waitForEvent('console', {
    predicate: message => message.type() === 'error' && message.text().includes('frame-ancestors'),
    timeout: 12000
  });
  await page.goto('https://' + appHost + ':' + alternateAppPort);
  await cspError;
  assert.equal(await page.frameLocator('iframe').locator('#player-info').count(), 0);

  await page.close();
  // An empty 404 is a navigation error in Chrome. Inspect the actual HTTPS
  // response separately, including the header that would set a cookie.
  const api = await readOwnedHttps({
    port: mediaPort, host: mediaHost, ca: ownedTls.mediaTls.cert, path: '/session',
    headers: {'sec-fetch-site': 'cross-site', 'sec-fetch-dest': 'iframe', 'sec-fetch-mode': 'navigate'}
  });
  assert.equal(api.status, 404);
  assert.equal(api.headers['set-cookie'], undefined);
  const artifactRequests = mediaRequests.filter(row => row.path.endsWith('.html'));
  // The document round trip enters the Unit three times. The handoff
  // retry/abort fixture enters twice. Five other cases and the foreign
  // parent each try one frame, while the opaque control makes no request.
  assert.equal(artifactRequests.length, 11);
  for (const row of artifactRequests) {
    assert.deepEqual(row, {
      path: '/' + settings.playerSha256 + '.html', site: 'cross-site', destination: 'iframe',
      cookiePresent: false, tokenPresent: false, referrerPresent: false
    });
  }
  const request = async (path, {method = 'GET', body, token} = {}) => {
    const native = new Request(appOrigin + path, {
      method, headers: {...(token ? {AuthToken: token} : {}),
        ...(body && !(body instanceof FormData) ? {'content-type': 'application/json'} : {})},
      body: body instanceof FormData ? body : body && JSON.stringify(body)
    });
    const bytes = native.body ? Buffer.from(await native.arrayBuffer()) : undefined;
    const {status, body: responseBody} = await readOwnedHttps({
      port: appPort, host: appHost, ca: tls.cert, path, method, headers: Object.fromEntries(native.headers), body: bytes
    });
    return new Response(responseBody || null, {status});
  };
  const releaseBinding = await proveSystemCheckMediaRelease({
    browser, appOrigin, settings, services, repository: storage.repository, setup, controlId, unitId, definition, request, disableMedia
  });
  const results = JSON.stringify({
    chrome: browser.version(), browserTestDevices: true, appOrigin, mediaOrigin,
    workspaceNumber: settings.workspaceNumber, playerSha256: settings.playerSha256, definitionSha256: settings.definitionSha256,
    mediaSessionEndpointStatus: api.status, foreignParentFrameBlocked: true, artifactRequests, documents, cases, releaseBinding
  }, null, 2);
  if (process.env.SYSTEM_CHECK_MEDIA_SMOKE_RESULT) {
    await writeFile(process.env.SYSTEM_CHECK_MEDIA_SMOKE_RESULT, results + '\n');
  } else {
    console.log(results);
  }
} finally {
  await browser?.close();
  await Promise.all(servers.map(server => new Promise(done => server.close(done))));
  await storage?.shutdown();
  ownedTls?.restore();
  await rm(directory, {recursive: true, force: true});
}
