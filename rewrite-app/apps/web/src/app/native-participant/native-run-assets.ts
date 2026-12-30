// During a first visit the document can load the participant route
// before the new worker controls the page. Only send module filenames.
export function firstRunChunks(base: string, entries: readonly PerformanceEntry[]): string[] {
  const files = new Set<string>();
  for (const entry of entries) {
    if ((entry as PerformanceResourceTiming).workerStart > 0 || !entry.name.startsWith(base)) continue;
    const file = entry.name.slice(base.length);
    if (/^chunk-[A-Z0-9]{8}\.js$/.test(file)) files.add(file);
  }
  return [...files];
}

export function prepareNativeRunAssets(
  script: string, owner: AbortSignal, prepareReload?: () => Promise<boolean> | undefined
): void {
  if (owner.aborted) return;
  try {
    const workers = navigator.serviceWorker;
    if (!workers) return;
    const base = new URL('./', document.baseURI).href;
    const scriptURL = new URL(script, base).href;
    workers.addEventListener('message', async event => {
      if (event.data?.type !== 'testcenter-prepare-native-reload-v1' ||
          !workers.controller || event.source !== workers.controller ||
          workers.controller.scriptURL !== scriptURL || event.ports.length !== 1) return;
      const port = event.ports[0];
      try {
        await prepareReload?.();
      } catch {
        // The previous run may already be gone. This is not a save receipt.
      } finally {
        port.postMessage(null);
        port.close();
      }
    }, {signal: owner});
    if (!globalThis.performance?.getEntriesByType) return;
    const prepare = () => {
      const worker = workers.controller;
      if (!worker || owner.aborted || worker.scriptURL !== scriptURL) return;
      const files = firstRunChunks(base, performance.getEntriesByType('resource'));
      if (files.length) {
        try {
          worker.postMessage({type: 'testcenter-prepare-run-chunks-v1', files});
        } catch {
          // A worker can retire between the controller check and dispatch.
        }
      }
    };
    workers.addEventListener('controllerchange', prepare, {signal: owner});
    prepare();
  } catch {
    // A browser that denies worker storage can still run an online test.
  }
}
