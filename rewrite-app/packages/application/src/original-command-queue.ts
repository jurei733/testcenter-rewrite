import type {ParticipantSession,TestRun,OriginalLoginBinding,OriginalNativeTestletTimer,OriginalTestResultState,Tenant,Workspace} from '@testcenter-rewrite-app/domain';
import {originalGotoKeepInheritedTimer} from '@testcenter-rewrite-app/contracts';
import type {OriginalOperationalLogin} from './original-operational-login.js';
import type {OriginalTestNumberRecord} from './original-test-number.js';
import type {OriginalCommandPacket} from './original-command-codec.js';
import {prepareOriginalCommandInsert} from './original-command-codec.js';
import {selectOwnedOriginalTestNumber} from './original-test-number.js';
import {assertOriginalTestLogInput} from './original-test-log.js';
import {prepareOriginalTestLock} from './original-test-lock.js';
import {originalParticipantGroupKeysEqual} from './original-participant-group.js';
import {FirstSliceError} from './first-slice-error.js';
import {resultParentUnavailable} from './result-artifact-parent.js';
import {readOriginalNativeStateBase} from './original-native-write-state.js';
import type {OriginalNativeStateWriteBase} from '@testcenter-rewrite-app/domain';

export type OriginalCommandActor=Pick<ParticipantSession,'tenantId'|'workspaceId'|'participantSessionId'|'groupKey'> & {originalLoginKey:string};
export type OriginalCommandDelivery=OriginalTestNumberRecord & OriginalCommandPacket & {commanderParticipantSessionId:string|null;executed:boolean};
export type OriginalTimerDestination={unitAlias:string;timerKey:string|null;inheritsTimer:boolean};
export type OriginalTimerTransition={timestamp:string;destination?:OriginalTimerDestination};
export type OriginalCommandRepository={
  reserveOriginalCommandNumber():Promise<string>;
  findOriginalCommandTarget(actor:OriginalCommandActor,testNumber:string):Promise<OriginalTestNumberRecord|null>;
  appendOriginalCommand(actor:OriginalCommandActor,command:OriginalCommandPacket,targets:OriginalTestNumberRecord[]):Promise<void>;
  listOriginalCommands(scope:OriginalTestNumberRecord,lastCommandId:string|null):Promise<OriginalCommandPacket[]>;
  acknowledgeOriginalCommand(scope:OriginalTestNumberRecord,commandNumber:string,nativeStateProtocol?:boolean,timerTransition?:OriginalTimerTransition):Promise<'executed'|'already'|{outcome:'executed'|'already';nativeStateBase:OriginalNativeStateWriteBase}|null>;
  touchOriginalCommandPolling(scope:OriginalTestNumberRecord,timestamp:string):Promise<boolean>;
};
type Collection<Row>=Map<string,Row>|Record<string,Row>;
export type OriginalCommandCollections={
  originalNativeCommands:Collection<OriginalCommandDelivery>;
  originalNativeCommandCounter:string;
  originalTestNumbers:Collection<OriginalTestNumberRecord>;
  originalTestRunsByNumber:Collection<string>;
  participantSessions:Collection<ParticipantSession>;
  testRuns:Collection<TestRun>;
  originalLoginBindings:Collection<OriginalLoginBinding>;
  originalOperationalLogins:Collection<OriginalOperationalLogin[]>;
  tenants:Collection<Tenant>;
  workspacesByScope:Collection<Workspace>;
};
const get=<Row>(c:Collection<Row>,key:string):Row|undefined=>c instanceof Map?c.get(key):Object.hasOwn(c,key)?c[key]:undefined;
const values=<Row>(c:Collection<Row>):Row[]=>c instanceof Map?[...c.values()]:Object.values(c);
const put=<Row>(c:Collection<Row>,key:string,value:Row):void=>{if(c instanceof Map)c.set(key,value);else Object.defineProperty(c,key,{value,writable:true,enumerable:true,configurable:true});};
const maximum=9223372036854775807n;
export function nextOriginalCommandNumber(counter:string):string{
  if(typeof counter!=='string'||!/^(?:0|[1-9][0-9]{0,18})$/.test(counter)||BigInt(counter)>maximum)throw new Error('Invalid native command counter.');
  if(BigInt(counter)===maximum)throw new Error('Native command number space is exhausted.');return(BigInt(counter)+1n).toString();
}
export function assertOriginalCommandPacket(command:OriginalCommandPacket):void{
  if(typeof command.id!=='string'||typeof command.timestamp!=='string'||!/^[1-9][0-9]{0,18}$/.test(command.id)||BigInt(command.id)>maximum||typeof command.keyword!=='string'||!Array.isArray(command.arguments)||command.arguments.some(a=>typeof a!=='string')||!/^\d{1,19}$/.test(command.timestamp))throw new TypeError('Invalid native command packet.');
  const prepared=prepareOriginalCommandInsert({...command,testNumbers:[]});
  if(prepared.keyword!==command.keyword||prepared.timestamp!==command.timestamp)throw new TypeError('Native command insertion requires canonical stored values.');
}
export type OriginalCommandActorMetadata=Pick<ParticipantSession,'tenantId'|'workspaceId'|'participantSessionId'|'originalLoginKey'|'originalNameSuffix'|'groupKey'> & {bindingGroupKey:string;enabled:boolean};
export function assertOriginalCommandActorMetadata(actor:OriginalCommandActor,metadata:OriginalCommandActorMetadata|null):void{
  if(!metadata||!metadata.enabled||metadata.participantSessionId!==actor.participantSessionId||metadata.tenantId!==actor.tenantId||metadata.workspaceId!==actor.workspaceId||metadata.originalLoginKey!==actor.originalLoginKey||typeof metadata.originalNameSuffix!=='string'||!originalParticipantGroupKeysEqual(metadata.groupKey,actor.groupKey)||!originalParticipantGroupKeysEqual(metadata.bindingGroupKey,actor.groupKey))throw new FirstSliceError(403,'original_monitor_forbidden','A current native group monitor is required.');
}
export function assertOriginalCommandActor(state:OriginalCommandCollections,actor:OriginalCommandActor):void{
  const person=get(state.participantSessions,actor.participantSessionId),binding=values(state.originalLoginBindings).find(b=>b.tenantId===actor.tenantId&&b.workspaceId===actor.workspaceId&&b.loginKey===actor.originalLoginKey);
  const enabled=values(state.tenants).some(t=>t.tenantId===actor.tenantId&&t.status==='active')&&values(state.workspacesByScope).some(w=>w.tenantId===actor.tenantId&&w.workspaceId===actor.workspaceId&&w.status==='active')&&(get(state.originalOperationalLogins,actor.tenantId+'::'+actor.workspaceId)??[]).some(login=>login.loginKey===actor.originalLoginKey&&login.loginMode==='monitor-group');
  assertOriginalCommandActorMetadata(actor,person&&binding?{...person,bindingGroupKey:binding.groupKey,enabled}:null);
}

function currentMapping(state:OriginalCommandCollections,input:OriginalTestNumberRecord):OriginalTestNumberRecord{
  assertOriginalTestLogInput(input);const mapped=selectOwnedOriginalTestNumber(input,get(state.originalTestNumbers,input.testRunId),get(state.testRuns,input.testRunId)??null,get(state.participantSessions,input.participantSessionId)??null);
  if(!mapped||get(state.originalTestRunsByNumber,input.testNumber)!==input.testRunId||(['testRunId','participantSessionId','tenantId','workspaceId','contentReleaseId'] as const).some(key=>mapped[key]!==input[key]))throw resultParentUnavailable();return mapped;
}
export function findOriginalCommandTargetCollection(state:OriginalCommandCollections,actor:OriginalCommandActor,testNumber:string):OriginalTestNumberRecord|null{
  assertOriginalCommandActor(state,actor);const runId=get(state.originalTestRunsByNumber,testNumber),mapping=runId?get(state.originalTestNumbers,runId):undefined;
  if(!mapping||mapping.tenantId!==actor.tenantId||mapping.workspaceId!==actor.workspaceId)return null;
  const person=get(state.participantSessions,mapping.participantSessionId),binding=person?values(state.originalLoginBindings).find(b=>b.tenantId===actor.tenantId&&b.workspaceId===actor.workspaceId&&b.loginKey===person.originalLoginKey):undefined;
  if(!person||!binding||!originalParticipantGroupKeysEqual(person.groupKey,actor.groupKey)||!originalParticipantGroupKeysEqual(binding.groupKey,actor.groupKey))return null;
  try{return{...currentMapping(state,mapping)};}catch{return null;}
}
export function appendOriginalCommandCollection(state:OriginalCommandCollections,actor:OriginalCommandActor,command:OriginalCommandPacket,targets:OriginalTestNumberRecord[]):void{
  assertOriginalCommandActor(state,actor);assertOriginalCommandPacket(command);
  if(BigInt(command.id)>BigInt(state.originalNativeCommandCounter)||!targets.length||new Set(targets.map(t=>t.testNumber)).size!==targets.length||values(state.originalNativeCommands).some(row=>row.id===command.id))throw new Error('Native command allocation or batch identity is invalid.');
  const rows=targets.map(target=>{const current=findOriginalCommandTargetCollection(state,actor,target.testNumber);if(!current||(['testRunId','participantSessionId','tenantId','workspaceId','contentReleaseId'] as const).some(k=>current[k]!==target[k]))throw resultParentUnavailable();return{testNumber:target.testNumber,testRunId:target.testRunId,participantSessionId:target.participantSessionId,tenantId:target.tenantId,workspaceId:target.workspaceId,contentReleaseId:target.contentReleaseId,id:command.id,keyword:command.keyword,arguments:[...command.arguments],timestamp:command.timestamp,commanderParticipantSessionId:actor.participantSessionId,executed:false};});
  for(const row of rows)put(state.originalNativeCommands,JSON.stringify([row.testRunId,row.id]),row);
}
export function selectOriginalCommands(rows:OriginalCommandDelivery[],lastCommandId:string|null):OriginalCommandPacket[]{
  const threshold=lastCommandId===null?null:rows.find(row=>row.id===lastCommandId)?.timestamp;
  if(lastCommandId!==null&&threshold===undefined)return[];
  return rows.filter(row=>!row.executed&&(threshold===null||BigInt(row.timestamp)>BigInt(threshold!)))
    .sort((a,b)=>BigInt(a.timestamp)<BigInt(b.timestamp)?-1:BigInt(a.timestamp)>BigInt(b.timestamp)?1:BigInt(a.id)<BigInt(b.id)?-1:1)
    .map(row=>({id:row.id,keyword:row.keyword,arguments:[...row.arguments],timestamp:row.timestamp}));
}
export function listOriginalCommandsCollection(state:OriginalCommandCollections,scope:OriginalTestNumberRecord,lastCommandId:string|null):OriginalCommandPacket[]{
  currentMapping(state,scope);return selectOriginalCommands(values(state.originalNativeCommands).filter(row=>row.testNumber===scope.testNumber&&row.testRunId===scope.testRunId&&row.participantSessionId===scope.participantSessionId&&row.tenantId===scope.tenantId&&row.workspaceId===scope.workspaceId&&row.contentReleaseId===scope.contentReleaseId),lastCommandId);
}
export function stopOriginalNativeTimer(timer:OriginalNativeTestletTimer,timestamp:string,paused=false):OriginalNativeTestletTimer{
  const {parkedByGoto: _,pendingGotoEntries: _entries,displayCeilingSeconds: _display,pausedFromExpiresAt: _pause,...stoppedTimer}=timer;
  const remaining=timer.expiresAt?Math.max(0,(Date.parse(timer.expiresAt)-Date.parse(timestamp))/1000):timer.remainingSeconds;
  if(remaining<=0)return {...stoppedTimer,status:'expired',remainingSeconds:0,updatedAt:timestamp,endedAt:timer.expiresAt??timestamp};
  return {...stoppedTimer,status:paused?'paused':'cancelled',remainingSeconds:paused?remaining:0,
    expiresAt:null,updatedAt:timestamp,endedAt:paused?null:timestamp,
    ...(paused&&timer.expiresAt?{pausedFromExpiresAt:timer.expiresAt}:{})};
}
export function prepareOriginalNativeTimerControl(
  before:TestRun['originalResultState'], command:Pick<OriginalCommandPacket,'id'|'keyword'|'arguments'>,
  {timestamp,destination}:OriginalTimerTransition
):TestRun['originalResultState']{
  const keyword=command.keyword.toLowerCase();
  if(!before||!['pause','resume','goto','terminate'].includes(keyword)||
    (before.nativeTimerControl&&BigInt(before.nativeTimerControl.commandId)>=BigInt(command.id)))return undefined;
  const now=Date.parse(timestamp),paused=keyword==='pause';
  const [address,unitAlias,description,timerPolicy]=command.arguments;
  const reopenMessage=/^\| closed timeblock reopened - new remaining time (\d+)(?:\.\d+)?$/.exec(description??'');
  const minutes=reopenMessage?Number(reopenMessage[1]):0;
  const timerKey=destination?.timerKey;
  const targetClock=timerKey?before.nativeTestletTimers?.[timerKey]:undefined;
  const resumeParkedTimer=keyword==='goto'&&address==='id'&&unitAlias&&timerKey&&
    targetClock?.status==='paused'&&targetClock.parkedByGoto ? {unitAlias,timerKey} : undefined;
  const hasRemainingTime=targetClock?.status==='running'&&Date.parse(targetClock.expiresAt??'')>now||
    targetClock?.status==='paused'&&targetClock.remainingSeconds>0;
  let reopen:NonNullable<OriginalTestResultState['nativeTimerControl']>['reopen'];
  if(keyword==='goto'&&address==='id'&&unitAlias&&timerKey&&!hasRemainingTime){
    if(destination.inheritsTimer){
      // A native jump without confirmation keeps the inherited balance even
      // if the deadline passes between the Monitor read and this acknowledgement.
      if(timerPolicy!==originalGotoKeepInheritedTimer&&(description===''||reopenMessage)){
        reopen={unitAlias,timerKey,minutes:null};
      }
    }else if(minutes>0&&Number.isSafeInteger(minutes)){
      reopen={unitAlias,timerKey,minutes};
    }
  }
  const timers=before.nativeTestletTimers;
  const guard=before.nativeWriteGuard;
  const gotoRecovery=keyword==='goto'&&destination&&guard ? {
    unitAlias:destination.unitAlias,
    ...(typeof reopen?.minutes==='number'?{minutes:reopen.minutes}:{}),
    unitRevision:guard.fields.CURRENT_UNIT_ID??0,
    controllerRevision:guard.fields.CONTROLLER??0
  } : undefined;
  // Native controller commands must retain their order even without a timer.
  // A controller write accepted after Resume still supersedes the ACK.
  const controllerCommand=guard&&keyword!=='goto';
  if(!timers&&!before.nativeTimerControl&&!reopen&&!gotoRecovery&&!controllerCommand)return undefined;
  const resumeFromControllerRevision=keyword==='resume'&&guard ? guard.fields.CONTROLLER??0 : undefined;
  const control={commandId:command.id,paused,...(reopen?{reopen}:{}),...(resumeParkedTimer?{resumeParkedTimer}:{}),
    ...(gotoRecovery?{gotoRecovery}:{}),
    ...(resumeFromControllerRevision===undefined?{}:{resumeFromControllerRevision})};
  if(!timers)return {...before,nativeTimerControl:control};
  const stopped=Object.fromEntries(Object.entries(timers).map(([id,prior])=>{
    const {pendingGotoEntries,...withoutEntries}=prior;
    const timer=keyword==='goto'||!pendingGotoEntries?prior:withoutEntries;
    if(keyword==='goto'&&id===destination?.timerKey){
      if(!resumeParkedTimer||!gotoRecovery||timer.remainingSeconds<=0)return [id,timer];
      return [id,{...timer,pendingGotoEntries:[...(pendingGotoEntries??[]),{commandId:command.id,unitAlias:gotoRecovery.unitAlias}]}];
    }
    if(keyword==='resume'||keyword==='goto'&&!destination||
      timer.status!=='running'&&(timer.status!=='paused'||paused))return [id,timer];
    // A jump from Pause leaves the old clock frozen. Only a later jump to
    // that block can activate it. A jump away from a running clock closes it.
    if(keyword==='goto'&&timer.status==='paused'&&timer.remainingSeconds>0){
      return [id,{...timer,parkedByGoto:true as const}];
    }
    return [id,stopOriginalNativeTimer(timer,timestamp,paused)];
  }));
  return {...before,nativeTimerControl:control,nativeTestletTimers:stopped};
}
export function acknowledgeOriginalCommandCollection(state:OriginalCommandCollections,scope:OriginalTestNumberRecord,commandNumber:string,nativeStateProtocol=false,timerTransition?:OriginalTimerTransition):'executed'|'already'|{outcome:'executed'|'already';nativeStateBase:OriginalNativeStateWriteBase}|null{
  currentMapping(state,scope);const key=JSON.stringify([scope.testRunId,commandNumber]),row=get(state.originalNativeCommands,key);if(!row||row.testNumber!==scope.testNumber||row.participantSessionId!==scope.participantSessionId||row.tenantId!==scope.tenantId||row.workspaceId!==scope.workspaceId||row.contentReleaseId!==scope.contentReleaseId)return null;
  const run=get(state.testRuns,scope.testRunId)!;
  const nativeStateBase=nativeStateProtocol?readOriginalNativeStateBase(run.originalResultState):undefined;
  const outcome=row.executed?'already':'executed';
  if(!row.executed){
    const originalResultState=timerTransition?prepareOriginalNativeTimerControl(run.originalResultState,row,timerTransition):undefined;
    if(originalResultState)put(state.testRuns,scope.testRunId,{...run,originalResultState});
    put(state.originalNativeCommands,key,{...row,executed:true});
  }
  return nativeStateBase?{outcome,nativeStateBase}:outcome;
}
export function prepareOriginalCommandPolling(timestamp:string,state:unknown,before:TestRun['originalResultState']):Pick<TestRun,'updatedAt'|'originalResultState'>|null{
  // Canonical controller entry can leave the native state projection unknown.
  // Delivery is independent: preserve that unknown history and never infer LOST.
  if(state===undefined)return null;
  if(!state||typeof state!=='object'||Array.isArray(state))throw new FirstSliceError(409,'original_test_state_unknown','The historical saved Test state is unavailable.');
  const connection=Object.hasOwn(state,'CONNECTION')?(state as Record<string,unknown>).CONNECTION:undefined;
  // Source uses PHP loose comparison with its nonempty LOST string.
  if(connection!=='LOST'&&connection!==true)return null;
  const {updatedAt,originalResultState}=prepareOriginalTestLock(timestamp,before,false);return{updatedAt,originalResultState};
}
export function touchOriginalCommandPollingCollection(state:OriginalCommandCollections,scope:OriginalTestNumberRecord,timestamp:string):boolean{
  currentMapping(state,scope);const run=get(state.testRuns,scope.testRunId)!,effect=prepareOriginalCommandPolling(timestamp,run.originalTestState,run.originalResultState);if(!effect)return false;put(state.testRuns,scope.testRunId,{...run,...effect});return true;
}
