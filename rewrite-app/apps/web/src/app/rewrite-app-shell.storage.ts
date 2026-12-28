import { storedShellKeys, type PersistedShellState } from "./rewrite-app-shell.persistence-fields";

export type ShellPersistenceTarget = PersistedShellState;

export function createPersistedShellState(target: ShellPersistenceTarget): PersistedShellState {
  const snapshot = {} as PersistedShellState;
  function copy<Key extends keyof PersistedShellState>(key: Key): void {
    snapshot[key] = target[key];
  }
  for (const key of storedShellKeys) {
    if (key === "sourceDocument" || key === "entryRosterText") {
      snapshot[key] = redactSensitiveRosterSource(target[key]);
    } else {
      copy(key);
    }
  }
  return snapshot;
}

const hydrateString = (value: unknown, fallback: string): string => {
  if (typeof value === "string") {
    return value;
  }

  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }

  return fallback;
};

const redactSensitiveRosterSource = (source: string): string => {
  if (!source.trim()) {
    return source;
  }

  const mayContainRosterPassword =
    /\b(?:pw|password)\s*=|["'](?:password|pw|passwort|kennwort|secret|accesscode|accesskey)["']\s*:|(?:^|[\t,;])(?:password|pw|passwort|kennwort|secret|accesscode|accesskey)(?:[\t,;]|$)/im.test(
      source
    );
  if (!mayContainRosterPassword) {
    return source;
  }
  return "";
};

export function applyHydratedShellState(
  target: ShellPersistenceTarget,
  snapshot: Partial<PersistedShellState>
): void {
  function restore<Key extends keyof PersistedShellState>(key: Key): void {
    target[key] = snapshot[key] ?? target[key];
  }
  for (const key of storedShellKeys) {
    switch (key) {
      case "monitorTargetUnitKey":
        target[key] = hydrateString(snapshot[key], hydrateString(snapshot.currentUnitKey, target[key]));
        break;
      case "adminCreateMonitorBookletVisibility":
      case "adminRoleMonitorBookletVisibility": {
        const visibility = hydrateString(snapshot[key], target[key]);
        target[key] = visibility === "collapsed" || visibility === "hidden" ? visibility : "visible";
        break;
      }
      case "autoRefreshEnabled":
      case "autoRefreshSeconds":
      case "forceActivation":
      case "adminSessionStatusFilter":
      case "adminCreateRole":
      case "adminCreateAccessMode":
      case "adminRoleRole":
      case "adminRoleAccessMode":
      case "adminStatusValue":
      case "showRawDebug":
      case "activeView":
        restore(key);
        break;
      default:
        target[key] = hydrateString(snapshot[key], target[key]);
    }
  }
}
