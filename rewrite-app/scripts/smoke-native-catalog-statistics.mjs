import assert from 'node:assert/strict';
import {join} from 'node:path';
import {writeFile} from 'node:fs/promises';
import {nativeBrowserReply, withOwnedNativeParticipantBrowser} from './native-participant-browser-fixture.mjs';
import {openWorkspaceFiles, seedWorkspaceWriter} from './native-workspace-writer.mjs';
import {workspaceZip} from './workspace-zip-fixture.mjs';

const scope = {tenantKey: 'catalog-counts', workspaceKey: 'modules'};
const label = 'Modulstatistik';
const username = 'catalog-writer';
const path = '/api/v1/tenants/' + scope.tenantKey + '/workspaces/' + scope.workspaceKey + '/files';

const workspace = {scope, label, username};
const browserName = process.env.CATALOG_BROWSER || 'chromium';
const seed = fixture => seedWorkspaceWriter(fixture, workspace);

function resource(id, type, specVersion, model) {
  const metadata = JSON.stringify({
    $schema: 'https://raw.githubusercontent.com/verona-interfaces/metadata/master/verona-module-metadata.json',
    id, type, specVersion, model, metadataVersion: '2.0', version: '1.0.0',
    name: [{lang: 'de', value: 'Modul ' + id}], description: [{lang: 'de', value: 'Modulbeschreibung'}]
  });
  const html = '<html><head><meta charset="UTF-8"><script type="application/ld+json">' + metadata +
    '</script></head></html>';
  return {name: id + '-1.0.html', mimeType: 'text/html', buffer: Buffer.from(html)};
}

async function checkUsageAtLimit({page, base, numeric, sessionToken, initialCount}) {
  const definition = (kind, schema, body) => '<' + kind +
    ' xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:noNamespaceSchemaLocation="https://w3id.org/iqb/spec/' +
    schema + '">' + body + '</' + kind + '>';
  const unit = definition('Unit', 'unit-xml/17.6',
    '<Metadata><Id>SIZE.UNIT</Id><Label>Aufgabe</Label></Metadata><Definition player="stats-p@1.0.0">test</Definition>');
  const book = definition('Booklet', 'testcenter-booklet-xml/18.0',
    '<Metadata><Id>SIZE.BOOK</Id><Label>Heft</Label></Metadata><Units><Unit id="SIZE.UNIT" label="Aufgabe"/></Units>');
  const fixtures = [['size-unit.xml', unit], ['size-book.xml', book]];
  while (fixtures.length + initialCount < 1000) fixtures.push(['extra-' + fixtures.length + '.txt', 'unused']);
  const endpoint = '/workspace/' + numeric;
  const seed = await page.request.post(base + endpoint + '/file', {
    headers: {AuthToken: sessionToken}, timeout: 120_000,
    multipart: {fileforvo: {name: 'limit.zip', mimeType: 'application/zip', buffer: workspaceZip(fixtures)}}
  });
  assert.equal(seed.status(), 201);
  const screen = page.locator('#originalWorkspaceFiles');
  const rows = screen.locator('mat-row');
  const row = name => rows.filter({has: page.locator('[data-cy="' + name + '"]')});
  const unknown = screen.getByText('Die Verwendung der Dateien wurde nicht berechnet.', {exact: false});
  const warning = /is never used\./;
  const checkBoundary = async () => {
    await row('size-unit.xml').waitFor();
    await page.locator('#originalWorkspaceFiles[aria-busy="false"]').waitFor();
    assert.equal(await rows.count(), 1000);
    assert.equal(await unknown.count(), 0);
    assert.doesNotMatch(await row('size-unit.xml').textContent(), warning);
    assert.match(await row('extra-2.txt').textContent(), warning);
    const cell = row('size-unit.xml').locator('.mat-column-size');
    assert.match(await cell.innerText(), /[0-9] B$/);
    await cell.click();
    await screen.locator('mat-row.isDependency [data-cy="size-book.xml"]').waitFor();
  };
  const start = performance.now();
  await page.reload();
  await checkBoundary();
  console.log('native_catalog_load=' + browserName + ':1000:reload-and-select-ms=' + Math.round(performance.now() - start));
  const upload = nativeBrowserReply(page, 'POST', endpoint + '/file');
  await page.locator('[data-cy="upload-file-select"]').setInputFiles({
    name: 'last.txt', mimeType: 'text/plain', buffer: Buffer.from('file 1001')
  });
  assert.equal((await upload).status(), 201);
  await page.locator('[data-cy="close-upload-report"]').click();
  await unknown.waitFor();
  assert.equal(await rows.count(), 1001);
  assert.equal(await rows.filter({hasText: warning}).count(), 0);
  assert.equal((await row('size-unit.xml').locator('.mat-column-size').innerText()).trim(), 'nicht berechnet');
  assert.equal(await screen.locator('mat-row.isDependency').count(), 0);
  await row('last.txt').locator('mat-checkbox input').check();
  await page.locator('[data-cy="delete-files"]').click();
  const deletion = nativeBrowserReply(page, 'DELETE', endpoint + '/files');
  await page.locator('mat-dialog-container [data-cy="dialog-confirm"]').click();
  const result = await deletion;
  assert.equal(result.status(), 207);
  assert.deepEqual((await result.json()).deleted, ['Resource/last.txt']);
  await unknown.waitFor({state: 'detached'});
  await checkBoundary();
}

for (const version of ['19.0', '19.2']) {
  const modern = version === '19.2';
  const files = [
    ...(modern ? [resource('stats-w', 'WIDGET', '1.0', 'TASK')] : []),
    resource('stats-e', 'editor', '1.0'),
    resource('stats-u', modern ? 'PLAYER' : 'player', '7.0'),
    resource('stats-p', 'player', '6.0')
  ];
  await withOwnedNativeParticipantBrowser({
    scenario: 'catalog-statistics-' + version, originalUiVersion: version, seed, browserName,
    async run({browser, base, password, output}) {
      const page = await browser.newPage({viewport: {width: 1440, height: 912}, locale: 'de-DE'});
      page.setDefaultTimeout(15_000);
      const errors = [], observations = [];
      page.on('pageerror', error => errors.push(error.name));
      const overviewPath = path.slice(0, -'/files'.length);
      const views = [];
      page.on('request', request => {
        const url = new URL(request.url());
        if (url.pathname === overviewPath && request.method() === 'GET') views.push(url.searchParams.get('view'));
      });
      try {
        const {sessionToken, numeric} = await openWorkspaceFiles(page, base, password, workspace);
        await page.getByText('Dieser Arbeitsbereich enthält noch keine Dateien!', {exact: true}).waitFor();
        const sent = nativeBrowserReply(page, 'POST', '/workspace/' + numeric + '/file');
        await page.locator('[data-cy=upload-file-select]').setInputFiles(files);
        const receipt = await sent;
        assert.equal(receipt.status(), 201);
        assert.equal(await receipt.request().headerValue('authtoken'), sessionToken);
        await page.locator('[data-cy=close-upload-report]').click();
        const panel = page.locator('mat-expansion-panel').filter({
          has: page.locator('[data-cy="files-checkAll-Resource"]')
        });
        for (const stage of ['uploaded', 'reloaded']) {
          if (stage === 'reloaded') await page.reload();
          await page.locator('#originalWorkspaceFiles[aria-busy="false"]').waitFor();
          await panel.locator('[data-cy="stats-p-1.0.html"]').waitFor();
          const group = await panel.locator('mat-panel-description span').allTextContents();
          const summary = await page.locator('app-original-workspace-file-notice').filter({
            hasText: /wird ignoriert|werden ignoriert|Arbeitsbereich sind Valide/
          }).innerText();
          observations.push({stage, group, summary});
          await page.screenshot({path: join(output, stage + '.png')});
          assert.deepEqual(group.map(text => text.trim()), [files.length + ' Dateien',
            ', davon ' + (modern ? 1 : 2) + ' Fehlerhaft']);
          assert.equal(summary.trim(), modern
            ? '1 Datei von 4 ist nicht valide oder hat fehlende Abhängigkeiten und wird ignoriert!'
            : '2 Dateien von 3 sind nicht valide oder haben fehlende Abhängigkeiten und werden ignoriert!');
        }
        const catalog = await fetch(base + path, {headers: {Authorization: 'Bearer ' + sessionToken}});
        assert.equal(catalog.status, 200);
        const {items} = await catalog.json();
        assert.equal(items.length, files.length);
        assert.ok(items.every(file => !Object.hasOwn(file.metadata, 'veronaModuleType')));
        const adapted = await fetch(base + path + '?view=original-workspace-files',
          {headers: {Authorization: 'Bearer ' + sessionToken}});
        assert.equal(adapted.status, 200);
        const view = await adapted.json();
        assert.deepEqual(view.items.map(item => item.sourcePackageId).sort(), items.map(item => item.sourcePackageId).sort());
        assert.deepEqual(view.items.map(item => item.metadata.veronaModuleType).sort(),
          ['editor', 'player', 'player', ...(modern ? ['widget'] : [])]);
        const headers = {Authorization: 'Bearer ' + sessionToken};
        const overview = await fetch(base + overviewPath, {headers});
        assert.equal(overview.status, 200);
        const {workspaceOverview: full} = await overview.json();
        assert.ok(full.sourcePackageCount >= files.length);
        assert.equal(typeof full.openTestRunCount, 'number');
        const context = await fetch(base + overviewPath + '?view=original-workspace-files', {headers});
        assert.equal(context.status, 200);
        assert.deepEqual(await context.json(), {workspaceOverview: {tenant: full.tenant, workspace: full.workspace}});
        assert.ok(views.length >= 3 && views.every(value => value === 'original-workspace-files'), JSON.stringify(views));
        console.log('native_catalog_statistics=' + version + ':file-scope-matches-full-overview:passed');
        assert.deepEqual(errors, []);
        console.log('native_catalog_statistics=' + version + ':module-types-and-player-bounds:passed');
        await checkUsageAtLimit({page, base, numeric, sessionToken, initialCount: files.length});
        assert.deepEqual(errors, []);
        console.log('native_catalog_statistics=' + version + ':file-usage-at-1000-1001-and-back:passed');
      } finally {
        await writeFile(join(output, 'statistics.json'), JSON.stringify({observations, errors}, null, 2) + '\n');
        await page.close();
      }
    }
  });
}
