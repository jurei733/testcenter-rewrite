import type { FirstSliceServices } from "@testcenter-rewrite-app/application";
import type { DeleteGroupResultsResponse } from "@testcenter-rewrite-app/contracts";
import { decodeRouteGroup } from "./query.js";
import type { HttpRequest } from "./request.js";
import { sendError, sendJson } from "./responses.js";

type DeleteResultsRequest = HttpRequest & {
  services: { workspaceResults: Pick<FirstSliceServices["workspaceResults"], "deleteGroupResults"> };
  deleteGroupResultsMatch: RegExpExecArray | null;
};

export async function handleDeleteResultsHttp(input: DeleteResultsRequest): Promise<boolean> {
  const { request, response, services, deleteGroupResultsMatch } = input;

  if (request.method === "DELETE" && deleteGroupResultsMatch?.groups) {
    const tenantKey = decodeRouteGroup(deleteGroupResultsMatch.groups.tenantKey);
    const workspaceKey = decodeRouteGroup(
      deleteGroupResultsMatch.groups.workspaceKey
    );
    const groupKey = decodeRouteGroup(deleteGroupResultsMatch.groups.groupKey);
    if (!tenantKey || !workspaceKey || !groupKey) {
      sendError(
        response,
        400,
        "invalid_group_result_scope",
        "tenantKey, workspaceKey, and groupKey are required."
      );
      return true;
    }

    const deletion = await services.workspaceResults.deleteGroupResults({
      tenantKey,
      workspaceKey,
      groupKey
    });
    sendJson<DeleteGroupResultsResponse>(response, 200, { deletion });
    return true;
  }
  return false;
}
