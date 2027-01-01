import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {Client} from 'pg';

// The test server and the export use the same domain projection. Check the
// stored record independently, before the next login can write anything.
async function readRecord({sqliteFile, postgresUrl}, id, name) {
  const sql = 'SELECT u.unit_json FROM original_test_numbers t LEFT JOIN original_native_units u ' +
    'ON t.test_run_id = u.test_run_id AND u.unit_name = $2 WHERE t.test_number = $1';
  if (postgresUrl) {
    const client = new Client({connectionString: postgresUrl});
    await client.connect();
    try {return (await client.query(sql, [id, name])).rows;}
    finally {await client.end();}
  }
  const database = new DatabaseSync(sqliteFile, {readOnly: true});
  try {
    // Releasing the closed tab can commit a connection event in the server
    // process. Only this read-only observer waits for its short writer lock.
    database.exec('PRAGMA busy_timeout = 5000');
    return database.prepare(sql).all({$1: id, $2: name});
  } finally {database.close();}
}

export async function checkStoredResponse(fixture, id, first, exported, expected) {
  const rows = await readRecord(fixture, id, first);
  assert.equal(rows.length, 1, 'Unknown test number or duplicate stored unit');
  if (rows[0].unit_json === null) {
    // A quick close can precede the very first automatic write on an untouched
    // unit. A confirmed state or response must already be present in the export.
    assert.equal(expected, null, 'Missing the unit with the confirmed answer');
    assert.equal(exported, undefined, 'Exported unit missing from storage');
    return 'absent';
  }
  const unit = JSON.parse(rows[0].unit_json);
  assert.equal(unit.unitName, first);
  const byId = Object.fromEntries(unit.parts.map(part => [part.id, part.content]));
  assert.equal(Object.keys(byId).length, unit.parts.length);
  assert.ok(exported, 'Stored unit missing from export');
  const parts = exported.responses;
  const hasState = unit.stateInitialized === true || Object.keys(unit.state).length || Object.keys(unit.stateClocks).length;
  if (hasState) assert.deepEqual(JSON.parse(exported.laststate), unit.state, 'Stored state differs from export');
  else assert.equal(exported.laststate, null);
  const ordered = rows => rows.map(({id, content, ts, responseType}) => ({id, content, ts, responseType}))
    .sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  assert.equal(new Set(parts.map(part => part.id)).size, parts.length);
  assert.deepEqual(ordered(parts), ordered(unit.parts), 'Stored answer differs from CSV and JSON');
  if (expected === null) assert.ok(!byId.answers?.includes('VALUE_CHANGED'));
  else assert.ok(byId.answers, 'Missing confirmed answer part');
  return 'present';
}

export async function checkReopenedPlayer(page, field, expected) {
  await page.waitForURL(/\/native-test\/\d+\/u\/[12]$/);
  const frame = page.frameLocator('iframe.unitHost');
  if (page.url().endsWith('/u/2')) {
    await frame.locator('input[name="var1"]').waitFor({state: 'visible'});
    await page.locator('[data-cy="unit-navigation-backward"]').click();
    await page.waitForURL(/\/u\/1$/);
  }
  await frame.locator('[data-cy="legend-about"]').waitFor();
  assert.equal(await frame.locator(field).inputValue(), expected ?? '', 'Player content after fresh login');
}
