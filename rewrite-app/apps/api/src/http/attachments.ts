import type { FirstSliceServices } from "@testcenter-rewrite-app/application";
import type {
  DeleteAttachmentFileResponse,
  GetAttachmentResponse,
  ListAttachmentsResponse,
  UploadAttachmentFileRequest,
  UploadAttachmentFileResponse
} from "@testcenter-rewrite-app/contracts";
import { requireBearerToken } from "./bearer-token.js";
import { decodeRouteGroup } from "./query.js";
import type { HttpRequest } from "./request.js";
import { buildAttachmentContentDisposition, sendAsset, sendError, sendJson } from "./responses.js";

type AttachmentsRequest = HttpRequest & {
  services: { attachments: Pick<FirstSliceServices["attachments"],
    | "deleteAttachmentFile"
    | "getAttachment"
    | "getAttachmentFile"
    | "listAttachments"
    | "uploadAttachmentFile"
  > };
  runtime: { config: { maxSourcePackageJsonBodyBytes: number } };
  readSourcePackageRequestJsonBody: <T>() => Promise<T>;
  attachmentListMatch: RegExpExecArray | null;
  attachmentDetailMatch: RegExpExecArray | null;
  attachmentFileUploadMatch: RegExpExecArray | null;
  attachmentFileDetailMatch: RegExpExecArray | null;
  readMultipartAttachmentUpload: (
    request: HttpRequest["request"],
    contentType: string,
    maxBytes: number
  ) => Promise<UploadAttachmentFileRequest>;
};

export async function handleAttachmentsHttp(input: AttachmentsRequest): Promise<boolean> {
  const {
    request,
    response,
    url,
    services,
    runtime,
    readSourcePackageRequestJsonBody,
    attachmentListMatch,
    attachmentDetailMatch,
    attachmentFileUploadMatch,
    attachmentFileDetailMatch,
    readMultipartAttachmentUpload
  } = input;

  if (request.method === "GET" && attachmentListMatch?.groups) {
    const sessionToken = requireBearerToken(request, response);
    if (!sessionToken) {
      return true;
    }
    const tenantKey = decodeRouteGroup(attachmentListMatch.groups.tenantKey);
    const workspaceKey = decodeRouteGroup(
      attachmentListMatch.groups.workspaceKey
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
    const items = await services.attachments.listAttachments({
      sessionToken,
      tenantKey,
      workspaceKey,
      groupKey: url.searchParams.get("groupKey")?.trim() || undefined
    });
    sendJson<ListAttachmentsResponse>(response, 200, { items });
    return true;
  }

  if (request.method === "GET" && attachmentFileDetailMatch?.groups) {
    const sessionToken = requireBearerToken(request, response);
    if (!sessionToken) {
      return true;
    }
    const tenantKey = decodeRouteGroup(
      attachmentFileDetailMatch.groups.tenantKey
    );
    const workspaceKey = decodeRouteGroup(
      attachmentFileDetailMatch.groups.workspaceKey
    );
    const attachmentId = decodeRouteGroup(
      attachmentFileDetailMatch.groups.attachmentId
    );
    const attachmentFileId = decodeRouteGroup(
      attachmentFileDetailMatch.groups.attachmentFileId
    );
    if (!tenantKey || !workspaceKey || !attachmentId || !attachmentFileId) {
      sendError(
        response,
        400,
        "invalid_attachment_scope",
        "tenantKey, workspaceKey, attachmentId, and attachmentFileId are required."
      );
      return true;
    }
    const attachmentFile = await services.attachments.getAttachmentFile({
      sessionToken,
      tenantKey,
      workspaceKey,
      attachmentId,
      attachmentFileId
    });
    const body = Buffer.from(attachmentFile.dataBase64, "base64");
    sendAsset(response, 200, attachmentFile.mediaType, body, {
      "content-disposition": buildAttachmentContentDisposition(
        attachmentFile.fileName
      ).replace(/^attachment;/, "inline;"),
      "content-length": String(body.byteLength),
      "cache-control": "private, no-store"
    });
    return true;
  }

  if (request.method === "DELETE" && attachmentFileDetailMatch?.groups) {
    const sessionToken = requireBearerToken(request, response);
    if (!sessionToken) {
      return true;
    }
    const tenantKey = decodeRouteGroup(
      attachmentFileDetailMatch.groups.tenantKey
    );
    const workspaceKey = decodeRouteGroup(
      attachmentFileDetailMatch.groups.workspaceKey
    );
    const attachmentId = decodeRouteGroup(
      attachmentFileDetailMatch.groups.attachmentId
    );
    const attachmentFileId = decodeRouteGroup(
      attachmentFileDetailMatch.groups.attachmentFileId
    );
    if (!tenantKey || !workspaceKey || !attachmentId || !attachmentFileId) {
      sendError(
        response,
        400,
        "invalid_attachment_scope",
        "tenantKey, workspaceKey, attachmentId, and attachmentFileId are required."
      );
      return true;
    }
    const attachment = await services.attachments.deleteAttachmentFile({
      sessionToken,
      tenantKey,
      workspaceKey,
      attachmentId,
      attachmentFileId
    });
    sendJson<DeleteAttachmentFileResponse>(response, 200, { attachment });
    return true;
  }

  if (request.method === "POST" && attachmentFileUploadMatch?.groups) {
    const sessionToken = requireBearerToken(request, response);
    if (!sessionToken) {
      return true;
    }
    const tenantKey = decodeRouteGroup(
      attachmentFileUploadMatch.groups.tenantKey
    );
    const workspaceKey = decodeRouteGroup(
      attachmentFileUploadMatch.groups.workspaceKey
    );
    const attachmentId = decodeRouteGroup(
      attachmentFileUploadMatch.groups.attachmentId
    );
    if (!tenantKey || !workspaceKey || !attachmentId) {
      sendError(
        response,
        400,
        "invalid_attachment_scope",
        "tenantKey, workspaceKey, and attachmentId are required."
      );
      return true;
    }
    const contentTypeHeader = request.headers["content-type"];
    const contentType = Array.isArray(contentTypeHeader)
      ? contentTypeHeader[0] ?? ""
      : contentTypeHeader ?? "";
    const body = /^multipart\/form-data(?:;|$)/i.test(contentType)
      ? await readMultipartAttachmentUpload(
          request,
          contentType,
          runtime.config.maxSourcePackageJsonBodyBytes
        )
      : await readSourcePackageRequestJsonBody<UploadAttachmentFileRequest>();
    const attachment = await services.attachments.uploadAttachmentFile({
      sessionToken,
      tenantKey,
      workspaceKey,
      attachmentId,
      fileName: String(body.fileName ?? ""),
      mediaType: String(body.mediaType ?? ""),
      dataBase64: String(body.dataBase64 ?? "")
    });
    sendJson<UploadAttachmentFileResponse>(response, 201, { attachment });
    return true;
  }

  if (request.method === "GET" && attachmentDetailMatch?.groups) {
    const sessionToken = requireBearerToken(request, response);
    if (!sessionToken) {
      return true;
    }
    const tenantKey = decodeRouteGroup(attachmentDetailMatch.groups.tenantKey);
    const workspaceKey = decodeRouteGroup(
      attachmentDetailMatch.groups.workspaceKey
    );
    const attachmentId = decodeRouteGroup(
      attachmentDetailMatch.groups.attachmentId
    );
    if (!tenantKey || !workspaceKey || !attachmentId) {
      sendError(
        response,
        400,
        "invalid_attachment_scope",
        "tenantKey, workspaceKey, and attachmentId are required."
      );
      return true;
    }
    const attachment = await services.attachments.getAttachment({
      sessionToken,
      tenantKey,
      workspaceKey,
      attachmentId
    });
    sendJson<GetAttachmentResponse>(response, 200, { attachment });
    return true;
  }
  return false;
}
