import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';

// IQB reports use quoted cells throughout. A literal separator, quote or line
// break in the player's answer belongs to the field, not to the CSV structure.
export function studyCsv(csv) {
  assert.ok(csv.startsWith('\uFEFF'));
  const field = /"((?:[^"]|"")*)"(;|\r?\n|$)/y;
  const rows = [];
  let row = [];
  let offset = 1;
  while (offset < csv.length) {
    field.lastIndex = offset;
    const match = field.exec(csv);
    assert.ok(match, 'Unquoted or truncated IQB report field');
    row.push(match[1].replaceAll('""', '"'));
    offset = field.lastIndex;
    if (match[2] !== ';') {
      rows.push(row);
      row = [];
    }
  }
  assert.equal(row.length, 0);
  return rows;
}

function reportRows(csv, type, prefix, suffix = 'xxx') {
  assert.ok(['responses', 'logs'].includes(type));
  const [header, ...records] = studyCsv(csv);
  assert.deepEqual(header, ['groupname', 'loginname', 'code', 'bookletname', 'unitname', 'originalUnitId',
    ...(type === 'responses' ? ['responses', 'laststate'] : ['timestamp', 'logentry'])]);
  assert.ok(records.length);
  for (const record of records) {
    assert.equal(record.length, 8);
    assert.deepEqual(record.slice(0, 4), [prefix + '-sample_group', prefix + '-test', suffix, 'BOOKLET.SAMPLE-1']);
  }
  return records;
}

function readAnswer(record, id, answer, expectedParts = ['answers', 'audio']) {
  const parts = JSON.parse(record[6]);
  assert.deepEqual(parts.map(part => part.id).sort(), expectedParts);
  const answers = JSON.parse(parts.find(part => part.id === 'answers').content);
  const field = name => {
    const matches = answers.filter(item => item.id === name);
    assert.equal(matches.length, 1, 'Expected one ' + name + ' in ' + record[4]);
    return matches[0];
  };
  assert.equal(field(id).value, answer);
  assert.equal(field(id).status, 'VALUE_CHANGED');
  // The alias is a fresh use of the same physical unit. A fast resource
  // response can detach Simple's observed elements before first paint.
  // Require the expected state even if both exports show the same defect.
  if (record[4] === 'an_alias') {
    for (const name of ['text-field', 'number-field', 'date-field', 'email-field',
      'range-field', 'radio-group', 'check-box', 'select-box']) {
      assert.equal(field(name).status, 'DISPLAYED', 'Expected visible ' + name + ' in the alias');
    }
  }
  const state = JSON.parse(record[7]);
  const digests = {};
  for (const {id, content, ts, responseType} of parts) {
    assert.equal(responseType, 'iqb-standard@1.3');
    assert.ok(Number.isSafeInteger(ts) && ts > 0);
    digests[id] = {responseType, sha256: createHash('sha256').update(content).digest('hex')};
  }
  return {state, digests};
}

export function verifyDownload(csv, type, prefix, answer) {
  const records = reportRows(csv, type, prefix);
  if (type === 'responses') {
    assert.equal(records.length, 1);
    const record = records[0];
    assert.deepEqual(record.slice(4, 6), ['UNIT.SAMPLE', 'UNIT.SAMPLE']);
    const result = readAnswer(record, 'required-text-field', answer);
    assert.equal(result.state.RESPONSE_PROGRESS, 'some');
    assert.equal(result.state.CURRENT_PAGE_NR, '1');
    return result;
  }
  return readLogs(records, ['pause', 'resume'], 2);
}

function readLogs(records, actions, pageLoads) {
  for (const record of records) assert.match(record[6], /^\d+$/);
  const commands = records.filter(record => record[7].startsWith('command executed'))
    .sort((a, b) => Number(a[6]) - Number(b[6])).map(record => record[7]);
  assert.deepEqual(commands, actions.map(action => 'command executed : ' + JSON.stringify(action)));
  const events = records.map(record => record[7]);
  for (const entry of ['CONTROLLER : "PAUSED"', 'CONTROLLER : "RUNNING"', 'RESPONSE_PROGRESS = some']) {
    assert.ok(events.includes(entry), 'Missing progress or controller entry');
  }
  const loadTimes = [];
  const counts = new Map();
  for (const [, , , , unit, original, , log] of records) {
    let value = log;
    if (log.startsWith('LOADCOMPLETE : ')) {
      const {loadTime, ...device} = JSON.parse(JSON.parse(log.slice('LOADCOMPLETE : '.length)));
      assert.ok(Number.isFinite(loadTime) && loadTime >= 0);
      loadTimes.push(loadTime);
      value = 'LOADCOMPLETE ' + JSON.stringify(device);
    }
    if (actions.includes('terminate lock') && log.startsWith('locked by monitor : ')) {
      assert.match(log, /^locked by monitor : [1-9]\d*$/);
      value = 'locked by monitor';
    }
    const key = JSON.stringify([unit, original, value]);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  assert.equal(loadTimes.length, pageLoads);
  return {commands, total: events.length, loadTimes, counts};
}

export function compareBrowserStudies(iqb, rewrite) {
  const bookmarks = ['files', 'results', 'syscheck', 'tests', 'users', 'workspaces', 'settings']
    .flatMap(view => ['Sign-in required for ', 'Open bookmark for ', 'Reload bookmark for ']
      .map(action => action + view));
  assert.deepEqual(iqb.checks.slice(20), bookmarks);
  return compareReports(iqb, rewrite);
}

// A rejected download may contain authored text, device information or
// credentials. Report only fixed categories and counts after a failed run.
export class LogCountMismatch extends Error {
  constructor(event, before, after) {
    const categories = ['"CONNECTION" : LOST', '"CONNECTION" : POLLING', 'CONNECTION : "WEBSOCKET"',
      'FOCUS : "HAS"', 'FOCUS : "LOST"', 'PLAYER = LOADING', 'PLAYER = RUNNING',
      'CONTROLLER : "LOADING"', 'CONTROLLER : "PAUSED"', 'CONTROLLER : "RUNNING"',
      'PAGE_COUNT = 6', 'CURRENT_PAGE_ID', 'CURRENT_PAGE_NR = 1', 'CURRENT_UNIT_ID : "UNIT.SAMPLE"',
      'PRESENTATION_PROGRESS = some', 'RESPONSE_PROGRESS = some'];
    const category = categories.find(item => event === item) ?? (event.startsWith('LOADCOMPLETE ') ?
      'LOADCOMPLETE' : 'other event');
    super('Unexpected log count for ' + category + ' (IQB ' + before + ', Rewrite ' + after + ')');
  }
}

export function compareReports(iqb, rewrite, mixed = false) {
  assert.deepEqual(iqb.checks, rewrite.checks);
  assert.deepEqual(iqb.responses, rewrite.responses);
  assert.deepEqual(iqb.logs.commands, rewrite.logs.commands);
  const logDifferences = [];
  for (const key of new Set([...iqb.logs.counts.keys(), ...rewrite.logs.counts.keys()])) {
    const before = iqb.logs.counts.get(key) ?? 0;
    const after = rewrite.logs.counts.get(key) ?? 0;
    if (before === after) continue;
    const [unit, original, event] = JSON.parse(key);
    // The server can re-enter polling on either reconnect. Require a
    // zero-clock event on both sides and keep the exact counts in the result.
    const serverPolling = mixed && iqb.version === '19.2.0' && event === '"CONNECTION" : POLLING' &&
      Math.min(before, after) === 1 && Math.max(before, after) === 2;
    const connection = !unit && !original && (serverPolling || event === 'CONNECTION : "POLLING"' ||
      (mixed && event === 'CONNECTION : "WEBSOCKET"' && Math.min(before, after) >= 1));
    const repeatedLoad = unit === 'UNIT.SAMPLE' && original === unit &&
      event === 'PLAYER = LOADING' && Math.min(before, after) >= 3;
    const repeatedPage = mixed && unit === 'UNIT.SAMPLE' && original === unit &&
      ['PAGE_COUNT = 6', 'CURRENT_PAGE_NR = 1'].includes(event) && Math.min(before, after) >= 1;
    if (!connection && !repeatedLoad && !repeatedPage) throw new LogCountMismatch(event, before, after);
    logDifferences.push({unit, original, event, iqb: before, rewrite: after});
  }
  return {
    checks: iqb.checks,
    responses: iqb.responses,
    commands: iqb.logs.commands,
    logRows: {iqb: iqb.logs.total, rewrite: rewrite.logs.total},
    loadTimesMs: {iqb: iqb.logs.loadTimes, rewrite: rewrite.logs.loadTimes},
    logDifferences
  };
}

// The CSV is not sorted by the participant's clock. Compare the phases of
// the same attempt, ignoring the server's zero-clock presence and lock rows.
// The timer and the navigation acknowledgement can occur in either order.
export function verifyCommandTimeline(rows) {
  const clocks = (event, alias = '', original = alias) => rows
    .filter(row => row[4] === alias && row[5] === original && row[7] === event)
    .map(row => Number(row[6]));
  const first = (...args) => Math.min(...clocks(...args));
  const last = (...args) => Math.max(...clocks(...args));
  const paused = first('CONTROLLER : "PAUSED"');
  const terminated = first('CONTROLLER : "TERMINATED"');
  const running = clocks('CONTROLLER : "RUNNING"');
  const alias = 'CURRENT_UNIT_ID : "an_alias"';
  const phases = [
    ['started', Math.min(...running)],
    ['first unit', first('CURRENT_UNIT_ID : "UNIT.SAMPLE"')],
    ['first progress', first('RESPONSE_PROGRESS = some', 'UNIT.SAMPLE')],
    ['pause', paused],
    ['resume', Math.min(...running.filter(time => time > paused))],
    ['clear code', first('TESTLETS_CLEARED_CODE : "[\\"a_testlet_with_restrictions\\"]"')],
    ['timed unit', first('CURRENT_UNIT_ID : "UNIT.SAMPLE-2"')],
    ['timer start', first('TESTLETS_TIMELEFT : "{\\"a_testlet_with_restrictions\\":1}"')],
    ['timed progress', first('RESPONSE_PROGRESS = complete', 'UNIT.SAMPLE-2')],
    ['timer stop', first('TESTLETS_TIMELEFT : "{\\"a_testlet_with_restrictions\\":0}"')],
    ['alias', first(alias)],
    ['alias progress', first('RESPONSE_PROGRESS = some', 'an_alias', 'UNIT.SAMPLE')],
    ['termination', terminated],
    ['lock', first('BOOKLETLOCKEDbyOPERATOR')],
    ['unlock and resume', Math.min(...running.filter(time => time > terminated))],
    ['restored alias', last(alias)]
  ];
  let previous = 0;
  for (const [phase, time] of phases) {
    assert.ok(Number.isSafeInteger(time) && time > 0, 'Missing participant time for ' + phase);
    assert.ok(time >= previous, 'Unexpected participant phase order at ' + phase);
    previous = time;
  }
  return phases.map(([label]) => label);
}

export function verifyCommandDownload(csv, type, prefix, answer, suffix) {
  const rows = reportRows(csv, type, prefix, suffix);
  if (type === 'responses') {
    const expected = [
      ['UNIT.SAMPLE', 'UNIT.SAMPLE', 'required-text-field', answer],
      ['UNIT.SAMPLE-2', 'UNIT.SAMPLE-2', 'var1', 'Zeitprobe762'],
      ['an_alias', 'UNIT.SAMPLE', 'required-text-field', 'Antwort716']
    ];
    assert.equal(rows.length, expected.length);
    return Object.fromEntries(expected.map(([name, original, variable, value]) => {
      const row = rows.find(row => row[4] === name);
      assert.equal(row?.[5], original);
      const timed = variable === 'var1';
      const result = readAnswer(row, variable, value, timed ? ['answers'] : ['answers', 'audio']);
      assert.equal(result.state.RESPONSE_PROGRESS, timed ? 'complete' : 'some');
      assert.equal(result.state.PRESENTATION_PROGRESS, timed ? 'complete' : 'some');
      if (!timed) assert.equal(result.state.CURRENT_PAGE_NR, '1');
      return [name, result];
    }));
  }
  const logs = readLogs(rows, ['pause', 'resume', 'goto id UNIT.SAMPLE-2 ', 'goto id an_alias ', 'terminate lock'], 3);
  for (const row of rows.filter(row => row[7].startsWith('"CONNECTION" : '))) {
    assert.deepEqual(row.slice(4, 7), ['', '', '0']);
  }
  const eventCount = (value, unit = '', original = unit) =>
    logs.counts.get(JSON.stringify([unit, original, value])) ?? 0;
  for (const event of ['CONTROLLER : "PAUSED"', 'CONTROLLER : "TERMINATED"', 'locked by monitor',
    'BOOKLETLOCKEDbyOPERATOR', 'CURRENT_UNIT_ID : "UNIT.SAMPLE-2"',
    'TESTLETS_CLEARED_CODE : "[\\"a_testlet_with_restrictions\\"]"',
    'TESTLETS_TIMELEFT : "{\\"a_testlet_with_restrictions\\":1}"',
    'TESTLETS_TIMELEFT : "{\\"a_testlet_with_restrictions\\":0}"']) {
    assert.equal(eventCount(event), 1, 'Expected exactly one ' + event);
  }
  assert.ok(eventCount('CURRENT_UNIT_ID : "an_alias"') >= 2);
  assert.equal(eventCount('"CONNECTION" : LOST'), 2);
  assert.ok(eventCount('PLAYER = LOADING', 'UNIT.SAMPLE') >= 3);
  assert.ok(eventCount('RESPONSE_PROGRESS = some', 'UNIT.SAMPLE') >= 1);
  assert.ok(eventCount('RESPONSE_PROGRESS = some', 'an_alias', 'UNIT.SAMPLE') >= 1);
  assert.ok(eventCount('RESPONSE_PROGRESS = complete', 'UNIT.SAMPLE-2') >= 1);
  logs.timeline = verifyCommandTimeline(rows);
  return logs;
}
