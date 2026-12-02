import assert from 'node:assert/strict';
import { lstat, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cohortDigest, readCohortBindings, validateCohortFamily } from './ci-browser-cohort-certificates.mjs';
import { canonicalNativeInventory } from './ci-browser-inventory-preflight.mjs';
import { nativeContext, validateManifest, verifyArtifact } from './ci-browser-system.mjs';
import { successfulTapSummary, validateRejectedSourceFamily } from './measure-rejected-native-cohort.mjs';
import { qualifiedNativeCohortFixture, qualifiedNovemberCohortFixture } from './qualified-native-cohort-fixture.mjs';

const require = createRequire(import.meta.url);
const modes = ['before', 'controls', 'verify'];
const readEvidence = async (path, maximum) => {
  const stat = await lstat(path);
  assert.ok(stat.isFile() && !stat.isSymbolicLink() && stat.size <= maximum, 'Unsafe native evidence file');
  return readFile(path);
};
const readJson = async (path, maximum) => JSON.parse(await readEvidence(path, maximum));
const writeJson = (path, value) => writeFile(path, JSON.stringify(value) + '\n', { flag: 'wx' });

export async function verifyNativePngs(directory, profile) {
  const { PNG } = require('pngjs');
  const readImage = async (name, view) => {
    const bytes = await readEvidence(join(directory, name), 8 * 1024 * 1024);
    assert.ok(bytes.length > 24, 'Missing PNG header');
    assert.equal(bytes.readUInt32BE(16), view.width);
    assert.equal(bytes.readUInt32BE(20), view.height);
    const decoded = PNG.sync.read(bytes, { checkCRC: true });
    assert.equal(decoded.width, view.width);
    assert.equal(decoded.height, view.height);
    return decoded.data;
  };
  let visiblePixelHashes = 0;
  let actualWhiteFrames = 0;
  for (const view of profile.material.views) {
    for (const repeat of [0, 1]) {
      const prefix = view.name + '-' + repeat + '.png';
      assert.equal(cohortDigest(await readImage(prefix, view)), view.pixelSha256, 'PNG pixels disagree with the native Source manifest');
      visiblePixelHashes++;
      for (const suffix of ['.cleared.png', '.cleared.1.png', '.cleared.2.png']) {
        const pixels = await readImage(prefix + suffix, view);
        assert.ok(pixels.every(channel => channel === 255), 'Native repaint witness is not entirely white');
        actualWhiteFrames++;
      }
    }
  }
  assert.equal(visiblePixelHashes, 8);
  assert.equal(actualWhiteFrames, 24);
  return { visiblePixelHashes, actualWhiteFrames };
}

async function nativeChecks(evidence) {
  const node = await readJson(join(evidence, 'node-mode.json'), 4096);
  assert.equal(node.actualOwnedNodeModeCorrection, true);
  assert.equal(node.nodeVersion, process.version);
  assert.equal(node.beforeMode, 0o777);
  assert.equal(node.afterMode, 0o755);
  assert.equal(node.changed, true);
  const policy = successfulTapSummary((await readEvidence(join(evidence, 'policy.tap'), 1024 * 1024)).toString());
  const debian = successfulTapSummary((await readEvidence(join(evidence, 'native-debian.tap'), 256 * 1024)).toString());
  const audit = await readJson(join(evidence, 'audit.json'), 256 * 1024);
  assert.equal(audit.metadata.vulnerabilities.total, 0, 'Native qualification requires a zero-vulnerability locked audit');
  return {
    conclusion: 'success',
    policyTests: policy.tests,
    policySkipped: policy.skipped,
    nativeDebianTests: debian.tests,
    auditVulnerabilities: 0,
    actualOwnedNodeModeCorrection: true,
  };
}

async function qualify(root, mode) {
  assert.ok(modes.includes(mode), 'Expected before, controls or verify');
  assert.equal(process.env.GITHUB_ACTIONS, 'true');
  assert.equal(process.env.GITHUB_REF, 'refs/heads/codex/qualify-pr22-runner-inventory-20261202');
  assert.ok(process.env.RUNNER_TEMP, 'Missing owned runner evidence directory');
  const temporary = resolve(process.env.RUNNER_TEMP);
  const evidence = join(temporary, 'secure-native-lock-evidence');
  const context = await nativeContext(root);
  const bindings = await readCohortBindings(root);
  assert.equal(context.lockSha256, process.env.QUALIFIER_EXPECTED_LOCK_SHA256);
  assert.equal(context.lockSha256, bindings.lockSha256);
  const actualInventory = canonicalNativeInventory();
  if (mode === 'before') {
    await mkdir(evidence);
    await writeFile(join(evidence, 'before-inventory.tsv'), actualInventory, { flag: 'wx' });
    await writeJson(join(evidence, 'initial-context.json'), context);
    console.log(JSON.stringify({ context, beforeInventorySha256: cohortDigest(actualInventory) }));
    return;
  }
  const before = (await readEvidence(join(evidence, 'before-inventory.tsv'), 1024 * 1024)).toString();
  assert.deepEqual(await readJson(join(evidence, 'initial-context.json'), 16 * 1024), context);
  const nativeQualification = await nativeChecks(evidence);
  if (mode === 'controls') {
    assert.equal(actualInventory, before, 'Native controls changed the initial package inventory');
    console.log(JSON.stringify(nativeQualification));
    return;
  }

  const historical = await qualifiedNativeCohortFixture();
  const qualified = await qualifiedNovemberCohortFixture();
  const records = validateCohortFamily(historical.registry, qualified.registry, qualified.bindings);
  for (const [name, value] of Object.entries(qualified.bindings)) {
    if (name !== 'lockSha256') assert.equal(bindings[name], value, 'Changed immutable Source input: ' + name);
  }
  const directory = join(temporary, 'native-browser-system');
  const manifestBytes = await readEvidence(join(directory, 'manifest.json'), 3 * 1024 * 1024);
  const manifest = JSON.parse(manifestBytes);
  const policy = { format: 3, collectorSha256: bindings.collectorSha256, materialSha256: manifest.runtimeMaterial?.materialSha256 };
  validateManifest(manifest, context, before, policy);
  assert.equal(actualInventory, manifest.afterInventory, 'Actual package inventory differs from the native APT oracle');
  assert.deepEqual((await verifyArtifact(directory, context, before, undefined, policy)).manifest, manifest);
  validateRejectedSourceFamily(manifest.runtimeMaterial, [...historical.registry.records, ...records]);

  const materialDirectories = (await readdir(temporary, { withFileTypes: true }))
    .filter(entry => entry.isDirectory() && entry.name.startsWith('browser-material-'));
  assert.equal(materialDirectories.length, 1, 'Expected one owned native material capture');
  const material = join(temporary, materialDirectories[0].name);
  assert.deepEqual(await readJson(join(material, 'profile.json'), 3 * 1024 * 1024), manifest.runtimeMaterial);
  const supervision = await readJson(join(material, 'supervision.json'), 3 * 1024 * 1024);
  assert.equal(supervision.outcome, 'passed');
  assert.equal(supervision.exit.code, 0);
  const pngs = await verifyNativePngs(material, manifest.runtimeMaterial);
  const afterInventorySha256 = cohortDigest(actualInventory);
  await writeFile(join(evidence, 'after-inventory.tsv'), actualInventory, { flag: 'wx' });
  const result = {
    measurementOnly: true,
    productionAdmission: false,
    newCertificatePrepared: false,
    applicationCommit: process.env.QUALIFIER_BASE_COMMIT,
    context,
    bindings,
    sourceFamilyEqual: true,
    nativeQualification,
    nativeOracleManifestSha256: cohortDigest(manifestBytes),
    independentPNGVerification: {
      commit: context.commit, runId: context.runId, imageVersion: context.imageVersion, node: bindings.nodeVersion,
      materialSha256: policy.materialSha256, beforeInventorySha256: cohortDigest(before), afterInventorySha256,
      packages: manifest.packages.length, files: manifest.runtimeMaterial.material.files.length, ...pngs,
    },
  };
  await writeJson(join(evidence, 'measurement.json'), result);
  console.log(JSON.stringify(result));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    await qualify(process.cwd(), process.argv[2]);
  } catch (error) {
    console.error(String(error.message).slice(0, 2000));
    process.exitCode = 1;
  }
}
