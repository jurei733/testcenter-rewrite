import type { FirstSliceServices } from "@testcenter-rewrite-app/application";
import type { WorkspaceReadAccess } from "./workspace-access.js";
import { decodeRouteGroup, parseGroupKeyQuery, parseSelectedResultGroupKeys } from "./query.js";
import type { HttpRequest } from "./request.js";
import { buildAttachmentContentDisposition, sendAsset, sendCsv, sendError } from "./responses.js";
import {
  parseDetailedResponseListQuery,
  parseParticipantTestLogListQuery,
  parseWorkspaceReviewListQuery
} from "./result-query.js";
import { resultExportRoutes } from "./route-patterns.js";
import { verifyCurrentWorkspaceReadAccess } from "./workspace-access.js";

type ResultExportsRequest = HttpRequest & {
  services: Pick<FirstSliceServices, "workspaceAdminRead" | "workspaceReview">;
  runtime: WorkspaceReadAccess;
  readRequestJsonBody: <T>() => Promise<T>;
};

export async function handleResultExportsHttp(input: ResultExportsRequest): Promise<boolean> {
  const {
    request,
    response,
    pathname,
    url,
    services,
    runtime,
    readRequestJsonBody
  } = input;

  if (request.method === "GET" || request.method === "POST") {
    const route = resultExportRoutes.find(([, pattern]) => pattern.test(pathname));
    if (route) {
      const [fileName, pattern] = route;
      const match = pattern.exec(pathname);
      const tenantKey = decodeRouteGroup(match?.groups?.tenantKey);
      const workspaceKey = decodeRouteGroup(match?.groups?.workspaceKey);
      if (!tenantKey || !workspaceKey) {
        sendError(response, 400, "invalid_workspace_scope", "tenantKey and workspaceKey are required.");
        return true;
      }

      const verifyCurrentAccess = verifyCurrentWorkspaceReadAccess(runtime, request, tenantKey, workspaceKey);
      let selection: { groupKeys: string[]; completeSelection: true; verifyCurrentAccess: typeof verifyCurrentAccess } | undefined;
      if (request.method === "POST") {
        if (url.search) {
          sendError(response, 400, "group_key_filter_invalid", "Send selected group keys in the JSON body only.");
          return true;
        }
        selection = {
          groupKeys: parseSelectedResultGroupKeys(await readRequestJsonBody<unknown>()),
          completeSelection: true,
          verifyCurrentAccess
        };
      }
      const scope = { tenantKey, workspaceKey };
      if (fileName === "original-results.zip") {
        const groupFilter = selection ? null : parseGroupKeyQuery(url, response);
        if (groupFilter && !groupFilter.ok) return true;
        const groupKeys = groupFilter?.groupKeys ?? (groupFilter?.groupKey ? [groupFilter.groupKey] : []);
        const archive = await services.workspaceAdminRead.exportOriginalResultArchive({
          ...scope,
          groupKeys: url.searchParams.has("groupKey") ? groupKeys : undefined,
          verifyCurrentAccess,
          ...selection
        });
        sendAsset(response, 200, archive.mediaType, archive.body, {
          "cache-control": "private, no-store",
          "content-disposition": buildAttachmentContentDisposition(archive.fileName)
        });
      } else if (fileName === "responses.csv") {
        const query = selection ?? parseDetailedResponseListQuery(url, response, 50_000);
        if (!query) return true;
        const csv = await services.workspaceAdminRead.exportResponseCsv({ ...scope, ...query, verifyCurrentAccess });
        sendCsv(response, 200, `${workspaceKey}-${fileName}`, csv);
      } else if (fileName === "logs.csv") {
        const query = selection ?? parseParticipantTestLogListQuery(url, response);
        if (!query) return true;
        const csv = await services.workspaceAdminRead.exportLogCsv({ ...scope, ...query });
        sendCsv(response, 200, `${workspaceKey}-${fileName}`, csv);
      } else {
        const query = selection ?? parseWorkspaceReviewListQuery(url, response, 50_000);
        if (!query) return true;
        const csv = await services.workspaceReview.exportReviewCsv({ ...scope, ...query });
        sendCsv(response, 200, `${workspaceKey}-${fileName}`, csv);
      }
      return true;
    }
  }
  return false;
}
