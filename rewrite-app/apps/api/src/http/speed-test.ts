import { decodeRouteGroup } from "./query.js";
import { RequestBodyTooLargeError, readRequestChunks } from "./request-body.js";
import { type HttpRequest } from "./request.js";
import { securityHeaders, sendError, sendJson } from "./responses.js";
import { systemCheckSpeedTestDownloadPattern } from "./route-patterns.js";
import { type SystemCheckSpeedTestUploadResponse, productionApiRoutes } from "@testcenter-rewrite-app/contracts";
import { once } from "node:events";
import { type IncomingMessage, type ServerResponse } from "node:http";

const SYSTEM_CHECK_SPEED_TEST_MIN_BYTES = 16;
const SYSTEM_CHECK_SPEED_TEST_MAX_BYTES = 64 * 1024 * 1024;

const readRequestBodyByteLength = async (
  request: IncomingMessage,
  maxBytes: number
): Promise<number> => {
  const contentLengthHeader = request.headers["content-length"];
  const contentLength =
    typeof contentLengthHeader === "string" && /^\d+$/.test(contentLengthHeader)
      ? Number.parseInt(contentLengthHeader, 10)
      : null;
  if (contentLength !== null && contentLength > maxBytes) {
    throw new RequestBodyTooLargeError(maxBytes);
  }

  let totalBytes = 0;
  for await (const chunk of readRequestChunks(request)) {
    totalBytes += Buffer.byteLength(chunk);
    if (totalBytes > maxBytes) {
      throw new RequestBodyTooLargeError(maxBytes);
    }
  }
  return totalBytes;
};

const sendSystemCheckSpeedTestPackage = async (
  response: ServerResponse,
  size: number
): Promise<void> => {
  response.writeHead(200, {
    ...securityHeaders,
    "content-type": "text/plain; charset=utf-8",
    "content-length": String(size),
    "content-transfer-encoding": "binary",
    "cache-control": "no-store, no-transform",
    "content-encoding": "identity"
  });
  // IQB reserves the final byte of every package for a single "=".
  let remaining = size - 1;
  const chunk = Buffer.alloc(Math.min(remaining, 64 * 1024), "a");
  while (remaining > 0) {
    const nextChunk = remaining >= chunk.byteLength
      ? chunk
      : chunk.subarray(0, remaining);
    if (!response.write(nextChunk)) {
      await once(response, "drain");
    }
    remaining -= nextChunk.byteLength;
  }
  response.end("=");
};

export async function handleSpeedTest({ request, response, pathname }: HttpRequest): Promise<boolean> {
  const systemCheckSpeedTestDownloadMatch =
    systemCheckSpeedTestDownloadPattern.exec(pathname);
  if (
    (request.method === "GET" || request.method === "HEAD") &&
    systemCheckSpeedTestDownloadMatch?.groups
  ) {
    const sizeValue = decodeRouteGroup(
      systemCheckSpeedTestDownloadMatch.groups.size
    ) ?? "";
    const packageSize = sizeValue.replace(/&uid=\d+$/, "");
    const size = /^\d+$/.test(packageSize)
      ? Number.parseInt(packageSize, 10)
      : Number.NaN;
    if (
      !Number.isSafeInteger(size) ||
      size < SYSTEM_CHECK_SPEED_TEST_MIN_BYTES ||
      size > SYSTEM_CHECK_SPEED_TEST_MAX_BYTES
    ) {
      sendError(
        response,
        406,
        "system_check_speed_test_size_unsupported",
        `Speed-test package size must be between ${SYSTEM_CHECK_SPEED_TEST_MIN_BYTES} and ${SYSTEM_CHECK_SPEED_TEST_MAX_BYTES} bytes.`
      );
      return true;
    }
    await sendSystemCheckSpeedTestPackage(response, size);
    return true;
  }

  if (
    request.method === "POST" &&
    pathname === productionApiRoutes.system.uploadSpeedTestPackage
  ) {
    let packageReceivedSize = 0;
    try {
      packageReceivedSize = await readRequestBodyByteLength(
        request,
        SYSTEM_CHECK_SPEED_TEST_MAX_BYTES
      );
    } catch (error) {
      if (error instanceof RequestBodyTooLargeError) {
        sendError(
          response,
          413,
          "system_check_speed_test_package_too_large",
          `Speed-test upload must not exceed ${SYSTEM_CHECK_SPEED_TEST_MAX_BYTES} bytes.`
        );
        return true;
      }
      throw error;
    }
    sendJson<SystemCheckSpeedTestUploadResponse>(response, 200, {
      requestTime: Date.now() / 1000,
      packageReceivedSize
    });
    return true;
  }
  return false;
}
