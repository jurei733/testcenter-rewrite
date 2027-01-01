import { type ApiRuntime } from "../api-runtime.js";
import { runtimeErrorDetails } from "../runtime-error-details.js";
import {
  REQUEST_LATENCY_BUCKETS_MS,
  getProcessMemorySnapshot,
  escapePrometheusLabelValue,
  recordRuntimeOperationalEvent
} from "../runtime-metrics.js";
import { redactStorageLocation } from "../runtime-storage.js";
import { type HttpRequest } from "./request.js";
import { endResponse, securityHeaders, sendError, sendJson } from "./responses.js";
import {
  type GetRuntimeConfigResponse,
  type GetRuntimeDiagnosticsResponse,
  productionApiRoutes,
  adminPasswordPolicy
} from "@testcenter-rewrite-app/contracts";
import { type ServerResponse } from "node:http";

const textHeaders = {
  "content-type": "text/plain; version=0.0.4; charset=utf-8"
};
const sendText = (
  response: ServerResponse,
  statusCode: number,
  text: string
): void => {
  response.writeHead(statusCode, {
    ...securityHeaders,
    ...textHeaders
  });
  endResponse(response, text);
};
const renderPrometheusMetrics = (
  runtime: ApiRuntime
): string => {
  const metrics = runtime.metrics;
  const memory = getProcessMemorySnapshot();
  const lines: string[] = [
    "# HELP rewrite_app_uptime_seconds Process uptime in seconds.",
    "# TYPE rewrite_app_uptime_seconds gauge",
    `rewrite_app_uptime_seconds ${((Date.now() - Date.parse(metrics.startedAt)) / 1000).toFixed(3)}`,
    "# HELP rewrite_app_active_requests Active in-flight HTTP requests.",
    "# TYPE rewrite_app_active_requests gauge",
    `rewrite_app_active_requests ${metrics.activeRequests}`,
    "# HELP rewrite_app_total_requests Total HTTP requests seen by the process.",
    "# TYPE rewrite_app_total_requests counter",
    `rewrite_app_total_requests ${metrics.totalRequests}`,
    "# HELP rewrite_app_completed_requests Total completed HTTP requests.",
    "# TYPE rewrite_app_completed_requests counter",
    `rewrite_app_completed_requests ${metrics.completedRequests}`,
    "# HELP rewrite_app_aborted_requests Total HTTP responses closed before completion.",
    "# TYPE rewrite_app_aborted_requests counter",
    `rewrite_app_aborted_requests ${metrics.abortedRequests}`,
    "# HELP rewrite_app_process_resident_memory_bytes Resident process memory in bytes.",
    "# TYPE rewrite_app_process_resident_memory_bytes gauge",
    `rewrite_app_process_resident_memory_bytes ${memory.rssBytes}`,
    "# HELP rewrite_app_process_heap_total_bytes Total V8 heap allocation in bytes.",
    "# TYPE rewrite_app_process_heap_total_bytes gauge",
    `rewrite_app_process_heap_total_bytes ${memory.heapTotalBytes}`,
    "# HELP rewrite_app_process_heap_used_bytes Used V8 heap in bytes.",
    "# TYPE rewrite_app_process_heap_used_bytes gauge",
    `rewrite_app_process_heap_used_bytes ${memory.heapUsedBytes}`,
    "# HELP rewrite_app_process_external_memory_bytes External process memory in bytes.",
    "# TYPE rewrite_app_process_external_memory_bytes gauge",
    `rewrite_app_process_external_memory_bytes ${memory.externalBytes}`,
    "# HELP rewrite_app_build_info Build metadata for the running process.",
    "# TYPE rewrite_app_build_info gauge",
    `rewrite_app_build_info{storage_kind="${escapePrometheusLabelValue(runtime.repositoryConfig.kind)}",build_sha="${escapePrometheusLabelValue(runtime.build.commitSha ?? "unknown")}",build_timestamp="${escapePrometheusLabelValue(runtime.build.builtAt ?? "unknown")}"} 1`
  ];

  for (const [method, count] of Object.entries(metrics.requestCountsByMethod)) {
    lines.push(
      `rewrite_app_request_count_by_method{method="${escapePrometheusLabelValue(method)}"} ${count}`
    );
  }

  for (const [route, count] of Object.entries(metrics.requestCountsByRoute)) {
    lines.push(
      `rewrite_app_request_count_by_route{route="${escapePrometheusLabelValue(route)}"} ${count}`
    );
  }

  for (const [statusCode, count] of Object.entries(metrics.responseCountsByStatusCode)) {
    lines.push(
      `rewrite_app_response_count_by_status{status_code="${escapePrometheusLabelValue(statusCode)}"} ${count}`
    );
  }

  for (const [errorType, count] of Object.entries(metrics.errorCounts)) {
    lines.push(
      `rewrite_app_error_count{error_type="${escapePrometheusLabelValue(errorType)}"} ${count}`
    );
  }

  for (const [route, summary] of Object.entries(metrics.requestLatencyByRoute)) {
    const escapedRoute = escapePrometheusLabelValue(route);
    lines.push(
      `rewrite_app_request_duration_ms_count{route="${escapedRoute}"} ${summary.count}`
    );
    lines.push(
      `rewrite_app_request_duration_ms_sum{route="${escapedRoute}"} ${summary.totalMs.toFixed(3)}`
    );
    lines.push(
      `rewrite_app_request_duration_ms_max{route="${escapedRoute}"} ${summary.maxMs.toFixed(3)}`
    );

    for (const bucket of REQUEST_LATENCY_BUCKETS_MS) {
      lines.push(
        `rewrite_app_request_duration_ms_bucket{route="${escapedRoute}",le="${bucket}"} ${summary.bucketCounts[String(bucket)] ?? 0}`
      );
    }

    lines.push(
      `rewrite_app_request_duration_ms_bucket{route="${escapedRoute}",le="+Inf"} ${summary.bucketCounts["+Inf"] ?? 0}`
    );
  }

  return `${lines.join("\n")}\n`;
};

export async function handleOperationalRoutes(
  { request, response, pathname }: HttpRequest, runtime: ApiRuntime,
  requestId: string, method: string, routeLabel: string
): Promise<boolean> {
  const { metrics } = runtime;
  if (request.method === "GET" && pathname === "/readyz") {
    if (runtime.lifecycle.phase === "draining") {
      sendError(
        response,
        503,
        "service_draining",
        "Service is draining and not accepting new work.",
        {
          storageKind: runtime.repositoryConfig.kind,
          shutdownRequestedAt: runtime.lifecycle.shutdownRequestedAt
        }
      );
      return true;
    }

    try {
      await runtime.repositoryConfig.readinessCheck();
      sendJson(response, 200, {
        status: "ready",
        phase: "production-baseline",
        storage: {
          kind: runtime.repositoryConfig.kind,
          schemaVersion: runtime.repositoryConfig.schemaVersion
        }
      });
    } catch (error) {
      metrics.errorCounts.storageNotReady += 1;
      const errorDetails = runtimeErrorDetails(error, runtime.repositoryConfig.kind === "postgres");
      recordRuntimeOperationalEvent(runtime, "error", "storage_readiness_failed", {
        requestId,
        method,
        route: routeLabel,
        path: request.url ?? null,
        storageKind: runtime.repositoryConfig.kind,
        cause: errorDetails.message,
        error: errorDetails
      });
      sendError(
        response,
        503,
        "storage_not_ready",
        "Storage readiness check failed.",
        {
          storageKind: runtime.repositoryConfig.kind,
          cause: errorDetails.message
        }
      );
    }
    return true;
  }

  if (request.method === "GET" && pathname === "/metrics") {
    const memory = getProcessMemorySnapshot();
    sendJson(response, 200, {
      phase: "production-baseline",
      build: runtime.build,
      runtime: {
        startedAt: metrics.startedAt,
        uptimeSeconds: Number(
          ((Date.now() - Date.parse(metrics.startedAt)) / 1000).toFixed(3)
        ),
        lifecycle: runtime.lifecycle,
        activeRequests: metrics.activeRequests,
        totalRequests: metrics.totalRequests,
        completedRequests: metrics.completedRequests,
        abortedRequests: metrics.abortedRequests
      },
      memory,
      storage: {
        kind: runtime.repositoryConfig.kind,
        schemaVersion: runtime.repositoryConfig.schemaVersion
      },
      requestCountsByMethod: metrics.requestCountsByMethod,
      requestCountsByRoute: metrics.requestCountsByRoute,
      responseCountsByStatusCode: metrics.responseCountsByStatusCode,
      requestLatencyByRoute: metrics.requestLatencyByRoute,
      errorCounts: metrics.errorCounts
    });
    return true;
  }

  if (request.method === "GET" && pathname === "/metrics/prometheus") {
    sendText(response, 200, renderPrometheusMetrics(runtime));
    return true;
  }

  if (
    request.method === "GET" &&
    pathname === productionApiRoutes.system.getRuntimeDiagnostics
  ) {
    const memory = getProcessMemorySnapshot();
    sendJson<GetRuntimeDiagnosticsResponse>(response, 200, {
      phase: "production-baseline",
      build: runtime.build,
      runtime: {
        startedAt: metrics.startedAt,
        uptimeSeconds: Number(
          ((Date.now() - Date.parse(metrics.startedAt)) / 1000).toFixed(3)
        ),
        lifecycle: runtime.lifecycle,
        activeRequests: metrics.activeRequests,
        totalRequests: metrics.totalRequests,
        completedRequests: metrics.completedRequests,
        abortedRequests: metrics.abortedRequests
      },
      memory,
      storage: {
        kind: runtime.repositoryConfig.kind,
        schemaVersion: runtime.repositoryConfig.schemaVersion,
        location: redactStorageLocation(runtime.repositoryConfig.location)
      },
      recentEvents: runtime.recentOperationalEvents
    });
    return true;
  }

  if (
    request.method === "GET" &&
    pathname === productionApiRoutes.system.getRuntimeConfig
  ) {
    sendJson<GetRuntimeConfigResponse>(response, 200, {
      phase: "production-baseline",
      build: runtime.build,
      runtimeConfig: {
        port: runtime.config.port,
        shutdownDrainDelayMs: runtime.config.shutdownDrainDelayMs,
        maxJsonBodyBytes: runtime.config.maxJsonBodyBytes,
        maxSourcePackageJsonBodyBytes:
          runtime.config.maxSourcePackageJsonBodyBytes,
        maxParticipantProgressJsonBodyBytes:
          runtime.config.maxParticipantProgressJsonBodyBytes,
        httpTimeouts: runtime.config.httpTimeouts,
        transportSecurity: runtime.config.transportSecurity,
        operatorAuthRequired: runtime.config.operatorAuthRequired,
        bootstrapAdmin: runtime.config.bootstrapAdmin,
        adminLoginProtection: runtime.config.adminLoginProtection,
        adminPasswordPolicy: runtime.config.adminPasswordPolicy,
        xmlSchema: runtime.config.xmlSchema,
        proofOfWork: runtime.config.proofOfWork,
        participantLoginProtection:
          runtime.config.participantLoginProtection,
        participantAccessTimeZone:
          runtime.config.participantAccessTimeZone,
        storage: {
          kind: runtime.repositoryConfig.kind,
          location: redactStorageLocation(runtime.repositoryConfig.location),
          schemaVersion: runtime.repositoryConfig.schemaVersion
        },
        environment: runtime.config.environment
      }
    });
    return true;
  }
  return false;
}
