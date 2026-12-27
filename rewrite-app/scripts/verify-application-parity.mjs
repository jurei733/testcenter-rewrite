import { spawn, execFileSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { mkdir, mkdtemp, open, readFile, writeFile } from 'node:fs/promises';
import { basename, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { applicationTargets } from './application-parity-targets.mjs';
import { readExpectedSchemaVersion } from './smoke-schema-version.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const sha256 = value => createHash('sha256').update(value).digest('hex');
const readJson = async path => JSON.parse(await readFile(path, 'utf8'));
const writeJson = (path, data) => writeFile(path, JSON.stringify(data, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
const docker = 'smoke:docker:runtime';
const native = 'smoke:ui:native-monitor:built';
const tap = ['ci:static', 'test:compatibility:built', 'test:integration:sqlite:built'];

export function buildPlan(markdown, scripts, targets = applicationTargets) {
  const labels = markdown.split(/\r?\n/).flatMap(line => {
    const cells = line.split('|').map(cell => cell.trim().replace(/^\x60(.*)\x60$/, '$1'));
    return cells[0] === '' && cells[3] === 'v1 parity' ? [cells[1]] : [];
  });
  if (!labels.length || labels.length !== targets.length) throw Error('Target count differs from the v1 parity matrix.');
  const suites = new Map();
  const rows = targets.map(([id, label, ...checks], index) => {
    if (id !== 'P' + String(index + 1).padStart(3, '0') || label !== labels[index] || !checks.length) {
      throw Error('Missing, reordered or unchecked matrix row ' + (index + 1));
    }
    const seen = new Set();
    const references = checks.map(([command, name, source]) => {
      if (!Object.hasOwn(scripts, command) || !(tap.includes(command) || command === docker ||
          /^smoke:ui:[\w-]+:built$/.test(command))) throw Error('Unknown suite for ' + id);
      if (typeof name !== 'string' || name.trim() !== name || !name || /[\r\n]/.test(name) ||
          (source !== undefined && (command !== native || !['systemCheck', 'background'].includes(source)))) {
        throw Error('Invalid marker for ' + id);
      }
      const key = sha256(JSON.stringify([command, name, source])).slice(0, 16);
      if (seen.has(key)) throw Error('Duplicate marker for ' + id);
      seen.add(key);
      if (!suites.has(command)) suites.set(command, new Map());
      suites.get(command).set(key, { key, name, source });
      return key;
    });
    return { id, label, checks: references };
  });
  return { rows, suites: [...tap, ...[...suites.keys()].filter(k => k.startsWith('smoke:ui:')).sort(), docker]
    .filter(command => suites.has(command)).map(command => ({ command, checks: [...suites.get(command).values()] })) };
}

// The pinned Node runner writes one plan and summary per process. ci:static
// runs the three test:unit:built groups and the separate frontend suite.
// An earlier process's pass count cannot certify a later, truncated report.
function passedTapCases(command, lines) {
  const expected = command === 'ci:static' ? 4 : 1;
  const names = new Set();
  const invalid = () => { throw Error('Incomplete TAP run for ' + command); };
  let reports = 0;
  let current;
  for (const [index, line] of lines.entries()) {
    if (line === 'TAP version 13') {
      if (current) invalid();
      current = { topLevel: 0, total: 0 };
      continue;
    }
    if (/^\s*(?:not ok \d+ |Bail out!)|^# (?:fail|cancelled|skipped|todo) [1-9]/.test(line)) invalid();
    const pass = /^(\s*)ok (\d+) - (.+)$/.exec(line);
    if (pass) {
      if (!current || / # (?:SKIP|TODO)\b/i.test(pass[3])) invalid();
      if (!pass[1]) {
        current.topLevel++;
        if (Number(pass[2]) !== current.topLevel) invalid();
      }
      current.total++;
      names.add(pass[3]);
      continue;
    }
    const plan = /^1\.\.(\d+)$/.exec(line);
    if (!plan) continue;
    if (!current || !current.topLevel || current.topLevel !== Number(plan[1])) invalid();
    const summary = lines.slice(index + 1, index + 9).join('\n');
    const counts = /^# tests ([1-9]\d*)\n# suites (\d+)\n# pass (\d+)\n# fail 0\n# cancelled 0\n# skipped 0\n# todo 0\n# duration_ms \d+(?:\.\d+)?$/.exec(summary);
    if (!counts || counts[1] !== counts[3] || Number(counts[1]) + Number(counts[2]) !== current.total) invalid();
    reports++;
    current = undefined;
  }
  if (current || reports !== expected) invalid();
  return names;
}

// Match actual TAP passes, complete browser markers and the native check's
// structured result. Source strings, aggregate counts and skipped tests do not qualify.
export function checkOutput(suite, { status, log, systemCheck }, build) {
  if (status !== 0) throw Error(suite.command + ' did not exit successfully.');
  const lines = log.split(/\r?\n/);
  const passed = tap.includes(suite.command) ? passedTapCases(suite.command, lines) : new Set(lines);
  const background = suite.checks.some(c => c.source === 'background')
    ? passedTapCases(suite.command, lines) : new Set();
  const checks = systemCheck?.success === true && Array.isArray(systemCheck.checks) ? new Set(systemCheck.checks) : new Set();
  const missing = suite.checks.filter(({ name, source }) => {
    if (source === 'systemCheck') return !checks.has(name);
    if (source === 'background') return !background.has(name);
    if (suite.command === docker) name = name.replace('{commit}', build.commit).replace('{schema}', build.schema);
    return !passed.has(name);
  });
  if (missing.length) throw Error(suite.command + ' missing ' + missing.map(row => row.name).join(' | '));
  return suite.checks.map(row => row.key);
}

const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();

function assertCheckout(commit) {
  if (git('rev-parse', 'HEAD') !== commit || git('status', '--porcelain', '--', '.', '../rewrite-feature-matrix.md')) {
    throw Error('Use a clean checkout of the recorded revision. Write evidence outside the source tree.');
  }
}

async function observe(suite, directory, build) {
  const slug = suite.command.replaceAll(':', '-');
  const folder = await mkdtemp(join(directory, slug + '-'));
  const started = Date.now();
  const env = {
    ...process.env, CI: 'true', UI_SMOKE_HEADFUL: 'false',
    UI_SMOKE_ARTIFACT_DIR: join(folder, 'browser')
  };
  delete env.FIRST_SLICE_POSTGRES_URL;
  // Each browser job selects its own profile. A shell pinned to the older
  // deployment must not silently run the ordinary 127-field suite as 19.0.
  delete env.FIRST_SLICE_ORIGINAL_UI_VERSION;
  if (suite.command === docker) {
    const tag = 'tc-parity-' + randomUUID();
    Object.assign(env, {
      APP_BUILD_SHA: build.commit, APP_BUILD_TIMESTAMP: git('show', '-s', '--format=%cI', build.commit),
      DOCKER_IMAGE_TAG: tag + ':local', DOCKER_SMOKE_CONTAINER_NAME: tag
    });
  }
  const output = await open(join(folder, 'output.log'), 'wx', 0o600);
  let status;
  try {
    status = await new Promise((done, reject) => {
      const child = spawn('npm', ['run', suite.command], { cwd: root, env, stdio: ['ignore', output.fd, output.fd] });
      child.once('error', reject);
      child.once('close', done);
    });
  } finally {
    await output.close();
  }
  assertCheckout(build.commit);
  const record = { commit: build.commit, command: suite.command, status, elapsedMs: Date.now() - started,
    startedAt: new Date(started).toISOString(), folder: basename(folder) };
  await writeJson(join(folder, 'attempt.json'), record);
  const evidence = await readObservation(suite, directory, build, record);
  await writeJson(join(directory, slug + '.json'), { ...record, digest: evidence.digest });
  return evidence;
}

export async function readObservation(suite, directory, build, record) {
  const prefix = suite.command.replaceAll(':', '-') + '-';
  if (record.commit !== build.commit || record.command !== suite.command || typeof record.folder !== 'string' ||
      !record.folder.startsWith(prefix) || !/^[\w-]+$/.test(record.folder)) throw Error('Mismatched evidence for ' + suite.command);
  const folder = join(directory, record.folder);
  const attempt = await readJson(join(folder, 'attempt.json'));
  const fields = ['commit','command','folder','status','startedAt','elapsedMs'];
  if (fields.some(field => attempt?.[field] !== record[field]) ||
      !Number.isSafeInteger(record.elapsedMs) || record.elapsedMs <= 0 ||
      !Number.isFinite(Date.parse(record.startedAt)) || new Date(record.startedAt).toISOString() !== record.startedAt) {
    throw Error('Mismatched attempt for ' + suite.command);
  }
  const log = await readFile(join(folder, 'output.log'), 'utf8');
  const rawChecks = suite.checks.some(c => c.source === 'systemCheck') && record.status === 0
    ? await readFile(join(folder, 'browser', 'native-system-check', 'result.json'), 'utf8') : '';
  const digest = sha256(JSON.stringify([log, rawChecks]));
  if ('digest' in record && digest !== record.digest) throw Error('Evidence changed for ' + suite.command);
  const checks = checkOutput(suite, { status: record.status, log, systemCheck: rawChecks && JSON.parse(rawChecks) }, build);
  return { command: suite.command, digest, startedAt: record.startedAt, elapsedMs: record.elapsedMs, checks };
}

async function main([action, destination, ...extra]) {
  const markdown = await readFile(join(root, '../rewrite-feature-matrix.md'), 'utf8');
  const plan = buildPlan(markdown, (await readJson(join(root, 'package.json'))).scripts);
  if (action === 'plan' && !destination) {
    console.log(JSON.stringify(plan, null, 2));
    return;
  }
  if (!['run', 'resume', 'report'].includes(action) || !destination || extra.length) {
    throw Error('Use plan, run <new-directory>, resume <directory> or report <directory>.');
  }
  const directory = resolve(destination);
  const build = { commit: git('rev-parse', 'HEAD'), plan: sha256(JSON.stringify(plan)),
    schema: await readExpectedSchemaVersion(new URL('../packages/sqlite-store/src/index.ts', import.meta.url)) };
  assertCheckout(build.commit);
  if (action === 'run') {
    await mkdir(directory, { mode: 0o700 });
    await writeJson(join(directory, 'build.json'), build);
  } else {
    const saved = await readJson(join(directory, 'build.json'));
    if (Object.entries(build).some(([field, value]) => saved[field] !== value)) {
      throw Error('Evidence belongs to a different commit, schema or plan.');
    }
  }
  const results = [];
  for (const suite of plan.suites) {
    const file = join(directory, suite.command.replaceAll(':', '-') + '.json');
    const receipt = await readJson(file).catch(error => {
      if (error.code !== 'ENOENT' || action === 'report') throw error;
      return null;
    });
    console.error((receipt ? 'Checking ' : 'Running ') + suite.command);
    if (receipt && !receipt.digest) throw Error('Incomplete receipt for ' + suite.command);
    results.push(receipt ? await readObservation(suite, directory, build, receipt) : await observe(suite, directory, build));
  }
  assertCheckout(build.commit);
  const observed = new Set(results.flatMap(result => result.checks));
  const rows = plan.rows.map(row => ({ ...row, verified: row.checks.every(key => observed.has(key)) }));
  if (rows.some(row => !row.verified)) throw Error('The evidence does not cover every v1 parity target.');
  const report = { build, scope: 'Rewrite regression checks. Independent IQB comparisons and acceptance are separate.',
    commands: results.map((result, index) => ({ ...result, checks: plan.suites[index].checks })), rows };
  if (action === 'report') {
    console.log(JSON.stringify(report, null, 2));
  } else {
    console.log(rows.length + ' targets, ' + observed.size + ' distinct checks, ' + results.length + ' suites passed.');
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
