import assert from 'node:assert/strict';
import {bookletName, group, login, request} from './fixture.mjs';
import {measure} from './scenarios.mjs';
import {sha256} from '../iqb-sample-files.mjs';

export const versionedHeader = 'tenantKey,workspaceKey,loginKey,groupKey,participantSessionId,testRunId,bookletKey,' +
  'unitKey,response,status,updatedAt,completedAt,participantDisplayName,rosterGroupKey,rosterBookletKey';

// This synthetic fixture has only single-line CSV rows. The order depends on fresh
// session IDs, so test that order locally and compare the payloads across installations.
export function checkVersionedCsv(bytes, key, expected) {
  const [columns, ...lines] = bytes.toString().trimEnd().split('\n');
  assert.equal(columns, versionedHeader);
  const seen = new Set(), values = new Set(expected.values());
  const stable = [];
  let previous;
  for (const line of lines) {
    const cell = /"((?:[^"]|"")*)"(,|$)/y;
    const fields = [];
    do {
      const match = cell.exec(line);
      assert.ok(match, 'Malformed response CSV');
      fields.push(match[1].replaceAll('""', '"'));
      if (!match[2]) break;
    } while (true);
    assert.equal(fields.length, 15);
    assert.deepEqual(fields.slice(0, 4), ['original-interface', key, login.name, group]);
    const [session, run, booklet, unit, response, status, updatedAt] = fields.slice(4);
    assert.ok(session && run && Number.isFinite(Date.parse(updatedAt)));
    assert.ok(!previous || previous.localeCompare(session) < 0, 'Unexpected session order');
    previous = session;
    assert.deepEqual([booklet, unit], [bookletName, 'UNIT.SAMPLE']);
    const {unitState} = JSON.parse(response);
    const [{id, value, status: state}] = JSON.parse(unitState.dataParts.a);
    assert.deepEqual([id, state], ['text', 'VALUE_CHANGED']);
    assert.ok(values.has(value) && !seen.has(value), 'Missing or repeated answer');
    seen.add(value);
    stable.push([booklet, unit, response, status, ...fields.slice(11)]);
  }
  assert.equal(seen.size, expected.size, 'Missing response');
  return sha256(Buffer.from(JSON.stringify(stable.sort((a, b) => a[2].localeCompare(b[2])))));
}

export async function versionedExport(api, expected) {
  const {sessionToken} = (await request(api, 'POST', '/api/v1/admin/auth/sign-in', null,
    {username: 'super', password: api.password})).json();
  const workspaces = '/api/v1/tenants/original-interface/workspaces';
  const {items} = (await request(api, 'GET', workspaces, sessionToken)).json();
  assert.equal(items.length, 1);
  const {workspaceKey} = items[0];
  const base = workspaces + '/' + encodeURIComponent(workspaceKey) + '/exports/responses.csv';
  let first;
  return async method => {
    const body = method === 'POST' ? {groupKeys: [group]} : undefined;
    const url = body ? base : base + '?limit=50000';
    const {metrics, result} = await measure(api,
      () => request(api, method, url, sessionToken, body, 200, 'text/csv'));
    const digest = checkVersionedCsv(result.bytes, workspaceKey, expected);
    first ??= result.bytes;
    assert.ok(first.equals(result.bytes), 'Response download changed between calls or selections');
    return {metrics: {...metrics, bytes: result.bytes.length}, digest};
  };
}
