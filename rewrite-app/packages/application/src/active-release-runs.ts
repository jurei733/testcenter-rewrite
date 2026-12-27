import type { ContentRelease, OpenMonitorRun } from "@testcenter-rewrite-app/domain";
import type { FirstSliceRepository } from "./ports/repository-contracts.js";
import {
  buildMonitorTestletTimers,
  resolveOpenMonitorBookletError,
  resolveOpenMonitorRunLocation
} from "./monitor-booklet.js";
import {
  buildLatestMonitorTestStates,
  buildOpenMonitorRunTestState,
  originalMonitorTestStateKeys,
  projectOpenMonitorRunCurrentUnitState,
  resolveOpenMonitorRunUpdatedAt
} from "./monitor-state.js";
import {
  normalizeParticipantExecutionMode,
  normalizeTestRun,
  resolveParticipantExecutionMode,
  toPublicParticipantRosterEntry
} from "./participant-run-projection.js";

export const listOpenMonitorRunsForActiveRelease = async (input: {
  repository: Pick<FirstSliceRepository,
    | "listLatestParticipantTestStateLogsByWorkspace"
    | "listParticipantRosterEntriesByWorkspace"
    | "listParticipantSessionsByWorkspace"
    | "listTestRunsByWorkspace"
  >;
  tenantId: string;
  workspaceId: string;
  activeContentRelease: ContentRelease;
  timestamp: string;
  resolveRelease?: (release: ContentRelease) => Promise<ContentRelease>;
}): Promise<OpenMonitorRun[]> => {
  const activeContentRelease = input.resolveRelease ? await input.resolveRelease(input.activeContentRelease) : input.activeContentRelease;
  const [
    participantSessions,
    participantRosterEntries,
    participantTestLogs
  ] = await Promise.all([
    input.repository.listParticipantSessionsByWorkspace(
      input.tenantId,
      input.workspaceId
    ),
    input.repository.listParticipantRosterEntriesByWorkspace(
      input.tenantId,
      input.workspaceId
    ),
    input.repository.listLatestParticipantTestStateLogsByWorkspace(
      input.tenantId,
      input.workspaceId,
      [...originalMonitorTestStateKeys]
    )
  ]);
  const latestTestStates = buildLatestMonitorTestStates(participantTestLogs);
  const activeSessionIds = new Set(
    participantSessions
      .filter(
        participantSession =>
          participantSession.contentReleaseId ===
          activeContentRelease.contentReleaseId
      )
      .map(participantSession => participantSession.participantSessionId)
  );
  const openRuns = (
    await input.repository.listTestRunsByWorkspace(input.tenantId, input.workspaceId)
  ).filter(
    testRun =>
      activeSessionIds.has(testRun.participantSessionId) &&
      testRun.status !== "completed"
  );

  return openRuns
    .filter(
      testRun =>
        resolveParticipantExecutionMode(testRun.executionMode).monitorable
    )
    .map(testRun => {
      const normalizedTestRun = normalizeTestRun(testRun);
      const bookletError = resolveOpenMonitorBookletError(
        activeContentRelease,
        normalizedTestRun
      );
      const testletTimers = bookletError
        ? []
        : buildMonitorTestletTimers(
            activeContentRelease,
            normalizedTestRun,
            input.timestamp
          );
      const location = resolveOpenMonitorRunLocation(
        activeContentRelease,
        normalizedTestRun,
        testletTimers
      );
      const participantSession =
        participantSessions.find(
          currentParticipantSession =>
            currentParticipantSession.participantSessionId ===
            testRun.participantSessionId
        ) ?? null;

      return {
        testRunId: testRun.testRunId,
        participantSessionId: testRun.participantSessionId,
        loginKey: participantSession?.loginKey ?? "unknown",
        groupKey: participantSession?.groupKey ?? "unknown",
        executionMode: normalizeParticipantExecutionMode(
          normalizedTestRun.executionMode
        ),
        participantRosterEntry: toPublicParticipantRosterEntry(
          participantSession ? participantRosterEntries.find(
            entry => entry.loginKey === participantSession.loginKey
          ) : null
        ),
        bookletKey: testRun.bookletKey,
        bookletLabel: location.bookletLabel,
        bookletSpecies: location.bookletSpecies,
        bookletError: location.bookletError,
        bookletAssignmentKey:
          testRun.bookletAssignmentKey ?? testRun.bookletKey,
        bookletStates: normalizedTestRun.bookletStates ?? {},
        testState: buildOpenMonitorRunTestState(
          normalizedTestRun,
          latestTestStates
        ),
        status: normalizedTestRun.status,
        locked: normalizedTestRun.locked === true,
        currentUnitKey: normalizedTestRun.currentUnitKey,
        currentUnitLabel: location.currentUnitLabel,
        currentUnitState: projectOpenMonitorRunCurrentUnitState(
          normalizedTestRun
        ),
        unitPath: location.unitPath,
        currentBlockKey: location.currentBlockKey,
        currentBlockLabel: location.currentBlockLabel,
        blockNavigationTargets: location.blockNavigationTargets,
        activeTestletTimer:
          testletTimers.find(
            timer =>
              timer.current &&
              (timer.status === "running" || timer.status === "paused")
          ) ?? null,
        updatedAt: resolveOpenMonitorRunUpdatedAt(
          normalizedTestRun,
          latestTestStates
        )
      };
    });
};
