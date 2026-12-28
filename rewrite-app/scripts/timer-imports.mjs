import "@angular/compiler";
import { registerHooks } from "node:module";
import { Injector, runInInjectionContext } from "@angular/core";
import { of } from "rxjs";
import { withWebImports } from "./test-web-module.mjs";
import saveRuntime from "../apps/web/src/native-save-runtime/runtime.js";

// The browser bundle consumes named exports from the CommonJS service worker.
export const { createRuntime, snapshot, unitLock, SYNC_TAG } = saveRuntime;

const web = new URL("../apps/web/src/app/", import.meta.url);
const base = new URL("native-participant/test-controller/", web);
let sequence = 0;

export async function loadController(ports) {
  const key = "?clock=" + ++sequence;
  const adapter = new URL("./timer-ports.mjs" + key, import.meta.url).href;
  const withClock = name => import(new URL(name + ".ts" + key, base).href);
  const external = new Set([
    "rxjs", "../util/worker.util", "../../original-participant-bookmark",
    "../interfaces/test-controller.interfaces", "../../interfaces/test-controller.interfaces",
    "../../../native-player-html"
  ]);
  return withWebImports(web, async () => {
    const hooks = registerHooks({
      resolve(name, context, next) {
        const parent = context.parentURL;
        if (parent?.startsWith(web.href) && name.endsWith("/native-save-runtime/runtime.js")) {
          return { url: import.meta.url, shortCircuit: true };
        }
        if (parent?.endsWith(key) && parent.startsWith(base.href) && external.has(name)) {
          return { url: adapter, shortCircuit: true };
        }
        return next(name, context);
      },
      load(url, context, next) {
        const loaded = next(url, context);
        if (!url.startsWith(base.href) || !url.endsWith(key)) return loaded;
        const browser = "import { performance, sessionStorage } from " + JSON.stringify(adapter) + ";\n";
        return { ...loaded, source: browser + loaded.source };
      }
    });
    try {
      (await import(adapter)).useClock(ports);
      const { TestControllerService } = await withClock("services/test-controller.service");
      const { TestControllerComponent } = await withClock("components/test-controller/test-controller.component");
      const { UnithostComponent } = await withClock("components/unithost/unithost.component");
      const { BackendService } = await import(new URL("services/backend.service.ts", base).href);
      const { TimerData } = await import(new URL("classes/test-controller.classes.ts", base).href);

      const { NativeHttpClient } = await import(new URL("../native-http-client.ts", base).href);
      const { NATIVE_RUN_TEST_ID } = await import(new URL("../native-tokens.ts", base).href);
      const { VeronaAPIService } = await import(new URL("services/verona-api.service.ts", base).href);

      function createService(http = {}, ...args) {
        const client = {
          isCurrent: true, accessSignal: new AbortController().signal,
          unitRecoveryPending$: of(false), unitStorageUnsecured$: of(false), ...http
        };
        const injector = Injector.create({ providers: [
          { provide: NativeHttpClient, useValue: client },
          { provide: NATIVE_RUN_TEST_ID, useValue: "clock-test" },
          { provide: VeronaAPIService, useValue: {} }
        ] });
        return runInInjectionContext(injector, () => new TestControllerService(...args));
      }

      // Timer fixtures control the current unit and its ownership independently.
      function NativeTestController() {
        return Object.defineProperties(createService(), {
          nativeCurrent: { writable: true },
          currentUnit: { writable: true, configurable: true }
        });
      }
      function NativeTimerBackend() { return Object.create(BackendService.prototype); }
      function NativeUnitHost() { return Object.create(UnithostComponent.prototype); }
      function NativeTimerRoot() { return Object.create(TestControllerComponent.prototype); }
      return { NativeTestController, NativeTimerBackend, NativeUnitHost, NativeTimerRoot, TimerData, createService };
    } finally {
      hooks.deregister();
    }
  });
}
