import assert from 'node:assert/strict';
import {execFileSync, fork} from 'node:child_process';
import {randomUUID, createHash} from 'node:crypto';
import {once} from 'node:events';
import {mkdtemp, readdir, readFile, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join, relative} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {Client} from 'pg';

const docker = (...args) => execFileSync('docker', args, {encoding: 'utf8', timeout: 60_000}).trim();

export async function driverDigest() {
  const hash = createHash('sha256');
  const files = [...await readdir(import.meta.dirname), '../iqb-sample-files.mjs', '../workspace-zip-fixture.mjs',
    '../native-answer-export.mjs', '../../package-lock.json'];
  for (const name of files.sort()) {
    const bytes = await readFile(new URL(name, import.meta.url));
    hash.update(name + '\0' + createHash('sha256').update(bytes).digest('hex') + '\n');
  }
  return hash.digest('hex');
}

export async function identity(root) {
  const git = (...args) => execFileSync('git', args, {cwd: root, encoding: 'utf8'}).trim();
  assert.equal(git('status', '--porcelain', '--', '.'), '', 'Build from a clean checkout');
  const files = ['package-lock.json'];
  for (const dir of ['apps/api/dist', 'dist/apps/web/browser', '.data/original-xml-schemas',
    ...(await readdir(join(root, 'packages'))).filter(pkg => pkg !== 'store-shared').map(pkg => 'packages/' + pkg + '/dist')]) {
    const entries = await readdir(join(root, dir), {recursive: true, withFileTypes: true});
    for (const item of entries) {
      if (item.isFile() && !item.name.endsWith('.tsbuildinfo')) files.push(relative(root, join(item.parentPath, item.name)));
    }
  }
  const hash = createHash('sha256');
  const chunks = {};
  for (const name of files.sort()) {
    const bytes = await readFile(join(root, name));
    hash.update(name + '\0' + createHash('sha256').update(bytes).digest('hex') + '\n');
    if (/^dist\/apps\/web\/browser\/[^/]+\.(css|js)$/.test(name)) chunks[name.split('/').pop()] = bytes.length;
  }
  assert.ok(files.includes('dist/apps/web/browser/index.html') && Object.keys(chunks).length);
  return {commit: git('rev-parse', 'HEAD'), sha256: hash.digest('hex'), files: files.length, chunks};
}

async function start(root, storage, secret) {
  const env = {
    PATH: process.env.PATH, NODE_ENV: 'production', TZ: 'UTC', ...storage,
    FIRST_SLICE_BOOTSTRAP_DEMO: 'false',
    FIRST_SLICE_OPERATOR_AUTH_REQUIRED: 'true', FIRST_SLICE_ORIGINAL_UI_VERSION: '19.2',
    FIRST_SLICE_BOOTSTRAP_ADMIN_USERNAME: 'super', FIRST_SLICE_BOOTSTRAP_ADMIN_PASSWORD_FILE: secret,
    FIRST_SLICE_XML_SCHEMA_PROFILE: 'original-19', FIRST_SLICE_XML_SCHEMA_DOWNLOAD: 'false',
    FIRST_SLICE_NATIVE_WEBSOCKET_ENABLED: 'true', FIRST_SLICE_HSTS_ENABLED: 'false',
    FIRST_SLICE_PROOF_OF_WORK_SCOPES: ''
  };
  const child = fork(new URL('./server.mjs', import.meta.url), [], {cwd: root, env, execArgv: [], stdio: ['ignore', 'ignore', 'inherit', 'ipc']});
  const ended = once(child, 'exit');
  const receive = async () => {
    const controller = new AbortController();
    try {
      return await Promise.race([
        once(child, 'message', {signal: controller.signal}).then(([msg]) => msg),
        once(child, 'exit', {signal: controller.signal}).then(([status]) => {throw Error('API exited ' + status);}),
        delay(30000, null, {signal: controller.signal}).then(() => {throw Error('API timeout');})
      ]);
    } finally {controller.abort();}
  };
  async function close() {
    if (child.connected) child.disconnect();
    const timer = setTimeout(() => child.kill('SIGKILL'), 5000);
    try {await ended;} finally {clearTimeout(timer);}
  }
  try {
    const {port} = await receive();
    assert.ok(Number.isInteger(port) && port > 0);
    return {base: 'http://127.0.0.1:' + port, snapshot() {child.send('snapshot'); return receive();}, close};
  } catch (error) {
    await close();
    throw error;
  }
}

// Stop one build before the other touches its data. Credentials stay private.
async function instance(root, storage, secret, password) {
  let api = await start(root, storage, secret);
  return {
    password,
    get base() {return api.base;},
    snapshot: () => api.snapshot(),
    close: () => api.close(),
    async switchTo(build) {
      await api.close();
      api = await start(build, storage, secret);
    }
  };
}

export async function withDisk(root, store, run) {
  assert.ok(['file', 'sqlite'].includes(store));
  const scratch = await mkdtemp(join(tmpdir(), 'tc-reopen-'));
  const password = 'Local!' + randomUUID();
  try {
    const secret = join(scratch, 'password');
    await writeFile(secret, password, {mode: 0o600});
    const api = await instance(root, {FIRST_SLICE_STORE: store,
      FIRST_SLICE_FILE: join(scratch, 'store.json'), FIRST_SLICE_SQLITE_FILE: join(scratch, 'store.sqlite')}, secret, password);
    try {await run(api);} finally {await api.close();}
  } finally {await rm(scratch, {recursive: true, force: true});}
}

// Never accept a database or API URL. Each comparison owns a fresh tmpfs container,
// two private databases and two loopback-only APIs, including an A/A control.
export async function withLab(roots, run) {
  const password = 'Local!' + randomUUID();
  const scratch = await mkdtemp(join(tmpdir(), 'tc-pair-'));
  const services = [];
  let id, control;
  try {
    const secret = join(scratch, 'password');
    await writeFile(secret, password, {mode: 0o600});
    const pgPassword = randomUUID();
    id = execFileSync('docker', ['run', '--detach', '--rm', '--tmpfs', '/var/lib/postgresql/data:size=2600m',
      '-p', '127.0.0.1::5432', '-e', 'POSTGRES_PASSWORD', 'postgres:16-alpine', 'postgres',
      '-c', 'shared_preload_libraries=pg_stat_statements', '-c', 'max_wal_size=256MB'],
    {encoding: 'utf8', env: {...process.env, POSTGRES_PASSWORD: pgPassword}}).trim();
    assert.match(id, /^[0-9a-f]{64}$/);
    const address = docker('port', id, '5432/tcp');
    assert.match(address, /^127\.0\.0\.1:\d+$/);
    for (let i = 0; i < 80; i++) {
      if (docker('exec', id, 'sh', '-c', 'pg_isready -h 127.0.0.1 -U postgres || true').endsWith('accepting connections')) break;
      await delay(250);
    }
    const url = db => 'postgresql://postgres:' + pgPassword + '@' + address + '/' + db;
    control = new Client({connectionString: url('postgres')});
    await control.connect();
    await control.query('CREATE EXTENSION pg_stat_statements');
    const version = (await control.query('SHOW server_version')).rows[0].server_version;
    for (const side of ['reference', 'candidate']) {
      await control.query('CREATE DATABASE ' + side);
      const api = await instance(roots[side], {FIRST_SLICE_STORE: 'postgres',
        FIRST_SLICE_POSTGRES_URL: url(side)}, secret, password);
      const processSnapshot = api.snapshot;
      async function snapshot() {
        const {rows: [sql]} = await control.query(
          'SELECT sum(calls)::float8 AS calls, sum(rows)::float8 AS rows, ' +
          'sum(total_exec_time)::float8 AS "sqlExecMs" FROM pg_stat_statements ' +
          'WHERE dbid = (SELECT oid FROM pg_database WHERE datname=$1)', [side]);
        return {...sql, ...await processSnapshot()};
      }
      // Reusing a logical workspace does not reclaim the large ZIP's dead tuples.
      async function reclaim() {
        const db = new Client({connectionString: url(side)});
        await db.connect();
        try {await db.query('VACUUM (ANALYZE)');}
        finally {await db.end();}
        await control.query('CHECKPOINT');
      }
      // Only for the original IQB fixture. This query runs outside the timing
      // window and sees the committed bytes through an independent connection.
      async function storedDigests(names) {
        const db = new Client({connectionString: url(side)});
        await db.connect();
        try {
          const {rows} = await db.query(
            "SELECT file_name, encode(sha256(decode(split_part(source_document_text, ',', 2), 'base64')), 'hex') AS digest " +
            "FROM source_packages WHERE file_name=ANY($1::text[]) AND source_document_text LIKE 'data:%;base64,%'",
            [names]);
          assert.equal(rows.length, names.length);
          return new Map(rows.map(row => [row.file_name, row.digest]));
        } finally {await db.end();}
      }
      // Include warmups even for the 500-session run (above the roster API limit).
      async function sessionOwners() {
        const db = new Client({connectionString: url(side)});
        await db.connect();
        try {
          const {rows} = await db.query('SELECT participant_code, participant_session_id, test_run_id ' +
            'FROM test_runs JOIN participant_sessions USING (participant_session_id)');
          return rows.map(({participant_code: participantCode, participant_session_id: participantSessionId, test_run_id: testRunId}) =>
            ({participantSession: {participantCode, participantSessionId}, latestTestRun: {participantSessionId, testRunId}}));
        } finally {await db.end();}
      }
      services.push(Object.assign(api, {side, snapshot, reclaim, storedDigests, sessionOwners}));
    }
    const [cores, memory, server, architecture] = JSON.parse(docker('info', '--format',
      '[{{.NCPU}},{{.MemTotal}},{{json .ServerVersion}},{{json .Architecture}}]'));
    await run(services, {version, image: docker('inspect', '--format', '{{.Image}}', id),
      docker: {cores, memory, server, architecture}});
  } finally {
    try {
      const closed = await Promise.allSettled([...services.map(service => service.close()), control?.end()]);
      for (const outcome of closed) if (outcome.status === 'rejected') throw outcome.reason;
    } finally {
      try {if (id) docker('rm', '-f', id);}
      finally {await rm(scratch, {recursive: true, force: true});}
    }
  }
}
