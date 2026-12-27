// Run only against an isolated, temporary SQLite instance. No external
// application address or operator credentials are accepted.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {mkdtemp, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {collectSamples, sha256} from './iqb-sample-files.mjs';
import {workspaceZip} from './workspace-zip-fixture.mjs';

const [version, checkout] = process.argv.slice(2);
const {bundles, aspect, report, reference} = await collectSamples(version, checkout);
const user = 'sample-admin';
const password = 'Test!' + randomUUID() + 'a0';
const archiveLabel = 'IQB samples';

async function verify(base) {
  async function send(path, method = 'GET', body, status = 200, headers = {}) {
    const form = body instanceof FormData;
    const response = await fetch(base + path, {
      method, redirect: 'error',
      headers: body && !form ? {...headers, 'Content-Type': 'application/json'} : headers,
      body: form ? body : JSON.stringify(body)
    });
    assert.equal(response.status, status, method + ' ' + path + ' returned ' + response.status);
    return response;
  }

  const login = async () => (await (await send('/session/admin', 'PUT', {name: user, password})).json()).token;
  let token = await login();
  const native = (path, method, body, status, headers) =>
    send(path, method, body, status, {AuthToken: token, ...headers});
  const accounts = await (await native('/users')).json();
  const id = Number(accounts.find(row => row.name === user).id);

  async function files(label, sets) {
    const number = Number(await (await native('/workspace', 'PUT', {name: label}, 201)).text());
    assert.ok(Number.isSafeInteger(number) && number > 0);
    const path = '/workspace/' + number;
    await native(path + '/users', 'PATCH', {u: [{id, role: 'RW'}]});
    const pending = new Map();
    for (const [title, parts] of sets) {
      const entries = parts.map(({name, bytes}) => [name, bytes]);
      const zip = workspaceZip(entries, {deflate: true});
      const data = new FormData();
      data.append('fileforvo', new Blob([zip], {type: 'application/zip'}), title + '.zip');
      const result = await (await native(path + '/file', 'POST', data, 201)).json();
      for (const part of parts) {
        assert.ok(!pending.has(part.name), 'Repeated name ' + part.name);
        const info = result[title + '.zip_Extract/' + part.name];
        assert.ok(info && !info.error?.length, 'Import error for ' + part.name);
        pending.set(part.name, part);
      }
    }
    const count = pending.size;
    const catalog = await (await native(path + '/files')).json();
    for (const [type, items] of Object.entries(catalog)) {
      for (const item of items) {
        const expected = pending.get(item.name);
        assert.ok(expected && pending.delete(item.name), 'Unexpected item ' + item.name);
        assert.equal(item.type, type);
        if (expected.type) assert.equal(item.type, expected.type, item.name);
        const response = await native(path + '/file/' + encodeURIComponent(type) + '/' + encodeURIComponent(item.name));
        const received = Buffer.from(await response.arrayBuffer());
        assert.equal(received.length, expected.bytes.length, item.name);
        assert.equal(sha256(received), sha256(expected.bytes), item.name);
      }
    }
    assert.equal(pending.size, 0, 'Missing downloads in ' + label);
    return {path, count};
  }

  const preset = await files(archiveLabel, bundles);
  const extra = await files('IQB Aspect', [['aspect', aspect]]);
  assert.equal(preset.count + extra.count + 1, reference.count);
  await native('/session', 'DELETE', undefined, 205);

  const auth = '/api/v1/admin/auth';
  const signIn = await send(auth + '/sign-in', 'POST', {username: user, password});
  const headers = {Authorization: 'Bearer ' + (await signIn.json()).sessionToken};
  const session = await send(auth + '/current-session?view=original-workspace-starter', 'GET', undefined, 200, headers);
  const scope = (await session.json()).originalWorkspaceChoices.find(row => row.label === archiveLabel);
  const path = '/api/v1/tenants/' + encodeURIComponent(scope.tenantKey) + '/workspaces/' +
    encodeURIComponent(scope.workspaceKey) + '/system-check-reports/import';
  const payload = {fileName: 'SAMPLE_SYSCHECK-REPORT.JSON', modifiedAt: reference.modifiedAt, report};
  const first = await (await send(path, 'POST', payload, 201, headers)).json();
  const second = await (await send(path, 'POST', payload, 200, headers)).json();
  assert.equal(first.disposition, 'imported');
  assert.equal(second.disposition, 'already_imported');
  assert.deepEqual(first.report, second.report);
  await send(auth + '/sign-out', 'POST', undefined, 200, headers);

  token = await login();
  const overview = await (await native(preset.path + '/sys-check/reports/overview')).json();
  assert.equal(overview.find(row => row.id === report.checkId)?.count, 1);
  const download = preset.path + '/report/sys-check?dataIds=' + encodeURIComponent(report.checkId);
  for (const [format, Accept] of [['json', 'application/json'], ['csv', 'text/csv']]) {
    const response = await native(download, 'GET', undefined, 200, {Accept});
    assert.equal(response.headers.get('content-type').split(';')[0], Accept);
    assert.equal(sha256(Buffer.from(await response.arrayBuffer())), reference[format], 'Original report ' + format);
  }
  await native('/session', 'DELETE', undefined, 205);
  return {version, source: reference.commit, inputs: reference.count, workspace: preset.count,
    aspect: extra.count, reports: 1, json: reference.json, csv: reference.csv};
}

const folder = await mkdtemp(join(tmpdir(), 'iqb-samples-'));
try {
  const secret = join(folder, 'initial');
  await writeFile(secret, password, {mode: 0o600});
  const schemas = resolve(process.env.FIRST_SLICE_XML_SCHEMA_CACHE || '.data/original-xml-schemas');
  for (const key of Object.keys(process.env)) if (key.startsWith('FIRST_SLICE_')) delete process.env[key];
  Object.assign(process.env, {
    FIRST_SLICE_STORE: 'sqlite', FIRST_SLICE_SQLITE_FILE: join(folder, 'samples.sqlite'),
    FIRST_SLICE_ORIGINAL_UI_VERSION: version.slice(0, -2),
    FIRST_SLICE_BOOTSTRAP_DEMO: 'false', FIRST_SLICE_OPERATOR_AUTH_REQUIRED: 'true',
    FIRST_SLICE_XML_SCHEMA_PROFILE: 'original-19', FIRST_SLICE_XML_SCHEMA_DOWNLOAD: 'false',
    FIRST_SLICE_XML_SCHEMA_CACHE: schemas, FIRST_SLICE_BOOTSTRAP_ADMIN_USERNAME: user,
    FIRST_SLICE_BOOTSTRAP_ADMIN_PASSWORD_FILE: secret
  });
  const {createProductionApiServer} = await import('../apps/api/dist/apps/api/src/index.js');
  const server = await createProductionApiServer();
  let result;
  try {
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    result = await verify('http://127.0.0.1:' + server.address().port);
  } finally {
    await new Promise((done, fail) => server.close(error => error ? fail(error) : done()));
  }
  console.log(JSON.stringify({event: 'iqb_sample_parity', ...result}));
} finally {
  await rm(folder, {recursive: true, force: true});
}
