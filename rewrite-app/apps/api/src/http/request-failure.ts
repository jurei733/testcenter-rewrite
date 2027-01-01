import { type ApiRuntime } from "../api-runtime.js";
import { runtimeErrorDetails } from "../runtime-error-details.js";
import { recordRuntimeOperationalEvent } from "../runtime-metrics.js";
import { isFirstSliceError } from "./application-error.js";
import { RequestBodyTooLargeError, ClientRequestAbortedError, InvalidMultipartBodyError } from "./request-body.js";
import { sendError } from "./responses.js";
import { once } from "node:events";
import { type IncomingMessage, type ServerResponse } from "node:http";

export function handleRequestFailure(
  error: unknown, runtime: ApiRuntime, request: IncomingMessage, response: ServerResponse,
  requestId: string, method: string, routeLabel: string
): void {
  const { metrics } = runtime;
  if (error instanceof ClientRequestAbortedError) {
    // The close listener records the transport outcome exactly once.
    return;
  }
  if (isFirstSliceError(error)) {
    metrics.errorCounts.firstSlice += 1;
    if (
      (error.errorCode === "participant_login_rate_limited" ||
        error.errorCode === "admin_login_rate_limited") &&
      typeof error.details === "object" &&
      error.details !== null &&
      "retryAfterSeconds" in error.details &&
      typeof error.details.retryAfterSeconds === "number"
    ) {
      response.setHeader(
        "retry-after",
        String(Math.max(1, Math.ceil(error.details.retryAfterSeconds)))
      );
    }
    sendError(
      response,
      error.statusCode,
      error.errorCode,
      error.message,
      error.details
    );
    return;
  }

  if (error instanceof SyntaxError) {
    metrics.errorCounts.invalidJson += 1;
    sendError(response, 400, "invalid_json", "Request body must be valid JSON.");
    return;
  }

  if (error instanceof RequestBodyTooLargeError) {
    metrics.errorCounts.requestBodyTooLarge += 1;
    sendError(
      response,
      413,
      "request_body_too_large",
      "Request body exceeds the configured JSON payload limit.",
      { maxJsonBodyBytes: error.maxJsonBodyBytes }
    );
    return;
  }

  if (error instanceof InvalidMultipartBodyError) {
    sendError(
      response,
      400,
      "invalid_multipart_attachment",
      error.message
    );
    return;
  }

  metrics.errorCounts.internal += 1;
  recordRuntimeOperationalEvent(runtime, "error", "http_request_failed", {
    requestId,
    method,
    route: routeLabel,
    path: request.url ?? null,
    storageKind: runtime.repositoryConfig.kind,
    error: runtimeErrorDetails(error, runtime.repositoryConfig.kind === "postgres")
  });
  sendError(
    response,
    500,
    "internal_server_error",
    "An unexpected server error occurred.",
    { requestId }
  );
}
