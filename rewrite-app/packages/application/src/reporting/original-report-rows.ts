import { parseVeronaUnitResponse } from "@testcenter-rewrite-app/contracts";
import {
  compareParticipantTestLogTimestamps,
  exactParticipantTestLogTimestamp
} from "@testcenter-rewrite-app/domain";
import type {
  ContentRelease,
  ParticipantRosterEntry,
  ParticipantSession,
  ParticipantTestLog,
  TestRun,
  WorkspaceActivityEvent,
  WorkspaceReview
} from "@testcenter-rewrite-app/domain";
import { FirstSliceError } from "../first-slice-error.js";
import {
  originalParticipantGroupKeysEqual as archiveUnitNamesEqual
} from "../original-participant-group.js";
import { createOriginalReportTextComparator } from "../original-report-collation.js";
import { formatOriginalParticipantLogEntry, formatOriginalReportCsv } from "../original-report-csv.js";
import { selectOriginalSavedUnitKeys } from "../original-saved-unit-projection.js";
import {
  formatOriginalUnitStateReport,
  originalReviewReportCategoryKeys,
  projectOriginalReviewReportRows
} from "../original-workspace-report-wire.js";
import { compareOriginalResponseReportRows } from "../original-workspace-reports.js";
import type { PreparedOriginalWorkspaceReviews } from "../original-workspace-reports.js";
import { normalizeTestRun } from "../participant-run-projection.js";
import { buildWorkspaceReviewListItems } from "../review-export.js";
import { listParticipantTestLogsForWorkspace } from "./workspace-logs.js";

type OriginalResponseReportRow = {
  groupname: string;
  loginname: string;
  code: string;
  bookletname: string;
  unitname: string;
  originalUnitId: string;
  responses: Array<{
    id: string;
    content: string | null;
    ts: number;
    responseType: string;
  }>;
  laststate: string | null;
};

type OriginalLogReportRow = {
  groupname: string;
  loginname: string;
  code: string;
  bookletname: string;
  unitname: string;
  originalUnitId: string;
  timestamp: string;
  logentry: string;
};

type OriginalReviewReportRow = Record<string, string | number | boolean | null | {readonly rawJSON:string}>;

export const formatOriginalReviewReportCsv = (
  columns: string[],
  rows: Array<Record<string, unknown>>
): string =>
  formatOriginalReportCsv(
    columns,
    rows.map(row => Object.fromEntries(
      Object.entries(row).map(([key, value]) => [
        key,
        key.startsWith("category_") && typeof value === "boolean"
          ? (value ? "TRUE" : "FALSE")
          : key === "page" && value && typeof value === "object" && "rawJSON" in value ? value.rawJSON : value
      ])
    ))
  );

const toOriginalReportDateTime = (value: string): string => {
  const timestamp = Date.parse(value);
  if (!Number.isFinite(timestamp)) {
    return value;
  }
  return new Date(timestamp).toISOString().replace("T", " ").slice(0, 19);
};

const resolveOriginalReportUnit = (input: {
  contentReleasesById: Map<string, ContentRelease>;
  testRun: TestRun;
  unitKey: string | null;
}): { originalUnitId: string; unitLabel: string; bookletLabel: string } => {
  const release = input.contentReleasesById.get(input.testRun.contentReleaseId);
  const booklet = release?.runtimeSnapshot.bookletEntries.find(
    entry => entry.bookletKey === input.testRun.bookletKey
  );
  const unit = input.unitKey
    ? booklet?.unitEntries.find(entry => entry.unitKey === input.unitKey)
    : undefined;
  return {
    originalUnitId: input.unitKey
      ? unit?.originalUnitId ?? input.unitKey
      : "",
    unitLabel: unit?.displayLabel ?? "",
    bookletLabel: booklet?.displayLabel ?? ""
  };
};

export const buildOriginalResponseReportRows = (input: {
  participantSessions: ParticipantSession[];
  testRuns: TestRun[];
  contentReleases: ContentRelease[];
  reviews: WorkspaceReview[];
  activityEvents: WorkspaceActivityEvent[];
  groupKeys: string[];
  nativeUnits: import("@testcenter-rewrite-app/domain").OriginalNativeUnit[];
}): OriginalResponseReportRow[] => {
  const nativeCompare=input.nativeUnits.length?createOriginalReportTextComparator():null;
  const sessionsById = new Map(
    input.participantSessions.map(session => [session.participantSessionId, session])
  );
  const contentReleasesById = new Map(
    input.contentReleases.map(release => [release.contentReleaseId, release])
  );
  const groupKeys = new Set(input.groupKeys);
  const nativeByRun = new Map<string, typeof input.nativeUnits>();
  for (const unit of input.nativeUnits) {
    const units = nativeByRun.get(unit.testRunId) ?? [];
    units.push(unit); nativeByRun.set(unit.testRunId, units);
  }
  const persistedUnitKeys = new Map(input.testRuns.map(run => {
    const keys = Object.keys(run.unitResponses);
    for (const unit of nativeByRun.get(run.testRunId) ?? []) {
      const alias = keys.findIndex(key => archiveUnitNamesEqual(key, unit.unitName));
      if (alias >= 0) keys[alias] = unit.unitName; else keys.push(unit.unitName);
    }
    return [run.testRunId, keys] as const;
  }));
  const savedUnits = selectOriginalSavedUnitKeys({...input, persistedUnitKeys});

  return input.testRuns
    .flatMap(rawTestRun => {
      const testRun = normalizeTestRun(rawTestRun);
      const participantSession = sessionsById.get(testRun.participantSessionId);
      if (!participantSession || !groupKeys.has(participantSession.groupKey)) {
        return [];
      }
      const responseTimestamp = Date.parse(testRun.updatedAt);
      const timestamp = Number.isFinite(responseTimestamp) ? responseTimestamp : 0;
      return [...(savedUnits.get(testRun.testRunId) ?? [])].map(unitKey => {
        const native = nativeByRun.get(testRun.testRunId)?.find(unit => archiveUnitNamesEqual(unit.unitName, unitKey));
        if (native) {
          if (!Object.keys(native.state).length && !Object.keys(native.stateClocks).length && native.stateInitialized === undefined) throw new FirstSliceError(409, "original_unit_history_unknown", "The historical native Unit state initialization is unavailable.");
          return {
          groupname:participantSession.groupKey, loginname:participantSession.originalLoginKey ?? participantSession.loginKey,
          code:participantSession.originalNameSuffix ?? participantSession.participantCode ?? "",
          bookletname:testRun.originalResultState?.bookletName ?? testRun.bookletAssignmentKey ?? testRun.bookletKey,
          unitname:native.unitName, originalUnitId:native.originalUnitId,
          responses:[...native.parts].sort((a,b)=>nativeCompare!(a.id,b.id)).map(part => ({...part})),
          laststate:Object.keys(native.state).length || Object.keys(native.stateClocks).length || native.stateInitialized === true ? formatOriginalUnitStateReport(native.state) : null
          };
        }
        const response = Object.hasOwn(testRun.unitResponses, unitKey) ? testRun.unitResponses[unitKey] : undefined;
        const unit = resolveOriginalReportUnit({
          contentReleasesById,
          testRun,
          unitKey
        });
        const veronaResponse = response === undefined ? null : parseVeronaUnitResponse(response);
        const responseType = String(
          veronaResponse?.unitState.unitStateDataType ?? ""
        );
        const responses = veronaResponse
          ? Object.entries(veronaResponse.unitState.dataParts ?? {}).map(
              ([id, content]) => ({ id, content, ts: timestamp, responseType })
            )
          : response === undefined ? [] : [{ id: "all", content: response, ts: timestamp, responseType: "" }];
        const lastState = veronaResponse
          ? Object.fromEntries(
              Object.entries(veronaResponse.unitState).filter(
                ([key]) => key !== "dataParts"
              )
            )
          : null;
        return {
          groupname: participantSession.groupKey,
          loginname: participantSession.loginKey,
          code: participantSession.participantCode ?? "",
          bookletname: testRun.bookletAssignmentKey ?? testRun.bookletKey,
          unitname: unitKey,
          originalUnitId: unit.originalUnitId,
          responses,
          laststate:
            lastState && Object.keys(lastState).length > 0
              ? JSON.stringify(lastState)
              : response === undefined ? null : ""
        };
      });
    })
    .sort(
      (left, right) =>
        nativeCompare ? compareOriginalResponseReportRows(left,right,nativeCompare) :
        left.groupname.localeCompare(right.groupname) ||
        left.loginname.localeCompare(right.loginname) ||
        left.bookletname.localeCompare(right.bookletname) ||
        left.unitname.localeCompare(right.unitname)
    );
};

export const buildLegacyArchiveLogRows = (input: {
  participantSessions: ParticipantSession[];
  testRuns: TestRun[];
  testLogs: ParticipantTestLog[];
  groupKeys: string[];
}): OriginalLogReportRow[] => {
  const items=listParticipantTestLogsForWorkspace({tenantKey:'',workspaceKey:'',...input,limit:50_001});
  items.sort((left,right)=>compareParticipantTestLogTimestamps(left.testLog,right.testLog)||
    left.groupKey.localeCompare(right.groupKey)||left.loginKey.localeCompare(right.loginKey));
  return items.map(item=>({
    groupname:item.groupKey,
    loginname:item.loginKey,
    code:item.participantCode,
    bookletname:item.bookletAssignmentKey,
    unitname:item.testLog.unitKey??'',
    originalUnitId:item.testLog.originalUnitId??'',
    timestamp:String(item.testLog.originalTimestamp??exactParticipantTestLogTimestamp(item.testLog)),
    logentry:formatOriginalParticipantLogEntry(item.testLog)
  }));
};

export const buildOriginalReviewReportRows = (input: {
  participantSessions: ParticipantSession[];
  participantRosterEntries: ParticipantRosterEntry[];
  testRuns: TestRun[];
  reviews: WorkspaceReview[];
  contentReleases: ContentRelease[];
  groupKeys: string[];
  nativeReviewReport?:PreparedOriginalWorkspaceReviews;
}): { rows: OriginalReviewReportRow[]; categoryColumns: string[] } => {
  const contentReleasesById = new Map(
    input.contentReleases.map(release => [release.contentReleaseId, release])
  );
  const items = buildWorkspaceReviewListItems({
    participantSessions: input.participantSessions,
    participantRosterEntries: input.participantRosterEntries,
    testRuns: input.testRuns,
    reviews: input.reviews,
    groupKeys: input.groupKeys,
    limit: 50_001,
    limitMaximum: 50_001
  });
  const native = input.nativeReviewReport;
  const categories = native?.rows.length ? originalReviewReportCategoryKeys([
    ...native.rows,
    ...items.map(item => ({categories:item.review.categories.join(' ')}))
  ]) : Array.from(new Set(items.flatMap(item => item.review.categories))).sort();
  const categoryColumns = categories.map(category => `category_${category}`);
  const nativeRows = native ? projectOriginalReviewReportRows({
    ...native, format: "json", useNewVersion: true
  }, categories) : [];
  const legacyRows = items.map(item => {
    const testRun = item.testRun ? normalizeTestRun(item.testRun) : null;
    const unit = testRun
      ? resolveOriginalReportUnit({
          contentReleasesById,
          testRun,
          unitKey: item.review.unitKey
        })
      : {
          originalUnitId: item.review.originalUnitId ?? item.review.unitKey ?? "",
          unitLabel: "",
          bookletLabel: ""
        };
    return {
      groupname: item.participantSession?.groupKey ?? "",
      loginname: item.participantSession?.loginKey ?? "",
      code: item.participantSession?.participantCode ?? "",
      bookletname: testRun
        ? testRun.bookletAssignmentKey ?? testRun.bookletKey
        : "",
      unitname: item.review.unitKey ?? "",
      priority: String(item.review.priority),
      ...Object.fromEntries(categories.map(category => [
        `category_${category}`, item.review.categories.includes(category)
      ])),
      reviewtime: toOriginalReportDateTime(item.review.createdAt),
      page: item.review.page,
      pagelabel: item.review.pageLabel,
      originalUnitId: item.review.originalUnitId ?? unit.originalUnitId,
      userAgent: item.review.userAgent,
      reviewer: item.review.reviewerId,
      entry: item.review.comment,
      unitlabel: unit.unitLabel,
      bookletlabel: unit.bookletLabel
    } satisfies OriginalReviewReportRow;
  });
  return { rows:[...nativeRows, ...legacyRows], categoryColumns };
};
