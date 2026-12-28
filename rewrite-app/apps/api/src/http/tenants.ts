import type { FirstSliceServices } from "@testcenter-rewrite-app/application";
import { productionApiRoutes } from "@testcenter-rewrite-app/contracts";
import type {
  CreateTenantRequest,
  CreateTenantResponse,
  CreateWorkspaceRequest,
  CreateWorkspaceResponse,
  ListTenantsResponse,
  ListWorkspacesResponse
} from "@testcenter-rewrite-app/contracts";
import { decodeRouteGroup } from "./query.js";
import type { HttpRequest } from "./request.js";
import { sendCsv, sendError, sendJson } from "./responses.js";
import { workspaceCreatePattern, workspaceDirectoryCsvExportPattern } from "./route-patterns.js";

type TenantsRequest = HttpRequest & {
  services: { platform: Pick<FirstSliceServices["platform"],
    | "createTenant"
    | "createWorkspace"
    | "exportTenantsCsv"
    | "exportWorkspacesCsv"
    | "listTenants"
    | "listWorkspaces"
  > };
  readRequestJsonBody: <T>() => Promise<T>;
};

export async function handleTenantsHttp(input: TenantsRequest): Promise<boolean> {
  const { request, response, pathname, services, readRequestJsonBody } = input;

  if (
    request.method === "GET" &&
    pathname === productionApiRoutes.platform.listTenants
  ) {
    const items = await services.platform.listTenants();
    sendJson<ListTenantsResponse>(response, 200, { items });
    return true;
  }

  if (
    request.method === "GET" &&
    pathname === productionApiRoutes.platform.exportTenantsCsv
  ) {
    const csv = await services.platform.exportTenantsCsv();
    sendCsv(response, 200, "tenants.csv", csv);
    return true;
  }

  if (
    request.method === "POST" &&
    pathname === productionApiRoutes.platform.createTenant
  ) {
    const body = await readRequestJsonBody<CreateTenantRequest>();
    const tenant = await services.platform.createTenant(body);
    sendJson<CreateTenantResponse>(response, 201, { tenant });
    return true;
  }

  const workspaceCreateMatch = workspaceCreatePattern.exec(pathname);
  const workspaceDirectoryCsvExportMatch =
    workspaceDirectoryCsvExportPattern.exec(pathname);
  if (request.method === "GET" && workspaceCreateMatch?.groups) {
    const tenantKey = decodeRouteGroup(workspaceCreateMatch.groups.tenantKey);
    if (!tenantKey) {
      sendError(response, 400, "invalid_tenant_key", "tenantKey is required.");
      return true;
    }

    const items = await services.platform.listWorkspaces({ tenantKey });
    sendJson<ListWorkspacesResponse>(response, 200, { items });
    return true;
  }

  if (request.method === "GET" && workspaceDirectoryCsvExportMatch?.groups) {
    const tenantKey = decodeRouteGroup(
      workspaceDirectoryCsvExportMatch.groups.tenantKey
    );
    if (!tenantKey) {
      sendError(response, 400, "invalid_tenant_key", "tenantKey is required.");
      return true;
    }

    const csv = await services.platform.exportWorkspacesCsv({ tenantKey });
    sendCsv(response, 200, `${tenantKey}-workspaces.csv`, csv);
    return true;
  }

  if (request.method === "POST" && workspaceCreateMatch?.groups) {
    const tenantKey = decodeRouteGroup(workspaceCreateMatch.groups.tenantKey);
    if (!tenantKey) {
      sendError(response, 400, "invalid_tenant_key", "tenantKey is required.");
      return true;
    }

    const body = await readRequestJsonBody<CreateWorkspaceRequest>();
    const workspace = await services.platform.createWorkspace({
      tenantKey,
      workspaceKey: body.workspaceKey,
      displayName: body.displayName
    });
    sendJson<CreateWorkspaceResponse>(response, 201, { workspace });
    return true;
  }
  return false;
}
