import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
import { resolveParticipantCustomText } from '@testcenter-rewrite-app/contracts';
import { stopNativeSmokeServer } from './native-monitor-smoke-io.mjs';
import { raceWithSmokeDeadline } from './smoke-deadline.mjs';
import { reportSmokePhase } from './supervised-smoke.mjs';

const root = await mkdtemp(join(tmpdir(), 'owned-native-offline-shell-'));
const apiModule = pathToFileURL(resolve('apps/api/dist/apps/api/src/index.js'));
const ownership = new URL('./native-monitor-smoke-io.mjs', import.meta.url);
const child = spawn(process.execPath, ['--input-type=module', '-e', `
  import { createProductionApiServer } from ${JSON.stringify(apiModule.href)};
  import { bindNativeSmokeServerOwner } from ${JSON.stringify(ownership.href)};
  const server = await createProductionApiServer();
  bindNativeSmokeServerOwner(server);
  server.listen(0, '127.0.0.1', () => process.send({ port: server.address().port }));
`], {
  env: { ...process.env, FIRST_SLICE_STORE: 'sqlite', FIRST_SLICE_SQLITE_FILE: join(root, 'owned.sqlite'),
    FIRST_SLICE_BOOTSTRAP_DEMO: 'false', FIRST_SLICE_OPERATOR_AUTH_REQUIRED: 'true' },
  stdio: ['ignore', 'ignore', 'inherit', 'ipc']
});

const listening = new Promise((resolvePort, reject) => {
  child.once('error', reject);
  child.once('exit', code => reject(new Error(`Native shell API exited before startup (${code}).`)));
  child.once('message', ({ port }) => resolvePort(port));
});
const entryPath = '/app/native-start/login';
const pendingLogin = async page => {
  const login = page.locator('app-native-participant-entry');
  await login.getByRole('heading', { name: 'Anmeldenamen eingeben' }).waitFor();
  assert.equal(await login.getByRole('textbox', { name: 'Anmeldename' }).inputValue(), '');
  assert.equal(await login.getByRole('button', { name: 'Weiter', exact: true }).isDisabled(), true);
  await login.getByText(resolveParticipantCustomText({}, 'login_sidepanel_subtitle'), { exact: true }).waitFor();
};

const shellUrls = page => page.evaluate(async () => {
  const name = (await caches.keys()).find(key => key.startsWith('testcenter-rewrite-app-shell-'));
  if (!name) return [];
  return (await (await caches.open(name)).keys()).map(request => request.url);
});

// Keep the quota override on the disposable local origin in this browser context.
const checkFullShellCache = async (page, base) => {
  await page.goto(base + entryPath);
  await page.waitForFunction(() => navigator.serviceWorker.controller?.state === 'activated');
  await page.reload({ waitUntil: 'networkidle' });
  await pendingLogin(page);
  const cached = await shellUrls(page);
  assert.ok(cached.length);
  const cdp = await page.context().newCDPSession(page);
  const loaded = new Set();
  const observe = response => {
    if (response.fromServiceWorker() && response.ok() && response.url().startsWith(base + '/app/chunk-') &&
        !cached.includes(response.url())) loaded.add(response.url());
  };
  page.on('response', observe);
  try {
    await cdp.send('Storage.overrideQuotaForOrigin', { origin: base, quotaSize: 1024 });
    const { usage, quota, overrideActive } = await cdp.send('Storage.getUsageAndQuota', { origin: base });
    assert.ok(overrideActive && usage > quota);
    const write = await page.evaluate(async () => {
      const key = 'native-quota-probe';
      try {
        const probe = await caches.open(key);
        await probe.put('./quota-probe', new Response(new Uint8Array(256 * 1024)));
        return 'stored';
      } catch (error) {
        return error.name;
      } finally {
        await caches.delete(key);
      }
    });
    assert.equal(write, 'QuotaExceededError');
    await page.goto(base + '/app/r/check-starter', { waitUntil: 'domcontentloaded' });
    await page.getByText('Hier können Sie ermitteln', { exact: false }).waitFor();
    assert.ok(loaded.size, 'The system check needs a module absent from the previous shell.');
    assert.equal(new URL(page.url()).pathname, '/app/r/check-starter');
  } finally {
    page.off('response', observe);
    await cdp.send('Storage.overrideQuotaForOrigin', { origin: base });
    await cdp.detach();
  }
  await page.goto(base + entryPath);
  await pendingLogin(page);
  console.log('native_full_shell_cache=quota-denied,uncached-system-check,login-restored');
};

let browser;
let context;
try {
  reportSmokePhase('native-front-door');
  const port = await raceWithSmokeDeadline(listening, 20_000, () => { throw new Error('Native shell API did not start.'); });
  assert.ok(Number.isInteger(port) && port > 0);
  const base = `http://127.0.0.1:${port}`;
  const manifestResponse = await fetch(`${base}/app/manifest.webmanifest`);
  assert.equal(manifestResponse.status, 200);
  const manifest = await manifestResponse.json();
  assert.equal(manifest.start_url, '/app/native-start/dispatch');
  const headful = ['1', 'true', 'yes', 'on'].includes((process.env.UI_SMOKE_HEADFUL ?? '').toLowerCase());
  browser = await chromium.launch({
    headless: !headful,
    channel: process.env.UI_SMOKE_BROWSER_CHANNEL || undefined
  });
  context = await browser.newContext({ serviceWorkers: 'allow', locale: 'de-DE' });
  await context.addInitScript(() => localStorage.setItem('testcenter-interface-mode', 'rewrite'));
  const page = await context.newPage();
  page.setDefaultTimeout(15_000);

  const retainedEntryRoutes = [
    ['/app/', '/app/native-start/dispatch', 'app-native-participant-entry'],
    [manifest.start_url, manifest.start_url, 'app-native-participant-entry'],
    ['/app/home?ui=rewrite', '/app/native-start/dispatch', 'app-native-participant-entry'],
    ['/app/participant?ui=rewrite', '/app/native-start/dispatch', 'app-native-participant-entry'],
    ['/app/runtime?ui=rewrite', '/app/native-start/starter', 'app-native-participant-entry'],
    ['/app/workspace?ui=rewrite', '/app/ops', 'app-original-admin-login'],
    ['/app/content?ui=rewrite', '/app/ops', 'app-original-admin-login'],
    ['/app/ops?ui=rewrite', '/app/ops', 'app-original-admin-login'],
    ['/app/system-check?ui=rewrite', '/app/r/check-starter', 'app-native-system-check-starter'],
    ['/app/privacy?ui=rewrite', '/app/native-info/privacy', 'app-native-public-info-page']
  ];
  for (const [entry, destination, component] of retainedEntryRoutes) {
    await page.goto(base + entry, { waitUntil: 'domcontentloaded' });
    await page.waitForURL(url => url.origin === base && url.pathname === destination);
    await page.locator(component).waitFor({ state: 'attached' });
    assert.equal(await page.evaluate(() => document.documentElement.dataset.interfaceMode), 'original');
  }

  await page.goto(`${base}/app/#/r/login`, { waitUntil: 'domcontentloaded' });
  await page.waitForURL(`${base}${entryPath}`);
  await pendingLogin(page);
  const protectedTest = await context.request.get(`${base}/test/1`);
  assert.equal(protectedTest.status(), 401, 'Starting the public shell leaves native test data protected.');
  assert.match(protectedTest.headers()['cache-control'], /(?:^|,\s*)no-store(?:,|$)/u);
  await page.waitForFunction(() => navigator.serviceWorker.controller?.state === 'activated');
  assert.equal(await page.evaluate(async () => (await navigator.serviceWorker.ready).scope), `${base}/app/`);
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  await pendingLogin(page);

  reportSmokePhase('native-offline-shell');
  await context.setOffline(true);
  const response = await page.reload({ waitUntil: 'domcontentloaded' });
  assert.equal(response?.fromServiceWorker(), true, 'An offline native login shell comes from the service worker.');
  assert.equal(response?.status(), 200);
  await page.waitForURL(`${base}${entryPath}`);
  await pendingLogin(page);
  assert.equal(await page.evaluate(() => navigator.onLine), false);
  const notice = page.locator('.offline-shell-banner[role="status"]');
  await notice.waitFor();
  assert.equal(await notice.getAttribute('aria-live'), 'polite');
  assert.match(await notice.locator('strong').innerText(), /^Offline\b/u);
  assert.equal(await notice.locator('span').innerText(),
    'Die Oberfläche ist verfügbar. Für Anmeldung, Testinhalte und Speichern ist eine Internetverbindung erforderlich.');

  const shellCache = await shellUrls(page);
  assert.ok(shellCache.some(url => /\/app\/chunk-[^/]+\.js$/u.test(url)));
  assert.ok(shellCache.every(url => url.startsWith(`${base}/app/`)), 'The shell cache excludes API and participant data.');
  const unavailable = await page.evaluate(async () => {
    const urls = ['/system/config', '/test/1'];
    return Promise.all(urls.map(url => fetch(url, { cache: 'no-store' }).then(() => false, () => true)));
  });
  assert.deepEqual(unavailable, [true, true], 'Native API requests stay offline rather than using a shell response.');

  reportSmokePhase('native-online-recovery');
  const restoredInstallation = page.waitForResponse(response => {
    const url = new URL(response.url());
    return url.origin === base && url.pathname === '/sys-check-mode' && response.ok();
  });
  await context.setOffline(false);
  await page.waitForFunction(() => navigator.onLine);
  await notice.waitFor({ state: 'hidden' });
  await restoredInstallation;
  assert.equal(await page.evaluate(async () => (await fetch('/system/config', { cache: 'no-store' })).status), 200);
  try {
    await pendingLogin(page);
    await page.getByRole('textbox', { name: 'Anmeldename' }).click();
    assert.equal(await page.getByRole('textbox', { name: 'Anmeldename' }).evaluate(field => document.activeElement === field), true);
  } catch (error) {
    console.error('Native login did not recover:', await page.evaluate(() => ({
      path: location.pathname,
      online: navigator.onLine,
      dialog: document.querySelector('[role="dialog"]')?.textContent?.trim().slice(0, 1000),
      status: document.querySelector('[role="status"]')?.textContent?.trim()
    })));
    throw error;
  }
  console.log('native_offline_shell=retained-entry-routes,legacy-entry,protected-api,service-worker-shell,no-cached-api,online-recovery');
  // The earlier navigation checks already visited the check selection.
  // Start without any of its modules in this profile.
  reportSmokePhase('native-full-shell-cache');
  const quotaContext = await browser.newContext({ serviceWorkers: 'allow', locale: 'de-DE' });
  try {
    const firstVisit = await quotaContext.newPage();
    firstVisit.setDefaultTimeout(15_000);
    await checkFullShellCache(firstVisit, base);
  } finally {
    await quotaContext.close();
  }
} finally {
  try {
    await context?.close();
  } finally {
    try { await browser?.close(); }
    finally {
      try { await stopNativeSmokeServer(child); }
      finally { await rm(root, { recursive: true, force: true }); }
    }
  }
}
