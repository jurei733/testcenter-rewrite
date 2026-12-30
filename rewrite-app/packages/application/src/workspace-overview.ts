import type { ContentRelease, TestRun } from "@testcenter-rewrite-app/domain";
import type { FirstSliceRepository } from "./ports/repository-contracts.js";
import type { WorkspaceAdminReadPort } from "./ports/workspace-read-contracts.js";
import { resolveOpenMonitorBookletError } from "./monitor-booklet.js";
import { normalizeTestRun } from "./participant-run-projection.js";
import { formatWorkspaceOverviewCsv } from "./reporting/workspace-csv.js";

export type WorkspaceOverviewReadDependencies = {
  repository: Pick<FirstSliceRepository,
    | "listImportJobsByWorkspace"
    | "listParticipantSessionsByWorkspace"
    | "listSourcePackagesByWorkspace"
    | "listTestRunsByWorkspace"
  >;
  now: () => string;
  getWorkspaceFileContext: WorkspaceAdminReadPort["getWorkspaceFileContext"];
  listRuntimeContentReleases: (tenantId: string, workspaceId: string) => Promise<ContentRelease[]>;
  persistEffectiveTestletTimerState: (input: {
    contentRelease: ContentRelease;
    testRun: TestRun;
    timestamp: string;
    ensureBookletStates?: boolean;
  }) => Promise<TestRun>;
};

type WorkspaceOverviewRead = Pick<WorkspaceAdminReadPort,
  | "getWorkspaceFileContext"
  | "getWorkspaceOverview"
  | "exportWorkspaceOverviewCsv"
>;

export function createWorkspaceOverviewRead(dependencies: WorkspaceOverviewReadDependencies): WorkspaceOverviewRead {
  const {
    repository,
    now,
    getWorkspaceFileContext,
    listRuntimeContentReleases,
    persistEffectiveTestletTimerState
  } = dependencies;

  return {
    getWorkspaceFileContext,
    async getWorkspaceOverview(input) {
      const {tenant, workspace} = await getWorkspaceFileContext(input);
      const sourcePackages = await repository.listSourcePackagesByWorkspace(
        workspace.tenantId,
        workspace.workspaceId
      );
      const importJobs = await repository.listImportJobsByWorkspace(
        workspace.tenantId,
        workspace.workspaceId
      );
      const contentReleases = await listRuntimeContentReleases(
        workspace.tenantId,
        workspace.workspaceId
      );
      const participantSessions =
        await repository.listParticipantSessionsByWorkspace(
          workspace.tenantId,
          workspace.workspaceId
        );
      const storedTestRuns = await repository.listTestRunsByWorkspace(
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
          contentRelease &&
            storedTestRun.status !== "completed" &&
            !resolveOpenMonitorBookletError(contentRelease, storedTestRun)
            ? await persistEffectiveTestletTimerState({
                contentRelease,
                testRun: storedTestRun,
                timestamp
              })
            : normalizeTestRun(storedTestRun)
        );
      }
      const latestImportJobAt =
        importJobs
          .map(importJob => importJob.createdAt)
          .sort((left, right) => right.localeCompare(left))[0] ?? null;
      const activeContentRelease =
        contentReleases.find(release => release.status === "active") ?? null;

      return {
        tenant,
        workspace,
        sourcePackageCount: sourcePackages.length,
        importJobCount: importJobs.length,
        contentReleaseCount: contentReleases.length,
        activeContentReleaseId: activeContentRelease?.contentReleaseId ?? null,
        latestImportJobAt,
        participantSessionCount: participantSessions.length,
        openTestRunCount: testRuns.filter(testRun => testRun.status !== "completed")
          .length
      };
    },
    async exportWorkspaceOverviewCsv(input) {
      const overview = await this.getWorkspaceOverview(input);

      return formatWorkspaceOverviewCsv({
        tenantKey: input.tenantKey,
        workspaceKey: input.workspaceKey,
        overview
      });
    }
  };
}
