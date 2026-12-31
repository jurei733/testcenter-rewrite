import type { FirstSliceServices } from "@testcenter-rewrite-app/application";
import { selectOriginalReportFormat } from "@testcenter-rewrite-app/contracts";
import type {
  DeleteSystemCheckReportsRequest,
  DeleteSystemCheckReportsResponse,
  GetSystemCheckReportStatisticsResponse,
  GetSystemCheckResponse,
  ImportSystemCheckReportRequest,
  ImportSystemCheckReportResponse,
  ListSystemCheckReportsResponse,
  ListSystemChecksResponse,
  SaveSystemCheckReportRequest,
  SaveSystemCheckReportResponse
} from "@testcenter-rewrite-app/contracts";
import type { SystemCheckRoleReader, WorkspaceReadAccess } from "./workspace-access.js";
import { selectedSystemCheckIds } from "../original-workspace-http.js";
import { readBearerToken } from "./bearer-token.js";
import { decodeRouteGroup, parseSystemCheckReportQuery } from "./query.js";
import type { HttpRequest } from "./request.js";
import {
  buildAttachmentContentDisposition,
  sendAsset,
  sendCsv,
  sendError,
  sendJson
} from "./responses.js";
import {
  systemCheckDetailPattern,
  systemCheckListPattern,
  type ResultExportMatch,
  systemCheckReportExportPattern,
  systemCheckReportImportPattern,
  systemCheckReportJsonExportPattern,
  systemCheckReportListPattern,
  systemCheckReportSavePattern,
  systemCheckReportStatisticsPattern
} from "./route-patterns.js";
import {
  hasSystemCheckAccess,
  listSystemCheckRoleAssignments,
  verifyCurrentWorkspaceReadAccess
} from "./workspace-access.js";

type SystemChecksRequest = HttpRequest & {
  resultExport: ResultExportMatch;
  services: Pick<FirstSliceServices, "adminAuth" | "systemCheck" | "workspaceAdminRead" | "workspaceResults">;
  runtime: WorkspaceReadAccess & { repository: SystemCheckRoleReader };
  readRequestJsonBody: <T>() => Promise<T>;
};

export async function handleSystemChecksHttp(input: SystemChecksRequest): Promise<boolean> {
  const {
    request,
    response,
    pathname,
    url,
    services,
    runtime,
    readRequestJsonBody
  } = input;

  const systemCheckListMatch = systemCheckListPattern.exec(pathname);
  const systemCheckDetailMatch = systemCheckDetailPattern.exec(pathname);
  const systemCheckReportSaveMatch =
    systemCheckReportSavePattern.exec(pathname);
  const systemCheckReportListMatch =
    systemCheckReportListPattern.exec(pathname);
  const systemCheckReportStatisticsMatch =
    systemCheckReportStatisticsPattern.exec(pathname);
  const systemCheckReportImportMatch =
    systemCheckReportImportPattern.exec(pathname);
  const systemCheckReportCsvExportMatch =
    input.resultExport?.route.kind === "systemChecks" ? input.resultExport : null;
  const systemCheckReportJsonExportMatch =
    systemCheckReportJsonExportPattern.exec(pathname);
  const systemCheckReportExportMatch = systemCheckReportExportPattern.exec(pathname);
  if (request.method === "GET" && systemCheckListMatch?.groups) {
    const tenantKey = decodeRouteGroup(systemCheckListMatch.groups.tenantKey);
    const workspaceKey = decodeRouteGroup(
      systemCheckListMatch.groups.workspaceKey
    );
    if (!tenantKey || !workspaceKey) {
      sendError(
        response,
        400,
        "invalid_workspace_scope",
        "tenantKey and workspaceKey are required."
      );
      return true;
    }
    const items = await services.systemCheck.listSystemChecks({
      tenantKey,
      workspaceKey
    });
    sendJson<ListSystemChecksResponse>(response, 200, { items });
    return true;
  }

  if (request.method === "GET" && systemCheckDetailMatch?.groups) {
    const tenantKey = decodeRouteGroup(systemCheckDetailMatch.groups.tenantKey);
    const workspaceKey = decodeRouteGroup(
      systemCheckDetailMatch.groups.workspaceKey
    );
    const checkId = decodeRouteGroup(systemCheckDetailMatch.groups.checkId);
    if (!tenantKey || !workspaceKey || !checkId) {
      sendError(
        response,
        400,
        "invalid_system_check_scope",
        "tenantKey, workspaceKey, and checkId are required."
      );
      return true;
    }
    const systemCheck = await services.systemCheck.getSystemCheck({
      tenantKey,
      workspaceKey,
      checkId
    });
    sendJson<GetSystemCheckResponse>(response, 200, { systemCheck });
    return true;
  }

  if (request.method === "POST" && systemCheckReportSaveMatch?.groups) {
    const tenantKey = decodeRouteGroup(
      systemCheckReportSaveMatch.groups.tenantKey
    );
    const workspaceKey = decodeRouteGroup(
      systemCheckReportSaveMatch.groups.workspaceKey
    );
    const checkId = decodeRouteGroup(
      systemCheckReportSaveMatch.groups.checkId
    );
    if (!tenantKey || !workspaceKey || !checkId) {
      sendError(
        response,
        400,
        "invalid_system_check_scope",
        "tenantKey, workspaceKey, and checkId are required."
      );
      return true;
    }
    const sessionToken = readBearerToken(request);
    let authenticatedLoginName: string | undefined;
    if (sessionToken) {
      const { adminUser, roleAssignments } =
        await services.adminAuth.getCurrentSession({ sessionToken });
      if (
        !(await hasSystemCheckAccess({
          repository: runtime.repository,
          roleAssignments,
          tenantKey,
          workspaceKey
        }))
      ) {
        sendError(
          response,
          403,
          "admin_role_required",
          "The admin session does not have system-check access for this workspace.",
          { requiredRoles: ["system_check"] }
        );
        return true;
      }
      authenticatedLoginName = adminUser.username;
    } else if (
      (await listSystemCheckRoleAssignments(runtime.repository)).length > 0
    ) {
      sendError(
        response,
        401,
        "system_check_login_required",
        "A dedicated system-check login is required while system-check login mode is active."
      );
      return true;
    }
    const body = await readRequestJsonBody<SaveSystemCheckReportRequest>();
    const report = await services.systemCheck.saveSystemCheckReport({
      tenantKey,
      workspaceKey,
      checkId,
      keyPhrase: body.keyPhrase,
      authenticatedLoginName,
      title: body.title,
      responses: body.responses,
      environment: body.environment,
      network: body.network,
      questionnaire: body.questionnaire,
      unit: body.unit
    });
    sendJson<SaveSystemCheckReportResponse>(response, 201, { report });
    return true;
  }

  if (request.method === "POST" && systemCheckReportImportMatch?.groups) {
    const tenantKey = decodeRouteGroup(
      systemCheckReportImportMatch.groups.tenantKey
    );
    const workspaceKey = decodeRouteGroup(
      systemCheckReportImportMatch.groups.workspaceKey
    );
    if (!tenantKey || !workspaceKey) {
      sendError(
        response,
        400,
        "invalid_workspace_scope",
        "tenantKey and workspaceKey are required."
      );
      return true;
    }
    const body = await readRequestJsonBody<ImportSystemCheckReportRequest>();
    const result = await services.workspaceResults.importSystemCheckReport({
      tenantKey,
      workspaceKey,
      fileName: body.fileName,
      modifiedAt: body.modifiedAt,
      report: body.report
    });
    sendJson<ImportSystemCheckReportResponse>(
      response,
      result.disposition === "imported" ? 201 : 200,
      result
    );
    return true;
  }

  const postedCheckSelection = systemCheckReportCsvExportMatch?.posted;
  if (
    (request.method === "GET" || postedCheckSelection) &&
    (systemCheckReportListMatch?.groups ||
      systemCheckReportCsvExportMatch?.groups ||
      systemCheckReportJsonExportMatch?.groups ||
      systemCheckReportExportMatch?.groups)
  ) {
    const groups =
      systemCheckReportListMatch?.groups ??
      systemCheckReportCsvExportMatch?.groups ??
      systemCheckReportJsonExportMatch?.groups ??
      systemCheckReportExportMatch?.groups;
    const tenantKey = decodeRouteGroup(groups?.tenantKey);
    const workspaceKey = decodeRouteGroup(groups?.workspaceKey);
    if (!tenantKey || !workspaceKey) {
      sendError(
        response,
        400,
        "invalid_workspace_scope",
        "tenantKey and workspaceKey are required."
      );
      return true;
    }
    if (postedCheckSelection && url.searchParams.size) {
      sendError(response, 400, "system_check_report_query_invalid", "Supply the check selection in the request body only.");
      return true;
    }
    const selectedChecks: ReturnType<typeof parseSystemCheckReportQuery> = postedCheckSelection
      ? { ok: true, checkIds: selectedSystemCheckIds(await readRequestJsonBody<unknown>()) }
      : parseSystemCheckReportQuery(url, response);
    if (!selectedChecks.ok) return true;
    const limitValue = url.searchParams.get("limit")?.trim();
    const limit = limitValue ? Number.parseInt(limitValue, 10) : undefined;
    if (
      limitValue &&
      (!/^\d+$/.test(limitValue) || !limit || limit < 1 || limit > 500)
    ) {
      sendError(
        response,
        400,
        "system_check_report_limit_invalid",
        "System-check report limit must be an integer between 1 and 500."
      );
      return true;
    }
    const negotiatedFormat = systemCheckReportExportMatch?.groups
      ? selectOriginalReportFormat(request.headers.accept, "json") : null;
    if (systemCheckReportCsvExportMatch?.groups || negotiatedFormat === "csv") {
      const csv =
        await services.workspaceAdminRead.exportSystemCheckReportsCsv({
          tenantKey,
          workspaceKey,
          checkId: selectedChecks.checkId,
          checkIds: selectedChecks.checkIds,
          verifyCurrentAccess: verifyCurrentWorkspaceReadAccess(runtime, request, tenantKey, workspaceKey),
          limit
        });
      sendCsv(
        response,
        200,
        `${workspaceKey}-system-check-reports.csv`,
        csv
      );
      return true;
    }
    if (systemCheckReportJsonExportMatch?.groups || negotiatedFormat === "json") {
      const json =
        await services.workspaceAdminRead.exportSystemCheckReportsJson({
          tenantKey,
          workspaceKey,
          checkId: selectedChecks.checkId,
          checkIds: selectedChecks.checkIds,
          limit
        });
      sendAsset(
        response,
        200,
        "application/json; charset=utf-8",
        Buffer.from(json, "utf8"),
        {
          "cache-control": "private, no-store",
          "content-disposition": buildAttachmentContentDisposition(
            `${workspaceKey}-system-check-reports.json`
          )
        }
      );
      return true;
    }
    const items =
      await services.workspaceAdminRead.listSystemCheckReports({
        tenantKey,
        workspaceKey,
        checkId: selectedChecks.checkId,
        checkIds: selectedChecks.checkIds,
        limit
      });
    sendJson<ListSystemCheckReportsResponse>(response, 200, { items });
    return true;
  }

  if (request.method === "GET" && systemCheckReportStatisticsMatch?.groups) {
    const tenantKey = decodeRouteGroup(
      systemCheckReportStatisticsMatch.groups.tenantKey
    );
    const workspaceKey = decodeRouteGroup(
      systemCheckReportStatisticsMatch.groups.workspaceKey
    );
    if (!tenantKey || !workspaceKey) {
      sendError(
        response,
        400,
        "invalid_workspace_scope",
        "tenantKey and workspaceKey are required."
      );
      return true;
    }
    const selectedChecks = parseSystemCheckReportQuery(url, response);
    if (!selectedChecks.ok) return true;
    const items =
      await services.workspaceAdminRead.getSystemCheckReportStatistics({
        tenantKey,
        workspaceKey,
        checkId: selectedChecks.checkId,
        checkIds: selectedChecks.checkIds
      });
    sendJson<GetSystemCheckReportStatisticsResponse>(response, 200, { items });
    return true;
  }

  if (request.method === "DELETE" && systemCheckReportListMatch?.groups) {
    const tenantKey = decodeRouteGroup(systemCheckReportListMatch.groups.tenantKey);
    const workspaceKey = decodeRouteGroup(
      systemCheckReportListMatch.groups.workspaceKey
    );
    if (!tenantKey || !workspaceKey) {
      sendError(
        response,
        400,
        "invalid_workspace_scope",
        "tenantKey and workspaceKey are required."
      );
      return true;
    }
    const body = await readRequestJsonBody<DeleteSystemCheckReportsRequest>();
    const deletion = await services.workspaceResults.deleteSystemCheckReports({
      tenantKey,
      workspaceKey,
      checkIds: body.checkIds,
      confirmation: body.confirmation
    });
    sendJson<DeleteSystemCheckReportsResponse>(response, 200, { deletion });
    return true;
  }
  return false;
}
