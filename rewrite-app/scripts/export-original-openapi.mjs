import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { parse } from "yaml";
import { originalRouteList } from "../apps/api/dist/apps/api/src/original-route-list.js";

// SHA-256 of sorted [filename, LF-normalised YAML] pairs, encoded as JSON.
// This is an offline build tool. It never loads a module or fetches a reference from the checkout.
// Upstream keeps package.json at the release version after a tag. Pin complete
// sets separately so files from two revisions cannot be mixed in one export.
const releases = new Map([
  ["19.0.0", { operations: 89, digests: [
    "673f53273f8353a86ea10882472c77ae5fdd9f9f179b172e0b19a4f407398dbb", // 19.0.0
    "cf77d244bb23243a96c85342e1a63e11b1ebdefdf95f2f63b5c9c1a68726825b"  // eedae418
  ] }],
  ["19.2.0", { operations: 96, digests: [
    "02c7744294b8a7446c81a9c66f3c5248646fa05b2ad7273030160db932008102", // 19.2.0
    "6dc1eaf377d269af8a8291b1be8a48dcc5e55b97777b779bdb597c2fec52e5e2"  // b6a9777c
  ] }]
]);

const shape = route => route.replace(/\{[^}]+\}/gu, "{}");
export function originalOperationShapes(route) {
  if (route === "[GET] /workspace/{ws_id}/report/{type}") {
    return ["log", "response", "review", "sys-check"].map(type => shape(route.replace("{type}", type)));
  }
  if (route === "[GET] /file/{group_token}/ws_{ws_id}/{path:.*}") return ["[GET] /file/{}/{}"];
  return [shape(route.replace("[/alias/{alias}]", ""))];
}
const publicRoutes = new Set(originalRouteList.flatMap(originalOperationShapes));

function localize(key, value) {
  if (key !== "$ref") return value;
  const ref = value.replace(/^\.\/components\.spec\.yml#/u, "#");
  assert.match(ref, /^#\/components\/schemas\/[\w.-]+$/u, "Unexpected schema reference");
  return ref;
}

function readSpec(name, text) {
  if (name === "workspace.spec.yml") {
    // In both IQB releases the four continuation lines of a quoted example lack indentation.
    const lines = text.split("\n");
    const start = lines.findIndex(line => line.includes("This booklet has the same species"));
    assert.ok(start >= 0 && lines[start + 4].endsWith('"'));
    for (let n = 1; n <= 4; n++) lines[start + n] = "  " + lines[start + n];
    text = lines.join("\n");
  }
  return parse(text, localize);
}

export function mergeSpecs(version, specs) {
  const paths = {};
  let components, info;
  for (const [name, text] of specs) {
    const doc = readSpec(name, text);
    assert.equal(doc.openapi, "3.0.0");
    if (doc.components) {
      assert.equal(components, undefined);
      components = doc.components;
      info = { ...doc.info, version };
    }
    for (const [source, item] of Object.entries(doc.paths ?? {})) {
      // OpenAPI path placeholders must use the declared parameter name.
      const path = source.replace("/{+path}", "/{path}");
      for (const [method, operation] of Object.entries(item)) {
        const route = "[" + method.toUpperCase() + "] " + path;
        assert.ok(publicRoutes.has(shape(route)), "Unlisted public operation " + route);
        paths[path] ??= {};
        assert.ok(!Object.hasOwn(paths[path], method), "Duplicate operation " + route);
        for (const parameter of operation.parameters ?? []) {
          if (parameter.in === "header" && !parameter.schema && !parameter.content) {
            assert.ok(["Accept", "AuthToken"].includes(parameter.name));
            parameter.schema = { type: "string" };
          }
        }
        if (route === "[GET] /workspace/{ws_id}/responses/detailed") {
          const media = operation.responses["200"].content["application/json"];
          // Each group contains the documented list of sessions. PHP encodes an empty
          // result or sequential group names "0", "1", ... as a list of lists.
          const sessions = media.schema.properties;
          assert.equal(sessions.type, "array");
          media.schema = { oneOf: [
            { type: "object", additionalProperties: sessions },
            { type: "array", items: sessions }
          ] };
        }
        paths[path][method] = operation;
      }
    }
  }
  assert.ok(info?.title && components?.schemas);
  // The native service mounts its routes at the origin. Only selected system reads also accept /api.
  return { openapi: "3.0.0", info, servers: [{ url: "/" }], paths, components };
}

export function readSpecifications(root) {
  const dir = join(root, "docs/api");
  const files = readdirSync(dir).filter(name => name.endsWith(".spec.yml")).sort().map(name =>
    [name, readFileSync(join(dir, name), "utf8").replaceAll("\r\n", "\n")]);
  const digest = createHash("sha256").update(JSON.stringify(files)).digest("hex");
  return {files, digest};
}

export function exportOpenApi(root) {
  const { version } = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
  const release = releases.get(version);
  assert.ok(release, "Expected IQB Testcenter 19.0.0 or 19.2.0");
  const {files, digest} = readSpecifications(root);
  assert.ok(release.digests.includes(digest), "The source specifications differ from the selected release");
  const doc = mergeSpecs(version, files);
  assert.equal(Object.values(doc.paths).reduce((n, item) => n + Object.keys(item).length, 0), release.operations);
  return doc;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  assert.equal(process.argv.length, 3, "Usage: node scripts/export-original-openapi.mjs /path/to/iqb-testcenter");
  process.stdout.write(JSON.stringify(exportOpenApi(process.argv[2]), null, 2) + "\n");
}
