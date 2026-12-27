import type { FirstSliceServices } from "@testcenter-rewrite-app/application";
import { delegatedAdminWorkspaceView, productionApiRoutes } from "@testcenter-rewrite-app/contracts";
import type {
  AdminSignInRequest,
  AdminSignInResponse,
  AdminSignOutResponse,
  ChangeAdminPasswordRequest,
  ChangeAdminPasswordResponse,
  GetAdminCurrentSessionResponse,
  ListAdminSessionsResponse,
  RevokeAdminSessionResponse,
  RevokeAdminSessionsRequest,
  RevokeAdminSessionsResponse
} from "@testcenter-rewrite-app/contracts";
import type { RouteRuntime } from "../index.js";
import {
  formatAdminSessionsCsv,
  toAdminSessionDirectoryItem,
  toPublicAdminSession,
  toPublicAdminUser
} from "./admin-presentation.js";
import { parseAdminSessionListQuery } from "./admin-query.js";
import { requireBearerToken } from "./bearer-token.js";
import { decodeRouteGroup } from "./query.js";
import type { HttpRequest } from "./request.js";
import { sendCsv, sendError, sendJson } from "./responses.js";
import { adminSessionRevokePattern } from "./route-patterns.js";

type AdminSessionsRequest = HttpRequest & {
  services: Pick<FirstSliceServices, "adminAuth" | "originalAdminSession">;
  runtime: RouteRuntime;
  readRequestJsonBody: <T>() => Promise<T>;
};

export async function handleAdminSessionsHttp(input: AdminSessionsRequest): Promise<boolean> {
  const {
    request,
    response,
    pathname,
    url,
    services,
    runtime,
    readRequestJsonBody
  } = input;

  if (
    request.method === "POST" &&
    pathname === productionApiRoutes.admin.signIn
  ) {
    const body = await readRequestJsonBody<AdminSignInRequest>();
    await runtime.proofOfWork.verify(
      "admin",
      { username: body.username, password: body.password },
      body.proofOfWork?.admin
    );
    const { adminUser, adminSession, roleAssignments } =
      await services.adminAuth.signIn({
        username: body.username,
        password: body.password
      });
    sendJson<AdminSignInResponse>(response, 200, {
      adminUser: toPublicAdminUser(adminUser),
      adminSession: toPublicAdminSession(adminSession),
      roleAssignments,
      sessionToken: adminSession.token
    });
    return true;
  }

  if (
    request.method === "GET" &&
    pathname === productionApiRoutes.admin.currentSession
  ) {
    const sessionToken = requireBearerToken(request, response);
    if (!sessionToken) {
      return true;
    }

    const view = url.searchParams.get("view");
    const showOriginalStarter = view === "original-workspace-starter";
    const showDelegatedAdministration = view === delegatedAdminWorkspaceView;
    const { adminUser, adminSession, roleAssignments, delegatedWorkspaceChoices, delegatedTenantChoices } =
      await services.adminAuth.getCurrentSession({
        sessionToken,
        includeDelegatedWorkspaces: showDelegatedAdministration ||
          showOriginalStarter && url.searchParams.get("delegatedWorkspaces") === "1",
        includeDelegatedTenants: (showOriginalStarter || showDelegatedAdministration || view === "original-tenant-administration") &&
          url.searchParams.get("delegatedTenants") === "1"
      });
    const originalWorkspaceChoices = showOriginalStarter
      ? await services.originalAdminSession.workspaceChoices({token:sessionToken})
      : undefined;
    sendJson<GetAdminCurrentSessionResponse>(response, 200, {
      adminUser: toPublicAdminUser(adminUser),
      adminSession: toPublicAdminSession(adminSession),
      roleAssignments,
      ...(originalWorkspaceChoices === undefined ? {} : {originalWorkspaceChoices}),
      ...(delegatedWorkspaceChoices === undefined ? {} : {delegatedWorkspaceChoices}),
      ...(delegatedTenantChoices === undefined ? {} : {delegatedTenantChoices})
    });
    return true;
  }

  if (
    request.method === "POST" &&
    pathname === productionApiRoutes.admin.signOut
  ) {
    const sessionToken = requireBearerToken(request, response);
    if (!sessionToken) {
      return true;
    }

    const adminSession = await services.adminAuth.signOut({ sessionToken });
    sendJson<AdminSignOutResponse>(response, 200, {
      adminSession: toPublicAdminSession(adminSession)
    });
    return true;
  }

  if (
    request.method === "POST" &&
    pathname === productionApiRoutes.admin.changeOwnPassword
  ) {
    const sessionToken = requireBearerToken(request, response);
    if (!sessionToken) {
      return true;
    }
    const body = await readRequestJsonBody<ChangeAdminPasswordRequest>();
    const result = await services.adminAuth.changeOwnPassword({
      sessionToken,
      currentPassword: body.currentPassword,
      password: body.password
    });
    sendJson<ChangeAdminPasswordResponse>(response, 200, {
      adminUser: toPublicAdminUser(result.adminUser),
      revokedAdminSessionIds: result.revokedAdminSessionIds
    });
    return true;
  }

  if (
    request.method === "GET" &&
    pathname === productionApiRoutes.admin.listSessions
  ) {
    const sessionToken = requireBearerToken(request, response);
    if (!sessionToken) {
      return true;
    }

    const query = parseAdminSessionListQuery(url, response);
    if (!query) {
      return true;
    }

    const items = await services.adminAuth.listAdminSessions({
      sessionToken,
      ...query
    });
    sendJson<ListAdminSessionsResponse>(response, 200, {
      items: items.map(toAdminSessionDirectoryItem)
    });
    return true;
  }

  if (
    request.method === "GET" &&
    pathname === productionApiRoutes.admin.exportSessionsCsv
  ) {
    const sessionToken = requireBearerToken(request, response);
    if (!sessionToken) {
      return true;
    }

    const query = parseAdminSessionListQuery(url, response);
    if (!query) {
      return true;
    }

    const items = await services.adminAuth.listAdminSessions({
      sessionToken,
      ...query
    });
    sendCsv(
      response,
      200,
      "admin-sessions.csv",
      formatAdminSessionsCsv(items.map(toAdminSessionDirectoryItem))
    );
    return true;
  }

  if (
    request.method === "POST" &&
    pathname === productionApiRoutes.admin.revokeSessions
  ) {
    const sessionToken = requireBearerToken(request, response);
    if (!sessionToken) {
      return true;
    }
    const body = await readRequestJsonBody<RevokeAdminSessionsRequest>();
    if (
      !Array.isArray(body.adminSessionIds) ||
      body.adminSessionIds.length < 1 ||
      body.adminSessionIds.length > 50 ||
      body.adminSessionIds.some(
        adminSessionId =>
          typeof adminSessionId !== "string" ||
          !adminSessionId.trim() ||
          adminSessionId.trim().length > 200
      )
    ) {
      sendError(
        response,
        400,
        "admin_session_ids_invalid",
        "adminSessionIds must contain between 1 and 50 non-empty session ids."
      );
      return true;
    }

    const result = await services.adminAuth.revokeAdminSessions({
      sessionToken,
      adminSessionIds: body.adminSessionIds
    });
    sendJson<RevokeAdminSessionsResponse>(response, 200, {
      requestedCount: result.requestedCount,
      adminSessions: result.adminSessions.map(toPublicAdminSession),
      failures: result.failures
    });
    return true;
  }

  const adminSessionRevokeMatch = adminSessionRevokePattern.exec(pathname);
  if (request.method === "DELETE" && adminSessionRevokeMatch?.groups) {
    const adminSessionId = decodeRouteGroup(
      adminSessionRevokeMatch.groups.adminSessionId
    );
    if (!adminSessionId) {
      sendError(
        response,
        400,
        "invalid_admin_session_id",
        "adminSessionId is required."
      );
      return true;
    }

    const sessionToken = requireBearerToken(request, response);
    if (!sessionToken) {
      return true;
    }

    const adminSession = await services.adminAuth.revokeAdminSession({
      sessionToken,
      adminSessionId
    });
    sendJson<RevokeAdminSessionResponse>(response, 200, {
      adminSession: toPublicAdminSession(adminSession)
    });
    return true;
  }
  return false;
}
