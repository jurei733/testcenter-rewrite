import assert from 'node:assert/strict';
import {once} from 'node:events';
import test from 'node:test';
import {Pool} from 'pg';
import {withPostgresTestScope} from './postgres-test-scope.mjs';
import {createProductionApiServer} from '../apps/api/dist/apps/api/src/index.js';

test('Postgres readiness follows read-only and missing tables on the live writer', async t => {
  const url = process.env.FIRST_SLICE_POSTGRES_URL;
  assert.ok(url, 'This probe requires the Postgres integration database');
  await withPostgresTestScope(url, async scoped => {
    const config = {
      FIRST_SLICE_STORE: 'postgres',
      FIRST_SLICE_POSTGRES_URL: scoped,
      FIRST_SLICE_NATIVE_WEBSOCKET_ENABLED: 'true',
      FIRST_SLICE_BOOTSTRAP_DEMO: 'false'
    };
    for (const [key, value] of Object.entries(config)) {
      const previous = process.env[key];
      process.env[key] = value;
      t.after(() => {
        if (previous === undefined) delete process.env[key];
        else process.env[key] = previous;
      });
    }

    // Capture only the pool created by this server during startup. The
    // queries, errors, lifecycle and HTTP responses use real pg connections.
    const connect = Pool.prototype.connect;
    let live, server;
    try {
      Pool.prototype.connect = function (...args) {
        if (this.options.connectionString === scoped) live = this;
        return connect.apply(this, args);
      };
      server = await createProductionApiServer();
    } finally {
      Pool.prototype.connect = connect;
    }
    try {
      server.listen(0, '127.0.0.1');
      await once(server, 'listening');
      const base = 'http://127.0.0.1:' + server.address().port;
      const probe = async expected => {
        assert.equal((await fetch(base + '/healthz')).status, 200);
        const services = await fetch(base + '/system/status');
        assert.equal(services.status, 200);
        assert.deepEqual(await services.json(), {broadcastingService:'on', fileService:'off', cacheService:'off'});
        const reply = await fetch(base + '/readyz');
        assert.equal(reply.status, expected);
        const data = await reply.json();
        if (expected === 200) assert.equal(data.storage.kind, 'postgres');
        else {
          assert.equal(data.error, 'storage_not_ready');
          assert.doesNotMatch(JSON.stringify(data), /owned_ci_pg_|postgres(?:ql)?:\/\//i);
        }
      };
      await probe(200);
      assert.ok(live, 'The fixture must exercise the production API pool');
      assert.equal(live.totalCount, 1);
      const client = await live.connect();
      try {
        assert.match((await client.query('SELECT current_schema() AS name')).rows[0].name, /^owned_ci_pg_[a-f0-9]{32}$/);
        await client.query('SET default_transaction_read_only = on');
        await assert.rejects(client.query('UPDATE test_runs SET status = status WHERE false'), {code:'25006'});
      } finally {
        client.release();
      }
      await probe(503);
      await live.query('RESET default_transaction_read_only');
      await probe(200);
      await live.query('SET search_path = pg_catalog');
      await probe(503);
      await live.query('RESET search_path');
      await probe(200);
    } finally {
      await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    }
  });
});
