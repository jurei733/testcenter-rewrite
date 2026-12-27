import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import ts from 'typescript';
import {productionApiRoutes,resolveRoutePath} from '@testcenter-rewrite-app/contracts';
import {workspaceFileTypes} from '@testcenter-rewrite-app/domain';
const source=ts.createSourceFile('controller.ts',readFileSync(new URL('../apps/web/src/app/original-workspace-files-controller.ts',import.meta.url),'utf8'),ts.ScriptTarget.Latest,true);
const code=source.statements.filter(node=>!ts.isImportDeclaration(node)).map(node=>node.getText(source)).join('\n'),exports={};
new Function('exports','productionApiRoutes','resolveRoutePath','workspaceFileTypes',ts.transpileModule(code,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText)(exports,productionApiRoutes,resolveRoutePath,workspaceFileTypes);
const Controller=exports.OriginalWorkspaceFilesController;
const pending=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return {promise,resolve,reject};};
const file=(id='UNIT',name='Unit/owned.xml',type='Unit',dependencies=[])=>({sourcePackageId:id,fileName:name,fileType:type,
 status:'accepted',uploadedAt:'2026-10-22T13:00:00Z',fileSizeBytes:12,totalSizeBytes:12,
 metadata:{identifier:id,label:id,description:'',participantCount:null,veronaVersion:null,moduleVersion:null},dependencies,unresolvedReferences:[]});
const overview=(key='a')=>({workspaceOverview:{tenant:{tenantId:'tenant-'+key,tenantKey:key},workspace:{tenantId:'tenant-'+key,workspaceId:'workspace-'+key,workspaceKey:key,displayName:'Owned '+key}}});
const role=(key='a',accessMode='read_write')=>({role:'workspace_admin',tenantId:'tenant-'+key,workspaceId:'workspace-'+key,accessMode});
const scope=(key='a',token='owned-token',roles=[role(key)])=>({tenantKey:key,workspaceKey:key,token,roles});
const emptyReport=()=>({requestedCount:0,deleted:[],didNotExist:[],notAllowed:[],wasUsed:[],errors:[]});
const fixture=(handler,initial=scope(),uploadSettled=()=>{},preferences)=>{
 let current=initial;const calls=[],changes=[];
 const controller=new Controller(async(method,path,body,token,upload)=>{
  const call={method,path,body,token,...upload?{upload}:{}};
  calls.push(call);return handler(call);
 },()=>current,()=>changes.push(true),uploadSettled,preferences);
 return {controller,calls,changes,setScope:value=>{current=value;}};
};
const normal=(call,rows=[file()])=>call.path.endsWith('/files')?{items:rows,totalCount:rows.length,dependencySizesCalculated:true}:overview();
test('the IQB file view keeps every type panel and ignores a remembered Rewrite filter',async()=>{
 const actor={...scope(),workspaceNumber:'17',nativeRole:'RW',adminUserId:'actor-a'};
 const items=[file(),file('RESOURCE','Resource/owned.txt','Resource')];
 const {controller}=fixture(call=>normal(call,items),actor,undefined,null);
 await controller.connect();
 assert.equal(controller.fileTypeFilter,'');
 controller.setFileTypeFilter('Resource');
 assert.equal(controller.fileTypeFilter,'');
 assert.equal(controller.fileTypeFilterEnabled,false);
 assert.equal(controller.rows('Unit').length,1);
 assert.equal(controller.rows('Resource').length,1);
 controller.files.forEach(entry=>controller.check(entry,true));
 assert.equal(controller.selected.length,2);
});
test('native file type preferences keep the full catalog, isolate accounts and discard hidden deletion selections',async()=>{
 const persisted=new Map();
 const preferences=()=>({getItem:key=>persisted.get(key),setItem:(key,value)=>persisted.set(key,value),removeItem:key=>persisted.delete(key)});
 const actor={...scope(),workspaceNumber:'17',nativeRole:'RW',adminUserId:'actor-a'};
 const rows=[file(),file('RESOURCE','Resource/owned.txt','Resource')];
 const {controller,calls,setScope}=fixture(call=>call.path.endsWith('/workspaces/b')?
  overview('b'):normal(call,rows),actor,undefined,preferences);
 await controller.connect();
 controller.files.forEach(entry=>controller.check(entry,true));
 const deletingBoth=controller.captureDeletion();
 controller.setFileTypeFilter('Resource');
 assert.deepEqual(controller.selected.map(entry=>entry.sourcePackageId),['RESOURCE']);
 assert.equal(controller.files.length,2);
 assert.equal(controller.rows('Unit').length,1);
 assert.equal(await deletingBoth.confirm(),false);
 assert.equal(calls.some(call=>call.method==='DELETE'),false);
 controller.checkAll('Unit',true);
 assert.equal(controller.selected.length,1);
 assert.deepEqual([...persisted.values()],['Resource']);
 assert.ok([...persisted.keys()].every(key=>!key.includes(actor.token)));
 await controller.refresh();
 assert.equal(controller.fileTypeFilter,'Resource');
 setScope({...actor,token:'other-token',adminUserId:'actor-b'});
 await controller.connect();assert.equal(controller.fileTypeFilter,'');
 setScope({...scope('b'),workspaceNumber:'18',nativeRole:'RW',adminUserId:'actor-a'});
 await controller.connect();assert.equal(controller.fileTypeFilter,'');
 assert.equal(controller.overview.workspace.workspaceId,'workspace-b');
 setScope({...actor,token:'renewed-token'});
 await controller.connect();assert.equal(controller.fileTypeFilter,'Resource');
 controller.setFileTypeFilter('bad');assert.equal(controller.fileTypeFilter,'Resource');
 controller.setFileTypeFilter('');assert.equal(persisted.size,0);
 await controller.connect();assert.equal(controller.fileTypeFilter,'');
});
test('an inactive numeric Files tab retires pending data and can reload only when it becomes active',async()=>{
 const response=pending();
 const f=fixture(call=>call.path.endsWith('/files')&&f.calls.length<=2?response.promise:normal(call),
   {...scope(),workspaceNumber:'17',nativeRole:'RW'});
 const previous=f.controller.connect();
 await f.controller.connect(false);await f.controller.refresh();
 assert.equal(f.calls.length,2);
 response.resolve(normal({path:'/files'},[file('old')]));
 await previous;
 assert.deepEqual(f.controller.files,[]);
 assert.equal(f.controller.overview,null);
 assert.equal(f.controller.canWrite,false);
 await f.controller.connect();
 assert.equal(f.calls.length,4);
 assert.deepEqual(f.controller.files.map(item=>item.sourcePackageId),['UNIT']);
 assert.equal(f.controller.canWrite,true);
});
test('application mode refresh follows actual upload responses, including errors, but not failed local file reads',async()=>{
 let refreshes=0,posted=0;
 const f=fixture(call=>{if(call.method==='POST'){if(++posted===1)throw Error('Owned rejected XML');return{sourcePackage:file()};}return normal(call);},scope(),()=>refreshes++);
 await f.controller.connect();await f.controller.upload([
  {name:'unreadable.xml',type:'application/xml',read:async()=>{throw Error('Owned reader failure');}},
  {name:'invalid.xml',type:'application/xml',read:async()=>'<SysCheck/>'},
  {name:'accepted.xml',type:'application/xml',read:async()=>'<Owned/>'}
 ]);
 assert.equal(posted,2);assert.equal(refreshes,2);assert.deepEqual(f.controller.uploads.map(row=>row.status),['error','error','completed']);
 await f.controller.refresh();assert.equal(refreshes,2);
});
test('a completed old upload still refreshes public application mode after its private view is destroyed',async()=>{
 const held=pending(),entered=pending();let refreshes=0;
 const f=fixture(call=>{if(call.method==='POST'){entered.resolve();return held.promise;}return normal(call);},scope(),()=>refreshes++);
 await f.controller.connect();const uploading=f.controller.upload([{name:'owned.xml',type:'application/xml',read:async()=>'<Owned/>'}]);await entered.promise;
 f.controller.destroy();held.resolve({sourcePackage:file()});await uploading;
 assert.equal(refreshes,1);assert.deepEqual(f.controller.files,[]);assert.deepEqual(f.controller.uploads,[]);assert.equal(f.controller.busy,false);
});
test('native upload uses one authorized multipart request and projects sorted file reports',async()=>{
 let refreshes=0;
 const native={...scope(),nativeRole:'RW',workspaceNumber:'17'};
 const f=fixture(call=>call.method==='POST'?{'b.xml':{error:['Rejected']},'a.bin':[]}:normal(call),native,()=>refreshes++);
 await f.controller.connect();
 const selected=[new File(['bad'],'b.xml'),new File([new Uint8Array([0,255])],'a.bin')];
 await f.controller.uploadNative(selected);
 const [post]=f.calls.filter(call=>call.method==='POST');
 assert.equal(post.path,'/workspace/17/file');assert.equal(post.token,native.token);
 assert.deepEqual(post.body.getAll('fileforvo[]').map(file=>file.name),['b.xml','a.bin']);
 assert.deepEqual(new Uint8Array(await post.body.getAll('fileforvo[]')[1].arrayBuffer()),new Uint8Array([0,255]));
 assert.deepEqual(f.controller.uploads.map(({name,status,validationReport})=>({name,status,validationReport})),[
  {name:'a.bin',status:'completed',validationReport:{}},{name:'b.xml',status:'error',validationReport:{error:['Rejected']}}
 ]);
 assert.equal(refreshes,1);
 f.setScope({...native,nativeRole:'RO'});await f.controller.connect();await f.controller.uploadNative(selected);
 assert.equal(f.calls.filter(call=>call.method==='POST').length,1);
});
test('a completed native upload report can be closed while its catalog refresh is pending', async () => {
  const transfer = pending(), catalog = pending(), refreshStarted = pending();
  const native = {...scope(), nativeRole: 'RW', workspaceNumber: '17'};
  let accepted = false;
  const f = fixture(call => {
    if (call.method === 'POST') return transfer.promise;
    if (accepted && call.path.endsWith('/files')) {
      refreshStarted.resolve();
      return catalog.promise;
    }
    return normal(call);
  }, native);
  await f.controller.connect();

  const selected = [new File(['owned'], 'a.txt')];
  const upload = f.controller.uploadNative(selected);
  let canRestoreFocus;
  try {
    f.controller.check(f.controller.files[0], true);
    assert.equal(f.controller.clearUploads(), null);
    assert.equal(f.controller.uploads.length, 1);

    const changesDuringTransfer = f.changes.length;
    accepted = true;
    transfer.resolve({'a.txt': []});
    await refreshStarted.promise;
    assert.ok(f.changes.length > changesDuringTransfer, 'the completed report is published before the catalog arrives');
    assert.equal(f.controller.uploads[0].status, 'completed');

    canRestoreFocus = f.controller.clearUploads();
    assert.equal(typeof canRestoreFocus, 'function');
    assert.deepEqual(f.controller.uploads, []);
    assert.equal(f.controller.busy, true);
    assert.equal(f.controller.captureDeletion(), null);
    await f.controller.uploadNative(selected);
    assert.equal(f.calls.filter(call => call.method === 'POST').length, 1);
  } finally {
    transfer.resolve({'a.txt': []});
    catalog.resolve(normal({path: '/files'}, [file('NEW')]));
    await upload;
  }
  assert.deepEqual(f.controller.files.map(row => row.sourcePackageId), ['NEW']);
  assert.deepEqual(f.controller.uploads, []);
  assert.equal(f.controller.busy, false);
  assert.equal(canRestoreFocus(), true);
  f.setScope({...native, workspaceNumber:'18'});
  assert.equal(canRestoreFocus(), false, 'A report from the previous workspace cannot restore focus');
});
test('native report for a retired numeric workspace cannot update the current view',async()=>{
 const held=pending();let refreshes=0;
 const native={...scope(),nativeRole:'RW',workspaceNumber:'17'};
 const f=fixture(call=>call.method==='POST'?held.promise:normal(call),native,()=>refreshes++);
 await f.controller.connect();
 const uploading=f.controller.uploadNative([new File(['owned'],'old.txt')]);
 const post=f.calls.find(call=>call.method==='POST');
 assert.equal(f.controller.nativeUploadProgress,0);
 assert.equal(f.controller.loadingFiles,false);
 post.upload.onProgress(39.7);post.upload.onProgress(24);post.upload.onProgress(NaN);
 assert.equal(f.controller.nativeUploadProgress,39);
 f.controller.check(f.controller.files[0],true);
 assert.equal(f.controller.selected.length,1);assert.equal(f.controller.captureDeletion(),null);
 post.upload.onProgress(102);assert.equal(f.controller.nativeUploadProgress,100);
 f.setScope({...native,workspaceNumber:'18'});await f.controller.connect();
 assert.equal(post.upload.signal.aborted,true);
 post.upload.onProgress(76);
 assert.equal(f.controller.nativeUploadProgress,null);
 held.resolve({'old.txt':[]});await uploading;
 assert.equal(refreshes,1);assert.equal(f.controller.busy,false);assert.deepEqual(f.controller.uploads,[]);
});
test('the separate deletion POST does not replace the Source upload-only mode refresh boundary',async()=>{
 let refreshes=0;const f=fixture(call=>call.method==='POST'?{report:emptyReport()}:normal(call),scope(),()=>refreshes++);
 await f.controller.connect();f.controller.checkAll('Unit',true);assert.equal(await f.controller.captureDeletion().confirm(),true);assert.equal(refreshes,0);
});
test('dependency phase is owned by the current catalog and resets on logout/destruction',async()=>{
 let calculated=true;
 const f=fixture(call=>call.path.endsWith('/files')?{items:[file()],totalCount:1,dependencySizesCalculated:calculated}:overview());
 await f.controller.connect();assert.equal(f.controller.dependencySizesCalculated,true);
 calculated=false;await f.controller.refresh();assert.equal(f.controller.dependencySizesCalculated,false);
 calculated=true;await f.controller.refresh();assert.equal(f.controller.dependencySizesCalculated,true);
 f.setScope(scope('a',''));await f.controller.connect();assert.equal(f.controller.dependencySizesCalculated,false);
 f.setScope(scope());await f.controller.connect();assert.equal(f.controller.dependencySizesCalculated,true);
 f.controller.destroy();assert.equal(f.controller.dependencySizesCalculated,false);
});
test('a stale dependency response cannot replace the new workspace phase',async()=>{
 const held=pending();let count=0;
 const f=fixture(call=>++count<=2?held.promise:call.path.endsWith('/files')?{items:[file('NEW')],dependencySizesCalculated:false}:overview('b'));
 const old=f.controller.connect();f.setScope(scope('b'));await f.controller.connect();
 held.resolve({items:[file('OLD')],dependencySizesCalculated:true,...overview()});await old;
 assert.equal(f.controller.dependencySizesCalculated,false);assert.deepEqual(f.controller.files.map(file=>file.sourcePackageId),['NEW']);
});
test('resolved workspace UUIDs determine write access; readonly, foreign grants and monitors cannot upload or delete',async()=>{
 for(const roles of [[role('a','read_only')],[role('b')],[{role:'study_monitor'}],[]]){
  const f=fixture(call=>normal(call),scope('a','owned-token',roles));await f.controller.connect();
  assert.equal(f.controller.canWrite,false);f.controller.checkAll('Unit',true);assert.equal(f.controller.selected.length,1);
  assert.equal(f.controller.captureDeletion(),null);
  await f.controller.upload([{name:'private.xml',type:'application/xml',read:()=>{throw Error('Readonly must not even read private bytes.');}}]);
  assert.equal(f.calls.filter(call=>call.method==='POST').length,0);
 }
});
for(const roles of [[role()],[{role:'tenant_admin',tenantId:'tenant-a'}],[{role:'platform_admin'}]])test('verified role permits file writes: '+roles[0].role,async()=>{
 const f=fixture(call=>normal(call),scope('a','owned-token',roles));await f.controller.connect();assert.equal(f.controller.canWrite,true);
});
test('a numeric workspace link keeps explicit read-only access alongside a platform role',async()=>{
 const roles=[{role:'platform_admin'},role('a','read_only')];
 const f=fixture(call=>normal(call),{...scope('a','owned-token',roles),nativeRole:'RO'});
 await f.controller.connect();
 assert.equal(f.controller.canWrite,false);
 f.controller.checkAll('Unit',true);
 assert.equal(f.controller.captureDeletion(),null);
 await f.controller.upload([{name:'owned.xml',type:'application/xml',read:()=>{throw Error('Read-only must not read local bytes.');}}]);
 assert.equal(f.calls.some(call=>call.method==='POST'),false);
});
test('late catalog/overview responses cannot populate another workspace or another login',async()=>{
 for(const replacement of [scope('b'),scope('a','replacement-token')]){
  const held=pending();let count=0;
  const f=fixture(call=>++count<=2?held.promise:call.path.endsWith('/files')?{items:[file('NEW')]}:overview(replacement.workspaceKey));
  const old=f.controller.connect();f.setScope(replacement);await f.controller.connect();
  held.resolve({items:[file('PRIVATE-OLD')],...overview()});await old;
  assert.deepEqual(f.controller.files.map(file=>file.sourcePackageId),['NEW']);assert.equal(f.controller.problem,'');assert.equal(f.controller.busy,false);
 }
});
test('a response for mismatched tenant/workspace keys fails before exposing its rows or enabling writes',async()=>{
 const f=fixture(call=>call.path.endsWith('/files')?{items:[file('FOREIGN')]}:overview('b'));await f.controller.connect();
 assert.deepEqual(f.controller.files,[]);assert.equal(f.controller.overview,null);assert.equal(f.controller.canWrite,false);assert.ok(f.controller.problem);
});
test('logout during a held file read prevents that upload, all following reads and late owner state changes',async()=>{
 const f=fixture(call=>normal(call));await f.controller.connect();const held=pending();let reads=0;
 const uploading=f.controller.upload([{name:'private.xml',type:'application/xml',read:()=>{reads++;return held.promise;}},
  {name:'next.xml',type:'application/xml',read:()=>{reads++;return Promise.resolve('next');}}]);
 f.setScope(scope('a',''));await f.controller.connect();held.resolve('PRIVATE-BYTES');await uploading;
 assert.equal(reads,1);assert.equal(f.calls.filter(call=>call.method==='POST').length,0);assert.deepEqual(f.controller.uploads,[]);
 assert.equal(f.controller.busy,false);assert.equal(f.controller.problem,'');assert.deepEqual(f.controller.files,[]);
});
test('permission loss during reading prevents writing the already captured bytes',async()=>{
 const f=fixture(call=>normal(call));await f.controller.connect();const held=pending();
 const uploading=f.controller.upload([{name:'private.xml',type:'application/xml',read:()=>held.promise}]);
 f.setScope(scope('a','owned-token',[role('a','read_only')]));held.resolve('PRIVATE-BYTES');await uploading;
 assert.equal(f.calls.filter(call=>call.method==='POST').length,0);assert.equal(f.controller.busy,false);
 assert.equal(f.controller.uploads[0].status,'error');assert.match(f.controller.uploads[0].message,/Berechtigung/);
});
test('upload preserves exact bytes/name, reports each failure, continues and refreshes only its owned scope',async()=>{
 const bytes='data:application/xml;base64,//48AFUAbgBpAHQALwA+AA==';let posts=0;
 const f=fixture(call=>{
  if(call.method==='POST'){
   if(++posts===1)throw Error('Invalid owned XML.');
   assert.deepEqual(call.body,{fileName:'  authored.xml',mediaType:'application/xml',sourceDocument:bytes});
   return {sourcePackage:file(),replacedSourcePackageId:'previous',importJob:null,stagedContentRelease:null};
  }
  return normal(call);
 });await f.controller.connect();await f.controller.upload([
  {name:'bad.xml',type:'application/xml',read:async()=>'<invalid'},
  {name:'  authored.xml',type:'application/xml',read:async()=>bytes}]);
 assert.deepEqual(f.controller.uploads.map(row=>row.status),['error','completed']);assert.equal(f.controller.uploads[1].message,'Datei aktualisiert.');
 assert.equal(posts,2);assert.equal(f.calls.length,6);assert.equal(f.controller.problem,'');
 assert.ok(f.calls.every(call=>call.token==='owned-token'));f.controller.clearUploads();assert.deepEqual(f.controller.uploads,[]);
});
test('failed real import is an upload error rather than a success report',async()=>{
 const f=fixture(call=>call.method==='POST'?{importJob:{status:'failed'},replacedSourcePackageId:null}:normal(call));
 await f.controller.connect();await f.controller.upload([{name:'bad.xml',type:'application/xml',read:async()=>'<bad/>'}]);
 assert.equal(f.controller.uploads[0].status,'error');assert.equal(f.controller.uploads[0].message,'Import fehlgeschlagen.');
});
for(const status of ['failed','conflict'])test('a saved file with unavailable runtime is reported truthfully: '+status,async()=>{
 const f=fixture(call=>call.method==='POST'?{importJob:null,workspaceAvailability:{status,diagnostics:[{message:'private raw compilation body'}]}}:normal(call));
 await f.controller.connect();await f.controller.upload([{name:'owned.xml',type:'application/xml',read:async()=>'<Unit/>'}]);
 assert.equal(f.controller.uploads[0].status,'error');assert.match(f.controller.uploads[0].message,/Datei gespeichert/);
 assert.match(f.controller.uploads[0].message,/Bereitstellung/);assert.ok(!JSON.stringify(f.controller.uploads).includes('private raw'));
 assert.equal(f.controller.files.length,1);assert.equal(f.controller.problem,'');
});
test('a skipped dependency calculation never marks a file as unused and a fresh list restores the indicators',async()=>{
 const unit=file('UNIT','Unit/sample.xml');
 const link={sourcePackageId:unit.sourcePackageId,fileName:unit.fileName,relationship:'containsUnit'};
 const book=file('BOOK','Booklet/sample.xml','Booklet',[link,link]);
 const resource=file('FREE','Resource/free.txt','Resource');
 const check=file('CHECK','SysCheck/check.xml','SysCheck',[link]);
 let calculated=true;
 const {controller}=fixture(call=>{
  if(!call.path.endsWith('/files'))return normal(call);
  const rows=[unit,book,resource,check];
  return {dependencySizesCalculated:calculated,totalCount:rows.length,
   items:calculated?rows:rows.map(row=>({...row,dependencies:[],totalSizeBytes:null}))};
 });
 await controller.connect();
 const byId=id=>controller.files.find(item=>item.sourcePackageId===id);
 const assertCalculated=()=>{
  assert.equal(controller.isUnused(byId('UNIT')),false);
  assert.equal(controller.isUnused(byId('FREE')),true);
  assert.equal(controller.isUnused(byId('CHECK')),false);
  controller.selectRow(byId('UNIT'));
  assert.deepEqual([...controller.dependencyRowIds].sort(),['BOOK','CHECK']);
  controller.setSort('name','desc');
  assert.deepEqual([...controller.dependencyRowIds].sort(),['BOOK','CHECK']);
 };
 assertCalculated();
 calculated=false;
 await controller.refresh();
 for(const row of controller.files)assert.equal(controller.isUnused(row),false);
 controller.selectRow(byId('UNIT'));
 assert.deepEqual([...controller.dependencyRowIds],[]);
 calculated=true;
 await controller.refresh();
 assertCalculated();
 controller.destroy();
 assert.deepEqual([...controller.dependencyRowIds],[]);
});
test('selection, reverse dependency highlighting and sort retain source-package identities despite identical basenames',async()=>{
 const rows=[file('UNIT','Unit/shared.xml'),file('BOOK','Booklet/shared.xml','Booklet',[{sourcePackageId:'UNIT',fileName:'Unit/shared.xml',relationship:'containsUnit'}]),
  file('UNRELATED','Booklet/unrelated.xml','Booklet',[{sourcePackageId:'OTHER',fileName:'Unit/shared.xml',relationship:'containsUnit'}])];
 const f=fixture(call=>normal(call,rows));await f.controller.connect();const unit=f.controller.files.find(file=>file.sourcePackageId==='UNIT');
 assert.equal(unit.name,'shared.xml');f.controller.selectRow(unit);assert.deepEqual([...f.controller.dependencyRowIds],['BOOK']);
 f.controller.checkAll('Booklet',true);assert.deepEqual(f.controller.selected.map(file=>file.sourcePackageId).sort(),['BOOK','UNRELATED']);
 f.controller.setSort('name','desc');assert.deepEqual(f.controller.selected.map(file=>file.sourcePackageId).sort(),['BOOK','UNRELATED']);
 f.controller.check({...unit},true);assert.equal(unit.isChecked,false,'A retained foreign row must not select a current file.');
 f.controller.selectRow(unit);assert.deepEqual([...f.controller.dependencyRowIds],[]);
});
test('confirmation captures exact original IDs/filenames, retains partial outcomes and is single-use',async()=>{
 const rows=[file(),file('RESOURCE','Resource/raw.txt','Resource')];let posted;
 const report={...emptyReport(),requestedCount:1,wasUsed:[{sourcePackageId:'UNIT',fileName:'Unit/owned.xml'}]};
 const f=fixture(call=>{if(call.method==='POST'){posted=call.body;return {report};}return normal(call,rows);});
 await f.controller.connect();f.controller.checkAll('Unit',true);const captured=f.controller.captureDeletion();
 f.controller.checkAll('Unit',false);f.controller.checkAll('Resource',true);
 assert.equal(await captured.confirm(),true);assert.deepEqual(posted,{items:[{sourcePackageId:'UNIT',confirmation:'Unit/owned.xml'}]});
 assert.equal(await captured.confirm(),false);assert.equal(f.calls.filter(call=>call.method==='POST').length,1);
 assert.deepEqual(f.controller.deletionReport,report);
 assert.deepEqual(f.controller.notice,{message:'1 Dateien werden von anderen verwendet und wurden nicht gelöscht.',action:''});
});
test('native deletion uses the same numeric workspace and mutation protection as the upload',async()=>{
 const reports={deleted:['Unit/owned.xml'],did_not_exist:[],not_allowed:[],was_used:[],incorrect_path:[],error:[]};
 const native={...scope(),nativeRole:'RW',workspaceNumber:'17'};
 const f=fixture(call=>call.method==='DELETE'?reports:normal(call,[file('UNIT','owned.xml')]),native);
 await f.controller.connect();
 f.controller.checkAll('Unit',true);
 assert.equal(await f.controller.captureDeletion().confirm(),true);
 const writes=f.calls.filter(call=>call.method==='DELETE'||call.method==='POST');
 assert.deepEqual(writes,[{method:'DELETE',path:'/workspace/17/files',
  body:{f:['Unit/owned.xml'],expectedSourcePackageIds:['UNIT']},token:native.token}]);
 assert.deepEqual(f.controller.deletionReport,reports);
 assert.equal(f.controller.notice.message,'1 Dateien erfolgreich gelöscht.');
});
test('one file selection survives an acknowledged native write while the catalog is refreshing',async()=>{
 for(const action of ['delete','upload']) {
  const native={...scope(),nativeRole:'RW',workspaceNumber:'17'};
  const refresh=pending(),entered=pending(),writes=[];
  let blocked=false;
  const f=fixture(call=>{
   if(call.method==='DELETE'||call.method==='POST') {
    writes.push(call.method==='DELETE'?'delete':call.body.get('fileforvo[]').name);
    blocked=writes.length===1;
    return call.method==='DELETE'
     ?{deleted:['Unit/owned.xml'],was_used:[],not_allowed:[],did_not_exist:[],incorrect_path:[],error:[]}
     :{[writes.at(-1)]:[]};
   }
   if(blocked&&call.path.endsWith('/files')){entered.resolve();return refresh.promise;}
   return normal(call);
  },native);
  const c=f.controller;
  await c.connect();
  c.checkAll('Unit',true);
  const first=action==='delete'?c.captureDeletion().confirm():c.uploadNative([new File(['first'],'first.txt')]);
  await entered.promise;
  if(action==='upload'){
   assert.equal(c.canSelectUpload,false,'the previous report is still open');
   assert.ok(c.clearUploads());
  }
  assert.equal(c.canSelectUpload,true);
  const next=c.chooseNativeFiles([new File(['second'],'second.txt')]);
  assert.equal(c.canSelectUpload,false);
  assert.equal(c.uploads[0].status,'queued');
  assert.equal(c.clearUploads(),null);
  await c.chooseNativeFiles([new File(['third'],'third.txt')]);
  assert.equal(writes.length,1);
  assert.equal(c.captureDeletion(),null);
  blocked=false;
  refresh.resolve(normal({path:'/files'}));
  await Promise.all([first,next]);
  assert.deepEqual(writes,[action==='delete'?'delete':'first.txt','second.txt']);
  assert.equal(c.uploads[0].name,'second.txt');
  assert.equal(c.uploads[0].status,'completed');
  assert.equal(c.busy,false);
 }
});

test('a failed catalog read keeps the acknowledged upload report and excludes stale files',async()=>{
 const native={...scope(),nativeRole:'RW',workspaceNumber:'17'};
 let blocked=false;
 const {controller,calls}=fixture(call=>{
  if(call.method==='POST'){blocked=true;return {'saved.txt':[]};}
  if(blocked&&call.path.endsWith('/files'))throw Error('offline');
  return normal(call);
 },native);
 await controller.connect();
 const previous=controller.files[0];
 await controller.chooseNativeFiles([new File(['ok'],'saved.txt')]);
 assert.equal(controller.uploads[0].name,'saved.txt');
 assert.equal(controller.uploads[0].status,'completed');
 assert.match(controller.problem,/Dateiliste konnte nicht aktualisiert werden/);
 assert.equal(controller.captureDownload(previous),null);
 assert.ok(controller.clearUploads());
 assert.equal(controller.canSelectUpload,false);
 await controller.chooseNativeFiles([new File(['blocked'],'stale.txt')]);
 blocked=false;
 await controller.refresh();
 assert.equal(controller.canSelectUpload,true);
 assert.equal(calls.filter(call=>call.method==='POST').length,1);
});

test('a pending file choice cannot cross a failed refresh, revocation or workspace change',async()=>{
 for(const change of ['failure','revoked','replacement','switch','destroy']) {
  const native={...scope(),nativeRole:'RW',workspaceNumber:'17'};
  const refresh=pending(),entered=pending();
  let written=false;
  const f=fixture(call=>{
   if(call.method==='POST'){written=true;return {'first.txt':[]};}
   if(written&&!call.path.endsWith('/files')){entered.resolve();return refresh.promise;}
   return normal(call);
  },native);
  const c=f.controller;
  await c.connect();
  const first=c.uploadNative([new File(['first'],'first.txt')]);
  await entered.promise;
  assert.ok(c.clearUploads());
  const next=c.chooseNativeFiles([new File(['second'],'second.txt')]);
  assert.equal(c.uploads[0].status,'queued');
  const identity=overview();
  if(change==='replacement') {
   identity.workspaceOverview.workspace.workspaceId='recreated';
   f.setScope({...native,roles:[{...role(),workspaceId:'recreated'}]});
  }
  if(change==='switch') {f.setScope({...native,workspaceNumber:'18'});await c.connect(false);}
  if(change==='revoked')f.setScope({...native,nativeRole:'RO'});
  if(change==='destroy')c.destroy();
  if(change==='failure')refresh.reject(Error('unavailable'));
  else refresh.resolve(identity);
  await Promise.all([first,next]);
  assert.equal(f.calls.filter(call=>call.method==='POST').length,1,change);
  if(change==='switch'||change==='destroy')assert.deepEqual(c.uploads,[]);
  else {
   assert.equal(c.uploads[0].status,'error',change);
   assert.equal(c.uploads[0].name,'second.txt');
   assert.match(c.uploads[0].message,/nicht hochgeladen/i);
  }
  if(change==='failure')assert.equal(c.canWrite,false);
 }
});

test('a committed file deletion reports once before the refreshed workspace is available',async()=>{
 const native={...scope(),nativeRole:'RW',workspaceNumber:'17'};
 const report={deleted:['Unit/owned.xml'],was_used:[],not_allowed:[],did_not_exist:[],incorrect_path:[],error:[]};
 const entered=pending(),refresh=pending(),notices=[];
 let written=false;
 const {controller,calls}=fixture(call=>{
  if(call.method==='DELETE'){written=true;return report;}
  if(written && !call.path.endsWith('/files')){entered.resolve();return refresh.promise;}
  return normal(call,written?[]:[file()]);
 },native);
 await controller.connect();
 controller.checkAll('Unit',true);
 const confirmation=controller.captureDeletion();
 const finished=confirmation.confirm(undefined,notice=>notices.push(notice));
 await entered.promise;
 assert.deepEqual(notices,[{message:'1 Dateien erfolgreich gelöscht.',action:''}]);
 assert.equal(controller.busy,true);
 assert.equal(controller.captureDeletion(),null);
 assert.equal(await confirmation.confirm(),false);
 refresh.resolve(overview());
 assert.equal(await finished,true);
 assert.equal(controller.busy,false);
 assert.deepEqual(controller.files,[]);
 assert.equal(notices.length,1);
 assert.equal(calls.filter(call=>call.method==='DELETE').length,1);
});
test('a failed refresh after deletion disables stale files and never repeats the write',async()=>{
 for(const native of [true,false]){
  let written=false,blocked=true;
  const notices=[],conflicts=[];
  const {controller,calls}=fixture(call=>{
   if(call.method!=='GET'){
    written=true;
    return native?{deleted:['Unit/owned.xml'],was_used:[],not_allowed:[],did_not_exist:[],incorrect_path:[],error:[]}:
     {report:{...emptyReport(),deleted:[{sourcePackageId:'UNIT',fileName:'Unit/owned.xml'}]}};
   }
   if(written && blocked && call.path.endsWith('/files'))throw {statusCode:409,message:'refresh conflict',response:{}};
   return normal(call,written?[]:[file()]);
  },native?{...scope(),nativeRole:'RW',workspaceNumber:'17'}:scope());
  await controller.connect();
  const old=controller.files[0];
  controller.checkAll('Unit',true);
  assert.equal(await controller.captureDeletion().confirm(error=>conflicts.push(error),notice=>notices.push(notice)),true);
  assert.deepEqual(notices,[{message:'1 Dateien erfolgreich gelöscht.',action:''}]);
  assert.deepEqual(conflicts,[]);
  assert.match(controller.problem,/Dateiliste konnte nicht aktualisiert werden/);
  assert.equal(controller.busy,false);
  assert.equal(controller.canWrite,false);
  assert.equal(controller.captureDeletion(),null);
  assert.equal(controller.captureDownload(old),null);
  assert.deepEqual(controller.rows('Unit'),[]);
  blocked=false;
  await controller.refresh();
  assert.equal(controller.problem,'');
  assert.equal(controller.canWrite,true);
  assert.deepEqual(controller.files,[]);
  assert.equal(calls.filter(call=>call.method!=='GET').length,1);
 }
});
test('a delayed deletion cannot notify another workspace',async()=>{
 const result=pending(),notices=[];
 const {controller,setScope,calls}=fixture(call=>call.method==='DELETE'?result.promise:normal(call),
  {...scope(),nativeRole:'RW',workspaceNumber:'17'});
 await controller.connect();
 controller.checkAll('Unit',true);
 const confirmation=controller.captureDeletion().confirm(undefined,notice=>notices.push(notice));
 setScope(scope('other'));
 result.resolve({deleted:['Unit/owned.xml'],was_used:[],not_allowed:[],did_not_exist:[],incorrect_path:[],error:[]});
 assert.equal(await confirmation,false);
 assert.deepEqual(notices,[]);
 assert.equal(controller.notice,null);
 assert.equal(calls.length,3);
});
test('native partial deletion can be confirmed again for the exact prior revisions only',async()=>{
 const native={...scope(),nativeRole:'RW',workspaceNumber:'17'};
 const a=file('UNIT','Unit/owned.xml'),b=file('FREE','Resource/free.bin','Resource');
 const paths=[a.fileName,b.fileName];
 let rows=[a,b],deletes=0;
 const f=fixture(call=>{
  if(call.method!=='DELETE')return normal(call,rows);
  rows=[a];deletes++;
  return {deleted:deletes===1?[b.fileName]:[],did_not_exist:deletes===1?[]:[b.fileName],not_allowed:[],was_used:[a.fileName],incorrect_path:[],error:[]};
 },native);
 await f.controller.connect();
 f.controller.checkAll('Unit',true);f.controller.checkAll('Resource',true);
 assert.equal(await f.controller.captureDeletion().confirm(),true);
 assert.equal(f.controller.selected.length,0);
 const again=f.controller.captureDeletion();
 assert.equal(again?.count,2);
 assert.equal(await again.confirm(),true);
 assert.equal(await again.confirm(),false);
 const request=f.calls.filter(call=>call.method==='DELETE')[1].body;
 assert.deepEqual(request.f.slice().sort(),paths.slice().sort());
 assert.deepEqual(request.expectedSourcePackageIds,request.f.map(path=>path===a.fileName?'UNIT':null));
 const stale=f.controller.captureDeletion();
 f.controller.setFileTypeFilter('Unit');
 assert.equal(await stale.confirm(),false);
 assert.equal(f.controller.captureDeletion(),null);
 f.controller.checkAll('Unit',true);
 assert.equal(await f.controller.captureDeletion().confirm(),true);
 assert.deepEqual(f.calls.filter(call=>call.method==='DELETE').at(-1).body,{f:[a.fileName],expectedSourcePackageIds:['UNIT']});
 const prior=f.controller.captureDeletion();
 f.controller.checkAll('Unit',true);
 assert.equal(await prior.confirm(),false);
 f.controller.checkAll('Unit',false);
 assert.equal(f.controller.captureDeletion(),null);
 f.controller.checkAll('Unit',true);
 await f.controller.captureDeletion().confirm();
 const old=f.controller.captureDeletion();
 await f.controller.refresh();
 assert.equal(await old.confirm(),false);
 assert.equal(f.controller.captureDeletion(),null);
 assert.equal(deletes,4);
});
test('a same-name rejected revision is downloaded and deleted by its exact source ID',async()=>{
 const native={...scope(),nativeRole:'RW',workspaceNumber:'17'};
 const name='Booklet/shared.xml';
 const rows=[file('PUBLISHED',name,'Booklet'),{...file('DRAFT',name,'Booklet'),status:'rejected'}];
 const f=fixture(call=>call.method==='POST'?{report:emptyReport()}:normal(call,rows),native);
 await f.controller.connect();
 const draft=f.controller.files.find(row=>row.sourcePackageId==='DRAFT');
 const workspace='/api/v1/tenants/a/workspaces/a';
 assert.equal(f.controller.captureDownload(draft).path,workspace+'/files/DRAFT/download');
 f.controller.check(draft,true);
 assert.equal(await f.controller.captureDeletion().confirm(),true);
 assert.deepEqual(f.calls.filter(call=>call.method==='DELETE'||call.method==='POST'),[{
  method:'POST',path:workspace+'/source-package-deletions',
  body:{items:[{sourcePackageId:'DRAFT',confirmation:name}]},token:native.token
 }]);
});
test('native first deletion binds each selected name to its revision and retires a stale selection',async()=>{
 const native={...scope(),nativeRole:'RW',workspaceNumber:'17'};
 const keep=file('A','Resource/keep.txt','Resource');
 const before=file('B','Resource/replace.txt','Resource');
 const after=file('C',before.fileName,'Resource');
 let rows=[before,keep];
 const {controller,calls}=fixture(call=>{
  if(call.method!=='DELETE')return normal(call,rows);
  throw {error:'original_workspace_file_selection_stale',statusCode:409,message:'The file selection has changed.',response:{}};
 },native);
 await controller.connect();
 controller.checkAll('Resource',true);
 const open=controller.captureDeletion();
 rows=[after,keep];
 assert.equal(await open.confirm(()=>assert.fail('This conflict can be corrected in the file list.')),false);
 const writes=()=>calls.filter(call=>call.method==='DELETE');
 assert.deepEqual(writes().map(call=>call.body),[{f:[keep.fileName,before.fileName],expectedSourcePackageIds:['A','B']}]);
 assert.match(controller.problem,/keine Datei gelöscht/i);
 assert.equal(controller.notice,null);
 assert.equal(controller.canWrite,false);
 assert.deepEqual(controller.files,[]);
 assert.equal(controller.captureDeletion(),null);
 await controller.refresh();
 assert.equal(controller.canWrite,true);
 assert.equal(controller.problem,'');
 assert.deepEqual(controller.selected,[]);
 assert.deepEqual(controller.files.map(row=>row.sourcePackageId),['A','C']);
 assert.equal(await open.confirm(),false);
 assert.equal(writes().length,1);
});
test('a refreshed file list retires an open deletion confirmation',async()=>{
 for(const native of [true,false]){
  const rows=[file('A','Unit/a.xml'),file('B','Unit/b.xml')];
  const actor=native?{...scope(),nativeRole:'RW',workspaceNumber:'17'}:scope();
  const {controller,calls}=fixture(call=>normal(call,rows),actor);
  await controller.connect();
  controller.check(controller.files[1],true);
  const refreshed=controller.captureDeletion();
  await controller.refresh();
  controller.check(controller.files[1],true);
  assert.equal(await refreshed.confirm(),false);
  assert.ok(calls.every(call=>call.method==='GET'));
 }
});
test('native deletion conflict reports server diagnostics only while the captured workspace owns the request',async()=>{
 const native={...scope(),nativeRole:'RW',workspaceNumber:'17'};
 const conflict={error:'unexpected_error',message:'Workspace blocked by another upload or deletion action.',statusCode:409,
  response:{errorId:'owned-error',testMode:'NO',statusText:'Conflict'}};
 const held=pending();
 let calls=0;
 const f=fixture(call=>{
  if(call.method==='DELETE'){if(++calls===1)throw conflict;return held.promise;}
  return normal(call);
 },native);
 await f.controller.connect();
 f.controller.checkAll('Unit',true);
 let current;
 const result=await f.controller.captureDeletion().confirm((failure,path,isCurrent)=>{
  assert.deepEqual(failure,conflict);assert.equal(path,'/workspace/17/files');current=isCurrent;
 });
 assert.equal(result,false);assert.equal(current(),true);
 assert.equal(f.controller.problem,'');assert.equal(f.controller.selected.length,1);
 const stale=f.controller.captureDeletion().confirm(()=>assert.fail('Retired workspace cannot show a dialog.'));
 f.setScope({...native,workspaceNumber:'18'});await f.controller.connect();
 held.reject(conflict);
 assert.equal(await stale,false);assert.equal(current(),false);assert.equal(f.controller.problem,'');
});
test('numeric Files resolves current physical bytes by native type and escaped name',async()=>{
 const name='Überblick #1?.xml';
 const unit=file('historical-id','Unit/'+name);
 const pkg=file('package-id','package.zip','Package');
 const native={...scope('a','read-token',[role('a','read_only')]),nativeRole:'RO',workspaceNumber:'17'};
 const f=fixture(call=>normal(call,[unit,pkg]),native);
 await f.controller.connect();
 const [download,packageDownload]=[unit,pkg].map(item=>f.controller.captureDownload(
   f.controller.files.find(row=>row.sourcePackageId===item.sourcePackageId)));
 assert.equal(download.path,'/workspace/17/file/Unit/%C3%9Cberblick%20%231%3F.xml');
 assert.deepEqual(download.headers,{AuthToken:'read-token'});
 assert.equal(download.name,name);
 assert.equal(packageDownload.path,'/api/v1/tenants/a/workspaces/a/files/package-id/download');
 assert.deepEqual(packageDownload.headers,{authorization:'Bearer read-token'});
 f.setScope({...native,token:'new-token'});
 assert.equal(download.current(),false);
 assert.equal(packageDownload.current(),false);
});

test('only distinct recorded paths of same-type basename collisions are shown, without changing downloads', async () => {
 const rows=[
  file('selected','selected-origin/definition.voud','Resource'),
  {...file('alternative','other-origin/definition.voud','Resource'),status:'rejected'},
  file('book','Booklet/shared.xml','Booklet'),file('unit','Unit/shared.xml','Unit'),
  file('draft','Unit/shared.xml','Unit')
 ];
 const native={...scope(),nativeRole:'RW',workspaceNumber:'17'};
 const f=fixture(call=>normal(call,rows),native);
 await f.controller.connect();
 const lookup=id=>f.controller.files.find(row=>row.sourcePackageId===id);
 for(const id of ['selected','alternative']){
  const row=lookup(id),download=f.controller.captureDownload(row);
  assert.equal(row.displayName,rows.find(r=>r.sourcePackageId===id).fileName);
  assert.equal(row.name,'definition.voud');
  assert.equal(download.name,row.name);
  assert.equal(download.path,'/api/v1/tenants/a/workspaces/a/files/'+id+'/download');
 }
 for(const id of ['book','unit','draft'])assert.equal(lookup(id).displayName,'shared.xml');
 rows.splice(1,1);
 await f.controller.refresh();
 assert.equal(lookup('selected').displayName,'definition.voud');
});

test('numeric Files preserves distinct historical IDs for ambiguous filenames within a type', async () => {
 const files = [
  file('archive-left', 'images/asset.png', 'Resource'),
  file('archive-right', 'alternate/asset.png', 'Resource'),
  file('booklet', 'Booklet/shared.xml', 'Booklet'),
  file('unit', 'Unit/shared.xml', 'Unit')
 ];
 const native = {...scope('a', 'read-token', [role('a', 'read_only')]), nativeRole: 'RO', workspaceNumber: '17'};
 const f = fixture(call => normal(call, files), native);
 await f.controller.connect();
 const downloads = Object.fromEntries(f.controller.files.map(row => [
  row.sourcePackageId, f.controller.captureDownload(row)
 ]));
 assert.deepEqual(downloads['archive-left'].headers, {authorization: 'Bearer read-token'});
 assert.deepEqual(downloads['archive-right'].headers, {authorization: 'Bearer read-token'});
 assert.equal(downloads['archive-left'].path, '/api/v1/tenants/a/workspaces/a/files/archive-left/download');
 assert.equal(downloads['archive-right'].path, '/api/v1/tenants/a/workspaces/a/files/archive-right/download');
 assert.equal(downloads.booklet.path, '/workspace/17/file/Booklet/shared.xml');
 assert.equal(downloads.unit.path, '/workspace/17/file/Unit/shared.xml');
 f.setScope({...native, workspaceNumber: '18'});
 assert.ok(Object.values(downloads).every(download => !download.current()));
});

test('old confirmation and download ownership are invalid after workspace change, logout or destruction',async()=>{
 for(const transition of ['scope','logout','destroy']){
  const f=fixture(call=>normal(call));await f.controller.connect();f.controller.checkAll('Unit',true);
  const deletion=f.controller.captureDeletion(),download=f.controller.captureDownload(f.controller.files[0]);assert.ok(download.current());
  if(transition==='destroy')f.controller.destroy();else{f.setScope(transition==='scope'?scope('b'):scope('a',''));await f.controller.connect();}
  assert.equal(download.current(),false);assert.equal(await deletion.confirm(),false);assert.equal(f.calls.filter(call=>call.method==='POST').length,0);
  assert.deepEqual(f.controller.uploads,[]);assert.deepEqual(f.controller.selected,[]);
 }
});

test('actual structured API diagnostics reach the upload report as text',async()=>{
 const f=fixture(call=>{if(call.method==='POST')throw {error:'workspace_file_validation_failed',message:'XML rejected.',details:{diagnostics:[
  {severity:'warning',message:'warning'}, {severity:'error',message:'Original Testcenter SysCheck requires an XSD reference.'}]}};
  return normal(call);});
 await f.controller.connect();await f.controller.upload([{name:'bad.xml',type:'application/xml',read:async()=>'<SysCheck/>'}]);
 assert.equal(f.controller.uploads[0].status,'error');assert.equal(f.controller.uploads[0].message,'Original Testcenter SysCheck requires an XSD reference.');
});

for(const availability of ['available','failed','conflict'])test('root ZIP report preserves member results and truthful publication status: '+availability,async()=>{
 const entries=[{entryName:'nested/good.txt',fileName:'good.txt',status:'imported',sourcePackageId:'good',message:'Datei hochgeladen.'},
   {entryName:'bad.xml',fileName:'bad.xml',status:'rejected',sourcePackageId:null,message:'Owned rejection',errorCode:'invalid'}];
 const report={fileName:'root.zip',sha256:'owned',importedCount:1,replacedCount:0,rejectedCount:1,entries};
 const f=fixture(call=>call.method==='POST'?{sourcePackage:null,archiveReport:report,workspaceAvailability:{status:availability}}:normal(call));
 await f.controller.connect();await f.controller.upload([{name:'root.zip',type:'application/zip',read:async()=>'data:application/zip;base64,owned'}]);
 assert.equal(f.controller.uploads[0].status,'error');assert.deepEqual(f.controller.uploads[0].archiveEntries,[entries[1],entries[0]]);
 assert.deepEqual(entries.map(row=>row.entryName),['nested/good.txt','bad.xml'],'Server report order remains untouched');
 assert.match(f.controller.uploads[0].message,/1 Datei importiert, 1 abgewiesen/);
 if(availability!=='available'){assert.match(f.controller.uploads[0].message,/Bereitstellung/);assert.match(f.controller.uploads[0].publicationProblem,/Bereitstellung/);}
 else assert.equal(f.controller.uploads[0].publicationProblem,undefined);
 assert.equal(f.controller.files.length,1);assert.equal(f.controller.problem,'');
});

const dependencyChoice=(revision='1')=>({
  rootSourcePackageId:'owned-book',rootFileName:'Booklet/owned.xml',importJobId:'owned-job',revision,
  referencingFileName:'Unit/owned.xml',dependencyReference:'owned-player-1.0',
  candidates:[
    {sourcePackageId:'owned-compatible',fileName:'Resource/compatible.html',compatible:true},
    {sourcePackageId:'owned-incompatible',fileName:'Resource/incompatible.html',compatible:false}
  ]
});
const choiceRows=()=>[{...file('owned-book','Booklet/owned.xml','Booklet'),status:'rejected'},file('other-book','Booklet/owned.xml','Booklet')];

test('only an exact native RW catalog row can act on a current compatible dependency choice',async()=>{
  const native={...scope(),workspaceNumber:'17',nativeRole:'RW'};
  const choice=dependencyChoice();
  const updates=[];
  const f=fixture(call=>{
    if(call.path==='/workspace/17/dependency-choices'){
      if(call.method==='GET')return {choices:[choice]};
      updates.push(call);
      return {contentReleaseId:'owned-release'};
    }
    return normal(call,choiceRows());
  },native);
  await f.controller.connect();
  const files=f.controller.rows('Booklet');
  const current=files.find(row=>row.sourcePackageId==='owned-book');
  const other=files.find(row=>row.sourcePackageId==='other-book');
  assert.deepEqual(f.controller.dependencyChoicesFor(current),[choice]);
  assert.deepEqual(f.controller.dependencyChoicesFor(other),[]);
  assert.equal(f.controller.captureDependencyChoice(other,choice),null);
  const action=f.controller.captureDependencyChoice(current,choice);
  assert.ok(action);
  assert.equal(await action.save(choice,'owned-incompatible'),false);
  assert.equal(await action.save(dependencyChoice('forged'),'owned-compatible'),false);
  assert.equal(updates.length,0);
  assert.equal(await action.save(choice,'owned-compatible'),true);
  assert.equal(updates.length,1);
  assert.deepEqual(updates[0],{method:'POST',path:'/workspace/17/dependency-choices',token:native.token,
    body:{rootSourcePackageId:'owned-book',importJobId:'owned-job',revision:'1',selectedSourcePackageId:'owned-compatible'}});
  f.setScope({...native,nativeRole:'RO'});
  assert.equal(action.isCurrent(),false);
  assert.deepEqual(f.controller.dependencyChoicesFor(current),[]);
  assert.equal(await action.save(choice,'owned-compatible'),false);
  assert.equal(updates.length,1);
});

test('a stale dependency write requires an explicit reread and never retries the selection',async()=>{
  const initial=dependencyChoice(), updated=dependencyChoice('2');
  let current=initial;
  let postCount=0;
  const stale={statusCode:409,error:'original_workspace_dependency_choice_stale'};
  const f=fixture(call=>{
    if(call.path==='/workspace/17/dependency-choices'){
      if(call.method==='GET')return {choices:[current]};
      if(++postCount===1)throw stale;
      return {};
    }
    return normal(call,choiceRows());
  },{...scope(),workspaceNumber:'17',nativeRole:'RW'});
  await f.controller.connect();
  const row=f.controller.rows('Booklet').find(row=>row.sourcePackageId==='owned-book');
  const action=f.controller.captureDependencyChoice(row,initial);
  await assert.rejects(action.save(initial,'owned-compatible'),error=>error===stale);
  assert.deepEqual(f.controller.dependencyChoicesFor(row),[]);
  assert.equal(await action.save(initial,'owned-compatible'),false);
  assert.deepEqual(f.calls.filter(call=>call.path.endsWith('/dependency-choices')).map(call=>call.method),['GET','POST']);
  current=updated;
  assert.equal(await action.reread(),updated);
  assert.equal(await action.save(initial,'owned-compatible'),false);
  assert.equal(await action.save(updated,'owned-compatible'),true);
  assert.deepEqual(f.calls.filter(call=>call.method==='POST').map(call=>call.body.revision),['1','2']);
});

test('old dependency reads and writes cannot update a replacement session or workspace',async()=>{
  const firstGet=pending();
  const firstWrite=pending(), writeEntered=pending();
  const choice=dependencyChoice();
  let first=true;
  const native={...scope(),workspaceNumber:'17',nativeRole:'RW'};
  const f=fixture(call=>{
    if(call.path==='/workspace/17/dependency-choices' && call.method==='GET'){
      if(first){first=false;return firstGet.promise;}
      return {choices:[choice]};
    }
    if(call.method==='POST'){writeEntered.resolve();return firstWrite.promise;}
    if(call.path.endsWith('/files'))return normal(call,choiceRows());
    return overview(call.path.endsWith('/b')?'b':'a');
  },native);
  await f.controller.connect();
  f.setScope({...scope('b','new-token'),workspaceNumber:'18',nativeRole:'RO'});
  await f.controller.connect();
  firstGet.resolve({choices:[choice]});
  await firstGet.promise;
  assert.equal(f.controller.canWrite,false);
  assert.ok(f.controller.files.every(row=>!f.controller.dependencyChoicesFor(row).length));
  assert.equal(f.calls.filter(call=>call.path==='/workspace/18/dependency-choices').length,0);

  f.setScope(native);
  await f.controller.connect();
  const row=f.controller.rows('Booklet').find(row=>row.sourcePackageId==='owned-book');
  const action=f.controller.captureDependencyChoice(row,choice);
  const saving=action.save(choice,'owned-compatible');
  await writeEntered.promise;
  f.setScope({...native,token:'replacement-token'});
  await f.controller.connect();
  const calls=f.calls.length;
  firstWrite.resolve({});
  assert.equal(await saving,false);
  assert.equal(action.isCurrent(),false);
  assert.equal(await action.reread(),null);
  assert.equal(f.calls.length,calls);
  assert.ok(f.controller.files.some(row=>f.controller.dependencyChoicesFor(row).length));
});

test('discovery only starts for a visible rejected native root and does not delay the ordinary catalog',async()=>{
  const discovery=pending();
  let rows=[
    file('ordinary-book','Booklet/ordinary.xml','Booklet'),
    {...file('rejected-unit','Unit/rejected.xml','Unit'),status:'rejected'}
  ];
  const f=fixture(call=>call.path.endsWith('/dependency-choices')?discovery.promise:normal(call,rows),
    {...scope(),workspaceNumber:'17',nativeRole:'RW'});
  await f.controller.connect();
  assert.ok(f.calls.every(call=>!call.path.endsWith('/dependency-choices')));
  rows=[...rows,{...file('rejected-syscheck','SysCheck/rejected.xml','SysCheck'),status:'rejected'}];
  await f.controller.refresh();
  assert.equal(f.controller.loadingFiles,false);
  assert.equal(f.controller.files.length,3);
  assert.equal(f.calls.filter(call=>call.path.endsWith('/dependency-choices')).length,1);
  discovery.resolve({choices:[]});
});

test('an accepted dependency mutation remains pending until its owned Files refresh settles',async()=>{
  const catalog=pending(), entered=pending();
  const choice=dependencyChoice();
  let accepted=false;
  const f=fixture(call=>{
    if(call.path.endsWith('/dependency-choices')){
      if(call.method==='GET')return {choices:[choice]};
      accepted=true;
      return {};
    }
    if(accepted && call.path.endsWith('/files')){
      entered.resolve();
      return catalog.promise;
    }
    return normal(call,choiceRows());
  },{...scope(),workspaceNumber:'17',nativeRole:'RW'});
  await f.controller.connect();
  const row=f.controller.rows('Booklet').find(row=>row.sourcePackageId==='owned-book');
  const action=f.controller.captureDependencyChoice(row,choice);
  let settled=false;
  const save=action.save(choice,'owned-compatible').then(result=>{settled=true;return result;});
  await entered.promise;
  assert.equal(f.controller.loadingFiles,true);
  assert.equal(settled,false);
  catalog.resolve(normal({path:'/files'},[file('owned-book','Booklet/owned.xml','Booklet')]));
  assert.equal(await save,true);
  assert.equal(f.controller.loadingFiles,false);
});
