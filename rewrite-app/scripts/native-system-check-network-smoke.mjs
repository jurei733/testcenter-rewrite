import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {systemCheckXml} from './native-system-check-fixture.mjs';
import {raceWithSmokeDeadline} from './smoke-deadline.mjs';
import {waitForFiniteDocumentAnimations} from './finite-animation-ready.mjs';
const fixture = new URL('../test-fixtures/original-testcenter/source-workspace-results/native-syscheck-network-ui/', import.meta.url);
const manifest = JSON.parse(await readFile(new URL('manifest.json', fixture)));
for (const [path, hash] of Object.entries(manifest.files)) {
  assert.match(path, /^[a-z.-]+$/); assert.equal(createHash('sha256').update(await readFile(new URL(path, fixture))).digest('hex'), hash);
}
export const sourceNetwork = JSON.parse(await readFile(new URL('observations.json', fixture)));
assert.equal(sourceNetwork.actualSourceBackend, true); assert.equal(sourceNetwork.actualSourceFrontend, true);
assert.equal(sourceNetwork.networkCases.length, 7);
export async function prepareNativeNetworkChecks(setup) {
  for (const row of sourceNetwork.networkCases) await setup.upload('network-' + row.id.toLowerCase() + '.xml', systemCheckXml('SysCheck',
    '<Metadata><Id>R102.' + row.id + '</Id><Label>Owned network ' + row.id + '</Label></Metadata><Config savekey="owned-key">' + row.definition.speed + '<Q id="feedback" type="string" prompt="Owned feedback"/></Config>'));
  const speed = 'min="1" good="5" maxDevianceBytesPerSecond="1900000000" maxErrorsPerSequence="0" maxSequenceRepetitions="2"';
  await setup.upload('network-restart.xml', systemCheckXml('SysCheck',
    '<Metadata><Id>NETWORK.RESTART</Id><Label>Network restart</Label></Metadata><Config savekey="owned-key">' +
    '<UploadSpeed ' + speed + '>4096,32767,65536</UploadSpeed>' +
    '<DownloadSpeed ' + speed + '>8191,16384,65536,65537</DownloadSpeed>' +
    '<Q id="location" type="string" prompt="Location"/></Config>'));
}
export async function runNativeNetworkChecks({page, base, server, mark, reportBodies}) {
  let requestId = 0;
  const requests = [];
  const observe = request => {const path = new URL(request.url()).pathname; if (path.startsWith('/speed-test/')) requests.push({method: request.method(), path, bodyBytes: request.postDataBuffer()?.length ?? 0});};
  page.on('request', observe);
  const normalize = rows => rows.map(value => ({method: value.method, path: value.path.replace(/^\/api/, '').replace(/&uid=\d+$/, '&uid=[cache-buster]'), bodyBytes: value.bodyBytes}));
  const configure = async fault => {
    const id = ++requestId;
    let listener;
    try {
      await raceWithSmokeDeadline(new Promise(resolve => {
        listener = message => {if (message?.configured && message.id === id) resolve();};
        server.on('message', listener); server.send({nativeNetworkFault: fault, id});
      }), 5000, () => {throw Error('Owned transport fault configuration timed out.');});
    } finally {server.off('message', listener);}
  };
  try {
    for (const row of sourceNetwork.networkCases) {
      const firstRequest = requests.length;
      await configure(row.definition.fault ?? '');
      await page.goto(base + '/app/native-start');
      await page.locator('[data-cy="syscheck-R102.' + row.id + '"]').click();
      await page.locator('#syscheck-next-step:not([disabled])').waitFor();
      await page.locator('#syscheck-next-step').click(); await page.waitForURL(/\/n$/);
      if (row.outcome === 'dialog') {
        const dialog = page.locator('mat-dialog-container'); await dialog.waitFor(); await waitForFiniteDocumentAnimations(page);
        assert.equal(await page.locator('#syscheck-next-step').isEnabled(), row.networkState.canContinue);
        assert.equal((await dialog.innerText()).replace(/\s+/g, ' ').trim(), row.networkState.dialog.replace(/\s+/g, ' ').trim());
        await dialog.locator('[data-cy="close"]').click(); await page.waitForURL(/\/native-start$/);
      } else {
        await page.locator('#systemCheckNetworkStatus').filter({hasText: 'Die folgenden Netzwerkeigenschaften wurden festgestellt:'}).waitFor();
        assert.equal(await page.locator('#syscheck-next-step').isEnabled(), row.networkState.canContinue);
        await page.locator('#syscheck-next-step').click(); await page.waitForURL(/\/q$/); await page.locator('#feedback').fill('Owned network feedback');
        await page.locator('#syscheck-next-step').click(); await page.waitForURL(/\/r$/);
        if (row.id === 'DEFAULT') {
          const viewport = page.viewportSize();
          await page.setViewportSize({width: 320, height: viewport.height});
          const reportFit = await page.locator('#originalSystemCheckReport > mat-card').evaluate(card => {
            const {left, right} = card.getBoundingClientRect();
            const documentWidth = document.documentElement.clientWidth;
            const actions = [...card.querySelectorAll('mat-card-actions button')];
            return {
              listBreaks: [...new Set([...card.querySelectorAll('ul li')].map(entry => getComputedStyle(entry).wordBreak))],
              cardFits: left >= 0 && right <= documentWidth,
              contentFits: card.scrollWidth <= card.clientWidth,
              pageFits: document.documentElement.scrollWidth === documentWidth,
              bothActionsFit: actions.length === 2 && actions.every(button => {
                const bounds = button.getBoundingClientRect();
                return bounds.left >= left && bounds.right <= right;
              }),
            };
          });
          assert.deepEqual(reportFit, {listBreaks: ['break-all'], cardFits: true, contentFits: true, pageFits: true, bothActionsFit: true});
          await page.setViewportSize(viewport);
          mark('native-system-check-report-fits-narrow-viewport');
        }
        const before = reportBodies.length;
        await page.locator('#saveSystemCheckReportButton').click(); await page.locator('#globalConfirmationTitle').waitFor();
        const actual = reportBodies[before].network.slice(0, 7), expected = row.network.slice(0, 7);
        assert.deepEqual(actual.map(({value, ...entry}) => entry), expected.map(({value, ...entry}) => entry));
        for (let index = 0; index < expected.length; index++) {
          const reference = expected[index];
          const liveRate = ['nw-download', 'nw-upload'].includes(reference.id) && !['0/s', '204.80 bit/s', '51.20 bit/s'].includes(reference.value);
          if (liveRate) assert.match(actual[index].value, /^\d+\.\d{2} (?:bit|kbit|Mbit|Gbit|Tbit)\/s$/);
          else assert.equal(actual[index].value, reference.value);
        }
        await page.locator('#globalConfirmationCancelButton').click(); await page.waitForURL(/\/native-start$/);
      }
      assert.deepEqual(normalize(requests.slice(firstRequest)), normalize(row.requests.filter(value => value.path.startsWith('/api/speed-test/'))));
      mark('native-system-check-source-network-' + row.id.toLowerCase());
    }
    await configure('');
    await checkNetworkRestart({page, base, mark, reportBodies, requests});
  } finally {page.off('request', observe); await configure('');}
}

// Separate from the immutable IQB recordings. A restart deliberately uses a
// full new sample, including after a truncated download or an invalid receipt.
async function checkNetworkRestart({page, base, mark, reportBodies, requests}) {
  await selectRestartCheck(page, base, mark);
  const next = page.locator('#syscheck-next-step');
  const restart = page.locator('#runSystemCheckNetworkButton');
  const status = page.locator('#originalSystemCheckNetwork mat-card-subtitle');
  const packets = /\/speed-test\/random-package(?:\/|$)/;
  const download = [8191,16384,65536,65537], upload = [4096,32767,65536];
  const rounds = sizes => [...sizes, ...sizes, ...sizes];
  const downloads = rounds(download), uploads = rounds(upload).map(size => -size);
  for (const step of ['short', 'server', 'receipt', 'recovered', 'iqb-receipt', 'again']) {
    const first = requests.length;
    const textReceipts = [];
    const held = Promise.withResolvers();
    const intercept = async route => {
      const request = route.request();
      await held.promise;
      if (request.url().includes('/16384&') && step === 'short') {
        return route.fulfill({status: 200, body: 'a'.repeat(16383)});
      }
      if (request.url().includes('/16384&') && step === 'server') return route.fulfill({status: 503, body: ''});
      if (request.method() === 'POST' && request.postDataBuffer()?.length === 4096 && step === 'receipt') {
        return route.fulfill({status: 200, json: {packageReceivedSize: 4095}});
      }
      if (request.method() === 'POST' && step === 'iqb-receipt') {
        // The PHP applications return CONTENT_LENGTH as a decimal string.
        // Replay that representation using the actual size of each packet.
        const size = String(request.postDataBuffer().length);
        textReceipts.push(size);
        return route.fulfill({status: 200, json: {requestTime: Date.now() / 1000, packageReceivedSize: size}});
      }
      await route.continue();
    };
    // Let the held request finish before removing its handler, including
    // when an assertion fails while the first packet is still pending.
    const pending = new Set();
    const handle = route => {
      const task = intercept(route).finally(() => pending.delete(task));
      pending.add(task);
      return task;
    };
    await page.route(packets, handle);
    const failed = ['short','server','receipt'].includes(step);
    try {
      await Promise.all([page.waitForRequest(packets), (step === 'short' ? next : restart).click()]);
      await page.waitForURL(/\/n$/);
      await status.filter({hasText: 'Testrunde 1'}).waitFor();
      assert.equal(await next.isDisabled(), true);
      assert.equal(await restart.isDisabled(), true);
      for (const id of ['originalSystemCheckDownload','originalSystemCheckUpload']) {
        assert.equal(await page.locator('#' + id).innerText(), 'Test noch nicht gestartet');
      }
      const charts = await page.locator('#originalSystemCheckNetwork canvas').evaluateAll(nodes => nodes.map(canvas => {
        const pixels = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
        const colored = pixels.some((channel, index) => index % 4 !== 3 && channel !== 0);
        const painted = pixels.some((channel, index) => index % 4 === 3 && channel !== 0);
        return [canvas.width, canvas.height, getComputedStyle(canvas).boxSizing, painted, colored];
      }));
      assert.deepEqual(charts, Array.from({length: 2}, () => [300, 240, 'content-box', true, false]));
      held.resolve();
      await status.filter({hasText: failed ? 'sehr instabil' : 'Testserver ist gut'}).waitFor();
      assert.equal(await next.isEnabled(), true);
      assert.equal(await restart.isEnabled(), true);
      const lengths = requests.slice(first).map(packet => packet.method === 'POST'
        ? -packet.bodyBytes : Number(packet.path.split('/').pop().split('&')[0]));
      assert.deepEqual(lengths, step === 'receipt' ? [...downloads, ...uploads.slice(0,3)] :
        failed ? download : [...downloads, ...uploads]);
      if (step === 'iqb-receipt') assert.deepEqual(textReceipts, rounds(upload).map(String));
      if (step === 'again') {
        await restart.hover();
        assert.equal(await restart.evaluate(button => getComputedStyle(button).transform), 'none');
      }
      mark('native-system-check-network-restart-' + step);
    } finally {
      held.resolve();
      await Promise.all(pending);
      await page.unroute(packets, handle);
    }
  }
  await next.click(); await page.waitForURL(/\/q$/); await page.locator('#location').fill('Rechecked');
  await next.click(); await page.waitForURL(/\/r$/);
  const before = reportBodies.length;
  await page.locator('#saveSystemCheckReportButton').click();
  await page.locator('#globalConfirmationTitle').waitFor();
  assert.equal(reportBodies.length, before + 1);
  const entries = reportBodies[before].network.filter(entry => entry.id.startsWith('nw-'));
  assert.equal(entries.length, 7);
  assert.deepEqual(entries.filter(entry => entry.id.includes('evaluation') || entry.id === 'nw-overall')
    .map(({id, value, warning}) => [id, value, warning]), [
    ['nw-download-evaluation', 'good', false], ['nw-upload-evaluation', 'good', false], ['nw-overall', 'good', false],
  ]);
  await page.locator('#globalConfirmationCancelButton').click(); await page.waitForURL(/\/native-start$/);
  mark('native-system-check-network-restart-saves-current-run-only');
}

// The lowest fully visible card and the scroll control need separate hit
// areas. A centre-only click misses cases where the label is partly covered.
async function selectRestartCheck(page, base, mark) {
  const size = page.viewportSize();
  await page.setViewportSize({width: 320, height: 480});
  try {
    await page.goto(base + '/app/native-start');
    const choice = page.locator('[data-cy="syscheck-NETWORK.RESTART"]');
    await choice.waitFor();
    const down = page.getByRole('button', {name: 'Unten geht es weiter', exact: true});
    await down.waitFor();
    await page.mouse.move(1, 1);
    await waitForFiniteDocumentAnimations(page);
    const reachable = await choice.evaluate(async button => {
      const host = button.closest('app-native-starter');
      const hint = host.querySelector('.scroll-button');
      const center = element => {
        const rect = element.getBoundingClientRect();
        return {x: rect.left + rect.width / 2, y: rect.top + rect.height / 2};
      };
      const outlet = host.parentElement;
      const bottom = outlet.getBoundingClientRect().bottom;
      outlet.scrollBy({top: button.getBoundingClientRect().bottom - bottom + 2, behavior: 'instant'});
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const {x, y} = center(button);
      return {
        aligned: Math.abs(button.getBoundingClientRect().bottom - bottom + 2) <= 1,
        clearance: hint.getBoundingClientRect().top >= bottom && hint.getBoundingClientRect().bottom <= innerHeight,
        center: [-20, 0, 20].every(offset => button.contains(document.elementFromPoint(x + offset, y))),
        hint: hint.contains(document.elementFromPoint(center(hint).x, center(hint).y))
      };
    });
    assert.deepEqual(reachable, {aligned: true, clearance: true, center: true, hint: true});
    const outlet = page.locator('.native-login-outlet');
    const before = await outlet.evaluate(node => node.scrollTop);
    await down.click();
    await page.waitForFunction(top => document.querySelector('.native-login-outlet').scrollTop > top, before);
    const last = page.locator('.native-login-outlet .cards button.starter').last();
    for (const width of [320, 721, 1280]) {
      if (width !== 320) {
        await page.setViewportSize({width, height: 480});
        await down.waitFor();
      }
      const end = await last.evaluate(button => {
        const scroller = button.closest('.native-login-outlet');
        scroller.scrollTo({top: scroller.scrollHeight, behavior: 'instant'});
        return button.getBoundingClientRect().top;
      });
      await down.waitFor({state: 'detached'});
      assert.equal(await last.evaluate(button => button.getBoundingClientRect().top), end,
        'Removing the hint must keep the last card under the pointer at width ' + width);
      // Scrolling can put the last card under a stationary mouse before
      // Chromium dispatches hover. Exercise that state explicitly as well.
      await last.hover();
      await waitForFiniteDocumentAnimations(page);
      assert.equal(await last.evaluate(button => getComputedStyle(button).transform), 'none',
        'Hover must not move the starter card at width ' + width);
      assert.equal(await last.evaluate(button => button.getBoundingClientRect().top), end,
        'The last card must retain its position on hover at width ' + width);
      await page.mouse.move(1, 1);
      await outlet.evaluate(node => node.scrollTo({top: 0, behavior: 'instant'}));
      await down.waitFor();
    }
    await page.setViewportSize({width: 320, height: 480});
    await down.waitFor();
    mark('native-system-check-starter-scroll-cue-has-separate-space-and-retires-at-the-end');
    mark('native-system-check-starter-last-visible-card-keeps-position-when-hint-disappears');
    mark('native-system-check-starter-last-card-stays-under-pointer-at-721-and-1280');
    await choice.click();
    await page.waitForURL(/\/w$/);
    assert.equal(page.url().split('/').at(-2), 'NETWORK.RESTART');
    mark('native-system-check-starter-hint-keeps-card-center-reachable-at-320');
  } finally {await page.setViewportSize(size);}
}
