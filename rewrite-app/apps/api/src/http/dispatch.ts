import { type ProductionApiServerOptions, type ApiRuntime } from "../api-runtime.js";
import type { NativeBroadcaster } from "../native-broadcaster.js";
import { redactStorageLocation } from "../runtime-storage.js";
import { handleAdminBootstrapHttp } from "./admin-bootstrap.js";
import { handleAdminDirectoryHttp } from "./admin-directory.js";
import { handleAdminSessionsHttp } from "./admin-sessions.js";
import { handleApplicationAssetHttp } from "./application-asset.js";
import { handleApplicationChangesHttp } from "./application-changes.js";
import { handleApplicationSettingsHttp } from "./application-settings.js";
import { handleOperationalRoutes } from "./operational-routes.js";
import { handleWorkspaceRoutes, handleResultRoutes } from "./operator-routes.js";
import { handleOriginalRoutes } from "./original-routes.js";
import { handleParticipantRoutes } from "./participant-routes.js";
import { MAX_APPLICATION_SETTINGS_JSON_BODY_BYTES, readJsonBody, readOptionalJsonBody } from "./request-body.js";
import { type HttpRequest } from "./request.js";
import { sendError, sendJson } from "./responses.js";
import { authorizeParticipantRoute, rejectOperatorAccess } from "./route-access.js";
import { type ResultExportMatch } from "./route-patterns.js";
import { handleSpeedTest } from "./speed-test.js";
import { handleSupportRoutes } from "./support-routes.js";
import { handleSystemCheckAccessHttp } from "./system-check-access.js";
import { handleSystemReads } from "./system-reads.js";
import { type FirstSliceServices, firstSliceUseCases } from "@testcenter-rewrite-app/application";
import { productionApiRoutes, resolveRoutePath } from "@testcenter-rewrite-app/contracts";
import { firstProductionSliceCapabilities } from "@testcenter-rewrite-app/domain";

// The public entry points must run after participant authorization and before
// operator authorization. A matched handler always owns the entire response.
export async function dispatch(
  http: HttpRequest & { services: FirstSliceServices }, runtime: ApiRuntime,
  requestId: string, method: string, routeLabel: string, resultExport: ResultExportMatch,
  options: ProductionApiServerOptions, broadcaster?: NativeBroadcaster
): Promise<void> {
  const { request, response, pathname, services } = http;
  await authorizeParticipantRoute(services, request, pathname);
  if (await handleSystemReads(http, runtime, broadcaster)) return;
  if (await handleSpeedTest(http)) return;
  if (await handleOperationalRoutes(http, runtime, requestId, method, routeLabel)) return;
  if (await handleOriginalRoutes(http, runtime, requestId, method, options, broadcaster)) return;

  const readRequestJsonBody = <T>(): Promise<T> =>
    readJsonBody<T>(request, runtime.config.maxJsonBodyBytes);
  const readSourcePackageRequestJsonBody = <T>(): Promise<T> =>
    readJsonBody<T>(request, runtime.config.maxSourcePackageJsonBodyBytes);
  const readParticipantProgressRequestJsonBody = <T>(): Promise<T> =>
    readJsonBody<T>(
      request,
      runtime.config.maxParticipantProgressJsonBodyBytes
    );
  const readOptionalRequestJsonBody = <T>(): Promise<T | null> =>
    readOptionalJsonBody<T>(request, runtime.config.maxJsonBodyBytes);
  const userAgentHeader = request.headers["user-agent"];
  const requestUserAgent = Array.isArray(userAgentHeader)
    ? userAgentHeader[0] ?? null
    : userAgentHeader ?? null;

  if (await handleSupportRoutes(http, runtime, readRequestJsonBody)) return;
  if (await handleAdminRoutes(http, runtime, readRequestJsonBody, readOptionalRequestJsonBody)) return;

  if (await rejectOperatorAccess(runtime, request, response, pathname, resultExport)) return;
  if (await handleWorkspaceRoutes(http, runtime, readRequestJsonBody, readSourcePackageRequestJsonBody)) return;
  if (await handleResultRoutes(http, runtime, readRequestJsonBody, requestUserAgent, resultExport)) return;
  if (await handleParticipantRoutes(http, runtime, readRequestJsonBody, readOptionalRequestJsonBody,
    readParticipantProgressRequestJsonBody, requestUserAgent)) return;

  if (request.method === "GET" && pathname === "/manifest") {
    const workspaceCreateExample = resolveRoutePath(
      productionApiRoutes.workspace.createWorkspace,
      { tenantKey: "demo-tenant" }
    );
    const workspaceOverviewExample = resolveRoutePath(
      productionApiRoutes.workspace.getWorkspaceOverview,
      {
        tenantKey: "demo-tenant",
        workspaceKey: "demo-workspace"
      }
    );
    sendJson(response, 200, {
      workspace: "rewrite-app/api",
      phase: "production-baseline",
      build: runtime.build,
      storage: {
        kind: runtime.repositoryConfig.kind,
        location: redactStorageLocation(runtime.repositoryConfig.location),
        schemaVersion: runtime.repositoryConfig.schemaVersion
      },
      routes: productionApiRoutes,
      useCases: firstSliceUseCases,
      capabilities: firstProductionSliceCapabilities,
      examples: {
        workspaceCreate: workspaceCreateExample,
        workspaceOverview: workspaceOverviewExample
      }
    });
    return;
  }

  runtime.metrics.errorCounts.routeNotFound += 1;
  sendError(response, 404, "route_not_found", `No route matches '${pathname}'.`);
}

// These handlers perform their own authorization before the operator gate.
async function handleAdminRoutes(
  http: HttpRequest & { services: FirstSliceServices },
  runtime: ApiRuntime,
  readRequestJsonBody: <T>() => Promise<T>,
  readOptionalRequestJsonBody: <T>() => Promise<T | null>
): Promise<boolean> {
  const readApplicationSettingsRequestJsonBody = <T>(): Promise<T> =>
    readJsonBody<T>(http.request, MAX_APPLICATION_SETTINGS_JSON_BODY_BYTES);
  if (await handleApplicationSettingsHttp(http)) return true;
  if (await handleApplicationAssetHttp(http)) return true;
  if (await handleSystemCheckAccessHttp({ ...http, runtime })) return true;
  if (await handleAdminBootstrapHttp({ ...http, readRequestJsonBody })) return true;
  if (await handleApplicationChangesHttp({
      ...http,
      readApplicationSettingsRequestJsonBody,
      readOptionalRequestJsonBody
    })) return true;
  if (await handleAdminSessionsHttp({ ...http, runtime, readRequestJsonBody })) return true;
  if (await handleAdminDirectoryHttp({ ...http, readRequestJsonBody, readOptionalRequestJsonBody })) return true;
  return false;
}
