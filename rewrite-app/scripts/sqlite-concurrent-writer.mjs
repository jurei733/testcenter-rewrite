import { DatabaseSync } from 'node:sqlite';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { SQLITE_BUSY_TIMEOUT_MS } from '@testcenter-rewrite-app/sqlite-store';

// The writer commits on a different thread while the repository is waiting
// synchronously in BEGIN IMMEDIATE. Use the same bounded wait as the repository
// so a brief shared read lock does not cause a spurious COMMIT failure.
function holdWrite({file, sql, values, busyTimeout, commitDelay}) {
  const db = new DatabaseSync(file);
  db.exec('PRAGMA busy_timeout=' + busyTimeout);
  db.exec('BEGIN IMMEDIATE');
  const update = db.prepare(sql).run(...values);
  if (update.changes !== 1) throw Error('Expected to change one SQLite fixture row.');
  parentPort.postMessage('locked');
  parentPort.once('message', () => setTimeout(() => {
    parentPort.postMessage('committing');
    let receipt;
    try {
      db.exec('COMMIT');
      receipt = {committed: true};
    } catch (error) {
      db.exec('ROLLBACK');
      receipt = {committed: false, sqliteCode: error.errcode};
    } finally {
      db.close();
    }
    parentPort.postMessage(receipt);
    parentPort.close();
  }, commitDelay));
}

if (!isMainThread && workerData?.fixture === 'sqlite-concurrent-writer') holdWrite(workerData);

export function startSqliteWriter(file, sql, values, {busyTimeout = SQLITE_BUSY_TIMEOUT_MS, commitDelay = 300} = {}) {
  const worker = new Worker(new URL(import.meta.url), {
    workerData: {fixture: 'sqlite-concurrent-writer', file, sql, values, busyTimeout, commitDelay}
  });
  const pending = new Map();
  const waitFor = key => {
    const {promise, resolve, reject} = Promise.withResolvers();
    pending.set(key, {resolve, reject});
    // Observe errors immediately, including while the caller is still
    // awaiting the previous receipt. Each assertion awaits the original promise.
    promise.catch(() => {});
    return promise;
  };
  const ready = waitFor('locked');
  const committing = waitFor('committing');
  const result = waitFor('result');
  const finished = waitFor('exit');
  const receive = (key, value) => {
    pending.get(key)?.resolve(value);
    pending.delete(key);
  };
  const fail = error => {
    for (const item of pending.values()) item.reject(error);
    pending.clear();
  };
  worker.on('message', value => receive(typeof value === 'string' ? value : 'result', value));
  worker.once('error', fail);
  worker.once('exit', code => {
    if (code === 0) receive('exit');
    if (pending.size) fail(Error('SQLite writer exited with code ' + code + ' before ' + [...pending.keys()].join(', ')));
  });
  return {worker, ready, committing, result, finished};
}
