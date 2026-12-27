import {
  formatOriginalTestAdministrationJson,
  parseOriginalWorkspaceNumber
} from "@testcenter-rewrite-app/application";
import type {
  FirstSliceServices,
  OriginalWorkspaceWriteAuthority
} from "@testcenter-rewrite-app/application";
import type {
  DeleteGroupResultsBulkRequest,
  DeleteGroupResultsBulkResponse,
  ListDetailedResponsesResponse,
  ListGroupResultsResponse,
  ListParticipantTestLogsResponse
} from "@testcenter-rewrite-app/contracts";
import type { OriginalGroupResult } from "@testcenter-rewrite-app/contracts/original-group-results";
import type { WorkspaceReadAccess } from "./workspace-access.js";
import { requireBearerToken } from "./bearer-token.js";
import { decodeRouteGroup } from "./query.js";
import type { HttpRequest } from "./request.js";
import { sendError, sendJson } from "./responses.js";
import { parseDetailedResponseListQuery, parseParticipantTestLogListQuery } from "./result-query.js";
import { originalGroupResultsPattern, originalTestSessionsPattern } from "./route-patterns.js";
import { verifyCurrentWorkspaceReadAccess } from "./workspace-access.js";

type WorkspaceResultsRequest = HttpRequest & {
  services: Pick<FirstSliceServices, "originalGroupResults" | "originalTestAdministration" | "originalWorkspaceAdministration" | "workspaceAdminRead" | "workspaceResults">;
  runtime: WorkspaceReadAccess;
  readRequestJsonBody: <T>() => Promise<T>;
  detailedResponsesMatch: RegExpExecArray | null;
  groupResultsMatch: RegExpExecArray | null;
  participantTestLogListMatch: RegExpExecArray | null;
};

export async function handleWorkspaceResultsHttp(input: WorkspaceResultsRequest): Promise<boolean> {
  const {
    request,
    response,
    pathname,
    url,
    services,
    runtime,
    readRequestJsonBody,
    detailedResponsesMatch,
    groupResultsMatch,
    participantTestLogListMatch
  } = input;

  if (request.method === "GET" && detailedResponsesMatch?.groups) {
    const tenantKey = decodeRouteGroup(detailedResponsesMatch.groups.tenantKey);
    const workspaceKey = decodeRouteGroup(
      detailedResponsesMatch.groups.workspaceKey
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

    const query = parseDetailedResponseListQuery(url, response);
    if (!query) {
      return true;
    }

    const items = await services.workspaceAdminRead.listDetailedResponses({
      tenantKey,
      workspaceKey,
      ...query,
      verifyCurrentAccess: verifyCurrentWorkspaceReadAccess(runtime, request, tenantKey, workspaceKey)
    });
    response.setHeader("cache-control", "private, no-store");
    sendJson<ListDetailedResponsesResponse>(response, 200, { items });
    return true;
  }

  const originalTestSessions = originalTestSessionsPattern.exec(pathname);
  if(request.method==="GET"&&originalTestSessions?.groups){
    const tenantKey=decodeRouteGroup(originalTestSessions.groups.tenantKey),workspaceKey=decodeRouteGroup(originalTestSessions.groups.workspaceKey);
    if(!tenantKey||!workspaceKey){sendError(response,400,'invalid_workspace_scope','tenantKey and workspaceKey are required.');return true;}
    const groups=await services.originalTestAdministration.list({tenantKey,workspaceKey});
    response.setHeader('cache-control','private, no-store');response.setHeader('content-type','application/json; charset=utf-8');
    response.statusCode=200;response.end(formatOriginalTestAdministrationJson(groups));return true;
  }

  if(request.method==="DELETE"&&originalTestSessions?.groups){
    const tenantKey=decodeRouteGroup(originalTestSessions.groups.tenantKey),workspaceKey=decodeRouteGroup(originalTestSessions.groups.workspaceKey);
    if(!tenantKey||!workspaceKey){sendError(response,400,'invalid_workspace_scope','tenantKey and workspaceKey are required.');return true;}
    const body=await readRequestJsonBody<unknown>();
    const personSessions=body&&typeof body==='object'&&!Array.isArray(body)&&'personSessions' in body?body.personSessions:undefined;
    await services.originalTestAdministration.delete({tenantKey,workspaceKey,personSessions});
    response.setHeader('cache-control','private, no-store');response.statusCode=200;response.end();return true;
  }

  const originalGroups = originalGroupResultsPattern.exec(pathname);
  if (request.method === "GET" && originalGroups?.groups) {
    const tenantKey = decodeRouteGroup(originalGroups.groups.tenantKey), workspaceKey = decodeRouteGroup(originalGroups.groups.workspaceKey);
    if (!tenantKey || !workspaceKey) {sendError(response, 400, 'invalid_workspace_scope', 'tenantKey and workspaceKey are required.'); return true;}
    response.setHeader('cache-control', 'private, no-store');
    const raw = url.searchParams.get('groups');
    const items = await services.originalGroupResults.list({tenantKey, workspaceKey, groups: raw ? raw.split(',') : []});
    sendJson<OriginalGroupResult[]>(response, 200, items); return true;
  }

  if (request.method === "DELETE" && originalGroups?.groups) {
    const tenantKey = decodeRouteGroup(originalGroups.groups.tenantKey), workspaceKey = decodeRouteGroup(originalGroups.groups.workspaceKey);
    if (!tenantKey || !workspaceKey) {sendError(response, 400, 'invalid_workspace_scope', 'tenantKey and workspaceKey are required.'); return true;}
    const body = await readRequestJsonBody<unknown>();
    const groups = body && typeof body === 'object' && !Array.isArray(body) && 'groups' in body ? body.groups : undefined;
    if (!Array.isArray(groups) || !groups.every(group => typeof group === 'string')) {sendError(response, 400, 'original_result_groups_invalid', 'Group names must be strings.'); return true;}
    await services.originalGroupResults.delete({tenantKey, workspaceKey, groups});
    response.setHeader('cache-control', 'private, no-store'); response.statusCode = 200; response.end(); return true;
  }

  if (request.method === "GET" && groupResultsMatch?.groups) {
    const tenantKey = decodeRouteGroup(groupResultsMatch.groups.tenantKey);
    const workspaceKey = decodeRouteGroup(
      groupResultsMatch.groups.workspaceKey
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

    const items = await services.workspaceAdminRead.listGroupResults({
      tenantKey,
      workspaceKey
    });
    sendJson<ListGroupResultsResponse>(response, 200, { items });
    return true;
  }

  if (request.method === "DELETE" && groupResultsMatch?.groups) {
    const tenantKey = decodeRouteGroup(groupResultsMatch.groups.tenantKey);
    const workspaceKey = decodeRouteGroup(
      groupResultsMatch.groups.workspaceKey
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
    const body = await readRequestJsonBody<DeleteGroupResultsBulkRequest>();
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      sendError(response, 400, "invalid_group_results_request", "A group selection is required.");
      return true;
    }
    let authority: OriginalWorkspaceWriteAuthority | undefined;
    if (body.originalWorkspaceId !== undefined) {
      const nativeId = body.originalWorkspaceId;
      if (typeof nativeId !== "string" || !/^[1-9][0-9]{0,18}$/.test(nativeId) || parseOriginalWorkspaceNumber(nativeId) !== nativeId) {
        sendError(response, 400, "invalid_workspace_scope", "The original workspace ID is invalid.");
        return true;
      }
      const token = requireBearerToken(request, response);
      if (!token) return true;
      const writable = await services.originalWorkspaceAdministration.authorizeWrite({token, workspacePathSegment: nativeId});
      if (writable.tenantKey !== tenantKey || writable.workspaceKey !== workspaceKey) {
        sendError(response, 404, "original_workspace_not_found", "Workspace not found.");
        return true;
      }
      authority = writable.authority;
    }
    const deletion = await services.workspaceResults.deleteGroupResultsBulk({
      tenantKey,
      workspaceKey,
      groupKeys: body.groupKeys,
      confirmation: body.confirmation,
      ...(authority ? {authority} : {})
    });
    sendJson<DeleteGroupResultsBulkResponse>(response, 200, { deletion });
    return true;
  }

  if (request.method === "GET" && participantTestLogListMatch?.groups) {
    const tenantKey = decodeRouteGroup(
      participantTestLogListMatch.groups.tenantKey
    );
    const workspaceKey = decodeRouteGroup(
      participantTestLogListMatch.groups.workspaceKey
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
    const query = parseParticipantTestLogListQuery(url, response);
    if (!query) {
      return true;
    }
    const items = await services.workspaceAdminRead.listParticipantTestLogs({
      tenantKey,
      workspaceKey,
      ...query
    });
    sendJson<ListParticipantTestLogsResponse>(response, 200, { items });
    return true;
  }
  return false;
}
