import assert from 'node:assert/strict';
import {launchOwnedNativeParticipant, nativeBrowserReply, nativeFixtureXml as xml} from './native-participant-browser-fixture.mjs';

export async function seedBlockProfiles(upload, password) {
  function block(name, restriction = '') {
    return '<Testlet id="' + name + '" label="Weg ' + name + '">' + restriction +
      '<Unit id="ENTRY.UNIT" label="Seite ' + name + '" alias="seite' + name + '" labelshort="S' + name[0] +
      '"/></Testlet>';
  }
  await upload('weg.xml', xml('Booklet', 'testcenter-booklet-xml/18.0',
    '<Metadata><Id>WEG</Id><Label>Weg</Label></Metadata><Units>' + block('Start') +
      block('Nord', '<Restrictions><TimeMax minutes="7" leave="allowed"/></Restrictions>') +
      block('West') + '</Units>'));
  const modes = ['yes','no'];
  await upload('aufsicht.xml', xml('Testtakers','testcenter-testtaker-xml/18.0',
    '<Metadata/><CustomTexts><CustomText key="gm_control_resume">Testbearbeitung fortsetzen</CustomText>' +
    '<CustomText key="gm_control_pause">Testbearbeitung pausieren</CustomText></CustomTexts>' +
    '<Profiles><GroupMonitor>' + modes.map(mode =>
      '<Profile id="next-' + mode + '" label="Weg ' + mode + '" view="full" filterPending="no" ' +
      'autoselectNextBlock="' + mode + '"/>').join('') + '</GroupMonitor></Profiles>' +
    modes.map(mode => '<Group id="WEG-' + mode + '" label="Weg ' + mode + '">' +
      '<Login name="start-' + mode + '" mode="run-hot-return" pw="' + password + '"><Booklet>WEG</Booklet></Login>' +
      '<Login name="aufsicht-' + mode + '" mode="monitor-group" pw="' + password + '">' +
      '<Profile id="next-' + mode + '"/></Login></Group>').join('')));
}

const cy = (page, id) => page.locator('[data-cy="' + id + '"]');

export async function checkBlockProfile({base, password, open, version, mode}) {
  const modern = version === '19.2';
  const student = await open(), monitor = await open();
  const person = await launchOwnedNativeParticipant(student, base, 'start-' + mode, password, 'WEG');
  const title = cy(student, 'unit-title');
  await title.getByText('Seite Start', {exact:true}).waitFor();
  await monitor.goto(base + '/app/');
  await monitor.locator('input[name=name]').fill('aufsicht-' + mode);
  await cy(monitor, 'login-user').click();
  await monitor.locator('input[name=password]').fill(password);
  await cy(monitor, 'login-user').click();
  await cy(monitor, 'gm-card-0').locator('button').click();
  const row = monitor.locator('tc-test-session[data-test-id="' + person.id + '"]');
  const clock = row.locator('.unit.restriction');
  const icon = clock.locator('mat-icon');
  const tip = monitor.locator('.cdk-overlay-container .mdc-tooltip__surface:visible');
  const hoverClockEdge = async () => {
    const box = await clock.boundingBox();
    const face = await icon.boundingBox();
    assert.ok(box && face && box.x + 1 < face.x);
    await clock.hover({position:{x:1, y:Math.floor(box.height / 2)}});
  };
  await row.locator('.units.full').waitFor();
  if (modern) {
    const original = monitor.viewportSize();
    await monitor.setViewportSize({width:920, height:390});
    const resume = await cy(monitor, 'GM_forward_button').boundingBox();
    const pause = await cy(monitor, 'GM_pause_button').boundingBox();
    assert.ok(resume && pause);
    assert.equal(pause.x, resume.x);
    assert.ok(pause.y >= resume.y + resume.height + 15);
    // Let Playwright scroll the short toolbar. Never confirm or end this test.
    await cy(monitor, 'GM_end_button').click({trial:true});
    await monitor.setViewportSize(original);
  }
  await cy(monitor, 'GM_lock_button').hover();
  await tip.getByText(modern ? 'Test freigeben' : 'Test Freigeben', {exact:true}).waitFor();
  await monitor.mouse.move(0,0);
  // Hover the left padding outside the icon, as well as the icon itself.
  const unstarted = tip.filter({hasText:'Zeitgesteuerter Block: 7 Minute(n)'});
  await clock.locator('mat-icon[data-mat-icon-name=timer] svg').waitFor();
  if (modern) {
    await hoverClockEdge();
    await unstarted.waitFor();
  }
  await icon.hover();
  await unstarted.waitFor();

  const every = cy(monitor,'GM_control_all_tests').getByRole('switch');
  if (await every.isEnabled() && await every.getAttribute('aria-checked') === 'true') await every.click();
  const check = row.getByRole('checkbox');
  if (!await check.isChecked()) await check.check();
  await row.locator('.unit').getByText('SN',{exact:true}).click();
  const selected = row.locator('.testlet.selected');
  await selected.getByText('SN',{exact:true}).waitFor();
  const jump = cy(monitor,'GM_jump_button');
  const command = nativeBrowserReply(monitor,'PUT','/monitor/command');
  await jump.click();
  const issued = await command;
  assert.equal(issued.status(),201);
  const request = issued.request().postDataJSON();
  assert.equal(request.keyword,'goto');
  assert.deepEqual(request.testIds.map(String),[person.id]);
  assert.deepEqual(request.arguments,['id','seiteNord','']);
  const confirmation = monitor.locator('#message-panel').filter({
    hasText: modern ? /Springe zu Block 2\s+an\s+1\s+tests gesendet!/ : /Springe zu\s+an\s+1\s+tests gesendet!/
  });
  await confirmation.waitFor();
  await title.getByText('Seite Nord',{exact:true}).waitFor();
  const next = mode === 'yes' ? 'SW' : modern ? null : 'SN';
  if (!next) {
    assert.equal(await selected.count(),0);
    assert.equal(await jump.locator('.emph').count(),0);
  } else {
    await selected.getByText(next,{exact:true}).waitFor();
    assert.equal((await jump.locator('.emph').textContent()).trim(),next === 'SW' ? 'Block 3' : 'Block 2');
  }
  // Wait for a live update instead of refreshing the monitor.
  await row.locator('.unit.current').getByText('SN',{exact:true}).waitFor();
  if (modern) await hoverClockEdge();
  else await icon.hover();
  await tip.filter({hasText:/Verbleibende Zeit: .* von 7 Minute\(n\)/}).waitFor();
  await Promise.all([monitor.close(),student.close()]);
  console.log('monitor_profile_upload=' + version + '-goto-' + mode + '-receipt-selection-and-clock:passed');
}
