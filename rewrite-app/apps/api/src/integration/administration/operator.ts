import assert from "node:assert/strict";
import type {
  ApiErrorResponse,
  CreateAdminUserResponse,
  CreateSourcePackageResponse,
  GetAdminCurrentSessionResponse,
  GetSourcePackageResponse
} from "@testcenter-rewrite-app/contracts";
import type { IntegrationHttp } from "../http.js";
import { createIsolatedServer, closeServer } from "../servers.js";

export async function checkOperatorAccess(
  {
    requestJsonAt,
    requestTextAt,
    issueMonitorCommandAndExecuteAt,
    completeRequiredAdminPasswordChangeAt
  }: Pick<IntegrationHttp,
    | "requestJsonAt"
    | "requestTextAt"
    | "issueMonitorCommandAndExecuteAt"
    | "completeRequiredAdminPasswordChangeAt"
  >
): Promise<void> {
  const expiredWindow = "2000-01-01T00:00:00.000Z";
  let markWindowSaved!: () => void;
  let resumeWindowUpdate!: () => void;
  const windowSaved = new Promise<void>(resolve => { markWindowSaved = resolve; });
  const finishWindowUpdate = new Promise<void>(resolve => { resumeWindowUpdate = resolve; });
  const isolated = await createIsolatedServer({
    FIRST_SLICE_STORE: "memory",
    FIRST_SLICE_OPERATOR_AUTH_REQUIRED: "true"
  }, {
    decorateRepository: repository => ({
      ...repository,
      async saveAdminUser(user) {
        await repository.saveAdminUser(user);
        if (user.username === "tenant.required.admin" && user.validTo === expiredWindow) {
          markWindowSaved();
          await finishWindowUpdate;
        }
      }
    })
  });

  try {
    const config = await requestJsonAt<{
      runtimeConfig: {
        operatorAuthRequired: boolean;
        environment: { firstSliceOperatorAuthRequired: boolean };
      };
    }>(isolated.baseUrl, "/diagnostics/config");

    assert.equal(config.status, 200);
    assert.equal(config.body.runtimeConfig.operatorAuthRequired, true);
    assert.equal(
      config.body.runtimeConfig.environment.firstSliceOperatorAuthRequired,
      true
    );

    const rejectedTenantCreate = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      "/api/v1/platform/tenants",
      {
        method: "POST",
        body: { tenantKey: "auth-required-tenant", displayName: "Auth Required" }
      }
    );

    assert.equal(rejectedTenantCreate.status, 401);
    assert.equal(rejectedTenantCreate.body.error, "admin_session_missing");

    const rejectedTenantList = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      "/api/v1/platform/tenants"
    );

    assert.equal(rejectedTenantList.status, 401);
    assert.equal(rejectedTenantList.body.error, "admin_session_missing");

    await requestJsonAt(isolated.baseUrl, "/api/v1/admin/auth/bootstrap", {
      method: "POST",
      body: {
        username: "Required.Admin",
        displayName: "Required Admin",
        password: "required-secret"
      }
    });
    const signIn = await requestJsonAt<{ sessionToken: string }>(
      isolated.baseUrl,
      "/api/v1/admin/auth/sign-in",
      {
        method: "POST",
        body: {
          username: "required.admin",
          password: "required-secret"
        }
      }
    );
    const adminHeaders = {
      authorization: `Bearer ${signIn.body.sessionToken}`
    };

    const tenantCreate = await requestJsonAt<{ tenant: { tenantKey: string } }>(
      isolated.baseUrl,
      "/api/v1/platform/tenants",
      {
        method: "POST",
        headers: adminHeaders,
        body: { tenantKey: "auth-required-tenant", displayName: "Auth Required" }
      }
    );

    assert.equal(tenantCreate.status, 201);
    assert.equal(tenantCreate.body.tenant.tenantKey, "auth-required-tenant");

    const tenantList = await requestJsonAt<{
      items: Array<{ tenantKey: string }>;
    }>(isolated.baseUrl, "/api/v1/platform/tenants", { headers: adminHeaders });

    assert.equal(tenantList.status, 200);
    assert.equal(
      tenantList.body.items.some(
        tenant => tenant.tenantKey === "auth-required-tenant"
      ),
      true
    );

    const createdWorkspace = await requestJsonAt<{
      workspace: {
        workspaceId: string;
        workspaceKey: string;
        displayName: string;
        createdAt: string;
      };
    }>(
      isolated.baseUrl,
      "/api/v1/tenants/auth-required-tenant/workspaces",
      {
        method: "POST",
        headers: adminHeaders,
        body: {
          workspaceKey: "auth-required-workspace",
          displayName: "Auth Required Workspace"
        }
      }
    );
    assert.equal(createdWorkspace.status, 201);

    const workspaceList = await requestJsonAt<{
      items: Array<{ workspaceKey: string }>;
    }>(
      isolated.baseUrl,
      "/api/v1/tenants/auth-required-tenant/workspaces",
      { headers: adminHeaders }
    );

    assert.equal(workspaceList.status, 200);
    assert.equal(
      workspaceList.body.items.some(
        workspace => workspace.workspaceKey === "auth-required-workspace"
      ),
      true
    );

    const rejectedOverview = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      "/api/v1/tenants/auth-required-tenant/workspaces/auth-required-workspace"
    );

    assert.equal(rejectedOverview.status, 401);
    assert.equal(rejectedOverview.body.error, "admin_session_missing");

    const rejectedWorkspaceRename = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      "/api/v1/tenants/auth-required-tenant/workspaces/auth-required-workspace",
      {
        method: "PATCH",
        body: { displayName: "Rejected Rename" }
      }
    );
    assert.equal(rejectedWorkspaceRename.status, 401);
    assert.equal(rejectedWorkspaceRename.body.error, "admin_session_missing");

    const rejectedWorkspaceOverviewCsv = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      "/api/v1/tenants/auth-required-tenant/workspaces/auth-required-workspace/exports/workspace-overview.csv"
    );

    assert.equal(rejectedWorkspaceOverviewCsv.status, 401);
    assert.equal(
      rejectedWorkspaceOverviewCsv.body.error,
      "admin_session_missing"
    );

    const rejectedSourcePackageCsv = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      "/api/v1/tenants/auth-required-tenant/workspaces/auth-required-workspace/exports/source-packages.csv"
    );

    assert.equal(rejectedSourcePackageCsv.status, 401);
    assert.equal(rejectedSourcePackageCsv.body.error, "admin_session_missing");

    const rejectedSourcePackageDownload = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      "/api/v1/tenants/auth-required-tenant/workspaces/auth-required-workspace/source-packages/not-authorized/download"
    );

    assert.equal(rejectedSourcePackageDownload.status, 401);
    assert.equal(
      rejectedSourcePackageDownload.body.error,
      "admin_session_missing"
    );

    const rejectedSourcePackageDeletionReadiness = await requestJsonAt<{
      error: string;
    }>(
      isolated.baseUrl,
      "/api/v1/tenants/auth-required-tenant/workspaces/auth-required-workspace/source-packages/not-authorized/deletion-readiness"
    );
    assert.equal(rejectedSourcePackageDeletionReadiness.status, 401);
    assert.equal(
      rejectedSourcePackageDeletionReadiness.body.error,
      "admin_session_missing"
    );

    const rejectedSourcePackageDelete = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      "/api/v1/tenants/auth-required-tenant/workspaces/auth-required-workspace/source-packages/not-authorized",
      { method: "DELETE", body: { confirmation: "not-authorized" } }
    );
    assert.equal(rejectedSourcePackageDelete.status, 401);
    assert.equal(rejectedSourcePackageDelete.body.error, "admin_session_missing");

    const rejectedSourcePackageReplace = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      "/api/v1/tenants/auth-required-tenant/workspaces/auth-required-workspace/source-packages/not-authorized/replacements",
      {
        method: "POST",
        body: {
          fileName: "not-authorized.xml",
          mediaType: "application/xml",
          sourceDocument: "<assessment />"
        }
      }
    );
    assert.equal(rejectedSourcePackageReplace.status, 401);
    assert.equal(rejectedSourcePackageReplace.body.error, "admin_session_missing");

    const rejectedImportJobCsv = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      "/api/v1/tenants/auth-required-tenant/workspaces/auth-required-workspace/exports/import-jobs.csv"
    );

    assert.equal(rejectedImportJobCsv.status, 401);
    assert.equal(rejectedImportJobCsv.body.error, "admin_session_missing");

    const rejectedContentReleaseCsv = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      "/api/v1/tenants/auth-required-tenant/workspaces/auth-required-workspace/exports/content-releases.csv"
    );

    assert.equal(rejectedContentReleaseCsv.status, 401);
    assert.equal(rejectedContentReleaseCsv.body.error, "admin_session_missing");

    const rejectedStudyMonitorSummary = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      "/api/v1/tenants/auth-required-tenant/workspaces/auth-required-workspace/study-monitor/summary"
    );

    assert.equal(rejectedStudyMonitorSummary.status, 401);
    assert.equal(rejectedStudyMonitorSummary.body.error, "admin_session_missing");

    const rejectedStudyMonitorParticipantMatrix =
      await requestJsonAt<{ error: string }>(
        isolated.baseUrl,
        "/api/v1/tenants/auth-required-tenant/workspaces/auth-required-workspace/study-monitor/participants"
      );

    assert.equal(rejectedStudyMonitorParticipantMatrix.status, 401);
    assert.equal(
      rejectedStudyMonitorParticipantMatrix.body.error,
      "admin_session_missing"
    );

    const rejectedStudyMonitorParticipant =
      await requestJsonAt<{ error: string }>(
        isolated.baseUrl,
        "/api/v1/tenants/auth-required-tenant/workspaces/auth-required-workspace/study-monitor/participants/student-auth"
      );

    assert.equal(rejectedStudyMonitorParticipant.status, 401);
    assert.equal(
      rejectedStudyMonitorParticipant.body.error,
      "admin_session_missing"
    );

    const rejectedStudyMonitorBooklet = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      "/api/v1/tenants/auth-required-tenant/workspaces/auth-required-workspace/study-monitor/booklets/booklet%3Aauth"
    );

    assert.equal(rejectedStudyMonitorBooklet.status, 401);
    assert.equal(rejectedStudyMonitorBooklet.body.error, "admin_session_missing");

    const rejectedStudyMonitorUnit = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      "/api/v1/tenants/auth-required-tenant/workspaces/auth-required-workspace/study-monitor/units/unit-auth"
    );

    assert.equal(rejectedStudyMonitorUnit.status, 401);
    assert.equal(rejectedStudyMonitorUnit.body.error, "admin_session_missing");

    const rejectedStudyMonitorCsv = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      "/api/v1/tenants/auth-required-tenant/workspaces/auth-required-workspace/exports/study-monitor.csv"
    );

    assert.equal(rejectedStudyMonitorCsv.status, 401);
    assert.equal(rejectedStudyMonitorCsv.body.error, "admin_session_missing");

    const rejectedStudyMonitorParticipantMatrixCsv =
      await requestJsonAt<{ error: string }>(
        isolated.baseUrl,
        "/api/v1/tenants/auth-required-tenant/workspaces/auth-required-workspace/exports/study-monitor-participants.csv"
      );

    assert.equal(rejectedStudyMonitorParticipantMatrixCsv.status, 401);
    assert.equal(
      rejectedStudyMonitorParticipantMatrixCsv.body.error,
      "admin_session_missing"
    );

    const rejectedStudyMonitorRunCsv = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      "/api/v1/tenants/auth-required-tenant/workspaces/auth-required-workspace/exports/study-monitor-runs/missing-run.csv"
    );

    assert.equal(rejectedStudyMonitorRunCsv.status, 401);
    assert.equal(rejectedStudyMonitorRunCsv.body.error, "admin_session_missing");

    const rejectedTenantDirectoryCsv = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      "/api/v1/platform/tenants.csv"
    );

    assert.equal(rejectedTenantDirectoryCsv.status, 401);
    assert.equal(rejectedTenantDirectoryCsv.body.error, "admin_session_missing");

    const rejectedWorkspaceDirectoryCsv = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      "/api/v1/tenants/auth-required-tenant/workspaces.csv"
    );

    assert.equal(rejectedWorkspaceDirectoryCsv.status, 401);
    assert.equal(rejectedWorkspaceDirectoryCsv.body.error, "admin_session_missing");

    const rejectedOpenRunsCsv = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      "/api/v1/tenants/auth-required-tenant/workspaces/auth-required-workspace/exports/open-runs.csv"
    );

    assert.equal(rejectedOpenRunsCsv.status, 401);
    assert.equal(rejectedOpenRunsCsv.body.error, "admin_session_missing");

    const rejectedMonitorEventStream = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      "/api/v1/tenants/auth-required-tenant/workspaces/auth-required-workspace/monitor/events"
    );

    assert.equal(rejectedMonitorEventStream.status, 401);
    assert.equal(
      rejectedMonitorEventStream.body.error,
      "admin_session_missing"
    );

    const rejectedParticipantRosterCsv = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      "/api/v1/tenants/auth-required-tenant/workspaces/auth-required-workspace/exports/participant-roster.csv"
    );

    assert.equal(rejectedParticipantRosterCsv.status, 401);
    assert.equal(rejectedParticipantRosterCsv.body.error, "admin_session_missing");

    const rejectedParticipantSessionsCsv = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      "/api/v1/tenants/auth-required-tenant/workspaces/auth-required-workspace/exports/participant-sessions.csv"
    );

    assert.equal(rejectedParticipantSessionsCsv.status, 401);
    assert.equal(rejectedParticipantSessionsCsv.body.error, "admin_session_missing");

    const rejectedParticipantTestLogs = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      "/api/v1/tenants/auth-required-tenant/workspaces/auth-required-workspace/test-logs"
    );
    assert.equal(rejectedParticipantTestLogs.status, 401);
    assert.equal(rejectedParticipantTestLogs.body.error, "admin_session_missing");

    const rejectedParticipantTestLogsCsv = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      "/api/v1/tenants/auth-required-tenant/workspaces/auth-required-workspace/exports/logs.csv"
    );
    assert.equal(rejectedParticipantTestLogsCsv.status, 401);
    assert.equal(
      rejectedParticipantTestLogsCsv.body.error,
      "admin_session_missing"
    );

    const rejectedOriginalResultArchive = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      "/api/v1/tenants/auth-required-tenant/workspaces/auth-required-workspace/exports/original-results.zip?groupKey=group%3Aauth"
    );
    assert.equal(rejectedOriginalResultArchive.status, 401);
    assert.equal(
      rejectedOriginalResultArchive.body.error,
      "admin_session_missing"
    );

    const rejectedWorkspaceActivityCsv = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      "/api/v1/tenants/auth-required-tenant/workspaces/auth-required-workspace/exports/activity-events.csv"
    );
    assert.equal(rejectedWorkspaceActivityCsv.status, 401);
    assert.equal(rejectedWorkspaceActivityCsv.body.error, "admin_session_missing");

    const publicSystemChecks = await requestJsonAt<{ items: unknown[] }>(
      isolated.baseUrl,
      "/api/v1/tenants/auth-required-tenant/workspaces/auth-required-workspace/system-checks"
    );
    assert.equal(publicSystemChecks.status, 200);
    assert.deepEqual(publicSystemChecks.body.items, []);

    const rejectedSystemCheckReports = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      "/api/v1/tenants/auth-required-tenant/workspaces/auth-required-workspace/system-check-reports"
    );
    assert.equal(rejectedSystemCheckReports.status, 401);
    assert.equal(rejectedSystemCheckReports.body.error, "admin_session_missing");

    const rejectedSystemCheckReportStatistics = await requestJsonAt<{
      error: string;
    }>(
      isolated.baseUrl,
      "/api/v1/tenants/auth-required-tenant/workspaces/auth-required-workspace/system-check-reports/statistics"
    );
    assert.equal(rejectedSystemCheckReportStatistics.status, 401);
    assert.equal(
      rejectedSystemCheckReportStatistics.body.error,
      "admin_session_missing"
    );

    const rejectedSystemCheckReportDeletion = await requestJsonAt<{
      error: string;
    }>(
      isolated.baseUrl,
      "/api/v1/tenants/auth-required-tenant/workspaces/auth-required-workspace/system-check-reports",
      { method: "DELETE", body: { checkIds: ["sample"], confirmation: "no" } }
    );
    assert.equal(rejectedSystemCheckReportDeletion.status, 401);
    assert.equal(
      rejectedSystemCheckReportDeletion.body.error,
      "admin_session_missing"
    );

    const rejectedSystemCheckReportsCsv = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      "/api/v1/tenants/auth-required-tenant/workspaces/auth-required-workspace/exports/system-check-reports.csv"
    );
    assert.equal(rejectedSystemCheckReportsCsv.status, 401);
    assert.equal(
      rejectedSystemCheckReportsCsv.body.error,
      "admin_session_missing"
    );

    const rejectedSystemCheckReportsJson = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      "/api/v1/tenants/auth-required-tenant/workspaces/auth-required-workspace/exports/system-check-reports.json"
    );
    assert.equal(rejectedSystemCheckReportsJson.status, 401);
    assert.equal(
      rejectedSystemCheckReportsJson.body.error,
      "admin_session_missing"
    );

    for (const accept of ["application/json", "text/csv", "*/*"]) {
      const rejectedNegotiatedReports = await requestJsonAt<{ error: string }>(
        isolated.baseUrl,
        "/api/v1/tenants/auth-required-tenant/workspaces/auth-required-workspace/exports/system-check-reports",
        { headers: { accept } }
      );
      assert.equal(rejectedNegotiatedReports.status, 401);
      assert.equal(rejectedNegotiatedReports.body.error, "admin_session_missing");
    }

    const rejectedSystemCheckReportImport = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      "/api/v1/tenants/auth-required-tenant/workspaces/auth-required-workspace/system-check-reports/import",
      {
        method: "POST",
        body: { fileName: "report.json", report: {} }
      }
    );
    assert.equal(rejectedSystemCheckReportImport.status, 401);
    assert.equal(
      rejectedSystemCheckReportImport.body.error,
      "admin_session_missing"
    );

    const overview = await requestJsonAt<{
      workspaceOverview: { workspace: { workspaceKey: string } };
    }>(
      isolated.baseUrl,
      "/api/v1/tenants/auth-required-tenant/workspaces/auth-required-workspace",
      { headers: adminHeaders }
    );

    assert.equal(overview.status, 200);
    assert.equal(
      overview.body.workspaceOverview.workspace.workspaceKey,
      "auth-required-workspace"
    );

    const overviewCsv = await requestTextAt(
      isolated.baseUrl,
      "/api/v1/tenants/auth-required-tenant/workspaces/auth-required-workspace/exports/workspace-overview.csv",
      { headers: adminHeaders }
    );

    assert.equal(overviewCsv.status, 200);
    assert.equal(overviewCsv.contentType, "text/csv; charset=utf-8");
    assert.match(
      overviewCsv.body,
      /^tenantKey,workspaceKey,tenantDisplayName,workspaceDisplayName,sourcePackageCount,importJobCount,contentReleaseCount,activeContentReleaseId,latestImportJobAt,participantSessionCount,openTestRunCount\n/
    );
    assert.match(
      overviewCsv.body,
      /"auth-required-tenant","auth-required-workspace","Auth Required","Auth Required Workspace","0","0","0","","","0","0"/
    );

    const tenantDirectoryCsv = await requestTextAt(
      isolated.baseUrl,
      "/api/v1/platform/tenants.csv",
      { headers: adminHeaders }
    );

    assert.equal(tenantDirectoryCsv.status, 200);
    assert.equal(tenantDirectoryCsv.contentType, "text/csv; charset=utf-8");
    assert.match(
      tenantDirectoryCsv.body,
      /^tenantKey,displayName,status,tenantId,createdAt\n/
    );
    assert.match(tenantDirectoryCsv.body, /"auth-required-tenant","Auth Required"/);

    const emptyWorkspaceDirectory = await requestJsonAt<{
      items: Array<{
        workspaceKey: string;
        latestFileModificationAt: string | null;
      }>;
    }>(
      isolated.baseUrl,
      "/api/v1/tenants/auth-required-tenant/workspaces",
      { headers: adminHeaders }
    );
    assert.equal(emptyWorkspaceDirectory.status, 200);
    assert.equal(emptyWorkspaceDirectory.body.items.length, 1);
    assert.equal(
      emptyWorkspaceDirectory.body.items[0]?.latestFileModificationAt,
      null
    );

    const workspaceDirectoryFile = await requestJsonAt<{
      sourcePackage: { uploadedAt: string };
    }>(
      isolated.baseUrl,
      "/api/v1/tenants/auth-required-tenant/workspaces/auth-required-workspace/source-packages",
      {
        method: "POST",
        headers: adminHeaders,
        body: {
          fileName: "workspace-directory-modification.txt",
          mediaType: "text/plain",
          sourceDocument: "Workspace directory modification timestamp"
        }
      }
    );
    assert.equal(workspaceDirectoryFile.status, 201);

    const populatedWorkspaceDirectory = await requestJsonAt<{
      items: Array<{
        workspaceKey: string;
        latestFileModificationAt: string | null;
      }>;
    }>(
      isolated.baseUrl,
      "/api/v1/tenants/auth-required-tenant/workspaces",
      { headers: adminHeaders }
    );
    assert.equal(populatedWorkspaceDirectory.status, 200);
    assert.equal(
      populatedWorkspaceDirectory.body.items[0]?.latestFileModificationAt,
      workspaceDirectoryFile.body.sourcePackage.uploadedAt
    );

    const workspaceDirectoryCsv = await requestTextAt(
      isolated.baseUrl,
      "/api/v1/tenants/auth-required-tenant/workspaces.csv",
      { headers: adminHeaders }
    );

    assert.equal(workspaceDirectoryCsv.status, 200);
    assert.equal(workspaceDirectoryCsv.contentType, "text/csv; charset=utf-8");
    assert.match(
      workspaceDirectoryCsv.body,
      /^tenantKey,workspaceKey,displayName,status,workspaceId,createdAt,latestFileModificationAt\n/
    );
    assert.match(
      workspaceDirectoryCsv.body,
      /"auth-required-tenant","auth-required-workspace","Auth Required Workspace"/
    );
    assert.match(
      workspaceDirectoryCsv.body,
      new RegExp(workspaceDirectoryFile.body.sourcePackage.uploadedAt)
    );

    const invalidWorkspaceRename = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      "/api/v1/tenants/auth-required-tenant/workspaces/auth-required-workspace",
      {
        method: "PATCH",
        headers: adminHeaders,
        body: { displayName: "x" }
      }
    );
    assert.equal(invalidWorkspaceRename.status, 400);
    assert.equal(
      invalidWorkspaceRename.body.error,
      "workspace_display_name_invalid"
    );

    await requestJsonAt(
      isolated.baseUrl,
      "/api/v1/tenants/auth-required-tenant/workspaces",
      {
        method: "POST",
        headers: adminHeaders,
        body: {
          workspaceKey: "conflicting-workspace",
          displayName: "Conflicting Workspace"
        }
      }
    );
    const conflictingWorkspaceRename = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      "/api/v1/tenants/auth-required-tenant/workspaces/conflicting-workspace",
      {
        method: "PATCH",
        headers: adminHeaders,
        body: { displayName: "auth required workspace" }
      }
    );
    assert.equal(conflictingWorkspaceRename.status, 409);
    assert.equal(
      conflictingWorkspaceRename.body.error,
      "workspace_display_name_conflict"
    );

    const platformWorkspaceRename = await requestJsonAt<{
      workspace: {
        workspaceId: string;
        workspaceKey: string;
        displayName: string;
        createdAt: string;
      };
    }>(
      isolated.baseUrl,
      "/api/v1/tenants/auth-required-tenant/workspaces/auth-required-workspace",
      {
        method: "PATCH",
        headers: adminHeaders,
        body: { displayName: "  Renamed Workspace  " }
      }
    );
    assert.equal(platformWorkspaceRename.status, 200);
    assert.deepEqual(platformWorkspaceRename.body.workspace, {
      ...createdWorkspace.body.workspace,
      displayName: "Renamed Workspace"
    });

    const workspaceAdmin = await requestJsonAt<{
      adminUser: { adminUserId: string; username: string };
      roleAssignments: Array<{ role: string }>;
    }>(isolated.baseUrl, "/api/v1/admin/users", {
      method: "POST",
      headers: adminHeaders,
      body: {
        username: "Workspace.Required.Admin",
        displayName: "Workspace Required Admin",
        password: "workspace-required-secret",
        roleAssignments: [
          {
            role: "workspace_admin",
            tenantKey: "auth-required-tenant",
            workspaceKey: "auth-required-workspace"
          }
        ]
      }
    });

    assert.equal(workspaceAdmin.status, 201);
    assert.equal(workspaceAdmin.body.adminUser.username, "workspace.required.admin");
    assert.equal(workspaceAdmin.body.roleAssignments[0]?.role, "workspace_admin");

    const workspaceAdminSignIn = await requestJsonAt<{ sessionToken: string }>(
      isolated.baseUrl,
      "/api/v1/admin/auth/sign-in",
      {
        method: "POST",
        body: {
          username: "workspace.required.admin",
          password: "workspace-required-secret"
        }
      }
    );
    assert.equal(workspaceAdminSignIn.status, 200);
    const workspaceAdminSessionToken =
      await completeRequiredAdminPasswordChangeAt(
        isolated.baseUrl,
        workspaceAdminSignIn.body.sessionToken,
        "workspace.required.admin",
        "workspace-required-final-secret"
      );
    const workspaceAdminHeaders = {
      authorization: `Bearer ${workspaceAdminSessionToken}`
    };

    const scopedWorkspaceRename = await requestJsonAt<{
      workspace: { workspaceKey: string; displayName: string };
    }>(
      isolated.baseUrl,
      "/api/v1/tenants/auth-required-tenant/workspaces/auth-required-workspace",
      {
        method: "PATCH",
        headers: workspaceAdminHeaders,
        body: { displayName: "Workspace Admin Rename" }
      }
    );
    assert.equal(scopedWorkspaceRename.status, 200);
    assert.equal(
      scopedWorkspaceRename.body.workspace.displayName,
      "Workspace Admin Rename"
    );

    const workspaceRenameActivity = await requestJsonAt<{
      items: Array<{
        activityEvent: {
          eventType: string;
          actorId: string | null;
          details: Record<string, unknown>;
        };
      }>;
    }>(
      isolated.baseUrl,
      "/api/v1/tenants/auth-required-tenant/workspaces/auth-required-workspace/activity-events?eventType=workspace_updated",
      { headers: workspaceAdminHeaders }
    );
    assert.equal(workspaceRenameActivity.status, 200);
    assert.equal(workspaceRenameActivity.body.items.length, 2);
    assert.equal(
      workspaceRenameActivity.body.items[0]?.activityEvent.actorId,
      workspaceAdmin.body.adminUser.adminUserId
    );
    assert.deepEqual(workspaceRenameActivity.body.items[0]?.activityEvent.details, {
      workspaceKey: "auth-required-workspace",
      previousDisplayName: "Renamed Workspace",
      nextDisplayName: "Workspace Admin Rename"
    });

    const scopedOverview = await requestJsonAt<{
      workspaceOverview: { workspace: { workspaceKey: string } };
    }>(
      isolated.baseUrl,
      "/api/v1/tenants/auth-required-tenant/workspaces/auth-required-workspace",
      { headers: workspaceAdminHeaders }
    );

    assert.equal(scopedOverview.status, 200);
    assert.equal(
      scopedOverview.body.workspaceOverview.workspace.workspaceKey,
      "auth-required-workspace"
    );

    const readOnlyWorkspaceAdmin = await requestJsonAt<{
      adminUser: { username: string; customTexts: Record<string, string> };
      roleAssignments: Array<{ role: string; accessMode: string }>;
    }>(isolated.baseUrl, "/api/v1/admin/users", {
      method: "POST",
      headers: adminHeaders,
      body: {
        username: "Workspace.Read.Only",
        password: "workspace-read-only-secret",
        roleAssignments: [
          {
            role: "workspace_admin",
            accessMode: "RO",
            tenantKey: "auth-required-tenant",
            workspaceKey: "auth-required-workspace"
          }
        ]
      }
    });
    assert.equal(readOnlyWorkspaceAdmin.status, 201);
    assert.equal(
      readOnlyWorkspaceAdmin.body.roleAssignments[0]?.accessMode,
      "read_only"
    );

    const readOnlySignIn = await requestJsonAt<{
      sessionToken: string;
      roleAssignments: Array<{ accessMode: string }>;
    }>(isolated.baseUrl, "/api/v1/admin/auth/sign-in", {
      method: "POST",
      body: {
        username: "workspace.read.only",
        password: "workspace-read-only-secret"
      }
    });
    assert.equal(readOnlySignIn.status, 200);
    assert.equal(readOnlySignIn.body.roleAssignments[0]?.accessMode, "read_only");
    const readOnlySessionToken = await completeRequiredAdminPasswordChangeAt(
      isolated.baseUrl,
      readOnlySignIn.body.sessionToken,
      "workspace.read.only",
      "workspace-read-only-final-secret"
    );
    const readOnlyHeaders = {
      authorization: `Bearer ${readOnlySessionToken}`
    };

    const readOnlyOverview = await requestJsonAt<{
      workspaceOverview: { workspace: { workspaceKey: string } };
    }>(
      isolated.baseUrl,
      "/api/v1/tenants/auth-required-tenant/workspaces/auth-required-workspace",
      { headers: readOnlyHeaders }
    );
    assert.equal(readOnlyOverview.status, 200);

    const rejectedRenameByReadOnlyAdmin = await requestJsonAt<{
      error: string;
    }>(
      isolated.baseUrl,
      "/api/v1/tenants/auth-required-tenant/workspaces/auth-required-workspace",
      {
        method: "PATCH",
        headers: readOnlyHeaders,
        body: { displayName: "Read Only Rename" }
      }
    );
    assert.equal(rejectedRenameByReadOnlyAdmin.status, 403);
    assert.equal(
      rejectedRenameByReadOnlyAdmin.body.error,
      "admin_write_role_required"
    );

    const readOnlySourcePackages = await requestJsonAt<{ items: unknown[] }>(
      isolated.baseUrl,
      "/api/v1/tenants/auth-required-tenant/workspaces/auth-required-workspace/source-packages",
      { headers: readOnlyHeaders }
    );
    assert.equal(readOnlySourcePackages.status, 200);

    const sourcePath = "/api/v1/tenants/auth-required-tenant/workspaces/auth-required-workspace/source-packages";
    const ownedDraft = await requestJsonAt<CreateSourcePackageResponse>(isolated.baseUrl, sourcePath, {
      method: "POST",
      headers: adminHeaders,
      body: { fileName: "owned-f29.json", mediaType: "application/json", sourceDocument: '{"booklets":[]}' }
    });
    assert.equal(ownedDraft.status, 201);
    const ownedDraftUrl = `${sourcePath}/${ownedDraft.body.sourcePackage.sourcePackageId}`;
    const rejectedRetryByReadOnlyAdmin = await requestJsonAt<{ error: string }>(
      isolated.baseUrl, `${ownedDraftUrl}/retry-import`, {
        method: "POST", headers: readOnlyHeaders, body: { fileName: "rejected-change.json" }
      });
    assert.equal(rejectedRetryByReadOnlyAdmin.status, 403);
    assert.equal(rejectedRetryByReadOnlyAdmin.body.error, "admin_write_role_required");
    const unchangedDraft = await requestJsonAt<GetSourcePackageResponse>(isolated.baseUrl, ownedDraftUrl, {
      headers: readOnlyHeaders
    });
    assert.equal(unchangedDraft.status, 200);
    assert.deepEqual(unchangedDraft.body.sourcePackageDetail.sourcePackage, ownedDraft.body.sourcePackage);

    const rejectedWriteByReadOnlyAdmin = await requestJsonAt<{
      error: string;
      details: { requiredAccessMode: string; scope: string };
    }>(
      isolated.baseUrl,
      "/api/v1/tenants/auth-required-tenant/workspaces/auth-required-workspace/source-packages",
      {
        method: "POST",
        headers: readOnlyHeaders,
        body: {
          fileName: "read-only-denied.xml",
          mediaType: "application/xml",
          sourceDocument: "<assessment />"
        }
      }
    );
    assert.equal(rejectedWriteByReadOnlyAdmin.status, 403);
    assert.equal(
      rejectedWriteByReadOnlyAdmin.body.error,
      "admin_write_role_required"
    );
    assert.equal(
      rejectedWriteByReadOnlyAdmin.body.details.requiredAccessMode,
      "read_write"
    );
    assert.equal(
      rejectedWriteByReadOnlyAdmin.body.details.scope,
      "workspace:auth-required-tenant/auth-required-workspace"
    );

    const rejectedBatchDeleteByReadOnlyAdmin = await requestJsonAt<{
      error: string;
    }>(
      isolated.baseUrl,
      "/api/v1/tenants/auth-required-tenant/workspaces/auth-required-workspace/source-package-deletions",
      {
        method: "POST",
        headers: readOnlyHeaders,
        body: {
          items: [
            {
              sourcePackageId: "read-only-delete-denied",
              confirmation: "read-only-delete-denied.xml"
            }
          ]
        }
      }
    );
    assert.equal(rejectedBatchDeleteByReadOnlyAdmin.status, 403);
    assert.equal(
      rejectedBatchDeleteByReadOnlyAdmin.body.error,
      "admin_write_role_required"
    );

    const writableBatchDelete = await requestJsonAt<{
      report: { didNotExist: Array<{ sourcePackageId: string }> };
    }>(
      isolated.baseUrl,
      "/api/v1/tenants/auth-required-tenant/workspaces/auth-required-workspace/source-package-deletions",
      {
        method: "POST",
        headers: workspaceAdminHeaders,
        body: {
          items: [
            {
              sourcePackageId: "writable-missing-package",
              confirmation: "writable-missing-package.xml"
            }
          ]
        }
      }
    );
    assert.equal(writableBatchDelete.status, 200);
    assert.equal(
      writableBatchDelete.body.report.didNotExist[0]?.sourcePackageId,
      "writable-missing-package"
    );

    const rejectedWorkspaceListByWorkspaceAdmin = await requestJsonAt<{
      error: string;
    }>(
      isolated.baseUrl,
      "/api/v1/tenants/auth-required-tenant/workspaces",
      { headers: workspaceAdminHeaders }
    );

    assert.equal(rejectedWorkspaceListByWorkspaceAdmin.status, 403);
    assert.equal(
      rejectedWorkspaceListByWorkspaceAdmin.body.error,
      "admin_role_required"
    );

    const rejectedWorkspaceDirectoryCsvByWorkspaceAdmin =
      await requestJsonAt<{ error: string }>(
        isolated.baseUrl,
        "/api/v1/tenants/auth-required-tenant/workspaces.csv",
        { headers: workspaceAdminHeaders }
      );

    assert.equal(rejectedWorkspaceDirectoryCsvByWorkspaceAdmin.status, 403);
    assert.equal(
      rejectedWorkspaceDirectoryCsvByWorkspaceAdmin.body.error,
      "admin_role_required"
    );

    const rejectedWorkspaceCreateByWorkspaceAdmin = await requestJsonAt<{
      error: string;
    }>(isolated.baseUrl, "/api/v1/tenants/auth-required-tenant/workspaces", {
      method: "POST",
      headers: workspaceAdminHeaders,
      body: {
        workspaceKey: "workspace-admin-created",
        displayName: "Workspace Admin Created"
      }
    });

    assert.equal(rejectedWorkspaceCreateByWorkspaceAdmin.status, 403);
    assert.equal(
      rejectedWorkspaceCreateByWorkspaceAdmin.body.error,
      "admin_role_required"
    );

    const rejectedTenantCreateByWorkspaceAdmin = await requestJsonAt<{
      error: string;
    }>(isolated.baseUrl, "/api/v1/platform/tenants", {
      method: "POST",
      headers: workspaceAdminHeaders,
      body: {
        tenantKey: "workspace-admin-tenant",
        displayName: "Workspace Admin Tenant"
      }
    });

    assert.equal(rejectedTenantCreateByWorkspaceAdmin.status, 403);
    assert.equal(
      rejectedTenantCreateByWorkspaceAdmin.body.error,
      "admin_role_required"
    );

    const rejectedProfilesOnAdminRole = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      "/api/v1/admin/users",
      {
        method: "POST",
        headers: adminHeaders,
        body: {
          username: "profiles.on.admin",
          password: "profiles-on-admin-secret",
          roleAssignments: [
            {
              role: "workspace_admin",
              tenantKey: "auth-required-tenant",
              workspaceKey: "auth-required-workspace",
              monitorProfiles: [
                {
                  profileId: "invalid-admin-profile",
                  label: "Invalid",
                  settings: {},
                  filters: [],
                  filtersEnabled: {}
                }
              ]
            }
          ]
        }
      }
    );
    assert.equal(rejectedProfilesOnAdminRole.status, 400);
    assert.equal(
      rejectedProfilesOnAdminRole.body.error,
      "admin_monitor_profiles_invalid"
    );

    const rejectedReadOnlyTenantAdmin = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      "/api/v1/admin/users",
      {
        method: "POST",
        headers: adminHeaders,
        body: {
          username: "read.only.tenant.admin",
          password: "read-only-tenant-secret",
          roleAssignments: [
            {
              role: "tenant_admin",
              accessMode: "RO",
              tenantKey: "auth-required-tenant"
            }
          ]
        }
      }
    );
    assert.equal(rejectedReadOnlyTenantAdmin.status, 400);
    assert.equal(
      rejectedReadOnlyTenantAdmin.body.error,
      "admin_role_access_mode_invalid"
    );

    const groupMonitor = await requestJsonAt<{
      adminUser: { username: string; customTexts: Record<string, string> };
      roleAssignments: Array<{
        role: string;
        groupKey: string | null;
        monitorProfiles: Array<{
          profileId: string;
          label: string;
          settings: { view: string; unitColumn: string };
          filters: Array<{
            target: string;
            value: string | string[];
            not: boolean;
          }>;
        }>;
      }>;
    }>(isolated.baseUrl, "/api/v1/admin/users", {
      method: "POST",
      headers: adminHeaders,
      body: {
        username: "Group.Required.Monitor",
        displayName: "Group Required Monitor",
        password: "group-required-secret",
        customTexts: {
          gm_headline: "Scoped group monitor",
          gm_control_pause: "Hold tests"
        },
        roleAssignments: [
          {
            role: "group_monitor",
            tenantKey: "auth-required-tenant",
            workspaceKey: "auth-required-workspace",
            groupKey: "group:allowed",
            monitorProfiles: [
              {
                profileId: "allowed-only",
                label: "Allowed Group",
                settings: {
                  blockColumn: "hide",
                  unitColumn: "show",
                  view: "small",
                  groupColumn: "show",
                  bookletColumn: "hide",
                  bookletStatesColumns: "level",
                  autoselectNextBlock: "no"
                },
                filters: [
                  {
                    target: "groupName",
                    value: "group:allowed",
                    subValue: null,
                    label: "Allowed group only",
                    type: "equal",
                    not: true
                  },
                  {
                    target: "state",
                    value: ["error", "connection_lost", "focus_lost", "idle"],
                    subValue: null,
                    label: "Hide attention states",
                    type: "equal",
                    not: false
                  }
                ],
                filtersEnabled: { pending: "yes", locked: "no" }
              }
            ]
          }
        ]
      }
    });

    assert.equal(groupMonitor.status, 201);
    assert.deepEqual(groupMonitor.body.adminUser.customTexts, {
      gm_headline: "Scoped group monitor",
      gm_control_pause: "Hold tests"
    });
    assert.equal(groupMonitor.body.roleAssignments[0]?.role, "group_monitor");
    assert.equal(groupMonitor.body.roleAssignments[0]?.groupKey, "group:allowed");
    assert.equal(
      groupMonitor.body.roleAssignments[0]?.monitorProfiles[0]?.profileId,
      "allowed-only"
    );
    assert.equal(
      groupMonitor.body.roleAssignments[0]?.monitorProfiles[0]?.settings.view,
      "small"
    );
    assert.deepEqual(
      groupMonitor.body.roleAssignments[0]?.monitorProfiles[0]?.filters[1]?.value,
      ["error", "connection_lost", "focus_lost", "idle"]
    );

    const invalidMonitorProfileEnum = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      "/api/v1/admin/users",
      {
        method: "POST",
        headers: adminHeaders,
        body: {
          username: "invalid-monitor-profile",
          displayName: "Invalid Monitor Profile",
          password: "invalid-monitor-profile-secret",
          roleAssignments: [
            {
              role: "group_monitor",
              tenantKey: "auth-required-tenant",
              workspaceKey: "auth-required-workspace",
              groupKey: "group:allowed",
              monitorProfiles: [
                {
                  profileId: "invalid-view",
                  settings: { view: "wide" },
                  filters: [],
                  filtersEnabled: {}
                }
              ]
            }
          ]
        }
      }
    );
    assert.equal(invalidMonitorProfileEnum.status, 400);
    assert.equal(
      invalidMonitorProfileEnum.body.error,
      "admin_monitor_profiles_invalid"
    );

    const invalidMonitorProfileStateArray = await requestJsonAt<{
      error: string;
    }>(isolated.baseUrl, "/api/v1/admin/users", {
      method: "POST",
      headers: adminHeaders,
      body: {
        username: "invalid-monitor-profile-state-array",
        displayName: "Invalid Monitor Profile State Array",
        password: "invalid-monitor-profile-state-array-secret",
        roleAssignments: [
          {
            role: "group_monitor",
            tenantKey: "auth-required-tenant",
            workspaceKey: "auth-required-workspace",
            groupKey: "group:allowed",
            monitorProfiles: [
              {
                profileId: "invalid-state-array",
                settings: {},
                filters: [
                  {
                    target: "state",
                    value: ["error", "unknown"],
                    subValue: null,
                    label: "Invalid states",
                    type: "equal",
                    not: false
                  }
                ],
                filtersEnabled: {}
              }
            ]
          }
        ]
      }
    });
    assert.equal(invalidMonitorProfileStateArray.status, 400);
    assert.equal(
      invalidMonitorProfileStateArray.body.error,
      "admin_monitor_profiles_invalid"
    );

    const groupMonitorSignIn = await requestJsonAt<{
      adminUser: { customTexts: Record<string, string> };
      sessionToken: string;
      roleAssignments: Array<{
        monitorProfiles: Array<{ profileId: string; filters: unknown[] }>;
      }>;
    }>(
      isolated.baseUrl,
      "/api/v1/admin/auth/sign-in",
      {
        method: "POST",
        body: {
          username: "group.required.monitor",
          password: "group-required-secret"
        }
      }
    );
    const groupMonitorHeaders = {
      authorization: `Bearer ${groupMonitorSignIn.body.sessionToken}`
    };
    assert.deepEqual(
      groupMonitorSignIn.body.adminUser.customTexts,
      {
        gm_headline: "Scoped group monitor",
        gm_control_pause: "Hold tests"
      }
    );
    assert.deepEqual(
      groupMonitorSignIn.body.roleAssignments[0]?.monitorProfiles.map(
        profile => profile.profileId
      ),
      ["allowed-only"]
    );
    assert.equal(
      groupMonitorSignIn.body.roleAssignments[0]?.monitorProfiles[0]?.filters.length,
      2
    );

    const groupMonitorOpenRuns = await requestJsonAt<{ items: unknown[] }>(
      isolated.baseUrl,
      "/api/v1/tenants/auth-required-tenant/workspaces/auth-required-workspace/monitor/open-runs",
      { headers: groupMonitorHeaders }
    );
    assert.equal(groupMonitorOpenRuns.status, 200);
    assert.deepEqual(groupMonitorOpenRuns.body.items, []);

    const rejectedOtherGroupQuery = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      "/api/v1/tenants/auth-required-tenant/workspaces/auth-required-workspace/monitor/open-runs?groupKey=group%3Aother",
      { headers: groupMonitorHeaders }
    );
    assert.equal(rejectedOtherGroupQuery.status, 403);
    assert.equal(
      rejectedOtherGroupQuery.body.error,
      "monitor_group_access_required"
    );

    const allowedStudyGroup = await requestJsonAt<unknown>(
      isolated.baseUrl,
      "/api/v1/tenants/auth-required-tenant/workspaces/auth-required-workspace/study-monitor/groups/group%3Aallowed",
      { headers: groupMonitorHeaders }
    );
    assert.equal(
      allowedStudyGroup.status,
      404,
      "An allowed empty group reaches the study-monitor handler instead of failing authorization."
    );

    const rejectedOtherStudyGroup = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      "/api/v1/tenants/auth-required-tenant/workspaces/auth-required-workspace/study-monitor/groups/group%3Aother",
      { headers: groupMonitorHeaders }
    );
    assert.equal(rejectedOtherStudyGroup.status, 403);
    assert.equal(rejectedOtherStudyGroup.body.error, "admin_role_required");

    const rejectedSummaryByGroupMonitor = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      "/api/v1/tenants/auth-required-tenant/workspaces/auth-required-workspace/study-monitor/summary",
      { headers: groupMonitorHeaders }
    );
    assert.equal(rejectedSummaryByGroupMonitor.status, 403);
    assert.equal(rejectedSummaryByGroupMonitor.body.error, "admin_role_required");

    const rejectedOverviewByGroupMonitor = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      "/api/v1/tenants/auth-required-tenant/workspaces/auth-required-workspace",
      { headers: groupMonitorHeaders }
    );
    assert.equal(rejectedOverviewByGroupMonitor.status, 403);
    assert.equal(rejectedOverviewByGroupMonitor.body.error, "admin_role_required");

    const rejectedUnknownRunByGroupMonitor = await issueMonitorCommandAndExecuteAt<{
      error: string;
    }>(
      isolated.baseUrl,
      "/api/v1/tenants/auth-required-tenant/workspaces/auth-required-workspace/monitor/open-runs/not-in-group/commands",
      {
        method: "POST",
        headers: groupMonitorHeaders,
        body: { commandType: "pause", actorId: "group-monitor" }
      }
    );
    assert.equal(rejectedUnknownRunByGroupMonitor.status, 403);
    assert.equal(
      rejectedUnknownRunByGroupMonitor.body.error,
      "monitor_group_access_required"
    );

    const studyMonitor = await requestJsonAt<{
      roleAssignments: Array<{ role: string; groupKey: string | null }>;
    }>(isolated.baseUrl, "/api/v1/admin/users", {
      method: "POST",
      headers: adminHeaders,
      body: {
        username: "Study.Required.Monitor",
        displayName: "Study Required Monitor",
        password: "study-required-secret",
        roleAssignments: [
          {
            role: "study_monitor",
            tenantKey: "auth-required-tenant",
            workspaceKey: "auth-required-workspace"
          }
        ]
      }
    });
    assert.equal(studyMonitor.status, 201);
    assert.equal(studyMonitor.body.roleAssignments[0]?.role, "study_monitor");
    assert.equal(studyMonitor.body.roleAssignments[0]?.groupKey, null);

    const studyMonitorSignIn = await requestJsonAt<{ sessionToken: string }>(
      isolated.baseUrl,
      "/api/v1/admin/auth/sign-in",
      {
        method: "POST",
        body: {
          username: "study.required.monitor",
          password: "study-required-secret"
        }
      }
    );
    const studyMonitorHeaders = {
      authorization: `Bearer ${studyMonitorSignIn.body.sessionToken}`
    };
    const studyMonitorSummary = await requestJsonAt<unknown>(
      isolated.baseUrl,
      "/api/v1/tenants/auth-required-tenant/workspaces/auth-required-workspace/study-monitor/summary",
      { headers: studyMonitorHeaders }
    );
    assert.equal(studyMonitorSummary.status, 200);

    const rejectedOverviewByStudyMonitor = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      "/api/v1/tenants/auth-required-tenant/workspaces/auth-required-workspace",
      { headers: studyMonitorHeaders }
    );
    assert.equal(rejectedOverviewByStudyMonitor.status, 403);
    assert.equal(rejectedOverviewByStudyMonitor.body.error, "admin_role_required");

    const tenantAdmin = await requestJsonAt<CreateAdminUserResponse>(isolated.baseUrl, "/api/v1/admin/users", {
      method: "POST",
      headers: adminHeaders,
      body: {
        username: "Tenant.Required.Admin",
        displayName: "Tenant Required Admin",
        password: "tenant-required-secret",
        roleAssignments: [
          {
            role: "tenant_admin",
            tenantKey: "auth-required-tenant"
          }
        ]
      }
    });

    assert.equal(tenantAdmin.status, 201);
    assert.equal(tenantAdmin.body.adminUser.username, "tenant.required.admin");
    assert.equal(tenantAdmin.body.roleAssignments[0]?.role, "tenant_admin");

    const tenantAdminSignIn = await requestJsonAt<{ sessionToken: string }>(
      isolated.baseUrl,
      "/api/v1/admin/auth/sign-in",
      {
        method: "POST",
        body: {
          username: "tenant.required.admin",
          password: "tenant-required-secret"
        }
      }
    );
    assert.equal(tenantAdminSignIn.status, 200);
    const tenantAdminSessionToken = await completeRequiredAdminPasswordChangeAt(
      isolated.baseUrl,
      tenantAdminSignIn.body.sessionToken,
      "tenant.required.admin",
      "tenant-required-final-secret"
    );

    const tenantCreatedWorkspace = await requestJsonAt<{
      workspace: { workspaceKey: string };
    }>(isolated.baseUrl, "/api/v1/tenants/auth-required-tenant/workspaces", {
      method: "POST",
      headers: {
        authorization: `Bearer ${tenantAdminSessionToken}`
      },
      body: {
        workspaceKey: "tenant-admin-created",
        displayName: "Tenant Admin Created"
      }
    });

    assert.equal(tenantCreatedWorkspace.status, 201);
    assert.equal(
      tenantCreatedWorkspace.body.workspace.workspaceKey,
      "tenant-admin-created"
    );

    const tenantAdminWorkspaceList = await requestJsonAt<{
      items: Array<{ workspaceKey: string }>;
    }>(
      isolated.baseUrl,
      "/api/v1/tenants/auth-required-tenant/workspaces",
      {
        headers: {
          authorization: `Bearer ${tenantAdminSessionToken}`
        }
      }
    );

    assert.equal(tenantAdminWorkspaceList.status, 200);
    assert.equal(
      tenantAdminWorkspaceList.body.items.some(
        workspace => workspace.workspaceKey === "tenant-admin-created"
      ),
      true
    );

    const tenantAdminHeaders = {
      authorization: `Bearer ${tenantAdminSessionToken}`
    };
    const delegatedStudyMonitor = await requestJsonAt<{
      adminUser: { adminUserId: string; username: string };
      roleAssignments: Array<{ role: string; workspaceId: string | null }>;
    }>(isolated.baseUrl, "/api/v1/admin/users", {
      method: "POST",
      headers: tenantAdminHeaders,
      body: {
        username: "Tenant.Delegated.Monitor",
        displayName: "Tenant Delegated Monitor",
        password: "tenant-delegated-monitor-secret",
        roleAssignments: [
          {
            role: "study_monitor",
            tenantKey: "auth-required-tenant",
            workspaceKey: "auth-required-workspace"
          }
        ]
      }
    });

    assert.equal(delegatedStudyMonitor.status, 201);
    assert.equal(
      delegatedStudyMonitor.body.adminUser.username,
      "tenant.delegated.monitor"
    );
    assert.equal(
      delegatedStudyMonitor.body.roleAssignments[0]?.role,
      "study_monitor"
    );

    const rejectedPlatformAdminDelegation = await requestJsonAt<{
      error: string;
    }>(isolated.baseUrl, "/api/v1/admin/users", {
      method: "POST",
      headers: tenantAdminHeaders,
      body: {
        username: "Tenant.Cannot.Create.Platform",
        password: "tenant-cannot-create-platform-secret",
        roleAssignments: [{ role: "platform_admin" }]
      }
    });
    assert.equal(rejectedPlatformAdminDelegation.status, 403);
    assert.equal(
      rejectedPlatformAdminDelegation.body.error,
      "admin_delegation_scope_required"
    );

    const rejectedUnscopedUserDelegation = await requestJsonAt<{
      error: string;
    }>(isolated.baseUrl, "/api/v1/admin/users", {
      method: "POST",
      headers: tenantAdminHeaders,
      body: {
        username: "Tenant.Cannot.Create.Unscoped",
        password: "tenant-cannot-create-unscoped-secret",
        roleAssignments: []
      }
    });
    assert.equal(rejectedUnscopedUserDelegation.status, 403);
    assert.equal(
      rejectedUnscopedUserDelegation.body.error,
      "admin_delegation_scope_required"
    );

    await requestJsonAt(isolated.baseUrl, "/api/v1/platform/tenants", {
      method: "POST",
      headers: adminHeaders,
      body: {
        tenantKey: "other-admin-tenant",
        displayName: "Other Admin Tenant"
      }
    });
    await requestJsonAt(
      isolated.baseUrl,
      "/api/v1/tenants/other-admin-tenant/workspaces",
      {
        method: "POST",
        headers: adminHeaders,
        body: {
          workspaceKey: "other-admin-workspace",
          displayName: "Other Admin Workspace"
        }
      }
    );
    const delegatedView = "/api/v1/admin/auth/current-session?view=original-delegated-administration";
    const tenantDelegation = await requestJsonAt<GetAdminCurrentSessionResponse>(
      isolated.baseUrl, delegatedView, { headers: tenantAdminHeaders }
    );
    assert.equal(tenantDelegation.status, 200);
    assert.deepEqual(
      tenantDelegation.body.delegatedWorkspaceChoices?.map(choice => choice.workspaceKey).sort(),
      tenantAdminWorkspaceList.body.items.map(workspace => workspace.workspaceKey).sort()
    );
    assert.ok(tenantDelegation.body.delegatedWorkspaceChoices?.every(choice =>
      choice.tenantKey === "auth-required-tenant" && choice.roles.includes("workspace_admin")));
    const rootDelegation = await requestJsonAt<GetAdminCurrentSessionResponse>(
      isolated.baseUrl, delegatedView, { headers: adminHeaders }
    );
    assert.equal(rootDelegation.status, 200);
    assert.deepEqual(rootDelegation.body.delegatedWorkspaceChoices, []);
    const unauthenticatedDelegation = await requestJsonAt(isolated.baseUrl, delegatedView);
    assert.equal(unauthenticatedDelegation.status, 401);
    const rejectedCrossTenantDelegation = await requestJsonAt<{
      error: string;
    }>(isolated.baseUrl, "/api/v1/admin/users", {
      method: "POST",
      headers: tenantAdminHeaders,
      body: {
        username: "Tenant.Cannot.Create.Cross.Scope",
        password: "tenant-cannot-create-cross-scope-secret",
        roleAssignments: [
          {
            role: "study_monitor",
            tenantKey: "other-admin-tenant",
            workspaceKey: "other-admin-workspace"
          }
        ]
      }
    });
    assert.equal(rejectedCrossTenantDelegation.status, 403);
    assert.equal(
      rejectedCrossTenantDelegation.body.error,
      "admin_delegation_scope_required"
    );

    const rejectedDelegationDirectoryCheck = await requestJsonAt<{
      items: Array<{ adminUser: { username: string } }>;
    }>(
      isolated.baseUrl,
      "/api/v1/admin/users?username=tenant.cannot",
      { headers: adminHeaders }
    );
    assert.equal(rejectedDelegationDirectoryCheck.status, 200);
    assert.deepEqual(rejectedDelegationDirectoryCheck.body.items, []);

    const tenantAdminDirectory = await requestJsonAt<{
      items: Array<{ adminUser: { username: string } }>;
    }>(isolated.baseUrl, "/api/v1/admin/users", {
      headers: tenantAdminHeaders
    });
    assert.equal(tenantAdminDirectory.status, 200);
    assert.equal(
      tenantAdminDirectory.body.items.some(
        item => item.adminUser.username === "tenant.delegated.monitor"
      ),
      true
    );
    assert.equal(
      tenantAdminDirectory.body.items.some(
        item => item.adminUser.username === "required.admin"
      ),
      false
    );

    const workspaceDelegatedMonitor = await requestJsonAt<{
      adminUser: { adminUserId: string; username: string };
      roleAssignments: Array<{ role: string; groupKey: string | null }>;
    }>(isolated.baseUrl, "/api/v1/admin/users", {
      method: "POST",
      headers: workspaceAdminHeaders,
      body: {
        username: "Workspace.Delegated.Monitor",
        password: "workspace-delegated-monitor-secret",
        roleAssignments: [
          {
            role: "group_monitor",
            tenantKey: "auth-required-tenant",
            workspaceKey: "auth-required-workspace",
            groupKey: "group:delegated"
          }
        ]
      }
    });
    assert.equal(workspaceDelegatedMonitor.status, 201);
    assert.equal(
      workspaceDelegatedMonitor.body.roleAssignments[0]?.role,
      "group_monitor"
    );
    assert.equal(
      workspaceDelegatedMonitor.body.roleAssignments[0]?.groupKey,
      "group:delegated"
    );

    const rejectedWorkspaceAdminDelegation = await requestJsonAt<{
      error: string;
    }>(isolated.baseUrl, "/api/v1/admin/users", {
      method: "POST",
      headers: workspaceAdminHeaders,
      body: {
        username: "Workspace.Cannot.Create.Admin",
        password: "workspace-cannot-create-admin-secret",
        roleAssignments: [
          {
            role: "workspace_admin",
            tenantKey: "auth-required-tenant",
            workspaceKey: "auth-required-workspace"
          }
        ]
      }
    });
    assert.equal(rejectedWorkspaceAdminDelegation.status, 403);
    assert.equal(
      rejectedWorkspaceAdminDelegation.body.error,
      "admin_delegation_scope_required"
    );

    const rejectedCrossWorkspaceDelegation = await requestJsonAt<{
      error: string;
    }>(isolated.baseUrl, "/api/v1/admin/users", {
      method: "POST",
      headers: workspaceAdminHeaders,
      body: {
        username: "Workspace.Cannot.Create.Cross.Scope",
        password: "workspace-cannot-create-cross-scope-secret",
        roleAssignments: [
          {
            role: "system_check",
            tenantKey: "auth-required-tenant",
            workspaceKey: "tenant-admin-created"
          }
        ]
      }
    });
    assert.equal(rejectedCrossWorkspaceDelegation.status, 403);
    assert.equal(
      rejectedCrossWorkspaceDelegation.body.error,
      "admin_delegation_scope_required"
    );

    const workspaceAdminDirectory = await requestJsonAt<{
      items: Array<{ adminUser: { username: string } }>;
    }>(isolated.baseUrl, "/api/v1/admin/users", {
      headers: workspaceAdminHeaders
    });
    assert.equal(workspaceAdminDirectory.status, 200);
    assert.equal(
      workspaceAdminDirectory.body.items.some(
        item => item.adminUser.username === "workspace.delegated.monitor"
      ),
      true
    );
    assert.equal(
      workspaceAdminDirectory.body.items.some(
        item => item.adminUser.username === "tenant.required.admin"
      ),
      false
    );

    const delegatedMonitorPasswordReset = await requestJsonAt<{
      adminUser: { username: string };
    }>(
      isolated.baseUrl,
      `/api/v1/admin/users/${workspaceDelegatedMonitor.body.adminUser.adminUserId}/password`,
      {
        method: "POST",
        headers: workspaceAdminHeaders,
        body: { password: "workspace-delegated-monitor-reset" }
      }
    );
    assert.equal(delegatedMonitorPasswordReset.status, 200);
    assert.equal(
      delegatedMonitorPasswordReset.body.adminUser.username,
      "workspace.delegated.monitor"
    );

    const readOnlyDirectory = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      "/api/v1/admin/users",
      { headers: readOnlyHeaders }
    );
    assert.equal(readOnlyDirectory.status, 403);
    assert.equal(readOnlyDirectory.body.error, "admin_role_required");

    const tenantAdminSessions = await requestJsonAt<{
      items: Array<{ adminUser: { username: string } }>;
    }>(isolated.baseUrl, "/api/v1/admin/auth/sessions", {
      headers: tenantAdminHeaders
    });
    assert.equal(tenantAdminSessions.status, 200);
    assert.equal(
      tenantAdminSessions.body.items.some(
        item => item.adminUser.username === "tenant.required.admin"
      ),
      true
    );
    assert.equal(
      tenantAdminSessions.body.items.some(
        item => item.adminUser.username === "required.admin"
      ),
      false
    );

    const tenantAdminAudit = await requestJsonAt<{
      items: Array<{
        eventType: string;
        subjectAdminUserId: string | null;
      }>;
    }>(isolated.baseUrl, "/api/v1/admin/audit-events", {
      headers: tenantAdminHeaders
    });
    assert.equal(tenantAdminAudit.status, 200);
    assert.equal(
      tenantAdminAudit.body.items.some(
        item =>
          item.eventType === "admin_user_created" &&
          item.subjectAdminUserId ===
            delegatedStudyMonitor.body.adminUser.adminUserId
      ),
      true
    );
    assert.equal(
      tenantAdminAudit.body.items.some(
        item => item.eventType === "admin_user_bootstrapped"
      ),
      false
    );

    const platformAdminDirectory = await requestJsonAt<{
      items: Array<{
        adminUser: { adminUserId: string; username: string };
      }>;
    }>(isolated.baseUrl, "/api/v1/admin/users?username=required.admin", {
      headers: adminHeaders
    });
    assert.equal(platformAdminDirectory.status, 200);
    const platformAdmin = platformAdminDirectory.body.items.find(
      item => item.adminUser.username === "required.admin"
    );
    assert.ok(platformAdmin);

    const rejectedHigherScopeDeletion = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      `/api/v1/admin/users/${platformAdmin.adminUser.adminUserId}`,
      { method: "DELETE", headers: tenantAdminHeaders }
    );
    assert.equal(rejectedHigherScopeDeletion.status, 403);
    assert.equal(
      rejectedHigherScopeDeletion.body.error,
      "admin_delegation_scope_required"
    );

    const delegatedDeletion = await requestJsonAt<{
      adminUserId: string;
      deletedRoleAssignmentCount: number;
    }>(
      isolated.baseUrl,
      `/api/v1/admin/users/${delegatedStudyMonitor.body.adminUser.adminUserId}`,
      { method: "DELETE", headers: tenantAdminHeaders,
        body: { confirmationPassword: "tenant-required-final-secret" } }
    );
    assert.equal(delegatedDeletion.status, 200);
    assert.equal(
      delegatedDeletion.body.adminUserId,
      delegatedStudyMonitor.body.adminUser.adminUserId
    );
    assert.equal(delegatedDeletion.body.deletedRoleAssignmentCount, 1);

    const deletionScopedAdmin = await requestJsonAt<{
      adminUser: { adminUserId: string };
      roleAssignments: Array<{ workspaceId: string | null }>;
    }>(isolated.baseUrl, "/api/v1/admin/users", {
      method: "POST",
      headers: adminHeaders,
      body: {
        username: "Deletion.Scoped.Admin",
        password: "deletion-scoped-admin-secret",
        roleAssignments: [
          {
            role: "workspace_admin",
            tenantKey: "other-admin-tenant",
            workspaceKey: "other-admin-workspace"
          }
        ]
      }
    });
    assert.equal(deletionScopedAdmin.status, 201);
    assert.ok(deletionScopedAdmin.body.roleAssignments[0]?.workspaceId);

    const deletionSourcePackage = await requestJsonAt<{
      sourcePackage: { sourcePackageId: string };
    }>(
      isolated.baseUrl,
      "/api/v1/tenants/other-admin-tenant/workspaces/other-admin-workspace/source-packages",
      {
        method: "POST",
        headers: adminHeaders,
        body: {
          fileName: "workspace-deletion-fixture.txt",
          mediaType: "text/plain",
          sourceDocument: "Workspace deletion fixture"
        }
      }
    );
    assert.equal(deletionSourcePackage.status, 201);

    for (const headers of [tenantAdminHeaders, workspaceAdminHeaders]) {
      const rejectedWorkspaceDeletion = await requestJsonAt<{ error: string }>(
        isolated.baseUrl,
        "/api/v1/tenants/other-admin-tenant/workspaces/other-admin-workspace",
        {
          method: "DELETE",
          headers,
          body: { confirmation: "other-admin-workspace" }
        }
      );
      assert.equal(rejectedWorkspaceDeletion.status, 403);
      assert.equal(rejectedWorkspaceDeletion.body.error, "admin_role_required");
    }

    const mismatchedWorkspaceDeletion = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      "/api/v1/tenants/other-admin-tenant/workspaces/other-admin-workspace",
      {
        method: "DELETE",
        headers: adminHeaders,
        body: { confirmation: "wrong-workspace" }
      }
    );
    assert.equal(mismatchedWorkspaceDeletion.status, 400);
    assert.equal(
      mismatchedWorkspaceDeletion.body.error,
      "workspace_delete_confirmation_mismatch"
    );
    const workspaceAfterMismatch = await requestJsonAt<{
      workspaceOverview: { workspace: { workspaceKey: string } };
    }>(
      isolated.baseUrl,
      "/api/v1/tenants/other-admin-tenant/workspaces/other-admin-workspace",
      { headers: adminHeaders }
    );
    assert.equal(workspaceAfterMismatch.status, 200);

    const deletedWorkspace = await requestJsonAt<{
      deletion: {
        workspace: { workspaceKey: string };
        counts: Record<string, number>;
      };
    }>(
      isolated.baseUrl,
      "/api/v1/tenants/other-admin-tenant/workspaces/other-admin-workspace",
      {
        method: "DELETE",
        headers: adminHeaders,
        body: { confirmation: "other-admin-workspace", confirmationPassword: "required-secret" }
      }
    );
    assert.equal(deletedWorkspace.status, 200);
    assert.equal(
      deletedWorkspace.body.deletion.workspace.workspaceKey,
      "other-admin-workspace"
    );
    assert.equal(deletedWorkspace.body.deletion.counts.deletedWorkspaceCount, 1);
    assert.equal(
      deletedWorkspace.body.deletion.counts.deletedAdminRoleAssignmentCount,
      1
    );
    assert.equal(
      deletedWorkspace.body.deletion.counts.deletedSourcePackageCount,
      1
    );
    assert.ok(
      deletedWorkspace.body.deletion.counts.deletedActivityEventCount >= 2
    );

    const missingDeletedWorkspace = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      "/api/v1/tenants/other-admin-tenant/workspaces/other-admin-workspace",
      { headers: adminHeaders }
    );
    assert.equal(missingDeletedWorkspace.status, 404);
    assert.equal(missingDeletedWorkspace.body.error, "workspace_not_found");

    const deletedWorkspaceRoleDirectory = await requestJsonAt<{
      items: Array<{ roleAssignments: unknown[] }>;
    }>(isolated.baseUrl, "/api/v1/admin/users?username=deletion.scoped.admin", {
      headers: adminHeaders
    });
    assert.equal(deletedWorkspaceRoleDirectory.status, 200);
    assert.deepEqual(
      deletedWorkspaceRoleDirectory.body.items[0]?.roleAssignments,
      []
    );

    const workspaceDeletionAudit = await requestJsonAt<{
      items: Array<{
        eventType: string;
        actorAdminUserId: string | null;
        details: Record<string, unknown>;
      }>;
    }>(isolated.baseUrl, "/api/v1/admin/audit-events?eventType=workspace_deleted", {
      headers: adminHeaders
    });
    assert.equal(workspaceDeletionAudit.status, 200);
    assert.equal(workspaceDeletionAudit.body.items.length, 1);
    assert.equal(
      workspaceDeletionAudit.body.items[0]?.details.workspaceKey,
      "other-admin-workspace"
    );
    assert.ok(workspaceDeletionAudit.body.items[0]?.actorAdminUserId);

    const expireTenantAdmin = requestJsonAt(
      isolated.baseUrl, `/api/v1/admin/users/${tenantAdmin.body.adminUser.adminUserId}`,
      { method: "PATCH", headers: adminHeaders, body: { validTo: expiredWindow } }
    );
    try {
      await Promise.race([windowSaved, expireTenantAdmin.then(() => assert.fail("Expected a persisted access window"))]);
      const currentSession = "/api/v1/admin/auth/current-session";
      const legacyView = await requestJsonAt<GetAdminCurrentSessionResponse>(
        isolated.baseUrl, currentSession, { headers: tenantAdminHeaders }
      );
      assert.equal(legacyView.status, 200);
      assert.equal(legacyView.body.delegatedWorkspaceChoices, undefined);
      for (const path of [delegatedView, currentSession + "?view=original-workspace-starter&delegatedWorkspaces=1"]) {
        const denied = await requestJsonAt<ApiErrorResponse>(isolated.baseUrl, path, { headers: tenantAdminHeaders });
        assert.equal(denied.status, 401);
        assert.equal(denied.body.error, "admin_session_invalid");
      }
    } finally {
      resumeWindowUpdate();
      assert.equal((await expireTenantAdmin).status, 200);
    }
    const deniedAfterRevocation = await requestJsonAt<ApiErrorResponse>(
      isolated.baseUrl, "/api/v1/admin/users", { headers: tenantAdminHeaders }
    );
    assert.equal(deniedAfterRevocation.status, 401);
  } finally {
    await closeServer(isolated.server);
  }
}
