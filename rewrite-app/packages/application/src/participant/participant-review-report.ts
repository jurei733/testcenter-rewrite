import type {
  ContentRelease,
  ParticipantRosterEntry,
  ParticipantSession,
  TestRun,
  WorkspaceReview
} from "@testcenter-rewrite-app/domain";
import {
  buildOriginalReviewReportRows,
  formatOriginalReviewReportCsv
} from "../reporting/original-report-rows.js";

export const formatParticipantReviewReport = (input: {
  format: "csv" | "json";
  participantSession: ParticipantSession;
  participantRosterEntries: ParticipantRosterEntry[];
  testRuns: TestRun[];
  reviews: WorkspaceReview[];
  contentReleases: ContentRelease[];
}): string | null => {
  const reviewReport = buildOriginalReviewReportRows({
    participantSessions: [input.participantSession],
    participantRosterEntries: input.participantRosterEntries,
    testRuns: input.testRuns,
    reviews: input.reviews,
    contentReleases: input.contentReleases,
    groupKeys: [input.participantSession.groupKey]
  });
  const sortedRows = [...reviewReport.rows].sort((left, right) =>
    String(left.reviewtime ?? "").localeCompare(String(right.reviewtime ?? ""))
  );
  if (input.format === "json") {
    // JSON keeps native category booleans, unlike the CSV TRUE/FALSE dialect.
    return `${JSON.stringify(sortedRows)}\n`;
  }
  if (sortedRows.length === 0) {
    return null;
  }
  const columns = [
    "groupname",
    "loginname",
    "code",
    "bookletname",
    "unitname",
    "priority",
    ...reviewReport.categoryColumns,
    "reviewtime",
    "page",
    "pagelabel",
    "originalUnitId",
    "userAgent",
    "reviewer",
    "entry",
    "unitlabel",
    "bookletlabel"
  ];
  const rows = sortedRows
    .map(row =>
      Object.fromEntries(
        Object.entries(row).map(([key, value]) => [
          key,
          key.startsWith("category_") ? (value ? "TRUE" : "FALSE") : value
        ])
      )
    );
  return formatOriginalReviewReportCsv(columns, rows);
};
