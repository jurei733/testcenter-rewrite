import type { FirstSliceRepository } from "./ports/repository-contracts.js";
import type { FirstSliceDependencies, FirstSliceServices } from "./ports/service-contracts.js";
import type { WorkspaceAdminReadPort } from "./ports/workspace-read-contracts.js";
import { createMonitorControl } from "./monitor-control.js";
import { createParticipantRuntime } from "./participant-runtime.js";
import { createParticipantLaunch } from "./participant/participant-launch.js";
import { createParticipantLogin } from "./participant/participant-login.js";
import { createParticipantReviewAccess } from "./participant/participant-review-access.js";
import { createParticipantSessions } from "./participant/participant-sessions.js";
import { createParticipantLogBuilder } from "./participant/participant-log-builder.js";
import { createRunMutationQueue } from "./participant/run-mutation-queue.js";
import { createRunMutations } from "./participant/run-mutations.js";
import { createRuntimeReleases } from "./participant/runtime-releases.js";
import {
    getOriginalParticipantBookletAssignments, participantRosterRequiresCode
} from "./participant/participant-booklets.js";
import {
    DEFAULT_PARTICIPANT_LOGIN_FAILURE_WINDOW_MS,
    DEFAULT_PARTICIPANT_LOGIN_MAX_FAILURES
} from "./participant/participant-login-input.js";
import { assertParticipantAccessWindow } from "./participant/participant-window.js";
import { originalUnitAfterTimerExpiry } from "./participant/testlet-expiry.js";
import { createWorkspaceAdminRead } from "./workspace-admin-read.js";
import { createContentIntake } from "./content-intake.js";
import { createWorkspaceDependencyChoices } from "./workspace-dependency-choices.js";
import { createWorkspaceFileChanges } from "./workspace-file-changes.js";
import { createWorkspaceUploads } from "./workspace-uploads.js";
import { createImportJobs } from "./import-jobs.js";
import { createRosterImport } from "./roster-import.js";
import { createSourceIdentityChecks } from "./source-identity-checks.js";
import { resolveParticipantSessionValidUntil } from "./participant-expiry.js";
import { buildRuntimeSnapshot } from "./source/runtime-snapshot.js";
import {
    projectOriginalWorkspaceFile
} from "./source/workspace-file-projection.js";
import type { XmlValidationContext } from "./xml/xml-source-validation.js";
import { readZipEntries } from "./archive/zip-directory.js";
import type { ZipEntry } from "./archive/zip-directory.js";
import { readZipEntryBuffer } from "./archive/zip-entry.js";
import { findZipEndOfCentralDirectoryOffset } from "./archive/zip64.js";
import {
    isSafeRelativeArchivePath,
    normalizeZipEntryPath
} from "./archive/archive-input.js";
import {
    DEFAULT_PARTICIPANT_ACCESS_TIME_ZONE,
    normalizeParticipantAccessBoundary
} from "./participant-access-window.js";
import {
    assembleSourcePackageArchive
} from "./source/source-assembly.js";
import { decodePersistedSourceDocument } from "./source/source-document.js";
import { createWorkspaceSourcePackageReferenceRevision } from "./source/workspace-dependency-revision.js";
import { createAdminAudit } from "./admin-audit.js";
import { createAdminAuth } from "./admin-auth.js";
import { createAdminDirectory } from "./admin-directory.js";
import { hashAdminPassword, requireAdminPassword, verifyAdminPassword } from "./admin-password.js";
import { createPlatform } from "./platform.js";
import { createAttachmentServices } from "./attachment-services.js";
import { createSystemCheckCatalog } from "./system-check-catalog.js";
import { createSystemCheck } from "./system-check.js";
import { createWorkspaceReview } from "./workspace-review.js";
import { createSystemCheckReports } from "./system-check-reports.js";
import { createWorkspaceActivity } from "./workspace-activity.js";
import { createWorkspaceResults } from "./workspace-results.js";
import {
    requireActiveAdminSession,
    requireAdminRole,
    resolveAdminAccessFailureReason,
    resolveAdminAccessValidUntil
} from "./admin-access.js";
import { createApplicationSettings } from "./application-settings.js";
import { readTimeZoneParts } from "./local-time.js";
import { createMonitorRead } from "./monitor-read.js";
import {
    originalBookletRootTestletKey, resolveTimedTestletForUnit
} from "./runtime-booklet-path.js";
import { requireTenant, requireWorkspace } from "./workspace-scope.js";
import {createWorkspaceDocumentIndex} from './workspace-document-index.js';
import { createWorkspaceProjectionCache } from './workspace-projection-cache.js';
import { compareOriginalSystemCheckFiles, physicalLoginMode, physicalLoginModes } from './original-workspace-content-type.js';
import { createOriginalAssetPort } from './original-asset.js';
import { createOriginalSystemCheckPort } from './original-system-check.js';
import {
    createOriginalResourcePackages
} from './original-resource-package.js';
import { createOriginalReviewPort } from './original-review.js';
import { createOriginalPersonTest, parseOriginalTestName } from './original-test.js';
import { collectOriginalParticipantAssignments } from './original-participant-assignments.js';
import { createOriginalSessionToken, hashOriginalSessionToken, OriginalSessionTokenCollisionError } from './original-session-token.js';
import { compareOriginalParticipantGroupKeys } from './original-participant-group.js';
import { originalMonitorable } from './original-monitor-session.js';
import { createOriginalMonitorPort } from './original-monitor.js';
import { type OriginalMonitorLogin } from './original-monitor-store.js';
import { createOriginalCommandPort } from './original-command.js';
import { createOriginalUnitPort } from './original-unit.js';
import { workspaceDefinitionChoices } from './workspace-definition-choice.js';
import { createOriginalTestFiles } from './original-test-files.js';
import { createOriginalTestPort } from './original-test.js';
import { originalParticipantGroupKeysEqual as sameOriginalTestName } from './original-participant-group.js';
import { createOriginalGroupResultsPort } from './original-group-results.js';
import { createOriginalWorkspaceReportPort } from './original-workspace-reports.js';
import { createOriginalWorkspaceAdministrationPort } from './original-workspace-administration.js';
import { createOriginalTestAdministrationPort } from './original-test-administration.js';
import { selectOriginalParticipantAssignments } from './original-participant-assignments.js';
import { createOriginalSessionPort, type CompleteOriginalStudyMonitorLogin } from './original-session.js';
import { createOriginalAdminDirectoryPort } from './original-admin-directory.js';
import { createOriginalAdminPermissionsPort } from './original-admin-permissions.js';
import { createOriginalAdminSessionPort } from './original-admin-session.js';
import { createOriginalPersonNameSuffix } from './original-person-identity.js';
import { assertRuntimeAvailable, createWorkspaceFileRuntime } from "./workspace-file-runtime.js";
import { createOriginalAuthentication } from './original-authentication.js';
import { findOriginalOperationalDefinition, isOriginalOperationalLogin, selectOriginalOperationalDefinition, type OriginalOperationalDefinition } from './original-operational-login.js';
import { type SourcePackageImportMutation } from "./source-package-import.js";
import { FirstSliceError } from "./first-slice-error.js";
import { selectCurrentWorkspaceFiles } from './workspace-file-catalog.js';
import {
    randomUUID
} from "node:crypto";
export type { ActivateContentReleaseBlockedDetails } from "./ports/content-contracts.js";
export type { ActivateContentReleaseResult } from "./ports/content-contracts.js";
export type { AdminAuthPort } from "./ports/administration-contracts.js";
export type { AdminDirectoryPort } from "./ports/administration-contracts.js";
export type { ApplicationSettingsPort } from "./ports/administration-contracts.js";
export type { AttachmentPort } from "./ports/workspace-write-contracts.js";
export type { ContentIntakePort } from "./ports/content-contracts.js";
export type { ContentReleaseActivationSummary } from "./ports/content-contracts.js";
export type { CreateImportJobResult } from "./ports/content-contracts.js";
export type { FirstSliceDependencies } from "./ports/service-contracts.js";
export type { FirstSlicePorts } from "./ports/service-contracts.js";
export type { FirstSliceRepository } from "./ports/repository-contracts.js";
export type { FirstSliceServices } from "./ports/service-contracts.js";
export type { MonitorControlPort } from "./ports/monitor-contracts.js";
export type { MonitorReadPort } from "./ports/monitor-contracts.js";
export type { ParticipantRuntimePort } from "./ports/participant-contracts.js";
export type { PlatformPort } from "./ports/administration-contracts.js";
export type { ReplaceWorkspaceFileResult } from "./ports/content-contracts.js";
export type { SingleWorkspaceFileUploadResult } from "./ports/content-contracts.js";
export type { SystemCheckPort } from "./ports/workspace-write-contracts.js";
export type { UploadWorkspaceFileResult } from "./ports/content-contracts.js";
export type { WorkspaceAdminReadPort } from "./ports/workspace-read-contracts.js";
export type { WorkspaceOriginalResultArchive } from "./ports/workspace-read-contracts.js";
export type { WorkspaceResultsPort } from "./ports/workspace-write-contracts.js";
export type { WorkspaceReviewPort } from "./ports/workspace-write-contracts.js";
export { hasActiveSourcePackageReplacement } from "./source/workspace-file-projection.js";
export { projectOriginalWorkspaceFile } from "./source/workspace-file-projection.js";
export { resolveParticipantSessionValidUntil } from "./participant-expiry.js";
export { createWorkspaceSourcePackageReferenceRevision } from "./source/workspace-dependency-revision.js";
export { normalizeParticipantAccessBoundary } from "./participant-access-window.js";
export { resolveOpenMonitorBookletError } from "./monitor-booklet.js";
export * from './original-workspace-content-type.js';
export {originalPhysicalSourceIds} from './original-workspace-content-type.js';
export {readOriginalSystemCheckCollections,prepareOriginalSystemCheckEffect,transactOriginalSystemCheckCollections} from './original-system-check.js';
export type {OriginalSystemCheckSelector,OriginalSystemCheckSnapshot,OriginalSystemCheckEffect,OriginalSystemCheckRepository} from './original-system-check.js';
export type {OriginalAssetPort} from './original-asset.js';
export {originalAssetRejectionMessage} from './application-asset-image.js';
export {prepareOriginalApplicationAssets,originalApplicationAssetScope} from './original-application-asset.js';
export type {OriginalApplicationAssetIdentity,OriginalApplicationAssetSummary,OriginalApplicationAsset,OriginalApplicationAssetContext} from './original-application-asset.js';
export * from './original-review.js';
export * from './original-review-record.js';
export * from './original-review-collections.js';
export {prepareOriginalMonitorSelectedLock,changeOriginalMonitorLockCollection} from './original-monitor-lock.js';
export type {OriginalMonitorLockResult,OriginalMonitorLockTarget} from './original-monitor-lock.js';
export {originalPersonCredentialMatches} from './original-person-number.js';
export type {OriginalPersonCredentialInput} from './original-person-number.js';
export {projectOriginalPersonTestIdentity,prepareOriginalPersonTestCreation} from './original-person-tests.js';
export type {OriginalPersonTestIdentity,OriginalPersonTestScope} from './original-person-tests.js';
export type {OriginalMonitorPort} from './original-monitor.js';
export {assertOriginalMonitorActor,selectOriginalMonitorSessions,readOriginalMonitorCollections,readOriginalStudyMonitorCollections,selectOriginalStudyMonitorMembers,retainOriginalStudyMonitorMembership,recordOriginalStudyMonitorLegacyDeletion,originalStudyMonitorCollectionFiles} from './original-monitor-store.js';
export * from './original-study-monitor-registration.js';
export type {OriginalMonitorData,OriginalMonitorPerson,OriginalMonitorLogin,OriginalMonitorRepository,OriginalStudyMonitorFiles,OriginalStudyMonitorLockGroup} from './original-monitor-store.js';
export {originalMonitorable,originalMonitorGroupSelection,originalMonitorCurrentUnit,projectOriginalMonitorSession,formatOriginalMonitorSessionsJson} from './original-monitor-session.js';
export type {OriginalMonitorActor,OriginalMonitorTest,OriginalMonitorUnit,OriginalMonitorPacket} from './original-monitor-session.js';
export type {OriginalCommandPort} from './original-command.js';
export * from './original-command-queue.js';
export {parseOriginalCommandFields,prepareOriginalCommandInsert,readOriginalLastCommandId,formatOriginalCommandsJson,originalCommandFloatString,originalCommandInteger} from './original-command-codec.js';
export type {OriginalCommandFields,OriginalCommandPacket} from './original-command-codec.js';
export {decodeOriginalTestLogJson,encodeOriginalTestLogContent,parseOriginalTestLogEntries} from './original-test-log-json.js';
export {prepareOriginalTestLock,lockOriginalTestCollection} from './original-test-lock.js';
export {assertOriginalTestLogInput,prepareOriginalTestLogs,appendOriginalTestLogCollection,formatOriginalTestLogEntry} from './original-test-log.js';
export {formatOriginalUnitReadJson} from './original-unit.js';
export type {OriginalUnitPort,OriginalUnitRead} from './original-unit.js';
export {readWorkspaceUnitCollection,readOriginalUnitCollection,readOriginalUnitAttachmentCollection,mutateOriginalUnitCollection,mutateOriginalAttachmentCollection,invalidateOriginalUnitCollection} from './original-unit-collections.js';
export {prepareOriginalAttachmentResponse, indexOriginalAttachmentFiles, originalAttachmentHistoryProjector, projectOriginalAttachmentHistory, type OriginalAttachmentFileMetadata, type OriginalAttachmentMutation} from './original-attachment-response.js';
export {groupAttachmentStorageRunPrefixes} from './attachment-storage-id.js';
export {originalUnitHistoryUnavailable,assertOriginalUnitParent,assertOriginalUnitInput,assertOriginalUnitRecord,originalUnitParentMatches,originalUnitRecordKey,selectOriginalUnitName,prepareOriginalUnitMutation,patchOriginalUnitState,patchOriginalUnitParts} from './original-unit-record.js';
export type {OriginalUnitScope,OriginalUnitInput,OriginalUnitEffect,OriginalUnitTransform} from './original-unit-record.js';
export {originalUnitDelivery,prepareOriginalUnitDelivery} from './original-unit-delivery.js';
export type {OriginalUnitDelivery} from './original-unit-delivery.js';
export {originalTestDelivery,prepareOriginalNativeDelivery} from './original-native-delivery.js';
export {readOriginalNativeStateBase} from './original-native-write-state.js';
export type {OriginalNativeDelivery} from './original-native-delivery.js';
export type {OriginalTestLogInput} from './original-test-log.js';
export {preserveOriginalTestState} from './original-test-state.js';
export {encodeOriginalReportJson} from './original-workspace-report-wire.js';
export {formatOriginalTestReadJson,type OriginalTestRead} from './original-test.js';
export {selectOwnedOriginalTestNumber} from './original-test-number.js';
export {prepareOriginalWorkspaceNumber,type OriginalWorkspaceNumberScope,type OriginalWorkspaceNumberRecord} from './original-workspace-number.js';
export {assertOriginalTestState,parseOriginalTestStatePatch,applyOriginalTestStatePatch,originalPhpMap} from './original-test-state.js';
export {parseOriginalTestName} from './original-test.js';
export type {OriginalTestPort} from './original-test.js';
export {prepareOriginalPersonNumber,selectOriginalPersonNumber,validateOriginalPersonNumbers} from './original-person-number.js';
export type {OriginalPersonNumberScope,OriginalPersonNumberRecord} from './original-person-number.js';
export {prepareOriginalTestNumber, assertOriginalTestCreationCandidate} from './original-test-number.js';
export type {OriginalTestNumberRun, OriginalTestNumberScope, OriginalTestNumberRecord, OriginalTestNumberInput} from './original-test-number.js';
export {assertResultArtifactParent, guardResultArtifactCollections, activityResultParent, attachmentResultParent, resultParentUnavailable, type ResultArtifactParent} from './result-artifact-parent.js';
export {prepareOriginalGroupDeletionInput, selectOriginalGroupDeletionKeys, deleteOriginalGroupsFromCollections, attachmentTestRunId} from './original-group-deletion.js';
export type {OriginalGroupDeletionInput, OriginalGroupDeletionResult} from './original-group-deletion.js';
export {projectOriginalGroupResultInventory, readOriginalGroupResultCollections} from './original-group-results.js';
export {deleteGroupResultsFromCollections, requireCurrentGroupResultsDeletion} from './group-results-deletion.js';
export type {OriginalGroupResultInventory} from './original-group-results.js';
export {projectOriginalResultTest} from './original-group-results.js';
export type {OriginalResultNativeUnit, OriginalResultTest} from './original-group-results.js';
export {prepareOriginalTestSelection,prepareOriginalTestDeletionInput,selectOriginalTestDeletion,deleteOriginalSelectedTestsFromCollections} from './original-test-deletion.js';
export type {OriginalTestSelection,OriginalTestDeletionInput,OriginalTestDeletionResult} from './original-test-deletion.js';
export {selectOriginalReportParents,projectOriginalWorkspaceReport,assertOriginalReportRowCount,readOriginalWorkspaceReportCollections,originalReportUnitIdentity,originalReportFormat,originalReportQuery} from './original-workspace-reports.js';
export type {OriginalReportMetadata,OriginalReportParent,OriginalReportRun,OriginalReportFamily,OriginalReportRequest,OriginalWorkspaceReportSnapshot,OriginalReportStoredUnit,OriginalReportStoredReview} from './original-workspace-reports.js';
export {assertOriginalWorkspaceWrite,guardOriginalWorkspaceWriteCollections,originalWorkspaceWriteSqlSnapshot,
  originalWorkspaceFileMutationActive,originalWorkspaceFileMutationLifetimeMs} from './original-workspace-write.js';
export type {OriginalWorkspaceWriteAuthority,OriginalWorkspaceWriteSnapshot,OriginalWorkspaceFileMutation} from './original-workspace-write.js';
export {findOriginalWorkspaceFile, projectOriginalWorkspaceFileDigests, readOriginalWorkspaceFileSelection} from './original-workspace-files.js';
export {deleteOriginalWorkspaceFiles, readOriginalWorkspaceFileDeletion} from './original-workspace-file-deletion.js';
export {deleteOriginalSystemCheckReportEventsFromCollections} from './original-system-check.js';
export {prepareOriginalSystemCheckReportSelection} from './original-workspace-administration.js';
export {readOriginalWorkspaceAdministrationCollection,parseOriginalWorkspaceNumber,originalExplicitWorkspaceAccess,prepareOriginalNativeTestSelection,prepareOriginalNativeGroupSelection} from './original-workspace-administration.js';
export type {OriginalWorkspaceAdministrationScope,OriginalWorkspaceAdministrationPort} from './original-workspace-administration.js';
export {projectOriginalTestAdministrationRun,projectOriginalTestAdministrationInventory,readOriginalTestAdministrationCollections,projectOriginalTestAdministration,formatOriginalTestAdministrationJson} from './original-test-administration.js';
export type {OriginalTestAdministrationInventory,OriginalTestAdministrationGroup} from './original-test-administration.js';
export {projectOriginalSessionTest} from './original-session.js';
export type {OriginalSessionTest} from './original-session.js';
export {validateOriginalAdminRoleChanges} from './original-admin-permissions.js';
export {originalDirectoryModification} from './original-admin-directory.js';
export {validateOriginalWorkspaceDirectoryEffect,originalAdministrationWorkspaceTenantKey} from './original-workspace-directory.js';
export {validateOriginalAdminLifecycleEffect} from './original-admin-lifecycle.js';
export {validateOriginalAdminDeletionEffect} from './original-admin-deletion.js';
export {validateOriginalWorkspaceDeletionEffect} from './original-workspace-deletion.js';
export {deleteWorkspaceCollections,workspaceDeletionScopeExists} from './workspace-deletion-collections.js';
export type {OriginalDirectoryFile,OriginalDirectoryFileEvent,OriginalAdminDirectoryPort} from './original-admin-directory.js';
export {assertOriginalAdminNameAvailable,originalAdminMetadataAllowed,selectOriginalAdminIdentity,originalAdminFailureBucket,prepareOriginalAdminNumber,originalAdminNumber,formatOriginalAdminAccessSet} from './original-admin-session.js';
export type {OriginalAdminNumber,OriginalAdminSelector,OriginalAdminSessionSnapshot,OriginalAdminSessionEffect,OriginalAdminSessionRepository,OriginalAdminSessionPort} from './original-admin-session.js';
export {mutateOriginalAdminCollections} from './original-admin-collection.js';
export type {OriginalSessionPort, OriginalAccessSet} from './original-session.js';
export {prepareOriginalParticipantSession,createOriginalPersonNameSuffix,resolveOriginalPerson,assertOriginalPersonUnique,projectOriginalPersonSessions,projectOriginalPersonRuns,projectOriginalLoginMode,withOriginalTestRunMode,OriginalPersonIdentityConflictError} from './original-person-identity.js';
export {workspaceFileActivityTypes, workspaceSnapshotDocumentIds, type WorkspaceSnapshotDocuments} from "./workspace-file-snapshot.js";
export { originalParticipantGroupKeysEqual, prepareOriginalParticipantGroup } from "./original-participant-group.js";
export {prepareOriginalLoginBinding, type OriginalLoginBindingInput} from './original-login-binding.js';
export {prepareOriginalSessionToken, selectOriginalSessionToken, originalSessionTokenKey, hashOriginalSessionToken,
  createOriginalSessionToken, OriginalSessionTokenCollisionError} from './original-session-token.js';
export type {OriginalSessionToken, OriginalSessionTokenRepository} from './original-session-token.js';
export {prepareOriginalOperationalLogins,projectOriginalOperationalModes} from './original-operational-login.js';
export type {OriginalOperationalLogin} from './original-operational-login.js';
export type {OriginalAuthenticationPort, OriginalAuthenticationState} from './original-authentication.js';
export type {WorkspaceFilePublicationInput} from "./workspace-file-publication.js";
export { isOriginalDependencyChoiceRelease, prepareSourcePackageImportMutation, reclaimOriginalFileImportReservations, sourcePackageImportActivityIds, sourcePackageImportActivityTypes } from "./source-package-import.js";
export {createWorkspaceFilePublicationRevision,prepareWorkspaceFilePublication} from "./workspace-file-publication.js";
export {createContentReleaseActivationRevision,prepareContentReleaseActivation} from "./content-release-activation.js";
export { FirstSliceError } from "./first-slice-error.js";
export { prepareApplicationAssetDeletion, validateApplicationAssetReferences, readOriginalAssetAssignmentLayers } from "./application-asset-mutation.js";
export type { ApplicationAssetDeletionInput, ApplicationAssetDeletionContext, ApplicationAssetAssignmentRow } from "./application-asset-mutation.js";
export { prepareParticipantRunMutation } from "./participant-run-mutation.js";
export type { ParticipantRunMutationInput, ParticipantRunMutationContext,
  ParticipantRunMutationEffect, ParticipantRunMutationResult } from "./participant-run-mutation.js";

import {
    createParticipantAccessService
} from "./participant-access.js";
export { selectParticipantAssignmentRun, prepareParticipantAssignmentRunCreation } from "./participant-assignment-runs.js";
export type { ParticipantAssignmentRunInitializer, ParticipantAssignmentRunCreationEffect } from "./participant-assignment-runs.js";
export { prepareParticipantControllerActivation, ParticipantControllerActivationError,
  type ParticipantControllerActivationInput, type ParticipantControllerActivationResult } from "./participant-controller-activation.js";
export { appendParticipantRunCommand, acknowledgeParticipantRunCommand,
  matchesParticipantRunCommandScope, prepareParticipantRunCommandApplication } from "./participant-run-commands.js";
export { transitionParticipantPresence, canStreamParticipantRun, PARTICIPANT_PRESENCE_LEASE_MS,
  PARTICIPANT_PRESENCE_MAX_CONNECTIONS } from "./participant-presence.js";
export type { ParticipantPresence, ParticipantPresenceMutation,
  ParticipantPresenceTransition } from "./participant-presence.js";
export {
  originalXmlSchemaPolicy, originalXmlSchemaVersions,
  prepareOriginalXmlSchemaValidator
} from "./original-xml-schema.js";
export type { XmlSchemaProfile } from "./original-xml-schema.js";
export type {
  ParticipantAccessCredential,
  ParticipantAccessRepository
} from "./participant-access.js";

import {
    adminPasswordPolicy
} from "@testcenter-rewrite-app/contracts";
import {
    participantExecutionModeDefinitions
} from "@testcenter-rewrite-app/domain";
import type {
    ContentReleaseBookletEntry, ParticipantSession, SourcePackage, Workspace, WorkspaceActivityEvent
} from "@testcenter-rewrite-app/domain";


export const firstSliceUseCases = {
  getApplicationSettings: "GetApplicationSettings",
  updateApplicationSettings: "UpdateApplicationSettings",
  patchOriginalApplicationSettings: "PatchOriginalApplicationSettings",
  listAttachments: "ListAttachments",
  getAttachment: "GetAttachment",
  uploadAttachmentFile: "UploadAttachmentFile",
  getAttachmentFile: "GetAttachmentFile",
  deleteAttachmentFile: "DeleteAttachmentFile",
  bootstrapAdminUser: "BootstrapAdminUser",
  adminSignIn: "AdminSignIn",
  getAdminCurrentSession: "GetAdminCurrentSession",
  listAdminSessions: "ListAdminSessions",
  revokeAdminSession: "RevokeAdminSession",
  revokeAdminSessions: "RevokeAdminSessions",
  adminSignOut: "AdminSignOut",
  changeAdminPassword: "ChangeAdminPassword",
  listAdminUsers: "ListAdminUsers",
  createAdminUser: "CreateAdminUser",
  updateAdminUser: "UpdateAdminUser",
  resetAdminUserPassword: "ResetAdminUserPassword",
  assignAdminRole: "AssignAdminRole",
  revokeAdminRole: "RevokeAdminRole",
  listAdminAuditEvents: "ListAdminAuditEvents",
  listTenants: "ListTenants",
  exportTenantsCsv: "ExportTenantsCsv",
  createTenant: "CreateTenant",
  listWorkspaces: "ListWorkspaces",
  exportWorkspacesCsv: "ExportWorkspacesCsv",
  createWorkspace: "CreateWorkspace",
  updateWorkspace: "UpdateWorkspace",
  getWorkspaceOverview: "GetWorkspaceOverview",
  getWorkspaceFileContext: "GetWorkspaceFileContext",
  exportWorkspaceOverviewCsv: "ExportWorkspaceOverviewCsv",
  getStudyMonitorSummary: "GetStudyMonitorSummary",
  getStudyMonitorParticipantMatrix: "GetStudyMonitorParticipantMatrix",
  getStudyMonitorParticipantDetail: "GetStudyMonitorParticipantDetail",
  getStudyMonitorGroupDetail: "GetStudyMonitorGroupDetail",
  getStudyMonitorBookletDetail: "GetStudyMonitorBookletDetail",
  getStudyMonitorUnitDetail: "GetStudyMonitorUnitDetail",
  getStudyMonitorRunDetail: "GetStudyMonitorRunDetail",
  listWorkspaceActivityEvents: "ListWorkspaceActivityEvents",
  exportLogCsv: "ExportLogCsv",
  exportStudyMonitorCsv: "ExportStudyMonitorCsv",
  exportStudyMonitorParticipantMatrixCsv: "ExportStudyMonitorParticipantMatrixCsv",
  exportStudyMonitorRunCsv: "ExportStudyMonitorRunCsv",
  exportOpenRunsCsv: "ExportOpenRunsCsv",
  exportParticipantRosterCsv: "ExportParticipantRosterCsv",
  getSourcePackageDetail: "GetSourcePackageDetail",
  getSourcePackageDeletionReadiness: "GetSourcePackageDeletionReadiness",
  listSourcePackages: "ListSourcePackages",
  getWorkspaceFileCatalog: "GetWorkspaceFileCatalog",
  exportSourcePackagesCsv: "ExportSourcePackagesCsv",
  createSourcePackage: "CreateSourcePackage",
  assembleSourcePackages: "AssembleSourcePackages",
  createImportJob: "CreateImportJob",
  retrySourcePackageImport: "RetrySourcePackageImport",
  replaceSourcePackage: "ReplaceSourcePackage",
  deleteSourcePackage: "DeleteSourcePackage",
  getImportJobDetail: "GetImportJobDetail",
  listParticipantSessions: "ListParticipantSessions",
  getParticipantSessionDetail: "GetParticipantSessionDetail",
  listDetailedResponses: "ListDetailedResponses",
  listReviews: "ListReviews",
  createReview: "CreateReview",
  updateReview: "UpdateReview",
  deleteReview: "DeleteReview",
  exportReviewCsv: "ExportReviewCsv",
  deleteGroupResults: "DeleteGroupResults",
  exportResponseCsv: "ExportResponseCsv",
  exportOriginalResultArchive: "ExportOriginalResultArchive",
  getContentReleaseActivationReadiness: "GetContentReleaseActivationReadiness",
  listImportJobs: "ListImportJobs",
  exportImportJobsCsv: "ExportImportJobsCsv",
  listContentReleases: "ListContentReleases",
  exportContentReleasesCsv: "ExportContentReleasesCsv",
  getContentReleaseDetail: "GetContentReleaseDetail",
  activateContentRelease: "ActivateContentRelease",
  participantSignIn: "ParticipantSignIn",
  getParticipantRuntimeState: "GetParticipantRuntimeState",
  getParticipantCurrentRunState: "GetParticipantCurrentRunState",
  getParticipantDebugState: "GetParticipantDebugState",
  participantLaunch: "ParticipantLaunch",
  resumeParticipantSession: "ResumeParticipantSession",
  saveTestRunProgress: "SaveTestRunProgress",
  listParticipantReviews: "ListParticipantReviews",
  createParticipantReview: "CreateParticipantReview",
  updateParticipantReview: "UpdateParticipantReview",
  deleteParticipantReview: "DeleteParticipantReview",
  resumeTestRun: "ResumeTestRun",
  completeTestRun: "CompleteTestRun",
  listOpenMonitorRuns: "ListOpenMonitorRuns",
  issueMonitorRunCommand: "IssueMonitorRunCommand"
} as const;

const ADMIN_SESSION_TTL_MS = 12 * 60 * 60 * 1_000;
const DEFAULT_ADMIN_LOGIN_MAX_FAILURES = 5;
const DEFAULT_ADMIN_LOGIN_FAILURE_WINDOW_MS = 30 * 60 * 1_000;

// Every store calls this while holding the existing import lock, before
// publication, source, job or event writes. The event by itself is not a
// substitute for the live workspace revision or the explicit selection.
export function matchesWorkspaceDependencyRevision(
  current: {sourcePackages: SourcePackage[]; activityEvents: WorkspaceActivityEvent[]},
  mutation: Extract<SourcePackageImportMutation,{kind:'complete'}>
): boolean {
  if (createWorkspaceSourcePackageReferenceRevision(current) !== mutation.expectedDependencyRevision) return false;
  const revision = mutation.originalDependencyChoice?.definitionRevision;
  const edge = mutation.activityEvents.find(event => event.eventType === 'source_package_assembled')?.details.originalDependencyChoice;
  if (revision === undefined) return !(edge && typeof edge === 'object' && 'definitionRevision' in edge);
  const root = mutation.updatedSource;
  const files = selectCurrentWorkspaceFiles(current.sourcePackages,current.activityEvents)
    .map(file => file.sourcePackageId === root.sourcePackageId ? root : file);
  const choices = workspaceDefinitionChoices(files,[...current.activityEvents,...mutation.activityEvents]);
  return choices.get(root.sourcePackageId)?.definitionRevision === revision;
}

export function isRetainedWorkspaceRemoval(input: Parameters<FirstSliceRepository['deleteSourcePackageAggregate']>[0]): boolean {
  const event = input.deletionActivityEvent;
  if (event?.eventType !== 'workspace_file_removed') return false;
  if (!input.authority || input.expectedImportJobIds.length || input.expectedContentReleaseIds.length ||
      event.tenantId !== input.tenantId || event.workspaceId !== input.workspaceId || event.subjectId !== input.sourcePackageId ||
      !Array.isArray(event.details.retainedAssemblyIds) || !event.details.retainedAssemblyIds.length) {
    throw new Error('Invalid retained workspace removal.');
  }
  return true;
}

export const createFirstSliceServices = (
  dependencies: FirstSliceDependencies
): FirstSliceServices => {
  const repository = dependencies.repository;
  const xmlValidationContext: XmlValidationContext = {
    profile: dependencies.xmlSchemaProfile ?? "original-19",
    validateSchema: dependencies.originalXmlSchemaValidator
  };
  const idGenerator = dependencies.idGenerator ?? randomUUID;
  const rawNow = dependencies.now ?? (() => new Date().toISOString());
  let lastTimestampMs = 0;
  const now = (): string => {
    const rawTimestamp = rawNow();
    const timestampMs = Date.parse(rawTimestamp);
    if (!Number.isFinite(timestampMs)) {
      return rawTimestamp;
    }

    const nextTimestampMs = Math.max(timestampMs, lastTimestampMs + 1);
    lastTimestampMs = nextTimestampMs;
    return new Date(nextTimestampMs).toISOString();
  };
  const compileOriginalWorkspaceFiles = (sources: SourcePackage[], scope: Pick<Workspace, "tenantId" | "workspaceId">,
    fileName = 'workspace-files.zip') => {
    const {archive, members} = assembleSourcePackageArchive(sources, true);
    const sourcePackage: SourcePackage = {sourcePackageId: idGenerator(), tenantId: scope.tenantId,
      workspaceId: scope.workspaceId, fileName, mediaType: 'application/zip',
      contentStructure: null, sourceDocument: 'data:application/zip;base64,' + archive.toString('base64'),
      status: 'accepted', uploadedAt: now()};
    return {sourcePackage, ...buildRuntimeSnapshot(sourcePackage, xmlValidationContext),
      members: members.map(member => ({sourcePackageId: member.sourcePackageId, fileName: member.fileName, sizeBytes: member.bytes.length}))};
  };
  const projectWorkspaceFile = projectOriginalWorkspaceFile;
  const documents = createWorkspaceDocumentIndex(repository, projectWorkspaceFile);
  const workspaceFiles = createWorkspaceFileRuntime({repository, documents, now, id: idGenerator,
    project: source => projectWorkspaceFile(source), compile: compileOriginalWorkspaceFiles});
  const getWorkspaceFileContext: WorkspaceAdminReadPort['getWorkspaceFileContext'] = async input => {
    const tenant = await requireTenant(repository, input.tenantKey);
    const workspace = await requireWorkspace(repository, input.tenantKey, input.workspaceKey);
    return {tenant, workspace};
  };
  const { requireRuntimeContentRelease, listRuntimeContentReleases } = createRuntimeReleases({ repository, workspaceFiles });
  const serializeTestRunMutation = createRunMutationQueue();
  const adminSessionTtlMs = dependencies.adminSessionTtlMs ?? ADMIN_SESSION_TTL_MS;
  const adminLoginMaxFailures =
    dependencies.adminLoginMaxFailures ?? DEFAULT_ADMIN_LOGIN_MAX_FAILURES;
  const adminLoginFailureWindowMs =
    dependencies.adminLoginFailureWindowMs ??
    DEFAULT_ADMIN_LOGIN_FAILURE_WINDOW_MS;
  const configuredAdminPasswordPolicy =
    dependencies.adminPasswordPolicy ?? adminPasswordPolicy;
  const participantAccessTimeZone =
    dependencies.participantAccessTimeZone ??
    DEFAULT_PARTICIPANT_ACCESS_TIME_ZONE;
  const participantLoginMaxFailures =
    dependencies.participantLoginMaxFailures ??
    DEFAULT_PARTICIPANT_LOGIN_MAX_FAILURES;
  const participantLoginFailureWindowMs =
    dependencies.participantLoginFailureWindowMs ??
    DEFAULT_PARTICIPANT_LOGIN_FAILURE_WINDOW_MS;
  const requireLoginPassword = dependencies.requireLoginPassword ?? false;
  if (typeof requireLoginPassword !== "boolean") {
    throw new Error("requireLoginPassword must be a boolean.");
  }
  if (!Number.isInteger(adminLoginMaxFailures) || adminLoginMaxFailures <= 0) {
    throw new Error("adminLoginMaxFailures must be a positive integer.");
  }
  if (
    !Number.isInteger(adminLoginFailureWindowMs) ||
    adminLoginFailureWindowMs <= 0
  ) {
    throw new Error("adminLoginFailureWindowMs must be a positive integer.");
  }
  if (
    !Number.isInteger(configuredAdminPasswordPolicy.minimumLength) ||
    configuredAdminPasswordPolicy.minimumLength < 1 ||
    configuredAdminPasswordPolicy.minimumLength >
      configuredAdminPasswordPolicy.maximumLength ||
    configuredAdminPasswordPolicy.maximumLength !==
      adminPasswordPolicy.maximumLength
  ) {
    throw new Error(
      `adminPasswordPolicy minimumLength must be an integer from 1 through ${adminPasswordPolicy.maximumLength}.`
    );
  }
  if (
    typeof configuredAdminPasswordPolicy.pattern !== "string" ||
    configuredAdminPasswordPolicy.pattern === "" ||
    configuredAdminPasswordPolicy.pattern.length > 1_024
  ) {
    throw new Error(
      "adminPasswordPolicy pattern must contain between 1 and 1024 characters."
    );
  }
  try {
    new RegExp(configuredAdminPasswordPolicy.pattern);
  } catch {
    throw new Error("adminPasswordPolicy pattern must be a valid regular expression.");
  }
  if (
    !Number.isInteger(participantLoginMaxFailures) ||
    participantLoginMaxFailures <= 0
  ) {
    throw new Error("participantLoginMaxFailures must be a positive integer.");
  }
  if (
    !Number.isInteger(participantLoginFailureWindowMs) ||
    participantLoginFailureWindowMs <= 0
  ) {
    throw new Error("participantLoginFailureWindowMs must be a positive integer.");
  }
  try {
    readTimeZoneParts(Date.now(), participantAccessTimeZone);
  } catch {
    throw new Error(
      `Invalid participant access timezone '${participantAccessTimeZone}'.`
    );
  }

  const workspaceActivity = createWorkspaceActivity({ repository, now, idGenerator });
  const { buildWorkspaceActivity, recordWorkspaceActivity } = workspaceActivity;

  const sourceIdentityChecks = createSourceIdentityChecks({ repository });
  const {
    assertTenantTesttakersIdentitiesAvailable,
    assertWorkspaceSourcePackageIdentitiesAvailable
  } = sourceIdentityChecks;

  const { buildParticipantTestLogs } = createParticipantLogBuilder({ now, idGenerator });

  const {
    requireAccessibleParticipantSession,
    requireParticipantReleaseOrigin,
    requireParticipantContentRelease
  } = createParticipantSessions({ repository, now, projectRelease: workspaceFiles.projectRelease });

  const {
    requireParticipantReviewContext,
    requireParticipantOwnedReview,
    resolveParticipantReviewReviewerId
  } = createParticipantReviewAccess({
    repository,
    requireAccessibleParticipantSession,
    requireRuntimeContentRelease
  });

  const {
    prepareEffectiveTestletTimerState,
    persistEffectiveTestletTimerState,
    orderedParticipantResponse,
    projectCompletedParticipantSession,
    mutateRuntimeRun
  } = createRunMutations({
    repository,
    now,
    requireRuntimeContentRelease,
    buildParticipantTestLogs,
    buildWorkspaceActivity
  });

  const {
    readRosterCatalog,
    readPhysicalRoster,
    physicalRosterConflict,
    importParticipantRosterDocumentsForWorkspace
  } = createRosterImport({
    repository,
    xmlValidationContext,
    now,
    idGenerator,
    participantAccessTimeZone,
    requireLoginPassword,
    projectWorkspaceFile,
    recordWorkspaceActivity
  });

  const { recordAdminAuditEvent } = createAdminAudit({ repository, idGenerator, now });

  const importJobs = createImportJobs({
    repository,
    xmlValidationContext,
    now,
    idGenerator,
    buildWorkspaceActivity,
    readPhysicalRoster,
    physicalRosterConflict,
    importParticipantRosterDocumentsForWorkspace
  });
  const { startSourcePackageImport, createImportJobWithRelease } = importJobs;

  const systemCheckCatalog = createSystemCheckCatalog({
    repository,
    workspaceFiles,
    listRuntimeContentReleases,
    projectWorkspaceFile: projectOriginalWorkspaceFile
  });
  const { currentSystemCheckFiles, requireWorkspaceSystemCheck } = systemCheckCatalog;

  const systemCheckReports = createSystemCheckReports({ repository, participantAccessTimeZone });
  const { normalizeSystemCheckReportEntries, formatLegacySystemCheckDate } = systemCheckReports;

  const { launchParticipantRun } = createParticipantLaunch({
    repository,
    now,
    idGenerator,
    requireAccessibleParticipantSession,
    requireParticipantContentRelease,
    buildWorkspaceActivity,
    buildParticipantTestLogs
  });
  const readWorkspaceZipEntry = (zip:Buffer,entry:ZipEntry,limit:number) =>
    readZipEntryBuffer(zip,entry,limit,true);
  const originalResourcePackages=createOriginalResourcePackages({decode:decodePersistedSourceDocument,
    entries:readZipEntries,read:readWorkspaceZipEntry,safe:isSafeRelativeArchivePath,normalize:normalizeZipEntryPath,
    comment:bytes=>{
      const offset=findZipEndOfCentralDirectoryOffset(bytes);
      return offset<0?'':bytes.subarray(offset+22,offset+22+bytes.readUInt16LE(offset+20)).toString('utf8');
    }});
  const originalTestFiles=createOriginalTestFiles({repository,documents,project:projectWorkspaceFile,decode:decodePersistedSourceDocument,
    originalUiVersion:dependencies.originalUiVersion,
    readPackage:(source,path)=>originalResourcePackages.read(source,path)});
  const dependencyChoices = createWorkspaceDependencyChoices({
    repository,
    xmlValidationContext,
    now,
    projectWorkspaceFile,
    workspaceFiles,
    compileOriginalWorkspaceFiles,
    startSourcePackageImport,
    buildWorkspaceActivity
  });
  const { readOriginalWorkspaceDependencyChoices } = dependencyChoices;
  const fileChanges = createWorkspaceFileChanges({
    repository,
    xmlValidationContext,
    now,
    idGenerator,
    projectWorkspaceFile,
    workspaceFiles,
    dependencies,
    originalResourcePackages,
    readPhysicalRoster,
    physicalRosterConflict,
    importParticipantRosterDocumentsForWorkspace,
    assertWorkspaceSourcePackageIdentitiesAvailable,
    assertTenantTesttakersIdentitiesAvailable,
    createImportJobWithRelease,
    readOriginalWorkspaceDependencyChoices
  });
  const { uploadPhysicalWorkspaceFile } = fileChanges;
  const uploads = createWorkspaceUploads({
    repository,
    xmlValidationContext,
    now,
    projectWorkspaceFile,
    workspaceFiles,
    dependencies,
    requireLoginPassword,
    readWorkspaceZipEntry,
    uploadPhysicalWorkspaceFile
  });;

  const { authenticateParticipantCredentials, signInParticipant } = createParticipantLogin({
    repository,
    now,
    idGenerator,
    recordWorkspaceActivity,
    participantLoginMaxFailures,
    participantLoginFailureWindowMs,
    requireLoginPassword
  });

  const participantAccess = createParticipantAccessService({
    repository, getAccessibleSession: requireAccessibleParticipantSession,
    invalidAccess: () => new FirstSliceError(401, 'participant_session_invalid', 'Participant access is invalid or has expired.'),
    now, allowLegacySessionIds: true
  });
  // Only immutable mode provenance is cached. Credentials, roles, time windows
  // and active tenant/workspace state are evaluated on every request.
  const loginModes = createWorkspaceProjectionCache<ReturnType<typeof physicalLoginModes>>(4 * 1024 * 1024);
  const operationalDefinition = async (scope:{tenantId:string;workspaceId:string},loginKey:string) => {
    const version = await repository.getWorkspaceFileVersion?.(scope.tenantId, scope.workspaceId);
    let modes = loginModes.get(scope, version);
    if (modes === undefined) {
      modes = physicalLoginModes(await readRosterCatalog(scope), projectWorkspaceFile);
      if (version) loginModes.set(scope, version, modes, Buffer.byteLength(JSON.stringify([...(modes ?? [])])));
    }
    const physical = physicalLoginMode(modes, loginKey);
    if(physical.managed&&physical.mode===null)throw new FirstSliceError(410,'original_login_gone','The Original login is no longer available.');
    const operational=await findOriginalOperationalDefinition(repository,scope,loginKey,value=>normalizeParticipantAccessBoundary(value,participantAccessTimeZone));
    if(physical.managed&&(operational?physical.mode!==operational.definition.originalOperationalMode:['monitor-group','monitor-study','sys-check-login'].includes(physical.mode!)))throw new FirstSliceError(410,'original_login_gone','The Original login mode is no longer available.');
    return operational;
  };
  const activeNativeWorkspace = async (scope:{tenantId:string;workspaceId:string}) => {
    const tenant=(await repository.listTenants()).find(row=>row.tenantId===scope.tenantId&&row.status==='active');
    return tenant?(await repository.listWorkspacesByTenantId(tenant.tenantId)).find(row=>row.workspaceId===scope.workspaceId&&row.status==='active'):undefined;
  };
  const nativeAccess = createParticipantAccessService({repository,now,allowLegacySessionIds:false,
    invalidAccess:()=>new FirstSliceError(401,'original_session_invalid','The Original session token is invalid.'),
    async getAccessibleSession(id){
      const person=await repository.getParticipantSessionById(id);
      if(!person||person.originalLoginKey===undefined)throw new FirstSliceError(401,'original_session_invalid','The Original session token is invalid.');
      if(!await activeNativeWorkspace(person))throw new FirstSliceError(410,'original_login_gone','The Original workspace is no longer available.');
      const operational=await operationalDefinition(person,person.originalLoginKey);
      if(!operational){
        if(person.originalOperationalMode!==undefined)throw new FirstSliceError(410,'original_login_gone','The Original login is no longer available.');
        return requireAccessibleParticipantSession(id);
      }
      const binding=(await repository.listOriginalLoginBindingsByWorkspace(person.tenantId,person.workspaceId, person.originalLoginKey)).find(row=>row.loginKey===person.originalLoginKey);
      if(!binding)throw new FirstSliceError(410,'original_login_gone','The Original login is no longer available.');
      if(operational.definition.groupLabel==='')throw new FirstSliceError(500,'original_group_label_invalid','The imported Original group label is empty.');
      assertParticipantAccessWindow(operational.definition,now(),person.validUntil);
      const result={...person,groupKey:binding.groupKey,originalOperationalMode:operational.definition.originalOperationalMode};delete result.executionMode;return result;
    }
  });
  const enterOperational = async (principal:import('./original-authentication.js').OriginalAuthenticationPrincipal,code:string):Promise<ParticipantSession> => {
    if(!isOriginalOperationalLogin(principal.rosterEntry))throw new Error('An operational principal is required.');
    if(code!=='')throw new FirstSliceError(403,'participant_code_invalid','The operational native Login has no assigned person code.');
    const timestamp=now(),entry=principal.rosterEntry;
    const candidate:ParticipantSession={participantSessionId:idGenerator(),tenantId:principal.workspace.tenantId,workspaceId:principal.workspace.workspaceId,
      contentReleaseId:null,loginKey:entry.loginKey,groupKey:principal.binding.groupKey,originalLoginKey:entry.loginKey,
      originalNameSuffix:createOriginalPersonNameSuffix('',entry.originalOperationalMode==='sys-check-login'),originalOperationalMode:entry.originalOperationalMode,participantCode:'',status:'signed_in',createdAt:timestamp,
      validUntil:resolveParticipantSessionValidUntil(entry,timestamp)};
    assertParticipantAccessWindow(entry,timestamp,candidate.validUntil);
    const result=await repository.resolveOriginalParticipantSession(candidate,person=>assertParticipantAccessWindow(entry,timestamp,person.validUntil));
    if(!result)throw new FirstSliceError(409,'original_login_scope_changed','The Original login scope changed during authentication.');
    return result.participantSession;
  };
  const currentOriginalBooklet=async(person:ParticipantSession,fileId:string)=>{
    const current=await workspaceFiles.read(person);
    const booklet=current.compilation?.runtimeSnapshot?.bookletEntries.find(entry=>sameOriginalTestName(entry.bookletKey,fileId));
    if(!booklet)throw new FirstSliceError(404,'original_booklet_unavailable','No Booklet with id `'+fileId+'` found on workspace `'+person.workspaceId+'`!');
    const release = await requireParticipantReleaseOrigin(person);
    if (release.runtimeSnapshot.workspaceFilePublication) assertRuntimeAvailable(current);
    return {booklet, contentReleaseId: release.contentReleaseId};
  };
  const originalMonitorGroupClaims = (entry: OriginalOperationalDefinition, members: readonly OriginalMonitorLogin[]) => {
    if (entry.originalOperationalMode === 'sys-check-login') return [];
    const groups = entry.originalOperationalMode === 'monitor-group' ?
      [{groupKey: entry.groupKey, groupLabel: entry.groupLabel ?? entry.groupKey, validFrom: undefined, validTo: undefined}] :
      members.map(member => ({groupKey: member.groupKey, groupLabel: member.groupLabel ?? '', validFrom: member.validFrom, validTo: member.validTo}))
        .sort((a, b) => compareOriginalParticipantGroupKeys(a.groupLabel, b.groupLabel));
    const current = new Map(groups.map(group => [group.groupKey, group]));
    const toWholeSeconds = (timestamp: string) => Math.floor(Date.parse(timestamp) / 1000) * 1000;
    const clock = toWholeSeconds(now());
    const profiles = entry.originalMonitorProfiles?.map(profile => ({profileId: profile.id, label: profile.label})) ?? entry.monitorProfiles;
    return [...current.values()].flatMap(group => {
      const from = normalizeParticipantAccessBoundary(group.validFrom, participantAccessTimeZone);
      const to = normalizeParticipantAccessBoundary(group.validTo, participantAccessTimeZone);
      const flags: {expired?: number; scheduled?: number} = to && clock > toWholeSeconds(to) ? {expired: toWholeSeconds(to)} :
        from && clock < toWholeSeconds(from) ? {scheduled: toWholeSeconds(from)} : {};
      const base = {id: group.groupKey, type: 'testGroupMonitor' as const, label: group.groupLabel};
      return profiles.length ? profiles.map(profile => ({...base, flags: {...flags, profile: profile.profileId, subLabel: profile.label}})) :
        [{...base, flags: Object.keys(flags).length ? flags : [] as []}];
    });
  };
  const materializeOriginalMonitor = async (actor: ParticipantSession, completeStudyLogin: CompleteOriginalStudyMonitorLogin) => {
    if(actor.originalOperationalMode!=='monitor-group'&&actor.originalOperationalMode!=='monitor-study')return;
    const current=await operationalDefinition(actor,actor.originalLoginKey!);
    const binding=(await repository.listOriginalLoginBindingsByWorkspace(actor.tenantId,actor.workspaceId, actor.originalLoginKey)).find(row=>row.loginKey===actor.originalLoginKey);
    if(!current||!binding||!await activeNativeWorkspace(actor)||current.definition.originalOperationalMode!==actor.originalOperationalMode||
      !sameOriginalTestName(current.definition.groupKey,actor.groupKey)||!sameOriginalTestName(binding.groupKey,actor.groupKey)){
      throw new FirstSliceError(409,'original_login_scope_changed','The Original monitor scope changed during authentication.');
    }
    if (actor.originalOperationalMode === 'monitor-study') {
      const monitor = {...actor, originalLoginKey: actor.originalLoginKey!, mode: 'monitor-study' as const};
      for (let attempt = 0; attempt < 4; attempt++) {
        const snapshot = await repository.readOriginalStudyMonitorMembers(monitor);
        const eligible = snapshot.filter(member => member.bookletKey !== undefined && originalMonitorable(member) &&
          !participantExecutionModeDefinitions[member.executionMode!].alwaysNewSession);
        const assigned = eligible.map(member => ({
          member, assignments: collectOriginalParticipantAssignments(getOriginalParticipantBookletAssignments(member))
        }));
        const files = assigned.length ? await workspaceFiles.read(actor) : undefined;
        const booklets = files?.compilation?.runtimeSnapshot?.bookletEntries;
        const committed = await repository.materializeOriginalStudyMonitor(monitor, {
          snapshot, workspaceFileRevision: files?.revision, now, id: idGenerator,
          prepareAccess(members, logins, candidates) {
            const entry = selectOriginalOperationalDefinition({tenantId: actor.tenantId, workspaceId: actor.workspaceId}, monitor.originalLoginKey,
              value => normalizeParticipantAccessBoundary(value, participantAccessTimeZone), logins, candidates)?.definition;
            if (entry?.originalOperationalMode !== monitor.mode || !sameOriginalTestName(entry.groupKey, monitor.groupKey)) {
              throw new FirstSliceError(409, 'original_login_scope_changed', 'The Original monitor scope changed during authentication.');
            }
            return completeStudyLogin(entry, originalMonitorGroupClaims(entry, members));
          },
          prepare: () => assigned.map(({member, assignments}) => ({
            member,
            people: [...assignments].map(([code, tests]) => {
              const timestamp = now();
              return {
                candidate: {
                  participantSessionId: idGenerator(), tenantId: actor.tenantId, workspaceId: actor.workspaceId,
                  contentReleaseId: null, loginKey: member.loginKey, originalLoginKey: member.loginKey,
                  originalNameSuffix: createOriginalPersonNameSuffix(code, false), participantCode: code,
                  groupKey: member.groupKey, executionMode: member.executionMode, status: 'signed_in',
                  createdAt: timestamp, validUntil: resolveParticipantSessionValidUntil({
                    validTo: normalizeParticipantAccessBoundary(member.validTo, participantAccessTimeZone),
                    validForMinutes: member.validForMinutes
                  }, timestamp)
                },
                tests: tests.map(assignment => {
                  const name = parseOriginalTestName(assignment.assignmentKey);
                  const booklet = booklets?.find(entry => sameOriginalTestName(entry.bookletKey, name.fileId));
                  if (!booklet) throw new FirstSliceError(404, 'original_booklet_unavailable',
                    'No Booklet with id `'+name.fileId+'` found on workspace `'+actor.workspaceId+'`!');
                  return {name, booklet};
                })
              };
            })
          }))
        });
        if (committed) return committed;
      }
      throw new FirstSliceError(409, 'original_login_scope_changed', 'The Original member scope changed during registration.');
    }
    // A reimport can retain an older ordinary roster entry for a current
    // operational Login. Never materialize it as a dependent and demote its
    // authenticated monitor person (including a different study monitor).
    const operationalKeys=new Set((await repository.listOperationalLoginMigrationCandidatesByWorkspace(actor.tenantId,actor.workspaceId)).map(login=>login.loginKey));
    const members = (await repository.listParticipantRosterEntriesByWorkspace(actor.tenantId,actor.workspaceId))
      .filter(member => sameOriginalTestName(member.groupKey,actor.groupKey));
    for(const member of members){
      // Older membership snapshots can prove the group without proving its
      // assignments. Do not create dependent identities or tests from them.
      if (member.bookletKey === undefined || operationalKeys.has(member.loginKey) ||
          !originalMonitorable(member) || participantExecutionModeDefinitions[member.executionMode!].alwaysNewSession) continue;
      let memberBinding=(await repository.listOriginalLoginBindingsByWorkspace(actor.tenantId,actor.workspaceId, member.loginKey)).find(row=>row.loginKey===member.loginKey);
      if(!memberBinding){
        const group=await repository.getOrCreateOriginalParticipantGroup({tenantId:actor.tenantId,workspaceId:actor.workspaceId,groupKey:member.groupKey,groupLabel:member.groupLabel??'',createdAt:now()});
        if(!group)throw new FirstSliceError(409,'original_login_scope_changed','The Original member scope changed during registration.');
        memberBinding=await repository.bindOriginalLoginGroup({tenantId:actor.tenantId,workspaceId:actor.workspaceId,loginKey:member.loginKey,groupKey:member.groupKey,groupSnapshotKey:group.groupKey,authenticatedAt:now()})??undefined;
      }
      if(!memberBinding)throw new FirstSliceError(409,'original_login_scope_changed','The Original member scope changed during registration.');
      // Private recoverable capabilities are reused and never returned to a monitor.
      for(const kind of ['login','group'] as const)for(let attempt=0;attempt<32;attempt++){
        try{const capability=await repository.getOrCreateOriginalSessionToken({tenantId:actor.tenantId,workspaceId:actor.workspaceId,kind,subjectKey:kind==='login'?member.loginKey:memberBinding.groupSnapshotKey,token:createOriginalSessionToken(),createdAt:now()});
          if(!capability)throw new FirstSliceError(409,'original_login_scope_changed','The Original member scope changed during registration.');break;
        }catch(error){if(!(error instanceof OriginalSessionTokenCollisionError)||attempt===31)throw error;}
      }
      for(const[code,assignments]of collectOriginalParticipantAssignments(getOriginalParticipantBookletAssignments(member))){
        const timestamp=now();
        const resolved=await repository.resolveOriginalParticipantSession({participantSessionId:idGenerator(),tenantId:actor.tenantId,workspaceId:actor.workspaceId,contentReleaseId:null,
          loginKey:member.loginKey,originalLoginKey:member.loginKey,originalNameSuffix:createOriginalPersonNameSuffix(code,false),participantCode:code,groupKey:memberBinding.groupKey,
          executionMode:member.executionMode,status:'signed_in',createdAt:timestamp,validUntil:resolveParticipantSessionValidUntil({
            validTo: normalizeParticipantAccessBoundary(member.validTo, participantAccessTimeZone), validForMinutes: member.validForMinutes
          },timestamp)});
        if(!resolved||typeof resolved.participantSession.originalNameSuffix!=='string')throw new FirstSliceError(409,'original_person_history_unknown','The Original dependent person identity is unavailable.');
        const person=resolved.participantSession;
        // Source allowExpired=true, forceUpdateToken=false. This conditional
        // write never replaces an active bearer from a concurrent human login.
        if(!await repository.ensureOriginalPersonCredential({...person,originalLoginKey:person.originalLoginKey!,originalNameSuffix:person.originalNameSuffix!,
          tokenHash:hashOriginalSessionToken(createOriginalSessionToken()),updatedAt:now()}))throw new FirstSliceError(409,'original_login_scope_changed','The Original member scope changed during registration.');
        for(const assignment of assignments)await createOriginalPersonTest({repository,now,id:idGenerator,currentBooklet:currentOriginalBooklet},person,assignment.assignmentKey,true);
      }
    }
  };
  const originalAuthentication = createOriginalAuthentication({
    repository, access: nativeAccess, now,
    error: (status, code, message) => new FirstSliceError(status, code, message),
    requiresCode: entry => isOriginalOperationalLogin(entry) ? false : participantRosterRequiresCode(entry),
    async authenticate(name, password) {
      if (typeof name !== 'string' || !name || typeof password !== 'string') {
        throw new FirstSliceError(400, 'original_login_invalid', 'An Original login name and password are required.');
      }
      const candidates: Array<{workspace: Workspace; rosterEntry: import('./original-operational-login.js').OriginalNativeLogin;nativeCredential?:{passwordHash:string|null}}> = [];
      for (const tenant of await repository.listTenants()) {
        if (tenant.status !== 'active') continue;
        for (const workspace of await repository.listWorkspacesByTenantId(tenant.tenantId)) {
          if (workspace.status !== 'active') continue;
          let operational:Awaited<ReturnType<typeof operationalDefinition>>;
          try{operational=await operationalDefinition(workspace,name);}
          catch(error){
            // Unqualified public operational imports are not credentials and
            // must not resurrect a retained participant row during first factor.
            if(error instanceof FirstSliceError&&error.errorCode==='original_login_gone')continue;
            throw error;
          }
          if(operational){candidates.push({workspace,rosterEntry:operational.definition,nativeCredential:{passwordHash:operational.passwordHash}});continue;}
          const rosterEntry = (await repository.listParticipantRosterEntriesByWorkspace(workspace.tenantId, workspace.workspaceId, name))
            .find(entry => entry.originalLoginIdentity === true && entry.loginKey === name);
          if (rosterEntry) candidates.push({workspace, rosterEntry});
        }
      }
      if (candidates.length !== 1) throw new FirstSliceError(401, 'original_login_invalid', 'The Original login is invalid or ambiguous.');
      const {workspace, rosterEntry, nativeCredential} = candidates[0]!;
      const authenticated = await authenticateParticipantCredentials(workspace, rosterEntry, name, {password}, true, nativeCredential);
      if (!authenticated.nativeBinding) throw new FirstSliceError(409, 'original_login_scope_changed', 'The Original login scope changed during authentication.');
      // First-factor success resets attempts even when no code is entered afterwards.
      await repository.resetParticipantLoginAttempts(workspace.tenantId, workspace.workspaceId, name);
      return {workspace, rosterEntry, binding: authenticated.nativeBinding};
    },
    async resolve(scope) {
      const tenant = (await repository.listTenants()).find(item => item.tenantId === scope.tenantId && item.status === 'active');
      const workspace = tenant ? (await repository.listWorkspacesByTenantId(tenant.tenantId))
        .find(item => item.workspaceId === scope.workspaceId && item.status === 'active') : undefined;
      const operational=workspace?await operationalDefinition(workspace,scope.subjectKey):null;
      const rosterEntry = operational?.definition ?? (workspace ? (await repository.listParticipantRosterEntriesByWorkspace(scope.tenantId, scope.workspaceId, scope.subjectKey))
        .find(entry => entry.originalLoginIdentity === true && entry.loginKey === scope.subjectKey) : undefined);
      const binding = workspace ? (await repository.listOriginalLoginBindingsByWorkspace(scope.tenantId, scope.workspaceId, scope.subjectKey))
        .find(item => item.loginKey === scope.subjectKey) : undefined;
      if (!workspace || !rosterEntry || !binding) throw new FirstSliceError(410, 'original_login_gone', 'The Original login is no longer available.');
      assertParticipantAccessWindow(rosterEntry, now());
      if (rosterEntry.groupLabel === '') throw new FirstSliceError(500, 'original_group_label_invalid', 'The imported Original group label is empty.');
      return {workspace, rosterEntry, binding};
    },
    enter: (principal, code) => isOriginalOperationalLogin(principal.rosterEntry) ? enterOperational(principal,code) : signInParticipant({loginKey: principal.rosterEntry.loginKey, participantCode: code}, {...principal,rosterEntry:principal.rosterEntry})
  });

  const { applicationSettings, uploadApplicationAsset } = createApplicationSettings({
    repository,
    now,
    idGenerator,
    participantAccessTimeZone,
    recordAdminAuditEvent
  });
  const { attachments, originalAttachments } = createAttachmentServices({
    repository,
    now,
    idGenerator,
    originalAuthentication,
    activeNativeWorkspace,
    recordWorkspaceActivity
  });
  return {
    applicationSettings,
    attachments,
    originalAttachments,
    adminAuth: createAdminAuth({
      repository,
      now,
      idGenerator,
      configuredAdminPasswordPolicy,
      recordAdminAuditEvent,
      adminLoginMaxFailures,
      adminLoginFailureWindowMs,
      adminSessionTtlMs
    }),
    adminDirectory: createAdminDirectory({
      repository,
      now,
      idGenerator,
      configuredAdminPasswordPolicy,
      recordAdminAuditEvent
    }),
    platform: createPlatform({ repository, now, idGenerator, recordWorkspaceActivity }),
    workspaceAdminRead: createWorkspaceAdminRead({
      repository,
      now,
      getWorkspaceFileContext,
      listRuntimeContentReleases,
      persistEffectiveTestletTimerState,
      dependencies,
      xmlValidationContext,
      projectWorkspaceFile,
      originalResourcePackages,
      importParticipantRosterDocumentsForWorkspace,
      workspaceFiles,
      participantAccessTimeZone,
      originalTestFiles,
      systemCheckReports
    }),
    workspaceResults: createWorkspaceResults({
      repository,
      now,
      idGenerator,
      workspaceActivity,
      requireWorkspaceSystemCheck,
      systemCheckReports
    }),
    workspaceReview: createWorkspaceReview({
      repository,
      now,
      idGenerator,
      requireRuntimeContentRelease,
      recordWorkspaceActivity
    }),
    contentIntake: createContentIntake({
      repository,
      xmlValidationContext,
      now,
      idGenerator,
      workspaceFiles,
      workspaceActivity,
      sourceIdentityChecks,
      importJobs,
      fileChanges,
      uploads,
      dependencyChoices
    }),
    createImportJobWithRelease,
    participantAccess,
    originalAuthentication,
    originalSystemCheck:createOriginalSystemCheckPort({repository,auth:originalAuthentication,now,id:idGenerator,date:formatLegacySystemCheckDate,
      files:{project:projectWorkspaceFile,decode:decodePersistedSourceDocument},
      accessWindow(candidate,person,timestamp){
        const validFrom=normalizeParticipantAccessBoundary(candidate.validFrom,participantAccessTimeZone),validTo=normalizeParticipantAccessBoundary(candidate.validTo,participantAccessTimeZone);
        if(candidate.validFrom&&!validFrom||candidate.validTo&&!validTo||validFrom&&validTo&&validFrom>validTo)throw new FirstSliceError(410,'original_login_gone','The Original login validity is unavailable.');
        assertParticipantAccessWindow({validFrom,validTo},timestamp,person.validUntil);
      }}),
    originalAssets:createOriginalAssetPort({repository,settings:applicationSettings,upload:async request=>(await uploadApplicationAsset(request)).originalAsset,auth:originalAuthentication,now,id:idGenerator,
      admin:async(token,root)=>{const session=await requireActiveAdminSession(repository,token,now(),{enforceAccessWindow:true});if(root)requireAdminRole(session.roleAssignments,['platform_admin']);return session.adminUser;}}),
    originalUnit:createOriginalUnitPort({auth:originalAuthentication,repository,now,id:idGenerator,
      file:(scope,name,includeReferencedDefinition,mapping)=>originalTestFiles.unit(scope,name,includeReferencedDefinition,mapping)}),
    originalReview:createOriginalReviewPort({auth:originalAuthentication,repository,now,id:idGenerator,timeZone:participantAccessTimeZone,labels:(scope,name)=>originalTestFiles.reviewLabels(scope,parseOriginalTestName(name).fileId)}),
    originalCommand: createOriginalCommandPort({auth:originalAuthentication,repository,now,id:idGenerator,
      useServerConnectionTime: dependencies.originalUiVersion === '19.2',
      resolveTimerDestination:async(person,run,alias)=>{
        const name=run.originalResultState?.bookletName;
        if(!name)return undefined;
        let booklet:ContentReleaseBookletEntry;
        try{({booklet}=await currentOriginalBooklet(person,parseOriginalTestName(name).fileId));}
        catch(error){if(error instanceof FirstSliceError&&error.statusCode===404)return undefined;throw error;}
        const unit=booklet.unitEntries.find(entry=>sameOriginalTestName(entry.unitKey,alias));
        if(!unit)return undefined;
        const timerKey=resolveTimedTestletForUnit(booklet,unit.unitKey)?.testletKey??null;
        const immediateParent=unit.testletPath?.at(-1)??originalBookletRootTestletKey;
        return {unitAlias:unit.unitKey,timerKey,inheritsTimer:timerKey!==null&&timerKey!==immediateParent};
      }
    }),
    originalMonitor: createOriginalMonitorPort({auth:originalAuthentication,repository,now,id:idGenerator,
      async profiles(actor){const entry=(await operationalDefinition(actor,actor.originalLoginKey))?.definition;
        return entry?.originalMonitorProfiles??(entry?.monitorProfiles.length===0?[]:undefined);},
      async assignedBooklets(person){const entry=(await repository.listParticipantRosterEntriesByWorkspace(person.tenantId,person.workspaceId, person.originalLoginKey))
        .find(entry=>entry.originalLoginIdentity===true&&entry.loginKey===person.originalLoginKey);
        return entry?selectOriginalParticipantAssignments(getOriginalParticipantBookletAssignments(entry),person.participantCode??'').map(assignment=>assignment.assignmentKey):[];},
      readBooklet:(scope,name)=>originalTestFiles.booklet(scope,name)
    }),
    originalTest: createOriginalTestPort({auth: originalAuthentication, repository, now, id: idGenerator,
      useServerConnectionTime: dependencies.originalUiVersion === '19.2',
      readBooklet:(scope,fileId)=>originalTestFiles.booklet(scope,fileId),
      readResource:(scope,path)=>originalTestFiles.resource(scope,path),
      currentBooklet:currentOriginalBooklet,
      unitAfterTimerExpiry:originalUnitAfterTimerExpiry,
      timedBlock:(booklet,alias)=>{
        const unit=booklet.unitEntries.find(entry=>sameOriginalTestName(entry.unitKey,alias));
        const timed=resolveTimedTestletForUnit(booklet,unit?.unitKey??null);
        const limit=timed?.restrictions?.timeMax;
        return timed&&limit?{key:timed.testletKey,minutes:limit.minutes,leave:limit.leave}:null;
      }
    }),
    originalGroupResults: createOriginalGroupResultsPort(repository, (tenantKey, workspaceKey) => requireWorkspace(repository, tenantKey, workspaceKey)),
    originalWorkspaceAdministration: createOriginalWorkspaceAdministrationPort({repository,now,admin:token=>requireActiveAdminSession(repository,token,now(),{enforceAccessWindow:true})}),
    originalWorkspaceReport:createOriginalWorkspaceReportPort({repository,workspace:(tenantKey,workspaceKey)=>requireWorkspace(repository,tenantKey,workspaceKey),timeZone:participantAccessTimeZone,labels:(scope,name)=>originalTestFiles.reviewLabels(scope,parseOriginalTestName(name).fileId)}),
    originalTestAdministration: createOriginalTestAdministrationPort(repository,(tenantKey,workspaceKey)=>requireWorkspace(repository,tenantKey,workspaceKey)),
    originalAdminSession: createOriginalAdminSessionPort({repository,now,id:idGenerator,verifyPassword:verifyAdminPassword,accessFailure:resolveAdminAccessFailureReason,accessUntil:resolveAdminAccessValidUntil,sessionTtlMs:adminSessionTtlMs,maxFailures:adminLoginMaxFailures,failureWindowMs:adminLoginFailureWindowMs,validatePassword:p=>requireAdminPassword(p,configuredAdminPasswordPolicy),hashPassword:hashAdminPassword}),
    originalAdminDirectory:createOriginalAdminDirectoryPort({repository,now,id:idGenerator,timeZone:participantAccessTimeZone,validatePassword:p=>requireAdminPassword(p,configuredAdminPasswordPolicy),hashPassword:hashAdminPassword,verifyPassword:verifyAdminPassword}),
    originalAdminPermissions:createOriginalAdminPermissionsPort({repository,now,id:idGenerator}),
    originalSession: createOriginalSessionPort({auth: originalAuthentication, repository, registerDependants:materializeOriginalMonitor,
      operational: async (scope,loginKey)=>(await operationalDefinition(scope,loginKey))?.definition??null,
      async monitorAssignments(entry){
        if(entry.originalOperationalMode!=='monitor-group')return[];
        const entries=await repository.listParticipantRosterEntriesByWorkspace(entry.tenantId,entry.workspaceId);
        const assignments=new Map<string,import('@testcenter-rewrite-app/domain').ParticipantBookletAssignment>();
        for(const member of entries)if(member.originalLoginIdentity&&sameOriginalTestName(member.groupKey,entry.groupKey))for(const assignment of getOriginalParticipantBookletAssignments(member)){
          if(!assignments.has(assignment.assignmentKey))assignments.set(assignment.assignmentKey,{...assignment,accessCodes:[]});
        }
        return [...assignments.values()];
      },
      async monitorGroups(entry, person) {
        const members = entry.originalOperationalMode === 'monitor-study' ? await repository.readOriginalStudyMonitorMembers({
          tenantId: entry.tenantId, workspaceId: entry.workspaceId, participantSessionId: person.participantSessionId,
          originalLoginKey: entry.loginKey, groupKey: person.groupKey, mode: 'monitor-study'
        }) : [];
        return originalMonitorGroupClaims(entry, members);
      },
      async studyWorkspace(entry) {
        const workspace = await activeNativeWorkspace(entry);
        if (!workspace) throw new FirstSliceError(410, 'original_login_gone', 'The Original workspace is no longer available.');
        return {id: await repository.getOrCreateOriginalWorkspaceNumber({tenantId: workspace.tenantId, workspaceId: workspace.workspaceId}), type: 'studyMonitor',
          label: workspace.displayName, flags: []};
      },
      async systemChecks(entry){
        if(entry.originalOperationalMode!=='sys-check-login')return[];
        const [sources,events]=await Promise.all([repository.listSourcePackagesByWorkspace(entry.tenantId,entry.workspaceId),repository.listWorkspaceActivityEventsByWorkspace(entry.tenantId,entry.workspaceId)]);
        const files=currentSystemCheckFiles(sources,events)
          .sort((a,b)=>compareOriginalSystemCheckFiles(a.source,b.source));
        if(!files.length)return[];
        const workspaceId=await repository.getOrCreateOriginalWorkspaceNumber(entry);
        return files.map(({metadata})=>({id:metadata.identifier,type:'sysCheck' as const,label:metadata.label,flags:[] as [],workspaceId,description:metadata.description}));
      },
      assignments: (entry, code) => selectOriginalParticipantAssignments(getOriginalParticipantBookletAssignments(entry), code),
      bookletLabels: documents.bookletLabels
    }),
    participantRuntime: createParticipantRuntime({
      documents,
      repository,
      rawNow,
      requireAccessibleParticipantSession,
      requireParticipantContentRelease,
      signInParticipant,
      idGenerator,
      now,
      requireRuntimeContentRelease,
      serializeTestRunMutation,
      buildParticipantTestLogs,
      persistEffectiveTestletTimerState,
      buildWorkspaceActivity,
      mutateRuntimeRun,
      recordWorkspaceActivity,
      requireParticipantReviewContext,
      requireParticipantOwnedReview,
      resolveParticipantReviewReviewerId,
      projectWorkspaceFile,
      launchParticipantRun,
      prepareEffectiveTestletTimerState,
      orderedParticipantResponse,
      projectCompletedParticipantSession
    }),
    monitorRead: createMonitorRead({
      repository,
      now,
      listRuntimeContentReleases,
      persistEffectiveTestletTimerState
    }),
    monitorControl: createMonitorControl({
      repository,
      mutateRuntimeRun,
      idGenerator,
      buildWorkspaceActivity,
      buildParticipantTestLogs,
      projectCompletedParticipantSession
    }),
    systemCheck: createSystemCheck({
      repository,
      now,
      idGenerator,
      systemCheckCatalog,
      formatLegacySystemCheckDate,
      normalizeSystemCheckReportEntries,
      recordWorkspaceActivity
    })
  };
};
