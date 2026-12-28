import type {
  ContentRelease,
  ContentReleaseSummary,
  ImportJob,
  ParticipantSession,
  SourcePackage,
  TestRun,
  WorkspaceContentReleaseListItem
} from "@testcenter-rewrite-app/domain";

const sortWorkspaceContentReleases = (
  releases: ContentRelease[]
): ContentRelease[] =>
  [...releases].sort((left, right) => {
    const rank = (release: ContentRelease): number => {
      if (release.status === "active") {
        return 0;
      }
      if (release.status === "staged") {
        return 1;
      }
      return 2;
    };

    const rankDelta = rank(left) - rank(right);
    if (rankDelta !== 0) {
      return rankDelta;
    }

    const leftTimestamp = left.activatedAt ?? left.createdAt;
    const rightTimestamp = right.activatedAt ?? right.createdAt;
    return rightTimestamp.localeCompare(leftTimestamp);
  });

export const toContentReleaseSummary = (
  contentRelease: ContentRelease
): ContentReleaseSummary => {
  const { runtimeSnapshot, ...metadata } = contentRelease;
  return {
    ...metadata,
    bookletCount: runtimeSnapshot.bookletEntries.length,
    unitCount: runtimeSnapshot.bookletEntries.reduce(
      (sum, booklet) => sum + booklet.unitEntries.length,
      0
    )
  };
};

// Lists expose identity/status and download readiness, not a duplicate of
// potentially multi-megabyte documents or inline media definitions. Do not
// mutate repository objects: detail/download and import keep the exact bytes.
export const toSourcePackageListSummary = (
  sourcePackage: SourcePackage | null
): SourcePackage | null => sourcePackage ? {
  ...sourcePackage,
  contentStructure: null,
  sourceDocument: null
} : null;

export const buildWorkspaceContentReleaseListItems = (input: {
  contentReleases: ContentRelease[];
  importJobs: ImportJob[];
  sourcePackages: SourcePackage[];
  participantSessions: ParticipantSession[];
  testRuns: TestRun[];
}): WorkspaceContentReleaseListItem[] =>
  sortWorkspaceContentReleases(input.contentReleases).map<WorkspaceContentReleaseListItem>(
    contentRelease => {
      const importJob =
        input.importJobs.find(
          candidate => candidate.importJobId === contentRelease.importJobId
        ) ?? null;
      const sourcePackage =
        importJob
          ? input.sourcePackages.find(
              candidate => candidate.sourcePackageId === importJob.sourcePackageId
            ) ?? null
          : null;

      return {
        contentRelease: toContentReleaseSummary(contentRelease),
        importJob,
        sourcePackage: toSourcePackageListSummary(sourcePackage),
        participantSessionCount: input.participantSessions.filter(
          participantSession =>
            participantSession.contentReleaseId === contentRelease.contentReleaseId
        ).length,
        openTestRunCount: input.testRuns.filter(
          testRun =>
            testRun.contentReleaseId === contentRelease.contentReleaseId &&
            testRun.status !== "completed"
        ).length
      };
    }
  );
