import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, mkdir, writeFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {collectSamples, partitionSamples} from './iqb-sample-files.mjs';

const map = [
  '    "default" => [',
  '      "sampledata/Unit.xml" => "Unit/SAMPLE_UNIT.XML",',
  '      "sampledata/SysCheck-Report.json" => "SysCheck/reports/SAMPLE_SYSCHECK-REPORT.JSON",',
  '    ],',
  '    "system-test" => [',
  '      "sampledata/system-test/item.xml" => "Unit/item.xml",',
  '    ]'
].join('\n');
const source = new Map([
  ['sampledata/Unit.xml', Buffer.from('<Unit/>')],
  ['sampledata/SysCheck-Report.json', Buffer.from('{"checkId":"sample"}')],
  ['sampledata/system-test/item.xml', Buffer.from('<Unit/>')],
  ['sampledata/aspect/extra.xml', Buffer.from('<Unit/>')]
]);

test('workspace presets retain original names, use a separate report and account for additional samples', () => {
  const {bundles, aspect, report} = partitionSamples(map, source);
  assert.deepEqual(bundles.get('default'), [
    {type: 'Unit', name: 'SAMPLE_UNIT.XML', bytes: source.get('sampledata/Unit.xml')}
  ]);
  assert.equal(bundles.get('system-test')[0].name, 'item.xml');
  assert.deepEqual(report, {checkId: 'sample'});
  assert.deepEqual(aspect, [{name: 'extra.xml', bytes: source.get('sampledata/aspect/extra.xml')}]);
  assert.equal(source.size, 4);
});

test('workspace sample inventory rejects lost, extra, repeated and renamed files', () => {
  const missing = new Map(source);
  missing.delete('sampledata/Unit.xml');
  assert.throws(() => partitionSamples(map, missing), /Unknown or repeated/);
  assert.throws(() => partitionSamples(map, new Map(source).set('sampledata/extra.xml', Buffer.of(0))), /Unmapped/);
  assert.throws(() => partitionSamples(map.replace('Unit/item.xml', 'Unit/SAMPLE_UNIT.XML'), source), /duplicate/);
  assert.throws(() => partitionSamples(map.replace('sampledata/system-test/item.xml', 'sampledata/Unit.xml'), source), /repeated/);
  assert.throws(() => partitionSamples(map.replace('system-test', 'other'), source));
  assert.throws(() => partitionSamples(map.replace('SysCheck/reports/SAMPLE_SYSCHECK-REPORT.JSON', 'SysCheck/report'), source), /Missing sample report/);
});

test('sample comparison requires a release and rejects changed trees before reading any PHP mapping', async t => {
  await assert.rejects(collectSamples('other', '.'), /IQB release/);
  await assert.rejects(collectSamples('19.0.0'), /source directory/);
  const root = await mkdtemp(join(tmpdir(), 'iqb-inventory-'));
  t.after(() => rm(root, {recursive: true, force: true}));
  const folder = join(root, 'sampledata');
  await mkdir(folder);
  await assert.rejects(collectSamples('19.2.0', root), /number of sample files/);
  await mkdir(join(root, 'backend/src/workspace'), {recursive: true});
  await writeFile(join(root, 'backend/src/workspace/WorkspaceInitializer.class.php'), map);
  for (let i = 0; i < 132; i++) await writeFile(join(folder, i + '.xml'), '<Unit/>');
  await assert.rejects(collectSamples('19.0.0', root), /mapping or sample files changed/);
});
