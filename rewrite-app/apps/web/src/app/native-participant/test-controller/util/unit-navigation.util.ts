import type { UnitNavigationTarget } from '../interfaces/test-controller.interfaces';

type RelativeTarget = 'first' | 'previous' | 'next' | 'last';

type UnitNavigation =
  | { kind: 'error'; flush: string }
  | { kind: 'pause'; flush: string }
  | { kind: 'relative'; target: RelativeTarget; flush: string }
  | { kind: 'end' | 'direct' };

// A bare alias (including "next") is a direct destination. Only the player
// commands have special meaning. Keep the existing flush IDs for each command.
export function resolveUnitNavigation(request: string, commands: typeof UnitNavigationTarget): UnitNavigation {
  const flush = (direction: RelativeTarget) => 'setUnitNavigationRequest(' + request + ' ' + direction.toUpperCase();
  switch (request) {
  case commands.ERROR: return { kind: 'error', flush: flush('next') };
  case commands.PAUSE: return { kind: 'pause', flush: flush('next') };
  case commands.NEXT: return { kind: 'relative', target: 'next', flush: flush('next') };
  case commands.PREVIOUS: return { kind: 'relative', target: 'previous', flush: flush('previous') };
  case commands.FIRST: return { kind: 'relative', target: 'first', flush: flush('first') };
  case commands.LAST: return { kind: 'relative', target: 'last', flush: flush('last') };
  case commands.END: return { kind: 'end' };
  default: return { kind: 'direct' };
  }
}
