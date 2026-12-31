import { productionApiRoutes } from "@testcenter-rewrite-app/contracts";
import { participantDebugStateRoute } from "@testcenter-rewrite-app/contracts/participant-debug";
import {
  participantCommandCompletionRoute,
  participantControllerContextRoute,
  participantControllerTimerInterruptionRoute,
  participantNativeCommandRoute
} from "@testcenter-rewrite-app/contracts/participant-native-command";
import {
  participantCommandExecutionRoute
} from "@testcenter-rewrite-app/contracts/participant-run-command";
import {
  participantStarterExitPreparationRoute
} from "@testcenter-rewrite-app/contracts/participant-starter-exit";

export const createRoutePattern = (template: string): RegExp =>
  new RegExp(
    `^${template
      .replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
      .replace(/:([A-Za-z0-9_]+)/g, "(?<$1>[^/]+)")}$`
  );

export const adminUserUpdatePattern = createRoutePattern(
  productionApiRoutes.admin.updateUser
);

export const adminUserResetPasswordPattern = createRoutePattern(
  productionApiRoutes.admin.resetPassword
);

export const adminUserAssignRolePattern = createRoutePattern(
  productionApiRoutes.admin.assignRole
);

export const adminUserRevokeRolePattern = createRoutePattern(
  productionApiRoutes.admin.revokeRole
);

export const adminSessionRevokePattern = createRoutePattern(
  productionApiRoutes.admin.revokeSession
);

export const workspaceCreatePattern = createRoutePattern(
  productionApiRoutes.workspace.createWorkspace
);

export const workspaceDirectoryCsvExportPattern = createRoutePattern(
  productionApiRoutes.workspace.exportWorkspacesCsv
);

export const workspaceActivityEventListPattern = createRoutePattern(
  productionApiRoutes.workspace.listWorkspaceActivityEvents
);

export const sourcePackageCreatePattern = createRoutePattern(
  productionApiRoutes.workspace.createSourcePackage
);

export const sourcePackageAssemblyPattern = createRoutePattern(
  productionApiRoutes.workspace.assembleSourcePackages
);

export const sourcePackageListPattern = createRoutePattern(
  productionApiRoutes.workspace.listSourcePackages
);

export const workspaceFileCatalogPattern = createRoutePattern(productionApiRoutes.workspace.getWorkspaceFileCatalog);

export const workspaceFileDownloadPattern = createRoutePattern(productionApiRoutes.workspace.downloadWorkspaceFile);

export const workspaceFileReplacementPattern = createRoutePattern(productionApiRoutes.workspace.replaceWorkspaceFile);

export const sourcePackageDetailPattern = createRoutePattern(
  productionApiRoutes.workspace.getSourcePackage
);

export const sourcePackageDownloadPattern = createRoutePattern(
  productionApiRoutes.workspace.downloadSourcePackage
);

export const sourcePackageDeletionReadinessPattern = createRoutePattern(
  productionApiRoutes.workspace.getSourcePackageDeletionReadiness
);

export const sourcePackageDeletePattern = createRoutePattern(
  productionApiRoutes.workspace.deleteSourcePackage
);

export const sourcePackageBatchDeletePattern = createRoutePattern(
  productionApiRoutes.workspace.deleteSourcePackages
);

export const sourcePackageReplacePattern = createRoutePattern(
  productionApiRoutes.workspace.replaceSourcePackage
);

export const sourcePackageCsvExportPattern = createRoutePattern(
  productionApiRoutes.workspace.exportSourcePackagesCsv
);

export const sourcePackageRetryImportPattern = createRoutePattern(
  productionApiRoutes.workspace.retrySourcePackageImport
);

// These workspace downloads accept GET (including normalized HEAD) and a
// read-only POST with an explicit selection. All other POSTs keep their own access policy.
export const resultExportRoutes = [
  ["responses", productionApiRoutes.workspace.exportResponseCsv],
  ["logs", productionApiRoutes.workspace.exportLogCsv],
  ["reviews", productionApiRoutes.workspace.exportReviewCsv],
  ["archive", productionApiRoutes.workspace.exportOriginalResultArchive],
  ["systemChecks", productionApiRoutes.workspace.exportSystemCheckReportsCsv]
] as const;

const resultExportsByFile = new Map(resultExportRoutes.map(([kind, template]) => {
  const fileName = template.slice(template.lastIndexOf("/") + 1);
  return [fileName, {kind, template, fileName, pattern: createRoutePattern(template)}] as const;
}));

if (resultExportsByFile.size !== resultExportRoutes.length) throw new Error("Duplicate result export file name.");

export function matchResultExport(method: string, pathname: string) {
  if ((method !== "GET" && method !== "POST") || !pathname.includes("/exports/")) return null;
  const route = resultExportsByFile.get(pathname.slice(pathname.lastIndexOf("/") + 1));
  const groups = route?.pattern.exec(pathname)?.groups;
  return route && groups ? {route, groups, posted: method === "POST"} : null;
}

export type ResultExportMatch = ReturnType<typeof matchResultExport>;

export const originalGroupResultsPattern = createRoutePattern(productionApiRoutes.workspace.listOriginalGroupResults);

export const originalTestSessionsPattern = createRoutePattern(productionApiRoutes.workspace.listOriginalTestSessions);

export const contentReleaseListPattern = createRoutePattern(
  productionApiRoutes.workspace.listContentReleases
);

export const contentReleaseCsvExportPattern = createRoutePattern(
  productionApiRoutes.workspace.exportContentReleasesCsv
);

export const contentReleaseDetailPattern = createRoutePattern(
  productionApiRoutes.workspace.getContentRelease
);

export const contentReleaseActivationReadinessPattern = createRoutePattern(
  productionApiRoutes.workspace.getContentReleaseActivationReadiness
);

export const contentReleaseActivatePattern = createRoutePattern(
  productionApiRoutes.workspace.activateContentRelease
);

export const systemCheckListPattern = createRoutePattern(
  productionApiRoutes.workspace.listSystemChecks
);

export const systemCheckDetailPattern = createRoutePattern(
  productionApiRoutes.workspace.getSystemCheck
);

export const systemCheckReportSavePattern = createRoutePattern(
  productionApiRoutes.workspace.saveSystemCheckReport
);

export const systemCheckReportListPattern = createRoutePattern(
  productionApiRoutes.workspace.listSystemCheckReports
);

export const systemCheckReportStatisticsPattern = createRoutePattern(
  productionApiRoutes.workspace.getSystemCheckReportStatistics
);

export const systemCheckReportImportPattern = createRoutePattern(
  productionApiRoutes.workspace.importSystemCheckReport
);

export const systemCheckReportJsonExportPattern = createRoutePattern(
  productionApiRoutes.workspace.exportSystemCheckReportsJson
);

export const systemCheckReportExportPattern = createRoutePattern(
  productionApiRoutes.workspace.exportSystemCheckReports
);

export const runtimeStatePattern = createRoutePattern(
  productionApiRoutes.participant.getRuntimeState
);

export const participantDebugStatePattern = createRoutePattern(participantDebugStateRoute);

export const participantNativeCommandPattern = createRoutePattern(participantNativeCommandRoute);

export const participantCommandCompletionPattern = createRoutePattern(participantCommandCompletionRoute);

export const participantControllerContextPattern = createRoutePattern(participantControllerContextRoute);

export const participantControllerTimerInterruptionPattern = createRoutePattern(participantControllerTimerInterruptionRoute);

export const participantEventStreamPattern = createRoutePattern(
  productionApiRoutes.participant.eventStream
);

export const participantEventAcknowledgementPattern = createRoutePattern(
  productionApiRoutes.participant.acknowledgeEventStream
);

export const participantRunCommandsPattern = createRoutePattern(productionApiRoutes.participant.listPendingCommands);

export const participantRunCommandAcknowledgementPattern = createRoutePattern(productionApiRoutes.participant.acknowledgeCommand);

export const participantRunCommandApplicationPattern = createRoutePattern(participantCommandExecutionRoute);

export const participantResourcePattern =
  /^\/api\/v1\/participant\/sessions\/(?<participantSessionId>[^/]+)\/resources\/(?<resourcePath>.+)$/;

export const saveProgressPattern = createRoutePattern(
  productionApiRoutes.participant.saveProgress
);

export const saveTestLogsPattern = createRoutePattern(
  productionApiRoutes.participant.saveTestLogs
);

export const selectAdaptiveStatePattern = createRoutePattern(
  productionApiRoutes.participant.selectAdaptiveState
);

export const participantReviewListPattern = createRoutePattern(
  productionApiRoutes.participant.listReviews
);

export const participantReviewCsvExportPattern = createRoutePattern(
  productionApiRoutes.participant.exportReviewsCsv
);

export const participantReviewExportPattern = createRoutePattern(
  productionApiRoutes.participant.exportReviews
);

export const participantReviewDetailPattern = createRoutePattern(
  productionApiRoutes.participant.updateReview
);

export const unlockTestletPattern = createRoutePattern(
  productionApiRoutes.participant.unlockTestlet
);

export const resumeSessionPattern = createRoutePattern(
  productionApiRoutes.participant.resumeSession
);

export const resumeRunPattern = createRoutePattern(
  productionApiRoutes.participant.resumeRun
);

export const prepareStarterExitPattern = createRoutePattern(participantStarterExitPreparationRoute);

export const returnToStarterPattern = createRoutePattern(
  productionApiRoutes.participant.returnToStarter
);

export const completeRunPattern = createRoutePattern(
  productionApiRoutes.participant.completeRun
);

export const participantSignOutPattern = createRoutePattern(productionApiRoutes.participant.signOut);

export const monitorEventStreamPattern = createRoutePattern(
  productionApiRoutes.monitor.eventStream
);

export const monitorRunCommandPattern = createRoutePattern(
  productionApiRoutes.monitor.issueRunCommand
);

export const monitorRunCommandsPattern = createRoutePattern(
  productionApiRoutes.monitor.issueRunCommands
);

export const workspaceOverviewPattern = createRoutePattern(
  productionApiRoutes.workspace.getWorkspaceOverview
);

export const workspaceOverviewCsvExportPattern = createRoutePattern(
  productionApiRoutes.workspace.exportWorkspaceOverviewCsv
);

export const studyMonitorSummaryPattern = createRoutePattern(
  productionApiRoutes.workspace.getStudyMonitorSummary
);

export const studyMonitorParticipantMatrixPattern = createRoutePattern(
  productionApiRoutes.workspace.getStudyMonitorParticipantMatrix
);

export const studyMonitorParticipantPattern = createRoutePattern(
  productionApiRoutes.workspace.getStudyMonitorParticipant
);

export const studyMonitorGroupPattern = createRoutePattern(
  productionApiRoutes.workspace.getStudyMonitorGroup
);

export const studyMonitorBookletPattern = createRoutePattern(
  productionApiRoutes.workspace.getStudyMonitorBooklet
);

export const studyMonitorUnitPattern = createRoutePattern(
  productionApiRoutes.workspace.getStudyMonitorUnit
);

export const studyMonitorRunPattern = createRoutePattern(
  productionApiRoutes.workspace.getStudyMonitorRun
);

export const attachmentListPattern = createRoutePattern(
  productionApiRoutes.workspace.listAttachments
);

export const attachmentPagesPdfPattern = createRoutePattern(
  productionApiRoutes.workspace.downloadAttachmentPagesPdf
);

export const attachmentDetailPattern = createRoutePattern(
  productionApiRoutes.workspace.getAttachment
);

export const attachmentPagePdfPattern = createRoutePattern(
  productionApiRoutes.workspace.downloadAttachmentPagePdf
);

export const attachmentFileUploadPattern = createRoutePattern(
  productionApiRoutes.workspace.uploadAttachmentFile
);

export const attachmentFileDetailPattern = createRoutePattern(
  productionApiRoutes.workspace.getAttachmentFile
);

export const importJobCreatePattern = createRoutePattern(
  productionApiRoutes.workspace.createImportJob
);

export const importJobListPattern = createRoutePattern(
  productionApiRoutes.workspace.listImportJobs
);

export const importJobCsvExportPattern = createRoutePattern(
  productionApiRoutes.workspace.exportImportJobsCsv
);

export const participantSessionListPattern = createRoutePattern(
  productionApiRoutes.workspace.listParticipantSessions
);

export const participantSessionCsvExportPattern = createRoutePattern(
  productionApiRoutes.workspace.exportParticipantSessionsCsv
);

export const participantSessionDetailPattern = createRoutePattern(
  productionApiRoutes.workspace.getParticipantSession
);

export const participantRosterPattern = createRoutePattern(
  productionApiRoutes.workspace.listParticipantRoster
);

export const participantRosterCsvExportPattern = createRoutePattern(
  productionApiRoutes.workspace.exportParticipantRosterCsv
);

export const studyMonitorCsvExportPattern = createRoutePattern(
  productionApiRoutes.workspace.exportStudyMonitorCsv
);

export const studyMonitorParticipantMatrixCsvExportPattern = createRoutePattern(
  productionApiRoutes.workspace.exportStudyMonitorParticipantMatrixCsv
);

export const studyMonitorRunCsvExportPattern = createRoutePattern(
  productionApiRoutes.workspace.exportStudyMonitorRunCsv
);

export const openRunsCsvExportPattern = createRoutePattern(
  productionApiRoutes.workspace.exportOpenRunsCsv
);

export const activityCsvExportPattern = createRoutePattern(
  productionApiRoutes.workspace.exportActivityCsv
);

export const participantTestLogListPattern = createRoutePattern(
  productionApiRoutes.workspace.listParticipantTestLogs
);

export const detailedResponsesPattern = createRoutePattern(
  productionApiRoutes.workspace.listDetailedResponses
);

export const groupResultsPattern = createRoutePattern(
  productionApiRoutes.workspace.listGroupResults
);

export const reviewListPattern = createRoutePattern(
  productionApiRoutes.workspace.listReviews
);

export const reviewDetailPattern = createRoutePattern(
  productionApiRoutes.workspace.updateReview
);

export const deleteGroupResultsPattern = createRoutePattern(
  productionApiRoutes.workspace.deleteGroupResults
);

export const importJobDetailPattern = createRoutePattern(
  productionApiRoutes.workspace.getImportJob
);

export const systemCheckSpeedTestDownloadPattern = createRoutePattern(
  productionApiRoutes.system.downloadSpeedTestPackage
);

export const currentRunStatePattern = createRoutePattern(
  productionApiRoutes.participant.getCurrentRunState
);

export const monitorOpenRunsPattern = createRoutePattern(
  productionApiRoutes.monitor.openRuns
);
