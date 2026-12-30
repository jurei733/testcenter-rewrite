import type { WorkspaceImportJobListItem } from "@testcenter-rewrite-app/domain";
import { FirstSliceError } from "./first-slice-error.js";
import type { FirstSliceRepository } from "./ports/repository-contracts.js";
import type { WorkspaceAdminReadPort } from "./ports/workspace-read-contracts.js";
import { requireContentRelease } from "./participant-scope.js";
import { formatImportJobsCsv } from "./reporting/workspace-csv.js";
import {
  buildWorkspaceContentReleaseListItems,
  toSourcePackageListSummary
} from "./reporting/workspace-releases.js";
import { requireWorkspace } from "./workspace-scope.js";

export type WorkspaceImportReadDependencies = {
  repository: Pick<FirstSliceRepository,
    | "getContentReleaseById"
    | "getImportJobById"
    | "getSourcePackageById"
    | "getTenantByKey"
    | "getWorkspaceByScope"
    | "listContentReleasesByWorkspace"
    | "listImportJobsByWorkspace"
    | "listParticipantRosterEntriesByWorkspace"
    | "listParticipantSessionsByWorkspace"
    | "listSourcePackagesByWorkspace"
    | "listTestRunsByWorkspace"
    | "listWorkspaceActivityEventsByWorkspace"
  >;
};

type WorkspaceImportRead = Pick<WorkspaceAdminReadPort,
  | "getImportJobDetail"
  | "listImportJobs"
  | "exportImportJobsCsv"
  | "getContentReleaseDetail"
>;

export function createWorkspaceImportRead(dependencies: WorkspaceImportReadDependencies): WorkspaceImportRead {
  const { repository } = dependencies;

  return {
    async getImportJobDetail(input) {
      const workspace = await requireWorkspace(
        repository,
        input.tenantKey,
        input.workspaceKey
      );
      const importJob = await repository.getImportJobById(input.importJobId);

      if (
        !importJob ||
        importJob.tenantId !== workspace.tenantId ||
        importJob.workspaceId !== workspace.workspaceId
      ) {
        throw new FirstSliceError(
          404,
          "import_job_not_found",
          `Import job '${input.importJobId}' was not found in workspace '${input.workspaceKey}'.`
        );
      }

      const sourcePackage = await repository.getSourcePackageById(
        importJob.sourcePackageId
      );
      const [contentReleases, activityEvents] = await Promise.all([
        repository.listContentReleasesByWorkspace(
          workspace.tenantId,
          workspace.workspaceId
        ),
        repository.listWorkspaceActivityEventsByWorkspace(
          workspace.tenantId,
          workspace.workspaceId
        )
      ]);
      const contentRelease =
        contentReleases.find(
          candidate => candidate.importJobId === importJob.importJobId
        ) ?? null;
      const rosterImportDetails = activityEvents.find(
        activityEvent =>
          activityEvent.eventType === "participant_roster_imported" &&
          activityEvent.details.importJobId === importJob.importJobId
      )?.details;
      const participantRosterImport =
        rosterImportDetails &&
        Array.isArray(rosterImportDetails.sourceFileNames) &&
        rosterImportDetails.sourceFileNames.every(
          fileName => typeof fileName === "string"
        ) &&
        typeof rosterImportDetails.importedCount === "number" &&
        Number.isSafeInteger(rosterImportDetails.importedCount) &&
        typeof rosterImportDetails.updatedCount === "number" &&
        Number.isSafeInteger(rosterImportDetails.updatedCount) &&
        typeof rosterImportDetails.operationalLoginCandidateCount === "number" &&
        Number.isSafeInteger(
          rosterImportDetails.operationalLoginCandidateCount
        )
          ? {
              sourceFileNames: rosterImportDetails.sourceFileNames,
              importedCount: rosterImportDetails.importedCount,
              updatedCount: rosterImportDetails.updatedCount,
              operationalLoginCandidateCount:
                rosterImportDetails.operationalLoginCandidateCount
            }
          : null;

      return {
        importJob,
        sourcePackage,
        contentRelease,
        participantRosterImport
      };
    },
    async listImportJobs(input) {
      const workspace = await requireWorkspace(
        repository,
        input.tenantKey,
        input.workspaceKey
      );
      const sourcePackages = await repository.listSourcePackagesByWorkspace(
        workspace.tenantId,
        workspace.workspaceId
      );
      const importJobs = await repository.listImportJobsByWorkspace(
        workspace.tenantId,
        workspace.workspaceId
      );

      const limit = Math.max(1, Math.min(input.limit ?? 100, 500));

      return importJobs
        .filter(
          importJob =>
            (!input.status || importJob.status === input.status) &&
            (!input.sourcePackageId ||
              importJob.sourcePackageId === input.sourcePackageId)
        )
        .sort((left, right) => right.createdAt.localeCompare(left.createdAt))
        .slice(0, limit)
        .map<WorkspaceImportJobListItem>(importJob => ({
          importJob,
          sourcePackage: toSourcePackageListSummary(
            sourcePackages.find(
              sourcePackage =>
                sourcePackage.sourcePackageId === importJob.sourcePackageId
            ) ?? null
          )
        }));
    },
    async exportImportJobsCsv(input) {
      const items = await this.listImportJobs(input);

      return formatImportJobsCsv({
        tenantKey: input.tenantKey,
        workspaceKey: input.workspaceKey,
        items
      });
    },
    async getContentReleaseDetail(input) {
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

      const importJob = await repository.getImportJobById(contentRelease.importJobId);
      const sourcePackage = importJob
        ? await repository.getSourcePackageById(importJob.sourcePackageId)
        : null;
      const allParticipantSessions = (
        await repository.listParticipantSessionsByWorkspace(
          workspace.tenantId,
          workspace.workspaceId
        )
      );
      const participantSessions = allParticipantSessions
        .filter(
          participantSession =>
            participantSession.contentReleaseId === contentRelease.contentReleaseId
        )
        .sort((left, right) => right.createdAt.localeCompare(left.createdAt));
      const participantRosterEntries =
        await repository.listParticipantRosterEntriesByWorkspace(
          workspace.tenantId,
          workspace.workspaceId
        );
      const sessionIds = new Set(
        participantSessions.map(
          participantSession => participantSession.participantSessionId
        )
      );
      const testRuns = (
        await repository.listTestRunsByWorkspace(workspace.tenantId, workspace.workspaceId)
      )
        .filter(testRun => sessionIds.has(testRun.participantSessionId))
        .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));
      const allTestRuns = await repository.listTestRunsByWorkspace(
        workspace.tenantId,
        workspace.workspaceId
      );
      const allImportJobs = await repository.listImportJobsByWorkspace(
        workspace.tenantId,
        workspace.workspaceId
      );
      const allSourcePackages = await repository.listSourcePackagesByWorkspace(
        workspace.tenantId,
        workspace.workspaceId
      );
      const allContentReleases = await repository.listContentReleasesByWorkspace(
        workspace.tenantId,
        workspace.workspaceId
      );
      const activatedReleases = [...allContentReleases]
        .filter(candidate => candidate.activatedAt !== null)
        .sort((left, right) =>
          (left.activatedAt ?? left.createdAt).localeCompare(
            right.activatedAt ?? right.createdAt
          )
        );
      const activatedIndex = activatedReleases.findIndex(
        candidate =>
          candidate.contentReleaseId === contentRelease.contentReleaseId
      );
      const previousActivatedContentReleaseId =
        activatedIndex > 0
          ? activatedReleases[activatedIndex - 1]?.contentReleaseId ?? null
          : null;
      const nextActivatedContentReleaseId =
        activatedIndex >= 0 &&
        activatedIndex < activatedReleases.length - 1
          ? activatedReleases[activatedIndex + 1]?.contentReleaseId ?? null
          : null;

      return {
        contentRelease,
        importJob,
        sourcePackage,
        participantSessions,
        participantRosterEntries,
        testRuns,
        previousActivatedContentReleaseId,
        nextActivatedContentReleaseId,
        workspaceReleaseHistory: buildWorkspaceContentReleaseListItems({
          contentReleases: allContentReleases,
          importJobs: allImportJobs,
          sourcePackages: allSourcePackages,
          participantSessions: allParticipantSessions,
          testRuns: allTestRuns
        })
      };
    }
  };
}
