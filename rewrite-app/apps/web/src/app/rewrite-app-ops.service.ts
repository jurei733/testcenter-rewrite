import { Injectable, inject } from "@angular/core";
import { distinctOperatorLabels } from "./operator-choice-labels";

import type {
  AdminAccessWindowErrorDetails,
  AdminSignInRequest,
  AdminSignInResponse,
  AdminSignOutResponse,
  AssignAdminRoleRequest,
  AssignAdminRoleResponse,
  BootstrapAdminUserRequest,
  BootstrapAdminUserResponse,
  CreateAdminUserRequest,
  CreateAdminUserResponse,
  DeleteAdminUserResponse,
  DeleteAdminUserRequest,
  GetAdminCurrentSessionResponse,
  ListAdminSessionsResponse,
  ListAdminAuditEventsResponse,
  ListAdminUsersResponse,
  ResetAdminUserPasswordRequest,
  ResetAdminUserPasswordResponse,
  RevokeAdminRoleRequest,
  RevokeAdminRoleResponse,
  RevokeAdminSessionsRequest,
  RevokeAdminSessionsResponse,
  RevokeAdminSessionResponse,
  UpdateAdminUserRequest,
  UpdateAdminUserResponse
} from "@testcenter-rewrite-app/contracts";
import {
  formatMonitorDateCustomText,
  mergeMonitorCustomTextScopes,
  productionApiRoutes,
  resolveOperatorAccessMode,
  resolveRoutePath
} from "@testcenter-rewrite-app/contracts";
import type {
  AdminUserStatus,
  MonitorViewProfile
} from "@testcenter-rewrite-app/domain";

import { RewriteAppShellFeedbackService } from "./rewrite-app-shell-feedback.service";
import { startOriginalAdminSignIn } from "./native-participant/original-participant-bookmark";
import type { ApiErrorLike } from "./rewrite-app-api.service";
import { ApplicationSettingsService } from "./application-settings.service";
import { RewriteAppShellPersistenceService } from "./rewrite-app-shell-persistence.service";
import { RewriteAppShellRequestService } from "./rewrite-app-shell-request.service";
import { downloadTextFile } from "./download-text-file";
import {
  refreshMetricsOnlyAction,
  refreshOperationalDiagnosticsAction
} from "./rewrite-app-shell.ops";
import { parseJsonDocument, prettyPrintJson } from "./rewrite-app-shell.readers";
import { RewriteAppShellOpsHostsService } from "./rewrite-app-shell-ops-hosts.service";
import { RewriteAppUiStateService } from "./rewrite-app-ui-state.service";
import { ProofOfWorkService } from "./proof-of-work.service";

export type AdminUserStatusBatchResult = {
  requestedCount: number;
  succeededAdminUserIds: string[];
  failures: Array<{
    adminUserId: string;
    error: string;
  }>;
};

export type AdminUserRoleBatchResult = {
  requestedCount: number;
  succeededAdminUserIds: string[];
  failures: Array<{
    adminUserId: string;
    error: string;
  }>;
};

export type AdminUserDeletionBatchResult = {
  requestedCount: number;
  deletions: DeleteAdminUserResponse[];
  failures: Array<{
    adminUserId: string;
    error: string;
  }>;
};

export type AdminUserPasswordBatchCredential = {
  adminUserId: string;
  username: string;
  password: string;
};

export type AdminUserPasswordBatchResult = {
  requestedCount: number;
  credentials: AdminUserPasswordBatchCredential[];
  failures: Array<{
    adminUserId: string;
    username: string;
    error: string;
  }>;
};

@Injectable({ providedIn: "root" })
export class RewriteAppOpsService {
  private readonly hosts = inject(RewriteAppShellOpsHostsService);
  private readonly requestState = inject(RewriteAppShellRequestService);
  private readonly feedback = inject(RewriteAppShellFeedbackService);
  private readonly persistence = inject(RewriteAppShellPersistenceService);
  private readonly uiState = inject(RewriteAppUiStateService);
  private readonly applicationSettings = inject(ApplicationSettingsService);
  private readonly proofOfWork = inject(ProofOfWorkService);

  private readonly opsState = this.uiState.ops;

  async refreshOperationalDiagnostics(quiet = false): Promise<void> {
    await refreshOperationalDiagnosticsAction(this.hosts.createShellOpsHost(), quiet);
  }

  async refreshMetricsOnly(): Promise<void> {
    await refreshMetricsOnlyAction(this.hosts.createShellOpsHost());
  }

  async bootstrapOrSignInAdmin(): Promise<void> {
    try {
      await this.bootstrapAdminUser();
    } catch (error) {
      if (
        !this.requestState.isApiError(error) ||
        error.error !== "admin_bootstrap_already_completed"
      ) {
        throw error;
      }
      this.feedback.rememberActivity(
        "Admin Bootstrap Skipped",
        "An admin user already exists; signing in with the provided credentials."
      );
    }

    await this.signInAdmin();
  }

  async bootstrapAdmin(): Promise<void> {
    await this.bootstrapAdminUser();
    this.opsState.adminPassword = "";
    this.persistence.persistShellState();
  }

  async signInAdmin(): Promise<void> {
    this.opsState.adminAccessWindowNotice = "";
    const completeSignIn = startOriginalAdminSignIn();
    let payload: AdminSignInResponse;
    try {
      const credentials = await this.proofOfWork.protectAdmin({
        username: this.opsState.adminUsername.trim(),
        password: this.opsState.adminPassword
      });
      payload = await this.requestState.request<AdminSignInResponse>(
        "Admin Sign In",
        "POST",
        productionApiRoutes.admin.signIn,
        credentials satisfies AdminSignInRequest
      );
    } catch (error) {
      const notice = this.readAdminAccessWindowNotice(error);
      if (notice) {
        this.opsState.adminAccessWindowNotice = notice;
      }
      throw error;
    }

    this.applyAdminAuthPayload(payload);
    this.uiState.setAdminSessionToken(payload.sessionToken);
    this.uiState.publishOriginalAccountRights();
    this.opsState.adminPassword = "";
    this.feedback.rememberActivity(
      "Admin Signed In",
      `${payload.adminUser.username} has ${payload.roleAssignments.length} role assignment(s).`
    );
    this.persistence.persistShellState();
    const mode = resolveOperatorAccessMode(payload.roleAssignments);
    if (mode === "admin" || mode === "admin_read_only") completeSignIn();
  }

  private readAdminAccessWindowNotice(error: unknown): string | null {
    if (
      !this.requestState.isApiError(error) ||
      (error.error !== "admin_access_not_started" &&
        error.error !== "admin_access_expired") ||
      !this.isAdminAccessWindowErrorDetails(error.details)
    ) {
      return null;
    }
    const details = error.details;
    const date = this.formatDateTime(details.accessAt);
    const customTexts = mergeMonitorCustomTextScopes(
      this.applicationSettings.settings().customTexts,
      details.customTexts
    );
    return formatMonitorDateCustomText(
      customTexts,
      details.accessStatus === "expired"
        ? "gm_selection_text_expired"
        : "gm_selection_text_scheduled",
      date
    );
  }

  private isAdminAccessWindowErrorDetails(
    value: unknown
  ): value is AdminAccessWindowErrorDetails {
    if (!value || typeof value !== "object") {
      return false;
    }
    const candidate = value as Partial<AdminAccessWindowErrorDetails>;
    return (
      (candidate.accessStatus === "scheduled" ||
        candidate.accessStatus === "expired") &&
      typeof candidate.accessAt === "string" &&
      !!candidate.customTexts &&
      typeof candidate.customTexts === "object" &&
      !Array.isArray(candidate.customTexts)
    );
  }

  private formatDateTime(value: string): string {
    const timestamp = Date.parse(value);
    return Number.isFinite(timestamp) ? new Date(timestamp).toLocaleString() : value;
  }

  async refreshAdminSession({
    publishOriginalRights = false,
    includeOriginalWorkspaceChoices = false,
    includeDelegatedWorkspaceChoices = false,
    includeDelegatedTenantChoices = false,
    onAdminSessionRejected
  }: {
    publishOriginalRights?: boolean;
    includeOriginalWorkspaceChoices?: boolean;
    includeDelegatedWorkspaceChoices?: boolean;
    includeDelegatedTenantChoices?: boolean;
    onAdminSessionRejected?: (error: ApiErrorLike) => void;
  } = {}): Promise<GetAdminCurrentSessionResponse | undefined> {
    const token = this.opsState.adminSessionToken.trim();
    const generation = this.uiState.adminSessionOwnerGeneration();
    if (!token) {
      return;
    }
    const view = includeOriginalWorkspaceChoices ? "original-workspace-starter"
      : includeDelegatedWorkspaceChoices ? "original-delegated-administration"
      : includeDelegatedTenantChoices ? "original-tenant-administration" : null;
    const includeDelegation = includeOriginalWorkspaceChoices && includeDelegatedWorkspaceChoices;
    const query = view ? new URLSearchParams({ view }) : null;
    if (includeDelegation) query?.set("delegatedWorkspaces", "1");
    if (includeDelegatedTenantChoices) query?.set("delegatedTenants", "1");
    const payload = await this.requestState.request<GetAdminCurrentSessionResponse>(
      "Admin Current Session",
      "GET",
      productionApiRoutes.admin.currentSession + (query ? "?" + query : ""),
      undefined,
      { headers: { authorization: `Bearer ${token}` }, quiet: publishOriginalRights, onAdminSessionRejected }
    );

    if (token !== this.opsState.adminSessionToken.trim() ||
        generation !== this.uiState.adminSessionOwnerGeneration()) {
      return;
    }
    this.applyAdminAuthPayload({
      adminUser: payload.adminUser,
      adminSession: payload.adminSession,
      roleAssignments: payload.roleAssignments
    });
    if (publishOriginalRights) {
      this.uiState.publishOriginalAccountRights();
    } else {
      this.feedback.rememberActivity(
        "Admin Session Refreshed",
        `${payload.adminUser.username} is authenticated.`
      );
    }
    this.persistence.persistShellState();
    const {originalWorkspaceChoices, delegatedWorkspaceChoices, delegatedTenantChoices} = payload;
    return {
      ...payload,
      ...(originalWorkspaceChoices && {originalWorkspaceChoices: distinctOperatorLabels(originalWorkspaceChoices)}),
      ...(delegatedWorkspaceChoices && {delegatedWorkspaceChoices: distinctOperatorLabels(delegatedWorkspaceChoices)}),
      ...(delegatedTenantChoices && {delegatedTenantChoices: distinctOperatorLabels(delegatedTenantChoices)})
    };
  }

  async refreshAdminSessions(): Promise<void> {
    if (!this.hasAdminSession()) {
      return;
    }
    const payload = await this.requestState.request<ListAdminSessionsResponse>(
      "Admin Sessions",
      "GET",
      this.buildAdminSessionsPath(),
      undefined,
      { headers: this.createAdminHeaders() }
    );

    this.opsState.adminSessionsView = prettyPrintJson(
      payload,
      this.opsState.adminSessionsView
    );
    this.feedback.rememberActivity(
      "Admin Sessions Refreshed",
      `${payload.items.length} admin session(s) loaded from persistent storage.`
    );
  }

  async signOutAdmin(): Promise<void> {
    if (!this.hasAdminSession()) {
      return;
    }
    const payload = await this.requestState.request<AdminSignOutResponse>(
      "Admin Sign Out",
      "POST",
      productionApiRoutes.admin.signOut,
      undefined,
      { headers: this.createAdminHeaders() }
    );

    this.opsState.adminSessionView = prettyPrintJson(
      payload,
      this.opsState.adminSessionView
    );
    this.uiState.setAdminSessionToken("");
    this.feedback.rememberActivity(
      "Admin Signed Out",
      `Session ${payload.adminSession.adminSessionId} was revoked.`
    );
    this.persistence.persistShellState();
  }

  async revokeAdminSession(): Promise<void> {
    if (!this.hasAdminSession()) {
      return;
    }
    const adminSessionId = this.opsState.adminSessionRevokeTargetId.trim();
    const payload = await this.requestState.request<RevokeAdminSessionResponse>(
      "Revoke Admin Session",
      "DELETE",
      resolveRoutePath(productionApiRoutes.admin.revokeSession, {
        adminSessionId
      }),
      undefined,
      { headers: this.createAdminHeaders() }
    );

    this.opsState.adminSessionRevokeTargetId = "";
    this.feedback.rememberActivity(
      "Admin Session Revoked",
      `Session ${payload.adminSession.adminSessionId} was revoked.`
    );
    this.persistence.persistShellState();
    await this.refreshAdminSessions();
  }

  async revokeAdminSessions(
    adminSessionIds: string[]
  ): Promise<RevokeAdminSessionsResponse> {
    if (!this.hasAdminSession()) {
      return {
        requestedCount: 0,
        adminSessions: [],
        failures: []
      };
    }
    const uniqueAdminSessionIds = [
      ...new Set(
        adminSessionIds.map(adminSessionId => adminSessionId.trim()).filter(Boolean)
      )
    ].slice(0, 50);
    const payload = await this.requestState.request<RevokeAdminSessionsResponse>(
      "Revoke Selected Admin Sessions",
      "POST",
      productionApiRoutes.admin.revokeSessions,
      {
        adminSessionIds: uniqueAdminSessionIds
      } satisfies RevokeAdminSessionsRequest,
      { headers: this.createAdminHeaders() }
    );

    this.feedback.rememberActivity(
      "Admin Session Batch Revoked",
      `${payload.adminSessions.length}/${payload.requestedCount} selected session(s) revoked; ${payload.failures.length} failed.`
    );
    await this.refreshAdminSessions();
    return payload;
  }

  async exportAdminSessionsCsv(): Promise<void> {
    if (!this.hasAdminSession()) {
      return;
    }
    const csv = await this.requestState.request<string>(
      "Admin Sessions CSV",
      "GET",
      this.buildAdminSessionsExportPath(),
      undefined,
      {
        headers: {
          ...this.createAdminHeaders(),
          Accept: "text/csv"
        }
      }
    );

    this.opsState.adminSessionsExportView = csv;
    downloadTextFile({
      filename: "admin-sessions.csv",
      mediaType: "text/csv;charset=utf-8",
      text: csv
    });
    this.feedback.rememberActivity(
      "Admin Sessions CSV Downloaded",
      `${csv.split(/\r?\n/).filter(Boolean).length - 1} admin session row(s) exported to admin-sessions.csv.`
    );
  }

  async refreshAdminUsers(): Promise<void> {
    if (!this.hasAdminSession()) {
      return;
    }
    const payload = await this.requestState.request<ListAdminUsersResponse>(
      "Admin Users",
      "GET",
      this.buildAdminUsersPath(),
      undefined,
      { headers: this.createAdminHeaders() }
    );

    this.opsState.adminUsersView = prettyPrintJson(
      payload,
      this.opsState.adminUsersView
    );
    this.feedback.rememberActivity(
      "Admin Users Refreshed",
      `${payload.items.length} admin user(s) loaded from the protected directory.`
    );
  }

  async exportAdminUsersCsv(): Promise<void> {
    if (!this.hasAdminSession()) {
      return;
    }
    const csv = await this.requestState.request<string>(
      "Admin Users CSV",
      "GET",
      this.buildAdminUsersExportPath(),
      undefined,
      {
        headers: {
          ...this.createAdminHeaders(),
          Accept: "text/csv"
        }
      }
    );

    this.opsState.adminUsersExportView = csv;
    downloadTextFile({
      filename: "admin-users.csv",
      mediaType: "text/csv;charset=utf-8",
      text: csv
    });
    this.feedback.rememberActivity(
      "Admin Users CSV Downloaded",
      "Filtered admin users were exported to admin-users.csv."
    );
  }

  async refreshAdminAuditEvents(): Promise<void> {
    if (!this.hasAdminSession()) {
      return;
    }
    const payload = await this.requestState.request<ListAdminAuditEventsResponse>(
      "Admin Audit Events",
      "GET",
      this.buildAdminAuditEventsPath(),
      undefined,
      { headers: this.createAdminHeaders() }
    );

    this.opsState.adminAuditView = prettyPrintJson(
      payload,
      this.opsState.adminAuditView
    );
    this.feedback.rememberActivity(
      "Admin Audit Events Refreshed",
      `${payload.items.length} admin audit event(s) loaded from persistent storage.`
    );
  }

  async exportAdminAuditEventsCsv(): Promise<void> {
    if (!this.hasAdminSession()) {
      return;
    }
    const csv = await this.requestState.request<string>(
      "Admin Audit Events CSV",
      "GET",
      this.buildAdminAuditEventsExportPath(),
      undefined,
      {
        headers: {
          ...this.createAdminHeaders(),
          Accept: "text/csv"
        }
      }
    );

    this.opsState.adminAuditExportView = csv;
    downloadTextFile({
      filename: "admin-audit-events.csv",
      mediaType: "text/csv;charset=utf-8",
      text: csv
    });
    this.feedback.rememberActivity(
      "Admin Audit CSV Downloaded",
      "Filtered admin audit events were exported to admin-audit-events.csv."
    );
  }

  async createAdminUser(confirmationPassword?: string): Promise<void> {
    if (!this.hasAdminSession()) {
      return;
    }
    const payload = await this.requestState.request<CreateAdminUserResponse>(
      "Create Admin User",
      "POST",
      productionApiRoutes.admin.createUser,
      {
        username: this.opsState.adminCreateUsername.trim(),
        displayName: this.opsState.adminCreateDisplayName.trim() || undefined,
        password: this.opsState.adminCreatePassword,
        confirmationPassword,
        customTexts:
          parseJsonDocument<Record<string, string>>(
            this.opsState.adminCreateCustomTextsJson
          ) ?? {},
        validFrom: this.opsState.adminCreateValidFrom.trim() || undefined,
        validTo: this.opsState.adminCreateValidTo.trim() || undefined,
        validForMinutes: String(
          this.opsState.adminCreateValidForMinutes ?? ""
        ).trim()
          ? Number(
              String(this.opsState.adminCreateValidForMinutes ?? "").trim()
            )
          : undefined,
        roleAssignments: [
          this.createRoleAssignmentRequest(
            this.opsState.adminCreateRole,
            this.opsState.adminCreateAccessMode,
            this.opsState.adminCreateTenantKey,
            this.opsState.adminCreateWorkspaceKey,
            this.opsState.adminCreateGroupKey,
            this.opsState.adminCreateMonitorProfilesJson,
            undefined,
            this.opsState.adminCreateMonitorBookletVisibility
          )
        ]
      } satisfies CreateAdminUserRequest,
      { headers: this.createAdminHeaders() }
    );

    this.opsState.adminCreatePassword = "";
    this.opsState.adminCreateValidFrom = "";
    this.opsState.adminCreateValidTo = "";
    this.opsState.adminCreateValidForMinutes = "";
    this.opsState.adminCreateMonitorProfilesJson = "[]";
    this.opsState.adminCreateMonitorBookletVisibility = "visible";
    this.opsState.adminCreateCustomTextsJson = "{}";
    this.opsState.adminRoleTargetUserId = payload.adminUser.adminUserId;
    this.opsState.adminRevokeTargetUserId = payload.adminUser.adminUserId;
    this.opsState.adminRevokeRoleAssignmentId =
      payload.roleAssignments[0]?.roleAssignmentId ?? "";
    this.opsState.adminStatusTargetUserId = payload.adminUser.adminUserId;
    this.opsState.adminResetTargetUserId = payload.adminUser.adminUserId;
    this.feedback.rememberActivity(
      "Admin User Created",
      `${payload.adminUser.username} was created with ${payload.roleAssignments.length} role assignment(s).`
    );
    this.persistence.persistShellState();
    await this.refreshAdminUsers();
  }

  async assignAdminRole(confirmationPassword?: string): Promise<void> {
    if (!this.hasAdminSession()) {
      return;
    }
    const adminUserId = this.opsState.adminRoleTargetUserId.trim();
    const payload = await this.requestState.request<AssignAdminRoleResponse>(
      "Assign Admin Role",
      "POST",
      resolveRoutePath(productionApiRoutes.admin.assignRole, { adminUserId }),
      this.createRoleAssignmentRequest(
        this.opsState.adminRoleRole,
        this.opsState.adminRoleAccessMode,
        this.opsState.adminRoleTenantKey,
        this.opsState.adminRoleWorkspaceKey,
        this.opsState.adminRoleGroupKey,
        this.opsState.adminRoleMonitorProfilesJson,
        confirmationPassword,
        this.opsState.adminRoleMonitorBookletVisibility
      ) satisfies AssignAdminRoleRequest,
      { headers: this.createAdminHeaders() }
    );

    this.opsState.adminStatusTargetUserId = payload.adminUser.adminUserId;
    this.opsState.adminResetTargetUserId = payload.adminUser.adminUserId;
    this.opsState.adminRevokeTargetUserId = payload.adminUser.adminUserId;
    this.opsState.adminRevokeRoleAssignmentId =
      payload.roleAssignments[payload.roleAssignments.length - 1]?.roleAssignmentId ??
      "";
    this.feedback.rememberActivity(
      "Admin Role Assigned",
      `${payload.adminUser.username} now has ${payload.roleAssignments.length} role assignment(s).`
    );
    this.persistence.persistShellState();
    await this.refreshAdminUsers();
  }

  async assignAdminRoles(
    adminUserIds: string[],
    confirmationPassword?: string
  ): Promise<AdminUserRoleBatchResult> {
    if (!this.hasAdminSession()) {
      return {
        requestedCount: 0,
        succeededAdminUserIds: [],
        failures: []
      };
    }
    const uniqueAdminUserIds = [
      ...new Set(adminUserIds.map(adminUserId => adminUserId.trim()).filter(Boolean))
    ].slice(0, 50);
    const roleAssignment = this.createRoleAssignmentRequest(
      this.opsState.adminRoleRole,
      this.opsState.adminRoleAccessMode,
      this.opsState.adminRoleTenantKey,
      this.opsState.adminRoleWorkspaceKey,
      this.opsState.adminRoleGroupKey,
      this.opsState.adminRoleMonitorProfilesJson,
      confirmationPassword,
      this.opsState.adminRoleMonitorBookletVisibility
    );
    const succeededAdminUserIds: string[] = [];
    const failures: AdminUserRoleBatchResult["failures"] = [];

    for (const adminUserId of uniqueAdminUserIds) {
      try {
        await this.requestState.request<AssignAdminRoleResponse>(
          "Assign Role To Selected Admin User",
          "POST",
          resolveRoutePath(productionApiRoutes.admin.assignRole, { adminUserId }),
          roleAssignment satisfies AssignAdminRoleRequest,
          { headers: this.createAdminHeaders(), quiet: true }
        );
        succeededAdminUserIds.push(adminUserId);
      } catch (error) {
        failures.push({
          adminUserId,
          error: this.requestState.isApiError(error)
            ? error.error
            : "unexpected_error"
        });
      }
    }

    this.feedback.rememberActivity(
      "Admin Role Batch Assigned",
      `${succeededAdminUserIds.length}/${uniqueAdminUserIds.length} selected account(s) received ${roleAssignment.role}; ${failures.length} failed.`
    );
    await this.refreshAdminUsers();
    return {
      requestedCount: uniqueAdminUserIds.length,
      succeededAdminUserIds,
      failures
    };
  }

  async revokeAdminRole(confirmationPassword?: string): Promise<void> {
    if (!this.hasAdminSession()) {
      return;
    }
    const adminUserId = this.opsState.adminRevokeTargetUserId.trim();
    const roleAssignmentId = this.opsState.adminRevokeRoleAssignmentId.trim();
    const payload = await this.requestState.request<RevokeAdminRoleResponse>(
      "Revoke Admin Role",
      "DELETE",
      resolveRoutePath(productionApiRoutes.admin.revokeRole, {
        adminUserId,
        roleAssignmentId
      }),
      { confirmationPassword } satisfies RevokeAdminRoleRequest,
      { headers: this.createAdminHeaders() }
    );

    this.opsState.adminRoleTargetUserId = payload.adminUser.adminUserId;
    this.opsState.adminRevokeTargetUserId = payload.adminUser.adminUserId;
    this.opsState.adminStatusTargetUserId = payload.adminUser.adminUserId;
    this.opsState.adminResetTargetUserId = payload.adminUser.adminUserId;
    this.opsState.adminRevokeRoleAssignmentId =
      payload.roleAssignments[0]?.roleAssignmentId ?? "";
    this.feedback.rememberActivity(
      "Admin Role Revoked",
      `${payload.adminUser.username} now has ${payload.roleAssignments.length} role assignment(s).`
    );
    this.persistence.persistShellState();
    await this.refreshAdminUsers();
  }

  async updateAdminUserStatus(): Promise<void> {
    if (!this.hasAdminSession()) {
      return;
    }
    const adminUserId = this.opsState.adminStatusTargetUserId.trim();
    const payload = await this.requestState.request<UpdateAdminUserResponse>(
      "Update Admin User",
      "PATCH",
      resolveRoutePath(productionApiRoutes.admin.updateUser, { adminUserId }),
      {
        status: this.opsState.adminStatusValue
      } satisfies UpdateAdminUserRequest,
      { headers: this.createAdminHeaders() }
    );

    this.opsState.adminRoleTargetUserId = payload.adminUser.adminUserId;
    this.opsState.adminResetTargetUserId = payload.adminUser.adminUserId;
    this.feedback.rememberActivity(
      "Admin User Updated",
      `${payload.adminUser.username} is now ${payload.adminUser.status}.`
    );
    this.persistence.persistShellState();
    await this.refreshAdminUsers();
  }

  async updateAdminUserDisplayName(
    adminUserId: string,
    displayName: string
  ): Promise<void> {
    if (!this.hasAdminSession()) {
      return;
    }
    const payload = await this.requestState.request<UpdateAdminUserResponse>(
      "Update Admin User Display Name",
      "PATCH",
      resolveRoutePath(productionApiRoutes.admin.updateUser, {
        adminUserId: adminUserId.trim()
      }),
      { displayName: displayName.trim() } satisfies UpdateAdminUserRequest,
      { headers: this.createAdminHeaders() }
    );

    this.feedback.rememberActivity(
      "Admin Display Name Updated",
      `${payload.adminUser.username} is now shown as ${payload.adminUser.displayName}.`
    );
    await this.refreshAdminUsers();
  }

  async updateAdminUserAccessWindow(
    adminUserId: string,
    validFrom: string,
    validTo: string,
    validForMinutes: string
  ): Promise<void> {
    if (!this.hasAdminSession()) {
      return;
    }
    const normalizedValidFrom = validFrom.trim();
    const normalizedValidTo = validTo.trim();
    const normalizedValidForMinutes = validForMinutes.trim();
    const payload = await this.requestState.request<UpdateAdminUserResponse>(
      "Update Admin User Access Window",
      "PATCH",
      resolveRoutePath(productionApiRoutes.admin.updateUser, {
        adminUserId: adminUserId.trim()
      }),
      {
        validFrom: normalizedValidFrom || null,
        validTo: normalizedValidTo || null,
        validForMinutes: normalizedValidForMinutes
          ? Number(normalizedValidForMinutes)
          : null
      } satisfies UpdateAdminUserRequest,
      { headers: this.createAdminHeaders() }
    );

    this.feedback.rememberActivity(
      "Admin Access Window Updated",
      `${payload.adminUser.username} now uses the confirmed access boundaries.`
    );
    await this.refreshAdminUsers();
  }

  async updateAdminUserCustomTexts(
    adminUserId: string,
    customTexts: Record<string, string>
  ): Promise<void> {
    if (!this.hasAdminSession()) {
      return;
    }
    const payload = await this.requestState.request<UpdateAdminUserResponse>(
      "Update Admin User Custom Texts",
      "PATCH",
      resolveRoutePath(productionApiRoutes.admin.updateUser, {
        adminUserId: adminUserId.trim()
      }),
      { customTexts } satisfies UpdateAdminUserRequest,
      { headers: this.createAdminHeaders() }
    );

    this.feedback.rememberActivity(
      "Admin Custom Texts Updated",
      `${payload.adminUser.username} now has ${Object.keys(payload.adminUser.customTexts).length} login-specific custom text(s).`
    );
    await this.refreshAdminUsers();
  }

  async updateAdminUsersStatus(
    adminUserIds: string[],
    status: AdminUserStatus
  ): Promise<AdminUserStatusBatchResult> {
    if (!this.hasAdminSession()) {
      return {
        requestedCount: 0,
        succeededAdminUserIds: [],
        failures: []
      };
    }

    const uniqueAdminUserIds = [
      ...new Set(adminUserIds.map(adminUserId => adminUserId.trim()).filter(Boolean))
    ].slice(0, 50);
    const succeededAdminUserIds: string[] = [];
    const failures: AdminUserStatusBatchResult["failures"] = [];

    for (const adminUserId of uniqueAdminUserIds) {
      try {
        await this.requestState.request<UpdateAdminUserResponse>(
          "Update Selected Admin User",
          "PATCH",
          resolveRoutePath(productionApiRoutes.admin.updateUser, { adminUserId }),
          { status } satisfies UpdateAdminUserRequest,
          { headers: this.createAdminHeaders(), quiet: true }
        );
        succeededAdminUserIds.push(adminUserId);
      } catch (error) {
        failures.push({
          adminUserId,
          error: this.requestState.isApiError(error)
            ? error.error
            : "unexpected_error"
        });
      }
    }

    this.feedback.rememberActivity(
      "Admin User Batch Updated",
      `${succeededAdminUserIds.length}/${uniqueAdminUserIds.length} selected account(s) changed to ${status}; ${failures.length} failed.`
    );
    await this.refreshAdminUsers();

    return {
      requestedCount: uniqueAdminUserIds.length,
      succeededAdminUserIds,
      failures
    };
  }

  async deleteAdminUsers(
    adminUserIds: string[],
    confirmationPassword: string
  ): Promise<AdminUserDeletionBatchResult> {
    if (!this.hasAdminSession()) {
      return { requestedCount: 0, deletions: [], failures: [] };
    }

    const uniqueAdminUserIds = [
      ...new Set(adminUserIds.map(adminUserId => adminUserId.trim()).filter(Boolean))
    ].slice(0, 50);
    const deletions: DeleteAdminUserResponse[] = [];
    const failures: AdminUserDeletionBatchResult["failures"] = [];
    const sessionToken = this.opsState.adminSessionToken.trim();

    for (const adminUserId of uniqueAdminUserIds) {
      try {
        if (this.opsState.adminSessionToken.trim() !== sessionToken) throw new Error("Administrator session changed.");
        deletions.push(
          await this.requestState.request<DeleteAdminUserResponse>(
            "Delete Selected Admin User",
            "DELETE",
            resolveRoutePath(productionApiRoutes.admin.deleteUser, { adminUserId }),
            { confirmationPassword } satisfies DeleteAdminUserRequest,
            { headers: { authorization: `Bearer ${sessionToken}` }, quiet: true }
          )
        );
      } catch (error) {
        failures.push({
          adminUserId,
          error: this.requestState.isApiError(error)
            ? error.error
            : "unexpected_error"
        });
      }
    }

    this.feedback.rememberActivity(
      "Admin User Batch Deleted",
      `${deletions.length}/${uniqueAdminUserIds.length} selected account(s) were deleted with their sessions and role assignments; ${failures.length} failed.`
    );
    if (deletions.length > 0) {
      try {
        await this.refreshAdminUsers();
      } catch {
        // Keep acknowledged deletions even if the subsequent directory read
        // fails. A read failure must never invite retrying a completed delete.
        this.feedback.rememberActivity(
          "Admin Directory Refresh Required",
          "The acknowledged accounts were deleted. Refresh the directory to update the retained view."
        );
      }
    }
    return {
      requestedCount: uniqueAdminUserIds.length,
      deletions,
      failures
    };
  }

  async resetAdminUserPassword(): Promise<void> {
    if (!this.hasAdminSession()) {
      return;
    }
    const adminUserId = this.opsState.adminResetTargetUserId.trim();
    const payload = await this.requestState.request<ResetAdminUserPasswordResponse>(
      "Reset Admin Password",
      "POST",
      resolveRoutePath(productionApiRoutes.admin.resetPassword, { adminUserId }),
      {
        password: this.opsState.adminResetPassword
      } satisfies ResetAdminUserPasswordRequest,
      { headers: this.createAdminHeaders() }
    );

    this.opsState.adminResetPassword = "";
    this.feedback.rememberActivity(
      "Admin Password Reset",
      `${payload.adminUser.username} can sign in with the new password.`
    );
    this.persistence.persistShellState();
    await this.refreshAdminUsers();
  }

  async resetAdminUserPasswords(
    credentials: AdminUserPasswordBatchCredential[]
  ): Promise<AdminUserPasswordBatchResult> {
    if (!this.hasAdminSession()) {
      return {
        requestedCount: 0,
        credentials: [],
        failures: []
      };
    }

    const uniqueCredentials = [
      ...new Map(
        credentials
          .map(credential => ({
            ...credential,
            adminUserId: credential.adminUserId.trim(),
            username: credential.username.trim()
          }))
          .filter(credential => credential.adminUserId && credential.username)
          .map(credential => [credential.adminUserId, credential] as const)
      ).values()
    ].slice(0, 50);
    const succeededCredentials: AdminUserPasswordBatchCredential[] = [];
    const failures: AdminUserPasswordBatchResult["failures"] = [];

    for (const credential of uniqueCredentials) {
      try {
        await this.requestState.request<ResetAdminUserPasswordResponse>(
          "Reset Selected Admin Password",
          "POST",
          resolveRoutePath(productionApiRoutes.admin.resetPassword, {
            adminUserId: credential.adminUserId
          }),
          { password: credential.password } satisfies ResetAdminUserPasswordRequest,
          { headers: this.createAdminHeaders(), quiet: true }
        );
        succeededCredentials.push(credential);
      } catch (error) {
        failures.push({
          adminUserId: credential.adminUserId,
          username: credential.username,
          error: this.requestState.isApiError(error)
            ? error.error
            : "unexpected_error"
        });
      }
    }

    this.feedback.rememberActivity(
      "Admin Password Batch Reset",
      `${succeededCredentials.length}/${uniqueCredentials.length} selected account(s) received unique generated passwords; ${failures.length} failed.`
    );
    await this.refreshAdminUsers();
    return {
      requestedCount: uniqueCredentials.length,
      credentials: succeededCredentials,
      failures
    };
  }

  downloadAdminPasswordBatchCsv(
    credentials: AdminUserPasswordBatchCredential[]
  ): void {
    const escapeCsvValue = (value: string): string =>
      `"${value.replaceAll('"', '""')}"`;
    const rows = credentials.map(credential =>
      [credential.adminUserId, credential.username, credential.password]
        .map(escapeCsvValue)
        .join(",")
    );
    const timestamp = new Date().toISOString().replaceAll(":", "-");
    downloadTextFile({
      filename: `admin-generated-passwords-${timestamp}.csv`,
      mediaType: "text/csv;charset=utf-8",
      text: `\ufeffadminUserId,username,generatedPassword\n${rows.join("\n")}\n`
    });
  }

  private buildAdminUsersPath(): string {
    return this.appendQuery(productionApiRoutes.admin.listUsers, [
      ["username", this.opsState.adminUserUsernameFilter],
      ["status", this.opsState.adminUserStatusFilter],
      ["accessStatus", this.opsState.adminUserAccessStatusFilter],
      ["passwordChangeRequired", this.opsState.adminUserPasswordChangeFilter],
      ["role", this.opsState.adminUserRoleFilter],
      ["tenantKey", this.opsState.adminUserTenantFilter],
      ["workspaceKey", this.opsState.adminUserWorkspaceFilter],
      ["limit", this.opsState.adminUserLimit]
    ]);
  }

  private buildAdminSessionsPath(): string {
    return this.appendQuery(productionApiRoutes.admin.listSessions, [
      ["adminUserId", this.opsState.adminSessionUserFilter],
      ["status", this.opsState.adminSessionStatusFilter],
      ["limit", this.opsState.adminSessionLimit]
    ]);
  }

  private buildAdminSessionsExportPath(): string {
    return this.appendQuery(productionApiRoutes.admin.exportSessionsCsv, [
      ["adminUserId", this.opsState.adminSessionUserFilter],
      ["status", this.opsState.adminSessionStatusFilter],
      ["limit", this.opsState.adminSessionLimit]
    ]);
  }

  private buildAdminUsersExportPath(): string {
    return this.appendQuery(productionApiRoutes.admin.exportUsersCsv, [
      ["username", this.opsState.adminUserUsernameFilter],
      ["status", this.opsState.adminUserStatusFilter],
      ["accessStatus", this.opsState.adminUserAccessStatusFilter],
      ["passwordChangeRequired", this.opsState.adminUserPasswordChangeFilter],
      ["role", this.opsState.adminUserRoleFilter],
      ["tenantKey", this.opsState.adminUserTenantFilter],
      ["workspaceKey", this.opsState.adminUserWorkspaceFilter],
      ["limit", this.opsState.adminUserLimit]
    ]);
  }

  private buildAdminAuditEventsPath(): string {
    return this.appendQuery(productionApiRoutes.admin.listAuditEvents, [
      ["eventType", this.opsState.adminAuditEventTypeFilter],
      ["actorAdminUserId", this.opsState.adminAuditActorFilter],
      ["subjectAdminUserId", this.opsState.adminAuditSubjectFilter],
      ["limit", this.opsState.adminAuditLimit]
    ]);
  }

  private buildAdminAuditEventsExportPath(): string {
    return this.appendQuery(productionApiRoutes.admin.exportAuditEventsCsv, [
      ["eventType", this.opsState.adminAuditEventTypeFilter],
      ["actorAdminUserId", this.opsState.adminAuditActorFilter],
      ["subjectAdminUserId", this.opsState.adminAuditSubjectFilter],
      ["limit", this.opsState.adminAuditLimit]
    ]);
  }

  private appendQuery(path: string, entries: Array<[string, string]>): string {
    const query = new URLSearchParams();

    for (const [key, value] of entries) {
      const trimmedValue = value.trim();
      if (trimmedValue) {
        query.set(key, trimmedValue);
      }
    }

    const queryString = query.toString();
    return queryString ? `${path}?${queryString}` : path;
  }

  private async bootstrapAdminUser(): Promise<BootstrapAdminUserResponse> {
    const payload = await this.requestState.request<BootstrapAdminUserResponse>(
      "Bootstrap Admin",
      "POST",
      productionApiRoutes.admin.bootstrap,
      {
        username: this.opsState.adminUsername.trim(),
        displayName: this.opsState.adminDisplayName.trim() || undefined,
        password: this.opsState.adminPassword
      } satisfies BootstrapAdminUserRequest
    );

    this.applyAdminAuthPayload(payload);
    this.feedback.rememberActivity(
      "Admin Bootstrapped",
      `${payload.adminUser.username} is ready as platform admin.`
    );
    this.persistence.persistShellState();
    return payload;
  }

  private applyAdminAuthPayload(
    payload:
      | BootstrapAdminUserResponse
      | AdminSignInResponse
      | GetAdminCurrentSessionResponse
  ): void {
    this.opsState.adminSessionView = prettyPrintJson(
      payload,
      this.opsState.adminSessionView
    );
    this.opsState.adminUsername = payload.adminUser.username;
    this.opsState.adminDisplayName = payload.adminUser.displayName;
  }

  private createAdminHeaders(): Record<string, string> {
    const token = this.opsState.adminSessionToken.trim();
    return token ? { authorization: `Bearer ${token}` } : {};
  }

  private hasAdminSession(): boolean {
    return this.opsState.adminSessionToken.trim() !== "";
  }

  private createRoleAssignmentRequest(
    role: AssignAdminRoleRequest["role"],
    accessMode: NonNullable<AssignAdminRoleRequest["accessMode"]>,
    tenantKey: string,
    workspaceKey: string,
    groupKey: string,
    monitorProfilesJson?: string,
    confirmationPassword?: string,
    monitorBookletVisibility?: "visible" | "collapsed" | "hidden"
  ): AssignAdminRoleRequest {
    if (role === "platform_admin") {
      return { role, confirmationPassword };
    }

    if (role === "tenant_admin") {
      return {
        role,
        tenantKey: tenantKey.trim()
      };
    }

    return {
      role,
      ...(role === "workspace_admin" ? { accessMode } : {}),
      tenantKey: tenantKey.trim(),
      workspaceKey: workspaceKey.trim(),
      ...(role === "group_monitor" ? { groupKey: groupKey.trim() } : {}),
      ...((role === "group_monitor" || role === "study_monitor") &&
      monitorProfilesJson !== undefined
        ? { monitorProfiles: this.parseMonitorProfiles(monitorProfilesJson) }
        : {}),
      ...((role === "group_monitor" || role === "study_monitor") &&
      monitorBookletVisibility !== undefined
        ? { monitorBookletVisibility }
        : {})
    };
  }

  private parseMonitorProfiles(value: string): MonitorViewProfile[] {
    try {
      const parsed = JSON.parse(value) as unknown;
      return Array.isArray(parsed) ? (parsed as MonitorViewProfile[]) : [];
    } catch {
      return [];
    }
  }
}
