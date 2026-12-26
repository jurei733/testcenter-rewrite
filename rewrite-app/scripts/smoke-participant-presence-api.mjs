// The native player uses IQB WebSockets. The additional /api/v1 clients
// maintain their own acknowledged SSE leases, including a real 60 s expiry.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdtemp, rm} from 'node:fs/promises';
import {once} from 'node:events';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {setTimeout as delay} from 'node:timers/promises';
import {createProductionApiServer} from '../apps/api/dist/apps/api/src/index.js';

const root = await mkdtemp(join(tmpdir(), 'owned-presence-api-'));
const file = join(root, 'owned.sqlite');
const workspace = '/api/v1/tenants/demo-tenant/workspaces/demo-workspace';
const participant = '/api/v1/participant';
const clients = new Set();

async function wait(condition, message, timeout = 12_000) {
  const end = Date.now() + timeout;
  while (!await condition()) {
    assert.ok(Date.now() < end, message);
    await delay(100);
  }
}

async function verify(base, db) {
  const request = (path, body, token) => fetch(base + path, {
      method: body === undefined ? 'GET' : 'POST',
      headers: {...(body === undefined ? {} : {'content-type':'application/json'}),
        ...(token ? {authorization:'Bearer ' + token} : {})},
      body: JSON.stringify(body), signal: AbortSignal.timeout(10_000)});
  const api = async (path, body, token, status = 200) => {
    const response = await request(path, body, token);
    assert.equal(response.status, status, path + ' HTTP ' + response.status);
    return response.json();
  };
  const admin = await api('/api/v1/admin/auth/sign-in', {username:'demo-admin',password:'demo-admin-password'});
  const password = randomUUID();
  const logins = ['sign-in', 'starter'];
  await api(workspace + '/participant-roster', {
    rosterText: 'loginKey,groupKey,bookletKey,displayName,pw\n' +
      logins.map(id => [id, 'presence', 'booklet:demo', id, password].join(',')).join('\n')
  }, admin.sessionToken, 201);
  for (const loginKey of logins) {
    const scope = {tenantKey:'demo-tenant', workspaceKey:'demo-workspace', loginKey, password};
    const identity = loginKey === 'sign-in' ? await api(participant + '/auth/sign-in', scope)
      : await api(participant + '/starter:launch', {...scope, groupKey:'presence', bookletKey:'booklet:demo'});
    const {sessionToken:token, participantSession:{participantSessionId:sid}} = identity;
    assert.ok(token && sid);
    const session = participant + '/sessions/' + sid;
    const run = loginKey === 'sign-in'
      ? await api(session + '/resume', {bookletKey:'booklet:demo'}, token) : identity;
    const {testRunId, currentUnitKey} = run.testRun;
    const mode = async () => {
      const {items} = await api(workspace + '/monitor/open-runs', undefined, admin.sessionToken);
      return items.find(item => item.testRunId === testRunId)?.testState.CONNECTION;
    };
    const state = () => db.prepare('SELECT unit_responses_json,status FROM test_runs WHERE test_run_id=?').get(testRunId);
    const ack = session + '/events/acknowledgements';
    const connect = async () => {
      const controller = new AbortController();
      clients.add(controller);
      const timeout = setTimeout(() => controller.abort(), 12_000);
      try {
        const response = await fetch(base + session + '/events', {
          headers:{authorization:'Bearer ' + token,accept:'text/event-stream'}, signal:controller.signal});
        assert.equal(response.status,200);
        const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
        let data = '';
        while (!data.match(/^data: (.+)\r?\n/mu)) {
          const chunk = await reader.read();
          assert.equal(chunk.done, false);
          data += chunk.value;
        }
        const frame = JSON.parse(data.match(/^data: (.+)\r?\n/mu)[1]);
        assert.equal(frame.eventType, 'snapshot');
        assert.equal(frame.testRunId, testRunId);
        assert.equal(frame.participantSessionId, sid);
        const record = {testRunId, connectionId:frame.connectionId};
        await api(ack, record, token);
        return {record, close: async () => {
          controller.abort();
          clients.delete(controller);
          await reader.cancel().catch(() => {});
        }};
      } finally {clearTimeout(timeout);}
    };

    const first = await connect();
    assert.equal(await mode(), 'WEBSOCKET');
    const savedAnswer = 'Owned saved answer ' + loginKey;
    await api(participant + '/test-runs/' + testRunId + '/save-progress', {
      currentUnitKey, responseUnitKey:currentUnitKey, status:'running', unitResponse:savedAnswer
    }, token);
    const preserved = state();
    assert.ok(preserved.unit_responses_json.includes(savedAnswer));
    const second = await connect();
    assert.notEqual(first.record.connectionId, second.record.connectionId);
    await first.close();
    await wait(async () => {
      const result = await request(ack, first.record, token);
      await result.body.cancel();
      assert.ok([200,409].includes(result.status));
      return result.status === 409;
    }, 'First lease must close even with a second active client');
    assert.equal(await mode(), 'WEBSOCKET');
    await second.close();
    await wait(async () => await mode() === 'LOST', 'The last close must record loss');
    await api(ack, second.record, token, 409);
    await api(session + '/current-state', undefined, token);
    assert.equal(await mode(), 'POLLING');
    const exported = await request(workspace + '/exports/logs.csv?testRunId=' + testRunId + '&logKey=CONNECTION',
      undefined, admin.sessionToken);
    assert.equal(exported.status, 200);
    const csv = await exported.text();
    for (const event of ['LOST', 'POLLING']) assert.ok(csv.includes('"0";"""CONNECTION"" : ' + event + '"'), event);
    const again = await connect();
    assert.equal(await mode(), 'WEBSOCKET');
    assert.deepEqual(state(), preserved);
    console.log('presence_api=' + loginKey + '-concurrent-streams-loss-polling-logs-and-recovery:passed');
    if (loginKey === 'starter') {
      const start = Date.now();
      await delay(55_000);
      assert.equal(await mode(), 'WEBSOCKET');
      await wait(async () => await mode() === 'LOST', 'An open but silent stream must expire', 11_000);
      const elapsed = Date.now() - start;
      assert.ok(elapsed >= 59_000 && elapsed < 66_000, 'Actual lease expired after ' + elapsed + 'ms');
      assert.deepEqual(state(), preserved);
      console.log('presence_silent_socket=' + elapsed + 'ms');
      console.log('presence_api=silent-stream-real-lease-expiry-preserves-answer:passed');
    }
    await again.close();
  }
}

let server, db;
try {
  Object.assign(process.env, {FIRST_SLICE_STORE:'sqlite', FIRST_SLICE_SQLITE_FILE:file,
    FIRST_SLICE_BOOTSTRAP_DEMO:'true', FIRST_SLICE_OPERATOR_AUTH_REQUIRED:'true',
    FIRST_SLICE_PROOF_OF_WORK_SCOPES:'', FIRST_SLICE_XML_SCHEMA_PROFILE:'legacy-compatibility'});
  server = await createProductionApiServer();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  db = new DatabaseSync(file, {readOnly:true});
  db.exec('PRAGMA busy_timeout=5000');
  await verify('http://127.0.0.1:' + server.address().port, db);
} finally {
  for (const client of clients) client.abort();
  db?.close();
  server?.closeAllConnections();
  if (server) await new Promise((done, reject) => server.close(error => error ? reject(error) : done()));
  await rm(root, {recursive:true, force:true});
}
