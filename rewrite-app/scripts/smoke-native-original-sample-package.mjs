import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile, writeFile} from 'node:fs/promises';
import {basename, join} from 'node:path';
import {brotliDecompressSync} from 'node:zlib';
import {launchOwnedNativeParticipant, nativeBrowserReply, nativeFixtureXml as xml, withOwnedNativeParticipantBrowser} from './native-participant-browser-fixture.mjs';
import {waitForOriginalSampleResource} from './original-sample-readiness.mjs';

const fixture = file => new URL('../test-fixtures/original-testcenter/' + file, import.meta.url);
const {currentOriginalSamplePackage: source} = JSON.parse(await readFile(fixture('corpus.json'), 'utf8'));
const originalCommit = 'eedae41840cbe90e5547c0211da818bdf620f5aa';
const originalUnitHashes = new Map([
  ['sampledata/Unit.xml', '672563543f1a9ec153161393baf8b152135f6f270af85328876953e7ced0178b'],
  ['sampledata/Unit2.xml', '6c16e655a4520480866c9e0a697e1d4d9834ac2a606be54cbe59fda4802315f1']
]);
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const booklet = source.booklet.bookletKey;
const [unitName, , alias] = source.booklet.unitKeys;
const tenantKey = 'owned-original-sample';
const workspaceKey = 'sample';
const user = 'owned-sample-participant';
const answer = 'Owned original external HTML answer Ω';
const memberPath = '/Resource/sample_resource_package/file.text';
const memberText = 'This content was fetched dynamically by the player via directDownloadUrl from resource-package "sample_resource_package".\n';
const requiredField = 'input[name="required-text-field"]';
const redact = value => String(value).replace(/\/file\/[^/\s]+/g, '/file/[redacted]');

async function readSource(asset) {
  const raw = await readFile(fixture(asset.fixture));
  const decoded = asset.encoding ? Buffer.from(raw.toString('utf8').trim(), 'base64') : raw;
  const bytes = asset.encoding === 'brotli-base64' ? brotliDecompressSync(decoded) : decoded;
  assert.equal(hash(bytes), asset.sha256, asset.fixture);
  const originalHash = originalUnitHashes.get(asset.sourcePath);
  if (!originalHash) return bytes;
  // The pinned Original changed only the schema declaration in these two Units.
  const original = Buffer.from(bytes.toString('utf8').replace('unit-xml/17.4"', 'unit-xml/17.6"'));
  assert.equal(hash(original), originalHash, asset.sourcePath);
  return original;
}

async function seed({services, password}) {
  await services.platform.createTenant({tenantKey, displayName: 'Owned Original Sample'});
  await services.platform.createWorkspace({tenantKey, workspaceKey, displayName: 'Sample'});
  const put = (fileName, sourceDocument, mediaType = 'application/xml') =>
    services.contentIntake.uploadWorkspaceFile({tenantKey, workspaceKey, fileName, sourceDocument, mediaType});
  const dependencies = [
    [source.definition, 'text/html'],
    [source.player, 'text/html'],
    [source.codingScheme, 'application/json'],
    [source.resourcePackage, 'application/zip'],
    ...source.units.map(unit => [unit, 'application/xml'])
  ];
  for (const [asset, mediaType] of dependencies) {
    const bytes = await readSource(asset);
    const document = mediaType === 'application/zip' || mediaType === 'application/json' ?
      'data:' + mediaType + ';base64,' + bytes.toString('base64') : bytes.toString('utf8');
    await put(basename(asset.sourcePath), document, mediaType);
  }
  const published = await put(basename(source.booklet.sourcePath), (await readSource(source.booklet)).toString('utf8'));
  assert.equal(published.workspaceAvailability.status, 'available');
  await put('Testtakers.xml', xml('Testtakers', 'testcenter-testtaker-xml/18.0',
    '<Metadata/><Group id="OWNED.SAMPLE" label="Owned Sample">' +
    '<Login name="' + user + '" pw="' + password + '" mode="run-hot-return">' +
    '<Booklet>' + booklet + '</Booklet></Login></Group>'));
}

function resourceOn(page) {
  return nativeBrowserReply(page, 'GET', path => path.startsWith('/file/') && path.endsWith(memberPath));
}

async function expectMember(reply, page, workspaceNumber, base) {
  const url = new URL(reply.url());
  const parts = url.pathname.split('/');
  assert.equal(url.origin, base);
  assert.equal(parts[3], 'ws_' + workspaceNumber);
  assert.equal(reply.status(), 200);
  assert.equal(reply.request().resourceType(), 'fetch');
  assert.equal(reply.request().frame().parentFrame(), page.mainFrame());
  assert.equal(await reply.request().headerValue('authtoken'), null);
  assert.equal(await reply.request().headerValue('authorization'), null);
  const bytes = await reply.body();
  assert.deepEqual(bytes, Buffer.from(memberText));

  const invalid = new URL(url);
  parts[2] = 'invalid-test-resource-key';
  invalid.pathname = parts.join('/');
  const denied = await fetch(invalid, {signal: AbortSignal.timeout(10000)});
  assert.equal(denied.status, 403);
  assert.ok(!(await denied.text()).includes(memberText.trim()), 'Invalid credential cannot disclose the resource.');
  return {status:reply.status(), bytes:bytes.length, sha256:hash(bytes), deniedStatus:denied.status};
}

function answers(unit) {
  return JSON.parse(unit.dataParts?.answers ?? '[]');
}

// Simple 6.0.5 observes the original inputs. Replacing them on a fast
// resource response can leave the visible fields marked NOT_REACHED.
async function checkVisibleFields(frame, stored) {
  const expected = ['text-field','number-field','date-field','email-field','range-field',
    'radio-group','check-box','select-box'];
  const visible = await frame.locator('input,select').evaluateAll((fields, names) =>
    [...new Set(fields.filter(field => {
      const box = field.getBoundingClientRect();
      return names.includes(field.name) && box.width && box.height && box.top < innerHeight &&
        box.left < innerWidth && box.right > 0 && box.bottom > 0;
    }).map(field => field.name))], expected);
  assert.deepEqual(visible.sort(), expected.sort());
  for (const id of expected) {
    assert.equal(stored.find(item => item.id === id)?.status, 'DISPLAYED', id);
  }
  assert.equal(stored.find(item => item.id === 'required-text-field')?.status, 'VALUE_CHANGED');
  return visible;
}

const result = {
  sourceCommit: originalCommit,
  corpusCommit: source.sourceCommit,
  sourceFiles: [source.booklet, ...source.units, source.definition, source.codingScheme, source.player, source.resourcePackage]
    .map(({sourcePath, sha256}) => ({sourcePath, sha256:originalUnitHashes.get(sourcePath) ?? sha256})),
  phases: {},
  wire: [],
  browserErrors: []
};

function observe(page, phase) {
  const record = (request, outcome) => {
    const path = new URL(request.url()).pathname;
    if (/^\/(?:session|test|file)(?:\/|$)/.test(path)) {
      result.wire.push({phase, method:request.method(), path:redact(path), ...outcome});
    }
  };
  page.on('response', reply => record(reply.request(), {status:reply.status()}));
  page.on('requestfailed', request => record(request, {failure:request.failure()?.errorText}));
  page.on('pageerror', error => result.browserErrors.push(redact(error)));
}

async function describeFailure(page, output, phase, error) {
  result.failure = {
    phase,
    error:redact(error),
    path:redact(new URL(page.url()).pathname),
    iframeCount:await page.locator('iframe.unitHost').count().catch(() => undefined),
    text:redact(await page.locator('body').innerText({timeout:3000}).catch(() => '')).slice(0,1000)
  };
  await page.screenshot({path:join(output, phase + '-failure.png'), timeout:3000}).catch(() => {});
}

await withOwnedNativeParticipantBrowser({scenario:'native-original-sample-package', seed,
  async run({browser, base, password, output, read}) {
    result.browser = browser.version();
    const context = await browser.newContext({viewport:{width:1280, height:900}});
    const page = await context.newPage();
    observe(page, 'initial');
    try {
      const loaded = resourceOn(page);
      const entry = await launchOwnedNativeParticipant(page, base, user, password, booklet);
      const {workspaceId} = await read('/test/' + entry.id, entry.token);
      await page.waitForURL(/\/app\/native-test\/[1-9]\d*\/u\/1$/);
      const player = page.locator('iframe.unitHost');
      const permissions = (await player.getAttribute('sandbox')).split(/\s+/);
      assert.ok(permissions.includes('allow-scripts') && !permissions.includes('allow-same-origin'));
      const frame = page.frameLocator('iframe.unitHost');
      result.phases.resource = await expectMember(await loaded, page, workspaceId, base);
      await waitForOriginalSampleResource(frame, memberText);
      await frame.locator('[data-cy="legend-about"]').waitFor();
      const longContent = frame.locator('[data-cy="legend-longContent"]');
      await longContent.filter({hasText:'Long Content and Form Elements'}).waitFor();
      const unitPath = '/test/' + entry.id + '/unit/' + unitName;
      assert.deepEqual(answers(await read(unitPath, entry.token)), []);
      const field = frame.locator(requiredField);
      const saved = nativeBrowserReply(page, 'PUT', unitPath + '/response', 201);
      await field.fill(answer);
      await field.press('Tab');
      assert.ok(await (await saved).request().headerValue('authtoken') === entry.token, 'Only the current participant saves the answer.');
      const persisted = answers(await read(unitPath, entry.token));
      assert.ok(persisted.some(value => value.id === 'required-text-field' && value.value === answer));
      result.phases.visibleFields = await checkVisibleFields(frame, persisted);
      assert.ok(!answers(await read(unitPath + '/alias/' + alias, entry.token))
        .some(value => value.id === 'required-text-field' && value.value === answer), 'The authored alias cannot share the first appearance answer.');
      result.phases.save = {status:201, sameDefinitionAliasUnchanged:true};
      await page.screenshot({path:join(output, 'external-html-answered.png')});
      await context.close();

      const fresh = await browser.newContext({viewport:{width:390, height:844}});
      const resumedPage = await fresh.newPage();
      observe(resumedPage, 'resume');
      try {
        const reloadedResource = resourceOn(resumedPage);
        const resumed = await launchOwnedNativeParticipant(resumedPage, base, user, password, booklet);
        assert.equal(resumed.id, entry.id);
        assert.ok(resumed.token !== entry.token, 'Fresh browser requires a separate native credential.');
        await resumedPage.waitForURL(/\/app\/native-test\/[1-9]\d*\/u\/1$/);
        result.phases.freshResource = await expectMember(await reloadedResource, resumedPage, workspaceId, base);
        const resumedFrame = resumedPage.frameLocator('iframe.unitHost');
        await waitForOriginalSampleResource(resumedFrame, memberText);
        assert.equal(await resumedFrame.locator(requiredField).inputValue(), answer);
        assert.deepEqual(answers(await read(unitPath, resumed.token)), persisted);
        await resumedPage.screenshot({path:join(output, 'external-html-fresh-resume.png')});
        result.phases.resume = {sameNativeTest:true, freshBrowser:true, exactAnswer:true};
      } catch (error) {
        await describeFailure(resumedPage, output, 'resume', error);
        throw error;
      } finally { await fresh.close(); }
      assert.deepEqual(result.browserErrors, []);
      console.log('native_original_sample_package=external-resource-and-fresh-answer-resume:passed');
    } catch (error) {
      if (!result.failure) await describeFailure(page, output, 'initial', error);
      throw error;
    } finally {
      await context.close();
      await writeFile(join(output, 'result.json'), JSON.stringify(result,null,2) + '\n');
    }
  }
});

// The Simple Player observes its original fieldsets. Scrolling the actual
// document catches disconnected observers even when the form looks intact.
async function checkPageUpdates(page, frame, path, readUnit, value) {
  // Both profiles load the same source Booklet (page_navibuttons FULL).
  const active = page.locator('[data-cy^="page-navigation-list-"][aria-current="page"]');
  await active.filter({hasText: /^1$/}).waitFor();
  const box = await page.locator('iframe.unitHost').boundingBox();
  const observed = [];
  for (const number of ['2', '1', '2', '1']) {
    const receipt = page.waitForResponse(response => {
      const request = response.request();
      return request.method() === 'PATCH' && new URL(response.url()).pathname === path + '/state' &&
        request.postDataJSON().newState.some(entry => entry.key === 'CURRENT_PAGE_NR' && entry.content === number);
    });
    void receipt.catch(() => {});
    await page.mouse.move(box.x + box.width * .3, box.y + box.height * .65);
    await page.mouse.wheel(0, number === '2' ? 920 : -1250);
    assert.equal((await receipt).status(), 200);
    await active.filter({hasText: new RegExp('^' + number + '$')}).waitFor();
    assert.deepEqual(await active.allTextContents(), [number]);
    const firstVisible = await frame.locator('#unit').evaluate(container => {
      const {top, bottom} = container.getBoundingClientRect();
      return [...container.querySelectorAll('fieldset')].findIndex(fieldset => {
        const bounds = fieldset.getBoundingClientRect();
        return Math.min(bottom, bounds.bottom) - Math.max(top, bounds.top) > 1;
      }) + 1;
    });
    assert.equal(firstVisible, Number(number));
    const stored = await readUnit();
    assert.equal(stored.state.CURRENT_PAGE_NR, number);
    assert.equal(stored.state.CURRENT_PAGE_ID, String(firstVisible - 1));
    assert.equal(stored.state.PAGE_COUNT, '6');
    assert.equal(answers(stored).find(item => item.id === 'required-text-field')?.value, value);
    observed.push(firstVisible);
  }
  return observed;
}

// The sample unit requests extra content asynchronously. Hold only that
// request while the user types, then let the actual resource service answer.
for (const originalUiVersion of ['19.0', '19.2']) {
  await withOwnedNativeParticipantBrowser({
    scenario: 'native-original-sample-early-' + originalUiVersion, seed, originalUiVersion,
    async run({browser, base, password, output, read}) {
      const context = await browser.newContext({viewport:{width:1280, height:900}});
      const page = await context.newPage();
      const hold = Promise.withResolvers();
      try {
        const requested = page.waitForRequest(request => new URL(request.url()).pathname.endsWith(memberPath));
        void requested.catch(() => {});
        await page.route('**' + memberPath, async route => {
          await hold.promise;
          await route.continue();
        }, {times: 1});
        const entry = await launchOwnedNativeParticipant(page, base, user, password, booklet);
        await requested;
        const frame = page.frameLocator('iframe.unitHost');
        const field = frame.locator(requiredField);
        const firstEdit = 'Early sample ' + originalUiVersion + ' Ω';
        await field.fill(firstEdit);
        assert.equal(await field.inputValue(), firstEdit);
        assert.equal(await frame.locator('#unit').filter({hasText: memberText.trim()}).count(), 0);
        hold.resolve();
        await waitForOriginalSampleResource(frame, memberText);
        assert.equal(await field.inputValue(), firstEdit);
        assert.ok(await field.evaluate(node => document.activeElement === node), 'The active field must keep focus.');
        const value = firstEdit + ' saved';
        const path = '/test/' + entry.id + '/unit/' + unitName;
        const [response] = await Promise.all([
          page.waitForResponse(item => item.request().method() === 'PUT' &&
            new URL(item.url()).pathname === path + '/response' && item.request().postData()?.includes(' saved')),
          field.press('End').then(() => field.pressSequentially(' saved')).then(() => field.press('Tab'))
        ]);
        assert.equal(response.status(), 201);
        const stored = answers(await read(path, entry.token));
        assert.equal(stored.find(item => item.id === 'required-text-field')?.value, value);
        const visibleFields = await checkVisibleFields(frame, stored);
        await page.reload({waitUntil:'domcontentloaded'});
        await waitForOriginalSampleResource(frame, memberText);
        assert.equal(await field.inputValue(), value);
        const pageUpdates = await checkPageUpdates(page, frame, path, () => read(path, entry.token), value);
        await writeFile(join(output, 'result.json'), JSON.stringify({
          originalUiVersion, player: source.player.sha256, definition: source.definition.sha256,
          visibleFields, pageUpdates, retainedFocus: true, exactAnswer: true, status: response.status()
        }, null, 2) + '\n');
        console.log('native_original_sample_package=' + originalUiVersion + '-early-focus-save-and-reload:passed');
        console.log('native_original_sample_package=' + originalUiVersion + '-page-updates-after-resource-and-reload:passed');
        console.log('native_original_sample_package=' + originalUiVersion + '-eight-visible-inputs-and-changed-answer:passed');
      } finally {
        hold.resolve();
        await context.close();
      }
    }
  });
  await withOwnedNativeParticipantBrowser({
    scenario: 'native-original-sample-state-order-' + originalUiVersion, seed, originalUiVersion, nativeWebSocket: true,
    async run({browser, base, password, output, read}) {
      const page = await browser.newPage({viewport: {width: 1280, height: 900}});
      const release = Promise.withResolvers();
      const statePath = /^\/test\/[1-9]\d*\/state$/;
      const isState = request => request.method() === 'PATCH' && statePath.test(new URL(request.url()).pathname);
      const requested = page.waitForRequest(isState);
      void requested.catch(() => {});
      const traffic = [], accepted = new Set();
      const by = label => page.locator('[data-cy="' + label + '"]');
      try {
        // Only delay the first outgoing state. Every response is from the real API.
        await page.route(url => statePath.test(url.pathname), async route => {
          await release.promise;
          await route.continue();
        }, {times: 1});
        page.on('request', request => {
          if (!isState(request)) return;
          const headers = request.headers();
          const prior = JSON.parse(headers['x-native-state-base'] ?? '{}').previousDeliveryId;
          traffic.push({id: headers['x-native-delivery-id'], prior, ready: !prior || accepted.has(prior)});
        });
        page.on('response', response => {
          if (isState(response.request()) && response.status() === 200) {
            accepted.add(response.request().headers()['x-native-delivery-id']);
          }
        });
        const entry = await launchOwnedNativeParticipant(page, base, user, password, booklet);
        const path = '/test/' + entry.id + '/unit/' + unitName;
        const frame = page.frameLocator('iframe.unitHost');
        await waitForOriginalSampleResource(frame, memberText);
        await requested;
        const value = 'Exit while state is pending ' + originalUiVersion + ' Ω';
        const [saved] = await Promise.all([
          page.waitForResponse(item => item.request().method() === 'PUT' &&
            new URL(item.url()).pathname === path + '/response' && item.request().postData()?.includes(value)),
          (async () => {
            await frame.locator(requiredField).fill(value);
            await frame.locator(requiredField).press('Tab');
            await by('logo').click();
            await by('dialog-confirm').click();
          })()
        ]);
        assert.equal(saved.status(), 201);
        assert.equal(accepted.size, 0, 'Answers must be independent of pending Test state.');
        release.resolve();
        const resume = by('booklet-' + booklet).getByRole('button', {name: /Weiter/});
        await resume.waitFor();
        assert.ok(traffic.length >= 2 && traffic.some(item => item.prior));
        assert.ok(traffic.every(item => item.id && item.ready && accepted.has(item.id)));
        assert.equal(accepted.size, traffic.length, 'A dependent packet must not require a retry.');
        const stateCount = traffic.length;
        const stored = answers(await read(path, entry.token));
        assert.equal(stored.find(item => item.id === 'required-text-field')?.value, value);
        await resume.click();
        await waitForOriginalSampleResource(frame, memberText);
        assert.equal(await frame.locator(requiredField).inputValue(), value);
        await writeFile(join(output, 'result.json'), JSON.stringify({
          originalUiVersion, stateCount, savedWhileStatePending: true, exactAnswerAfterResume: true
        }, null, 2) + '\n');
        console.log('native_original_sample_package=' + originalUiVersion + '-pending-state-exit-and-exact-answer-after-resume:passed');
      } finally {
        release.resolve();
        await page.close();
      }
    }
  });
}
