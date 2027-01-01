import { MAX_SELECTED_RESULT_GROUPS } from "@testcenter-rewrite-app/contracts/original-group-results";
import { FirstSliceError } from "./first-slice-error.js";
import type { FirstSliceRepository, WorkspaceUnitReader } from "./ports/repository-contracts.js";
import type { WorkspaceAdminReadPort } from "./ports/workspace-read-contracts.js";
import { readOriginalArchiveNativeUnits } from "./original-archive-native-units.js";
import { projectOriginalGroupResults } from "./original-group-results.js";
import { originalReviewHistoryUnavailable } from "./original-review-record.js";
import { originalReviewUnitEventTypes } from "./original-saved-unit-projection.js";
import type { createOriginalTestFiles } from "./original-test-files.js";
import { parseOriginalTestName } from "./original-test.js";
import { prepareOriginalWorkspaceReviewRows } from "./original-workspace-reports.js";
import type { PreparedOriginalWorkspaceReviews } from "./original-workspace-reports.js";
import { createOriginalResultArchive } from "./reporting/original-result-archive.js";
import { formatResponseCsv } from "./reporting/response-csv.js";
import { readGroupResultsForWorkspace } from "./reporting/workspace-group-results.js";
import { listDetailedResponsesForWorkspace } from "./reporting/workspace-responses.js";
import { assertCompleteResultExport, resultExportReadLimit } from "./result-export-limit.js";
import type { createWorkspaceFileRuntime } from "./workspace-file-runtime.js";
import { requireWorkspace } from "./workspace-scope.js";

export type WorkspaceResponseReadDependencies = {
  repository: WorkspaceUnitReader & Pick<FirstSliceRepository,
    | "getContentReleaseById"
    | "getOriginalGroupResultInventory"
    | "getOriginalWorkspaceReportSnapshot"
    | "getTenantByKey"
    | "getWorkspaceByScope"
    | "listContentReleasesByWorkspace"
    | "listParticipantRosterEntriesByWorkspace"
    | "listParticipantSessionsByWorkspace"
    | "listParticipantTestLogsByWorkspace"
    | "listTestRunsByWorkspace"
    | "listWorkspaceActivityEventsByWorkspace"
    | "listWorkspaceReviewsByWorkspace"
  >;
  now: () => string;
  workspaceFiles: Pick<ReturnType<typeof createWorkspaceFileRuntime>, "projectRelease">;
  participantAccessTimeZone: string;
  originalTestFiles: Pick<ReturnType<typeof createOriginalTestFiles>, "reviewLabels">;
};

type WorkspaceResponseRead = Pick<WorkspaceAdminReadPort,
  | "listDetailedResponses"
  | "listGroupResults"
  | "listCompleteGroupResults"
  | "exportResponseCsv"
  | "exportOriginalResultArchive"
>;

export function createWorkspaceResponseRead(dependencies: WorkspaceResponseReadDependencies): WorkspaceResponseRead {
  const {
    repository,
    now,
    workspaceFiles,
    participantAccessTimeZone,
    originalTestFiles
  } = dependencies;

  return {
    async listDetailedResponses(input) {
      const workspace = await requireWorkspace(repository, input.tenantKey, input.workspaceKey);
      const rows = await listDetailedResponsesForWorkspace(repository, workspace, input, workspaceFiles.projectRelease);
      await input.verifyCurrentAccess?.({ tenantId: workspace.tenantId, workspaceId: workspace.workspaceId });
      return rows;
    },
    async listGroupResults(input) {
      const workspace = await requireWorkspace(
        repository,
        input.tenantKey,
        input.workspaceKey
      );
      const scope = {...input, tenantId: workspace.tenantId, workspaceId: workspace.workspaceId};
      return readGroupResultsForWorkspace(repository, scope);
    },
    async listCompleteGroupResults(input) {
      const {tenantId, workspaceId} = await requireWorkspace(repository, input.tenantKey, input.workspaceKey);
      const scope = {...input, tenantId, workspaceId};
      const inventory = await repository.getOriginalGroupResultInventory(tenantId, workspaceId);
      const canonicalPeople = new Set(inventory.people.filter(person =>
        person.tenantId === tenantId && person.workspaceId === workspaceId &&
        person.originalLoginKey === undefined && !!person.groupKey
      ).map(person => person.participantSessionId));
      // Missing opening markers are included by the existing canonical
      // summary for older data. A known unopened run adds no visible result.
      const includesCanonical = inventory.runs.some(run =>
        run.tenantId === tenantId && run.workspaceId === workspaceId &&
        run.lastOpenedAt !== null && canonicalPeople.has(run.participantSessionId)
      );
      if (!includesCanonical) {
        return {includesCanonical, items: projectOriginalGroupResults({...scope, ...inventory})};
      }
      const summaries = await readGroupResultsForWorkspace(repository, {...scope, requireCompleteNativeHistory: true}, inventory);
      const items = summaries.map(summary => ({
        groupName: summary.groupKey,
        groupLabel: summary.groupLabel,
        bookletsStarted: summary.bookletsStarted,
        numUnitsMin: summary.numUnitsMin,
        numUnitsMax: summary.numUnitsMax,
        numUnitsTotal: summary.numUnitsTotal,
        numUnitsAvg: summary.numUnitsAvg,
        lastChange: summary.lastChangeAt ? Math.floor(Date.parse(summary.lastChangeAt) / 1000) : 0
      })).sort((left, right) => left.groupName.localeCompare(right.groupName));
      return {includesCanonical, items};
    },
    async exportResponseCsv(input) {
      const workspace = await requireWorkspace(repository, input.tenantKey, input.workspaceKey);
      const maximum = resultExportReadLimit(input.completeSelection);
      const rows = await listDetailedResponsesForWorkspace(repository, workspace, {
        ...input,
        limit: input.completeSelection ? maximum : input.limit ?? maximum,
        limitMaximum: maximum
      }, workspaceFiles.projectRelease);
      assertCompleteResultExport(rows.length, input.completeSelection);
      const csv = formatResponseCsv(rows);
      await input.verifyCurrentAccess?.({ tenantId: workspace.tenantId, workspaceId: workspace.workspaceId });
      return csv;
    },
    async exportOriginalResultArchive(input) {
      const workspace = await requireWorkspace(
        repository,
        input.tenantKey,
        input.workspaceKey
      );
      const selectedGroupKeys = input.groupKeys === undefined ? undefined : Array.from(
        new Set(input.groupKeys.map(groupKey => groupKey.trim()).filter(Boolean))
      ).sort();
      const maximumGroups = input.completeSelection ? MAX_SELECTED_RESULT_GROUPS : 100;
      if (selectedGroupKeys && selectedGroupKeys.length > maximumGroups) {
        throw new FirstSliceError(
          400,
          "result_archive_group_limit_exceeded",
          `At most ${maximumGroups} result groups can be exported at once.`
        );
      }
      const [
        participantSessions,
        participantRosterEntries,
        testRuns,
        reviews,
        testLogs,
        contentReleases,
        activityEvents
      ] = await Promise.all([
        repository.listParticipantSessionsByWorkspace(
          workspace.tenantId,
          workspace.workspaceId
        ),
        repository.listParticipantRosterEntriesByWorkspace(
          workspace.tenantId,
          workspace.workspaceId
        ),
        repository.listTestRunsByWorkspace(
          workspace.tenantId,
          workspace.workspaceId
        ),
        repository.listWorkspaceReviewsByWorkspace(
          workspace.tenantId,
          workspace.workspaceId
        ),
        repository.listParticipantTestLogsByWorkspace(
          workspace.tenantId,
          workspace.workspaceId
        ),
        repository.listContentReleasesByWorkspace(
          workspace.tenantId,
          workspace.workspaceId
        ),
        repository.listWorkspaceActivityEventsByWorkspace(workspace.tenantId, workspace.workspaceId, originalReviewUnitEventTypes)
      ]);
      const groupKeys = selectedGroupKeys ?? Array.from(
        new Set(participantSessions.map(session => session.groupKey))
      ).sort();
      const nativePeople = participantSessions.filter(person =>
        person.tenantId === workspace.tenantId && person.workspaceId === workspace.workspaceId &&
        typeof person.originalLoginKey === "string"
      );
      const selectedKeys = new Set(groupKeys);
      const hasSelectedNativePeople = nativePeople.some(person => selectedKeys.has(person.groupKey));
      const nativeScope = {
        tenantId: workspace.tenantId, workspaceId: workspace.workspaceId,
        groups: selectedGroupKeys ?? null, archive: true as const
      };
      const [nativeUnits, nativeReviews, nativeLogs] = await Promise.all([
        readOriginalArchiveNativeUnits(repository, {
          tenantId:workspace.tenantId,workspaceId:workspace.workspaceId,testRuns,participantSessions,groupKeys
        }),
        hasSelectedNativePeople
          ? repository.getOriginalWorkspaceReportSnapshot({
              ...nativeScope, type:"review"
            }).catch(error => {
              if (error instanceof FirstSliceError && error.errorCode === "original_report_history_unknown") {
                throw originalReviewHistoryUnavailable();
              }
              throw error;
            })
          : undefined,
        hasSelectedNativePeople
          ? repository.getOriginalWorkspaceReportSnapshot({...nativeScope, type:"log"}).catch(error => {
              if (error instanceof FirstSliceError && error.errorCode === "original_report_history_unknown") {
                throw new FirstSliceError(409,"original_log_history_unknown","The historical native log identity is unavailable.");
              }
              throw error;
            })
          : undefined
      ]);
      if (nativeReviews && nativeReviews.type !== "review") throw originalReviewHistoryUnavailable();
      if (nativeLogs && nativeLogs.type !== "log") {
        throw new FirstSliceError(409,"original_log_history_unknown","The historical native log identity is unavailable.");
      }
      let nativeReviewReport:PreparedOriginalWorkspaceReviews | undefined;
      if (nativeReviews) {
        nativeReviewReport = await prepareOriginalWorkspaceReviewRows({
          scope:workspace, rows:nativeReviews.rows, timeZone:participantAccessTimeZone,
          readLabels:(scope,name)=>originalTestFiles.reviewLabels(scope,parseOriginalTestName(name).fileId)
        });
      }
      // Native rows are authoritative from one workspace snapshot. A concurrent
      // mirror write must never be exported as a second, legacy Review.
      const nativePersonIds = new Set(nativePeople.map(person => person.participantSessionId));
      const archive = createOriginalResultArchive({
        nativeReviewReport,
        nativeLogs: nativeLogs?.rows ?? [],
        nativePersonIds,
        tenantKey: input.tenantKey,
        workspaceKey: input.workspaceKey,
        groupKeys,
        nativeUnits,
        generatedAt: now(),
        participantSessions,
        participantRosterEntries,
        testRuns,
        reviews,
        testLogs,
        contentReleases,
        activityEvents
      });
      if (input.verifyCurrentAccess) {
        await input.verifyCurrentAccess({
          tenantId: workspace.tenantId, workspaceId: workspace.workspaceId
        });
      }
      return archive;
    }
  };
}
