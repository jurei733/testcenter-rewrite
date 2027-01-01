// Opt-in comparison of two disposable, loopback-only installations. No external API or production data.
import assert from 'node:assert/strict';
import {createHash, randomBytes} from 'node:crypto';
import {readFile, readdir} from 'node:fs/promises';
import {join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';
import {isDeepStrictEqual, parseArgs} from 'node:util';
import {DOMParser} from '@xmldom/xmldom';
import {workspaceZip} from './workspace-zip-fixture.mjs';
import {reusePrimaryGroup, stageGroupReuse} from './compare-iqb-group-reuse.mjs';

const samples = {
  '19.0.0': '36c12720ed5c8ce5b01c04e9d05f979fa6b170c18880260a2ef254ea28c7cd22',
  '19.2.0': '6aaa0a54d6806aa95d14f5bee24f481c4150c63360382d0977b8096f4948f4ba'
};

export function localApi(address) {
  const url = new URL(address);
  assert.ok(url.protocol === 'http:' && ['127.0.0.1', '[::1]'].includes(url.hostname) &&
    url.port && ['/api', '/api/', '/'].includes(url.pathname) && !url.search && !url.hash &&
    !url.username && !url.password, 'Use an explicit loopback port and the root or /api');
  return url.href.replace(/\/$/, '');
}

async function sampleArchive(source, version, prefix, restart, previous) {
  const directory = join(source, 'sampledata');
  const hash = createHash('sha256');
  const entries = [];
  // The local filesystem keeps the DOS time, the file service uses intake time.
  const now = new Date();
  const dosDate = ((now.getUTCFullYear() - 1980) << 9) | ((now.getUTCMonth() + 1) << 5) | now.getUTCDate();
  const dosTime = (now.getUTCHours() << 11) | (now.getUTCMinutes() << 5) | (now.getUTCSeconds() >> 1);
  let members, keyPhrase;
  const files = (await readdir(directory, {withFileTypes: true}))
    .filter(f => f.isFile() && f.name !== 'SysCheck-Report.json').map(f => f.name).sort();
  for (const name of files) {
    let bytes = await readFile(join(directory, name));
    hash.update(name + '\0' + bytes.length + '\0').update(bytes);
    if (name === 'SysCheck.xml') {
      const doc = new DOMParser().parseFromString(bytes.toString(), 'application/xml');
      keyPhrase = doc.getElementsByTagName('Config')[0].getAttribute('savekey');
    }
    if (name === 'Testtakers.xml') {
      let xml = bytes.toString('utf8');
      if (restart) {
        const member = '<Login mode="run-hot-return" name="test"';
        assert.equal(xml.split(member).length,2);
        xml = xml.replace(member, '<Login mode="run-hot-restart" name="test"');
      }
      members = Array.from(new DOMParser().parseFromString(xml, 'application/xml').getElementsByTagName('Login'));
      const renamed = xml.replace(/(<Login\b[^>]* name="|<Group\b[^>]* id=")/g, '$1' + prefix + '-');
      bytes = Buffer.from(previous ? reusePrimaryGroup(renamed, prefix, previous) : renamed);
    }
    entries.push([name.endsWith('.xml') ? 'SAMPLE_' + name.toUpperCase() : name, bytes, {dosDate, dosTime}]);
  }
  assert.equal(hash.digest('hex'), samples[version], 'Unmodified sampledata from the selected IQB tag required');
  assert.equal(entries.length, 11);
  const report = await readFile(join(directory, 'SysCheck-Report.json'));
  assert.equal(createHash('sha256').update(report).digest('hex'),
    '04af4c6375cb63ec4d331ed3dc1501952bd655f5bc46ecc5f724157e6a456829');
  assert.ok(keyPhrase);
  return {
    archive: new Blob([workspaceZip(entries, {deflate: true})], {type: 'application/zip'}),
    check: {...JSON.parse(report.toString()), keyPhrase, title: 'Prüfraum 7', responses: 'probe Ω',
      questionnaire: [{id: '2', type: 'string', label: 'Testleitung', value: 'Team 7; "P"\nΩ', warning: false}]},
    login(name) {
      const member = members.find(row => row.getAttribute('name') === name);
      assert.ok(member, 'Unknown sample login');
      return {name: prefix + '-' + name, password: member.getAttribute('pw') ?? ''};
    }
  };
}

function positive(value) {
  assert.ok(Number.isSafeInteger(value) && value > 0, 'Expected a positive generated ID');
  return value;
}

// Keep IDs stable across reads and reject accidental merging of distinct people or tests.
export function identities() {
  const byId = new Map(), byLabel = new Map();
  return (id, label) => {
    positive(id);
    if (byId.has(id)) assert.equal(byId.get(id), label);
    if (byLabel.has(label)) assert.equal(byLabel.get(label), id);
    byId.set(id, label);
    byLabel.set(label, id);
    return label;
  };
}

export function monitorSnapshot(people, tests, rows, release, owner, testId, status) {
  const seen = new Set();
  let matches = 0;
  for (const row of rows) {
    const key = JSON.stringify([row.groupName, row.personLabel, row.bookletName]);
    assert.ok(!seen.has(key), 'Duplicate monitor entry');
    seen.add(key);
    if (row.testId === testId) {
      matches++;
      assert.equal(row.personLabel, owner + '/xxx');
      assert.equal(row.bookletName, 'BOOKLET.SAMPLE-1');
      assert.equal(row.testState.status, status);
      assert.equal(row.loginName, release === '19.2.0' ? owner : undefined);
      assert.equal(row.code, release === '19.2.0' ? 'xxx' : undefined);
    }
    row.personId = people(row.personId, JSON.stringify([row.groupName, row.personLabel]));
    row.testId = tests(row.testId, key);
    row.timestamp = observedTime(row.timestamp);
  }
  assert.equal(matches, 1, 'Expected one active sample test');
  return rows.sort((a, b) => a.testId.localeCompare(b.testId, 'en'));
}

function observedTime(seconds) {
  assert.ok(Number.isSafeInteger(seconds) && Math.abs(Date.now() - seconds * 1000) < 120000, 'Expected current server time');
  return '<server-time>';
}

const instant = text => {
  assert.match(text, /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d(?:\.\d+)?\+00$/);
  const seconds = Math.floor(Date.parse(text.replace(' ', 'T') + ':00') / 1000);
  observedTime(seconds);
  return seconds;
};

function reportTime(seconds) {
  const formatter = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
  });
  return formatter.format(seconds * 1000);
}

export function compareStudies(before, after) {
  assert.deepEqual(Object.keys(after), Object.keys(before), 'Step list differs');
  const different = Object.keys(before).filter(key => !isDeepStrictEqual(before[key], after[key]));
  assert.deepEqual(different, [], 'IQB and Rewrite disagree on the listed steps');
  return Object.keys(before);
}

// In the pinned sample only BOOKLET.SAMPLE-1 receives a Unit. Opening
// another booklet changes the denominator before any test state arrives.
export function validateStudyProgress(prefix, {opened, saved, units}, totals, study, details) {
  const groupName = prefix + '-sample_group', groupLabel = 'Primary Sample Group';
  assert.deepEqual(study, totals, 'Study Monitor and administration must report the same counts and time');
  if (opened) {
    assert.equal(totals.length, 1);
    const lastChange = observedTime(totals[0].lastChange);
    for (const rows of [totals, study]) rows[0].lastChange = lastChange;
    assert.deepEqual(totals, [{groupName, groupLabel, bookletsStarted: opened,
      numUnitsMin: opened === 1 ? units : 0, numUnitsMax: units, numUnitsTotal: units,
      numUnitsAvg: units / opened, lastChange}], 'Incorrect group totals for the sample');
  } else assert.deepEqual(totals, []);
  const labels = ['Sample booklet', 'Adaptive Booklet', 'Similar Booklet to Sample 1'];
  // Details follow the original assignment order, including empty booklets
  // with saved state. Do not sort or collapse duplicate rows.
  const rows = [1, 3, 2].filter(number => number <= saved).map(number => ({
    loginName: prefix + '-test', groupName, groupLabel, code: 'xxx', nameSuffix: 'xxx',
    bookletName: 'BOOKLET.SAMPLE-' + number, bookletLabel: labels[number - 1]
  }));
  assert.deepEqual(details, saved ? {[groupName]: rows} : [], 'Incorrect sample detail rows or order');
}

export async function runStudy(base, password, version, prefix, fixture, reference, next, negotiateLoginMode = false) {
  base = localApi(base);
  const steps = Object.create(null);
  const started = Date.now();
  const request = async (label, path, method, status, token, body, accept) => {
    const form = body instanceof FormData;
    const response = await fetch(base + path, {redirect: 'error', signal: AbortSignal.timeout(60000), method,
      headers: {...(token ? {AuthToken: token} : {}), ...(accept ? {Accept: accept} : {}),
        ...(!reference && negotiateLoginMode && path.startsWith('/session/') ? {'X-Testcenter-Client-Version': '19.2+'} : {}),
        ...(body && !form ? {'Content-Type': 'application/json'} : {})},
      body: form ? body : JSON.stringify(body)});
    assert.equal(response.status, status, label);
    const type = response.headers.get('content-type');
    if (accept) assert.equal(type?.split(';')[0], accept, label);
    const bytes = Buffer.from(await response.arrayBuffer());
    const value = bytes.length && type?.split(';')[0] === 'application/json' ? JSON.parse(bytes.toString()) : bytes.toString('utf8');
    assert.ok(!Object.hasOwn(steps, label), 'Duplicate step ' + label);
    steps[label] = {status, type, value};
    return value;
  };
  const id = async (label, path, token, data) => {
    const value = positive(Number(await request(label, path, 'PUT', 201, token, data)));
    steps[label].value = '<generated>';
    return value;
  };
  const login = async (name, sample = fixture, phase = '') => {
    const label = phase + 'auth-' + name;
    let access = await request(label, '/session/login', 'PUT', 200, null, sample.login(name));
    const normalize = value => {
      assert.ok(value.token && value.groupToken);
      const token = value.token;
      value.token = value.groupToken = '<issued>';
      return token;
    };
    let token = normalize(access);
    if (access.flags.includes('codeRequired')) {
      access = await request(label + '-person', '/session/person', 'PUT', 200, token, {code: 'xxx'});
      token = normalize(access);
    }
    return token;
  };
  const logout = (role, token) => request('logout-' + role, '/session', 'DELETE', 205, token);
  const reported = await request('version', '/version', 'GET', 200);
  if (reference) assert.equal(reported.version, version);
  else assert.match(reported.version, /^Rewrite\b/);
  delete steps.version;
  const auth = await request('admin', '/session/admin', 'PUT', 200, null, {name: 'super', password});
  assert.ok(auth.token);
  const admin = auth.token;
  // Installations have different existing workspaces. Do not retain operator data.
  delete steps.admin;
  const users = await request('directory', '/users', 'GET', 200, admin);
  const user = positive(Number(users.find(row => row.name === 'super').id));
  delete steps.directory;
  const openWorkspace = async (name, sample, phase = '') => {
    const path = '/workspace/' + await id(phase + 'workspace', '/workspace', admin, {name});
    await request(phase + 'grant', path + '/users', 'PATCH', 200, admin, {u: [{id: user, role: 'RW'}]});
    const payload = new FormData();
    payload.set('fileforvo', sample.archive, 'SAMPLE.zip');
    await request(phase + 'upload', path + '/file', 'POST', 201, admin, payload);
    const catalog = await request(phase + 'files', path + '/files', 'GET', 200, admin);
    const entries = Object.values(catalog).flat();
    assert.equal(entries.length, 11);
    for (const entry of entries) entry.modificationTime = observedTime(entry.modificationTime);
    return path;
  };
  const ws = await openWorkspace(prefix, fixture);
  const wsId = Number(ws.slice('/workspace/'.length));
  const person = await login('test');
  const studyToken = await login('test-study-monitor');
  const group = prefix + '-sample_group';
  const progress = async (label, opened, saved, units) => {
    const totals = await request(label + '-totals', ws + '/results', 'GET', 200, admin);
    const study = await request(label + '-study', ws + '/studyresults', 'GET', 200, studyToken);
    const details = await request(label + '-details', ws + '/responses/detailed', 'GET', 200, admin);
    validateStudyProgress(prefix, {opened, saved, units}, totals, study, details);
  };
  await progress('initial', 0, 0, 0);
  const booklet = {bookletName: 'BOOKLET.SAMPLE-1'};
  const number = await id('create', '/test', person, booklet);
  await progress('created', 0, 0, 0);
  const test = '/test/' + number, unit = test + '/unit/UNIT.SAMPLE';
  const inspect = async suffix => {
    const run = await request('test' + suffix, test, 'GET', 200, person);
    assert.equal(Number(run.workspaceId), wsId);
    run.workspaceId = '<workspace>';
    return request('unit' + suffix, unit, 'GET', 200, person);
  };
  await inspect('');
  await progress('opened', 1, 0, 0);
  const time = 1770000000000;
  const packet = (key, content, offset) => ({key, content, timeStamp: time + offset});
  const identity = {originalUnitId: 'UNIT.SAMPLE'};
  await request('test-state', test + '/state', 'PATCH', 200, person,
    [packet('CURRENT_UNIT_ID', 'UNIT.SAMPLE', 1), packet('CONTROLLER', 'RUNNING', 2)]);
  await progress('first-state', 1, 1, 0);
  await request('unit-state', unit + '/state', 'PATCH', 200, person, {...identity, newState: [
    packet('PLAYER', 'RUNNING', 4), packet('PRESENTATION_PROGRESS', 'complete', 5), packet('CURRENT_PAGE_ID', '0', 6)]});
  await progress('first-unit', 1, 1, 1);
  const a = JSON.stringify([{id: 'text', value: 'Zwei; "Wörter"\nΩ / 42', status: 'VALUE_CHANGED'}]);
  const b = JSON.stringify([{id: 'Z', value: 7}]);
  await request('answer', unit + '/response', 'PUT', 201, person, {...identity, timeStamp: time + 8,
    dataParts: {a, b: '[{"id":"Z","value":0}]'}, responseType: 'iqb-standard@1.0'});
  const first = await request('unit-homogeneous', unit, 'GET', 200, person);
  assert.equal(first.unitResponseType, 'iqb-standard@1.0');
  assert.deepEqual(first.dataParts, {a, b: '[{"id":"Z","value":0}]'});
  await request('update-answer', unit + '/response', 'PUT', 201, person, {...identity, timeStamp: time + 9,
    dataParts: {b}, responseType: 'iqb-standard@1.1'});
  await request('test-log', test + '/log', 'PUT', 201, person, [packet('UI', 'wechselt Ω', 10)]);
  await request('unit-log', unit + '/log', 'PUT', 201, person, {...identity, logEntries: [packet('TRACE', 'Test "ja";\nΩ', 11)]});
  const restored = await inspect('-restored');
  assert.deepEqual(restored.dataParts, {a, b});
  // TestDAO::getDataParts projects the last row of an unordered SQL query.
  // Preserve the actual projection in the report and compare every typed part below.
  const mixedType = restored.unitResponseType;
  assert.ok(['iqb-standard@1.0', 'iqb-standard@1.1'].includes(mixedType));
  if (!reference) assert.equal(mixedType, 'iqb-standard@1.1');
  delete restored.unitResponseType;
  const totals = await request('results', ws + '/results', 'GET', 200, admin);
  assert.equal(totals.length, 1);
  totals[0].lastChange = observedTime(totals[0].lastChange);
  const details = await request('details', ws + '/responses/detailed', 'GET', 200, admin);
  assert.equal(details[group].length, 1);
  const report = async (label, type, name, extra = '') => {
    const path = ws + '/report/' + type + '?dataIds=' + name + extra;
    const csv = await request(label + '-csv', path, 'GET', 200, admin, undefined, 'text/csv');
    assert.ok(csv.startsWith('\uFEFF"'), 'Expected CSV BOM and quoted header');
    const json = await request(label + '-json', path, 'GET', 200, admin, undefined, 'application/json');
    assert.ok(Array.isArray(json) && json.length);
    return {csv, json};
  };
  const answers = await report('responses', 'response', group);
  assert.deepEqual(answers.json[0].responses, [
    {id: 'a', content: a, ts: time + 8, responseType: 'iqb-standard@1.0'},
    {id: 'b', content: b, ts: time + 9, responseType: 'iqb-standard@1.1'}]);
  const logs = await report('logs', 'log', group);
  // IQB's UNION ALL has no ORDER BY. Keep every byte of every record, including duplicates.
  assert.equal(logs.json.length, 7);
  logs.json.sort((x, y) => x.timestamp - y.timestamp);
  steps['logs-csv'].value = sortedLogCsv(logs.csv, logs.json.length);

  const groupToken = await login('test-group-monitor');
  const groupPath = '/monitor/group/' + group;
  await request('group', groupPath, 'GET', 200, groupToken);
  const people = identities(), tests = identities();
  const snapshots = async (label, state, studyToken) => {
    const rows = await request(label, (studyToken ? '/monitor' : groupPath) + '/test-sessions', 'GET', 200, studyToken ?? groupToken);
    assert.equal(rows.length, studyToken ? 18 : 16);
    monitorSnapshot(people, tests, rows, version, prefix + '-test', number, state);
  };
  await snapshots('group-sessions', 'running');
  await snapshots('study', 'running', studyToken);
  const studyResults = await request('study-results', ws + '/studyresults', 'GET', 200, studyToken);
  for (const row of studyResults) row.lastChange = observedTime(row.lastChange);
  assert.deepEqual(studyResults, totals);
  const commands = new Set();
  for (const [keyword, args] of [['pause', []], ['resume', []], ['goto', ['a_testlet_with_restrictions']], ['terminate', ['lock']]]) {
    const command = {keyword, arguments: args, timestamp: time / 1000 + 100 + commands.size};
    await request('command-' + keyword, '/monitor/command', 'PUT', 201, groupToken, {...command, testIds: [number]});
    const rows = await request('receive-' + keyword, test + '/commands', 'GET', 200, person);
    assert.equal(rows.length, 1);
    const commandId = positive(rows[0].id);
    assert.deepEqual(rows[0], {id: commandId, ...command});
    assert.ok(!commands.has(commandId));
    commands.add(commandId);
    rows[0].id = keyword;
    await request('ack-' + keyword, test + '/command/' + commandId + '/executed', 'PATCH', 200, person, {});
  }
  assert.deepEqual(await request('pending', test + '/commands', 'GET', 200, person), []);
  for (const action of ['lock', 'unlock']) {
    await request(action, groupPath + '/tests/' + action, 'POST', 200, groupToken, {testIds: [number]});
    await snapshots(action + '-check', action === 'lock' ? 'locked' : 'running');
  }
  const opened = new Set([number]);
  for (const n of [2, 3]) {
    const other = await id('create-' + n, '/test', person, {bookletName: 'BOOKLET.SAMPLE-' + n});
    assert.ok(!opened.has(other), 'Booklets must use distinct test IDs');
    opened.add(other);
    await progress('created-' + n, n - 1, n - 1, 1);
    const path = '/test/' + other;
    const run = await request('open-' + n, path, 'GET', 200, person);
    assert.equal(Number(run.workspaceId), wsId);
    run.workspaceId = '<workspace>';
    await progress('opened-' + n, n, n - 1, 1);
    await request('state-' + n, path + '/state', 'PATCH', 200, person, [packet('CONTROLLER', 'RUNNING', 20 + n)]);
    await progress('saved-' + n, n, n, 1);
  }
  const again = await id('resume', '/test', person, booklet);
  assert.equal(again, number, 'Returning to the first booklet must reuse the original test ID');
  const reopened = await inspect('-reopened');
  assert.deepEqual(reopened.dataParts, {a, b});
  const reopenedType = reopened.unitResponseType;
  assert.ok(['iqb-standard@1.0', 'iqb-standard@1.1'].includes(reopenedType));
  if (!reference) assert.equal(reopenedType, 'iqb-standard@1.1');
  delete reopened.unitResponseType;
  await progress('reopened', 3, 3, 1);
  await logout('study', studyToken);
  await logout('monitor', groupToken);
  await logout('test', person);
  for (const role of ['test-review', 'test-trial']) {
    const reviewer = await login(role);
    const reviewTest = await id(role + '-create', '/test', reviewer, booklet);
    const times = new Map(), ids = new Map();
    const scope = kind => '/test/' + reviewTest + (kind === 'unit' ? '/unit/UNIT.SAMPLE' : '');
    const note = (kind, edit) => ({
      entry: edit ? 'Nachtrag – ' + kind : kind + ' "ja";\nΩ',
      priority: edit ? 1 : 2, categories: edit ? 'language' : 'content tech',
      reviewer: 'Testrolle', userAgent: edit ? 'Fixture/1.1' : 'Fixture/1.0',
      ...(kind === 'unit' ? {...identity, page: edit ? 2 : 3, pagelabel: edit ? 'Seite 2' : 'Seite 3'} : {})
    });
    let personId;
    const read = async (kind, phase) => {
      const rows = await request([role, kind, phase].join('-'), scope(kind) + '/reviews', 'GET', 200, reviewer);
      if (phase === 'empty') return assert.deepEqual(rows, []);
      assert.equal(rows.length, 1);
      const row = rows[0];
      if (phase === 'created') {
        ids.set(kind, positive(row.id));
        times.set(kind, instant(row.reviewtime));
      }
      personId ??= positive(row.person_id);
      assert.equal(row.person_id, personId);
      assert.equal(row.id, ids.get(kind));
      const key = kind === 'unit' ? 'test_id' : 'booklet_id';
      assert.equal(row[key], reviewTest);
      const stamp = instant(row.reviewtime);
      if (phase !== 'updated') assert.equal(stamp, times.get(kind));
      else assert.ok(stamp >= times.get(kind));
      assert.equal(row.entry, note(kind, phase === 'updated').entry);
      Object.assign(row, {person_id: role, id: kind, [key]: role, reviewtime: '<review-time>'});
    };
    for (const kind of ['booklet', 'unit']) {
      // Creation times have one-second precision. Exercise chronological
      // ordering independently of how often the two services cross a second.
      if (kind === 'unit') await delay(1100);
      await request(role + '-' + kind + '-create', scope(kind) + '/review', 'PUT', 201, reviewer, note(kind, false));
      await read(kind, 'created');
    }
    assert.ok(times.get('unit') > times.get('booklet'));
    const groupName = prefix + (role === 'test-review' ? '-review_group' : '-trial_group');
    const starter = role + '-starter';
    const exported = await request(starter, '/reviews/export', 'GET', 200, reviewer, undefined, 'text/csv');
    const normalizeCsv = csv => {
      for (const kind of ['unit', 'booklet']) {
        const when = '"' + reportTime(times.get(kind)) + '"';
        assert.ok(csv.includes(when), 'Expected review time in export');
        csv = csv.replace(when, '"<review-time>"');
      }
      return csv;
    };
    steps[starter].value = normalizeCsv(exported);
    for (const format of ['legacy', 'enhanced']) {
      const label = role + '-' + format;
      const {csv, json} = await report(label, 'review', groupName, format === 'enhanced' ? '&useNewVersion=true' : '');
      steps[label + '-csv'].value = normalizeCsv(csv);
      assert.equal(json.length, 2);
      for (const row of json) {
        const kind = row.unitname ? 'unit' : 'booklet';
        assert.equal(row.reviewtime, reportTime(times.get(kind)));
        assert.equal(row.entry, note(kind, false).entry);
        row.reviewtime = '<review-time>';
      }
    }
    for (const kind of ['booklet', 'unit']) {
      await read(kind, 'before');
      const path = scope(kind) + '/review/' + ids.get(kind);
      await request(role + '-' + kind + '-edit', path, 'PATCH', 200, reviewer, note(kind, true));
      await read(kind, 'updated');
      await request(role + '-' + kind + '-delete', path, 'DELETE', 204, reviewer);
      await read(kind, 'empty');
    }
    await logout(role, reviewer);
  }
  const checkId = 'SYSCHECK.SAMPLE';
  const sys = ws + '/sys-check/' + checkId;
  const config = await request('sys-definition', sys, 'GET', 200);
  assert.equal(Number(config.workspaceId), wsId);
  config.workspaceId = '<workspace>';
  assert.equal(config.hasUnit, true);
  await request('sys-unit', sys + '/unit-and-player', 'GET', 200);
  await request('sys-save', sys + '/report', 'PUT', 201, null, fixture.check);
  const overview = await request('sys-overview', ws + '/sys-check/reports/overview', 'GET', 200, admin);
  assert.equal(overview.length, 1);
  assert.equal(overview[0].id, checkId);
  assert.equal(overview[0].count, 1);
  const checks = await report('sys', 'sys-check', checkId);
  assert.equal(checks.json.length, 1);
  const saved = checks.json[0];
  assert.equal(saved.title, fixture.check.title);
  assert.deepEqual(saved.questionnaire, fixture.check.questionnaire);
  // IQB's anonymous save copies the key. Rewrite deliberately omits its value.
  assert.ok(saved.keyPhrase === (reference ? fixture.check.keyPhrase : ''), 'Unexpected save-key policy');
  saved.keyPhrase = '<policy-checked>';
  const [stamp, display, name] = saved.fileData;
  assert.equal(saved.fileData.length, 3);
  observedTime(Number(stamp.value));
  assert.equal(display.value, reportTime(Number(stamp.value)));
  assert.match(name.value, /^report_[a-z0-9.-]+\.json$/i);
  for (const field of saved.fileData) {
    const quoted = '"' + field.value + '"';
    assert.ok(steps['sys-csv'].value.includes(quoted), 'CSV metadata must match JSON');
    field.value = '<' + field.id + '>';
    steps['sys-csv'].value = steps['sys-csv'].value.replace(quoted, '"' + field.value + '"');
  }
  const retained = next && await stageGroupReuse({request, id, login, logout, openWorkspace,
    admin, ws, group, next, reference, observedTime, opened, steps});
  await request('delete-group', ws + '/responses', 'DELETE', 200, admin, {groups: [group]});
  const remaining = await request('retained-groups', ws + '/results', 'GET', 200, admin);
  assert.ok(!remaining.some(row => row.groupName === group));
  for (const row of remaining) row.lastChange = observedTime(row.lastChange);
  for (const type of ['log', 'response']) {
    const empty = await request('deleted-' + type, ws + '/report/' + type + '?dataIds=' + group,
      'GET', 200, admin, undefined, 'application/json');
    assert.equal(empty, '');
  }
  const detailCounts = retained && await retained();
  await logout('admin', admin);
  return {steps, mixedType, reopenedType, detailCounts, durationMs: Date.now() - started};
}

export function sortedLogCsv(csv, count) {
  // The study log values contain JSON-escaped line breaks, never physical newlines.
  const [header, ...records] = csv.split('\n');
  const ending = records.at(-1) === '' ? records.pop() : null;
  assert.equal(records.length, count);
  return {header, ending, records: records.sort()};
}

export async function prepareStudy(args = process.argv.slice(2), environment = process.env, restart = false, reuse = false) {
  const {values} = parseArgs({args, options: {
    disposable: {type: 'boolean'}, source: {type: 'string'}, version: {type: 'string'},
    reference: {type: 'string'}, rewrite: {type: 'string'}
  }});
  assert.ok(values.disposable, 'Requires --disposable and two dedicated local installations');
  const {version, source} = values;
  assert.ok(Object.hasOwn(samples, version), 'Use 19.0.0 or 19.2.0');
  const reference = localApi(values.reference), rewrite = localApi(values.rewrite);
  assert.notEqual(new URL(reference).origin, new URL(rewrite).origin);
  const {IQB_STUDY_PASSWORD, REWRITE_STUDY_PASSWORD} = environment;
  assert.ok(IQB_STUDY_PASSWORD && REWRITE_STUDY_PASSWORD, 'Both disposable super administrator passwords are required');
  const prefix = 'study' + randomBytes(5).toString('hex');
  const fixture = await sampleArchive(source, version, prefix, restart);
  const next = reuse ? {prefix: prefix + 'b',
    fixture: await sampleArchive(source, version, prefix + 'b', false, prefix)} : undefined;
  return {
    version, prefix, fixture, next, sampleSha256: samples[version],
    sides: [
      {name: 'iqb', base: reference, password: IQB_STUDY_PASSWORD},
      {name: 'rewrite', base: rewrite, password: REWRITE_STUDY_PASSWORD}
    ]
  };
}

async function main() {
  const reuse = process.argv[2] === '--reuse-group';
  const {version, prefix, fixture, next, sides: [original, candidate]} =
    await prepareStudy(process.argv.slice(reuse ? 3 : 2), process.env, false, reuse);
  const iqb = await runStudy(original.base, original.password, version, prefix, fixture, true, next);
  const local = await runStudy(candidate.base, candidate.password, version, prefix, fixture, false, next);
  const passed = compareStudies(iqb.steps, local.steps);
  const differences = ['Anonymous system check save key is redacted by Rewrite'];
  if (reuse) differences.push('Only the IQB reference lists each saved booklet under both group labels before deletion');
  if (iqb.mixedType !== local.mixedType) differences.push('Mixed unitResponseType differs on read');
  if (iqb.reopenedType !== local.reopenedType) differences.push('Mixed unitResponseType differs after reopening');
  console.log(JSON.stringify({version, sampleSha256: samples[version], workspace: prefix, checks: passed.length, passed,
    ...(reuse ? {secondWorkspace: next.prefix, detailCounts: {iqb: iqb.detailCounts, rewrite: local.detailCounts}} : {}),
    mixedUnitResponseType: {iqb: iqb.mixedType, rewrite: local.mixedType},
    reopenedUnitResponseType: {iqb: iqb.reopenedType, rewrite: local.reopenedType}, differences,
    durationsMs: {iqb: iqb.durationMs, rewrite: local.durationMs}}, null, 2));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => {
    // Don't render a failed response, token or account in a retained log.
    console.error(error instanceof assert.AssertionError && !error.generatedMessage
      ? error.message.slice(0, 170) : 'Unexpected response, identity or comparison input');
    console.error(error.stack?.split('\n').filter(line =>
      /^\s+at /.test(line) && /compare-iqb-(study|group-reuse)\.mjs:/.test(line)).join('\n'));
    process.exitCode = 1;
  });
}
