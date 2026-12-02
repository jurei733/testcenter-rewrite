import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { request as forward } from 'node:http';
import { createServer as createHttpsServer } from 'node:https';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { chromium } from 'playwright';
import { createSqliteFirstSliceStorage } from '@testcenter-rewrite-app/sqlite-store';
import { createFirstSliceServices } from '@testcenter-rewrite-app/application';
import { createProductionApiServer } from '../apps/api/dist/apps/api/src/index.js';
import { createSystemCheckMediaServer } from '../apps/api/dist/apps/api/src/system-check-media-ingress.js';
import { isPinnedSystemCheckMediaBody, parseSystemCheckMedia } from '../apps/api/dist/apps/api/src/system-check-media.js';
import { prepareOriginalXmlSchemaValidator } from '../packages/application/dist/packages/application/src/original-xml-schema.js';
import { appHost, digest, loopbackPort, mediaHost, prepareOwnedBrowserTls } from './system-check-media-https-fixture.mjs';

const directory = await mkdtemp(join(tmpdir(), 'owned-media-browser-'));
const servers = [];
const listen = async (server, port = 0) => {
  await new Promise((resolve, reject) => server.listen(port, '127.0.0.1', resolve).once('error', reject));
  servers.push(server);
  return server.address().port;
};
const schema = { Testtakers: 'testcenter-testtaker-xml/18.0', SysCheck: 'testcenter-syscheck-xml/18.0',
  Unit: 'unit-xml/17.6', Booklet: 'testcenter-booklet-xml/18.0' };
const xml = (type, body) => `<${type} xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:noNamespaceSchemaLocation="https://w3id.org/iqb/spec/${schema[type]}">${body}</${type}>`;
const password = 'owned-media-test-password';
const checkId = 'OWNED.MEDIA';
const opaqueId = 'OWNED.OPAQUE';
const appReceipts = [];
const mediaReceipts = [];
let browser, storage, tls;

try {
  tls = await prepareOwnedBrowserTls(directory);
  let backendPort;
  let blockWorkerUpgrade = false;
  const appPort = await listen(createHttpsServer(tls.appTls, (incoming, outgoing) => {
    if (blockWorkerUpgrade && incoming.url === '/app/service-worker.js?v=3') {
      outgoing.writeHead(503, {'cache-control': 'no-store'});
      outgoing.end();
      return;
    }
    if (incoming.url === '/app/owned-old-shell-setup') {
      outgoing.writeHead(200, {'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store'});
      outgoing.end('<!doctype html><title>Owned old worker setup</title>');
      return;
    }
    if (incoming.url === '/app/owned-old-shell-worker.js') {
      outgoing.writeHead(200, {'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'no-store'});
      outgoing.end("self.skipWaiting(); self.addEventListener('activate', event => event.waitUntil(clients.claim()));");
      return;
    }
    const proxy = forward({hostname: '127.0.0.1', port: backendPort, method: incoming.method,
      path: incoming.url, headers: incoming.headers}, response => {
      if (incoming.headers['sec-fetch-dest'] === 'iframe') {
        appReceipts.push({ route: incoming.url.startsWith('/file/') ? '/file/:capability' : incoming.url,
          site: incoming.headers['sec-fetch-site'], status: response.statusCode,
          csp: response.headers['content-security-policy'], location: response.headers.location ?? null });
      }
      outgoing.writeHead(response.statusCode, response.headers);
      response.pipe(outgoing);
    });
    proxy.on('error', () => outgoing.destroy());
    incoming.pipe(proxy);
  }));
  const mediaPort = await loopbackPort();
  const appOrigin = `https://${appHost}:${appPort}`;
  const mediaOrigin = `https://${mediaHost}:${mediaPort}`;
  const database = join(directory, 'owned.sqlite');
  const schemaCache = resolve(process.env.FIRST_SLICE_XML_SCHEMA_CACHE ?? '.data/original-xml-schemas');
  storage = createSqliteFirstSliceStorage(database);
  const services = createFirstSliceServices({repository: storage.repository,
    originalXmlSchemaValidator: await prepareOriginalXmlSchemaValidator(schemaCache, false), xmlSchemaProfile: 'original-19'});
  const tenant = await services.platform.createTenant({tenantKey: 'owned-media', displayName: 'Owned media'});
  const workspace = await services.platform.createWorkspace({tenantKey: tenant.tenantKey, workspaceKey: 'owned', displayName: 'Owned media'});
  const scope = {tenantKey: tenant.tenantKey, workspaceKey: workspace.workspaceKey};
  const workspaceNumber = await storage.repository.getOrCreateOriginalWorkspaceNumber({tenantId: tenant.tenantId, workspaceId: workspace.workspaceId});
  const upload = (fileName, sourceDocument, mediaType = 'application/xml') =>
    services.contentIntake.uploadWorkspaceFile({...scope, fileName, sourceDocument, mediaType});
  const metadata = {$schema: 'https://raw.githubusercontent.com/verona-interfaces/metadata/master/verona-module-metadata.json',
    id: 'owned-media-player', version: '1.0.0', specVersion: '6.0', metadataVersion: '2.0', type: 'player',
    name: [{lang: 'de', value: 'Owned media player'}]};
  const player = `<!doctype html><html><script type="application/ld+json">${JSON.stringify(metadata)}</script><body>
  <button id="capture">Capture</button><output id="capture-result"></output>
  <button id="app-page">App page</button><button id="app-entry">App entry</button>
  <button id="resource">Participant resource</button><div id="widget"></div><script>
    let config;
    addEventListener('message', event => {
      if (event.source !== parent || event.data?.type !== 'vopStartCommand') return;
      config = event.data.playerConfig;
      document.body.dataset.started = 'true';
      document.body.dataset.definition = event.data.unitDefinition;
    });
    document.querySelector('#capture').onclick = async () => {
      const output = document.querySelector('#capture-result');
      try {
        const stream = await navigator.mediaDevices.getUserMedia({video:true,audio:true});
        const tracks = stream.getTracks();
        output.textContent = tracks.map(track => track.kind + ':' + track.readyState).sort().join(',');
        tracks.forEach(track => track.stop());
      } catch (error) { output.textContent = error.name; }
    };
    document.querySelector('#app-page').onclick = () => location.assign(${JSON.stringify(appOrigin + '/app/native-start')});
    document.querySelector('#app-entry').onclick = () => location.assign(${JSON.stringify(appOrigin + '/system-check')});
    document.querySelector('#resource').onclick = () => {
      const frame = document.createElement('iframe');
      frame.src = config.directDownloadUrl + '/owned-widget.html';
      document.querySelector('#widget').append(frame);
    };
    parent.postMessage({type:'vopReadyNotification',metadata:{specVersion:'6.0'}}, '*');
  </script></body></html>`;
  const definition = '<p>Owned media definition</p>';
  await upload('owned-player.html', player, 'text/html');
  await upload('owned-definition.htm', definition, 'text/html');
  await upload('owned-widget.html', '<!doctype html><p>Owned nested resource</p>', 'text/html');
  await upload('owned-unit.xml', xml('Unit', '<Metadata><Id>OWNED.UNIT</Id><Label>Owned Unit</Label></Metadata><DefinitionRef player="owned-media-player@1.0.0">owned-definition.htm</DefinitionRef>'));
  await upload('owned-booklet.xml', xml('Booklet', '<Metadata><Id>OWNED.BOOK</Id><Label>Owned Booklet</Label></Metadata><Units><Unit id="OWNED.UNIT" label="Owned Unit"/></Units>'));
  for (const id of [checkId, opaqueId]) {
    await upload(`${id.toLowerCase()}.xml`, xml('SysCheck', `<Metadata><Id>${id}</Id><Label>${id}</Label></Metadata><Config unit="OWNED.UNIT" skipnetwork="true" savekey="owned-report"/>`));
  }
  const roster = xml('Testtakers', `<Metadata/><Group id="OWNED" label="Owned"><Login name="owned-check" pw="${password}" mode="sys-check-login"/><Login name="owned-run" pw="${password}" mode="run-hot-return"><Booklet>OWNED.BOOK</Booklet></Login></Group>`);
  await upload('owned-people.xml', roster);

  const settings = {appOrigin, mediaOrigin, workspaceNumber, checkId, playerSha256: digest(player),
    definitionSha256: digest(definition), mediaTlsSpkiSha256: tls.mediaTls.pin};
  Object.assign(process.env, {
    FIRST_SLICE_SYSTEM_CHECK_MEDIA: JSON.stringify(settings), FIRST_SLICE_PUBLIC_NATIVE_API_BASE_URL: appOrigin,
    FIRST_SLICE_STORE: 'sqlite', FIRST_SLICE_SQLITE_FILE: database, FIRST_SLICE_XML_SCHEMA_CACHE: schemaCache,
    FIRST_SLICE_XML_SCHEMA_PROFILE: 'original-19', FIRST_SLICE_XML_SCHEMA_DOWNLOAD: 'false',
    FIRST_SLICE_BOOTSTRAP_DEMO: 'false', FIRST_SLICE_OPERATOR_AUTH_REQUIRED: 'true', FIRST_SLICE_PROOF_OF_WORK_SCOPES: ''
  });
  const mediaPath = `/${settings.playerSha256}.html`;
  const mediaConfig = parseSystemCheckMedia(JSON.stringify(settings));
  const mediaServer = createSystemCheckMediaServer(mediaConfig, Buffer.from(player), tls.mediaTls);
  mediaServer.prependListener('request', (request, response) => {
    if (!request.headers['sec-ch-ua']) return;
    response.on('finish', () => mediaReceipts.push({path: request.url, status: response.statusCode,
      fetchSite: request.headers['sec-fetch-site'], fetchDest: request.headers['sec-fetch-dest'],
      cookie: Boolean(request.headers.cookie), authorization: Boolean(request.headers.authorization || request.headers.authtoken),
      referer: Boolean(request.headers.referer), setCookie: response.hasHeader('set-cookie'), location: response.hasHeader('location')}));
  });
  await listen(mediaServer, mediaPort);
  process.env.FIRST_SLICE_SYSTEM_CHECK_MEDIA = JSON.stringify({...settings, mediaOrigin: `https://player.example.com:${mediaPort}`});
  await assert.rejects(createProductionApiServer(), /distinct registrable ICANN domains/);
  process.env.FIRST_SLICE_SYSTEM_CHECK_MEDIA = JSON.stringify({...settings, mediaTlsSpkiSha256: '0'.repeat(64)});
  await assert.rejects(createProductionApiServer(), /HTTPS ingress verification.*SPKI SHA-256/);
  process.env.FIRST_SLICE_SYSTEM_CHECK_MEDIA = JSON.stringify(settings);
  backendPort = await listen(await createProductionApiServer());

  browser = await chromium.launch({channel: process.env.UI_SMOKE_BROWSER_CHANNEL ?? 'chrome',
    args: [...tls.chromeArgs, '--use-fake-device-for-media-stream']});
  const cases = {};
  const withPage = async (run, permission = ['camera', 'microphone']) => {
    const context = await browser.newContext();
    try {
      await context.grantPermissions(permission, {origin: appOrigin});
      await context.addCookies([
        {name: 'owned_app', value: 'only-app', url: appOrigin, secure: true, sameSite: 'Strict'},
        {name: 'owned_app_http', value: 'only-app', url: appOrigin, secure: true, httpOnly: true, sameSite: 'None'}
      ]);
      const page = await context.newPage();
      page.setDefaultTimeout(12000);
      await run(page);
    } finally { await context.close(); }
  };
  const login = async (page, account, enabled = true) => {
    const shell = await page.goto(appOrigin + '/app/native-start?ui=original');
    assert.equal(shell.status(), 200);
    assert.equal(shell.headers()['content-security-policy'], enabled ? "frame-ancestors 'none'" : undefined);
    assert.equal(shell.headers()['permissions-policy'], 'camera=(self), geolocation=(), microphone=()');
    await page.locator('[name="name"]').fill(account);
    await page.locator('[data-cy="login-user"]').click();
    await page.locator('[name="password"]').fill(password);
    await page.locator('[data-cy="login-user"]').click();
  };
  const inspect = (page, selector) => page.locator(selector).contentFrame().locator('body[data-started=true]').evaluate(() => {
    const readable = read => { try { return Boolean(read()); } catch { return false; } };
    return {origin: self.origin, secure: isSecureContext, definition: document.body.dataset.definition,
      camera: document.featurePolicy.allowsFeature('camera'), microphone: document.featurePolicy.allowsFeature('microphone'),
      parentDom: readable(() => parent.document.body), parentStorage: readable(() => parent.localStorage.length > 0),
      appCookie: readable(() => document.cookie.includes('owned_app='))};
  });
  const startCheck = async (page, id, useMedia, { enabled = true, oldWorker = false } = {}) => {
    if (oldWorker) {
      blockWorkerUpgrade = true;
      await page.goto(appOrigin + '/app/owned-old-shell-setup');
      await page.evaluate(async () => {
        await navigator.serviceWorker.register('/app/owned-old-shell-worker.js', {scope: '/app/'});
      });
      await page.waitForFunction(() => navigator.serviceWorker.controller?.scriptURL.endsWith('/app/owned-old-shell-worker.js'));
    }
    await login(page, 'owned-check', enabled);
    const unitResponse = page.waitForResponse(response => new URL(response.url()).pathname.endsWith(`/${id}/unit-and-player`));
    await page.locator(`[data-cy="syscheck-${id}"]`).click();
    const unit = await (await unitResponse).json();
    if (useMedia || oldWorker) {
      const identity = unit.mediaPlayer?.identity;
      assert.match(identity, /^[0-9a-f]{64}$/u);
      assert.deepEqual(unit.mediaPlayer, {appOrigin, url: mediaOrigin + mediaPath, identity});
    } else {
      assert.equal(unit.mediaPlayer, undefined);
    }
    const unitDocument = useMedia || oldWorker ? page.waitForResponse(response =>
      response.request().isNavigationRequest() && response.url() === `${appOrigin}/app/check/${workspaceNumber}/${id}/u`) : null;
    const mediaResponse = useMedia ? page.waitForResponse(response => response.url() === mediaOrigin + mediaPath) : null;
    const [documentResponse, playerResponse] = await Promise.all([
      unitDocument, mediaResponse, page.locator('#syscheck-next-step:not([disabled])').click()
    ]);
    if (documentResponse) {
      assert.equal(documentResponse.status(), 200);
      assert.equal(documentResponse.fromServiceWorker(), false);
      assert.equal(documentResponse.headers()['cache-control'], 'private, no-store');
      assert.equal(documentResponse.headers().vary, '*');
      assert.equal(documentResponse.headers()['permissions-policy'],
        `camera=(self "${mediaOrigin}"), geolocation=(), microphone=(self "${mediaOrigin}")`);
    }
    if (playerResponse) {
      assert.equal(playerResponse.status(), 200);
      assert.equal(playerResponse.headers()['set-cookie'], undefined);
      assert.equal(playerResponse.headers().location, undefined);
      assert.equal(isPinnedSystemCheckMediaBody(mediaConfig, await playerResponse.body()), true);
    }
    const frame = page.locator('#originalSystemCheckUnit iframe');
    await frame.contentFrame().locator('body[data-started=true]').waitFor();
    assert.equal(await frame.getAttribute('sandbox'), useMedia ? 'allow-scripts allow-same-origin' : 'allow-scripts allow-forms allow-modals allow-downloads allow-popups');
    assert.equal(Boolean(await frame.getAttribute('srcdoc')), !useMedia);
    assert.equal(await frame.getAttribute('src'), useMedia ? mediaOrigin + mediaPath : null);
    return frame.contentFrame();
  };

  for (const [button, route] of [['app-page', '/app/native-start'], ['app-entry', '/system-check']]) {
    await withPage(async page => {
      const frame = await startCheck(page, checkId, true);
      await page.evaluate(async () => { await navigator.serviceWorker.ready; });
      const worker = await page.evaluate(async () => (await navigator.serviceWorker.getRegistration()).active.scriptURL);
      assert.equal(worker, appOrigin + '/app/service-worker.js?v=3');
      const parent = await page.evaluate(() => ({origin: self.origin, secure: isSecureContext, top: self === top,
        cookie: document.cookie.includes('owned_app=only-app'), session: Boolean(localStorage.getItem('testcenter-native-monitor-session'))}));
      assert.deepEqual(parent, {origin: appOrigin, secure: true, top: true, cookie: true, session: true});
      const isolation = await inspect(page, '#originalSystemCheckUnit iframe');
      assert.deepEqual(isolation, {origin: mediaOrigin, secure: true, definition, camera: true, microphone: true,
        parentDom: false, parentStorage: false, appCookie: false});
      await frame.locator('#capture').press('Space');
      await frame.locator('#capture-result').filter({hasText: 'audio:live,video:live'}).waitFor();
      const reply = page.waitForResponse(response => new URL(response.url()).pathname === route && response.request().isNavigationRequest());
      await frame.locator('#' + button).press('Space');
      const response = await reply;
      assert.equal(response.status(), 403);
      assert.equal(response.headers()['content-security-policy'], "frame-ancestors 'none'");
      assert.equal(response.headers().location, undefined);
      assert.equal(page.frames().filter(child => child !== page.mainFrame() && child.url() === appOrigin + route).length, 0);
      cases[button] = {parent, isolation, worker, capture: 'audio:live,video:live', refusedNavigation: {route, status: 403}};
    });
  }
  await withPage(async page => {
    const frame = await startCheck(page, checkId, true);
    await frame.locator('#capture').press('Space');
    await frame.locator('#capture-result').filter({hasText: 'NotAllowedError'}).waitFor();
    cases.browserDenial = 'NotAllowedError';
  }, []);
  await withPage(async page => {
    await startCheck(page, opaqueId, false);
    const isolation = await inspect(page, '#originalSystemCheckUnit iframe');
    assert.equal(isolation.origin, 'null');
    assert.equal(isolation.camera, false);
    assert.equal(isolation.microphone, false);
    assert.equal(isolation.definition, definition);
    cases.opaqueSystemCheck = isolation;
  });
  await withPage(async page => {
    try {
      await startCheck(page, checkId, false, {oldWorker: true});
      const worker = await page.evaluate(() => navigator.serviceWorker.controller?.scriptURL);
      assert.equal(worker, appOrigin + '/app/owned-old-shell-worker.js');
      const isolation = await inspect(page, '#originalSystemCheckUnit iframe');
      assert.equal(isolation.origin, 'null');
      assert.equal(isolation.camera, false);
      assert.equal(isolation.microphone, false);
      await page.locator('#syscheck-next-step:not([disabled])').click();
      await page.getByRole('alert').filter({hasText: 'Übergabe der Messwerte nicht bestätigt'}).waitFor();
      assert.ok(page.url().endsWith('/u'));
      cases.oldWorkerSystemCheck = {...isolation, activeWorker: worker, incompleteReportBlocked: true};
    } finally {
      blockWorkerUpgrade = false;
    }
  });
  await withPage(async page => {
    await login(page, 'owned-run');
    await page.waitForURL(/\/native-test\//);
    const frame = page.locator('iframe.unitHost');
    const isolation = await inspect(page, 'iframe.unitHost');
    assert.equal(isolation.origin, 'null');
    assert.equal(isolation.camera, false);
    assert.equal(isolation.microphone, false);
    assert.ok(await frame.getAttribute('srcdoc'));
    assert.equal(await frame.getAttribute('sandbox'), 'allow-scripts allow-forms allow-modals allow-downloads allow-popups');
    await frame.contentFrame().locator('#resource').press('Space');
    const nested = frame.contentFrame().frameLocator('iframe').locator('p');
    assert.equal(await nested.innerText(), 'Owned nested resource');
    assert.equal(await nested.evaluate(() => self.origin), 'null');
    cases.opaqueParticipant = {isolation, nestedOrigin: 'null'};
  });
  await withPage(async page => {
    const response = await page.goto(mediaOrigin + mediaPath).catch(error => {
      assert.match(error.message, /ERR_HTTP_RESPONSE_CODE_FAILURE/);
    });
    const receipt = mediaReceipts.findLast(row => row.path === mediaPath && row.fetchDest === 'document');
    assert.equal(response?.status() ?? receipt?.status, 404);
    assert.equal(receipt.setCookie || receipt.location, false);
    assert.equal(await page.locator('#capture').count(), 0);
    cases.topLevelMediaDenied = receipt.status;
  });
  const foreignPort = await listen(createHttpsServer(tls.appTls, (_request, response) => {
    response.writeHead(200, {'content-type': 'text/html; charset=utf-8'});
    response.end(`<!doctype html><iframe referrerpolicy="no-referrer" src="${mediaOrigin + mediaPath}"></iframe>`);
  }));
  await withPage(async page => {
    const blocked = page.waitForEvent('console', {predicate: message => message.type() === 'error' && message.text().includes('frame-ancestors')});
    await page.goto(`https://${appHost}:${foreignPort}`);
    await blocked;
    assert.equal(await page.frameLocator('iframe').locator('#capture').count(), 0);
    cases.foreignParentBlockedByCsp = true;
  });
  const misdirected = await new Promise((resolve, reject) => {
    const request = forward({hostname: '127.0.0.1', port: backendPort, path: '/healthz', headers: {host: new URL(mediaOrigin).host}}, response => {
      response.resume();
      response.on('end', () => resolve(response.statusCode));
    });
    request.on('error', reject).end();
  });
  assert.equal(misdirected, 421);
  cases.mediaHostMisdirectedToApi = misdirected;
  delete process.env.FIRST_SLICE_SYSTEM_CHECK_MEDIA;
  backendPort = await listen(await createProductionApiServer());
  await withPage(async page => {
    await startCheck(page, checkId, false, {enabled: false});
    const isolation = await inspect(page, '#originalSystemCheckUnit iframe');
    assert.equal(isolation.origin, 'null');
    assert.equal(isolation.camera, false);
    assert.equal(isolation.microphone, false);
    cases.disabledSystemCheck = isolation;
  });
  const browserMedia = mediaReceipts.filter(row => row.status === 200 && row.path === mediaPath);
  assert.ok(browserMedia.length >= 3);
  for (const row of browserMedia) {
    assert.equal(row.fetchSite, 'cross-site');
    assert.equal(row.fetchDest, 'iframe');
    assert.equal(row.cookie || row.authorization || row.referer || row.setCookie || row.location, false);
  }
  const results = {chrome: browser.version(), appOrigin, mediaOrigin, separateTlsKeys: tls.appTls.pin !== tls.mediaTls.pin,
    playerSha256: settings.playerSha256, browserResponseBodyVerified: true, startupVerified: true,
    startupRejectedSameSite: true, startupRejectedWrongPin: true, cases,
    appReceipts, browserMedia, syntheticDevices: true};
  const evidence = JSON.stringify(results, null, 2) + '\n';
  if (process.env.SYSTEM_CHECK_MEDIA_SMOKE_RESULT) await writeFile(process.env.SYSTEM_CHECK_MEDIA_SMOKE_RESULT, evidence);
  else console.log(evidence);
} finally {
  await browser?.close();
  await Promise.all(servers.map(server => new Promise(resolve => server.close(resolve))));
  await storage?.shutdown();
  tls?.restore();
  await rm(directory, {recursive: true, force: true});
}
