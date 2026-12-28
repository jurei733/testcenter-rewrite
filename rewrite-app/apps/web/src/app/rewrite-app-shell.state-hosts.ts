import {
  scopeFields,
  sourceFields,
  runtimeFields,
  workspaceFields,
  activationFields,
  operationFields
} from "./rewrite-app-shell.persistence-fields";
import type { WritableSignal } from "@angular/core";

import type { ApiErrorLike } from "./rewrite-app-api.service";
import type { ShellLifecycleHost } from "./rewrite-app-shell.lifecycle";
import type { ShellRequestStateHost } from "./rewrite-app-shell.request-state";
import type {
  ShellContentState,
  ShellOpsState,
  ShellRuntimeState,
  ShellWorkspaceState
} from "./rewrite-app-shell.state";
import type { ShellPersistenceTarget } from "./rewrite-app-shell.storage";
import type { AppView } from "./rewrite-app-shell.types";

export function createShellLifecycleStateHost(args: {
  workspaceState: ShellWorkspaceState;
  contentState: ShellContentState;
  runtimeState: ShellRuntimeState;
  opsState: ShellOpsState;
  getActiveView(): AppView;
  setActiveView(nextValue: AppView): void;
  getAutoRefreshHandle(): number | null;
  setAutoRefreshHandle(nextValue: number | null): void;
  getAutoRefreshInFlight(): boolean;
  setAutoRefreshInFlight(nextValue: boolean): void;
  isForegroundRequestActive(): boolean;
  refreshWorkspaceOverview(quiet?: boolean): Promise<void>;
  refreshContentReads(quiet?: boolean): Promise<void>;
  refreshRuntimeReads(quiet?: boolean): Promise<void>;
  refreshOperationalDiagnostics(quiet?: boolean): Promise<void>;
}): ShellLifecycleHost {
  return {
    get activeView() {
      return args.getActiveView();
    },
    set activeView(nextValue) {
      args.setActiveView(nextValue);
    },
    get workspaceLoaded() {
      return args.workspaceState.workspaceLoaded;
    },
    set workspaceLoaded(nextValue) {
      args.workspaceState.workspaceLoaded = nextValue;
    },
    get contentLoaded() {
      return args.contentState.contentLoaded;
    },
    set contentLoaded(nextValue) {
      args.contentState.contentLoaded = nextValue;
    },
    get runtimeLoaded() {
      return args.runtimeState.runtimeLoaded;
    },
    set runtimeLoaded(nextValue) {
      args.runtimeState.runtimeLoaded = nextValue;
    },
    get monitorConnectionStatus() {
      return args.runtimeState.monitorConnectionStatus;
    },
    get diagnosticsLoaded() {
      return args.opsState.diagnosticsLoaded;
    },
    set diagnosticsLoaded(nextValue) {
      args.opsState.diagnosticsLoaded = nextValue;
    },
    get autoRefreshEnabled() {
      return args.workspaceState.autoRefreshEnabled;
    },
    set autoRefreshEnabled(nextValue) {
      args.workspaceState.autoRefreshEnabled = nextValue;
    },
    get autoRefreshSeconds() {
      return args.workspaceState.autoRefreshSeconds;
    },
    set autoRefreshSeconds(nextValue) {
      args.workspaceState.autoRefreshSeconds = nextValue;
    },
    get autoRefreshHandle() {
      return args.getAutoRefreshHandle();
    },
    set autoRefreshHandle(nextValue) {
      args.setAutoRefreshHandle(nextValue);
    },
    get autoRefreshInFlight() {
      return args.getAutoRefreshInFlight();
    },
    set autoRefreshInFlight(nextValue) {
      args.setAutoRefreshInFlight(nextValue);
    },
    get foregroundRequestActive() {
      return args.isForegroundRequestActive();
    },
    refreshWorkspaceOverview: args.refreshWorkspaceOverview,
    refreshContentReads: args.refreshContentReads,
    refreshRuntimeReads: args.refreshRuntimeReads,
    refreshOperationalDiagnostics: args.refreshOperationalDiagnostics
  };
}

export function createShellPersistenceStateHost(args: {
  workspaceState: ShellWorkspaceState;
  contentState: ShellContentState;
  runtimeState: ShellRuntimeState;
  opsState: ShellOpsState;
  getActiveView(): AppView;
  setActiveView(nextValue: AppView): void;
  getShowRawDebug(): boolean;
  setShowRawDebug(nextValue: boolean): void;
}): ShellPersistenceTarget {
  const target = {} as ShellPersistenceTarget;
  // Access the live state on every read and write, including after a session change.
  function connect<State, Key extends keyof State>(
    state: () => State,
    keys: readonly Key[]
  ): void {
    for (const key of keys) {
      Object.defineProperty(target, key, {
        enumerable: true,
        configurable: true,
        get: () => state()[key],
        set: (value: State[Key]) => { state()[key] = value; }
      });
    }
  }

  connect(() => args.workspaceState, scopeFields);
  connect(() => args.contentState, sourceFields);
  connect(() => args.runtimeState, runtimeFields);
  connect(() => args.workspaceState, workspaceFields);
  connect(() => args.contentState, activationFields);
  connect(() => args.opsState, operationFields);
  return Object.defineProperties(target, {
    showRawDebug: {
      enumerable: true,
      configurable: true,
      get: () => args.getShowRawDebug(),
      set: (value: boolean) => args.setShowRawDebug(value)
    },
    activeView: {
      enumerable: true,
      configurable: true,
      get: () => args.getActiveView(),
      set: (value: AppView) => args.setActiveView(value)
    }
  });
}

export function createShellRequestStateHost(args: {
  getForegroundRequestDepth(): number;
  setForegroundRequestDepth(nextValue: number): void;
  activeRequestLabel: WritableSignal<string | null>;
  errorMessage: WritableSignal<string | null>;
  lastApiError: WritableSignal<ApiErrorLike | null>;
  responseMeta: WritableSignal<string>;
  lastResponse: WritableSignal<string>;
  renderVersion: WritableSignal<number>;
}): ShellRequestStateHost {
  return {
    get foregroundRequestDepth() {
      return args.getForegroundRequestDepth();
    },
    set foregroundRequestDepth(nextValue) {
      args.setForegroundRequestDepth(nextValue);
    },
    activeRequestLabel: args.activeRequestLabel,
    errorMessage: args.errorMessage,
    lastApiError: args.lastApiError,
    responseMeta: args.responseMeta,
    lastResponse: args.lastResponse,
    renderVersion: args.renderVersion
  };
}
