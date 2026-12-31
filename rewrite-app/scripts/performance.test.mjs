import assert from 'node:assert/strict';
import test from 'node:test';
import {order, summarize} from './performance/analysis.mjs';
import {checkVersionedCsv, versionedHeader} from './performance/versioned-export.mjs';
import {verifyTargets, group, login, bookletName} from './performance/fixture.mjs';

const records = (count, latency) => Array.from({length: count + 2}, (_, n) => {
  const ms = 100 + (n % 11);
  const values = [ms, latency(ms, n)];
  return {key: '11/http', index: n - 2, sides: values.map(ms => ({metrics: {ms, sessionsPerSecond: 1000 / ms}}))};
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
  const csv = (...rows) => checkVersionedCsv(Buffer.from([versionedHeader, ...rows].join('\n')), 'ws', expected);
  const a = row('a', expected.get('100')), b = row('b', expected.get('101'));
  assert.equal(csv(a, b), csv(b, row('c', expected.get('100'))));
  assert.throws(() => csv(b, a), /session order/);
  assert.throws(() => csv(a), /Missing response/);
  assert.throws(() => csv(a, row('b', expected.get('100'))), /repeated answer/);
});

test('a missing export, duplicate participant or changed value invalidates the run', () => {
  const expected = new Map([['100', 'saved']]);
  const row = {groupname: group, loginname: login.name, bookletname: bookletName, code: '100',
    unitname: 'UNIT.SAMPLE', responses: [{id: 'a', content: '[{"value":"saved","status":"VALUE_CHANGED"}]'}]};
  assert.equal(verifyTargets([row], expected).size, 1);
  assert.throws(() => verifyTargets([], expected), /Missing export/);
  assert.throws(() => verifyTargets([row, row], expected), /Duplicate target/);
  assert.throws(() => verifyTargets([row], new Map([['100', 'newer']])), /Missing confirmed/);
});
