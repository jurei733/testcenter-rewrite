if(typeof importScripts==='function')importScripts('./native-save-runtime/runtime.js');
if(globalThis.TestcenterNativeSave)globalThis.TestcenterNativeSave.installWorker(self);
const CACHE_PREFIX = "testcenter-rewrite-app-shell-";
const CACHE_NAME = `${CACHE_PREFIX}v4`;
const APP_SHELL_URL = new URL("./", self.registration.scope).href;
const PARTICIPANT_SAVE_DATABASE = "testcenter-participant-save-outbox-v1";
const PARTICIPANT_SAVE_STORE = "pending-saves";
const PARTICIPANT_SAVE_SYNC_TAG = "testcenter-participant-save-v1";
const PARTICIPANT_SAVE_UPSERT_MESSAGE =
  "testcenter-participant-save-outbox-upsert-v1";
const PARTICIPANT_SAVE_DELETE_MESSAGE =
  "testcenter-participant-save-outbox-delete-v1";
const PARTICIPANT_SAVE_CLEAR_RUN_MESSAGE =
  "testcenter-participant-save-outbox-clear-run-v1";

const isCacheableResponse = response =>
  response && response.ok && response.type !== "opaque" &&
  !/\bno-store\b/i.test(response.headers.get("cache-control") ?? "") &&
  !(response.headers.get("vary") ?? "").split(",").some(field => field.trim() === "*");

const isAppShellResponse = response =>
  isCacheableResponse(response) &&
  /^text\/html(?:;|$)/i.test(response.headers.get("content-type") ?? "");

const discoverShellAssets = html => {
  const assetUrls = new Set([APP_SHELL_URL]);
  const attributePattern = /(?:src|href)=["']([^"'#]+)["']/g;

  for (const match of html.matchAll(attributePattern)) {
    const assetUrl = new URL(match[1], APP_SHELL_URL);
    if (
      assetUrl.origin === self.location.origin &&
      assetUrl.pathname.startsWith(new URL(APP_SHELL_URL).pathname)
    ) {
      assetUrls.add(assetUrl.href);
    }
  }

  return [...assetUrls];
};

// The build preloads only part of the static module graph. Follow its
// local, content-hashed imports, never a dynamic import, an arbitrary
// URL from a stylesheet or a request for participant data.
const additionalShellAssets = async ([url, response]) => {
  const file = url.slice(APP_SHELL_URL.length);
  const found = [];
  if (/^(?:main|chunk|polyfills)-[A-Z0-9]{8}\.js$/.test(file)) {
    const source = await response.clone().text();
    for (const match of source.matchAll(/(?:from|import)\s*["']\.\/(chunk-[A-Z0-9]{8}\.js)["']/g)) {
      found.push(APP_SHELL_URL + match[1]);
    }
  } else if (/^styles-[A-Z0-9]{8}\.css$/.test(file)) {
    const css = await response.clone().text();
    for (const match of css.matchAll(/url\(["']?([^)"']+)["']?\)/g)) {
      const path = match[1];
      if (/^\.\/media\/nunito-sans-v19-latin-(?:regular|700|italic|700italic)-[A-Z0-9]{8}\.woff2$/.test(path) ||
          path === new URL("assets/fonts/nunitosans/nunito-sans-v19-latin-700.woff2", APP_SHELL_URL).pathname) {
        found.push(new URL(path, APP_SHELL_URL).href);
      }
    }
  }
  return found;
};

const cacheShellFromNetwork = async () => {
  const shellResponse = await fetch(APP_SHELL_URL, { cache: "reload" });
  if (!isAppShellResponse(shellResponse)) {
    throw new Error(`Application shell returned ${shellResponse.status}.`);
  }

  const shellHtml = await shellResponse.clone().text();
  const cache = await caches.open(CACHE_NAME);
  const seen = new Set([APP_SHELL_URL]);
  const assets = [];
  let batch = discoverShellAssets(shellHtml);
  while (batch.length) {
    const next = new Set();
    await Promise.all(batch.map(async assetUrl => {
      if (seen.has(assetUrl)) return;
      seen.add(assetUrl);
      const response = await fetch(assetUrl, { cache: "reload" });
      if (!isCacheableResponse(response)) {
        throw new Error(`Application shell asset ${assetUrl} returned ${response.status}.`);
      }
      const entry = [assetUrl, response];
      assets.push(entry);
      for (const url of await additionalShellAssets(entry)) {
        if (!seen.has(url)) next.add(url);
      }
    }));
    batch = [...next];
  }
  // Keep the previous shell usable until the new document's entry assets are cached.
  await Promise.all(assets.map(([url, response]) => cache.put(url, response)));
  await cache.put(APP_SHELL_URL, shellResponse);
};

let shellRefresh = Promise.resolve();
let requestedRefresh;
// A manual reload may have the same HTML and different cached assets.
// Share one refresh across tabs and serialize it with navigation updates.
const refreshShellOnRequest = () => {
  if (!requestedRefresh) {
    requestedRefresh = shellRefresh.then(cacheShellFromNetwork)
      .then(() => true, () => false)
      .finally(() => { requestedRefresh = undefined; });
    shellRefresh = requestedRefresh;
  }
  return requestedRefresh;
};

const refreshShellAfterNavigation = response => {
  if (!isAppShellResponse(response)) return;
  const navigationHtml = response.clone().text();
  shellRefresh = Promise.all([shellRefresh, navigationHtml]).then(async ([, html]) => {
    const cache = await caches.open(CACHE_NAME);
    const cachedShell = await cache.match(APP_SHELL_URL);
    if (cachedShell && html === await cachedShell.text()) return;
    // Routes can have different headers or content. Only the canonical document
    // and its own assets are published as the shared offline fallback.
    await cacheShellFromNetwork();
  }).catch(() => {});
  return shellRefresh;
};

self.addEventListener("install", event => {
  event.waitUntil(cacheShellFromNetwork().then(() => self.skipWaiting()));
});

self.addEventListener("activate", event => {
  event.waitUntil(
    Promise.all(
      [
        caches.keys().then(cacheNames =>
          Promise.all(
            cacheNames
              .filter(
                cacheName =>
                  cacheName.startsWith(CACHE_PREFIX) && cacheName !== CACHE_NAME
              )
              .map(cacheName => caches.delete(cacheName))
          )
        ),
        self.clients.claim()
      ]
    )
  );
});

const openParticipantSaveDatabase = () =>
  new Promise((resolvePromise, reject) => {
    const request = indexedDB.open(PARTICIPANT_SAVE_DATABASE, 1);
    request.addEventListener("upgradeneeded", () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(PARTICIPANT_SAVE_STORE)) {
        database.createObjectStore(PARTICIPANT_SAVE_STORE, { keyPath: "key" });
      }
    });
    request.addEventListener("success", () => resolvePromise(request.result));
    request.addEventListener("error", () =>
      reject(request.error ?? new Error("Participant save database failed to open."))
    );
  });

const runParticipantSaveTransaction = async (mode, operation) => {
  const database = await openParticipantSaveDatabase();
  try {
    await new Promise((resolvePromise, reject) => {
      const transaction = database.transaction(PARTICIPANT_SAVE_STORE, mode);
      operation(transaction.objectStore(PARTICIPANT_SAVE_STORE));
      transaction.addEventListener("complete", () => resolvePromise());
      transaction.addEventListener("abort", () =>
        reject(transaction.error ?? new Error("Participant save transaction aborted."))
      );
      transaction.addEventListener("error", () =>
        reject(transaction.error ?? new Error("Participant save transaction failed."))
      );
    });
  } finally {
    database.close();
  }
};

const readParticipantBackgroundSaves = async () => {
  const database = await openParticipantSaveDatabase();
  try {
    return await new Promise((resolvePromise, reject) => {
      const transaction = database.transaction(PARTICIPANT_SAVE_STORE, "readonly");
      const request = transaction.objectStore(PARTICIPANT_SAVE_STORE).getAll();
      request.addEventListener("success", () => resolvePromise(request.result));
      request.addEventListener("error", () =>
        reject(request.error ?? new Error("Participant saves could not be read."))
      );
    });
  } finally {
    database.close();
  }
};

const isParticipantSaveEntry = entry => {
  if (!entry || typeof entry !== "object") {
    return false;
  }
  try {
    if (JSON.stringify(entry).length > 4_500_000) {
      return false;
    }
  } catch {
    return false;
  }
  const boundedIdentifier = value =>
    typeof value === "string" && value.length > 0 && value.length <= 500;
  return (
    (entry.version === 1 && entry.logOnly === undefined || entry.version === 2 && entry.logOnly === true) &&
    typeof entry.deliveryId === "string" &&
    /^[A-Za-z0-9][A-Za-z0-9._:-]{0,199}$/.test(entry.deliveryId) &&
    boundedIdentifier(entry.testRunId) &&
    boundedIdentifier(entry.unitKey) &&
    typeof entry.response === "string" &&
    (entry.logOnly === undefined || entry.logOnly === true) &&
    entry.response.length <= 4_000_000 &&
    (entry.status === "running" || entry.status === "paused") &&
    Array.isArray(entry.logs) &&
    entry.logs.length <= 20
  );
};

const participantSaveKey = entry => `${entry.testRunId}\n${entry.unitKey}`;

const isParticipantSaveToken = token =>
  typeof token === "string" && /^[A-Za-z0-9_-]{1,256}$/.test(token);

const upsertParticipantBackgroundSave = (entry, sessionToken) =>
  runParticipantSaveTransaction("readwrite", store => {
    store.put({ key: participantSaveKey(entry), entry,
      sessionToken: isParticipantSaveToken(sessionToken) ? sessionToken : null });
  });

const deleteParticipantBackgroundSaveByKey = (key, deliveryId) =>
  runParticipantSaveTransaction("readwrite", store => {
    const request = store.get(key);
    request.addEventListener("success", () => {
      if (request.result?.entry?.deliveryId === deliveryId) {
        store.delete(key);
      }
    });
  });

const deleteParticipantBackgroundSave = (testRunId, deliveryId) =>
  runParticipantSaveTransaction("readwrite", store => {
    const request = store.openCursor();
    request.addEventListener("success", () => {
      const cursor = request.result;
      if (!cursor) {
        return;
      }
      if (
        cursor.value?.entry?.testRunId === testRunId &&
        cursor.value?.entry?.deliveryId === deliveryId
      ) {
        cursor.delete();
      }
      cursor.continue();
    });
  });

const clearParticipantBackgroundSavesForRun = testRunId =>
  runParticipantSaveTransaction("readwrite", store => {
    const request = store.openCursor();
    request.addEventListener("success", () => {
      const cursor = request.result;
      if (!cursor) {
        return;
      }
      if (cursor.value?.entry?.testRunId === testRunId) {
        cursor.delete();
      }
      cursor.continue();
    });
  });

const registerParticipantSaveSync = async () => {
  if ("sync" in self.registration) {
    await self.registration.sync.register(PARTICIPANT_SAVE_SYNC_TAG);
  }
};

const drainParticipantBackgroundSaves = async ({
  readRecords = readParticipantBackgroundSaves,
  send = fetch,
  removeRecord = deleteParticipantBackgroundSaveByKey,
  removeInvalidRecord = key => runParticipantSaveTransaction("readwrite", store => store.delete(key))
} = {}) => {
  const records = await readRecords();
  let retryNeeded = false;

  for (const record of records) {
    const entry = record?.entry;
    if (!isParticipantSaveEntry(entry)) {
      await removeInvalidRecord(record.key);
      continue;
    }

    let response;
    try {
      response = await send(
        new URL(
          `/api/v1/participant/test-runs/${encodeURIComponent(entry.testRunId)}/save-progress`,
          self.location.origin
        ),
        {
          method: "POST",
          credentials: "same-origin",
          headers: {
            "content-type": "application/json",
            ...(isParticipantSaveToken(record.sessionToken)
              ? { authorization: `Bearer ${record.sessionToken}` } : {})
          },
          body: JSON.stringify({
            deliveryId: entry.deliveryId,
            responseOnly: true,
            ...(!entry.logOnly && Number.isFinite(Date.parse(entry.queuedAt)) ? { responseTimestamp: Date.parse(entry.queuedAt) } : {}),
            responseUnitKey: entry.unitKey,
            status: entry.status,
            ...(entry.logOnly ? {} : { unitResponse: entry.response }),
            logs: entry.logs
          })
        }
      );
    } catch {
      retryNeeded = true;
      continue;
    }

    // Authentication may be renewed after logout/re-entry, and timeout/rate
    // limits may disappear. Keep the same response and delivery ID for retry.
    const recoverableClientError = [401, 403, 408, 429].includes(response.status);
    if (response.ok || (response.status >= 400 && response.status < 500 && !recoverableClientError)) {
      await removeRecord(record.key, entry.deliveryId);
    } else {
      retryNeeded = true;
    }
  }

  if (retryNeeded) {
    throw new Error("Participant saves remain queued for a later retry.");
  }
};

// A fast reload can cancel requests made by the departing document.
// Let the worker complete these static copies independently of the view.
const prepareRunChunks = async files => {
  const pending = [...new Set(files.filter(file =>
    typeof file === "string" && /^chunk-[A-Z0-9]{8}\.js$/.test(file)))];
  if (!pending.length) return;
  const cache = await caches.open(CACHE_NAME);
  const copy = async () => {
    while (pending.length) {
      const url = APP_SHELL_URL + pending.shift();
      try {
        if (await cache.match(url)) continue;
        const response = await fetch(url, {
          cache: "force-cache", credentials: "omit", mode: "same-origin", redirect: "error"
        });
        if (isCacheableResponse(response) &&
            /^(?:application|text)\/javascript(?:;|$)/i.test(response.headers.get("content-type") ?? "")) {
          await cache.put(url, response);
        }
      } catch {
        // The connection can disappear mid-copy. Keep completed modules.
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(4, pending.length) }, copy));
};

self.addEventListener("message", event => {
  const message = event.data;
  if (!message || typeof message !== "object") {
    return;
  }

  if (message.type === "testcenter-prepare-run-chunks-v1") {
    if (event.source?.url?.startsWith(APP_SHELL_URL) && Array.isArray(message.files)) {
      event.waitUntil(prepareRunChunks(message.files).catch(() => {}));
    }
    return;
  }

  if (message.type === "testcenter-refresh-shell-v1") {
    const port = event.ports?.[0];
    if (port && event.source?.url?.startsWith(APP_SHELL_URL)) {
      event.waitUntil(refreshShellOnRequest().then(updated => port.postMessage(updated)));
    }
    return;
  }

  if (
    (message.type === PARTICIPANT_SAVE_UPSERT_MESSAGE || message.type === "testcenter-participant-save-outbox-upsert-v2") &&
    isParticipantSaveEntry(message.entry)
  ) {
    event.waitUntil(
      upsertParticipantBackgroundSave(message.entry, message.sessionToken)
        .then(() => drainParticipantBackgroundSaves())
        .catch(() => registerParticipantSaveSync())
    );
    return;
  }

  if (
    message.type === PARTICIPANT_SAVE_DELETE_MESSAGE &&
    typeof message.testRunId === "string" &&
    message.testRunId.length > 0 &&
    message.testRunId.length <= 500 &&
    typeof message.deliveryId === "string" &&
    /^[A-Za-z0-9][A-Za-z0-9._:-]{0,199}$/.test(message.deliveryId)
  ) {
    event.waitUntil(
      deleteParticipantBackgroundSave(message.testRunId, message.deliveryId)
    );
    return;
  }

  if (
    message.type === PARTICIPANT_SAVE_CLEAR_RUN_MESSAGE &&
    typeof message.testRunId === "string" &&
    message.testRunId.length > 0 &&
    message.testRunId.length <= 500
  ) {
    event.waitUntil(clearParticipantBackgroundSavesForRun(message.testRunId));
  }
});

self.addEventListener("sync", event => {
  if (event.tag === PARTICIPANT_SAVE_SYNC_TAG) {
    event.waitUntil(drainParticipantBackgroundSaves());
  }
});

// Reloading a live test can discard the last input message from its
// sandboxed player. Fetch the shell immediately, but allow this document
// to drain its own player queue before the browser replaces it.
const prepareNativeReload = id => new Promise(resolve => {
  let reply;
  const finish = () => {
    clearTimeout(deadline);
    deadline = undefined;
    reply?.close();
    resolve();
  };
  // Bound both the client lookup and the wait for an older or silent page.
  let deadline = setTimeout(finish, 150);
  self.clients.get(id).then(client => {
    if (deadline === undefined) return;
    if (client?.type !== "window" || !client.url.startsWith(APP_SHELL_URL)) return finish();
    const { port1, port2 } = new MessageChannel();
    reply = port1;
    reply.onmessage = finish;
    client.postMessage({ type: "testcenter-prepare-native-reload-v1" }, [port2]);
  }).catch(finish);
});

const serveNavigation = event => {
  const network = fetch(event.request);
  // Refresh independently of the network response returned to the browser.
  event.waitUntil(network.then(refreshShellAfterNavigation).catch(() => {}));
  const response = network.catch(async () => {
    const cachedShell = await (await caches.open(CACHE_NAME)).match(APP_SHELL_URL);
    return cachedShell ?? Response.error();
  });
  const owner = event.replacesClientId || event.clientId;
  const path = event.request.url.slice(APP_SHELL_URL.length);
  const reload = event.request.cache === "no-cache" || event.request.cache === "reload";
  if (!owner || !reload || !/^native-test\/[1-9]\d*(?:[/?]|$)/.test(path)) return response;
  const ready = prepareNativeReload(owner).catch(() => {});
  return Promise.all([response, ready]).then(([shell]) => shell);
};

const serveStaticAsset = async request => {
  let cache;
  try {
    cache = await caches.open(CACHE_NAME);
  } catch {
    return fetch(request);
  }
  const cached = async () => {
    try { return await cache.match(request); }
    catch { return undefined; }
  };
  // Browsers can send the default cache mode for all subresources on a
  // reload. Let the HTTP cache apply its normal freshness rules to code
  // and styles. Cache Storage remains the offline fallback.
  const useHttpCache = request.destination === "style" || request.destination === "script";
  if (!useHttpCache) {
    const cachedResponse = await cached();
    if (cachedResponse) return cachedResponse;
  }

  let response;
  try {
    response = await fetch(request);
  } catch (error) {
    const fallback = useHttpCache && await cached();
    if (fallback) return fallback;
    throw error;
  }
  if (useHttpCache && response.status >= 500) return await cached() ?? response;
  if (isCacheableResponse(response)) {
    try {
      await cache.put(request, response.clone());
    } catch {
      // A full cache must not turn a successful download into a failed module import.
    }
  }
  return response;
};

self.addEventListener("fetch", event => {
  const request = event.request;
  const requestUrl = new URL(request.url);
  const appPath = new URL(APP_SHELL_URL).pathname;

  if (
    request.method !== "GET" ||
    (request.mode === "navigate" && request.destination !== "document") ||
    requestUrl.origin !== self.location.origin ||
    !requestUrl.pathname.startsWith(appPath) ||
    // A Unit document needs its own network response and Permissions-Policy.
    /^check\/[^/]+\/[^/]+\/u$/.test(requestUrl.pathname.slice(appPath.length)) ||
    requestUrl.pathname.endsWith("/service-worker.js")
  ) {
    return;
  }

  event.respondWith(
    request.mode === "navigate"
      ? serveNavigation(event)
      : serveStaticAsset(request)
  );
});
