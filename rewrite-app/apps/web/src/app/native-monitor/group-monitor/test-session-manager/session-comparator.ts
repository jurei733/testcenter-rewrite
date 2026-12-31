import type { Sort } from '@angular/material/sort';
import { type TestSession, TestSessionsSuperStates } from '../group-monitor.interfaces';
import { TestSessionUtil } from '../test-session/test-session.util';

type SessionComparator = (left: TestSession, right: TestSession) => number;
const missing = 'zzzzzzzzzz';

function loginComparator(direction: number): SessionComparator {
  return ({ data: a }, { data: b }) => {
    const left = a.loginName ?? a.personLabel ?? '';
    const right = b.loginName ?? b.personLabel ?? '';
    if (left !== right) {
      // Distinct spellings can collate equally. Keep each login's codes together.
      return (left.localeCompare(right) || (left < right ? -1 : 1)) * direction;
    }
    // Within a login both keys always ascend, even when logins descend.
    return (a.code ?? '').localeCompare(b.code ?? '') ||
      (a.nameSuffix ?? '').localeCompare(b.nameSuffix ?? '');
  };
}

function dataComparator(key: keyof TestSession['data'], direction: number): SessionComparator {
  return (a, b) => {
    const left = a.data[key] ?? missing;
    const right = b.data[key] ?? missing;
    if (left === right || typeof left === 'object' || typeof right === 'object') return 0;
    // Keep text on the hot path. Legacy numeric IDs also sort as text.
    const leftText = typeof left === 'number' ? left.toString(10) : left;
    const rightText = typeof right === 'number' ? right.toString(10) : right;
    return leftText.localeCompare(rightText) * direction;
  };
}

/** Choose the column once per sort. The caller owns the array and the live selection. */
export function sessionComparator(sort: Sort, isChecked: (session: TestSession) => boolean): SessionComparator {
  const direction = sort.direction === 'asc' ? 1 : -1;
  switch (sort.active) {
    case 'personLabel': return loginComparator(direction);
    case 'timestamp': return (a, b) => (a.data.timestamp - b.data.timestamp) * direction;
    case '_checked':
      return (a, b) => {
        const left = isChecked(a);
        return left === isChecked(b) ? 0 : left ? -direction : direction;
      };
    case '_superState':
      return (a, b) => (TestSessionsSuperStates.indexOf(a.state) - TestSessionsSuperStates.indexOf(b.state)) * direction;
    case '_currentBlock':
      return (a, b) => (a.current?.ancestor?.blockId ?? missing)
        .localeCompare(b.current?.ancestor?.blockId ?? missing) * direction;
    case '_currentUnit':
      return (a, b) => (a.current?.unit?.label ?? missing).localeCompare(b.current?.unit?.label ?? missing) * direction;
  }
  if (sort.active.startsWith('bookletState:')) {
    const key = sort.active.slice('bookletState:'.length);
    return (a, b) => (TestSessionUtil.bookletStateLabel(a, key) ?? missing)
      .localeCompare(TestSessionUtil.bookletStateLabel(b, key) ?? missing) * direction;
  }
  return dataComparator(sort.active as keyof TestSession['data'], direction);
}
