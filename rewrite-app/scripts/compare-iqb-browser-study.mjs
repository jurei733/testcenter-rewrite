// Drives the two disposable installations through their real UI, including
// the sample player, without injecting sessions or substituting API replies.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium, firefox, webkit} from 'playwright';
import {prepareStudy} from './compare-iqb-study.mjs';
import {compareProfileFlow, compareProfileObservations} from './compare-iqb-browser-profiles.mjs';
import {waitForOriginalSampleResource} from './original-sample-readiness.mjs';

const by = (page, id) => page.locator('[data-cy="' + id + '"]');
const responseFor = (page, method, url) => page.waitForResponse(response =>
  response.request().method() === method && response.url() === url);

async function browserStudy(browser, study, side, profiles) {
  const {prefix, fixture} = study;
  const {base, password} = side;
  const rewrite = side.name === 'rewrite';
  const origin = new URL(base).origin;
  const contexts = [];
  const checks = [];
  const downloads = {};
  let phase;
  const step = (page, name) => {
    if (page.url() !== 'about:blank') assert.equal(new URL(page.url()).origin, origin);
    phase = name;
  };
  const passed = () => checks.push(phase);
  const open = async () => {
    const context = await browser.newContext({viewport: {width: 1440, height: 900}, locale: 'de-DE'});
    contexts.push(context);
    const page = await context.newPage();
    page.setDefaultTimeout(15_000);
    return page;
  };

  try {
    const admin = await open();
    step(admin, 'Administrator sign-in');
    await admin.goto(origin + (rewrite ? '/app/ops?ui=original' : '/#/r/admin-login'));
    assert.equal(new URL(admin.url()).origin, origin);
    await admin.locator(rewrite ? '#adminUsername' : '[formcontrolname="name"]').fill('super');
    await admin.locator(rewrite ? '#adminPassword' : '[formcontrolname="pw"]').fill(password);
    await admin.locator(rewrite ? '#adminSignInButton' : '[data-cy="login-admin"]').click();
    await by(admin, 'goto-superadmin-settings').click();
    await by(admin, 'superadmin-tabs:workspaces').click();
    await by(admin, 'add-workspace').waitFor();
    passed();

    step(admin, 'Create a new workspace');
    const workspace = admin.getByText(prefix, {exact: true});
    assert.equal(await workspace.count(), 0);
    await by(admin, 'add-workspace').click();
    await admin.locator('[formcontrolname="name"]').fill(prefix);
    await admin.locator('[type="submit"]:visible').click();
    await workspace.click();
    passed();

    step(admin, 'Grant write access to this workspace');
    const superRow = admin.locator('mat-row').filter({has: admin.getByText('super', {exact: true})});
    const write = superRow.locator('[data-cy^="workspace-role-rw"]');
    await write.waitFor();
    if (!await write.locator('input').isChecked()) {
      await write.click();
      // The reference disables Save before its write has reached the server.
      const [grant] = await Promise.all([
        admin.waitForResponse(response => response.request().method() === 'PATCH' &&
          /\/workspace\/[1-9]\d*\/users$/.test(response.url())),
        by(admin, 'save').click()
      ]);
      assert.equal(grant.status(), 200);
    }
    await by(admin, 'logo').click();
    const card = by(admin, 'workspace-card-' + prefix);
    await card.locator('button').click();
    // Firefox can render the upload input before the Angular hash navigation
    // has reached the browser. Require both the route and the enabled control.
    await admin.waitForURL(url => url.origin === origin &&
      /\/admin\/[1-9]\d*\/files$/.test(rewrite ? url.pathname : url.hash));
    await admin.waitForFunction(() => document.querySelector('[data-cy="upload-file-select"]')?.disabled === false);
    const path = rewrite ? new URL(admin.url()).pathname : new URL(admin.url()).hash;
    const id = path.match(/\/admin\/([1-9]\d*)\/files$/)?.[1];
    assert.ok(id);
    passed();

    step(admin, 'Upload the eleven sample files');
    const filesUrl = base + '/workspace/' + id;
    const [upload] = await Promise.all([
      responseFor(admin, 'POST', filesUrl + '/file'),
      by(admin, 'upload-file-select').setInputFiles({
        name: 'SAMPLE.zip', mimeType: 'application/zip',
        buffer: Buffer.from(await fixture.archive.arrayBuffer())
      })
    ]);
    assert.ok(upload.ok());
    await by(admin, 'files-checkbox-SAMPLE_TESTTAKERS.XML').waitFor();
    assert.equal(await admin.locator('[data-cy^="files-checkbox-"]').count(), 11);
    passed();

    const signIn = async (name, member = fixture.login(name), autoStart = false) => {
      const page = await open();
      step(page, 'Sign in ' + name);
      await page.goto(origin + (rewrite ? '/app/native-start/login' : '/#/r/login'));
      assert.equal(new URL(page.url()).origin, origin);
      await page.locator(rewrite ? 'input[name="name"]' : '[formcontrolname="name"]').fill(member.name);
      const submit = async expected => {
        const [response] = await Promise.all([
          responseFor(page, 'PUT', base + '/session/login'),
          by(page, 'login-user').click()
        ]);
        assert.equal(response.status(), expected);
      };
      const started = autoStart ? responseFor(page, 'PUT', base + '/test') : undefined;
      void started?.catch(() => {});
      await submit(member.password ? 400 : 200);
      if (member.password) {
        await page.locator(rewrite ? 'input[name="password"]' : '[formcontrolname="pw"]').fill(member.password);
        await submit(200);
      }
      passed();
      return autoStart ? {page, started} : page;
    };

    if (profiles) {
      return await compareProfileFlow({admin, filesUrl, base, study, signIn, step, passed, checks});
    }

    const participant = await signIn('test');
    step(participant, 'Select code and start booklet one');
    const code = participant.locator('tc-code-input input');
    await code.fill('xxx');
    await code.press('Enter');
    const booklet = by(participant, 'booklet-BOOKLET.SAMPLE-1');
    await booklet.locator('button').click();
    const frame = participant.frameLocator('iframe.unitHost');
    const field = frame.locator('input[name="required-text-field"]');
    const sampleReady = async () => {
      await waitForOriginalSampleResource(frame,
        'This content was fetched dynamically by the player via directDownloadUrl from resource-package "sample_resource_package".');
      await field.waitFor();
    };
    await sampleReady();
    assert.equal(await field.inputValue(), '');
    passed();

    step(participant, 'Save an answer with the original Simple player');
    const answer = 'Antwort 4711; "A" Ω';
    const [saved] = await Promise.all([
      participant.waitForResponse(response => response.request().method() === 'PUT' &&
        response.url().endsWith('/response') && response.request().postData()?.includes('Antwort 4711')),
      field.fill(answer).then(() => field.press('Tab'))
    ]);
    assert.equal(saved.status(), 201);
    passed();

    step(participant, 'Restore the answer after reload');
    await participant.reload({waitUntil: 'domcontentloaded'});
    await sampleReady();
    assert.equal(await field.inputValue(), answer);
    passed();

    const monitor = await signIn('test-group-monitor');
    step(monitor, 'Locate the same participant in the group monitor');
    await by(monitor, 'gm-card-0').locator('button').click();
    const sessions = monitor.locator('tc-test-session')
      .filter({has: monitor.getByText('Sample booklet', {exact: true})});
    const row = study.version === '19.0.0'
      ? sessions.filter({has: monitor.getByText(prefix + '-test/xxx', {exact: true})})
      : sessions.filter({has: monitor.getByText(prefix + '-test', {exact: true})})
        .filter({has: monitor.getByText('xxx', {exact: true})});
    await row.waitFor();
    const select = by(row, 'GM-tt-checkbox');
    if (!await select.isVisible()) await by(monitor, 'GM_control_all_tests').click();
    await select.waitFor();
    assert.equal(await select.count(), 1);
    if (!await select.locator('input').isChecked()) await select.click();
    passed();
    const command = async (control, keyword) => {
      step(monitor, 'Send ' + keyword);
      const [response] = await Promise.all([
        responseFor(monitor, 'PUT', base + '/monitor/command'),
        by(monitor, control).click()
      ]);
      assert.ok(response.ok());
      const request = response.request().postDataJSON();
      assert.equal(request.keyword, keyword);
      assert.equal(request.testIds.length, 1);
      passed();
      return request.testIds[0];
    };
    const paused = await command('GM_pause_button', 'pause');
    step(participant, 'Receive pause');
    const pause = participant.getByText('Der Test wurde kurz angehalten.', {exact: true});
    await pause.waitFor();
    await participant.locator('iframe.unitHost').waitFor({state: 'detached'});
    passed();
    const resumed = await command('GM_forward_button', 'resume');
    assert.equal(paused, resumed);
    step(participant, 'Resume with the saved answer');
    await pause.waitFor({state: 'hidden'});
    await sampleReady();
    assert.equal(await field.inputValue(), answer);
    passed();
    const reportFor = async page => {
      const group = page.locator('mat-row').filter({has: page.getByText('Primary Sample Group', {exact: true})});
      await group.waitFor();
      const cell = async column => (await group.locator('.mat-column-' + column).innerText()).trim();
      for (const column of ['bookletsStarted', 'numUnitsMin', 'numUnitsMax']) assert.equal(await cell(column), '1');
      assert.match(await cell('numUnitsAvg'), /^1[,.]0$/);
      assert.match(await cell('lastChange'), /^\d\d\.\d\d\.\d{4} \d\d:\d\d$/);
      return group;
    };
    const studyMonitor = await signIn('test-study-monitor');
    step(studyMonitor, 'Check one started booklet and one answered unit in study monitor');
    await studyMonitor.getByRole('button', {name: 'Studien-Monitor Starten'}).click();
    await reportFor(studyMonitor);
    passed();

    step(admin, 'Check the same result in the workspace');
    await by(admin, 'Ergebnisse/Antworten').click();
    const group = await reportFor(admin);
    const selectGroup = async () => {
      const box = group.locator('mat-checkbox');
      assert.equal(await box.locator('input').isChecked(), false);
      await box.click();
      assert.equal(await box.locator('input').isChecked(), true);
    };
    passed();
    for (const type of ['responses', 'logs']) {
      step(admin, 'Download ' + type);
      await selectGroup();
      const [file] = await Promise.all([
        admin.waitForEvent('download'),
        by(admin, 'download-' + type).click()
      ]);
      assert.equal(file.suggestedFilename(), 'iqb-testcenter-' + type + '.csv');
      assert.equal(await file.failure(), null);
      const csv = await readFile(await file.path(), 'utf8');
      downloads[type] = verifyDownload(csv, type, prefix, answer);
      passed();
    }
    step(admin, 'Remove only the new group and check after reload');
    await Promise.all([participant.close(), monitor.close(), studyMonitor.close()]);
    await selectGroup();
    await by(admin, 'delete-files').click();
    const resultsUrl = filesUrl + '/results' + (rewrite ? '?view=complete' : '');
    const readEmpty = async () => {
      const response = await responseFor(admin, 'GET', resultsUrl);
      assert.equal(response.status(), 200);
      const data = await response.json();
      assert.deepEqual(rewrite ? data.items : data, []);
    };
    const [removed] = await Promise.all([
      responseFor(admin, 'DELETE', filesUrl + '/responses'),
      readEmpty(),
      by(admin, 'dialog-confirm').click()
    ]);
    assert.equal(removed.status(), 200);
    assert.deepEqual(removed.request().postDataJSON().groups, [prefix + '-sample_group']);
    await group.waitFor({state: 'detached'});
    await Promise.all([readEmpty(), admin.reload({waitUntil: 'domcontentloaded'})]);
    await by(admin, 'download-responses').waitFor();
    assert.equal(await group.count(), 0);
    passed();
    return {checks, ...downloads};
  } catch (error) {
    throw new Error(side.name + ' / ' + phase, {cause: error});
  } finally {
    await Promise.all(contexts.map(context => context.close()));
  }
}

// IQB reports use quoted cells throughout. A literal separator, quote or line
// break in the player's answer belongs to the field, not to the CSV structure.
export function studyCsv(csv) {
  assert.ok(csv.startsWith('\uFEFF'));
  const field = /"((?:[^"]|"")*)"(;|\r?\n|$)/y;
  const rows = [];
  let row = [];
  let offset = 1;
  while (offset < csv.length) {
    field.lastIndex = offset;
    const match = field.exec(csv);
    assert.ok(match, 'Unquoted or truncated IQB report field');
    row.push(match[1].replaceAll('""', '"'));
    offset = field.lastIndex;
    if (match[2] !== ';') {
      rows.push(row);
      row = [];
    }
  }
  assert.equal(row.length, 0);
  return rows;
}

export function verifyDownload(csv, type, prefix, answer) {
  assert.ok(['responses', 'logs'].includes(type));
  const [header, ...records] = studyCsv(csv);
  assert.deepEqual(header, ['groupname', 'loginname', 'code', 'bookletname', 'unitname', 'originalUnitId',
    ...(type === 'responses' ? ['responses', 'laststate'] : ['timestamp', 'logentry'])]);
  assert.ok(records.length);
  for (const record of records) {
    assert.equal(record.length, 8);
    assert.deepEqual(record.slice(0, 4), [prefix + '-sample_group', prefix + '-test', 'xxx', 'BOOKLET.SAMPLE-1']);
  }
  if (type === 'responses') {
    assert.equal(records.length, 1);
    const record = records[0];
    assert.deepEqual(record.slice(4, 6), ['UNIT.SAMPLE', 'UNIT.SAMPLE']);
    const parts = JSON.parse(record[6]);
    assert.deepEqual(parts.map(part => part.id).sort(), ['answers', 'audio']);
    const answers = JSON.parse(parts.find(part => part.id === 'answers').content);
    assert.equal(answers.find(item => item.id === 'required-text-field').value, answer);
    const state = JSON.parse(record[7]);
    assert.equal(state.RESPONSE_PROGRESS, 'some');
    assert.equal(state.CURRENT_PAGE_NR, '1');
    const digests = {};
    for (const {id, content, ts, responseType} of parts) {
      assert.equal(responseType, 'iqb-standard@1.3');
      assert.ok(Number.isSafeInteger(ts) && ts > 0);
      digests[id] = {responseType, sha256: createHash('sha256').update(content).digest('hex')};
    }
    return {state, digests};
  }
  for (const record of records) assert.match(record[6], /^\d+$/);
  const commands = records.filter(record => record[7].startsWith('command executed'))
    .sort((a, b) => Number(a[6]) - Number(b[6])).map(record => record[7]);
  assert.deepEqual(commands, ['command executed : "pause"', 'command executed : "resume"']);
  const events = records.map(record => record[7]);
  for (const entry of ['CONTROLLER : "PAUSED"', 'CONTROLLER : "RUNNING"', 'RESPONSE_PROGRESS = some']) {
    assert.ok(events.includes(entry), 'Missing progress or controller entry');
  }
  const loadTimes = [];
  const counts = new Map();
  for (const [, , , , unit, original, , log] of records) {
    let value = log;
    if (log.startsWith('LOADCOMPLETE : ')) {
      const {loadTime, ...device} = JSON.parse(JSON.parse(log.slice('LOADCOMPLETE : '.length)));
      assert.ok(Number.isFinite(loadTime) && loadTime >= 0);
      loadTimes.push(loadTime);
      value = 'LOADCOMPLETE ' + JSON.stringify(device);
    }
    const key = JSON.stringify([unit, original, value]);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  assert.equal(loadTimes.length, 2);
  return {commands, total: events.length, loadTimes, counts};
}

export function compareBrowserStudies(iqb, rewrite) {
  assert.equal(iqb.checks.length, 20);
  assert.deepEqual(iqb.checks, rewrite.checks);
  assert.deepEqual(iqb.responses, rewrite.responses);
  assert.deepEqual(iqb.logs.commands, rewrite.logs.commands);
  const logDifferences = [];
  for (const key of new Set([...iqb.logs.counts.keys(), ...rewrite.logs.counts.keys()])) {
    const before = iqb.logs.counts.get(key) ?? 0;
    const after = rewrite.logs.counts.get(key) ?? 0;
    if (before === after) continue;
    const [unit, original, event] = JSON.parse(key);
    assert.ok((event === 'CONNECTION : "POLLING"' && unit === '' && original === '') ||
      (event === 'PLAYER = LOADING' && unit === 'UNIT.SAMPLE' && original === unit && Math.min(before, after) >= 3),
    'Unexpected difference between log exports');
    logDifferences.push({unit, original, event, iqb: before, rewrite: after});
  }
  return {
    checks: iqb.checks,
    responses: iqb.responses,
    commands: iqb.logs.commands,
    logRows: {iqb: iqb.logs.total, rewrite: rewrite.logs.total},
    loadTimesMs: {iqb: iqb.logs.loadTimes, rewrite: rewrite.logs.loadTimes},
    logDifferences
  };
}

export function studyBrowser(name = 'chromium') {
  const engines = {chromium, firefox, webkit};
  assert.ok(Object.hasOwn(engines, name), 'Use chromium, firefox or webkit');
  return engines[name];
}

async function main() {
  const engine = studyBrowser(process.env.IQB_STUDY_BROWSER);
  const profiles = process.argv[2] === '--profiles';
  const study = await prepareStudy(process.argv.slice(profiles ? 3 : 2));
  const browser = await engine.launch({headless: process.env.UI_SMOKE_HEADFUL === 'false'});
  try {
    const [original, candidate] = study.sides;
    const iqb = await browserStudy(browser, study, original, profiles);
    const rewrite = await browserStudy(browser, study, candidate, profiles);
    const comparison = profiles ? compareProfileObservations(iqb, rewrite) : compareBrowserStudies(iqb, rewrite);
    console.log(JSON.stringify({
      version: study.version, sampleSha256: study.sampleSha256, workspace: study.prefix,
      engine: engine.name(), browser: browser.version(), ...comparison
    }, null, 2));
  } finally {
    await browser.close();
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => {
    // Limit diagnostics to the side, step and code location. Playwright errors
    // and assertion dumps can contain credentials and response bodies.
    console.error(/^(iqb|rewrite) \/ [a-z0-9 -]+$/i.test(error.message) ? error.message : 'Browser study failed');
    console.error((error.cause ?? error).stack?.split('\n')
      .filter(line => /compare-iqb-browser-(?:study|profiles)\.mjs:/.test(line)).join('\n'));
    process.exitCode = 1;
  });
}
