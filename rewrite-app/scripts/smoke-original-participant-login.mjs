import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { access, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
import { readNativeSmokeResponse, stopNativeSmokeServer } from './native-monitor-smoke-io.mjs';
import { raceWithSmokeDeadline } from './smoke-deadline.mjs';
import { reportSmokePhase } from './supervised-smoke.mjs';

const [profile = '--unprotected', ...unexpected] = process.argv.slice(2);
assert.ok(['--unprotected', '--protected'].includes(profile) && !unexpected.length, 'Expected one native login profile.');
const frontend = resolve(process.env.UI_SMOKE_FRONTEND_ROOT || '.');
await access(join(frontend, 'dist/apps/web/browser/index.html'));
const apiModule = pathToFileURL(resolve('apps/api/dist/apps/api/src/index.js'));
const ownership = new URL('./native-monitor-smoke-io.mjs', import.meta.url);
const scratch = await mkdtemp(join(tmpdir(), 'owned-native-participant-login-'));
const artifacts = resolve(process.env.UI_SMOKE_ARTIFACT_DIR || scratch, 'native-participant-login', profile.slice(2));
const password = 'Owned native login fixture password';
const validRetryCode = '615243615243';
const invalidRetryCode = '666666666666';
const scopes = {
  none: { runtime: '', source: [] },
  both: { runtime: 'participant,second_code', source: ['login', 'person'] },
  person: { runtime: 'second_code', source: ['person'] }
};
const schema = {
  Unit: 'unit-xml/17.6', Booklet: 'testcenter-booklet-xml/18.0', Testtakers: 'testcenter-testtaker-xml/18.0'
};
const xml = (type, content) => '<' + type +
  ' xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:noNamespaceSchemaLocation="https://w3id.org/iqb/spec/' +
  schema[type] + '">' + content + '</' + type + '>';
const transportNotice = '[data-cy="login-insecure-context"]';
const insecureMessage = 'Die Anmeldung ist nur über eine verschlüsselte Verbindung (HTTPS) möglich. Bitte wenden Sie sich an den Betreiber dieses Servers.';
const nameField = page => page.getByRole('textbox', { name: 'Anmeldename', exact: true });
const passwordField = page => page.locator('.password-headline + mat-form-field input');
const loginButton = page => page.locator('[data-cy="login-user"]');
const codeField = page => page.locator('[data-cy="code-input"]');
const codeButton = page => page.locator('[data-cy="continue"]');
const keyButtons = page => page.locator('tc-code-keypad-form .button-grid button[data-cy^="code-btn-"]');
const responseFor = (page, method, path, status) => page.waitForResponse(response =>
  response.request().method() === method && new URL(response.url()).pathname === path &&
  (status === undefined || response.status() === status));

function watchCredentials(page) {
  const requests = [];
  const responses = [];
  const starts = [];
  const failures = [];
  const credentialPath = request => {
    const path = new URL(request.url()).pathname;
    return request.method() !== 'GET' && path.startsWith('/session') ? request.method() + ' ' + path : null;
  };
  page.on('request', request => {
    const path = credentialPath(request);
    if (path) requests.push(path);
    if (request.method() === 'PUT' && new URL(request.url()).pathname === '/test') {
      starts.push(request.postDataJSON().bookletName);
    }
  });
  page.on('response', response => {
    const path = credentialPath(response.request());
    if (path) responses.push({ path, status: response.status() });
  });
  page.on('pageerror', error => failures.push(error.message));
  return { requests, responses, starts, failures };
}

async function startFixture(mode) {
  const child = spawn(process.execPath, ['--input-type=module', '-e', `
    import {createProductionApiServer} from ${JSON.stringify(apiModule.href)};
    import {bindNativeSmokeServerOwner} from ${JSON.stringify(ownership.href)};
    const server = await createProductionApiServer();
    bindNativeSmokeServerOwner(server);
    server.listen(0, '127.0.0.1', () => process.send({port:server.address().port}));
  `], { cwd: frontend, env: {
    ...process.env, FIRST_SLICE_STORE: 'sqlite', FIRST_SLICE_SQLITE_FILE: join(scratch, mode + '.sqlite'),
    FIRST_SLICE_BOOTSTRAP_DEMO: 'true', FIRST_SLICE_OPERATOR_AUTH_REQUIRED: 'true', REQUIRE_LOGIN_PASSWORD: 'false',
    FIRST_SLICE_XML_SCHEMA_PROFILE: 'original-19', FIRST_SLICE_XML_SCHEMA_DOWNLOAD: 'false',
    FIRST_SLICE_PROOF_OF_WORK_SCOPES: scopes[mode].runtime,
    FIRST_SLICE_PROOF_OF_WORK_SECRET: 'owned-native-login-synthetic-scope-secret',
    FIRST_SLICE_PROOF_OF_WORK_PREVIOUS_SECRET: '', FIRST_SLICE_PROOF_OF_WORK_MAX_NUMBER: '128'
  }, stdio: ['ignore', 'ignore', 'inherit', 'ipc'] });
  const ready = new Promise((done, reject) => {
    child.once('error', reject);
    child.once('exit', code => reject(new Error('Owned native login API exited (' + code + ').')));
    child.once('message', ({ port }) => done(port));
  });
  try {
    const port = await raceWithSmokeDeadline(ready, 20_000, () => { throw Error('Owned native login API startup timed out.'); });
    const base = 'http://127.0.0.1:' + port;
    const insecure = 'http://testcenter-proof.insecure:' + port;
    let token;
    const api = async (path, body, method = body === undefined ? 'GET' : 'POST') => {
      const result = await readNativeSmokeResponse(base + path, { method, headers: {
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...(token ? { Authorization: 'Bearer ' + token } : {})
      }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
      assert.ok(result.ok, method + ' ' + path + ' returned ' + result.status);
      return result.text ? JSON.parse(result.text) : null;
    };
    assert.deepEqual((await api('/system/config')).bruteForceProtection, scopes[mode].source);
    token = (await api('/api/v1/admin/auth/sign-in', { username: 'demo-admin', password: 'demo-admin-password' })).sessionToken;
    const tenant = '/api/v1/tenants/demo-tenant/workspaces';
    await api(tenant, { workspaceKey: 'owned-native-login', displayName: 'Own native login fixture' });
    const workspace = tenant + '/owned-native-login';
    const upload = (fileName, sourceDocument, mediaType = 'application/xml') =>
      api(workspace + '/files', { fileName, sourceDocument, mediaType });
    const metadata = {
      $schema: 'https://raw.githubusercontent.com/verona-interfaces/metadata/master/verona-module-metadata.json',
      id: 'owned-login-player', version: '1.0.0', specVersion: '6.0', metadataVersion: '2.0', type: 'player',
      name: [{ lang: 'de', value: 'Own login Player' }], description: [{ lang: 'de', value: 'Owned fixture' }]
    };
    await upload('owned-login-player-1.0.html', '<!doctype html><script type="application/ld+json">' +
      JSON.stringify(metadata) + '</script><main>Own native login</main><script>' +
      'addEventListener("message",e=>{if(e.source===parent&&e.data?.type==="vopStartCommand")document.querySelector("main").dataset.started="true"});' +
      'parent.postMessage({type:"vopReadyNotification",metadata:{specVersion:"6.0"}},"*");</script>', 'text/html');
    await upload('unit.xml', xml('Unit', '<Metadata><Id>OWNED.LOGIN.UNIT</Id><Label>Owned unit</Label></Metadata>' +
      '<Definition player="owned-login-player@1.0.0">Owned definition</Definition>'));
    await upload('booklet.xml', xml('Booklet', '<Metadata><Id>OWNED.LOGIN.BOOK</Id><Label>Own native login test</Label></Metadata>' +
      '<Units><Unit id="OWNED.LOGIN.UNIT" label="Owned unit"/></Units>'));
    const book = code => '<Booklet' + (code ? ' codes="' + code + '"' : '') + '>OWNED.LOGIN.BOOK</Booklet>';
    const actor = (name, booklets, withPassword = false, settings = '') =>
      '<Login name="' + name + '" mode="run-hot-return"' + (withPassword ? ' pw="' + password + '"' : '') + '>' +
      booklets + settings + '</Login>';
    const keypad = length => '<ViewSettings><codeInput><type>keypad-symbols-alt</type><length>' + length +
      '</length></codeInput></ViewSettings>';
    await api(workspace + '/participant-roster', { rosterText: xml('Testtakers',
      '<Metadata/><Group id="OWNED.LOGIN" label="Own native login group">' +
      actor('owned-native-password', book(''), true) +
      actor('owned-native-both', book('123'), true) +
      actor('owned-native-zero', book('0'), true) +
      actor('owned-native-text', book('123')) +
      actor('owned-native-keypad', book('123'), false, keypad(3)) +
      actor('owned-native-symbol-retry', book(validRetryCode), false, keypad(validRetryCode.length)) +
      actor('owned-native-direct', book('')) +
      actor('owned-direct-code', book('123')) +
      actor('owned-native-fragment', book('')) +
      '</Group>') });
    return { base, insecure, child, api };
  } catch (error) {
    await stopNativeSmokeServer(child);
    throw error;
  }
}

async function withPage(browser, options, run) {
  const context = await browser.newContext({ locale: 'de-DE', ...options });
  try {
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    const wire = watchCredentials(page);
    const result = await run(page, wire);
    assert.deepEqual(wire.failures, []);
    return result;
  } finally { await context.close(); }
}

async function openName(page, origin, path = '/app/native-start/login') {
  await page.goto(origin + path);
  await nameField(page).waitFor();
  assert.equal(await nameField(page).inputValue(), '');
  assert.equal(await loginButton(page).isDisabled(), true);
}

async function nameProbe(page, actor, status) {
  await nameField(page).fill(actor);
  const completed = responseFor(page, 'PUT', '/session/login');
  await loginButton(page).click();
  const response = await completed;
  assert.equal(response.request().postDataJSON().password, '');
  if (status !== undefined) assert.equal(response.status(), status);
  return response;
}

async function visualLogin(browser, fixture, theme, screen, width, height) {
  return withPage(browser, { viewport: { width, height },
    userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/147.0.0.0 Safari/537.36'
  }, async (page, wire) => {
    await openName(page, fixture.base, '/app/#/r/login');
    await page.waitForURL(fixture.base + '/app/native-start/login');
    // Wait for the persisted public theme and fonts before collecting layout evidence.
    await page.waitForFunction(theme => document.documentElement.dataset.applicationTheme === theme, theme);
    await page.evaluate(() => document.fonts.ready);
    assert.equal(await page.evaluate(() => document.activeElement.tagName), 'BODY');
    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(() => document.activeElement.getAttribute('aria-label')), 'Gehe zur Startseite');
    await page.keyboard.press('Tab');
    const welcome = page.getByRole('main').getByRole('region');
    assert.equal(await page.getByRole('banner').count(), 1);
    assert.equal(await welcome.count(), 1);
    assert.equal(await welcome.evaluate(element => element.tabIndex), width < 900 ? -1 : 0);
    if (width >= 900) {
      assert.equal(await welcome.evaluate(element => element === document.activeElement), true);
      await page.keyboard.press('Tab');
    }
    assert.equal(await nameField(page).evaluate(input => input === document.activeElement), true);
    const geometry = await page.locator('.native-login-host').evaluate(element => {
      const footer = document.querySelector('#originalApplicationFooter');
      const bounds = footer.getBoundingClientRect();
      const whole = box => box.width > 0 && box.left >= 0 && box.right <= innerWidth &&
        box.top >= bounds.top && box.bottom <= bounds.bottom;
      const title = getComputedStyle(element.querySelector('h2'));
      const links = [...footer.querySelectorAll('nav a')];
      const version = document.createRange();
      version.selectNodeContents(footer.querySelector('.version-label'));
      const warning = element.querySelector('.help-box');
      const column = element.querySelector('.login-section');
      const style = getComputedStyle(column);
      const contentWidth = column.getBoundingClientRect().width - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
      return {
        headerHeight: document.querySelector('[data-cy="header"]').getBoundingClientRect().height,
        footer: { top: bounds.top, bottom: bounds.bottom },
        links: links.map(link => {
          const box = link.getBoundingClientRect();
          return whole(box) && link.contains(document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2));
        }),
        versionVisible: whole(version.getBoundingClientRect()),
        heading: [title.fontSize, title.fontWeight],
        direction: getComputedStyle(element.querySelector('.login-page')).flexDirection,
        disabledOpacity: getComputedStyle(element.querySelector('.login-submit')).opacity,
        helpBox: warning ? { boxSizing: getComputedStyle(warning).boxSizing, widthRatio: warning.getBoundingClientRect().width / contentWidth } : null
      };
    });
    assert.equal(geometry.headerHeight, width < 600 ? 56 : 64);
    assert.equal(geometry.footer.bottom, height);
    assert.deepEqual(geometry.links, [true, true, true]);
    assert.equal(geometry.versionVisible, true);
    assert.deepEqual(geometry.heading, [width < 900 ? '26px' : '30px', '400']);
    assert.equal(geometry.direction, width < 900 ? 'column' : 'row');
    assert.equal(geometry.disabledOpacity, '1');
    assert.equal(geometry.helpBox?.boxSizing, 'border-box');
    assert.ok(Math.abs(geometry.helpBox.widthRatio - 0.8) <= 1 / 64);
    await page.screenshot({ path: join(artifacts, theme + '-' + screen + '-name.png'), fullPage: true });

    await nameField(page).fill('ab');
    assert.equal(await loginButton(page).isDisabled(), true);
    assert.deepEqual(wire.requests, []);
    const actor = 'unknown-' + theme + '-' + screen;
    await nameProbe(page, actor, 400);
    const secret = passwordField(page);
    await secret.waitFor();
    // Chrome can paint the field before it applies the document's autofocus.
    await page.waitForFunction(() => document.activeElement?.matches('input[name="password"]'));
    assert.equal(await secret.evaluate(input => input === document.activeElement), true);
    await secret.fill('Owned rejected password');
    await secret.evaluate(input => input.dispatchEvent(new KeyboardEvent('keyup', { key: 'A', modifierCapsLock: true, bubbles: true })));
    const capsLock = page.getByText('Feststelltaste ist aktiviert!', { exact: true });
    await capsLock.waitFor();
    assert.equal(await capsLock.locator('xpath=ancestor::tc-alert').count(), 1);
    await secret.evaluate(input => input.dispatchEvent(new KeyboardEvent('keyup', { key: 'a', modifierCapsLock: false, bubbles: true })));
    await capsLock.waitFor({ state: 'detached' });
    const show = page.getByRole('button', { name: 'Kennwort anzeigen', exact: true, pressed: false });
    const hide = page.getByRole('button', { name: 'Kennwort anzeigen', exact: true, pressed: true });
    await show.click();
    await hide.waitFor();
    assert.equal(await secret.getAttribute('type'), 'text');
    await hide.click();
    await show.waitFor();
    assert.equal(await secret.getAttribute('type'), 'password');
    await page.screenshot({ path: join(artifacts, theme + '-' + screen + '-password.png') });
    await page.getByRole('button', { name: 'Zurück zum Anmeldenamen', exact: true }).click();
    await nameField(page).waitFor();
    assert.equal(await nameField(page).inputValue(), actor);
    await nameProbe(page, actor, 400);
    await secret.fill('Owned rejected password');
    const invalid = responseFor(page, 'PUT', '/session/login');
    await loginButton(page).click();
    assert.equal((await invalid).status(), 400);
    const problem = page.locator('[data-cy="login-problem:400"]');
    await problem.waitFor();
    assert.equal((await problem.innerText()).trim(), 'Anmeldedaten sind nicht gültig. Bitte noch einmal versuchen!');
    assert.equal(await nameField(page).inputValue(), '');
    assert.equal(await page.locator(transportNotice).count(), 0);
    assert.deepEqual(wire.requests, Array(3).fill('PUT /session/login'));
    await page.screenshot({ path: join(artifacts, theme + '-' + screen + '-invalid.png'), fullPage: true });
    return { theme, screen, width, height, geometry, responses: wire.responses };
  });
}

async function scrollWelcome(browser, fixture) {
  return withPage(browser, { viewport: { width: 1280, height: 520 } }, async (page, wire) => {
    await openName(page, fixture.base);
    await page.evaluate(() => document.fonts.ready);
    const welcome = page.getByRole('main').getByRole('region');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    assert.equal(await welcome.evaluate(element => element === document.activeElement &&
      element.tabIndex === 0 && element.scrollHeight > element.clientHeight), true);
    await page.keyboard.press('PageDown');
    await page.waitForFunction(() => document.activeElement.scrollTop > 0);
    await page.keyboard.press('End');
    await page.waitForFunction(() => {
      const { scrollHeight, scrollTop, clientHeight } = document.activeElement;
      return Math.abs(scrollHeight - clientHeight - scrollTop) < 1;
    });
    await page.keyboard.press('Tab');
    assert.equal(await nameField(page).evaluate(input => input === document.activeElement), true);
    for (const width of [899, 900, 390, 1280]) {
      await page.setViewportSize({width, height: 520});
      const logo = page.getByRole('link', {name: 'Gehe zur Startseite', exact: true});
      await logo.focus();
      await page.waitForFunction(expected => document.querySelector('.welcome-section').tabIndex === expected,
        width < 900 ? -1 : 0);
      await page.keyboard.press('Tab');
      if (width >= 900) {
        assert.ok(await welcome.evaluate(element => element === document.activeElement));
        await page.keyboard.press('Tab');
      }
      assert.ok(await nameField(page).evaluate(input => input === document.activeElement));
    }
    assert.deepEqual(wire.requests, []);
    console.log('native_login=welcome-landmarks-keyboard-scroll-and-name-focus:passed');
    return { welcomeKeyboardScroll: true };
  });
}

async function proveSession(page, fixture, accessSet, actor) {
  assert.ok(accessSet.token);
  assert.equal(accessSet.loginName, actor);
  const ownSession = await readNativeSmokeResponse(fixture.base + '/session', {
    headers: { AuthToken: accessSet.token }
  });
  assert.equal(ownSession.status, 200);
  assert.equal(JSON.parse(ownSession.text).loginName, actor);
  assert.equal(await page.evaluate(secret => Object.values(localStorage).some(value => value.includes(secret)) ||
    Object.values(sessionStorage).some(value => value.includes(secret)), password), false);
}

async function secureLogin(browser, fixture, mode, actor, coded) {
  return withPage(browser, {}, async (page, wire) => {
    await openName(page, fixture.base);
    assert.equal(await page.evaluate(() => isSecureContext), true);
    await nameProbe(page, actor, 400);
    const secret = passwordField(page);
    await secret.fill(password);
    const admitted = responseFor(page, 'PUT', mode === 'both' ? '/session' : '/session/login', 200);
    await loginButton(page).click();
    let accessSet = await (await admitted).json();
    await proveSession(page, fixture, accessSet, actor);
    if (coded) {
      assert.deepEqual(accessSet.flags, ['codeRequired']);
      assert.deepEqual(accessSet.claims, {});
      await codeField(page).waitFor();
      assert.deepEqual(wire.starts, []);
      await page.reload();
      await codeField(page).fill('123');
      const codeAccepted = responseFor(page, 'PUT', mode === 'none' ? '/session/person' : '/session', 200);
      await codeButton(page).click();
      accessSet = await (await codeAccepted).json();
      await proveSession(page, fixture, accessSet, actor);
    }
    assert.ok(!accessSet.flags.includes('codeRequired'));
    assert.equal(accessSet.claims.test[0].id, 'OWNED.LOGIN.BOOK');
    await page.waitForURL(/\/app\/native-test\/[1-9]\d*\/u\/1$/u);
    await page.frameLocator('iframe').locator('main[data-started=true]').waitFor();
    assert.deepEqual(wire.starts, ['OWNED.LOGIN.BOOK']);

    const assertChallenge = path => assert.ok(wire.responses.some(row => row.path === path && row.status === 200), path);
    if (mode === 'both') assertChallenge('POST /session/challenge');
    else assert.equal(wire.requests.includes('POST /session/challenge'), false);
    if (mode !== 'none' && coded) assertChallenge('POST /session/person/challenge');
    else assert.equal(wire.requests.includes('POST /session/person/challenge'), false);
    assert.equal(wire.responses.filter(row => row.path === 'PUT /session' && row.status === 200).length,
      (mode === 'both' ? 1 : 0) + (mode !== 'none' && coded ? 1 : 0));
    if (mode === 'none') assert.equal(wire.requests.some(path => path.includes('/challenge')), false);
    return { actor, coded, responses: wire.responses };
  });
}

async function insecurePassword(browser, fixture, mode, theme) {
  return withPage(browser, { viewport: { width: 1280, height: 720 } }, async (page, wire) => {
    await openName(page, fixture.insecure);
    assert.equal(await page.evaluate(() => isSecureContext), false);
    await nameProbe(page, 'owned-native-password', 400);
    const secret = passwordField(page);
    await secret.fill(password);
    const notice = page.locator(transportNotice);
    await notice.waitFor();
    assert.equal((await notice.innerText()).trim(), insecureMessage);
    assert.equal(await loginButton(page).isDisabled(), true);
    await secret.press('Enter');
    await secret.evaluate(field => field.form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
    assert.deepEqual(wire.requests, ['PUT /session/login']);
    await page.screenshot({ path: join(artifacts, mode + '-' + theme + '-insecure-password.png'), fullPage: true });
    return { mode, theme, requests: wire.requests, visibleNotice: true };
  });
}

async function insecureCode(browser, fixture, mode, keypad) {
  return withPage(browser, {}, async (page, wire) => {
    await openName(page, fixture.insecure);
    assert.equal(await page.evaluate(() => isSecureContext), false);
    const actor = keypad ? 'owned-native-keypad' : 'owned-native-text';
    const nameAccess = await (await nameProbe(page, actor, 200)).json();
    assert.deepEqual(nameAccess.flags, ['codeRequired']);
    assert.deepEqual(wire.requests, ['PUT /session/login']);
    const notice = page.locator(transportNotice);
    const control = keypad ? keyButtons(page).first() : codeField(page);
    await control.waitFor();
    const status = mode === 'none' ? 'inactive-authorized' : 'blocked-no-request';
    if (mode !== 'none') {
      await notice.waitFor();
      assert.equal((await notice.innerText()).trim(), insecureMessage);
      if (keypad) {
        assert.equal(await keyButtons(page).count(), 6);
        assert.ok(await keyButtons(page).evaluateAll(buttons => buttons.every(button => button.disabled)));
        await page.keyboard.press('Enter');
      } else {
        await control.fill('999');
        assert.equal(await codeButton(page).isDisabled(), true);
        await control.evaluate(field => field.form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
      }
      assert.deepEqual(wire.requests, ['PUT /session/login']);
    } else {
      await notice.waitFor({ state: 'detached' });
      const accepted = responseFor(page, 'PUT', '/session/person', 200);
      if (keypad) {
        assert.equal(await keyButtons(page).count(), 6);
        for (const digit of ['1', '2', '3']) await page.locator('[data-cy="code-btn-' + digit + '"]').click();
      } else {
        await control.fill('123');
        await codeButton(page).click();
      }
      const person = await (await accepted).json();
      await proveSession(page, fixture, person, actor);
      assert.deepEqual(wire.requests, ['PUT /session/login', 'PUT /session/person']);
    }
    await page.screenshot({ path: join(artifacts, mode + '-' + (keypad ? 'symbols' : 'text') + '-' + status + '.png') });
    return { mode, keypad, status, responses: wire.responses };
  });
}

async function sameDocumentDirectLogin(browser, fixture) {
  return withPage(browser, {}, async (page, wire) => {
    await openName(page, fixture.base, '/#/r/login');
    const admitted = responseFor(page, 'PUT', '/session/login', 200);
    const navigation = await page.goto(page.url() + '#/owned-native-fragment');
    assert.equal(navigation, null, 'Only the fragment changes in the already running document');
    const enrolled = await (await admitted).json();
    await proveSession(page, fixture, enrolled, 'owned-native-fragment');
    const card = page.locator('[data-cy="booklet-OWNED.LOGIN.BOOK"] button');
    await card.waitFor();
    assert.equal(new URL(page.url()).hash, '');
    assert.deepEqual(wire.requests, ['PUT /session/login']);
    assert.deepEqual(wire.starts, [], 'IQB waits for a click when the login is a later navigation');
    await card.click();
    await page.frameLocator('iframe').locator('main[data-started=true]').waitFor();
    assert.deepEqual(wire.starts, ['OWNED.LOGIN.BOOK']);
    return { sameDocumentDirect: true, explicitStart: true };
  });
}

async function legacyDirectLifecycle(browser, fixture) {
  return withPage(browser, {}, async (page, wire) => {
    // Removed chooser preferences must not prefill or authenticate native login.
    await page.addInitScript(() => {
      if (window === window.top) localStorage.setItem('testcenter-rewrite-app-shell',
        JSON.stringify({ loginKey: 'retired-chooser-name', groupKey: 'retired-chooser-group' }));
    });
    await openName(page, fixture.base, '/app/#/r/login');
    await page.reload();
    await nameField(page).waitFor();
    assert.equal(await nameField(page).inputValue(), '');
    assert.deepEqual(wire.requests, []);

    const admitted = responseFor(page, 'PUT', '/session/login', 200);
    await page.goto(fixture.base + '/app/#/owned-native-direct');
    const enrolled = await (await admitted).json();
    await proveSession(page, fixture, enrolled, 'owned-native-direct');
    await page.waitForURL(/\/app\/native-test\/[1-9]\d*\/u\/1$/u);
    const previous = page.url();
    await page.frameLocator('iframe').locator('main[data-started=true]').waitFor();
    await page.reload();
    await page.frameLocator('iframe').locator('main[data-started=true]').waitFor();
    assert.equal(page.url(), previous);
    assert.deepEqual(wire.requests, ['PUT /session/login']);
    assert.deepEqual(wire.starts, ['OWNED.LOGIN.BOOK']);
    const revoked = await readNativeSmokeResponse(fixture.base + '/session', { method: 'DELETE', headers: { AuthToken: enrolled.token } });
    assert.equal(revoked.status, 205);
    await openName(page, fixture.base, '/app/#/r/login');
    assert.equal(await page.evaluate(() => localStorage.getItem('testcenter-native-monitor-session')), null);
    return { direct: true, sameRunAfterReload: true, revocationStatus: revoked.status };
  });
}

async function directCodeLogin(browser, fixture) {
  const actor = 'owned-direct-code';
  return withPage(browser, {}, async (page, wire) => {
    const login = responseFor(page, 'PUT', '/session/login', 200);
    await page.goto(fixture.base + '/#/' + actor);
    const pending = await (await login).json();
    assert.deepEqual(pending.flags, ['codeRequired']);
    assert.deepEqual(pending.claims, {});
    await codeField(page).waitFor();
    assert.equal(new URL(page.url()).hash, '');
    assert.equal(await page.title(), 'IQB-Testcenter');
    assert.equal(await page.locator('[data-cy="header"] h1').count(), 0);
    assert.deepEqual(wire.starts, []);
    await codeField(page).fill('123');
    const accepted = responseFor(page, 'PUT', '/session/person', 200);
    await codeButton(page).click();
    const person = await (await accepted).json();
    await proveSession(page, fixture, person, actor);
    assert.deepEqual(person.claims.test.map(claim => claim.id), ['OWNED.LOGIN.BOOK']);
    await page.waitForURL(/\/app\/native-test\/[1-9]\d*\/u\/1$/u);
    await page.frameLocator('iframe').locator('main[data-started=true]').waitFor();
    const current = page.url();
    assert.equal(await page.title(), 'IQB-Testcenter | Owned unit');
    await page.reload();
    await page.frameLocator('iframe').locator('main[data-started=true]').waitFor();
    assert.equal(page.url(), current);
    assert.equal(await page.title(), 'IQB-Testcenter | Owned unit');
    assert.deepEqual(wire.requests, ['PUT /session/login', 'PUT /session/person']);
    assert.deepEqual(wire.starts, ['OWNED.LOGIN.BOOK']);
    console.log('native_login=direct-code-one-person-one-start-and-same-run-after-reload:passed');
    return {directCode: true, oneStart: true, sameRunAfterReload: true};
  });
}

async function secureSymbolRetry(browser, fixture) {
  return withPage(browser, {}, async (page, wire) => {
    const actor = 'owned-native-symbol-retry';
    await openName(page, fixture.base);
    assert.equal(await page.evaluate(() => isSecureContext), true);
    const nameAccess = await (await nameProbe(page, actor, 200)).json();
    assert.deepEqual(nameAccess.flags, ['codeRequired']);
    await keyButtons(page).first().waitFor();
    assert.equal(await keyButtons(page).count(), 6);
    const selected = '.selected-values fieldset button.filled';
    const press = digit => page.locator('[data-cy="code-btn-' + digit + '"]').click();
    const notPersisted = () => page.evaluate(codes =>
      [...Object.values(localStorage), ...Object.values(sessionStorage)]
        .every(value => codes.every(code => !value.includes(code))), [invalidRetryCode, validRetryCode]);
    for (const digit of invalidRetryCode.slice(0, -1)) await press(digit);
    await page.waitForFunction(({ selector, count }) => document.querySelectorAll(selector).length === count,
      { selector: selected, count: invalidRetryCode.length - 1 });
    const denied = responseFor(page, 'PUT', '/session', 400);
    await press(invalidRetryCode.at(-1));
    await denied;
    await page.locator('[data-cy="login-code-problem"]').waitFor();
    await page.locator(selected).first().waitFor({ state: 'detached' });
    assert.deepEqual(wire.starts, []);
    assert.equal(await notPersisted(), true);
    await page.screenshot({ path: join(artifacts, 'person-secure-symbols-cleared.png') });

    const accepted = responseFor(page, 'PUT', '/session', 200);
    for (const digit of validRetryCode) await press(digit);
    await proveSession(page, fixture, await (await accepted).json(), actor);
    await page.frameLocator('iframe').locator('main[data-started=true]').waitFor();
    assert.deepEqual(wire.starts, ['OWNED.LOGIN.BOOK']);
    assert.equal(await notPersisted(), true);
    assert.equal(wire.responses.filter(row => row.path === 'POST /session/person/challenge' && row.status === 200).length, 2);
    assert.equal(wire.requests.includes('POST /session/challenge'), false);
    return { actor, wrongSymbolsCleared: true, retryAccepted: true, persistedCode: false, responses: wire.responses };
  });
}

let browser;
const receipts = [];
try {
  await mkdir(artifacts, { recursive: true });
  const headful = /^(1|true|yes|on)$/iu.test(process.env.UI_SMOKE_HEADFUL || '');
  browser = await chromium.launch({
    headless: !headful, ...(process.env.UI_SMOKE_BROWSER_CHANNEL ? { channel: process.env.UI_SMOKE_BROWSER_CHANNEL } : {}),
    args: ['--host-resolver-rules=MAP testcenter-proof.insecure 127.0.0.1', '--no-proxy-server']
  });
  for (const mode of profile === '--unprotected' ? ['none'] : ['both', 'person']) {
    reportSmokePhase('native-login-' + mode + '-fixture');
    const fixture = await startFixture(mode);
    try {
      if (mode === 'none') {
        receipts.push(await scrollWelcome(browser, fixture));
        for (const theme of ['Primar', 'Sekundar', 'Erwachsene']) {
          await fixture.api('/api/v1/admin/application-settings', { themeName: theme }, 'PATCH');
          receipts.push(await insecurePassword(browser, fixture, mode, theme));
          for (const [screen, width, height] of [['desktop', 1280, 720], ['mobile', 390, 844],
            ['toolbar-small', 599, 844], ['toolbar-large', 600, 844]]) {
            reportSmokePhase('native-login-' + theme + '-' + screen);
            receipts.push(await visualLogin(browser, fixture, theme, screen, width, height));
          }
        }
        receipts.push(await sameDocumentDirectLogin(browser, fixture));
        receipts.push(await legacyDirectLifecycle(browser, fixture));
        receipts.push(await directCodeLogin(browser, fixture));
      } else if (mode === 'both') {
        receipts.push(await insecurePassword(browser, fixture, mode, 'Primar'));
      }
      reportSmokePhase('native-login-' + mode + '-secure');
      receipts.push(await secureLogin(browser, fixture, mode, 'owned-native-password', false));
      receipts.push(await secureLogin(browser, fixture, mode, 'owned-native-zero', false));
      receipts.push(await secureLogin(browser, fixture, mode, 'owned-native-both', true));
      if (mode === 'person') receipts.push(await secureSymbolRetry(browser, fixture));
      for (const keypad of [false, true]) {
        reportSmokePhase('native-login-' + mode + '-insecure-code');
        receipts.push(await insecureCode(browser, fixture, mode, keypad));
      }
    } finally { await stopNativeSmokeServer(fixture.child); }
  }
  await writeFile(join(artifacts, 'login-evidence.json'), JSON.stringify({ profile, browser: browser.version(), receipts }, null, 2) + '\n');
  console.log(JSON.stringify({ nativeParticipantLogin: profile.slice(2), browser: browser.version(), cases: receipts.length }));
} finally {
  try { await browser?.close(); }
  finally { await rm(scratch, { recursive: true, force: true }); }
}
