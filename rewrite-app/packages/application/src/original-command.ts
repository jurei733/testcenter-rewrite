import {originalTestLogIdPrefix,defaultParticipantExecutionMode,participantExecutionModeDefinitions} from '@testcenter-rewrite-app/domain';
import type { FirstSliceRepository } from './ports/repository-contracts.js';
import type {OriginalAuthenticationPort} from './original-authentication.js';
import type {OriginalCommandActor,OriginalTimerDestination,OriginalTimerTransition} from './original-command-queue.js';
import type {ParticipantSession,TestRun} from '@testcenter-rewrite-app/domain';
import {parseOriginalCommandFields,prepareOriginalCommandInsert,readOriginalLastCommandId,formatOriginalCommandsJson,originalCommandInteger} from './original-command-codec.js';
import {assertOriginalTestUnlocked,findOriginalTestRosterEntry,hashOriginalNativeConnectionPage,resolveOriginalOwnedTest,resolveOriginalOwnedTestScope} from './original-test-access.js';
import {FirstSliceError} from './first-slice-error.js';
import type {OriginalNativeStateWriteBase} from '@testcenter-rewrite-app/domain';
import {hashOriginalSessionToken} from './original-session-token.js';
import type {ParticipantRunMutationEffect} from './participant-run-mutation.js';
type AcknowledgementReason='OK'|'OK, was already marked as executed';
export type OriginalCommandPort={
 requireMonitor(input:{token:string}):Promise<void>;
 requireOwner(input:{token:string;testNumber:string}):Promise<void>;
 send(input:{token:string;body:unknown}):Promise<void>;
 poll(input:{token:string;testNumber:string;body:unknown;nativeConnectionPage?:unknown;
  acceptConnectionRevision?:(revision:number)=>void}):Promise<string>;
 pending(input:{token:string;testNumber:string}):Promise<string>;
 connectionLost(input:{token:string;testNumber:string;stillDisconnected:()=>boolean}):Promise<void>;
 pageConnectionLost(input:{token:string;testNumber:string;pageId:unknown}):Promise<void>;
 acknowledge(input:{token:string;testNumber:string;commandNumber:string;nativeStateProtocol?:unknown}):Promise<AcknowledgementReason|{reason:AcknowledgementReason;nativeStateBase:OriginalNativeStateWriteBase}>;
};

type CommandRepository = Pick<FirstSliceRepository,
  'acknowledgeOriginalCommand'
  | 'appendOriginalCommand'
  | 'appendOriginalTestLogs'
  | 'findOriginalCommandTarget'
  | 'findOriginalTestNumber'
  | 'getTestRunById'
  | 'listOriginalCommands'
  | 'listParticipantRosterEntriesByWorkspace'
  | 'mutateParticipantRun'
  | 'reserveOriginalCommandNumber'
  | 'touchOriginalCommandPolling'
>;

export function createOriginalCommandPort(input:{auth:OriginalAuthenticationPort;repository: CommandRepository;now:()=>string;id:()=>string;
 useServerConnectionTime?:boolean;
 resolveTimerDestination?:(person:ParticipantSession,run:TestRun,unitAlias:string)=>Promise<OriginalTimerDestination|undefined>
}):OriginalCommandPort{
 const monitor=async(token:string):Promise<OriginalCommandActor>=>{const state=await input.auth.read({token});if(state.kind!=='person'||state.participantSession.originalOperationalMode!=='monitor-group'||state.participantSession.originalLoginKey===undefined)throw new FirstSliceError(403,'original_monitor_forbidden','A current native group monitor is required.');const person=state.participantSession;return{tenantId:person.tenantId,workspaceId:person.workspaceId,participantSessionId:person.participantSessionId,originalLoginKey:person.originalLoginKey!,groupKey:person.groupKey};};
 const connectionEffect=(run:TestRun,mode:'LOST'|'POLLING'):ParticipantRunMutationEffect|null=>{
  const state=run.originalTestState;
  if(!state||typeof state!=='object'||Array.isArray(state))throw new FirstSliceError(409,'original_test_state_unknown','The historical saved Test state is unavailable.');
  const lost=state.CONNECTION==='LOST'||state.CONNECTION===true;
  if(lost===(mode==='LOST'))return null;
  const recordedAt=input.now();
  // IQB 19.0 applies a zero-clock state patch. 19.2 uses server time
  // for the state change and still records zero in the exported log.
  const persist=input.useServerConnectionTime&&participantExecutionModeDefinitions[run.executionMode??defaultParticipantExecutionMode].saveResponses;
  return{testRun:{...run,updatedAt:recordedAt},originalResultModifiedAt:recordedAt,
   ...(persist?{originalTestState:{...state,CONNECTION:mode},originalNativeStateKeys:['CONNECTION']}:{}),testLogs:[{
   participantTestLogId:originalTestLogIdPrefix+input.id(),tenantId:run.tenantId,workspaceId:run.workspaceId,participantSessionId:run.participantSessionId,testRunId:run.testRunId,
   unitKey:null,originalUnitId:null,logKey:'"CONNECTION"',logContent:mode,timestamp:0,recordedAt
  }],activityEvents:[]};
 };
 return{
  async requireMonitor({token}){await monitor(token);},
  async requireOwner(request){await resolveOriginalOwnedTestScope(input,request.token,request.testNumber);},
  async send({token,body}){
   const actor=await monitor(token),fields=parseOriginalCommandFields(body),targets=[];
   for(const number of fields.testNumbers){const target=await input.repository.findOriginalCommandTarget(actor,number);if(!target)throw new FirstSliceError(404,'original_command_target_missing',`Test \`${number}\` not found. \`${fields.keyword}\` not committed.`);targets.push(target);}
   if(!targets.length)return;
   // Source nextval commits independently. Neither validation nor a failed
   // all-recipient INSERT may refund this globally reserved ID.
   const id=await input.repository.reserveOriginalCommandNumber(),stored=prepareOriginalCommandInsert(fields);
   await input.repository.appendOriginalCommand(actor,{id,...stored},targets);
  },
  async connectionLost({token,testNumber,stillDisconnected}){
   const {run}=await resolveOriginalOwnedTest(input,token,testNumber);
   await input.repository.mutateParticipantRun({...run,requiredAccessTokenHash:hashOriginalSessionToken(token)},
    ({testRun})=>stillDisconnected()?connectionEffect(testRun,'LOST'):null);
  },
  async pageConnectionLost({token,testNumber,pageId}){
   const {person,run,testNumber:number}=await resolveOriginalOwnedTest(input,token,testNumber);
   if(typeof pageId!=='string'||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(pageId))
    throw new FirstSliceError(400,'original_connection_page_invalid','A native participant page receipt is required.');
   const entry=person.originalOperationalMode?undefined:await findOriginalTestRosterEntry(input.repository,person);
   if(!entry||!participantExecutionModeDefinitions[entry.executionMode??defaultParticipantExecutionMode].saveResponses)
    throw new FirstSliceError(403,'original_test_forbidden','A saving participant Test is required.');
   const pageHash=hashOriginalNativeConnectionPage(token,pageId);
   const result=await input.repository.mutateParticipantRun({...run,requiredAccessTokenHash:hashOriginalSessionToken(token)},({testRun})=>{
    assertOriginalTestUnlocked(testRun,number);
    if(testRun.originalResultState?.nativeConnectionPageHash!==pageHash)return null;
    const effect=connectionEffect(testRun,'LOST')??{testRun,testLogs:[],activityEvents:[]};
    return {...effect,originalNativeConnectionPageHash:null};
   });
   if(!result)throw new FirstSliceError(403,'original_test_forbidden','The participant Test access is no longer current.');
  },
  async pending({token,testNumber}){
   const {scope}=await resolveOriginalOwnedTestScope(input,token,testNumber);
   return formatOriginalCommandsJson(await input.repository.listOriginalCommands(scope,null));
  },
  async poll({token,testNumber,body,nativeConnectionPage,acceptConnectionRevision}){
   const {scope}=await resolveOriginalOwnedTestScope(input,token,testNumber),last=readOriginalLastCommandId(body);
   const commands=await input.repository.listOriginalCommands(scope,last),wire=formatOriginalCommandsJson(commands);
   // Source reads/converts commands first: an unreadable command date or bad
   // body must fail before writing the conditional zero-clock POLLING event.
   if(input.useServerConnectionTime){
    if(nativeConnectionPage!==undefined&&(typeof nativeConnectionPage!=='string'||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(nativeConnectionPage)))
     throw new FirstSliceError(400,'original_connection_page_invalid','Invalid native participant page receipt.');
    const pageHash=nativeConnectionPage===undefined?undefined:hashOriginalNativeConnectionPage(token,nativeConnectionPage);
    const result=await input.repository.mutateParticipantRun({...scope,requiredAccessTokenHash:hashOriginalSessionToken(token)},
     ({testRun})=>{
      if(pageHash&&testRun.originalResultState?.nativeConnectionPageHash!==pageHash)
       throw new FirstSliceError(403,'original_test_forbidden','The participant page is no longer current.');
      return connectionEffect(testRun,'POLLING');
     });
    if(!result)throw new FirstSliceError(403,'original_test_forbidden','The participant Test access is no longer current.');
    // Polling conveys no authority for unrelated fields or controller commands.
    const revision=result.testRun.originalResultState?.nativeWriteGuard?.fields.CONNECTION;
    // Broadcaster cleanup can close a retained socket without a LOST transition.
    // The verified page still needs the existing CONNECTION revision to resume.
    const connection=result.testRun.originalTestState?.CONNECTION;
    if(pageHash&&revision!==undefined&&(connection==='POLLING'||connection==='WEBSOCKET'))
     acceptConnectionRevision?.(revision);
    return wire;
   }
   if(await input.repository.touchOriginalCommandPolling(scope,input.now()))await input.repository.appendOriginalTestLogs(scope,[{
    participantTestLogId:originalTestLogIdPrefix+input.id(),tenantId:scope.tenantId,workspaceId:scope.workspaceId,participantSessionId:scope.participantSessionId,testRunId:scope.testRunId,
    unitKey:null,originalUnitId:null,logKey:'"CONNECTION"',logContent:'POLLING',timestamp:0,recordedAt:input.now()
   }]);
   return wire;
  },
  async acknowledge({token,testNumber,commandNumber,nativeStateProtocol}){
   const {person,scope}=await resolveOriginalOwnedTestScope(input,token,testNumber),number=originalCommandInteger(commandNumber).toString();
   if(nativeStateProtocol!==undefined&&nativeStateProtocol!=='1')throw new FirstSliceError(400,'original_state_protocol_invalid','Invalid native Test-state protocol.');
   const native=nativeStateProtocol==='1';
   let transition:OriginalTimerTransition|undefined;
   if(native){
    const run=await input.repository.getTestRunById(scope.testRunId);
    let destination:OriginalTimerDestination|undefined;
    if(run&&input.resolveTimerDestination){
     const command=(await input.repository.listOriginalCommands(scope,null)).find(row=>row.id===number);
     if(command?.keyword.toLowerCase()==='goto'&&command.arguments[0]==='id'&&command.arguments[1]){
      destination=await input.resolveTimerDestination(person,run,command.arguments[1]);
     }
    }
    transition={timestamp:input.now(),destination};
   }
   const result=await input.repository.acknowledgeOriginalCommand(scope,number,native,transition);
   const outcome=typeof result==='object'&&result?result.outcome:result;
   if(outcome===null)throw new FirstSliceError(404,'original_command_missing',`Command \`${number}\` not found on test \`${scope.testNumber}\``);
   const reason=outcome==='executed'?'OK' as const:'OK, was already marked as executed' as const;
   return typeof result==='object'&&result?{reason,nativeStateBase:result.nativeStateBase}:reason;
  }
 };
}
