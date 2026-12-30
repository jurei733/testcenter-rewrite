import { parseVeronaUnitResponse } from "@testcenter-rewrite-app/contracts";
import { evaluateAdaptiveStates } from "@testcenter-rewrite-app/contracts/participant-debug-runtime";
import type {
  ContentReleaseBookletEntry,
  ParticipantTestLogEntryInput,
  TestRun
} from "@testcenter-rewrite-app/domain";
import { isDeepStrictEqual } from "node:util";

const evaluateTestRunBookletStates = (
  booklet: ContentReleaseBookletEntry | undefined,
  testRun: TestRun
): Record<string, string> =>
  Object.fromEntries(
    evaluateAdaptiveStates(booklet, testRun).map(state => [
      state.stateKey,
      state.optionKey
    ])
  );

export const withEvaluatedBookletStates = (
  booklet: ContentReleaseBookletEntry | undefined,
  testRun: TestRun
): TestRun => ({
  ...testRun,
  bookletStates: evaluateTestRunBookletStates(booklet, testRun)
});

export const buildBookletStatesTestStateEntry = (
  testRun: TestRun,
  timestamp: string
): ParticipantTestLogEntryInput => ({
  key: "BOOKLET_STATES",
  timeStamp: Date.parse(timestamp),
  content: JSON.stringify(testRun.bookletStates ?? {})
});

export const buildSharedParametersTestStateEntry = (
  testRun: TestRun,
  timestamp: string
): ParticipantTestLogEntryInput => ({
  key: "SHARED_PARAMETERS",
  timeStamp: Date.parse(timestamp),
  content: JSON.stringify(testRun.sharedParameters ?? [])
});

export const hasCompleteBookletStatesSnapshot = (
  booklet: ContentReleaseBookletEntry | undefined,
  testRun: TestRun
): boolean =>
  !booklet?.stateEntries?.length ||
  booklet.stateEntries.every(state =>
    state.options.some(
      option => option.optionKey === testRun.bookletStates?.[state.stateKey]
    )
  );

export const hasAdaptiveResponseChange = (
  previous: string | undefined,
  next: string
): boolean => {
  if (previous === next) return false;
  const before = parseVeronaUnitResponse(previous)?.unitState;
  const after = parseVeronaUnitResponse(next)?.unitState;
  // Evaluation consumes the response data type and reads data parts in order.
  return before?.unitStateDataType !== after?.unitStateDataType ||
    !isDeepStrictEqual(
      Object.values(before?.dataParts ?? {}),
      Object.values(after?.dataParts ?? {})
    );
};
