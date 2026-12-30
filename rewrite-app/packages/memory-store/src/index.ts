import {commitOriginalStudyMonitorRegistration} from '@testcenter-rewrite-app/application';
import {readOriginalStudyMonitorCollections,retainOriginalStudyMonitorMembership,originalStudyMonitorCollectionFiles,recordOriginalStudyMonitorLegacyDeletion} from '@testcenter-rewrite-app/application';
import {readOriginalPhysicalTesttakers} from '@testcenter-rewrite-app/application';
import {originalAttachmentHistoryProjector} from '@testcenter-rewrite-app/application';
import {refreshOriginalWorkspaceContentCollection,readOriginalSystemCheckModeCollection,readOriginalSystemCheckDirectoryCollection,projectOriginalWorkspaceFile,type OriginalWorkspaceContentType} from '@testcenter-rewrite-app/application';
import {deleteOriginalSystemCheckReportEventsFromCollections,transactOriginalSystemCheckCollections} from '@testcenter-rewrite-app/application';
import {originalApplicationAssetScope} from '@testcenter-rewrite-app/application';
import {prepareOriginalApplicationAssets,type OriginalApplicationAssetIdentity} from '@testcenter-rewrite-app/application';
import {deleteWorkspaceCollections,workspaceDeletionScopeExists} from '@testcenter-rewrite-app/application';
import {guardOriginalWorkspaceWriteCollections,originalWorkspaceFileMutationActive,originalWorkspaceFileMutationLifetimeMs,
  type OriginalWorkspaceFileMutation} from '@testcenter-rewrite-app/application';
import {readOriginalWorkspaceReportCollections} from '@testcenter-rewrite-app/application';
import {readOriginalWorkspaceAdministrationCollection} from '@testcenter-rewrite-app/application';
import {prepareOriginalTestDeletionInput,deleteOriginalSelectedTestsFromCollections} from '@testcenter-rewrite-app/application';
import {readOriginalTestAdministrationCollections} from '@testcenter-rewrite-app/application';
import {readOriginalReviewCollection,mutateOriginalReviewCollection,readOriginalReviewPersonCollection,validateOriginalReviewCollections,synchronizeOriginalReviewCollection,deleteOriginalReviewCollection,type OriginalNativeReview} from '@testcenter-rewrite-app/application';
import {changeOriginalMonitorLockCollection} from '@testcenter-rewrite-app/application';
import {originalPersonCredentialMatches,projectOriginalPersonTestIdentity,prepareOriginalPersonTestCreation} from '@testcenter-rewrite-app/application';
import {readOriginalMonitorCollections} from '@testcenter-rewrite-app/application';
import {prepareOriginalPersonNumber,selectOriginalPersonNumber,type OriginalPersonNumberRecord} from '@testcenter-rewrite-app/application';
import {nextOriginalCommandNumber,findOriginalCommandTargetCollection,appendOriginalCommandCollection,listOriginalCommandsCollection,acknowledgeOriginalCommandCollection,touchOriginalCommandPollingCollection} from '@testcenter-rewrite-app/application';
import type {OriginalCommandDelivery} from '@testcenter-rewrite-app/application';
import {prepareOriginalOperationalLogins,projectOriginalOperationalModes} from '@testcenter-rewrite-app/application';
import {lockOriginalTestCollection,appendOriginalTestLogCollection} from '@testcenter-rewrite-app/application';
import type {OriginalNativeUnit} from '@testcenter-rewrite-app/domain';
import {readOriginalUnitAttachmentCollection,mutateOriginalUnitCollection,mutateOriginalAttachmentCollection,invalidateOriginalUnitCollection} from '@testcenter-rewrite-app/application';
import {preserveOriginalTestState} from '@testcenter-rewrite-app/application';
import {assertOriginalAdminNameAvailable,prepareOriginalAdminNumber,mutateOriginalAdminCollections,type OriginalAdminNumber} from '@testcenter-rewrite-app/application';
import {prepareOriginalWorkspaceNumber,selectOwnedOriginalTestNumber,type OriginalWorkspaceNumberRecord} from '@testcenter-rewrite-app/application';
import {prepareOriginalTestNumber, assertOriginalTestCreationCandidate, type OriginalTestNumberRecord} from '@testcenter-rewrite-app/application';
import {guardResultArtifactCollections, activityResultParent, attachmentResultParent} from '@testcenter-rewrite-app/application';
import {prepareOriginalGroupDeletionInput, deleteOriginalGroupsFromCollections} from '@testcenter-rewrite-app/application';
import {deleteGroupResultsFromCollections, readOriginalGroupResultCollections} from '@testcenter-rewrite-app/application';
import {projectOriginalSessionTest} from '@testcenter-rewrite-app/application';
import {
  originalParticipantGroupKeysEqual,
  prepareOriginalParticipantGroup,
  prepareOriginalLoginBinding,
  prepareOriginalSessionToken,
  selectOriginalSessionToken,
  originalSessionTokenKey,
  hashOriginalSessionToken,
  type OriginalSessionToken,
  prepareOriginalParticipantSession,
  resolveOriginalPerson,
  assertOriginalPersonUnique,
  projectOriginalPersonRuns,
  projectOriginalLoginMode,
  withOriginalTestRunMode,
  projectOriginalPersonSessions,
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
  matchesParticipantRunCommandScope,
  type ParticipantPresence,
  isOriginalDependencyChoiceRelease, prepareSourcePackageImportMutation, reclaimOriginalFileImportReservations,
  sourcePackageImportActivityIds,
  type FirstSliceRepository,
  type ParticipantAccessCredential
} from "@testcenter-rewrite-app/application";
import { selectLatestParticipantTestStateLogs } from "@testcenter-rewrite-app/domain";
import type {
  AdminLoginAttempt,
  AdminAuditEvent,
  AdminRoleAssignment,
  AdminSession,
  AdminUser,
  ApplicationSettings,
  ApplicationAsset,
  AttachmentFile,
  ContentRelease,
  ImportJob,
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
  Tenant,
  TestRun,
  WorkspaceActivityEvent,
  WorkspaceReview,
  Workspace
} from "@testcenter-rewrite-app/domain";

type InMemoryFirstSliceState = {
  applicationSettings: ApplicationSettings | null;
  originalApplicationAssets: Map<string,OriginalApplicationAssetIdentity>;
  originalApplicationAssetCounter:number;
  applicationAssets: Map<string, ApplicationAsset>;
  attachmentFiles: Map<string, AttachmentFile>;
  adminUsers: Map<string, AdminUser>;
  adminUsersByUsername: Map<string, AdminUser>;
  adminLoginAttempts: Map<string, AdminLoginAttempt>;
  proofOfWorkChallenges: Map<
    string,
    { consumedAt: string; expiresAt: string }
  >;
  adminRoleAssignments: Map<string, AdminRoleAssignment>;
  adminAuditEvents: Map<string, AdminAuditEvent>;
  adminSessionsByToken: Map<string, AdminSession>;
  tenants: Map<string, Tenant>;
  workspacesByScope: Map<string, Workspace>;
  workspacesByKey: Map<string, Workspace>;
  workspaceActivityEvents: Map<string, WorkspaceActivityEvent>;
  workspaceReviews: Map<string, WorkspaceReview>;
  sourcePackages: Map<string, SourcePackage>;
  importJobs: Map<string, ImportJob>;
  contentReleases: Map<string, ContentRelease>;
  originalParticipantGroups: Map<string, OriginalParticipantGroup>;
  originalLoginBindings: Map<string, OriginalLoginBinding>;
  originalSessionTokens: Map<string, OriginalSessionToken>;
  participantSessions: Map<string, ParticipantSession>;
  participantAccessCredentials: Map<string, ParticipantAccessCredential>;
  participantRosterEntries: Map<string, ParticipantRosterEntry>;
  operationalLoginMigrationCandidates: Map<
    string,
    OperationalLoginMigrationCandidate[]
  >;
  originalOperationalLogins: Map<string, import('@testcenter-rewrite-app/application').OriginalOperationalLogin[]>;
  participantRosterPasswordHashes: Map<string, string>;
  participantLoginAttempts: Map<string, ParticipantLoginAttempt>;
  testRuns: Map<string, TestRun>;
  originalNativeUnits: Map<string,OriginalNativeUnit>;
  originalNativeReviews:Map<string,OriginalNativeReview>;
  originalUnitReviewCounter:string;originalTestReviewCounter:string;
  originalTestNumbers: Map<string, OriginalTestNumberRecord>;
  originalTestNumberCounter: string;
  originalPersonNumbers: Map<string, OriginalPersonNumberRecord>;
  originalPersonNumberCounter: string;
  originalTestRunsByNumber: Map<string,string>;
  originalWorkspaceNumbers: Map<string,OriginalWorkspaceNumberRecord>;
  originalWorkspaceNumberCounter: string;
  originalWorkspaceContentTypes: Map<string,OriginalWorkspaceContentType>;
  originalWorkspaceFileMutations: Map<string,OriginalWorkspaceFileMutation>;
  originalAdminNumbers: Map<string,OriginalAdminNumber>;
  originalAdminNumberCounter: string;
  originalNativeCommands: Map<string,OriginalCommandDelivery>;
  originalNativeCommandCounter: string;
  participantRunCommands: Map<string, ParticipantRunCommand>;
  participantProgressDeliveries: Map<string, ParticipantProgressDelivery>;
  participantTestLogs: Map<string, ParticipantTestLog>;
  participantPresence: Map<string, ParticipantPresence>;
};

const createInitialState = (): InMemoryFirstSliceState => ({
  applicationSettings: null,
  originalApplicationAssets: new Map(),
  originalApplicationAssetCounter:0,
  applicationAssets: new Map(),
  attachmentFiles: new Map(),
  adminUsers: new Map(),
  adminUsersByUsername: new Map(),
  adminLoginAttempts: new Map(),
  proofOfWorkChallenges: new Map(),
  adminRoleAssignments: new Map(),
  adminAuditEvents: new Map(),
  adminSessionsByToken: new Map(),
  tenants: new Map(),
  workspacesByScope: new Map(),
  workspacesByKey: new Map(),
  workspaceActivityEvents: new Map(),
  workspaceReviews: new Map(),
  sourcePackages: new Map(),
  importJobs: new Map(),
  contentReleases: new Map(),
  originalParticipantGroups: new Map(),
  originalLoginBindings: new Map(),
  originalSessionTokens: new Map(),
  participantSessions: new Map(),
  participantAccessCredentials: new Map(),
  participantRosterEntries: new Map(),
  operationalLoginMigrationCandidates: new Map(),
  originalOperationalLogins: new Map(),
  participantRosterPasswordHashes: new Map(),
  participantLoginAttempts: new Map(),
  testRuns: new Map(),
  originalNativeUnits: new Map(),
  originalNativeReviews:new Map(),
  originalUnitReviewCounter:"0",originalTestReviewCounter:"0",
  originalTestNumbers: new Map(),
  originalTestNumberCounter: "0",
  originalPersonNumbers: new Map(),
  originalPersonNumberCounter: "0",
  originalTestRunsByNumber: new Map(),
  originalAdminNumbers: new Map(),
  originalAdminNumberCounter: '0',
  originalWorkspaceNumbers: new Map(),
  originalWorkspaceContentTypes: new Map(),
  originalWorkspaceFileMutations: new Map(),
  originalWorkspaceNumberCounter: "0",
  originalNativeCommands: new Map(),
  originalNativeCommandCounter: '0',
  participantRunCommands: new Map(),
  participantProgressDeliveries: new Map(),
  participantTestLogs: new Map(),
  participantPresence: new Map()
});

const workspaceScopeKey = (tenantKey: string, workspaceKey: string): string =>
  `${tenantKey}::${workspaceKey}`;

const participantRosterPasswordKey = (
  tenantId: string,
  workspaceId: string,
  loginKey: string
): string => `${tenantId}::${workspaceId}::${loginKey}`;

const participantLoginAttemptKey = participantRosterPasswordKey;

export const createInMemoryFirstSliceRepository = (): FirstSliceRepository => {
  const state = createInitialState();

  const reserveSourcePackageWithActivity = async (input: Parameters<FirstSliceRepository['reserveSourcePackageAssembly']>[0],
    requiredEventType: 'source_package_assembled' | 'source_package_created',
    authority?: Parameters<FirstSliceRepository['reserveWorkspaceFileUpload']>[0]['authority']): Promise<boolean> => {
    const { assembledSourcePackage, assemblyActivityEvent } = input;
    guardOriginalWorkspaceWriteCollections(state, state.adminSessionsByToken, {...assembledSourcePackage, authority});
    const sourcePackages = Array.from(state.sourcePackages.values()).filter(
      candidate =>
        candidate.tenantId === assembledSourcePackage.tenantId &&
        candidate.workspaceId === assembledSourcePackage.workspaceId
    );
    const activityEvents = Array.from(
      state.workspaceActivityEvents.values()
    ).filter(
      activityEvent =>
        activityEvent.tenantId === assembledSourcePackage.tenantId &&
        activityEvent.workspaceId === assembledSourcePackage.workspaceId
    );
    if (
      assemblyActivityEvent.tenantId !== assembledSourcePackage.tenantId ||
      assemblyActivityEvent.workspaceId !==
        assembledSourcePackage.workspaceId ||
      assemblyActivityEvent.eventType !== requiredEventType ||
      assemblyActivityEvent.subjectId !==
        assembledSourcePackage.sourcePackageId ||
      state.sourcePackages.has(assembledSourcePackage.sourcePackageId) ||
      state.workspaceActivityEvents.has(assemblyActivityEvent.activityEventId) ||
      createWorkspaceSourcePackageReferenceRevision({
        sourcePackages,
        activityEvents
      }) !== input.expectedWorkspaceSourcePackageReferenceRevision
    ) {
      return false;
    }
    state.sourcePackages.set(
      assembledSourcePackage.sourcePackageId,
      assembledSourcePackage
    );
    state.workspaceActivityEvents.set(
      assemblyActivityEvent.activityEventId,
      assemblyActivityEvent
    );
    refreshOriginalWorkspaceContentCollection(state,assembledSourcePackage,projectOriginalWorkspaceFile);
      return true;
  };

  function getOrCreateOriginalSessionToken(state: ReturnType<typeof createInitialState>, input: Parameters<FirstSliceRepository['getOrCreateOriginalSessionToken']>[0]) {
    const candidate = prepareOriginalSessionToken(input);
    if (!Array.from(state.workspacesByScope.values()).some(workspace => workspace.tenantId === candidate.tenantId && workspace.workspaceId === candidate.workspaceId)) return null;
    const subjects = candidate.kind === 'login' ? Array.from(state.originalLoginBindings.values()) : Array.from(state.originalParticipantGroups.values());
    if (!subjects.some(subject => subject.tenantId === candidate.tenantId && subject.workspaceId === candidate.workspaceId &&
      ('loginKey' in subject ? subject.loginKey : subject.groupKey) === candidate.subjectKey)) return null;
    const selected = selectOriginalSessionToken(candidate, Array.from(state.originalSessionTokens.values()));
    state.originalSessionTokens.set(originalSessionTokenKey(selected), selected);
    return structuredClone(selected);
  }

  function getOrCreateOriginalParticipantGroup(state: ReturnType<typeof createInitialState>, input: Parameters<FirstSliceRepository['getOrCreateOriginalParticipantGroup']>[0]) {
    const candidate = prepareOriginalParticipantGroup(input);
    if (!Array.from(state.workspacesByScope.values()).some(workspace => workspace.tenantId === candidate.tenantId && workspace.workspaceId === candidate.workspaceId)) return null;
    const existing = Array.from(state.originalParticipantGroups.values()).find(group => group.tenantId === candidate.tenantId && group.workspaceId === candidate.workspaceId && originalParticipantGroupKeysEqual(group.groupKey, candidate.groupKey));
    if (existing) return structuredClone(existing);
    state.originalParticipantGroups.set(JSON.stringify([candidate.tenantId, candidate.workspaceId, candidate.groupKey]), candidate);
    return structuredClone(candidate);
  }

  function bindOriginalLoginGroup(state: ReturnType<typeof createInitialState>, input: Parameters<FirstSliceRepository['bindOriginalLoginGroup']>[0]) {
    const validated = prepareOriginalLoginBinding(input);
    if (!Array.from(state.workspacesByScope.values()).some(workspace => workspace.tenantId === input.tenantId && workspace.workspaceId === input.workspaceId) ||
        !Array.from(state.originalParticipantGroups.values()).some(group => group.tenantId === input.tenantId && group.workspaceId === input.workspaceId && group.groupKey === input.groupSnapshotKey)) return null;
    const previous = state.originalLoginBindings.get(JSON.stringify([input.tenantId, input.workspaceId, validated.loginKey]));
    const binding = prepareOriginalLoginBinding(input, previous);
    state.originalLoginBindings.set(JSON.stringify([binding.tenantId, binding.workspaceId, binding.loginKey]), binding);
    for (const [id, session] of state.participantSessions) if (session.tenantId === binding.tenantId && session.workspaceId === binding.workspaceId && session.originalLoginKey === binding.loginKey) {
      state.participantSessions.set(id, {...session, groupKey: binding.groupKey});
    }
    return structuredClone(binding);
  }

  function ensureOriginalPersonCredential(state: ReturnType<typeof createInitialState>, input: Parameters<FirstSliceRepository['ensureOriginalPersonCredential']>[0]) {
    if(!originalPersonCredentialMatches(input,state.participantSessions.get(input.participantSessionId)))return false;
    if(!state.participantAccessCredentials.get(input.participantSessionId)?.tokenHash)state.participantAccessCredentials.set(input.participantSessionId,{participantSessionId:input.participantSessionId,tokenHash:input.tokenHash,updatedAt:input.updatedAt});
    return true;
  }

  function resolveOriginalParticipantSession(state: ReturnType<typeof createInitialState>, candidate: Parameters<FirstSliceRepository['resolveOriginalParticipantSession']>[0], validate?: Parameters<FirstSliceRepository['resolveOriginalParticipantSession']>[1]) {
    if(!Array.from(state.workspacesByScope.values()).some(workspace=>workspace.tenantId===candidate.tenantId && workspace.workspaceId===candidate.workspaceId))return null;
    const binding=Array.from(state.originalLoginBindings.values()).find(binding=>binding.tenantId===candidate.tenantId && binding.workspaceId===candidate.workspaceId && binding.loginKey===candidate.originalLoginKey);
    const storedPeople=Array.from(state.participantSessions.values()),result=resolveOriginalPerson(candidate,binding,storedPeople,validate);
    const people=projectOriginalPersonSessions(result.participantSession,storedPeople),runs=projectOriginalPersonRuns(result.participantSession,Array.from(state.testRuns.values()),people);
    const numbered=result.created?prepareOriginalPersonNumber(result.participantSession,state.originalPersonNumberCounter):undefined;
    if(numbered){state.originalPersonNumbers.set(result.participantSession.participantSessionId,numbered.record);state.originalPersonNumberCounter=numbered.counter;}
    for(const person of people)state.participantSessions.set(person.participantSessionId,person);
    for(const run of runs)state.testRuns.set(run.testRunId,run);
    return structuredClone(result);
  }

  function getOrCreateOriginalPersonTest(state: ReturnType<typeof createInitialState>, candidate: Parameters<FirstSliceRepository['getOrCreateOriginalPersonTest']>[0], consumeExistingSequence?: Parameters<FirstSliceRepository['getOrCreateOriginalPersonTest']>[1]) {
    consumeExistingSequence ??= true;
    const parent=state.participantSessions.get(candidate.participantSessionId)??null;
    const prepared=prepareOriginalPersonTestCreation(candidate,parent,Array.from(state.testRuns.values()).map(projectOriginalPersonTestIdentity),state.contentReleases.get(candidate.contentReleaseId));
    const numbered=prepareOriginalTestNumber({...prepared.testRun,consumeSequence:prepared.created || consumeExistingSequence},prepared.testRun,prepared.participantSession??parent,state.originalTestNumbers.get(prepared.testRun.testRunId),state.originalTestNumberCounter);
    if(prepared.fresh)state.testRuns.set(prepared.fresh.testRunId,prepared.fresh);
    if(prepared.participantSession)state.participantSessions.set(prepared.participantSession.participantSessionId,prepared.participantSession);
    if(numbered.changed){state.originalTestNumbers.set(prepared.testRun.testRunId,numbered.record);state.originalTestRunsByNumber.set(numbered.record.testNumber,prepared.testRun.testRunId);state.originalTestNumberCounter=numbered.counter;}
    return{testRun:prepared.testRun,created:prepared.created,originalTestNumber:numbered.record.testNumber};
  }

  const applyWorkspacePublication = (state:InMemoryFirstSliceState,input:WorkspaceFilePublicationInput,root?:SourcePackage,pending:WorkspaceActivityEvent[]=[]):boolean => {
    const source=input.sourcePackage,job=input.importJob,release=input.contentRelease;
    const scoped=(value:{tenantId:string;workspaceId:string})=>value.tenantId===source.tenantId && value.workspaceId===source.workspaceId;
    const superseded=prepareWorkspaceFilePublication(input,{
      workspaceExists:Array.from(state.workspacesByScope.values()).some(scoped),
      identitiesAvailable:!state.sourcePackages.has(source.sourcePackageId) && !state.importJobs.has(job.importJobId) &&
        (!release || !state.contentReleases.has(release.contentReleaseId)) &&
        input.activityEvents.every(event=>!state.workspaceActivityEvents.has(event.activityEventId)),
      sourcePackages:[...state.sourcePackages.values()].filter(scoped).map(file=>file.sourcePackageId===root?.sourcePackageId?root:file),
      activityEvents:Array.from(state.workspaceActivityEvents.values()).filter(scoped).concat(pending),
      contentReleases:Array.from(state.contentReleases.values()).filter(scoped)
    });
    if(!superseded)return false;
    state.sourcePackages.set(source.sourcePackageId,structuredClone(source));
    state.importJobs.set(job.importJobId,structuredClone(job));
    for(const value of superseded)state.contentReleases.set(value.contentReleaseId,structuredClone(value));
    if(release)state.contentReleases.set(release.contentReleaseId,structuredClone(release));
    for(const event of input.activityEvents)state.workspaceActivityEvents.set(event.activityEventId,structuredClone(event));
    return true;
  };

  return {
    async getApplicationSettings() {
      return state.applicationSettings;
    },
    async saveApplicationSettings(settings) {
      validateApplicationAssetReferences(settings.assetAssignments,Array.from(state.applicationAssets.values()));
      state.applicationSettings = { ...settings };
    },
    async mutateApplicationSettings(transform, originalAssets) {
      {
        const native=originalAssets?prepareOriginalApplicationAssets(Array.from(state.applicationAssets.values()),Array.from(state.originalApplicationAssets.values()),state.originalApplicationAssetCounter):undefined;
        const effect=transform(structuredClone(state.applicationSettings),native?.catalog);
        validateApplicationAssetReferences(effect.settings.assetAssignments,Array.from(state.applicationAssets.values()));
        const settings=structuredClone(effect.settings),audit=structuredClone(effect.auditEvent);
        if(state.adminAuditEvents.has(audit.adminAuditEventId))throw Error("Duplicate application settings audit event.");
        if(native){state.originalApplicationAssets=new Map(native.identities.map(row=>[row.applicationAssetId,row]));state.originalApplicationAssetCounter=native.counter;}
        state.applicationSettings=settings;state.adminAuditEvents.set(audit.adminAuditEventId,audit);
        return structuredClone(effect.settings);
      }
    },
    async listApplicationAssets() {
      return Array.from(state.applicationAssets.values());
    },
    async getApplicationAssetById(applicationAssetId) {
      return state.applicationAssets.get(applicationAssetId) ?? null;
    },
    async getApplicationAssetByOriginalName(originalName) {
      return (
        Array.from(state.applicationAssets.values()).find(
          asset => asset.originalName === originalName
        ) ?? null
      );
    },
    async getOriginalApplicationAssets(context) {
      const prepared=prepareOriginalApplicationAssets(Array.from(state.applicationAssets.values()),Array.from(state.originalApplicationAssets.values()),state.originalApplicationAssetCounter);
      state.originalApplicationAssets=new Map(prepared.identities.map(row=>[row.applicationAssetId,row]));state.originalApplicationAssetCounter=prepared.counter;
      return structuredClone({assets:prepared.catalog,settings:state.applicationSettings,scopedAssignments:originalApplicationAssetScope(context,context?Array.from(state.participantRosterEntries.values()).find(row=>row.tenantId===context.tenantId&&row.workspaceId===context.workspaceId&&row.loginKey===context.loginKey):null,context?state.operationalLoginMigrationCandidates.get(context.tenantId+'::'+context.workspaceId):[],context?state.originalOperationalLogins.get(context.tenantId+'::'+context.workspaceId):[])});
    },
    async getOriginalApplicationAssetByStoredName(storedName){
      const identity=Array.from(state.originalApplicationAssets.values()).find(row=>row.storedName===storedName);
      return identity?structuredClone(state.applicationAssets.get(identity.applicationAssetId)??null):null;
    },
    async saveApplicationAsset(applicationAsset, replaceByOriginalName=false) {
      const existing=replaceByOriginalName?Array.from(state.applicationAssets.values()).find(asset=>asset.originalName===applicationAsset.originalName):null;
      if(existing)applicationAsset={...applicationAsset,applicationAssetId:existing.applicationAssetId,createdAt:existing.createdAt};
      const original=prepareOriginalApplicationAssets([...Array.from(state.applicationAssets.values()).filter(row=>row.applicationAssetId!==applicationAsset.applicationAssetId),applicationAsset],Array.from(state.originalApplicationAssets.values()),state.originalApplicationAssetCounter,applicationAsset.applicationAssetId);
      state.originalApplicationAssets=new Map(original.identities.map(row=>[row.applicationAssetId,row]));state.originalApplicationAssetCounter=original.counter;

      state.applicationAssets.set(
        applicationAsset.applicationAssetId,
        applicationAsset
      );
      return { applicationAsset, replaced: Boolean(existing), originalAsset: original.catalog.find(row=>row.applicationAssetId===applicationAsset.applicationAssetId)! };
    },
    async mutateApplicationAssetDeletion(input) {
      const scopes=Array.from(state.workspacesByScope.values()).map(workspace=>({...workspace,
        tenantKey:Array.from(state.tenants.values()).find(tenant=>tenant.tenantId===workspace.tenantId)?.tenantKey??workspace.tenantId}));
      const effect=prepareApplicationAssetDeletion(input,{
        asset:state.applicationAssets.get(input.applicationAssetId)??null,settings:state.applicationSettings,
        roster:Array.from(state.participantRosterEntries.values()).map(row=>({...row,assetAssignments:row.assetAssignments??{}})),
        operational:Array.from(state.operationalLoginMigrationCandidates.entries()).map(([key,candidates])=>{
          const scope=scopes.find(scope=>scope.tenantId+"::"+scope.workspaceId===key);
          if(scope)return {...scope,candidates};
          const parts=key.split("::");if(parts.length!==2)throw Error("Invalid stored operational asset scope.");
          return {tenantId:parts[0]!,workspaceId:parts[1]!,candidates};
        }),scopes
      });
      if(!effect)return null;
      if(effect.settings)state.applicationSettings=effect.settings;
      for(const row of effect.roster){const previous=state.participantRosterEntries.get(row.participantRosterEntryId)!;
        state.participantRosterEntries.set(row.participantRosterEntryId,{...previous,assetAssignments:row.assetAssignments,...(row.originalAssetAssignmentLayers?{originalAssetAssignmentLayers:row.originalAssetAssignmentLayers}:{})});}
      for(const group of effect.operational)state.operationalLoginMigrationCandidates.set(group.tenantId+"::"+group.workspaceId,group.candidates);
      state.applicationAssets.delete(effect.asset.applicationAssetId);state.originalApplicationAssets.delete(effect.asset.applicationAssetId);
      state.adminAuditEvents.set(effect.auditEvent.adminAuditEventId,effect.auditEvent);
      return effect.asset;
    },
    async deleteApplicationAsset(applicationAssetId) {
      const removed=state.applicationAssets.delete(applicationAssetId);if(removed)state.originalApplicationAssets.delete(applicationAssetId);return removed;
    },
    async listAttachmentFilesByWorkspace(tenantId, workspaceId) {
      return Array.from(state.attachmentFiles.values()).filter(
        attachmentFile =>
          attachmentFile.tenantId === tenantId &&
          attachmentFile.workspaceId === workspaceId
      );
    },
    async getAttachmentFileById(attachmentFileId) {
      return state.attachmentFiles.get(attachmentFileId) ?? null;
    },
    async saveAttachmentFile(attachmentFile) {
      guardResultArtifactCollections(state, attachmentResultParent(attachmentFile));
      state.attachmentFiles.set(attachmentFile.attachmentFileId, attachmentFile);
    },
    async deleteAttachmentFile(attachmentFileId) {
      return state.attachmentFiles.delete(attachmentFileId);
    },
    async mutateOriginalAdminSession(selector,transform) {
      const effect=mutateOriginalAdminCollections(state,state.adminSessionsByToken,'token',selector,transform,targets=>{
        const scopes=targets.map(({tenant:t,workspace:w})=>({tenantKey:t.tenantKey,workspaceKey:w.workspaceKey,tenantId:t.tenantId,workspaceId:w.workspaceId}));
        if(scopes.some(scope=>!workspaceDeletionScopeExists(state,scope)))throw Error('Native workspace deletion index changed.');
        return()=>{for(const scope of scopes)deleteWorkspaceCollections(state,scope);};
      });
      for(const user of [effect.user,effect.targetUser,effect.createdUser])if(user)state.adminUsersByUsername.set(user.username,user);
      return effect;
    },
    async listAdminUsers() {
      return Array.from(state.adminUsers.values());
    },
    async getAdminUserById(adminUserId) {
      return state.adminUsers.get(adminUserId) ?? null;
    },
    async getAdminUserByUsername(username) {
      return state.adminUsersByUsername.get(username) ?? null;
    },
    async getAdminLoginAttempt(username) {
      return state.adminLoginAttempts.get(username) ?? null;
    },
    async recordAdminLoginFailure(input) {
      const current = state.adminLoginAttempts.get(input.username);
      const next: AdminLoginAttempt = {
        username: input.username,
        failedAttempts:
          !current || current.expiresAt <= input.attemptedAt
            ? 1
            : current.failedAttempts + 1,
        expiresAt: input.expiresAt,
        updatedAt: input.attemptedAt
      };
      state.adminLoginAttempts.set(input.username, next);
      return next;
    },
    async consumeProofOfWorkChallenge(input) {
      for (const [challengeId, challenge] of state.proofOfWorkChallenges) {
        if (challenge.expiresAt <= input.consumedAt) {
          state.proofOfWorkChallenges.delete(challengeId);
        }
      }
      if (state.proofOfWorkChallenges.has(input.challengeId)) {
        return false;
      }
      state.proofOfWorkChallenges.set(input.challengeId, {
        consumedAt: input.consumedAt,
        expiresAt: input.expiresAt
      });
      return true;
    },
    async saveAdminUser(adminUser) {
      const previous=state.adminUsers.get(adminUser.adminUserId);
      assertOriginalAdminNameAvailable(adminUser,previous??null,Array.from(state.adminUsers.values()));
      const identity=prepareOriginalAdminNumber(adminUser,state.originalAdminNumbers.get(adminUser.adminUserId)??null,state.originalAdminNumberCounter);
      state.originalAdminNumbers.set(adminUser.adminUserId,identity.number);state.originalAdminNumberCounter=identity.counter;
      if(previous&&previous.username!==adminUser.username)state.adminUsersByUsername.delete(previous.username);
      state.adminUsers.set(adminUser.adminUserId, adminUser);
      state.adminUsersByUsername.set(adminUser.username, adminUser);
    },
    async deleteAdminUser(adminUserId) {
      const adminUser = state.adminUsers.get(adminUserId);
      state.originalAdminNumbers.delete(adminUserId);
      if (adminUser) {
        state.adminUsers.delete(adminUserId);
        state.adminUsersByUsername.delete(adminUser.username);
      }
      let deletedRoleAssignmentCount = 0;
      for (const [roleAssignmentId, roleAssignment] of
        state.adminRoleAssignments.entries()) {
        if (roleAssignment.adminUserId === adminUserId) {
          state.adminRoleAssignments.delete(roleAssignmentId);
          deletedRoleAssignmentCount += 1;
        }
      }
      let deletedSessionCount = 0;
      for (const [token, adminSession] of state.adminSessionsByToken.entries()) {
        if (adminSession.adminUserId === adminUserId) {
          state.adminSessionsByToken.delete(token);
          deletedSessionCount += 1;
        }
      }
      return { deletedRoleAssignmentCount, deletedSessionCount };
    },
    async listAdminRoleAssignmentsByUserId(adminUserId) {
      return Array.from(state.adminRoleAssignments.values()).filter(
        roleAssignment => roleAssignment.adminUserId === adminUserId
      );
    },
    async saveAdminRoleAssignment(roleAssignment) {
      state.adminRoleAssignments.set(roleAssignment.roleAssignmentId, roleAssignment);
    },
    async deleteAdminRoleAssignment(roleAssignmentId) {
      state.adminRoleAssignments.delete(roleAssignmentId);
    },
    async listAdminAuditEvents() {
      return Array.from(state.adminAuditEvents.values());
    },
    async saveAdminAuditEvent(auditEvent) {
      state.adminAuditEvents.set(auditEvent.adminAuditEventId, auditEvent);
    },
    async listAdminSessions() {
      return Array.from(state.adminSessionsByToken.values());
    },
    async getAdminSessionByToken(token) {
      return state.adminSessionsByToken.get(token) ?? null;
    },
    async saveAdminSession(adminSession, earlierLoginAttempt) {
      state.adminSessionsByToken.set(adminSession.token, adminSession);
      if (earlierLoginAttempt) {
        const current = state.adminLoginAttempts.get(earlierLoginAttempt.username);
        if (current && current.failedAttempts === earlierLoginAttempt.failedAttempts &&
            current.expiresAt === earlierLoginAttempt.expiresAt && current.updatedAt === earlierLoginAttempt.updatedAt) {
          state.adminLoginAttempts.delete(earlierLoginAttempt.username);
        }
      }
    },
    async getTenantByKey(tenantKey) {
      return state.tenants.get(tenantKey) ?? null;
    },
    async listTenants() {
      return Array.from(state.tenants.values());
    },
    async saveTenant(tenant) {
      state.tenants.set(tenant.tenantKey, tenant);
    },
    async getWorkspaceByScope(tenantKey, workspaceKey) {
      return (
        state.workspacesByScope.get(workspaceScopeKey(tenantKey, workspaceKey)) ?? null
      );
    },
    async getWorkspaceByWorkspaceKey(workspaceKey) {
      return state.workspacesByKey.get(workspaceKey) ?? null;
    },
    async listWorkspacesByTenantId(tenantId) {
      return Array.from(state.workspacesByScope.values()).filter(
        workspace => workspace.tenantId === tenantId
      );
    },
    async saveWorkspace(scope) {
      const number=prepareOriginalWorkspaceNumber(scope.workspace,scope.workspace,state.originalWorkspaceNumbers.get(scope.workspace.workspaceId),state.originalWorkspaceNumberCounter);
      if(number.changed){state.originalWorkspaceNumbers.set(scope.workspace.workspaceId,number.record);state.originalWorkspaceNumberCounter=number.counter;}
      state.workspacesByScope.set(
        workspaceScopeKey(scope.tenantKey, scope.workspaceKey),
        scope.workspace
      );
      state.workspacesByKey.set(scope.workspace.workspaceKey, scope.workspace);
      if(!state.originalWorkspaceContentTypes.has(scope.workspace.workspaceId))state.originalWorkspaceContentTypes.set(scope.workspace.workspaceId,'mixed');
    },
    async deleteWorkspaceAggregate(input) {
      const counts=deleteWorkspaceCollections(state,input);
      if(counts)state.adminAuditEvents.set(input.auditEvent.adminAuditEventId,input.auditEvent);
      return counts;
    },
    async listWorkspaceActivityEventsByWorkspace(tenantId, workspaceId, eventTypes) {
      return Array.from(state.workspaceActivityEvents.values()).filter(
        activityEvent =>
          activityEvent.tenantId === tenantId &&
          activityEvent.workspaceId === workspaceId &&
          (eventTypes === undefined || eventTypes.includes(activityEvent.eventType))
      );
    },
    async saveSystemCheckReportImport(activityEvent, findExisting) {
      const events = Array.from(state.workspaceActivityEvents.values()).filter(event =>
        event.tenantId === activityEvent.tenantId && event.workspaceId === activityEvent.workspaceId &&
        event.eventType === "system_check_report_saved"
      );
      const existing = findExisting(events);
      if (!existing) {
        if (state.workspaceActivityEvents.has(activityEvent.activityEventId)) throw new Error("System-check report activity identity collision.");
        state.workspaceActivityEvents.set(activityEvent.activityEventId, activityEvent);
      }
      return existing;
    },
    async saveWorkspaceActivityEvent(activityEvent, authority) {
      guardOriginalWorkspaceWriteCollections(state, state.adminSessionsByToken, {...activityEvent,authority});

      guardResultArtifactCollections(state, activityResultParent(activityEvent));
      state.workspaceActivityEvents.set(
        activityEvent.activityEventId,
        activityEvent
      );
      if(['source_package_created','source_package_replaced'].includes(activityEvent.eventType))refreshOriginalWorkspaceContentCollection(state,activityEvent,projectOriginalWorkspaceFile);
    },
    async readOriginalSystemCheckMode(){return readOriginalSystemCheckModeCollection(state);},
    async readOriginalSystemCheckDirectory(){return readOriginalSystemCheckDirectoryCollection(state);},
    async transactOriginalSystemCheck(selector,transform){return transactOriginalSystemCheckCollections(state,selector,transform);},
    async deleteOriginalSystemCheckReportEvents({authority,activityEventIds}) {
      guardOriginalWorkspaceWriteCollections(state,state.adminSessionsByToken,{...authority,authority});
      return deleteOriginalSystemCheckReportEventsFromCollections(state.workspaceActivityEvents,{...authority,activityEventIds});
    },
    async deleteWorkspaceActivityEventsByIds(activityEventIds) {
      let deletedCount = 0;
      for (const activityEventId of activityEventIds) {
        if (state.workspaceActivityEvents.delete(activityEventId)) {
          deletedCount += 1;
        }
      }
      return deletedCount;
    },
    async getSourcePackageById(sourcePackageId) {
      return state.sourcePackages.get(sourcePackageId) ?? null;
    },
    async listSourcePackagesByWorkspace(tenantId, workspaceId) {
      return Array.from(state.sourcePackages.values()).filter(
        sourcePackage =>
          sourcePackage.tenantId === tenantId &&
          sourcePackage.workspaceId === workspaceId
      );
    },
    async saveSourcePackage(sourcePackage) {
      state.sourcePackages.set(sourcePackage.sourcePackageId, sourcePackage);
      refreshOriginalWorkspaceContentCollection(state,sourcePackage,projectOriginalWorkspaceFile);
    },
    async mutateSourcePackageImport(mutation, authority) {
      const { source, job } = mutation.attempt;
      guardOriginalWorkspaceWriteCollections(state, state.adminSessionsByToken, {...source,authority});
      const scoped = (value: { tenantId: string; workspaceId: string }) =>
        value.tenantId === source.tenantId && value.workspaceId === source.workspaceId;
      const choice = mutation.kind === "complete" ? mutation.originalDependencyChoice : undefined;
      if (choice) {
        guardOriginalWorkspaceWriteCollections(state,state.adminSessionsByToken,{...source,authority:choice.authority});
        if (!choice.initialPublication && ![...state.contentReleases.values()].some(release =>
          scoped(release) && isOriginalDependencyChoiceRelease(release,choice))) return false;
      }
      const current = state.sourcePackages.get(source.sourcePackageId) ?? null;
      if (!current || !scoped(current) || !Array.from(state.workspacesByScope.values()).some(scoped)) {
        return false;
      }
      const jobs = Array.from(state.importJobs.values()).filter(candidate =>
        scoped(candidate) && candidate.sourcePackageId === source.sourcePackageId);
      const events = Array.from(state.workspaceActivityEvents.values()).filter(scoped);
      const importActivityIds = sourcePackageImportActivityIds(source.sourcePackageId, events);
      const expectedDependency = mutation.kind === "complete" ? mutation.reservedDependencySource : undefined;
      const currentDependency = expectedDependency ? state.sourcePackages.get(expectedDependency.sourcePackageId) ?? null : null;
      const prepared = prepareSourcePackageImportMutation(mutation, current, jobs, importActivityIds, currentDependency);
      if (!prepared) return false;

      const occupiedJob = state.importJobs.get(job.importJobId);
      if (occupiedJob && !jobs.includes(occupiedJob)) return false;
      const removeReservations = () => {
        for (const id of prepared.removeReservationIds) state.importJobs.delete(id);
      };
      if (mutation.kind === "cancel") {
        removeReservations();
        return true;
      }
      if (mutation.kind === "reserve") {
        removeReservations();
        state.importJobs.set(job.importJobId, job);
        return true;
      }

      const { updatedSource, dependencySnapshot, importJob, contentRelease, activityEvents } = mutation;
      if (dependencySnapshot && !expectedDependency && (state.sourcePackages.get(dependencySnapshot.sourcePackageId) ||
          !matchesWorkspaceDependencyRevision({
            sourcePackages: Array.from(state.sourcePackages.values()).filter(scoped), activityEvents: events
          },mutation)) ||
          contentRelease && state.contentReleases.get(contentRelease.contentReleaseId) ||
          activityEvents.some(event => state.workspaceActivityEvents.get(event.activityEventId))) {
        return false;
      }
      if (choice?.initialPublication && !applyWorkspacePublication(state,choice.initialPublication,updatedSource,activityEvents)) return false;
      removeReservations();
      state.sourcePackages.set(source.sourcePackageId, updatedSource);
      if (dependencySnapshot) {
        state.sourcePackages.set(dependencySnapshot.sourcePackageId, dependencySnapshot);
      }
      state.importJobs.set(job.importJobId, importJob);
      if (contentRelease) {
        state.contentReleases.set(contentRelease.contentReleaseId, contentRelease);
      }
      for (const event of activityEvents) {
        state.workspaceActivityEvents.set(event.activityEventId, event);
      }
      refreshOriginalWorkspaceContentCollection(state, updatedSource, projectOriginalWorkspaceFile);
      return true;
    },
    reserveSourcePackageAssembly: input => reserveSourcePackageWithActivity(input, 'source_package_assembled',input.authority),
    async publishWorkspaceFiles(input, authority) {
      guardOriginalWorkspaceWriteCollections(state, state.adminSessionsByToken, {...input.sourcePackage,authority});
      return applyWorkspacePublication(state,structuredClone(input));
    },
    async acquireOriginalWorkspaceFileMutation({authority,id}) {
      const key=authority.workspaceId;
      guardOriginalWorkspaceWriteCollections(state,state.adminSessionsByToken,{...authority,authority});
      const at=Date.parse(authority.now());
      const previous=state.originalWorkspaceFileMutations.get(key);
      if(originalWorkspaceFileMutationActive(previous,at))return false;
      if(previous)for(const job of reclaimOriginalFileImportReservations(Array.from(state.importJobs.values()),authority,previous,at)){
        state.importJobs.set(job.importJobId,job);
      }
      state.originalWorkspaceFileMutations.set(key,{id,expiresAt:at+originalWorkspaceFileMutationLifetimeMs});
      return true;
    },
    async releaseOriginalWorkspaceFileMutation({workspaceId,id,now=()=>new Date().toISOString()}) {
      const current=state.originalWorkspaceFileMutations.get(workspaceId);
      if(current?.id===id && originalWorkspaceFileMutationActive(current,Date.parse(now())))state.originalWorkspaceFileMutations.delete(workspaceId);
    },
    reserveWorkspaceFileUpload: input => reserveSourcePackageWithActivity({assembledSourcePackage:input.sourcePackage,
      assemblyActivityEvent:input.createdActivityEvent,
      expectedWorkspaceSourcePackageReferenceRevision:input.expectedWorkspaceSourcePackageReferenceRevision}, 'source_package_created', input.authority),
    async reserveSourcePackageReplacement(input) {
      const { replacementSourcePackage, replacementActivityEvent } = input;
      guardOriginalWorkspaceWriteCollections(state, state.adminSessionsByToken, {...replacementSourcePackage, authority: input.authority});
      const sourcePackages = Array.from(state.sourcePackages.values()).filter(
        candidate =>
          candidate.tenantId === replacementSourcePackage.tenantId &&
          candidate.workspaceId === replacementSourcePackage.workspaceId
      );
      const activityEvents = Array.from(
        state.workspaceActivityEvents.values()
      ).filter(
        activityEvent =>
          activityEvent.tenantId === replacementSourcePackage.tenantId &&
          activityEvent.workspaceId === replacementSourcePackage.workspaceId
      );
      const replacedSourcePackage = state.sourcePackages.get(
        input.replacedSourcePackageId
      );
      if (
        !replacedSourcePackage ||
        replacedSourcePackage.tenantId !== replacementSourcePackage.tenantId ||
        replacedSourcePackage.workspaceId !== replacementSourcePackage.workspaceId ||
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
        return false;
      }
      state.sourcePackages.set(
        replacementSourcePackage.sourcePackageId,
        replacementSourcePackage
      );
      state.workspaceActivityEvents.set(
        replacementActivityEvent.activityEventId,
        replacementActivityEvent
      );
      refreshOriginalWorkspaceContentCollection(state,replacementSourcePackage,projectOriginalWorkspaceFile);
      return true;
    },
    async deleteSourcePackageAggregate(input) {
      const retain = isRetainedWorkspaceRemoval(input);
      guardOriginalWorkspaceWriteCollections(state, state.adminSessionsByToken, input);
      const sourcePackage = state.sourcePackages.get(input.sourcePackageId);
      if (
        !sourcePackage ||
        sourcePackage.tenantId !== input.tenantId ||
        sourcePackage.workspaceId !== input.workspaceId
      ) {
        return false;
      }
      const importJobs = Array.from(state.importJobs.values()).filter(
        importJob =>
          importJob.tenantId === input.tenantId &&
          importJob.workspaceId === input.workspaceId &&
          importJob.sourcePackageId === input.sourcePackageId
      );
      const importJobIds = new Set(importJobs.map(importJob => importJob.importJobId));
      const contentReleases = Array.from(state.contentReleases.values()).filter(
        contentRelease =>
          contentRelease.tenantId === input.tenantId &&
          contentRelease.workspaceId === input.workspaceId &&
          importJobIds.has(contentRelease.importJobId)
      );
      const contentReleaseIds = new Set(
        contentReleases.map(contentRelease => contentRelease.contentReleaseId)
      );
      const idsMatch = (actual: string[], expected: string[]): boolean =>
        JSON.stringify([...actual].sort()) === JSON.stringify([...expected].sort());
      const workspaceSourcePackageReferenceRevision =
        createWorkspaceSourcePackageReferenceRevision({
          sourcePackages: Array.from(state.sourcePackages.values()).filter(
            candidate =>
              candidate.tenantId === input.tenantId &&
              candidate.workspaceId === input.workspaceId
          ),
          activityEvents: Array.from(state.workspaceActivityEvents.values()).filter(
            activityEvent =>
              activityEvent.tenantId === input.tenantId &&
              activityEvent.workspaceId === input.workspaceId
          )
        });
      const isBlocked =
        importJobs.some(
          importJob => importJob.status === "queued" || importJob.status === "running"
        ) ||
        contentReleases.some(contentRelease => contentRelease.status === "active") ||
        Array.from(state.participantSessions.values()).some(participantSession =>
          participantSession.contentReleaseId !== null && contentReleaseIds.has(participantSession.contentReleaseId)
        ) ||
        Array.from(state.testRuns.values()).some(testRun =>
          contentReleaseIds.has(testRun.contentReleaseId)
        );
      if (
        isBlocked ||
        !idsMatch([...importJobIds], input.expectedImportJobIds) ||
        !idsMatch([...contentReleaseIds], input.expectedContentReleaseIds) ||
        workspaceSourcePackageReferenceRevision !==
          input.expectedWorkspaceSourcePackageReferenceRevision
      ) {
        return false;
      }

      for (const contentReleaseId of contentReleaseIds) {
        state.contentReleases.delete(contentReleaseId);
      }
      for (const importJobId of importJobIds) {
        state.importJobs.delete(importJobId);
      }
      if (!retain) state.sourcePackages.delete(input.sourcePackageId);
      const activity = sourcePackage.fileName.startsWith('Testtakers/') ? (() => {
        const scopedEntries = [...state.participantRosterEntries.values()].filter(entry =>
          entry.tenantId === input.tenantId && entry.workspaceId === input.workspaceId);
        const legacy = recordOriginalStudyMonitorLegacyDeletion(sourcePackage, originalStudyMonitorCollectionFiles(state, input),
          input.deletionActivityEvent, scopedEntries);
        const retained = new Map(legacy.retained.map(row => [row.loginKey, row.membership]));
        for (const entry of scopedEntries) {
          const membership = retained.get(entry.loginKey);
          if (membership === undefined) continue;
          const updated = {...entry, originalStudyMonitorMembership: membership};
          state.participantRosterEntries.set(entry.participantRosterEntryId, updated);
        }
        return legacy.event;
      })() : input.deletionActivityEvent;
      if (activity) state.workspaceActivityEvents.set(activity.activityEventId, activity);
      refreshOriginalWorkspaceContentCollection(state,input,projectOriginalWorkspaceFile);
      return true;
    },
    async getImportJobById(importJobId) {
      return state.importJobs.get(importJobId) ?? null;
    },
    async listImportJobsByWorkspace(tenantId, workspaceId) {
      return Array.from(state.importJobs.values()).filter(
        importJob => importJob.tenantId === tenantId && importJob.workspaceId === workspaceId
      );
    },
    async saveImportJob(importJob) {
      state.importJobs.set(importJob.importJobId, importJob);
    },
    async getContentReleaseById(contentReleaseId) {
      return state.contentReleases.get(contentReleaseId) ?? null;
    },
    async listContentReleasesByWorkspace(tenantId, workspaceId, status) {
      return Array.from(state.contentReleases.values()).filter(
        contentRelease =>
          contentRelease.tenantId === tenantId &&
          contentRelease.workspaceId === workspaceId &&
          (status === undefined || contentRelease.status === status)
      );
    },
    async getContentReleaseActivationRevision(tenantId, workspaceId) {

      const scoped=(value:{tenantId:string;workspaceId:string})=>value.tenantId===tenantId && value.workspaceId===workspaceId;
      return createContentReleaseActivationRevision({contentReleases:Array.from(state.contentReleases.values()).filter(scoped),
          participantSessions:Array.from(state.participantSessions.values()).filter(scoped),
          testRuns:Array.from(state.testRuns.values()).filter(scoped)});
    },
    async commitContentReleaseActivation(input, authority) {

        guardOriginalWorkspaceWriteCollections(state, state.adminSessionsByToken, {...input,authority});
        const scoped=(value:{tenantId:string;workspaceId:string})=>value.tenantId===input.tenantId && value.workspaceId===input.workspaceId;
        const prepared=prepareContentReleaseActivation(input,{
          workspaceExists:Array.from(state.workspacesByScope.values()).some(scoped),
          eventIdAvailable:!state.workspaceActivityEvents.has(input.activityEvent.activityEventId),
          contentReleases:Array.from(state.contentReleases.values()).filter(scoped),
          participantSessions:Array.from(state.participantSessions.values()).filter(scoped),
          testRuns:Array.from(state.testRuns.values()).filter(scoped)
        });
        if(!prepared)return false;
        for(const release of prepared.contentReleases)state.contentReleases.set(release.contentReleaseId,release);
        state.workspaceActivityEvents.set(prepared.activityEvent.activityEventId,prepared.activityEvent);
        return true;

    },
    async saveContentRelease(contentRelease) {
      state.contentReleases.set(contentRelease.contentReleaseId, contentRelease);
    },
    async getParticipantSessionById(participantSessionId) {
      return state.participantSessions.get(participantSessionId) ?? null;
    },
    async getParticipantAccessCredential(participantSessionId) {
      const credential = state.participantAccessCredentials.get(participantSessionId);
      return credential ? { ...credential } : null;
    },
    async saveParticipantAccessCredential(credential) {
      guardResultArtifactCollections(state, credential);
      state.participantAccessCredentials.set(credential.participantSessionId, { ...credential });
    },
    async revokeParticipantAccessCredential(input) {
      guardResultArtifactCollections(state, input);
      const current = state.participantAccessCredentials.get(input.participantSessionId);
      if ((current?.tokenHash ?? null) !== input.expectedTokenHash) return false;
      state.participantAccessCredentials.set(input.participantSessionId, {
        participantSessionId: input.participantSessionId, tokenHash: null, updatedAt: input.updatedAt
      });
      return true;
    },
    async listParticipantSessionsByWorkspace(tenantId, workspaceId) {
      return Array.from(state.participantSessions.values()).filter(
        participantSession =>
          participantSession.tenantId === tenantId &&
          participantSession.workspaceId === workspaceId
      );
    },
    async getOrCreateOriginalSessionToken(input) {
      return getOrCreateOriginalSessionToken(state, input);
    },
    async findOriginalSessionTokenByHash(tokenHash) {
      if (!/^[a-f0-9]{64}$/.test(tokenHash)) return null;
      const matches = Array.from(state.originalSessionTokens.values()).filter(token => hashOriginalSessionToken(token.token) === tokenHash);
      return matches.length === 1 ? structuredClone(matches[0]) : null;
    },
    async findParticipantSessionByAccessTokenHash(tokenHash) {
      if (!/^[a-f0-9]{64}$/.test(tokenHash)) return null;
      const matches = Array.from(state.participantAccessCredentials.values()).filter(credential => credential.tokenHash === tokenHash);
      if (matches.length !== 1) return null;
      const person = state.participantSessions.get(matches[0]!.participantSessionId);
      return person ? structuredClone(person) : null;
    },
    async getOrCreateOriginalParticipantGroup(input) {
      return getOrCreateOriginalParticipantGroup(state, input);
    },
    async listOriginalParticipantGroupsByWorkspace(tenantId, workspaceId) {
      return structuredClone(Array.from(state.originalParticipantGroups.values()).filter(group => group.tenantId === tenantId && group.workspaceId === workspaceId));
    },
    async bindOriginalLoginGroup(input) {
      return bindOriginalLoginGroup(state, input);
    },
    async listOriginalLoginBindingsByWorkspace(tenantId, workspaceId, loginKey) {
      return structuredClone(Array.from(state.originalLoginBindings.values()).filter(binding => binding.tenantId === tenantId && binding.workspaceId === workspaceId &&
          (loginKey === undefined || binding.loginKey === loginKey)));
    },
    async materializeOriginalStudyMonitor(actor, registration) {
      const scope = actor.tenantId + '::' + actor.workspaceId;
      const files = originalStudyMonitorCollectionFiles(state, actor);
      const context = {
        files, members: readOriginalStudyMonitorCollections(state, actor, files),
        logins: state.originalOperationalLogins.get(scope) ?? [],
        candidates: state.operationalLoginMigrationCandidates.get(scope) ?? []
      };
      const next = {...state,
        originalParticipantGroups: new Map(state.originalParticipantGroups),
        originalLoginBindings: new Map(state.originalLoginBindings),
        originalSessionTokens: new Map(state.originalSessionTokens),
        participantSessions: new Map(state.participantSessions),
        participantAccessCredentials: new Map(state.participantAccessCredentials),
        testRuns: new Map(state.testRuns),
        originalPersonNumbers: new Map(state.originalPersonNumbers),
        originalTestNumbers: new Map(state.originalTestNumbers),
        originalTestRunsByNumber: new Map(state.originalTestRunsByNumber)
      };
      const result = commitOriginalStudyMonitorRegistration(context, {
        binding: loginKey => next.originalLoginBindings.get(JSON.stringify([actor.tenantId, actor.workspaceId, loginKey])) ?? null,
        activeContentReleaseId: () => Array.from(next.contentReleases.values()).find(release =>
          release.tenantId === actor.tenantId && release.workspaceId === actor.workspaceId && release.status === 'active')?.contentReleaseId,
        getOrCreateOriginalSessionToken: input => getOrCreateOriginalSessionToken(next, input),
        getOrCreateOriginalParticipantGroup: input => getOrCreateOriginalParticipantGroup(next, input),
        bindOriginalLoginGroup: input => bindOriginalLoginGroup(next, input),
        ensureOriginalPersonCredential: input => ensureOriginalPersonCredential(next, input),
        resolveOriginalParticipantSession: (candidate, validate) => resolveOriginalParticipantSession(next, candidate, validate),
        getOrCreateOriginalPersonTest: (candidate, consumeExistingSequence) => getOrCreateOriginalPersonTest(next, candidate, consumeExistingSequence)
      }, registration);
      if (result?.written) Object.assign(state, next);
      return result?.access ?? null;
    },
    async readOriginalStudyMonitorMembers(actor) {return readOriginalStudyMonitorCollections(state, actor);},
    async readOriginalMonitorSessions(actor,groupKey){return readOriginalMonitorCollections(state,actor,groupKey);},
    async changeOriginalMonitorTestLock(actor,groupKey,testNumber,locked,timestamp){return changeOriginalMonitorLockCollection(state,actor,groupKey,testNumber,locked,timestamp);},
    async ensureOriginalPersonCredential(input) {
      return ensureOriginalPersonCredential(state, input);
    },
    async listOriginalPersonTestIdentities(scope){return Array.from(state.testRuns.values()).filter(run=>run.participantSessionId===scope.participantSessionId&&run.tenantId===scope.tenantId&&run.workspaceId===scope.workspaceId).map(projectOriginalPersonTestIdentity);},
    async getOriginalPersonNumber(input){return selectOriginalPersonNumber(input,state.originalPersonNumbers.get(input.participantSessionId),state.participantSessions.get(input.participantSessionId));},
    async resolveOriginalParticipantSession(candidate,validate) {
      return resolveOriginalParticipantSession(state, candidate, validate);
    },
    async updateParticipantSessionValidity(input, authority) {
      guardOriginalWorkspaceWriteCollections(state, state.adminSessionsByToken, {...input,authority});
      const person = state.participantSessions.get(input.participantSessionId);
      if (person && person.tenantId === input.tenantId && person.workspaceId === input.workspaceId) state.participantSessions.set(input.participantSessionId, {...person, validUntil: input.validUntil});
    },
    async saveParticipantSession(participantSession) {
      const previous = state.participantSessions.get(participantSession.participantSessionId);
      const originalLoginKey = previous?.originalLoginKey ?? participantSession.originalLoginKey;
      if (originalLoginKey !== undefined) {
        const binding = Array.from(state.originalLoginBindings.values()).find(binding => binding.tenantId === participantSession.tenantId && binding.workspaceId === participantSession.workspaceId && binding.loginKey === originalLoginKey);

        participantSession = prepareOriginalParticipantSession(participantSession,previous,binding);
      } else participantSession = prepareOriginalParticipantSession(participantSession,previous,null);
      assertOriginalPersonUnique(participantSession,Array.from(state.participantSessions.values()));
      state.participantSessions.set(participantSession.participantSessionId, structuredClone(participantSession));
    },
    async listParticipantRosterEntriesByWorkspace(tenantId, workspaceId, loginKey) {
      return Array.from(state.participantRosterEntries.values()).filter(
        entry => entry.tenantId === tenantId && entry.workspaceId === workspaceId &&
          (loginKey === undefined || entry.loginKey === loginKey)
      );
    },
    async listOperationalLoginMigrationCandidatesByWorkspace(
      tenantId,
      workspaceId
    ) {
      return (
        state.operationalLoginMigrationCandidates.get(
          `${tenantId}::${workspaceId}`
        ) ?? []
      );
    },
    async replaceOperationalLoginMigrationCandidatesByWorkspace(
      tenantId,
      workspaceId,
      candidates,
      nativeLogins = [],
      expectedPhysicalRosterRevision,
      preserveExistingNativeLogins,
      authority
    ) {
      const privateLogins = prepareOriginalOperationalLogins(candidates, nativeLogins);
      guardOriginalWorkspaceWriteCollections(state, state.adminSessionsByToken, {tenantId,workspaceId,authority});
      if (expectedPhysicalRosterRevision !== undefined) {
        const scoped = (row: {tenantId: string; workspaceId: string}) =>
          row.tenantId === tenantId && row.workspaceId === workspaceId;
        const {revision} = readOriginalPhysicalTesttakers({
          sourcePackages: Array.from(state.sourcePackages.values()).filter(scoped),
          activityEvents: Array.from(state.workspaceActivityEvents.values()).filter(scoped)
        });
        if (revision !== expectedPhysicalRosterRevision) return false;
      }
      const scopeKey = `${tenantId}::${workspaceId}`;
      if (preserveExistingNativeLogins && state.originalOperationalLogins.get(scopeKey)?.length) return true;
      if(privateLogins.length && !Array.from(state.workspacesByScope.values()).some(w=>w.tenantId===tenantId&&w.workspaceId===workspaceId))throw new Error('Native operational workspace no longer exists.');
      for (const candidate of candidates) validateApplicationAssetReferences(candidate.assetAssignments,Array.from(state.applicationAssets.values()),candidate.originalAssetAssignmentLayers);
      const modes=projectOriginalOperationalModes({tenantId,workspaceId},privateLogins,Array.from(state.participantSessions.values()),Array.from(state.testRuns.values()));
      state.operationalLoginMigrationCandidates.set(scopeKey, candidates);
      for(const person of modes.participantSessions)state.participantSessions.set(person.participantSessionId,person);
      for(const run of modes.testRuns)state.testRuns.set(run.testRunId,run);
      state.originalOperationalLogins.set(scopeKey, privateLogins);
      return true;
    },
    async reserveOriginalCommandNumber(){const next=nextOriginalCommandNumber(state.originalNativeCommandCounter);state.originalNativeCommandCounter=next;return next;},
    async findOriginalCommandTarget(actor,testNumber){return findOriginalCommandTargetCollection(state,actor,testNumber);},
    async appendOriginalCommand(actor,command,targets){appendOriginalCommandCollection(state,actor,command,targets);},
    async listOriginalCommands(scope,lastCommandId){return listOriginalCommandsCollection(state,scope,lastCommandId);},
    async acknowledgeOriginalCommand(scope,commandNumber,nativeStateProtocol,timerTransition){return acknowledgeOriginalCommandCollection(state,scope,commandNumber,nativeStateProtocol,timerTransition);},
    async touchOriginalCommandPolling(scope,timestamp){return touchOriginalCommandPollingCollection(state,scope,timestamp);},
    async listOriginalOperationalLoginsByWorkspace(tenantId, workspaceId) {
      return structuredClone(state.originalOperationalLogins.get(`${tenantId}::${workspaceId}`) ?? []);
    },
    async getParticipantRosterPasswordHash(tenantId, workspaceId, loginKey) {
      return (
        state.participantRosterPasswordHashes.get(
          participantRosterPasswordKey(tenantId, workspaceId, loginKey)
        ) ?? null
      );
    },
    async saveParticipantRosterEntry(participantRosterEntry, passwordHash, authority) {
      guardOriginalWorkspaceWriteCollections(state, state.adminSessionsByToken, {...participantRosterEntry,authority});
      validateApplicationAssetReferences(participantRosterEntry.assetAssignments,Array.from(state.applicationAssets.values()),participantRosterEntry.originalAssetAssignmentLayers);
      const previous = state.participantRosterEntries.get(participantRosterEntry.participantRosterEntryId);
      participantRosterEntry = retainOriginalStudyMonitorMembership(participantRosterEntry, previous,
          participantRosterEntry.originalStudyMonitorMembership === 'physical' && previous?.originalLoginIdentity &&
          previous.originalStudyMonitorMembership === undefined ? originalStudyMonitorCollectionFiles(state, previous) : undefined);
      const modes=projectOriginalLoginMode(participantRosterEntry,Array.from(state.participantSessions.values()),Array.from(state.testRuns.values()));
      for(const person of modes.participantSessions)state.participantSessions.set(person.participantSessionId,person);
      for(const run of modes.testRuns)state.testRuns.set(run.testRunId,run);
      state.participantRosterEntries.set(
        participantRosterEntry.participantRosterEntryId,
        participantRosterEntry
      );
      const passwordKey = participantRosterPasswordKey(
        participantRosterEntry.tenantId,
        participantRosterEntry.workspaceId,
        participantRosterEntry.loginKey
      );
      if (passwordHash) {
        state.participantRosterPasswordHashes.set(passwordKey, passwordHash);
      } else {
        state.participantRosterPasswordHashes.delete(passwordKey);
      }
    },
    async getParticipantLoginAttempt(tenantId, workspaceId, loginKey) {
      return (
        state.participantLoginAttempts.get(
          participantLoginAttemptKey(tenantId, workspaceId, loginKey)
        ) ?? null
      );
    },
    async resetParticipantLoginAttempts(tenantId, workspaceId, loginKey) {
      state.participantLoginAttempts.delete(
        participantLoginAttemptKey(tenantId, workspaceId, loginKey)
      );
    },
    async recordParticipantLoginFailure(input) {
      const attemptKey = participantLoginAttemptKey(
        input.tenantId,
        input.workspaceId,
        input.loginKey
      );
      const current = state.participantLoginAttempts.get(attemptKey);
      const next: ParticipantLoginAttempt = {
        tenantId: input.tenantId,
        workspaceId: input.workspaceId,
        loginKey: input.loginKey,
        failedAttempts:
          !current || current.expiresAt <= input.attemptedAt
            ? 1
            : current.failedAttempts + 1,
        expiresAt: input.expiresAt,
        updatedAt: input.attemptedAt
      };
      state.participantLoginAttempts.set(attemptKey, next);
      return next;
    },
    async getOrCreateOriginalWorkspaceNumber(input){
      const workspace=Array.from(state.workspacesByScope.values()).find(row=>row.workspaceId===input.workspaceId)??null;
      const result=prepareOriginalWorkspaceNumber(input,workspace,state.originalWorkspaceNumbers.get(input.workspaceId),state.originalWorkspaceNumberCounter);
      if(result.changed){state.originalWorkspaceNumbers.set(input.workspaceId,result.record);state.originalWorkspaceNumberCounter=result.counter;}return result.record.workspaceNumber;
    },
    async getOriginalWorkspaceReportSnapshot(input){return readOriginalWorkspaceReportCollections(state,input);},
    async findOriginalWorkspaceAdministrationScope(workspaceNumber){return readOriginalWorkspaceAdministrationCollection(state,workspaceNumber);},
    async matchesOriginalWorkspaceNumber(input){const row=state.originalWorkspaceNumbers.get(input.workspaceId);return row?.tenantId===input.tenantId&&row.workspaceNumber===input.workspaceNumber&&Array.from(state.workspacesByScope.values()).some(w=>w.workspaceId===input.workspaceId&&w.tenantId===input.tenantId&&w.status==='active')&&Array.from(state.tenants.values()).some(t=>t.tenantId===input.tenantId&&t.status==='active');},
    async findOriginalTestNumber(input){
      const id=state.originalTestRunsByNumber.get(input.testNumber);const row=id?state.originalTestNumbers.get(id):undefined;
      return selectOwnedOriginalTestNumber(input,row,id?state.testRuns.get(id)??null:null,state.participantSessions.get(input.participantSessionId)??null);
    },
    async appendOriginalTestLogs(input, logs) {appendOriginalTestLogCollection(state, input, logs);},
    async lockOriginalTest(input, timestamp) {lockOriginalTestCollection(state, input, timestamp);},
    async getOrCreateOriginalTestNumber(input) {
      guardResultArtifactCollections(state, input);
      const prepared = prepareOriginalTestNumber(input, state.testRuns.get(input.testRunId) ?? null,
        state.participantSessions.get(input.participantSessionId) ?? null, state.originalTestNumbers.get(input.testRunId), state.originalTestNumberCounter);
      if (prepared.changed) {state.originalTestNumbers.set(input.testRunId, prepared.record); state.originalTestRunsByNumber.set(prepared.record.testNumber,input.testRunId); state.originalTestNumberCounter = prepared.counter;}
      return prepared.record.testNumber;
    },
    async getTestRunById(testRunId) {
      return state.testRuns.get(testRunId) ?? null;
    },
    async deleteOriginalSelectedTests(raw) {
      const input=prepareOriginalTestDeletionInput(raw);
      if(![...state.workspacesByScope.values()].some(row=>row.tenantId===input.tenantId&&row.workspaceId===input.workspaceId))return null;
      guardOriginalWorkspaceWriteCollections(state,state.adminSessionsByToken,input);
      return deleteOriginalSelectedTestsFromCollections(state,input);
    },
    async deleteGroupResultsAggregate(input) {
      if (![...state.workspacesByScope.values()].some(workspace => workspace.tenantId === input.tenantId &&
        workspace.workspaceId === input.workspaceId)) return null;
      guardOriginalWorkspaceWriteCollections(state,state.adminSessionsByToken,input);
      return deleteGroupResultsFromCollections(state, input);
    },
    async deleteOriginalGroupResults(raw) {
      const input = prepareOriginalGroupDeletionInput(raw);
      if (![...state.workspacesByScope.values()].some(row => row.tenantId === input.tenantId && row.workspaceId === input.workspaceId)) return null;
      guardOriginalWorkspaceWriteCollections(state,state.adminSessionsByToken,input);
      return deleteOriginalGroupsFromCollections(state, input);
    },
    async listOriginalUnitsByWorkspace(tenantId, workspaceId, testRunIds, options) {
      const selected = testRunIds && new Set(testRunIds);
      const units = [...state.originalNativeUnits.values()].filter(unit =>
        unit.tenantId === tenantId && unit.workspaceId === workspaceId && (!selected || selected.has(unit.testRunId)));
      if (!options?.includeLegacyAttachmentParts || !units.length) return structuredClone(units);
      const project = originalAttachmentHistoryProjector({tenantId, workspaceId},
        [...state.attachmentFiles.values()],
        [...state.originalTestNumbers.values()]);
      return structuredClone(units.map(project));
    },
    async getOriginalUnit(input, testNumber){return readOriginalUnitAttachmentCollection(state,input,testNumber);},
    async mutateOriginalUnit(input,transform){return mutateOriginalUnitCollection(state,input,transform);},
    async mutateOriginalAttachment(input){mutateOriginalAttachmentCollection(state,input);},
    async listOriginalReviews(scope){return readOriginalReviewCollection(state,scope);},
    async mutateOriginalReview(scope,operation){return mutateOriginalReviewCollection(state,scope,operation);},
    async listOriginalReviewsByPerson(scope){return readOriginalReviewPersonCollection(state,scope);},
    async getOriginalTestAdministrationInventory(tenantId,workspaceId){return readOriginalTestAdministrationCollections(state,{tenantId,workspaceId});},
    async getOriginalGroupResultInventory(tenantId, workspaceId) {
      return readOriginalGroupResultCollections(state, {tenantId, workspaceId});
    },
    async listOriginalSessionTestFlags(participantSessionId) {
      return Array.from(state.testRuns.values()).filter(run => run.participantSessionId === participantSessionId).map(projectOriginalSessionTest);
    },
    async listTestRunsByParticipantSessionId(participantSessionId) {
      return Array.from(state.testRuns.values()).filter(
        testRun => testRun.participantSessionId === participantSessionId
      );
    },
    async getOpenTestRunByParticipantSessionId(participantSessionId) {
      return (
        Array.from(state.testRuns.values()).find(
          testRun =>
            testRun.participantSessionId === participantSessionId &&
            testRun.status !== "completed"
        ) ?? null
      );
    },
    async listTestRunsByWorkspace(tenantId, workspaceId) {
      return Array.from(state.testRuns.values()).filter(
        testRun => testRun.tenantId === tenantId && testRun.workspaceId === workspaceId
      );
    },
    async getOrCreateOriginalPersonTest(candidate,consumeExistingSequence) {
      return getOrCreateOriginalPersonTest(state, candidate, consumeExistingSequence);
    },
    async getOrCreateTestRunForAssignment(candidate, initialize, allocateOriginalNumber) {
      if (allocateOriginalNumber) {assertOriginalTestCreationCandidate(candidate); if (initialize) throw new TypeError('Native creation cannot activate a controller.');}
      const prepared = prepareParticipantAssignmentRunCreation(candidate,
        state.participantSessions.get(candidate.participantSessionId) ?? null,
        Array.from(state.testRuns.values()), initialize, state.contentReleases.get(candidate.contentReleaseId));
      const numbered = allocateOriginalNumber ? prepareOriginalTestNumber({...prepared.testRun, consumeSequence: true}, prepared.testRun,
        prepared.effect?.participantSession ?? state.participantSessions.get(candidate.participantSessionId) ?? null,
        state.originalTestNumbers.get(prepared.testRun.testRunId), state.originalTestNumberCounter) : undefined;
      if (prepared.effect) {
        const effect = prepared.effect;
        if (effect.testLogs.some(log => state.participantTestLogs.has(log.participantTestLogId)) ||
          effect.activityEvents.some(event => state.workspaceActivityEvents.has(event.activityEventId))) {
          throw new Error("Initial participant artifacts cannot overwrite existing identities.");
        }
        state.testRuns.set(effect.testRun.testRunId, effect.testRun);
        for (const log of effect.testLogs) state.participantTestLogs.set(log.participantTestLogId, log);
        for (const event of effect.activityEvents) state.workspaceActivityEvents.set(event.activityEventId, event);
        if (effect.participantSession) state.participantSessions.set(candidate.participantSessionId, effect.participantSession);
      }
      if (numbered?.changed) {state.originalTestNumbers.set(prepared.testRun.testRunId, numbered.record); state.originalTestRunsByNumber.set(numbered.record.testNumber,prepared.testRun.testRunId); state.originalTestNumberCounter = numbered.counter;}
      return { testRun: prepared.testRun, created: prepared.created, ...(numbered ? {originalTestNumber: numbered.record.testNumber} : {}) };
    },
    async saveTestRun(testRun) {
      guardResultArtifactCollections(state, {tenantId: testRun.tenantId, workspaceId: testRun.workspaceId, participantSessionId: testRun.participantSessionId});
      const next=preserveOriginalTestState(withOriginalTestRunMode(testRun,state.participantSessions.get(testRun.participantSessionId)),state.testRuns.get(testRun.testRunId)??null);invalidateOriginalUnitCollection(state,state.testRuns.get(testRun.testRunId),next);state.testRuns.set(testRun.testRunId,next);
    },
    async activateParticipantController(input) {
      const result = prepareParticipantControllerActivation(input,
        state.participantSessions.get(input.participantSessionId) ?? null, state.testRuns.get(input.testRunId) ?? null);
      if (result?.activated) state.participantSessions.set(input.participantSessionId, structuredClone(result.participantSession));
      if (result?.entryChanged) {invalidateOriginalUnitCollection(state,state.testRuns.get(input.testRunId),result.testRun);state.testRuns.set(input.testRunId, structuredClone(result.testRun));}
      return result;
    },
    async appendParticipantRunCommand(input) {
      const command = appendParticipantRunCommand(input, state.testRuns.get(input.testRunId) ?? null, {
        existing: state.participantRunCommands.get(JSON.stringify([input.testRunId, input.commandId])) ?? null,
        lastSequence: Array.from(state.participantRunCommands.values())
          .reduce((max, entry) => entry.testRunId === input.testRunId ? Math.max(max, entry.sequence) : max, 0)
      });
      if (command) state.participantRunCommands.set(JSON.stringify([command.testRunId, command.commandId]), structuredClone(command));
      return command;
    },
    async listPendingParticipantRunCommands(scope) {
      if (!matchesParticipantRunCommandScope(state.testRuns.get(scope.testRunId), scope)) return [];
      return structuredClone(Array.from(state.participantRunCommands.values())
        .filter(command => matchesParticipantRunCommandScope(command, scope) && command.acknowledgedAt === null)
        .sort((a, b) => a.sequence - b.sequence));
    },
    async acknowledgeParticipantRunCommand(input) {
      const key = JSON.stringify([input.testRunId, input.commandId]);
      const command = acknowledgeParticipantRunCommand(input, state.testRuns.get(input.testRunId) ?? null,
        state.participantRunCommands.get(key) ?? null);
      if (command) state.participantRunCommands.set(key, structuredClone(command));
      return command;
    },
    async mutateParticipantRun(input, transform) {
      if (input.requiredAccessTokenHash !== undefined &&
        state.participantAccessCredentials.get(input.participantSessionId)?.tokenHash !== input.requiredAccessTokenHash) return null;
      const testRun = state.testRuns.get(input.testRunId);
      const participantSession = state.participantSessions.get(input.participantSessionId);
      const prepared = prepareParticipantRunMutation(input, testRun && participantSession ? { testRun, participantSession,
        progressDelivery: input.deliveryId ? state.participantProgressDeliveries.get(JSON.stringify([input.testRunId, input.deliveryId])) ?? null : null,
        precedingProgressDelivery: input.precedingDeliveryId ? state.participantProgressDeliveries.get(JSON.stringify([input.testRunId, input.precedingDeliveryId])) ?? null : null,
        testRuns: Array.from(state.testRuns.values()).filter(run => run.participantSessionId === input.participantSessionId) } : null, transform);
      if (prepared?.effect) {
        const effect = prepared.effect;
        if((effect.originalTestState!==undefined||effect.progressDelivery?.nativeStateWriteResult!==undefined)&&(effect.testLogs.some(row=>state.participantTestLogs.has(row.participantTestLogId))||effect.activityEvents.some(row=>state.workspaceActivityEvents.has(row.activityEventId))||new Set(effect.testLogs.map(row=>row.participantTestLogId)).size!==effect.testLogs.length||new Set(effect.activityEvents.map(row=>row.activityEventId)).size!==effect.activityEvents.length))throw Error('Run mutation artifact identity already exists.');
        const command = effect.commandInput ? appendParticipantRunCommand(effect.commandInput, effect.testRun, {
          existing: state.participantRunCommands.get(JSON.stringify([input.testRunId, effect.commandInput.commandId])) ?? null,
          lastSequence: Array.from(state.participantRunCommands.values()).reduce((max, entry) => entry.testRunId === input.testRunId ? Math.max(max, entry.sequence) : max, 0)
        }) : null;
        if (effect.commandInput && !command) throw new Error("The Run no longer accepts the projected command.");
        if (command) state.participantRunCommands.set(JSON.stringify([command.testRunId, command.commandId]), command);
        if (effect.progressDelivery) state.participantProgressDeliveries.set(JSON.stringify([input.testRunId, effect.progressDelivery.deliveryId]), effect.progressDelivery);
        invalidateOriginalUnitCollection(state,state.testRuns.get(input.testRunId),effect.testRun);
        state.testRuns.set(input.testRunId, effect.testRun);
        for (const log of effect.testLogs) state.participantTestLogs.set(log.participantTestLogId, log);
        for (const event of effect.activityEvents) state.workspaceActivityEvents.set(event.activityEventId, event);
        if (effect.participantSession) state.participantSessions.set(input.participantSessionId, effect.participantSession);
      }
      return prepared?.result ?? null;
    },
    async applyParticipantRunCommand(input, transform) {
      const key = JSON.stringify([input.testRunId, input.commandId]);
      const command = state.participantRunCommands.get(key);
      const testRun = state.testRuns.get(input.testRunId);
      const participantSession = state.participantSessions.get(input.participantSessionId);
      const terminal = command?.commandType === "complete" || command?.commandType === "complete_and_lock";
      const prepared = prepareParticipantRunCommandApplication(input,
        command && testRun && participantSession ? { command, testRun, participantSession,
          testRuns: terminal ? Array.from(state.testRuns.values()).filter(run => run.participantSessionId === input.participantSessionId) : [testRun] } : null,
        Array.from(state.participantRunCommands.values()).reduce((max, record) =>
          record.testRunId === input.testRunId ? Math.max(max, record.executionSequence ?? 0) : max, 0), transform);
      if (!prepared) return null;
      if (prepared.effect) {
        const effect = prepared.effect;
        if (effect.testLogs.some(log => state.participantTestLogs.has(log.participantTestLogId)) ||
            effect.activityEvents.some(event => state.workspaceActivityEvents.has(event.activityEventId))) {
          throw new Error("A participant command effect cannot overwrite an existing artifact identity.");
        }
        invalidateOriginalUnitCollection(state,state.testRuns.get(input.testRunId),effect.testRun);
        state.testRuns.set(input.testRunId, effect.testRun);
        state.participantRunCommands.set(key, prepared.result.command);
        for (const log of effect.testLogs) state.participantTestLogs.set(log.participantTestLogId, log);
        for (const event of effect.activityEvents) state.workspaceActivityEvents.set(event.activityEventId, event);
        if (effect.participantSession) state.participantSessions.set(input.participantSessionId, effect.participantSession);
      }
      return structuredClone(prepared.result);
    },
    async deleteTestRunsByIds(testRunIds) {
      let deletedCount = 0;
      for (const testRunId of testRunIds) {
        state.participantPresence.delete(testRunId);
        for(const[key,row]of state.originalNativeCommands)if(row.testRunId===testRunId)state.originalNativeCommands.delete(key);
        for (const [key, command] of state.participantRunCommands) {
          if (command.testRunId === testRunId) state.participantRunCommands.delete(key);
        }
        for (const [key, receipt] of state.participantProgressDeliveries) {
          if (receipt.testRunId === testRunId) state.participantProgressDeliveries.delete(key);
        }
        for(const[key,row]of state.originalNativeUnits)if(row.testRunId===testRunId)state.originalNativeUnits.delete(key);
        deleteOriginalReviewCollection(state,row=>row.testRunId===testRunId);
        const nativeNumber=state.originalTestNumbers.get(testRunId);if(nativeNumber)state.originalTestRunsByNumber.delete(nativeNumber.testNumber);
        state.originalTestNumbers.delete(testRunId);
        if (state.testRuns.delete(testRunId)) {
          deletedCount += 1;
        }
      }
      return deletedCount;
    },
    async listParticipantTestLogsByWorkspace(tenantId, workspaceId) {
      return Array.from(state.participantTestLogs.values()).filter(
        testLog =>
          testLog.tenantId === tenantId && testLog.workspaceId === workspaceId
      );
    },
    async listLatestParticipantTestStateLogsByWorkspace(
      tenantId,
      workspaceId,
      logKeys
    ) {
      return selectLatestParticipantTestStateLogs(
        Array.from(state.participantTestLogs.values()).filter(
          testLog =>
            testLog.tenantId === tenantId && testLog.workspaceId === workspaceId
        ),
        logKeys
      );
    },
    async saveParticipantTestLogs(testLogs) {
      for (const log of testLogs) guardResultArtifactCollections(state, log);
      for (const testLog of testLogs) {
        // A stable delivery identity keeps its first persisted content and receipt time.
        if (testLog.participantTestLogId.startsWith("delivery:") && state.participantTestLogs.has(testLog.participantTestLogId)) continue;
        state.participantTestLogs.set(testLog.participantTestLogId, testLog);
      }
    },
    async updateParticipantPresence(input) {
      const result = transitionParticipantPresence(input,
        state.participantPresence.get(input.testRunId) ?? null,
        state.testRuns.get(input.testRunId) ?? null,
        state.participantSessions.get(input.participantSessionId) ?? null,
        Array.from(state.participantTestLogs.values()).reduce((latest, log) =>
          log.testRunId === input.testRunId && log.unitKey === null && !log.participantTestLogId.startsWith("original-test-log:") && log.logKey === "CONNECTION"
            ? Math.max(latest, log.timestamp) : latest, 0));
      if (result.presence) state.participantPresence.set(input.testRunId, result.presence);
      else state.participantPresence.delete(input.testRunId);
      if (result.testLog) state.participantTestLogs.set(result.testLog.participantTestLogId, result.testLog);
      return structuredClone(result);
    },
    async listExpiredParticipantPresence(timestamp, limit) {
      return Array.from(state.participantPresence.values())
        .filter(presence => presence.nextExpiry !== null && presence.nextExpiry <= timestamp)
        .sort((left, right) => left.nextExpiry! - right.nextExpiry!)
        .slice(0, limit).map(({ testRunId, participantSessionId }) => ({ testRunId, participantSessionId }));
    },
    async deleteParticipantTestLogsByTestRunIds(testRunIds) {
      const testRunIdSet = new Set(testRunIds);
      let deletedCount = 0;
      for (const testLog of state.participantTestLogs.values()) {
        if (testRunIdSet.has(testLog.testRunId)) {
          state.participantTestLogs.delete(testLog.participantTestLogId);
          deletedCount += 1;
        }
      }
      return deletedCount;
    },
    async getWorkspaceReviewById(reviewId) {
      return state.workspaceReviews.get(reviewId) ?? null;
    },
    async listWorkspaceReviewsByWorkspace(tenantId, workspaceId) {
      return Array.from(state.workspaceReviews.values()).filter(
        review => review.tenantId === tenantId && review.workspaceId === workspaceId
      );
    },
    async saveWorkspaceReview(review) {
      guardResultArtifactCollections(state, review);
      synchronizeOriginalReviewCollection(state,review);
      state.workspaceReviews.set(review.reviewId, review);
    },
    async deleteWorkspaceReview(reviewId) {
      deleteOriginalReviewCollection(state,row=>row.reviewId===reviewId);
      return state.workspaceReviews.delete(reviewId);
    },
    async deleteWorkspaceReviewsByTestRunIds(testRunIds) {
      const testRunIdSet = new Set(testRunIds);
      let deletedCount = 0;
      for (const review of state.workspaceReviews.values()) {
        if (testRunIdSet.has(review.testRunId)) {
          deleteOriginalReviewCollection(state,row=>row.reviewId===review.reviewId);
          state.workspaceReviews.delete(review.reviewId);
          deletedCount += 1;
        }
      }
      return deletedCount;
    }
  };
};
