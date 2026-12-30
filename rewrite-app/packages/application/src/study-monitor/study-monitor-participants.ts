import type {
  ContentRelease,
  ContentReleaseRuntimeSnapshot,
  ParticipantRosterEntry,
  ParticipantSession,
  TestRun,
  Workspace,
  WorkspaceReview,
  WorkspaceStudyMonitorParticipantDetail,
  WorkspaceStudyMonitorParticipantMatrix
} from "@testcenter-rewrite-app/domain";
import type { FirstSliceRepository } from "../ports/repository-contracts.js";
import { resolveParticipantGroupLabel } from "../reporting/participant-group-labels.js";
import { normalizeTestRun, toPublicParticipantRosterEntry } from "../participant-run-projection.js";
import { resolveVisibleBookletUnits } from "../runtime-booklet-path.js";
import {
  getLatestTestRunByParticipantSessionId,
  projectStudyMonitorResponseRuns
} from "./study-monitor-scope.js";
import type { WorkspaceResponseRun } from "../reporting/workspace-responses.js";

export const buildStudyMonitorParticipantMatrix = (input: {
  tenantKey: string;
  workspaceKey: string;
  generatedAt: string;
  participantSessions: ParticipantSession[];
  participantRosterEntries: ParticipantRosterEntry[];
  latestRunsBySessionId: ReadonlyMap<string, TestRun>;
  contentReleases: ContentRelease[];
  reviews: WorkspaceReview[];
  responseRuns: ReadonlyMap<string, WorkspaceResponseRun>;
}): WorkspaceStudyMonitorParticipantMatrix => {
  const rosterEntriesByLoginKey = new Map(
    input.participantRosterEntries.map(rosterEntry => [
      rosterEntry.loginKey,
      rosterEntry
    ])
  );
  const contentReleasesById = new Map(
    input.contentReleases.map(contentRelease => [
      contentRelease.contentReleaseId,
      contentRelease
    ])
  );
  const reviewsByRunAndUnit = new Map<string, number>();
  for (const review of input.reviews) {
    const key = `${review.testRunId}\u0000${review.unitKey ?? ""}`;
    reviewsByRunAndUnit.set(key, (reviewsByRunAndUnit.get(key) ?? 0) + 1);
  }

  const findBooklet = (
    bookletKey: string | null | undefined,
    preferredContentRelease?: ContentRelease | null
  ): ContentReleaseRuntimeSnapshot["bookletEntries"][number] | null => {
    const normalizedBookletKey = bookletKey?.trim();
    if (!normalizedBookletKey) {
      return null;
    }

    return (
      preferredContentRelease?.runtimeSnapshot.bookletEntries.find(
        bookletEntry => bookletEntry.bookletKey === normalizedBookletKey
      ) ??
      input.contentReleases
        .flatMap(contentRelease => contentRelease.runtimeSnapshot.bookletEntries)
        .find(bookletEntry => bookletEntry.bookletKey === normalizedBookletKey) ??
      null
    );
  };

  const createRows = (inputRow: {
    loginKey: string;
    groupKey: string;
    groupLabel: string;
    displayName: string | null;
    rosterBookletKey: string | null;
    participantSession: ParticipantSession | null;
    testRun: TestRun | null;
    booklet: ContentReleaseRuntimeSnapshot["bookletEntries"][number] | null;
    latestActivityAt: string | null;
  }): WorkspaceStudyMonitorParticipantMatrix["rows"] => {
    const expectedUnits = inputRow.testRun
      ? resolveVisibleBookletUnits(inputRow.booklet ?? undefined, inputRow.testRun)
      : inputRow.booklet?.unitEntries ?? [];
    const responses = inputRow.testRun
      ? input.responseRuns.get(inputRow.testRun.testRunId)?.responses ??
        new Map(Object.entries(inputRow.testRun.unitResponses))
      : undefined;
    const unitEntries =
      expectedUnits.length > 0
        ? expectedUnits
        : Array.from(responses?.keys() ?? [], unitKey => ({
            unitKey,
            displayLabel: unitKey
          }));
    const expectedUnitKeys = new Set(expectedUnits.map(unit => unit.unitKey));
    const units =
      unitEntries.length > 0
        ? unitEntries
        : [
            {
              unitKey: "",
              displayLabel: ""
            }
          ];

    return units.map(unit => {
      const response = responses?.get(unit.unitKey) ?? null;
      const reviewCount = inputRow.testRun
        ? reviewsByRunAndUnit.get(`${inputRow.testRun.testRunId}\u0000${unit.unitKey}`) ??
          0
        : 0;

      return {
        tenantKey: input.tenantKey,
        workspaceKey: input.workspaceKey,
        loginKey: inputRow.loginKey,
        groupKey: inputRow.groupKey,
        groupLabel: inputRow.groupLabel,
        displayName: inputRow.displayName,
        rosterBookletKey: inputRow.rosterBookletKey,
        participantSessionId:
          inputRow.participantSession?.participantSessionId ?? null,
        participantSessionStatus:
          inputRow.participantSession?.status ?? "not_started",
        testRunId: inputRow.testRun?.testRunId ?? null,
        testRunStatus: inputRow.testRun?.status ?? "not_started",
        bookletKey:
          inputRow.testRun?.bookletKey ??
          inputRow.rosterBookletKey ??
          inputRow.booklet?.bookletKey ??
          null,
        unitKey: unit.unitKey,
        unitLabel: unit.displayLabel,
        expected:
          expectedUnitKeys.size === 0 ? inputRow.booklet == null : expectedUnitKeys.has(unit.unitKey),
        answered: response != null,
        responseLength: response?.length ?? 0,
        reviewCount,
        latestActivityAt: inputRow.latestActivityAt
      };
    });
  };

  const sessionRows = input.participantSessions.flatMap(participantSession => {
    const rosterEntry = rosterEntriesByLoginKey.get(participantSession.loginKey) ?? null;
    const latestRun =
      input.latestRunsBySessionId.get(participantSession.participantSessionId) ?? null;
    const contentRelease =
      (latestRun ? contentReleasesById.get(latestRun.contentReleaseId) : null) ??
      (participantSession.contentReleaseId === null ? undefined : contentReleasesById.get(participantSession.contentReleaseId)) ??
      null;
    const booklet = findBooklet(
      latestRun?.bookletKey ?? rosterEntry?.bookletKey,
      contentRelease
    );

    return createRows({
      loginKey: participantSession.loginKey,
      groupKey: participantSession.groupKey,
      groupLabel: resolveParticipantGroupLabel(
        rosterEntry,
        participantSession.groupKey
      ),
      displayName: rosterEntry?.displayName ?? null,
      rosterBookletKey: rosterEntry?.bookletKey ?? null,
      participantSession,
      testRun: latestRun,
      booklet,
      latestActivityAt: latestRun?.updatedAt ?? participantSession.createdAt
    });
  });
  const sessionLoginKeys = new Set(
    input.participantSessions.map(participantSession => participantSession.loginKey)
  );
  const rosterOnlyRows = input.participantRosterEntries
    .filter(rosterEntry => !sessionLoginKeys.has(rosterEntry.loginKey))
    .flatMap(rosterEntry => {
      const booklet = findBooklet(rosterEntry.bookletKey, null);
      return createRows({
        loginKey: rosterEntry.loginKey,
        groupKey: rosterEntry.groupKey,
        groupLabel: resolveParticipantGroupLabel(
          rosterEntry,
          rosterEntry.groupKey
        ),
        displayName: rosterEntry.displayName,
        rosterBookletKey: rosterEntry.bookletKey,
        participantSession: null,
        testRun: null,
        booklet,
        latestActivityAt: rosterEntry.importedAt
      });
    });

  const rows = [...sessionRows, ...rosterOnlyRows].sort(
    (left, right) =>
      left.groupKey.localeCompare(right.groupKey) ||
      left.loginKey.localeCompare(right.loginKey) ||
      (left.bookletKey ?? "").localeCompare(right.bookletKey ?? "") ||
      left.unitKey.localeCompare(right.unitKey)
  );

  return {
    tenantKey: input.tenantKey,
    workspaceKey: input.workspaceKey,
    generatedAt: input.generatedAt,
    rows
  };
};

export const buildStudyMonitorParticipantDetail = async (
  repository: Pick<FirstSliceRepository, "listOriginalUnitsByWorkspace">,
  workspace: Workspace,
  input: {
    tenantKey: string;
    workspaceKey: string;
    loginKey: string;
    generatedAt: string;
    participantSessions: ParticipantSession[];
    participantRosterEntries: ParticipantRosterEntry[];
    testRuns: TestRun[];
    contentReleases: ContentRelease[];
    reviews: WorkspaceReview[];
  }
): Promise<WorkspaceStudyMonitorParticipantDetail> => {
  const loginKey = input.loginKey.trim();
  const rosterEntry =
    input.participantRosterEntries.find(entry => entry.loginKey === loginKey) ??
    null;
  const sessions = input.participantSessions
    .filter(participantSession => participantSession.loginKey === loginKey)
    .sort(
      (left, right) =>
        right.createdAt.localeCompare(left.createdAt) ||
        right.participantSessionId.localeCompare(left.participantSessionId)
    );
  const participantSessionIds = new Set(
    sessions.map(participantSession => participantSession.participantSessionId)
  );
  const testRuns = input.testRuns
    .map(normalizeTestRun)
    .filter(testRun => participantSessionIds.has(testRun.participantSessionId))
    .sort(
      (left, right) =>
        right.updatedAt.localeCompare(left.updatedAt) ||
        right.testRunId.localeCompare(left.testRunId)
    );
  const testRunIds = new Set(testRuns.map(testRun => testRun.testRunId));
  const reviews = input.reviews.filter(review => testRunIds.has(review.testRunId));
  const sessionsById = new Map(
    sessions.map(participantSession => [
      participantSession.participantSessionId,
      participantSession
    ])
  );
  const responseRuns = await projectStudyMonitorResponseRuns(
    repository, workspace, sessions, testRuns, input.contentReleases
  );
  const runDetails = testRuns.map(testRun => ({
    testRun,
    participantSession: sessionsById.get(testRun.participantSessionId) ?? null,
    responseCount: responseRuns.get(testRun.testRunId)?.responses.size ?? Object.keys(testRun.unitResponses).length,
    reviewCount: reviews.filter(review => review.testRunId === testRun.testRunId).length
  }));
  const matrix = buildStudyMonitorParticipantMatrix({
    tenantKey: input.tenantKey,
    workspaceKey: input.workspaceKey,
    generatedAt: input.generatedAt,
    participantSessions: sessions,
    participantRosterEntries: rosterEntry ? [rosterEntry] : [],
    latestRunsBySessionId: getLatestTestRunByParticipantSessionId(testRuns),
    responseRuns,
    contentReleases: input.contentReleases,
    reviews
  });
  const latestActivityAt =
    testRuns.map(testRun => testRun.updatedAt).sort().at(-1) ??
    sessions.map(participantSession => participantSession.createdAt).sort().at(-1) ??
    rosterEntry?.importedAt ??
    null;

  return {
    tenantKey: input.tenantKey,
    workspaceKey: input.workspaceKey,
    loginKey,
    groupKey: rosterEntry?.groupKey ?? sessions[0]?.groupKey ?? null,
    groupLabel:
      rosterEntry || sessions[0]
        ? resolveParticipantGroupLabel(
            rosterEntry,
            rosterEntry?.groupKey ?? sessions[0]?.groupKey ?? ""
          )
        : null,
    displayName: rosterEntry?.displayName ?? null,
    rosterBookletKey: rosterEntry?.bookletKey ?? null,
    generatedAt: input.generatedAt,
    rosterEntry: toPublicParticipantRosterEntry(rosterEntry),
    participantSessionCount: sessions.length,
    testRunCount: testRuns.length,
    responseCount: runDetails.reduce((total, run) => total + run.responseCount, 0),
    reviewCount: reviews.length,
    latestActivityAt,
    sessions,
    testRuns: runDetails,
    unitRows: matrix.rows
  };
};
