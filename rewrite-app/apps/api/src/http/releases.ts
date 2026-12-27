import type { FirstSliceServices } from "@testcenter-rewrite-app/application";
import type {
  ActivateContentReleaseRequest,
  ActivateContentReleaseResponse,
  GetContentReleaseActivationReadinessResponse,
  GetContentReleaseResponse,
  ListContentReleasesResponse
} from "@testcenter-rewrite-app/contracts";
import { parseContentReleaseListQuery } from "./import-query.js";
import { decodeRouteGroup } from "./query.js";
import type { HttpRequest } from "./request.js";
import { sendCsv, sendError, sendJson } from "./responses.js";
import {
  contentReleaseActivatePattern,
  contentReleaseActivationReadinessPattern,
  contentReleaseCsvExportPattern,
  contentReleaseDetailPattern,
  contentReleaseListPattern
} from "./route-patterns.js";

type ReleasesRequest = HttpRequest & {
  services: Pick<FirstSliceServices, "contentIntake" | "workspaceAdminRead">;
  readRequestJsonBody: <T>() => Promise<T>;
};

export async function handleReleasesHttp(input: ReleasesRequest): Promise<boolean> {
  const { request, response, pathname, url, services, readRequestJsonBody } = input;

  const contentReleaseListMatch = contentReleaseListPattern.exec(pathname);
  const contentReleaseCsvExportMatch =
    contentReleaseCsvExportPattern.exec(pathname);
  if (request.method === "GET" && contentReleaseListMatch?.groups) {
    const tenantKey = decodeRouteGroup(contentReleaseListMatch.groups.tenantKey);
    const workspaceKey = decodeRouteGroup(
      contentReleaseListMatch.groups.workspaceKey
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

    const query = parseContentReleaseListQuery(url, response);
    if (!query) {
      return true;
    }

    const items = await services.workspaceAdminRead.listContentReleases({
      tenantKey,
      workspaceKey,
      ...query
    });
    sendJson<ListContentReleasesResponse>(response, 200, { items });
    return true;
  }

  if (request.method === "GET" && contentReleaseCsvExportMatch?.groups) {
    const tenantKey = decodeRouteGroup(
      contentReleaseCsvExportMatch.groups.tenantKey
    );
    const workspaceKey = decodeRouteGroup(
      contentReleaseCsvExportMatch.groups.workspaceKey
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

    const query = parseContentReleaseListQuery(url, response);
    if (!query) {
      return true;
    }

    const csv = await services.workspaceAdminRead.exportContentReleasesCsv({
      tenantKey,
      workspaceKey,
      ...query
    });
    sendCsv(response, 200, `${workspaceKey}-content-releases.csv`, csv);
    return true;
  }

  const contentReleaseDetailMatch = contentReleaseDetailPattern.exec(pathname);
  if (request.method === "GET" && contentReleaseDetailMatch?.groups) {
    const tenantKey = decodeRouteGroup(contentReleaseDetailMatch.groups.tenantKey);
    const workspaceKey = decodeRouteGroup(
      contentReleaseDetailMatch.groups.workspaceKey
    );
    const contentReleaseId = decodeRouteGroup(
      contentReleaseDetailMatch.groups.contentReleaseId
    );
    if (!tenantKey || !workspaceKey || !contentReleaseId) {
      sendError(
        response,
        400,
        "invalid_workspace_scope",
        "tenantKey, workspaceKey, and contentReleaseId are required."
      );
      return true;
    }

    const contentReleaseDetail =
      await services.workspaceAdminRead.getContentReleaseDetail({
        tenantKey,
        workspaceKey,
        contentReleaseId
      });
    sendJson<GetContentReleaseResponse>(response, 200, {
      contentReleaseDetail
    });
    return true;
  }

  const contentReleaseActivationReadinessMatch =
    contentReleaseActivationReadinessPattern.exec(pathname);
  if (
    request.method === "GET" &&
    contentReleaseActivationReadinessMatch?.groups
  ) {
    const tenantKey = decodeRouteGroup(
      contentReleaseActivationReadinessMatch.groups.tenantKey
    );
    const workspaceKey = decodeRouteGroup(
      contentReleaseActivationReadinessMatch.groups.workspaceKey
    );
    const contentReleaseId = decodeRouteGroup(
      contentReleaseActivationReadinessMatch.groups.contentReleaseId
    );
    if (!tenantKey || !workspaceKey || !contentReleaseId) {
      sendError(
        response,
        400,
        "invalid_workspace_scope",
        "tenantKey, workspaceKey, and contentReleaseId are required."
      );
      return true;
    }

    const activationReadiness =
      await services.workspaceAdminRead.getContentReleaseActivationReadiness({
        tenantKey,
        workspaceKey,
        contentReleaseId
      });
    sendJson<GetContentReleaseActivationReadinessResponse>(response, 200, {
      activationReadiness
    });
    return true;
  }

  const contentReleaseActivateMatch = contentReleaseActivatePattern.exec(pathname);
  if (request.method === "POST" && contentReleaseActivateMatch?.groups) {
    const tenantKey = decodeRouteGroup(contentReleaseActivateMatch.groups.tenantKey);
    const workspaceKey = decodeRouteGroup(
      contentReleaseActivateMatch.groups.workspaceKey
    );
    const contentReleaseId = decodeRouteGroup(
      contentReleaseActivateMatch.groups.contentReleaseId
    );
    if (!tenantKey || !workspaceKey || !contentReleaseId) {
      sendError(
        response,
        400,
        "invalid_content_release_scope",
        "tenantKey, workspaceKey, and contentReleaseId are required."
      );
      return true;
    }

    const body = await readRequestJsonBody<ActivateContentReleaseRequest>();
    const activationResult = await services.contentIntake.activateContentRelease({
      tenantKey,
      workspaceKey,
      contentReleaseId,
      activatedByActorId: body.activatedByActorId,
      forceActivation: body.forceActivation
    });
    sendJson<ActivateContentReleaseResponse>(response, 200, activationResult);
    return true;
  }
  return false;
}
