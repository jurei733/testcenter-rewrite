/** Transient navigation info only. Never encode a password result in a URL or history state. */
export const ownPasswordChanged = Symbol('ownPasswordChanged');

/** In-memory receipt for the active session. Contains no answers, key or report identifier. */
export class SavedReportNotice {
  constructor(readonly actor: AbortSignal) {}
}

/** The serving process can pin release-specific presentation for the whole page. */
export function originalUiVersion(): '19.0' | '19.2' | undefined {
  const version = globalThis.document?.head?.querySelector<HTMLMetaElement>('meta[name="testcenter-original-ui-version"]')?.content;
  return version === '19.0' || version === '19.2' ? version : undefined;
}

const reservedEntryNames = new Set([
  'r', 't', 'gm', 'sm', 'am', 'admin', 'superadmin', 'check',
  'home', 'workspace', 'operator-start', 'content', 'runtime', 'participant',
  'native-start', 'native-test', 'native-info', 'group-monitor', 'study-monitor', 'system-check', 'attachment-capture', 'attachment-manager',
  'ops', 'legal-notice', 'privacy', 'accessibility'
]);
const originalAdminLoginPath = '/ops?ui=original&legacyLogin=1';
const originalStarterBookmark = '/native-start/bookmarked-starter';
const originalRootDestinations = new Map([
  ['', '/native-start/dispatch'],
  ['r', '/native-start/dispatch'],
  ['r/route-dispatcher', '/native-start/dispatch'],
  ['r/code-input', '/native-start/dispatch'],
  ['r/starter', '/native-start/starter'],
  ['r/login', '/native-start/login'],
  ['r/admin-login', originalAdminLoginPath],
  ['r/check-starter', '/r/check-starter'],
  ['legal-notice', '/native-info/legal-notice'],
  ['privacy', '/native-info/privacy'],
  ['accessibility', '/native-info/accessibility'],
]);
const invalidSegment = (value: string) =>
  value === '.' || value === '..' || /[\/\\?#();\x00-\x1f\x7f]/.test(value);
export const legacyBookmarkQueryKey = 'legacyBookmark';
const originalResultsPath = /^\/admin\/0*[1-9]\d*\/results(?:\?|$)/;
const originalOperatorTabKey = 'testcenter:original-operator-tab';
const originalStarterRoleKey = 'testcenter:original-starter-role';
type OriginalStarterRole = 'admin' | 'native';
let originalResultsOpenedFromOperatorTab = false;

export class OriginalStarterSessionRejection {
  constructor(readonly errorId: string | null) {}
}

export function rememberOriginalStarterRole(role: OriginalStarterRole): void {
  // Original has one saved login. Only a completed sign-in changes which of
  // the Rewrite's independent sessions the old overview link should open.
  try { localStorage.setItem(originalStarterRoleKey, role); } catch {}
}

export const nativeSessionStorageKey = 'testcenter-native-monitor-session';
export const nativeSessionPurposeKey = nativeSessionStorageKey + '-purpose';

function savedParticipant(): string | null {
  try {
    if (originalUiVersion() && localStorage.getItem(nativeSessionPurposeKey) === 'participant') {
      return localStorage.getItem(nativeSessionStorageKey);
    }
  } catch { /* Without storage there is no shared bookmark. */ }
  return null;
}

export function startOriginalAdminSignIn(): () => void {
  const prior = savedParticipant();
  return () => {
    rememberOriginalStarterRole('admin');
    // IQB has one remembered sign-in. Keep the participant's active tab and
    // grant intact, and never remove a different login completed meanwhile.
    if (!prior || savedParticipant() !== prior) return;
    try {
      localStorage.removeItem(nativeSessionStorageKey);
      localStorage.removeItem(nativeSessionPurposeKey);
    } catch { /* Storage can become unavailable between reads and writes. */ }
  };
}

export function originalStarterRole(): OriginalStarterRole | null {
  try {
    const role = localStorage.getItem(originalStarterRoleKey);
    if (role === 'admin' || role === 'native') return role;
  } catch {}
  return null;
}

export function rememberOriginalOperatorTab(tab: Pick<Window, 'sessionStorage'>, active: boolean): void {
  try {
    if (active) tab.sessionStorage.setItem(originalOperatorTabKey, '1');
    else tab.sessionStorage.removeItem(originalOperatorTabKey);
  } catch { /* A browser without storage uses the fresh-document presentation. */ }
}

export function prepareOriginalResultsEntry(destination: string, tab: Pick<Window, 'history' | 'sessionStorage'>): void {
  originalResultsOpenedFromOperatorTab = false;
  if (!originalResultsPath.test(destination) || tab.history.length <= 1) return;
  try {
    originalResultsOpenedFromOperatorTab = tab.sessionStorage.getItem(originalOperatorTabKey) === '1';
  } catch { /* Entry history only affects the toolbar spacing. */ }
}

export function takeOriginalResultsEntryFromOperatorTab(): boolean {
  const previouslyOpen = originalResultsOpenedFromOperatorTab;
  originalResultsOpenedFromOperatorTab = false;
  return previouslyOpen;
}

export function originalResultsHashDestination(hash: string): string | null {
  const destination = originalParticipantBookmark(hash);
  return destination && originalResultsPath.test(destination) ? destination + '&ui=original' : null;
}

export function originalRunUnitDestination(hash: string, testId: string): string | null {
  const path = originalParticipantBookmark(hash)?.split('?', 1)[0];
  if (!path) return null;
  const unit = /^\/native-test\/([1-9]\d*)\/u\/[1-9]\d*$/.exec(path);
  return unit?.[1] === testId ? path : null;
}

function protectedDestination(path: string): string | null {
  if (path === '/t/status') return '/native-test/status';
  const study = /^\/sm\/0*([1-9]\d*)$/.exec(path);
  if (study) return '/study-monitor/' + study[1];
  if (/^\/am\/[^/]+(?:\/(?:attachment-overview|capture-image))?$/.test(path)) {
    return path.replace(/^\/am\//, '/attachment-manager/');
  }
  if (/^\/t\/[1-9]\d*(?:\/(?:status|u\/[1-9]\d*))?$/.test(path)) {
    return path.replace(/^\/t\//, '/native-test/');
  }
  if (/^\/gm\/[^/]+(?:\/[^/]+)?$/.test(path)) {
    return path.replace(/^\/gm\//, '/group-monitor/');
  }
  return null;
}

function originalSystemCheckBookmark(path: string): string | null {
  const match = /^\/check\/0*([1-9]\d*)\/([^/]+)(?:\/([wnuqr]))?$/.exec(path);
  if (!match) return null;
  const [, workspace, check, step = 'w'] = match;
  // The Original guards later steps until the current document has loaded a check.
  return step === 'w' ? `/check/${workspace}/${check}/w` : '/native-start/dispatch';
}

export function originalParticipantBookmark(hash: string): string | null {
  const path = hash.split('?', 1)[0];
  const login = /^#\/r\/login(?:\/([^/?#]+))?\/?$/.exec(hash);
  const direct = /^#\/([^/?#;]+)$/.exec(hash);
  try {
    if (path?.startsWith('#/')) {
      const segments = path.slice(2).replace(/([^/])\/$/, '$1').split('/').map(decodeURIComponent);
      if (segments.every(segment => !invalidSegment(segment))) {
        const entry = segments.join('/');
        const destination = entry === 'r/starter'
          ? originalStarterBookmark
          : originalRootDestinations.get(entry);
        if (destination) return destination;
        const encodedPath = '/' + segments.map(encodeURIComponent).join('/');
        const check = originalSystemCheckBookmark(encodedPath);
        if (check) return check;
        const operatorBookmark = /^\/(?:admin\/[^/]+|superadmin)(?:\/[^/]+)*$/.test(encodedPath);
        const protectedPath = operatorBookmark ? encodedPath : protectedDestination(encodedPath);
        if (protectedPath) return protectedPath + '?' + new URLSearchParams({[legacyBookmarkQueryKey]: '1'});
      }
    }
    if (login) {
      return login[1]
        ? '/native-start/login?' + new URLSearchParams({returnTo: decodeURIComponent(login[1])})
        : '/native-start/login';
    }
    if (!direct?.[1]) return null;
    const name = decodeURIComponent(direct[1]);
    if (reservedEntryNames.has(name) || invalidSegment(name)) return null;
    return '/native-start/direct?' + new URLSearchParams({name});
  } catch {
    return null;
  }
}

export function originalMissingRouteBookmark(hash: string): string | null {
  const nested = /^#\/([^/?#]+)\/([^/?#]+)/.exec(hash);
  if (!nested) return null;
  try {
    const first = decodeURIComponent(nested[1]!);
    const second = decodeURIComponent(nested[2]!);
    if (reservedEntryNames.has(first) && (first !== 'r' || originalRootDestinations.has('r/' + second))) return null;
    return '/native-start/not-found?' + new URLSearchParams({path: hash.slice(1)});
  } catch {
    return null;
  }
}

export function originalParticipantReturnPath(target: string): string {
  const [path, ...queryParts] = target.split('?');
  if (!path?.startsWith('/')) return '/native-start';
  try {
    if (path.split('/').some(segment => invalidSegment(decodeURIComponent(segment)))) return '/native-start';
  } catch {
    return '/native-start';
  }
  const root = originalRootDestinations.get(path.slice(1).replace(/([^/])\/$/, '$1'));
  if (root && root !== '/r/check-starter') return root;
  const protectedPath = protectedDestination(path);
  if (!protectedPath && !/^\/(?:r\/check-starter|check\/[^/]+\/[^/]+(?:\/[wnuqr])?)$/.test(path)) {
    return '/native-start';
  }
  const destination = protectedPath ?? path;
  return queryParts.length ? destination + '?' + queryParts.join('?') : destination;
}

export function isExplicitOriginalAdminLogin(url: string): boolean {
  const [path, query] = url.split('?', 2);
  return path === '/ops' && new URLSearchParams(query).get('legacyLogin') === '1';
}
