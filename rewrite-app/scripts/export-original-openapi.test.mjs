import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { checkSnapshot } from "./compare-iqb-api.mjs";
import { mergeSpecs } from "./export-original-openapi.mjs";

const parts = ["components.spec.yml", `openapi: 3.0.0
info:
  title: IQB sample
  version: "%%%VERSION%%%"
components:
  schemas:
    Row:
      type: object
`];
const routes = paths => ["sample.spec.yml", JSON.stringify({ openapi: "3.0.0", paths })];
const merge = (...inputs) => mergeSpecs("19.2.0", [parts, ...inputs]);

test("Original OpenAPI preserves request and response data and builds self-contained schemas", () => {
  const operation = {
    parameters: [{ in: "header", name: "AuthToken", required: true }],
    requestBody: { content: { "application/json": { schema: { $ref: "./components.spec.yml#/components/schemas/Row" } } } },
    responses: { 201: { description: "Created" } }
  };
  const doc = merge(routes({ "/workspace": { put: operation } }));
  assert.deepEqual(doc.info, { title: "IQB sample", version: "19.2.0" });
  assert.deepEqual(doc.servers, [{ url: "/" }]);
  assert.deepEqual(doc.components.schemas.Row, { type: "object" });
  const put = doc.paths["/workspace"].put;
  assert.equal(put.requestBody.content["application/json"].schema.$ref, "#/components/schemas/Row");
  assert.deepEqual(put.responses, operation.responses);
  assert.deepEqual(put.parameters, [{ ...operation.parameters[0], schema: { type: "string" } }]);
});

test("Original OpenAPI handles the file route, optional alias, reports and detailed rows", () => {
  const details = "/workspace/{ws_id}/responses/detailed";
  const schema = { type: "array", items: { $ref: "#/components/schemas/Row" } };
  const doc = merge(routes({
    "/file/{group_token}/{+path}": { get: { parameters: [{ name: "path", in: "path", required: true, schema: { type: "string" } }] } },
    "/test/{test_id}/unit/{unit_name}": { get: {} },
    "/workspace/{ws_id}/report/log": { get: {} },
    [details]: { get: { responses: { 200: { content: { "application/json": { schema: { properties: schema } } } } } } }
  }));
  assert.equal(doc.paths["/file/{group_token}/{path}"].get.parameters[0].name, "path");
  assert.deepEqual(doc.paths[details].get.responses[200].content["application/json"].schema, {
    oneOf: [
      { type: "object", additionalProperties: schema },
      { type: "array", items: schema }
    ]
  });
  assert.equal(Object.keys(doc.paths).length, 4);
});

test("Original OpenAPI rejects unlisted operations, duplicates and nonlocal references", () => {
  for (const path of ["/metrics", "/api/v1/test", "/clear-cache", "/workspace/{ws_id}/report/unknown"]) {
    assert.throws(() => merge(routes({ [path]: { get: {} } })), /Unlisted public operation/);
  }
  const doc = routes({ "/version": { get: {} } });
  assert.throws(() => merge(doc, doc), /Duplicate operation/);
  assert.throws(() => merge(routes({ "/version": { get: { $ref: "other.yml#/components/schemas/Row" } } })),
    /Unexpected schema reference/);
});

test("Original OpenAPI CLI emits no document on a mismatched release", t => {
  const root = mkdtempSync(join(tmpdir(), "openapi-fixture-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, "docs/api"), { recursive: true });
  writeFileSync(join(root, "package.json"), JSON.stringify({ version: "19.0.0" }));
  writeFileSync(join(root, "docs/api", parts[0]), parts[1]);
  const result = spawnSync(process.execPath, [join(import.meta.dirname, "export-original-openapi.mjs"), root],
    { encoding: "utf8" });
  assert.equal(result.status, 1);
  assert.equal(result.stdout, "");
  assert.match(result.stderr, /specifications differ/);
});

test("the upstream diff accepts only the known base URL removal and optional login mode", () => {
  function spec(properties, required, example, session) {
    const media = {schema: {properties, required}, example};
    const get = {responses: {200: {content: {"application/json": media}}}};
    return {paths: {"/system/config": {get}}, components: {schemas: {session}}};
  }
  const original = spec({baseUrl: {type: "string"}}, ["baseUrl"], {baseUrl: "local"}, {properties: {}});
  const later = spec({}, [], {}, {properties: {loginMode: {type: "string", nullable: true}}});
  checkSnapshot(original, later);
  const extra = structuredClone(later);
  extra.paths["/unknown"] = {post: {}};
  assert.throws(() => checkSnapshot(original, extra), /Review additional upstream changes/);
  later.components.schemas.session.required = ["loginMode"];
  assert.throws(() => checkSnapshot(original, later));
});
