import assert from 'node:assert/strict';
import {appendFile, mkdir, writeFile} from 'node:fs/promises';
import {arch, cpus, platform, release, totalmem} from 'node:os';
import {join, resolve} from 'node:path';
import {parseArgs} from 'node:util';
import {chromium} from 'playwright';
import {driverDigest, identity, withLab} from './lab.mjs';
import {catalog, openWorkspace, retire, samples, upload, verifyBooklets, verifyFiles, verifySaved} from './fixture.mjs';
import {browserMonitor, exportReport, measure, monitorSession, sessions} from './scenarios.mjs';
import {versionedExport} from './versioned-export.mjs';
import {order, summarize} from './analysis.mjs';

const {values} = parseArgs({options: {'stored-bytes': {type: 'boolean'}, ...Object.fromEntries(
  ['reference', 'candidate', 'iqb', 'out', 'size', 'http', 'web', 'imports', 'groups', 'reports', 'group', 'monitor-web']
    .map(key => [key, {type: 'string'}]))}});
assert.ok(values.reference && values.candidate && values.iqb && values.out,
  'Specify --reference and --candidate (built rewrite-app directories), --iqb (19.2.0 checkout) and fresh --out');
const roots = {reference: resolve(values.reference), candidate: resolve(values.candidate)};
const output = resolve(values.out);
const sizes = values.size ? [Number(values.size)] : [11, 141];
assert.ok(sizes.every(size => [11, 141].includes(size)));
const counts = {http: 24, web: 12, imports: 6, groups: 3, reports: 12};
for (const key of Object.keys(counts)) {
  const n = Number(values[key] ?? counts[key]);
  assert.ok(Number.isInteger(n) && n >= 0 && n <= 500, key);
  counts[key] = n;
}
const monitorWeb = Number(values['monitor-web'] ?? Math.min(counts.web, counts.reports));
assert.ok(Number.isInteger(monitorWeb) && monitorWeb >= 0 && monitorWeb <= 500);
assert.ok(!monitorWeb || counts.http, 'Monitor rendering requires an HTTP sample');
counts.monitorWeb = monitorWeb;
assert.ok(counts.http || counts.imports || counts.web || counts.groups);
assert.ok(!counts.reports || counts.http, 'Exports require deterministic HTTP participants');
const groups = ['http-1', 'http-2', 'http-4', 'http-8', 'browser-1', 'browser-2', 'browser-4']
  .filter(name => !values.group || name === values.group);
assert.ok(groups.length && (!values.group || counts.groups), 'Unknown or disabled parallel group');
const width = name => Number(name.split('-')[1]);
const capacity = counts.http + counts.web + 4 +
  (counts.groups ? (counts.groups + 2) * groups.reduce((n, name) => n + width(name), 0) : 0);
const {sets, codes, reference} = await samples(values.iqb, capacity);
const builds = async () => ({reference: await identity(roots.reference), candidate: await identity(roots.candidate)});
const repeatedBytes = values['stored-bytes'] ? 'stored' : 'download';
const inputs = {repeatedBytes, driver: await driverDigest(), builds: await builds(), counts, sizes, groups, reference, archives: sets.map(set => set.sha256),
  runtime: {node: process.version, os: platform(), release: release(), memory: totalmem(),
    architecture: arch(), cpu: cpus()[0].model, cores: cpus().length}};
await mkdir(output, {mode: 0o700});
const save = (name, data) => writeFile(join(output, name + '.json'), JSON.stringify(data, null, 2) + '\n', {flag: 'wx'});
await save('inputs', inputs);
const plan = {}, records = [], checks = [];
for (const size of sizes) {
  await withLab(roots, async (apis, database) => {
    await save('postgres-' + size, database);
    async function pairs(name, count, operation, prepare = () => {}) {
      if (!count) return;
      const key = size + '/' + name;
      plan[key] = count;
      for (let index = name === 'import' ? -1 : -2; index < count; index++) {
        const sides = [], sequence = order(index);
        const data = prepare();
        for (const side of sequence) sides[side] = await operation(apis[side], data, index);
        for (const field of ['digest', 'answers', 'count']) assert.deepEqual(sides[1][field], sides[0][field], key + ' ' + field);
        if (name === 'monitor') {
          const [left, right] = sides.map(side => side.snapshot);
          for (const [actor, row] of left) assert.deepEqual(right.get(actor), row, 'Monitor mismatch for ' + actor);
          for (const side of sides) delete side.snapshot;
        }
        const row = {key, index, sequence, sides};
        records.push(row);
        await appendFile(join(output, 'pairs.jsonl'), JSON.stringify(row) + '\n');
        console.log(key, index, ...sides.map(side => side.metrics.ms.toFixed(2)));
      }
    }
    const selected = sets.slice(0, size === 11 ? 1 : 2);
    const names = selected.flatMap(set => set.entries.map(entry => entry.type + '/' + entry.name));
    async function load(api, repeated = false) {
      const workspace = await openWorkspace(api);
      if (size === 141) await upload(api, workspace, sets[0]);
      const {metrics, result} = await measure(api, async () => {
        const start = performance.now();
        const report = await upload(api, workspace, selected.at(-1));
        const ready = performance.now();
        const list = await catalog(api, workspace);
        return {report, list, uploadMs: ready - start, catalogMs: performance.now() - ready};
      });
      const stored = repeated && repeatedBytes === 'stored' ? await api.storedDigests(names) : undefined;
      const files = await verifyFiles(api, workspace, selected, result.list, stored);
      return {metrics: {...metrics, uploadMs: result.uploadMs, catalogMs: result.catalogMs},
        workspace, files, report: result.report};
    }
    const left = await load(apis[0]);
    const right = await load(apis[1]);
    assert.deepEqual(left.report, right.report);
    assert.deepEqual(left.files, right.files);
    const spaces = new Map([[apis[0], left.workspace], [apis[1], right.workspace]]);
    const expected = new Map();
    let offset = 0;
    const run = (name, count, concurrency, browser) => pairs(name, count, async (api, ids) => {
      const result = await sessions(api, ids, browser);
      if (api === apis[0]) for (const [code, answer] of result.answers) expected.set(code, answer);
      return result;
    }, () => {
      const ids = codes.slice(offset, offset + concurrency);
      offset += concurrency;
      assert.equal(ids.length, concurrency);
      return ids;
    });
    await run('http', counts.http, 1);
    for (const [format, accept] of [['json', 'application/json'], ['csv', 'text/csv']]) {
      for (const overview of [false, true]) {
        await pairs(format + (overview ? '-after-overview' : ''), counts.reports,
          api => exportReport(api, spaces.get(api), expected, overview, accept));
      }
    }
    if (counts.reports) {
      const downloads = new Map();
      for (const api of apis) downloads.set(api, await versionedExport(api, expected));
      for (const method of ['GET', 'POST']) {
        await pairs('v1-' + method.toLowerCase(), counts.reports, api => downloads.get(api)(method));
      }
    }
    if (counts.web || counts.groups || counts.monitorWeb) {
      const browser = await chromium.launch();
      try {
        await save('browser-' + size, {version: browser.version()});
        await run('browser', counts.web, 1, browser);
        if (counts.groups) {
          for (const name of groups) {
            await run(name, counts.groups, width(name), name.startsWith('browser') ? browser : undefined);
          }
        }
        await pairs('monitor-web', counts.monitorWeb, api => browserMonitor(api, browser));
      } finally {await browser.close();}
    }
    if (counts.reports) {
      const monitors = new Map();
      for (const api of apis) monitors.set(api, await monitorSession(api));
      await pairs('monitor', counts.reports, api => monitors.get(api)());
    }
    for (const api of apis) {
      const workspace = spaces.get(api);
      const answers = expected.size ? await verifySaved(api, workspace, expected) : {};
      checks.push({side: api.side, size, verifiedFiles: size, ...answers});
      await retire(api, workspace);
    }
    await pairs('import', counts.imports, async api => {
      const {workspace, files, report, metrics} = await load(api, true);
      const digest = await verifyBooklets(api, workspace);
      await retire(api, workspace);
      assert.deepEqual(files, left.files);
      assert.deepEqual(report, left.report);
      return {metrics, digest, count: files.length};
    });
  });
}
assert.equal(await driverDigest(), inputs.driver, 'Driver changed during measurement');
assert.deepEqual(await builds(), inputs.builds, 'Build changed during measurement');
await save('checks', checks);
const summary = summarize(records, plan);
await save('summary', summary);
const review = [];
for (const [key, {values}] of Object.entries(summary)) {
  for (const [metric, result] of Object.entries(values)) {
    if (!result.median) continue;
    for (const measure of ['median', 'p90']) {
      const {verdict} = result[measure];
      if (verdict !== 'within-resolution') review.push({key, metric, measure, verdict});
    }
  }
}
await save('review', review);
console.log('Measurements requiring follow-up:', review.length);
if (review.length && process.env.REQUIRE_PERFORMANCE_EVIDENCE === 'true') process.exitCode = 1;
