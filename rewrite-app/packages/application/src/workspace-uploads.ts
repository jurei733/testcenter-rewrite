import {createWorkspaceUploadBatch, readUploadFiles, type CheckedWorkspaceRoots} from './workspace-upload-batch.js';
import type {
  ImportJobDiagnostic,
  SourcePackage,
  Workspace,
  WorkspaceArchiveUploadReport,
  WorkspaceFileType
} from "@testcenter-rewrite-app/domain";
import { createHash } from "node:crypto";
import { isSafeRelativeArchivePath, normalizeZipEntryPath } from "./archive/archive-input.js";
import { readZipEntries } from "./archive/zip-directory.js";
import type { ZipEntry } from "./archive/zip-directory.js";
import { FirstSliceError } from "./first-slice-error.js";
import type { ContentIntakePort, UploadWorkspaceFileResult } from "./ports/content-contracts.js";
import type { FirstSliceDependencies } from "./ports/service-contracts.js";
import type { FirstSliceRepository } from "./ports/repository-contracts.js";
import { originalResourceMediaType } from "./original-resource-media-type.js";
import { indexResourceStorageNames, resourceNameConflictMessage } from "./original-resource-package.js";
import {
  assertWorkspaceUploadName,
  createOriginalWorkspaceArchives
} from "./original-workspace-archive.js";
import type { WorkspaceArchiveOrigin } from "./original-workspace-archive.js";
import {
  appendWorkspaceFileReport,
  readWorkspaceFileReport,
  workspaceFileOverwriteWarning,
  workspaceFileReportErrors
} from "./original-workspace-file-report.js";
import type { OriginalWorkspaceWriteAuthority } from "./original-workspace-write.js";
import { decodePersistedSourceDocument } from "./source/source-document.js";
import { normalizeSourcePackageText } from "./source/source-package-input.js";
import { detectSourceTextByteEncoding } from "./source/source-text-signature.js";
import type { projectOriginalWorkspaceFile } from "./source/workspace-file-projection.js";
import {
  buildWorkspaceFileCatalog,
  createWorkspaceUploadProjector,
  literalResourceUnits,
  selectCurrentWorkspaceFiles,
  workspaceFileReplacementIdentity
} from "./workspace-file-catalog.js";
import type { WorkspaceFileChanges } from "./workspace-file-changes.js";
import type { createWorkspaceFileRuntime } from "./workspace-file-runtime.js";
import { requireWorkspace } from "./workspace-scope.js";
import type { XmlValidationContext } from "./xml/xml-source-validation.js";

type WorkspaceUploadsDependencies = {
  repository: Pick<FirstSliceRepository,
    | "getSourcePackageById"
    | "getWorkspaceFileVersion"
    | "readWorkspaceFileSnapshot"
    | "getTenantByKey"
    | "getWorkspaceByScope"
    | "listSourcePackagesByWorkspace"
    | "listWorkspaceActivityEventsByWorkspace"
  >;
  xmlValidationContext: XmlValidationContext;
  now: () => string;
  projectWorkspaceFile: typeof projectOriginalWorkspaceFile;
  dependencies: Pick<FirstSliceDependencies, "originalUiVersion">;
  workspaceFiles: Pick<ReturnType<typeof createWorkspaceFileRuntime>, "ensureAvailable">;
  requireLoginPassword: boolean;
  readWorkspaceZipEntry: (zip: Buffer, entry: ZipEntry, limit: number) => Buffer | null;
  uploadPhysicalWorkspaceFile: WorkspaceFileChanges["uploadPhysicalWorkspaceFile"];
};

export function createWorkspaceUploads(options: WorkspaceUploadsDependencies) {
  const {
    repository,
    xmlValidationContext,
    now,
    projectWorkspaceFile,
    workspaceFiles,
    dependencies,
    requireLoginPassword,
    readWorkspaceZipEntry,
    uploadPhysicalWorkspaceFile
  } = options;

  const workspaceArchives=createOriginalWorkspaceArchives({decode:decodePersistedSourceDocument,
    originalUiVersion:dependencies.originalUiVersion,
    entries:readZipEntries,read:readWorkspaceZipEntry,
    safe:isSafeRelativeArchivePath,normalize:normalizeZipEntryPath});

  type WorkspaceUploadScope = {tenantKey:string; workspaceKey:string};

  type WorkspaceUploadMember = {entryName:string; fileName:string; bytes:Uint8Array; archiveOrigin?:WorkspaceArchiveOrigin; rejectPackage?:boolean};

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
      multipart?:{authority?:OriginalWorkspaceWriteAuthority}):Promise<{entries: WorkspaceArchiveUploadReport['entries']; checked: CheckedWorkspaceRoots | undefined}> => {
    const authority=multipart?.authority;
    const entries:WorkspaceArchiveUploadReport['entries']=[];
    const project: ReturnType<typeof createWorkspaceUploadProjector> = members.length > 1 ? createWorkspaceUploadProjector(projectWorkspaceFile) : projectWorkspaceFile;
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
    const batch = candidates.length > 1 && repository.getWorkspaceFileVersion
      ? createWorkspaceUploadBatch(repository, workspace, xmlValidationContext.profile) : undefined;
    const {sourcePackages: initialSources, activityEvents: initialEvents} =
      await (batch?.read() ?? readUploadFiles(repository, workspace));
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
          {archiveOrigin:member.archiveOrigin, authority, batch, project, deferAvailability:true, includeXmlSyntaxDetails:true,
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
        batch?.invalidate();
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
    return {entries, checked:batch?.checked()};
  };

  const uploadWorkspaceFile = async (input: Parameters<ContentIntakePort['uploadWorkspaceFile']>[0]): Promise<UploadWorkspaceFileResult> => {
    if(typeof input.fileName!=='string'||!isWorkspaceArchive(input.fileName))return uploadPhysicalWorkspaceFile(input);
    const workspace=await requireWorkspace(repository,input.tenantKey,input.workspaceKey);
    assertWorkspaceUploadName(input.fileName);
    if(typeof input.sourceDocument!=='string')throw new FirstSliceError(400,'workspace_file_document_invalid','A workspace file requires a string or encoded bytes.');
    const mediaType=normalizeSourcePackageText(input.mediaType,'mediaType','source_package_media_type_required');
    const {sha256,members}=readWorkspaceArchiveMembers(archiveInput(workspace,input.fileName,mediaType,input.sourceDocument));
    const {entries,checked}=await uploadWorkspaceMembers(workspace,input,members);
    const report:WorkspaceArchiveUploadReport={fileName:input.fileName,sha256,
      importedCount:entries.filter(entry=>entry.status==='imported').length,
      replacedCount:entries.filter(entry=>entry.status==='replaced').length,
      rejectedCount:entries.filter(entry=>entry.status==='rejected').length,entries};
    return{sourcePackage:null,replacedSourcePackageId:null,importJob:null,stagedContentRelease:null,archiveReport:report,
      ...((report.importedCount+report.replacedCount)>0?{workspaceAvailability:await workspaceFiles.ensureAvailable(workspace,undefined,checked)}:{})};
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
    const {entries,checked}=await uploadWorkspaceMembers(workspace,scope,acceptedMembers,{authority:input.authority});
    const availability=entries.some(entry=>entry.status!=='rejected')?await workspaceFiles.ensureAvailable(workspace,input.authority,checked):null;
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

  return { uploadWorkspaceFile, uploadOriginalWorkspaceFiles };
}

export type WorkspaceUploads = ReturnType<typeof createWorkspaceUploads>;
