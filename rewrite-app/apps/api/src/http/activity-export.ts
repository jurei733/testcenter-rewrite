import type { FirstSliceServices } from "@testcenter-rewrite-app/application";
import { decodeRouteGroup } from "./query.js";
import type { HttpRequest } from "./request.js";
import { sendCsv, sendError } from "./responses.js";

type ActivityExportRequest = HttpRequest & {
  services: { workspaceAdminRead: Pick<FirstSliceServices["workspaceAdminRead"], "exportActivityCsv"> };
  activityCsvExportMatch: RegExpExecArray | null;
};

export async function handleActivityExportHttp(input: ActivityExportRequest): Promise<boolean> {
  const { request, response, services, activityCsvExportMatch } = input;

  if (request.method === "GET" && activityCsvExportMatch?.groups) {
    const tenantKey = decodeRouteGroup(activityCsvExportMatch.groups.tenantKey);
    const workspaceKey = decodeRouteGroup(
      activityCsvExportMatch.groups.workspaceKey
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
    const csv = await services.workspaceAdminRead.exportActivityCsv({
      tenantKey,
      workspaceKey
    });
    sendCsv(response, 200, `${workspaceKey}-activity-events.csv`, csv);
    return true;
  }
  return false;
}
