import type { FirstSliceServices } from "@testcenter-rewrite-app/application";
import type { GetImportJobResponse, ListImportJobsResponse } from "@testcenter-rewrite-app/contracts";
import { parseImportJobListQuery } from "./import-query.js";
import { decodeRouteGroup } from "./query.js";
import type { HttpRequest } from "./request.js";
import { sendCsv, sendError, sendJson } from "./responses.js";

type ImportJobsRequest = HttpRequest & {
  services: { workspaceAdminRead: Pick<FirstSliceServices["workspaceAdminRead"],
    | "exportImportJobsCsv"
    | "getImportJobDetail"
    | "listImportJobs"
  > };
  importJobListMatch: RegExpExecArray | null;
  importJobDetailMatch: RegExpExecArray | null;
  importJobCsvExportMatch: RegExpExecArray | null;
};

export async function handleImportJobsHttp(input: ImportJobsRequest): Promise<boolean> {
  const {
    request,
    response,
    url,
    services,
    importJobListMatch,
    importJobDetailMatch,
    importJobCsvExportMatch
  } = input;

  if (request.method === "GET" && importJobListMatch?.groups) {
    const tenantKey = decodeRouteGroup(importJobListMatch.groups.tenantKey);
    const workspaceKey = decodeRouteGroup(importJobListMatch.groups.workspaceKey);
    if (!tenantKey || !workspaceKey) {
      sendError(
        response,
        400,
        "invalid_workspace_scope",
        "tenantKey and workspaceKey are required."
      );
      return true;
    }

    const query = parseImportJobListQuery(url, response);
    if (!query) {
      return true;
    }

    const items = await services.workspaceAdminRead.listImportJobs({
      tenantKey,
      workspaceKey,
      ...query
    });
    sendJson<ListImportJobsResponse>(response, 200, { items });
    return true;
  }

  if (request.method === "GET" && importJobCsvExportMatch?.groups) {
    const tenantKey = decodeRouteGroup(importJobCsvExportMatch.groups.tenantKey);
    const workspaceKey = decodeRouteGroup(
      importJobCsvExportMatch.groups.workspaceKey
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

    const query = parseImportJobListQuery(url, response);
    if (!query) {
      return true;
    }

    const csv = await services.workspaceAdminRead.exportImportJobsCsv({
      tenantKey,
      workspaceKey,
      ...query
    });
    sendCsv(response, 200, `${workspaceKey}-import-jobs.csv`, csv);
    return true;
  }

  if (request.method === "GET" && importJobDetailMatch?.groups) {
    const tenantKey = decodeRouteGroup(importJobDetailMatch.groups.tenantKey);
    const workspaceKey = decodeRouteGroup(importJobDetailMatch.groups.workspaceKey);
    const importJobId = decodeRouteGroup(importJobDetailMatch.groups.importJobId);
    if (!tenantKey || !workspaceKey || !importJobId) {
      sendError(
        response,
        400,
        "invalid_workspace_scope",
        "tenantKey, workspaceKey, and importJobId are required."
      );
      return true;
    }

    const importJobDetail = await services.workspaceAdminRead.getImportJobDetail({
      tenantKey,
      workspaceKey,
      importJobId
    });
    sendJson<GetImportJobResponse>(response, 200, { importJobDetail });
    return true;
  }
  return false;
}
