import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { once } from "node:events";
import { writeFile } from "node:fs/promises";
import test from "node:test";

const workspace = "/api/v1/tenants/demo-tenant/workspaces/demo-workspace";
const other = "/api/v1/tenants/demo-tenant/workspaces/export-foreign";
const files = ["responses.csv", "logs.csv", "reviews.csv", "original-results.zip", "system-check-reports.csv"];

test("workspace exports share read access, stable route labels and exactly one response", async t => {
  // A fixed date also makes the archive manifest reproducible across builds.
  t.mock.timers.enable({apis: ["Date"], now: Date.UTC(2026, 11, 30, 12)});
  Object.assign(process.env, {
    FIRST_SLICE_STORE: "memory", FIRST_SLICE_BOOTSTRAP_DEMO: "true",
    FIRST_SLICE_OPERATOR_AUTH_REQUIRED: "true", FIRST_SLICE_PROOF_OF_WORK_SCOPES: "",
    FIRST_SLICE_XML_SCHEMA_PROFILE: "legacy-compatibility"
  });
  const {createProductionApiServer} = await import("../apps/api/dist/apps/api/src/index.js");
  const server = await createProductionApiServer();
  const ends = [];
  server.prependListener("request", (_request, response) => {
    const end = response.end, index = ends.push(0) - 1;
    response.end = function (...args) {
      ends[index]++;
      return end.apply(this, args);
    };
  });
  server.listen(0, "127.0.0.1");
  t.after(() => new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve())));
  await once(server, "listening");
  const base = "http://127.0.0.1:" + server.address().port;
  const evidence = [];
  async function send(path, method, token, body) {
    const before = ends.length;
    const response = await fetch(base + path, {method, redirect: "manual", signal: AbortSignal.timeout(15000),
      headers: {...token ? {Authorization: "Bearer " + token} : {}, ...body ? {"Content-Type": "application/json"} : {}},
      body: body && JSON.stringify(body)});
    const bytes = Buffer.from(await response.arrayBuffer());
    assert.deepEqual(ends.slice(before), [1], method + " " + path);
    return {status: response.status, headers: response.headers, bytes};
  }
  async function post(path, body, token, status = 200) {
    const result = await send(path, "POST", token, body);
    assert.equal(result.status, status);
    return JSON.parse(result.bytes);
  }
  const login = async (username, password) =>
    (await post("/api/v1/admin/auth/sign-in", {username, password})).sessionToken;
  const admin = await login("demo-admin", "demo-admin-password");
  const user = {username: "export-reader", password: "Read-workspace-9!"};
  await post("/api/v1/admin/users", {...user, roleAssignments: [
    {role: "workspace_admin", tenantKey: "demo-tenant", workspaceKey: "demo-workspace", accessMode: "read_only"}
  ]}, admin, 201);
  const reader = await login(user.username, user.password);
  await post("/api/v1/tenants/demo-tenant/workspaces", {workspaceKey: "export-foreign", displayName: "Foreign"}, admin, 201);

  for (const file of files) {
    const suffix = "/exports/" + file;
    const url = workspace + suffix;
    const selection = file === "system-check-reports.csv" ? {checkIds: ["A", "B"]} : {groupKeys: ["a,b", "Ω", "a,b"]};
    const check = async (method, path, token, body, status) => {
      const result = await send(path, method, token, body);
      const {headers, bytes} = result;
      const fields = Object.fromEntries(["cache-control", "content-type", "content-disposition", "location"]
        .map(name => [name, headers.get(name)]));
      const error = result.status >= 400 && bytes.length ? JSON.parse(bytes).error : undefined;
      evidence.push({file, method, path, status: result.status, ...fields, error, bytes: bytes.length,
        ...(result.status === 200 ? {sha256: createHash("sha256").update(bytes).digest("hex")} : {})});
      assert.equal(result.status, status, method + " " + path + " " + error);
      assert.equal(fields.location, null);
      if (method === "HEAD") assert.equal(bytes.length, 0);
      if (status !== 200) return;
      assert.equal(fields["cache-control"], "private, no-store");
      assert.ok(fields["content-disposition"].includes('filename="demo-workspace-' + file + '"'));
      assert.ok(fields["content-type"].startsWith(file.endsWith(".zip") ? "application/zip" : "text/csv"));
      if (method !== "HEAD") assert.ok(bytes.length > 0);
      return fields;
    };
    const get = await check("GET", url, reader, undefined, 200);
    assert.deepEqual(await check("HEAD", url, reader, undefined, 200), get);
    assert.deepEqual(await check("POST", url, reader, selection, 200), get);
    for (const method of ["GET", "HEAD", "POST"]) {
      const body = method === "POST" ? selection : undefined;
      await check(method, url, undefined, body, 401);
      await check(method, other + suffix, reader, body, 403);
    }
    await check("POST", url + "?groupKey=x", reader, selection, 400);
    await check("POST", url, reader, {}, 400);
    await check("PUT", url, reader, {}, 404);
    await check("GET", url + "/extra", reader, undefined, 404);
    await check("GET", url.replace("demo-tenant", "demo%2Dtenant"), reader, undefined, 200);
  }
  const metrics = await send("/metrics", "GET", admin);
  assert.equal(metrics.status, 200);
  const {requestCountsByRoute} = JSON.parse(metrics.bytes);
  const labels = Object.keys(requestCountsByRoute);
  assert.ok(labels.every(label => !/demo-tenant|demo-workspace|export-foreign|demo%2Dtenant/.test(label)));
  for (const file of files) {
    const pattern = "/api/v1/tenants/:tenantKey/workspaces/:workspaceKey/exports/" + file;
    assert.equal(requestCountsByRoute["GET " + pattern], 7);
    assert.equal(requestCountsByRoute["POST " + pattern], 5);
  }
  if (process.env.RESULT_EXPORT_EVIDENCE) {
    await writeFile(process.env.RESULT_EXPORT_EVIDENCE, JSON.stringify({evidence, requestCountsByRoute}, null, 2), {flag: "wx"});
  }
});
