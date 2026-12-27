import { getActiveWorkspaceRelease } from "./active-workspace-release.js";
import { toDisplayLabel } from "./source/content-normalization.js";
import { resolveParticipantSessionValidUntil } from "./participant-expiry.js";
import {
  collectTesttakersRosterIdentityValues,
  extractTesttakersRosterDocumentsFromZipSourcePackage,
  inspectParticipantRosterJsonSource
} from "./roster/participant-roster-source.js";
import type { ParticipantRosterDocument } from "./roster/participant-roster-source.js";
import {
  buildParticipantRosterReadItems,
  getParticipantRosterBookletAssignments,
  getParticipantRosterBookletKeys
} from "./roster/roster-booklets.js";
import type { RosterBooklets } from "./roster/roster-booklets.js";
import { readOriginalRosterDependencyChoices } from "./roster/roster-dependencies.js";
import { buildRuntimeSnapshot } from "./source/runtime-snapshot.js";
import {
  classifyWorkspaceSourcePackage,
  hasActiveSourcePackageReplacement,
  projectOriginalWorkspaceFile,
  readStandaloneVeronaPlayerResourceId
} from "./source/workspace-file-projection.js";
import { validateTestcenterXmlSourceDocument } from "./xml/xml-source-validation.js";
import type { XmlValidationContext } from "./xml/xml-source-validation.js";
import { readZipEntries } from "./archive/zip-directory.js";
import type { ZipEntry } from "./archive/zip-directory.js";
import { zipEntryPathIdentity } from "./archive/zip-entry-acceptance.js";
import { readZipEntryBuffer } from "./archive/zip-entry.js";
import { findZipEndOfCentralDirectoryOffset } from "./archive/zip64.js";
export { hasActiveSourcePackageReplacement } from "./source/workspace-file-projection.js";
export { projectOriginalWorkspaceFile } from "./source/workspace-file-projection.js";
export { resolveParticipantSessionValidUntil } from "./participant-expiry.js";
import { listOpenMonitorRunsForActiveRelease } from "./active-release-runs.js";
import {
  MAX_EXTRACTED_RESOURCE_BYTES,
  MAX_EXTRACTED_RESOURCE_TOTAL_BYTES,
  isSafeRelativeArchivePath,
  normalizeZipEntryPath
} from "./archive/archive-input.js";
import {
  collectSchemaDeclaredTestcenterBookletUnitReferences,
  collectTestcenterBookletUnitReferences,
  parseTestcenterXmlRoot
} from "./xml/booklet-unit-references.js";
import type { TestcenterBookletUnitReference } from "./xml/booklet-unit-references.js";
import {
  DEFAULT_PARTICIPANT_ACCESS_TIME_ZONE,
  normalizeParticipantAccessBoundary
} from "./participant-access-window.js";
import {
  assembleSourcePackageArchive,
  createAssemblyManifest,
  normalizeVeronaMajorMinorVersion
} from "./source/source-assembly.js";
import { decodePersistedSourceDocument } from "./source/source-document.js";
import {
  buildSourcePackageDeletionReadiness,
  readSourcePackageDeletionContext
} from "./source/source-package-deletion.js";
import {
  normalizeOptionalSourceDocument,
  normalizeOptionalSourcePackageFileName,
  normalizeOptionalSourcePackageText,
  normalizeSourcePackageFileName,
  normalizeSourcePackageText
} from "./source/source-package-input.js";
import { detectSourceTextByteEncoding } from "./source/source-text-signature.js";
import { decodeSourceTextBytes, readPersistedSourceText } from "./source/source-text.js";
import { crc32, createStoredZipArchive } from "./archive/stored-zip.js";
import type { SourcePackageAssemblyEntry } from "./archive/stored-zip.js";
import {
  decodeXmlAttributeValue,
  decodeXmlTextContent,
  normalizeCanonicalPlayerResourceId,
  readStandaloneTestcenterFileIdentity,
  readTestcenterXmlFileIdentity,
  skipXmlProlog
} from "./source/testcenter-identity.js";
import {
  declaresTestcenterXmlSchemaProfile,
  isXmlReplacementCharacterWarning,
  usesOriginalTestcenterVariablesRef
} from "./xml/testcenter-schema-profile.js";
import {
  collectTesttakersBookletReferences,
  readTesttakersRosterStructure
} from "./roster/testtakers-identity.js";
import type { TesttakersJsonRosterInspection } from "./roster/testtakers-json-input.js";
import {
  inspectTesttakersJsonRosterDocument,
  looksLikeTesttakersJsonFileName,
  readTesttakersJsonRosterDocument
} from "./roster/testtakers-json.js";
import { resolveWorkspaceDependencySourcePackages } from "./source/workspace-dependencies.js";
import type { OriginalRosterDependencyChoice } from "./source/workspace-dependencies.js";
import { createWorkspaceDependencyAnalysis } from "./source/workspace-dependency-candidates.js";
import { createWorkspaceSourcePackageReferenceRevision } from "./source/workspace-dependency-revision.js";
import {
  normalizeManifestToken,
  normalizeManifestUriPathToken,
  workspaceDependencyReferenceKeys
} from "./source/workspace-references.js";
import { collectWorkspaceSourcePackageReferences } from "./source/workspace-source-references.js";
import { validateXmlEncoding } from "./xml/xml-encoding.js";
export { createWorkspaceSourcePackageReferenceRevision } from "./source/workspace-dependency-revision.js";
export { normalizeParticipantAccessBoundary } from "./participant-access-window.js";
import { createAdminAudit } from "./admin-audit.js";
import { createAdminAuth } from "./admin-auth.js";
import { createAdminDirectory } from "./admin-directory.js";
import { hashAdminPassword, requireAdminPassword, verifyAdminPassword } from "./admin-password.js";
import { hashPassword, verifyPassword } from "./password-hash.js";
import { createPlatform } from "./platform.js";
import { createAttachmentServices } from "./attachment-services.js";
import { requireSourcePackage } from "./source-package-scope.js";
import { createSystemCheckCatalog } from "./system-check-catalog.js";
import { createSystemCheck } from "./system-check.js";
import {
  requireContentRelease,
  requireParticipantSession,
  requireRuntimeUnitForBooklet
} from "./participant-scope.js";
import {
  assertCompleteResultExport,
  resultExportReadLimit,
  resultExportRowLimit
} from "./result-export-limit.js";
import { buildWorkspaceReviewListItems } from "./review-export.js";
import {
  normalizeOptionalReviewPage,
  normalizeOptionalReviewPageLabel,
  normalizeOptionalUnitKey,
  normalizeReviewCategories,
  normalizeReviewPriority,
  normalizeReviewText,
  normalizeReviewUserAgent,
  normalizeWorkspaceReview
} from "./review-input.js";
import { createWorkspaceReview } from "./workspace-review.js";
import { normalizeGroupKey } from "./group-key.js";
import type { ResultExportOptions } from "./result-export-options.js";
import { createSystemCheckReports } from "./system-check-reports.js";
import { createWorkspaceActivity } from "./workspace-activity.js";
import { createWorkspaceResults } from "./workspace-results.js";
import {
  listAdminRoleAssignmentsForUser,
  requireActiveAdminSession,
  requireAdminRole,
  resolveAdminAccessFailureReason,
  resolveAdminAccessValidUntil
} from "./admin-access.js";
import { createApplicationSettings } from "./application-settings.js";
import { localDateTimeToIso, readTimeZoneParts } from "./local-time.js";
import { escapeCsvCell } from "./csv-escape.js";
import {
  buildMonitorTestletTimers,
  resolveOpenMonitorBookletError,
  resolveOpenMonitorRunLocation
} from "./monitor-booklet.js";
import { createMonitorRead } from "./monitor-read.js";
import {
  buildLatestMonitorTestStates,
  buildOpenMonitorRunTestState,
  originalMonitorTestStateKeys,
  projectOpenMonitorRunCurrentUnitState,
  resolveOpenMonitorRunUpdatedAt
} from "./monitor-state.js";
import { normalizeExactFilter, resolveOperatorReadLimit } from "./operator-filters.js";
import {
  normalizeParticipantExecutionMode,
  normalizeTestRun,
  resolveParticipantExecutionMode,
  toPublicParticipantRosterEntry
} from "./participant-run-projection.js";
import {
  getTestletTimerRemainingSeconds,
  originalBookletRootTestletKey,
  resolveAdaptiveStates,
  resolveBookletRootTestlet,
  resolveBookletTestletEntry,
  resolveTimedTestletForUnit,
  resolveVisibleBookletUnits
} from "./runtime-booklet-path.js";
import { requireTenant, requireWorkspace } from "./workspace-scope.js";
export { resolveOpenMonitorBookletError } from "./monitor-booklet.js";
import { testcenterBookletVariableSourceNames } from "./xml/booklet/variable-sources.js";
import { createImportDiagnostic } from "./import-diagnostic.js";
import {
  xmlChildElements,
  xmlChildrenNamed,
  xmlDescendantsNamed,
  xmlElementDirectText,
  xmlElementLocalName,
  xmlElementText
} from "./xml/elements.js";
import {
  parseTestcenterSchemaVersion,
  latestSupportedOriginalTestcenterSchemaVersion,
  isUnsupportedFutureTestcenterSchemaVersion
} from "./xml/schema-version.js";
import {
  isTestcenterXmlId,
  parseTestcenterXmlBoolean,
  testcenterXmlSchemaStatePresetPattern
} from "./xml/values.js";
import { validateSysCheckDocument } from "./xml/system-check.js";
import { validateUnitDocument } from "./xml/unit.js";
import { validateBookletDocument } from "./xml/booklet/document.js";
import { validateTesttakersDocument } from "./xml/testtakers/document.js";
import { scopedDelegatedAdminAuditEvent, type DelegatedAdminWorkspace } from "./delegated-admin-audit.js";
import type { DelegatedAdminReadScope, DelegatedAdminTenantChoice, DelegatedAdminWorkspaceChoice } from "@testcenter-rewrite-app/contracts";
import type {OriginalWorkspaceDependencyChoice,OriginalWorkspaceDependencyChoicesResponse,ResolveOriginalWorkspaceDependencyChoiceRequest,ResolveOriginalWorkspaceDependencyChoiceResponse} from '@testcenter-rewrite-app/contracts';
import {compareOriginalSystemCheckFiles,originalPhysicalSourceIds,selectOriginalPhysicalWorkspaceFiles,readOriginalPhysicalLoginMode,readOriginalPhysicalTesttakers} from './original-workspace-content-type.js';
export * from './original-workspace-content-type.js';
import {decodeSourceBase64} from './source-base64.js';
import {createOriginalAssetPort} from './original-asset.js';
import {createOriginalSystemCheckPort} from './original-system-check.js';
export {originalPhysicalSourceIds} from './original-workspace-content-type.js';
export {readOriginalSystemCheckCollections,prepareOriginalSystemCheckEffect,transactOriginalSystemCheckCollections} from './original-system-check.js';
export type {OriginalSystemCheckSelector,OriginalSystemCheckSnapshot,OriginalSystemCheckEffect,OriginalSystemCheckRepository} from './original-system-check.js';
export type {OriginalAssetPort} from './original-asset.js';
import {applicationAssetImageType} from './application-asset-image.js';
export {originalAssetRejectionMessage} from './application-asset-image.js';
export {prepareOriginalApplicationAssets,originalApplicationAssetScope} from './original-application-asset.js';
export type {OriginalApplicationAssetIdentity,OriginalApplicationAssetSummary,OriginalApplicationAsset,OriginalApplicationAssetContext} from './original-application-asset.js';
import {readWorkspaceFileReport,appendWorkspaceFileReport,workspaceFileReportErrors,workspaceFileOverwriteWarning,type OriginalRosterDuplicate} from './original-workspace-file-report.js';
import {createOriginalWorkspaceArchives,assertWorkspaceUploadName,applyWorkspaceArchiveTimestamps,decodeWorkspaceBzip2Member,type WorkspaceArchiveOrigin} from './original-workspace-archive.js';
import {originalResourceMediaType} from './original-resource-media-type.js';
import type {OriginalWorkspaceUploadReport} from '@testcenter-rewrite-app/domain';
import type {WorkspaceArchiveUploadReport} from '@testcenter-rewrite-app/domain';
import {
  createOriginalResourcePackages, indexResourceStorageNames, resourceNameConflictMessage, resourceStorageNames
} from './original-resource-package.js';
import {createOriginalReportTextComparator} from './original-report-collation.js';
import {originalReviewReportCategoryKeys,projectOriginalReviewReportRows,encodeOriginalReportJson,formatOriginalResponseReport,formatOriginalUnitStateReport,
  originalLogReportColumns,projectOriginalLogReportRows,type OriginalLogReportRecord} from './original-workspace-report-wire.js';
import {originalReviewHistoryUnavailable} from './original-review-record.js';
import {createOriginalReviewPort} from './original-review.js';
export * from './original-review.js';
export * from './original-review-record.js';
export * from './original-review-collections.js';
export {prepareOriginalMonitorSelectedLock,changeOriginalMonitorLockCollection} from './original-monitor-lock.js';
export type {OriginalMonitorLockResult,OriginalMonitorLockTarget} from './original-monitor-lock.js';
import {collectOriginalMonitorProfiles} from './original-monitor-profile.js';
import {createOriginalPersonTest,parseOriginalTestName} from './original-test.js';
import {collectOriginalParticipantAssignments} from './original-participant-assignments.js';
import {createOriginalSessionToken,hashOriginalSessionToken,OriginalSessionTokenCollisionError} from './original-session-token.js';
export {originalPersonCredentialMatches} from './original-person-number.js';
export type {OriginalPersonCredentialInput} from './original-person-number.js';
export {projectOriginalPersonTestIdentity,prepareOriginalPersonTestCreation} from './original-person-tests.js';
export type {OriginalPersonTestIdentity,OriginalPersonTestScope} from './original-person-tests.js';
import {compareOriginalParticipantGroupKeys} from './original-participant-group.js';
import {originalMonitorable} from './original-monitor-session.js';
import {createOriginalMonitorPort} from './original-monitor.js';
export type {OriginalMonitorPort} from './original-monitor.js';
import {originalStudyMonitorDefinition,originalStudyMonitorLockable, type OriginalMonitorLogin} from './original-monitor-store.js';
export {assertOriginalMonitorActor,selectOriginalMonitorSessions,readOriginalMonitorCollections,readOriginalStudyMonitorCollections,selectOriginalStudyMonitorMembers,retainOriginalStudyMonitorMembership,recordOriginalStudyMonitorLegacyDeletion,originalStudyMonitorCollectionFiles} from './original-monitor-store.js';
export * from './original-study-monitor-registration.js';
export type {OriginalMonitorData,OriginalMonitorPerson,OriginalMonitorLogin,OriginalMonitorRepository,OriginalStudyMonitorFiles,OriginalStudyMonitorLockGroup} from './original-monitor-store.js';
export {originalMonitorable,originalMonitorGroupSelection,originalMonitorCurrentUnit,projectOriginalMonitorSession,formatOriginalMonitorSessionsJson} from './original-monitor-session.js';
export type {OriginalMonitorActor,OriginalMonitorTest,OriginalMonitorUnit,OriginalMonitorPacket} from './original-monitor-session.js';
import {readOriginalArchiveNativeUnits} from './original-archive-native-units.js';
import {originalParticipantGroupKeysEqual as archiveUnitNamesEqual} from './original-participant-group.js';
import {createOriginalCommandPort} from './original-command.js';
export type {OriginalCommandPort} from './original-command.js';
export * from './original-command-queue.js';
export {parseOriginalCommandFields,prepareOriginalCommandInsert,readOriginalLastCommandId,formatOriginalCommandsJson,originalCommandFloatString,originalCommandInteger} from './original-command-codec.js';
export type {OriginalCommandFields,OriginalCommandPacket} from './original-command-codec.js';
import {exactParticipantTestLogTimestamp,compareParticipantTestLogTimestamps} from '@testcenter-rewrite-app/domain';
export {decodeOriginalTestLogJson,encodeOriginalTestLogContent,parseOriginalTestLogEntries} from './original-test-log-json.js';
export {prepareOriginalTestLock,lockOriginalTestCollection} from './original-test-lock.js';
export {assertOriginalTestLogInput,prepareOriginalTestLogs,appendOriginalTestLogCollection,formatOriginalTestLogEntry} from './original-test-log.js';
import {createOriginalUnitPort} from './original-unit.js';
import {assertOriginalUnitParent, assertOriginalUnitRecord, originalUnitRecordKey} from './original-unit-record.js';
import {type AttachmentFileChange, type OriginalAttachmentMutation} from './original-attachment-response.js';
import {attachmentStorageId} from './attachment-storage-id.js';
import {attachmentGroupKeys} from './attachment-group-scope.js';
export {formatOriginalUnitReadJson} from './original-unit.js';
export type {OriginalUnitPort,OriginalUnitRead} from './original-unit.js';
export {readOriginalUnitCollection,readOriginalUnitAttachmentCollection,mutateOriginalUnitCollection,mutateOriginalAttachmentCollection,invalidateOriginalUnitCollection} from './original-unit-collections.js';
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
import {applyWorkspaceDefinitions,definitionChoice,exactDefinitionCandidates,workspaceDefinitionChoices,
  type WorkspaceDefinitionChoice} from './workspace-definition-choice.js';
import {createOriginalTestFiles} from './original-test-files.js';
export {formatOriginalTestReadJson,type OriginalTestRead} from './original-test.js';
export {selectOwnedOriginalTestNumber} from './original-test-number.js';
export {prepareOriginalWorkspaceNumber,type OriginalWorkspaceNumberScope,type OriginalWorkspaceNumberRecord} from './original-workspace-number.js';
export {assertOriginalTestState,parseOriginalTestStatePatch,applyOriginalTestStatePatch,originalPhpMap} from './original-test-state.js';
import {createOriginalTestPort} from './original-test.js';
export {parseOriginalTestName} from './original-test.js';
export type {OriginalTestPort} from './original-test.js';
import {originalParticipantGroupKeysEqual as sameOriginalTestName} from './original-participant-group.js';
export {prepareOriginalPersonNumber,selectOriginalPersonNumber,validateOriginalPersonNumbers} from './original-person-number.js';
export type {OriginalPersonNumberScope,OriginalPersonNumberRecord} from './original-person-number.js';
export {prepareOriginalTestNumber, assertOriginalTestCreationCandidate} from './original-test-number.js';
export type {OriginalTestNumberRun, OriginalTestNumberScope, OriginalTestNumberRecord, OriginalTestNumberInput} from './original-test-number.js';
import {resultParentUnavailable} from './result-artifact-parent.js';
export {assertResultArtifactParent, guardResultArtifactCollections, activityResultParent, attachmentResultParent, resultParentUnavailable, type ResultArtifactParent} from './result-artifact-parent.js';
export {prepareOriginalGroupDeletionInput, selectOriginalGroupDeletionKeys, deleteOriginalGroupsFromCollections, attachmentTestRunId} from './original-group-deletion.js';
export type {OriginalGroupDeletionInput, OriginalGroupDeletionResult} from './original-group-deletion.js';
export {projectOriginalGroupResultInventory, readOriginalGroupResultCollections} from './original-group-results.js';
import {selectGroupResultsDeletion, type GroupResultsDeletionInput, type GroupResultsDeletion} from './group-results-deletion.js';
export {deleteGroupResultsFromCollections, requireCurrentGroupResultsDeletion} from './group-results-deletion.js';
export type {OriginalGroupResultInventory} from './original-group-results.js';
export {projectOriginalResultTest} from './original-group-results.js';
export type {OriginalResultNativeUnit, OriginalResultTest} from './original-group-results.js';
import {createOriginalGroupResultsPort, projectOriginalGroupResults, projectOriginalStartedTests, type OriginalGroupResultInventory} from './original-group-results.js';
import {MAX_DELETED_RESULT_GROUPS, MAX_SELECTED_RESULT_GROUPS, type WorkspaceResultGroupsView} from '@testcenter-rewrite-app/contracts/original-group-results';
export {prepareOriginalTestSelection,prepareOriginalTestDeletionInput,selectOriginalTestDeletion,deleteOriginalSelectedTestsFromCollections} from './original-test-deletion.js';
export type {OriginalTestSelection,OriginalTestDeletionInput,OriginalTestDeletionResult} from './original-test-deletion.js';
import {compareOriginalResponseReportRows,createOriginalWorkspaceReportPort,isOriginalReportLog,prepareOriginalWorkspaceReviewRows,type PreparedOriginalWorkspaceReviews} from './original-workspace-reports.js';
export {selectOriginalReportParents,projectOriginalWorkspaceReport,assertOriginalReportRowCount,readOriginalWorkspaceReportCollections,originalReportUnitIdentity,originalReportFormat,originalReportQuery} from './original-workspace-reports.js';
export type {OriginalReportMetadata,OriginalReportParent,OriginalReportRun,OriginalReportFamily,OriginalReportRequest,OriginalWorkspaceReportSnapshot,OriginalReportStoredUnit,OriginalReportStoredReview} from './original-workspace-reports.js';
export {assertOriginalWorkspaceWrite,guardOriginalWorkspaceWriteCollections,originalWorkspaceWriteSqlSnapshot,
  originalWorkspaceFileMutationActive,originalWorkspaceFileMutationLifetimeMs} from './original-workspace-write.js';
export type {OriginalWorkspaceWriteAuthority,OriginalWorkspaceWriteSnapshot,OriginalWorkspaceFileMutation} from './original-workspace-write.js';
import {createOriginalWorkspaceAdministrationPort} from './original-workspace-administration.js';
export {findOriginalWorkspaceFile, projectOriginalWorkspaceFileDigests, readOriginalWorkspaceFileSelection} from './original-workspace-files.js';
export {deleteOriginalWorkspaceFiles, readOriginalWorkspaceFileDeletion} from './original-workspace-file-deletion.js';
import type {OriginalWorkspaceWriteAuthority} from './original-workspace-write.js';
export {deleteOriginalSystemCheckReportEventsFromCollections} from './original-system-check.js';
export {prepareOriginalSystemCheckReportSelection} from './original-workspace-administration.js';
export {readOriginalWorkspaceAdministrationCollection,parseOriginalWorkspaceNumber,originalExplicitWorkspaceAccess,prepareOriginalNativeTestSelection,prepareOriginalNativeGroupSelection} from './original-workspace-administration.js';
export type {OriginalWorkspaceAdministrationScope,OriginalWorkspaceAdministrationPort} from './original-workspace-administration.js';
import {createOriginalTestAdministrationPort} from './original-test-administration.js';
export {projectOriginalTestAdministrationRun,projectOriginalTestAdministrationInventory,readOriginalTestAdministrationCollections,projectOriginalTestAdministration,formatOriginalTestAdministrationJson} from './original-test-administration.js';
export type {OriginalTestAdministrationInventory,OriginalTestAdministrationGroup} from './original-test-administration.js';
export {projectOriginalSessionTest} from './original-session.js';
export type {OriginalSessionTest} from './original-session.js';
import {selectOriginalParticipantAssignments} from './original-participant-assignments.js';
import {createOriginalSessionPort, type CompleteOriginalStudyMonitorLogin} from './original-session.js';
import {createOriginalAttachmentPort} from './original-attachment.js';
import {createOriginalAdminDirectoryPort} from './original-admin-directory.js';
import {createOriginalAdminPermissionsPort} from './original-admin-permissions.js';
export {validateOriginalAdminRoleChanges} from './original-admin-permissions.js';
export {originalDirectoryModification} from './original-admin-directory.js';
export {validateOriginalWorkspaceDirectoryEffect,originalAdministrationWorkspaceTenantKey} from './original-workspace-directory.js';
export {validateOriginalAdminLifecycleEffect} from './original-admin-lifecycle.js';
export {validateOriginalAdminDeletionEffect} from './original-admin-deletion.js';
export {validateOriginalWorkspaceDeletionEffect} from './original-workspace-deletion.js';
export {deleteWorkspaceCollections,workspaceDeletionScopeExists} from './workspace-deletion-collections.js';
export type {OriginalDirectoryFile,OriginalDirectoryFileEvent,OriginalAdminDirectoryPort} from './original-admin-directory.js';
import {createOriginalAdminSessionPort, findOriginalAdminIdentity, originalAdminFailureBucket} from './original-admin-session.js';
export {assertOriginalAdminNameAvailable,originalAdminMetadataAllowed,selectOriginalAdminIdentity,originalAdminFailureBucket,prepareOriginalAdminNumber,originalAdminNumber,formatOriginalAdminAccessSet} from './original-admin-session.js';
export type {OriginalAdminNumber,OriginalAdminSelector,OriginalAdminSessionSnapshot,OriginalAdminSessionEffect,OriginalAdminSessionRepository,OriginalAdminSessionPort} from './original-admin-session.js';
export {mutateOriginalAdminCollections} from './original-admin-collection.js';
export type {OriginalSessionPort, OriginalAccessSet} from './original-session.js';
import {createOriginalPersonNameSuffix,OriginalPersonIdentityConflictError} from './original-person-identity.js';
export {prepareOriginalParticipantSession,createOriginalPersonNameSuffix,resolveOriginalPerson,assertOriginalPersonUnique,projectOriginalPersonSessions,projectOriginalPersonRuns,projectOriginalLoginMode,withOriginalTestRunMode,OriginalPersonIdentityConflictError} from './original-person-identity.js';
import {createWorkspaceFileRuntime, type WorkspaceFileAvailability} from "./workspace-file-runtime.js";
import {appendWorkspaceSourceRows} from "./workspace-file-revision.js";
import {isBookletCandidate, readWorkspaceFileSnapshot, type WorkspaceSnapshotDocuments} from "./workspace-file-snapshot.js";
export {workspaceSnapshotDocumentIds, type WorkspaceSnapshotDocuments} from "./workspace-file-snapshot.js";
export { originalParticipantGroupKeysEqual, prepareOriginalParticipantGroup } from "./original-participant-group.js";
export {prepareOriginalLoginBinding, type OriginalLoginBindingInput} from './original-login-binding.js';
export {prepareOriginalSessionToken, selectOriginalSessionToken, originalSessionTokenKey, hashOriginalSessionToken,
  createOriginalSessionToken, OriginalSessionTokenCollisionError} from './original-session-token.js';
export type {OriginalSessionToken, OriginalSessionTokenRepository} from './original-session-token.js';
import {createOriginalAuthentication} from './original-authentication.js';
import {findOriginalOperationalDefinition,isOriginalOperationalLogin,selectOriginalOperationalDefinition, type OriginalOperationalDefinition} from './original-operational-login.js';
export {prepareOriginalOperationalLogins,projectOriginalOperationalModes} from './original-operational-login.js';
export type {OriginalOperationalLogin} from './original-operational-login.js';
export type {OriginalAuthenticationPort, OriginalAuthenticationState} from './original-authentication.js';
import type {WorkspaceFilePublicationInput} from "./workspace-file-publication.js";
export type {WorkspaceFilePublicationInput} from "./workspace-file-publication.js";
import {
  sourcePackageImportActivityIds, sourcePackageImportActivityTypes, sourcePackageImportReservationCode, originalImportReservationDetails,
  type SourcePackageImportAttempt, type SourcePackageImportMutation
} from "./source-package-import.js";
export { isOriginalDependencyChoiceRelease, prepareSourcePackageImportMutation, reclaimOriginalFileImportReservations, sourcePackageImportActivityIds, sourcePackageImportActivityTypes } from "./source-package-import.js";
export {createWorkspaceFilePublicationRevision,prepareWorkspaceFilePublication} from "./workspace-file-publication.js";
export {createContentReleaseActivationRevision,prepareContentReleaseActivation} from "./content-release-activation.js";
import type {ContentReleaseActivationCommit} from "./content-release-activation.js";
import { workspaceFileReplacementConflict } from './workspace-file-replacement.js';
import { FirstSliceError } from "./first-slice-error.js";
import { buildWorkspaceFileCatalog, createWorkspaceUploadProjector, literalResourceUnits, sourceUpper, selectCurrentWorkspaceFiles, normalizeWorkspacePlayerResourceId, workspaceFileReplacementIdentity } from './workspace-file-catalog.js';
import { inspectOriginalHtmlResource } from './original-resource-metadata.js';
import type { WorkspaceFileCatalog } from '@testcenter-rewrite-app/domain';
export { FirstSliceError } from "./first-slice-error.js";
export { prepareApplicationAssetDeletion, validateApplicationAssetReferences, readOriginalAssetAssignmentLayers } from "./application-asset-mutation.js";
import { resolveApplicationAssetAssignmentIds } from "./application-asset-mutation.js";
export type { ApplicationAssetDeletionInput, ApplicationAssetDeletionContext, ApplicationAssetAssignmentRow } from "./application-asset-mutation.js";
import { evaluateAdaptiveStates, buildParticipantDebugSnapshot } from "@testcenter-rewrite-app/contracts/participant-debug-runtime";
import { evaluateParticipantDebugConditions, parseParticipantDebugConditionElement } from "@testcenter-rewrite-app/contracts/participant-debug-condition";
import { ParticipantRunCommandApplicationError } from "./participant-run-commands.js";
import { isParticipantCommandCompletionRequest, participantNativeCommandKeywords, type ParticipantControllerContext, type ParticipantNativeCommandRequest, type ParticipantNativeCommandResult, type ParticipantCommandCompletionRequest, type ParticipantCommandCompletionResult } from "@testcenter-rewrite-app/contracts/participant-native-command";
import { isParticipantControllerTimerInterruptionRequest, type ParticipantControllerTimerInterruptionRequest, type ParticipantControllerTimerInterruptionResult } from "@testcenter-rewrite-app/contracts/participant-native-command";
import { projectParticipantNativeCommand, ParticipantNativeCommandError } from "./participant-native-command.js";
import { projectSupersededParticipantTermination } from "./participant-terminal-continuation.js";
import { retainedLegacyTimerPreparation, withLegacyTimerPreparation, legacyTimerInterruptionBalance } from "./participant-legacy-timer.js";
import { validParticipantControllerDispatch, participantControllerDispatchSuperseded } from "./participant-controller-dispatch.js";
import { ParticipantResponseTypeError, withOrderedParticipantResponse } from "./participant-response-persistence.js";
import type { ParticipantRunMutationInput, ParticipantRunMutationContext,
  ParticipantRunMutationEffect, ParticipantRunMutationResult } from "./participant-run-mutation.js";
export { prepareParticipantRunMutation } from "./participant-run-mutation.js";
export type { ParticipantRunMutationInput, ParticipantRunMutationContext,
  ParticipantRunMutationEffect, ParticipantRunMutationResult } from "./participant-run-mutation.js";
import { ParticipantControllerActivationError, prepareParticipantControllerActivation, type ParticipantControllerActivationInput,
  type ParticipantControllerActivationResult } from "./participant-controller-activation.js";
import { bookletNavigationDeniedReasons, bookletStarterExitDeniedReasons } from "@testcenter-rewrite-app/contracts/booklet-completeness";
import type { PrepareParticipantStarterExitRequest, PrepareParticipantStarterExitResponse } from "@testcenter-rewrite-app/contracts/participant-starter-exit";
import {
  createHash,
  randomBytes,
  randomUUID,
  scryptSync,
  timingSafeEqual
} from "node:crypto";
import { isDeepStrictEqual, TextDecoder } from "node:util";
import * as zlib from "node:zlib";

import iconv from "iconv-lite";
import { decodeIso2022XmlBytes, getIso2022XmlEncoding, isValidIso2022XmlBytes } from "./xml-iso2022.js";
import { decodeLegacyXmlEncodingAlias, isLegacyXmlEncodingAlias } from "./xml-legacy-aliases.js";
import { decodeIso6937XmlBytes, isIso6937XmlEncoding, isValidIso6937XmlBytes } from "./xml-iso6937.js";
import { decodeUtf7XmlBytes, isUtf7XmlEncoding } from "./xml-utf7.js";
import { composeTcvnXmlText } from "./xml-tcvn.js";
import type { ParticipantAssignmentRunInitializer } from "./participant-assignment-runs.js";
export { selectParticipantAssignmentRun, prepareParticipantAssignmentRunCreation } from "./participant-assignment-runs.js";
export type { ParticipantAssignmentRunInitializer, ParticipantAssignmentRunCreationEffect } from "./participant-assignment-runs.js";
export { prepareParticipantControllerActivation, ParticipantControllerActivationError,
  type ParticipantControllerActivationInput, type ParticipantControllerActivationResult } from "./participant-controller-activation.js";
export { appendParticipantRunCommand, acknowledgeParticipantRunCommand,
  matchesParticipantRunCommandScope, prepareParticipantRunCommandApplication } from "./participant-run-commands.js";
import type { ParticipantPresenceMutation, ParticipantPresenceTransition } from "./participant-presence.js";
export { transitionParticipantPresence, canStreamParticipantRun, PARTICIPANT_PRESENCE_LEASE_MS,
  PARTICIPANT_PRESENCE_MAX_CONNECTIONS } from "./participant-presence.js";
export type { ParticipantPresence, ParticipantPresenceMutation,
  ParticipantPresenceTransition } from "./participant-presence.js";
import { DOMParser } from "@xmldom/xmldom";
import type {
  Document as XmlDocument,
  Element as XmlElement
} from "@xmldom/xmldom";
import { formatOriginalReportCsv, formatOriginalParticipantLogEntry } from "./original-report-csv.js";
import {
  captureOriginalSystemCheckImport,
  formatOriginalSystemCheckReports,
  originalSystemCheckDigest,
  originalSystemCheckReportFields,
  originalSystemCheckReportIdentity,
  summarizeOriginalSystemCheckReports,
  type OriginalSystemCheckImportDocument,
  type OriginalSystemCheckReportOverview,
  type OriginalSystemCheckSections
} from "./original-system-check-report-wire.js";
import { selectOriginalSavedUnitKeys, originalReviewUnitEventTypes } from "./original-saved-unit-projection.js";
import { getTestcenterXmlSchemaLocation, inspectOriginalXmlSchemaReference,
  testcenterXmlSchemaInstanceNamespace } from "./original-xml-schema.js";
import type {
  OriginalXmlRoot, OriginalXmlSchemaValidator, XmlSchemaProfile
} from "./original-xml-schema.js";
export {
  originalXmlSchemaPolicy, originalXmlSchemaVersions,
  prepareOriginalXmlSchemaValidator
} from "./original-xml-schema.js";
export type { XmlSchemaProfile } from "./original-xml-schema.js";
import {
  createParticipantAccessService,
  type ParticipantAccessPort,
  type ParticipantAccessRepository
} from "./participant-access.js";
export type {
  ParticipantAccessCredential,
  ParticipantAccessRepository
} from "./participant-access.js";
import { CodingSchemeFactory } from "@iqb/responses";
import { CodingScheme } from "@iqbspecs/coding-scheme";
import type { Response as IqbResponse } from "@iqbspecs/response/response.interface.js";

import {
  adminPasswordPolicy,
  compileBookletRuntimePolicy,
  isBookletPlayerEndAllowed,
  isSupportedVeronaPlayerApiVersion,
  mergeVeronaSharedParameters,
  normalizeVeronaSharedParameters,
  parseVeronaUnitResponse,
  serializeVeronaUnitResponse,
  projectVeronaPageState,
  readBookletConfigValues,
  readVeronaLegacyHtmlMetadata,
  getAdminPasswordPolicyViolation
} from "@testcenter-rewrite-app/contracts";
import type {
  AdminPasswordPolicy,
  AdminAccessWindowErrorDetails,
  AdminUserAccessStatus,
  SourceDocumentSource
} from "@testcenter-rewrite-app/contracts";
import {
  parseOriginalTestcenterOperationalLogins,
  parseParticipantRosterText
} from "@testcenter-rewrite-app/contracts/participant-roster";
import type {
  OriginalTestcenterOperationalLoginCandidate,
  ParticipantRosterSource
} from "@testcenter-rewrite-app/contracts/participant-roster";
import {
  defaultApplicationSettings,
  defaultParticipantExecutionMode,
  monitorRunCommandTypes,
  participantExecutionModeDefinitions,
  participantExecutionModes,
  participantCodeInputTypes,
  applicationAssetSlotNames,
  workspaceFileTypes
} from "@testcenter-rewrite-app/domain";
import type {
  AdminLoginAttempt,
  SystemCheckChoice,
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
  AttachmentFile,
  BookletStateCondition,
  BookletStateVariableSource,
  BookletLeaveRestriction,
  BookletRootRestrictions,
  BookletRuntimePolicy,
  ContentReleaseActivationReadiness,
  ContentRelease,
  ContentReleaseSummary,
  ContentReleaseBookletEntry,
  ContentReleasePlayerEntry,
  ContentReleaseStatus,
  ContentReleaseRuntimeSnapshot,
  ImportJob,
  ImportJobStatus,
  ImportJobDiagnostic,
  MonitorBookletError,
  MonitorCurrentUnitState,
  MonitorTestletTimer,
  MonitorRunCommandResult,
  MonitorRunCommandType,
  MonitorViewProfile,
  OpenMonitorRun,
  ParticipantCurrentRunState,
  ParticipantDebugSnapshot,
  ParticipantExecutionMode,
  ParticipantExecutionModeDefinition,
  ParticipantLoginAttempt,
  ParticipantTestLog,
  ParticipantTestLogEntryInput,
  ParticipantRosterImportSummary,
  ParticipantRosterEntry,
  PublicParticipantRosterEntry,
  ParticipantRuntimeBooklet,
  ParticipantSession,
  ParticipantSessionScope,
  ParticipantSessionStatus,
  ParticipantRuntimeState,
  SourcePackage,
  SourcePackageStatus,
  SourcePackageContentStructure,
  SourcePackageBookletStateEntry,
  SourcePackageSystemCheckEntry,
  SourcePackageTestletEntry,
  SourcePackageUnitEntry,
  SystemCheckReport,
  SystemCheckReportDeletion,
  OriginalWorkspaceFileDeletionReport,
  SystemCheckReportEntry,
  SystemCheckReportStatistics,
  Tenant,
  TestRun,
  ParticipantRunCommand,
  ParticipantRunCommandInput,
  ParticipantRunCommandScope,
  ParticipantRunCommandApplicationInput,
  ParticipantRunCommandApplicationContext,
  ParticipantRunCommandApplicationResult,
  ParticipantRunCommandEffect,
  TestRunStatus,
  UnitCodingScheme,
  UnitAttachmentRequest,
  Workspace,
  WorkspaceDirectoryItem,
  WorkspaceAttachment,
  WorkspaceContentReleaseListItem,
  WorkspaceContentReleaseDetail,
  WorkspaceActivityEvent,
  WorkspaceActivityEventListItem,
  WorkspaceActivitySubjectType,
  WorkspaceImportJobDetail,
  WorkspaceImportJobListItem,
  WorkspaceDetailedResponse,
  WorkspaceGroupResultSummary,
  WorkspaceGroupResultDeletion,
  WorkspaceGroupResultsDeletion,
  WorkspaceParticipantSessionDetail,
  WorkspaceParticipantSessionListItem,
  WorkspaceParticipantRosterItem,
  WorkspaceParticipantTestLogListItem,
  WorkspaceReview,
  WorkspaceReviewListItem,
  WorkspaceSourcePackageDetail,
  WorkspaceSourcePackageDeletion,
  WorkspaceSourcePackageDeletionReadiness,
  WorkspaceAggregateDeletionCounts,
  WorkspaceDeletion,
  WorkspaceSourcePackageDownload,
  WorkspaceSourcePackageListItem,
  WorkspaceSourcePackageListResult,
  WorkspaceSourcePackageListSummary,
  WorkspaceFileDependencyEdge,
  WorkspaceFileDependencyNode,
  WorkspaceFileType,
  WorkspaceSourcePackageDependencyGraph,
  WorkspaceSystemCheck,
  WorkspaceStudyMonitorBookletDetail,
  WorkspaceStudyMonitorBookletProgress,
  WorkspaceStudyMonitorAttentionItem,
  WorkspaceStudyMonitorGroupDetail,
  WorkspaceStudyMonitorParticipantDetail,
  WorkspaceStudyMonitorParticipantMatrix,
  WorkspaceStudyMonitorRunDetail,
  WorkspaceStudyMonitorUnitDetail,
  WorkspaceStudyMonitorUnitProgress,
  WorkspaceStudyMonitorSummary,
  WorkspaceOverview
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

export type ContentIntakePort = {
  createSourcePackage(input: {
    tenantKey: string;
    workspaceKey: string;
    fileName: string;
    mediaType: string;
    contentStructure?: SourcePackageContentStructure;
    sourceDocument?: SourceDocumentSource;
  }): Promise<SourcePackage>;
  assembleSourcePackages(input: {
    tenantKey: string;
    workspaceKey: string;
    fileName: string;
    sourcePackageIds: string[];
  }): Promise<
    CreateImportJobResult & {
      sourcePackage: SourcePackage;
      assembledFrom: Array<{
        sourcePackageId: string;
        fileName: string;
        sizeBytes: number;
      }>;
    }
  >;
  createImportJob(input: {
    tenantKey: string;
    workspaceKey: string;
    sourcePackageId: string;
    dependencySourcePackageIds?: string[];
    dependencySelectionRevision?: string;
  }): Promise<ImportJob>;
  retrySourcePackageImport(input: {
    tenantKey: string;
    workspaceKey: string;
    sourcePackageId: string;
    fileName?: string;
    mediaType?: string;
    contentStructure?: SourcePackageContentStructure | null;
    sourceDocument?: SourceDocumentSource | null;
  }): Promise<CreateImportJobResult & { sourcePackage: SourcePackage }>;
  replaceSourcePackage(input: {
    tenantKey: string;
    workspaceKey: string;
    sourcePackageId: string;
    fileName: string;
    mediaType: string;
    contentStructure?: SourcePackageContentStructure;
    sourceDocument?: SourceDocumentSource;
  }): Promise<
    CreateImportJobResult & {
      replacedSourcePackage: SourcePackage;
      replacementSourcePackage: SourcePackage;
    }
  >;
  uploadWorkspaceFile(input: {
    tenantKey: string;
    workspaceKey: string;
    fileName: string;
    mediaType: string;
    sourceDocument: string;
  }): Promise<UploadWorkspaceFileResult>;
  getOriginalWorkspaceDependencyChoices(input: {
    tenantKey: string;
    workspaceKey: string;
  }): Promise<OriginalWorkspaceDependencyChoicesResponse>;
  resolveOriginalWorkspaceDependencyChoice(input: ResolveOriginalWorkspaceDependencyChoiceRequest & {
    tenantKey: string;
    workspaceKey: string;
    authority: OriginalWorkspaceWriteAuthority;
  }): Promise<ResolveOriginalWorkspaceDependencyChoiceResponse>;
  uploadOriginalWorkspaceFiles(input: {
    tenantKey: string;
    workspaceKey: string;
    authority: OriginalWorkspaceWriteAuthority;
    files: Array<{fileName:string;bytes:Uint8Array}>;
  }): Promise<{report:OriginalWorkspaceUploadReport; containsErrors:boolean}>;
  replaceWorkspaceFile(input: {
    tenantKey: string;
    workspaceKey: string;
    sourcePackageId: string;
    mediaType: string;
    sourceDocument: SourceDocumentSource;
  }): Promise<ReplaceWorkspaceFileResult>;
  deleteSourcePackage(input: {
    tenantKey: string;
    workspaceKey: string;
    sourcePackageId: string;
    confirmation: string;
    authority?: OriginalWorkspaceWriteAuthority;
  }): Promise<WorkspaceSourcePackageDeletion>;
  activateContentRelease(input: {
    tenantKey: string;
    workspaceKey: string;
    contentReleaseId: string;
    activatedByActorId: string;
    forceActivation?: boolean;
  }): Promise<ActivateContentReleaseResult>;
};

export type SingleWorkspaceFileUploadResult = {
  archiveReport?:never;
  workspaceAvailability?: WorkspaceFileAvailability;
  sourcePackage: SourcePackage;
  replacedSourcePackageId: string | null;
  importJob: ImportJob | null;
  stagedContentRelease: ContentRelease | null;
  participantRosterImport?: CreateImportJobResult['participantRosterImport'];
};

export type UploadWorkspaceFileResult = SingleWorkspaceFileUploadResult | {
  sourcePackage:null; replacedSourcePackageId:null; importJob:null; stagedContentRelease:null;
  archiveReport:WorkspaceArchiveUploadReport; workspaceAvailability?:WorkspaceFileAvailability;
};

export type ReplaceWorkspaceFileResult = Omit<Awaited<ReturnType<ContentIntakePort['replaceSourcePackage']>>, 'importJob'> & {importJob: ImportJob | null; workspaceAvailability?: WorkspaceFileAvailability};

export type WorkspaceAdminReadPort = {
  getWorkspaceFileContext(input: {
    tenantKey: string;
    workspaceKey: string;
  }): Promise<Pick<WorkspaceOverview, "tenant" | "workspace">>;
  getWorkspaceOverview(input: {
    tenantKey: string;
    workspaceKey: string;
  }): Promise<WorkspaceOverview>;
  exportWorkspaceOverviewCsv(input: {
    tenantKey: string;
    workspaceKey: string;
  }): Promise<string>;
  getStudyMonitorSummary(input: {
    tenantKey: string;
    workspaceKey: string;
  }): Promise<WorkspaceStudyMonitorSummary>;
  getStudyMonitorParticipantMatrix(input: {
    tenantKey: string;
    workspaceKey: string;
    loginKey?: string;
    groupKey?: string;
    bookletKey?: string;
    unitKey?: string;
    testRunStatus?: TestRunStatus | "not_started";
    answerState?: "answered" | "missing";
    limit?: number;
  }): Promise<WorkspaceStudyMonitorParticipantMatrix>;
  getStudyMonitorParticipantDetail(input: {
    tenantKey: string;
    workspaceKey: string;
    loginKey: string;
  }): Promise<WorkspaceStudyMonitorParticipantDetail>;
  getStudyMonitorGroupDetail(input: {
    tenantKey: string;
    workspaceKey: string;
    groupKey: string;
  }): Promise<WorkspaceStudyMonitorGroupDetail>;
  getStudyMonitorBookletDetail(input: {
    tenantKey: string;
    workspaceKey: string;
    bookletKey: string;
  }): Promise<WorkspaceStudyMonitorBookletDetail>;
  getStudyMonitorUnitDetail(input: {
    tenantKey: string;
    workspaceKey: string;
    unitKey: string;
  }): Promise<WorkspaceStudyMonitorUnitDetail>;
  getStudyMonitorRunDetail(input: {
    tenantKey: string;
    workspaceKey: string;
    testRunId: string;
  }): Promise<WorkspaceStudyMonitorRunDetail>;
  listWorkspaceActivityEvents(input: {
    tenantKey: string;
    workspaceKey: string;
    eventType?: WorkspaceActivityEvent["eventType"];
    subjectType?: WorkspaceActivitySubjectType;
    subjectId?: string;
    limit?: number;
  }): Promise<WorkspaceActivityEventListItem[]>;
  exportLogCsv(input: {
    tenantKey: string;
    workspaceKey: string;
    loginKey?: string;
    groupKey?: string;
    groupKeys?: string[];
    bookletKey?: string;
    testRunId?: string;
    unitKey?: string;
    logKey?: string;
    limit?: number;
  } & ResultExportOptions): Promise<string>;
  exportActivityCsv(input: {
    tenantKey: string;
    workspaceKey: string;
  }): Promise<string>;
  listParticipantTestLogs(input: {
    tenantKey: string;
    workspaceKey: string;
    loginKey?: string;
    groupKey?: string;
    groupKeys?: string[];
    bookletKey?: string;
    testRunId?: string;
    unitKey?: string;
    logKey?: string;
    limit?: number;
  }): Promise<WorkspaceParticipantTestLogListItem[]>;
  exportStudyMonitorCsv(input: {
    tenantKey: string;
    workspaceKey: string;
  }): Promise<string>;
  exportStudyMonitorParticipantMatrixCsv(input: {
    tenantKey: string;
    workspaceKey: string;
    loginKey?: string;
    groupKey?: string;
    bookletKey?: string;
    unitKey?: string;
    testRunStatus?: TestRunStatus | "not_started";
    answerState?: "answered" | "missing";
    limit?: number;
  }): Promise<string>;
  exportStudyMonitorRunCsv(input: {
    tenantKey: string;
    workspaceKey: string;
    testRunId: string;
  }): Promise<string>;
  getSourcePackageDetail(input: {
    tenantKey: string;
    workspaceKey: string;
    sourcePackageId: string;
  }): Promise<WorkspaceSourcePackageDetail>;
  downloadSourcePackage(input: {
    tenantKey: string;
    workspaceKey: string;
    sourcePackageId: string;
  }): Promise<WorkspaceSourcePackageDownload>;
  getSourcePackageDeletionReadiness(input: {
    tenantKey: string;
    workspaceKey: string;
    sourcePackageId: string;
  }): Promise<WorkspaceSourcePackageDeletionReadiness>;
  listSourcePackages(input: {
    tenantKey: string;
    workspaceKey: string;
    status?: SourcePackageStatus;
    fileType?: WorkspaceFileType;
    mediaType?: string;
    fileName?: string;
    latestImportStatus?: ImportJobStatus;
    sortBy?: "fileName" | "fileSize" | "uploadedAt";
    sortDirection?: "asc" | "desc";
    limit?: number;
  }): Promise<WorkspaceSourcePackageListResult>;
  getWorkspaceFileCatalog(input: { tenantKey: string; workspaceKey: string; original?: {includeDependencies: boolean} }): Promise<WorkspaceFileCatalog>;
  exportSourcePackagesCsv(input: {
    tenantKey: string;
    workspaceKey: string;
    status?: SourcePackageStatus;
    fileType?: WorkspaceFileType;
    mediaType?: string;
    fileName?: string;
    latestImportStatus?: ImportJobStatus;
    sortBy?: "fileName" | "fileSize" | "uploadedAt";
    sortDirection?: "asc" | "desc";
    limit?: number;
  }): Promise<string>;
  getImportJobDetail(input: {
    tenantKey: string;
    workspaceKey: string;
    importJobId: string;
  }): Promise<WorkspaceImportJobDetail>;
  listParticipantSessions(input: {
    tenantKey: string;
    workspaceKey: string;
    status?: ParticipantSessionStatus;
    groupKey?: string;
    loginKey?: string;
    bookletKey?: string;
    contentReleaseId?: string;
    limit?: number;
  }): Promise<WorkspaceParticipantSessionListItem[]>;
  exportParticipantSessionsCsv(input: {
    tenantKey: string;
    workspaceKey: string;
    status?: ParticipantSessionStatus;
    groupKey?: string;
    loginKey?: string;
    bookletKey?: string;
    contentReleaseId?: string;
    limit?: number;
  }): Promise<string>;
  importParticipantRoster(input: {
    tenantKey: string;
    workspaceKey: string;
    rosterText: ParticipantRosterSource;
  }): Promise<{
    importedCount: number;
    updatedCount: number;
    operationalLoginCandidates: OriginalTestcenterOperationalLoginCandidate[];
    items: WorkspaceParticipantRosterItem[];
  }>;
  listParticipantRoster(input: {
    tenantKey: string;
    workspaceKey: string;
  }): Promise<{
    items: WorkspaceParticipantRosterItem[];
    operationalLoginCandidates: OriginalTestcenterOperationalLoginCandidate[];
  }>;
  exportParticipantRosterCsv(input: {
    tenantKey: string;
    workspaceKey: string;
  }): Promise<string>;
  getParticipantSessionDetail(input: {
    tenantKey: string;
    workspaceKey: string;
    participantSessionId: string;
  }): Promise<WorkspaceParticipantSessionDetail>;
  listDetailedResponses(input: {
    tenantKey: string;
    workspaceKey: string;
    loginKey?: string;
    groupKey?: string;
    groupKeys?: string[];
    bookletKey?: string;
    participantSessionId?: string;
    testRunId?: string;
    unitKey?: string;
    status?: TestRun["status"];
    limit?: number;
    verifyCurrentAccess?: (target: Pick<Workspace, "tenantId" | "workspaceId">) => Promise<void>;
  }): Promise<WorkspaceDetailedResponse[]>;
  listGroupResults(input: {
    tenantKey: string;
    workspaceKey: string;
  }): Promise<WorkspaceGroupResultSummary[]>;
  listCompleteGroupResults(input: {
    tenantKey: string;
    workspaceKey: string;
  }): Promise<WorkspaceResultGroupsView>;
  exportResponseCsv(input: {
    tenantKey: string;
    workspaceKey: string;
    loginKey?: string;
    groupKey?: string;
    groupKeys?: string[];
    bookletKey?: string;
    participantSessionId?: string;
    testRunId?: string;
    unitKey?: string;
    status?: TestRun["status"];
    limit?: number;
  } & ResultExportOptions): Promise<string>;
  exportOriginalResultArchive(input: {
    tenantKey: string;
    workspaceKey: string;
    /** Omitted selects every workspace group; an explicit empty selection selects none. */
    groupKeys?: string[];
  } & ResultExportOptions): Promise<WorkspaceOriginalResultArchive>;
  getContentReleaseActivationReadiness(input: {
    tenantKey: string;
    workspaceKey: string;
    contentReleaseId: string;
  }): Promise<ContentReleaseActivationReadiness>;
  getContentReleaseDetail(input: {
    tenantKey: string;
    workspaceKey: string;
    contentReleaseId: string;
  }): Promise<WorkspaceContentReleaseDetail>;
  listImportJobs(input: {
    tenantKey: string;
    workspaceKey: string;
    status?: ImportJobStatus;
    sourcePackageId?: string;
    limit?: number;
  }): Promise<WorkspaceImportJobListItem[]>;
  exportImportJobsCsv(input: {
    tenantKey: string;
    workspaceKey: string;
    status?: ImportJobStatus;
    sourcePackageId?: string;
    limit?: number;
  }): Promise<string>;
  listContentReleases(input: {
    tenantKey: string;
    workspaceKey: string;
    status?: ContentReleaseStatus;
    importJobId?: string;
    sourcePackageId?: string;
    limit?: number;
  }): Promise<WorkspaceContentReleaseListItem[]>;
  exportContentReleasesCsv(input: {
    tenantKey: string;
    workspaceKey: string;
    status?: ContentReleaseStatus;
    importJobId?: string;
    sourcePackageId?: string;
    limit?: number;
  }): Promise<string>;
  listSystemCheckReports(input: {
    tenantKey: string;
    workspaceKey: string;
    checkId?: string;
    checkIds?: string[];
    limit?: number;
  }): Promise<SystemCheckReport[]>;
  exportSystemCheckReportsCsv(input: {
    tenantKey: string;
    workspaceKey: string;
    checkId?: string;
    checkIds?: string[];
    verifyCurrentAccess?: ResultExportOptions["verifyCurrentAccess"];
    limit?: number;
  }): Promise<string>;
  exportSystemCheckReportsJson(input: {
    tenantKey: string;
    workspaceKey: string;
    checkId?: string;
    checkIds?: string[];
    limit?: number;
  }): Promise<string>;
  exportOriginalSystemCheckReports(input: {
    tenantKey: string;
    workspaceKey: string;
    checkIds: string[] | null;
    format: "csv" | "json";
  }): Promise<string>;
  listOriginalSystemCheckReportOverview(input: {
    tenantKey: string;
    workspaceKey: string;
  }): Promise<OriginalSystemCheckReportOverview[]>;
  getSystemCheckReportStatistics(input: {
    tenantKey: string;
    workspaceKey: string;
    checkId?: string;
    checkIds?: string[];
  }): Promise<SystemCheckReportStatistics[]>;
};

export type WorkspaceOriginalResultArchive = {
  fileName: string;
  mediaType: "application/zip";
  body: Buffer;
};

export type SystemCheckPort = {
  listSystemCheckChoices(input: {
    scopes?: Array<{ tenantKey: string; workspaceKey: string }>;
  }): Promise<SystemCheckChoice[]>;
  listSystemChecks(input: {
    tenantKey: string;
    workspaceKey: string;
  }): Promise<WorkspaceSystemCheck[]>;
  getSystemCheck(input: {
    tenantKey: string;
    workspaceKey: string;
    checkId: string;
  }): Promise<WorkspaceSystemCheck>;
  saveSystemCheckReport(input: {
    tenantKey: string;
    workspaceKey: string;
    checkId: string;
    keyPhrase?: string;
    authenticatedLoginName?: string;
    title?: string;
    responses?: unknown;
    environment: SystemCheckReportEntry[];
    network: SystemCheckReportEntry[];
    questionnaire: SystemCheckReportEntry[];
    unit: SystemCheckReportEntry[];
  }): Promise<SystemCheckReport>;
};

export type WorkspaceResultsPort = {
  deleteGroupResults(input: {
    tenantKey: string;
    workspaceKey: string;
    groupKey: string;
  }): Promise<WorkspaceGroupResultDeletion>;
  deleteGroupResultsBulk(input: {
    tenantKey: string;
    workspaceKey: string;
    groupKeys: string[];
    confirmation: string;
    authority?: OriginalWorkspaceWriteAuthority;
  }): Promise<WorkspaceGroupResultsDeletion>;
  deleteSystemCheckReports(input: {
    tenantKey: string;
    workspaceKey: string;
    checkIds: string[];
    confirmation: string;
  }): Promise<SystemCheckReportDeletion>;
  deleteOriginalSystemCheckReports(input: {
    tenantKey: string;
    workspaceKey: string;
    checkIds: string[];
    authority: OriginalWorkspaceWriteAuthority;
  }): Promise<OriginalWorkspaceFileDeletionReport>;
  importSystemCheckReport(input: {
    tenantKey: string;
    workspaceKey: string;
    fileName: string;
    modifiedAt?: string;
    report: unknown;
  }): Promise<{
    report: SystemCheckReport;
    disposition: "imported" | "already_imported";
  }>;
};

export type WorkspaceReviewPort = {
  listReviews(input: {
    tenantKey: string;
    workspaceKey: string;
    loginKey?: string;
    groupKey?: string;
    groupKeys?: string[];
    bookletKey?: string;
    participantSessionId?: string;
    testRunId?: string;
    unitKey?: string;
    reviewerId?: string;
    category?: string;
    limit?: number;
  }): Promise<WorkspaceReviewListItem[]>;
  createReview(input: {
    tenantKey: string;
    workspaceKey: string;
    participantSessionId: string;
    testRunId: string;
    unitKey?: string | null;
    page?: number | null;
    pageLabel?: string | null;
    reviewerId: string;
    category?: string;
    categories?: string[];
    priority?: number;
    comment: string;
    userAgent?: string | null;
  }): Promise<WorkspaceReviewListItem>;
  updateReview(input: {
    tenantKey: string;
    workspaceKey: string;
    reviewId: string;
    unitKey?: string | null;
    page?: number | null;
    pageLabel?: string | null;
    reviewerId?: string;
    category?: string;
    categories?: string[];
    priority?: number;
    comment?: string;
  }): Promise<WorkspaceReviewListItem>;
  deleteReview(input: {
    tenantKey: string;
    workspaceKey: string;
    reviewId: string;
  }): Promise<string>;
  exportReviewCsv(input: {
    tenantKey: string;
    workspaceKey: string;
    loginKey?: string;
    groupKey?: string;
    groupKeys?: string[];
    bookletKey?: string;
    participantSessionId?: string;
    testRunId?: string;
    unitKey?: string;
    reviewerId?: string;
    category?: string;
    limit?: number;
  } & ResultExportOptions): Promise<string>;
};

export type ParticipantRuntimePort = {
  interruptControllerTimer(input: ParticipantControllerTimerInterruptionRequest & { participantSessionId: string }): Promise<ParticipantControllerTimerInterruptionResult>;
  getControllerContext(input: { participantSessionId: string; testRunId?: string }): Promise<ParticipantControllerContext>;
  listPendingCommands(input: { participantSessionId: string; testRunId: string }): Promise<ParticipantRunCommand[]>;
  acknowledgeCommand(input: { participantSessionId: string; testRunId: string; commandId: string }): Promise<ParticipantRunCommand>;
  executeCommand(input: { participantSessionId: string; testRunId: string; commandId: string; controllerStatus?: string; controllerDispatch?: ParticipantNativeCommandRequest["controllerDispatch"]; terminationNoop?: true; commandCompletion?: "browser-v1" }): Promise<ParticipantRunCommandApplicationResult>;
  executeNativeCommand(input: ParticipantNativeCommandRequest & { participantSessionId: string }): Promise<ParticipantNativeCommandResult>;
  completeCommand(input: ParticipantCommandCompletionRequest & { participantSessionId: string }): Promise<ParticipantCommandCompletionResult>;
  updateConnection(input: {
    participantSessionId: string; testRunId: string;
    action: "open" | "acknowledge" | "close" | "poll"; connectionId?: string;
  }): Promise<boolean>;
  expireConnections(): Promise<void>;
  signIn(input: {
    tenantKey?: string | null;
    workspaceKey?: string;
    loginKey: string;
    groupKey?: string;
    password?: string;
    participantCode?: string;
  }): Promise<ParticipantSession>;
  getRuntimeState(input: {
    participantSessionId: string;
  }): Promise<ParticipantRuntimeState>;
  getCurrentRunState(input: {
    participantSessionId: string;
    testRunId?: string;
    includeBookletAssets?: boolean;
  }): Promise<ParticipantCurrentRunState>;
  getDebugState(input: {
    participantSessionId: string;
    testRunId: string;
    unitResponses?: Record<string, string>;
    conditionXml?: string;
  }): Promise<ParticipantDebugSnapshot>;
  getResource(input: {
    participantSessionId: string;
    resourcePath: string;
  }): Promise<NonNullable<ContentReleaseRuntimeSnapshot["resourceEntries"]>[number]>;
  launch(input: { participantSessionId: string; bookletKey?: string; controllerLifecycle?: "browser-v1" }): Promise<TestRun>;
  resumeSession(input: {
    participantSessionId: string;
    bookletKey?: string;
    controllerLifecycle?: "browser-v1";
  }): Promise<TestRun>;
  saveProgress(input: {
    testRunId: string;
    deliveryId?: string;
    responseOnly?: boolean;
    responseTimestamp?: number;
    currentUnitKey?: string | null;
    responseUnitKey?: string | null;
    transientUnitResponses?: Record<string, string>;
    status: Extract<TestRun["status"], "running" | "paused">;
    unitResponse?: string | null;
    confirmTestletTimeLeave?: boolean;
    confirmTestletLeaveLock?: boolean;
    logs?: Array<{
      unitKey?: string | null;
      originalUnitId?: string | null;
      entries: ParticipantTestLogEntryInput[];
    }>;
  }): Promise<TestRun>;
  saveTestLogs(input: {
    testRunId: string;
    deliveryId?: string;
    logs: Array<{
      unitKey?: string | null;
      originalUnitId?: string | null;
      entries: ParticipantTestLogEntryInput[];
    }>;
  }): Promise<number>;
  selectAdaptiveState(input: {
    testRunId: string;
    stateKey: string;
    optionKey: string;
  }): Promise<TestRun>;
  listReviews(input: { testRunId: string }): Promise<WorkspaceReview[]>;
  exportReviewsCsv(input: {
    participantSessionId: string;
  }): Promise<string | null>;
  exportReviews(input: {
    participantSessionId: string;
    format: "csv" | "json";
  }): Promise<string | null>;
  createReview(input: {
    testRunId: string;
    unitKey?: string | null;
    page?: number | null;
    pageLabel?: string | null;
    reviewerId?: string;
    category?: string;
    categories?: string[];
    priority?: number;
    comment: string;
    userAgent?: string | null;
  }): Promise<WorkspaceReview>;
  updateReview(input: {
    testRunId: string;
    reviewId: string;
    unitKey?: string | null;
    page?: number | null;
    pageLabel?: string | null;
    reviewerId?: string;
    category?: string;
    categories?: string[];
    priority?: number;
    comment?: string;
  }): Promise<WorkspaceReview>;
  deleteReview(input: {
    testRunId: string;
    reviewId: string;
  }): Promise<string>;
  unlockTestlet(input: {
    testRunId: string;
    testletKey: string;
    code: string;
  }): Promise<TestRun>;
  resumeRun(input: { testRunId: string }): Promise<TestRun>;
  prepareStarterExit(input: PrepareParticipantStarterExitRequest & {
    testRunId: string;
  }): Promise<PrepareParticipantStarterExitResponse>;
  returnToStarter(input: {
    testRunId: string;
    currentUnitKey?: string | null;
    expectedStatus?: TestRun["status"];
    responseUnitKey?: string | null;
    unitResponse?: string | null;
    transientUnitResponses?: Record<string, string>;
    confirmTestletTimeLeave?: boolean;
    confirmTestletLeaveLock?: boolean;
  }): Promise<TestRun>;
  completeRun(input: {
    testRunId: string;
    responseTimestamp?: number;
    responseUnitKey?: string | null;
    unitResponse?: string | null;
    transientUnitResponses?: Record<string, string>;
    confirmTestletTimeLeave?: boolean;
    confirmTestletLeaveLock?: boolean;
  }): Promise<TestRun>;
};

export type MonitorReadPort = {
  listOpenRuns(input: {
    tenantKey: string;
    workspaceKey: string;
    loginKey?: string;
    groupKey?: string;
    groupKeys?: string[];
    bookletKey?: string;
    bookletSpecies?: string;
    participantSessionId?: string;
    testRunId?: string;
    unitKey?: string;
    status?: TestRun["status"];
    limit?: number | null;
  }): Promise<OpenMonitorRun[]>;
  exportOpenRunsCsv(input: {
    tenantKey: string;
    workspaceKey: string;
    loginKey?: string;
    groupKey?: string;
    groupKeys?: string[];
    bookletKey?: string;
    bookletSpecies?: string;
    participantSessionId?: string;
    testRunId?: string;
    unitKey?: string;
    status?: TestRun["status"];
    limit?: number;
  }): Promise<string>;
};

export type MonitorControlPort = {
  issueRunCommand(input: {
    tenantKey: string;
    workspaceKey: string;
    testRunId: string;
    commandType: MonitorRunCommandType;
    debugArguments?: string[];
    actorId?: string | null;
    targetUnitKey?: string | null;
    remainingSeconds?: number | null;
  }): Promise<MonitorRunCommandResult>;
  issueRunCommands(input: {
    tenantKey: string;
    workspaceKey: string;
    testRunIds: string[];
    commandType: MonitorRunCommandType;
    debugArguments?: string[];
    actorId?: string | null;
    targetUnitKey?: string | null;
    remainingSeconds?: number | null;
  }): Promise<{
    commands: MonitorRunCommandResult[];
    failures: Array<{
      testRunId: string;
      statusCode: number;
      error: string;
      message: string;
      details: unknown;
    }>;
  }>;
};

export type AttachmentPort = {
  listAttachments(input: {
    sessionToken: string;
    tenantKey: string;
    workspaceKey: string;
    groupKey?: string;
  }): Promise<WorkspaceAttachment[]>;
  getAttachment(input: {
    sessionToken: string;
    tenantKey: string;
    workspaceKey: string;
    attachmentId: string;
  }): Promise<WorkspaceAttachment>;
  uploadAttachmentFile(input: {
    sessionToken: string;
    tenantKey: string;
    workspaceKey: string;
    attachmentId: string;
    fileName: string;
    mediaType: string;
    dataBase64: string;
  }): Promise<WorkspaceAttachment>;
  getAttachmentFile(input: {
    sessionToken: string;
    tenantKey: string;
    workspaceKey: string;
    attachmentId: string;
    attachmentFileId: string;
  }): Promise<AttachmentFile>;
  deleteAttachmentFile(input: {
    sessionToken: string;
    tenantKey: string;
    workspaceKey: string;
    attachmentId: string;
    attachmentFileId: string;
  }): Promise<WorkspaceAttachment>;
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
    items: import("./original-application-asset.js").OriginalApplicationAssetSummary[];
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

export type FirstSlicePorts = {
  applicationSettings: ApplicationSettingsPort;
  attachments: AttachmentPort;
  originalAttachments: import('./original-attachment.js').OriginalAttachmentPort;
  adminAuth: AdminAuthPort;
  adminDirectory: AdminDirectoryPort;
  platform: PlatformPort;
  contentIntake: ContentIntakePort;
  workspaceAdminRead: WorkspaceAdminReadPort;
  workspaceResults: WorkspaceResultsPort;
  workspaceReview: WorkspaceReviewPort;
  participantRuntime: ParticipantRuntimePort;
  participantAccess: ParticipantAccessPort;
  /** Trusted native authentication core; HTTP must separately enforce configured proof of work. */
  originalAuthentication: import('./original-authentication.js').OriginalAuthenticationPort;
  originalTest: import('./original-test.js').OriginalTestPort;
  originalCommand: import('./original-command.js').OriginalCommandPort;
  originalMonitor: import('./original-monitor.js').OriginalMonitorPort;
  originalUnit:import('./original-unit.js').OriginalUnitPort;
  originalReview:import('./original-review.js').OriginalReviewPort;
  originalSession: import('./original-session.js').OriginalSessionPort;
  originalAssets:import('./original-asset.js').OriginalAssetPort;
  originalSystemCheck:import('./original-system-check.js').OriginalSystemCheckPort;
  originalAdminSession: import('./original-admin-session.js').OriginalAdminSessionPort;
  originalAdminDirectory: import('./original-admin-directory.js').OriginalAdminDirectoryPort;
  originalAdminPermissions: import('./original-admin-permissions.js').OriginalAdminPermissionsPort;
  originalGroupResults: import('./original-group-results.js').OriginalGroupResultsPort;
  originalWorkspaceAdministration: import('./original-workspace-administration.js').OriginalWorkspaceAdministrationPort;
  originalWorkspaceReport:ReturnType<typeof createOriginalWorkspaceReportPort>;
  originalTestAdministration: import('./original-test-administration.js').OriginalTestAdministrationPort;
  monitorRead: MonitorReadPort;
  monitorControl: MonitorControlPort;
  systemCheck: SystemCheckPort;
};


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

export type CreateImportJobResult = {
  importJob: ImportJob;
  stagedContentRelease: ContentRelease | null;
  participantRosterImport?: ParticipantRosterImportSummary;
};

export type ContentReleaseActivationSummary = {
  forced: boolean;
  previousActiveContentReleaseId: string | null;
  supersededOpenRunCount: number;
  supersededOpenRuns: OpenMonitorRun[];
};

export type ActivateContentReleaseResult = {
  contentRelease: ContentRelease;
  activation: ContentReleaseActivationSummary;
};

export type ActivateContentReleaseBlockedDetails = {
  activeContentReleaseId: string;
  openRuns: OpenMonitorRun[];
};

export type FirstSliceServices = FirstSlicePorts & {
  createImportJobWithRelease(input: {
    tenantKey: string;
    workspaceKey: string;
    sourcePackageId: string;
    dependencySourcePackageIds?: string[];
    dependencySelectionRevision?: string;
  }): Promise<CreateImportJobResult>;
};

export type FirstSliceRepository = import('./original-system-check.js').OriginalSystemCheckRepository & import('./original-admin-session.js').OriginalAdminSessionRepository & import('./original-monitor-store.js').OriginalMonitorRepository & import('./original-command-queue.js').OriginalCommandRepository & ParticipantAccessRepository & import('./original-session-token.js').OriginalSessionTokenRepository & {
  getApplicationSettings(): Promise<ApplicationSettings | null>;
  saveApplicationSettings(settings: ApplicationSettings): Promise<void>;
  /** Read, validate assets, and commit settings plus audit in one shared write boundary. */
  mutateApplicationSettings(transform: (previous: ApplicationSettings | null, assets?: ReadonlyArray<import('./original-application-asset.js').OriginalApplicationAsset>) => {settings:ApplicationSettings; auditEvent:AdminAuditEvent}, originalAssets?:true): Promise<ApplicationSettings>;
  getOriginalApplicationAssets(context?:import('./original-application-asset.js').OriginalApplicationAssetContext):Promise<{assets:import('./original-application-asset.js').OriginalApplicationAsset[];settings:ApplicationSettings|null;scopedAssignments:Record<string,string>}>;
  getOriginalApplicationAssetByStoredName(storedName:string):Promise<ApplicationAsset|null>;
  listApplicationAssets(): Promise<ApplicationAsset[]>;
  getApplicationAssetById(
    applicationAssetId: string
  ): Promise<ApplicationAsset | null>;
  getApplicationAssetByOriginalName(
    originalName: string
  ): Promise<ApplicationAsset | null>;
  saveApplicationAsset(applicationAsset: ApplicationAsset, replaceByOriginalName?: boolean): Promise<{ applicationAsset: ApplicationAsset; replaced: boolean; originalAsset: import('./original-application-asset.js').OriginalApplicationAsset }>;
  deleteApplicationAsset(applicationAssetId: string): Promise<boolean>;
  mutateApplicationAssetDeletion(input: import("./application-asset-mutation.js").ApplicationAssetDeletionInput): Promise<ApplicationAsset | null>;
  listAttachmentFilesByWorkspace(
    tenantId: string,
    workspaceId: string
  ): Promise<AttachmentFile[]>;
  getAttachmentFileById(attachmentFileId: string): Promise<AttachmentFile | null>;
  saveAttachmentFile(attachmentFile: AttachmentFile): Promise<void>;
  deleteAttachmentFile(attachmentFileId: string): Promise<boolean>;
  listAdminUsers(): Promise<AdminUser[]>;
  listAdminIdentities?(): Promise<Pick<AdminUser, "adminUserId" | "username">[]>;
  getAdminUserById(adminUserId: string): Promise<AdminUser | null>;
  getAdminUserByUsername(username: string): Promise<AdminUser | null>;
  getAdminLoginAttempt(username: string): Promise<AdminLoginAttempt | null>;
  recordAdminLoginFailure(input: {
    username: string;
    attemptedAt: string;
    expiresAt: string;
  }): Promise<AdminLoginAttempt>;
  consumeProofOfWorkChallenge(input: {
    challengeId: string;
    consumedAt: string;
    expiresAt: string;
  }): Promise<boolean>;
  saveAdminUser(adminUser: AdminUser): Promise<void>;
  deleteAdminUser(adminUserId: string): Promise<{
    deletedRoleAssignmentCount: number;
    deletedSessionCount: number;
  }>;
  listAdminRoleAssignmentsByUserId(
    adminUserId: string
  ): Promise<AdminRoleAssignment[]>;
  saveAdminRoleAssignment(roleAssignment: AdminRoleAssignment): Promise<void>;
  deleteAdminRoleAssignment(roleAssignmentId: string): Promise<void>;
  listAdminAuditEvents(): Promise<AdminAuditEvent[]>;
  saveAdminAuditEvent(auditEvent: AdminAuditEvent): Promise<void>;
  listAdminSessions(): Promise<AdminSession[]>;
  getAdminSessionByToken(token: string): Promise<AdminSession | null>;
  saveAdminSession(adminSession: AdminSession, earlierLoginAttempt?: AdminLoginAttempt): Promise<void>;
  getTenantByKey(tenantKey: string): Promise<Tenant | null>;
  listTenants(): Promise<Tenant[]>;
  saveTenant(tenant: Tenant): Promise<void>;
  getWorkspaceByScope(
    tenantKey: string,
    workspaceKey: string
  ): Promise<Workspace | null>;
  getWorkspaceByWorkspaceKey(workspaceKey: string): Promise<Workspace | null>;
  listWorkspacesByTenantId(tenantId: string): Promise<Workspace[]>;
  saveWorkspace(scope: {
    tenantKey: string;
    workspaceKey: string;
    workspace: Workspace;
  }): Promise<void>;
  deleteWorkspaceAggregate(input: {
    tenantKey: string;
    workspaceKey: string;
    tenantId: string;
    workspaceId: string;
    auditEvent: AdminAuditEvent;
  }): Promise<WorkspaceAggregateDeletionCounts | null>;
  /** Omitted kinds return all scoped events; an explicit empty list returns none. */
  listWorkspaceActivityEventsByWorkspace(
    tenantId: string,
    workspaceId: string,
    eventTypes?: readonly string[]
  ): Promise<WorkspaceActivityEvent[]>;
  saveWorkspaceActivityEvent(
    activityEvent: WorkspaceActivityEvent,
    authority?: OriginalWorkspaceWriteAuthority
  ): Promise<void>;
  /** Compare with current reports and append an import in the same write boundary. */
  saveSystemCheckReportImport(
    activityEvent: WorkspaceActivityEvent,
    findExisting: (events: WorkspaceActivityEvent[]) => SystemCheckReport | undefined
  ): Promise<SystemCheckReport | undefined>;
  deleteWorkspaceActivityEventsByIds(activityEventIds: string[]): Promise<number>;
  deleteOriginalSystemCheckReportEvents(input: {
    authority: OriginalWorkspaceWriteAuthority;
    activityEventIds: string[];
  }): Promise<string[]>;
  getSourcePackageById(sourcePackageId: string): Promise<SourcePackage | null>;
  /** One snapshot of file lineage plus only the documents required by the
   * indicated projection. Not a source of historical archives or write data. */
  readWorkspaceFileSnapshot?(tenantId: string, workspaceId: string, documents: WorkspaceSnapshotDocuments): Promise<{
    sourcePackages: SourcePackage[]; activityEvents: WorkspaceActivityEvent[];
  }>;
  listSourcePackagesByWorkspace(
    tenantId: string,
    workspaceId: string
  ): Promise<SourcePackage[]>;
  saveSourcePackage(sourcePackage: SourcePackage): Promise<void>;
  mutateSourcePackageImport(mutation: SourcePackageImportMutation, authority?: OriginalWorkspaceWriteAuthority): Promise<boolean>;
  reserveSourcePackageAssembly(input: {
    assembledSourcePackage: SourcePackage;
    assemblyActivityEvent: WorkspaceActivityEvent;
    expectedWorkspaceSourcePackageReferenceRevision: string;
    authority?: OriginalWorkspaceWriteAuthority;
  }): Promise<boolean>;
  publishWorkspaceFiles(input: WorkspaceFilePublicationInput, authority?: OriginalWorkspaceWriteAuthority): Promise<boolean>;
  acquireOriginalWorkspaceFileMutation(input:{authority:OriginalWorkspaceWriteAuthority;id:string}):Promise<boolean>;
  releaseOriginalWorkspaceFileMutation(input:{tenantId:string;workspaceId:string;id:string;now?:()=>string}):Promise<void>;
  reserveWorkspaceFileUpload(input: {
    sourcePackage: SourcePackage;
    createdActivityEvent: WorkspaceActivityEvent;
    expectedWorkspaceSourcePackageReferenceRevision: string;
    authority?: OriginalWorkspaceWriteAuthority;
  }): Promise<boolean>;
  reserveSourcePackageReplacement(input: {
    replacedSourcePackageId: string;
    replacementSourcePackage: SourcePackage;
    replacementActivityEvent: WorkspaceActivityEvent;
    expectedWorkspaceSourcePackageReferenceRevision: string;
    authority?: OriginalWorkspaceWriteAuthority;
  }): Promise<boolean>;
  deleteSourcePackageAggregate(input: {
    tenantId: string;
    workspaceId: string;
    sourcePackageId: string;
    expectedImportJobIds: string[];
    expectedContentReleaseIds: string[];
    expectedWorkspaceSourcePackageReferenceRevision: string;
    authority?: OriginalWorkspaceWriteAuthority;
    deletionActivityEvent?: WorkspaceActivityEvent;
  }): Promise<boolean>;
  getImportJobById(importJobId: string): Promise<ImportJob | null>;
  listImportJobsByWorkspace(
    tenantId: string,
    workspaceId: string
  ): Promise<ImportJob[]>;
  saveImportJob(importJob: ImportJob): Promise<void>;
  getContentReleaseById(contentReleaseId: string): Promise<ContentRelease | null>;
  listContentReleasesByWorkspace(
    tenantId: string,
    workspaceId: string
  ): Promise<ContentRelease[]>;
  saveContentRelease(contentRelease: ContentRelease): Promise<void>;
  getContentReleaseActivationRevision(tenantId: string, workspaceId: string): Promise<string>;
  commitContentReleaseActivation(input: ContentReleaseActivationCommit, authority?: OriginalWorkspaceWriteAuthority): Promise<boolean>;
  getParticipantSessionById(
    participantSessionId: string
  ): Promise<ParticipantSession | null>;
  listParticipantSessionsByWorkspace(
    tenantId: string,
    workspaceId: string
  ): Promise<ParticipantSession[]>;
  saveParticipantSession(participantSession: ParticipantSession): Promise<void>;
  /** Refresh imported validity without recreating a concurrently deleted person. */
  updateParticipantSessionValidity(input: {participantSessionId: string; tenantId: string; workspaceId: string; validUntil: string | null}, authority?: OriginalWorkspaceWriteAuthority): Promise<void>;
  /** Atomic native Login/suffix lookup and creation; validate runs before any durable effect. */
  resolveOriginalParticipantSession(candidate: ParticipantSession, validate?: (person: Readonly<ParticipantSession>) => void): Promise<import('./original-person-identity.js').OriginalPersonResolution | null>;
  ensureOriginalPersonCredential(input:import('./original-person-number.js').OriginalPersonCredentialInput):Promise<boolean>;
  listOriginalPersonTestIdentities(scope:import('./original-person-tests.js').OriginalPersonTestScope):Promise<import('./original-person-tests.js').OriginalPersonTestIdentity[]>;
  /** Genuine durable native identity; unknown historical people return null. */
  getOriginalPersonNumber(input: import('./original-person-number.js').OriginalPersonNumberScope): Promise<string | null>;
  /** First validated credential login wins; returns null if the workspace was deleted. */
  getOrCreateOriginalParticipantGroup(input: Omit<import("@testcenter-rewrite-app/domain").OriginalParticipantGroup, "lastModifiedAt">): Promise<import("@testcenter-rewrite-app/domain").OriginalParticipantGroup | null>;
  listOriginalParticipantGroupsByWorkspace(tenantId: string, workspaceId: string): Promise<import("@testcenter-rewrite-app/domain").OriginalParticipantGroup[]>;
  /** Updates one native Login association and all its linked persons atomically. */
  bindOriginalLoginGroup(input: import('./original-login-binding.js').OriginalLoginBindingInput): Promise<import('@testcenter-rewrite-app/domain').OriginalLoginBinding | null>;
  listOriginalLoginBindingsByWorkspace(tenantId: string, workspaceId: string): Promise<import('@testcenter-rewrite-app/domain').OriginalLoginBinding[]>;
  listParticipantRosterEntriesByWorkspace(
    tenantId: string,
    workspaceId: string
  ): Promise<ParticipantRosterEntry[]>;
  listOperationalLoginMigrationCandidatesByWorkspace(
    tenantId: string,
    workspaceId: string
  ): Promise<OriginalTestcenterOperationalLoginCandidate[]>;
  replaceOperationalLoginMigrationCandidatesByWorkspace(
    tenantId: string,
    workspaceId: string,
    candidates: OriginalTestcenterOperationalLoginCandidate[],
    nativeLogins?: import('./original-operational-login.js').OriginalOperationalLogin[],
    expectedPhysicalRosterRevision?: string,
    preserveExistingNativeLogins?: boolean,
    authority?: OriginalWorkspaceWriteAuthority
  ): Promise<boolean>;
  /** Private native identities; never serialized as public migration candidates. */
  listOriginalOperationalLoginsByWorkspace(tenantId: string, workspaceId: string): Promise<import('./original-operational-login.js').OriginalOperationalLogin[]>;
  getParticipantRosterPasswordHash(
    tenantId: string,
    workspaceId: string,
    loginKey: string
  ): Promise<string | null>;
  saveParticipantRosterEntry(
    participantRosterEntry: ParticipantRosterEntry,
    passwordHash: string | null,
    authority?: OriginalWorkspaceWriteAuthority
  ): Promise<void>;
  getParticipantLoginAttempt(
    tenantId: string,
    workspaceId: string,
    loginKey: string
  ): Promise<ParticipantLoginAttempt | null>;
  recordParticipantLoginFailure(input: {
    tenantId: string;
    workspaceId: string;
    loginKey: string;
    attemptedAt: string;
    expiresAt: string;
  }): Promise<ParticipantLoginAttempt>;
  resetParticipantLoginAttempts(
    tenantId: string,
    workspaceId: string,
    loginKey: string
  ): Promise<void>;
  getTestRunById(testRunId: string): Promise<TestRun | null>;
  /** Session claims read only scope/identity/lock/opening metadata, never answer or timer payloads. */
  listOriginalSessionTestFlags(participantSessionId: string): Promise<import('./original-session.js').OriginalSessionTest[]>;
  /** One committed inventory snapshot; never returns response/timer values or private review text. */
  getOriginalUnit(input: import('./original-unit-record.js').OriginalUnitInput, attachmentTestNumber?: string): Promise<import('@testcenter-rewrite-app/domain').OriginalNativeUnit | null>;
  mutateOriginalUnit(input: import('./original-unit-record.js').OriginalUnitInput, transform: import('./original-unit-record.js').OriginalUnitTransform): Promise<import('@testcenter-rewrite-app/domain').OriginalNativeUnit | null>;
  mutateOriginalAttachment(input: OriginalAttachmentMutation): Promise<void>;
  listOriginalUnitsByWorkspace(tenantId: string, workspaceId: string, testRunIds?: string[], options?: {includeLegacyAttachmentParts: true}): Promise<import("@testcenter-rewrite-app/domain").OriginalNativeUnit[]>;
  listOriginalReviews(scope:import('./original-review-record.js').OriginalReviewScope):Promise<import('./original-review-record.js').OriginalNativeReview[]>;
  mutateOriginalReview(scope:import('./original-review-record.js').OriginalReviewScope,operation:import('./original-review-record.js').OriginalReviewMutation):Promise<import('./original-review-record.js').OriginalNativeReview|null>;
  listOriginalReviewsByPerson(scope:{participantSessionId:string;tenantId:string;workspaceId:string}):Promise<import('./original-review-record.js').OriginalNativeReview[]>;
  getOriginalGroupResultInventory(tenantId: string, workspaceId: string): Promise<import('./original-group-results.js').OriginalGroupResultInventory>;
  getOriginalTestAdministrationInventory(tenantId:string,workspaceId:string):Promise<import('./original-test-administration.js').OriginalTestAdministrationInventory>;
  deleteOriginalSelectedTests(input:import('./original-test-deletion.js').OriginalTestDeletionInput):Promise<import('./original-test-deletion.js').OriginalTestDeletionResult|null>;
  /** Commit canonical group Run results and their audit record together. */
  deleteGroupResultsAggregate(input: GroupResultsDeletionInput): Promise<GroupResultsDeletion | null>;
  /** Atomically delete native group snapshots, current session descendants and capabilities. */
  deleteOriginalGroupResults(input: import('./original-group-deletion.js').OriginalGroupDeletionInput): Promise<import('./original-group-deletion.js').OriginalGroupDeletionResult | null>;
  listTestRunsByParticipantSessionId(
    participantSessionId: string
  ): Promise<TestRun[]>;
  getOpenTestRunByParticipantSessionId(
    participantSessionId: string
  ): Promise<TestRun | null>;
  listTestRunsByWorkspace(tenantId: string, workspaceId: string): Promise<TestRun[]>;
  /** Allocate/reuse an Original decimal Test number inside the current parent's write boundary. */
  getOrCreateOriginalWorkspaceNumber(input: import('./original-workspace-number.js').OriginalWorkspaceNumberScope): Promise<string>;
  getOriginalWorkspaceReportSnapshot(input:import('./original-workspace-reports.js').OriginalReportRequest):Promise<import('./original-workspace-reports.js').OriginalWorkspaceReportSnapshot>;
  findOriginalWorkspaceAdministrationScope(workspaceNumber:string):Promise<import('./original-workspace-administration.js').OriginalWorkspaceAdministrationScope|null>;
  matchesOriginalWorkspaceNumber(input: import('./original-workspace-number.js').OriginalWorkspaceNumberScope & {workspaceNumber:string}): Promise<boolean>;
  findOriginalTestNumber(input: {testNumber:string;tenantId:string;workspaceId:string;participantSessionId:string}): Promise<import('./original-test-number.js').OriginalTestNumberRecord|null>;
  /** Append native Test logs under current metadata ownership, without rewriting its Run. */
  appendOriginalTestLogs(input: import('./original-test-log.js').OriginalTestLogInput, logs: ParticipantTestLog[]): Promise<void>;
  lockOriginalTest(input: import('./original-test-number.js').OriginalTestNumberRecord, timestamp: string): Promise<void>;
  getOrCreateOriginalTestNumber(input: import('./original-test-number.js').OriginalTestNumberInput): Promise<string>;
  saveTestRun(testRun: TestRun): Promise<void>;
  /** Read current parent/Run and commit the pure projection, logs and activity in one write boundary. */
  mutateParticipantRun(input: ParticipantRunMutationInput,
    transform: (context: ParticipantRunMutationContext) => ParticipantRunMutationEffect | null
  ): Promise<ParticipantRunMutationResult | null>;
  appendParticipantRunCommand(command: ParticipantRunCommandInput): Promise<ParticipantRunCommand | null>;
  listPendingParticipantRunCommands(scope: ParticipantRunCommandScope): Promise<ParticipantRunCommand[]>;
  acknowledgeParticipantRunCommand(input: ParticipantRunCommandScope & {
    commandId: string;
    acknowledgedAt: string;
  }): Promise<ParticipantRunCommand | null>;
  /** Receipt, Run, logs, activity and optional parent status commit together. */
  applyParticipantRunCommand(input: ParticipantRunCommandApplicationInput,
    transform: (context: ParticipantRunCommandApplicationContext) => ParticipantRunCommandEffect
  ): Promise<ParticipantRunCommandApplicationResult | null>;
  /** Reserve/reuse one exact assignment; initialize a fresh Run and all its artifacts in that same write. */
  getOrCreateOriginalPersonTest(candidate:TestRun, consumeExistingSequence?:boolean):Promise<import('./original-person-tests.js').OriginalPersonTestReservation>;
  getOrCreateTestRunForAssignment(
    candidate: TestRun,
    initialize?: ParticipantAssignmentRunInitializer,
    allocateOriginalNumber?: true
  ): Promise<{ testRun: TestRun; created: boolean; originalTestNumber?: string }>;
  /** Activate the current parent under the same lock as Run eligibility; preserve its other fields. */
  activateParticipantController(input: ParticipantControllerActivationInput): Promise<ParticipantControllerActivationResult | null>;
  deleteTestRunsByIds(testRunIds: string[]): Promise<number>;
  /** Native reports consume stored collection order, without the UI timestamp sort. */
  listParticipantTestLogsByWorkspace(
    tenantId: string,
    workspaceId: string,
    options?: { order: "collection" }
  ): Promise<ParticipantTestLog[]>;
  listLatestParticipantTestStateLogsByWorkspace(
    tenantId: string,
    workspaceId: string,
    logKeys: string[]
  ): Promise<ParticipantTestLog[]>;
  saveParticipantTestLogs(testLogs: ParticipantTestLog[]): Promise<void>;
  /** Lease transition and its CONNECTION log commit atomically under a run lock. */
  updateParticipantPresence(input: ParticipantPresenceMutation): Promise<ParticipantPresenceTransition>;
  listExpiredParticipantPresence(timestamp: number, limit: number): Promise<Array<{
    testRunId: string; participantSessionId: string;
  }>>;
  deleteParticipantTestLogsByTestRunIds(testRunIds: string[]): Promise<number>;
  getWorkspaceReviewById(reviewId: string): Promise<WorkspaceReview | null>;
  listWorkspaceReviewsByWorkspace(
    tenantId: string,
    workspaceId: string
  ): Promise<WorkspaceReview[]>;
  saveWorkspaceReview(review: WorkspaceReview): Promise<void>;
  deleteWorkspaceReview(reviewId: string): Promise<boolean>;
  deleteWorkspaceReviewsByTestRunIds(testRunIds: string[]): Promise<number>;
};

export type FirstSliceDependencies = {
  repository: FirstSliceRepository;
  idGenerator?: () => string;
  now?: () => string;
  adminSessionTtlMs?: number;
  adminLoginMaxFailures?: number;
  adminLoginFailureWindowMs?: number;
  adminPasswordPolicy?: AdminPasswordPolicy;
  participantAccessTimeZone?: string;
  participantLoginMaxFailures?: number;
  participantLoginFailureWindowMs?: number;
  requireLoginPassword?: boolean;
  originalUiVersion?: '19.0' | '19.2';
  xmlSchemaProfile?: XmlSchemaProfile;
  originalXmlSchemaValidator?: OriginalXmlSchemaValidator;
};

const ADMIN_SESSION_TTL_MS = 12 * 60 * 60 * 1_000;
const DEFAULT_ADMIN_LOGIN_MAX_FAILURES = 5;
const DEFAULT_ADMIN_LOGIN_FAILURE_WINDOW_MS = 30 * 60 * 1_000;
const TEST_RUN_PROGRESS_STATUSES: Array<
  Extract<TestRunStatus, "running" | "paused">
> = ["running", "paused"];
const DEFAULT_PARTICIPANT_LOGIN_MAX_FAILURES = 5;
const DEFAULT_PARTICIPANT_LOGIN_FAILURE_WINDOW_MS = 30 * 60 * 1_000;

const assertParticipantAccessWindow = (
  rosterEntry: Pick<ParticipantRosterEntry, "validFrom" | "validTo"> | null,
  timestamp: string,
  sessionValidUntil?: string | null
): void => {
  const timestampMs = Date.parse(timestamp);
  const validTo = rosterEntry?.validTo ?? null;
  const effectiveValidUntil = [validTo, sessionValidUntil]
    .filter((value): value is string => Boolean(value))
    .sort()[0] ?? null;
  if (
    effectiveValidUntil &&
    Number.isFinite(timestampMs) &&
    Date.parse(effectiveValidUntil) < timestampMs
  ) {
    throw new FirstSliceError(
      410,
      "participant_access_expired",
      `Participant access expired at '${effectiveValidUntil}'.`,
      { validUntil: effectiveValidUntil }
    );
  }
  const validFrom = rosterEntry?.validFrom ?? null;
  if (
    validFrom &&
    Number.isFinite(timestampMs) &&
    Date.parse(validFrom) > timestampMs
  ) {
    throw new FirstSliceError(
      401,
      "participant_access_not_started",
      `Participant access starts at '${validFrom}'.`,
      { validFrom }
    );
  }
};

const resolveParticipantGroupLabel = (
  rosterEntry: Pick<ParticipantRosterEntry, "groupKey" | "groupLabel"> | null | undefined,
  fallbackGroupKey: string
): string => rosterEntry?.groupLabel?.trim() || fallbackGroupKey;

const buildParticipantGroupLabels = (
  rosterEntries: ParticipantRosterEntry[]
): Map<string, string> => {
  const labels = new Map<string, string>();
  for (const rosterEntry of [...rosterEntries].sort(
    (left, right) =>
      right.importedAt.localeCompare(left.importedAt) ||
      left.loginKey.localeCompare(right.loginKey)
  )) {
    const existingLabel = labels.get(rosterEntry.groupKey);
    if (
      existingLabel === undefined ||
      (existingLabel === rosterEntry.groupKey && rosterEntry.groupLabel?.trim())
    ) {
      labels.set(
        rosterEntry.groupKey,
        resolveParticipantGroupLabel(rosterEntry, rosterEntry.groupKey)
      );
    }
  }
  return labels;
};

const normalizeTestRunProgressStatus = (
  value: unknown
): Extract<TestRunStatus, "running" | "paused"> => {
  if (
    typeof value !== "string" ||
    !TEST_RUN_PROGRESS_STATUSES.includes(
      value as Extract<TestRunStatus, "running" | "paused">
    )
  ) {
    throw new FirstSliceError(
      400,
      "test_run_progress_status_invalid",
      "Test run progress status must be 'running' or 'paused'."
    );
  }

  return value as Extract<TestRunStatus, "running" | "paused">;
};

const normalizeMonitorRunCommandType = (value: unknown): MonitorRunCommandType => {
  if (
    typeof value !== "string" ||
    !monitorRunCommandTypes.includes(value as MonitorRunCommandType)
  ) {
    throw new FirstSliceError(
      400,
      "monitor_run_command_type_invalid",
      "Monitor run command type must be 'pause', 'resume', 'complete', 'complete_and_lock', 'goto', 'lock_test', 'unlock_test', 'unlock_navigation', 'lock_navigation', 'set_testlet_time', or 'debug'."
    );
  }

  return value as MonitorRunCommandType;
};

const formatOriginalMonitorCommandLogContent = (input: {
  commandType: MonitorRunCommandType;
  debugArguments?: string[];
  targetUnitKey: string | null;
  reopenedClosedTestlet: boolean;
  remainingSeconds: number | null;
}): string | null => {
  switch (input.commandType) {
    case "debug":
      return ["debug", ...input.debugArguments ?? []].join(" ");
    case "pause":
    case "resume":
      return input.commandType;
    case "complete":
      return "terminate";
    case "complete_and_lock":
      return "terminate lock";
    case "goto":
      return input.targetUnitKey
        ? [
            "goto",
            "id",
            input.targetUnitKey,
            input.reopenedClosedTestlet && input.remainingSeconds != null
              ? `| closed timeblock reopened - new remaining time ${input.remainingSeconds}`
              : ""
          ].filter(Boolean).join(" ")
        : null;
    default:
      return null;
  }
};

const normalizeMonitorGotoTargetUnitKey = (value: unknown): string => {
  if (typeof value !== "string" || !value.trim()) {
    throw new FirstSliceError(
      400,
      "monitor_goto_target_unit_required",
      "targetUnitKey is required for a monitor goto command."
    );
  }
  return value.trim();
};

const normalizeMonitorTimeTargetUnitKey = (value: unknown): string => {
  if (typeof value !== "string" || !value.trim()) {
    throw new FirstSliceError(
      400,
      "monitor_time_target_unit_required",
      "targetUnitKey is required for a monitor set-testlet-time command."
    );
  }
  return value.trim();
};

const normalizeMonitorTimeRemainingSeconds = (value: unknown): number => {
  const remainingSeconds = Number(value);
  if (
    !Number.isInteger(remainingSeconds) ||
    remainingSeconds < 1 ||
    remainingSeconds > 86_400
  ) {
    throw new FirstSliceError(
      400,
      "monitor_time_remaining_seconds_invalid",
      "remainingSeconds must be an integer from 1 through 86400."
    );
  }
  return remainingSeconds;
};

const normalizeParticipantLoginKey = (value: unknown): string => {
  const loginKey = String(value ?? "").trim();
  if (!loginKey) {
    throw new FirstSliceError(
      400,
      "participant_login_key_required",
      "Participant loginKey is required."
    );
  }

  return loginKey;
};

const normalizeParticipantWorkspaceKey = (value: unknown): string => {
  const workspaceKey = String(value ?? "").trim();
  if (!workspaceKey) {
    throw new FirstSliceError(
      400,
      "participant_workspace_key_required",
      "Participant workspaceKey is required."
    );
  }

  return workspaceKey;
};

const normalizeOptionalParticipantTenantKey = (value: unknown): string | null => {
  if (value === undefined || value === null) {
    return null;
  }

  if (typeof value !== "string") {
    throw new FirstSliceError(
      400,
      "participant_tenant_key_invalid",
      "Participant tenantKey must be a string when provided."
    );
  }

  return value.trim() || null;
};

const normalizeParticipantSessionId = (value: unknown): string => {
  if (typeof value !== "string" || value.trim() === "") {
    throw new FirstSliceError(
      400,
      "participant_session_id_required",
      "participantSessionId is required."
    );
  }

  return value.trim();
};

const normalizeTestRunId = (value: unknown): string => {
  if (typeof value !== "string" || value.trim() === "") {
    throw new FirstSliceError(
      400,
      "test_run_id_required",
      "testRunId is required."
    );
  }

  return value.trim();
};

const normalizeOptionalParticipantDeliveryId = (
  value: unknown
): string | undefined => {
  if (value === undefined || value === null) {
    return undefined;
  }
  if (
    typeof value !== "string" ||
    !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,199}$/.test(value.trim())
  ) {
    throw new FirstSliceError(
      400,
      "participant_delivery_id_invalid",
      "deliveryId must contain 1–200 URL-safe identifier characters when provided."
    );
  }
  return value.trim();
};

const normalizeOptionalParticipantResponseTimestamp = (value: unknown): number | undefined => {
  if (value === undefined) return undefined;
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value <= 0) {
    throw new FirstSliceError(400, "participant_response_timestamps_invalid", "responseTimestamp must be a positive safe integer when provided.");
  }
  return value;
};

const participantProgressPayloadSha256 = (value: unknown): string => createHash("sha256").update(
  JSON.stringify(value, (_key, item) => item !== null && typeof item === "object" && !Array.isArray(item)
    ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)) : item)
).digest("hex");

const nativeCommandPayloadSha256 = (request: ParticipantNativeCommandRequest): string => participantProgressPayloadSha256({
  kind: "participant-native-command/v1", keyword: request.keyword, arguments: request.arguments,
  controllerStatus: request.controllerStatus, timeStamp: request.timeStamp,
  ...(request.controllerDispatch ? { controllerDispatch: request.controllerDispatch } : {}),
  ...(request.terminationNoop ? { terminationNoop: true } : {}),
  ...(request.commandCompletion ? { commandCompletion: request.commandCompletion } : {})
});

const requireCommandCompletionProtocol = (value: unknown): void => {
  if (value !== undefined && value !== "browser-v1") throw new FirstSliceError(400,
    "participant_command_completion_invalid", "Unsupported command completion protocol.");
};

const usesBrowserControllerLifecycle = (value: unknown): boolean => {
  if (value !== undefined && value !== "browser-v1") {
    throw new FirstSliceError(400, "participant_controller_lifecycle_invalid", "Unsupported controller lifecycle.");
  }
  return value === "browser-v1";
};

const normalizeOptionalRuntimeBookletKey = (value: unknown): string | undefined => {
  if (value === undefined || value === null) {
    return undefined;
  }

  if (typeof value !== "string") {
    throw new FirstSliceError(
      400,
      "booklet_key_invalid",
      "bookletKey must be a string when provided."
    );
  }

  return value.trim() || undefined;
};

const normalizeOptionalCurrentUnitKey = (value: unknown): string | null => {
  if (value === undefined || value === null) {
    return null;
  }

  if (typeof value !== "string") {
    throw new FirstSliceError(
      400,
      "current_unit_key_invalid",
      "currentUnitKey must be a string when provided."
    );
  }

  return value.trim() || null;
};

const normalizeOptionalResponseUnitKey = (value: unknown): string | null => {
  if (value === undefined || value === null) {
    return null;
  }

  if (typeof value !== "string") {
    throw new FirstSliceError(
      400,
      "response_unit_key_invalid",
      "responseUnitKey must be a string when provided."
    );
  }

  return value.trim() || null;
};

const normalizeOptionalUnitResponse = (value: unknown): string | null => {
  if (value === undefined || value === null) {
    return null;
  }

  if (typeof value !== "string") {
    throw new FirstSliceError(
      400,
      "unit_response_invalid",
      "unitResponse must be a string when provided."
    );
  }

  return value;
};

const normalizeTransientUnitResponses = (
  value: unknown
): Record<string, string> => {
  if (value === undefined || value === null) {
    return {};
  }
  if (typeof value !== "object" || Array.isArray(value)) {
    throw new FirstSliceError(
      400,
      "transient_unit_responses_invalid",
      "transientUnitResponses must be an object when provided."
    );
  }
  return Object.fromEntries(
    Object.entries(value).map(([unitKey, response]) => {
      const normalizedUnitKey = unitKey.trim();
      if (!normalizedUnitKey || typeof response !== "string") {
        throw new FirstSliceError(
          400,
          "transient_unit_responses_invalid",
          "Every transient response must use a non-empty Unit key and string value."
        );
      }
      return [normalizedUnitKey, response];
    })
  );
};

const buildWorkspaceSourcePackageDependencyGraph = (input: {
  rootSourcePackage: SourcePackage;
  sourcePackages: SourcePackage[];
  importJobs: ImportJob[];
  contentReleases: ContentRelease[];
  activityEvents: WorkspaceActivityEvent[];
}): WorkspaceSourcePackageDependencyGraph => {
  const nodes = new Map<string, WorkspaceFileDependencyNode>();
  const edges = new Map<string, WorkspaceFileDependencyEdge>();
  const sourceNodeId = (sourcePackageId: string): string =>
    `source-package:${sourcePackageId}`;
  const assetNodeId = (
    sourcePackageId: string,
    nodeType: WorkspaceFileDependencyNode["nodeType"],
    key: string
  ): string =>
    `source-package:${sourcePackageId}:${nodeType}:${encodeURIComponent(key)}`;
  const addNode = (node: WorkspaceFileDependencyNode): string => {
    if (!nodes.has(node.nodeId)) {
      nodes.set(node.nodeId, node);
    }
    return node.nodeId;
  };
  const addEdge = (edge: WorkspaceFileDependencyEdge): void => {
    if (edge.fromNodeId === edge.toNodeId) {
      return;
    }
    edges.set(
      `${edge.fromNodeId}\u0000${edge.relationshipType}\u0000${edge.toNodeId}`,
      edge
    );
  };

  const knownSourcePackageIds = new Set(
    input.sourcePackages.map(sourcePackage => sourcePackage.sourcePackageId)
  );
  for (const event of input.activityEvents) {
    if (
      event.eventType !== "source_package_assembled" ||
      !knownSourcePackageIds.has(event.subjectId)
    ) {
      continue;
    }
    const members = event.details.sourcePackages;
    if (!Array.isArray(members)) {
      continue;
    }
    for (const member of members) {
      if (
        !member ||
        typeof member !== "object" ||
        !("sourcePackageId" in member) ||
        typeof member.sourcePackageId !== "string" ||
        !knownSourcePackageIds.has(member.sourcePackageId)
      ) {
        continue;
      }
      addEdge({
        fromNodeId: sourceNodeId(event.subjectId),
        toNodeId: sourceNodeId(member.sourcePackageId),
        relationshipType: "assembled_from"
      });
    }
  }

  const relatedSourceNodeIds = new Set<string>([
    sourceNodeId(input.rootSourcePackage.sourcePackageId)
  ]);
  const pendingSourceNodeIds = [...relatedSourceNodeIds];
  const assemblyEdges = [...edges.values()];
  while (pendingSourceNodeIds.length > 0) {
    const currentNodeId = pendingSourceNodeIds.shift();
    if (!currentNodeId) {
      continue;
    }
    for (const edge of assemblyEdges) {
      const relatedNodeId =
        edge.fromNodeId === currentNodeId
          ? edge.toNodeId
          : edge.toNodeId === currentNodeId
            ? edge.fromNodeId
            : null;
      if (relatedNodeId && !relatedSourceNodeIds.has(relatedNodeId)) {
        relatedSourceNodeIds.add(relatedNodeId);
        pendingSourceNodeIds.push(relatedNodeId);
      }
    }
  }

  const sourcePackageIdByImportJobId = new Map(
    input.importJobs.map(importJob => [
      importJob.importJobId,
      importJob.sourcePackageId
    ])
  );
  const releasesBySourcePackageId = new Map<string, ContentRelease[]>();
  for (const release of input.contentReleases) {
    const sourcePackageId = sourcePackageIdByImportJobId.get(release.importJobId);
    if (!sourcePackageId) {
      continue;
    }
    const releases = releasesBySourcePackageId.get(sourcePackageId) ?? [];
    releases.push(release);
    releasesBySourcePackageId.set(sourcePackageId, releases);
  }

  for (const sourcePackage of input.sourcePackages) {
    if (!relatedSourceNodeIds.has(sourceNodeId(sourcePackage.sourcePackageId))) {
      continue;
    }
    addNode({
      nodeId: sourceNodeId(sourcePackage.sourcePackageId),
      nodeType: "source_package",
      key: sourcePackage.sourcePackageId,
      label: sourcePackage.fileName,
      sourcePackageId: sourcePackage.sourcePackageId,
      fileType: classifyWorkspaceSourcePackage(
        sourcePackage,
        decodePersistedSourceDocument(sourcePackage)
      ),
      status: sourcePackage.status
    });
    const latestRelease = (releasesBySourcePackageId.get(
      sourcePackage.sourcePackageId
    ) ?? [])
      .sort((left, right) => right.createdAt.localeCompare(left.createdAt))[0];
    const runtimeSnapshot = latestRelease?.runtimeSnapshot;
    const bookletEntries =
      runtimeSnapshot?.bookletEntries ??
      sourcePackage.contentStructure?.bookletEntries ??
      [];
    const playerEntries =
      runtimeSnapshot?.playerEntries ??
      sourcePackage.contentStructure?.playerEntries ??
      [];
    const systemCheckEntries =
      runtimeSnapshot?.systemCheckEntries ??
      sourcePackage.contentStructure?.systemCheckEntries ??
      [];
    const rootId = sourceNodeId(sourcePackage.sourcePackageId);
    const playerNodeIds = new Map<string, string>();
    for (const player of playerEntries) {
      const nodeId = addNode({
        nodeId: assetNodeId(
          sourcePackage.sourcePackageId,
          "player",
          player.playerKey
        ),
        nodeType: "player",
        key: player.playerKey,
        label: player.playerKey,
        sourcePackageId: sourcePackage.sourcePackageId
      });
      playerNodeIds.set(player.playerKey.toLowerCase(), nodeId);
      addEdge({
        fromNodeId: rootId,
        toNodeId: nodeId,
        relationshipType: "contains_resource"
      });
    }

    const unitNodeIds = new Map<string, string>();
    const ensureUnitNode = (unit: {
      unitKey: string;
      originalUnitId?: string;
      displayLabel: string;
      playerKey?: string;
      unitDefinition?: string;
      unitDefinitionType?: string;
      codingScheme?: UnitCodingScheme;
    }): string => {
      const unitIdentity = unit.originalUnitId || unit.unitKey;
      const normalizedUnitIdentity = unitIdentity.toLowerCase();
      const existingNodeId = unitNodeIds.get(normalizedUnitIdentity);
      if (existingNodeId) {
        return existingNodeId;
      }
      const unitNodeId = addNode({
        nodeId: assetNodeId(
          sourcePackage.sourcePackageId,
          "unit",
          unitIdentity
        ),
        nodeType: "unit",
        key: unitIdentity,
        label: unit.displayLabel || unit.unitKey,
        sourcePackageId: sourcePackage.sourcePackageId
      });
      unitNodeIds.set(normalizedUnitIdentity, unitNodeId);
      if (unit.playerKey) {
        const playerNodeId =
          playerNodeIds.get(unit.playerKey.toLowerCase()) ??
          addNode({
            nodeId: assetNodeId(
              sourcePackage.sourcePackageId,
              "player",
              unit.playerKey
            ),
            nodeType: "player",
            key: unit.playerKey,
            label: unit.playerKey,
            sourcePackageId: sourcePackage.sourcePackageId
          });
        playerNodeIds.set(unit.playerKey.toLowerCase(), playerNodeId);
        addEdge({
          fromNodeId: unitNodeId,
          toNodeId: playerNodeId,
          relationshipType: "uses_player"
        });
      }
      if (unit.unitDefinition) {
        const definitionNodeId = addNode({
          nodeId: assetNodeId(
            sourcePackage.sourcePackageId,
            "definition",
            unitIdentity
          ),
          nodeType: "definition",
          key: unitIdentity,
          label: unit.unitDefinitionType || `${unit.displayLabel} definition`,
          sourcePackageId: sourcePackage.sourcePackageId
        });
        addEdge({
          fromNodeId: unitNodeId,
          toNodeId: definitionNodeId,
          relationshipType: "uses_definition"
        });
      }
      if (unit.codingScheme) {
        const codingSchemeNodeId = addNode({
          nodeId: assetNodeId(
            sourcePackage.sourcePackageId,
            "coding_scheme",
            unitIdentity
          ),
          nodeType: "coding_scheme",
          key: unitIdentity,
          label: `${unit.displayLabel} coding scheme${
            unit.codingScheme.version ? ` ${unit.codingScheme.version}` : ""
          }`,
          sourcePackageId: sourcePackage.sourcePackageId
        });
        addEdge({
          fromNodeId: unitNodeId,
          toNodeId: codingSchemeNodeId,
          relationshipType: "uses_coding_scheme"
        });
      }
      return unitNodeId;
    };

    for (const booklet of bookletEntries) {
      const bookletNodeId = addNode({
        nodeId: assetNodeId(
          sourcePackage.sourcePackageId,
          "booklet",
          booklet.bookletKey
        ),
        nodeType: "booklet",
        key: booklet.bookletKey,
        label: booklet.displayLabel,
        sourcePackageId: sourcePackage.sourcePackageId
      });
      addEdge({
        fromNodeId: rootId,
        toNodeId: bookletNodeId,
        relationshipType: "contains_booklet"
      });
      for (const unit of booklet.unitEntries) {
        addEdge({
          fromNodeId: bookletNodeId,
          toNodeId: ensureUnitNode(unit),
          relationshipType: "contains_unit"
        });
      }
    }

    for (const systemCheck of systemCheckEntries) {
      const systemCheckNodeId = addNode({
        nodeId: assetNodeId(
          sourcePackage.sourcePackageId,
          "system_check",
          systemCheck.checkId
        ),
        nodeType: "system_check",
        key: systemCheck.checkId,
        label: systemCheck.displayLabel,
        sourcePackageId: sourcePackage.sourcePackageId
      });
      addEdge({
        fromNodeId: rootId,
        toNodeId: systemCheckNodeId,
        relationshipType: "contains_system_check"
      });
      if (systemCheck.unitKey) {
        const resolvedUnit =
          systemCheck.unitEntry?.unitKey.toLowerCase() ===
          systemCheck.unitKey.toLowerCase()
            ? systemCheck.unitEntry
            : {
                unitKey: systemCheck.unitKey,
                displayLabel: systemCheck.unitKey
              };
        const unitNodeId =
          unitNodeIds.get(systemCheck.unitKey.toLowerCase()) ??
          ensureUnitNode(resolvedUnit);
        addEdge({
          fromNodeId: systemCheckNodeId,
          toNodeId: unitNodeId,
          relationshipType: "uses_unit"
        });
      }
    }

    for (const resource of runtimeSnapshot?.resourceEntries ?? []) {
      const resourceNodeId = addNode({
        nodeId: assetNodeId(
          sourcePackage.sourcePackageId,
          "resource",
          resource.resourcePath
        ),
        nodeType: "resource",
        key: resource.resourcePath,
        label: resource.resourcePath,
        sourcePackageId: sourcePackage.sourcePackageId
      });
      addEdge({
        fromNodeId: rootId,
        toNodeId: resourceNodeId,
        relationshipType: "contains_resource"
      });
    }
  }

  const rootNodeId = sourceNodeId(input.rootSourcePackage.sourcePackageId);
  const allEdges = [...edges.values()];
  const outgoingNodeIds = new Map<string, Set<string>>();
  const incomingNodeIds = new Map<string, Set<string>>();
  const connectedNodeIdsByNodeId = new Map<string, Set<string>>();
  const addAdjacentNode = (
    adjacency: Map<string, Set<string>>,
    nodeId: string,
    adjacentNodeId: string
  ): void => {
    const adjacentNodeIds = adjacency.get(nodeId) ?? new Set<string>();
    adjacentNodeIds.add(adjacentNodeId);
    adjacency.set(nodeId, adjacentNodeIds);
  };
  for (const edge of allEdges) {
    addAdjacentNode(outgoingNodeIds, edge.fromNodeId, edge.toNodeId);
    addAdjacentNode(incomingNodeIds, edge.toNodeId, edge.fromNodeId);
    addAdjacentNode(connectedNodeIdsByNodeId, edge.fromNodeId, edge.toNodeId);
    addAdjacentNode(connectedNodeIdsByNodeId, edge.toNodeId, edge.fromNodeId);
  }
  const walk = (direction: "outgoing" | "incoming"): Set<string> => {
    const visited = new Set<string>();
    const pending = [rootNodeId];
    while (pending.length > 0) {
      const currentNodeId = pending.shift();
      if (!currentNodeId) {
        continue;
      }
      const adjacentNodeIds =
        direction === "outgoing"
          ? outgoingNodeIds.get(currentNodeId)
          : incomingNodeIds.get(currentNodeId);
      for (const nextNodeId of adjacentNodeIds ?? []) {
        if (nextNodeId !== rootNodeId && !visited.has(nextNodeId)) {
          visited.add(nextNodeId);
          pending.push(nextNodeId);
        }
      }
    }
    return visited;
  };
  const connectedNodeIds = new Set<string>([rootNodeId]);
  const pendingConnected = [rootNodeId];
  while (pendingConnected.length > 0) {
    const currentNodeId = pendingConnected.shift();
    if (!currentNodeId) {
      continue;
    }
    for (const nextNodeId of connectedNodeIdsByNodeId.get(currentNodeId) ?? []) {
      if (!connectedNodeIds.has(nextNodeId)) {
        connectedNodeIds.add(nextNodeId);
        pendingConnected.push(nextNodeId);
      }
    }
  }
  const directDependencyNodeIds = allEdges
    .filter(edge => edge.fromNodeId === rootNodeId)
    .map(edge => edge.toNodeId);
  const directDependentNodeIds = allEdges
    .filter(edge => edge.toNodeId === rootNodeId)
    .map(edge => edge.fromNodeId);
  const compareNodeIds = (left: string, right: string): number =>
    (nodes.get(left)?.label ?? left).localeCompare(nodes.get(right)?.label ?? right);

  return {
    rootNodeId,
    nodes: [...nodes.values()]
      .filter(node => connectedNodeIds.has(node.nodeId))
      .sort((left, right) =>
        left.nodeId === rootNodeId
          ? -1
          : right.nodeId === rootNodeId
            ? 1
            : left.nodeType.localeCompare(right.nodeType) ||
              left.label.localeCompare(right.label)
      ),
    edges: allEdges
      .filter(
        edge =>
          connectedNodeIds.has(edge.fromNodeId) &&
          connectedNodeIds.has(edge.toNodeId)
      )
      .sort((left, right) =>
        left.relationshipType.localeCompare(right.relationshipType) ||
        left.fromNodeId.localeCompare(right.fromNodeId) ||
        left.toNodeId.localeCompare(right.toNodeId)
      ),
    directDependencyNodeIds: [...new Set(directDependencyNodeIds)].sort(
      compareNodeIds
    ),
    transitiveDependencyNodeIds: [...walk("outgoing")].sort(compareNodeIds),
    directDependentNodeIds: [...new Set(directDependentNodeIds)].sort(
      compareNodeIds
    ),
    transitiveDependentNodeIds: [...walk("incoming")].sort(compareNodeIds)
  };
};

const resolveUniqueWorkspaceByWorkspaceKey = async (
  repository: FirstSliceRepository,
  workspaceKey: string
): Promise<Workspace | null> => {
  const tenants = await repository.listTenants();
  const workspaces = (
    await Promise.all(
      tenants.map(tenant => repository.listWorkspacesByTenantId(tenant.tenantId))
    )
  )
    .flat()
    .filter(workspace => workspace.workspaceKey === workspaceKey);

  if (workspaces.length > 1) {
    throw new FirstSliceError(
      409,
      "participant_workspace_ambiguous",
      `Workspace key '${workspaceKey}' exists in multiple tenants. Provide tenantKey when signing in as a participant.`,
      {
        workspaceKey,
        matchingWorkspaceCount: workspaces.length
      }
    );
  }

  return workspaces[0] ?? null;
};

const resolveUniqueWorkspaceByParticipantLoginKey = async (
  repository: FirstSliceRepository,
  loginKey: string,
  tenantKey: string | null
): Promise<Workspace> => {
  const tenants = tenantKey
    ? [await repository.getTenantByKey(tenantKey)].filter(
        (tenant): tenant is Tenant => tenant !== null
      )
    : await repository.listTenants();
  const workspaces = (
    await Promise.all(
      tenants.map(tenant => repository.listWorkspacesByTenantId(tenant.tenantId))
    )
  ).flat();
  const matchingWorkspaces: Workspace[] = [];
  for (const workspace of workspaces) {
    const matches = (
      await repository.listParticipantRosterEntriesByWorkspace(
        workspace.tenantId,
        workspace.workspaceId
      )
    ).some(entry => entry.loginKey === loginKey);
    if (matches) {
      matchingWorkspaces.push(workspace);
    }
  }

  if (matchingWorkspaces.length !== 1) {
    throw new FirstSliceError(
      matchingWorkspaces.length === 0 ? 401 : 409,
      matchingWorkspaces.length === 0
        ? "participant_login_invalid"
        : "participant_login_ambiguous",
      matchingWorkspaces.length === 0
        ? "Participant login is invalid."
        : `Participant login '${loginKey}' exists in multiple workspaces. Use the complete participant entry link.`,
      matchingWorkspaces.length === 0
        ? undefined
        : {
            matchingWorkspaceCount: matchingWorkspaces.length
          }
    );
  }

  return matchingWorkspaces[0]!;
};

const findParticipantRosterEntryByLoginKey = async (
  repository: FirstSliceRepository,
  tenantId: string,
  workspaceId: string,
  loginKey: string
): Promise<ParticipantRosterEntry | null> => {
  const entries = await repository.listParticipantRosterEntriesByWorkspace(
    tenantId,
    workspaceId
  );
  return entries.find(entry => entry.loginKey === loginKey) ?? null;
};

/** XMLFileTesttakers uppercases the authored reference before appending raw
 * Booklet-state presets. Keep this native spelling separate from canonical IDs. */
const getOriginalParticipantBookletAssignments=(entry:RosterBooklets)=>getParticipantRosterBookletAssignments(entry).map(assignment=>{
  const reference=assignment.bookletKey;
  if(!assignment.assignmentKey.startsWith(reference))throw new FirstSliceError(409,'original_assignment_history_unknown','The authored Original Test reference is unavailable.');
  const nativeReference=reference.replace(/[a-z]/g,letter=>letter.toUpperCase());
  const name=parseOriginalTestName(nativeReference+assignment.assignmentKey.slice(reference.length));
  return{...assignment,bookletKey:name.fileId,assignmentKey:name.name,statePreset:name.states};
});

const participantRosterRequiresCode = (
  entry: ParticipantRosterEntry | null | undefined
): boolean =>
  getParticipantRosterBookletAssignments(entry).some(
    assignment => (assignment.accessCodes?.length ?? 0) > 0
  );

// Original PHP strtolower folds ASCII codes without conflating Unicode letters.
const normalizeParticipantCode = (code: string | null | undefined): string =>
  String(code ?? "").trim().replace(/[A-Z]/g, letter => letter.toLowerCase());

const getParticipantCodeBookletAssignments = (
  entry: ParticipantRosterEntry | null | undefined,
  participantCode: string | null | undefined
): NonNullable<ParticipantRosterEntry["bookletAssignments"]> => {
  const assignments = getParticipantRosterBookletAssignments(entry);
  if (entry?.originalLoginIdentity) return selectOriginalParticipantAssignments(assignments, participantCode);
  if (!assignments.some(assignment => (assignment.accessCodes?.length ?? 0) > 0)) return assignments;
  const normalizedCode = normalizeParticipantCode(participantCode);
  if (!normalizedCode) return [];
  return assignments.filter(
    assignment =>
      !assignment.accessCodes?.length ||
      assignment.accessCodes.some(
        code => normalizeParticipantCode(code) === normalizedCode
      )
  );
};

const sanitizeParticipantRosterEntryForSession = (
  entry: ParticipantRosterEntry | null,
  participantCode: string | null | undefined
): PublicParticipantRosterEntry | null => {
  if (!entry) {
    return null;
  }
  const bookletAssignments = getParticipantCodeBookletAssignments(
    entry,
    participantCode
  ).map(({ accessCodes: _accessCodes, ...assignment }) => assignment);
  const bookletKeys = [
    ...new Set(bookletAssignments.map(assignment => assignment.bookletKey))
  ];
  return {
    ...toPublicParticipantRosterEntry(entry),
    bookletKey: bookletKeys[0] ?? null,
    bookletKeys,
    bookletAssignments,
    bookletStatePresets: Object.fromEntries(
      Object.entries(entry.bookletStatePresets ?? {}).filter(([bookletKey]) =>
        bookletKeys.includes(bookletKey)
      )
    )
  };
};

const buildParticipantRuntimeBooklets = (input: {
  contentRelease: ContentRelease;
  participantRosterEntry: ParticipantRosterEntry | null;
  participantCode?: string | null;
  testRuns: TestRun[];
}): ParticipantRuntimeBooklet[] => {
  const assignedBooklets = getParticipantCodeBookletAssignments(
    input.participantRosterEntry,
    input.participantCode
  );
  const releaseBooklets = new Map(
    input.contentRelease.runtimeSnapshot.bookletEntries.map(booklet => [
      booklet.bookletKey,
      booklet
    ])
  );
  const runtimeAssignments =
    assignedBooklets.length > 0 || input.participantRosterEntry?.originalLoginIdentity
      ? assignedBooklets
      : input.contentRelease.runtimeSnapshot.bookletEntries.map(booklet => ({
          assignmentKey: booklet.bookletKey,
          bookletKey: booklet.bookletKey,
          statePreset: {}
        }));

  return runtimeAssignments.flatMap(assignment => {
    const booklet = releaseBooklets.get(assignment.bookletKey);
    if (!booklet) {
      return [];
    }
    const bookletRuns = input.testRuns.filter(
      testRun =>
        (input.participantRosterEntry?.originalLoginIdentity
          ? sameOriginalTestName(testRun.originalResultState?.bookletName ?? testRun.bookletAssignmentKey ?? testRun.bookletKey, assignment.assignmentKey)
          : (testRun.bookletAssignmentKey ?? testRun.bookletKey) === assignment.assignmentKey)
    );
    const hasLockedRun = bookletRuns.some(
      testRun => testRun.status !== "completed" && testRun.locked === true
    );
    const hasOpenRun = bookletRuns.some(testRun => testRun.status !== "completed" &&
      !(input.participantRosterEntry?.originalLoginIdentity && testRun.status === "created" && testRun.originalResultState?.lastOpenedAt === null));
    const hasCompletedRun = bookletRuns.some(
      testRun => testRun.status === "completed"
    );
    return [
      {
        bookletKey: assignment.assignmentKey,
        sourceBookletKey: booklet.bookletKey,
        statePreset: assignment.statePreset,
        displayLabel: booklet.displayLabel,
        customTexts: { ...(booklet.customTexts ?? {}) },
        status: hasLockedRun
          ? ("locked" as const)
          : hasOpenRun
          ? ("in_progress" as const)
          : hasCompletedRun
            ? ("completed" as const)
            : ("available" as const)
      }
    ];
  });
};

const resolveParticipantSessionScope = async (
  repository: FirstSliceRepository,
  participantSession: ParticipantSession
): Promise<ParticipantSessionScope> => {
  const tenant = (await repository.listTenants()).find(
    item => item.tenantId === participantSession.tenantId
  );
  const workspace = (
    await repository.listWorkspacesByTenantId(participantSession.tenantId)
  ).find(item => item.workspaceId === participantSession.workspaceId);

  if (!tenant || !workspace) {
    throw new FirstSliceError(
      500,
      "participant_session_scope_not_found",
      `Scope for participant session '${participantSession.participantSessionId}' could not be resolved.`
    );
  }

  return {
    tenantKey: tenant.tenantKey,
    workspaceKey: workspace.workspaceKey
  };
};

const getLatestParticipantSessionRun = async (
  repository: FirstSliceRepository,
  participantSessionId: string
): Promise<TestRun | null> => {
  const testRuns = await repository.listTestRunsByParticipantSessionId(
    participantSessionId
  );

  if (testRuns.length === 0) {
    return null;
  }

  return normalizeTestRun(
    testRuns.sort((left, right) => right.updatedAt.localeCompare(left.updatedAt))[0]!
  );
};

const getSelectedParticipantSessionRun = async (
  repository: FirstSliceRepository,
  participantSession: ParticipantSession,
  requestedTestRunId?: string
): Promise<TestRun | null> => {
  if (requestedTestRunId === undefined) {
    // Preserve historical session-only links. New run-specific links must not
    // follow answer-update chronology or select a different browser tab's run.
    return getLatestParticipantSessionRun(repository, participantSession.participantSessionId);
  }
  const testRunId = normalizeTestRunId(requestedTestRunId);
  const run = await repository.getTestRunById(testRunId);
  if (!run || run.participantSessionId !== participantSession.participantSessionId ||
    run.tenantId !== participantSession.tenantId || run.workspaceId !== participantSession.workspaceId) {
    // Do not disclose whether an unknown or foreign run exists.
    throw new FirstSliceError(404, "test_run_not_found", `Test run '${testRunId}' was not found.`);
  }
  return normalizeTestRun(run);
};

const requireParticipantTestRunUnlocked = (testRun: TestRun): void => {
  if (testRun.locked === true) {
    throw new FirstSliceError(
      423,
      "test_run_locked",
      `Test run '${testRun.testRunId}' is locked and must be unlocked by a monitor.`,
      { testRunId: testRun.testRunId }
    );
  }
};

const requireParticipantTestRunNotMonitorPaused = (testRun: TestRun): void => {
  if (testRun.status === "paused" && testRun.pauseSource === "monitor") {
    throw new FirstSliceError(
      409,
      "test_run_monitor_paused",
      `Test run '${testRun.testRunId}' is paused by a monitor and can only be continued by a monitor.`,
      { testRunId: testRun.testRunId }
    );
  }
};

const applyParticipantExecutionModeToBookletPolicy = (
  policy: BookletRuntimePolicy,
  executionMode: ParticipantExecutionModeDefinition
): BookletRuntimePolicy => ({
  ...policy,
  navigation: {
    ...policy.navigation,
    unitMenuEnabled:
      policy.navigation.unitMenuEnabled || executionMode.showUnitMenu
  },
  timing: {
    ...policy.timing,
    showTimeLeft: policy.timing.showTimeLeft || executionMode.showTimeLeft
  }
});

type DetailedResponseFilters = {
  loginKey?: string;
  groupKey?: string;
  groupKeys?: string[];
  bookletKey?: string;
  participantSessionId?: string;
  testRunId?: string;
  unitKey?: string;
  status?: TestRun["status"];
  limit?: number;
  limitMaximum?: number;
};

type WorkspaceResponseRun = {
  run: TestRun;
  person: ParticipantSession | undefined;
  responses: Map<string, string>;
};

const mergeNativeUnitResponses = async (
  repository: FirstSliceRepository,
  { tenantId, workspaceId }: Workspace,
  selectedRuns: ReadonlyMap<string, WorkspaceResponseRun>,
  resolveBooklet: (run: TestRun) => ContentReleaseBookletEntry | undefined | Promise<ContentReleaseBookletEntry | undefined>,
  unitKeyFilter?: string
): Promise<void> => {
  if (!selectedRuns.size) {
    return;
  }

  const nativeUnits = await repository.listOriginalUnitsByWorkspace(
    tenantId, workspaceId, [...selectedRuns.keys()], { includeLegacyAttachmentParts: true }
  );
  const projectedNativeKeys = new Set<string>();
  for (const unit of nativeUnits) {
    const entry = selectedRuns.get(unit.testRunId);
    if (!entry) {
      throw resultParentUnavailable();
    }
    assertOriginalUnitRecord(unit);
    assertOriginalUnitParent(unit, entry.run, entry.person);
    // An unknown or state-only native Unit contributes no response, as in the group count.
    if (unit.unknownHistory || !unit.parts.length) {
      continue;
    }
    const { responses } = entry;
    const storedResponseKey = responses.has(unit.unitName)
      ? unit.unitName
      : [...responses.keys()].find(key => sameOriginalTestName(key, unit.unitName)) ?? unit.unitName;
    const booklet = await resolveBooklet(entry.run);
    const matchingUnitKeys = booklet?.unitEntries
      .map(entry => entry.unitKey)
      .filter(key => sameOriginalTestName(key, unit.unitName)) ?? [];
    const expectedUnitKey = matchingUnitKeys.includes(unit.unitName)
      ? unit.unitName
      : matchingUnitKeys.length === 1 ? matchingUnitKeys[0]! : storedResponseKey;
    // Retain explicit reads by the old spelling unless it identifies a separate booklet Unit.
    const legacyAlias = expectedUnitKey !== storedResponseKey && !matchingUnitKeys.includes(storedResponseKey)
      ? storedResponseKey
      : undefined;
    const unitKey = unitKeyFilter && unitKeyFilter === legacyAlias ? legacyAlias : expectedUnitKey;
    if (unitKeyFilter && unitKey !== unitKeyFilter) {
      continue;
    }
    const nativeKey = originalUnitRecordKey({ testRunId: unit.testRunId, unitName: unitKey });
    if (projectedNativeKeys.has(nativeKey)) {
      throw new FirstSliceError(409, "original_unit_ambiguous", "The stored Unit identity is ambiguous.");
    }
    projectedNativeKeys.add(nativeKey);
    if (legacyAlias && legacyAlias !== unitKey) {
      responses.delete(legacyAlias);
    }
    responses.set(unitKey, serializeVeronaUnitResponse({
      unitState: {
        dataParts: Object.fromEntries(unit.parts.map(part => [part.id, part.content])),
        unitStateDataType: unit.parts.at(-1)?.responseType
      }
    }));
  }
};

const listDetailedResponsesForWorkspace = async (
  repository: FirstSliceRepository,
  workspace: Workspace,
  input: DetailedResponseFilters & { tenantKey: string; workspaceKey: string },
  projectRelease: (release: ContentRelease) => Promise<ContentRelease>
): Promise<WorkspaceDetailedResponse[]> => {
  const { tenantId, workspaceId } = workspace;
  const { tenantKey, workspaceKey } = input;
  const [participantSessions, participantRosterEntries, testRuns] = await Promise.all([
    repository.listParticipantSessionsByWorkspace(tenantId, workspaceId),
    repository.listParticipantRosterEntriesByWorkspace(tenantId, workspaceId),
    repository.listTestRunsByWorkspace(tenantId, workspaceId)
  ]);
  const participantSessionsById = new Map(
    participantSessions.map(person => [person.participantSessionId, person])
  );
  const participantRosterEntriesByLoginKey = new Map(
    participantRosterEntries.map(entry => [entry.loginKey, entry])
  );
  const filters = {
    loginKey: normalizeExactFilter(input.loginKey),
    groupKey: normalizeExactFilter(input.groupKey),
    groupKeys: input.groupKeys
      ?.map(groupKey => normalizeExactFilter(groupKey))
      .filter((groupKey): groupKey is string => Boolean(groupKey)),
    bookletKey: normalizeExactFilter(input.bookletKey),
    participantSessionId: normalizeExactFilter(input.participantSessionId),
    testRunId: normalizeExactFilter(input.testRunId),
    unitKey: normalizeExactFilter(input.unitKey),
    status: input.status
  };
  const groupKeys = filters.groupKeys && new Set(filters.groupKeys);

  const selectedRuns = new Map(testRuns.flatMap(rawRun => {
    const run = normalizeTestRun(rawRun);
    const person = participantSessionsById.get(run.participantSessionId);
    const loginKey = person?.loginKey ?? "";
    const groupKey = person?.groupKey ?? "";
    const rosterEntry = person ? participantRosterEntriesByLoginKey.get(loginKey) ?? null : null;
    if (
      (filters.loginKey && loginKey !== filters.loginKey) ||
      (filters.groupKey && groupKey !== filters.groupKey) ||
      (groupKeys?.size && !groupKeys.has(groupKey)) ||
      (filters.bookletKey && run.bookletKey !== filters.bookletKey) ||
      (filters.participantSessionId && run.participantSessionId !== filters.participantSessionId) ||
      (filters.testRunId && run.testRunId !== filters.testRunId) ||
      (filters.status && run.status !== filters.status)
    ) {
      return [];
    }
    return [[run.testRunId, {
      run, person, loginKey, groupKey, rosterEntry,
      responses: new Map(Object.entries(run.unitResponses))
    }] as const];
  }));
  const releases = new Map<string, Promise<ContentRelease | null>>();
  const resolveBooklet = async (run: TestRun) => {
    let release = releases.get(run.contentReleaseId);
    if (!release) {
      release = repository.getContentReleaseById(run.contentReleaseId).then(async stored => {
        if (!stored || stored.tenantId !== tenantId || stored.workspaceId !== workspaceId) {
          return null;
        }
        try {
          return await projectRelease(stored);
        } catch (error) {
          if (error instanceof FirstSliceError && error.errorCode === "workspace_file_runtime_unavailable") {
            return stored;
          }
          throw error;
        }
      });
      releases.set(run.contentReleaseId, release);
    }
    return (await release)?.runtimeSnapshot.bookletEntries.find(entry => entry.bookletKey === run.bookletKey);
  };
  await mergeNativeUnitResponses(repository, workspace, selectedRuns, resolveBooklet, filters.unitKey);

  const rows: WorkspaceDetailedResponse[] = [];
  for (const { run, loginKey, groupKey, rosterEntry, responses } of selectedRuns.values()) {
    for (const [unitKey, response] of responses) {
      if (filters.unitKey && unitKey !== filters.unitKey) {
        continue;
      }
      rows.push({
        tenantKey,
        workspaceKey,
        loginKey,
        groupKey,
        participantRosterEntry: toPublicParticipantRosterEntry(rosterEntry),
        participantSessionId: run.participantSessionId,
        testRunId: run.testRunId,
        bookletKey: run.bookletKey,
        unitKey,
        response,
        responseLength: response.length,
        status: run.status,
        updatedAt: run.updatedAt,
        completedAt: run.completedAt
      });
    }
  }
  return rows.sort(
    (left, right) =>
      left.loginKey.localeCompare(right.loginKey) ||
      left.participantSessionId.localeCompare(right.participantSessionId) ||
      left.testRunId.localeCompare(right.testRunId) ||
      left.unitKey.localeCompare(right.unitKey)
  ).slice(0, resolveOperatorReadLimit(input.limit, input.limitMaximum));
};

const listGroupResultsForWorkspace = (input: {
  tenantKey: string;
  workspaceKey: string;
  tenantId: string;
  workspaceId: string;
  inventory: OriginalGroupResultInventory;
  requireCompleteNativeHistory?: boolean;
  participantRosterEntries: ParticipantRosterEntry[];
  testLogs: ParticipantTestLog[];
}): WorkspaceGroupResultSummary[] => {
  const {inventory} = input;
  const participantSessionsById = new Map(
    inventory.people.map(participantSession => [
      participantSession.participantSessionId,
      participantSession
    ])
  );
  const groupLabels = buildParticipantGroupLabels(
    input.participantRosterEntries
  );
  const reviewsByTestRunId = new Map<string, number>();
  for (const review of inventory.reviews) {
    reviewsByTestRunId.set(
      review.testRunId,
      (reviewsByTestRunId.get(review.testRunId) ?? 0) + 1
    );
  }
  const testLogsByTestRunId = new Map<string, number>();
  for (const testLog of input.testLogs) {
    testLogsByTestRunId.set(
      testLog.testRunId,
      (testLogsByTestRunId.get(testLog.testRunId) ?? 0) + 1
    );
  }

  // The Original-compatible table requires native opening evidence even
  // when it also shows canonical results. The legacy summary may approximate.
  const started = projectOriginalStartedTests({
    ...inventory, tenantId: input.tenantId, workspaceId: input.workspaceId,
    runs: input.requireCompleteNativeHistory ? inventory.runs : inventory.runs.filter(run => run.lastOpenedAt !== undefined)
  });
  const nativeByRun = new Map(Array.from(started, result => [result.run.testRunId, result]));
  const canonicalStarted = inventory.runs.filter(run => {
    const person = participantSessionsById.get(run.participantSessionId);
    return person && person.originalLoginKey === undefined &&
      person.tenantId === input.tenantId && person.workspaceId === input.workspaceId &&
      run.tenantId === input.tenantId && run.workspaceId === input.workspaceId &&
      person.contentReleaseId === run.contentReleaseId &&
      typeof run.lastOpenedAt === "string" && Number.isFinite(Date.parse(run.lastOpenedAt)) &&
      typeof run.lastTestModifiedAt === "string" && Number.isFinite(Date.parse(run.lastTestModifiedAt));
  });
  const canonicalSavedUnits = selectOriginalSavedUnitKeys({
    testRuns: canonicalStarted,
    persistedUnitKeys: new Map(canonicalStarted.map(run => [run.testRunId, run.savedUnitKeys])),
    reviews: inventory.reviews,
    activityEvents: inventory.events
  });
  const summaries = new Map<string, WorkspaceGroupResultSummary>();
  for (const run of inventory.runs) {
    const person = participantSessionsById.get(run.participantSessionId);
    if (!person?.groupKey) continue;
    if (run.lastOpenedAt === null) continue;
    const native = nativeByRun.get(run.testRunId);
    const canonicalUnits = canonicalSavedUnits.get(run.testRunId);
    const groupKey = person.groupKey;
    const responseCount = run.responseCount ?? 0;
    const unitCount = native?.unitCount ?? canonicalUnits?.size ?? responseCount;
    const lastChangeAt = native
      ? new Date(native.lastChange * 1000).toISOString()
      : (canonicalUnits ? run.lastTestModifiedAt : run.updatedAt) ?? "";
    let summary = summaries.get(groupKey);
    if (!summary) {
      summary = {
        tenantKey: input.tenantKey,
        workspaceKey: input.workspaceKey,
        groupKey,
        groupLabel: groupLabels.get(groupKey) ?? groupKey,
        bookletsStarted: 0,
        numUnitsMin: unitCount,
        numUnitsMax: unitCount,
        numUnitsTotal: 0,
        numUnitsAvg: 0,
        responseCount: 0,
        reviewCount: 0,
        testLogCount: 0,
        lastChangeAt
      };
      summaries.set(groupKey, summary);
    }
    if (native) summary.groupLabel = native.group.groupLabel;
    summary.bookletsStarted += 1;
    summary.numUnitsMin = Math.min(summary.numUnitsMin, unitCount);
    summary.numUnitsMax = Math.max(summary.numUnitsMax, unitCount);
    summary.numUnitsTotal += unitCount;
    summary.numUnitsAvg = summary.numUnitsTotal / summary.bookletsStarted;
    summary.responseCount += responseCount;
    summary.reviewCount += reviewsByTestRunId.get(run.testRunId) ?? 0;
    summary.testLogCount += testLogsByTestRunId.get(run.testRunId) ?? 0;
    if (lastChangeAt > summary.lastChangeAt) summary.lastChangeAt = lastChangeAt;
  }

  return [...summaries.values()]
    .sort(
      (left, right) =>
        right.lastChangeAt.localeCompare(left.lastChangeAt) ||
        left.groupKey.localeCompare(right.groupKey)
    );
};

const readGroupResultsForWorkspace = async (
  repository: FirstSliceRepository,
  scope: {tenantKey: string; workspaceKey: string; tenantId: string; workspaceId: string; requireCompleteNativeHistory?: boolean},
  knownInventory?: OriginalGroupResultInventory
): Promise<WorkspaceGroupResultSummary[]> => {
  const [inventory, participantRosterEntries, testLogs] = await Promise.all([
    knownInventory ?? repository.getOriginalGroupResultInventory(scope.tenantId, scope.workspaceId),
    repository.listParticipantRosterEntriesByWorkspace(scope.tenantId, scope.workspaceId),
    repository.listParticipantTestLogsByWorkspace(scope.tenantId, scope.workspaceId)
  ]);
  return listGroupResultsForWorkspace({...scope, inventory, participantRosterEntries, testLogs});
};

const formatResponseCsv = (rows: WorkspaceDetailedResponse[]): string => {
  const header = [
    "tenantKey",
    "workspaceKey",
    "loginKey",
    "groupKey",
    "participantSessionId",
    "testRunId",
    "bookletKey",
    "unitKey",
    "response",
    "status",
    "updatedAt",
    "completedAt",
    "participantDisplayName",
    "rosterGroupKey",
    "rosterBookletKey"
  ];

  return [
    header.join(","),
    ...rows.map(row =>
      [
        row.tenantKey,
        row.workspaceKey,
        row.loginKey,
        row.groupKey,
        row.participantSessionId,
        row.testRunId,
        row.bookletKey,
        row.unitKey,
        row.response,
        row.status,
        row.updatedAt,
        row.completedAt,
        row.participantRosterEntry?.displayName ?? "",
        row.participantRosterEntry?.groupKey ?? "",
        row.participantRosterEntry?.bookletKey ?? ""
      ]
        .map(escapeCsvCell)
        .join(",")
    )
  ].join("\n") + "\n";
};

const projectPublicWorkspaceActivityEvent = (activityEvent: WorkspaceActivityEvent): WorkspaceActivityEvent => {
  if (activityEvent.eventType !== 'source_package_deleted' ||
      !Object.hasOwn(activityEvent.details, 'studyMonitorLegacyMembershipRecorded')) return activityEvent;
  const details = {...activityEvent.details};
  delete details.studyMonitorLegacyMembershipRecorded;
  return {...activityEvent, details};
};

const formatWorkspaceActivityCsv = (input: {
  tenantKey: string;
  workspaceKey: string;
  activityEvents: WorkspaceActivityEvent[];
}): string => {
  const header = [
    "tenantKey",
    "workspaceKey",
    "activityEventId",
    "eventType",
    "actorId",
    "subjectType",
    "subjectId",
    "occurredAt",
    "summary",
    "detailsJson"
  ];
  const rows = [...input.activityEvents].sort(
    (left, right) =>
      left.occurredAt.localeCompare(right.occurredAt) ||
      left.activityEventId.localeCompare(right.activityEventId)
  );

  return [
    header.join(","),
    ...rows.map(activityEvent =>
      [
        input.tenantKey,
        input.workspaceKey,
        activityEvent.activityEventId,
        activityEvent.eventType,
        activityEvent.actorId ?? "",
        activityEvent.subjectType,
        activityEvent.subjectId,
        activityEvent.occurredAt,
        activityEvent.summary,
        JSON.stringify(projectPublicWorkspaceActivityEvent(activityEvent).details)
      ]
        .map(escapeCsvCell)
        .join(",")
    )
  ].join("\n") + "\n";
};

const listParticipantTestLogsForWorkspace = (input: {
  tenantKey: string;
  workspaceKey: string;
  testLogs: ParticipantTestLog[];
  participantSessions: ParticipantSession[];
  testRuns: TestRun[];
  loginKey?: string;
  groupKey?: string;
  groupKeys?: string[];
  bookletKey?: string;
  testRunId?: string;
  unitKey?: string;
  logKey?: string;
  limit: number;
}): WorkspaceParticipantTestLogListItem[] => {
  const sessionsById = new Map(
    input.participantSessions.map(session => [session.participantSessionId, session])
  );
  const runsById = new Map(input.testRuns.map(testRun => [testRun.testRunId, testRun]));
  const groupKeys = input.groupKeys && new Set(input.groupKeys);
  return input.testLogs
    .flatMap(testLog => {
      const participantSession = sessionsById.get(testLog.participantSessionId);
      const testRun = runsById.get(testLog.testRunId);
      if (!participantSession || !testRun) {
        return [];
      }
      return [{
        testLog,
        loginKey: participantSession.loginKey,
        groupKey: participantSession.groupKey,
        participantCode: participantSession.participantCode ?? "",
        bookletKey: testRun.bookletKey,
        bookletAssignmentKey:
          testRun.bookletAssignmentKey ?? testRun.bookletKey
      } satisfies WorkspaceParticipantTestLogListItem];
    })
    .filter(item =>
      (!input.loginKey || item.loginKey === input.loginKey) &&
      (!input.groupKey || item.groupKey === input.groupKey) &&
      (!groupKeys?.size || groupKeys.has(item.groupKey)) &&
      (!input.bookletKey || item.bookletKey === input.bookletKey) &&
      (!input.testRunId || item.testLog.testRunId === input.testRunId) &&
      (!input.unitKey || item.testLog.unitKey === input.unitKey) &&
      (!input.logKey || item.testLog.logKey === input.logKey)
    )
    .sort((left, right) =>
      compareParticipantTestLogTimestamps(right.testLog,left.testLog) ||
      right.testLog.recordedAt.localeCompare(left.testLog.recordedAt) ||
      right.testLog.participantTestLogId.localeCompare(
        left.testLog.participantTestLogId
      )
    )
    .slice(0, input.limit);
};

const readWorkspaceTestLogs = async (
  repository: FirstSliceRepository,
  workspace: Workspace,
  input: Parameters<WorkspaceAdminReadPort["listParticipantTestLogs"]>[0],
  limit: number
): Promise<WorkspaceParticipantTestLogListItem[]> => {
  const { tenantId, workspaceId } = workspace;
  const [testLogs, participantSessions, testRuns] = await Promise.all([
    repository.listParticipantTestLogsByWorkspace(tenantId, workspaceId),
    repository.listParticipantSessionsByWorkspace(tenantId, workspaceId),
    repository.listTestRunsByWorkspace(tenantId, workspaceId)
  ]);
  return listParticipantTestLogsForWorkspace({ ...input, testLogs, participantSessions, testRuns, limit });
};

const formatParticipantTestLogCsv = (
  items: WorkspaceParticipantTestLogListItem[]
): string => {
  const columns = [
    "groupname",
    "loginname",
    "code",
    "bookletname",
    "unitname",
    "originalUnitId",
    "timestamp",
    "logentry"
  ];
  const chronologicalItems = [...items].sort((left, right) =>
    compareParticipantTestLogTimestamps(left.testLog,right.testLog) ||
    left.testLog.recordedAt.localeCompare(right.testLog.recordedAt) ||
    left.testLog.participantTestLogId.localeCompare(
      right.testLog.participantTestLogId
    )
  );
  return formatOriginalReportCsv(
    columns,
    chronologicalItems.map(item => {
      const logEntry = formatOriginalParticipantLogEntry(item.testLog);
      return {
        groupname: item.groupKey,
        loginname: item.loginKey,
        code: item.participantCode,
        bookletname: item.bookletAssignmentKey,
        unitname: item.testLog.unitKey ?? "",
        originalUnitId: item.testLog.originalUnitId ?? "",
        timestamp: item.testLog.originalTimestamp ?? exactParticipantTestLogTimestamp(item.testLog),
        logentry: logEntry
      };
    })
  );
};

const formatSourcePackagesCsv = (input: {
  tenantKey: string;
  workspaceKey: string;
  items: WorkspaceSourcePackageListItem[];
}): string => {
  const header = [
    "tenantKey",
    "workspaceKey",
    "sourcePackageId",
    "fileName",
    "fileType",
    "mediaType",
    "status",
    "uploadedAt",
    "bookletCount",
    "unitCount",
    "hasSourceDocument",
    "fileSizeBytes",
    "downloadAvailable",
    "importJobCount",
    "contentReleaseCount",
    "canDelete",
    "blockingDependencyCount",
    "latestImportJobId",
    "latestImportStatus",
    "latestImportCreatedAt",
    "latestImportFinishedAt",
    "latestImportDiagnosticCount"
  ];

  return [
    header.join(","),
    ...input.items.map(item => {
      const sourcePackage = item.sourcePackage;
      const bookletEntries = sourcePackage.contentStructure?.bookletEntries ?? [];
      const unitCount = bookletEntries.reduce(
        (total, booklet) => total + booklet.unitEntries.length,
        0
      );

      return [
        input.tenantKey,
        input.workspaceKey,
        sourcePackage.sourcePackageId,
        sourcePackage.fileName,
        item.fileType,
        sourcePackage.mediaType,
        sourcePackage.status,
        sourcePackage.uploadedAt,
        String(bookletEntries.length),
        String(unitCount),
        String(item.downloadAvailable),
        item.fileSizeBytes === null ? "" : String(item.fileSizeBytes),
        String(item.downloadAvailable),
        String(item.importJobCount),
        String(item.contentReleaseCount),
        String(item.canDelete),
        String(item.blockingDependencyCount),
        item.latestImportJob?.importJobId ?? "",
        item.latestImportJob?.status ?? "",
        item.latestImportJob?.createdAt ?? "",
        item.latestImportJob?.finishedAt ?? "",
        String(item.latestImportJob?.diagnostics.length ?? 0)
      ]
        .map(escapeCsvCell)
        .join(",");
    })
  ].join("\n") + "\n";
};

const formatWorkspaceOverviewCsv = (input: {
  tenantKey: string;
  workspaceKey: string;
  overview: WorkspaceOverview;
}): string => {
  const header = [
    "tenantKey",
    "workspaceKey",
    "tenantDisplayName",
    "workspaceDisplayName",
    "sourcePackageCount",
    "importJobCount",
    "contentReleaseCount",
    "activeContentReleaseId",
    "latestImportJobAt",
    "participantSessionCount",
    "openTestRunCount"
  ];

  return [
    header.join(","),
    [
      input.tenantKey,
      input.workspaceKey,
      input.overview.tenant.displayName,
      input.overview.workspace.displayName,
      String(input.overview.sourcePackageCount),
      String(input.overview.importJobCount),
      String(input.overview.contentReleaseCount),
      input.overview.activeContentReleaseId ?? "",
      input.overview.latestImportJobAt ?? "",
      String(input.overview.participantSessionCount),
      String(input.overview.openTestRunCount)
    ]
      .map(escapeCsvCell)
      .join(",")
  ].join("\n") + "\n";
};

const formatImportJobsCsv = (input: {
  tenantKey: string;
  workspaceKey: string;
  items: WorkspaceImportJobListItem[];
}): string => {
  const header = [
    "tenantKey",
    "workspaceKey",
    "importJobId",
    "sourcePackageId",
    "sourceFileName",
    "sourceMediaType",
    "status",
    "createdAt",
    "finishedAt",
    "diagnosticCount",
    "diagnosticSeverities",
    "diagnosticCodes",
    "diagnosticMessages"
  ];

  return [
    header.join(","),
    ...input.items.map(item =>
      [
        input.tenantKey,
        input.workspaceKey,
        item.importJob.importJobId,
        item.importJob.sourcePackageId,
        item.sourcePackage?.fileName ?? "",
        item.sourcePackage?.mediaType ?? "",
        item.importJob.status,
        item.importJob.createdAt,
        item.importJob.finishedAt ?? "",
        String(item.importJob.diagnostics.length),
        item.importJob.diagnostics.map(diagnostic => diagnostic.severity).join("|"),
        item.importJob.diagnostics.map(diagnostic => diagnostic.code).join("|"),
        item.importJob.diagnostics.map(diagnostic => diagnostic.message).join("|")
      ]
        .map(escapeCsvCell)
        .join(",")
    )
  ].join("\n") + "\n";
};

const formatContentReleasesCsv = (input: {
  tenantKey: string;
  workspaceKey: string;
  items: WorkspaceContentReleaseListItem[];
}): string => {
  const header = [
    "tenantKey",
    "workspaceKey",
    "contentReleaseId",
    "releaseLabel",
    "status",
    "createdAt",
    "activatedAt",
    "importJobId",
    "importJobStatus",
    "sourcePackageId",
    "sourceFileName",
    "sourceMediaType",
    "bookletCount",
    "unitCount",
    "participantSessionCount",
    "openTestRunCount"
  ];

  return [
    header.join(","),
    ...input.items.map(item => {
      const { bookletCount, unitCount } = item.contentRelease;

      return [
        input.tenantKey,
        input.workspaceKey,
        item.contentRelease.contentReleaseId,
        item.contentRelease.releaseLabel,
        item.contentRelease.status,
        item.contentRelease.createdAt,
        item.contentRelease.activatedAt ?? "",
        item.contentRelease.importJobId,
        item.importJob?.status ?? "",
        item.sourcePackage?.sourcePackageId ?? "",
        item.sourcePackage?.fileName ?? "",
        item.sourcePackage?.mediaType ?? "",
        String(bookletCount),
        String(unitCount),
        String(item.participantSessionCount),
        String(item.openTestRunCount)
      ]
        .map(escapeCsvCell)
        .join(",");
    })
  ].join("\n") + "\n";
};

const formatParticipantRosterCsv = (input: {
  tenantKey: string;
  workspaceKey: string;
  items: WorkspaceParticipantRosterItem[];
}): string => {
  const header = [
    "tenantKey",
    "workspaceKey",
    "participantRosterEntryId",
    "loginKey",
    "executionMode",
    "groupKey",
    "groupLabel",
    "bookletKey",
    "displayName",
    "passwordRequired",
    "importedAt",
    "validationWarningCodes",
    "validationWarningMessages",
    "bookletKeys",
    "bookletStatePresets",
    "bookletAssignments",
    "validFrom",
    "validTo",
    "validForMinutes"
  ];
  const rows = [...input.items].sort(
    (left, right) =>
      left.loginKey.localeCompare(right.loginKey) ||
      left.participantRosterEntryId.localeCompare(right.participantRosterEntryId)
  );

  return [
    header.join(","),
    ...rows.map(item =>
      [
        input.tenantKey,
        input.workspaceKey,
        item.participantRosterEntryId,
        item.loginKey,
        normalizeParticipantExecutionMode(item.executionMode),
        item.groupKey,
        resolveParticipantGroupLabel(item, item.groupKey),
        item.bookletKey ?? "",
        item.displayName ?? "",
        item.passwordRequired ? "true" : "false",
        item.importedAt,
        item.validationWarnings.map(warning => warning.code).join("|"),
        item.validationWarnings.map(warning => warning.message).join("|"),
        getParticipantRosterBookletKeys(item).join("|"),
        JSON.stringify(item.bookletStatePresets ?? {}),
        JSON.stringify(getParticipantRosterBookletAssignments(item)),
        item.validFrom ?? "",
        item.validTo ?? "",
        item.validForMinutes?.toString() ?? ""
      ]
        .map(escapeCsvCell)
        .join(",")
    )
  ].join("\n") + "\n";
};

const formatParticipantSessionsCsv = (input: {
  tenantKey: string;
  workspaceKey: string;
  items: WorkspaceParticipantSessionListItem[];
}): string => {
  const header = [
    "tenantKey",
    "workspaceKey",
    "participantSessionId",
    "loginKey",
    "groupKey",
    "groupLabel",
    "executionMode",
    "sessionStatus",
    "createdAt",
    "contentReleaseId",
    "releaseLabel",
    "latestTestRunId",
    "latestBookletKey",
    "latestRunStatus",
    "latestCurrentUnitKey",
    "latestRunUpdatedAt",
    "rosterBookletKey",
    "rosterDisplayName",
    "validUntil"
  ];

  return [
    header.join(","),
    ...input.items.map(item =>
      [
        input.tenantKey,
        input.workspaceKey,
        item.participantSession.participantSessionId,
        item.participantSession.loginKey,
        item.participantSession.groupKey,
        resolveParticipantGroupLabel(
          item.participantRosterEntry,
          item.participantSession.groupKey
        ),
        normalizeParticipantExecutionMode(
          item.latestTestRun?.executionMode ??
            item.participantSession.executionMode ??
            item.participantRosterEntry?.executionMode
        ),
        item.participantSession.status,
        item.participantSession.createdAt,
        item.participantSession.contentReleaseId ?? "",
        item.contentRelease?.releaseLabel ?? "",
        item.latestTestRun?.testRunId ?? "",
        item.latestTestRun?.bookletKey ?? "",
        item.latestTestRun?.status ?? "",
        item.latestTestRun?.currentUnitKey ?? "",
        item.latestTestRun?.updatedAt ?? "",
        item.participantRosterEntry?.bookletKey ?? "",
        item.participantRosterEntry?.displayName ?? "",
        item.participantSession.validUntil ?? ""
      ]
        .map(escapeCsvCell)
        .join(",")
    )
  ].join("\n") + "\n";
};

const formatStudyMonitorCsv = (
  summary: WorkspaceStudyMonitorSummary
): string => {
  const header = [
    "tenantKey",
    "workspaceKey",
    "section",
    "key",
    "label",
    "groupKey",
    "bookletKey",
    "unitKey",
    "loginKey",
    "expectedParticipantCount",
    "rosterEntryCount",
    "participantSessionCount",
    "testRunCount",
    "notStartedCount",
    "runningCount",
    "pausedCount",
    "completedCount",
    "responseCount",
    "reviewCount",
    "unitCount",
    "expectedRunCount",
    "rosterExpectedCount",
    "missingResponseCount",
    "unexpectedResponseCount",
    "completedRunCount",
    "latestActivityAt",
    "generatedAt"
  ];
  const rows: Array<Record<string, string | number | null | undefined>> = [
    {
      section: "workspace",
      key: summary.workspaceKey,
      label: `${summary.workspaceKey} monitor`,
      expectedParticipantCount: summary.expectedParticipantCount,
      rosterEntryCount: summary.rosterEntryCount,
      participantSessionCount: summary.participantSessionCount,
      testRunCount: summary.testRunCount,
      notStartedCount: summary.notStartedCount,
      runningCount: summary.runningCount,
      pausedCount: summary.pausedCount,
      completedCount: summary.completedCount,
      responseCount: summary.responseCount,
      reviewCount: summary.reviewCount
    },
    ...summary.groups.map(group => ({
      section: "group",
      key: group.groupKey,
      label: group.groupLabel,
      groupKey: group.groupKey,
      expectedParticipantCount: group.expectedParticipantCount,
      rosterEntryCount: group.rosterEntryCount,
      participantSessionCount: group.participantSessionCount,
      testRunCount: group.testRunCount,
      notStartedCount: group.notStartedCount,
      runningCount: group.runningCount,
      pausedCount: group.pausedCount,
      completedCount: group.completedCount,
      responseCount: group.responseCount,
      reviewCount: group.reviewCount,
      latestActivityAt: group.latestActivityAt
    })),
    ...summary.bookletProgress.map(booklet => ({
      section: "booklet",
      key: booklet.bookletKey,
      label: booklet.displayLabel,
      bookletKey: booklet.bookletKey,
      expectedParticipantCount: booklet.expectedParticipantCount,
      rosterEntryCount: booklet.rosterEntryCount,
      participantSessionCount: booklet.participantSessionCount,
      testRunCount: booklet.testRunCount,
      notStartedCount: booklet.notStartedCount,
      runningCount: booklet.runningCount,
      pausedCount: booklet.pausedCount,
      completedCount: booklet.completedCount,
      responseCount: booklet.responseCount,
      reviewCount: booklet.reviewCount,
      unitCount: booklet.unitCount,
      latestActivityAt: booklet.latestActivityAt
    })),
    ...summary.unitProgress.map(unit => ({
      section: "unit",
      key: unit.unitKey,
      label: unit.displayLabel,
      unitKey: unit.unitKey,
      responseCount: unit.responseCount,
      expectedRunCount: unit.expectedRunCount,
      rosterExpectedCount: unit.rosterExpectedCount,
      missingResponseCount: unit.missingResponseCount,
      unexpectedResponseCount: unit.unexpectedResponseCount,
      completedRunCount: unit.completedRunCount,
      latestActivityAt: unit.latestActivityAt
    })),
    ...summary.notStartedParticipants.map(participant => ({
      section: "not_started_participant",
      key: participant.loginKey,
      label: participant.displayName ?? participant.loginKey,
      groupKey: participant.groupKey,
      bookletKey: participant.bookletKey,
      loginKey: participant.loginKey,
      notStartedCount: 1
    }))
  ];

  return [
    header.join(","),
    ...rows.map(row =>
      header
        .map(column =>
          escapeCsvCell(
            column === "tenantKey"
              ? summary.tenantKey
              : column === "workspaceKey"
                ? summary.workspaceKey
                : column === "generatedAt"
                  ? summary.generatedAt
                  : row[column] == null
                    ? ""
                    : String(row[column])
          )
        )
        .join(",")
    )
  ].join("\n") + "\n";
};

const formatStudyMonitorParticipantMatrixCsv = (
  matrix: WorkspaceStudyMonitorParticipantMatrix
): string => {
  const header = [
    "tenantKey",
    "workspaceKey",
    "generatedAt",
    "loginKey",
    "groupKey",
    "groupLabel",
    "displayName",
    "rosterBookletKey",
    "participantSessionId",
    "participantSessionStatus",
    "testRunId",
    "testRunStatus",
    "bookletKey",
    "unitKey",
    "unitLabel",
    "expected",
    "answered",
    "responseLength",
    "reviewCount",
    "latestActivityAt"
  ];

  return [
    header.join(","),
    ...matrix.rows.map(row =>
      [
        row.tenantKey,
        row.workspaceKey,
        matrix.generatedAt,
        row.loginKey,
        row.groupKey,
        row.groupLabel,
        row.displayName ?? "",
        row.rosterBookletKey ?? "",
        row.participantSessionId ?? "",
        row.participantSessionStatus,
        row.testRunId ?? "",
        row.testRunStatus,
        row.bookletKey ?? "",
        row.unitKey,
        row.unitLabel,
        String(row.expected),
        String(row.answered),
        String(row.responseLength),
        String(row.reviewCount),
        row.latestActivityAt ?? ""
      ]
        .map(escapeCsvCell)
        .join(",")
    )
  ].join("\n") + "\n";
};

const formatStudyMonitorRunCsv = (
  detail: WorkspaceStudyMonitorRunDetail
): string => {
  const header = [
    "tenantKey",
    "workspaceKey",
    "generatedAt",
    "testRunId",
    "participantSessionId",
    "loginKey",
    "groupKey",
    "groupLabel",
    "displayName",
    "bookletKey",
    "bookletLabel",
    "testRunStatus",
    "currentUnitKey",
    "adaptiveStates",
    "testletTimers",
    "unitKey",
    "unitLabel",
    "expected",
    "current",
    "answered",
    "responseLength",
    "reviewCount",
    "response"
  ];

  return [
    header.join(","),
    ...detail.units.map(unit =>
      [
        detail.tenantKey,
        detail.workspaceKey,
        detail.generatedAt,
        detail.testRun.testRunId,
        detail.participantSession?.participantSessionId ?? "",
        detail.participantSession?.loginKey ?? "",
        detail.participantSession?.groupKey ?? "",
        resolveParticipantGroupLabel(
          detail.participantRosterEntry,
          detail.participantSession?.groupKey ?? ""
        ),
        detail.participantRosterEntry?.displayName ?? "",
        detail.bookletKey,
        detail.bookletLabel,
        detail.testRun.status,
        detail.testRun.currentUnitKey ?? "",
        JSON.stringify(
          Object.fromEntries(
            detail.adaptiveStates.map(state => [state.stateKey, state.optionKey])
          )
        ),
        JSON.stringify(detail.testletTimers),
        unit.unitKey,
        unit.displayLabel,
        String(unit.expected),
        String(unit.current),
        String(unit.answered),
        String(unit.responseLength),
        String(unit.reviewCount),
        unit.response ?? ""
      ]
        .map(escapeCsvCell)
        .join(",")
    )
  ].join("\n") + "\n";
};

const filterStudyMonitorParticipantMatrix = (
  matrix: WorkspaceStudyMonitorParticipantMatrix,
  input: {
    loginKey?: string;
    groupKey?: string;
    bookletKey?: string;
    unitKey?: string;
    testRunStatus?: TestRunStatus | "not_started";
    answerState?: "answered" | "missing";
    limit?: number;
  }
): WorkspaceStudyMonitorParticipantMatrix => {
  const loginKey = input.loginKey?.trim().toLowerCase() ?? "";
  const groupKey = input.groupKey?.trim().toLowerCase() ?? "";
  const bookletKey = input.bookletKey?.trim().toLowerCase() ?? "";
  const unitKey = input.unitKey?.trim().toLowerCase() ?? "";
  const filteredRows = matrix.rows.filter(row => {
    if (
      loginKey &&
      !`${row.loginKey} ${row.displayName ?? ""}`.toLowerCase().includes(loginKey)
    ) {
      return false;
    }
    if (groupKey && !row.groupKey.toLowerCase().includes(groupKey)) {
      return false;
    }
    if (
      bookletKey &&
      !`${row.bookletKey ?? ""} ${row.rosterBookletKey ?? ""}`
        .toLowerCase()
        .includes(bookletKey)
    ) {
      return false;
    }
    if (
      unitKey &&
      !`${row.unitKey} ${row.unitLabel}`.toLowerCase().includes(unitKey)
    ) {
      return false;
    }
    if (input.testRunStatus && row.testRunStatus !== input.testRunStatus) {
      return false;
    }
    if (input.answerState === "answered" && !row.answered) {
      return false;
    }
    if (input.answerState === "missing" && row.answered) {
      return false;
    }
    return true;
  });

  return {
    ...matrix,
    rows: input.limit ? filteredRows.slice(0, input.limit) : filteredRows
  };
};

type OriginalResponseReportRow = {
  groupname: string;
  loginname: string;
  code: string;
  bookletname: string;
  unitname: string;
  originalUnitId: string;
  responses: Array<{
    id: string;
    content: string | null;
    ts: number;
    responseType: string;
  }>;
  laststate: string | null;
};

type OriginalLogReportRow = {
  groupname: string;
  loginname: string;
  code: string;
  bookletname: string;
  unitname: string;
  originalUnitId: string;
  timestamp: string;
  logentry: string;
};

type OriginalReviewReportRow = Record<string, string | number | boolean | null | {readonly rawJSON:string}>;

const formatOriginalReviewReportCsv = (
  columns: string[],
  rows: Array<Record<string, unknown>>
): string =>
  formatOriginalReportCsv(
    columns,
    rows.map(row => Object.fromEntries(
      Object.entries(row).map(([key, value]) => [
        key,
        key.startsWith("category_") && typeof value === "boolean"
          ? (value ? "TRUE" : "FALSE")
          : key === "page" && value && typeof value === "object" && "rawJSON" in value ? value.rawJSON : value
      ])
    ))
  );

const toOriginalReportDateTime = (value: string): string => {
  const timestamp = Date.parse(value);
  if (!Number.isFinite(timestamp)) {
    return value;
  }
  return new Date(timestamp).toISOString().replace("T", " ").slice(0, 19);
};

const resolveOriginalReportUnit = (input: {
  contentReleasesById: Map<string, ContentRelease>;
  testRun: TestRun;
  unitKey: string | null;
}): { originalUnitId: string; unitLabel: string; bookletLabel: string } => {
  const release = input.contentReleasesById.get(input.testRun.contentReleaseId);
  const booklet = release?.runtimeSnapshot.bookletEntries.find(
    entry => entry.bookletKey === input.testRun.bookletKey
  );
  const unit = input.unitKey
    ? booklet?.unitEntries.find(entry => entry.unitKey === input.unitKey)
    : undefined;
  return {
    originalUnitId: input.unitKey
      ? unit?.originalUnitId ?? input.unitKey
      : "",
    unitLabel: unit?.displayLabel ?? "",
    bookletLabel: booklet?.displayLabel ?? ""
  };
};

const buildOriginalResponseReportRows = (input: {
  participantSessions: ParticipantSession[];
  testRuns: TestRun[];
  contentReleases: ContentRelease[];
  reviews: WorkspaceReview[];
  activityEvents: WorkspaceActivityEvent[];
  groupKeys: string[];
  nativeUnits: import("@testcenter-rewrite-app/domain").OriginalNativeUnit[];
}): OriginalResponseReportRow[] => {
  const nativeCompare=input.nativeUnits.length?createOriginalReportTextComparator():null;
  const sessionsById = new Map(
    input.participantSessions.map(session => [session.participantSessionId, session])
  );
  const contentReleasesById = new Map(
    input.contentReleases.map(release => [release.contentReleaseId, release])
  );
  const groupKeys = new Set(input.groupKeys);
  const nativeByRun = new Map<string, typeof input.nativeUnits>();
  for (const unit of input.nativeUnits) {
    const units = nativeByRun.get(unit.testRunId) ?? [];
    units.push(unit); nativeByRun.set(unit.testRunId, units);
  }
  const persistedUnitKeys = new Map(input.testRuns.map(run => {
    const keys = Object.keys(run.unitResponses);
    for (const unit of nativeByRun.get(run.testRunId) ?? []) {
      const alias = keys.findIndex(key => archiveUnitNamesEqual(key, unit.unitName));
      if (alias >= 0) keys[alias] = unit.unitName; else keys.push(unit.unitName);
    }
    return [run.testRunId, keys] as const;
  }));
  const savedUnits = selectOriginalSavedUnitKeys({...input, persistedUnitKeys});

  return input.testRuns
    .flatMap(rawTestRun => {
      const testRun = normalizeTestRun(rawTestRun);
      const participantSession = sessionsById.get(testRun.participantSessionId);
      if (!participantSession || !groupKeys.has(participantSession.groupKey)) {
        return [];
      }
      const responseTimestamp = Date.parse(testRun.updatedAt);
      const timestamp = Number.isFinite(responseTimestamp) ? responseTimestamp : 0;
      return [...(savedUnits.get(testRun.testRunId) ?? [])].map(unitKey => {
        const native = nativeByRun.get(testRun.testRunId)?.find(unit => archiveUnitNamesEqual(unit.unitName, unitKey));
        if (native) {
          if (!Object.keys(native.state).length && !Object.keys(native.stateClocks).length && native.stateInitialized === undefined) throw new FirstSliceError(409, "original_unit_history_unknown", "The historical native Unit state initialization is unavailable.");
          return {
          groupname:participantSession.groupKey, loginname:participantSession.originalLoginKey ?? participantSession.loginKey,
          code:participantSession.originalNameSuffix ?? participantSession.participantCode ?? "",
          bookletname:testRun.originalResultState?.bookletName ?? testRun.bookletAssignmentKey ?? testRun.bookletKey,
          unitname:native.unitName, originalUnitId:native.originalUnitId,
          responses:[...native.parts].sort((a,b)=>nativeCompare!(a.id,b.id)).map(part => ({...part})),
          laststate:Object.keys(native.state).length || Object.keys(native.stateClocks).length || native.stateInitialized === true ? formatOriginalUnitStateReport(native.state) : null
          };
        }
        const response = Object.hasOwn(testRun.unitResponses, unitKey) ? testRun.unitResponses[unitKey] : undefined;
        const unit = resolveOriginalReportUnit({
          contentReleasesById,
          testRun,
          unitKey
        });
        const veronaResponse = response === undefined ? null : parseVeronaUnitResponse(response);
        const responseType = String(
          veronaResponse?.unitState.unitStateDataType ?? ""
        );
        const responses = veronaResponse
          ? Object.entries(veronaResponse.unitState.dataParts ?? {}).map(
              ([id, content]) => ({ id, content, ts: timestamp, responseType })
            )
          : response === undefined ? [] : [{ id: "all", content: response, ts: timestamp, responseType: "" }];
        const lastState = veronaResponse
          ? Object.fromEntries(
              Object.entries(veronaResponse.unitState).filter(
                ([key]) => key !== "dataParts"
              )
            )
          : null;
        return {
          groupname: participantSession.groupKey,
          loginname: participantSession.loginKey,
          code: participantSession.participantCode ?? "",
          bookletname: testRun.bookletAssignmentKey ?? testRun.bookletKey,
          unitname: unitKey,
          originalUnitId: unit.originalUnitId,
          responses,
          laststate:
            lastState && Object.keys(lastState).length > 0
              ? JSON.stringify(lastState)
              : response === undefined ? null : ""
        };
      });
    })
    .sort(
      (left, right) =>
        nativeCompare ? compareOriginalResponseReportRows(left,right,nativeCompare) :
        left.groupname.localeCompare(right.groupname) ||
        left.loginname.localeCompare(right.loginname) ||
        left.bookletname.localeCompare(right.bookletname) ||
        left.unitname.localeCompare(right.unitname)
    );
};

const buildLegacyArchiveLogRows = (input: {
  participantSessions: ParticipantSession[];
  testRuns: TestRun[];
  testLogs: ParticipantTestLog[];
  groupKeys: string[];
}): OriginalLogReportRow[] => {
  const items=listParticipantTestLogsForWorkspace({tenantKey:'',workspaceKey:'',...input,limit:50_001});
  items.sort((left,right)=>compareParticipantTestLogTimestamps(left.testLog,right.testLog)||
    left.groupKey.localeCompare(right.groupKey)||left.loginKey.localeCompare(right.loginKey));
  return items.map(item=>({
    groupname:item.groupKey,
    loginname:item.loginKey,
    code:item.participantCode,
    bookletname:item.bookletAssignmentKey,
    unitname:item.testLog.unitKey??'',
    originalUnitId:item.testLog.originalUnitId??'',
    timestamp:String(item.testLog.originalTimestamp??exactParticipantTestLogTimestamp(item.testLog)),
    logentry:formatOriginalParticipantLogEntry(item.testLog)
  }));
};

const buildOriginalReviewReportRows = (input: {
  participantSessions: ParticipantSession[];
  participantRosterEntries: ParticipantRosterEntry[];
  testRuns: TestRun[];
  reviews: WorkspaceReview[];
  contentReleases: ContentRelease[];
  groupKeys: string[];
  nativeReviewReport?:PreparedOriginalWorkspaceReviews;
}): { rows: OriginalReviewReportRow[]; categoryColumns: string[] } => {
  const contentReleasesById = new Map(
    input.contentReleases.map(release => [release.contentReleaseId, release])
  );
  const items = buildWorkspaceReviewListItems({
    participantSessions: input.participantSessions,
    participantRosterEntries: input.participantRosterEntries,
    testRuns: input.testRuns,
    reviews: input.reviews,
    groupKeys: input.groupKeys,
    limit: 50_001,
    limitMaximum: 50_001
  });
  const native = input.nativeReviewReport;
  const categories = native?.rows.length ? originalReviewReportCategoryKeys([
    ...native.rows,
    ...items.map(item => ({categories:item.review.categories.join(' ')}))
  ]) : Array.from(new Set(items.flatMap(item => item.review.categories))).sort();
  const categoryColumns = categories.map(category => `category_${category}`);
  const nativeRows = native ? projectOriginalReviewReportRows({
    ...native, format: "json", useNewVersion: true
  }, categories) : [];
  const legacyRows = items.map(item => {
    const testRun = item.testRun ? normalizeTestRun(item.testRun) : null;
    const unit = testRun
      ? resolveOriginalReportUnit({
          contentReleasesById,
          testRun,
          unitKey: item.review.unitKey
        })
      : {
          originalUnitId: item.review.originalUnitId ?? item.review.unitKey ?? "",
          unitLabel: "",
          bookletLabel: ""
        };
    return {
      groupname: item.participantSession?.groupKey ?? "",
      loginname: item.participantSession?.loginKey ?? "",
      code: item.participantSession?.participantCode ?? "",
      bookletname: testRun
        ? testRun.bookletAssignmentKey ?? testRun.bookletKey
        : "",
      unitname: item.review.unitKey ?? "",
      priority: String(item.review.priority),
      ...Object.fromEntries(categories.map(category => [
        `category_${category}`, item.review.categories.includes(category)
      ])),
      reviewtime: toOriginalReportDateTime(item.review.createdAt),
      page: item.review.page,
      pagelabel: item.review.pageLabel,
      originalUnitId: item.review.originalUnitId ?? unit.originalUnitId,
      userAgent: item.review.userAgent,
      reviewer: item.review.reviewerId,
      entry: item.review.comment,
      unitlabel: unit.unitLabel,
      bookletlabel: unit.bookletLabel
    } satisfies OriginalReviewReportRow;
  });
  return { rows:[...nativeRows, ...legacyRows], categoryColumns };
};

const formatParticipantReviewReport = (input: {
  format: "csv" | "json";
  participantSession: ParticipantSession;
  participantRosterEntries: ParticipantRosterEntry[];
  testRuns: TestRun[];
  reviews: WorkspaceReview[];
  contentReleases: ContentRelease[];
}): string | null => {
  const reviewReport = buildOriginalReviewReportRows({
    participantSessions: [input.participantSession],
    participantRosterEntries: input.participantRosterEntries,
    testRuns: input.testRuns,
    reviews: input.reviews,
    contentReleases: input.contentReleases,
    groupKeys: [input.participantSession.groupKey]
  });
  const sortedRows = [...reviewReport.rows].sort((left, right) =>
    String(left.reviewtime ?? "").localeCompare(String(right.reviewtime ?? ""))
  );
  if (input.format === "json") {
    // JSON keeps native category booleans, unlike the CSV TRUE/FALSE dialect.
    return `${JSON.stringify(sortedRows)}\n`;
  }
  if (sortedRows.length === 0) {
    return null;
  }
  const columns = [
    "groupname",
    "loginname",
    "code",
    "bookletname",
    "unitname",
    "priority",
    ...reviewReport.categoryColumns,
    "reviewtime",
    "page",
    "pagelabel",
    "originalUnitId",
    "userAgent",
    "reviewer",
    "entry",
    "unitlabel",
    "bookletlabel"
  ];
  const rows = sortedRows
    .map(row =>
      Object.fromEntries(
        Object.entries(row).map(([key, value]) => [
          key,
          key.startsWith("category_") ? (value ? "TRUE" : "FALSE") : value
        ])
      )
    );
  return formatOriginalReviewReportCsv(columns, rows);
};

const createOriginalResultArchive = (input: {
  tenantKey: string;
  workspaceKey: string;
  groupKeys: string[];
  generatedAt: string;
  participantSessions: ParticipantSession[];
  participantRosterEntries: ParticipantRosterEntry[];
  testRuns: TestRun[];
  reviews: WorkspaceReview[];
  testLogs: ParticipantTestLog[];
  activityEvents: WorkspaceActivityEvent[];
  contentReleases: ContentRelease[];
  nativeReviewReport?:PreparedOriginalWorkspaceReviews;
  nativePersonIds: ReadonlySet<string>;
  nativeLogs: OriginalLogReportRecord[];
  nativeUnits: import("@testcenter-rewrite-app/domain").OriginalNativeUnit[];
}): WorkspaceOriginalResultArchive => {
  const responseRows = input.groupKeys.length ? buildOriginalResponseReportRows(input) : [];
  const legacyLogs = input.groupKeys.length ? buildLegacyArchiveLogRows({
    ...input,
    testLogs: input.testLogs.filter(log=>!input.nativePersonIds.has(log.participantSessionId)||!isOriginalReportLog(log))
  }) : [];
  const reviewReport = input.groupKeys.length ? buildOriginalReviewReportRows({
    ...input,
    reviews: input.reviews.filter(review => !input.nativePersonIds.has(review.participantSessionId))
  }) : { rows: [], categoryColumns: [] };
  const counts = {
    responses: responseRows.length,
    logs: input.nativeLogs.length + legacyLogs.length,
    reviews: reviewReport.rows.length
  };
  if (Object.values(counts).some(count => count > 50_000)) {
    throw new FirstSliceError(
      413,
      "result_archive_too_large",
      "The selected result archive exceeds the 50,000-row per report limit. Select fewer groups."
    );
  }

  const responseColumns = [
    "groupname",
    "loginname",
    "code",
    "bookletname",
    "unitname",
    "originalUnitId",
    "responses",
    "laststate"
  ];
  const reviewColumns = [
    "groupname",
    "loginname",
    "code",
    "bookletname",
    "unitname",
    "priority",
    ...reviewReport.categoryColumns,
    "reviewtime",
    "page",
    "pagelabel",
    "originalUnitId",
    "userAgent",
    "reviewer",
    "entry",
    "unitlabel",
    "bookletlabel"
  ];
  const responsesCsvRows = responseRows.map(row => ({
    ...row,
    responses: JSON.stringify(row.responses)
  }));
  const reviewCsvRows = reviewReport.rows.map(row =>
    Object.fromEntries(
      Object.entries(row).map(([key, value]) => [
        key,
        key.startsWith("category_") ? (value ? "TRUE" : "FALSE") : value
      ])
    )
  );
  const manifest = {
    format: "testcenter-original-result-archive",
    version: 1,
    tenantKey: input.tenantKey,
    workspaceKey: input.workspaceKey,
    generatedAt: input.generatedAt,
    groupKeys: input.groupKeys,
    counts,
    reports: [
      { type: "response", csv: "responses.csv", json: "responses.json" },
      { type: "log", csv: "logs.csv", json: "logs.json" },
      { type: "review", csv: "reviews.csv", json: "reviews.json", version: 2 }
    ],
    compatibility: {
      source: "IQB Testcenter workspace reports",
      responseProjection:
        "Verona dataParts are emitted as response entries; remaining unit state is emitted as laststate."
    }
  };
  const textEntries = [
    ["manifest.json", `${JSON.stringify(manifest, null, 2)}\n`],
    ["responses.json", input.nativeUnits.length&&responseRows.length ? formatOriginalResponseReport(responseRows,"json") : JSON.stringify(responseRows)],
    ["responses.csv", input.nativeUnits.length&&responseRows.length ? formatOriginalResponseReport(responseRows,"csv") : formatOriginalReportCsv(responseColumns, responsesCsvRows)],
    ["logs.json", input.nativeLogs.length ? encodeOriginalReportJson([...projectOriginalLogReportRows(input.nativeLogs,"json"), ...legacyLogs]) : JSON.stringify(legacyLogs)],
    ["logs.csv", formatOriginalReportCsv(originalLogReportColumns, [...projectOriginalLogReportRows(input.nativeLogs,"csv"), ...legacyLogs])],
    ["reviews.json", input.nativeReviewReport?.rows.length ? encodeOriginalReportJson(reviewReport.rows) : JSON.stringify(reviewReport.rows)],
    ["reviews.csv", formatOriginalReviewReportCsv(reviewColumns, reviewCsvRows)]
  ] as const;
  return {
    fileName: `${input.workspaceKey}-original-results.zip`,
    mediaType: "application/zip",
    body: createStoredZipArchive(
      textEntries.map(([fileName, content]) => ({
        fileName,
        bytes: Buffer.from(content, "utf8")
      }))
    )
  };
};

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

const resolveRuntimeBooklet = (
  contentRelease: ContentRelease,
  bookletKey: string
): ParticipantCurrentRunState["booklet"] => {
  const bookletEntry =
    contentRelease.runtimeSnapshot.bookletEntries.find(
      candidate => candidate.bookletKey === bookletKey
    ) ??
    contentRelease.runtimeSnapshot.bookletEntries[0] ??
    null;

  if (!bookletEntry) {
    return {
      bookletKey,
      displayLabel: toDisplayLabel("Booklet", bookletKey) ?? bookletKey,
      policy: compileBookletRuntimePolicy({}),
      testlets: []
    };
  }

  const policyDefaults = compileBookletRuntimePolicy(
    bookletEntry.policy?.sourceConfig ?? {}
  );
  // Project new presentation keys from old immutable snapshots without
  // rewriting their policy, responses or navigation/locking state.
  const toolbarUnitLabel = bookletEntry.policy?.display.toolbarUnitLabel ?? (
    Object.keys(bookletEntry.policy?.sourceConfig ?? {}).some(
      key => key.toLowerCase() === "toolbar_unit_label"
    ) ? policyDefaults.display.toolbarUnitLabel
      : bookletEntry.policy?.display.unitTitle === false ? "hidden" : "label"
  );

  return {
    bookletKey: bookletEntry.bookletKey,
    displayLabel: bookletEntry.displayLabel,
    policy: bookletEntry.policy
      ? {
          ...bookletEntry.policy,
          navigation: {
            ...bookletEntry.policy.navigation,
            unitLabel:
              policyDefaults.navigation.unitLabel === "label_short"
                ? "label_short"
                : bookletEntry.policy.navigation.unitLabel ?? policyDefaults.navigation.unitLabel,
            unitListEnabled:
              bookletEntry.policy.navigation.unitListEnabled ??
              policyDefaults.navigation.unitListEnabled
          },
          player: {
            ...bookletEntry.policy.player,
            loadingMode:
              bookletEntry.policy.player.loadingMode ??
              policyDefaults.player.loadingMode
          },
          display: {
            ...bookletEntry.policy.display,
            headerContent: policyDefaults.display.headerContent === "unit_short"
              ? "unit_short" : bookletEntry.policy.display.headerContent,
            toolbarUnitLabel,
            unitTitle: toolbarUnitLabel !== "hidden"
          },
          persistence:
            bookletEntry.policy.persistence ?? policyDefaults.persistence
        }
      : policyDefaults,
    testlets: (bookletEntry.testletEntries ?? []).map(testletEntry => ({
      testletKey: testletEntry.testletKey,
      displayLabel: testletEntry.displayLabel,
      parentTestletKey: testletEntry.parentTestletKey ?? null,
      requiresCode: Boolean(testletEntry.restrictions?.codeToEnter?.code),
      codePrompt: testletEntry.restrictions?.codeToEnter?.prompt ?? null,
      timeMax: testletEntry.restrictions?.timeMax ?? null,
      lockAfterLeaving:
        testletEntry.restrictions?.lockAfterLeaving ?? null
    }))
  };
};

const evaluateTestRunBookletStates = (
  booklet: ContentReleaseBookletEntry | undefined,
  testRun: TestRun
): Record<string, string> =>
  Object.fromEntries(
    evaluateAdaptiveStates(booklet, testRun).map(state => [
      state.stateKey,
      state.optionKey
    ])
  );

const withEvaluatedBookletStates = (
  booklet: ContentReleaseBookletEntry | undefined,
  testRun: TestRun
): TestRun => ({
  ...testRun,
  bookletStates: evaluateTestRunBookletStates(booklet, testRun)
});

const buildBookletStatesTestStateEntry = (
  testRun: TestRun,
  timestamp: string
): ParticipantTestLogEntryInput => ({
  key: "BOOKLET_STATES",
  timeStamp: Date.parse(timestamp),
  content: JSON.stringify(testRun.bookletStates ?? {})
});

const buildSharedParametersTestStateEntry = (
  testRun: TestRun,
  timestamp: string
): ParticipantTestLogEntryInput => ({
  key: "SHARED_PARAMETERS",
  timeStamp: Date.parse(timestamp),
  content: JSON.stringify(testRun.sharedParameters ?? [])
});

const hasCompleteBookletStatesSnapshot = (
  booklet: ContentReleaseBookletEntry | undefined,
  testRun: TestRun
): boolean =>
  !booklet?.stateEntries?.length ||
  booklet.stateEntries.every(state =>
    state.options.some(
      option => option.optionKey === testRun.bookletStates?.[state.stateKey]
    )
  );

const hasAdaptiveResponseChange = (
  previous: string | undefined,
  next: string
): boolean => {
  if (previous === next) return false;
  const before = parseVeronaUnitResponse(previous)?.unitState;
  const after = parseVeronaUnitResponse(next)?.unitState;
  // Evaluation consumes the response data type and reads data parts in order.
  return before?.unitStateDataType !== after?.unitStateDataType ||
    !isDeepStrictEqual(
      Object.values(before?.dataParts ?? {}),
      Object.values(after?.dataParts ?? {})
    );
};

const resetNonSavingTestRunForEntry = (input: {
  booklet: ContentReleaseBookletEntry | undefined;
  testRun: TestRun;
  timestamp: string;
}): TestRun => {
  // The original keeps these values only in Unit/Test-state buffers when
  // saveResponses is disabled. Returning to the starter therefore reopens the
  // same database test with its launch-equivalent, response-free state.
  const resetEvaluationRun = withEvaluatedBookletStates(input.booklet, {
    ...input.testRun,
    status: "running",
    locked: false,
    currentUnitKey: null,
    unitResponses: {},
    ...(input.testRun.unitResponseFieldTimestamps ? { unitResponseFieldTimestamps: {} } : {}),
    ...(input.testRun.unitResponsePartTypes ? { unitResponsePartTypes: {} } : {}),
    sharedParameters: [],
    ...(input.testRun.sharedParameterTimestamps ? { sharedParameterTimestamps: {} } : {}),
    unlockedTestletKeys: [],
    monitorNavigationUnlocked: false,
    testletTimers: {},
    lockedTestletKeys: [],
    lockedUnitKeys: [],
    updatedAt: input.timestamp,
    completedAt: null
  });
  const firstVisibleUnit = resolveVisibleBookletUnits(
    input.booklet,
    resetEvaluationRun
  )[0];
  const firstUnitRequiresCode = (firstVisibleUnit?.testletPath ?? []).some(
    testletKey =>
      Boolean(
        input.booklet?.testletEntries?.find(
          testlet => testlet.testletKey === testletKey
        )?.restrictions?.codeToEnter?.code
      )
  );

  return {
    ...resetEvaluationRun,
    currentUnitKey: firstUnitRequiresCode
      ? null
      : firstVisibleUnit?.unitKey ?? null
  };
};

const isUnitLeaveLocked = (
  booklet: ContentReleaseBookletEntry | undefined,
  testRun: TestRun,
  unitKey: string | null
): boolean => {
  if (!booklet || !unitKey || testRun.monitorNavigationUnlocked) {
    return false;
  }
  if ((testRun.lockedUnitKeys ?? []).includes(unitKey)) {
    return true;
  }
  const unit = booklet.unitEntries.find(candidate => candidate.unitKey === unitKey);
  const lockedTestlets = new Set(testRun.lockedTestletKeys ?? []);
  return (unit?.testletPath ?? []).some(testletKey =>
    lockedTestlets.has(testletKey)
  );
};

const resolveCurrentLeaveLock = (
  booklet: ContentReleaseBookletEntry | undefined,
  testRun: TestRun,
  targetUnitKey: string | null
): {
  testlet: SourcePackageTestletEntry;
  unit: NonNullable<ContentReleaseBookletEntry["unitEntries"][number]>;
  scope: "unit" | "testlet";
  confirm: boolean;
} | null => {
  if (!booklet || !testRun.currentUnitKey || testRun.monitorNavigationUnlocked) {
    return null;
  }
  const currentUnit = booklet.unitEntries.find(
    candidate => candidate.unitKey === testRun.currentUnitKey
  );
  const parentTestletKey = currentUnit?.testletPath?.at(-1);
  const testlet = booklet.testletEntries?.find(
    candidate => candidate.testletKey === parentTestletKey
  );
  const restriction = testlet?.restrictions?.lockAfterLeaving;
  if (!currentUnit || !testlet || !restriction) {
    return null;
  }
  if (!targetUnitKey) {
    return {
      testlet,
      unit: currentUnit,
      scope: restriction.scope,
      confirm: restriction.confirm
    };
  }
  if (targetUnitKey === currentUnit.unitKey) {
    return null;
  }
  if (restriction.scope === "testlet") {
    const targetUnit = booklet.unitEntries.find(
      candidate => candidate.unitKey === targetUnitKey
    );
    if (targetUnit?.testletPath?.at(-1) === testlet.testletKey) {
      return null;
    }
  }
  return {
    testlet,
    unit: currentUnit,
    scope: restriction.scope,
    confirm: restriction.confirm
  };
};

const activateCurrentLeaveLock = (
  testRun: TestRun,
  leaveLock: NonNullable<ReturnType<typeof resolveCurrentLeaveLock>>
): TestRun =>
  normalizeTestRun({
    ...testRun,
    ...(leaveLock.scope === "testlet"
      ? {
          lockedTestletKeys: [
            ...(testRun.lockedTestletKeys ?? []),
            leaveLock.testlet.testletKey
          ]
        }
      : {
          lockedUnitKeys: [
            ...(testRun.lockedUnitKeys ?? []),
            leaveLock.unit.unitKey
          ]
        })
  });

const buildLeaveLockTestStateEntry = (input: {
  booklet: ContentReleaseBookletEntry | undefined;
  testRun: TestRun;
  leaveLock: NonNullable<ReturnType<typeof resolveCurrentLeaveLock>>;
  timestamp: number;
}): ParticipantTestLogEntryInput => ({
  key:
    input.leaveLock.scope === "testlet"
      ? "TESTLETS_LOCKED_AFTER_LEAVE"
      : "UNITS_LOCKED_AFTER_LEAVE",
  timeStamp: input.timestamp,
  content: JSON.stringify(
    input.leaveLock.scope === "testlet"
      ? input.testRun.lockedTestletKeys ?? []
      : (input.testRun.lockedUnitKeys ?? [])
          .map(unitKey =>
            (input.booklet?.unitEntries.findIndex(
              candidate => candidate.unitKey === unitKey
            ) ?? -1) + 1
          )
          .filter(sequenceId => sequenceId > 0)
  )
});

const resolveActiveLeaveLock = (
  contentRelease: ContentRelease,
  testRun: TestRun
): ParticipantCurrentRunState["activeLeaveLock"] => {
  const booklet = contentRelease.runtimeSnapshot.bookletEntries.find(
    candidate => candidate.bookletKey === testRun.bookletKey
  );
  const leaveLock = resolveCurrentLeaveLock(booklet, testRun, null);
  return leaveLock
    ? {
        testletKey: leaveLock.testlet.testletKey,
        displayLabel: leaveLock.testlet.displayLabel,
        unitKey: leaveLock.unit.unitKey,
        unitDisplayLabel: leaveLock.unit.displayLabel,
        scope: leaveLock.scope,
        confirm: leaveLock.confirm
      }
    : null;
};

const findTestletCodeGate = (input: {
  booklet: ContentReleaseBookletEntry | undefined;
  testRun: TestRun;
  firstUnitIndex: number;
  lastUnitIndex: number;
}): NonNullable<ParticipantCurrentRunState["navigation"]["nextTestletGate"]> | null => {
  if (
    !input.booklet ||
    input.testRun.monitorNavigationUnlocked ||
    input.lastUnitIndex < input.firstUnitIndex
  ) {
    return null;
  }
  const unlocked = new Set(input.testRun.unlockedTestletKeys ?? []);
  const visibleUnitKeys = new Set(
    resolveVisibleBookletUnits(input.booklet, input.testRun).map(
      unit => unit.unitKey
    )
  );
  for (
    let unitIndex = Math.max(0, input.firstUnitIndex);
    unitIndex <= Math.min(input.lastUnitIndex, input.booklet.unitEntries.length - 1);
    unitIndex += 1
  ) {
    const unit = input.booklet.unitEntries[unitIndex];
    if (!unit || !visibleUnitKeys.has(unit.unitKey)) {
      continue;
    }
    if (isUnitLeaveLocked(input.booklet, input.testRun, unit?.unitKey ?? null)) {
      continue;
    }
    for (const testletKey of unit?.testletPath ?? []) {
      const testlet = input.booklet.testletEntries?.find(
        candidate => candidate.testletKey === testletKey
      );
      if (
        testlet?.restrictions?.codeToEnter?.code &&
        !unlocked.has(testlet.testletKey)
      ) {
        return {
          testletKey: testlet.testletKey,
          displayLabel: testlet.displayLabel,
          prompt: testlet.restrictions.codeToEnter.prompt,
          visibleCode: resolveParticipantExecutionMode(
            input.testRun.executionMode
          ).showCode
            ? testlet.restrictions.codeToEnter.code
            : null
        };
      }
    }
  }
  return null;
};

const unitBelongsToTestlet = (
  booklet: ContentReleaseBookletEntry,
  unit: ContentReleaseBookletEntry["unitEntries"][number] | undefined,
  testletKey: string
): boolean =>
  testletKey === originalBookletRootTestletKey
    ? Boolean(booklet.rootRestrictions?.timeMax)
    : Boolean(unit?.testletPath?.includes(testletKey));

const participantControllerTestletLocks = (booklet: ContentReleaseBookletEntry, run: TestRun, key: string, timestamp: string,
  states: Map<string, string>) => {
  const restrictions = resolveBookletTestletEntry(booklet, key)?.restrictions;
  const timer = run.testletTimers?.[key];
  const interruptedZero = timer?.status === "paused" && timer.remainingSeconds === 0 && Boolean(timer.interruptedAtUnitKey) && timer.endedAt == null;
  return {
    show: Boolean(restrictions?.show && states.get(restrictions.show.stateKey) !== restrictions.show.optionKey),
    time: Boolean(restrictions?.timeMax && timer && resolveParticipantExecutionMode(run.executionMode).forceTimeRestrictions &&
      (["expired", "cancelled"].includes(timer.status) || !interruptedZero && getTestletTimerRemainingSeconds(timer, timestamp) <= 0)),
    code: Boolean(restrictions?.codeToEnter?.code && !run.unlockedTestletKeys?.includes(key)),
    afterLeave: Boolean(restrictions?.lockAfterLeaving && run.lockedTestletKeys?.includes(key))
  };
};

const participantCurrentUnitParentLocked = (booklet: ContentReleaseBookletEntry | undefined, run: TestRun, timestamp = run.updatedAt): boolean => {
  const unit = booklet?.unitEntries.find(entry => entry.unitKey === run.currentUnitKey);
  if (!booklet || !unit) return false;
  const states = new Map(evaluateAdaptiveStates(booklet, run).map(state => [state.stateKey, state.optionKey]));
  return [originalBookletRootTestletKey, ...(unit.testletPath ?? [])].some(key => {
    return Object.values(participantControllerTestletLocks(booklet, run, key, timestamp, states)).some(Boolean);
  });
};

const participantControllerUnitAccessible = (booklet: ContentReleaseBookletEntry, run: TestRun,
  unit: ContentReleaseBookletEntry["unitEntries"][number], timestamp: string, states: Map<string, string>): boolean => {
  if (run.lockedUnitKeys?.includes(unit.unitKey)) return false;
  const locks = (key: string) => participantControllerTestletLocks(booklet, run, key, timestamp, states);
  const cause = [originalBookletRootTestletKey, ...(unit.testletPath ?? [])]
    .flatMap(key => Object.entries(locks(key)).map(([by, active]) => ({ by, active }))).find(value => value.active);
  if (!cause) return true;
  const parentKey = unit.testletPath?.at(-1) ?? originalBookletRootTestletKey, own = locks(parentKey);
  const first = booklet.unitEntries.find(candidate => (candidate.testletPath?.at(-1) ?? originalBookletRootTestletKey) === parentKey);
  return cause.by === "code" && first?.unitKey === unit.unitKey && !own.show && !own.time && !own.afterLeave;
};

const originalUnitAfterTimerExpiry = (booklet: ContentReleaseBookletEntry, run: TestRun, fromUnitAlias: string,
  timers: NonNullable<NonNullable<TestRun["originalResultState"]>["nativeTestletTimers"]>, timestamp: string): string | null => {
  const index = booklet.unitEntries.findIndex(unit => sameOriginalTestName(unit.unitKey, fromUnitAlias));
  const state = run.originalTestState;
  if (index < 0 || !state) return null;
  const field = (key: string, fallback: unknown): unknown => {
    if (!Object.hasOwn(state, key)) return fallback;
    const raw = state[key];
    if (typeof raw !== "string") return null;
    try { return JSON.parse(raw); } catch { return null; }
  };
  const unlocked = field("TESTLETS_CLEARED_CODE", []);
  const locked = field("TESTLETS_LOCKED_AFTER_LEAVE", []);
  const unitLocks = field("UNITS_LOCKED_AFTER_LEAVING", []);
  const bookletStates = field("BOOKLET_STATES", {});
  if (!Array.isArray(unlocked) || !unlocked.every(key => typeof key === "string") ||
      !Array.isArray(locked) || !locked.every(key => typeof key === "string") ||
      !Array.isArray(unitLocks) || !bookletStates || typeof bookletStates !== "object" || Array.isArray(bookletStates)) return null;
  const lockedUnitKeys: string[] = [];
  // Original saves one-based Unit positions for this field, not aliases.
  for (const id of unitLocks) {
    const sequence = typeof id === "number" || typeof id === "string" && /^[1-9]\d*$/.test(id) ? Number(id) : NaN;
    if (!Number.isSafeInteger(sequence) || sequence < 1 || sequence > booklet.unitEntries.length) return null;
    lockedUnitKeys.push(booklet.unitEntries[sequence - 1].unitKey);
  }
  const states = new Map<string, string>();
  for (const [key, option] of Object.entries(bookletStates)) {
    if (typeof option !== "string") return null;
    states.set(key, option);
  }
  const navigationRun = {...run, testletTimers: timers, unlockedTestletKeys: unlocked, lockedTestletKeys: locked, lockedUnitKeys};
  return booklet.unitEntries.slice(index + 1).find(unit =>
    participantControllerUnitAccessible(booklet, navigationRun, unit, timestamp, states))?.unitKey ?? null;
};

const participantCurrentTestletCodeGate = (booklet: ContentReleaseBookletEntry | undefined, run: TestRun) => {
  const index = booklet?.unitEntries.findIndex(unit => unit.unitKey === run.currentUnitKey) ?? -1;
  if (!booklet || index < 0 || !participantCurrentUnitParentLocked(booklet, run)) return null;
  const states = new Map(evaluateAdaptiveStates(booklet, run).map(state => [state.stateKey, state.optionKey]));
  if (!participantControllerUnitAccessible(booklet, run, booklet.unitEntries[index], run.updatedAt, states)) return null;
  return findTestletCodeGate({booklet, testRun: run, firstUnitIndex: index, lastUnitIndex: index});
};

const buildTestletTimeLeftTestStateEntry = (
  testRun: TestRun,
  timestamp: string
): ParticipantTestLogEntryInput => ({
  key: "TESTLETS_TIMELEFT",
  timeStamp: Date.parse(timestamp),
  content: JSON.stringify(
    Object.fromEntries(
      Object.entries(testRun.testletTimers ?? {}).map(([testletKey, timer]) => [
        testletKey,
        getTestletTimerRemainingSeconds(timer, timestamp) / 60
      ])
    )
  )
});

const testletTimerStateChanged = (
  previousRun: TestRun,
  nextRun: TestRun
): boolean =>
  JSON.stringify(previousRun.testletTimers ?? {}) !==
  JSON.stringify(nextRun.testletTimers ?? {});

const activateCurrentTestletTimer = (
  contentRelease: ContentRelease,
  testRun: TestRun,
  timestamp: string,
  explicitEntry = false
): { testRun: TestRun; startedTestletKey: string | null } => {
  if (testRun.status !== "running" || !testRun.currentUnitKey) {
    return { testRun, startedTestletKey: null };
  }
  const booklet = contentRelease.runtimeSnapshot.bookletEntries.find(
    candidate => candidate.bookletKey === testRun.bookletKey
  );
  const timedTestlet = resolveTimedTestletForUnit(
    booklet,
    testRun.currentUnitKey
  );
  const timeMax = timedTestlet?.restrictions?.timeMax;
  if (!timedTestlet || !timeMax) {
    return { testRun, startedTestletKey: null };
  }
  if (participantCurrentUnitParentLocked(booklet, testRun, timestamp)) {
    return { testRun, startedTestletKey: null };
  }
  const existingTimer = testRun.testletTimers?.[timedTestlet.testletKey];
  if (existingTimer?.status === "running") {
    return { testRun, startedTestletKey: null };
  }
  if ((existingTimer?.status === "expired" || existingTimer?.status === "cancelled") &&
      (!explicitEntry || resolveParticipantExecutionMode(testRun.executionMode).forceTimeRestrictions)) {
    return { testRun, startedTestletKey: null };
  }
  if (existingTimer?.status === "paused" &&
      existingTimer.interruptedAtUnitKey === testRun.currentUnitKey && !explicitEntry) {
    return {testRun, startedTestletKey: null};
  }
  const timestampMs = Date.parse(timestamp);
  const durationSeconds = existingTimer
    ? Math.max(1, existingTimer.durationSeconds)
    : Math.max(1, Math.ceil(timeMax.minutes * 60));
  const remainingSeconds = existingTimer
    ? existingTimer.remainingSeconds > 0
      ? Math.min(durationSeconds, Math.max(1, existingTimer.remainingSeconds))
      : explicitEntry ? durationSeconds : 1
    : durationSeconds;
  const expiresAt = Number.isFinite(timestampMs)
    ? new Date(timestampMs + remainingSeconds * 1_000).toISOString()
    : timestamp;
  return {
    testRun: normalizeTestRun({
      ...testRun,
      testletTimers: {
        ...(testRun.testletTimers ?? {}),
        [timedTestlet.testletKey]: {
          testletKey: timedTestlet.testletKey,
          status: "running",
          durationSeconds,
          remainingSeconds,
          startedAt: existingTimer?.startedAt ?? timestamp,
          expiresAt,
          updatedAt: timestamp,
          endedAt: null
        }
      },
      updatedAt: timestamp
    }),
    startedTestletKey: existingTimer ? null : timedTestlet.testletKey
  };
};

const transitionTestletTimersForRunStatus = (
  testRun: TestRun,
  nextStatus: Extract<TestRun["status"], "running" | "paused">,
  timestamp: string
): TestRun => {
  if (testRun.status === nextStatus) {
    return testRun;
  }
  const timestampMs = Date.parse(timestamp);
  const testletTimers = Object.fromEntries(
    Object.entries(testRun.testletTimers ?? {}).map(([testletKey, timer]) => {
      if (nextStatus === "paused" && timer.status === "running") {
        const remainingSeconds = getTestletTimerRemainingSeconds(timer, timestamp);
        return [
          testletKey,
          {
            ...timer,
            status: "paused",
            remainingSeconds,
            expiresAt: null,
            updatedAt: timestamp
          }
        ];
      }
      if (
        nextStatus === "running" &&
        timer.status === "paused" &&
        remainingSecondsForTimer(timer) > 0
      ) {
        const remainingSeconds = remainingSecondsForTimer(timer);
        return [
          testletKey,
          {
            ...timer,
            status: "running",
            interruptedAtUnitKey: undefined,
            remainingSeconds,
            expiresAt: Number.isFinite(timestampMs)
              ? new Date(timestampMs + remainingSeconds * 1_000).toISOString()
              : timestamp,
            updatedAt: timestamp
          }
        ];
      }
      return [testletKey, timer];
    })
  );
  return normalizeTestRun({
    ...testRun,
    status: nextStatus,
    testletTimers,
    updatedAt: timestamp
  });
};

const closeRunningTestletTimers = (
  testRun: TestRun,
  timestamp: string
): TestRun => {
  const testletTimers = Object.fromEntries(
    Object.entries(testRun.testletTimers ?? {}).map(([testletKey, timer]) => [
      testletKey,
      timer.status === "running" || timer.status === "paused"
        ? {
            ...timer,
            status: "cancelled",
            remainingSeconds: 0,
            expiresAt: null,
            updatedAt: timestamp,
            endedAt: timestamp
          }
        : timer
    ])
  ) as NonNullable<TestRun["testletTimers"]>;
  return normalizeTestRun({ ...testRun, testletTimers });
};

const remainingSecondsForTimer = (
  timer: NonNullable<TestRun["testletTimers"]>[string]
): number => Math.max(0, Math.ceil(timer.remainingSeconds));

const reconcileExpiredTestletTimers = (
  contentRelease: ContentRelease,
  testRun: TestRun,
  timestamp: string,
  enforceExpiryNavigation: boolean
): { testRun: TestRun; expiredTestletKeys: string[] } => {
  if (testRun.status !== "running") {
    return { testRun, expiredTestletKeys: [] };
  }
  const booklet = contentRelease.runtimeSnapshot.bookletEntries.find(
    candidate => candidate.bookletKey === testRun.bookletKey
  );
  if (!booklet) {
    return { testRun, expiredTestletKeys: [] };
  }
  const expiredTestletKeys = Object.values(testRun.testletTimers ?? {})
    .filter(
      timer =>
        timer.status === "running" &&
        getTestletTimerRemainingSeconds(timer, timestamp) === 0
    )
    .map(timer => timer.testletKey);
  if (expiredTestletKeys.length === 0) {
    return { testRun, expiredTestletKeys };
  }
  const testletTimers = { ...(testRun.testletTimers ?? {}) };
  for (const testletKey of expiredTestletKeys) {
    const timer = testletTimers[testletKey];
    if (!timer) {
      continue;
    }
    testletTimers[testletKey] = {
      ...timer,
      status: "expired",
      remainingSeconds: 0,
      expiresAt: null,
      updatedAt: timestamp,
      endedAt: timestamp
    };
  }

  let currentUnitKey = testRun.currentUnitKey;
  let status: TestRun["status"] = testRun.status;
  let completedAt = testRun.completedAt;
  const activeExpiredTestletKey = expiredTestletKeys.find(testletKey =>
    unitBelongsToTestlet(
      booklet,
      booklet.unitEntries.find(unit => unit.unitKey === testRun.currentUnitKey),
      testletKey
    )
  );
  if (activeExpiredTestletKey && enforceExpiryNavigation) {
    const lastTimedUnitIndex = booklet.unitEntries.reduce(
      (lastIndex, unit, index) =>
        unitBelongsToTestlet(booklet, unit, activeExpiredTestletKey)
          ? index
          : lastIndex,
      -1
    );
    const visibleUnitKeys = new Set(
      resolveVisibleBookletUnits(booklet, testRun).map(unit => unit.unitKey)
    );
    const nextUnit = booklet.unitEntries
      .slice(lastTimedUnitIndex + 1)
      .find(unit => visibleUnitKeys.has(unit.unitKey)) ?? null;
    if (nextUnit) {
      const nextUnitIndex = booklet.unitEntries.findIndex(
        unit => unit.unitKey === nextUnit.unitKey
      );
      const nextGate = findTestletCodeGate({
        booklet,
        testRun: { ...testRun, testletTimers },
        firstUnitIndex: lastTimedUnitIndex + 1,
        lastUnitIndex: nextUnitIndex
      });
      currentUnitKey = nextGate
        ? booklet.unitEntries[lastTimedUnitIndex]?.unitKey ?? null
        : nextUnit.unitKey;
    } else {
      currentUnitKey = null;
      status = "completed";
      completedAt = timestamp;
    }
  }
  return {
    testRun: normalizeTestRun({
      ...testRun,
      status,
      currentUnitKey,
      testletTimers,
      updatedAt: timestamp,
      completedAt
    }),
    expiredTestletKeys
  };
};

const findClosedTimedTestlet = (
  booklet: ContentReleaseBookletEntry | undefined,
  testRun: TestRun,
  unit: SourcePackageUnitEntry | undefined
): SourcePackageTestletEntry | null => {
  if (!booklet || !unit) {
    return null;
  }
  const rootTimer = testRun.testletTimers?.[originalBookletRootTestletKey];
  if (
    booklet.rootRestrictions?.timeMax &&
    (rootTimer?.status === "expired" || rootTimer?.status === "cancelled")
  ) {
    return resolveBookletRootTestlet(booklet);
  }
  for (const testletKey of unit.testletPath ?? []) {
    const timer = testRun.testletTimers?.[testletKey];
    if (timer?.status === "expired" || timer?.status === "cancelled") {
      return (
        booklet.testletEntries?.find(
          candidate => candidate.testletKey === testletKey
        ) ?? null
      );
    }
  }
  return null;
};

const resolveLeavingTimedTestlet = (
  booklet: ContentReleaseBookletEntry | undefined,
  testRun: TestRun,
  targetUnitKey: string | null
): SourcePackageTestletEntry | null => {
  const timedTestlet = resolveTimedTestletForUnit(
    booklet,
    testRun.currentUnitKey
  );
  const timer = timedTestlet
    ? testRun.testletTimers?.[timedTestlet.testletKey]
    : null;
  if (
    !timedTestlet ||
    !timer ||
    (timer.status !== "running" && timer.status !== "paused")
  ) {
    return null;
  }
  if (!targetUnitKey) {
    return timedTestlet;
  }
  const targetUnit = booklet?.unitEntries.find(
    candidate => candidate.unitKey === targetUnitKey
  );
  return targetUnit &&
    booklet &&
    unitBelongsToTestlet(booklet, targetUnit, timedTestlet.testletKey)
    ? null
    : timedTestlet;
};

const isLeavingForbiddenTimedTestlet = (
  booklet: ContentReleaseBookletEntry | undefined,
  testRun: TestRun,
  targetUnitKey: string | null
): boolean =>
  resolveLeavingTimedTestlet(booklet, testRun, targetUnitKey)?.restrictions
    ?.timeMax?.leave === "forbidden";

const cancelTestletTimerAfterLeave = (
  testRun: TestRun,
  testletKey: string,
  timestamp: string
): TestRun => {
  const timer = testRun.testletTimers?.[testletKey];
  if (!timer || (timer.status !== "running" && timer.status !== "paused")) {
    return testRun;
  }
  return normalizeTestRun({
    ...testRun,
    testletTimers: {
      ...(testRun.testletTimers ?? {}),
      [testletKey]: {
        ...timer,
        status: "cancelled",
        remainingSeconds: 0,
        expiresAt: null,
        updatedAt: timestamp,
        endedAt: timestamp
      }
    },
    updatedAt: timestamp
  });
};

const interruptTestletTimerAfterLeave = (
  testRun: TestRun,
  testletKey: string,
  timestamp: string,
  workerStep = false
): TestRun => {
  const timer = testRun.testletTimers?.[testletKey];
  if (!timer || (timer.status !== "running" && timer.status !== "paused")) {
    return testRun;
  }
  const remainingSeconds = Math.max(0, getTestletTimerRemainingSeconds(timer, timestamp) - (workerStep && timer.status === "running" ? 1 : 0));
  return normalizeTestRun({
    ...testRun,
    testletTimers: {
      ...(testRun.testletTimers ?? {}),
      [testletKey]: {
        ...timer,
        status: "paused",
        remainingSeconds,
        expiresAt: null,
        updatedAt: timestamp,
        endedAt: null,
        ...(workerStep && timer.status === "running" && testRun.currentUnitKey
          ? { interruptedAtUnitKey: testRun.currentUnitKey } : {})
      }
    },
    updatedAt: timestamp
  });
};

const projectParticipantControllerCommand = (input: {
  contentRelease: ContentRelease; testRun: TestRun; timestamp: string;
  request: Pick<ParticipantNativeCommandRequest, "keyword" | "arguments" | "controllerStatus">;
  workerStep?: boolean;
}): { testRun: TestRun; startedTestletKey: string | null } => {
  const { contentRelease, testRun, timestamp, request } = input;
  const booklet = contentRelease.runtimeSnapshot.bookletEntries.find(entry => entry.bookletKey === testRun.bookletKey);
  if (!booklet) throw new FirstSliceError(404, "booklet_not_found", "The selected Run's booklet was not found.");
  const states = new Map(evaluateAdaptiveStates(booklet, testRun).map(state => [state.stateKey, state.optionKey]));
  let startedTestletKey: string | null = null;
  const nextRun = projectParticipantNativeCommand({ request, booklet, testRun, timestamp,
    timedKey: unitKey => resolveTimedTestletForUnit(booklet, unitKey)?.testletKey ?? null,
    remaining: timer => getTestletTimerRemainingSeconds(timer, timestamp),
    interrupt: (run, key) => interruptTestletTimerAfterLeave(run, key, timestamp, input.workerStep),
    cancel: (run, key) => cancelTestletTimerAfterLeave(run, key, timestamp),
    activate: run => {
      const activated = activateCurrentTestletTimer(contentRelease, run, timestamp, true);
      startedTestletKey = activated.startedTestletKey;
      return activated.testRun;
    },
    accessible: (run, unit) => participantControllerUnitAccessible(booklet, run, unit, timestamp, states)
  });
  return { testRun: nextRun, startedTestletKey };
};

const resumeParticipantControllerRun = (contentRelease: ContentRelease, testRun: TestRun, timestamp: string) =>
  projectParticipantControllerCommand({ contentRelease, testRun, timestamp,
    request: { keyword: "resume", arguments: [], controllerStatus: testRun.status === "paused" ? "PAUSED" : "RUNNING" } });

/** Project a received controller command without writing outside its store lock. */
const projectParticipantRunCommand = (input: {
  contentRelease: ContentRelease; testRun: TestRun; commandType: MonitorRunCommandType;
  targetUnitKey: string | null; remainingSeconds: number | null; timestamp: string; controllerStatus?: string;
}): { testRun: TestRun; adjustedTestletKey: string | null; previousTimer: NonNullable<TestRun["testletTimers"]>[string] | null; startedTestletKey?: string | null } => {
  const { contentRelease, testRun, commandType, targetUnitKey, remainingSeconds, timestamp, controllerStatus } = input;
  if (commandType === "resume") return { ...resumeParticipantControllerRun(contentRelease, testRun, timestamp), adjustedTestletKey: null, previousTimer: null };
  let nextStatus: TestRunStatus = testRun.status;
  if (commandType === "pause") {
    nextStatus = "paused";
  } else if (commandType === "goto") {
    nextStatus = "running";
  } else if (
    commandType === "complete" ||
    commandType === "complete_and_lock"
  ) {
    nextStatus = "completed";
  }
  let adjustedTestletKey: string | null = null;
  let previousTimer: NonNullable<TestRun["testletTimers"]>[string] | null =
    null;
  const transitionedTestRun: TestRun =
    commandType === "complete" || commandType === "complete_and_lock"
      ? {
          ...transitionTestletTimersForRunStatus(testRun, "paused", timestamp),
          status: "paused",
          locked: commandType === "complete_and_lock" || testRun.locked === true,
          updatedAt: timestamp,
          completedAt: null
        }
      : commandType === "lock_test"
        ? normalizeTestRun({
            ...testRun,
            locked: true,
            updatedAt: timestamp
          })
        : commandType === "unlock_test"
          ? normalizeTestRun({
              ...testRun,
              locked: false,
              updatedAt: timestamp
            })
          : commandType === "goto" && targetUnitKey
            ? (() => {
                const adjusted = applyMonitorGoto({
                  contentRelease,
                  testRun,
                  targetUnitKey,
                  remainingSeconds,
                  timestamp: timestamp
                });
                adjustedTestletKey = adjusted.restoredTestletKey;
                previousTimer = adjusted.previousTimer;
                return adjusted.testRun;
              })()
            : commandType === "unlock_navigation"
              ? applyMonitorNavigationUnlock({
                  contentRelease,
                  testRun,
                  timestamp: timestamp
                })
              : commandType === "lock_navigation"
                ? applyMonitorNavigationLock({
                    testRun,
                    timestamp: timestamp
                  })
                : commandType === "set_testlet_time" &&
                    targetUnitKey &&
                    remainingSeconds
                  ? (() => {
                      const adjusted = applyMonitorSetTestletTime({
                        contentRelease,
                        testRun,
                        targetUnitKey,
                        remainingSeconds,
                        timestamp: timestamp
                      });
                      adjustedTestletKey = adjusted.testletKey;
                      previousTimer = adjusted.previousTimer;
                      return adjusted.testRun;
                    })()
                  : transitionTestletTimersForRunStatus(
                      testRun,
                      nextStatus as Extract<
                        TestRunStatus,
                        "running" | "paused"
                      >,
                      timestamp
                    );
  const nextTestRun = normalizeTestRun({
    ...transitionedTestRun,
    pauseSource:
      commandType === "complete" || commandType === "complete_and_lock"
        ? (controllerStatus ?? testRun.status.toUpperCase()) === "PAUSED" ? "monitor" : "participant"
        : commandType === "pause"
        ? "monitor"
        : commandType === "goto"
          ? undefined
          : transitionedTestRun.pauseSource
  });

  return { testRun: nextTestRun, adjustedTestletKey, previousTimer };
};

const applyMonitorGoto = (input: {
  contentRelease: ContentRelease;
  testRun: TestRun;
  targetUnitKey: string;
  remainingSeconds?: number | null;
  timestamp: string;
}): {
  testRun: TestRun;
  restoredTestletKey: string | null;
  previousTimer: NonNullable<TestRun["testletTimers"]>[string] | null;
} => {
  const booklet = input.contentRelease.runtimeSnapshot.bookletEntries.find(
    candidate => candidate.bookletKey === input.testRun.bookletKey
  );
  const targetUnit = booklet?.unitEntries.find(
    candidate => candidate.unitKey === input.targetUnitKey
  );
  if (!targetUnit) {
    throw new FirstSliceError(
      400,
      "monitor_goto_target_unit_invalid",
      `Unit '${input.targetUnitKey}' does not belong to booklet '${input.testRun.bookletKey}'.`
    );
  }
  if (
    !resolveVisibleBookletUnits(booklet, input.testRun).some(
      unit => unit.unitKey === input.targetUnitKey
    )
  ) {
    throw new FirstSliceError(
      409,
      "monitor_goto_target_unit_hidden",
      `Unit '${input.targetUnitKey}' is not part of the run's active adaptive route.`
    );
  }

  let nextRun = transitionTestletTimersForRunStatus(
    input.testRun,
    "running",
    input.timestamp
  );
  const currentTimedTestlet = resolveTimedTestletForUnit(
    booklet,
    nextRun.currentUnitKey
  );
  const targetTimedTestlet = resolveTimedTestletForUnit(
    booklet,
    input.targetUnitKey
  );
  if (input.remainingSeconds != null && !targetTimedTestlet) {
    throw new FirstSliceError(
      400,
      "monitor_goto_time_target_not_timed",
      `Unit '${input.targetUnitKey}' does not belong to a timed testlet.`
    );
  }
  const previousTargetTimer = targetTimedTestlet
    ? nextRun.testletTimers?.[targetTimedTestlet.testletKey] ?? null
    : null;
  if (
    currentTimedTestlet &&
    currentTimedTestlet.testletKey !== targetTimedTestlet?.testletKey
  ) {
    nextRun = cancelTestletTimerAfterLeave(
      nextRun,
      currentTimedTestlet.testletKey,
      input.timestamp
    );
  }
  if (
    targetTimedTestlet &&
    targetTimedTestlet.testletKey !== currentTimedTestlet?.testletKey
  ) {
    const testletTimers = { ...(nextRun.testletTimers ?? {}) };
    if (input.remainingSeconds != null) {
      testletTimers[targetTimedTestlet.testletKey] = {
        testletKey: targetTimedTestlet.testletKey,
        status: "paused",
        durationSeconds: input.remainingSeconds,
        remainingSeconds: input.remainingSeconds,
        startedAt: previousTargetTimer?.startedAt ?? input.timestamp,
        expiresAt: null,
        updatedAt: input.timestamp,
        endedAt: null
      };
    } else {
      delete testletTimers[targetTimedTestlet.testletKey];
    }
    nextRun = normalizeTestRun({
      ...nextRun,
      testletTimers,
      updatedAt: input.timestamp
    });
  } else if (targetTimedTestlet && input.remainingSeconds != null) {
    nextRun = normalizeTestRun({
      ...nextRun,
      testletTimers: {
        ...(nextRun.testletTimers ?? {}),
        [targetTimedTestlet.testletKey]: {
          testletKey: targetTimedTestlet.testletKey,
          status: "paused",
          durationSeconds: input.remainingSeconds,
          remainingSeconds: input.remainingSeconds,
          startedAt: previousTargetTimer?.startedAt ?? input.timestamp,
          expiresAt: null,
          updatedAt: input.timestamp,
          endedAt: null
        }
      },
      updatedAt: input.timestamp
    });
  }

  const targetTestletKeys = targetUnit.testletPath ?? [];
  return {
    testRun: normalizeTestRun({
      ...nextRun,
      status: "running",
      currentUnitKey: input.targetUnitKey,
      unlockedTestletKeys: Array.from(
        new Set([...(nextRun.unlockedTestletKeys ?? []), ...targetTestletKeys])
      ),
      lockedTestletKeys: (nextRun.lockedTestletKeys ?? []).filter(
        testletKey => !targetTestletKeys.includes(testletKey)
      ),
      lockedUnitKeys: (nextRun.lockedUnitKeys ?? []).filter(
        unitKey => unitKey !== input.targetUnitKey
      ),
      updatedAt: input.timestamp
    }),
    restoredTestletKey:
      input.remainingSeconds != null ? targetTimedTestlet?.testletKey ?? null : null,
    previousTimer:
      input.remainingSeconds != null ? previousTargetTimer : null
  };
};

const applyMonitorNavigationUnlock = (input: {
  contentRelease: ContentRelease;
  testRun: TestRun;
  timestamp: string;
}): TestRun => {
  const booklet = input.contentRelease.runtimeSnapshot.bookletEntries.find(
    candidate => candidate.bookletKey === input.testRun.bookletKey
  );
  const codeProtectedTestletKeys =
    booklet?.testletEntries
      ?.filter(testlet => Boolean(testlet.restrictions?.codeToEnter?.code))
      .map(testlet => testlet.testletKey) ?? [];

  return normalizeTestRun({
    ...input.testRun,
    monitorNavigationUnlocked: true,
    unlockedTestletKeys: Array.from(
      new Set([
        ...(input.testRun.unlockedTestletKeys ?? []),
        ...codeProtectedTestletKeys
      ])
    ),
    lockedTestletKeys: [],
    lockedUnitKeys: [],
    updatedAt: input.timestamp
  });
};

const applyMonitorNavigationLock = (input: {
  testRun: TestRun;
  timestamp: string;
}): TestRun =>
  normalizeTestRun({
    ...input.testRun,
    monitorNavigationUnlocked: false,
    updatedAt: input.timestamp
  });

const applyMonitorSetTestletTime = (input: {
  contentRelease: ContentRelease;
  testRun: TestRun;
  targetUnitKey: string;
  remainingSeconds: number;
  timestamp: string;
}): {
  testRun: TestRun;
  testletKey: string;
  previousTimer: NonNullable<TestRun["testletTimers"]>[string] | null;
} => {
  const booklet = input.contentRelease.runtimeSnapshot.bookletEntries.find(
    candidate => candidate.bookletKey === input.testRun.bookletKey
  );
  const targetUnit = booklet?.unitEntries.find(
    candidate => candidate.unitKey === input.targetUnitKey
  );
  if (!targetUnit) {
    throw new FirstSliceError(
      400,
      "monitor_time_target_unit_invalid",
      `Unit '${input.targetUnitKey}' does not belong to booklet '${input.testRun.bookletKey}'.`
    );
  }
  const timedTestlet = resolveTimedTestletForUnit(booklet, input.targetUnitKey);
  if (!timedTestlet) {
    throw new FirstSliceError(
      400,
      "monitor_time_target_not_timed",
      `Unit '${input.targetUnitKey}' does not belong to a timed testlet.`
    );
  }

  const previousTimer =
    input.testRun.testletTimers?.[timedTestlet.testletKey] ?? null;
  const currentUnit = booklet?.unitEntries.find(
    candidate => candidate.unitKey === input.testRun.currentUnitKey
  );
  const targetIsCurrent = Boolean(
    booklet &&
      unitBelongsToTestlet(booklet, currentUnit, timedTestlet.testletKey)
  );
  const status =
    input.testRun.status === "running" && targetIsCurrent ? "running" : "paused";
  const timestampMs = Date.parse(input.timestamp);
  const expiresAt =
    status === "running" && Number.isFinite(timestampMs)
      ? new Date(timestampMs + input.remainingSeconds * 1_000).toISOString()
      : null;
  return {
    testRun: normalizeTestRun({
      ...input.testRun,
      testletTimers: {
        ...(input.testRun.testletTimers ?? {}),
        [timedTestlet.testletKey]: {
          testletKey: timedTestlet.testletKey,
          status,
          durationSeconds: input.remainingSeconds,
          remainingSeconds: input.remainingSeconds,
          startedAt: input.timestamp,
          expiresAt,
          updatedAt: input.timestamp,
          endedAt: null
        }
      },
      updatedAt: input.timestamp
    }),
    testletKey: timedTestlet.testletKey,
    previousTimer
  };
};

const resolveActiveTestletTimer = (
  contentRelease: ContentRelease,
  testRun: TestRun,
  timestamp: string
): ParticipantCurrentRunState["activeTestletTimer"] => {
  const booklet = contentRelease.runtimeSnapshot.bookletEntries.find(
    candidate => candidate.bookletKey === testRun.bookletKey
  );
  const testlet = resolveTimedTestletForUnit(booklet, testRun.currentUnitKey);
  const timer = testlet ? testRun.testletTimers?.[testlet.testletKey] : null;
  const timeMax = testlet?.restrictions?.timeMax;
  const timingPolicy = (
    booklet?.policy ?? compileBookletRuntimePolicy({})
  ).timing;
  const executionMode = resolveParticipantExecutionMode(testRun.executionMode);
  if (
    !testlet ||
    !timer ||
    !timeMax ||
    (timer.status !== "running" && timer.status !== "paused")
  ) {
    return null;
  }
  return {
    testletKey: testlet.testletKey,
    displayLabel: testlet.displayLabel,
    status: timer.status,
    durationSeconds: timer.durationSeconds,
    remainingSeconds: getTestletTimerRemainingSeconds(timer, timestamp),
    startedAt: timer.startedAt,
    expiresAt: timer.expiresAt,
    leave: timeMax.leave,
    showTimeLeft: timingPolicy.showTimeLeft || executionMode.showTimeLeft,
    warningMinutes: timingPolicy.warningMinutes
  };
};

const resolveTestletCompletenessPolicy = (
  booklet: ContentReleaseBookletEntry | undefined,
  currentUnitKey: string | null,
  policy: BookletRuntimePolicy
): BookletRuntimePolicy => {
  const currentUnit = booklet?.unitEntries.find(
    unit => unit.unitKey === currentUnitKey
  );
  const testletPath = currentUnit?.testletPath ?? [];
  const resolveRestriction = (
    field: "presentation" | "response",
    fallback: BookletLeaveRestriction
  ): BookletLeaveRestriction => {
    for (let index = testletPath.length - 1; index >= 0; index -= 1) {
      const testlet = booklet?.testletEntries?.find(
        entry => entry.testletKey === testletPath[index]
      );
      const restriction =
        testlet?.restrictions?.denyNavigationOnIncomplete?.[field];
      if (restriction) {
        return restriction;
      }
    }
    return (
      booklet?.rootRestrictions?.denyNavigationOnIncomplete?.[field] ?? fallback
    );
  };

  return {
    ...policy,
    navigation: {
      ...policy.navigation,
      requirePresentationComplete: resolveRestriction(
        "presentation",
        policy.navigation.requirePresentationComplete
      ),
      requireResponseComplete: resolveRestriction(
        "response",
        policy.navigation.requireResponseComplete
      )
    }
  };
};

const resolveBookletNavigationState = (
  contentRelease: ContentRelease,
  testRun: TestRun
): ParticipantCurrentRunState["navigation"] => {
  const booklet = contentRelease.runtimeSnapshot.bookletEntries.find(
    candidate => candidate.bookletKey === testRun.bookletKey
  );
  const policy = booklet?.policy ?? compileBookletRuntimePolicy({});
  const executionMode = resolveParticipantExecutionMode(testRun.executionMode);
  const completenessPolicy = resolveTestletCompletenessPolicy(
    booklet,
    testRun.currentUnitKey,
    policy
  );
  const units = resolveVisibleBookletUnits(booklet, testRun);
  const currentIndex = units.findIndex(
    unit => unit.unitKey === testRun.currentUnitKey
  );
  const currentResponse = testRun.currentUnitKey
    ? testRun.unitResponses[testRun.currentUnitKey] ?? ""
    : "";
  const veronaResponse = parseVeronaUnitResponse(currentResponse);
  const presentationProgress =
    currentIndex < 0
      ? "complete"
      : veronaResponse
        ? veronaResponse.unitState.presentationProgress
        : "complete";
  const responseProgress =
    currentIndex < 0
      ? "complete"
      : veronaResponse
        ? veronaResponse.unitState.responseProgress
        : currentResponse.trim()
          ? "complete"
          : "none";
  const navigationRestrictionsBypassed =
    testRun.monitorNavigationUnlocked || !executionMode.forceNaviRestrictions;
  const backwardCompletenessReasons = bookletNavigationDeniedReasons({
    policy: completenessPolicy,
    direction: "backward",
    presentationProgress,
    responseProgress
  });
  const forwardCompletenessReasons = bookletNavigationDeniedReasons({
    policy: completenessPolicy,
    direction: "forward",
    presentationProgress,
    responseProgress
  });
  const backwardDeniedReasons = navigationRestrictionsBypassed
    ? []
    : [...backwardCompletenessReasons];
  const forwardDeniedReasons = navigationRestrictionsBypassed
    ? []
    : [...forwardCompletenessReasons];
  const backwardAdvisoryReasons = executionMode.forceNaviRestrictions
    ? []
    : backwardCompletenessReasons;
  const forwardAdvisoryReasons = executionMode.forceNaviRestrictions
    ? []
    : forwardCompletenessReasons;
  const addTimerAdvisory = (
    reasons: string[],
    targetUnitKey: string | null
  ): void => {
    if (executionMode.forceTimeRestrictions) {
      return;
    }
    const leave = resolveLeavingTimedTestlet(booklet, testRun, targetUnitKey)
      ?.restrictions?.timeMax?.leave;
    const reason =
      leave === "forbidden"
        ? "testlet_time_leave_forbidden"
        : leave === "confirm"
          ? "testlet_time_leave_confirmation_required"
          : null;
    if (reason && !reasons.includes(reason)) {
      reasons.push(reason);
    }
  };
  const isUnitInaccessible = (unit: SourcePackageUnitEntry): boolean =>
    executionMode.forceNaviRestrictions &&
    (isUnitLeaveLocked(booklet, testRun, unit.unitKey) ||
      Boolean(findClosedTimedTestlet(booklet, testRun, unit)));
  let previousUnitIndex = -1;
  for (let index = currentIndex - 1; index >= 0; index -= 1) {
    if (!isUnitInaccessible(units[index])) {
      previousUnitIndex = index;
      break;
    }
  }
  let nextUnitIndex = -1;
  for (
    let index = Math.max(currentIndex + 1, 0);
    index < units.length;
    index += 1
  ) {
    if (!isUnitInaccessible(units[index])) {
      nextUnitIndex = index;
      break;
    }
  }
  const previousUnitKey =
    previousUnitIndex >= 0 ? units[previousUnitIndex]?.unitKey ?? null : null;
  const nextUnitKey =
    nextUnitIndex >= 0 ? units[nextUnitIndex]?.unitKey ?? null : null;
  addTimerAdvisory(backwardAdvisoryReasons, previousUnitKey);
  addTimerAdvisory(forwardAdvisoryReasons, nextUnitKey);
  const nextTestletGate = testRun.monitorNavigationUnlocked
    ? null
    : participantCurrentTestletCodeGate(booklet, testRun) ?? findTestletCodeGate({
        booklet,
        testRun,
        firstUnitIndex:
          (booklet?.unitEntries.findIndex(
            unit => unit.unitKey === testRun.currentUnitKey
          ) ?? -1) + 1,
        lastUnitIndex:
          booklet?.unitEntries.findIndex(
            unit => unit.unitKey === nextUnitKey
          ) ?? -1
      });
  if (nextTestletGate) {
    forwardDeniedReasons.push("testlet_code_required");
  }
  if (
    executionMode.forceTimeRestrictions &&
    isLeavingForbiddenTimedTestlet(booklet, testRun, nextUnitKey) &&
    !forwardDeniedReasons.includes("testlet_time_leave_forbidden")
  ) {
    forwardDeniedReasons.push("testlet_time_leave_forbidden");
  }
  if (
    executionMode.forceTimeRestrictions &&
    isLeavingForbiddenTimedTestlet(booklet, testRun, previousUnitKey) &&
    !backwardDeniedReasons.includes("testlet_time_leave_forbidden")
  ) {
    backwardDeniedReasons.push("testlet_time_leave_forbidden");
  }
  const remainingTestletGate = testRun.monitorNavigationUnlocked
    ? null
    : findTestletCodeGate({
        booklet,
        testRun,
        firstUnitIndex:
          (booklet?.unitEntries.findIndex(
            unit => unit.unitKey === testRun.currentUnitKey
          ) ?? -1) + 1,
        lastUnitIndex: (booklet?.unitEntries.length ?? 0) - 1
      });
  const isLastUnit = currentIndex >= 0 && currentIndex === units.length - 1;
  const canComplete =
    currentIndex >= 0 &&
    testRun.status !== "completed" &&
    forwardDeniedReasons.length === 0 &&
    remainingTestletGate == null &&
    (!executionMode.forceTimeRestrictions ||
      !isLeavingForbiddenTimedTestlet(booklet, testRun, null));
  if (canComplete) {
    addTimerAdvisory(forwardAdvisoryReasons, null);
  }
  const canPlayerEnd =
    canComplete &&
    isBookletPlayerEndAllowed(policy.navigation.playerEnd, isLastUnit);

  return {
    previousUnitKey,
    nextUnitKey,
    canGoPrevious:
      testRun.status === "running" &&
      previousUnitKey != null &&
      backwardDeniedReasons.length === 0,
    canGoNext:
      testRun.status === "running" &&
      nextUnitKey != null &&
      forwardDeniedReasons.length === 0,
    canComplete,
    canPlayerEnd,
    backwardDeniedReasons,
    forwardDeniedReasons,
    backwardAdvisoryReasons,
    forwardAdvisoryReasons,
    nextTestletGate
  };
};

const requireBookletNavigationAllowed = (input: {
  contentRelease: ContentRelease;
  testRun: TestRun;
  targetUnitKey: string | null;
  confirmTestletTimeLeave?: boolean;
  confirmTestletLeaveLock?: boolean;
}): void => {
  const currentUnitKey = input.testRun.currentUnitKey;
  if (!input.targetUnitKey || currentUnitKey === input.targetUnitKey) {
    return;
  }
  const booklet = input.contentRelease.runtimeSnapshot.bookletEntries.find(
    candidate => candidate.bookletKey === input.testRun.bookletKey
  );
  const executionMode = resolveParticipantExecutionMode(
    input.testRun.executionMode
  );
  const units = booklet?.unitEntries ?? [];
  const currentIndex = currentUnitKey
    ? units.findIndex(unit => unit.unitKey === currentUnitKey)
    : -1;
  const targetIndex = units.findIndex(unit => unit.unitKey === input.targetUnitKey);
  if ((currentUnitKey && currentIndex < 0) || targetIndex < 0) {
    return;
  }
  const navigation = resolveBookletNavigationState(
    input.contentRelease,
    input.testRun
  );
  const direction = targetIndex > currentIndex ? "forward" : "backward";
  const deniedReasons =
    direction === "forward"
      ? navigation.forwardDeniedReasons
      : navigation.backwardDeniedReasons;
  const targetIsVisible = resolveVisibleBookletUnits(
    booklet,
    input.testRun
  ).some(unit => unit.unitKey === input.targetUnitKey);
  if (!targetIsVisible) {
    deniedReasons.push("adaptive_unit_hidden");
  }
  const directTestletGate =
    direction === "forward"
      ? findTestletCodeGate({
          booklet,
          testRun: input.testRun,
          firstUnitIndex: currentIndex + 1,
          lastUnitIndex: targetIndex
        })
      : null;
  if (
    directTestletGate &&
    !deniedReasons.includes("testlet_code_required")
  ) {
    deniedReasons.push("testlet_code_required");
  }
  if (!executionMode.forceNaviRestrictions) {
    if (deniedReasons.length > 0) {
      throw new FirstSliceError(
        409,
        "booklet_navigation_denied",
        `Unit '${input.targetUnitKey}' is not part of the active booklet route.`,
        {
          currentUnitKey,
          targetUnitKey: input.targetUnitKey,
          direction,
          deniedReasons,
          ...(directTestletGate ? { testletGate: directTestletGate } : {})
        }
      );
    }
    return;
  }
  const closedTimedTestlet = findClosedTimedTestlet(
    booklet,
    input.testRun,
    units[targetIndex]
  );
  if (
    closedTimedTestlet &&
    !deniedReasons.includes("testlet_time_closed")
  ) {
    deniedReasons.push("testlet_time_closed");
  }
  if (
    isUnitLeaveLocked(booklet, input.testRun, input.targetUnitKey) &&
    !deniedReasons.includes("testlet_leave_locked")
  ) {
    deniedReasons.push("testlet_leave_locked");
  }
  if (
    isLeavingForbiddenTimedTestlet(
      booklet,
      input.testRun,
      input.targetUnitKey
    ) &&
    !deniedReasons.includes("testlet_time_leave_forbidden")
  ) {
    deniedReasons.push("testlet_time_leave_forbidden");
  }
  const leavingTimedTestlet = resolveLeavingTimedTestlet(
    booklet,
    input.testRun,
    input.targetUnitKey
  );
  if (
    leavingTimedTestlet?.restrictions?.timeMax?.leave === "confirm" &&
    !input.confirmTestletTimeLeave &&
    !deniedReasons.includes("testlet_time_leave_confirmation_required")
  ) {
    deniedReasons.push("testlet_time_leave_confirmation_required");
  }
  const leavingLock = resolveCurrentLeaveLock(
    booklet,
    input.testRun,
    input.targetUnitKey
  );
  if (
    leavingLock?.confirm &&
    !input.confirmTestletLeaveLock &&
    deniedReasons.length === 0 &&
    !deniedReasons.includes("testlet_leave_confirmation_required")
  ) {
    deniedReasons.push("testlet_leave_confirmation_required");
  }
  if (deniedReasons.length > 0) {
    throw new FirstSliceError(
      409,
      "booklet_navigation_denied",
      `Unit '${currentUnitKey}' cannot be left ${direction} because the booklet completion policy is not satisfied.`,
      {
        currentUnitKey,
        targetUnitKey: input.targetUnitKey,
        direction,
        deniedReasons,
        ...(directTestletGate ? { testletGate: directTestletGate } : {})
      }
    );
  }
};

const resolveRuntimeUnit = (
  contentRelease: ContentRelease,
  bookletKey: string,
  unitKey: string | null
): {
  unitKey: string | null;
  displayLabel: string | null;
  description?: string | null;
  content?: string | null;
  player?: NonNullable<ContentReleaseRuntimeSnapshot["playerEntries"]>[number] | null;
  unitDefinition?: string | null;
  unitDefinitionType?: string | null;
  testletPath: string[];
} => {
  if (!unitKey) {
    return {
      unitKey: null,
      displayLabel: null,
      description: null,
      content: null,
      player: null,
      unitDefinition: null,
      unitDefinitionType: null,
      testletPath: []
    };
  }

  const bookletEntry =
    contentRelease.runtimeSnapshot.bookletEntries.find(
      candidate => candidate.bookletKey === bookletKey
    ) ?? contentRelease.runtimeSnapshot.bookletEntries[0];

  const unitEntry =
    bookletEntry?.unitEntries.find(candidate => candidate.unitKey === unitKey) ?? null;

  return {
    unitKey,
    displayLabel: unitEntry?.displayLabel ?? toDisplayLabel("Unit", unitKey),
    description: unitEntry?.description ?? null,
    content: unitEntry?.content ?? null,
    player:
      contentRelease.runtimeSnapshot.playerEntries?.find(
        player => player.playerKey === unitEntry?.playerKey
      ) ?? null,
    unitDefinition: unitEntry?.unitDefinition ?? null,
    unitDefinitionType: unitEntry?.unitDefinitionType ?? null,
    testletPath: unitEntry?.testletPath ?? []
  };
};

const resolveRuntimeBookletAssets = (
  contentRelease: ContentRelease,
  bookletKey: string
): NonNullable<ParticipantCurrentRunState["bookletAssets"]> => {
  const bookletEntry =
    contentRelease.runtimeSnapshot.bookletEntries.find(
      candidate => candidate.bookletKey === bookletKey
    ) ?? contentRelease.runtimeSnapshot.bookletEntries[0];
  const units = (bookletEntry?.unitEntries ?? []).flatMap(unitEntry => {
    const unitDefinition = unitEntry.unitDefinition;
    const playerKey = unitEntry.playerKey?.trim();
    if (!unitDefinition?.trim() || !playerKey) {
      return [];
    }
    return [
      {
        unitKey: unitEntry.unitKey,
        playerKey,
        unitDefinition,
        unitDefinitionType:
          unitEntry.unitDefinitionType?.trim() || playerKey
      }
    ];
  });
  const playerKeys = new Set(units.map(unit => unit.playerKey));
  const players = (contentRelease.runtimeSnapshot.playerEntries ?? []).filter(
    player => playerKeys.has(player.playerKey)
  );
  return { units, players };
};

const resolveRuntimeBookletUnits = (
  contentRelease: ContentRelease,
  bookletKey: string,
  testRun: TestRun
): Array<{
  unitKey: string;
  displayLabel: string;
  shortLabel?: string;
  description?: string;
  content?: string;
  testletPath: string[];
  isLocked: boolean;
}> => {
  const bookletEntry =
    contentRelease.runtimeSnapshot.bookletEntries.find(
      candidate => candidate.bookletKey === bookletKey
    ) ?? contentRelease.runtimeSnapshot.bookletEntries[0];
  const { forceNaviRestrictions } = resolveParticipantExecutionMode(testRun.executionMode);

  return (
    resolveVisibleBookletUnits(bookletEntry, testRun).map(unitEntry => ({
      unitKey: unitEntry.unitKey,
      displayLabel: unitEntry.displayLabel,
      ...(unitEntry.shortLabel ? { shortLabel: unitEntry.shortLabel } : {}),
      testletPath: unitEntry.testletPath ?? [],
      isLocked: isUnitLeaveLocked(bookletEntry, testRun, unitEntry.unitKey) ||
        (forceNaviRestrictions && Boolean(findClosedTimedTestlet(bookletEntry, testRun, unitEntry))),
      ...(unitEntry.description ? { description: unitEntry.description } : {}),
      ...(unitEntry.content ? { content: unitEntry.content } : {})
    })) ?? []
  );
};

const sortWorkspaceContentReleases = (
  releases: ContentRelease[]
): ContentRelease[] =>
  [...releases].sort((left, right) => {
    const rank = (release: ContentRelease): number => {
      if (release.status === "active") {
        return 0;
      }
      if (release.status === "staged") {
        return 1;
      }
      return 2;
    };

    const rankDelta = rank(left) - rank(right);
    if (rankDelta !== 0) {
      return rankDelta;
    }

    const leftTimestamp = left.activatedAt ?? left.createdAt;
    const rightTimestamp = right.activatedAt ?? right.createdAt;
    return rightTimestamp.localeCompare(leftTimestamp);
  });

const toContentReleaseSummary = (
  contentRelease: ContentRelease
): ContentReleaseSummary => {
  const { runtimeSnapshot, ...metadata } = contentRelease;
  return {
    ...metadata,
    bookletCount: runtimeSnapshot.bookletEntries.length,
    unitCount: runtimeSnapshot.bookletEntries.reduce(
      (sum, booklet) => sum + booklet.unitEntries.length,
      0
    )
  };
};

// Lists expose identity/status and download readiness, not a duplicate of
// potentially multi-megabyte documents or inline media definitions. Do not
// mutate repository objects: detail/download and import keep the exact bytes.
const toSourcePackageListSummary = (
  sourcePackage: SourcePackage | null
): SourcePackage | null => sourcePackage ? {
  ...sourcePackage,
  contentStructure: null,
  sourceDocument: null
} : null;

const buildWorkspaceContentReleaseListItems = (input: {
  contentReleases: ContentRelease[];
  importJobs: ImportJob[];
  sourcePackages: SourcePackage[];
  participantSessions: ParticipantSession[];
  testRuns: TestRun[];
}): WorkspaceContentReleaseListItem[] =>
  sortWorkspaceContentReleases(input.contentReleases).map<WorkspaceContentReleaseListItem>(
    contentRelease => {
      const importJob =
        input.importJobs.find(
          candidate => candidate.importJobId === contentRelease.importJobId
        ) ?? null;
      const sourcePackage =
        importJob
          ? input.sourcePackages.find(
              candidate => candidate.sourcePackageId === importJob.sourcePackageId
            ) ?? null
          : null;

      return {
        contentRelease: toContentReleaseSummary(contentRelease),
        importJob,
        sourcePackage: toSourcePackageListSummary(sourcePackage),
        participantSessionCount: input.participantSessions.filter(
          participantSession =>
            participantSession.contentReleaseId === contentRelease.contentReleaseId
        ).length,
        openTestRunCount: input.testRuns.filter(
          testRun =>
            testRun.contentReleaseId === contentRelease.contentReleaseId &&
            testRun.status !== "completed"
        ).length
      };
    }
  );

const getLatestTestRunByParticipantSessionId = (
  testRuns: TestRun[]
): Map<string, TestRun> => {
  const latestBySessionId = new Map<string, TestRun>();
  for (const testRun of testRuns) {
    const currentLatest = latestBySessionId.get(testRun.participantSessionId);
    if (!currentLatest || testRun.updatedAt.localeCompare(currentLatest.updatedAt) > 0) {
      latestBySessionId.set(testRun.participantSessionId, normalizeTestRun(testRun));
    }
  }
  return latestBySessionId;
};

const projectStudyMonitorResponseRuns = async (
  repository: FirstSliceRepository,
  workspace: Workspace,
  sessions: ParticipantSession[],
  testRuns: Iterable<TestRun>,
  contentReleases: ContentRelease[]
): Promise<Map<string, WorkspaceResponseRun>> => {
  const sessionsById = new Map(sessions.map(person => [person.participantSessionId, person]));
  const responseRuns = new Map<string, WorkspaceResponseRun>();
  for (const run of testRuns) {
    const person = sessionsById.get(run.participantSessionId);
    if (person) {
      responseRuns.set(run.testRunId, { run, person, responses: new Map(Object.entries(run.unitResponses)) });
    }
  }

  const releasesById = new Map(contentReleases.map(release => [release.contentReleaseId, release]));
  const bookletsByKey = new Map<string, ContentReleaseBookletEntry>();
  for (const release of contentReleases) {
    for (const booklet of release.runtimeSnapshot.bookletEntries) {
      if (!bookletsByKey.has(booklet.bookletKey)) bookletsByKey.set(booklet.bookletKey, booklet);
    }
  }
  await mergeNativeUnitResponses(repository, workspace, responseRuns, run =>
    releasesById.get(run.contentReleaseId)?.runtimeSnapshot.bookletEntries.find(booklet =>
      booklet.bookletKey === run.bookletKey) ?? bookletsByKey.get(run.bookletKey)
  );
  return responseRuns;
};

const scopeStudyMonitorDataToMonitorableModes = (input: {
  participantSessions: ParticipantSession[];
  participantRosterEntries: ParticipantRosterEntry[];
  testRuns: TestRun[];
  reviews: WorkspaceReview[];
}): {
  participantSessions: ParticipantSession[];
  participantRosterEntries: ParticipantRosterEntry[];
  testRuns: TestRun[];
  reviews: WorkspaceReview[];
} => {
  const rosterEntriesByLoginKey = new Map(
    input.participantRosterEntries.map(rosterEntry => [
      rosterEntry.loginKey,
      rosterEntry
    ])
  );
  const modeByParticipantSessionId = new Map<
    string,
    ParticipantExecutionMode
  >();
  for (const testRun of input.testRuns) {
    if (testRun.executionMode) {
      modeByParticipantSessionId.set(
        testRun.participantSessionId,
        testRun.executionMode
      );
    }
  }
  const participantSessions = input.participantSessions.filter(
    participantSession =>
      resolveParticipantExecutionMode(
        participantSession.executionMode ??
          modeByParticipantSessionId.get(
            participantSession.participantSessionId
          ) ??
          rosterEntriesByLoginKey.get(participantSession.loginKey)?.executionMode
      ).monitorable
  );
  const participantSessionsById = new Map(
    participantSessions.map(participantSession => [
      participantSession.participantSessionId,
      participantSession
    ])
  );
  const monitorableParticipantSessionIds = new Set(
    participantSessionsById.keys()
  );
  const testRuns = input.testRuns.filter(testRun => {
    const participantSession = participantSessionsById.get(
      testRun.participantSessionId
    );
    return (
      monitorableParticipantSessionIds.has(testRun.participantSessionId) &&
      resolveParticipantExecutionMode(
        testRun.executionMode ??
          participantSession?.executionMode ??
          (participantSession
            ? rosterEntriesByLoginKey.get(participantSession.loginKey)?.executionMode
            : undefined)
      ).monitorable
    );
  });
  const monitorableTestRunIds = new Set(
    testRuns.map(testRun => testRun.testRunId)
  );

  return {
    participantSessions,
    participantRosterEntries: input.participantRosterEntries.filter(
      rosterEntry =>
        resolveParticipantExecutionMode(rosterEntry.executionMode).monitorable
    ),
    testRuns,
    reviews: input.reviews
      .map(normalizeWorkspaceReview)
      .filter(review => monitorableTestRunIds.has(review.testRunId))
  };
};

const buildStudyMonitorUnitProgress = (input: {
  participantSessions: ParticipantSession[];
  participantRosterEntries?: ParticipantRosterEntry[];
  testRuns: TestRun[];
  contentReleases: ContentRelease[];
  /** Booklet detail passes scoped Runs; retain that scope for roster-only Units. */
  bookletKey?: string;
}): WorkspaceStudyMonitorUnitProgress[] => {
  const contentReleasesById = new Map(
    input.contentReleases.map(contentRelease => [
      contentRelease.contentReleaseId,
      contentRelease
    ])
  );
  const sessionsById = new Map(
    input.participantSessions.map(participantSession => [
      participantSession.participantSessionId,
      participantSession
    ])
  );
  const progressByUnitKey = new Map<string, WorkspaceStudyMonitorUnitProgress>();

  const ensureProgress = (
    unitKey: string,
    displayLabel: string
  ): WorkspaceStudyMonitorUnitProgress => {
    const existing = progressByUnitKey.get(unitKey);
    if (existing) {
      return existing;
    }

    const created: WorkspaceStudyMonitorUnitProgress = {
      unitKey,
      displayLabel,
      rosterExpectedCount: 0,
      expectedRunCount: 0,
      responseCount: 0,
      missingResponseCount: 0,
      unexpectedResponseCount: 0,
      completedRunCount: 0,
      latestActivityAt: null
    };
    progressByUnitKey.set(unitKey, created);
    return created;
  };

  const runLoginKeysByBookletKey = new Map<string, Set<string>>();
  for (const testRun of input.testRuns.map(normalizeTestRun)) {
    const participantSession = sessionsById.get(testRun.participantSessionId);
    const contentRelease = participantSession
      ? (participantSession.contentReleaseId === null ? undefined : contentReleasesById.get(participantSession.contentReleaseId))
      : null;
    const booklet = contentRelease?.runtimeSnapshot.bookletEntries.find(
      bookletEntry => bookletEntry.bookletKey === testRun.bookletKey
    );
    if (participantSession) {
      const runLoginKeys =
        runLoginKeysByBookletKey.get(testRun.bookletKey) ?? new Set<string>();
      runLoginKeys.add(participantSession.loginKey);
      runLoginKeysByBookletKey.set(testRun.bookletKey, runLoginKeys);
    }
    const responseUnitKeys = new Set(Object.keys(testRun.unitResponses));
    const expectedUnitKeys = new Set<string>();

    for (const unitEntry of resolveVisibleBookletUnits(booklet, testRun)) {
      expectedUnitKeys.add(unitEntry.unitKey);
      const progress = ensureProgress(unitEntry.unitKey, unitEntry.displayLabel);
      progress.expectedRunCount += 1;
      if (responseUnitKeys.has(unitEntry.unitKey)) {
        progress.responseCount += 1;
      } else {
        progress.missingResponseCount += 1;
      }
      if (testRun.status === "completed") {
        progress.completedRunCount += 1;
      }
      if (
        !progress.latestActivityAt ||
        testRun.updatedAt.localeCompare(progress.latestActivityAt) > 0
      ) {
        progress.latestActivityAt = testRun.updatedAt;
      }
    }

    for (const unitKey of responseUnitKeys) {
      if (expectedUnitKeys.has(unitKey)) {
        continue;
      }

      const progress = ensureProgress(unitKey, unitKey);
      progress.responseCount += 1;
      progress.unexpectedResponseCount += 1;
      if (testRun.status === "completed") {
        progress.completedRunCount += 1;
      }
      if (
        !progress.latestActivityAt ||
        testRun.updatedAt.localeCompare(progress.latestActivityAt) > 0
      ) {
        progress.latestActivityAt = testRun.updatedAt;
      }
    }
  }
  for (const rosterEntry of input.participantRosterEntries ?? []) {
    for (const bookletKey of getParticipantRosterBookletKeys(rosterEntry)) {
      if (input.bookletKey !== undefined && bookletKey !== input.bookletKey) continue;
      if (runLoginKeysByBookletKey.get(bookletKey)?.has(rosterEntry.loginKey)) {
        continue;
      }
      const booklet = input.contentReleases
        .flatMap(contentRelease => contentRelease.runtimeSnapshot.bookletEntries)
        .find(bookletEntry => bookletEntry.bookletKey === bookletKey);
      if (!booklet) {
        continue;
      }
      for (const unitEntry of booklet.unitEntries) {
        const progress = ensureProgress(unitEntry.unitKey, unitEntry.displayLabel);
        progress.rosterExpectedCount += 1;
        progress.expectedRunCount += 1;
        progress.missingResponseCount += 1;
        if (
          !progress.latestActivityAt ||
          rosterEntry.importedAt.localeCompare(progress.latestActivityAt) > 0
        ) {
          progress.latestActivityAt = rosterEntry.importedAt;
        }
      }
    }
  }

  return Array.from(progressByUnitKey.values()).sort((left, right) =>
    left.unitKey.localeCompare(right.unitKey)
  );
};

const buildStudyMonitorBookletProgress = (input: {
  participantSessions: ParticipantSession[];
  participantRosterEntries: ParticipantRosterEntry[];
  testRuns: TestRun[];
  contentReleases: ContentRelease[];
  reviews: WorkspaceReview[];
}): WorkspaceStudyMonitorBookletProgress[] => {
  type MutableBookletProgress = WorkspaceStudyMonitorBookletProgress & {
    participantSessionIds: Set<string>;
  };
  const contentReleasesById = new Map(
    input.contentReleases.map(contentRelease => [
      contentRelease.contentReleaseId,
      contentRelease
    ])
  );
  const sessionsById = new Map(
    input.participantSessions.map(participantSession => [
      participantSession.participantSessionId,
      participantSession
    ])
  );
  const reviewsByTestRunId = new Map<string, number>();
  for (const review of input.reviews) {
    reviewsByTestRunId.set(
      review.testRunId,
      (reviewsByTestRunId.get(review.testRunId) ?? 0) + 1
    );
  }
  const progressByBookletKey = new Map<string, MutableBookletProgress>();

  const findBooklet = (
    bookletKey: string,
    preferredContentRelease?: ContentRelease
  ): ContentReleaseRuntimeSnapshot["bookletEntries"][number] | undefined =>
    preferredContentRelease?.runtimeSnapshot.bookletEntries.find(
      bookletEntry => bookletEntry.bookletKey === bookletKey
    ) ??
    input.contentReleases
      .flatMap(contentRelease => contentRelease.runtimeSnapshot.bookletEntries)
      .find(bookletEntry => bookletEntry.bookletKey === bookletKey);

  const findBookletDisplayLabel = (
    bookletKey: string,
    preferredContentRelease?: ContentRelease
  ): string => {
    const booklet = findBooklet(bookletKey, preferredContentRelease);
    return booklet?.displayLabel ?? bookletKey;
  };

  const ensureProgress = (
    bookletKey: string,
    contentRelease?: ContentRelease
  ): MutableBookletProgress => {
    const booklet = findBooklet(bookletKey, contentRelease);
    const existing = progressByBookletKey.get(bookletKey);
    if (existing) {
      if (existing.unitCount === 0 && booklet) {
        existing.unitCount = booklet.unitEntries.length;
      }
      if (existing.displayLabel === bookletKey && booklet?.displayLabel) {
        existing.displayLabel = booklet.displayLabel;
      }
      return existing;
    }

    const created: MutableBookletProgress = {
      bookletKey,
      displayLabel: booklet?.displayLabel ?? findBookletDisplayLabel(bookletKey),
      expectedParticipantCount: 0,
      rosterEntryCount: 0,
      participantSessionCount: 0,
      participantSessionIds: new Set<string>(),
      testRunCount: 0,
      notStartedCount: 0,
      createdCount: 0,
      runningCount: 0,
      pausedCount: 0,
      completedCount: 0,
      responseCount: 0,
      reviewCount: 0,
      unitCount: booklet?.unitEntries.length ?? 0,
      latestActivityAt: null
    };
    progressByBookletKey.set(bookletKey, created);
    return created;
  };

  const sessionLoginKeysByBookletKey = new Map<string, Set<string>>();
  for (const testRun of input.testRuns.map(normalizeTestRun)) {
    const participantSession = sessionsById.get(testRun.participantSessionId);
    const contentRelease =
      contentReleasesById.get(testRun.contentReleaseId) ??
      (participantSession
        ? (participantSession.contentReleaseId === null ? undefined : contentReleasesById.get(participantSession.contentReleaseId))
        : undefined);
    const progress = ensureProgress(testRun.bookletKey, contentRelease);
    const previousParticipantSessionCount = progress.participantSessionIds.size;
    progress.participantSessionIds.add(testRun.participantSessionId);
    progress.participantSessionCount = progress.participantSessionIds.size;
    if (progress.participantSessionCount > previousParticipantSessionCount) {
      progress.expectedParticipantCount += 1;
    }
    if (participantSession) {
      const sessionLoginKeys =
        sessionLoginKeysByBookletKey.get(testRun.bookletKey) ?? new Set<string>();
      sessionLoginKeys.add(participantSession.loginKey);
      sessionLoginKeysByBookletKey.set(testRun.bookletKey, sessionLoginKeys);
    }
    progress.testRunCount += 1;
    progress.responseCount += Object.keys(testRun.unitResponses).length;
    progress.reviewCount += reviewsByTestRunId.get(testRun.testRunId) ?? 0;
    if (testRun.status === "created") {
      progress.createdCount += 1;
    } else if (testRun.status === "running") {
      progress.runningCount += 1;
    } else if (testRun.status === "paused") {
      progress.pausedCount += 1;
    } else if (testRun.status === "completed") {
      progress.completedCount += 1;
    }
    if (
      !progress.latestActivityAt ||
      testRun.updatedAt.localeCompare(progress.latestActivityAt) > 0
    ) {
      progress.latestActivityAt = testRun.updatedAt;
    }
  }
  for (const rosterEntry of input.participantRosterEntries) {
    for (const bookletKey of getParticipantRosterBookletKeys(rosterEntry)) {
      const progress = ensureProgress(bookletKey);
      progress.rosterEntryCount += 1;
      const sessionLoginKeys =
        sessionLoginKeysByBookletKey.get(bookletKey) ?? new Set<string>();
      if (!sessionLoginKeys.has(rosterEntry.loginKey)) {
        progress.expectedParticipantCount += 1;
        progress.notStartedCount += 1;
      }
      if (
        !progress.latestActivityAt ||
        rosterEntry.importedAt.localeCompare(progress.latestActivityAt) > 0
      ) {
        progress.latestActivityAt = rosterEntry.importedAt;
      }
    }
  }

  return Array.from(progressByBookletKey.values())
    .map(({ participantSessionIds: _participantSessionIds, ...progress }) => progress)
    .sort((left, right) => left.bookletKey.localeCompare(right.bookletKey));
};

const studyMonitorAttentionSubjectRank: Record<
  WorkspaceStudyMonitorAttentionItem["subjectType"],
  number
> = {
  unit: 0,
  group: 1,
  booklet: 2
};

const buildStudyMonitorAttentionItems = (input: {
  groups: WorkspaceStudyMonitorSummary["groups"];
  bookletProgress: WorkspaceStudyMonitorBookletProgress[];
  unitProgress: WorkspaceStudyMonitorUnitProgress[];
}): WorkspaceStudyMonitorAttentionItem[] => {
  const items: WorkspaceStudyMonitorAttentionItem[] = [];

  for (const unit of input.unitProgress) {
    const score =
      unit.missingResponseCount * 100 + unit.unexpectedResponseCount * 50;
    if (score <= 0) {
      continue;
    }
    items.push({
      subjectType: "unit",
      key: unit.unitKey,
      label: unit.displayLabel,
      score,
      missingResponseCount: unit.missingResponseCount,
      unexpectedResponseCount: unit.unexpectedResponseCount,
      notStartedCount: 0,
      runningCount: 0,
      pausedCount: 0,
      responseCount: unit.responseCount,
      reviewCount: 0,
      latestActivityAt: unit.latestActivityAt
    });
  }

  for (const group of input.groups) {
    const score =
      group.notStartedCount * 30 +
      group.pausedCount * 20 +
      group.runningCount * 10;
    if (score <= 0) {
      continue;
    }
    items.push({
      subjectType: "group",
      key: group.groupKey,
      label: group.groupLabel,
      score,
      missingResponseCount: 0,
      unexpectedResponseCount: 0,
      notStartedCount: group.notStartedCount,
      runningCount: group.runningCount,
      pausedCount: group.pausedCount,
      responseCount: group.responseCount,
      reviewCount: group.reviewCount,
      latestActivityAt: group.latestActivityAt
    });
  }

  for (const booklet of input.bookletProgress) {
    const score =
      booklet.notStartedCount * 25 +
      booklet.pausedCount * 20 +
      booklet.runningCount * 10;
    if (score <= 0) {
      continue;
    }
    items.push({
      subjectType: "booklet",
      key: booklet.bookletKey,
      label: booklet.displayLabel,
      score,
      missingResponseCount: 0,
      unexpectedResponseCount: 0,
      notStartedCount: booklet.notStartedCount,
      runningCount: booklet.runningCount,
      pausedCount: booklet.pausedCount,
      responseCount: booklet.responseCount,
      reviewCount: booklet.reviewCount,
      latestActivityAt: booklet.latestActivityAt
    });
  }

  return items
    .sort(
      (left, right) =>
        right.score - left.score ||
        (right.latestActivityAt ?? "").localeCompare(left.latestActivityAt ?? "") ||
        studyMonitorAttentionSubjectRank[left.subjectType] -
          studyMonitorAttentionSubjectRank[right.subjectType] ||
        left.label.localeCompare(right.label) ||
        left.key.localeCompare(right.key)
    )
    .slice(0, 8);
};

const buildStudyMonitorSummary = (input: {
  tenantKey: string;
  workspaceKey: string;
  generatedAt: string;
  participantSessions: ParticipantSession[];
  participantRosterEntries: ParticipantRosterEntry[];
  testRuns: TestRun[];
  contentReleases: ContentRelease[];
  reviews: WorkspaceReview[];
}): WorkspaceStudyMonitorSummary => {
  const latestRunsBySessionId = getLatestTestRunByParticipantSessionId(input.testRuns);
  const testRunsBySessionId = new Map<string, TestRun[]>();
  const groupLabels = buildParticipantGroupLabels(
    input.participantRosterEntries
  );
  for (const testRun of input.testRuns) {
    const sessionRuns = testRunsBySessionId.get(testRun.participantSessionId) ?? [];
    sessionRuns.push(normalizeTestRun(testRun));
    testRunsBySessionId.set(testRun.participantSessionId, sessionRuns);
  }

  const groupsByKey = new Map<string, WorkspaceStudyMonitorSummary["groups"][number]>();
  for (const participantSession of input.participantSessions) {
    const groupKey = participantSession.groupKey || "unknown-group";
    const latestRun = latestRunsBySessionId.get(
      participantSession.participantSessionId
    );
    const sessionRuns =
      testRunsBySessionId.get(participantSession.participantSessionId) ?? [];
    const group = groupsByKey.get(groupKey) ?? {
      groupKey,
      groupLabel: groupLabels.get(groupKey) ?? groupKey,
      expectedParticipantCount: 0,
      rosterEntryCount: 0,
      participantSessionCount: 0,
      testRunCount: 0,
      notStartedCount: 0,
      runningCount: 0,
      pausedCount: 0,
      completedCount: 0,
      responseCount: 0,
      reviewCount: 0,
      latestActivityAt: null
    };

    group.expectedParticipantCount += 1;
    group.participantSessionCount += 1;
    group.testRunCount += sessionRuns.length;
    group.responseCount += sessionRuns.reduce(
      (total, testRun) => total + Object.keys(testRun.unitResponses).length,
      0
    );
    const sessionTestRunIds = new Set(
      sessionRuns.map(testRun => testRun.testRunId)
    );
    group.reviewCount += input.reviews.filter(review =>
      sessionTestRunIds.has(review.testRunId)
    ).length;
    if (!latestRun) {
      group.notStartedCount += 1;
    } else if (latestRun.status === "running") {
      group.runningCount += 1;
    } else if (latestRun.status === "paused") {
      group.pausedCount += 1;
    } else if (latestRun.status === "completed") {
      group.completedCount += 1;
    } else {
      group.notStartedCount += 1;
    }

    const latestSessionActivity =
      sessionRuns.map(testRun => testRun.updatedAt).sort().at(-1) ??
      participantSession.createdAt;
    if (
      !group.latestActivityAt ||
      latestSessionActivity.localeCompare(group.latestActivityAt) > 0
    ) {
      group.latestActivityAt = latestSessionActivity;
    }
    groupsByKey.set(groupKey, group);
  }
  const sessionLoginKeys = new Set(
    input.participantSessions.map(participantSession => participantSession.loginKey)
  );
  const sessionsByLoginKey = new Map<string, ParticipantSession[]>();
  for (const participantSession of input.participantSessions) {
    const sessions = sessionsByLoginKey.get(participantSession.loginKey) ?? [];
    sessions.push(participantSession);
    sessionsByLoginKey.set(participantSession.loginKey, sessions);
  }
  for (const rosterEntry of input.participantRosterEntries) {
    const groupKey = rosterEntry.groupKey || "unknown-group";
    const group = groupsByKey.get(groupKey) ?? {
      groupKey,
      groupLabel: groupLabels.get(groupKey) ?? groupKey,
      expectedParticipantCount: 0,
      rosterEntryCount: 0,
      participantSessionCount: 0,
      testRunCount: 0,
      notStartedCount: 0,
      runningCount: 0,
      pausedCount: 0,
      completedCount: 0,
      responseCount: 0,
      reviewCount: 0,
      latestActivityAt: null
    };

    group.rosterEntryCount += 1;
    group.groupLabel = groupLabels.get(groupKey) ?? groupKey;
    if (!sessionLoginKeys.has(rosterEntry.loginKey)) {
      group.expectedParticipantCount += 1;
      group.notStartedCount += 1;
    }
    if (
      !group.latestActivityAt ||
      rosterEntry.importedAt.localeCompare(group.latestActivityAt) > 0
    ) {
      group.latestActivityAt = rosterEntry.importedAt;
    }
    groupsByKey.set(groupKey, group);
  }

  const groups = Array.from(groupsByKey.values()).sort((left, right) =>
    left.groupKey.localeCompare(right.groupKey)
  );
  const notStartedParticipants = input.participantRosterEntries
    .filter(rosterEntry => {
      const sessions = sessionsByLoginKey.get(rosterEntry.loginKey) ?? [];
      return (
        sessions.length === 0 ||
        sessions.every(
          session => !latestRunsBySessionId.has(session.participantSessionId)
        )
      );
    })
    .sort(
      (left, right) =>
        left.groupKey.localeCompare(right.groupKey) ||
        (left.bookletKey ?? "").localeCompare(right.bookletKey ?? "") ||
        left.loginKey.localeCompare(right.loginKey)
    );

  const bookletProgress = buildStudyMonitorBookletProgress({
    participantSessions: input.participantSessions,
    participantRosterEntries: input.participantRosterEntries,
    testRuns: input.testRuns,
    contentReleases: input.contentReleases,
    reviews: input.reviews
  });
  const unitProgress = buildStudyMonitorUnitProgress({
    participantSessions: input.participantSessions,
    participantRosterEntries: input.participantRosterEntries,
    testRuns: input.testRuns,
    contentReleases: input.contentReleases
  });

  return {
    tenantKey: input.tenantKey,
    workspaceKey: input.workspaceKey,
    generatedAt: input.generatedAt,
    expectedParticipantCount: groups.reduce(
      (total, group) => total + group.expectedParticipantCount,
      0
    ),
    rosterEntryCount: input.participantRosterEntries.length,
    participantSessionCount: input.participantSessions.length,
    testRunCount: input.testRuns.length,
    notStartedCount: groups.reduce((total, group) => total + group.notStartedCount, 0),
    runningCount: groups.reduce((total, group) => total + group.runningCount, 0),
    pausedCount: groups.reduce((total, group) => total + group.pausedCount, 0),
    completedCount: groups.reduce((total, group) => total + group.completedCount, 0),
    responseCount: groups.reduce((total, group) => total + group.responseCount, 0),
    reviewCount: groups.reduce((total, group) => total + group.reviewCount, 0),
    notStartedParticipants,
    groups,
    bookletProgress,
    unitProgress,
    attentionItems: buildStudyMonitorAttentionItems({
      groups,
      bookletProgress,
      unitProgress
    })
  };
};

const buildStudyMonitorParticipantMatrix = (input: {
  tenantKey: string;
  workspaceKey: string;
  generatedAt: string;
  participantSessions: ParticipantSession[];
  participantRosterEntries: ParticipantRosterEntry[];
  latestRunsBySessionId: ReadonlyMap<string, TestRun>;
  contentReleases: ContentRelease[];
  reviews: WorkspaceReview[];
  responseRuns: ReadonlyMap<string, WorkspaceResponseRun>;
}): WorkspaceStudyMonitorParticipantMatrix => {
  const rosterEntriesByLoginKey = new Map(
    input.participantRosterEntries.map(rosterEntry => [
      rosterEntry.loginKey,
      rosterEntry
    ])
  );
  const contentReleasesById = new Map(
    input.contentReleases.map(contentRelease => [
      contentRelease.contentReleaseId,
      contentRelease
    ])
  );
  const reviewsByRunAndUnit = new Map<string, number>();
  for (const review of input.reviews) {
    const key = `${review.testRunId}\u0000${review.unitKey ?? ""}`;
    reviewsByRunAndUnit.set(key, (reviewsByRunAndUnit.get(key) ?? 0) + 1);
  }

  const findBooklet = (
    bookletKey: string | null | undefined,
    preferredContentRelease?: ContentRelease | null
  ): ContentReleaseRuntimeSnapshot["bookletEntries"][number] | null => {
    const normalizedBookletKey = bookletKey?.trim();
    if (!normalizedBookletKey) {
      return null;
    }

    return (
      preferredContentRelease?.runtimeSnapshot.bookletEntries.find(
        bookletEntry => bookletEntry.bookletKey === normalizedBookletKey
      ) ??
      input.contentReleases
        .flatMap(contentRelease => contentRelease.runtimeSnapshot.bookletEntries)
        .find(bookletEntry => bookletEntry.bookletKey === normalizedBookletKey) ??
      null
    );
  };

  const createRows = (inputRow: {
    loginKey: string;
    groupKey: string;
    groupLabel: string;
    displayName: string | null;
    rosterBookletKey: string | null;
    participantSession: ParticipantSession | null;
    testRun: TestRun | null;
    booklet: ContentReleaseRuntimeSnapshot["bookletEntries"][number] | null;
    latestActivityAt: string | null;
  }): WorkspaceStudyMonitorParticipantMatrix["rows"] => {
    const expectedUnits = inputRow.testRun
      ? resolveVisibleBookletUnits(inputRow.booklet ?? undefined, inputRow.testRun)
      : inputRow.booklet?.unitEntries ?? [];
    const responses = inputRow.testRun
      ? input.responseRuns.get(inputRow.testRun.testRunId)?.responses ??
        new Map(Object.entries(inputRow.testRun.unitResponses))
      : undefined;
    const unitEntries =
      expectedUnits.length > 0
        ? expectedUnits
        : Array.from(responses?.keys() ?? [], unitKey => ({
            unitKey,
            displayLabel: unitKey
          }));
    const expectedUnitKeys = new Set(expectedUnits.map(unit => unit.unitKey));
    const units =
      unitEntries.length > 0
        ? unitEntries
        : [
            {
              unitKey: "",
              displayLabel: ""
            }
          ];

    return units.map(unit => {
      const response = responses?.get(unit.unitKey) ?? null;
      const reviewCount = inputRow.testRun
        ? reviewsByRunAndUnit.get(`${inputRow.testRun.testRunId}\u0000${unit.unitKey}`) ??
          0
        : 0;

      return {
        tenantKey: input.tenantKey,
        workspaceKey: input.workspaceKey,
        loginKey: inputRow.loginKey,
        groupKey: inputRow.groupKey,
        groupLabel: inputRow.groupLabel,
        displayName: inputRow.displayName,
        rosterBookletKey: inputRow.rosterBookletKey,
        participantSessionId:
          inputRow.participantSession?.participantSessionId ?? null,
        participantSessionStatus:
          inputRow.participantSession?.status ?? "not_started",
        testRunId: inputRow.testRun?.testRunId ?? null,
        testRunStatus: inputRow.testRun?.status ?? "not_started",
        bookletKey:
          inputRow.testRun?.bookletKey ??
          inputRow.rosterBookletKey ??
          inputRow.booklet?.bookletKey ??
          null,
        unitKey: unit.unitKey,
        unitLabel: unit.displayLabel,
        expected:
          expectedUnitKeys.size === 0 ? inputRow.booklet == null : expectedUnitKeys.has(unit.unitKey),
        answered: response != null,
        responseLength: response?.length ?? 0,
        reviewCount,
        latestActivityAt: inputRow.latestActivityAt
      };
    });
  };

  const sessionRows = input.participantSessions.flatMap(participantSession => {
    const rosterEntry = rosterEntriesByLoginKey.get(participantSession.loginKey) ?? null;
    const latestRun =
      input.latestRunsBySessionId.get(participantSession.participantSessionId) ?? null;
    const contentRelease =
      (latestRun ? contentReleasesById.get(latestRun.contentReleaseId) : null) ??
      (participantSession.contentReleaseId === null ? undefined : contentReleasesById.get(participantSession.contentReleaseId)) ??
      null;
    const booklet = findBooklet(
      latestRun?.bookletKey ?? rosterEntry?.bookletKey,
      contentRelease
    );

    return createRows({
      loginKey: participantSession.loginKey,
      groupKey: participantSession.groupKey,
      groupLabel: resolveParticipantGroupLabel(
        rosterEntry,
        participantSession.groupKey
      ),
      displayName: rosterEntry?.displayName ?? null,
      rosterBookletKey: rosterEntry?.bookletKey ?? null,
      participantSession,
      testRun: latestRun,
      booklet,
      latestActivityAt: latestRun?.updatedAt ?? participantSession.createdAt
    });
  });
  const sessionLoginKeys = new Set(
    input.participantSessions.map(participantSession => participantSession.loginKey)
  );
  const rosterOnlyRows = input.participantRosterEntries
    .filter(rosterEntry => !sessionLoginKeys.has(rosterEntry.loginKey))
    .flatMap(rosterEntry => {
      const booklet = findBooklet(rosterEntry.bookletKey, null);
      return createRows({
        loginKey: rosterEntry.loginKey,
        groupKey: rosterEntry.groupKey,
        groupLabel: resolveParticipantGroupLabel(
          rosterEntry,
          rosterEntry.groupKey
        ),
        displayName: rosterEntry.displayName,
        rosterBookletKey: rosterEntry.bookletKey,
        participantSession: null,
        testRun: null,
        booklet,
        latestActivityAt: rosterEntry.importedAt
      });
    });

  const rows = [...sessionRows, ...rosterOnlyRows].sort(
    (left, right) =>
      left.groupKey.localeCompare(right.groupKey) ||
      left.loginKey.localeCompare(right.loginKey) ||
      (left.bookletKey ?? "").localeCompare(right.bookletKey ?? "") ||
      left.unitKey.localeCompare(right.unitKey)
  );

  return {
    tenantKey: input.tenantKey,
    workspaceKey: input.workspaceKey,
    generatedAt: input.generatedAt,
    rows
  };
};

const buildStudyMonitorParticipantDetail = async (
  repository: FirstSliceRepository,
  workspace: Workspace,
  input: {
    tenantKey: string;
    workspaceKey: string;
    loginKey: string;
    generatedAt: string;
    participantSessions: ParticipantSession[];
    participantRosterEntries: ParticipantRosterEntry[];
    testRuns: TestRun[];
    contentReleases: ContentRelease[];
    reviews: WorkspaceReview[];
  }
): Promise<WorkspaceStudyMonitorParticipantDetail> => {
  const loginKey = input.loginKey.trim();
  const rosterEntry =
    input.participantRosterEntries.find(entry => entry.loginKey === loginKey) ??
    null;
  const sessions = input.participantSessions
    .filter(participantSession => participantSession.loginKey === loginKey)
    .sort(
      (left, right) =>
        right.createdAt.localeCompare(left.createdAt) ||
        right.participantSessionId.localeCompare(left.participantSessionId)
    );
  const participantSessionIds = new Set(
    sessions.map(participantSession => participantSession.participantSessionId)
  );
  const testRuns = input.testRuns
    .map(normalizeTestRun)
    .filter(testRun => participantSessionIds.has(testRun.participantSessionId))
    .sort(
      (left, right) =>
        right.updatedAt.localeCompare(left.updatedAt) ||
        right.testRunId.localeCompare(left.testRunId)
    );
  const testRunIds = new Set(testRuns.map(testRun => testRun.testRunId));
  const reviews = input.reviews.filter(review => testRunIds.has(review.testRunId));
  const sessionsById = new Map(
    sessions.map(participantSession => [
      participantSession.participantSessionId,
      participantSession
    ])
  );
  const responseRuns = await projectStudyMonitorResponseRuns(
    repository, workspace, sessions, testRuns, input.contentReleases
  );
  const runDetails = testRuns.map(testRun => ({
    testRun,
    participantSession: sessionsById.get(testRun.participantSessionId) ?? null,
    responseCount: responseRuns.get(testRun.testRunId)?.responses.size ?? Object.keys(testRun.unitResponses).length,
    reviewCount: reviews.filter(review => review.testRunId === testRun.testRunId).length
  }));
  const matrix = buildStudyMonitorParticipantMatrix({
    tenantKey: input.tenantKey,
    workspaceKey: input.workspaceKey,
    generatedAt: input.generatedAt,
    participantSessions: sessions,
    participantRosterEntries: rosterEntry ? [rosterEntry] : [],
    latestRunsBySessionId: getLatestTestRunByParticipantSessionId(testRuns),
    responseRuns,
    contentReleases: input.contentReleases,
    reviews
  });
  const latestActivityAt =
    testRuns.map(testRun => testRun.updatedAt).sort().at(-1) ??
    sessions.map(participantSession => participantSession.createdAt).sort().at(-1) ??
    rosterEntry?.importedAt ??
    null;

  return {
    tenantKey: input.tenantKey,
    workspaceKey: input.workspaceKey,
    loginKey,
    groupKey: rosterEntry?.groupKey ?? sessions[0]?.groupKey ?? null,
    groupLabel:
      rosterEntry || sessions[0]
        ? resolveParticipantGroupLabel(
            rosterEntry,
            rosterEntry?.groupKey ?? sessions[0]?.groupKey ?? ""
          )
        : null,
    displayName: rosterEntry?.displayName ?? null,
    rosterBookletKey: rosterEntry?.bookletKey ?? null,
    generatedAt: input.generatedAt,
    rosterEntry: toPublicParticipantRosterEntry(rosterEntry),
    participantSessionCount: sessions.length,
    testRunCount: testRuns.length,
    responseCount: runDetails.reduce((total, run) => total + run.responseCount, 0),
    reviewCount: reviews.length,
    latestActivityAt,
    sessions,
    testRuns: runDetails,
    unitRows: matrix.rows
  };
};

const buildStudyMonitorGroupDetail = (input: {
  tenantKey: string;
  workspaceKey: string;
  groupKey: string;
  generatedAt: string;
  participantSessions: ParticipantSession[];
  participantRosterEntries: ParticipantRosterEntry[];
  testRuns: TestRun[];
  contentReleases: ContentRelease[];
  reviews: WorkspaceReview[];
}): WorkspaceStudyMonitorGroupDetail => {
  const groupRosterEntries = input.participantRosterEntries
    .filter(rosterEntry => rosterEntry.groupKey === input.groupKey)
    .sort((left, right) => left.loginKey.localeCompare(right.loginKey));
  const groupParticipantSessions = input.participantSessions
    .filter(participantSession => participantSession.groupKey === input.groupKey)
    .sort((left, right) => left.loginKey.localeCompare(right.loginKey));
  const groupRosterEntriesByLoginKey = new Map(
    groupRosterEntries.map(rosterEntry => [rosterEntry.loginKey, rosterEntry])
  );
  const groupParticipantSessionsById = new Map(
    groupParticipantSessions.map(participantSession => [
      participantSession.participantSessionId,
      participantSession
    ])
  );
  const groupParticipantSessionIds = new Set(
    groupParticipantSessions.map(
      participantSession => participantSession.participantSessionId
    )
  );
  const groupTestRuns = input.testRuns
    .filter(testRun => groupParticipantSessionIds.has(testRun.participantSessionId))
    .map(normalizeTestRun)
    .sort(
      (left, right) =>
        right.updatedAt.localeCompare(left.updatedAt) ||
        right.testRunId.localeCompare(left.testRunId)
    );
  const groupTestRunIds = new Set(groupTestRuns.map(testRun => testRun.testRunId));
  const groupReviews = input.reviews.filter(review =>
    groupTestRunIds.has(review.testRunId)
  );
  const latestRunsBySessionId =
    getLatestTestRunByParticipantSessionId(groupTestRuns);
  const testRunsBySessionId = new Map<string, TestRun[]>();
  for (const testRun of groupTestRuns) {
    const sessionRuns = testRunsBySessionId.get(testRun.participantSessionId) ?? [];
    sessionRuns.push(testRun);
    testRunsBySessionId.set(testRun.participantSessionId, sessionRuns);
  }

  const countResponses = (testRuns: TestRun[]): number =>
    testRuns.reduce(
      (total, testRun) => total + Object.keys(testRun.unitResponses).length,
      0
    );
  const countReviews = (testRunIds: Set<string>): number =>
    groupReviews.filter(review => testRunIds.has(review.testRunId)).length;
  const sessions = groupParticipantSessions.map(participantSession => {
    const sessionRuns =
      testRunsBySessionId.get(participantSession.participantSessionId) ?? [];
    const sessionTestRunIds = new Set(sessionRuns.map(testRun => testRun.testRunId));
    const latestActivityAt =
      sessionRuns.map(testRun => testRun.updatedAt).sort().at(-1) ??
      participantSession.createdAt;

    return {
      participantSession,
      participantRosterEntry: toPublicParticipantRosterEntry(
        groupRosterEntriesByLoginKey.get(participantSession.loginKey)
      ),
      latestTestRun:
        latestRunsBySessionId.get(participantSession.participantSessionId) ??
        null,
      testRunCount: sessionRuns.length,
      responseCount: countResponses(sessionRuns),
      reviewCount: countReviews(sessionTestRunIds),
      latestActivityAt
    };
  });
  const notStartedCount = sessions.filter(
    session =>
      !session.latestTestRun || session.latestTestRun.status === "created"
  ).length;
  const runningCount = sessions.filter(
    session => session.latestTestRun?.status === "running"
  ).length;
  const pausedCount = sessions.filter(
    session => session.latestTestRun?.status === "paused"
  ).length;
  const completedCount = sessions.filter(
    session => session.latestTestRun?.status === "completed"
  ).length;
  const sessionLoginKeys = new Set(
    groupParticipantSessions.map(participantSession => participantSession.loginKey)
  );
  const rosterOnlyCount = groupRosterEntries.filter(
    rosterEntry => !sessionLoginKeys.has(rosterEntry.loginKey)
  ).length;

  return {
    tenantKey: input.tenantKey,
    workspaceKey: input.workspaceKey,
    groupKey: input.groupKey,
    groupLabel: resolveParticipantGroupLabel(
      groupRosterEntries[0],
      input.groupKey
    ),
    generatedAt: input.generatedAt,
    expectedParticipantCount: groupParticipantSessions.length + rosterOnlyCount,
    rosterEntryCount: groupRosterEntries.length,
    participantSessionCount: groupParticipantSessions.length,
    testRunCount: groupTestRuns.length,
    notStartedCount: notStartedCount + rosterOnlyCount,
    runningCount,
    pausedCount,
    completedCount,
    responseCount: countResponses(groupTestRuns),
    reviewCount: groupReviews.length,
    rosterEntries: groupRosterEntries.map(entry => toPublicParticipantRosterEntry(entry)),
    sessions,
    testRuns: groupTestRuns.map(testRun => {
      const participantSession =
        groupParticipantSessionsById.get(testRun.participantSessionId) ?? null;

      return {
        testRun,
        participantSession,
        participantRosterEntry: toPublicParticipantRosterEntry(
          participantSession ? groupRosterEntriesByLoginKey.get(participantSession.loginKey) : null
        ),
        responseCount: Object.keys(testRun.unitResponses).length,
        reviewCount: groupReviews.filter(
          review => review.testRunId === testRun.testRunId
        ).length
      };
    }),
    unitProgress: buildStudyMonitorUnitProgress({
      participantSessions: groupParticipantSessions,
      participantRosterEntries: groupRosterEntries,
      testRuns: groupTestRuns,
      contentReleases: input.contentReleases
    })
  };
};

const buildStudyMonitorBookletDetail = (input: {
  tenantKey: string;
  workspaceKey: string;
  bookletKey: string;
  generatedAt: string;
  participantSessions: ParticipantSession[];
  participantRosterEntries: ParticipantRosterEntry[];
  testRuns: TestRun[];
  contentReleases: ContentRelease[];
  reviews: WorkspaceReview[];
}): WorkspaceStudyMonitorBookletDetail => {
  const bookletKey = input.bookletKey.trim();
  const participantSessionsById = new Map(
    input.participantSessions.map(participantSession => [
      participantSession.participantSessionId,
      participantSession
    ])
  );
  const contentReleasesById = new Map(
    input.contentReleases.map(contentRelease => [
      contentRelease.contentReleaseId,
      contentRelease
    ])
  );
  const bookletTestRuns = input.testRuns
    .map(normalizeTestRun)
    .filter(testRun => testRun.bookletKey === bookletKey)
    .sort(
      (left, right) =>
        right.updatedAt.localeCompare(left.updatedAt) ||
        right.testRunId.localeCompare(left.testRunId)
    );
  const participantSessionIds = new Set(
    bookletTestRuns.map(testRun => testRun.participantSessionId)
  );
  const sessionLoginKeys = new Set(
    bookletTestRuns
      .map(testRun => participantSessionsById.get(testRun.participantSessionId))
      .filter((participantSession): participantSession is ParticipantSession =>
        Boolean(participantSession)
      )
      .map(participantSession => participantSession.loginKey)
  );
  const bookletRosterEntries = input.participantRosterEntries
    .filter(rosterEntry => getParticipantRosterBookletKeys(rosterEntry).includes(bookletKey))
    .sort(
      (left, right) =>
        left.loginKey.localeCompare(right.loginKey) ||
        left.participantRosterEntryId.localeCompare(right.participantRosterEntryId)
    );
  const bookletRosterEntriesByLoginKey = new Map(
    bookletRosterEntries.map(rosterEntry => [rosterEntry.loginKey, rosterEntry])
  );
  const rosterOnlyCount = bookletRosterEntries.filter(
    rosterEntry => !sessionLoginKeys.has(rosterEntry.loginKey)
  ).length;
  const bookletReviews = input.reviews.filter(review =>
    bookletTestRuns.some(testRun => testRun.testRunId === review.testRunId)
  );
  const booklet =
    bookletTestRuns
      .map(testRun => {
        const participantSession = participantSessionsById.get(
          testRun.participantSessionId
        );
        const contentRelease =
          contentReleasesById.get(testRun.contentReleaseId) ??
          (participantSession
            ? (participantSession.contentReleaseId === null ? undefined : contentReleasesById.get(participantSession.contentReleaseId))
            : undefined);
        return contentRelease?.runtimeSnapshot.bookletEntries.find(
          bookletEntry => bookletEntry.bookletKey === bookletKey
        );
      })
      .find(Boolean) ??
    input.contentReleases
      .flatMap(contentRelease => contentRelease.runtimeSnapshot.bookletEntries)
      .find(bookletEntry => bookletEntry.bookletKey === bookletKey) ??
    null;

  return {
    tenantKey: input.tenantKey,
    workspaceKey: input.workspaceKey,
    bookletKey,
    displayLabel: booklet?.displayLabel ?? bookletKey,
    generatedAt: input.generatedAt,
    expectedParticipantCount: participantSessionIds.size + rosterOnlyCount,
    rosterEntryCount: bookletRosterEntries.length,
    participantSessionCount: participantSessionIds.size,
    testRunCount: bookletTestRuns.length,
    notStartedCount: rosterOnlyCount,
    createdCount: bookletTestRuns.filter(testRun => testRun.status === "created")
      .length,
    runningCount: bookletTestRuns.filter(testRun => testRun.status === "running")
      .length,
    pausedCount: bookletTestRuns.filter(testRun => testRun.status === "paused").length,
    completedCount: bookletTestRuns.filter(testRun => testRun.status === "completed")
      .length,
    responseCount: bookletTestRuns.reduce(
      (total, testRun) => total + Object.keys(testRun.unitResponses).length,
      0
    ),
    reviewCount: bookletReviews.length,
    unitCount: booklet?.unitEntries.length ?? 0,
    rosterEntries: bookletRosterEntries.map(entry => toPublicParticipantRosterEntry(entry)),
    testRuns: bookletTestRuns.map(testRun => {
      const participantSession =
        participantSessionsById.get(testRun.participantSessionId) ?? null;

      return {
        testRun,
        participantSession,
        participantRosterEntry: toPublicParticipantRosterEntry(
          participantSession ? bookletRosterEntriesByLoginKey.get(participantSession.loginKey) : null
        ),
        responseCount: Object.keys(testRun.unitResponses).length,
        reviewCount: bookletReviews.filter(
          review => review.testRunId === testRun.testRunId
        ).length
      };
    }),
    unitProgress: buildStudyMonitorUnitProgress({
      participantSessions: input.participantSessions,
      participantRosterEntries: bookletRosterEntries,
      testRuns: bookletTestRuns,
      contentReleases: input.contentReleases,
      bookletKey
    })
  };
};

const buildStudyMonitorUnitDetail = (input: {
  tenantKey: string;
  workspaceKey: string;
  unitKey: string;
  generatedAt: string;
  participantSessions: ParticipantSession[];
  participantRosterEntries: ParticipantRosterEntry[];
  testRuns: TestRun[];
  contentReleases: ContentRelease[];
  reviews: WorkspaceReview[];
}): WorkspaceStudyMonitorUnitDetail => {
  const normalizedUnitKey = input.unitKey.trim();
  const participantSessionsById = new Map(
    input.participantSessions.map(participantSession => [
      participantSession.participantSessionId,
      participantSession
    ])
  );
  const rosterEntriesByLoginKey = new Map(
    input.participantRosterEntries.map(rosterEntry => [
      rosterEntry.loginKey,
      rosterEntry
    ])
  );
  const contentReleasesById = new Map(
    input.contentReleases.map(contentRelease => [
      contentRelease.contentReleaseId,
      contentRelease
    ])
  );
  const runLoginKeysByBookletKey = new Map<string, Set<string>>();
  for (const testRun of input.testRuns.map(normalizeTestRun)) {
    const participantSession = participantSessionsById.get(
      testRun.participantSessionId
    );
    if (!participantSession) {
      continue;
    }
    const runLoginKeys =
      runLoginKeysByBookletKey.get(testRun.bookletKey) ?? new Set<string>();
    runLoginKeys.add(participantSession.loginKey);
    runLoginKeysByBookletKey.set(testRun.bookletKey, runLoginKeys);
  }
  const displayLabel =
    input.contentReleases
      .flatMap(contentRelease => contentRelease.runtimeSnapshot.bookletEntries)
      .flatMap(booklet => booklet.unitEntries)
      .find(unit => unit.unitKey === normalizedUnitKey)?.displayLabel ??
    normalizedUnitKey;

  const testRuns = input.testRuns
    .map(normalizeTestRun)
    .flatMap(testRun => {
      const participantSession =
        participantSessionsById.get(testRun.participantSessionId) ?? null;
      const contentRelease =
        contentReleasesById.get(testRun.contentReleaseId) ??
        (participantSession
          ? (participantSession.contentReleaseId === null ? undefined : contentReleasesById.get(participantSession.contentReleaseId))
          : undefined);
      const booklet = contentRelease?.runtimeSnapshot.bookletEntries.find(
        bookletEntry => bookletEntry.bookletKey === testRun.bookletKey
      );
      const expected = resolveVisibleBookletUnits(booklet, testRun).some(
        unitEntry => unitEntry.unitKey === normalizedUnitKey
      );
      const response = testRun.unitResponses[normalizedUnitKey] ?? null;
      const answered = response != null;

      if (!expected && !answered) {
        return [];
      }

      return [
        {
          testRun,
          participantSession,
          participantRosterEntry: toPublicParticipantRosterEntry(
            participantSession ? rosterEntriesByLoginKey.get(participantSession.loginKey) : null
          ),
          expected,
          answered,
          response,
          responseLength: response?.length ?? 0,
          reviewCount: input.reviews.filter(
            review =>
              review.testRunId === testRun.testRunId &&
              review.unitKey === normalizedUnitKey
          ).length
        }
      ];
    })
    .sort(
      (left, right) =>
        right.testRun.updatedAt.localeCompare(left.testRun.updatedAt) ||
        (left.participantSession?.loginKey ?? "").localeCompare(
          right.participantSession?.loginKey ?? ""
      )
    );

  const rosterEntries = input.participantRosterEntries
    .filter(rosterEntry => {
      const bookletKey = rosterEntry.bookletKey?.trim();
      if (
        !bookletKey ||
        runLoginKeysByBookletKey.get(bookletKey)?.has(rosterEntry.loginKey)
      ) {
        return false;
      }
      return input.contentReleases
        .flatMap(contentRelease => contentRelease.runtimeSnapshot.bookletEntries)
        .some(
          bookletEntry =>
            bookletEntry.bookletKey === bookletKey &&
            bookletEntry.unitEntries.some(
              unitEntry => unitEntry.unitKey === normalizedUnitKey
            )
        );
    })
    .sort(
      (left, right) =>
        left.loginKey.localeCompare(right.loginKey) ||
        left.participantRosterEntryId.localeCompare(right.participantRosterEntryId)
    );
  const rosterExpectedCount = rosterEntries.length;
  const runExpectedCount = testRuns.filter(item => item.expected).length;
  const runMissingResponseCount = testRuns.filter(
    item => item.expected && !item.answered
  ).length;

  return {
    tenantKey: input.tenantKey,
    workspaceKey: input.workspaceKey,
    unitKey: normalizedUnitKey,
    displayLabel,
    generatedAt: input.generatedAt,
    rosterExpectedCount,
    expectedRunCount: runExpectedCount + rosterExpectedCount,
    responseCount: testRuns.filter(item => item.answered).length,
    missingResponseCount: runMissingResponseCount + rosterExpectedCount,
    unexpectedResponseCount: testRuns.filter(
      item => !item.expected && item.answered
    ).length,
    completedRunCount: testRuns.filter(
      item => item.testRun.status === "completed"
    ).length,
    reviewCount: testRuns.reduce((total, item) => total + item.reviewCount, 0),
    rosterEntries: rosterEntries.map(entry => toPublicParticipantRosterEntry(entry)),
    testRuns
  };
};

const buildStudyMonitorRunDetail = (input: {
  tenantKey: string;
  workspaceKey: string;
  testRunId: string;
  generatedAt: string;
  participantSessions: ParticipantSession[];
  participantRosterEntries: ParticipantRosterEntry[];
  testRuns: TestRun[];
  contentReleases: ContentRelease[];
  reviews: WorkspaceReview[];
}): WorkspaceStudyMonitorRunDetail | null => {
  const testRun =
    input.testRuns
      .map(normalizeTestRun)
      .find(candidate => candidate.testRunId === input.testRunId.trim()) ?? null;
  if (!testRun) {
    return null;
  }

  const participantSession =
    input.participantSessions.find(
      candidate =>
        candidate.participantSessionId === testRun.participantSessionId
    ) ?? null;
  const participantRosterEntry = participantSession
    ? input.participantRosterEntries.find(
        candidate => candidate.loginKey === participantSession.loginKey
      ) ?? null
    : null;
  const contentRelease =
    input.contentReleases.find(
      candidate => candidate.contentReleaseId === testRun.contentReleaseId
    ) ??
    (participantSession
      ? input.contentReleases.find(
          candidate =>
            candidate.contentReleaseId === participantSession.contentReleaseId
        )
      : null) ??
    null;
  const booklet =
    contentRelease?.runtimeSnapshot.bookletEntries.find(
      candidate => candidate.bookletKey === testRun.bookletKey
    ) ??
    input.contentReleases
      .flatMap(candidate => candidate.runtimeSnapshot.bookletEntries)
      .find(candidate => candidate.bookletKey === testRun.bookletKey) ??
    null;
  const expectedUnits = resolveVisibleBookletUnits(booklet ?? undefined, testRun);
  const expectedUnitKeys = new Set(expectedUnits.map(unit => unit.unitKey));
  const responseUnitKeys = Object.keys(testRun.unitResponses);
  const unexpectedUnitKeys = responseUnitKeys.filter(
    unitKey => !expectedUnitKeys.has(unitKey)
  );
  const unitEntries = [
    ...expectedUnits,
    ...unexpectedUnitKeys.map(unitKey => ({
      unitKey,
      displayLabel: unitKey
    }))
  ];
  const runReviews = input.reviews
    .filter(review => review.testRunId === testRun.testRunId)
    .sort(
      (left, right) =>
        right.updatedAt.localeCompare(left.updatedAt) ||
        right.reviewId.localeCompare(left.reviewId)
    );
  const reviewCountByUnitKey = new Map<string, number>();
  for (const review of runReviews) {
    const unitKey = review.unitKey ?? "";
    reviewCountByUnitKey.set(unitKey, (reviewCountByUnitKey.get(unitKey) ?? 0) + 1);
  }
  const units = unitEntries.map(unit => {
    const response = testRun.unitResponses[unit.unitKey] ?? null;

    return {
      unitKey: unit.unitKey,
      displayLabel: unit.displayLabel,
      expected: expectedUnitKeys.has(unit.unitKey),
      answered: response != null,
      response,
      responseLength: response?.length ?? 0,
      reviewCount: reviewCountByUnitKey.get(unit.unitKey) ?? 0,
      current: testRun.currentUnitKey === unit.unitKey
    };
  });
  const answeredExpectedUnitCount = units.filter(
    unit => unit.expected && unit.answered
  ).length;

  return {
    tenantKey: input.tenantKey,
    workspaceKey: input.workspaceKey,
    generatedAt: input.generatedAt,
    testRun,
    participantSession,
    participantRosterEntry: toPublicParticipantRosterEntry(participantRosterEntry),
    bookletKey: testRun.bookletKey,
    bookletLabel: booklet?.displayLabel ?? testRun.bookletKey,
    adaptiveStates: resolveAdaptiveStates(booklet ?? undefined, testRun),
    testletTimers: buildMonitorTestletTimers(
      contentRelease,
      testRun,
      input.generatedAt
    ),
    responseCount: responseUnitKeys.length,
    reviewCount: runReviews.length,
    expectedUnitCount: expectedUnits.length,
    answeredExpectedUnitCount,
    missingExpectedUnitCount: Math.max(
      expectedUnits.length - answeredExpectedUnitCount,
      0
    ),
    unexpectedResponseCount: unexpectedUnitKeys.length,
    units,
    reviews: runReviews
  };
};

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
    const sourcePackage: SourcePackage = {sourcePackageId: idGenerator(), ...scope, fileName, mediaType: 'application/zip',
      contentStructure: null, sourceDocument: 'data:application/zip;base64,' + archive.toString('base64'),
      status: 'accepted', uploadedAt: now()};
    return {sourcePackage, ...buildRuntimeSnapshot(sourcePackage, xmlValidationContext),
      members: members.map(member => ({sourcePackageId: member.sourcePackageId, fileName: member.fileName, sizeBytes: member.bytes.length}))};
  };
  const workspaceFiles = createWorkspaceFileRuntime({repository, now, id: idGenerator,
    project: source => projectWorkspaceFile(source), compile: compileOriginalWorkspaceFiles});
  const getWorkspaceFileContext: WorkspaceAdminReadPort['getWorkspaceFileContext'] = async input => {
    const tenant = await requireTenant(repository, input.tenantKey);
    const workspace = await requireWorkspace(repository, input.tenantKey, input.workspaceKey);
    return {tenant, workspace};
  };
  const requireRuntimeContentRelease = async (repo: Pick<FirstSliceRepository, "getContentReleaseById">, releaseId: string): Promise<ContentRelease> =>
    workspaceFiles.projectRelease(await requireContentRelease(repo, releaseId));
  const listRuntimeContentReleases = async (tenantId: string, workspaceId: string): Promise<ContentRelease[]> =>
    Promise.all((await repository.listContentReleasesByWorkspace(tenantId, workspaceId)).map(workspaceFiles.projectRelease));
  const testRunMutationTails = new Map<string, Promise<void>>();
  const serializeTestRunMutation = async <Result>(
    testRunId: string,
    mutation: () => Promise<Result>
  ): Promise<Result> => {
    const previousMutation =
      testRunMutationTails.get(testRunId) ?? Promise.resolve();
    let releaseMutation: () => void = () => undefined;
    const currentMutation = new Promise<void>(resolvePromise => {
      releaseMutation = resolvePromise;
    });
    testRunMutationTails.set(testRunId, currentMutation);
    await previousMutation;

    try {
      return await mutation();
    } finally {
      releaseMutation();
      if (testRunMutationTails.get(testRunId) === currentMutation) {
        testRunMutationTails.delete(testRunId);
      }
    }
  };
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

  const assertTenantTesttakersIdentitiesAvailable = async (input: {
    workspace: Workspace;
    sourcePackage: SourcePackage;
    excludedSourcePackageIds?: string[];
    nativeReport?: boolean;
  }): Promise<void> => {
    const incomingIdentities = collectTesttakersRosterIdentityValues(
      input.sourcePackage
    );
    if (!incomingIdentities) {
      return;
    }

    const excludedSourcePackageIds = new Set(
      input.excludedSourcePackageIds ?? []
    );
    const tenantWorkspaces = (
      await repository.listWorkspacesByTenantId(input.workspace.tenantId)
    ).sort((left, right) => left.workspaceKey.localeCompare(right.workspaceKey));
    const workspaceSources = await Promise.all(
      tenantWorkspaces.map(async workspace => {
        const [sourcePackages, activityEvents] = await Promise.all([
          repository.listSourcePackagesByWorkspace(
            workspace.tenantId,
            workspace.workspaceId
          ),
          repository.listWorkspaceActivityEventsByWorkspace(
            workspace.tenantId,
            workspace.workspaceId
          )
        ]);
        const sourcePackageById = new Map(
          sourcePackages.map(sourcePackage => [
            sourcePackage.sourcePackageId,
            sourcePackage
          ])
        );
        // A removed physical file (including a deleted replacement) must not
        // reserve logins through its retained history. Use the same selection
        // as the catalog and login reader, including failed-import recovery.
        const physical = originalPhysicalSourceIds(activityEvents);
        const current = new Set(selectCurrentWorkspaceFiles(sourcePackages, activityEvents)
          .map(source => source.sourcePackageId));
        const generatedSourcePackageIds = new Set(activityEvents
          .filter(event => event.eventType === "source_package_assembled")
          .map(event => event.subjectId));
        const replacementLineageExcludedSourcePackageIds = new Set<string>();
        const supersededSourcePackageIds = new Set<string>();
        for (const activityEvent of activityEvents) {
          if (activityEvent.eventType !== "source_package_replaced") {
            continue;
          }
          const replacementSourcePackageId =
            typeof activityEvent.details.replacementSourcePackageId === "string"
              ? activityEvent.details.replacementSourcePackageId
              : null;
          if (
            replacementSourcePackageId &&
            excludedSourcePackageIds.has(replacementSourcePackageId)
          ) {
            replacementLineageExcludedSourcePackageIds.add(
              activityEvent.subjectId
            );
          }
          if (
            replacementSourcePackageId &&
            sourcePackageById.get(replacementSourcePackageId)?.status ===
              "accepted"
          ) {
            supersededSourcePackageIds.add(activityEvent.subjectId);
          }
        }
        return sourcePackages
          .filter(
            sourcePackage =>
              sourcePackage.status !== "rejected" &&
              (!physical.has(sourcePackage.sourcePackageId) || current.has(sourcePackage.sourcePackageId)) &&
              !excludedSourcePackageIds.has(sourcePackage.sourcePackageId) &&
              !replacementLineageExcludedSourcePackageIds.has(
                sourcePackage.sourcePackageId
              ) &&
              !generatedSourcePackageIds.has(sourcePackage.sourcePackageId) &&
              !supersededSourcePackageIds.has(sourcePackage.sourcePackageId)
          )
          .sort(
            (left, right) =>
              left.fileName.localeCompare(right.fileName) ||
              left.sourcePackageId.localeCompare(right.sourcePackageId)
          )
          .map(sourcePackage => ({ workspace, sourcePackage, physical: physical.has(sourcePackage.sourcePackageId) }));
      })
    );

    const nativeDuplicates: OriginalRosterDuplicate[] = [];
    for (const { workspace, sourcePackage, physical } of workspaceSources.flat()) {
      const existingIdentities = collectTesttakersRosterIdentityValues(
        sourcePackage
      );
      if (!existingIdentities) {
        continue;
      }
      // XMLFileTesttakers reports the incoming names in declaration order,
      // logins before groups for each physical file. Only the native intake
      // receives the locations. Ordinary package errors remain fail-fast.
      if (input.nativeReport && physical && sourcePackage.fileName.startsWith('Testtakers/')) {
        const location = {
          fileName: sourcePackage.fileName.slice('Testtakers/'.length),
          ...(workspace.workspaceId === input.workspace.workspaceId ? {} : {workspaceName: workspace.displayName})
        };
        for (const [key, value] of incomingIdentities.loginNames) {
          if (existingIdentities.loginNames.has(key)) nativeDuplicates.push({kind: 'login', value, ...location});
        }
        // The physical Group ID comparison is exact. Database lookup uses
        // a separate collation and login uniqueness remains case-insensitive.
        for (const value of incomingIdentities.exactGroupIds.keys()) {
          if (existingIdentities.exactGroupIds.has(value)) nativeDuplicates.push({kind: 'group', value, ...location});
        }
        continue;
      }
      for (const [normalizedLoginName, loginName] of
        incomingIdentities.loginNames) {
        const existingLoginName =
          existingIdentities.loginNames.get(normalizedLoginName);
        if (existingLoginName) {
          throw new FirstSliceError(
            409,
            "source_package_testtakers_login_duplicate",
            `Testtakers login '${loginName}' is already declared in '${sourcePackage.fileName}' on workspace '${workspace.displayName}'. Login names must be unique case-insensitively across a tenant.`,
            {
              loginName,
              existingLoginName,
              conflictingSourcePackageId: sourcePackage.sourcePackageId,
              conflictingFileName: sourcePackage.fileName,
              conflictingWorkspaceKey: workspace.workspaceKey,
              sameWorkspace:
                workspace.workspaceId === input.workspace.workspaceId
            }
          );
        }
      }
      for (const [comparisonKey, groupId] of incomingIdentities.groupIds) {
        const existingGroupId = existingIdentities.groupIds.get(comparisonKey);
        if (existingGroupId) {
          throw new FirstSliceError(
            409,
            "source_package_testtakers_group_duplicate",
            `Testtakers group '${groupId}' is already declared in '${sourcePackage.fileName}' on workspace '${workspace.displayName}'. Group ids must be unique case-insensitively across a tenant.`,
            {
              groupId,
              existingGroupId,
              conflictingSourcePackageId: sourcePackage.sourcePackageId,
              conflictingFileName: sourcePackage.fileName,
              conflictingWorkspaceKey: workspace.workspaceKey,
              sameWorkspace:
                workspace.workspaceId === input.workspace.workspaceId
            }
          );
        }
      }
    }
    if (nativeDuplicates.length) {
      throw new FirstSliceError(409, `source_package_testtakers_${nativeDuplicates[0]!.kind}_duplicate`,
        'Testtakers identities are already in use.', {nativeDuplicates});
    }
  };

  const assertWorkspaceSourcePackageIdentitiesAvailable = async (input: {
    workspace: Workspace;
    sourcePackage: SourcePackage;
    excludedSourcePackageIds?: string[];
    sourcePackages?: SourcePackage[];
    activityEvents?: WorkspaceActivityEvent[];
  }): Promise<void> => {
    const [sourcePackages, activityEvents] =
      input.sourcePackages && input.activityEvents
        ? [input.sourcePackages, input.activityEvents]
        : await Promise.all([
            repository.listSourcePackagesByWorkspace(
              input.workspace.tenantId,
              input.workspace.workspaceId
            ),
            repository.listWorkspaceActivityEventsByWorkspace(
              input.workspace.tenantId,
              input.workspace.workspaceId
            )
          ]);
    const sourcePackageById = new Map(
      sourcePackages.map(sourcePackage => [
        sourcePackage.sourcePackageId,
        sourcePackage
      ])
    );
    const excludedSourcePackageIds = new Set(
      input.excludedSourcePackageIds ?? []
    );
    for (const event of activityEvents) {
      if (event.eventType === 'workspace_file_removed') excludedSourcePackageIds.add(event.subjectId);
    }
    const replacementEdges = activityEvents.flatMap(activityEvent => {
      if (activityEvent.eventType !== "source_package_replaced") {
        return [];
      }
      const replacementSourcePackageId =
        typeof activityEvent.details.replacementSourcePackageId === "string"
          ? activityEvent.details.replacementSourcePackageId
          : null;
      return replacementSourcePackageId
        ? [
            {
              replacedSourcePackageId: activityEvent.subjectId,
              replacementSourcePackageId
            }
          ]
        : [];
    });
    let foundExcludedAncestor = true;
    while (foundExcludedAncestor) {
      foundExcludedAncestor = false;
      for (const replacementEdge of replacementEdges) {
        if (
          excludedSourcePackageIds.has(
            replacementEdge.replacementSourcePackageId
          ) &&
          !excludedSourcePackageIds.has(
            replacementEdge.replacedSourcePackageId
          )
        ) {
          excludedSourcePackageIds.add(
            replacementEdge.replacedSourcePackageId
          );
          foundExcludedAncestor = true;
        }
      }
    }
    const supersededSourcePackageIds = new Set(
      replacementEdges.flatMap(replacementEdge =>
        sourcePackageById.get(replacementEdge.replacementSourcePackageId)
          ?.status === "accepted"
          ? [replacementEdge.replacedSourcePackageId]
          : []
      )
    );
    const existingFileNameCandidates = sourcePackages.filter(
      sourcePackage =>
        !excludedSourcePackageIds.has(sourcePackage.sourcePackageId)
    );
    const existingIdentityCandidates = existingFileNameCandidates.filter(
      sourcePackage =>
        sourcePackage.status !== "rejected" &&
        !supersededSourcePackageIds.has(sourcePackage.sourcePackageId)
    );

    const duplicateFileName = existingFileNameCandidates.find(
      existingSourcePackage =>
        existingSourcePackage.fileName.trim().toLowerCase() ===
        input.sourcePackage.fileName.toLowerCase()
    );
    if (duplicateFileName) {
      throw new FirstSliceError(
        409,
        "source_package_file_name_duplicate",
        `Source package file name '${input.sourcePackage.fileName}' already exists. Create a replacement for source package '${duplicateFileName.sourcePackageId}' to preserve its version history.`
      );
    }

    const testcenterFileIdentity = readStandaloneTestcenterFileIdentity(
      input.sourcePackage
    );
    const duplicateIdentity = testcenterFileIdentity
      ? existingIdentityCandidates.find(existingSourcePackage => {
          const existingIdentity =
            readStandaloneTestcenterFileIdentity(existingSourcePackage);
          return (
            existingIdentity?.fileType === testcenterFileIdentity.fileType &&
            existingIdentity.id.toUpperCase() ===
              testcenterFileIdentity.id.toUpperCase()
          );
        })
      : null;
    if (testcenterFileIdentity && duplicateIdentity) {
      const normalizedFileType = testcenterFileIdentity.fileType.toLowerCase();
      const identityConflict =
        testcenterFileIdentity.source === "roster"
          ? "A Testtakers roster with the same case-insensitive group and login assignments already exists"
          : `${testcenterFileIdentity.fileType} id '${testcenterFileIdentity.id}' already exists`;
      throw new FirstSliceError(
        409,
        `source_package_${normalizedFileType}_id_duplicate`,
        `${identityConflict} in source package '${duplicateIdentity.fileName}'. Create a replacement for source package '${duplicateIdentity.sourcePackageId}' to preserve its version history.`
      );
    }

    const veronaPlayerResourceId = readStandaloneVeronaPlayerResourceId(
      input.sourcePackage
    );
    const duplicateVeronaPlayer = veronaPlayerResourceId
      ? existingIdentityCandidates.find(existingSourcePackage => {
          const existingResourceId =
            readStandaloneVeronaPlayerResourceId(existingSourcePackage);
          return (
            existingResourceId?.toUpperCase() ===
            veronaPlayerResourceId.toUpperCase()
          );
        })
      : null;
    if (veronaPlayerResourceId && duplicateVeronaPlayer) {
      throw new FirstSliceError(
        409,
        "source_package_resource_id_duplicate",
        `Verona player resource id '${veronaPlayerResourceId}' already exists in source package '${duplicateVeronaPlayer.fileName}'. Create a replacement for source package '${duplicateVeronaPlayer.sourcePackageId}' to preserve its version history.`
      );
    }
  };

  const buildParticipantTestLogs = (input: {
    testRun: TestRun;
    deliveryId?: string;
    batches: Array<{
      unitKey?: string | null;
      originalUnitId?: string | null;
      entries: ParticipantTestLogEntryInput[];
    }>;
  }): ParticipantTestLog[] => {
    if (!Array.isArray(input.batches) || input.batches.length > 20) {
      throw new FirstSliceError(
        400,
        "participant_test_logs_invalid",
        "At most 20 participant test-log batches may be saved at once."
      );
    }
    const entryCount = input.batches.reduce(
      (count, batch) => count + (Array.isArray(batch.entries) ? batch.entries.length : 201),
      0
    );
    if (entryCount > 200) {
      throw new FirstSliceError(
        400,
        "participant_test_logs_invalid",
        "At most 200 participant test-log entries may be saved at once."
      );
    }
    let entryIndex = 0;
    return input.batches.flatMap(batch => {
      if (!Array.isArray(batch.entries)) {
        throw new FirstSliceError(
          400,
          "participant_test_logs_invalid",
          "Participant test-log entries must be an array."
        );
      }
      const unitKey =
        batch.unitKey == null ? null : String(batch.unitKey).trim() || null;
      const originalUnitId =
        batch.originalUnitId == null
          ? unitKey
          : String(batch.originalUnitId).trim() || unitKey;
      return batch.entries.map(entry => {
        const clientEntryId = entry?.clientEntryId;
        if (
          clientEntryId !== undefined &&
          (typeof clientEntryId !== "string" ||
            !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,209}$/.test(clientEntryId))
        ) {
          throw new FirstSliceError(
            400,
            "participant_test_log_entry_id_invalid",
            "Test-log entry IDs must contain 1–210 URL-safe identifier characters."
          );
        }
        const logKey = typeof entry?.key === "string" ? entry.key.trim() : "";
        const logContent =
          entry?.content == null ? "" : String(entry.content);
        if (!logKey || logKey.length > 200) {
          throw new FirstSliceError(
            400,
            "participant_test_log_key_invalid",
            "Participant test-log keys must contain between 1 and 200 characters."
          );
        }
        if (logContent.length > 32_768) {
          throw new FirstSliceError(
            400,
            "participant_test_log_content_too_large",
            "Participant test-log content must not exceed 32768 characters."
          );
        }
        if (
          !Number.isSafeInteger(entry.timeStamp) ||
          entry.timeStamp < 0 ||
          entry.timeStamp > 8_640_000_000_000_000
        ) {
          throw new FirstSliceError(
            400,
            "participant_test_log_timestamp_invalid",
            "Participant test-log timestamps must be valid non-negative Unix millisecond values."
          );
        }
        const logIndex = entryIndex++;
        return {
          participantTestLogId: clientEntryId
            ? `delivery:${input.testRun.testRunId}:${clientEntryId}`
            : input.deliveryId
              ? `delivery:${input.testRun.testRunId}:${input.deliveryId}:log:${logIndex}`
              : idGenerator(),
          tenantId: input.testRun.tenantId,
          workspaceId: input.testRun.workspaceId,
          participantSessionId: input.testRun.participantSessionId,
          testRunId: input.testRun.testRunId,
          unitKey,
          originalUnitId,
          logKey,
          logContent,
          timestamp: entry.timeStamp,
          recordedAt: now()
        } satisfies ParticipantTestLog;
      });
    });
  };

  const requireAccessibleParticipantSession = async (
    participantSessionId: string
  ): Promise<ParticipantSession> => {
    const participantSession = await requireParticipantSession(
      repository,
      participantSessionId
    );
    if (participantSession.originalOperationalMode !== undefined ||
      (participantSession.originalLoginKey !== undefined && (await repository.listOperationalLoginMigrationCandidatesByWorkspace(participantSession.tenantId,participantSession.workspaceId)).some(login=>login.loginKey===participantSession.loginKey))) {
      throw new FirstSliceError(403,'participant_operational_identity_forbidden','An operational native identity cannot use canonical participant access.');
    }
    const rosterEntry = await findParticipantRosterEntryByLoginKey(
      repository,
      participantSession.tenantId,
      participantSession.workspaceId,
      participantSession.loginKey
    );
    if (participantSession.originalLoginKey !== undefined &&
      (rosterEntry?.originalLoginIdentity !== true || rosterEntry.loginKey !== participantSession.originalLoginKey)) {
      throw new FirstSliceError(410, 'original_login_gone', 'The Original login is no longer available.');
    }
    assertParticipantAccessWindow(
      rosterEntry,
      now(),
      participantSession.validUntil
    );
    return participantSession;
  };

  const requireParticipantReviewContext = async (
    rawTestRunId: string
  ): Promise<{
    participantSession: ParticipantSession;
    testRun: TestRun;
    contentRelease: ContentRelease;
  }> => {
    const testRunId = normalizeTestRunId(rawTestRunId);
    const storedTestRun = await repository.getTestRunById(testRunId);
    if (!storedTestRun) {
      throw new FirstSliceError(
        404,
        "test_run_not_found",
        `Test run '${testRunId}' was not found.`
      );
    }
    const testRun = normalizeTestRun(storedTestRun);
    requireParticipantTestRunUnlocked(testRun);
    const participantSession = await requireAccessibleParticipantSession(
      testRun.participantSessionId
    );
    const executionMode = resolveParticipantExecutionMode(
      testRun.executionMode ?? participantSession.executionMode
    );
    if (!executionMode.canReview) {
      throw new FirstSliceError(
        403,
        "participant_review_not_allowed",
        `Execution mode '${executionMode.mode}' does not allow participant reviews.`
      );
    }
    const contentRelease = await requireRuntimeContentRelease(
      repository,
      testRun.contentReleaseId
    );
    return { participantSession, testRun, contentRelease };
  };

  const requireParticipantOwnedReview = async (input: {
    testRun: TestRun;
    reviewId: string;
  }): Promise<WorkspaceReview> => {
    const reviewId = String(input.reviewId ?? "").trim();
    const review = reviewId
      ? await repository.getWorkspaceReviewById(reviewId)
      : null;
    if (
      !review ||
      review.testRunId !== input.testRun.testRunId ||
      review.participantSessionId !== input.testRun.participantSessionId
    ) {
      throw new FirstSliceError(
        404,
        "participant_review_not_found",
        `Participant review '${reviewId}' was not found for test run '${input.testRun.testRunId}'.`
      );
    }
    return review;
  };

  const resolveParticipantReviewReviewerId = (
    value: unknown,
    fallbackLoginKey: string
  ): string => {
    if (value == null || (typeof value === "string" && !value.trim())) {
      return fallbackLoginKey;
    }
    return normalizeReviewText(
      value,
      "reviewerId",
      "review_reviewer_required"
    );
  };

  const prepareEffectiveTestletTimerState = (input: {
    contentRelease: ContentRelease;
    context: ParticipantRunMutationContext;
    participantRosterEntry: ParticipantRosterEntry | null;
    timestamp: string;
  }): { effect: ParticipantRunMutationEffect; changed: boolean } => {
    const { context, timestamp, contentRelease } = input;
    const normalizedRun = normalizeTestRun(context.testRun);
    const executionMode = resolveParticipantExecutionMode(normalizedRun.executionMode);
    const reconciled = reconcileExpiredTestletTimers(contentRelease, normalizedRun, timestamp, executionMode.forceTimeRestrictions);
    const activated = activateCurrentTestletTimer(contentRelease, reconciled.testRun, timestamp);
    const changed = activated.testRun !== normalizedRun || reconciled.expiredTestletKeys.length > 0 || activated.startedTestletKey != null;
    // Legacy identity defaults are projections, not changes to an existing Run's identity.
    const effectiveRun = { ...activated.testRun, executionMode: context.testRun.executionMode,
      bookletAssignmentKey: context.testRun.bookletAssignmentKey };
    const testLogs: ParticipantTestLog[] = [];
    const activityEvents: WorkspaceActivityEvent[] = [];
    if (executionMode.saveResponses && (reconciled.expiredTestletKeys.length > 0 || activated.startedTestletKey)) {
      const entries: ParticipantTestLogEntryInput[] = [];
      if (reconciled.expiredTestletKeys.length > 0) entries.push(buildTestletTimeLeftTestStateEntry(reconciled.testRun, timestamp));
      if (activated.startedTestletKey) entries.push(buildTestletTimeLeftTestStateEntry(effectiveRun, timestamp));
      testLogs.push(...buildParticipantTestLogs({ testRun: effectiveRun, batches: [{ entries }] }));
    }
    if (activated.startedTestletKey) {
      const testletKey = activated.startedTestletKey;
      const timer = effectiveRun.testletTimers?.[testletKey];
      activityEvents.push(buildWorkspaceActivity({ tenantId: effectiveRun.tenantId, workspaceId: effectiveRun.workspaceId,
        eventType: "testlet_timer_started", subjectType: "test_run", subjectId: effectiveRun.testRunId,
        summary: `Timed block '${testletKey}' started for run '${effectiveRun.testRunId}'.`,
        details: { testletKey, durationSeconds: timer?.durationSeconds ?? null, expiresAt: timer?.expiresAt ?? null, currentUnitKey: effectiveRun.currentUnitKey } }));
    }
    for (const testletKey of reconciled.expiredTestletKeys) activityEvents.push(buildWorkspaceActivity({
      tenantId: effectiveRun.tenantId, workspaceId: effectiveRun.workspaceId, eventType: "testlet_timer_expired",
      subjectType: "test_run", subjectId: effectiveRun.testRunId,
      summary: `Timed block '${testletKey}' expired for run '${effectiveRun.testRunId}'.`,
      details: { testletKey, currentUnitKey: effectiveRun.currentUnitKey, runStatus: effectiveRun.status }
    }));
    let participantSession: ParticipantSession | undefined;
    if (context.testRun.status !== "completed" && effectiveRun.status === "completed") {
      const parent = context.participantSession;
      const testRuns = context.testRuns.map(run => normalizeTestRun(run.testRunId === effectiveRun.testRunId ? effectiveRun : run));
      const hasUnfinishedBooklet = buildParticipantRuntimeBooklets({ contentRelease, participantRosterEntry: input.participantRosterEntry,
        participantCode: parent.participantCode, testRuns }).some(booklet => booklet.status !== "completed");
      participantSession = { ...parent, status: hasUnfinishedBooklet ? "signed_in" : "closed" };
      activityEvents.push(buildWorkspaceActivity({ tenantId: effectiveRun.tenantId, workspaceId: effectiveRun.workspaceId,
        eventType: "test_run_completed", subjectType: "test_run", subjectId: effectiveRun.testRunId,
        summary: `Run '${effectiveRun.testRunId}' completed after its final timed block expired.`,
        details: { completedAt: effectiveRun.completedAt, reason: "testlet_timer_expired" } }));
    }
    return { changed, effect: { testRun: effectiveRun, testLogs, activityEvents, ...(participantSession ? { participantSession } : {}) } };
  };

  const persistEffectiveTestletTimerState = async (input: {
    contentRelease: ContentRelease;
    testRun: TestRun;
    timestamp: string;
    ensureBookletStates?: boolean;
  }): Promise<TestRun> => {
    const parent = await requireParticipantSession(repository, input.testRun.participantSessionId);
    const participantRosterEntry = await findParticipantRosterEntryByLoginKey(repository, parent.tenantId, parent.workspaceId, parent.loginKey);
    const result = await repository.mutateParticipantRun(input.testRun, context => {
      const prepared = prepareEffectiveTestletTimerState({ ...input, context, participantRosterEntry });
      const booklet = input.contentRelease.runtimeSnapshot.bookletEntries.find(booklet => booklet.bookletKey === context.testRun.bookletKey);
      const needsBookletStates = input.ensureBookletStates && !hasCompleteBookletStatesSnapshot(booklet, prepared.effect.testRun);
      if (needsBookletStates) prepared.effect.testRun = withEvaluatedBookletStates(booklet, prepared.effect.testRun);
      return prepared.changed || needsBookletStates ? prepared.effect : null;
    });
    if (!result) throw new FirstSliceError(409, "test_run_scope_changed", "The selected Run no longer belongs to its participant scope.");
    return normalizeTestRun(result.testRun);
  };

  type RuntimeRunProjection = Omit<ParticipantRunMutationEffect, "testLogs" | "activityEvents"> & {
    testLogs?: ParticipantTestLog[];
    activityEvents?: WorkspaceActivityEvent[];
  };
  const orderedParticipantResponse = (input: Parameters<typeof withOrderedParticipantResponse>[0]): TestRun => {
    try { return withOrderedParticipantResponse(input); }
    catch (error) {
      if (error instanceof ParticipantResponseTypeError) throw new FirstSliceError(400, "participant_response_type_invalid", error.message);
      if (error instanceof RangeError) throw new FirstSliceError(400, "participant_response_timestamps_invalid", error.message);
      throw error;
    }
  };
  const projectCompletedParticipantSession = (input: {
    context: ParticipantRunMutationContext;
    contentRelease: ContentRelease;
    participantRosterEntry: ParticipantRosterEntry | null;
    testRun: TestRun;
  }): ParticipantSession => {
    const parent = input.context.participantSession;
    const testRuns = input.context.testRuns.map(run => normalizeTestRun(run.testRunId === input.testRun.testRunId ? input.testRun : run));
    const unfinished = buildParticipantRuntimeBooklets({ contentRelease: input.contentRelease,
      participantRosterEntry: input.participantRosterEntry, participantCode: parent.participantCode, testRuns })
      .some(booklet => booklet.status !== "completed");
    return { ...parent, status: unfinished || input.contentRelease.runtimeSnapshot.workspaceFilePublication ? "signed_in" : "closed" };
  };

  const mutateRuntimeRun = async (
    storedRun: TestRun,
    project: (input: {
      context: ParticipantRunMutationContext;
      testRun: TestRun;
      contentRelease: ContentRelease;
      participantRosterEntry: ParticipantRosterEntry | null;
      timestamp: string;
      reconcileTimers: (testRun: TestRun) => TestRun;
    }) => RuntimeRunProjection | null,
    options: { reconcileBefore?: boolean; activateController?: boolean; participantAccess?: boolean } = {}
  ): Promise<ParticipantRunMutationResult> => {
    const parent = await requireParticipantSession(repository, storedRun.participantSessionId);
    const contentRelease = await requireRuntimeContentRelease(repository, storedRun.contentReleaseId);
    const participantRosterEntry = await findParticipantRosterEntryByLoginKey(repository, parent.tenantId, parent.workspaceId, parent.loginKey);
    let completionError: unknown;
    let result: ParticipantRunMutationResult | null;
    try {
      result = await repository.mutateParticipantRun(storedRun, context => {
        const timestamp = now();
        if (options.participantAccess !== false) assertParticipantAccessWindow(participantRosterEntry, timestamp, context.participantSession.validUntil);
        const activation = options.activateController ? prepareParticipantControllerActivation({ ...context.testRun, activatedAt: timestamp }, context.participantSession, context.testRun) : null;
        const compatibleRun = (run: TestRun): TestRun => ({ ...run, executionMode: context.testRun.executionMode,
          bookletAssignmentKey: context.testRun.bookletAssignmentKey });
        const before = options.reconcileBefore === false
          ? { changed: false, effect: { testRun: context.testRun, testLogs: [], activityEvents: [] } as ParticipantRunMutationEffect }
          : prepareEffectiveTestletTimerState({ contentRelease, context, participantRosterEntry, timestamp });
        const timerEffects = [before.effect];
        let timerChanged = before.changed;
        const reconcileTimers = (run: TestRun): TestRun => {
          const prepared = prepareEffectiveTestletTimerState({ contentRelease, context: { ...context, testRun: compatibleRun(run) }, participantRosterEntry, timestamp });
          timerEffects.push(prepared.effect); timerChanged ||= prepared.changed;
          return normalizeTestRun(prepared.effect.testRun);
        };
        let projected: RuntimeRunProjection | null;
        try { projected = project({ context, testRun: normalizeTestRun(before.effect.testRun), contentRelease, participantRosterEntry, timestamp, reconcileTimers }); }
        catch (error) {
          // An elapsed final timer still completes durably when the requested
          // operation rejects the now-completed Run.
          if (!before.changed || before.effect.testRun.status !== "completed") throw error;
          completionError = error; projected = null;
        }
        if (!projected && !timerChanged && !activation?.activated && !activation?.entryChanged) return null;
        const participantSession = [...timerEffects].reverse().find(effect => effect.participantSession)?.participantSession ??
          projected?.participantSession ?? (activation?.activated ? activation.participantSession : undefined);
        return { testRun: projected || timerChanged ? compatibleRun(projected?.testRun ?? timerEffects.at(-1)!.testRun) : context.testRun,
          testLogs: [...timerEffects.flatMap(effect => effect.testLogs), ...(projected?.testLogs ?? [])],
          activityEvents: [...timerEffects.flatMap(effect => effect.activityEvents), ...(projected?.activityEvents ?? [])],
          ...(projected?.controllerEntryActive !== undefined ? { controllerEntryActive: projected.controllerEntryActive } :
            activation ? { controllerEntryActive: true } : {}),
          ...(activation ? {originalResultOpenedAt: timestamp} : {}),
          ...(projected?.originalResultModifiedAt !== undefined ? {originalResultModifiedAt: projected.originalResultModifiedAt} : {}),
          ...(participantSession ? { participantSession } : {}), ...(projected?.commandInput ? { commandInput: projected.commandInput } : {}) };
      });
    } catch (error) {
      if (error instanceof ParticipantControllerActivationError) throw new FirstSliceError(error.statusCode, error.errorCode, error.message);
      throw error;
    }
    if (!result) throw new FirstSliceError(409, "test_run_scope_changed", "The selected Run no longer belongs to its participant scope.");
    if (completionError) throw completionError;
    return { ...result, testRun: { ...normalizeTestRun(result.testRun),
      executionMode: result.testRun.executionMode, bookletAssignmentKey: result.testRun.bookletAssignmentKey } };
  };

  const readRosterCatalog = (workspace: Pick<Workspace, 'tenantId' | 'workspaceId'>) =>
    readWorkspaceFileSnapshot(repository, workspace, 'testtakers');
  const readPhysicalRoster = async (workspace: Workspace) => {
    const {sources, revision} = readOriginalPhysicalTesttakers(await readRosterCatalog(workspace));
    const documents = sources.flatMap(source => {
      const file = projectWorkspaceFile(source);
      return file.fileType === 'Testtakers' && file.sourceText !== null ? [{
        sourcePackageId: source.sourcePackageId,
        sourceFileName: file.fileName,
        rosterText: file.sourceText
      }] : [];
    });
    return {documents, revision};
  };
  const physicalRosterConflict = () => new FirstSliceError(409, 'workspace_file_roster_conflict',
    'Testtakers files changed during registration. Refresh and retry.');

  const importParticipantRosterDocumentsForWorkspace = async (input: {
    tenantKey: string;
    workspaceKey: string;
    rosterDocuments: ParticipantRosterDocument[];
    sourcePackageId?: string;
    importJobId?: string;
    physicalRoster?: {revision: string; siblingDocuments?: ParticipantRosterDocument[]};
    authority?: OriginalWorkspaceWriteAuthority;
  }) => {
    const workspace = await requireWorkspace(
      repository,
      input.tenantKey,
      input.workspaceKey
    );
    const parsedEntries = [] as ReturnType<typeof parseParticipantRosterText>;
    const operationalLoginCandidates: OriginalTestcenterOperationalLoginCandidate[] = [];
    const importedOperationalLoginCandidates: OriginalTestcenterOperationalLoginCandidate[] = [];
    const nativeEntries = new Set<ReturnType<typeof parseParticipantRosterText>[number]>();
    const nativeOperationalEntries = new Set<OriginalTestcenterOperationalLoginCandidate>();
    const nativeOperationalPasswords = new Map<OriginalTestcenterOperationalLoginCandidate, {password: string; profiles: import('@testcenter-rewrite-app/contracts').OriginalMonitorProfile[]}>();

    const importedDocuments = new Set(input.rosterDocuments);
    for (const rosterDocument of [...input.rosterDocuments, ...(input.physicalRoster?.siblingDocuments ?? [])]) {
      const isImportedDocument = importedDocuments.has(rosterDocument);
      const jsonInspection = inspectParticipantRosterJsonSource(
        rosterDocument.rosterText
      );
      if (jsonInspection.status === "invalid") {
        throw new FirstSliceError(
          400,
          "participant_roster_json_invalid",
          `Participant roster '${rosterDocument.sourceFileName}' is structurally invalid Testtakers JSON: ${jsonInspection.reason}.`,
          {
            sourceFileName: rosterDocument.sourceFileName,
            reason: jsonInspection.reason
          }
        );
      }
      if (
        typeof rosterDocument.rosterText === "string" &&
        rosterDocument.rosterText.trimStart().startsWith("<")
      ) {
        const xmlDiagnostics = validateTestcenterXmlSourceDocument(
          rosterDocument.rosterText,
          rosterDocument.sourceFileName,
          xmlValidationContext
        );
        if (xmlDiagnostics.some(diagnostic => diagnostic.severity === "error")) {
          throw new FirstSliceError(
            400,
            "participant_roster_xml_invalid",
            `Participant roster '${rosterDocument.sourceFileName}' failed Original Testcenter compatibility validation.`,
            { diagnostics: xmlDiagnostics }
          );
        }
      }
      // Sibling files already own their participants. Only their operational
      // Logins are needed for this workspace-wide credential replacement.
      const documentEntries = isImportedDocument ? parseParticipantRosterText(rosterDocument.rosterText) : [];
      const documentOperationalEntries = parseOriginalTestcenterOperationalLogins(rosterDocument.rosterText);
      // Only the server-validated Original XML path can establish native identity.
      // JSON flags and legacy XML cannot opt into this storage relationship.
      if (xmlValidationContext.profile === "original-19" && typeof rosterDocument.rosterText === "string" &&
          rosterDocument.rosterText.trimStart().startsWith("<")) {
        const root = new DOMParser().parseFromString(rosterDocument.rosterText, "application/xml").documentElement;
        if (root && xmlElementLocalName(root) === "Testtakers") {
          for (const entry of documentEntries) nativeEntries.add(entry);
          for (const entry of documentOperationalEntries) {
            nativeOperationalEntries.add(entry);
            const elements = Array.from(root.getElementsByTagName('*')).filter(element =>
              xmlElementLocalName(element) === 'Login' && element.getAttribute('name') === entry.loginKey &&
              element.getAttribute('mode') === entry.loginMode);
            if (elements.length !== 1) throw new FirstSliceError(400, 'original_operational_login_invalid', 'Native operational login identity is ambiguous.');
            const password = elements[0]!.getAttribute('pw') ?? '';
            nativeOperationalPasswords.set(entry, {password, profiles: collectOriginalMonitorProfiles(root, elements[0]!)});
          }
        }
      }
      parsedEntries.push(...documentEntries);
      operationalLoginCandidates.push(...documentOperationalEntries);
      if (isImportedDocument) importedOperationalLoginCandidates.push(...documentOperationalEntries);
    }

    if (parsedEntries.length === 0 && importedOperationalLoginCandidates.length === 0) {
      throw new FirstSliceError(
        400,
        "participant_roster_empty",
        "Participant roster did not contain any participant login entries."
      );
    }

    // Validate the complete input before changing any stored roster row or
    // migration candidate. Original Testcenter 19 exempts only sys-check-login.
    if (requireLoginPassword) {
      const passwordlessLoginKeys = [
        ...parsedEntries.filter(entry => !entry.password).map(entry => entry.loginKey),
        ...operationalLoginCandidates
          .filter(candidate => candidate.loginMode !== "sys-check-login" &&
            !candidate.passwordRequired)
          .map(candidate => candidate.loginKey)
      ];
      if (passwordlessLoginKeys.length > 0) {
        throw new FirstSliceError(
          400,
          "participant_roster_password_required",
          "Testtakers contain logins without passwords, but passwords are required on this instance.",
          { loginKeys: passwordlessLoginKeys }
        );
      }
    }

    const seenLoginKeys = new Set<string>();
    const seenFoldedLoginKeys = new Map<string, boolean>();
    for (const {loginKey,native} of [
      ...parsedEntries.map(entry => ({loginKey:entry.loginKey,native:nativeEntries.has(entry)})),
      ...operationalLoginCandidates.map(entry => ({loginKey:entry.loginKey,native:nativeOperationalEntries.has(entry)}))
    ]) {
      // Original logins.name and login_sessions.name compare exactly. German
      // case/composition collation applies to groups and person suffixes only.
      const normalizedLoginKey = loginKey.toLocaleLowerCase("en-US");
      if (seenLoginKeys.has(loginKey) || seenFoldedLoginKeys.has(normalizedLoginKey) &&
          (!native || !seenFoldedLoginKeys.get(normalizedLoginKey))) {
        throw new FirstSliceError(
          400,
          "participant_roster_login_duplicate",
          `Participant roster contains duplicate login '${loginKey}'.`
        );
      }
      seenLoginKeys.add(loginKey);
      seenFoldedLoginKeys.set(normalizedLoginKey,native);
    }

    const referencedAssetNames = Array.from(
      new Set(
        [...parsedEntries, ...operationalLoginCandidates].flatMap(entry =>
          [...Object.values(entry.assetAssignments ?? {}),...Object.values(entry.originalAssetAssignmentLayers?.group??{}),...Object.values(entry.originalAssetAssignmentLayers?.user??{})]
        )
      )
    ).sort();
    const missingAssetNames: string[] = [];
    for (const originalName of referencedAssetNames) {
      if (!(await repository.getApplicationAssetByOriginalName(originalName))) {
        missingAssetNames.push(originalName);
      }
    }
    if (missingAssetNames.length > 0) {
      throw new FirstSliceError(
        400,
        "participant_roster_asset_missing",
        `Participant roster references missing application asset${missingAssetNames.length === 1 ? "" : "s"}: ${missingAssetNames.join(", ")}.`,
        { missingAssetNames }
      );
    }

    const normalizedParsedEntries = parsedEntries.map(parsedEntry => {
      const validFrom = normalizeParticipantAccessBoundary(
        parsedEntry.validFrom,
        participantAccessTimeZone
      );
      const validTo = normalizeParticipantAccessBoundary(
        parsedEntry.validTo,
        participantAccessTimeZone
      );
      if (parsedEntry.validFrom && !validFrom) {
        throw new FirstSliceError(
          400,
          "participant_roster_valid_from_invalid",
          `Participant '${parsedEntry.loginKey}' has an invalid valid-from timestamp.`
        );
      }
      if (parsedEntry.validTo && !validTo) {
        throw new FirstSliceError(
          400,
          "participant_roster_valid_to_invalid",
          `Participant '${parsedEntry.loginKey}' has an invalid valid-to timestamp.`
        );
      }
      if (validFrom && validTo && Date.parse(validFrom) > Date.parse(validTo)) {
        throw new FirstSliceError(
          400,
          "participant_roster_access_window_invalid",
          `Participant '${parsedEntry.loginKey}' has a valid-from timestamp after valid-to.`
        );
      }
      return { parsedEntry, validFrom, validTo };
    });

    // Delay expensive credential derivation until the complete import has passed validation.
    const nativeOperationalLogins = Array.from(nativeOperationalPasswords, ([entry, {password, profiles}]) => ({
      loginKey: entry.loginKey, loginMode: entry.loginMode, passwordHash: password ? hashPassword(password) : null, originalMonitorProfiles: profiles
    }));

    const existingEntries =
      await repository.listParticipantRosterEntriesByWorkspace(
        workspace.tenantId,
        workspace.workspaceId
      );
    const entriesByLoginKey = new Map(
      existingEntries.map(entry => [entry.loginKey, entry])
    );
    let importedCount = 0;
    let updatedCount = 0;

    for (const { parsedEntry, validFrom, validTo } of normalizedParsedEntries) {
      const existingEntry = entriesByLoginKey.get(parsedEntry.loginKey);
      const participantRosterEntry: ParticipantRosterEntry = {
        participantRosterEntryId:
          existingEntry?.participantRosterEntryId ?? idGenerator(),
        tenantId: workspace.tenantId,
        workspaceId: workspace.workspaceId,
        loginKey: parsedEntry.loginKey,
        ...(nativeEntries.has(parsedEntry) ? {
          originalLoginIdentity: true as const,
          originalStudyMonitorMembership: input.physicalRoster ? 'physical' as const : null
        } : {}),
        executionMode:
          parsedEntry.executionMode ??
          existingEntry?.executionMode ??
          defaultParticipantExecutionMode,
        groupKey: parsedEntry.groupKey,
        ...(typeof parsedEntry.groupLabel === "string"
          ? { groupLabel: parsedEntry.groupLabel }
          : {}),
        bookletKey: parsedEntry.bookletKey,
        ...(parsedEntry.bookletKeys?.length
          ? { bookletKeys: parsedEntry.bookletKeys }
          : {}),
        ...(parsedEntry.bookletStatePresets
          ? { bookletStatePresets: parsedEntry.bookletStatePresets }
          : {}),
        ...(parsedEntry.bookletAssignments?.length
          ? { bookletAssignments: parsedEntry.bookletAssignments }
          : {}),
        displayName: parsedEntry.displayName,
        passwordRequired: Boolean(parsedEntry.password),
        validFrom,
        validTo,
        validForMinutes: parsedEntry.validForMinutes ?? null,
        customTexts: parsedEntry.customTexts ?? {},
        viewSettings: parsedEntry.viewSettings ?? {},
        ...(parsedEntry.originalAssetAssignmentLayers?{originalAssetAssignmentLayers:parsedEntry.originalAssetAssignmentLayers}:{}),
        ...(parsedEntry.assetAssignments &&
        Object.keys(parsedEntry.assetAssignments).length > 0
          ? { assetAssignments: parsedEntry.assetAssignments }
          : {}),
        importedAt: now()
      };

      if (!input.physicalRoster && originalStudyMonitorLockable(participantRosterEntry)) {
        participantRosterEntry.originalStudyMonitorMembership = originalStudyMonitorDefinition(participantRosterEntry);
      }

      await repository.saveParticipantRosterEntry(
        participantRosterEntry,
        parsedEntry.password ? hashPassword(parsedEntry.password) : null,
        input.authority
      );
      entriesByLoginKey.set(parsedEntry.loginKey, participantRosterEntry);
      if (existingEntry) {
        updatedCount += 1;
      } else {
        importedCount += 1;
      }
    }

    const participantSessions =
      await repository.listParticipantSessionsByWorkspace(
        workspace.tenantId,
        workspace.workspaceId
      );
    const accessStartedAtByLoginAndCode = new Map<string, string>();
    for (const participantSession of participantSessions) {
      const accessKey = `${participantSession.loginKey}\u0000${participantSession.participantCode ?? ""}`;
      const currentStartedAt = accessStartedAtByLoginAndCode.get(accessKey);
      if (
        !currentStartedAt ||
        participantSession.createdAt.localeCompare(currentStartedAt) < 0
      ) {
        accessStartedAtByLoginAndCode.set(accessKey, participantSession.createdAt);
      }
    }
    for (const participantSession of participantSessions) {
      const rosterEntry = entriesByLoginKey.get(participantSession.loginKey);
      if (!rosterEntry) {
        continue;
      }
      const validUntil = resolveParticipantSessionValidUntil(
        rosterEntry,
        accessStartedAtByLoginAndCode.get(
          `${participantSession.loginKey}\u0000${participantSession.participantCode ?? ""}`
        ) ?? participantSession.createdAt
      );
      if (validUntil !== participantSession.validUntil) {
        await repository.updateParticipantSessionValidity({participantSessionId: participantSession.participantSessionId,
          tenantId: participantSession.tenantId, workspaceId: participantSession.workspaceId, validUntil}, input.authority);
      }
    }

    // A direct participant-only import carries no native operational roster.
    // Preserve the current credential projection without rebuilding it from XML.
    const preserveExistingNativeLogins = input.sourcePackageId === undefined &&
      nativeEntries.size === 0 && operationalLoginCandidates.length === 0;
    const registered = await repository.replaceOperationalLoginMigrationCandidatesByWorkspace(
      workspace.tenantId,
      workspace.workspaceId,
      operationalLoginCandidates,
      nativeOperationalLogins,
      input.physicalRoster?.revision,
      preserveExistingNativeLogins,
      input.authority
    );
    if (!registered) throw physicalRosterConflict();

    const migrationOnly = parsedEntries.length === 0;
    await recordWorkspaceActivity({
      tenantId: workspace.tenantId,
      workspaceId: workspace.workspaceId,
      eventType: "participant_roster_imported",
      subjectType: "workspace",
      subjectId: workspace.workspaceId,
      summary: migrationOnly
        ? `Classified ${importedOperationalLoginCandidates.length} operational login candidate${importedOperationalLoginCandidates.length === 1 ? "" : "s"} for explicit account migration.`
        : `Imported ${importedCount} and updated ${updatedCount} participant roster entries.`,
      details: {
        importedCount,
        updatedCount,
        parsedCount: parsedEntries.length,
        migrationOnly,
        operationalLoginCandidateCount: importedOperationalLoginCandidates.length,
        ...(input.sourcePackageId
          ? {
              sourcePackageId: input.sourcePackageId,
              importJobId: input.importJobId ?? null,
              sourceFileNames: input.rosterDocuments.map(
                rosterDocument => rosterDocument.sourceFileName
              )
            }
          : {})
      }
    }, input.authority);

    return {
      importedCount,
      updatedCount,
      operationalLoginCandidates: importedOperationalLoginCandidates,
      items: buildParticipantRosterReadItems(
        Array.from(entriesByLoginKey.values()),
        await getActiveWorkspaceRelease(
          repository,
          workspace.tenantId,
          workspace.workspaceId
        )
      )
    };
  };

  const { recordAdminAuditEvent } = createAdminAudit({ repository, idGenerator, now });

  const sourcePackageImportConflict = (mode: SourcePackageImportAttempt["mode"]) => new FirstSliceError(
    409,
    mode === "retry" ? "source_package_retry_not_allowed" : "source_package_import_conflict",
    mode === "retry"
      ? "This source package changed or another import is in progress. Refresh the source package before retrying."
      : "This source package changed or another import is in progress. Refresh the source package before importing again."
  );

  const readSourcePackageImportDraft = async (workspace: Workspace, sourcePackageId: string) => {
    // Capture history before the source so a completed import with identical
    // source bytes still invalidates a competing attempt.
    const events = await repository.listWorkspaceActivityEventsByWorkspace(
      workspace.tenantId, workspace.workspaceId, sourcePackageImportActivityTypes
    );
    const source = await requireSourcePackage(repository, sourcePackageId);
    if (source.tenantId !== workspace.tenantId || source.workspaceId !== workspace.workspaceId) {
      throw new FirstSliceError(
        409,
        "source_package_workspace_mismatch",
        `Source package '${sourcePackageId}' does not belong to workspace '${workspace.workspaceKey}'.`
      );
    }
    return { source, expectedImportActivityIds: sourcePackageImportActivityIds(source.sourcePackageId, events) };
  };

  const startSourcePackageImport = (
    draft: Pick<SourcePackageImportAttempt, "source" | "expectedImportActivityIds">,
    mode: SourcePackageImportAttempt["mode"],
    authority?: OriginalWorkspaceWriteAuthority
  ): SourcePackageImportAttempt => ({
    ...draft,
    mode,
    job: {
      importJobId: idGenerator(),
      tenantId: draft.source.tenantId,
      workspaceId: draft.source.workspaceId,
      sourcePackageId: draft.source.sourcePackageId,
      status: "running",
      createdAt: now(),
      finishedAt: null,
      diagnostics: [createImportDiagnostic(
        sourcePackageImportReservationCode,
        mode === "retry" ? "Import retry in progress." : "Import in progress.",
        "warning",
        originalImportReservationDetails(authority?.fileMutationId)
      )]
    }
  });

  const createImportJobWithRelease = async (input: {
    tenantKey: string;
    workspaceKey: string;
    sourcePackageId: string;
    dependencySourcePackageIds?: string[];
    dependencySelectionRevision?: string;
  }, options: {
    currentWorkspaceFilesOnly?: boolean;
    authority?: OriginalWorkspaceWriteAuthority;
    retry?: {
      workspace: Workspace;
      attempt: SourcePackageImportAttempt;
      correctedSource: SourcePackage;
    };
  } = {}): Promise<CreateImportJobResult & { retrySourcePackage?: SourcePackage }> => {
    if (
      input.dependencySourcePackageIds !== undefined &&
      (!Array.isArray(input.dependencySourcePackageIds) ||
        input.dependencySourcePackageIds.length > 100 ||
        input.dependencySourcePackageIds.some(
          sourcePackageId =>
            typeof sourcePackageId !== "string" || !sourcePackageId.trim()
        ))
    ) {
      throw new FirstSliceError(
        400,
        "source_document_workspace_dependency_selection_invalid",
        "dependencySourcePackageIds must contain at most 100 non-empty source package ids."
      );
    }
    const dependencySourcePackageIds = (
      input.dependencySourcePackageIds ?? []
    ).map(sourcePackageId => sourcePackageId.trim());
    if (
      input.dependencySelectionRevision !== undefined &&
      (typeof input.dependencySelectionRevision !== "string" ||
        !/^sha256:[a-f0-9]{64}$/.test(input.dependencySelectionRevision))
    ) {
      throw new FirstSliceError(
        400,
        "source_document_workspace_dependency_selection_revision_invalid",
        "dependencySelectionRevision must be a sha256 revision returned by the dependency ambiguity diagnostic."
      );
    }
    if (
      new Set(dependencySourcePackageIds).size !==
      dependencySourcePackageIds.length
    ) {
      throw new FirstSliceError(
        400,
        "source_document_workspace_dependency_selection_duplicate",
        "dependencySourcePackageIds must not contain duplicates."
      );
    }
    if (dependencySourcePackageIds.includes(input.sourcePackageId.trim())) {
      throw new FirstSliceError(
        400,
        "source_document_workspace_dependency_selection_root",
        "dependencySourcePackageIds must not contain the root sourcePackageId."
      );
    }
    const { retry, authority } = options;
    const workspace = retry?.workspace ?? await requireWorkspace(
      repository,
      input.tenantKey,
      input.workspaceKey
    );
    const attempt = retry?.attempt ?? startSourcePackageImport(
      await readSourcePackageImportDraft(workspace, input.sourcePackageId), "import", authority
    );
    let sourcePackage = retry?.correctedSource ?? attempt.source;
    let dependency: { source: SourcePackage; event: WorkspaceActivityEvent; expectedRevision: string } | undefined;
    let standaloneImportResolution = buildRuntimeSnapshot(sourcePackage, xmlValidationContext);
    const sourceDocumentRejected = xmlValidationContext.profile === "original-19" &&
      standaloneImportResolution.diagnostics.some(diagnostic =>
        diagnostic.severity === "error" && diagnostic.code !== "source_document_runtime_structure_invalid");
    let workspaceDependencyDiagnostic: ImportJobDiagnostic | null = null;
    if (
      !sourceDocumentRejected &&
      (standaloneImportResolution.runtimeSnapshot ||
        readStandaloneTestcenterFileIdentity(sourcePackage)?.fileType ===
          "Testtakers")
    ) {
      const [workspaceSourcePackages, workspaceActivityEvents] =
        await Promise.all([
          repository.listSourcePackagesByWorkspace(
            workspace.tenantId,
            workspace.workspaceId
          ),
          repository.listWorkspaceActivityEventsByWorkspace(
            workspace.tenantId,
            workspace.workspaceId
          )
        ]);
      const currentSources = selectCurrentWorkspaceFiles(workspaceSourcePackages, workspaceActivityEvents)
        .filter(source => !options.currentWorkspaceFilesOnly || source.status !== 'rejected');
      const originalRosterChoices = options.currentWorkspaceFilesOnly && sourcePackage.fileName.startsWith('Testtakers/')
        ? readOriginalRosterDependencyChoices(currentSources,workspaceActivityEvents) : undefined;
      const workspaceDependencyResolution =
        resolveWorkspaceDependencySourcePackages({
          rootSourcePackage: sourcePackage,
          workspaceSourcePackages: currentSources,
          originalRosterChoices,
          analysis: createWorkspaceDependencyAnalysis(xmlValidationContext.profile, literalResourceUnits(workspaceActivityEvents)),
          dependencySourcePackageIds,
          dependencySelectionRevision: input.dependencySelectionRevision,
          originalFileIds: options.currentWorkspaceFilesOnly === true,
          xmlSchemaProfile: xmlValidationContext.profile
        });
      if (workspaceDependencyResolution.status === "blocked") {
        workspaceDependencyDiagnostic = workspaceDependencyResolution.diagnostic;
      }
      if (workspaceDependencyResolution.status === "resolved") {
        const { archive, members } = assembleSourcePackageArchive(
          workspaceDependencyResolution.sourcePackages,
          options.currentWorkspaceFilesOnly === true
        );
        const sourceBaseName = (sourcePackage.fileName
          .replace(/\\/g, "/")
          .split("/")
          .at(-1) ?? sourcePackage.fileName)
          .replace(/\.[^.]+$/, "")
          .trim() || "workspace-source";
        const dependencySnapshot: SourcePackage = {
          sourcePackageId: idGenerator(),
          tenantId: workspace.tenantId,
          workspaceId: workspace.workspaceId,
          fileName: `${sourceBaseName}.workspace-dependencies.zip`,
          mediaType: "application/zip",
          contentStructure: null,
          sourceDocument: `data:application/zip;base64,${archive.toString("base64")}`,
          status: "uploaded",
          uploadedAt: now()
        };
        const assemblyActivityEvent: WorkspaceActivityEvent = {
          activityEventId: idGenerator(),
          tenantId: workspace.tenantId,
          workspaceId: workspace.workspaceId,
          eventType: "source_package_assembled",
          actorId: null,
          subjectType: "source_package",
          subjectId: dependencySnapshot.sourcePackageId,
          occurredAt: now(),
          summary: `Workspace dependencies for '${sourcePackage.fileName}' resolved into immutable package '${dependencySnapshot.fileName}'.`,
          details: {
            fileName: dependencySnapshot.fileName,
            sizeBytes: archive.length,
            assemblyMode: "workspace_dependencies",
            rootSourcePackageId: sourcePackage.sourcePackageId,
            dependencySourcePackageIds,
            sourcePackages: members.map(member => ({
              sourcePackageId: member.sourcePackageId,
              fileName: member.fileName,
              sizeBytes: member.bytes.length
            }))
          }
        };
        dependency = {
          source: dependencySnapshot,
          event: assemblyActivityEvent,
          expectedRevision: createWorkspaceSourcePackageReferenceRevision({
            sourcePackages: workspaceSourcePackages,
            activityEvents: workspaceActivityEvents
          })
        };
        sourcePackage = dependencySnapshot;
        standaloneImportResolution = buildRuntimeSnapshot(sourcePackage, xmlValidationContext);
      }
    }

    const timestamp = now();
    const importJob: ImportJob = {
      ...attempt.job,
      sourcePackageId: sourcePackage.sourcePackageId,
      status: "completed",
      diagnostics: []
    };
    const importResolution: {
      runtimeSnapshot: ContentReleaseRuntimeSnapshot | null;
      diagnostics: ImportJobDiagnostic[];
      acceptedZipEntryPaths?: string[];
    } = workspaceDependencyDiagnostic
      ? {
          runtimeSnapshot: null,
          diagnostics: [workspaceDependencyDiagnostic]
        }
      : standaloneImportResolution;

    let reservationRequested = false;
    const persistImportOutcome = async (
      job: ImportJob,
      updatedSource: SourcePackage,
      contentRelease: ContentRelease | null,
      activity: Parameters<typeof buildWorkspaceActivity>[0]
    ): Promise<SourcePackage | undefined> => {
      const root = dependency
        ? (retry ? { ...retry.correctedSource, status: updatedSource.status } : attempt.source)
        : updatedSource;
      const activityEvents = [];
      if (dependency && !reservationRequested) activityEvents.push(dependency.event);
      activityEvents.push(buildWorkspaceActivity(dependency ? {
        ...activity,
        details: { ...activity.details, rootSourcePackageId: root.sourcePackageId }
      } : activity));
      if (retry) activityEvents.push(buildWorkspaceActivity({
        tenantId: workspace.tenantId,
        workspaceId: workspace.workspaceId,
        eventType: "source_package_import_retried",
        subjectType: "source_package",
        subjectId: root.sourcePackageId,
        summary: `Import retried for '${root.fileName}'.`,
        details: {
          importJobId: job.importJobId,
          stagedContentReleaseId: contentRelease?.contentReleaseId ?? null
        }
      }));
      const committed = await repository.mutateSourcePackageImport({
        kind: "complete",
        attempt,
        checkedAt: now(),
        requiresReservation: reservationRequested,
        updatedSource: root,
        ...(dependency ? {
          dependencySnapshot: updatedSource,
          ...(reservationRequested
            ? { reservedDependencySource: dependency.source }
            : { expectedDependencyRevision: dependency.expectedRevision })
        } : {}),
        importJob: job,
        contentRelease,
        activityEvents
      }, authority);
      if (!committed) throw sourcePackageImportConflict(attempt.mode);
      return retry ? root : undefined;
    };

    const failImport = async (
      diagnostics: ImportJobDiagnostic[]
    ): Promise<CreateImportJobResult & { retrySourcePackage?: SourcePackage }> => {
      const failedImportJob: ImportJob = {
        ...importJob,
        status: "failed",
        finishedAt: timestamp,
        diagnostics
      };

      const retrySourcePackage = await persistImportOutcome(failedImportJob, {
        ...sourcePackage,
        status: "rejected"
      }, null, {
        tenantId: workspace.tenantId,
        workspaceId: workspace.workspaceId,
        eventType: "import_job_failed",
        subjectType: "import_job",
        subjectId: failedImportJob.importJobId,
        summary: `Import failed for '${sourcePackage.fileName}'.`,
        details: {
          sourcePackageId: sourcePackage.sourcePackageId,
          diagnostics: failedImportJob.diagnostics
        }
      });

      return {
        importJob: failedImportJob,
        stagedContentRelease: null,
        ...(retrySourcePackage ? { retrySourcePackage } : {})
      };
    };

    const rosterDocuments = importResolution.runtimeSnapshot
      ? extractTesttakersRosterDocumentsFromZipSourcePackage(
        sourcePackage,
        importResolution.acceptedZipEntryPaths
          ? new Set(
              importResolution.acceptedZipEntryPaths.map(
                zipEntryPathIdentity
              )
            )
          : undefined
      ) : [];
    try {
      // The existing dependency reservation is needed by ordinary imports and
      // by roster imports, which write participants before the final outcome.
      if (rosterDocuments.length > 0 || (dependency && !retry)) {
        reservationRequested = true;
        if (!await repository.mutateSourcePackageImport({ kind: "reserve", attempt, checkedAt: now() }, authority)) {
          throw sourcePackageImportConflict(attempt.mode);
        }
        if (dependency && !await repository.reserveSourcePackageAssembly({
          assembledSourcePackage: dependency.source,
          assemblyActivityEvent: dependency.event,
          expectedWorkspaceSourcePackageReferenceRevision: dependency.expectedRevision,
          authority
        })) {
          throw retry ? sourcePackageImportConflict(attempt.mode) : new FirstSliceError(
            409,
            "source_document_workspace_dependency_snapshot_conflict",
            "Workspace dependencies changed while the immutable package was being prepared. Refresh the source packages and retry the import."
          );
        }
      }
      if (!importResolution.runtimeSnapshot) return await failImport(importResolution.diagnostics);
      let participantRosterImport: ParticipantRosterImportSummary | undefined;
      if (rosterDocuments.length > 0) {
        try {
          // Loose files are validated and imported one at a time. Their
          // operational credentials replace a workspace-wide index, so include
          // the other current physical sources without importing them as part
          // of this job or rewriting their participant rows.
          let physicalRoster: Parameters<typeof importParticipantRosterDocumentsForWorkspace>[0]['physicalRoster'];
          const root = attempt.source;
          if (options.currentWorkspaceFilesOnly && root.fileName.startsWith('Testtakers/')) {
            const {documents, revision} = await readPhysicalRoster(workspace);
            if (!documents.some(document => document.sourcePackageId === root.sourcePackageId)) {
              throw physicalRosterConflict();
            }
            physicalRoster = {revision, siblingDocuments: documents.filter(
              document => document.sourcePackageId !== root.sourcePackageId)};
          }
          const rosterImport =
            await importParticipantRosterDocumentsForWorkspace({
              tenantKey: input.tenantKey,
              workspaceKey: input.workspaceKey,
              rosterDocuments,
              sourcePackageId: sourcePackage.sourcePackageId,
              importJobId: importJob.importJobId,
              physicalRoster,
              authority
            });
          participantRosterImport = {
            sourceFileNames: rosterDocuments.map(
              rosterDocument => rosterDocument.sourceFileName
            ),
            importedCount: rosterImport.importedCount,
            updatedCount: rosterImport.updatedCount,
            operationalLoginCandidateCount:
              rosterImport.operationalLoginCandidates.length
          };
        } catch (error) {
          if (!(error instanceof FirstSliceError) || error.errorCode === 'workspace_file_roster_conflict' ||
              error.errorCode === 'original_workspace_file_mutation_blocked') {
            throw error;
          }
          return await failImport([
            createImportDiagnostic(
              "source_document_testtakers_import_failed",
              `Testtakers import failed compatibility validation (${error.errorCode}).`
            )
          ]);
        }
      }

      const completedImportJob: ImportJob = {
        ...importJob,
        status: "completed",
        finishedAt: timestamp,
        diagnostics: importResolution.diagnostics
      };
      if (importResolution.runtimeSnapshot.bookletEntries.length === 0) {
        const systemCheckCount =
          importResolution.runtimeSnapshot.systemCheckEntries?.length ?? 0;
        const retrySourcePackage = await persistImportOutcome(completedImportJob, {
          ...sourcePackage,
          contentStructure: {
            bookletEntries: [],
            ...(importResolution.runtimeSnapshot.playerEntries?.length
              ? {
                  playerEntries: importResolution.runtimeSnapshot.playerEntries
                }
              : {}),
            systemCheckEntries:
              importResolution.runtimeSnapshot.systemCheckEntries ?? []
          },
          status: "accepted"
        }, null, {
          tenantId: workspace.tenantId,
          workspaceId: workspace.workspaceId,
          eventType: "import_job_completed",
          subjectType: "import_job",
          subjectId: completedImportJob.importJobId,
          summary: systemCheckCount > 0
            ? `System-check definition import completed for '${sourcePackage.fileName}'.`
            : `Import completed for '${sourcePackage.fileName}' without a content release.`,
          details: {
            sourcePackageId: sourcePackage.sourcePackageId,
            contentReleaseId: null,
            systemCheckCount,
            acceptedZipEntryPaths:
              importResolution.acceptedZipEntryPaths ?? null,
            diagnostics: completedImportJob.diagnostics
          }
        });
        return {
          importJob: completedImportJob,
          stagedContentRelease: null,
          ...(retrySourcePackage ? { retrySourcePackage } : {}),
          ...(participantRosterImport ? { participantRosterImport } : {})
        };
      }
      const stagedContentRelease: ContentRelease = {
        contentReleaseId: idGenerator(),
        tenantId: workspace.tenantId,
        workspaceId: workspace.workspaceId,
        importJobId: completedImportJob.importJobId,
        releaseLabel: `${sourcePackage.fileName} import`,
        runtimeSnapshot: importResolution.runtimeSnapshot,
        status: "staged",
        createdAt: timestamp,
        activatedAt: null
      };

      const retrySourcePackage = await persistImportOutcome(completedImportJob, {
        ...sourcePackage,
        status: "accepted"
      }, stagedContentRelease, {
        tenantId: workspace.tenantId,
        workspaceId: workspace.workspaceId,
        eventType: "import_job_completed",
        subjectType: "import_job",
        subjectId: completedImportJob.importJobId,
        summary: `Import completed for '${sourcePackage.fileName}'.`,
        details: {
          sourcePackageId: sourcePackage.sourcePackageId,
          contentReleaseId: stagedContentRelease.contentReleaseId,
          participantRosterImport: participantRosterImport ?? null,
          acceptedZipEntryPaths:
            importResolution.acceptedZipEntryPaths ?? null,
          diagnostics: completedImportJob.diagnostics
        }
      });

      return {
        importJob: completedImportJob,
        stagedContentRelease,
        ...(retrySourcePackage ? { retrySourcePackage } : {}),
        ...(participantRosterImport ? { participantRosterImport } : {})
      };
    } catch (error) {
      if (reservationRequested) {
        await repository.mutateSourcePackageImport({ kind: "cancel", attempt });
      }
      throw error;
    }
  };

  const systemCheckCatalog = createSystemCheckCatalog({
    repository,
    workspaceFiles,
    listRuntimeContentReleases,
    projectWorkspaceFile: projectOriginalWorkspaceFile
  });
  const { currentSystemCheckFiles, requireWorkspaceSystemCheck } = systemCheckCatalog;

  const systemCheckReports = createSystemCheckReports({ repository, participantAccessTimeZone });
  const {
    normalizeSystemCheckReportEntries,
    formatLegacySystemCheckDate,
    legacySystemCheckFileData,
    readSystemCheckReportRecords,
    readSystemCheckReports,
    buildSystemCheckReportStatistics,
    exportSystemCheckReportsCsv,
    exportSystemCheckReportsJson
  } = systemCheckReports;

  const requireParticipantContentRelease = async (person: ParticipantSession): Promise<ContentRelease> => {
    if (person.contentReleaseId !== null) return requireRuntimeContentRelease(repository, person.contentReleaseId);
    if (person.originalLoginKey === undefined) throw new FirstSliceError(409, 'participant_content_unbound', 'Canonical participant content is missing.');
    const active = await getActiveWorkspaceRelease(repository, person.tenantId, person.workspaceId);
    if (!active) throw new FirstSliceError(409, 'workspace_has_no_active_content_release', 'No active content is available for a Test.');
    return requireRuntimeContentRelease(repository, active.contentReleaseId);
  };

  const launchParticipantRun = async (
    input: Parameters<FirstSliceServices["participantRuntime"]["launch"]>[0],
    deferExistingActivation = false
  ): Promise<TestRun> => {
    const browserControllerLifecycle = usesBrowserControllerLifecycle(input.controllerLifecycle);
    const participantSessionId = normalizeParticipantSessionId(
      input.participantSessionId
    );
    const participantSession = await requireAccessibleParticipantSession(
      participantSessionId
    );
    const activateSession = async (testRun: TestRun): Promise<TestRun> => {
      try {
        const result = await repository.activateParticipantController({ testRunId: testRun.testRunId,
          participantSessionId, tenantId: testRun.tenantId, workspaceId: testRun.workspaceId,
          contentReleaseId: testRun.contentReleaseId, activatedAt: now() });
        if (!result) throw new FirstSliceError(409, "participant_controller_scope_changed", "The controller's parent scope changed during entry.");
        return result.testRun;
      } catch (error) {
        if (error instanceof ParticipantControllerActivationError) throw new FirstSliceError(error.statusCode, error.errorCode, error.message);
        throw error;
      }
    };
    const contentRelease = await requireParticipantContentRelease(participantSession);

    const requestedBookletKey = normalizeOptionalRuntimeBookletKey(
      input.bookletKey
    );
    const rosterEntry = await findParticipantRosterEntryByLoginKey(
      repository,
      participantSession.tenantId,
      participantSession.workspaceId,
      participantSession.loginKey
    );
    const assignedBookletKeys = [
      ...new Set(
        getParticipantCodeBookletAssignments(
          rosterEntry,
          participantSession.participantCode
        ).map(assignment => assignment.bookletKey)
      )
    ];
    const testRuns = (
      await repository.listTestRunsByParticipantSessionId(
        participantSession.participantSessionId
      )
    ).map(normalizeTestRun);
    testRuns.sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));
    const runtimeBooklets = buildParticipantRuntimeBooklets({
      contentRelease,
      participantRosterEntry: rosterEntry,
      participantCode: participantSession.participantCode,
      testRuns
    });
    const selectedRuntimeBooklet = requestedBookletKey
      ? runtimeBooklets.find(booklet => booklet.bookletKey === requestedBookletKey) ??
        runtimeBooklets.find(
          booklet => booklet.sourceBookletKey === requestedBookletKey &&
            (booklet.status === "in_progress" || booklet.status === "locked")
        ) ??
        runtimeBooklets.find(
          booklet =>
            booklet.sourceBookletKey === requestedBookletKey &&
            booklet.status === "available"
        ) ?? runtimeBooklets.find(booklet => booklet.sourceBookletKey === requestedBookletKey)
      : runtimeBooklets.find(booklet => booklet.bookletKey ===
          testRuns.find(run => run.status !== "completed")?.bookletAssignmentKey) ??
        runtimeBooklets.find(booklet => booklet.status === "available");
    // Source can reopen an already owned Test after its code bucket changes.
    // This does not grant a new Test or repopulate the current assignment list.
    const retainedNativeRun = participantSession.originalLoginKey !== undefined && requestedBookletKey && !selectedRuntimeBooklet
      ? testRuns.find(run => (run.bookletAssignmentKey ?? run.bookletKey) === requestedBookletKey &&
        run.tenantId === participantSession.tenantId && run.workspaceId === participantSession.workspaceId &&
        run.contentReleaseId === contentRelease.contentReleaseId) : undefined;
    if (requestedBookletKey && (assignedBookletKeys.length > 0 || rosterEntry?.originalLoginIdentity) && !selectedRuntimeBooklet && !retainedNativeRun) {
      throw new FirstSliceError(
        403,
        "booklet_not_assigned",
        `Booklet assignment '${requestedBookletKey}' is not assigned to participant '${participantSession.loginKey}'.`
      );
    }
    const effectiveBookletKey =
      selectedRuntimeBooklet?.sourceBookletKey || retainedNativeRun?.bookletKey || requestedBookletKey || "";
    const bookletSource = requestedBookletKey
      ? "request"
      : assignedBookletKeys.length > 0
        ? "participant_roster"
        : "active_release_default";
    const selectedBooklet = contentRelease.runtimeSnapshot.bookletEntries.find(
      booklet => booklet.bookletKey === effectiveBookletKey
    );

    if (effectiveBookletKey && !selectedBooklet) {
      throw new FirstSliceError(
        404,
        "booklet_not_found",
        `Booklet '${effectiveBookletKey}' was not found in active content release '${contentRelease.contentReleaseId}'.`
      );
    }
    if (selectedRuntimeBooklet?.status === "completed") {
      throw new FirstSliceError(
        409,
        "booklet_already_completed",
        `Booklet '${effectiveBookletKey}' is already completed in participant session '${participantSessionId}'.`
      );
    }
    if (!selectedBooklet) {
      throw new FirstSliceError(
        409,
        participantSession.status === "closed"
          ? "participant_session_closed"
          : "participant_session_has_no_available_booklet",
        participantSession.status === "closed"
          ? `Participant session '${participantSessionId}' is already closed.`
          : `Participant session '${participantSessionId}' has no available booklet.`
      );
    }

    const existingRun = retainedNativeRun ?? testRuns.find(run =>
      (participantSession.originalLoginKey !== undefined
        ? sameOriginalTestName(run.originalResultState?.bookletName ?? run.bookletAssignmentKey ?? run.bookletKey, selectedRuntimeBooklet?.bookletKey ?? selectedBooklet.bookletKey)
        : (run.bookletAssignmentKey ?? run.bookletKey) === (selectedRuntimeBooklet?.bookletKey ?? selectedBooklet.bookletKey)));
    if (existingRun && !(participantSession.originalLoginKey !== undefined && existingRun.status === "created")) {
      requireParticipantTestRunUnlocked(existingRun);
      if (existingRun.status === "completed") {
        throw new FirstSliceError(409, "booklet_already_completed",
          `Booklet '${effectiveBookletKey}' is already completed in participant session '${participantSessionId}'.`);
      }
      return deferExistingActivation ? existingRun : activateSession(existingRun);
    }

    const timestamp = now();
    const executionMode = resolveParticipantExecutionMode(
      participantSession.executionMode ?? rosterEntry?.executionMode
    );
    const initialTestRun = withEvaluatedBookletStates(selectedBooklet, {
      testRunId: idGenerator(),
      participantSessionId: participantSession.participantSessionId,
      tenantId: participantSession.tenantId,
      workspaceId: participantSession.workspaceId,
      contentReleaseId: contentRelease.contentReleaseId,
      bookletKey: selectedBooklet.bookletKey,
      executionMode: executionMode.mode,
      bookletAssignmentKey:
        selectedRuntimeBooklet?.bookletKey ?? selectedBooklet.bookletKey,
      presetBookletStates: selectedRuntimeBooklet?.statePreset ?? {},
      status: "running",
      locked: false,
      currentUnitKey: null,
      unitResponses: {},
      originalResultState: {lastOpenedAt: null, lastTestStateAt: null, hasTestState: false,
        ...(participantSession.originalLoginKey === undefined ? {} : {
          bookletName: selectedRuntimeBooklet?.bookletKey ?? selectedBooklet.bookletKey,
          bookletLabel: selectedBooklet.originalBookletLabel ?? selectedBooklet.displayLabel
        })},
      unlockedTestletKeys: [],
      monitorNavigationUnlocked: false,
      testletTimers: {},
      lockedTestletKeys: [],
      lockedUnitKeys: [],
      createdAt: timestamp,
      updatedAt: timestamp,
      completedAt: null
    });
    const firstUnit = resolveVisibleBookletUnits(
      selectedBooklet,
      initialTestRun
    )[0];
    const firstUnitRequiresCode = (firstUnit?.testletPath ?? []).some(
      testletKey =>
        Boolean(
          selectedBooklet.testletEntries?.find(
            testlet => testlet.testletKey === testletKey
          )?.restrictions?.codeToEnter?.code
        )
    );
    const testRun: TestRun = {
      ...initialTestRun,
      currentUnitKey: firstUnitRequiresCode
        ? null
        : firstUnit?.unitKey ?? null
    };
    const initializeEntry = (context: ParticipantRunMutationContext) => {
        const currentParent = context.participantSession;
        if (currentParent.participantCode !== participantSession.participantCode ||
          resolveParticipantExecutionMode(currentParent.executionMode ?? rosterEntry?.executionMode).mode !== executionMode.mode) {
          throw new FirstSliceError(409, "participant_entry_changed",
            "Participant code or execution mode changed before the new Run could start.");
        }
        // Read eligibility and start the timer only after acquiring the parent's
        // reservation lock. A losing candidate never initializes any artifacts.
        const activatedAt = now();
        requireParticipantTestRunUnlocked(context.testRun);
        const enteringRun = context.testRun.status === "created" ? withEvaluatedBookletStates(selectedBooklet,
          {...context.testRun, status: "running", currentUnitKey: context.testRun.currentUnitKey ?? testRun.currentUnitKey}) : context.testRun;
        const activation = prepareParticipantControllerActivation({ ...enteringRun, activatedAt }, currentParent, enteringRun);
        if (!activation) throw new FirstSliceError(409, "participant_controller_scope_changed",
          "The controller's parent scope changed during entry.");
        const activated = activateCurrentTestletTimer(contentRelease, normalizeTestRun(enteringRun), activatedAt);
        const freshRun = { ...activated.testRun, updatedAt: activatedAt };
        const entries: ParticipantTestLogEntryInput[] = [];
        const activityEvents: WorkspaceActivityEvent[] = [];
        if (activated.startedTestletKey) {
          if (executionMode.saveResponses) entries.push(buildTestletTimeLeftTestStateEntry(freshRun, activatedAt));
          const testletKey = activated.startedTestletKey;
          const timer = freshRun.testletTimers?.[testletKey];
          activityEvents.push(buildWorkspaceActivity({ tenantId: freshRun.tenantId, workspaceId: freshRun.workspaceId,
            eventType: "testlet_timer_started", subjectType: "test_run", subjectId: freshRun.testRunId,
            summary: `Timed block '${testletKey}' started for run '${freshRun.testRunId}'.`,
            details: { testletKey, durationSeconds: timer?.durationSeconds ?? null,
              expiresAt: timer?.expiresAt ?? null, currentUnitKey: freshRun.currentUnitKey } }));
        }
        if (executionMode.saveResponses) {
          if (!browserControllerLifecycle) entries.push({ key: "CONTROLLER", timeStamp: Date.parse(activatedAt), content: "RUNNING" });
          if (freshRun.currentUnitKey) entries.push({ key: "CURRENT_UNIT_ID", timeStamp: Date.parse(activatedAt), content: freshRun.currentUnitKey });
          if (Object.keys(freshRun.bookletStates ?? {}).length) entries.push(buildBookletStatesTestStateEntry(freshRun, activatedAt));
        }
        activityEvents.push(buildWorkspaceActivity({ tenantId: freshRun.tenantId, workspaceId: freshRun.workspaceId,
          eventType: "participant_session_resumed", subjectType: "test_run", subjectId: freshRun.testRunId,
          summary: `Participant session '${currentParent.participantSessionId}' started a run.`,
          details: { participantSessionId: currentParent.participantSessionId, bookletKey: freshRun.bookletKey,
            bookletAssignmentKey: freshRun.bookletAssignmentKey, currentUnitKey: freshRun.currentUnitKey, bookletSource } }));
        return { testRun: freshRun,
          testLogs: executionMode.saveResponses ? buildParticipantTestLogs({ testRun: freshRun, batches: [{ entries }] }) : [],
          activityEvents, controllerEntryActive: true, originalResultOpenedAt: activatedAt,
          ...(entries.length ? {originalResultTestStateAt: activatedAt} : {}),
          ...(activation.activated ? { participantSession: activation.participantSession } : {}) };
    };
    let reservation: Awaited<ReturnType<FirstSliceRepository["getOrCreateTestRunForAssignment"]>>;
    let enteredNativeCreated = false;
    try {
      reservation = await repository.getOrCreateTestRunForAssignment(testRun, initializeEntry);
      if (!reservation.created && reservation.testRun.status === "created" && participantSession.originalLoginKey !== undefined) {
        const entry = await repository.mutateParticipantRun(reservation.testRun, context =>
          context.testRun.status === "created" ? initializeEntry(context) : null);
        if (!entry) throw new FirstSliceError(409, "participant_controller_scope_changed", "The controller's parent scope changed during entry.");
        reservation = {...reservation, testRun: entry.testRun}; enteredNativeCreated = entry.applied;
      }
    } catch (error) {
      if (error instanceof ParticipantControllerActivationError) throw new FirstSliceError(error.statusCode, error.errorCode, error.message);
      throw error;
    }
    const effectiveTestRun = normalizeTestRun(reservation.testRun);
    requireParticipantTestRunUnlocked(effectiveTestRun);
    if (effectiveTestRun.status === "completed") {
      throw new FirstSliceError(409, "booklet_already_completed",
        `Booklet '${effectiveBookletKey}' is already completed in participant session '${participantSessionId}'.`);
    }
    return !reservation.created && !enteredNativeCreated && !deferExistingActivation ? activateSession(effectiveTestRun) : effectiveTestRun;
  };

  // Source loose files are typed by extension/root, never by a caller's MIME
  // hint or a supplied runtime structure. The decoded bytes remain unchanged.
  const projectWorkspaceFile = projectOriginalWorkspaceFile;
  const readWorkspaceZipEntry = (zip:Buffer,entry:ZipEntry,limit:number) =>
    readZipEntryBuffer(zip,entry,limit,true);
  const originalResourcePackages=createOriginalResourcePackages({decode:decodePersistedSourceDocument,
    entries:readZipEntries,read:readWorkspaceZipEntry,safe:isSafeRelativeArchivePath,normalize:normalizeZipEntryPath,
    comment:bytes=>{
      const offset=findZipEndOfCentralDirectoryOffset(bytes);
      return offset<0?'':bytes.subarray(offset+22,offset+22+bytes.readUInt16LE(offset+20)).toString('utf8');
    }});
  const originalTestFiles=createOriginalTestFiles({repository,project:projectWorkspaceFile,decode:decodePersistedSourceDocument,
    originalUiVersion:dependencies.originalUiVersion,
    readPackage:(source,path)=>originalResourcePackages.read(source,path)});
  const isRosterOnlyWorkspaceFile = (source:SourcePackage):boolean => {
    const file=projectWorkspaceFile(source);if(file.fileType!=='Testtakers'||file.sourceText===null)return false;
    const root=new DOMParser({onError(){}}).parseFromString(file.sourceText,'application/xml').documentElement;
    return Boolean(root&&collectTesttakersBookletReferences(root).length===0);
  };
  const importRosterOnlyWorkspaceFile = async (source:SourcePackage,scope:{tenantKey:string;workspaceKey:string}, authority?: OriginalWorkspaceWriteAuthority):Promise<ParticipantRosterImportSummary> => {
    const workspace=await requireWorkspace(repository,scope.tenantKey,scope.workspaceKey);
    const {documents: rosterDocuments, revision} = await readPhysicalRoster(workspace);
    if (!rosterDocuments.length) {
      if (!await repository.replaceOperationalLoginMigrationCandidatesByWorkspace(
        workspace.tenantId, workspace.workspaceId, [], [], revision, false, authority
      )) throw physicalRosterConflict();
      return {sourceFileNames: [], importedCount: 0, updatedCount: 0, operationalLoginCandidateCount: 0};
    }
    const imported = await importParticipantRosterDocumentsForWorkspace({...scope, sourcePackageId: source.sourcePackageId,
      rosterDocuments, physicalRoster: {revision}, authority});
    return{sourceFileNames:rosterDocuments.map(row=>row.sourceFileName),importedCount:imported.importedCount,updatedCount:imported.updatedCount,
      operationalLoginCandidateCount:imported.operationalLoginCandidates.length};
  };
  const validateWorkspaceFile = (source: SourcePackage, context = xmlValidationContext) => {
    const decoded = decodePersistedSourceDocument(source);
    if (source.sourceDocument === null || !decoded) throw new FirstSliceError(400,
      'workspace_file_document_invalid', 'A workspace file requires actual source bytes.');
    const file = projectWorkspaceFile(source);
    if (/\.itcr\.zip$/i.test(source.fileName)) originalResourcePackages.validate(source);
    if(file.fileType==='Resource'&&/\.html$/i.test(file.fileName)){
      const metadata=buildWorkspaceFileCatalog([file]).items[0]!;
      if(metadata.validationDiagnostics?.some(row=>row.severity==='error'))throw new FirstSliceError(400,'workspace_file_validation_failed','The file did not pass Testcenter metadata validation.',{diagnostics:metadata.validationDiagnostics});
    }
    if (/\.xml$/i.test(source.fileName)) {
      const diagnostics = [
        ...(/^data:/i.test(source.sourceDocument) ? validateXmlEncoding(decoded.bytes,file.sourceText ?? '',source.fileName,decoded.mediaType) : []),
        ...validateTestcenterXmlSourceDocument(file.sourceText ?? '',source.fileName,context)
      ];
      if (diagnostics.some(value=>value.severity==='error') || file.fileType==='Resource' || file.fileType==='Package') {
        throw new FirstSliceError(400,'workspace_file_validation_failed',
          'The file did not pass Testcenter XML validation.',{diagnostics});
      }
    }
    return file;
  };
  type UploadProjection = ReturnType<typeof createWorkspaceUploadProjector>;
  const checkWorkspaceFileDependencies = (source: SourcePackage, sources: SourcePackage[], events: WorkspaceActivityEvent[],
      options: {excludedId?: string; allowMissingCheckUnit?: boolean; project?: UploadProjection} = {}) => {
    const file = projectWorkspaceFile(source);
    const effective = selectCurrentWorkspaceFiles(sources,events)
      .filter(value=>value.status!=='rejected' && value.sourcePackageId!==options.excludedId);
    const literalUnits = literalResourceUnits(events).add(source.sourcePackageId);
    const project: UploadProjection = options.project ?? projectWorkspaceFile;
    const catalog = buildWorkspaceFileCatalog([...effective.map(project),file], {requireDependencies:true,literalUnits});
    const unresolved = catalog.items.find(value=>value.sourcePackageId===source.sourcePackageId)?.unresolvedReferences ?? [];
    // IQB accepts a new physical SysCheck before the referenced Unit arrives.
    // Never use this staging path for replacements or ambiguous references.
    if (options.allowMissingCheckUnit && !options.excludedId && file.fileType==='SysCheck' &&
        unresolved.length===1 && unresolved[0]!.relationship==='containsUnit' &&
        unresolved[0]!.candidateSourcePackageIds.length===0) return {awaitingUnit:true};
    if (unresolved.length) throw new FirstSliceError(409,'workspace_file_dependencies_unresolved',
      'The workspace file has missing or ambiguous dependencies.',{unresolvedReferences:unresolved});
    return {awaitingUnit:false};
  };
  const assertWorkspaceFileIdentity = (source: SourcePackage, sources: SourcePackage[], events: WorkspaceActivityEvent[],
      excludedId?: string, project: UploadProjection = projectWorkspaceFile, conflictingSiblings?: string[]) => {
    const identity=workspaceFileReplacementIdentity(projectWorkspaceFile(source));
    const name=source.fileName.split('/').at(-1)!;
    const occupied=identity.fileType==='Resource' && dependencies.originalUiVersion==='19.2'
      ? new Set(resourceStorageNames(name)) : null;
    const conflicts=new Set(conflictingSiblings);
    let duplicate: SourcePackage | undefined;
    // Recheck stored names against the same snapshot used for the write
    // reservation. A batch preflight alone cannot cover concurrent uploads.
    for (const value of selectCurrentWorkspaceFiles(sources,events)) {
      if (value.status==='rejected' || value.sourcePackageId===excludedId) continue;
      const current = project(value);
      if (current.fileType !== identity.fileType) continue;
      if (occupied) {
        const other=current.fileName.split('/').at(-1)!;
        if (other!==name && resourceStorageNames(other).some(path=>occupied.has(path))) conflicts.add(other);
      }
      const existing=workspaceFileReplacementIdentity(current);
      if ('widgetModel' in identity && 'widgetModel' in existing && identity.widgetModel === existing.widgetModel &&
          identity.moduleId !== existing.moduleId) {
        throw new FirstSliceError(409,'workspace_widget_model_conflict',
          'A different widget in this workspace already provides this model.',{model:identity.widgetModel});
      }
      if (existing.fileType===identity.fileType && existing.identifier===identity.identifier) {
        duplicate ??= value;
        if (!occupied) break;
      }
    }
    const storageConflict=conflicts.size ? resourceNameConflictMessage(conflicts) : undefined;
    if (duplicate) throw new FirstSliceError(409,'workspace_file_identifier_duplicate',
      'A current file of the same type already uses this identifier.',{conflictingSourcePackageId:duplicate.sourcePackageId,
        ...(storageConflict ? {storageConflict} : {})});
    if (storageConflict) throw new FirstSliceError(409,'workspace_resource_package_name_conflict',storageConflict);
  };
  const workspaceArchives=createOriginalWorkspaceArchives({decode:decodePersistedSourceDocument,
    originalUiVersion:dependencies.originalUiVersion,
    entries:readZipEntries,read:readWorkspaceZipEntry,
    safe:isSafeRelativeArchivePath,normalize:normalizeZipEntryPath});
  type WorkspaceUploadScope = {tenantKey:string; workspaceKey:string};
  type WorkspaceUploadMember = {entryName:string; fileName:string; bytes:Uint8Array; archiveOrigin?:WorkspaceArchiveOrigin; rejectPackage?:boolean};
  type WorkspaceUploadOptions = {archiveOrigin?:WorkspaceArchiveOrigin; authority?:OriginalWorkspaceWriteAuthority; project?:UploadProjection;
    conflictingSiblings?:string[];
    deferAvailability?:boolean; includeXmlSyntaxDetails?:boolean; allowMissingCheckUnit?:boolean; batchReport?:{reportedUnused:boolean}};
  const encodedWorkspaceDocument = (bytes:Uint8Array, mediaType:string) =>
    'data:'+mediaType+';base64,'+Buffer.from(bytes.buffer,bytes.byteOffset,bytes.byteLength).toString('base64');
  const archiveInput = (workspace:Workspace,fileName:string,mediaType:string,sourceDocument:string):SourcePackage => ({
    sourcePackageId:'unpersisted-archive-input',tenantId:workspace.tenantId,workspaceId:workspace.workspaceId,
    fileName,mediaType,sourceDocument,contentStructure:null,status:'uploaded',uploadedAt:now()
  });
  const readWorkspaceArchiveMembers = (archive:SourcePackage,reportPrefix='',iqbTraversal=false) => {
    const members=workspaceArchives.read(archive,iqbTraversal);
    const sha256=createHash('sha256').update(decodePersistedSourceDocument(archive)!.bytes).digest('hex');
    return {sha256,members:members.map(member=>({
      entryName:reportPrefix+member.entryName, fileName:member.entryName.split('/').at(-1)!, bytes:member.bytes,
      rejectPackage:member.rejectPackage,
      archiveOrigin:{archiveFileName:archive.fileName,archiveSha256:sha256,archiveEntryName:member.entryName,
        ...(member.modifiedAt?{archiveEntryModifiedAt:member.modifiedAt}:{})}
    }))};
  };
  const isWorkspaceArchive = (fileName:string) => /\.zip$/i.test(fileName)&&!/\.itcr\.zip$/i.test(fileName);
  const workspaceUploadOrder: WorkspaceFileType[]=['Resource','Unit','Booklet','Testtakers','SysCheck'];
  const uploadWorkspaceMembers = async (workspace:Workspace,scope:WorkspaceUploadScope,members:WorkspaceUploadMember[],
      multipart?:{authority?:OriginalWorkspaceWriteAuthority}):Promise<WorkspaceArchiveUploadReport['entries']> => {
    const authority=multipart?.authority;
    const entries:WorkspaceArchiveUploadReport['entries']=[];
    const project: UploadProjection = members.length > 1 ? createWorkspaceUploadProjector(projectWorkspaceFile) : projectWorkspaceFile;
    const candidates=members.map((member,index)=>{
      const {fileName}=member,mediaType=originalResourceMediaType(fileName);
      const probe=archiveInput(workspace,member.archiveOrigin&&isWorkspaceArchive(fileName)?'Resource/'+fileName:fileName,
        mediaType,encodedWorkspaceDocument(member.bytes,mediaType));
      probe.sourcePackageId='unpersisted-member-'+index;
      const projected=projectWorkspaceFile(probe);
      const {identifier}=workspaceFileReplacementIdentity(projected);
      const typeOrder=workspaceUploadOrder.indexOf(projected.fileType);
      const unrecognizedXml=typeOrder===0&&/\.xml$/i.test(fileName);
      const order=typeOrder<0||unrecognizedXml?workspaceUploadOrder.length:typeOrder;
      return{...member,index,mediaType,sourceDocument:probe.sourceDocument!,order,projected,identifier};
    }).sort((a,b)=>a.order-b.order||a.index-b.index);
    const resourceSiblings=dependencies.originalUiVersion==='19.2' && candidates.length>1
      ? indexResourceStorageNames(candidates.filter(row=>row.projected.fileType==='Resource').map(row=>row.fileName))
      : undefined;
    const firstResourceName=new Map<string,string>();
    // Original validates Resource+Unit as a category before Booklet and roster.
    // Its upload-time unused warnings describe that cache, not the final graph.
    const hasUnitUpload=candidates.some(member=>member.order===1);
    const [initialSources,initialEvents]=await Promise.all([repository.listSourcePackagesByWorkspace(workspace.tenantId,workspace.workspaceId),repository.listWorkspaceActivityEventsByWorkspace(workspace.tenantId,workspace.workspaceId)]);
    const categoryInputs=selectCurrentWorkspaceFiles(initialSources,initialEvents).filter(value=>value.status!=='rejected').map(project)
      .filter(value=>value.fileType==='Resource'||hasUnitUpload&&value.fileType==='Unit');
    const categoryByName=new Map(categoryInputs.map(file=>[file.fileType+'/'+file.fileName.split('/').at(-1),file]));
    for(const member of candidates.filter(value=>value.order<=1))categoryByName.set(member.projected.fileType+'/'+member.fileName,member.projected);
    const literalUnits=literalResourceUnits(initialEvents);
    for(const member of candidates)literalUnits.add(member.projected.sourcePackageId);
    const categoryCatalog=buildWorkspaceFileCatalog([...categoryByName.values()],{literalUnits}),categoryFiles=new Map(categoryCatalog.items.map(file=>[file.sourcePackageId,file]));
    const usedResourceIds=new Set<string>();
    if(hasUnitUpload)for(const file of categoryCatalog.items.filter(value=>value.fileType==='Unit'))for(const relation of file.dependencies){
      const target=categoryFiles.get(relation.sourcePackageId);if(target?.fileType==='Resource')usedResourceIds.add((relation.relationship==='usesPlayer'?target.fileName.split('/').at(-1)!:target.metadata.identifier).replace(/[a-z]/g,letter=>letter.toUpperCase()));
    }
    // A Unit replaces the primary cache entry only when its ID and basename
    // match. Unit members keep their resolved upload order.
    const cachedUnitsById=new Map<string,{fileName:string;index?:number}>();
    for(const file of categoryInputs){
      if(file.fileType!=='Unit')continue;
      const {identifier}=workspaceFileReplacementIdentity(file);
      if(!cachedUnitsById.has(identifier))cachedUnitsById.set(identifier,{fileName:file.fileName.split(/[\\/]/).at(-1)!});
    }
    const supersededUnitMembers=new Set<number>();
    for(const member of candidates){
      if(member.projected.fileType!=='Unit')continue;
      const cached=cachedUnitsById.get(member.identifier);
      if(cached&&cached.fileName!==member.fileName)continue;
      if(cached?.index!==undefined)supersededUnitMembers.add(cached.index);
      cachedUnitsById.set(member.identifier,member);
    }
    const finalResourceCandidate=new Map(candidates.filter(member=>member.order===0).map(member=>[member.identifier,member]));
    for(const member of candidates){
      const resource=member.projected.fileType==='Resource';
      if (resource && !firstResourceName.has(member.identifier)) firstResourceName.set(member.identifier,member.fileName);
      // 19.0 reports category details on the cached winner. 19.2 validates
      // every uploaded file, including superseded members of the same ZIP.
      const archiveProfile=authority&&member.archiveOrigin&&xmlValidationContext.profile==='original-19'
        ? dependencies.originalUiVersion : undefined;
      const superseded=supersededUnitMembers.has(member.index);
      const unused=(member.order===1&&(archiveProfile==='19.2'||!superseded))||member.order===2||
        (member.order===0&&(archiveProfile==='19.2'||finalResourceCandidate.get(member.identifier)===member)&&!usedResourceIds.has(member.identifier));
      const readValidationReport=()=>readWorkspaceFileReport(member.projected,{
        nativeCatalogVersion:authority ? dependencies.originalUiVersion : undefined,
        unused,reportAttachments:archiveProfile!=='19.0'||!superseded,
        ...(/\.itcr\.zip$/i.test(member.fileName)?{archiveEntries:readZipEntries(Buffer.from(member.bytes.buffer,member.bytes.byteOffset,member.bytes.byteLength),10_000)?.length}:{})
      });
      try{
        const conflictingSiblings=resource ? resourceSiblings?.(member.fileName) : undefined;
        if (member.rejectPackage) {
          if (!conflictingSiblings?.length) throw new FirstSliceError(400,'workspace_archive_invalid','The ZIP archive is invalid.');
          throw new FirstSliceError(409,'workspace_resource_package_name_conflict',
            resourceNameConflictMessage(new Set(conflictingSiblings)));
        }
        const result=await uploadPhysicalWorkspaceFile({...scope,fileName:member.fileName,mediaType:member.mediaType,sourceDocument:member.sourceDocument},
          {archiveOrigin:member.archiveOrigin, authority, project, deferAvailability:true, includeXmlSyntaxDetails:true,
            conflictingSiblings,
            allowMissingCheckUnit: !!multipart && !!authority && xmlValidationContext.profile==='original-19' &&
              /\.xml$/i.test(member.fileName),
            ...(['Resource','Unit','Booklet'].includes(member.projected.fileType)?{batchReport:{reportedUnused:unused}}:{})});
        const validationReport=readValidationReport();
        const failed=result.importJob?.status==='failed';
        const messages=result.importJob?.diagnostics.filter(d=>d.severity==='error').map(d=>d.message)??[];
        const status=failed?'rejected':result.replacedSourcePackageId?'replaced':'imported';
        if(failed)for(const message of messages.length?messages:['Import fehlgeschlagen.']){
          appendWorkspaceFileReport(validationReport,'error',message);
        }
        if(status==='replaced')appendWorkspaceFileReport(validationReport,'warning',workspaceFileOverwriteWarning(member.fileName));
        entries.push({entryName:member.entryName,fileName:member.fileName,status,validationReport,sourcePackageId:result.sourcePackage.sourcePackageId,
          message:failed?messages.join('\n')||'Import fehlgeschlagen.':status==='replaced'?'Datei aktualisiert.':'Datei hochgeladen.',...(failed?{errorCode:'workspace_archive_member_import_failed'}:{})});
      }catch(error){
        // Validation failures belong to this member. Infrastructure, scope and
        // optimistic-concurrency failures remain request failures.
        if(!(error instanceof FirstSliceError)||![400,409,413,422].includes(error.statusCode)||
          ['workspace_file_upload_conflict','workspace_file_roster_conflict','source_package_replacement_conflict','workspace_file_replacement_conflict','original_workspace_file_mutation_blocked'].includes(error.errorCode))throw error;
        const malformedXml=error.errorCode==='workspace_file_validation_failed'
          && (error.details as {diagnostics?:ImportJobDiagnostic[]}|undefined)?.diagnostics?.some(
            diagnostic=>diagnostic.code==='source_document_xml_malformed');
        const validationReport=malformedXml?{}:readValidationReport();
        const diagnostics=workspaceFileReportErrors(member.projected,error,{
          requireLoginPassword,
          ...(multipart ? {multipartBytes:member.bytes} : {}),
          ...(authority && member.projected.fileType === 'Unit' ? {
            unitReferences: categoryFiles.get(member.projected.sourcePackageId)?.unresolvedReferences ?? []
          } : {})
        });
        if(error.errorCode==='workspace_file_identifier_duplicate'){
          const id=error.details&&typeof error.details==='object'&&'conflictingSourcePackageId'in error.details?error.details.conflictingSourcePackageId:null;
          const duplicate=typeof id==='string'?await repository.getSourcePackageById(id):null;
          if(duplicate)diagnostics.splice(0,diagnostics.length,`Duplicate ${member.projected.fileType}-Id: \`${member.identifier}\` (${duplicate.fileName.split('/').at(-1)})`);
          const storageConflict=(error.details as {storageConflict?:string})?.storageConflict;
          if (storageConflict) diagnostics.push(storageConflict);
        } else if (error.errorCode==='workspace_resource_package_name_conflict') {
          // Both colliding archives are rejected, but the second declaration
          // of an ID still receives the duplicate diagnostic in the report.
          const first=firstResourceName.get(member.identifier);
          if (first && first!==member.fileName) diagnostics.unshift(`Duplicate Resource-Id: \`${member.identifier}\` (${first})`);
        }
        for(const message of diagnostics)appendWorkspaceFileReport(validationReport,'error',message);
        entries.push({entryName:member.entryName,fileName:member.fileName,status:'rejected',validationReport,sourcePackageId:null,message:diagnostics.join('\n')||error.message,errorCode:error.errorCode});
      }
    }
    return entries;
  };

  const uploadWorkspaceFile = async (input: Parameters<ContentIntakePort['uploadWorkspaceFile']>[0]): Promise<UploadWorkspaceFileResult> => {
    if(typeof input.fileName!=='string'||!isWorkspaceArchive(input.fileName))return uploadPhysicalWorkspaceFile(input);
    const workspace=await requireWorkspace(repository,input.tenantKey,input.workspaceKey);
    assertWorkspaceUploadName(input.fileName);
    if(typeof input.sourceDocument!=='string')throw new FirstSliceError(400,'workspace_file_document_invalid','A workspace file requires a string or encoded bytes.');
    const mediaType=normalizeSourcePackageText(input.mediaType,'mediaType','source_package_media_type_required');
    const {sha256,members}=readWorkspaceArchiveMembers(archiveInput(workspace,input.fileName,mediaType,input.sourceDocument));
    const entries=await uploadWorkspaceMembers(workspace,input,members);
    const report:WorkspaceArchiveUploadReport={fileName:input.fileName,sha256,
      importedCount:entries.filter(entry=>entry.status==='imported').length,
      replacedCount:entries.filter(entry=>entry.status==='replaced').length,
      rejectedCount:entries.filter(entry=>entry.status==='rejected').length,entries};
    return{sourcePackage:null,replacedSourcePackageId:null,importJob:null,stagedContentRelease:null,archiveReport:report,
      ...((report.importedCount+report.replacedCount)>0?{workspaceAvailability:await workspaceFiles.ensureAvailable(workspace)}:{})};
  };

  const uploadOriginalWorkspaceFiles = async (input:Parameters<ContentIntakePort['uploadOriginalWorkspaceFiles']>[0]) => {
    const scope={tenantKey:input.tenantKey,workspaceKey:input.workspaceKey};
    const workspace=await requireWorkspace(repository,scope.tenantKey,scope.workspaceKey);
    const members:WorkspaceUploadMember[]=[];
    let expandedBytes=0;
    // Source stages each top-level filename once. A later part with the same
    // name supplies the bytes. Every archive is validated before intake starts.
    const files=new Map(input.files.map(file=>[file.fileName,file]));
    for(const {fileName,bytes} of files.values()){
      if(!isWorkspaceArchive(fileName)){
        members.push({entryName:fileName,fileName,bytes});
        continue;
      }
      assertWorkspaceUploadName(fileName);
      const mediaType=originalResourceMediaType(fileName);
      const archive=archiveInput(workspace,fileName,mediaType,encodedWorkspaceDocument(bytes,mediaType));
      const {members:expanded}=readWorkspaceArchiveMembers(archive,fileName+'_Extract/',
        !!input.authority && xmlValidationContext.profile==='original-19');
      for(const member of expanded)expandedBytes+=member.bytes.byteLength;
      if(expandedBytes>50*1024*1024||members.length+expanded.length>10_000){
        throw new FirstSliceError(413,'workspace_archive_too_large','The ZIP archives exceed the workspace upload expansion limit.');
      }
      members.push(...expanded);
    }
    // Keep the original multipart reader's signature checks at this boundary.
    // Rejected XML must never enter dependency or replacement selection.
    const rejectedXml = new Map<string, string[]>();
    const acceptedMembers = members.filter(({fileName, entryName, bytes}) => {
      if (!/\.xml$/i.test(fileName)) return true;
      const signature = detectSourceTextByteEncoding(Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength));
      if (signature?.encoding === "utf-32le" || signature?.encoding === "utf-32be") {
        // IQB's libxml accepts BOM-less UTF-32BE only. Never echo uploaded bytes.
        if (signature.byteOffset === 0 && signature.encoding === "utf-32be") return true;
        rejectedXml.set(entryName, signature.byteOffset === 0
          ? ["Error [6003] in line 0: input conversion failed due to input error",
             "Error [1] in line 1: switching encoding: encoder error"]
          : ["Error [4] in line 1: Document is empty"]);
        return false;
      }
      // libxml detects BOM-less UTF-16 from "<?", but not from a bare root tag.
      if (signature?.byteOffset !== 0) return true;
      if (signature.encoding === "utf-16le" && bytes[2] !== 0x3f) {
        rejectedXml.set(entryName, ["Error [9] in line 1: Char 0x0 out of allowed range",
          "Error [68] in line 1: StartTag: invalid element name"]);
        return false;
      }
      if (signature.encoding === "utf-16be" && bytes[3] !== 0x3f) {
        rejectedXml.set(entryName, ["Error [4] in line 1: Document is empty"]);
        return false;
      }
      return true;
    });
    const entries=await uploadWorkspaceMembers(workspace,scope,acceptedMembers,{authority:input.authority});
    const availability=entries.some(entry=>entry.status!=='rejected')?await workspaceFiles.ensureAvailable(workspace,input.authority):null;
    const report=Object.fromEntries(entries.map(entry=>{
      const validation=entry.validationReport??{};
      return [entry.entryName,Object.keys(validation).length?validation:[] as []];
    }));
    for (const [name, error] of rejectedXml) report[name] = {error};
    const publicationFailed=availability?.status==='failed'||availability?.status==='conflict';
    if(publicationFailed){
      const summary=report.Upload;
      const validation=summary&&!Array.isArray(summary)?summary:{};
      appendWorkspaceFileReport(validation,'error',availability.status==='failed'
        ?'Dateien gespeichert. Die Bereitstellung für Teilnehmende ist fehlgeschlagen.'
        :'Dateien gespeichert. Gleichzeitige Änderungen haben die Bereitstellung verhindert.');
      report.Upload=validation;
    }
    return{report:members.length?report:[] as [],containsErrors:rejectedXml.size>0||publicationFailed||entries.some(entry=>entry.status==='rejected')};
  };
  const originalWorkspaceReplacementHistory = (events: WorkspaceActivityEvent[]) => {
    const history = new Map<string, WorkspaceActivityEvent[]>();
    for (const event of events) {
      const replacementId = event.details.replacementSourcePackageId;
      if (event.eventType !== 'source_package_replaced' || event.details.replacementMode !== 'workspace_file' ||
          typeof replacementId !== 'string') continue;
      const revisions = history.get(replacementId) ?? [];
      revisions.push(event);
      history.set(replacementId,revisions);
    }
    for (const revisions of history.values()) {
      revisions.sort((left,right) => right.occurredAt.localeCompare(left.occurredAt) ||
        right.activityEventId.localeCompare(left.activityEventId));
    }
    return history;
  };
  // A native file may disappear from the live catalog while an immutable import
  // still owns its source. Require both the recorded IDs and a complete current
  // branch through a native replacement. Never turn this into a physical delete.
  function retainedResourceAssemblies(
    source: SourcePackage, sources: SourcePackage[], events: WorkspaceActivityEvent[],
    references: ReturnType<typeof collectWorkspaceSourcePackageReferences>
  ): string[] | undefined {
    const edges = references.filter(row => row.sourcePackageId === source.sourcePackageId);
    if (!edges.length || edges.some(row => !row.historicalAssemblyId)) return;
    const native = originalPhysicalSourceIds(events);
    if (!native.has(source.sourcePackageId) || !source.fileName.startsWith('Resource/') || source.status !== 'accepted') return;
    const current = selectCurrentWorkspaceFiles(sources, events).filter(row => row.status !== 'rejected');
    const catalog = buildWorkspaceFileCatalog(current.map(projectOriginalWorkspaceFile),
      {requireDependencies:true, literalUnits:literalResourceUnits(events)});
    if (catalog.items.some(file => file.dependencies.some(edge => edge.sourcePackageId === source.sourcePackageId)
      || file.unresolvedReferences.some(edge => edge.candidateSourcePackageIds.includes(source.sourcePackageId)))) return;
    const files = new Map(catalog.items.map(file => [file.sourcePackageId,file]));
    const history = originalWorkspaceReplacementHistory(events);
    const known = new Set(sources.filter(row => row.status === 'accepted').map(row => row.sourcePackageId));
    const assemblies: string[] = [];
    for (const {referencingSourcePackageId, historicalAssemblyId} of edges) {
      const root = files.get(referencingSourcePackageId);
      if (!root || !native.has(referencingSourcePackageId) || root.unresolvedReferences.length ||
          root.dependencies.some(edge => files.get(edge.sourcePackageId)?.unresolvedReferences.length !== 0)) return;
      const assembly = events.find(event => event.eventType === 'source_package_assembled' &&
        event.subjectId === historicalAssemblyId && event.details.rootSourcePackageId === referencingSourcePackageId);
      const members = assembly?.details.sourcePackages;
      if (!assembly || !Array.isArray(members) || !sources.some(row => row.sourcePackageId === historicalAssemblyId)) return;
      const ids = new Set(members.map(member => member?.sourcePackageId));
      if (!ids.has(referencingSourcePackageId) || !ids.has(source.sourcePackageId)) return;
      const changed = root.dependencies.some(edge => {
        if (edge.relationship !== 'containsUnit' || ids.has(edge.sourcePackageId)) return false;
        const seen = new Set<string>();
        let id = edge.sourcePackageId;
        while (!seen.has(id)) {
          seen.add(id);
          const links = history.get(id);
          if (links?.length !== 1) return false;
          id = links[0]!.subjectId;
          if (!known.has(id) || !native.has(id)) return false;
          if (ids.has(id)) return true;
        }
        return false;
      });
      if (!changed) return;
      assemblies.push(assembly.subjectId);
    }
    return assemblies;
  }

  const originalDependencyChoiceStale = () => new FirstSliceError(409, 'original_workspace_dependency_choice_stale',
    'Workspace files or the failed import changed. Reload the dependency choices.');
  const originalDependencyChoiceIncompatible = () => new FirstSliceError(409, 'original_workspace_dependency_choice_incompatible',
    'This file does not satisfy the referenced Original workspace dependency.');
  const readOriginalWorkspaceDependencyChoices = async (input: {tenantKey: string; workspaceKey: string; selectedSourcePackageId?: string}) => {
    const {tenantId, workspaceId} = await requireWorkspace(repository, input.tenantKey, input.workspaceKey);
    const scope = {tenantId, workspaceId};
    const [sources, events, jobs, releases] = await Promise.all([
      repository.listSourcePackagesByWorkspace(tenantId, workspaceId),
      repository.listWorkspaceActivityEventsByWorkspace(tenantId, workspaceId),
      repository.listImportJobsByWorkspace(tenantId, workspaceId),
      repository.listContentReleasesByWorkspace(tenantId, workspaceId)
    ]);
    const activeRelease = releases.find(row => row.status === 'active');
    const originalRelease = activeRelease?.runtimeSnapshot.workspaceFilePublication ? activeRelease : null;
    const sourceRevision = createWorkspaceSourcePackageReferenceRevision({sourcePackages: sources, activityEvents: events});
    type Branch = {members:SourcePackage[];proposed:Awaited<ReturnType<typeof workspaceFiles.read>>;definition?:WorkspaceDefinitionChoice};
    const choices: Array<{view:OriginalWorkspaceDependencyChoice;root:SourcePackage;referencingId:string;selected?:Branch}> = [];
    const state = {scope,sources,events,sourceRevision,originalRelease,choices};
    if (!originalRelease && (activeRelease || releases.some(release => release.runtimeSnapshot.workspaceFilePublication))) {
      return state;
    }
    const origins = new Set<string>();
    const latestImport = new Map<string, WorkspaceActivityEvent>();
    for (const event of events) {
      if (event.eventType === 'source_package_created' && event.details.intakeMode === 'workspace_file') origins.add(event.subjectId);
      if (event.eventType === 'source_package_replaced' && event.details.replacementMode === 'workspace_file' &&
          typeof event.details.replacementSourcePackageId === 'string') origins.add(event.details.replacementSourcePackageId);
      // A canonical assembly job belongs to its generated snapshot. It cannot
      // resolve a still-rejected physical root in the native files view.
      const rootId = event.details.sourcePackageId;
      if ((event.eventType !== 'import_job_completed' && event.eventType !== 'import_job_failed') || typeof rootId !== 'string') continue;
      const previous = latestImport.get(rootId);
      if (!previous || previous.occurredAt < event.occurredAt ||
          previous.occurredAt === event.occurredAt && previous.activityEventId < event.activityEventId) latestImport.set(rootId, event);
    }
    const jobsById = new Map(jobs.map(job => [job.importJobId, job]));
    const current = selectCurrentWorkspaceFiles(sources, events);
    const usable = current.filter(row => row.status !== 'rejected');
    const projected = usable.map(projectWorkspaceFile);
    const literalUnits = literalResourceUnits(events);
    const analysis = createWorkspaceDependencyAnalysis(xmlValidationContext.profile, literalUnits);
    const identity = (file: ReturnType<typeof projectWorkspaceFile>) => {
      const row = workspaceFileReplacementIdentity(file);
      return JSON.stringify([row.fileType,row.identifier]);
    };
    const occupants = projected.map(file => ({file,identity:identity(file)}));
    const history = originalWorkspaceReplacementHistory(events);
    const roots = current.filter(root => root.status === 'rejected' &&
      /^(?:Booklet|SysCheck)\//.test(root.fileName) && origins.has(root.sourcePackageId))
      .map(root => ({root,links:history.get(root.sourcePackageId) ?? []}))
      .sort((left,right) =>
        (right.links[0]?.occurredAt ?? right.root.uploadedAt).localeCompare(left.links[0]?.occurredAt ?? left.root.uploadedAt) ||
        (right.links[0]?.activityEventId ?? right.root.sourcePackageId).localeCompare(left.links[0]?.activityEventId ?? left.root.sourcePackageId));
    const consideredPredecessors = new Set<string>();
    for (const {root,links} of roots) {
      const rootFile = projectWorkspaceFile(root);
      const rootIdentity = identity(rootFile);
      const duplicates = occupants.filter(row => row.file.fileName === root.fileName || row.identity === rootIdentity);
      let predecessorId: string | undefined;
      if (links.length) {
        const linkedId = links[0]!.subjectId;
        const incumbent = duplicates[0];
        if (links.some(link => link.subjectId !== linkedId) || duplicates.length !== 1 ||
            incumbent?.file.sourcePackageId !== linkedId || incumbent.file.status !== 'accepted' ||
            incumbent.file.fileName !== root.fileName || incumbent.identity !== rootIdentity ||
            !origins.has(linkedId) || consideredPredecessors.has(linkedId)) continue;
        consideredPredecessors.add(linkedId);
        predecessorId = linkedId;
      } else if (duplicates.length) continue;
      const graphSources = predecessorId ? usable.filter(row => row.sourcePackageId !== predecessorId) : usable;
      const graphFiles = predecessorId ? projected.filter(file => file.sourcePackageId !== predecessorId) : projected;
      const last = latestImport.get(root.sourcePackageId);
      const failed = last?.eventType === 'import_job_failed' && jobsById.get(last.subjectId);
      if (!failed || failed.status !== 'failed' || failed.sourcePackageId !== root.sourcePackageId ||
          !failed.diagnostics.some(row => row.code === 'source_document_workspace_dependency_ambiguous' &&
            row.details?.rootSourcePackageId === root.sourcePackageId)) continue;
      const resolution = resolveWorkspaceDependencySourcePackages({rootSourcePackage: root, workspaceSourcePackages: graphSources, analysis,
        originalFileIds: true, xmlSchemaProfile: xmlValidationContext.profile});
      if (resolution.status !== 'blocked' || resolution.diagnostic.code !== 'source_document_workspace_dependency_ambiguous') continue;
      const {details} = resolution.diagnostic;
      const resolverRevision = details?.dependencySelectionRevision;
      const reference = details?.dependencyReference;
      const referencingId = details?.referencingSourcePackageId;
      const advertised = details?.candidateSourcePackages;
      if (typeof resolverRevision !== 'string' || typeof reference !== 'string' || typeof referencingId !== 'string' ||
          !Array.isArray(advertised)) continue;
      const catalog = buildWorkspaceFileCatalog([...graphFiles, rootFile], {requireDependencies:true,literalUnits});
      const filesById = new Map(catalog.items.map(file => [file.sourcePackageId, file]));
      const nativeRoot = filesById.get(root.sourcePackageId);
      const referencingFile = filesById.get(referencingId);
      if (!nativeRoot || !referencingFile) continue;
      const nativeMembers = new Set([root.sourcePackageId, ...nativeRoot.dependencies.map(file => file.sourcePackageId)]);
      const complete = [...nativeMembers].every(id => filesById.get(id)?.unresolvedReferences.length === 0);
      const advertisedIds = advertised.flatMap(item =>
        item && typeof item === 'object' && 'sourcePackageId' in item && typeof item.sourcePackageId === 'string'
          ? [item.sourcePackageId] : []);
      const firstPass = graphSources.filter(candidate => advertisedIds.includes(candidate.sourcePackageId));
      if (firstPass.length < 2) continue;
      const rooted = firstPass.find(candidate => complete && nativeMembers.has(candidate.sourcePackageId) &&
        referencingFile.dependencies.some(file => file.sourcePackageId === candidate.sourcePackageId) &&
        filesById.get(candidate.sourcePackageId)?.metadata.identifier === reference.replace(/[a-z]/g, letter => letter.toUpperCase()));
      const unit = graphSources.find(source => source.sourcePackageId === referencingId);
      const physical = !rooted && unit && firstPass.length === advertised.length &&
        exactDefinitionCandidates(nativeRoot,referencingFile,reference,firstPass.map(file => filesById.get(file.sourcePackageId)!));
      if (!rooted && !physical) continue;
      const compatible = new Set<string>();
      let selected: Branch | undefined;
      for (const candidate of rooted ? [rooted] : firstPass) {
        const id = candidate.sourcePackageId;
        const definition = physical ? definitionChoice(root,unit!,reference,candidate) : undefined;
        const branch = new Set(nativeMembers);
        if (definition) branch.add(id);
        const resolved = resolveWorkspaceDependencySourcePackages({rootSourcePackage:root,workspaceSourcePackages:graphSources,analysis,
          dependencySourcePackageIds:[id],dependencySelectionRevision:resolverRevision,
          originalFileIds:true,xmlSchemaProfile:xmlValidationContext.profile});
        if (resolved.status !== 'resolved' || resolved.sourcePackages.length !== branch.size ||
            !resolved.sourcePackages.every(member => branch.has(member.sourcePackageId))) continue;
        const proposed = await workspaceFiles.read(scope,true,{
          sources:sources.map(file => file.sourcePackageId === root.sourcePackageId ? {...root,status:'accepted'} : file),
          activityEvents:events,definition
        });
        const members = proposed.compilation?.runtimeSnapshot ? new Set(proposed.compilation.members.map(file => file.sourcePackageId)) : null;
        if (!members || ![...branch].every(member => members.has(member)) || proposed.diagnostics.some(row => row.severity === 'error')) continue;
        compatible.add(id);
        if (id === input.selectedSourcePackageId) selected = {members:resolved.sourcePackages,proposed,definition};
      }
      if (!compatible.size) continue;
      const candidates = firstPass.map(candidate => ({sourcePackageId:candidate.sourcePackageId,fileName:candidate.fileName,
        compatible:compatible.has(candidate.sourcePackageId)})).sort((left,right) => left.fileName.localeCompare(right.fileName));
      const view: OriginalWorkspaceDependencyChoice = {
        rootSourcePackageId: root.sourcePackageId,rootFileName: root.fileName,importJobId: failed.importJobId,
        revision: 'sha256:' + createHash('sha256').update(JSON.stringify([
          sourceRevision, originalRelease?.contentReleaseId, originalRelease?.activatedAt, failed.importJobId, resolverRevision
        ])).digest('hex'),
        referencingFileName: referencingFile.fileName,dependencyReference: reference,candidates
      };
      choices.push({view,root,referencingId,selected});
    }
    return state;
  };

  const resolveOriginalWorkspaceDependencyChoice: ContentIntakePort['resolveOriginalWorkspaceDependencyChoice'] = async input => {
    const state = await readOriginalWorkspaceDependencyChoices(input);
    const choice = state.choices.find(row => row.view.rootSourcePackageId === input.rootSourcePackageId);
    if (!choice || choice.view.importJobId !== input.importJobId || choice.view.revision !== input.revision) {
      throw originalDependencyChoiceStale();
    }
    const branch = choice.selected;
    if (!branch || !choice.view.candidates.some(candidate => candidate.compatible && candidate.sourcePackageId === input.selectedSourcePackageId)) {
      throw originalDependencyChoiceIncompatible();
    }
    const initialPublication = !state.originalRelease ? workspaceFiles.prepareInitialPublication(state.scope,branch.proposed,[]) : null;
    const originalRelease = state.originalRelease ?? initialPublication?.contentRelease;
    if (!originalRelease) throw new FirstSliceError(409, 'original_workspace_dependency_choice_publication_unavailable',
      'The corrected workspace cannot be made available to participants.');
    const originalReleaseId = originalRelease.contentReleaseId;
    const root = {...choice.root,status:'accepted' as const};
    const fileName = root.fileName.slice(root.fileName.indexOf('/')+1).replace(/\.xml$/i,'')+'.workspace-dependencies.zip';
    const assembled = compileOriginalWorkspaceFiles(branch.members,state.scope,fileName);
    if (!assembled.runtimeSnapshot || assembled.diagnostics.some(row => row.severity === 'error')) throw originalDependencyChoiceIncompatible();
    const attempt = startSourcePackageImport({
      source: choice.root,
      expectedImportActivityIds: sourcePackageImportActivityIds(root.sourcePackageId,state.events)
    }, 'import');
    const importJob: ImportJob = {...attempt.job,sourcePackageId:assembled.sourcePackage.sourcePackageId,
      status:'completed',finishedAt:now(),diagnostics:assembled.diagnostics};
    const actor = await repository.getAdminSessionByToken(input.authority.token);
    if (!actor) throw new FirstSliceError(403,'original_admin_token_invalid','Invalid admin token.');
    const assembly = buildWorkspaceActivity({...state.scope,eventType:'source_package_assembled',subjectType:'source_package',
      actorId:actor.adminUserId,
      subjectId:assembled.sourcePackage.sourcePackageId,summary:`Workspace dependencies for '${root.fileName}' resolved into an immutable package.`,
      details:{assemblyMode:'workspace_dependencies',rootSourcePackageId:root.sourcePackageId,
        dependencySourcePackageIds:[input.selectedSourcePackageId],sourcePackages:assembled.members,
        originalDependencyChoice:{referencingSourcePackageId:choice.referencingId,
          reference:choice.view.dependencyReference,selectedSourcePackageId:input.selectedSourcePackageId,
          ...(branch.definition ? {definitionRevision:branch.definition.definitionRevision} : {})}}});
    const completed = buildWorkspaceActivity({...state.scope,eventType:'import_job_completed',subjectType:'import_job',
      actorId:actor.adminUserId,
      subjectId:importJob.importJobId,summary:`Native workspace dependency choice completed for '${root.fileName}'.`,
      details:{rootSourcePackageId:root.sourcePackageId,sourcePackageId:assembled.sourcePackage.sourcePackageId,
        previousImportJobId:input.importJobId,originalContentReleaseId:originalReleaseId,contentReleaseId:null}});
    const committed = await repository.mutateSourcePackageImport({kind:'complete',attempt,checkedAt:now(),
      requiresReservation:false,updatedSource:root,dependencySnapshot:assembled.sourcePackage,
      expectedDependencyRevision:state.sourceRevision,importJob,contentRelease:null,activityEvents:[assembly,completed],
      originalDependencyChoice:{authority:input.authority,failedImportJobId:input.importJobId,
        ...(branch.definition ? {definitionRevision:branch.definition.definitionRevision} : {}),
        activeContentReleaseId:originalReleaseId,activeContentReleaseActivatedAt:originalRelease.activatedAt,
        ...(initialPublication ? {initialPublication} : {})}},input.authority);
    if (!committed) throw originalDependencyChoiceStale();
    return {rootSourcePackageId:root.sourcePackageId, sourcePackageId:assembled.sourcePackage.sourcePackageId,
      importJobId:importJob.importJobId,contentReleaseId:originalReleaseId};
  };

  const uploadPhysicalWorkspaceFile = async (input: Parameters<ContentIntakePort['uploadWorkspaceFile']>[0], options:WorkspaceUploadOptions={}): Promise<SingleWorkspaceFileUploadResult> => {
    const {archiveOrigin,authority,deferAvailability,includeXmlSyntaxDetails}=options;
    const workspace = await requireWorkspace(repository,input.tenantKey,input.workspaceKey);
    assertWorkspaceUploadName(input.fileName);
    if (typeof input.sourceDocument!=='string') throw new FirstSliceError(400,
      'workspace_file_document_invalid','A workspace file requires a string or encoded bytes.');
    const sourcePackage: SourcePackage = {sourcePackageId:idGenerator(),tenantId:workspace.tenantId,workspaceId:workspace.workspaceId,
      fileName:input.fileName,mediaType:normalizeSourcePackageText(input.mediaType,'mediaType','source_package_media_type_required'),
      sourceDocument:input.sourceDocument,contentStructure:null,status:'uploaded',uploadedAt:now()};
    if(archiveOrigin&&/\.zip$/i.test(input.fileName)&&!/\.itcr\.zip$/i.test(input.fileName))sourcePackage.fileName='Resource/'+input.fileName;
    const file = validateWorkspaceFile(sourcePackage,includeXmlSyntaxDetails
      ? {...xmlValidationContext,includeSyntaxDetails:true} : xmlValidationContext);
    // Type folders let a Unit and Booklet share their original basename.
    sourcePackage.fileName = file.fileType+'/'+input.fileName;
    if (/\.xml$/i.test(input.fileName)) sourcePackage.mediaType='application/xml';
    const [sourcePackages,activityEvents] = await Promise.all([
      repository.listSourcePackagesByWorkspace(workspace.tenantId,workspace.workspaceId),
      repository.listWorkspaceActivityEventsByWorkspace(workspace.tenantId,workspace.workspaceId)
    ]);
    const current = selectCurrentWorkspaceFiles(sourcePackages,activityEvents).filter(value=>value.status!=='rejected');
    const sameName = current.find(value=>value.fileName.split(/[\\/]/).at(-1)===input.fileName &&
      projectWorkspaceFile(value).fileType===file.fileType);
    if (sameName) {
      const result = await replaceSourcePackageInternal({...input,sourcePackageId:sameName.sourcePackageId},true,
        createWorkspaceSourcePackageReferenceRevision({sourcePackages:[sameName],activityEvents:[]}),options);
      return {sourcePackage:result.replacementSourcePackage,replacedSourcePackageId:sameName.sourcePackageId,
        importJob:result.importJob,stagedContentRelease:result.stagedContentRelease,workspaceAvailability:result.workspaceAvailability,
        ...(result.participantRosterImport ? {participantRosterImport:result.participantRosterImport} : {})};
    }
    assertWorkspaceFileIdentity(sourcePackage,sourcePackages,activityEvents,undefined,options.project,options.conflictingSiblings);
    const {awaitingUnit}=checkWorkspaceFileDependencies(sourcePackage,sourcePackages,activityEvents,
      {allowMissingCheckUnit:options.allowMissingCheckUnit===true,project:options.project});
    if (file.fileType==='Testtakers') await assertTenantTesttakersIdentitiesAvailable({
      workspace,sourcePackage,nativeReport:authority!==undefined
    });
    const rosterOnly=isRosterOnlyWorkspaceFile(sourcePackage);
    // Store the validated file using the same revision reservation as a Unit.
    // The live workspace compiler excludes unresolved roots until a later upload.
    const independent = file.fileType==='Unit' || file.fileType==='Resource' || rosterOnly || awaitingUnit;
    sourcePackage.status='accepted';
    const createdActivityEvent: WorkspaceActivityEvent = {activityEventId:idGenerator(),tenantId:workspace.tenantId,
      workspaceId:workspace.workspaceId,eventType:'source_package_created',actorId:null,subjectType:'source_package',
      subjectId:sourcePackage.sourcePackageId,occurredAt:now(),summary:`Workspace file '${input.fileName}' uploaded.`,
      details:{fileName:sourcePackage.fileName,mediaType:sourcePackage.mediaType,intakeMode:'workspace_file',
        ...(awaitingUnit?{awaitingUnit:true}:{}),
        ...options.batchReport,
        ...(file.fileType==='Unit'?{literalResourceNames:true}:{}),...(archiveOrigin??{})}};
    if (!await repository.reserveWorkspaceFileUpload({sourcePackage,createdActivityEvent,authority,
      expectedWorkspaceSourcePackageReferenceRevision:createWorkspaceSourcePackageReferenceRevision({sourcePackages,activityEvents})})) {
      throw new FirstSliceError(409,'workspace_file_upload_conflict','Workspace files changed during upload. Refresh and retry.');
    }
    const rosterImport=rosterOnly?await importRosterOnlyWorkspaceFile(sourcePackage,input,authority):null;
    if (independent) return {sourcePackage,replacedSourcePackageId:null,importJob:null,stagedContentRelease:null,...(rosterImport?{participantRosterImport:rosterImport}:{}), ...(deferAvailability?{}:{workspaceAvailability:await workspaceFiles.ensureAvailable(workspace)})};
    const result = await createImportJobWithRelease({tenantKey:input.tenantKey,workspaceKey:input.workspaceKey,
      sourcePackageId:sourcePackage.sourcePackageId},{currentWorkspaceFilesOnly:true,authority});
    return {...result,sourcePackage:(await repository.getSourcePackageById(sourcePackage.sourcePackageId)) ?? sourcePackage,
      replacedSourcePackageId:null,...(deferAvailability?{}:{workspaceAvailability:await workspaceFiles.ensureAvailable(workspace)})};
  };

  function replaceSourcePackageInternal(input: Parameters<ContentIntakePort['replaceSourcePackage']>[0], workspaceFile: true, expectedSourceRevision?: string, options?:WorkspaceUploadOptions): Promise<ReplaceWorkspaceFileResult>;
  function replaceSourcePackageInternal(input: Parameters<ContentIntakePort['replaceSourcePackage']>[0], workspaceFile?: false): ReturnType<ContentIntakePort['replaceSourcePackage']>;
  async function replaceSourcePackageInternal(
    input: Parameters<ContentIntakePort['replaceSourcePackage']>[0], workspaceFile = false, expectedSourceRevision?: string, options:WorkspaceUploadOptions={}
  ): Promise<ReplaceWorkspaceFileResult> {
    const {archiveOrigin,authority,deferAvailability}=options;
    const workspace = await requireWorkspace(
      repository,
      input.tenantKey,
      input.workspaceKey
    );
    const replacedSourcePackage = await requireSourcePackage(
      repository,
      input.sourcePackageId
    );
    if (
      replacedSourcePackage.tenantId !== workspace.tenantId ||
      replacedSourcePackage.workspaceId !== workspace.workspaceId
    ) {
      throw new FirstSliceError(
        404,
        "source_package_not_found",
        `Source package '${input.sourcePackageId}' was not found in workspace '${input.workspaceKey}'.`
      );
    }

    if (expectedSourceRevision && expectedSourceRevision!==createWorkspaceSourcePackageReferenceRevision({
      sourcePackages:[replacedSourcePackage],activityEvents:[]})) throw new FirstSliceError(409,
      'source_package_replacement_conflict','The selected workspace file changed during upload. Refresh and retry.');

    const replacementSourcePackage: SourcePackage = {
      sourcePackageId: idGenerator(),
      tenantId: workspace.tenantId,
      workspaceId: workspace.workspaceId,
      fileName: workspaceFile ? replacedSourcePackage.fileName : normalizeSourcePackageFileName(input.fileName),
      mediaType: normalizeSourcePackageText(
        input.mediaType,
        "mediaType",
        "source_package_media_type_required"
      ),
      contentStructure: input.contentStructure ?? null,
      sourceDocument: workspaceFile && typeof input.sourceDocument==='string'
        ? input.sourceDocument : normalizeOptionalSourceDocument(input.sourceDocument) ?? null,
      status: "uploaded",
      uploadedAt: now()
    };
    const [sourcePackages, activityEvents] = await Promise.all([
      repository.listSourcePackagesByWorkspace(
        workspace.tenantId,
        workspace.workspaceId
      ),
      repository.listWorkspaceActivityEventsByWorkspace(
        workspace.tenantId,
        workspace.workspaceId
      )
    ]);
    if (
      hasActiveSourcePackageReplacement({
        sourcePackageId: replacedSourcePackage.sourcePackageId,
        sourcePackages,
        activityEvents
      })
    ) {
      throw new FirstSliceError(
        409,
        "source_package_replacement_superseded",
        `Source package '${replacedSourcePackage.fileName}' already has a replacement. Replace the latest version to preserve a linear history.`
      );
    }
    let independentWorkspaceFile = false,rosterOnlyWorkspaceFile=false, literalResourceNames=false;
    if (workspaceFile) {
      if (replacementSourcePackage.sourceDocument === null) throw new FirstSliceError(400,
        'workspace_file_document_required', 'A workspace file replacement requires an actual source document or encoded bytes.');
      if (!decodePersistedSourceDocument(replacementSourcePackage)) throw new FirstSliceError(400,
        'workspace_file_document_invalid', 'The replacement source bytes could not be decoded.');
      const captured = sourcePackages.find(source => source.sourcePackageId === replacedSourcePackage.sourcePackageId);
      if (!captured || createWorkspaceSourcePackageReferenceRevision({sourcePackages:[captured], activityEvents:[]}) !==
          createWorkspaceSourcePackageReferenceRevision({sourcePackages:[replacedSourcePackage], activityEvents:[]})) {
        throw new FirstSliceError(409, 'source_package_replacement_conflict',
          'The existing file changed before its replacement snapshot was captured. Refresh the files and retry.');
      }
      const oldFile = projectWorkspaceFile(replacedSourcePackage), newFile = validateWorkspaceFile(replacementSourcePackage);
      if (/\.xml$/i.test(replacementSourcePackage.fileName)) replacementSourcePackage.mediaType='application/xml';
      const conflict = workspaceFileReplacementConflict(oldFile, newFile);
      if (conflict) throw new FirstSliceError(409, conflict.code, conflict.message);
      rosterOnlyWorkspaceFile=isRosterOnlyWorkspaceFile(replacementSourcePackage);
      literalResourceNames = newFile.fileType === 'Unit';
      independentWorkspaceFile = newFile.fileType === 'Unit' || newFile.fileType === 'Resource' || rosterOnlyWorkspaceFile;
      if (newFile.fileType==='Unit' || (authority && newFile.fileType==='Testtakers') ||
          (options.allowMissingCheckUnit && newFile.fileType==='SysCheck')) {
        // A new check can wait for a Unit. A replacement must keep its target available.
        checkWorkspaceFileDependencies(replacementSourcePackage,sourcePackages,activityEvents,{excludedId:replacedSourcePackage.sourcePackageId,project:options.project});
      }
      // A valid loose file is accepted in the same reservation as its lineage.
      // The generated dependency snapshot's import status is separate from the
      // original physical file. Independent Units/resources need no runtime job.
      replacementSourcePackage.status = 'accepted';
    }
    if (workspaceFile) {
      try {
        assertWorkspaceFileIdentity(replacementSourcePackage,sourcePackages,activityEvents,
          replacedSourcePackage.sourcePackageId,options.project,options.conflictingSiblings);
      } catch (error) {
        // A canonical, ID-addressed update of an existing definition keeps
        // both physical paths. Never authorize a new duplicate or a name-only
        // overwrite. The reservation below compares this same full revision.
        if (authority || expectedSourceRevision || input.fileName !== '' || !(error instanceof FirstSliceError) ||
            error.errorCode !== 'workspace_file_identifier_duplicate' ||
            !/\.voud$/i.test(replacedSourcePackage.fileName)) throw error;
        const state = await readOriginalWorkspaceDependencyChoices({...input,selectedSourcePackageId:replacedSourcePackage.sourcePackageId});
        if (state.sourceRevision !== createWorkspaceSourcePackageReferenceRevision({sourcePackages,activityEvents}) ||
            !state.choices.some(row => row.selected?.definition?.selectedSourcePackageId === replacedSourcePackage.sourcePackageId)) throw error;
      }
    } else await assertWorkspaceSourcePackageIdentitiesAvailable({
      workspace,sourcePackage:replacementSourcePackage,excludedSourcePackageIds:[replacedSourcePackage.sourcePackageId],
      sourcePackages,activityEvents
    });
    if (!workspaceFile || projectWorkspaceFile(replacementSourcePackage).fileType==='Testtakers') {
      await assertTenantTesttakersIdentitiesAvailable({workspace,sourcePackage:replacementSourcePackage,
        excludedSourcePackageIds:[replacedSourcePackage.sourcePackageId],nativeReport:workspaceFile&&authority!==undefined});
    }
    const replacementActivityEvent: WorkspaceActivityEvent = {
      activityEventId: idGenerator(),
      tenantId: workspace.tenantId,
      workspaceId: workspace.workspaceId,
      eventType: "source_package_replaced",
      actorId: null,
      subjectType: "source_package",
      subjectId: replacedSourcePackage.sourcePackageId,
      occurredAt: now(),
      summary: independentWorkspaceFile
        ? `Workspace file '${replacedSourcePackage.fileName}' replaced by '${replacementSourcePackage.fileName}'.`
        : `Source package '${replacedSourcePackage.fileName}' replacement reserved for '${replacementSourcePackage.fileName}'.`,
      details: {
        ...(workspaceFile ? {replacementMode:'workspace_file'} : {}),...(archiveOrigin??{}),
        ...options.batchReport,
        ...(literalResourceNames ? {literalResourceNames} : {}),
        replacedSourcePackageId: replacedSourcePackage.sourcePackageId,
        replacementSourcePackageId:
          replacementSourcePackage.sourcePackageId,
        importJobId: null,
        stagedContentReleaseId: null
      }
    };
    const reserved = await repository.reserveSourcePackageReplacement({
      replacedSourcePackageId: replacedSourcePackage.sourcePackageId,
      replacementSourcePackage,
      replacementActivityEvent,authority,
      expectedWorkspaceSourcePackageReferenceRevision:
        createWorkspaceSourcePackageReferenceRevision({
          sourcePackages,
          activityEvents
        })
    });
    if (!reserved) {
      throw new FirstSliceError(
        409,
        "source_package_replacement_conflict",
        "Source package lineage changed while the replacement was being prepared. Refresh the source packages and retry against the latest version."
      );
    }
    const rosterImport=rosterOnlyWorkspaceFile?await importRosterOnlyWorkspaceFile(replacementSourcePackage,input,authority):null;
    if (independentWorkspaceFile) return {replacedSourcePackage, replacementSourcePackage,
      importJob:null, stagedContentRelease:null,...(rosterImport?{participantRosterImport:rosterImport}:{}),...(deferAvailability?{}:{workspaceAvailability:await workspaceFiles.ensureAvailable(workspace)})};
    const result = await createImportJobWithRelease({
      tenantKey: input.tenantKey,
      workspaceKey: input.workspaceKey,
      sourcePackageId: replacementSourcePackage.sourcePackageId
    }, {currentWorkspaceFilesOnly:workspaceFile,authority});
    const persistedReplacement =
      (await repository.getSourcePackageById(
        replacementSourcePackage.sourcePackageId
      )) ?? replacementSourcePackage;

    await repository.saveWorkspaceActivityEvent({
      ...replacementActivityEvent,
      summary: `Source package '${replacedSourcePackage.fileName}' replaced by '${persistedReplacement.fileName}'.`,
      details: {
        ...(workspaceFile ? {replacementMode:'workspace_file'} : {}),...(archiveOrigin??{}),
        ...options.batchReport,
        replacedSourcePackageId: replacedSourcePackage.sourcePackageId,
        replacementSourcePackageId: persistedReplacement.sourcePackageId,
        importJobId: result.importJob.importJobId,
        stagedContentReleaseId: result.stagedContentRelease?.contentReleaseId ?? null
      }
    }, authority);

    return {
      replacedSourcePackage,
      replacementSourcePackage: persistedReplacement,
      ...(workspaceFile && !deferAvailability ? {workspaceAvailability:await workspaceFiles.ensureAvailable(workspace)} : {}),
      importJob: result.importJob,
      stagedContentRelease: result.stagedContentRelease,
      ...(result.participantRosterImport
        ? { participantRosterImport: result.participantRosterImport }
        : {})
    };
  };

  const authenticateParticipantCredentials = async (
    workspace: Workspace,
    rosterEntry: (Pick<ParticipantRosterEntry, 'loginKey' | 'groupKey' | 'groupLabel' | 'passwordRequired' | 'validFrom' | 'validTo' | 'originalLoginIdentity'> &
      Partial<Pick<OriginalOperationalDefinition, 'originalOperationalMode'>>) | null,
    loginKey: string,
    input: {password?: string; groupKey?: string}, nativeFirstFactor = false, nativeCredential?: {passwordHash:string|null}
  ) => {
    const signInTimestamp = now();
    // Original accepts the XML attribute but stores an empty label as NULL.
    // Its Login construction then fails before checking the password. Keep
    // that invalid stored metadata visible; never invent a group-key label.
    if (!nativeFirstFactor && rosterEntry?.groupLabel === "") {
      assertParticipantAccessWindow(rosterEntry, signInTimestamp);
      throw new FirstSliceError(500, "original_group_label_invalid", "The imported Original group label is empty.");
    }
    if (requireLoginPassword || rosterEntry?.passwordRequired || nativeFirstFactor) {
      const loginAttempt = await repository.getParticipantLoginAttempt(
        workspace.tenantId,
        workspace.workspaceId,
        loginKey
      );
      const loginAttemptExpiresAtMs = Date.parse(
        loginAttempt?.expiresAt ?? ""
      );
      const signInTimestampMs = Date.parse(signInTimestamp);
      if (
        loginAttempt &&
        loginAttempt.failedAttempts >= participantLoginMaxFailures &&
        Number.isFinite(loginAttemptExpiresAtMs) &&
        loginAttemptExpiresAtMs > signInTimestampMs
      ) {
        throw new FirstSliceError(
          429,
          "participant_login_rate_limited",
          "Too many failed participant login attempts. Try again later.",
          {
            retryAfterSeconds: Math.max(
              1,
              Math.ceil((loginAttemptExpiresAtMs - signInTimestampMs) / 1_000)
            ),
            maxFailures: participantLoginMaxFailures
          }
        );
      }
      // Source SessionController checks the failure cache before SessionDAO;
      // getLogin then checks the absolute window before verifying the password.
      // Preserve canonical participant credential-first behavior separately.
      if (nativeFirstFactor) {
        assertParticipantAccessWindow(rosterEntry, signInTimestamp);
        if (rosterEntry?.groupLabel === "") {
          throw new FirstSliceError(500, "original_group_label_invalid", "The imported Original group label is empty.");
        }
      }
      const passwordHash = nativeCredential === undefined ? await repository.getParticipantRosterPasswordHash(
        workspace.tenantId,
        workspace.workspaceId,
        loginKey
      ) : nativeCredential.passwordHash;
      // Original Mode::requiresPassword exempts only the imported Systemcheck role.
      const passwordlessSystemcheck = nativeCredential?.passwordHash === null && rosterEntry?.originalOperationalMode === 'sys-check-login';
      if (
        typeof input.password !== "string" ||
        (passwordHash ? !verifyPassword(input.password, passwordHash) :
          !(nativeFirstFactor && (!requireLoginPassword || passwordlessSystemcheck) && !rosterEntry?.passwordRequired && input.password === ""))
      ) {
        const failedAt = now();
        await repository.recordParticipantLoginFailure({
          tenantId: workspace.tenantId,
          workspaceId: workspace.workspaceId,
          loginKey,
          attemptedAt: failedAt,
          expiresAt: new Date(
            Date.parse(failedAt) + participantLoginFailureWindowMs
          ).toISOString()
        });
        throw new FirstSliceError(
          401,
          "participant_password_invalid",
          `Password for participant '${loginKey}' is required or invalid.`
        );
      }
    }
    // Source creates login_session_groups after credential/absolute-window
    // validation, before the separate person-code step (which may fail).
    assertParticipantAccessWindow(rosterEntry, signInTimestamp);
    const requestedGroupKey = String(input.groupKey ?? "").trim();
    const groupKey = rosterEntry?.groupKey || requestedGroupKey || `group:${loginKey}`;
    const originalGroup = await repository.getOrCreateOriginalParticipantGroup({
      tenantId: workspace.tenantId, workspaceId: workspace.workspaceId,
      groupKey, groupLabel: rosterEntry?.groupLabel ?? groupKey, createdAt: signInTimestamp
    });
    if (!originalGroup) {
      throw new FirstSliceError(404, "workspace_not_found", "Participant workspace was not found.");
    }
    const nativeBinding = rosterEntry?.originalLoginIdentity
      ? await repository.bindOriginalLoginGroup({tenantId:workspace.tenantId,
          workspaceId:workspace.workspaceId,loginKey:rosterEntry.loginKey,groupKey,
          groupSnapshotKey:originalGroup.groupKey,authenticatedAt:signInTimestamp})
      : null;
    if (rosterEntry?.originalLoginIdentity && !nativeBinding) {
      throw new FirstSliceError(409, "participant_login_scope_changed", "The login group changed during authentication.");
    }
    return {signInTimestamp, requestedGroupKey, groupKey, nativeBinding};
  };

  const signInParticipant = async (
    input: Parameters<ParticipantRuntimePort['signIn']>[0],
    nativePrincipal?: {workspace:Workspace;rosterEntry:ParticipantRosterEntry;binding:import('@testcenter-rewrite-app/domain').OriginalLoginBinding}
  ): Promise<ParticipantSession> => {
    const tenantKey = normalizeOptionalParticipantTenantKey(input.tenantKey);
    const requestedWorkspaceKey = String(input.workspaceKey ?? "").trim();
    const loginKey = nativePrincipal?.rosterEntry.loginKey ?? normalizeParticipantLoginKey(input.loginKey);
    const workspace = nativePrincipal?.workspace ?? (requestedWorkspaceKey
      ? tenantKey
        ? await repository.getWorkspaceByScope(
            tenantKey,
            normalizeParticipantWorkspaceKey(requestedWorkspaceKey)
          )
        : await resolveUniqueWorkspaceByWorkspaceKey(
            repository,
            normalizeParticipantWorkspaceKey(requestedWorkspaceKey)
          )
      : await resolveUniqueWorkspaceByParticipantLoginKey(
          repository,
          loginKey,
          tenantKey
        ));

    if (!workspace) {
      throw new FirstSliceError(
        404,
        "workspace_not_found",
        tenantKey
          ? `Workspace '${requestedWorkspaceKey}' was not found in tenant '${tenantKey}'.`
          : `Workspace '${requestedWorkspaceKey}' was not found.`
      );
    }

    // An unqualified operational import is not permission to reuse an older
    // ordinary roster entry through the canonical sign-in either.
    if ((await repository.listOperationalLoginMigrationCandidatesByWorkspace(workspace.tenantId,workspace.workspaceId)).some(login=>login.loginKey===loginKey)) {
      throw new FirstSliceError(403,'participant_operational_identity_forbidden','An operational native identity cannot sign in as a canonical participant.');
    }
    const activeRelease = nativePrincipal ? null : await getActiveWorkspaceRelease(
      repository,
      workspace.tenantId,
      workspace.workspaceId
    );

    if (!activeRelease && !nativePrincipal) {
      throw new FirstSliceError(
        409,
        "workspace_has_no_active_content_release",
        `Workspace '${workspace.workspaceKey}' has no active content release.`
      );
    }

    const participantRosterEntries =
      await repository.listParticipantRosterEntriesByWorkspace(
        workspace.tenantId,
        workspace.workspaceId
      );
    const rosterEntry = nativePrincipal?.rosterEntry ??
      participantRosterEntries.find(entry => entry.loginKey === loginKey) ?? null;
    if (participantRosterEntries.length > 0 && !rosterEntry) {
      throw new FirstSliceError(
        401,
        "participant_login_invalid",
        "Participant login is invalid."
      );
    }
    const {signInTimestamp, requestedGroupKey, groupKey, nativeBinding} = nativePrincipal
      ? {signInTimestamp: now(), requestedGroupKey: '', groupKey: nativePrincipal.binding.groupKey, nativeBinding: nativePrincipal.binding}
      : await authenticateParticipantCredentials(workspace, rosterEntry, loginKey, input);
    if (nativePrincipal) assertParticipantAccessWindow(rosterEntry, signInTimestamp);
    const matchesLogin = (session: ParticipantSession): boolean => nativeBinding
      ? session.originalLoginKey === nativeBinding.loginKey
      : session.loginKey === loginKey && session.originalLoginKey === undefined;
    const participantCode = nativeBinding ? String(input.participantCode ?? "") : String(input.participantCode ?? "").trim();
    const codeRequired = participantRosterRequiresCode(rosterEntry);
    if (codeRequired && !participantCode) {
      throw new FirstSliceError(
        409,
        "participant_code_required",
        `Participant '${loginKey}' must enter the assigned participant code.`,
        {
          customTexts: rosterEntry?.customTexts ?? {},
          viewSettings: rosterEntry?.viewSettings ?? {}
        }
      );
    }
    const matchedParticipantCode = codeRequired
      ? getParticipantRosterBookletAssignments(rosterEntry)
          .flatMap(assignment => assignment.accessCodes ?? [])
          .find(code =>
            nativeBinding
              ? code.replace(/[A-Z]/g,letter=>letter.toLowerCase()) === participantCode.replace(/[A-Z]/g,letter=>letter.toLowerCase())
              : normalizeParticipantCode(code) === normalizeParticipantCode(participantCode)
          )
      : undefined;
    if ((codeRequired && matchedParticipantCode === undefined) || (nativePrincipal && !codeRequired && participantCode !== '')) {
      throw new FirstSliceError(
        400,
        "participant_code_invalid",
        "The participant code is invalid.",
        {
          customTexts: rosterEntry?.customTexts ?? {},
          viewSettings: rosterEntry?.viewSettings ?? {}
        }
      );
    }
    const effectiveParticipantCode = matchedParticipantCode === undefined ? null : nativeBinding ? participantCode : matchedParticipantCode;
    const executionMode = resolveParticipantExecutionMode(
      rosterEntry?.executionMode
    );

    const workspaceParticipantSessions = nativeBinding ? [] :
      await repository.listParticipantSessionsByWorkspace(
        workspace.tenantId,
        workspace.workspaceId
      );
    const loginSessions = workspaceParticipantSessions
      .filter(
        participantSession =>
          matchesLogin(participantSession) &&
          normalizeParticipantCode(participantSession.participantCode) ===
            normalizeParticipantCode(effectiveParticipantCode)
      )
      .sort((left, right) => left.createdAt.localeCompare(right.createdAt));
    const accessStartedAt = nativeBinding ? signInTimestamp : loginSessions[0]?.createdAt ?? signInTimestamp;
    const validUntil = resolveParticipantSessionValidUntil(
      rosterEntry,
      accessStartedAt
    );
    assertParticipantAccessWindow(rosterEntry, signInTimestamp, validUntil);

    const reusableSession = executionMode.alwaysNewSession || nativeBinding
      ? undefined
      : workspaceParticipantSessions
          .filter(
            participantSession =>
              matchesLogin(participantSession) &&
              participantSession.groupKey === groupKey &&
              normalizeParticipantCode(participantSession.participantCode) ===
                normalizeParticipantCode(effectiveParticipantCode) &&
              participantSession.contentReleaseId ===
                activeRelease?.contentReleaseId &&
              normalizeParticipantExecutionMode(
                participantSession.executionMode
              ) === executionMode.mode &&
              participantSession.status !== "closed"
          )
          .sort((left, right) =>
            right.createdAt.localeCompare(left.createdAt)
          )[0];

    if (reusableSession) {
      await recordWorkspaceActivity({
        tenantId: reusableSession.tenantId,
        workspaceId: reusableSession.workspaceId,
        eventType: "participant_signed_in",
        subjectType: "participant_session",
        subjectId: reusableSession.participantSessionId,
        summary: `Participant '${reusableSession.loginKey}' re-entered an existing session.`,
        details: {
          loginKey: reusableSession.loginKey,
          groupKey: reusableSession.groupKey,
          contentReleaseId: reusableSession.contentReleaseId,
          participantCodeRequired: codeRequired,
          executionMode: executionMode.mode,
          rosterDefaultUsed: !requestedGroupKey && Boolean(rosterEntry),
          reused: true
        }
      });
      if (!nativePrincipal) await repository.resetParticipantLoginAttempts(
        workspace.tenantId,
        workspace.workspaceId,
        loginKey
      );
      return reusableSession;
    }

    let participantSession: ParticipantSession = {
      participantSessionId: idGenerator(),
      tenantId: workspace.tenantId,
      workspaceId: workspace.workspaceId,
      contentReleaseId: activeRelease?.contentReleaseId ?? null,
      loginKey: nativeBinding?.loginKey ?? loginKey,
      ...(nativeBinding ? {originalLoginKey:nativeBinding.loginKey,
        originalNameSuffix:createOriginalPersonNameSuffix(effectiveParticipantCode,executionMode.alwaysNewSession)} : {}),
      groupKey,
      participantCode: effectiveParticipantCode,
      executionMode: executionMode.mode,
      status: "signed_in",
      validUntil,
      createdAt: signInTimestamp
    };
    let nativeReused=false;
    if(nativeBinding){
      try{
        const resolved=await repository.resolveOriginalParticipantSession(participantSession,
          person=>assertParticipantAccessWindow(rosterEntry,signInTimestamp,person.validUntil));
        if(!resolved)throw new FirstSliceError(409,"participant_login_scope_changed","The native person workspace changed during authentication.");
        participantSession=resolved.participantSession;nativeReused=!resolved.created;
      }catch(error){
        if(error instanceof OriginalPersonIdentityConflictError)throw new FirstSliceError(409,"original_person_identity_conflict",error.message);
        throw error;
      }
    }else await repository.saveParticipantSession(participantSession);
    await recordWorkspaceActivity({
      tenantId: workspace.tenantId,
      workspaceId: workspace.workspaceId,
      eventType: "participant_signed_in",
      subjectType: "participant_session",
      subjectId: participantSession.participantSessionId,
      summary: nativeReused?`Participant '${participantSession.loginKey}' re-entered an existing session.`:`Participant '${participantSession.loginKey}' signed in.`,
      details: {
        loginKey: participantSession.loginKey,
        groupKey: participantSession.groupKey,
        contentReleaseId: participantSession.contentReleaseId,
        participantCodeRequired: codeRequired,
        executionMode: executionMode.mode,
        rosterDefaultUsed: !requestedGroupKey && Boolean(rosterEntry),
        ...(nativeReused?{reused:true}:{})
      }
    });
    if (!nativePrincipal) await repository.resetParticipantLoginAttempts(
      workspace.tenantId,
      workspace.workspaceId,
      loginKey
    );
    return participantSession;
  };

  const participantAccess = createParticipantAccessService({
    repository, getAccessibleSession: requireAccessibleParticipantSession,
    invalidAccess: () => new FirstSliceError(401, 'participant_session_invalid', 'Participant access is invalid or has expired.'),
    now, allowLegacySessionIds: true
  });
  const operationalDefinition = async (scope:{tenantId:string;workspaceId:string},loginKey:string) => {
    const physical=readOriginalPhysicalLoginMode(await readRosterCatalog(scope),loginKey,projectWorkspaceFile);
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
      const binding=(await repository.listOriginalLoginBindingsByWorkspace(person.tenantId,person.workspaceId)).find(row=>row.loginKey===person.originalLoginKey);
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
    const release=await requireParticipantContentRelease(person);return{booklet,contentReleaseId:release.contentReleaseId};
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
    const binding=(await repository.listOriginalLoginBindingsByWorkspace(actor.tenantId,actor.workspaceId)).find(row=>row.loginKey===actor.originalLoginKey);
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
      let memberBinding=(await repository.listOriginalLoginBindingsByWorkspace(actor.tenantId,actor.workspaceId)).find(row=>row.loginKey===member.loginKey);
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
          const rosterEntry = (await repository.listParticipantRosterEntriesByWorkspace(workspace.tenantId, workspace.workspaceId))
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
      const rosterEntry = operational?.definition ?? (workspace ? (await repository.listParticipantRosterEntriesByWorkspace(scope.tenantId, scope.workspaceId))
        .find(entry => entry.originalLoginIdentity === true && entry.loginKey === scope.subjectKey) : undefined);
      const binding = workspace ? (await repository.listOriginalLoginBindingsByWorkspace(scope.tenantId, scope.workspaceId))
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
    workspaceAdminRead: {
      getWorkspaceFileContext,
      async getWorkspaceOverview(input) {
        const {tenant, workspace} = await getWorkspaceFileContext(input);
        const sourcePackages = await repository.listSourcePackagesByWorkspace(
          workspace.tenantId,
          workspace.workspaceId
        );
        const importJobs = await repository.listImportJobsByWorkspace(
          workspace.tenantId,
          workspace.workspaceId
        );
        const contentReleases = await listRuntimeContentReleases(
          workspace.tenantId,
          workspace.workspaceId
        );
        const participantSessions =
          await repository.listParticipantSessionsByWorkspace(
            workspace.tenantId,
            workspace.workspaceId
          );
        const storedTestRuns = await repository.listTestRunsByWorkspace(
          workspace.tenantId,
          workspace.workspaceId
        );
        const timestamp = now();
        const testRuns: TestRun[] = [];
        for (const storedTestRun of storedTestRuns) {
          const contentRelease = contentReleases.find(
            candidate =>
              candidate.contentReleaseId === storedTestRun.contentReleaseId
          );
          testRuns.push(
            contentRelease &&
              storedTestRun.status !== "completed" &&
              !resolveOpenMonitorBookletError(contentRelease, storedTestRun)
              ? await persistEffectiveTestletTimerState({
                  contentRelease,
                  testRun: storedTestRun,
                  timestamp
                })
              : normalizeTestRun(storedTestRun)
          );
        }
        const latestImportJobAt =
          importJobs
            .map(importJob => importJob.createdAt)
            .sort((left, right) => right.localeCompare(left))[0] ?? null;
        const activeContentRelease =
          contentReleases.find(release => release.status === "active") ?? null;

        return {
          tenant,
          workspace,
          sourcePackageCount: sourcePackages.length,
          importJobCount: importJobs.length,
          contentReleaseCount: contentReleases.length,
          activeContentReleaseId: activeContentRelease?.contentReleaseId ?? null,
          latestImportJobAt,
          participantSessionCount: participantSessions.length,
          openTestRunCount: testRuns.filter(testRun => testRun.status !== "completed")
            .length
        };
      },
      async exportWorkspaceOverviewCsv(input) {
        const overview = await this.getWorkspaceOverview(input);

        return formatWorkspaceOverviewCsv({
          tenantKey: input.tenantKey,
          workspaceKey: input.workspaceKey,
          overview
        });
      },
      async getStudyMonitorSummary(input) {
        const workspace = await requireWorkspace(
          repository,
          input.tenantKey,
          input.workspaceKey
        );
        const [
          participantSessions,
          participantRosterEntries,
          testRuns,
          contentReleases,
          reviews
        ] =
          await Promise.all([
            repository.listParticipantSessionsByWorkspace(
              workspace.tenantId,
              workspace.workspaceId
            ),
            repository.listParticipantRosterEntriesByWorkspace(
              workspace.tenantId,
              workspace.workspaceId
            ),
            repository.listTestRunsByWorkspace(
              workspace.tenantId,
              workspace.workspaceId
            ),
            listRuntimeContentReleases(
              workspace.tenantId,
              workspace.workspaceId
            ),
            repository.listWorkspaceReviewsByWorkspace(
              workspace.tenantId,
              workspace.workspaceId
            )
          ]);
        const studyMonitorData = scopeStudyMonitorDataToMonitorableModes({
          participantSessions,
          participantRosterEntries,
          testRuns,
          reviews
        });

        return buildStudyMonitorSummary({
          tenantKey: input.tenantKey,
          workspaceKey: input.workspaceKey,
          generatedAt: now(),
          ...studyMonitorData,
          contentReleases,
        });
      },
      async getStudyMonitorParticipantMatrix(input) {
        const workspace = await requireWorkspace(
          repository,
          input.tenantKey,
          input.workspaceKey
        );
        const [
          participantSessions,
          participantRosterEntries,
          testRuns,
          contentReleases,
          reviews
        ] =
          await Promise.all([
            repository.listParticipantSessionsByWorkspace(
              workspace.tenantId,
              workspace.workspaceId
            ),
            repository.listParticipantRosterEntriesByWorkspace(
              workspace.tenantId,
              workspace.workspaceId
            ),
            repository.listTestRunsByWorkspace(
              workspace.tenantId,
              workspace.workspaceId
            ),
            listRuntimeContentReleases(
              workspace.tenantId,
              workspace.workspaceId
            ),
            repository.listWorkspaceReviewsByWorkspace(
              workspace.tenantId,
              workspace.workspaceId
            )
          ]);
        const studyMonitorData = scopeStudyMonitorDataToMonitorableModes({
          participantSessions,
          participantRosterEntries,
          testRuns,
          reviews
        });

        const latestRunsBySessionId = getLatestTestRunByParticipantSessionId(studyMonitorData.testRuns);
        const responseRuns = await projectStudyMonitorResponseRuns(
          repository, workspace, studyMonitorData.participantSessions, latestRunsBySessionId.values(), contentReleases
        );

        const matrix = buildStudyMonitorParticipantMatrix({
          latestRunsBySessionId,
          responseRuns,
          tenantKey: input.tenantKey,
          workspaceKey: input.workspaceKey,
          generatedAt: now(),
          ...studyMonitorData,
          contentReleases,
        });

        return filterStudyMonitorParticipantMatrix(matrix, input);
      },
      async getStudyMonitorParticipantDetail(input) {
        const workspace = await requireWorkspace(
          repository,
          input.tenantKey,
          input.workspaceKey
        );
        const loginKey = input.loginKey.trim();
        if (!loginKey) {
          throw new FirstSliceError(
            400,
            "login_key_required",
            "loginKey is required."
          );
        }
        const [
          participantSessions,
          participantRosterEntries,
          testRuns,
          contentReleases,
          reviews
        ] =
          await Promise.all([
            repository.listParticipantSessionsByWorkspace(
              workspace.tenantId,
              workspace.workspaceId
            ),
            repository.listParticipantRosterEntriesByWorkspace(
              workspace.tenantId,
              workspace.workspaceId
            ),
            repository.listTestRunsByWorkspace(
              workspace.tenantId,
              workspace.workspaceId
            ),
            listRuntimeContentReleases(
              workspace.tenantId,
              workspace.workspaceId
            ),
            repository.listWorkspaceReviewsByWorkspace(
              workspace.tenantId,
              workspace.workspaceId
            )
          ]);
        const studyMonitorData = scopeStudyMonitorDataToMonitorableModes({
          participantSessions,
          participantRosterEntries,
          testRuns,
          reviews
        });
        const detail = await buildStudyMonitorParticipantDetail(repository, workspace, {
          tenantKey: input.tenantKey,
          workspaceKey: input.workspaceKey,
          loginKey,
          generatedAt: now(),
          ...studyMonitorData,
          contentReleases,
        });

        if (!detail.rosterEntry && detail.participantSessionCount === 0) {
          throw new FirstSliceError(
            404,
            "study_monitor_participant_not_found",
            `Study monitor participant '${loginKey}' was not found in workspace '${input.workspaceKey}'.`
          );
        }

        return detail;
      },
      async getStudyMonitorGroupDetail(input) {
        const workspace = await requireWorkspace(
          repository,
          input.tenantKey,
          input.workspaceKey
        );
        const groupKey = normalizeGroupKey(input.groupKey);
        const [
          participantSessions,
          participantRosterEntries,
          testRuns,
          contentReleases,
          reviews
        ] =
          await Promise.all([
            repository.listParticipantSessionsByWorkspace(
              workspace.tenantId,
              workspace.workspaceId
            ),
            repository.listParticipantRosterEntriesByWorkspace(
              workspace.tenantId,
              workspace.workspaceId
            ),
            repository.listTestRunsByWorkspace(
              workspace.tenantId,
              workspace.workspaceId
            ),
            listRuntimeContentReleases(
              workspace.tenantId,
              workspace.workspaceId
            ),
            repository.listWorkspaceReviewsByWorkspace(
              workspace.tenantId,
              workspace.workspaceId
            )
          ]);
        const studyMonitorData = scopeStudyMonitorDataToMonitorableModes({
          participantSessions,
          participantRosterEntries,
          testRuns,
          reviews
        });
        const detail = buildStudyMonitorGroupDetail({
          tenantKey: input.tenantKey,
          workspaceKey: input.workspaceKey,
          groupKey,
          generatedAt: now(),
          ...studyMonitorData,
          contentReleases,
        });

        if (detail.expectedParticipantCount === 0) {
          throw new FirstSliceError(
            404,
            "study_monitor_group_not_found",
            `Study monitor group '${groupKey}' was not found in workspace '${input.workspaceKey}'.`
          );
        }

        return detail;
      },
      async getStudyMonitorBookletDetail(input) {
        const workspace = await requireWorkspace(
          repository,
          input.tenantKey,
          input.workspaceKey
        );
        const bookletKey = input.bookletKey.trim();
        const [participantSessions, participantRosterEntries, testRuns, contentReleases, reviews] =
          await Promise.all([
            repository.listParticipantSessionsByWorkspace(
              workspace.tenantId,
              workspace.workspaceId
            ),
            repository.listParticipantRosterEntriesByWorkspace(
              workspace.tenantId,
              workspace.workspaceId
            ),
            repository.listTestRunsByWorkspace(
              workspace.tenantId,
              workspace.workspaceId
            ),
            listRuntimeContentReleases(
              workspace.tenantId,
              workspace.workspaceId
            ),
            repository.listWorkspaceReviewsByWorkspace(
              workspace.tenantId,
              workspace.workspaceId
            )
          ]);
        const studyMonitorData = scopeStudyMonitorDataToMonitorableModes({
          participantSessions,
          participantRosterEntries,
          testRuns,
          reviews
        });
        const detail = buildStudyMonitorBookletDetail({
          tenantKey: input.tenantKey,
          workspaceKey: input.workspaceKey,
          bookletKey,
          generatedAt: now(),
          ...studyMonitorData,
          contentReleases,
        });

        if (detail.expectedParticipantCount === 0) {
          throw new FirstSliceError(
            404,
            "study_monitor_booklet_not_found",
            `Study monitor booklet '${bookletKey}' was not found in workspace '${input.workspaceKey}'.`
          );
        }

        return detail;
      },
      async getStudyMonitorUnitDetail(input) {
        const workspace = await requireWorkspace(
          repository,
          input.tenantKey,
          input.workspaceKey
        );
        const unitKey = input.unitKey.trim();
        const [participantSessions, participantRosterEntries, testRuns, contentReleases, reviews] =
          await Promise.all([
            repository.listParticipantSessionsByWorkspace(
              workspace.tenantId,
              workspace.workspaceId
            ),
            repository.listParticipantRosterEntriesByWorkspace(
              workspace.tenantId,
              workspace.workspaceId
            ),
            repository.listTestRunsByWorkspace(
              workspace.tenantId,
              workspace.workspaceId
            ),
            listRuntimeContentReleases(
              workspace.tenantId,
              workspace.workspaceId
            ),
            repository.listWorkspaceReviewsByWorkspace(
              workspace.tenantId,
              workspace.workspaceId
            )
          ]);
        const studyMonitorData = scopeStudyMonitorDataToMonitorableModes({
          participantSessions,
          participantRosterEntries,
          testRuns,
          reviews
        });
        const detail = buildStudyMonitorUnitDetail({
          tenantKey: input.tenantKey,
          workspaceKey: input.workspaceKey,
          unitKey,
          generatedAt: now(),
          ...studyMonitorData,
          contentReleases,
        });

        if (detail.expectedRunCount === 0 && detail.responseCount === 0) {
          throw new FirstSliceError(
            404,
            "study_monitor_unit_not_found",
            `Study monitor unit '${unitKey}' was not found in workspace '${input.workspaceKey}'.`
          );
        }

        return detail;
      },
      async getStudyMonitorRunDetail(input) {
        const workspace = await requireWorkspace(
          repository,
          input.tenantKey,
          input.workspaceKey
        );
        const testRunId = input.testRunId.trim();
        if (!testRunId) {
          throw new FirstSliceError(
            400,
            "test_run_id_required",
            "testRunId is required."
          );
        }
        const [
          participantSessions,
          participantRosterEntries,
          testRuns,
          contentReleases,
          reviews
        ] =
          await Promise.all([
            repository.listParticipantSessionsByWorkspace(
              workspace.tenantId,
              workspace.workspaceId
            ),
            repository.listParticipantRosterEntriesByWorkspace(
              workspace.tenantId,
              workspace.workspaceId
            ),
            repository.listTestRunsByWorkspace(
              workspace.tenantId,
              workspace.workspaceId
            ),
            listRuntimeContentReleases(
              workspace.tenantId,
              workspace.workspaceId
            ),
            repository.listWorkspaceReviewsByWorkspace(
              workspace.tenantId,
              workspace.workspaceId
            )
          ]);
        const studyMonitorData = scopeStudyMonitorDataToMonitorableModes({
          participantSessions,
          participantRosterEntries,
          testRuns,
          reviews
        });
        const generatedAt = now();
        const storedTestRun = studyMonitorData.testRuns.find(
          candidate => candidate.testRunId === testRunId
        );
        const testRunContentRelease = storedTestRun
          ? contentReleases.find(
              candidate =>
                candidate.contentReleaseId === storedTestRun.contentReleaseId
            ) ?? null
          : null;
        const effectiveTestRun =
          storedTestRun &&
          testRunContentRelease &&
          storedTestRun.status !== "completed"
            ? await persistEffectiveTestletTimerState({
                contentRelease: testRunContentRelease,
                testRun: storedTestRun,
                timestamp: generatedAt
              })
            : storedTestRun;
        const detail = buildStudyMonitorRunDetail({
          tenantKey: input.tenantKey,
          workspaceKey: input.workspaceKey,
          testRunId,
          generatedAt,
          participantSessions: studyMonitorData.participantSessions,
          participantRosterEntries:
            studyMonitorData.participantRosterEntries,
          testRuns: effectiveTestRun
            ? studyMonitorData.testRuns.map(candidate =>
                candidate.testRunId === testRunId
                  ? effectiveTestRun
                  : candidate
              )
            : studyMonitorData.testRuns,
          contentReleases,
          reviews: studyMonitorData.reviews
        });

        if (!detail) {
          throw new FirstSliceError(
            404,
            "study_monitor_run_not_found",
            `Study monitor run '${testRunId}' was not found in workspace '${input.workspaceKey}'.`
          );
        }

        return detail;
      },
      async listWorkspaceActivityEvents(input) {
        const workspace = await requireWorkspace(
          repository,
          input.tenantKey,
          input.workspaceKey
        );
        const activityEvents =
          await repository.listWorkspaceActivityEventsByWorkspace(
            workspace.tenantId,
            workspace.workspaceId
          );
        const limit = Math.max(1, Math.min(input.limit ?? 100, 500));

        return activityEvents
          .filter(
            activityEvent =>
              (!input.eventType || activityEvent.eventType === input.eventType) &&
              (!input.subjectType ||
                activityEvent.subjectType === input.subjectType) &&
              (!input.subjectId || activityEvent.subjectId === input.subjectId)
          )
          .sort((left, right) => right.occurredAt.localeCompare(left.occurredAt))
          .slice(0, limit)
          .map(activityEvent => ({activityEvent: projectPublicWorkspaceActivityEvent(activityEvent)}));
      },
      async listParticipantTestLogs(input) {
        const workspace = await requireWorkspace(repository, input.tenantKey, input.workspaceKey);
        const limit = Math.max(1, Math.min(input.limit ?? 100, resultExportRowLimit));
        return readWorkspaceTestLogs(repository, workspace, input, limit);
      },
      async exportLogCsv(input) {
        const workspace = await requireWorkspace(repository, input.tenantKey, input.workspaceKey);
        const maximum = resultExportReadLimit(input.completeSelection);
        const limit = resolveOperatorReadLimit(input.completeSelection ? maximum : input.limit, maximum);
        const items = await readWorkspaceTestLogs(repository, workspace, input, limit);
        assertCompleteResultExport(items.length, input.completeSelection);
        const csv = formatParticipantTestLogCsv(items);
        await input.verifyCurrentAccess?.({ tenantId: workspace.tenantId, workspaceId: workspace.workspaceId });
        return csv;
      },
      async exportActivityCsv(input) {
        const workspace = await requireWorkspace(
          repository,
          input.tenantKey,
          input.workspaceKey
        );
        const activityEvents =
          await repository.listWorkspaceActivityEventsByWorkspace(
            workspace.tenantId,
            workspace.workspaceId
          );

        return formatWorkspaceActivityCsv({
          tenantKey: input.tenantKey,
          workspaceKey: input.workspaceKey,
          activityEvents
        });
      },
      async exportStudyMonitorCsv(input) {
        const summary = await this.getStudyMonitorSummary(input);

        return formatStudyMonitorCsv(summary);
      },
      async exportStudyMonitorParticipantMatrixCsv(input) {
        const matrix = await this.getStudyMonitorParticipantMatrix(input);

        return formatStudyMonitorParticipantMatrixCsv(matrix);
      },
      async exportStudyMonitorRunCsv(input) {
        const detail = await this.getStudyMonitorRunDetail(input);

        return formatStudyMonitorRunCsv(detail);
      },
      async getSourcePackageDetail(input) {
        const workspace = await requireWorkspace(
          repository,
          input.tenantKey,
          input.workspaceKey
        );
        const sourcePackage = await requireSourcePackage(repository, input.sourcePackageId);

        if (
          sourcePackage.tenantId !== workspace.tenantId ||
          sourcePackage.workspaceId !== workspace.workspaceId
        ) {
          throw new FirstSliceError(
            404,
            "source_package_not_found",
            `Source package '${input.sourcePackageId}' was not found in workspace '${input.workspaceKey}'.`
          );
        }

        const [
          allSourcePackages,
          allImportJobs,
          allContentReleases,
          activityEvents
        ] = await Promise.all([
          repository.listSourcePackagesByWorkspace(
            workspace.tenantId,
            workspace.workspaceId
          ),
          repository.listImportJobsByWorkspace(
            workspace.tenantId,
            workspace.workspaceId
          ),
          repository.listContentReleasesByWorkspace(
            workspace.tenantId,
            workspace.workspaceId
          ),
          repository.listWorkspaceActivityEventsByWorkspace(
            workspace.tenantId,
            workspace.workspaceId
          )
        ]);
        const importJobs = allImportJobs
          .filter(importJob => importJob.sourcePackageId === sourcePackage.sourcePackageId)
          .sort((left, right) => right.createdAt.localeCompare(left.createdAt));
        const importJobIds = new Set(importJobs.map(importJob => importJob.importJobId));
        const contentReleases = allContentReleases
          .filter(contentRelease => importJobIds.has(contentRelease.importJobId))
          .sort((left, right) => right.createdAt.localeCompare(left.createdAt));

        return {
          sourcePackage,
          importJobs,
          contentReleases,
          dependencyGraph: buildWorkspaceSourcePackageDependencyGraph({
            rootSourcePackage: sourcePackage,
            sourcePackages: allSourcePackages,
            importJobs: allImportJobs,
            contentReleases: allContentReleases,
            activityEvents
          })
        };
      },
      async downloadSourcePackage(input) {
        const workspace = await requireWorkspace(
          repository,
          input.tenantKey,
          input.workspaceKey
        );
        const sourcePackage = await requireSourcePackage(repository, input.sourcePackageId);
        if (
          sourcePackage.tenantId !== workspace.tenantId ||
          sourcePackage.workspaceId !== workspace.workspaceId
        ) {
          throw new FirstSliceError(
            404,
            "source_package_not_found",
            `Source package '${input.sourcePackageId}' was not found in workspace '${input.workspaceKey}'.`
          );
        }

        const decodedDocument = decodePersistedSourceDocument(sourcePackage);
        if (!decodedDocument) {
          throw new FirstSliceError(
            409,
            "source_package_download_unavailable",
            `Source package '${input.sourcePackageId}' has no downloadable source document.`
          );
        }

        return {
          fileName: sourcePackage.fileName,
          mediaType: decodedDocument.mediaType,
          sizeBytes: decodedDocument.bytes.byteLength,
          dataBase64: decodedDocument.bytes.toString("base64")
        };
      },
      async getSourcePackageDeletionReadiness(input) {
        const workspace = await requireWorkspace(
          repository,
          input.tenantKey,
          input.workspaceKey
        );
        const sourcePackage = await requireSourcePackage(repository, input.sourcePackageId);
        if (
          sourcePackage.tenantId !== workspace.tenantId ||
          sourcePackage.workspaceId !== workspace.workspaceId
        ) {
          throw new FirstSliceError(
            404,
            "source_package_not_found",
            `Source package '${input.sourcePackageId}' was not found in workspace '${input.workspaceKey}'.`
          );
        }

        const { sourcePackages, activityEvents, importJobs, contentReleases, participantSessions, testRuns } =
          await readSourcePackageDeletionContext(repository, sourcePackage);

        return buildSourcePackageDeletionReadiness({
          sourcePackage,
          importJobs,
          contentReleases,
          participantSessions,
          testRuns,
          workspaceSourcePackageReferences:
            collectWorkspaceSourcePackageReferences({
              sourcePackages,
              activityEvents,
              xmlSchemaProfile: xmlValidationContext.profile
            })
        });
      },
      async getWorkspaceFileCatalog(input) {
        const workspace = await requireWorkspace(repository, input.tenantKey, input.workspaceKey);
        const [sourcePackages, activityEvents] = await Promise.all([
          repository.listSourcePackagesByWorkspace(workspace.tenantId, workspace.workspaceId),
          repository.listWorkspaceActivityEventsByWorkspace(workspace.tenantId, workspace.workspaceId, [
            'source_package_created', 'source_package_replaced', 'source_package_assembled', 'workspace_file_removed',
            'import_job_failed', 'import_job_completed'
          ])
        ]);
        // Assemblies and replaced immutable revisions stay available through
        // canonical history/download APIs, but are not current loose files.
        const sourceFileEvents = new Map<string, {mode: 'created' | 'replaced'; reportedUnused?: boolean}>();
        for (const event of activityEvents) {
          const reportedUnused = typeof event.details.reportedUnused === 'boolean' ? event.details.reportedUnused : undefined;
          if (event.eventType === 'source_package_created' && event.details.intakeMode === 'workspace_file') {
            sourceFileEvents.set(event.subjectId, {mode:'created',reportedUnused});
          }
          if (event.eventType === 'source_package_replaced' && event.details.replacementMode === 'workspace_file' &&
              typeof event.details.replacementSourcePackageId === 'string') {
            sourceFileEvents.set(event.details.replacementSourcePackageId, {mode:'replaced',reportedUnused});
          }
        }
        const currentFiles=selectCurrentWorkspaceFiles(sourcePackages,activityEvents);
        const catalogFiles=currentFiles
          .map(source => {
            if (sourceFileEvents.has(source.sourcePackageId)) return projectWorkspaceFile(source);
            const decoded = decodePersistedSourceDocument(source);
            return {sourcePackageId: source.sourcePackageId, fileName: source.fileName,
              fileType: classifyWorkspaceSourcePackage(source, decoded), status: source.status,
              uploadedAt: source.uploadedAt, fileSizeBytes: decoded?.bytes.byteLength ?? null,
              sourceText: decoded ? readPersistedSourceText(source, decoded) : null,
              ...(decoded&&/\.html$/i.test(source.fileName)?{sourceBytes:decoded.bytes}:{}),
              resourceIdentifier: null};
          })
          // Failed loose revisions are history. The canonical catalogue keeps
          // rejected roots so an operator can explicitly repair their graph.
          .filter(file => !(file.status === 'rejected' && sourceFileEvents.get(file.sourcePackageId)?.mode === 'replaced' &&
            (file.fileType === 'Testtakers' || input.original && (file.fileType === 'Booklet' || file.fileType === 'SysCheck'))));
        const catalog=buildWorkspaceFileCatalog(applyWorkspaceArchiveTimestamps(catalogFiles,activityEvents),
          {requireDependencies:input.original?.includeDependencies,
            nativeCatalogVersion:input.original ? dependencies.originalUiVersion ?? 'default' : undefined,
            literalUnits:literalResourceUnits(activityEvents)});
        applyWorkspaceDefinitions(catalog,workspaceDefinitionChoices(currentFiles,activityEvents));
        const byId=new Map(currentFiles.map(source=>[source.sourcePackageId,source]));
        for (const file of catalog.items) {
          const source=byId.get(file.sourcePackageId);
          if(!source)continue;
          const reportedUnused = sourceFileEvents.get(file.sourcePackageId)?.reportedUnused;
          if (input.original && reportedUnused !== undefined) file.originalUnusedWarning = reportedUnused;
          if(file.fileType==='Resource'&&/\.itcr\.zip$/i.test(source.fileName)){
            try{
              const metadata=originalResourcePackages.metadata(source);
              file.metadata.description=metadata.comment;
              file.validationDiagnostics=[{code:'workspace_resource_archive_info',severity:'info',message:`Contains ${metadata.entryCount} files.`}];
            }catch{
              // Legacy/canonical rows remain listable without publishing raw
              // archive errors, contents, paths or unbounded parser messages.
              file.validationDiagnostics=[{code:'workspace_resource_archive_invalid',severity:'error',message:'Das Ressourcenarchiv konnte nicht gelesen werden.'}];
            }
          }
          if (!/\.xml$/i.test(source.fileName)) continue;
          const decoded=decodePersistedSourceDocument(source), text=decoded ? readPersistedSourceText(source,decoded) ?? '' : '';
          const diagnostics=[
            ...(decoded && /^data:/i.test(source.sourceDocument ?? '') ? validateXmlEncoding(decoded.bytes,text,source.fileName,decoded.mediaType) : []),
            ...validateTestcenterXmlSourceDocument(text,source.fileName,xmlValidationContext)
          ];
          // A catalog never publishes parser/XSD excerpts or roster contents.
          // Full Source validation-report wording remains a separate contract.
          const messages:Record<string,string>={
            source_document_xml_malformed:'Die Datei enthält fehlerhaftes XML.',
            source_document_xml_doctype_unsupported:'DOCTYPE-Deklarationen werden nicht akzeptiert.',
            source_document_xml_encoding_invalid:'Die Zeichenkodierung der XML-Datei ist ungültig.',
            testcenter_xml_schema_reference_missing:'Für diese XML-Datei fehlt die XSD-Referenz.',
            testcenter_xml_schema_version_unsupported:'Die angegebene XML-Schemaversion wird nicht unterstützt.',
            testcenter_xml_schema_reference_invalid:'Die XSD-Referenz ist ungültig.',
            testcenter_xml_root_invalid:'Die Datei enthält keinen unterstützten Testcenter-XML-Typ.',
            testcenter_xml_xsd_invalid:'Die XML-Datei entspricht nicht dem angegebenen Schema.',
            testcenter_xml_schema_validator_unavailable:'Die XML-Schemaprüfung ist derzeit nicht verfügbar.'
          };
          file.validationDiagnostics=diagnostics.map(({code,severity})=>({code,severity,
            message:messages[code]??'Die XML-Datei konnte nicht vollständig geprüft werden.'}));
          // The notice generator emits only fixed deprecation paths and an
          // attachment count for XML; raw validation/roster text stays private.
          const notices=readWorkspaceFileReport({sourcePackageId:source.sourcePackageId,fileName:source.fileName,
            fileType:file.fileType,status:source.status,uploadedAt:source.uploadedAt,fileSizeBytes:file.fileSizeBytes,
            sourceText:text,resourceIdentifier:null});
          for(const level of ['warning','info'] as const)for(const message of notices[level]??[]){
            file.validationDiagnostics.push({code:'workspace_xml_'+level,severity:level,message});
          }
        }
        // The replacement event commits with the new physical revision. Only
        // the catalog's current revision can carry its overwrite warning.
        for (const file of catalog.items) {
          if (file.status === 'rejected' || sourceFileEvents.get(file.sourcePackageId)?.mode !== 'replaced') continue;
          (file.validationDiagnostics ??= []).push({
            code: 'workspace_file_overwritten',
            severity: 'warning',
            message: workspaceFileOverwriteWarning(file.fileName)
          });
        }
        return catalog;
      },
      async listSourcePackages(input) {
        const workspace = await requireWorkspace(
          repository,
          input.tenantKey,
          input.workspaceKey
        );
        const sourcePackages = await repository.listSourcePackagesByWorkspace(
          workspace.tenantId,
          workspace.workspaceId
        );
        const [
          importJobs,
          contentReleases,
          participantSessions,
          testRuns,
          activityEvents
        ] = await Promise.all([
          repository.listImportJobsByWorkspace(
            workspace.tenantId,
            workspace.workspaceId
          ),
          repository.listContentReleasesByWorkspace(
            workspace.tenantId,
            workspace.workspaceId
          ),
          repository.listParticipantSessionsByWorkspace(
            workspace.tenantId,
            workspace.workspaceId
          ),
          repository.listTestRunsByWorkspace(
            workspace.tenantId,
            workspace.workspaceId
          ),
          repository.listWorkspaceActivityEventsByWorkspace(
            workspace.tenantId,
            workspace.workspaceId
          )
        ]);
        const workspaceSourcePackageReferences =
          collectWorkspaceSourcePackageReferences({
            sourcePackages,
            activityEvents,
            xmlSchemaProfile: xmlValidationContext.profile
          });

        const limit = Math.max(1, Math.min(input.limit ?? 100, 500));

        const sortBy = input.sortBy ?? "uploadedAt";
        const sortDirection = input.sortDirection ?? "desc";
        const direction = sortDirection === "asc" ? 1 : -1;

        const allItems = sourcePackages.map<WorkspaceSourcePackageListItem>(
          sourcePackage => {
            const sourcePackageImportJobs = importJobs
              .filter(
                importJob => importJob.sourcePackageId === sourcePackage.sourcePackageId
              )
              .sort((left, right) => right.createdAt.localeCompare(left.createdAt));
            const latestImportJob = sourcePackageImportJobs[0] ?? null;
            const importJobIds = new Set(
              sourcePackageImportJobs.map(importJob => importJob.importJobId)
            );
            const decodedDocument = decodePersistedSourceDocument(sourcePackage);
            const deletionReadiness = buildSourcePackageDeletionReadiness({
              sourcePackage,
              importJobs: sourcePackageImportJobs,
              contentReleases,
              participantSessions,
              testRuns,
              workspaceSourcePackageReferences
            });

            return {
              sourcePackage: toSourcePackageListSummary(sourcePackage)!,
              fileType: classifyWorkspaceSourcePackage(
                sourcePackage,
                decodedDocument
              ),
              latestImportJob,
              fileSizeBytes: decodedDocument?.bytes.byteLength ?? null,
              downloadAvailable: decodedDocument !== null,
              importJobCount: sourcePackageImportJobs.length,
              contentReleaseCount: contentReleases.filter(contentRelease =>
                importJobIds.has(contentRelease.importJobId)
              ).length,
              canDelete: deletionReadiness.canDelete,
              blockingDependencyCount:
                deletionReadiness.blockingDependencies.length
            };
          }
        );
        const summarizeItems = (
          items: WorkspaceSourcePackageListItem[]
        ): Omit<WorkspaceSourcePackageListSummary, "fileTypes"> => ({
          totalCount: items.length,
          validCount: items.filter(
            item => item.sourcePackage.status === "accepted"
          ).length,
          pendingCount: items.filter(
            item => item.sourcePackage.status === "uploaded"
          ).length,
          invalidCount: items.filter(
            item => item.sourcePackage.status === "rejected"
          ).length,
          warningFileCount: items.filter(item =>
            item.latestImportJob?.diagnostics.some(
              diagnostic => diagnostic.severity === "warning"
            )
          ).length
        });
        const workspaceSummary: WorkspaceSourcePackageListSummary = {
          ...summarizeItems(allItems),
          fileTypes: workspaceFileTypes.map(fileType => ({
            fileType,
            ...summarizeItems(
              allItems.filter(item => item.fileType === fileType)
            )
          }))
        };
        const filteredItems = allItems.filter(
          item =>
            (!input.status || item.sourcePackage.status === input.status) &&
            (!input.fileType || item.fileType === input.fileType) &&
            (!input.mediaType || item.sourcePackage.mediaType === input.mediaType) &&
            (!input.fileName || item.sourcePackage.fileName === input.fileName) &&
            (!input.latestImportStatus ||
              item.latestImportJob?.status === input.latestImportStatus)
        );

        const items = filteredItems
          .sort((left, right) => {
            let comparison = 0;
            if (sortBy === "fileName") {
              comparison = left.sourcePackage.fileName.localeCompare(
                right.sourcePackage.fileName,
                undefined,
                { sensitivity: "base" }
              );
            } else if (sortBy === "fileSize") {
              comparison =
                (left.fileSizeBytes ?? -1) - (right.fileSizeBytes ?? -1);
            } else {
              comparison = left.sourcePackage.uploadedAt.localeCompare(
                right.sourcePackage.uploadedAt
              );
            }
            if (comparison !== 0) {
              return comparison * direction;
            }
            return left.sourcePackage.sourcePackageId.localeCompare(
              right.sourcePackage.sourcePackageId
            );
          })
          .slice(0, limit);

        return {
          items,
          filteredCount: filteredItems.length,
          workspaceSummary
        };
      },
      async exportSourcePackagesCsv(input) {
        const { items } = await this.listSourcePackages(input);

        return formatSourcePackagesCsv({
          tenantKey: input.tenantKey,
          workspaceKey: input.workspaceKey,
          items
        });
      },
      async getImportJobDetail(input) {
        const workspace = await requireWorkspace(
          repository,
          input.tenantKey,
          input.workspaceKey
        );
        const importJob = await repository.getImportJobById(input.importJobId);

        if (
          !importJob ||
          importJob.tenantId !== workspace.tenantId ||
          importJob.workspaceId !== workspace.workspaceId
        ) {
          throw new FirstSliceError(
            404,
            "import_job_not_found",
            `Import job '${input.importJobId}' was not found in workspace '${input.workspaceKey}'.`
          );
        }

        const sourcePackage = await repository.getSourcePackageById(
          importJob.sourcePackageId
        );
        const [contentReleases, activityEvents] = await Promise.all([
          repository.listContentReleasesByWorkspace(
            workspace.tenantId,
            workspace.workspaceId
          ),
          repository.listWorkspaceActivityEventsByWorkspace(
            workspace.tenantId,
            workspace.workspaceId
          )
        ]);
        const contentRelease =
          contentReleases.find(
            candidate => candidate.importJobId === importJob.importJobId
          ) ?? null;
        const rosterImportDetails = activityEvents.find(
          activityEvent =>
            activityEvent.eventType === "participant_roster_imported" &&
            activityEvent.details.importJobId === importJob.importJobId
        )?.details;
        const participantRosterImport =
          rosterImportDetails &&
          Array.isArray(rosterImportDetails.sourceFileNames) &&
          rosterImportDetails.sourceFileNames.every(
            fileName => typeof fileName === "string"
          ) &&
          typeof rosterImportDetails.importedCount === "number" &&
          Number.isSafeInteger(rosterImportDetails.importedCount) &&
          typeof rosterImportDetails.updatedCount === "number" &&
          Number.isSafeInteger(rosterImportDetails.updatedCount) &&
          typeof rosterImportDetails.operationalLoginCandidateCount === "number" &&
          Number.isSafeInteger(
            rosterImportDetails.operationalLoginCandidateCount
          )
            ? {
                sourceFileNames: rosterImportDetails.sourceFileNames,
                importedCount: rosterImportDetails.importedCount,
                updatedCount: rosterImportDetails.updatedCount,
                operationalLoginCandidateCount:
                  rosterImportDetails.operationalLoginCandidateCount
              }
            : null;

        return {
          importJob,
          sourcePackage,
          contentRelease,
          participantRosterImport
        };
      },
      async listImportJobs(input) {
        const workspace = await requireWorkspace(
          repository,
          input.tenantKey,
          input.workspaceKey
        );
        const sourcePackages = await repository.listSourcePackagesByWorkspace(
          workspace.tenantId,
          workspace.workspaceId
        );
        const importJobs = await repository.listImportJobsByWorkspace(
          workspace.tenantId,
          workspace.workspaceId
        );

        const limit = Math.max(1, Math.min(input.limit ?? 100, 500));

        return importJobs
          .filter(
            importJob =>
              (!input.status || importJob.status === input.status) &&
              (!input.sourcePackageId ||
                importJob.sourcePackageId === input.sourcePackageId)
          )
          .sort((left, right) => right.createdAt.localeCompare(left.createdAt))
          .slice(0, limit)
          .map<WorkspaceImportJobListItem>(importJob => ({
            importJob,
            sourcePackage: toSourcePackageListSummary(
              sourcePackages.find(
                sourcePackage =>
                  sourcePackage.sourcePackageId === importJob.sourcePackageId
              ) ?? null
            )
          }));
      },
      async exportImportJobsCsv(input) {
        const items = await this.listImportJobs(input);

        return formatImportJobsCsv({
          tenantKey: input.tenantKey,
          workspaceKey: input.workspaceKey,
          items
        });
      },
      async getContentReleaseDetail(input) {
        const workspace = await requireWorkspace(
          repository,
          input.tenantKey,
          input.workspaceKey
        );
        const contentRelease = await requireContentRelease(
          repository,
          input.contentReleaseId
        );

        if (
          contentRelease.tenantId !== workspace.tenantId ||
          contentRelease.workspaceId !== workspace.workspaceId
        ) {
          throw new FirstSliceError(
            404,
            "content_release_not_found",
            `Content release '${input.contentReleaseId}' was not found in workspace '${input.workspaceKey}'.`
          );
        }

        const importJob = await repository.getImportJobById(contentRelease.importJobId);
        const sourcePackage = importJob
          ? await repository.getSourcePackageById(importJob.sourcePackageId)
          : null;
        const allParticipantSessions = (
          await repository.listParticipantSessionsByWorkspace(
            workspace.tenantId,
            workspace.workspaceId
          )
        );
        const participantSessions = allParticipantSessions
          .filter(
            participantSession =>
              participantSession.contentReleaseId === contentRelease.contentReleaseId
          )
          .sort((left, right) => right.createdAt.localeCompare(left.createdAt));
        const participantRosterEntries =
          await repository.listParticipantRosterEntriesByWorkspace(
            workspace.tenantId,
            workspace.workspaceId
          );
        const sessionIds = new Set(
          participantSessions.map(
            participantSession => participantSession.participantSessionId
          )
        );
        const testRuns = (
          await repository.listTestRunsByWorkspace(workspace.tenantId, workspace.workspaceId)
        )
          .filter(testRun => sessionIds.has(testRun.participantSessionId))
          .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));
        const allTestRuns = await repository.listTestRunsByWorkspace(
          workspace.tenantId,
          workspace.workspaceId
        );
        const allImportJobs = await repository.listImportJobsByWorkspace(
          workspace.tenantId,
          workspace.workspaceId
        );
        const allSourcePackages = await repository.listSourcePackagesByWorkspace(
          workspace.tenantId,
          workspace.workspaceId
        );
        const allContentReleases = await repository.listContentReleasesByWorkspace(
          workspace.tenantId,
          workspace.workspaceId
        );
        const activatedReleases = [...allContentReleases]
          .filter(candidate => candidate.activatedAt !== null)
          .sort((left, right) =>
            (left.activatedAt ?? left.createdAt).localeCompare(
              right.activatedAt ?? right.createdAt
            )
          );
        const activatedIndex = activatedReleases.findIndex(
          candidate =>
            candidate.contentReleaseId === contentRelease.contentReleaseId
        );
        const previousActivatedContentReleaseId =
          activatedIndex > 0
            ? activatedReleases[activatedIndex - 1]?.contentReleaseId ?? null
            : null;
        const nextActivatedContentReleaseId =
          activatedIndex >= 0 &&
          activatedIndex < activatedReleases.length - 1
            ? activatedReleases[activatedIndex + 1]?.contentReleaseId ?? null
            : null;

        return {
          contentRelease,
          importJob,
          sourcePackage,
          participantSessions,
          participantRosterEntries,
          testRuns,
          previousActivatedContentReleaseId,
          nextActivatedContentReleaseId,
          workspaceReleaseHistory: buildWorkspaceContentReleaseListItems({
            contentReleases: allContentReleases,
            importJobs: allImportJobs,
            sourcePackages: allSourcePackages,
            participantSessions: allParticipantSessions,
            testRuns: allTestRuns
          })
        };
      },
      async listParticipantSessions(input) {
        const workspace = await requireWorkspace(
          repository,
          input.tenantKey,
          input.workspaceKey
        );
        const participantSessions =
          await repository.listParticipantSessionsByWorkspace(
            workspace.tenantId,
            workspace.workspaceId
          );
        const participantRosterEntries =
          await repository.listParticipantRosterEntriesByWorkspace(
            workspace.tenantId,
            workspace.workspaceId
          );
        const testRuns = await repository.listTestRunsByWorkspace(
          workspace.tenantId,
          workspace.workspaceId
        );
        const contentReleases = await listRuntimeContentReleases(
          workspace.tenantId,
          workspace.workspaceId
        );
        const participantRosterEntriesByLoginKey = new Map(
          participantRosterEntries.map(entry => [entry.loginKey, entry])
        );
        const contentReleaseSummariesById = new Map(
          contentReleases.map(contentRelease => [
            contentRelease.contentReleaseId,
            toContentReleaseSummary(contentRelease)
          ])
        );

        const limit = Math.max(1, Math.min(input.limit ?? 100, 500));

        return participantSessions
          .map<WorkspaceParticipantSessionListItem>(participantSession => {
            const sessionRuns = testRuns
              .filter(
                testRun =>
                  testRun.participantSessionId ===
                  participantSession.participantSessionId
              )
              .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));

            return {
              participantSession,
              participantRosterEntry: toPublicParticipantRosterEntry(
                participantRosterEntriesByLoginKey.get(
                  participantSession.loginKey
                )
              ),
              latestTestRun: sessionRuns[0] ?? null,
              contentRelease: participantSession.contentReleaseId === null ? null : contentReleaseSummariesById.get(
                participantSession.contentReleaseId
              ) ?? null
            };
          })
          .filter(item => {
            const participantSession = item.participantSession;
            if (input.status && participantSession.status !== input.status) {
              return false;
            }
            if (input.groupKey && participantSession.groupKey !== input.groupKey) {
              return false;
            }
            if (input.loginKey && participantSession.loginKey !== input.loginKey) {
              return false;
            }
            if (
              input.bookletKey &&
              item.latestTestRun?.bookletKey !== input.bookletKey &&
              item.participantRosterEntry?.bookletKey !== input.bookletKey
            ) {
              return false;
            }
            if (
              input.contentReleaseId &&
              participantSession.contentReleaseId !== input.contentReleaseId
            ) {
              return false;
            }
            return true;
          })
          .sort((left, right) =>
            right.participantSession.createdAt.localeCompare(
              left.participantSession.createdAt
            )
          )
          .slice(0, limit);
      },
      async exportParticipantSessionsCsv(input) {
        const items = await this.listParticipantSessions(input);
        return formatParticipantSessionsCsv({
          tenantKey: input.tenantKey,
          workspaceKey: input.workspaceKey,
          items
        });
      },
      async importParticipantRoster(input) {
        return importParticipantRosterDocumentsForWorkspace({
          tenantKey: input.tenantKey,
          workspaceKey: input.workspaceKey,
          rosterDocuments: [
            {
              sourceFileName: "participant-roster.xml",
              rosterText: input.rosterText
            }
          ]
        });
      },
      async listParticipantRoster(input) {
        const workspace = await requireWorkspace(
          repository,
          input.tenantKey,
          input.workspaceKey
        );
        const entries = await repository.listParticipantRosterEntriesByWorkspace(
          workspace.tenantId,
          workspace.workspaceId
        );
        const [activeRelease, operationalLoginCandidates] = await Promise.all([
          getActiveWorkspaceRelease(
            repository,
            workspace.tenantId,
            workspace.workspaceId
          ),
          repository.listOperationalLoginMigrationCandidatesByWorkspace(
            workspace.tenantId,
            workspace.workspaceId
          )
        ]);
        return {
          items: buildParticipantRosterReadItems(entries, activeRelease),
          operationalLoginCandidates
        };
      },
      async exportParticipantRosterCsv(input) {
        const workspace = await requireWorkspace(
          repository,
          input.tenantKey,
          input.workspaceKey
        );
        const entries = await repository.listParticipantRosterEntriesByWorkspace(
          workspace.tenantId,
          workspace.workspaceId
        );
        const items = buildParticipantRosterReadItems(
          entries,
          await getActiveWorkspaceRelease(
            repository,
            workspace.tenantId,
            workspace.workspaceId
          )
        );
        return formatParticipantRosterCsv({
          tenantKey: input.tenantKey,
          workspaceKey: input.workspaceKey,
          items
        });
      },
      async getParticipantSessionDetail(input) {
        const workspace = await requireWorkspace(
          repository,
          input.tenantKey,
          input.workspaceKey
        );
        const participantSession = await requireParticipantSession(
          repository,
          input.participantSessionId
        );

        if (
          participantSession.tenantId !== workspace.tenantId ||
          participantSession.workspaceId !== workspace.workspaceId
        ) {
          throw new FirstSliceError(
            404,
            "participant_session_not_found",
            `Participant session '${input.participantSessionId}' was not found in workspace '${input.workspaceKey}'.`
          );
        }

        const [
          contentRelease,
          rawTestRuns,
          workspaceReviews,
          participantRosterEntries
        ] = await Promise.all([
          participantSession.contentReleaseId === null ? Promise.resolve(null) : repository.getContentReleaseById(participantSession.contentReleaseId),
          repository.listTestRunsByParticipantSessionId(
            participantSession.participantSessionId
          ),
          repository.listWorkspaceReviewsByWorkspace(
            workspace.tenantId,
            workspace.workspaceId
          ),
          repository.listParticipantRosterEntriesByWorkspace(
            workspace.tenantId,
            workspace.workspaceId
          )
        ]);
        const testRuns = rawTestRuns
          .map(normalizeTestRun)
          .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));
        const testRunIds = new Set(testRuns.map(testRun => testRun.testRunId));
        const reviews = workspaceReviews
          .map(normalizeWorkspaceReview)
          .filter(
            review =>
              review.participantSessionId ===
                participantSession.participantSessionId &&
              testRunIds.has(review.testRunId)
          )
          .sort(
            (left, right) =>
              right.updatedAt.localeCompare(left.updatedAt) ||
              right.reviewId.localeCompare(left.reviewId)
          );

        return {
          participantSession,
          participantRosterEntry: toPublicParticipantRosterEntry(
            participantRosterEntries.find(
              entry => entry.loginKey === participantSession.loginKey
            )
          ),
          contentRelease: contentRelease ?? null,
          testRuns,
          runSummaries: testRuns.map(testRun => ({
            testRun,
            responseCount: Object.keys(testRun.unitResponses).length,
            reviewCount: reviews.filter(
              review => review.testRunId === testRun.testRunId
            ).length
          })),
          responseCount: testRuns.reduce(
            (total, testRun) => total + Object.keys(testRun.unitResponses).length,
            0
          ),
          reviewCount: reviews.length,
          reviews
        };
      },
      async listDetailedResponses(input) {
        const workspace = await requireWorkspace(repository, input.tenantKey, input.workspaceKey);
        const rows = await listDetailedResponsesForWorkspace(repository, workspace, input, workspaceFiles.projectRelease);
        await input.verifyCurrentAccess?.({ tenantId: workspace.tenantId, workspaceId: workspace.workspaceId });
        return rows;
      },
      async listGroupResults(input) {
        const workspace = await requireWorkspace(
          repository,
          input.tenantKey,
          input.workspaceKey
        );
        const scope = {...input, tenantId: workspace.tenantId, workspaceId: workspace.workspaceId};
        return readGroupResultsForWorkspace(repository, scope);
      },
      async listCompleteGroupResults(input) {
        const {tenantId, workspaceId} = await requireWorkspace(repository, input.tenantKey, input.workspaceKey);
        const scope = {...input, tenantId, workspaceId};
        const inventory = await repository.getOriginalGroupResultInventory(tenantId, workspaceId);
        const canonicalPeople = new Set(inventory.people.filter(person =>
          person.tenantId === tenantId && person.workspaceId === workspaceId &&
          person.originalLoginKey === undefined && !!person.groupKey
        ).map(person => person.participantSessionId));
        // Missing opening markers are included by the existing canonical
        // summary for older data. A known unopened run adds no visible result.
        const includesCanonical = inventory.runs.some(run =>
          run.tenantId === tenantId && run.workspaceId === workspaceId &&
          run.lastOpenedAt !== null && canonicalPeople.has(run.participantSessionId)
        );
        if (!includesCanonical) {
          return {includesCanonical, items: projectOriginalGroupResults({...scope, ...inventory})};
        }
        const summaries = await readGroupResultsForWorkspace(repository, {...scope, requireCompleteNativeHistory: true}, inventory);
        const items = summaries.map(summary => ({
          groupName: summary.groupKey,
          groupLabel: summary.groupLabel,
          bookletsStarted: summary.bookletsStarted,
          numUnitsMin: summary.numUnitsMin,
          numUnitsMax: summary.numUnitsMax,
          numUnitsTotal: summary.numUnitsTotal,
          numUnitsAvg: summary.numUnitsAvg,
          lastChange: summary.lastChangeAt ? Math.floor(Date.parse(summary.lastChangeAt) / 1000) : 0
        })).sort((left, right) => left.groupName.localeCompare(right.groupName));
        return {includesCanonical, items};
      },
      async exportResponseCsv(input) {
        const workspace = await requireWorkspace(repository, input.tenantKey, input.workspaceKey);
        const maximum = resultExportReadLimit(input.completeSelection);
        const rows = await listDetailedResponsesForWorkspace(repository, workspace, {
          ...input,
          limit: input.completeSelection ? maximum : input.limit ?? maximum,
          limitMaximum: maximum
        }, workspaceFiles.projectRelease);
        assertCompleteResultExport(rows.length, input.completeSelection);
        const csv = formatResponseCsv(rows);
        await input.verifyCurrentAccess?.({ tenantId: workspace.tenantId, workspaceId: workspace.workspaceId });
        return csv;
      },
      async exportOriginalResultArchive(input) {
        const workspace = await requireWorkspace(
          repository,
          input.tenantKey,
          input.workspaceKey
        );
        const selectedGroupKeys = input.groupKeys === undefined ? undefined : Array.from(
          new Set(input.groupKeys.map(groupKey => groupKey.trim()).filter(Boolean))
        ).sort();
        const maximumGroups = input.completeSelection ? MAX_SELECTED_RESULT_GROUPS : 100;
        if (selectedGroupKeys && selectedGroupKeys.length > maximumGroups) {
          throw new FirstSliceError(
            400,
            "result_archive_group_limit_exceeded",
            `At most ${maximumGroups} result groups can be exported at once.`
          );
        }
        const [
          participantSessions,
          participantRosterEntries,
          testRuns,
          reviews,
          testLogs,
          contentReleases,
          activityEvents
        ] = await Promise.all([
          repository.listParticipantSessionsByWorkspace(
            workspace.tenantId,
            workspace.workspaceId
          ),
          repository.listParticipantRosterEntriesByWorkspace(
            workspace.tenantId,
            workspace.workspaceId
          ),
          repository.listTestRunsByWorkspace(
            workspace.tenantId,
            workspace.workspaceId
          ),
          repository.listWorkspaceReviewsByWorkspace(
            workspace.tenantId,
            workspace.workspaceId
          ),
          repository.listParticipantTestLogsByWorkspace(
            workspace.tenantId,
            workspace.workspaceId
          ),
          repository.listContentReleasesByWorkspace(
            workspace.tenantId,
            workspace.workspaceId
          ),
          repository.listWorkspaceActivityEventsByWorkspace(workspace.tenantId, workspace.workspaceId, originalReviewUnitEventTypes)
        ]);
        const groupKeys = selectedGroupKeys ?? Array.from(
          new Set(participantSessions.map(session => session.groupKey))
        ).sort();
        const nativePeople = participantSessions.filter(person =>
          person.tenantId === workspace.tenantId && person.workspaceId === workspace.workspaceId &&
          typeof person.originalLoginKey === "string"
        );
        const selectedKeys = new Set(groupKeys);
        const hasSelectedNativePeople = nativePeople.some(person => selectedKeys.has(person.groupKey));
        const nativeScope = {
          tenantId: workspace.tenantId, workspaceId: workspace.workspaceId,
          groups: selectedGroupKeys ?? null, archive: true as const
        };
        const [nativeUnits, nativeReviews, nativeLogs] = await Promise.all([
          readOriginalArchiveNativeUnits(repository, {
            tenantId:workspace.tenantId,workspaceId:workspace.workspaceId,testRuns,participantSessions,groupKeys
          }),
          hasSelectedNativePeople
            ? repository.getOriginalWorkspaceReportSnapshot({
                ...nativeScope, type:"review"
              }).catch(error => {
                if (error instanceof FirstSliceError && error.errorCode === "original_report_history_unknown") {
                  throw originalReviewHistoryUnavailable();
                }
                throw error;
              })
            : undefined,
          hasSelectedNativePeople
            ? repository.getOriginalWorkspaceReportSnapshot({...nativeScope, type:"log"}).catch(error => {
                if (error instanceof FirstSliceError && error.errorCode === "original_report_history_unknown") {
                  throw new FirstSliceError(409,"original_log_history_unknown","The historical native log identity is unavailable.");
                }
                throw error;
              })
            : undefined
        ]);
        if (nativeReviews && nativeReviews.type !== "review") throw originalReviewHistoryUnavailable();
        if (nativeLogs && nativeLogs.type !== "log") {
          throw new FirstSliceError(409,"original_log_history_unknown","The historical native log identity is unavailable.");
        }
        let nativeReviewReport:PreparedOriginalWorkspaceReviews | undefined;
        if (nativeReviews) {
          nativeReviewReport = await prepareOriginalWorkspaceReviewRows({
            scope:workspace, rows:nativeReviews.rows, timeZone:participantAccessTimeZone,
            readLabels:(scope,name)=>originalTestFiles.reviewLabels(scope,parseOriginalTestName(name).fileId)
          });
        }
        // Native rows are authoritative from one workspace snapshot. A concurrent
        // mirror write must never be exported as a second, legacy Review.
        const nativePersonIds = new Set(nativePeople.map(person => person.participantSessionId));
        const archive = createOriginalResultArchive({
          nativeReviewReport,
          nativeLogs: nativeLogs?.rows ?? [],
          nativePersonIds,
          tenantKey: input.tenantKey,
          workspaceKey: input.workspaceKey,
          groupKeys,
          nativeUnits,
          generatedAt: now(),
          participantSessions,
          participantRosterEntries,
          testRuns,
          reviews,
          testLogs,
          contentReleases,
          activityEvents
        });
        if (input.verifyCurrentAccess) {
          await input.verifyCurrentAccess({
            tenantId: workspace.tenantId, workspaceId: workspace.workspaceId
          });
        }
        return archive;
      },
      async getContentReleaseActivationReadiness(input) {
        const workspace = await requireWorkspace(
          repository,
          input.tenantKey,
          input.workspaceKey
        );
        const contentRelease = await requireContentRelease(
          repository,
          input.contentReleaseId
        );

        if (
          contentRelease.tenantId !== workspace.tenantId ||
          contentRelease.workspaceId !== workspace.workspaceId
        ) {
          throw new FirstSliceError(
            404,
            "content_release_not_found",
            `Content release '${input.contentReleaseId}' was not found in workspace '${input.workspaceKey}'.`
          );
        }

        const activeRelease = await getActiveWorkspaceRelease(
          repository,
          workspace.tenantId,
          workspace.workspaceId
        );
        const blockingOpenRuns =
          activeRelease &&
          activeRelease.contentReleaseId !== contentRelease.contentReleaseId
            ? await listOpenMonitorRunsForActiveRelease({
                repository,
                tenantId: workspace.tenantId,
                workspaceId: workspace.workspaceId,
                activeContentRelease: activeRelease,
                resolveRelease: workspaceFiles.projectRelease,
                timestamp: now()
              })
            : [];
        const participantRosterEntries =
          await repository.listParticipantRosterEntriesByWorkspace(
            workspace.tenantId,
            workspace.workspaceId
          );
        const participantRosterWarnings = buildParticipantRosterReadItems(
          participantRosterEntries,
          contentRelease
        ).filter(item => item.validationWarnings.length > 0);

        return {
          contentRelease,
          activeContentReleaseId: activeRelease?.contentReleaseId ?? null,
          canActivate: blockingOpenRuns.length === 0,
          blockingOpenRuns,
          participantRosterWarnings
        };
      },
      async listContentReleases(input) {
        const workspace = await requireWorkspace(
          repository,
          input.tenantKey,
          input.workspaceKey
        );
        const importJobs = await repository.listImportJobsByWorkspace(
          workspace.tenantId,
          workspace.workspaceId
        );
        const sourcePackages = await repository.listSourcePackagesByWorkspace(
          workspace.tenantId,
          workspace.workspaceId
        );
        const participantSessions =
          await repository.listParticipantSessionsByWorkspace(
            workspace.tenantId,
            workspace.workspaceId
          );
        const testRuns = await repository.listTestRunsByWorkspace(
          workspace.tenantId,
          workspace.workspaceId
        );
        const contentReleases = await repository.listContentReleasesByWorkspace(
          workspace.tenantId,
          workspace.workspaceId
        );
        const matchingImportJobIds = input.sourcePackageId
          ? new Set(
              importJobs
                .filter(
                  importJob => importJob.sourcePackageId === input.sourcePackageId
                )
                .map(importJob => importJob.importJobId)
            )
          : null;
        const limit = Math.max(1, Math.min(input.limit ?? 100, 500));

        return buildWorkspaceContentReleaseListItems({
          contentReleases: contentReleases.filter(
            contentRelease =>
              (!input.status || contentRelease.status === input.status) &&
              (!input.importJobId ||
                contentRelease.importJobId === input.importJobId) &&
              (!matchingImportJobIds ||
                matchingImportJobIds.has(contentRelease.importJobId))
          ),
          importJobs,
          sourcePackages,
          participantSessions,
          testRuns
        }).slice(0, limit);
      },
      async exportContentReleasesCsv(input) {
        const items = await this.listContentReleases(input);

        return formatContentReleasesCsv({
          tenantKey: input.tenantKey,
          workspaceKey: input.workspaceKey,
          items
        });
      },
      async listSystemCheckReports(input) {
        return readSystemCheckReports(input);
      },
      async exportSystemCheckReportsCsv(input) {
        return exportSystemCheckReportsCsv(input);
      },
      async exportSystemCheckReportsJson(input) {
        return exportSystemCheckReportsJson(input);
      },
      async exportOriginalSystemCheckReports({checkIds,format,...scope}) {
        const records = await readSystemCheckReportRecords({
          ...scope, originalCheckIds: checkIds
        });
        return formatOriginalSystemCheckReports(records, format, legacySystemCheckFileData);
      },
      async listOriginalSystemCheckReportOverview(scope) {
        const records = await readSystemCheckReportRecords({
          ...scope, originalCheckIds: null
        });
        return summarizeOriginalSystemCheckReports(records);
      },
      async getSystemCheckReportStatistics(input) {
        return buildSystemCheckReportStatistics(input);
      }
    },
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
    contentIntake: {
      async createSourcePackage(input) {
        const workspace = await requireWorkspace(
          repository,
          input.tenantKey,
          input.workspaceKey
        );
        const sourceDocument = normalizeOptionalSourceDocument(
          input.sourceDocument
        );
        const sourcePackage: SourcePackage = {
          sourcePackageId: idGenerator(),
          tenantId: workspace.tenantId,
          workspaceId: workspace.workspaceId,
          fileName: normalizeSourcePackageFileName(input.fileName),
          mediaType: normalizeSourcePackageText(
            input.mediaType,
            "mediaType",
            "source_package_media_type_required"
          ),
          contentStructure: input.contentStructure ?? null,
          sourceDocument: sourceDocument ?? null,
          status: "uploaded",
          uploadedAt: now()
        };
        await assertWorkspaceSourcePackageIdentitiesAvailable({
          workspace,
          sourcePackage
        });
        await assertTenantTesttakersIdentitiesAvailable({
          workspace,
          sourcePackage
        });
        await repository.saveSourcePackage(sourcePackage);
        await recordWorkspaceActivity({
          tenantId: workspace.tenantId,
          workspaceId: workspace.workspaceId,
          eventType: "source_package_created",
          subjectType: "source_package",
          subjectId: sourcePackage.sourcePackageId,
          summary: `Source package '${sourcePackage.fileName}' uploaded.`,
          details: {
            fileName: sourcePackage.fileName,
            mediaType: sourcePackage.mediaType
          }
        });
        return sourcePackage;
      },
      async assembleSourcePackages(input) {
        const workspace = await requireWorkspace(
          repository,
          input.tenantKey,
          input.workspaceKey
        );
        if (
          !Array.isArray(input.sourcePackageIds) ||
          input.sourcePackageIds.length < 2 ||
          input.sourcePackageIds.length > 100 ||
          input.sourcePackageIds.some(
            sourcePackageId =>
              typeof sourcePackageId !== "string" || !sourcePackageId.trim()
          )
        ) {
          throw new FirstSliceError(
            400,
            "source_package_assembly_selection_invalid",
            "sourcePackageIds must contain between 2 and 100 source package ids."
          );
        }
        const sourcePackageIds = input.sourcePackageIds.map(sourcePackageId =>
          sourcePackageId.trim()
        );
        if (new Set(sourcePackageIds).size !== sourcePackageIds.length) {
          throw new FirstSliceError(
            400,
            "source_package_assembly_selection_duplicate",
            "sourcePackageIds must not contain duplicates."
          );
        }
        const [workspaceSourcePackages, workspaceActivityEvents] =
          await Promise.all([
            repository.listSourcePackagesByWorkspace(
              workspace.tenantId,
              workspace.workspaceId
            ),
            repository.listWorkspaceActivityEventsByWorkspace(
              workspace.tenantId,
              workspace.workspaceId
            )
          ]);
        const sourcePackageById = new Map(
          workspaceSourcePackages.map(sourcePackage => [
            sourcePackage.sourcePackageId,
            sourcePackage
          ])
        );
        const sourcePackages = sourcePackageIds.map(sourcePackageId => {
          const sourcePackage = sourcePackageById.get(sourcePackageId);
          if (!sourcePackage) {
            throw new FirstSliceError(
              404,
              "source_package_not_found",
              `Source package '${sourcePackageId}' was not found in workspace '${input.workspaceKey}'.`
            );
          }
          return sourcePackage;
        });
        const fileNameInput = normalizeSourcePackageFileName(input.fileName);
        const fileName = normalizeSourcePackageFileName(
          fileNameInput.toLowerCase().endsWith(".zip")
            ? fileNameInput
            : `${fileNameInput}.zip`
        );
        const { archive, members } = assembleSourcePackageArchive(sourcePackages);
        const assembledSourcePackage: SourcePackage = {
          sourcePackageId: idGenerator(),
          tenantId: workspace.tenantId,
          workspaceId: workspace.workspaceId,
          fileName,
          mediaType: "application/zip",
          contentStructure: null,
          sourceDocument: `data:application/zip;base64,${archive.toString("base64")}`,
          status: "uploaded",
          uploadedAt: now()
        };
        const assemblyActivityEvent: WorkspaceActivityEvent = {
          activityEventId: idGenerator(),
          tenantId: workspace.tenantId,
          workspaceId: workspace.workspaceId,
          eventType: "source_package_assembled",
          actorId: null,
          subjectType: "source_package",
          subjectId: assembledSourcePackage.sourcePackageId,
          occurredAt: now(),
          summary: `Source package '${assembledSourcePackage.fileName}' assembled from ${members.length} uploaded files.`,
          details: {
            fileName: assembledSourcePackage.fileName,
            sizeBytes: archive.length,
            sourcePackages: members.map(member => ({
              sourcePackageId: member.sourcePackageId,
              fileName: member.fileName,
              sizeBytes: member.bytes.length
            }))
          }
        };
        const reserved =
          await repository.reserveSourcePackageAssembly({
            assembledSourcePackage,
            assemblyActivityEvent,
            expectedWorkspaceSourcePackageReferenceRevision:
              createWorkspaceSourcePackageReferenceRevision({
                sourcePackages: workspaceSourcePackages,
                activityEvents: workspaceActivityEvents
              })
          });
        if (!reserved) {
          throw new FirstSliceError(
            409,
            "source_package_assembly_conflict",
            "Workspace files changed while the package was being assembled. Refresh the source packages and retry the assembly."
          );
        }
        const importResult = await createImportJobWithRelease({
          tenantKey: input.tenantKey,
          workspaceKey: input.workspaceKey,
          sourcePackageId: assembledSourcePackage.sourcePackageId
        });
        return {
          sourcePackage:
            (await repository.getSourcePackageById(
              assembledSourcePackage.sourcePackageId
            )) ?? assembledSourcePackage,
          assembledFrom: members.map(member => ({
            sourcePackageId: member.sourcePackageId,
            fileName: member.fileName,
            sizeBytes: member.bytes.length
          })),
          ...importResult
        };
      },
      async createImportJob(input) {
        const result = await createImportJobWithRelease(input);
        return result.importJob;
      },
      async retrySourcePackageImport(input) {
        const workspace = await requireWorkspace(
          repository,
          input.tenantKey,
          input.workspaceKey
        );
        const draft = await readSourcePackageImportDraft(workspace, input.sourcePackageId);
        const sourcePackage = draft.source;
        if (sourcePackage.status === "accepted") {
          throw new FirstSliceError(
            409,
            "source_package_retry_not_allowed",
            `Source package '${sourcePackage.fileName}' was already imported successfully. Create a replacement to preserve the imported version.`
          );
        }

        const fileName = normalizeOptionalSourcePackageFileName(input.fileName);
        const mediaType = normalizeOptionalSourcePackageText(
          input.mediaType,
          "mediaType",
          "source_package_media_type_required"
        );
        const sourceDocument = normalizeOptionalSourceDocument(
          input.sourceDocument
        );
        const updatedSourcePackage: SourcePackage = {
          ...sourcePackage,
          fileName: fileName ?? sourcePackage.fileName,
          mediaType: mediaType ?? sourcePackage.mediaType,
          contentStructure:
            input.contentStructure !== undefined
              ? input.contentStructure
              : sourcePackage.contentStructure,
          sourceDocument:
            sourceDocument !== undefined
              ? sourceDocument
              : sourcePackage.sourceDocument,
          status: "uploaded"
        };

        await assertWorkspaceSourcePackageIdentitiesAvailable({
          workspace,
          sourcePackage: updatedSourcePackage,
          excludedSourcePackageIds: [sourcePackage.sourcePackageId]
        });
        await assertTenantTesttakersIdentitiesAvailable({
          workspace,
          sourcePackage: updatedSourcePackage,
          excludedSourcePackageIds: [sourcePackage.sourcePackageId]
        });
        const attempt = startSourcePackageImport(draft, "retry");
        const result = await createImportJobWithRelease({
          tenantKey: input.tenantKey,
          workspaceKey: input.workspaceKey,
          sourcePackageId: updatedSourcePackage.sourcePackageId
        }, { retry: { workspace, attempt, correctedSource: updatedSourcePackage } });
        if (!result.retrySourcePackage) {
          throw new Error("Source package retry completed without its committed source.");
        }
        return {
          sourcePackage: result.retrySourcePackage,
          importJob: result.importJob,
          stagedContentRelease: result.stagedContentRelease,
          ...(result.participantRosterImport
            ? { participantRosterImport: result.participantRosterImport }
            : {})
        };
      },
      replaceSourcePackage: input => replaceSourcePackageInternal(input),
      uploadWorkspaceFile,
      uploadOriginalWorkspaceFiles,
      async getOriginalWorkspaceDependencyChoices(input) {
        return {choices:(await readOriginalWorkspaceDependencyChoices(input)).choices.map(row => row.view)};
      },
      resolveOriginalWorkspaceDependencyChoice,
      replaceWorkspaceFile: input => replaceSourcePackageInternal({...input, fileName: ''}, true),
      async deleteSourcePackage(input) {
        const workspace = await requireWorkspace(
          repository,
          input.tenantKey,
          input.workspaceKey
        );
        const sourcePackage = await requireSourcePackage(repository, input.sourcePackageId);
        if (
          sourcePackage.tenantId !== workspace.tenantId ||
          sourcePackage.workspaceId !== workspace.workspaceId
        ) {
          throw new FirstSliceError(
            404,
            "source_package_not_found",
            `Source package '${input.sourcePackageId}' was not found in workspace '${input.workspaceKey}'.`
          );
        }
        if (input.confirmation !== sourcePackage.fileName) {
          throw new FirstSliceError(
            400,
            "source_package_delete_confirmation_mismatch",
            `Confirm deletion by sending the exact file name '${sourcePackage.fileName}'.`
          );
        }

        const { sourcePackages, activityEvents, importJobs, contentReleases, participantSessions, testRuns } =
          await readSourcePackageDeletionContext(repository, sourcePackage);
        if (input.authority && !selectCurrentWorkspaceFiles(sourcePackages, activityEvents)
          .some(source => source.sourcePackageId === sourcePackage.sourcePackageId)) {
          throw new FirstSliceError(404, "source_package_not_found", "File not found.");
        }
        const references = collectWorkspaceSourcePackageReferences({
          sourcePackages, activityEvents, xmlSchemaProfile: xmlValidationContext.profile
        });
        const readiness = buildSourcePackageDeletionReadiness({
          sourcePackage, importJobs, contentReleases, participantSessions, testRuns,
          workspaceSourcePackageReferences: references
        });
        const retained = input.authority && !readiness.canDelete && !readiness.importJobs.length &&
          readiness.blockingDependencies.every(row => row.dependencyType === 'workspace_source_package_reference')
          ? retainedResourceAssemblies(sourcePackage, sourcePackages, activityEvents, references) : undefined;
        if (!readiness.canDelete && !retained) {
          throw new FirstSliceError(
            409,
            "source_package_delete_blocked",
            `Source package '${sourcePackage.fileName}' is still used and was not deleted.`,
            readiness
          );
        }

        const deletion: WorkspaceSourcePackageDeletion = {
          sourcePackageId: sourcePackage.sourcePackageId,
          fileName: sourcePackage.fileName,
          deletedImportJobCount: readiness.importJobs.length,
          deletedContentReleaseCount: readiness.contentReleases.length
        };
        const deletionActivity = {
          tenantId: workspace.tenantId,
          workspaceId: workspace.workspaceId,
          eventType: retained ? "workspace_file_removed" : "source_package_deleted",
          subjectType: "source_package",
          subjectId: sourcePackage.sourcePackageId,
          summary: retained ? "Workspace file removed. Its source is retained for existing imports." :
            `Source package '${sourcePackage.fileName}' deleted.`,
          details: {
            ...(retained ? {retainedAssemblyIds: retained} : {}),
            fileName: sourcePackage.fileName,
            mediaType: sourcePackage.mediaType,
            deletedImportJobCount: deletion.deletedImportJobCount,
            deletedContentReleaseCount: deletion.deletedContentReleaseCount
          }
        } satisfies Parameters<typeof buildWorkspaceActivity>[0];
        const recordsDeletionAtomically = Boolean(input.authority) || sourcePackage.fileName.startsWith('Testtakers/');
        const deleted = await repository.deleteSourcePackageAggregate({
          tenantId: workspace.tenantId,
          workspaceId: workspace.workspaceId,
          sourcePackageId: sourcePackage.sourcePackageId,
          expectedImportJobIds: readiness.importJobs.map(
            importJob => importJob.importJobId
          ),
          expectedContentReleaseIds: readiness.contentReleases.map(
            contentRelease => contentRelease.contentReleaseId
          ),
          expectedWorkspaceSourcePackageReferenceRevision:
            createWorkspaceSourcePackageReferenceRevision({
              sourcePackages,
              activityEvents
            }),
          authority: input.authority,
          ...(recordsDeletionAtomically ? {
            deletionActivityEvent: buildWorkspaceActivity(deletionActivity)
          } : {})
        });
        if (!deleted) {
          throw new FirstSliceError(
            409,
            "source_package_delete_conflict",
            "Source package dependencies changed while deletion was being confirmed. Refresh deletion readiness and try again."
          );
        }

        if (!recordsDeletionAtomically) await recordWorkspaceActivity(deletionActivity);
        if(sourcePackage.fileName.startsWith('Testtakers/')&&selectOriginalPhysicalWorkspaceFiles({sourcePackages,activityEvents}).some(row=>row.sourcePackageId===sourcePackage.sourcePackageId))await importRosterOnlyWorkspaceFile(sourcePackage,input,input.authority);
        return deletion;
      },
      async activateContentRelease(input) {
        const workspace = await requireWorkspace(
          repository,
          input.tenantKey,
          input.workspaceKey
        );
        const expectedRevision = await repository.getContentReleaseActivationRevision(workspace.tenantId, workspace.workspaceId);
        const targetRelease = await requireContentRelease(
          repository,
          input.contentReleaseId
        );

        if (
          targetRelease.tenantId !== workspace.tenantId ||
          targetRelease.workspaceId !== workspace.workspaceId
        ) {
          throw new FirstSliceError(
            404,
            "content_release_not_found",
            `Content release '${input.contentReleaseId}' was not found in workspace '${input.workspaceKey}'.`
          );
        }

        const activatedAt = now();
        const workspaceReleases = await repository.listContentReleasesByWorkspace(
          workspace.tenantId,
          workspace.workspaceId
        );
        const activeRelease =
          workspaceReleases.find(release => release.status === "active") ?? null;
        const supersededOpenRuns =
          activeRelease &&
          activeRelease.contentReleaseId !== targetRelease.contentReleaseId
            ? await listOpenMonitorRunsForActiveRelease({
                repository,
                tenantId: workspace.tenantId,
                workspaceId: workspace.workspaceId,
                activeContentRelease: activeRelease,
                resolveRelease: workspaceFiles.projectRelease,
                timestamp: activatedAt
              })
            : [];

        if (
          activeRelease &&
          activeRelease.contentReleaseId !== targetRelease.contentReleaseId &&
          !input.forceActivation &&
          supersededOpenRuns.length > 0
        ) {
          await recordWorkspaceActivity({
            tenantId: workspace.tenantId,
            workspaceId: workspace.workspaceId,
            eventType: "content_release_activation_blocked",
            actorId: input.activatedByActorId,
            subjectType: "content_release",
            subjectId: targetRelease.contentReleaseId,
            summary: `Activation blocked for release '${targetRelease.contentReleaseId}'.`,
            details: {
              activeContentReleaseId: activeRelease.contentReleaseId,
              openRuns: supersededOpenRuns
            }
          });

          throw new FirstSliceError(
            409,
            "active_content_release_has_open_runs",
            `Active content release '${activeRelease.contentReleaseId}' still has ${supersededOpenRuns.length} open run(s). Re-submit with forceActivation to supersede it.`,
            {
              activeContentReleaseId: activeRelease.contentReleaseId,
              openRuns: supersededOpenRuns
            } satisfies ActivateContentReleaseBlockedDetails
          );
        }

        const activatedRelease: ContentRelease = {...targetRelease, status: "active", activatedAt};
        const activation: ContentReleaseActivationSummary = {
          forced: Boolean(input.forceActivation),
          previousActiveContentReleaseId: activeRelease?.contentReleaseId ?? null,
          supersededOpenRunCount: supersededOpenRuns.length,
          supersededOpenRuns
        };
        const committed = await repository.commitContentReleaseActivation({
          tenantId: workspace.tenantId, workspaceId: workspace.workspaceId,
          contentReleaseId: targetRelease.contentReleaseId, activatedAt, expectedRevision,
          activityEvent: {
            activityEventId: idGenerator(), tenantId: workspace.tenantId, workspaceId: workspace.workspaceId,
            eventType: "content_release_activated", actorId: input.activatedByActorId ?? null,
            subjectType: "content_release", subjectId: targetRelease.contentReleaseId, occurredAt: activatedAt,
            summary: `Content release '${targetRelease.contentReleaseId}' activated.`, details: activation
          }
        });
        if (!committed) throw new FirstSliceError(409, "content_release_activation_conflict",
          "Workspace content or participant state changed during activation. Reload and try again.");
        return {
          contentRelease: activatedRelease,
          activation
        };
      }
    },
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
      async assignedBooklets(person){const entry=(await repository.listParticipantRosterEntriesByWorkspace(person.tenantId,person.workspaceId))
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
      async bookletLabels(scope) {
        const {sourcePackages: sources, activityEvents: events} = await readWorkspaceFileSnapshot(repository, scope, 'booklet-labels');
        const catalog = buildWorkspaceFileCatalog(selectCurrentWorkspaceFiles(sources, events)
          .filter(isBookletCandidate).map(projectWorkspaceFile).filter(file => file.fileType === 'Booklet'));
        return new Map(catalog.items.map(file => [file.metadata.identifier, file.metadata.label]));
      }
    }),
    participantRuntime: {
      async updateConnection(input) {
        const participantSessionId = normalizeParticipantSessionId(input.participantSessionId);
        await requireAccessibleParticipantSession(participantSessionId);
        const testRunId = normalizeTestRunId(input.testRunId);
        const run = await repository.getTestRunById(testRunId);
        if (run?.participantSessionId !== participantSessionId) return false;
        const result = await repository.updateParticipantPresence({
          ...input, participantSessionId, testRunId,
          // Presence deadlines use actual wall time, not the business-event
          // sequence clock (which can run ahead under sustained request load).
          timestamp: Date.parse(rawNow())
        });
        return result.accepted;
      },
      async expireConnections() {
        const timestamp = Date.parse(rawNow());
        const expired = await repository.listExpiredParticipantPresence(timestamp, 500);
        for (const presence of expired) {
          await repository.updateParticipantPresence({ ...presence, action: "expire", timestamp });
        }
      },
      signIn: input => signInParticipant(input),
      async getRuntimeState(input) {
        const participantSessionId = normalizeParticipantSessionId(
          input.participantSessionId
        );
        const participantSession = await requireAccessibleParticipantSession(
          participantSessionId
        );
        const scope = await resolveParticipantSessionScope(
          repository,
          participantSession
        );
        const latestTestRun = await getLatestParticipantSessionRun(
          repository,
          participantSession.participantSessionId
        );
        const participantRosterEntry = await findParticipantRosterEntryByLoginKey(
          repository,
          participantSession.tenantId,
          participantSession.workspaceId,
          participantSession.loginKey
        );
        const contentRelease = await requireParticipantContentRelease(participantSession);
        const testRuns = (
          await repository.listTestRunsByParticipantSessionId(
            participantSession.participantSessionId
          )
        ).map(normalizeTestRun);
        const booklets = buildParticipantRuntimeBooklets({
          contentRelease,
          participantRosterEntry,
          participantCode: participantSession.participantCode,
          testRuns
        });
        const publicParticipantRosterEntry =
          sanitizeParticipantRosterEntryForSession(
            participantRosterEntry,
            participantSession.participantCode
          );
        const hasAvailableBooklet = booklets.some(
          booklet => booklet.status === "available"
        );
        const hasInProgressBooklet = booklets.some(booklet => booklet.status === "in_progress");
        const hasLockedBooklet = booklets.some(booklet => booklet.status === "locked");
        const executionMode = resolveParticipantExecutionMode(
          latestTestRun?.executionMode ??
            participantSession.executionMode ??
            participantRosterEntry?.executionMode
        );

        if (!latestTestRun) {
          return {
            participantSession,
            participantRosterEntry: publicParticipantRosterEntry,
            scope,
            executionMode,
            latestTestRun: null,
            booklets,
            runtimeStatus: "ready_to_launch",
            availableAction: "launch"
          };
        }

        if (latestTestRun.status === "completed") {
          return {
            participantSession,
            participantRosterEntry: publicParticipantRosterEntry,
            scope,
            executionMode,
            latestTestRun: normalizeTestRun(latestTestRun),
            booklets,
            runtimeStatus: hasAvailableBooklet ? "ready_to_launch" : hasInProgressBooklet ? "in_progress" : hasLockedBooklet ? "locked" : "completed",
            availableAction: hasAvailableBooklet ? "launch" : hasInProgressBooklet ? "resume" : "none"
          };
        }

        if (latestTestRun.locked) {
          return {
            participantSession,
            participantRosterEntry: publicParticipantRosterEntry,
            scope,
            executionMode,
            latestTestRun: normalizeTestRun(latestTestRun),
            booklets,
            runtimeStatus: "locked",
            availableAction: "none"
          };
        }

        return {
          participantSession,
          participantRosterEntry: publicParticipantRosterEntry,
          scope,
          executionMode,
          latestTestRun: normalizeTestRun(latestTestRun),
          booklets,
          runtimeStatus: "in_progress",
          availableAction: "resume"
        };
      },
      async listPendingCommands(input) {
        const session = await requireAccessibleParticipantSession(normalizeParticipantSessionId(input.participantSessionId));
        const run = await getSelectedParticipantSessionRun(repository, session, normalizeTestRunId(input.testRunId));
        if (!run || !resolveParticipantExecutionMode(run.executionMode).receiveRemoteCommands) return [];
        return repository.listPendingParticipantRunCommands({
          tenantId: session.tenantId, workspaceId: session.workspaceId,
          participantSessionId: session.participantSessionId, testRunId: run.testRunId
        });
      },
      async acknowledgeCommand(input) {
        const session = await requireAccessibleParticipantSession(normalizeParticipantSessionId(input.participantSessionId));
        const run = await getSelectedParticipantSessionRun(repository, session, normalizeTestRunId(input.testRunId));
        if (!run || !resolveParticipantExecutionMode(run.executionMode).receiveRemoteCommands) {
          throw new FirstSliceError(409, "participant_commands_disabled", "This Run does not receive remote commands.");
        }
        const commandId = input.commandId?.trim();
        if (!commandId || commandId.length > 160) {
          throw new FirstSliceError(400, "invalid_participant_command_id", "A command identifier is required.");
        }
        const command = await repository.acknowledgeParticipantRunCommand({
          tenantId: session.tenantId, workspaceId: session.workspaceId,
          participantSessionId: session.participantSessionId, testRunId: run.testRunId,
          commandId, acknowledgedAt: now()
        });
        if (!command) throw new FirstSliceError(404, "participant_command_not_found", "The command was not found in the selected Run.");
        return command;
      },
      async executeCommand(input) {
        requireCommandCompletionProtocol(input.commandCompletion);
        if (input.controllerDispatch !== undefined && !validParticipantControllerDispatch(input.controllerDispatch)) {
          throw new FirstSliceError(400, "participant_controller_dispatch_invalid", "The controller dispatch is invalid.");
        }
        const session = await requireAccessibleParticipantSession(normalizeParticipantSessionId(input.participantSessionId));
        const selected = await getSelectedParticipantSessionRun(repository, session, normalizeTestRunId(input.testRunId));
        if (!selected || !resolveParticipantExecutionMode(selected.executionMode).receiveRemoteCommands) {
          throw new FirstSliceError(409, "participant_commands_disabled", "This Run does not receive remote commands.");
        }
        const commandId = input.commandId?.trim();
        if (!commandId || commandId.length > 160) throw new FirstSliceError(400, "invalid_participant_command_id", "A command identifier is required.");
        if (input.controllerStatus !== undefined && !["RUNNING", "PAUSED", "ERROR", "TERMINATED", "TERMINATED_PAUSED"].includes(input.controllerStatus) ||
            input.terminationNoop !== undefined && (input.terminationNoop !== true || input.controllerStatus !== "TERMINATED")) {
          throw new FirstSliceError(400, "participant_command_controller_status_invalid", "The observed controller status is invalid.");
        }
        const contentRelease = await requireRuntimeContentRelease(repository, selected.contentReleaseId);
        const executedAt = now();
        try {
          const result = await serializeTestRunMutation(selected.testRunId, () => repository.applyParticipantRunCommand({
            tenantId: session.tenantId, workspaceId: session.workspaceId, participantSessionId: session.participantSessionId,
            testRunId: selected.testRunId, commandId, executedAt
          }, context => {
            const project = (): ParticipantRunCommandEffect => {
            if (input.terminationNoop && (!context.command.effectsDeferred || !["complete", "complete_and_lock"].includes(context.command.commandType))) {
              throw new FirstSliceError(400, "participant_command_controller_status_invalid", "Only a deferred terminal command can take the terminal early return.");
            }
            // Legacy records already changed the Run at issuance. Do not repeat their effects.
            if (!context.command.effectsDeferred) return { testRun: context.testRun, testLogs: [], activityEvents: [] };
            const { command, participantSession } = context;
            const testRun = normalizeTestRun(context.testRun);
            const mode = resolveParticipantExecutionMode(testRun.executionMode);
            if (!mode.receiveRemoteCommands) throw new FirstSliceError(409, "participant_commands_disabled", "This Run does not receive remote commands.");
            if (input.terminationNoop) {
              const content = formatOriginalMonitorCommandLogContent({ commandType: command.commandType, targetUnitKey: command.targetUnitKey,
                reopenedClosedTestlet: false, remainingSeconds: command.remainingSeconds });
              return { terminationNoop: true, testRun: context.testRun,
                testLogs: mode.saveResponses && content ? buildParticipantTestLogs({ testRun: context.testRun,
                  batches: [{ entries: [{ key: "command executed", timeStamp: Date.parse(executedAt), content }] }] }) : [], activityEvents: [] };
            }
            if (command.commandType !== "debug" && participantControllerDispatchSuperseded(context.testRun, input.controllerDispatch)) {
              const content = formatOriginalMonitorCommandLogContent({ commandType: command.commandType, targetUnitKey: command.targetUnitKey,
                reopenedClosedTestlet: false, remainingSeconds: command.remainingSeconds });
              if (input.commandCompletion === "browser-v1" && ["complete", "complete_and_lock"].includes(command.commandType)) {
                const entries: ParticipantTestLogEntryInput[] = [{ key: "command executed", timeStamp: Date.parse(executedAt), content: content ?? "" }];
                if (command.commandType === "complete_and_lock") entries.unshift({ key: "locked by monitor", timeStamp: Date.parse(executedAt), content: command.actorId ?? "" });
                return { ...projectSupersededParticipantTermination(context.testRun, participantSession, command.commandType === "complete_and_lock", executedAt),
                  testLogs: mode.saveResponses ? buildParticipantTestLogs({ testRun: context.testRun, batches: [{ entries }] }) : [], activityEvents: [] };
              }
              return { testRun: context.testRun, superseded: true, controllerDispatch: input.controllerDispatch,
                testLogs: mode.saveResponses && content ? buildParticipantTestLogs({ testRun: context.testRun,
                  batches: [{ entries: [{ key: "command executed", timeStamp: Date.parse(executedAt), content }] }] }) : [], activityEvents: [] };
            }
            if (command.commandType === "debug") {
              // Debug changes the browser pane only. It must not resume an
              // ERROR/paused controller, restart timers or rewrite Run data.
              const content = formatOriginalMonitorCommandLogContent({ commandType: "debug", debugArguments: command.debugArguments,
                targetUnitKey: null, reopenedClosedTestlet: false, remainingSeconds: null })!;
              return { testRun: context.testRun,
                testLogs: mode.saveResponses ? buildParticipantTestLogs({ testRun: context.testRun,
                  batches: [{ entries: [{ key: "command executed", timeStamp: Date.parse(executedAt), content }] }] }) : [],
                activityEvents: [{ activityEventId: idGenerator(), tenantId: testRun.tenantId, workspaceId: testRun.workspaceId,
                  eventType: "monitor_run_command_executed", actorId: command.actorId, subjectType: "test_run", subjectId: testRun.testRunId,
                  occurredAt: executedAt, summary: `Monitor command 'debug' executed for run '${testRun.testRunId}'.`,
                  details: { commandId: command.commandId, commandType: "debug", debugArguments: command.debugArguments ?? [],
                    previousStatus: testRun.status, nextStatus: testRun.status, previousUnitKey: testRun.currentUnitKey,
                    currentUnitKey: testRun.currentUnitKey, participantSessionId: participantSession.participantSessionId } }] };
            }
            const projected = projectParticipantRunCommand({ contentRelease, testRun, commandType: command.commandType,
              targetUnitKey: command.targetUnitKey, remainingSeconds: command.remainingSeconds, timestamp: executedAt, controllerStatus: input.controllerStatus });
            const terminal = command.commandType === "complete" || command.commandType === "complete_and_lock";
            const activated = terminal || command.commandType === "resume" ? { testRun: projected.testRun, startedTestletKey: projected.startedTestletKey ?? null }
              : activateCurrentTestletTimer(contentRelease, projected.testRun, executedAt);
            // Runtime normalization supplies defaults for legacy snapshots,
            // but a command must retain the stored immutable assignment and
            // execution-mode identities under the repository's strict guard.
            const nextRun: TestRun = { ...activated.testRun,
              executionMode: context.testRun.executionMode,
              bookletAssignmentKey: context.testRun.bookletAssignmentKey };
            const logs: ParticipantTestLogEntryInput[] = [];
            const previousController = input.controllerStatus ?? testRun.status.toUpperCase();
            const controller = terminal ? previousController === "PAUSED" ? "TERMINATED_PAUSED" : "TERMINATED" : nextRun.status.toUpperCase();
            if (terminal || controller !== previousController) logs.push({ key: "CONTROLLER", timeStamp: Date.parse(executedAt), content: controller });
            if (nextRun.currentUnitKey !== testRun.currentUnitKey) logs.push({ key: "CURRENT_UNIT_ID", timeStamp: Date.parse(executedAt), content: nextRun.currentUnitKey ?? "" });
            if (testletTimerStateChanged(testRun, nextRun)) logs.unshift(buildTestletTimeLeftTestStateEntry(nextRun, executedAt));
            const reopened = command.commandType === "goto" && projected.adjustedTestletKey != null && command.remainingSeconds != null &&
              projected.previousTimer != null && (projected.previousTimer.status === "expired" || projected.previousTimer.status === "cancelled" ||
              getTestletTimerRemainingSeconds(projected.previousTimer, executedAt) <= 0);
            const logContent = formatOriginalMonitorCommandLogContent({ commandType: command.commandType, targetUnitKey: command.targetUnitKey,
              reopenedClosedTestlet: reopened, remainingSeconds: command.remainingSeconds });
            if (logContent) logs.push({ key: "command executed", timeStamp: Date.parse(executedAt), content: logContent });
            if (command.commandType === "complete_and_lock") logs.push({ key: "locked by monitor", timeStamp: Date.parse(executedAt), content: command.actorId ?? "" });
            const activityEvents: WorkspaceActivityEvent[] = [{ activityEventId: idGenerator(), tenantId: testRun.tenantId,
              workspaceId: testRun.workspaceId, eventType: "monitor_run_command_executed", actorId: command.actorId, subjectType: "test_run",
              subjectId: testRun.testRunId, occurredAt: executedAt, summary: `Monitor command '${command.commandType}' executed for run '${testRun.testRunId}'.`,
              details: { commandId: command.commandId, commandType: command.commandType, previousStatus: testRun.status, nextStatus: nextRun.status,
                previousLocked: testRun.locked === true, locked: nextRun.locked === true, targetUnitKey: command.targetUnitKey,
                targetTestletKey: projected.adjustedTestletKey, previousTimerStatus: projected.previousTimer?.status ?? null,
                previousRemainingSeconds: projected.previousTimer ? getTestletTimerRemainingSeconds(projected.previousTimer, executedAt) : null,
                remainingSeconds: command.remainingSeconds } }];
            const timerKey = activated.startedTestletKey ?? (reopened ? projected.adjustedTestletKey : null);
            if (timerKey) activityEvents.push({ activityEventId: idGenerator(), tenantId: testRun.tenantId, workspaceId: testRun.workspaceId,
              eventType: "testlet_timer_started", actorId: command.actorId, subjectType: "test_run", subjectId: testRun.testRunId,
              occurredAt: executedAt, summary: `Timed block '${timerKey}' started for run '${testRun.testRunId}'.`,
              details: { testletKey: timerKey, durationSeconds: nextRun.testletTimers?.[timerKey]?.durationSeconds ?? command.remainingSeconds,
                expiresAt: nextRun.testletTimers?.[timerKey]?.expiresAt ?? null, currentUnitKey: nextRun.currentUnitKey, restoredByMonitor: reopened } });
            return { testRun: nextRun, controllerDispatch: input.controllerDispatch,
              ...(["lock_test", "unlock_test"].includes(command.commandType) ? {originalResultModifiedAt: executedAt} : {}),
              testLogs: mode.saveResponses ? buildParticipantTestLogs({ testRun: nextRun, batches: [{ entries: logs }] }) : [],
              activityEvents, ...(terminal || ["pause", "resume", "goto"].includes(command.commandType)
                ? { controllerEntryActive: !terminal, participantSession: { ...participantSession, status: terminal ? "signed_in" as const : "launched" as const } } : {}) };
            };
            const effect = project();
            if (input.commandCompletion === "browser-v1" && context.command.effectsDeferred) {
              const completion = effect.testLogs.find(log => log.logKey === "command executed");
              effect.commandCompletion = "browser-v1";
              effect.commandCompletionContent = completion?.logContent ?? "";
              effect.testLogs = effect.testLogs.filter(log => log.logKey !== "command executed");
            }
            return effect;
          }));
          if (!result) throw new FirstSliceError(404, "participant_command_not_found", "The command was not found in the selected Run.");
          if (Boolean(result.command.terminationNoop) !== Boolean(input.terminationNoop)) {
            throw new FirstSliceError(409, "participant_command_application_conflict", "An executed terminal command cannot change its early-return decision.");
          }
          return { ...result, ...(result.command.commandCompletion === "browser-v1" && !result.command.terminationNoop &&
            ["complete", "complete_and_lock"].includes(result.command.commandType) ? { terminalContinuation: true as const } : {}),
            ...(input.controllerDispatch ? { controllerDispatch: input.controllerDispatch,
            ...(input.controllerDispatch.sequence < (result.testRun.controllerDispatches?.[input.controllerDispatch.controllerId] ?? 0) ? { superseded: true as const } : {}) } : {}) };
        } catch (error) {
          if (error instanceof ParticipantRunCommandApplicationError) throw new FirstSliceError(409, error.errorCode, error.message);
          if (error instanceof ParticipantNativeCommandError) throw new FirstSliceError(409, error.errorCode, error.message);
          throw error;
        }
      },
      async interruptControllerTimer(input) {
        if (!isParticipantControllerTimerInterruptionRequest(input)) throw new FirstSliceError(400,
          "participant_controller_timer_interruption_invalid", "A controller timer interruption requires its immutable timer identity, balance and dispatch.");
        const request = structuredClone(input);
        const session = await requireAccessibleParticipantSession(normalizeParticipantSessionId(request.participantSessionId));
        const selected = await getSelectedParticipantSessionRun(repository, session, normalizeTestRunId(request.testRunId));
        if (!selected) throw new FirstSliceError(404, "test_run_not_found", "The selected Run was not found.");
        if (selected.contentReleaseId !== request.contentReleaseId || selected.bookletKey !== request.bookletKey) {
          throw new FirstSliceError(409, "test_run_scope_changed", "The timer interruption belongs to another immutable content snapshot.");
        }
        const release = await requireRuntimeContentRelease(repository, selected.contentReleaseId);
        if (release.tenantId !== selected.tenantId || release.workspaceId !== selected.workspaceId) {
          throw new FirstSliceError(404, "test_run_not_found", "The selected Run's content was not found.");
        }
        const booklet = release.runtimeSnapshot.bookletEntries.find(entry => entry.bookletKey === selected.bookletKey);
        const timed = booklet && resolveTimedTestletForUnit(booklet, request.unitKey);
        if (!timed || timed.testletKey !== request.testletKey) throw new FirstSliceError(400,
          "participant_controller_timer_interruption_invalid", "The interrupted timer must belong to the observed Unit.");
        const roster = await findParticipantRosterEntryByLoginKey(repository, session.tenantId, session.workspaceId, session.loginKey);
        const deliveryId = `controller-timer:${request.deliveryId}`;
        const payloadSha256 = participantProgressPayloadSha256({ kind: "participant-controller-timer-interruption/v1", ...request });
        let acceptedAt = "";
        const result = await serializeTestRunMutation(selected.testRunId, () => repository.mutateParticipantRun({ ...selected, deliveryId }, context => {
          if (context.progressDelivery) {
            if (context.progressDelivery.payloadSha256 !== payloadSha256) throw new FirstSliceError(409,
              "participant_delivery_conflict", "An accepted timer interruption cannot change its timer, balance or dispatch.");
            acceptedAt = context.progressDelivery.acceptedAt;
            return null;
          }
          const timestamp = now(); acceptedAt = timestamp;
          assertParticipantAccessWindow(roster, timestamp, context.participantSession.validUntil);
          if (context.testRun.status === "completed") throw new FirstSliceError(400,
            "participant_controller_timer_interruption_completed", "The selected Run is completed.");
          if (context.testRun.bookletAssignmentKey !== selected.bookletAssignmentKey) throw new FirstSliceError(409,
            "test_run_scope_changed", "The timer interruption belongs to another immutable assignment.");
          const timer = context.testRun.testletTimers?.[request.testletKey];
          if (timer && request.remainingSeconds > timer.durationSeconds) throw new FirstSliceError(400,
            "participant_controller_timer_interruption_invalid", "The interrupted balance cannot exceed the timer's authored duration.");
          // This receipt precedes the answer drain. It must not advance the
          // command state highwater or alter Run/controller/parent state.
          const legacy = request.legacyCommand;
          const legacyHash = legacy ? participantProgressPayloadSha256({ kind: "participant-native-command/v1", keyword: legacy.keyword,
            arguments: legacy.arguments, controllerStatus: legacy.controllerStatus, timeStamp: legacy.timeStamp }) : undefined;
          const legacyBalance = timer ? legacyTimerInterruptionBalance({ run: context.testRun, timer, request, payloadSha256: legacyHash, timestamp }) : undefined;
          const current = !participantControllerDispatchSuperseded(context.testRun, request.controllerDispatch) &&
            context.testRun.currentUnitKey === request.unitKey && timer?.status === "running" &&
            (timer.startedAt === request.startedAt && timer.expiresAt === request.expiresAt || legacyBalance !== undefined);
          const testRun = current ? normalizeTestRun({ ...context.testRun,
            testletTimers: { ...context.testRun.testletTimers, [request.testletKey]: { ...timer,
              status: "paused", remainingSeconds: legacyBalance ?? Math.min(timer.remainingSeconds, request.remainingSeconds),
              expiresAt: null, updatedAt: timestamp, endedAt: null, interruptedAtUnitKey: request.unitKey } }, updatedAt: timestamp }) : context.testRun;
          return { testRun, testLogs: [], activityEvents: [],
            progressDelivery: { testRunId: context.testRun.testRunId, participantSessionId: context.testRun.participantSessionId,
              tenantId: context.testRun.tenantId, workspaceId: context.testRun.workspaceId, contentReleaseId: context.testRun.contentReleaseId,
              deliveryId, payloadSha256, acceptedAt: timestamp } };
        }));
        if (!result) throw new FirstSliceError(409, "test_run_scope_changed", "The selected Run's scope changed.");
        return { ...request, scope: { tenantId: result.testRun.tenantId, workspaceId: result.testRun.workspaceId,
          participantSessionId: result.testRun.participantSessionId, testRunId: result.testRun.testRunId,
          contentReleaseId: result.testRun.contentReleaseId, bookletKey: result.testRun.bookletKey }, acceptedAt, applied: result.applied };
      },
      async executeNativeCommand(input) {
        requireCommandCompletionProtocol(input.commandCompletion);
        if (input.controllerDispatch !== undefined && !validParticipantControllerDispatch(input.controllerDispatch)) {
          throw new FirstSliceError(400, "participant_controller_dispatch_invalid", "The controller dispatch is invalid.");
        }
        if (!participantNativeCommandKeywords.includes(input.keyword) || !Array.isArray(input.arguments) ||
            input.arguments.some(argument => typeof argument !== "string") ||
            !["LOADING", "RUNNING", "PAUSED", "ERROR", "TERMINATED", "TERMINATED_PAUSED"].includes(input.controllerStatus) ||
            input.terminationNoop !== undefined && (input.terminationNoop !== true || input.keyword !== "terminate" || input.controllerStatus !== "TERMINATED") ||
            !Number.isSafeInteger(input.timeStamp) || input.timeStamp < 0 ||
            typeof input.contentReleaseId !== "string" || !input.contentReleaseId || typeof input.bookletKey !== "string" || !input.bookletKey ||
            typeof input.deliveryId !== "string" || !/^[A-Za-z0-9_-]{1,160}$/.test(input.deliveryId)) {
          throw new FirstSliceError(400, "participant_native_command_invalid", "A native command requires its immutable identifier, keyword, string arguments, controller status and timestamp.");
        }
        const request = structuredClone(input);
        const session = await requireAccessibleParticipantSession(normalizeParticipantSessionId(request.participantSessionId));
        const selected = await getSelectedParticipantSessionRun(repository, session, normalizeTestRunId(request.testRunId));
        if (!selected) throw new FirstSliceError(404, "test_run_not_found", "The selected Run was not found.");
        if (selected.contentReleaseId !== request.contentReleaseId || selected.bookletKey !== request.bookletKey) {
          throw new FirstSliceError(409, "test_run_scope_changed", "The native command belongs to another immutable content snapshot.");
        }
        const release = await requireRuntimeContentRelease(repository, selected.contentReleaseId);
        if (release.tenantId !== selected.tenantId || release.workspaceId !== selected.workspaceId) {
          throw new FirstSliceError(404, "test_run_not_found", "The selected Run's content was not found.");
        }
        const booklet = release.runtimeSnapshot.bookletEntries.find(entry => entry.bookletKey === selected.bookletKey);
        if (!booklet) throw new FirstSliceError(404, "booklet_not_found", "The selected Run's booklet was not found.");
        const roster = await findParticipantRosterEntryByLoginKey(repository, session.tenantId, session.workspaceId, session.loginKey);
        const deliveryId = `console:${request.deliveryId}`;
        const payloadSha256 = nativeCommandPayloadSha256(request);
        let executedAt = "";
        try {
          const result = await serializeTestRunMutation(selected.testRunId, () => repository.mutateParticipantRun({ ...selected, deliveryId }, context => {
            const project = (): ParticipantRunMutationEffect | null => {
            if (context.progressDelivery) {
              if (context.progressDelivery.payloadSha256 !== payloadSha256) throw new FirstSliceError(409,
                "participant_delivery_conflict", "An accepted native command cannot change its arguments or observed identity.");
              executedAt = context.progressDelivery.acceptedAt;
              return null;
            }
            const timestamp = now(); executedAt = timestamp;
            assertParticipantAccessWindow(roster, timestamp, context.participantSession.validUntil);
            if (context.testRun.bookletKey !== selected.bookletKey || context.testRun.bookletAssignmentKey !== selected.bookletAssignmentKey) {
              throw new FirstSliceError(409, "test_run_scope_changed", "The selected Run's immutable assignment changed.");
            }
            if (request.terminationNoop) {
              if (context.testRun.status === "completed") throw new FirstSliceError(400, "participant_native_run_completed", "The selected Run is completed.");
              // Log the accepted early return without advancing the state-effect
              // highwater: an earlier real Terminate may still await its buffers.
              return { terminationNoop: true, testRun: context.testRun,
                testLogs: resolveParticipantExecutionMode(context.testRun.executionMode).saveResponses ? buildParticipantTestLogs({ testRun: context.testRun,
                  deliveryId, batches: [{ entries: [{ key: "command executed", timeStamp: request.timeStamp, content: [request.keyword, ...request.arguments].join(" ") }] }] }) : [],
                activityEvents: [], progressDelivery: { testRunId: context.testRun.testRunId, participantSessionId: context.testRun.participantSessionId,
                  tenantId: context.testRun.tenantId, workspaceId: context.testRun.workspaceId, contentReleaseId: context.testRun.contentReleaseId,
                  deliveryId, payloadSha256, acceptedAt: timestamp } };
            }
            const observedController = request.controllerDispatch || request.controllerStatus === "TERMINATED" || request.controllerStatus === "TERMINATED_PAUSED" ? request.controllerStatus : request.controllerStatus === "ERROR" ? "ERROR" :
              request.controllerStatus === "PAUSED" || context.testRun.status === "paused" ? "PAUSED" : request.controllerStatus;
            const projected = projectParticipantControllerCommand({ contentRelease: release, testRun: context.testRun, timestamp,
              request: { ...request, controllerStatus: observedController }, workerStep: ["goto", "resume"].includes(request.keyword) }).testRun;
            if (participantControllerDispatchSuperseded(context.testRun, request.controllerDispatch)) {
              if (request.keyword === "terminate" && request.commandCompletion === "browser-v1") {
                const entries: ParticipantTestLogEntryInput[] = [{ key: "command executed", timeStamp: request.timeStamp, content: [request.keyword, ...request.arguments].join(" ") }];
                if (request.arguments.includes("lock")) entries.unshift({ key: "BOOKLETLOCKEDbyOPERATOR", timeStamp: Date.parse(timestamp), content: "" });
                return { ...projectSupersededParticipantTermination(context.testRun, context.participantSession, request.arguments.includes("lock"), timestamp),
                  testLogs: resolveParticipantExecutionMode(context.testRun.executionMode).saveResponses ? buildParticipantTestLogs({ testRun: context.testRun, deliveryId, batches: [{ entries }] }) : [],
                  activityEvents: [], progressDelivery: { testRunId: context.testRun.testRunId, participantSessionId: context.testRun.participantSessionId,
                    tenantId: context.testRun.tenantId, workspaceId: context.testRun.workspaceId, contentReleaseId: context.testRun.contentReleaseId,
                    deliveryId, payloadSha256, acceptedAt: timestamp } };
              }
              return { testRun: context.testRun, superseded: true, controllerDispatch: request.controllerDispatch,
                testLogs: resolveParticipantExecutionMode(context.testRun.executionMode).saveResponses ? buildParticipantTestLogs({ testRun: context.testRun,
                  deliveryId, batches: [{ entries: [{ key: "command executed", timeStamp: request.timeStamp, content: [request.keyword, ...request.arguments].join(" ") }] }] }) : [],
                activityEvents: [], progressDelivery: { testRunId: context.testRun.testRunId, participantSessionId: context.testRun.participantSessionId,
                  tenantId: context.testRun.tenantId, workspaceId: context.testRun.workspaceId, contentReleaseId: context.testRun.contentReleaseId,
                  deliveryId, payloadSha256, acceptedAt: timestamp } };
            }
            const nextRun = withLegacyTimerPreparation({ before: context.testRun,
              after: { ...projected, executionMode: context.testRun.executionMode, bookletAssignmentKey: context.testRun.bookletAssignmentKey },
              request, payloadSha256, testletKey: resolveTimedTestletForUnit(booklet, context.testRun.currentUnitKey)?.testletKey ?? null });
            const terminal = request.keyword === "terminate";
            const controller = terminal ? observedController === "PAUSED" ? "TERMINATED_PAUSED" : "TERMINATED" : nextRun.status.toUpperCase();
            const entries: ParticipantTestLogEntryInput[] = [];
            if (controller !== observedController) entries.push({ key: "CONTROLLER", timeStamp: request.timeStamp, content: controller });
            if (testletTimerStateChanged(context.testRun, nextRun)) entries.push(buildTestletTimeLeftTestStateEntry(nextRun, timestamp));
            for (const [field, key] of [["unlockedTestletKeys", "TESTLETS_CLEARED_CODE"], ["lockedTestletKeys", "TESTLETS_LOCKED_AFTER_LEAVE"], ["lockedUnitKeys", "UNITS_LOCKED_AFTER_LEAVE"]] as const) {
              if (JSON.stringify(context.testRun[field] ?? []) !== JSON.stringify(nextRun[field] ?? [])) entries.push({ key, timeStamp: request.timeStamp, content: JSON.stringify(nextRun[field] ?? []) });
            }
            if (nextRun.currentUnitKey !== context.testRun.currentUnitKey) entries.push({ key: "CURRENT_UNIT_ID", timeStamp: request.timeStamp, content: nextRun.currentUnitKey ?? "" });
            if (terminal && request.arguments.includes("lock")) entries.push({ key: "BOOKLETLOCKEDbyOPERATOR", timeStamp: request.timeStamp, content: "" });
            entries.push({ key: "command executed", timeStamp: request.timeStamp, content: [request.keyword, ...request.arguments].join(" ") });
            return { testRun: nextRun, controllerEntryActive: !terminal, controllerDispatch: request.controllerDispatch,
              participantSession: { ...context.participantSession, status: terminal ? "signed_in" : "launched" },
              testLogs: resolveParticipantExecutionMode(context.testRun.executionMode).saveResponses ? buildParticipantTestLogs({ testRun: nextRun, deliveryId, batches: [{ entries }] }) : [],
              activityEvents: [{ activityEventId: `delivery:${nextRun.testRunId}:${deliveryId}:activity:native`, tenantId: nextRun.tenantId,
                workspaceId: nextRun.workspaceId, eventType: "participant_command_executed", actorId: null, subjectType: "test_run", subjectId: nextRun.testRunId,
                occurredAt: timestamp, summary: `Participant console command '${request.keyword}' executed.`,
                details: { deliveryId: request.deliveryId, keyword: request.keyword, arguments: request.arguments,
                  previousStatus: context.testRun.status, nextStatus: nextRun.status, currentUnitKey: nextRun.currentUnitKey } }],
              progressDelivery: { testRunId: nextRun.testRunId, participantSessionId: nextRun.participantSessionId, tenantId: nextRun.tenantId,
                workspaceId: nextRun.workspaceId, contentReleaseId: nextRun.contentReleaseId, deliveryId, payloadSha256, acceptedAt: timestamp } };
            };
            const effect = project();
            if (effect && request.commandCompletion === "browser-v1") effect.testLogs = effect.testLogs.filter(log => log.logKey !== "command executed");
            return effect;
          }));
          if (!result) throw new FirstSliceError(409, "test_run_scope_changed", "The selected Run's scope changed.");
          return { ...request, scope: { tenantId: result.testRun.tenantId, workspaceId: result.testRun.workspaceId,
            participantSessionId: result.testRun.participantSessionId, testRunId: result.testRun.testRunId,
            contentReleaseId: result.testRun.contentReleaseId, bookletKey: result.testRun.bookletKey },
            executedAt, applied: result.applied,
            ...(request.keyword === "terminate" && !request.terminationNoop && request.commandCompletion === "browser-v1" ? { terminalContinuation: true as const } : {}),
            ...(result.superseded || request.controllerDispatch && request.controllerDispatch.sequence < (result.testRun.controllerDispatches?.[request.controllerDispatch.controllerId] ?? 0)
              ? { superseded: true as const } : {}), testRun: result.testRun, participantSession: result.participantSession };
        } catch (error) {
          if (error instanceof ParticipantNativeCommandError) throw new FirstSliceError(400, error.errorCode, error.message);
          throw error;
        }
      },
      async completeCommand(input) {
        if (!input || !isParticipantCommandCompletionRequest({ testRunId: input.testRunId, contentReleaseId: input.contentReleaseId,
          bookletKey: input.bookletKey, timeStamp: input.timeStamp, command: input.command })) {
          throw new FirstSliceError(400, "participant_command_completion_invalid", "A completion requires its accepted command, immutable Run and completion timestamp.");
        }
        const session = await requireAccessibleParticipantSession(normalizeParticipantSessionId(input.participantSessionId));
        const selected = await getSelectedParticipantSessionRun(repository, session, normalizeTestRunId(input.testRunId));
        if (!selected || selected.contentReleaseId !== input.contentReleaseId || selected.bookletKey !== input.bookletKey) {
          throw new FirstSliceError(409, "test_run_scope_changed", "The command completion belongs to another immutable Run.");
        }
        const command = structuredClone(input.command);
        let content: string, identity: string;
        if (command.kind === "native") {
          const request = command.request;
          if (!request || request.commandCompletion !== "browser-v1" ||
            !["testRunId", "contentReleaseId", "bookletKey"].every(key => request[key as "testRunId"] === input[key as "testRunId"]) ||
            !participantNativeCommandKeywords.includes(request.keyword) || !Array.isArray(request.arguments) || !request.arguments.every(value => typeof value === "string") ||
            !Number.isSafeInteger(request.timeStamp) || request.timeStamp < 0 || typeof request.deliveryId !== "string" || !/^[A-Za-z0-9_-]{1,160}$/.test(request.deliveryId) ||
            !["LOADING", "RUNNING", "PAUSED", "ERROR", "TERMINATED", "TERMINATED_PAUSED"].includes(request.controllerStatus) ||
            request.controllerDispatch !== undefined && !validParticipantControllerDispatch(request.controllerDispatch) ||
            request.terminationNoop !== undefined && (request.terminationNoop !== true || request.keyword !== "terminate" || request.controllerStatus !== "TERMINATED")) {
            throw new FirstSliceError(400, "participant_command_completion_invalid", "The native completion proof is invalid.");
          }
          await serializeTestRunMutation(selected.testRunId, () => repository.mutateParticipantRun({ ...selected, deliveryId: `console:${request.deliveryId}` }, context => {
            if (!context.progressDelivery || context.progressDelivery.payloadSha256 !== nativeCommandPayloadSha256(request)) {
              throw new FirstSliceError(409, "participant_command_not_applied", "Only the exact accepted native command can complete.");
            }
            return null;
          }));
          content = [request.keyword, ...request.arguments].join(" "); identity = request.deliveryId;
        } else {
          if (typeof command.commandId !== "string" || !command.commandId.trim() || command.commandId.length > 160) {
            throw new FirstSliceError(400, "participant_command_completion_invalid", "A remote command identifier is required.");
          }
          const application = await serializeTestRunMutation(selected.testRunId, () => repository.applyParticipantRunCommand({
            ...selected, commandId: command.commandId, executedAt: now()
          }, () => { throw new FirstSliceError(409, "participant_command_not_applied", "Only an already applied command can complete."); })).catch(error => {
            if (error instanceof ParticipantRunCommandApplicationError) throw new FirstSliceError(409, "participant_command_not_applied", "Only an already applied command can complete.");
            throw error;
          });
          if (!application?.command.executedAt || application.command.commandCompletion !== "browser-v1" || typeof application.command.commandCompletionContent !== "string") {
            throw new FirstSliceError(409, "participant_command_not_applied", "The accepted command does not use browser completion.");
          }
          content = application.command.commandCompletionContent; identity = command.commandId;
        }
        const deliveryId = `command-completion:${participantProgressPayloadSha256({ kind: command.kind, identity })}`;
        const payloadSha256 = participantProgressPayloadSha256({ kind: "participant-command-completion/v1", command, timeStamp: input.timeStamp });
        let acceptedAt = "";
        const result = await serializeTestRunMutation(selected.testRunId, () => repository.mutateParticipantRun({ ...selected, deliveryId }, context => {
          if (context.progressDelivery) {
            if (context.progressDelivery.payloadSha256 !== payloadSha256) throw new FirstSliceError(409, "participant_delivery_conflict", "An accepted command completion cannot change its timestamp or identity.");
            acceptedAt = context.progressDelivery.acceptedAt; return null;
          }
          acceptedAt = now();
          return { testRun: context.testRun, activityEvents: [],
            testLogs: resolveParticipantExecutionMode(context.testRun.executionMode).saveResponses && content ? buildParticipantTestLogs({
              testRun: context.testRun, deliveryId, batches: [{ entries: [{ key: "command executed", timeStamp: input.timeStamp, content }] }]
            }) : [],
            progressDelivery: { testRunId: selected.testRunId, participantSessionId: selected.participantSessionId,
              tenantId: selected.tenantId, workspaceId: selected.workspaceId, contentReleaseId: selected.contentReleaseId, deliveryId, payloadSha256, acceptedAt } };
        }));
        if (!result) throw new FirstSliceError(409, "test_run_scope_changed", "The command completion's Run no longer exists.");
        return { testRunId: input.testRunId, contentReleaseId: input.contentReleaseId, bookletKey: input.bookletKey,
          command, timeStamp: input.timeStamp, scope: { tenantId: selected.tenantId, workspaceId: selected.workspaceId,
            participantSessionId: session.participantSessionId, testRunId: selected.testRunId, contentReleaseId: selected.contentReleaseId, bookletKey: selected.bookletKey },
          acceptedAt, applied: result.applied };
      },
      async getCurrentRunState(input) {
        const participantSessionId = normalizeParticipantSessionId(
          input.participantSessionId
        );
        const participantSession = await requireAccessibleParticipantSession(
          participantSessionId
        );
        const scope = await resolveParticipantSessionScope(
          repository,
          participantSession
        );
        const latestTestRun = await getSelectedParticipantSessionRun(
          repository,
          participantSession,
          input.testRunId
        );

        if (!latestTestRun) {
          throw new FirstSliceError(
            409,
            "participant_session_has_no_current_run",
            `Participant session '${participantSessionId}' has no current test run yet.`
          );
        }

        const storedCurrentTestRun = normalizeTestRun(latestTestRun);
        const contentRelease = await requireRuntimeContentRelease(
          repository,
          storedCurrentTestRun.contentReleaseId
        );
        const currentTimestamp = now();
        const currentTestRun = await persistEffectiveTestletTimerState({
          contentRelease,
          testRun: storedCurrentTestRun,
          timestamp: currentTimestamp,
          ensureBookletStates: true
        });
        const currentBooklet = contentRelease.runtimeSnapshot.bookletEntries.find(
          booklet => booklet.bookletKey === currentTestRun.bookletKey
        );
        const participantRosterEntry = await findParticipantRosterEntryByLoginKey(
          repository,
          participantSession.tenantId,
          participantSession.workspaceId,
          participantSession.loginKey
        );
        const testRuns = (
          await repository.listTestRunsByParticipantSessionId(
            participantSession.participantSessionId
          )
        ).map(normalizeTestRun);
        const resolvedNavigation = resolveBookletNavigationState(
          contentRelease,
          currentTestRun
        );
        const navigation = currentTestRun.locked
          ? {
              ...resolvedNavigation,
              canGoPrevious: false,
              canGoNext: false,
              canComplete: false,
              canPlayerEnd: false,
              nextTestletGate: null
            }
          : resolvedNavigation;
        const availableActions: ParticipantCurrentRunState["availableActions"] = [];
        const executionMode = resolveParticipantExecutionMode(
          currentTestRun.executionMode ?? participantSession.executionMode
        );
        if (currentTestRun.locked) {
          // A whole-test monitor lock is independent of the paused/running state.
        } else if (
          currentTestRun.status === "paused" &&
          currentTestRun.pauseSource !== "monitor"
        ) {
          availableActions.push("resume");
        } else if (currentTestRun.status === "running") {
          availableActions.push("save_progress");
        }
        if (
          !currentTestRun.locked &&
          currentTestRun.status === "running" &&
          navigation.canComplete
        ) {
          availableActions.push("complete");
        }
        if (
          !currentTestRun.locked &&
          currentTestRun.status === "running" &&
          executionMode.canReview
        ) {
          availableActions.push("review");
        }
        if (
          executionMode.canChangeStateOptions &&
          currentTestRun.status === "running" &&
          !currentTestRun.locked &&
          (currentBooklet?.stateEntries?.length ?? 0) > 0
        ) {
          availableActions.push("change_state_options");
        }

        const runtimeBooklet = resolveRuntimeBooklet(
          contentRelease,
          currentTestRun.bookletKey
        );
        const participantBooklet = {
          ...runtimeBooklet,
          policy: applyParticipantExecutionModeToBookletPolicy(
            runtimeBooklet.policy,
            executionMode
          )
        };

        return {
          participantSession,
          participantRosterEntry: sanitizeParticipantRosterEntryForSession(
            participantRosterEntry,
            participantSession.participantCode
          ),
          scope,
          executionMode,
          testRun: currentTestRun,
          booklet: participantBooklet,
          currentUnit: {
            ...resolveRuntimeUnit(contentRelease, currentTestRun.bookletKey, currentTestRun.currentUnitKey),
            parentLocked: participantCurrentUnitParentLocked(currentBooklet, currentTestRun, currentTimestamp),
            completenessPolicy: isUnitLeaveLocked(currentBooklet, currentTestRun, currentTestRun.currentUnitKey)
              ? { requirePresentationComplete: "off", requireResponseComplete: "off" }
              : (() => {
                  const policy = resolveTestletCompletenessPolicy(currentBooklet, currentTestRun.currentUnitKey, runtimeBooklet.policy);
                  return { requirePresentationComplete: policy.navigation.requirePresentationComplete,
                    requireResponseComplete: policy.navigation.requireResponseComplete };
                })()
          },
          ...(input.includeBookletAssets
            ? {
                bookletAssets: resolveRuntimeBookletAssets(
                  contentRelease,
                  currentTestRun.bookletKey
                )
              }
            : {}),
          ...((contentRelease.runtimeSnapshot.resourceEntries?.length || contentRelease.runtimeSnapshot.workspaceFilePublication)
            ? {
                resourceBasePath: `/api/v1/participant/sessions/${encodeURIComponent(participantSessionId)}/resources`
              }
            : {}),
          bookletUnits: resolveRuntimeBookletUnits(
            contentRelease,
            currentTestRun.bookletKey,
            currentTestRun
          ),
          adaptiveStates: resolveAdaptiveStates(
            currentBooklet,
            currentTestRun
          ),
          activeTestletTimer: resolveActiveTestletTimer(
            contentRelease,
            currentTestRun,
            currentTimestamp
          ),
          activeLeaveLock: resolveActiveLeaveLock(
            contentRelease,
            currentTestRun
          ),
          booklets: buildParticipantRuntimeBooklets({
            contentRelease,
            participantRosterEntry,
            participantCode: participantSession.participantCode,
            testRuns
          }),
          navigation,
          availableActions
        };
      },
      async getControllerContext(input) {
        const participantSession = await requireAccessibleParticipantSession(normalizeParticipantSessionId(input.participantSessionId));
        const testRun = await getSelectedParticipantSessionRun(repository, participantSession, input.testRunId);
        if (!testRun) throw new FirstSliceError(409, "participant_session_has_no_current_run", "The participant session has no selected Run.");
        if (testRun.tenantId !== participantSession.tenantId || testRun.workspaceId !== participantSession.workspaceId) {
          throw new FirstSliceError(404, "test_run_not_found", "The selected Run was not found.");
        }
        return { participantSession, testRun: normalizeTestRun(testRun) };
      },
      async getDebugState(input) {
        const session = await requireAccessibleParticipantSession(normalizeParticipantSessionId(input.participantSessionId));
        const selected = await getSelectedParticipantSessionRun(repository, session, normalizeTestRunId(input.testRunId));
        if (!selected) throw new FirstSliceError(404, "test_run_not_found", "The selected Run was not found.");
        const release = await requireRuntimeContentRelease(repository, selected.contentReleaseId);
        if (release.tenantId !== selected.tenantId || release.workspaceId !== selected.workspaceId) {
          throw new FirstSliceError(404, "test_run_not_found", "The selected Run's content was not found.");
        }
        const booklet = release.runtimeSnapshot.bookletEntries.find(entry => entry.bookletKey === selected.bookletKey);
        if (!booklet) throw new FirstSliceError(404, "booklet_not_found", "The selected Run's booklet was not found.");
        const overrides = input.unitResponses;
        const units = new Set(booklet.unitEntries.map(unit => unit.unitKey));
        if (overrides !== undefined && (!overrides || typeof overrides !== "object" || Array.isArray(overrides) ||
          Object.entries(overrides).some(([key, value]) => !units.has(key) || typeof value !== "string"))) {
          throw new FirstSliceError(400, "participant_debug_responses_invalid", "Debug responses must contain strings for Units in the selected booklet.");
        }
        const snapshot = buildParticipantDebugSnapshot(booklet, { ...selected, unitResponses: { ...selected.unitResponses, ...overrides } });
        // Diagnostics retain the same access-code visibility as participant navigation.
        if (!resolveParticipantExecutionMode(selected.executionMode).showCode) {
          for (const testlet of snapshot.booklet.testletEntries ?? []) {
            if (testlet.restrictions?.codeToEnter) testlet.restrictions.codeToEnter.code = "";
          }
        }
        if (input.conditionXml !== undefined) {
          const xml = input.conditionXml;
          if (typeof xml !== "string" || xml.length > 32_768 || /<!DOCTYPE|<!ENTITY/i.test(xml)) {
            throw new FirstSliceError(400, "participant_debug_condition_invalid", "A condition must be XML without a document type and at most 32768 characters.");
          }
          try {
            const document = new DOMParser({ onError(level, message) { throw new Error(`${level}: ${message}`); } })
              .parseFromString(xml.replace(/^\uFEFF/gm, ""), "application/xml");
            if (!document.documentElement) throw new Error("The XML condition has no root element.");
            snapshot.conditionResults = evaluateParticipantDebugConditions(snapshot, parseParticipantDebugConditionElement(document.documentElement));
          } catch (error) {
            throw new FirstSliceError(400, "participant_debug_condition_invalid", error instanceof Error ? error.message : String(error));
          }
        }
        return snapshot;
      },
      async selectAdaptiveState(input) {
        const testRunId = normalizeTestRunId(input.testRunId);
        const storedTestRun = await repository.getTestRunById(testRunId);
        if (!storedTestRun) {
          throw new FirstSliceError(
            404,
            "test_run_not_found",
            `Test run '${testRunId}' was not found.`
          );
        }
        const result = await mutateRuntimeRun(storedTestRun, ({ context, testRun, contentRelease, timestamp }) => {
          const testLogs: ParticipantTestLog[] = [];
          const activityEvents: WorkspaceActivityEvent[] = [];
          requireParticipantTestRunUnlocked(testRun);
          requireParticipantTestRunNotMonitorPaused(testRun);
          const participantSession = context.participantSession;
          const executionMode = resolveParticipantExecutionMode(
            testRun.executionMode ?? participantSession.executionMode
          );
          if (!executionMode.canChangeStateOptions) {
            throw new FirstSliceError(
              403,
              "participant_state_option_change_not_allowed",
              `Execution mode '${executionMode.mode}' does not allow adaptive state choices.`
            );
          }
          if (testRun.status === "completed") {
            throw new FirstSliceError(
              409,
              "test_run_already_completed",
              `Test run '${testRunId}' is already completed.`
            );
          }
          const stateKey = String(input.stateKey ?? "").trim();
          if (!stateKey) {
            throw new FirstSliceError(
              400,
              "participant_state_key_required",
              "stateKey is required."
            );
          }
          const optionKey = String(input.optionKey ?? "").trim();
          if (!optionKey) {
            throw new FirstSliceError(
              400,
              "participant_state_option_key_required",
              "optionKey is required."
            );
          }

          const booklet = contentRelease.runtimeSnapshot.bookletEntries.find(
            candidate => candidate.bookletKey === testRun.bookletKey
          );
          const state = booklet?.stateEntries?.find(
            candidate => candidate.stateKey === stateKey
          );
          if (!state) {
            throw new FirstSliceError(
              404,
              "participant_adaptive_state_not_found",
              `Adaptive state '${stateKey}' was not found in booklet '${testRun.bookletKey}'.`
            );
          }
          if (!state.options.some(option => option.optionKey === optionKey)) {
            throw new FirstSliceError(
              400,
              "participant_adaptive_state_option_invalid",
              `Option '${optionKey}' is not valid for adaptive state '${stateKey}'.`
            );
          }
          const updatedRun = withEvaluatedBookletStates(booklet, {
            ...testRun,
            bookletStateOverrides: {
              ...(testRun.bookletStateOverrides ?? {}),
              [stateKey]: optionKey
            },
            updatedAt: timestamp
          });
          if (
            executionMode.saveResponses &&
            Object.keys(updatedRun.bookletStates ?? {}).length > 0
          ) {
            testLogs.push(...buildParticipantTestLogs({
              testRun: updatedRun,
              batches: [{
                entries: [
                  buildBookletStatesTestStateEntry(updatedRun, timestamp)
                ]
              }]
            }));
          }
          activityEvents.push(buildWorkspaceActivity({
            tenantId: updatedRun.tenantId,
            workspaceId: updatedRun.workspaceId,
            eventType: "test_run_progress_saved",
            actorId: participantSession.loginKey,
            subjectType: "test_run",
            subjectId: updatedRun.testRunId,
            summary: `Participant selected adaptive state '${stateKey}=${optionKey}'.`,
            details: {
              participantSessionId: updatedRun.participantSessionId,
              stateKey,
              optionKey,
              participantStateOverride: true
            }
          }));
          return { testRun: updatedRun, testLogs, activityEvents };
        }, { reconcileBefore: false });
        return result.testRun;
      },
      async listReviews(input) {
        const { testRun } = await requireParticipantReviewContext(input.testRunId);
        return (
          await repository.listWorkspaceReviewsByWorkspace(
            testRun.tenantId,
            testRun.workspaceId
          )
        )
          .map(normalizeWorkspaceReview)
          .filter(
            review =>
              review.testRunId === testRun.testRunId &&
              review.participantSessionId === testRun.participantSessionId
          )
          .sort(
            (left, right) =>
              right.updatedAt.localeCompare(left.updatedAt) ||
              right.reviewId.localeCompare(left.reviewId)
          );
      },
      async exportReviewsCsv(input) {
        return this.exportReviews({ ...input, format: "csv" });
      },
      async exportReviews(input) {
        const participantSessionId = normalizeParticipantSessionId(
          input.participantSessionId
        );
        const participantSession = await requireAccessibleParticipantSession(
          participantSessionId
        );
        const executionMode = resolveParticipantExecutionMode(
          participantSession.executionMode
        );
        if (!executionMode.canReview) {
          throw new FirstSliceError(
            403,
            "participant_review_not_allowed",
            `Execution mode '${executionMode.mode}' does not allow participant reviews.`
          );
        }
        const [workspaceReviews, participantRosterEntries, testRuns, contentReleases] =
          await Promise.all([
            repository.listWorkspaceReviewsByWorkspace(
              participantSession.tenantId,
              participantSession.workspaceId
            ),
            repository.listParticipantRosterEntriesByWorkspace(
              participantSession.tenantId,
              participantSession.workspaceId
            ),
            repository.listTestRunsByParticipantSessionId(participantSessionId),
            repository.listContentReleasesByWorkspace(
              participantSession.tenantId,
              participantSession.workspaceId
            )
          ]);
        const sessionTestRunIds = new Set(testRuns.map(testRun => testRun.testRunId));
        const reviews = workspaceReviews.filter(
          review =>
            review.participantSessionId === participantSessionId &&
            sessionTestRunIds.has(review.testRunId)
        );
        return formatParticipantReviewReport({
          format: input.format,
          participantSession,
          participantRosterEntries: participantRosterEntries.filter(
            entry => entry.loginKey === participantSession.loginKey
          ),
          testRuns,
          reviews,
          contentReleases
        });
      },
      async createReview(input) {
        const { participantSession, testRun, contentRelease } =
          await requireParticipantReviewContext(input.testRunId);
        const unitKey = normalizeOptionalUnitKey(input.unitKey);
        let originalUnitId: string | null = null;
        if (unitKey) {
          const unitEntry = requireRuntimeUnitForBooklet(
            contentRelease,
            testRun.bookletKey,
            unitKey
          );
          originalUnitId = unitEntry.originalUnitId ?? unitEntry.unitKey;
        }
        const categories = normalizeReviewCategories(
          input.categories,
          input.category
        );
        const page = normalizeOptionalReviewPage(input.page);
        const pageLabel = normalizeOptionalReviewPageLabel(input.pageLabel);
        if (!unitKey && (page !== null || pageLabel !== null)) {
          throw new FirstSliceError(
            400,
            "review_page_requires_unit",
            "Task-page metadata requires a unitKey."
          );
        }
        const timestamp = now();
        const review: WorkspaceReview = {
          reviewId: idGenerator(),
          tenantId: testRun.tenantId,
          workspaceId: testRun.workspaceId,
          participantSessionId: participantSession.participantSessionId,
          testRunId: testRun.testRunId,
          unitKey,
          originalUnitId,
          page,
          pageLabel,
          userAgent: normalizeReviewUserAgent(input.userAgent),
          reviewerId: resolveParticipantReviewReviewerId(
            input.reviewerId,
            participantSession.loginKey
          ),
          category: categories.join(" "),
          categories,
          priority: normalizeReviewPriority(input.priority),
          comment: normalizeReviewText(
            input.comment,
            "comment",
            "review_comment_required"
          ),
          createdAt: timestamp,
          updatedAt: timestamp
        };
        await repository.saveWorkspaceReview(review);
        await recordWorkspaceActivity({
          tenantId: testRun.tenantId,
          workspaceId: testRun.workspaceId,
          eventType: "review_created",
          actorId: review.reviewerId,
          subjectType: "test_run",
          subjectId: testRun.testRunId,
          summary: `Participant review '${review.reviewId}' created for test run '${testRun.testRunId}'.`,
          details: {
            reviewId: review.reviewId,
            participantSessionId: review.participantSessionId,
            unitKey: review.unitKey,
            originalUnitId: review.originalUnitId,
            page: review.page,
            pageLabel: review.pageLabel,
            userAgent: review.userAgent,
            category: review.category,
            categories: review.categories,
            priority: review.priority,
            participantAuthored: true
          }
        });
        return review;
      },
      async updateReview(input) {
        const { participantSession, testRun, contentRelease } =
          await requireParticipantReviewContext(input.testRunId);
        const existingReview = normalizeWorkspaceReview(
          await requireParticipantOwnedReview({
            testRun,
            reviewId: input.reviewId
          })
        );
        const unitKey =
          input.unitKey === undefined
            ? existingReview.unitKey
            : normalizeOptionalUnitKey(input.unitKey);
        if (unitKey) {
          requireRuntimeUnitForBooklet(
            contentRelease,
            testRun.bookletKey,
            unitKey
          );
        }
        const categories =
          input.categories === undefined && input.category === undefined
            ? existingReview.categories
            : normalizeReviewCategories(input.categories, input.category);
        const page = unitKey
          ? input.page === undefined
            ? existingReview.page
            : normalizeOptionalReviewPage(input.page)
          : null;
        const pageLabel = unitKey
          ? input.pageLabel === undefined
            ? existingReview.pageLabel
            : normalizeOptionalReviewPageLabel(input.pageLabel)
          : null;
        const review: WorkspaceReview = {
          ...existingReview,
          unitKey,
          page,
          pageLabel,
          reviewerId:
            input.reviewerId === undefined
              ? existingReview.reviewerId
              : resolveParticipantReviewReviewerId(
                  input.reviewerId,
                  participantSession.loginKey
                ),
          category: categories.join(" "),
          categories,
          priority:
            input.priority === undefined
              ? existingReview.priority
              : normalizeReviewPriority(input.priority),
          comment:
            input.comment === undefined
              ? existingReview.comment
              : normalizeReviewText(
                  input.comment,
                  "comment",
                  "review_comment_required"
                ),
          updatedAt: now()
        };
        await repository.saveWorkspaceReview(review);
        await recordWorkspaceActivity({
          tenantId: testRun.tenantId,
          workspaceId: testRun.workspaceId,
          eventType: "review_updated",
          actorId: review.reviewerId,
          subjectType: "test_run",
          subjectId: testRun.testRunId,
          summary: `Participant review '${review.reviewId}' updated.`,
          details: {
            reviewId: review.reviewId,
            participantSessionId: review.participantSessionId,
            unitKey: review.unitKey,
            page: review.page,
            pageLabel: review.pageLabel,
            category: review.category,
            categories: review.categories,
            priority: review.priority,
            participantAuthored: true
          }
        });
        return review;
      },
      async deleteReview(input) {
        const { testRun } = await requireParticipantReviewContext(input.testRunId);
        const review = await requireParticipantOwnedReview({
          testRun,
          reviewId: input.reviewId
        });
        await repository.deleteWorkspaceReview(review.reviewId);
        await recordWorkspaceActivity({
          tenantId: testRun.tenantId,
          workspaceId: testRun.workspaceId,
          eventType: "review_deleted",
          actorId: review.reviewerId,
          subjectType: "test_run",
          subjectId: testRun.testRunId,
          summary: `Participant review '${review.reviewId}' deleted.`,
          details: {
            reviewId: review.reviewId,
            participantSessionId: review.participantSessionId,
            unitKey: review.unitKey,
            page: review.page,
            pageLabel: review.pageLabel,
            category: review.category,
            categories: review.categories,
            priority: review.priority,
            participantAuthored: true
          }
        });
        return review.reviewId;
      },
      async getResource(input) {
        const participantSessionId = normalizeParticipantSessionId(
          input.participantSessionId
        );
        const participantSession = await requireAccessibleParticipantSession(
          participantSessionId
        );
        const requestedPath = String(input.resourcePath ?? "")
          .trim()
          .replace(/^\/+/, "")
          .replace(/\\/g, "/");
        const resourcePath = normalizeZipEntryPath(requestedPath);
        if (!resourcePath || resourcePath !== requestedPath) {
          throw new FirstSliceError(
            400,
            "participant_resource_path_invalid",
            "Participant resource path is invalid."
          );
        }
        const contentRelease = await requireParticipantContentRelease(participantSession);
        if (contentRelease.runtimeSnapshot.workspaceFilePublication) {
          const [sources, events] = await Promise.all([
            repository.listSourcePackagesByWorkspace(participantSession.tenantId,participantSession.workspaceId),
            repository.listWorkspaceActivityEventsByWorkspace(participantSession.tenantId,participantSession.workspaceId)
          ]);
          const source = selectCurrentWorkspaceFiles(sources,events).find(value => value.status !== 'rejected' &&
            value.fileName.startsWith('Resource/') && projectWorkspaceFile(value).fileType === 'Resource' &&
            [value.fileName, value.fileName.replace(/^Resource\//,'')].some(name => name.toLowerCase() === resourcePath.toLowerCase()));
          const decoded = source ? decodePersistedSourceDocument(source) : null;
          if (decoded) return {resourcePath,mediaType:decoded.mediaType,dataBase64:decoded.bytes.toString('base64')};
        }
        const resourceEntry = contentRelease.runtimeSnapshot.resourceEntries?.find(
          entry => entry.resourcePath.toLowerCase() === resourcePath.toLowerCase()
        );
        if (!resourceEntry) {
          throw new FirstSliceError(
            404,
            "participant_resource_not_found",
            `Participant resource '${resourcePath}' was not found.`
          );
        }
        return resourceEntry;
      },
      async launch(input) { return launchParticipantRun(input); },
      async resumeSession(input) {
        const browserControllerLifecycle = usesBrowserControllerLifecycle(input.controllerLifecycle);
        const participantSessionId = normalizeParticipantSessionId(
          input.participantSessionId
        );
        const participantSession = await requireAccessibleParticipantSession(
          participantSessionId
        );
        const requestedBookletKey = normalizeOptionalRuntimeBookletKey(
          input.bookletKey
        );
        const previousRuns = await repository.listTestRunsByParticipantSessionId(
          participantSession.participantSessionId
        );
        // Use launch's exact assignment resolution and authorization for both
        // new and existing entries; never choose an arbitrary open sibling.
        const selectedRun = await launchParticipantRun({ participantSessionId, bookletKey: requestedBookletKey, controllerLifecycle: input.controllerLifecycle }, true);
        if (!previousRuns.some(run => run.testRunId === selectedRun.testRunId)) return selectedRun;
        return serializeTestRunMutation(selectedRun.testRunId, async () => {
          const result = await mutateRuntimeRun(selectedRun, ({ context, testRun, contentRelease, timestamp, reconcileTimers }) => {
            if (testRun.status === "paused" && testRun.pauseSource === "monitor") return null;
            const executionMode = resolveParticipantExecutionMode(testRun.executionMode ?? context.participantSession.executionMode);
            if (!executionMode.saveResponses) {
              const booklet = contentRelease.runtimeSnapshot.bookletEntries.find(candidate => candidate.bookletKey === testRun.bookletKey);
              const resetRun = resetNonSavingTestRunForEntry({ booklet, testRun, timestamp });
              const changed = testRun.status !== resetRun.status || testRun.completedAt !== resetRun.completedAt ||
                testRun.currentUnitKey !== resetRun.currentUnitKey || Object.keys(testRun.unitResponses).length > 0 || testRun.locked ||
                testRun.monitorNavigationUnlocked || JSON.stringify(testRun.unlockedTestletKeys ?? []) !== JSON.stringify(resetRun.unlockedTestletKeys ?? []) ||
                Object.keys(testRun.testletTimers ?? {}).length > 0 || (testRun.lockedTestletKeys ?? []).length > 0 ||
                (testRun.lockedUnitKeys ?? []).length > 0 || JSON.stringify(testRun.bookletStates ?? {}) !== JSON.stringify(resetRun.bookletStates ?? {});
              return changed ? { testRun: resetRun } : null;
            }
            if (testRun.status !== "paused") return null;
            const resumedRun = resumeParticipantControllerRun(contentRelease, testRun, timestamp).testRun;
            const entries: ParticipantTestLogEntryInput[] = browserControllerLifecycle ? [] : [{ key: "CONTROLLER", timeStamp: Date.parse(timestamp), content: "RUNNING" }];
            if (testletTimerStateChanged(testRun, resumedRun)) entries.unshift(buildTestletTimeLeftTestStateEntry(resumedRun, timestamp));
            const testLogs = buildParticipantTestLogs({ testRun: resumedRun, batches: [{ entries }] });
            const effectiveRun = reconcileTimers(resumedRun);
            return { testRun: effectiveRun, testLogs, activityEvents: [buildWorkspaceActivity({
              tenantId: effectiveRun.tenantId, workspaceId: effectiveRun.workspaceId, eventType: "participant_session_resumed",
              subjectType: "test_run", subjectId: effectiveRun.testRunId,
              summary: `Participant session '${context.participantSession.participantSessionId}' resumed an existing run.`,
              details: { participantSessionId: context.participantSession.participantSessionId, currentUnitKey: effectiveRun.currentUnitKey }
            })] };
          }, { reconcileBefore: false, activateController: true });
          return result.testRun;
        });
      },
      async saveProgress(input) {
        const testRunId = normalizeTestRunId(input.testRunId);
        const responseTimestamp = normalizeOptionalParticipantResponseTimestamp(input.responseTimestamp);
        const responseOnly = input.responseOnly === undefined ? false : input.responseOnly;
        if (typeof responseOnly !== "boolean" || responseOnly && (
          input.currentUnitKey !== undefined || !normalizeOptionalResponseUnitKey(input.responseUnitKey) ||
          input.confirmTestletTimeLeave !== undefined && input.confirmTestletTimeLeave !== false ||
          input.confirmTestletLeaveLock !== undefined && input.confirmTestletLeaveLock !== false
        )) {
          throw new FirstSliceError(400, "participant_response_delivery_invalid",
            "Response-only deliveries require an explicit responseUnitKey and cannot request navigation or leave confirmations.");
        }
        return serializeTestRunMutation(testRunId, async () => {
          const deliveryId = normalizeOptionalParticipantDeliveryId(
            input.deliveryId
          );
          const storedTestRun = await repository.getTestRunById(testRunId);

        if (!storedTestRun) {
          throw new FirstSliceError(
            404,
            "test_run_not_found",
            `Test run '${testRunId}' was not found.`
          );
        }

        const parent = await requireAccessibleParticipantSession(storedTestRun.participantSessionId);
        const participantRosterEntry = await findParticipantRosterEntryByLoginKey(repository, parent.tenantId, parent.workspaceId, parent.loginKey);

        const contentRelease = await requireRuntimeContentRelease(
          repository,
          storedTestRun.contentReleaseId
        );
        if (input.logs != null && !Array.isArray(input.logs)) {
          throw new FirstSliceError(
            400,
            "participant_test_logs_invalid",
            "Participant test logs must be an array."
          );
        }
        const incomingLogBatches = input.logs ?? [];
        for (const batch of incomingLogBatches) {
          const unitKey =
            batch?.unitKey == null ? null : String(batch.unitKey).trim() || null;
          if (unitKey) {
            requireRuntimeUnitForBooklet(
              contentRelease,
              storedTestRun.bookletKey,
              unitKey
            );
          }
        }
        let timerCompletedBeforeProgress = false;
        const result = await repository.mutateParticipantRun({ ...storedTestRun, deliveryId }, context => {
        const timestamp = now();
        assertParticipantAccessWindow(participantRosterEntry, timestamp, context.participantSession.validUntil);
        const before = prepareEffectiveTestletTimerState({ contentRelease, context, participantRosterEntry, timestamp });
        const testRun = normalizeTestRun(before.effect.testRun);
        const executionMode = resolveParticipantExecutionMode(
          testRun.executionMode
        );
        const deliveryPayload = {
          status: normalizeTestRunProgressStatus(input.status),
          currentUnitKey: input.currentUnitKey,
          responseUnitKey: input.responseUnitKey,
          confirmTestletTimeLeave: input.confirmTestletTimeLeave ?? false,
          confirmTestletLeaveLock: input.confirmTestletLeaveLock ?? false,
          ...(executionMode.saveResponses ? {
            unitResponse: normalizeOptionalUnitResponse(input.unitResponse), responseTimestamp,
            transientUnitResponses: input.transientUnitResponses, logs: incomingLogBatches
          } : {})
        };
        const legacyPayloadSha256 = deliveryId ? participantProgressPayloadSha256(deliveryPayload) : undefined;
        const payloadSha256 = responseOnly && deliveryId
          ? participantProgressPayloadSha256({ ...deliveryPayload, responseOnly: true }) : legacyPayloadSha256;
        if (context.progressDelivery) {
          // Upgraded outbox transport can acknowledge the same legacy request.
          // A newly accepted response-only receipt still binds its delivery mode.
          if (context.progressDelivery.payloadSha256 !== payloadSha256 &&
            (!responseOnly || context.progressDelivery.payloadSha256 !== legacyPayloadSha256)) {
            throw new FirstSliceError(409, "participant_delivery_conflict", "An accepted deliveryId cannot be reused for different progress.");
          }
          return before.changed ? before.effect : null;
        }
        // Original's owned response/state writes remain valid after a booklet
        // lock. Response-only packets cannot navigate, resume, unlock or replace
        // the accepted controller projection; late buffered answers still save.
        if (!responseOnly) requireParticipantTestRunUnlocked(testRun);
        const booklet = contentRelease.runtimeSnapshot.bookletEntries.find(
          candidate => candidate.bookletKey === testRun.bookletKey
        );
        if (testRun.status === "completed") {
          timerCompletedBeforeProgress = true;
          return before.changed ? before.effect : null;
        }

        const hasCurrentUnitKeyInput = input.currentUnitKey !== undefined;
        const nextCurrentUnitKey = hasCurrentUnitKeyInput
          ? normalizeOptionalCurrentUnitKey(input.currentUnitKey)
          : testRun.currentUnitKey;
        const monitorPauseActive =
          testRun.status === "paused" && testRun.pauseSource === "monitor";
        if (
          monitorPauseActive &&
          hasCurrentUnitKeyInput &&
          nextCurrentUnitKey !== testRun.currentUnitKey
        ) {
          throw new FirstSliceError(
            409,
            "test_run_monitor_paused",
            `Test run '${testRunId}' is paused by a monitor and cannot navigate until the monitor resumes it.`
          );
        }
        let nextUnitResponse = normalizeOptionalUnitResponse(input.unitResponse);
        const hasResponseUnitKeyInput = input.responseUnitKey !== undefined;
        const responseUnitKey = hasResponseUnitKeyInput
          ? normalizeOptionalResponseUnitKey(input.responseUnitKey)
          : hasCurrentUnitKeyInput
            ? nextCurrentUnitKey
            : testRun.currentUnitKey;
        if (responseUnitKey) {
          requireRuntimeUnitForBooklet(
            contentRelease,
            testRun.bookletKey,
            responseUnitKey
          );
        }
        const transientUnitResponses = normalizeTransientUnitResponses(
          input.transientUnitResponses
        );
        if (
          executionMode.saveResponses &&
          Object.keys(transientUnitResponses).length > 0
        ) {
          throw new FirstSliceError(
            400,
            "transient_unit_responses_not_allowed",
            "transientUnitResponses are only accepted for non-saving execution modes."
          );
        }
        for (const transientUnitKey of Object.keys(transientUnitResponses)) {
          requireRuntimeUnitForBooklet(
            contentRelease,
            testRun.bookletKey,
            transientUnitKey
          );
        }
        const responseRun = executionMode.saveResponses && responseUnitKey && nextUnitResponse != null
          ? orderedParticipantResponse({ testRun, unitKey: responseUnitKey, response: nextUnitResponse, responseTimestamp, timestamp })
          : testRun;
        if (executionMode.saveResponses && responseUnitKey && nextUnitResponse != null) {
          nextUnitResponse = responseRun.unitResponses[responseUnitKey]!;
        }
        const hasAdaptiveInput =
          Object.keys(transientUnitResponses).length > 0 ||
          Boolean(
            responseUnitKey && nextUnitResponse != null &&
            (!executionMode.saveResponses ||
              hasAdaptiveResponseChange(testRun.unitResponses[responseUnitKey], nextUnitResponse))
          );
        // Use the same effective snapshot to authorize and commit navigation.
        let evaluationRun = responseRun;
        if (hasAdaptiveInput || !responseRun.bookletStates ||
            !hasCompleteBookletStatesSnapshot(booklet, responseRun)) {
          const unitResponses = executionMode.saveResponses
            ? responseRun.unitResponses
            : {
                ...responseRun.unitResponses,
                ...transientUnitResponses,
                ...(responseUnitKey && nextUnitResponse != null
                  ? { [responseUnitKey]: nextUnitResponse }
                  : {})
              };
          evaluationRun = withEvaluatedBookletStates(booklet, { ...responseRun, unitResponses });
        }
        let navigationTestRun = responseRun;
        let activatedLeaveLock: ReturnType<
          typeof resolveCurrentLeaveLock
        > = null;
        if (nextCurrentUnitKey && !monitorPauseActive) {
          requireRuntimeUnitForBooklet(
            contentRelease,
            testRun.bookletKey,
            nextCurrentUnitKey
          );
          requireBookletNavigationAllowed({
            contentRelease,
            testRun: evaluationRun,
            targetUnitKey: nextCurrentUnitKey,
            confirmTestletTimeLeave: input.confirmTestletTimeLeave,
            confirmTestletLeaveLock: input.confirmTestletLeaveLock
          });
          const leavingTimedTestlet = resolveLeavingTimedTestlet(
            booklet,
            testRun,
            nextCurrentUnitKey
          );
          const leavePolicy =
            leavingTimedTestlet?.restrictions?.timeMax?.leave ?? null;
          if (
            leavingTimedTestlet &&
            (leavePolicy === "allowed" ||
              (executionMode.forceTimeRestrictions &&
                leavePolicy === "confirm" &&
                input.confirmTestletTimeLeave))
          ) {
            navigationTestRun = cancelTestletTimerAfterLeave(
              navigationTestRun,
              leavingTimedTestlet.testletKey,
              timestamp
            );
          } else if (
            leavingTimedTestlet &&
            !executionMode.forceTimeRestrictions
          ) {
            navigationTestRun = interruptTestletTimerAfterLeave(
              navigationTestRun,
              leavingTimedTestlet.testletKey,
              timestamp
            );
          }
          activatedLeaveLock = executionMode.forceNaviRestrictions
            ? resolveCurrentLeaveLock(
                booklet,
                testRun,
                nextCurrentUnitKey
              )
            : null;
          if (activatedLeaveLock) {
            navigationTestRun = activateCurrentLeaveLock(
              navigationTestRun,
              activatedLeaveLock
            );
          }
        }

        const reportedSharedParameters =
          nextUnitResponse == null
            ? undefined
            : parseVeronaUnitResponse(nextUnitResponse)?.playerState
                ?.sharedParameters;
        const nextSharedParameters = executionMode.saveResponses ? navigationTestRun.sharedParameters : mergeVeronaSharedParameters(
          navigationTestRun.sharedParameters, reportedSharedParameters
        );
        const requestedStatus = normalizeTestRunProgressStatus(input.status);
        const nextStatus = responseOnly ? testRun.status : monitorPauseActive ? "paused" : requestedStatus;
        const statusAdjustedRun = responseOnly ? navigationTestRun : transitionTestletTimersForRunStatus(
          navigationTestRun,
          monitorPauseActive ? "paused" : requestedStatus,
          timestamp
        );

        const updatedRun: TestRun = {
          ...statusAdjustedRun,
          status: nextStatus,
          pauseSource:
            responseOnly ? testRun.pauseSource : nextStatus === "paused"
              ? monitorPauseActive
                ? "monitor"
                : "participant"
              : undefined,
          currentUnitKey: nextCurrentUnitKey,
          bookletStates: evaluationRun.bookletStates,
          sharedParameters: nextSharedParameters,
          updatedAt: timestamp
        };
        const logTimestamp = Date.parse(timestamp);
        const runtimeLogBatches: Array<{
          unitKey?: string | null;
          originalUnitId?: string | null;
          entries: ParticipantTestLogEntryInput[];
        }> = [];
        const testStateEntries: ParticipantTestLogEntryInput[] = [];
        if (
          responseUnitKey &&
          nextUnitResponse != null &&
          Object.keys(updatedRun.bookletStates ?? {}).length > 0
        ) {
          testStateEntries.push(
            buildBookletStatesTestStateEntry(updatedRun, timestamp)
          );
        }
        if (
          JSON.stringify(updatedRun.sharedParameters ?? []) !==
          JSON.stringify(testRun.sharedParameters ?? [])
        ) {
          testStateEntries.push(
            buildSharedParametersTestStateEntry(updatedRun, timestamp)
          );
        }
        if (testletTimerStateChanged(testRun, updatedRun)) {
          testStateEntries.push(
            buildTestletTimeLeftTestStateEntry(updatedRun, timestamp)
          );
        }
        if (nextCurrentUnitKey !== testRun.currentUnitKey) {
          testStateEntries.push({
            key: "CURRENT_UNIT_ID",
            timeStamp: logTimestamp,
            content: nextCurrentUnitKey ?? ""
          });
        }
        if (nextStatus !== testRun.status) {
          testStateEntries.push({
            key: "CONTROLLER",
            timeStamp: logTimestamp,
            content: nextStatus.toUpperCase()
          });
        }
        if (activatedLeaveLock) {
          testStateEntries.push(
            buildLeaveLockTestStateEntry({
              booklet,
              testRun: updatedRun,
              leaveLock: activatedLeaveLock,
              timestamp: logTimestamp
            })
          );
        }
        if (testStateEntries.length > 0) {
          runtimeLogBatches.push({ entries: testStateEntries });
        }
        if (responseUnitKey && nextUnitResponse != null) {
          runtimeLogBatches.push({
            unitKey: responseUnitKey,
            originalUnitId: responseUnitKey,
            entries: [{
              key: "RESPONSE_SAVED",
              timeStamp: logTimestamp,
              content: `${nextUnitResponse.length} characters`
            }]
          });
        }
        const participantTestLogs = executionMode.saveResponses
          ? buildParticipantTestLogs({
              testRun: updatedRun,
              deliveryId,
              batches: [...incomingLogBatches, ...runtimeLogBatches]
            })
          : [];
        const after = prepareEffectiveTestletTimerState({ contentRelease, participantRosterEntry, timestamp,
          context: { ...context, testRun: { ...updatedRun, executionMode: context.testRun.executionMode,
            bookletAssignmentKey: context.testRun.bookletAssignmentKey } } });
        const effectiveRun = after.effect.testRun;
        const activityEvents = [...before.effect.activityEvents, ...after.effect.activityEvents];
        activityEvents.push(buildWorkspaceActivity({
          ...(deliveryId
            ? {
                activityEventId:
                  `delivery:${updatedRun.testRunId}:${deliveryId}:activity:progress`
              }
            : {}),
          tenantId: effectiveRun.tenantId,
          workspaceId: effectiveRun.workspaceId,
          eventType: "test_run_progress_saved",
          subjectType: "test_run",
          subjectId: effectiveRun.testRunId,
          summary: `Progress saved for run '${effectiveRun.testRunId}'.`,
          details: {
            status: effectiveRun.status,
            currentUnitKey: effectiveRun.currentUnitKey,
            bookletStates: effectiveRun.bookletStates,
            executionMode: executionMode.mode,
            responsesPersisted: executionMode.saveResponses
          }
        }));
        if (activatedLeaveLock) {
          activityEvents.push(buildWorkspaceActivity({
            ...(deliveryId
              ? {
                  activityEventId:
                    `delivery:${updatedRun.testRunId}:${deliveryId}:activity:leave-lock`
                }
              : {}),
            tenantId: effectiveRun.tenantId,
            workspaceId: effectiveRun.workspaceId,
            eventType: "testlet_leave_lock_activated",
            subjectType: "test_run",
            subjectId: effectiveRun.testRunId,
            summary:
              activatedLeaveLock.scope === "testlet"
                ? `Block '${activatedLeaveLock.testlet.testletKey}' locked after it was left.`
                : `Unit '${activatedLeaveLock.unit.unitKey}' locked after it was left.`,
            details: {
              scope: activatedLeaveLock.scope,
              testletKey: activatedLeaveLock.testlet.testletKey,
              unitKey: activatedLeaveLock.unit.unitKey,
              nextUnitKey: effectiveRun.currentUnitKey
            }
          }));
        }
        const participantSession = after.effect.participantSession ?? before.effect.participantSession;
        return { testRun: effectiveRun,
          testLogs: [...before.effect.testLogs, ...participantTestLogs, ...after.effect.testLogs], activityEvents,
          ...(executionMode.saveResponses && (hasCurrentUnitKeyInput || testStateEntries.length) ? {originalResultTestStateAt: timestamp} : {}),
          ...(deliveryId && payloadSha256 ? { progressDelivery: {
            testRunId, participantSessionId: context.testRun.participantSessionId,
            tenantId: context.testRun.tenantId, workspaceId: context.testRun.workspaceId,
            contentReleaseId: context.testRun.contentReleaseId, deliveryId, payloadSha256, acceptedAt: timestamp
          } } : {}),
          ...(participantSession ? { participantSession } : {}) };
        });
        if (!result) throw new FirstSliceError(409, "test_run_scope_changed", "The selected Run no longer belongs to its participant scope.");
        if (timerCompletedBeforeProgress) throw new FirstSliceError(409, "test_run_already_completed", `Test run '${testRunId}' is already completed.`);
        return normalizeTestRun(result.testRun);
        });
      },
      async saveTestLogs(input) {
        const testRunId = normalizeTestRunId(input.testRunId);
        const deliveryId = normalizeOptionalParticipantDeliveryId(
          input.deliveryId
        );
        const storedTestRun = await repository.getTestRunById(testRunId);
        if (!storedTestRun) {
          throw new FirstSliceError(
            404,
            "test_run_not_found",
            `Test run '${testRunId}' was not found.`
          );
        }

        await requireAccessibleParticipantSession(
          storedTestRun.participantSessionId
        );
        const contentRelease = await requireRuntimeContentRelease(
          repository,
          storedTestRun.contentReleaseId
        );
        if (!Array.isArray(input.logs)) {
          throw new FirstSliceError(
            400,
            "participant_test_logs_invalid",
            "Participant test logs must be an array."
          );
        }
        for (const batch of input.logs) {
          const unitKey =
            batch?.unitKey == null ? null : String(batch.unitKey).trim() || null;
          if (unitKey) {
            requireRuntimeUnitForBooklet(
              contentRelease,
              storedTestRun.bookletKey,
              unitKey
            );
          }
        }

        const testRun = normalizeTestRun(storedTestRun);
        const executionMode = resolveParticipantExecutionMode(
          testRun.executionMode
        );
        if (!executionMode.saveResponses) {
          return 0;
        }
        const participantTestLogs = buildParticipantTestLogs({
          testRun,
          deliveryId,
          batches: input.logs
        });
        if (participantTestLogs.length > 0) {
          await repository.saveParticipantTestLogs(participantTestLogs);
        }
        return participantTestLogs.length;
      },
      async unlockTestlet(input) {
        const testRunId = normalizeTestRunId(input.testRunId);
        const testletKey = String(input.testletKey ?? "").trim();
        if (!testletKey) {
          throw new FirstSliceError(
            400,
            "testlet_key_required",
            "testletKey is required."
          );
        }
        if (typeof input.code !== "string" || !input.code.trim()) {
          throw new FirstSliceError(
            400,
            "testlet_unlock_code_required",
            "A block unlock code is required."
          );
        }
        const storedTestRun = await repository.getTestRunById(testRunId);
        if (!storedTestRun) {
          throw new FirstSliceError(
            404,
            "test_run_not_found",
            `Test run '${testRunId}' was not found.`
          );
        }
        const result = await mutateRuntimeRun(storedTestRun, ({ context, testRun, contentRelease, timestamp, reconcileTimers }) => {
          const testLogs: ParticipantTestLog[] = [];
          const activityEvents: WorkspaceActivityEvent[] = [];
          requireParticipantTestRunUnlocked(testRun);
          requireParticipantTestRunNotMonitorPaused(testRun);
          if (testRun.status === "completed") {
            throw new FirstSliceError(
              409,
              "test_run_already_completed",
              `Test run '${testRunId}' is already completed.`
            );
          }
          const booklet = contentRelease.runtimeSnapshot.bookletEntries.find(
            candidate => candidate.bookletKey === testRun.bookletKey
          );
          const testlet = booklet?.testletEntries?.find(
            candidate => candidate.testletKey === testletKey
          );
          const expectedCode = testlet?.restrictions?.codeToEnter?.code;
          if (!testlet || !expectedCode) {
            throw new FirstSliceError(
              404,
              "testlet_code_gate_not_found",
              `Block '${testletKey}' has no code gate in booklet '${testRun.bookletKey}'.`
            );
          }
          if (testRun.unlockedTestletKeys?.includes(testletKey)) {
            return null;
          }
          const navigation = resolveBookletNavigationState(contentRelease, testRun);
          const currentGate = participantCurrentTestletCodeGate(booklet, testRun);
          if (navigation.nextTestletGate?.testletKey !== testletKey) {
            throw new FirstSliceError(
              409,
              "testlet_code_gate_not_reachable",
              `Block '${testletKey}' is not the next reachable code gate for run '${testRunId}'.`
            );
          }
          // The original participant dialog normalizes letters to uppercase while
          // imported booklet codes may use mixed case. Compare the normalized
          // forms so the UI behavior does not invalidate otherwise compatible
          // source packages.
          const expectedCodeBuffer = Buffer.from(expectedCode.toUpperCase(), "utf8");
          const providedCodeBuffer = Buffer.from(
            input.code.trim().toUpperCase(),
            "utf8"
          );
          if (
            expectedCodeBuffer.length !== providedCodeBuffer.length ||
            !timingSafeEqual(expectedCodeBuffer, providedCodeBuffer)
          ) {
            throw new FirstSliceError(
              403,
              "testlet_unlock_code_invalid",
              "The block unlock code is invalid."
            );
          }
          const unlockedRun = normalizeTestRun({
            ...testRun,
            unlockedTestletKeys: [
              ...(testRun.unlockedTestletKeys ?? []),
              testletKey
            ],
            updatedAt: timestamp
          });
          const navigationAfterUnlock = resolveBookletNavigationState(
            contentRelease,
            unlockedRun
          );
          const updatedRun: TestRun = {
            ...unlockedRun,
            ...(!currentGate && navigationAfterUnlock.nextTestletGate == null &&
              navigationAfterUnlock.forwardDeniedReasons.length === 0 &&
              navigation.nextUnitKey
              ? { currentUnitKey: navigation.nextUnitKey }
              : {})
          };
          const executionMode = resolveParticipantExecutionMode(
            updatedRun.executionMode
          );
          if (executionMode.saveResponses) {
            const testStateEntries: ParticipantTestLogEntryInput[] = [{
              key: "TESTLETS_CLEARED_CODE",
              timeStamp: Date.parse(timestamp),
              content: JSON.stringify(updatedRun.unlockedTestletKeys ?? [])
            }];
            if (updatedRun.currentUnitKey !== testRun.currentUnitKey) {
              testStateEntries.push({
                key: "CURRENT_UNIT_ID",
                timeStamp: Date.parse(timestamp),
                content: updatedRun.currentUnitKey ?? ""
              });
            }
            testLogs.push(...buildParticipantTestLogs({
              testRun: updatedRun,
              batches: [{
                entries: testStateEntries
              }]
            }));
          }
          const effectiveRun = reconcileTimers(currentGate
            ? activateCurrentTestletTimer(contentRelease, updatedRun, timestamp, true).testRun
            : updatedRun);
          activityEvents.push(buildWorkspaceActivity({
            tenantId: effectiveRun.tenantId,
            workspaceId: effectiveRun.workspaceId,
            eventType: "testlet_unlocked",
            subjectType: "test_run",
            subjectId: effectiveRun.testRunId,
            summary: `Block '${testletKey}' unlocked for run '${effectiveRun.testRunId}'.`,
            details: {
              testletKey,
              participantSessionId: effectiveRun.participantSessionId,
              currentUnitKey: effectiveRun.currentUnitKey
            }
          }));
          return { testRun: effectiveRun, testLogs, activityEvents };
        });
        return result.testRun;
      },
      async resumeRun(input) {
        const testRunId = normalizeTestRunId(input.testRunId);
        const storedTestRun = await repository.getTestRunById(testRunId);

        if (!storedTestRun) {
          throw new FirstSliceError(
            404,
            "test_run_not_found",
            `Test run '${testRunId}' was not found.`
          );
        }

        const result = await mutateRuntimeRun(storedTestRun, ({ context, testRun, contentRelease, timestamp, reconcileTimers }) => {
          const testLogs: ParticipantTestLog[] = [];
          const activityEvents: WorkspaceActivityEvent[] = [];
          requireParticipantTestRunUnlocked(testRun);
          if (testRun.status === "completed") {
            throw new FirstSliceError(
              409,
              "test_run_already_completed",
              `Test run '${testRunId}' is already completed.`
            );
          }

          if (testRun.status === "running") {
            return null;
          }

          requireParticipantTestRunNotMonitorPaused(testRun);

          const resumedRun = resumeParticipantControllerRun(contentRelease, testRun, timestamp).testRun;
          if (resolveParticipantExecutionMode(testRun.executionMode).saveResponses) {
            const resumedStateEntries: ParticipantTestLogEntryInput[] = [{
              key: "CONTROLLER",
              timeStamp: Date.parse(timestamp),
              content: "RUNNING"
            }];
            if (testletTimerStateChanged(testRun, resumedRun)) {
              resumedStateEntries.unshift(
                buildTestletTimeLeftTestStateEntry(resumedRun, timestamp)
              );
            }
            testLogs.push(...buildParticipantTestLogs({
              testRun: resumedRun,
              batches: [{
                entries: resumedStateEntries
              }]
            }));
          }
          const effectiveRun = reconcileTimers(resumedRun);
          activityEvents.push(buildWorkspaceActivity({
            tenantId: effectiveRun.tenantId,
            workspaceId: effectiveRun.workspaceId,
            eventType: "test_run_resumed",
            subjectType: "test_run",
            subjectId: effectiveRun.testRunId,
            summary: `Run '${effectiveRun.testRunId}' resumed.`,
            details: {
              currentUnitKey: effectiveRun.currentUnitKey
            }
          }));
          return { testRun: effectiveRun, testLogs, activityEvents, controllerEntryActive: true,
            participantSession: { ...context.participantSession, status: "launched" } };
        });
        return result.testRun;
      },
      async prepareStarterExit(input) {
        const testRunId = normalizeTestRunId(input.testRunId);
        const storedRun = await repository.getTestRunById(testRunId);
        if (!storedRun) throw new FirstSliceError(404, "test_run_not_found", `Test run '${testRunId}' was not found.`);
        let timerEffect: "cancelled" | "interrupted" | null = null;
        const result = await mutateRuntimeRun(storedRun, ({ context, testRun, contentRelease, timestamp, reconcileTimers }) => {
          const testLogs: ParticipantTestLog[] = [];
          const activityEvents: WorkspaceActivityEvent[] = [];
          requireParticipantTestRunUnlocked(testRun);
          if (testRun.status !== "running") throw new FirstSliceError(409, "test_run_not_running", "Only a running Run can prepare a starter exit.");
          const currentUnitKey = normalizeOptionalResponseUnitKey(input.currentUnitKey);
          if (!currentUnitKey || currentUnitKey !== testRun.currentUnitKey) {
            throw new FirstSliceError(409, "starter_exit_unit_changed", "The current unit changed before starter exit preparation.");
          }
          const booklet = contentRelease.runtimeSnapshot.bookletEntries.find(candidate => candidate.bookletKey === testRun.bookletKey);
          const executionMode = resolveParticipantExecutionMode(testRun.executionMode);
          const responseUnitKey = input.responseUnitKey === undefined ? currentUnitKey : normalizeOptionalResponseUnitKey(input.responseUnitKey);
          const unitResponse = normalizeOptionalUnitResponse(input.unitResponse);
          if (responseUnitKey) requireRuntimeUnitForBooklet(contentRelease, testRun.bookletKey, responseUnitKey);
          const transient = normalizeTransientUnitResponses(input.transientUnitResponses);
          if (executionMode.saveResponses && Object.keys(transient).length) {
            throw new FirstSliceError(400, "transient_unit_responses_not_allowed", "transientUnitResponses are only accepted for non-saving execution modes.");
          }
          for (const unitKey of Object.keys(transient)) requireRuntimeUnitForBooklet(contentRelease, testRun.bookletKey, unitKey);
          const evaluationRun = executionMode.saveResponses ? testRun : withEvaluatedBookletStates(booklet, {
            ...testRun, unitResponses: {
              ...testRun.unitResponses, ...transient,
              ...(responseUnitKey && unitResponse != null ? { [responseUnitKey]: unitResponse } : {})
            }
          });
          const response = evaluationRun.unitResponses[currentUnitKey];
          const parsed = response === undefined ? null : parseVeronaUnitResponse(response);
          if (executionMode.forceNaviRestrictions && !testRun.monitorNavigationUnlocked && !isUnitLeaveLocked(booklet, evaluationRun, currentUnitKey)) {
            const reasons = bookletStarterExitDeniedReasons({
              policy: resolveTestletCompletenessPolicy(booklet, currentUnitKey, booklet?.policy ?? compileBookletRuntimePolicy({})),
              presentationProgress: parsed ? parsed.unitState.presentationProgress : response === undefined ? undefined : "complete",
              responseProgress: parsed ? parsed.unitState.responseProgress : response === undefined ? undefined : response.trim() ? "complete" : "none"
            });
            if (reasons.length) throw new FirstSliceError(409, "booklet_starter_return_denied", "The current unit is incomplete.", { currentUnitKey, deniedReasons: reasons });
          }
          const timed = resolveLeavingTimedTestlet(booklet, evaluationRun, null);
          const timer = timed ? testRun.testletTimers?.[timed.testletKey] : null;
          if (!timed || timer?.status !== "running") return null;
          const leave = timed.restrictions?.timeMax?.leave;
          timerEffect = leave === "allowed" ? "cancelled" : !executionMode.forceTimeRestrictions ? "interrupted" : null;
          if (!timerEffect) return null;
          let prepared = timerEffect === "cancelled" ? cancelTestletTimerAfterLeave(testRun, timed.testletKey, timestamp)
            : interruptTestletTimerAfterLeave(testRun, timed.testletKey, timestamp);
          if (timerEffect === "interrupted") {
            prepared = normalizeTestRun({
              ...prepared, testletTimers: {
                ...prepared.testletTimers,
                [timed.testletKey]: { ...prepared.testletTimers![timed.testletKey]!, interruptedAtUnitKey: currentUnitKey }
              }
            });
          }
          if (executionMode.saveResponses && timerEffect === "cancelled") {
            testLogs.push(...buildParticipantTestLogs({
              testRun: prepared,
              batches: [{ entries: [buildTestletTimeLeftTestStateEntry(prepared, timestamp)] }]
            }));
          }
          // Neither preparation nor cancelled confirmation may apply a leave lock,
          // stop the Run, or persist a non-saving Player packet.
          return { testRun: prepared, testLogs, activityEvents };
        });
        return { testRun: result.testRun, timerEffect };
      },
      async returnToStarter(input) {
        const testRunId = normalizeTestRunId(input.testRunId);
        const storedTestRun = await repository.getTestRunById(testRunId);

        if (!storedTestRun) {
          throw new FirstSliceError(
            404,
            "test_run_not_found",
            `Test run '${testRunId}' was not found.`
          );
        }

        const result = await mutateRuntimeRun(storedTestRun, ({ context, testRun, contentRelease, timestamp, reconcileTimers }) => {
          const testLogs: ParticipantTestLog[] = [];
          const activityEvents: WorkspaceActivityEvent[] = [];
          if (input.expectedStatus !== undefined && input.expectedStatus !== context.testRun.status) {
            throw new FirstSliceError(409, "starter_exit_state_changed", "The Run status changed before starter exit confirmation.");
          }
          requireParticipantTestRunUnlocked(testRun);
          if (testRun.status === "completed") {
            return null;
          }

          if (input.currentUnitKey !== undefined &&
            normalizeOptionalResponseUnitKey(input.currentUnitKey) !== testRun.currentUnitKey) {
            throw new FirstSliceError(409, "starter_exit_unit_changed", "The current unit changed before starter exit confirmation.");
          }
          const booklet = contentRelease.runtimeSnapshot.bookletEntries.find(
            candidate => candidate.bookletKey === testRun.bookletKey
          );
          const executionMode = resolveParticipantExecutionMode(
            testRun.executionMode
          );
          const pausedStatusExit = testRun.status === "paused";
          const terminatePausedTest = executionMode.saveResponses && booklet?.policy?.display.silentMode === true &&
            (executionMode.forceTimeRestrictions || executionMode.forceNaviRestrictions);
          if (pausedStatusExit && !terminatePausedTest) {
            // Source's visible status page leaves without a termination, timer
            // change, leave lock or new participant test-state write.
            return null;
          }
          const responseUnitKey =
            input.responseUnitKey === undefined
              ? testRun.currentUnitKey
              : normalizeOptionalResponseUnitKey(input.responseUnitKey);
          const unitResponse = normalizeOptionalUnitResponse(input.unitResponse);
          if (responseUnitKey) {
            requireRuntimeUnitForBooklet(
              contentRelease,
              testRun.bookletKey,
              responseUnitKey
            );
          }
          const transientUnitResponses = normalizeTransientUnitResponses(
            input.transientUnitResponses
          );
          if (
            executionMode.saveResponses &&
            Object.keys(transientUnitResponses).length > 0
          ) {
            throw new FirstSliceError(
              400,
              "transient_unit_responses_not_allowed",
              "transientUnitResponses are only accepted for non-saving execution modes."
            );
          }
          for (const transientUnitKey of Object.keys(transientUnitResponses)) {
            requireRuntimeUnitForBooklet(
              contentRelease,
              testRun.bookletKey,
              transientUnitKey
            );
          }
          const hasTransientEvaluation =
            !executionMode.saveResponses &&
            (Object.keys(transientUnitResponses).length > 0 ||
              Boolean(responseUnitKey && unitResponse != null));
          const returnEvaluationRun = hasTransientEvaluation
            ? withEvaluatedBookletStates(booklet, {
              ...testRun,
              unitResponses: {
                ...testRun.unitResponses,
                ...transientUnitResponses,
                ...(responseUnitKey && unitResponse != null
                  ? { [responseUnitKey]: unitResponse }
                  : {})
              }
            })
            : testRun;
          // A logo exit leaves the current unit in the forward direction. Source
          // checks completeness before any timer/leave-lock confirmation, and a
          // direct API caller must not bypass that decision with confirm flags.
          const currentResponse = returnEvaluationRun.currentUnitKey
            ? returnEvaluationRun.unitResponses[returnEvaluationRun.currentUnitKey] : undefined;
          const parsedResponse = currentResponse === undefined ? null : parseVeronaUnitResponse(currentResponse);
          const completenessDeniedReasons = pausedStatusExit || !returnEvaluationRun.currentUnitKey ||
            !executionMode.forceNaviRestrictions || returnEvaluationRun.monitorNavigationUnlocked ||
            isUnitLeaveLocked(booklet, returnEvaluationRun, returnEvaluationRun.currentUnitKey) ? []
            : bookletStarterExitDeniedReasons({
              policy: resolveTestletCompletenessPolicy(booklet, returnEvaluationRun.currentUnitKey, booklet?.policy ?? compileBookletRuntimePolicy({})),
              presentationProgress: parsedResponse ? parsedResponse.unitState.presentationProgress : currentResponse === undefined ? undefined : "complete",
              responseProgress: parsedResponse ? parsedResponse.unitState.responseProgress : currentResponse === undefined ? undefined : currentResponse.trim() ? "complete" : "none"
            });
          if (completenessDeniedReasons.length > 0) {
            throw new FirstSliceError(409, "booklet_starter_return_denied",
              `Run '${testRunId}' cannot return to the starter before completing the current unit.`, {
              currentUnitKey: testRun.currentUnitKey, deniedReasons: completenessDeniedReasons
            });
          }
          const leavingTimedTestlet = pausedStatusExit ? null : resolveLeavingTimedTestlet(
            booklet,
            returnEvaluationRun,
            null
          );
          const leavePolicy =
            leavingTimedTestlet?.restrictions?.timeMax?.leave ?? null;
          if (
            executionMode.forceTimeRestrictions &&
            leavePolicy === "forbidden"
          ) {
            throw new FirstSliceError(
              409,
              "booklet_starter_return_denied",
              `Run '${testRunId}' cannot return to the starter while the active timed block forbids leaving.`,
              {
                currentUnitKey: testRun.currentUnitKey,
                deniedReasons: ["testlet_time_leave_forbidden"]
              }
            );
          }
          if (
            executionMode.forceTimeRestrictions &&
            leavePolicy === "confirm" &&
            !input.confirmTestletTimeLeave
          ) {
            throw new FirstSliceError(
              409,
              "booklet_starter_return_denied",
              `Run '${testRunId}' cannot return to the starter without confirming that the active timed block will be closed.`,
              {
                currentUnitKey: testRun.currentUnitKey,
                deniedReasons: ["testlet_time_leave_confirmation_required"]
              }
            );
          }
          const leavingLock = !pausedStatusExit && executionMode.forceNaviRestrictions &&
            !(executionMode.forceTimeRestrictions && leavePolicy === "confirm")
            ? resolveCurrentLeaveLock(booklet, returnEvaluationRun, null)
            : null;
          if (leavingLock?.confirm && !input.confirmTestletLeaveLock) {
            throw new FirstSliceError(
              409,
              "booklet_starter_return_denied",
              `Run '${testRunId}' cannot return to the starter without confirming that the active leave lock will be applied.`,
              {
                currentUnitKey: testRun.currentUnitKey,
                deniedReasons: ["testlet_leave_confirmation_required"]
              }
            );
          }

          const timeAdjustedRun =
            leavingTimedTestlet &&
              (leavePolicy === "allowed" ||
                (executionMode.forceTimeRestrictions &&
                  leavePolicy === "confirm" &&
                  input.confirmTestletTimeLeave))
              ? cancelTestletTimerAfterLeave(
                returnEvaluationRun,
                leavingTimedTestlet.testletKey,
                timestamp
              )
              : leavingTimedTestlet && !executionMode.forceTimeRestrictions
                ? interruptTestletTimerAfterLeave(
                  returnEvaluationRun,
                  leavingTimedTestlet.testletKey,
                  timestamp
                )
                : returnEvaluationRun;
          const returnBaseRun = leavingLock
            ? activateCurrentLeaveLock(timeAdjustedRun, leavingLock)
            : timeAdjustedRun;
          const lockOnTermination =
            executionMode.monitorable &&
            booklet?.policy?.completion.lockOnTermination === true;
          const returnedRun = executionMode.saveResponses
            ? normalizeTestRun({
              ...transitionTestletTimersForRunStatus(
                returnBaseRun,
                "paused",
                timestamp
              ),
              locked: lockOnTermination,
              updatedAt: timestamp,
              completedAt: null
            })
            : resetNonSavingTestRunForEntry({
              booklet,
              testRun: returnBaseRun,
              timestamp
            });

          if (executionMode.saveResponses) {
            const returnedStateEntries: ParticipantTestLogEntryInput[] = [];
            if (testletTimerStateChanged(testRun, returnedRun)) {
              returnedStateEntries.push(
                buildTestletTimeLeftTestStateEntry(returnedRun, timestamp)
              );
            }
            if (leavingLock) {
              returnedStateEntries.push(
                buildLeaveLockTestStateEntry({
                  booklet,
                  testRun: returnedRun,
                  leaveLock: leavingLock,
                  timestamp: Date.parse(timestamp)
                })
              );
            }
            returnedStateEntries.push({
              key: "CONTROLLER",
              timeStamp: Date.parse(timestamp),
              content: pausedStatusExit
                ? "TERMINATED_PAUSED"
                : lockOnTermination ? "LOCKED" : "TERMINATED"
            });
            if (pausedStatusExit && lockOnTermination) {
              // Source patchLock stores this event separately from CONTROLLER;
              // it keeps the terminal paused state when setting tests.locked.
              returnedStateEntries.push({ key: "BOOKLETLOCKEDbyTESTEE", timeStamp: Date.parse(timestamp), content: "" });
            }
            testLogs.push(...buildParticipantTestLogs({
              testRun: returnedRun,
              batches: [{ entries: returnedStateEntries }]
            }));
          }

          activityEvents.push(buildWorkspaceActivity({
            tenantId: returnedRun.tenantId,
            workspaceId: returnedRun.workspaceId,
            eventType: lockOnTermination
              ? "test_run_locked"
              : "test_run_returned_to_starter",
            subjectType: "test_run",
            subjectId: returnedRun.testRunId,
            summary: lockOnTermination
              ? `Run '${returnedRun.testRunId}' locked after participant termination.`
              : `Run '${returnedRun.testRunId}' returned to the participant starter.`,
            details: {
              currentUnitKey: returnedRun.currentUnitKey,
              lockOnTermination,
              executionMode: executionMode.mode
            }
          }));
          if (leavingLock) {
            activityEvents.push(buildWorkspaceActivity({
              tenantId: returnedRun.tenantId,
              workspaceId: returnedRun.workspaceId,
              eventType: "testlet_leave_lock_activated",
              subjectType: "test_run",
              subjectId: returnedRun.testRunId,
              summary:
                leavingLock.scope === "testlet"
                  ? `Block '${leavingLock.testlet.testletKey}' locked while returning to the starter.`
                  : `Unit '${leavingLock.unit.unitKey}' locked while returning to the starter.`,
              details: {
                scope: leavingLock.scope,
                testletKey: leavingLock.testlet.testletKey,
                unitKey: leavingLock.unit.unitKey,
                reason: "participant_starter_return"
              }
            }));
          }

          return { testRun: returnedRun, testLogs, activityEvents, controllerEntryActive: false };
        });
        return result.testRun;
      },
      async completeRun(input) {
        const testRunId = normalizeTestRunId(input.testRunId);
        const responseTimestamp = normalizeOptionalParticipantResponseTimestamp(input.responseTimestamp);
        const storedTestRun = await repository.getTestRunById(testRunId);

        if (!storedTestRun) {
          throw new FirstSliceError(
            404,
            "test_run_not_found",
            `Test run '${testRunId}' was not found.`
          );
        }

        let completionView: TestRun | undefined;
        const result = await mutateRuntimeRun(storedTestRun, ({ context, testRun, contentRelease, participantRosterEntry, timestamp }) => {
          const testLogs: ParticipantTestLog[] = [];
          const activityEvents: WorkspaceActivityEvent[] = [];
          requireParticipantTestRunUnlocked(testRun);
          requireParticipantTestRunNotMonitorPaused(testRun);
          if (testRun.status === "completed") {
            return null;
          }
          const booklet = contentRelease.runtimeSnapshot.bookletEntries.find(
            candidate => candidate.bookletKey === testRun.bookletKey
          );
          const executionMode = resolveParticipantExecutionMode(
            testRun.executionMode
          );
          const responseUnitKey =
            input.responseUnitKey === undefined
              ? testRun.currentUnitKey
              : normalizeOptionalResponseUnitKey(input.responseUnitKey);
          const unitResponse = normalizeOptionalUnitResponse(input.unitResponse);
          if (responseUnitKey) {
            requireRuntimeUnitForBooklet(
              contentRelease,
              testRun.bookletKey,
              responseUnitKey
            );
          }
          const transientUnitResponses = normalizeTransientUnitResponses(
            input.transientUnitResponses
          );
          if (
            executionMode.saveResponses &&
            Object.keys(transientUnitResponses).length > 0
          ) {
            throw new FirstSliceError(
              400,
              "transient_unit_responses_not_allowed",
              "transientUnitResponses are only accepted for non-saving execution modes."
            );
          }
          for (const transientUnitKey of Object.keys(transientUnitResponses)) {
            requireRuntimeUnitForBooklet(
              contentRelease,
              testRun.bookletKey,
              transientUnitKey
            );
          }
          const hasTransientEvaluation =
            !executionMode.saveResponses &&
            (Object.keys(transientUnitResponses).length > 0 ||
              Boolean(responseUnitKey && unitResponse != null));
          const responseRun = executionMode.saveResponses && responseUnitKey && unitResponse != null
            ? orderedParticipantResponse({ testRun, unitKey: responseUnitKey, response: unitResponse, responseTimestamp, timestamp })
            : testRun;
          const completionEvaluationRun =
            hasTransientEvaluation
              ? withEvaluatedBookletStates(booklet, {
                ...testRun,
                unitResponses: {
                  ...testRun.unitResponses,
                  ...transientUnitResponses,
                  ...(responseUnitKey && unitResponse != null
                    ? { [responseUnitKey]: unitResponse }
                    : {})
                }
              })
              : withEvaluatedBookletStates(booklet, responseRun);
          const leavingTimedTestlet = resolveLeavingTimedTestlet(
            booklet,
            completionEvaluationRun,
            null
          );
          const leavePolicy =
            leavingTimedTestlet?.restrictions?.timeMax?.leave ?? null;
          if (
            executionMode.forceTimeRestrictions &&
            leavePolicy === "confirm" &&
            !input.confirmTestletTimeLeave
          ) {
            throw new FirstSliceError(
              409,
              "booklet_completion_denied",
              `Run '${testRunId}' cannot be completed without confirming that the active timed block will be closed.`,
              {
                currentUnitKey: testRun.currentUnitKey,
                deniedReasons: [
                  "testlet_time_leave_confirmation_required"
                ]
              }
            );
          }
          const leavingLock = executionMode.forceNaviRestrictions
            ? resolveCurrentLeaveLock(booklet, completionEvaluationRun, null)
            : null;
          if (
            leavingLock?.confirm &&
            !input.confirmTestletLeaveLock
          ) {
            throw new FirstSliceError(
              409,
              "booklet_completion_denied",
              `Run '${testRunId}' cannot be completed without confirming that the active leave lock will be applied.`,
              {
                currentUnitKey: testRun.currentUnitKey,
                deniedReasons: [
                  "testlet_leave_confirmation_required"
                ]
              }
            );
          }
          const timeAdjustedCompletionRun =
            leavingTimedTestlet &&
              (leavePolicy === "allowed" ||
                (executionMode.forceTimeRestrictions &&
                  leavePolicy === "confirm" &&
                  input.confirmTestletTimeLeave))
              ? cancelTestletTimerAfterLeave(
                completionEvaluationRun,
                leavingTimedTestlet.testletKey,
                timestamp
              )
              : leavingTimedTestlet && !executionMode.forceTimeRestrictions
                ? interruptTestletTimerAfterLeave(
                  completionEvaluationRun,
                  leavingTimedTestlet.testletKey,
                  timestamp
                )
                : completionEvaluationRun;
          const completionBaseRun = leavingLock
            ? activateCurrentLeaveLock(timeAdjustedCompletionRun, leavingLock)
            : timeAdjustedCompletionRun;
          const navigation = resolveBookletNavigationState(
            contentRelease,
            completionBaseRun
          );
          if (!navigation.canComplete) {
            throw new FirstSliceError(
              409,
              "booklet_completion_denied",
              `Run '${testRunId}' cannot be completed because the current unit completion policy is not satisfied.`,
              {
                currentUnitKey: completionBaseRun.currentUnitKey,
                deniedReasons: navigation.forwardDeniedReasons
              }
            );
          }

          const lockOnTermination =
            executionMode.monitorable &&
            booklet?.policy?.completion.lockOnTermination === true;
          const completedRun: TestRun = {
            ...(lockOnTermination
              ? transitionTestletTimersForRunStatus(
                completionBaseRun,
                "paused",
                timestamp
              )
              : leavingTimedTestlet && !executionMode.forceTimeRestrictions
                ? completionBaseRun
                : closeRunningTestletTimers(completionBaseRun, timestamp)),
            status: lockOnTermination ? "paused" : "completed",
            locked: lockOnTermination,
            currentUnitKey: lockOnTermination
              ? completionBaseRun.currentUnitKey
              : null,
            updatedAt: timestamp,
            completedAt: lockOnTermination ? null : timestamp
          };
          if (!executionMode.saveResponses) {
            completedRun.unitResponses = testRun.unitResponses;
            completedRun.bookletStates = withEvaluatedBookletStates(booklet, {
              ...completedRun,
              unitResponses: testRun.unitResponses
            }).bookletStates;
          }
          const persistedRun = executionMode.saveResponses
            ? completedRun
            : resetNonSavingTestRunForEntry({
              booklet,
              testRun: completedRun,
              timestamp
            });
          if (executionMode.saveResponses) {
            const completedStateEntries: ParticipantTestLogEntryInput[] = [];
            if (testletTimerStateChanged(testRun, completedRun)) {
              completedStateEntries.push(
                buildTestletTimeLeftTestStateEntry(completedRun, timestamp)
              );
            }
            if (leavingLock) {
              completedStateEntries.push(
                buildLeaveLockTestStateEntry({
                  booklet,
                  testRun: completedRun,
                  leaveLock: leavingLock,
                  timestamp: Date.parse(timestamp)
                })
              );
            }
            completedStateEntries.push({
              key: "CONTROLLER",
              timeStamp: Date.parse(timestamp),
              content: lockOnTermination ? "LOCKED" : "TERMINATED"
            });
            testLogs.push(...buildParticipantTestLogs({
              testRun: completedRun,
              batches: [{ entries: completedStateEntries }]
            }));
          }

          const participantSession = !lockOnTermination && executionMode.saveResponses
            ? projectCompletedParticipantSession({ context, contentRelease, participantRosterEntry, testRun: persistedRun }) : undefined;

          activityEvents.push(buildWorkspaceActivity({
            tenantId: completedRun.tenantId,
            workspaceId: completedRun.workspaceId,
            eventType: lockOnTermination ? "test_run_locked" : "test_run_completed",
            subjectType: "test_run",
            subjectId: completedRun.testRunId,
            summary: lockOnTermination
              ? `Run '${completedRun.testRunId}' locked after participant termination.`
              : `Run '${completedRun.testRunId}' completed.`,
            details: {
              completedAt: completedRun.completedAt,
              lockOnTermination
            }
          }));
          if (leavingLock) {
            activityEvents.push(buildWorkspaceActivity({
              tenantId: completedRun.tenantId,
              workspaceId: completedRun.workspaceId,
              eventType: "testlet_leave_lock_activated",
              subjectType: "test_run",
              subjectId: completedRun.testRunId,
              summary:
                leavingLock.scope === "testlet"
                  ? `Block '${leavingLock.testlet.testletKey}' locked during participant completion.`
                  : `Unit '${leavingLock.unit.unitKey}' locked during participant completion.`,
              details: {
                scope: leavingLock.scope,
                testletKey: leavingLock.testlet.testletKey,
                unitKey: leavingLock.unit.unitKey,
                reason: "participant_completion"
              }
            }));
          }

          completionView = completedRun;
          return { testRun: persistedRun, testLogs, activityEvents, controllerEntryActive: false, ...(participantSession ? { participantSession } : {}) };
        });
        return completionView ? { ...completionView, controllerEntry: result.testRun.controllerEntry, stateRevision: result.testRun.stateRevision } : result.testRun;
      }
    },
    monitorRead: createMonitorRead({
      repository,
      now,
      listRuntimeContentReleases,
      persistEffectiveTestletTimerState
    }),
    monitorControl: {
      async issueRunCommand(input) {
        const workspace = await requireWorkspace(
          repository,
          input.tenantKey,
          input.workspaceKey
        );
        const testRunId = normalizeTestRunId(input.testRunId);
        const commandType = normalizeMonitorRunCommandType(input.commandType);
        if (input.debugArguments !== undefined && (commandType !== "debug" || !Array.isArray(input.debugArguments) ||
          !input.debugArguments.every(argument => typeof argument === "string"))) {
          throw new FirstSliceError(400, "monitor_debug_arguments_invalid", "Debug arguments must be an array of strings on a debug command.");
        }
        const debugArguments = commandType === "debug" ? [...input.debugArguments ?? []] : undefined;
        const targetUnitKey =
          commandType === "goto"
            ? normalizeMonitorGotoTargetUnitKey(input.targetUnitKey)
            : commandType === "set_testlet_time"
              ? normalizeMonitorTimeTargetUnitKey(input.targetUnitKey)
              : null;
        const remainingSeconds =
          commandType === "set_testlet_time" ||
            (commandType === "goto" && input.remainingSeconds != null)
            ? normalizeMonitorTimeRemainingSeconds(input.remainingSeconds)
            : null;
        const actorId =
          typeof input.actorId === "string" && input.actorId.trim()
            ? input.actorId.trim()
            : null;
        const storedTestRun = await repository.getTestRunById(testRunId);

        if (!storedTestRun) {
          throw new FirstSliceError(
            404,
            "test_run_not_found",
            `Test run '${testRunId}' was not found.`
          );
        }

        const storedNormalizedRun = normalizeTestRun(storedTestRun);
        if (
          storedNormalizedRun.tenantId !== workspace.tenantId ||
          storedNormalizedRun.workspaceId !== workspace.workspaceId
        ) {
          throw new FirstSliceError(
            404,
            "test_run_not_found",
            `Test run '${testRunId}' was not found in workspace '${input.workspaceKey}'.`
          );
        }

        const executionMode = resolveParticipantExecutionMode(
          storedNormalizedRun.executionMode
        );
        if (!executionMode.receiveRemoteCommands) {
          throw new FirstSliceError(
            409,
            "monitor_run_commands_disabled",
            `Execution mode '${executionMode.mode}' does not accept monitor commands.`,
            { executionMode: executionMode.mode }
          );
        }

        if (["pause", "resume", "goto", "complete", "complete_and_lock", "debug"].includes(commandType)) {
          let issued: MonitorRunCommandResult | undefined;
          const result = await mutateRuntimeRun(storedNormalizedRun, ({ context, testRun, contentRelease, participantRosterEntry, timestamp }) => {
            const mode = resolveParticipantExecutionMode(testRun.executionMode);
            if (!mode.receiveRemoteCommands) throw new FirstSliceError(409, "monitor_run_commands_disabled", `Execution mode '${mode.mode}' does not accept monitor commands.`);
            if (testRun.status === "completed") throw new FirstSliceError(409, "test_run_already_completed", `Test run '${testRunId}' is already completed.`);
            if (commandType !== "debug") projectParticipantRunCommand({ contentRelease, testRun, commandType, targetUnitKey, remainingSeconds, timestamp });
            const participantSession = context.participantSession;
            const commandId = idGenerator();
            const commandInput = {
              tenantId: workspace.tenantId, workspaceId: workspace.workspaceId,
              participantSessionId: participantSession.participantSessionId, testRunId, commandId, commandType, targetUnitKey,
              remainingSeconds, actorId, issuedAt: timestamp, effectsDeferred: true as const,
              ...(debugArguments ? { debugArguments } : {})
            };
            const activityEvents = [buildWorkspaceActivity({
              tenantId: workspace.tenantId, workspaceId: workspace.workspaceId,
              eventType: "monitor_run_command_issued", actorId, subjectType: "test_run", subjectId: testRunId,
              summary: `Monitor command '${commandType}' issued for run '${testRunId}'.`,
              details: {
                commandId, commandType, previousStatus: testRun.status, nextStatus: testRun.status,
                previousLocked: testRun.locked === true, locked: testRun.locked === true, participantSessionId: participantSession.participantSessionId,
                loginKey: participantSession.loginKey, groupKey: participantSession.groupKey, bookletKey: testRun.bookletKey, targetUnitKey, remainingSeconds,
                displayName: participantRosterEntry?.displayName ?? null, effectsDeferred: true,
                ...(debugArguments ? { debugArguments } : {})
              }
            })];
            issued = {
              commandId, commandType, actorId, issuedAt: timestamp, previousStatus: testRun.status,
              previousLocked: testRun.locked === true, testRun, participantSession,
              ...(debugArguments ? { debugArguments } : {})
            };
            return { testRun: commandType === "debug" ? context.testRun : testRun, activityEvents, commandInput };
          }, { reconcileBefore: false, participantAccess: false });
          if (!issued) throw new Error("Monitor intent projection did not produce a receipt.");
          return { ...issued, testRun: result.testRun, participantSession: result.participantSession };
        }
        let issued: MonitorRunCommandResult | undefined;
        const result = await mutateRuntimeRun(storedNormalizedRun, ({ context, testRun, contentRelease, participantRosterEntry, timestamp, reconcileTimers }) => {
          const issuedAt = timestamp;
          const testLogs: ParticipantTestLog[] = [];
          const activityEvents: WorkspaceActivityEvent[] = [];
          const executionMode = resolveParticipantExecutionMode(testRun.executionMode);
          if (!executionMode.receiveRemoteCommands) throw new FirstSliceError(409, "monitor_run_commands_disabled", `Execution mode '${executionMode.mode}' does not accept monitor commands.`);
          if (testRun.status === "completed") {
            throw new FirstSliceError(
              409,
              "test_run_already_completed",
              `Test run '${testRunId}' is already completed.`
            );
          }

          const participantSession = context.participantSession;
          let nextStatus: TestRunStatus = testRun.status;
          if (commandType === "pause") {
            nextStatus = "paused";
          } else if (commandType === "resume" || commandType === "goto") {
            nextStatus = "running";
          } else if (
            commandType === "complete" ||
            commandType === "complete_and_lock"
          ) {
            nextStatus = "completed";
          }
          let adjustedTestletKey: string | null = null;
          let previousTimer: NonNullable<TestRun["testletTimers"]>[string] | null =
            null;
          const transitionedTestRun: TestRun =
            commandType === "complete" || commandType === "complete_and_lock"
              ? {
                ...closeRunningTestletTimers(testRun, issuedAt),
                status: "completed",
                locked: commandType === "complete_and_lock",
                currentUnitKey: null,
                updatedAt: issuedAt,
                completedAt: issuedAt
              }
              : commandType === "lock_test"
                ? normalizeTestRun({
                  ...testRun,
                  locked: true,
                  updatedAt: issuedAt
                })
                : commandType === "unlock_test"
                  ? normalizeTestRun({
                    ...testRun,
                    locked: false,
                    updatedAt: issuedAt
                  })
                  : commandType === "goto" && targetUnitKey
                    ? (() => {
                      const adjusted = applyMonitorGoto({
                        contentRelease,
                        testRun,
                        targetUnitKey,
                        remainingSeconds,
                        timestamp: issuedAt
                      });
                      adjustedTestletKey = adjusted.restoredTestletKey;
                      previousTimer = adjusted.previousTimer;
                      return adjusted.testRun;
                    })()
                    : commandType === "unlock_navigation"
                      ? applyMonitorNavigationUnlock({
                        contentRelease,
                        testRun,
                        timestamp: issuedAt
                      })
                      : commandType === "lock_navigation"
                        ? applyMonitorNavigationLock({
                          testRun,
                          timestamp: issuedAt
                        })
                        : commandType === "set_testlet_time" &&
                          targetUnitKey &&
                          remainingSeconds
                          ? (() => {
                            const adjusted = applyMonitorSetTestletTime({
                              contentRelease,
                              testRun,
                              targetUnitKey,
                              remainingSeconds,
                              timestamp: issuedAt
                            });
                            adjustedTestletKey = adjusted.testletKey;
                            previousTimer = adjusted.previousTimer;
                            return adjusted.testRun;
                          })()
                          : commandType === "resume"
                            ? resumeParticipantControllerRun(contentRelease, testRun, issuedAt).testRun
                            : transitionTestletTimersForRunStatus(
                            testRun,
                            nextStatus as Extract<
                              TestRunStatus,
                              "running" | "paused"
                            >,
                            issuedAt
                          );
          const nextTestRun = normalizeTestRun({
            ...transitionedTestRun,
            pauseSource:
              commandType === "pause"
                ? "monitor"
                : commandType === "resume" ||
                  commandType === "goto" ||
                  commandType === "complete" ||
                  commandType === "complete_and_lock"
                  ? undefined
                  : transitionedTestRun.pauseSource
          });
          const monitorTestLogEntries: ParticipantTestLogEntryInput[] = [];
          if (nextTestRun.status !== testRun.status) {
            monitorTestLogEntries.push({
              key: "CONTROLLER",
              timeStamp: Date.parse(issuedAt),
              content:
                nextTestRun.status === "completed"
                  ? "TERMINATED"
                  : nextTestRun.status.toUpperCase()
            });
          }
          if (nextTestRun.locked !== testRun.locked) {
            monitorTestLogEntries.push({
              key: "CONTROLLER",
              timeStamp: Date.parse(issuedAt),
              content: nextTestRun.locked
                ? "LOCKED"
                : nextTestRun.status.toUpperCase()
            });
          }
          if (nextTestRun.currentUnitKey !== testRun.currentUnitKey) {
            monitorTestLogEntries.push({
              key: "CURRENT_UNIT_ID",
              timeStamp: Date.parse(issuedAt),
              content: nextTestRun.currentUnitKey ?? ""
            });
          }
          if (testletTimerStateChanged(testRun, nextTestRun)) {
            monitorTestLogEntries.unshift(
              buildTestletTimeLeftTestStateEntry(nextTestRun, issuedAt)
            );
          }
          const reopenedClosedTestlet =
            commandType === "goto" &&
            adjustedTestletKey != null &&
            remainingSeconds != null &&
            previousTimer != null &&
            (previousTimer.status === "expired" ||
              previousTimer.status === "cancelled" ||
              getTestletTimerRemainingSeconds(previousTimer, issuedAt) <= 0);
          const originalCommandLogContent = formatOriginalMonitorCommandLogContent({
            commandType,
            targetUnitKey,
            reopenedClosedTestlet,
            remainingSeconds
          });
          if (originalCommandLogContent) {
            monitorTestLogEntries.push({
              key: "command executed",
              timeStamp: Date.parse(issuedAt),
              content: originalCommandLogContent
            });
          }
          if (commandType === "lock_test" || commandType === "complete_and_lock") {
            monitorTestLogEntries.push({
              key: "locked by monitor",
              timeStamp: Date.parse(issuedAt),
              content: actorId ?? ""
            });
          }
          if (executionMode.saveResponses && monitorTestLogEntries.length > 0) {
            testLogs.push(...buildParticipantTestLogs({
              testRun: nextTestRun,
              batches: [{ entries: monitorTestLogEntries }]
            }));
          }
          const effectiveNextTestRun =
            commandType === "complete" || commandType === "complete_and_lock"
              ? nextTestRun
              : reconcileTimers(nextTestRun);
          if (
            reopenedClosedTestlet &&
            adjustedTestletKey &&
            remainingSeconds != null &&
            previousTimer
          ) {
            const restoredTimer =
              effectiveNextTestRun.testletTimers?.[adjustedTestletKey];
            activityEvents.push(buildWorkspaceActivity({
              tenantId: effectiveNextTestRun.tenantId,
              workspaceId: effectiveNextTestRun.workspaceId,
              eventType: "testlet_timer_started",
              actorId,
              subjectType: "test_run",
              subjectId: effectiveNextTestRun.testRunId,
              summary: `Timed block '${adjustedTestletKey}' reopened by monitor for run '${effectiveNextTestRun.testRunId}'.`,
              details: {
                testletKey: adjustedTestletKey,
                durationSeconds: restoredTimer?.durationSeconds ?? remainingSeconds,
                expiresAt: restoredTimer?.expiresAt ?? null,
                currentUnitKey: effectiveNextTestRun.currentUnitKey,
                restoredByMonitor: true
              }
            }));
          }
          const nextParticipantSession = commandType === "complete" || commandType === "complete_and_lock"
            ? projectCompletedParticipantSession({ context, contentRelease, participantRosterEntry, testRun: effectiveNextTestRun }) : participantSession;

          const commandId = idGenerator();
          const commandInput = commandType !== "complete" && commandType !== "complete_and_lock" ? {
            tenantId: workspace.tenantId, workspaceId: workspace.workspaceId,
            participantSessionId: participantSession.participantSessionId, testRunId,
            commandId, commandType, targetUnitKey, remainingSeconds, actorId, issuedAt
          } : undefined;
          activityEvents.push(buildWorkspaceActivity({
            tenantId: workspace.tenantId,
            workspaceId: workspace.workspaceId,
            eventType: "monitor_run_command_issued",
            actorId,
            subjectType: "test_run",
            subjectId: testRunId,
            summary: `Monitor command '${commandType}' issued for run '${testRunId}'.`,
            details: {
              commandId,
              commandType,
              previousStatus: testRun.status,
              nextStatus: effectiveNextTestRun.status,
              previousLocked: testRun.locked === true,
              locked: effectiveNextTestRun.locked === true,
              completedAt: effectiveNextTestRun.completedAt ?? null,
              previousUnitKey: testRun.currentUnitKey,
              targetUnitKey,
              targetTestletKey: adjustedTestletKey,
              previousTimerStatus: previousTimer?.status ?? null,
              previousRemainingSeconds: previousTimer
                ? getTestletTimerRemainingSeconds(previousTimer, issuedAt)
                : null,
              remainingSeconds,
              previousNavigationUnlocked:
                testRun.monitorNavigationUnlocked === true,
              navigationUnlocked:
                effectiveNextTestRun.monitorNavigationUnlocked === true,
              participantSessionId: participantSession.participantSessionId,
              loginKey: participantSession.loginKey,
              groupKey: participantSession.groupKey,
              bookletKey: testRun.bookletKey,
              displayName: participantRosterEntry?.displayName ?? null
            }
          }));

          issued = {
            commandId,
            commandType,
            actorId,
            issuedAt,
            previousStatus: testRun.status,
            previousLocked: testRun.locked === true,
            testRun: effectiveNextTestRun,
            participantSession: nextParticipantSession
          };
          return {
            testRun: effectiveNextTestRun, testLogs, activityEvents,
            ...(["lock_test", "unlock_test"].includes(commandType) ? {originalResultModifiedAt: issuedAt} : {}),
            ...(nextParticipantSession !== participantSession ? { participantSession: nextParticipantSession } : {}),
            ...(commandInput ? { commandInput } : {})
          };
        }, { participantAccess: false });
        if (!issued) throw new Error("Monitor command projection did not produce a receipt.");
        return { ...issued, testRun: result.testRun, participantSession: result.participantSession };
      },
      async issueRunCommands(input) {
        const commands: MonitorRunCommandResult[] = [];
        const failures: Array<{
          testRunId: string;
          statusCode: number;
          error: string;
          message: string;
          details: unknown;
        }> = [];
        for (const testRunId of input.testRunIds) {
          try {
            commands.push(
              await this.issueRunCommand({
                tenantKey: input.tenantKey,
                workspaceKey: input.workspaceKey,
                testRunId,
                commandType: input.commandType,
                debugArguments: input.debugArguments,
                actorId: input.actorId,
                targetUnitKey: input.targetUnitKey,
                remainingSeconds: input.remainingSeconds
              })
            );
          } catch (error) {
            if (!(error instanceof FirstSliceError)) {
              throw error;
            }
            failures.push({
              testRunId,
              statusCode: error.statusCode,
              error: error.errorCode,
              message: error.message,
              details: error.details
            });
          }
        }
        return { commands, failures };
      }
    },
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
