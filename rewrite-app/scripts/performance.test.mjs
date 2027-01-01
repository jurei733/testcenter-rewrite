import assert from 'node:assert/strict';
import test from 'node:test';
import {order, summarize} from './performance/analysis.mjs';
import {checkVersionedCsv, sessionOwners, versionedHeader} from './performance/versioned-export.mjs';
import {compareMonitorRows, monitorSnapshot} from './performance/scenarios.mjs';
import {verifyTargets, group, login, bookletName} from './performance/fixture.mjs';

const records = (count, latency) => Array.from({length: count + 2}, (_, n) => {
  const ms = 100 + (n % 11);
  const values = [ms, latency(ms, n)];
  return {key: '11/http', index: n - 2, sides: values.map(ms => {
    const session = {startMs: 1, saveMs: 2, updateMs: 3, sessionMs: ms};
    return {metrics: {ms, sessionsPerSecond: 1000 / ms, ...session}, timings: [session]};
  })};
});

test('balanced blocks and bootstrap keep samples paired and expose a deliberate delay', () => {
  assert.deepEqual([0, 1, 2, 3].map(order), [[0, 1], [1, 0], [1, 0], [0, 1]]);
  for (const [factor, verdict] of [[1, 'within-resolution'], [1.01, 'slower'], [1.2, 'slower']]) {
    const rows = records(100, (ms, n) => n < 2 ? ms * 10 : ms * factor);
    const {values} = summarize(rows, {'11/http': 100})['11/http'];
    for (const metric of [values.ms, values.sessionsPerSecond]) {
      assert.equal(metric.median.verdict, verdict);
      assert.equal(metric.p90.verdict, verdict);
    }
  }
});

test('a short, truncated, non-finite or repeated sample cannot certify a measurement', () => {
  const rows = records(5, ms => ms);
  const plan = {'11/http': 5};
  assert.equal(summarize(rows, plan)['11/http'].values.ms.median.verdict, 'insufficient');
  assert.throws(() => summarize(rows.slice(1), plan), /Incomplete pairs/);
  assert.throws(() => summarize([...rows, rows[1]], plan), /Duplicate pair/);
  rows[2].sides[0].metrics.ms = NaN;
  assert.throws(() => summarize(rows, plan));
});

test('zero blocking is valid but a metric lost by both builds cannot go unnoticed', () => {
  const rows = records(5, ms => ms);
  const plan = {'11/http': 5};
  for (const pair of rows) {
    for (const side of pair.sides) Object.assign(side.metrics, {loopP99Ms: 0, loopMaxMs: 0, blockedMs: 0});
  }
  assert.deepEqual(summarize(rows, plan)['11/http'].values.blockedMs.medians, [0, 0]);
  for (const side of rows.at(-1).sides) delete side.metrics.sessionsPerSecond;
  assert.throws(() => summarize(rows, plan), /Incomplete metrics/);
});

test('versioned CSV enforces local order, independent random IDs and complete unique answers', () => {
  const expected = new Map([['100', 'A, "B"'], ['101', 'B']]);
  const row = (session, value) => {
    const a = JSON.stringify([{id: 'text', status: 'VALUE_CHANGED', value}]);
    return ['original-interface', 'ws', login.name, group, session, 'run-' + session, bookletName, 'UNIT.SAMPLE',
      JSON.stringify({unitState: {dataParts: {a}}}), 'created', '2026-01-01', '', '', group, '']
      .map(value => '"' + value.replaceAll('"', '""') + '"').join(',');
  };
  const owners = (...ids) => sessionOwners(ids.map((id, i) => ({
    participantSession: {participantSessionId: id, participantCode: String(100 + i)},
    latestTestRun: {participantSessionId: id, testRunId: 'run-' + id}
  })), expected);
  const csv = (...rows) => checkVersionedCsv(Buffer.from([versionedHeader, ...rows].join('\n')), 'ws', expected, owners('a', 'b'));
  const a = row('a', expected.get('100')), b = row('b', expected.get('101'));
  const other = Buffer.from([versionedHeader, b, row('c', expected.get('100'))].join('\n'));
  assert.equal(csv(a, b), checkVersionedCsv(other, 'ws', expected, owners('c', 'b')));
  assert.throws(() => csv(row('a', 'B'), row('b', expected.get('100'))), /Wrong answer/);
  assert.throws(() => csv(a, b.replace('text', 'other-field')));
  assert.throws(() => csv(a, b.replace('VALUE_CHANGED', 'NOT_REACHED')));
  assert.throws(() => csv(a, b.replace('run-b', 'run-a')), /Wrong session/);
  assert.throws(() => csv(a, a), /session order/);
  assert.throws(() => csv(a), /Missing response/);
  assert.throws(() => csv(a, row('b', expected.get('100'))), /Wrong answer/);
});

test('a missing export, duplicate participant or changed value invalidates the run', () => {
  const expected = new Map([['100', 'saved']]);
  const row = {groupname: group, loginname: login.name, bookletname: bookletName, code: '100',
    unitname: 'UNIT.SAMPLE', responses: [{id: 'answers', content: '[{"id":"required-text-field","value":"saved","status":"VALUE_CHANGED"}]'}]};
  assert.equal(verifyTargets([row], expected).size, 1);
  const wrong = structuredClone(row);
  wrong.responses[0].content = wrong.responses[0].content.replace('required-text-field', 'other');
  assert.throws(() => verifyTargets([wrong], expected), /Missing confirmed/);
  assert.throws(() => verifyTargets([], expected), /Missing export/);
  assert.throws(() => verifyTargets([row, row], expected), /Duplicate target/);
  assert.throws(() => verifyTargets([row], new Map([['100', 'newer']])), /Missing confirmed/);
});

test('all pairs missing the same time and extra writes in a single session fail the comparison', () => {
  const one = {coldMs: 1, loginMs: 1, startMs: 1, pageMs: 1, saveMs: 1, nextMs: 1, backMs: 1, putMs: 1,
    queueMs: 1, sessionMs: 1, requests: 138, writes: 2, reads: 1, bytes: 42, blockedMs: 0};
  const key = '11/browser-2';
  const pairs = [-2, -1, 0].map(index => ({key, index, sides: [0, 1].map(() => ({
    metrics: {...one, ms: 1, sessionsPerSecond: 2}, timings: [{...one}, {...one}]
  }))}));
  const check = () => summarize(pairs, {[key]: 1});
  check();
  assert.throws(() => summarize(pairs.map(p => ({...p, key: '11/instrumented-2'})),
    {'11/instrumented-2': 1}), /visibleStartMs/);
  pairs[2].sides[1].timings[1].putMs = -1;
  assert.throws(check, /putMs/);
  pairs[2].sides[1].timings[1].putMs = 1;
  pairs[2].sides[1].timings[1].writes++;
  assert.throws(check, /response writes/);
  for (const pair of pairs) for (const side of pair.sides) delete side.metrics.putMs;
  assert.throws(check, /putMs/);
});

test('monitor rows compare by participant, booklet and state, ignoring only local IDs and time', () => {
  const a = {timestamp: 1, loginName: 'a', testId: 1, personId: 1, code: '100', bookletName, unitName: 'first'};
  const b = {...a, code: '101', personId: 2, testId: 2};
  const before = monitorSnapshot([a, b]);
  assert.deepEqual(before, monitorSnapshot([b, {...a, testId: 3, personId: 4, timestamp: 2}]));
  assert.throws(() => monitorSnapshot([a, {...b, code: '100'}]), /Duplicate/);
  assert.notDeepEqual(before, monitorSnapshot([a, {...b, unitName: 'second'}]));
});

test('monitor evidence preserves normalized rows and every changed field even on failure', async () => {
  const a = {timestamp: 1, loginName: 'a', testId: 1, personId: 1, code: '100', bookletName, unitName: 'first'};
  const b = {...a, code: '101', personId: 2, testId: 2};
  const before = monitorSnapshot([b, a]);
  let saved;
  const compare = rows => compareMonitorRows(before, monitorSnapshot(rows), async report => {
    saved = JSON.parse(JSON.stringify(report));
  });
  await compare([a, {...b, testId: 3, personId: 4, timestamp: 2}]);
  assert.deepEqual(saved.differences, []);
  assert.deepEqual(saved.rows.map(row => row.code), ['100', '101']);
  for (const key of ['timestamp', 'testId', 'personId']) assert.ok(!Object.hasOwn(saved.rows[0], key));
  await assert.rejects(compare([{...a, unitName: 'second', status: 'running'}]), /Monitor participant/);
  assert.deepEqual(saved.differences.map(row => row.field), ['unitName', 'status', 'row']);
  assert.equal(saved.differences[0].reference, 'first');
  assert.equal(saved.differences[0].candidate, 'second');
  assert.equal(saved.differences[2].reference.code, '101');
  await assert.rejects(compare([a, b, {...b, code: '102', personId: 3, testId: 3}]), /Monitor participant/);
  assert.equal(saved.differences[0].candidate.code, '102');
});

test('paired writes require SQL observations and the slowest of both sessions', () => {
  const key = '11/write-2';
  const pairs = [-2, -1, 0].map(index => ({key, index, sides: [0, 1].map(() => ({
    metrics: {ms: 5, putMs: 4, calls: 10, rows: 8, sqlExecMs: 2}, timings: [{putMs: 4}, {putMs: 3}]
  }))}));
  const check = () => summarize(pairs, {[key]: 1});
  check();
  pairs[2].sides[0].timings[1].putMs = 7;
  assert.throws(check, /Inconsistent group/);
  pairs[2].sides[0].timings[1].putMs = 3;
  for (const pair of pairs) for (const side of pair.sides) delete side.metrics.sqlExecMs;
  assert.throws(check, /sqlExecMs/);
});
