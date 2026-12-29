import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {basename} from 'node:path';
import {brotliDecompressSync} from 'node:zlib';
const fixture = file => new URL('../test-fixtures/original-testcenter/' + file, import.meta.url);
const {currentOriginalSamplePackage: source, booklets} = JSON.parse(await readFile(fixture('corpus.json'), 'utf8'));
const originalUnitHashes = new Map([
  ['sampledata/Unit.xml', '672563543f1a9ec153161393baf8b152135f6f270af85328876953e7ced0178b'],
  ['sampledata/Unit2.xml', '6c16e655a4520480866c9e0a697e1d4d9834ac2a606be54cbe59fda4802315f1']
]);
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
export const tenantKey = 'owned-original-sample';
export const workspaceKey = 'sample';
async function readSource(asset) {
  const raw = await readFile(fixture(asset.fixture));
  const decoded = asset.encoding ? Buffer.from(raw.toString('utf8').trim(), 'base64') : raw;
  const bytes = asset.encoding === 'brotli-base64' ? brotliDecompressSync(decoded) : decoded;
  if (asset === similarBooklet) {
    // The pinned 19.2 sample only updated the schema URL of the earlier fixture.
    const updated = Buffer.from(bytes.toString('utf8').replace(
      'https://raw.githubusercontent.com/iqb-berlin/testcenter/17.6.0/definitions/vo_Booklet.xsd',
      'https://w3id.org/iqb/spec/testcenter-booklet-xml/18.0'
    ));
    assert.equal(hash(updated), 'af3f5e57a81af63aa06536ee8b158ec6921afb7a59fe6a44125e932788cb627e');
    return updated;
  }
  assert.equal(hash(bytes), asset.sha256, asset.fixture);
  const originalHash = originalUnitHashes.get(asset.sourcePath);
  if (!originalHash) return bytes;
  // The pinned Original changed only the schema declaration in these two Units.
  const original = Buffer.from(bytes.toString('utf8').replace('unit-xml/17.4"', 'unit-xml/17.6"'));
  assert.equal(hash(original), originalHash, asset.sourcePath);
  return original;
}

export {hash, originalUnitHashes, source};

export async function publishOriginalSample(services, selected = source.booklet) {
  await services.platform.createTenant({tenantKey, displayName: 'Owned Original Sample'});
  await services.platform.createWorkspace({tenantKey, workspaceKey, displayName: 'Sample'});
  const put = (fileName, sourceDocument, mediaType = 'application/xml') =>
    services.contentIntake.uploadWorkspaceFile({tenantKey, workspaceKey, fileName, sourceDocument, mediaType});
  const dependencies = [
    [source.definition, 'text/html'],
    [source.player, 'text/html'],
    [source.codingScheme, 'application/json'],
    [source.resourcePackage, 'application/zip'],
    ...source.units.map(unit => [unit, 'application/xml'])
  ];
  for (const [asset, mediaType] of dependencies) {
    const bytes = await readSource(asset);
    const document = mediaType === 'application/zip' || mediaType === 'application/json' ?
      'data:' + mediaType + ';base64,' + bytes.toString('base64') : bytes.toString('utf8');
    await put(basename(asset.sourcePath), document, mediaType);
  }
  const published = await put(basename(selected.sourcePath), (await readSource(selected)).toString('utf8'));
  assert.equal(published.workspaceAvailability.status, 'available');
  return put;
}

export const similarBooklet = booklets.find(book => book.bookletKey === 'BOOKLET.SAMPLE-3');
