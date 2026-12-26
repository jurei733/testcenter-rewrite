import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {waitForMaterialDialog} from './material-dialog-ready.mjs';
import {exerciseCodeFeedback, exerciseKeypads, seedKeypads} from './native-code-keypads.mjs';
import {nativeBrowserReply, nativeFixtureXml as xml, withOwnedNativeParticipantBrowser}
  from './native-participant-browser-fixture.mjs';

const authored = {
  login_starterGreeting: 'Herzlich willkommen im Prüfraum!',
  login_starterPrompt: 'Wähle jetzt dein Heft aus.',
  login_logoutDialogTitle: 'Sitzung wirklich schließen?',
  login_logoutDialogText: 'Du kannst später wiederkommen.\nBis bald, Team Ω!',
  login_logoutDialogConfirmButtonLabel: 'Sitzung schließen',
  booklet_stayButtonLabel: 'Hier weiterarbeiten',
  booklet_warningEndTestTitle: 'Sitzung unterbrechen?'
};
const standard = {
  login_starterGreeting: 'Schön, dass du da bist!',
  login_starterPrompt: 'Komm, wir legen los. Wähle einen Teil aus.',
  login_logoutDialogTitle: 'Sicher, dass du dich abmelden möchtest?',
  login_logoutDialogText: 'Du bist dabei, dich abzumelden. Willst du lieber weitermachen? Dann drücke einfach auf Hier bleiben!',
  login_logoutDialogConfirmButtonLabel: 'Abmelden',
  booklet_stayButtonLabel: 'Hier bleiben',
  booklet_warningEndTestTitle: 'Sicher, dass du den Test beenden möchtest?'
};
const scope = {tenantKey: 'entry-scope', workspaceKey: 'entry-study'};
const fixtures = [
  ['before', 'validFrom="1/1/2099 12:00"', 401, 'Anmeldung abgelehnt. Anmeldedaten sind noch nicht freigeben.'],
  ['after', 'validTo="1/1/2000 12:00"', 410, 'Anmeldedaten sind abgelaufen'],
  ['relative', 'validFor="45"', 200],
  ['within', 'validFrom="1/1/2000 12:00" validTo="1/1/2099 12:00"', 200]
];

async function seed({services, password}) {
  await services.platform.createTenant({tenantKey: scope.tenantKey, displayName: 'Owned entry'});
  await services.platform.createWorkspace({...scope, displayName: 'Owned study'});
  const upload = (fileName, sourceDocument, mediaType = 'application/xml') =>
    services.contentIntake.uploadWorkspaceFile({...scope, fileName, sourceDocument, mediaType});
  const metadata = {$schema: 'https://raw.githubusercontent.com/verona-interfaces/metadata/master/verona-module-metadata.json',
    id: 'entry-player', version: '1.0.0', specVersion: '6.0', metadataVersion: '2.0', type: 'player',
    name: [{lang: 'de', value: 'Testaufgabe'}]};
  await upload('entry-player-1.0.html', '<!doctype html><html><script type="application/ld+json">' + JSON.stringify(metadata) +
    '</script><body><main></main><script>addEventListener("message",e=>{' +
    'if(e.source===parent&&e.data?.type==="vopStartCommand") document.querySelector("main").textContent="Testaufgabe";});' +
    'parent.postMessage({type:"vopReadyNotification",metadata:{specVersion:"6.0"}},"*");</script></body></html>', 'text/html');
  await upload('unit.xml', xml('Unit', 'unit-xml/17.6', '<Metadata><Id>ENTRY.UNIT</Id><Label>Testaufgabe</Label></Metadata>' +
    '<Definition player="entry-player@1.0.0">Test</Definition>'));
  for (const id of ['FIRST', 'NEXT']) {
    await upload(id + '.xml', xml('Booklet', 'testcenter-booklet-xml/18.0',
      '<Metadata><Id>ENTRY.' + id + '</Id><Label>Heft ' + id + '</Label></Metadata>' +
      '<Units><Unit id="ENTRY.UNIT" label="Testaufgabe"/></Units>'));
  }
  await seedKeypads(upload, password);
  const texts = '<CustomTexts>' + Object.entries(authored).map(([key, text]) =>
    '<CustomText key="' + key + '">' + text + '</CustomText>').join('') + '</CustomTexts>';
  for (const [name, window] of fixtures) {
    await upload(name + '.xml', xml('Testtakers', 'testcenter-testtaker-xml/18.0',
      '<Metadata/>' + (name === 'relative' ? texts : '') +
      '<Group id="ENTRY.' + name + '" label="Gruppe ' + name + '" ' + window + '>' +
      '<Login name="entry-' + name + '" pw="' + password + '" mode="run-hot-return">' +
      '<Booklet>ENTRY.FIRST</Booklet><Booklet>ENTRY.NEXT</Booklet></Login></Group>'));
  }
}

async function run({browser, base, output, password}, version) {
  const page = await browser.newPage({viewport: {width: 390, height: 844}, locale: 'de-DE'});
  page.setDefaultTimeout(12_000);
  const errors = [], starts = [], evidence = [];
  const cy = key => page.locator('[data-cy="' + key + '"]');
  const login = page.getByRole('textbox', {name: 'Anmeldename', exact: true});
  const first = cy('booklet-ENTRY.FIRST').getByRole('button');
  page.on('pageerror', error => errors.push(error.name));
  page.on('request', request => {
    if (request.method() === 'PUT' && new URL(request.url()).pathname === '/test') starts.push(request.postDataJSON().bookletName);
  });
  const logout = async text => {
    await cy('account-button').click();
    await cy('logout-button').click();
    await waitForMaterialDialog(page);
    for (const [key, expected] of [['title', text.login_logoutDialogTitle], ['content', text.login_logoutDialogText],
      ['confirm', text.login_logoutDialogConfirmButtonLabel], ['cancel', text.booklet_stayButtonLabel]]) {
      const actual = await cy('dialog-' + key).innerText();
      assert.equal(actual.replace(/\s+/gu, ' ').trim(), expected.replace(/\s+/gu, ' '));
    }
  };
  try {
    await page.goto(base + '/app/');
    for (const [name, , expected, notice] of fixtures) {
      const count = starts.length;
      await login.fill('entry-' + name);
      const probe = nativeBrowserReply(page, 'PUT', '/session/login');
      await cy('login-user').click();
      // The Original returns the window status even during the name step.
      // The UI first asks for the password and shows the notice on submit.
      assert.equal((await probe).status(), notice ? expected : 400);
      await page.getByLabel('Kennwort', {exact: true}).fill(password);
      const response = nativeBrowserReply(page, 'PUT', '/session');
      await cy('login-user').click();
      const reply = await response;
      assert.equal(reply.status(), expected, name);
      if (notice) {
        const warning = cy('login-problem:' + expected);
        await warning.waitFor();
        assert.ok((await warning.innerText()).includes(notice));
        assert.equal(await first.count(), 0);
        assert.equal(await page.locator('iframe.unitHost').count(), 0);
        assert.equal(starts.length, count);
        evidence.push({name, expected, notice});
        continue;
      }
      const actor = await reply.json();
      assert.equal(actor.loginName, 'entry-' + name);
      assert.equal(actor.customTexts?.login_starterGreeting, name === 'relative' ? authored.login_starterGreeting : undefined);
      const text = version === '19.2' && name === 'relative' ? authored : standard;
      await first.waitFor();
      assert.equal(starts.length, count);
      assert.deepEqual(await page.locator('.intro p').allInnerTexts(), [text.login_starterGreeting, text.login_starterPrompt]);
      await logout(text);
      await page.screenshot({path: join(output, name + '-logout.png')});
      await cy('dialog-cancel').click();
      await first.click();
      await page.frameLocator('iframe.unitHost').getByText('Testaufgabe', {exact: true}).waitFor();
      await cy('logo').click();
      await waitForMaterialDialog(page);
      assert.equal((await cy('dialog-title').innerText()).trim(), text.booklet_warningEndTestTitle);
      await cy('dialog-confirm').click();
      await first.waitFor();
      assert.equal(starts.length, count + 1);
      await logout(text);
      const signedOut = nativeBrowserReply(page, 'DELETE', '/session', 205);
      await cy('dialog-confirm').click();
      await signedOut;
      await login.waitFor();
      evidence.push({name, expected, greeting: text.login_starterGreeting, title: text.booklet_warningEndTestTitle});
    }
    assert.deepEqual(starts, ['ENTRY.FIRST', 'ENTRY.FIRST']);
    assert.deepEqual(errors, []);
    console.log('starter_access=' + version + '-early-expired-relative-and-active:passed');
    console.log('starter_access=' + version + '-starter-exit-and-logout-texts-follow-the-current-login:passed');
  } catch (error) {
    await page.screenshot({path: join(output, 'failure.png')}).catch(() => {});
    throw error;
  } finally {
    await writeFile(join(output, 'access.json'), JSON.stringify({version, evidence, starts, errors}, null, 2) + '\n');
    await page.close();
  }
}

for (const originalUiVersion of ['19.0', '19.2']) {
  await withOwnedNativeParticipantBrowser({scenario: 'starter-access-' + originalUiVersion, seed, originalUiVersion,
    async run(fixture) {
      await run(fixture, originalUiVersion);
      await exerciseKeypads(fixture, originalUiVersion);
      await exerciseCodeFeedback(fixture, originalUiVersion);
    }});
}
