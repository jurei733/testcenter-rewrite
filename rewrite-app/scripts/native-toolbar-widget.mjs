import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {until} from './native-live-monitor-fixture.mjs';

// A small independent Verona widget. Show the start parameters and restored
// journal in the frame and publish one calculation, including its preview.
export async function uploadCalculator(upload) {
  const metadata = {id: 'owned-widget', type: 'WIDGET', model: 'CALCULATOR', version: '1.2.0',
    specVersion: '1.0', metadataVersion: '3.1', name: [{lang: 'de', value: 'Rechner'}]};
  await upload('owned-widget-1.2.html', `<!doctype html><html>
<script type="application/ld+json">${JSON.stringify(metadata)}</script>
<body><output></output><button disabled>6 + 1</button>
<script>
  const button = document.querySelector('button');
  const output = document.querySelector('output');
  addEventListener('message', event => {
    if (event.source !== parent || event.data?.type !== 'vowStartCommand') return;
    const {sessionId, state, parameters} = event.data;
    const lines = parameters.find(p => p.key === 'JOURNAL_LINES').value;
    const latest = JSON.parse(state || '[]').at(-1)?.asLatex || 'leer';
    output.textContent = lines + ' / ' + latest;
    button.disabled = false;
    button.onclick = () => {
      const image = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aX1sAAAAASUVORK5CYII=';
      const history = JSON.stringify([{asLatex:'6+1=7',asImage:image}]);
      parent.postMessage({type:'vowStateChangedNotification', sessionId,
        state:history, timeStamp:new Date().toISOString()}, '*');
    };
  });
  parent.postMessage({type:'vowReadyNotification'}, '*');
</script></body></html>`, 'text/html');
}

export async function uploadToolbarWidget({upload, xml}) {
  await uploadCalculator(upload);
  await upload('second-unit.xml', xml('Unit', 'unit-xml/17.6', `<Metadata><Id>OWNED.SECOND</Id>
    <Label>Second</Label></Metadata><Definition player="owned-entry-player@6.0.4">Second</Definition>`));
  await upload('widget-booklet.xml', xml('Booklet', 'testcenter-booklet-xml/18.1', `
    <Metadata><Id>OWNED.WIDGET</Id><Label>Werkzeuge</Label></Metadata>
    <BookletConfig/>
    <Widgets>
      <Widget id="journal" model="CALCULATOR"><Parameter key="JOURNAL_LINES">2</Parameter></Widget>
      <Widget id="plain" model="CALCULATOR"><Parameter key="JOURNAL_LINES">0</Parameter></Widget>
    </Widgets>
    <Units widgets="journal">
      <Unit id="OWNED.UNIT" label="Erste Aufgabe"/>
      <Unit id="OWNED.SECOND" label="Zweite Aufgabe" widgets="plain"/>
    </Units>`));
}

export async function checkToolbarWidget({page, base, file, answer}) {
  const cy = key => page.locator('[data-cy="' + key + '"]');
  const widget = page.frameLocator('.widget-window iframe');
  const peek = cy('calculator-peek');
  const close = page.locator('.widget-window button[mat-dialog-close]');
  const open = async expected => {
    await cy('toolbar-widget').click();
    await widget.getByText(expected, {exact: true}).waitFor();
    assert.equal(await page.getByRole('button', {name: 'Widget schließen', exact: true}).count(), 1);
    assert.equal(await close.getAttribute('aria-label'), 'Widget schließen');
    assert.equal(await peek.count(), 0);
  };
  const dismiss = async () => {
    await close.click();
    await page.locator('.widget-window').waitFor({state: 'detached'});
  };
  const ready = async title => {
    await cy('unit-title').filter({hasText:title}).waitFor();
    await answer(page).waitFor();
    assert.equal(await peek.count(), 0);
  };
  await page.goto(base + '/app/#/owned-widget');
  await ready('Erste Aufgabe');
  await answer(page).fill('Erste Antwort');
  await open('2 / leer');
  const db = new DatabaseSync(file, {readOnly: true});
  try {
    db.exec('PRAGMA busy_timeout=1000');
    const events = db.prepare('SELECT original_unit_id AS unit, log_key, log_content FROM participant_test_logs ' +
      'WHERE log_key IN (?,?,?) ORDER BY timestamp, rowid');
    const read = () => events.all('WIDGET_OPENED', 'WIDGET_CLOSED', 'CALCULATOR_CALCULATION')
      .map(row => [row.unit, row.log_key, JSON.parse(row.log_content)]);
    await widget.getByRole('button', {name:'6 + 1', exact:true}).click();
    await until(read, rows => rows.some(([,key]) => key === 'CALCULATOR_CALCULATION'), 'the calculation log');
    await dismiss();
    await peek.getByRole('img', {name:'6+1=7', exact:true}).waitFor();
    await cy('unit-navigation-forward').click();
    await ready('Zweite Aufgabe');
    await answer(page).fill('Zweite Antwort');
    await open('0 / leer');
    await dismiss();
    await cy('unit-navigation-backward').click();
    await ready('Erste Aufgabe');
    await open('2 / 6+1=7');
    await dismiss();
    await peek.getByRole('button', {name:'Letzte Rechnung schließen'}).click();
    await peek.waitFor({state:'detached'});
    await page.reload();
    await ready('Erste Aufgabe');
    await open('2 / leer');
    await dismiss();
    const [first, second] = ['OWNED.UNIT', 'OWNED.SECOND'];
    const logs = await until(read, rows => rows.length >= 9, 'the widget open and close logs');
    assert.deepEqual(logs, [
      [first,'WIDGET_OPENED','CALCULATOR'], [first,'CALCULATOR_CALCULATION','6+1=7'],
      [first,'WIDGET_CLOSED','CALCULATOR'], [second,'WIDGET_OPENED','CALCULATOR'],
      [second,'WIDGET_CLOSED','CALCULATOR'], [first,'WIDGET_OPENED','CALCULATOR'],
      [first,'WIDGET_CLOSED','CALCULATOR'], [first,'WIDGET_OPENED','CALCULATOR'],
      [first,'WIDGET_CLOSED','CALCULATOR']
    ]);
  } finally { db.close(); }
}
