import { createHash } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import { join, sep } from "node:path";

// An entry point no longer contains the complete service or request handler.
// Record both the checked-in source and the actual JavaScript used by the server.
const serverProjects = [
  "apps/api", "packages/application", "packages/contracts", "packages/domain",
  "packages/memory-store", "packages/file-store", "packages/sqlite-store",
  "packages/postgres-store", "packages/store-shared"
];

export async function serverModulePaths(app, projects = serverProjects) {
  const paths = ["scripts/server-module-digests.mjs"];
  for (const project of projects) {
    // Shared row readers are compiled independently into both adapters.
    const owners = project === "packages/store-shared"
      ? ["packages/sqlite-store", "packages/postgres-store"]
      : [project];
    const files = await readdir(join(app, project, "src"), { recursive: true });
    for (const file of files.sort()) {
      const relative = file.split(sep).join("/");
      if (!relative.endsWith(".ts") || /\.(test|d)\.ts$/.test(relative)) continue;
      if (project === "apps/api" && relative.startsWith("integration/")) continue;
      const source = project + "/src/" + relative;
      paths.push(source);
      for (const owner of owners) paths.push(owner + "/dist/" + source.slice(0, -3) + ".js");
    }
  }
  return paths;
}

export async function fileDigests(app, paths) {
  const files = [...new Set(paths)];
  const entries = [];
  // Bound open file descriptors independently of the number of modules.
  for (let offset = 0; offset < files.length; offset += 32) {
    const batch = files.slice(offset, offset + 32);
    entries.push(...await Promise.all(batch.map(async file => {
      const bytes = await readFile(join(app, file));
      return [file, createHash("sha256").update(bytes).digest("hex")];
    })));
  }
  return Object.fromEntries(entries);
}
