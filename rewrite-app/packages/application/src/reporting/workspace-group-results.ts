import type {
  ParticipantRosterEntry,
  ParticipantTestLog,
  WorkspaceGroupResultSummary
} from "@testcenter-rewrite-app/domain";
import type { FirstSliceRepository } from "../ports/repository-contracts.js";
import { projectOriginalStartedTests } from "../original-group-results.js";
import type { OriginalGroupResultInventory } from "../original-group-results.js";
import { selectOriginalSavedUnitKeys } from "../original-saved-unit-projection.js";
import { buildParticipantGroupLabels } from "./participant-group-labels.js";

const listGroupResultsForWorkspace = (input: {
  tenantKey: string;
  workspaceKey: string;
  tenantId: string;
  workspaceId: string;
  inventory: OriginalGroupResultInventory;
  requireCompleteNativeHistory?: boolean;
  participantRosterEntries: ParticipantRosterEntry[];
  testLogs: ParticipantTestLog[];
}): WorkspaceGroupResultSummary[] => {
  const {inventory} = input;
  const participantSessionsById = new Map(
    inventory.people.map(participantSession => [
      participantSession.participantSessionId,
      participantSession
    ])
  );
  const groupLabels = buildParticipantGroupLabels(
    input.participantRosterEntries
  );
  const reviewsByTestRunId = new Map<string, number>();
  for (const review of inventory.reviews) {
    reviewsByTestRunId.set(
      review.testRunId,
      (reviewsByTestRunId.get(review.testRunId) ?? 0) + 1
    );
  }
  const testLogsByTestRunId = new Map<string, number>();
  for (const testLog of input.testLogs) {
    testLogsByTestRunId.set(
      testLog.testRunId,
      (testLogsByTestRunId.get(testLog.testRunId) ?? 0) + 1
    );
  }

  // The Original-compatible table requires native opening evidence even
  // when it also shows canonical results. The legacy summary may approximate.
  const started = projectOriginalStartedTests({
    ...inventory, tenantId: input.tenantId, workspaceId: input.workspaceId,
    runs: input.requireCompleteNativeHistory ? inventory.runs : inventory.runs.filter(run => run.lastOpenedAt !== undefined)
  });
  const nativeByRun = new Map(Array.from(started, result => [result.run.testRunId, result]));
  const canonicalStarted = inventory.runs.filter(run => {
    const person = participantSessionsById.get(run.participantSessionId);
    return person && person.originalLoginKey === undefined &&
      person.tenantId === input.tenantId && person.workspaceId === input.workspaceId &&
      run.tenantId === input.tenantId && run.workspaceId === input.workspaceId &&
      person.contentReleaseId === run.contentReleaseId &&
      typeof run.lastOpenedAt === "string" && Number.isFinite(Date.parse(run.lastOpenedAt)) &&
      typeof run.lastTestModifiedAt === "string" && Number.isFinite(Date.parse(run.lastTestModifiedAt));
  });
  const canonicalSavedUnits = selectOriginalSavedUnitKeys({
    testRuns: canonicalStarted,
    persistedUnitKeys: new Map(canonicalStarted.map(run => [run.testRunId, run.savedUnitKeys])),
    reviews: inventory.reviews,
    activityEvents: inventory.events
  });
  const summaries = new Map<string, WorkspaceGroupResultSummary>();
  for (const run of inventory.runs) {
    const person = participantSessionsById.get(run.participantSessionId);
    if (!person?.groupKey) continue;
    if (run.lastOpenedAt === null) continue;
    const native = nativeByRun.get(run.testRunId);
    const canonicalUnits = canonicalSavedUnits.get(run.testRunId);
    const groupKey = person.groupKey;
    const responseCount = run.responseCount ?? 0;
    const unitCount = native?.unitCount ?? canonicalUnits?.size ?? responseCount;
    const lastChangeAt = native
      ? new Date(native.lastChange * 1000).toISOString()
      : (canonicalUnits ? run.lastTestModifiedAt : run.updatedAt) ?? "";
    let summary = summaries.get(groupKey);
    if (!summary) {
      summary = {
        tenantKey: input.tenantKey,
        workspaceKey: input.workspaceKey,
        groupKey,
        groupLabel: groupLabels.get(groupKey) ?? groupKey,
        bookletsStarted: 0,
        numUnitsMin: unitCount,
        numUnitsMax: unitCount,
        numUnitsTotal: 0,
        numUnitsAvg: 0,
        responseCount: 0,
        reviewCount: 0,
        testLogCount: 0,
        lastChangeAt
      };
      summaries.set(groupKey, summary);
    }
    if (native) summary.groupLabel = native.group.groupLabel;
    summary.bookletsStarted += 1;
    summary.numUnitsMin = Math.min(summary.numUnitsMin, unitCount);
    summary.numUnitsMax = Math.max(summary.numUnitsMax, unitCount);
    summary.numUnitsTotal += unitCount;
    summary.numUnitsAvg = summary.numUnitsTotal / summary.bookletsStarted;
    summary.responseCount += responseCount;
    summary.reviewCount += reviewsByTestRunId.get(run.testRunId) ?? 0;
    summary.testLogCount += testLogsByTestRunId.get(run.testRunId) ?? 0;
    if (lastChangeAt > summary.lastChangeAt) summary.lastChangeAt = lastChangeAt;
  }

  return [...summaries.values()]
    .sort(
      (left, right) =>
        right.lastChangeAt.localeCompare(left.lastChangeAt) ||
        left.groupKey.localeCompare(right.groupKey)
    );
};

export const readGroupResultsForWorkspace = async (
  repository: Pick<FirstSliceRepository,
    | "getOriginalGroupResultInventory"
    | "listParticipantRosterEntriesByWorkspace"
    | "listParticipantTestLogsByWorkspace"
  >,
  scope: {tenantKey: string; workspaceKey: string; tenantId: string; workspaceId: string; requireCompleteNativeHistory?: boolean},
  knownInventory?: OriginalGroupResultInventory
): Promise<WorkspaceGroupResultSummary[]> => {
  const [inventory, participantRosterEntries, testLogs] = await Promise.all([
    knownInventory ?? repository.getOriginalGroupResultInventory(scope.tenantId, scope.workspaceId),
    repository.listParticipantRosterEntriesByWorkspace(scope.tenantId, scope.workspaceId),
    repository.listParticipantTestLogsByWorkspace(scope.tenantId, scope.workspaceId)
  ]);
  return listGroupResultsForWorkspace({...scope, inventory, participantRosterEntries, testLogs});
};
