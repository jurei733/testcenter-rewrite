// Check authoring through the shipped workspace file page. Both generations
// select the same profile ID, while its filter, label and presentation change.
import assert from 'node:assert/strict';
import {readFile, writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {monitorProfileFixture} from './monitor-profile-fixture.mjs';
import {inspectActivityFilter} from './monitor-activity-filter.mjs';
import {checkMonitorKeyboard} from './native-monitor-keyboard.mjs';
import {checkBlockProfile, seedBlockProfiles} from './native-monitor-block-controls.mjs';
import {checkAdaptiveMonitor, seedAdaptiveMonitor} from './native-monitor-adaptive-visibility.mjs';
import {seedEntryBooklets} from './native-entry-booklets.mjs';
import {
  launchOwnedNativeParticipant, nativeBrowserReply, withOwnedNativeParticipantBrowser
} from './native-participant-browser-fixture.mjs';
import {openWorkspaceFiles, seedWorkspaceWriter} from './native-workspace-writer.mjs';

const workspace = {
  scope: {tenantKey:'profile-test', workspaceKey:'profiles'}, label:'Raumprofile', username:'profile-writer'
};

async function seed({services, password}) {
  await seedWorkspaceWriter({services, password}, workspace);
  const upload = (fileName, sourceDocument, mediaType = 'application/xml') =>
    services.contentIntake.uploadWorkspaceFile({...workspace.scope, fileName, sourceDocument, mediaType});
  await seedEntryBooklets(upload);
  await seedBlockProfiles(upload, password);
  await seedAdaptiveMonitor(upload, password);
}

async function saveProfile(page, access, buffer) {
  const submitted = nativeBrowserReply(page, 'POST', '/workspace/' + access.numeric + '/file');
  await page.locator('[data-cy="upload-file-select"]').setInputFiles({name:'raum.xml', mimeType:'application/xml', buffer});
  const reply = await submitted;
  assert.equal(reply.status(), 201);
  assert.equal(await reply.request().headerValue('authtoken'), access.sessionToken);
  assert.deepEqual(Object.keys(await reply.json()), ['raum.xml']);
  await page.locator('[data-cy="close-upload-report"]').click();
  await page.reload();
  await page.locator('#originalWorkspaceFiles[aria-busy="false"]').waitFor();
  const file = page.locator('[data-cy="raum.xml"]');
  await file.waitFor();
  assert.equal(await file.count(), 1);
  const event = page.waitForEvent('download');
  await file.click();
  const download = await event;
  assert.ok(buffer.equals(await readFile(await download.path())), 'Downloaded roster differs from the upload');
  await download.delete();
}

async function observeProfile(page, base, password, variant, ids, output, {login, booklets, groupId}) {
  await page.goto(base + '/app/group-monitor/' + groupId + '?ui=original');
  const loginButton = page.locator('[data-cy=login-user]');
  await page.locator('input[name=name]').fill(login('leitung'));
  await loginButton.click();
  await page.locator('input[name=password]').fill(password);
  await loginButton.click();
  const cards = page.locator('tc-test-card[data-cy^="gm-card-"]');
  await cards.filter({hasText:'Alle anzeigen'}).waitFor();
  assert.equal(await cards.count(), 2);
  const selection = cards.filter({hasText:variant.label});
  const profile = nativeBrowserReply(page, 'GET', '/monitor/profile/focus', 200);
  const path = /\/monitor\/profile\/focus$/;
  const commands = page.locator('.toolbar-content button.control');
  const hold = Promise.withResolvers();
  await page.route(path, async route => {
    await hold.promise;
    await route.continue();
  }, {times:1});
  try {
    await Promise.all([
      page.waitForRequest(path),
      selection.getByRole('button', {name:'Gruppen-Monitor Starten',exact:true}).click()
    ]);
    await page.locator('[data-cy="GM_setting_button"]').waitFor();
    assert.equal(await commands.count(), 0, 'No command before the profile arrives');
  } finally {
    hold.resolve();
  }
  const settings = await (await profile).json();
  assert.equal(settings.settings.view, variant.view);
  assert.equal(settings.settings.groupColumn, variant.group);
  assert.equal(settings.settings.hiddenControls ?? '', variant.hide);
  assert.equal(settings.filters[0].value, booklets[variant.omit].label);
  assert.equal(settings.filters[1].value, 'locked');
  const rows = page.locator('tc-test-session');
  for (const stage of ['open', 'reload']) {
    if (stage === 'reload') await page.reload();
    const row = page.locator('tc-test-session[data-test-id="' + ids[variant.keep] + '"]');
    await row.locator('.units.' + variant.view).waitFor();
    assert.equal(await rows.count(), 1);
    assert.equal((await row.locator('td.user h1').innerText()).trim(), login(variant.keep));
    if (variant.group === 'show') assert.equal((await row.locator('td.group').innerText()).trim(), 'Raum 2');
    else assert.equal(await row.locator('td.group').count(), 0);
    const resume = page.locator('[data-cy="GM_forward_button"]');
    assert.equal(await resume.count(), 1);
    assert.ok(await resume.isVisible(), 'Resume must remain visible in every profile');
    if (variant.hide !== 'pause') assert.ok(await page.locator('[data-cy="GM_pause_button"]').isVisible());
    assert.equal(await page.locator('[data-cy="GM_pause_button"]').count(), Number(variant.hide !== 'pause'));
    assert.equal(await page.locator('[data-cy="GM_end_button"]').count(), Number(variant.hide !== 'finish'));
    await page.screenshot({path:join(output, variant.view + '-' + stage + '.png')});
  }
  await inspectActivityFilter(page);
  assert.equal(await rows.count(), 1);
  await page.route(path, route => route.fulfill({status:503, body:'{}', contentType:'application/json'}), {times:1});
  await page.reload();
  await page.getByText('Das Monitorprofil konnte nicht geladen werden.', {exact:true}).waitFor();
  assert.equal(await commands.count(), 0, 'No command after a failed profile');
  assert.equal(await rows.count(), 0);
  await page.goto(base + '/app/group-monitor/' + groupId + '?ui=original');
  await cards.filter({hasText:'Alle anzeigen'}).getByRole('button', {name:'Gruppen-Monitor Starten',exact:true}).click();
  for (const id of Object.values(ids)) {
    await page.locator('tc-test-session[data-test-id="' + id + '"] .units.full').waitFor();
  }
  assert.equal(await rows.count(), 2);
  assert.equal(await commands.count(), 5);
}

async function run({browser, base, password, output}, version) {
  const pages = [];
  const problems = [];
  const open = async () => {
    const page = await browser.newPage({locale:'de-DE'});
    page.setDefaultTimeout(12_000);
    page.on('pageerror', error => problems.push(error.name));
    pages.push(page);
    return page;
  };
  const observations = [];
  try {
    const admin = await open();
    const access = await openWorkspaceFiles(admin, base, password, workspace);
    const ids = {};
    const fixture = monitorProfileFixture(version, password);
    for (const [index, variant] of fixture.variants.entries()) {
      await saveProfile(admin, access, fixture.roster(variant));
      console.log('monitor_profile_upload=' + version + '-' + variant.view + '-downloaded');
      if (!index) {
        for (const id of ['FIRST', 'NEXT']) {
          const page = await open();
          const started = await launchOwnedNativeParticipant(page, base, fixture.login(id), password, fixture.booklets[id].id);
          ids[id] = started.id;
        }
        assert.notEqual(ids.FIRST, ids.NEXT);
      }
      const monitor = await open();
      await observeProfile(monitor, base, password, variant, ids, output, fixture);
      if (!index) await checkMonitorKeyboard(monitor, version, fixture.login('FIRST'));
      await monitor.close();
      observations.push(variant);
    }
    for (const mode of ['no','yes']) await checkBlockProfile({base, password, open, version, mode});
    await checkAdaptiveMonitor({base, password, open, version});
    assert.deepEqual(problems, []);
    console.log('monitor_profile_upload=' + version + '-activity-equal-cancel-save-and-reopen:passed');
    console.log('monitor_profile_upload=' + version + '-delayed-failed-and-recovered-controls:passed');
    console.log('monitor_profile_upload=' + version + '-replacement-filter-controls-and-retained-runs:passed');
  } finally {
    await Promise.all(pages.map(page => page.close()));
    await writeFile(join(output,'profiles.json'), JSON.stringify({observations, problems},null,2) + '\n');
  }
}

for (const originalUiVersion of ['19.0', '19.2']) {
  await withOwnedNativeParticipantBrowser({scenario:'profile-update-' + originalUiVersion, originalUiVersion,
    seed, run:fixture => run(fixture,originalUiVersion)});
}
