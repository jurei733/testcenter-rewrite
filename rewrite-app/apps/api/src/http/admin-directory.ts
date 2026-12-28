import type { FirstSliceServices } from "@testcenter-rewrite-app/application";
import { productionApiRoutes } from "@testcenter-rewrite-app/contracts";
import type {
  AssignAdminRoleRequest,
  AssignAdminRoleResponse,
  CreateAdminUserRequest,
  CreateAdminUserResponse,
  DeleteAdminUserRequest,
  DeleteAdminUserResponse,
  ListAdminAuditEventsResponse,
  ListAdminUsersResponse,
  ResetAdminUserPasswordRequest,
  ResetAdminUserPasswordResponse,
  RevokeAdminRoleRequest,
  RevokeAdminRoleResponse,
  UpdateAdminUserRequest,
  UpdateAdminUserResponse
} from "@testcenter-rewrite-app/contracts";
import {
  formatAdminAuditEventsCsv,
  formatAdminUsersCsv,
  toAdminUserDirectoryItem
} from "./admin-presentation.js";
import { parseAdminAuditEventListQuery, parseAdminUserListQuery } from "./admin-query.js";
import { requireBearerToken } from "./bearer-token.js";
import { decodeRouteGroup } from "./query.js";
import type { HttpRequest } from "./request.js";
import { sendCsv, sendError, sendJson } from "./responses.js";
import {
  adminUserAssignRolePattern,
  adminUserResetPasswordPattern,
  adminUserRevokeRolePattern,
  adminUserUpdatePattern
} from "./route-patterns.js";

type AdminDirectoryRequest = HttpRequest & {
  services: { adminDirectory: Pick<FirstSliceServices["adminDirectory"],
    | "assignAdminRole"
    | "createAdminUser"
    | "deleteAdminUser"
    | "listAdminAuditEvents"
    | "listAdminUsers"
    | "resetAdminUserPassword"
    | "revokeAdminRole"
    | "updateAdminUser"
  > };
  readRequestJsonBody: <T>() => Promise<T>;
  readOptionalRequestJsonBody: <T>() => Promise<T | null>;
};

export async function handleAdminDirectoryHttp(input: AdminDirectoryRequest): Promise<boolean> {
  const {
    request,
    response,
    pathname,
    url,
    services,
    readRequestJsonBody,
    readOptionalRequestJsonBody
  } = input;

  if (
    request.method === "GET" &&
    pathname === productionApiRoutes.admin.listAuditEvents
  ) {
    const sessionToken = requireBearerToken(request, response);
    if (!sessionToken) {
      return true;
    }

    const query = parseAdminAuditEventListQuery(url, response);
    if (!query) {
      return true;
    }

    const items = await services.adminDirectory.listAdminAuditEvents({
      sessionToken,
      ...query
    });
    sendJson<ListAdminAuditEventsResponse>(response, 200, { items });
    return true;
  }

  if (
    request.method === "GET" &&
    pathname === productionApiRoutes.admin.exportAuditEventsCsv
  ) {
    const sessionToken = requireBearerToken(request, response);
    if (!sessionToken) {
      return true;
    }

    const query = parseAdminAuditEventListQuery(url, response);
    if (!query) {
      return true;
    }

    const items = await services.adminDirectory.listAdminAuditEvents({
      sessionToken,
      ...query
    });
    sendCsv(
      response,
      200,
      "admin-audit-events.csv",
      formatAdminAuditEventsCsv(items)
    );
    return true;
  }

  if (
    request.method === "GET" &&
    pathname === productionApiRoutes.admin.listUsers
  ) {
    const sessionToken = requireBearerToken(request, response);
    if (!sessionToken) {
      return true;
    }

    const query = parseAdminUserListQuery(url, response);
    if (!query) {
      return true;
    }

    const items = await services.adminDirectory.listAdminUsers({
      sessionToken,
      ...query
    });
    sendJson<ListAdminUsersResponse>(response, 200, {
      items: items.map(toAdminUserDirectoryItem)
    });
    return true;
  }

  if (
    request.method === "GET" &&
    pathname === productionApiRoutes.admin.exportUsersCsv
  ) {
    const sessionToken = requireBearerToken(request, response);
    if (!sessionToken) {
      return true;
    }

    const query = parseAdminUserListQuery(url, response);
    if (!query) {
      return true;
    }

    const items = await services.adminDirectory.listAdminUsers({
      sessionToken,
      ...query
    });
    sendCsv(
      response,
      200,
      "admin-users.csv",
      formatAdminUsersCsv(items.map(toAdminUserDirectoryItem))
    );
    return true;
  }

  if (
    request.method === "POST" &&
    pathname === productionApiRoutes.admin.createUser
  ) {
    const sessionToken = requireBearerToken(request, response);
    if (!sessionToken) {
      return true;
    }

    const body = await readRequestJsonBody<CreateAdminUserRequest>();
    const item = await services.adminDirectory.createAdminUser({
      sessionToken,
      username: body.username,
      displayName: body.displayName,
      password: body.password,
      confirmationPassword: body.confirmationPassword,
      customTexts: body.customTexts,
      validFrom: body.validFrom,
      validTo: body.validTo,
      validForMinutes: body.validForMinutes,
      roleAssignments: body.roleAssignments
    });
    sendJson<CreateAdminUserResponse>(
      response,
      201,
      toAdminUserDirectoryItem(item)
    );
    return true;
  }

  const adminUserUpdateMatch = adminUserUpdatePattern.exec(pathname);
  if (request.method === "DELETE" && adminUserUpdateMatch?.groups) {
    const adminUserId = decodeRouteGroup(
      adminUserUpdateMatch.groups.adminUserId
    );
    if (!adminUserId) {
      sendError(response, 400, "invalid_admin_user_id", "adminUserId is required.");
      return true;
    }

    const sessionToken = requireBearerToken(request, response);
    if (!sessionToken) {
      return true;
    }

    const body = (await readOptionalRequestJsonBody<DeleteAdminUserRequest>()) ?? {};
    const deletion = await services.adminDirectory.deleteAdminUser({
      sessionToken,
      adminUserId,
      confirmationPassword: body.confirmationPassword
    });
    sendJson<DeleteAdminUserResponse>(response, 200, deletion);
    return true;
  }
  if (request.method === "PATCH" && adminUserUpdateMatch?.groups) {
    const adminUserId = decodeRouteGroup(
      adminUserUpdateMatch.groups.adminUserId
    );
    if (!adminUserId) {
      sendError(response, 400, "invalid_admin_user_id", "adminUserId is required.");
      return true;
    }

    const sessionToken = requireBearerToken(request, response);
    if (!sessionToken) {
      return true;
    }

    const body = await readRequestJsonBody<UpdateAdminUserRequest>();
    const item = await services.adminDirectory.updateAdminUser({
      sessionToken,
      adminUserId,
      displayName: body.displayName,
      status: body.status,
      customTexts: body.customTexts,
      validFrom: body.validFrom,
      validTo: body.validTo,
      validForMinutes: body.validForMinutes
    });
    sendJson<UpdateAdminUserResponse>(
      response,
      200,
      toAdminUserDirectoryItem(item)
    );
    return true;
  }

  const adminUserResetPasswordMatch =
    adminUserResetPasswordPattern.exec(pathname);
  if (request.method === "POST" && adminUserResetPasswordMatch?.groups) {
    const adminUserId = decodeRouteGroup(
      adminUserResetPasswordMatch.groups.adminUserId
    );
    if (!adminUserId) {
      sendError(response, 400, "invalid_admin_user_id", "adminUserId is required.");
      return true;
    }

    const sessionToken = requireBearerToken(request, response);
    if (!sessionToken) {
      return true;
    }

    const body = await readRequestJsonBody<ResetAdminUserPasswordRequest>();
    const item = await services.adminDirectory.resetAdminUserPassword({
      sessionToken,
      adminUserId,
      password: body.password
    });
    sendJson<ResetAdminUserPasswordResponse>(
      response,
      200,
      toAdminUserDirectoryItem(item)
    );
    return true;
  }

  const adminUserAssignRoleMatch = adminUserAssignRolePattern.exec(pathname);
  if (request.method === "POST" && adminUserAssignRoleMatch?.groups) {
    const adminUserId = decodeRouteGroup(
      adminUserAssignRoleMatch.groups.adminUserId
    );
    if (!adminUserId) {
      sendError(response, 400, "invalid_admin_user_id", "adminUserId is required.");
      return true;
    }

    const sessionToken = requireBearerToken(request, response);
    if (!sessionToken) {
      return true;
    }

    const body = await readRequestJsonBody<AssignAdminRoleRequest>();
    const item = await services.adminDirectory.assignAdminRole({
      sessionToken,
      adminUserId,
      role: body.role,
      confirmationPassword: body.confirmationPassword,
      accessMode: body.accessMode,
      tenantKey: body.tenantKey,
      workspaceKey: body.workspaceKey,
      groupKey: body.groupKey,
      monitorProfiles: body.monitorProfiles,
      monitorBookletVisibility: body.monitorBookletVisibility
    });
    sendJson<AssignAdminRoleResponse>(
      response,
      200,
      toAdminUserDirectoryItem(item)
    );
    return true;
  }

  const adminUserRevokeRoleMatch = adminUserRevokeRolePattern.exec(pathname);
  if (request.method === "DELETE" && adminUserRevokeRoleMatch?.groups) {
    const adminUserId = decodeRouteGroup(
      adminUserRevokeRoleMatch.groups.adminUserId
    );
    const roleAssignmentId = decodeRouteGroup(
      adminUserRevokeRoleMatch.groups.roleAssignmentId
    );
    if (!adminUserId) {
      sendError(response, 400, "invalid_admin_user_id", "adminUserId is required.");
      return true;
    }
    if (!roleAssignmentId) {
      sendError(
        response,
        400,
        "invalid_role_assignment_id",
        "roleAssignmentId is required."
      );
      return true;
    }

    const sessionToken = requireBearerToken(request, response);
    if (!sessionToken) {
      return true;
    }

    const body =
      (await readOptionalRequestJsonBody<RevokeAdminRoleRequest>()) ?? {};
    const item = await services.adminDirectory.revokeAdminRole({
      sessionToken,
      adminUserId,
      roleAssignmentId,
      confirmationPassword: body.confirmationPassword
    });
    sendJson<RevokeAdminRoleResponse>(
      response,
      200,
      toAdminUserDirectoryItem(item)
    );
    return true;
  }
  return false;
}
