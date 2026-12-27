import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import ts from 'typescript';
import {productionApiRoutes,resolveRoutePath} from '@testcenter-rewrite-app/contracts';
const source=ts.createSourceFile('controller.ts',readFileSync(new URL('../apps/web/src/app/original-system-check-reports-controller.ts',import.meta.url),'utf8'),ts.ScriptTarget.Latest,true);
const code=source.statements.filter(node=>!ts.isImportDeclaration(node)).map(node=>node.getText(source)).join('\n'),exports={};
new Function('exports','productionApiRoutes','resolveRoutePath',ts.transpileModule(code,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText)(exports,productionApiRoutes,resolveRoutePath);
const Controller=exports.OriginalSystemCheckReportsController;
const held=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return {promise,resolve,reject};};
const role=(key='a',accessMode='read_write')=>({role:'workspace_admin',tenantId:'tenant-'+key,workspaceId:'workspace-'+key,accessMode});
const scope=(key='a',token='owned-token',roles=[role(key)])=>({token,tenantKey:key,workspaceKey:key,roles});
const overview=(key='a')=>({workspaceOverview:{tenant:{tenantKey:key,tenantId:'tenant-'+key},workspace:{workspaceKey:key,workspaceId:'workspace-'+key,tenantId:'tenant-'+key}}});
const row=(id='CHECK.A')=>({checkId:id,checkLabel:'Owned '+id,reportCount:501,latestReportAt:'2026-10-23T12:00:00Z',
 operatingSystems:[{value:'Linux',count:501}],browsers:[{value:'Chromium',count:501}],
 operatingSystemVersions:[{value:'Linux 6',count:501}],browserVersions:[{value:'Chromium 130',count:501}],overallRatings:[]});
const normal=(call,rows=[row()],key='a')=>call.path.endsWith('/statistics')?{items:rows}:overview(key);
const nativeRow=(id='Exact.Mixed',count=3)=>({id,count,label:'Owned '+id,details:{os:{'Linux 6':count},browser:{'Chromium 130':count}}});
const fixture=(handler=normal,initial=scope(),showOverviewFailure)=>{
 let current=initial;const calls=[];
 const controller=new Controller(async(method,path,body,token)=>{const call={method,path,body,token};calls.push(call);return handler(call);},()=>current,()=>{},showOverviewFailure);
 return {controller,calls,setScope:value=>{current=value;}};
};

test('native overview loads complete statistics rather than a report page and does not select automatically',async()=>{
 const f=fixture();await f.controller.connect();assert.equal(f.controller.rows[0].reportCount,501);
 assert.equal(f.controller.rows[0].operatingSystemVersions[0].value,'Linux 6');assert.equal(f.controller.selected.size,0);
 assert.equal(f.controller.allSelected,false);assert.equal(f.controller.busy,false);assert.equal(f.controller.problem,'');
 assert.ok(f.calls.every(call=>call.method==='GET' && call.token==='owned-token'));
 assert.ok(f.calls.every(call=>!call.path.includes('limit=')));assert.equal(f.calls.length,2);
});
test('a read-only reader captures Source confirmation; authoritative 403 preserves rows and selection for export',async()=>{
 const f=fixture(call=>{if(call.method==='DELETE')throw {statusCode:403,message:'Protected read-only denial.'};return normal(call);},scope('a','owned-token',[role('a','read_only')]));
 await f.controller.connect();f.controller.checkAll();const rows=f.controller.rows;
 const confirmation=f.controller.captureDeletion();assert.ok(confirmation);
 assert.equal(await confirmation.confirm(),false);assert.equal(await confirmation.confirm(),false);
 assert.equal(f.calls.filter(call=>call.method==='DELETE').length,1);
 assert.deepEqual(f.calls.find(call=>call.method==='DELETE').body,{checkIds:['CHECK.A'],confirmation:'a'});
 assert.equal(f.controller.rows,rows);assert.equal(f.controller.selected.size,1);assert.equal(f.controller.busy,false);
 assert.equal(f.controller.problem,'Protected read-only denial.');assert.equal(f.controller.notice,'');assert.equal(f.calls.length,3,'A rejected request must not clear/refetch the unchanged table.');
 const result=await f.controller.download(async()=>new Blob(['owned']));assert.equal(await result.blob.text(),'owned');assert.equal(f.controller.selected.size,0);
});
test('confirming deletion cannot use platform privileges on a numeric link with explicit read-only access',async()=>{
 const roles=[{role:'platform_admin'},role('a','read_only')];
 const f=fixture(normal,{...scope('a','owned-token',roles),nativeRole:'RO'});
 await f.controller.connect();
 f.controller.checkAll();
 const confirmation=f.controller.captureDeletion();
 assert.equal(await confirmation.confirm(),false);
 assert.equal(f.calls.some(call=>call.method==='DELETE'),false);
 assert.equal(f.controller.selected.size,1);
 assert.equal(f.controller.problem,'Der Arbeitsbereich ist schreibgeschützt.');
});
test('cached role metadata cannot replace an authoritative server refusal',async()=>{
 for(const roles of [[role()],[{role:'tenant_admin',tenantId:'tenant-a'}],[{role:'platform_admin'}]]){
  const f=fixture(call=>{if(call.method==='DELETE')throw {statusCode:403,message:'Grant was revoked at the server.'};return normal(call);},scope('a','owned-token',roles));
  await f.controller.connect();f.controller.checkAll();assert.equal(await f.controller.captureDeletion().confirm(),false);
  assert.equal(f.calls.filter(call=>call.method==='DELETE').length,1);assert.equal(f.controller.rows.length,1);
  assert.equal(f.controller.selected.size,1);assert.equal(f.controller.problem,'Grant was revoked at the server.');
 }
});
test('workspace change and replacement login reject late overview/statistics without mixing owners',async()=>{
 for(const replacement of [scope('b'),scope('a','replacement')]){
  const wait=held();let count=0;
  const f=fixture(call=>++count<=2?wait.promise:normal(call,[row('NEW')],replacement.workspaceKey));
  const pending=f.controller.connect();f.setScope(replacement);await f.controller.connect();
  wait.resolve({items:[row('OLD')],...overview()});await pending;
  assert.deepEqual(f.controller.rows.map(row=>row.checkId),['NEW']);assert.equal(f.controller.busy,false);
  assert.equal(f.controller.problem,'');assert.equal(f.controller.selected.size,0);
 }
});
test('a mismatched resolved workspace never exposes report rows or allows a confirmation',async()=>{
 const f=fixture(call=>normal(call,[row('FOREIGN')],'b'));await f.controller.connect();
 assert.deepEqual(f.controller.rows,[]);assert.equal(f.controller.overview,null);assert.equal(f.controller.captureDeletion(),null);assert.ok(f.controller.problem);
});
test('individual/master selection uses current check IDs and an empty selection cannot broaden a download',async()=>{
 const f=fixture(call=>normal(call,[row('A'),row('B')]));await f.controller.connect();
 f.controller.check('FOREIGN',true);assert.equal(f.controller.selected.size,0);
 assert.equal(await f.controller.download(()=>{throw Error('No empty export request permitted.');}),null);
 f.controller.check('A',true);assert.equal(f.controller.allSelected,false);f.controller.checkAll();assert.equal(f.controller.allSelected,true);
 f.controller.checkAll();assert.equal(f.controller.selected.size,0);f.controller.check('B',true);f.controller.check('B',false);
 assert.equal(f.controller.selected.size,0);
});
test('CSV download binds every selected ID with unambiguous repeated query parameters and exact owner token',async()=>{
 const ids=['A & B','unicode Ω/2'];const f=fixture(call=>normal(call,ids.map(row)));await f.controller.connect();f.controller.checkAll();
 const bytes=new Uint8Array([239,187,191,34,195,150,34,13,10]);let seen;
 const result=await f.controller.download(async(path,token)=>{seen={path,token};assert.equal(f.controller.busy,true);f.controller.checkAll();return new Blob([bytes]);});
 assert.deepEqual(new URL('http://owned'+seen.path).searchParams.getAll('checkId'),ids);assert.equal(seen.token,'owned-token');
 assert.equal(new URL('http://owned'+seen.path).searchParams.has('limit'),false);
 assert.deepEqual(new Uint8Array(await result.blob.arrayBuffer()),bytes);assert.equal(result.current(),true);assert.equal(f.controller.selected.size,0);
 f.setScope(scope('b'));assert.equal(result.current(),false,'A returned blob must still be checked before a browser download.');
});
test('a failed download retains its selection for a real retry',async()=>{
 const f=fixture();await f.controller.connect();f.controller.checkAll();
 assert.equal(await f.controller.download(async()=>{throw {message:'Protected download failed.'};}),null);
 assert.equal(f.controller.problem,'Protected download failed.');assert.equal(f.controller.selected.size,1);assert.equal(f.controller.busy,false);
 assert.ok(await f.controller.download(async()=>new Blob(['success'])));assert.equal(f.controller.problem,'');assert.equal(f.controller.selected.size,0);
});
test('logout/destruction/workspace change during held download cannot release private bytes or mutate the new scope',async()=>{
 for(const transition of ['logout','workspace','destroy']){
  const f=fixture();await f.controller.connect();f.controller.checkAll();const wait=held();
  const downloading=f.controller.download(()=>wait.promise);
  if(transition==='destroy')f.controller.destroy();else{f.setScope(transition==='logout'?scope('a',''):scope('b'));if(transition==='logout')await f.controller.connect();}
  wait.resolve(new Blob(['private']));assert.equal(await downloading,null);assert.equal(f.controller.problem,'');
 }
});
test('delete confirmation is immutable and single-use even when selection changes or caller mutates its copy',async()=>{
 let body;const f=fixture(call=>call.method==='DELETE'?(body=call.body,{deletion:{deletedCount:3}}):normal(call,[row('A'),row('B')]));
 await f.controller.connect();f.controller.check('A',true);const deletion=f.controller.captureDeletion();
 deletion.ids.push('FOREIGN');f.controller.check('A',false);f.controller.check('B',true);
 assert.equal(await deletion.confirm(),true);assert.deepEqual(body,{checkIds:['A'],confirmation:'a'});
 assert.equal(await deletion.confirm(),false);assert.equal(f.calls.filter(call=>call.method==='DELETE').length,1);
 assert.equal(f.controller.notice,'3 Berichte erfolgreich gelöscht.');assert.equal(f.controller.selected.size,0);
});
test('old confirmation cannot send a deletion after logout, scope replacement or destruction',async()=>{
 for(const transition of ['logout','workspace','destroy']){
  const f=fixture();await f.controller.connect();f.controller.checkAll();const captured=f.controller.captureDeletion();
  if(transition==='destroy')f.controller.destroy();else f.setScope(transition==='logout'?scope('a',''):scope('b'));
  assert.equal(await captured.confirm(),false);assert.equal(f.calls.filter(call=>call.method==='DELETE').length,0);
 }
});
test('more than 100 selected Checks delete in exact bounded batches and then reload actual statistics',async()=>{
 const ids=Array.from({length:205},(_,i)=>'CHECK.'+i);let deleted=false;
 const f=fixture(call=>{if(call.method==='DELETE'){if(call.body.checkIds.at(-1)===ids.at(-1))deleted=true;return {deletion:{deletedCount:call.body.checkIds.length}};}return normal(call,deleted?[]:ids.map(row));});
 await f.controller.connect();f.controller.checkAll();assert.equal(await f.controller.captureDeletion().confirm(),true);
 const writes=f.calls.filter(call=>call.method==='DELETE');assert.deepEqual(writes.map(call=>call.body.checkIds.length),[100,100,5]);
 assert.deepEqual(writes.flatMap(call=>call.body.checkIds),ids);assert.ok(writes.every(call=>call.body.confirmation==='a' && call.token==='owned-token'));
 assert.deepEqual(f.controller.rows,[]);assert.equal(f.controller.notice,'205 Berichte erfolgreich gelöscht.');
});
test('a later deletion failure stops remaining batches, preserves confirmed successes and refreshes actual server state',async()=>{
 const rows=Array.from({length:205},(_,i)=>row('CHECK.'+i));let writes=0;
 const f=fixture(call=>{if(call.method==='DELETE'){if(++writes===2)throw {message:'Second batch refused.'};return {deletion:{deletedCount:100}};}return normal(call,writes?rows.slice(100):rows);});
 await f.controller.connect();f.controller.checkAll();assert.equal(await f.controller.captureDeletion().confirm(),false);
 assert.equal(writes,2);assert.equal(f.controller.rows.length,105);assert.equal(f.controller.notice,'100 Berichte erfolgreich gelöscht.');
 assert.equal(f.controller.problem,'Second batch refused.');assert.equal(f.controller.busy,false);assert.equal(f.controller.selected.size,0);
});
test('an authoritative permission loss stops later batches, while a late response cannot contaminate another workspace',async()=>{
 for(const transition of ['permission','workspace']){
  const wait=held(),rows=Array.from({length:205},(_,i)=>row('CHECK.'+i));let attempts=0;
  const f=fixture(call=>{
   if(call.method==='DELETE'){if(++attempts===1)return wait.promise;throw {statusCode:403,message:'Protected revoked permission.'};}
   return normal(call,attempts?rows.slice(100):rows);
  });await f.controller.connect();f.controller.checkAll();
  const deleting=f.controller.captureDeletion().confirm();
  f.setScope(transition==='permission'?scope('a','owned-token',[role('a','read_only')]):scope('b'));
  if(transition==='workspace')f.controller.destroy();
  wait.resolve({deletion:{deletedCount:100}});assert.equal(await deleting,false);
  assert.equal(attempts,transition==='permission'?2:1);
  if(transition==='workspace'){assert.equal(f.controller.notice,'');assert.deepEqual(f.controller.rows,[]);}
  else{assert.equal(f.controller.notice,'100 Berichte erfolgreich gelöscht.');assert.equal(f.controller.problem,'Protected revoked permission.');assert.equal(f.controller.rows.length,105);assert.equal(f.controller.selected.size,0);}
 }
});
test('failed refresh after an accepted deletion cannot retain stale counts or a destructive selection',async()=>{
 let deleted=false;
 const f=fixture(call=>{
  if(call.method==='DELETE'){deleted=true;return {deletion:{deletedCount:501}};}
  if(deleted)throw {message:'Protected statistics refresh failed.'};return normal(call);
 });
 await f.controller.connect();f.controller.checkAll();assert.equal(await f.controller.captureDeletion().confirm(),true);
 assert.deepEqual(f.controller.rows,[]);assert.equal(f.controller.selected.size,0);assert.equal(f.controller.captureDeletion(),null);
 assert.equal(f.controller.notice,'501 Berichte erfolgreich gelöscht.');assert.equal(f.controller.problem,'Protected statistics refresh failed.');
 assert.equal(f.controller.busy,false);
});
test('an accepted zero-count batch still refreshes concurrent deletion results after a later refusal',async()=>{
 const rows=Array.from({length:205},(_,i)=>row('CHECK.'+i));let attempts=0;
 const f=fixture(call=>{
  if(call.method==='DELETE'){if(++attempts===1)return {deletion:{deletedCount:0}};throw {statusCode:403,message:'Permission revoked.'};}
  return normal(call,attempts?rows.slice(100):rows);
 });
 await f.controller.connect();f.controller.checkAll();assert.equal(await f.controller.captureDeletion().confirm(),false);
 assert.equal(attempts,2);assert.equal(f.controller.rows.length,105);assert.equal(f.controller.selected.size,0);
 assert.equal(f.controller.notice,'0 Berichte erfolgreich gelöscht.');assert.equal(f.controller.problem,'Permission revoked.');
});
test('numeric report screen uses exact native IDs and presents partial success before refreshing',async()=>{
 const writes=[],messages=[],refresh=held(),number='9007199254740993';
 const f=fixture(call=>{
  if(call.method==='DELETE'){
   writes.push(call);
   return {deleted:['Exact.Mixed','Exact.Mixed'],not_allowed:['Exact.Mixed']};
  }
  if(call.path.endsWith('/sys-check/reports/overview'))return writes.length?refresh.promise:[nativeRow(),nativeRow('EXACT.MIXED')];
  return overview();
 },{...scope(),workspaceNumber:number});
 await f.controller.connect();
 assert.deepEqual(f.controller.rows.map(row=>row.checkId),['Exact.Mixed','EXACT.MIXED']);
 assert.deepEqual(f.controller.rows[0].operatingSystemVersions,[{value:'Linux 6',count:3}]);
 f.controller.check('Exact.Mixed',true);
 const captured=f.controller.captureDeletion(),noticed=held();
 const pending=captured.confirm((message,action)=>{messages.push({message,action});noticed.resolve();});
 await noticed.promise;
 assert.equal(writes.length,1);
 assert.equal(writes[0].path,'/workspace/'+number+'/sys-check/reports');
 assert.deepEqual(writes[0].body,{checkIds:['Exact.Mixed']});
 assert.deepEqual(messages,[{message:'2 Berichte erfolgreich gelöscht.<br>1 Berichte konnten nicht gelöscht werden.',action:'Achtung'}]);
 assert.equal(f.controller.busy,true);
 refresh.resolve([nativeRow('Exact.Mixed',1),nativeRow('EXACT.MIXED')]);
 assert.equal(await pending,true);
 assert.deepEqual(f.controller.rows.map(row=>row.reportCount),[1,3]);
 assert.equal(f.controller.selected.size,0);
});
test('long system-check downloads preserve each selected ID without placing the list in the URL',async()=>{
 const ids=Array.from({length:251},(_,i)=>'CHECK.'+'MEDIENRAUM.'.repeat(9)+i);
 for(const native of [true,false]){
  const f=fixture(call=>native?ids.map(id=>nativeRow(id)):normal(call,ids.map(id=>row(id))),
   native?{...scope(),workspaceNumber:'12',nativeRole:'RO'}:scope());
  await f.controller.connect();
  f.controller.checkAll();f.controller.check(ids[0],false);
  let observed;
  const result=await f.controller.download(async(path,token,body)=>{
   observed={path,token,body};
   return new Blob(['owned']);
  });
  assert.ok(result?.current());
  assert.equal(observed.path,native?'/workspace/12/report/sys-check':'/api/v1/tenants/a/workspaces/a/exports/system-check-reports.csv');
  assert.equal(observed.token,'owned-token');
  assert.deepEqual(observed.body,{checkIds:ids.slice(1)});
  assert.equal(f.controller.selected.size,0);
 }
});
test('numeric report requests keep exact CSV selection and do not publish a late receipt after changing numeric workspaces',async()=>{
 const deletion=held(),number='10',ids=['CHECK.A,second','check.a'];
 const f=fixture(call=>call.method==='DELETE'?deletion.promise:
   call.path.endsWith('/sys-check/reports/overview')?ids.map(id=>nativeRow(id)):overview(),
 {...scope(),workspaceNumber:number});
 await f.controller.connect();
 f.controller.checkAll();
 await f.controller.download(async(path,token)=>{
  const url=new URL('http://owned'+path);
  assert.equal(url.pathname,'/workspace/10/report/sys-check');
  assert.deepEqual(url.searchParams.getAll('checkId'),ids);
  assert.equal(url.searchParams.has('dataIds'),false);
  assert.equal(token,'owned-token');
  return new Blob(['owned']);
 });
 f.controller.checkAll();
 const pending=f.controller.captureDeletion().confirm(()=>assert.fail('Old workspace must not show a notice.'));
 f.setScope({...scope(),workspaceNumber:'11'});await f.controller.connect();
 deletion.resolve({deleted:ids,not_allowed:[]});
 assert.equal(await pending,false);
 assert.equal(f.controller.notice,'');
 assert.deepEqual(f.controller.rows.map(row=>row.checkId),ids);
 assert.equal(f.calls.some(call=>call.path==='/workspace/11/sys-check/reports/overview'),true);
});
test('numeric report rejection presents one current native failure while retaining the table and selection',async()=>{
 const error={statusCode:403,message:'Read-only workspace.',response:{errorId:'owned-denial'}};
 const f=fixture(call=>{
  if(call.method==='DELETE')throw error;
  return call.path.endsWith('/overview')?[nativeRow()]:overview();
 },{...scope(),nativeRole:'RO',workspaceNumber:'12'});
 await f.controller.connect();f.controller.checkAll();
 const report=f.controller.captureDeletion(),errors=[];
 const failure=(received,path)=>errors.push({received,path,current:report.current()});
 assert.equal(await report.confirm(()=>assert.fail('A rejection cannot announce a deletion.'),failure),false);
 assert.equal(await report.confirm(undefined,failure),false);
 assert.deepEqual(errors,[{received:error,path:'/workspace/12/sys-check/reports',current:true}]);
 assert.deepEqual([...f.controller.selected],['Exact.Mixed']);
 assert.equal(f.controller.rows[0].reportCount,3);
 assert.equal(f.controller.problem,'');
 assert.equal(f.controller.busy,false);
});
test('retired native report failures cannot present an error for a new token or workspace',async()=>{
 for(const next of [{...scope('a','owned-new-token'),workspaceNumber:'12'},{...scope(),workspaceNumber:'21'}]){
  const request=held();
  const f=fixture(call=>call.method==='DELETE'?request.promise:
    call.path.endsWith('/overview')?[nativeRow()]:overview(),{...scope(),workspaceNumber:'12'});
  await f.controller.connect();f.controller.checkAll();
  const report=f.controller.captureDeletion();
  const result=report.confirm(undefined,()=>assert.fail('A retired workspace cannot present a failure.'));
  f.setScope(next);await f.controller.connect();
  request.reject({statusCode:403,message:'Old request.'});
  assert.equal(await result,false);
  assert.equal(report.current(),false);
  assert.equal(f.controller.problem,'');
  assert.equal(f.controller.rows[0].reportCount,3);
 }
});
test('a numeric download clears its submitted selection and reports only a current failure',async()=>{
 const reply=held(),error={statusCode:403,message:'Invalid admin token.'};
 const f=fixture(call=>call.path.endsWith('/overview')?[nativeRow('A'),nativeRow('B')]:overview(),
   {...scope(),workspaceNumber:'12'});
 await f.controller.connect();f.controller.check('A',true);
 const shown=[];
 const pending=f.controller.download(async(path,token)=>{
  assert.equal(path,'/workspace/12/report/sys-check?dataIds=A&useNewVersion=false');
  assert.equal(token,'owned-token');
  return reply.promise;
 },(problem,path,current)=>shown.push({problem,path,current:current()}));
 assert.equal(f.controller.selected.size,0);
 assert.equal(f.controller.busy,false);
 f.controller.check('B',true);
 reply.reject(error);
 assert.equal(await pending,null);
 assert.deepEqual(shown,[{problem:error,path:'/workspace/12/report/sys-check?dataIds=A&useNewVersion=false',current:true}]);
 assert.deepEqual([...f.controller.selected],['B']);
 assert.equal(f.controller.problem,'');
});
test('retired numeric download responses release neither a file nor an error',async()=>{
 for(const failed of [false,true]){
  const reply=held();
  const f=fixture(call=>call.path.endsWith('/overview')?[nativeRow('A')]:overview(),
   {...scope(),workspaceNumber:'12'});
  await f.controller.connect();f.controller.checkAll();
  const pending=f.controller.download(()=>reply.promise,()=>assert.fail('A retired export cannot open its error dialog.'));
  f.setScope({...scope(),workspaceNumber:'21'});await f.controller.connect();
  f.controller.checkAll();
  if(failed)reply.reject({statusCode:403,message:'Old request.'});
  else reply.resolve(new Blob(['old private report']));
  assert.equal(await pending,null);
  assert.deepEqual([...f.controller.selected],['A']);
  assert.equal(f.controller.problem,'');
 }
});
test('a numeric export denied after revocation clears its overview and retires pending downloads',async()=>{
 const f=fixture(()=>[nativeRow('A'),nativeRow('B')],{...scope(),workspaceNumber:'12'});
 await f.controller.connect();
 const denied=held(),pending=held(),failure={statusCode:404,message:'Workspace `12` not found.'};
 let dialogs=0,recoveryIsCurrent;
 f.controller.check('A',true);
 const first=f.controller.download(()=>denied.promise,(error,path,current)=>{
  assert.equal(error,failure);
  assert.equal(path,'/workspace/12/report/sys-check?dataIds=A&useNewVersion=false');
  assert.deepEqual(f.controller.rows,[]);
  assert.equal(f.controller.selected.size,0);
  recoveryIsCurrent=current;
  dialogs++;
 });
 f.controller.check('B',true);
 const second=f.controller.download(()=>pending.promise);
 f.controller.check('A',true);
 denied.reject(failure);
 assert.equal(await first,null);
 assert.equal(dialogs,1);
 assert.equal(recoveryIsCurrent(),true);
 assert.equal(f.controller.captureDeletion(),null);
 assert.equal(await f.controller.download(()=>assert.fail('No export may use the discarded selection.')),null);
 pending.resolve(new Blob(['late report']));
 assert.equal(await second,null);
 await f.controller.connect();
 assert.equal(recoveryIsCurrent(),false);
 assert.deepEqual(f.controller.rows.map(row=>row.checkId),['A','B']);
 f.controller.check('A',true);
 assert.equal(await (await f.controller.download(async()=>new Blob(['restored report']))).blob.text(),'restored report');
});
test('an earlier numeric overview cannot restore rows after a denied export',async()=>{
 const denied=held(),overviewStarted=held(),pendingOverview=held();
 let reads=0;
 const f=fixture(call=>{
  if(call.method==='DELETE')return {deleted:['A'],not_allowed:[]};
  if(++reads===1)return [nativeRow('A'),nativeRow('B')];
  if(reads===2){overviewStarted.resolve();return pendingOverview.promise;}
  return [nativeRow('Restored')];
 },{...scope(),workspaceNumber:'12'});
 await f.controller.connect();
 f.controller.check('A',true);
 const exporting=f.controller.download(()=>denied.promise);
 f.controller.check('B',true);
 const confirmation=f.controller.captureDeletion();
 const deleting=confirmation.confirm();
 await overviewStarted.promise;

 denied.reject({statusCode:404,message:'Workspace `12` not found.'});
 assert.equal(await exporting,null);
 assert.equal(confirmation.current(),false);
 assert.equal(f.controller.busy,false);
 assert.equal(f.controller.notice,'');
 pendingOverview.resolve([nativeRow('B')]);
 assert.equal(await deleting,false);
 assert.deepEqual(f.controller.rows,[]);

 await f.controller.refresh();
 assert.deepEqual(f.controller.rows.map(row=>row.checkId),['Restored']);
});
test('a single numeric workspace overview owns its replacement rows and its failure',async()=>{
 const replacement=held(),failure={statusCode:403,message:'Anmeldung ungültig.'},shown=[];
 let calls=0;
 const f=fixture(()=>calls++?replacement.promise:[nativeRow('A')],{...scope(),workspaceNumber:'12'},
   (error,path,current)=>shown.push({error,path,current:current()}));
 await f.controller.connect();f.controller.checkAll();
 assert.equal(f.calls.length,1);
 assert.deepEqual([...f.controller.selected],['A']);
 const pending=f.controller.refresh();
 assert.equal(f.controller.busy,true);
 assert.deepEqual(f.controller.rows,[]);
 assert.equal(f.controller.selected.size,0);
 assert.equal(f.controller.captureDeletion(),null);
 replacement.reject(failure);await pending;
 assert.equal(f.controller.busy,false);
 assert.deepEqual(f.controller.rows,[]);
 assert.equal(f.controller.problem,'');
 assert.deepEqual(shown,[{error:failure,path:'/workspace/12/sys-check/reports/overview',current:true}]);
 assert.ok(f.calls.every(call=>call.path==='/workspace/12/sys-check/reports/overview'&&call.token==='owned-token'));
});
test('retired numeric overview responses cannot show rows or failures for the next scope',async()=>{
 for(const fails of [false,true]){
  const reply=held();
  const f=fixture(call=>call.path.includes('/12/')?reply.promise:[nativeRow('NEW')],{...scope(),workspaceNumber:'12'},
    ()=>assert.fail('A retired overview cannot show a failure.'));
  const previous=f.controller.connect();
  f.setScope({...scope(),workspaceNumber:'21'});await f.controller.connect();
  if(fails)reply.reject({statusCode:403,message:'Old request.'});
  else reply.resolve([nativeRow('OLD')]);
  await previous;
  assert.deepEqual(f.controller.rows.map(row=>row.checkId),['NEW']);
  assert.equal(f.controller.problem,'');
 }
});
