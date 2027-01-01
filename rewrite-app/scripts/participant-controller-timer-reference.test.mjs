import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import ts from 'typescript';
import {loadController} from './timer-imports.mjs';
import {originalGotoKeepInheritedTimer} from '@testcenter-rewrite-app/contracts';
import {BehaviorSubject,ReplaySubject,Subject,interval,timer,lastValueFrom,firstValueFrom,of,Observable} from 'rxjs';
import {map,takeUntil} from 'rxjs/operators';
import {TestScheduler} from 'rxjs/testing';

const fixture=JSON.parse(readFileSync(new URL('./fixtures/original-controller-timer-lifetime.json',import.meta.url),'utf8'));
assert.equal(fixture.originalCommit,'ee2ab9ab64bd91209ef8534bbe6005838024e46d');
const source=`export const load=(interval,timer,lastValueFrom,of,Observable,map,takeUntil,Worker)=>{
${['interfaces','timer','ticker','service','controller','guard','unitHost'].map(key=>fixture.sources[key].extracted).join('\n')}
return {TestControllerService,TestControllerComponent,MaxTimerEvent,TimerData,UnitActivateGuard,UnithostComponent};};`;
const emitted=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
const {load}=await import('data:text/javascript;base64,'+Buffer.from(emitted).toString('base64'));

function setup({state='RUNNING',unit=true,locked=false}={}){
 const scheduler=new TestScheduler(assert.deepEqual);
 const original=load(period=>interval(period,scheduler),due=>timer(due,scheduler),lastValueFrom,of,Observable,map,takeUntil,undefined);
 const service=new original.TestControllerService(),root=new original.TestControllerComponent();
 const timerEvents=[],buffers=[],writes=[],navigation=[],locks=[];
 let release;
 const waiting=new Promise(done=>{release=done;});
 Object.assign(service,{testId:42,booklet:{config:{}},state$:new BehaviorSubject(state),timers$:new Subject(),timers:{},timerIntervalSubscription:null,currentTimerId:'',
  currentUnit:unit?{parent:{id:'timed',locked}}:null,
  testMode:{forceTimeRestrictions:false},timerWarningPoints:[],shouldShowConfirmationUI:()=>false,
  addToTestStateBuffer:(key,value)=>writes.push([key,JSON.parse(value)]),
  closeAllBuffers:(...args)=>{buffers.push(args);return waiting;},
  router:{navigate:(...args)=>{navigation.push(args);return Promise.resolve(true);}},
  bs:{lockTest:(...args)=>{locks.push(args);return of(true);}}
 });
 root.tcs=service;
 const subscription=service.timers$.subscribe(event=>{
  timerEvents.push({type:event.type,seconds:event.timeLeftSeconds});void root.handleTimer(event);
 });
 service.startTimer({id:'timed',restrictions:{timeMax:{minutes:5/60}}});
 scheduler.maxFrames=2500;scheduler.flush();
 assert.equal(service.timers.timed*60,3);
 assert.equal(service.currentTimerId,'timed');
 const pastDeadline=()=>{scheduler.maxFrames=10000;scheduler.flush();};
 return {original,service,root,timerEvents,buffers,writes,navigation,locks,release,pastDeadline,
  cleanup:()=>{release();service.finishTimer();subscription.unsubscribe();}};
}
const settle=async()=>{for(let n=0;n<8;n++)await Promise.resolve();};

test('actual Original code-first Unit host waits for the code, then starts its timer in place',async()=>{
 const f=setup();try{
  f.service.interruptTimer();f.service.timers.timed=0;
  const parent={id:'timed',timerId:'timed',locked:null,children:[],locks:{show:false,time:false,code:true,afterLeave:false},restrictions:{codeToEnter:{code:'Owned'},timeMax:{minutes:5/60}}};
  const unit={sequenceId:1,localIndex:0,parent,lockedAfterLeaving:false,state:{PRESENTATION_PROGRESS:'complete',RESPONSE_PROGRESS:'complete'}};
  parent.children.push(unit);
  Object.assign(f.service,{booklet:{config:{},units:{id:'timed'}},currentUnit:unit,currentUnitSequenceId:1,units:{1:unit},testlets:{timed:parent},navigation$:new Subject()});
  f.service.updateAllLocks();let prepared=0;
  const host=new f.original.UnithostComponent();Object.assign(host,{tcs:f.service,prepareIframe:()=>{prepared++;}});
  host.runUnit();assert.equal(prepared,0);assert.equal(f.service.currentTimerId,'');
  host.onSubmitCode('wrong');assert.equal(prepared,0);assert.equal(parent.locks.code,true);assert.equal(f.service.currentTimerId,'');
  host.onSubmitCode('oWnEd');assert.equal(prepared,1);assert.equal(parent.locked,null);assert.equal(f.service.currentTimerId,'timed');assert.equal(f.service.timers.timed*60,5);assert.equal(f.service.currentUnitSequenceId,1);assert.deepEqual(f.navigation,[]);
 }finally{f.cleanup();}
});

test('actual Original Resume redirects a leave-locked current Unit to the next accessible code-entry Unit',async()=>{
 const f=setup();try{
  const parent={id:'intro',locked:null,locks:{show:false,time:false,code:false,afterLeave:false},restrictions:{}};
  const codeParent={id:'protected',locked:{by:'code'},locks:{show:false,time:false,code:true,afterLeave:false},restrictions:{codeToEnter:{code:'owned'}}};
  const unit=(sequenceId,parent,lockedAfterLeaving)=>({sequenceId,localIndex:0,parent,lockedAfterLeaving,state:{PRESENTATION_PROGRESS:'complete',RESPONSE_PROGRESS:'complete'}});
  const first=unit(1,parent,true),second=unit(2,codeParent,false);
  Object.assign(f.service,{currentUnit:first,currentUnitSequenceId:1,units:{1:first,2:second},navigation$:new Subject()});
  const guard=new f.original.UnitActivateGuard();Object.assign(guard,{tcs:f.service,router:{parseUrl:redirect=>({redirect})}});
  f.service.router={navigate:async([url])=>{
   assert.equal(url,'/t/42/u/1');assert.deepEqual(await guard.canActivate({params:{u:'1'}}),{redirect:'/t/42/u/2'});return true;
  }};
  assert.equal(await f.root.handleCommand('resume',[]),true);
 }finally{f.cleanup();}
});

test('actual Original Pause interrupts immediately and retains time while its buffers wait beyond expiry',async()=>{
 const f=setup();try{
  const pending=f.root.handleCommand('pause',[]);
  assert.equal(f.service.currentTimerId,'');assert.equal(f.service.timerIntervalSubscription,null);
  assert.equal(f.service.state$.getValue(),'PAUSED');assert.equal(f.root.timerValue,null);
  assert.deepEqual(f.timerEvents.map(e=>e.type),['STARTED','STEP','STEP','INTERRUPTED']);
  assert.equal(f.buffers.length,1);f.pastDeadline();
  assert.equal(f.service.timers.timed*60,3);assert.deepEqual(f.navigation,[]);
  assert.deepEqual(f.timerEvents.map(e=>e.type),['STARTED','STEP','STEP','INTERRUPTED']);
  assert.deepEqual(f.writes,[['TESTLETS_TIMELEFT',{timed:5/60}]]);
  f.release();await pending;assert.equal(f.navigation.length,1);
  assert.equal(f.service.timers.timed*60,3);
 }finally{f.cleanup();}
});

for(const state of ['RUNNING','PAUSED'])test(`actual Original forced termination from ${state} stops the timer before its continuation and answer buffers`,async()=>{
 const f=setup({state});try{
  const pending=f.root.handleCommand('terminate',['lock']);
  assert.equal(f.service.state$.getValue(),state);
  assert.equal(f.service.currentTimerId,'');assert.equal(f.service.timerIntervalSubscription,null);
  assert.equal(f.root.timerValue,null);assert.equal(f.buffers.length,0);
  await settle();assert.equal(f.buffers.length,1);
  assert.equal(f.service.state$.getValue(),state==='PAUSED'?'TERMINATED_PAUSED':'TERMINATED');
  f.pastDeadline();assert.equal(f.service.timers.timed*60,3);
  assert.deepEqual(f.timerEvents.map(e=>e.type),['STARTED','STEP','STEP','INTERRUPTED']);
  assert.deepEqual(f.writes,[['TESTLETS_TIMELEFT',{timed:5/60}]]);
  assert.deepEqual(f.locks,[]);assert.deepEqual(f.navigation,[]);
  f.release();await pending;assert.equal(f.locks.length,1);assert.equal(f.navigation.length,1);
  assert.equal(f.service.timers.timed*60,3);
 }finally{f.cleanup();}
});

for(const [name,options] of [['ERROR',{state:'ERROR'}],['missing current Unit',{unit:false}],['locked immediate parent',{locked:true}]])
test(`actual Original forced termination bypasses interruption for ${name}, retaining the running timer through buffers`,async()=>{
 const f=setup(options);try{
  const pending=f.root.handleCommand('terminate',[]);
  assert.equal(f.service.currentTimerId,'timed');await settle();assert.equal(f.buffers.length,1);
  assert.equal(f.service.state$.getValue(),'TERMINATED');
  f.pastDeadline();assert.equal(f.service.timers.timed,0);
  assert.deepEqual(f.timerEvents.map(e=>e.type),['STARTED','STEP','STEP','STEP','STEP','ENDED']);
  assert.deepEqual(f.writes,[['TESTLETS_TIMELEFT',{timed:5/60}],['TESTLETS_TIMELEFT',{timed:0}]]);
  assert.deepEqual(f.navigation,[]);f.release();await pending;assert.equal(f.navigation.length,1);
 }finally{f.cleanup();}
});

test('actual Original exact TERMINATED early return leaves an existing timer and buffers untouched',async()=>{
 const f=setup({state:'TERMINATED'});try{
  assert.equal(await f.root.handleCommand('terminate',['lock']),true);
  assert.equal(f.service.currentTimerId,'timed');assert.deepEqual(f.buffers,[]);assert.deepEqual(f.locks,[]);assert.deepEqual(f.navigation,[]);
  f.pastDeadline();assert.equal(f.service.timers.timed,0);assert.equal(f.timerEvents.at(-1).type,'ENDED');
 }finally{f.cleanup();}
});

for(const [balance,enforce] of [[0,true],[0,false],[2,true]])test(`actual Original Resume and Unit host start ${balance===0?'the full authored time':'the positive balance'} after Pause (enforced=${enforce})`,async()=>{
 const f=setup();try{
  const parent={id:'timed',timerId:'timed',locked:null,locks:{show:false,time:false,code:false,afterLeave:false},restrictions:{timeMax:{minutes:5/60}}};
  const unit={sequenceId:1,localIndex:0,parent,lockedAfterLeaving:false,state:{PRESENTATION_PROGRESS:'complete',RESPONSE_PROGRESS:'complete'}};
  Object.assign(f.service,{currentUnit:unit,currentUnitSequenceId:1,units:{1:unit},testlets:{timed:parent},navigation$:new Subject(),testMode:{forceTimeRestrictions:enforce,showCode:false}});
  // A real zero STEP is independently proven by the native-Worker browser gate.
  await f.root.handleTimer(new f.original.TimerData(balance/60,'timed','STEP'));
  const pause=f.root.handleCommand('pause',[]);assert.equal(f.service.timers.timed*60,balance);assert.equal(parent.locks.time,false);f.release();await pause;
  let prepared=0;const host=new f.original.UnithostComponent(),guard=new f.original.UnitActivateGuard();
  Object.assign(host,{tcs:f.service,prepareIframe:()=>{prepared++;}});Object.assign(guard,{tcs:f.service,router:{parseUrl:redirect=>({redirect})}});
  f.service.router={navigate:async([url])=>{assert.equal(url,'/t/42/u/1');assert.equal(await guard.canActivate({params:{u:'1'}}),true);host.runUnit();return true;}};
  assert.equal(await f.root.handleCommand('resume',[]),true);assert.equal(f.service.state$.getValue(),'RUNNING');assert.equal(prepared,1);
  assert.equal(f.service.timers.timed*60,balance||5);assert.equal(f.service.currentTimerId,'timed');assert.equal(f.timerEvents.at(-1).type,'STARTED');assert.equal(parent.locks.time,false);
 }finally{f.cleanup();}
});

async function nativeExpiryFixture(replies, {remainingMilliseconds=1000, savedDisplay, savedResumed, expiresAt, exitPhase, nextClock,
 prepareNativePlayerHtml = async html => html, pauseTarget = 'pause'}={}, loadClock = loadController) {
 const scheduler = new TestScheduler(assert.deepEqual);
 const startedAt = '2026-11-25T12:00:00.000Z';
 const clock = {
  testletKey: 'timed', status: 'running', remainingMilliseconds, startedAt,
  expiresAt: expiresAt??new Date(Date.parse(startedAt)+remainingMilliseconds).toISOString(),
  exitPhase,
 };
 const pausedTimerKey = 'owned-paused-timer';
 const resumedTimerKey = 'owned-resumed-timer';
 const savedTimers = new Map(savedDisplay ? [[pausedTimerKey, JSON.stringify(savedDisplay)]] : []);
 if(savedResumed)savedTimers.set(resumedTimerKey,JSON.stringify(savedResumed));
 const {NativeTestController, NativeTimerBackend, NativeUnitHost, NativeTimerRoot, TimerData} = await loadClock({
  originalUiVersion: () => '19.0', timer: delay => timer(delay, scheduler),
  createTicker: () => interval(100, scheduler), performance: {now: () => scheduler.now()},
  UnitNavigationTarget: {PAUSE:pauseTarget, NEXT:'next', PREVIOUS:'previous', END:'end'},
  prepareNativePlayerDocument: async html => ({html: await prepareNativePlayerHtml(html), restoresAuthoredPageIds: false}),
  sessionStorage: {getItem: key => savedTimers.get(key), setItem: (key, value) => savedTimers.set(key,value), removeItem: key => savedTimers.delete(key)},
 });
 const controller = new NativeTestController();
 const unit = {alias: 'owned-unit', sequenceId: 2, parent: {timerId: 'timed', locks: {afterLeave: false}}};
 const events = [], expirations = [], entries = [];
 Object.assign(controller, {
  nativeCurrent: true, nativePlayer: {channel: {prepareUnitMove: () => undefined}}, currentUnit: unit,
  testMode: {forceTimeRestrictions: true}, pausedTimerKey,resumedTimerKey,
  currentTimerId: '', timerRefreshId: 0, timerIntervalSubscription: null, timers$: new Subject(), owned: subscribe => subscribe(), mds: {},
  bs: {timer: (_id, alias, action, {gotoCommandId,pausedDisplay}={}) => {
   if (action === 'enter') {
    entries.push({alias, gotoCommandId, pausedDisplay});
    return of(entries.length===1 ? clock : {...clock, ...nextClock});
   }
   assert.equal(action, 'expire');
   const reply = replies[expirations.length];
   assert.ok(reply, 'unexpected extra expiry request');
   expirations.push(scheduler.now());
   return of({...clock, ...reply});
  }},
 });
 controller.timers$.subscribe(event => {
  if (event.type !== 'STEP') events.push([scheduler.now(), event.type]);
 });
 assert.equal(await controller.startTimer({id: 'timed'}, unit, false, () => true), true);
 const advance = frame => {scheduler.maxFrames = frame;scheduler.flush();};
 return {controller, NativeTimerBackend, NativeUnitHost, NativeTimerRoot, TimerData, unit, clock, entries, expirations,
  events, advance, now: () => scheduler.now(), savedTimers, resumedTimerKey, pausedTimerKey};
}

for (const type of ['CANCELLED','ENDED']) {
 test(`native ${type} exhausts the timed Testlet and keeps its operator reentry scoped`, async () => {
  const {controller, NativeTimerRoot, TimerData, unit} = await nativeExpiryFixture([]);
  const testlet = (id, timerId, restrictions = {}) => ({
   id, timerId, restrictions, children: [], locked: null,
   locks: {show: false, time: false, code: false, afterLeave: false}
  });
  const rootTestlet = testlet('root', null);
  const timed = testlet('timed', 'timed', {timeMax: {minutes: 3}});
  const branch = testlet('branch', 'timed');
  const nested = testlet('nested', 'timed');
  const outside = testlet('outside', null);
  const intro = {sequenceId: 1, parent: timed};
  const nextUnit = {sequenceId: 3, parent: outside};
  unit.parent = nested;
  rootTestlet.children.push(timed, outside);
  timed.children.push(intro, branch);
  branch.children.push(nested);
  nested.children.push(unit);
  outside.children.push(nextUnit);
  const writes = [];
  const navigation = [];
  Object.assign(controller, {
   booklet: {units: rootTestlet, config: {silent_mode:'TRUE'}},
   testlets: {root:rootTestlet, timed, branch, nested, outside},
   timers: {timed: 0.5}, units: {1:intro, 2:unit, 3:nextUnit},
   currentUnitSequenceId: unit.sequenceId, checkCompleteness: () => [],
   unitAliasMap: {[unit.alias]:unit.sequenceId},
   state$: new BehaviorSubject('RUNNING'), updateNavigationState() {},
   addToTestStateBuffer: (key, value) => writes.push([key, JSON.parse(value)]),
   setUnitNavigationRequest: (...args) => {navigation.push(args); return Promise.resolve(true);}
  });
  const root = Object.assign(new NativeTimerRoot(), {tcs:controller});
  try {
   assert.equal(await root.handleTimer(new TimerData(0, 'timed', type)), true);
   assert.deepEqual(writes, [['TESTLETS_TIMELEFT', {timed:0}]]);
   assert.equal(timed.locks.time, true);
   assert.equal(branch.locked.through, timed);
   assert.equal(nested.locked.through, timed);
   assert.equal(outside.locked, null);
   assert.deepEqual(navigation, type === 'ENDED' ? [['next',true]] : []);

   controller.finishTimer();
   controller.currentUnit = intro;
   const description = 'closed timeblock reopened - new remaining time 0.4';
   await controller.executeGotoCommand(['id', 'owned-unit', description, originalGotoKeepInheritedTimer], '415');
   assert.equal(controller.timers.timed, 0);
   assert.equal(navigation.at(-1)[2].canEnterGoto(unit), false);

   await controller.executeGotoCommand(['id', 'owned-unit', description], '416');
   assert.equal(controller.timers.timed, 0.4);
   assert.equal(navigation.at(-1)[2].canEnterGoto(unit), true);
   assert.equal(navigation.at(-1)[2].refreshTimer(), true);

   controller.timers.timed = 0;
   controller.updateSingleLock(timed, 'time', true);
   controller.currentUnit = nextUnit;
   await controller.executeGotoCommand(['id', 'owned-unit', 'closed timeblock reopened - new remaining time 2'], '417');
   assert.equal(controller.timers.timed, 2);
   assert.equal(timed.locks.time, false);
   assert.equal(nested.locked, null);
   assert.equal(outside.locked, null);
   assert.equal(navigation.at(-1)[2].commandId, '417');
   assert.equal(navigation.at(-1)[2].canEnterGoto(unit), true);
  } finally {
   controller.finishTimer();
  }
 });
}

for (const [before, after, target] of [
 [true, true, 'next'], [true, false, 'previous'], [false, false, 'end']
]) {
 test(`native timer expiry routes to ${target} after applying all inherited time locks`, async () => {
  const {controller, NativeTimerRoot, TimerData, unit} = await nativeExpiryFixture([]);
  controller.finishTimer();
  const timed = {id: 'timed'};
  const branch = {locked: null};
  unit.parent = branch;
  const navigation = [];
  Object.assign(controller, {
   timers: {timed: 0.2}, testlets: {timed}, currentUnitSequenceId: 2,
   units: {
    1: {sequenceId: 1, parent: {locked: null}, lockedAfterLeaving: !before}, 2: unit,
    3: {sequenceId: 3, parent: branch}, 4: {sequenceId: 4, parent: {locked: null}, lockedAfterLeaving: !after}
   },
   checkCompleteness: () => [], shouldShowConfirmationUI: () => false,
   addToTestStateBuffer: () => {},
   updateSingleLock(owner, reason, value) {
    assert.equal(owner, timed);
    assert.deepEqual([reason, value], ['time', true]);
    branch.locked = {through: owner, reason};
   },
   setUnitNavigationRequest(...args) { navigation.push(args); return Promise.resolve(true); }
  });
  const root = Object.assign(new NativeTimerRoot(), {tcs: controller});
  assert.equal(await root.handleTimer(new TimerData(0, 'timed', 'ENDED')), true);
  assert.deepEqual(navigation, [[target, true]]);
  assert.equal(controller.timers.timed, 0);
 });
}

test('native Verona first selects the first accessible Unit independently of previous', async () => {
 const {controller} = await nativeExpiryFixture([]);
 controller.interruptTimer();
 const parent = {locked: null};
 controller.units = Object.fromEntries([1, 2, 3, 4].map(sequenceId => [
  sequenceId, {sequenceId, parent, lockedAfterLeaving: sequenceId === 1}
 ]));
 controller.currentUnit = controller.units[4];
 controller.checkCompleteness = () => [];
 const {first, previous, last} = controller.getNavigationState(4).targets;
 assert.deepEqual({first, previous, last}, {first: 2, previous: 3, last: 4});
});

test('native Verona follows owned aliases and relative commands through ordinary navigation', async () => {
 const {controller, NativeUnitHost} = await nativeExpiryFixture([]);
 controller.interruptTimer();
 const parent = {locked: null};
 const units = {
  1: {sequenceId: 1, id: 'shared', parent},
  2: {sequenceId: 2, id: 'shared', parent, lockedAfterLeaving: true},
  3: {sequenceId: 3, id: 'shared', parent}
 };
 const requested = [], denied = [];
 Object.assign(controller, {
  units,
  unitAliasMap: {next: 1, 'middle-alias': 2, 'current-alias': 3},
  currentUnitSequenceId: 3,
  currentUnit: units[3],
  checkCompleteness: () => [],
  setUnitNavigationRequest: (...args) => { requested.push(args); return Promise.resolve(true); }
 });
 const host = Object.assign(new NativeUnitHost(), {
  tcs: controller,
  handleNavigationDenial: reason => denied.push(reason)
 });
 const send = target => host.handleUnitNavigationRequestedNotification({
  type: 'vopUnitNavigationRequestedNotification', sessionId: 'current-alias', ...target
 });
 send({target: 'next'});
 send({targetRelative: '#first'});
 send({target: 'previous'});
 assert.deepEqual(requested, [['1'], ['#first'], ['#previous']]);
 send({target: 'middle-alias'});
 send({target: 'unassigned-alias'});
 send({targetRelative: 'end'});
 send({targetRelative: 'last'});
 assert.equal(requested.length, 3);
 assert.deepEqual(denied, Array.from({length: 4}, () => ({sourceUnitSequenceId: 3, reason: []})));
});

test('native GOTO saves only changed CodeToEnter and leave-lock snapshots', async () => {
 const {controller} = await nativeExpiryFixture([]);
 controller.interruptTimer();
 const testlet = (id, scope, code = false) => ({
  id,
  timerId: 'timed',
  locks: {afterLeave: scope === 'testlet', code},
  restrictions: {lockAfterLeaving: {scope}, ...(code ? {codeToEnter: {code: 'synthetic'}} : {})}
 });
 const unitScope = testlet('unit-scope', 'unit');
 const blockScope = testlet('block-scope', 'testlet', true);
 const siblingBlock = testlet('sibling-block', 'testlet');
 const writes = [];
 let navigation;
 Object.assign(controller, {
  state$: new BehaviorSubject('RUNNING'),
  units: {
   1: {sequenceId: 1, parent: unitScope, lockedAfterLeaving: true},
   2: {sequenceId: 2, parent: unitScope, lockedAfterLeaving: true},
   3: {sequenceId: 3, parent: blockScope, lockedAfterLeaving: false}
  },
  testlets: {[unitScope.id]: unitScope, [blockScope.id]: blockScope, [siblingBlock.id]: siblingBlock},
  updateSingleLock: (target, key, value) => { target.locks[key] = value; },
  addToTestStateBuffer: (key, value) => writes.push([key, JSON.parse(value)]),
  setUnitNavigationRequest: async (_target, _force, entry) => { navigation = entry; return true; }
 });
 const visit = async id => {
  const writesBefore = writes.length;
  await controller.executeGotoCommand([String(id)]);
  const unit = controller.units[id];
  assert.equal(navigation.canEnterGoto(unit), true);
  assert.equal(writes.length, writesBefore);
  assert.equal(navigation.acceptGoto(controller.units[2]), false);
  controller.currentUnit = unit;
  assert.equal(navigation.acceptGoto(unit), true);
 };
 await visit(1);
 await visit(1);
 await visit(3);
 await visit(3);
 assert.deepEqual(writes, [
  ['UNITS_LOCKED_AFTER_LEAVE', [2]],
  ['TESTLETS_LOCKED_AFTER_LEAVE', ['sibling-block']],
  ['TESTLETS_CLEARED_CODE', ['block-scope']]
 ]);
});

test('native GOTO leaves locks intact when the routed Unit becomes inaccessible before it loads', async () => {
 const {controller, unit} = await nativeExpiryFixture([]);
 controller.interruptTimer();
 Object.assign(unit.parent, {
  id: 'timed', locks: {afterLeave: true, code: true}, locked: {by: 'code', through: unit.parent}
 });
 unit.lockedAfterLeaving = true;
 let goto;
 Object.assign(controller, {
  units: {[unit.sequenceId]: unit},
  state$: new BehaviorSubject('RUNNING'),
  setUnitNavigationRequest: async (_target, _force, entry) => { goto = entry; return true; },
  addToTestStateBuffer: () => assert.fail('a denied exact entry must not write test state')
 });
 await controller.executeGotoCommand([String(unit.sequenceId)]);
 assert.equal(goto.canEnterGoto(unit), true);

 for (const lock of ['show', 'time']) {
  unit.parent.locks[lock] = true;
  assert.equal(goto.canEnterGoto(unit), false);
  assert.equal(goto.acceptGoto(unit), false);
  unit.parent.locks[lock] = false;
 }
 unit.parent.locked = {by: 'code', through: {id: 'ancestor'}};
 assert.equal(goto.canEnterGoto(unit), false);
 assert.equal(goto.acceptGoto(unit), false);
 assert.equal(unit.lockedAfterLeaving, true);
 assert.deepEqual(unit.parent.locks, {afterLeave: true, code: true, show: false, time: false});
});

for(const [action,status,event] of [['cancel','cancelled','CANCELLED'],['interrupt','paused','INTERRUPTED']]){
 test(`native ${action} sends its observed phase and consumes a superseded exit once`, async () => {
  const {controller,NativeTimerBackend,unit,clock,events}=await nativeExpiryFixture([],{
   exitPhase:'observed-phase',nextClock:{exitPhase:'new-phase'}
  });
  const backend=new NativeTimerBackend(),requests=[];
  const enterBackend=controller.bs;
  const superseded={...clock,exitPhase:'new-phase',exitSuperseded:true};
  const accepted={...clock,status,expiresAt:null};
  backend.backendUrl='/';
  backend.http={patch:(path,body)=>{
   requests.push({path,body:JSON.parse(JSON.stringify(body))});
   return of(requests.length===1?superseded:accepted);
  }};
  controller.nativeTestId='42';
  controller.bs=backend;
  assert.equal(await controller.prepareTimedBlockExit(action)(),false);
  assert.deepEqual(requests,[{path:'/test/42/timer',body:{unitAlias:'owned-unit',action,expectedExitPhase:'observed-phase'}}]);
  assert.equal(controller.visibleTimer.exitPhase,clock.exitPhase);
  assert.deepEqual(events,[[0,'STARTED']]);
  controller.bs=enterBackend;
  assert.equal(await controller.startTimer({id:'timed'},unit,false,()=>true),true);
  controller.bs=backend;
  assert.equal(await controller.prepareTimedBlockExit(action)(),true);
  assert.equal(requests.length,2);
  assert.equal(requests[1].body.expectedExitPhase,'new-phase');
  assert.equal(controller.visibleTimer,undefined);
  assert.deepEqual(events,[[0,'STARTED'],[0,'STARTED'],[0,event]]);
 });
}

test('a reloaded timer restores the display only for the same server clock', async () => {
 const matching = {testletKey:'timed', startedAt:'2026-11-25T12:00:00.000Z', displayedSeconds:2};
 const different = {...matching, startedAt:'2026-11-25T11:59:00.000Z', displayedSeconds:0};
 const replies = [{status:'expired', remainingMilliseconds:0}];
 for(const [savedDisplay, expectedDisplay] of [[matching,2],[different,3]]){
  const fixture = await nativeExpiryFixture(replies,{remainingMilliseconds:2460,savedDisplay});
  assert.equal(fixture.controller.visibleTimer.data.displayedSeconds,expectedDisplay);
  assert.equal(fixture.savedTimers.has(fixture.pausedTimerKey),false);
  fixture.advance(2460);
  assert.deepEqual(fixture.expirations,[2460]);
  assert.deepEqual(fixture.events,[[0,'STARTED'],[2460,'ENDED']]);
 }
});

test('resuming a clock leaves the other paused block displays available', async () => {
 const current = {testletKey:'timed', startedAt:'2026-11-25T12:00:00.000Z', displayedSeconds:2};
 const parked = {...current,testletKey:'other',displayedSeconds:15};
 const fixture = await nativeExpiryFixture([],{remainingMilliseconds:2460,savedDisplay:[current,parked]});
 assert.equal(fixture.controller.visibleTimer.data.displayedSeconds,2);
 assert.deepEqual(JSON.parse(fixture.savedTimers.get(fixture.pausedTimerKey)),parked);
 assert.equal(fixture.controller.consumePausedTimerDisplay(parked),15);
 assert.equal(fixture.savedTimers.has(fixture.pausedTimerKey),false);
});

test('a document reload retains a resumed display only while its timer identity and deadline match', async () => {
 const savedDisplay={testletKey:'timed',startedAt:'2026-11-25T12:00:00.000Z',displayedSeconds:65};
 const resumed=await nativeExpiryFixture([],{remainingMilliseconds:65840,savedDisplay});
 const savedResumed=JSON.parse(resumed.savedTimers.get(resumed.resumedTimerKey));
 assert.equal(resumed.controller.visibleTimer.data.displayedSeconds,65);
 assert.equal(resumed.savedTimers.has(resumed.pausedTimerKey),false);
 const cases=[
  {remainingMilliseconds:65106,expiresAt:savedResumed.expiresAt,expected:65},
  {remainingMilliseconds:63870,expiresAt:savedResumed.expiresAt,expected:64},
  {remainingMilliseconds:65106,expiresAt:'2026-11-25T12:02:00.000Z',expected:66}
 ];
 for(const {remainingMilliseconds,expiresAt,expected} of cases){
  const reloaded=await nativeExpiryFixture([{status:'expired',remainingMilliseconds:0}],{remainingMilliseconds,expiresAt,savedResumed});
  assert.equal(reloaded.controller.visibleTimer.data.displayedSeconds,expected);
  reloaded.advance(remainingMilliseconds);
  assert.deepEqual(reloaded.events,[[0,'STARTED'],[remainingMilliseconds,'ENDED']]);
 }
});

test('native countdown waits for the authoritative remaining milliseconds before advancing', async () => {
 const fixture = await nativeExpiryFixture([{remainingMilliseconds: 18}, {status:'expired',remainingMilliseconds:0}]);
 fixture.advance(1017);
 assert.deepEqual(fixture.expirations, [1000]);
 assert.deepEqual(fixture.events, [[0,'STARTED']]);
 fixture.advance(1018);
 assert.deepEqual(fixture.expirations, [1000,1018]);
 assert.deepEqual(fixture.events, [[0,'STARTED'],[1018,'ENDED']]);
 assert.equal(fixture.controller.currentTimerId, '');
});

test('interrupting the native countdown retires a pending expiry retry', async () => {
 const fixture = await nativeExpiryFixture([{remainingMilliseconds: 18}]);
 fixture.advance(1000);
 fixture.controller.interruptTimer();
 fixture.advance(1030);
 assert.deepEqual(fixture.expirations, [1000]);
 assert.deepEqual(fixture.events, [[0,'STARTED'],[1000,'INTERRUPTED']]);
});

test('a late expiry response for a replaced server deadline cannot advance the old clock', async () => {
 const fixture = await nativeExpiryFixture([{status:'expired',remainingMilliseconds:0,expiresAt:'2026-11-25T12:00:02.000Z'}]);
 fixture.advance(1030);
 assert.deepEqual(fixture.expirations, [1000]);
 assert.deepEqual(fixture.events, [[0,'STARTED']]);
 fixture.controller.interruptTimer();
});

for (const pending of ['resources', 'resource error', 'timer reply', 'timer error', 'player preparation']) {
 test(`a newer Pause retires the pending owned GOTO ${pending}`, async () => {
  let prepare, readyToPrepare, finishPause;
  const prepared = new Promise(resolve => {prepare = resolve;});
  const preparing = new Promise(resolve => {readyToPrepare = resolve;});
  const pausedNavigation = new Promise(resolve => {finishPause = resolve;});
  const f = await nativeExpiryFixture([], {remainingMilliseconds: 3000,
   prepareNativePlayerHtml: () => {readyToPrepare(); return prepared;}});
  const timerPending = pending === 'timer reply' || pending === 'timer error';
  const resourcePending = pending === 'resources' || pending === 'resource error';
  const destination = {...f.unit, alias:'owned-destination', sequenceId:3, parent:{...f.unit.parent, id:'timed'}};
  const resources = new Subject();
  const timerReply = new Subject();
  const timerRequests = [];
  let navigationInfo, entering, preparations = 0, mounted = 0;
  Object.assign(f.controller, {
   currentUnitSequenceId: f.unit.sequenceId,
   state$: new BehaviorSubject('RUNNING'),
   unitContentReady$: new Subject(),
   units: {[f.unit.sequenceId]:f.unit, [destination.sequenceId]:destination},
   unitAliasMap: {[destination.alias]:destination.sequenceId},
   testlets: {timed:{id:'timed'}},
   updateSingleLock: () => {},
   clearCodeLock: () => {},
   unitBlockResourcesLoaded$: () => resources,
   getPlayer: () => 'owned player',
   updateNavigationState: () => {},
   setUnitNavigationRequest: async (target, _force, entry) => {
    if (target === 'pause') return pausedNavigation;
    assert.equal(target, String(destination.sequenceId));
    navigationInfo = entry;
    return true;
   }
  });
  Object.defineProperty(f.controller,'currentUnit',{
   get: () => f.controller.units[f.controller.currentUnitSequenceId]
  });
  if (timerPending) f.controller.interruptTimer();
  f.controller.bs.timer = (_id, alias, action, {gotoCommandId:commandId} = {}) => {
   timerRequests.push({alias,action,commandId});
   return timerReply;
  };
  const host = new f.NativeUnitHost();
  Object.assign(host, {
   tcs:f.controller, unitEntry:0, subscriptions:{},
   router:{currentNavigation:()=>({extras:{info:navigationInfo}})},
   pageService:{updateValidPages:()=>{}},
   mds:{http:{isCurrent:true},appSubTitle$:new Subject()},
   iFrameHostElement:{nativeElement:{hasChildNodes:()=>false}},
   prepareUnit:()=>{preparations++;entering=host.runUnit();},
   prepareIframe:()=>{mounted++;}
  });
  await f.controller.executeGotoCommand(['id',destination.alias], '101');
  host.open(destination.sequenceId);
  if (!resourcePending) resources.complete();
  if (pending === 'player preparation') await preparing;
  assert.deepEqual(timerRequests,timerPending ? [{alias:destination.alias,action:'enter',commandId:'101'}] : []);
  const pausing = f.controller.pause();
  assert.equal(f.controller.state$.getValue(),'PAUSED');
  assert.equal(f.controller.currentTimerId,'');
  if (pending === 'resources') resources.complete();
  if (pending === 'resource error') resources.error(new Error('late owned resource error'));
  if (pending === 'timer error') timerReply.error(new Error('late owned timer error'));
  if (pending === 'timer reply') timerReply.next(f.clock);
  prepare('owned player');
  assert.equal(preparations,resourcePending ? 0 : 1);
  await entering;
  assert.equal(f.controller.currentTimerId,'');
  assert.equal(f.controller.timerIntervalSubscription,null);
  assert.equal(host.mds.appError,undefined);
  assert.equal(mounted,0);
  finishPause(true);
  await pausing;
 });
}


async function unitJournalFixture({waitForBTimer = false, restoreRunningPlayer = false, finishBOnCNavigation = false} = {}) {
  const {controller, NativeUnitHost, NativeTimerRoot, clock} = await nativeExpiryFixture([]);
  controller.interruptTimer();
 const units = [null, ...['A', 'B', 'C'].map((alias, index) => ({
   alias, sequenceId: index + 1, parent: {id: alias, locks: {afterLeave: false}}, state: {}
  }))];
  const timerReply = new Subject();
  const timerRequests = [];
  if (waitForBTimer) units[2].parent.timerId = 'timed';
  if (restoreRunningPlayer) units[3].state.PLAYER = 'RUNNING';
  const gatedB = new ReplaySubject(1);
  const gatedC = new ReplaySubject(1);
  const resources = [null, of(100), gatedB, gatedC];
  const finish = gate => {gate.next(100);gate.complete();};
  const journal = [], mounted = [];
  let host, navigation, query = {};
  const router = {
   url: '/native-test/1/u/1',
   currentNavigation: () => navigation,
   lastSuccessfulNavigation: () => undefined,
   parseUrl: () => ({queryParams: query}),
   async navigate([url], extras) {
    navigation = {extras};
    if (url.endsWith('/status')) {
     host.ngOnDestroy();
     host = undefined;
     return true;
    }
    const id = Number(url.split('/').at(-1));
    const nextQuery = extras.queryParams;
    if (id === 3 && finishBOnCNavigation) finish(gatedB);
    open(id, !host || query.reload !== nextQuery.reload);
    query = nextQuery;
    return true;
   }
  };
  function open(id, queryReload) {
   host ??= Object.assign(new NativeUnitHost(), {
    tcs: controller, unitEntry: 0, subscriptions: {}, router,
    pageService: {updateValidPages() {}},
    mds: {http: {isCurrent: true}, appSubTitle$: new Subject()},
    iFrameHostElement: {nativeElement: {hasChildNodes: () => false}},
    apiService: {channel: {clear() {}}},
    prepareIframe: () => {
     mounted.push(controller.currentUnit.alias);
     host.playerLease = {};
    }
   });
   host.open(id, queryReload);
  }
  Object.assign(controller, {
   router, units, testId: '1', booklet: {}, state$: new BehaviorSubject('RUNNING'),
   testlets: {timed: {id: 'timed'}},
   unitContentReady$: new Subject(), closeAllBuffers: async () => {},
   clearCodeLock() {}, updateSingleLock() {}, restoreTime() {}, updateNavigationState() {},
   unitBlockResourcesLoaded$: id => resources[id],
   getPlayer: () => 'local synthetic player',
   addToTestStateBuffer: (key, content) => journal.push([key, content]),
   AddToUnitStateBuffer: (id, [row]) => journal.push([units[id].alias, row.key, row.content])
  });
  Object.defineProperty(controller, 'currentUnit', {get: () => units[controller.currentUnitSequenceId]});
  controller.bs.timer = (_id, alias, action, {gotoCommandId} = {}) => {
   timerRequests.push({alias, action, gotoCommandId});
   return timerReply;
  };
  return {
   controller, NativeTimerRoot, open, gatedB, gatedC, finish, journal, mounted, timerRequests,
   releaseTimer: () => timerReply.next(clock),
   reload: () => query.reload,
   cleanup: () => {host?.ngOnDestroy(); controller.interruptTimer();}
  };
}

for (const pause of [true, false]) {
 test(`the Unit journal skips a discarded GOTO when the host is ${pause ? 'recreated after Pause' : 'reused after a reload'}`, async () => {
  const {controller, open, finish, gatedB, gatedC, journal, mounted, reload, cleanup} =
   await unitJournalFixture({finishBOnCNavigation: !pause});
  try {
   open(1, true);
   await settle();
   assert.deepEqual(mounted, ['A']);
   const discardedUnit = controller.units[2];
   discardedUnit.parent.restrictions = {lockAfterLeaving: {scope: 'unit'}};
   discardedUnit.lockedAfterLeaving = true;
   journal.length = 0;
   await controller.executeGotoCommand(['2'], '101');
   if (pause) {
    await controller.pause();
    finish(gatedB);
   } else {
    await controller.executeGotoCommand(['2'], '102');
    assert.ok(reload());
   }
   await controller.executeGotoCommand(['3'], '103');
   assert.deepEqual(journal, []);
   finish(gatedC);
   await settle();
   assert.deepEqual(journal, [['CURRENT_UNIT_ID', 'C'], ['C', 'PLAYER', 'LOADING']]);
   assert.equal(discardedUnit.lockedAfterLeaving, true);
   assert.deepEqual(mounted, ['A', 'C']);
  } finally {
   cleanup();
  }
 });
}

test('Pause and GOTO retain only the first LOADING for a Unit still waiting on its timer reply', async () => {
 const {controller, open, finish, gatedB, gatedC, journal, mounted, timerRequests, releaseTimer, cleanup} =
  await unitJournalFixture({waitForBTimer: true});
 try {
  open(1, true);
  await settle();
  journal.length = 0;
  await controller.executeGotoCommand(['2'], '101');
  finish(gatedB);
  assert.deepEqual(timerRequests, [{alias: 'B', action: 'enter', gotoCommandId: '101'}]);
  assert.deepEqual(journal, [['CURRENT_UNIT_ID', 'B'], ['B', 'PLAYER', 'LOADING']]);
  assert.deepEqual(mounted, ['A']);
  await controller.pause();
  releaseTimer();
  await controller.executeGotoCommand(['3'], '103');
  finish(gatedC);
  await settle();
  assert.deepEqual(journal.filter(row => row[1] === 'PLAYER'), [
   ['B', 'PLAYER', 'LOADING'], ['C', 'PLAYER', 'LOADING']
  ]);
  assert.deepEqual(mounted, ['A', 'C']);
 } finally {
  cleanup();
 }
});

for (const pause of [false, true]) {
 test(`reopening a closed timer journals its destination only after the clock is ready${pause ? ' and never after Pause' : ''}`, async () => {
  const {controller, NativeTimerRoot, open, finish, gatedB, journal, mounted, timerRequests, releaseTimer, cleanup} =
   await unitJournalFixture({waitForBTimer: true});
  const root = Object.assign(new NativeTimerRoot(), {tcs: controller});
  controller.timers = {timed: 0};
  controller.unitAliasMap = {B: 2};
  controller.testlets.timed.restrictions = {timeMax: {minutes: 1}};
  delete controller.restoreTime;
  controller.shouldShowConfirmationUI = () => false;
  const subscription = controller.timers$.subscribe(timer => {void root.handleTimer(timer);});
  try {
   open(1, true);
   await settle();
   journal.length = 0;
   await controller.executeGotoCommand(['id', 'B', '| closed timeblock reopened - new remaining time 1'], '101');
   finish(gatedB);
   assert.deepEqual(timerRequests, [{alias: 'B', action: 'enter', gotoCommandId: '101'}]);
   assert.deepEqual(journal, [['B', 'PLAYER', 'LOADING']]);
   if (pause) await controller.pause();
   releaseTimer();
   await settle();
   const updates = journal.filter(([key]) => key === 'TESTLETS_TIMELEFT' || key === 'CURRENT_UNIT_ID');
   assert.deepEqual(updates, pause ? [] : [['TESTLETS_TIMELEFT', JSON.stringify({timed: 1 / 60})], ['CURRENT_UNIT_ID', 'B']]);
   assert.deepEqual(mounted, pause ? ['A'] : ['A', 'B']);
  } finally {
   subscription.unsubscribe();
   cleanup();
  }
 });
}

for (const origin of ['Monitor GOTO', 'participant navigation', 'browser reload']) {
 test(`the Unit journal handles Pause and Resume after ${origin}`, async () => {
  const {controller, open, finish, gatedB, gatedC, journal, mounted, cleanup} =
   await unitJournalFixture({restoreRunningPlayer: origin === 'browser reload'});
  try {
   finish(gatedC);
   if (origin === 'browser reload') open(3, true);
   else {
    open(1, true);
    await settle();
    if (origin === 'Monitor GOTO') await controller.executeGotoCommand(['3'], '103');
    else await controller.setUnitNavigationRequest('3');
   }
   await settle();
   assert.equal(mounted.at(-1), 'C');
   journal.length = 0;
   await controller.pause();
   await controller.resume();
   await settle();
   const loadingRows = () => journal.filter(row => row[1] === 'PLAYER');
   const loadingC = ['C', 'PLAYER', 'LOADING'];
   assert.deepEqual(loadingRows(), origin === 'participant navigation' ? [loadingC, loadingC] : [loadingC]);
   assert.deepEqual(mounted.slice(-2), ['C', 'C']);

   if (origin === 'participant navigation') {
    journal.length = 0;
    finish(gatedB);
    await controller.setUnitNavigationRequest('2');
    await settle();
    assert.deepEqual(loadingRows(), [loadingC, ['B', 'PLAYER', 'LOADING']]);
   }
  } finally {
   cleanup();
  }
 });
}

test('two same-Unit GO TO requests use distinct reloads and retire the first entry', async () => {
 const f = await nativeExpiryFixture([], {remainingMilliseconds:3000});
 const navigations = [];
 Object.assign(f.controller, {
  booklet:{config:{}}, currentUnitSequenceId:f.unit.sequenceId,
  state$:new BehaviorSubject('RUNNING'),
  units:{[f.unit.sequenceId]:f.unit},
  unitAliasMap:{[f.unit.alias]:f.unit.sequenceId},
  updateSingleLock:()=>{},
  clearCodeLock:()=>{},
  router:{
   url:'/native-test/1/u/2',
   parseUrl:()=>({queryParams:{reload:String(navigations.at(-1)?.queryParams.reload)}}),
   navigate:(_target,options)=>{navigations.push(options);return Promise.resolve(true);}
  }
 });
 const beginning=Date.now();
 await f.controller.executeGotoCommand(['id',f.unit.alias], '101');
 const first=navigations[0];
 assert.equal(first.info.ownsGoto(),true);
 await f.controller.executeGotoCommand(['id',f.unit.alias], '102');
 const second=navigations[1];
 assert.ok(first.queryParams.reload>=beginning);
 assert.notEqual(first.queryParams.reload,second.queryParams.reload);
 assert.equal(first.info.ownsGoto(),false);
 assert.equal(second.info.ownsGoto(),true);
});

test('native Resume requests timed Unit entry even when its old countdown is still active', async () => {
 const deadline = '2026-11-25T12:00:18.000Z';
 const f = await nativeExpiryFixture([{status:'expired', remainingMilliseconds:0, expiresAt:deadline}],
  {remainingMilliseconds:3000,nextClock:{expiresAt:deadline,remainingMilliseconds:2455,displayCeilingSeconds:2}});
 f.advance(500);
 const priorDisplay = f.controller.visibleTimer.data.displayedSeconds;
 const navigations = [];
 Object.assign(f.controller, {
  state$: new BehaviorSubject('RUNNING'),
  setUnitNavigationRequest: async (...args) => {navigations.push(args);return true;},
  testlets: {timed: {id:'timed'}}, getPlayer: () => 'owned player', updateNavigationState: () => {},
 });
 assert.equal(await f.controller.resume(),true);
 const [[target, force, entry]] = navigations;
 assert.equal(target,'2');
 assert.equal(force,true);
 assert.equal(entry.unitSequenceId,2);
 assert.equal(entry.refreshTimer(),true);
 const host = new f.NativeUnitHost();
 let ready = 0;
 Object.assign(host,{tcs:f.controller,mds:{http:{isCurrent:true}},refreshTimer:entry.refreshTimer,prepareIframe:()=>{ready++;}});
 f.unit.parent.locked = {by:'code'};
 await host.runUnit();
 assert.equal(f.entries.length,1);
 assert.equal(ready,0);
 f.unit.parent.locked = null;
 await host.runUnit();
 assert.equal(ready,1);
 assert.deepEqual(f.entries,[{alias:f.unit.alias,gotoCommandId:undefined,pausedDisplay:undefined},
  {alias:f.unit.alias,gotoCommandId:undefined,
   pausedDisplay:{startedAt:f.clock.startedAt,expiresAt:f.clock.expiresAt,displayedSeconds:priorDisplay}}]);
 assert.equal(f.controller.visibleTimer.data.displayedSeconds,2);
 await host.runUnit();
 assert.equal(f.entries.length,2);
 f.advance(3000);
 assert.deepEqual(f.expirations,[2955]);
 assert.deepEqual(f.events,[[0,'STARTED'],[500,'STARTED'],[2955,'ENDED']]);
});

test('re-entering a running timer with the same deadline retains the existing ticker', async () => {
 const f = await nativeExpiryFixture([{status:'expired',remainingMilliseconds:0}],
  {remainingMilliseconds:3000,nextClock:{remainingMilliseconds:2500}});
 f.advance(500);
 const ticker = f.controller.timerIntervalSubscription;
 assert.equal(await f.controller.startTimer({id:'timed'},f.unit,false,()=>true),true);
 assert.equal(f.controller.timerIntervalSubscription,ticker);
 assert.equal(f.entries.length,2);
 f.advance(3000);
 assert.deepEqual(f.expirations,[3000]);
 assert.deepEqual(f.events,[[0,'STARTED'],[3000,'ENDED']]);
});

for (const pending of ['timer reply', 'timer error', 'player preparation']) {
 test(`a newer Pause retires a pending Resume ${pending} before navigation completes`, async () => {
  let prepare, readyToPrepare, finishPause;
  const prepared = new Promise(resolve => {prepare = resolve;});
  const preparing = new Promise(resolve => {readyToPrepare = resolve;});
  const pausedNavigation = new Promise(resolve => {finishPause = resolve;});
  const f = await nativeExpiryFixture([], {remainingMilliseconds: 3000,
   prepareNativePlayerHtml: () => {readyToPrepare(); return prepared;}});
  const reply = new Subject();
  let resumeEntry;
  Object.assign(f.controller, {
   state$: new BehaviorSubject('RUNNING'),
   setUnitNavigationRequest: async (target, _force, entry) => {
    if (target === 'pause') return pausedNavigation;
    resumeEntry = entry;
    return true;
   },
   testlets: {timed: {id:'timed'}},
   getPlayer: () => 'owned player',
   updateNavigationState: () => {}
  });
  f.controller.bs.timer = () => reply;
  await f.controller.resume();
  const host = new f.NativeUnitHost();
  let mounted = 0;
  Object.assign(host, {tcs:f.controller, mds:{http:{isCurrent:true}}, refreshTimer:resumeEntry.refreshTimer,
   prepareIframe: () => {mounted++;}});
  const entering = host.runUnit();
  if (pending === 'player preparation') {
   reply.next(f.clock);
   await preparing;
  }
  const pausing = f.controller.pause();
  assert.equal(f.controller.state$.getValue(), 'PAUSED');
  assert.equal(f.controller.currentTimerId, '');
  if (pending === 'timer error') reply.error(Error('late owned timer error'));
  else if (pending === 'timer reply') reply.next({...f.clock, expiresAt:'2026-11-25T12:00:18.000Z'});
  prepare('owned player');
  await entering;
  assert.equal(f.controller.currentTimerId, '');
  assert.equal(f.controller.timerIntervalSubscription, null);
  assert.equal(host.mds.appError, undefined);
  assert.equal(mounted, 0);
  finishPause(true);
  await pausing;
 });
}

for (const [action, event] of [['cancel', 'CANCELLED'], ['interrupt', 'INTERRUPTED']]) {
 test(`a current ${action} reply retires its own timer`, async () => {
  const f = await nativeExpiryFixture([], {remainingMilliseconds: 3000});
  f.controller.bs.timer = (_id, alias, requestedAction) => {
   assert.equal(alias, f.unit.alias);
   assert.equal(requestedAction, action);
   return of({...f.clock, status:action === 'cancel' ? 'cancelled' : 'paused', expiresAt:null});
  };
  assert.equal(await f.controller.prepareTimedBlockExit(action)(),true);
  assert.equal(f.controller.currentTimerId, '');
  assert.equal(f.controller.timerIntervalSubscription, null);
  assert.deepEqual(f.events, [[0,'STARTED'],[0,event]]);
 });

 test(`a delayed ${action} reply cannot retire a replacement clock for the same timed block`, async () => {
  const f = await nativeExpiryFixture([], {remainingMilliseconds: 3000});
  const reply = new Subject();
  const reopened = {...f.clock, startedAt:'2026-11-25T12:00:10.000Z', expiresAt:'2026-11-25T12:00:13.000Z'};
  const requests = [];
  f.controller.bs.timer = (_id, alias, requestedAction) => {
   requests.push([alias, requestedAction]);
   return requestedAction === action ? reply : of(reopened);
  };
  const leaving = f.controller.prepareTimedBlockExit(action)();
  // A Monitor jump can reopen the same timed block while the old reply is held.
  f.controller.interruptTimer();
  assert.equal(await f.controller.startTimer({id:'timed'}, f.unit, false, () => true), true);
  const replacementTicker = f.controller.timerIntervalSubscription;
  const eventsBeforeReply = f.events.slice();

  reply.next({...f.clock, status:action === 'cancel' ? 'cancelled' : 'paused', expiresAt:null});
  assert.equal(await leaving,false);

  assert.deepEqual(requests, [[f.unit.alias,action],[f.unit.alias,'enter']]);
  assert.equal(f.controller.currentTimerId, 'timed');
  assert.equal(f.controller.timerIntervalSubscription, replacementTicker);
  assert.equal(f.controller.visibleTimer.expiresAt, reopened.expiresAt);
  assert.deepEqual(f.events, eventsBeforeReply);
 });
}

async function nativeLeaveFixture({leave = 'confirm', enforceTime = true, lock, enforceLock = true} = {}) {
 const f = await nativeExpiryFixture([], {
  remainingMilliseconds:3000, exitPhase:'phase-a', nextClock:{exitPhase:'phase-b'}, pauseTarget:'#pause'
 });
 const {controller, unit, clock, NativeTimerBackend} = f;
 const dialog = new Subject(), reply = new Subject();
 const requests = [], dialogs = [], notices = [], writes = [];
 const enterBackend = controller.bs;
 const backend = new NativeTimerBackend();
 backend.backendUrl = '/';
 backend.http = {patch:(path, body) => {
  if (body.action === 'enter') return enterBackend.timer('42', body.unitAlias, body.action, body);
  requests.push({path, body:JSON.parse(JSON.stringify(body))});
  return reply;
 }};
 backend.lockTest = (id, _timestamp, reason) => {
  writes.push(['lockTest',id,reason]);
  return of(true);
 };
 Object.assign(unit.parent, {
  id:'timed', locked:null, restrictions:{timeMax:{leave}, lockAfterLeaving:lock}
 });
 Object.assign(controller, {
  nativeTestId:'42', testId:'42', bs:backend, booklet:{config:{lock_test_on_termination:'ON'}},
  state$:new BehaviorSubject('RUNNING'),
  testMode:{forceTimeRestrictions:enforceTime, forceNaviRestrictions:enforceLock, saveResponses:true},
  testlets:{timed:unit.parent},
  units:{[unit.sequenceId]:unit, 3:{sequenceId:3, parent:{id:'untimed'}}},
  checkCompleteness:() => [],
  messageService:{showConfirmDialog:data => {dialogs.push(data);return dialog;}},
  ms:{showSnackbar:text => notices.push(text)},
  activateUnitLeaveLock:id => writes.push(['lockUnit',id]),
  closeAllBuffers:async (reason, stage) => {writes.push(['buffers',reason,stage]);},
  cts:{getCustomText:key => key, restoreDefault:() => writes.push(['restoreDefault'])},
  router:{
   getCurrentNavigation:() => null,
   parseUrl:url => ({root:{children:{primary:{segments:url.split('/').slice(1).map(path => ({path}))}}}}),
   navigate:async (path, options) => {writes.push(['navigate',path,options]);return true;}
  }
 });
 const navigate = (endsTest = false) =>
  firstValueFrom(controller.canDeactivateUnit(endsTest ? '/native-start' : '/native-test/42/u/3'));
 const replace = async () => {
  const ticker = controller.timerIntervalSubscription;
  assert.equal(await controller.startTimer(unit.parent, unit, false, () => true, '101'), true);
  assert.equal(f.entries.at(-1).gotoCommandId,'101');
  assert.equal(controller.currentTimerId,clock.testletKey);
  assert.equal(controller.visibleTimer.startedAt,clock.startedAt);
  assert.equal(controller.visibleTimer.expiresAt,clock.expiresAt);
  assert.equal(controller.visibleTimer.exitPhase,'phase-b');
  assert.notEqual(controller.timerIntervalSubscription,ticker);
 };
 const accepted = action => reply.next({...clock, status:action === 'cancel' ? 'cancelled' : 'paused', expiresAt:null});
 const superseded = () => reply.next({...clock, exitPhase:'phase-b', exitSuperseded:true});
 return {...f, dialog, requests, dialogs, notices, writes, navigate, replace, accepted, superseded};
}

const timerExitRequest = (action, phase = 'phase-a') => ({
 path:'/test/42/timer', body:{unitAlias:'owned-unit', action, expectedExitPhase:phase}
});

for (const endsTest of [false,true]) {
 test(`an immediate ${endsTest ? 'exit' : 'unit change'} waits for the server timer before asking to leave`,async()=>{
  const f=await nativeLeaveFixture(),enter=new Subject();
  f.controller.finishTimer();
  f.controller.bs.timer=()=>enter;
  const loading=f.controller.startTimer(f.unit.parent,f.unit,false,()=>true);
  let decided=false;
  const leaving=f.navigate(endsTest).then(value=>{decided=true;return value;});
  await settle();
  assert.equal(decided,false);
  assert.deepEqual(f.dialogs,[]);
  enter.next(f.clock);assert.equal(await loading,true);await settle();
  assert.equal(f.dialogs.length,1);
  assert.equal(f.dialogs[0].content,'booklet_warningLeaveTimerBlockTextPrompt');
  f.dialog.next(true);
  assert.equal(await leaving,false);
  assert.equal(f.controller.currentTimerId,'timed');
  assert.deepEqual(f.writes,[]);
 });
}
test('a forced operator exit does not wait on timer entry',async()=>{
 const f=await nativeLeaveFixture(),enter=new Subject();
 f.controller.finishTimer();
 f.controller.bs.timer=()=>enter;
 let owned=true;
 const loading=f.controller.startTimer(f.unit.parent,f.unit,false,()=>owned);
 assert.equal(await firstValueFrom(f.controller.canDeactivateUnit('/native-start',true)),true);
 assert.deepEqual(f.dialogs,[]);
 owned=false;
 enter.next(f.clock);
 assert.equal(await loading,false);
 assert.equal(f.controller.currentTimerId,'');
});

for(const reason of ['retired','replaced','failed']){
 test(`a ${reason} timer entry cannot approve a pending exit`,async()=>{
  const f=await nativeLeaveFixture(),enter=new Subject();
  f.controller.finishTimer();
  f.controller.bs.timer=()=>enter;
  const loading=f.controller.startTimer(f.unit.parent,f.unit,false,()=>true);
  const leaving=f.navigate(true);
  if(reason==='failed'){
   enter.error(Error('no timer'));
   await assert.rejects(loading,/no timer/);
  }else{
   if(reason==='retired')f.controller.nativeCurrent=false;
   else f.controller.currentUnit=f.controller.units[3];
   enter.next(f.clock);
   assert.equal(await loading,false);
  }
  assert.equal(await leaving,false);
  assert.deepEqual(f.dialogs,[]);
  assert.deepEqual(f.writes,[]);
 });
}

for (const endsTest of [false,true]) {
 const target = endsTest ? 'test end' : 'internal navigation';

 test(`native timer exit confirmation for ${target} cannot dispatch against the replacement phase`, async () => {
  const f = await nativeLeaveFixture();
  const pending = f.navigate(endsTest);
  assert.equal(f.dialogs.length,1);
  assert.deepEqual(f.requests,[]);
  await f.replace();
  const ticker = f.controller.timerIntervalSubscription;
  f.dialog.next(false);
  // The held server reply accepts B if the old dialog is allowed to send B.
  if (f.requests.length) f.accepted('cancel');
  const allowed = await pending;
  assert.deepEqual({
   requests:f.requests, allowed, phase:f.controller.visibleTimer?.exitPhase,
   events:f.events, state:f.controller.state$.getValue(), writes:f.writes
  }, {requests:[], allowed:false, phase:'phase-b', events:[[0,'STARTED'],[0,'STARTED']], state:'RUNNING', writes:[]});
  assert.equal(f.controller.timerIntervalSubscription,ticker);
 });

 test(`native timer exit confirmation for ${target} stays denied after a delayed superseded reply`, async () => {
  const f = await nativeLeaveFixture();
  const pending = f.navigate(endsTest);
  f.dialog.next(false);
  assert.deepEqual(f.requests,[timerExitRequest('cancel')]);
  const ticker = f.controller.timerIntervalSubscription;
  f.advance(100);
  f.superseded();
  const allowed = await pending;
  assert.deepEqual({allowed, state:f.controller.state$.getValue(), writes:f.writes, events:f.events},
   {allowed:false, state:'RUNNING', writes:[], events:[[0,'STARTED']]});
  assert.equal(f.controller.timerIntervalSubscription,ticker);
  assert.deepEqual(f.notices,[]);
 });

 test(`native timer exit confirmation for ${target} succeeds for the same phase across a ticker step`, async () => {
  const f = await nativeLeaveFixture();
  const pending = f.navigate(endsTest);
  assert.deepEqual(f.dialogs,[{
   title:endsTest ? 'Sicher, dass du den Test beenden möchtest?' : 'booklet_warningLeaveTimerBlockTitle',
   content:'booklet_warningLeaveTimerBlockTextPrompt', confirmText:'Hier bleiben', cancelText:'Trotzdem weiter'
  }]);
  const visible = f.controller.visibleTimer;
  f.advance(100);
  assert.notEqual(f.controller.visibleTimer,visible);
  f.dialog.next(false);
  assert.deepEqual(f.requests,[timerExitRequest('cancel')]);
  f.accepted('cancel');
  assert.equal(await pending,true);
  assert.equal(f.controller.currentTimerId,'');
  assert.deepEqual(f.events,[[0,'STARTED'],[100,'CANCELLED']]);
  assert.equal(f.controller.state$.getValue(),endsTest ? 'TERMINATED' : 'RUNNING');
  assert.deepEqual(f.writes,endsTest ? [
   ['buffers','setUnitNavigationRequest(#pause NEXT',undefined],
   ['buffers','terminateTest:BOOKLETLOCKEDbyTESTEE','saved'],
   ['lockTest','42','BOOKLETLOCKEDbyTESTEE'],
   ['navigate',['/r/starter'],{state:{force:true}}],
   ['restoreDefault']
  ] : []);
 });
}

test('native timer exit confirmation cannot allow test end if a replacement wins before the accepted reply', async () => {
 const f = await nativeLeaveFixture();
 const pending = f.navigate(true);
 f.dialog.next(false);
 assert.deepEqual(f.requests,[timerExitRequest('cancel')]);
 await f.replace();
 const ticker = f.controller.timerIntervalSubscription;
 f.accepted('cancel');
 const allowed = await pending;
 assert.deepEqual({allowed,state:f.controller.state$.getValue(),writes:f.writes,events:f.events},
  {allowed:false,state:'RUNNING',writes:[],events:[[0,'STARTED'],[0,'STARTED']]});
 assert.equal(f.controller.timerIntervalSubscription,ticker);
});

test('native timer exit confirmation leaves the timer alone when the participant stays', async () => {
 const f = await nativeLeaveFixture();
 const pending = f.navigate(true);
 f.dialog.next(true);
 assert.equal(await pending,false);
 assert.deepEqual(f.requests,[]);
 assert.deepEqual(f.writes,[]);
 assert.equal(f.controller.visibleTimer.exitPhase,'phase-a');
});

const previewTimerNotice = 'Im normalen Testablauf wird beim Verlassen des zeitbegrenzten Blocks eine Warnung angezeigt.';
for (const [action, leave, enforceTime] of [['cancel','allowed',true],['interrupt','confirm',false]]) {
 const lock = {scope:'unit', confirm:true};

 for (const outcome of ['superseded','accepted after replacement']) {
  test(`native timer exit ${action} with ${outcome} denies navigation before the leave-lock check`, async () => {
   const f = await nativeLeaveFixture({leave,enforceTime,lock});
   const pending = f.navigate();
   assert.deepEqual(f.requests,[timerExitRequest(action)]);
   if (outcome === 'accepted after replacement') await f.replace();
   const ticker = f.controller.timerIntervalSubscription;
   if (outcome === 'superseded') f.superseded();
   else f.accepted(action);
   await settle();
   // Let an incorrectly opened lock dialog complete so the regression reports its side effects.
   if (f.dialogs.length) f.dialog.next(false);
   const allowed = await pending;
   assert.deepEqual({allowed,dialogs:f.dialogs,notices:f.notices,writes:f.writes},
    {allowed:false,dialogs:[],notices:[],writes:[]});
   assert.equal(f.controller.timerIntervalSubscription,ticker);
   assert.equal(f.controller.visibleTimer.exitPhase,outcome === 'superseded' ? 'phase-a' : 'phase-b');
  });
 }

 test(`native timer exit ${action} preserves the subsequent leave-lock confirmation`, async () => {
  const f = await nativeLeaveFixture({leave,enforceTime,lock,enforceLock:enforceTime});
  const pending = f.navigate();
  assert.deepEqual(f.requests,[timerExitRequest(action)]);
  assert.deepEqual(f.dialogs,[]);
  f.accepted(action);
  await settle();
  assert.deepEqual(f.dialogs,[{
   title:'booklet_warningLeaveTitle-unit', content:'booklet_warningLeaveTextPrompt-unit',
   confirmText:'Hier bleiben', cancelText:'Trotzdem weiter'
  }]);
  assert.deepEqual(f.notices,enforceTime ? [] : [previewTimerNotice]);
  assert.deepEqual(f.writes,[]);
  f.dialog.next(false);
  assert.equal(await pending,true);
  assert.deepEqual(f.writes,enforceTime ? [['lockUnit',f.unit.sequenceId]] : []);
  assert.deepEqual(f.notices,enforceTime ? [] : [previewTimerNotice,'unit würde im Testmodus nun gesperrt werden.']);
  assert.deepEqual(f.events,[[0,'STARTED'],[0,enforceTime ? 'CANCELLED' : 'INTERRUPTED']]);
 });
}

// Compare the service clock, including intermediate STEP notifications. The
// intermediate display and persisted clock state must survive the same reload.
async function clockTrace(load, { replies, options, frames, interruptAt }) {
 const { controller, advance, now, entries, expirations, events, savedTimers } =
  await nativeExpiryFixture(replies, options, load);
 const steps = [];
 const sub = controller.timers$.subscribe(tick => {
  if (tick.type === 'STEP') steps.push([now(), tick.displayedSeconds]);
 });
 const snapshots = [];
 try {
  for (const frame of frames) {
   advance(frame);
   if (frame === interruptAt) controller.interruptTimer();
   snapshots.push([frame, controller.currentTimerId, controller.visibleTimer?.data.displayedSeconds]);
  }
  return { entries, expirations, events: events.slice(), steps, snapshots, saved: [...savedTimers] };
 } finally {
  sub.unsubscribe();
  controller.ngOnDestroy?.();
 }
}

const timerScenarios = [
 {
  name: 'early deadline followed by server confirmation',
  replies: [{remainingMilliseconds: 18}, {status: 'expired', remainingMilliseconds: 0}],
  frames: [999, 1000, 1017, 1018], expected: [[0, 'STARTED'], [1018, 'ENDED']]
 },
 {
  name: 'interruption during retry',
  replies: [{remainingMilliseconds: 18}], interruptAt: 1000,
  frames: [900, 1000, 1030], expected: [[0, 'STARTED'], [1000, 'INTERRUPTED']]
 },
 {
  name: 'response for a replacement clock',
  replies: [{status: 'expired', remainingMilliseconds: 0, expiresAt: '2026-11-25T12:00:02.000Z'}],
  frames: [900, 1000, 1030], expected: [[0, 'STARTED']]
 },
 {
  name: 'same-clock restoration and expiration',
  options: { remainingMilliseconds: 2460, savedDisplay: {
   testletKey: 'timed', startedAt: '2026-11-25T12:00:00.000Z', displayedSeconds: 2
  } },
  replies: [{status: 'expired', remainingMilliseconds: 0}],
  frames: [0, 460, 1460, 2459, 2460], expected: [[0, 'STARTED'], [2460, 'ENDED']]
 }
];

// Frozen against the previous test fixture before the method copies were removed.
function stepTimes(count, first = 0) {
 return Array.from({length: count}, (_, i) => [(i + 1) * 100, i === 0 ? first : 0]);
}
const expectedTraces = {
  'early deadline followed by server confirmation': {
    entries: [ { alias: 'owned-unit', gotoCommandId: undefined, pausedDisplay: undefined } ],
    expirations: [ 1000, 1018 ],
    events: [ [ 0, 'STARTED' ], [ 1018, 'ENDED' ] ],
    steps: stepTimes(9),
    snapshots: [ [ 999, 'timed', 0 ], [ 1000, 'timed', 0 ], [ 1017, 'timed', 0 ], [ 1018, '', undefined ] ],
    saved: []
  },
  'interruption during retry': {
    entries: [ { alias: 'owned-unit', gotoCommandId: undefined, pausedDisplay: undefined } ],
    expirations: [ 1000 ],
    events: [ [ 0, 'STARTED' ], [ 1000, 'INTERRUPTED' ] ],
    steps: stepTimes(9),
    snapshots: [ [ 900, 'timed', 0 ], [ 1000, '', undefined ], [ 1030, '', undefined ] ],
    saved: []
  },
  'response for a replacement clock': {
    entries: [ { alias: 'owned-unit', gotoCommandId: undefined, pausedDisplay: undefined } ],
    expirations: [ 1000 ],
    events: [ [ 0, 'STARTED' ] ],
    steps: stepTimes(9),
    snapshots: [ [ 900, 'timed', 0 ], [ 1000, 'timed', 0 ], [ 1030, 'timed', 0 ] ],
    saved: []
  },
  'same-clock restoration and expiration': {
    entries: [ { alias: 'owned-unit', gotoCommandId: undefined, pausedDisplay: undefined } ],
    expirations: [ 2460 ],
    events: [ [ 0, 'STARTED' ], [ 2460, 'ENDED' ] ],
    steps: stepTimes(24, 1),
    snapshots: [ [ 0, 'timed', 2 ], [ 460, 'timed', 0 ], [ 1460, 'timed', 0 ], [ 2459, 'timed', 0 ], [ 2460, '', undefined ] ],
    saved: [
      [
        'owned-resumed-timer',
        '{"testletKey":"timed","startedAt":"2026-11-25T12:00:00.000Z","expiresAt":"2026-11-25T12:00:02.460Z","displayedSeconds":2}'
      ]
    ]
  }
};

for (const scenario of timerScenarios) {
 test('imported service clock reproduces ' + scenario.name, async () => {
  const trace = await clockTrace(loadController, scenario);
  assert.deepEqual(trace.events, scenario.expected);
  assert.deepEqual(trace, expectedTraces[scenario.name]);
 });
}

import { NEVER } from 'rxjs';
import { loadWebModule } from './test-web-module.mjs';

const controllerRoot = new URL('../apps/web/src/app/native-participant/test-controller/', import.meta.url);

test('unit completeness reports ordered reasons per direction with independent testlet overrides', async () => {
 const {createService} = await loadController({timer: () => NEVER, originalUiVersion: () => '19.2'});
 const controller = createService();
 const presentation = 'presentationIncomplete', response = 'responsesIncomplete';
 const check = (config, state, denyNavigationOnIncomplete, locks = {}) => {
  controller.booklet = config ? {config: Object.freeze(config)} : undefined;
  const unit = Object.freeze({
   state: Object.freeze(state),
   parent: {locked: locks.parent, restrictions: {denyNavigationOnIncomplete}},
   lockedAfterLeaving: locks.unit
  });
  return ['forward', 'backward'].map(direction => controller.checkCompleteness(unit, direction));
 };
 try {
  const incomplete = {PRESENTATION_PROGRESS: 'some', RESPONSE_PROGRESS: 'none'};
  const both = [presentation, response];
  for (const [level, expected] of [['OFF', [[], []]], ['ON', [both, []]], ['ALWAYS', [both, both]]]) {
   const config = {force_presentation_complete: level, force_response_complete: level};
   assert.deepEqual(check(config, incomplete), expected);
   assert.deepEqual(check(config, {PRESENTATION_PROGRESS: 'complete', RESPONSE_PROGRESS: 'complete'}), [[], []]);
   assert.deepEqual(check(config, incomplete, {presentation: 'OFF', response: 'OFF'}), [[], []]);
  }
  const always = {force_presentation_complete: 'ALWAYS', force_response_complete: 'ALWAYS'};
  assert.deepEqual(check(always, {}), [[presentation], [presentation]]);
  assert.deepEqual(check(always, {PRESENTATION_PROGRESS: 'complete', RESPONSE_PROGRESS: 'some'}),
   [[response], [response]]);
  assert.deepEqual(check(always, {PRESENTATION_PROGRESS: 'complete-and-valid', RESPONSE_PROGRESS: 'complete-and-valid'}),
   [[presentation], [presentation]]);
  assert.deepEqual(check(always, incomplete, {response: 'ON'}), [both, [presentation]]);
  assert.deepEqual(check(undefined, incomplete, {presentation: 'ON', response: 'ALWAYS'}), [both, [response]]);
  assert.deepEqual(check(undefined, incomplete), [[], []]);
  for (const locks of [{unit: true}, {parent: {by: 'time'}}]) {
   assert.deepEqual(check(always, incomplete, undefined, locks), [[], []]);
  }
 } finally {
  controller.ngOnDestroy();
 }
});

test('player commands select the existing buffer reasons and aliases stay direct', async () => {
 const { resolveUnitNavigation } = await loadWebModule(controllerRoot, 'util/unit-navigation.util');
 const { UnitNavigationTarget } = await loadWebModule(controllerRoot, 'interfaces/test-controller.interfaces');
 const resolve = value => resolveUnitNavigation(value, UnitNavigationTarget);
 for (const target of ['next', 'previous', 'first', 'last']) {
  assert.deepEqual(resolve('#' + target), {
   kind: 'relative', target, flush: 'setUnitNavigationRequest(#' + target + ' ' + target.toUpperCase()
  });
  assert.deepEqual(resolve(target), {kind: 'direct'});
 }
 assert.deepEqual(resolve('#pause'), {kind: 'pause', flush: 'setUnitNavigationRequest(#pause NEXT'});
 assert.deepEqual(resolve('#error'), {kind: 'error', flush: 'setUnitNavigationRequest(#error NEXT'});
 assert.deepEqual(resolve('#end'), {kind: 'end'});
 for (const alias of ['#unknown', '42', 'toString', '__proto__', 'end']) {
  assert.deepEqual(resolve(alias), {kind: 'direct'});
 }
});

test('a late player reply cannot replace a newer move or pause', async () => {
 const {createService} = await loadController({timer: () => NEVER, originalUiVersion: () => '19.2'});
 for (const replacement of ['#pause', '#next', '#end']) {
  const moves = [];
  const first = Promise.withResolvers();
  let prepare = 0;
  const controller = createService();
  try {
   Object.assign(controller, {
    booklet: {config:{}}, testId: 'clock-test',
    nativePlayer: {channel: {prepareUnitMove: () => ++prepare === 1 ? first.promise : undefined}},
    closeAllBuffers: async reason => { moves.push(reason); return {targets:{next:5}}; },
    router: {navigate: async ([target]) => { moves.push(target); return true; }}
   });
   const previous = controller.setUnitNavigationRequest('2');
   assert.equal(await controller.setUnitNavigationRequest(replacement), true);
   first.resolve(true);
   assert.equal(await previous, false);
   const expected = {
    '#pause': ['setUnitNavigationRequest(#pause NEXT', '/native-test/clock-test/status'],
    '#next': ['setUnitNavigationRequest(#next NEXT', '/native-test/clock-test/u/5'],
    '#end': ['/r/starter']
   };
   assert.deepEqual(moves, expected[replacement]);
  } finally {
   controller.ngOnDestroy();
  }
 }
});

test('timer entry distinguishes a new exit phase, pause, expiration and invalid clocks', async () => {
 const {shouldReenterClock, timerEntryAction, countdownBalance} =
  await loadWebModule(controllerRoot, 'util/timer-entry.util');
 const clock = {testletKey: 'timed', remainingMilliseconds: 1, startedAt:'start', expiresAt:'end', status:'running', exitPhase:'a'};
 const visible = {data:{id:'timed'}, startedAt:'start', expiresAt:'end', exitPhase:'a'};
 const action = patch => timerEntryAction({...clock,...patch}, 'timed', visible);
 assert.equal(action({}), 'keep');
 for (const patch of [{startedAt:'other'}, {expiresAt:null}, {exitPhase:'b'}]) assert.equal(action(patch), 'start');
 assert.equal(action({remainingMilliseconds:0}), 'finish');
 assert.equal(action({status:'paused', remainingMilliseconds:0}), 'pause');
 for (const status of ['cancelled','expired']) {
  assert.equal(action({status}), 'finish');
  for (const forceTimeRestrictions of [false,true]) for (const changed of [false,true]) {
   assert.equal(shouldReenterClock({...clock,status}, 'timed', changed, {forceTimeRestrictions}), changed && !forceTimeRestrictions);
  }
 }
 for (const remainingMilliseconds of [-1,0.5,NaN,Infinity,Number.MAX_SAFE_INTEGER+1]) {
  assert.throws(() => action({remainingMilliseconds}), /Ungültige serverseitige Testzeit/);
 }
 assert.throws(() => action({testletKey:'other'}), /Ungültige serverseitige Testzeit/);
 assert.deepEqual(countdownBalance(1001, 0, 1, 0), {remaining:2, displayBalance:1});
 assert.deepEqual(countdownBalance(1001, 1, undefined, 0), {remaining:1, displayBalance:undefined});
 assert.deepEqual(countdownBalance(1001, 1002, 1, 2), {remaining:0, displayBalance:-1});
});

test('a pause hint needs both bounded clock fields and whole nonnegative seconds', async () => {
 const {pausedClockHint} = await loadWebModule(controllerRoot, 'util/timer-entry.util');
 const valid = {startedAt:'s'.repeat(32), expiresAt:'e'.repeat(32), displayedSeconds:0};
 assert.deepEqual(pausedClockHint({...valid, testletKey:'timed'}), valid);
 for (const patch of [{expiresAt:null}, {expiresAt:'e'.repeat(33)}, {startedAt:'s'.repeat(33)},
    {displayedSeconds:-1}, {displayedSeconds:0.1}, {displayedSeconds:Number.MAX_SAFE_INTEGER+1}]) {
  assert.equal(pausedClockHint({...valid,...patch}), undefined);
 }
});

test('buffer closure counts each receipt once and snapshots outstanding saves at the close signal', async () => {
 const {expectedBufferReceipts,receiptKey} = await loadWebModule(controllerRoot, 'util/buffer-receipts.util');
 const id = 'leave:1';
 const prior = {type:'unitData', event:'saved', id:'periodic:1'};
 const later = {type:'unitData', event:'saved', id:'periodic:2'};
 const pending = new Set();
 const saved = expectedBufferReceipts(id,'saved');
 const closed = expectedBufferReceipts(id,'closed');
 pending.add(receiptKey(prior));
 saved.includePending(pending);
 closed.includePending(pending);
 pending.clear();
 pending.add(receiptKey(later));
 for (const type of ['unitData', 'unitState', 'testState']) {
  assert.equal(saved.completes({id,type,event:'closed'}),false);
  assert.equal(closed.completes({id,type,event:'closed'}),type === 'testState');
  assert.equal(saved.completes({id,type,event:'saved'}),false);
  assert.equal(saved.completes({id,type,event:'saved'}),false);
 }
 assert.equal(saved.completes(later),false);
 assert.equal(saved.completes(prior),true);
 assert.equal(saved.completes(prior),false);
});
