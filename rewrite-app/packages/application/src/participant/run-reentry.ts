import type { ContentReleaseBookletEntry, TestRun } from "@testcenter-rewrite-app/domain";
import { withEvaluatedBookletStates } from "./booklet-evaluation.js";
import { resolveVisibleBookletUnits } from "../runtime-booklet-path.js";

export const resetNonSavingTestRunForEntry = (input: {
  booklet: ContentReleaseBookletEntry | undefined;
  testRun: TestRun;
  timestamp: string;
}): TestRun => {
  // The original keeps these values only in Unit/Test-state buffers when
  // saveResponses is disabled. Returning to the starter therefore reopens the
  // same database test with its launch-equivalent, response-free state.
  const resetEvaluationRun = withEvaluatedBookletStates(input.booklet, {
    ...input.testRun,
    status: "running",
    locked: false,
    currentUnitKey: null,
    unitResponses: {},
    ...(input.testRun.unitResponseFieldTimestamps ? { unitResponseFieldTimestamps: {} } : {}),
    ...(input.testRun.unitResponsePartTypes ? { unitResponsePartTypes: {} } : {}),
    sharedParameters: [],
    ...(input.testRun.sharedParameterTimestamps ? { sharedParameterTimestamps: {} } : {}),
    unlockedTestletKeys: [],
    monitorNavigationUnlocked: false,
    testletTimers: {},
    lockedTestletKeys: [],
    lockedUnitKeys: [],
    updatedAt: input.timestamp,
    completedAt: null
  });
  const firstVisibleUnit = resolveVisibleBookletUnits(
    input.booklet,
    resetEvaluationRun
  )[0];
  const firstUnitRequiresCode = (firstVisibleUnit?.testletPath ?? []).some(
    testletKey =>
      Boolean(
        input.booklet?.testletEntries?.find(
          testlet => testlet.testletKey === testletKey
        )?.restrictions?.codeToEnter?.code
      )
  );

  return {
    ...resetEvaluationRun,
    currentUnitKey: firstUnitRequiresCode
      ? null
      : firstVisibleUnit?.unitKey ?? null
  };
};
