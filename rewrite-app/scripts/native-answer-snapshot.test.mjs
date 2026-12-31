import assert from 'node:assert/strict';
import test from 'node:test';
import {mkdtemp, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {checkStoredResponse} from './native-answer-snapshot.mjs';

async function fixture(t) {
  const dir = await mkdtemp(join(tmpdir(), 'tc-observer-'));
  const sqliteFile = join(dir, 'database.sqlite');
  const db = new DatabaseSync(sqliteFile);
  t.after(async () => {
    db.close();
    await rm(dir, {recursive: true, force: true});
  });
  db.exec(`CREATE TABLE original_test_numbers (test_number integer, test_run_id text);
    CREATE TABLE original_native_units (test_run_id text, unit_name text, unit_json text);
    INSERT INTO original_test_numbers VALUES (1, 'test');`);
  return {
    add(name, parts) {
      db.prepare('INSERT INTO original_native_units VALUES (?,?,?)')
        .run('test', name, JSON.stringify({unitName: name, parts}));
    },
    check: (row, value, id = 1) => checkStoredResponse({sqliteFile}, id, 'first', row, value)
  };
}

test('absence requires a known run, no confirmed answer and no exported unit', async t => {
  const {check, add} = await fixture(t);
  add('second', []);
  assert.equal(await check(undefined, null), 'absent');
  await assert.rejects(check(undefined, null, 2), /Unknown test/);
  await assert.rejects(check(undefined, 'confirmed'), /confirmed answer/);
  await assert.rejects(check({responses: []}, null), /Exported unit/);
});

test('check every original part, including automatic writes on an untouched unit', async t => {
  const {check, add} = await fixture(t);
  const responses = [{id: 'answers', content: '[]'}, {id: 'metadata', content: 'v1'}];
  add('first', responses);
  assert.equal(await check({responses}, null), 'present');
  await assert.rejects(check({responses: responses.slice(0, 1)}, null), /differs/);
  await assert.rejects(check({responses: [...responses, responses[0]]}, null));
  add('first', responses);
  await assert.rejects(check({responses}, null), /duplicate stored unit/);
});

test('an untouched answer cannot contain a changed value even if both exports agree', async t => {
  const {check, add} = await fixture(t);
  const responses = [{id: 'answers', content: '[{"status":"VALUE_CHANGED"}]'}];
  add('first', responses);
  await assert.rejects(check({responses}, null));
});
