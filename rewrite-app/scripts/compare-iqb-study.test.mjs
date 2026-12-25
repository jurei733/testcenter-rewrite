import assert from 'node:assert/strict';
import test from 'node:test';
import {compareStudies, identities, localApi, monitorSnapshot, sortedLogCsv} from './compare-iqb-study.mjs';

test('the destructive sample comparison accepts only dedicated loopback endpoints', () => {
  assert.equal(localApi('http://127.0.0.1:8080/api/'), 'http://127.0.0.1:8080/api');
  assert.equal(localApi('http://[::1]:9090/'), 'http://[::1]:9090');
  for (const uri of ['https://example.org/', 'http://localhost:3000/', 'http://127.0.0.1:3000/other',
    'http://127.0.0.1/', 'http://127.0.0.1:3000/?a=1', 'http://user@127.0.0.1:3000/']) {
    assert.throws(() => localApi(uri));
  }
});

test('study comparison rejects a missing, added or changed step including headers and payload', () => {
  const example = {status: 200, type: 'application/json', value: [{ts: 10, content: 'Ω'}]};
  const a = {first: example};
  assert.deepEqual(compareStudies(a, structuredClone(a)), ['first']);
  for (const different of [{}, {...a, extra: example}, {first: {...example, status: 201}},
    {first: {...example, type: 'text/plain'}}, {first: {...example, value: [{ts: 11, content: 'Ω'}]}}]) {
    assert.throws(() => compareStudies(a, different));
  }
});

test('unordered log export retains counts, duplicate records, byte order mark and final line break', () => {
  const csv = '\uFEFF"a";"b"\n"x";"1"\n"z";"2"\n"x";"1"\n';
  const original = sortedLogCsv(csv, 3);
  assert.deepEqual(original, sortedLogCsv('\uFEFF"a";"b"\n"x";"1"\n"x";"1"\n"z";"2"\n', 3));
  assert.throws(() => sortedLogCsv(csv, 2));
  for (const other of [csv.slice(1), csv.slice(0, -1), csv.replace('1', '2'), csv.replace('b', 'c')]) {
    assert.notDeepEqual(original, sortedLogCsv(other, 3));
  }
});

test('monitor comparison preserves cardinality, identity across polls, ownership, state and release-specific fields', () => {
  const owner = 'sample-test', row = {
    personId: 7, testId: 10, groupName: 'sample', personLabel: owner + '/xxx', loginName: owner, code: 'xxx',
    testState: {status: 'running'}, timestamp: Math.floor(Date.now() / 1000), bookletName: 'BOOKLET.SAMPLE-1'
  };
  const sibling = {...row, testId: 12, bookletName: 'BOOKLET.SAMPLE-3'};
  const people = identities(), tests = identities();
  const check = (rows, release = '19.2.0') => monitorSnapshot(people, tests, structuredClone(rows), release, owner, 10, 'running');
  assert.deepEqual(check([row, sibling]), check([sibling, row]));
  assert.throws(() => check([row], '19.0.0'));
  assert.throws(() => check([sibling]));
  assert.throws(() => check([row, row]));
  for (const change of [{personId: 8}, {testId: 11}, {code: 'xx'}, {testState: {status: 'locked'}},
    {timestamp: 0}, {loginName: undefined}, {personLabel: 'other'}, {bookletName: 'other'}]) {
    assert.throws(() => check([{...row, ...change}]));
  }
  for (const change of [{personId: 9}, {testId: 13}, {personLabel: 'other'}, {testId: 10}]) {
    assert.throws(() => check([row, {...sibling, ...change}]));
  }
});
