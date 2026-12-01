import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer, request } from 'node:https';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { parseVeronaIncomingNotification } from '@testcenter-rewrite-app/contracts';
import { isSystemCheckMediaStateNotification } from '../apps/web/src/app/system-check-media-notification.ts';
import { createSystemCheckMediaHandler, isPinnedSystemCheckMediaBody, parseSystemCheckMedia, selectSystemCheckMedia, systemCheckMediaFrameHeaders, systemCheckMediaPermissionsPolicy } from '../apps/api/dist/apps/api/src/system-check-media.js';
import { createSystemCheckMediaServer, verifySystemCheckMediaIngress } from '../apps/api/dist/apps/api/src/system-check-media-ingress.js';
import { appHost, mediaHost, loopbackPort, prepareOwnedBrowserTls } from './system-check-media-https-fixture.mjs';

const digest = value => createHash('sha256').update(value).digest('hex');
const unit = {
  wire: {player: '<!doctype html><p>Player</p>', def: '<p>Unit</p>'},
  sourcePackageIds: ['check-package', 'unit-package', 'definition-package', 'player-package']
};
const settings = {
  appOrigin: `https://${appHost}`,
  mediaOrigin: `https://${mediaHost}`,
  workspaceNumber: '1',
  checkId: 'MEDIA.CHECK',
  playerSha256: digest(unit.wire.player),
  definitionSha256: digest(unit.wire.def),
  mediaTlsSpkiSha256: '0'.repeat(64)
};
const parse = options => parseSystemCheckMedia(JSON.stringify({...settings, ...options}));
const scope = {workspaceNumber: '1', checkName: 'MEDIA.CHECK'};
const host = appHost;

test('media configuration requires canonical exact HTTPS hosts and content digests', () => {
  assert.equal(parseSystemCheckMedia(undefined), undefined);
  for (const options of [
    {mediaOrigin: 'http://player.example.net'},
    {mediaOrigin: 'https://app.example.com:444'},
    {mediaOrigin: 'https://media.example.com'},
    {appOrigin: 'https://a.school.co.uk', mediaOrigin: 'https://b.school.co.uk'},
    {appOrigin: 'https://a.github.io', mediaOrigin: 'https://b.github.io'},
    {mediaOrigin: 'https://co.uk'},
    {mediaOrigin: 'https://localhost'},
    {mediaOrigin: 'https://127.0.0.1'},
    {mediaOrigin: 'https://[::1]'},
    {mediaOrigin: 'https://*.example.net'},
    {mediaOrigin: 'https://player.example.net/path'},
    {mediaOrigin: 'https://player.example.net.'},
    {appOrigin: 'https://user@app.example.com'},
    {checkId: '../CHECK'},
    {checkId: '.'},
    {checkId: '..'},
    {checkId: '\uD800'},
    {workspaceNumber: '9223372036854775808'},
    {definitionSha256: ''},
    {mediaTlsSpkiSha256: undefined}
  ]) assert.throws(() => parse(options), /FIRST_SLICE_SYSTEM_CHECK_MEDIA/);
  assert.ok(parse({ appOrigin: 'https://a.school-one.co.uk', mediaOrigin: 'https://b.school-two.co.uk' }));
});

test('the native Systemcheck selection requires the exact host, scope and current bytes', () => {
  const config = parse();
  const media = selectSystemCheckMedia(config, host, scope, unit);
  assert.equal(media.appOrigin, settings.appOrigin);
  assert.equal(media.url, settings.mediaOrigin + '/' + settings.playerSha256 + '.html');
  assert.match(media.identity, /^[a-f0-9]{64}$/u);
  assert.equal(selectSystemCheckMedia(config, host, scope, unit).identity, media.identity);
  for (const index of unit.sourcePackageIds.keys()) {
    const sourcePackageIds = unit.sourcePackageIds.with(index, 'new-package');
    assert.notEqual(selectSystemCheckMedia(config, host, scope, {...unit, sourcePackageIds}).identity, media.identity);
  }
  const rotated = parse({mediaTlsSpkiSha256: '1'.repeat(64)});
  assert.notEqual(selectSystemCheckMedia(rotated, host, scope, unit).identity, media.identity);
  assert.equal(selectSystemCheckMedia(undefined, host, scope, unit), undefined);
  assert.equal(selectSystemCheckMedia(config, 'alternate.example', scope, unit), undefined);
  assert.equal(selectSystemCheckMedia(config, host, {...scope, checkName: 'OTHER'}, unit), undefined);
  assert.equal(selectSystemCheckMedia(config, host, {...scope, workspaceNumber: '2'}, unit), undefined);
  assert.equal(selectSystemCheckMedia(config, host, scope, {...unit, wire: {...unit.wire, player: unit.wire.player + ' '}}), undefined);
  assert.equal(selectSystemCheckMedia(config, host, scope, {...unit, wire: {...unit.wire, def: unit.wire.def + ' '}}), undefined);
});

test('only the configured native Unit document gets the extended Permissions-Policy', () => {
  const config = parse();
  const unitPath = '/app/check/1/MEDIA.CHECK/u';
  assert.equal(systemCheckMediaPermissionsPolicy(undefined, host, unitPath), undefined);
  assert.equal(systemCheckMediaPermissionsPolicy(config, 'alternate.example', unitPath), undefined);
  assert.equal(systemCheckMediaPermissionsPolicy(config, host, unitPath),
    `camera=(self "${settings.mediaOrigin}"), geolocation=(), microphone=(self "${settings.mediaOrigin}")`);
  for (const path of ['/app/', '/app/native-start', '/app/operator-start', '/app/check/1/MEDIA.CHECK/w',
    '/app/check/1/MEDIA.CHECK/n', '/app/check/1/MEDIA.CHECK/q', '/app/check/1/MEDIA.CHECK/r', '/app/check/2/MEDIA.CHECK/u',
    '/app/check/1/OTHER/u', unitPath + '/', unitPath + '/nested', '/app/check/1/MEDIA%2eCHECK/u']) {
    assert.equal(systemCheckMediaPermissionsPolicy(config, host, path), undefined, path);
  }
  assert.ok(systemCheckMediaPermissionsPolicy(parse({checkId: 'Ö@CHECK'}), host, '/app/check/1/%C3%96%40CHECK/u'));
});

test('media state is bound to the started session and has serializable Verona fields', () => {
  const state = {type: 'vopStateChangedNotification', sessionId: 'synthetic-session'};
  const accept = (message, sessionId = state.sessionId, version = '6.0') => {
    const notification = parseVeronaIncomingNotification(message);
    return notification?.type === state.type && isSystemCheckMediaStateNotification(notification, sessionId, version);
  };
  assert.ok(accept({...state, unitState: {dataParts: {}, unitStateDataType: 'text/plain'}}));
  assert.ok(accept({...state, unitState: {dataParts: {response: '{"synthetic":true}'}, presentationProgress: 'complete'},
    playerState: {currentPage: 'p1', validPages: {p1: 'Page'}, sharedParameters: [{key: 'test', value: 'value'}]},
    log: [{key: 'PLAYER', timeStamp: 1, content: 'synthetic'}]}));
  assert.ok(accept({...state, unitState: {dataParts: {response: {answers: [1, true, null]}}},
    playerState: {currentPage: 0, validPages: [{id: 'p1'}]}}, state.sessionId, '3.0'));
  assert.ok(!accept(state, ''));
  const cycle = {};
  cycle.self = cycle;
  const shared = {value: true};
  for (const payload of [
    {sessionId: undefined}, {sessionId: ''}, {sessionId: ' '}, {sessionId: 'another-frame'},
    {unitState: []}, {unitState: new Map()}, {unitState: {dataParts: []}},
    {unitState: {dataParts: {response: 1n}}}, {unitState: {dataParts: {response: {nested: true}}}},
    {unitState: {dataParts: {response: undefined}}}, {unitState: {custom: cycle}},
    {unitState: {custom: [shared, shared]}}, {unitState: {custom: Array(1000000)}},
    {unitState: {responseProgress: 'unknown'}}, {unitState: {unitStateDataType: []}},
    {playerState: []}, {playerState: {currentPage: {}}}, {playerState: {validPages: {p1: {}}}},
    {playerState: {validPages: [null]}}, {playerState: {sharedParameters: [{key: 'a', value: 1}]}},
    {log: [[1, 'test']]}, {log: [{key: 'test', timeStamp: Infinity, content: 'value'}]},
    {log: [{key: 'test', timeStamp: 5, content: {}}]}
  ]) assert.ok(!accept({...state, ...payload}));
  assert.equal(parseVeronaIncomingNotification({...state, sessionId: ''})?.type, state.type);
  const ready = {type: 'vopReadyNotification', metadata: {specVersion: '6.0'}};
  assert.deepEqual(parseVeronaIncomingNotification(ready), ready);
});

test('the media listener requires cross-site iframe requests without session headers', () => {
  const config = parse();
  assert.throws(() => createSystemCheckMediaHandler(config, Buffer.from('different bytes')), /SHA-256/);
  const handler = createSystemCheckMediaHandler(config, Buffer.from(unit.wire.player));
  const serve = (options = {}, headers = {}) => {
    const request = {
      method: 'GET', url: '/' + settings.playerSha256 + '.html',
      headers: {host: mediaHost, ...systemCheckMediaFrameHeaders, ...headers},
      headersDistinct: {host: [mediaHost]},
      ...options
    };
    const receipt = {};
    handler(request, {
      writeHead(status, responseHeaders) { Object.assign(receipt, {status, headers: responseHeaders}); },
      end(body) { receipt.body = body; }
    });
    return receipt;
  };
  const receipt = serve();
  assert.equal(receipt.status, 200);
  assert.equal(receipt.headers['set-cookie'], undefined);
  assert.equal(receipt.headers['access-control-allow-origin'], undefined);
  assert.match(receipt.headers['content-security-policy'], /frame-ancestors https:\/\/app\.example\.com;/);
  assert.match(receipt.body.toString(), /^<!doctype html><script>.*[\s\S]+<p>Player<\/p>$/);
  assert.equal(isPinnedSystemCheckMediaBody(config, receipt.body), true);
  assert.equal(isPinnedSystemCheckMediaBody(config, Buffer.from(receipt.body.toString().replace('Player', 'Review'))), false);
  assert.equal(serve({method: 'HEAD'}).body, undefined);
  assert.equal(serve({method: 'POST'}).status, 404);
  assert.equal(serve({url: '/session'}).status, 404);
  assert.equal(serve({}, {'sec-fetch-site': 'same-site'}).status, 404);
  assert.equal(serve({}, {'sec-fetch-dest': 'document'}).status, 404);
  assert.equal(serve({}, {'sec-fetch-mode': 'cors'}).status, 404);
  assert.equal(serve({}, {host: 'alternate.example'}).status, 404);
  assert.equal(serve({headersDistinct: {host: [mediaHost, appHost]}}).status, 404);
  for (const header of ['cookie', 'cookie2', 'authorization', 'proxy-authorization', 'authtoken', 'referer', 'forwarded', 'x-forwarded-host', 'via']) {
    assert.equal(serve({}, {[header]: 'test'}).status, 404);
  }
});

test('the public HTTPS verifier binds the certificate, bytes, headers and exclusive routes', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'owned-media-ingress-'));
  const tls = await prepareOwnedBrowserTls(directory);
  t.after(async () => {
    tls.restore();
    await rm(directory, {recursive: true, force: true});
  });
  const artifact = Buffer.from('\uFEFF' + unit.wire.player);
  const port = await loopbackPort();
  const config = parse({ mediaOrigin: `https://${mediaHost}:${port}`, mediaTlsSpkiSha256: tls.mediaTls.pin, playerSha256: digest(artifact) });
  const listen = async (server, run) => {
    await new Promise((resolve, reject) => server.listen(port, '127.0.0.1', resolve).once('error', reject));
    try { await run(); }
    finally { await new Promise(resolve => server.close(resolve)); }
  };
  const get = servername => new Promise((resolve, reject) => {
    const outgoing = request({hostname: '127.0.0.1', port, servername, agent: false}, response => {
      response.resume();
      response.on('end', () => resolve(response.statusCode));
    });
    outgoing.on('error', reject).end();
  });
  await listen(createSystemCheckMediaServer(config, artifact, tls.mediaTls), async () => {
    await verifySystemCheckMediaIngress(config);
    await assert.rejects(verifySystemCheckMediaIngress({...config, mediaTlsSpkiSha256: settings.mediaTlsSpkiSha256}), /SPKI SHA-256/);
    await assert.rejects(get(appHost), /SSL|TLS|socket|ECONNRESET/i);
    await assert.rejects(get(''), /SSL|TLS|socket|ECONNRESET/i);
  });
  assert.throws(() => createSystemCheckMediaServer(config, artifact, tls.appTls), /only the configured media hostname/);

  const handler = createSystemCheckMediaHandler(config, artifact);
  await t.test('a changed response body is rejected with the expected TLS key', async () => {
    await listen(createServer(tls.mediaTls, (req, res) => {
      const end = res.end.bind(res);
      res.end = body => end(body ? Buffer.from(body.toString().replace('Player', 'Change')) : undefined);
      handler(req, res);
    }), () => assert.rejects(verifySystemCheckMediaIngress(config), /Response bytes/));
  });
  await t.test('a redirect is rejected without following it', async () => {
    await listen(createServer(tls.mediaTls, (_req, res) => {
      res.writeHead(302, {location: settings.appOrigin});
      res.end();
    }), () => assert.rejects(verifySystemCheckMediaIngress(config), /Unexpected HTTP 302/));
  });
  await t.test('a cookie on an otherwise valid response is rejected', async () => {
    await listen(createServer(tls.mediaTls, (req, res) => {
      res.setHeader('set-cookie', 'owned=1; Secure');
      handler(req, res);
    }), () => assert.rejects(verifySystemCheckMediaIngress(config), /Unexpected set-cookie/));
  });
  await t.test('an otherwise valid Player host with an extra public endpoint is rejected', async () => {
    await listen(createServer(tls.mediaTls, (req, res) => {
      if (req.url === '/healthz') return res.end('other service');
      handler(req, res);
    }), () => assert.rejects(verifySystemCheckMediaIngress(config), /Unexpected HTTP 200/));
  });
});
