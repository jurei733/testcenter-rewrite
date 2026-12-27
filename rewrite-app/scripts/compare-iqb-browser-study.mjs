// Drives the two disposable installations through their real UI, including
// the sample player, without injecting sessions or substituting API replies.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium, firefox, webkit} from 'playwright';
import {verifyDownload, compareBrowserStudies, LogCountMismatch} from './compare-iqb-browser-reports.mjs';
export {verifyDownload, compareBrowserStudies, studyCsv} from './compare-iqb-browser-reports.mjs';
import {prepareStudy} from './compare-iqb-study.mjs';
import {compareProfileFlow, compareProfileObservations} from './compare-iqb-browser-profiles.mjs';
import {runMonitorCommands, compareMonitorCommands, releaseAfterFirstPaint} from './compare-iqb-browser-commands.mjs';
import {waitForOriginalSampleResource} from './original-sample-readiness.mjs';

const by = (page, id) => page.locator('[data-cy="' + id + '"]');
const responseFor = (page, method, url) => page.waitForResponse(response =>
  response.request().method() === method && response.url() === url);

// Use the original bookmark on both sides. A reload must preserve the view
// even when the Rewrite has replaced the hash with its application route.
async function checkAdministrationBookmarks({admin, visitor, origin, id, prefix, step, passed}) {
  const views = [
    ['files', 'Dateien', 'files-checkbox-SAMPLE_TESTTAKERS.XML'],
    ['results', 'Ergebnisse/Antworten', 'download-responses'],
    ['syscheck', 'Systemcheck Berichte', 'download-button'],
    ['tests', 'Tests löschen'],
    ['users', 'superadmin-tabs:users', 'add-user'],
    ['workspaces', 'superadmin-tabs:workspaces', 'add-workspace'],
    ['settings', 'superadmin-tabs:settings', 'admin-setting-warningfield']
  ];
  for (const [view, tab, marker] of views) {
    const system = tab.startsWith('superadmin-tabs:');
    const path = system ? '/superadmin/' : '/admin/' + id + '/';
    const target = origin + '/#' + path + view;
    const navigate = async page => {
      await page.goto('about:blank');
      await page.goto(target);
      assert.equal(new URL(page.url()).origin, origin);
    };
    step(visitor, 'Sign-in required for ' + view);
    await navigate(visitor);
    await by(visitor, 'login-user').waitFor();
    assert.equal(await by(visitor, tab).count(), 0);
    passed();

    for (const action of ['Open', 'Reload']) {
      step(admin, action + ' bookmark for ' + view);
      if (action === 'Open') await navigate(admin);
      else await admin.reload({waitUntil: 'domcontentloaded'});
      const selected = admin.locator('[role="tab"][aria-selected="true"]');
      await by(admin, tab).and(selected).waitFor();
      const control = marker ? by(admin, marker) : admin.getByRole('button', {name: /Löschen/});
      await control.first().waitFor({state: 'attached'});
      assert.equal(new URL(admin.url()).origin, origin);
      assert.equal((await admin.locator('h1').first().innerText()).trim(),
        system ? 'Systemverwaltung' : 'Verwaltung "' + prefix + '" (RW)');
      if (view === 'files') assert.equal(await admin.locator('[data-cy^="files-checkbox-"]').count(), 11);
      passed();
    }
  }
}

// Only for the disposable participant tab, immediately after a confirmed
// response save. A separate state update can still be in flight. Playwright
// dismisses an unhandled beforeunload dialog, cancelling the requested reload.
export async function reloadSavedAnswer(page) {
  const dialogs = [];
  const handle = dialog => {
    const accept = dialogs.length === 0 && dialog.type() === 'beforeunload';
    const reply = accept ? dialog.accept() : dialog.dismiss();
    dialogs.push(reply.then(() => accept, () => false));
  };
  page.on('dialog', handle);
  try {
    await page.reload({waitUntil: 'domcontentloaded'});
    assert.ok((await Promise.all(dialogs)).every(Boolean), 'Unexpected or unhandled dialog during reload');
    return dialogs.length === 1;
  } finally {
    page.off('dialog', handle);
  }
}

async function browserStudy(browser, study, side, mode, resourceSchedule) {
  const {prefix, fixture} = study;
  const {base, password} = side;
  const rewrite = side.name === 'rewrite';
  const restart = mode === '--restart-commands';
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
    const [created] = await Promise.all([
      responseFor(admin, 'PUT', base + '/workspace'),
      admin.locator('[type="submit"]:visible').click()
    ]);
    assert.equal(created.status(), 201);
    assert.equal(created.request().postDataJSON().name, prefix);
    const id = (await created.text()).trim();
    assert.match(id, /^[1-9]\d*$/);
    const filesUrl = base + '/workspace/' + id;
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
        responseFor(admin, 'PATCH', filesUrl + '/users'),
        by(admin, 'save').click()
      ]);
      assert.equal(grant.status(), 200);
    }
    let catalogueUrl = filesUrl + '/files';
    const [session] = await Promise.all([
      rewrite && admin.waitForResponse(response => {
        const url = new URL(response.url());
        return response.request().method() === 'GET' && url.origin === origin &&
          url.pathname === '/api/v1/admin/auth/current-session' &&
          url.searchParams.get('view') === 'original-workspace-starter';
      }),
      by(admin, 'logo').click()
    ]);
    if (rewrite) {
      assert.equal(session.status(), 200);
      const choices = (await session.json()).originalWorkspaceChoices.filter(row => row.workspaceNumber === id);
      assert.equal(choices.length, 1);
      const {tenantKey, workspaceKey, label} = choices[0];
      assert.equal(label, prefix);
      catalogueUrl = base + '/api/v1/tenants/' + encodeURIComponent(tenantKey) + '/workspaces/' +
        encodeURIComponent(workspaceKey) + '/files?view=original-workspace-files';
    }
    const button = by(admin, 'workspace-card-' + prefix).locator('button');
    await button.scrollIntoViewIfNeeded();
    const [catalogue] = await Promise.all([
      responseFor(admin, 'GET', catalogueUrl),
      button.click()
    ]);
    assert.equal(catalogue.status(), 200);
    const initial = await catalogue.json();
    assert.deepEqual(rewrite ? initial.items : Object.values(initial).flat(), []);
    // Hash navigation and the file input can become visible in either order.
    // Require the route and loaded catalogue of the workspace just created
    // before allowing any file write, even on a long starter.
    const expected = (rewrite ? '/app' : '#') + '/admin/' + id + '/files';
    await admin.waitForFunction(({rewrite, expected}) =>
      (rewrite ? window.location.pathname : window.location.hash) === expected &&
      document.querySelector('[data-cy="upload-file-select"]')?.disabled === false, {rewrite, expected});
    const target = new URL(admin.url());
    assert.equal(target.origin, origin);
    assert.equal(rewrite ? target.pathname : target.hash, expected);
    passed();

    step(admin, 'Upload the eleven sample files');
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

    if (mode === '--profiles') {
      return await compareProfileFlow({admin, filesUrl, base, study, signIn, step, passed, checks});
    }

    const measurements = [];
    const startCoded = async () => {
      const page = await signIn('test');
      if (resourceSchedule === 'after-paint') await releaseAfterFirstPaint(page, measurements);
      step(page,'Select code and start booklet one');
      const code = page.locator('tc-code-input input');
      await code.fill('xxx');
      const [person] = await Promise.all([
        responseFor(page,'PUT',base + '/session/person'),
        code.press('Enter')
      ]);
      assert.equal(person.status(),200);
      const {displayName} = await person.json();
      const identity = 'Primary Sample Group/' + prefix + '-test/';
      assert.ok(displayName.startsWith(identity));
      const suffix = displayName.slice(identity.length);
      assert.match(suffix, restart ? /^xxx\/[a-z_0-9-]{8}$/ : /^xxx$/);
      const [started] = await Promise.all([
        responseFor(page,'PUT',base + '/test'),
        by(page,'booklet-BOOKLET.SAMPLE-1').locator('button').click()
      ]);
      assert.equal(started.status(),201);
      const testId = (await started.text()).trim();
      assert.match(testId,/^[1-9]\d*$/);
      return {page, suffix, testId};
    };
    const {page:participant, suffix, testId} = await startCoded();
    const sampleReady = async (owner = participant) => {
      const frame = owner.frameLocator('iframe.unitHost');
      const field = frame.locator('input[name="required-text-field"]');
      await waitForOriginalSampleResource(frame,
        'This content was fetched dynamically by the player via directDownloadUrl from resource-package "sample_resource_package".');
      await field.waitFor();
      return field;
    };
    const field = await sampleReady();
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
    assert.equal(saved.url(), base + '/test/' + testId + '/unit/UNIT.SAMPLE/response');
    passed();

    step(participant, 'Restore the answer after reload');
    const unloadPrompt = await reloadSavedAnswer(participant);
    await sampleReady();
    assert.equal(await field.inputValue(), answer);
    passed();

    const monitor = await signIn('test-group-monitor');
    step(monitor, 'Locate the same participant in the group monitor');
    await by(monitor, 'gm-card-0').locator('button').click();
    const sessions = monitor.locator('tc-test-session')
      .filter({has: monitor.getByText('Sample booklet', {exact: true})});
    const row = study.version === '19.0.0'
      ? sessions.filter({has: monitor.getByText(prefix + '-test/' + suffix, {exact: true})})
      : sessions.filter({has: monitor.getByText(prefix + '-test', {exact: true})})
        .filter({has: monitor.getByText('xxx', {exact: true})});
    await row.waitFor();
    if (restart && study.version === '19.2.0') await row.getByText(suffix.slice(4),{exact:true}).waitFor();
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
      assert.equal(String(request.testIds[0]),testId);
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
    if (mode === '--commands' || restart) {
      const result = await runMonitorCommands({participant, monitor, admin, base, prefix, checks, step, passed, by,
        responseFor, field, sampleReady, answer, row, id:String(resumed), version: study.version, rewrite,
        suffix, restart, startCoded});
      return {...result, measurements, resourceSchedule, unloadPrompt};
    }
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
    await checkAdministrationBookmarks({admin, visitor: await open(), origin, id, prefix, step, passed});
    return {checks, ...downloads, unloadPrompt};
  } catch (error) {
    throw new Error(side.name + ' / ' + phase, {cause: error});
  } finally {
    await Promise.all(contexts.map(context => context.close()));
  }
}

export function studyBrowser(name = 'chromium') {
  const engines = {chromium, firefox, webkit};
  assert.ok(Object.hasOwn(engines, name), 'Use chromium, firefox or webkit');
  return engines[name];
}

async function main() {
  const engine = studyBrowser(process.env.IQB_STUDY_BROWSER);
  const mode = ['--profiles','--commands','--restart-commands'].includes(process.argv[2]) ? process.argv[2] : null;
  const args = process.argv.slice(mode ? 3 : 2);
  const paint = args.indexOf('--after-paint');
  if (paint !== -1) {
    assert.ok(mode === '--commands' || mode === '--restart-commands');
    args.splice(paint, 1);
  }
  const schedule = paint !== -1 ? 'after-paint' : 'natural';
  const study = await prepareStudy(args, process.env, mode === '--restart-commands');
  const browser = await engine.launch({headless: process.env.UI_SMOKE_HEADFUL === 'false'});
  try {
    const [original, candidate] = study.sides;
    const iqb = await browserStudy(browser, study, original, mode, schedule);
    const rewrite = await browserStudy(browser, study, candidate, mode, schedule);
    const compare = mode === '--profiles' ? compareProfileObservations
      : mode === '--commands' || mode === '--restart-commands' ? compareMonitorCommands : compareBrowserStudies;
    const comparison = compare(iqb, rewrite);
    console.log(JSON.stringify({
      version: study.version, sampleSha256: study.sampleSha256, workspace: study.prefix,
      engine: engine.name(), browser: browser.version(),
      ...(mode === '--profiles' ? {} : {unloadPrompt: {iqb: iqb.unloadPrompt, rewrite: rewrite.unloadPrompt}}),
      ...comparison
    }, null, 2));
  } finally {
    await browser.close();
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => {
    // Limit diagnostics to the side, step and code location. Playwright errors
    // and assertion dumps can contain credentials and response bodies.
    console.error(error instanceof LogCountMismatch || /^(iqb|rewrite) \/ [a-z0-9 -]+$/i.test(error.message)
      ? error.message : 'Browser study failed');
    console.error((error.cause ?? error).stack?.split('\n')
      .filter(line => /^\s+at .*compare-iqb-browser-(?:study|profiles|commands|reports)\.mjs:\d+:\d+\)?$/.test(line)).join('\n'));
    process.exitCode = 1;
  });
}
