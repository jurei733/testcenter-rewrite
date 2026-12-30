import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";

// Evaluate the shipped classic worker, then exercise its real drain function
// with deterministic storage/network boundaries. No duplicate retry algorithm.
const source = readFileSync(new URL("../apps/web/src/service-worker.js", import.meta.url), "utf8");
const context = {
  URL,
  self: {
    location: { origin: "https://testcenter.example" },
    registration: { scope: "https://testcenter.example/app/" },
    addEventListener() {}
  }
};
runInNewContext(`${source}\nglobalThis.testDrain = drainParticipantBackgroundSaves;`, context);
const drain = context.testDrain;
const record = (suffix = "a") => ({
  key: `run-${suffix}:unit-${suffix}`,
  entry: {
    version: 1, deliveryId: `delivery-${suffix}`, testRunId: `run-${suffix}`,
    unitKey: `unit-${suffix}`, response: '{"answer":"keep this exactly"}',
    status: "running", logs: [], queuedAt: "2026-10-03T12:00:00.000Z"
  }
});
const response = status => ({ status, ok: status >= 200 && status < 300 });
test("log-only background packets omit answers and clocks and use the version rejected by old workers", async () => {
  const value = record("logs"); value.entry.version = 2; value.entry.logOnly = true;
  value.entry.logs = [{ unitKey: null, originalUnitId: null, entries: [{ key: "CONTROLLER", content: "ERROR", timeStamp: 1 }] }];
  const f = fixture([value]); await f.run(async () => response(200));
  assert.equal(f.sent.length, 1); const body = JSON.parse(f.sent[0].init.body);
  assert.equal(Object.hasOwn(body, "unitResponse"), false); assert.equal(Object.hasOwn(body, "responseTimestamp"), false);
  assert.equal(body.responseOnly, true); assert.deepEqual(body.logs, value.entry.logs);
});
const fixture = (records = [record()]) => {
  const pending = new Map(records.map(item => [item.key, structuredClone(item)]));
  const sent = [];
  const run = send => drain({
    readRecords: async () => [...pending.values()],
    send: async (url, init) => { sent.push({ url: String(url), init }); return send(url, init); },
    removeRecord: async (key, deliveryId) => {
      if (pending.get(key)?.entry.deliveryId === deliveryId) pending.delete(key);
    },
    removeInvalidRecord: async key => pending.delete(key)
  });
  return { pending, sent, run };
};

test("background saves retain exact responses and IDs across authentication and transient failures", async () => {
  for (const status of [401, 403, 408, 429, 500, 503, 307]) {
    const { pending, sent, run } = fixture();
    const original = structuredClone([...pending.values()]);
    await assert.rejects(run(async () => response(status)), /remain queued/);
    assert.deepEqual([...pending.values()], original, `HTTP ${status} must not discard a pending answer.`);
    await run(async () => response(201));
    assert.equal(pending.size, 0);
    assert.equal(sent.length, 2);
    assert.equal(sent[0].init.body, sent[1].init.body);
    assert.equal(sent[0].url, "https://testcenter.example/api/v1/participant/test-runs/run-a/save-progress");
    assert.deepEqual(JSON.parse(sent[0].init.body), {
      deliveryId: "delivery-a", responseUnitKey: "unit-a", status: "running",
      responseOnly: true,
      responseTimestamp: Date.parse(original[0].entry.queuedAt),
      unitResponse: original[0].entry.response, logs: []
    });
  }
});

test("legacy background records without a valid capture time retain their exact answer and retry identity", async () => {
  for (const queuedAt of [undefined, "invalid-date"]) {
    const item = record(); item.entry.queuedAt = queuedAt;
    const { pending, sent, run } = fixture([item]);
    await assert.rejects(run(async () => response(503)), /remain queued/);
    await run(async () => response(200));
    assert.equal(pending.size, 0);
    assert.equal(sent[0].init.body, sent[1].init.body);
    const body = JSON.parse(sent[1].init.body);
    assert.equal(Object.hasOwn(body, "responseTimestamp"), false);
    assert.equal(body.unitResponse, item.entry.response); assert.equal(body.deliveryId, item.entry.deliveryId);
  }
});

test("background saves retain network failures and continue independently with other Units", async () => {
  const { pending, run } = fixture([record("a"), record("b")]);
  await assert.rejects(run(async url => {
    if (String(url).includes("run-a")) throw new Error("offline");
    return response(200);
  }), /remain queued/);
  assert.deepEqual([...pending.keys()], ["run-a:unit-a"]);
  await run(async () => response(204));
  assert.equal(pending.size, 0);
});

test("background retries preserve stable log identities when a newer answer replaces an in-flight packet", async () => {
  const item = record();
  item.entry.logs = [{unitKey: null, originalUnitId: null, entries: [
    {clientEntryId: "stable-error", key: "CONTROLLERERROR", content: "ERROR Ω", timeStamp: 1_791_411_000_000}
  ]}];
  const {pending, sent, run} = fixture([item]);
  await assert.rejects(run(async () => {
    const replacement = structuredClone(pending.get(item.key));
    replacement.entry.deliveryId = "replacement-delivery";
    replacement.entry.response = "latest exact answer\n ä🙂 ";
    pending.set(item.key, replacement);
    return response(503);
  }), /remain queued/);
  await run(async () => response(200));
  const bodies = sent.map(request => JSON.parse(request.init.body));
  assert.notEqual(bodies[0].deliveryId, bodies[1].deliveryId);
  assert.deepEqual(bodies[0].logs, bodies[1].logs);
  assert.equal(bodies[1].unitResponse, "latest exact answer\n ä🙂 ");
  assert.equal(pending.size, 0);
});

test("background saves retain an unauthorized Unit while delivering other valid Units", async () => {
  const { pending, run } = fixture([record("a"), record("b")]);
  await assert.rejects(run(async url => response(String(url).includes("run-a") ? 401 : 201)), /remain queued/);
  assert.deepEqual([...pending.keys()], ["run-a:unit-a"]);
  await run(async () => response(201));
  assert.equal(pending.size, 0);
});

test("background saves keep permanent rejection behavior and reject malformed records", async () => {
  for (const status of [400, 404, 409, 410, 413, 422]) {
    const { pending, run } = fixture();
    await run(async () => response(status));
    assert.equal(pending.size, 0);
  }
  const { pending, sent, run } = fixture([{ key: "invalid-record", entry: { version: 999 } }]);
  await run(async () => response(201));
  assert.equal(pending.size, 0);
  assert.equal(sent.length, 0);
});

test("background delivery renews only the bearer envelope, preserving the answer and delivery ID", async () => {
  const item = { ...record(), sessionToken: "a".repeat(43) };
  const { pending, sent, run } = fixture([item]);
  await assert.rejects(run(async () => response(401)), /remain queued/);
  pending.get(item.key).sessionToken = "b".repeat(43);
  await run(async () => response(200));
  assert.equal(sent[0].init.headers.authorization, `Bearer ${item.sessionToken}`);
  assert.equal(sent[1].init.headers.authorization, `Bearer ${"b".repeat(43)}`);
  assert.equal(sent[0].init.body, sent[1].init.body);
  assert.equal(sent[0].url, sent[1].url);
  assert.equal(sent[0].init.body.includes(item.sessionToken), false);
  assert.equal(pending.size, 0);
});

test("invalid background bearer metadata cannot discard an otherwise valid answer", async () => {
  for (const sessionToken of ["r1." + "a".repeat(43), "Bearer injected\r\nheader", {}, "x".repeat(257)]) {
    const item = { ...record(), sessionToken };
    const { pending, sent, run } = fixture([item]);
    await assert.rejects(run(async () => response(401)), /remain queued/);
    assert.equal(pending.size, 1);
    assert.equal(sent[0].init.headers.authorization, undefined);
    assert.deepEqual(JSON.parse(sent[0].init.body).unitResponse, item.entry.response);
  }
});

const shellScope = "https://testcenter.example/app/";

const shellWorker = (fetch, access = () => {}, clients) => {
  const listeners = new Map();
  const content = new Map();
  const cacheKey = input => typeof input === "string" ? input : input.url;
  const cache = {
    match: async input => { access('match'); return content.get(cacheKey(input))?.clone(); },
    put: async (input, value) => { access('put'); content.set(cacheKey(input), value.clone()); }
  };
  runInNewContext(source, {
    URL, Response, fetch, MessageChannel, setTimeout, clearTimeout,
    caches: { open: async () => { access('open'); return cache; }, match: cache.match },
    self: {
      location: { origin: new URL(shellScope).origin },
      registration: { scope: shellScope }, clients,
      addEventListener: (type, handle) => { listeners.set(type, handle); },
      skipWaiting() {}
    }
  });
  const dispatch = (type, request, event = {}) => {
    let response;
    const work = [];
    listeners.get(type)({
      ...event,
      request,
      respondWith(value) { response = value; },
      waitUntil(value) { work.push(value); }
    });
    return { response, finished: Promise.all(work) };
  };
  return {
    install: () => dispatch("install").finished,
    prepare: (files, origin = shellScope + 'native-test/5/u/1') =>
      dispatch('message', undefined, {
        source: {url: origin}, data: {type: 'testcenter-prepare-run-chunks-v1', files}
      }).finished,
    refresh: async (source = shellScope + 'native-test/5/u/1') => {
      const replies = [];
      await dispatch('message', undefined, {
        source: {url: source}, data: {type: 'testcenter-refresh-shell-v1'},
        ports: [{postMessage: value => replies.push(value)}]
      }).finished;
      return replies;
    },
    request: (path, mode = "navigate", destination = "document", event, cache = "default") =>
      dispatch("fetch", { url: new URL(path, shellScope).href, method: "GET", mode, destination, cache }, event),
    cached: path => cache.match(new URL(path, shellScope).href)
  };
};

const shellHtml = release =>
  `<!doctype html><link href="styles-${release}.css"><script src="main-${release}.js"></script>`;
const shellResponse = (release, headers = {}) => new Response(shellHtml(release), {
  headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-cache", ...headers }
});

test('shell installation includes nested static chunks and local UI fonts before the first offline reload', async () => {
  const contents = {
    'main-BGHRSA15.js': 'import{a}from"./chunk-ABCDEF01.js";import("./chunk-DYNAMIC1.js");',
    'chunk-ABCDEF01.js': 'import"./chunk-ABCDEF02.js";import"./chunk-ABCDEF01.js";',
    'chunk-ABCDEF02.js': 'import"./chunk-ABCDEF01.js";import"./chunk-EXTERNAL.js?v=1";',
    'styles-BGHRSA15.css': [
      'url("./media/nunito-sans-v19-latin-regular-PWGHWAQ3.woff2")',
      'url("/app/assets/fonts/nunitosans/nunito-sans-v19-latin-700.woff2")',
      'url(https://other.example/app/media/nunito-sans-v19-latin-regular-PWGHWAQ3.woff2)',
      'url(./media/unrelated.woff2)', 'url(./session)', 'url(./other.js)'
    ].join(' '),
    'media/nunito-sans-v19-latin-regular-PWGHWAQ3.woff2': 'regular',
    'assets/fonts/nunitosans/nunito-sans-v19-latin-700.woff2': 'bold'
  };
  const requested = [];
  let unavailable = false;
  const worker = shellWorker(async url => {
    assert.ok(url.startsWith(shellScope));
    if (url === shellScope) return shellResponse('BGHRSA15');
    const name = url.slice(shellScope.length);
    requested.push(name);
    if (unavailable && name === 'chunk-ABCDEF02.js') return new Response('', {status: 503});
    return new Response(unavailable ? 'next' + contents[name] : contents[name]);
  });
  await worker.install();
  assert.deepEqual(requested.sort(), Object.keys(contents).sort());
  unavailable = true;
  assert.deepEqual(await worker.refresh(), [false]);
  for (const [file, body] of Object.entries(contents)) {
    assert.equal(await (await worker.cached(file)).text(), body);
  }
});

test('explicit participant reload refreshes unchanged shell assets and preserves the offline copy on failure', async () => {
  const paths = [];
  let version = 'old';
  const worker = shellWorker(async (input, options) => {
    const url = new URL(input.url ?? input);
    paths.push(url.pathname);
    if (version === 'offline') throw Error('offline');
    assert.equal(options.cache, 'reload');
    if (url.pathname === '/app/') return shellResponse(1);
    if (version === 'incomplete' && url.pathname.endsWith('.js')) return new Response('', {status: 503});
    return new Response(version);
  });
  await worker.install();
  paths.length = 0;
  assert.deepEqual(await worker.refresh('https://testcenter.example/other/'), []);
  assert.deepEqual(paths, []);
  version = 'fresh';
  assert.deepEqual(await worker.refresh(), [true]);
  assert.deepEqual(paths.sort(), ['/app/', '/app/main-1.js', '/app/styles-1.css']);
  for (version of ['offline', 'incomplete']) {
    assert.deepEqual(await worker.refresh(), [false]);
    assert.equal(await (await worker.cached('./')).text(), shellHtml(1));
    for (const file of ['main-1.js', 'styles-1.css']) {
      assert.equal(await (await worker.cached(file)).text(), 'fresh');
    }
  }
  version = 'restored';
  assert.deepEqual(await worker.refresh(), [true]);
  assert.equal(await (await worker.cached('styles-1.css')).text(), 'restored');
});

test("a native reload fetches immediately but leaves the current document alive until the player replies", async () => {
  const calls = [];
  let port;
  let notified;
  const message = new Promise(resolve => { notified = resolve; });
  const worker = shellWorker(async request => {
    calls.push(request.url);
    return shellResponse(1);
  }, undefined, {
    async get(id) {
      assert.equal(id, "old-client");
      // A single-page application may still expose its original login URL.
      return {
        type: "window", url: shellScope + "native-start/login",
        postMessage(data, ports) {
          calls.push(data.type);
          assert.deepEqual(Object.keys(data), ["type"]);
          [port] = ports;
          notified();
        }
      };
    }
  });
  const run = worker.request("native-test/5/u/1", "navigate", "document", {
    clientId: "old-client", resultingClientId: "new-client"
  }, "no-cache");
  let released = false;
  void run.response.then(() => { released = true; });
  await Promise.race([message, run.response]);
  await tick();
  assert.equal(calls[0], shellScope + "native-test/5/u/1");
  assert.ok(calls.includes("testcenter-prepare-native-reload-v1"));
  assert.equal(released, false);
  port.postMessage(null);
  port.close();
  assert.equal(await (await run.response).text(), shellHtml(1));
  await run.finished;
});

test("only the replaced test window participates and missing replies cannot strand navigation", async () => {
  const seen = [];
  const worker = shellWorker(async () => shellResponse(1), undefined, {
    async get(id) {
      seen.push(id);
      if (id === "retired") throw Error("already closed");
      if (id === "missing") return new Promise(() => {});
      return {type: "window", url: id === "old" ? shellScope : shellScope.replace("/app/", "/other/"),
        postMessage(_message, [port]) { seen.push("notify"); port.close(); }};
    }
  });
  for (const [path, event, cache = "reload"] of [
    ["native-test/1", {clientId: "old"}, "default"],
    ["native-start/login", {clientId: "old"}], ["native-test/0", {clientId: "old"}],
    ["native-test/1", {}], ["native-test/1", {clientId: "out-of-scope"}],
    ["native-test/1", {clientId: "retired"}],
    ["native-test/1", {clientId: "missing"}],
    ["native-test/1", {clientId: "new", replacesClientId: "old"}]
  ]) {
    const run = worker.request(path, "navigate", "document", event, cache);
    assert.equal((await run.response).status, 200);
    await run.finished;
  }
  assert.deepEqual(seen, ["out-of-scope", "retired", "missing", "old", "notify"]);
});

test("an unchanged worker refreshes the canonical offline shell and its assets after navigation", { timeout: 5_000 }, async () => {
  const requests = [];
  const assetStarted = Promise.withResolvers();
  const assetPermission = Promise.withResolvers();
  let release = 1;
  let offline = false;
  let failOnAsset = false;
  const worker = shellWorker(async input => {
    const pathname = new URL(input.url ?? input).pathname;
    requests.push(pathname);
    if (offline) throw new Error("offline");
    if (pathname === "/app/main-2.js") {
      assetStarted.resolve();
      await assetPermission.promise;
    }
    if (failOnAsset && pathname === "/app/main-3.js") return new Response("", { status: 503 });
    if (/\.(css|js)$/.test(pathname)) return new Response(pathname);
    return shellResponse(release);
  });

  await worker.install();
  const unchanged = worker.request("native-start");
  assert.equal(await (await unchanged.response).text(), shellHtml(1));
  await unchanged.finished;
  assert.deepEqual(requests, ["/app/", "/app/styles-1.css", "/app/main-1.js", "/app/native-start"]);

  release = 2;
  const firstNavigation = worker.request("native-start");
  // The browser gets the new online response while the new cached assets are still held.
  assert.equal(await (await firstNavigation.response).text(), shellHtml(2));
  await assetStarted.promise;
  assert.equal(await (await worker.cached("./")).text(), shellHtml(1));
  const secondNavigation = worker.request("operator-start");
  assert.equal(await (await secondNavigation.response).text(), shellHtml(2));
  assetPermission.resolve();
  await Promise.all([firstNavigation.finished, secondNavigation.finished]);
  assert.equal(requests.filter(path => path === "/app/").length, 2);
  assert.equal(await (await worker.cached("./")).text(), shellHtml(2));

  // A partial release must leave a complete offline fallback in place.
  release = 3;
  failOnAsset = true;
  const partialRelease = worker.request("native-start");
  assert.equal(await (await partialRelease.response).text(), shellHtml(3));
  await partialRelease.finished;
  assert.equal(await (await worker.cached("./")).text(), shellHtml(2));

  offline = true;
  const fallback = worker.request("operator-start");
  assert.equal(await (await fallback.response).text(), shellHtml(2));
  await fallback.finished;
  for (const [path, destination] of [["main-2.js", "script"], ["styles-2.css", "style"]]) {
    assert.equal(await (await worker.request(path, "same-origin", destination).response).text(), "/app/" + path);
  }
});

test('ordinary reload revalidates scripts and styles even when the browser keeps the default request mode', async () => {
  let version = 'initial';
  const worker = shellWorker(async input => {
    if (version === 'offline') throw Error('offline');
    const path = new URL(input.url ?? input).pathname;
    if (path === '/app/') return shellResponse(1);
    if (version === 'incomplete') return new Response('', {status: 503});
    return new Response(version);
  });
  await worker.install();
  for (const [asset, destination] of [['styles-1.css','style'], ['main-1.js','script']]) {
    version = 'updated';
    const request = () => worker.request(asset, 'no-cors', destination).response;
    assert.equal(await (await request()).text(), 'updated');
    assert.equal(await (await worker.cached(asset)).text(), 'updated');
    for (version of ['incomplete', 'offline']) {
      assert.equal(await (await request()).text(), 'updated');
    }
  }
});

test('online modules, styles and fonts still load when the shell cache cannot open, read or write', async () => {
  for (const failedOperation of ['put', 'open', 'match']) {
    let blocked = false;
    const calls = [];
    const worker = shellWorker(async input => {
      const url = input.url ?? input;
      if (url === shellScope) return shellResponse(1);
      if (blocked) calls.push(url);
      return new Response(blocked ? 'new file' : 'older copy');
    }, operation => {
      if (blocked && operation === failedOperation) throw new Error('Storage unavailable');
    });
    await worker.install();
    blocked = true;
    for (const [file, destination] of [
      ['chunk-ABCDEF01.js', 'script'], ['styles-1.css', 'style'], ['media/label.woff2', 'font']
    ]) {
      const response = await worker.request(file, 'no-cors', destination).response;
      assert.equal(await response.text(), 'new file');
    }
    assert.deepEqual(calls, ['chunk-ABCDEF01.js', 'styles-1.css', 'media/label.woff2'].map(file => shellScope + file));
    if (failedOperation !== 'match') {
      assert.deepEqual(await worker.refresh(), [false], 'An explicit refresh still reports a storage failure.');
      blocked = false;
      assert.equal(await (await worker.cached('styles-1.css')).text(), 'older copy');
    }
  }
});

test("protected responses and embedded navigations cannot refresh or receive the shared shell", async () => {
  const requests = [];
  const worker = shellWorker(async input => {
    const pathname = new URL(input.url ?? input).pathname;
    requests.push(pathname);
    if (/\.(css|js)$/.test(pathname)) return new Response(pathname);
    if (pathname.endsWith("/private")) return shellResponse(2, { "cache-control": "private, no-store" });
    if (pathname.endsWith("/vary")) return shellResponse(2, { vary: "*" });
    return shellResponse(1);
  });
  await worker.install();
  for (const path of ["private", "vary"]) {
    const navigation = worker.request(path);
    assert.equal(await (await navigation.response).text(), shellHtml(2));
    await navigation.finished;
  }
  assert.equal(worker.request("check/1/MEDIA.CHECK/u").response, undefined);
  assert.equal(worker.request("native-start", "navigate", "iframe").response, undefined);
  assert.deepEqual(requests, ["/app/", "/app/styles-1.css", "/app/main-1.js", "/app/private", "/app/vary"]);
  assert.equal(await (await worker.cached("./")).text(), shellHtml(1));
});

const assetSource = ts.transpileModule(readFileSync(
  new URL("../apps/web/src/app/native-participant/native-run-assets.ts", import.meta.url), "utf8"
), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText;
const base = "https://testcenter.example/app/";
const script = "service-worker.js?v=3";
const chunk = id => base + "chunk-" + String(id).padStart(8, "0") + ".js";
const scriptWorker = () => ({ scriptURL: base + script });
const tick = () => new Promise(resolve => setImmediate(resolve));
function runAssets(navigator, entries = []) {
  const exports = {};
  runInNewContext(assetSource, {
    exports, URL, navigator, document: { baseURI: base },
    performance: { getEntriesByType(type) { assert.equal(type, "resource"); return entries; } }
  });
  return exports;
}

test("only the controlling app worker can request a player report during reload", async () => {
  const workers = new EventTarget();
  workers.controller = scriptWorker();
  const {prepareNativeRunAssets: prepare} = runAssets({serviceWorker: workers});
  const owner = new AbortController();
  const calls = [];
  let finish;
  const reported = new Promise(resolve => {finish = resolve;});
  prepare(script, owner.signal, () => { calls.push("report"); return reported; });
  const port = {postMessage: value => calls.push(value), close: () => calls.push("closed")};
  const notify = (source = workers.controller, ports = [port]) => workers.dispatchEvent(
    Object.assign(new Event("message"), {source, ports, data: {type: "testcenter-prepare-native-reload-v1"}}));
  notify(scriptWorker());
  notify(workers.controller, []);
  workers.controller = {scriptURL: base + "other.js"};
  notify();
  workers.controller = scriptWorker();
  assert.deepEqual(calls, []);
  notify();
  assert.deepEqual(calls, ["report"]);
  finish(true);
  await tick();
  owner.abort();
  notify();
  assert.deepEqual(calls, ["report", null, "closed"]);
});

test("first participant reload copies only unhandled build chunks in the application directory", () => {
  const { firstRunChunks } = runAssets({});
  const local = base + "chunk-R2U6STOV.js";
  const urls = [
    local, local, chunk(1), chunk(1) + "?v=1", chunk(1) + "#part",
    local.replace("example", "other"), local.replace("/app/", "/app/images/"),
    local.replace("/app/", "/"), local.replace("R2", "r2"), local.replace(".js", ".js.map"),
    local.replace(".js", "a.js"), local.replace("OV.js", ".js"),
    base + "images/private.png", base + "service-worker.js", base + "session"
  ];
  const entries = urls.map(name => ({ name, workerStart: 0 }));
  entries.push({name: chunk(2), workerStart: 1});
  assert.deepEqual([...firstRunChunks(base, entries)], ["chunk-R2U6STOV.js", "chunk-00000001.js"]);
});

test("first participant reload sends only build filenames to its own worker while the view is active", () => {
  const workers = new EventTarget();
  const messages = [];
  const {prepareNativeRunAssets: prepare} = runAssets({ serviceWorker: workers },
    [{name: chunk(1)}, {name: base + "other.js"}, {name: "https://other.example/app/chunk-AAAABBBB.js"}]);
  const owner = new AbortController();
  prepare(script, owner.signal);
  workers.controller = {scriptURL: base + "other.js", postMessage: value => messages.push(value)};
  workers.dispatchEvent(new Event("controllerchange"));
  assert.equal(messages.length, 0);
  workers.controller = {...scriptWorker(), postMessage: value => messages.push(value)};
  workers.dispatchEvent(new Event("controllerchange"));
  assert.equal(messages.length, 1);
  assert.equal(messages[0].type, "testcenter-prepare-run-chunks-v1");
  assert.deepEqual([...messages[0].files], ["chunk-00000001.js"]);
  owner.abort();
  workers.dispatchEvent(new Event("controllerchange"));
  assert.equal(messages.length, 1);
});

test("first participant reload leaves transfers with the worker and keeps earlier copies after a failure", async () => {
  const requested = [];
  const files = Array.from({length: 7}, (_, id) => chunk(id).slice(base.length));
  let failure = true;
  let finish;
  const gate = new Promise(resolve => {finish = resolve;});
  const javascript = {"Content-Type": "application/javascript; charset=utf-8"};
  const worker = shellWorker(async (url, init) => {
    requested.push({url, init});
    await gate;
    if (failure && url === chunk(1)) throw new TypeError("disconnected");
    if (failure && url === chunk(2)) return new Response("<html>", {headers: {"Content-Type": "text/html"}});
    if (failure && url === chunk(3)) return new Response("", {headers: {...javascript, "Cache-Control":"no-store"}});
    return new Response("script", {headers: javascript});
  });
  await worker.prepare(files, "https://other.example/app/");
  await worker.prepare("invalid");
  assert.equal(requested.length, 0);
  const completed = worker.prepare([...files, ...files, "session", "../chunk-ABCDEF01.js",
    "chunk-ABCDEF01.js?query", chunk(3), {}, null, "/api/v1/test"]);
  await tick();
  assert.equal(requested.length, 4);
  finish();
  await completed;
  assert.deepEqual(requested.map(item => item.url).sort(), files.map(file => base + file));
  for (const {init} of requested) {
    assert.equal(init.mode, "same-origin");
    assert.equal(init.credentials, "omit");
    assert.equal(init.redirect, "error");
    assert.equal(init.cache, "force-cache");
  }
  assert.equal(await (await worker.cached(files[0])).text(), "script");
  for (const index of [1,2,3]) assert.equal(await worker.cached(files[index]), undefined);
  failure = false;
  requested.length = 0;
  await worker.prepare(files);
  assert.deepEqual(requested.map(item => item.url).sort(), files.slice(1,4).map(file => base + file));
  for (const file of files) assert.equal(await (await worker.cached(file)).text(), "script");
});

test("a missing or blocked worker leaves the participant online", () => {
  const owner = new AbortController();
  const retired = new EventTarget();
  retired.controller = {...scriptWorker(), postMessage() { throw new DOMException("retired"); }};
  for (const environment of [{}, {get serviceWorker() {throw new DOMException("disabled", "SecurityError");}},
    {serviceWorker: retired}]) {
    const {prepareNativeRunAssets: prepare} = runAssets(environment, [{name: chunk(1)}]);
    assert.doesNotThrow(() => prepare(script, owner.signal));
    assert.doesNotThrow(() => retired.dispatchEvent(new Event("controllerchange")));
  }
  owner.abort();
});
