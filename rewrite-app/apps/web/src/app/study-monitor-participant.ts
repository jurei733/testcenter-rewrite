import { openRuntimeActions, reviewResponseActions } from "./study-monitor-responses";
import type {
  GetStudyMonitorParticipantResponse,
  GetStudyMonitorParticipantMatrixResponse
} from "@testcenter-rewrite-app/contracts";
import { parseJsonDocument } from "./rewrite-app-shell.readers";
import type { RecordCollectionItem } from "./record-collection";
import type { participantSessionLinkRows as buildParticipantSessionLinkRows } from "./participant-session-links";
import type { RewriteAppUiStateService } from "./rewrite-app-ui-state.service";
import { normalizeStudyMonitorMatrixVisibleLimit } from "./study-monitor-limit";
import { formatStudyDate as formatDateTime } from "./study-date";

export function studyMonitorParticipantMatrixItems(workspace: RewriteAppUiStateService["workspace"]): RecordCollectionItem[] {
  const payload = parseJsonDocument<GetStudyMonitorParticipantMatrixResponse>(
    workspace.studyMonitorParticipantMatrixView
  );
  const matrix = payload?.studyMonitorParticipantMatrix;
  if (!matrix) {
    return [];
  }

  const loginFilter = workspace.studyMonitorMatrixLoginFilter
    .trim()
    .toLowerCase();
  const groupFilter = workspace.studyMonitorMatrixGroupFilter
    .trim()
    .toLowerCase();
  const bookletFilter = workspace.studyMonitorMatrixBookletFilter
    .trim()
    .toLowerCase();
  const unitFilter = workspace.studyMonitorMatrixUnitFilter
    .trim()
    .toLowerCase();
  const statusFilter = workspace.studyMonitorMatrixStatusFilter.trim();
  const answerFilter = workspace.studyMonitorMatrixAnswerFilter.trim();
  const visibleLimit = normalizeStudyMonitorMatrixVisibleLimit(
    workspace.studyMonitorMatrixLimit
  );
  const filteredRows = matrix.rows.filter(row => {
    if (
      loginFilter &&
      !`${row.loginKey} ${row.displayName ?? ""}`.toLowerCase().includes(loginFilter)
    ) {
      return false;
    }
    if (groupFilter && !row.groupKey.toLowerCase().includes(groupFilter)) {
      return false;
    }
    if (
      bookletFilter &&
      !`${row.bookletKey ?? ""} ${row.rosterBookletKey ?? ""}`
        .toLowerCase()
        .includes(bookletFilter)
    ) {
      return false;
    }
    if (
      unitFilter &&
      !`${row.unitKey} ${row.unitLabel}`.toLowerCase().includes(unitFilter)
    ) {
      return false;
    }
    if (statusFilter && row.testRunStatus !== statusFilter) {
      return false;
    }
    if (answerFilter === "answered" && !row.answered) {
      return false;
    }
    if (answerFilter === "missing" && row.answered) {
      return false;
    }
    return true;
  });

  const waitingRows = filteredRows.filter(
    row => row.testRunStatus === "not_started"
  );
  const activeRows = filteredRows.filter(row =>
    ["running", "paused"].includes(row.testRunStatus)
  );
  const missingRows = filteredRows.filter(row => row.expected && !row.answered);
  const displayedRows = filteredRows.slice(0, visibleLimit);
  const hiddenRowCount = Math.max(filteredRows.length - displayedRows.length, 0);

  return [
    {
      headline: `${matrix.workspaceKey} participant matrix`,
      subline: `${matrix.rows.length} participant-unit row(s), ${filteredRows.length} after filters, generated ${formatDateTime(matrix.generatedAt)}`,
      badges: [
        `${waitingRows.length} not started`,
        `${activeRows.length} active`,
        `${missingRows.length} missing answer(s)`,
        ...(hiddenRowCount > 0 ? [`${hiddenRowCount} more row(s)`] : [])
      ],
      rows: [
        { label: "Tenant", value: matrix.tenantKey },
        { label: "Workspace", value: matrix.workspaceKey },
        { label: "Total Rows", value: String(matrix.rows.length) },
        { label: "Filtered Rows", value: String(filteredRows.length) },
        { label: "Displayed Rows", value: String(displayedRows.length) },
        { label: "Hidden Rows", value: String(hiddenRowCount) },
        { label: "Visible Limit", value: String(visibleLimit) },
        { label: "Generated", value: formatDateTime(matrix.generatedAt) }
      ]
    },
    ...displayedRows.map(row => {
      const matrixActionPayload = {
        participantLoginKey: row.loginKey,
        unitKey: row.unitKey,
        participantSessionId: row.participantSessionId ?? "",
        testRunId: row.testRunId ?? "",
        loginKey: row.loginKey,
        groupKey: row.groupKey,
        bookletKey: row.bookletKey ?? row.rosterBookletKey ?? "",
        currentUnitKey: row.unitKey
      };

      return {
        headline: row.displayName ?? row.loginKey,
        subline: `${row.unitLabel || row.unitKey || "No unit"} in ${row.bookletKey ?? "no booklet"}`,
        badges: [
          row.participantSessionStatus,
          row.testRunStatus,
          row.answered ? "answered" : "missing",
          `${row.reviewCount} review(s)`
        ],
        rows: [
          { label: "Login", value: row.loginKey },
          { label: "Group", value: row.groupLabel },
          { label: "Roster Booklet", value: row.rosterBookletKey ?? "none" },
          { label: "Unit", value: row.unitKey || "none" },
          { label: "Expected", value: row.expected ? "yes" : "no" },
          { label: "Response Length", value: String(row.responseLength) },
          {
            label: "Latest Activity",
            value: row.latestActivityAt
              ? formatDateTime(row.latestActivityAt)
              : "none"
          }
        ],
        actionLabel: row.testRunId ? "Open Run Detail" : "Open Participant Detail",
        actionPayload: matrixActionPayload,
        actions: [
          {
            label: "Open Participant Detail",
            payload: {
              participantLoginKey: row.loginKey,
              groupKey: row.groupKey
            }
          },
          ...(row.answered
            ? reviewResponseActions(matrixActionPayload)
            : openRuntimeActions(matrixActionPayload))
        ]
      };
    })
  ];
}

export function studyMonitorParticipantItems(
  workspace: RewriteAppUiStateService["workspace"],
  participantSessionLinkRows: typeof buildParticipantSessionLinkRows
): RecordCollectionItem[] {
  const payload = parseJsonDocument<GetStudyMonitorParticipantResponse>(
    workspace.studyMonitorParticipantView
  );
  const detail = payload?.studyMonitorParticipant;
  if (!detail) {
    return [];
  }

  return [
    {
      headline: detail.displayName ?? detail.loginKey,
      subline: `${detail.groupLabel ?? detail.groupKey ?? "no group"} in ${detail.rosterBookletKey ?? "no assigned booklet"}`,
      badges: [
        `${detail.participantSessionCount} session(s)`,
        `${detail.testRunCount} run(s)`,
        `${detail.responseCount} response(s)`,
        `${detail.reviewCount} review(s)`
      ],
      rows: [
        { label: "Login", value: detail.loginKey },
        {
          label: "Group",
          value: detail.groupLabel ?? detail.groupKey ?? "none"
        },
        { label: "Display Name", value: detail.displayName ?? "none" },
        { label: "Roster Booklet", value: detail.rosterBookletKey ?? "none" },
        {
          label: "Latest Activity",
          value: detail.latestActivityAt
            ? formatDateTime(detail.latestActivityAt)
            : "none"
        },
        {
          label: "Generated",
          value: formatDateTime(detail.generatedAt)
        }
      ]
    },
    ...detail.unitRows.map(row => {
      const unitActionPayload = {
        subjectType: "test_run",
        subjectId: row.testRunId ?? "",
        testRunId: row.testRunId ?? "",
        participantSessionId: row.participantSessionId ?? "",
        loginKey: row.loginKey,
        groupKey: detail.groupKey ?? "",
        bookletKey: row.bookletKey ?? detail.rosterBookletKey ?? "",
        currentUnitKey: row.unitKey
      };

      return {
        headline: row.unitLabel || row.unitKey || "No unit",
        subline: `${row.bookletKey ?? "no booklet"} / ${row.testRunStatus}`,
        badges: [
          row.expected ? "expected" : "unexpected",
          row.answered ? "answered" : "missing",
          row.participantSessionStatus,
          `${row.reviewCount} review(s)`
        ],
        rows: [
          { label: "Unit", value: row.unitKey || "none" },
          { label: "Booklet", value: row.bookletKey ?? "none" },
          { label: "Test Run", value: row.testRunId ?? "none" },
          ...participantSessionLinkRows(row.participantSessionId, {
            loginKey: row.loginKey,
            groupKey: row.groupKey,
            testRunId: row.testRunId,
            bookletKey:
              detail.testRuns.find(item => item.testRun.testRunId === row.testRunId)
                ?.testRun.bookletAssignmentKey ?? row.bookletKey
          }),
          { label: "Response Length", value: String(row.responseLength) },
          {
            label: "Latest Activity",
            value: row.latestActivityAt
              ? formatDateTime(row.latestActivityAt)
              : "none"
          }
        ],
        actionLabel: row.testRunId ? "Open Run Detail" : undefined,
        actionPayload: unitActionPayload,
        actions: row.answered
          ? reviewResponseActions(unitActionPayload)
          : openRuntimeActions(unitActionPayload)
      };
    }),
    ...detail.testRuns.map(item => {
      const runActionPayload = {
        subjectType: "test_run",
        subjectId: item.testRun.testRunId,
        testRunId: item.testRun.testRunId,
        participantSessionId:
          item.participantSession?.participantSessionId ?? "",
        loginKey: detail.loginKey,
        groupKey: item.participantSession?.groupKey ?? detail.groupKey ?? "",
        bookletKey: item.testRun.bookletKey,
        currentUnitKey: item.testRun.currentUnitKey ?? ""
      };

      return {
        headline: item.testRun.bookletKey,
        subline: item.testRun.testRunId,
        badges: [
          item.testRun.status,
          `${item.responseCount} response(s)`,
          `${item.reviewCount} review(s)`
        ],
        rows: [
          {
            label: "Participant Session",
            value: item.participantSession?.participantSessionId ?? "none"
          },
          ...participantSessionLinkRows(
            item.participantSession?.participantSessionId,
            {
              loginKey: item.participantSession?.loginKey,
              groupKey: item.participantSession?.groupKey,
              testRunId: item.testRun.testRunId,
              bookletKey: item.testRun.bookletAssignmentKey ?? item.testRun.bookletKey
            }
          ),
          { label: "Current Unit", value: item.testRun.currentUnitKey ?? "none" },
          {
            label: "Started",
            value: formatDateTime(item.testRun.createdAt)
          },
          {
            label: "Updated",
            value: formatDateTime(item.testRun.updatedAt)
          }
        ],
        actionLabel: "Open Run Detail",
        actionPayload: runActionPayload,
        actions:
          item.responseCount > 0
            ? reviewResponseActions(runActionPayload)
            : openRuntimeActions(runActionPayload)
      };
    })
  ];
}
