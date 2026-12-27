import type {
  ContentRelease,
  ImportJob,
  ParticipantSession,
  SourcePackage,
  TestRun,
  WorkspaceSourcePackageDeletionReadiness
} from "@testcenter-rewrite-app/domain";
import type { FirstSliceRepository } from "../ports/repository-contracts.js";

// A loose file has no releases of its own until it has an import job. Other
// workspace files may still depend on it, so always read the full file graph.
// The store checks the expected jobs, releases and references again on write.
export const readSourcePackageDeletionContext = async (
  repository: Pick<FirstSliceRepository,
    | "listContentReleasesByWorkspace"
    | "listImportJobsByWorkspace"
    | "listParticipantSessionsByWorkspace"
    | "listSourcePackagesByWorkspace"
    | "listTestRunsByWorkspace"
    | "listWorkspaceActivityEventsByWorkspace"
  >,
  source: SourcePackage
) => {
  const { tenantId, workspaceId, sourcePackageId } = source;
  const [sourcePackages, activityEvents, importJobs] = await Promise.all([
    repository.listSourcePackagesByWorkspace(tenantId, workspaceId),
    repository.listWorkspaceActivityEventsByWorkspace(tenantId, workspaceId),
    repository.listImportJobsByWorkspace(tenantId, workspaceId)
  ]);
  const jobIds = new Set(importJobs.filter(job => job.sourcePackageId === sourcePackageId).map(job => job.importJobId));
  const contentReleases = jobIds.size
    ? (await repository.listContentReleasesByWorkspace(tenantId, workspaceId)).filter(release => jobIds.has(release.importJobId))
    : [];
  const [participantSessions, testRuns] = contentReleases.length
    ? await Promise.all([
        repository.listParticipantSessionsByWorkspace(tenantId, workspaceId),
        repository.listTestRunsByWorkspace(tenantId, workspaceId)
      ])
    : [[], []];
  return { sourcePackages, activityEvents, importJobs, contentReleases, participantSessions, testRuns };
};

export const buildSourcePackageDeletionReadiness = (input: {
  sourcePackage: SourcePackage;
  importJobs: ImportJob[];
  contentReleases: ContentRelease[];
  participantSessions: ParticipantSession[];
  testRuns: TestRun[];
  workspaceSourcePackageReferences?: Array<{
    sourcePackageId: string;
    referencingSourcePackageId: string;
  }>;
}): WorkspaceSourcePackageDeletionReadiness => {
  const importJobs = input.importJobs
    .filter(
      importJob => importJob.sourcePackageId === input.sourcePackage.sourcePackageId
    )
    .sort((left, right) => right.createdAt.localeCompare(left.createdAt));
  const importJobIds = new Set(importJobs.map(importJob => importJob.importJobId));
  const contentReleases = input.contentReleases
    .filter(contentRelease => importJobIds.has(contentRelease.importJobId))
    .sort((left, right) => right.createdAt.localeCompare(left.createdAt));
  const contentReleaseIds = new Set(
    contentReleases.map(contentRelease => contentRelease.contentReleaseId)
  );
  const blockingDependencies: WorkspaceSourcePackageDeletionReadiness["blockingDependencies"] = [
    ...importJobs
      .filter(importJob => importJob.status === "queued" || importJob.status === "running")
      .map(importJob => ({
        dependencyType: "active_import_job" as const,
        dependencyId: importJob.importJobId,
        status: importJob.status
      })),
    ...contentReleases
      .filter(contentRelease => contentRelease.status === "active")
      .map(contentRelease => ({
        dependencyType: "active_content_release" as const,
        dependencyId: contentRelease.contentReleaseId,
        status: contentRelease.status
      })),
    ...input.participantSessions
      .filter(participantSession =>
        participantSession.contentReleaseId !== null && contentReleaseIds.has(participantSession.contentReleaseId)
      )
      .map(participantSession => ({
        dependencyType: "participant_session" as const,
        dependencyId: participantSession.participantSessionId,
        status: participantSession.status
      })),
    ...input.testRuns
      .filter(testRun => contentReleaseIds.has(testRun.contentReleaseId))
      .map(testRun => ({
        dependencyType: "test_run" as const,
        dependencyId: testRun.testRunId,
        status: testRun.status
      })),
    ...(input.workspaceSourcePackageReferences ?? [])
      .filter(
        reference =>
          reference.sourcePackageId === input.sourcePackage.sourcePackageId
      )
      .map(reference => ({
        dependencyType: "workspace_source_package_reference" as const,
        dependencyId: reference.referencingSourcePackageId,
        status: "referenced"
      }))
  ].sort((left, right) =>
    `${left.dependencyType}:${left.dependencyId}`.localeCompare(
      `${right.dependencyType}:${right.dependencyId}`
    )
  );

  return {
    sourcePackage: {
      ...input.sourcePackage,
      sourceDocument: null
    },
    canDelete: blockingDependencies.length === 0,
    importJobs,
    contentReleases,
    blockingDependencies
  };
};
