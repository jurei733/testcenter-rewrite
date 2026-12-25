import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import ts from "typescript";
import { originalTestcenterSupportedBrowsers } from "@testcenter-rewrite-app/contracts";

test("the native participant and application use the same Original browser policy", () => {
  const policy = new URL(
    "../apps/web/src/app/native-participant/shared/services/browsers.json", import.meta.url
  );
  assert.deepEqual(JSON.parse(readFileSync(policy, "utf8")).browsers, originalTestcenterSupportedBrowsers);
});

const dataModule = source => `data:text/javascript;base64,${Buffer.from(source).toString("base64")}`;
// Stub only Angular's decorator/signal storage. The production service and
// actual browser policy/custom-text contracts execute unchanged.
const angular = dataModule(`
  export const Injectable = () => target => target;
  export const signal = initial => {
    let value = initial; const read = () => value;
    read.set = next => { value = next; }; return read;
  };
`);
const transpile = file => ts.transpileModule(readFileSync(new URL(
  "../apps/web/src/app/" + file + ".ts", import.meta.url), "utf8"), {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, experimentalDecorators: true }
}).outputText;
const bookmark = dataModule(transpile("native-participant/original-participant-bookmark"));
const source = transpile("browser-compatibility.service")
  .replace('"./native-participant/original-participant-bookmark"', JSON.stringify(bookmark))
  .replace('"@angular/core"', JSON.stringify(angular))
  .replace('"@testcenter-rewrite-app/contracts"', JSON.stringify(import.meta.resolve("@testcenter-rewrite-app/contracts")));
const { BrowserCompatibilityService } = await import(dataModule(source));
const serviceFor = userAgent => {
  const navigator = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  try {
    Object.defineProperty(globalThis, "navigator", { configurable: true, value: { userAgent } });
    return new BrowserCompatibilityService();
  } finally {
    if (navigator) Object.defineProperty(globalThis, "navigator", navigator);
    else delete globalThis.navigator;
  }
};

test("the login warning follows the release selected by the document", () => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, "document");
  try {
    for (const [content, minimum] of [["19.0", 153], ["19.2", 157], ["", 157]]) {
      Object.defineProperty(globalThis, "document", { configurable: true, value: {
        head: {querySelector: selector => selector === 'meta[name="testcenter-original-ui-version"]' ? {content} : null}
      } });
      for (const major of [152, 153, 156, 157]) {
        const service = serviceFor(`Mozilla/5.0 Chrome/${major}.0.12.3 Safari/537.36`);
        assert.equal(Boolean(service.originalWarning), major < minimum, content + " Chrome " + major);
      }
    }
  } finally {
    if (previous) Object.defineProperty(globalThis, "document", previous);
    else delete globalThis.document;
  }
});

test("Original browser label uses three-part semver without changing Rewrite's raw identity", () => {
  const service = serviceFor("Mozilla/5.0 Chrome/147.0.0.0 Safari/537.36");
  const native = service.warning;
  assert.equal(native.version, "147.0.0.0");
  assert.match(native.message, /Chrome 147\.0\.0\.0/u);
  assert.equal(service.originalWarning.version, "147.0.0");
  assert.match(service.originalWarning.message, /Chrome 147\.0\.0 ist/u);
  assert.deepEqual(service.warning, native);
});

test("Original browser presentation pads short versions and preserves unknown identities", () => {
  for (const [ua, version] of [["Firefox/1", "1.0.0"], ["Version/1.2 Safari/1", "1.2.0"], ["unidentified", "unknown"]]) {
    const service = serviceFor(ua);
    assert.equal(service.originalWarning.version, version);
    assert.equal(service.originalWarning.browser, service.warning.browser);
  }
});

test("custom warning text updates both presentations with their respective version", () => {
  const service = serviceFor("Chrome/147.1.2.3");
  service.setCustomTexts({ login_unsupportedBrowser: "Browser: %s / Version: %s" });
  assert.equal(service.warning.message, "Browser: Chrome / Version: 147.1.2.3");
  assert.equal(service.originalWarning.message, "Browser: Chrome / Version: 147.1.2");
  service.setCustomTexts({});
  assert.match(service.originalWarning.message, /Ihr Browser Chrome 147\.1\.2 ist/u);
});

test("presentation never introduces warnings for supported browsers or absent user agents", () => {
  for (const ua of ["Chrome/999.0.0.0", ""]) {
    const service = serviceFor(ua);
    assert.equal(service.warning, null);
    assert.equal(service.originalWarning, null);
  }
});
