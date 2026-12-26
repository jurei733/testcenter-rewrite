import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";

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

const shellWorker = fetch => {
  const listeners = new Map();
  const content = new Map();
  const cacheKey = input => typeof input === "string" ? input : input.url;
  const cache = {
    match: async input => content.get(cacheKey(input))?.clone(),
    put: async (input, value) => { content.set(cacheKey(input), value.clone()); }
  };
  runInNewContext(source, {
    URL, Response, fetch,
    caches: { open: async () => cache, match: cache.match },
    self: {
      location: { origin: new URL(shellScope).origin },
      registration: { scope: shellScope },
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
    refresh: async (source = shellScope + 'native-test/5/u/1') => {
      const replies = [];
      await dispatch('message', undefined, {
        source: {url: source}, data: {type: 'testcenter-refresh-shell-v1'},
        ports: [{postMessage: value => replies.push(value)}]
      }).finished;
      return replies;
    },
    request: (path, mode = "navigate", destination = "document") =>
      dispatch("fetch", { url: new URL(path, shellScope).href, method: "GET", mode, destination }),
    cached: path => cache.match(new URL(path, shellScope).href)
  };
};

const shellHtml = release =>
  `<!doctype html><link href="styles-${release}.css"><script src="main-${release}.js"></script>`;
const shellResponse = (release, headers = {}) => new Response(shellHtml(release), {
  headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-cache", ...headers }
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
