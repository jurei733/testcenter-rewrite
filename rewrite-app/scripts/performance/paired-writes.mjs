// Isolate the native response PUT from the player's intentional save delay.
// Run with two already-built, clean rewrite-app directories on an idle host.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdir, writeFile, appendFile} from 'node:fs/promises';
import {join, resolve} from 'node:path';
import {parseArgs} from 'node:util';
import {cpus, arch, release} from 'node:os';
import {driverDigest, identity, withLab} from './lab.mjs';
import {catalog, openWorkspace, participant, request, samples, upload, verifyFiles, verifySaved} from './fixture.mjs';
import {measure} from './scenarios.mjs';
import {order, summarize} from './analysis.mjs';

const {values} = parseArgs({options: Object.fromEntries(
  ['reference', 'candidate', 'iqb', 'out', 'pairs', 'size'].map(key => [key, {type: 'string'}]))});
const roots = {reference: resolve(values.reference), candidate: resolve(values.candidate)};
const builds = async () => ({reference: await identity(roots.reference), candidate: await identity(roots.candidate)});
const out = resolve(values.out);
const count = Number(values.pairs ?? 50);
const size = Number(values.size ?? 11);
assert.ok(Number.isInteger(count) && count > 0 && count <= 200 && [11, 141].includes(size));
const {sets, codes, reference} = await samples(values.iqb, 100);
const selected = sets.slice(0, size === 11 ? 1 : 2);
const inputs = {builds: await builds(), driver: await driverDigest(), count, size, reference,
  archives: selected.map(set => set.sha256), runtime: {cpu: cpus()[0].model, arch: arch(), os: release(), node: process.version}};
await mkdir(out, {mode: 0o700});
const save = (name, data) => writeFile(join(out, name + '.json'), JSON.stringify(data, null, 2) + '\n', {flag: 'wx'});
await save('inputs', inputs);
const key = size + '/write-2';
const records = [];
const actors = codes.slice(0, 2);
const name = 'UNIT.SAMPLE';
const value = (code, index) => 'Antwort ' + code + ' ' + String(index + 2).padStart(3, '0');

async function prepare(api) {
  const workspace = await openWorkspace(api);
  for (const set of selected) await upload(api, workspace, set);
  const files = await verifyFiles(api, workspace, selected, await catalog(api, workspace));
  const people = [];
  for (const code of actors) {
    const {token, test} = await participant(api, code);
    const unit = test + '/unit/' + name;
    await request(api, 'GET', test, token);
    await request(api, 'GET', unit, token);
    await request(api, 'PATCH', test + '/state', token, [
      {key: 'CURRENT_UNIT_ID', content: name, timeStamp: 1800000000000}]);
    await request(api, 'PATCH', unit + '/state', token, {originalUnitId: name,
      newState: [{key: 'PLAYER', content: 'RUNNING', timeStamp: 1800000000001}]});
    people.push({code, token, unit});
  }
  await api.reclaim();
  return {api, people, workspace, files};
}

async function pairSide({api, people}, index, deliveries) {
  const jobs = people.map(({code, token, unit}, i) => {
    const field = {id: 'required-text-field', value: value(code, index), status: 'VALUE_CHANGED'};
    const dataParts = {answers: JSON.stringify([field])};
    const body = {originalUnitId: name, dataParts, responseType: 'iqb-standard@1.0', timeStamp: 1800000000100 + index};
    const headers = {'X-Native-Delivery-Id': deliveries[i]};
    return async () => {
      const start = performance.now();
      await request(api, 'PUT', unit + '/response', token, body, 201, undefined, headers);
      return {putMs: performance.now() - start};
    };
  });
  const {metrics, result: timings} = await measure(api, () => Promise.all(jobs.map(send => send())));
  assert.ok(metrics.calls > 0 && metrics.sqlExecMs > 0);
  metrics.putMs = Math.max(...timings.map(row => row.putMs));
  for (const {code, token, unit} of people) {
    const saved = (await request(api, 'GET', unit, token)).json();
    assert.deepEqual(JSON.parse(saved.dataParts.answers),
      [{id: 'required-text-field', value: value(code, index), status: 'VALUE_CHANGED'}]);
  }
  return {metrics, timings};
}

await withLab(roots, async (apis, database) => {
  await save('postgres', database);
  const sides = [await prepare(apis[0]), await prepare(apis[1])];
  assert.deepEqual(sides[0].files, sides[1].files);
  for (let index = -2; index < count; index++) {
    const sequence = order(index);
    const row = {key, index, sequence, sides: []};
    const deliveries = actors.map(() => randomUUID());
    for (const side of sequence) row.sides[side] = await pairSide(sides[side], index, deliveries);
    records.push(row);
    await appendFile(join(out, 'pairs.jsonl'), JSON.stringify(row) + '\n');
    if ((index + 1) % 10 === 0) console.log(key, index + 1);
  }
  const checks = [];
  for (const {api, workspace, people} of sides) {
    for (const {token} of people) await request(api, 'DELETE', '/session', token, undefined, 205);
    const expected = new Map(actors.map(code => [code, value(code, count - 1)]));
    checks.push(await verifySaved(api, workspace, expected));
  }
  await save('checks', checks);
});
assert.equal(await driverDigest(), inputs.driver);
assert.deepEqual(await builds(), inputs.builds);
await save('summary', summarize(records, {[key]: count}));

