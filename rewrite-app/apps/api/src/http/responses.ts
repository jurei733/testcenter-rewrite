import type { ApiErrorResponse } from "@testcenter-rewrite-app/contracts";
import type { ServerResponse } from "node:http";
import { basename } from "node:path";

const jsonHeaders = {
  "content-type": "application/json; charset=utf-8"
};

export const securityHeaders = {
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
  "x-frame-options": "SAMEORIGIN",
  "permissions-policy": "camera=(self), geolocation=(), microphone=()"
};

export const sendJson = <T>(
  response: ServerResponse,
  statusCode: number,
  body: T
): void => {
  response.writeHead(statusCode, {
    ...securityHeaders,
    ...jsonHeaders
  });
  endResponse(response, JSON.stringify(body, null, 2));
};

export const headResponses = new WeakSet<ServerResponse>();

export const endResponse = (response: ServerResponse, body?: string | Buffer): void => {
  if (headResponses.has(response)) {
    response.end();
    return;
  }

  response.end(body);
};

export const sendCsv = (
  response: ServerResponse,
  statusCode: number,
  filename: string,
  text: string
): void => {
  response.writeHead(statusCode, {
    ...securityHeaders,
    "content-type": "text/csv; charset=utf-8",
    "content-disposition": `attachment; filename="${filename}"`,
    "cache-control": "private, no-store"
  });
  endResponse(response, text);
};

export const buildAttachmentContentDisposition = (
  filename: string,
  preserveWhitespace = false,
  disposition: "attachment" | "inline" = "attachment"
): string => {
  const safeFileName = basename(filename).replace(/[\u0000-\u001f\u007f/\\]/g, "_");
  const normalizedFileName = (preserveWhitespace ? safeFileName : safeFileName.trim()) || "download";
  const asciiFallback = normalizedFileName
    .normalize("NFKD")
    .replace(/[^\x20-\x7e]/g, "_")
    .replace(/["\\]/g, "_");
  const encodedFileName = encodeURIComponent(normalizedFileName).replace(
    /['()*]/g,
    character => `%${character.charCodeAt(0).toString(16).toUpperCase()}`
  );
  return `${disposition}; filename="${asciiFallback}"; filename*=UTF-8''${encodedFileName}`;
};

export const sendAsset = (
  response: ServerResponse,
  statusCode: number,
  contentType: string,
  body: Buffer,
  additionalHeaders: Record<string, string> = {}
): void => {
  response.writeHead(statusCode, {
    ...securityHeaders,
    "content-type": contentType,
    "cache-control": "no-cache",
    ...additionalHeaders
  });
  endResponse(response, body);
};

export const sendError = (
  response: ServerResponse,
  statusCode: number,
  error: string,
  message: string,
  details?: unknown
): void => {
  sendJson<ApiErrorResponse>(response, statusCode, { error, message, details });
};
