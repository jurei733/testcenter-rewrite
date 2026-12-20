import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdtemp, readFile, symlink, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {brotliDecompressSync} from 'node:zlib';
import {launchOwnedNativeParticipant, nativeBrowserReply, nativeFixtureXml as xml,
  withOwnedNativeParticipantBrowser} from './native-participant-browser-fixture.mjs';
import {readNativeSmokeResponse} from './native-monitor-smoke-io.mjs';

const sha256 = value => createHash('sha256').update(value).digest('hex');
const args = process.argv.slice(2);
assert.ok(args.length === 0 || (args.length === 1 && args[0] === '--built'),
  'Use --built to exercise the existing production bundle.');
const development = args.length === 0;
const configuration = development ? 'development' : 'production';
let root = resolve(process.env.UI_SMOKE_FRONTEND_ROOT || '.');
if (development) {
  root = await mkdtemp(join(tmpdir(), 'testcenter-verona-development-'));
  const build = spawn(process.execPath, [resolve('node_modules/@angular-devkit/architect-cli/bin/cli.js'),
    'rewrite-app-web:build:development', '--output-path', join(root, 'dist/apps/web')], {stdio: 'inherit'});
  await new Promise((done, reject) => {
    build.once('error', reject);
    build.once('exit', (code, signal) => {
      if (code === 0) done();
      else reject(Error('Development build exited ' + (signal ?? code)));
    });
  });
  // Load the built API and dependencies from the workspace while serving the isolated frontend.
  await symlink(resolve('apps'), join(root, 'apps'), 'dir');
  await symlink(resolve('node_modules'), join(root, 'node_modules'), 'dir');
  process.env.UI_SMOKE_FRONTEND_ROOT = root;
}
const indexSha256 = sha256(await readFile(join(root, 'dist/apps/web/browser/index.html')));

const corpusRoot = resolve('test-fixtures/original-testcenter');
const corpus = JSON.parse(await readFile(join(corpusRoot, 'corpus.json'), 'utf8'));
const fixture = corpus.veronaPlayerFamilyPackages.find(entry => entry.family === 'ABI scripted survey');
assert.ok(fixture, 'Expected the pinned official ABI player.');
const player = brotliDecompressSync(Buffer.from(await readFile(join(corpusRoot, fixture.playerFixture), 'utf8'), 'base64'));
const definition = Buffer.from(await readFile(join(corpusRoot, fixture.definitionFixture), 'utf8'), 'base64');
assert.equal(sha256(player), fixture.playerSha256);
assert.equal(sha256(definition), fixture.definitionSha256);

const tenantKey = 'verona-development', workspaceKey = 'verona-development';
const booklet = 'BOOKLET.DEV.ABI';
const units = [
  {id: 'UNIT.DEV.ABI.1', alias: 'abi-first', title: 'ABI Entwicklungsaufgabe 1'},
  {id: 'UNIT.DEV.ABI.2', alias: 'abi-second', title: 'ABI Entwicklungsaufgabe 2'}
];
const actors = [
  {width: 1280, height: 900, name: 'abi-development-desktop', answer: 'Abi-42'},
  {width: 390, height: 844, name: 'abi-development-narrow', answer: 'Abi-43'}
];

async function seed({services, password}) {
  await services.platform.createTenant({tenantKey, displayName: 'Verona development'});
  await services.platform.createWorkspace({tenantKey, workspaceKey, displayName: 'Verona development'});
  const upload = async (fileName, sourceDocument, mediaType = 'application/xml') => {
    const {sourcePackage, importJob} = await services.contentIntake.uploadWorkspaceFile({
      tenantKey, workspaceKey, fileName, sourceDocument, mediaType
    });
    assert.equal(sourcePackage.status, 'accepted', JSON.stringify(importJob?.diagnostics));
  };
  await upload(fixture.playerSourcePath, player.toString('utf8'), 'text/html');
  await upload('abi-development.voud', definition.toString('utf8'), 'text/plain');
  for (const {id, title} of units) {
    await upload(id + '.xml', xml('Unit', 'unit-xml/17.6',
      '<Metadata><Id>' + id + '</Id><Label>' + title + '</Label></Metadata>' +
      '<DefinitionRef player="' + fixture.playerKey + '" type="' + fixture.unitDefinitionType + '">abi-development.voud</DefinitionRef>'));
  }
  const config = {toolbar_show_reload_button: 'TRUE', navbar_unit_label: 'INDEX',
    navbar_unit_controls_hidden: 'FALSE', navbar_page_label: 'HIDDEN'};
  await upload('abi-booklet.xml', xml('Booklet', 'testcenter-booklet-xml/18.0',
    '<Metadata><Id>' + booklet + '</Id><Label>Official ABI development regression</Label></Metadata><BookletConfig>' +
    Object.entries(config).map(([key, value]) => '<Config key="' + key + '">' + value + '</Config>').join('') +
    '</BookletConfig><Units>' + units.map(({id, alias, title}) =>
      '<Unit id="' + id + '" alias="' + alias + '" label="' + title + '"/>').join('') + '</Units>'));
  await services.workspaceAdminRead.importParticipantRoster({tenantKey, workspaceKey,
    rosterText: xml('Testtakers', 'testcenter-testtaker-xml/18.0',
      '<Metadata/><Group id="ABI.DEVELOPMENT" label="Verona development">' + actors.map(({name}) =>
        '<Login name="' + name + '" pw="' + password + '" mode="run-hot-return"><Booklet>' + booklet + '</Booklet></Login>'
      ).join('') + '</Group>')});
}

const navigation = direction => '[data-cy="unit-navigation-' + direction + '"]';
const position = (page, test, index) => page.waitForURL(new RegExp('/app/native-test/' + test + '/u/' + index + '(?:\\?|$)'));
const playerFrame = (page, unit) => page.frameLocator('iframe.unitHost[title="' + unit.title + '"]');
const responsePart = parts => JSON.parse(parts?.allResponses || '{}');

async function playerReady(page, unit) {
  const frame = playerFrame(page, unit);
  await frame.getByText('Abschnitt 1: Text und einfache Eingabe', {exact: true}).waitFor();
  await frame.locator('input:not([type])').first().waitFor();
  return frame;
}

async function nativeUnit(base, own, unit) {
  const path = '/test/' + own.id + '/unit/' + unit.id + '/alias/' + unit.alias;
  const response = await readNativeSmokeResponse(base + path, {headers: {
    AuthToken: own.token, 'X-Native-Unit-Protocol': '1'
  }});
  assert.equal(response.status, 200, 'Read the owned native unit ' + unit.alias);
  const state = JSON.parse(response.text);
  assert.equal(state.nativeClocks.version, 1);
  assert.equal(state.definitionType, 'iqb-player-abi-3.3');
  assert.equal(sha256(state.definition), fixture.definitionSha256);
  return state;
}

function checkPreservedResponse(before, after) {
  assert.deepEqual(after.dataParts, before.dataParts);
  assert.equal(after.unitResponseType, before.unitResponseType);
  for (const [kind, fields] of Object.entries(before.nativeClocks).filter(([key]) => key !== 'version')) {
    for (const [field, clock] of Object.entries(fields)) {
      assert.ok(after.nativeClocks[kind][field] >= clock, kind + '.' + field + ' capture clock cannot regress');
    }
  }
}

async function checkLayout(page, width) {
  const controls = ['iframe.unitHost', '[data-cy="unit-screenheader"]', '.toolbar-header .menu-button',
    navigation('forward'), navigation('backward')];
  for (const selector of controls) await page.locator(selector).waitFor();
  const geometry = await page.evaluate(selectors => ({
    viewport: innerWidth, scrollWidth: document.documentElement.scrollWidth,
    controls: selectors.map(selector => {
      const {x, y, width, height, right} = document.querySelector(selector).getBoundingClientRect();
      return {selector, x, y, width, height, right};
    })
  }), controls);
  assert.equal(geometry.viewport, width);
  assert.ok(geometry.scrollWidth <= width, 'Native player screen must fit horizontally.');
  for (const control of geometry.controls) {
    assert.ok(control.x >= -0.5 && control.right <= width + 0.5 && control.width > 0 && control.height > 0,
      JSON.stringify(control));
  }
  return geometry;
}

await withOwnedNativeParticipantBrowser({scenario: 'native-verona-' + configuration, seed,
  async run({browser, base, password, output}) {
    const cases = [];
    let passed = false;
    try {
      for (const {width, height, name, answer} of actors) {
        const page = await browser.newPage({viewport: {width, height}, locale: 'de-DE'});
        const errors = [], failedRequests = [], loginReplies = [];
        let authenticated = false;
        page.on('pageerror', error => errors.push(error.message));
        page.on('console', message => {
          if (message.type() === 'error') errors.push({message: message.text(), location: message.location()});
        });
        page.on('response', response => {
          const url = new URL(response.url());
          if (!authenticated && url.origin === base && ['/session/login', '/session/challenge', '/session'].includes(url.pathname)) {
            loginReplies.push([response.request().method(), url.pathname, response.status()]);
          }
          if (response.status() < 400) return;
          const path = new URL(response.url()).pathname.replace(/^\/file\/[^/]+\//u, '/file/owned/');
          const method = response.request().method(), status = response.status();
          const loginEndpoint = method === 'PUT' && status === 400 && response.url() === base + '/session/login';
          const request = loginEndpoint ? response.request().postDataJSON() : undefined;
          const beforeLogin = !authenticated;
          failedRequests.push((async () => {
            const reason = loginEndpoint ? await response.text() : null;
            let transition;
            if (beforeLogin && request?.name === name) {
              if (!request.password && reason === 'No Login for `' + name + '` with this password.') {
                transition = 'password-prompt';
              }
            }
            return {status, method, path, reason, transition};
          })().catch(() => ({status, method, path})));
        });
        try {
          const loadedPlayer = nativeBrowserReply(page, 'GET', path => path.startsWith('/file/') &&
            decodeURIComponent(path.split('/').at(-1)).toLowerCase() === fixture.playerSourcePath.toLowerCase(), 200);
          const own = await launchOwnedNativeParticipant(page, base, name, password, booklet);
          authenticated = true;
          const [first, second] = units;
          await position(page, own.id, 1);
          let frame = await playerReady(page, first);
          assert.equal(sha256(await (await loadedPlayer).body()), fixture.playerSha256);
          assert.equal(await page.evaluate(() => typeof globalThis.ngDevMode === 'object' && globalThis.ngDevMode !== null),
            development, 'The browser must execute the selected Angular build configuration.');
          const geometry = await checkLayout(page, width);
          const savedResponse = page.waitForResponse(response => {
            const request = response.request();
            if (request.method() !== 'PUT' || new URL(response.url()).pathname !== '/test/' + own.id + '/unit/' + first.alias + '/response') return false;
            const answers = responsePart(request.postDataJSON().dataParts);
            return answers.text_var1 === answer && answers.mc_var1 === '2';
          });
          void savedResponse.catch(() => {});
          await frame.locator('input:not([type])').first().fill(answer);
          const choice = frame.getByRole('radio', {name: 'Sekundar I', exact: true});
          await choice.press('Space');
          assert.equal(await choice.isChecked(), true);
          const saved = await savedResponse;
          assert.equal(saved.status(), 201);
          assert.equal(await saved.request().headerValue('authtoken'), own.token);
          const packet = saved.request().postDataJSON();
          assert.equal(packet.originalUnitId, first.id);
          // ABI 3.3 advertises a supported format and sends unitStateType.
          // Both native Controllers consume unitStateDataType on Verona 2
          // notifications and persist an empty type when that field is absent.
          assert.equal(packet.responseType, '');
          assert.ok(Number.isSafeInteger(packet.timeStamp) && packet.timeStamp > 0);
          const stored = await nativeUnit(base, own, first);
          assert.deepEqual(stored.dataParts, packet.dataParts);
          assert.equal(stored.unitResponseType, packet.responseType);
          assert.equal(stored.nativeClocks.partClocks.allResponses, packet.timeStamp);

          const verifyAnswer = async () => {
            await position(page, own.id, 1);
            frame = await playerReady(page, first);
            assert.equal(await frame.locator('input:not([type])').first().inputValue(), answer);
            assert.equal(await frame.getByRole('radio', {name: 'Sekundar I', exact: true}).isChecked(), true);
            checkPreservedResponse(stored, await nativeUnit(base, own, first));
          };
          await page.locator('.toolbar-header .menu-button').click();
          await Promise.all([page.waitForEvent('load'), page.locator('[data-cy="reloadPage"]').click()]);
          await verifyAnswer();
          await page.reload();
          await verifyAnswer();

          await page.locator(navigation('forward')).click();
          await position(page, own.id, 2);
          const nextFrame = await playerReady(page, second);
          assert.equal(await nextFrame.locator('input:not([type])').first().inputValue(), '');
          assert.equal(responsePart((await nativeUnit(base, own, second)).dataParts).text_var1 || '', '');
          await page.locator(navigation('backward')).click();
          await verifyAnswer();

          assert.equal(await page.getByRole('dialog', {name: /Fehler|Error/iu}).count(), 0);
          const requests = await Promise.all(failedRequests);
          // This fixture advertises participant protection. Only the empty password prompt
          // returns 400. The client must go directly to the challenge on password entry.
          assert.deepEqual(requests.map(request => request.transition), ['password-prompt'], JSON.stringify(requests));
          assert.deepEqual(loginReplies, [
            ['PUT', '/session/login', 400],
            ['POST', '/session/challenge', 200],
            ['PUT', '/session', 200]
          ]);
          // Chromium reports the expected prompt as a resource error. Any other failure remains fatal.
          const loginNotices = errors.filter(error => error.location?.url === base + '/session/login' &&
            error.message === 'Failed to load resource: the server responded with a status of 400 (Bad Request)');
          assert.ok(loginNotices.length <= requests.length);
          assert.deepEqual(errors.filter(error => !loginNotices.includes(error)), [], 'No Angular or ABI Player errors at ' + width + ' px.');
          await page.screenshot({path: join(output, 'restored-' + width + '.png')});
          cases.push({width, geometry, test: own.id, savedStatus: saved.status(), answer, responseType: packet.responseType,
            verifiedNativeLoginTransitions: ['password-prompt', 'proof-of-work'], loginReplies,
            storedClocks: stored.nativeClocks, sameOwnedTestAfterToolbarReloadBrowserReloadAndNavigation: true});
          console.log('PASS native ABI Angular ' + configuration + ' lifecycle at ' + width + ' px');
        } catch (error) {
          await page.screenshot({path: join(output, 'failed-' + width + '.png')}).catch(() => {});
          console.error('ABI browser diagnostics at ' + width + ' px:', {configuration, errors, failedRequests: await Promise.all(failedRequests)});
          throw error;
        } finally {
          await page.context().close();
        }
      }
      passed = true;
    } finally {
      await writeFile(join(output, 'result.json'), JSON.stringify({passed, browser: browser.version(), indexSha256,
        configuration, frontendRoot: root, playerSha256: fixture.playerSha256, definitionSha256: fixture.definitionSha256, cases}, null, 2) + '\n');
    }
  }
});
