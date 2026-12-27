import type {
  AdminUserAccessStatus,
  DelegatedAdminReadScope,
  DelegatedAdminTenantChoice,
  DelegatedAdminWorkspaceChoice
} from "@testcenter-rewrite-app/contracts";
import type {
  AdminAuditEvent,
  AdminAuditEventType,
  AdminRole,
  AdminRoleAccessMode,
  AdminRoleAssignment,
  AdminSession,
  AdminSessionStatus,
  AdminUser,
  AdminUserStatus,
  ApplicationAsset,
  ApplicationSettings,
  MonitorViewProfile,
  Tenant,
  Workspace,
  WorkspaceDeletion,
  WorkspaceDirectoryItem
} from "@testcenter-rewrite-app/domain";

export type PlatformPort = {
  listTenants(): Promise<Tenant[]>;
  exportTenantsCsv(): Promise<string>;
  createTenant(input: { tenantKey: string; displayName: string }): Promise<Tenant>;
  listWorkspaces(input: { tenantKey: string }): Promise<WorkspaceDirectoryItem[]>;
  exportWorkspacesCsv(input: { tenantKey: string }): Promise<string>;
  createWorkspace(input: {
    tenantKey: string;
    workspaceKey: string;
    displayName: string;
  }): Promise<Workspace>;
  updateWorkspace(input: {
    tenantKey: string;
    workspaceKey: string;
    displayName: string;
    actorId?: string | null;
  }): Promise<Workspace>;
  deleteWorkspace(input: {
    sessionToken: string;
    tenantKey: string;
    workspaceKey: string;
    confirmation: string;
    confirmationPassword?: string;
  }): Promise<WorkspaceDeletion>;
};

export type AdminAuthPort = {
  bootstrapAdminUser(input: {
    username: string;
    displayName?: string;
    password: string;
  }): Promise<{ adminUser: AdminUser; roleAssignments: AdminRoleAssignment[] }>;
  signIn(input: {
    username: string;
    password: string;
  }): Promise<{
    adminUser: AdminUser;
    adminSession: AdminSession;
    roleAssignments: AdminRoleAssignment[];
  }>;
  getCurrentSession(input: {
    sessionToken: string;
    includeDelegatedWorkspaces?: boolean;
    includeDelegatedTenants?: boolean;
  }): Promise<{
    adminUser: AdminUser;
    adminSession: AdminSession;
    roleAssignments: AdminRoleAssignment[];
    delegatedWorkspaceChoices?: DelegatedAdminWorkspaceChoice[];
    delegatedTenantChoices?: DelegatedAdminTenantChoice[];
  }>;
  changeOwnPassword(input: {
    sessionToken: string;
    currentPassword?: string;
    password: string;
  }): Promise<{
    adminUser: AdminUser;
    revokedAdminSessionIds: string[];
  }>;
  listAdminSessions(input: {
    sessionToken: string;
    delegatedWorkspace?: DelegatedAdminReadScope;
    adminUserId?: string;
    status?: AdminSessionStatus;
    limit?: number;
  }): Promise<
    Array<{
      adminSession: AdminSession;
      adminUser: AdminUser;
      status: AdminSessionStatus;
    }>
  >;
  revokeAdminSession(input: {
    sessionToken: string;
    adminSessionId: string;
  }): Promise<AdminSession>;
  revokeAdminSessions(input: {
    sessionToken: string;
    adminSessionIds: string[];
  }): Promise<{
    requestedCount: number;
    adminSessions: AdminSession[];
    failures: Array<{
      adminSessionId: string;
      statusCode: number;
      error: string;
      message: string;
      details: unknown;
    }>;
  }>;
  signOut(input: { sessionToken: string }): Promise<AdminSession>;
};

export type AdminDirectoryPort = {
  listAdminUsers(input: {
    sessionToken: string;
    delegatedWorkspace?: DelegatedAdminReadScope;
    username?: string;
    status?: AdminUserStatus;
    accessStatus?: AdminUserAccessStatus;
    passwordChangeRequired?: boolean;
    role?: AdminRole;
    tenantKey?: string;
    workspaceKey?: string;
    limit?: number;
  }): Promise<
    Array<{
      adminUser: AdminUser;
      roleAssignments: AdminRoleAssignment[];
    }>
  >;
  createAdminUser(input: {
    sessionToken: string;
    username: string;
    displayName?: string;
    password: string;
    confirmationPassword?: string;
    customTexts?: Record<string, string>;
    assetAssignments?: ApplicationSettings["assetAssignments"];
    validFrom?: string | null;
    validTo?: string | null;
    validForMinutes?: number | null;
    roleAssignments?: Array<{
      role: AdminRole;
      accessMode?: AdminRoleAccessMode | "RW" | "RO";
      tenantKey?: string | null;
      workspaceKey?: string | null;
      groupKey?: string | null;
      monitorProfiles?: MonitorViewProfile[];
      monitorBookletVisibility?: AdminRoleAssignment["monitorBookletVisibility"];
    }>;
  }): Promise<{ adminUser: AdminUser; roleAssignments: AdminRoleAssignment[] }>;
  updateAdminUser(input: {
    sessionToken: string;
    adminUserId: string;
    displayName?: string;
    status?: AdminUserStatus;
    customTexts?: Record<string, string>;
    validFrom?: string | null;
    validTo?: string | null;
    validForMinutes?: number | null;
  }): Promise<{ adminUser: AdminUser; roleAssignments: AdminRoleAssignment[] }>;
  deleteAdminUser(input: {
    sessionToken: string;
    adminUserId: string;
    confirmationPassword?: string;
  }): Promise<{
    adminUserId: string;
    username: string;
    deletedRoleAssignmentCount: number;
    deletedSessionCount: number;
  }>;
  resetAdminUserPassword(input: {
    sessionToken: string;
    adminUserId: string;
    password: string;
  }): Promise<{ adminUser: AdminUser; roleAssignments: AdminRoleAssignment[] }>;
  assignAdminRole(input: {
    sessionToken: string;
    adminUserId: string;
    role: AdminRole;
    confirmationPassword?: string;
    accessMode?: AdminRoleAccessMode | "RW" | "RO";
    tenantKey?: string | null;
    workspaceKey?: string | null;
    groupKey?: string | null;
    monitorProfiles?: MonitorViewProfile[];
    monitorBookletVisibility?: AdminRoleAssignment["monitorBookletVisibility"];
  }): Promise<{ adminUser: AdminUser; roleAssignments: AdminRoleAssignment[] }>;
  revokeAdminRole(input: {
    sessionToken: string;
    adminUserId: string;
    roleAssignmentId: string;
    confirmationPassword?: string;
  }): Promise<{ adminUser: AdminUser; roleAssignments: AdminRoleAssignment[] }>;
  listAdminAuditEvents(input: {
    sessionToken: string;
    delegatedWorkspace?: DelegatedAdminReadScope;
    eventType?: AdminAuditEventType;
    actorAdminUserId?: string;
    subjectAdminUserId?: string;
    limit?: number;
  }): Promise<AdminAuditEvent[]>;
};

export type ApplicationSettingsPort = {
  getApplicationSettings(): Promise<ApplicationSettings>;
  updateApplicationSettings(input: {
    sessionToken: string;
    appTitle: string;
    mainLogo?: string;
    themeName?: ApplicationSettings["themeName"];
    introHtml?: string;
    legalNoticeHtml?: string;
    privacyNotice?: string;
    accessibilityNotice?: string;
    customTexts?: Record<string, string>;
    assetAssignments?: ApplicationSettings["assetAssignments"];
    globalWarningText?: string | null;
    globalWarningExpiresAt?: string | null;
  }): Promise<ApplicationSettings>;
  patchOriginalApplicationSettings(input: Partial<Omit<Parameters<ApplicationSettingsPort["updateApplicationSettings"]>[0], "sessionToken">> & {
    sessionToken: string;
    assetAssignmentIds?: ApplicationSettings["assetAssignments"];
    expectedAssetAssignmentIds?: ApplicationSettings["assetAssignments"];
  }): Promise<ApplicationSettings>;
  patchNativeSystemConfig(input: {
    token: string;
    category: "app" | "custom-texts";
    body: Record<string, unknown>;
  }): Promise<void>;
  listApplicationAssets(input: {
    sessionToken: string;
  }): Promise<ApplicationAsset[]>;
  getOriginalApplicationAssetEditor(input: { sessionToken: string }): Promise<{
    items: import("../original-application-asset.js").OriginalApplicationAssetSummary[];
    applicationSettings: ApplicationSettings;
    assetAssignmentIds: ApplicationSettings["assetAssignments"];
  }>;
  getApplicationAsset(input: {
    applicationAssetId?: string;
    originalName?: string;
  }): Promise<ApplicationAsset>;
  uploadApplicationAsset(input: {
    sessionToken: string;
    originalName: string;
    mediaType: string;
    dataBase64: string;
  }): Promise<ApplicationAsset>;
  deleteApplicationAsset(input: {
    sessionToken: string;
    applicationAssetId: string;
    cascadeAssignments?: boolean;
  }): Promise<ApplicationAsset>;
};
