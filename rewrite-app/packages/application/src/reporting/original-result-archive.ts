import type {
  ContentRelease,
  ParticipantRosterEntry,
  ParticipantSession,
  ParticipantTestLog,
  TestRun,
  WorkspaceActivityEvent,
  WorkspaceReview
} from "@testcenter-rewrite-app/domain";
import { createStoredZipArchive } from "../archive/stored-zip.js";
import { FirstSliceError } from "../first-slice-error.js";
import type { WorkspaceOriginalResultArchive } from "../ports/workspace-read-contracts.js";
import { formatOriginalReportCsv } from "../original-report-csv.js";
import {
  buildLegacyArchiveLogRows,
  buildOriginalResponseReportRows,
  buildOriginalReviewReportRows,
  formatOriginalReviewReportCsv
} from "./original-report-rows.js";
import {
  encodeOriginalReportJson,
  formatOriginalResponseReport,
  originalLogReportColumns,
  projectOriginalLogReportRows
} from "../original-workspace-report-wire.js";
import type { OriginalLogReportRecord } from "../original-workspace-report-wire.js";
import { isOriginalReportLog } from "../original-workspace-reports.js";
import type { PreparedOriginalWorkspaceReviews } from "../original-workspace-reports.js";

export const createOriginalResultArchive = (input: {
  tenantKey: string;
  workspaceKey: string;
  groupKeys: string[];
  generatedAt: string;
  participantSessions: ParticipantSession[];
  participantRosterEntries: ParticipantRosterEntry[];
  testRuns: TestRun[];
  reviews: WorkspaceReview[];
  testLogs: ParticipantTestLog[];
  activityEvents: WorkspaceActivityEvent[];
  contentReleases: ContentRelease[];
  nativeReviewReport?:PreparedOriginalWorkspaceReviews;
  nativePersonIds: ReadonlySet<string>;
  nativeLogs: OriginalLogReportRecord[];
  nativeUnits: import("@testcenter-rewrite-app/domain").OriginalNativeUnit[];
}): WorkspaceOriginalResultArchive => {
  const responseRows = input.groupKeys.length ? buildOriginalResponseReportRows(input) : [];
  const legacyLogs = input.groupKeys.length ? buildLegacyArchiveLogRows({
    ...input,
    testLogs: input.testLogs.filter(log=>!input.nativePersonIds.has(log.participantSessionId)||!isOriginalReportLog(log))
  }) : [];
  const reviewReport = input.groupKeys.length ? buildOriginalReviewReportRows({
    ...input,
    reviews: input.reviews.filter(review => !input.nativePersonIds.has(review.participantSessionId))
  }) : { rows: [], categoryColumns: [] };
  const counts = {
    responses: responseRows.length,
    logs: input.nativeLogs.length + legacyLogs.length,
    reviews: reviewReport.rows.length
  };
  if (Object.values(counts).some(count => count > 50_000)) {
    throw new FirstSliceError(
      413,
      "result_archive_too_large",
      "The selected result archive exceeds the 50,000-row per report limit. Select fewer groups."
    );
  }

  const responseColumns = [
    "groupname",
    "loginname",
    "code",
    "bookletname",
    "unitname",
    "originalUnitId",
    "responses",
    "laststate"
  ];
  const reviewColumns = [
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
  const responsesCsvRows = responseRows.map(row => ({
    ...row,
    responses: JSON.stringify(row.responses)
  }));
  const reviewCsvRows = reviewReport.rows.map(row =>
    Object.fromEntries(
      Object.entries(row).map(([key, value]) => [
        key,
        key.startsWith("category_") ? (value ? "TRUE" : "FALSE") : value
      ])
    )
  );
  const manifest = {
    format: "testcenter-original-result-archive",
    version: 1,
    tenantKey: input.tenantKey,
    workspaceKey: input.workspaceKey,
    generatedAt: input.generatedAt,
    groupKeys: input.groupKeys,
    counts,
    reports: [
      { type: "response", csv: "responses.csv", json: "responses.json" },
      { type: "log", csv: "logs.csv", json: "logs.json" },
      { type: "review", csv: "reviews.csv", json: "reviews.json", version: 2 }
    ],
    compatibility: {
      source: "IQB Testcenter workspace reports",
      responseProjection:
        "Verona dataParts are emitted as response entries; remaining unit state is emitted as laststate."
    }
  };
  const textEntries = [
    ["manifest.json", `${JSON.stringify(manifest, null, 2)}\n`],
    ["responses.json", input.nativeUnits.length&&responseRows.length ? formatOriginalResponseReport(responseRows,"json") : JSON.stringify(responseRows)],
    ["responses.csv", input.nativeUnits.length&&responseRows.length ? formatOriginalResponseReport(responseRows,"csv") : formatOriginalReportCsv(responseColumns, responsesCsvRows)],
    ["logs.json", input.nativeLogs.length ? encodeOriginalReportJson([...projectOriginalLogReportRows(input.nativeLogs,"json"), ...legacyLogs]) : JSON.stringify(legacyLogs)],
    ["logs.csv", formatOriginalReportCsv(originalLogReportColumns, [...projectOriginalLogReportRows(input.nativeLogs,"csv"), ...legacyLogs])],
    ["reviews.json", input.nativeReviewReport?.rows.length ? encodeOriginalReportJson(reviewReport.rows) : JSON.stringify(reviewReport.rows)],
    ["reviews.csv", formatOriginalReviewReportCsv(reviewColumns, reviewCsvRows)]
  ] as const;
  return {
    fileName: `${input.workspaceKey}-original-results.zip`,
    mediaType: "application/zip",
    body: createStoredZipArchive(
      textEntries.map(([fileName, content]) => ({
        fileName,
        bytes: Buffer.from(content, "utf8")
      }))
    )
  };
};
