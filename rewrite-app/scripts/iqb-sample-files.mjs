// Read the release's workspace mapping as data, never as executable PHP.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readdir, readFile} from 'node:fs/promises';
import {join, relative, resolve} from 'node:path';

// The two original servers created their standard report files at
// different times. Both the CSV and JSON exports include that file time.
const sources = {
  '19.0.0': {
    'commit': 'c35cff81383949b4664e0fdffa3ba1154d144d9d',
    'digest': 'a7d990106e520246119ef430e10e1939371a0c642ed525db99f1166c87fb217c',
    'count': 132,
    'modifiedAt': '2026-12-26T08:02:56.000Z',
    'csv': '94800d72716990ac18d56eb7afeb280b4ac8684961be5db74fddbe768eef5d84',
    'json': 'd1509e086faf2e33e288fe79cf06faa00699c04224f6311e55ca78222dd22457'
  },
  '19.2.0': {
    'commit': '1f3a866639a9d6cf0d52a767c85892692e546f4a',
    'digest': 'ecf42878aec42fa9b4f9ce71fe4f8b12ef8ef43b72c7a7764352420b8ad3e4bd',
    'count': 156,
    'modifiedAt': '2026-12-26T08:03:03.000Z',
    'csv': '5f940281db2409f8ead238787b062240b9a14c3605adf89f9f67f67b175c6cba',
    'json': '46498e3c6694fb6a9cad3c813fa64853419621a56788e5d6509baebf05a62917'
  }
};
const initializer = 'backend/src/workspace/WorkspaceInitializer.class.php';
export const sha256 = value => createHash('sha256').update(value).digest('hex');

export function partitionSamples(mapping, files) {
  const remaining = new Map(files);
  const names = new Set();
  const bundles = new Map();
  let report;
  for (const [, set, body] of mapping.matchAll(/^    "([^"]+)" => \[([\s\S]*?)^    \]/gm)) {
    assert.ok(!bundles.has(set), 'Repeated workspace preset');
    const entries = [];
    bundles.set(set, entries);
    for (const [, path, target] of body.matchAll(/"([^"]+)" => "([^"]+)"/g)) {
      const bytes = remaining.get(path);
      assert.ok(bytes && remaining.delete(path), 'Unknown or repeated sample ' + path);
      if (target === 'SysCheck/reports/SAMPLE_SYSCHECK-REPORT.JSON') {
        assert.ok(!report && set === 'default', 'Unexpected report');
        report = JSON.parse(bytes.toString('utf8'));
        continue;
      }
      const [, type, name] = /^([^/]+)\/([^/]+)$/.exec(target) ?? [];
      assert.ok(name && !names.has(name), 'Invalid or duplicate workspace file ' + target);
      names.add(name);
      entries.push({name, type, bytes});
    }
  }
  assert.deepEqual([...bundles.keys()], ['default', 'system-test']);
  assert.ok(report, 'Missing sample report');
  const aspect = [];
  for (const [path, bytes] of remaining) {
    const name = /^sampledata\/aspect\/([^/]+)$/.exec(path)?.[1];
    assert.ok(name, 'Unmapped sample ' + path);
    aspect.push({name, bytes});
  }
  return {bundles, aspect, report};
}

export async function collectSamples(version, checkout) {
  if (!Object.hasOwn(sources, version)) throw Error('Expected IQB release 19.0.0 or 19.2.0');
  if (!checkout) throw Error('Expected an IQB source directory');
  const reference = sources[version];
  const root = resolve(checkout);
  const entries = await readdir(join(root, 'sampledata'), {recursive: true, withFileTypes: true});
  const paths = [initializer];
  for (const file of entries) {
    if (file.isDirectory()) continue;
    assert.ok(file.isFile(), 'Expected regular sample files');
    paths.push(relative(root, join(file.parentPath, file.name)).replaceAll('\\', '/'));
  }
  assert.equal(paths.length - 1, reference.count, 'Unexpected number of sample files');
  const files = new Map();
  for (const path of paths.sort()) files.set(path, await readFile(join(root, path)));
  const digest = sha256(Array.from(files, ([path, bytes]) => sha256(bytes) + '  ' + path + '\n').join(''));
  assert.equal(digest, reference.digest, 'IQB workspace mapping or sample files changed');
  const mapping = files.get(initializer).toString('utf8');
  files.delete(initializer);
  const result = partitionSamples(mapping, files);
  assert.equal(result.bundles.get('default').length, 11);
  assert.equal(result.aspect.length, 14);
  return {...result, reference};
}
