import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile, writeFile} from 'node:fs/promises';
import {basename, join} from 'node:path';
import {brotliDecompressSync} from 'node:zlib';
import {readNativeSmokeResponse} from './native-monitor-smoke-io.mjs';
import {launchOwnedNativeParticipant, nativeBrowserReply, nativeFixtureXml as xml,
  withOwnedNativeParticipantBrowser} from './native-participant-browser-fixture.mjs';

const release = new Map([
  ['--api-2', {api: '2.1.0', major: '2', part: 'all', responseType: '', resourceName: 'verona-simple-player-1.0'}],
  ['--api-3', {api: '3.0.0', major: '3', part: 'all', responseType: 'iqb-simple-player@1.0.0'}],
  ['--api-4', {api: '4.0', major: '4', part: 'answers', responseType: 'iqb-simple-player@2.0.0'}],
  ['--api-5', {api: '5.2', major: '5', part: 'answers', responseType: 'iqb-standard@1.0'}],
  ['--api-6', {api: '6.0', major: '6', part: 'answers', responseType: 'iqb-standard@1.3'}]
]).get(process.argv[2]);
assert.ok(release && process.argv.length === 3, 'Expected one of --api-2 through --api-6.');
const {api, major, part, responseType} = release;
const legacyUnitNavigation = major === '2';
const legacyParts = part === 'all';
const fixturePath = file => new URL('../test-fixtures/original-testcenter/' + file, import.meta.url);
const corpus = JSON.parse(await readFile(fixturePath('corpus.json'), 'utf8'));
const fixture = [...corpus.veronaSimplePlayerPackages, corpus.currentOriginalAdaptivePackage.player]
  .find(asset => asset.playerApiVersion === api);
assert.ok(fixture, 'Expected the pinned official Simple Player.');
const sha256 = value => createHash('sha256').update(value).digest('hex');
const player = brotliDecompressSync(Buffer.from(await readFile(fixturePath(fixture.fixture), 'utf8'), 'base64'));
assert.equal(sha256(player), fixture.sha256);
// The API 2 .html module ID includes the release digits and cannot be reached
// through Source FileID normalization. Use its exact bytes as the scoped
// ordinary Resource named by the authored Unit's normalized player reference.
const playerFile = release.resourceName ?? basename(fixture.sourcePath);
const definitionType = fixture.playerKey.replace('@', '-');
const scope = {tenantKey: 'owned-simple-player', workspaceKey: 'owned'};
const booklet = 'BOOKLET.OFFICIAL.VERONA-' + major;
const first = 'UNIT.OFFICIAL.VERONA-' + major + '.1';
const second = 'UNIT.OFFICIAL.VERONA-' + major + '.2';
const user = 'student-official-simple-' + major;
const writer = 'owned-simple-player-writer';
const workspaceLabel = 'Official Simple Player';
const firstFile = 'Unit1.xml';
const input = 'answer-' + major;
const answer = 'Restored by the Verona ' + major + ' host';
const firstLegend = 'Official Verona ' + major + ' first unit';
const secondLegend = 'Official Verona ' + major + ' second unit';
const pageTwoLegend = 'Official Verona ' + major + ' restored page';
const fieldset = (title, name) => '<fieldset><legend>' + title + '</legend><label>Protocol answer ' +
  '<input name="' + name + '" /></label></fieldset>';
const shortenedDefinition = fieldset(firstLegend, input);
const firstDefinition = shortenedDefinition + '<fieldset><legend>' + pageTwoLegend + '</legend>' +
  '<p>Authored page that can be removed by a later upload.</p></fieldset>';
const unitXml = (name, title, definition) => xml('Unit', 'unit-xml/17.6',
  '<Metadata><Id>' + name + '</Id><Label>' + title + '</Label></Metadata>' +
  '<Definition player="' + fixture.playerKey + '" type="' + (fixture.unitDefinitionType ?? definitionType) + '"><![CDATA[' +
  definition + ']]></Definition>');

async function seed({services, password}) {
  await services.platform.createTenant({tenantKey: scope.tenantKey, displayName: workspaceLabel});
  await services.platform.createWorkspace({...scope, displayName: workspaceLabel});
  const {adminUser} = await services.adminAuth.bootstrapAdminUser({username: writer, password});
  const {adminSession} = await services.adminAuth.signIn({username: writer, password});
  await services.adminDirectory.assignAdminRole({...scope, sessionToken: adminSession.token, adminUserId: adminUser.adminUserId,
    role: 'workspace_admin', accessMode: 'read_write'});
  const upload = async (fileName, sourceDocument, mediaType = 'application/xml') => {
    const result = await services.contentIntake.uploadWorkspaceFile({...scope, fileName, sourceDocument, mediaType});
    assert.equal(result.sourcePackage.status, 'accepted', JSON.stringify(result.importJob?.diagnostics));
    if (result.importJob) {
      assert.equal(result.importJob.status, 'completed', JSON.stringify(result.importJob.diagnostics));
      assert.ok(!result.importJob.diagnostics.some(diagnostic => diagnostic.severity === 'error'));
    }
    return result;
  };
  await upload(playerFile, player.toString('utf8'), release.resourceName ? 'application/octet-stream' : 'text/html');
  await upload(firstFile, unitXml(first, firstLegend, firstDefinition));
  await upload('Unit2.xml', unitXml(second, secondLegend, fieldset(secondLegend, 'second-' + major)));
  const published = await upload('Booklet.xml', xml('Booklet', 'testcenter-booklet-xml/18.0',
    '<Metadata><Id>' + booklet + '</Id><Label>Official Verona ' + major + ' Player</Label></Metadata>' +
    '<BookletConfig><Config key="paging_mode">separate</Config><Config key="restore_current_page_on_return">ON</Config>' +
    '<Config key="unit_responses_buffer_time">250</Config>' +
    (major === '6' ? '<Config key="toolbar_show_reload_button">TRUE</Config>' : '') +
    '</BookletConfig><Units>' +
    '<Unit id="' + first + '" label="Protocol first unit"/><Unit id="' + second + '" label="Protocol second unit"/></Units>'));
  assert.equal(published.workspaceAvailability.status, 'available');
  await services.workspaceAdminRead.importParticipantRoster({...scope, rosterText: xml('Testtakers',
    'testcenter-testtaker-xml/18.0', '<Metadata/><Group id="OFFICIAL.SIMPLE" label="Official Simple Player">' +
    '<Login name="' + user + '" pw="' + password + '" mode="run-hot-return"><Booklet>' +
    booklet + '</Booklet></Login></Group>')});
}

async function replaceFirstUnit(base, password) {
  const login = await readNativeSmokeResponse(base + '/session/admin', {method: 'PUT',
    headers: {'Content-Type': 'application/json'}, body: JSON.stringify({name: writer, password})});
  assert.equal(login.status, 200);
  const identity = JSON.parse(login.text);
  assert.equal(identity.loginName, writer);
  assert.equal(identity.claims.workspaceAdmin.length, 1);
  const [workspace] = identity.claims.workspaceAdmin;
  assert.equal(workspace.label, workspaceLabel);
  assert.equal(workspace.flags.mode, 'RW');
  assert.match(String(workspace.id), /^[1-9][0-9]*$/u);
  const body = new FormData();
  body.append('fileforvo[]', new Blob([unitXml(first, firstLegend, shortenedDefinition)],
    {type: 'application/xml'}), firstFile);
  const replacement = await readNativeSmokeResponse(base + '/workspace/' + workspace.id + '/file',
    {method: 'POST', headers: {AuthToken: identity.token}, body});
  assert.equal(replacement.status, 201, replacement.text);
  const report = JSON.parse(replacement.text);
  assert.ok(Object.hasOwn(report, firstFile));
  return replacement.status;
}

function answerFrom(parts) {
  const data = JSON.parse(parts[part] ?? 'null');
  if (legacyParts) return data?.answers?.[input];
  if (major === '4') return data?.[input];
  return data?.find(item => item.id === input)?.value;
}

await withOwnedNativeParticipantBrowser({scenario: 'native-simple-api-' + major, seed,
  async run({browser, base, password, output}) {
    const page = await browser.newPage({viewport: {width: 1280, height: 960}, locale: 'de-DE'});
    const errors = [];
    const proof = {};
    let failure;
    page.on('pageerror', error => errors.push(error.stack ?? error.message));
    try {
      await page.addInitScript(() => {
        if (window !== window.top) return;
        // On a cross-process srcdoc reload, Playwright can install a frame
        // init script after the Unit is already visible. Install the passive
        // listener before the player's first script in this test document.
        // Keep the served resource, sandbox and all messages untouched.
        const observeStart = () => {
          window.ownedSimpleStart = [];
          window.addEventListener('message', event => {
            if (event.source !== window.parent || event.data?.type !== 'vopStartCommand') return;
            const {playerConfig, playerState, unitState} = event.data;
            window.ownedSimpleStart.push({trusted: event.isTrusted, configPage: playerConfig?.startPage ?? null,
              legacyPage: playerState?.currentPage ?? null, partKeys: Object.keys(unitState?.dataParts ?? {}),
              allValueType: typeof unitState?.dataParts?.all});
            if (event.isTrusted) document.documentElement.setAttribute('data-owned-simple-start-observed', '');
          });
          document.currentScript.remove();
        };
        const setAttribute = HTMLIFrameElement.prototype.setAttribute;
        HTMLIFrameElement.prototype.setAttribute = function (key, value) {
          if (key === 'srcdoc' && this.classList.contains('unitHost')) {
            const listener = '<script>(' + observeStart.toString() + ')();</script>';
            value = value.replace('<head>', () => '<head>' + listener);
          }
          return setAttribute.call(this, key, value);
        };
        window.ownedSimpleMessages = [];
        window.ownedSimpleReadyFrames = new WeakMap();
        window.addEventListener('message', event => {
          const frame = document.querySelector('iframe.unitHost');
          if (!frame || event.source !== frame.contentWindow) return;
          const {type, apiVersion, metadata, target, targetRelative} = event.data ?? {};
          if (type === 'vopReadyNotification' || type === 'vopUnitNavigationRequestedNotification') {
            const observation = {type, version: apiVersion || metadata?.specVersion,
              target: target || targetRelative, trusted: event.isTrusted};
            window.ownedSimpleMessages.push(observation);
            if (type === 'vopReadyNotification' && event.isTrusted) {
              window.ownedSimpleReadyFrames.set(frame, observation);
            }
          }
        });
      });
      const asset = nativeBrowserReply(page, 'GET', path => path.startsWith('/file/') &&
        decodeURIComponent(path.split('/').at(-1)).toLowerCase() === playerFile.toLowerCase(), 200);
      const actor = await launchOwnedNativeParticipant(page, base, user, password, booklet);
      const served = await asset;
      proof.playerSha256 = sha256(await served.body());
      assert.equal(proof.playerSha256, fixture.sha256);
      proof.playerMediaType = await served.headerValue('content-type');
      const testPath = '/test/' + actor.id;
      const unitPath = testPath + '/unit/' + first;
      const readUnit = async (definition = firstDefinition) => {
        const reply = await readNativeSmokeResponse(base + unitPath + '/alias/' + first, {headers: {
          AuthToken: actor.token, 'X-Native-Unit-Protocol': '1'
        }});
        assert.equal(reply.status, 200);
        const state = JSON.parse(reply.text);
        assert.equal(state.definition, definition);
        assert.equal(state.definitionType, definitionType);
        assert.equal(state.nativeClocks.version, 1);
        return state;
      };
      const frame = page.frameLocator('iframe.unitHost');
      const answerInput = frame.locator('input[name="' + input + '"]');
      const currentStart = async () => {
        const starts = await frame.locator('html[data-owned-simple-start-observed]').evaluate(() => window.ownedSimpleStart);
        assert.equal(starts.length, 1);
        assert.equal(starts[0].trusted, true);
        return starts[0];
      };
      const awaitUnit = async (index, legend) => {
        await page.waitForURL(url => url.pathname === '/app/native-test/' + actor.id + '/u/' + index);
        await frame.getByText(legend, {exact: true}).waitFor({state: 'attached'});
        const event = await page.waitForFunction(() => window.ownedSimpleReadyFrames.get(
          document.querySelector('iframe.unitHost')));
        const ready = await event.jsonValue();
        assert.equal(ready.version, api);
        return ready;
      };
      const pageReceipt = number => {
        const paged = page.waitForResponse(response => {
          const request = response.request();
          return request.method() === 'PATCH' && new URL(response.url()).pathname === unitPath + '/state' &&
            request.postDataJSON().newState.some(entry => entry.key === 'CURRENT_PAGE_NR' && entry.content === number);
        });
        void paged.catch(() => {});
        return paged;
      };
      const nextPage = async () => {
        const paged = pageReceipt('2');
        // Verona 5 and 6 delegate separate-mode page navigation to the host toolbar.
        const forward = Number(major) >= 5 ? page.locator('button[data-cy="page-navigation-forward"]:enabled') :
          frame.locator('button#next-page:enabled');
        await forward.waitFor({state: 'visible'});
        await forward.press('Enter');
        await frame.getByText(pageTwoLegend, {exact: true}).waitFor();
        assert.equal((await paged).status(), 200);
      };
      proof.ready = await awaitUnit(1, firstLegend);
      proof.starts = {initial: await currentStart()};
      assert.equal(await frame.getByText(firstLegend, {exact: true}).isVisible(), true);
      const savedValue = value => {
        const reply = page.waitForResponse(response => {
          const request = response.request();
          return request.method() === 'PUT' && new URL(response.url()).pathname === unitPath + '/response' &&
            answerFrom(request.postDataJSON().dataParts) === value;
        }, {timeout: 12_000});
        void reply.catch(() => {});
        return reply;
      };
      // Start from a confirmed edit. A delayed initial report must not
      // accidentally include a subsequent edit without a keyup.
      const typed = savedValue('A');
      await answerInput.pressSequentially('A');
      assert.equal((await typed).status(), 201);
      await answerInput.evaluate(field => {
        window.ownedEdits = [];
        for (const type of ['input', 'change', 'blur', 'keyup']) {
          field.addEventListener(type, event => window.ownedEdits.push([type, event.isTrusted]));
        }
      });
      const inserted = savedValue('AΩ');
      await page.keyboard.insertText('Ω');
      assert.equal(await answerInput.inputValue(), 'AΩ');
      assert.equal((await inserted).status(), 201);
      assert.equal(answerFrom((await readUnit()).dataParts), 'AΩ');
      proof.inserted = await answerInput.evaluate(field => ({
        focused: document.activeElement === field, events: window.ownedEdits
      }));
      assert.deepEqual(proof.inserted, {focused: true, events: [['input', true]]});
      console.log('PASS official native Simple Player Verona ' + api + ' inserted text without keyup or blur');

      // Record the real reload handshake without adding a wait between the edit
      // and the browser command. Only the outgoing page can see both messages.
      if (major === '6') {
        await page.waitForFunction(() => !!navigator.serviceWorker.controller);
        await page.evaluate(() => {
          const notices = [];
          navigator.serviceWorker.addEventListener('message', event => {
            if (event.source === navigator.serviceWorker.controller &&
                event.data?.type === 'testcenter-prepare-native-reload-v1') notices.push('reload');
          });
          window.addEventListener('message', event => {
            if (event.source === document.querySelector('iframe.unitHost')?.contentWindow &&
                event.data?.type === 'tcSimpleInputFlushed') notices.push('reported');
          });
          window.addEventListener('pagehide', () => sessionStorage.setItem('test-reload', notices.join(',')),
            {once: true});
        });
      }
      // Reload with focus still in the input, without a menu click or blur.
      await page.keyboard.insertText('β');
      await page.reload();
      await awaitUnit(1, firstLegend);
      proof.immediateReload = {displayed: await answerInput.inputValue(),
        stored: answerFrom((await readUnit()).dataParts)};
      assert.deepEqual(proof.immediateReload, {displayed: 'AΩβ', stored: 'AΩβ'});
      if (major === '6') {
        assert.equal(await page.evaluate(() => sessionStorage.getItem('test-reload')), 'reload,reported');
      }
      console.log('PASS official native Simple Player Verona ' + api + ' focused edit survives immediate browser reload');

      if (major === '6') {
        await page.waitForFunction(() => !!navigator.serviceWorker.controller);
        const fixture = await page.evaluate(async () => {
          const names = (await caches.keys()).filter(name => name.startsWith('testcenter-rewrite-app-shell-'));
          if (names.length !== 1) throw Error('Expected the active application cache in this fresh context.');
          const styles = document.querySelector('link[rel=stylesheet][href^=styles]').href;
          const cache = await caches.open(names[0]);
          const original = await (await cache.match(styles)).text();
          const stale = original + '\n:root {--tc-test-sentinel: stale}';
          await cache.put(styles, new Response(stale, {headers: {'Content-Type':'text/css'}}));
          if (await (await cache.match(styles)).text() !== stale) throw Error('Stale stylesheet fixture failed.');
          const independent = new URL('independent.txt',document.baseURI).href;
          await (await caches.open('test-independent')).put(independent,new Response('untouched'));
          return {name:names[0],styles,independent};
        });
        await answerInput.focus();
        await answerInput.press('End');
        const receipt = savedValue('AΩβλ');
        await page.keyboard.insertText('λ');
        await page.locator('[data-cy=toolbar-right] button.menu-button').click();
        const reload = page.waitForEvent('framenavigated', {predicate: target => target === page.mainFrame()});
        await page.locator('[data-cy=reloadPage]').click();
        await reload;
        await awaitUnit(1, firstLegend);
        assert.equal((await receipt).status(), 201);
        const fresh = await page.evaluate(async ({name,styles,independent}) => ({
          marker:getComputedStyle(document.documentElement).getPropertyValue('--tc-test-sentinel'),
          stale:(await (await (await caches.open(name)).match(styles)).text()).includes('--tc-test-sentinel'),
          independent:await (await (await caches.open('test-independent')).match(independent)).text()
        }), fixture);
        assert.deepEqual(fresh,{marker:'',stale:false,independent:'untouched'});
        assert.equal(await answerInput.inputValue(), 'AΩβλ');
        assert.equal(answerFrom((await readUnit()).dataParts), 'AΩβλ');
        proof.menuReload = fresh;
        console.log('PASS Neu laden refreshes the shell, preserves independent caches and restores the last edit');
      }

      await answerInput.selectText();
      const pending = savedValue(answer);
      await answerInput.pressSequentially(answer);
      const saved = await pending;
      assert.equal(saved.status(), 201);
      assert.equal(await saved.request().headerValue('authtoken'), actor.token);
      const packet = saved.request().postDataJSON();
      assert.equal(packet.originalUnitId, first);
      assert.equal(packet.responseType, responseType);
      assert.ok(Number.isSafeInteger(packet.timeStamp) && packet.timeStamp > 0);
      const before = await readUnit();
      assert.deepEqual(before.dataParts, packet.dataParts);
      assert.equal(before.unitResponseType, responseType);
      assert.equal(before.nativeClocks.partClocks[part], packet.timeStamp);
      proof.saved = {status: saved.status(), responseType, part, partClock: packet.timeStamp, answer: answerFrom(before.dataParts)};

      if (legacyParts) {
        await nextPage();
        const stored = await readUnit();
        assert.equal(stored.state.CURRENT_PAGE_NR, '2');
        proof.pageTwo = {number: stored.state.CURRENT_PAGE_NR, index: stored.state.CURRENT_PAGE_ID};
      }

      await frame.locator('#next-unit').click();
      await awaitUnit(2, secondLegend);
      const departed = await readUnit();
      proof.pageBeforeReturn = {id: departed.state.CURRENT_PAGE_NR, index: departed.state.CURRENT_PAGE_ID};
      assert.equal(proof.pageBeforeReturn.id, legacyParts ? '2' : '1');
      await frame.locator('#prev-unit').click();
      await awaitUnit(1, firstLegend);
      proof.starts.returned = await currentStart();
      proof.navigation = await page.evaluate(() => window.ownedSimpleMessages.filter(message =>
        message.type === 'vopUnitNavigationRequestedNotification'));
      assert.deepEqual(proof.navigation.map(({target, trusted}) => [target, trusted]),
        [[legacyUnitNavigation ? '#next' : 'next', true], [legacyUnitNavigation ? '#previous' : 'previous', true]]);
      const observeRestored = async () => ({answer: await answerInput.inputValue(),
        ...(legacyParts ? {pageTwoVisible: await frame.getByText(pageTwoLegend, {exact: true}).isVisible()} : {})});
      proof.returned = await observeRestored();
      await page.reload();
      await awaitUnit(1, firstLegend);
      proof.starts.reloaded = await currentStart();
      proof.reloaded = await observeRestored();
      const after = await readUnit();
      proof.storedAfterReload = {answer: answerFrom(after.dataParts), responseType: after.unitResponseType,
        partClock: after.nativeClocks.partClocks[part], pageNumber: after.state.CURRENT_PAGE_NR};
      const expected = {answer, ...(legacyParts ? {pageTwoVisible: true} : {})};
      assert.deepEqual([proof.returned, proof.reloaded], [expected, expected]);
      assert.deepEqual(after.dataParts, before.dataParts);
      assert.equal(after.unitResponseType, responseType);
      assert.equal(after.nativeClocks.partClocks[part], packet.timeStamp);
      assert.deepEqual(errors, []);
      await page.screenshot({path: join(output, 'restored-simple.png')});

      if (!legacyParts) {
        await nextPage();
        await frame.locator('#next-unit').click();
        await awaitUnit(2, secondLegend);
        await frame.locator('#prev-unit').click();
        await awaitUnit(1, firstLegend);
        for (const transition of ['returnedPageTwo', 'reloadedPageTwo']) {
          if (transition === 'reloadedPageTwo') {
            await page.reload();
            await awaitUnit(1, firstLegend);
          }
          proof.starts[transition] = await currentStart();
          assert.equal(proof.starts[transition].configPage, '2');
          await frame.getByText(pageTwoLegend, {exact: true}).waitFor();
          assert.equal(await answerInput.inputValue(), answer);
          const current = await readUnit();
          assert.equal(current.state.CURRENT_PAGE_NR, '2');
          assert.deepEqual(current.dataParts, before.dataParts);
          assert.equal(current.nativeClocks.partClocks[part], packet.timeStamp);
        }
      }
      if (Number(major) >= 5) {
        // Issue both host commands in one browser task. Waiting for the
        // player's page report here would hide a premature iframe removal.
        proof.rapidSwitch = [];
        for (const [direction, number, legend] of [
          ['backward', '1', firstLegend], ['forward', '2', pageTwoLegend]
        ]) {
          const change = '[data-cy="page-navigation-' + direction + '"]';
          const advance = '[data-cy="unit-navigation-forward"]';
          for (const selector of [change, advance]) await page.locator(selector + ':enabled').waitFor();
          const paged = pageReceipt(number);
          await page.evaluate(([change, advance]) => {
            document.querySelector(change).click();
            document.querySelector(advance).click();
          }, [change, advance]);
          await awaitUnit(2, secondLegend);
          await frame.locator('#prev-unit').click();
          await awaitUnit(1, firstLegend);
          const start = await currentStart();
          assert.equal(start.configPage, number);
          await frame.getByText(legend, {exact: true}).waitFor();
          assert.equal(await answerInput.inputValue(), answer);
          assert.equal((await paged).status(), 200);
          assert.equal((await readUnit()).state.CURRENT_PAGE_NR, number);
          proof.rapidSwitch.push(start.configPage);
        }
        assert.deepEqual(proof.rapidSwitch, ['1', '2']);
        await page.reload();
        await awaitUnit(1, firstLegend);
        proof.starts.reloadedAfterRapidSwitch = await currentStart();
        assert.equal(proof.starts.reloadedAfterRapidSwitch.configPage, '2');
        await frame.getByText(pageTwoLegend, {exact: true}).waitFor();
        assert.equal(await answerInput.inputValue(), answer);
        const current = await readUnit();
        assert.deepEqual(current.dataParts, before.dataParts);
        assert.equal(current.nativeClocks.partClocks[part], packet.timeStamp);
        console.log('PASS official native Simple Player Verona ' + api + ' rapid page and Unit switches');
        proof.rapidReload = [];
        for (const [direction, number, legend] of [
          ['backward', '1', firstLegend], ['forward', '2', pageTwoLegend]
        ]) {
          const button = page.locator('[data-cy="page-navigation-' + direction + '"]');
          await button.click();
          await page.locator('[data-cy="page-navigation-' + direction + '"]:disabled').waitFor();
          // Reload as soon as the participant sees the new navigation state,
          // without waiting for a network receipt or a player debounce timer.
          await page.reload();
          await awaitUnit(1, firstLegend);
          const start = await currentStart();
          assert.equal(start.configPage, number);
          await frame.getByText(legend, {exact: true}).waitFor();
          assert.equal(await answerInput.inputValue(), answer);
          proof.rapidReload.push(start.configPage);
        }
        assert.deepEqual(proof.rapidReload, ['1', '2']);
        console.log('PASS official native Simple Player Verona ' + api + ' immediate reload after paging');
      }
      const beforeReplacement = await readUnit();
      assert.equal(beforeReplacement.state.CURRENT_PAGE_NR, '2');
      assert.equal(beforeReplacement.state.PAGE_COUNT, '2');
      proof.stalePage = {savedPage: beforeReplacement.state.CURRENT_PAGE_NR,
        oldDefinitionSha256: sha256(beforeReplacement.definition), uploadStatus: await replaceFirstUnit(base, password)};
      const replacement = await readUnit(shortenedDefinition);
      assert.equal(replacement.state.CURRENT_PAGE_NR, '2');
      assert.deepEqual(replacement.dataParts, before.dataParts);
      assert.equal(replacement.unitResponseType, responseType);
      assert.equal(replacement.nativeClocks.partClocks[part], packet.timeStamp);
      proof.stalePage.newDefinitionSha256 = sha256(replacement.definition);
      await page.reload();
      await awaitUnit(1, firstLegend);
      proof.stalePage.start = await currentStart();
      assert.equal(proof.stalePage.start.configPage, '2');
      await frame.getByText(firstLegend, {exact: true}).waitFor();
      assert.equal(await frame.getByText(pageTwoLegend, {exact: true}).count(), 0);
      assert.equal(await answerInput.inputValue(), answer);
      const restored = await readUnit(shortenedDefinition);
      assert.deepEqual(restored.dataParts, before.dataParts);
      assert.equal(restored.unitResponseType, responseType);
      assert.equal(restored.nativeClocks.partClocks[part], packet.timeStamp);
      assert.deepEqual(errors, []);
      proof.stalePage.openedPage = '1';
      proof.stalePage.answer = answerFrom(restored.dataParts);
      proof.stalePage.responseType = restored.unitResponseType;
      proof.stalePage.partClock = restored.nativeClocks.partClocks[part];
      await page.screenshot({path: join(output, 'shortened-simple.png')});
      console.log('PASS official native Simple Player Verona ' + api + ' save, Unit navigation, reload and replaced Unit');
    } catch (error) {
      failure = {message: String(error), dialog: await page.locator('mat-dialog-container').allTextContents()};
      await page.screenshot({path: join(output, 'failed-simple.png')}).catch(() => {});
      throw error;
    } finally {
      await page.context().close();
      await writeFile(join(output, 'result.json'), JSON.stringify({passed: !failure, browser: browser.version(),
        api, playerOriginalFilename: fixture.sourcePath, publishedPlayerResource: playerFile,
        startObserver: 'passive listener in the test iframe',
        fixtureSha256: fixture.sha256, proof, failure, errors}, null, 2) + '\n');
    }
  }
});
