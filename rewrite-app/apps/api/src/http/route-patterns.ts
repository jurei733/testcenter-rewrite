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

const responseCsvExportPattern = createRoutePattern(
  productionApiRoutes.workspace.exportResponseCsv
);

const originalResultArchiveExportPattern = createRoutePattern(
  productionApiRoutes.workspace.exportOriginalResultArchive
);

const logCsvExportPattern = createRoutePattern(
  productionApiRoutes.workspace.exportLogCsv
);

const reviewCsvExportPattern = createRoutePattern(
  productionApiRoutes.workspace.exportReviewCsv
);

export const resultExportRoutes = [
  ["responses.csv", responseCsvExportPattern, productionApiRoutes.workspace.exportResponseCsv],
  ["logs.csv", logCsvExportPattern, productionApiRoutes.workspace.exportLogCsv],
  ["reviews.csv", reviewCsvExportPattern, productionApiRoutes.workspace.exportReviewCsv],
  ["original-results.zip", originalResultArchiveExportPattern, productionApiRoutes.workspace.exportOriginalResultArchive]
] as const;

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

export const systemCheckReportCsvExportPattern = createRoutePattern(
  productionApiRoutes.workspace.exportSystemCheckReportsCsv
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
