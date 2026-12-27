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
import { originalAdminRouteLabel } from "../original-admin-http.js";
import { originalAssetRouteLabel } from "../original-asset-http.js";
import { originalAttachmentRouteLabel } from "../original-attachment-http.js";
import { originalMonitorRouteLabel } from "../original-monitor-http.js";
import { originalReviewRouteLabel } from "../original-review-http.js";
import { originalSessionRoutes } from "../original-session-http.js";
import { originalSystemCheckRouteLabel } from "../original-system-check-http.js";
import { originalSystemReadPath } from "../original-system-config.js";
import { originalTestRouteLabel } from "../original-test-http.js";
import { originalWorkspaceRouteLabel } from "../original-workspace-http.js";
import { isParticipantEntryPath, isSystemCheckEntryPath } from "./entry-paths.js";
import {
  activityCsvExportPattern,
  adminSessionRevokePattern,
  adminUserAssignRolePattern,
  adminUserResetPasswordPattern,
  adminUserRevokeRolePattern,
  adminUserUpdatePattern,
  attachmentDetailPattern,
  attachmentFileDetailPattern,
  attachmentFileUploadPattern,
  attachmentListPattern,
  attachmentPagePdfPattern,
  attachmentPagesPdfPattern,
  completeRunPattern,
  contentReleaseActivatePattern,
  contentReleaseActivationReadinessPattern,
  contentReleaseCsvExportPattern,
  contentReleaseDetailPattern,
  contentReleaseListPattern,
  currentRunStatePattern,
  deleteGroupResultsPattern,
  detailedResponsesPattern,
  groupResultsPattern,
  importJobCreatePattern,
  importJobCsvExportPattern,
  importJobDetailPattern,
  importJobListPattern,
  monitorEventStreamPattern,
  monitorOpenRunsPattern,
  monitorRunCommandPattern,
  monitorRunCommandsPattern,
  openRunsCsvExportPattern,
  originalGroupResultsPattern,
  originalTestSessionsPattern,
  participantCommandCompletionPattern,
  participantControllerContextPattern,
  participantControllerTimerInterruptionPattern,
  participantDebugStatePattern,
  participantEventAcknowledgementPattern,
  participantEventStreamPattern,
  participantNativeCommandPattern,
  participantResourcePattern,
  participantReviewCsvExportPattern,
  participantReviewDetailPattern,
  participantReviewExportPattern,
  participantReviewListPattern,
  participantRosterCsvExportPattern,
  participantRosterPattern,
  participantRunCommandAcknowledgementPattern,
  participantRunCommandApplicationPattern,
  participantRunCommandsPattern,
  participantSessionCsvExportPattern,
  participantSessionDetailPattern,
  participantSessionListPattern,
  participantSignOutPattern,
  participantTestLogListPattern,
  prepareStarterExitPattern,
  resultExportRoutes,
  resumeRunPattern,
  resumeSessionPattern,
  returnToStarterPattern,
  reviewDetailPattern,
  reviewListPattern,
  runtimeStatePattern,
  saveProgressPattern,
  saveTestLogsPattern,
  selectAdaptiveStatePattern,
  sourcePackageAssemblyPattern,
  sourcePackageBatchDeletePattern,
  sourcePackageCreatePattern,
  sourcePackageCsvExportPattern,
  sourcePackageDeletePattern,
  sourcePackageDeletionReadinessPattern,
  sourcePackageDetailPattern,
  sourcePackageDownloadPattern,
  sourcePackageListPattern,
  sourcePackageReplacePattern,
  sourcePackageRetryImportPattern,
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
  systemCheckDetailPattern,
  systemCheckListPattern,
  systemCheckReportCsvExportPattern,
  systemCheckReportExportPattern,
  systemCheckReportImportPattern,
  systemCheckReportJsonExportPattern,
  systemCheckReportListPattern,
  systemCheckReportSavePattern,
  systemCheckReportStatisticsPattern,
  systemCheckSpeedTestDownloadPattern,
  unlockTestletPattern,
  workspaceActivityEventListPattern,
  workspaceCreatePattern,
  workspaceDirectoryCsvExportPattern,
  workspaceFileCatalogPattern,
  workspaceFileDownloadPattern,
  workspaceFileReplacementPattern,
  workspaceOverviewCsvExportPattern,
  workspaceOverviewPattern
} from "./route-patterns.js";

export const resolveMetricsRouteLabel = (method: string, pathname: string): string => {
  if (method === "GET" && (pathname === "/" || pathname === "/app")) {
    return "GET /app";
  }

  if (method === "GET" && pathname.startsWith("/app/")) {
    return "GET /app/*";
  }

  if (method === "GET" && isParticipantEntryPath(pathname)) {
    return "GET /participant";
  }

  if (method === "GET" && isSystemCheckEntryPath(pathname)) {
    return "GET /system-check";
  }

  const assetLabel=originalAssetRouteLabel(method,pathname);if(assetLabel)return assetLabel;
  const systemCheckLabel=originalSystemCheckRouteLabel(method,pathname);if(systemCheckLabel)return systemCheckLabel;
  const attachmentLabel=originalAttachmentRouteLabel(method,pathname);if(attachmentLabel)return attachmentLabel;
  const adminLabel=originalAdminRouteLabel(method,pathname);if(adminLabel)return adminLabel;
  const workspaceLabel=originalWorkspaceRouteLabel(method,pathname);if(workspaceLabel)return workspaceLabel;
  const monitorLabel=originalMonitorRouteLabel(method,pathname);if(monitorLabel)return monitorLabel;
  const reviewLabel=originalReviewRouteLabel(method,pathname);if(reviewLabel)return reviewLabel;
  const originalLabel=originalTestRouteLabel(method,pathname);if(originalLabel)return originalLabel;
  if (originalSessionRoutes.get(pathname)?.includes(method)) return `${method} ${pathname}`;

  if (method === "GET" && pathname === "/healthz") {
    return "GET /healthz";
  }

  if (method === "GET" && pathname === "/readyz") {
    return "GET /readyz";
  }

  if (method === "GET" && pathname === "/metrics") {
    return "GET /metrics";
  }

  if (method === "GET" && pathname === "/metrics/prometheus") {
    return "GET /metrics/prometheus";
  }

  if (method === "GET" && pathname === productionApiRoutes.system.getRuntimeDiagnostics) {
    return `GET ${productionApiRoutes.system.getRuntimeDiagnostics}`;
  }

  if (method === "GET" && pathname === productionApiRoutes.system.getRuntimeConfig) {
    return `GET ${productionApiRoutes.system.getRuntimeConfig}`;
  }

  if (
    method === "POST" &&
    pathname === productionApiRoutes.system.createProofOfWorkChallenge
  ) {
    return `POST ${productionApiRoutes.system.createProofOfWorkChallenge}`;
  }

  if ((method === "GET" || method === "HEAD") && (pathname === productionApiRoutes.system.getTime || pathname === "/system/time")) {
    return `GET ${productionApiRoutes.system.getTime}`;
  }

  const systemRead = originalSystemReadPath(pathname);
  if (systemRead) {
    return `${method} ${systemRead}`;
  }

  if (
    method === "GET" &&
    pathname === productionApiRoutes.system.getBugReportConfig
  ) {
    return `GET ${productionApiRoutes.system.getBugReportConfig}`;
  }

  if (
    method === "POST" &&
    pathname === productionApiRoutes.system.submitBugReport
  ) {
    return `POST ${productionApiRoutes.system.submitBugReport}`;
  }

  if (
    method === "GET" &&
    pathname === productionApiRoutes.system.getApplicationSettings
  ) {
    return `GET ${productionApiRoutes.system.getApplicationSettings}`;
  }

  if (
    method === "GET" &&
    pathname === productionApiRoutes.system.getApplicationAsset
  ) {
    return `GET ${productionApiRoutes.system.getApplicationAsset}`;
  }

  if (
    method === "GET" &&
    (pathname === productionApiRoutes.system.getSystemCheckAccess ||
      pathname === productionApiRoutes.system.listSystemCheckChoices)
  ) {
    return `GET ${pathname}`;
  }

  if ((method === "GET" || method === "HEAD") && systemCheckSpeedTestDownloadPattern.test(pathname)) {
    return `GET ${productionApiRoutes.system.downloadSpeedTestPackage}`;
  }

  if (
    method === "POST" &&
    pathname === productionApiRoutes.system.uploadSpeedTestPackage
  ) {
    return `POST ${productionApiRoutes.system.uploadSpeedTestPackage}`;
  }

  if (method === "GET" && pathname === "/manifest") {
    return "GET /manifest";
  }

  if (method === "POST" && pathname === productionApiRoutes.admin.bootstrap) {
    return `POST ${productionApiRoutes.admin.bootstrap}`;
  }

  if (method === "POST" && pathname === productionApiRoutes.admin.signIn) {
    return `POST ${productionApiRoutes.admin.signIn}`;
  }

  if (method === "GET" && pathname === productionApiRoutes.admin.currentSession) {
    return `GET ${productionApiRoutes.admin.currentSession}`;
  }

  if (method === "GET" && pathname === productionApiRoutes.admin.listSessions) {
    return `GET ${productionApiRoutes.admin.listSessions}`;
  }

  if (
    method === "GET" &&
    pathname === productionApiRoutes.admin.exportSessionsCsv
  ) {
    return `GET ${productionApiRoutes.admin.exportSessionsCsv}`;
  }

  if (
    method === "POST" &&
    pathname === productionApiRoutes.admin.revokeSessions
  ) {
    return `POST ${productionApiRoutes.admin.revokeSessions}`;
  }

  if (method === "DELETE" && adminSessionRevokePattern.test(pathname)) {
    return `DELETE ${productionApiRoutes.admin.revokeSession}`;
  }

  if (method === "POST" && pathname === productionApiRoutes.admin.signOut) {
    return `POST ${productionApiRoutes.admin.signOut}`;
  }

  if (
    method === "POST" &&
    pathname === productionApiRoutes.admin.changeOwnPassword
  ) {
    return `POST ${productionApiRoutes.admin.changeOwnPassword}`;
  }

  if (method === "GET" && pathname === productionApiRoutes.admin.listAuditEvents) {
    return `GET ${productionApiRoutes.admin.listAuditEvents}`;
  }

  if (
    method === "GET" &&
    pathname === productionApiRoutes.admin.exportAuditEventsCsv
  ) {
    return `GET ${productionApiRoutes.admin.exportAuditEventsCsv}`;
  }

  if (
    method === "PATCH" &&
    pathname === productionApiRoutes.admin.updateApplicationSettings
  ) {
    return `PATCH ${productionApiRoutes.admin.updateApplicationSettings}`;
  }
  if (method === "PATCH" && pathname === productionApiRoutes.admin.patchOriginalApplicationSettings) {
    return `PATCH ${productionApiRoutes.admin.patchOriginalApplicationSettings}`;
  }

  if (
    ["GET", "POST", "DELETE"].includes(method) &&
    pathname === productionApiRoutes.admin.applicationAssets
  ) {
    return `${method} ${productionApiRoutes.admin.applicationAssets}`;
  }

  if (method === "GET" && pathname === productionApiRoutes.platform.listTenants) {
    return `GET ${productionApiRoutes.platform.listTenants}`;
  }

  if (
    method === "GET" &&
    pathname === productionApiRoutes.platform.exportTenantsCsv
  ) {
    return `GET ${productionApiRoutes.platform.exportTenantsCsv}`;
  }

  if (method === "GET" && pathname === productionApiRoutes.admin.listUsers) {
    return `GET ${productionApiRoutes.admin.listUsers}`;
  }

  if (method === "GET" && pathname === productionApiRoutes.admin.exportUsersCsv) {
    return `GET ${productionApiRoutes.admin.exportUsersCsv}`;
  }

  if (method === "POST" && pathname === productionApiRoutes.admin.createUser) {
    return `POST ${productionApiRoutes.admin.createUser}`;
  }

  if (method === "PATCH" && adminUserUpdatePattern.test(pathname)) {
    return `PATCH ${productionApiRoutes.admin.updateUser}`;
  }

  if (method === "DELETE" && adminUserUpdatePattern.test(pathname)) {
    return `DELETE ${productionApiRoutes.admin.deleteUser}`;
  }

  if (method === "POST" && adminUserResetPasswordPattern.test(pathname)) {
    return `POST ${productionApiRoutes.admin.resetPassword}`;
  }

  if (method === "POST" && adminUserAssignRolePattern.test(pathname)) {
    return `POST ${productionApiRoutes.admin.assignRole}`;
  }

  if (method === "DELETE" && adminUserRevokeRolePattern.test(pathname)) {
    return `DELETE ${productionApiRoutes.admin.revokeRole}`;
  }

  const routeChecks: Array<[string, RegExp, string]> = [
    ["POST", workspaceCreatePattern, productionApiRoutes.workspace.createWorkspace],
    ["GET", workspaceCreatePattern, productionApiRoutes.workspace.listWorkspaces],
    [
      "GET",
      workspaceDirectoryCsvExportPattern,
      productionApiRoutes.workspace.exportWorkspacesCsv
    ],
    ["GET", workspaceOverviewPattern, productionApiRoutes.workspace.getWorkspaceOverview],
    ["PATCH", workspaceOverviewPattern, productionApiRoutes.workspace.updateWorkspace],
    ["DELETE", workspaceOverviewPattern, productionApiRoutes.workspace.deleteWorkspace],
    [
      "GET",
      workspaceOverviewCsvExportPattern,
      productionApiRoutes.workspace.exportWorkspaceOverviewCsv
    ],
    [
      "GET",
      studyMonitorSummaryPattern,
      productionApiRoutes.workspace.getStudyMonitorSummary
    ],
    [
      "GET",
      studyMonitorParticipantMatrixPattern,
      productionApiRoutes.workspace.getStudyMonitorParticipantMatrix
    ],
    [
      "GET",
      studyMonitorParticipantPattern,
      productionApiRoutes.workspace.getStudyMonitorParticipant
    ],
    [
      "GET",
      studyMonitorGroupPattern,
      productionApiRoutes.workspace.getStudyMonitorGroup
    ],
    [
      "GET",
      studyMonitorBookletPattern,
      productionApiRoutes.workspace.getStudyMonitorBooklet
    ],
    [
      "GET",
      studyMonitorUnitPattern,
      productionApiRoutes.workspace.getStudyMonitorUnit
    ],
    [
      "GET",
      studyMonitorRunPattern,
      productionApiRoutes.workspace.getStudyMonitorRun
    ],
    [
      "GET",
      workspaceActivityEventListPattern,
      productionApiRoutes.workspace.listWorkspaceActivityEvents
    ],
    ["GET", attachmentListPattern, productionApiRoutes.workspace.listAttachments],
    ["GET", attachmentPagesPdfPattern, productionApiRoutes.workspace.downloadAttachmentPagesPdf],
    ["GET", attachmentDetailPattern, productionApiRoutes.workspace.getAttachment],
    ["GET", attachmentPagePdfPattern, productionApiRoutes.workspace.downloadAttachmentPagePdf],
    ["POST", attachmentFileUploadPattern, productionApiRoutes.workspace.uploadAttachmentFile],
    ["GET", attachmentFileDetailPattern, productionApiRoutes.workspace.getAttachmentFile],
    ["DELETE", attachmentFileDetailPattern, productionApiRoutes.workspace.deleteAttachmentFile],
    ["POST", sourcePackageCreatePattern, productionApiRoutes.workspace.createSourcePackage],
    [
      "POST",
      sourcePackageAssemblyPattern,
      productionApiRoutes.workspace.assembleSourcePackages
    ],
    ["GET", sourcePackageListPattern, productionApiRoutes.workspace.listSourcePackages],
    ["GET", workspaceFileCatalogPattern, productionApiRoutes.workspace.getWorkspaceFileCatalog],
    ["POST", workspaceFileCatalogPattern, productionApiRoutes.workspace.uploadWorkspaceFile],
    ["GET", workspaceFileDownloadPattern, productionApiRoutes.workspace.downloadWorkspaceFile],
    ["POST", workspaceFileReplacementPattern, productionApiRoutes.workspace.replaceWorkspaceFile],
    ["GET", sourcePackageDetailPattern, productionApiRoutes.workspace.getSourcePackage],
    [
      "GET",
      sourcePackageDownloadPattern,
      productionApiRoutes.workspace.downloadSourcePackage
    ],
    [
      "GET",
      sourcePackageDeletionReadinessPattern,
      productionApiRoutes.workspace.getSourcePackageDeletionReadiness
    ],
    [
      "DELETE",
      sourcePackageDeletePattern,
      productionApiRoutes.workspace.deleteSourcePackage
    ],
    [
      "POST",
      sourcePackageBatchDeletePattern,
      productionApiRoutes.workspace.deleteSourcePackages
    ],
    [
      "POST",
      sourcePackageReplacePattern,
      productionApiRoutes.workspace.replaceSourcePackage
    ],
    [
      "GET",
      sourcePackageCsvExportPattern,
      productionApiRoutes.workspace.exportSourcePackagesCsv
    ],
    [
      "POST",
      sourcePackageRetryImportPattern,
      productionApiRoutes.workspace.retrySourcePackageImport
    ],
    ["POST", importJobCreatePattern, productionApiRoutes.workspace.createImportJob],
    ["GET", importJobListPattern, productionApiRoutes.workspace.listImportJobs],
    ["GET", importJobDetailPattern, productionApiRoutes.workspace.getImportJob],
    [
      "GET",
      importJobCsvExportPattern,
      productionApiRoutes.workspace.exportImportJobsCsv
    ],
    [
      "GET",
      participantSessionListPattern,
      productionApiRoutes.workspace.listParticipantSessions
    ],
    [
      "GET",
      participantSessionCsvExportPattern,
      productionApiRoutes.workspace.exportParticipantSessionsCsv
    ],
    [
      "GET",
      participantSessionDetailPattern,
      productionApiRoutes.workspace.getParticipantSession
    ],
    [
      "GET",
      participantRosterPattern,
      productionApiRoutes.workspace.listParticipantRoster
    ],
    [
      "POST",
      participantRosterPattern,
      productionApiRoutes.workspace.importParticipantRoster
    ],
    [
      "GET",
      participantRosterCsvExportPattern,
      productionApiRoutes.workspace.exportParticipantRosterCsv
    ],
    [
      "GET",
      detailedResponsesPattern,
      productionApiRoutes.workspace.listDetailedResponses
    ],
    [
      "GET",
      groupResultsPattern,
      productionApiRoutes.workspace.listGroupResults
    ],
    ["GET", originalGroupResultsPattern, productionApiRoutes.workspace.listOriginalGroupResults],
    ["GET", originalTestSessionsPattern, productionApiRoutes.workspace.listOriginalTestSessions],
    ["DELETE", originalTestSessionsPattern, productionApiRoutes.workspace.deleteOriginalTestSessions],
    ["DELETE", originalGroupResultsPattern, productionApiRoutes.workspace.deleteOriginalGroupResults],
    [
      "DELETE",
      groupResultsPattern,
      productionApiRoutes.workspace.deleteGroupResultsBulk
    ],
    [
      "GET",
      reviewListPattern,
      productionApiRoutes.workspace.listReviews
    ],
    [
      "POST",
      reviewListPattern,
      productionApiRoutes.workspace.createReview
    ],
    [
      "PATCH",
      reviewDetailPattern,
      productionApiRoutes.workspace.updateReview
    ],
    [
      "DELETE",
      reviewDetailPattern,
      productionApiRoutes.workspace.deleteReview
    ],
    [
      "DELETE",
      deleteGroupResultsPattern,
      productionApiRoutes.workspace.deleteGroupResults
    ],
    [
      "GET",
      studyMonitorCsvExportPattern,
      productionApiRoutes.workspace.exportStudyMonitorCsv
    ],
    [
      "GET",
      studyMonitorParticipantMatrixCsvExportPattern,
      productionApiRoutes.workspace.exportStudyMonitorParticipantMatrixCsv
    ],
    [
      "GET",
      studyMonitorRunCsvExportPattern,
      productionApiRoutes.workspace.exportStudyMonitorRunCsv
    ],
    [
      "GET",
      openRunsCsvExportPattern,
      productionApiRoutes.workspace.exportOpenRunsCsv
    ],
    ...resultExportRoutes.flatMap(([, pattern, template]): [string, RegExp, string][] => [
      ["GET", pattern, template], ["POST", pattern, template]
    ]),
    [
      "GET",
      activityCsvExportPattern,
      productionApiRoutes.workspace.exportActivityCsv
    ],
    [
      "GET",
      participantTestLogListPattern,
      productionApiRoutes.workspace.listParticipantTestLogs
    ],
    [
      "GET",
      contentReleaseListPattern,
      productionApiRoutes.workspace.listContentReleases
    ],
    [
      "GET",
      contentReleaseCsvExportPattern,
      productionApiRoutes.workspace.exportContentReleasesCsv
    ],
    [
      "GET",
      contentReleaseDetailPattern,
      productionApiRoutes.workspace.getContentRelease
    ],
    [
      "GET",
      contentReleaseActivationReadinessPattern,
      productionApiRoutes.workspace.getContentReleaseActivationReadiness
    ],
    [
      "POST",
      contentReleaseActivatePattern,
      productionApiRoutes.workspace.activateContentRelease
    ],
    ["GET", systemCheckListPattern, productionApiRoutes.workspace.listSystemChecks],
    ["GET", systemCheckDetailPattern, productionApiRoutes.workspace.getSystemCheck],
    [
      "POST",
      systemCheckReportSavePattern,
      productionApiRoutes.workspace.saveSystemCheckReport
    ],
    [
      "GET",
      systemCheckReportListPattern,
      productionApiRoutes.workspace.listSystemCheckReports
    ],
    [
      "GET",
      systemCheckReportStatisticsPattern,
      productionApiRoutes.workspace.getSystemCheckReportStatistics
    ],
    [
      "DELETE",
      systemCheckReportListPattern,
      productionApiRoutes.workspace.deleteSystemCheckReports
    ],
    [
      "POST",
      systemCheckReportImportPattern,
      productionApiRoutes.workspace.importSystemCheckReport
    ],
    [
      "GET",
      systemCheckReportCsvExportPattern,
      productionApiRoutes.workspace.exportSystemCheckReportsCsv
    ],
    [
      "POST",
      systemCheckReportCsvExportPattern,
      productionApiRoutes.workspace.exportSystemCheckReportsCsv
    ],
    [
      "GET",
      systemCheckReportJsonExportPattern,
      productionApiRoutes.workspace.exportSystemCheckReportsJson
    ],
    ["GET", systemCheckReportExportPattern, productionApiRoutes.workspace.exportSystemCheckReports],
    ["GET", runtimeStatePattern, productionApiRoutes.participant.getRuntimeState],
    ["GET", currentRunStatePattern, productionApiRoutes.participant.getCurrentRunState],
    ["GET", participantControllerContextPattern, participantControllerContextRoute],
    ["GET", participantDebugStatePattern, participantDebugStateRoute],
    ["POST", participantDebugStatePattern, participantDebugStateRoute],
    ["GET", participantEventStreamPattern, productionApiRoutes.participant.eventStream],
    ["POST", participantEventAcknowledgementPattern, productionApiRoutes.participant.acknowledgeEventStream],
    ["GET", participantRunCommandsPattern, productionApiRoutes.participant.listPendingCommands],
    ["PATCH", participantRunCommandAcknowledgementPattern, productionApiRoutes.participant.acknowledgeCommand],
    ["POST", participantRunCommandApplicationPattern, participantCommandExecutionRoute],
    ["POST", participantNativeCommandPattern, participantNativeCommandRoute],
    ["POST", participantCommandCompletionPattern, participantCommandCompletionRoute],
    ["POST", participantControllerTimerInterruptionPattern, participantControllerTimerInterruptionRoute],
    ["GET", participantResourcePattern, productionApiRoutes.participant.getResource],
    ["OPTIONS", participantResourcePattern, productionApiRoutes.participant.getResource],
    ["POST", saveProgressPattern, productionApiRoutes.participant.saveProgress],
    ["POST", saveTestLogsPattern, productionApiRoutes.participant.saveTestLogs],
    [
      "POST",
      selectAdaptiveStatePattern,
      productionApiRoutes.participant.selectAdaptiveState
    ],
    ["GET", participantReviewListPattern, productionApiRoutes.participant.listReviews],
    [
      "GET",
      participantReviewCsvExportPattern,
      productionApiRoutes.participant.exportReviewsCsv
    ],
    ["GET", participantReviewExportPattern, productionApiRoutes.participant.exportReviews],
    ["POST", participantReviewListPattern, productionApiRoutes.participant.createReview],
    ["PATCH", participantReviewDetailPattern, productionApiRoutes.participant.updateReview],
    ["DELETE", participantReviewDetailPattern, productionApiRoutes.participant.deleteReview],
    ["POST", unlockTestletPattern, productionApiRoutes.participant.unlockTestlet],
    ["POST", resumeSessionPattern, productionApiRoutes.participant.resumeSession],
    ["DELETE", participantSignOutPattern, productionApiRoutes.participant.signOut],
    ["POST", resumeRunPattern, productionApiRoutes.participant.resumeRun],
    [
      "POST",
      returnToStarterPattern,
      productionApiRoutes.participant.returnToStarter
    ],
    ["POST", prepareStarterExitPattern, participantStarterExitPreparationRoute],
    ["POST", completeRunPattern, productionApiRoutes.participant.completeRun],
    ["GET", monitorOpenRunsPattern, productionApiRoutes.monitor.openRuns],
    ["GET", monitorEventStreamPattern, productionApiRoutes.monitor.eventStream],
    ["POST", monitorRunCommandsPattern, productionApiRoutes.monitor.issueRunCommands],
    ["POST", monitorRunCommandPattern, productionApiRoutes.monitor.issueRunCommand]
  ];

  for (const [expectedMethod, pattern, template] of routeChecks) {
    if (method === expectedMethod && pattern.test(pathname)) {
      return `${method} ${template}`;
    }
  }

  if (method === "POST" && pathname === productionApiRoutes.platform.createTenant) {
    return `POST ${productionApiRoutes.platform.createTenant}`;
  }

  if (method === "POST" && pathname === productionApiRoutes.participant.signIn) {
    return `POST ${productionApiRoutes.participant.signIn}`;
  }

  if (method === "POST" && pathname === productionApiRoutes.participant.launch) {
    return `POST ${productionApiRoutes.participant.launch}`;
  }

  return `${method} <unmatched>`;
};
