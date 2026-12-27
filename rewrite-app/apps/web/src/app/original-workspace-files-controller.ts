import {productionApiRoutes, resolveRoutePath, type DeleteSourcePackagesResponse,
  type GetWorkspaceFileCatalogResponse, type GetWorkspaceFileContextResponse,
  type PublicAdminRoleAssignment, type UploadWorkspaceFileResponse,
  type OriginalWorkspaceDependencyChoice, type OriginalWorkspaceDependencyChoicesResponse,
  type ResolveOriginalWorkspaceDependencyChoiceRequest, type ResolveOriginalWorkspaceDependencyChoiceResponse} from '@testcenter-rewrite-app/contracts';
import type {OriginalWorkspaceFileDeletionReport,OriginalWorkspaceUploadReport,WorkspaceCatalogFile,WorkspaceOverview,WorkspaceFileType,WorkspaceArchiveUploadReport,WorkspaceFileValidationReport} from '@testcenter-rewrite-app/domain';
import {workspaceFileTypes} from '@testcenter-rewrite-app/domain';
import type {ApiErrorLike} from './rewrite-app-api.service';

export type OriginalWorkspaceFilesScope = {token:string; tenantKey:string; workspaceKey:string; roles:PublicAdminRoleAssignment[];nativeRole?:'RO'|'RW';workspaceNumber?:string;adminUserId?:string};
export type OriginalWorkspaceUploadTransfer = {signal:AbortSignal;onProgress:(percent:number)=>void};
export type OriginalWorkspaceFilesTransport = <T>(method:string,path:string,body:unknown,token:string,
  upload?:OriginalWorkspaceUploadTransfer)=>Promise<T>;
export type OriginalWorkspaceFile = WorkspaceCatalogFile & {name:string; displayName:string; isChecked:boolean};
export type OriginalWorkspaceUpload = {name:string; type:string; read:()=>Promise<string>};
export type OriginalWorkspaceUploadResult = {name:string; status:'queued'|'uploading'|'completed'|'error'; message:string;publicationProblem?:string;archiveEntries?:WorkspaceArchiveUploadReport['entries'];validationReport?:WorkspaceFileValidationReport};
export type OriginalWorkspaceDependencyChoiceAction = {
  choice:OriginalWorkspaceDependencyChoice;
  isCurrent:()=>boolean;
  reread:()=>Promise<OriginalWorkspaceDependencyChoice|null>;
  save:(choice:OriginalWorkspaceDependencyChoice,selectedSourcePackageId:string)=>Promise<boolean>;
};
type NativeDeletionConflict = (error:ApiErrorLike,path:string,current:()=>boolean)=>void;
type FileDeletionNotice = {message:string;action:string};
type Owner = Pick<OriginalWorkspaceFilesScope,'token'|'tenantKey'|'workspaceKey'|'workspaceNumber'|'adminUserId'> & {epoch:number};
type FileTypePreferences = Pick<Storage,'getItem'|'setItem'|'removeItem'>;
const sameScope = (a:Owner,b:OriginalWorkspaceFilesScope):boolean =>
  a.token===b.token && a.tenantKey===b.tenantKey && a.workspaceKey===b.workspaceKey && a.workspaceNumber===b.workspaceNumber &&
  a.adminUserId===b.adminUserId;
const problemText = (error:unknown,fallback:string):string => {
  if (!error || typeof error!=='object')return fallback;
  const record=error as {message?:unknown;details?:{diagnostics?:Array<{severity?:unknown;message?:unknown}>}};
  const values=record.details?.diagnostics;
  const diagnostics=Array.isArray(values)?values.filter(row=>row && row.severity==='error' && typeof row.message==='string').map(row=>row.message as string):[];
  return diagnostics?.length ? diagnostics.join('\n') : typeof record.message==='string' ? record.message : fallback;
};
const isRejectedDependencyRoot = (file:OriginalWorkspaceFile):boolean =>
  file.status==='rejected' && (file.fileType==='Booklet' || file.fileType==='SysCheck');
const basename = (value:string):string => value.split(/[\\/]/).at(-1) ?? value;
const isFileType = (value:string):value is WorkspaceFileType => workspaceFileTypes.some(type=>type===value);
const noDependants:ReadonlySet<string>=new Set<string>();

/** Native file administration owns its exact login/workspace across every
 * await. Only the exact file-type preference is persisted, without selections or file data. */
export class OriginalWorkspaceFilesController {
  files:OriginalWorkspaceFile[]=[];
  fileTypeFilter:WorkspaceFileType|''='';
  dependencySizesCalculated=false;
  overview:Pick<WorkspaceOverview,'tenant'|'workspace'>|null=null;
  busy=false;
  problem='';
  notice:FileDeletionNotice|null=null;
  uploads:OriginalWorkspaceUploadResult[]=[];
  nativeUploadProgress:number|null=null;
  selectedRowId='';
  deletionReport:DeleteSourcePackagesResponse['report']|OriginalWorkspaceFileDeletionReport|null=null;
  private epoch=0;
  private deletionRetry?:{paths:string[];expectedSourcePackageIds:(string|null)[]};
  private owner:Owner|null=null;
  private uploadAbort:AbortController|null=null;
  private catalogAfterWrite:Promise<boolean>|null=null;
  private destroyed=false;
  private sort={active:'name',direction:'asc'};
  private choiceRead=0;
  private choices:OriginalWorkspaceDependencyChoice[]=[];
  private grouped=new Map<WorkspaceFileType,{source:OriginalWorkspaceFile[];rows:OriginalWorkspaceFile[]}>();
  private readonly dependantsById=new Map<string,Set<string>>();
  constructor(private readonly transport:OriginalWorkspaceFilesTransport,
    private readonly current:()=>OriginalWorkspaceFilesScope,private readonly changed:()=>void,
    private readonly uploadSettled:()=>void=()=>{},
    private readonly fileTypePreferences:(()=>FileTypePreferences)|null=()=>globalThis.localStorage,
    readonly originalVersion?:'19.0'|'19.2') {}
  get fileTypeFilterEnabled():boolean { return this.fileTypePreferences!==null; }
  private owns(owner:Owner):boolean {
    return !this.destroyed && this.owner===owner && owner.epoch===this.epoch &&
      !!owner.token && sameScope(owner,this.current());
  }
  private path(owner:Owner,route:string,sourcePackageId?:string):string {
    return resolveRoutePath(route,{tenantKey:owner.tenantKey,workspaceKey:owner.workspaceKey,...(sourcePackageId?{sourcePackageId}:{})});
  }
  private async request<T>(owner:Owner,method:string,route:string,body?:unknown):Promise<T> {
    if(!this.owns(owner))throw Error('Die Anmeldung oder der Arbeitsbereich hat sich geändert.');
    let result:T;
    try{result=await this.transport<T>(method,this.path(owner,route),body,owner.token);}
    finally{
      // Public installation state belongs to the application, including when
      // an upload fails or its old workspace view retires before the response.
      if(method==='POST'&&route===productionApiRoutes.workspace.uploadWorkspaceFile)this.uploadSettled();
    }
    if(!this.owns(owner))throw Error('Die Anmeldung oder der Arbeitsbereich hat sich geändert.');
    return result;
  }
  get canWrite():boolean {
    if(!this.owner || !this.owns(this.owner) || !this.overview)return false;
    const {tenant,workspace}=this.overview;
    const {roles,nativeRole}=this.current();
    if(nativeRole==='RO')return false;
    return roles.some(role=>
      (!nativeRole && (role.role==='platform_admin' ||
        role.role==='tenant_admin' && role.tenantId===tenant.tenantId)) ||
      (role.role==='workspace_admin' && role.workspaceId===workspace.workspaceId &&
        role.tenantId===tenant.tenantId && (role.accessMode==='read_write' ||
          (nativeRole==='RW' && role.accessMode===undefined)))
    );
  }
  private canChooseDependency(owner:Owner):boolean {
    return !!owner.workspaceNumber && this.owns(owner) && this.current().nativeRole==='RW' && this.canWrite;
  }
  private clearDependencyChoices():void {
    this.choiceRead++;
    this.choices=[];
  }
  private async readDependencyChoices(owner:Owner):Promise<OriginalWorkspaceDependencyChoice[]> {
    if(!this.canChooseDependency(owner))return [];
    const read=++this.choiceRead;
    const path='/workspace/'+encodeURIComponent(owner.workspaceNumber!)+'/dependency-choices';
    const result=await this.transport<OriginalWorkspaceDependencyChoicesResponse>('GET',path,undefined,owner.token);
    if(!this.canChooseDependency(owner) || read!==this.choiceRead)return [];
    this.choices=Array.isArray(result?.choices)?result.choices:[];
    this.changed();
    return this.choices;
  }
  dependencyChoicesFor(file:OriginalWorkspaceFile):OriginalWorkspaceDependencyChoice[] {
    const owner=this.owner;
    if(!owner || !this.canChooseDependency(owner) || this.busy || !isRejectedDependencyRoot(file))return [];
    return this.choices.filter(choice=>choice.rootSourcePackageId===file.sourcePackageId && choice.rootFileName===file.fileName);
  }
  captureDependencyChoice(file:OriginalWorkspaceFile,choice:OriginalWorkspaceDependencyChoice):OriginalWorkspaceDependencyChoiceAction|null {
    const owner=this.owner;
    if(!owner || !this.files.includes(file) || !this.dependencyChoicesFor(file).includes(choice))return null;
    const path='/workspace/'+encodeURIComponent(owner.workspaceNumber!)+'/dependency-choices';
    const isCurrent=()=>this.canChooseDependency(owner);
    const matchesChoice=(item:OriginalWorkspaceDependencyChoice)=>item.rootSourcePackageId===choice.rootSourcePackageId && item.rootFileName===choice.rootFileName &&
      item.referencingFileName===choice.referencingFileName && item.dependencyReference===choice.dependencyReference;
    const forgetChoice=()=>{
      this.choiceRead++;
      this.choices=this.choices.filter(item=>!matchesChoice(item));
      this.changed();
    };
    return {
      choice,isCurrent,
      reread:async()=> {
        const choices=await this.readDependencyChoices(owner);
        return choices.find(matchesChoice)??null;
      },
      save:async(snapshot,selectedSourcePackageId)=> {
        if(!isCurrent() || this.busy || !matchesChoice(snapshot) || !this.choices.includes(snapshot) ||
            !snapshot.candidates.some(candidate=>candidate.sourcePackageId===selectedSourcePackageId && candidate.compatible))return false;
        forgetChoice();
        const body:ResolveOriginalWorkspaceDependencyChoiceRequest={
          rootSourcePackageId:snapshot.rootSourcePackageId,importJobId:snapshot.importJobId,
          revision:snapshot.revision,selectedSourcePackageId
        };
        await this.transport<ResolveOriginalWorkspaceDependencyChoiceResponse>('POST',path,body,owner.token);
        if(!isCurrent())return false;
        await this.refresh();
        return isCurrent();
      }
    };
  }
  get hasDeletionSelection():boolean { return !!this.deletionRetry || this.selected.length>0; }
  get selected():OriginalWorkspaceFile[] { return this.files.filter(file=>file.isChecked); }
  get loadingFiles():boolean { return this.busy && this.nativeUploadProgress===null; }
  get canSelectUpload():boolean {
    return this.canWrite && !this.uploads.length && (!this.busy || this.catalogAfterWrite!==null);
  }
  get canDismissUploadReport(): boolean {
    return this.uploads.length > 0 && !this.uploads.some(row=>row.status==='queued') && (!this.busy ||
      (this.uploadAbort !== null && this.nativeUploadProgress === null));
  }
  get dependencyRowIds():ReadonlySet<string> {
    return this.dependantsById.get(this.selectedRowId) ?? noDependants;
  }
  isUnused(file:OriginalWorkspaceFile):boolean {
    // Above the catalog limit an empty list means the graph is unknown.
    return this.dependencySizesCalculated && file.fileType!=='Testtakers' && file.fileType!=='SysCheck' &&
      !this.dependantsById.has(file.sourcePackageId);
  }
  private replaceFiles(files:OriginalWorkspaceFile[],calculated:boolean):void {
    this.files=files;
    this.grouped.clear();
    this.selectedRowId='';
    this.dependencySizesCalculated=calculated;
    this.dependantsById.clear();
    if(!calculated)return;
    // Build the reverse lookup once, instead of scanning the whole list
    // for every file on each change detection cycle.
    for(const file of files){
      for(const {sourcePackageId} of file.dependencies){
        let dependants=this.dependantsById.get(sourcePackageId);
        if(!dependants){
          dependants=new Set<string>();
          this.dependantsById.set(sourcePackageId,dependants);
        }
        dependants.add(file.sourcePackageId);
      }
    }
  }
  rows(type:WorkspaceFileType):OriginalWorkspaceFile[] {
    const cached=this.grouped.get(type);if(cached?.source===this.files)return cached.rows;
    const rows=this.files.filter(file=>file.fileType===type);this.grouped.set(type,{source:this.files,rows});return rows;
  }
  private fileTypePreferenceKey(owner:Owner):string|null {
    if(!owner.workspaceNumber || !owner.adminUserId || !this.overview)return null;
    const {tenant,workspace}=this.overview;
    return 'testcenter.workspace-file-type.'+JSON.stringify([owner.adminUserId,tenant.tenantId,workspace.workspaceId]);
  }
  private restoreFileTypeFilter(owner:Owner):void {
    const key=this.fileTypePreferenceKey(owner);
    if(!key || !this.fileTypePreferences)return;
    try{
      const stored=this.fileTypePreferences()?.getItem(key) ?? '';
      if(isFileType(stored))this.fileTypeFilter=stored;
    }catch{/* The filter remains usable if browser storage is unavailable. */}
  }
  setFileTypeFilter(value:string):void {
    const owner=this.owner;
    if(!this.fileTypePreferences || !owner?.workspaceNumber || !this.owns(owner) || !this.overview || this.busy ||
      this.fileTypeFilter===value || value!=='' && !isFileType(value))return;
    this.deletionRetry=undefined;
    this.fileTypeFilter=value;
    if(this.fileTypeFilter){
      for(const file of this.files){
        if(file.fileType===this.fileTypeFilter)continue;
        file.isChecked=false;
        if(file.sourcePackageId===this.selectedRowId)this.selectedRowId='';
      }
    }
    const key=this.fileTypePreferenceKey(owner);
    if(key){
      try{
        const storage=this.fileTypePreferences();
        if(value)storage?.setItem(key,value);else storage?.removeItem(key);
      }catch{/* The in-memory choice still applies on this view. */}
    }
    this.changed();
  }
  checkAll(type:WorkspaceFileType,checked:boolean):void {
    if(this.loadingFiles || !this.owner || !this.owns(this.owner) || this.fileTypeFilter && this.fileTypeFilter!==type)return;
    this.deletionRetry=undefined;
    this.rows(type).forEach(file=>file.isChecked=checked);this.changed();
  }
  check(file:OriginalWorkspaceFile,checked:boolean):void {
    if(this.loadingFiles || !this.owner || !this.owns(this.owner) || !this.files.includes(file) ||
      this.fileTypeFilter && this.fileTypeFilter!==file.fileType)return;
    this.deletionRetry=undefined;
    file.isChecked=checked;this.changed();
  }
  selectRow(file:OriginalWorkspaceFile):void {
    if(!this.owner || !this.owns(this.owner) || !this.files.includes(file))return;
    this.selectedRowId=this.selectedRowId===file.sourcePackageId?'':file.sourcePackageId;this.changed();
  }
  setSort(active:string,direction:string):void { this.sort={active,direction};this.order();this.changed(); }
  private order():void {
    this.grouped.clear();
    const direction=this.sort.direction==='asc'?1:-1;
    this.files.sort((a,b)=>{
      const key=this.sort.active;
      if(key==='name')return a.name.localeCompare(b.name)*direction;
      const left=key==='size'?a.fileSizeBytes??0:key==='checked'?Number(a.isChecked):Date.parse(a.uploadedAt);
      const right=key==='size'?b.fileSizeBytes??0:key==='checked'?Number(b.isChecked):Date.parse(b.uploadedAt);
      return (left<right?-1:1)*direction;
    });
  }
  private async load(owner:Owner,restoreTypeFilter=false):Promise<void> {
    this.deletionRetry=undefined;
    this.clearDependencyChoices();
    const view = this.originalVersion ? '?view=original-workspace-files' : '';
    const [response,catalog]=await Promise.all([
      this.request<GetWorkspaceFileContextResponse>(owner,'GET',productionApiRoutes.workspace.getWorkspaceOverview+view),
      this.request<GetWorkspaceFileCatalogResponse>(owner,'GET',productionApiRoutes.workspace.getWorkspaceFileCatalog+view)
    ]);
    if(!this.owns(owner))return;
    if(response.workspaceOverview.tenant.tenantKey!==owner.tenantKey || response.workspaceOverview.workspace.workspaceKey!==owner.workspaceKey ||
      response.workspaceOverview.workspace.tenantId!==response.workspaceOverview.tenant.tenantId)throw Error('Der Arbeitsbereich konnte nicht zugeordnet werden.');
    this.overview=response.workspaceOverview;
    if(restoreTypeFilter)this.restoreFileTypeFilter(owner);
    // Keep the native download name separate from the recorded paths shown for collisions.
    const paths=new Map<string,string|null>();
    for(const file of catalog.items){
      const key=file.fileType+'/'+basename(file.fileName);
      const prior=paths.get(key);
      paths.set(key,prior===undefined || prior===file.fileName ? file.fileName : null);
    }
    this.replaceFiles(catalog.items.map(file=>{
      const name=basename(file.fileName);
      const displayName=paths.get(file.fileType+'/'+name)===null ? file.fileName : name;
      return {...file,name,displayName,isChecked:false};
    }),catalog.dependencySizesCalculated);
    this.order();
    if(this.files.some(isRejectedDependencyRoot))void this.readDependencyChoices(owner).catch(()=>{});
  }
  async connect(loadFiles=true):Promise<void> {
    this.deletionRetry=undefined;
    this.catalogAfterWrite=null;
    this.uploadAbort?.abort();
    this.uploadAbort=null;
    const scope=this.current();this.epoch++;
    const owner={epoch:this.epoch,token:scope.token,tenantKey:scope.tenantKey,workspaceKey:scope.workspaceKey,
      workspaceNumber:scope.workspaceNumber,adminUserId:scope.adminUserId};
    this.owner=loadFiles?owner:null;
    this.clearDependencyChoices();
    this.replaceFiles([],false);this.fileTypeFilter='';this.overview=null;this.uploads=[];this.nativeUploadProgress=null;this.deletionReport=null;this.problem='';this.notice=null;
    this.busy=loadFiles && !!owner.token && !!owner.tenantKey && !!owner.workspaceKey;this.changed();
    if(!this.busy)return;
    try { await this.load(owner,true); }
    catch(error) {if(this.owns(owner))this.problem=problemText(error,'Dateien konnten nicht geladen werden.');}
    finally {if(this.owns(owner)){this.busy=false;this.changed();}}
  }
  async refresh():Promise<void> {
    const owner=this.owner;if(!owner || !this.owns(owner) || this.busy)return;
    this.busy=true;this.problem='';this.changed();
    try {await this.load(owner);}catch(error){if(this.owns(owner))this.problem=problemText(error,'Dateien konnten nicht geladen werden.');}
    finally{if(this.owns(owner)){this.busy=false;this.changed();}}
  }
  async upload(files:OriginalWorkspaceUpload[]):Promise<void> {
    const owner=this.owner;if(!owner || !this.owns(owner) || !this.canWrite || this.busy || !files.length)return;
    this.busy=true;this.problem='';this.notice=null;this.uploads=files.map(file=>({name:file.name,status:'queued',message:''}));this.changed();
    try {
      for(let index=0;index<files.length;index++) {
        if(!this.owns(owner))return;
        if(!this.canWrite){this.cancelPendingUploads();return;}
        const file=files[index]!,row=this.uploads[index]!;row.status='uploading';this.changed();
        try {
          const sourceDocument=await file.read();
          if(!this.owns(owner))return;
          if(!this.canWrite){this.cancelPendingUploads();return;}
          const result=await this.request<UploadWorkspaceFileResponse>(owner,'POST',productionApiRoutes.workspace.uploadWorkspaceFile,
            {fileName:file.name,mediaType:file.type||'application/octet-stream',sourceDocument});
          if(result.archiveReport){
            const report=result.archiveReport;
            const availability=result.workspaceAvailability?.status;
            row.status=report.rejectedCount||availability==='failed'||availability==='conflict'?'error':'completed';row.archiveEntries=[...report.entries].sort((a,b)=>a.entryName<b.entryName?-1:a.entryName>b.entryName?1:0);
            row.message=`${report.importedCount+report.replacedCount} Datei${report.importedCount+report.replacedCount===1?'':'en'} importiert, ${report.rejectedCount} abgewiesen.`;
            if(availability==='failed')row.publicationProblem='Die Bereitstellung für Teilnehmende ist fehlgeschlagen.';
            if(availability==='conflict')row.publicationProblem='Gleichzeitige Änderungen haben die Bereitstellung verhindert.';
            if(row.publicationProblem)row.message+=' '+row.publicationProblem;
            this.changed();continue;
          }
          const availability=result.workspaceAvailability?.status;
          row.status=result.importJob?.status==='failed' || availability==='failed' || availability==='conflict'?'error':'completed';
          row.message=result.importJob?.status==='failed'?'Import fehlgeschlagen.':
            availability==='failed'?'Datei gespeichert. Die Bereitstellung für Teilnehmende ist fehlgeschlagen.':
            availability==='conflict'?'Datei gespeichert. Gleichzeitige Änderungen haben die Bereitstellung verhindert.':
            result.replacedSourcePackageId?'Datei aktualisiert.':'Datei hochgeladen.';
        } catch(error) {
          if(!this.owns(owner))return;
          row.status='error';row.message=problemText(error,'Hochladen fehlgeschlagen.');
        }
        this.changed();
      }
      if(this.owns(owner))await this.load(owner);
    } catch(error){if(this.owns(owner))this.problem=problemText(error,'Dateien konnten nicht aktualisiert werden.');}
    finally{if(this.owns(owner)){this.busy=false;this.changed();}}
  }
  // IQB accepts a new file choice as soon as the preceding report has
  // closed. Keep one choice visible but defer sending it until both reads
  // have succeeded and the same writable workspace is still open.
  async chooseNativeFiles(files:File[]):Promise<void> {
    const owner=this.owner, before=this.overview;
    if(!owner?.workspaceNumber || !before || !files.length || !this.canSelectUpload)return;
    const refresh=this.catalogAfterWrite;
    if(refresh){
      const waiting:OriginalWorkspaceUploadResult[]=files.map(file=>({name:file.name,status:'queued',message:''}));
      this.uploads=waiting;
      this.changed();
      const refreshed=await refresh;
      if(!this.owns(owner) || this.uploads!==waiting)return;
      if(!refreshed || this.busy || !this.canWrite ||
         this.overview?.tenant.tenantId!==before.tenant.tenantId ||
         this.overview.workspace.workspaceId!==before.workspace.workspaceId){
        this.uploads=waiting.map(row=>({...row,status:'error',
          message:'Datei nicht hochgeladen. Bitte prüfen Sie den Arbeitsbereich und wählen Sie die Datei erneut aus.'}));
        this.changed();
        return;
      }
    }
    await this.uploadNative(files);
  }
  private refreshAfterWrite(owner:Owner):Promise<void> {
    const read=this.load(owner);
    if(owner.workspaceNumber)this.catalogAfterWrite=read.then(()=>true,()=>false);
    this.changed();
    return read;
  }
  private discardStaleCatalog(message:string):void {
    // Neither a failed refresh nor a stale confirmation should leave
    // actions available for old file identities.
    this.deletionRetry=undefined;
    this.clearDependencyChoices();
    this.replaceFiles([],false);
    this.overview=null;
    this.problem=message;
  }
  async uploadNative(files:File[]):Promise<void> {
    const owner=this.owner;
    if(!owner?.workspaceNumber || !this.owns(owner) || !this.canWrite || this.busy || !files.length)return;
    this.busy=true;this.problem='';this.notice=null;
    this.uploads=files.map(file=>({name:file.name,status:'uploading',message:''}));
    this.nativeUploadProgress=0;
    const abort=this.uploadAbort=new AbortController();
    this.changed();
    const form=new FormData();
    for(const file of files)form.append('fileforvo[]',file);
    form.append('ws','workspace');
    try {
      const path='/workspace/'+encodeURIComponent(owner.workspaceNumber)+'/file';
      const report=await this.transport<OriginalWorkspaceUploadReport>('POST',path,form,owner.token,{
        signal:abort.signal,
        onProgress:percent=>{
          if(abort.signal.aborted || !this.owns(owner) || this.nativeUploadProgress===null || !Number.isFinite(percent))return;
          const next=Math.min(100,Math.floor(percent));
          if(next<=this.nativeUploadProgress)return;
          this.nativeUploadProgress=next;
          this.changed();
        }
      });
      if(!this.owns(owner))return;
      this.uploads=Object.entries(report).sort(([a],[b])=>a<b?-1:a>b?1:0)
        .map(([name,reportRow])=>{
          const validationReport=Array.isArray(reportRow)?{}:reportRow;
          return {name,status:validationReport.error?.length?'error':'completed',message:'',validationReport};
        });
      this.nativeUploadProgress=null;
      try { await this.refreshAfterWrite(owner); }
      catch { if(this.owns(owner))this.discardStaleCatalog('Der Upload ist abgeschlossen. Die Dateiliste konnte nicht aktualisiert werden.'); }
    } catch(error) {
      if(this.owns(owner)){
        this.uploads=[{name:'Upload',status:'error',message:'',validationReport:{error:[problemText(error,'Hochladen fehlgeschlagen.')]}}];
      }
    } finally {
      this.uploadSettled();
      if(this.owns(owner)){this.catalogAfterWrite=null;this.uploadAbort=null;this.nativeUploadProgress=null;this.busy=false;this.changed();}
    }
  }
  private cancelPendingUploads():void {
    for(const row of this.uploads)if(row.status==='queued' || row.status==='uploading'){
      row.status='error';row.message='Hochladen abgebrochen. Die Berechtigung hat sich geändert.';
    }
  }
  clearUploads(): (() => boolean) | null {
    if (!this.canDismissUploadReport) return null;
    const owner = this.owner;
    this.uploads = [];
    this.changed();
    return owner ? () => this.owner === owner && this.canWrite : null;
  }
  captureDeletion():{confirm:(onConflict?:NativeDeletionConflict,onReport?:(notice:FileDeletionNotice)=>void)=>Promise<boolean>;count:number}|null {
    const owner=this.owner,catalog=this.files,files=this.selected;
    const selected=files.map(file=>({sourcePackageId:file.sourcePackageId,confirmation:file.fileName}));
    const retry=files.length?undefined:this.deletionRetry;
    const nativePaths=retry?.paths ?? (owner?.workspaceNumber&&files.every(file=>this.hasNativeNamedAddress(file))
      ?files.map(file=>file.fileType+'/'+file.name):null);
    if(!owner || !this.owns(owner) || !this.canWrite || this.busy || (!selected.length && !retry))return null;
    const nativePath=nativePaths?'/workspace/'+encodeURIComponent(owner.workspaceNumber!)+'/files':null;
    let used=false;
    return {count:retry?.paths.length ?? selected.length,confirm:async (onConflict,onReport)=>{
      if(used || !this.owns(owner) || !this.canWrite || this.busy ||
        (retry && this.deletionRetry!==retry) ||
        this.files!==catalog ||
        this.fileTypeFilter && files.some(file=>file.fileType!==this.fileTypeFilter))return false;
      let nextRetry:typeof this.deletionRetry;
      this.deletionRetry=undefined;
      used=true;this.busy=true;this.problem='';this.notice=null;this.changed();
      try {
        const messages=[];
        if(nativePath && nativePaths){
          // A second writer may replace a same-name resource even before
          // the first confirmation. Bind the entire selection in path order.
          const ids=retry?.expectedSourcePackageIds ?? selected.map(file=>file.sourcePackageId);
          const body={f:nativePaths,expectedSourcePackageIds:ids};
          const report=await this.transport<OriginalWorkspaceFileDeletionReport>('DELETE',nativePath,body,owner.token);
          if(!this.owns(owner))return false;
          this.deletionReport=report;
          if(report.deleted.length)messages.push(`${report.deleted.length} Dateien erfolgreich gelöscht.`);
          if(report.was_used.length && !report.error.length && !report.not_allowed.length && !report.incorrect_path.length){
            const usedPaths=new Set(report.was_used);
            nextRetry={paths:nativePaths,expectedSourcePackageIds:nativePaths.map((path,i)=>usedPaths.has(path)?ids[i]!:null)};
          }
          if(report.not_allowed.length)messages.push(`${report.not_allowed.length} Dateien konnten nicht gelöscht werden.`);
          if(report.was_used.length)messages.push(`${report.was_used.length} Dateien werden von anderen verwendet und wurden nicht gelöscht.`);
        }else{
          const {report}=await this.request<DeleteSourcePackagesResponse>(owner,'POST',productionApiRoutes.workspace.deleteSourcePackages,{items:selected});
          this.deletionReport=report;
          if(report.deleted.length)messages.push(`${report.deleted.length} Dateien erfolgreich gelöscht.`);
          if(report.notAllowed.length)messages.push(`${report.notAllowed.length} Dateien konnten nicht gelöscht werden.`);
          if(report.wasUsed.length)messages.push(`${report.wasUsed.length} Dateien werden von anderen verwendet und wurden nicht gelöscht.`);
          if(report.didNotExist.length)messages.push(`${report.didNotExist.length} Dateien existieren nicht mehr.`);
          if(report.errors.length)messages.push(`${report.errors.length} Dateien konnten wegen eines Fehlers nicht gelöscht werden.`);
        }
        // IQB shows the server's deletion report before refreshing the list.
        // The next selection may wait, but no new write starts here.
        if(messages.length){
          this.notice={message:messages.join('<br>'),action:messages.length>1?'Achtung':''};
          onReport?.(this.notice);
        }
        try {
          await this.refreshAfterWrite(owner);
        } catch {
          if(!this.owns(owner))return false;
          this.discardStaleCatalog('Der Löschvorgang ist abgeschlossen. Die Dateiliste konnte nicht aktualisiert werden.');
          return true;
        }
        if(this.owns(owner) && this.canWrite)this.deletionRetry=nextRetry;
        return true;
      } catch(error){
        if(!this.owns(owner))return false;
        const failure=error as ApiErrorLike|null;
        if(nativePath && failure?.statusCode===409 && failure.error==='original_workspace_file_selection_stale'){
          this.deletionReport=null;
          this.discardStaleCatalog('Die Auswahl hat sich geändert. Es wurde keine Datei gelöscht. Laden Sie die Liste neu und wählen Sie die Dateien erneut aus.');
        }else if(nativePath && failure?.statusCode===409 && failure.response && onConflict){
          onConflict(failure,nativePath,()=>this.owns(owner));
        }else{
          this.problem=problemText(error,'Löschen fehlgeschlagen.');
        }
        return false;
      }
      finally{if(this.owns(owner)){this.catalogAfterWrite=null;this.busy=false;this.changed();}}
    }};
  }
  private hasNativeNamedAddress(file:OriginalWorkspaceFile):boolean {
    // When the catalogue contains several revisions, a row action must use
    // its source ID. The native name always addresses the published revision.
    return file.fileType!=='Package' && !this.files.some(candidate =>
      candidate!==file && candidate.fileType===file.fileType && candidate.name===file.name);
  }
  captureDownload(file:OriginalWorkspaceFile):{path:string;name:string;headers:Record<string,string>;current:()=>boolean}|null {
    const owner=this.owner;if(!owner || !this.owns(owner) || !this.files.includes(file))return null;
    if (owner.workspaceNumber && this.hasNativeNamedAddress(file)) {
      // The native address resolves the published file when the operator clicks,
      // including a revision published since this tab last loaded the catalog.
      const path='/workspace/'+encodeURIComponent(owner.workspaceNumber)+'/file/'+
        encodeURIComponent(file.fileType)+'/'+encodeURIComponent(file.name);
      return {path,name:file.name,headers:{AuthToken:owner.token},current:()=>this.owns(owner)};
    }
    const path=this.path(owner,productionApiRoutes.workspace.downloadWorkspaceFile,file.sourcePackageId);
    return {path,name:file.name,headers:{authorization:'Bearer '+owner.token},current:()=>this.owns(owner)};
  }
  destroy():void {
    this.deletionRetry=undefined;
    this.catalogAfterWrite=null;
    this.destroyed=true;this.epoch++;this.owner=null;
    this.clearDependencyChoices();
    this.uploadAbort?.abort();this.uploadAbort=null;
    this.replaceFiles([],false);this.overview=null;this.uploads=[];this.nativeUploadProgress=null;this.deletionReport=null;this.busy=false;this.problem='';this.notice=null;
    this.changed();
  }
}
