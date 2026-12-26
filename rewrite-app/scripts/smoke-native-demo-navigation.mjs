import assert from 'node:assert/strict';
import {readFile, writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {loadCurrentOriginalBookletConfigFixture as load} from './current-original-booklet-config-smoke.mjs';
import {launchOwnedNativeParticipant, nativeBrowserReply, nativeFixtureXml as xml,
  signInOwnedNativeParticipant, withOwnedNativeParticipantBrowser}
  from './native-participant-browser-fixture.mjs';

const root = new URL('../test-fixtures/original-testcenter/', import.meta.url);
const {currentOriginalBookletConfigPackage: source} = JSON.parse(await readFile(new URL('corpus.json', root), 'utf8'));
const scope = {tenantKey: 'advisory', workspaceKey: 'demo'};
const examples = [
  {mode: 'ON', suffix: '1e', sha256: 'c0d0c6b03bf1833d99a062d409bc0ec959852144af67807ee041e37c62e497f1'},
  {mode: 'ALWAYS', suffix: '1f', sha256: 'f6a7660997d45dabf04df86f62f1fe84d2a7c8c2d80ab9e76d85f9e07acf3718'}
];
const booklet = example => 'Cy-Bklt_TC-' + example.suffix;
const account = (example, step) => 'example-' + example.suffix + '-' + step;
const steps = ['incomplete', 'complete'];
const nextLogin = 'example-next-participant';

async function seed({services, password}) {
  await services.platform.createTenant({tenantKey: scope.tenantKey, displayName: 'Navigation'});
  await services.platform.createWorkspace({...scope, displayName: 'Demo'});
  const upload = async (fileName, sourceDocument, mediaType = 'application/xml') => {
    const result = await services.contentIntake.uploadWorkspaceFile({...scope, fileName, sourceDocument, mediaType});
    assert.equal(result.sourcePackage?.status, 'accepted', fileName);
  };
  assert.equal(source.player.sha256, 'bece3e969e4267a5690620b4a9b056c5245c02697628b1306dca630423a7b2d3');
  await upload('verona-player-simple-6.0.html', (await load(source.player)).toString(), 'text/html');
  assert.equal(source.units.length, 5);
  for (const [fixture, id, sha256] of source.units) {
    await upload('CY_Unit' + id.slice(-3) + '.xml', (await load({fixture, sha256, encoding: 'base64'})).toString());
  }
  for (const example of examples) {
    const name = 'CY_Bklt_TC-' + example.suffix + '.xml';
    const bytes = await load({fixture: 'booklets/' + name + '.base64', sha256: example.sha256, encoding: 'base64'});
    await upload(name, bytes.toString());
  }
  const login = (name, example) =>
    '<Login mode="run-demo" name="' + name + '" pw="' + password + '"><Booklet>' + booklet(example) + '</Booklet></Login>';
  const roster = examples.flatMap(example => steps.map(step => login(account(example, step), example)));
  roster.push(login(nextLogin, examples[1]));
  await upload('roster.xml', xml('Testtakers', 'testcenter-testtaker-xml/18.0',
    '<Metadata/><Group id="DEMO" label="Demo">' + roster.join('') + '</Group>'));
}

async function observeNavigation(page) {
  await page.addInitScript(() => {
    if (window !== window.top) return;
    window.demoProgress = [];
    window.demoWarnings = [];
    addEventListener('message', event => {
      if (event.source !== document.querySelector('iframe.unitHost')?.contentWindow ||
          event.data?.type !== 'vopStateChangedNotification') return;
      const state = event.data.unitState;
      if (!state?.presentationProgress || !state.responseProgress) return;
      window.demoProgress.push({
        title: document.querySelector('[data-cy=unit-title]')?.textContent?.trim(),
        progress: state.presentationProgress + '/' + state.responseProgress
      });
    });
    const recorded = new WeakSet();
    new MutationObserver(() => {
      for (const toast of document.querySelectorAll('[data-cy^="toast-text-"]')) {
        if (recorded.has(toast) || !toast.textContent) continue;
        recorded.add(toast);
        window.demoWarnings.push(toast.textContent.trim());
      }
    }).observe(document, {subtree: true, childList: true, characterData: true});
  });
}

// The original assertion matches any visible warning, including a previous
// forward warning. Check the direction and start each return without one.
async function exercise(page, base, password, example, step) {
  await observeNavigation(page);
  await launchOwnedNativeParticipant(page, base, account(example, step), password, booklet(example).toUpperCase());
  const toast = page.locator('[data-cy^="toast-text-"]');
  const ready = async (title, progress, from) => {
    await page.waitForFunction(({title, progress, from}) => window.demoProgress.slice(from)
      .some(value => value.title === title && value.progress === progress), {title, progress, from});
    await page.locator('[data-cy=unit-title]').filter({hasText: title}).waitFor();
  };
  const go = async (direction, title, progress) => {
    const from = await page.evaluate(() => window.demoProgress.length);
    await page.locator('[data-cy=unit-navigation-' + direction + ']').click();
    await ready(title, progress, from);
  };
  const dismiss = async direction => {
    await toast.waitFor();
    const text = await toast.innerText();
    for (const word of [direction, 'abgespielt', 'bearbeitet']) assert.ok(text.includes(word), text);
    await page.locator('[data-cy=toast-action-0]').click();
    await toast.waitFor({state: 'detached'});
  };
  await ready('Startseite', 'complete/complete', 0);
  await go('forward', 'Aufgabe1', 'some/none');
  assert.deepEqual(await page.evaluate(() => window.demoWarnings), []);
  const expected = [];
  if (step === 'complete') {
    await go('forward', 'Aufgabe2', 'complete/complete');
    await dismiss('weiter');
    expected.push('weiter');
    await go('backward', 'Aufgabe1', 'some/none');
  } else {
    await go('backward', 'Startseite', 'complete/complete');
    if (example.mode === 'ALWAYS') {
      await dismiss('zurück');
      expected.push('zurück');
    }
  }
  const result = await page.evaluate(() => ({
    progress: window.demoProgress, warnings: window.demoWarnings
  }));
  assert.equal(await toast.count(), 0);
  assert.equal(result.warnings.length, expected.length);
  for (const [index, word] of expected.entries()) assert.ok(result.warnings[index].includes(word));
  return result;
}

// Exercise the real logo and sign-out controls without replacing the document.
// A warning on the starter belongs only to the person leaving the demo.
async function switchParticipant(page, password) {
  const by = name => page.locator('[data-cy="' + name + '"]');
  const notices = page.locator('[data-cy^="toast-text-"]');
  const origin = await page.evaluate(() => performance.timeOrigin);
  await by('logo').click();
  await page.getByText('Übersicht', {exact: true}).first().waitFor();
  await notices.waitFor();
  const text = await notices.innerText();
  for (const word of ['weiter', 'abgespielt', 'bearbeitet']) assert.ok(text.includes(word), text);
  await by('account-button').click();
  await by('logout-button').click();
  const closed = nativeBrowserReply(page, 'DELETE', '/session');
  await page.locator('[data-cy="dialog-confirm"]:visible, #globalConfirmationConfirmButton:visible').click();
  assert.equal((await closed).status(), 205);
  await by('login-user').waitFor();
  assert.equal(await notices.count(), 0);
  const before = await page.evaluate(() => ({events: window.demoProgress.length, warnings: window.demoWarnings.length}));
  await signInOwnedNativeParticipant(page, nextLogin, password, booklet(examples[1]).toUpperCase());
  await page.waitForFunction(from => window.demoProgress.slice(from)
    .some(entry => entry.title === 'Startseite' && entry.progress === 'complete/complete'), before.events);
  assert.equal(await page.evaluate(() => performance.timeOrigin), origin);
  assert.equal(await notices.count(), 0);
  const inherited = await page.evaluate(() => window.demoWarnings.length) - before.warnings;
  assert.equal(inherited, 0);
  return {starter: text, inherited};
}

for (const version of ['19.0', '19.2']) {
  await withOwnedNativeParticipantBrowser({
    scenario: 'demo-navigation-' + version, originalUiVersion: version, seed,
    async run({browser, base, password, output}) {
      const cases = [], errors = [];
      for (const example of examples) for (const step of steps) {
        const page = await browser.newPage({viewport: {width: 1280, height: 720}, locale: 'de-DE'});
        page.setDefaultTimeout(15_000);
        page.on('pageerror', error => errors.push(error.message));
        const name = [version, example.mode, step].join(':');
        try {
          const outcome = await exercise(page, base, password, example, step);
          if (example.mode === 'ON' && step === 'complete') {
            outcome.participantSwitch = await switchParticipant(page, password);
            console.log('native_demo_navigation=' + version + ':warning-retires-at-sign-out:passed');
          }
          assert.deepEqual(errors, []);
          cases.push({name, ...outcome});
          console.log('native_demo_navigation=' + name + ':passed');
        } catch (error) {
          const seen = await page.evaluate(() => ({progress: window.demoProgress, warnings: window.demoWarnings})).catch(() => null);
          cases.push({name, failed: true, ...seen});
          await page.screenshot({path: join(output, 'failed.png')}).catch(() => {});
          throw error;
        } finally {
          await page.context().close();
          await writeFile(join(output, 'cases.json'), JSON.stringify({cases, errors}, null, 2));
        }
      }
    }
  });
}
