import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {loadCurrentOriginalBookletConfigFixture as load} from './current-original-booklet-config-smoke.mjs';

// Both navigation and answer round trips use the same unmodified Simple
// Player and five IQB Units. Their Booklets and participant modes differ.
export async function prepareOriginalUnitWorkspace(services, scope, displayName) {
  const root = new URL('../test-fixtures/original-testcenter/', import.meta.url);
  const {currentOriginalBookletConfigPackage: source} = JSON.parse(await readFile(new URL('corpus.json', root), 'utf8'));
  await services.platform.createTenant({tenantKey: scope.tenantKey, displayName});
  await services.platform.createWorkspace({...scope, displayName});
  const upload = async (fileName, sourceDocument, mediaType = 'application/xml') => {
    const result = await services.contentIntake.uploadWorkspaceFile({...scope, fileName, sourceDocument, mediaType});
    assert.equal(result.sourcePackage?.status, 'accepted', fileName);
  };
  assert.equal(source.player.sha256, 'bece3e969e4267a5690620b4a9b056c5245c02697628b1306dca630423a7b2d3');
  await upload('verona-player-simple-6.0.html', (await load(source.player)).toString(), 'text/html');
  assert.equal(source.units.length, 5);
  for (const [fixture, id, sha256] of source.units) {
    await upload('CY_Unit' + id.slice(-3) + '.xml', (await load({fixture, sha256, encoding: 'base64'})).toString());
  }
  return upload;
}
