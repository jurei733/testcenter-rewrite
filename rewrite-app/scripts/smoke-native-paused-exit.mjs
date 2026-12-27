import assert from 'node:assert/strict';
import {join} from 'node:path';
import {seedEntryBooklets} from './native-entry-booklets.mjs';
import {
  launchOwnedNativeParticipant, nativeBrowserReply, nativeFixtureXml as xml, withOwnedNativeParticipantBrowser
} from './native-participant-browser-fixture.mjs';

const tenantKey = 'paused-exit';
const workspaceKey = 'study';
const monitorName = 'pause-monitor';
const variants = [false, true].flatMap(silent => [false, true].map(locked => ({
  silent, locked, id: (silent ? 'SILENT' : 'NORMAL') + '.' + (locked ? 'LOCK' : 'OPEN')
})));
const login = id => 'paused-' + id.toLowerCase();
const by = (page, id) => page.locator('[data-cy="' + id + '"]');

async function seed({services, password}) {
  await services.platform.createTenant({tenantKey, displayName: 'Pause'});
  await services.platform.createWorkspace({tenantKey, workspaceKey, displayName: 'Study'});
  const upload = (fileName, sourceDocument, mediaType = 'application/xml') =>
    services.contentIntake.uploadWorkspaceFile({tenantKey, workspaceKey, fileName, sourceDocument, mediaType});
  await seedEntryBooklets(upload);
  const credentials = name => ' name="' + name + '" pw="' + password + '"';
  let logins = '<Login mode="monitor-group"' + credentials(monitorName) + '/>';
  for (const {id, silent, locked} of variants) {
    await upload(id + '.xml', xml('Booklet', 'testcenter-booklet-xml/18.0',
      '<Metadata><Id>' + id + '</Id><Label>Pause ' + id + '</Label></Metadata>' +
      '<BookletConfig><Config key="silent_mode">' + (silent ? 'TRUE' : 'FALSE') + '</Config>' +
      '<Config key="lock_test_on_termination">' + (locked ? 'ON' : 'OFF') + '</Config></BookletConfig>' +
      '<Units><Unit id="ENTRY.UNIT" label="Testaufgabe"/></Units>'));
    logins += '<Login mode="run-hot-return"' + credentials(login(id)) + '><Booklet>' + id + '</Booklet></Login>';
  }
  await upload('Group.xml', xml('Testtakers', 'testcenter-testtaker-xml/18.0',
    '<Metadata/><Group id="PAUSE" label="Testpause">' + logins + '</Group>'));
}

async function signInMonitor(page, base, password) {
  await page.goto(base + '/app/');
  await page.getByRole('textbox', {name:'Anmeldename', exact:true}).fill(monitorName);
  await by(page, 'login-user').click();
  await page.getByLabel('Kennwort', {exact:true}).fill(password);
  const signedIn = nativeBrowserReply(page, 'PUT', '/session', 200);
  await by(page, 'login-user').click();
  const session = await (await signedIn).json();
  assert.equal(session.loginName, monitorName);
  assert.ok(session.token);
  return session.token;
}

async function exercise({base, browser, password, output}, profile, monitorToken, {id, silent, locked}) {
  const page = await browser.newPage({locale:'de-DE'});
  const errors = [], locks = [];
  page.on('pageerror', error => errors.push(error.name));
  page.on('response', reply => {
    if (reply.request().method() === 'PATCH' && new URL(reply.url()).pathname.endsWith('/lock')) {
      locks.push(reply.status());
    }
  });
  try {
    const actor = await launchOwnedNativeParticipant(page, base, login(id), password, id);
    await page.frameLocator('iframe.unitHost').getByText('Testaufgabe').waitFor();
    const receipt = nativeBrowserReply(page, 'PATCH', path =>
      path.startsWith('/test/' + actor.id + '/command/') && path.endsWith('/executed'), 200);
    const command = await fetch(base + '/monitor/command', {method:'PUT',
      headers: {AuthToken:monitorToken, 'Content-Type':'application/json'},
      body: JSON.stringify({keyword:'pause', arguments:[], timestamp: Date.now() / 1000, testIds:[Number(actor.id)]})});
    assert.equal(command.status, 201);
    await receipt;
    const paused = page.getByText('Der Test wurde kurz angehalten.', {exact:true});
    await paused.waitFor();
    const ask = profile === '19.2' ? !silent || locked : silent;
    const finish = locked && (profile === '19.2' || silent);
    await by(page, 'logo').click();
    if (ask) {
      await by(page, 'dialog-cancel').click();
      await by(page, 'dialog-title').waitFor({state:'hidden'});
      await paused.waitFor();
      assert.deepEqual(locks, []);
      await by(page, 'logo').click();
      await by(page, 'dialog-confirm').click();
    }
    const card = by(page, 'booklet-' + id);
    await card.filter({hasText:finish ? 'Fertig' : 'Weiter'}).waitFor();
    assert.deepEqual(locks, finish ? [200] : []);
    if (!finish) {
      await card.getByRole('button', {name:/Weiter/}).click();
      await paused.waitFor();
    }
    assert.deepEqual(errors, []);
    console.log('native_paused_exit=' + profile + '-' + id + ':passed');
  } catch (error) {
    await page.screenshot({path:join(output, id + '-failed.png')}).catch(() => {});
    throw error;
  } finally { await page.context().close(); }
}

for (const originalUiVersion of ['19.0', '19.2']) {
  await withOwnedNativeParticipantBrowser({
    scenario:'native-paused-exit-' + originalUiVersion, seed, originalUiVersion, nativeWebSocket:true,
    async run(fixture) {
      const monitor = await fixture.browser.newPage();
      try {
        const token = await signInMonitor(monitor, fixture.base, fixture.password);
        for (const variant of variants) await exercise(fixture, originalUiVersion, token, variant);
      } finally { await monitor.context().close(); }
    }
  });
}
