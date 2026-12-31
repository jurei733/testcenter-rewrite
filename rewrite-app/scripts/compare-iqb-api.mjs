// Compare specifications offline. A branch snapshot never becomes an accepted release.
import assert from "node:assert/strict";
import { originalRoutesForRelease } from "../apps/api/dist/apps/api/src/original-route-list.js";
import { mergeSpecs, originalOperationShapes, readSpecifications } from "./export-original-openapi.mjs";

const snapshot = "916041cf01d80573048c3a2853849b016e84695a";
const expectedDigest = "e8c92ae02eb0fe9902f57cccdeda0186dfa749acd4363b37f06bff458258101c";

export function checkCatalogue(version, document) {
  const routes = originalRoutesForRelease(version);
  const known = ["[GET] /"];
  if (version === "19.0") known.push(
    "[GET] /monitor/profile/{profile_id}", "[GET] /assets", "[POST] /assets",
    "[DELETE] /assets/{id}", "[POST] /asset-assignments", "[GET] /asset-assignments"
  );
  const actual = Object.entries(document.paths).flatMap(([path, item]) =>
    Object.keys(item).map(method => ("[" + method.toUpperCase() + "] " + path).replace(/\{[^}]+\}/gu, "{}")));
  assert.ok(known.every(route => routes.includes(route)));
  const expected = routes.filter(route => !known.includes(route)).flatMap(originalOperationShapes);
  assert.deepEqual(actual.sort(), expected.sort(), "The public operation set changed for " + version);
  return {templates: routes.length, paths: Object.keys(document.paths).length, operations: actual.length, outsideSpecification: known};
}

export function checkSnapshot(release, candidate) {
  const expected = structuredClone(release);
  const config = expected.paths["/system/config"].get.responses["200"].content["application/json"];
  assert.equal(config.schema.properties.baseUrl.type, "string");
  assert.ok(config.schema.required.includes("baseUrl"));
  delete config.schema.properties.baseUrl;
  config.schema.required = config.schema.required.filter(key => key !== "baseUrl");
  delete config.example.baseUrl;
  const session = candidate.components.schemas.session;
  const mode = session.properties.loginMode;
  assert.equal(mode.type, "string");
  assert.equal(mode.nullable, true);
  assert.ok(!session.required?.includes("loginMode"));
  assert.ok(!Object.hasOwn(expected.components.schemas.session.properties, "loginMode"));
  expected.components.schemas.session.properties.loginMode = mode;
  assert.deepEqual(candidate, expected, "Review additional upstream changes before accepting a new snapshot");
}

export function compareSnapshot(release, root) {
  const {files, digest} = readSpecifications(root);
  assert.equal(digest, expectedDigest, "Expected IQB specifications from " + snapshot);
  const candidate = mergeSpecs(release.info.version, files);
  checkSnapshot(release, candidate);
  return {snapshot, digest, ...checkCatalogue("19.2", candidate),
    changes: ["system config omits baseUrl", "sessions may include nullable loginMode"]};
}
