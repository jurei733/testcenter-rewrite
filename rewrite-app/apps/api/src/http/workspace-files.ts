import type { FirstSliceServices } from "@testcenter-rewrite-app/application";
import type {
  GetWorkspaceFileCatalogResponse,
  ReplaceWorkspaceFileRequest,
  ReplaceWorkspaceFileResponse,
  UploadWorkspaceFileRequest,
  UploadWorkspaceFileResponse
} from "@testcenter-rewrite-app/contracts";
import type { RouteRuntime } from "../index.js";
import { decodeRouteGroup } from "./query.js";
import type { HttpRequest } from "./request.js";
import { sendError, sendJson } from "./responses.js";
import { workspaceFileCatalogPattern, workspaceFileReplacementPattern } from "./route-patterns.js";

type WorkspaceFilesRequest = HttpRequest & {
  services: Pick<FirstSliceServices, "contentIntake" | "workspaceAdminRead">;
  runtime: RouteRuntime;
  readSourcePackageRequestJsonBody: <T>() => Promise<T>;
};

export async function handleWorkspaceFilesHttp(input: WorkspaceFilesRequest): Promise<boolean> {
  const {
    request,
    response,
    pathname,
    url,
    services,
    runtime,
    readSourcePackageRequestJsonBody
  } = input;

  const workspaceFileCatalogMatch = workspaceFileCatalogPattern.exec(pathname);
  if (request.method === 'GET' && workspaceFileCatalogMatch?.groups) {
    const tenantKey = decodeRouteGroup(workspaceFileCatalogMatch.groups.tenantKey);
    const workspaceKey = decodeRouteGroup(workspaceFileCatalogMatch.groups.workspaceKey);
    if (!tenantKey || !workspaceKey) {
      sendError(response, 400, 'invalid_workspace_scope', 'tenantKey and workspaceKey are required.'); return true;
    }
    // Keep the unqualified catalogue stable for API clients. The native
    // Files screen needs the same versioned module types as /workspace/N/files.
    const nativeFiles = runtime.config.originalUiVersion &&
      url.searchParams.get('view') === 'original-workspace-files';
    const catalog = await services.workspaceAdminRead.getWorkspaceFileCatalog({
      tenantKey, workspaceKey, ...(nativeFiles ? {original: {includeDependencies: false}} : {})
    });
    sendJson<GetWorkspaceFileCatalogResponse>(response, 200, catalog); return true;
  }
  if (request.method === 'POST' && workspaceFileCatalogMatch?.groups) {
    const tenantKey=decodeRouteGroup(workspaceFileCatalogMatch.groups.tenantKey);
    const workspaceKey=decodeRouteGroup(workspaceFileCatalogMatch.groups.workspaceKey);
    if (!tenantKey || !workspaceKey) {
      sendError(response,400,'invalid_workspace_scope','tenantKey and workspaceKey are required.'); return true;
    }
    const body=await readSourcePackageRequestJsonBody<UploadWorkspaceFileRequest>();
    if (!body || typeof body!=='object' || Array.isArray(body) || Object.hasOwn(body,'contentStructure') ||
        typeof body.fileName!=='string' || typeof body.mediaType!=='string' || typeof body.sourceDocument!=='string') {
      sendError(response,400,'workspace_file_upload_payload_invalid',
        'A workspace file upload requires fileName, mediaType and string sourceDocument; contentStructure is not accepted.'); return true;
    }
    const result=await services.contentIntake.uploadWorkspaceFile({tenantKey,workspaceKey,
      fileName:body.fileName,mediaType:body.mediaType,sourceDocument:body.sourceDocument});
    sendJson<UploadWorkspaceFileResponse>(response,result.archiveReport?.rejectedCount?207:201,result); return true;
  }
  const workspaceFileReplacementMatch = workspaceFileReplacementPattern.exec(pathname);
  if (request.method === 'POST' && workspaceFileReplacementMatch?.groups) {
    const tenantKey = decodeRouteGroup(workspaceFileReplacementMatch.groups.tenantKey);
    const workspaceKey = decodeRouteGroup(workspaceFileReplacementMatch.groups.workspaceKey);
    const sourcePackageId = decodeRouteGroup(workspaceFileReplacementMatch.groups.sourcePackageId);
    if (!tenantKey || !workspaceKey || !sourcePackageId) {
      sendError(response, 400, 'invalid_workspace_scope', 'tenantKey, workspaceKey and sourcePackageId are required.'); return true;
    }
    const body = await readSourcePackageRequestJsonBody<ReplaceWorkspaceFileRequest>();
    if (!body || typeof body !== 'object' || Array.isArray(body) ||
        Object.hasOwn(body, 'fileName') || Object.hasOwn(body, 'contentStructure') ||
        typeof body.mediaType !== 'string' || body.sourceDocument == null) {
      sendError(response, 400, 'workspace_file_replacement_payload_invalid',
        'A workspace file replacement requires sourceDocument and retains the existing filename; contentStructure is not accepted.'); return true;
    }
    const result = await services.contentIntake.replaceWorkspaceFile({tenantKey, workspaceKey, sourcePackageId,
      mediaType: body.mediaType, sourceDocument: body.sourceDocument});
    sendJson<ReplaceWorkspaceFileResponse>(response, 201, result); return true;
  }
  return false;
}
