import { evaluateAdaptiveStates } from "@testcenter-rewrite-app/contracts/participant-debug-runtime";
import type {
  ContentReleaseBookletEntry,
  ParticipantCurrentRunState,
  TestRun
} from "@testcenter-rewrite-app/domain";
import { isUnitLeaveLocked } from "./leave-lock.js";
import { resolveParticipantExecutionMode } from "../participant-run-projection.js";
import {
  getTestletTimerRemainingSeconds,
  originalBookletRootTestletKey,
  resolveBookletTestletEntry,
  resolveVisibleBookletUnits
} from "../runtime-booklet-path.js";

export const findTestletCodeGate = (input: {
  booklet: ContentReleaseBookletEntry | undefined;
  testRun: TestRun;
  firstUnitIndex: number;
  lastUnitIndex: number;
}): NonNullable<ParticipantCurrentRunState["navigation"]["nextTestletGate"]> | null => {
  if (
    !input.booklet ||
    input.testRun.monitorNavigationUnlocked ||
    input.lastUnitIndex < input.firstUnitIndex
  ) {
    return null;
  }
  const unlocked = new Set(input.testRun.unlockedTestletKeys ?? []);
  const visibleUnitKeys = new Set(
    resolveVisibleBookletUnits(input.booklet, input.testRun).map(
      unit => unit.unitKey
    )
  );
  for (
    let unitIndex = Math.max(0, input.firstUnitIndex);
    unitIndex <= Math.min(input.lastUnitIndex, input.booklet.unitEntries.length - 1);
    unitIndex += 1
  ) {
    const unit = input.booklet.unitEntries[unitIndex];
    if (!unit || !visibleUnitKeys.has(unit.unitKey)) {
      continue;
    }
    if (isUnitLeaveLocked(input.booklet, input.testRun, unit?.unitKey ?? null)) {
      continue;
    }
    for (const testletKey of unit?.testletPath ?? []) {
      const testlet = input.booklet.testletEntries?.find(
        candidate => candidate.testletKey === testletKey
      );
      if (
        testlet?.restrictions?.codeToEnter?.code &&
        !unlocked.has(testlet.testletKey)
      ) {
        return {
          testletKey: testlet.testletKey,
          displayLabel: testlet.displayLabel,
          prompt: testlet.restrictions.codeToEnter.prompt,
          visibleCode: resolveParticipantExecutionMode(
            input.testRun.executionMode
          ).showCode
            ? testlet.restrictions.codeToEnter.code
            : null
        };
      }
    }
  }
  return null;
};

export const unitBelongsToTestlet = (
  booklet: ContentReleaseBookletEntry,
  unit: ContentReleaseBookletEntry["unitEntries"][number] | undefined,
  testletKey: string
): boolean =>
  testletKey === originalBookletRootTestletKey
    ? Boolean(booklet.rootRestrictions?.timeMax)
    : Boolean(unit?.testletPath?.includes(testletKey));

const participantControllerTestletLocks = (booklet: ContentReleaseBookletEntry, run: TestRun, key: string, timestamp: string,
  states: Map<string, string>) => {
  const restrictions = resolveBookletTestletEntry(booklet, key)?.restrictions;
  const timer = run.testletTimers?.[key];
  const interruptedZero = timer?.status === "paused" && timer.remainingSeconds === 0 && Boolean(timer.interruptedAtUnitKey) && timer.endedAt == null;
  return {
    show: Boolean(restrictions?.show && states.get(restrictions.show.stateKey) !== restrictions.show.optionKey),
    time: Boolean(restrictions?.timeMax && timer && resolveParticipantExecutionMode(run.executionMode).forceTimeRestrictions &&
      (["expired", "cancelled"].includes(timer.status) || !interruptedZero && getTestletTimerRemainingSeconds(timer, timestamp) <= 0)),
    code: Boolean(restrictions?.codeToEnter?.code && !run.unlockedTestletKeys?.includes(key)),
    afterLeave: Boolean(restrictions?.lockAfterLeaving && run.lockedTestletKeys?.includes(key))
  };
};

export const participantCurrentUnitParentLocked = (booklet: ContentReleaseBookletEntry | undefined, run: TestRun, timestamp = run.updatedAt): boolean => {
  const unit = booklet?.unitEntries.find(entry => entry.unitKey === run.currentUnitKey);
  if (!booklet || !unit) return false;
  const states = new Map(evaluateAdaptiveStates(booklet, run).map(state => [state.stateKey, state.optionKey]));
  return [originalBookletRootTestletKey, ...(unit.testletPath ?? [])].some(key => {
    return Object.values(participantControllerTestletLocks(booklet, run, key, timestamp, states)).some(Boolean);
  });
};

export const participantControllerUnitAccessible = (booklet: ContentReleaseBookletEntry, run: TestRun,
  unit: ContentReleaseBookletEntry["unitEntries"][number], timestamp: string, states: Map<string, string>): boolean => {
  if (run.lockedUnitKeys?.includes(unit.unitKey)) return false;
  const locks = (key: string) => participantControllerTestletLocks(booklet, run, key, timestamp, states);
  const cause = [originalBookletRootTestletKey, ...(unit.testletPath ?? [])]
    .flatMap(key => Object.entries(locks(key)).map(([by, active]) => ({ by, active }))).find(value => value.active);
  if (!cause) return true;
  const parentKey = unit.testletPath?.at(-1) ?? originalBookletRootTestletKey, own = locks(parentKey);
  const first = booklet.unitEntries.find(candidate => (candidate.testletPath?.at(-1) ?? originalBookletRootTestletKey) === parentKey);
  return cause.by === "code" && first?.unitKey === unit.unitKey && !own.show && !own.time && !own.afterLeave;
};

export const participantCurrentTestletCodeGate = (booklet: ContentReleaseBookletEntry | undefined, run: TestRun) => {
  const index = booklet?.unitEntries.findIndex(unit => unit.unitKey === run.currentUnitKey) ?? -1;
  if (!booklet || index < 0 || !participantCurrentUnitParentLocked(booklet, run)) return null;
  const states = new Map(evaluateAdaptiveStates(booklet, run).map(state => [state.stateKey, state.optionKey]));
  if (!participantControllerUnitAccessible(booklet, run, booklet.unitEntries[index], run.updatedAt, states)) return null;
  return findTestletCodeGate({booklet, testRun: run, firstUnitIndex: index, lastUnitIndex: index});
};
