import { loadWebModule } from "./test-web-module.mjs";

export async function loadShellModules(webRoot) {
  const load = name => loadWebModule(webRoot, "rewrite-app-shell." + name);
  return {
    ...await load("types"),
    ...await load("state"),
    ...await load("state-hosts"),
    ...await load("storage")
  };
}

export function makeShell(shell) {
  let view = "home", debug = false;
  const args = {
    workspaceState: shell.createInitialShellWorkspaceState(),
    contentState: shell.createInitialShellContentState(shell.DEFAULT_SOURCE_DOCUMENT),
    runtimeState: shell.createInitialShellRuntimeState(),
    opsState: shell.createInitialShellOpsState(),
    getShowRawDebug: () => debug,
    setShowRawDebug(value) { debug = value; },
    getActiveView: () => view,
    setActiveView(value) { view = value; }
  };
  return { args, host: shell.createShellPersistenceStateHost(args) };
}
