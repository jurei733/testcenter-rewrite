import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import ts from 'typescript';
import {MAX_DELETED_RESULT_GROUPS, MAX_SELECTED_RESULT_GROUPS} from '@testcenter-rewrite-app/contracts/original-group-results';
function load(name,bindings={}){
 const source=ts.createSourceFile(name,readFileSync(new URL('../apps/web/src/app/'+name,import.meta.url),'utf8'),ts.ScriptTarget.Latest,true);
 const text=source.statements.filter(s=>!ts.isImportDeclaration(s)).map(s=>s.getText(source)).join('\n'),exports={};
 new Function('exports',...Object.keys(bindings),ts.transpileModule(text,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(exports,...Object.values(bindings));return exports;
}
const {originalAdministrationId}=load('original-administration-wire.ts');
const {readOriginalGroupResultRows}=load('original-group-result-rows.ts');
const {OriginalWorkspaceResultsController:Controller}=load('original-workspace-results-controller.ts',{originalAdministrationId,readOriginalGroupResultRows,MAX_DELETED_RESULT_GROUPS,MAX_SELECTED_RESULT_GROUPS});
const {createOriginalWorkspaceResultsTransport}=load('original-workspace-results-http.ts');
const source=JSON.parse(readFileSync(new URL('../test-fixtures/original-testcenter/source-workspace-results/native-test-administration-http/observations.json',import.meta.url)));
const sessions=source.rows.find(row=>row.label==='exact-group-and-numeric-test-order').value;
const row=(name='A')=>({groupName:name,groupLabel:'Gruppe '+name,bookletsStarted:3,numUnitsMin:0,numUnitsMax:2,numUnitsTotal:3,numUnitsAvg:1,lastChange:1793520000});
test('group result snapshots reject an unrenderable date',()=>{
 const valid=row();assert.deepEqual(readOriginalGroupResultRows([valid]),[valid]);
 assert.throws(()=>readOriginalGroupResultRows([{...valid,lastChange:1e20}]),/Ungültige Ergebnisgruppe/);
});
const held=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return {promise,resolve,reject};};
const resultView=(items,includesCanonical=false)=>({items,includesCanonical});
function fixture(handler,view='results',role='RW'){
 let scope={token:'owned-session',tenantKey:'tenant/a',workspaceKey:'same Ω',view};const calls=[];
 const c=new Controller(async(method,path,body,token,signal,csv)=>{
  const call={method,path,body,token,signal,csv};calls.push(call);
  if(path.endsWith('/original-administration'))return {workspaceId:'9007199254740993',role};
  const result=handler?await handler(call):view==='results'?[row(),row('B')]:sessions;
  return path.endsWith('/results?view=complete')&&Array.isArray(result)?resultView(result):result;
 },()=>scope,()=>{});
 return {c,calls,setScope:value=>scope={...scope,...value}};
}
test('canonical scope bridge preserves exact native int64 and never maps labels or UUIDs',async()=>{
 const f=fixture();await f.c.connect();assert.equal(f.calls[0].path,'/api/v1/tenants/tenant%2Fa/workspaces/same%20%CE%A9/original-administration');
 assert.equal(f.calls[1].path,'/workspace/9007199254740993/results?view=complete');assert.equal(f.c.rows.length,2);assert.equal(f.c.selectedCount,0);
 assert.equal(f.c.rows[0].lastChange,1793520000);assert.equal(f.c.canWrite,true);
});
test('actual Source116 grouped tests preserve all four deletion identity fields and order',async()=>{
 const f=fixture(undefined,'tests');await f.c.connect();assert.deepEqual(f.c.groups.map(g=>g.name),Object.keys(sessions));
 for(const g of f.c.groups)assert.deepEqual(g.rows.map(({checked,...r})=>r),sessions[g.name]);
 const g=f.c.groups[0];f.c.checkAll(true,g.name);assert.equal(f.c.all(g.name),true);assert.equal(f.c.some(f.c.groups[1].name),false);
 const expected=g.rows.map(({loginName,code,nameSuffix,bookletName})=>({loginName,code,nameSuffix,bookletName}));
 const deletion=f.c.captureDeletion();assert.equal(deletion.count,expected.length);assert.equal(await deletion.confirm(),'deleted');
 const request=f.calls.find(c=>c.method==='DELETE');assert.equal(request.path,'/workspace/9007199254740993/responses/detailed');assert.deepEqual(request.body,{personSessions:expected});
 assert.equal(await deletion.confirm(),'stale','One dialog cannot issue the acknowledged deletion twice.');
});
for(const [type,enhanced]of [['response',false],['log',false],['review',false],['review',true]])test(type+' '+enhanced+' keeps exact selected native CSV bytes',async()=>{
 const bytes=Buffer.from('\ufeffA;B\r\n"Ω";"x;\ny"\r\n');
 const f=fixture(call=>call.csv?new Blob([bytes]):[row(),row('B')]);await f.c.connect();f.c.check(f.c.rows[1],true);
 const result=await f.c.download(type,enhanced);assert.ok(result.current());assert.deepEqual(Buffer.from(await result.blob.arrayBuffer()),bytes);
 const call=f.calls.at(-1),url=new URL(call.path,'http://owned');assert.equal(url.searchParams.get('dataIds'),'B');assert.equal(url.searchParams.get('useNewVersion'),String(enhanced));
 assert.equal(f.c.selectedCount,0);assert.equal(f.c.busy,false);
});
for(const change of ['token','workspaceKey','tenantKey','view','destroy'])test('held report cannot escape after '+change,async()=>{
 const gate=held(),f=fixture(call=>call.csv?gate.promise:[row()]);await f.c.connect();f.c.check(f.c.rows[0],true);
 const work=f.c.download('response');if(change==='destroy')f.c.destroy();else f.setScope({[change]:'other'});
 gate.resolve(new Blob(['private']));assert.equal(await work,null);
});
for(const change of ['token','workspaceKey','tenantKey','view','selection','destroy'])test('captured destructive selection is inert after '+change,async()=>{
 const f=fixture();await f.c.connect();f.c.check(f.c.rows[0],true);const action=f.c.captureDeletion();
 if(change==='destroy')f.c.destroy();else if(change==='selection')f.c.check(f.c.rows[1],true);else f.setScope({[change]:'other'});
 assert.equal(action.current(),false);assert.equal(await action.confirm(),'stale');assert.equal(f.calls.some(c=>c.method==='DELETE'),false);
});
test('late previous scope list cannot replace a new native view',async()=>{
 const gate=held();let first=true;const f=fixture(call=>{if(first){first=false;return gate.promise;}return [row('new')];});
 const old=f.c.connect();await new Promise(done=>setImmediate(done));f.setScope({workspaceKey:'next'});await f.c.connect();gate.resolve([row('old')]);await old;
 assert.deepEqual(f.c.rows.map(r=>r.groupName),['new']);assert.equal(f.calls[1].signal.aborted,true);
});
test('read-only permits selected CSV but never captures a deletion; empty selection never widens',async()=>{
 const f=fixture(undefined,'results','RO');await f.c.connect();assert.equal(f.c.captureDeletion(),null);assert.equal(await f.c.download('log'),null);
 f.c.checkAll(true);assert.equal(f.c.canWrite,false);assert.equal(f.c.captureDeletion(),null);
 assert.equal(f.calls.some(c=>c.method==='DELETE'||c.csv),false);
});
test('a failed refresh after acknowledged deletion preserves success and cannot repeat the write',async()=>{
 let deleted=false;const f=fixture(call=>{if(call.method==='DELETE'){deleted=true;return;}if(deleted)throw Error('owned list offline');return [row()];});
 await f.c.connect();f.c.checkAll(true);const action=f.c.captureDeletion();assert.equal(await action.confirm(),'deleted');
 assert.equal(f.c.notice,'Löschen erfolgreich.');assert.match(f.c.problem,/wurden gelöscht/);assert.equal(f.c.selectedCount,0);assert.equal(f.c.canWrite,false);
 assert.equal(await action.confirm(),'stale');assert.equal(f.calls.filter(c=>c.method==='DELETE').length,1);
});
test('failed deletion retains the selected rows for a fresh reviewed retry',async()=>{
 const f=fixture(call=>{if(call.method==='DELETE')throw Error('owned denied');return [row()];});await f.c.connect();f.c.checkAll(true);
 assert.equal(await f.c.captureDeletion().confirm(),'failed');assert.equal(f.c.selectedCount,1);assert.equal(f.c.problem,'owned denied');assert.ok(f.c.captureDeletion());
});
test('a refused Test deletion keeps selection and leaves the list error clear',async()=>{
 const f=fixture(call=>{if(call.method==='DELETE')throw Error('owned denial');return sessions;},'tests');
 await f.c.connect();
 f.c.check(f.c.groups[0].rows[0],true);
 const action=f.c.captureDeletion();
 assert.equal(await action.confirm(),'failed');
 assert.equal(f.c.problem,'');
 assert.equal(f.c.selectedCount,1);
 assert.equal(await action.confirm(),'stale');
 assert.ok(f.c.captureDeletion());
});
test('a late Test deletion failure cannot announce itself in a newly opened view',async()=>{
 const pending=held();
 const f=fixture(call=>call.method==='DELETE'?pending.promise:sessions,'tests');
 await f.c.connect();
 f.c.check(f.c.groups[0].rows[0],true);
 const former=f.c.captureDeletion().confirm();
 f.setScope({workspaceKey:'another'});
 await f.c.connect();
 pending.reject(Error('owned retired request'));
 assert.equal(await former,'stale');
 assert.equal(f.c.problem,'');
 assert.equal(f.c.selectedCount,0);
});
for(const reloadFails of [false,true])test('Test deletion keeps the disabled panels mounted until refresh '+(reloadFails?'fails':'completes'),async()=>{
 const pending=held(),refreshStarted=held();let acknowledged=false;
 const f=fixture(call=>{
  if(call.method==='DELETE'){acknowledged=true;return;}
  if(!acknowledged)return sessions;
  refreshStarted.resolve();return pending.promise;
 },'tests');
 await f.c.connect();
 f.c.check(f.c.groups[0].rows[0],true);
 const group=f.c.groups[0];
 const result=f.c.captureDeletion().confirm();
 await refreshStarted.promise;
 assert.equal(f.c.busy,true);
 assert.equal(f.c.groups[0],group);
 assert.equal(f.c.loaded,true);
 assert.equal(f.c.captureDeletion(),null);
 if(reloadFails)pending.reject(Error('owned refresh failure'));
 else pending.resolve([]);
 assert.equal(await result,'deleted');
 assert.deepEqual(f.c.groups,[]);
 assert.equal(f.c.selectedCount,0);
 assert.equal(f.c.loaded,!reloadFails);
 assert.equal(f.c.notice,'1 Test-Session(s) erfolgreich gelöscht');
 assert.equal(f.c.problem,reloadFails?'Die Daten wurden gelöscht. Die Liste konnte nicht neu geladen werden.':'');
});
test('prototype-looking and contiguous numeric PHP group keys remain data',async()=>{
 const example=Object.values(sessions)[0][0];
 for(const data of [JSON.parse('{"__proto__":[],"constructor":[]}'),[[{...example,groupName:'0'}]]]){
  if(Object.hasOwn(data,'__proto__'))data.__proto__.push({...example,groupName:'__proto__'});
  const f=fixture(()=>data,'tests');await f.c.connect();assert.equal(f.c.problem,'');assert.equal(f.c.groups.length,1);
  f.c.checkAll(true,f.c.groups[0].name);assert.equal(f.c.selectedCount,1);
 }
});
for(const context of [{workspaceId:9007199254740992,role:'RW'},{workspaceId:'9223372036854775808',role:'RW'},{workspaceId:'1',role:'OTHER'}])test('invalid native context fails closed '+JSON.stringify(context),async()=>{
 let calls=0;const c=new Controller(async()=>{calls++;return context;},()=>({token:'owned',tenantKey:'t',workspaceKey:'w',view:'results'}),()=>{});
 await c.connect();assert.equal(calls,1);assert.equal(c.canWrite,false);assert.ok(c.problem);
});
test('native transport uses owned AuthToken, no-store, omitted credentials, CSV bytes and abort signal',async()=>{
 let captured;const bytes=Buffer.from([0xef,0xbb,0xbf,0x41,0x3b,0x0a]);
 const transport=createOriginalWorkspaceResultsTransport(async(path,init)=>{captured={path,init};return new Response(bytes,{headers:{'content-type':'text/csv'}});});
 const abort=new AbortController(),blob=await transport('GET','/workspace/9007199254740993/report/log?dataIds=A',undefined,'owned',abort.signal,true);
 assert.deepEqual(Buffer.from(await blob.arrayBuffer()),bytes);assert.equal(captured.init.headers.AuthToken,'owned');assert.equal(captured.init.headers.Accept,'text/csv');
 assert.equal(captured.init.credentials,'omit');assert.equal(captured.init.cache,'no-store');assert.equal(captured.init.redirect,'error');
 await assert.rejects(transport('DELETE','/workspace/1/results',{},'owned',abort.signal));abort.abort();await assert.rejects(transport('GET','/workspace/1/results',undefined,'owned',abort.signal));
});
test('Source immediate CSV selection clearing preserves a new selection across an older reply',async()=>{
 const gate=held(),f=fixture(call=>call.csv?gate.promise:[row(),row('B')]);await f.c.connect();f.c.check(f.c.rows[0],true);
 const work=f.c.download('response');assert.equal(f.c.selectedCount,0);assert.equal(f.c.busy,false);
 f.c.check(f.c.rows[1],true);assert.deepEqual(f.c.selectedGroups.map(r=>r.groupName),['B']);
 gate.resolve(new Blob(['owned A']));assert.ok((await work).current());assert.deepEqual(f.c.selectedGroups.map(r=>r.groupName),['B']);
});
test('native Results reports and deletion keep the order of group selection',async()=>{
 const f=fixture(call=>call.csv?new Blob(['owned data']):[row(),row('B'),row('C')]);
 await f.c.connect();
 const [alpha,beta,gamma]=f.c.rows;
 f.c.check(beta,true);
 f.c.checkAll(true);
 assert.deepEqual(f.c.selectedGroups,[beta,alpha,gamma]);
 f.c.check(beta,false);
 f.c.check(beta,true);
 assert.deepEqual(f.c.captureDeletion().groups,['A','C','B']);
 assert.ok(await f.c.download('review',true));
 const query=new URL(f.calls.at(-1).path,'http://owned').searchParams;
 assert.equal(query.get('dataIds'),'A,C,B');
 assert.equal(query.get('useNewVersion'),'true');
 assert.ok(f.c.rows.every(row=>!row.checked));
 assert.deepEqual(f.c.selectedGroups,[]);
});
test('native reports preserve literal commas and long group selections in a bounded JSON request',async()=>{
 const names=['Küste','Land','Küste,Land','A + Ω'];
 const downloads=[];
 const http=createOriginalWorkspaceResultsTransport(async(path,options)=>{
  downloads.push({path,options});
  return new Response('Prüfdaten',{status:200,headers:{'Content-Type':'text/csv'}});
 });
 const groups=Array.from({length:96},(_,i)=>'Verbund-'+'北'.repeat(22)+'-'+i);
 for(const [items,selected]of [[names,[2]],[names,[3,2]],[groups,groups.map((_,i)=>i).slice(1)]]){
  const f=fixture(call=>call.csv?http(call.method,call.path,call.body,call.token,call.signal,true):items.map(id=>row(id)),'results','RO');
  await f.c.connect();
  for(const [type,enhanced]of [['response',false],['log',false],['review',false],['review',true]]){
   for(const i of selected)f.c.check(f.c.rows[i],true);
   const chosen=selected.map(i=>f.c.rows[i].groupName);
   const file=await f.c.download(type,enhanced);
   assert.equal(await file?.blob.text(),'Prüfdaten');
   assert.equal(file.canonical,false);
   const {path,options}=downloads.at(-1);
   assert.equal(path,'/workspace/9007199254740993/report/'+type);
   assert.equal(options.method,'POST');
   assert.equal(options.headers.AuthToken,'owned-session');
   assert.equal(options.headers.Authorization,undefined);
   assert.equal(options.headers.Accept,'text/csv');
   assert.equal(options.headers['Content-Type'],'application/json');
   assert.deepEqual(JSON.parse(options.body),{groupKeys:chosen,useNewVersion:enhanced});
   assert.equal(f.c.selectedCount,0);
  }
 }
 assert.equal(downloads.length,12);
});
test('native report selections with commas still discard a late download on a workspace switch',async()=>{
 const pending=held(),f=fixture(call=>call.csv?pending.promise:[row('Küste,Land')]);
 await f.c.connect();
 f.c.checkAll(true);
 const download=f.c.download('response');
 assert.equal(f.calls.at(-1).method,'POST');
 f.setScope({workspaceKey:'other'});
 pending.resolve(new Blob(['old']));
 assert.equal(await download,null);
});
test('combined Results keep one selection and export only exact selected group keys',async()=>{
 const f=fixture(call=>call.csv?new Blob(['owned data']):resultView([row('A, Test'),row('B'),row('Control')],true));
 await f.c.connect();
 assert.equal(await f.c.download('archive'),null);
 f.c.check(f.c.rows[0],true);f.c.check(f.c.rows[1],true);
 assert.equal(f.c.captureDeletion()?.workspaceKey,'same Ω');
 for(const [type,file] of [['response','responses.csv'],['log','logs.csv'],['review','reviews.csv'],['archive','original-results.zip']]){
  const download=await f.c.download(type);
  assert.equal(download.blob.size,10);
  const url=new URL(f.calls.at(-1).path,'http://owned');
  assert.equal(url.pathname,'/api/v1/tenants/tenant%2Fa/workspaces/same%20%CE%A9/exports/'+file);
  assert.equal(f.calls.at(-1).method,'POST');
  assert.equal(url.search,'');
  assert.deepEqual(f.calls.at(-1).body,{groupKeys:['A, Test','B']});
  assert.equal(f.c.selectedCount,2);
 }
 f.c.checkAll(false);
 assert.equal(await f.c.download('response'),null);
 assert.equal(f.calls.filter(call=>call.csv).length,4);
});
test('combined deletion requires the typed workspace key and sends a single native-bound aggregate',async()=>{
 let deleted=false;
 const f=fixture(call=>{
  if(call.method==='DELETE'){
   deleted=true;
   return {deletion:{tenantKey:'tenant/a',workspaceKey:'same Ω',groupKeys:['A','B'],deletedTestRunCount:2}};
  }
  return resultView(deleted?[row('Control')]:[row('A'),row('B'),row('Control')],true);
 });
 await f.c.connect();f.c.check(f.c.rows[1],true);f.c.check(f.c.rows[0],true);
 const captured=f.c.captureDeletion();
 assert.equal(captured.workspaceKey,'same Ω');assert.deepEqual(captured.groups,['B','A']);
 assert.equal(await captured.confirm('same Ω '),'stale');
 assert.ok(!f.calls.some(call=>call.method==='DELETE'));
 assert.equal(await captured.confirm('same Ω'),'deleted');
 assert.equal(await captured.confirm('same Ω'),'stale');
 const deletion=f.calls.filter(call=>call.method==='DELETE');
 assert.equal(deletion.length,1);
 assert.equal(deletion[0].path,'/api/v1/tenants/tenant%2Fa/workspaces/same%20%CE%A9/results/groups');
 assert.deepEqual(deletion[0].body,{groupKeys:['B','A'],confirmation:'same Ω',originalWorkspaceId:'9007199254740993'});
 assert.match(f.c.notice,/2 Testläufe.*Teilnehmenden-Zugänge bleiben bestehen/u);
 assert.deepEqual(f.c.rows.map(row=>row.groupName),['Control']);
});
test('combined deletion refuses a changed selection, RO, oversized batches or non-exact IDs',async()=>{
 const rows=[...Array.from({length:MAX_DELETED_RESULT_GROUPS+1},(_,i)=>row('group-'+i)),row(' group-0 ')];
 const f=fixture(()=>resultView(rows,true));await f.c.connect();
 f.c.check(f.c.rows[0],true);const stale=f.c.captureDeletion();
 f.c.check(f.c.rows[1],true);assert.equal(await stale.confirm('same Ω'),'stale');
 f.c.checkAll(true);assert.equal(f.c.captureDeletion(),null);assert.match(f.c.deletionProblem,/höchstens 100/);
 f.c.checkAll(false);f.c.check(f.c.rows.at(-1),true);assert.equal(f.c.captureDeletion(),null);
 for(const row of f.c.rows.slice(0,MAX_DELETED_RESULT_GROUPS)) f.c.check(row,true);
 f.c.check(f.c.rows.at(-1),false);assert.equal(f.c.captureDeletion()?.count,100);
 assert.ok(!f.calls.some(call=>call.method==='DELETE'));
 const readOnly=fixture(()=>resultView([row('A')],true),'results','RO');
 await readOnly.c.connect();readOnly.c.checkAll(true);assert.equal(readOnly.c.captureDeletion(),null);
});
test('combined DELETE transport accepts only the exact path and reads the JSON acknowledgement',async()=>{
 const request=[];
 const transport=createOriginalWorkspaceResultsTransport(async(path,options)=>{
  request.push({path,options});return Response.json({deletion:{deletedTestRunCount:1}});
 });
 const path='/api/v1/tenants/t/workspaces/w/results/groups';
 const body={groupKeys:['A'],confirmation:'w',originalWorkspaceId:'7'};
 const signal=new AbortController().signal;
 assert.deepEqual(await transport('DELETE',path,body,'owned',signal),{deletion:{deletedTestRunCount:1}});
 assert.equal(request[0].options.headers.Authorization,'Bearer owned');
 assert.equal(request[0].options.headers.AuthToken,undefined);
 assert.equal(request[0].options.body,JSON.stringify(body));
 await assert.rejects(transport('DELETE',path+'/A',body,'owned',signal));
 await assert.rejects(transport('DELETE',path+'?group=A',body,'owned',signal));
 assert.equal(request.length,1);
});
test('combined Results distinguish repeated labels without changing group identities or native labels',async()=>{
 const rows=[{...row('A'),groupLabel:'Gemeinsam'},{...row('B'),groupLabel:'Gemeinsam'},row('C')];
 const combined=fixture(call=>call.csv?new Blob(['owned data']):resultView(rows,true));
 await combined.c.connect();
 assert.deepEqual(combined.c.rows.map(item=>item.displayLabel),['Gemeinsam (A)','Gemeinsam (B)','Gruppe C']);
 combined.c.check(combined.c.rows[1],true);
 assert.ok(await combined.c.download('response'));
 assert.deepEqual(combined.calls.at(-1).body,{groupKeys:['B']});
 const native=fixture(()=>resultView(rows));
 await native.c.connect();
 assert.deepEqual(native.c.rows.map(item=>item.displayLabel),['Gemeinsam','Gemeinsam','Gruppe C']);
});
test('combined ZIP transport explains missing historical Unit state and uses a generic fallback for other conflicts',async()=>{
 const path='/api/v1/tenants/t/workspaces/w/exports/original-results.zip';
 const signal=new AbortController().signal;
 for(const body of [{error:'original_unit_history_unknown'},{error:'other'},'malformed']){
  const transport=createOriginalWorkspaceResultsTransport(async()=>new Response(
   typeof body==='string'?body:JSON.stringify(body),{status:409,headers:{'Content-Type':'application/json'}}));
  const message=typeof body==='object'&&body.error==='original_unit_history_unknown'?
   /historische Aufgabenstände fehlen/:/fehlgeschlagen [(]409[)]/;
  await assert.rejects(transport('POST',path,{groupKeys:['A']},'owned',signal,true),message);
 }
});
test('combined Results send the full selection beyond the old query limit and reject oversized selections',async()=>{
 const f=fixture(call=>call.csv?new Blob(['owned data']):resultView(
  Array.from({length:MAX_SELECTED_RESULT_GROUPS+1},(_,i)=>row('Gruppe'+i)),true));
 await f.c.connect();
 f.c.checkAll(true);
 assert.equal(await f.c.download('response'),null);
 assert.match(f.c.problem,/höchstens/);
 assert.equal(f.calls.filter(call=>call.csv).length,0);
 f.c.checkAll(false);
 for(const item of f.c.rows.slice(0,101))f.c.check(item,true);
 assert.ok(await f.c.download('response'));
 assert.deepEqual(f.calls.at(-1).body,{groupKeys:f.c.rows.slice(0,101).map(item=>item.groupName)});
});
test('combined Results never send a selection that the server would trim to a different group',async()=>{
 const f=fixture(()=>resultView([row(' A'),row('A')],true));
 await f.c.connect();f.c.check(f.c.rows[0],true);
 assert.equal(await f.c.download('response'),null);
 await f.c.openDetails(f.c.rows[0]);
 assert.match(f.c.details.problem,/nicht eindeutig/);
 assert.equal(f.calls.length,2);
});
test('combined answer details use the inspected group and ignore a previously opened group',async()=>{
 const pending=held();
 const answer=(groupKey,response,participantSessionId,testRunId)=>
  ({groupKey,loginKey:'participant',bookletKey:'B1',unitKey:'U1',response,participantSessionId,testRunId});
 const current=[answer('B','current','session-1','run-1'),answer('B','current','session-2','run-2')];
 const f=fixture(call=>call.path.includes('/responses/detailed?')?
  call.path.endsWith('groupKey=A')?pending.promise:{items:current}:resultView([row(),row('B')],true));
 await f.c.connect();f.c.check(f.c.rows[0],true);
 const first=f.c.openDetails(f.c.rows[0]);
 await f.c.openDetails(f.c.rows[1]);
 pending.resolve({items:[answer('A','old','session-old','run-old')]});await first;
 assert.equal(f.c.details.group.groupName,'B');
 assert.deepEqual(f.c.details.items,current.map(({groupKey,...item})=>item));
 assert.deepEqual(f.c.selectedGroups.map(row=>row.groupName),['A']);
});
test('combined answer details reject rows without both identifiers',async()=>{
 const invalid=[{participantSessionId:'session'},{participantSessionId:' ',testRunId:'run'}];
 const f=fixture(call=>call.path.includes('/responses/detailed?')?
  {items:[{groupKey:'A',loginKey:'participant',bookletKey:'B1',unitKey:'U1',response:'current',...invalid.shift()}]}:
  resultView([row()],true));
 await f.c.connect();
 for(let attempt=0;attempt<2;attempt++){
  await f.c.openDetails(f.c.rows[0]);
  assert.equal(f.c.details.items,null);
  assert.match(f.c.details.problem,/Ungültige Antwortdaten/);
 }
});
test('closing details while answers are pending does not reopen them',async()=>{
 const pending=held();
 const f=fixture(call=>call.path.includes('/responses/detailed?')?pending.promise:resultView([row()],true));
 await f.c.connect();
 const opening=f.c.openDetails(f.c.rows[0]);
 assert.equal(f.c.details.items,null);
 f.c.closeDetails();
 pending.resolve({items:[]});
 await opening;
 assert.equal(f.c.details,null);
});
test('combined download transport uses the scoped bearer and preserves archive bytes',async()=>{
 let captured;
 const bytes=Buffer.from([0x50,0x4b,0x03,0x04,0xff]);
 const transport=createOriginalWorkspaceResultsTransport(async(path,init)=>{captured=init;return new Response(bytes);});
 const path='/api/v1/tenants/owned/workspaces/results/exports/original-results.zip';
 const selection={groupKeys:['A']};
 const signal=new AbortController().signal;
 const blob=await transport('POST',path,selection,'owned',signal,true);
 assert.deepEqual(Buffer.from(await blob.arrayBuffer()),bytes);
 assert.deepEqual(captured.headers,{Authorization:'Bearer owned',Accept:'application/zip','Content-Type':'application/json'});
 assert.equal(captured.body,JSON.stringify(selection));
 await assert.rejects(transport('POST',path+'?groupKey=A',selection,'owned',signal,true));
 await assert.rejects(transport('POST',path,undefined,'owned',signal,true));
 await assert.rejects(transport('DELETE',path,{},'owned',signal));
});
test('one Original Test sort applies to every group and survives deletion refresh and workspace changes',async()=>{
 const f=fixture(call=>call.path.endsWith('/results?view=complete')?[row()]:sessions,'tests');await f.c.connect();
 const expected=Object.entries(sessions).map(([name,rows])=>({name,rows:[...rows].sort((a,b)=>b.loginName.localeCompare(a.loginName))}));
 f.c.setTestSort('login','desc');assert.deepEqual(f.c.groups.map(g=>({name:g.name,rows:g.rows.map(({checked,...r})=>r)})),expected);
 const group=f.c.groups[0];f.c.check(group.rows[0],true);const selected=group.rows[0];
 f.c.setTestSort('booklet','asc');assert.equal(f.c.selectedTests[0],selected,'Sorting retains the exact selected row.');
 f.c.setTestSort('login','desc');assert.equal(await f.c.captureDeletion().confirm(),'deleted');
 assert.deepEqual(f.c.groups.map(g=>({name:g.name,rows:g.rows.map(({checked,...r})=>r)})),expected,'Source reapplies the last sort after deletion refresh.');
 f.setScope({workspaceKey:'new'});await f.c.connect();assert.deepEqual(f.c.groups.map(g=>g.rows.map(r=>r.loginName)),expected.map(g=>g.rows.map(r=>r.loginName)));
 f.setScope({view:'results'});await f.c.connect();f.setScope({view:'tests'});await f.c.connect();
 assert.deepEqual(f.c.groups.map(g=>g.rows.map(({checked,...r})=>r)),Object.values(sessions),'Leaving and reopening the Tests tab starts with native order.');
});
test('committed result deletions keep their deadline across navigation and reject stale confirmations',async()=>{
 for(const [path,body,json]of [
  ['/workspace/1/responses',{groups:['A']},false],
  ['/workspace/1/responses/detailed',{personSessions:[{loginName:'A'}]},false],
  ['/api/v1/tenants/t/workspaces/w/results/groups',{groupKeys:['A'],confirmation:'w'},true]
 ]){
  const started=held(),reply=held(),owner=new AbortController();
  const transport=createOriginalWorkspaceResultsTransport(async(url,init)=>{
   assert.equal(url,path);assert.equal(init.method,'DELETE');
   started.resolve(init.signal);return reply.promise;
  });
  const result=transport('DELETE',path,body,'owned',owner.signal);
  const sent=await started.promise;
  owner.abort();
  const payload={deletion:{deletedTestRunCount:1}};
  reply.resolve(json?Response.json(payload):new Response(null,{status:200}));
  assert.deepEqual(await result,json?payload:undefined);
  assert.notEqual(sent,owner.signal);assert.equal(sent.aborted,false);
  let requested=false;
  const fresh=createOriginalWorkspaceResultsTransport(async()=>{requested=true;return Response.json(payload);});
  await assert.rejects(fresh('DELETE',path,body,'owned',owner.signal),{name:'AbortError'});
  assert.equal(requested,false);
 }
});
test('result deletions wait for the end of empty streamed replies on both original routes',async()=>{
 for(const [path,body]of [
  ['/workspace/1/responses',{groups:['A']}],
  ['/workspace/1/responses/detailed',{personSessions:[{loginName:'A'}]}]
 ]){
  const owner=new AbortController();
  let end;
  const reply=new Response(new ReadableStream({start(controller){end=()=>controller.close();}}),{status:200});
  const transport=createOriginalWorkspaceResultsTransport(async()=>reply);
  let settled=false;
  const result=transport('DELETE',path,body,'owned',owner.signal).finally(()=>{settled=true;});
  owner.abort();
  await new Promise(resolve=>setImmediate(resolve));
  const pending=!settled&&reply.bodyUsed;
  end();
  assert.equal(await result,undefined);
  assert.ok(pending,path+' must consume the empty response before settling');
 }
});
test('leaving a result view still aborts pending reads',async()=>{
 const started=held(),reply=held(),owner=new AbortController();
 const transport=createOriginalWorkspaceResultsTransport(async(url,init)=>{
  started.resolve(init.signal);return reply.promise;
 });
 const reading=transport('GET','/workspace/1/results',undefined,'owned',owner.signal);
 const sent=await started.promise;
 owner.abort();assert.equal(sent.aborted,true);
 reply.resolve(Response.json([]));
 await assert.rejects(reading,{name:'AbortError'});
});
test('a submitted result deletion still expires after thirty seconds',async()=>{
 const deadline=new AbortController(),owner=new AbortController();
 const signal={
  any:AbortSignal.any.bind(AbortSignal),
  timeout:ms=>{assert.equal(ms,30000);return deadline.signal;}
 };
 const {createOriginalWorkspaceResultsTransport:make}=load('original-workspace-results-http.ts',{AbortSignal:signal});
 const pending=held();
 const transport=make(async(path,options)=>{
  options.signal.addEventListener('abort',()=>pending.reject(options.signal.reason),{once:true});
  return pending.promise;
 });
 const deletion=transport('DELETE','/workspace/1/responses',{groups:['A']},'owned',owner.signal);
 owner.abort();
 deadline.abort(new DOMException('Timed out','TimeoutError'));
 await assert.rejects(deletion,{name:'TimeoutError'});
});
