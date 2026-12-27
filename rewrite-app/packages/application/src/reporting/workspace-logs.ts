import {
  compareParticipantTestLogTimestamps,
  exactParticipantTestLogTimestamp
} from "@testcenter-rewrite-app/domain";
import type {
  ParticipantSession,
  ParticipantTestLog,
  TestRun,
  Workspace,
  WorkspaceActivityEvent,
  WorkspaceParticipantTestLogListItem
} from "@testcenter-rewrite-app/domain";
import { escapeCsvCell } from "../csv-escape.js";
import type { FirstSliceRepository } from "../ports/repository-contracts.js";
import type { WorkspaceAdminReadPort } from "../ports/workspace-read-contracts.js";
import { formatOriginalParticipantLogEntry, formatOriginalReportCsv } from "../original-report-csv.js";

export const projectPublicWorkspaceActivityEvent = (activityEvent: WorkspaceActivityEvent): WorkspaceActivityEvent => {
  if (activityEvent.eventType !== 'source_package_deleted' ||
      !Object.hasOwn(activityEvent.details, 'studyMonitorLegacyMembershipRecorded')) return activityEvent;
  const details = {...activityEvent.details};
  delete details.studyMonitorLegacyMembershipRecorded;
  return {...activityEvent, details};
};

export const formatWorkspaceActivityCsv = (input: {
  tenantKey: string;
  workspaceKey: string;
  activityEvents: WorkspaceActivityEvent[];
}): string => {
  const header = [
    "tenantKey",
    "workspaceKey",
    "activityEventId",
    "eventType",
    "actorId",
    "subjectType",
    "subjectId",
    "occurredAt",
    "summary",
    "detailsJson"
  ];
  const rows = [...input.activityEvents].sort(
    (left, right) =>
      left.occurredAt.localeCompare(right.occurredAt) ||
      left.activityEventId.localeCompare(right.activityEventId)
  );

  return [
    header.join(","),
    ...rows.map(activityEvent =>
      [
        input.tenantKey,
        input.workspaceKey,
        activityEvent.activityEventId,
        activityEvent.eventType,
        activityEvent.actorId ?? "",
        activityEvent.subjectType,
        activityEvent.subjectId,
        activityEvent.occurredAt,
        activityEvent.summary,
        JSON.stringify(projectPublicWorkspaceActivityEvent(activityEvent).details)
      ]
        .map(escapeCsvCell)
        .join(",")
    )
  ].join("\n") + "\n";
};

export const listParticipantTestLogsForWorkspace = (input: {
  tenantKey: string;
  workspaceKey: string;
  testLogs: ParticipantTestLog[];
  participantSessions: ParticipantSession[];
  testRuns: TestRun[];
  loginKey?: string;
  groupKey?: string;
  groupKeys?: string[];
  bookletKey?: string;
  testRunId?: string;
  unitKey?: string;
  logKey?: string;
  limit: number;
}): WorkspaceParticipantTestLogListItem[] => {
  const sessionsById = new Map(
    input.participantSessions.map(session => [session.participantSessionId, session])
  );
  const runsById = new Map(input.testRuns.map(testRun => [testRun.testRunId, testRun]));
  const groupKeys = input.groupKeys && new Set(input.groupKeys);
  return input.testLogs
    .flatMap(testLog => {
      const participantSession = sessionsById.get(testLog.participantSessionId);
      const testRun = runsById.get(testLog.testRunId);
      if (!participantSession || !testRun) {
        return [];
      }
      return [{
        testLog,
        loginKey: participantSession.loginKey,
        groupKey: participantSession.groupKey,
        participantCode: participantSession.participantCode ?? "",
        bookletKey: testRun.bookletKey,
        bookletAssignmentKey:
          testRun.bookletAssignmentKey ?? testRun.bookletKey
      } satisfies WorkspaceParticipantTestLogListItem];
    })
    .filter(item =>
      (!input.loginKey || item.loginKey === input.loginKey) &&
      (!input.groupKey || item.groupKey === input.groupKey) &&
      (!groupKeys?.size || groupKeys.has(item.groupKey)) &&
      (!input.bookletKey || item.bookletKey === input.bookletKey) &&
      (!input.testRunId || item.testLog.testRunId === input.testRunId) &&
      (!input.unitKey || item.testLog.unitKey === input.unitKey) &&
      (!input.logKey || item.testLog.logKey === input.logKey)
    )
    .sort((left, right) =>
      compareParticipantTestLogTimestamps(right.testLog,left.testLog) ||
      right.testLog.recordedAt.localeCompare(left.testLog.recordedAt) ||
      right.testLog.participantTestLogId.localeCompare(
        left.testLog.participantTestLogId
      )
    )
    .slice(0, input.limit);
};

export const readWorkspaceTestLogs = async (
  repository: Pick<FirstSliceRepository,
    | "listParticipantSessionsByWorkspace"
    | "listParticipantTestLogsByWorkspace"
    | "listTestRunsByWorkspace"
  >,
  workspace: Workspace,
  input: Parameters<WorkspaceAdminReadPort["listParticipantTestLogs"]>[0],
  limit: number
): Promise<WorkspaceParticipantTestLogListItem[]> => {
  const { tenantId, workspaceId } = workspace;
  const [testLogs, participantSessions, testRuns] = await Promise.all([
    repository.listParticipantTestLogsByWorkspace(tenantId, workspaceId),
    repository.listParticipantSessionsByWorkspace(tenantId, workspaceId),
    repository.listTestRunsByWorkspace(tenantId, workspaceId)
  ]);
  return listParticipantTestLogsForWorkspace({ ...input, testLogs, participantSessions, testRuns, limit });
};

export const formatParticipantTestLogCsv = (
  items: WorkspaceParticipantTestLogListItem[]
): string => {
  const columns = [
    "groupname",
    "loginname",
    "code",
    "bookletname",
    "unitname",
    "originalUnitId",
    "timestamp",
    "logentry"
  ];
  const chronologicalItems = [...items].sort((left, right) =>
    compareParticipantTestLogTimestamps(left.testLog,right.testLog) ||
    left.testLog.recordedAt.localeCompare(right.testLog.recordedAt) ||
    left.testLog.participantTestLogId.localeCompare(
      right.testLog.participantTestLogId
    )
  );
  return formatOriginalReportCsv(
    columns,
    chronologicalItems.map(item => {
      const logEntry = formatOriginalParticipantLogEntry(item.testLog);
      return {
        groupname: item.groupKey,
        loginname: item.loginKey,
        code: item.participantCode,
        bookletname: item.bookletAssignmentKey,
        unitname: item.testLog.unitKey ?? "",
        originalUnitId: item.testLog.originalUnitId ?? "",
        timestamp: item.testLog.originalTimestamp ?? exactParticipantTestLogTimestamp(item.testLog),
        logentry: logEntry
      };
    })
  );
};
