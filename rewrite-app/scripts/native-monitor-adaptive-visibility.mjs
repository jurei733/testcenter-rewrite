import assert from 'node:assert/strict';
import {launchOwnedNativeParticipant, nativeFixtureXml as xml} from './native-participant-browser-fixture.mjs';

const booklet = 'ENTRY.ADAPTIVE';

export async function seedAdaptiveMonitor(upload, password) {
  const stage = (name, show = '') => '<Testlet id="' + name + '" label="' + name + '">' +
    (show ? '<Restrictions><Show if="bonus" is="' + show + '"/></Restrictions>' : '') +
    '<Unit id="ENTRY.UNIT" label="' + name + '" alias="step-' + name + '"/></Testlet>';
  await upload('adaptive-monitor.xml', xml('Booklet', 'testcenter-booklet-xml/18.0',
    '<Metadata><Id>' + booklet + '</Id><Label>Wahlaufgabe</Label></Metadata>' +
    '<States><State id="bonus" label="Zusatz"><Option id="no" label="Nein"/>' +
    '<Option id="yes" label="Ja"/></State></States>' +
    '<Units>' + stage('Start') + stage('Bonus', 'yes') + '</Units>'));
  await upload('adaptive-group.xml', xml('Testtakers', 'testcenter-testtaker-xml/18.0',
    '<Metadata/><Group id="ADAPTIVE.GROUP" label="Zusatzaufgabe">' +
    '<Login mode="run-hot-return" name="wahl" pw="' + password + '"><Booklet>' + booklet + '</Booklet></Login>' +
    '<Login mode="monitor-group" name="aufsicht-wahl" pw="' + password + '"/></Group>'));
}

export async function checkAdaptiveMonitor({base, password, open, version}) {
  const participant = await open(), monitor = await open();
  const actor = await launchOwnedNativeParticipant(participant, base, 'wahl', password, booklet);
  await participant.frameLocator('iframe.unitHost').getByText('Testaufgabe', {exact:true}).waitFor();
  const cy = key => monitor.locator('[data-cy="' + key + '"]');
  await monitor.goto(base + '/app/');
  await monitor.locator('input[name=name]').fill('aufsicht-wahl');
  await cy('login-user').click();
  await monitor.locator('input[name=password]').fill(password);
  await cy('login-user').click();
  await cy('gm-card-0').locator('button').click();
  const row = monitor.locator('tc-test-session[data-test-id="' + actor.id + '"]');
  const blocks = row.locator('.testlet');
  const medium = row.locator('.unit.aggregated');
  const full = row.locator('[data-cy="gm-testlet-select"]');
  const view = async name => {
    await cy('GM_setting_button').click();
    await cy('GM_activity_button').click();
    await cy('GM_display_option_' + name).click();
    await (name === 'full' ? full : medium).first().waitFor();
  };
  await medium.first().waitFor();
  const initial = version === '19.2' ? 1 : 2;
  assert.equal(await blocks.count(), initial, version + ' default in medium view');
  await view('full');
  assert.equal(await blocks.count(), 1);
  await view('medium');
  assert.equal(await blocks.count(), initial);

  // Change the real Test state through the participant API. The monitor
  // must update both ways without a reload or a change of view.
  const change = async bonus => {
    const response = await participant.request.patch(base + '/test/' + actor.id + '/state', {
      headers: {AuthToken: actor.token},
      data: [{key:'BOOKLET_STATES', content:JSON.stringify({bonus}), timeStamp:Date.now()}]
    });
    assert.ok(response.ok());
  };
  await change('yes');
  await medium.nth(1).waitFor();
  await view('full');
  await full.nth(1).waitFor();
  await view('medium');
  await medium.nth(1).waitFor();
  await change('no');
  if (version === '19.2') await medium.nth(1).waitFor({state:'detached'});
  await view('full');
  await full.nth(1).waitFor({state:'detached'});
  assert.equal(await full.count(), 1);
  await view('medium');
  assert.equal(await medium.count(), initial);
  console.log('monitor_profile_upload=' + version + '-adaptive-block-visibility-in-live-medium-and-full-views:passed');
}
