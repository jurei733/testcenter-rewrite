import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {
  launchOwnedNativeParticipant,
  nativeBrowserReply,
  nativeFixtureXml as xml,
  withOwnedNativeParticipantBrowser
} from './native-participant-browser-fixture.mjs';

const scenario = 'native-resource-range';
const scope = {tenantKey: 'owned-resource-range', workspaceKey: 'owned'};
const user = 'student-owned-resource-range';
const booklet = 'OWNED.RANGE';
const resourceName = 'owned-range.bin';
const resourceBytes = Buffer.from([0, 255, 254, 128, 47, 0, 195, 40]);
const sandbox = 'allow-scripts allow-forms allow-modals allow-downloads allow-popups';
const nativeResource = path => /^\/file\/[^/]+\/ws_[1-9]\d*\/Resource\/owned-range\.bin$/u.test(path);

const ownedPlayer = `<!doctype html>
<html><head><script type="application/ld+json">
{"$schema":"https://raw.githubusercontent.com/verona-interfaces/metadata/master/verona-module-metadata.json","id":"owned-range-player","version":"1.2.3","specVersion":"6.0","metadataVersion":"2.0","type":"player","name":[{"lang":"de","value":"Owned range player"}]}
</script></head><body>
<button type="button" disabled data-range="bytes=0-1">Fetch first bytes</button>
<button type="button" disabled data-range="bytes=99-">Fetch unavailable bytes</button>
<button type="button" disabled data-range="bytes=-2">Fetch suffix bytes</button>
<output></output>
<script>
let resourceUrl;
const output = document.querySelector('output');
const buttons = document.querySelectorAll('button[data-range]');
addEventListener('message', event => {
  if (!event.isTrusted || event.source !== parent || event.data?.type !== 'vopStartCommand') return;
  resourceUrl = event.data.playerConfig.directDownloadUrl + '/${resourceName}';
  for (const button of buttons) button.disabled = false;
});
for (const button of buttons) {
  button.addEventListener('click', async event => {
    if (!event.isTrusted) return;
    const range = button.dataset.range;
    let observation;
    try {
      const response = await fetch(resourceUrl, {
        credentials: 'omit', cache: 'no-store', headers: {Range: range},
        signal: AbortSignal.timeout(10000)
      });
      observation = {
        status: response.status, type: response.type, origin: self.origin,
        contentRange: response.headers.get('content-range'),
        bytes: Array.from(new Uint8Array(await response.arrayBuffer()))
      };
    } catch (error) {
      observation = {origin: self.origin, error: error.name};
    }
    output.textContent = JSON.stringify(observation);
    output.dataset.range = range;
  });
}
parent.postMessage({type:'vopReadyNotification',metadata:{specVersion:'6.0'}},'*');
</script></body></html>`;

async function seed({services, password}) {
  await services.platform.createTenant({tenantKey: scope.tenantKey, displayName: 'Owned range fixture'});
  await services.platform.createWorkspace({...scope, displayName: 'Owned range fixture'});
  const upload = (fileName, sourceDocument, mediaType = 'application/xml') =>
    services.contentIntake.uploadWorkspaceFile({...scope, fileName, sourceDocument, mediaType});
  const binary = await upload(resourceName,
    'data:application/octet-stream;base64,' + resourceBytes.toString('base64'), 'application/octet-stream');
  assert.equal(binary.sourcePackage.status, 'accepted');
  const player = await upload('player.html', ownedPlayer, 'text/html');
  assert.equal(player.sourcePackage.status, 'accepted');
  await upload('unit.xml', xml('Unit', 'unit-xml/17.6',
    '<Metadata><Id>OWNED.RANGE.UNIT</Id><Label>Owned range unit</Label></Metadata>' +
    '<Definition player="owned-range-player@1.2.3">Owned</Definition>'));
  const published = await upload('booklet.xml', xml('Booklet', 'testcenter-booklet-xml/18.0',
    '<Metadata><Id>OWNED.RANGE</Id><Label>Owned range booklet</Label></Metadata>' +
    '<Units><Unit id="OWNED.RANGE.UNIT" label="Owned range unit"/></Units>'));
  assert.equal(published.workspaceAvailability.status, 'available');
  await services.workspaceAdminRead.importParticipantRoster({...scope, rosterText: xml('Testtakers',
    'testcenter-testtaker-xml/18.0', '<Metadata/><Group id="OWNED.RANGE" label="Owned range">' +
    '<Login name="' + user + '" pw="' + password + '" mode="run-hot-return"><Booklet>' +
    booklet + '</Booklet></Login></Group>')});
}

async function assertWire(response, expected) {
  const request = await response.request().allHeaders();
  assert.equal(request.range, expected.range);
  assert.equal(request.origin ?? null, expected.origin);
  assert.ok(!request.cookie && !request.authorization && !request.authtoken, 'The Resource GET carried credentials');
  assert.equal(response.status(), expected.status);
  assert.equal(await response.headerValue('content-range'), expected.contentRange);
  assert.equal(await response.headerValue('content-type'), expected.contentType);
  assert.equal(await response.headerValue('access-control-allow-origin'), '*');
  assert.equal(await response.headerValue('access-control-allow-credentials'), null);
  assert.equal(await response.headerValue('access-control-expose-headers'), 'accept-ranges, content-range');
  assert.equal(await response.headerValue('cache-control'), 'private');
  assert.equal(await response.headerValue('x-source'), 'backend');
  assert.equal(await response.headerValue('x-content-type-options'), 'nosniff');
  assert.equal(await response.headerValue('referrer-policy'), 'no-referrer');
  assert.equal(await response.headerValue('x-frame-options'), null);
  const bytes = await response.body();
  assert.equal(await response.headerValue('content-length'), String(bytes.length));
  return bytes;
}

await withOwnedNativeParticipantBrowser({
  scenario, seed,
  async run({browser, base, password, output}) {
    const page = await browser.newPage({viewport: {width: 1280, height: 850}, locale: 'de-DE'});
    page.setDefaultTimeout(20000);
    try {
      const actor = await launchOwnedNativeParticipant(page, base, user, password, booklet);
      await page.waitForURL(url => url.pathname === '/app/native-test/' + actor.id + '/u/1');
      const host = page.locator('iframe.unitHost');
      const frame = page.frameLocator('iframe.unitHost');
      const firstButton = frame.getByRole('button', {name: 'Fetch first bytes', exact: true});
      await firstButton.waitFor();
      assert.equal(await host.getAttribute('sandbox'), sandbox);
      assert.equal(await host.getAttribute('referrerpolicy'), 'no-referrer');
      assert.equal(await frame.locator('body').evaluate(() => {
        try {
          void parent.document.body;
          return true;
        } catch {
          return false;
        }
      }), false);

      const observations = {};
      const clickRange = async (label, range) => {
        await frame.getByRole('button', {name: label, exact: true}).click();
        const result = await frame.locator('output[data-range="' + range + '"]').textContent();
        return JSON.parse(result);
      };
      const opaqueRange = async (label, expected) => {
        const response = nativeBrowserReply(page, 'GET', nativeResource);
        const observed = await clickRange(label, expected.range);
        const network = await response;
        const bytes = await assertWire(network, {...expected, origin: 'null'});
        assert.deepEqual(observed, {origin: 'null', type: 'cors', status: expected.status,
          contentRange: expected.contentRange, bytes: [...bytes]});
        return {network, bytes};
      };

      const single = await opaqueRange('Fetch first bytes', {
        range: 'bytes=0-1', status: 206, contentRange: 'bytes 0-1/8', contentType: 'application/octet-stream'
      });
      assert.deepEqual(single.bytes, resourceBytes.subarray(0, 2));
      observations.opaqueSingle = {status: 206, contentRange: 'bytes 0-1/8', bytes: [...single.bytes]};

      const unsatisfied = await opaqueRange('Fetch unavailable bytes', {
        range: 'bytes=99-', status: 416, contentRange: 'bytes */8', contentType: 'text/html; charset=utf-8'
      });
      assert.match(unsatisfied.bytes.toString('utf8'), /416 Requested Range Not Satisfiable/u);
      observations.opaqueUnsatisfiable = {status: 416, contentRange: 'bytes */8', bodyLength: unsatisfied.bytes.length};

      // Fetch safelists a single byte range only when it has a start offset.
      // An opaque suffix request triggers the existing unsupported preflight.
      const opaqueSuffix = page.waitForEvent('console', message => message.type() === 'error'
        && message.text().includes('/Resource/' + resourceName) && /preflight request/iu.test(message.text()));
      void opaqueSuffix.catch(() => {});
      assert.deepEqual(await clickRange('Fetch suffix bytes', 'bytes=-2'), {origin: 'null', error: 'TypeError'});
      await opaqueSuffix;
      observations.opaqueSuffix = {preflightDenied: true};

      // Use the same capability URL in the authenticated top-level browser to
      // check actual suffix bytes without the opaque frame's preflight.
      const suffixResponse = nativeBrowserReply(page, 'GET', nativeResource);
      const suffix = await page.evaluate(async url => {
        const response = await fetch(url, {
          credentials: 'omit', cache: 'no-store', headers: {Range: 'bytes=-2'}, signal: AbortSignal.timeout(10000)
        });
        return {status: response.status, contentRange: response.headers.get('content-range'),
          bytes: Array.from(new Uint8Array(await response.arrayBuffer()))};
      }, single.network.url());
      const wireSuffix = await assertWire(await suffixResponse, {
        range: 'bytes=-2', origin: null, status: 206, contentRange: 'bytes 6-7/8', contentType: 'application/octet-stream'
      });
      assert.deepEqual(wireSuffix, resourceBytes.subarray(6));
      assert.deepEqual(suffix, {status: 206, contentRange: 'bytes 6-7/8', bytes: [...wireSuffix]});
      observations.sameOriginSuffix = suffix;

      await writeFile(join(output, 'resource-range.json'), JSON.stringify({sandbox, observations}, null, 2) + '\n');
    } finally {
      await page.close();
    }
  }
});
