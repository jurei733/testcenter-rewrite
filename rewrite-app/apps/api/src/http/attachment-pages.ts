import type { FirstSliceServices } from "@testcenter-rewrite-app/application";
import { createAttachmentPagesPdf } from "../attachment-pages-pdf.js";
import { requireBearerToken } from "./bearer-token.js";
import { decodeRouteGroup } from "./query.js";
import type { HttpRequest } from "./request.js";
import { buildAttachmentContentDisposition, sendAsset, sendError } from "./responses.js";

type AttachmentPagesRequest = HttpRequest & {
  services: { attachments: Pick<FirstSliceServices["attachments"], "getAttachment" | "listAttachments"> };
  attachmentPagesPdfMatch: RegExpExecArray | null;
  attachmentPagePdfMatch: RegExpExecArray | null;
};

export async function handleAttachmentPagesHttp(input: AttachmentPagesRequest): Promise<boolean> {
  const {
    request,
    response,
    url,
    services,
    attachmentPagesPdfMatch,
    attachmentPagePdfMatch
  } = input;

  if (request.method === "GET" && attachmentPagesPdfMatch?.groups) {
    const sessionToken = requireBearerToken(request, response);
    if (!sessionToken) return true;
    const tenantKey = decodeRouteGroup(
      attachmentPagesPdfMatch.groups.tenantKey
    );
    const workspaceKey = decodeRouteGroup(
      attachmentPagesPdfMatch.groups.workspaceKey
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
    const labelTemplate = url.searchParams.get("labelTemplate");
    if (labelTemplate && labelTemplate.length > 500) {
      sendError(
        response,
        400,
        "attachment_label_template_too_long",
        "Attachment page label templates may contain at most 500 characters."
      );
      return true;
    }
    const attachments = (
      await services.attachments.listAttachments({
        sessionToken,
        tenantKey,
        workspaceKey,
        groupKey: url.searchParams.get("groupKey")?.trim() || undefined
      })
    ).filter(attachment => attachment.attachmentType === "capture-image");
    if (attachments.length === 0) {
      sendError(
        response,
        404,
        "attachment_pages_empty",
        "No requested attachments are available for this scope."
      );
      return true;
    }
    if (attachments.length > 500) {
      sendError(
        response,
        400,
        "attachment_page_limit_exceeded",
        "Narrow the attachment scope to at most 500 printable pages.",
        { attachmentCount: attachments.length, maxAttachmentCount: 500 }
      );
      return true;
    }
    const pdf = await createAttachmentPagesPdf({
      attachments,
      labelTemplate,
      layout: url.searchParams.get("layout") === "original" ? "original" : "rewrite"
    });
    sendAsset(response, 200, "application/pdf", pdf, {
      "content-disposition": buildAttachmentContentDisposition(
        `${workspaceKey}-attachment-pages.pdf`
      ),
      "cache-control": "private, no-store"
    });
    return true;
  }

  if (request.method === "GET" && attachmentPagePdfMatch?.groups) {
    const sessionToken = requireBearerToken(request, response);
    if (!sessionToken) return true;
    const tenantKey = decodeRouteGroup(
      attachmentPagePdfMatch.groups.tenantKey
    );
    const workspaceKey = decodeRouteGroup(
      attachmentPagePdfMatch.groups.workspaceKey
    );
    const attachmentId = decodeRouteGroup(
      attachmentPagePdfMatch.groups.attachmentId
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
    const labelTemplate = url.searchParams.get("labelTemplate");
    if (labelTemplate && labelTemplate.length > 500) {
      sendError(
        response,
        400,
        "attachment_label_template_too_long",
        "Attachment page label templates may contain at most 500 characters."
      );
      return true;
    }
    const attachment = await services.attachments.getAttachment({
      sessionToken,
      tenantKey,
      workspaceKey,
      attachmentId
    });
    if (attachment.attachmentType !== "capture-image") {
      sendError(
        response,
        409,
        "attachment_capture_type_unsupported",
        `Attachment type '${attachment.attachmentType || "unspecified"}' is retained for compatibility but does not support capture pages.`
      );
      return true;
    }
    const pdf = await createAttachmentPagesPdf({
      attachments: [attachment],
      labelTemplate,
      layout: url.searchParams.get("layout") === "original" ? "original" : "rewrite"
    });
    sendAsset(response, 200, "application/pdf", pdf, {
      "content-disposition": buildAttachmentContentDisposition(
        `${attachment.loginKey}-${attachment.variableId}-attachment-page.pdf`
      ),
      "cache-control": "private, no-store"
    });
    return true;
  }
  return false;
}
