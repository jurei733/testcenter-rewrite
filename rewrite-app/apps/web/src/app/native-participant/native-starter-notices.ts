// The run's toast service retires with its iframe. Only advisory messages
// from an approved leave belong on the returning participant's starter.
type Pending = {navigationId: number; notices: {text: string; expires: number}[]};
const pending = new WeakMap<AbortSignal, Pending>();

export function rememberStarterNotice(owner: AbortSignal, navigationId: number, text: string, now = performance.now()): void {
  if (owner.aborted) return;
  const previous = pending.get(owner);
  const notices = previous?.navigationId === navigationId ? previous.notices : [];
  notices.push({text, expires: now + 5000});
  pending.set(owner, {navigationId, notices});
}

export function takeStarterNotices(owner: AbortSignal, navigationId: number, now = performance.now()) {
  const saved = pending.get(owner);
  if (owner.aborted || saved?.navigationId !== navigationId) return [];
  pending.delete(owner);
  return saved.notices.filter(entry => entry.expires > now)
    .map(entry => ({text: entry.text, remaining: entry.expires - now}));
}
