import { FirstSliceError } from "@testcenter-rewrite-app/application";
import { delegatedAdminWorkspaceView } from "@testcenter-rewrite-app/contracts";
import type {
  AdminAuditEventListQuery,
  AdminSessionListQuery,
  AdminUserAccessStatus,
  AdminUserListQuery,
  DelegatedAdminReadScope
} from "@testcenter-rewrite-app/contracts";
import { adminAuditEventTypes } from "@testcenter-rewrite-app/domain";
import type {
  AdminAuditEventType,
  AdminRole,
  AdminSessionStatus,
  AdminUserStatus
} from "@testcenter-rewrite-app/domain";
import type { ServerResponse } from "node:http";
import { URL } from "node:url";
import { sendError } from "./responses.js";

const parseDelegatedAdminReadScope = (
  url: URL,
  targetKey?: "adminUserId" | "subjectAdminUserId"
): DelegatedAdminReadScope | undefined => {
  const query = url.searchParams;
  if (!query.getAll("view").includes(delegatedAdminWorkspaceView)) return undefined;
  const exact = (key: string) => {
    const values = query.getAll(key);
    return values.length === 1 && values[0] === values[0]?.trim() ? values[0] : undefined;
  };
  const tenantKey = exact("tenantKey");
  const workspaceKey = exact("workspaceKey");
  if (!tenantKey || !workspaceKey || query.getAll("view").length !== 1 || (targetKey && !exact(targetKey))) {
    throw new FirstSliceError(400, "delegated_admin_scope_invalid", "An exact workspace scope and the requested account are required.");
  }
  return { tenantKey, workspaceKey };
};

export const parseAdminUserListQuery = (
  url: URL,
  response: ServerResponse
): AdminUserListQuery | null => {
  const username = url.searchParams.get("username")?.trim() || undefined;
  const status = url.searchParams.get("status")?.trim() || undefined;
  if (status && status !== "active" && status !== "disabled") {
    sendError(
      response,
      400,
      "admin_user_status_invalid",
      `Admin user status '${status}' is not supported.`
    );
    return null;
  }

  const accessStatus =
    url.searchParams.get("accessStatus")?.trim() || undefined;
  if (
    accessStatus &&
    accessStatus !== "available" &&
    accessStatus !== "scheduled" &&
    accessStatus !== "expired"
  ) {
    sendError(
      response,
      400,
      "admin_access_status_invalid",
      `Admin access status '${accessStatus}' is not supported.`
    );
    return null;
  }

  const passwordChangeRequiredRaw =
    url.searchParams.get("passwordChangeRequired")?.trim() || undefined;
  if (
    passwordChangeRequiredRaw &&
    passwordChangeRequiredRaw !== "true" &&
    passwordChangeRequiredRaw !== "false"
  ) {
    sendError(
      response,
      400,
      "admin_password_change_required_filter_invalid",
      "passwordChangeRequired must be true or false when provided."
    );
    return null;
  }

  const role = url.searchParams.get("role")?.trim() || undefined;
  if (
    role &&
    role !== "platform_admin" &&
    role !== "tenant_admin" &&
    role !== "workspace_admin" &&
    role !== "study_monitor" &&
    role !== "group_monitor" &&
    role !== "system_check"
  ) {
    sendError(
      response,
      400,
      "admin_role_invalid",
      `Admin role '${role}' is not supported.`
    );
    return null;
  }

  const limitRawValue = url.searchParams.get("limit")?.trim() || undefined;
  const limit = limitRawValue ? Number.parseInt(limitRawValue, 10) : undefined;
  if (
    limitRawValue &&
    (!/^\d+$/.test(limitRawValue) || !limit || limit < 1 || limit > 500)
  ) {
    sendError(
      response,
      400,
      "admin_user_limit_invalid",
      "Admin user limit must be an integer between 1 and 500."
    );
    return null;
  }

  return {
    delegatedWorkspace: parseDelegatedAdminReadScope(url),
    username,
    status: status as AdminUserStatus | undefined,
    accessStatus: accessStatus as AdminUserAccessStatus | undefined,
    passwordChangeRequired:
      passwordChangeRequiredRaw === undefined
        ? undefined
        : passwordChangeRequiredRaw === "true",
    role: role as AdminRole | undefined,
    tenantKey: url.searchParams.get("tenantKey")?.trim() || undefined,
    workspaceKey: url.searchParams.get("workspaceKey")?.trim() || undefined,
    limit
  };
};

export const parseAdminSessionListQuery = (
  url: URL,
  response: ServerResponse
): AdminSessionListQuery | null => {
  const status = url.searchParams.get("status")?.trim() || undefined;
  if (
    status &&
    status !== "active" &&
    status !== "expired" &&
    status !== "revoked"
  ) {
    sendError(
      response,
      400,
      "admin_session_status_invalid",
      `Admin session status '${status}' is not supported.`
    );
    return null;
  }

  const limitRawValue = url.searchParams.get("limit")?.trim() || undefined;
  const limit = limitRawValue ? Number.parseInt(limitRawValue, 10) : undefined;
  if (
    limitRawValue &&
    (!/^\d+$/.test(limitRawValue) || !limit || limit < 1 || limit > 500)
  ) {
    sendError(
      response,
      400,
      "admin_session_limit_invalid",
      "Admin session limit must be an integer between 1 and 500."
    );
    return null;
  }

  return {
    delegatedWorkspace: parseDelegatedAdminReadScope(url, "adminUserId"),
    adminUserId: url.searchParams.get("adminUserId")?.trim() || undefined,
    status: status as AdminSessionStatus | undefined,
    limit
  };
};

export const parseAdminAuditEventListQuery = (
  url: URL,
  response: ServerResponse
): AdminAuditEventListQuery | null => {
  const eventType = url.searchParams.get("eventType")?.trim() || undefined;
  if (eventType && !adminAuditEventTypes.includes(eventType as AdminAuditEventType)) {
    sendError(
      response,
      400,
      "admin_audit_event_type_invalid",
      `Admin audit event type '${eventType}' is not supported.`
    );
    return null;
  }

  const limitRawValue = url.searchParams.get("limit")?.trim() || undefined;
  const limit = limitRawValue ? Number.parseInt(limitRawValue, 10) : undefined;
  if (
    limitRawValue &&
    (!/^\d+$/.test(limitRawValue) || !limit || limit < 1 || limit > 500)
  ) {
    sendError(
      response,
      400,
      "admin_audit_limit_invalid",
      "Admin audit limit must be an integer between 1 and 500."
    );
    return null;
  }

  return {
    delegatedWorkspace: parseDelegatedAdminReadScope(url, "subjectAdminUserId"),
    eventType: eventType as AdminAuditEventType | undefined,
    actorAdminUserId:
      url.searchParams.get("actorAdminUserId")?.trim() || undefined,
    subjectAdminUserId:
      url.searchParams.get("subjectAdminUserId")?.trim() || undefined,
    limit
  };
};
