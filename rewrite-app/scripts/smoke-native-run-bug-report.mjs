import assert from 'node:assert/strict';
import {once} from 'node:events';
import {mkdtemp, readFile, rm} from 'node:fs/promises';
import {createServer} from 'node:http';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {chromium} from 'playwright';
import {createFirstSliceServices} from '@testcenter-rewrite-app/application';
import {createSqliteFirstSliceStorage} from '@testcenter-rewrite-app/sqlite-store';
import {BUG_REPORT_MAX_REPORT_LENGTH, productionApiRoutes} from '@testcenter-rewrite-app/contracts';
import {createProductionApiServer} from '../apps/api/dist/apps/api/src/index.js';
import {prepareOriginalXmlSchemaValidator} from '../packages/application/dist/packages/application/src/original-xml-schema.js';

const scratch = await mkdtemp(join(tmpdir(), 'testcenter-f11-'));
const database = join(scratch, 'owned.sqlite');
const actors = ['f11-owned-first', 'f11-owned-second'];
const booklets = ['F11.FIRST', 'F11.SECOND'];
const markers = [
  'SYNTHETIC_CAPABILITY_F11', 'SYNTHETIC_QUERY_F11', 'SYNTHETIC_FRAGMENT_F11',
  'SYNTHETIC_LOCAL_PATH_F11', 'SYNTHETIC_PASSWORD_F11'
];
const message = phase => [
  'Synthetic F11 player error ' + phase,
  'https://example.invalid/file/' + markers[0] + '/Resource/owned.txt?mode=' + markers[1] + '#' + markers[2],
  '/file/' + markers[0] + '/Resource/owned.txt',
  'file:///Users/' + markers[3] + '/app.js',
  'password=' + markers[4]
].join(' ');
const xml = (type, schema, body) =>
  `<${type} xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:noNamespaceSchemaLocation="https://w3id.org/iqb/spec/${schema}">${body}</${type}>`;
const listen = async server => {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return 'http://127.0.0.1:' + server.address().port;
};
const close = server => server?.listening &&
  new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));

async function checkAdminLauncherDownload(browser, origin) {
  const context = await browser.newContext({locale: 'de-DE', serviceWorkers: 'block'});
  try {
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    const submissions = [];
    page.on('request', request => {
      if (request.method() === 'POST' && request.url() === origin + productionApiRoutes.system.submitBugReport) {
        submissions.push(request);
      }
    });
    const [query, fragment] = markers.slice(1, 3);
    const secret = 'SYNTHETIC_LAUNCHER_TOKEN_F11';
    const error = 'Synthetic launcher error token=' + secret +
      ' at https://example.invalid/unit?password=' + markers[4] + '#' + fragment;
    const config = page.waitForResponse(origin + productionApiRoutes.system.getBugReportConfig);
    await page.goto(origin + '/app/ops?login=' + query + '#' + fragment);
    await page.locator('#adminUsername').waitFor();
    assert.equal(new URL(page.url()).pathname, '/app/ops');
    assert.equal((await (await config).json()).enabled, false);
    await page.evaluate(message => setTimeout(() => { throw Error(message); }, 0), error);

    const dialog = page.getByRole('dialog', {name: 'Ein unerwarteter Fehler ist aufgetreten.'});
    const preview = dialog.locator('pre');
    await preview.waitFor();
    const report = await preview.textContent();
    assert.match(report, /Synthetic launcher error token=\[REDACTED\]/);
    assert.match(report, /https:\/\/example\.invalid\/unit/);
    for (const value of [query, fragment, secret, markers[4]]) {
      assert.ok(!report.includes(value), 'Private launcher data appeared in the report');
    }
    assert.equal(await dialog.getByRole('button', {name: 'Senden', exact: true}).count(), 0);
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      dialog.getByRole('button', {name: 'Herunterladen', exact: true}).click()
    ]);
    assert.equal(download.suggestedFilename(), 'bug-report.txt');
    assert.equal(await readFile(await download.path(), 'utf8'), report);
    await dialog.getByRole('button', {name: 'Schließen', exact: true}).click();
    await dialog.waitFor({state: 'detached'});
    assert.deepEqual(submissions, []);
  } finally {
    await context.close();
  }
}

async function checkPublicLauncherNavigation(browser, origin) {
  const context = await browser.newContext({viewport: {width: 390, height: 844}});
  try {
    const page = await context.newPage();
    const submitPath = productionApiRoutes.system.submitBugReport;
    const submissions = [];
    page.on('request', request => {
      if (request.method() === 'POST' && new URL(request.url()).pathname === submitPath) submissions.push(request);
    });
    const secret = 'SYNTHETIC_PUBLIC_LAUNCHER_TOKEN_F11';
    const firstError = 'Synthetic public launcher error token=' + secret;
    const login = page.getByRole('textbox', {name: 'Anmeldename', exact: true});
    const privacy = url => url.pathname === '/app/native-info/privacy';
    await page.goto(origin + '/app/native-start/login?token=' + secret);
    await login.waitFor();
    const notice = page.getByRole('link', {name: 'Datenschutz', exact: true});
    await notice.click();
    await page.waitForURL(privacy);
    await page.goBack();
    await login.waitFor();
    await page.evaluate(message => setTimeout(() => { throw Error(message); }, 0), firstError);

    const dialog = page.getByRole('dialog', {name: 'Ein unerwarteter Fehler ist aufgetreten.'});
    const preview = dialog.locator('pre');
    await preview.waitFor();
    const report = await preview.textContent();
    assert.match(report, /Synthetic public launcher error token=\[REDACTED\]/);
    assert.match(report, /^Build: main-[A-Z0-9]{8}$/m);
    assert.ok(!report.includes(secret));
    await page.waitForFunction(() => document.activeElement?.id === 'bugReportCloseButton');

    await page.goForward();
    await page.waitForURL(privacy);
    await dialog.waitFor({state: 'detached'});
    const secondError = 'Synthetic error on the privacy notice';
    await page.evaluate(message => setTimeout(() => { throw Error(message); }, 0), secondError);
    await preview.waitFor();
    const nextReport = await preview.textContent();
    assert.match(nextReport, /Synthetic error on the privacy notice/);
    assert.doesNotMatch(nextReport, /Synthetic public launcher error/);
    assert.deepEqual(submissions, []);
  } finally {
    await context.close();
  }
}

async function checkReplacementConfirmation(browser) {
  const repository = 'synthetic-owner/f11-smoke';
  const token = 'synthetic-f11-loopback';
  const providerPath = `/repos/${repository}/issues`;
  const issueUrl = `https://github.com/${repository}/issues/1`;
  const submitPath = productionApiRoutes.system.submitBugReport;
  const apiPosts = [], providerPosts = [], unexpectedRequests = [];
  const originalFetch = globalThis.fetch;
  const provider = createServer(async (request, response) => {
    try {
      assert.equal(request.method, 'POST');
      assert.equal(request.url, providerPath);
      assert.equal(request.headers.authorization, 'Bearer ' + token);
      const chunks = [];
      for await (const chunk of request) chunks.push(chunk);
      providerPosts.push(JSON.parse(Buffer.concat(chunks).toString()).body);
      response.writeHead(201, {'content-type': 'application/json'}).end(JSON.stringify({html_url: issueUrl}));
    } catch (error) {
      response.writeHead(500).end();
      unexpectedRequests.push(error.message);
    }
  });
  let api;
  try {
    const providerOrigin = await listen(provider);
    globalThis.fetch = (input, options) => {
      if (input === 'https://api.github.com' + providerPath && options?.method === 'POST') {
        return originalFetch(providerOrigin + providerPath, {...options, redirect: 'error'});
      }
      unexpectedRequests.push(String(input));
      throw Error('Unexpected server fetch in F11 smoke');
    };
    Object.assign(process.env, {
      FIRST_SLICE_STORE: 'memory', FIRST_SLICE_XML_SCHEMA_DOWNLOAD: 'false',
      BUG_REPORT_GITHUB_REPOSITORY: repository, BUG_REPORT_GITHUB_TOKEN: token
    });
    api = await createProductionApiServer();
    api.prependListener('request', (request, response) => {
      if (request.method !== 'POST' || request.url !== submitPath) return;
      const post = {status: null};
      apiPosts.push(post);
      response.once('finish', () => { post.status = response.statusCode; });
    });
    const origin = await listen(api);

    for (const input of ['touch', 'mouse', 'space']) {
      apiPosts.length = providerPosts.length = 0;
      const touch = input === 'touch';
      const viewport = touch ? {width: 390, height: 844} : {width: 1280, height: 850};
      const context = await browser.newContext({
        locale: 'de-DE', viewport, isMobile: touch, hasTouch: touch, serviceWorkers: 'block'
      });
      try {
        await context.route('**/*', route => {
          const requestOrigin = new URL(route.request().url()).origin;
          if (requestOrigin === origin) return route.continue();
          unexpectedRequests.push(requestOrigin);
          return route.abort('blockedbyclient');
        });
        const page = await context.newPage();
        page.setDefaultTimeout(15000);
        const browserPosts = [];
        const isSubmission = request => request.method() === 'POST' && request.url() === origin + submitPath;
        page.on('request', request => {
          if (isSubmission(request)) browserPosts.push(request.postDataJSON().report);
        });
        const counts = () => ({browser: browserPosts.length, api: apiPosts.length, provider: providerPosts.length});
        const zero = {browser: 0, api: 0, provider: 0};
        const config = page.waitForResponse(origin + productionApiRoutes.system.getBugReportConfig);
        await page.goto(origin + '/app/ops');
        await page.locator('#adminUsername').waitFor();
        assert.equal(new URL(page.url()).pathname, '/app/ops');
        assert.deepEqual(await (await config).json(), {enabled: true, target: repository});
        const dialog = page.getByRole('dialog', {name: 'Ein unerwarteter Fehler ist aufgetreten.'});
        const preview = dialog.locator('pre');
        const send = dialog.getByRole('button', {name: 'Senden', exact: true});
        const trigger = async label => {
          const message = 'Synthetic F11 confirmation ' + label;
          await page.evaluate(message => setTimeout(() => { throw Error(message); }, 0), message);
          await preview.filter({hasText: '## Message\n' + message}).waitFor();
          assert.equal(await send.getAttribute('aria-disabled'), 'false');
          return preview.textContent();
        };
        const previewA = await trigger('A');
        const sendA = await send.elementHandle();
        await sendA.evaluate(button => {
          const events = window.f11ConfirmationEvents = [];
          const record = event => {
            const current = document.getElementById(button.id);
            events.push({
              type: event.type, trusted: event.isTrusted, key: event.key, pointerType: event.pointerType,
              preview: current === button ? 'A' : 'B',
              target: event.target === button ? 'A' : event.target === current ? 'B' : 'other'
            });
          };
          for (const type of ['pointerdown', 'pointerup', 'keydown', 'keyup', 'touchend', 'click']) {
            document.addEventListener(type, record, true);
          }
          // Chrome can deliver touchend to the detached A button and then click B.
          button.addEventListener('touchend', event => { if (!button.isConnected) record(event); });
        });
        await send.scrollIntoViewIfNeeded();
        const box = await send.boundingBox();
        const point = {x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2)};
        const assertHit = () => send.evaluate((button, {x, y}) =>
          button.contains(document.elementFromPoint(x, y)), point).then(hit => {
          assert.ok(hit, `${input}: stationary pointer must hit the current Send button`);
        });
        if (input !== 'space') await assertHit();
        const cdp = touch ? await context.newCDPSession(page) : undefined;
        const down = {
          touch: () => cdp.send('Input.dispatchTouchEvent', {type: 'touchStart', touchPoints: [point]}),
          mouse: async () => { await page.mouse.move(point.x, point.y); await page.mouse.down(); },
          space: async () => { await send.focus(); await page.keyboard.down('Space'); }
        }[input];
        const up = {
          touch: () => cdp.send('Input.dispatchTouchEvent', {type: 'touchEnd', touchPoints: []}),
          mouse: () => page.mouse.up(),
          space: () => page.keyboard.up('Space')
        }[input];

        await down();
        const previewB = await trigger('B');
        assert.notEqual(previewB, previewA);
        if (input !== 'space') await assertHit();
        const beforeRelease = counts();
        assert.deepEqual(beforeRelease, zero, `${input}: no submission before release`);
        // Keep B visible and observe native click synthesis after the stale release.
        const staleSubmission = page.waitForResponse(response => isSubmission(response.request()), {timeout: 750})
          .catch(error => { if (error.name === 'TimeoutError') return null; throw error; });
        await up();
        const staleResponse = await staleSubmission;
        const afterStaleRelease = counts();
        const staleEvents = await page.evaluate(() => window.f11ConfirmationEvents);
        const space = input === 'space';
        assert.ok(staleEvents.some(event => event.trusted && event.preview === 'A' && event.target === 'A' &&
          (space ? event.type === 'keydown' && event.key === ' ' :
            event.type === 'pointerdown' && event.pointerType === input)), `${input}: press must start in A`);
        assert.ok(staleEvents.some(event => event.trusted && event.preview === 'B' &&
          (space ? event.type === 'keyup' && event.key === ' ' :
            touch ? event.type === 'touchend' && event.target === 'A' :
              event.type === 'pointerup' && event.pointerType === 'mouse' && event.target === 'B')),
        `${input}: release must arrive while B is visible`);
        const evidence = {check: 'replacement-confirmation', input, viewport, beforeRelease, afterStaleRelease,
          staleStatus: staleResponse?.status() ?? null,
          staleClickOnB: staleEvents.some(event => event.trusted && event.type === 'click' && event.target === 'B'),
          staleSentPreviewB: browserPosts.includes(previewB) && providerPosts.includes(previewB.trim())};
        if (staleResponse || Object.values(afterStaleRelease).some(Boolean)) console.log(JSON.stringify(evidence));
        assert.deepEqual(afterStaleRelease, zero, `${input}: stale release must not submit B`);
        assert.equal(staleResponse, null);

        const freshSubmission = page.waitForResponse(response => isSubmission(response.request()));
        await down();
        await up();
        const status = (await freshSubmission).status();
        assert.equal(status, 201);
        const issue = dialog.getByRole('link', {name: 'Gesendeten Bericht öffnen'});
        assert.equal(await issue.getAttribute('href'), issueUrl);
        const events = await page.evaluate(() => window.f11ConfirmationEvents);
        const freshClickOnB = events.slice(staleEvents.length).some(event =>
          event.trusted && event.type === 'click' && event.preview === 'B' && event.target === 'B');
        assert.ok(freshClickOnB, `${input}: new confirmation must click B`);
        assert.deepEqual(browserPosts, [previewB]);
        assert.deepEqual(apiPosts, [{status: 201}]);
        assert.deepEqual(providerPosts, [previewB.trim()]);
        console.log(JSON.stringify({
          ...evidence, afterFreshConfirmation: counts(), freshStatus: status, freshClickOnB, sentPreviewB: true
        }));
      } finally {
        await context.close();
      }
    }
    assert.deepEqual(unexpectedRequests, []);
  } finally {
    await Promise.all([close(api), close(provider)]);
    globalThis.fetch = originalFetch;
  }
}

let server, browser;
try {
  const validator = await prepareOriginalXmlSchemaValidator(
    process.env.FIRST_SLICE_XML_SCHEMA_CACHE || '.data/original-xml-schemas', false
  );
  const storage = createSqliteFirstSliceStorage(database);
  try {
    const services = createFirstSliceServices({
      repository: storage.repository, originalXmlSchemaValidator: validator, xmlSchemaProfile: 'original-19'
    });
    const tenant = await services.platform.createTenant({tenantKey: 'f11-owned', displayName: 'F11'});
    const workspace = await services.platform.createWorkspace({
      tenantKey: tenant.tenantKey, workspaceKey: 'f11-owned', displayName: 'F11'
    });
    const scope = {tenantKey: tenant.tenantKey, workspaceKey: workspace.workspaceKey};
    const upload = (fileName, sourceDocument, mediaType = 'application/xml') =>
      services.contentIntake.uploadWorkspaceFile({...scope, fileName, sourceDocument, mediaType});
    await upload('player.html', `<!doctype html><html><script type="application/ld+json">
      {"$schema":"https://raw.githubusercontent.com/verona-interfaces/metadata/master/verona-module-metadata.json","id":"owned-player","version":"1.2.3","specVersion":"6.0","metadataVersion":"2.0","type":"player","name":[{"lang":"de","value":"F11 Player"}]}
      </script><body>
      <button disabled>Trigger owned F11 error</button>
      <button disabled>Trigger replacement F11 error</button>
      <button disabled>Trigger F11 error with follow-up</button>
      <script>
      let sessionId;
      const [first, replacement, followUp] = document.querySelectorAll('button');
      addEventListener('message', event => {
        if (event.source !== parent || event.data?.type !== 'vopStartCommand') return;
        sessionId = event.data.sessionId;
        first.disabled = replacement.disabled = followUp.disabled = false;
      });
      const report = message => parent.postMessage({
        type: 'vopRuntimeErrorNotification', sessionId, code: 'runtime-error', message
      }, '*');
      first.addEventListener('click', () => {
        for (let index = 1; index <= 8; index++) {
          setTimeout(() => report(${JSON.stringify(message('owned'))} + ' marker-' + index), (index - 1) * 60);
        }
      });
      replacement.addEventListener('click', () => report(${JSON.stringify(message('replacement'))}));
      followUp.addEventListener('click', () => {
        report(${JSON.stringify(message('replacement'))});
        setTimeout(() => report('Late synthetic diagnostic from the revoked actor'), 3000);
      });
      parent.postMessage({type:'vopReadyNotification',metadata:{specVersion:'6.0'}},'*');
      </script></body></html>`, 'text/html');
    await upload('unit.xml', xml('Unit', 'unit-xml/17.6',
      '<Metadata><Id>F11.UNIT</Id><Label>F11 Unit</Label></Metadata><Definition player="owned-player@1.2.3">F11</Definition>'));
    for (const id of booklets) {
      await upload(id + '.xml', xml('Booklet', 'testcenter-booklet-xml/18.0',
        `<Metadata><Id>${id}</Id><Label>${id}</Label></Metadata>
        <BookletConfig><Config key="browserBehaviour">standard</Config></BookletConfig>
        <Units><Unit id="F11.UNIT" label="F11 Unit"/></Units>`));
    }
    const logins = actors.map(name => `<Login name="${name}" mode="run-hot-return">${booklets.map(id => `<Booklet>${id}</Booklet>`).join('')}</Login>`).join('');
    await services.workspaceAdminRead.importParticipantRoster({
      ...scope, rosterText: xml('Testtakers', 'testcenter-testtaker-xml/18.0',
        `<Metadata/><Group id="F11.OWNED" label="F11 synthetic group">${logins}</Group>`)
    });
  } finally {
    await storage.shutdown();
  }

  Object.assign(process.env, {
    FIRST_SLICE_STORE: 'sqlite', FIRST_SLICE_SQLITE_FILE: database,
    FIRST_SLICE_BOOTSTRAP_DEMO: 'false', FIRST_SLICE_XML_SCHEMA_PROFILE: 'original-19',
    FIRST_SLICE_OPERATOR_AUTH_REQUIRED: 'true', FIRST_SLICE_PROOF_OF_WORK_SCOPES: '',
    REQUIRE_LOGIN_PASSWORD: 'false', BUG_REPORT_GITHUB_REPOSITORY: '', BUG_REPORT_GITHUB_TOKEN: ''
  });
  server = await createProductionApiServer();
  const origin = await listen(server);
  const channel = process.env.UI_SMOKE_BROWSER_CHANNEL || undefined;
  browser = await chromium.launch({headless: true, channel});
  const context = await browser.newContext({locale: 'de-DE', permissions: ['clipboard-read', 'clipboard-write']});
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  const pageErrors = [];
  const submissions = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  page.on('request', request => {
    if (request.method() === 'POST' && new URL(request.url()).pathname === productionApiRoutes.system.submitBugReport) {
      submissions.push(request.method());
    }
  });
  const login = async actor => {
    await page.getByRole('textbox', {name: 'Anmeldename', exact: true}).fill(actor);
    await page.locator('[data-cy=login-user]').click();
    await page.locator('[data-cy="booklet-F11.FIRST"]').waitFor();
  };
  const enter = async id => {
    await page.locator(`[data-cy="booklet-${id}"]`).getByRole('button', {name: 'Starten', exact: true}).click();
    await page.waitForURL(/\/native-test\/\d+\/u\/1/);
  };
  await page.goto(origin + '/app/native-start?ui=original');
  await login(actors[0]);
  await enter(booklets[0]);
  await page.evaluate(([query, fragment]) => {
    const url = new URL(location.href);
    url.searchParams.set('mode', query);
    url.hash = fragment;
    history.replaceState(history.state, '', url);
  }, markers.slice(1, 3));
  const player = page.frameLocator('iframe');
  const firstError = player.getByRole('button', {name: 'Trigger owned F11 error'});
  const replacementError = player.getByRole('button', {name: 'Trigger replacement F11 error'});
  const dialog = page.getByRole('dialog').filter({hasText: 'Fehler beim Abspielen der Aufgabe'});
  const details = dialog.getByRole('button', {name: 'Fehlerdetails', exact: true});
  const toggle = dialog.getByRole('button', {name: 'Fehlerbericht anzeigen', exact: true});
  const region = dialog.getByRole('region', {name: 'Bereinigter Fehlerbericht'});
  const preview = region.locator('pre');
  const reload = dialog.getByRole('button', {name: 'Schließen und neu laden', exact: true});
  const openReport = async source => {
    await source.click();
    await dialog.waitFor();
    assert.equal(await page.getByRole('dialog').count(), 1);
    assert.equal(await page.locator('iframe').evaluate(frame => frame.inert), true);
    await toggle.waitFor({state: 'hidden'});
    await details.press('Enter');
    await toggle.waitFor();
    assert.equal(await toggle.getAttribute('aria-expanded'), 'false');
    await toggle.press('Enter');
    await preview.waitFor();
    assert.equal(await dialog.getByRole('button', {name: 'Fehlerbericht ausblenden'}).getAttribute('aria-expanded'), 'true');
    await page.keyboard.press('Tab');
    assert.equal(await preview.evaluate(pre => document.activeElement === pre), true);
  };
  await openReport(firstError);
  await preview.filter({hasText: 'marker-8'}).waitFor();
  const outsideRun = 'Synthetic unowned window error during a native run';
  const observedGlobalError = page.waitForEvent('console', event => event.type() === 'error' && event.text().includes(outsideRun));
  await page.evaluate(message => setTimeout(() => { throw Error(message); }, 0), outsideRun);
  await observedGlobalError;
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  assert.equal(await page.getByRole('dialog').count(), 1);
  assert.equal(await preview.evaluate(pre => document.activeElement === pre), true);
  assert.match(await dialog.locator('mat-expansion-panel h3 + p').first().textContent(), /marker-1$/);
  const report = await preview.textContent();
  assert.match(report, /^Error ID: [a-f0-9-]{36}$/m);
  assert.match(report, /^Timestamp: \d{4}-\d\d-\d\dT\d\d:\d\d:\d\d.*Z$/m);
  assert.match(report, /^Build: main-[A-Z0-9]{8}$/m);
  assert.match(report, /^Browser \/ device: .*Chrome\//m);
  assert.ok(report.includes('URL: ' + origin + '/app/native-test/[test]/u/[unit]\n'));
  assert.match(report, /^## Stack$/m);
  assert.match(report, /chunk-[A-Z0-9]{8}\.js:\d+:\d+/);
  assert.match(report, /\[Pfad entfernt\]/);
  assert.match(report, /password=\[REDACTED\]/);
  assert.ok(report.includes('marker-8'));
  for (const privateValue of [...markers, ...actors, ...booklets, 'F11 synthetic group']) {
    assert.ok(!report.includes(privateValue), 'Private or synthetic input appeared in the report');
  }
  assert.ok(report.length <= BUG_REPORT_MAX_REPORT_LENGTH);
  const previous = report.split('## Previous errors\n')[1];
  assert.deepEqual([...previous.matchAll(/marker-(\d)/g)].map(match => Number(match[1])), [3, 4, 5, 6, 7]);

  await region.getByRole('button', {name: 'Kopieren', exact: true}).press('Enter');
  await region.getByRole('status').filter({hasText: 'Fehlerbericht kopiert.'}).waitFor();
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()), report);
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    region.getByRole('button', {name: 'Herunterladen', exact: true}).press('Enter')
  ]);
  assert.equal(download.suggestedFilename(), 'bug-report.txt');
  assert.equal(await readFile(await download.path(), 'utf8'), report);

  const firstRun = new URL(page.url()).pathname;
  await Promise.all([page.waitForEvent('load'), reload.click()]);
  await firstError.waitFor();
  assert.equal(new URL(page.url()).pathname, firstRun);
  await dialog.waitFor({state: 'detached'});
  await openReport(firstError);
  await preview.filter({hasText: 'marker-8'}).waitFor();
  // Choose the starter from Chrome's back history while the error report is open.
  await page.evaluate(() => { window.f11SameDocument = true; });
  const cdp = await context.newCDPSession(page);
  const {currentIndex, entries} = await cdp.send('Page.getNavigationHistory');
  const starter = entries.slice(0, currentIndex).findLast(entry => new URL(entry.url).pathname === '/app/native-start');
  assert.ok(starter, 'The native starter must be in browser history');
  await Promise.all([
    page.waitForURL(/\/native-start(?:\?|$)/, {waitUntil: 'commit'}),
    cdp.send('Page.navigateToHistoryEntry', {entryId: starter.id})
  ]);
  await cdp.detach();
  assert.equal(await page.evaluate(() => window.f11SameDocument), true);
  await dialog.waitFor({state: 'detached'});
  assert.equal(await page.locator('#native-run-bug-report').count(), 0);
  await enter(booklets[1]);
  assert.notEqual(new URL(page.url()).pathname, firstRun);
  await openReport(player.getByRole('button', {name: 'Trigger F11 error with follow-up'}));
  assert.match(await preview.textContent(), /Synthetic F11 player error replacement/);
  assert.doesNotMatch(await preview.textContent(), /marker-8|Previous errors/);

  // Revoke this synthetic actor via the real native Logout API while its report is open.
  const [revoked, rejectedFollowUp] = await Promise.all([
    page.evaluate(async () => {
      const token = localStorage.getItem('testcenter-native-monitor-session');
      return (await fetch('/session', {method: 'DELETE', headers: {AuthToken: token}})).status;
    }),
    page.waitForResponse(response => {
      const path = new URL(response.url()).pathname;
      return /\/test\/\d+\/unit\/[^/]+\/log$/.test(path) && [401, 403].includes(response.status());
    })
  ]);
  assert.ok(revoked >= 200 && revoked < 300);
  assert.ok(rejectedFollowUp);
  await page.getByRole('button', {name: 'Anmelden', exact: true}).waitFor();
  await dialog.waitFor({state: 'detached'});
  assert.equal(await page.locator('#native-run-bug-report').count(), 0);
  await page.getByRole('button', {name: 'Anmelden', exact: true}).click();
  await login(actors[1]);
  await enter(booklets[0]);
  await openReport(replacementError);
  assert.match(await preview.textContent(), /Synthetic F11 player error replacement/);
  assert.doesNotMatch(await preview.textContent(), /marker-8|Previous errors/);
  assert.deepEqual(pageErrors, []);
  assert.deepEqual(submissions, []);
  await context.close();
  await checkAdminLauncherDownload(browser, origin);
  await checkPublicLauncherNavigation(browser, origin);
  await checkReplacementConfirmation(browser);
  console.log(JSON.stringify({
    browser: browser.version(), browserChannel: channel || 'chromium', storage: 'sqlite',
    checks: ['native-player-error', 'keyboard-inspection', 'path-and-credential-redaction',
      'five-previous-errors', 'clipboard-and-download-match-preview', 'reload', 'same-actor-run-change',
      'active-logout-and-new-actor', 'no-submission', 'admin-launcher-redacted-download',
      'public-launcher-navigation', 'native-run-dialog-ownership', 'replacement-confirmation']
  }));
} finally {
  await browser?.close();
  await close(server);
  await rm(scratch, {recursive: true, force: true});
}
