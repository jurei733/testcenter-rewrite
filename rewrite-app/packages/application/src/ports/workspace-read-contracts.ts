import type { WorkspaceResultGroupsView } from "@testcenter-rewrite-app/contracts/original-group-results";
import type {
  OriginalTestcenterOperationalLoginCandidate,
  ParticipantRosterSource
} from "@testcenter-rewrite-app/contracts/participant-roster";
import type {
  ContentReleaseActivationReadiness,
  ContentReleaseStatus,
  ImportJobStatus,
  ParticipantSessionStatus,
  SourcePackageStatus,
  SystemCheckReport,
  SystemCheckReportStatistics,
  TestRun,
  TestRunStatus,
  Workspace,
  WorkspaceActivityEvent,
  WorkspaceActivityEventListItem,
  WorkspaceActivitySubjectType,
  WorkspaceContentReleaseDetail,
  WorkspaceContentReleaseListItem,
  WorkspaceDetailedResponse,
  WorkspaceFileCatalog,
  WorkspaceFileType,
  WorkspaceGroupResultSummary,
  WorkspaceImportJobDetail,
  WorkspaceImportJobListItem,
  WorkspaceOverview,
  WorkspaceParticipantRosterItem,
  WorkspaceParticipantSessionDetail,
  WorkspaceParticipantSessionListItem,
  WorkspaceParticipantTestLogListItem,
  WorkspaceSourcePackageDeletionReadiness,
  WorkspaceSourcePackageDetail,
  WorkspaceSourcePackageDownload,
  WorkspaceSourcePackageListResult,
  WorkspaceStudyMonitorBookletDetail,
  WorkspaceStudyMonitorGroupDetail,
  WorkspaceStudyMonitorParticipantDetail,
  WorkspaceStudyMonitorParticipantMatrix,
  WorkspaceStudyMonitorRunDetail,
  WorkspaceStudyMonitorSummary,
  WorkspaceStudyMonitorUnitDetail
} from "@testcenter-rewrite-app/domain";
import type { OriginalSystemCheckReportOverview } from "../original-system-check-report-wire.js";
import type { ResultExportOptions } from "../result-export-options.js";

export type WorkspaceAdminReadPort = {
  getWorkspaceFileContext(input: {
    tenantKey: string;
    workspaceKey: string;
  }): Promise<Pick<WorkspaceOverview, "tenant" | "workspace">>;
  getWorkspaceOverview(input: {
    tenantKey: string;
    workspaceKey: string;
  }): Promise<WorkspaceOverview>;
  exportWorkspaceOverviewCsv(input: {
    tenantKey: string;
    workspaceKey: string;
  }): Promise<string>;
  getStudyMonitorSummary(input: {
    tenantKey: string;
    workspaceKey: string;
  }): Promise<WorkspaceStudyMonitorSummary>;
  getStudyMonitorParticipantMatrix(input: {
    tenantKey: string;
    workspaceKey: string;
    loginKey?: string;
    groupKey?: string;
    bookletKey?: string;
    unitKey?: string;
    testRunStatus?: TestRunStatus | "not_started";
    answerState?: "answered" | "missing";
    limit?: number;
  }): Promise<WorkspaceStudyMonitorParticipantMatrix>;
  getStudyMonitorParticipantDetail(input: {
    tenantKey: string;
    workspaceKey: string;
    loginKey: string;
  }): Promise<WorkspaceStudyMonitorParticipantDetail>;
  getStudyMonitorGroupDetail(input: {
    tenantKey: string;
    workspaceKey: string;
    groupKey: string;
  }): Promise<WorkspaceStudyMonitorGroupDetail>;
  getStudyMonitorBookletDetail(input: {
    tenantKey: string;
    workspaceKey: string;
    bookletKey: string;
  }): Promise<WorkspaceStudyMonitorBookletDetail>;
  getStudyMonitorUnitDetail(input: {
    tenantKey: string;
    workspaceKey: string;
    unitKey: string;
  }): Promise<WorkspaceStudyMonitorUnitDetail>;
  getStudyMonitorRunDetail(input: {
    tenantKey: string;
    workspaceKey: string;
    testRunId: string;
  }): Promise<WorkspaceStudyMonitorRunDetail>;
  listWorkspaceActivityEvents(input: {
    tenantKey: string;
    workspaceKey: string;
    eventType?: WorkspaceActivityEvent["eventType"];
    subjectType?: WorkspaceActivitySubjectType;
    subjectId?: string;
    limit?: number;
  }): Promise<WorkspaceActivityEventListItem[]>;
  exportLogCsv(input: {
    tenantKey: string;
    workspaceKey: string;
    loginKey?: string;
    groupKey?: string;
    groupKeys?: string[];
    bookletKey?: string;
    testRunId?: string;
    unitKey?: string;
    logKey?: string;
    limit?: number;
  } & ResultExportOptions): Promise<string>;
  exportActivityCsv(input: {
    tenantKey: string;
    workspaceKey: string;
  }): Promise<string>;
  listParticipantTestLogs(input: {
    tenantKey: string;
    workspaceKey: string;
    loginKey?: string;
    groupKey?: string;
    groupKeys?: string[];
    bookletKey?: string;
    testRunId?: string;
    unitKey?: string;
    logKey?: string;
    limit?: number;
  }): Promise<WorkspaceParticipantTestLogListItem[]>;
  exportStudyMonitorCsv(input: {
    tenantKey: string;
    workspaceKey: string;
  }): Promise<string>;
  exportStudyMonitorParticipantMatrixCsv(input: {
    tenantKey: string;
    workspaceKey: string;
    loginKey?: string;
    groupKey?: string;
    bookletKey?: string;
    unitKey?: string;
    testRunStatus?: TestRunStatus | "not_started";
    answerState?: "answered" | "missing";
    limit?: number;
  }): Promise<string>;
  exportStudyMonitorRunCsv(input: {
    tenantKey: string;
    workspaceKey: string;
    testRunId: string;
  }): Promise<string>;
  getSourcePackageDetail(input: {
    tenantKey: string;
    workspaceKey: string;
    sourcePackageId: string;
  }): Promise<WorkspaceSourcePackageDetail>;
  downloadSourcePackage(input: {
    tenantKey: string;
    workspaceKey: string;
    sourcePackageId: string;
  }): Promise<WorkspaceSourcePackageDownload>;
  getSourcePackageDeletionReadiness(input: {
    tenantKey: string;
    workspaceKey: string;
    sourcePackageId: string;
  }): Promise<WorkspaceSourcePackageDeletionReadiness>;
  listSourcePackages(input: {
    tenantKey: string;
    workspaceKey: string;
    status?: SourcePackageStatus;
    fileType?: WorkspaceFileType;
    mediaType?: string;
    fileName?: string;
    latestImportStatus?: ImportJobStatus;
    sortBy?: "fileName" | "fileSize" | "uploadedAt";
    sortDirection?: "asc" | "desc";
    limit?: number;
  }): Promise<WorkspaceSourcePackageListResult>;
  getWorkspaceFileCatalog(input: { tenantKey: string; workspaceKey: string; original?: {includeDependencies: boolean} }): Promise<WorkspaceFileCatalog>;
  exportSourcePackagesCsv(input: {
    tenantKey: string;
    workspaceKey: string;
    status?: SourcePackageStatus;
    fileType?: WorkspaceFileType;
    mediaType?: string;
    fileName?: string;
    latestImportStatus?: ImportJobStatus;
    sortBy?: "fileName" | "fileSize" | "uploadedAt";
    sortDirection?: "asc" | "desc";
    limit?: number;
  }): Promise<string>;
  getImportJobDetail(input: {
    tenantKey: string;
    workspaceKey: string;
    importJobId: string;
  }): Promise<WorkspaceImportJobDetail>;
  listParticipantSessions(input: {
    tenantKey: string;
    workspaceKey: string;
    status?: ParticipantSessionStatus;
    groupKey?: string;
    loginKey?: string;
    bookletKey?: string;
    contentReleaseId?: string;
    limit?: number;
  }): Promise<WorkspaceParticipantSessionListItem[]>;
  exportParticipantSessionsCsv(input: {
    tenantKey: string;
    workspaceKey: string;
    status?: ParticipantSessionStatus;
    groupKey?: string;
    loginKey?: string;
    bookletKey?: string;
    contentReleaseId?: string;
    limit?: number;
  }): Promise<string>;
  importParticipantRoster(input: {
    tenantKey: string;
    workspaceKey: string;
    rosterText: ParticipantRosterSource;
  }): Promise<{
    importedCount: number;
    updatedCount: number;
    operationalLoginCandidates: OriginalTestcenterOperationalLoginCandidate[];
    items: WorkspaceParticipantRosterItem[];
  }>;
  listParticipantRoster(input: {
    tenantKey: string;
    workspaceKey: string;
  }): Promise<{
    items: WorkspaceParticipantRosterItem[];
    operationalLoginCandidates: OriginalTestcenterOperationalLoginCandidate[];
  }>;
  exportParticipantRosterCsv(input: {
    tenantKey: string;
    workspaceKey: string;
  }): Promise<string>;
  getParticipantSessionDetail(input: {
    tenantKey: string;
    workspaceKey: string;
    participantSessionId: string;
  }): Promise<WorkspaceParticipantSessionDetail>;
  listDetailedResponses(input: {
    tenantKey: string;
    workspaceKey: string;
    loginKey?: string;
    groupKey?: string;
    groupKeys?: string[];
    bookletKey?: string;
    participantSessionId?: string;
    testRunId?: string;
    unitKey?: string;
    status?: TestRun["status"];
    limit?: number;
    verifyCurrentAccess?: (target: Pick<Workspace, "tenantId" | "workspaceId">) => Promise<void>;
  }): Promise<WorkspaceDetailedResponse[]>;
  listGroupResults(input: {
    tenantKey: string;
    workspaceKey: string;
  }): Promise<WorkspaceGroupResultSummary[]>;
  listCompleteGroupResults(input: {
    tenantKey: string;
    workspaceKey: string;
  }): Promise<WorkspaceResultGroupsView>;
  exportResponseCsv(input: {
    tenantKey: string;
    workspaceKey: string;
    loginKey?: string;
    groupKey?: string;
    groupKeys?: string[];
    bookletKey?: string;
    participantSessionId?: string;
    testRunId?: string;
    unitKey?: string;
    status?: TestRun["status"];
    limit?: number;
  } & ResultExportOptions): Promise<string>;
  exportOriginalResultArchive(input: {
    tenantKey: string;
    workspaceKey: string;
    /** Omitted selects every workspace group; an explicit empty selection selects none. */
    groupKeys?: string[];
  } & ResultExportOptions): Promise<WorkspaceOriginalResultArchive>;
  getContentReleaseActivationReadiness(input: {
    tenantKey: string;
    workspaceKey: string;
    contentReleaseId: string;
  }): Promise<ContentReleaseActivationReadiness>;
  getContentReleaseDetail(input: {
    tenantKey: string;
    workspaceKey: string;
    contentReleaseId: string;
  }): Promise<WorkspaceContentReleaseDetail>;
  listImportJobs(input: {
    tenantKey: string;
    workspaceKey: string;
    status?: ImportJobStatus;
    sourcePackageId?: string;
    limit?: number;
  }): Promise<WorkspaceImportJobListItem[]>;
  exportImportJobsCsv(input: {
    tenantKey: string;
    workspaceKey: string;
    status?: ImportJobStatus;
    sourcePackageId?: string;
    limit?: number;
  }): Promise<string>;
  listContentReleases(input: {
    tenantKey: string;
    workspaceKey: string;
    status?: ContentReleaseStatus;
    importJobId?: string;
    sourcePackageId?: string;
    limit?: number;
  }): Promise<WorkspaceContentReleaseListItem[]>;
  exportContentReleasesCsv(input: {
    tenantKey: string;
    workspaceKey: string;
    status?: ContentReleaseStatus;
    importJobId?: string;
    sourcePackageId?: string;
    limit?: number;
  }): Promise<string>;
  listSystemCheckReports(input: {
    tenantKey: string;
    workspaceKey: string;
    checkId?: string;
    checkIds?: string[];
    limit?: number;
  }): Promise<SystemCheckReport[]>;
  exportSystemCheckReportsCsv(input: {
    tenantKey: string;
    workspaceKey: string;
    checkId?: string;
    checkIds?: string[];
    verifyCurrentAccess?: ResultExportOptions["verifyCurrentAccess"];
    limit?: number;
  }): Promise<string>;
  exportSystemCheckReportsJson(input: {
    tenantKey: string;
    workspaceKey: string;
    checkId?: string;
    checkIds?: string[];
    limit?: number;
  }): Promise<string>;
  exportOriginalSystemCheckReports(input: {
    tenantKey: string;
    workspaceKey: string;
    checkIds: string[] | null;
    format: "csv" | "json";
  }): Promise<string>;
  listOriginalSystemCheckReportOverview(input: {
    tenantKey: string;
    workspaceKey: string;
  }): Promise<OriginalSystemCheckReportOverview[]>;
  getSystemCheckReportStatistics(input: {
    tenantKey: string;
    workspaceKey: string;
    checkId?: string;
    checkIds?: string[];
  }): Promise<SystemCheckReportStatistics[]>;
};

export type WorkspaceOriginalResultArchive = {
  fileName: string;
  mediaType: "application/zip";
  body: Buffer;
};
