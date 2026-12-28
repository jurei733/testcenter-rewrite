import { listOpenMonitorRunsForActiveRelease } from "./active-release-runs.js";
import { getActiveWorkspaceRelease } from "./active-workspace-release.js";
import { FirstSliceError } from "./first-slice-error.js";
import type { FirstSliceRepository } from "./ports/repository-contracts.js";
import type { WorkspaceAdminReadPort } from "./ports/workspace-read-contracts.js";
import { requireContentRelease } from "./participant-scope.js";
import { formatContentReleasesCsv } from "./reporting/workspace-csv.js";
import { buildWorkspaceContentReleaseListItems } from "./reporting/workspace-releases.js";
import { buildParticipantRosterReadItems } from "./roster/roster-booklets.js";
import type { createWorkspaceFileRuntime } from "./workspace-file-runtime.js";
import { requireWorkspace } from "./workspace-scope.js";

export type WorkspaceReleaseReadDependencies = {
  repository: Pick<FirstSliceRepository,
    | "getContentReleaseById"
    | "getTenantByKey"
    | "getWorkspaceByScope"
    | "listContentReleasesByWorkspace"
    | "listImportJobsByWorkspace"
    | "listLatestParticipantTestStateLogsByWorkspace"
    | "listParticipantRosterEntriesByWorkspace"
    | "listParticipantSessionsByWorkspace"
    | "listSourcePackagesByWorkspace"
    | "listTestRunsByWorkspace"
  >;
  now: () => string;
  workspaceFiles: Pick<ReturnType<typeof createWorkspaceFileRuntime>, "projectRelease">;
};

type WorkspaceReleaseRead = Pick<WorkspaceAdminReadPort,
  | "getContentReleaseActivationReadiness"
  | "listContentReleases"
  | "exportContentReleasesCsv"
>;

export function createWorkspaceReleaseRead(dependencies: WorkspaceReleaseReadDependencies): WorkspaceReleaseRead {
  const { repository, now, workspaceFiles } = dependencies;

  return {
    async getContentReleaseActivationReadiness(input) {
      const workspace = await requireWorkspace(
        repository,
        input.tenantKey,
        input.workspaceKey
      );
      const contentRelease = await requireContentRelease(
        repository,
        input.contentReleaseId
      );

      if (
        contentRelease.tenantId !== workspace.tenantId ||
        contentRelease.workspaceId !== workspace.workspaceId
      ) {
        throw new FirstSliceError(
          404,
          "content_release_not_found",
          `Content release '${input.contentReleaseId}' was not found in workspace '${input.workspaceKey}'.`
        );
      }

      const activeRelease = await getActiveWorkspaceRelease(
        repository,
        workspace.tenantId,
        workspace.workspaceId
      );
      const blockingOpenRuns =
        activeRelease &&
        activeRelease.contentReleaseId !== contentRelease.contentReleaseId
          ? await listOpenMonitorRunsForActiveRelease({
              repository,
              tenantId: workspace.tenantId,
              workspaceId: workspace.workspaceId,
              activeContentRelease: activeRelease,
              resolveRelease: workspaceFiles.projectRelease,
              timestamp: now()
            })
          : [];
      const participantRosterEntries =
        await repository.listParticipantRosterEntriesByWorkspace(
          workspace.tenantId,
          workspace.workspaceId
        );
      const participantRosterWarnings = buildParticipantRosterReadItems(
        participantRosterEntries,
        contentRelease
      ).filter(item => item.validationWarnings.length > 0);

      return {
        contentRelease,
        activeContentReleaseId: activeRelease?.contentReleaseId ?? null,
        canActivate: blockingOpenRuns.length === 0,
        blockingOpenRuns,
        participantRosterWarnings
      };
    },
    async listContentReleases(input) {
      const workspace = await requireWorkspace(
        repository,
        input.tenantKey,
        input.workspaceKey
      );
      const importJobs = await repository.listImportJobsByWorkspace(
        workspace.tenantId,
        workspace.workspaceId
      );
      const sourcePackages = await repository.listSourcePackagesByWorkspace(
        workspace.tenantId,
        workspace.workspaceId
      );
      const participantSessions =
        await repository.listParticipantSessionsByWorkspace(
          workspace.tenantId,
          workspace.workspaceId
        );
      const testRuns = await repository.listTestRunsByWorkspace(
        workspace.tenantId,
        workspace.workspaceId
      );
      const contentReleases = await repository.listContentReleasesByWorkspace(
        workspace.tenantId,
        workspace.workspaceId
      );
      const matchingImportJobIds = input.sourcePackageId
        ? new Set(
            importJobs
              .filter(
                importJob => importJob.sourcePackageId === input.sourcePackageId
              )
              .map(importJob => importJob.importJobId)
          )
        : null;
      const limit = Math.max(1, Math.min(input.limit ?? 100, 500));

      return buildWorkspaceContentReleaseListItems({
        contentReleases: contentReleases.filter(
          contentRelease =>
            (!input.status || contentRelease.status === input.status) &&
            (!input.importJobId ||
              contentRelease.importJobId === input.importJobId) &&
            (!matchingImportJobIds ||
              matchingImportJobIds.has(contentRelease.importJobId))
        ),
        importJobs,
        sourcePackages,
        participantSessions,
        testRuns
      }).slice(0, limit);
    },
    async exportContentReleasesCsv(input) {
      const items = await this.listContentReleases(input);

      return formatContentReleasesCsv({
        tenantKey: input.tenantKey,
        workspaceKey: input.workspaceKey,
        items
      });
    }
  };
}
