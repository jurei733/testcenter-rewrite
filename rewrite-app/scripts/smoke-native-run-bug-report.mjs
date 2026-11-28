import assert from 'node:assert/strict';
import {mkdtemp, readFile, rm} from 'node:fs/promises';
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
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const origin = 'http://127.0.0.1:' + server.address().port;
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
  const toggle = dialog.getByRole('button', {name: 'Fehlerbericht anzeigen', exact: true});
  const region = dialog.getByRole('region', {name: 'Bereinigter Fehlerbericht'});
  const preview = region.locator('pre');
  const reload = dialog.getByRole('button', {name: 'Schließen und neu laden', exact: true});
  const openReport = async source => {
    await source.click();
    await dialog.waitFor();
    assert.equal(await page.getByRole('dialog').count(), 1);
    assert.equal(await page.locator('iframe').evaluate(frame => frame.inert), true);
    assert.equal(await toggle.getAttribute('aria-expanded'), 'false');
    await toggle.press('Enter');
    await preview.waitFor();
    assert.equal(await dialog.getByRole('button', {name: 'Fehlerbericht ausblenden'}).getAttribute('aria-expanded'), 'true');
    await page.keyboard.press('Tab');
    assert.equal(await preview.evaluate(pre => document.activeElement === pre), true);
  };
  await openReport(firstError);
  await preview.filter({hasText: 'marker-8'}).waitFor();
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
  console.log(JSON.stringify({
    browser: browser.version(), browserChannel: channel || 'chromium', storage: 'sqlite',
    checks: ['native-player-error', 'keyboard-inspection', 'path-and-credential-redaction',
      'five-previous-errors', 'clipboard-and-download-match-preview', 'reload', 'same-actor-run-change',
      'active-logout-and-new-actor', 'no-submission']
  }));
} finally {
  await browser?.close();
  if (server) {
    await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
  await rm(scratch, {recursive: true, force: true});
}
