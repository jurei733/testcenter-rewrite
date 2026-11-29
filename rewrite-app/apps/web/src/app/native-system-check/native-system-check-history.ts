import type { NativeSystemCheckDraft } from './native-system-check-context';

import { systemCheckDraftStorageKey as storageKey } from '../native-monitor/native-session.service';
const entryKey = 'nativeSystemCheckEntry';
const handoffFragment = '#system-check-handoff=';

type Entry = { run: string; pathname: string };
type PendingEntry = { pathname: string; from?: string; nonce?: string };
export type SystemCheckHistory = {
  run: string;
  checkPath: string;
  token: string;
  draft: NativeSystemCheckDraft;
  pending?: PendingEntry;
  measurementEntry?: string;
};

export function readSystemCheckHistory(): SystemCheckHistory | undefined {
  try {
    const history = JSON.parse(sessionStorage.getItem(storageKey) ?? 'null') as SystemCheckHistory | null;
    if (history?.run && history.draft) return history;
  } catch { /* A missing or unreadable record cannot resume a check. */ }
  return undefined;
}

export function writeSystemCheckHistory(history: SystemCheckHistory): void {
  sessionStorage.setItem(storageKey, JSON.stringify(history));
}

export function discardSystemCheckHistory(run?: string): void {
  try {
    if (!run || readSystemCheckHistory()?.run === run) sessionStorage.removeItem(storageKey);
  } catch { /* Storage can be unavailable. */ }
}

function browserNavigation() {
  return (window as Window & { navigation?: {
    currentEntry: NavigationHistoryEntry | null;
    activation?: NavigationActivation | null;
    entries(): NavigationHistoryEntry[];
    traverseTo(key: string): { committed: Promise<unknown>; finished: Promise<unknown> };
  } }).navigation;
}

export function systemCheckEntryState(run: string, pathname: string): Record<string, Entry> {
  return { [entryKey]: { run, pathname } };
}

export function isSystemCheckHistoryEntry(run: string): boolean {
  const entry = window.history.state?.[entryKey] as Entry | undefined;
  return entry?.run === run && entry.pathname === window.location.pathname;
}

export function createSystemCheckHandoff(destination: URL): PendingEntry {
  const navigation = browserNavigation();
  const from = navigation && 'activation' in navigation ? navigation.currentEntry?.key : undefined;
  if (from) return { pathname: destination.pathname, from };

  // A single-use fragment binds the initial load on browsers without NavigationActivation.
  const nonce = crypto.randomUUID();
  destination.hash = handoffFragment + nonce;
  return { pathname: destination.pathname, nonce };
}

export function attachSystemCheckHistoryEntry(history: SystemCheckHistory): void {
  const url = new URL(window.location.href);
  if (url.hash.startsWith(handoffFragment)) url.hash = '';
  window.history.replaceState({
    ...window.history.state, ...systemCheckEntryState(history.run, url.pathname)
  }, '', url);
}

export function claimSystemCheckHistoryEntry(history: SystemCheckHistory): boolean {
  if (isSystemCheckHistoryEntry(history.run)) {
    if (history.pending) {
      delete history.pending;
      writeSystemCheckHistory(history);
    }
    return true;
  }
  const pending = history.pending;
  if (pending?.pathname !== window.location.pathname) return false;
  const activation = browserNavigation()?.activation;
  const matchesHandoff = pending.from
    ? (activation?.navigationType === 'push' || activation?.navigationType === 'replace') && activation.from?.key === pending.from
    : !!pending.nonce && window.location.hash === handoffFragment + pending.nonce;
  if (!matchesHandoff) return false;
  attachSystemCheckHistoryEntry(history);
  delete history.pending;
  writeSystemCheckHistory(history);
  return true;
}

export function currentSystemCheckEntryKey(): string | undefined {
  return browserNavigation()?.currentEntry?.key;
}

export async function returnToSystemCheckMeasurement(key: string | undefined, pathname: string): Promise<boolean> {
  const navigation = browserNavigation();
  const source = navigation?.entries().find(entry => entry.key === key);
  if (!navigation || !source) return false;
  // Referrer-Policy can hide a different document's URL. The key was recorded
  // after the matching measurement route claimed its history entry.
  if (source.url && new URL(source.url).pathname !== pathname) return false;
  const { committed, finished } = navigation.traverseTo(source.key);
  void finished.catch(() => undefined);
  return committed.then(() => true, () => false);
}
