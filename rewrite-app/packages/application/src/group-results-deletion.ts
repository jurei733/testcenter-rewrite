import type {WorkspaceActivityEvent} from '@testcenter-rewrite-app/domain';
import {attachmentTestRunId, type OriginalGroupDeletionCollections} from './original-group-deletion.js';
import {readOriginalGroupResultCollections, type OriginalGroupResultInventory} from './original-group-results.js';
import {FirstSliceError} from './first-slice-error.js';
import type {OriginalWorkspaceWriteAuthority} from './original-workspace-write.js';

export type GroupResultsDeletionScope = {
  tenantId: string;
  workspaceId: string;
  groupKeys: string[];
};

export type GroupResultsDeletion = {
  affectedParticipantSessionIds: string[];
  deletedTestRunIds: string[];
  deletedTestRunCount: number;
  deletedResponseCount: number;
  deletedReviewCount: number;
  deletedTestLogCount: number;
  deletedAttachmentFileCount: number;
};

export type GroupResultsDeletionInput = GroupResultsDeletionScope & {
  expected: GroupResultsDeletionSelection;
  authority?: OriginalWorkspaceWriteAuthority;
  buildActivity: (deletion: GroupResultsDeletion) => WorkspaceActivityEvent;
};

type GroupResultsDeletionSelection = Pick<GroupResultsDeletion,
  'affectedParticipantSessionIds' | 'deletedTestRunIds' | 'deletedResponseCount'>;

export function selectGroupResultsDeletion(
  scope: GroupResultsDeletionScope,
  inventory: OriginalGroupResultInventory
): GroupResultsDeletionSelection {
  const groupKeys = new Set(scope.groupKeys);
  const affectedParticipantSessionIds = inventory.people
    .filter(person => groupKeys.has(person.groupKey))
    .map(person => person.participantSessionId)
    .sort();
  const personIds = new Set(affectedParticipantSessionIds);
  const runs = inventory.runs.filter(run => personIds.has(run.participantSessionId))
    .sort((left, right) => (left.createdAt ?? '').localeCompare(right.createdAt ?? ''));
  return {
    affectedParticipantSessionIds,
    deletedTestRunIds: runs.map(run => run.testRunId),
    deletedResponseCount: runs.reduce((total, run) => total + (run.responseCount ?? 0), 0)
  };
}

export function requireCurrentGroupResultsDeletion(
  input: GroupResultsDeletionInput, inventory: OriginalGroupResultInventory
): GroupResultsDeletionSelection {
  const current = selectGroupResultsDeletion(input, inventory);
  const expected = input.expected;
  if (current.deletedResponseCount !== expected.deletedResponseCount ||
      JSON.stringify(current.affectedParticipantSessionIds) !== JSON.stringify(expected.affectedParticipantSessionIds) ||
      JSON.stringify([...current.deletedTestRunIds].sort()) !== JSON.stringify([...expected.deletedTestRunIds].sort())) {
    throw new FirstSliceError(409, 'group_result_delete_conflict',
      'The selected group results changed while deletion was being confirmed. Refresh and try again.');
  }
  return expected;
}

type Collection<Row> = Map<string, Row> | Record<string, Row>;
function matchingKeys<Row>(collection: Collection<Row> | undefined, predicate: (row: Row) => boolean): string[] {
  if (!collection) return [];
  const keys: string[] = [];
  for (const [key, row] of collection instanceof Map ? collection : Object.entries(collection)) {
    if (predicate(row)) keys.push(key);
  }
  return keys;
}
function deleteKeys<Row>(collection: Collection<Row> | undefined, keys: string[]): void {
  if (!collection) return;
  for (const key of keys) {
    if (collection instanceof Map) collection.delete(key);
    else delete collection[key];
  }
}

export function deleteGroupResultsFromCollections(
  state: OriginalGroupDeletionCollections,
  input: GroupResultsDeletionInput
): GroupResultsDeletion {
  const selection = requireCurrentGroupResultsDeletion(input, readOriginalGroupResultCollections(state, input));
  const runs = new Set(selection.deletedTestRunIds);
  const scoped = (row: {tenantId: string; workspaceId: string}) =>
    row.tenantId === input.tenantId && row.workspaceId === input.workspaceId;
  const descendant = (row: {tenantId: string; workspaceId: string; testRunId: string}) =>
    scoped(row) && runs.has(row.testRunId);
  const reviewKeys = matchingKeys(state.workspaceReviews, descendant);
  const logKeys = matchingKeys(state.participantTestLogs, descendant);
  const attachmentKeys = matchingKeys(state.attachmentFiles,
    row => scoped(row) && runs.has(attachmentTestRunId(row.attachmentId) ?? ''));
  const deletion = {
    ...selection,
    deletedTestRunCount: runs.size,
    deletedReviewCount: reviewKeys.length,
    deletedTestLogCount: logKeys.length,
    deletedAttachmentFileCount: attachmentKeys.length
  };
  // Build the audit record before making any observable memory-store changes.
  const activity = input.buildActivity(deletion);
  deleteKeys(state.attachmentFiles, attachmentKeys);
  deleteKeys(state.workspaceReviews, reviewKeys);
  deleteKeys(state.participantTestLogs, logKeys);
  deleteKeys(state.participantRunCommands, matchingKeys(state.participantRunCommands, descendant));
  deleteKeys(state.participantProgressDeliveries, matchingKeys(state.participantProgressDeliveries, descendant));
  deleteKeys(state.participantPresence, matchingKeys(state.participantPresence, row => runs.has(row.testRunId)));
  deleteKeys(state.originalNativeUnits, matchingKeys(state.originalNativeUnits, descendant));
  deleteKeys(state.originalNativeReviews, matchingKeys(state.originalNativeReviews, descendant));
  deleteKeys(state.originalNativeCommands, matchingKeys(state.originalNativeCommands, descendant));
  deleteKeys(state.originalTestNumbers, matchingKeys(state.originalTestNumbers, descendant));
  deleteKeys(state.originalTestRunsByNumber, matchingKeys(state.originalTestRunsByNumber, runId => runs.has(runId)));
  deleteKeys(state.testRuns, selection.deletedTestRunIds);
  if (state.workspaceActivityEvents instanceof Map) state.workspaceActivityEvents.set(activity.activityEventId, activity);
  else Object.defineProperty(state.workspaceActivityEvents, activity.activityEventId, {
    value: activity, writable: true, enumerable: true, configurable: true
  });
  return deletion;
}
