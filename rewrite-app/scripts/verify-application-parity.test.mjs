import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { applicationTargets } from './application-parity-targets.mjs';
import { readImageBuild, verifyMigrations } from './docker-runtime-observation.mjs';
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

const tapReport = name => [
  'TAP version 13', '    ok 1 - ' + name, 'ok 1 - parent', '1..1',
  '# tests 1', '# suites 1', '# pass 1', '# fail 0', '# cancelled 0',
  '# skipped 0', '# todo 0', '# duration_ms 12.5', ''
].join('\n');

test('an unexecuted name, a skipped test, a failure and an incomplete process never count', () => {
  const suite = { command: 'test:compatibility:built', checks: [{ name: 'exact case', key: 'id' }] };
  const log = tapReport('exact case');
  assert.deepEqual(checkOutput(suite, { status: 0, log }, fixture), ['id']);
  for (const change of ['# Subtest: exact case', 'ok 1 - exact case later', 'ok 1 - exact case # SKIP', 'not ok 1 - exact case']) {
    assert.throws(() => checkOutput(suite, { status: 0, log: log.replace('ok 1 - exact case', change) }, fixture));
  }
  for (const tail of ['# fail 1', '# skipped 1', '# cancelled 1', '# todo 1']) {
    assert.throws(() => checkOutput(suite, { status: 0, log: log + tail }, fixture));
  }
  for (const status of [null, 1, undefined]) assert.throws(() => checkOutput(suite, { status, log }, fixture));
});

test('the native browser cohort requires its IndexedDB tests inside a complete TAP report', () => {
  const suite = { command: 'smoke:ui:native-monitor:built', checks: [
    { name: 'worker case', source: 'background', key: 'case' },
    { name: 'ui:passed', key: 'browser' }
  ] };
  const read = text => checkOutput(suite, { status: 0, log: text + 'ui:passed\n' }, fixture);
  assert.throws(() => read('worker case\n'));
  assert.throws(() => read(tapReport('other') + 'worker case\n'));
  assert.throws(() => read(tapReport('worker case').replace('# pass 1', '# pass 0')));
  assert.deepEqual(read(tapReport('worker case')), ['case', 'browser']);
});

test('each of the four static test processes requires its own complete TAP report', () => {
  const suite = { command: 'ci:static', checks: [{ name: 'exact case', key: 'id' }] };
  const last = tapReport('exact case');
  const prefix = tapReport('other').repeat(3);
  const run = log => checkOutput(suite, { status: 0, log }, fixture);
  assert.deepEqual(run(prefix + last), ['id']);
  for (const changed of [
    last, prefix + last.split('1..1')[0], last + prefix.slice(0, -12),
    prefix + last.replace('1..1','1..2'), prefix + last.replace('ok 1 - parent','ok 2 - parent'),
    prefix + last.replace('# tests 1','# tests 2'), prefix + last.replace('# suites 1','# suites 0'),
    prefix + last.replace('# fail 0\n',''), prefix + last.replace('# pass 1','# pass 2'),
    prefix + last.replace('TAP version 13',''), prefix + last + 'ok 1 - extra\n',
    prefix + tapReport('other') + 'ok 1 - exact case\n'
  ]) assert.throws(() => run(changed));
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
  const lines = [
    'Docker image and manifest agree on build ' + fixture.commit,
    'Docker restart retained schema=86 and its migration history',
    'Docker runtime smoke passed for build ' + fixture.commit + ' schema=86'
  ];
  const actual = lines.join('\n');
  assert.equal(checkOutput(image, { status: 0, log: actual }, fixture).length, 3);
  for (const omitted of lines) {
    const log = lines.filter(line => line !== omitted).join('\n');
    assert.throws(() => checkOutput(image, { status: 0, log }, fixture), /missing/);
  }
  assert.throws(() => checkOutput(image, { status: 0, log: actual }, { ...fixture, schema: 87 }));
  assert.throws(() => checkOutput(image, { status: 0, log: actual }, { ...fixture, commit: 'old' }));
});

test('Docker smoke reads the image build even when the caller supplied no expected metadata', () => {
  const id = 'sha256:' + 'b'.repeat(64);
  const timestamp = '2026-03-19T13:26:09Z';
  const env = ['PORT=4310', 'APP_BUILD_SHA=abc9921', 'APP_BUILD_TIMESTAMP=' + timestamp];
  const inspect = (entries, expected) => readImageBuild({ Id: id, Config: { Env: entries } }, expected);
  assert.deepEqual(inspect(env), { id, commit: 'abc9921', timestamp });
  assert.deepEqual(inspect(env, { APP_BUILD_SHA: 'abc9921', APP_BUILD_TIMESTAMP: timestamp }), inspect(env));
  assert.throws(() => inspect(env, { APP_BUILD_SHA: 'deadbee' }), /requested APP_BUILD_SHA/);
  assert.throws(() => inspect(env, { APP_BUILD_TIMESTAMP: 'unknown' }), /requested APP_BUILD_TIMESTAMP/);
  assert.throws(() => inspect(env.slice(0, -1)), /ambiguous.*TIMESTAMP/);
  assert.throws(() => inspect([...env, 'APP_BUILD_SHA=other']), /ambiguous.*SHA/);
  assert.throws(() => readImageBuild({ Id: 'tag:local', Config: { Env: env } }), /inspection/);
});

test('Docker smoke requires consecutive SQLite migrations with application times', () => {
  const first = { version: 1, name: 'first', applied_at: '2026-03-19T13:26:09Z' };
  const second = { ...first, version: 2, name: 'second' };
  verifyMigrations([first, second], 2);
  for (const history of [[second], [second, first], [first, first], [first, { ...second, applied_at: '' }]]) {
    assert.throws(() => verifyMigrations(history, 2), /migration history/);
  }
});

test('login appearance, starter controls and study navigation require separate browser observations', () => {
  const suite = plan.suites.find(entry => entry.command === 'smoke:ui:role-starters:built');
  const markers = ['19.0', '19.2'].flatMap(version => [
    'participant-and-monitor-login-on-dark-system',
    'study-only-roster-preserves-profile-and-starts-without-participants',
    'monitor-group-readable-and-operable',
    'logout-survives-immediate-monitor-reopen',
    'study-heading-and-home-link',
    'monitor-study-readable-and-operable',
    'sys-check-login-readable-and-operable'
  ].map(name => 'role_starter=' + version + '-' + name + ':passed'));
  const run = lines => checkOutput(suite, { status: 0, log: lines.join('\n') }, fixture);
  assert.equal(run(markers).length, 14);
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
  const record = { commit: fixture.commit, command: suite.command, status: 0, folder: 'smoke-ui-native-monitor-built-sample',
    startedAt:'2026-12-26T12:00:00.000Z', elapsedMs:1200 };
  const folder = join(directory, record.folder);
  const file = join(folder, 'browser/native-system-check/result.json');
  await mkdir(join(folder, 'browser/native-system-check'), { recursive: true });
  const attempt = join(folder, 'attempt.json');
  await writeFile(attempt, JSON.stringify(record));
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
  await assert.rejects(read({ elapsedMs: 1201 }), /Mismatched/);
  await assert.rejects(read({ startedAt: undefined }), /Mismatched/);
  const {digest, ...original} = record;
  for (const change of [{status:1},{command:'ci:static'},{folder:'stale'},{elapsedMs:-1},{startedAt:'invalid'}]) {
    await writeFile(attempt, JSON.stringify({...original,...change}));
    await assert.rejects(read(), /Mismatched/);
  }
  await writeFile(attempt, JSON.stringify(original));
  await writeFile(file, JSON.stringify({ success: true, checks: ['saved', 'other'] }));
  await assert.rejects(read(), /changed/);
});
