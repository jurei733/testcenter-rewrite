import { parseVeronaUnitResponse, projectVeronaPageState } from "@testcenter-rewrite-app/contracts";
import type { MonitorCurrentUnitState, ParticipantTestLog, TestRun } from "@testcenter-rewrite-app/domain";
import { normalizeTestRun } from "./participant-run-projection.js";

export const originalMonitorTestStateKeys = [
  "CURRENT_UNIT_ID",
  "TESTLETS_TIMELEFT",
  "TESTLETS_CLEARED_CODE",
  "TESTLETS_LOCKED_AFTER_LEAVE",
  "BOOKLET_STATES",
  "UNITS_LOCKED_AFTER_LEAVE",
  "FOCUS",
  "CONTROLLER",
  "CONNECTION"
] as const;

const originalMonitorTestStateKeySet = new Set<string>(
  originalMonitorTestStateKeys
);

const isLaterParticipantTestLog = (
  candidate: ParticipantTestLog,
  current: ParticipantTestLog
): boolean =>
  candidate.timestamp > current.timestamp ||
  (candidate.timestamp === current.timestamp &&
    (candidate.recordedAt > current.recordedAt ||
      (candidate.recordedAt === current.recordedAt &&
        candidate.participantTestLogId > current.participantTestLogId)));

type LatestMonitorTestState = {
  values: Record<string, string>;
  latestRecordedAt: string | null;
};

export const buildLatestMonitorTestStates = (
  testLogs: ParticipantTestLog[]
): Map<string, LatestMonitorTestState> => {
  const latestLogs = new Map<string, Map<string, ParticipantTestLog>>();
  for (const testLog of testLogs) {
    if (
      testLog.unitKey !== null ||
      !originalMonitorTestStateKeySet.has(testLog.logKey)
    ) {
      continue;
    }
    const runLogs = latestLogs.get(testLog.testRunId) ?? new Map();
    const current = runLogs.get(testLog.logKey);
    if (!current || isLaterParticipantTestLog(testLog, current)) {
      runLogs.set(testLog.logKey, testLog);
    }
    latestLogs.set(testLog.testRunId, runLogs);
  }

  return new Map(
    [...latestLogs].map(([testRunId, logs]) => [
      testRunId,
      {
        values: Object.fromEntries(
          [...logs].map(([logKey, testLog]) => [logKey, testLog.logContent])
        ),
        latestRecordedAt:
          [...logs.values()]
            .map(testLog => testLog.recordedAt)
            .sort()
            .at(-1) ?? null
      }
    ])
  );
};

export const buildOpenMonitorRunTestState = (
  testRun: TestRun,
  latestTestStates: Map<string, LatestMonitorTestState>
): Record<string, string> => ({
  ...(testRun.originalTestState===undefined?latestTestStates.get(testRun.testRunId)?.values??{}:Object.fromEntries(Object.entries(testRun.originalTestState).map(([key,value])=>[key,typeof value==='string'?value:JSON.stringify(value)]))),
  ...(testRun.originalTestState!==undefined?{status:testRun.locked?'locked':testRun.originalResultState?.lastOpenedAt?'running':'pending'}:testRun.locked
    ? { status: "locked" }
    : testRun.status === "created"
      ? { status: "pending" }
      : {})
});

export const projectOpenMonitorRunCurrentUnitState = (
  testRun: TestRun
): MonitorCurrentUnitState | null => {
  const currentUnitKey = testRun.currentUnitKey;
  if (!currentUnitKey) {
    return null;
  }
  const response = normalizeTestRun(testRun).unitResponses[currentUnitKey] ?? "";
  const veronaResponse = parseVeronaUnitResponse(response);
  if (!veronaResponse) {
    return null;
  }

  const pageState = veronaResponse.playerState
    ? projectVeronaPageState(veronaResponse.playerState)
    : null;
  const currentPageIndex =
    pageState && pageState.currentPageIndex >= 0
      ? pageState.currentPageIndex
      : null;
  const currentPage = veronaResponse.playerState?.currentPage;
  const currentPageEntry =
    currentPageIndex === null ? null : pageState?.pages[currentPageIndex] ?? null;

  return {
    presentationProgress:
      veronaResponse.unitState.presentationProgress ?? null,
    responseProgress: veronaResponse.unitState.responseProgress ?? null,
    currentPageId:
      currentPageEntry?.id ??
      (currentPage === undefined || currentPage === null
        ? null
        : String(currentPage)),
    currentPageLabel: currentPageEntry?.label ?? null,
    currentPageIndex,
    pageCount: pageState?.pages.length ? pageState.pages.length : null
  };
};

export const resolveOpenMonitorRunUpdatedAt = (
  testRun: TestRun,
  latestTestStates: Map<string, LatestMonitorTestState>
): string => {
  const latestRecordedAt = latestTestStates.get(
    testRun.testRunId
  )?.latestRecordedAt;
  return latestRecordedAt && latestRecordedAt > testRun.updatedAt
    ? latestRecordedAt
    : testRun.updatedAt;
};
