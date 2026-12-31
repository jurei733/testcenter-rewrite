import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {waitForMaterialDialog} from './material-dialog-ready.mjs';
import {openAccountLogout} from './original-account-keyboard-focus.mjs';
import {seedEntryBooklets} from './native-entry-booklets.mjs';
import {exerciseTestReadErrors} from './native-starter-errors.mjs';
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
const longLogout = {
  ...authored,
  login_logoutDialogTitle: 'Anmeldung für die Weiterarbeit beenden?',
  login_logoutDialogText: 'Sollen wir dich jetzt vom Aufgabenentwicklungsbereich abmelden?\n' +
    'Deine Eingaben sind gespeichert. Du kannst im nächsten Abschnitt weiterarbeiten.',
  login_logoutDialogConfirmButtonLabel: 'Ja, jetzt wirklich abmelden',
  booklet_stayButtonLabel: 'Angemeldet bleiben und weiterarbeiten'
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

async function seed({services, password}, version) {
  await services.platform.createTenant({tenantKey: scope.tenantKey, displayName: 'Owned entry'});
  await services.platform.createWorkspace({...scope, displayName: 'Owned study'});
  const upload = (fileName, sourceDocument, mediaType = 'application/xml') =>
    services.contentIntake.uploadWorkspaceFile({...scope, fileName, sourceDocument, mediaType});
  await seedEntryBooklets(upload);
  await seedKeypads(upload, password);
  await upload('preview.xml', xml('Booklet', 'testcenter-booklet-xml/18.0',
    '<Metadata><Id>ENTRY.PREVIEW</Id><Label>Vorschau</Label></Metadata>' +
    '<BookletConfig><Config key="toolbar_show_unit_list">FALSE</Config></BookletConfig>' +
    '<Units><Unit id="ENTRY.UNIT" label="Einstieg"/>' +
    '<Unit id="ENTRY.UNIT" alias="NEXT" label="Abschluss"/></Units>'));
  const notice = version === '19.2' ? '<CustomTexts>' +
    '<CustomText key="booklet_errormessage">Bitte nimm die blaue Karte.</CustomText>' +
    '<CustomText key="booklet_sessionerrormessage">Bitte melde dich erneut an.</CustomText>' +
    '</CustomTexts>' : '';
  await upload('preview-logins.xml', xml('Testtakers','testcenter-testtaker-xml/18.0',
    '<Metadata/>' + notice + '<Group id="PREVIEW" label="Vorschau">' +
    '<Login name="entry-monitor" pw="' + password + '" mode="monitor-group"/>' +
    '<Login name="entry-group-member" pw="' + password + '" mode="run-hot-return">' +
    '<Booklet>ENTRY.PREVIEW</Booklet></Login></Group>'));
  const texts = values => '<CustomTexts>' + Object.entries(values).map(([key, text]) =>
    '<CustomText key="' + key + '">' + text + '</CustomText>').join('') + '</CustomTexts>';
  if (version === '19.2') {
    await upload('long-logout.xml', xml('Testtakers', 'testcenter-testtaker-xml/18.0',
      '<Metadata/>' + texts(longLogout) + '<Group id="ENTRY.LONG" label="Langer Text">' +
      '<Login name="entry-long" mode="run-hot-return"><Booklet>ENTRY.FIRST</Booklet>' +
      '<Booklet>ENTRY.NEXT</Booklet></Login></Group>'));
  }
  for (const [name, window] of fixtures) {
    await upload(name + '.xml', xml('Testtakers', 'testcenter-testtaker-xml/18.0',
      '<Metadata/>' + (name === 'relative' ? texts(authored) : '') +
      '<Group id="ENTRY.' + name + '" label="Gruppe ' + name + '" ' + window + '>' +
      '<Login name="entry-' + name + '" pw="' + password + '" mode="run-hot-return">' +
      '<Booklet>ENTRY.FIRST</Booklet><Booklet>ENTRY.NEXT</Booklet></Login></Group>'));
  }
}

async function exerciseMonitorPreview({browser, base, output, password}, version) {
  const page = await browser.newPage({viewport: {width: 1280, height: 844}, locale: 'de-DE'});
  const errors = [];
  page.on('pageerror', error => errors.push(error.name));
  page.setDefaultTimeout(12_000);
  try {
    await page.goto(base + '/app/');
    await page.getByRole('textbox', {name:'Anmeldename', exact:true}).fill('entry-monitor');
    const submit = page.locator('[data-cy="login-user"]');
    await submit.click();
    await page.getByLabel('Kennwort', {exact:true}).fill(password);
    await submit.click();
    await page.getByRole('button', {name:'Gruppen-Monitor Starten', exact:true}).waitFor();
    const test = nativeBrowserReply(page, 'GET', path => /^\/test\/\d+$/.test(path), 200);
    await page.locator('[data-cy="booklet-ENTRY.PREVIEW"] button').first().click();
    assert.equal((await (await test).json()).mode, 'monitor-group');
    const title = page.locator('[data-cy="unit-title"]');
    await title.filter({hasText:'Einstieg'}).waitFor();
    await page.frameLocator('iframe.unitHost').getByText('Testaufgabe').waitFor();
    const menu = page.locator('[data-cy="unit-menu"]');
    assert.equal(await menu.isVisible(), version === '19.2', version + ' group monitor preview menu');
    if (version === '19.2') {
      await menu.click();
      await page.locator('[data-cy^="unit-menu-unitbutton-"]').filter({hasText:'Abschluss'}).click();
    } else {
      await page.locator('[data-cy="unit-navigation-forward"]').click();
    }
    await title.filter({hasText:'Abschluss'}).waitFor();
    assert.deepEqual(errors, []);
    console.log('starter_access=' + version + '-group-monitor-preview-and-navigation:passed');
  } catch (error) {
    await page.screenshot({path:join(output, 'monitor-preview-failure.png')}).catch(() => {});
    throw error;
  } finally {
    await page.close();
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
    await openAccountLogout(page);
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
      assert.equal(starts.length, count);
      assert.equal(await page.locator('iframe.unitHost').count(), 0);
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
    if (version === '19.2') {
      await login.fill('entry-long');
      await cy('login-user').click();
      await first.waitFor();
      await logout(longLogout);
      for (const width of [390, 360, 320]) {
        await page.setViewportSize({width, height: width === 320 ? 568 : 844});
        await page.evaluate(() => document.fonts.ready);
        const layout = await cy('dialog-content').evaluate(content => {
          const dialog = content.closest('mat-dialog-container');
          const image = content.querySelector('img').getBoundingClientRect();
          const bounds = content.getBoundingClientRect();
          const reachable = [...dialog.querySelectorAll('button')].map(button => {
            const rect = button.getBoundingClientRect();
            return button.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2));
          });
          return {
            horizontalOverflow: content.scrollWidth - content.clientWidth,
            visibleImage: image.width > 0 && image.left >= bounds.left && image.right <= bounds.right + 1,
            reachable
          };
        });
        assert.deepEqual(layout, {horizontalOverflow: 0, visibleImage: true, reachable: [true, true]}, String(width));
      }
      await cy('dialog-cancel').click();
      await cy('dialog-title').waitFor({state: 'detached'});
      await first.waitFor();
      await logout(longLogout);
      const signedOut = nativeBrowserReply(page, 'DELETE', '/session', 205);
      await cy('dialog-confirm').click();
      await signedOut;
      await login.waitFor();
      console.log('starter_access=19.2-long-logout-copy-and-both-actions-fit-at-320-to-390:passed');
    }
    assert.deepEqual(starts, ['ENTRY.FIRST', 'ENTRY.FIRST']);
    assert.deepEqual(errors, []);
    console.log('starter_access=' + version + '-early-expired-relative-and-active:passed');
    console.log('starter_access=' + version + '-logout-dialog-actions-never-overlap:passed');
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
  await withOwnedNativeParticipantBrowser({scenario: 'starter-access-' + originalUiVersion,
    seed: fixture => seed(fixture, originalUiVersion), originalUiVersion,
    async run(fixture) {
      await exerciseTestReadErrors(fixture, originalUiVersion);
      await exerciseMonitorPreview(fixture, originalUiVersion);
      await run(fixture, originalUiVersion);
      await exerciseKeypads(fixture, originalUiVersion);
      await exerciseCodeFeedback(fixture, originalUiVersion);
    }});
}
