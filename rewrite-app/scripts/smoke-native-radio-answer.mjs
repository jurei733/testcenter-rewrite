import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {prepareOriginalUnitWorkspace} from './native-original-unit-fixture.mjs';
import {launchOwnedNativeParticipant, nativeFixtureXml as xml, withOwnedNativeParticipantBrowser}
  from './native-participant-browser-fixture.mjs';

const scope = {tenantKey: 'answer', workspaceKey: 'restore'};
const unit = 'CY-Unit.Sample-102';
const examples = [
  {name: 'return-first', choice: 1},
  {name: 'reload-second', choice: 2, reload: true},
  {name: 'return-empty', choice: 0}
];

async function seed({services, password}) {
  const upload = await prepareOriginalUnitWorkspace(services, scope, 'Antworten');
  await upload('booklet.xml', xml('Booklet', 'testcenter-booklet-xml/18.0',
    '<Metadata><Id>ROUNDTRIP</Id><Label>Antworten</Label></Metadata>' +
    '<Units><Unit id="' + unit + '" label="Aufgabe2"/><Unit id="CY-Unit.Sample-103" label="Aufgabe3"/></Units>'));
  const logins = examples.map(({name}) =>
    '<Login mode="run-hot-return" name="' + name + '" pw="' + password + '"><Booklet>ROUNDTRIP</Booklet></Login>');
  await upload('roster.xml', xml('Testtakers', 'testcenter-testtaker-xml/18.0',
    '<Metadata/><Group id="RETURN" label="Antworten">' + logins.join('') + '</Group>'));
}

async function observeAnswers(page) {
  await page.addInitScript(() => {
    if (window !== window.top) return;
    window.radioAnswers = [];
    addEventListener('message', event => {
      if (event.source !== document.querySelector('iframe.unitHost')?.contentWindow ||
          event.data?.type !== 'vopStateChangedNotification') return;
      const text = event.data.unitState?.dataParts?.answers;
      if (text && document.querySelector('[data-cy=unit-title]')?.textContent?.trim() === 'Aufgabe2') {
        window.radioAnswers.push(text);
      }
    });
  });
}

// The pinned Simple 6.0 Player marks every restored field VALUE_CHANGED,
// including an empty field. The host must preserve both its exact status
// and its actual value. An empty field must never become selected.
const expected = (choice, restored) => [1, 2].map(n => ({
  id: 'radio' + n,
  status: restored || choice === n ? 'VALUE_CHANGED' : 'DISPLAYED',
  value: choice === n ? 'true' : ''
}));

async function exercise(page, base, password, {name, choice, reload}) {
  await observeAnswers(page);
  const replies = [];
  page.on('response', item => {
    if (item.request().method() === 'PUT' && new URL(item.url()).pathname.endsWith('/response')) {
      replies.push(item);
    }
  });
  const {id, token} = await launchOwnedNativeParticipant(page, base, name, password, 'ROUNDTRIP');
  const path = '/test/' + id + '/unit/' + unit;
  const radio = n => page.frameLocator('iframe.unitHost').locator('[data-cy="TestController-radio' + n + '-Aufg2"]');
  const checkPlayer = async (want, from) => {
    await page.waitForFunction(({want, from}) => window.radioAnswers.slice(from).some(text => {
      const fields = JSON.parse(text);
      return fields.length === want.length && fields.every((field, i) => field.id === want[i].id &&
        field.status === want[i].status && field.value === want[i].value);
    }), {want, from});
    const text = await page.evaluate(() => window.radioAnswers.at(-1));
    assert.deepEqual(JSON.parse(text), want);
    for (const [i, field] of want.entries()) assert.equal(await radio(i + 1).isChecked(), field.value === 'true');
    return text;
  };
  const save = async (text, leave) => {
    // A background save may already have completed while we checked the inputs.
    const matches = item => new URL(item.url()).pathname === path + '/response' &&
      item.request().method() === 'PUT' && item.request().postDataJSON().dataParts.answers === text;
    const saved = Promise.resolve(replies.find(matches) ?? page.waitForResponse(matches));
    void saved.catch(() => {});
    if (leave) {
      await page.locator('[data-cy=unit-navigation-forward]').click();
      await page.locator('[data-cy=unit-title]').filter({hasText: 'Aufgabe3'}).waitFor();
    }
    assert.equal((await saved).status(), 201);
    const read = await page.request.get(base + path + '/alias/' + unit, {headers: {AuthToken: token}});
    assert.equal(read.status(), 200);
    assert.equal((await read.json()).dataParts.answers, text);
  };
  await checkPlayer(expected(0, false), 0);
  if (choice) await radio(choice).click();
  const before = await checkPlayer(expected(choice, false), 0);
  await save(before, !reload);
  const from = reload ? 0 : await page.evaluate(() => window.radioAnswers.length);
  if (reload) await page.reload();
  else await page.locator('[data-cy=unit-navigation-backward]').click();
  const after = await checkPlayer(expected(choice, true), from);
  await save(after, true);
  return {name, before: JSON.parse(before), after: JSON.parse(after)};
}

for (const version of ['19.0', '19.2']) {
  await withOwnedNativeParticipantBrowser({
    scenario: 'radio-answer-' + version, originalUiVersion: version, seed,
    async run({browser, base, password, output}) {
      const cases = [];
      for (const example of examples) {
        const page = await browser.newPage({viewport: {width: 1280, height: 840}, locale: 'de-DE'});
        page.setDefaultTimeout(18_000);
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        try {
          cases.push(await exercise(page, base, password, example));
          assert.deepEqual(errors, []);
          console.log('native_radio_answer=' + version + ':' + example.name + ':passed');
        } catch (error) {
          await page.screenshot({path: join(output, 'failed.png')}).catch(() => {});
          throw error;
        } finally {
          await page.context().close();
          await writeFile(join(output, 'cases.json'), JSON.stringify({cases, errors}, null, 2));
        }
      }
    }
  });
}
