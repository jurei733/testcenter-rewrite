import { readFileSync } from "node:fs";
import { createRequire, registerHooks } from "node:module";
import { fileURLToPath } from "node:url";

export async function loadWebModule(webRoot, name) {
  const ts = createRequire(webRoot)("typescript");
  const hooks = registerHooks({
    resolve(specifier, context, next) {
      if (context.parentURL?.startsWith(webRoot.href) && specifier.startsWith("./") && !/\.(?:js|mjs|json|ts)$/.test(specifier)) {
        return { url: new URL(specifier + ".ts", context.parentURL).href, shortCircuit: true };
      }
      return next(specifier, context);
    },
    load(url, context, next) {
      if (!url.startsWith(webRoot.href) || !url.endsWith(".ts")) return next(url, context);
      const fileName = fileURLToPath(url);
      const source = ts.transpileModule(readFileSync(fileName, "utf8"), {
        fileName, compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext }
      }).outputText;
      return { format: "module", source, shortCircuit: true };
    }
  });
  try {
    return await import(new URL(name + ".ts", webRoot).href);
  } finally {
    hooks.deregister();
  }
}
