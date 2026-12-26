import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { applicationTargets } from './application-parity-targets.mjs';
import { buildPlan, checkOutput, readObservation } from './verify-application-parity.mjs';

const matrix = readFileSync(new URL('../../rewrite-feature-matrix.md', import.meta.url), 'utf8');
const { scripts } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const plan = buildPlan(matrix, scripts);
const fixture = { commit: 'a'.repeat(40), schema: 86 };

test('all advertised UI checks use current screens, including commands that build first', () => {
  const retired = Object.entries(scripts).filter(([name, command]) =>
    (name === 'smoke:ui' || name.startsWith('smoke:ui:')) && /\bsmoke-ui\.mjs\b/.test(command)
  ).map(([name]) => name);
  assert.deepEqual(retired, []);
});

test('every v1 parity requirement is bound to an existing command and at least one named observation', () => {
  const keys = new Set(plan.suites.flatMap(s => s.checks.map(check => check.key)));
  assert.equal(plan.rows.length, 111);
  assert.equal(plan.suites[0].command, 'ci:static');
  for (const row of plan.rows) {
    assert.ok(row.checks.length > 0 && row.checks.every(key => keys.has(key)), row.id);
  }
  assert.deepEqual(new Set(plan.rows.flatMap(row => row.checks)), keys);
});

test('missing, new, renamed, reordered and untested requirements break the plan', () => {
  const [first, second, ...rest] = applicationTargets;
  assert.throws(() => buildPlan(matrix, scripts, [second, ...rest]), /count/);
  const added = '| Added | evidence | ' + String.fromCharCode(96) + 'v1 parity' + String.fromCharCode(96) + ' | test |';
  assert.throws(() => buildPlan(matrix + '\n' + added, scripts), /count/);
  assert.throws(() => buildPlan(matrix.replace(first[1], 'changed'), scripts), /matrix row/);
  assert.throws(() => buildPlan(matrix, scripts, [second, first, ...rest]), /matrix row/);
  assert.throws(() => buildPlan(matrix, scripts, [first.slice(0, 2), second, ...rest]), /matrix row/);
  assert.throws(() => buildPlan(matrix, scripts, [[...first, first[2]], second, ...rest]), /Duplicate/);
  assert.throws(() => buildPlan(matrix, {}, applicationTargets), /Unknown suite/);
});

test('an unexecuted name, a skipped test, a failure and an incomplete process never count', () => {
  const suite = { command: 'ci:static', checks: [{ name: 'exact case', key: 'id' }] };
  const log = 'ok 4 - exact case\n# pass 1\n# skipped 0\n';
  assert.deepEqual(checkOutput(suite, { status: 0, log }, fixture), ['id']);
  for (const change of ['# Subtest: exact case', 'ok 4 - exact case later', 'ok 4 - exact case # SKIP', 'not ok 4 - exact case']) {
    assert.throws(() => checkOutput(suite, { status: 0, log: log.replace('ok 4 - exact case', change) }, fixture));
  }
  for (const tail of ['# fail 1', '# skipped 1', '# cancelled 1', '# todo 1']) {
    assert.throws(() => checkOutput(suite, { status: 0, log: log + tail }, fixture));
  }
  for (const status of [null, 1, undefined]) assert.throws(() => checkOutput(suite, { status, log }, fixture));
});

test('the browser, system check and Docker markers require their own successful source and build', () => {
  const suite = { command: 'smoke:ui:native-monitor:built', checks: [
    { name: 'check:passed', key: 'a' }, { name: 'stored report', source: 'systemCheck', key: 'b' }
  ] };
  const log = 'check:passed\nstored report\n';
  const systemCheck = { success: true, checks: ['stored report'] };
  assert.deepEqual(checkOutput(suite, { status: 0, log, systemCheck }, fixture), ['a', 'b']);
  assert.throws(() => checkOutput(suite, { status: 0, log: 'prefix ' + log, systemCheck }, fixture));
  assert.throws(() => checkOutput(suite, { status: 0, log }, fixture));
  assert.throws(() => checkOutput(suite, { status: 0, log, systemCheck: { ...systemCheck, success: false } }, fixture));
  const image = plan.suites.find(entry => entry.command === 'smoke:docker:runtime');
  const actual = 'Docker runtime smoke passed for build ' + fixture.commit + ' schema=86';
  assert.equal(checkOutput(image, { status: 0, log: actual }, fixture).length, 1);
  assert.throws(() => checkOutput(image, { status: 0, log: actual }, { ...fixture, schema: 87 }));
  assert.throws(() => checkOutput(image, { status: 0, log: actual }, { ...fixture, commit: 'old' }));
});

test('study navigation and the operability of the study starter require separate browser observations', () => {
  const suite = plan.suites.find(entry => entry.command === 'smoke:ui:role-starters:built');
  const markers = ['19.0', '19.2'].flatMap(version => [
    'study-only-roster-preserves-profile-and-starts-without-participants',
    'monitor-group-readable-and-operable',
    'study-heading-and-home-link',
    'monitor-study-readable-and-operable',
    'sys-check-login-readable-and-operable'
  ].map(name => 'role_starter=' + version + '-' + name + ':passed'));
  const run = lines => checkOutput(suite, { status: 0, log: lines.join('\n') }, fixture);
  assert.equal(run(markers).length, 10);
  for (const marker of markers) {
    assert.throws(() => run(markers.filter(line => line !== marker)), /missing/);
  }
});

test('saved evidence stays bound to its suite, revision and complete output', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'tc-parity-observation-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const suite = { command: 'smoke:ui:native-monitor:built', checks: [
    { name: 'passed', key: 'a' }, { name: 'saved', source: 'systemCheck', key: 'b' }
  ] };
  const record = { commit: fixture.commit, command: suite.command, status: 0, folder: 'smoke-ui-native-monitor-built-sample' };
  const folder = join(directory, record.folder);
  const file = join(folder, 'browser/native-system-check/result.json');
  await mkdir(join(folder, 'browser/native-system-check'), { recursive: true });
  await writeFile(join(folder, 'output.log'), 'passed\n');
  await writeFile(file, JSON.stringify({ success: true, checks: ['saved'] }));
  const read = overrides => readObservation(suite, directory, fixture, { ...record, ...overrides });
  const result = await read();
  assert.deepEqual(result.checks, ['a', 'b']);
  record.digest = result.digest;
  assert.deepEqual(await read(), result);
  await assert.rejects(read({ commit: 'old' }), /Mismatched/);
  await assert.rejects(read({ command: 'ci:static' }), /Mismatched/);
  await assert.rejects(read({ folder: record.folder + '/../other' }), /Mismatched/);
  await writeFile(file, JSON.stringify({ success: true, checks: ['saved', 'other'] }));
  await assert.rejects(read(), /changed/);
});
