import type { Booklet, NavigationDirection, NavigationLeaveRestrictionValue, Unit } from '../interfaces/test-controller.interfaces';
import { type VeronaNavigationDeniedReason, VeronaProgressIncompleteValues } from '../interfaces/verona.interfaces';

function required(level: NavigationLeaveRestrictionValue | undefined, direction: NavigationDirection): boolean {
  return level === 'ALWAYS' || (level === 'ON' && direction === 'forward');
}

/** The first denial is shown first. Missing response progress is not a reported incomplete response. */
export function unitCompletenessReasons(
  unit: Pick<Unit, 'parent' | 'lockedAfterLeaving' | 'state'>,
  direction: NavigationDirection,
  config: Pick<Booklet['config'], 'force_presentation_complete' | 'force_response_complete'> | undefined
): VeronaNavigationDeniedReason[] {
  if (unit.parent.locked || unit.lockedAfterLeaving) return [];

  const reasons: VeronaNavigationDeniedReason[] = [];
  const local = unit.parent.restrictions?.denyNavigationOnIncomplete;
  if (required(local?.presentation || config?.force_presentation_complete, direction) &&
      unit.state.PRESENTATION_PROGRESS !== 'complete') {
    reasons.push('presentationIncomplete');
  }
  if (required(local?.response || config?.force_response_complete, direction) &&
      unit.state.RESPONSE_PROGRESS && VeronaProgressIncompleteValues.includes(unit.state.RESPONSE_PROGRESS)) {
    reasons.push('responsesIncomplete');
  }
  return reasons;
}
