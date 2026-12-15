/** Native Monitor jumps can keep an inherited deadline even if it expires before delivery. */
export const originalGotoKeepInheritedTimer = 'keep-inherited-timer';

/** Literal native profile wire shape. Missing authored attributes stay empty. */
export type OriginalMonitorProfile = {
  id: string; label: string;
  settings: {hiddenControls?: string; blockColumn: string; unitColumn: string; view: string; groupColumn: string;
    bookletColumn: string; bookletStatesColumns: string; autoselectNextBlock: 'yes' | 'no'};
  filters: {target: string; value: string; subValue: string; label: string; type: string; not: boolean}[];
  filtersEnabled: {pending: string; locked: string};
};

const object = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);
const strings = (value: unknown, names: string[]) =>
  object(value) && names.every(name => typeof value[name] === 'string');

export function isOriginalMonitorProfile(value: unknown): value is OriginalMonitorProfile {
  if (!object(value) || typeof value.id !== 'string' || typeof value.label !== 'string') return false;
  const {settings, filters, filtersEnabled} = value;
  return object(settings) && strings(settings, ['blockColumn','unitColumn','view','groupColumn','bookletColumn','bookletStatesColumns']) &&
    (settings.hiddenControls === undefined || typeof settings.hiddenControls === 'string') &&
    (settings.autoselectNextBlock === 'yes' || settings.autoselectNextBlock === 'no') &&
    strings(filtersEnabled, ['pending','locked']) && Array.isArray(filters) && filters.every(filter =>
      strings(filter, ['target','value','subValue','label','type']) && typeof filter.not === 'boolean');
}
