import type { FirstSliceServices } from "@testcenter-rewrite-app/application";
import type { MonitorOpenRunsResponse } from "@testcenter-rewrite-app/contracts";
import { getMonitorGroupKeys } from "./monitor-access.js";
import { decodeRouteGroup } from "./query.js";
import type { HttpRequest } from "./request.js";
import { sendError, sendJson } from "./responses.js";
import { parseMonitorOpenRunsQuery } from "./study-query.js";

type OpenRunsRequest = HttpRequest & {
  services: { monitorRead: Pick<FirstSliceServices["monitorRead"], "listOpenRuns"> };
  monitorOpenRunsMatch: RegExpExecArray | null;
};

export async function handleOpenRunsHttp(input: OpenRunsRequest): Promise<boolean> {
  const { request, response, url, services, monitorOpenRunsMatch } = input;

  if (request.method === "GET" && monitorOpenRunsMatch?.groups) {
    const tenantKey = decodeRouteGroup(monitorOpenRunsMatch.groups.tenantKey);
    const workspaceKey = decodeRouteGroup(monitorOpenRunsMatch.groups.workspaceKey);
    if (!tenantKey || !workspaceKey) {
      sendError(
        response,
        400,
        "invalid_monitor_scope",
        "tenantKey and workspaceKey are required."
      );
      return true;
    }

    const query = parseMonitorOpenRunsQuery(url, response);
    if (!query) {
      return true;
    }

    const groupKeys = getMonitorGroupKeys(request);
    if (query.groupKey && groupKeys && !groupKeys.includes(query.groupKey)) {
      sendError(
        response,
        403,
        "monitor_group_access_required",
        "The monitor session does not have access to the requested group."
      );
      return true;
    }

    const items = await services.monitorRead.listOpenRuns({
      tenantKey,
      workspaceKey,
      groupKeys,
      ...query
    });
    sendJson<MonitorOpenRunsResponse>(response, 200, { items });
    return true;
  }
  return false;
}
