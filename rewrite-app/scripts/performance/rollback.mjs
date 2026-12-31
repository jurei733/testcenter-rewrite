import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {parseArgs} from 'node:util';
import {identity, withDisk, withLab} from './lab.mjs';
import {catalog, openWorkspace, request, samples, upload, verifyFiles, verifySaved} from './fixture.mjs';
import {httpSession} from './scenarios.mjs';
import {versionedExport} from './versioned-export.mjs';

const {values} = parseArgs({options: {reference: {type: 'string'}, candidate: {type: 'string'}, iqb: {type: 'string'}}});
const roots = {candidate: resolve(values.candidate), reference: resolve(values.reference)};
const builds = async () => ({reference: await identity(roots.reference), candidate: await identity(roots.candidate)});
const inputs = await builds();
const {sets: [set], reference} = await samples(values.iqb, 100);
console.log(JSON.stringify({reference, archive: set.sha256, builds: inputs}));

async function reopen(api, store) {
  const workspace = await openWorkspace(api);
  const report = await upload(api, workspace, set);
  const files = async () => verifyFiles(api, workspace, [set], await catalog(api, workspace));
  const initial = await files();
  const expected = new Map();
  async function write(code) {
    const {value} = await httpSession(api, code);
    expected.set(code, value);
  }
  async function verify() {
    const answers = await verifySaved(api, workspace, expected);
    assert.deepEqual(answers, {confirmed: expected.size, rows: expected.size});
    const download = await versionedExport(api, expected);
    const {digest} = await download('GET');
    assert.equal((await download('POST')).digest, digest);
    return {answers, digest};
  }
  async function switchTo(build, before) {
    await api.switchTo(build);
    // A real sign-in after restart avoids assuming tokens survive a rollout.
    const {token} = (await request(api, 'PUT', '/session/admin', null, {name: 'super', password: api.password})).json();
    workspace.token = token;
    assert.deepEqual(await files(), initial);
    assert.deepEqual(await verify(), before);
  }
  await write('100');
  const candidate = await verify();
  await switchTo(roots.reference, candidate);
  await write('101');
  const reference = await verify();
  await switchTo(roots.candidate, reference);
  console.log(JSON.stringify({store, imported: initial.length, entries: Object.keys(report).length,
    candidate, reference, roundTrip: true}));
}

for (const store of ['sqlite', 'file']) await withDisk(roots.candidate, store, api => reopen(api, store));
await withLab(roots, async ([, candidate]) => reopen(candidate, 'postgres'));
assert.deepEqual(await builds(), inputs);
