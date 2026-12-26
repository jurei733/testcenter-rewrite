import assert from 'node:assert/strict';
import {join} from 'node:path';
import {writeFile} from 'node:fs/promises';
import {nativeBrowserReply, withOwnedNativeParticipantBrowser} from './native-participant-browser-fixture.mjs';
import {openWorkspaceFiles, seedWorkspaceWriter} from './native-workspace-writer.mjs';

const scope = {tenantKey: 'catalog-counts', workspaceKey: 'modules'};
const label = 'Modulstatistik';
const username = 'catalog-writer';
const path = '/api/v1/tenants/' + scope.tenantKey + '/workspaces/' + scope.workspaceKey + '/files';

const workspace = {scope, label, username};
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

for (const version of ['19.0', '19.2']) {
  const modern = version === '19.2';
  const files = [
    ...(modern ? [resource('stats-w', 'WIDGET', '1.0', 'TASK')] : []),
    resource('stats-e', 'editor', '1.0'),
    resource('stats-u', modern ? 'PLAYER' : 'player', '7.0'),
    resource('stats-p', 'player', '6.0')
  ];
  await withOwnedNativeParticipantBrowser({
    scenario: 'catalog-statistics-' + version, originalUiVersion: version, seed,
    async run({browser, base, password, output}) {
      const page = await browser.newPage({viewport: {width: 1440, height: 912}, locale: 'de-DE'});
      page.setDefaultTimeout(15_000);
      const errors = [], observations = [];
      page.on('pageerror', error => errors.push(error.name));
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
        assert.deepEqual(errors, []);
        console.log('native_catalog_statistics=' + version + ':module-types-and-player-bounds:passed');
      } finally {
        await writeFile(join(output, 'statistics.json'), JSON.stringify({observations, errors}, null, 2) + '\n');
        await page.close();
      }
    }
  });
}
