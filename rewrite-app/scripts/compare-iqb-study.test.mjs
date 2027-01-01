import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import test from 'node:test';
import {compareStudies, identities, localApi, monitorSnapshot, prepareStudy, sortedLogCsv, validateStudyProgress} from './compare-iqb-study.mjs';
import {compareBrowserStudies, reloadSavedAnswer, studyBrowser, studyCsv, verifyDownload} from './compare-iqb-browser-study.mjs';
import {compareProfileObservations} from './compare-iqb-browser-profiles.mjs';
import {verifyCommandDownload} from './compare-iqb-browser-reports.mjs';
import {compareMonitorCommands} from './compare-iqb-browser-commands.mjs';
import {reusePrimaryGroup, verifyGroupDetails} from './compare-iqb-group-reuse.mjs';
import {checkSessionNegotiation} from './compare-iqb-snapshot.mjs';

test('IQB snapshot client negotiation admits exactly the six known omissions and no changed fields', () => {
  const sessions = Object.fromEntries([
    ['test', 'run-hot-return'], ['test-person', 'run-hot-return'], ['test-study-monitor', 'monitor-study'],
    ['test-group-monitor', 'monitor-group'], ['test-review', 'run-review'], ['test-trial', 'run-trial']
  ].map(([name, loginMode]) => ['auth-' + name, {status: 200, value: {loginMode, flags: []}}]));
  const original = {...sessions, results: {status: 200, value: ['saved']}};
  const client = structuredClone(original);
  assert.equal(checkSessionNegotiation(original, client, true).identical, 7);
  assert.throws(() => checkSessionNegotiation(original, client, false));
  for (const step of Object.keys(sessions)) delete client[step].value.loginMode;
  assert.equal(checkSessionNegotiation(original, client, false).identical, 1);
  assert.throws(() => checkSessionNegotiation(original, client, true));
  client.results.value = [];
  assert.throws(() => checkSessionNegotiation(original, client, false));
  const other = structuredClone(original);
  other['auth-test'].value.loginMode = 'run-trial';
  assert.throws(() => checkSessionNegotiation(original, other, true));
  assert.equal(original['auth-test'].value.loginMode, 'run-hot-return');
});

test('a participant reload confirms at most one unload prompt and never accepts another dialog', async () => {
  const page = new EventEmitter();
  const handled = [];
  const reload = async (...types) => {
    page.reload = async options => {
      assert.equal(options.waitUntil, 'domcontentloaded');
      for (const type of types) page.emit('dialog', {
        type: () => type,
        accept: async () => {handled.push('accept ' + type);},
        dismiss: async () => {handled.push('dismiss ' + type);}
      });
    };
    try { return await reloadSavedAnswer(page); }
    finally { assert.equal(page.listenerCount('dialog'), 0); }
  };
  assert.equal(await reload(), false);
  assert.equal(await reload('beforeunload'), true);
  await assert.rejects(reload('confirm'));
  await assert.rejects(reload('beforeunload', 'beforeunload'));
  assert.deepEqual(handled, ['accept beforeunload', 'dismiss confirm', 'accept beforeunload', 'dismiss beforeunload']);
  page.reload = async () => {throw Error('interrupted');};
  await assert.rejects(reloadSavedAnswer(page), /interrupted/);
  assert.equal(page.listenerCount('dialog'), 0);
});

test('only the successor primary group receives the retired ID and new label', () => {
  const primary = '<Group id="next-sample_group" label="Primary Sample Group">';
  const rest = '<Login name="next-test"/></Group><Group id="next-review_group"/>';
  assert.equal(reusePrimaryGroup(primary + rest, 'next', 'retired'),
    '<Group id="retired-sample_group" label="Second Sample Group">' + rest);
  for (const xml of [rest, primary + primary, primary.replace('Primary', 'New'), primary.replace('next', 'other')]) {
    assert.throws(() => reusePrimaryGroup(xml, 'next', 'retired'));
  }
});

test('a reused group ID cannot multiply details or change their ownership in either Rewrite workspace', () => {
  const rows = ['first', 'third', 'second'].map(bookletName => ({
    loginName: 'alpha', groupName: 'group', groupLabel: 'A', bookletName
  }));
  const paired = rows.flatMap(row => [{...row, groupLabel: 'B'}, {...row}]);
  const inspect = (actual, iqb) => verifyGroupDetails(actual, rows, 'B', iqb);
  assert.deepEqual(inspect(rows, false), {observed: 3, own: 3});
  assert.deepEqual(inspect(paired, true), {observed: 6, own: 3});
  assert.deepEqual(inspect([paired[1], paired[0], ...paired.slice(2)], true), {observed: 6, own: 3});
  assert.throws(() => inspect(paired, false));
  assert.throws(() => inspect(rows, true));
  for (const [cases, iqb] of [[rows, false], [paired, true]]) {
    for (const field of Object.keys(rows[0])) {
      assert.throws(() => inspect(cases.with(0, {...cases[0], [field]: 'wrong'}), iqb));
    }
    assert.throws(() => inspect(cases.slice(1), iqb));
    assert.throws(() => inspect(cases.toReversed(), iqb));
    assert.throws(() => inspect(cases.with(1, cases[0]), iqb));
  }
});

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
    id, content: id === 'audio' ? '{}' : JSON.stringify([{id: 'required-text-field', value: answer, status: 'VALUE_CHANGED'}]),
    ts: 10, responseType: 'iqb-standard@1.3'
  }));
  const state = {RESPONSE_PROGRESS: 'some', CURRENT_PAGE_NR: '1'};
  const verify = (data, original = state, login = identity) => verifyDownload(csv([
    [...columns, 'responses', 'laststate'],
    [...login, ...unit, JSON.stringify(data), JSON.stringify(original)]
  ]), 'responses', 'subject', answer);
  assert.deepEqual(verify(parts), verify([...parts].reverse()));
  assert.throws(() => verify([parts[0]]));
  const unchanged = {id: 'required-text-field', value: answer, status: 'DISPLAYED'};
  assert.throws(() => verify([{...parts[0], content: JSON.stringify([unchanged])}, parts[1]]));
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
  assert.throws(() => compare([]), 'A paired study cannot omit the bookmark checks on both sides');
  for (const tab of ['files', 'results', 'syscheck', 'tests', 'users', 'workspaces', 'settings']) {
    result.checks.push('Sign-in required for ' + tab, 'Open bookmark for ' + tab, 'Reload bookmark for ' + tab);
  }
  const wrongTab = {...result, checks: result.checks.with(-1, 'Reload bookmark for users')};
  assert.throws(() => compareBrowserStudies(wrongTab, wrongTab));
  assert.throws(() => compare([], wrongTab));
  assert.equal(compare(['PLAYER = LOADING', 'CONNECTION : "POLLING"']).logDifferences.length, 2);
  assert.throws(() => compare(['CONTROLLER : "PAUSED"']), {
    message: 'Unexpected log count for CONTROLLER : "PAUSED" (IQB 1, Rewrite 2)'
  });
  assert.throws(() => compare(['unknown entry with private data']), {
    message: 'Unexpected log count for other event (IQB 0, Rewrite 1)'
  });
  assert.throws(() => compare([], {checks: result.checks.slice(1)}));
  assert.throws(() => compare([], {responses: {state: 'missing'}}));
});

test('command exports retain both physical identities and all three separate answers', () => {
  const part = (id, content) => ({id, ts:1000, responseType:'iqb-standard@1.3', content:JSON.stringify(content)});
  const visible = ['text-field', 'number-field', 'date-field', 'email-field', 'range-field',
    'radio-group', 'check-box', 'select-box'].map(id => ({id, status: 'DISPLAYED'}));
  const sample = (name, value, timed = false, extra = name === 'an_alias' ? visible : []) => [
    ...identity, name, timed ? name : 'UNIT.SAMPLE',
    JSON.stringify([part('answers', [{id: timed ? 'var1' : 'required-text-field', value, status: 'VALUE_CHANGED'}, ...extra]),
      ...(timed ? [] : [part('audio', {})])]),
    JSON.stringify(timed ? {RESPONSE_PROGRESS:'complete', PRESENTATION_PROGRESS:'complete'}
      : {RESPONSE_PROGRESS:'some', PRESENTATION_PROGRESS:'some', CURRENT_PAGE_NR:'1'})
  ];
  const first = sample('UNIT.SAMPLE', answer);
  const timed = sample('UNIT.SAMPLE-2', 'Zeitprobe762', true);
  const alias = sample('an_alias', 'Antwort716');
  const verify = (rows, suffix) => verifyCommandDownload(csv([[...columns, 'responses', 'laststate'], ...rows]),
    'responses', 'subject', answer, suffix);
  const result = verify([first, timed, alias]);
  assert.deepEqual(result, verify([alias, first, timed]));
  assert.notEqual(result['UNIT.SAMPLE'].digests.answers.sha256, result.an_alias.digests.answers.sha256);
  const wrongPhysicalUnit = [...alias];
  wrongPhysicalUnit[5] = alias[4];
  for (const other of [first, wrongPhysicalUnit, sample('an_alias', answer), alias.slice(0, -1), null]) {
    assert.throws(() => verify([first, timed, other].filter(Boolean)));
  }
  assert.throws(() => verify([first, sample('UNIT.SAMPLE-2','Zeitprobe762'), alias]));
  const fromAlias = fields => verify([first, timed, sample('an_alias', 'Antwort716', false, fields)]);
  assert.throws(() => fromAlias(visible.slice(1)));
  assert.throws(() => fromAlias([...visible, visible[1]]));
  for (const field of visible) {
    assert.throws(() => fromAlias(visible.map(item => item === field ? {...item, status: 'NOT_REACHED'} : item)));
  }
  const generated = 'xxx/a-s_07bn';
  const fresh = [first, timed, alias].map(row => row.with(2, generated));
  assert.deepEqual(verify(fresh, generated), result);
  assert.throws(() => verify(fresh));
  assert.throws(() => verify([first, ...fresh.slice(1)], generated));
});

test('mixed commands require exact receipts, locks, timer events and a live unlock from both Rewrite profiles', () => {
  const cmd = text => 'command executed : ' + JSON.stringify(text);
  const control = value => ['', '', value];
  const running = control('CONTROLLER : "RUNNING"');
  const timed = control('CURRENT_UNIT_ID : "UNIT.SAMPLE-2"');
  const expired = control('TESTLETS_TIMELEFT : "{\\"a_testlet_with_restrictions\\":0}"');
  const progress = ['UNIT.SAMPLE-2', 'UNIT.SAMPLE-2', 'RESPONSE_PROGRESS = complete'];
  const terminated = control('CONTROLLER : "TERMINATED"');
  const lines = [
    running, control('CURRENT_UNIT_ID : "UNIT.SAMPLE"'),
    [...unit, 'RESPONSE_PROGRESS = some'],
    control('CONTROLLER : "PAUSED"'), control(cmd('pause')), running, control(cmd('resume')),
    control('TESTLETS_CLEARED_CODE : "[\\"a_testlet_with_restrictions\\"]"'), timed,
    control('TESTLETS_TIMELEFT : "{\\"a_testlet_with_restrictions\\":1}"'),
    control(cmd('goto id UNIT.SAMPLE-2 ')), progress, expired, control('CURRENT_UNIT_ID : "an_alias"'),
    control(cmd('goto id an_alias ')), ['an_alias', 'UNIT.SAMPLE', 'RESPONSE_PROGRESS = some'],
    control('locked by monitor : 11'), terminated, control('BOOKLETLOCKEDbyOPERATOR'),
    control(cmd('terminate lock')), running, control('CURRENT_UNIT_ID : "an_alias"'),
    ...Array(3).fill(control('LOADCOMPLETE : ' + JSON.stringify(JSON.stringify({loadTime: 123})))),
    ...Array(2).fill(control('"CONNECTION" : LOST')),
    ...Array(3).fill([...unit, 'PLAYER = LOADING'])
  ];
  const verify = items => verifyCommandDownload(csv([
    [...columns, 'timestamp', 'logentry'], ...items.map(([a,b,e], i)=>
      [...identity, a, b, e.startsWith('"CONNECTION"') ? 0 : i + 1, e])
  ]), 'logs', 'subject', answer);
  const logs = verify(lines);
  assert.equal(logs.commands.length, 5);
  assert.equal(logs.timeline.length, 16);
  // The commands and all counts still match, only the event times are wrong.
  for (const [a,b] of [[timed,progress], [progress,expired], [expired,terminated]]) {
    const reordered = lines.with(lines.indexOf(a), b).with(lines.indexOf(b), a);
    assert.throws(() => verify(reordered), /participant phase order/);
  }
  for (let i=0; i<lines.length; i++) {
    assert.throws(() => verify(lines.filter((_, n) => n !== i)));
  }
  assert.throws(() => verify([...lines, control(cmd('pause'))]));
  assert.throws(() => verify([...lines].reverse()));
  const sample = {version:'19.0.0', checks:Array(26).fill('done'), responses:{}, logs, liveUnlock:true,
    resourceSchedule:'natural', measurements:[]};
  const old = {...sample, liveUnlock:false};
  const result = compareMonitorCommands(old, sample);
  assert.deepEqual(result.liveUnlock, {iqb:false, rewrite:true});
  assert.throws(() => compareMonitorCommands(sample, old));
  assert.throws(() => compareMonitorCommands({...old, version:'19.2.0'}, {...sample, version:'19.2.0'}));
  assert.throws(() => compareMonitorCommands(sample, {...sample, checks:sample.checks.slice(1)}));
  assert.throws(() => compareMonitorCommands(sample, {...sample, logs:verify([...lines, terminated])}));
  const restart = {...sample, restart:true, checks:[...sample.checks, 'sign in', 'new run']};
  assert.equal(compareMonitorCommands(restart, restart).mode, 'run-hot-restart');
  assert.throws(() => compareMonitorCommands(restart, sample));
  assert.throws(() => compareMonitorCommands(restart, {...restart, checks:sample.checks}));
  const paint = {...sample, resourceSchedule:'after-paint', measurements:Array(5).fill({painted:true})};
  assert.equal(compareMonitorCommands(paint, paint).confirmedPaintsPerSide, 5);
  assert.throws(() => compareMonitorCommands(sample, paint));
  for (const measurements of [[], paint.measurements.slice(1), paint.measurements.with(3, {painted:false})]) {
    assert.throws(() => compareMonitorCommands(paint, {...paint, measurements}));
  }
  const reconnect = ['', '', '"CONNECTION" : POLLING'];
  const once = {...sample, version:'19.2.0', logs:verify([...lines, reconnect])};
  const twice = {...once, logs:verify([...lines, reconnect, reconnect])};
  assert.deepEqual(compareMonitorCommands(once, twice).logDifferences, [
    {unit:'', original:'', event:reconnect[2], iqb:1, rewrite:2}
  ]);
  assert.throws(() => compareMonitorCommands({...once, version:sample.version}, {...twice, version:sample.version}));
  assert.throws(() => compareMonitorCommands({...once, logs}, twice));
  assert.throws(() => verify([...lines, ['UNIT.SAMPLE', 'UNIT.SAMPLE', reconnect[2]]]));
});
