import {MAX_DELETED_RESULT_GROUPS, MAX_SELECTED_RESULT_GROUPS, type OriginalGroupResult} from '@testcenter-rewrite-app/contracts/original-group-results';
import type {OriginalAdminTestSession} from '@testcenter-rewrite-app/contracts/original-test-administration';
import type {WorkspaceDetailedResponse} from '@testcenter-rewrite-app/domain';
import type {OriginalWorkspaceResultsMethod, OriginalWorkspaceResultsTransport} from './original-workspace-results-http';
import {originalAdministrationId} from './original-administration-wire';
import {readOriginalGroupResultRows} from './original-group-result-rows';

export type OriginalResultsView='results'|'tests';
export type OriginalResultsScope={token:string;tenantKey:string;workspaceKey:string;view:OriginalResultsView};
export type OriginalResultRow=OriginalGroupResult&{checked:boolean;displayLabel:string};
export type OriginalTestRow=OriginalAdminTestSession&{checked:boolean};
type Owner=OriginalResultsScope&{epoch:number;abort:AbortController};
type DeletionOutcome='deleted'|'failed'|'stale';
type ReportType='response'|'log'|'review'|'archive';
export type AnswerRow=Pick<WorkspaceDetailedResponse,'loginKey'|'participantSessionId'|'testRunId'|'bookletKey'|'unitKey'|'response'>;
const csvNames={response:'responses',log:'logs',review:'reviews'};
// Leave space for the origin and intermediary path prefixes on deployments
// that limit the HTTP request line. URLSearchParams encodes names as ASCII.
const reportQueryBudget=4096;
const object=(v:unknown):v is Record<string,unknown>=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const problem=(e:unknown)=>e instanceof Error?e.message:'Die Ergebnisverwaltung konnte nicht geladen werden.';
const workspacePath=(scope:OriginalResultsScope)=>
 '/api/v1/tenants/'+encodeURIComponent(scope.tenantKey)+'/workspaces/'+encodeURIComponent(scope.workspaceKey);
// Canonical endpoints trim group keys. An empty or altered filter must never
// turn a selection into a workspace-wide export or target a different group.
const exactGroupKey=(key:string)=>key.length>0&&key===key.trim();

/** One view owns its token, canonical scope, native identity and selection.
 * A retained dialog or reply cannot act after any of them changes. */
export class OriginalWorkspaceResultsController {
 rows:OriginalResultRow[]=[];
 groups:Array<{name:string;rows:OriginalTestRow[]}>=[];
 includesCanonical=false;
 details:{group:OriginalResultRow;items:AnswerRow[]|null;problem:string}|null=null;
 busy=false;loaded=false;problem='';notice='';role:''|'RO'|'RW'='';
 private nativeId='';private epoch=0;private owner:Owner|null=null;private destroyed=false;private selection=0;
 private readonly groupSelection=new Set<OriginalResultRow>();
 private testSort={active:'name',direction:'asc'};
 constructor(private readonly transport:OriginalWorkspaceResultsTransport,private readonly current:()=>OriginalResultsScope,
  private readonly changed:()=>void){}
 private owns(o:Owner):boolean {
  const s=this.current();return !this.destroyed&&this.owner===o&&o.epoch===this.epoch&&!o.abort.signal.aborted&&!!o.token&&
   s.token===o.token&&s.tenantKey===o.tenantKey&&s.workspaceKey===o.workspaceKey&&s.view===o.view;
 }
 private async request(o:Owner,method:OriginalWorkspaceResultsMethod,path:string,body?:unknown,binary=false):Promise<unknown>{
  if(!this.owns(o))throw Error('Die Anmeldung oder der Arbeitsbereich hat sich geändert.');
  const value=await this.transport(method,path,body,o.token,o.abort.signal,binary);
  if(!this.owns(o))throw Error('Die Anmeldung oder der Arbeitsbereich hat sich geändert.');return value;
 }
 private clear():void{
  this.groupSelection.clear();this.rows=[];this.groups=[];this.details=null;this.includesCanonical=false;
  this.selection++;this.loaded=false;
 }
 async connect():Promise<void>{
  this.owner?.abort.abort();const s=this.current();
  if(this.owner?.view!==s.view)this.testSort={active:'name',direction:'asc'};
  const o={...s,epoch:++this.epoch,abort:new AbortController()};this.owner=o;
  this.clear();this.nativeId='';this.role='';this.problem='';this.notice='';
  this.busy=!!s.token&&!!s.tenantKey&&!!s.workspaceKey;this.changed();if(!this.busy)return;
  try{
   const context=await this.request(o,'GET',workspacePath(o)+'/original-administration');
   if(!object(context)||typeof context['workspaceId']!=='string'||context['role']!=='RO'&&context['role']!=='RW')throw Error('Ungültiger Arbeitsbereich.');
   this.nativeId=originalAdministrationId(context['workspaceId']);this.role=context['role'];await this.load(o);
  }catch(e){if(this.owns(o)){this.nativeId='';this.role='';this.problem=problem(e);}}
  finally{if(this.owns(o)){this.busy=false;this.changed();}}
 }
 private async load(o:Owner):Promise<void>{
  const data=await this.request(o,'GET','/workspace/'+this.nativeId+(o.view==='results'?'/results?view=complete':'/responses/detailed'));
  if(o.view==='results'){
   if(!object(data)||typeof data['includesCanonical']!=='boolean')throw Error('Ungültige Ergebnisgruppen.');
   this.includesCanonical=data['includesCanonical'];
   const rows=readOriginalGroupResultRows(data['items']);
   const repeatedLabels=new Set<string>();
   if(this.includesCanonical){
    const seenLabels=new Set<string>();
    for(const row of rows){
     if(seenLabels.has(row.groupLabel))repeatedLabels.add(row.groupLabel);
     seenLabels.add(row.groupLabel);
    }
   }
   this.rows=rows.map(row=>({
    ...row,checked:false,
    displayLabel:repeatedLabels.has(row.groupLabel)?row.groupLabel+' ('+row.groupName+')':row.groupLabel
   }));
  }else{
   // PHP emits [] for empty results and a JSON array for contiguous numeric
   // group keys. Entries also handle __proto__ without using object assignment.
   if(!object(data)&&!Array.isArray(data))throw Error('Ungültige Test-Sessions.');
   this.groups=Object.entries(data).map(([name,rows])=>{
    if(!Array.isArray(rows))throw Error('Ungültige Test-Gruppe.');
    return {name,rows:rows.map(row=>{
     if(!object(row)||!['loginName','groupName','groupLabel','code','nameSuffix','bookletName','bookletLabel'].every(k=>typeof row[k]==='string')||row['groupName']!==name)throw Error('Ungültige Test-Session.');
     return {...row,checked:false} as OriginalTestRow;
    })};
   }).filter(group=>group.rows.length);
  }
  this.orderTests();this.selection++;this.loaded=true;
 }
 setTestSort(active:string,direction:string):void{
  if(!this.owner||!this.owns(this.owner)||this.owner.view!=='tests'||this.busy)return;
  this.testSort={active,direction};this.orderTests();this.changed();
 }
 private orderTests():void{
  const key=this.testSort.active==='login'?'loginName':this.testSort.active==='code'?'code':this.testSort.active==='booklet'?'bookletName':null;
  if(!key)return;const direction=this.testSort.direction==='asc'?1:-1;
  for(const group of this.groups)group.rows.sort((a,b)=>a[key].localeCompare(b[key])*direction);
 }
 get canWrite():boolean{return !!this.owner&&this.owns(this.owner)&&this.loaded&&this.role==='RW';}
 get selectedGroups():OriginalResultRow[]{return [...this.groupSelection];}
 get selectedTests():OriginalTestRow[]{return this.groups.flatMap(group=>group.rows.filter(row=>row.checked));}
 get selectedCount():number{return this.owner?.view==='results'?this.selectedGroups.length:this.selectedTests.length;}
 get deletionProblem():string{
  if(!this.includesCanonical||!this.canWrite)return '';
  if(this.groupSelection.size>MAX_DELETED_RESULT_GROUPS)return `Es können höchstens ${MAX_DELETED_RESULT_GROUPS} Gruppen auf einmal gelöscht werden.`;
  if(this.selectedGroups.some(row=>!exactGroupKey(row.groupName)))return 'Die Gruppen-IDs sind nicht eindeutig. Wählen Sie andere Gruppen aus.';
  return '';
 }
 check(row:OriginalResultRow|OriginalTestRow,checked:boolean):void{
  if(this.busy||!this.owner||!this.owns(this.owner)||![...this.rows,...this.groups.flatMap(g=>g.rows)].includes(row))return;
  if(this.owner.view==='results')this.setGroupChecked(row as OriginalResultRow,checked);
  else row.checked=checked;
  this.selection++;this.changed();
 }
 checkAll(checked:boolean,groupName?:string):void{
  if(this.busy||!this.owner||!this.owns(this.owner))return;
  if(groupName===undefined)this.rows.forEach(row=>this.setGroupChecked(row,checked));
  else this.groups.find(g=>g.name===groupName)?.rows.forEach(row=>row.checked=checked);
  this.selection++;this.changed();
 }
 private setGroupChecked(row:OriginalResultRow,checked:boolean):void{
  row.checked=checked;
  if(checked)this.groupSelection.add(row);
  else this.groupSelection.delete(row);
 }
 all(groupName?:string):boolean{
  const rows=groupName===undefined?this.rows:this.groups.find(g=>g.name===groupName)?.rows??[];
  return rows.length>0&&rows.every(row=>row.checked);
 }
 some(groupName?:string):boolean{
  const rows=groupName===undefined?this.rows:this.groups.find(g=>g.name===groupName)?.rows??[];return rows.some(row=>row.checked);
 }
 closeDetails():void{
  this.details=null;this.changed();
 }
 async openDetails(row:OriginalResultRow):Promise<void>{
  const o=this.owner;
  if(!o||!this.owns(o)||this.busy||!this.includesCanonical||!this.rows.includes(row))return;
  const details:NonNullable<typeof this.details>={group:row,items:null,problem:''};
  this.details=details;this.changed();
  try{
   if(!exactGroupKey(row.groupName))throw Error('Die Gruppen-ID kann nicht eindeutig gefiltert werden.');
   const params=new URLSearchParams({groupKey:row.groupName});
   const data=await this.request(o,'GET',workspacePath(o)+'/responses/detailed?'+params);
   if(!object(data)||!Array.isArray(data['items']))throw Error('Ungültige Antwortdaten.');
   details.items=data['items'].map(item=>{
    if(!object(item)||item['groupKey']!==row.groupName||typeof item['loginKey']!=='string'||
     typeof item['participantSessionId']!=='string'||!item['participantSessionId'].trim()||
     typeof item['testRunId']!=='string'||!item['testRunId'].trim()||
     typeof item['bookletKey']!=='string'||typeof item['unitKey']!=='string'||typeof item['response']!=='string'){
     throw Error('Ungültige Antwortdaten.');
    }
    return {loginKey:item['loginKey'],participantSessionId:item['participantSessionId'],testRunId:item['testRunId'],
     bookletKey:item['bookletKey'],unitKey:item['unitKey'],response:item['response']};
   });
  }catch(error){details.problem=problem(error);}
  finally{if(this.owns(o)&&this.details===details)this.changed();}
 }
 async download(type:ReportType,enhanced=false):Promise<{blob:Blob;filename:string;canonical:boolean;current:()=>boolean}|null>{
  const o=this.owner,groups=this.selectedGroups.map(row=>row.groupName);
  if(!o||!this.owns(o)||this.busy||o.view!=='results'||!groups.length)return null;
  const canonical=this.includesCanonical;
  if(canonical?enhanced:type==='archive')return null;
  // Source clears the selection immediately. The combined reporting view
  // keeps it so the same groups can be downloaded in multiple formats.
  if(!canonical){
   for(const row of this.groupSelection)this.setGroupChecked(row,false);
   this.selection++;
  }
  this.problem='';this.changed();
  try{
   let path:string,filename:string,body:{groupKeys:string[];useNewVersion?:boolean}|undefined;
   if(groups.length>MAX_SELECTED_RESULT_GROUPS){
    throw Error(`Es können höchstens ${MAX_SELECTED_RESULT_GROUPS.toLocaleString('de-DE')} Gruppen pro Export ausgewählt werden.`);
   }
   if(canonical){
    if(!groups.every(exactGroupKey))throw Error('Die Gruppen-IDs können nicht eindeutig gefiltert werden.');
    body={groupKeys:groups};
    const file=type==='archive'?'original-results.zip':csvNames[type]+'.csv';
    path=workspacePath(o)+'/exports/'+file;
    filename=o.workspaceKey+'-'+(type==='archive'?'':'selected-')+file;
   }else{
    if(type==='archive')return null;
    if(groups.some(key=>!key.trim()))throw Error('Die Gruppen-IDs können nicht eindeutig gefiltert werden.');
    const query=new URLSearchParams({dataIds:groups.join(','),useNewVersion:String(enhanced)}).toString();
    path='/workspace/'+this.nativeId+'/report/'+type;
    if(groups.some(key=>key.includes(','))||query.length>reportQueryBudget){
     body={groupKeys:groups,useNewVersion:enhanced};
    }else path+='?'+query;
    filename='iqb-testcenter-'+csvNames[type]+'.csv';
   }
   const blob=await this.request(o,body?'POST':'GET',path,body,true);
   if(!(blob instanceof Blob))throw Error('Ungültige Berichtsdatei.');
   return {blob,filename,canonical,current:()=>this.owns(o)};
  }catch(e){if(this.owns(o))this.problem=problem(e);return null;}
  finally{if(this.owns(o))this.changed();}
 }
 captureDeletion():{count:number;groups:string[];workspaceKey?:string;current:()=>boolean;confirm:(confirmation?:string)=>Promise<DeletionOutcome>}|null{
  const o=this.owner;if(!o||!this.canWrite||this.busy||!this.selectedCount||this.deletionProblem)return null;
  const revision=this.selection,nativeId=this.nativeId,mixed=this.includesCanonical;
  const groups=this.selectedGroups.map(row=>row.groupName),tests=this.selectedTests.map(row=>({
   loginName:row.loginName,code:row.code,nameSuffix:row.nameSuffix,bookletName:row.bookletName}));
  let consumed=false;const current=()=>this.owns(o)&&this.selection===revision&&this.nativeId===nativeId&&!consumed;
  return {count:o.view==='results'?groups.length:tests.length,groups:[...groups],...(mixed?{workspaceKey:o.workspaceKey}:{}),current,confirm:async confirmation=>{
   if(!current()||this.busy||!this.canWrite||mixed&&confirmation!==o.workspaceKey)return 'stale';
   consumed=true;this.busy=true;this.problem='';this.notice='';this.changed();
   try{
    if(mixed){
     const response=await this.request(o,'DELETE',workspacePath(o)+'/results/groups',{groupKeys:groups,confirmation,originalWorkspaceId:nativeId});
     const result=object(response)?response['deletion']:null;
     const returnedGroups=object(result)?result['groupKeys']:null;
     if(!object(result)||result['tenantKey']!==o.tenantKey||result['workspaceKey']!==o.workspaceKey||
        !Array.isArray(returnedGroups)||returnedGroups.length!==groups.length||!groups.every(key=>returnedGroups.includes(key))||
        typeof result['deletedTestRunCount']!=='number'||!Number.isSafeInteger(result['deletedTestRunCount'])||result['deletedTestRunCount']<0){
      throw Error('Die Rückmeldung zum Löschvorgang konnte nicht geprüft werden.');
     }
     const count=result['deletedTestRunCount'];
     this.notice=(count===0?'Für die Auswahl waren keine Testläufe zu löschen.':
      `${count} ${count===1?'Testlauf wurde':'Testläufe wurden'} mit den zugehörigen Ergebnisdaten gelöscht.`)+' Login-Gruppen und Teilnehmenden-Zugänge bleiben bestehen.';
    }else{
     await this.request(o,'DELETE','/workspace/'+nativeId+'/responses'+(o.view==='tests'?'/detailed':''),o.view==='results'?{groups}:{personSessions:tests});
     this.notice=o.view==='results'?'Löschen erfolgreich.':`${tests.length} Test-Session(s) erfolgreich gelöscht`;
    }
    // Source leaves the disabled Tests list mounted while it reloads. Keeping
    // the panels in the DOM lets the browser retain and clamp their scroll position.
    if(o.view==='results')this.clear();
    try{
     await this.load(o);
    }catch{
     if(this.owns(o)){
      if(o.view==='tests')this.clear();
      this.problem='Die Daten wurden gelöscht. Die Liste konnte nicht neu geladen werden.';
     }
    }
    return this.owns(o)?'deleted':'stale';
   }catch(e){
    if(!this.owns(o))return 'stale';
    if(o.view==='results'){
     if(mixed)this.clear();
     this.problem=problem(e);
    }
    return 'failed';
   }
   finally{if(this.owns(o)){this.busy=false;this.changed();}}
  }};
 }
 destroy():void{this.destroyed=true;this.owner?.abort.abort();this.epoch++;this.clear();this.role='';this.nativeId='';this.busy=false;}
}
