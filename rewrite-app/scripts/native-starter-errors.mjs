import assert from 'node:assert/strict';
import {join} from 'node:path';
import {nativeBrowserReply} from './native-participant-browser-fixture.mjs';

// The session and Test creation use the real local service. Only the Test
// read fails. Closing the dialog must recover against the same service.
export async function exerciseTestReadErrors({browser, base, password, output}, version) {
  const httpFailures = version === '19.2' ? [
    [false, 403, 'Bitte melde dich erneut an.'],
    [false, 423, 'Bitte nimm die blaue Karte.'],
    [false, 410, 'Bitte melde dich erneut an.'],
    [true, 403, 'Die Sitzung ist nicht mehr gültig'],
    [true, 500, 'Eine mögliche Ursache ist eine unterbrochene Internetverbindung.']
  ] : [];
  for (const [monitor, status, message] of [...httpFailures, [false, 200, 'Invalid XML']]) {
    const page = await browser.newPage({viewport: {width: 1280, height: 844}, locale: 'de-DE'});
    const errors = [];
    page.on('pageerror', error => errors.push(error.name));
    page.setDefaultTimeout(14_000);
    const test = url => /^\/test\/\d+$/.test(url.pathname);
    const scenario = status === 200 ? 'invalid-booklet' : (monitor ? 'monitor' : 'participant') + '-' + status;
    let active = true;
    let attempts = 0;
    await page.route(test, async route => {
      if (!active || route.request().method() !== 'GET') return route.continue();
      attempts++;
      if (status === 200) {
        const response = await route.fetch();
        const body = await response.json();
        assert.equal(response.status(), 200);
        assert.match(body.xml, /<Booklet\b/);
        return route.fulfill({response, json:{...body, xml:'<NotABooklet/>'}});
      }
      return route.fulfill({status, json:{error:'Test', text:'Testausfall'}});
    });
    try {
      await page.goto(base + '/app/');
      const name = page.getByRole('textbox', {name:'Anmeldename', exact:true});
      await name.fill(monitor ? 'entry-monitor' : 'entry-group-member');
      const submit = page.locator('[data-cy="login-user"]');
      await submit.click();
      await page.getByLabel('Kennwort', {exact:true}).fill(password);
      const started = nativeBrowserReply(page, 'PUT', '/test', 201);
      await submit.click();
      const preview = page.locator('[data-cy="booklet-ENTRY.PREVIEW"] button').first();
      if (monitor) await preview.click();
      await started;
      const dialog = page.locator('mat-dialog-container');
      await dialog.getByText('Fehlerdetails', {exact:true}).waitFor();
      assert.equal(await dialog.count(), 1);
      assert.equal(attempts, status === 403 || status === 200 ? 1 : 5);
      const body = await dialog.innerText();
      assert.ok(body.includes(message), scenario);
      if (monitor) assert.doesNotMatch(body, /blaue Karte|Bitte melde dich/);
      if (status === 403) {
        assert.ok(!await page.evaluate(() => localStorage.getItem('testcenter-native-monitor-session')));
      }
      await dialog.getByText('Fehlerdetails', {exact:true}).click();
      await dialog.getByText('Login:', {exact:true}).waitFor();
      if (status === 200) {
        await dialog.getByText('wrong root-tag', {exact:true}).waitFor();
        if (version === '19.2') assert.ok(body.includes('Bitte nimm die blaue Karte.'));
      }
      const details = await dialog.innerText();
      assert.doesNotMatch(details, /Weitere Fehler:/);
      if (version === '19.2') {
        assert.doesNotMatch(details, /Booklet:|Mode:/);
      } else {
        assert.match(details, /Booklet:/);
        assert.match(details, /Mode: Durchführung Test\/Befragung/);
      }
      active = false;
      await Promise.all([
        page.waitForEvent('domcontentloaded'),
        dialog.locator('[data-cy="close"]').click()
      ]);
      if (status === 403 || status === 410) {
        await name.waitFor();
        assert.equal(await name.inputValue(), '');
        assert.ok(!await page.evaluate(() => localStorage.getItem('testcenter-native-monitor-session')));
      } else if (monitor) {
        await preview.waitFor();
        await page.getByRole('button', {name:'Gruppen-Monitor Starten', exact:true}).waitFor();
      } else {
        await page.frameLocator('iframe.unitHost').getByText('Testaufgabe').waitFor();
      }
      assert.equal(await dialog.count(), 0);
      assert.deepEqual(errors, []);
      console.log('starter_access=' + version + '-test-read-recovery-' + scenario + ':passed');
    } catch (error) {
      await page.screenshot({path:join(output, scenario + '-failure.png')}).catch(() => {});
      throw error;
    } finally {
      await page.close();
    }
  }
}
