import {commitOriginalStudyMonitorRegistration, recordOriginalStudyMonitorLegacyDeletion} from '@testcenter-rewrite-app/application';
import type {OriginalNativeUnit} from '@testcenter-rewrite-app/domain';
import {originalAttachmentHistoryProjector} from '@testcenter-rewrite-app/application';
import {readOriginalAttachmentMetadata, readOriginalAttachmentTestNumbers} from './original-attachment-files.js';
import {readOriginalWorkspaceContentFiles, readOriginalStudyMonitorFiles, readWorkspaceFileSnapshot, readPhysicalRosterRevision,refreshOriginalWorkspaceContentType,repairOriginalWorkspaceContentTypes,readOriginalSystemCheckDirectory} from './original-workspace-content-type.js';
import {guardOriginalWorkspaceWrite} from './original-workspace-write.js';
import {originalWorkspaceFileMutationLifetimeMs} from '@testcenter-rewrite-app/application';
import {transactOriginalSystemCheck} from './original-system-check.js';
import {originalApplicationAssetScope} from '@testcenter-rewrite-app/application';
import {readOriginalAssetAssignmentLayers} from '@testcenter-rewrite-app/application';
import {originalApplicationAssets} from './original-application-asset.js';
import {deleteWorkspaceAggregateRows} from './workspace-aggregate-deletion.js';
import {readOriginalWorkspaceReportSnapshot} from './original-workspace-reports.js';
import {deleteOriginalSelectedTests} from './original-test-deletion.js';
import {readOriginalTestAdministrationInventory} from './original-test-administration.js';
import {listOriginalNativeReviews,mutateOriginalNativeReview,listOriginalNativeReviewsByPerson,synchronizeOriginalNativeReview} from './original-native-review.js';
import {changeOriginalMonitorTestLock} from './original-monitor-lock.js';
import {originalPersonCredentialMatches,projectOriginalPersonTestIdentity,prepareOriginalPersonTestCreation} from '@testcenter-rewrite-app/application';
import {createOriginalMonitorRepository, readStudyMembers, readOriginalMonitorActorData, readOriginalMonitorEntries} from './original-monitor-session.js';
import {prepareOriginalPersonNumber,selectOriginalPersonNumber} from '@testcenter-rewrite-app/application';
import {createOriginalCommandRepository} from './original-command-queue.js';
import {prepareOriginalOperationalLogins} from '@testcenter-rewrite-app/application';
import {lockOriginalTest} from './original-test-lock.js';
import {readParticipantTestLogTimestamp,exactParticipantTestLogTimestamp} from '@testcenter-rewrite-app/domain';
import {appendOriginalTestLogs} from './original-test-log.js';
import {writeAttachmentFile,readOriginalNativeUnit,mutateOriginalNativeUnit,invalidateOriginalNativeUnits} from './original-native-unit.js';
import {preserveOriginalTestState} from '@testcenter-rewrite-app/application';
import {assertOriginalAdminNameAvailable,prepareOriginalAdminNumber} from '@testcenter-rewrite-app/application';
import {mutateOriginalAdminSession} from './original-admin-session.js';
import {allocateOriginalWorkspaceNumber} from './original-workspace-number.js';
import {assertOriginalTestCreationCandidate} from '@testcenter-rewrite-app/application';
import {allocateOriginalTestNumber} from './original-test-number.js';
import {rollbackAfterFailure} from './transaction-rollback.js';
import {guardResultArtifactParent, withResultArtifactParent} from './result-artifact-parent.js';
import {activityResultParent, attachmentResultParent} from '@testcenter-rewrite-app/application';
import {deleteOriginalGroupResults} from './original-group-deletion.js';
import {readOriginalGroupResultInventory} from './original-result-inventory.js';
import {attachmentTestRunId, requireCurrentGroupResultsDeletion} from '@testcenter-rewrite-app/application';
import {projectOriginalSessionTest} from '@testcenter-rewrite-app/application';
import {migrateNativePersonContentRelease} from './native-person-release-migration.js';
import { mkdirSync, statSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { defaultParticipantExecutionMode } from "@testcenter-rewrite-app/domain";

import {
  originalParticipantGroupKeysEqual,
  prepareOriginalParticipantGroup,
  prepareOriginalLoginBinding,
  prepareOriginalSessionToken,
  hashOriginalSessionToken,
  OriginalSessionTokenCollisionError,
  type OriginalSessionToken,
  prepareOriginalParticipantSession,
  resolveOriginalPerson,
  assertOriginalPersonUnique,
  projectOriginalPersonRuns,
  projectOriginalLoginMode,
  retainOriginalStudyMonitorMembership,
  withOriginalTestRunMode,
  createContentReleaseActivationRevision,
  prepareContentReleaseActivation,
  type WorkspaceFilePublicationInput, prepareWorkspaceFilePublication,
  prepareApplicationAssetDeletion,
  validateApplicationAssetReferences,
  createWorkspaceSourcePackageReferenceRevision,
  matchesWorkspaceDependencyRevision,
  isRetainedWorkspaceRemoval,
  hasActiveSourcePackageReplacement,
  transitionParticipantPresence,
  prepareParticipantAssignmentRunCreation,
  prepareParticipantControllerActivation,
  prepareParticipantRunMutation,
  appendParticipantRunCommand,
  acknowledgeParticipantRunCommand,
  prepareParticipantRunCommandApplication,
  type ParticipantPresence,
  isOriginalDependencyChoiceRelease, prepareSourcePackageImportMutation, reclaimOriginalFileImportReservations,
  sourcePackageImportActivityIds,
  sourcePackageImportActivityTypes,
  type FirstSliceRepository
} from "@testcenter-rewrite-app/application";
import type {
  AdminLoginAttempt,
  AdminAuditEvent,
  AdminRoleAssignment,
  AdminSession,
  AdminUser,
  ApplicationAsset,
  ApplicationSettings,
  AttachmentFile,
  ContentRelease,
  ContentReleaseRuntimeSnapshot,
  ImportJob,
  ImportJobDiagnostic,
  OperationalLoginMigrationCandidate,
  ParticipantLoginAttempt,
  ParticipantRosterEntry,
  ParticipantSession,
  OriginalParticipantGroup,
  OriginalLoginBinding,
  ParticipantTestLog,
  ParticipantRunCommand,
  ParticipantProgressDelivery,
  SourcePackage,
  SourcePackageContentStructure,
  Tenant,
  TestRun,
  WorkspaceActivityEvent,
  WorkspaceReview,
  Workspace
} from "@testcenter-rewrite-app/domain";

type SqliteMigration = {
  version: number;
  name: string;
  sql: string | ((database: DatabaseSync) => void);
  rebuildNativePerson?: true;
};

type WorkspaceRow = Workspace & {
  tenant_key: string;
};

const mapOriginalSessionToken = (row: Record<string, unknown>): OriginalSessionToken => ({
  tenantId: String(row.tenant_id), workspaceId: String(row.workspace_id), kind: row.kind as 'login' | 'group',
  subjectKey: String(row.subject_key), token: String(row.token_value), createdAt: String(row.created_at)
});

const mapOriginalParticipantGroup = (row: Record<string, unknown>): OriginalParticipantGroup => ({
  tenantId: String(row.tenant_id), workspaceId: String(row.workspace_id),
  groupKey: String(row.group_key), groupLabel: String(row.group_label),
  createdAt: String(row.created_at), lastModifiedAt: String(row.last_modified_at)
});

const mapOriginalLoginBinding = (row: Record<string, unknown>): OriginalLoginBinding => ({
  tenantId:String(row.tenant_id),workspaceId:String(row.workspace_id),loginKey:String(row.login_key),
  groupKey:String(row.group_key),groupSnapshotKey:String(row.group_snapshot_key),
  createdAt:String(row.created_at),lastAuthenticatedAt:String(row.last_authenticated_at)
});

const mapTenant = (row: Record<string, unknown> | undefined): Tenant | null =>
  row
    ? {
        tenantId: String(row.tenant_id),
        tenantKey: String(row.tenant_key),
        displayName: String(row.display_name),
        status: row.status as Tenant["status"],
        createdAt: String(row.created_at)
      }
    : null;

const mapWorkspace = (
  row: Record<string, unknown> | undefined
): WorkspaceRow | null =>
  row
    ? {
        workspaceId: String(row.workspace_id),
        tenantId: String(row.tenant_id),
        workspaceKey: String(row.workspace_key),
        displayName: String(row.display_name),
        status: row.status as Workspace["status"],
        createdAt: String(row.created_at),
        tenant_key: String(row.tenant_key)
      }
    : null;

const mapAdminUser = (row: Record<string, unknown> | undefined): AdminUser | null =>
  row
    ? {
        adminUserId: String(row.admin_user_id),
        username: String(row.username),
        displayName: String(row.display_name),
        passwordHash: String(row.password_hash),
        passwordChangeRequired: Number(row.password_change_required ?? 0) === 1,
        status: row.status as AdminUser["status"],
        customTexts: (() => {
          try {
            const parsed = JSON.parse(String(row.custom_texts_json ?? "{}"));
            return parsed && typeof parsed === "object" && !Array.isArray(parsed)
              ? Object.fromEntries(
                  Object.entries(parsed).filter(
                    (entry): entry is [string, string] =>
                      typeof entry[1] === "string"
                  )
                )
              : {};
          } catch {
            return {};
          }
        })(),
        validFrom: row.valid_from == null ? null : String(row.valid_from),
        validTo: row.valid_to == null ? null : String(row.valid_to),
        validForMinutes:
          row.valid_for_minutes == null ? null : Number(row.valid_for_minutes),
        firstSignedInAt:
          row.first_signed_in_at == null ? null : String(row.first_signed_in_at),
        createdAt: String(row.created_at)
      }
    : null;

const mapAdminSession = (
  row: Record<string, unknown> | undefined
): AdminSession | null =>
  row
    ? {
        adminSessionId: String(row.admin_session_id),
        adminUserId: String(row.admin_user_id),
        token: String(row.session_token),
        createdAt: String(row.created_at),
        expiresAt: String(row.expires_at),
        revokedAt:
          row.revoked_at === null || row.revoked_at === undefined
            ? null
            : String(row.revoked_at)
      }
    : null;

const mapAdminRoleAssignment = (
  row: Record<string, unknown> | undefined
): AdminRoleAssignment | null => {
  if (!row) {
    return null;
  }
  const monitorRoleSettings = parseMonitorRoleSettings(
    row.monitor_profiles_json
  );
  return {
        roleAssignmentId: String(row.role_assignment_id),
        adminUserId: String(row.admin_user_id),
        role: row.role as AdminRoleAssignment["role"],
        accessMode:
          row.access_mode === "read_only" ? "read_only" : "read_write",
        tenantId:
          row.tenant_id === null || row.tenant_id === undefined
            ? null
            : String(row.tenant_id),
        workspaceId:
          row.workspace_id === null || row.workspace_id === undefined
            ? null
            : String(row.workspace_id),
        groupKey:
          row.group_key === null || row.group_key === undefined
            ? null
            : String(row.group_key),
        monitorProfiles: monitorRoleSettings.monitorProfiles,
        ...(row.role === "native_workspace_opaque" && typeof monitorRoleSettings.nativeWorkspaceRole === "string"
          ? {nativeWorkspaceRole: monitorRoleSettings.nativeWorkspaceRole} : {}),
        monitorBookletVisibility: monitorRoleSettings.monitorBookletVisibility,
        createdAt: String(row.created_at)
      };
};

const parseMonitorRoleSettings = (
  value: unknown
): Pick<AdminRoleAssignment, "monitorProfiles" | "monitorBookletVisibility" | "nativeWorkspaceRole"> => {
  if (typeof value !== "string" || !value) {
    return { monitorProfiles: [], monitorBookletVisibility: "visible" };
  }
  try {
    const parsed = JSON.parse(value) as unknown;
    if (Array.isArray(parsed)) {
      return {
        monitorProfiles: parsed as AdminRoleAssignment["monitorProfiles"],
        monitorBookletVisibility: "visible"
      };
    }
    if (parsed && typeof parsed === "object") {
      const settings = parsed as Record<string, unknown>;
      return {
        ...(typeof settings.nativeWorkspaceRole === "string" ? {nativeWorkspaceRole: settings.nativeWorkspaceRole} : {}),
        monitorProfiles: Array.isArray(settings.monitorProfiles)
          ? (settings.monitorProfiles as AdminRoleAssignment["monitorProfiles"])
          : [],
        monitorBookletVisibility:
          settings.monitorBookletVisibility === "collapsed" ||
          settings.monitorBookletVisibility === "hidden"
            ? settings.monitorBookletVisibility
            : "visible"
      };
    }
    return { monitorProfiles: [], monitorBookletVisibility: "visible" };
  } catch {
    return { monitorProfiles: [], monitorBookletVisibility: "visible" };
  }
};

const mapAdminAuditEvent = (
  row: Record<string, unknown> | undefined
): AdminAuditEvent | null =>
  row
    ? {
        adminAuditEventId: String(row.admin_audit_event_id),
        eventType: row.event_type as AdminAuditEvent["eventType"],
        actorAdminUserId:
          row.actor_admin_user_id === null || row.actor_admin_user_id === undefined
            ? null
            : String(row.actor_admin_user_id),
        subjectAdminUserId:
          row.subject_admin_user_id === null ||
          row.subject_admin_user_id === undefined
            ? null
            : String(row.subject_admin_user_id),
        occurredAt: String(row.occurred_at),
        summary: String(row.summary),
        details: JSON.parse(String(row.details_json ?? "{}")) as Record<string, unknown>
      }
    : null;

const mapApplicationSettings = (
  row: Record<string, unknown> | undefined
): ApplicationSettings | null =>
  row
    ? {
        appTitle: String(row.app_title),
        mainLogo:
          row.main_logo == null ? "app-icon.svg" : String(row.main_logo),
        themeName:
          row.theme_name === "Sekundar" || row.theme_name === "Erwachsene"
            ? row.theme_name
            : "Primar",
        introHtml: row.intro_html == null ? "" : String(row.intro_html),
        legalNoticeHtml:
          row.legal_notice_html == null
            ? ""
            : String(row.legal_notice_html),
        privacyNotice:
          row.privacy_notice == null ? "" : String(row.privacy_notice),
        accessibilityNotice:
          row.accessibility_notice == null
            ? ""
            : String(row.accessibility_notice),
        customTexts: (() => {
          try {
            const parsed = JSON.parse(String(row.custom_texts_json ?? "{}"));
            return parsed && typeof parsed === "object" && !Array.isArray(parsed)
              ? Object.fromEntries(
                  Object.entries(parsed).filter(
                    (entry): entry is [string, string] =>
                      typeof entry[1] === "string"
                  )
                )
              : {};
          } catch {
            return {};
          }
        })(),
        assetAssignments: (() => {
          try {
            const parsed = JSON.parse(
              String(row.asset_assignments_json ?? "{}")
            );
            return parsed && typeof parsed === "object" && !Array.isArray(parsed)
              ? parsed as ApplicationSettings["assetAssignments"]
              : {};
          } catch {
            return {};
          }
        })(),
        globalWarningText:
          row.global_warning_text == null
            ? null
            : String(row.global_warning_text),
        globalWarningExpiresAt:
          row.global_warning_expires_at == null
            ? null
            : String(row.global_warning_expires_at),
        updatedAt: row.updated_at == null ? null : String(row.updated_at),
        updatedByAdminUserId:
          row.updated_by_admin_user_id == null
            ? null
            : String(row.updated_by_admin_user_id)
      }
    : null;

const mapApplicationAsset = (
  row: Record<string, unknown> | undefined
): ApplicationAsset | null =>
  row
    ? {
        applicationAssetId: String(row.application_asset_id),
        originalName: String(row.original_name),
        mediaType: row.media_type as ApplicationAsset["mediaType"],
        dataBase64: String(row.data_base64),
        byteLength: Number(row.byte_length),
        createdAt: String(row.created_at),
        updatedAt: String(row.updated_at)
      }
    : null;

const mapAttachmentFile = (
  row: Record<string, unknown> | undefined
): AttachmentFile | null =>
  row
    ? {
        attachmentFileId: String(row.attachment_file_id),
        attachmentId: String(row.attachment_id),
        tenantId: String(row.tenant_id),
        workspaceId: String(row.workspace_id),
        fileName: String(row.file_name),
        mediaType: row.media_type as AttachmentFile["mediaType"],
        dataBase64: String(row.data_base64),
        createdAt: String(row.created_at)
      }
    : null;

const mapSourcePackage = (
  row: Record<string, unknown> | undefined
): SourcePackage | null =>
  row
    ? {
        sourcePackageId: String(row.source_package_id),
        tenantId: String(row.tenant_id),
        workspaceId: String(row.workspace_id),
        fileName: String(row.file_name),
        mediaType: String(row.media_type),
        contentStructure:
          row.content_structure_json === null || row.content_structure_json === undefined
            ? null
            : (JSON.parse(
                String(row.content_structure_json)
              ) as SourcePackageContentStructure),
        sourceDocument:
          row.source_document_text === null || row.source_document_text === undefined
            ? null
            : String(row.source_document_text),
        status: row.status as SourcePackage["status"],
        uploadedAt: String(row.uploaded_at)
      }
    : null;

const mapImportJob = (row: Record<string, unknown> | undefined): ImportJob | null =>
  row
    ? {
        importJobId: String(row.import_job_id),
        tenantId: String(row.tenant_id),
        workspaceId: String(row.workspace_id),
        sourcePackageId: String(row.source_package_id),
        status: row.status as ImportJob["status"],
        createdAt: String(row.created_at),
        finishedAt:
          row.finished_at === null || row.finished_at === undefined
            ? null
            : String(row.finished_at),
        diagnostics: JSON.parse(
          String(row.diagnostics_json ?? "[]")
        ) as ImportJobDiagnostic[]
      }
    : null;

const mapContentRelease = (
  row: Record<string, unknown> | undefined
): ContentRelease | null =>
  row
    ? {
        contentReleaseId: String(row.content_release_id),
        tenantId: String(row.tenant_id),
        workspaceId: String(row.workspace_id),
        importJobId: String(row.import_job_id),
        releaseLabel: String(row.release_label),
        runtimeSnapshot: JSON.parse(
          String(row.runtime_snapshot_json ?? "{\"bookletEntries\":[]}")
        ) as ContentReleaseRuntimeSnapshot,
        status: row.status as ContentRelease["status"],
        createdAt: String(row.created_at),
        activatedAt:
          row.activated_at === null || row.activated_at === undefined
            ? null
            : String(row.activated_at)
      }
    : null;

const mapParticipantSession = (
  row: Record<string, unknown> | undefined
): ParticipantSession | null =>
  row
    ? {
        participantSessionId: String(row.participant_session_id),
        tenantId: String(row.tenant_id),
        workspaceId: String(row.workspace_id),
        contentReleaseId: row.content_release_id === null ? null : String(row.content_release_id),
        loginKey: String(row.login_key),
        groupKey: String(row.group_key),
        ...(row.original_login_key === null || row.original_login_key === undefined ? {} : {originalLoginKey:String(row.original_login_key)}),
        ...(row.original_name_suffix === null || row.original_name_suffix === undefined ? {} : {originalNameSuffix:String(row.original_name_suffix)}),
        ...(row.original_operational_mode == null ? {} : {originalOperationalMode: String(row.original_operational_mode) as NonNullable<ParticipantSession['originalOperationalMode']>}),
        participantCode:
          row.participant_code === null || row.participant_code === undefined
            ? null
            : String(row.participant_code),
        executionMode:
          row.execution_mode === null || row.execution_mode === undefined
            ? undefined
            : (String(row.execution_mode) as ParticipantSession["executionMode"]),
        status: row.status as ParticipantSession["status"],
        validUntil:
          row.valid_until === null || row.valid_until === undefined
            ? null
            : String(row.valid_until),
        createdAt: String(row.created_at)
      }
    : null;

const mapParticipantRosterEntry = (
  row: Record<string, unknown> | undefined
): ParticipantRosterEntry | null =>
  row
    ? (() => {
        const parsedBookletKeys = (() => {
          try {
            const parsed = JSON.parse(String(row.booklet_keys_json ?? "[]"));
            return Array.isArray(parsed)
              ? [...new Set(parsed.filter(value => typeof value === "string" && value.trim()))]
              : [];
          } catch {
            return [];
          }
        })() as string[];
        const bookletStatePresets = (() => {
          try {
            const parsed = JSON.parse(
              String(row.booklet_state_presets_json ?? "{}")
            );
            return parsed && typeof parsed === "object" && !Array.isArray(parsed)
              ? (parsed as NonNullable<ParticipantRosterEntry["bookletStatePresets"]>)
              : {};
          } catch {
            return {};
          }
        })();
        const bookletAssignments = (() => {
          try {
            const parsed = JSON.parse(
              String(row.booklet_assignments_json ?? "[]")
            );
            return Array.isArray(parsed)
              ? (parsed as NonNullable<ParticipantRosterEntry["bookletAssignments"]>)
              : [];
          } catch {
            return [];
          }
        })();
        const customTexts = (() => {
          try {
            const parsed = JSON.parse(String(row.custom_texts_json ?? "{}"));
            return parsed && typeof parsed === "object" && !Array.isArray(parsed)
              ? Object.fromEntries(
                  Object.entries(parsed).filter(
                    (entry): entry is [string, string] => typeof entry[1] === "string"
                  )
                )
              : {};
          } catch {
            return {};
          }
        })();
        const viewSettings = (() => {
          try {
            const parsed = JSON.parse(String(row.view_settings_json ?? "{}"));
            return parsed && typeof parsed === "object" && !Array.isArray(parsed)
              ? (parsed as NonNullable<ParticipantRosterEntry["viewSettings"]>)
              : {};
          } catch {
            return {};
          }
        })();
        const assetAssignments = (() => {
          try {
            const parsed = JSON.parse(
              String(row.asset_assignments_json ?? "{}")
            );
            return parsed && typeof parsed === "object" && !Array.isArray(parsed)
              ? Object.fromEntries(
                  Object.entries(parsed).filter(
                    (entry): entry is [string, string] =>
                      typeof entry[1] === "string"
                  )
                )
              : {};
          } catch {
            return {};
          }
        })();
        return {
          participantRosterEntryId: String(row.participant_roster_entry_id),
          tenantId: String(row.tenant_id),
          workspaceId: String(row.workspace_id),
          loginKey: String(row.login_key),
          executionMode:
            row.execution_mode === null || row.execution_mode === undefined
              ? undefined
              : (String(row.execution_mode) as ParticipantRosterEntry["executionMode"]),
          groupKey: String(row.group_key),
          ...(row.original_login_identity ? {originalLoginIdentity:true as const} : {}),
          ...(row.original_study_monitor_membership_json == null ? {} : {
            originalStudyMonitorMembership: JSON.parse(String(row.original_study_monitor_membership_json))
          }),
          ...(row.group_label === null || row.group_label === undefined
            ? {}
            : { groupLabel: String(row.group_label) }),
          bookletKey:
            row.booklet_key === null || row.booklet_key === undefined
              ? null
              : String(row.booklet_key),
          ...(parsedBookletKeys.length > 1
            ? { bookletKeys: parsedBookletKeys }
            : {}),
          ...(Object.keys(bookletStatePresets).length > 0
            ? { bookletStatePresets }
            : {}),
          ...(bookletAssignments.length > 0 ? { bookletAssignments } : {}),
          displayName:
            row.display_name === null || row.display_name === undefined
              ? null
              : String(row.display_name),
          passwordRequired:
            row.password_hash !== null && row.password_hash !== undefined,
          validFrom:
            row.valid_from === null || row.valid_from === undefined
              ? null
              : String(row.valid_from),
          validTo:
            row.valid_to === null || row.valid_to === undefined
              ? null
              : String(row.valid_to),
          validForMinutes:
            row.valid_for_minutes === null || row.valid_for_minutes === undefined
              ? null
              : Number(row.valid_for_minutes),
          customTexts,
          viewSettings,
          ...(Object.keys(assetAssignments).length > 0
            ? { assetAssignments }
            : {}),
          ...(row.original_asset_assignment_layers_json?{originalAssetAssignmentLayers:readOriginalAssetAssignmentLayers(JSON.parse(String(row.original_asset_assignment_layers_json)))}:{}),
          importedAt: String(row.imported_at)
        };
      })()
    : null;

const mapTestRun = (row: Record<string, unknown> | undefined): TestRun | null =>
  row
    ? {
        ...(row.controller_entry_json == null ? {} : { controllerEntry: JSON.parse(String(row.controller_entry_json)) as TestRun["controllerEntry"] }),
        ...(row.original_test_state_json == null ? {} : {originalTestState:JSON.parse(String(row.original_test_state_json)) as NonNullable<TestRun['originalTestState']>}),
        ...(row.original_result_state_json == null ? {} : { originalResultState: (typeof row.original_result_state_json === "string" ? JSON.parse(row.original_result_state_json) : row.original_result_state_json) as TestRun["originalResultState"] }),
        ...(row.state_revision == null ? {} : { stateRevision: Number(row.state_revision) }),
        ...(row.controller_dispatches_json == null ? {} : { controllerDispatches: JSON.parse(String(row.controller_dispatches_json)) as TestRun["controllerDispatches"] }),
        testRunId: String(row.test_run_id),
        participantSessionId: String(row.participant_session_id),
        tenantId: String(row.tenant_id),
        workspaceId: String(row.workspace_id),
        contentReleaseId: String(row.content_release_id),
        bookletKey: String(row.booklet_key),
        executionMode:
          row.execution_mode === null || row.execution_mode === undefined
            ? undefined
            : (String(row.execution_mode) as TestRun["executionMode"]),
        bookletAssignmentKey:
          row.booklet_assignment_key === null ||
          row.booklet_assignment_key === undefined
            ? String(row.booklet_key)
            : String(row.booklet_assignment_key),
        status: row.status as TestRun["status"],
        pauseSource:
          row.pause_source === "monitor" || row.pause_source === "participant"
            ? row.pause_source
            : undefined,
        locked: Number(row.locked ?? 0) === 1,
        currentUnitKey:
          row.current_unit_key === null || row.current_unit_key === undefined
            ? null
            : String(row.current_unit_key),
        unitResponses: JSON.parse(
          String(row.unit_responses_json ?? "{}")
        ) as Record<string, string>,
        ...(() => {
          const fields = JSON.parse(String(row.response_field_timestamps_json ?? "{}")) as NonNullable<TestRun["unitResponseFieldTimestamps"]>;
          return Object.keys(fields).length ? { unitResponseFieldTimestamps: fields } : {};
        })(),
        ...(row.response_part_types_json == null ? {} : {
          unitResponsePartTypes: JSON.parse(String(row.response_part_types_json)) as NonNullable<TestRun["unitResponsePartTypes"]>
        }),
        ...(() => {
          const fields = JSON.parse(String(row.shared_parameter_timestamps_json ?? "{}")) as NonNullable<TestRun["sharedParameterTimestamps"]>;
          return Object.keys(fields).length ? { sharedParameterTimestamps: fields } : {};
        })(),
        sharedParameters: (() => {
          try {
            const parsed = JSON.parse(
              String(row.shared_parameters_json ?? "[]")
            );
            return Array.isArray(parsed)
              ? (parsed as NonNullable<TestRun["sharedParameters"]>)
              : [];
          } catch {
            return [];
          }
        })(),
        presetBookletStates: (() => {
          try {
            const parsed = JSON.parse(
              String(row.preset_booklet_states_json ?? "{}")
            );
            return parsed && typeof parsed === "object" && !Array.isArray(parsed)
              ? (parsed as NonNullable<TestRun["presetBookletStates"]>)
              : {};
          } catch {
            return {};
          }
        })(),
        bookletStates: (() => {
          try {
            const parsed = JSON.parse(String(row.booklet_states_json ?? "{}"));
            return parsed && typeof parsed === "object" && !Array.isArray(parsed)
              ? (parsed as NonNullable<TestRun["bookletStates"]>)
              : {};
          } catch {
            return {};
          }
        })(),
        bookletStateOverrides: (() => {
          try {
            const parsed = JSON.parse(
              String(row.booklet_state_overrides_json ?? "{}")
            );
            return parsed && typeof parsed === "object" && !Array.isArray(parsed)
              ? (parsed as NonNullable<TestRun["bookletStateOverrides"]>)
              : {};
          } catch {
            return {};
          }
        })(),
        unlockedTestletKeys: (() => {
          try {
            const parsed = JSON.parse(
              String(row.unlocked_testlet_keys_json ?? "[]")
            );
            return Array.isArray(parsed)
              ? parsed.filter(value => typeof value === "string")
              : [];
          } catch {
            return [];
          }
        })(),
        monitorNavigationUnlocked:
          Number(row.monitor_navigation_unlocked ?? 0) === 1,
        testletTimers: (() => {
          try {
            const parsed = JSON.parse(String(row.testlet_timers_json ?? "{}"));
            return parsed && typeof parsed === "object" && !Array.isArray(parsed)
              ? (parsed as NonNullable<TestRun["testletTimers"]>)
              : {};
          } catch {
            return {};
          }
        })(),
        lockedTestletKeys: (() => {
          try {
            const parsed = JSON.parse(
              String(row.locked_testlet_keys_json ?? "[]")
            );
            return Array.isArray(parsed)
              ? parsed.filter(value => typeof value === "string")
              : [];
          } catch {
            return [];
          }
        })(),
        lockedUnitKeys: (() => {
          try {
            const parsed = JSON.parse(String(row.locked_unit_keys_json ?? "[]"));
            return Array.isArray(parsed)
              ? parsed.filter(value => typeof value === "string")
              : [];
          } catch {
            return [];
          }
        })(),
        createdAt: String(row.created_at),
        updatedAt: String(row.updated_at),
        completedAt:
          row.completed_at === null || row.completed_at === undefined
            ? null
            : String(row.completed_at)
      }
    : null;

const mapParticipantLoginAttempt = (
  row: Record<string, unknown> | undefined
): ParticipantLoginAttempt | null =>
  row
    ? {
        tenantId: String(row.tenant_id),
        workspaceId: String(row.workspace_id),
        loginKey: String(row.login_key),
        failedAttempts: Number(row.failed_attempts),
        expiresAt: String(row.expires_at),
        updatedAt: String(row.updated_at)
      }
    : null;

const mapAdminLoginAttempt = (
  row: Record<string, unknown> | undefined
): AdminLoginAttempt | null =>
  row
    ? {
        username: String(row.username),
        failedAttempts: Number(row.failed_attempts),
        expiresAt: String(row.expires_at),
        updatedAt: String(row.updated_at)
      }
    : null;

const mapWorkspaceActivityEvent = (
  row: Record<string, unknown> | undefined
): WorkspaceActivityEvent | null =>
  row
    ? {
        activityEventId: String(row.activity_event_id),
        tenantId: String(row.tenant_id),
        workspaceId: String(row.workspace_id),
        eventType: row.event_type as WorkspaceActivityEvent["eventType"],
        actorId:
          row.actor_id === null || row.actor_id === undefined
            ? null
            : String(row.actor_id),
        subjectType: row.subject_type as WorkspaceActivityEvent["subjectType"],
        subjectId: String(row.subject_id),
        occurredAt: String(row.occurred_at),
        summary: String(row.summary),
        details: JSON.parse(String(row.details_json ?? "{}")) as Record<string, unknown>
      }
    : null;

const mapWorkspaceReview = (
  row: Record<string, unknown> | undefined
): WorkspaceReview | null =>
  row
    ? {
        reviewId: String(row.review_id),
        tenantId: String(row.tenant_id),
        workspaceId: String(row.workspace_id),
        participantSessionId: String(row.participant_session_id),
        testRunId: String(row.test_run_id),
        unitKey:
          row.unit_key === null || row.unit_key === undefined
            ? null
            : String(row.unit_key),
        originalUnitId:
          row.original_unit_id === null || row.original_unit_id === undefined
            ? null
            : String(row.original_unit_id),
        page:
          row.page === null || row.page === undefined ? null : Number(row.page),
        pageLabel:
          row.page_label === null || row.page_label === undefined
            ? null
            : String(row.page_label),
        userAgent:
          row.user_agent === null || row.user_agent === undefined
            ? null
            : String(row.user_agent),
        reviewerId: String(row.reviewer_id),
        category: String(row.category),
        categories: String(row.category ?? "")
          .split(/[\s,]+/)
          .map(category => category.trim().toLowerCase())
          .filter(Boolean),
        priority: ([0, 1, 2, 3].includes(Number(row.priority))
          ? Number(row.priority)
          : 0) as WorkspaceReview["priority"],
        comment: String(row.comment_text),
        createdAt: String(row.created_at),
        updatedAt: String(row.updated_at)
      }
    : null;

const mapParticipantTestLog = (
  row: Record<string, unknown> | undefined
): ParticipantTestLog | null =>
  row
    ? {
        participantTestLogId: String(row.participant_test_log_id),
        tenantId: String(row.tenant_id),
        workspaceId: String(row.workspace_id),
        participantSessionId: String(row.participant_session_id),
        testRunId: String(row.test_run_id),
        unitKey: row.unit_key == null ? null : String(row.unit_key),
        originalUnitId:
          row.original_unit_id == null ? null : String(row.original_unit_id),
        logKey: String(row.log_key),
        logContent: String(row.log_content),
        ...readParticipantTestLogTimestamp(row.timestamp),
        ...(row.original_timestamp === 0 ? { originalTimestamp: 0 as const } : {}),
        recordedAt: String(row.recorded_at)
      }
    : null;

const sqliteMigrations: SqliteMigration[] = [
  {
    version: 1,
    name: "initial_first_slice_schema",
    sql: `
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version INTEGER PRIMARY KEY,
        name TEXT NOT NULL,
        applied_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS tenants (
        tenant_id TEXT PRIMARY KEY,
        tenant_key TEXT NOT NULL UNIQUE,
        display_name TEXT NOT NULL,
        status TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS workspaces (
        workspace_id TEXT PRIMARY KEY,
        tenant_id TEXT NOT NULL,
        tenant_key TEXT NOT NULL,
        workspace_key TEXT NOT NULL,
        display_name TEXT NOT NULL,
        status TEXT NOT NULL,
        created_at TEXT NOT NULL,
        UNIQUE (tenant_key, workspace_key)
      );

      CREATE TABLE IF NOT EXISTS source_packages (
        source_package_id TEXT PRIMARY KEY,
        tenant_id TEXT NOT NULL,
        workspace_id TEXT NOT NULL,
        file_name TEXT NOT NULL,
        media_type TEXT NOT NULL,
        status TEXT NOT NULL,
        uploaded_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS import_jobs (
        import_job_id TEXT PRIMARY KEY,
        tenant_id TEXT NOT NULL,
        workspace_id TEXT NOT NULL,
        source_package_id TEXT NOT NULL,
        status TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS content_releases (
        content_release_id TEXT PRIMARY KEY,
        tenant_id TEXT NOT NULL,
        workspace_id TEXT NOT NULL,
        import_job_id TEXT NOT NULL,
        release_label TEXT NOT NULL,
        status TEXT NOT NULL,
        created_at TEXT NOT NULL,
        activated_at TEXT
      );

      CREATE TABLE IF NOT EXISTS participant_sessions (
        participant_session_id TEXT PRIMARY KEY,
        tenant_id TEXT NOT NULL,
        workspace_id TEXT NOT NULL,
        content_release_id TEXT NOT NULL,
        login_key TEXT NOT NULL,
        group_key TEXT NOT NULL,
        status TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS test_runs (
        test_run_id TEXT PRIMARY KEY,
        participant_session_id TEXT NOT NULL,
        tenant_id TEXT NOT NULL,
        workspace_id TEXT NOT NULL,
        content_release_id TEXT NOT NULL,
        booklet_key TEXT NOT NULL,
        status TEXT NOT NULL,
        current_unit_key TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_workspaces_workspace_key
        ON workspaces (workspace_key);
      CREATE INDEX IF NOT EXISTS idx_source_packages_workspace
        ON source_packages (tenant_id, workspace_id);
      CREATE INDEX IF NOT EXISTS idx_import_jobs_workspace
        ON import_jobs (tenant_id, workspace_id);
      CREATE INDEX IF NOT EXISTS idx_content_releases_workspace
        ON content_releases (tenant_id, workspace_id);
      CREATE INDEX IF NOT EXISTS idx_participant_sessions_workspace
        ON participant_sessions (tenant_id, workspace_id);
      CREATE INDEX IF NOT EXISTS idx_test_runs_workspace
        ON test_runs (tenant_id, workspace_id);
      CREATE INDEX IF NOT EXISTS idx_test_runs_participant_session
        ON test_runs (participant_session_id);
    `
  },
  {
    version: 2,
    name: "add_test_run_completed_at",
    sql: `
      ALTER TABLE test_runs
      ADD COLUMN completed_at TEXT;
    `
  },
  {
    version: 3,
    name: "add_content_release_runtime_snapshot",
    sql: `
      ALTER TABLE content_releases
      ADD COLUMN runtime_snapshot_json TEXT NOT NULL DEFAULT '{"bookletEntries":[]}';
    `
  },
  {
    version: 4,
    name: "add_source_package_content_structure",
    sql: `
      ALTER TABLE source_packages
      ADD COLUMN content_structure_json TEXT;
    `
  },
  {
    version: 5,
    name: "add_source_package_source_document",
    sql: `
      ALTER TABLE source_packages
      ADD COLUMN source_document_text TEXT;
    `
  },
  {
    version: 6,
    name: "add_import_job_diagnostics",
    sql: `
      ALTER TABLE import_jobs
      ADD COLUMN finished_at TEXT;

      ALTER TABLE import_jobs
      ADD COLUMN diagnostics_json TEXT NOT NULL DEFAULT '[]';
    `
  },
  {
    version: 7,
    name: "add_workspace_activity_events",
    sql: `
      CREATE TABLE IF NOT EXISTS workspace_activity_events (
        activity_event_id TEXT PRIMARY KEY,
        tenant_id TEXT NOT NULL,
        workspace_id TEXT NOT NULL,
        event_type TEXT NOT NULL,
        actor_id TEXT,
        subject_type TEXT NOT NULL,
        subject_id TEXT NOT NULL,
        occurred_at TEXT NOT NULL,
        summary TEXT NOT NULL,
        details_json TEXT NOT NULL DEFAULT '{}'
      );

      CREATE INDEX IF NOT EXISTS idx_workspace_activity_events_workspace
        ON workspace_activity_events (tenant_id, workspace_id, occurred_at);
    `
  },
  {
    version: 8,
    name: "add_admin_auth",
    sql: `
      CREATE TABLE IF NOT EXISTS admin_users (
        admin_user_id TEXT PRIMARY KEY,
        username TEXT NOT NULL UNIQUE,
        display_name TEXT NOT NULL,
        password_hash TEXT NOT NULL,
        status TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS admin_sessions (
        admin_session_id TEXT PRIMARY KEY,
        admin_user_id TEXT NOT NULL,
        session_token TEXT NOT NULL UNIQUE,
        created_at TEXT NOT NULL,
        expires_at TEXT NOT NULL,
        revoked_at TEXT
      );

      CREATE INDEX IF NOT EXISTS idx_admin_sessions_user
        ON admin_sessions (admin_user_id);
    `
  },
  {
    version: 9,
    name: "add_admin_role_assignments",
    sql: `
      CREATE TABLE IF NOT EXISTS admin_role_assignments (
        role_assignment_id TEXT PRIMARY KEY,
        admin_user_id TEXT NOT NULL,
        role TEXT NOT NULL,
        tenant_id TEXT,
        workspace_id TEXT,
        created_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_admin_role_assignments_user
        ON admin_role_assignments (admin_user_id);
    `
  },
  {
    version: 10,
    name: "add_admin_audit_events",
    sql: `
      CREATE TABLE IF NOT EXISTS admin_audit_events (
        admin_audit_event_id TEXT PRIMARY KEY,
        event_type TEXT NOT NULL,
        actor_admin_user_id TEXT,
        subject_admin_user_id TEXT,
        occurred_at TEXT NOT NULL,
        summary TEXT NOT NULL,
        details_json TEXT NOT NULL DEFAULT '{}'
      );

      CREATE INDEX IF NOT EXISTS idx_admin_audit_events_occurred_at
        ON admin_audit_events (occurred_at);
      CREATE INDEX IF NOT EXISTS idx_admin_audit_events_subject
        ON admin_audit_events (subject_admin_user_id, occurred_at);
      CREATE INDEX IF NOT EXISTS idx_admin_audit_events_actor
        ON admin_audit_events (actor_admin_user_id, occurred_at);
    `
  },
  {
    version: 11,
    name: "add_test_run_unit_responses",
    sql: `
      ALTER TABLE test_runs
      ADD COLUMN unit_responses_json TEXT NOT NULL DEFAULT '{}';
    `
  },
  {
    version: 12,
    name: "add_workspace_reviews",
    sql: `
      CREATE TABLE IF NOT EXISTS workspace_reviews (
        review_id TEXT PRIMARY KEY,
        tenant_id TEXT NOT NULL,
        workspace_id TEXT NOT NULL,
        participant_session_id TEXT NOT NULL,
        test_run_id TEXT NOT NULL,
        unit_key TEXT,
        reviewer_id TEXT NOT NULL,
        category TEXT NOT NULL,
        comment_text TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_workspace_reviews_workspace
        ON workspace_reviews (tenant_id, workspace_id, updated_at);
      CREATE INDEX IF NOT EXISTS idx_workspace_reviews_test_run
        ON workspace_reviews (test_run_id);
    `
  },
  {
    version: 13,
    name: "add_participant_roster_entries",
    sql: `
      CREATE TABLE IF NOT EXISTS participant_roster_entries (
        participant_roster_entry_id TEXT PRIMARY KEY,
        tenant_id TEXT NOT NULL,
        workspace_id TEXT NOT NULL,
        login_key TEXT NOT NULL,
        group_key TEXT NOT NULL,
        booklet_key TEXT,
        display_name TEXT,
        imported_at TEXT NOT NULL,
        UNIQUE (tenant_id, workspace_id, login_key)
      );

      CREATE INDEX IF NOT EXISTS idx_participant_roster_entries_workspace
        ON participant_roster_entries (tenant_id, workspace_id, login_key);
    `
  },
  {
    version: 14,
    name: "add_participant_roster_password_hash",
    sql: `
      ALTER TABLE participant_roster_entries
        ADD COLUMN password_hash TEXT;
    `
  },
  {
    version: 15,
    name: "add_participant_roster_booklet_keys",
    sql: `
      ALTER TABLE participant_roster_entries
        ADD COLUMN booklet_keys_json TEXT;
    `
  },
  {
    version: 16,
    name: "add_test_run_unlocked_testlets",
    sql: `
      ALTER TABLE test_runs
        ADD COLUMN unlocked_testlet_keys_json TEXT NOT NULL DEFAULT '[]';
    `
  },
  {
    version: 17,
    name: "add_test_run_testlet_timers",
    sql: `
      ALTER TABLE test_runs
        ADD COLUMN testlet_timers_json TEXT NOT NULL DEFAULT '{}';
    `
  },
  {
    version: 18,
    name: "add_test_run_leave_locks",
    sql: `
      ALTER TABLE test_runs
        ADD COLUMN locked_testlet_keys_json TEXT NOT NULL DEFAULT '[]';
      ALTER TABLE test_runs
        ADD COLUMN locked_unit_keys_json TEXT NOT NULL DEFAULT '[]';
    `
  },
  {
    version: 19,
    name: "add_test_run_monitor_navigation_unlock",
    sql: `
      ALTER TABLE test_runs
        ADD COLUMN monitor_navigation_unlocked INTEGER NOT NULL DEFAULT 0;
    `
  },
  {
    version: 20,
    name: "add_participant_booklet_state_presets",
    sql: `
      ALTER TABLE participant_roster_entries
        ADD COLUMN booklet_state_presets_json TEXT;
      ALTER TABLE test_runs
        ADD COLUMN preset_booklet_states_json TEXT NOT NULL DEFAULT '{}';
    `
  },
  {
    version: 21,
    name: "add_participant_booklet_assignment_variants",
    sql: `
      ALTER TABLE participant_roster_entries
        ADD COLUMN booklet_assignments_json TEXT;
      ALTER TABLE test_runs
        ADD COLUMN booklet_assignment_key TEXT;
    `
  },
  {
    version: 22,
    name: "persist_booklet_states_snapshot",
    sql: `
      ALTER TABLE test_runs
        ADD COLUMN booklet_states_json TEXT NOT NULL DEFAULT '{}';
    `
  },
  {
    version: 23,
    name: "add_participant_access_windows",
    sql: `
      ALTER TABLE participant_roster_entries ADD COLUMN valid_from TEXT;
      ALTER TABLE participant_roster_entries ADD COLUMN valid_to TEXT;
      ALTER TABLE participant_roster_entries ADD COLUMN valid_for_minutes INTEGER;
      ALTER TABLE participant_sessions ADD COLUMN valid_until TEXT;
    `
  },
  {
    version: 24,
    name: "add_participant_login_attempts",
    sql: `
      CREATE TABLE IF NOT EXISTS participant_login_attempts (
        tenant_id TEXT NOT NULL,
        workspace_id TEXT NOT NULL,
        login_key TEXT NOT NULL,
        failed_attempts INTEGER NOT NULL,
        expires_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        PRIMARY KEY (tenant_id, workspace_id, login_key)
      );
      CREATE INDEX IF NOT EXISTS idx_participant_login_attempts_expiry
        ON participant_login_attempts (expires_at);
    `
  },
  {
    version: 25,
    name: "add_participant_code",
    sql: `
      ALTER TABLE participant_sessions ADD COLUMN participant_code TEXT;
    `
  },
  {
    version: 26,
    name: "add_participant_test_logs",
    sql: `
      CREATE TABLE IF NOT EXISTS participant_test_logs (
        participant_test_log_id TEXT PRIMARY KEY,
        tenant_id TEXT NOT NULL,
        workspace_id TEXT NOT NULL,
        participant_session_id TEXT NOT NULL,
        test_run_id TEXT NOT NULL,
        unit_key TEXT,
        original_unit_id TEXT,
        log_key TEXT NOT NULL,
        log_content TEXT NOT NULL,
        timestamp INTEGER NOT NULL,
        recorded_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_participant_test_logs_workspace
        ON participant_test_logs (tenant_id, workspace_id, timestamp);
      CREATE INDEX IF NOT EXISTS idx_participant_test_logs_test_run
        ON participant_test_logs (test_run_id, timestamp);
    `
  },
  {
    version: 27,
    name: "add_participant_execution_modes",
    sql: `
      ALTER TABLE participant_roster_entries ADD COLUMN execution_mode TEXT;
      ALTER TABLE participant_sessions ADD COLUMN execution_mode TEXT;
      ALTER TABLE test_runs ADD COLUMN execution_mode TEXT;
    `
  },
  {
    version: 28,
    name: "persist_booklet_state_overrides",
    sql: `
      ALTER TABLE test_runs
        ADD COLUMN booklet_state_overrides_json TEXT NOT NULL DEFAULT '{}';
    `
  },
  {
    version: 29,
    name: "add_review_priorities",
    sql: `
      ALTER TABLE workspace_reviews
        ADD COLUMN priority INTEGER NOT NULL DEFAULT 0;
    `
  },
  {
    version: 30,
    name: "add_review_task_pages",
    sql: `
      ALTER TABLE workspace_reviews ADD COLUMN page INTEGER;
      ALTER TABLE workspace_reviews ADD COLUMN page_label TEXT;
    `
  },
  {
    version: 31,
    name: "add_review_provenance",
    sql: `
      ALTER TABLE workspace_reviews ADD COLUMN original_unit_id TEXT;
      ALTER TABLE workspace_reviews ADD COLUMN user_agent TEXT;
    `
  },
  {
    version: 32,
    name: "add_admin_role_group_scope",
    sql: `
      ALTER TABLE admin_role_assignments ADD COLUMN group_key TEXT;
    `
  },
  {
    version: 33,
    name: "add_admin_access_windows",
    sql: `
      ALTER TABLE admin_users ADD COLUMN valid_from TEXT;
      ALTER TABLE admin_users ADD COLUMN valid_to TEXT;
      ALTER TABLE admin_users ADD COLUMN valid_for_minutes INTEGER;
      ALTER TABLE admin_users ADD COLUMN first_signed_in_at TEXT;
    `
  },
  {
    version: 34,
    name: "add_admin_role_monitor_profiles",
    sql: `
      ALTER TABLE admin_role_assignments ADD COLUMN monitor_profiles_json TEXT NOT NULL DEFAULT '[]';
    `
  },
  {
    version: 35,
    name: "add_participant_custom_texts",
    sql: `
      ALTER TABLE participant_roster_entries ADD COLUMN custom_texts_json TEXT NOT NULL DEFAULT '{}';
    `
  },
  {
    version: 36,
    name: "add_test_run_lock",
    sql: `
      ALTER TABLE test_runs ADD COLUMN locked INTEGER NOT NULL DEFAULT 0;
    `
  },
  {
    version: 37,
    name: "add_admin_role_access_mode",
    sql: `
      ALTER TABLE admin_role_assignments ADD COLUMN access_mode TEXT NOT NULL DEFAULT 'read_write';
    `
  },
  {
    version: 38,
    name: "add_application_settings",
    sql: `
      CREATE TABLE application_settings (
        settings_key TEXT PRIMARY KEY,
        app_title TEXT NOT NULL,
        global_warning_text TEXT,
        global_warning_expires_at TEXT,
        updated_at TEXT,
        updated_by_admin_user_id TEXT
      );
    `
  },
  {
    version: 39,
    name: "add_attachment_files",
    sql: `
      CREATE TABLE attachment_files (
        attachment_file_id TEXT PRIMARY KEY,
        attachment_id TEXT NOT NULL,
        tenant_id TEXT NOT NULL,
        workspace_id TEXT NOT NULL,
        file_name TEXT NOT NULL,
        media_type TEXT NOT NULL,
        data_base64 TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
      CREATE INDEX attachment_files_workspace_attachment_idx
        ON attachment_files (tenant_id, workspace_id, attachment_id, created_at);
    `
  },
  {
    version: 40,
    name: "add_application_branding",
    sql: `
      ALTER TABLE application_settings ADD COLUMN main_logo TEXT NOT NULL DEFAULT 'app-icon.svg';
      ALTER TABLE application_settings ADD COLUMN theme_name TEXT NOT NULL DEFAULT 'Primar';
    `
  },
  {
    version: 41,
    name: "add_application_custom_texts",
    sql: `
      ALTER TABLE application_settings ADD COLUMN custom_texts_json TEXT NOT NULL DEFAULT '{}';
    `
  },
  {
    version: 42,
    name: "add_admin_custom_texts",
    sql: `
      CREATE TABLE IF NOT EXISTS admin_users (
        admin_user_id TEXT PRIMARY KEY,
        username TEXT NOT NULL UNIQUE,
        display_name TEXT NOT NULL,
        password_hash TEXT NOT NULL,
        status TEXT NOT NULL,
        valid_from TEXT,
        valid_to TEXT,
        valid_for_minutes INTEGER,
        first_signed_in_at TEXT,
        created_at TEXT NOT NULL
      );
      ALTER TABLE admin_users ADD COLUMN custom_texts_json TEXT NOT NULL DEFAULT '{}';
    `
  },
  {
    version: 43,
    name: "add_application_content",
    sql: `
      ALTER TABLE application_settings ADD COLUMN intro_html TEXT NOT NULL DEFAULT '';
      ALTER TABLE application_settings ADD COLUMN legal_notice_html TEXT NOT NULL DEFAULT '';
    `
  },
  {
    version: 44,
    name: "add_operational_login_migration_candidates",
    sql: `
      CREATE TABLE operational_login_migration_candidates (
        tenant_id TEXT NOT NULL,
        workspace_id TEXT NOT NULL,
        candidates_json TEXT NOT NULL DEFAULT '[]',
        updated_at TEXT NOT NULL,
        PRIMARY KEY (tenant_id, workspace_id)
      );
    `
  },
  {
    version: 45,
    name: "add_admin_login_attempts",
    sql: `
      CREATE TABLE admin_login_attempts (
        username TEXT PRIMARY KEY,
        failed_attempts INTEGER NOT NULL,
        expires_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX idx_admin_login_attempts_expiry
        ON admin_login_attempts (expires_at);
    `
  },
  {
    version: 46,
    name: "add_admin_password_change_required",
    sql: `
      ALTER TABLE admin_users
        ADD COLUMN password_change_required INTEGER NOT NULL DEFAULT 0;
    `
  },
  {
    version: 47,
    name: "index_participant_test_state_monitor_reads",
    sql: `
      CREATE TABLE IF NOT EXISTS participant_test_logs (
        participant_test_log_id TEXT PRIMARY KEY,
        tenant_id TEXT NOT NULL,
        workspace_id TEXT NOT NULL,
        participant_session_id TEXT NOT NULL,
        test_run_id TEXT NOT NULL,
        unit_key TEXT,
        original_unit_id TEXT,
        log_key TEXT NOT NULL,
        log_content TEXT NOT NULL,
        timestamp INTEGER NOT NULL,
        recorded_at TEXT NOT NULL
      );
      CREATE INDEX idx_participant_test_logs_monitor_state
        ON participant_test_logs (
          tenant_id,
          workspace_id,
          log_key,
          test_run_id,
          timestamp DESC,
          recorded_at DESC
        )
        WHERE unit_key IS NULL;
    `
  },
  {
    version: 48,
    name: "add_test_run_pause_source",
    sql: `
      ALTER TABLE test_runs ADD COLUMN pause_source TEXT;
    `
  },
  {
    version: 49,
    name: "add_participant_view_settings",
    sql: `
      ALTER TABLE participant_roster_entries
        ADD COLUMN view_settings_json TEXT NOT NULL DEFAULT '{}';
    `
  },
  {
    version: 50,
    name: "add_participant_asset_assignments",
    sql: `
      ALTER TABLE participant_roster_entries
        ADD COLUMN asset_assignments_json TEXT NOT NULL DEFAULT '{}';
    `
  },
  {
    version: 51,
    name: "add_application_assets",
    sql: `
      CREATE TABLE application_assets (
        application_asset_id TEXT PRIMARY KEY,
        original_name TEXT NOT NULL UNIQUE,
        media_type TEXT NOT NULL,
        data_base64 TEXT NOT NULL,
        byte_length INTEGER NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
    `
  },
  {
    version: 52,
    name: "add_application_asset_assignments",
    sql: `
      ALTER TABLE application_settings
        ADD COLUMN asset_assignments_json TEXT NOT NULL DEFAULT '{}';
    `
  },
  {
    version: 53,
    name: "add_participant_group_labels",
    sql: `
      ALTER TABLE participant_roster_entries ADD COLUMN group_label TEXT;
    `
  },
  {
    version: 54,
    name: "add_separate_public_notices",
    sql: `
      ALTER TABLE application_settings
        ADD COLUMN privacy_notice TEXT NOT NULL DEFAULT '';
      ALTER TABLE application_settings
        ADD COLUMN accessibility_notice TEXT NOT NULL DEFAULT '';
    `
  },
  {
    version: 55,
    name: "persist_test_run_shared_parameters",
    sql: `
      ALTER TABLE test_runs
        ADD COLUMN shared_parameters_json TEXT NOT NULL DEFAULT '[]';
    `
  },
  {
    version: 56,
    name: "add_consumed_proof_of_work_challenges",
    sql: `
      CREATE TABLE consumed_proof_of_work_challenges (
        challenge_id TEXT PRIMARY KEY,
        consumed_at TEXT NOT NULL,
        expires_at TEXT NOT NULL
      );
      CREATE INDEX idx_consumed_proof_of_work_challenges_expiry
        ON consumed_proof_of_work_challenges (expires_at);
    `
  },
  {
    version: 57,
    name: "add_participant_access_credentials",
    sql: `
      CREATE TABLE participant_access_credentials (
        participant_session_id TEXT PRIMARY KEY REFERENCES participant_sessions(participant_session_id) ON DELETE CASCADE,
        token_hash TEXT,
        updated_at TEXT NOT NULL
      );
    `
  },
  {
    version: 58,
    name: "add_participant_connection_presence",
    sql: `
      ALTER TABLE participant_test_logs ADD COLUMN original_timestamp INTEGER
        CHECK (original_timestamp IS NULL OR original_timestamp = 0);
      CREATE TABLE participant_connection_presence (
        test_run_id TEXT PRIMARY KEY REFERENCES test_runs(test_run_id) ON DELETE CASCADE,
        participant_session_id TEXT NOT NULL,
        presence_json TEXT NOT NULL,
        next_expiry INTEGER
      );
      CREATE INDEX idx_participant_connection_presence_expiry
        ON participant_connection_presence(next_expiry) WHERE next_expiry IS NOT NULL;
    `
  },
  {
    version: 59,
    name: "add_participant_run_commands",
    sql: `
      CREATE TABLE participant_run_commands (
        test_run_id TEXT NOT NULL REFERENCES test_runs(test_run_id) ON DELETE CASCADE,
        command_id TEXT NOT NULL,
        sequence INTEGER NOT NULL CHECK (sequence > 0 AND sequence <= 9007199254740991),
        tenant_id TEXT NOT NULL,
        workspace_id TEXT NOT NULL,
        participant_session_id TEXT NOT NULL,
        command_json TEXT NOT NULL,
        acknowledged_at TEXT,
        PRIMARY KEY (test_run_id, command_id),
        UNIQUE (test_run_id, sequence)
      );
      CREATE INDEX idx_participant_run_commands_pending
        ON participant_run_commands(test_run_id, sequence) WHERE acknowledged_at IS NULL;
    `
  },
  {
    version: 60,
    name: "index_participant_command_application_order",
    sql: `
      CREATE UNIQUE INDEX idx_participant_run_commands_execution
        ON participant_run_commands(test_run_id, json_extract(command_json, '$.executionSequence'))
        WHERE json_extract(command_json, '$.executionSequence') IS NOT NULL;
    `
  },
  {
    version: 61,
    name: "index_pending_participant_command_effects",
    sql: `
      DROP INDEX idx_participant_run_commands_pending;
      CREATE INDEX idx_participant_run_commands_pending
        ON participant_run_commands(test_run_id, sequence) WHERE acknowledged_at IS NULL OR (json_extract(command_json, '$.effectsDeferred') = 1 AND json_extract(command_json, '$.executedAt') IS NULL);
    `
  },
  {
    version: 62,
    name: "index_unacknowledged_participant_commands",
    sql: `
      DROP INDEX idx_participant_run_commands_pending;
      CREATE INDEX idx_participant_run_commands_pending
        ON participant_run_commands(test_run_id, sequence) WHERE acknowledged_at IS NULL;
    `
  },
  {
    version: 63,
    name: "participant_progress_delivery_and_field_ordering",
    sql: `
      ALTER TABLE test_runs ADD COLUMN response_field_timestamps_json TEXT NOT NULL DEFAULT '{}';
      ALTER TABLE test_runs ADD COLUMN shared_parameter_timestamps_json TEXT NOT NULL DEFAULT '{}';
      CREATE TABLE participant_progress_deliveries (
        test_run_id TEXT NOT NULL REFERENCES test_runs(test_run_id) ON DELETE CASCADE,
        delivery_id TEXT NOT NULL,
        tenant_id TEXT NOT NULL,
        workspace_id TEXT NOT NULL,
        participant_session_id TEXT NOT NULL,
        content_release_id TEXT NOT NULL,
        delivery_json TEXT NOT NULL,
        PRIMARY KEY (test_run_id, delivery_id)
      );
      CREATE INDEX idx_participant_progress_deliveries_workspace
        ON participant_progress_deliveries(tenant_id, workspace_id);
    `
  },
  {
    version: 64,
    name: "participant_run_controller_entry",
    sql: `ALTER TABLE test_runs ADD COLUMN controller_entry_json TEXT;`
  },
  {
    version: 65,
    name: "participant_run_state_revision",
    sql: `ALTER TABLE test_runs ADD COLUMN state_revision INTEGER; ALTER TABLE test_runs ADD COLUMN controller_dispatches_json TEXT;`
  },
  {
    version: 66,
    name: "original_test_result_state",
    sql: `ALTER TABLE test_runs ADD COLUMN original_result_state_json TEXT;`
  },
  {
    version: 67,
    name: "original_participant_groups",
    sql: `CREATE TABLE IF NOT EXISTS original_participant_groups (
      tenant_id TEXT NOT NULL, workspace_id TEXT NOT NULL, group_key TEXT NOT NULL,
      group_label TEXT NOT NULL, created_at TEXT NOT NULL, last_modified_at TEXT NOT NULL,
      PRIMARY KEY (tenant_id, workspace_id, group_key)
    );`
  },
  {
    version: 68,
    name: "original_login_bindings",
    sql: `CREATE TABLE IF NOT EXISTS original_login_bindings (
      tenant_id TEXT NOT NULL, workspace_id TEXT NOT NULL, login_key TEXT NOT NULL,
      group_key TEXT NOT NULL, group_snapshot_key TEXT NOT NULL,
      created_at TEXT NOT NULL, last_authenticated_at TEXT NOT NULL,
      PRIMARY KEY (tenant_id, workspace_id, login_key),
      FOREIGN KEY (tenant_id, workspace_id, group_snapshot_key)
        REFERENCES original_participant_groups(tenant_id, workspace_id, group_key) ON DELETE CASCADE
    );
    ALTER TABLE participant_sessions ADD COLUMN original_login_key TEXT;
    ALTER TABLE participant_roster_entries ADD COLUMN original_login_identity INTEGER;
    CREATE INDEX IF NOT EXISTS participant_sessions_original_login
      ON participant_sessions(tenant_id, workspace_id, original_login_key);`
  },
  {
    version: 69,
    name: "original_person_name_suffix",
    sql: `ALTER TABLE participant_sessions ADD COLUMN original_name_suffix TEXT;`
  },
  {
    version: 70,
    name: "original_session_tokens",
    sql: `CREATE TABLE original_session_tokens (
  tenant_id TEXT NOT NULL,
  workspace_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  subject_key TEXT NOT NULL,
  login_key TEXT,
  group_key TEXT,
  token_value TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL,
  PRIMARY KEY (tenant_id, workspace_id, kind, subject_key),
  CHECK ((kind = 'login' AND login_key IS NOT NULL AND login_key = subject_key AND group_key IS NULL)
    OR (kind = 'group' AND group_key IS NOT NULL AND group_key = subject_key AND login_key IS NULL)),
  FOREIGN KEY (tenant_id, workspace_id, login_key)
    REFERENCES original_login_bindings(tenant_id, workspace_id, login_key) ON DELETE CASCADE,
  FOREIGN KEY (tenant_id, workspace_id, group_key)
    REFERENCES original_participant_groups(tenant_id, workspace_id, group_key) ON DELETE CASCADE
);
CREATE INDEX participant_access_credentials_token_hash ON participant_access_credentials(token_hash);`
  },
  {
    version: 71,
    name: "native_person_without_content_release",
    sql: migrateNativePersonContentRelease,
    rebuildNativePerson: true
  },
  {
    version: 72,
    name: "participant_response_part_types",
    sql: `ALTER TABLE test_runs ADD COLUMN response_part_types_json TEXT;`
  },
  {
    version: 73,
    name: "original_native_test_numbers",
    sql: `CREATE TABLE original_test_number_counter (singleton INTEGER PRIMARY KEY CHECK(singleton=1), last_number TEXT NOT NULL);
      INSERT INTO original_test_number_counter(singleton,last_number) VALUES(1,'0');
      CREATE TABLE original_test_numbers (
        test_number TEXT PRIMARY KEY, test_run_id TEXT NOT NULL UNIQUE,
        participant_session_id TEXT NOT NULL, tenant_id TEXT NOT NULL, workspace_id TEXT NOT NULL, content_release_id TEXT NOT NULL,
        FOREIGN KEY(test_run_id) REFERENCES test_runs(test_run_id) ON DELETE CASCADE,
        FOREIGN KEY(participant_session_id) REFERENCES participant_sessions(participant_session_id) ON DELETE CASCADE
      );`
  }
  ,{
    version: 74,
    name: "original_native_test_read",
    sql: `ALTER TABLE test_runs ADD COLUMN original_test_state_json TEXT;
      CREATE TABLE original_workspace_number_counter(singleton INTEGER PRIMARY KEY CHECK(singleton=1),last_number TEXT NOT NULL);
      INSERT INTO original_workspace_number_counter(singleton,last_number) VALUES(1,'0');
      CREATE TABLE original_workspace_numbers(workspace_number TEXT PRIMARY KEY,workspace_id TEXT NOT NULL UNIQUE,tenant_id TEXT NOT NULL,
        FOREIGN KEY(workspace_id) REFERENCES workspaces(workspace_id) ON DELETE CASCADE);`
  }
  ,{
    version: 75,
    name: "original_native_units",
    sql: `CREATE TABLE original_native_units(test_run_id TEXT NOT NULL,participant_session_id TEXT NOT NULL,tenant_id TEXT NOT NULL,workspace_id TEXT NOT NULL,content_release_id TEXT NOT NULL,unit_name TEXT NOT NULL,unit_json TEXT NOT NULL,
      PRIMARY KEY(test_run_id,unit_name),FOREIGN KEY(test_run_id) REFERENCES test_runs(test_run_id) ON DELETE CASCADE,
      FOREIGN KEY(participant_session_id) REFERENCES participant_sessions(participant_session_id) ON DELETE CASCADE);`
  }
  ,{version: 76, name: "original_operational_login_credentials",
    sql: `ALTER TABLE operational_login_migration_candidates ADD COLUMN native_logins_json TEXT NOT NULL DEFAULT '[]';`
  }
  ,{version: 77, name: "original_operational_person_mode", sql: `ALTER TABLE participant_sessions ADD COLUMN original_operational_mode TEXT;`}
  ,{version:78,name:"original_native_command_queue",sql:`CREATE TABLE original_native_command_counter(singleton INTEGER PRIMARY KEY CHECK(singleton=1),last_number TEXT NOT NULL); INSERT INTO original_native_command_counter(singleton,last_number) VALUES(1,'0');
      CREATE TABLE original_native_commands (
      command_number TEXT NOT NULL,
      test_number TEXT NOT NULL REFERENCES original_test_numbers(test_number) ON DELETE CASCADE,
      test_run_id TEXT NOT NULL REFERENCES test_runs(test_run_id) ON DELETE CASCADE,
      participant_session_id TEXT NOT NULL REFERENCES participant_sessions(participant_session_id) ON DELETE CASCADE,
      tenant_id TEXT NOT NULL,workspace_id TEXT NOT NULL,content_release_id TEXT NOT NULL,
      commander_participant_session_id TEXT REFERENCES participant_sessions(participant_session_id) ON DELETE SET NULL,
      keyword VARCHAR(50) NOT NULL CHECK(length(keyword)<=50), arguments_json TEXT NOT NULL,
      timestamp_seconds TEXT NOT NULL,executed INTEGER NOT NULL DEFAULT FALSE,
      PRIMARY KEY(command_number,test_number));
      CREATE INDEX original_native_commands_target ON original_native_commands(test_number,executed,timestamp_seconds,command_number);`}
,{version:79,name:"original_native_person_numbers",sql:`CREATE TABLE original_person_number_counter(singleton INTEGER PRIMARY KEY CHECK(singleton=1),last_number TEXT NOT NULL);
      INSERT INTO original_person_number_counter(singleton,last_number) VALUES(1,'0');
      CREATE UNIQUE INDEX original_person_number_parent_scope ON participant_sessions(participant_session_id,tenant_id,workspace_id,original_login_key,original_name_suffix);
      CREATE TABLE original_person_numbers(person_number TEXT PRIMARY KEY,participant_session_id TEXT NOT NULL UNIQUE,
        tenant_id TEXT NOT NULL,workspace_id TEXT NOT NULL,original_login_key TEXT NOT NULL,original_name_suffix TEXT NOT NULL,
        FOREIGN KEY(participant_session_id,tenant_id,workspace_id,original_login_key,original_name_suffix)
          REFERENCES participant_sessions(participant_session_id,tenant_id,workspace_id,original_login_key,original_name_suffix) ON DELETE CASCADE);`}
,{version:80,name:"original_native_reviews",sql:`CREATE TABLE original_native_review_counters(kind TEXT PRIMARY KEY CHECK(kind IN ('unit','test')),last_number TEXT NOT NULL);
 INSERT INTO original_native_review_counters(kind,last_number) VALUES('unit','0'),('test','0');
 CREATE TABLE original_native_reviews(kind TEXT NOT NULL CHECK(kind IN ('unit','test')),review_number TEXT NOT NULL,
 review_id TEXT NOT NULL UNIQUE REFERENCES workspace_reviews(review_id) ON DELETE CASCADE,
 test_run_id TEXT NOT NULL REFERENCES test_runs(test_run_id) ON DELETE CASCADE,
 participant_session_id TEXT NOT NULL REFERENCES participant_sessions(participant_session_id) ON DELETE CASCADE,
 tenant_id TEXT NOT NULL,workspace_id TEXT NOT NULL,content_release_id TEXT NOT NULL,review_json TEXT NOT NULL,
 PRIMARY KEY(kind,review_number));
 CREATE INDEX original_native_reviews_scope ON original_native_reviews(test_run_id,participant_session_id);`}
,{version:81,name:'original_native_admin_numbers',sql:`CREATE TABLE original_admin_number_counter(singleton INTEGER PRIMARY KEY CHECK(singleton=1),last_number TEXT NOT NULL);
 INSERT INTO original_admin_number_counter(singleton,last_number) VALUES(1,'0');
 CREATE TABLE original_admin_numbers(admin_number TEXT PRIMARY KEY,admin_user_id TEXT NOT NULL UNIQUE REFERENCES admin_users(admin_user_id) ON DELETE CASCADE);`}
,{version:82,name:'original_application_asset_identities',sql:`
 ALTER TABLE participant_roster_entries ADD COLUMN original_asset_assignment_layers_json TEXT;
 CREATE TABLE original_application_asset_counter(singleton INTEGER PRIMARY KEY CHECK(singleton=1),last_number INTEGER NOT NULL CHECK(last_number BETWEEN 0 AND 2147483647));
 INSERT INTO original_application_asset_counter(singleton,last_number) VALUES(1,0);
 CREATE TABLE original_application_assets(application_asset_id TEXT PRIMARY KEY REFERENCES application_assets(application_asset_id) ON DELETE CASCADE,
 asset_number INTEGER NOT NULL UNIQUE CHECK(asset_number BETWEEN 1 AND 2147483647),stored_name TEXT NOT NULL UNIQUE);`}
,{version:83,name:'original_workspace_content_type',sql:`ALTER TABLE workspaces ADD COLUMN original_content_type TEXT NOT NULL DEFAULT 'mixed' CHECK(original_content_type IN ('mixed','test','sysCheck')); CREATE INDEX original_workspace_content_type ON workspaces(original_content_type,status);`}
,{version:84,name:'original_workspace_file_mutation',sql:`
 ALTER TABLE workspaces ADD COLUMN original_file_mutation_id TEXT;
 ALTER TABLE workspaces ADD COLUMN original_file_mutation_expires_at INTEGER;`}

,{version:85,name:'original_study_monitor_membership',sql:`
 ALTER TABLE participant_roster_entries ADD COLUMN original_study_monitor_membership_json TEXT;`}
 ,{version:86,name:'repair_original_workspace_content_type_after_failed_replacement',
  sql:database=>repairOriginalWorkspaceContentTypes(database,{source:mapSourcePackage,event:mapWorkspaceActivityEvent})}

];

export const SQLITE_FIRST_SLICE_SCHEMA_VERSION =
  sqliteMigrations[sqliteMigrations.length - 1]?.version ?? 0;

const getCurrentSchemaVersion = (database: DatabaseSync): number => {
  const migrationTable = database
    .prepare(
      `SELECT name
       FROM sqlite_master
       WHERE type = 'table' AND name = 'schema_migrations'`
    )
    .get() as Record<string, unknown> | undefined;

  if (!migrationTable) {
    return 0;
  }

  const row = database
    .prepare(`SELECT COALESCE(MAX(version), 0) AS version FROM schema_migrations`)
    .get() as Record<string, unknown> | undefined;

  return row ? Number(row.version) : 0;
};


const applyMigrations = (database: DatabaseSync): void => {
  database.exec("PRAGMA foreign_keys = ON;");

  const currentVersion = getCurrentSchemaVersion(database);
  const pendingMigrations = sqliteMigrations.filter(
    migration => migration.version > currentVersion
  );

  for (const migration of pendingMigrations) {
    const legacy = Number(database.prepare('PRAGMA legacy_alter_table').get()?.legacy_alter_table ?? 0);
    if (migration.rebuildNativePerson) database.exec('PRAGMA foreign_keys=OFF; PRAGMA legacy_alter_table=ON;');
    let failed = false, failure: unknown;
    try {
      database.exec(migration.rebuildNativePerson ? 'BEGIN IMMEDIATE' : 'BEGIN');
      try {
        if (typeof migration.sql === 'string') database.exec(migration.sql); else migration.sql(database);
        if(migration.version===83){
          const rows=database.prepare("SELECT tenant_id,workspace_id FROM workspaces").all();
          for(const row of rows)refreshOriginalWorkspaceContentType(database,{source:mapSourcePackage,event:mapWorkspaceActivityEvent},String(row.tenant_id),String(row.workspace_id));
        }
        if (migration.rebuildNativePerson && database.prepare('PRAGMA foreign_key_check').all().length) {
          throw new Error('Native person migration violates a foreign-key relationship.');
        }
        database.prepare('INSERT INTO schema_migrations (version,name,applied_at) VALUES (?,?,?)')
          .run(migration.version,migration.name,new Date().toISOString());
        database.exec('COMMIT');
      } catch (error) { rollbackAfterFailure(database,error); }
    } catch (error) { failed = true; failure = error; throw error; }
    finally {
      if (migration.rebuildNativePerson) {
        try { database.exec(`PRAGMA legacy_alter_table=${legacy}; PRAGMA foreign_keys=ON;`); }
        catch (restoreError) {
          if (failed) throw new AggregateError([failure, restoreError], 'SQLite migration failed and its foreign-key settings could not be restored.', {cause: failure});
          throw restoreError;
        }
      }
    }
  }
};

export type SqliteFirstSliceStorageDiagnostics = {
  currentSchemaVersion: number;
  targetSchemaVersion: number;
};

export const SQLITE_BUSY_TIMEOUT_MS = 5_000;

const openSqliteDatabase = (filePath: string): DatabaseSync => {
  const database = new DatabaseSync(filePath);
  try {
    // Short-lived readers (e.g. diagnostics/backups) and other writers must
    // not make a durable save fail immediately. SQLite performs the bounded
    // wait inside each statement; longer contention still fails for retry.
    database.exec(`PRAGMA busy_timeout = ${SQLITE_BUSY_TIMEOUT_MS}`);
    return database;
  } catch (error) {
    database.close();
    throw error;
  }
};

export const inspectSqliteFirstSliceStorage = async (
  filePath: string
): Promise<SqliteFirstSliceStorageDiagnostics> => {
  mkdirSync(dirname(filePath), { recursive: true });
  const database = openSqliteDatabase(filePath);

  try {
    return {
      currentSchemaVersion: getCurrentSchemaVersion(database),
      targetSchemaVersion: SQLITE_FIRST_SLICE_SCHEMA_VERSION
    };
  } finally {
    database.close();
  }
};

export const migrateSqliteFirstSliceStorage = async (
  filePath: string
): Promise<SqliteFirstSliceStorageDiagnostics> => {
  mkdirSync(dirname(filePath), { recursive: true });
  const database = openSqliteDatabase(filePath);

  try {
    applyMigrations(database);
    return {
      currentSchemaVersion: getCurrentSchemaVersion(database),
      targetSchemaVersion: SQLITE_FIRST_SLICE_SCHEMA_VERSION
    };
  } finally {
    database.close();
  }
};

export const checkSqliteFirstSliceReadiness = async (
  filePath: string
): Promise<void> => {
  // Readiness must not create an empty replacement for a missing live database.
  if (!statSync(filePath, { throwIfNoEntry: false })?.isFile()) {
    throw new Error("The SQLite storage file is missing or is not a regular file.");
  }
  const database = openSqliteDatabase(filePath);

  try {
    checkSqliteDatabaseReadiness(database);
  } finally {
    database.close();
  }
};

const checkSqliteDatabaseReadiness = (database: DatabaseSync): void => {
  if (getCurrentSchemaVersion(database) !== SQLITE_FIRST_SLICE_SCHEMA_VERSION) {
    throw new Error("The SQLite storage schema is not current.");
  }
  // BEGIN alone can succeed while SQLite cannot create its rollback journal.
  // Exercise a real main-database write, then discard the probe and its schema.
  database.exec("BEGIN IMMEDIATE");
  try {
    database.exec(`CREATE TABLE __testcenter_readiness_probe (probe INTEGER NOT NULL);
      INSERT INTO __testcenter_readiness_probe (probe) VALUES (1);`);
    database.exec("ROLLBACK");
  } catch (error) {
    rollbackAfterFailure(database, error);
  }
};

const persistTestRun = (database: DatabaseSync, testRun: TestRun, updateExisting = true): boolean => {
  if(updateExisting)invalidateOriginalNativeUnits(database,testRun);
  const result = database
    .prepare(
      `INSERT INTO test_runs (
        test_run_id, participant_session_id, tenant_id, workspace_id, content_release_id, booklet_key, execution_mode, booklet_assignment_key, preset_booklet_states_json, booklet_states_json, booklet_state_overrides_json, status, locked, current_unit_key, unit_responses_json, shared_parameters_json, unlocked_testlet_keys_json, monitor_navigation_unlocked, testlet_timers_json, locked_testlet_keys_json, locked_unit_keys_json, created_at, updated_at, completed_at, pause_source, response_field_timestamps_json, shared_parameter_timestamps_json, controller_entry_json, state_revision, controller_dispatches_json, original_result_state_json, response_part_types_json, original_test_state_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ${updateExisting ? `ON CONFLICT(test_run_id) DO UPDATE SET
        participant_session_id = excluded.participant_session_id,
        tenant_id = excluded.tenant_id,
        workspace_id = excluded.workspace_id,
        content_release_id = excluded.content_release_id,
        booklet_key = excluded.booklet_key,
        execution_mode = excluded.execution_mode,
        booklet_assignment_key = excluded.booklet_assignment_key,
        preset_booklet_states_json = excluded.preset_booklet_states_json,
        booklet_states_json = excluded.booklet_states_json,
        booklet_state_overrides_json = excluded.booklet_state_overrides_json,
        status = excluded.status,
        locked = excluded.locked,
        current_unit_key = excluded.current_unit_key,
        unit_responses_json = excluded.unit_responses_json,
        shared_parameters_json = excluded.shared_parameters_json,
        unlocked_testlet_keys_json = excluded.unlocked_testlet_keys_json,
        monitor_navigation_unlocked = excluded.monitor_navigation_unlocked,
        testlet_timers_json = excluded.testlet_timers_json,
        locked_testlet_keys_json = excluded.locked_testlet_keys_json,
        locked_unit_keys_json = excluded.locked_unit_keys_json,
        created_at = excluded.created_at,
        updated_at = excluded.updated_at,
        completed_at = excluded.completed_at,
        pause_source = excluded.pause_source,
        response_field_timestamps_json = excluded.response_field_timestamps_json,
        shared_parameter_timestamps_json = excluded.shared_parameter_timestamps_json,
        controller_entry_json = excluded.controller_entry_json,
        state_revision = excluded.state_revision,
        controller_dispatches_json = excluded.controller_dispatches_json,
        original_result_state_json = excluded.original_result_state_json,
        response_part_types_json = excluded.response_part_types_json,
        original_test_state_json = excluded.original_test_state_json` : "ON CONFLICT(test_run_id) DO NOTHING"}`
    )
    .run(
      testRun.testRunId,
      testRun.participantSessionId,
      testRun.tenantId,
      testRun.workspaceId,
      testRun.contentReleaseId,
      testRun.bookletKey,
      testRun.executionMode ?? null,
      testRun.bookletAssignmentKey ?? testRun.bookletKey,
      JSON.stringify(testRun.presetBookletStates ?? {}),
      JSON.stringify(testRun.bookletStates ?? {}),
      JSON.stringify(testRun.bookletStateOverrides ?? {}),
      testRun.status,
      testRun.locked ? 1 : 0,
      testRun.currentUnitKey,
      JSON.stringify(testRun.unitResponses),
      JSON.stringify(testRun.sharedParameters ?? []),
      JSON.stringify(testRun.unlockedTestletKeys ?? []),
      testRun.monitorNavigationUnlocked ? 1 : 0,
      JSON.stringify(testRun.testletTimers ?? {}),
      JSON.stringify(testRun.lockedTestletKeys ?? []),
      JSON.stringify(testRun.lockedUnitKeys ?? []),
      testRun.createdAt,
      testRun.updatedAt,
      testRun.completedAt,
      testRun.status === "paused" ? testRun.pauseSource ?? null : null,
      JSON.stringify(testRun.unitResponseFieldTimestamps ?? {}),
      JSON.stringify(testRun.sharedParameterTimestamps ?? {}),
      testRun.controllerEntry === undefined ? null : JSON.stringify(testRun.controllerEntry),
      testRun.stateRevision ?? null,
      testRun.controllerDispatches === undefined ? null : JSON.stringify(testRun.controllerDispatches),
      testRun.originalResultState === undefined ? null : JSON.stringify(testRun.originalResultState),
      testRun.unitResponsePartTypes === undefined ? null : JSON.stringify(testRun.unitResponsePartTypes),
      testRun.originalTestState === undefined ? null : JSON.stringify(testRun.originalTestState)
    );
  return Number(result.changes) === 1;
};

export type SqliteFirstSliceStorage = {
  repository: FirstSliceRepository;
  readinessCheck: () => Promise<void>;
  shutdown: () => Promise<void>;
};

export const createSqliteFirstSliceStorage = (
  filePath: string
): SqliteFirstSliceStorage => {
  mkdirSync(dirname(filePath), { recursive: true });
  const database = openSqliteDatabase(filePath);
  try { applyMigrations(database); }
  catch (error) { database.close(); throw error; }

  const assetNames=()=> (database.prepare("SELECT original_name FROM application_assets").all() as Array<{original_name:string}>).map(row=>({originalName:row.original_name}));
  const withAssetWrite=<Result>(mutation:()=>Result):Result=>{
    database.exec("BEGIN IMMEDIATE");
    try{const result=mutation();database.exec("COMMIT");return result;}
    catch(error){return rollbackAfterFailure(database,error);}
  };

  const writeSettings=(settings:ApplicationSettings):void=>{
      database
        .prepare(
          `INSERT INTO application_settings (
            settings_key, app_title, main_logo, theme_name, intro_html,
            legal_notice_html, privacy_notice, accessibility_notice,
            custom_texts_json, asset_assignments_json,
            global_warning_text, global_warning_expires_at,
            updated_at, updated_by_admin_user_id
          ) VALUES ('global', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(settings_key) DO UPDATE SET
            app_title = excluded.app_title,
            main_logo = excluded.main_logo,
            theme_name = excluded.theme_name,
            intro_html = excluded.intro_html,
            legal_notice_html = excluded.legal_notice_html,
            privacy_notice = excluded.privacy_notice,
            accessibility_notice = excluded.accessibility_notice,
            custom_texts_json = excluded.custom_texts_json,
            asset_assignments_json = excluded.asset_assignments_json,
            global_warning_text = excluded.global_warning_text,
            global_warning_expires_at = excluded.global_warning_expires_at,
            updated_at = excluded.updated_at,
            updated_by_admin_user_id = excluded.updated_by_admin_user_id`
        )
        .run(
          settings.appTitle,
          settings.mainLogo,
          settings.themeName,
          settings.introHtml,
          settings.legalNoticeHtml,
          settings.privacyNotice,
          settings.accessibilityNotice,
          JSON.stringify(settings.customTexts),
          JSON.stringify(settings.assetAssignments),
          settings.globalWarningText,
          settings.globalWarningExpiresAt,
          settings.updatedAt,
          settings.updatedByAdminUserId
        );

  };

  const reserveSourcePackageWithActivity = async (input: Parameters<FirstSliceRepository['reserveSourcePackageAssembly']>[0],
    requiredEventType: 'source_package_assembled' | 'source_package_created',
    authority?: Parameters<FirstSliceRepository['reserveWorkspaceFileUpload']>[0]['authority']): Promise<boolean> => {
    const { assembledSourcePackage, assemblyActivityEvent } = input;
    database.exec("BEGIN IMMEDIATE");
    try {
      guardOriginalWorkspaceWrite(database, {...assembledSourcePackage, authority});
      const sourcePackages = (
        database
          .prepare(
            `SELECT source_package_id, tenant_id, workspace_id, file_name, media_type, content_structure_json, source_document_text, status, uploaded_at
             FROM source_packages
             WHERE tenant_id = ? AND workspace_id = ?`
          )
          .all(
            assembledSourcePackage.tenantId,
            assembledSourcePackage.workspaceId
          ) as Record<string, unknown>[]
      )
        .map(row => mapSourcePackage(row))
        .filter(Boolean) as SourcePackage[];
      const activityEvents = (
        database
          .prepare(
            `SELECT activity_event_id, tenant_id, workspace_id, event_type, actor_id,
                    subject_type, subject_id, occurred_at, summary, details_json
             FROM workspace_activity_events
             WHERE tenant_id = ? AND workspace_id = ?`
          )
          .all(
            assembledSourcePackage.tenantId,
            assembledSourcePackage.workspaceId
          ) as Record<string, unknown>[]
      )
        .map(row => mapWorkspaceActivityEvent(row))
        .filter(Boolean) as WorkspaceActivityEvent[];
      if (
        assemblyActivityEvent.tenantId !== assembledSourcePackage.tenantId ||
        assemblyActivityEvent.workspaceId !==
          assembledSourcePackage.workspaceId ||
        assemblyActivityEvent.eventType !== requiredEventType ||
        assemblyActivityEvent.subjectId !==
          assembledSourcePackage.sourcePackageId ||
        createWorkspaceSourcePackageReferenceRevision({
          sourcePackages,
          activityEvents
        }) !== input.expectedWorkspaceSourcePackageReferenceRevision
      ) {
        database.exec("ROLLBACK");
        return false;
      }
      database
        .prepare(
          `INSERT INTO source_packages (
            source_package_id, tenant_id, workspace_id, file_name, media_type, content_structure_json, source_document_text, status, uploaded_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          assembledSourcePackage.sourcePackageId,
          assembledSourcePackage.tenantId,
          assembledSourcePackage.workspaceId,
          assembledSourcePackage.fileName,
          assembledSourcePackage.mediaType,
          assembledSourcePackage.contentStructure
            ? JSON.stringify(assembledSourcePackage.contentStructure)
            : null,
          assembledSourcePackage.sourceDocument,
          assembledSourcePackage.status,
          assembledSourcePackage.uploadedAt
        );
      database
        .prepare(
          `INSERT INTO workspace_activity_events (
            activity_event_id, tenant_id, workspace_id, event_type, actor_id, subject_type, subject_id, occurred_at, summary, details_json
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          assemblyActivityEvent.activityEventId,
          assemblyActivityEvent.tenantId,
          assemblyActivityEvent.workspaceId,
          assemblyActivityEvent.eventType,
          assemblyActivityEvent.actorId,
          assemblyActivityEvent.subjectType,
          assemblyActivityEvent.subjectId,
          assemblyActivityEvent.occurredAt,
          assemblyActivityEvent.summary,
          JSON.stringify(assemblyActivityEvent.details)
        );
      refreshOriginalWorkspaceContentType(database, {source:mapSourcePackage,event:mapWorkspaceActivityEvent}, assembledSourcePackage.tenantId, assembledSourcePackage.workspaceId);
        database.exec("COMMIT");
      return true;
    } catch (error) {
      rollbackAfterFailure(database, error);
    }
  };

  const readActivationState=(tenantId:string,workspaceId:string)=>{
    const scope=[tenantId,workspaceId];
    return {
      contentReleases:database.prepare("SELECT * FROM content_releases WHERE tenant_id=? AND workspace_id=?").all(...scope).map(row=>mapContentRelease(row)).filter((value):value is ContentRelease=>value!==null),
      participantSessions:database.prepare("SELECT * FROM participant_sessions WHERE tenant_id=? AND workspace_id=?").all(...scope).map(row=>mapParticipantSession(row)).filter((value):value is ParticipantSession=>value!==null),
      testRuns:database.prepare("SELECT * FROM test_runs WHERE tenant_id=? AND workspace_id=?").all(...scope).map(row=>mapTestRun(row)).filter((value):value is TestRun=>value!==null)
    };
  };

  function getOrCreateOriginalSessionToken(candidate: Parameters<FirstSliceRepository['getOrCreateOriginalSessionToken']>[0]) {
    if (!database.prepare('SELECT 1 FROM workspaces WHERE tenant_id=? AND workspace_id=?').get(candidate.tenantId, candidate.workspaceId)) return null;
    const subject = candidate.kind === 'login' ? 'original_login_bindings' : 'original_participant_groups';
    const column = candidate.kind === 'login' ? 'login_key' : 'group_key';
    if (!database.prepare(`SELECT 1 FROM ${subject} WHERE tenant_id=? AND workspace_id=? AND ${column}=?`)
      .get(candidate.tenantId, candidate.workspaceId, candidate.subjectKey)) return null;
    const previous = database.prepare('SELECT * FROM original_session_tokens WHERE tenant_id=? AND workspace_id=? AND kind=? AND subject_key=?')
      .get(candidate.tenantId, candidate.workspaceId, candidate.kind, candidate.subjectKey);
    if (previous) return mapOriginalSessionToken(previous);
    const hash = hashOriginalSessionToken(candidate.token);
    if (database.prepare('SELECT 1 FROM original_session_tokens WHERE token_hash=?').get(hash)) throw new OriginalSessionTokenCollisionError('Original session token collision.');
    database.prepare(`INSERT INTO original_session_tokens (tenant_id,workspace_id,kind,subject_key,login_key,group_key,token_value,token_hash,created_at)
      VALUES (?,?,?,?,?,?,?,?,?)`).run(candidate.tenantId,candidate.workspaceId,candidate.kind,candidate.subjectKey,
        candidate.kind==='login'?candidate.subjectKey:null,candidate.kind==='group'?candidate.subjectKey:null,candidate.token,hash,candidate.createdAt);
    return candidate;
  }

  function getOrCreateOriginalParticipantGroup(candidate: ReturnType<typeof prepareOriginalParticipantGroup>) {
    const workspace = database.prepare("SELECT workspace_id FROM workspaces WHERE tenant_id = ? AND workspace_id = ?").get(candidate.tenantId, candidate.workspaceId);
    if (!workspace) return null;
    const groups = database.prepare("SELECT * FROM original_participant_groups WHERE tenant_id = ? AND workspace_id = ?").all(candidate.tenantId, candidate.workspaceId).map(mapOriginalParticipantGroup);
    const existing = groups.find(group => originalParticipantGroupKeysEqual(group.groupKey, candidate.groupKey));
    if (!existing) database.prepare("INSERT INTO original_participant_groups (tenant_id, workspace_id, group_key, group_label, created_at, last_modified_at) VALUES (?, ?, ?, ?, ?, ?)")
      .run(candidate.tenantId, candidate.workspaceId, candidate.groupKey, candidate.groupLabel, candidate.createdAt, candidate.lastModifiedAt);
            return existing ?? candidate;
  }

  function bindOriginalLoginGroup(input: Parameters<FirstSliceRepository['bindOriginalLoginGroup']>[0]) {
    const validated = prepareOriginalLoginBinding(input);
    const parent=database.prepare("SELECT workspace_id FROM workspaces WHERE tenant_id=? AND workspace_id=?").get(input.tenantId,input.workspaceId);
    const group=database.prepare("SELECT group_key FROM original_participant_groups WHERE tenant_id=? AND workspace_id=? AND group_key=?").get(input.tenantId,input.workspaceId,input.groupSnapshotKey);
    if (!parent || !group) return null;
    const previous=database.prepare("SELECT * FROM original_login_bindings WHERE tenant_id=? AND workspace_id=? AND login_key=?").get(input.tenantId,input.workspaceId,validated.loginKey);
    const binding=prepareOriginalLoginBinding(input,previous?mapOriginalLoginBinding(previous):undefined);
    database.prepare(`INSERT INTO original_login_bindings (tenant_id,workspace_id,login_key,group_key,group_snapshot_key,created_at,last_authenticated_at)
      VALUES (?,?,?,?,?,?,?) ON CONFLICT (tenant_id,workspace_id,login_key) DO UPDATE SET
      group_key=excluded.group_key,group_snapshot_key=excluded.group_snapshot_key,last_authenticated_at=excluded.last_authenticated_at`)
      .run(binding.tenantId,binding.workspaceId,binding.loginKey,binding.groupKey,binding.groupSnapshotKey,binding.createdAt,binding.lastAuthenticatedAt);
    database.prepare("UPDATE participant_sessions SET group_key=? WHERE tenant_id=? AND workspace_id=? AND original_login_key=?")
      .run(binding.groupKey,binding.tenantId,binding.workspaceId,binding.loginKey);
    return binding;
  }

  function ensureOriginalPersonCredential(input: Parameters<FirstSliceRepository['ensureOriginalPersonCredential']>[0]) {
      const person=mapParticipantSession(database.prepare('SELECT * FROM participant_sessions WHERE participant_session_id=?').get(input.participantSessionId));
      if(!originalPersonCredentialMatches(input,person))return false;
      database.prepare('INSERT INTO participant_access_credentials(participant_session_id,token_hash,updated_at) VALUES(?,?,?) ON CONFLICT(participant_session_id) DO UPDATE SET token_hash=excluded.token_hash,updated_at=excluded.updated_at WHERE participant_access_credentials.token_hash IS NULL').run(input.participantSessionId,input.tokenHash,input.updatedAt);
      return true;
  }

  function resolveOriginalParticipantSession(candidate: Parameters<FirstSliceRepository['resolveOriginalParticipantSession']>[0], validate?: Parameters<FirstSliceRepository['resolveOriginalParticipantSession']>[1]) {
    const workspace=database.prepare("SELECT workspace_id FROM workspaces WHERE tenant_id=? AND workspace_id=?").get(candidate.tenantId,candidate.workspaceId);
    if(!workspace)return null;
    const binding=database.prepare("SELECT * FROM original_login_bindings WHERE tenant_id=? AND workspace_id=? AND login_key=?").get(candidate.tenantId,candidate.workspaceId,candidate.originalLoginKey??null);
    const people=database.prepare("SELECT * FROM participant_sessions WHERE tenant_id=? AND workspace_id=? AND original_login_key=?").all(candidate.tenantId,candidate.workspaceId,candidate.originalLoginKey??null).map(mapParticipantSession).filter((person):person is ParticipantSession=>person!==null);
    const result=resolveOriginalPerson(candidate,binding?mapOriginalLoginBinding(binding):null,people,validate),person=result.participantSession;
    const runs=database.prepare("SELECT test_run_id,participant_session_id,tenant_id,workspace_id,execution_mode FROM test_runs WHERE participant_session_id IN (SELECT participant_session_id FROM participant_sessions WHERE tenant_id=? AND workspace_id=? AND original_login_key=?)").all(person.tenantId,person.workspaceId,person.originalLoginKey!).map(row=>({testRunId:String(row.test_run_id),participantSessionId:String(row.participant_session_id),tenantId:String(row.tenant_id),workspaceId:String(row.workspace_id),executionMode:row.execution_mode==null?undefined:row.execution_mode as TestRun['executionMode']}));
    projectOriginalPersonRuns(person,runs,people);
    if(result.created)database.prepare("INSERT INTO participant_sessions (participant_session_id,tenant_id,workspace_id,content_release_id,login_key,group_key,participant_code,execution_mode,status,valid_until,created_at,original_login_key,original_name_suffix,original_operational_mode) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)").run(...[person.participantSessionId,person.tenantId,person.workspaceId,person.contentReleaseId,person.loginKey,person.groupKey,person.participantCode??null,person.executionMode??null,person.status,person.validUntil??null,person.createdAt,person.originalLoginKey??null,person.originalNameSuffix??null,person.originalOperationalMode??null]);
    if(result.created){
      const counter=database.prepare('SELECT last_number FROM original_person_number_counter WHERE singleton=1').get();
      const numbered=prepareOriginalPersonNumber(person,String(counter?.last_number));
      database.prepare('UPDATE original_person_number_counter SET last_number=? WHERE singleton=1').run(numbered.counter);
      database.prepare('INSERT INTO original_person_numbers(person_number,participant_session_id,tenant_id,workspace_id,original_login_key,original_name_suffix) VALUES(?,?,?,?,?,?)').run(numbered.record.personNumber,person.participantSessionId,person.tenantId,person.workspaceId,person.originalLoginKey!,person.originalNameSuffix!);
    }
    database.prepare("UPDATE participant_sessions SET group_key=?,execution_mode=?,original_operational_mode=? WHERE tenant_id=? AND workspace_id=? AND original_login_key=? AND (group_key IS NOT ? OR execution_mode IS NOT ? OR original_operational_mode IS NOT ?)").run(person.groupKey,person.executionMode??null,person.originalOperationalMode??null,person.tenantId,person.workspaceId,person.originalLoginKey!,person.groupKey,person.executionMode??null,person.originalOperationalMode??null);
    database.prepare("UPDATE test_runs SET execution_mode=? WHERE participant_session_id IN (SELECT participant_session_id FROM participant_sessions WHERE tenant_id=? AND workspace_id=? AND original_login_key=?) AND execution_mode IS NOT ?").run(person.executionMode??null,person.tenantId,person.workspaceId,person.originalLoginKey!,person.executionMode??null);
    return result;
  }

  function getOrCreateOriginalPersonTest(candidate: Parameters<FirstSliceRepository['getOrCreateOriginalPersonTest']>[0], consumeExistingSequence?: Parameters<FirstSliceRepository['getOrCreateOriginalPersonTest']>[1]) {
    consumeExistingSequence ??= true;
      const parent=mapParticipantSession(database.prepare('SELECT * FROM participant_sessions WHERE participant_session_id=?').get(candidate.participantSessionId));
      const identities=database.prepare("SELECT test_run_id,participant_session_id,tenant_id,workspace_id,content_release_id,booklet_key,booklet_assignment_key,locked,json_extract(original_result_state_json,'$.bookletName') AS booklet_name,json_extract(original_result_state_json,'$.bookletLabel') AS booklet_label FROM test_runs WHERE participant_session_id=? OR test_run_id=?").all(candidate.participantSessionId,candidate.testRunId).map(row=>projectOriginalPersonTestIdentity({testRunId:String(row.test_run_id),participantSessionId:String(row.participant_session_id),tenantId:String(row.tenant_id),workspaceId:String(row.workspace_id),contentReleaseId:String(row.content_release_id),bookletKey:String(row.booklet_key),bookletAssignmentKey:row.booklet_assignment_key==null?undefined:String(row.booklet_assignment_key),locked:row.locked===1,originalResultState:{bookletName:typeof row.booklet_name==='string'?row.booklet_name:undefined,bookletLabel:typeof row.booklet_label==='string'?row.booklet_label:undefined}}));
      const row=parent?.contentReleaseId===null?database.prepare('SELECT content_release_id,tenant_id,workspace_id,status FROM content_releases WHERE content_release_id=? AND tenant_id=? AND workspace_id=?').get(candidate.contentReleaseId,parent.tenantId,parent.workspaceId):undefined;
      const release=row?{contentReleaseId:String(row.content_release_id),tenantId:String(row.tenant_id),workspaceId:String(row.workspace_id),status:row.status as ContentRelease['status']}:null;
      const prepared=prepareOriginalPersonTestCreation(candidate,parent,identities,release);
      if(prepared.fresh&&!persistTestRun(database,prepared.fresh,false))throw new Error('Native Test reservation was not persisted.');
      if(prepared.participantSession)database.prepare('UPDATE participant_sessions SET content_release_id=? WHERE participant_session_id=?').run(prepared.participantSession.contentReleaseId,candidate.participantSessionId);
      const originalTestNumber=allocateOriginalTestNumber(database,{...prepared.testRun,consumeSequence:prepared.created || consumeExistingSequence},prepared.testRun,prepared.participantSession??parent);
      return{testRun:prepared.testRun,created:prepared.created,originalTestNumber};
  }

  const writeWorkspaceActivityEvent = (activityEvent: WorkspaceActivityEvent): void => {
    database
      .prepare(
        `INSERT INTO workspace_activity_events (
        activity_event_id, tenant_id, workspace_id, event_type, actor_id, subject_type, subject_id, occurred_at, summary, details_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(activity_event_id) DO UPDATE SET
        tenant_id = excluded.tenant_id,
        workspace_id = excluded.workspace_id,
        event_type = excluded.event_type,
        actor_id = excluded.actor_id,
        subject_type = excluded.subject_type,
        subject_id = excluded.subject_id,
        occurred_at = excluded.occurred_at,
        summary = excluded.summary,
        details_json = excluded.details_json`
      )
      .run(
        activityEvent.activityEventId,
        activityEvent.tenantId,
        activityEvent.workspaceId,
        activityEvent.eventType,
        activityEvent.actorId,
        activityEvent.subjectType,
        activityEvent.subjectId,
        activityEvent.occurredAt,
        activityEvent.summary,
        JSON.stringify(activityEvent.details)
      );
  };

  const applyWorkspacePublication = (input:WorkspaceFilePublicationInput,root?:SourcePackage,pending:WorkspaceActivityEvent[]=[]):boolean => {
    const {sourcePackage:source,importJob:job,contentRelease:release}=input;
    const scope=[source.tenantId,source.workspaceId];
    const workspace=database.prepare(`SELECT workspace_id FROM workspaces WHERE tenant_id=? AND workspace_id=?`).get(...scope);
    const sourcePackages=(database.prepare(`SELECT * FROM source_packages WHERE tenant_id=? AND workspace_id=?`).all(...scope)).map(row=>mapSourcePackage(row as Record<string,unknown>)).filter(Boolean) as SourcePackage[];
    const activityEvents=(database.prepare(`SELECT * FROM workspace_activity_events WHERE tenant_id=? AND workspace_id=?`).all(...scope)).map(row=>mapWorkspaceActivityEvent(row as Record<string,unknown>)).filter(Boolean) as WorkspaceActivityEvent[];
    const contentReleases=(database.prepare(`SELECT * FROM content_releases WHERE tenant_id=? AND workspace_id=?`).all(...scope)).map(row=>mapContentRelease(row as Record<string,unknown>)).filter(Boolean) as ContentRelease[];
    const occupiedSource=database.prepare(`SELECT source_package_id FROM source_packages WHERE source_package_id=?`).get(...[source.sourcePackageId]);
    const occupiedJob=database.prepare(`SELECT import_job_id FROM import_jobs WHERE import_job_id=?`).get(...[job.importJobId]);
    const occupiedRelease=release ? database.prepare(`SELECT content_release_id FROM content_releases WHERE content_release_id=?`).get(...[release.contentReleaseId]) : null;
    let occupiedEvent=false;
    for(const event of input.activityEvents)if(database.prepare(`SELECT activity_event_id FROM workspace_activity_events WHERE activity_event_id=?`).get(...[event.activityEventId]))occupiedEvent=true;
    const superseded=prepareWorkspaceFilePublication(input,{workspaceExists:!!workspace,
      identitiesAvailable:!occupiedSource && !occupiedJob && !occupiedRelease && !occupiedEvent,
      sourcePackages:sourcePackages.map(file=>file.sourcePackageId===root?.sourcePackageId?root:file),activityEvents:activityEvents.concat(pending),contentReleases});
    if(!superseded)return false;
    database.prepare(`INSERT INTO source_packages (source_package_id,tenant_id,workspace_id,file_name,media_type,content_structure_json,source_document_text,status,uploaded_at) VALUES (?,?,?,?,?,?,?,?,?)`).run(...[source.sourcePackageId,source.tenantId,source.workspaceId,source.fileName,source.mediaType,source.contentStructure?JSON.stringify(source.contentStructure):null,source.sourceDocument,source.status,source.uploadedAt]);
    database.prepare(`INSERT INTO import_jobs (import_job_id,tenant_id,workspace_id,source_package_id,status,created_at,finished_at,diagnostics_json) VALUES (?,?,?,?,?,?,?,?)`).run(...[job.importJobId,job.tenantId,job.workspaceId,job.sourcePackageId,job.status,job.createdAt,job.finishedAt,JSON.stringify(job.diagnostics)]);
    for(const previous of superseded){database.prepare(`UPDATE content_releases SET status='superseded' WHERE content_release_id=?`).run(...[previous.contentReleaseId]);}
    if(release){database.prepare(`INSERT INTO content_releases (content_release_id,tenant_id,workspace_id,import_job_id,release_label,runtime_snapshot_json,status,created_at,activated_at) VALUES (?,?,?,?,?,?,?,?,?)`).run(...[release.contentReleaseId,release.tenantId,release.workspaceId,release.importJobId,release.releaseLabel,JSON.stringify(release.runtimeSnapshot),release.status,release.createdAt,release.activatedAt]);}
    for(const event of input.activityEvents){database.prepare(`INSERT INTO workspace_activity_events (activity_event_id,tenant_id,workspace_id,event_type,actor_id,subject_type,subject_id,occurred_at,summary,details_json) VALUES (?,?,?,?,?,?,?,?,?,?)`).run(...[event.activityEventId,event.tenantId,event.workspaceId,event.eventType,event.actorId,event.subjectType,event.subjectId,event.occurredAt,event.summary,JSON.stringify(event.details)]);}
    return true;
  };

  const repository: FirstSliceRepository = {
    ...createOriginalCommandRepository(database),
    ...createOriginalMonitorRepository(database, {source: mapSourcePackage, event: mapWorkspaceActivityEvent}),
    async readWorkspaceFileSnapshot(tenantId, workspaceId, documents) {
      database.exec('BEGIN');
      try {
        const files = readWorkspaceFileSnapshot(database,
          {source: mapSourcePackage, event: mapWorkspaceActivityEvent}, tenantId, workspaceId, documents);
        database.exec('COMMIT');
        return files;
      } catch (error) {
        database.exec('ROLLBACK');
        throw error;
      }
    },
    async materializeOriginalStudyMonitor(actor, registration) {
      return withAssetWrite(() => {
        const mappers = {source: mapSourcePackage, event: mapWorkspaceActivityEvent};
        const roles = database.prepare('SELECT candidates_json FROM operational_login_migration_candidates WHERE tenant_id=? AND workspace_id=?')
          .get(actor.tenantId, actor.workspaceId);
        const data = readOriginalMonitorActorData(database, actor);
        const files = registration.workspaceFileRevision === undefined ? undefined :
          readOriginalWorkspaceContentFiles(database, mappers, actor.tenantId, actor.workspaceId);
        const members = readStudyMembers(database, mappers, actor, data, undefined, files);
        const context = {members, files, logins: data.operationalLogins,
          candidates: roles ? JSON.parse(String(roles.candidates_json)) as OperationalLoginMigrationCandidate[] : []};
        return commitOriginalStudyMonitorRegistration(context, {
          getOrCreateOriginalSessionToken: input => getOrCreateOriginalSessionToken(prepareOriginalSessionToken(input)), getOrCreateOriginalParticipantGroup: input => getOrCreateOriginalParticipantGroup(prepareOriginalParticipantGroup(input)), bindOriginalLoginGroup,
          ensureOriginalPersonCredential, resolveOriginalParticipantSession, getOrCreateOriginalPersonTest,
          binding: loginKey => {
            const row = database.prepare('SELECT * FROM original_login_bindings WHERE tenant_id=? AND workspace_id=? AND login_key=?')
              .get(actor.tenantId, actor.workspaceId, loginKey);
            return row ? mapOriginalLoginBinding(row) : null;
          },
          activeContentReleaseId: () => {
            const row = database.prepare("SELECT content_release_id FROM content_releases WHERE tenant_id=? AND workspace_id=? AND status='active'")
              .get(actor.tenantId, actor.workspaceId);
            return row ? String(row.content_release_id) : undefined;
          }
        }, registration)?.access ?? null;
      });
    },
    async changeOriginalMonitorTestLock(actor,groupKey,testNumber,locked,timestamp){
      return changeOriginalMonitorTestLock(database,{source:mapSourcePackage,event:mapWorkspaceActivityEvent},actor,groupKey,testNumber,locked,timestamp);
    },
    async getApplicationSettings() {
      const row = database
        .prepare(
          `SELECT app_title, main_logo, theme_name, intro_html,
                  legal_notice_html, privacy_notice, accessibility_notice,
                  custom_texts_json, asset_assignments_json,
                  global_warning_text, global_warning_expires_at,
                  updated_at, updated_by_admin_user_id
           FROM application_settings
           WHERE settings_key = 'global'`
        )
        .get() as Record<string, unknown> | undefined;
      return mapApplicationSettings(row);
    },
    async readOriginalSystemCheckMode(){return Boolean(database.prepare("SELECT 1 FROM workspaces w JOIN tenants t ON t.tenant_id=w.tenant_id WHERE w.status='active' AND t.status='active' AND w.original_content_type='sysCheck' LIMIT 1").get());},
    async readOriginalSystemCheckDirectory(){return readOriginalSystemCheckDirectory(database, {source:mapSourcePackage,event:mapWorkspaceActivityEvent});},
    async transactOriginalSystemCheck(selector,transform){return transactOriginalSystemCheck(database,{person:mapParticipantSession,binding:mapOriginalLoginBinding,source:mapSourcePackage,event:mapWorkspaceActivityEvent},selector,transform);},
    async saveApplicationSettings(settings) {
      return withAssetWrite(()=>{validateApplicationAssetReferences(settings.assetAssignments,assetNames());writeSettings(settings);});
    },
    async mutateApplicationSettings(transform, originalAssets) {
      return withAssetWrite(()=>{
        const previous=mapApplicationSettings(database.prepare("SELECT * FROM application_settings WHERE settings_key='global'").get() as Record<string,unknown>|undefined);
        const effect=transform(structuredClone(previous),originalAssets?originalApplicationAssets(database):undefined);
        validateApplicationAssetReferences(effect.settings.assetAssignments,assetNames());
        writeSettings(effect.settings);
        const audit=effect.auditEvent;
        database.prepare("INSERT INTO admin_audit_events(admin_audit_event_id,event_type,actor_admin_user_id,subject_admin_user_id,occurred_at,summary,details_json) VALUES(?,?,?,?,?,?,?)").run(audit.adminAuditEventId,audit.eventType,audit.actorAdminUserId,audit.subjectAdminUserId,audit.occurredAt,audit.summary,JSON.stringify(audit.details));
        return structuredClone(effect.settings);
      });
    },
    async listApplicationAssets() {
      const rows = database
        .prepare(
          `SELECT application_asset_id, original_name, media_type, data_base64,
                  byte_length, created_at, updated_at
           FROM application_assets
           ORDER BY original_name ASC`
        )
        .all() as Record<string, unknown>[];
      return rows
        .map(row => mapApplicationAsset(row))
        .filter(Boolean) as ApplicationAsset[];
    },
    async getApplicationAssetById(applicationAssetId) {
      return mapApplicationAsset(
        database
          .prepare(
            `SELECT application_asset_id, original_name, media_type, data_base64,
                    byte_length, created_at, updated_at
             FROM application_assets
             WHERE application_asset_id = ?`
          )
          .get(applicationAssetId) as Record<string, unknown> | undefined
      );
    },
    async getApplicationAssetByOriginalName(originalName) {
      return mapApplicationAsset(
        database
          .prepare(
            `SELECT application_asset_id, original_name, media_type, data_base64,
                    byte_length, created_at, updated_at
             FROM application_assets
             WHERE original_name = ?`
          )
          .get(originalName) as Record<string, unknown> | undefined
      );
    },
    async getOriginalApplicationAssets(context){return withAssetWrite(()=>{
      const participant=context?.kind==='participant'?mapParticipantRosterEntry(database.prepare('SELECT * FROM participant_roster_entries WHERE tenant_id=? AND workspace_id=? AND login_key=?').get(context.tenantId,context.workspaceId,context.loginKey) as Record<string,unknown>|undefined):null;
      const operational=context?.kind==='operational'?database.prepare('SELECT candidates_json,native_logins_json FROM operational_login_migration_candidates WHERE tenant_id=? AND workspace_id=?').get(context.tenantId,context.workspaceId):undefined;
      return {assets:originalApplicationAssets(database),settings:mapApplicationSettings(database.prepare("SELECT * FROM application_settings WHERE settings_key='global'").get() as Record<string,unknown>|undefined),
        scopedAssignments:originalApplicationAssetScope(context,participant,JSON.parse(String(operational?.candidates_json??'[]')),JSON.parse(String(operational?.native_logins_json??'[]')))};
    });},
    async getOriginalApplicationAssetByStoredName(storedName){
      return mapApplicationAsset(database.prepare('SELECT a.* FROM application_assets a JOIN original_application_assets n ON n.application_asset_id=a.application_asset_id WHERE n.stored_name=?').get(storedName) as Record<string,unknown>|undefined);
    },
    async saveApplicationAsset(applicationAsset, replaceByOriginalName=false) {
      return withAssetWrite(()=>{
        const existing=replaceByOriginalName?mapApplicationAsset(database.prepare("SELECT * FROM application_assets WHERE original_name=?").get(applicationAsset.originalName) as Record<string,unknown>|undefined):null;
        if(existing)applicationAsset={...applicationAsset,applicationAssetId:existing.applicationAssetId,createdAt:existing.createdAt};

      database
        .prepare(
          `INSERT INTO application_assets (
            application_asset_id, original_name, media_type, data_base64,
            byte_length, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(application_asset_id) DO UPDATE SET
            original_name = excluded.original_name,
            media_type = excluded.media_type,
            data_base64 = excluded.data_base64,
            byte_length = excluded.byte_length,
            updated_at = excluded.updated_at`
        )
        .run(
          applicationAsset.applicationAssetId,
          applicationAsset.originalName,
          applicationAsset.mediaType,
          applicationAsset.dataBase64,
          applicationAsset.byteLength,
          applicationAsset.createdAt,
          applicationAsset.updatedAt
        );
        const original=originalApplicationAssets(database,applicationAsset.applicationAssetId);
        return { applicationAsset, replaced: Boolean(existing), originalAsset: original.find(row=>row.applicationAssetId===applicationAsset.applicationAssetId)! };
      });
    },
    async mutateApplicationAssetDeletion(input) {
      return withAssetWrite(()=>{
        const asset=mapApplicationAsset(database.prepare("SELECT * FROM application_assets WHERE application_asset_id = ?").get(input.applicationAssetId) as Record<string,unknown>|undefined);
        const settings=mapApplicationSettings(database.prepare("SELECT * FROM application_settings WHERE settings_key = 'global'").get() as Record<string,unknown>|undefined);
        const roster=(database.prepare("SELECT * FROM participant_roster_entries").all() as Record<string,unknown>[]).map(row=>mapParticipantRosterEntry(row)!).map(row=>({...row,assetAssignments:row.assetAssignments??{}}));
        const operational=(database.prepare("SELECT tenant_id,workspace_id,candidates_json FROM operational_login_migration_candidates").all() as Array<{tenant_id:string;workspace_id:string;candidates_json:string}>).map(row=>({tenantId:row.tenant_id,workspaceId:row.workspace_id,candidates:JSON.parse(row.candidates_json) as OperationalLoginMigrationCandidate[]}));
        const scopes=(database.prepare("SELECT w.tenant_id,w.workspace_id,w.workspace_key,t.tenant_key FROM workspaces w JOIN tenants t ON t.tenant_id=w.tenant_id").all() as Array<{tenant_id:string;workspace_id:string;workspace_key:string;tenant_key:string}>).map(row=>({tenantId:row.tenant_id,workspaceId:row.workspace_id,workspaceKey:row.workspace_key,tenantKey:row.tenant_key}));
        const effect=prepareApplicationAssetDeletion(input,{asset,settings,roster,operational,scopes});if(!effect)return null;
        if(effect.settings)database.prepare("UPDATE application_settings SET asset_assignments_json=?,updated_at=?,updated_by_admin_user_id=? WHERE settings_key='global'").run(JSON.stringify(effect.settings.assetAssignments),effect.settings.updatedAt,effect.settings.updatedByAdminUserId);
        for(const row of effect.roster)database.prepare("UPDATE participant_roster_entries SET asset_assignments_json=?,original_asset_assignment_layers_json=? WHERE participant_roster_entry_id=?").run(JSON.stringify(row.assetAssignments),row.originalAssetAssignmentLayers?JSON.stringify(row.originalAssetAssignmentLayers):null,row.participantRosterEntryId);
        for(const group of effect.operational)database.prepare("UPDATE operational_login_migration_candidates SET candidates_json=? WHERE tenant_id=? AND workspace_id=?").run(JSON.stringify(group.candidates),group.tenantId,group.workspaceId);
        database.prepare("DELETE FROM application_assets WHERE application_asset_id=?").run(effect.asset.applicationAssetId);
        const audit=effect.auditEvent;
        database.prepare("INSERT INTO admin_audit_events(admin_audit_event_id,event_type,actor_admin_user_id,subject_admin_user_id,occurred_at,summary,details_json) VALUES(?,?,?,?,?,?,?) ON CONFLICT(admin_audit_event_id) DO UPDATE SET details_json=excluded.details_json").run(audit.adminAuditEventId,audit.eventType,audit.actorAdminUserId,audit.subjectAdminUserId,audit.occurredAt,audit.summary,JSON.stringify(audit.details));
        return effect.asset;
      });
    },
    async deleteApplicationAsset(applicationAssetId) {
      return withAssetWrite(()=>{

      return (
        database
          .prepare(
            "DELETE FROM application_assets WHERE application_asset_id = ?"
          )
          .run(applicationAssetId).changes > 0
      );
      });
    },
    async listAttachmentFilesByWorkspace(tenantId, workspaceId) {
      const rows = database
        .prepare(
          `SELECT attachment_file_id, attachment_id, tenant_id, workspace_id,
                  file_name, media_type, data_base64, created_at
           FROM attachment_files
           WHERE tenant_id = ? AND workspace_id = ?
           ORDER BY created_at ASC, attachment_file_id ASC`
        )
        .all(tenantId, workspaceId) as Record<string, unknown>[];
      return rows
        .map(row => mapAttachmentFile(row))
        .filter(Boolean) as AttachmentFile[];
    },
    async getAttachmentFileById(attachmentFileId) {
      const row = database
        .prepare(
          `SELECT attachment_file_id, attachment_id, tenant_id, workspace_id,
                  file_name, media_type, data_base64, created_at
           FROM attachment_files
           WHERE attachment_file_id = ?`
        )
        .get(attachmentFileId) as Record<string, unknown> | undefined;
      return mapAttachmentFile(row);
    },
    async saveAttachmentFile(attachmentFile) {
      withResultArtifactParent(database, attachmentResultParent(attachmentFile), () =>
        writeAttachmentFile(database, attachmentFile, true));
    },
    async deleteAttachmentFile(attachmentFileId) {
      return (
        database
          .prepare(`DELETE FROM attachment_files WHERE attachment_file_id = ?`)
          .run(attachmentFileId).changes > 0
      );
    },
    async mutateOriginalAdminSession(selector,transform) {
      return mutateOriginalAdminSession(database, {user:mapAdminUser,session:mapAdminSession,role:mapAdminRoleAssignment,attempt:mapAdminLoginAttempt,workspace:mapWorkspace,tenant:mapTenant}, selector,transform);
    },
    async listAdminIdentities() {
      return database.prepare("SELECT admin_user_id, username FROM admin_users").all().map(row => ({
        adminUserId: String(row.admin_user_id),
        username: String(row.username)
      }));
    },
    async listAdminUsers() {
      const rows = database
        .prepare(
          `SELECT admin_user_id, username, display_name, password_hash, password_change_required, status, custom_texts_json, valid_from, valid_to, valid_for_minutes, first_signed_in_at, created_at
           FROM admin_users
           ORDER BY created_at ASC`
        )
        .all() as Record<string, unknown>[];
      return rows.map(row => mapAdminUser(row)).filter(Boolean) as AdminUser[];
    },
    async getAdminUserById(adminUserId) {
      const row = database
        .prepare(
          `SELECT admin_user_id, username, display_name, password_hash, password_change_required, status, custom_texts_json, valid_from, valid_to, valid_for_minutes, first_signed_in_at, created_at
           FROM admin_users
           WHERE admin_user_id = ?`
        )
        .get(adminUserId) as Record<string, unknown> | undefined;
      return mapAdminUser(row);
    },
    async getAdminUserByUsername(username) {
      const row = database
        .prepare(
          `SELECT admin_user_id, username, display_name, password_hash, password_change_required, status, custom_texts_json, valid_from, valid_to, valid_for_minutes, first_signed_in_at, created_at
           FROM admin_users
           WHERE username = ?`
        )
        .get(username) as Record<string, unknown> | undefined;
      return mapAdminUser(row);
    },
    async getAdminLoginAttempt(username) {
      return mapAdminLoginAttempt(
        database
          .prepare(
            `SELECT username, failed_attempts, expires_at, updated_at
             FROM admin_login_attempts
             WHERE username = ?`
          )
          .get(username) as Record<string, unknown> | undefined
      );
    },
    async recordAdminLoginFailure(input) {
      const row = database
        .prepare(
          `INSERT INTO admin_login_attempts (
            username, failed_attempts, expires_at, updated_at
          ) VALUES (?, 1, ?, ?)
          ON CONFLICT(username) DO UPDATE SET
            failed_attempts = CASE
              WHEN admin_login_attempts.expires_at <= excluded.updated_at THEN 1
              ELSE admin_login_attempts.failed_attempts + 1
            END,
            expires_at = excluded.expires_at,
            updated_at = excluded.updated_at
          RETURNING username, failed_attempts, expires_at, updated_at`
        )
        .get(input.username, input.expiresAt, input.attemptedAt) as
        | Record<string, unknown>
        | undefined;
      const result = mapAdminLoginAttempt(row);
      if (!result) {
        throw new Error("Admin login failure could not be persisted.");
      }
      return result;
    },
    async consumeProofOfWorkChallenge(input) {
      database.exec("BEGIN IMMEDIATE");
      try {
        database
          .prepare(
            `DELETE FROM consumed_proof_of_work_challenges
             WHERE expires_at <= ?`
          )
          .run(input.consumedAt);
        const insertion = database
          .prepare(
            `INSERT OR IGNORE INTO consumed_proof_of_work_challenges (
              challenge_id, consumed_at, expires_at
            ) VALUES (?, ?, ?)`
          )
          .run(input.challengeId, input.consumedAt, input.expiresAt);
        database.exec("COMMIT");
        return Number(insertion.changes) === 1;
      } catch (error) {
        rollbackAfterFailure(database, error);
      }
    },
    async saveAdminUser(adminUser) {
      database.exec("BEGIN IMMEDIATE");
      try {
      const names=database.prepare('SELECT admin_user_id,username FROM admin_users').all().map(r=>({adminUserId:String(r.admin_user_id),username:String(r.username)}));
      assertOriginalAdminNameAvailable(adminUser,names.find(u=>u.adminUserId===adminUser.adminUserId)??null,names);
      database
        .prepare(
          `INSERT INTO admin_users (
            admin_user_id, username, display_name, password_hash, password_change_required, status, custom_texts_json, valid_from, valid_to, valid_for_minutes, first_signed_in_at, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(admin_user_id) DO UPDATE SET
            username = excluded.username,
            display_name = excluded.display_name,
            password_hash = excluded.password_hash,
            password_change_required = excluded.password_change_required,
            status = excluded.status,
            custom_texts_json = excluded.custom_texts_json,
            valid_from = excluded.valid_from,
            valid_to = excluded.valid_to,
            valid_for_minutes = excluded.valid_for_minutes,
            first_signed_in_at = excluded.first_signed_in_at,
            created_at = excluded.created_at`
        )
        .run(
          adminUser.adminUserId,
          adminUser.username,
          adminUser.displayName,
          adminUser.passwordHash,
          adminUser.passwordChangeRequired ? 1 : 0,
          adminUser.status,
          JSON.stringify(adminUser.customTexts),
          adminUser.validFrom,
          adminUser.validTo,
          adminUser.validForMinutes,
          adminUser.firstSignedInAt,
          adminUser.createdAt
        );
      const previous=database.prepare('SELECT * FROM original_admin_numbers WHERE admin_user_id=?').get(adminUser.adminUserId);
      const counter=database.prepare('SELECT last_number FROM original_admin_number_counter WHERE singleton=1').get();
      const identity=prepareOriginalAdminNumber(adminUser,previous?{adminUserId:String(previous.admin_user_id),adminNumber:String(previous.admin_number)}:null,String(counter?.last_number));
      if(!previous)database.prepare('INSERT INTO original_admin_numbers(admin_number,admin_user_id) VALUES(?,?)').run(identity.number.adminNumber,adminUser.adminUserId);
      database.prepare('UPDATE original_admin_number_counter SET last_number=? WHERE singleton=1').run(identity.counter);
      database.exec('COMMIT');
      }catch(error){rollbackAfterFailure(database,error);}
    },
    async deleteAdminUser(adminUserId) {
      database.exec("BEGIN IMMEDIATE");
      try {
        const deletedRoleAssignmentCount = Number(
          database
            .prepare(
              `DELETE FROM admin_role_assignments WHERE admin_user_id = ?`
            )
            .run(adminUserId).changes
        );
        const deletedSessionCount = Number(
          database
            .prepare(`DELETE FROM admin_sessions WHERE admin_user_id = ?`)
            .run(adminUserId).changes
        );
        database
          .prepare(`DELETE FROM admin_users WHERE admin_user_id = ?`)
          .run(adminUserId);
        database.exec("COMMIT");
        return { deletedRoleAssignmentCount, deletedSessionCount };
      } catch (error) {
        rollbackAfterFailure(database, error);
      }
    },
    async listAdminRoleAssignmentsByUserId(adminUserId) {
      const rows = database
        .prepare(
          `SELECT role_assignment_id, admin_user_id, role, access_mode, tenant_id, workspace_id, group_key, monitor_profiles_json, created_at
           FROM admin_role_assignments
           WHERE admin_user_id = ?`
        )
        .all(adminUserId) as Record<string, unknown>[];
      return rows
        .map(row => mapAdminRoleAssignment(row))
        .filter(Boolean) as AdminRoleAssignment[];
    },
    async saveAdminRoleAssignment(roleAssignment) {
      database
        .prepare(
          `INSERT INTO admin_role_assignments (
            role_assignment_id, admin_user_id, role, access_mode, tenant_id, workspace_id, group_key, monitor_profiles_json, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(role_assignment_id) DO UPDATE SET
            admin_user_id = excluded.admin_user_id,
            role = excluded.role,
            access_mode = excluded.access_mode,
            tenant_id = excluded.tenant_id,
            workspace_id = excluded.workspace_id,
            group_key = excluded.group_key,
            monitor_profiles_json = excluded.monitor_profiles_json,
            created_at = excluded.created_at`
        )
        .run(
          roleAssignment.roleAssignmentId,
          roleAssignment.adminUserId,
          roleAssignment.role,
          roleAssignment.accessMode,
          roleAssignment.tenantId,
          roleAssignment.workspaceId,
          roleAssignment.groupKey,
          JSON.stringify({
            ...(roleAssignment.role === "native_workspace_opaque" ? {nativeWorkspaceRole:roleAssignment.nativeWorkspaceRole} : {}),
            monitorProfiles: roleAssignment.monitorProfiles,
            monitorBookletVisibility:
              roleAssignment.monitorBookletVisibility ?? "visible"
          }),
          roleAssignment.createdAt
        );
    },
    async deleteAdminRoleAssignment(roleAssignmentId) {
      database
        .prepare(`DELETE FROM admin_role_assignments WHERE role_assignment_id = ?`)
        .run(roleAssignmentId);
    },
    async listAdminAuditEvents() {
      const rows = database
        .prepare(
          `SELECT admin_audit_event_id, event_type, actor_admin_user_id, subject_admin_user_id, occurred_at, summary, details_json
           FROM admin_audit_events`
        )
        .all() as Record<string, unknown>[];
      return rows
        .map(row => mapAdminAuditEvent(row))
        .filter(Boolean) as AdminAuditEvent[];
    },
    async saveAdminAuditEvent(auditEvent) {
      database
        .prepare(
          `INSERT INTO admin_audit_events (
            admin_audit_event_id, event_type, actor_admin_user_id, subject_admin_user_id, occurred_at, summary, details_json
          ) VALUES (?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(admin_audit_event_id) DO UPDATE SET
            event_type = excluded.event_type,
            actor_admin_user_id = excluded.actor_admin_user_id,
            subject_admin_user_id = excluded.subject_admin_user_id,
            occurred_at = excluded.occurred_at,
            summary = excluded.summary,
            details_json = excluded.details_json`
        )
        .run(
          auditEvent.adminAuditEventId,
          auditEvent.eventType,
          auditEvent.actorAdminUserId,
          auditEvent.subjectAdminUserId,
          auditEvent.occurredAt,
          auditEvent.summary,
          JSON.stringify(auditEvent.details)
        );
    },
    async listAdminSessions() {
      const rows = database
        .prepare(
          `SELECT admin_session_id, admin_user_id, session_token, created_at, expires_at, revoked_at
           FROM admin_sessions`
        )
        .all() as Record<string, unknown>[];
      return rows.flatMap(row => {
        const adminSession = mapAdminSession(row);
        return adminSession ? [adminSession] : [];
      });
    },
    async getAdminSessionByToken(token) {
      const row = database
        .prepare(
          `SELECT admin_session_id, admin_user_id, session_token, created_at, expires_at, revoked_at
           FROM admin_sessions
           WHERE session_token = ?`
        )
        .get(token) as Record<string, unknown> | undefined;
      return mapAdminSession(row);
    },
    async saveAdminSession(adminSession, earlierLoginAttempt) {
      if (earlierLoginAttempt) database.exec("BEGIN IMMEDIATE");
      try {
        database.prepare(
          `INSERT INTO admin_sessions (
            admin_session_id, admin_user_id, session_token, created_at, expires_at, revoked_at
          ) VALUES (?, ?, ?, ?, ?, ?)
          ON CONFLICT(admin_session_id) DO UPDATE SET
            admin_user_id = excluded.admin_user_id,
            session_token = excluded.session_token,
            created_at = excluded.created_at,
            expires_at = excluded.expires_at,
            revoked_at = excluded.revoked_at`
        ).run(
          adminSession.adminSessionId,
          adminSession.adminUserId,
          adminSession.token,
          adminSession.createdAt,
          adminSession.expiresAt,
          adminSession.revokedAt
        );
        if (earlierLoginAttempt) {
          database.prepare(
            `DELETE FROM admin_login_attempts
             WHERE username = ? AND failed_attempts = ? AND expires_at = ? AND updated_at = ?`
          ).run(earlierLoginAttempt.username, earlierLoginAttempt.failedAttempts,
                earlierLoginAttempt.expiresAt, earlierLoginAttempt.updatedAt);
          database.exec("COMMIT");
        }
      } catch (error) {
        if (earlierLoginAttempt) rollbackAfterFailure(database, error);
        throw error;
      }
    },
    async getTenantByKey(tenantKey) {
      const row = database
        .prepare(
          `SELECT tenant_id, tenant_key, display_name, status, created_at
           FROM tenants
           WHERE tenant_key = ?`
        )
        .get(tenantKey) as Record<string, unknown> | undefined;
      return mapTenant(row);
    },
    async listTenants() {
      const rows = database
        .prepare(
          `SELECT tenant_id, tenant_key, display_name, status, created_at
           FROM tenants`
        )
        .all() as Record<string, unknown>[];
      return rows
        .map(row => mapTenant(row))
        .filter((tenant): tenant is Tenant => tenant !== null);
    },
    async saveTenant(tenant) {
      database
        .prepare(
          `INSERT INTO tenants (
            tenant_id, tenant_key, display_name, status, created_at
          ) VALUES (?, ?, ?, ?, ?)
          ON CONFLICT(tenant_id) DO UPDATE SET
            tenant_key = excluded.tenant_key,
            display_name = excluded.display_name,
            status = excluded.status,
            created_at = excluded.created_at`
        )
        .run(
          tenant.tenantId,
          tenant.tenantKey,
          tenant.displayName,
          tenant.status,
          tenant.createdAt
        );
    },
    async getWorkspaceByScope(tenantKey, workspaceKey) {
      const row = database
        .prepare(
          `SELECT workspace_id, tenant_id, tenant_key, workspace_key, display_name, status, created_at
           FROM workspaces
           WHERE tenant_key = ? AND workspace_key = ?`
        )
        .get(tenantKey, workspaceKey) as Record<string, unknown> | undefined;
      const workspace = mapWorkspace(row);
      return workspace
        ? {
            workspaceId: workspace.workspaceId,
            tenantId: workspace.tenantId,
            workspaceKey: workspace.workspaceKey,
            displayName: workspace.displayName,
            status: workspace.status,
            createdAt: workspace.createdAt
          }
        : null;
    },
    async getWorkspaceByWorkspaceKey(workspaceKey) {
      const row = database
        .prepare(
          `SELECT workspace_id, tenant_id, tenant_key, workspace_key, display_name, status, created_at
           FROM workspaces
           WHERE workspace_key = ?
           ORDER BY created_at ASC
           LIMIT 1`
        )
        .get(workspaceKey) as Record<string, unknown> | undefined;
      const workspace = mapWorkspace(row);
      return workspace
        ? {
            workspaceId: workspace.workspaceId,
            tenantId: workspace.tenantId,
            workspaceKey: workspace.workspaceKey,
            displayName: workspace.displayName,
            status: workspace.status,
            createdAt: workspace.createdAt
          }
        : null;
    },
    async listWorkspacesByTenantId(tenantId) {
      const rows = database
        .prepare(
          `SELECT workspace_id, tenant_id, tenant_key, workspace_key, display_name, status, created_at
           FROM workspaces
           WHERE tenant_id = ?`
        )
        .all(tenantId) as Record<string, unknown>[];
      return rows
        .map(row => mapWorkspace(row))
        .filter((workspace): workspace is WorkspaceRow => workspace !== null)
        .map(workspace => ({
          workspaceId: workspace.workspaceId,
          tenantId: workspace.tenantId,
          workspaceKey: workspace.workspaceKey,
          displayName: workspace.displayName,
          status: workspace.status,
          createdAt: workspace.createdAt
        }));
    },
    async saveWorkspace(scope) {
      database.exec("BEGIN IMMEDIATE");try{
      database
        .prepare(
          `INSERT INTO workspaces (
            workspace_id, tenant_id, tenant_key, workspace_key, display_name, status, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(workspace_id) DO UPDATE SET
            tenant_id = excluded.tenant_id,
            tenant_key = excluded.tenant_key,
            workspace_key = excluded.workspace_key,
            display_name = excluded.display_name,
            status = excluded.status,
            created_at = excluded.created_at`
        )
        .run(
          scope.workspace.workspaceId,
          scope.workspace.tenantId,
          scope.tenantKey,
          scope.workspace.workspaceKey,
          scope.workspace.displayName,
          scope.workspace.status,
          scope.workspace.createdAt
        );
      allocateOriginalWorkspaceNumber(database,scope.workspace,scope.workspace);database.exec("COMMIT");
      }catch(error){rollbackAfterFailure(database,error);}
    },
    async deleteWorkspaceAggregate(input) {
      database.exec("BEGIN IMMEDIATE");
      try {
        const current = database
          .prepare(
            `SELECT workspace_id
             FROM workspaces
             WHERE tenant_key = ? AND workspace_key = ? AND tenant_id = ? AND workspace_id = ?`
          )
          .get(
            input.tenantKey,
            input.workspaceKey,
            input.tenantId,
            input.workspaceId
          );
        if (!current) {
          database.exec("ROLLBACK");
          return null;
        }
        const counts=deleteWorkspaceAggregateRows(database,input);
        database
          .prepare(
            `INSERT INTO admin_audit_events (
              admin_audit_event_id, event_type, actor_admin_user_id,
              subject_admin_user_id, occurred_at, summary, details_json
            ) VALUES (?, ?, ?, ?, ?, ?, ?)`
          )
          .run(
            input.auditEvent.adminAuditEventId,
            input.auditEvent.eventType,
            input.auditEvent.actorAdminUserId,
            input.auditEvent.subjectAdminUserId,
            input.auditEvent.occurredAt,
            input.auditEvent.summary,
            JSON.stringify(input.auditEvent.details)
          );
        database.exec("COMMIT");
        return counts;
      } catch (error) {
        rollbackAfterFailure(database, error);
      }
    },
    async listWorkspaceActivityEventsByWorkspace(tenantId, workspaceId, eventTypes) {
      if (eventTypes?.length === 0) return [];
      const typeClause = eventTypes === undefined ? "" : ` AND event_type IN (${eventTypes.map(() => "?").join(",")})`;
      const rows = database
        .prepare(
          `SELECT activity_event_id, tenant_id, workspace_id, event_type, actor_id, subject_type, subject_id, occurred_at, summary, details_json
           FROM workspace_activity_events
           WHERE tenant_id = ? AND workspace_id = ?${typeClause}`
        )
        .all(tenantId, workspaceId, ...(eventTypes ?? [])) as Record<string, unknown>[];
      return rows
        .map(row => mapWorkspaceActivityEvent(row))
        .filter(Boolean) as WorkspaceActivityEvent[];
    },
    async saveSystemCheckReportImport(activityEvent, findExisting) {
      database.exec("BEGIN IMMEDIATE");
      try {
        const events = database.prepare(`
          SELECT * FROM workspace_activity_events
          WHERE tenant_id = ? AND workspace_id = ? AND event_type = 'system_check_report_saved'
        `).all(activityEvent.tenantId, activityEvent.workspaceId)
          .map(mapWorkspaceActivityEvent).filter((event): event is WorkspaceActivityEvent => event !== null);
        const existing = findExisting(events);
        if (!existing) {
          database.prepare(`INSERT INTO workspace_activity_events (
            activity_event_id, tenant_id, workspace_id, event_type, actor_id, subject_type, subject_id, occurred_at, summary, details_json
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
            activityEvent.activityEventId, activityEvent.tenantId, activityEvent.workspaceId,
            activityEvent.eventType, activityEvent.actorId, activityEvent.subjectType,
            activityEvent.subjectId, activityEvent.occurredAt, activityEvent.summary, JSON.stringify(activityEvent.details)
          );
        }
        database.exec("COMMIT");
        return existing;
      } catch (error) {
        return rollbackAfterFailure(database, error);
      }
    },
    async saveWorkspaceActivityEvent(activityEvent, authority) {
      const parent=activityResultParent(activityEvent);
      const write=()=>{
        writeWorkspaceActivityEvent(activityEvent);
        if(['source_package_created','source_package_replaced'].includes(activityEvent.eventType))refreshOriginalWorkspaceContentType(database,{source:mapSourcePackage,event:mapWorkspaceActivityEvent},activityEvent.tenantId,activityEvent.workspaceId);
      };
      if(!authority){withResultArtifactParent(database,parent,write);return;}
      withAssetWrite(()=>{
        guardOriginalWorkspaceWrite(database,{...activityEvent,authority});
        guardResultArtifactParent(database,parent);
        write();
      });
    },
    async deleteOriginalSystemCheckReportEvents({authority,activityEventIds}) {
      database.exec("BEGIN IMMEDIATE");
      try {
        guardOriginalWorkspaceWrite(database,{...authority,authority});
        const rows = database.prepare(`
          DELETE FROM workspace_activity_events
          WHERE tenant_id = ? AND workspace_id = ? AND event_type = 'system_check_report_saved'
            AND activity_event_id IN (SELECT value FROM json_each(?))
          RETURNING activity_event_id
        `).all(authority.tenantId,authority.workspaceId,JSON.stringify(activityEventIds));
        database.exec("COMMIT");
        return rows.map(row => String(row.activity_event_id));
      } catch (error) {
        return rollbackAfterFailure(database,error);
      }
    },
    async deleteWorkspaceActivityEventsByIds(activityEventIds) {
      if (activityEventIds.length === 0) {
        return 0;
      }
      const placeholders = activityEventIds.map(() => "?").join(", ");
      const result = database
        .prepare(
          `DELETE FROM workspace_activity_events WHERE activity_event_id IN (${placeholders})`
        )
        .run(...activityEventIds);
      return Number(result.changes);
    },
    async getSourcePackageById(sourcePackageId) {
      const row = database
        .prepare(
          `SELECT source_package_id, tenant_id, workspace_id, file_name, media_type, content_structure_json, source_document_text, status, uploaded_at
           FROM source_packages
           WHERE source_package_id = ?`
        )
        .get(sourcePackageId) as Record<string, unknown> | undefined;
      return mapSourcePackage(row);
    },
    async listSourcePackagesByWorkspace(tenantId, workspaceId) {
      const rows = database
        .prepare(
          `SELECT source_package_id, tenant_id, workspace_id, file_name, media_type, content_structure_json, source_document_text, status, uploaded_at
           FROM source_packages
           WHERE tenant_id = ? AND workspace_id = ?`
        )
        .all(tenantId, workspaceId) as Record<string, unknown>[];
      return rows.map(row => mapSourcePackage(row)).filter(Boolean) as SourcePackage[];
    },
    async saveSourcePackage(sourcePackage) {
      database.exec("BEGIN IMMEDIATE");try{
      database
        .prepare(
          `INSERT INTO source_packages (
            source_package_id, tenant_id, workspace_id, file_name, media_type, content_structure_json, source_document_text, status, uploaded_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(source_package_id) DO UPDATE SET
            tenant_id = excluded.tenant_id,
            workspace_id = excluded.workspace_id,
            file_name = excluded.file_name,
            media_type = excluded.media_type,
            content_structure_json = excluded.content_structure_json,
            source_document_text = excluded.source_document_text,
            status = excluded.status,
            uploaded_at = excluded.uploaded_at`
        )
        .run(
          sourcePackage.sourcePackageId,
          sourcePackage.tenantId,
          sourcePackage.workspaceId,
          sourcePackage.fileName,
          sourcePackage.mediaType,
          sourcePackage.contentStructure
            ? JSON.stringify(sourcePackage.contentStructure)
            : null,
          sourcePackage.sourceDocument,
          sourcePackage.status,
          sourcePackage.uploadedAt
        );
      refreshOriginalWorkspaceContentType(database, {source:mapSourcePackage,event:mapWorkspaceActivityEvent}, sourcePackage.tenantId, sourcePackage.workspaceId);
      database.exec("COMMIT");}catch(error){rollbackAfterFailure(database,error);}
    },
    async mutateSourcePackageImport(mutation, authority) {
      const { source, job } = mutation.attempt;
      database.exec("BEGIN IMMEDIATE");
      try {
        guardOriginalWorkspaceWrite(database,{...source,authority});
        const applied = (() => {
          const sourceScope = [source.tenantId, source.workspaceId, source.sourcePackageId] as const;
          const choice = mutation.kind === "complete" ? mutation.originalDependencyChoice : undefined;
          if (choice) {
            guardOriginalWorkspaceWrite(database,{...source,authority:choice.authority});
            if (!choice.initialPublication) {
              const active = mapContentRelease(database.prepare(`SELECT * FROM content_releases WHERE
              tenant_id = ? AND workspace_id = ? AND content_release_id = ? AND status = 'active'`)
              .get(source.tenantId,source.workspaceId,choice.activeContentReleaseId) as Record<string,unknown> | undefined);
              if (!active || !isOriginalDependencyChoiceRelease(active,choice)) return false;
            }
          }
          const current = mapSourcePackage(database.prepare(`SELECT * FROM source_packages WHERE tenant_id = ? AND workspace_id = ? AND source_package_id = ?`).get(...sourceScope) as Record<string, unknown> | undefined);
          if (!current) return false;
          const jobs = (database.prepare(`SELECT * FROM import_jobs WHERE tenant_id = ? AND workspace_id = ? AND source_package_id = ?`).all(...sourceScope) as Record<string, unknown>[])
            .map(row => mapImportJob(row)!);
          const eventTypes = sourcePackageImportActivityTypes.map(() => "?").join(", ");
          const importActivity = (database.prepare(`SELECT * FROM workspace_activity_events
             WHERE tenant_id = ? AND workspace_id = ? AND event_type IN (${eventTypes})`)
            .all(source.tenantId, source.workspaceId, ...sourcePackageImportActivityTypes) as Record<string, unknown>[])
            .map(row => mapWorkspaceActivityEvent(row)!);
          const importActivityIds = sourcePackageImportActivityIds(source.sourcePackageId, importActivity);
          const expectedDependency = mutation.kind === "complete" ? mutation.reservedDependencySource : undefined;
          const currentDependency = expectedDependency ? mapSourcePackage(database.prepare(`SELECT * FROM source_packages WHERE source_package_id = ?`)
              .get(expectedDependency.sourcePackageId) as Record<string, unknown> | undefined) : null;
          const prepared = prepareSourcePackageImportMutation(mutation, current, jobs, importActivityIds, currentDependency);
          if (!prepared) return false;

          const removeReservations = () => {
            for (const id of prepared.removeReservationIds) {
              database.prepare(`DELETE FROM import_jobs WHERE import_job_id = ?`).run(id);
            }
          };
          if (mutation.kind === "cancel") {
            removeReservations();
            return true;
          }

          if (mutation.kind === "complete" && mutation.dependencySnapshot && !expectedDependency) {
            const sourcePackages = (database.prepare(`SELECT * FROM source_packages WHERE tenant_id = ? AND workspace_id = ?`).all(source.tenantId, source.workspaceId) as Record<string, unknown>[])
              .map(row => mapSourcePackage(row)!);
            const activityEvents = (database.prepare(`SELECT * FROM workspace_activity_events WHERE tenant_id = ? AND workspace_id = ?`).all(source.tenantId, source.workspaceId) as Record<string, unknown>[])
              .map(row => mapWorkspaceActivityEvent(row)!);
            if (!matchesWorkspaceDependencyRevision({sourcePackages,activityEvents},mutation)) return false;
            if (choice?.initialPublication && !applyWorkspacePublication(choice.initialPublication,mutation.updatedSource,mutation.activityEvents)) return false;
            const snapshot = mutation.dependencySnapshot;
            database.prepare(`INSERT INTO source_packages (source_package_id, tenant_id, workspace_id, file_name, media_type, content_structure_json, source_document_text, status, uploaded_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(snapshot.sourcePackageId, snapshot.tenantId, snapshot.workspaceId, snapshot.fileName, snapshot.mediaType,
              snapshot.contentStructure ? JSON.stringify(snapshot.contentStructure) : null,
              snapshot.sourceDocument, snapshot.status, snapshot.uploadedAt);
          }

          if (expectedDependency && mutation.kind === "complete" && mutation.dependencySnapshot) {
            const snapshot = mutation.dependencySnapshot;
            database.prepare(`UPDATE source_packages SET content_structure_json = ?, status = ?
              WHERE source_package_id = ?`).run(snapshot.contentStructure ? JSON.stringify(snapshot.contentStructure) : null,
              snapshot.status, snapshot.sourcePackageId);
          }
          removeReservations();
          const importJob = mutation.kind === "reserve" ? job : mutation.importJob;
          if (jobs.some(candidate => candidate.importJobId === job.importJobId)) {
            database.prepare(`UPDATE import_jobs SET source_package_id = ?, status = ?,
              finished_at = ?, diagnostics_json = ? WHERE import_job_id = ?`).run(importJob.sourcePackageId, importJob.status, importJob.finishedAt,
              JSON.stringify(importJob.diagnostics), importJob.importJobId);
          } else {
            database.prepare(`INSERT INTO import_jobs (import_job_id, tenant_id, workspace_id, source_package_id, status, created_at, finished_at, diagnostics_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).run(importJob.importJobId, importJob.tenantId, importJob.workspaceId, importJob.sourcePackageId,
            importJob.status, importJob.createdAt, importJob.finishedAt, JSON.stringify(importJob.diagnostics));
          }
          if (mutation.kind === "reserve") return true;

          const updated = mutation.updatedSource;
          database.prepare(`UPDATE source_packages SET file_name = ?, media_type = ?, content_structure_json = ?,
            source_document_text = ?, status = ? WHERE source_package_id = ?`).run(updated.fileName, updated.mediaType, updated.contentStructure ? JSON.stringify(updated.contentStructure) : null,
            updated.sourceDocument, updated.status, updated.sourcePackageId);
          const release = mutation.contentRelease;
          if (release) {
            database.prepare(`INSERT INTO content_releases (content_release_id, tenant_id, workspace_id, import_job_id, release_label, runtime_snapshot_json, status, created_at, activated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(release.contentReleaseId, release.tenantId, release.workspaceId, release.importJobId, release.releaseLabel,
              JSON.stringify(release.runtimeSnapshot), release.status, release.createdAt, release.activatedAt);
          }
          for (const event of mutation.activityEvents) {
            database.prepare(`INSERT INTO workspace_activity_events (activity_event_id, tenant_id, workspace_id, event_type, actor_id, subject_type, subject_id, occurred_at, summary, details_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(event.activityEventId, event.tenantId, event.workspaceId, event.eventType, event.actorId, event.subjectType,
              event.subjectId, event.occurredAt, event.summary, JSON.stringify(event.details));
          }
          refreshOriginalWorkspaceContentType(database,
            { source: mapSourcePackage, event: mapWorkspaceActivityEvent }, source.tenantId, source.workspaceId);
          return true;
        })();
        if(applied)guardOriginalWorkspaceWrite(database,{...source,authority});
        database.exec(applied ? "COMMIT" : "ROLLBACK");
        return applied;
      } catch (error) {
        return rollbackAfterFailure(database, error);
      }
    },
    reserveSourcePackageAssembly: input => reserveSourcePackageWithActivity(input, 'source_package_assembled',input.authority),
    async publishWorkspaceFiles(input, authority) {
      const publication=structuredClone(input);
      database.exec("BEGIN IMMEDIATE");
      try {
        guardOriginalWorkspaceWrite(database,{...publication.sourcePackage,authority});
        const applied=applyWorkspacePublication(publication);
        if(applied)guardOriginalWorkspaceWrite(database,{...publication.sourcePackage,authority});
        database.exec(applied?"COMMIT":"ROLLBACK");
        return applied;
      }catch(error){database.exec("ROLLBACK");throw error;}
    },
    async acquireOriginalWorkspaceFileMutation({authority,id}) {
      database.exec('BEGIN IMMEDIATE');
      try{
        guardOriginalWorkspaceWrite(database,{...authority,authority});
        const at=Date.parse(authority.now());
        const previous=database.prepare("SELECT original_file_mutation_id AS id, original_file_mutation_expires_at AS expiry FROM workspaces WHERE tenant_id=? AND workspace_id=?")
          .get(authority.tenantId,authority.workspaceId);
        const result=database.prepare(`UPDATE workspaces SET original_file_mutation_id=?, original_file_mutation_expires_at=?
          WHERE tenant_id=? AND workspace_id=? AND (original_file_mutation_id IS NULL OR original_file_mutation_expires_at<=?)`)
          .run(id,at+originalWorkspaceFileMutationLifetimeMs,authority.tenantId,authority.workspaceId,at);
        if(Number(result.changes)===1 && typeof previous?.id==='string'){
          const {tenantId,workspaceId}=authority;
          const jobs=database.prepare("SELECT * FROM import_jobs WHERE tenant_id=? AND workspace_id=? AND status='running'")
            .all(tenantId,workspaceId).map(row=>mapImportJob(row)!);
          for(const job of reclaimOriginalFileImportReservations(jobs,authority,{id:previous.id,expiresAt:Number(previous.expiry)},at)){
            database.prepare("UPDATE import_jobs SET status=?, finished_at=?, diagnostics_json=? WHERE import_job_id=? AND tenant_id=? AND workspace_id=?")
              .run(job.status,job.finishedAt,JSON.stringify(job.diagnostics),job.importJobId,tenantId,workspaceId);
          }
        }
        database.exec('COMMIT');
        return Number(result.changes)===1;
      }catch(error){rollbackAfterFailure(database,error);}
    },
    async releaseOriginalWorkspaceFileMutation({tenantId,workspaceId,id,now=()=>new Date().toISOString()}) {
      withAssetWrite(()=>{
        database.prepare(`UPDATE workspaces SET original_file_mutation_id=NULL, original_file_mutation_expires_at=NULL
          WHERE tenant_id=? AND workspace_id=? AND original_file_mutation_id=? AND original_file_mutation_expires_at>?`)
          .run(tenantId,workspaceId,id,Date.parse(now()));
      });
    },
    reserveWorkspaceFileUpload: input => reserveSourcePackageWithActivity({assembledSourcePackage:input.sourcePackage,
      assemblyActivityEvent:input.createdActivityEvent,
      expectedWorkspaceSourcePackageReferenceRevision:input.expectedWorkspaceSourcePackageReferenceRevision}, 'source_package_created', input.authority),
    async reserveSourcePackageReplacement(input) {
      const { replacementSourcePackage, replacementActivityEvent } = input;
      database.exec("BEGIN IMMEDIATE");
      try {
        guardOriginalWorkspaceWrite(database, {...replacementSourcePackage, authority: input.authority});
        const replacedSourcePackage = database
          .prepare(
            `SELECT source_package_id
             FROM source_packages
             WHERE source_package_id = ? AND tenant_id = ? AND workspace_id = ?`
          )
          .get(
            input.replacedSourcePackageId,
            replacementSourcePackage.tenantId,
            replacementSourcePackage.workspaceId
          ) as Record<string, unknown> | undefined;
        const sourcePackages = (
          database
            .prepare(
              `SELECT source_package_id, tenant_id, workspace_id, file_name, media_type, content_structure_json, source_document_text, status, uploaded_at
               FROM source_packages
               WHERE tenant_id = ? AND workspace_id = ?`
            )
            .all(
              replacementSourcePackage.tenantId,
              replacementSourcePackage.workspaceId
            ) as Record<string, unknown>[]
        )
          .map(row => mapSourcePackage(row))
          .filter(Boolean) as SourcePackage[];
        const activityEvents = (
          database
            .prepare(
              `SELECT activity_event_id, tenant_id, workspace_id, event_type, actor_id,
                      subject_type, subject_id, occurred_at, summary, details_json
               FROM workspace_activity_events
               WHERE tenant_id = ? AND workspace_id = ?`
            )
            .all(
              replacementSourcePackage.tenantId,
              replacementSourcePackage.workspaceId
            ) as Record<string, unknown>[]
        )
          .map(row => mapWorkspaceActivityEvent(row))
          .filter(Boolean) as WorkspaceActivityEvent[];
        if (
          !replacedSourcePackage ||
          replacementActivityEvent.tenantId !== replacementSourcePackage.tenantId ||
          replacementActivityEvent.workspaceId !== replacementSourcePackage.workspaceId ||
          replacementActivityEvent.subjectId !== input.replacedSourcePackageId ||
          createWorkspaceSourcePackageReferenceRevision({
            sourcePackages,
            activityEvents
          }) !== input.expectedWorkspaceSourcePackageReferenceRevision ||
          hasActiveSourcePackageReplacement({
            sourcePackageId: input.replacedSourcePackageId,
            sourcePackages,
            activityEvents
          })
        ) {
          database.exec("ROLLBACK");
          return false;
        }
        database
          .prepare(
            `INSERT INTO source_packages (
              source_package_id, tenant_id, workspace_id, file_name, media_type, content_structure_json, source_document_text, status, uploaded_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(
            replacementSourcePackage.sourcePackageId,
            replacementSourcePackage.tenantId,
            replacementSourcePackage.workspaceId,
            replacementSourcePackage.fileName,
            replacementSourcePackage.mediaType,
            replacementSourcePackage.contentStructure
              ? JSON.stringify(replacementSourcePackage.contentStructure)
              : null,
            replacementSourcePackage.sourceDocument,
            replacementSourcePackage.status,
            replacementSourcePackage.uploadedAt
          );
        database
          .prepare(
            `INSERT INTO workspace_activity_events (
              activity_event_id, tenant_id, workspace_id, event_type, actor_id, subject_type, subject_id, occurred_at, summary, details_json
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(
            replacementActivityEvent.activityEventId,
            replacementActivityEvent.tenantId,
            replacementActivityEvent.workspaceId,
            replacementActivityEvent.eventType,
            replacementActivityEvent.actorId,
            replacementActivityEvent.subjectType,
            replacementActivityEvent.subjectId,
            replacementActivityEvent.occurredAt,
            replacementActivityEvent.summary,
            JSON.stringify(replacementActivityEvent.details)
          );
        refreshOriginalWorkspaceContentType(database, {source:mapSourcePackage,event:mapWorkspaceActivityEvent}, replacementSourcePackage.tenantId, replacementSourcePackage.workspaceId);
        database.exec("COMMIT");
        return true;
      } catch (error) {
        rollbackAfterFailure(database, error);
      }
    },
    async deleteSourcePackageAggregate(input) {
      const retain = isRetainedWorkspaceRemoval(input);
      database.exec("BEGIN IMMEDIATE");
      try {
        guardOriginalWorkspaceWrite(database, input);
        const sourcePackage = database
          .prepare(
            `SELECT source_package_id
             FROM source_packages
             WHERE source_package_id = ? AND tenant_id = ? AND workspace_id = ?`
          )
          .get(
            input.sourcePackageId,
            input.tenantId,
            input.workspaceId
          ) as Record<string, unknown> | undefined;
        if (!sourcePackage) {
          database.exec("ROLLBACK");
          return false;
        }
        const importJobs = database
          .prepare(
            `SELECT import_job_id, status
             FROM import_jobs
             WHERE tenant_id = ? AND workspace_id = ? AND source_package_id = ?`
          )
          .all(
            input.tenantId,
            input.workspaceId,
            input.sourcePackageId
          ) as Record<string, unknown>[];
        const importJobIds = importJobs.map(row => String(row.import_job_id));
        const contentReleases = importJobIds.length
          ? (database
              .prepare(
                `SELECT content_release_id, status
                 FROM content_releases
                 WHERE tenant_id = ? AND workspace_id = ?
                   AND import_job_id IN (${importJobIds.map(() => "?").join(", ")})`
              )
              .all(
                input.tenantId,
                input.workspaceId,
                ...importJobIds
              ) as Record<string, unknown>[])
          : [];
        const contentReleaseIds = contentReleases.map(row =>
          String(row.content_release_id)
        );
        const idsMatch = (actual: string[], expected: string[]): boolean =>
          JSON.stringify([...actual].sort()) === JSON.stringify([...expected].sort());
        const workspaceSourcePackages = (
          database
            .prepare(
              `SELECT source_package_id, tenant_id, workspace_id, file_name, media_type, content_structure_json, source_document_text, status, uploaded_at
               FROM source_packages
               WHERE tenant_id = ? AND workspace_id = ?`
            )
            .all(input.tenantId, input.workspaceId) as Record<string, unknown>[]
        )
          .map(row => mapSourcePackage(row))
          .filter(Boolean) as SourcePackage[];
        const workspaceActivityEvents = (
          database
            .prepare(
              `SELECT activity_event_id, tenant_id, workspace_id, event_type, actor_id,
                      subject_type, subject_id, occurred_at, summary, details_json
               FROM workspace_activity_events
               WHERE tenant_id = ? AND workspace_id = ?`
            )
            .all(input.tenantId, input.workspaceId) as Record<string, unknown>[]
        )
          .map(row => mapWorkspaceActivityEvent(row))
          .filter(Boolean) as WorkspaceActivityEvent[];
        const workspaceSourcePackageReferenceRevision =
          createWorkspaceSourcePackageReferenceRevision({
            sourcePackages: workspaceSourcePackages,
            activityEvents: workspaceActivityEvents
          });
        const referenceCount = contentReleaseIds.length
          ? Number(
              (
                database
                  .prepare(
                    `SELECT
                       (SELECT COUNT(*) FROM participant_sessions
                        WHERE content_release_id IN (${contentReleaseIds
                          .map(() => "?")
                          .join(", ")})) +
                       (SELECT COUNT(*) FROM test_runs
                        WHERE content_release_id IN (${contentReleaseIds
                          .map(() => "?")
                          .join(", ")})) AS reference_count`
                  )
                  .get(...contentReleaseIds, ...contentReleaseIds) as Record<
                  string,
                  unknown
                >
              ).reference_count
            )
          : 0;
        const isBlocked =
          importJobs.some(row => row.status === "queued" || row.status === "running") ||
          contentReleases.some(row => row.status === "active") ||
          referenceCount > 0;
        if (
          isBlocked ||
          !idsMatch(importJobIds, input.expectedImportJobIds) ||
          !idsMatch(contentReleaseIds, input.expectedContentReleaseIds) ||
          workspaceSourcePackageReferenceRevision !==
            input.expectedWorkspaceSourcePackageReferenceRevision
        ) {
          database.exec("ROLLBACK");
          return false;
        }

        for (const contentReleaseId of contentReleaseIds) {
          database
            .prepare(`DELETE FROM content_releases WHERE content_release_id = ?`)
            .run(contentReleaseId);
        }
        for (const importJobId of importJobIds) {
          database.prepare(`DELETE FROM import_jobs WHERE import_job_id = ?`).run(
            importJobId
          );
        }
        const deletion = retain ? null : database
          .prepare(
            `DELETE FROM source_packages
             WHERE source_package_id = ? AND tenant_id = ? AND workspace_id = ?`
          )
          .run(input.sourcePackageId, input.tenantId, input.workspaceId);
        const deletedSource = workspaceSourcePackages.find(source => source.sourcePackageId === input.sourcePackageId);
        const legacy = recordOriginalStudyMonitorLegacyDeletion(deletedSource, {
          sourcePackages: workspaceSourcePackages, activityEvents: workspaceActivityEvents
        }, input.deletionActivityEvent, deletedSource?.fileName.startsWith('Testtakers/')
          ? readOriginalMonitorEntries(database, input) : []);
        for (const {loginKey, membership} of legacy.retained) {
          database.prepare('UPDATE participant_roster_entries SET original_study_monitor_membership_json=? WHERE tenant_id=? AND workspace_id=? AND login_key=?')
            .run(JSON.stringify(membership), input.tenantId, input.workspaceId, loginKey);
        }
        const activity = legacy.event;
        if (activity) {
          database.prepare(`INSERT INTO workspace_activity_events (
            activity_event_id, tenant_id, workspace_id, event_type, actor_id,
            subject_type, subject_id, occurred_at, summary, details_json
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
            .run(activity.activityEventId, activity.tenantId, activity.workspaceId, activity.eventType,
              activity.actorId, activity.subjectType, activity.subjectId, activity.occurredAt,
              activity.summary, JSON.stringify(activity.details));
        }
        refreshOriginalWorkspaceContentType(database, {source:mapSourcePackage,event:mapWorkspaceActivityEvent}, input.tenantId, input.workspaceId);
        database.exec("COMMIT");
        return deletion === null || Number(deletion.changes) === 1;
      } catch (error) {
        rollbackAfterFailure(database, error);
      }
    },
    async getImportJobById(importJobId) {
      const row = database
        .prepare(
          `SELECT import_job_id, tenant_id, workspace_id, source_package_id, status, created_at, finished_at, diagnostics_json
           FROM import_jobs
           WHERE import_job_id = ?`
        )
        .get(importJobId) as Record<string, unknown> | undefined;
      return mapImportJob(row);
    },
    async listImportJobsByWorkspace(tenantId, workspaceId) {
      const rows = database
        .prepare(
          `SELECT import_job_id, tenant_id, workspace_id, source_package_id, status, created_at, finished_at, diagnostics_json
           FROM import_jobs
           WHERE tenant_id = ? AND workspace_id = ?`
        )
        .all(tenantId, workspaceId) as Record<string, unknown>[];
      return rows.map(row => mapImportJob(row)).filter(Boolean) as ImportJob[];
    },
    async saveImportJob(importJob) {
      database
        .prepare(
          `INSERT INTO import_jobs (
            import_job_id, tenant_id, workspace_id, source_package_id, status, created_at, finished_at, diagnostics_json
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(import_job_id) DO UPDATE SET
            tenant_id = excluded.tenant_id,
            workspace_id = excluded.workspace_id,
            source_package_id = excluded.source_package_id,
            status = excluded.status,
            created_at = excluded.created_at,
            finished_at = excluded.finished_at,
            diagnostics_json = excluded.diagnostics_json`
        )
        .run(
          importJob.importJobId,
          importJob.tenantId,
          importJob.workspaceId,
          importJob.sourcePackageId,
          importJob.status,
          importJob.createdAt,
          importJob.finishedAt,
          JSON.stringify(importJob.diagnostics)
        );
    },
    async getContentReleaseById(contentReleaseId) {
      const row = database
        .prepare(
          `SELECT content_release_id, tenant_id, workspace_id, import_job_id, release_label, runtime_snapshot_json, status, created_at, activated_at
           FROM content_releases
           WHERE content_release_id = ?`
        )
        .get(contentReleaseId) as Record<string, unknown> | undefined;
      return mapContentRelease(row);
    },
    async listContentReleasesByWorkspace(tenantId, workspaceId) {
      const rows = database
        .prepare(
          `SELECT content_release_id, tenant_id, workspace_id, import_job_id, release_label, runtime_snapshot_json, status, created_at, activated_at
           FROM content_releases
           WHERE tenant_id = ? AND workspace_id = ?`
        )
        .all(tenantId, workspaceId) as Record<string, unknown>[];
      return rows
        .map(row => mapContentRelease(row))
        .filter(Boolean) as ContentRelease[];
    },
    async getContentReleaseActivationRevision(tenantId,workspaceId) {
      return createContentReleaseActivationRevision(readActivationState(tenantId,workspaceId));
    },
    async commitContentReleaseActivation(input, authority) {
      database.exec("BEGIN IMMEDIATE");
      try{
        guardOriginalWorkspaceWrite(database,{...input,authority});
        const workspace=database.prepare("SELECT workspace_id FROM workspaces WHERE tenant_id=? AND workspace_id=?").get(input.tenantId,input.workspaceId);
        const occupied=database.prepare("SELECT activity_event_id FROM workspace_activity_events WHERE activity_event_id=?").get(input.activityEvent.activityEventId);
        const prepared=prepareContentReleaseActivation(input,{...readActivationState(input.tenantId,input.workspaceId),workspaceExists:!!workspace,eventIdAvailable:!occupied});
        if(!prepared){database.exec("ROLLBACK");return false;}
        for(const release of prepared.contentReleases)database.prepare("UPDATE content_releases SET status=?,activated_at=? WHERE content_release_id=?").run(release.status,release.activatedAt,release.contentReleaseId);
        const event=prepared.activityEvent;
        database.prepare("INSERT INTO workspace_activity_events (activity_event_id,tenant_id,workspace_id,event_type,actor_id,subject_type,subject_id,occurred_at,summary,details_json) VALUES (?,?,?,?,?,?,?,?,?,?)").run(event.activityEventId,event.tenantId,event.workspaceId,event.eventType,event.actorId,event.subjectType,event.subjectId,event.occurredAt,event.summary,JSON.stringify(event.details));
        guardOriginalWorkspaceWrite(database,{...input,authority});
        database.exec("COMMIT");return true;
      }catch(error){return rollbackAfterFailure(database,error);}
    },
    async saveContentRelease(contentRelease) {
      database
        .prepare(
          `INSERT INTO content_releases (
            content_release_id, tenant_id, workspace_id, import_job_id, release_label, runtime_snapshot_json, status, created_at, activated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(content_release_id) DO UPDATE SET
            tenant_id = excluded.tenant_id,
            workspace_id = excluded.workspace_id,
            import_job_id = excluded.import_job_id,
            release_label = excluded.release_label,
            runtime_snapshot_json = excluded.runtime_snapshot_json,
            status = excluded.status,
            created_at = excluded.created_at,
            activated_at = excluded.activated_at`
        )
        .run(
          contentRelease.contentReleaseId,
          contentRelease.tenantId,
          contentRelease.workspaceId,
          contentRelease.importJobId,
          contentRelease.releaseLabel,
          JSON.stringify(contentRelease.runtimeSnapshot),
          contentRelease.status,
          contentRelease.createdAt,
          contentRelease.activatedAt
        );
    },
    async getParticipantSessionById(participantSessionId) {
      const row = database
        .prepare(
          `SELECT participant_session_id, tenant_id, workspace_id, content_release_id, login_key, group_key, participant_code, execution_mode, status, valid_until, created_at, original_login_key, original_name_suffix, original_operational_mode
           FROM participant_sessions
           WHERE participant_session_id = ?`
        )
        .get(participantSessionId) as Record<string, unknown> | undefined;
      return mapParticipantSession(row);
    },
    async getParticipantAccessCredential(participantSessionId) {
      const row = database.prepare("SELECT token_hash, updated_at FROM participant_access_credentials WHERE participant_session_id = ?")
        .get(participantSessionId) as Record<string, unknown> | undefined;
      return row ? {
        participantSessionId, tokenHash: row.token_hash === null ? null : String(row.token_hash), updatedAt: String(row.updated_at)
      } : null;
    },
    async saveParticipantAccessCredential(credential) {
      database.prepare(`INSERT INTO participant_access_credentials (participant_session_id, token_hash, updated_at)
        VALUES (?, ?, ?) ON CONFLICT(participant_session_id) DO UPDATE SET token_hash = excluded.token_hash, updated_at = excluded.updated_at`)
        .run(credential.participantSessionId, credential.tokenHash, credential.updatedAt);
    },
    async revokeParticipantAccessCredential(input) {
      if (input.expectedTokenHash !== null) {
        return Number(database.prepare(`UPDATE participant_access_credentials SET token_hash = NULL, updated_at = ?
          WHERE participant_session_id = ? AND token_hash = ?`)
          .run(input.updatedAt, input.participantSessionId, input.expectedTokenHash).changes) > 0;
      }
      const result = database.prepare(`INSERT INTO participant_access_credentials (participant_session_id, token_hash, updated_at)
        VALUES (?, NULL, ?) ON CONFLICT(participant_session_id) DO UPDATE SET token_hash = NULL, updated_at = excluded.updated_at
        WHERE participant_access_credentials.token_hash IS ?`)
        .run(input.participantSessionId, input.updatedAt, input.expectedTokenHash);
      return Number(result.changes) > 0;
    },
    async listParticipantSessionsByWorkspace(tenantId, workspaceId) {
      const rows = database
        .prepare(
          `SELECT participant_session_id, tenant_id, workspace_id, content_release_id, login_key, group_key, participant_code, execution_mode, status, valid_until, created_at, original_login_key, original_name_suffix, original_operational_mode
           FROM participant_sessions
           WHERE tenant_id = ? AND workspace_id = ?`
        )
        .all(tenantId, workspaceId) as Record<string, unknown>[];
      return rows
        .map(row => mapParticipantSession(row))
        .filter(Boolean) as ParticipantSession[];
    },
    async getOrCreateOriginalSessionToken(input) {
      const candidate = prepareOriginalSessionToken(input);
      return withAssetWrite(() => getOrCreateOriginalSessionToken(candidate));
    },
    async findOriginalSessionTokenByHash(tokenHash) {
      if (!/^[a-f0-9]{64}$/.test(tokenHash)) return null;
      const row = database.prepare('SELECT * FROM original_session_tokens WHERE token_hash=?').get(tokenHash);
      return row ? mapOriginalSessionToken(row) : null;
    },
    async findParticipantSessionByAccessTokenHash(tokenHash) {
      if (!/^[a-f0-9]{64}$/.test(tokenHash)) return null;
      const rows = database.prepare('SELECT participant_session_id FROM participant_access_credentials WHERE token_hash=? LIMIT 2').all(tokenHash);
      if (rows.length !== 1) return null;
      return mapParticipantSession(database.prepare('SELECT * FROM participant_sessions WHERE participant_session_id=?').get(String(rows[0]!.participant_session_id)));
    },
    async getOrCreateOriginalParticipantGroup(input) {
      const candidate = prepareOriginalParticipantGroup(input);
      return withAssetWrite(() => getOrCreateOriginalParticipantGroup(candidate));
    },
    async listOriginalParticipantGroupsByWorkspace(tenantId, workspaceId) {
      return database.prepare("SELECT * FROM original_participant_groups WHERE tenant_id = ? AND workspace_id = ? ORDER BY group_key").all(tenantId, workspaceId).map(mapOriginalParticipantGroup);
    },
    async bindOriginalLoginGroup(input) {
      return withAssetWrite(() => bindOriginalLoginGroup(input));
    },
    async listOriginalLoginBindingsByWorkspace(tenantId,workspaceId) {
      return database.prepare("SELECT * FROM original_login_bindings WHERE tenant_id=? AND workspace_id=? ORDER BY login_key").all(tenantId,workspaceId).map(mapOriginalLoginBinding);
    },
    async ensureOriginalPersonCredential(input) {
      return withAssetWrite(() => ensureOriginalPersonCredential(input));
    },
    async listOriginalPersonTestIdentities(scope){return database.prepare("SELECT test_run_id,participant_session_id,tenant_id,workspace_id,content_release_id,booklet_key,booklet_assignment_key,locked,json_extract(original_result_state_json,'$.bookletName') AS booklet_name,json_extract(original_result_state_json,'$.bookletLabel') AS booklet_label FROM test_runs WHERE participant_session_id=? AND tenant_id=? AND workspace_id=?").all(scope.participantSessionId,scope.tenantId,scope.workspaceId).map(row=>projectOriginalPersonTestIdentity({testRunId:String(row.test_run_id),participantSessionId:String(row.participant_session_id),tenantId:String(row.tenant_id),workspaceId:String(row.workspace_id),contentReleaseId:String(row.content_release_id),bookletKey:String(row.booklet_key),bookletAssignmentKey:row.booklet_assignment_key==null?undefined:String(row.booklet_assignment_key),locked:row.locked===1,originalResultState:{bookletName:typeof row.booklet_name==='string'?row.booklet_name:undefined,bookletLabel:typeof row.booklet_label==='string'?row.booklet_label:undefined}}));},
    async getOriginalPersonNumber(input){
      const row=database.prepare('SELECT n.* FROM original_person_numbers n JOIN participant_sessions p ON p.participant_session_id=n.participant_session_id AND p.tenant_id=n.tenant_id AND p.workspace_id=n.workspace_id AND p.original_login_key=n.original_login_key AND p.original_name_suffix=n.original_name_suffix WHERE n.participant_session_id=? AND n.tenant_id=? AND n.workspace_id=? AND n.original_login_key=? AND n.original_name_suffix=?').get(input.participantSessionId,input.tenantId,input.workspaceId,input.originalLoginKey,input.originalNameSuffix);
      if(!row)return null;
      const record={participantSessionId:String(row.participant_session_id),tenantId:String(row.tenant_id),workspaceId:String(row.workspace_id),originalLoginKey:String(row.original_login_key),originalNameSuffix:String(row.original_name_suffix),personNumber:String(row.person_number)};
      return selectOriginalPersonNumber(input,record,record);
    },
    async resolveOriginalParticipantSession(candidate,validate) {
      return withAssetWrite(() => resolveOriginalParticipantSession(candidate, validate));
    },
    async updateParticipantSessionValidity(input, authority) {
      const write=()=>database.prepare('UPDATE participant_sessions SET valid_until=? WHERE participant_session_id=? AND tenant_id=? AND workspace_id=?').run(input.validUntil, input.participantSessionId, input.tenantId, input.workspaceId);
      if(!authority){write();return;}
      withAssetWrite(()=>{
        guardOriginalWorkspaceWrite(database,{...input,authority});
        write();
      });
    },
    async saveParticipantSession(participantSession) {
      let previous=mapParticipantSession(database.prepare("SELECT * FROM participant_sessions WHERE participant_session_id=?").get(participantSession.participantSessionId));
      if (previous?.originalLoginKey === undefined && participantSession.originalLoginKey === undefined) participantSession=prepareOriginalParticipantSession(participantSession,previous,null);
      const originalLoginKey=previous?.originalLoginKey ?? participantSession.originalLoginKey, native=originalLoginKey!==undefined;
      if (native) database.exec("BEGIN IMMEDIATE");
      try {
        if (native) {
          previous=mapParticipantSession(database.prepare("SELECT * FROM participant_sessions WHERE participant_session_id=?").get(participantSession.participantSessionId));
          const parent=database.prepare("SELECT workspace_id FROM workspaces WHERE tenant_id=? AND workspace_id=?").get(participantSession.tenantId,participantSession.workspaceId);
          const binding=database.prepare("SELECT * FROM original_login_bindings WHERE tenant_id=? AND workspace_id=? AND login_key=?").get(participantSession.tenantId,participantSession.workspaceId,originalLoginKey!);
          participantSession=prepareOriginalParticipantSession(participantSession,previous,binding?mapOriginalLoginBinding(binding):undefined);
          if (!parent) throw new TypeError('Native person requires its current scoped login binding.');
          const people=database.prepare("SELECT * FROM participant_sessions WHERE tenant_id=? AND workspace_id=? AND original_login_key=?").all(participantSession.tenantId,participantSession.workspaceId,originalLoginKey!).map(mapParticipantSession).filter((person):person is ParticipantSession=>person!==null);
          assertOriginalPersonUnique(participantSession,people);
        }
        database
        .prepare(
          `INSERT INTO participant_sessions (
            participant_session_id, tenant_id, workspace_id, content_release_id, login_key, group_key, participant_code, execution_mode, status, valid_until, created_at, original_login_key, original_name_suffix, original_operational_mode
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(participant_session_id) DO UPDATE SET
            tenant_id = excluded.tenant_id,
            workspace_id = excluded.workspace_id,
            content_release_id = excluded.content_release_id,
            login_key = excluded.login_key,
            group_key = excluded.group_key,
            participant_code = excluded.participant_code,
            execution_mode = excluded.execution_mode,
            status = excluded.status,
            valid_until = excluded.valid_until,
            created_at = excluded.created_at,
            original_login_key = excluded.original_login_key,
            original_name_suffix = excluded.original_name_suffix, original_operational_mode = excluded.original_operational_mode`
        )
        .run(
          participantSession.participantSessionId,
          participantSession.tenantId,
          participantSession.workspaceId,
          participantSession.contentReleaseId,
          participantSession.loginKey,
          participantSession.groupKey,
          participantSession.participantCode ?? null,
          participantSession.executionMode ?? null,
          participantSession.status,
          participantSession.validUntil ?? null,
          participantSession.createdAt,
          participantSession.originalLoginKey ?? null,
          participantSession.originalNameSuffix ?? null,
          participantSession.originalOperationalMode ?? null
        );
        if (native) database.exec("COMMIT");
      } catch (error) { if (native) return rollbackAfterFailure(database,error); throw error; }
    },
    async listParticipantRosterEntriesByWorkspace(tenantId, workspaceId) {
      const rows = database
        .prepare(
          `SELECT participant_roster_entry_id, tenant_id, workspace_id, login_key, execution_mode, group_key, group_label, booklet_key, booklet_keys_json, booklet_state_presets_json, booklet_assignments_json, display_name, password_hash, valid_from, valid_to, valid_for_minutes, custom_texts_json, view_settings_json, asset_assignments_json, original_asset_assignment_layers_json, imported_at, original_login_identity, original_study_monitor_membership_json
           FROM participant_roster_entries
           WHERE tenant_id = ? AND workspace_id = ?`
        )
        .all(tenantId, workspaceId) as Record<string, unknown>[];
      return rows
        .map(row => mapParticipantRosterEntry(row))
        .filter(Boolean) as ParticipantRosterEntry[];
    },
    async listOperationalLoginMigrationCandidatesByWorkspace(
      tenantId,
      workspaceId
    ) {
      const row = database
        .prepare(
          `SELECT candidates_json
           FROM operational_login_migration_candidates
           WHERE tenant_id = ? AND workspace_id = ?`
        )
        .get(tenantId, workspaceId) as
        | { candidates_json?: unknown }
        | undefined;
      if (row?.candidates_json == null) {
        return [];
      }
      try {
        const candidates = JSON.parse(String(row.candidates_json)) as unknown;
        return Array.isArray(candidates)
          ? (candidates as OperationalLoginMigrationCandidate[])
          : [];
      } catch {
        return [];
      }
    },
    async replaceOperationalLoginMigrationCandidatesByWorkspace(
      tenantId,
      workspaceId,
      candidates,
      nativeLogins = [],
      expectedPhysicalRosterRevision,
      preserveExistingNativeLogins = false,
      authority
    ) {
      const privateLogins = prepareOriginalOperationalLogins(candidates, nativeLogins);
      return withAssetWrite(()=>{
        guardOriginalWorkspaceWrite(database,{tenantId,workspaceId,authority});
        if(privateLogins.length && !database.prepare('SELECT workspace_id FROM workspaces WHERE tenant_id=? AND workspace_id=?').get(tenantId,workspaceId))throw new Error('Native operational workspace no longer exists.');
        if (expectedPhysicalRosterRevision !== undefined &&
            readPhysicalRosterRevision(database, {source:mapSourcePackage,event:mapWorkspaceActivityEvent}, tenantId, workspaceId) !== expectedPhysicalRosterRevision) return false;
        const assets=assetNames();
        for(const candidate of candidates)validateApplicationAssetReferences(candidate.assetAssignments,assets,candidate.originalAssetAssignmentLayers);
      const result = database
        .prepare(
          `INSERT INTO operational_login_migration_candidates (
            tenant_id, workspace_id, candidates_json, updated_at, native_logins_json
          ) VALUES (?, ?, ?, ?, ?)
          ON CONFLICT(tenant_id, workspace_id) DO UPDATE SET
            candidates_json = excluded.candidates_json,
            updated_at = excluded.updated_at, native_logins_json = excluded.native_logins_json
          WHERE NOT ? OR operational_login_migration_candidates.native_logins_json = '[]'`
        )
        .run(tenantId, workspaceId, JSON.stringify(candidates), new Date().toISOString(), JSON.stringify(privateLogins), Number(preserveExistingNativeLogins));
      if (!result.changes) return true;
      for(const login of privateLogins){
        database.prepare('UPDATE participant_sessions SET execution_mode=NULL,original_operational_mode=? WHERE tenant_id=? AND workspace_id=? AND original_login_key=?').run(login.loginMode,tenantId,workspaceId,login.loginKey);
        database.prepare('UPDATE test_runs SET execution_mode=NULL WHERE participant_session_id IN (SELECT participant_session_id FROM participant_sessions WHERE tenant_id=? AND workspace_id=? AND original_login_key=?) AND execution_mode IS NOT NULL').run(tenantId,workspaceId,login.loginKey);
      }
        return true;
      });
    },
    async listOriginalOperationalLoginsByWorkspace(tenantId, workspaceId) {
      const row = database.prepare('SELECT native_logins_json FROM operational_login_migration_candidates WHERE tenant_id=? AND workspace_id=?').get(tenantId,workspaceId) as {native_logins_json:string}|undefined;
      return row ? JSON.parse(row.native_logins_json) : [];
    },
    async getParticipantRosterPasswordHash(tenantId, workspaceId, loginKey) {
      const row = database
        .prepare(
          `SELECT password_hash
           FROM participant_roster_entries
           WHERE tenant_id = ? AND workspace_id = ? AND login_key = ?`
        )
        .get(tenantId, workspaceId, loginKey) as
        | { password_hash?: unknown }
        | undefined;
      return row?.password_hash === null || row?.password_hash === undefined
        ? null
        : String(row.password_hash);
    },
    async saveParticipantRosterEntry(participantRosterEntry, passwordHash, authority) {
      return withAssetWrite(()=>{
        guardOriginalWorkspaceWrite(database,{...participantRosterEntry,authority});
        validateApplicationAssetReferences(participantRosterEntry.assetAssignments,assetNames(),participantRosterEntry.originalAssetAssignmentLayers);
        if(participantRosterEntry.originalLoginIdentity&&!database.prepare('SELECT workspace_id FROM workspaces WHERE tenant_id=? AND workspace_id=?').get(participantRosterEntry.tenantId,participantRosterEntry.workspaceId))throw new Error('Native roster workspace no longer exists.');
        if (participantRosterEntry.originalStudyMonitorMembership === 'physical') {
          const {tenantId, workspaceId, loginKey} = participantRosterEntry;
          const previous = mapParticipantRosterEntry(database.prepare('SELECT * FROM participant_roster_entries WHERE tenant_id=? AND workspace_id=? AND login_key=?').get(tenantId, workspaceId, loginKey));
          const files = previous?.originalLoginIdentity && previous.originalStudyMonitorMembership === undefined
            ? readOriginalStudyMonitorFiles(database, {source: mapSourcePackage, event: mapWorkspaceActivityEvent}, tenantId, workspaceId, true)
            : undefined;
          participantRosterEntry = retainOriginalStudyMonitorMembership(participantRosterEntry, previous, files);
        }
      database
        .prepare(
          `INSERT INTO participant_roster_entries (
            participant_roster_entry_id, tenant_id, workspace_id, login_key, execution_mode, group_key, group_label, booklet_key, booklet_keys_json, booklet_state_presets_json, booklet_assignments_json, display_name, password_hash, valid_from, valid_to, valid_for_minutes, custom_texts_json, view_settings_json, asset_assignments_json, original_asset_assignment_layers_json, imported_at, original_login_identity, original_study_monitor_membership_json
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(tenant_id, workspace_id, login_key) DO UPDATE SET
            participant_roster_entry_id = excluded.participant_roster_entry_id,
            execution_mode = excluded.execution_mode,
            group_key = excluded.group_key,
            group_label = excluded.group_label,
            booklet_key = excluded.booklet_key,
            booklet_keys_json = excluded.booklet_keys_json,
            booklet_state_presets_json = excluded.booklet_state_presets_json,
            booklet_assignments_json = excluded.booklet_assignments_json,
            display_name = excluded.display_name,
            password_hash = excluded.password_hash,
            valid_from = excluded.valid_from,
            valid_to = excluded.valid_to,
            valid_for_minutes = excluded.valid_for_minutes,
            custom_texts_json = excluded.custom_texts_json,
            view_settings_json = excluded.view_settings_json,
            asset_assignments_json = excluded.asset_assignments_json,
            original_asset_assignment_layers_json = excluded.original_asset_assignment_layers_json,
            imported_at = excluded.imported_at,
            original_login_identity = excluded.original_login_identity,
            original_study_monitor_membership_json = excluded.original_study_monitor_membership_json`
        )
        .run(
          participantRosterEntry.participantRosterEntryId,
          participantRosterEntry.tenantId,
          participantRosterEntry.workspaceId,
          participantRosterEntry.loginKey,
          participantRosterEntry.executionMode ?? null,
          participantRosterEntry.groupKey,
          participantRosterEntry.groupLabel ?? null,
          participantRosterEntry.bookletKey,
          participantRosterEntry.bookletKeys?.length
            ? JSON.stringify(participantRosterEntry.bookletKeys)
            : null,
          participantRosterEntry.bookletStatePresets
            ? JSON.stringify(participantRosterEntry.bookletStatePresets)
            : null,
          participantRosterEntry.bookletAssignments?.length
            ? JSON.stringify(participantRosterEntry.bookletAssignments)
            : null,
          participantRosterEntry.displayName,
          passwordHash,
          participantRosterEntry.validFrom ?? null,
          participantRosterEntry.validTo ?? null,
          participantRosterEntry.validForMinutes ?? null,
          JSON.stringify(participantRosterEntry.customTexts ?? {}),
          JSON.stringify(participantRosterEntry.viewSettings ?? {}),
          JSON.stringify(participantRosterEntry.assetAssignments ?? {}),
          participantRosterEntry.originalAssetAssignmentLayers?JSON.stringify(participantRosterEntry.originalAssetAssignmentLayers):null,
          participantRosterEntry.importedAt,
          participantRosterEntry.originalLoginIdentity ? 1 : null,
          participantRosterEntry.originalStudyMonitorMembership === undefined
            ? null : JSON.stringify(participantRosterEntry.originalStudyMonitorMembership)
        );
      if(participantRosterEntry.originalLoginIdentity){
        const entry=participantRosterEntry;
        const people=database.prepare('SELECT * FROM participant_sessions WHERE tenant_id=? AND workspace_id=? AND original_login_key=?').all(entry.tenantId,entry.workspaceId,entry.loginKey).map(mapParticipantSession).filter((person):person is ParticipantSession=>person!==null);
        // Authorization metadata does not require decoding private responses or Test state.
        const runs=database.prepare('SELECT test_run_id,participant_session_id,tenant_id,workspace_id,execution_mode FROM test_runs WHERE participant_session_id IN (SELECT participant_session_id FROM participant_sessions WHERE tenant_id=? AND workspace_id=? AND original_login_key=?)').all(entry.tenantId,entry.workspaceId,entry.loginKey).map(row=>({testRunId:String(row.test_run_id),participantSessionId:String(row.participant_session_id),tenantId:String(row.tenant_id),workspaceId:String(row.workspace_id),executionMode:row.execution_mode==null?undefined:row.execution_mode as TestRun['executionMode']}));
        const modes=projectOriginalLoginMode(entry,people,runs),mode=entry.executionMode??defaultParticipantExecutionMode;
        if(modes.participantSessions.some((person,index)=>person!==people[index]))database.prepare('UPDATE participant_sessions SET execution_mode=?,original_operational_mode=NULL WHERE tenant_id=? AND workspace_id=? AND original_login_key=? AND execution_mode IS NOT ?').run(mode,entry.tenantId,entry.workspaceId,entry.loginKey,mode);
        if(modes.testRuns.some((run,index)=>run!==runs[index]))database.prepare('UPDATE test_runs SET execution_mode=? WHERE participant_session_id IN (SELECT participant_session_id FROM participant_sessions WHERE tenant_id=? AND workspace_id=? AND original_login_key=?) AND execution_mode IS NOT ?').run(mode,entry.tenantId,entry.workspaceId,entry.loginKey,mode);
      }
      });
    },
    async getParticipantLoginAttempt(tenantId, workspaceId, loginKey) {
      return mapParticipantLoginAttempt(
        database
          .prepare(
            `SELECT tenant_id, workspace_id, login_key, failed_attempts, expires_at, updated_at
             FROM participant_login_attempts
             WHERE tenant_id = ? AND workspace_id = ? AND login_key = ?`
          )
          .get(tenantId, workspaceId, loginKey) as
          | Record<string, unknown>
          | undefined
      );
    },
    async resetParticipantLoginAttempts(tenantId, workspaceId, loginKey) {
      database.prepare(
        `DELETE FROM participant_login_attempts
         WHERE tenant_id = ? AND workspace_id = ? AND login_key = ?`
      ).run(tenantId, workspaceId, loginKey);
    },
    async recordParticipantLoginFailure(input) {
      const row = database
        .prepare(
          `INSERT INTO participant_login_attempts (
            tenant_id, workspace_id, login_key, failed_attempts, expires_at, updated_at
          ) VALUES (?, ?, ?, 1, ?, ?)
          ON CONFLICT(tenant_id, workspace_id, login_key) DO UPDATE SET
            failed_attempts = CASE
              WHEN participant_login_attempts.expires_at <= excluded.updated_at THEN 1
              ELSE participant_login_attempts.failed_attempts + 1
            END,
            expires_at = excluded.expires_at,
            updated_at = excluded.updated_at
          RETURNING tenant_id, workspace_id, login_key, failed_attempts, expires_at, updated_at`
        )
        .get(
          input.tenantId,
          input.workspaceId,
          input.loginKey,
          input.expiresAt,
          input.attemptedAt
        ) as Record<string, unknown> | undefined;
      const result = mapParticipantLoginAttempt(row);
      if (!result) {
        throw new Error("Participant login failure could not be persisted.");
      }
      return result;
    },
    async getOrCreateOriginalWorkspaceNumber(input){database.exec("BEGIN IMMEDIATE");try{
      const row=mapWorkspace(database.prepare('SELECT * FROM workspaces WHERE tenant_id=? AND workspace_id=?').get(input.tenantId,input.workspaceId) as Record<string,unknown>|undefined);
      const number=allocateOriginalWorkspaceNumber(database,input,row);database.exec("COMMIT");return number;
    }catch(error){return rollbackAfterFailure(database,error);}},
    async getOriginalWorkspaceReportSnapshot(input){return readOriginalWorkspaceReportSnapshot(database,input);},
    async findOriginalWorkspaceAdministrationScope(workspaceNumber){const row=database.prepare("SELECT n.tenant_id AS tenantId,n.workspace_id AS workspaceId,v.tenant_key AS tenantKey,w.workspace_key AS workspaceKey FROM original_workspace_numbers n JOIN workspaces w ON w.workspace_id=n.workspace_id AND w.tenant_id=n.tenant_id JOIN tenants v ON v.tenant_id=n.tenant_id WHERE n.workspace_number=? AND w.status='active' AND v.status='active'").get(workspaceNumber);return row?{tenantId:String(row.tenantId),workspaceId:String(row.workspaceId),tenantKey:String(row.tenantKey),workspaceKey:String(row.workspaceKey)}:null;},
    async matchesOriginalWorkspaceNumber(input){return Boolean(database.prepare('SELECT 1 FROM original_workspace_numbers n JOIN workspaces w ON w.workspace_id=n.workspace_id AND w.tenant_id=n.tenant_id JOIN tenants v ON v.tenant_id=n.tenant_id WHERE n.workspace_id=? AND n.tenant_id=? AND n.workspace_number=? AND w.status=? AND v.status=?').get(input.workspaceId,input.tenantId,input.workspaceNumber,'active','active'));},
    async findOriginalTestNumber(input){const row=database.prepare(`SELECT m.* FROM original_test_numbers m JOIN test_runs t ON t.test_run_id=m.test_run_id AND t.participant_session_id=m.participant_session_id AND t.tenant_id=m.tenant_id AND t.workspace_id=m.workspace_id AND t.content_release_id=m.content_release_id
      JOIN participant_sessions p ON p.participant_session_id=m.participant_session_id AND p.tenant_id=m.tenant_id AND p.workspace_id=m.workspace_id AND p.content_release_id=m.content_release_id
      WHERE m.test_number=? AND m.tenant_id=? AND m.workspace_id=? AND m.participant_session_id=? AND p.original_login_key IS NOT NULL AND p.original_name_suffix IS NOT NULL`).get(input.testNumber,input.tenantId,input.workspaceId,input.participantSessionId);return row?{testNumber:String(row.test_number),testRunId:String(row.test_run_id),participantSessionId:String(row.participant_session_id),tenantId:String(row.tenant_id),workspaceId:String(row.workspace_id),contentReleaseId:String(row.content_release_id)}:null;},
    async lockOriginalTest(input, timestamp) {await lockOriginalTest(database, input, timestamp);},
    async appendOriginalTestLogs(input, logs) {await appendOriginalTestLogs(database, input, logs);},
    async getOrCreateOriginalTestNumber(input) {
      return withResultArtifactParent(database, input, () => {
        const row=database.prepare("SELECT test_run_id,participant_session_id,tenant_id,workspace_id,content_release_id,json_extract(original_result_state_json,'$.bookletName') AS booklet_name,json_extract(original_result_state_json,'$.bookletLabel') AS booklet_label FROM test_runs WHERE test_run_id=?").get(input.testRunId);
        const run=row?{testRunId:String(row.test_run_id),participantSessionId:String(row.participant_session_id),tenantId:String(row.tenant_id),workspaceId:String(row.workspace_id),contentReleaseId:String(row.content_release_id),originalResultState:{bookletName:typeof row.booklet_name==='string'?row.booklet_name:undefined,bookletLabel:typeof row.booklet_label==='string'?row.booklet_label:undefined}}:null;
        const person = mapParticipantSession(database.prepare('SELECT * FROM participant_sessions WHERE participant_session_id=?').get(input.participantSessionId) as Record<string, unknown> | undefined);
        return allocateOriginalTestNumber(database, input, run, person);
      });
    },
    async getTestRunById(testRunId) {
      const row = database
        .prepare(
          `SELECT test_run_id, participant_session_id, tenant_id, workspace_id, content_release_id, booklet_key, execution_mode, booklet_assignment_key, preset_booklet_states_json, booklet_states_json, booklet_state_overrides_json, status, pause_source, locked, current_unit_key, unit_responses_json, shared_parameters_json, unlocked_testlet_keys_json, monitor_navigation_unlocked, testlet_timers_json, locked_testlet_keys_json, locked_unit_keys_json, created_at, updated_at, completed_at, response_field_timestamps_json, shared_parameter_timestamps_json, controller_entry_json, state_revision, controller_dispatches_json, original_result_state_json, response_part_types_json, original_test_state_json
           FROM test_runs
           WHERE test_run_id = ?`
        )
        .get(testRunId) as Record<string, unknown> | undefined;
      return mapTestRun(row);
    },
    async deleteOriginalSelectedTests(input){return deleteOriginalSelectedTests(database,input);},
    async deleteGroupResultsAggregate(input) {
      return withResultArtifactParent(database, null, () => {
        const scope = [input.tenantId, input.workspaceId];
        if (!database.prepare('SELECT workspace_id FROM workspaces WHERE tenant_id=? AND workspace_id=?').get(...scope)) {
          return null;
        }
        const selection = requireCurrentGroupResultsDeletion(input,
          readOriginalGroupResultInventory(database, input.tenantId, input.workspaceId));
        guardOriginalWorkspaceWrite(database,input);
        const runIds = new Set(selection.deletedTestRunIds);
        const attachmentFileIds = readOriginalAttachmentMetadata(database, input, selection.deletedTestRunIds)
          .filter(file => runIds.has(attachmentTestRunId(file.attachmentId) ?? ''))
          .map(file => file.attachmentFileId);
        const descendants = 'tenant_id=? AND workspace_id=? AND test_run_id IN (SELECT value FROM json_each(?))';
        const runScope = [...scope, JSON.stringify(selection.deletedTestRunIds)];
        const deletedTestRunCount = Number(database.prepare('DELETE FROM test_runs WHERE ' + descendants).run(...runScope).changes);
        const deletedAttachmentFileCount = Number(database.prepare(
          'DELETE FROM attachment_files WHERE tenant_id=? AND workspace_id=? AND attachment_file_id IN (SELECT value FROM json_each(?))'
        ).run(...scope, JSON.stringify(attachmentFileIds)).changes);
        const deletedReviewCount = Number(database.prepare('DELETE FROM workspace_reviews WHERE ' + descendants).run(...runScope).changes);
        const deletedTestLogCount = Number(database.prepare('DELETE FROM participant_test_logs WHERE ' + descendants).run(...runScope).changes);
        const result = {...selection, deletedTestRunCount, deletedReviewCount, deletedTestLogCount, deletedAttachmentFileCount};
        writeWorkspaceActivityEvent(input.buildActivity(result));
        return result;
      });
    },
    async deleteOriginalGroupResults(input) {return deleteOriginalGroupResults(database, input);},
    async listOriginalUnitsByWorkspace(tenantId, workspaceId, testRunIds, options) {
      const read = ():OriginalNativeUnit[] => {
        const sql = 'SELECT unit_json FROM original_native_units WHERE tenant_id=? AND workspace_id=?';
        const records = testRunIds
          ? database.prepare(sql + ' AND test_run_id IN (SELECT value FROM json_each(?))').all(tenantId, workspaceId, JSON.stringify(testRunIds))
          : database.prepare(sql).all(tenantId, workspaceId);
        return records.map(row => JSON.parse(String(row.unit_json)));
      };
      if (!options?.includeLegacyAttachmentParts) return read();
      database.exec('BEGIN');
      try {
        const units = read();
        const scope = {tenantId, workspaceId};
        const runIds = [...new Set(units.map(unit => unit.testRunId))];
        const files = readOriginalAttachmentMetadata(database, scope, runIds);
        const project = originalAttachmentHistoryProjector(scope, files,
          files.length ? readOriginalAttachmentTestNumbers(database, scope, runIds) : []);
        const projected = units.map(project);
        database.exec('COMMIT');
        return projected;
      } catch (error) {
        return rollbackAfterFailure(database,error);
      }
    },
    async getOriginalUnit(input, testNumber){return readOriginalNativeUnit(database,input,testNumber);},
    async mutateOriginalUnit(input,transform){return mutateOriginalNativeUnit(database,input,transform);},
    async mutateOriginalAttachment(input){await mutateOriginalNativeUnit(database,input,input);},
    async listOriginalReviews(scope){return listOriginalNativeReviews(database,scope);},
    async mutateOriginalReview(scope,operation){return mutateOriginalNativeReview(database,scope,operation);},
    async listOriginalReviewsByPerson(scope){return listOriginalNativeReviewsByPerson(database,scope);},
    async getOriginalTestAdministrationInventory(tenantId,workspaceId){return readOriginalTestAdministrationInventory(database,tenantId,workspaceId);},
    async getOriginalGroupResultInventory(tenantId, workspaceId) {
      return readOriginalGroupResultInventory(database, tenantId, workspaceId);
    },
    async listOriginalSessionTestFlags(participantSessionId) {
      const rows = database.prepare(`SELECT test_run_id,participant_session_id,tenant_id,workspace_id,content_release_id,booklet_key,
        booklet_assignment_key,locked,original_result_state_json FROM test_runs WHERE participant_session_id=?`).all(participantSessionId) as Record<string, unknown>[];
      return rows.map(row => projectOriginalSessionTest({testRunId:String(row.test_run_id),participantSessionId:String(row.participant_session_id),
        tenantId:String(row.tenant_id),workspaceId:String(row.workspace_id),contentReleaseId:String(row.content_release_id),bookletKey:String(row.booklet_key),
        ...(row.booklet_assignment_key == null ? {} : {bookletAssignmentKey:String(row.booklet_assignment_key)}),
        locked:Number(row.locked) === 1,
        ...(row.original_result_state_json == null ? {} : {originalResultState:JSON.parse(String(row.original_result_state_json)) as TestRun['originalResultState']})}));
    },
    async listTestRunsByParticipantSessionId(participantSessionId) {
      const rows = database
        .prepare(
          `SELECT test_run_id, participant_session_id, tenant_id, workspace_id, content_release_id, booklet_key, execution_mode, booklet_assignment_key, preset_booklet_states_json, booklet_states_json, booklet_state_overrides_json, status, pause_source, locked, current_unit_key, unit_responses_json, shared_parameters_json, unlocked_testlet_keys_json, monitor_navigation_unlocked, testlet_timers_json, locked_testlet_keys_json, locked_unit_keys_json, created_at, updated_at, completed_at, response_field_timestamps_json, shared_parameter_timestamps_json, controller_entry_json, state_revision, controller_dispatches_json, original_result_state_json, response_part_types_json, original_test_state_json
           FROM test_runs
           WHERE participant_session_id = ?`
        )
        .all(participantSessionId) as Record<string, unknown>[];
      return rows.map(row => mapTestRun(row)).filter(Boolean) as TestRun[];
    },
    async getOpenTestRunByParticipantSessionId(participantSessionId) {
      const row = database
        .prepare(
          `SELECT test_run_id, participant_session_id, tenant_id, workspace_id, content_release_id, booklet_key, execution_mode, booklet_assignment_key, preset_booklet_states_json, booklet_states_json, booklet_state_overrides_json, status, pause_source, locked, current_unit_key, unit_responses_json, shared_parameters_json, unlocked_testlet_keys_json, monitor_navigation_unlocked, testlet_timers_json, locked_testlet_keys_json, locked_unit_keys_json, created_at, updated_at, completed_at, response_field_timestamps_json, shared_parameter_timestamps_json, controller_entry_json, state_revision, controller_dispatches_json, original_result_state_json, response_part_types_json, original_test_state_json
           FROM test_runs
           WHERE participant_session_id = ? AND status != 'completed'
           ORDER BY updated_at ASC
           LIMIT 1`
        )
        .get(participantSessionId) as Record<string, unknown> | undefined;
      return mapTestRun(row);
    },
    async listTestRunsByWorkspace(tenantId, workspaceId) {
      const rows = database
        .prepare(
          `SELECT test_run_id, participant_session_id, tenant_id, workspace_id, content_release_id, booklet_key, execution_mode, booklet_assignment_key, preset_booklet_states_json, booklet_states_json, booklet_state_overrides_json, status, pause_source, locked, current_unit_key, unit_responses_json, shared_parameters_json, unlocked_testlet_keys_json, monitor_navigation_unlocked, testlet_timers_json, locked_testlet_keys_json, locked_unit_keys_json, created_at, updated_at, completed_at, response_field_timestamps_json, shared_parameter_timestamps_json, controller_entry_json, state_revision, controller_dispatches_json, original_result_state_json, response_part_types_json, original_test_state_json
           FROM test_runs
           WHERE tenant_id = ? AND workspace_id = ?`
        )
        .all(tenantId, workspaceId) as Record<string, unknown>[];
      return rows.map(row => mapTestRun(row)).filter(Boolean) as TestRun[];
    },
    async getOrCreateOriginalPersonTest(candidate,consumeExistingSequence) {
      return withAssetWrite(() => getOrCreateOriginalPersonTest(candidate, consumeExistingSequence));
    },
    async getOrCreateTestRunForAssignment(candidate, initialize, allocateOriginalNumber) {
      if (allocateOriginalNumber) {assertOriginalTestCreationCandidate(candidate); if (initialize) throw new TypeError('Native creation cannot activate a controller.');}
      database.exec("BEGIN IMMEDIATE");
      try {
        const session = mapParticipantSession(database.prepare(
          "SELECT * FROM participant_sessions WHERE participant_session_id = ?"
        ).get(candidate.participantSessionId) as Record<string, unknown> | undefined);
        const runs = (database.prepare(
          "SELECT * FROM test_runs WHERE participant_session_id = ? OR test_run_id = ?"
        ).all(candidate.participantSessionId, candidate.testRunId) as Record<string, unknown>[])
          .map(mapTestRun).filter((run): run is TestRun => run !== null);
        const initialReleaseRow = session?.contentReleaseId === null ? database.prepare('SELECT content_release_id,tenant_id,workspace_id,status FROM content_releases WHERE content_release_id=? AND tenant_id=? AND workspace_id=?').get(candidate.contentReleaseId,session.tenantId,session.workspaceId) : undefined;
        const initialRelease = initialReleaseRow ? {contentReleaseId:String(initialReleaseRow.content_release_id),tenantId:String(initialReleaseRow.tenant_id),workspaceId:String(initialReleaseRow.workspace_id),status:initialReleaseRow.status as ContentRelease['status']} : null;
        const prepared = prepareParticipantAssignmentRunCreation(candidate, session, runs, initialize, initialRelease);
        if (!prepared.created) {
          const originalTestNumber = allocateOriginalNumber ? allocateOriginalTestNumber(database, {...prepared.testRun, consumeSequence: true}, prepared.testRun, session) : undefined;
          database.exec("COMMIT");
          return { testRun: prepared.testRun, created: false, ...(originalTestNumber ? {originalTestNumber} : {}) };
        }
        if (!persistTestRun(database, prepared.testRun, false)) {
          throw new Error("Run ID already exists outside the participant assignment reservation.");
        }
        const effect = prepared.effect!;
        for (const log of effect.testLogs) database.prepare(`INSERT INTO participant_test_logs
          (participant_test_log_id, tenant_id, workspace_id, participant_session_id, test_run_id, unit_key, original_unit_id, log_key, log_content, timestamp, recorded_at, original_timestamp)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(log.participantTestLogId, log.tenantId, log.workspaceId,
            log.participantSessionId, log.testRunId, log.unitKey, log.originalUnitId, log.logKey, log.logContent,
            (log.originalClientTimestamp === undefined ? log.timestamp : BigInt(exactParticipantTestLogTimestamp(log))), log.recordedAt, log.originalTimestamp ?? null);
        for (const event of effect.activityEvents) database.prepare(`INSERT INTO workspace_activity_events
          (activity_event_id, tenant_id, workspace_id, event_type, actor_id, subject_type, subject_id, occurred_at, summary, details_json)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(event.activityEventId, event.tenantId, event.workspaceId,
            event.eventType, event.actorId, event.subjectType, event.subjectId, event.occurredAt, event.summary, JSON.stringify(event.details));
        if (effect.participantSession) database.prepare("UPDATE participant_sessions SET status = ?, content_release_id = ? WHERE participant_session_id = ?")
          .run(effect.participantSession.status, effect.participantSession.contentReleaseId, candidate.participantSessionId);
        const stored = mapTestRun(database.prepare(
          "SELECT * FROM test_runs WHERE test_run_id = ?"
        ).get(candidate.testRunId) as Record<string, unknown> | undefined);
        if (!stored) throw new Error("Participant assignment reservation was not persisted.");
        const originalTestNumber = allocateOriginalNumber ? allocateOriginalTestNumber(database, {...stored, consumeSequence: true}, stored, effect.participantSession ?? session) : undefined;
        database.exec("COMMIT");
        return { testRun: stored, created: true, ...(originalTestNumber ? {originalTestNumber} : {}) };
      } catch (error) {
        rollbackAfterFailure(database, error);
      }
    },
    async saveTestRun(testRun) {
      return withAssetWrite(()=>{
        guardResultArtifactParent(database, {tenantId:testRun.tenantId,workspaceId:testRun.workspaceId,participantSessionId:testRun.participantSessionId});
        const parent=mapParticipantSession(database.prepare('SELECT * FROM participant_sessions WHERE participant_session_id=?').get(testRun.participantSessionId));
        const before=database.prepare('SELECT test_run_id,participant_session_id,tenant_id,workspace_id,content_release_id,original_test_state_json,original_result_state_json,state_revision FROM test_runs WHERE test_run_id=?').get(testRun.testRunId);const previous=before?{testRunId:String(before.test_run_id),participantSessionId:String(before.participant_session_id),tenantId:String(before.tenant_id),workspaceId:String(before.workspace_id),contentReleaseId:String(before.content_release_id),...(before.original_test_state_json==null?{}:{originalTestState:JSON.parse(String(before.original_test_state_json))}),...(before.original_result_state_json==null?{}:{originalResultState:JSON.parse(String(before.original_result_state_json))}),...(before.state_revision==null?{}:{stateRevision:Number(before.state_revision)})}:null;
        persistTestRun(database,preserveOriginalTestState(withOriginalTestRunMode(testRun,parent),previous));
      });
    },
    async activateParticipantController(input) {
      database.exec("BEGIN IMMEDIATE");
      try {
        const session = mapParticipantSession(database.prepare("SELECT * FROM participant_sessions WHERE participant_session_id = ?")
          .get(input.participantSessionId) as Record<string, unknown> | undefined);
        const run = mapTestRun(database.prepare("SELECT * FROM test_runs WHERE test_run_id = ?")
          .get(input.testRunId) as Record<string, unknown> | undefined);
        const result = prepareParticipantControllerActivation(input, session, run);
        if (result?.activated) database.prepare("UPDATE participant_sessions SET status = 'launched' WHERE participant_session_id = ?")
          .run(input.participantSessionId);
        if (result?.entryChanged) persistTestRun(database, result.testRun);
        database.exec("COMMIT");
        return result;
      } catch (error) { rollbackAfterFailure(database, error); }
    },
    async appendParticipantRunCommand(input) {
      database.exec("BEGIN IMMEDIATE");
      try {
        const run = mapTestRun(database.prepare("SELECT * FROM test_runs WHERE test_run_id = ?")
          .get(input.testRunId) as Record<string, unknown> | undefined);
        const existing = database.prepare("SELECT command_json FROM participant_run_commands WHERE test_run_id = ? AND command_id = ?")
          .get(input.testRunId, input.commandId);
        const last = database.prepare("SELECT sequence FROM participant_run_commands WHERE test_run_id = ? ORDER BY sequence DESC LIMIT 1")
          .get(input.testRunId);
        const command = appendParticipantRunCommand(input, run, {
          existing: existing ? JSON.parse(String(existing.command_json)) as ParticipantRunCommand : null,
          lastSequence: Number(last?.sequence ?? 0)
        });
        if (command) database.prepare(`INSERT INTO participant_run_commands
          (test_run_id, command_id, sequence, tenant_id, workspace_id, participant_session_id, command_json, acknowledged_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(test_run_id, command_id) DO NOTHING`)
          .run(command.testRunId, command.commandId, command.sequence, command.tenantId, command.workspaceId,
            command.participantSessionId, JSON.stringify(command), command.acknowledgedAt);
        database.exec("COMMIT");
        return command;
      } catch (error) { rollbackAfterFailure(database, error); }
    },
    async listPendingParticipantRunCommands(scope) {
      return database.prepare(`SELECT command.command_json FROM participant_run_commands AS command
        JOIN test_runs AS run ON run.test_run_id = command.test_run_id
        WHERE command.test_run_id = ? AND command.tenant_id = ? AND command.workspace_id = ? AND command.participant_session_id = ?
          AND command.acknowledged_at IS NULL
          AND run.tenant_id = command.tenant_id AND run.workspace_id = command.workspace_id
          AND run.participant_session_id = command.participant_session_id
        ORDER BY command.sequence`)
        .all(scope.testRunId, scope.tenantId, scope.workspaceId, scope.participantSessionId)
        .map(row => JSON.parse(String(row.command_json)) as ParticipantRunCommand);
    },
    async acknowledgeParticipantRunCommand(input) {
      database.exec("BEGIN IMMEDIATE");
      try {
        const run = mapTestRun(database.prepare("SELECT * FROM test_runs WHERE test_run_id = ?")
          .get(input.testRunId) as Record<string, unknown> | undefined);
        const row = database.prepare("SELECT command_json FROM participant_run_commands WHERE test_run_id = ? AND command_id = ?")
          .get(input.testRunId, input.commandId);
        const command = acknowledgeParticipantRunCommand(input, run,
          row ? JSON.parse(String(row.command_json)) as ParticipantRunCommand : null);
        if (command) database.prepare(`UPDATE participant_run_commands SET command_json = ?, acknowledged_at = ?
          WHERE test_run_id = ? AND command_id = ?`).run(JSON.stringify(command), command.acknowledgedAt, input.testRunId, input.commandId);
        database.exec("COMMIT");
        return command;
      } catch (error) { rollbackAfterFailure(database, error); }
    },
    async mutateParticipantRun(input, transform) {
      database.exec("BEGIN IMMEDIATE");
      try {
        if (input.requiredAccessTokenHash !== undefined && !database.prepare(
          "SELECT 1 FROM participant_access_credentials WHERE participant_session_id = ? AND token_hash = ?")
          .get(input.participantSessionId, input.requiredAccessTokenHash)) {
          database.exec("ROLLBACK");
          return null;
        }
        const testRun = mapTestRun(database.prepare("SELECT * FROM test_runs WHERE test_run_id = ?")
          .get(input.testRunId) as Record<string, unknown> | undefined);
        const participantSession = mapParticipantSession(database.prepare("SELECT * FROM participant_sessions WHERE participant_session_id = ?")
          .get(input.participantSessionId) as Record<string, unknown> | undefined);
        const testRuns = database.prepare("SELECT * FROM test_runs WHERE participant_session_id = ?").all(input.participantSessionId)
          .map(row => mapTestRun(row as Record<string, unknown>)).filter((run): run is TestRun => run !== null);
        const deliveryRow = input.deliveryId ? database.prepare("SELECT delivery_json FROM participant_progress_deliveries WHERE test_run_id = ? AND delivery_id = ?")
          .get(input.testRunId, input.deliveryId) : undefined;
        const progressDelivery = deliveryRow ? JSON.parse(String(deliveryRow.delivery_json)) as ParticipantProgressDelivery : null;
        const precedingDeliveryRow = input.precedingDeliveryId ? database.prepare("SELECT delivery_json FROM participant_progress_deliveries WHERE test_run_id = ? AND delivery_id = ?")
          .get(input.testRunId, input.precedingDeliveryId) : undefined;
        const precedingProgressDelivery = precedingDeliveryRow ? JSON.parse(String(precedingDeliveryRow.delivery_json)) as ParticipantProgressDelivery : null;
        const prepared = prepareParticipantRunMutation(input,
          testRun && participantSession ? { testRun, participantSession, testRuns, progressDelivery, precedingProgressDelivery } : null, transform);
        if (prepared?.effect) {
          const effect = prepared.effect;
          if (effect.progressDelivery) {
            const receipt = effect.progressDelivery;
            database.prepare(`INSERT INTO participant_progress_deliveries
              (test_run_id, delivery_id, tenant_id, workspace_id, participant_session_id, content_release_id, delivery_json)
              VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(test_run_id, delivery_id) DO NOTHING`)
              .run(receipt.testRunId, receipt.deliveryId, receipt.tenantId, receipt.workspaceId, receipt.participantSessionId,
                receipt.contentReleaseId, JSON.stringify(receipt));
          }
          if (effect.commandInput) {
            const existing = database.prepare("SELECT command_json FROM participant_run_commands WHERE test_run_id = ? AND command_id = ?")
              .get(input.testRunId, effect.commandInput.commandId);
            const last = database.prepare("SELECT sequence FROM participant_run_commands WHERE test_run_id = ? ORDER BY sequence DESC LIMIT 1")
              .get(input.testRunId);
            const command = appendParticipantRunCommand(effect.commandInput, effect.testRun, {
              existing: existing ? JSON.parse(String(existing.command_json)) as ParticipantRunCommand : null,
              lastSequence: Number(last?.sequence ?? 0)
          });
        if (!command) throw new Error("The Run no longer accepts the projected command.");
        if (command) database.prepare(`INSERT INTO participant_run_commands
          (test_run_id, command_id, sequence, tenant_id, workspace_id, participant_session_id, command_json, acknowledged_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(test_run_id, command_id) DO NOTHING`)
          .run(command.testRunId, command.commandId, command.sequence, command.tenantId, command.workspaceId,
            command.participantSessionId, JSON.stringify(command), command.acknowledgedAt);
        }
          persistTestRun(database, effect.testRun);
          for (const log of effect.testLogs) database.prepare(`INSERT INTO participant_test_logs
            (participant_test_log_id, tenant_id, workspace_id, participant_session_id, test_run_id, unit_key, original_unit_id, log_key, log_content, timestamp, recorded_at, original_timestamp)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)${effect.originalTestState!==undefined?'':` ON CONFLICT(participant_test_log_id) DO UPDATE SET tenant_id = excluded.tenant_id, workspace_id = excluded.workspace_id, participant_session_id = excluded.participant_session_id, test_run_id = excluded.test_run_id, unit_key = excluded.unit_key, original_unit_id = excluded.original_unit_id, log_key = excluded.log_key, log_content = excluded.log_content, timestamp = excluded.timestamp, recorded_at = excluded.recorded_at, original_timestamp = excluded.original_timestamp`}`).run(log.participantTestLogId, log.tenantId, log.workspaceId,
              log.participantSessionId, log.testRunId, log.unitKey, log.originalUnitId, log.logKey, log.logContent,
              (log.originalClientTimestamp === undefined ? log.timestamp : BigInt(exactParticipantTestLogTimestamp(log))), log.recordedAt, log.originalTimestamp ?? null);
          for (const event of effect.activityEvents) database.prepare(`INSERT INTO workspace_activity_events
            (activity_event_id, tenant_id, workspace_id, event_type, actor_id, subject_type, subject_id, occurred_at, summary, details_json)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(activity_event_id) DO UPDATE SET tenant_id = excluded.tenant_id, workspace_id = excluded.workspace_id, event_type = excluded.event_type, actor_id = excluded.actor_id, subject_type = excluded.subject_type, subject_id = excluded.subject_id, occurred_at = excluded.occurred_at, summary = excluded.summary, details_json = excluded.details_json`).run(event.activityEventId, event.tenantId, event.workspaceId,
              event.eventType, event.actorId, event.subjectType, event.subjectId, event.occurredAt, event.summary, JSON.stringify(event.details));
          if (effect.participantSession) database.prepare("UPDATE participant_sessions SET status = ? WHERE participant_session_id = ?")
            .run(effect.participantSession.status, input.participantSessionId);
        }
        database.exec("COMMIT");
        return prepared?.result ?? null;
      } catch (error) { rollbackAfterFailure(database, error); }
    },
    async applyParticipantRunCommand(input, transform) {
      database.exec("BEGIN IMMEDIATE");
      try {
        const testRun = mapTestRun(database.prepare("SELECT * FROM test_runs WHERE test_run_id = ?")
          .get(input.testRunId) as Record<string, unknown> | undefined);
        const participantSession = mapParticipantSession(database.prepare("SELECT * FROM participant_sessions WHERE participant_session_id = ?")
          .get(input.participantSessionId) as Record<string, unknown> | undefined);
        const row = database.prepare("SELECT command_json FROM participant_run_commands WHERE test_run_id = ? AND command_id = ?")
          .get(input.testRunId, input.commandId);
        const command = row ? JSON.parse(String(row.command_json)) as ParticipantRunCommand : null;
        const terminal = command?.commandType === "complete" || command?.commandType === "complete_and_lock";
        const testRuns = terminal ? database.prepare("SELECT * FROM test_runs WHERE participant_session_id = ?").all(input.participantSessionId)
          .map(row => mapTestRun(row as Record<string, unknown>)).filter((run): run is TestRun => run !== null) : testRun ? [testRun] : [];
        const last = database.prepare(`SELECT json_extract(command_json, '$.executionSequence') AS sequence
          FROM participant_run_commands WHERE test_run_id = ? AND json_extract(command_json, '$.executionSequence') IS NOT NULL
          ORDER BY json_extract(command_json, '$.executionSequence') DESC LIMIT 1`).get(input.testRunId);
        const prepared = prepareParticipantRunCommandApplication(input,
          command && testRun && participantSession ? { command, testRun, participantSession, testRuns } : null,
          Number(last?.sequence ?? 0), transform);
        if (prepared?.effect) {
          const effect = prepared.effect;
          persistTestRun(database, effect.testRun);
          for (const log of effect.testLogs) database.prepare(`INSERT INTO participant_test_logs
            (participant_test_log_id, tenant_id, workspace_id, participant_session_id, test_run_id, unit_key, original_unit_id, log_key, log_content, timestamp, recorded_at, original_timestamp)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(log.participantTestLogId, log.tenantId, log.workspaceId,
              log.participantSessionId, log.testRunId, log.unitKey, log.originalUnitId, log.logKey, log.logContent,
              (log.originalClientTimestamp === undefined ? log.timestamp : BigInt(exactParticipantTestLogTimestamp(log))), log.recordedAt, log.originalTimestamp ?? null);
          for (const event of effect.activityEvents) database.prepare(`INSERT INTO workspace_activity_events
            (activity_event_id, tenant_id, workspace_id, event_type, actor_id, subject_type, subject_id, occurred_at, summary, details_json)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(event.activityEventId, event.tenantId, event.workspaceId,
              event.eventType, event.actorId, event.subjectType, event.subjectId, event.occurredAt, event.summary, JSON.stringify(event.details));
          if (effect.participantSession) database.prepare("UPDATE participant_sessions SET status = ? WHERE participant_session_id = ?")
            .run(effect.participantSession.status, input.participantSessionId);
          database.prepare("UPDATE participant_run_commands SET command_json = ? WHERE test_run_id = ? AND command_id = ?")
            .run(JSON.stringify(prepared.result.command), input.testRunId, input.commandId);
        }
        database.exec("COMMIT");
        return prepared?.result ?? null;
      } catch (error) { rollbackAfterFailure(database, error); }
    },
    async deleteTestRunsByIds(testRunIds) {
      if (testRunIds.length === 0) {
        return 0;
      }
      const placeholders = testRunIds.map(() => "?").join(", ");
      const result = database
        .prepare(`DELETE FROM test_runs WHERE test_run_id IN (${placeholders})`)
        .run(...testRunIds);
      return Number(result.changes);
    },
    async listParticipantTestLogsByWorkspace(tenantId, workspaceId, options) {
      const rows = database
        .prepare(
          `SELECT participant_test_log_id, tenant_id, workspace_id, participant_session_id, test_run_id, unit_key, original_unit_id, log_key, log_content, CAST(timestamp AS TEXT) AS timestamp, recorded_at, original_timestamp
           FROM participant_test_logs${options?.order==="collection"?" NOT INDEXED":""}
           WHERE tenant_id = ? AND workspace_id = ?
           ${options?.order==="collection"?"":"ORDER BY participant_test_logs.timestamp DESC, recorded_at DESC"}`
        )
        .all(tenantId, workspaceId) as Record<string, unknown>[];
      return rows
        .map(row => mapParticipantTestLog(row))
        .filter(Boolean) as ParticipantTestLog[];
    },
    async listLatestParticipantTestStateLogsByWorkspace(
      tenantId,
      workspaceId,
      logKeys
    ) {
      if (logKeys.length === 0) {
        return [];
      }
      const placeholders = logKeys.map(() => "?").join(", ");
      const rows = database
        .prepare(
          `SELECT participant_test_log_id, tenant_id, workspace_id, participant_session_id, test_run_id, unit_key, original_unit_id, log_key, log_content, CAST(timestamp AS TEXT) AS timestamp, recorded_at, original_timestamp
           FROM (
             SELECT participant_test_log_id, tenant_id, workspace_id, participant_session_id, test_run_id, unit_key, original_unit_id, log_key, log_content, timestamp, recorded_at, original_timestamp,
                    ROW_NUMBER() OVER (
                      PARTITION BY test_run_id, log_key
                      ORDER BY timestamp DESC, recorded_at DESC, participant_test_log_id DESC
                    ) AS state_rank
             FROM participant_test_logs
             WHERE tenant_id = ?
               AND workspace_id = ?
               AND unit_key IS NULL
               AND substr(participant_test_log_id,1,18) <> 'original-test-log:'
               AND log_key IN (${placeholders})
           ) AS latest_test_state
           WHERE state_rank = 1`
        )
        .all(tenantId, workspaceId, ...logKeys) as Record<string, unknown>[];
      return rows
        .map(row => mapParticipantTestLog(row))
        .filter(Boolean) as ParticipantTestLog[];
    },
    async saveParticipantTestLogs(testLogs) {
      if (testLogs.length === 0) {
        return;
      }
      const statement = database.prepare(
        `INSERT INTO participant_test_logs (
          participant_test_log_id, tenant_id, workspace_id, participant_session_id, test_run_id, unit_key, original_unit_id, log_key, log_content, timestamp, recorded_at, original_timestamp
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(participant_test_log_id) DO UPDATE SET
          tenant_id = excluded.tenant_id,
          workspace_id = excluded.workspace_id,
          participant_session_id = excluded.participant_session_id,
          test_run_id = excluded.test_run_id,
          unit_key = excluded.unit_key,
          original_unit_id = excluded.original_unit_id,
          log_key = excluded.log_key,
          log_content = excluded.log_content,
          timestamp = excluded.timestamp,
          recorded_at = excluded.recorded_at,
          original_timestamp = excluded.original_timestamp
        WHERE substr(participant_test_logs.participant_test_log_id, 1, 9) <> 'delivery:'`
      );
      database.exec("BEGIN IMMEDIATE");
      try {
        for (const log of testLogs) guardResultArtifactParent(database, log);
        for (const testLog of testLogs) {
          statement.run(
            testLog.participantTestLogId,
            testLog.tenantId,
            testLog.workspaceId,
            testLog.participantSessionId,
            testLog.testRunId,
            testLog.unitKey,
            testLog.originalUnitId,
            testLog.logKey,
            testLog.logContent,
            (testLog.originalClientTimestamp === undefined ? testLog.timestamp : BigInt(exactParticipantTestLogTimestamp(testLog))),
            testLog.recordedAt,
            testLog.originalTimestamp ?? null
          );
        }
        database.exec("COMMIT");
      } catch (error) {
        rollbackAfterFailure(database, error);
      }
    },
    async updateParticipantPresence(input) {
      database.exec("BEGIN IMMEDIATE");
      try {
        const run = mapTestRun(database.prepare("SELECT * FROM test_runs WHERE test_run_id = ?")
          .get(input.testRunId) as Record<string, unknown> | undefined);
        const session = mapParticipantSession(database.prepare(
          "SELECT * FROM participant_sessions WHERE participant_session_id = ?")
          .get(input.participantSessionId) as Record<string, unknown> | undefined);
        const row = database.prepare("SELECT presence_json FROM participant_connection_presence WHERE test_run_id = ?")
          .get(input.testRunId) as Record<string, unknown> | undefined;
        const latest = database.prepare(`SELECT MAX(timestamp) AS timestamp FROM participant_test_logs
          WHERE test_run_id = ? AND unit_key IS NULL AND log_key = 'CONNECTION' AND substr(participant_test_log_id,1,18) <> 'original-test-log:'`)
          .get(input.testRunId) as Record<string, unknown>;
        const result = transitionParticipantPresence(input,
          row ? JSON.parse(String(row.presence_json)) as ParticipantPresence : null,
          run, session, Number(latest.timestamp ?? 0));
        if (result.presence) {
          database.prepare(`INSERT INTO participant_connection_presence
            (test_run_id, participant_session_id, presence_json, next_expiry) VALUES (?, ?, ?, ?)
            ON CONFLICT(test_run_id) DO UPDATE SET presence_json = excluded.presence_json,
              next_expiry = excluded.next_expiry`).run(input.testRunId,
            result.presence.participantSessionId, JSON.stringify(result.presence), result.presence.nextExpiry);
        } else database.prepare("DELETE FROM participant_connection_presence WHERE test_run_id = ?").run(input.testRunId);
        if (result.testLog) {
          const log = result.testLog;
          database.prepare(`INSERT INTO participant_test_logs
            (participant_test_log_id, tenant_id, workspace_id, participant_session_id, test_run_id,
             unit_key, original_unit_id, log_key, log_content, timestamp, recorded_at, original_timestamp)
            VALUES (?, ?, ?, ?, ?, NULL, NULL, 'CONNECTION', ?, ?, ?, ?)`).run(log.participantTestLogId,
            log.tenantId, log.workspaceId, log.participantSessionId, log.testRunId,
            log.logContent, (log.originalClientTimestamp === undefined ? log.timestamp : BigInt(exactParticipantTestLogTimestamp(log))), log.recordedAt, log.originalTimestamp ?? null);
        }
        database.exec("COMMIT");
        return result;
      } catch (error) {
        rollbackAfterFailure(database, error);
      }
    },
    async listExpiredParticipantPresence(timestamp, limit) {
      const rows = database.prepare(`SELECT test_run_id, participant_session_id FROM participant_connection_presence
        WHERE next_expiry <= ? ORDER BY next_expiry, test_run_id LIMIT ?`).all(timestamp, limit) as Array<Record<string, unknown>>;
      return rows.map(row => ({
          testRunId: String(row.test_run_id), participantSessionId: String(row.participant_session_id)
        }));
    },
    async deleteParticipantTestLogsByTestRunIds(testRunIds) {
      if (testRunIds.length === 0) {
        return 0;
      }
      const placeholders = testRunIds.map(() => "?").join(", ");
      const result = database
        .prepare(
          `DELETE FROM participant_test_logs WHERE test_run_id IN (${placeholders})`
        )
        .run(...testRunIds);
      return Number(result.changes);
    },
    async getWorkspaceReviewById(reviewId) {
      const row = database
        .prepare(
          `SELECT review_id, tenant_id, workspace_id, participant_session_id, test_run_id, unit_key, original_unit_id, page, page_label, user_agent, reviewer_id, category, priority, comment_text, created_at, updated_at
           FROM workspace_reviews
           WHERE review_id = ?`
        )
        .get(reviewId) as Record<string, unknown> | undefined;
      return mapWorkspaceReview(row);
    },
    async listWorkspaceReviewsByWorkspace(tenantId, workspaceId) {
      const rows = database
        .prepare(
          `SELECT review_id, tenant_id, workspace_id, participant_session_id, test_run_id, unit_key, original_unit_id, page, page_label, user_agent, reviewer_id, category, priority, comment_text, created_at, updated_at
           FROM workspace_reviews
           WHERE tenant_id = ? AND workspace_id = ?
           ORDER BY updated_at DESC, created_at DESC`
        )
        .all(tenantId, workspaceId) as Record<string, unknown>[];
      return rows.map(row => mapWorkspaceReview(row)).filter(Boolean) as WorkspaceReview[];
    },
    async saveWorkspaceReview(review) {
      withResultArtifactParent(database, review, () => {
        synchronizeOriginalNativeReview(database,review);
        database
          .prepare(
            `INSERT INTO workspace_reviews (
            review_id, tenant_id, workspace_id, participant_session_id, test_run_id, unit_key, original_unit_id, page, page_label, user_agent, reviewer_id, category, priority, comment_text, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(review_id) DO UPDATE SET
            tenant_id = excluded.tenant_id,
            workspace_id = excluded.workspace_id,
            participant_session_id = excluded.participant_session_id,
            test_run_id = excluded.test_run_id,
            unit_key = excluded.unit_key,
            original_unit_id = excluded.original_unit_id,
            page = excluded.page,
            page_label = excluded.page_label,
            user_agent = excluded.user_agent,
            reviewer_id = excluded.reviewer_id,
            category = excluded.category,
            priority = excluded.priority,
            comment_text = excluded.comment_text,
            created_at = excluded.created_at,
            updated_at = excluded.updated_at`
          )
          .run(
            review.reviewId,
            review.tenantId,
            review.workspaceId,
            review.participantSessionId,
            review.testRunId,
            review.unitKey,
            review.originalUnitId,
            review.page,
            review.pageLabel,
            review.userAgent,
            review.reviewerId,
            review.category,
            review.priority,
            review.comment,
            review.createdAt,
            review.updatedAt
          );
      });
    },
    async deleteWorkspaceReview(reviewId) {
      const result = database
        .prepare(`DELETE FROM workspace_reviews WHERE review_id = ?`)
        .run(reviewId);
      return Number(result.changes) > 0;
    },
    async deleteWorkspaceReviewsByTestRunIds(testRunIds) {
      if (testRunIds.length === 0) {
        return 0;
      }
      const placeholders = testRunIds.map(() => "?").join(", ");
      const result = database
        .prepare(
          `DELETE FROM workspace_reviews WHERE test_run_id IN (${placeholders})`
        )
        .run(...testRunIds);
      return Number(result.changes);
    }
  };
  let closed = false;
  return {
    repository,
    readinessCheck: async () => { checkSqliteDatabaseReadiness(database); },
    shutdown: async () => {
      if (closed) return;
      database.close();
      closed = true;
    }
  };
};

/** Compatibility factory for callers that own their process lifetime. */
export const createSqliteFirstSliceRepository = (filePath: string): FirstSliceRepository =>
  createSqliteFirstSliceStorage(filePath).repository;
