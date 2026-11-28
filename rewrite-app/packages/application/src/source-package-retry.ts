import { isDeepStrictEqual } from "node:util";
import type { ContentRelease, ImportJob, SourcePackage, WorkspaceActivityEvent } from "@testcenter-rewrite-app/domain";
import { originalWorkspaceFileMutationLifetimeMs } from "./original-workspace-write.js";

export const sourcePackageRetryReservationCode = "source_package_retry_in_progress";

export type SourcePackageRetryAttempt = {
  source: SourcePackage;
  job: ImportJob;
  expectedRetryEventIds: string[];
};

export type SourcePackageRetryMutation = {
  attempt: SourcePackageRetryAttempt;
} & (
  | { kind: "reserve"; checkedAt: string }
  | { kind: "cancel" }
  | {
      kind: "complete";
      checkedAt: string;
      requiresReservation: boolean;
      updatedSource: SourcePackage;
      dependencySnapshot?: SourcePackage;
      expectedDependencyRevision?: string;
      reservedDependencySource?: SourcePackage;
      importJob: ImportJob;
      contentRelease: ContentRelease | null;
      activityEvents: WorkspaceActivityEvent[];
    }
);

const isRetryReservation = (job: ImportJob) =>
  job.status === "running" && job.diagnostics.some(diagnostic =>
    diagnostic.code === sourcePackageRetryReservationCode);

/** Run against the current scoped rows in the same mutation that writes the result.
 * An expired roster reservation can be reclaimed. Only its original owner may
 * complete it while the reservation still exists. */
export const prepareSourcePackageRetryMutation = (
  mutation: SourcePackageRetryMutation,
  currentSource: SourcePackage | null,
  jobs: ImportJob[],
  retryEventIds: string[],
  currentDependency: SourcePackage | null
): { removeReservationIds: string[] } | null => {
  const { source, job, expectedRetryEventIds } = mutation.attempt;
  const scoped = (value: { tenantId: string; workspaceId: string }) =>
    value.tenantId === source.tenantId && value.workspaceId === source.workspaceId;
  const currentAttempt = jobs.find(candidate => candidate.importJobId === job.importJobId);
  if (mutation.kind === "cancel") {
    return currentAttempt && isRetryReservation(currentAttempt)
      ? { removeReservationIds: [job.importJobId] } : null;
  }
  if (!currentSource || currentSource.status === "accepted" ||
      !isDeepStrictEqual(currentSource, source) ||
      !isDeepStrictEqual([...retryEventIds].sort(), [...expectedRetryEventIds].sort())) {
    return null;
  }

  const removeReservationIds: string[] = [];
  const cutoff = Date.parse(mutation.checkedAt) - originalWorkspaceFileMutationLifetimeMs;
  for (const candidate of jobs) {
    if (candidate === currentAttempt || candidate.status !== "running" && candidate.status !== "queued") continue;
    if (!isRetryReservation(candidate) || !(Date.parse(candidate.createdAt) <= cutoff)) return null;
    removeReservationIds.push(candidate.importJobId);
  }
  if (mutation.kind === "reserve") {
    return currentAttempt || !scoped(job) || job.sourcePackageId !== source.sourcePackageId ||
      !isRetryReservation(job) ? null : { removeReservationIds };
  }
  if (mutation.requiresReservation) {
    if (!currentAttempt || !isRetryReservation(currentAttempt)) return null;
  } else if (currentAttempt) {
    return null;
  }

  const { updatedSource, dependencySnapshot, reservedDependencySource, importJob, contentRelease, activityEvents } = mutation;
  const releaseId = contentRelease?.contentReleaseId ?? null;
  const imported = activityEvents.find(event => event.eventType ===
    (importJob.status === "completed" ? "import_job_completed" : "import_job_failed"));
  const retried = activityEvents.find(event => event.eventType === "source_package_import_retried");
  const newDependency = dependencySnapshot && !reservedDependencySource;
  const assembled = activityEvents.find(event => event.eventType === "source_package_assembled");
  if (!scoped(updatedSource) || !scoped(importJob) ||
      updatedSource.sourcePackageId !== source.sourcePackageId ||
      updatedSource.uploadedAt !== source.uploadedAt ||
      dependencySnapshot && (!scoped(dependencySnapshot) ||
        dependencySnapshot.sourcePackageId === source.sourcePackageId ||
        dependencySnapshot.status !== updatedSource.status) ||
      reservedDependencySource && (!mutation.requiresReservation ||
        !isDeepStrictEqual(currentDependency, reservedDependencySource) ||
        dependencySnapshot?.sourcePackageId !== reservedDependencySource.sourcePackageId) ||
      newDependency && (!assembled || assembled.subjectType !== "source_package" ||
        assembled.subjectId !== dependencySnapshot.sourcePackageId ||
        assembled.details.rootSourcePackageId !== source.sourcePackageId) ||
      importJob.importJobId !== job.importJobId ||
      importJob.sourcePackageId !== (dependencySnapshot ?? source).sourcePackageId ||
      importJob.status !== "completed" && importJob.status !== "failed" ||
      updatedSource.status !== (importJob.status === "completed" ? "accepted" : "rejected") ||
      contentRelease && (!scoped(contentRelease) || importJob.status !== "completed" ||
        contentRelease.status !== "staged" || contentRelease.activatedAt !== null ||
        contentRelease.importJobId !== importJob.importJobId) ||
      activityEvents.length !== (newDependency ? 3 : 2) ||
      new Set(activityEvents.map(event => event.activityEventId)).size !== activityEvents.length ||
      !activityEvents.every(scoped) ||
      !imported || imported.subjectType !== "import_job" || imported.subjectId !== importJob.importJobId ||
      imported.details.sourcePackageId !== importJob.sourcePackageId ||
      (imported.details.contentReleaseId ?? null) !== releaseId ||
      !retried || retried.subjectType !== "source_package" || retried.subjectId !== source.sourcePackageId ||
      retried.details.importJobId !== importJob.importJobId || retried.details.stagedContentReleaseId !== releaseId) {
    return null;
  }
  return { removeReservationIds };
};
