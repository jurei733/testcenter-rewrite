import assert from 'node:assert/strict';
import {setTimeout as delay} from 'node:timers/promises';

// Only retry a read. The browser request may still be committing the error
// log, so yield between attempts instead of blocking the writer's event loop.
export async function readPlayerErrorState(snapshot, expected, timeoutMs = 12_000) {
  const end = performance.now() + timeoutMs;
  for (;;) {
    let state;
    try {
      state = snapshot();
    } catch (error) {
      if (error?.code !== 'ERR_SQLITE_ERROR' || error.errcode !== 5 || performance.now() >= end) throw error;
      await delay(50);
      continue;
    }
    if (expected === undefined || state.errorCount === expected) return state;
    if (state.errorCount > expected || performance.now() >= end) {
      assert.equal(state.errorCount, expected, 'Expected ' + expected + ' durable controller errors.');
    }
    await delay(100);
  }
}
