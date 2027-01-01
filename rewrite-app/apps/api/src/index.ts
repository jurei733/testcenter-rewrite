import { type ProductionApiServerOptions, createApiRuntime, type ApiRuntime } from "./api-runtime.js";
import { dispatch } from "./http/dispatch.js";
import { handleRequestFailure } from "./http/request-failure.js";
import { headResponses, sendError } from "./http/responses.js";
import { resolveMetricsRouteLabel } from "./http/route-metrics.js";
import { participantResourcePattern, matchResultExport } from "./http/route-patterns.js";
import { NativeBroadcaster } from "./native-broadcaster.js";
import { originalTestRouteLabel, originalResourceLogPath } from "./original-test-http.js";
import { runtimeErrorDetails } from "./runtime-error-details.js";
import { incrementCounter, recordRouteLatency, recordRuntimeOperationalEvent } from "./runtime-metrics.js";
import { productionApiRoutes } from "@testcenter-rewrite-app/contracts";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { URL } from "node:url";

const describeProductionApi = (input: {
  storageKind: string;
  storageSchemaVersion: string | number | null;
  buildCommitSha: string | null;
  buildTimestamp: string | null;
}): string =>
  [
    "Testcenter Rewrite Production API Baseline",
    "workspace=rewrite-app/api",
    "phase=production-baseline",
    `storage=${input.storageKind}`,
    `storageSchemaVersion=${input.storageSchemaVersion ?? "n/a"}`,
    `buildCommitSha=${input.buildCommitSha ?? "n/a"}`,
    `buildTimestamp=${input.buildTimestamp ?? "n/a"}`,
    `routes=${Object.keys(productionApiRoutes).join(",")}`
  ].join("\n");
const createRequestHandler = (runtime: ApiRuntime, broadcaster?:NativeBroadcaster, options: ProductionApiServerOptions = {}) =>
  runtime.requestLifecycle.wrap(async (request: IncomingMessage, response: ServerResponse): Promise<void> => {
    const services = runtime.services;
    const requestId = randomUUID();
    const requestStartedAt = process.hrtime.bigint();
    const method = request.method ?? "UNKNOWN";
    const effectiveMethod = method === "HEAD" ? "GET" : method;
    const metrics = runtime.metrics;
    const requestPathname = new URL(
      request.url ?? "/",
      "http://127.0.0.1"
    ).pathname;
    const resultExport = matchResultExport(effectiveMethod, requestPathname);
    const routeLabel = resolveMetricsRouteLabel(effectiveMethod, requestPathname, resultExport);

    response.setHeader("x-request-id", requestId);
    if (runtime.config.transportSecurity.hstsEnabled) {
      response.setHeader(
        "strict-transport-security",
        "max-age=31536000; includeSubDomains"
      );
    }
    response.once('finish',()=>{if(response.statusCode<400&&!['GET','HEAD','OPTIONS'].includes(method))broadcaster?.wake(routeLabel);});
    metrics.activeRequests += 1;
    metrics.totalRequests += 1;
    incrementCounter(metrics.requestCountsByMethod, method);
    incrementCounter(metrics.requestCountsByRoute, routeLabel);

    let responseOutcomeRecorded = false;
    const recordResponseOutcome = (aborted: boolean): void => {
      if (responseOutcomeRecorded) return;
      responseOutcomeRecorded = true;
      const durationMs = Number(process.hrtime.bigint() - requestStartedAt) / 1_000_000;
      metrics.activeRequests -= 1;
      const context = {
        requestId, method, route: routeLabel,
        // Resource suffixes contain capabilities, including encoded spellings.
        path: originalResourceLogPath(requestPathname) ?? originalTestRouteLabel('',requestPathname)?.trimStart() ?? (participantResourcePattern.test(requestPathname)
          ? requestPathname.replace(/(\/resources\/).*/u, "$1:resourcePath") : requestPathname),
        durationMs: Number(durationMs.toFixed(3)), storageKind: runtime.repositoryConfig.kind
      };
      if (aborted) {
        metrics.abortedRequests += 1;
        recordRuntimeOperationalEvent(runtime, "info", "http_request_aborted", {
          ...context, bodyComplete: request.complete
        });
        return;
      }
      metrics.completedRequests += 1;
      incrementCounter(metrics.responseCountsByStatusCode, response.statusCode);
      recordRouteLatency(metrics, routeLabel, durationMs);
      recordRuntimeOperationalEvent(runtime, "info", "http_request_completed", {
        ...context, statusCode: response.statusCode
      });
    };
    response.once("finish", () => recordResponseOutcome(false));
    response.once("close", () => {
      if (!response.writableFinished) recordResponseOutcome(true);
    });

    if (!request.url || !request.method) {
      sendError(response, 400, "invalid_request", "Missing request URL or method.");
      return;
    }

    if (method === "HEAD") {
      headResponses.add(response);
      request.method = effectiveMethod;
    }

    const url = new URL(request.url, "http://127.0.0.1");
    const pathname = url.pathname;
    const systemCheckMedia = runtime.config.systemCheckMedia;
    if (systemCheckMedia) {
      response.setHeader("content-security-policy", "frame-ancestors 'none'");
      if (request.headers.host === systemCheckMedia.mediaOrigin.host) {
        sendError(response, 421, "misdirected_request", "The media host is served separately.");
        return;
      }
      const destination = request.headers["sec-fetch-dest"];
      if ((destination === "iframe" || destination === "frame") &&
          !(effectiveMethod === "GET" && (participantResourcePattern.test(pathname) || originalResourceLogPath(pathname)))) {
        response.setHeader("cache-control", "no-store");
        sendError(response, 403, "framed_document_forbidden", "Open the application in a top-level window.");
        return;
      }
    }
    const http = { request, response, url, pathname, services };
    try {
      await dispatch(http, runtime, requestId, method, routeLabel, resultExport, options, broadcaster);
    } catch (error) {
      handleRequestFailure(error, runtime, request, response, requestId, method, routeLabel);
    }
  });

const recordStorageShutdownFailure = (
  runtime: ApiRuntime,
  error: unknown
): void => {
  recordRuntimeOperationalEvent(runtime, "error", "storage_shutdown_failed", {
    storageKind: runtime.repositoryConfig.kind,
    error: runtimeErrorDetails(error, runtime.repositoryConfig.kind === "postgres")
  });
};

const applyHttpServerTimeouts = (
  server: ReturnType<typeof createServer>,
  runtime: ApiRuntime
): void => {
  server.headersTimeout = runtime.config.httpTimeouts.headersTimeoutMs;
  server.requestTimeout = runtime.config.httpTimeouts.requestTimeoutMs;
  server.keepAliveTimeout = runtime.config.httpTimeouts.keepAliveTimeoutMs;
};

const createNativeBroadcaster=(runtime:ApiRuntime)=>['true','1'].includes((process.env.FIRST_SLICE_NATIVE_WEBSOCKET_ENABLED??'').toLowerCase())
  ?new NativeBroadcaster(runtime.services,operation=>runtime.requestLifecycle.wrap(operation)(),stage=>recordRuntimeOperationalEvent(runtime,"error","native_broadcast_failed",{stage})):undefined;

export const createProductionApiServer = async (options: ProductionApiServerOptions = {}) =>
  {
    const runtime = await createApiRuntime(options);
    const broadcaster=createNativeBroadcaster(runtime);
    const server = createServer(createRequestHandler(runtime,broadcaster,options));broadcaster?.attach(server);
    applyHttpServerTimeouts(server, runtime);
    let shutdownPromise: Promise<void> | undefined;
    const shutdownRuntime = () => shutdownPromise ??= runtime.shutdown();
    server.once("close", () => {
      void shutdownRuntime().catch(error => recordStorageShutdownFailure(runtime, error));
    });
    const close = server.close.bind(server);
    server.close = callback => {broadcaster?.close();return close(error => {
      void shutdownRuntime().then(() => callback?.(error), failure => {
        if (callback) callback(error ?? failure as Error);
        else server.emit("error", failure);
      });
    });};
    return server;
  };

if (import.meta.url === `file://${process.argv[1]}`) {
  const runtime = await createApiRuntime().catch(error => {
    if (process.env.FIRST_SLICE_STORE !== "postgres") throw error;
    // Node reports top-level startup failures to stderr.
    throw new Error("PostgreSQL API startup failed.", { cause: runtimeErrorDetails(error, true) });
  });
  const redactPostgres = runtime.repositoryConfig.kind === "postgres";
  const port = runtime.config.port;
  const shutdownDrainDelayMs = runtime.config.shutdownDrainDelayMs;
  const broadcaster=createNativeBroadcaster(runtime);
  const server = createServer(createRequestHandler(runtime,broadcaster));broadcaster?.attach(server);
  applyHttpServerTimeouts(server, runtime);
  let shuttingDown = false;

  const closeServer = () => {
    broadcaster?.close();
    server.closeIdleConnections?.();
    const forceCloseHandle = setTimeout(() => {
      server.closeAllConnections?.();
    }, 1_000);
    forceCloseHandle.unref();

    server.close(async closeError => {
      clearTimeout(forceCloseHandle);
      let failed = Boolean(closeError);
      if (closeError) {
        if (redactPostgres) {
          recordRuntimeOperationalEvent(runtime, "error", "http_server_close_failed", {
            storageKind: runtime.repositoryConfig.kind,
            error: runtimeErrorDetails(closeError, true)
          });
        } else {
          process.stderr.write(`${String(closeError)}\n`);
        }
      }
      try {
        await runtime.shutdown();
      } catch (error) {
        failed = true;
        recordStorageShutdownFailure(runtime, error);
      }
      if (!failed) {
        process.exit(0);
      }
      process.exitCode = 1;
      // Wait for the diagnostic writes before forcing exit.
      process.stderr.write("", () => process.exit(1));
    });
  };

  const shutdown = (signal: string) => {
    if (shuttingDown) {
      return;
    }
    shuttingDown = true;
    runtime.lifecycle.phase = "draining";
    runtime.lifecycle.shutdownRequestedAt = new Date().toISOString();
    recordRuntimeOperationalEvent(runtime, "info", "process_shutdown_requested", {
      signal,
      storageKind: runtime.repositoryConfig.kind,
      shutdownDrainDelayMs
    });
    process.stdout.write(`shutdown_signal=${signal}\n`);
    setTimeout(closeServer, Math.max(0, shutdownDrainDelayMs)).unref();

    setTimeout(() => {
      process.stderr.write("shutdown_timeout_exceeded\n");
      process.exit(1);
    }, shutdownDrainDelayMs + 5_000);
  };

  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("uncaughtException", error => {
    recordRuntimeOperationalEvent(runtime, "error", "process_uncaught_exception", {
      storageKind: runtime.repositoryConfig.kind,
      error: redactPostgres ? runtimeErrorDetails(error, true) : {
        name: error.name,
        message: error.message
      }
    });
    shutdown("uncaughtException");
  });
  process.on("unhandledRejection", reason => {
    recordRuntimeOperationalEvent(runtime, "error", "process_unhandled_rejection", {
      storageKind: runtime.repositoryConfig.kind,
      reason:
        redactPostgres ? runtimeErrorDetails(reason, true) : reason instanceof Error
          ? {
              name: reason.name,
              message: reason.message
            }
          : { message: String(reason) }
    });
    shutdown("unhandledRejection");
  });

  server.listen(port, () => {
    recordRuntimeOperationalEvent(runtime, "info", "process_started", {
      storageKind: runtime.repositoryConfig.kind,
      storageSchemaVersion: runtime.repositoryConfig.schemaVersion,
      buildCommitSha: runtime.build.commitSha,
      buildTimestamp: runtime.build.builtAt,
      port
    });
    process.stdout.write(
      `${describeProductionApi({
        storageKind: runtime.repositoryConfig.kind,
        storageSchemaVersion: runtime.repositoryConfig.schemaVersion,
        buildCommitSha: runtime.build.commitSha,
        buildTimestamp: runtime.build.builtAt
      })}\n`
    );
    process.stdout.write(`listening=http://127.0.0.1:${port}\n`);
  });
}
