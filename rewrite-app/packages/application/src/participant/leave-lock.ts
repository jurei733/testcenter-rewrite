import type {
  ContentRelease,
  ContentReleaseBookletEntry,
  ParticipantCurrentRunState,
  ParticipantTestLogEntryInput,
  SourcePackageTestletEntry,
  TestRun
} from "@testcenter-rewrite-app/domain";
import { normalizeTestRun } from "../participant-run-projection.js";

export const isUnitLeaveLocked = (
  booklet: ContentReleaseBookletEntry | undefined,
  testRun: TestRun,
  unitKey: string | null
): boolean => {
  if (!booklet || !unitKey || testRun.monitorNavigationUnlocked) {
    return false;
  }
  if ((testRun.lockedUnitKeys ?? []).includes(unitKey)) {
    return true;
  }
  const unit = booklet.unitEntries.find(candidate => candidate.unitKey === unitKey);
  const lockedTestlets = new Set(testRun.lockedTestletKeys ?? []);
  return (unit?.testletPath ?? []).some(testletKey =>
    lockedTestlets.has(testletKey)
  );
};

export const resolveCurrentLeaveLock = (
  booklet: ContentReleaseBookletEntry | undefined,
  testRun: TestRun,
  targetUnitKey: string | null
): {
  testlet: SourcePackageTestletEntry;
  unit: NonNullable<ContentReleaseBookletEntry["unitEntries"][number]>;
  scope: "unit" | "testlet";
  confirm: boolean;
} | null => {
  if (!booklet || !testRun.currentUnitKey || testRun.monitorNavigationUnlocked) {
    return null;
  }
  const currentUnit = booklet.unitEntries.find(
    candidate => candidate.unitKey === testRun.currentUnitKey
  );
  const parentTestletKey = currentUnit?.testletPath?.at(-1);
  const testlet = booklet.testletEntries?.find(
    candidate => candidate.testletKey === parentTestletKey
  );
  const restriction = testlet?.restrictions?.lockAfterLeaving;
  if (!currentUnit || !testlet || !restriction) {
    return null;
  }
  if (!targetUnitKey) {
    return {
      testlet,
      unit: currentUnit,
      scope: restriction.scope,
      confirm: restriction.confirm
    };
  }
  if (targetUnitKey === currentUnit.unitKey) {
    return null;
  }
  if (restriction.scope === "testlet") {
    const targetUnit = booklet.unitEntries.find(
      candidate => candidate.unitKey === targetUnitKey
    );
    if (targetUnit?.testletPath?.at(-1) === testlet.testletKey) {
      return null;
    }
  }
  return {
    testlet,
    unit: currentUnit,
    scope: restriction.scope,
    confirm: restriction.confirm
  };
};

export const activateCurrentLeaveLock = (
  testRun: TestRun,
  leaveLock: NonNullable<ReturnType<typeof resolveCurrentLeaveLock>>
): TestRun =>
  normalizeTestRun({
    ...testRun,
    ...(leaveLock.scope === "testlet"
      ? {
          lockedTestletKeys: [
            ...(testRun.lockedTestletKeys ?? []),
            leaveLock.testlet.testletKey
          ]
        }
      : {
          lockedUnitKeys: [
            ...(testRun.lockedUnitKeys ?? []),
            leaveLock.unit.unitKey
          ]
        })
  });

export const buildLeaveLockTestStateEntry = (input: {
  booklet: ContentReleaseBookletEntry | undefined;
  testRun: TestRun;
  leaveLock: NonNullable<ReturnType<typeof resolveCurrentLeaveLock>>;
  timestamp: number;
}): ParticipantTestLogEntryInput => ({
  key:
    input.leaveLock.scope === "testlet"
      ? "TESTLETS_LOCKED_AFTER_LEAVE"
      : "UNITS_LOCKED_AFTER_LEAVE",
  timeStamp: input.timestamp,
  content: JSON.stringify(
    input.leaveLock.scope === "testlet"
      ? input.testRun.lockedTestletKeys ?? []
      : (input.testRun.lockedUnitKeys ?? [])
          .map(unitKey =>
            (input.booklet?.unitEntries.findIndex(
              candidate => candidate.unitKey === unitKey
            ) ?? -1) + 1
          )
          .filter(sequenceId => sequenceId > 0)
  )
});

export const resolveActiveLeaveLock = (
  contentRelease: ContentRelease,
  testRun: TestRun
): ParticipantCurrentRunState["activeLeaveLock"] => {
  const booklet = contentRelease.runtimeSnapshot.bookletEntries.find(
    candidate => candidate.bookletKey === testRun.bookletKey
  );
  const leaveLock = resolveCurrentLeaveLock(booklet, testRun, null);
  return leaveLock
    ? {
        testletKey: leaveLock.testlet.testletKey,
        displayLabel: leaveLock.testlet.displayLabel,
        unitKey: leaveLock.unit.unitKey,
        unitDisplayLabel: leaveLock.unit.displayLabel,
        scope: leaveLock.scope,
        confirm: leaveLock.confirm
      }
    : null;
};
