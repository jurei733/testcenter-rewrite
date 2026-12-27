import type { ContentRelease, OpenMonitorRun, TestRun } from "@testcenter-rewrite-app/domain";
import type { FirstSliceRepository } from "./ports/repository-contracts.js";
import type { MonitorReadPort } from "./ports/monitor-contracts.js";
import {
  buildMonitorTestletTimers,
  resolveOpenMonitorBookletError,
  resolveOpenMonitorRunLocation
} from "./monitor-booklet.js";
import { filterOpenMonitorRuns, formatOpenMonitorRunsCsv } from "./monitor-rows.js";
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
import { requireWorkspace } from "./workspace-scope.js";

type MonitorReadDependencies = {
  repository: Pick<FirstSliceRepository,
    | "getTenantByKey"
    | "getWorkspaceByScope"
    | "listTestRunsByWorkspace"
    | "listParticipantSessionsByWorkspace"
    | "listParticipantRosterEntriesByWorkspace"
    | "listLatestParticipantTestStateLogsByWorkspace"
  >;
  now: () => string;
  listRuntimeContentReleases: (tenantId: string, workspaceId: string) => Promise<ContentRelease[]>;
  persistEffectiveTestletTimerState: (input: {
    contentRelease: ContentRelease;
    testRun: TestRun;
    timestamp: string;
  }) => Promise<TestRun>;
};

export function createMonitorRead(dependencies: MonitorReadDependencies): MonitorReadPort {
  const {
    repository,
    now,
    listRuntimeContentReleases,
    persistEffectiveTestletTimerState
  } = dependencies;

  return {
    async listOpenRuns(input) {
      const workspace = await requireWorkspace(
        repository,
        input.tenantKey,
        input.workspaceKey
      );
      const storedTestRuns = await repository.listTestRunsByWorkspace(
        workspace.tenantId,
        workspace.workspaceId
      );
      const contentReleases = await listRuntimeContentReleases(
        workspace.tenantId,
        workspace.workspaceId
      );
      const timestamp = now();
      const testRuns: TestRun[] = [];
      for (const storedTestRun of storedTestRuns) {
        const contentRelease = contentReleases.find(
          candidate =>
            candidate.contentReleaseId === storedTestRun.contentReleaseId
        );
        testRuns.push(
          contentRelease && storedTestRun.status !== "completed"
            ? await persistEffectiveTestletTimerState({
                contentRelease,
                testRun: storedTestRun,
                timestamp
              })
            : normalizeTestRun(storedTestRun)
        );
      }
      const [
        participantSessions,
        participantRosterEntries,
        participantTestLogs
      ] = await Promise.all([
        repository.listParticipantSessionsByWorkspace(
          workspace.tenantId,
          workspace.workspaceId
        ),
        repository.listParticipantRosterEntriesByWorkspace(
          workspace.tenantId,
          workspace.workspaceId
        ),
        repository.listLatestParticipantTestStateLogsByWorkspace(
          workspace.tenantId,
          workspace.workspaceId,
          [...originalMonitorTestStateKeys]
        )
      ]);
      const latestTestStates = buildLatestMonitorTestStates(
        participantTestLogs
      );

      const items = testRuns
        .filter(testRun => testRun.status !== "completed")
        .filter(
          testRun =>
            resolveParticipantExecutionMode(testRun.executionMode).monitorable
        )
        .sort((left, right) => left.updatedAt.localeCompare(right.updatedAt))
        .map<OpenMonitorRun>(testRun => {
          const contentRelease = contentReleases.find(
            candidate =>
              candidate.contentReleaseId === testRun.contentReleaseId
          ) ?? null;
          const bookletError = resolveOpenMonitorBookletError(
            contentRelease,
            testRun
          );
          const testletTimers = bookletError
            ? []
            : buildMonitorTestletTimers(
                contentRelease,
                testRun,
                timestamp
              );
          const participantSession =
            participantSessions.find(
              candidate =>
                candidate.participantSessionId === testRun.participantSessionId
            ) ?? null;
          const location = resolveOpenMonitorRunLocation(
            contentRelease,
            testRun,
            testletTimers
          );

          return {
            testRunId: testRun.testRunId,
            participantSessionId: testRun.participantSessionId,
            loginKey: participantSession?.loginKey ?? "unknown-login",
            groupKey: participantSession?.groupKey ?? "unknown-group",
            executionMode: normalizeParticipantExecutionMode(
              testRun.executionMode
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
            bookletStates: normalizeTestRun(testRun).bookletStates ?? {},
            testState: buildOpenMonitorRunTestState(
              testRun,
              latestTestStates
            ),
            status: testRun.status,
            locked: testRun.locked === true,
            currentUnitKey: testRun.currentUnitKey,
            currentUnitLabel: location.currentUnitLabel,
            currentUnitState: projectOpenMonitorRunCurrentUnitState(testRun),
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
              testRun,
              latestTestStates
            )
          };
        });

      return filterOpenMonitorRuns(items, input);
    },
    async exportOpenRunsCsv(input) {
      const items = await this.listOpenRuns(input);
      return formatOpenMonitorRunsCsv({
        tenantKey: input.tenantKey,
        workspaceKey: input.workspaceKey,
        items
      });
    }
  };
}
