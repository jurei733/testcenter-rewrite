import type {IncomingMessage} from 'node:http';
import {randomUUID} from 'node:crypto';
import {formatOriginalAccessWindowMessage} from './original-access-window-error.js';
import {originalResourceDelivery} from './original-resource-delivery.js';
import {FirstSliceError,formatOriginalTestReadJson,formatOriginalUnitReadJson,type FirstSliceServices} from '@testcenter-rewrite-app/application';
import {encodeOriginalReportJson,decodeOriginalTestLogJson} from '@testcenter-rewrite-app/application';
export const originalTestCreationPath='/test';
type NativeErrorResponse={header:(name:string,value:string)=>void;raw:(status:number,text:string,contentType:string)=>void};
function sendNativeTestError(input:NativeErrorResponse,status:number,message:string):void{
 const text=(status>=500?'Internal error.':message).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#039;');
 input.header('Error-ID','error-'+randomUUID());input.header('Test-Mode','NO');
 input.raw(status,text,'text/html;charset=UTF-8');
}
/** Redact capability-bearing paths even when an encoded/invalid spelling gets 404. */
export function originalResourceLogPath(pathname:string):string|null{
 // Decode ASCII escapes independently: an invalid escape in a Resource suffix
 // must never prevent recognizing the capability-bearing route prefix.
 let decoded=pathname.replace(/%25(?:25)*/gi,'%');
 for(;;){if(/^\/+file(?:\/|$)/i.test(decoded))return '/file/:groupToken/ws_:workspace/:resourcePath';
  const next=decoded.replace(/%([0-9a-f]{2})/gi,(_,hex:string)=>String.fromCharCode(Number.parseInt(hex,16)));
  if(next===decoded)break;decoded=next;}
 return null;
}
export function originalTestRouteLabel(method:string,pathname:string):string|null{
 if(originalResourceLogPath(pathname))return method+' /file/:groupToken/ws_:workspace/:resourcePath';
 let path=pathname;try{path=decodeURIComponent(pathname);}catch{}
 if(/^\/test\/[^/]+\/timer$/.test(path))return method+' /test/:testId/timer';
 if(/^\/test\/[^/]+\/connection-lost$/.test(path))return method+' /test/:testId/connection-lost';
 if(/^\/test\/[^/]+\/unit\/[^/]+\/alias\/[^/]+$/.test(path))return method+' /test/:testId/unit/:unitName/alias/:alias';
 const unitWrite=/^\/test\/[^/]+\/unit\/[^/]+\/(state|response|log)$/.exec(path);if(unitWrite)return method+' /test/:testId/unit/:unitName/'+unitWrite[1];
 if(/^\/test\/[^/]+\/unit\/[^/]+$/.test(path))return method+' /test/:testId/unit/:unitName';
 if(path==='/monitor/command')return method+' /monitor/command';if(/^\/test\/[^/]+\/commands$/.test(path))return method+' /test/:testId/commands';if(/^\/test\/[^/]+\/command\/[^/]+\/executed$/.test(path))return method+' /test/:testId/command/:commandId/executed';
 if(path==='/test')return method+' /test';if(/^\/test\/[^/]+$/.test(path))return method+' /test/:testId';if(/^\/test\/[^/]+\/state$/.test(path))return method+' /test/:testId/state';if(/^\/test\/[^/]+\/log$/.test(path))return method+' /test/:testId/log';if(/^\/test\/[^/]+\/lock$/.test(path))return method+' /test/:testId/lock';return null;
}
export async function handleOriginalTestHttp(input:{request:IncomingMessage;pathname:string;services:FirstSliceServices;timeZone:string;readBody:(allowEmpty?:boolean,decode?:(payload:Uint8Array)=>unknown,purpose?:'unit-progress')=>Promise<unknown>;send:(status:number,value:unknown)=>void;raw:(status:number,text:string,contentType:string)=>void;binary:(bytes:Uint8Array,contentType:string)=>void;header:(name:string,value:string)=>void;reason:(text:string)=>void;subscribe?:(target:{channel:'commands';testNumber:string},credential:string)=>Promise<void>}):Promise<boolean>{
 let pathname:string;try{pathname=decodeURIComponent(input.pathname);}catch{if(!/^\/(?:test|file)(?:\/|$)/.test(input.pathname))return false;input.header('cache-control','private, no-store');input.send(400,'Invalid path.');return true;}
 const read=/^\/test\/([^/]+)$/.exec(pathname),state=/^\/test\/([^/]+)\/state$/.exec(pathname),log=/^\/test\/([^/]+)\/log$/.exec(pathname),lock=/^\/test\/([^/]+)\/lock$/.exec(pathname),file=/^\/file\/([^/]+)\/ws_([^/]+)\/(.*)$/.exec(pathname);
 const timer=/^\/test\/([^/]+)\/timer$/.exec(pathname);
 const connectionLost=/^\/test\/([^/]+)\/connection-lost$/.exec(pathname);
 const commands=/^\/test\/([^/]+)\/commands$/.exec(pathname),executed=/^\/test\/([^/]+)\/command\/([^/]+)\/executed$/.exec(pathname),producer=pathname==='/monitor/command';
 const nativeCommand=Boolean(commands||executed||producer);
 const unitRead=/^\/test\/([^/]+)\/unit\/([^/]+)(?:\/alias\/([^/]+))?$/.exec(pathname),unitWrite=/^\/test\/([^/]+)\/unit\/([^/]+)\/(state|response|log)$/.exec(pathname);
 const nativeUnitState=unitWrite?.[3]==='state',nativeWriteErrors=Boolean(log||lock||nativeCommand||nativeUnitState);
 if(pathname!=='/test'&&!read&&!state&&!log&&!lock&&!file&&!unitRead&&!unitWrite&&!nativeCommand&&!timer&&!connectionLost)return false;
 input.header('cache-control','private, no-store');const method=connectionLost?'POST':file||read||unitRead||commands?'GET':state||lock||executed||timer||unitWrite?.[3]==='state'?'PATCH':'PUT';
 if(input.request.method!==method){input.header('allow',method);if(nativeWriteErrors)sendNativeTestError(input,405,'Method not allowed. Must be one of: '+method);else input.send(405,'Method not allowed');return true;}
 try{
  if(file){const groupToken=file[1]!,workspaceNumber=file[2]!,path=file[3]!;
   const result=await input.services.originalTest.resource({groupToken,workspaceNumber,path});
   const delivery=originalResourceDelivery(path,result.bytes,input.request.headers['sec-fetch-dest']);
   if(delivery.varyByDestination)input.header('Vary','Sec-Fetch-Dest');
   if(delivery.adapter)input.header('X-Testcenter-Resource-Adapter',delivery.adapter);
   input.header('cache-control','private');input.header('x-source','backend');input.binary(delivery.bytes,result.contentType);return true;}
  const token=input.request.headers.authtoken;if(typeof token!=='string'||!token)throw new FirstSliceError(401,'original_token_missing','Auth Header not sufficient: '+(nativeWriteErrors?(typeof token==='string'?'empty':'missing'):'missing or empty'));
  if(connectionLost){
   await input.services.originalCommand.pageConnectionLost({token,testNumber:connectionLost[1]!,pageId:input.request.headers['x-native-connection-page']});
   input.raw(200,'','text/html; charset=UTF-8');return true;
  }
  if(producer)await input.services.originalCommand.requireMonitor({token});else await input.services.originalTest.requirePerson({token});
  if(commands||executed)await input.services.originalCommand.requireOwner({token,testNumber:(commands??executed)![1]!});
  if(executed){const result=await input.services.originalCommand.acknowledge({token,testNumber:executed[1]!,commandNumber:executed[2]!,nativeStateProtocol:input.request.headers['x-native-state-protocol']});
   if(typeof result==='object'){input.header('X-Native-State-Base',JSON.stringify(result.nativeStateBase));input.reason(result.reason);}else input.reason(result);input.raw(200,'','text/html; charset=UTF-8');return true;}
  if(log||lock)await input.services.originalTest.requireOwner({token,testNumber:(log??lock)![1]!});
  if(unitWrite)await input.services.originalTest.requireOwner({token,testNumber:unitWrite[1]!});
  if(timer)await input.services.originalTest.requireOwner({token,testNumber:timer[1]!});
  if(unitRead){const result=await input.services.originalUnit.read({token,testNumber:unitRead[1]!,unitName:unitRead[2]!,nativeUnitProtocol:input.request.headers['x-native-unit-protocol'],...(unitRead[3]===undefined?{}:{alias:unitRead[3]})});input.raw(200,formatOriginalUnitReadJson(result),'application/json');return true;}
  if(read){const testNumber=read[1]!;
   const result=await input.services.originalTest.read({token,testNumber,nativeStateProtocol:input.request.headers['x-native-state-protocol'],nativeConnectionPage:input.request.headers['x-native-connection-page']});
   if(result.nativeStateBase)input.header('X-Native-State-Base',JSON.stringify(result.nativeStateBase));
   if(result.nativeConnectionPage)input.header('X-Native-Connection-Page',result.nativeConnectionPage);
   if(result.nativeResumePending)input.header('X-Native-Resume-Pending','1');
   if(result.nativeGotoPending)input.header('X-Native-Goto-Pending',encodeURIComponent(JSON.stringify(result.nativeGotoPending)));
   input.raw(200,formatOriginalTestReadJson(result),'application/json');return true;}
  // Select the progress budget only after decoded route, method and native
  // ownership checks. Unit logs and ordinary controller commands keep theirs.
  const purpose=unitWrite&&(unitWrite[3]==='state'||unitWrite[3]==='response')?'unit-progress':undefined;
  let body:unknown;try{body=await input.readBody(nativeWriteErrors,(log||lock||nativeCommand)?decodeOriginalTestLogJson:undefined,purpose);}catch(error){if(error instanceof SyntaxError){if(nativeWriteErrors){sendNativeTestError(input,500,'Internal error.');return true;}throw new FirstSliceError(400,'original_json_invalid','Request body must be valid JSON.');}throw error;}
  if(timer){input.send(200,await input.services.originalTest.enterTimer({token,testNumber:timer[1]!,body}));return true;}
  if(producer){await input.services.originalCommand.send({token,body});input.raw(201,'','text/html; charset=UTF-8');return true;}
  if(commands){
   const wire=await input.services.originalCommand.poll({token,testNumber:commands[1]!,body,
    nativeConnectionPage:input.request.headers['x-native-connection-page'],
    acceptConnectionRevision:revision=>input.header('X-Native-Connection-Revision',String(revision))});
   await input.subscribe?.({channel:'commands',testNumber:commands[1]!},token);
   input.raw(200,wire,'application/json');return true;
  }
  if(lock){await input.services.originalTest.patchLock({token,testNumber:lock[1]!,body});input.raw(200,'','text/html; charset=UTF-8');return true;}
  if(log){await input.services.originalTest.putLog({token,testNumber:log[1]!,body,deliveryId:input.request.headers['x-native-delivery-id']});input.raw(201,'','text/html; charset=UTF-8');return true;}
  if(unitWrite){const request={token,testNumber:unitWrite[1]!,unitName:unitWrite[2]!,body,deliveryId:input.request.headers['x-native-delivery-id']};
   if(nativeUnitState){
    try{await input.services.originalUnit.patchState(request);}
    catch(error){if(error instanceof FirstSliceError)throw error;sendNativeTestError(input,500,'Internal error.');return true;}
   }else if(unitWrite[3]==='response')await input.services.originalUnit.putResponse(request);else await input.services.originalUnit.putLog(request);
   input.raw(unitWrite[3]==='state'?200:201,'','text/html; charset=UTF-8');return true;}
  if(state){const result=await input.services.originalTest.patchState({token,testNumber:state[1]!,patch:body,deliveryId:input.request.headers['x-native-delivery-id'],
   stateBase:input.request.headers['x-native-state-base'],nativeConnectionPage:input.request.headers['x-native-connection-page']});
   if(result)input.header('X-Native-State-Result',JSON.stringify({version:result.version,revision:result.revision,controlEpoch:result.controlEpoch,superseded:result.supersededKeys.length>0,
    ...(result.pollingConfirmed?{pollingConfirmed:true}:{}),
    ...(result.currentSuperseded===undefined?{}:{currentSuperseded:result.currentSuperseded})}));input.raw(200,'','text/html; charset=UTF-8');return true;}
  if(body===null||typeof body!=='object'||Array.isArray(body)||typeof(body as Record<string,unknown>).bookletName!=='string')throw new FirstSliceError(400,'original_request_invalid','Required body-parameter is missing: `bookletName`');
  input.raw(201,await input.services.originalTest.create({token,bookletName:(body as {bookletName:string}).bookletName}),'text/html; charset=UTF-8');
 }catch(error){
  // Source RequireToken distinguishes a missing header (401) from a retired
  // or unknown supplied bearer (403). Keep the bearer redacted, as on Session.
  if(!(error instanceof FirstSliceError))throw error;
  const expiredMessage = (read || producer) && error.statusCode === 410 && error.errorCode === 'participant_access_expired'
    ? formatOriginalAccessWindowMessage(error.errorCode, error.details, input.timeZone)
    : undefined;
  if(error.errorCode==='original_session_invalid')sendNativeTestError(input,403,'Invalid token.');
  else if(expiredMessage)sendNativeTestError(input,error.statusCode,expiredMessage);
  else if(nativeWriteErrors||error.errorCode==='original_test_locked')sendNativeTestError(input,error.statusCode,error.message);
  else input.raw(error.statusCode,encodeOriginalReportJson(error.message),'application/json');
 }
 return true;
}
