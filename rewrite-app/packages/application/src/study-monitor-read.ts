import type { ContentRelease, TestRun } from "@testcenter-rewrite-app/domain";
import { FirstSliceError } from "./first-slice-error.js";
import { normalizeGroupKey } from "./group-key.js";
import type { FirstSliceRepository, WorkspaceUnitReader } from "./ports/repository-contracts.js";
import type { WorkspaceAdminReadPort } from "./ports/workspace-read-contracts.js";
import { resolveOperatorReadLimit } from "./operator-filters.js";
import {
  formatParticipantTestLogCsv,
  formatWorkspaceActivityCsv,
  projectPublicWorkspaceActivityEvent,
  readWorkspaceTestLogs
} from "./reporting/workspace-logs.js";
import {
  assertCompleteResultExport,
  resultExportReadLimit,
  resultExportRowLimit
} from "./result-export-limit.js";
import {
  formatStudyMonitorCsv,
  formatStudyMonitorParticipantMatrixCsv,
  formatStudyMonitorRunCsv
} from "./study-monitor/study-monitor-csv.js";
import { filterStudyMonitorParticipantMatrix } from "./study-monitor/study-monitor-filter.js";
import {
  buildStudyMonitorBookletDetail,
  buildStudyMonitorGroupDetail
} from "./study-monitor/study-monitor-groups.js";
import {
  buildStudyMonitorParticipantDetail,
  buildStudyMonitorParticipantMatrix
} from "./study-monitor/study-monitor-participants.js";
import {
  getLatestTestRunByParticipantSessionId,
  projectStudyMonitorResponseRuns,
  scopeStudyMonitorDataToMonitorableModes
} from "./study-monitor/study-monitor-scope.js";
import { buildStudyMonitorSummary } from "./study-monitor/study-monitor-summary.js";
import {
  buildStudyMonitorRunDetail,
  buildStudyMonitorUnitDetail
} from "./study-monitor/study-monitor-units.js";
import { requireWorkspace } from "./workspace-scope.js";

export type StudyMonitorReadDependencies = {
  repository: WorkspaceUnitReader & Pick<FirstSliceRepository,
    | "getTenantByKey"
    | "getWorkspaceByScope"
    | "listParticipantRosterEntriesByWorkspace"
    | "listParticipantSessionsByWorkspace"
    | "listParticipantTestLogsByWorkspace"
    | "listTestRunsByWorkspace"
    | "listWorkspaceActivityEventsByWorkspace"
    | "listWorkspaceReviewsByWorkspace"
  >;
  now: () => string;
  listRuntimeContentReleases: (tenantId: string, workspaceId: string) => Promise<ContentRelease[]>;
  persistEffectiveTestletTimerState: (input: {
    contentRelease: ContentRelease;
    testRun: TestRun;
    timestamp: string;
    ensureBookletStates?: boolean;
  }) => Promise<TestRun>;
};

type StudyMonitorRead = Pick<WorkspaceAdminReadPort,
  | "getStudyMonitorSummary"
  | "getStudyMonitorParticipantMatrix"
  | "getStudyMonitorParticipantDetail"
  | "getStudyMonitorGroupDetail"
  | "getStudyMonitorBookletDetail"
  | "getStudyMonitorUnitDetail"
  | "getStudyMonitorRunDetail"
  | "listWorkspaceActivityEvents"
  | "listParticipantTestLogs"
  | "exportLogCsv"
  | "exportActivityCsv"
  | "exportStudyMonitorCsv"
  | "exportStudyMonitorParticipantMatrixCsv"
  | "exportStudyMonitorRunCsv"
>;

export function createStudyMonitorRead(dependencies: StudyMonitorReadDependencies): StudyMonitorRead {
  const {
    repository,
    now,
    listRuntimeContentReleases,
    persistEffectiveTestletTimerState
  } = dependencies;

  return {
    async getStudyMonitorSummary(input) {
      const workspace = await requireWorkspace(
        repository,
        input.tenantKey,
        input.workspaceKey
      );
      const [
        participantSessions,
        participantRosterEntries,
        testRuns,
        contentReleases,
        reviews
      ] =
        await Promise.all([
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
          listRuntimeContentReleases(
            workspace.tenantId,
            workspace.workspaceId
          ),
          repository.listWorkspaceReviewsByWorkspace(
            workspace.tenantId,
            workspace.workspaceId
          )
        ]);
      const studyMonitorData = scopeStudyMonitorDataToMonitorableModes({
        participantSessions,
        participantRosterEntries,
        testRuns,
        reviews
      });

      return buildStudyMonitorSummary({
        tenantKey: input.tenantKey,
        workspaceKey: input.workspaceKey,
        generatedAt: now(),
        ...studyMonitorData,
        contentReleases,
      });
    },
    async getStudyMonitorParticipantMatrix(input) {
      const workspace = await requireWorkspace(
        repository,
        input.tenantKey,
        input.workspaceKey
      );
      const [
        participantSessions,
        participantRosterEntries,
        testRuns,
        contentReleases,
        reviews
      ] =
        await Promise.all([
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
          listRuntimeContentReleases(
            workspace.tenantId,
            workspace.workspaceId
          ),
          repository.listWorkspaceReviewsByWorkspace(
            workspace.tenantId,
            workspace.workspaceId
          )
        ]);
      const studyMonitorData = scopeStudyMonitorDataToMonitorableModes({
        participantSessions,
        participantRosterEntries,
        testRuns,
        reviews
      });

      const latestRunsBySessionId = getLatestTestRunByParticipantSessionId(studyMonitorData.testRuns);
      const responseRuns = await projectStudyMonitorResponseRuns(
        repository, workspace, studyMonitorData.participantSessions, latestRunsBySessionId.values(), contentReleases
      );

      const matrix = buildStudyMonitorParticipantMatrix({
        latestRunsBySessionId,
        responseRuns,
        tenantKey: input.tenantKey,
        workspaceKey: input.workspaceKey,
        generatedAt: now(),
        ...studyMonitorData,
        contentReleases,
      });

      return filterStudyMonitorParticipantMatrix(matrix, input);
    },
    async getStudyMonitorParticipantDetail(input) {
      const workspace = await requireWorkspace(
        repository,
        input.tenantKey,
        input.workspaceKey
      );
      const loginKey = input.loginKey.trim();
      if (!loginKey) {
        throw new FirstSliceError(
          400,
          "login_key_required",
          "loginKey is required."
        );
      }
      const [
        participantSessions,
        participantRosterEntries,
        testRuns,
        contentReleases,
        reviews
      ] =
        await Promise.all([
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
          listRuntimeContentReleases(
            workspace.tenantId,
            workspace.workspaceId
          ),
          repository.listWorkspaceReviewsByWorkspace(
            workspace.tenantId,
            workspace.workspaceId
          )
        ]);
      const studyMonitorData = scopeStudyMonitorDataToMonitorableModes({
        participantSessions,
        participantRosterEntries,
        testRuns,
        reviews
      });
      const detail = await buildStudyMonitorParticipantDetail(repository, workspace, {
        tenantKey: input.tenantKey,
        workspaceKey: input.workspaceKey,
        loginKey,
        generatedAt: now(),
        ...studyMonitorData,
        contentReleases,
      });

      if (!detail.rosterEntry && detail.participantSessionCount === 0) {
        throw new FirstSliceError(
          404,
          "study_monitor_participant_not_found",
          `Study monitor participant '${loginKey}' was not found in workspace '${input.workspaceKey}'.`
        );
      }

      return detail;
    },
    async getStudyMonitorGroupDetail(input) {
      const workspace = await requireWorkspace(
        repository,
        input.tenantKey,
        input.workspaceKey
      );
      const groupKey = normalizeGroupKey(input.groupKey);
      const [
        participantSessions,
        participantRosterEntries,
        testRuns,
        contentReleases,
        reviews
      ] =
        await Promise.all([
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
          listRuntimeContentReleases(
            workspace.tenantId,
            workspace.workspaceId
          ),
          repository.listWorkspaceReviewsByWorkspace(
            workspace.tenantId,
            workspace.workspaceId
          )
        ]);
      const studyMonitorData = scopeStudyMonitorDataToMonitorableModes({
        participantSessions,
        participantRosterEntries,
        testRuns,
        reviews
      });
      const detail = buildStudyMonitorGroupDetail({
        tenantKey: input.tenantKey,
        workspaceKey: input.workspaceKey,
        groupKey,
        generatedAt: now(),
        ...studyMonitorData,
        contentReleases,
      });

      if (detail.expectedParticipantCount === 0) {
        throw new FirstSliceError(
          404,
          "study_monitor_group_not_found",
          `Study monitor group '${groupKey}' was not found in workspace '${input.workspaceKey}'.`
        );
      }

      return detail;
    },
    async getStudyMonitorBookletDetail(input) {
      const workspace = await requireWorkspace(
        repository,
        input.tenantKey,
        input.workspaceKey
      );
      const bookletKey = input.bookletKey.trim();
      const [participantSessions, participantRosterEntries, testRuns, contentReleases, reviews] =
        await Promise.all([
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
          listRuntimeContentReleases(
            workspace.tenantId,
            workspace.workspaceId
          ),
          repository.listWorkspaceReviewsByWorkspace(
            workspace.tenantId,
            workspace.workspaceId
          )
        ]);
      const studyMonitorData = scopeStudyMonitorDataToMonitorableModes({
        participantSessions,
        participantRosterEntries,
        testRuns,
        reviews
      });
      const detail = buildStudyMonitorBookletDetail({
        tenantKey: input.tenantKey,
        workspaceKey: input.workspaceKey,
        bookletKey,
        generatedAt: now(),
        ...studyMonitorData,
        contentReleases,
      });

      if (detail.expectedParticipantCount === 0) {
        throw new FirstSliceError(
          404,
          "study_monitor_booklet_not_found",
          `Study monitor booklet '${bookletKey}' was not found in workspace '${input.workspaceKey}'.`
        );
      }

      return detail;
    },
    async getStudyMonitorUnitDetail(input) {
      const workspace = await requireWorkspace(
        repository,
        input.tenantKey,
        input.workspaceKey
      );
      const unitKey = input.unitKey.trim();
      const [participantSessions, participantRosterEntries, testRuns, contentReleases, reviews] =
        await Promise.all([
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
          listRuntimeContentReleases(
            workspace.tenantId,
            workspace.workspaceId
          ),
          repository.listWorkspaceReviewsByWorkspace(
            workspace.tenantId,
            workspace.workspaceId
          )
        ]);
      const studyMonitorData = scopeStudyMonitorDataToMonitorableModes({
        participantSessions,
        participantRosterEntries,
        testRuns,
        reviews
      });
      const detail = buildStudyMonitorUnitDetail({
        tenantKey: input.tenantKey,
        workspaceKey: input.workspaceKey,
        unitKey,
        generatedAt: now(),
        ...studyMonitorData,
        contentReleases,
      });

      if (detail.expectedRunCount === 0 && detail.responseCount === 0) {
        throw new FirstSliceError(
          404,
          "study_monitor_unit_not_found",
          `Study monitor unit '${unitKey}' was not found in workspace '${input.workspaceKey}'.`
        );
      }

      return detail;
    },
    async getStudyMonitorRunDetail(input) {
      const workspace = await requireWorkspace(
        repository,
        input.tenantKey,
        input.workspaceKey
      );
      const testRunId = input.testRunId.trim();
      if (!testRunId) {
        throw new FirstSliceError(
          400,
          "test_run_id_required",
          "testRunId is required."
        );
      }
      const [
        participantSessions,
        participantRosterEntries,
        testRuns,
        contentReleases,
        reviews
      ] =
        await Promise.all([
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
          listRuntimeContentReleases(
            workspace.tenantId,
            workspace.workspaceId
          ),
          repository.listWorkspaceReviewsByWorkspace(
            workspace.tenantId,
            workspace.workspaceId
          )
        ]);
      const studyMonitorData = scopeStudyMonitorDataToMonitorableModes({
        participantSessions,
        participantRosterEntries,
        testRuns,
        reviews
      });
      const generatedAt = now();
      const storedTestRun = studyMonitorData.testRuns.find(
        candidate => candidate.testRunId === testRunId
      );
      const testRunContentRelease = storedTestRun
        ? contentReleases.find(
            candidate =>
              candidate.contentReleaseId === storedTestRun.contentReleaseId
          ) ?? null
        : null;
      const effectiveTestRun =
        storedTestRun &&
        testRunContentRelease &&
        storedTestRun.status !== "completed"
          ? await persistEffectiveTestletTimerState({
              contentRelease: testRunContentRelease,
              testRun: storedTestRun,
              timestamp: generatedAt
            })
          : storedTestRun;
      const detail = buildStudyMonitorRunDetail({
        tenantKey: input.tenantKey,
        workspaceKey: input.workspaceKey,
        testRunId,
        generatedAt,
        participantSessions: studyMonitorData.participantSessions,
        participantRosterEntries:
          studyMonitorData.participantRosterEntries,
        testRuns: effectiveTestRun
          ? studyMonitorData.testRuns.map(candidate =>
              candidate.testRunId === testRunId
                ? effectiveTestRun
                : candidate
            )
          : studyMonitorData.testRuns,
        contentReleases,
        reviews: studyMonitorData.reviews
      });

      if (!detail) {
        throw new FirstSliceError(
          404,
          "study_monitor_run_not_found",
          `Study monitor run '${testRunId}' was not found in workspace '${input.workspaceKey}'.`
        );
      }

      return detail;
    },
    async listWorkspaceActivityEvents(input) {
      const workspace = await requireWorkspace(
        repository,
        input.tenantKey,
        input.workspaceKey
      );
      const activityEvents =
        await repository.listWorkspaceActivityEventsByWorkspace(
          workspace.tenantId,
          workspace.workspaceId
        );
      const limit = Math.max(1, Math.min(input.limit ?? 100, 500));

      return activityEvents
        .filter(
          activityEvent =>
            (!input.eventType || activityEvent.eventType === input.eventType) &&
            (!input.subjectType ||
              activityEvent.subjectType === input.subjectType) &&
            (!input.subjectId || activityEvent.subjectId === input.subjectId)
        )
        .sort((left, right) => right.occurredAt.localeCompare(left.occurredAt))
        .slice(0, limit)
        .map(activityEvent => ({activityEvent: projectPublicWorkspaceActivityEvent(activityEvent)}));
    },
    async listParticipantTestLogs(input) {
      const workspace = await requireWorkspace(repository, input.tenantKey, input.workspaceKey);
      const limit = Math.max(1, Math.min(input.limit ?? 100, resultExportRowLimit));
      return readWorkspaceTestLogs(repository, workspace, input, limit);
    },
    async exportLogCsv(input) {
      const workspace = await requireWorkspace(repository, input.tenantKey, input.workspaceKey);
      const maximum = resultExportReadLimit(input.completeSelection);
      const limit = resolveOperatorReadLimit(input.completeSelection ? maximum : input.limit, maximum);
      const items = await readWorkspaceTestLogs(repository, workspace, input, limit);
      assertCompleteResultExport(items.length, input.completeSelection);
      const csv = formatParticipantTestLogCsv(items);
      await input.verifyCurrentAccess?.({ tenantId: workspace.tenantId, workspaceId: workspace.workspaceId });
      return csv;
    },
    async exportActivityCsv(input) {
      const workspace = await requireWorkspace(
        repository,
        input.tenantKey,
        input.workspaceKey
      );
      const activityEvents =
        await repository.listWorkspaceActivityEventsByWorkspace(
          workspace.tenantId,
          workspace.workspaceId
        );

      return formatWorkspaceActivityCsv({
        tenantKey: input.tenantKey,
        workspaceKey: input.workspaceKey,
        activityEvents
      });
    },
    async exportStudyMonitorCsv(input) {
      const summary = await this.getStudyMonitorSummary(input);

      return formatStudyMonitorCsv(summary);
    },
    async exportStudyMonitorParticipantMatrixCsv(input) {
      const matrix = await this.getStudyMonitorParticipantMatrix(input);

      return formatStudyMonitorParticipantMatrixCsv(matrix);
    },
    async exportStudyMonitorRunCsv(input) {
      const detail = await this.getStudyMonitorRunDetail(input);

      return formatStudyMonitorRunCsv(detail);
    }
  };
}
