import assert from 'node:assert/strict';
import {collectSamples, sha256} from '../iqb-sample-files.mjs';
import {workspaceZip} from '../workspace-zip-fixture.mjs';
import {confirmedRows} from '../native-answer-export.mjs';

export const bookletName = 'BOOKLET.SAMPLE-3';
export const group = 'lab-sample_group';
export const login = {name: 'lab-test', password: 'user123'};

export async function samples(checkout, capacity) {
  const {reference, bundles} = await collectSamples('19.2.0', checkout);
  const codes = Array.from({length: Math.max(capacity, 100)}, (_, i) => String(i + 100));
  assert.ok(codes.at(-1).length === 3, 'Split large batches into separate runs');
  const sets = [];
  for (const [name, files] of bundles) {
    const entries = files.map(file => {
      if (file.type !== 'Testtakers' || name !== 'default') return file;
      // Preserve three-digit code input and add a fresh participant for every attempt.
      const xml = file.bytes.toString().replace(/(<Login\b[^>]* name="|<Group\b[^>]* id=")/g, '$1lab-')
        .replaceAll('codes="xxx yyy"', 'codes="xxx yyy ' + codes.join(' ') + '"');
      return {...file, bytes: Buffer.from(xml)};
    });
    const blob = workspaceZip(entries.map(({name, bytes}) => [name, bytes]), {deflate: true});
    sets.push({name, entries, blob, sha256: sha256(blob)});
  }
  assert.deepEqual(sets.map(set => set.entries.length), [11, 130]);
  return {sets, codes, reference};
}

export async function request(api, method, path, token, body, status = 200, accept, extraHeaders) {
  const form = body instanceof FormData;
  const headers = {...extraHeaders};
  if (body && !form) headers['Content-Type'] = 'application/json';
  if (accept) headers.Accept = accept;
  if (token) {
    if (path.startsWith('/api/v1/')) headers.Authorization = 'Bearer ' + token;
    else headers.AuthToken = token;
  }
  const response = await fetch(api.base + path, {method, headers, redirect: 'error',
    body: form ? body : JSON.stringify(body), signal: AbortSignal.timeout(form ? 300_000 : 30_000)});
  const bytes = Buffer.from(await response.arrayBuffer());
  assert.equal(response.status, status, method + ' ' + path + ' returned ' + response.status);
  if (accept) assert.ok(response.headers.get('content-type')?.startsWith(accept), path);
  return {bytes, json: () => JSON.parse(bytes.toString())};
}

export async function openWorkspace(api) {
  const {token} = (await request(api, 'PUT', '/session/admin', null, {name: 'super', password: api.password})).json();
  const accounts = (await request(api, 'GET', '/users', token)).json();
  const user = accounts.find(row => row.name === 'super');
  assert.deepEqual((await request(api, 'GET', '/workspaces', token)).json(), []);
  const id = Number((await request(api, 'PUT', '/workspace', token, {name: 'lab'}, 201)).bytes);
  assert.ok(id > 0);
  const path = '/workspace/' + id;
  await request(api, 'PATCH', path + '/users', token, {u: [{id: Number(user.id), role: 'RW'}]});
  return {token, path, id};
}

export async function upload(api, workspace, set) {
  const form = new FormData();
  form.append('fileforvo', new Blob([set.blob], {type: 'application/zip'}), 'data.zip');
  const result = await request(api, 'POST', workspace.path + '/file', workspace.token, form, 201);
  const report = result.json();
  for (const {name} of set.entries) {
    const row = report['data.zip_Extract/' + name];
    assert.ok(row && !row.error?.length, 'Import error for ' + name);
  }
  return report;
}

export async function catalog(api, workspace) {
  return (await request(api, 'GET', workspace.path + '/files', workspace.token)).json();
}

export async function verifyFiles(api, workspace, sets, files, stored) {
  const {path, token} = workspace;
  const pending = new Map(sets.flatMap(set => set.entries.map(file => [file.name, file])));
  const rows = [];
  for (const [type, list] of Object.entries(files)) {
    for (const {modificationTime, ...entry} of list) {
      const expected = pending.get(entry.name);
      assert.ok(expected && pending.delete(entry.name), entry.name);
      assert.equal(type, expected.type);
      const url = path + '/file/' + encodeURIComponent(type) + '/' + encodeURIComponent(entry.name);
      const digest = stored ? stored.get(type + '/' + entry.name) : sha256((await request(api, 'GET', url, token)).bytes);
      assert.equal(digest, sha256(expected.bytes), entry.name);
      rows.push(entry);
    }
  }
  assert.equal(pending.size, 0, 'Missing imported files');
  return rows;
}

export async function retire(api, workspace) {
  await request(api, 'DELETE', '/workspaces', workspace.token, {ws: [workspace.id], p: api.password});
  assert.deepEqual((await request(api, 'GET', '/workspaces', workspace.token)).json(), []);
  await api.reclaim();
}

export async function participant(api, code) {
  const initial = (await request(api, 'PUT', '/session/login', null, login)).json();
  const {token} = (await request(api, 'PUT', '/session/person', initial.token, {code})).json();
  const id = (await request(api, 'PUT', '/test', token, {bookletName}, 201)).bytes.toString();
  assert.match(id, /^[1-9]\d*$/);
  return {token, test: '/test/' + id};
}

// Run outside the upload timer in each fresh workspace, including the import-only case.
export async function verifyBooklets(api, workspace) {
  const {token, test} = await participant(api, 'xxx');
  const ids = new Set([test]);
  for (const n of [1, 2]) {
    const body = {bookletName: 'BOOKLET.SAMPLE-' + n};
    const id = (await request(api, 'PUT', '/test', token, body, 201)).bytes.toString();
    assert.match(id, /^[1-9]\d*$/);
    ids.add('/test/' + id);
  }
  assert.equal(ids.size, 3);
  for (const path of ids) {
    const run = (await request(api, 'GET', path, token)).json();
    assert.equal(Number(run.workspaceId), workspace.id);
  }
  const unit = (await request(api, 'GET', test + '/unit/UNIT.SAMPLE/alias/UNIT.SAMPLE', token,
    undefined, 200, 'application/json', {'X-Native-Unit-Protocol': '1'})).json();
  assert.ok(unit.definition?.length);
  await request(api, 'DELETE', '/session', token, undefined, 205);
  return sha256(Buffer.from(unit.definition));
}

export function verifyTargets(rows, expected) {
  const targets = new Map();
  for (const row of rows) {
    if (row.unitname !== 'UNIT.SAMPLE') continue;
    assert.equal(row.groupname, group);
    assert.equal(row.loginname, login.name);
    assert.equal(row.bookletname, bookletName);
    assert.ok(!targets.has(row.code), 'Duplicate target');
    const value = expected.get(row.code);
    const http = value === 'Antwort Ω ' + row.code + '-1';
    const partId = http ? 'a' : 'answers';
    const fieldId = http ? 'text' : 'required-text-field';
    const parts = row.responses.filter(part => part.id === partId);
    assert.ok(value && parts.length === 1 && parts.some(part => {
      const fields = JSON.parse(part.content);
      const target = fields.filter(field => field.id === fieldId);
      return target.length === 1 && target[0].value === value && target[0].status === 'VALUE_CHANGED';
    }),
    'Missing confirmed value for ' + row.code);
    targets.set(row.code, row.responses.map(part => [part.id, part.content]));
  }
  assert.equal(targets.size, expected.size, 'Missing export rows');
  return targets;
}

export async function verifySaved(api, workspace, expected) {
  const rows = await confirmedRows({base: api.base, group, workspaceId: workspace.id, token: workspace.token});
  const targets = verifyTargets(rows.values(), expected);
  for (const [code, parts] of targets) {
    const {test, token} = await participant(api, code);
    const unit = (await request(api, 'GET', test + '/unit/UNIT.SAMPLE', token)).json();
    assert.deepEqual(unit.dataParts, Object.fromEntries(parts), 'Read after new login ' + code);
    await request(api, 'DELETE', '/session', token, undefined, 205);
  }
  return {rows: rows.size, confirmed: targets.size};
}
