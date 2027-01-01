import assert from 'node:assert/strict';

export const order = index => [0, 3].includes((index + 4) % 4) ? [0, 1] : [1, 0];

function percentile(values, p) {
  const sorted = values.slice().sort((a, b) => a - b);
  const position = p * (sorted.length - 1);
  const low = Math.floor(position);
  return sorted[low] + (sorted[Math.ceil(position)] - sorted[low]) * (position - low);
}

function estimate(pairs, tail) {
  return tail
    ? percentile(pairs.map(pair => pair[1]), .9) / percentile(pairs.map(pair => pair[0]), .9) - 1
    : percentile(pairs.map(([a, b]) => b / a - 1), .5);
}

// Resample whole pairs, never individual requests from the same parallel group.
function interval(pairs, tail) {
  const loss = estimate(pairs, tail);
  if (pairs.length < (tail ? 100 : 48)) return {loss, verdict: 'insufficient'};
  let seed = 3911;
  const estimates = Array.from({length: 2000}, () => estimate(pairs.map(() => {
    seed = Math.imul(1664525, seed) + 1013904223 >>> 0;
    return pairs[Math.floor(pairs.length * seed / 2 ** 32)];
  }), tail));
  const lower = percentile(estimates, .05);
  const upper = percentile(estimates, .95);
  const verdict = lower > 0 ? 'slower' : upper >= (tail ? .05 : .02) ? 'inconclusive' : 'within-resolution';
  return {loss, lower, upper, verdict};
}

const diagnostics = new Set(['sqlExecMs', 'cpuMs', 'busyMs', 'blockedMs', 'loopMaxMs', 'loopP99Ms']);

const http = ['startMs', 'saveMs', 'updateMs', 'sessionMs'];
const browser = ['coldMs', 'loginMs', 'startMs', 'pageMs', 'saveMs', 'nextMs', 'backMs', 'putMs',
  'queueMs', 'sessionMs', 'requests', 'writes', 'reads', 'bytes', 'blockedMs'];
const instrumented = [...browser, 'visibleStartMs', 'visibleLoginMs', 'visiblePageMs', 'visibleNextMs',
  'visibleBackMs', 'verifiedAnswer', 'untilClickMs', 'testReplyMs', 'scriptMs', 'confirmedMs', 'openingScripts'];
const write = ['putMs'];
const sessionFields = {http, browser, instrumented, write};
const scenarios = {
  import: ['uploadMs', 'catalogMs'],
  'monitor-web': ['descendingMs', 'clearMs', 'ascendingMs', 'requests', 'sortRequests', 'bytes', 'blockedMs'],
  monitor: ['bytes'], csv: ['bytes'], json: ['bytes'], 'v1-get': ['bytes'], 'v1-post': ['bytes'],
  'csv-after-overview': ['bytes'], 'json-after-overview': ['bytes']
};

function checkSample(key, {metrics, timings}) {
  const name = key.split('/')[1];
  const session = /^(browser|http|instrumented|write)(?:-(\d+))?$/.exec(name);
  const fields = session ? sessionFields[session[1]] : scenarios[name];
  assert.ok(fields, 'Unknown scenario ' + key);
  const required = (row, names) => {
    for (const field of names) assert.ok(Number.isFinite(row[field]) && row[field] >= 0, 'Incomplete metrics for ' + key + '/' + field);
  };
  required(metrics, ['ms', ...fields]);
  if (!session) return;
  if (fields === write) required(metrics, ['calls', 'rows', 'sqlExecMs']);
  if (fields === http || fields === browser) required(metrics, ['sessionsPerSecond']);
  assert.equal(timings?.length, Number(session[2] ?? 1), 'Missing individual timing ' + key);
  for (const row of timings) {
    required(row, fields);
    if (fields === instrumented) assert.equal(row.verifiedAnswer, 1, 'Unverified answer ' + key);
    if (fields === browser || fields === instrumented) {
      // One answer and one automatic response in the second Unit. Polls vary independently.
      assert.equal(row.writes, 2, 'Unexpected response writes ' + key);
      assert.equal(row.reads, 1, 'Unexpected unit reads ' + key);
    }
  }
  for (const field of fields) {
    assert.equal(metrics[field], Math.max(...timings.map(row => row[field])), 'Inconsistent group ' + key + '/' + field);
  }
}

export function summarize(records, plan) {
  const groups = new Map();
  const signatures = new Map();
  for (const {key, index, sides} of records) {
    assert.ok(Object.hasOwn(plan, key) && index >= -2 && index < plan[key] && Number.isInteger(index));
    const metrics = sides.map(side => side.metrics);
    assert.equal(sides.length, 2);
    for (const side of sides) checkSample(key, side);
    if (!signatures.has(key)) signatures.set(key, Object.keys(metrics[0]).sort());
    for (const row of metrics) assert.deepEqual(Object.keys(row).sort(), signatures.get(key), 'Incomplete metrics for ' + key);
    for (const row of metrics) {
      assert.ok(row.ms > 0);
      for (const value of Object.values(row)) assert.ok(Number.isFinite(value) && value >= 0);
    }
    if (!groups.has(key)) groups.set(key, new Map());
    const group = groups.get(key);
    assert.ok(!group.has(index), 'Duplicate pair ' + key);
    group.set(index, metrics);
  }
  const summary = {};
  for (const [key, count] of Object.entries(plan)) {
    const group = groups.get(key);
    const warmups = key.endsWith('/import') ? 1 : 2;
    assert.equal(group?.size, count + warmups, 'Incomplete pairs for ' + key);
    for (let i = -warmups; i < count; i++) assert.ok(group.has(i), 'Missing pair for ' + key);
    const pairs = Array.from({length: count}, (_, i) => group.get(i));
    assert.ok(pairs.every(Boolean));
    const values = {};
    for (const metric of Object.keys(pairs[0][0])) {
      const both = pairs.map(pair => pair.map(row => row[metric]));
      const medians = [0, 1].map(side => percentile(both.map(pair => pair[side]), .5));
      const timed = metric === 'ms' || (metric.endsWith('Ms') && !diagnostics.has(metric));
      values[metric] = {medians};
      if (timed || metric === 'sessionsPerSecond') {
        const times = metric === 'sessionsPerSecond' ? both.map(pair => pair.map(x => 1 / x)) : both;
        assert.ok(times.flat().every(x => Number.isFinite(x) && x > 0), 'Invalid timing ' + key + '/' + metric);
        values[metric].median = interval(times, false);
        values[metric].p90 = interval(times, true);
      }
    }
    summary[key] = {count, warmups, values};
  }
  return summary;
}
