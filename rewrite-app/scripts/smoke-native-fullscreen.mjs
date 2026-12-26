import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { chromium } from 'playwright';
import { createFirstSliceServices } from '@testcenter-rewrite-app/application';
import { createSqliteFirstSliceStorage } from '@testcenter-rewrite-app/sqlite-store';
import { prepareOriginalXmlSchemaValidator } from '../packages/application/dist/packages/application/src/original-xml-schema.js';
import { localDemoSourcePackage } from '../apps/api/dist/apps/api/src/local-demo-bootstrap.js';

// Run from rewrite-app after npm run build. Only the browser API is varied.
const parity = process.argv[2] === '--application-parity';
const profile = parity ? process.argv[3] : undefined;
if (parity) assert.ok(['19.0', '19.2'].includes(profile), 'Choose one of the two IQB UI profiles.');
const modes = ['supported', 'missing', 'rejected', 'native'];
const booklet = 'OWNED.F22';
const unit = 'OWNED.F22.UNIT';
const title = 'Owned F22 Unit';
const configuredTitle = 'Owned F22 Settings';
const configuredPrompt = 'Eigener Vollbildhinweis der Testinstallation.';
const xml = (tag, schema, body) => `<${tag} xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:noNamespaceSchemaLocation="https://w3id.org/iqb/spec/${schema}">${body}</${tag}>`;
const schemaCache = resolve(process.env.FIRST_SLICE_XML_SCHEMA_CACHE || '.data/original-xml-schemas');

async function seed(file) {
  const validator = await prepareOriginalXmlSchemaValidator(schemaCache, false);
  const storage = createSqliteFirstSliceStorage(file);
  try {
    const services = createFirstSliceServices({ repository: storage.repository, originalXmlSchemaValidator: validator, xmlSchemaProfile: 'original-19' });
    const admin = { username: 'owned-f22-settings', password: randomBytes(24).toString('hex') };
    await services.adminAuth.bootstrapAdminUser(admin);
    const { adminSession } = await services.adminAuth.signIn(admin);
    await services.applicationSettings.patchOriginalApplicationSettings({
      sessionToken: adminSession.token,
      appTitle: configuredTitle,
      customTexts: { booklet_requestFullscreen: configuredPrompt }
    });
    const scope = { tenantKey: 'owned-f22', workspaceKey: 'fullscreen' };
    await services.platform.createTenant({ tenantKey: scope.tenantKey, displayName: 'Owned F22' });
    await services.platform.createWorkspace({ ...scope, displayName: 'Fullscreen' });
    const upload = (fileName, sourceDocument, mediaType = 'application/xml') =>
      services.contentIntake.uploadWorkspaceFile({ ...scope, fileName, sourceDocument, mediaType });
    const [{ playerKey, html }] = JSON.parse(localDemoSourcePackage.sourceDocument).playerEntries;
    await upload('testcenter-demo-player-1.0.html', html, 'text/html');
    await upload('f22-unit.xml', xml('Unit', 'unit-xml/17.6', `<Metadata><Id>${unit}</Id><Label>${title}</Label></Metadata><Definition player="${playerKey}">Owned fullscreen task</Definition>`));
    await upload('f22-booklet.xml', xml('Booklet', 'testcenter-booklet-xml/18.0', `<Metadata><Id>${booklet}</Id><Label>Owned F22</Label></Metadata><BookletConfig><Config key="ask_for_fullscreen">ON</Config><Config key="toolbar_show_fullscreen_button">TRUE</Config><Config key="toolbar_show_reload_button">TRUE</Config><Config key="header_hidden">TRUE</Config></BookletConfig><Units><Unit id="${unit}" label="${title}"/></Units>`));
    const logins = [...modes, 'peer', 'late-settings'].map(mode => `<Login name="owned-f22-${mode}" mode="run-hot-return"><Booklet>${booklet}</Booklet></Login>`).join('');
    await services.workspaceAdminRead.importParticipantRoster({ ...scope, rosterText: xml('Testtakers', 'testcenter-testtaker-xml/18.0', `<Metadata/><Group id="F22" label="Owned F22">${logins}</Group>`) });
  } finally {
    await storage.shutdown();
  }
}

function instrumentFullscreen(mode) {
  if (window !== window.top) return;
  const probe = window.f22Probe = { calls: [], events: [], answers: [], unhandled: [], rejectExit: false };
  document.addEventListener('fullscreenchange', () => probe.events.push(Boolean(document.fullscreenElement)));
  window.addEventListener('message', event => {
    if (event.source !== document.querySelector('iframe.unitHost')?.contentWindow ||
        event.data?.type !== 'vopStateChangedNotification') return;
    const answer = event.data.unitState?.dataParts?.answer;
    if (typeof answer === 'string') probe.answers.push(answer);
  });
  window.addEventListener('unhandledrejection', event => probe.unhandled.push(String(event.reason)));
  if (mode === 'missing') {
    Object.defineProperties(Element.prototype, {
      requestFullscreen: { value: undefined },
      webkitRequestFullscreen: { value: undefined }
    });
    return;
  }
  let simulatedElement = null;
  const realRequest = Element.prototype.requestFullscreen;
  if (mode === 'supported') {
    Object.defineProperty(document, 'fullscreenElement', { get: () => simulatedElement });
    document.exitFullscreen = async () => {
      if (probe.rejectExit) throw new DOMException('Owned F22 exit denied', 'NotAllowedError');
      simulatedElement = null;
      document.dispatchEvent(new Event('fullscreenchange'));
    };
  }
  Element.prototype.requestFullscreen = async function () {
    const call = { active: navigator.userActivation.isActive, root: this === document.documentElement };
    probe.calls.push(call);
    try {
      if (mode === 'native') {
        await realRequest.call(this);
      } else {
        if (mode === 'rejected' || !call.active) throw new DOMException('Owned F22 entry denied', 'NotAllowedError');
        simulatedElement = this;
        document.dispatchEvent(new Event('fullscreenchange'));
      }
      call.outcome = 'entered';
    } catch (error) {
      call.outcome = 'rejected';
      call.reason = String(error);
      throw error;
    }
  };
}

const cy = (page, key) => page.locator(`[data-cy="${key}"]`);
const wire = (response, method, path) => response.request().method() === method && new URL(response.url()).pathname === path;
const state = page => page.evaluate(() => ({ active: Boolean(document.fullscreenElement), api: [typeof document.documentElement.requestFullscreen, typeof document.documentElement.webkitRequestFullscreen], ...window.f22Probe }));

async function startRun(page, origin, mode) {
  await page.goto(origin + '/app/#/r/login/' + encodeURIComponent('/r/starter'));
  if (parity) assert.equal(await page.locator('meta[name="testcenter-original-ui-version"]').getAttribute('content'), profile);
  await page.getByRole('textbox', { name: 'Anmeldename' }).fill(`owned-f22-${mode}`);
  const started = page.waitForResponse(response => wire(response, 'PUT', '/test'));
  await cy(page, 'login-user').click();
  const starter = cy(page, `booklet-${booklet}`).getByRole('button');
  if (await Promise.race([started.then(() => false), starter.waitFor().then(() => true)])) await starter.click();
  const start = await started;
  assert.equal(start.status(), 201);
  const testId = String(await start.json());
  const path = `/native-test/${testId}/u/1`;
  await page.waitForURL(url => url.pathname.endsWith(path));
  return { testId, path };
}

async function checkLateSettings(browser, origin) {
  const context = await browser.newContext({ locale: 'de-DE' });
  const releaseSettings = Promise.withResolvers();
  try {
    await context.route('**/*', route => {
      const url = new URL(route.request().url());
      return url.origin === origin ? route.fallback() : route.abort();
    });
    await context.route(origin + '/api/v1/system/application-settings', async route => {
      const response = await route.fetch();
      await releaseSettings.promise;
      await route.fulfill({ response });
    });
    await context.addInitScript(instrumentFullscreen, 'missing');
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    await startRun(page, origin, 'late-settings');

    const dialog = page.getByRole('dialog').filter({ hasText: 'Vollbild' });
    const content = dialog.locator('[data-cy="dialog-content"]');
    assert.equal((await content.innerText()).trim(), 'Soll das Vollbild aktiviert werden?');
    const settingsResponse = page.waitForResponse(response =>
      wire(response, 'GET', '/api/v1/system/application-settings'));
    releaseSettings.resolve();
    assert.equal((await settingsResponse).status(), 200);
    await page.waitForFunction(expected => document.title.includes(expected), configuredTitle);
    await content.getByText(configuredPrompt, { exact: true }).waitFor();

    await dialog.getByRole('button', { name: 'Nein', exact: true }).press('Enter');
    await dialog.waitFor({ state: 'hidden' });
    await page.frameLocator('iframe').locator('#demoPlayerAnswer').waitFor();
    assert.equal((await state(page)).calls.length, 0);
    return { initialDefault: true, updatedWhileOpen: true, normalRunAfterDecline: true };
  } finally {
    releaseSettings.resolve();
    await context.close();
  }
}

async function checkScenario(browser, origin, mode, peerToken) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: 'de-DE' });
  const external = [];
  try {
    await context.route('**/*', route => {
      const url = new URL(route.request().url());
      if (['https:', 'http:'].includes(url.protocol) && url.origin !== origin) {
        external.push(url.origin);
        return route.abort();
      }
      return route.continue();
    });
    await context.addInitScript(instrumentFullscreen, mode);
    const page = await context.newPage();
    const errors = [];
    page.setDefaultTimeout(15000);
    page.on('pageerror', error => errors.push(error.message));
    const { testId, path } = await startRun(page, origin, mode);
    const prompt = page.getByRole('dialog').filter({ hasText: 'Vollbild' });
    const input = page.frameLocator('iframe').locator('#demoPlayerAnswer');
    const toast = cy(page, 'toast-container');
    const openMenu = () => cy(page, 'toolbar-right').locator('button.menu-button').click();
    const toggle = async () => { await openMenu(); await cy(page, 'fullscreen').click(); };
    const checkNotice = async (text, interact) => {
      const notice = toast.getByText(text);
      await notice.waitFor();
      assert.equal(await notice.evaluate(node => node.closest('[aria-hidden="true"], [inert]') === null), true);
      assert.equal(await toast.getAttribute('aria-live'), 'polite');
      await interact?.();
      const close = toast.getByRole('button', { name: 'Schließen' });
      await close.focus();
      await page.keyboard.press('Enter');
      await notice.waitFor({ state: 'hidden' });
      return (await notice.count()) === 0;
    };
    const authorization = {};
    for (const [actor, headers, expected] of [['anonymous', {}, 401], ['peer', { AuthToken: peerToken }, 403]]) {
      const response = await fetch(`${origin}/test/${testId}`, { headers });
      authorization[actor] = response.status;
      assert.equal(response.status, expected, actor);
      await response.text();
    }
    const initial = await state(page);
    assert.equal(initial.api[0], mode === 'missing' ? 'undefined' : 'function');
    if (mode === 'missing') assert.deepEqual(initial.api, ['undefined', 'undefined']);
    const results = {};
    for (const action of ['prompt', 'toolbar']) {
      if (action === 'prompt') {
        await prompt.getByRole('button', { name: 'Ja', exact: true }).press('Enter');
        await prompt.waitFor({ state: 'hidden' });
        assert.equal((await cy(page, 'unit-title').innerText()).trim(), title);
      } else {
        await toggle();
      }
      let outcome = 'missing';
      if (mode !== 'missing') {
        const callIndex = action === 'prompt' ? 0 : 1;
        await page.waitForFunction(index => window.f22Probe.calls[index]?.outcome, callIndex);
        const call = (await state(page)).calls[callIndex];
        assert.equal(call.active, true, `${mode}/${action} kept browser activation`);
        assert.equal(call.root, true);
        outcome = call.outcome;
        if (mode !== 'native') assert.equal(outcome, mode === 'supported' ? 'entered' : 'rejected');
        if ((parity || process.env.F22_REQUIRE_NATIVE_SUCCESS === '1') && mode === 'native') assert.equal(outcome, 'entered');
      }
      const answer = `F22 ${mode} ${action}`;
      const save = page.waitForResponse(response =>
        wire(response, 'PUT', `/test/${testId}/unit/${unit}/response`) &&
        response.request().postDataJSON().dataParts?.answer === answer);
      void save.catch(() => {});
      const enterAnswer = async () => {
        // A change to fullscreenElement can precede the menu closing.
        // A real click must reach the Player in the resulting window.
        await cy(page, 'fullscreen').waitFor({ state: 'hidden' });
        await input.click();
        await input.fill(answer);
        assert.equal(await input.inputValue(), answer, `${mode}/${action}: text in the Player`);
        await page.waitForFunction(text => window.f22Probe.answers.at(-1) === text, answer);
      };
      if (outcome === 'entered') {
        await page.waitForFunction(() => Boolean(document.fullscreenElement));
        assert.equal(await toast.getByRole('button', { name: 'Schließen' }).count(), 0);
        if (mode === 'supported' && action === 'toolbar') {
          await page.evaluate(() => { window.f22Probe.rejectExit = true; });
          await toggle();
          assert.equal(await checkNotice('Vollbild konnte nicht beendet werden.'), true);
          assert.equal((await state(page)).active, true);
          await page.evaluate(() => { window.f22Probe.rejectExit = false; });
        }
        await toggle();
        await page.waitForFunction(() => !document.fullscreenElement);
        await enterAnswer();
      } else {
        const text = outcome === 'missing' ? 'Vollbild ist in diesem Browser nicht verfügbar.' : 'Vollbild konnte nicht gestartet werden.';
        assert.equal(await checkNotice(text + ' Du kannst im aktuellen Fenster weiterarbeiten.', enterAnswer), true);
        assert.equal((await state(page)).active, false);
      }
      assert.equal((await save).status(), 201, `${mode}/${action}: response accepted`);
      assert.equal(await input.inputValue(), answer);
      assert.ok(new URL(page.url()).pathname.endsWith(path));
      results[action] = { outcome, ariaLiveNotice: outcome !== 'entered', playerReported: true, persistedAnswer: true };
    }
    const end = await state(page);
    assert.equal(end.calls.length, mode === 'missing' ? 0 : 2);
    assert.deepEqual(end.events, end.calls.flatMap(call => call.outcome === 'entered' ? [true, false] : []));
    assert.deepEqual(end.unhandled, []);
    const navigation = page.waitForEvent('framenavigated', { predicate: frame => frame === page.mainFrame() });
    await openMenu();
    await cy(page, 'reloadPage').click();
    await navigation;
    await prompt.getByRole('button', { name: 'Nein', exact: true }).click();
    await prompt.waitFor({ state: 'hidden' });
    assert.equal((await state(page)).calls.length, 0);
    await page.waitForURL(url => url.pathname.endsWith(path));
    await page.frameLocator('iframe').getByRole('status').getByText('Answer captured').waitFor();
    assert.equal(await input.inputValue(), `F22 ${mode} toolbar`);
    assert.deepEqual(errors, []);
    assert.deepEqual(external, []);
    return { testId, path: new URL(page.url()).pathname, api: initial.api, results, calls: end.calls, events: end.events, unhandledRejections: end.unhandled, pageErrors: errors, externalRequests: external, authorization, restoredAnswer: true, cancelledPromptMadeNoRequest: true };
  } finally {
    await context.close();
  }
}

const scratch = await mkdtemp(join(tmpdir(), 'owned-native-f22-'));
const file = join(scratch, 'f22.sqlite');
const channel = process.env.UI_SMOKE_BROWSER_CHANNEL || (parity ? 'chromium' : 'chrome');
const headless = process.env.UI_SMOKE_HEADFUL !== 'true';
const evidence = { contract: 'F22', channel, headless, profile, scenarios: {}, cleanup: {} };
let server, browser;
try {
  await seed(file);
  Object.assign(process.env, {
    ...(parity ? { FIRST_SLICE_ORIGINAL_UI_VERSION: profile } : {}),
    FIRST_SLICE_STORE: 'sqlite', FIRST_SLICE_SQLITE_FILE: file, FIRST_SLICE_BOOTSTRAP_DEMO: 'false',
    FIRST_SLICE_OPERATOR_AUTH_REQUIRED: 'true', FIRST_SLICE_PROOF_OF_WORK_SCOPES: '',
    FIRST_SLICE_NATIVE_WEBSOCKET_ENABLED: 'false', FIRST_SLICE_XML_SCHEMA_PROFILE: 'original-19',
    FIRST_SLICE_XML_SCHEMA_CACHE: schemaCache, FIRST_SLICE_XML_SCHEMA_DOWNLOAD: 'false', REQUIRE_LOGIN_PASSWORD: 'false'
  });
  const { createProductionApiServer } = await import('../apps/api/dist/apps/api/src/index.js');
  server = await createProductionApiServer();
  await new Promise((done, fail) => server.once('error', fail).listen(0, '127.0.0.1', done));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const peer = await fetch(origin + '/session/login', {
    method: 'PUT', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'owned-f22-peer', password: '' })
  });
  assert.equal(peer.status, 200);
  const { token: peerToken } = await peer.json();
  assert.ok(peerToken);
  browser = await chromium.launch({ channel, headless });
  evidence.browser = browser.version();
  for (const mode of modes) {
    try {
      evidence.scenarios[mode] = await checkScenario(browser, origin, mode, peerToken);
    } catch (error) {
      console.error(mode, error);
      evidence.scenarios[mode] = { error: error.message };
    }
  }
  assert.ok(Object.values(evidence.scenarios).every(result => !result.error), 'A fullscreen scenario failed');
  evidence.lateApplicationSettings = await checkLateSettings(browser, origin);
  evidence.status = 'passed';
} catch (error) {
  console.error(error);
  evidence.status = 'failed';
  evidence.error = error.message;
  process.exitCode = 1;
} finally {
  if (browser) {
    await browser.close();
    evidence.cleanup.browserClosed = true;
  }
  if (server) {
    await new Promise((done, fail) => { server.close(error => error ? fail(error) : done()); server.closeAllConnections(); });
    evidence.cleanup.serverClosed = true;
  }
  await rm(scratch, { recursive: true, force: true });
  evidence.cleanup.fixtureRemoved = true;
  const report = JSON.stringify(evidence, null, 2) + '\n';
  if (parity) {
    if (process.env.UI_SMOKE_ARTIFACT_DIR) {
      await mkdir(process.env.UI_SMOKE_ARTIFACT_DIR, {recursive: true});
      await writeFile(resolve(process.env.UI_SMOKE_ARTIFACT_DIR, `native-fullscreen-${profile}.json`), report);
    }
    if (evidence.status === 'passed') {
      for (const [mode, scenario] of Object.entries(evidence.scenarios)) {
        for (const [action, result] of Object.entries(scenario.results)) {
          console.log(`native_fullscreen=${profile}:${mode}:${action}:${result.outcome}:answer-saved:passed`);
        }
      }
      console.log(`native_fullscreen=${profile}:prompt-updates-while-open-and-decline-preserves-run:passed`);
    }
  } else if (process.argv[2]) await writeFile(resolve(process.argv[2]), report);
  else process.stdout.write(report);
}
