import { evaluateAdaptiveStates } from "@testcenter-rewrite-app/contracts/participant-debug-runtime";
import type {
  ContentReleaseBookletEntry,
  ParticipantCurrentRunState,
  SourcePackageTestletEntry,
  TestRun
} from "@testcenter-rewrite-app/domain";

export const resolveAdaptiveStates = (
  booklet: ContentReleaseBookletEntry | undefined,
  testRun: TestRun
): ParticipantCurrentRunState["adaptiveStates"] => {
  const evaluatedStates = evaluateAdaptiveStates(booklet, testRun);
  if (!testRun.bookletStates) {
    return evaluatedStates;
  }
  return evaluatedStates.map(evaluatedState => {
    const persistedOptionKey = testRun.bookletStates?.[evaluatedState.stateKey];
    const persistedOption = booklet?.stateEntries
      ?.find(state => state.stateKey === evaluatedState.stateKey)
      ?.options.find(option => option.optionKey === persistedOptionKey);
    return persistedOption
      ? {
          ...evaluatedState,
          optionKey: persistedOption.optionKey,
          optionLabel: persistedOption.displayLabel
        }
      : evaluatedState;
  });
};

export const resolveVisibleBookletUnits = (
  booklet: ContentReleaseBookletEntry | undefined,
  testRun: TestRun
): ContentReleaseBookletEntry["unitEntries"] => {
  if (!booklet) {
    return [];
  }
  const states = new Map(
    resolveAdaptiveStates(booklet, testRun).map(state => [
      state.stateKey,
      state.optionKey
    ])
  );
  const testletsByKey = new Map(
    (booklet.testletEntries ?? []).map(testlet => [testlet.testletKey, testlet])
  );
  return booklet.unitEntries.filter(unit =>
    (unit.testletPath ?? []).every(testletKey => {
      const show = testletsByKey.get(testletKey)?.restrictions?.show;
      return !show || states.get(show.stateKey) === show.optionKey;
    })
  );
};

export const originalBookletRootTestletKey = "[0]";

export const resolveBookletRootTestlet = (
  booklet: ContentReleaseBookletEntry | undefined
): SourcePackageTestletEntry | null =>
  booklet?.rootRestrictions
    ? {
        testletKey: originalBookletRootTestletKey,
        displayLabel: booklet.displayLabel,
        parentTestletKey: null,
        restrictions: booklet.rootRestrictions
      }
    : null;

export const resolveBookletTestletEntry = (
  booklet: ContentReleaseBookletEntry | undefined,
  testletKey: string
): SourcePackageTestletEntry | null =>
  (testletKey === originalBookletRootTestletKey
    ? resolveBookletRootTestlet(booklet)
    : booklet?.testletEntries?.find(
        candidate => candidate.testletKey === testletKey
      )) ?? null;

export const resolveTimedTestletForUnit = (
  booklet: ContentReleaseBookletEntry | undefined,
  unitKey: string | null
): SourcePackageTestletEntry | null => {
  if (!booklet || !unitKey) {
    return null;
  }
  const rootTestlet = resolveBookletRootTestlet(booklet);
  if (rootTestlet?.restrictions?.timeMax?.minutes) {
    return rootTestlet;
  }
  const unit = booklet.unitEntries.find(candidate => candidate.unitKey === unitKey);
  for (const testletKey of unit?.testletPath ?? []) {
    const testlet = booklet.testletEntries?.find(
      candidate => candidate.testletKey === testletKey
    );
    if (testlet?.restrictions?.timeMax?.minutes) {
      return testlet;
    }
  }
  return null;
};

export const getTestletTimerRemainingSeconds = (
  timer: NonNullable<TestRun["testletTimers"]>[string],
  timestamp: string
): number => {
  if (timer.status !== "running" || !timer.expiresAt) {
    return Math.max(0, Math.ceil(timer.remainingSeconds));
  }
  const expiresAtMs = Date.parse(timer.expiresAt);
  const timestampMs = Date.parse(timestamp);
  if (!Number.isFinite(expiresAtMs) || !Number.isFinite(timestampMs)) {
    return Math.max(0, Math.ceil(timer.remainingSeconds));
  }
  return Math.max(0, Math.ceil((expiresAtMs - timestampMs) / 1_000));
};
