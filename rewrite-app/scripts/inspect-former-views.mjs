import assert from 'node:assert/strict';
import {readFile, writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {withOwnedNativeParticipantBrowser} from './native-participant-browser-fixture.mjs';

const stats = JSON.parse(await readFile(process.env.BUILD_STATS ?? 'dist/apps/web/stats.json', 'utf8'));
const operator = 'ops?returnUrl=%2Foperator-start';
const destinations = {
  runtime: 'native-start/starter',
  participant: 'native-start/dispatch',
  workspace: operator,
  content: operator,
  '#/r/login': 'native-start/login',
  '#/r/admin-login': 'ops?ui=original&legacyLogin=1',
  'ops?ui=original': 'ops?ui=original',
  'native-start/dispatch': 'native-start/dispatch',
  'operator-start': operator,
  'native-start/starter': 'native-start/starter'
};
const prefix = 'apps/web/src/app/';
const former = ['runtime', 'participant', 'workspace', 'content'].map(name => prefix + name + '-view.facade.ts');
const included = Object.keys(stats.inputs).filter(path => former.includes(path));
const shell = new Set(Object.keys(stats.outputs));

async function inspect(browser, base, start, target) {
  const page = await browser.newPage({locale: 'de-DE'});
  const errors = [];
  let tests = 0;
  page.on('request', request => {
    if (request.method() === 'PUT' && new URL(request.url()).pathname === '/test') tests++;
  });
  page.on('pageerror', reason => errors.push(reason.message));
  try {
    await page.coverage.startJSCoverage({resetOnNavigation: false});
    const response = await page.goto(base + '/app/' + start, {waitUntil: 'networkidle'});
    assert.equal(response.status(), 200);
    const admin = target.startsWith('ops?');
    await page.locator(admin ? '#adminUsername' : '[data-cy=login-user]').waitFor({state: 'visible'});
    if (admin) await page.locator('#adminPassword').waitFor({state: 'visible'});
    assert.equal(page.url(), base + '/app/' + target);
    assert.deepEqual(errors, []);

    // Only include scripts parsed by the page. A service worker prefetch
    // or a filename in an import map is not proof of page execution.
    const parsed = (await page.coverage.stopJSCoverage())
      .filter(script => script.url.startsWith(base + '/app/') &&
        script.functions.some(fn => fn.ranges.some(range => range.count > 0)))
      .map(script => new URL(script.url).pathname.slice('/app/'.length))
      .filter(path => path.endsWith('.js'));
    const scripts = [...new Set(parsed)].sort();
    for (const file of scripts) assert.ok(shell.has(file), 'Mismatched build statistics for ' + file);
    const entries = scripts.flatMap(file => stats.outputs[file].entryPoint ?? []).sort();
    const modules = new Set(scripts.flatMap(file => Object.keys(stats.outputs[file].inputs)));
    const expected = admin ? 'original-admin-login.component.ts' : 'native-participant/native-participant-entry.component.ts';
    assert.ok(modules.has(prefix + expected), start + ' should load ' + expected);
    if (admin) assert.ok(modules.has(prefix + 'ops-view.facade.ts'));
    const codingEngine = modules.has('node_modules/@iqb/responses/index.js');
    const runController = modules.has(prefix + 'native-participant/test-controller/services/test-controller.service.ts');
    assert.equal(codingEngine, !admin, start + ' should load the coding engine only on participant entry');
    assert.equal(runController, !admin, start + ' should load controller code only on participant entry');
    for (const file of ['native-routes.ts', 'native-run-runtime.service.ts', 'native-run-host.component.ts']) {
      assert.equal(modules.has(prefix + 'native-participant/' + file), false, start + ' should defer ' + file);
    }
    assert.equal(tests, 0, start + ' must not start a Test');
    assert.equal(await page.locator('iframe.unitHost').count(), 0, start + ' must not create a player');
    const facades = [...modules].filter(file => file.endsWith('-view.facade.ts')).sort();
    return {start, target, admin, scripts, entries, facades, codingEngine, runController, tests};
  } finally {
    await page.close();
  }
}

await withOwnedNativeParticipantBrowser({
  scenario: 'former-views',
  async seed() {},
  async run({browser, base, output}) {
    const routes = [];
    for (const [start, target] of Object.entries(destinations)) routes.push(await inspect(browser, base, start, target));
    const data = {browser: browser.version(), included, routes};
    await writeFile(join(output, 'routes.json'), JSON.stringify(data, null, 2) + '\n');
    console.log(JSON.stringify({routes: routes.length, formerFacadesInBuild: included, output}));
  }
});
