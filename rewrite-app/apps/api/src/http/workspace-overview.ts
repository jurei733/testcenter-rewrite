import type { FirstSliceServices } from "@testcenter-rewrite-app/application";
import type {
  DeleteWorkspaceRequest,
  DeleteWorkspaceResponse,
  GetWorkspaceFileContextResponse,
  GetWorkspaceOverviewResponse,
  UpdateWorkspaceRequest,
  UpdateWorkspaceResponse
} from "@testcenter-rewrite-app/contracts";
import type { RouteRuntime } from "../index.js";
import { requireBearerToken } from "./bearer-token.js";
import { operatorAdminUserIdByRequest } from "./monitor-access.js";
import { decodeRouteGroup } from "./query.js";
import type { HttpRequest } from "./request.js";
import { sendCsv, sendError, sendJson } from "./responses.js";

type WorkspaceOverviewRequest = HttpRequest & {
  services: Pick<FirstSliceServices, "platform" | "workspaceAdminRead">;
  runtime: RouteRuntime;
  readRequestJsonBody: <T>() => Promise<T>;
  workspaceOverviewMatch: RegExpExecArray | null;
  workspaceOverviewCsvExportMatch: RegExpExecArray | null;
};

export async function handleWorkspaceOverviewHttp(input: WorkspaceOverviewRequest): Promise<boolean> {
  const {
    request,
    response,
    url,
    services,
    runtime,
    readRequestJsonBody,
    workspaceOverviewMatch,
    workspaceOverviewCsvExportMatch
  } = input;

  if (request.method === "PATCH" && workspaceOverviewMatch?.groups) {
    const tenantKey = decodeRouteGroup(workspaceOverviewMatch.groups.tenantKey);
    const workspaceKey = decodeRouteGroup(
      workspaceOverviewMatch.groups.workspaceKey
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

    const body = await readRequestJsonBody<UpdateWorkspaceRequest>();
    const workspace = await services.platform.updateWorkspace({
      tenantKey,
      workspaceKey,
      displayName: body.displayName,
      actorId: operatorAdminUserIdByRequest.get(request)
    });
    sendJson<UpdateWorkspaceResponse>(response, 200, { workspace });
    return true;
  }

  if (request.method === "DELETE" && workspaceOverviewMatch?.groups) {
    const tenantKey = decodeRouteGroup(workspaceOverviewMatch.groups.tenantKey);
    const workspaceKey = decodeRouteGroup(
      workspaceOverviewMatch.groups.workspaceKey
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

    // These irreversible operations always require an active platform
    // administrator, including when general diagnostic-route auth is off.
    const sessionToken = requireBearerToken(request, response);
    if (!sessionToken) return true;
    const body = await readRequestJsonBody<DeleteWorkspaceRequest>();
    const deletion = await services.platform.deleteWorkspace({
      sessionToken,
      tenantKey,
      workspaceKey,
      confirmation: body.confirmation,
      confirmationPassword: body.confirmationPassword
    });
    sendJson<DeleteWorkspaceResponse>(response, 200, { deletion });
    return true;
  }

  if (request.method === "GET" && workspaceOverviewCsvExportMatch?.groups) {
    const tenantKey = decodeRouteGroup(
      workspaceOverviewCsvExportMatch.groups.tenantKey
    );
    const workspaceKey = decodeRouteGroup(
      workspaceOverviewCsvExportMatch.groups.workspaceKey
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

    const csv = await services.workspaceAdminRead.exportWorkspaceOverviewCsv({
      tenantKey,
      workspaceKey
    });
    sendCsv(response, 200, `${workspaceKey}-workspace-overview.csv`, csv);
    return true;
  }

  if (request.method === "GET" && workspaceOverviewMatch?.groups) {
    const tenantKey = decodeRouteGroup(workspaceOverviewMatch.groups.tenantKey);
    const workspaceKey = decodeRouteGroup(
      workspaceOverviewMatch.groups.workspaceKey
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

    // The original file view binds the current workspace and reads its
    // statistics from the file catalog. It needs no runtime projection.
    if (runtime.config.originalUiVersion && url.searchParams.get('view') === 'original-workspace-files') {
      const workspaceOverview = await services.workspaceAdminRead.getWorkspaceFileContext({tenantKey, workspaceKey});
      sendJson<GetWorkspaceFileContextResponse>(response, 200, {workspaceOverview});
      return true;
    }
    const workspaceOverview =
      await services.workspaceAdminRead.getWorkspaceOverview({
        tenantKey,
        workspaceKey
      });
    sendJson<GetWorkspaceOverviewResponse>(response, 200, {
      workspaceOverview
    });
    return true;
  }
  return false;
}
