import type {FileVersionChange} from '../workspace-upload-batch.js';
import type {
  OriginalTestcenterOperationalLoginCandidate
} from "@testcenter-rewrite-app/contracts/participant-roster";
import type {
  AdminAuditEvent,
  AdminLoginAttempt,
  AdminRoleAssignment,
  AdminSession,
  AdminUser,
  ApplicationAsset,
  ApplicationSettings,
  AttachmentFile,
  ContentRelease,
  ImportJob,
  ParticipantLoginAttempt,
  ParticipantRosterEntry,
  ParticipantRunCommand,
  ParticipantRunCommandApplicationContext,
  ParticipantRunCommandApplicationInput,
  ParticipantRunCommandApplicationResult,
  ParticipantRunCommandEffect,
  ParticipantRunCommandInput,
  ParticipantRunCommandScope,
  ParticipantSession,
  ParticipantTestLog,
  SourcePackage,
  SystemCheckReport,
  Tenant,
  TestRun,
  Workspace,
  WorkspaceActivityEvent,
  WorkspaceAggregateDeletionCounts,
  WorkspaceReview
} from "@testcenter-rewrite-app/domain";
import type { ContentReleaseActivationCommit } from "../content-release-activation.js";
import type { GroupResultsDeletion, GroupResultsDeletionInput } from "../group-results-deletion.js";
import type { OriginalAttachmentMutation } from "../original-attachment-response.js";
import type { OriginalWorkspaceWriteAuthority } from "../original-workspace-write.js";
import type { ParticipantAccessRepository } from "../participant-access.js";
import type { ParticipantAssignmentRunInitializer } from "../participant-assignment-runs.js";
import type {
  ParticipantControllerActivationInput,
  ParticipantControllerActivationResult
} from "../participant-controller-activation.js";
import type {
  ParticipantPresenceMutation,
  ParticipantPresenceTransition
} from "../participant-presence.js";
import type {
  ParticipantRunMutationContext,
  ParticipantRunMutationEffect,
  ParticipantRunMutationInput,
  ParticipantRunMutationResult
} from "../participant-run-mutation.js";
import type { SourcePackageImportMutation } from "../source-package-import.js";
import type { WorkspaceFilePublicationInput } from "../workspace-file-publication.js";
import type { WorkspaceSnapshotDocuments } from "../workspace-file-snapshot.js";

/** Omit the selection for all runs. An explicit empty array selects no runs. */
export type WorkspaceUnitReader = Pick<FirstSliceRepository, "listOriginalUnitsByWorkspace">;
export type WorkspaceUnitReadOptions = {includeLegacyAttachmentParts: true};

export type FirstSliceRepository = import('../original-system-check.js').OriginalSystemCheckRepository & import('../original-admin-session.js').OriginalAdminSessionRepository & import('../original-monitor-store.js').OriginalMonitorRepository & import('../original-command-queue.js').OriginalCommandRepository & ParticipantAccessRepository & import('../original-session-token.js').OriginalSessionTokenRepository & {
  getApplicationSettings(): Promise<ApplicationSettings | null>;
  saveApplicationSettings(settings: ApplicationSettings): Promise<void>;
  /** Read, validate assets, and commit settings plus audit in one shared write boundary. */
  mutateApplicationSettings(transform: (previous: ApplicationSettings | null, assets?: ReadonlyArray<import('../original-application-asset.js').OriginalApplicationAsset>) => {settings:ApplicationSettings; auditEvent:AdminAuditEvent}, originalAssets?:true): Promise<ApplicationSettings>;
  getOriginalApplicationAssets(context?:import('../original-application-asset.js').OriginalApplicationAssetContext):Promise<{assets:import('../original-application-asset.js').OriginalApplicationAsset[];settings:ApplicationSettings|null;scopedAssignments:Record<string,string>}>;
  getOriginalApplicationAssetByStoredName(storedName:string):Promise<ApplicationAsset|null>;
  listApplicationAssets(): Promise<ApplicationAsset[]>;
  getApplicationAssetById(
    applicationAssetId: string
  ): Promise<ApplicationAsset | null>;
  getApplicationAssetByOriginalName(
    originalName: string
  ): Promise<ApplicationAsset | null>;
  saveApplicationAsset(applicationAsset: ApplicationAsset, replaceByOriginalName?: boolean): Promise<{ applicationAsset: ApplicationAsset; replaced: boolean; originalAsset: import('../original-application-asset.js').OriginalApplicationAsset }>;
  deleteApplicationAsset(applicationAssetId: string): Promise<boolean>;
  mutateApplicationAssetDeletion(input: import("../application-asset-mutation.js").ApplicationAssetDeletionInput): Promise<ApplicationAsset | null>;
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
  /** Changes atomically with the physical catalog, including edits by other processes. */
  getWorkspaceFileVersion?(tenantId: string, workspaceId: string): Promise<string | null>;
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
  mutateSourcePackageImport(mutation: SourcePackageImportMutation, authority?: OriginalWorkspaceWriteAuthority, change?: FileVersionChange): Promise<boolean>;
  reserveSourcePackageAssembly(input: {
    assembledSourcePackage: SourcePackage;
    assemblyActivityEvent: WorkspaceActivityEvent;
    expectedWorkspaceSourcePackageReferenceRevision: string;
    authority?: OriginalWorkspaceWriteAuthority;
    change?: FileVersionChange;
  }): Promise<boolean>;
  publishWorkspaceFiles(input: WorkspaceFilePublicationInput, authority?: OriginalWorkspaceWriteAuthority): Promise<boolean>;
  acquireOriginalWorkspaceFileMutation(input:{authority:OriginalWorkspaceWriteAuthority;id:string}):Promise<boolean>;
  releaseOriginalWorkspaceFileMutation(input:{tenantId:string;workspaceId:string;id:string;now?:()=>string}):Promise<void>;
  reserveWorkspaceFileUpload(input: {
    sourcePackage: SourcePackage;
    createdActivityEvent: WorkspaceActivityEvent;
    expectedWorkspaceSourcePackageReferenceRevision: string;
    authority?: OriginalWorkspaceWriteAuthority;
    change?: FileVersionChange;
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
    workspaceId: string,
    status?: ContentRelease["status"]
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
  resolveOriginalParticipantSession(candidate: ParticipantSession, validate?: (person: Readonly<ParticipantSession>) => void): Promise<import('../original-person-identity.js').OriginalPersonResolution | null>;
  ensureOriginalPersonCredential(input:import('../original-person-number.js').OriginalPersonCredentialInput):Promise<boolean>;
  listOriginalPersonTestIdentities(scope:import('../original-person-tests.js').OriginalPersonTestScope):Promise<import('../original-person-tests.js').OriginalPersonTestIdentity[]>;
  /** Genuine durable native identity; unknown historical people return null. */
  getOriginalPersonNumber(input: import('../original-person-number.js').OriginalPersonNumberScope): Promise<string | null>;
  /** First validated credential login wins; returns null if the workspace was deleted. */
  getOrCreateOriginalParticipantGroup(input: Omit<import("@testcenter-rewrite-app/domain").OriginalParticipantGroup, "lastModifiedAt">): Promise<import("@testcenter-rewrite-app/domain").OriginalParticipantGroup | null>;
  listOriginalParticipantGroupsByWorkspace(tenantId: string, workspaceId: string): Promise<import("@testcenter-rewrite-app/domain").OriginalParticipantGroup[]>;
  /** Updates one native Login association and all its linked persons atomically. */
  bindOriginalLoginGroup(input: import('../original-login-binding.js').OriginalLoginBindingInput): Promise<import('@testcenter-rewrite-app/domain').OriginalLoginBinding | null>;
  listOriginalLoginBindingsByWorkspace(tenantId: string, workspaceId: string, loginKey?: string): Promise<import('@testcenter-rewrite-app/domain').OriginalLoginBinding[]>;
  listParticipantRosterEntriesByWorkspace(
    tenantId: string,
    workspaceId: string,
    loginKey?: string
  ): Promise<ParticipantRosterEntry[]>;
  listOperationalLoginMigrationCandidatesByWorkspace(
    tenantId: string,
    workspaceId: string
  ): Promise<OriginalTestcenterOperationalLoginCandidate[]>;
  replaceOperationalLoginMigrationCandidatesByWorkspace(
    tenantId: string,
    workspaceId: string,
    candidates: OriginalTestcenterOperationalLoginCandidate[],
    nativeLogins?: import('../original-operational-login.js').OriginalOperationalLogin[],
    expectedPhysicalRosterRevision?: string,
    preserveExistingNativeLogins?: boolean,
    authority?: OriginalWorkspaceWriteAuthority
  ): Promise<boolean>;
  /** Private native identities; never serialized as public migration candidates. */
  listOriginalOperationalLoginsByWorkspace(tenantId: string, workspaceId: string): Promise<import('../original-operational-login.js').OriginalOperationalLogin[]>;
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
  listOriginalSessionTestFlags(participantSessionId: string): Promise<import('../original-session.js').OriginalSessionTest[]>;
  /** One committed inventory snapshot; never returns response/timer values or private review text. */
  getOriginalUnit(input: import('../original-unit-record.js').OriginalUnitInput, attachmentTestNumber?: string): Promise<import('@testcenter-rewrite-app/domain').OriginalNativeUnit | null>;
  mutateOriginalUnit(input: import('../original-unit-record.js').OriginalUnitInput, transform: import('../original-unit-record.js').OriginalUnitTransform): Promise<import('@testcenter-rewrite-app/domain').OriginalNativeUnit | null>;
  mutateOriginalAttachment(input: OriginalAttachmentMutation): Promise<void>;
  listOriginalUnitsByWorkspace(tenantId: string, workspaceId: string, testRunIds?: string[], options?: WorkspaceUnitReadOptions): Promise<import("@testcenter-rewrite-app/domain").OriginalNativeUnit[]>;
  listOriginalReviews(scope:import('../original-review-record.js').OriginalReviewScope):Promise<import('../original-review-record.js').OriginalNativeReview[]>;
  mutateOriginalReview(scope:import('../original-review-record.js').OriginalReviewScope,operation:import('../original-review-record.js').OriginalReviewMutation):Promise<import('../original-review-record.js').OriginalNativeReview|null>;
  listOriginalReviewsByPerson(scope:{participantSessionId:string;tenantId:string;workspaceId:string}):Promise<import('../original-review-record.js').OriginalNativeReview[]>;
  getOriginalGroupResultInventory(tenantId: string, workspaceId: string): Promise<import('../original-group-results.js').OriginalGroupResultInventory>;
  getOriginalTestAdministrationInventory(tenantId:string,workspaceId:string):Promise<import('../original-test-administration.js').OriginalTestAdministrationInventory>;
  deleteOriginalSelectedTests(input:import('../original-test-deletion.js').OriginalTestDeletionInput):Promise<import('../original-test-deletion.js').OriginalTestDeletionResult|null>;
  /** Commit canonical group Run results and their audit record together. */
  deleteGroupResultsAggregate(input: GroupResultsDeletionInput): Promise<GroupResultsDeletion | null>;
  /** Atomically delete native group snapshots, current session descendants and capabilities. */
  deleteOriginalGroupResults(input: import('../original-group-deletion.js').OriginalGroupDeletionInput): Promise<import('../original-group-deletion.js').OriginalGroupDeletionResult | null>;
  listTestRunsByParticipantSessionId(
    participantSessionId: string
  ): Promise<TestRun[]>;
  getOpenTestRunByParticipantSessionId(
    participantSessionId: string
  ): Promise<TestRun | null>;
  listTestRunsByWorkspace(tenantId: string, workspaceId: string): Promise<TestRun[]>;
  /** Allocate/reuse an Original decimal Test number inside the current parent's write boundary. */
  getOrCreateOriginalWorkspaceNumber(input: import('../original-workspace-number.js').OriginalWorkspaceNumberScope): Promise<string>;
  getOriginalWorkspaceReportSnapshot(input:import('../original-workspace-reports.js').OriginalReportRequest):Promise<import('../original-workspace-reports.js').OriginalWorkspaceReportSnapshot>;
  findOriginalWorkspaceAdministrationScope(workspaceNumber:string):Promise<import('../original-workspace-administration.js').OriginalWorkspaceAdministrationScope|null>;
  matchesOriginalWorkspaceNumber(input: import('../original-workspace-number.js').OriginalWorkspaceNumberScope & {workspaceNumber:string}): Promise<boolean>;
  findOriginalTestNumber(input: {testNumber:string;tenantId:string;workspaceId:string;participantSessionId:string}): Promise<import('../original-test-number.js').OriginalTestNumberRecord|null>;
  /** Append native Test logs under current metadata ownership, without rewriting its Run. */
  appendOriginalTestLogs(input: import('../original-test-log.js').OriginalTestLogInput, logs: ParticipantTestLog[]): Promise<void>;
  lockOriginalTest(input: import('../original-test-number.js').OriginalTestNumberRecord, timestamp: string): Promise<void>;
  getOrCreateOriginalTestNumber(input: import('../original-test-number.js').OriginalTestNumberInput): Promise<string>;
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
  getOrCreateOriginalPersonTest(candidate:TestRun, consumeExistingSequence?:boolean):Promise<import('../original-person-tests.js').OriginalPersonTestReservation>;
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
