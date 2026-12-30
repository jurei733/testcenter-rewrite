import type { FirstSliceServices } from "@testcenter-rewrite-app/application";
import type { ListWorkspaceActivityEventsResponse } from "@testcenter-rewrite-app/contracts";
import {
  workspaceActivityEventTypes,
  workspaceActivitySubjectTypes
} from "@testcenter-rewrite-app/domain";
import type {
  WorkspaceActivityEventType,
  WorkspaceActivitySubjectType
} from "@testcenter-rewrite-app/domain";
import { decodeRouteGroup } from "./query.js";
import type { HttpRequest } from "./request.js";
import { sendError, sendJson } from "./responses.js";
import { workspaceActivityEventListPattern } from "./route-patterns.js";

type ActivityRequest = HttpRequest & {
  services: { workspaceAdminRead: Pick<FirstSliceServices["workspaceAdminRead"], "listWorkspaceActivityEvents"> };
};

export async function handleActivityHttp(input: ActivityRequest): Promise<boolean> {
  const { request, response, pathname, url, services } = input;

  const workspaceActivityEventListMatch =
    workspaceActivityEventListPattern.exec(pathname);
  if (request.method === "GET" && workspaceActivityEventListMatch?.groups) {
    const tenantKey = decodeRouteGroup(
      workspaceActivityEventListMatch.groups.tenantKey
    );
    const workspaceKey = decodeRouteGroup(
      workspaceActivityEventListMatch.groups.workspaceKey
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

    const eventType = url.searchParams.get("eventType")?.trim() || undefined;
    if (
      eventType &&
      !workspaceActivityEventTypes.includes(eventType as WorkspaceActivityEventType)
    ) {
      sendError(
        response,
        400,
        "workspace_activity_event_type_invalid",
        `Workspace activity event type '${eventType}' is not supported.`
      );
      return true;
    }

    const subjectType =
      url.searchParams.get("subjectType")?.trim() || undefined;
    if (
      subjectType &&
      !workspaceActivitySubjectTypes.includes(
        subjectType as WorkspaceActivitySubjectType
      )
    ) {
      sendError(
        response,
        400,
        "workspace_activity_subject_type_invalid",
        `Workspace activity subject type '${subjectType}' is not supported.`
      );
      return true;
    }

    const subjectId = url.searchParams.get("subjectId")?.trim() || undefined;
    const limitRawValue = url.searchParams.get("limit")?.trim() || undefined;
    const limit = limitRawValue
      ? Number.parseInt(limitRawValue, 10)
      : undefined;
    if (
      limitRawValue &&
      (!/^\d+$/.test(limitRawValue) || !limit || limit < 1 || limit > 500)
    ) {
      sendError(
        response,
        400,
        "workspace_activity_limit_invalid",
        "Workspace activity limit must be an integer between 1 and 500."
      );
      return true;
    }

    const items = await services.workspaceAdminRead.listWorkspaceActivityEvents({
      tenantKey,
      workspaceKey,
      eventType: eventType as WorkspaceActivityEventType | undefined,
      subjectType: subjectType as WorkspaceActivitySubjectType | undefined,
      subjectId,
      limit
    });
    sendJson<ListWorkspaceActivityEventsResponse>(response, 200, { items });
    return true;
  }
  return false;
}
