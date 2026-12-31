import { existsSync, readFileSync } from "node:fs";
import { createRequire, registerHooks } from "node:module";
import { fileURLToPath } from "node:url";

const compiled = new Map();

// Node runs these tests without the Angular bundler. Keep resolution scoped to the
// application. Each test process reads a single revision of the source tree.
export async function withWebImports(webRoot, run) {
  const ts = createRequire(webRoot)("typescript");
  const hooks = registerHooks({
    resolve(specifier, context, next) {
      if (context.parentURL?.startsWith(webRoot.href) && specifier.startsWith(".")) {
        // The web bundler exposes named exports for this classic service worker.
        if (specifier.endsWith("/native-save-runtime/runtime.js")) {
          return {url: new URL("./test-native-save-runtime.mjs", import.meta.url).href, shortCircuit: true};
        }
        for (const suffix of [".ts", "/index.ts"]) {
          const url = new URL(specifier + suffix, context.parentURL);
          if (existsSync(url)) return { url: url.href, shortCircuit: true };
        }
      }
      return next(specifier, context);
    },
    load(url, context, next) {
      if (!url.startsWith(webRoot.href)) return next(url, context);
      const fileName = fileURLToPath(url);
      if (fileName.endsWith(".json")) {
        const json = JSON.parse(readFileSync(fileName, "utf8"));
        return { format: "module", source: "export default " + JSON.stringify(json), shortCircuit: true };
      }
      if (!fileName.endsWith(".ts")) return next(url, context);
      if (!compiled.has(fileName)) {
        const { outputText } = ts.transpileModule(readFileSync(fileName, "utf8"), {
          fileName,
          compilerOptions: {
            target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext,
            experimentalDecorators: true, useDefineForClassFields: false
          }
        });
        compiled.set(fileName, outputText);
      }
      return { format: "module", source: compiled.get(fileName), shortCircuit: true };
    }
  });
  try {
    return await run();
  } finally {
    hooks.deregister();
  }
}

export function loadWebModule(webRoot, name) {
  return withWebImports(webRoot, () => import(new URL(name + ".ts", webRoot).href));
}
