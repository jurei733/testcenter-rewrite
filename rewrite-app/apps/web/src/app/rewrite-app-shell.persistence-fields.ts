import type { AppView } from "./rewrite-app-shell.types";
import type {
  ShellContentState,
  ShellOpsState,
  ShellRuntimeState,
  ShellWorkspaceState
} from "./rewrite-app-shell.state";

// Order is part of the serialized snapshot. New UI fields are local until explicitly listed here.
export const scopeFields = [
  "tenantKey", "workspaceKey"
] as const;

export const sourceFields = [
  "sourceFileName", "sourceMediaType", "sourceDocument", "sourcePackageId", "importJobId",
  "contentReleaseId", "sourcePackageStatusFilter", "sourcePackageFileTypeFilter",
  "sourcePackageMediaTypeFilter", "sourcePackageFileNameFilter",
  "sourcePackageLatestImportStatusFilter", "sourcePackageSortBy", "sourcePackageSortDirection",
  "sourcePackageLimit", "importJobStatusFilter", "importJobSourcePackageFilter",
  "importJobLimit", "contentReleaseStatusFilter", "contentReleaseImportJobFilter",
  "contentReleaseSourcePackageFilter", "contentReleaseLimit"
] as const;

export const runtimeFields = [
  "participantSessionId", "testRunId", "currentUnitKey", "monitorTargetUnitKey",
  "monitorTimeSeconds", "loginKey", "groupKey", "bookletKey", "participantSessionStatusFilter",
  "participantSessionGroupFilter", "participantSessionLoginFilter",
  "participantSessionBookletFilter", "participantSessionReleaseFilter",
  "participantSessionLimit", "detailedResponseLoginFilter", "detailedResponseGroupFilter",
  "detailedResponseBookletFilter", "detailedResponseSessionFilter", "detailedResponseRunFilter",
  "detailedResponseUnitFilter", "detailedResponseStatusFilter", "detailedResponseLimit",
  "reviewLoginFilter", "reviewGroupFilter", "reviewBookletFilter", "reviewSessionFilter",
  "reviewRunFilter", "reviewUnitFilter", "reviewReviewerFilter", "reviewCategoryFilter",
  "reviewLimit", "openRunLoginFilter", "openRunGroupFilter", "openRunBookletFilter",
  "openRunSpeciesFilter", "openRunSessionFilter", "openRunRunFilter", "openRunUnitFilter",
  "openRunStatusFilter", "openRunLimit", "monitorProfileId", "monitorCommandHistoryRunFilter",
  "monitorCommandHistoryLimit", "entryRosterText", "entryLinksView", "participantRosterView",
  "operationalLoginCandidatesView", "participantRosterExportView"
] as const;

export const workspaceFields = [
  "autoRefreshEnabled", "autoRefreshSeconds", "workspaceActivityEventType",
  "workspaceActivitySubjectType", "workspaceActivitySubjectId", "workspaceActivityLimit",
  "studyMonitorMatrixLoginFilter", "studyMonitorMatrixGroupFilter",
  "studyMonitorMatrixBookletFilter", "studyMonitorMatrixUnitFilter",
  "studyMonitorMatrixStatusFilter", "studyMonitorMatrixAnswerFilter", "studyMonitorMatrixLimit"
] as const;

export const activationFields = [
  "forceActivation"
] as const;

export const operationFields = [
  "adminUsername", "adminDisplayName", "adminSessionToken", "adminSessionView",
  "adminSessionUserFilter", "adminSessionStatusFilter", "adminSessionLimit",
  "adminSessionRevokeTargetId", "adminUserUsernameFilter", "adminUserStatusFilter",
  "adminUserAccessStatusFilter", "adminUserPasswordChangeFilter", "adminUserRoleFilter",
  "adminUserTenantFilter", "adminUserWorkspaceFilter", "adminUserLimit",
  "adminAuditEventTypeFilter", "adminAuditActorFilter", "adminAuditSubjectFilter",
  "adminAuditLimit", "adminCreateUsername", "adminCreateDisplayName", "adminCreateRole",
  "adminCreateAccessMode", "adminCreateTenantKey", "adminCreateWorkspaceKey",
  "adminCreateGroupKey", "adminCreateMonitorProfilesJson",
  "adminCreateMonitorBookletVisibility", "adminCreateCustomTextsJson", "adminCreateValidFrom",
  "adminCreateValidTo", "adminCreateValidForMinutes", "adminRoleTargetUserId", "adminRoleRole",
  "adminRoleAccessMode", "adminRoleTenantKey", "adminRoleWorkspaceKey", "adminRoleGroupKey",
  "adminRoleMonitorProfilesJson", "adminRoleMonitorBookletVisibility",
  "adminRevokeTargetUserId", "adminRevokeRoleAssignmentId", "adminStatusTargetUserId",
  "adminStatusValue", "adminResetTargetUserId"
] as const;

export const storedShellKeys = [
  ...scopeFields,
  ...sourceFields,
  ...runtimeFields,
  ...workspaceFields,
  ...activationFields,
  ...operationFields,
  "showRawDebug", "activeView"
] as const;

export type PersistedShellState =
  Pick<ShellWorkspaceState, (typeof scopeFields)[number]> &
  Pick<ShellContentState, (typeof sourceFields)[number]> &
  Pick<ShellRuntimeState, (typeof runtimeFields)[number]> &
  Pick<ShellWorkspaceState, (typeof workspaceFields)[number]> &
  Pick<ShellContentState, (typeof activationFields)[number]> &
  Pick<ShellOpsState, (typeof operationFields)[number]> & {
    showRawDebug: boolean;
    activeView: AppView;
  };
