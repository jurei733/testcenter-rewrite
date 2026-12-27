import assert from 'node:assert/strict';
import {mkdtemp, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import test from 'node:test';
import {readPlayerErrorState} from './sqlite-observation.mjs';

test('a concurrent SQLite commit cannot hide a missing or duplicated Player error', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'observe-player-'));
  const file = join(directory, 'owned.sqlite');
  const writer = new DatabaseSync(file);
  let reader;
  try {
    writer.exec('CREATE TABLE errors (message TEXT)');
    reader = new DatabaseSync(file, {readOnly: true});
    reader.exec('PRAGMA busy_timeout=0');
    let reads = 0;
    const snapshot = () => {
      reads++;
      return reader.prepare('SELECT count(*) AS errorCount FROM errors').get();
    };
    writer.exec("BEGIN EXCLUSIVE; INSERT INTO errors VALUES ('first')");
    setImmediate(() => writer.exec('COMMIT'));
    assert.equal((await readPlayerErrorState(snapshot, 1)).errorCount, 1);
    assert.ok(reads > 1, 'the first read must encounter the exclusive lock');
    await assert.rejects(readPlayerErrorState(snapshot, 2, 0), /Expected 2 durable controller errors/);
    writer.exec("INSERT INTO errors VALUES ('second')");
    await assert.rejects(readPlayerErrorState(snapshot, 1), /Expected 1 durable controller errors/);
    writer.exec('BEGIN EXCLUSIVE');
    await assert.rejects(readPlayerErrorState(snapshot, 2, 0), {code: 'ERR_SQLITE_ERROR', errcode: 5});
    writer.exec('ROLLBACK');
    assert.equal((await readPlayerErrorState(snapshot)).errorCount, 2);
    const cause = new TypeError('malformed stored state');
    await assert.rejects(readPlayerErrorState(() => { throw cause; }, 1), error => error === cause);
  } finally {
    reader?.close();
    writer.close();
    await rm(directory, {recursive: true, force: true});
  }
});
