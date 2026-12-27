import type {
  ParticipantRosterEntry,
  ParticipantSession,
  TestRun,
  WorkspaceReview,
  WorkspaceReviewListItem
} from "@testcenter-rewrite-app/domain";
import { escapeCsvCell } from "./csv-escape.js";
import { normalizeExactFilter, resolveOperatorReadLimit } from "./operator-filters.js";
import { normalizeTestRun, toPublicParticipantRosterEntry } from "./participant-run-projection.js";
import { assertCompleteResultExport } from "./result-export-limit.js";
import type { ResultExportOptions } from "./result-export-options.js";
import { normalizeWorkspaceReview } from "./review-input.js";

type WorkspaceReviewFilters = {
  loginKey?: string;
  groupKey?: string;
  groupKeys?: string[];
  bookletKey?: string;
  participantSessionId?: string;
  testRunId?: string;
  unitKey?: string;
  reviewerId?: string;
  category?: string;
  limit?: number;
  limitMaximum?: number;
};

export const buildWorkspaceReviewListItems = (input: {
  reviews: WorkspaceReview[];
  participantSessions: ParticipantSession[];
  participantRosterEntries?: ParticipantRosterEntry[];
  testRuns: TestRun[];
} & WorkspaceReviewFilters): WorkspaceReviewListItem[] => {
  const participantSessionsById = new Map(
    input.participantSessions.map(participantSession => [
      participantSession.participantSessionId,
      participantSession
    ])
  );
  const testRunsById = new Map(
    input.testRuns.map(testRun => [testRun.testRunId, normalizeTestRun(testRun)])
  );
  const participantRosterEntriesByLoginKey = new Map(
    (input.participantRosterEntries ?? []).map(entry => [entry.loginKey, entry])
  );
  const filters = {
    loginKey: normalizeExactFilter(input.loginKey),
    groupKey: normalizeExactFilter(input.groupKey),
    groupKeys: input.groupKeys
      ?.map(groupKey => normalizeExactFilter(groupKey))
      .filter((groupKey): groupKey is string => Boolean(groupKey)),
    bookletKey: normalizeExactFilter(input.bookletKey),
    participantSessionId: normalizeExactFilter(input.participantSessionId),
    testRunId: normalizeExactFilter(input.testRunId),
    unitKey: normalizeExactFilter(input.unitKey),
    reviewerId: normalizeExactFilter(input.reviewerId),
    category: normalizeExactFilter(input.category)
  };
  const groupKeys = filters.groupKeys && new Set(filters.groupKeys);

  return [...input.reviews]
    .map(normalizeWorkspaceReview)
    .map(review => {
      const participantSession =
        participantSessionsById.get(review.participantSessionId) ?? null;

      return {
        review,
        participantSession,
        participantRosterEntry: toPublicParticipantRosterEntry(
          participantSession ? participantRosterEntriesByLoginKey.get(participantSession.loginKey) : null
        ),
        testRun: testRunsById.get(review.testRunId) ?? null
      };
    })
    .filter(
      item =>
        (!filters.loginKey ||
          item.participantSession?.loginKey === filters.loginKey) &&
        (!filters.groupKey ||
          item.participantSession?.groupKey === filters.groupKey) &&
        (!groupKeys?.size ||
          (item.participantSession !== null && groupKeys.has(item.participantSession.groupKey))) &&
        (!filters.bookletKey ||
          item.testRun?.bookletKey === filters.bookletKey ||
          item.participantRosterEntry?.bookletKey === filters.bookletKey) &&
        (!filters.participantSessionId ||
          item.review.participantSessionId === filters.participantSessionId) &&
        (!filters.testRunId || item.review.testRunId === filters.testRunId) &&
        (!filters.unitKey || item.review.unitKey === filters.unitKey) &&
        (!filters.reviewerId || item.review.reviewerId === filters.reviewerId) &&
        (!filters.category ||
          item.review.categories.includes(filters.category.toLowerCase()))
    )
    .sort(
      (left, right) =>
        right.review.updatedAt.localeCompare(left.review.updatedAt) ||
        right.review.createdAt.localeCompare(left.review.createdAt) ||
        left.review.reviewId.localeCompare(right.review.reviewId)
    )
    .slice(0, resolveOperatorReadLimit(input.limit, input.limitMaximum));
};

export const formatReviewCsv = (input: {
  tenantKey: string;
  workspaceKey: string;
  reviews: WorkspaceReview[];
  participantSessions: ParticipantSession[];
  participantRosterEntries?: ParticipantRosterEntry[];
  testRuns: TestRun[];
} & WorkspaceReviewFilters & Pick<ResultExportOptions, "completeSelection">): string => {
  const items = buildWorkspaceReviewListItems(input);
  assertCompleteResultExport(items.length, input.completeSelection);
  const header = [
    "tenantKey",
    "workspaceKey",
    "reviewId",
    "loginKey",
    "groupKey",
    "participantSessionId",
    "testRunId",
    "bookletKey",
    "unitKey",
    "originalUnitId",
    "page",
    "pageLabel",
    "userAgent",
    "reviewerId",
    "priority",
    "categories",
    "category",
    "comment",
    "createdAt",
    "updatedAt",
    "participantDisplayName",
    "rosterGroupKey",
    "rosterBookletKey"
  ];

  return [
    header.join(","),
    ...items.map(item =>
      [
        input.tenantKey,
        input.workspaceKey,
        item.review.reviewId,
        item.participantSession?.loginKey ?? "",
        item.participantSession?.groupKey ?? "",
        item.review.participantSessionId,
        item.review.testRunId,
        item.testRun?.bookletKey ?? "",
        item.review.unitKey ?? "",
        item.review.originalUnitId ?? "",
        item.review.page === null ? "" : String(item.review.page),
        item.review.pageLabel ?? "",
        item.review.userAgent ?? "",
        item.review.reviewerId,
        String(item.review.priority),
        item.review.categories.join(" "),
        item.review.category,
        item.review.comment,
        item.review.createdAt,
        item.review.updatedAt,
        item.participantRosterEntry?.displayName ?? "",
        item.participantRosterEntry?.groupKey ?? "",
        item.participantRosterEntry?.bookletKey ?? ""
      ]
        .map(escapeCsvCell)
        .join(",")
    )
  ].join("\n") + "\n";
};
