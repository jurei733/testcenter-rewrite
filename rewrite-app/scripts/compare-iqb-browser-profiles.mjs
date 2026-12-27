import assert from 'node:assert/strict';
import {monitorProfileFixture} from './monitor-profile-fixture.mjs';
import {inspectActivityFilter} from './monitor-activity-filter.mjs';

const cy = (page, selector) => page.locator('[data-cy="' + selector + '"]');

export async function compareProfileFlow({admin, filesUrl, base, study, signIn, step, passed, checks}) {
  const credential = 'Fixture-' + study.prefix;
  const {groupId, booklets, login, variants, roster} =
    monitorProfileFixture(study.version.slice(0,4), credential, study.prefix + '-');
  const account = name => ({name:login(name), password:credential});
  const observations = [], ids = {};
  const waitFor = (page, method, url) => page.waitForResponse(item =>
    item.request().method() === method && item.url() === url);
  await cy(admin, 'close-upload-report').click();
  for (const [index, variant] of variants.entries()) {
    step(admin, index === 0 ? 'Upload the room profiles' : 'Replace the same profile file');
    const [reply] = await Promise.all([
      waitFor(admin, 'POST', filesUrl + '/file'),
      cy(admin, 'upload-file-select').setInputFiles({
        name: 'raum.xml', mimeType:'application/xml', buffer:roster(variant)
      })
    ]);
    assert.equal(reply.status(), 201);
    await cy(admin, 'close-upload-report').click();
    await admin.reload({waitUntil:'domcontentloaded'});
    await cy(admin, 'files-checkbox-RAUM.XML').waitFor();
    assert.equal(await admin.locator('[data-cy^="files-checkbox-"]').count(), 12);
    passed();

    if (index === 0) {
      for (const [id, booklet] of Object.entries(booklets)) {
        const {page, started} = await signIn(id, account(id), true);
        step(page, 'Check assigned booklet ' + id);
        const opened = await started;
        assert.equal(opened.status(), 201);
        assert.equal(opened.request().postDataJSON().bookletName, booklet.id);
        ids[id] = (await opened.text()).trim();
        assert.match(ids[id], /^[1-9]\d*$/);
        await page.locator('iframe.unitHost').first().waitFor();
        passed();
      }
      assert.notEqual(ids.FIRST, ids.NEXT);
    }

    const page = await signIn('room monitor', account('leitung'));
    step(page, 'Open the ' + variant.view + ' profile');
    const cards = page.locator('[data-cy^="gm-card-"]');
    await cards.filter({hasText:'Alle anzeigen'}).waitFor();
    assert.equal(await cards.count(), 2);
    const chooser = page.url();
    const [applied] = await Promise.all([
      waitFor(page,'GET',base + '/monitor/profile/focus'),
      cards.filter({hasText:variant.label}).locator('button').click()
    ]);
    const profile = await applied.json();
    assert.equal(profile.settings.view, variant.view);
    assert.equal(profile.settings.groupColumn, variant.group);
    assert.equal(profile.settings.hiddenControls ?? '', variant.hide);
    assert.equal(profile.filters[0].value, booklets[variant.omit].label);
    assert.equal(profile.filters[1].value, 'locked');
    passed();
    for (const phase of ['initial', 'reload']) {
      step(page, 'Check ' + phase + ' view ' + variant.view);
      if (phase === 'reload') await page.reload({waitUntil:'domcontentloaded'});
      const rows = page.locator('tc-test-session');
      const selected = rows.filter({hasText:login(variant.keep)});
      await selected.locator('.units.' + variant.view).waitFor();
      assert.equal(await rows.count(), 1);
      const group = await selected.locator('td.group').allInnerTexts();
      assert.deepEqual(group.map(value => value.trim()), variant.group === 'show' ? ['Raum 2'] : []);
      const pause = await cy(page, 'GM_pause_button').count();
      const finish = await cy(page, 'GM_end_button').count();
      assert.equal(pause, Number(variant.hide !== 'pause'));
      assert.equal(finish, Number(variant.hide !== 'finish'));
      const observation = {phase, view:profile.settings.view, visible:variant.keep, group:group.length, pause, finish};
      if (phase === 'reload' && study.version === '19.2.0') {
        observation.activity = await inspectActivityFilter(page);
        assert.equal(await rows.count(), 1);
      }
      observations.push(observation);
      passed();
    }
    step(page, 'Check both run IDs after ' + variant.view);
    await page.goto(chooser, {waitUntil:'domcontentloaded'});
    const [result] = await Promise.all([
      waitFor(page,'GET',base + '/monitor/group/' + groupId + '/test-sessions'),
      cards.filter({hasText:'Alle anzeigen'}).locator('button').click()
    ]);
    assert.equal(result.status(), 200);
    const list = await result.json();
    assert.equal(list.length, 2);
    for (const [id, booklet] of Object.entries(booklets)) {
      const row = list.find(r => String(r.testId) === ids[id]);
      assert.equal(row.bookletName, booklet.id);
      assert.equal(row.groupName, groupId);
      await page.locator('tc-test-session').filter({hasText:login(id)}).locator('.units.full').waitFor();
    }
    assert.equal(await page.locator('tc-test-session').count(), 2);
    await page.close();
    passed();
  }
  return {checks, observations};
}

export function compareProfileObservations(before, after) {
  assert.equal(before.checks.length, 20);
  assert.equal(before.observations.length, 4);
  assert.deepEqual(before, after);
  return before;
}
