import { type ApiRuntime } from "../api-runtime.js";
import { readBearerToken, requireBearerToken } from "./bearer-token.js";
import {
  describeOperatorAccessScope,
  monitorOperatorAccessByRequest,
  operatorAdminUserIdByRequest,
  resolveMonitorOperatorAccess,
  type MonitorRouteScope,
  type OperatorAccessScope
} from "./monitor-access.js";
import { participantResourcePathByRequest } from "./participant-resource-path.js";
import { decodeRouteGroup } from "./query.js";
import { sendError } from "./responses.js";
import {
  activityCsvExportPattern,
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
  type ResultExportMatch,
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
  systemCheckReportExportPattern,
  systemCheckReportImportPattern,
  systemCheckReportJsonExportPattern,
  systemCheckReportListPattern,
  systemCheckReportStatisticsPattern,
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
import { resolveOperatorAdminAccess } from "./workspace-access.js";
import { type FirstSliceServices } from "@testcenter-rewrite-app/application";
import { productionApiRoutes } from "@testcenter-rewrite-app/contracts";
import { type IncomingMessage, type ServerResponse } from "node:http";

const ownedParticipantRouteChecks: Array<[string, RegExp]> = [
  ["GET", participantControllerContextPattern],
  ["POST", participantNativeCommandPattern],
  ["POST", participantCommandCompletionPattern],
  ["GET", participantDebugStatePattern], ["POST", participantDebugStatePattern],
  ["GET", runtimeStatePattern], ["GET", currentRunStatePattern],
  ["GET", participantEventStreamPattern], ["GET", participantResourcePattern],
  ["POST", participantEventAcknowledgementPattern],
  ["GET", participantRunCommandsPattern], ["PATCH", participantRunCommandAcknowledgementPattern], ["POST", participantRunCommandApplicationPattern],
  ["POST", participantControllerTimerInterruptionPattern],
  ["GET", participantReviewCsvExportPattern], ["GET", participantReviewExportPattern],
  ["POST", resumeSessionPattern], ["DELETE", participantSignOutPattern],
  ["POST", saveProgressPattern], ["POST", saveTestLogsPattern],
  ["POST", selectAdaptiveStatePattern],
  ["GET", participantReviewListPattern], ["POST", participantReviewListPattern],
  ["PATCH", participantReviewDetailPattern], ["DELETE", participantReviewDetailPattern],
  ["POST", unlockTestletPattern], ["POST", resumeRunPattern],
  ["POST", prepareStarterExitPattern], ["POST", returnToStarterPattern], ["POST", completeRunPattern]
];

export const authorizeParticipantRoute = async (
  services: FirstSliceServices, request: IncomingMessage, pathname: string
): Promise<void> => {
  for (const [method, pattern] of ownedParticipantRouteChecks) {
    if (request.method !== method) continue;
    const groups = pattern.exec(pathname)?.groups;
    if (!groups) continue;
    const participantSessionId = decodeRouteGroup(groups.participantSessionId)?.trim() || undefined;
    const testRunId = decodeRouteGroup(groups.testRunId)?.trim() || undefined;
    // Leave missing/blank identifier validation to the existing route handler.
    if (!participantSessionId && !testRunId) return;
    const resourcePath = decodeRouteGroup(groups.resourcePath);
    if (pattern === participantResourcePattern && resourcePath?.startsWith(".access/")) {
      const [, resourceToken, ...parts] = resourcePath.split("/");
      await services.participantAccess.authorizeResource({
        participantSessionId: participantSessionId!, resourceToken: resourceToken ?? ""
      });
      participantResourcePathByRequest.set(request, parts.join("/"));
    } else {
      await services.participantAccess.authorize({
        participantSessionId, testRunId, sessionToken: readBearerToken(request) ?? ""
      });
    }
    return;
  }
};

const workspaceScopedOperatorRouteChecks: Array<[string, RegExp]> = [
  ["GET", workspaceOverviewPattern],
  ["PATCH", workspaceOverviewPattern],
  ["GET", workspaceOverviewCsvExportPattern],
  ["GET", studyMonitorSummaryPattern],
  ["GET", studyMonitorParticipantMatrixPattern],
  ["GET", studyMonitorParticipantPattern],
  ["GET", studyMonitorGroupPattern],
  ["GET", studyMonitorBookletPattern],
  ["GET", studyMonitorUnitPattern],
  ["GET", studyMonitorRunPattern],
  ["GET", workspaceActivityEventListPattern],
  ["GET", attachmentListPattern],
  ["GET", attachmentPagesPdfPattern],
  ["GET", attachmentDetailPattern],
  ["GET", attachmentPagePdfPattern],
  ["POST", attachmentFileUploadPattern],
  ["GET", attachmentFileDetailPattern],
  ["DELETE", attachmentFileDetailPattern],
  ["POST", sourcePackageCreatePattern],
  ["POST", sourcePackageAssemblyPattern],
  ["GET", sourcePackageListPattern],
  ["GET", workspaceFileCatalogPattern],
  ["POST", workspaceFileCatalogPattern],
  ["GET", workspaceFileDownloadPattern],
  ["POST", workspaceFileReplacementPattern],
  ["GET", sourcePackageDetailPattern],
  ["GET", sourcePackageDownloadPattern],
  ["GET", sourcePackageDeletionReadinessPattern],
  ["DELETE", sourcePackageDeletePattern],
  ["POST", sourcePackageBatchDeletePattern],
  ["POST", sourcePackageReplacePattern],
  ["GET", sourcePackageCsvExportPattern],
  ["POST", sourcePackageRetryImportPattern],
  ["POST", importJobCreatePattern],
  ["GET", importJobListPattern],
  ["GET", importJobDetailPattern],
  ["GET", importJobCsvExportPattern],
  ["GET", contentReleaseCsvExportPattern],
  ["GET", participantSessionListPattern],
  ["GET", participantSessionCsvExportPattern],
  ["GET", participantSessionDetailPattern],
  ["GET", participantRosterPattern],
  ["POST", participantRosterPattern],
  ["GET", participantRosterCsvExportPattern],
  ["GET", studyMonitorCsvExportPattern],
  ["GET", studyMonitorParticipantMatrixCsvExportPattern],
  ["GET", studyMonitorRunCsvExportPattern],
  ["GET", openRunsCsvExportPattern],
  ["GET", detailedResponsesPattern],
  ["GET", groupResultsPattern],
  ["GET", originalGroupResultsPattern],
  ["GET", originalTestSessionsPattern],
  ["DELETE", originalTestSessionsPattern],
  ["DELETE", originalGroupResultsPattern],
  ["DELETE", groupResultsPattern],
  ["GET", reviewListPattern],
  ["POST", reviewListPattern],
  ["PATCH", reviewDetailPattern],
  ["DELETE", reviewDetailPattern],
  ["DELETE", deleteGroupResultsPattern],
  ["GET", activityCsvExportPattern],
  ["GET", participantTestLogListPattern],
  ["GET", contentReleaseListPattern],
  ["GET", contentReleaseDetailPattern],
  ["GET", contentReleaseActivationReadinessPattern],
  ["POST", contentReleaseActivatePattern],
  ["GET", systemCheckReportListPattern],
  ["GET", systemCheckReportStatisticsPattern],
  ["DELETE", systemCheckReportListPattern],
  ["POST", systemCheckReportImportPattern],
  ["GET", systemCheckReportJsonExportPattern],
  ["GET", systemCheckReportExportPattern],
  ["GET", monitorOpenRunsPattern],
  ["GET", monitorEventStreamPattern],
  ["POST", monitorRunCommandsPattern],
  ["POST", monitorRunCommandPattern]
];

const workspaceAccessScope = (groups: Record<string, string>): OperatorAccessScope | null => {
  const tenantKey = decodeRouteGroup(groups.tenantKey);
  const workspaceKey = decodeRouteGroup(groups.workspaceKey);
  return tenantKey && workspaceKey ? { kind: "workspace", tenantKey, workspaceKey } : null;
};

const resolveOperatorAccessScope = (
  method: string,
  pathname: string,
  resultExport: ResultExportMatch
): OperatorAccessScope | null => {
  if (resultExport) return workspaceAccessScope(resultExport.groups);
  if (method === "POST" && pathname === productionApiRoutes.platform.createTenant) {
    return { kind: "platform" };
  }

  if (method === "GET" && pathname === productionApiRoutes.platform.listTenants) {
    return { kind: "platform" };
  }

  if (method === "GET" && pathname === productionApiRoutes.platform.exportTenantsCsv) {
    return { kind: "platform" };
  }

  const workspaceDeleteMatch = workspaceOverviewPattern.exec(pathname);
  if (method === "DELETE" && workspaceDeleteMatch?.groups) {
    return { kind: "platform" };
  }

  const workspaceCreateMatch = workspaceCreatePattern.exec(pathname);
  if ((method === "POST" || method === "GET") && workspaceCreateMatch?.groups) {
    const tenantKey = decodeRouteGroup(workspaceCreateMatch.groups.tenantKey);
    return tenantKey ? { kind: "tenant", tenantKey } : null;
  }

  const workspaceDirectoryCsvExportMatch =
    workspaceDirectoryCsvExportPattern.exec(pathname);
  if (method === "GET" && workspaceDirectoryCsvExportMatch?.groups) {
    const tenantKey = decodeRouteGroup(
      workspaceDirectoryCsvExportMatch.groups.tenantKey
    );
    return tenantKey ? { kind: "tenant", tenantKey } : null;
  }

  for (const [expectedMethod, pattern] of workspaceScopedOperatorRouteChecks) {
    const match = pattern.exec(pathname);
    if (method !== expectedMethod || !match?.groups) {
      continue;
    }

    return workspaceAccessScope(match.groups);
  }

  return null;
};

const workspaceMonitorRouteChecks: Array<[string, RegExp]> = [
  ["GET", attachmentListPattern],
  ["GET", attachmentPagesPdfPattern],
  ["GET", attachmentDetailPattern],
  ["GET", attachmentPagePdfPattern],
  ["POST", attachmentFileUploadPattern],
  ["GET", attachmentFileDetailPattern],
  ["DELETE", attachmentFileDetailPattern],
  ["GET", openRunsCsvExportPattern],
  ["GET", monitorOpenRunsPattern],
  ["GET", monitorEventStreamPattern],
  ["POST", monitorRunCommandsPattern],
  ["POST", monitorRunCommandPattern]
];

const studyMonitorRouteChecks: Array<[string, RegExp]> = [
  ["GET", studyMonitorSummaryPattern],
  ["GET", studyMonitorParticipantMatrixPattern],
  ["GET", studyMonitorParticipantPattern],
  ["GET", studyMonitorGroupPattern],
  ["GET", studyMonitorBookletPattern],
  ["GET", studyMonitorUnitPattern],
  ["GET", studyMonitorRunPattern],
  ["GET", studyMonitorCsvExportPattern],
  ["GET", studyMonitorParticipantMatrixCsvExportPattern],
  ["GET", studyMonitorRunCsvExportPattern]
];

const resolveMonitorRouteScope = (
  method: string,
  pathname: string
): MonitorRouteScope | null => {
  for (const [expectedMethod, pattern] of workspaceMonitorRouteChecks) {
    if (method === expectedMethod && pattern.test(pathname)) {
      return { kind: "workspace_monitor" };
    }
  }

  if (method === "GET") {
    const groupMatch = studyMonitorGroupPattern.exec(pathname);
    const groupKey = groupMatch?.groups
      ? decodeRouteGroup(groupMatch.groups.groupKey)
      : null;
    if (groupKey) {
      return { kind: "study_group", groupKey };
    }
  }

  for (const [expectedMethod, pattern] of studyMonitorRouteChecks) {
    if (method === expectedMethod && pattern.test(pathname)) {
      return { kind: "study_workspace" };
    }
  }

  return null;
};

// A rejection sends its own response. Call only after public sign-in and bootstrap.
export async function rejectOperatorAccess(
  runtime: ApiRuntime, request: IncomingMessage, response: ServerResponse,
  pathname: string, resultExport: ResultExportMatch
): Promise<boolean> {
  const { services } = runtime;
  const operatorAccessScope = runtime.config.operatorAuthRequired
    ? resolveOperatorAccessScope(request.method!, pathname, resultExport)
    : null;
  if (operatorAccessScope) {
    const sessionToken = requireBearerToken(request, response);
    if (!sessionToken) {
      return true;
    }

    const { adminUser, roleAssignments } =
      await services.adminAuth.getCurrentSession({ sessionToken });
    operatorAdminUserIdByRequest.set(request, adminUser.adminUserId);
    const adminAccessMode = await resolveOperatorAdminAccess(
      runtime.repository,
      roleAssignments,
      operatorAccessScope
    );
    const requiresWriteAccess = request.method !== "GET" && !resultExport;
    const monitorRouteScope = resolveMonitorRouteScope(
      request.method!,
      pathname
    );
    const monitorAccess =
      adminAccessMode !== "read_write" &&
      operatorAccessScope.kind === "workspace" &&
      monitorRouteScope
        ? await resolveMonitorOperatorAccess({
            repository: runtime.repository,
            roleAssignments,
            tenantKey: operatorAccessScope.tenantKey,
            workspaceKey: operatorAccessScope.workspaceKey,
            routeScope: monitorRouteScope
          })
        : null;
    if (
      requiresWriteAccess &&
      adminAccessMode === "read_only" &&
      !monitorAccess
    ) {
      sendError(
        response,
        403,
        "admin_write_role_required",
        "The admin session has read-only access to this workspace.",
        {
          requiredAccessMode: "read_write",
          scope: describeOperatorAccessScope(operatorAccessScope)
        }
      );
      return true;
    }
    if (!adminAccessMode && !monitorAccess) {
      sendError(
        response,
        403,
        "admin_role_required",
        "The admin session does not have the required role.",
        {
          requiredRoles: [
            "platform_admin",
            "tenant_admin",
            "workspace_admin"
          ],
          scope: describeOperatorAccessScope(operatorAccessScope)
        }
      );
      return true;
    }
    if (monitorRouteScope) {
      monitorOperatorAccessByRequest.set(
        request,
        adminAccessMode ? { kind: "full" } : monitorAccess!
      );
    }
  }
  return false;
}
