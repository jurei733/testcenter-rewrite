import type { FirstSliceServices } from "@testcenter-rewrite-app/application";
import type { CreateImportJobRequest, CreateImportJobResponse } from "@testcenter-rewrite-app/contracts";
import { decodeRouteGroup } from "./query.js";
import type { HttpRequest } from "./request.js";
import { sendError, sendJson } from "./responses.js";

type StartImportRequest = HttpRequest & {
  services: Pick<FirstSliceServices, "createImportJobWithRelease">;
  readRequestJsonBody: <T>() => Promise<T>;
  importJobCreateMatch: RegExpExecArray | null;
};

export async function handleStartImportHttp(input: StartImportRequest): Promise<boolean> {
  const {
    request,
    response,
    services,
    readRequestJsonBody,
    importJobCreateMatch
  } = input;

  if (request.method === "POST" && importJobCreateMatch?.groups) {
    const tenantKey = decodeRouteGroup(importJobCreateMatch.groups.tenantKey);
    const workspaceKey = decodeRouteGroup(importJobCreateMatch.groups.workspaceKey);
    if (!tenantKey || !workspaceKey) {
      sendError(
        response,
        400,
        "invalid_workspace_scope",
        "tenantKey and workspaceKey are required."
      );
      return true;
    }

    const body = await readRequestJsonBody<CreateImportJobRequest>();
    const result = await services.createImportJobWithRelease({
      tenantKey,
      workspaceKey,
      sourcePackageId: body.sourcePackageId,
      dependencySourcePackageIds: body.dependencySourcePackageIds,
      dependencySelectionRevision: body.dependencySelectionRevision
    });
    sendJson<CreateImportJobResponse>(response, 201, result);
    return true;
  }
  return false;
}
