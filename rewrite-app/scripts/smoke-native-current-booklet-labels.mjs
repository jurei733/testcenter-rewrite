import assert from 'node:assert/strict';
import {readFile, writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {currentSourceBookletLabelCases as cases, loadCurrentOriginalBookletConfigFixture as loadFixture}
  from './current-original-booklet-config-smoke.mjs';
import {launchOwnedNativeParticipant, nativeBrowserReply, withOwnedNativeParticipantBrowser}
  from './native-participant-browser-fixture.mjs';

const original = 'eedae41840cbe90e5547c0211da818bdf620f5aa';
const tenantKey = 'owned-current-labels';
const workspaceKey = 'native';
const unit = 'CY-Unit.Sample-101';
const alias = 'cpy';
const corpus = JSON.parse(await readFile(new URL('../test-fixtures/original-testcenter/corpus.json', import.meta.url), 'utf8'));
const source = corpus.currentOriginalBookletConfigPackage;
assert.equal(source.sourceCommit, original);
const bookletFor = number => source.bookletKeys[number - 1];
const loginFor = number => source.roster.loginPrefix + number;

async function seed({services}) {
  await services.platform.createTenant({tenantKey, displayName: 'Owned Source Unit labels'});
  await services.platform.createWorkspace({tenantKey, workspaceKey, displayName: 'Owned Booklet configuration'});
  const upload = (fileName, sourceDocument, mediaType = 'application/xml') =>
    services.contentIntake.uploadWorkspaceFile({tenantKey, workspaceKey, fileName, sourceDocument, mediaType});
  const player = await loadFixture(source.player);
  await upload('verona-player-simple-6.0.html', player.toString('utf8'), 'text/html');
  const [fixture, , sha256] = source.units.find(([, key]) => key === unit);
  await upload('CY_Unit101.xml', (await loadFixture({fixture, sha256, encoding: 'base64'})).toString('utf8'));
  for (const {number} of cases) {
    const booklet = source.currentBookletOverrides.find(item => item.bookletKey === bookletFor(number));
    assert.ok(booklet);
    await upload('CY_Bklt_BkltConfig_' + number + '.xml', (await loadFixture(booklet)).toString('utf8'));
  }
  const names = new Set(cases.map(({number}) => loginFor(number)));
  const selected = [];
  const roster = (await loadFixture(source.roster)).toString('utf8')
    .replace(/<Login\b[^>]*>[\s\S]*?<\/Login>/gu, element => {
      const name = element.match(/\bname="([^"]+)"/u)?.[1];
      if (!names.has(name)) return '';
      selected.push(name);
      return element;
    });
  assert.deepEqual(selected, [...names]);
  await upload('CY_Logins_BkltConfig.xml', roster);
}

async function assertLabels(page, item, position) {
  const full = 'Aufgabe' + position;
  const text = mode => mode === 'short' ? item.shorts[position - 1] || full :
    mode === 'booklet' ? 'Bklt-config-' + item.number :
      mode === 'index' ? 'Aufgabe ' + position + '/2' : full;
  const expected = [
    ['[data-cy=header] .center', text(item.header)],
    ['[data-cy=unit-navigation-label]', text(item.nav)],
    ['[data-cy=unit-title]', text(item.toolbar)]
  ];
  await page.waitForFunction(rows => rows.every(([selector, label]) =>
    document.querySelector(selector)?.textContent?.trim().replace(/\s+/g, ' ') === label), expected);
  await page.locator('iframe.unitHost[title="' + full + '"]').waitFor();
  return {header: text(item.header), navbar: text(item.nav), toolbar: text(item.toolbar), playerTitle: full};
}

await withOwnedNativeParticipantBrowser({scenario: 'native-current-booklet-labels', seed,
  async run({browser, base, output, read}) {
    const checks = [];
    for (const item of cases) {
      const context = await browser.newContext({viewport: {width: 1280, height: 900}, locale: 'de-DE'});
      const page = await context.newPage();
      const errors = [];
      page.setDefaultTimeout(20_000);
      page.on('pageerror', error => errors.push(String(error)));
      await page.addInitScript(() => {
        if (window === window.top) return;
        window.ownedPlayerStarted = false;
        window.addEventListener('message', event => {
          if (event.source === window.parent && event.data?.type === 'vopStartCommand') {
            window.ownedPlayerStarted = true;
          }
        }, true);
      });
      try {
        const actor = await launchOwnedNativeParticipant(page, base, loginFor(item.number), source.roster.password, bookletFor(item.number).toUpperCase());
        const test = '/test/' + actor.id;
        const urlFor = position => '/app/native-test/' + actor.id + '/u/' + position;
        const player = page.frameLocator('iframe.unitHost');
        const choice = player.locator('[data-cy="TestController-radio1-Aufg1"]');
        const playerReady = async position => {
          const currentFrame = `iframe.unitHost[title="Aufgabe${position}"]`;
          await page.frameLocator(currentFrame).locator('[data-cy="TestController-radio1-Aufg1"]').waitFor();
          const element = await page.locator(currentFrame).elementHandle();
          const frame = await element.contentFrame();
          assert.ok(frame, 'The Source Player must have an active frame.');
          await frame.waitForFunction(() => window.ownedPlayerStarted, undefined, {timeout: 15_000});
        };
        const readUnit = selected => read(test + '/unit/' + unit + '/alias/' + selected, actor.token);
        await page.waitForURL(url => url.pathname === urlFor(1));
        await playerReady(1);
        const first = await assertLabels(page, item, 1);
        await page.setViewportSize({width: 390, height: 900});
        assert.deepEqual(await assertLabels(page, item, 1), first);

        let saved;
        const verifyReload = item.number === 56;
        if (verifyReload) {
          const savedResponse = nativeBrowserReply(page, 'PUT', test + '/unit/' + unit + '/response', 201);
          await choice.focus();
          await choice.press('Space');
          assert.equal(await choice.isChecked(), true);
          const response = await savedResponse;
          assert.equal(await response.request().headerValue('authtoken'), actor.token);
          assert.equal(await response.request().headerValue('authorization'), null);
          const packet = response.request().postDataJSON();
          assert.equal(packet.originalUnitId, unit);
          assert.match(packet.dataParts.answers, /VALUE_CHANGED/u);
          const retained = await readUnit(unit);
          saved = {dataParts: retained.dataParts, unitResponseType: retained.unitResponseType};
          assert.equal(saved.dataParts.answers, packet.dataParts.answers);
          assert.equal(saved.unitResponseType, packet.responseType);
        }

        await page.locator('[data-cy=unit-navigation-forward]').click();
        await page.waitForURL(url => url.pathname === urlFor(2));
        await playerReady(2);
        const second = await assertLabels(page, item, 2);
        await page.setViewportSize({width: 1280, height: 900});
        assert.deepEqual(await assertLabels(page, item, 2), second);
        await page.locator('[data-cy=unit-navigation-backward]').click();
        await page.waitForURL(url => url.pathname === urlFor(1));
        await playerReady(1);
        assert.deepEqual(await assertLabels(page, item, 1), first);

        if (verifyReload) {
          const requireUnansweredAlias = async () => {
            const {dataParts} = await readUnit(alias);
            const answers = JSON.parse(dataParts.answers ?? '[]');
            // The Source Player also records a field that was only displayed.
            assert.ok(answers.every(row => row.value === '' && row.status !== 'VALUE_CHANGED'));
          };
          assert.equal(await choice.isChecked(), true);
          await requireUnansweredAlias();
          await page.setViewportSize({width: 390, height: 900});
          const documentBefore = await page.evaluate(() => performance.timeOrigin);
          const reloaded = nativeBrowserReply(page, 'GET', test, 200);
          // The pinned Booklet defaults hide the fullscreen/reload menu.
          assert.equal(await page.locator('[data-cy=toolbar-right] .menu-button').count(), 0);
          await page.reload({waitUntil: 'domcontentloaded'});
          const restored = await reloaded;
          assert.equal(await restored.request().headerValue('authtoken'), actor.token);
          await page.waitForFunction(previous => performance.timeOrigin !== previous, documentBefore);
          await page.waitForURL(url => url.pathname === urlFor(1));
          await playerReady(1);
          assert.deepEqual(await assertLabels(page, item, 1), first);
          assert.equal(await choice.isChecked(), true);
          const retained = await readUnit(unit);
          assert.deepEqual({dataParts: retained.dataParts, unitResponseType: retained.unitResponseType}, saved);
          await requireUnansweredAlias();
          await page.screenshot({path: join(output, 'account56-mobile-reload.png')});
        }
        assert.deepEqual(errors, []);
        checks.push({account: item.number, book: bookletFor(item.number), test: actor.id, first, second, documentReload: verifyReload});
        console.log('native_booklet_labels=' + item.number + ':passed');
      } catch (error) {
        await writeFile(join(output, 'failure.json'), JSON.stringify({account: item.number, errors, message: String(error)}, null, 2));
        throw error;
      } finally {await context.close();}
    }
    await writeFile(join(output, 'results.json'), JSON.stringify({verified: true, original, browser: browser.version(), checks}, null, 2) + '\n');
  }
});
