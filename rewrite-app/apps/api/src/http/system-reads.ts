import { type ApiRuntime } from "../api-runtime.js";
import type { NativeBroadcaster } from "../native-broadcaster.js";
import { originalRoutesForRelease } from "../original-route-list.js";
import {
  originalSystemReadPath,
  originalSystemVersion,
  projectOriginalSystemConfig
} from "../original-system-config.js";
import { systemCheckMediaPermissionsPolicy } from "../system-check-media.js";
import { sendRedirect, serveFrontendRequest } from "./entry-files.js";
import { isParticipantEntryPath, isSystemCheckEntryPath } from "./entry-paths.js";
import { sendOriginalJson } from "./original-json.js";
import { type HttpRequest } from "./request.js";
import { endResponse, securityHeaders, sendError, sendJson } from "./responses.js";
import {
  type GetSystemTimeResponse,
  productionApiRoutes,
  adminPasswordPolicy
} from "@testcenter-rewrite-app/contracts";

export async function handleSystemReads(
  { request, response, pathname, url }: HttpRequest,
  runtime: ApiRuntime, broadcaster?: NativeBroadcaster
): Promise<boolean> {
  if (request.method === "GET" && isParticipantEntryPath(pathname)) {
    sendRedirect(response, 302, `/app/participant${url.search}`);
    return true;
  }

  if (request.method === "GET" && isSystemCheckEntryPath(pathname)) {
    sendRedirect(response, 302, `/app/system-check${url.search}`);
    return true;
  }

  if (request.method === "GET" && (pathname === "/" || pathname.startsWith("/app"))) {
    await serveFrontendRequest(response, pathname,
      systemCheckMediaPermissionsPolicy(runtime.config.systemCheckMedia, request.headers.host, pathname),
      runtime.config.originalUiVersion);
    return true;
  }

  if (request.method === "GET" && pathname === "/healthz") {
    sendJson(response, 200, {
      status: "ok",
      phase: "production-baseline"
    });
    return true;
  }

  const systemRead = originalSystemReadPath(pathname);
  if (systemRead) {
    response.setHeader("cache-control", "no-store");
    if (request.method === "OPTIONS") {
      response.writeHead(200, { ...securityHeaders, allow: "GET, HEAD, OPTIONS" });
      endResponse(response);
      return true;
    }
    if (request.method !== "GET") {
      response.setHeader("allow", "GET, HEAD, OPTIONS");
      sendError(response, 405, "original_method_not_allowed", "Method not allowed. Must be one of: GET");
      return true;
    }
    if (systemRead === "/list/routes") {
      sendOriginalJson(response, originalRoutesForRelease(runtime.config.originalUiVersion));
      return true;
    }
    if (systemRead === "/version" || systemRead === "/api/") {
      sendOriginalJson(response, {version: originalSystemVersion(runtime.build.commitSha)});
      return true;
    }
    if (systemRead === "/system/status") {
      // File delivery is local. There is no separate file service or Redis file cache.
      sendOriginalJson(response, {
        broadcastingService: broadcaster ? "on" : "off",
        fileService: "off",
        cacheService: "off"
      });
      return true;
    }
    // The native client supplies its own defaults until settings have been saved.
    const settings = await runtime.repository.getApplicationSettings();
    sendOriginalJson(response, projectOriginalSystemConfig({
      request, pathname, settings, commitSha: runtime.build.commitSha,
      originalUiVersion: runtime.config.originalUiVersion,
      publicNativeApiBaseUrl: runtime.config.publicNativeApiBaseUrl,
      challengeScopes: runtime.config.proofOfWork.enabledScopes,
      passwordPolicy: runtime.config.adminPasswordPolicy,
      timeZone: runtime.config.participantAccessTimeZone
    }));
    return true;
  }

  if (
    (request.method === "GET" || request.method === "HEAD") &&
    (pathname === productionApiRoutes.system.getTime || pathname === "/system/time")
  ) {
    response.setHeader("cache-control", "no-store");
    const time: GetSystemTimeResponse = {
      timezone: runtime.config.participantAccessTimeZone,
      timestamp: Date.now()
    };
    if (pathname === "/system/time") sendOriginalJson(response, time);
    else sendJson(response, 200, time);
    return true;
  }
  return false;
}
