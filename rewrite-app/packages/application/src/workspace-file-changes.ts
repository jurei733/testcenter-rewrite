import {readUploadFiles, uploadRevision, type WorkspaceUploadBatch} from './workspace-upload-batch.js';
import type {
  ParticipantRosterImportSummary,
  SourcePackage,
  WorkspaceActivityEvent
} from "@testcenter-rewrite-app/domain";
import { DOMParser } from "@xmldom/xmldom";
import { FirstSliceError } from "./first-slice-error.js";
import type { ImportJobs } from "./import-jobs.js";
import type {
  ContentIntakePort,
  ReplaceWorkspaceFileResult,
  SingleWorkspaceFileUploadResult
} from "./ports/content-contracts.js";
import type { FirstSliceDependencies } from "./ports/service-contracts.js";
import type { FirstSliceRepository } from "./ports/repository-contracts.js";
import { resourceNameConflictMessage, resourceStorageNames } from "./original-resource-package.js";
import type { createOriginalResourcePackages } from "./original-resource-package.js";
import { assertWorkspaceUploadName } from "./original-workspace-archive.js";
import type { WorkspaceArchiveOrigin } from "./original-workspace-archive.js";
import type { OriginalWorkspaceWriteAuthority } from "./original-workspace-write.js";
import type { RosterImport } from "./roster-import.js";
import { collectTesttakersBookletReferences } from "./roster/testtakers-identity.js";
import type { SourceIdentityChecks } from "./source-identity-checks.js";
import { requireSourcePackage } from "./source-package-scope.js";
import { decodePersistedSourceDocument } from "./source/source-document.js";
import {
  normalizeOptionalSourceDocument,
  normalizeSourcePackageFileName,
  normalizeSourcePackageText
} from "./source/source-package-input.js";
import { createWorkspaceSourcePackageReferenceRevision } from "./source/workspace-dependency-revision.js";
import { hasActiveSourcePackageReplacement } from "./source/workspace-file-projection.js";
import type { projectOriginalWorkspaceFile } from "./source/workspace-file-projection.js";
import type { WorkspaceDependencyChoices } from "./workspace-dependency-choices.js";
import {
  buildWorkspaceFileCatalog,
  createWorkspaceUploadProjector,
  literalResourceUnits,
  selectCurrentWorkspaceFiles,
  workspaceFileReplacementIdentity
} from "./workspace-file-catalog.js";
import { workspaceFileReplacementConflict } from "./workspace-file-replacement.js";
import type { createWorkspaceFileRuntime } from "./workspace-file-runtime.js";
import { requireWorkspace } from "./workspace-scope.js";
import { validateXmlEncoding } from "./xml/xml-encoding.js";
import { validateTestcenterXmlSourceDocument } from "./xml/xml-source-validation.js";
import type { XmlValidationContext } from "./xml/xml-source-validation.js";

type WorkspaceFileChangesDependencies = {
  repository: Pick<FirstSliceRepository,
    | "getSourcePackageById"
    | "getTenantByKey"
    | "getWorkspaceByScope"
    | "listSourcePackagesByWorkspace"
    | "listWorkspaceActivityEventsByWorkspace"
    | "replaceOperationalLoginMigrationCandidatesByWorkspace"
    | "reserveSourcePackageReplacement"
    | "reserveWorkspaceFileUpload"
    | "saveWorkspaceActivityEvent"
  >;
  xmlValidationContext: XmlValidationContext;
  now: () => string;
  projectWorkspaceFile: typeof projectOriginalWorkspaceFile;
  dependencies: Pick<FirstSliceDependencies, "originalUiVersion">;
  idGenerator: () => string;
  workspaceFiles: Pick<ReturnType<typeof createWorkspaceFileRuntime>, "ensureAvailable">;
  originalResourcePackages: Pick<ReturnType<typeof createOriginalResourcePackages>, "validate">;
  readPhysicalRoster: RosterImport["readPhysicalRoster"];
  physicalRosterConflict: RosterImport["physicalRosterConflict"];
  importParticipantRosterDocumentsForWorkspace: RosterImport["importParticipantRosterDocumentsForWorkspace"];
  assertWorkspaceSourcePackageIdentitiesAvailable: SourceIdentityChecks["assertWorkspaceSourcePackageIdentitiesAvailable"];
  assertTenantTesttakersIdentitiesAvailable: SourceIdentityChecks["assertTenantTesttakersIdentitiesAvailable"];
  createImportJobWithRelease: ImportJobs["createImportJobWithRelease"];
  readOriginalWorkspaceDependencyChoices: WorkspaceDependencyChoices["readOriginalWorkspaceDependencyChoices"];
};

export function createWorkspaceFileChanges(options: WorkspaceFileChangesDependencies) {
  const {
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
  } = options;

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

  type WorkspaceUploadOptions = {batch?: WorkspaceUploadBatch; archiveOrigin?:WorkspaceArchiveOrigin; authority?:OriginalWorkspaceWriteAuthority; project?:UploadProjection;
    conflictingSiblings?:string[];
    deferAvailability?:boolean; includeXmlSyntaxDetails?:boolean; allowMissingCheckUnit?:boolean; batchReport?:{reportedUnused:boolean}};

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
    const {batch} = options;
    const {sourcePackages, activityEvents} = await (batch?.read() ?? readUploadFiles(repository, workspace));
    const current = selectCurrentWorkspaceFiles(sourcePackages,activityEvents).filter(value=>value.status!=='rejected');
    const sameName = current.find(value=>value.fileName.split(/[\\/]/).at(-1)===input.fileName &&
      projectWorkspaceFile(value).fileType===file.fileType);
    if (sameName) {
      // Replacements have their own guarded lineage and may affect earlier
      // physical versions. Re-read the catalog before processing the next file.
      batch?.invalidate();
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
      workspace,sourcePackage,batch,nativeReport:authority!==undefined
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
    const change = batch?.change();
    if (!await repository.reserveWorkspaceFileUpload({sourcePackage, createdActivityEvent, authority, change,
      expectedWorkspaceSourcePackageReferenceRevision: uploadRevision({sourcePackages, activityEvents}, change)})) {
      throw new FirstSliceError(409,'workspace_file_upload_conflict','Workspace files changed during upload. Refresh and retry.');
    }
    batch?.committed(change, [sourcePackage], [createdActivityEvent]);
    const rosterImport=rosterOnly?await importRosterOnlyWorkspaceFile(sourcePackage,input,authority):null;
    if (independent) return {sourcePackage,replacedSourcePackageId:null,importJob:null,stagedContentRelease:null,...(rosterImport?{participantRosterImport:rosterImport}:{}), ...(deferAvailability?{}:{workspaceAvailability:await workspaceFiles.ensureAvailable(workspace)})};
    const result = await createImportJobWithRelease({tenantKey:input.tenantKey,workspaceKey:input.workspaceKey,
      sourcePackageId:sourcePackage.sourcePackageId},{currentWorkspaceFilesOnly:true,authority,batch});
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
  }

  return {
    importRosterOnlyWorkspaceFile,
    uploadPhysicalWorkspaceFile,
    replaceSourcePackageInternal
  };
}

export type WorkspaceFileChanges = ReturnType<typeof createWorkspaceFileChanges>;
