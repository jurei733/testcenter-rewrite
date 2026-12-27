import {randomUUID} from 'node:crypto';
import type {IncomingMessage} from 'node:http';
import type {ResolveOriginalWorkspaceDependencyChoiceRequest} from '@testcenter-rewrite-app/contracts';
import {FirstSliceError,originalReportFormat,originalReportQuery,decodeOriginalTestLogJson,encodeOriginalReportJson,formatOriginalTestAdministrationJson,findOriginalWorkspaceFile,projectOriginalWorkspaceFileDigests,readOriginalWorkspaceFileSelection,type FirstSliceServices} from '@testcenter-rewrite-app/application';
import {deleteOriginalWorkspaceFiles,readOriginalWorkspaceFileDeletion,prepareOriginalSystemCheckReportSelection} from '@testcenter-rewrite-app/application';

const route=/^\/workspace\/([^/]+)\/(files(?:-dependencies)?|dependency-choices|results|responses(?:\/detailed)?|report\/([^/]+)|file(?:\/([^/]+)\/([^/]+))?|sys-check\/reports(?:\/overview)?)$/;
const contextRoute=/^\/api\/v1\/tenants\/([^/]+)\/workspaces\/([^/]+)\/original-administration$/;
const informationRoute=/^\/workspace\/([^/]+)$/;
export function isOriginalSystemCheckReportDeletion(method:string|undefined,pathname:string):boolean {
  return method==='DELETE'&&route.exec(pathname)?.[2]==='sys-check/reports';
}
/** A download by list must never fall back to the unfiltered GET default.
 * Keep each ID intact. Native reports use exact spelling, including commas. */
export function selectedSystemCheckIds(body:unknown):string[] {
  if(!body||typeof body!=='object'||!('checkIds' in body)||Object.keys(body).length!==1||
     !Array.isArray(body.checkIds)||!body.checkIds.length||body.checkIds.some(id=>typeof id!=='string'||!id.trim())){
    throw new FirstSliceError(400,'system_check_report_check_ids_invalid','Expected an explicit list of nonempty check IDs.');
  }
  return body.checkIds;
}
async function readOriginalWorkspaceUpload(contentType:string,bytes:Buffer) {
  if(!bytes.length)throw new FirstSliceError(400,'original_workspace_upload_missing','No Upload File.');
  let form:FormData;
  try {form=await new Response(new Uint8Array(bytes),{headers:{'content-type':contentType}}).formData();}
  catch {throw new FirstSliceError(400,'original_workspace_multipart_invalid','Invalid multipart upload.');}
  // PHP assembles uploaded slots in multipart order. A scalar replaces an
  // earlier array, and an indexed slot replaces its content in place.
  const slots = new Map<string, File>();
  const maxPhpIndex = (1n << 63n) - 1n;
  let nextIndex: bigint | null = null;
  let single: File | undefined;
  for (const [field, file] of form) {
    if (typeof file === 'string') continue;
    if (field === 'fileforvo') {
      slots.clear();
      nextIndex = null;
      single = file;
      continue;
    }
    const slot = /^fileforvo\[([^\[\]]*)\]$/.exec(field)?.[1];
    if (slot === undefined) continue;
    single = undefined;
    const appendIndex: bigint = nextIndex ?? 0n;
    if (slot === '' && appendIndex > maxPhpIndex) continue;
    const key = slot || appendIndex.toString();
    slots.set(key, file);
    if (/^(?:0|-?[1-9]\d{0,18})$/.test(key)) {
      const index = BigInt(key);
      if (index >= -maxPhpIndex - 1n && index <= maxPhpIndex &&
          (nextIndex === null || index >= nextIndex)) {
        nextIndex = index + 1n;
      }
    }
  }
  const files = single ? [single] : [...slots.values()];
  if(!files.length){
    // Original distinguishes a submitted form without any uploaded files
    // from a form whose files use a different field.
    if(!Array.from(form.values()).some(value=>typeof value!=='string')){
      throw new FirstSliceError(413,'original_workspace_upload_missing','Request size exceeds the maximum for post data!');
    }
    throw new FirstSliceError(400,'original_workspace_upload_missing','No Upload File in fileforvo');
  }
  return Promise.all(files.map(async file=>({fileName:file.name,bytes:new Uint8Array(await file.arrayBuffer())})));
}
export function originalWorkspaceRouteLabel(method:string,pathname:string):string|null {
  if(method==='GET'&&informationRoute.test(pathname))return 'GET /workspace/:workspaceId';
  if(contextRoute.test(pathname))return method+' /api/v1/tenants/:tenantKey/workspaces/:workspaceKey/original-administration';
  const match=route.exec(pathname);
  if(!match||(match[2]==='sys-check/reports'&&method!=='DELETE'))return null;
  return method+' /workspace/:workspaceId/'+(match[3]?'report/:reportType':match[4]?'file/:fileType/:fileName':match[2]);
}
/** Native routes always require a current admin capability, independently of
 * canonical operator-demo configuration and its inherited role model. */
export async function handleOriginalWorkspaceHttp(input:{request:IncomingMessage;pathname:string;searchParams?:URLSearchParams;services:FirstSliceServices;
  readBody:(decode:(payload:Uint8Array)=>unknown)=>Promise<unknown>;
  readUpload:()=>Promise<Buffer>;
  propagateError:(error:unknown)=>boolean;
  header:(name:string,value:string)=>void;raw:(status:number,text:string,contentType:string)=>void;
  download:(body:Buffer,fileName:string,mediaType:string)=>void}):Promise<boolean> {
  const context=contextRoute.exec(input.pathname);
  const match=route.exec(input.pathname)??(input.request.method==='GET'?informationRoute.exec(input.pathname):null);
  if(!match&&!context)return false;
  if(context){
    input.header('cache-control','private, no-store');
    try{
      if(input.request.method!=='GET'){input.header('allow','GET');throw new FirstSliceError(405,'original_method_not_allowed','Method not allowed. Must be one of: GET');}
      const token=input.request.headers.authtoken;
      if(typeof token!=='string'||!token)throw new FirstSliceError(401,'original_token_missing','Auth Header not sufficient.');
      let tenantKey:string,workspaceKey:string;
      try{tenantKey=decodeURIComponent(context[1]!);workspaceKey=decodeURIComponent(context[2]!);}catch{throw new FirstSliceError(400,'original_workspace_invalid','Invalid workspace scope.');}
      const value=await input.services.originalWorkspaceAdministration.context({token,tenantKey,workspaceKey});
      input.raw(200,JSON.stringify(value),'application/json; charset=UTF-8');
    }catch(error){
      if(input.propagateError(error))throw error;
      if(!(error instanceof FirstSliceError))throw error;
      input.raw(error.statusCode,JSON.stringify({error:error.errorCode,message:error.statusCode>=500?'Internal error.':error.message}),'application/json; charset=UTF-8');
    }
    return true;
  }
  if(!match||(match[2]==='sys-check/reports'&&input.request.method!=='DELETE'))return false;
  input.header('cache-control','private, no-store');
  const operation=match[2], download=!!match[4];
  const upload=operation==='file';
  const dependencyChoices=operation==='dependency-choices';
  const chooseDependency=dependencyChoices&&input.request.method==='POST';
  const deleteFiles=operation==='files'&&input.request.method==='DELETE';
  const resultReport=match[3]==='response'||match[3]==='log'||match[3]==='review'||match[3]==='sys-check';
  const postedSelection=resultReport&&input.request.method==='POST';
  const methods=dependencyChoices||resultReport?['GET','POST']:operation==='files-dependencies'||upload?['POST']
    :operation===undefined||download||operation==='results'||operation==='sys-check/reports/overview'||match[3]?['GET']:
      operation==='responses'||operation==='sys-check/reports'?['DELETE']:['GET','DELETE'];
  const readJson=async(decode:(payload:Uint8Array)=>unknown)=>{
    try{return await input.readBody(decode);}
    catch(error){if(error instanceof SyntaxError)throw new FirstSliceError(500,'original_workspace_json_invalid','Internal error.');throw error;}
  };
  const decodeJson=(bytes:Uint8Array):unknown=>JSON.parse(Buffer.from(bytes).toString('utf8'));
  try {
    if(!methods.includes(input.request.method??'')){input.header('allow',methods.join(', '));throw new FirstSliceError(405,'original_method_not_allowed','Method not allowed. Must be one of: '+methods.join(', '));}
    const token=input.request.headers.authtoken;
    if(typeof token!=='string'||!token)throw new FirstSliceError(401,'original_token_missing','Auth Header not sufficient: '+(token===''?'empty':'missing'));
    const administration=input.services.originalWorkspaceAdministration;
    if(operation===undefined){
      const {id,name,role}=await administration.information({token,workspacePathSegment:match[1]!});
      // Source emits a PHP integer. Do not round a 64-bit ID via Number.
      if(!/^[1-9][0-9]*$/.test(id))throw new Error('Invalid original workspace number.');
      input.raw(200,'{"id":'+id+',"name":'+encodeOriginalReportJson(name)+',"role":'+encodeOriginalReportJson(role)+'}','application/json');
      return true;
    }
    const access={token,workspacePathSegment:match[1]!,write:upload||dependencyChoices||input.request.method==='DELETE'};
    const scope=await administration.resolve(access);
    const confirmCurrentScope=(current:typeof scope)=>{
      if(current.tenantId!==scope.tenantId||current.workspaceId!==scope.workspaceId){
        throw new FirstSliceError(404,'original_workspace_not_found','Workspace not found.');
      }
    };
    const confirmScope=async()=>confirmCurrentScope(await administration.resolve(access));
    if(dependencyChoices&&!chooseDependency){
      const report=await input.services.contentIntake.getOriginalWorkspaceDependencyChoices(scope);
      await confirmScope();
      input.raw(200,JSON.stringify(report),'application/json; charset=UTF-8');
      return true;
    }
    if(upload||deleteFiles||chooseDependency){
      const lock=await administration.acquireFileMutation({...scope,token});
      let status:number,report:unknown;
      try{
        const writableScope=async()=>{
          const writable=await administration.authorizeWrite(access);
          confirmCurrentScope(writable);
          return {...writable,authority:{...writable.authority,fileMutationId:lock.id}};
        };
        if(chooseDependency){
          const parsed=await input.readBody(decodeJson).catch(error=>{
            if(!(error instanceof SyntaxError))throw error;
            throw new FirstSliceError(400,'original_workspace_dependency_choice_invalid','Invalid dependency choice.');
          });
          const choice=parsed as Partial<ResolveOriginalWorkspaceDependencyChoiceRequest>|null;
          if(!choice||typeof choice.rootSourcePackageId!=='string'||typeof choice.importJobId!=='string'||
             typeof choice.selectedSourcePackageId!=='string'||typeof choice.revision!=='string'||
             [choice.rootSourcePackageId,choice.importJobId,choice.selectedSourcePackageId].some(id=>!id||id.length>128)||
             !/^sha256:[a-f0-9]{64}$/.test(choice.revision)){
            throw new FirstSliceError(400,'original_workspace_dependency_choice_invalid','Invalid dependency choice.');
          }
          report=await input.services.contentIntake.resolveOriginalWorkspaceDependencyChoice({
            ...await writableScope(),rootSourcePackageId:choice.rootSourcePackageId,importJobId:choice.importJobId,
            selectedSourcePackageId:choice.selectedSourcePackageId,revision:choice.revision
          });
          status=200;
        }else if(upload){
          const contentType=input.request.headers['content-type']??'';
          if(!/^multipart\/form-data(?:;|$)/i.test(contentType)){
            const hasBody=input.request.headers['transfer-encoding']||Number(input.request.headers['content-length']??0)>0;
            if(!hasBody)throw new FirstSliceError(400,'original_workspace_upload_missing','No Upload File.');
            throw new FirstSliceError(400,'original_workspace_multipart_invalid','A workspace file upload requires multipart form data.');
          }
          const files=await readOriginalWorkspaceUpload(contentType,await input.readUpload());
          const result=await input.services.contentIntake.uploadOriginalWorkspaceFiles({...await writableScope(),files});
          status=result.containsErrors?207:201;
          report=result.report;
        }else{
          const body=await readJson(decodeJson);
          const writable=await writableScope();
          const selection=readOriginalWorkspaceFileDeletion(body);
          const catalog=await input.services.workspaceAdminRead.getWorkspaceFileCatalog({...scope,original:{includeDependencies:false}});
          await confirmScope();
          report=await deleteOriginalWorkspaceFiles(writable,catalog,selection,input.services.contentIntake.deleteSourcePackage);
          status=207;
        }
      }finally{
        await lock.release();
      }
      input.raw(status,chooseDependency?JSON.stringify(report):encodeOriginalReportJson(report),'application/json');
      return true;
    }
    if(download){
      const missing=()=>new FirstSliceError(404,'original_workspace_file_not_found','File not found.');
      let fileType:string,fileName:string;
      try {
        fileType=decodeURIComponent(match[4]!);
        fileName=decodeURIComponent(match[5]!);
      } catch {throw missing();}
      if(!fileName||fileName==='.'||fileName==='..'||/[/\\\x00-\x1f\x7f]/.test(fileName+fileType))throw missing();
      const catalog=await input.services.workspaceAdminRead.getWorkspaceFileCatalog({...scope,original:{includeDependencies:false}});
      const file=findOriginalWorkspaceFile(catalog,fileType,fileName);
      if(!file)throw missing();
      const result=await input.services.workspaceAdminRead.downloadSourcePackage({...scope,sourcePackageId:file.sourcePackageId})
        .catch(error=>{
          if(error instanceof FirstSliceError&&['source_package_not_found','source_package_download_unavailable'].includes(error.errorCode))throw missing();
          throw error;
        });
      await confirmScope();
      input.download(Buffer.from(result.dataBase64,'base64'),fileName,fileType==='Resource'?'application/octet-stream':'text/xml');
      return true;
    }
    if(operation==='files'||operation==='files-dependencies'){
      const selection=operation==='files-dependencies'?readOriginalWorkspaceFileSelection(await readJson(decodeJson)):undefined;
      const catalog=await input.services.workspaceAdminRead.getWorkspaceFileCatalog({...scope,original:{includeDependencies:selection!==undefined}});
      await confirmScope();
      input.raw(200,encodeOriginalReportJson(projectOriginalWorkspaceFileDigests(catalog,selection)),'application/json');
      return true;
    }
    if(operation==='sys-check/reports'){
      const body=await readJson(bytes=>bytes.length?decodeOriginalTestLogJson(bytes):{});
      const writable=await administration.authorizeWrite(access);
      confirmCurrentScope(writable);
      const report=await input.services.workspaceResults.deleteOriginalSystemCheckReports({
        ...writable,checkIds:prepareOriginalSystemCheckReportSelection(body)
      });
      input.raw(207,encodeOriginalReportJson(report),'application/json');return true;
    }
    if(input.request.method==='GET'||postedSelection){
      if(operation==='sys-check/reports/overview'){
        const rows=await input.services.workspaceAdminRead.listOriginalSystemCheckReportOverview(scope);
        await confirmScope();
        input.raw(200,encodeOriginalReportJson(rows),'application/json');return true;
      }
      if(match[3]){
        const type=match[3],params=input.searchParams??new URLSearchParams();
        const dataIds=originalReportQuery(params,'dataIds'),accept=input.request.headers.accept??'';
        const invalid=()=>new FirstSliceError(400,'original_report_selection_invalid','Expected an explicit report selection.');
        const readSelection=async()=>{
          if(params.size)throw invalid();
          if(input.request.headers['content-type']?.split(';')[0]?.trim().toLowerCase()!=='application/json'){
            throw new FirstSliceError(415,'original_report_media_invalid','Expected application/json.');
          }
          return input.readBody(decodeJson).catch(error=>{
            if(error instanceof SyntaxError)throw invalid();
            throw error;
          });
        };
        if(type==='sys-check'){
          if(dataIds===null)throw new FirstSliceError(500,'original_report_query_invalid','Internal error.');
          const format=originalReportFormat(accept);
          // Repeated IDs keep archived identifiers containing a literal comma distinct.
          const exactIds=params.getAll('checkId');
          const checkIds=postedSelection?selectedSystemCheckIds(await readSelection()):
            exactIds.length?exactIds:dataIds===''?null:dataIds.split(',');
          const body=await input.services.workspaceAdminRead.exportOriginalSystemCheckReports({...scope,checkIds,format});
          await confirmScope();
          input.raw(200,body,format==='csv'?'text/csv;charset=UTF-8':'application/json');return true;
        }
        if(type!=='response'&&type!=='log'&&type!=='review')throw new FirstSliceError(404,'original_report_type_missing',"Report type '"+type+"' not found.");
        // Keep the IQB query format for ordinary downloads. A list in the
        // body can also represent a single key that contains a literal comma.
        let selection:{dataIds:string|string[]|null;useNewVersion:boolean};
        if(postedSelection){
          const body=await readSelection();
          if(!body||typeof body!=='object'||!('groupKeys' in body)||!Array.isArray(body.groupKeys)||
            Object.keys(body).some(key=>key!=='groupKeys'&&key!=='useNewVersion')||
            ('useNewVersion' in body&&typeof body.useNewVersion!=='boolean'))throw invalid();
          selection={dataIds:body.groupKeys,useNewVersion:'useNewVersion' in body&&body.useNewVersion===true};
        }else selection={dataIds,useNewVersion:originalReportQuery(params,'useNewVersion')==='true'};
        const result=await input.services.originalWorkspaceReport.read({...scope,type,accept,...selection});
        await confirmScope();
        input.raw(200,result.body,result.contentType);return true;
      }
      if(operation==='results'){
        if(input.searchParams?.get('view')==='complete'){
          const result=await input.services.workspaceAdminRead.listCompleteGroupResults(scope);
          await confirmScope();
          input.raw(200,JSON.stringify(result),'application/json');return true;
        }
        const selection=originalReportQuery(input.searchParams??new URLSearchParams(),'groups');
        if(selection===null)throw new FirstSliceError(500,'original_result_query_invalid','Internal error.');
        const rows=await input.services.originalGroupResults.list({...scope,groups:selection===''?undefined:selection.split(',')});
        const body=encodeOriginalReportJson(rows);
        await confirmScope();
        input.raw(200,body,'application/json');return true;
      }
      const body=formatOriginalTestAdministrationJson(await input.services.originalTestAdministration.list(scope));
      await confirmScope();
      input.raw(200,body,'application/json');return true;
    }
    const body=await readJson(decodeOriginalTestLogJson);
    await input.services.originalWorkspaceAdministration.delete({token,workspacePathSegment:match[1]!,kind:match[2]==='responses'?'groups':'tests',body});
    input.raw(200,'','text/html; charset=UTF-8');
  }catch(error){
    if(input.propagateError(error))throw error;
    if(!(error instanceof FirstSliceError))throw error;
    input.header('Test-Mode','NO');input.header('Error-ID','error-'+randomUUID());
    const text=error.statusCode>=500?'Internal error.':error.message;
    // The file view can recover from a stale selection without leaving the
    // workspace. Preserve the native text response for ordinary callers.
    if(dependencyChoices || (error.errorCode==='original_workspace_file_selection_stale' &&
        input.request.headers.accept==='application/json')){
      input.raw(error.statusCode,JSON.stringify({error:error.errorCode,message:text}),'application/json; charset=UTF-8');
      return true;
    }
    input.raw(error.statusCode,text.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#039;'),'text/html;charset=UTF-8');
  }
  return true;
}
