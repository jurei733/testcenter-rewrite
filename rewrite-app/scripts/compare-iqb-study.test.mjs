import assert from 'node:assert/strict';
import test from 'node:test';
import {compareStudies, identities, localApi, monitorSnapshot, prepareStudy, sortedLogCsv, validateStudyProgress} from './compare-iqb-study.mjs';
import {compareBrowserStudies, studyBrowser, studyCsv, verifyDownload} from './compare-iqb-browser-study.mjs';
import {compareProfileObservations} from './compare-iqb-browser-profiles.mjs';

test('paired profile study requires both generations and both reloads with the same filters and controls', () => {
  const complete = {
    checks: Array.from({length:20}, (_, i) => 'step ' + i),
    observations: ['initial', 'reload'].flatMap(phase => [
      {phase, view:'small', visible:'FIRST', pause:1, finish:0, group:0},
      {phase, view:'medium', visible:'NEXT', pause:0, finish:1, group:1}
    ])
  };
  assert.deepEqual(compareProfileObservations(complete, structuredClone(complete)), complete);
  for (const key of ['checks','observations']) {
    const partial = structuredClone(complete);
    partial[key].pop();
    assert.throws(() => compareProfileObservations(partial, partial));
  }
  for (const key of Object.keys(complete.observations[0])) {
    const mismatch = structuredClone(complete);
    mismatch.observations.at(-1)[key] = null;
    assert.throws(() => compareProfileObservations(complete, mismatch));
  }
});

test('browser study defaults to Chromium and only accepts the named Playwright engines', () => {
  assert.equal(studyBrowser().name(), 'chromium');
  for (const name of ['chromium', 'firefox', 'webkit']) assert.equal(studyBrowser(name).name(), name);
  for (const invalid of ['', 'chrome', 'constructor', '__proto__']) assert.throws(() => studyBrowser(invalid));
});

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

test('opening a booklet, saving test state and saving a unit have distinct effects on native results', () => {
  const totals = [{groupName: 'a-sample_group', groupLabel: 'Primary Sample Group', bookletsStarted: 2,
    numUnitsMin: 0, numUnitsMax: 1, numUnitsTotal: 1, numUnitsAvg: 0.5, lastChange: Math.floor(Date.now()/1000)}];
  const details = {'a-sample_group': [{loginName: 'a-test', groupName: 'a-sample_group', groupLabel: 'Primary Sample Group',
    code: 'xxx', nameSuffix: 'xxx', bookletName: 'BOOKLET.SAMPLE-1', bookletLabel: 'Sample booklet'}]};
  const verify = (summary, rows, study = structuredClone(summary)) =>
    validateStudyProgress('a', {opened: 2, saved: 1, units: 1}, summary, study, rows);
  verify(structuredClone(totals), details);
  validateStudyProgress('a', {opened: 0, saved: 0, units: 0}, [], [], []);
  for (const change of [{groupLabel: 'Other study'}, {lastChange: 0}, {numUnitsMin: 1}, {bookletsStarted: 1},
    {numUnitsTotal: 2}, {numUnitsAvg: 1}, {numUnitsMax: 2}]) {
    assert.throws(() => verify([{...totals[0], ...change}], details));
  }
  const [detail] = details['a-sample_group'];
  for (const rows of [[], {}, {other: [detail]}, {'a-sample_group': [detail, detail]},
    {'a-sample_group': [{...detail, groupLabel: 'Other study'}]}, {'a-sample_group': [{...detail, loginName: 'other'}]}]) {
    assert.throws(() => verify(structuredClone(totals), rows));
  }
  assert.throws(() => verify(totals, details, [{...totals[0], lastChange: totals[0].lastChange - 1}]));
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

test('browser and HTTP studies require explicit disposable, distinct loopback origins and test accounts', async () => {
  const args = ['--version', '19.2.0', '--reference', 'http://127.0.0.1:8080/api', '--rewrite', 'http://127.0.0.1:8080'];
  await assert.rejects(prepareStudy(args, {}), /disposable/);
  await assert.rejects(prepareStudy(['--disposable', ...args], {}), /strictly unequal/);
  args[args.length - 1] = 'http://127.0.0.1:8081';
  await assert.rejects(prepareStudy(['--disposable', ...args], {}), /passwords/);
});

const quote = value => '"' + String(value).replaceAll('"', '""') + '"';
const csv = rows => '\uFEFF' + rows.map(row => row.map(quote).join(';')).join('\r\n');
const columns = ['groupname', 'loginname', 'code', 'bookletname', 'unitname', 'originalUnitId'];
const identity = ['subject-sample_group', 'subject-test', 'xxx', 'BOOKLET.SAMPLE-1'];
const unit = ['UNIT.SAMPLE', 'UNIT.SAMPLE'];
const answer = 'Grüße ; "A"\nΩ';

test('IQB report cells preserve quotes, newlines and delimiters and reject incomplete fields', () => {
  assert.deepEqual(studyCsv(csv([[answer, ''], ['x', ';']])), [[answer, ''], ['x', ';']]);
  for (const invalid of ['"a"', '\uFEFF"a";', '\uFEFF"unterminated', '\uFEFF"valid"junk']) {
    assert.throws(() => studyCsv(invalid));
  }
});

test('the browser comparison requires the exact answer, both parts, timestamps and restored state', () => {
  const parts = ['answers', 'audio'].map(id => ({
    id, content: id === 'audio' ? '{}' : JSON.stringify([{id: 'required-text-field', value: answer}]),
    ts: 10, responseType: 'iqb-standard@1.3'
  }));
  const state = {RESPONSE_PROGRESS: 'some', CURRENT_PAGE_NR: '1'};
  const verify = (data, original = state, login = identity) => verifyDownload(csv([
    [...columns, 'responses', 'laststate'],
    [...login, ...unit, JSON.stringify(data), JSON.stringify(original)]
  ]), 'responses', 'subject', answer);
  assert.deepEqual(verify(parts), verify([...parts].reverse()));
  assert.throws(() => verify([parts[0]]));
  assert.throws(() => verify(parts, {}));
  assert.throws(() => verify(parts, state, ['other', ...identity.slice(1)]));
  for (const patch of [{id: 'extra'}, {content: '[]'}, {responseType: 'other'}, {ts: 0}]) {
    assert.throws(() => verify([{...parts[0], ...patch}, parts[1]]));
  }
});

test('the two monitor actions must execute once in order and other log differences stay visible', () => {
  const events = [
    'CONTROLLER : "RUNNING"', 'RESPONSE_PROGRESS = some', 'command executed : "pause"',
    'CONTROLLER : "PAUSED"', 'command executed : "resume"', ...Array(3).fill('PLAYER = LOADING'),
    ...Array(2).fill('LOADCOMPLETE : ' + JSON.stringify(JSON.stringify({loadTime: 123})))
  ];
  const verify = items => verifyDownload(csv([
    [...columns, 'timestamp', 'logentry'],
    ...items.map((event, i) => [...identity, ...(event.startsWith('PLAYER') ? unit : ['', '']), i + 1, event])
  ]), 'logs', 'subject', answer);
  assert.throws(() => verify(events.slice(0, 5)));
  assert.throws(() => verify([...events].reverse()));
  assert.throws(() => verify([...events, events[4]]));
  const result = {checks: Array.from({length: 20}, (_, i) => String(i)), responses: {state: 'complete'}, logs: verify(events)};
  const compare = (extra, change = {}) => compareBrowserStudies(result, {...result, logs: verify([...events, ...extra]), ...change});
  assert.equal(compare(['PLAYER = LOADING', 'CONNECTION : "POLLING"']).logDifferences.length, 2);
  assert.throws(() => compare(['CONTROLLER : "PAUSED"']));
  assert.throws(() => compare([], {checks: result.checks.slice(1)}));
  assert.throws(() => compare([], {responses: {state: 'missing'}}));
});
