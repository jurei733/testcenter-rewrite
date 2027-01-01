import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {parseTemplate} from '@angular/compiler';
import {execFileSync} from 'node:child_process';
import {resolve,dirname,relative as relativePath} from 'node:path';
import {fileURLToPath} from 'node:url';
import ts from 'typescript';
import * as core from '@angular/core';
import * as rx from 'rxjs';
import * as operators from 'rxjs/operators';

// Execute the complete production classes. Only Angular rendering/DI and the
// XML parser boundary are replaced; RxJS operators and scheduling are real.
const root=resolve(dirname(fileURLToPath(import.meta.url)),'../apps/web/src/app/native-monitor');
const cache=new Map(),bindings=new Map(),tokens=new Map();
const token=name=>{if(!tokens.has(name))tokens.set(name,class{});return tokens.get(name);};
const stubs=new Proxy({}, {get:(_,name)=>token(name)});
const shared={...stubs,CustomtextService:token('CustomtextService'),CustomtextPipe:class{transform(text){return text;}},BookletParserService:class{}};
async function loadMonitorContract(file) {
  const source = readFileSync(new URL('../packages/contracts/src/' + file, import.meta.url), 'utf8');
  const js = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 }
  }).outputText;
  return import('data:text/javascript;base64,' + Buffer.from(js).toString('base64'));
}
const profileContract = {
  ...await loadMonitorContract('original-monitor.ts'),
  ...await loadMonitorContract('monitor-super-state.ts')
};
bindings.set(core.ViewContainerRef,{owned:'monitor view'});
const angular={...core,Component:()=>value=>value,Injectable:()=>value=>value,ViewChild:()=>()=>{},inject:key=>{assert.ok(bindings.has(key),'Missing test dependency '+String(key));return bindings.get(key);}};
function load(relative){
 const file=resolve(root,relative);if(cache.has(file))return cache.get(file);
 const exports={};cache.set(file,exports);
 const source=process.env.NATIVE_MONITOR_SOURCE_REV?execFileSync('git',['show',process.env.NATIVE_MONITOR_SOURCE_REV+':rewrite-app/apps/web/src/app/'+relativePath(dirname(root),file)],{encoding:'utf8'}):readFileSync(file,'utf8');
 const code=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,experimentalDecorators:true}}).outputText;
 new Function('exports','require',code)(exports,spec=>{
  if(spec.endsWith('/application-settings.service'))return {ApplicationSettingsService:token('ApplicationSettingsService')};
  if(spec==='@angular/core')return angular;
  if(spec==='rxjs')return rx;
  if(spec==='rxjs/operators')return operators;
  if(spec==='@testcenter-rewrite-app/contracts')return profileContract;
  if(spec.startsWith('@angular/'))return stubs;
  if(spec.endsWith('shared/shared.module'))return shared;
  if(spec.endsWith('header.service'))return stubs;
  if(spec.endsWith('booklet-parser.service'))return {BookletParserService:class{}};
  if(spec.endsWith('.component')&&!spec.endsWith('/group-monitor.component'))return stubs;
  if(spec.startsWith('.'))return load(resolve(dirname(file),spec+'.ts'));
  throw Error('Unexpected runtime import '+spec);
 });return exports;
}
const {BackendService}=load('group-monitor/backend.service.ts');
const {NativeMonitorHttpError,NativeMonitorSessionService}=load('native-session.service.ts');
const {BookletService}=load('group-monitor/booklet/booklet.service.ts');
const {GotoTimeLimitChangedError,TestSessionManager}=load('group-monitor/test-session-manager/test-session-manager.service.ts');
const {GROUP_MONITOR_CONFIG}=load('group-monitor/group-monitor.config.ts');
const {GroupMonitorComponent}=load('group-monitor/group-monitor.component.ts');
const {MessageService}=load('shared/services/message.service.ts');
const settle=()=>new Promise(done=>setImmediate(done));
const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};};
const clock=t=>t.mock.timers.enable({apis:['setTimeout','setInterval','Date']});
function bindMonitorSession(controller) {
  const access = {token: 'owned'};
  const session = {access: () => access, accessSignal: controller.signal, text: async () => ''};
  session.monitorSnapshot = (path, signal, subscribeToken) =>
    session.text('GET', path, undefined, undefined, false, signal, subscribeToken);
  bindings.set(NativeMonitorSessionService, session);
  return session;
}

function transport() {
  const controller = new AbortController();
  const session = bindMonitorSession(controller);
  return {backend: new BackendService(), session, controller};
}
const finishPlans=new WeakMap();
function managerFixture(controller=new AbortController()){
 const streams=new Map(),writes=[];if(!finishPlans.has(controller))finishPlans.set(controller,new Map());const plans=finishPlans.get(controller);
 const backend={accessSignal:controller.signal,pendingFinishTargets:group=>plans.get(group)??[],rememberFinishTargets:(group,ids)=>plans.set(group,ids),getSessionsMonitor(){return rx.of(manager.sessions.map(row=>row.data));},cutConnection(){},observeSessionsMonitor(group){const stream=new rx.Subject();streams.set(group,stream);return stream;},lock(group,ids){writes.push({type:'lock',group,ids});return rx.of({commandType:'lock',testIds:ids});},command(keyword,args,ids){writes.push({type:keyword,args,ids});return rx.of({commandType:keyword,testIds:ids});}};
 bindings.set(GROUP_MONITOR_CONFIG,{checkForIdleInterval:0});
 const manager=new TestSessionManager(backend,{getBooklet:()=>rx.of({error:'general',species:null})});
 const rows=(group,ids)=>streams.get(group).next(ids.map(testId=>({testId,groupName:group,personLabel:testId,bookletName:'BOOK',timestamp:Date.now()/1000,testState:{CONTROLLER:'RUNNING',CONNECTION:'POLLING'}})));
 return {backend,controller,manager,streams,writes,rows};
}
function componentFixture(enableAutoCheckAll=true){
 const params=new rx.Subject(),profiles=new Map(),connected=[],filtersAtConnect=[],navigated=[],confirmations=new rx.Subject(),gotoDialog=new rx.Subject(),gotos=[];let finishes=0,dialogRenders=0,gotoCloses=0,finishCloses=0,gotoData;
 const controller=new AbortController();const backend={accessSignal:controller.signal,connectionStatus$:new rx.BehaviorSubject('initial'),getProfile(id){const stream=new rx.Subject();profiles.set(id,stream);return stream;}};
 const empty=()=>({allChecked:false,numberOfSessions:0,differentBooklets:0,differentBookletSpecies:0,pausedSessions:0,lockedSessions:0,bookletStateLabels:{}});
 const tsm={checked:[],refreshTimedGotoTargets:(_selection,targets)=>rx.of(targets),getGotoReopenLimit:()=>10,getGotoInheritedReopenIds:()=>[],testCommandGoto(selection,time,targets){gotos.push({selection,time,targets});return rx.of(true);},sessions$:new rx.BehaviorSubject([]),sessionsStats$:new rx.BehaviorSubject(empty()),checkedStats$:new rx.BehaviorSubject(empty()),commandResponses$:new rx.Subject(),checkingOptions:{enableAutoCheckAll},filterOptions:{},connect(group){connected.push(group);filtersAtConnect.push(Object.keys(this.filterOptions).filter(key=>this.filterOptions[key].selected));},disconnect(){},resetFilters(){this.filterOptions={quick:{selected:false,filter:{value:''}}};},refreshFilters(){},commandFinishEverything(){finishes++;return rx.of({commandType:'terminate',testIds:['1']});}};
 const filterDialog=new rx.Subject(),filterOpen=[];let filterCloses=0;const filterOverlay={open:(component,config)=>{filterOpen.push(config);return {afterClosed:()=>filterDialog,close:()=>{filterCloses++;}};}};
 // A component case can run on its own or after another group has signed out.
 bindMonitorSession(controller);
 const cts={getCustomText:()=>null};bindings.set(shared.CustomtextService,cts);
 bindings.set(token('MatDialog'),{open:()=>({afterClosed:()=>confirmations,close:()=>{finishCloses++;}})});const messages=new MessageService();
 const component=new GroupMonitorComponent({open:(_component,config)=>{gotoData=config.data;return {afterClosed:()=>gotoDialog,close:()=>{gotoCloses++;},componentRef:{changeDetectorRef:{detectChanges(){dialogRenders++;}}}};}}, {params,snapshot:{}},backend,tsm,{navigateByUrl:path=>{navigated.push(path);return Promise.resolve(true);}},cts,{getAccessObject:(_,group)=>({label:group})},filterOverlay,{},{showGroup:()=>()=>{}},messages);
 component.ngOnInit();
 return {component,params,profiles,connected,filtersAtConnect,navigated,confirmations,controller,tsm,cts,gotoDialog,gotos,filterDialog,filterOpen,get gotoData(){return gotoData;},get dialogRenders(){return dialogRenders;},get filterCloses(){return filterCloses;},get finishes(){return finishes;},get gotoCloses(){return gotoCloses;},get finishCloses(){return finishCloses;}};
}
const profile=(settings={},filters=[])=>({settings,filters,filtersEnabled:{}});

test('a six-second snapshot settles before the next five-second interval and unsubscribe aborts its replacement',async t=>{
 clock(t);const {backend,session}=transport(),requests=[],rows=[];
 session.text=(...args)=>{const wait=deferred();requests.push({signal:args[5],wait});return wait.promise;};
 const subscription=backend.observeSessionsMonitor('owned').subscribe(value=>rows.push(value));
 t.mock.timers.tick(0);assert.equal(requests.length,1);t.mock.timers.tick(6000);
 assert.equal(requests[0].signal.aborted,false);assert.equal(requests.length,1);
 requests[0].wait.resolve('[]');await settle();assert.deepEqual(rows,[[]]);assert.equal(backend.connectionStatus$.value,'polling-sleep');
 t.mock.timers.tick(4999);assert.equal(requests.length,1);
 t.mock.timers.tick(1);assert.equal(requests.length,2);subscription.unsubscribe();assert.equal(requests[1].signal.aborted,true);
});
test('snapshot failure is not a successful empty snapshot and a later tick can recover',async t=>{
 clock(t);const {backend,session}=transport(),rows=[];let count=0;
 session.text=async()=>{if(!count++)throw Error('Owned timeout');return '[]';};const sub=backend.observeSessionsMonitor('owned').subscribe(value=>rows.push(value));
 t.mock.timers.tick(0);await settle();assert.deepEqual(rows,[]);assert.equal(backend.connectionStatus$.value,'error');assert.equal(backend.problem$.value,'Owned timeout');
 t.mock.timers.tick(5000);await settle();assert.deepEqual(rows,[[]]);assert.equal(backend.problem$.value,'');sub.unsubscribe();
});
const validMonitorSnapshot='[{"testId":9007199254740993,"personId":7,"groupName":"Owned","personLabel":"One","timestamp":1793210400,"testState":{},"unitState":{}}]';
test('a malformed JSON snapshot keeps the last signed-int64 rows and waits for explicit reload',async t=>{
 clock(t);const {backend,session}=transport(),rows=[],outages=[];let reads=0;
 session.text=async()=>++reads===1?validMonitorSnapshot:'{"rawOwnedPayload":';
 backend.requestFailure$.subscribe(value=>outages.push(value));
 const sub=backend.observeSessionsMonitor('owned').subscribe(value=>rows.push(value));
 await settle();t.mock.timers.tick(5000);await settle();
 assert.deepEqual(rows.map(snapshot=>snapshot.map(row=>row.testId)),[['9007199254740993']]);
 assert.equal(backend.connectionStatus$.value,'polling-fetch');
 assert.equal(outages.length,1);
 const error=outages[0].error;
 assert.equal(error.label,'Unbekanntes Verbindungsproblem');assert.equal(error.type,'network');
 assert.ok(!Object.values(error).some(value=>String(value).includes('rawOwnedPayload')));
 t.mock.timers.tick(15000);await settle();assert.equal(reads,2);sub.unsubscribe();
});
test('a wrong-shaped snapshot stops row updates while the transport continues until reopening',async t=>{
 clock(t);const {backend,session}=transport(),rows=[],outages=[],bodies=[validMonitorSnapshot,'[{"personId":7}]','[]'];
 session.text=async()=>bodies.shift();
 backend.requestFailure$.subscribe(value=>outages.push(value));
 const sub=backend.observeSessionsMonitor('owned').subscribe(value=>rows.push(value));
 await settle();t.mock.timers.tick(5000);await settle();
 assert.equal(rows.length,1);assert.equal(backend.connectionStatus$.value,'polling-sleep');
 assert.equal(outages.length,1);assert.equal(outages[0].error.label,'Programmfehler: TypeError');
 t.mock.timers.tick(5000);await settle();
 assert.equal(bodies.length,0);
 assert.deepEqual(rows.map(snapshot=>snapshot.map(row=>row.testId)),[['9007199254740993']]);
 sub.unsubscribe();
 bodies.push('[]');
 const reopened=backend.observeSessionsMonitor('owned').subscribe(value=>rows.push(value));
 await settle();assert.deepEqual(rows.at(-1),[]);reopened.unsubscribe();
});
test('a contentless snapshot leaves valid rows in place without a further poll or a fabricated empty list',async t=>{
 clock(t);const {backend,session}=transport(),rows=[],outages=[];let reads=0;
 session.text=async()=>++reads===1?validMonitorSnapshot:'null';
 backend.requestFailure$.subscribe(value=>outages.push(value));
 const sub=backend.observeSessionsMonitor('owned').subscribe(value=>rows.push(value));
 await settle();t.mock.timers.tick(5000);await settle();
 assert.equal(rows.length,1);assert.equal(backend.connectionStatus$.value,'polling-fetch');
 t.mock.timers.tick(15000);await settle();
 assert.equal(reads,2);assert.deepEqual(outages,[]);sub.unsubscribe();
});
for(const status of [404,410,500,503,504])test('HTTP '+status+' retains the previous monitor snapshot and awaits an owned reload',async t=>{
 clock(t);const {backend,session}=transport(),rows=[],outages=[];let reads=0;
 const error=new NativeMonitorHttpError(status,'Owned snapshot failure');
 session.text=async()=>{if(++reads===2)throw error;return '[]';};
 backend.requestFailure$.subscribe(value=>outages.push(value));
 const sub=backend.observeSessionsMonitor('owned').subscribe(value=>rows.push(value));
 await settle();t.mock.timers.tick(5000);await settle();
 assert.deepEqual(rows,[[]]);
 assert.equal(backend.connectionStatus$.value,'polling-fetch');
 assert.equal(backend.problem$.value,'');
 assert.equal(outages.length,1);assert.equal(outages[0].error,error);
 assert.equal(outages[0].owner.aborted,false);
 t.mock.timers.tick(15000);await settle();assert.equal(reads,2);
 backend.cutConnection();assert.equal(outages[0].owner.aborted,true);assert.equal(sub.closed,true);
});
test('a rejected monitor grant retires before its HTTP error can display stale private context',async t=>{
 clock(t);const {backend,session,controller}=transport(),outages=[];let reads=0;
 session.text=async()=>{reads++;controller.abort();throw new NativeMonitorHttpError(403,'Owned revoked grant');};
 backend.requestFailure$.subscribe(value=>outages.push(value));
 const sub=backend.observeSessionsMonitor('owned').subscribe();
 await settle();t.mock.timers.tick(15000);await settle();
 assert.equal(sub.closed,true);assert.equal(reads,1);assert.deepEqual(outages,[]);assert.equal(backend.problem$.value,'');
});
test('an expired monitor command uses the scoped dialog instead of publishing raw inline text',async()=>{
 const {backend,session}=transport(),failures=[];
 const expired=new NativeMonitorHttpError(410,'Testing Period for this login is over since 02/12/2026 20:23');
 backend.requestFailure$.subscribe(value=>failures.push(value));
 const request=()=>rx.firstValueFrom(backend.command('pause',[],['1']));
 session.text=async()=>{throw expired;};
 await assert.rejects(request(),error=>error===expired);
 assert.equal(backend.problem$.value,'');
 assert.equal(failures[0].error,expired);
 assert.equal(failures[0].owner.aborted,false);
 const late=deferred();session.text=()=>late.promise;
 const rejected=assert.rejects(request(),error=>error===expired);
 backend.cutConnection();
 assert.equal(failures[0].owner.aborted,true);
 late.reject(expired);await rejected;
 assert.equal(failures.length,1);
 assert.equal(backend.problem$.value,'');
});
test('a browser network rejection is presented as a scoped status-zero snapshot failure',async t=>{
 clock(t);const {backend,session}=transport(),outages=[];let reads=0;
 session.text=async()=>{reads++;throw new TypeError('Failed to fetch');};
 backend.requestFailure$.subscribe(value=>outages.push(value));
 const sub=backend.observeSessionsMonitor('owned group').subscribe();
 await settle();t.mock.timers.tick(15000);await settle();
 assert.equal(reads,1);assert.equal(outages.length,1);
 const {error,owner}=outages[0];
 assert.equal(error.status,0);assert.equal(error.message,'error');
 assert.deepEqual(error.response,{url:'/monitor/group/owned%20group/test-sessions',statusText:'Unknown Error'});
 assert.equal(owner.aborted,false);sub.unsubscribe();assert.equal(owner.aborted,true);
});
test('Booklet errors retry while successful results remain shared and scoped',async()=>{
 let count=0;const backend={cacheIdentity:{owned:1},accessSignal:new AbortController().signal,connectionClosed$:new rx.Subject(),getBooklet:()=>rx.defer(()=>{count++;return rx.of(count===1?{error:'general',species:null}:'owned XML');})};
 const service=new BookletService(backend);service.parseXml=()=>({metadata:{label:'Owned'},species:'owned'});
 assert.equal((await rx.firstValueFrom(service.getBooklet('BOOK'))).error,'general');
 const good=await rx.firstValueFrom(service.getBooklet('BOOK'));assert.equal(good.metadata.label,'Owned');
 assert.equal(await rx.firstValueFrom(service.getBooklet('BOOK')),good);assert.equal(count,2);
 backend.cacheIdentity={owned:2};await rx.firstValueFrom(service.getBooklet('BOOK'));assert.equal(count,3);
});
test('a retired access failure cannot evict the replacement Booklet request',async()=>{
 const old=new rx.Subject(),next=new rx.Subject();let count=0;const backend={cacheIdentity:{owned:1},accessSignal:new AbortController().signal,connectionClosed$:new rx.Subject(),getBooklet:()=>++count===1?old:next};
 const service=new BookletService(backend);service.parseXml=xml=>({metadata:{label:xml},species:xml});
 const first=service.getBooklet('BOOK').subscribe();backend.cacheIdentity={owned:2};const second=service.getBooklet('BOOK');const result=rx.firstValueFrom(second);
 old.next({error:'general',species:null});assert.equal(service.getBooklet('BOOK'),second);next.next('Peer');assert.equal((await result).metadata.label,'Peer');assert.equal(count,2);first.unsubscribe();
});
test('finish-all captures original int64 targets before later lock snapshots',t=>{
 clock(t);const f=managerFixture();f.manager.connect('A');f.rows('A',['9007199254740993']);
 f.manager.commandFinishEverything().subscribe();assert.deepEqual(f.writes,[{type:'lock',group:'A',ids:['9007199254740993']}]);
 f.rows('A',['9007199254740994']);t.mock.timers.tick(1500);
 assert.deepEqual(f.writes[1],{type:'terminate',args:['lock'],ids:['9007199254740993']});f.manager.disconnect();
});
for(const transition of ['group','access','disconnect'])test('finish-all cannot continue after '+transition+' transition',t=>{
 clock(t);const f=managerFixture();f.manager.connect('A');f.rows('A',['9007199254740993']);f.manager.commandFinishEverything().subscribe();
 if(transition==='group'){f.manager.connect('B');f.rows('B',['9007199254740994']);}else if(transition==='access')f.controller.abort();else f.manager.disconnect();
 t.mock.timers.tick(2000);assert.equal(f.writes.length,1,'Only the already-requested original lock may remain');assert.equal(f.writes[0].group,'A');f.manager.disconnect();
});
test('a finish observable created for a retired group cannot start a lock on later subscription',t=>{
 clock(t);const f=managerFixture();f.manager.connect('A');f.rows('A',['1']);const operation=f.manager.commandFinishEverything();f.manager.connect('B');f.rows('B',['2']);operation.subscribe();t.mock.timers.tick(2000);assert.deepEqual(f.writes,[]);f.manager.disconnect();
});
test('profiles cancel out-of-order work, replace filters and return to defaults without a profile',()=>{
 const f=componentFixture(),filter={id:'original',label:'owned',target:'personLabel',value:'alpha',type:'equal',not:false};
 f.params.next({'group-name':'A','profile-id':'old'});const old=f.profiles.get('old');f.params.next({'group-name':'B','profile-id':'new'});assert.equal(old.observed,false);
 f.profiles.get('new').next(profile({view:'small',groupColumn:'show'},[filter]));old.next(profile({view:'full'}));assert.equal(f.component.displayOptions.view,'small');assert.deepEqual(f.connected,['B']);assert.equal(f.tsm.filterOptions['profile_filter:0'].selected,true);
 f.params.next({'group-name':'B'});assert.equal(f.component.displayOptions.view,'medium');assert.equal(f.component.displayOptions.groupColumn,'hide');assert.equal(f.tsm.filterOptions['profile_filter:0'],undefined);assert.deepEqual(f.connected,['B','B']);
 assert.deepEqual(f.filtersAtConnect,[['profile_filter:0'],[]]);
 f.params.next({'group-name':'A','profile-id':'last'});const last=f.profiles.get('last');f.component.ngOnDestroy();assert.equal(last.observed,false);last.next(profile({view:'full'}));assert.equal(f.component.displayOptions.view,'medium');
});
test('monitor commands stay hidden until the profile for the active group is ready', t => {
  const f = componentFixture();
  t.after(() => f.component.ngOnDestroy());
  const {hiddenControls} = f.component;
  assert.equal(hiddenControls(), null);
  f.params.next({'group-name':'A'});
  assert.equal(hiddenControls().size, 0);
  f.params.next({'group-name':'B','profile-id':'first'});
  const first = f.profiles.get('first');
  assert.equal(hiddenControls(), null);
  f.params.next({'group-name':'C','profile-id':'second'});
  first.next(profile({hiddenControls:'pause'}));
  assert.equal(hiddenControls(), null);
  f.profiles.get('second').next(profile({hiddenControls:'finish  goto'}));
  assert.deepEqual([...hiddenControls()], ['finish','goto']);
  f.params.next({'group-name':'D','profile-id':'missing'});
  f.profiles.get('missing').error(Error('Not available'));
  assert.equal(hiddenControls(), null);
  f.params.next({'group-name':'A'});
  assert.equal(hiddenControls().size, 0);
});
test('compact and full monitor views keep pause and resume independent of layout and stale profile replies', t => {
  const f = componentFixture();
  t.after(() => f.component.ngOnDestroy());
  const {hiddenControls} = f.component;
  f.params.next({'group-name': 'A', 'profile-id': 'small'});
  const previous = f.profiles.get('small');
  previous.next(profile({view: 'small'}));
  assert.equal(f.component.displayOptions.view, 'small');
  assert.deepEqual([...hiddenControls()], []);
  f.params.next({'group-name': 'A', 'profile-id': 'full'});
  assert.equal(hiddenControls(), null);
  f.profiles.get('full').next(profile({view: 'full', hiddenControls: 'pause'}));
  previous.next(profile({view: 'small', hiddenControls: 'resume'}));
  assert.equal(f.component.displayOptions.view, 'full');
  assert.deepEqual([...hiddenControls()], ['pause']);
  f.params.next({'group-name': 'A', 'profile-id': 'compact'});
  f.profiles.get('compact').next(profile({view: 'small', hiddenControls: 'resume'}));
  assert.deepEqual([...hiddenControls()], ['resume']);
});

test('a profile failure leaves the group disconnected and a later route can recover',()=>{
 const f=componentFixture();f.params.next({'group-name':'A','profile-id':'bad'});f.profiles.get('bad').error(Error('Owned failure'));assert.deepEqual(f.connected,[]);assert.equal(f.component.messages.at(-1).level,'error');f.params.next({'group-name':'B'});assert.deepEqual(f.connected,['B']);f.component.ngOnDestroy();
});
test('an empty statistics update while a profile loads leaves manual selection hidden',()=>{
 const f=componentFixture(false);
 try{
  assert.equal(f.component.displayOptions.manualChecking,false);
  f.params.next({'group-name':'A','profile-id':'delayed'});
  const empty=f.tsm.sessionsStats$.value;
  f.tsm.sessionsStats$.next(empty);
  assert.equal(f.component.displayOptions.manualChecking,false);
  assert.deepEqual(f.connected,[]);

  f.profiles.get('delayed').next(profile());
  assert.deepEqual(f.connected,['A']);
  f.tsm.checkingOptions.enableAutoCheckAll=true;
  f.tsm.sessionsStats$.next({...empty,numberOfSessions:1,differentBooklets:1,differentBookletSpecies:1});
  assert.equal(f.component.displayOptions.manualChecking,false);
 }finally{f.component.ngOnDestroy();}
});
test('multiple booklet species expose manual selection until the monitor is restarted',()=>{
 const f=componentFixture();
 try{
  f.params.next({'group-name':'A'});
  const empty=f.tsm.sessionsStats$.value;
  f.tsm.checkingOptions.enableAutoCheckAll=false;
  f.tsm.sessionsStats$.next({...empty,numberOfSessions:2,differentBooklets:2,differentBookletSpecies:2});
  assert.equal(f.component.displayOptions.manualChecking,true);
  assert.equal(f.component.displayOptions.highlightSpecies,true);

  f.tsm.checkingOptions.enableAutoCheckAll=true;
  f.tsm.sessionsStats$.next({...empty,numberOfSessions:1,differentBooklets:1,differentBookletSpecies:1});
  assert.equal(f.component.displayOptions.manualChecking,true);
  assert.equal(f.component.displayOptions.highlightSpecies,false);

  f.params.next({'group-name':'A','profile-id':'next'});
  assert.equal(f.component.displayOptions.manualChecking,false);
 }finally{f.component.ngOnDestroy();}
});
test('an HTTP 200 profile requires a complete native payload before it can be applied',async()=>{
 const {backend,session}=transport();
 const filter={target:'personLabel',value:'/B',subValue:'',label:'Hide code B',type:'substring',not:false};
 const valid={id:'owned',label:'Owned',settings:{blockColumn:'',unitColumn:'',view:'full',groupColumn:'',bookletColumn:'',bookletStatesColumns:'',autoselectNextBlock:'yes'},
  filters:[filter],filtersEnabled:{pending:'',locked:''}};
 session.text=async()=>JSON.stringify(valid);
 assert.deepEqual(await rx.firstValueFrom(backend.getProfile('owned')),valid);
 for(const invalid of [null,{...valid,settings:null},{...valid,filters:undefined},{...valid,filtersEnabled:[]},{...valid,filters:[{...filter,not:'false'}]}]){
  session.text=async()=>JSON.stringify(invalid);
  await assert.rejects(rx.firstValueFrom(backend.getProfile('owned')),TypeError);
 }
});
test('the first synchronous snapshot respects the group and code filters already selected by the profile',()=>{
 const f=managerFixture(), group='A', testState={CONTROLLER:'RUNNING',CONNECTION:'POLLING'};
 const rows=[['1','A','Test/A'],['2','A','Test/B'],['3','B','Peer/A']].map(([testId,groupName,personLabel])=>
  ({testId,groupName,personLabel,bookletName:'BOOK',timestamp:Date.now()/1000,testState}));
 f.backend.observeSessionsMonitor=()=>rx.of(rows);
 const code={id:'code',target:'personLabel',value:'/B',type:'substring',not:false,label:'Hide code B'};
 const peer={id:'peer',target:'groupName',value:'B',type:'equal',not:false,label:'Hide group B'};
 f.manager.filterOptions.code={selected:true,filter:code,source:'profile'};
 f.manager.filterOptions.peer={selected:true,filter:peer,source:'profile'};
 const published=[];
 const subscription=f.manager.sessions$.subscribe(sessions=>published.push(sessions.map(row=>row.data.testId)));
 try{
  f.manager.connect(group);
  assert.deepEqual(published.filter(ids=>ids.length),[['1']]);
  assert.deepEqual(f.manager.checked.map(row=>row.data.testId),['1']);
 }finally{subscription.unsubscribe();f.manager.disconnect();}
});
test('native quick search ignores case while profile and custom substrings keep their case', () => {
 const {backend, manager} = managerFixture();
 const rows = [
  ['3', 'f36-clara/C'], ['2', 'f36-ben/B'], ['1', 'f36-anna/A'],
  ['4', 'f36-CLARA/D'], ['5', 'f36-clara/c']
 ].map(([testId, personLabel]) => ({
  testId, personLabel, groupName: 'A', bookletName: 'BOOK', timestamp: 0,
  testState: {CONTROLLER: 'RUNNING', CONNECTION: 'POLLING'}
 }));
 backend.observeSessionsMonitor = () => rx.of(rows);
 manager.filterOptions.profileClara = {
  selected: true, source: 'profile',
  filter: {id: 'profileClara', label: 'Hide uppercase CLARA', target: 'personLabel', value: 'CLARA', type: 'substring', not: false}
 };
 manager.filterOptions.customCode = {
  selected: true, source: 'custom',
  filter: {id: 'customCode', label: 'Hide lowercase code c', target: 'personLabel', value: '/c', type: 'substring', not: false}
 };
 const visible = () => manager.sessions.map(session => session.data.personLabel);
 const checked = () => manager.checked.map(session => session.data.personLabel);
 const search = quickFilter =>
  GroupMonitorComponent.prototype.quickFilterOnUpdateModel.call({tsm: manager, quickFilter});
 try {
  manager.connect('A');
  assert.deepEqual(visible(), ['f36-anna/A', 'f36-ben/B', 'f36-clara/C']);
  manager.checkingOptions.autoCheckAll = false;
  manager.checkAll();
  search('clara');
  assert.deepEqual(visible(), ['f36-clara/C'], 'lowercase query');
  assert.deepEqual(checked(), ['f36-clara/C']);
  search('CLARA');
  assert.deepEqual(visible(), ['f36-clara/C'], 'uppercase query');
  assert.deepEqual(checked(), ['f36-clara/C']);
  search('ClArA/c');
  assert.deepEqual(visible(), ['f36-clara/C'], 'mixed case including the code');
  search('no such participant');
  assert.deepEqual(visible(), []);
  assert.deepEqual(checked(), []);
  search('');
  assert.deepEqual(visible(), ['f36-anna/A', 'f36-ben/B', 'f36-clara/C']);
  assert.deepEqual(checked(), []);
 } finally {
  manager.disconnect();
 }
});
test('finish returns to the actual native chooser after the existing delay',t=>{
 clock(t);const f=componentFixture();f.params.next({'group-name':'A'});f.component.finishEverythingCommand();f.confirmations.next(true);t.mock.timers.tick(1999);assert.deepEqual(f.navigated,[]);t.mock.timers.tick(1);assert.deepEqual(f.navigated,['/group-monitor']);assert.equal(f.component.isClosing,false);f.component.ngOnDestroy();
});
test('finish accepts only one confirmation and one active operation',t=>{
 clock(t);const f=componentFixture();f.params.next({'group-name':'A'});
 f.component.finishEverythingCommand();f.component.finishEverythingCommand();f.confirmations.next(true);
 assert.equal(f.finishes,1);assert.equal(f.component.isClosing,true);
 f.component.finishEverythingCommand();f.confirmations.next(true);assert.equal(f.finishes,1);
 f.component.ngOnDestroy();assert.equal(f.component.isClosing,false);
});
for(const phase of ['confirmation','navigation'])test('route change cancels stale finish '+phase,t=>{
 clock(t);const f=componentFixture();f.params.next({'group-name':'A'});f.component.finishEverythingCommand();if(phase==='navigation')f.confirmations.next(true);f.params.next({'group-name':'B'});if(phase==='confirmation')f.confirmations.next(true);t.mock.timers.tick(3000);assert.deepEqual(f.navigated,[]);assert.equal(f.finishes,phase==='confirmation'?0:1);assert.equal(f.component.isClosing,false);f.component.ngOnDestroy();
});
function selectGoto(f){
 const row={data:{testId:'9007199254740993'},booklet:{},timeLeft:{B1:0}};
 f.tsm.checked=[row];f.component.currentlySelected={element:{id:'B1',blockId:'B1'},originSession:row,nthClick:'first',inversion:false};
 return {row,selection:f.component.currentlySelected};
}
test('IQB 19.2 clears a manual Goto after success and names its original destination', t => {
  for (const version of ['19.0', '19.2']) {
    const f = componentFixture();
    t.after(() => f.component.ngOnDestroy());
    f.component.nativeSession = {uiVersion: version};
    f.params.next({'group-name':'A'});
    f.component.displayOptions.autoselectNextBlock = false;
    f.cts.getCustomText = key => ({
      gm_control_goto:'Wechsel', gm_col_blockLabel:'Teil', gm_control_unlock:'Öffnen',
      gm_control_unlock_success_warning:'Neu laden'
    })[key] ?? null;
    const {selection} = selectGoto(f);
    const receipt = new rx.Subject();
    f.tsm.getGotoReopenLimit = () => null;
    f.tsm.testCommandGoto = () => receipt;
    f.component.testCommandGoto();
    assert.equal(f.component.currentlySelected, selection);
    receipt.next(true);
    receipt.complete();
    assert.equal(f.component.currentlySelected, version === '19.2' ? null : selection);
    f.tsm.commandResponses$.next({commandType:'goto', blockId:'B1', testIds:['1']});
    const message = f.component.messages.at(-1);
    assert.equal(message.replacements[0], version === '19.2' ? 'Wechsel Teil B1' : 'Wechsel');
    assert.equal(message.replacements[1], '1');
    f.tsm.commandResponses$.next({commandType:'unlock', testIds:['1','2']});
    const unlock = f.component.messages.at(-1);
    assert.equal(unlock.level, version === '19.2' ? 'info' : 'warning');
    assert.deepEqual(unlock.replacements, version === '19.2' ? ['Öffnen','2'] : ['Öffnen','2','Neu laden']);
  }
});
test('a late IQB 19.2 Goto never clears the newer manual selection', t => {
  const f = componentFixture();
  t.after(() => f.component.ngOnDestroy());
  f.component.nativeSession = {uiVersion:'19.2'};
  f.params.next({'group-name':'A'});
  f.component.displayOptions.autoselectNextBlock = false;
  const {selection} = selectGoto(f);
  const later = {...selection,element:{id:'B2',blockId:'B2'}};
  const receipt = new rx.Subject();
  f.tsm.getGotoReopenLimit = () => null;
  f.tsm.testCommandGoto = () => receipt;
  f.component.testCommandGoto();
  f.component.currentlySelected = later;
  receipt.next(true);
  receipt.complete();
  assert.equal(f.component.currentlySelected, later);
});
for(const transition of ['route','access','destroy','selection','targets'])test('Goto rejects a stale '+transition+' confirmation',()=>{
 const f=componentFixture();f.params.next({'group-name':'A'});selectGoto(f);f.component.testCommandGoto();
 if(transition==='route'){f.params.next({'group-name':'B'});selectGoto(f);f.tsm.checked[0].data.testId='9007199254740994';}
 else if(transition==='access')f.controller.abort();
 else if(transition==='destroy')f.component.ngOnDestroy();
 else if(transition==='selection')f.component.currentlySelected={...f.component.currentlySelected};
 else f.tsm.checked=[{...f.tsm.checked[0],data:{testId:'9007199254740994'}}];
 f.gotoDialog.next(7);assert.deepEqual(f.gotos,[]);if(transition!=='destroy')f.component.ngOnDestroy();
});
test('Goto retains the confirmed numeric identities and uses their latest adaptive snapshot',()=>{
 const f=componentFixture();f.params.next({'group-name':'A'});const {row,selection}=selectGoto(f);f.component.testCommandGoto();
 f.tsm.checked=[{...row,bookletStates:{bonus:'no'}}];f.gotoDialog.next(7);
 assert.equal(f.gotos.length,1);assert.equal(f.gotos[0].targets,f.tsm.checked);assert.equal(f.gotos[0].selection,selection);
 assert.equal(f.gotos[0].time,7);assert.equal(f.gotos[0].targets[0].data.testId,'9007199254740993');f.component.ngOnDestroy();
});
test('Goto requires confirmation before reopening an expired booklet timer with no local limit', () => {
 const child = {id:'CHILD',blockId:'B1',restrictions:{},children:[{id:'UNIT',alias:'owned-target'}]};
 const root = {id:'[0]',restrictions:{timeMax:{minutes:0.2}},children:[child]};
 const manager = managerFixture().manager;
 for (const confirm of [false,true]) {
  const f = componentFixture();
  f.params.next({'group-name':'A'});
  f.cts.getCustomText = key => key;
  const row = {data:{testId:'1',bookletName:'BOOK'},booklet:{units:root},timeLeft:{'[0]':0}};
  const selection = {element:child,originSession:row};
  f.tsm.checked = [row];
  f.component.currentlySelected = selection;
  f.tsm.getGotoReopenLimit = manager.getGotoReopenLimit.bind(manager);
  f.tsm.getGotoInheritedReopenIds = manager.getGotoInheritedReopenIds.bind(manager);
  f.component.testCommandGoto();
  assert.equal(f.gotoData.remainingTime,null);
  const notices = [];
  const notice = f.gotoData.inheritedTimerNotice$.subscribe(value => notices.push(value));
  assert.deepEqual(notices,['gm_control_goto_inherited_timer_confirm_text']);
  assert.deepEqual(f.gotos,[]);
  f.gotoDialog.next(confirm);
  assert.deepEqual(f.gotos,confirm ? [{selection,time:undefined,targets:[row]}] : []);
  notice.unsubscribe();
  f.component.ngOnDestroy();
 }
});
test('IQB GOTO does not reopen a different inherited clock at the same block position',async()=>{
 const saved=globalThis.document;
 try{
  for(const release of ['19.0','19.2',undefined]){
   globalThis.document={head:{querySelector:()=>release?{content:release}:null}};
   const f=managerFixture();
   f.manager.connect('A');
   const block=(id,alias,nested,minutes)=>({id,blockId:'B2',restrictions:{timeMax:{minutes}},children:
    nested?[{id:'inner',restrictions:{},children:[{id:'unit',alias}]}]:[{id:'unit',alias}]});
   const selected=block('shared','direct',false,2);
   const other=block('outer','nested',true,1);
   const matched=block('shared','matched',true,2);
   const row=(testId,target,balance)=>({data:{testId,bookletName:'BOOK'},
    booklet:{units:{id:'[0]',restrictions:{},children:[target]}},timeLeft:{[target.id]:balance}});
   const expired=row('1',selected,0), running=row('2',selected,1), inherited=row('3',other,0);
   const selection={element:selected,originSession:expired}, targets=[expired,running,inherited];
   assert.equal(f.manager.getGotoReopenLimit(selection,targets),release?2:1);
   assert.deepEqual(f.manager.getGotoInheritedReopenIds(selection,targets),release?[]:['3']);
   assert.deepEqual(f.manager.getGotoInheritedReopenIds(selection,[row('4',matched,0)]),['4']);
   await rx.firstValueFrom(f.manager.testCommandGoto(selection,1,targets));
   const reopen='| closed timeblock reopened - new remaining time 1';
   assert.deepEqual(f.writes,[
    {type:'goto',args:['id','direct',reopen],ids:['1']},
    {type:'goto',args:['id','direct',''],ids:['2']},
    {type:'goto',args:release?['id','nested','',profileContract.originalGotoKeepInheritedTimer]:['id','nested',reopen],ids:['3']}
   ]);
   f.manager.disconnect();
  }
 }finally{if(saved===undefined)delete globalThis.document;else globalThis.document=saved;}
});
test('Goto separates confirmed inherited reopening from another recipient whose clock is still running', async () => {
 const f = managerFixture();
 f.manager.connect('A');
 const child = {id:'CHILD',blockId:'B1',restrictions:{},children:[{id:'UNIT',alias:'owned-target'}]};
 const booklet = {units:{id:'[0]',restrictions:{timeMax:{minutes:0.4}},children:[child]}};
 const row = (testId,minutes) => ({data:{testId,bookletName:'BOOK'},booklet,timeLeft:{'[0]':minutes}});
 const targets = [row('1',0),row('2',0.2)];
 await rx.firstValueFrom(f.manager.testCommandGoto({element:child},undefined,targets));
 assert.deepEqual(f.writes,[
  {type:'goto',args:['id','owned-target','| closed timeblock reopened - new remaining time 0.4'],ids:['1']},
  {type:'goto',args:['id','owned-target','',profileContract.originalGotoKeepInheritedTimer],ids:['2']}
 ]);
 f.manager.disconnect();
});
test('Goto will not add an undisclosed inherited reopening found on the confirmation reread', () => {
 const f = componentFixture();
 f.params.next({'group-name':'A'});
 const {row} = selectGoto(f);
 let reads = 0;
 f.tsm.refreshTimedGotoTargets = () => rx.of(++reads === 1 ? [row] : [{...row,timeLeft:{'[0]':0}}]);
 f.tsm.getGotoInheritedReopenIds = (_selection,rows) => rows[0].timeLeft?.['[0]'] === 0 ? [rows[0].data.testId] : [];
 f.component.testCommandGoto();
 f.gotoDialog.next(1);
 assert.equal(reads,2);
 assert.deepEqual(f.gotos,[]);
 assert.equal(f.component.messages.at(-1).customtext,'gm_control_goto_timer_state_changed');
 f.component.ngOnDestroy();
});

for (const hasKnownInheritedExpiry of [false, true]) {
  const initialNotice = hasKnownInheritedExpiry ? 'with' : 'without';
  test(`Goto rejects an inherited expiry discovered while a numeric dialog closes (${initialNotice} an existing inherited expiry)`, () => {
    const f = componentFixture();
    const {manager} = managerFixture();
    f.tsm.getGotoReopenLimit = manager.getGotoReopenLimit.bind(manager);
    f.tsm.getGotoInheritedReopenIds = manager.getGotoInheritedReopenIds.bind(manager);
    const target = {id: 'TARGET', blockId: 'B1', restrictions: {}, children: [{id: 'UNIT', alias: 'owned-target'}]};
    const directTarget = {...target, restrictions: {timeMax: {minutes: 10}}};
    const directBooklet = {units: {id: '[0]', restrictions: {}, children: [directTarget]}};
    const inheritedBooklet = {units: {id: '[0]', restrictions: {timeMax: {minutes: 2}}, children: [target]}};
    const row = (testId, booklet, timeLeft) => ({data: {testId, bookletName: 'BOOK'}, booklet, timeLeft});
    const direct = row('1', directBooklet, {TARGET: 0});
    const running = row('2', inheritedBooklet, {'[0]': 0.1});
    const known = row('3', inheritedBooklet, {'[0]': 0});
    const initialTargets = hasKnownInheritedExpiry ? [direct, running, known] : [direct, running];
    const expiredTargets = initialTargets.map(session => session === running ? {...session, timeLeft: {'[0]': 0}} : session);
    const selection = {element: directTarget, originSession: direct};
    let reads = 0;
    f.tsm.refreshTimedGotoTargets = () => rx.of(++reads === 1 ? initialTargets : expiredTargets);
    try {
      f.params.next({'group-name': 'A'});
      f.tsm.checked = initialTargets;
      f.component.currentlySelected = selection;
      f.component.testCommandGoto();
      assert.equal(f.gotoData.remainingTime, 10);
      // The participant's update can arrive after OK and before Material emits afterClosed.
      f.tsm.checked = expiredTargets;
      f.tsm.sessions$.next(expiredTargets);
      f.gotoDialog.next(1);
      assert.equal(reads, 2);
      assert.deepEqual(f.gotos, []);
      assert.equal(f.component.messages.at(-1).customtext, 'gm_control_goto_timer_state_changed');

      f.component.testCommandGoto();
      f.gotoDialog.next(1);
      assert.equal(reads, 4);
      assert.deepEqual(f.gotos, [{selection, time: 1, targets: expiredTargets}]);
    } finally {
      f.component.ngOnDestroy();
    }
  });
}

test('Goto waits for fresh timed targets, suppresses duplicate clicks and sends nothing on a failed or superseded read',()=>{
 for(const outcome of ['error','retired-selection','ready']){
  const f=componentFixture(),pending=new rx.Subject();
  f.params.next({'group-name':'A'});
  const {row}=selectGoto(f);
  let requests=0;
  f.tsm.refreshTimedGotoTargets=()=>++requests===1?pending:rx.of(f.tsm.checked);
  f.component.testCommandGoto();f.component.testCommandGoto();
  assert.equal(requests,1);
  assert.equal(f.gotoData,undefined);
  if(outcome==='error') pending.error(new Error('Snapshot not available'));
  else {
   if(outcome==='retired-selection')f.tsm.checked=[{...row,data:{...row.data,personId:'another-person'}}];
   pending.next([row]);
   pending.complete();
  }
  if(outcome==='ready'){
   assert.equal(f.gotoData.remainingTime,10);
   assert.deepEqual(f.gotos,[]);
   f.gotoDialog.next(1);
   assert.equal(requests,2);
   assert.equal(f.gotos[0].time,1);
  }else{
   assert.equal(f.gotoData,undefined);
   assert.deepEqual(f.gotos,[]);
  }
  f.component.ngOnDestroy();
 }
});
test('Goto inherited expiry compiles and follows the owned selection with German and English copy',()=>{
 const template='../apps/web/src/app/native-monitor/group-monitor/time-restriction-dialog/time-restriction-dialog.component.html';
 const parsed=parseTemplate(readFileSync(new URL(template,import.meta.url),'utf8'),template);
 assert.equal(parsed.errors,null);
 const f=componentFixture(),m=managerFixture().manager,values=[];
 f.params.next({'group-name':'A'});
 const key='gm_control_goto_inherited_timer_notice';
 const defaultGerman='Für wieder geöffnete übergeordnete Zeitblöcke gilt die Dauer aus dem Testheft. Ihre Eingabe gilt nur für Zeitlimits direkt am Zielblock.';
 const appEnglish='Reopened parent timers use the duration set in the test booklet. The minutes entered here apply only when the effective time limit is set directly on the destination block.';
 const loginEnglish='A reopened parent timer uses the time limit from the booklet. Your input applies to effective time limits set directly on the destination.';
 const {CustomtextService}=load('shared/services/customtext/customtext.service.ts');
 let access={customTexts:{}},settings={customTexts:{}};
 bindings.set(NativeMonitorSessionService,{access:()=>access});
 bindings.set(token('ApplicationSettingsService'),{settings:()=>settings});
 const localized=new CustomtextService();
 f.cts.getCustomText=localized.getCustomText.bind(localized);
 assert.equal(localized.getCustomText(key),defaultGerman);
 settings={customTexts:{[key]:appEnglish}};
 assert.equal(localized.getCustomText(key),appEnglish);
 access={customTexts:{[key]:loginEnglish}};
 assert.equal(localized.getCustomText(key),loginEnglish);
 const direct={id:'DIRECT',blockId:'2',restrictions:{timeMax:{minutes:7}},children:[{id:'A',alias:'direct',label:'Direct'}]};
 const inherited={id:'OUTER',blockId:'2',restrictions:{timeMax:{minutes:3},show:{if:'bonus',is:'yes'}},
   children:[{id:'INNER',restrictions:{},children:[{id:'B',alias:'inherited',label:'Inherited'}]}]};
 const overlapping={...inherited,children:[{...inherited.children[0],restrictions:{timeMax:{minutes:1}}}]};
 const row=(testId,target,time,bonus='yes')=>({data:{testId,bookletName:'OWNED'},
   booklet:{units:{children:[target]}},bookletStates:{bonus},timeLeft:{[target.id]:time}});
 const directRow=row('1',direct,0), selection={element:direct};
 f.component.currentlySelected=selection;
 f.tsm.checked=[directRow,row('2',inherited,1)];
 f.tsm.getGotoReopenLimit=m.getGotoReopenLimit.bind(m);
 f.tsm.getGotoInheritedReopenIds=m.getGotoInheritedReopenIds.bind(m);
 assert.deepEqual(m.getGotoInheritedReopenIds(selection,[row('2',inherited,0)]),['2']);
 assert.deepEqual(m.getGotoInheritedReopenIds(selection,[row('2',inherited,0,'no')]),[]);
 const overlap=row('2',overlapping,0);
 assert.equal(m.getGotoReopenLimit(selection,[overlap]),3);
 assert.deepEqual(m.getGotoInheritedReopenIds(selection,[overlap]),['2']);
 const directWithRoot={
   ...row('2',direct,0),
   booklet:{units:{id:'[0]',restrictions:{timeMax:{minutes:5}},children:[direct]}},
   timeLeft:{DIRECT:0,'[0]':3}
 };
 assert.deepEqual(m.getGotoInheritedReopenIds(selection,[directWithRoot]),[]);
 directWithRoot.timeLeft['[0]']=0;
 assert.deepEqual(m.getGotoInheritedReopenIds(selection,[directWithRoot]),['2']);
 assert.equal(m.getGotoReopenLimit(selection,[directWithRoot]),7);
 f.component.testCommandGoto();
 const notice=f.gotoData.inheritedTimerNotice$.subscribe(value=>values.push(value));
 assert.deepEqual(values,[null]);
 assert.equal(f.gotoData.remainingTime,7);
 f.tsm.checked=[directRow,row('2',inherited,0)];
 f.tsm.sessions$.next(f.tsm.checked);
 assert.deepEqual(values,[null,loginEnglish]);
 f.tsm.sessions$.next(f.tsm.checked);
 assert.deepEqual(values,[null,loginEnglish]);
 settings={customTexts:{}};
 access={customTexts:{}};
 f.tsm.sessions$.next(f.tsm.checked);
 assert.deepEqual(values,[null,loginEnglish,defaultGerman]);
 f.tsm.checked=[directRow,row('2',inherited,0,'no')];
 f.tsm.sessions$.next(f.tsm.checked);
 assert.deepEqual(values,[null,loginEnglish,defaultGerman,null]);
 f.tsm.checked=[directRow,row('3',inherited,0)];
 f.tsm.sessions$.next(f.tsm.checked);
 assert.deepEqual(values,[null,loginEnglish,defaultGerman,null]);
 notice.unsubscribe();
 f.component.ngOnDestroy();
});
test('Goto explains the current limit after confirmation and retains the generic message for a failed write', () => {
 const failures = [
  [new GotoTimeLimitChangedError(3), 'warning', 'Jetzt gilt eine Grenze von 3 Minuten. Öffnen Sie den Zeitdialog erneut.'],
  [Error('Owned command failure'), 'error', 'Der Sprung konnte nicht ausgeführt werden.']
 ];
 for (const [failure, level, text] of failures) {
  const f = componentFixture();
  f.params.next({'group-name':'A'});
  selectGoto(f);
  f.tsm.testCommandGoto = () => rx.throwError(() => failure);
  f.component.testCommandGoto();
  f.gotoDialog.next(5);
  assert.deepEqual(f.component.messages, [{level, customtext:'', text}]);
  f.component.ngOnDestroy();
 }
});
test('a Booklet read survives repeated snapshots, but an unfinished replacement aborts and retries after disconnect',async t=>{
 clock(t);const {backend,session}=transport(),requests=[],snapshots=new rx.Subject();
 session.text=(...args)=>{const wait=deferred();requests.push({signal:args[5],wait});return wait.promise;};backend.observeSessionsMonitor=()=>snapshots;
 const material=new BookletService(backend);material.parseXml=()=>({metadata:{label:'Owned slow'},species:'owned',states:{}});
 bindings.set(GROUP_MONITOR_CONFIG,{checkForIdleInterval:0});const manager=new TestSessionManager(backend,material);
 const packet={testId:'9007199254740993',personLabel:'Owned',bookletName:'BOOK',testState:{CONNECTION:'POLLING'},timestamp:1};
 manager.connect('A');snapshots.next([packet]);assert.equal(requests.length,1);t.mock.timers.tick(5000);snapshots.next([{...packet,timestamp:2}]);
 assert.equal(requests.length,1);assert.equal(requests[0].signal.aborted,false);t.mock.timers.tick(1000);requests[0].wait.resolve('Owned XML');await settle();assert.equal(manager.sessions.length,1);assert.equal(manager.sessions[0].data.timestamp,2);
 snapshots.next([{...packet,bookletName:'LATE'}]);assert.equal(requests.length,2);manager.disconnect();assert.equal(requests[1].signal.aborted,true);
 manager.connect('A');snapshots.next([{...packet,bookletName:'LATE'}]);assert.equal(requests.length,3);requests[1].wait.resolve('Retired XML');requests[2].wait.resolve('Current XML');await settle();assert.equal(manager.sessions.length,1);manager.disconnect();
});
test('access invalidation cancels an in-flight shared material request even with no current snapshot subscriber',async()=>{
 const {backend,session,controller}=transport(),wait=deferred();let signal;
 session.text=(...args)=>{signal=args[5];return wait.promise;};const service=new BookletService(backend);service.parseXml=()=>({species:'owned'});
 const subscription=service.getBooklet('BOOK').subscribe();subscription.unsubscribe();assert.equal(signal.aborted,false);controller.abort();assert.equal(signal.aborted,true);wait.resolve('Old XML');await settle();
});
test('monitor sorts in place by login, then ascending code and suffix even in reverse order', () => {
  const {manager} = managerFixture();
  const row = (testId, loginName, personLabel, code, nameSuffix) =>
    ({data: {testId, loginName, personLabel, code, nameSuffix}});
  const sessions = [
    row('1', 'A', 'ZZ', 'B'), row('2', undefined, 'A', 'A', '2'),
    row('3', 'A', 'XX', 'A', '1'), row('4', 'B', 'AA'), row('5'),
    row('6', null, 'A'), row('7', 'A', 'YY', 'A', '1'), row('8', '', 'C')
  ];
  for (const [direction, order] of [
    ['asc', '58637214'], ['desc', '46372158'], ['', '46372158']
  ]) {
    const input = sessions.slice();
    const result = manager.sortSessions({active: 'personLabel', direction}, input);
    assert.equal(result, input);
    assert.equal(result.map(s => s.data.testId).join(''), order);
    assert.equal(result.find(s => s.data.testId === '1'), sessions[0]);
  }
  // These labels collate equally, but represent distinct logins. Do not mix their codes.
  const equalLabels = [row('a', '\u00e4', '', 'A'), row('b', 'a\u0308', '', 'Z')];
  manager.sortSessions({active: 'personLabel', direction: 'asc'}, equalLabels);
  assert.equal(equalLabels[0].data.testId, 'b');
});

test('monitor sorts by live selection, status, material, numeric time and text columns without extra passes', () => {
  const {manager} = managerFixture();
  const sessions = [
    {data: {testId: '1', timestamp: 2, personId: 2, groupLabel: 'A', bookletName: 'X', testState: {}}, state: 'paused',
      current: {ancestor: {blockId: 'B'}, unit: {label: 'A'}}},
    {data: {testId: '2', timestamp: 10, personId: 10, groupLabel: 'A', bookletName: 'A', testState: {}}, state: 'connection_lost',
      current: {ancestor: {blockId: 'A'}, unit: {label: 'B'}}},
    {data: {testId: '3', timestamp: 2}, state: 'locked'}
  ];
  manager._checked = {'2': sessions[1]};
  for (const [active, asc, desc] of [
    ['timestamp', '132', '213'], ['personId', '213', '312'], ['testState', '123', '123'],
    ['groupLabel', '123', '312'], ['bookletName', '213', '312'],
    ['_checked', '213', '132'], ['_superState', '321', '123'],
    ['_currentBlock', '213', '312'], ['_currentUnit', '123', '321']
  ]) {
    for (const [direction, expected] of [['asc', asc], ['desc', desc]]) {
      const input = sessions.slice();
      let calls = 0;
      input.sort = function(compare) { calls++; return Array.prototype.sort.call(this, compare); };
      const sorted = manager.sortSessions({active, direction}, input);
      assert.equal(calls, 1);
      assert.equal(sorted.map(s => s.data.testId).join(''), expected, active + ' ' + direction);
    }
  }
  manager._checked = {'3': sessions[2]};
  assert.equal(manager.sortSessions({active: '_checked', direction: 'asc'}, sessions)[0].data.testId, '3');
});

test('mixed, missing and obsolete Booklet-state values sort without killing the live monitor',()=>{
 const f=managerFixture();const state={id:'route',label:'Route',default:'a',options:{a:{label:'Alpha'},b:{label:'Beta'}}};
 const row=(id,states,values)=>({data:{testId:id},booklet:{states,species:'owned'},bookletStates:values});
 const rows=[row('1',{route:state},{route:'b'}),row('2',{},{}),row('3',{route:state},{}),row('4',{route:state},{route:'obsolete'})];
 const sorted=f.manager.sortSessions({active:'bookletState:route',direction:'asc'},rows);assert.deepEqual(sorted.map(x=>x.data.testId),['3','1','2','4']);
 // Use the real production stats/filter/sort subscription with absent states.
 const material={getBooklet:name=>rx.of({metadata:{label:name},species:'owned',states:name==='A'?{route:state}:{}})};
 const manager=new TestSessionManager(f.backend,material);manager.connect('mixed');manager.sortBy$.next({active:'bookletState:route',direction:'asc'});
 const packet=(id,name,values)=>({testId:id,bookletName:name,personLabel:id,timestamp:1,testState:{BOOKLET_STATES:JSON.stringify(values)}});
 f.streams.get('mixed').next([packet('1','A',{route:'b'}),packet('2','B',{})]);assert.equal(manager.sessions.length,2);
 f.streams.get('mixed').next([packet('1','A',{route:'obsolete'}),packet('2','B',{}),packet('3','A',{})]);assert.equal(manager.sessions.length,3);assert.equal(manager.sessions[0].data.testId,'3');manager.disconnect();
});
test('finish locks started offline tests and leaves allocated pending tests untouched',t=>{
 clock(t);const f=managerFixture();f.manager.connect('A');
 f.streams.get('A').next([
  {testId:'9007199254740993',personLabel:'Running',bookletName:'BOOK',testState:{status:'running',CONNECTION:'POLLING'},timestamp:1},
  {testId:'9007199254740994',personLabel:'Pending',bookletName:'BOOK',testState:{status:'pending'},timestamp:1},
  {testId:'9007199254740995',personLabel:'Offline',bookletName:'BOOK',testState:{status:'running',CONNECTION:'LOST'},timestamp:1},
  {testId:'0',personLabel:'Ghost',bookletName:'BOOK',testState:{status:'pending'},timestamp:1}
 ]);
 f.manager.commandFinishEverything().subscribe();
 assert.deepEqual(f.writes[0].ids.slice().sort(),['9007199254740993','9007199254740995']);
 t.mock.timers.tick(1500);
 assert.deepEqual(f.writes[1].ids,['9007199254740993']);
 f.manager.disconnect();
});
test('the actual Goto producer uses captured targets and cannot start after its group was retired',()=>{
 const f=managerFixture();f.manager.connect('A');
 const block={id:'B1',blockId:'B1',restrictions:{timeMax:{minutes:8}},children:[{id:'UNIT',alias:'owned-target',label:'Owned'}]};
 const row=id=>({data:{testId:id,bookletName:'BOOK'},booklet:{species:'owned',states:{},units:{children:[block]}},timeLeft:{B1:0}});
 const a=row('9007199254740993'),b=row('9007199254740994'),selection={element:block};
 f.manager._checked={other:b};f.manager.testCommandGoto(selection,7,[a]).subscribe();assert.deepEqual(f.writes[0],{type:'goto',args:['id','owned-target','| closed timeblock reopened - new remaining time 7'],ids:['9007199254740993']});
 f.writes.length=0;const pending=f.manager.testCommandGoto(selection,7,[a]);f.manager.connect('B');pending.subscribe();assert.deepEqual(f.writes,[]);f.manager.disconnect();
});
test('timed Goto refreshes only the current checked identities and sees an expired nested clock',async()=>{
 const f=managerFixture();f.manager.connect('A');
 const inner={id:'INNER',restrictions:{timeMax:{minutes:2}},children:[{id:'UNIT',alias:'owned-target',label:'Owned'}]};
 const outer={id:'OUTER',blockId:'2',restrictions:{},children:[inner]};
 const selection={element:outer};
 const data={testId:'9007199254740993',personId:'owner',groupName:'A',bookletName:'BOOK',timestamp:1,testState:{CONTROLLER:'RUNNING'}};
 const target={data,booklet:{units:{restrictions:{},children:[outer]}},timeLeft:{INNER:0.1}};
 const other={...data,testId:'9007199254740994',personId:'another-owner'};
 const response={...data,testState:{CONTROLLER:'RUNNING',TESTLETS_TIMELEFT:'{"INNER":0}'}};
 let group;
 f.backend.getSessionsMonitor=value=>{group=value;return rx.of([other,response]);};
 const fresh=await rx.firstValueFrom(f.manager.refreshTimedGotoTargets(selection,[target]));
 assert.equal(group,'A');
 assert.deepEqual(fresh.map(row=>row.data.testId),[data.testId]);
 assert.equal(f.manager.getGotoReopenLimit(selection,fresh),2);
 assert.deepEqual(f.writes,[]);
 f.backend.getSessionsMonitor=()=>rx.of([{...response,personId:'changed-owner'}]);
 await assert.rejects(rx.firstValueFrom(f.manager.refreshTimedGotoTargets(selection,[target])));
 f.backend.getSessionsMonitor=()=>assert.fail('an incompatible selection must not start a timed Goto read');
 const hidden={...target,bookletStates:{route:'no'},
  booklet:{units:{restrictions:{},children:[{...outer,restrictions:{show:{if:'route',is:'yes'}}}]}}};
 assert.deepEqual(await rx.firstValueFrom(f.manager.refreshTimedGotoTargets(selection,[hidden])),[hidden]);
 f.manager.disconnect();
});
test('Goto reports the actual destinations and does not dispatch a hidden adaptive block',()=>{
 const f=managerFixture(),responses=[];f.manager.connect('A');f.manager.commandResponses$.subscribe(value=>responses.push(value));
 const block={id:'B1',blockId:'B1',restrictions:{show:{if:'bonus',is:'yes'}},children:[{id:'UNIT',alias:'owned-target',label:'Owned'}]};
 const row=(id,bonus)=>({data:{testId:id,bookletName:'BOOK'},booklet:{species:'owned',states:{},units:{children:[block]}},bookletStates:{bonus}});
 const visible=row('9007199254740993','yes'),hidden=row('9007199254740994','no');
 const selection={element:block};
 f.manager.testCommandGoto(selection,7,[visible,hidden]).subscribe();
 assert.deepEqual(f.writes,[{type:'goto',args:['id','owned-target',''],ids:['9007199254740993']}]);
 assert.deepEqual(responses,[{commandType:'goto',blockId:'B1',testIds:['9007199254740993']}]);
 f.manager.testCommandGoto(selection,7,[hidden]).subscribe({next:()=>assert.fail('No destination was sent')});
 assert.equal(f.writes.length,1);assert.deepEqual(responses[1],{commandType:'goto',testIds:[]});f.manager.disconnect();
});
test('Goto reopens only expired destination timers, including a differently authored nested block',async()=>{
 const f=managerFixture();f.manager.connect('A');
 const unit=alias=>({id:'UNIT',alias,label:alias});
 const timed=(id,minutes,alias)=>({id,blockId:'2',restrictions:{timeMax:{minutes}},children:[unit(alias)]});
 const alpha=timed('alpha-clock',7,'shared'),beta=timed('beta-clock',4,'shared');
 const delta={id:'delta',blockId:'2',restrictions:{},children:[timed('nested-clock',3,'alternate')]};
 const row=(testId,block,timeLeft)=>({data:{testId,bookletName:'BOOK'},booklet:{species:'owned',states:{},units:{children:[block]}},timeLeft});
 const targets=[row('1',alpha,null),row('2',beta,{'beta-clock':0}),row('3',alpha,{'alpha-clock':2.5}),row('4',delta,{'nested-clock':0})];
 const selection={element:alpha};
 assert.equal(f.manager.getGotoReopenLimit(selection,targets),3);
 for(const time of [undefined,4]){
  await assert.rejects(rx.firstValueFrom(f.manager.testCommandGoto(selection,time,targets)), error => {
   assert.ok(error instanceof GotoTimeLimitChangedError);
   assert.equal(error.maxMinutes, 3);
   return true;
  });
 }
 assert.deepEqual(f.writes,[]);
 await rx.firstValueFrom(f.manager.testCommandGoto(selection,2,targets));
 assert.deepEqual(f.writes,[
  {type:'goto',args:['id','shared',''],ids:['1','3']},
  {type:'goto',args:['id','shared','| closed timeblock reopened - new remaining time 2'],ids:['2']},
  {type:'goto',args:['id','alternate','| closed timeblock reopened - new remaining time 2'],ids:['4']}
 ]);
 f.manager.disconnect();
});
for(const action of ['Pause','Resume','Unlock'])for(const transition of ['group','access'])test(action+' cannot outlive its '+transition+' context',()=>{
 const f=managerFixture(),pending=new rx.Subject();f.backend.command=()=>pending;f.backend.unlock=()=>pending;f.manager.connect('A');
 f.streams.get('A').next([{testId:'1',personLabel:'Owned',bookletName:'BOOK',timestamp:1,testState:{status:action==='Unlock'?'locked':'running',CONNECTION:'POLLING',CONTROLLER:'RUNNING'}}]);
 f.manager['testCommand'+action]();assert.equal(pending.observed,true);
 if(transition==='group')f.manager.connect('B');else f.controller.abort();assert.equal(pending.observed,false);f.manager.disconnect();
});
test('a failed immediate command reports its error without an unhandled subscription failure',async()=>{
 const {backend,session}=transport(),snapshots=new rx.Subject();backend.observeSessionsMonitor=()=>snapshots;
 session.text=async()=>{throw Error('Owned visible failure');};bindings.set(GROUP_MONITOR_CONFIG,{checkForIdleInterval:0});
 const manager=new TestSessionManager(backend,{getBooklet:()=>rx.of({error:'general',species:null})});manager.connect('A');snapshots.next([{testId:'1',personLabel:'Owned',bookletName:'BOOK',timestamp:1,testState:{status:'running',CONNECTION:'POLLING',CONTROLLER:'RUNNING'}}]);manager.testCommandPause();await settle();assert.equal(backend.problem$.value,'Owned visible failure');manager.disconnect();assert.equal(backend.problem$.value,'');
});

// Preset names are Test identities, not physical material IDs. Keep access and
// connection cancellation while coalescing all presets of the same material.
test('preset material reads use the native physical file ID without dropping the Test name',async()=>{
 const {backend,session}=transport(),requests=[];session.text=async(method,path)=>{requests.push(path);return 'owned XML';};
 const presets=['BOOK#route:first',' B O O K #route:last','BOOK#0','BOOK'];
 for(const name of presets)assert.equal(await rx.firstValueFrom(backend.getBooklet(name)),'owned XML');
 assert.deepEqual(requests,presets.map(()=>'/booklet/BOOK'));
});
test('different native presets share one scoped material request',async()=>{
 const material=new rx.Subject(),materialRequests=[];let reads=0;const backend={cacheIdentity:{owned:1},accessSignal:new AbortController().signal,connectionClosed$:new rx.Subject(),getBooklet:name=>{reads++;materialRequests.push(name);return material;}};
 const service=new BookletService(backend);service.parseXml=()=>({metadata:{label:'Owned'},species:'owned'});
 const a=rx.firstValueFrom(service.getBooklet('BOOK#route:first')),b=rx.firstValueFrom(service.getBooklet('BOOK#route:last'));
 material.next('owned XML');const [first,second]=await Promise.all([a,b]);assert.equal(reads,1);assert.deepEqual(materialRequests,['BOOK']);assert.equal(first,second);
 assert.equal((await rx.firstValueFrom(service.getBooklet('BOOK'))).metadata.label,'Owned');assert.equal(reads,1);
});
test('filter overlays receive the actual monitor view injector and save one completed filter',()=>{
 const f=componentFixture();f.params.next({'group-name':'A'});f.component.addFilter();
 assert.equal(f.filterOpen[0].viewContainerRef,bindings.get(core.ViewContainerRef));
 const filter={id:'owned',label:'Owned',target:'personLabel',value:'alpha',not:false,type:'equal'};f.filterDialog.next(filter);
 assert.deepEqual(f.tsm.filterOptions.owned,{selected:true,filter,source:'custom'});assert.equal(f.filterCloses,1);f.component.ngOnDestroy();
});
for(const transition of ['route','access','destroy'])test('filter completion cannot write into a retired '+transition+' context',()=>{
 const f=componentFixture();f.params.next({'group-name':'A'});f.component.addFilter();
 if(transition==='route')f.params.next({'group-name':'B'});else if(transition==='access')f.controller.abort();else f.component.ngOnDestroy();
 assert.equal(f.filterDialog.observed,false);assert.equal(f.filterCloses,1);
 f.filterDialog.next({id:'stale',label:'Stale',target:'personLabel',value:'alpha',not:false,type:'equal'});assert.equal(f.tsm.filterOptions.stale,undefined);if(transition!=='destroy')f.component.ngOnDestroy();
});

const finishPacket=(id,state={})=>({testId:id,groupName:'A',personLabel:id,bookletName:'BOOK',timestamp:1,testState:{CONTROLLER:'RUNNING',CONNECTION:'POLLING',...state}});
test('finish before first render waits for a fresh complete snapshot and uses its exact int64 targets',t=>{
 clock(t);const f=managerFixture(),fresh=new rx.Subject();f.manager.connect('A');let reads=0;f.backend.getSessionsMonitor=group=>{assert.equal(group,'A');reads++;return fresh;};
 f.manager.commandFinishEverything().subscribe();assert.equal(reads,1);assert.deepEqual(f.writes,[]);
 fresh.next([finishPacket('9007199254740993'),finishPacket('9007199254740994',{status:'pending'}),finishPacket('0',{status:'pending'})]);
 assert.deepEqual(f.writes,[{type:'lock',group:'A',ids:['9007199254740993']}]);
 t.mock.timers.tick(1500);assert.deepEqual(f.writes[1],{type:'terminate',args:['lock'],ids:['9007199254740993']});f.manager.disconnect();
});
test('finish gets current native targets independently of stale rendered material',t=>{
 clock(t);const f=managerFixture();f.manager.connect('A');f.rows('A',['9007199254740993']);
 f.backend.getSessionsMonitor=()=>rx.of([finishPacket('9007199254740994')]);f.manager.commandFinishEverything().subscribe();
 assert.deepEqual(f.writes[0],{type:'lock',group:'A',ids:['9007199254740994']});t.mock.timers.tick(1500);assert.deepEqual(f.writes[1].ids,['9007199254740994']);f.manager.disconnect();
});
test('a failed finish snapshot never writes stale targets or reports successful completion',t=>{
 clock(t);const f=managerFixture();f.manager.connect('A');f.rows('A',['9007199254740993']);const failure=Error('Owned fresh snapshot failed');f.backend.getSessionsMonitor=()=>rx.throwError(()=>failure);let seen,success=false;
 f.manager.commandFinishEverything().subscribe({next:()=>{success=true;},error:error=>{seen=error;}});t.mock.timers.tick(2000);assert.equal(seen,failure);assert.equal(success,false);assert.deepEqual(f.writes,[]);f.manager.disconnect();
});
for(const transition of ['group','access','disconnect'])test('finish pending snapshot cannot outlive '+transition+' context',t=>{
 clock(t);const f=managerFixture(),fresh=new rx.Subject();f.manager.connect('A');f.backend.getSessionsMonitor=()=>fresh;f.manager.commandFinishEverything().subscribe();assert.equal(fresh.observed,true);
 if(transition==='group')f.manager.connect('B');else if(transition==='access')f.controller.abort();else f.manager.disconnect();
 assert.equal(fresh.observed,false);fresh.next([finishPacket('9007199254740993')]);t.mock.timers.tick(2000);assert.deepEqual(f.writes,[]);f.manager.disconnect();
});

test('Goto initializes the real form view before exposing its confirmation stream',()=>{
 const f=componentFixture();f.params.next({'group-name':'A'});selectGoto(f);f.component.testCommandGoto();assert.equal(f.dialogRenders,1);assert.equal(f.gotoDialog.observed,true);f.component.ngOnDestroy();
});

for(const stage of ['lock','terminate'])test('finish retries exact owned targets after a lost '+stage+' response',t=>{
 clock(t);const f=managerFixture();f.manager.connect('A');
 let rows=[finishPacket('9007199254740993'),finishPacket('9007199254740994',{status:'locked'})];
 f.backend.getSessionsMonitor=()=>rx.of(rows);const failure=Error('Owned '+stage+' failure');let first=true;
 const write=f.backend[stage==='lock'?'lock':'command'];f.backend[stage==='lock'?'lock':'command']=function(...args){
  const result=write.apply(this,args);if(first){first=false;return rx.throwError(()=>failure);}return result;
 };
 let seen,completed=false;f.manager.commandFinishEverything().subscribe({next:()=>{completed=true;},error:error=>{seen=error;}});
 t.mock.timers.tick(1500);assert.equal(seen,failure);assert.equal(completed,false);
 rows=rows.map(row=>({...row,testState:{...row.testState,status:'locked'}}));
 f.manager.commandFinishEverything().subscribe({next:()=>{completed=true;}});assert.equal(completed,false);t.mock.timers.tick(1500);
 assert.equal(completed,true);assert.deepEqual(f.writes.at(-1),{type:'terminate',args:['lock'],ids:['9007199254740993']});f.manager.disconnect();
});
test('an interrupted finish retains its exact targets across manager retirement in the same access',t=>{
 clock(t);const f=managerFixture();f.manager.connect('A');f.backend.getSessionsMonitor=()=>rx.of([finishPacket('9007199254740993')]);
 const sub=f.manager.commandFinishEverything().subscribe();sub.unsubscribe();f.manager.disconnect();t.mock.timers.tick(2000);assert.equal(f.writes.length,1);
 const next=managerFixture(f.controller);next.manager.connect('A');next.backend.getSessionsMonitor=()=>rx.of([finishPacket('9007199254740993',{status:'locked'}),finishPacket('9007199254740994',{status:'locked'})]);
 next.manager.commandFinishEverything().subscribe();t.mock.timers.tick(1500);assert.deepEqual(next.writes.at(-1).ids,['9007199254740993']);next.manager.disconnect();
});
test('a finish recovery plan cannot cross a native access replacement',t=>{
 clock(t);const old=managerFixture();old.manager.connect('A');old.backend.getSessionsMonitor=()=>rx.of([finishPacket('9007199254740993')]);old.manager.commandFinishEverything().subscribe();old.controller.abort();old.manager.disconnect();
 const next=managerFixture();next.manager.connect('A');next.backend.getSessionsMonitor=()=>rx.of([finishPacket('9007199254740993',{status:'locked'})]);next.manager.commandFinishEverything().subscribe();t.mock.timers.tick(1500);assert.deepEqual(next.writes.at(-1).ids,[]);assert.equal(old.writes.length,1);next.manager.disconnect();
});
test('recovery excludes targets now terminated or pending and never broadens to unrelated locked tests',t=>{
 clock(t);const f=managerFixture();f.manager.connect('A');f.backend.getSessionsMonitor=()=>rx.of([finishPacket('1'),finishPacket('2')]);const sub=f.manager.commandFinishEverything().subscribe();sub.unsubscribe();
 f.backend.getSessionsMonitor=()=>rx.of([finishPacket('1',{status:'locked',CONTROLLER:'TERMINATED'}),finishPacket('2',{status:'pending'}),finishPacket('3',{status:'locked'})]);
 f.manager.commandFinishEverything().subscribe();t.mock.timers.tick(1500);assert.deepEqual(f.writes.at(-1).ids,[]);f.manager.disconnect();
});

test('finish retains the Original connected TERMINATED_PAUSED target semantics',t=>{
 clock(t);const f=managerFixture();f.manager.connect('A');f.backend.getSessionsMonitor=()=>rx.of([finishPacket('1',{CONTROLLER:'TERMINATED_PAUSED'})]);
 f.manager.commandFinishEverything().subscribe();t.mock.timers.tick(1500);assert.deepEqual(f.writes.at(-1).ids,['1']);f.manager.disconnect();
});

for(const transition of ['route','access','destroy'])for(const command of ['goto','finish'])test('owned confirmation closes on '+transition+' for '+command,()=>{
 const f=componentFixture();f.params.next({'group-name':'A'});
 if(command==='goto'){selectGoto(f);f.component.testCommandGoto();}else f.component.finishEverythingCommand();
 assert.equal(command==='goto'?f.gotoCloses:f.finishCloses,0);
 if(transition==='route')f.params.next({'group-name':'B'});else if(transition==='access')f.controller.abort();else f.component.ngOnDestroy();
 assert.equal(command==='goto'?f.gotoCloses:f.finishCloses,1,'the retired overlay must close');
 f.gotoDialog.next(7);f.confirmations.next(true);assert.deepEqual(f.gotos,[]);assert.equal(f.finishes,0);
 if(transition!=='destroy')f.component.ngOnDestroy();
});

for(const command of ['goto','finish'])test('retired access cannot open another '+command+' confirmation',()=>{
 const f=componentFixture();f.params.next({'group-name':'A'});selectGoto(f);f.controller.abort();
 if(command==='goto')f.component.testCommandGoto();else f.component.finishEverythingCommand();
 assert.equal(f.dialogRenders,0);assert.equal(f.gotoDialog.observed,false);assert.equal(f.confirmations.observed,false);assert.equal(f.finishes,0);assert.deepEqual(f.gotos,[]);f.component.ngOnDestroy();
});

for(const stage of ['snapshot','lock','terminate','cancel','unsubscribed'])test('failed finish preserves visible filters and later command recipients: '+stage,t=>{
 clock(t);const f=managerFixture();f.manager.connect('A');f.rows('A',['1','2']);
 const complete=f.manager.sessions.map(row=>row.data),failure=Error('Owned finish failure');
 f.backend.getSessionsMonitor=()=>stage==='snapshot'?rx.throwError(()=>failure):rx.of(complete);
 const lock=f.backend.lock,command=f.backend.command;
 f.backend.lock=(...args)=>stage==='lock'?rx.throwError(()=>failure):lock(...args);
 f.backend.command=(...args)=>stage==='terminate'&&args[0]==='terminate'?rx.throwError(()=>failure):command(...args);
 f.manager.filterOptions.quick.filter.value='1';f.manager.filterOptions.quick.selected=true;f.manager.refreshFilters();
 assert.deepEqual(f.manager.sessions.map(row=>row.data.testId),['1']);assert.deepEqual(f.manager.checked.map(row=>row.data.testId),['1']);
 let error;const operation=f.manager.commandFinishEverything();
 if(stage!=='unsubscribed'){
  const sub=operation.subscribe({error:value=>{error=value;}});if(stage==='cancel')sub.unsubscribe();t.mock.timers.tick(1500);
  if(stage!=='cancel')assert.equal(error,failure);
 }
 assert.equal(f.manager.filterOptions.quick.selected,true);assert.equal(f.manager.filterOptions.quick.filter.value,'1');
 f.rows('A',['1','2']);
 assert.deepEqual(f.manager.sessions.map(row=>row.data.testId),['1'],'displayed rows still obey the selected visible filter');
 assert.deepEqual(f.manager.checked.map(row=>row.data.testId),['1'],'auto-check must not add hidden tests');
 f.manager.testCommandResume();assert.deepEqual(f.writes.at(-1),{type:'resume',args:[],ids:['1']});
 if(['terminate','cancel'].includes(stage))assert.deepEqual(f.writes.find(row=>row.type==='lock').ids,['1','2'],'finish-all still uses its independent complete snapshot');
 f.manager.disconnect();
});

test('native monitor keeps seconds, the strict idle boundary and controller priority', t => {
  const { TestSessionUtil } = load('group-monitor/test-session/test-session.util.ts');
  const now = Date.parse('2026-01-01T10:00:00Z');
  t.mock.method(Date, 'now', () => now);
  const state = (testState, ageMs = 0) => TestSessionUtil.analyzeTestSession(
    { testState, timestamp: (now - ageMs) / 1000 }, { error: 'missing-file' }
  ).state;

  assert.equal(state({ CONNECTION: 'WEBSOCKET' }, 299_999), 'connection_websocket');
  assert.equal(state({ CONNECTION: 'WEBSOCKET' }, 300_000), 'connection_websocket');
  assert.equal(state({ CONNECTION: 'WEBSOCKET' }, 300_001), 'idle');
  assert.equal(state({ CONNECTION: 'POLLING' }, NaN), 'connection_polling');
  assert.equal(state({ CONTROLLER: 'PAUSED', CONNECTION: 'LOST' }), 'connection_lost');
  assert.equal(state({ CONTROLLER: 'TERMINATED_PAUSED', CONNECTION: 'LOST' }), 'controller_terminated');
  assert.equal(state({ status: 'pending', CONTROLLER: 'ERROR' }), 'pending');
});
