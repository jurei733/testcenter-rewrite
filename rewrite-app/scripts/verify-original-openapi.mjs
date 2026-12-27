import assert from "node:assert/strict";
import { mkdtempSync, rmSync, cpSync, writeFileSync, appendFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { exportOpenApi } from "./export-original-openapi.mjs";

// Exercise the complete offline command inputs. Both tags have the same
// package.json version as a later revision with a different wire contract.
const inputs = process.argv.slice(2);
assert.equal(inputs.length, 2, "Pass the unmodified IQB 19.0.0 and 19.2.0 tag directories, in that order");
for (const [index, root] of inputs.entries()) {
  const version = index ? "19.2.0" : "19.0.0";
  const doc = exportOpenApi(root);
  assert.equal(doc.info.version, version);
  const operations = Object.values(doc.paths).flatMap(item => Object.values(item));
  assert.equal(operations.length, index ? 96 : 89);
  assert.equal(Object.hasOwn(doc.paths, "/assets"), !!index);
  assert.equal(Object.hasOwn(doc.components.schemas.session.properties, "loginMode"), false);
  const reports = doc.paths["/workspace/{ws_id}/report/response"].get;
  const filter = reports.parameters.find(param => param.name === "dataIds");
  assert.equal(filter.schema.type, "array");
  assert.equal(filter.explode, index ? false : undefined);
  const scratch = mkdtempSync(join(tmpdir(), "iqb-spec-"));
  try {
    cpSync(join(root, "docs/api"), join(scratch, "docs/api"), { recursive: true, dereference: true });
    const manifest = join(scratch, "package.json");
    writeFileSync(manifest, JSON.stringify({ version: index ? "19.0.0" : "19.2.0" }));
    assert.throws(() => exportOpenApi(scratch), /specifications differ/);
    writeFileSync(manifest, JSON.stringify({ version }));
    appendFileSync(join(scratch, "docs/api/session.spec.yml"), "\n# unexpected change\n");
    assert.throws(() => exportOpenApi(scratch), /specifications differ/);
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
  console.log(version, operations.length, "operations verified, wrong version and edited source rejected");
}
