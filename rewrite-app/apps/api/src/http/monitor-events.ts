import type { FirstSliceServices } from "@testcenter-rewrite-app/application";
import { readBearerToken } from "./bearer-token.js";
import { getMonitorGroupKeys, resolveMonitorOperatorAccess } from "./monitor-access.js";
import { streamMonitorEvents } from "./monitor-stream.js";
import { decodeRouteGroup } from "./query.js";
import type { WorkspaceAccessReader } from "./workspace-access.js";
import type { HttpRequest, StreamLifecycle } from "./request.js";
import { sendError } from "./responses.js";
import { monitorEventStreamPattern } from "./route-patterns.js";
import { resolveOperatorAdminAccess } from "./workspace-access.js";

type MonitorEventsRequest = HttpRequest & {
  services: Pick<FirstSliceServices, "adminAuth" | "monitorRead">;
  runtime: StreamLifecycle & {
    config: { operatorAuthRequired: boolean };
    repository: WorkspaceAccessReader;
  };
};

export async function handleMonitorEventsHttp(input: MonitorEventsRequest): Promise<boolean> {
  const { request, response, pathname, services, runtime } = input;

  const monitorEventStreamMatch = monitorEventStreamPattern.exec(pathname);
  if (request.method === "GET" && monitorEventStreamMatch?.groups) {
    const tenantKey = decodeRouteGroup(
      monitorEventStreamMatch.groups.tenantKey
    );
    const workspaceKey = decodeRouteGroup(
      monitorEventStreamMatch.groups.workspaceKey
    );
    if (!tenantKey || !workspaceKey) {
      sendError(
        response,
        400,
        "invalid_monitor_event_scope",
        "tenantKey and workspaceKey are required."
      );
      return true;
    }

    const initialGroupKeys = getMonitorGroupKeys(request);
    await streamMonitorEvents({
      request,
      response,
      requestLifecycle: runtime.requestLifecycle,
      monitorRead: services.monitorRead,
      tenantKey,
      workspaceKey,
      groupKeys: initialGroupKeys,
      ...(runtime.config.operatorAuthRequired
        ? {
            validateAccess: async () => {
              const sessionToken = readBearerToken(request);
              if (!sessionToken) {
                throw new Error("Admin session is no longer available.");
              }
              const { roleAssignments } =
                await services.adminAuth.getCurrentSession({ sessionToken });
              const adminAccessMode = await resolveOperatorAdminAccess(
                runtime.repository,
                roleAssignments,
                { kind: "workspace", tenantKey, workspaceKey }
              );
              const monitorAccess = adminAccessMode
                ? { kind: "full" as const }
                : await resolveMonitorOperatorAccess({
                    repository: runtime.repository,
                    roleAssignments,
                    tenantKey,
                    workspaceKey,
                    routeScope: { kind: "workspace_monitor" }
                  });
              const currentGroupKeys =
                monitorAccess?.kind === "groups"
                  ? [...monitorAccess.groupKeys].sort()
                  : undefined;
              const expectedGroupKeys = initialGroupKeys
                ? [...initialGroupKeys].sort()
                : undefined;
              if (
                !monitorAccess ||
                (expectedGroupKeys &&
                  JSON.stringify(currentGroupKeys) !==
                    JSON.stringify(expectedGroupKeys)) ||
                (!expectedGroupKeys && currentGroupKeys)
              ) {
                throw new Error("Workspace monitor access was revoked.");
              }
            }
          }
        : {})
    });
    return true;
  }
  return false;
}
