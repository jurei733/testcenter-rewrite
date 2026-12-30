import type { GetStudyMonitorParticipantMatrixResponse, GetStudyMonitorRunResponse } from "@testcenter-rewrite-app/contracts";
import type { RecordCollectionAction, RecordCollectionItem } from "./record-collection";
import { parseJsonDocument } from "./rewrite-app-shell.readers";

export const openRuntimeActions = (
  payload: Record<string, string>
): RecordCollectionAction[] => {
  const testRunId = payload.testRunId?.trim();
  const participantSessionId = payload.participantSessionId?.trim();
  if (!testRunId || !participantSessionId) {
    return [];
  }

  return [
    {
      label: "Open In Runtime",
      payload: {
        ...payload,
        participantCommand: "openRuntime",
        subjectType: "test_run",
        subjectId: payload.subjectId?.trim() || testRunId,
        testRunId,
        participantSessionId
      }
    }
  ];
};

export const reviewResponseActions = (
  payload: Record<string, string>
): RecordCollectionAction[] => {
  const testRunId = payload.testRunId?.trim();
  const participantSessionId = payload.participantSessionId?.trim();
  if (!testRunId || !participantSessionId) {
    return [];
  }

  return [
    {
      label: "Review Response",
      payload: {
        ...payload,
        participantCommand: "reviewResponse",
        testRunId,
        participantSessionId
      }
    },
    ...openRuntimeActions(payload)
  ];
};

export function studyMonitorReviewQueueItems(
  view: string,
  formatDateTime: (value: string) => string
): RecordCollectionItem[] {
  const payload = parseJsonDocument<GetStudyMonitorParticipantMatrixResponse>(
    view
  );
  const matrix = payload?.studyMonitorParticipantMatrix;
  if (!matrix) {
    return [];
  }

  return matrix.rows
    .filter(row => row.answered && row.testRunId && row.participantSessionId)
    .sort((left, right) => {
      const reviewDelta = left.reviewCount - right.reviewCount;
      if (reviewDelta !== 0) {
        return reviewDelta;
      }
      return (right.latestActivityAt ?? "").localeCompare(
        left.latestActivityAt ?? ""
      );
    })
    .slice(0, 12)
    .map(row => {
      const actionPayload = {
        participantLoginKey: row.loginKey,
        unitKey: row.unitKey,
        subjectType: "test_run",
        subjectId: row.testRunId ?? "",
        testRunId: row.testRunId ?? "",
        participantSessionId: row.participantSessionId ?? "",
        loginKey: row.loginKey,
        groupKey: row.groupKey,
        bookletKey: row.bookletKey ?? row.rosterBookletKey ?? "",
        currentUnitKey: row.unitKey
      };

      return {
        headline: row.displayName ?? row.loginKey,
        subline: `${row.unitLabel || row.unitKey || "No unit"} in ${row.bookletKey ?? "no booklet"}`,
        badges: [
          "answered",
          row.reviewCount > 0 ? "reviewed" : "needs review",
          row.testRunStatus,
          `${row.reviewCount} review(s)`
        ],
        rows: [
          { label: "Login", value: row.loginKey },
          { label: "Group", value: row.groupLabel },
          { label: "Unit", value: row.unitKey || "none" },
          { label: "Booklet", value: row.bookletKey ?? "none" },
          { label: "Test Run", value: row.testRunId ?? "none" },
          { label: "Response Length", value: String(row.responseLength) },
          { label: "Reviews", value: String(row.reviewCount) },
          {
            label: "Latest Activity",
            value: row.latestActivityAt
              ? formatDateTime(row.latestActivityAt)
              : "none"
          }
        ],
        actionLabel: "Open Run Detail",
        actionPayload,
        actions: reviewResponseActions(actionPayload)
      };
    });

}

export function studyMonitorRunItems(
  view: string,
  formatDateTime: (value: string) => string
): RecordCollectionItem[] {
  const payload = parseJsonDocument<GetStudyMonitorRunResponse>(
    view
  );
  const detail = payload?.studyMonitorRun;
  if (!detail) {
    return [];
  }

  const participantLogin =
    detail.participantSession?.loginKey ??
    detail.participantRosterEntry?.loginKey ??
    "unknown participant";
  const participantSessionId =
    detail.participantSession?.participantSessionId ?? "";
  const participantGroupKey = detail.participantSession?.groupKey ?? "";
  const runInspectionPayload = {
    subjectType: "test_run",
    subjectId: detail.testRun.testRunId,
    testRunId: detail.testRun.testRunId,
    participantSessionId,
    loginKey: participantLogin,
    groupKey: participantGroupKey,
    bookletKey: detail.bookletKey,
    currentUnitKey: detail.testRun.currentUnitKey ?? ""
  };
  const activeTimer = detail.testletTimers.find(
    timer =>
      timer.current &&
      (timer.status === "running" || timer.status === "paused")
  ) ?? null;
  const formatTimerSeconds = (seconds: number): string =>
    `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

  return [
    {
      headline: detail.bookletLabel,
      subline: detail.testRun.testRunId,
      badges: [
        detail.testRun.status,
        `${detail.responseCount}/${detail.expectedUnitCount} response(s)`,
        `${detail.missingExpectedUnitCount} missing`,
        `${detail.reviewCount} review(s)`,
        ...(activeTimer
          ? [`timer ${activeTimer.status} · ${formatTimerSeconds(activeTimer.remainingSeconds)}`]
          : []),
        ...detail.adaptiveStates.map(
          state => `${state.displayLabel}: ${state.optionLabel}`
        )
      ],
      rows: [
        { label: "Tenant", value: detail.tenantKey },
        { label: "Workspace", value: detail.workspaceKey },
        { label: "Login", value: participantLogin },
        {
          label: "Group",
          value:
            detail.participantRosterEntry?.groupLabel?.trim() ||
            detail.participantSession?.groupKey ||
            "none"
        },
        { label: "Booklet", value: detail.bookletKey },
        { label: "Current Unit", value: detail.testRun.currentUnitKey ?? "none" },
        {
          label: "Active Timer",
          value: activeTimer
            ? `${activeTimer.displayLabel} · ${formatTimerSeconds(activeTimer.remainingSeconds)} remaining`
            : "none"
        },
        {
          label: "Adaptive States",
          value: detail.adaptiveStates.length > 0
            ? detail.adaptiveStates
                .map(state => `${state.displayLabel}: ${state.optionLabel}`)
                .join(", ")
            : "none"
        },
        {
          label: "Persisted BOOKLET_STATES",
          value:
            Object.keys(detail.testRun.bookletStates ?? {}).length > 0
              ? Object.entries(detail.testRun.bookletStates ?? {})
                  .map(([stateKey, optionKey]) => `${stateKey}=${optionKey}`)
                  .join(", ")
              : "none"
        },
        { label: "Unexpected Responses", value: String(detail.unexpectedResponseCount) },
        { label: "Updated", value: formatDateTime(detail.testRun.updatedAt) },
        { label: "Generated", value: formatDateTime(detail.generatedAt) }
      ],
      actionLabel: "Open In Runtime",
      actionPayload: {
        ...runInspectionPayload,
        participantCommand: "openRuntime"
      }
    },
    ...detail.testletTimers.map(timer => ({
      headline: `Timer · ${timer.displayLabel}`,
      subline: timer.testletKey,
      badges: [
        "testlet timer",
        timer.status,
        timer.current ? "current" : "not current"
      ],
      rows: [
        {
          label: "Remaining",
          value: formatTimerSeconds(timer.remainingSeconds)
        },
        {
          label: "Configured Duration",
          value: formatTimerSeconds(timer.durationSeconds)
        },
        { label: "Leave Policy", value: timer.leave ?? "unknown" },
        { label: "Started", value: formatDateTime(timer.startedAt) },
        {
          label: "Expires",
          value: timer.expiresAt
            ? formatDateTime(timer.expiresAt)
            : "not running"
        },
        {
          label: "Ended",
          value: timer.endedAt
            ? formatDateTime(timer.endedAt)
            : "not ended"
        }
      ]
    })),
    ...detail.units.map(unit => {
      const unitActionPayload = {
        ...runInspectionPayload,
        unitKey: unit.unitKey,
        currentUnitKey: unit.unitKey
      };

      return {
        headline: unit.displayLabel,
        subline: unit.unitKey,
        badges: [
          unit.expected ? "expected" : "unexpected",
          unit.answered ? "answered" : "missing",
          unit.current ? "current" : "not current",
          `${unit.reviewCount} review(s)`
        ],
        rows: [
          { label: "Expected", value: unit.expected ? "yes" : "no" },
          { label: "Answered", value: unit.answered ? "yes" : "no" },
          { label: "Response Length", value: String(unit.responseLength) },
          { label: "Reviews", value: String(unit.reviewCount) },
          { label: "Current Unit", value: unit.current ? "yes" : "no" }
        ],
        actionLabel: "Open Unit Detail",
        actionPayload: unitActionPayload,
        actions: unit.answered
          ? reviewResponseActions(unitActionPayload)
          : openRuntimeActions(unitActionPayload)
      };
    }),
    ...detail.reviews.map(review => {
      const reviewActionPayload = {
        ...runInspectionPayload,
        reviewId: review.reviewId,
        unitKey: review.unitKey ?? "",
        currentUnitKey: review.unitKey ?? "",
        reviewerId: review.reviewerId,
        reviewCategory: review.category,
        reviewComment: review.comment,
        participantCommand: "reviewResponse"
      };

      return {
        headline: `${review.category || "uncategorized"} by ${review.reviewerId}`,
        subline: review.unitKey
          ? review.page != null || review.pageLabel
            ? `${review.unitKey} · task ${review.pageLabel ?? review.page ?? ""}`
            : review.unitKey
          : "whole run",
        badges: [
          "review",
          `priority ${review.priority}`,
          ...(review.categories.length > 0 ? review.categories : ["uncategorized"])
        ],
        rows: [
          { label: "Review", value: review.reviewId },
          { label: "Unit", value: review.unitKey ?? "whole run" },
          {
            label: "Task / Page",
            value: review.pageLabel ?? (review.page == null ? "none" : String(review.page))
          },
          { label: "Original Unit", value: review.originalUnitId ?? "none" },
          { label: "Browser", value: review.userAgent ?? "unavailable" },
          { label: "Priority", value: String(review.priority) },
          {
            label: "Categories",
            value: review.categories.join(", ") || "none"
          },
          { label: "Comment", value: review.comment },
          { label: "Created", value: formatDateTime(review.createdAt) },
          { label: "Updated", value: formatDateTime(review.updatedAt) }
        ],
        actionLabel: "Select Review",
        actionPayload: reviewActionPayload,
        actions: openRuntimeActions(reviewActionPayload)
      };
    })
  ];

}
