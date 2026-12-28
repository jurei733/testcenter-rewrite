import type { NativeTimerClock } from '../services/backend.service';

interface Display {
  startedAt: string;
  expiresAt?: string | null;
  displayedSeconds: number;
}

export interface PausedTimerDisplay extends Display {
  testletKey: string;
  expiresAt?: string;
}

export interface VisibleTimer {
  startedAt: string;
  expiresAt: string | null;
  exitPhase?: string;
  data: { id: string };
}

export function pausedClockHint(saved: Display | undefined) {
  if (saved && typeof saved.startedAt === 'string' && saved.startedAt.length <= 32 &&
      typeof saved.expiresAt === 'string' && saved.expiresAt.length <= 32 &&
      Number.isSafeInteger(saved.displayedSeconds) && saved.displayedSeconds >= 0) {
    return { startedAt: saved.startedAt, expiresAt: saved.expiresAt, displayedSeconds: saved.displayedSeconds };
  }
  return undefined;
}

export function shouldReenterClock(
  clock: NativeTimerClock, testletId: string, changedUnit: boolean, mode: { forceTimeRestrictions: boolean }
): boolean {
  return clock.testletKey === testletId && changedUnit && !mode.forceTimeRestrictions &&
    (clock.status === 'expired' || clock.status === 'cancelled');
}

// The running subscription owns one specific phase. Even a matching deadline
// does not transfer that ownership to a new exit confirmation.
export function timerEntryAction(
  clock: NativeTimerClock, testletId: string, visible?: VisibleTimer
): 'keep' | 'pause' | 'finish' | 'start' {
  if (clock.testletKey !== testletId || !Number.isSafeInteger(clock.remainingMilliseconds) || clock.remainingMilliseconds < 0) {
    throw new Error('Ungültige serverseitige Testzeit.');
  }
  if (visible?.data.id === testletId && clock.status === 'running' && clock.remainingMilliseconds > 0 &&
      visible.startedAt === clock.startedAt && visible.expiresAt === clock.expiresAt && visible.exitPhase === clock.exitPhase) {
    return 'keep';
  }
  if (clock.status === 'paused') return 'pause';
  if (clock.status !== 'running' || clock.remainingMilliseconds === 0) return 'finish';
  return 'start';
}

export function countdownBalance(
  deadline: number, now: number, resumedDisplayBudget: number | undefined, elapsedTicks: number
) {
  const remaining = Math.max(0, Math.ceil((deadline - now) / 1000));
  const displayBalance = resumedDisplayBudget === undefined ? undefined : Math.min(remaining, resumedDisplayBudget - elapsedTicks);
  return { remaining, displayBalance };
}
