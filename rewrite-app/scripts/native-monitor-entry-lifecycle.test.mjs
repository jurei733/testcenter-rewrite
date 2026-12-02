import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import ts from 'typescript';
import * as core from '@angular/core';
import * as rx from 'rxjs';
const tokens=new Map(),names=new Map();let bindings,viewQueries;
const imports=new Proxy({}, {get:(_,name)=>{if(!tokens.has(name)){const value=class{};tokens.set(name,value);names.set(value,name);}return tokens.get(name);}});
function load(relative,current=false){
 const source=process.env.NATIVE_MONITOR_ENTRY_SOURCE_REV&&!current?execFileSync('git',['show',process.env.NATIVE_MONITOR_ENTRY_SOURCE_REV+':rewrite-app/apps/web/src/app/native-monitor/'+relative],{encoding:'utf8'}):readFileSync(new URL('../apps/web/src/app/native-monitor/'+relative,import.meta.url),'utf8');
 const code=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,experimentalDecorators:true}}).outputText;
 const exports={};new Function('exports','require',code)(exports,spec=>spec==='@angular/core'?{...core,Component:()=>value=>value,Injectable:()=>value=>value,effect:callback=>callback(),viewChild:name=>{const queries=viewQueries;return()=>queries[name];},inject:key=>{const name=names.get(key)??key.name;assert.ok(bindings.has(name),'Missing dependency '+name);return bindings.get(name);}}:spec==='rxjs'?rx:spec==='@testcenter-rewrite-app/domain'?{defaultApplicationSettings:{appTitle:'IQB-Testcenter'}}:spec.endsWith('/native-monitor-default-texts')?{nativeMonitorDefaultTexts:{gm_headline:'Gruppenüberwachung'}}:imports);return exports;
}
const {NativeMonitorEntryComponent}=load('native-monitor-entry.component.ts');
const {HeaderService}=load('shared/services/header.service.ts');
const {CustomtextService}=load('shared/services/customtext/customtext.service.ts');
const {CustomtextPipe}=load('shared/pipes/customtext/customtext.pipe.ts');
const {NativePublicHeaderService}=load('../native-public-header.service.ts',true);
const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};};
const settle=()=>new Promise(done=>setImmediate(done));
const access=token=>({token,claims:{testGroupMonitor:[{id:'owned',flags:[]}]}});
function fixture(){
 viewQueries={};
 const route={firstChild:null},nav=[],events=new rx.Subject(),closed=new rx.Subject(),problem$=new rx.BehaviorSubject(''),snapshotOutage$=new rx.Subject(),presented=[],calls=[];let scope=new AbortController(),closes=0,marks=0,tabTitle='Owned',subtitleClaim;
 const settings=core.signal({appTitle:'Owned',customTexts:{}}),loaded=core.signal(true);
 const session={access:core.signal(access('original')),busy:core.signal(false),restoring:core.signal(false),problem:core.signal(''),get accessSignal(){return scope.signal;},login:async()=>session.access(),refresh:async()=>{},logout:()=>{calls.push('logout');replace(null);return Promise.resolve();}};
 const replace=value=>{const old=scope;scope=new AbortController();session.access.set(value);old.abort();};
 bindings=new Map(Object.entries({NativeMonitorSessionService:session,NativeAssetContext:{activate:owner=>owner.throwIfAborted()},NativeThemeContext:{activate:owner=>owner.throwIfAborted()},ApplicationSettingsService:{settings,loaded,claimTabSubtitle(subtitle){
  const active={};subtitleClaim=active;tabTitle=subtitle?settings().appTitle+' | '+subtitle:settings().appTitle;
  return()=>{if(subtitleClaim===active){subtitleClaim=undefined;tabTitle=settings().appTitle;}};
 }},HeaderService:{},BackendService:{problem$,snapshotOutage$},ChangeDetectorRef:{markForCheck(){marks++;}},Router:{events,navigate:async path=>{nav.push(path);return true;}},ActivatedRoute:route,MatDialog:{open:()=>({afterClosed:()=>closed,close:()=>{closes++;}})},InterfaceModeService:{select(){}},MainDataService:{appTitle$:new rx.BehaviorSubject('')},NativeLoginFailureService:{show:async(...args)=>{presented.push(args);}}}));
 bindings.set('NativePublicHeaderService',new NativePublicHeaderService());
 const header=new HeaderService();bindings.set('HeaderService',header);
 const component=new NativeMonitorEntryComponent();component.name='owned';return {component,header,route,session,nav,events,closed,calls,replace,problem$,snapshotOutage$,presented,settings,loaded,viewQueries,get tabTitle(){return tabTitle;},get marks(){return marks;},get closes(){return closes;}};
}
test('native monitor labels inherit current global text and respect empty login text',()=>{
 const f=fixture();
 f.replace({...access('initial'),customTexts:{}});
 const texts=new CustomtextService();
 const pipe=new CustomtextPipe(texts);
 const key='gm_selection_info';
 const filterLabel='Owned profile filter';
 const fallback='%s Tests';
 const selection=()=>pipe.transform(fallback,key,2);
 const filter=()=>pipe.transform(filterLabel,filterLabel);
 assert.equal(selection(),'2 Tests');
 assert.equal(filter(),filterLabel);

 f.settings.update(settings=>({...settings,customTexts:{[key]:'Global: %s',[filterLabel]:'Global filter'}}));
 assert.equal(selection(),'Global: 2');
 assert.equal(filter(),'Global filter');

 f.replace({...access('override'),customTexts:{[key]:'Login: %s',[filterLabel]:'Login filter'}});
 assert.equal(selection(),'Login: 2');
 assert.equal(filter(),'Login filter');
 f.replace({...access('empty'),customTexts:{[key]:'',[filterLabel]:''}});
 assert.equal(texts.getCustomText(key),'');
 assert.equal(selection(),'2 Tests');
 assert.equal(filter(),filterLabel);

 f.replace({...access('inherited'),customTexts:{}});
 assert.equal(selection(),'Global: 2');
 f.settings.update(settings=>({...settings,customTexts:{...settings.customTexts,[key]:''}}));
 assert.equal(texts.getCustomText(key),'');
 assert.equal(selection(),'2 Tests');
 assert.equal(texts.getCustomText('gm_headline'),'Gruppenüberwachung');
 f.component.ngOnDestroy();
});
test('a constrained monitor logo can return to full size only when its intrinsic width fits beside the heading',()=>{
 const {component,viewQueries}=fixture();
 let viewport=1000;
 const toolbar={getBoundingClientRect:()=>({left:0})};
 viewQueries.headingProbe={nativeElement:{parentElement:toolbar,
  getBoundingClientRect:()=>({left:viewport/2-72,right:viewport/2+72})}};
 viewQueries.headingLogo={nativeElement:{naturalWidth:1000,naturalHeight:100,
  getBoundingClientRect:()=>({right:viewport-24,width:viewport*.3,height:48})}};

 component.updateHeadingFit();
 assert.equal(component.fullHeadingFits(),false);
 viewport=1280;
 component.updateHeadingFit();
 assert.equal(component.fullHeadingFits(),true);
 viewport=1000;
 component.updateHeadingFit();
 assert.equal(component.fullHeadingFits(),false);
 component.ngOnDestroy();
});
test('monitor route changes notify the retained chooser view and stop notifying after view retirement',()=>{
 const f=fixture();assert.equal(f.component.allowedChild,false);monitorRoute(f);f.events.next(new imports.NavigationEnd());assert.equal(f.component.allowedChild,true);assert.equal(f.marks,1);
 f.component.ngOnDestroy();assert.equal(f.events.observed,false);f.events.next(new imports.NavigationEnd());assert.equal(f.marks,1);
});
test('a monitor outage passes the authenticated display name and retires with its view or read',()=>{
 const f=fixture(),error=new Error('Owned outage'),read=new AbortController();
 f.replace({...f.session.access(),displayName:'Owned monitor'});
 f.snapshotOutage$.next({error,owner:read.signal});
 const [[actualError,owner,copy,context]]=f.presented;
 assert.equal(actualError,error);assert.equal(copy,undefined);
 assert.deepEqual(context,{login:'Owned monitor',returnPath:'group-monitor'});
 assert.equal(owner.aborted,false);read.abort();assert.equal(owner.aborted,true);
 f.snapshotOutage$.next({error,owner:new AbortController().signal});
 f.component.ngOnDestroy();assert.equal(f.presented[1][1].aborted,true);assert.equal(f.snapshotOutage$.observed,false);
});
test('a monitor rejection uses only the current anonymous scope and cannot replace new access',()=>{
 const f=fixture(),error=new Error('owned rejection');
 f.replace(null);const owner=f.session.accessSignal;
 f.snapshotOutage$.next({error,owner,accessRejected:true});
 assert.deepEqual(f.presented[0][3],{anonymous:true});
 f.replace(access('replacement'));
 assert.equal(f.presented[0][1].aborted,true);
 f.snapshotOutage$.next({error,owner,accessRejected:true});
 assert.equal(f.presented.length,1);
 f.component.ngOnDestroy();
});
test('retiring the entry cancels its login owner and cannot open a late sole claim',async()=>{
 const f=fixture(),pending=deferred();let owner;f.session.login=(_name,_password,signal)=>{owner=signal;return pending.promise;};
 const submitting=f.component.submit();f.component.ngOnDestroy();pending.resolve(access('late'));await submitting;
 assert.equal(owner?.aborted,true);assert.deepEqual(f.nav,[]);assert.equal(f.problem$.observed,false);
});
test('a late login rejection cannot rewrite a destroyed entry form',async()=>{
 const f=fixture(),pending=deferred();f.session.login=()=>pending.promise;f.component.password='owned password';const submitting=f.component.submit();f.component.ngOnDestroy();pending.reject(Error('late'));await submitting;assert.equal(f.component.problem(),'');assert.equal(f.component.password,'owned password');
});
for(const transition of ['access','destroy'])test('logout confirmation is closed and retired on '+transition,()=>{
 const f=fixture();f.component.logout();assert.equal(f.closed.observed,true);
 if(transition==='access')f.replace(access('replacement'));else f.component.ngOnDestroy();
 assert.equal(f.closed.observed,false);assert.equal(f.closes,1);f.closed.next(true);assert.deepEqual(f.calls,[]);assert.deepEqual(f.nav,[]);if(transition!=='destroy')f.component.ngOnDestroy();
});
test('confirmed Monitor logout opens the shared sign-in for the same retired access',async()=>{
 const f=fixture();f.component.logout();f.closed.next(true);f.closed.complete();await settle();assert.deepEqual(f.calls,['logout']);assert.deepEqual(f.nav,[['/native-start/login']]);assert.equal(f.closed.observed,false);f.component.ngOnDestroy();
});
for(const outcome of ['success','failure'])test('an old logout '+outcome+' cannot navigate or set errors in a replacement session',async()=>{
 const f=fixture(),pending=deferred();f.session.logout=()=>{f.calls.push('logout');f.replace(null);return pending.promise;};
 f.component.logout();f.closed.next(true);f.closed.complete();assert.equal(f.component.signingOut(),true);f.replace(access('replacement'));if(outcome==='success')pending.resolve();else pending.reject(Error('old logout failed'));await settle();
 assert.equal(f.session.access().token,'replacement');assert.deepEqual(f.nav,[]);assert.equal(f.component.problem(),'');assert.equal(f.component.signingOut(),false);f.component.ngOnDestroy();
});

test('replacement-login cancellation is silent even while the same entry view remains alive',async()=>{
 const f=fixture(),pending=deferred();f.session.login=()=>pending.promise;const submitting=f.component.submit();f.replace(access('replacement'));pending.reject(new DOMException('retired login','AbortError'));await submitting;
 assert.equal(f.component.problem(),'');assert.deepEqual(f.nav,[]);assert.equal(f.session.access().token,'replacement');f.component.ngOnDestroy();
});

function monitorRoute(f,group='owned'){f.route.firstChild={snapshot:{paramMap:new Map([['group-name',group]])}};}
test('retired access clears the private header even on the retained group route',()=>{
 const f=fixture();monitorRoute(f);f.header.showGroup({},'Private group A');assert.equal(f.header.title,'Owned Gruppenüberwachung - Private group A');
 assert.equal(f.component.groupHeading?.groupLabel,'Private group A');
 // Pinned Source LoginComponent restores the public 'Anmelden' heading.
 f.replace(null);assert.equal(f.header.title,'');assert.equal(f.component.groupHeading,null);assert.equal(f.component.headerTitle,'Anmelden');f.component.ngOnDestroy();
});
for(const sameToken of [false,true])test('a replacement access cannot display the previous header with '+(sameToken?'the same':'another')+' token',()=>{
 const f=fixture();monitorRoute(f);f.header.showGroup({},'Private group A');f.replace(access(sameToken?'original':'replacement'));
 assert.equal(f.header.title,'');assert.equal(f.component.headerTitle,'Owned');f.header.showGroup({},'Current group B');assert.equal(f.component.headerTitle,'Owned Gruppenüberwachung - Current group B');f.component.ngOnDestroy();
});
test('a new scope invalidates the old header even if its access object is retained',()=>{
 const f=fixture();monitorRoute(f);f.header.showGroup({},'Private group A');f.replace(f.session.access());assert.equal(f.header.title,'');assert.equal(f.component.headerTitle,'Owned');f.component.ngOnDestroy();
});
test('an unauthorized child route shows only the public application title',()=>{
 const f=fixture();f.header.showGroup({},'Private authorized group');monitorRoute(f,'forbidden');assert.equal(f.component.headerTitle,'Owned');f.component.ngOnDestroy();
});

test('a fresh sole monitor claim still enters the Source Starter instead of auto-opening the Monitor',async()=>{
 const f=fixture();await f.component.submit();assert.deepEqual(f.nav,[['/group-monitor']]);assert.equal(f.component.headerTitle,'Übersicht');assert.equal(f.component.showAccountPanel,true);f.component.ngOnDestroy();
});
test('the account panel belongs to the Starter and is absent from an authorized Monitor child',()=>{
 const f=fixture();assert.equal(f.component.showAccountPanel,true);monitorRoute(f);assert.equal(f.component.showAccountPanel,false);monitorRoute(f,'forbidden');assert.equal(f.component.showAccountPanel,true);f.replace(null);assert.equal(f.component.showAccountPanel,false);f.component.ngOnDestroy();
});
test('a failed current Starter refresh hides stale actions and explicit retry recovers',async()=>{
 const f=fixture();f.session.refresh=async()=>{throw Error('owned refresh unavailable');};await f.component.refreshStarter();assert.equal(f.component.starterRefreshing(),false);assert.equal(f.component.starterRefreshFailed(),true);assert.equal(f.component.problem(),'owned refresh unavailable');assert.ok(f.session.access());f.session.refresh=async()=>{};await f.component.refreshStarter();assert.equal(f.component.starterRefreshFailed(),false);assert.equal(f.component.problem(),'');f.component.ngOnDestroy();
});
test('an older refresh cannot publish errors or finish a replacement actors pending refresh',async()=>{
 const f=fixture(),old=deferred(),next=deferred();f.session.refresh=()=>old.promise;const pending=f.component.refreshStarter();f.replace(access('replacement'));f.session.refresh=()=>next.promise;const current=f.component.refreshStarter();old.reject(Error('old private error'));await pending;assert.equal(f.component.starterRefreshing(),true);assert.equal(f.component.problem(),'');assert.equal(f.component.starterRefreshFailed(),false);next.resolve();await current;assert.equal(f.component.starterRefreshing(),false);assert.equal(f.session.access().token,'replacement');f.component.ngOnDestroy();
});
test('a retired entry cannot publish an outstanding Starter refresh error',async()=>{
 const f=fixture(),pending=deferred();f.session.refresh=()=>pending.promise;const refresh=f.component.refreshStarter();f.component.ngOnDestroy();pending.reject(Error('retired refresh'));await refresh;assert.equal(f.component.problem(),'');assert.equal(f.component.starterRefreshFailed(),false);
});

test('a direct monitor snapshots the initial public configuration before access restoration',()=>{
 const f=fixture();monitorRoute(f);f.loaded.set(false);
 const route=f.route.firstChild.snapshot;
 f.header.captureInitialRoute(route);
 f.settings.set({appTitle:'Configured',customTexts:{gm_headline:'Global caption'}});f.loaded.set(true);
 f.replace({...f.session.access(),customTexts:{gm_headline:'Private caption'}});
 const dispose=f.header.showGroup(route,'Owned group');
 assert.equal(f.component.headerTitle,'IQB-Testcenter  - Owned group');
 assert.equal(f.tabTitle,'Configured');
 dispose();assert.equal(f.header.title,'');f.component.ngOnDestroy();
});
test('a configured monitor prefers verified actor text and retires both titles together',()=>{
 const f=fixture();monitorRoute(f);
 f.settings.set({appTitle:'Owned',customTexts:{gm_headline:'Global caption'}});
 const route=f.route.firstChild.snapshot;
 f.header.captureInitialRoute(route);
 f.replace({...f.session.access(),customTexts:{gm_headline:'Private caption'}});
 const disposed=f.header.showGroup(route,'Owned group');
 assert.equal(f.component.headerTitle,'Owned Private caption - Owned group');
 assert.equal(f.tabTitle,'Owned | Private caption');
 f.replace(access('replacement'));
 assert.equal(f.tabTitle,'Owned');
 const replacement=f.header.showGroup({},'New group');
 disposed();
 assert.equal(f.component.headerTitle,'Owned Global caption - New group');
 assert.equal(f.tabTitle,'Owned | Global caption');
 replacement();f.component.ngOnDestroy();
});
