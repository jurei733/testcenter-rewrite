import type {
  ContentRelease,
  ContentReleaseBookletEntry,
  ParticipantExecutionMode,
  ParticipantRosterEntry,
  ParticipantSession,
  TestRun,
  Workspace,
  WorkspaceReview
} from "@testcenter-rewrite-app/domain";
import type { FirstSliceRepository } from "../ports/repository-contracts.js";
import { normalizeTestRun, resolveParticipantExecutionMode } from "../participant-run-projection.js";
import { normalizeWorkspaceReview } from "../review-input.js";
import { mergeNativeUnitResponses } from "../reporting/workspace-responses.js";
import type { WorkspaceResponseRun } from "../reporting/workspace-responses.js";

export const getLatestTestRunByParticipantSessionId = (
  testRuns: TestRun[]
): Map<string, TestRun> => {
  const latestBySessionId = new Map<string, TestRun>();
  for (const testRun of testRuns) {
    const currentLatest = latestBySessionId.get(testRun.participantSessionId);
    if (!currentLatest || testRun.updatedAt.localeCompare(currentLatest.updatedAt) > 0) {
      latestBySessionId.set(testRun.participantSessionId, normalizeTestRun(testRun));
    }
  }
  return latestBySessionId;
};

export const projectStudyMonitorResponseRuns = async (
  repository: Pick<FirstSliceRepository, "listOriginalUnitsByWorkspace">,
  workspace: Workspace,
  sessions: ParticipantSession[],
  testRuns: Iterable<TestRun>,
  contentReleases: ContentRelease[]
): Promise<Map<string, WorkspaceResponseRun>> => {
  const sessionsById = new Map(sessions.map(person => [person.participantSessionId, person]));
  const responseRuns = new Map<string, WorkspaceResponseRun>();
  for (const run of testRuns) {
    const person = sessionsById.get(run.participantSessionId);
    if (person) {
      responseRuns.set(run.testRunId, { run, person, responses: new Map(Object.entries(run.unitResponses)) });
    }
  }

  const releasesById = new Map(contentReleases.map(release => [release.contentReleaseId, release]));
  const bookletsByKey = new Map<string, ContentReleaseBookletEntry>();
  for (const release of contentReleases) {
    for (const booklet of release.runtimeSnapshot.bookletEntries) {
      if (!bookletsByKey.has(booklet.bookletKey)) bookletsByKey.set(booklet.bookletKey, booklet);
    }
  }
  await mergeNativeUnitResponses(repository, workspace, responseRuns, run =>
    releasesById.get(run.contentReleaseId)?.runtimeSnapshot.bookletEntries.find(booklet =>
      booklet.bookletKey === run.bookletKey) ?? bookletsByKey.get(run.bookletKey)
  );
  return responseRuns;
};

export const scopeStudyMonitorDataToMonitorableModes = (input: {
  participantSessions: ParticipantSession[];
  participantRosterEntries: ParticipantRosterEntry[];
  testRuns: TestRun[];
  reviews: WorkspaceReview[];
}): {
  participantSessions: ParticipantSession[];
  participantRosterEntries: ParticipantRosterEntry[];
  testRuns: TestRun[];
  reviews: WorkspaceReview[];
} => {
  const rosterEntriesByLoginKey = new Map(
    input.participantRosterEntries.map(rosterEntry => [
      rosterEntry.loginKey,
      rosterEntry
    ])
  );
  const modeByParticipantSessionId = new Map<
    string,
    ParticipantExecutionMode
  >();
  for (const testRun of input.testRuns) {
    if (testRun.executionMode) {
      modeByParticipantSessionId.set(
        testRun.participantSessionId,
        testRun.executionMode
      );
    }
  }
  const participantSessions = input.participantSessions.filter(
    participantSession =>
      resolveParticipantExecutionMode(
        participantSession.executionMode ??
          modeByParticipantSessionId.get(
            participantSession.participantSessionId
          ) ??
          rosterEntriesByLoginKey.get(participantSession.loginKey)?.executionMode
      ).monitorable
  );
  const participantSessionsById = new Map(
    participantSessions.map(participantSession => [
      participantSession.participantSessionId,
      participantSession
    ])
  );
  const monitorableParticipantSessionIds = new Set(
    participantSessionsById.keys()
  );
  const testRuns = input.testRuns.filter(testRun => {
    const participantSession = participantSessionsById.get(
      testRun.participantSessionId
    );
    return (
      monitorableParticipantSessionIds.has(testRun.participantSessionId) &&
      resolveParticipantExecutionMode(
        testRun.executionMode ??
          participantSession?.executionMode ??
          (participantSession
            ? rosterEntriesByLoginKey.get(participantSession.loginKey)?.executionMode
            : undefined)
      ).monitorable
    );
  });
  const monitorableTestRunIds = new Set(
    testRuns.map(testRun => testRun.testRunId)
  );

  return {
    participantSessions,
    participantRosterEntries: input.participantRosterEntries.filter(
      rosterEntry =>
        resolveParticipantExecutionMode(rosterEntry.executionMode).monitorable
    ),
    testRuns,
    reviews: input.reviews
      .map(normalizeWorkspaceReview)
      .filter(review => monitorableTestRunIds.has(review.testRunId))
  };
};
