import { type ApiRuntime } from "../api-runtime.js";
import { handleActivityExportHttp } from "./activity-export.js";
import { handleActivityHttp } from "./activity.js";
import { handleAttachmentPagesHttp } from "./attachment-pages.js";
import { handleAttachmentsHttp } from "./attachments.js";
import { handleDeleteResultsHttp } from "./delete-results.js";
import { handleImportJobsHttp } from "./import-jobs.js";
import { handleReleasesHttp } from "./releases.js";
import { readMultipartAttachmentUpload } from "./request-body.js";
import { type HttpRequest } from "./request.js";
import { handleResultExportsHttp } from "./result-exports.js";
import { handleRosterHttp } from "./roster.js";
import {
  activityCsvExportPattern,
  attachmentDetailPattern,
  attachmentFileDetailPattern,
  attachmentFileUploadPattern,
  attachmentListPattern,
  attachmentPagePdfPattern,
  attachmentPagesPdfPattern,
  deleteGroupResultsPattern,
  detailedResponsesPattern,
  groupResultsPattern,
  importJobCreatePattern,
  importJobCsvExportPattern,
  importJobDetailPattern,
  importJobListPattern,
  openRunsCsvExportPattern,
  participantRosterCsvExportPattern,
  participantRosterPattern,
  participantSessionCsvExportPattern,
  participantSessionDetailPattern,
  participantSessionListPattern,
  participantTestLogListPattern,
  type ResultExportMatch,
  reviewDetailPattern,
  reviewListPattern,
  studyMonitorBookletPattern,
  studyMonitorCsvExportPattern,
  studyMonitorGroupPattern,
  studyMonitorParticipantMatrixCsvExportPattern,
  studyMonitorParticipantMatrixPattern,
  studyMonitorParticipantPattern,
  studyMonitorRunCsvExportPattern,
  studyMonitorRunPattern,
  studyMonitorSummaryPattern,
  studyMonitorUnitPattern,
  workspaceOverviewCsvExportPattern,
  workspaceOverviewPattern
} from "./route-patterns.js";
import { handleSourcePackagesHttp } from "./source-packages.js";
import { handleStartImportHttp } from "./start-import.js";
import { handleStudyExportsHttp } from "./study-exports.js";
import { handleStudyMonitorHttp } from "./study-monitor.js";
import { handleSystemChecksHttp } from "./system-checks.js";
import { handleTenantsHttp } from "./tenants.js";
import { handleWorkspaceFilesHttp } from "./workspace-files.js";
import { handleWorkspaceOverviewHttp } from "./workspace-overview.js";
import { handleWorkspaceResultsHttp } from "./workspace-results.js";
import { handleWorkspaceReviewsHttp } from "./workspace-reviews.js";
import { type FirstSliceServices } from "@testcenter-rewrite-app/application";

type OperatorRequest = HttpRequest & { services: FirstSliceServices };

export async function handleWorkspaceRoutes(
  http: OperatorRequest, runtime: ApiRuntime, readRequestJsonBody: <T>() => Promise<T>,
  readSourcePackageRequestJsonBody: <T>() => Promise<T>
): Promise<boolean> {
  const { pathname } = http;
  if (await handleTenantsHttp({ ...http, readRequestJsonBody })) return true;

  const workspaceOverviewMatch = workspaceOverviewPattern.exec(pathname);
  const workspaceOverviewCsvExportMatch =
    workspaceOverviewCsvExportPattern.exec(pathname);
  const studyMonitorSummaryMatch = studyMonitorSummaryPattern.exec(pathname);
  const studyMonitorParticipantMatrixMatch =
    studyMonitorParticipantMatrixPattern.exec(pathname);
  const studyMonitorParticipantMatch =
    studyMonitorParticipantPattern.exec(pathname);
  const studyMonitorGroupMatch = studyMonitorGroupPattern.exec(pathname);
  const studyMonitorBookletMatch = studyMonitorBookletPattern.exec(pathname);
  const studyMonitorUnitMatch = studyMonitorUnitPattern.exec(pathname);
  const studyMonitorRunMatch = studyMonitorRunPattern.exec(pathname);

  if (await handleWorkspaceOverviewHttp({
      ...http,
      runtime,
      readRequestJsonBody,
      workspaceOverviewMatch,
      workspaceOverviewCsvExportMatch
    })) return true;

  if (await handleStudyMonitorHttp({
      ...http,
      studyMonitorSummaryMatch,
      studyMonitorParticipantMatrixMatch,
      studyMonitorParticipantMatch,
      studyMonitorGroupMatch,
      studyMonitorBookletMatch,
      studyMonitorUnitMatch,
      studyMonitorRunMatch
    })) return true;

  if (await handleActivityHttp(http)) return true;

  const attachmentListMatch = attachmentListPattern.exec(pathname);
  const attachmentPagesPdfMatch = attachmentPagesPdfPattern.exec(pathname);
  const attachmentDetailMatch = attachmentDetailPattern.exec(pathname);
  const attachmentPagePdfMatch = attachmentPagePdfPattern.exec(pathname);
  const attachmentFileUploadMatch =
    attachmentFileUploadPattern.exec(pathname);
  const attachmentFileDetailMatch =
    attachmentFileDetailPattern.exec(pathname);

  if (await handleAttachmentPagesHttp({ ...http, attachmentPagesPdfMatch, attachmentPagePdfMatch })) return true;

  if (await handleAttachmentsHttp({
      ...http,
      runtime,
      readSourcePackageRequestJsonBody,
      attachmentListMatch,
      attachmentDetailMatch,
      attachmentFileUploadMatch,
      attachmentFileDetailMatch,
      readMultipartAttachmentUpload
    })) return true;

  if (await handleWorkspaceFilesHttp({ ...http, runtime, readSourcePackageRequestJsonBody })) return true;

  if (await handleSourcePackagesHttp({ ...http, readRequestJsonBody, readSourcePackageRequestJsonBody })) return true;
  return false;
}

export async function handleResultRoutes(
  http: OperatorRequest, runtime: ApiRuntime, readRequestJsonBody: <T>() => Promise<T>,
  requestUserAgent: string | null, resultExport: ResultExportMatch
): Promise<boolean> {
  const { pathname } = http;
  const importJobCreateMatch = importJobCreatePattern.exec(pathname);
  const importJobListMatch = importJobListPattern.exec(pathname);
  const importJobDetailMatch = importJobDetailPattern.exec(pathname);
  const importJobCsvExportMatch = importJobCsvExportPattern.exec(pathname);
  const participantSessionListMatch = participantSessionListPattern.exec(pathname);
  const participantSessionDetailMatch =
    participantSessionDetailPattern.exec(pathname);
  const participantSessionCsvExportMatch =
    participantSessionCsvExportPattern.exec(pathname);
  const participantRosterMatch = participantRosterPattern.exec(pathname);
  const participantRosterCsvExportMatch =
    participantRosterCsvExportPattern.exec(pathname);
  const detailedResponsesMatch = detailedResponsesPattern.exec(pathname);
  const groupResultsMatch = groupResultsPattern.exec(pathname);
  const reviewListMatch = reviewListPattern.exec(pathname);
  const reviewDetailMatch = reviewDetailPattern.exec(pathname);
  const deleteGroupResultsMatch = deleteGroupResultsPattern.exec(pathname);
  const studyMonitorCsvExportMatch =
    studyMonitorCsvExportPattern.exec(pathname);
  const studyMonitorParticipantMatrixCsvExportMatch =
    studyMonitorParticipantMatrixCsvExportPattern.exec(pathname);
  const studyMonitorRunCsvExportMatch =
    studyMonitorRunCsvExportPattern.exec(pathname);
  const openRunsCsvExportMatch = openRunsCsvExportPattern.exec(pathname);
  const activityCsvExportMatch = activityCsvExportPattern.exec(pathname);
  const participantTestLogListMatch =
    participantTestLogListPattern.exec(pathname);

  if (await handleImportJobsHttp({
      ...http,
      importJobListMatch,
      importJobDetailMatch,
      importJobCsvExportMatch
    })) return true;

  if (await handleRosterHttp({
      ...http,
      readRequestJsonBody,
      participantSessionListMatch,
      participantSessionDetailMatch,
      participantSessionCsvExportMatch,
      participantRosterMatch
    })) return true;

  if (await handleWorkspaceResultsHttp({
      ...http,
      runtime,
      readRequestJsonBody,
      detailedResponsesMatch,
      groupResultsMatch,
      participantTestLogListMatch
    })) return true;

  if (await handleWorkspaceReviewsHttp({
      ...http,
      readRequestJsonBody,
      requestUserAgent,
      reviewListMatch,
      reviewDetailMatch
    })) return true;

  if (await handleDeleteResultsHttp({ ...http, deleteGroupResultsMatch })) return true;

  if (await handleStudyExportsHttp({
      ...http,
      participantRosterCsvExportMatch,
      studyMonitorCsvExportMatch,
      studyMonitorParticipantMatrixCsvExportMatch,
      studyMonitorRunCsvExportMatch,
      openRunsCsvExportMatch
    })) return true;

  if (await handleResultExportsHttp({ ...http, runtime, readRequestJsonBody, resultExport })) return true;

  if (await handleActivityExportHttp({ ...http, activityCsvExportMatch })) return true;

  if (await handleStartImportHttp({ ...http, readRequestJsonBody, importJobCreateMatch })) return true;

  if (await handleReleasesHttp({ ...http, readRequestJsonBody })) return true;

  if (await handleSystemChecksHttp({ ...http, runtime, readRequestJsonBody, resultExport })) return true;
  return false;
}
