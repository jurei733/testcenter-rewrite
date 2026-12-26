import assert from 'node:assert/strict';
import {mkdtemp, mkdir, writeFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import {collectInventory, parseSpec} from './iqb-cypress-inventory.mjs';

test('nested suites, disabled tests and duplicate labels have distinct source identities', () => {
  const spec = [
    "describe('logos', () => {",
    "  it('first', () => { throw Error('never execute the spec'); });",
    "  it.skip('first', () => {});",
    "  context.skip('inner', () => { specify('first', () => {}); });",
    '});'
  ].join('\n');
  const {declarations, scenarios} = parseSpec('Booklet-Config/header_hidden.cy.ts', spec, '19.0.0');
  assert.equal(declarations, 3);
  assert.deepEqual(scenarios.map(row => row.skipped), [false, true, true]);
  assert.deepEqual(scenarios.map(row => row.key), [2,3,4].map(n => '19.0/Booklet-Config/header_hidden:' + n));
  assert.deepEqual(scenarios[2].title, ['logos', 'inner', 'first']);
  assert.ok(scenarios.every(row => row.targets.join() === 'P038'));
  assert.equal(new Set(scenarios.map(row => row.sha)).size, 3);
});

test('each StarS and Speedtest repetition has a separate case, while a changed loop is rejected', () => {
  const stars = "describe.skip('review', () => { const TOTAL_UNITS = 28; units.forEach(({id}) => it(id, () => {})); });";
  const speed = "const TOTAL_UNITS = 7; units.forEach(({id}) => it('speed-' + id, () => {}));";
  for (const [file, text, count] of [['stars',stars,28],['speed',speed,7]]) {
    const path = 'Load-Player/' + file + '.cy.ts';
    const {declarations, scenarios} = parseSpec(path, text, '19.2.0');
    assert.equal(declarations, 1);
    assert.equal(new Set(scenarios.map(row => row.key)).size, count);
    assert.equal(scenarios.at(-1).ordinal, count);
    assert.ok(scenarios.every(row => row.skipped === (file === 'stars')));
    assert.equal(new Set(scenarios.map(row => row.sha)).size, 1);
    assert.throws(() => parseSpec(path, text.replace(String(count),'4'), '19.2.0'), /repeat count/);
  }
});

test('unmapped specs, additional declarations, focused tests and invalid syntax are refused', () => {
  const leaf = "it('case', () => {});\n";
  const file = 'Workspace-Admin/results.cy.ts';
  assert.throws(() => parseSpec('New/unknown.cy.ts',leaf,'19.0.0'), /Unmapped spec/);
  assert.throws(() => parseSpec(file,leaf.repeat(4),'19.0.0'), /Unmapped case/);
  assert.throws(() => parseSpec(file,leaf.replace('it(', 'it.only('),'19.0.0'), /Focused spec/);
  assert.throws(() => parseSpec(file,'it(','19.0.0'), /Unreadable/);
});

test('manifest verification precedes parsing and cannot accept a partial checkout', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'iqb-spec-inventory-'));
  t.after(() => rm(dir, {recursive:true, force:true}));
  const base = join(dir,'e2e','src','e2e');
  await mkdir(base, {recursive:true});
  await writeFile(join(base,'study-monitor.cy.ts'), "throw Error('must not evaluate');");
  await assert.rejects(collectInventory('19.0.0', dir), /does not match/);
  await assert.rejects(collectInventory('19.2.0', dir), /does not match/);
  await assert.rejects(collectInventory('master', dir), /Expected IQB release/);
});
