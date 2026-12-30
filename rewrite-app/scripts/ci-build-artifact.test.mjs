import { fileDigests, serverModulePaths } from "./server-module-digests.mjs";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { buildArtifact, buildRoots, validateArchivePaths, validateManifest } from "./ci-build-artifact.mjs";

const commit = "a".repeat(40);
const expected = { commit, lockSha256: "b".repeat(64), nodeMajor: "22", platform: "linux", arch: "x64" };
for (const field of Object.keys(expected)) test(`a different ${field} cannot reuse a CI build`, () => {
  assert.throws(() => validateManifest({ version: 1, archiveSha256: "c".repeat(64), ...expected, [field]: "other" }, expected), new RegExp(field));
});
for (const path of ["../outside", "/tmp/outside", "dist/../../outside", "dist\\outside", "node_modules/file", ".data/participants", "packages/domain/src/file"]) {
  test(`CI archive rejects the undeclared or escaping path ${path}`, () => assert.throws(() => validateArchivePaths([path])));
}
test("CI archive accepts only declared build/schema roots and descendants", () => validateArchivePaths(buildRoots.flatMap(root => [root, root + "/nested/file.js"])));
const fixture = async action => {
  const directory = await mkdtemp(join(tmpdir(), "owned-ci-build-")), root = join(directory, "checkout"), archive = join(directory, "artifact");
  try {
    for (const path of buildRoots) await mkdir(join(root, path), { recursive: true });
    await writeFile(join(root, "package-lock.json"), '{"lockfileVersion":3}');
    await writeFile(join(root, "dist", "owned.js"), "export const owned = true;");
    await buildArtifact("pack", root, archive, commit);
    await action({ root, archive });
  } finally { await rm(directory, { recursive: true, force: true }); }
};
test("an actual archive roundtrip restores the exact compiled bytes", () => fixture(async ({ root, archive }) => {
  await rm(join(root, "dist"), { recursive: true });
  await buildArtifact("restore", root, archive, commit);
  assert.equal(await readFile(join(root, "dist", "owned.js"), "utf8"), "export const owned = true;");
}));
test("a stale commit cannot restore otherwise valid compiled bytes", () => fixture(async ({ root, archive }) => {
  await assert.rejects(buildArtifact("restore", root, archive, "d".repeat(40)), /commit mismatch/);
}));
test("a changed lockfile cannot restore compiled bytes", () => fixture(async ({ root, archive }) => {
  await writeFile(join(root, "package-lock.json"), '{"lockfileVersion":2}');
  await assert.rejects(buildArtifact("restore", root, archive, commit), /lockSha256 mismatch/);
}));
test("a corrupted archive fails before extraction", () => fixture(async ({ root, archive }) => {
  await writeFile(join(archive, "build.tar.gz"), "damaged bytes");
  await assert.rejects(buildArtifact("restore", root, archive, commit), /digest mismatch/);
}));
test("a checkout symlink cannot redirect build extraction outside the checkout", () => fixture(async ({ root, archive }) => {
  await rm(join(root, "dist"), { recursive: true });
  await symlink(archive, join(root, "dist"));
  await assert.rejects(buildArtifact("restore", root, archive, commit), /Unsafe CI build destination/);
}));
test("a build containing a symlink cannot be restored", () => fixture(async ({ root, archive }) => {
  await symlink("../package-lock.json", join(root, "dist", "outside"));
  await buildArtifact("pack", root, archive, commit);
  await assert.rejects(buildArtifact("restore", root, archive, commit), /link or special file/);
}));

test("server smoke evidence follows nested route files and both compiled copies of shared rows", async t => {
  const app = await mkdtemp(join(tmpdir(), "smoke-evidence-"));
  t.after(() => rm(app, { recursive: true, force: true }));
  const files = [
    "scripts/server-module-digests.mjs",
    "apps/api/src/http/monitor.ts",
    "apps/api/dist/apps/api/src/http/monitor.js",
    "packages/store-shared/src/roster.ts",
    "packages/sqlite-store/dist/packages/store-shared/src/roster.js",
    "packages/postgres-store/dist/packages/store-shared/src/roster.js"
  ];
  for (const file of [...files, "apps/api/src/http/monitor.test.ts", "apps/api/src/integration/check.ts"]) {
    await mkdir(dirname(join(app, file)), { recursive: true });
    await writeFile(join(app, file), file);
  }
  const inputs = await serverModulePaths(app, ["apps/api", "packages/store-shared"]);
  assert.deepEqual(inputs, files);
  const original = await fileDigests(app, inputs);
  assert.deepEqual(Object.keys(original), files);
  const compiled = files.at(-1);
  await writeFile(join(app, compiled), "changed");
  assert.notEqual((await fileDigests(app, inputs))[compiled], original[compiled]);
  await rm(join(app, compiled));
  await assert.rejects(fileDigests(app, inputs), { code: "ENOENT" });
});
