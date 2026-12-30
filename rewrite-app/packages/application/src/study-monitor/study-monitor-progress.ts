import type {
  ContentRelease,
  ContentReleaseRuntimeSnapshot,
  ParticipantRosterEntry,
  ParticipantSession,
  TestRun,
  WorkspaceReview,
  WorkspaceStudyMonitorBookletProgress,
  WorkspaceStudyMonitorUnitProgress
} from "@testcenter-rewrite-app/domain";
import { normalizeTestRun } from "../participant-run-projection.js";
import { getParticipantRosterBookletKeys } from "../roster/roster-booklets.js";
import { resolveVisibleBookletUnits } from "../runtime-booklet-path.js";

export const buildStudyMonitorUnitProgress = (input: {
  participantSessions: ParticipantSession[];
  participantRosterEntries?: ParticipantRosterEntry[];
  testRuns: TestRun[];
  contentReleases: ContentRelease[];
  /** Booklet detail passes scoped Runs; retain that scope for roster-only Units. */
  bookletKey?: string;
}): WorkspaceStudyMonitorUnitProgress[] => {
  const contentReleasesById = new Map(
    input.contentReleases.map(contentRelease => [
      contentRelease.contentReleaseId,
      contentRelease
    ])
  );
  const sessionsById = new Map(
    input.participantSessions.map(participantSession => [
      participantSession.participantSessionId,
      participantSession
    ])
  );
  const progressByUnitKey = new Map<string, WorkspaceStudyMonitorUnitProgress>();

  const ensureProgress = (
    unitKey: string,
    displayLabel: string
  ): WorkspaceStudyMonitorUnitProgress => {
    const existing = progressByUnitKey.get(unitKey);
    if (existing) {
      return existing;
    }

    const created: WorkspaceStudyMonitorUnitProgress = {
      unitKey,
      displayLabel,
      rosterExpectedCount: 0,
      expectedRunCount: 0,
      responseCount: 0,
      missingResponseCount: 0,
      unexpectedResponseCount: 0,
      completedRunCount: 0,
      latestActivityAt: null
    };
    progressByUnitKey.set(unitKey, created);
    return created;
  };

  const runLoginKeysByBookletKey = new Map<string, Set<string>>();
  for (const testRun of input.testRuns.map(normalizeTestRun)) {
    const participantSession = sessionsById.get(testRun.participantSessionId);
    const contentRelease = participantSession
      ? (participantSession.contentReleaseId === null ? undefined : contentReleasesById.get(participantSession.contentReleaseId))
      : null;
    const booklet = contentRelease?.runtimeSnapshot.bookletEntries.find(
      bookletEntry => bookletEntry.bookletKey === testRun.bookletKey
    );
    if (participantSession) {
      const runLoginKeys =
        runLoginKeysByBookletKey.get(testRun.bookletKey) ?? new Set<string>();
      runLoginKeys.add(participantSession.loginKey);
      runLoginKeysByBookletKey.set(testRun.bookletKey, runLoginKeys);
    }
    const responseUnitKeys = new Set(Object.keys(testRun.unitResponses));
    const expectedUnitKeys = new Set<string>();

    for (const unitEntry of resolveVisibleBookletUnits(booklet, testRun)) {
      expectedUnitKeys.add(unitEntry.unitKey);
      const progress = ensureProgress(unitEntry.unitKey, unitEntry.displayLabel);
      progress.expectedRunCount += 1;
      if (responseUnitKeys.has(unitEntry.unitKey)) {
        progress.responseCount += 1;
      } else {
        progress.missingResponseCount += 1;
      }
      if (testRun.status === "completed") {
        progress.completedRunCount += 1;
      }
      if (
        !progress.latestActivityAt ||
        testRun.updatedAt.localeCompare(progress.latestActivityAt) > 0
      ) {
        progress.latestActivityAt = testRun.updatedAt;
      }
    }

    for (const unitKey of responseUnitKeys) {
      if (expectedUnitKeys.has(unitKey)) {
        continue;
      }

      const progress = ensureProgress(unitKey, unitKey);
      progress.responseCount += 1;
      progress.unexpectedResponseCount += 1;
      if (testRun.status === "completed") {
        progress.completedRunCount += 1;
      }
      if (
        !progress.latestActivityAt ||
        testRun.updatedAt.localeCompare(progress.latestActivityAt) > 0
      ) {
        progress.latestActivityAt = testRun.updatedAt;
      }
    }
  }
  for (const rosterEntry of input.participantRosterEntries ?? []) {
    for (const bookletKey of getParticipantRosterBookletKeys(rosterEntry)) {
      if (input.bookletKey !== undefined && bookletKey !== input.bookletKey) continue;
      if (runLoginKeysByBookletKey.get(bookletKey)?.has(rosterEntry.loginKey)) {
        continue;
      }
      const booklet = input.contentReleases
        .flatMap(contentRelease => contentRelease.runtimeSnapshot.bookletEntries)
        .find(bookletEntry => bookletEntry.bookletKey === bookletKey);
      if (!booklet) {
        continue;
      }
      for (const unitEntry of booklet.unitEntries) {
        const progress = ensureProgress(unitEntry.unitKey, unitEntry.displayLabel);
        progress.rosterExpectedCount += 1;
        progress.expectedRunCount += 1;
        progress.missingResponseCount += 1;
        if (
          !progress.latestActivityAt ||
          rosterEntry.importedAt.localeCompare(progress.latestActivityAt) > 0
        ) {
          progress.latestActivityAt = rosterEntry.importedAt;
        }
      }
    }
  }

  return Array.from(progressByUnitKey.values()).sort((left, right) =>
    left.unitKey.localeCompare(right.unitKey)
  );
};

export const buildStudyMonitorBookletProgress = (input: {
  participantSessions: ParticipantSession[];
  participantRosterEntries: ParticipantRosterEntry[];
  testRuns: TestRun[];
  contentReleases: ContentRelease[];
  reviews: WorkspaceReview[];
}): WorkspaceStudyMonitorBookletProgress[] => {
  type MutableBookletProgress = WorkspaceStudyMonitorBookletProgress & {
    participantSessionIds: Set<string>;
  };
  const contentReleasesById = new Map(
    input.contentReleases.map(contentRelease => [
      contentRelease.contentReleaseId,
      contentRelease
    ])
  );
  const sessionsById = new Map(
    input.participantSessions.map(participantSession => [
      participantSession.participantSessionId,
      participantSession
    ])
  );
  const reviewsByTestRunId = new Map<string, number>();
  for (const review of input.reviews) {
    reviewsByTestRunId.set(
      review.testRunId,
      (reviewsByTestRunId.get(review.testRunId) ?? 0) + 1
    );
  }
  const progressByBookletKey = new Map<string, MutableBookletProgress>();

  const findBooklet = (
    bookletKey: string,
    preferredContentRelease?: ContentRelease
  ): ContentReleaseRuntimeSnapshot["bookletEntries"][number] | undefined =>
    preferredContentRelease?.runtimeSnapshot.bookletEntries.find(
      bookletEntry => bookletEntry.bookletKey === bookletKey
    ) ??
    input.contentReleases
      .flatMap(contentRelease => contentRelease.runtimeSnapshot.bookletEntries)
      .find(bookletEntry => bookletEntry.bookletKey === bookletKey);

  const findBookletDisplayLabel = (
    bookletKey: string,
    preferredContentRelease?: ContentRelease
  ): string => {
    const booklet = findBooklet(bookletKey, preferredContentRelease);
    return booklet?.displayLabel ?? bookletKey;
  };

  const ensureProgress = (
    bookletKey: string,
    contentRelease?: ContentRelease
  ): MutableBookletProgress => {
    const booklet = findBooklet(bookletKey, contentRelease);
    const existing = progressByBookletKey.get(bookletKey);
    if (existing) {
      if (existing.unitCount === 0 && booklet) {
        existing.unitCount = booklet.unitEntries.length;
      }
      if (existing.displayLabel === bookletKey && booklet?.displayLabel) {
        existing.displayLabel = booklet.displayLabel;
      }
      return existing;
    }

    const created: MutableBookletProgress = {
      bookletKey,
      displayLabel: booklet?.displayLabel ?? findBookletDisplayLabel(bookletKey),
      expectedParticipantCount: 0,
      rosterEntryCount: 0,
      participantSessionCount: 0,
      participantSessionIds: new Set<string>(),
      testRunCount: 0,
      notStartedCount: 0,
      createdCount: 0,
      runningCount: 0,
      pausedCount: 0,
      completedCount: 0,
      responseCount: 0,
      reviewCount: 0,
      unitCount: booklet?.unitEntries.length ?? 0,
      latestActivityAt: null
    };
    progressByBookletKey.set(bookletKey, created);
    return created;
  };

  const sessionLoginKeysByBookletKey = new Map<string, Set<string>>();
  for (const testRun of input.testRuns.map(normalizeTestRun)) {
    const participantSession = sessionsById.get(testRun.participantSessionId);
    const contentRelease =
      contentReleasesById.get(testRun.contentReleaseId) ??
      (participantSession
        ? (participantSession.contentReleaseId === null ? undefined : contentReleasesById.get(participantSession.contentReleaseId))
        : undefined);
    const progress = ensureProgress(testRun.bookletKey, contentRelease);
    const previousParticipantSessionCount = progress.participantSessionIds.size;
    progress.participantSessionIds.add(testRun.participantSessionId);
    progress.participantSessionCount = progress.participantSessionIds.size;
    if (progress.participantSessionCount > previousParticipantSessionCount) {
      progress.expectedParticipantCount += 1;
    }
    if (participantSession) {
      const sessionLoginKeys =
        sessionLoginKeysByBookletKey.get(testRun.bookletKey) ?? new Set<string>();
      sessionLoginKeys.add(participantSession.loginKey);
      sessionLoginKeysByBookletKey.set(testRun.bookletKey, sessionLoginKeys);
    }
    progress.testRunCount += 1;
    progress.responseCount += Object.keys(testRun.unitResponses).length;
    progress.reviewCount += reviewsByTestRunId.get(testRun.testRunId) ?? 0;
    if (testRun.status === "created") {
      progress.createdCount += 1;
    } else if (testRun.status === "running") {
      progress.runningCount += 1;
    } else if (testRun.status === "paused") {
      progress.pausedCount += 1;
    } else if (testRun.status === "completed") {
      progress.completedCount += 1;
    }
    if (
      !progress.latestActivityAt ||
      testRun.updatedAt.localeCompare(progress.latestActivityAt) > 0
    ) {
      progress.latestActivityAt = testRun.updatedAt;
    }
  }
  for (const rosterEntry of input.participantRosterEntries) {
    for (const bookletKey of getParticipantRosterBookletKeys(rosterEntry)) {
      const progress = ensureProgress(bookletKey);
      progress.rosterEntryCount += 1;
      const sessionLoginKeys =
        sessionLoginKeysByBookletKey.get(bookletKey) ?? new Set<string>();
      if (!sessionLoginKeys.has(rosterEntry.loginKey)) {
        progress.expectedParticipantCount += 1;
        progress.notStartedCount += 1;
      }
      if (
        !progress.latestActivityAt ||
        rosterEntry.importedAt.localeCompare(progress.latestActivityAt) > 0
      ) {
        progress.latestActivityAt = rosterEntry.importedAt;
      }
    }
  }

  return Array.from(progressByBookletKey.values())
    .map(({ participantSessionIds: _participantSessionIds, ...progress }) => progress)
    .sort((left, right) => left.bookletKey.localeCompare(right.bookletKey));
};
