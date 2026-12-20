import { createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import type { WorkspaceFilePublicationInput } from "./workspace-file-publication.js";
import type { ContentRelease, ImportJob, SourcePackage, WorkspaceActivityEvent } from "@testcenter-rewrite-app/domain";
import { originalWorkspaceFileMutationLifetimeMs, type OriginalWorkspaceFileMutation, type OriginalWorkspaceWriteAuthority } from "./original-workspace-write.js";

// Persisted reservations from retry-only runtimes use this diagnostic code.
export const sourcePackageImportReservationCode = "source_package_retry_in_progress";

export const sourcePackageImportActivityTypes: WorkspaceActivityEvent["eventType"][] = [
  "import_job_completed", "import_job_failed", "source_package_import_retried"
];

export const sourcePackageImportActivityIds = (sourcePackageId: string, events: WorkspaceActivityEvent[]) =>
  events.filter(event => event.eventType === "source_package_import_retried"
    ? event.subjectId === sourcePackageId
    : (event.eventType === "import_job_completed" || event.eventType === "import_job_failed") &&
      (event.details.sourcePackageId === sourcePackageId || event.details.rootSourcePackageId === sourcePackageId))
    .map(event => event.activityEventId).sort();

export const isOriginalDependencyChoiceRelease = (release: ContentRelease,
  expected: {activeContentReleaseId: string; activeContentReleaseActivatedAt: string | null}) =>
  release.contentReleaseId === expected.activeContentReleaseId &&
  release.activatedAt === expected.activeContentReleaseActivatedAt && release.status === "active" &&
  release.runtimeSnapshot.workspaceFilePublication !== undefined;

export type SourcePackageImportAttempt = {
  mode: "import" | "retry";
  source: SourcePackage;
  job: ImportJob;
  expectedImportActivityIds: string[];
};

export type SourcePackageImportMutation = {
  attempt: SourcePackageImportAttempt;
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
      originalDependencyChoice?: {
        authority: OriginalWorkspaceWriteAuthority;
        failedImportJobId: string;
        definitionRevision?: string;
        activeContentReleaseId: string;
        activeContentReleaseActivatedAt: string | null;
        initialPublication?: WorkspaceFilePublicationInput & {contentRelease: ContentRelease};
      };
    }
);

const isImportReservation = (job: ImportJob) =>
  job.status === "running" && job.diagnostics.some(diagnostic =>
    diagnostic.code === sourcePackageImportReservationCode);

export function originalImportReservationDetails(fileMutationId: string | undefined) {
  return fileMutationId ? {
    nativeFileMutationLeaseDigest: createHash("sha256").update(fileMutationId).digest("hex")
  } : undefined;
}

/** Must run in the same authorized write as acquiring the successor lease. */
export function reclaimOriginalFileImportReservations(
  jobs: ImportJob[],
  scope: { tenantId: string; workspaceId: string },
  expiredLease: OriginalWorkspaceFileMutation,
  at: number
): ImportJob[] {
  if (!expiredLease.id || !Number.isFinite(expiredLease.expiresAt) || expiredLease.expiresAt > at) return [];
  const digest = originalImportReservationDetails(expiredLease.id)?.nativeFileMutationLeaseDigest;
  return jobs.filter(job => job.tenantId === scope.tenantId && job.workspaceId === scope.workspaceId &&
    isImportReservation(job) && job.finishedAt === null && Date.parse(job.createdAt) <= expiredLease.expiresAt &&
    job.diagnostics.some(diagnostic => diagnostic.code === sourcePackageImportReservationCode &&
      diagnostic.details?.nativeFileMutationLeaseDigest === digest))
    .map(job => ({ ...job, status: "failed", finishedAt: new Date(at).toISOString(), diagnostics: [{
      severity: "error", code: "original_workspace_file_import_interrupted",
      message: "The workspace file import ended before it could complete."
    }] }));
}

/** Run against the current scoped rows in the same mutation that writes the result.
 * An expired roster reservation can be reclaimed. Only its original owner may
 * complete it while the reservation still exists. */
export const prepareSourcePackageImportMutation = (
  mutation: SourcePackageImportMutation,
  currentSource: SourcePackage | null,
  jobs: ImportJob[],
  importActivityIds: string[],
  currentDependency: SourcePackage | null
): { removeReservationIds: string[] } | null => {
  const { mode, source, job, expectedImportActivityIds } = mutation.attempt;
  const isRetry = mode === "retry";
  const scoped = (value: { tenantId: string; workspaceId: string }) =>
    value.tenantId === source.tenantId && value.workspaceId === source.workspaceId;
  const currentAttempt = jobs.find(candidate => candidate.importJobId === job.importJobId);
  const dependencyChoice = mutation.kind === "complete" ? mutation.originalDependencyChoice : undefined;
  if (mutation.kind === "cancel") {
    return currentAttempt && isImportReservation(currentAttempt)
      ? { removeReservationIds: [job.importJobId] } : null;
  }
  if (!currentSource || (isRetry && currentSource.status === "accepted") ||
      !isDeepStrictEqual(currentSource, source) ||
      !isDeepStrictEqual(importActivityIds, expectedImportActivityIds)) {
    return null;
  }

  const removeReservationIds: string[] = [];
  const cutoff = Date.parse(mutation.checkedAt) - originalWorkspaceFileMutationLifetimeMs;
  for (const candidate of jobs) {
    if (candidate === currentAttempt || candidate.status !== "running" && candidate.status !== "queued") continue;
    if (!isImportReservation(candidate) || !(Date.parse(candidate.createdAt) <= cutoff)) return null;
    removeReservationIds.push(candidate.importJobId);
  }
  if (mutation.kind === "reserve") {
    return currentAttempt || !scoped(job) || job.sourcePackageId !== source.sourcePackageId ||
      !isImportReservation(job) ? null : { removeReservationIds };
  }
  if (mutation.requiresReservation) {
    if (!currentAttempt || !isImportReservation(currentAttempt)) return null;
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
  const importStatus = importJob.status === "completed" ? "accepted" : "rejected";
  const rootUnchanged = dependencySnapshot && !isRetry && !dependencyChoice;
  if (dependencyChoice) {
    const failed = jobs.find(candidate => candidate.importJobId === dependencyChoice.failedImportJobId);
    const publication = dependencyChoice.initialPublication;
    if (publication && (!scoped(publication.sourcePackage) ||
        publication.expectedActiveContentReleaseId !== null ||
        publication.contentRelease.contentReleaseId !== dependencyChoice.activeContentReleaseId ||
        publication.contentRelease.activatedAt !== dependencyChoice.activeContentReleaseActivatedAt ||
        publication.sourcePackage.sourcePackageId === dependencySnapshot?.sourcePackageId ||
        publication.sourcePackage.sourcePackageId === updatedSource.sourcePackageId ||
        publication.importJob.importJobId === importJob.importJobId ||
        publication.activityEvents.some(event => activityEvents.some(other => other.activityEventId === event.activityEventId)))) {
      return null;
    }
    if (isRetry || source.status !== "rejected" || mutation.requiresReservation ||
        !dependencyChoice.authority.fileMutationId || !scoped(dependencyChoice.authority) ||
        !failed || failed.status !== "failed" ||
        !failed.diagnostics.some(diagnostic => diagnostic.code === "source_document_workspace_dependency_ambiguous" &&
          diagnostic.details?.rootSourcePackageId === source.sourcePackageId) ||
        !newDependency || !mutation.expectedDependencyRevision || contentRelease ||
        importJob.status !== "completed" || assembled?.details.assemblyMode !== "workspace_dependencies" ||
        imported?.details.previousImportJobId !== failed.importJobId ||
        imported?.details.originalContentReleaseId !== dependencyChoice.activeContentReleaseId ||
        !isDeepStrictEqual(updatedSource, {...source, status: "accepted"})) return null;
  }
  if (!scoped(updatedSource) || !scoped(importJob) ||
      updatedSource.sourcePackageId !== source.sourcePackageId ||
      updatedSource.uploadedAt !== source.uploadedAt ||
      (!isRetry && (updatedSource.fileName !== source.fileName ||
        updatedSource.mediaType !== source.mediaType || updatedSource.sourceDocument !== source.sourceDocument)) ||
      (rootUnchanged ? !isDeepStrictEqual(updatedSource, source) : updatedSource.status !== importStatus) ||
      dependencySnapshot && (!scoped(dependencySnapshot) ||
        dependencySnapshot.sourcePackageId === source.sourcePackageId ||
        dependencySnapshot.status !== importStatus) ||
      reservedDependencySource && (!mutation.requiresReservation ||
        !isDeepStrictEqual(currentDependency, reservedDependencySource) ||
        dependencySnapshot?.sourcePackageId !== reservedDependencySource.sourcePackageId) ||
      newDependency && (!assembled || assembled.subjectType !== "source_package" ||
        assembled.subjectId !== dependencySnapshot.sourcePackageId ||
        assembled.details.rootSourcePackageId !== source.sourcePackageId) ||
      importJob.importJobId !== job.importJobId ||
      importJob.sourcePackageId !== (dependencySnapshot ?? source).sourcePackageId ||
      importJob.status !== "completed" && importJob.status !== "failed" ||
      contentRelease && (!scoped(contentRelease) || importJob.status !== "completed" ||
        contentRelease.status !== "staged" || contentRelease.activatedAt !== null ||
        contentRelease.importJobId !== importJob.importJobId) ||
      activityEvents.length !== 1 + Number(isRetry) + Number(Boolean(newDependency)) ||
      new Set(activityEvents.map(event => event.activityEventId)).size !== activityEvents.length ||
      !activityEvents.every(scoped) ||
      !imported || imported.subjectType !== "import_job" || imported.subjectId !== importJob.importJobId ||
      imported.details.sourcePackageId !== importJob.sourcePackageId ||
      imported.details.rootSourcePackageId !== (dependencySnapshot ? source.sourcePackageId : undefined) ||
      (imported.details.contentReleaseId ?? null) !== releaseId ||
      (isRetry ? !retried || retried.subjectType !== "source_package" || retried.subjectId !== source.sourcePackageId ||
        retried.details.importJobId !== importJob.importJobId || retried.details.stagedContentReleaseId !== releaseId
        : retried !== undefined)) {
    return null;
  }
  return { removeReservationIds };
};
