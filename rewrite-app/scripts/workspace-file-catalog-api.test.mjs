import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {randomUUID,createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {Pool} from 'pg';
import test from 'node:test';
import {raceWithSmokeDeadline} from './smoke-deadline.mjs';
import {workspaceZip} from './workspace-zip-fixture.mjs';
import {createFirstSliceServices,createWorkspaceSourcePackageReferenceRevision,matchesWorkspaceDependencyRevision} from '@testcenter-rewrite-app/application';
import {createInMemoryFirstSliceRepository} from '@testcenter-rewrite-app/memory-store';
import {applyWorkspaceDefinitions,definitionChoice,workspaceDefinitionChoices}
  from '../packages/application/dist/packages/application/src/workspace-definition-choice.js';

test('physical definitions require one complete, scoped assembly and the exact live sources',()=>{
  const scope={tenantId:'tenant',workspaceId:'workspace'};
  const source=(sourcePackageId,fileName)=>({...scope,sourcePackageId,fileName,status:'accepted',
    mediaType:fileName.endsWith('.xml')?'application/xml':'application/octet-stream',sourceDocument:'unchanged'});
  const root=source('root','Booklet/book.xml'),unit=source('unit','units/unit.xml'),selected=source('selected','path/a.voud');
  const current=[root,unit,selected];
  const {rootSourcePackageId,...edge}=definitionChoice(root,unit,'a.voud',selected);
  const event={...scope,actorId:'writer',subjectType:'source_package',subjectId:'snapshot',eventType:'source_package_assembled',
    activityEventId:'assembly',details:{assemblyMode:'workspace_dependencies',rootSourcePackageId,
      dependencySourcePackageIds:['selected'],sourcePackages:current.map(({sourcePackageId,fileName})=>({sourcePackageId,fileName})),
      originalDependencyChoice:edge}};
  const complete={...scope,actorId:'writer',subjectType:'import_job',subjectId:'job',eventType:'import_job_completed',
    activityEventId:'completed',details:{rootSourcePackageId,sourcePackageId:'snapshot',previousImportJobId:'failed',
      originalContentReleaseId:'release',contentReleaseId:null}};
  const events=[event,complete];
  const read=(records,files=current)=>workspaceDefinitionChoices(files,records).get('root');
  const revision=(activityEvents)=>createWorkspaceSourcePackageReferenceRevision({sourcePackages:current,activityEvents});
  assert.deepEqual(read(events),{rootSourcePackageId,...edge});
  assert.deepEqual(read([...events].reverse(),[...current].reverse()),read(events));
  const historical=structuredClone(event);
  delete historical.details.originalDependencyChoice.definitionRevision;
  assert.equal(read([historical,complete]),undefined);
  const records={sourcePackages:[{...root,status:'rejected'},unit,selected],activityEvents:[]};
  const guarded={kind:'complete',updatedSource:root,expectedDependencyRevision:createWorkspaceSourcePackageReferenceRevision(records),
    activityEvents:events,originalDependencyChoice:{definitionRevision:edge.definitionRevision}};
  assert.equal(matchesWorkspaceDependencyRevision(records,guarded),true);
  assert.equal(matchesWorkspaceDependencyRevision(records,{...guarded,expectedDependencyRevision:'obsolete'}),false);
  assert.equal(matchesWorkspaceDependencyRevision(records,{...guarded,activityEvents:[event]}),false);
  assert.equal(matchesWorkspaceDependencyRevision(records,{...guarded,originalDependencyChoice:{}}),false);
  assert.equal(matchesWorkspaceDependencyRevision(records,{...guarded,activityEvents:[historical,complete]}),false);
  const moved={sourcePackages:[...records.sourcePackages.slice(0,2),{...selected,fileName:'other/a.voud'}],activityEvents:[]};
  assert.equal(matchesWorkspaceDependencyRevision(moved,{...guarded,
    expectedDependencyRevision:createWorkspaceSourcePackageReferenceRevision(moved)}),false);
  for(const records of [[event],[event,event,complete],[event,complete,complete],[event,{...complete,actorId:'other'}],
    [event,{...complete,workspaceId:'different'}],[event,{...complete,details:{...complete.details,sourcePackageId:'different'}}],
    [{...event,subjectType:'import_job'},complete],[{...event,tenantId:'other'},complete],
    ...[{dependencySourcePackageIds:['other']},{sourcePackages:event.details.sourcePackages.slice(1)},
      {sourcePackages:[...event.details.sourcePackages,{sourcePackageId:'selected',fileName:'alternate/a.voud'}]},
      {originalDependencyChoice:{...edge,reference:'renamed.voud'}}].map(details=>[{...event,details:{...event.details,...details}},complete])
  ]){
    assert.equal(read(records),null);
    assert.notEqual(revision(records),revision(events));
  }
  for(const change of [{fileName:'other/a.voud'},{sourcePackageId:'alternate'},{mediaType:'text/plain'},
    {sourceDocument:'different'},{status:'rejected'},{workspaceId:'other'}]){
    assert.equal(read(events,[root,unit,{...selected,...change}]),null);
  }
});

test('a stale definition never assigns the last remaining namesake to its Booklet',()=>{
  const root={sourcePackageId:'book',fileType:'Booklet',totalSizeBytes:22,dependencies:[
    {relationship:'containsUnit',sourcePackageId:'unit'},{relationship:'isDefinedBy',sourcePackageId:'other'}]};
  const units=applyWorkspaceDefinitions({dependencySizesCalculated:true,items:[root]},new Map([['book',null]]));
  assert.equal(units.get('book'),null);
  assert.deepEqual(root.dependencies,[{relationship:'containsUnit',sourcePackageId:'unit'}]);
  assert.equal(root.totalSizeBytes,null);
});

test('workspace file preflight and reservation both reject an intervening source edit', async t => {
  for (const phase of ['before-snapshot', 'before-reservation']) await t.test(phase, async () => {
    const base = createInMemoryFirstSliceRepository(), stamp = '2026-10-22T12:00:00.000Z';
    const tenant = {tenantId:'owned-tenant',tenantKey:'owned',displayName:'Owned',status:'active',createdAt:stamp};
    const workspace = {workspaceId:'owned-workspace',tenantId:tenant.tenantId,workspaceKey:'owned',displayName:'Owned',status:'active',createdAt:stamp};
    await base.saveTenant(tenant); await base.saveWorkspace({tenantKey:'owned',workspaceKey:'owned',workspace});
    const source = {sourcePackageId:'owned-source',tenantId:tenant.tenantId,workspaceId:workspace.workspaceId,
      fileName:'owned.xml',mediaType:'application/xml',contentStructure:null,status:'uploaded',uploadedAt:stamp,
      sourceDocument:'<Booklet><Metadata><Id>OLD</Id></Metadata><Units><Unit id="U"/></Units></Booklet>'};
    const changed = {...source,sourceDocument:source.sourceDocument.replace('OLD','CONCURRENT')};
    await base.saveSourcePackage(source);
    let changedOnce = false, reservations = 0;
    const change = async () => {if (!changedOnce) {changedOnce=true; await base.saveSourcePackage(changed);}};
    const repository = {...base,
      listSourcePackagesByWorkspace:async(...args)=>{
        if (phase==='before-snapshot') await change();
        return base.listSourcePackagesByWorkspace(...args);
      },
      reserveSourcePackageReplacement:async input=>{
        reservations++; if (phase==='before-reservation') await change();
        return base.reserveSourcePackageReplacement(input);
      }
    };
    const services = createFirstSliceServices({repository,xmlSchemaProfile:'legacy-compatibility'});
    await assert.rejects(services.contentIntake.replaceWorkspaceFile({tenantKey:'owned',workspaceKey:'owned',
      sourcePackageId:source.sourcePackageId,mediaType:'application/xml',sourceDocument:source.sourceDocument}),
      error=>error.errorCode==='source_package_replacement_conflict');
    assert.equal(changedOnce,true);
    assert.equal(reservations,phase==='before-snapshot'?0:1);
    assert.deepEqual(await base.listSourcePackagesByWorkspace(tenant.tenantId,workspace.workspaceId),[changed]);
    assert.deepEqual(await base.listWorkspaceActivityEventsByWorkspace(tenant.tenantId,workspace.workspaceId),[]);
    assert.deepEqual(await base.listImportJobsByWorkspace(tenant.tenantId,workspace.workspaceId),[]);
    assert.deepEqual(await base.listContentReleasesByWorkspace(tenant.tenantId,workspace.workspaceId),[]);
  });
});

test('the file view binds the workspace without reading releases, runs or source bodies',async()=>{
  const base=createInMemoryFirstSliceRepository(),stamp='2026-10-22T12:00:00.000Z';
  const unexpected=[];
  const repository=new Proxy(base,{get(target,key){
    if(['listSourcePackagesByWorkspace','listImportJobsByWorkspace','listContentReleasesByWorkspace',
      'listParticipantSessionsByWorkspace','listTestRunsByWorkspace'].includes(key)){
      return async()=>{unexpected.push(key);return [];};
    }
    return Reflect.get(target,key);
  }});
  const {workspaceAdminRead}=createFirstSliceServices({repository,xmlSchemaProfile:'legacy-compatibility'});
  const workspaceKey='shared';
  for(const tenantKey of ['one','two']){
    const tenant={tenantId:'tenant-'+tenantKey,tenantKey,displayName:tenantKey,status:'active',createdAt:stamp};
    const workspace={workspaceId:'workspace-'+tenantKey,tenantId:tenant.tenantId,workspaceKey,displayName:tenantKey,status:'active',createdAt:stamp};
    await base.saveTenant(tenant);
    await base.saveWorkspace({tenantKey,workspaceKey,workspace});
    assert.deepEqual(await workspaceAdminRead.getWorkspaceFileContext({tenantKey,workspaceKey}),{tenant,workspace});
  }
  const first=await workspaceAdminRead.getWorkspaceFileContext({tenantKey:'one',workspaceKey});
  assert.equal(first.workspace.workspaceId,'workspace-one');
  await assert.rejects(workspaceAdminRead.getWorkspaceFileContext({tenantKey:'one',workspaceKey:'absent'}),
    error=>error.errorCode==='workspace_not_found');
  await assert.rejects(workspaceAdminRead.getWorkspaceFileContext({tenantKey:'absent',workspaceKey}),
    error=>error.errorCode==='tenant_not_found');
  assert.deepEqual(unexpected,[]);
});

test('file deletion follows only the matching imports and still protects linked sessions and runs', async () => {
  const base = createInMemoryFirstSliceRepository();
  const stamp = '2026-10-22T12:00:00.000Z';
  const scope = {tenantKey: 'files', workspaceKey: 'owned'};
  const ids = {tenantId: 'tenant', workspaceId: 'workspace'};
  await base.saveTenant({tenantId: ids.tenantId, tenantKey: scope.tenantKey, displayName: 'Files', status: 'active', createdAt: stamp});
  await base.saveWorkspace({...scope, workspace: {...ids, workspaceKey: scope.workspaceKey, displayName: 'Owned',
    status: 'active', createdAt: stamp}});
  const file = {...ids, mediaType: 'text/plain',
    status: 'accepted', uploadedAt: stamp, contentStructure: null, sourceDocument: 'resource'};
  for (const id of ['unrelated', 'queued', 'linked', 'loose']) {
    await base.saveSourcePackage({...file, sourcePackageId: id, fileName: 'Resource/' + id + '.txt'});
    if (id === 'loose') continue;
    await base.saveImportJob({...ids, importJobId: id + '-job', sourcePackageId: id, createdAt: stamp,
      status: id === 'queued' ? 'queued' : 'completed', finishedAt: id === 'queued' ? null : stamp, diagnostics: []});
    if (id === 'queued') continue;
    await base.saveContentRelease({...ids, importJobId: id + '-job', contentReleaseId: id + '-release',
      status: id === 'linked' ? 'superseded' : 'active', createdAt: stamp, releaseLabel: id, activatedAt: stamp});
  }
  const calls = [];
  const repository = {
    ...base,
    async listContentReleasesByWorkspace(...args) {
      calls.push('releases');
      return base.listContentReleasesByWorkspace(...args);
    },
    async listParticipantSessionsByWorkspace() {
      calls.push('sessions');
      return [{...ids, participantSessionId: 'session', contentReleaseId: 'linked-release', status: 'launched'}];
    },
    async listTestRunsByWorkspace() {
      calls.push('runs');
      return [{...ids, testRunId: 'run', contentReleaseId: 'linked-release', status: 'running'}];
    }
  };
  const {workspaceAdminRead, contentIntake} = createFirstSliceServices({repository, xmlSchemaProfile: 'legacy-compatibility'});
  const input = id => ({...scope, sourcePackageId: id, confirmation: 'Resource/' + id + '.txt'});
  const blockers = result => result.blockingDependencies.map(row => row.dependencyId).sort();
  for (const [id, dependencies, expectedReads] of [
    ['linked', ['run', 'session'], ['releases', 'runs', 'sessions']],
    ['queued', ['queued-job'], ['releases']],
    ['loose', [], []]
  ]) {
    const readiness = await workspaceAdminRead.getSourcePackageDeletionReadiness(input(id));
    assert.deepEqual(blockers(readiness), dependencies);
    assert.equal(readiness.canDelete, !dependencies.length);
    assert.deepEqual(calls.splice(0).sort(), expectedReads);
    const deletion = contentIntake.deleteSourcePackage(input(id));
    if (dependencies.length) {
      await assert.rejects(deletion, error => {
        assert.equal(error.errorCode, 'source_package_delete_blocked');
        assert.deepEqual(blockers(error.details), dependencies);
        return true;
      });
    } else {
      assert.equal((await deletion).sourcePackageId, id);
    }
    assert.deepEqual(calls.splice(0).sort(), expectedReads);
  }
  assert.equal(await base.getSourcePackageById('loose'), null);
  assert.ok(await base.getSourcePackageById('linked'));
  assert.ok(await base.getContentReleaseById('unrelated-release'));
});

test('a first-upload reservation rejects a changed workspace without orphan files or audit entries',async()=>{
  const base=createInMemoryFirstSliceRepository(),stamp='2026-10-22T12:00:00.000Z';
  const tenant={tenantId:'upload-tenant',tenantKey:'owned',displayName:'Owned',status:'active',createdAt:stamp};
  const workspace={workspaceId:'upload-workspace',tenantId:tenant.tenantId,workspaceKey:'owned',displayName:'Owned',status:'active',createdAt:stamp};
  await base.saveTenant(tenant);await base.saveWorkspace({tenantKey:'owned',workspaceKey:'owned',workspace});
  const concurrent={sourcePackageId:'other-source',tenantId:tenant.tenantId,workspaceId:workspace.workspaceId,
    fileName:'Resource/other.txt',mediaType:'text/plain',sourceDocument:'other',contentStructure:null,status:'accepted',uploadedAt:stamp};
  let reservations=0;
  const repository={...base,reserveWorkspaceFileUpload:async input=>{
    reservations++;await base.saveSourcePackage(concurrent);return base.reserveWorkspaceFileUpload(input);
  }};
  const services=createFirstSliceServices({repository,xmlSchemaProfile:'legacy-compatibility'});
  await assert.rejects(services.contentIntake.uploadWorkspaceFile({tenantKey:'owned',workspaceKey:'owned',
    fileName:'new.txt',mediaType:'text/plain',sourceDocument:'new'}),error=>error.errorCode==='workspace_file_upload_conflict');
  assert.equal(reservations,1);
  assert.deepEqual(await base.listSourcePackagesByWorkspace(tenant.tenantId,workspace.workspaceId),[concurrent]);
  assert.deepEqual(await base.listWorkspaceActivityEventsByWorkspace(tenant.tenantId,workspace.workspaceId),[]);
  assert.deepEqual(await base.listImportJobsByWorkspace(tenant.tenantId,workspace.workspaceId),[]);
  assert.deepEqual(await base.listContentReleasesByWorkspace(tenant.tenantId,workspace.workspaceId),[]);
});

test('workspace reservations retain byte-identical JSON revisions for large sources and every escape boundary', () => {
  const body = 'data:application/zip;base64,' + 'aB2/'.repeat(32_768);
  const sources = [body, body + '\n', body + '"', body + '\\', body + '\ud800', body + '💾',
    body + '\u001f', body + '\0', 'short', '', null].map((sourceDocument, index) => ({
    sourcePackageId: 'member-' + index.toString().padStart(2, '0'),
    fileName: 'Resource/"\\\nÄ' + index + '.zip',
    mediaType: 'application/zip',
    sourceDocument,
    status: 'accepted'
  }));
  const calculate = sourcePackages =>
    createWorkspaceSourcePackageReferenceRevision({sourcePackages, activityEvents: []});
  const expected = sourcePackages => 'sha256:' + createHash('sha256')
    .update(JSON.stringify({sourcePackages, activityEvents: []})).digest('hex');
  for (const group of [[], ...sources.map(source => [source]), sources]) {
    assert.equal(calculate([...group].reverse()), expected(group));
  }
  const original = calculate(sources);
  sources[0].sourceDocument = body.slice(0, -1) + 'b';
  assert.notEqual(calculate(sources), original);
  assert.equal(calculate(sources), expected(sources));
});

test('the revision tracks whether a missing physical replacement was ever published',()=>{
  const sourcePackages=[{sourcePackageId:'first',fileName:'Unit/first.xml',status:'accepted'}];
  const replaced={eventType:'source_package_replaced',activityEventId:'replace',subjectId:'first',
    details:{replacementMode:'workspace_file',replacementSourcePackageId:'second'}};
  const failed={eventType:'import_job_failed',activityEventId:'fail',details:{rootSourcePackageId:'second'}};
  const completed={eventType:'import_job_completed',activityEventId:'done',details:{rootSourcePackageId:'second'}};
  const revision=(...activityEvents)=>createWorkspaceSourcePackageReferenceRevision({sourcePackages,activityEvents});
  assert.notEqual(revision(replaced,failed),revision(replaced,failed,completed));
  assert.equal(revision(replaced,failed,completed),revision(completed,replaced,failed));
});

test('historical rejected roster replacements remain in revision history without shadowing the named file', async () => {
  const repository = createInMemoryFirstSliceRepository();
  const stamp = '2026-10-22T12:00:00.000Z';
  const scope = { tenantKey: 'owned', workspaceKey: 'owned' };
  const tenant = { tenantId: 'owned-tenant', tenantKey: scope.tenantKey, displayName: 'Owned', status: 'active', createdAt: stamp };
  const workspace = { workspaceId: 'owned-workspace', tenantId: tenant.tenantId, workspaceKey: scope.workspaceKey,
    displayName: 'Owned', status: 'active', createdAt: stamp };
  await repository.saveTenant(tenant);
  await repository.saveWorkspace({ ...scope, workspace });
  const accepted = { sourcePackageId: 'owned-roster', workspaceId: workspace.workspaceId, tenantId: tenant.tenantId,
    fileName: 'Testtakers/owned.xml', status: 'accepted', uploadedAt: stamp, contentStructure: null, mediaType: 'application/xml',
    sourceDocument: '<Testtakers><Metadata/><Group id="owned"><Login name="kept" mode="monitor"/></Group></Testtakers>' };
  const failed = { ...accepted, sourcePackageId: 'failed-replacement', status: 'rejected',
    sourceDocument: '<Testtakers><Metadata/><Group id="owned"><Login name="wrong"><Booklet>MISSING</Booklet></Login></Group></Testtakers>' };
  const otherRejected = { ...failed, sourcePackageId: 'separate-failed-import', fileName: 'Testtakers/separate.xml' };
  for (const source of [accepted, failed, otherRejected]) await repository.saveSourcePackage(source);
  await repository.saveWorkspaceActivityEvent({ activityEventId: 'owned-replacement', tenantId: tenant.tenantId,
    workspaceId: workspace.workspaceId, eventType: 'source_package_replaced', actorId: null,
    subjectType: 'source_package', subjectId: accepted.sourcePackageId, occurredAt: stamp, summary: 'Owned roster replacement',
    details: { replacementMode: 'workspace_file', replacedSourcePackageId: accepted.sourcePackageId,
      replacementSourcePackageId: failed.sourcePackageId } });
  const { workspaceAdminRead, contentIntake } = createFirstSliceServices({ repository, xmlSchemaProfile: 'legacy-compatibility' });
  const fileIds = async input => (await workspaceAdminRead.getWorkspaceFileCatalog(input)).items.map(file => file.sourcePackageId).sort();
  const visible = [accepted.sourcePackageId, otherRejected.sourcePackageId].sort();
  assert.deepEqual(await fileIds(scope), visible);
  assert.deepEqual(await fileIds({ ...scope, original: { includeDependencies: true } }), visible);
  const detail = await workspaceAdminRead.getSourcePackageDetail({ ...scope, sourcePackageId: failed.sourcePackageId });
  assert.equal(detail.sourcePackage.status, 'rejected');
  const download = await workspaceAdminRead.downloadSourcePackage({ ...scope, sourcePackageId: failed.sourcePackageId });
  assert.equal(Buffer.from(download.dataBase64, 'base64').toString('utf8'), failed.sourceDocument);
  await contentIntake.deleteSourcePackage({ ...scope, sourcePackageId: accepted.sourcePackageId, confirmation: accepted.fileName });
  assert.deepEqual(await fileIds(scope), [otherRejected.sourcePackageId]);
});

const kinds=['memory','file','sqlite',...(process.env.FIRST_SLICE_STORE==='postgres'?['postgres']:[])];
async function withCatalogServer(kind,profile,run,uiVersion){
  const folder=await mkdtemp(join(tmpdir(),'owned-file-catalog-'));
  const schema='owned_catalog_'+randomUUID().replaceAll('-','');
  let pool,server;
  const close=async()=>{
    if(server&&server.exitCode===null&&server.signalCode===null){
      const closed=new Promise(done=>server.once('close',done));server.kill('SIGTERM');
      await raceWithSmokeDeadline(closed,10000,()=>{server.kill('SIGKILL');throw Error('Owned file catalog shutdown timed out.');});
    }
  };
  const pg=kind==='postgres'?new URL(process.env.FIRST_SLICE_POSTGRES_URL):null;
  pg?.searchParams.set('options','-c search_path='+schema);
  try{
    if(pg){pool=new Pool({connectionString:process.env.FIRST_SLICE_POSTGRES_URL});await pool.query('CREATE SCHEMA "'+schema+'"');}
    const module=pathToFileURL(resolve('apps/api/dist/apps/api/src/index.js')).href;
    const start=async()=>{
      server=spawn(process.execPath,['--input-type=module','-e',`import{createProductionApiServer}from ${JSON.stringify(module)};
        const server=await createProductionApiServer();server.listen(0,'127.0.0.1',()=>process.send({port:server.address().port}));
        process.once('SIGTERM',()=>server.close(()=>process.exit(0)));`],{
        stdio:['ignore','ignore','inherit','ipc'],env:{...process.env,FIRST_SLICE_STORE:kind,
          FIRST_SLICE_FILE:join(folder,'owned.json'),FIRST_SLICE_SQLITE_FILE:join(folder,'owned.sqlite'),
          ...(pg?{FIRST_SLICE_POSTGRES_URL:pg.toString()}:{}),FIRST_SLICE_BOOTSTRAP_DEMO:'true',
          ...(uiVersion?{FIRST_SLICE_ORIGINAL_UI_VERSION:uiVersion}:{}),
          FIRST_SLICE_OPERATOR_AUTH_REQUIRED:'true',FIRST_SLICE_PROOF_OF_WORK_SCOPES:'',FIRST_SLICE_XML_SCHEMA_PROFILE:profile}});
      const port=await raceWithSmokeDeadline(new Promise((done,reject)=>{
        server.once('message',message=>done(message.port));server.once('error',reject);
        server.once('exit',()=>reject(Error('Owned file catalog API exited during startup.')));
      }),20000,()=>{throw Error('Owned file catalog API startup timed out.');});
      return 'http://127.0.0.1:'+port;
    };
    let base=await start(),token;
    const api=async(path,body,method=body===undefined?'GET':'POST',status=200,credential=token)=>{
      const response=await fetch(base+path,{method,headers:{...(credential?{authorization:'Bearer '+credential}:{}),
        ...(body===undefined?{}:{'content-type':'application/json'})},...(body===undefined?{}:{body:JSON.stringify(body)})});
      const value=await response.json();assert.equal(response.status,status,method+' '+path+': '+JSON.stringify(value));return value;
    };
    token=(await api('/api/v1/admin/auth/sign-in',{username:'demo-admin',password:'demo-admin-password'})).sessionToken;
    const player='<html><script type="application/ld+json">'+JSON.stringify({
      $schema:'https://raw.githubusercontent.com/verona-interfaces/metadata/master/verona-module-metadata.json',
      id:'catalog-player',version:'1.2.9',specVersion:'6.0',metadataVersion:'2.0',type:'player',
      name:[{lang:'en',value:'English Player'},{lang:'de',value:'Eigener Player'}],description:[{lang:'de',value:'Beschreibung'}]
    })+'</script><script>private-player-body</script></html>';
    const user=async(name,role,accessMode,workspaceKey='owned-files')=>{
      await api('/api/v1/admin/users',{username:name,password:'Owned-file-password-9!',roleAssignments:[{
        role,tenantKey:'demo-tenant',workspaceKey,...(accessMode?{accessMode}:{})
      }]},'POST',201);
      let session=(await api('/api/v1/admin/auth/sign-in',{username:name,password:'Owned-file-password-9!'})).sessionToken;
      await api('/api/v1/admin/auth/password',{password:'Changed-file-password-9!'},'POST',200,session);
      return(await api('/api/v1/admin/auth/sign-in',{username:name,password:'Changed-file-password-9!'})).sessionToken;
    };
    const restart=async()=>{await close();base=await start();return base;};
    return await run({base,api,token,user,player,restart});
  }finally{
    await close();
    if(pool){await pool.query('DROP SCHEMA "'+schema+'" CASCADE');await pool.end();}
    await rm(folder,{recursive:true,force:true});
  }
}

for(const kind of kinds)for(const version of ['19.0','19.2'])test(kind+': native IQB ZIP collisions retain both sources and use the observed folder traversal '+version,async()=>
  withCatalogServer(kind,'original-19',async({base,api,user,restart,player})=>{
    const workspaceKey='zip-branches';
    const target='/api/v1/tenants/demo-tenant/workspaces/'+workspaceKey;
    await api('/api/v1/tenants/demo-tenant/workspaces',{workspaceKey,displayName:'Archive branches'},'POST',201);
    const writer=await user('zip-branches-writer','workspace_admin','read_write',workspaceKey);
    const reader=await user('zip-branches-reader','workspace_admin','read_only',workspaceKey);
    const context=await fetch(base+target+'/original-administration',{headers:{AuthToken:writer}});
    assert.equal(context.status,200);
    const {workspaceId}=await context.json();
    const push=async(name,bytes,actor,status)=>{
      const body=new FormData();
      body.append('fileforvo[]',new Blob([bytes],{type:'application/zip'}),name);
      const response=await fetch(base+'/workspace/'+workspaceId+'/file',{method:'POST',headers:{AuthToken:actor},body});
      assert.equal(response.status,status);
      return status===201?response.json():null;
    };
    const current=async(name)=>{
      const response=await fetch(base+'/workspace/'+workspaceId+'/file/Resource/'+name,{headers:{AuthToken:reader}});
      assert.equal(response.status,200);
      return Buffer.from(await response.arrayBuffer());
    };
    const expected=new Map();
    const cases=[
      {paths:['a','b']},{paths:['b','a']},{paths:['p/a','p/b']},
      {paths:['right','left'],first:['left/',Buffer.alloc(0)]},
      {paths:['right','left'],first:['left/seed.voud',Buffer.from('other content')]}
    ];
    for(const [i,{paths,first}]of cases.entries()){
      const file='definition-'+i+'.voud',archive='branches-'+i+'.zip';
      const definitions=paths.map(path=>[path+'/'+file,Buffer.from('content '+path)]);
      const [winner,content]=definitions[first?1:0];
      const members=first?[first,...definitions]:definitions;
      const zip=workspaceZip(members,{deflate:true});
      await push(archive,zip,reader,403);
      const report=await push(archive,zip,writer,201);
      const overwritten=Object.keys(report).filter(path=>report[path].warning?.some(w=>w.includes('overwritten')));
      assert.deepEqual(overwritten,[archive+'_Extract/'+winner]);
      const other=definitions.find(([path])=>path!==winner)[0];
      assert.deepEqual(report[archive+'_Extract/'+other],version==='19.2'?{warning:['Resource is never used']}:[]);
      assert.deepEqual(await current(file),content);
      expected.set(file,content);
      const audit=(await api(target+'/activity-events?limit=500')).items.map(x=>x.activityEvent)
        .filter(row=>row.details.archiveFileName===archive);
      const entries=members.filter(([path])=>!path.endsWith('/'));
      assert.equal(audit.length,entries.length);
      for(const [path,bytes] of entries){
        const event=audit.find(row=>row.details.archiveEntryName===path);
        assert.equal(event.details.archiveSha256,createHash('sha256').update(zip).digest('hex'));
        const id=event.details.replacementSourcePackageId??event.subjectId;
        const stored=await fetch(base+target+'/source-packages/'+id+'/download',{headers:{Authorization:'Bearer '+writer}});
        assert.equal(stored.status,200);
        assert.deepEqual(Buffer.from(await stored.arrayBuffer()),bytes);
      }
    }
    const unit=label=>'<Unit xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" '+
      'xsi:noNamespaceSchemaLocation="https://w3id.org/iqb/spec/unit-xml/17.6">'+
      '<Metadata><Id>ZIP.ATTACHMENT</Id><Label>'+label+'</Label></Metadata>'+
      '<Definition player="catalog-player@1.2.9">owned</Definition>'+
      '<BaseVariables><Variable id="v2" type="attachment" format="capture-image" /></BaseVariables></Unit>';
    const zip=workspaceZip([['catalog-player-1.2.9.html',player],['a/unit.xml',unit('A')],['b/unit.xml',unit('B')]]);
    const uploaded=await push('units.zip',zip,writer,201);
    const attachment='`1` attachment(s) requested.';
    assert.deepEqual(uploaded['units.zip_Extract/b/unit.xml'],version==='19.2'
      ?{warning:['Unit is never used'],info:[attachment]}:[]);
    assert.deepEqual(uploaded['units.zip_Extract/a/unit.xml'],{
      info:[attachment],warning:['Unit is never used','File of name `unit.xml` did already exist and was overwritten.']
    });
    if(kind!=='memory')base=await restart();
    for(const [name,bytes] of expected)assert.deepEqual(await current(name),bytes);
  },version));

for(const kind of kinds)test(kind+': native Unit metadata is optional for SysChecks and Booklets but the definition is required',async()=>
  withCatalogServer(kind,'original-19',async({base,api,user,player,restart})=>{
    const workspaceKey='external-unit-metadata';
    const target='/api/v1/tenants/demo-tenant/workspaces/'+workspaceKey;
    await api('/api/v1/tenants/demo-tenant/workspaces',{workspaceKey,displayName:'External metadata'},'POST',201);
    const writer=await user('metadata-writer','workspace_admin','read_write',workspaceKey);
    const admin=await fetch(base+target+'/original-administration',{headers:{AuthToken:writer}});
    assert.equal(admin.status,200);
    const {workspaceId}=await admin.json();
    const path='/workspace/'+workspaceId;
    const doc=(type,spec,id,body,reference='')=>'<'+type+' xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" '+
      'xsi:noNamespaceSchemaLocation="https://w3id.org/iqb/spec/'+spec+'">'+
      '<Metadata><Id>'+id+'</Id><Label>External metadata</Label>'+reference+'</Metadata>'+body+'</'+type+'>';
    const unit=doc('Unit','unit-xml/17.6','META.UNIT',
      '<DefinitionRef player="catalog-player@1.2.9">task.voud</DefinitionRef>', '<Reference>task.vomd</Reference>');
    const check=doc('SysCheck','testcenter-syscheck-xml/18.0','META.CHECK','<Config unit="META.UNIT" skipnetwork="true"/>');
    const booklet=doc('Booklet','testcenter-booklet-xml/18.0','META.BOOK','<Units><Unit id="META.UNIT" label="Task"/></Units>');
    const send=async(rows,expected)=>{
      const body=new FormData();
      for(const [name,value]of rows)body.append('fileforvo[]',new Blob([value]),name);
      const response=await fetch(base+path+'/file',{method:'POST',headers:{AuthToken:writer},body});
      const text=await response.text();
      assert.equal(response.status,expected,text);
      return JSON.parse(text);
    };
    const definition='{"type":"probe"}';
    await send([['catalog-player-1.2.9.html',player]],201);
    await send([['unit.xml',unit]],207);
    await send([['unit.xml',unit.replace('task.voud','task.vomd')]],207);
    assert.equal((await api(target+'/files')).totalCount,1);
    await send([['task.voud',definition],['unit.xml',unit],['check.xml',check],['booklet.xml',booklet]],201);
    if(kind!=='memory')base=await restart();
    const fetchUnit=async()=>{
      const reply=await fetch(base+path+'/sys-check/META.CHECK/unit-and-player');
      assert.equal(reply.status,200);
      const result=await reply.json();
      assert.equal(result.def,definition);
      assert.equal(result.player,player);
    };
    await fetchUnit();
    await send([['unit.xml',unit.replace('task.voud','missing.voud')]],207);
    await fetchUnit();
    const files=await api(target+'/files');
    assert.equal(files.totalCount,5);
    for(const name of ['Booklet/booklet.xml','SysCheck/check.xml']){
      const file=files.items.find(row=>row.fileName===name);
      assert.deepEqual(file.unresolvedReferences,[]);
      assert.deepEqual(file.dependencies.map(d=>d.relationship).sort(),['containsUnit','isDefinedBy','usesPlayer']);
    }
  }));

for(const kind of kinds)test(kind+': native SysCheck may arrive before its Unit without making missing content usable',async()=>
  withCatalogServer(kind,'original-19',async({base,api,user,player,restart})=>{
    const workspaceKey='pending-check';
    const target='/api/v1/tenants/demo-tenant/workspaces/'+workspaceKey;
    await api('/api/v1/tenants/demo-tenant/workspaces',{workspaceKey,displayName:'Check before Unit'},'POST',201);
    const writer=await user('late-writer','workspace_admin','read_write',workspaceKey);
    const reader=await user('late-reader','workspace_admin','read_only',workspaceKey);
    const native=async(route,expected,actor=reader,remove)=>{
      const response=await fetch(base+route,{method:remove?'DELETE':'GET',
        headers:{AuthToken:actor,...(remove?{'content-type':'application/json'}:{})},
        body:remove?JSON.stringify(remove):undefined});
      assert.equal(response.status,expected,route);
      return response.json();
    };
    const {workspaceId}=await native(target+'/original-administration',200,writer);
    const path='/workspace/'+workspaceId;
    const checkPath=path+'/sys-check/LATE.CHECK';
    const doc=(type,spec,id,body)=>'<'+type+' xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" '+
      'xsi:noNamespaceSchemaLocation="https://w3id.org/iqb/spec/'+spec+'">'+
      '<Metadata><Id>'+id+'</Id><Label>Owned check</Label></Metadata>'+body+'</'+type+'>';
    const check=doc('SysCheck','testcenter-syscheck-xml/18.0','LATE.CHECK','<Config unit="LATE.UNIT" savekey="owned"/>');
    const unit=doc('Unit','unit-xml/17.6','LATE.UNIT','<Definition player="catalog-player@1.2.9">owned</Definition>');
    const send=async(rows,expected,actor=writer)=>{
      const body=new FormData();
      for(const [name,value]of rows)body.append('fileforvo[]',new Blob([value],{type:name.endsWith('html')?'text/html':'application/xml'}),name);
      const response=await fetch(base+path+'/file',{method:'POST',headers:{AuthToken:actor},body});
      const text=await response.text();
      assert.equal(response.status,expected,text);
      return expected===403?null:JSON.parse(text);
    };
    const current=async()=>await (await fetch(base+path+'/file/SysCheck/late.xml',{headers:{AuthToken:reader}})).text();
    const sample=[['late.xml',check]];
    await send(sample,403,reader);
    assert.equal((await api(target+'/files')).totalCount,0);
    assert.deepEqual(await send(sample,201),{'late.xml':[]});
    const first=(await api(target+'/files')).items[0];
    assert.equal(first.fileName,'SysCheck/late.xml');
    assert.deepEqual(first.unresolvedReferences.map(row=>[row.relationship,row.candidateSourcePackageIds]),[['containsUnit',[]]]);
    assert.equal(await current(),check);
    if(kind!=='memory')base=await restart();
    assert.equal((await fetch(base+checkPath+'/unit-and-player')).status,404);
    const report=()=>fetch(base+checkPath+'/report',{method:'PUT',headers:{'content-type':'application/json'},
      body:JSON.stringify({keyPhrase:'owned',title:'Current unit'})});
    assert.equal((await report()).status,409);
    assert.deepEqual(await native(path+'/sys-check/reports/overview',200),[]);
    await send([['other.xml',check]],207);
    await send([['late-unit.xml',unit]],207);
    assert.equal((await api(target+'/files')).totalCount,1);
    await send([['catalog-player-1.2.9.html',player],['late-unit.xml',unit]],201);
    const resolved=(await api(target+'/files')).items.find(item=>item.sourcePackageId===first.sourcePackageId);
    assert.deepEqual(resolved.unresolvedReferences,[]);
    assert.deepEqual(resolved.dependencies.map(d=>d.relationship).sort(),['containsUnit','usesPlayer']);
    if(kind!=='memory')base=await restart();
    const playable=await fetch(base+checkPath+'/unit-and-player');
    assert.equal(playable.status,200);
    assert.equal((await playable.json()).def,'owned');
    await send([['late.xml',check.replace('LATE.UNIT','MISSING.UNIT')]],207);
    assert.equal(await current(),check);
    const removal=await native(path+'/files',207,writer,{f:['Unit/late-unit.xml']});
    assert.deepEqual(removal.deleted,[]);
    assert.deepEqual(removal.was_used,['Unit/late-unit.xml']);
    assert.equal((await fetch(base+checkPath+'/unit-and-player')).status,200);
    assert.equal((await report()).status,201);
    const saved=await native(path+'/sys-check/reports/overview',200);
    assert.deepEqual(saved.map(item=>[item.id,Number(item.count)]),[['LATE.CHECK',1]]);
  }));

for(const kind of kinds)for(const independent of [false,true])test(kind+': an exact transitive definition choice '+
  (independent?'isolates two Booklets sharing a Unit':'binds the refreshed path and rejects the stale selection atomically'),async()=>
  withCatalogServer(kind,'original-19',async({base,api,user,player,restart})=>{
    const xml=(type,id,body)=>'<'+type+' xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" '+
      'xsi:noNamespaceSchemaLocation="https://w3id.org/iqb/spec/'+(type==='Unit'?'unit-xml/17.6':'testcenter-booklet-xml/18.0')+'">'+
      '<Metadata><Id>'+id+'</Id><Label>Owned</Label></Metadata>'+body+'</'+type+'>';
    const workspaceKey='owned-guided-paths';
    const target='/api/v1/tenants/demo-tenant/workspaces/'+workspaceKey;
    await api('/api/v1/tenants/demo-tenant/workspaces',{workspaceKey,displayName:'Owned file paths'},'POST',201);
    const writer=await user('owned-paths-writer','workspace_admin','read_write',workspaceKey);
    const second=await user('owned-paths-second','workspace_admin','read_write',workspaceKey);
    const reader=await user('owned-paths-reader','workspace_admin','read_only',workspaceKey);
    const context=await fetch(base+target+'/original-administration',{headers:{AuthToken:writer}});
    assert.equal(context.status,200);
    const {workspaceId}=await context.json();
    const native=async(endpoint,expected,body,actor=writer)=>{
      const form=body instanceof FormData;
      const reply=await fetch(base+'/workspace/'+workspaceId+endpoint,{method:body===undefined?'GET':'POST',
        headers:{AuthToken:actor,...(form||body===undefined?{}:{'content-type':'application/json'})},
        body:form?body:JSON.stringify(body)});
      const text=await reply.text();
      assert.equal(reply.status,expected,endpoint+' '+text);
      return JSON.parse(text);
    };
    const upload=(name,source,status)=>{
      const form=new FormData();
      form.append('fileforvo[]',new Blob([source],{type:'application/xml'}),name);
      return native('/file',status,form);
    };
    const document=(value,mediaType='application/octet-stream')=>({
      mediaType,sourceDocument:'data:'+mediaType+';base64,'+Buffer.from(value).toString('base64')
    });
    const add=async(fileName,value,mediaType)=>(await api(target+'/source-packages',
      {fileName,...document(value,mediaType)},'POST',201,writer)).sourcePackage;
    const unit=await add('units/owned.xml',xml('Unit','OWNED.PATH',
      '<DefinitionRef player="catalog-player@1.2.9">Übung.voud</DefinitionRef>'),'application/xml');
    const module=await add('Resource/catalog-player-1.2.html',player,'text/html');
    const other=await add('other-origin/Übung.voud','owned definition');
    const chosen=await add('selected-origin/Übung.voud','owned definition');
    const booklet=xml('Booklet','OWNED.BOOK','<Units><Unit id="OWNED.PATH" label="Owned"/></Units>');
    const failed=await upload('book.xml',booklet,207);
    assert.ok(failed['book.xml'].error.some(message=>message.includes('matches multiple uploaded files')));
    const guide='/dependency-choices';
    const inventory=()=>Promise.all(['files','source-packages?limit=200','import-jobs?limit=200',
      'activity-events?limit=200','content-releases?limit=200'].map(path=>api(target+'/'+path)));
    const readChoice=async(selected)=>{
      const {choices}=await native(guide,200);
      assert.equal(choices.length,1);
      const [{rootSourcePackageId,importJobId,revision,dependencyReference,referencingFileName,candidates}]=choices;
      assert.equal(dependencyReference,'Übung.voud');
      assert.equal(referencingFileName,unit.fileName);
      assert.deepEqual(candidates,[other,selected].map(({sourcePackageId,fileName})=>({sourcePackageId,fileName,compatible:true})));
      return {rootSourcePackageId,importJobId,revision,selectedSourcePackageId:selected.sourcePackageId};
    };
    const draft=await readChoice(chosen);
    const replace=target+'/files/'+chosen.sourcePackageId+'/replacements';
    const changed=document('revised definition');
    const before=await inventory();
    assert.equal((await api(target+'/files',{fileName:'Übung.voud',...changed},'POST',409,writer)).error,'workspace_file_identifier_duplicate');
    await native(guide,403,draft,reader);
    await api(replace,changed,'POST',403,reader);
    assert.equal((await native(guide,409,{...draft,selectedSourcePackageId:module.sourcePackageId})).error,
      'original_workspace_dependency_choice_incompatible');
    assert.deepEqual(await inventory(),before);
    const fresh=(await api(replace,changed,'POST',201,second)).replacementSourcePackage;
    assert.notEqual(fresh.sourcePackageId,chosen.sourcePackageId);
    assert.equal(fresh.fileName,chosen.fileName);
    const snapshot=await inventory();
    assert.equal((await native(guide,409,draft)).error,'original_workspace_dependency_choice_stale');
    assert.deepEqual(await inventory(),snapshot);
    const retry=await readChoice(fresh);
    assert.notEqual(retry.revision,draft.revision);
    assert.equal(retry.importJobId,draft.importJobId);
    assert.equal(retry.rootSourcePackageId,draft.rootSourcePackageId);
    const result=await native(guide,200,retry);
    assert.deepEqual(await native(guide,200),{choices:[]});
    const [release]=(await api(target+'/content-releases')).items;
    assert.equal(release.contentRelease.contentReleaseId,result.contentReleaseId);
    assert.equal(release.contentRelease.status,'active');
    const activities=await api(target+'/activity-events?eventType=source_package_assembled');
    const event=activities.items.map(row=>row.activityEvent).find(row=>row.subjectId===result.sourcePackageId);
    assert.deepEqual(event.details.dependencySourcePackageIds,[fresh.sourcePackageId]);
    const ids=[unit.sourcePackageId,module.sourcePackageId,fresh.sourcePackageId];
    assert.deepEqual(event.details.sourcePackages.map(row=>row.sourcePackageId).sort(),[...ids,retry.rootSourcePackageId].sort());
    const files=(await api(target+'/files')).items;
    const root=files.find(row=>row.sourcePackageId===retry.rootSourcePackageId);
    assert.deepEqual(root.dependencies.map(row=>row.sourcePackageId).sort(),ids.sort());
    const retired=await inventory();
    assert.equal((await native(guide,409,retry)).error,'original_workspace_dependency_choice_stale');
    await api(target+'/source-packages/'+fresh.sourcePackageId,{confirmation:fresh.fileName},'DELETE',409,second);
    assert.deepEqual(await inventory(),retired);
    if(independent){
      const secondBook=xml('Booklet','NEXT.BOOK','<Units><Unit id="OWNED.PATH" label="Next"/></Units>');
      await upload('book2.xml',secondBook,207);
      const {choices:again}=await native(guide,200);
      assert.equal(again.length,1);
      assert.deepEqual(again[0].candidates,[other,fresh].map(({sourcePackageId,fileName})=>({
        sourcePackageId,fileName,compatible:true
      })));
      const secondDraft={rootSourcePackageId:again[0].rootSourcePackageId,importJobId:again[0].importJobId,
        revision:again[0].revision,selectedSourcePackageId:other.sourcePackageId};
      await native(guide,200,secondDraft);
      assert.deepEqual(await native(guide,200),{choices:[]});
    }
    const alternateUnit=xml('Unit','OTHER.PATH','<Definition player="catalog-player@1.2.9">only other</Definition>');
    await upload('other-unit.xml',alternateUnit,201);
    await upload('other.xml',xml('Booklet','OTHER.BOOK','<Units><Unit id="OTHER.PATH" label="Other"/></Units>'),201);
    const password='Owned-path-password-9!';
    // IQB accepts generated assignments which repeat the Booklet schema hint.
    // The participant roster's root schema still controls the entire import.
    const assignedBooklet=independent
      ? '<Booklet xmlns:spec="http://www.w3.org/2001/XMLSchema-instance" '+
        'spec:noNamespaceSchemaLocation="https://w3id.org/iqb/spec/testcenter-booklet-xml/18.0">OWNED.BOOK</Booklet>'
      : '<Booklet>OWNED.BOOK</Booklet>';
    await upload('path-people.xml','<Testtakers xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" '+
      'xsi:noNamespaceSchemaLocation="https://w3id.org/iqb/spec/testcenter-testtaker-xml/18.0">'+
      '<Metadata/><Group id="owned-paths" label="Owned paths">'+
      '<Login name="owned-path-person" pw="'+password+'" mode="run-hot-return">'+assignedBooklet+'<Booklet>OTHER.BOOK</Booklet>'+
      (independent?'<Booklet>NEXT.BOOK</Booklet>':'')+'</Login></Group></Testtakers>',201);
    const roster=(await api(target+'/activity-events?eventType=participant_roster_imported')).items[0].activityEvent.details;
    const assemblies=(await api(target+'/activity-events?eventType=source_package_assembled')).items;
    const rosterAssembly=assemblies.find(row=>row.activityEvent.subjectId===roster.sourcePackageId).activityEvent;
    assert.deepEqual(rosterAssembly.details.sourcePackages.map(row=>row.fileName).sort(),
      ['Booklet/book.xml',...(independent?['Booklet/book2.xml',other.fileName]:[]),'Booklet/other.xml','Unit/other-unit.xml','Testtakers/path-people.xml',unit.fileName,module.fileName,fresh.fileName].sort());
    const participant=async(path,status,body,access)=>{
      const reply=await fetch(base+path,{method:body===undefined?'GET':'PUT',headers:{
        ...(access?{AuthToken:access}:{}),...(body===undefined?{'X-Native-Unit-Protocol':'1'}:{'content-type':'application/json'})
      },body:JSON.stringify(body)});
      assert.equal(reply.status,status,reply.ok?path:(await reply.text()).slice(0,160));
      return reply.json();
    };
    const {token:person}=await participant('/session/login',200,{name:'owned-path-person',password});
    const testId=await participant('/test',201,{bookletName:'OWNED.BOOK'},person);
    assert.equal((await participant('/test/'+testId,200,undefined,person)).xml,booklet);
    const unitPath='/test/'+testId+'/unit/OWNED.PATH';
    const otherId=await participant('/test',201,{bookletName:'OTHER.BOOK'},person);
    assert.equal((await participant('/test/'+otherId+'/unit/OTHER.PATH',200,undefined,person)).definition,'only other');
    const secondId=independent?await participant('/test',201,{bookletName:'NEXT.BOOK'},person):null;
    const read=async()=>{
      if(independent)assert.equal((await participant('/test/'+secondId+'/unit/OWNED.PATH',200,undefined,person)).definition,'owned definition');
      assert.equal((await participant(unitPath,200,undefined,person)).definition,'revised definition');
      const unrelated=await fetch(base+'/test/'+otherId+'/unit/OWNED.PATH',{headers:{AuthToken:person,'X-Native-Unit-Protocol':'1'}});
      assert.equal(unrelated.status,404);
      const legacy=await fetch(base+unitPath,{headers:{AuthToken:person}});
      assert.equal(legacy.status,200);
      assert.equal((await legacy.json()).definition,'revised definition');
      const prior=await inventory();
      await api(target+'/source-packages/'+fresh.sourcePackageId,{confirmation:fresh.fileName},'DELETE',409,second);
      assert.deepEqual(await inventory(),prior);
    };
    await read();
    if(kind!=='memory'){
      base=await restart();
      assert.deepEqual(await native(guide,200),{choices:[]});
      await read();
    }
    const sourcePath=id=>target+'/source-packages/'+id;
    const readiness=async id=>(await api(sourcePath(id)+'/deletion-readiness')).deletionReadiness;
    assert.equal((await readiness(fresh.sourcePackageId)).canDelete,false);
    assert.equal((await readiness(other.sourcePackageId)).canDelete,!independent);
    await api(sourcePath(other.sourcePackageId),{confirmation:other.fileName},'DELETE',403,reader);
    const prior=await inventory();
    await api(sourcePath(other.sourcePackageId),{confirmation:other.fileName},'DELETE',independent?409:200,second);
    if(independent)assert.deepEqual(await inventory(),prior);
    await read();
    if(kind!=='memory'){
      base=await restart();
      await read();
    }
  }));

for(const kind of kinds)test(kind+': complete protected file catalog preserves bytes, metadata, read-only scope and immutable history',async t=>
  withCatalogServer(kind,'legacy-compatibility',async({base,api,token,user,player})=>{
    await api('/api/v1/tenants/demo-tenant/workspaces',{workspaceKey:'owned-files',displayName:'Owned files'},'POST',201);
    const scope='/api/v1/tenants/demo-tenant/workspaces/owned-files';
    const xml=(type,id,body='',metadata='')=>`<${type}><Metadata><Id>${id}</Id>${metadata}</Metadata>${body}</${type}>`;
    const unit=Buffer.concat([Buffer.from([255,254]),Buffer.from('<?xml version="1.0" encoding="UTF-16"?>'+
      xml('Unit','UNIT','<Definition player="catalog-player@1.2.9"><![CDATA[private-unit-body]]></Definition>',
        '<Label>  Aufgabe Ω  </Label><Description><![CDATA[  Authored <b>description</b>  ]]></Description>'),'utf16le')]);
    const fixtures=[
      ['people.xml',xml('Testtakers','PEOPLE','<Group id="group"><Login name="private-user" pw="private-password"><Booklet>BOOKLET#level:private-state</Booklet></Login></Group>')],
      ['booklet.xml',xml('Booklet','BOOKLET','<Units><Unit id="UNIT"/></Units>')],
      ['unit.xml','data:application/xml;base64,'+unit.toString('base64')],
      ['check.xml',xml('SysCheck','CHECK','<Config unit="UNIT"/>')],
      ['custom-player.html',player],['image.bin','data:application/octet-stream;base64,AP/+AA==']
    ];
    const created=[];
    for(const [fileName,sourceDocument]of fixtures)created.push((await api(scope+'/source-packages',{
      fileName,mediaType:fileName.endsWith('.html')?'text/html':fileName.endsWith('.bin')?'application/octet-stream':'application/xml',sourceDocument
    },'POST',201)).sourcePackage);
    await api(scope+'/files',undefined,'GET',401,null);
    const before=await api(scope+'/source-packages?limit=500');
    const activity=await api(scope+'/activity-events?limit=500');
    const catalog=await api(scope+'/files');assert.equal(catalog.totalCount,6);
    assert.equal(catalog.dependencySizesCalculated,true);
    const find=name=>catalog.items.find(item=>item.fileName===name);
    assert.equal(find('unit.xml').fileSizeBytes,unit.length);assert.equal(find('unit.xml').totalSizeBytes,unit.length);
    assert.equal(find('unit.xml').metadata.label,'  Aufgabe Ω  ');
    assert.equal(find('unit.xml').metadata.description,'  Authored <b>description</b>  ');
    assert.equal(find('booklet.xml').totalSizeBytes,Buffer.byteLength(fixtures[1][1])+unit.length+Buffer.byteLength(player));
    assert.equal(find('people.xml').metadata.participantCount,1);
    assert.equal(find('custom-player.html').metadata.identifier,'CATALOG-PLAYER-1.2');
    assert.equal(find('custom-player.html').metadata.label,'Eigener Player');
    assert.equal(find('image.bin').fileSizeBytes,4);
    const raw=JSON.stringify(catalog);
    for(const secret of ['private-user','private-password','private-state','private-unit-body','private-player-body',
      'sourceDocument','sourceText','contentStructure','data:application'])assert.ok(!raw.includes(secret),secret);
    assert.deepEqual(await api(scope+'/source-packages?limit=500'),before);
    assert.deepEqual(await api(scope+'/activity-events?limit=500'),activity);
    const download=await fetch(base+scope+'/source-packages/'+created[2].sourcePackageId+'/download',{
      headers:{authorization:'Bearer '+token}});
    assert.equal(download.status,200);assert.deepEqual(Buffer.from(await download.arrayBuffer()),unit);
    const readOnly=await user('owned-catalog-reader','workspace_admin','read_only');
    assert.deepEqual(await api(scope+'/files',undefined,'GET',200,readOnly),catalog);
    await api('/api/v1/tenants/demo-tenant/workspaces/demo-workspace/files',undefined,'GET',403,readOnly);
    const monitor=await user('owned-catalog-monitor','study_monitor');
    await api(scope+'/files',undefined,'GET',403,monitor);
    await t.test('native numeric files, dependency requests and downloads stay inside the workspace grant',async()=>{
      const requestOriginal=async(path,status,{method='GET',actor=readOnly,body,header='AuthToken'}={})=>{
        const response=await fetch(base+path,{method,headers:{
          ...(actor?{[header]:header==='Authorization'?'Bearer '+actor:actor}:{}),
          ...(body===undefined?{}:{'Content-Type':'application/json'})
        },...(body===undefined?{}:{body:JSON.stringify(body)})});
        if(response.status!==status)assert.equal(response.status,status,method+' '+path+' '+await response.text());
        assert.equal(response.headers.get('cache-control'),'private, no-store');
        return response;
      };
      const original=async(path,status,options)=>{
        const response=await requestOriginal(path,status,options);
        return status===200 ? response.json() : response.text();
      };
      const {workspaceId} = await original(scope+'/original-administration',200);
      const workspace='/workspace/'+workspaceId;
      const files=await original(workspace+'/files',200);
      assert.deepEqual(Object.values(files).flat().map(row=>row.name).sort(),fixtures.map(([name])=>name).sort());
      assert.ok(Object.values(files).flat().every(row=>row.dependencies.length===0));
      assert.equal(files.Testtakers[0].info.testtakers,1);
      assert.equal(files.Unit[0].size,unit.length);
      assert.equal(files.Unit[0].id,'UNIT');
      assert.equal(files.Unit[0].info.label,'  Aufgabe Ω  ');
      assert.equal(files.Unit[0].modificationTime,Math.floor(Date.parse(find('unit.xml').uploadedAt)/1000));
      assert.ok(files.Resource.some(row=>row.info.veronaVersion==='6.0'&&row.info.veronaModuleType==='player'));
      const graph=await original(workspace+'/files-dependencies',200,{
        method:'POST',body:{body:['booklet.xml',null,'booklet.xml','unknown.xml']}
      });
      assert.deepEqual(Object.keys(graph),['Booklet']);
      assert.deepEqual(graph.Booklet[0].dependencies,[
        {object_name:'unit.xml',relationship_type:'containsUnit'},
        {object_name:'custom-player.html',relationship_type:'usesPlayer'}
      ]);
      for(const payload of [JSON.stringify(files),JSON.stringify(graph)]){
        for(const secret of ['private-user','private-password','private-state','private-unit-body','private-player-body','sourcePackageId','sourceDocument']){
          assert.ok(!payload.includes(secret),secret);
        }
      }
      await original(workspace+'/files',401,{actor:null});
      await original(workspace+'/files',401,{header:'Authorization'});
      await original(workspace+'/files',403,{actor:'invalid-owned-admin-token'});
      await original(workspace+'/files',404,{actor:monitor});
      await original(workspace+'/files',403,{method:'DELETE',body:{f:['Unit/unit.xml']}});
      await original(workspace+'/files',405,{method:'PUT'});
      await original(workspace+'/files-dependencies',400,{method:'POST',body:{}});
      await original(workspace+'/files-dependencies',400,{method:'POST',body:{body:'booklet.xml'}});
      await api('/api/v1/tenants/demo-tenant/workspaces',{workspaceKey:'owned-empty-files',displayName:'Empty fixture'},'POST',201);
      const second=await user('owned-empty-reader','workspace_admin','read_only','owned-empty-files');
      const locator=await original('/api/v1/tenants/demo-tenant/workspaces/owned-empty-files/original-administration',200,{actor:second});
      const empty='/workspace/'+locator.workspaceId;
      assert.deepEqual(await original(empty+'/files',200,{actor:second}),[]);
      assert.deepEqual(await original(empty+'/files-dependencies',200,{method:'POST',actor:second,body:{body:[null]}}),[]);
      await original(empty+'/files',404);
      await original(workspace+'/files-dependencies',404,{method:'POST',actor:second,body:{body:['booklet.xml']}});
      const unitPath=workspace+'/file/Unit/unit.xml';
      const unitDownload=await requestOriginal(unitPath,200);
      assert.equal(unitDownload.headers.get('content-type'),'text/xml');
      assert.equal(unitDownload.headers.get('content-length'),String(unit.length));
      assert.match(unitDownload.headers.get('content-disposition'),/^attachment;.*filename="unit\.xml"/);
      assert.deepEqual(Buffer.from(await unitDownload.arrayBuffer()),unit);
      const binaryDownload=await requestOriginal(workspace+'/file/Resource/image.bin',200);
      assert.equal(binaryDownload.headers.get('content-type'),'application/octet-stream');
      assert.deepEqual(Buffer.from(await binaryDownload.arrayBuffer()),Buffer.from([0,255,254,0]));
      await original(unitPath,401,{actor:null});
      await original(unitPath,404,{actor:second});
      await original(unitPath,405,{method:'DELETE'});
      await original(workspace+'/file/Booklet/unit.xml',404);
      await original(workspace+'/file/Unit/%2Funit.xml',404);
      await original(workspace+'/file/Unit/%5Cunit.xml',404);
      await original(workspace+'/file/Unit/unit.xml%00',404);
      assert.deepEqual(await api(scope+'/source-packages?limit=500'),before);
      assert.deepEqual(await api(scope+'/activity-events?limit=500'),activity);
    });
    await t.test('a rejected native same-name Testtakers upload keeps the accepted roster available',async()=>{
      const workspaceKey='owned-roster-replace';
      const target='/api/v1/tenants/demo-tenant/workspaces/'+workspaceKey;
      await api('/api/v1/tenants/demo-tenant/workspaces',{workspaceKey,displayName:'Owned roster replacement'},'POST',201);
      const writer=await user('owned-roster-writer','workspace_admin','read_write',workspaceKey);
      const reader=await user('owned-roster-reader','workspace_admin','read_only',workspaceKey);
      const context=await fetch(base+target+'/original-administration',{headers:{AuthToken:reader}});
      assert.equal(context.status,200);
      const native='/workspace/'+(await context.json()).workspaceId;
      const name='owned-roster.xml';
      const path='/file/Testtakers/'+name;
      const roster=(login,booklet)=>xml('Testtakers','F29.ROSTER',
        '<Group id="F29.OWNED.GROUP" label="Owned"><Login name="'+login+'"'+
        (booklet?'><Booklet>'+booklet+'</Booklet></Login>':' mode="monitor-study"/>')+'</Group>');
      const request=async(endpoint,expected,actor=reader,options={})=>{
        const reply=await fetch(base+native+endpoint,{...options,headers:{AuthToken:actor}});
        assert.equal(reply.status,expected,endpoint);
        return reply;
      };
      const upload=async(files,expected,actor=writer)=>{
        const body=new FormData();
        for(const [name,source] of files)body.append('fileforvo[]',new Blob([source],{type:name.endsWith('.html')?'text/html':'application/xml'}),name);
        const reply=await request('/file',expected,actor,{method:'POST',body});
        if(expected===403)return reply.text();
        return reply.json();
      };
      const original=roster('retained','F29.OWNED.BOOK');
      const invalid=roster('wrong','F29.OWNED.MISSING');
      const correction=roster('corrected','F29.OWNED.BOOK');
      await upload([
        ['catalog-player-1.2.html',player],
        ['owned-unit.xml',xml('Unit','F29.OWNED.UNIT','<Definition player="catalog-player@1.2.9">Owned</Definition>')],
        ['owned-book.xml',xml('Booklet','F29.OWNED.BOOK','<Units><Unit id="F29.OWNED.UNIT"/></Units>')],
        [name,original]
      ],201);
      const accepted=await api(target+'/files',undefined,'GET',200,reader);
      const before=await (await request('/files',200)).json();
      assert.equal(await (await request(path,200)).text(),original);
      await upload([[name,correction]],403,reader);
      const report=await upload([[name,invalid]],207);
      assert.deepEqual(report[name].error,['Booklet `F29.OWNED.MISSING` not found for login `wrong`']);
      assert.deepEqual(await api(target+'/files',undefined,'GET',200,reader),accepted);
      assert.deepEqual(await (await request('/files',200)).json(),before);
      assert.equal(await (await request(path,200)).text(),original);

      // The canonical compatibility route can reproduce the revision history
      // left by native uploads before they had the dependency preflight.
      const originalId=accepted.items.find(file=>file.fileName==='Testtakers/'+name).sourcePackageId;
      const rejected=await api(target+'/files/'+originalId+'/replacements',
        {mediaType:'application/xml',sourceDocument:invalid},'POST',201,writer);
      assert.equal(rejected.replacementSourcePackage.status,'rejected');
      assert.equal(rejected.importJob.status,'failed');
      const history=target+'/source-packages/'+rejected.replacementSourcePackage.sourcePackageId;
      const deletion={confirmation:'Testtakers/'+name};
      await api(history,deletion,'DELETE',403,reader);
      await api(history,deletion,'DELETE',200,writer);
      await api(history,undefined,'GET',404,reader);
      assert.deepEqual(await api(target+'/files',undefined,'GET',200,reader),accepted);
      assert.deepEqual(await (await request('/files',200)).json(),before);
      assert.equal(await (await request(path,200)).text(),original);
      await upload([[name,correction]],201);
      assert.equal(await (await request(path,200)).text(),correction);
      const monitorOnly=roster('owned-monitor',null);
      await upload([[name,monitorOnly]],201);
      assert.equal(await (await request(path,200)).text(),monitorOnly);
    });
    await t.test('a native dependency choice repairs its persisted Booklet and creates the first native release',async()=>{
      const workspaceKey='owned-guided-first';
      const target='/api/v1/tenants/demo-tenant/workspaces/'+workspaceKey;
      await api('/api/v1/tenants/demo-tenant/workspaces',{workspaceKey,displayName:'Owned dependency choice'},'POST',201);
      const writer=await user('owned-guided-first-writer','workspace_admin','read_write',workspaceKey);
      const reader=await user('owned-guided-first-reader','workspace_admin','read_only',workspaceKey);
      const context=await fetch(base+target+'/original-administration',{headers:{AuthToken:writer}});
      assert.equal(context.status,200);
      const {workspaceId}=await context.json();
      const native='/workspace/'+workspaceId;
      const request=async(endpoint,expected,{method='GET',actor=writer,body}={})=>{
        const reply=await fetch(base+native+endpoint,{method,headers:{
          ...(actor?{AuthToken:actor}:{}),...(body instanceof FormData||body===undefined?{}:{'content-type':'application/json'})
        },...(body===undefined?{}:{body:body instanceof FormData?body:JSON.stringify(body)})});
        const text=await reply.text();
        assert.equal(reply.status,expected,method+' '+endpoint+' '+text);
        return JSON.parse(text);
      };
      const upload=async(files,status)=>{
        const form=new FormData();
        for(const [name,source] of files)form.append('fileforvo[]',new Blob([source],{type:name.endsWith('.html')?'text/html':'application/xml'}),name);
        return request('/file',status,{method:'POST',body:form});
      };
      const playerFile=(id,version)=>'<html><head><script type="application/ld+json">'+JSON.stringify({
        $schema:'https://raw.githubusercontent.com/verona-interfaces/metadata/master/verona-module-metadata.json',
        id,version,type:'player',specVersion:'6.0',name:[{lang:'de',value:'Owned'}]
      })+'</script></head></html>';
      const authoredBooklet=xml('Booklet','GUIDED.BOOKLET','<Units><Unit id="GUIDED.UNIT" alias="owned" label="Owned"/></Units>','<Label>Owned</Label>');
      await upload([
        ['valid-player.html',playerFile('guided-player','1.2.9')],
        ['guided-player-1.2.html',playerFile('different-player','3.1.0')],
        ['unit.xml',xml('Unit','GUIDED.UNIT','<Definition player="guided-player-1.2">Owned</Definition>','<Label>Owned</Label>')]
      ],201);
      const failed=await upload([['guided-booklet.xml',authoredBooklet]],207);
      assert.ok(failed['guided-booklet.xml'].error.length);
      const choicePath='/dependency-choices', listPath=target+'/content-releases';
      assert.deepEqual((await api(listPath)).items,[]);
      assert.equal((await request(choicePath,403,{actor:reader})).error,'original_workspace_read_only');
      const {choices}=await request(choicePath,200);
      assert.equal(choices.length,1);
      const [choice]=choices;
      const candidate=choice.candidates.find(row=>row.compatible);
      const alias=choice.candidates.find(row=>!row.compatible);
      assert.equal(candidate.fileName,'Resource/valid-player.html');
      assert.equal(alias.fileName,'Resource/guided-player-1.2.html');
      const selection={rootSourcePackageId:choice.rootSourcePackageId,importJobId:choice.importJobId,revision:choice.revision};
      assert.equal((await request(choicePath,409,{method:'POST',body:{...selection,selectedSourcePackageId:alias.sourcePackageId}})).error,
        'original_workspace_dependency_choice_incompatible');
      const requestBody={...selection,selectedSourcePackageId:candidate.sourcePackageId};
      const committed=await request(choicePath,200,{method:'POST',body:requestBody});
      const [release]=(await api(listPath)).items;
      assert.equal(release.contentRelease.contentReleaseId,committed.contentReleaseId);
      assert.equal(release.contentRelease.status,'active');
      assert.equal(release.contentRelease.releaseLabel,'Live workspace files');
      const root=(await api(target+'/files')).items.find(file=>file.sourcePackageId===choice.rootSourcePackageId);
      assert.equal(root.status,'accepted');
      assert.equal((await api(target+'/import-jobs/'+choice.importJobId)).importJobDetail.importJob.status,'failed');
      assert.deepEqual(await request(choicePath,200),{choices:[]});
      assert.equal((await request(choicePath,409,{method:'POST',body:requestBody})).error,'original_workspace_dependency_choice_stale');
      assert.deepEqual((await api(listPath)).items,[release]);
    });
    await t.test('guided native replacements target the newest draft and keep name operations on the published file',async()=>{
      const workspaceKey='owned-guided-replacement';
      const scope='/api/v1/tenants/demo-tenant/workspaces/'+workspaceKey;
      await api('/api/v1/tenants/demo-tenant/workspaces',{workspaceKey,displayName:'Owned replacement choices'},'POST',201);
      const writer=await user('owned-guided-replacement-writer','workspace_admin','read_write',workspaceKey);
      const reader=await user('owned-guided-replacement-reader','workspace_admin','read_only',workspaceKey);
      const context=await fetch(base+scope+'/original-administration',{headers:{AuthToken:reader}});
      assert.equal(context.status,200);
      const native='/workspace/'+(await context.json()).workspaceId;
      const request=async(endpoint,status,{actor=writer,method='GET',body}={})=>{
        const multipart=body instanceof FormData;
        const response=await fetch(base+native+endpoint,{method,headers:{AuthToken:actor,
          ...body!==undefined&&!multipart?{'Content-Type':'application/json'}:{}},
          ...(body===undefined?{}:{body:multipart?body:JSON.stringify(body)})});
        const text=await response.text();
        assert.equal(response.status,status,method+' '+endpoint+' '+text);
        return endpoint.startsWith('/file/')?text:JSON.parse(text);
      };
      const upload=async(rows,status)=>{
        const form=new FormData();
        for(const [name,bytes] of rows)form.append('fileforvo[]',new Blob([bytes]),name);
        return request('/file',status,{method:'POST',body:form});
      };
      const book=(unit,label)=>xml('Booklet','REPLACE.BOOKLET','<Units><Unit id="'+unit+'"/></Units>','<Label>'+label+'</Label>');
      const sys=(unit,label)=>xml('SysCheck','REPLACE.SYSCHECK','<Config unit="'+unit+'"/>','<Label>'+label+'</Label>');
      const oldUnit='REPLACE.PREVIOUS',newUnit='REPLACE.AMBIGUOUS';
      const existing=book(oldUnit,'Published'), first=book(newUnit,'First draft'), newest=book(newUnit,'Current draft');
      const publishedSys=sys(oldUnit,'Published SystemCheck'), rejectedSys=sys(newUnit,'Pending SystemCheck');
      const bookPath='Booklet/replace.xml',sysPath='SysCheck/replace-check.xml';
      await upload([
        ['original-player.html',player],
        ['previous.xml',xml('Unit',oldUnit,'<Definition player="catalog-player@1.2.9">Previous</Definition>')],
        ['replace.xml',existing],['replace-check.xml',publishedSys]
      ],201);
      const releases=await api(scope+'/content-releases');
      const catalog=async fileName=>(await api(scope+'/files',undefined,'GET',200,reader)).items.filter(row=>row.fileName===fileName);
      const [old]=await catalog(bookPath);
      const [oldSys]=await catalog(sysPath);
      assert.ok(old&&oldSys);
      await upload([
        ['ambiguous.xml',xml('Unit',newUnit,'<Definition player="catalog-player-1.2">Ambiguous</Definition>')],
        ['catalog-player-1.2.html',player.replace('catalog-player','unrelated-player').replace('1.2.9','3.1.0')]
      ],201);
      const choicesPath='/dependency-choices';
      const requestChoice=(choice,candidate,status,actor=writer)=>request(choicesPath,status,{method:'POST',actor,body:{
        rootSourcePackageId:choice.rootSourcePackageId,importJobId:choice.importJobId,revision:choice.revision,
        selectedSourcePackageId:choice.candidates.find(row=>row.compatible===candidate).sourcePackageId
      }});
      const rows=await upload([['replace.xml',first],['replace-check.xml',rejectedSys]],207);
      for(const row of Object.values(rows))assert.ok(row.error.some(message=>message.includes('matches multiple uploaded files')));
      const firstChoices=(await request(choicesPath,200)).choices;
      assert.deepEqual(firstChoices.map(choice=>choice.rootFileName).sort(),[bookPath,sysPath].sort());
      const oldChoice=firstChoices.find(choice=>choice.rootFileName===bookPath);
      const sysChoice=firstChoices.find(choice=>choice.rootFileName===sysPath);
      const drafts=await upload([['replace.xml',newest]],207);
      assert.ok(drafts['replace.xml'].error.some(message=>message.includes('matches multiple uploaded files')));
      const currentChoices=(await request(choicesPath,200)).choices;
      assert.equal(currentChoices.length,2);
      const current=currentChoices.find(choice=>choice.rootFileName===bookPath);
      assert.notEqual(current.rootSourcePackageId,oldChoice.rootSourcePackageId);
      assert.equal((await requestChoice(oldChoice,true,409)).error,'original_workspace_dependency_choice_stale');
      assert.equal((await requestChoice(current,false,409)).error,'original_workspace_dependency_choice_incompatible');
      assert.equal((await requestChoice(current,true,403,reader)).error,'original_workspace_read_only');
      await request(choicesPath,403,{actor:reader});
      assert.equal(await request('/file/'+bookPath,200,{actor:reader}),existing);
      assert.equal(await request('/file/'+sysPath,200,{actor:reader}),publishedSys);
      assert.deepEqual((await catalog(bookPath)).map(row=>row.status).sort(),['accepted','rejected','rejected']);
      assert.deepEqual(await api(scope+'/content-releases'),releases);
      const listing=await request('/files',200,{actor:reader});
      assert.deepEqual(listing.Booklet.map(row=>[row.name,row.info.label]),[['replace.xml','Published']]);
      assert.deepEqual(listing.SysCheck.map(row=>[row.name,row.info.label]),[['replace-check.xml','Published SystemCheck']]);
      const committed=await requestChoice(current,true,200);
      assert.equal(committed.rootSourcePackageId,current.rootSourcePackageId);
      assert.equal(await request('/file/'+bookPath,200,{actor:reader}),newest);
      assert.equal((await catalog(bookPath)).find(row=>row.status==='accepted').sourcePackageId,current.rootSourcePackageId);
      const oldBytes=await fetch(base+scope+'/files/'+old.sourcePackageId+'/download',{headers:{Authorization:'Bearer '+reader}});
      assert.equal(oldBytes.status,200);
      assert.equal(await oldBytes.text(),existing);
      assert.deepEqual(await api(scope+'/content-releases'),releases);
      assert.equal((await requestChoice(current,true,409)).error,'original_workspace_dependency_choice_stale');
      const removal=await request('/files',207,{method:'DELETE',body:{f:[sysPath]}});
      assert.deepEqual(removal.deleted,[sysPath]);
      await request('/file/'+sysPath,404,{actor:reader});
      assert.deepEqual(await catalog(sysPath).then(rows=>rows.map(row=>row.sourcePackageId)),[sysChoice.rootSourcePackageId]);
      assert.deepEqual((await request(choicesPath,200)).choices,[]);
    });
    await t.test('native mixed deletion preserves dependencies and reports Original paths',async()=>{
      const workspaceKey='owned-file-deletion';
      await api('/api/v1/tenants/demo-tenant/workspaces',{workspaceKey,displayName:'Owned deletion'},'POST',201);
      const scoped='/api/v1/tenants/demo-tenant/workspaces/'+workspaceKey;
      const writer=await user('owned-file-writer','workspace_admin','read_write',workspaceKey);
      const sources=[];
      for(const [fileName,mediaType,sourceDocument] of [
        ['writer-player.html','text/html',player],
        ['writer-unit.xml','application/xml',xml('Unit','WRITER-UNIT','<Definition player="catalog-player@1.2.9">owned</Definition>')],
        ['writer-booklet.xml','application/xml',xml('Booklet','WRITER-BOOKLET','<Units><Unit id="WRITER-UNIT"/></Units>')],
        ['writer-binary.bin','application/octet-stream','data:application/octet-stream;base64,AP/+AA==']
      ]){
        sources.push((await api(scoped+'/source-packages',{fileName,mediaType,sourceDocument},'POST',201)).sourcePackage);
      }
      const context=await fetch(base+scoped+'/original-administration',{headers:{AuthToken:writer}});
      assert.equal(context.status,200);
      const workspace='/workspace/'+(await context.json()).workspaceId;
      const remove=async(body,status=207,actor=writer,header='AuthToken')=>{
        const response=await fetch(base+workspace+'/files',{method:'DELETE',headers:{
          'Content-Type':'application/json',
          ...(actor?{[header]:header==='Authorization'?'Bearer '+actor:actor}:{})
        },body:JSON.stringify(body)});
        if(response.status!==status)assert.equal(response.status,status,await response.text());
        assert.equal(response.headers.get('cache-control'),'private, no-store');
        return status===207?response.json():response.text();
      };
      const selected=['Unit/writer-unit.xml','Resource/writer-binary.bin','not-a-path','Resource/../writer-player.html','Resource/absent'];
      await remove({f:selected},401,null);
      await remove({f:selected},401,writer,'Authorization');
      await remove({f:selected},404,readOnly);
      await remove({f:selected},404,token);
      await remove({},400);
      await remove({f:['Resource/writer-binary.bin',null]},400);
      assert.equal((await api(scoped+'/files')).totalCount,4);
      assert.deepEqual(await remove({f:selected}),{
        deleted:['Resource/writer-binary.bin'],did_not_exist:['Resource/absent'],not_allowed:['Resource/../writer-player.html'],
        was_used:['Unit/writer-unit.xml'],incorrect_path:['not-a-path'],error:[]
      });
      const chain=['Resource/writer-player.html','Unit/writer-unit.xml','Booklet/writer-booklet.xml'];
      assert.deepEqual(await remove({f:chain}),{
        deleted:chain,did_not_exist:[],not_allowed:[],was_used:[],incorrect_path:[],error:[]
      });
      assert.equal((await api(scoped+'/files')).totalCount,0);
      assert.deepEqual((await remove({f:chain})).did_not_exist,chain);
      const removed=await api(scoped+'/activity-events?limit=500&eventType=source_package_deleted');
      const deletedRows=removed.items.map(item=>item.activityEvent);
      assert.ok(deletedRows.every(row=>row.eventType==='source_package_deleted'));
      assert.deepEqual(deletedRows.map(row=>row.subjectId).sort(),sources.map(row=>row.sourcePackageId).sort());
      assert.equal((await api(scope+'/files')).totalCount,6);
    });
    await t.test('native multipart uploads validate in dependency order and keep exact bytes',async t=>{
      const workspaceKey='owned-native-upload';
      await api('/api/v1/tenants/demo-tenant/workspaces',{workspaceKey,displayName:'Owned native upload'},'POST',201);
      const scoped='/api/v1/tenants/demo-tenant/workspaces/'+workspaceKey;
      const writer=await user('owned-upload-writer','workspace_admin','read_write',workspaceKey);
      const reader=await user('owned-upload-reader','workspace_admin','read_only',workspaceKey);
      const context=await fetch(base+scoped+'/original-administration',{headers:{AuthToken:writer}});
      assert.equal(context.status,200);
      const workspace='/workspace/'+(await context.json()).workspaceId;
      const send=async(rows,status,actor=writer,header='AuthToken')=>{
        const form=new FormData();
        for(const [fileName,bytes,alias='fileforvo[]'] of rows){
          form.append(alias,new Blob([bytes],{type:'application/octet-stream'}),fileName);
        }
        form.append('ws','workspace');
        const response=await fetch(base+workspace+'/file',{method:'POST',headers:{
          ...(actor?{[header]:header==='Authorization'?'Bearer '+actor:actor}:{})
        },body:form});
        if(response.status!==status)assert.equal(response.status,status,await response.text());
        assert.equal(response.headers.get('cache-control'),'private, no-store');
        return status===201||status===207?response.json():response.text();
      };
      const raw=Buffer.from([0,255,254,0,13,10,0]);
      const good=[['raw.bin',raw]];
      await send(good,401,null);
      await send(good,401,writer,'Authorization');
      await send(good,403,reader);
      await send(good,404,readOnly);
      await send(good,404,token);
      await send([],403,reader);
      const empty=await fetch(base+workspace+'/file',{method:'POST',headers:{AuthToken:writer}});
      assert.equal(empty.status,400);
      assert.equal(await empty.text(),'No Upload File.');
      assert.equal(await send([],413),'Request size exceeds the maximum for post data!');
      assert.equal(await send([['bad.bin',raw,'other']],400),'No Upload File in fileforvo');
      await send([['not-a-zip.zip',raw],...good],400);
      assert.equal((await api(scoped+'/files')).totalCount,0);
      const beforeMalformed=await api(scoped+'/files');
      const bareRoot = Buffer.from('<SysCheck><Metadata><Id>RAW</Id></Metadata></SysCheck>', 'utf16le');
      const missingSignature = await send([
        ['raw-le.xml', bareRoot],
        ['raw.zip', workspaceZip([['raw-be.xml', Buffer.from(bareRoot).swap16()]])]
      ], 207);
      assert.deepEqual(missingSignature, {
        'raw-le.xml': {error: ['Error [9] in line 1: Char 0x0 out of allowed range',
          'Error [68] in line 1: StartTag: invalid element name']},
        'raw.zip_Extract/raw-be.xml': {error: ['Error [4] in line 1: Document is empty']}
      });
      assert.deepEqual(await api(scoped+'/files'),beforeMalformed);
      const utf32=(id,be=false,bom=false,declared=false)=>{
        const declaration=declared?'<?xml version="1.0" encoding="UTF-32'+(be?'BE':'LE')+'"?>':'';
        const data=(bom?'\uFEFF':'')+declaration+xml('SysCheck',id,'<Config skipnetwork="true"/>','<Label>Check</Label>');
        const out=Buffer.alloc(4*data.length);
        for(let i=0;i<data.length;i++)out.writeUInt32LE(data.charCodeAt(i),4*i);
        return be?out.swap32():out;
      };
      const emptyDocument={error:['Error [4] in line 1: Document is empty']};
      const conversionError={error:['Error [6003] in line 0: input conversion failed due to input error',
        'Error [1] in line 1: switching encoding: encoder error']};
      const rejected32=await send([
        ['little.xml',utf32('CHECK.LITTLE')],
        ['little-bom.xml',utf32('CHECK.BOM',false,true)],
        ['wide.zip',workspaceZip([
          ['big-bom.xml',utf32('CHECK.BIG',true,true)],
          ['declared.xml',utf32('CHECK.DECLARED',false,false,true)]
        ])]
      ],207);
      assert.deepEqual(rejected32,{
        'little.xml':conversionError,'little-bom.xml':emptyDocument,
        'wide.zip_Extract/big-bom.xml':emptyDocument,'wide.zip_Extract/declared.xml':conversionError
      });
      assert.deepEqual(await api(scoped+'/files'),beforeMalformed);
      const malformedWithInvalidByte=Buffer.concat([
        Buffer.from('<Unit><Metadata><Id>BROKEN'),Buffer.from([0xff]),Buffer.from('</Id></Unit>')
      ]);
      const malformed=await send([
        ['malformed.xml','<?xml version="1.0"?>\n<Unit>\n  <Metadata>\n</Unit>'],
        ['recoverable.xml','<Unit><Metadata><Id>BROKEN</Id></Metadata><Definition type=legacy/><BaseVariables><Variable type="attachment"/></BaseVariables></Unit>'],
        ['invalid-bytes.xml',malformedWithInvalidByte]
      ],207);
      assert.deepEqual(Object.keys(malformed),['malformed.xml','recoverable.xml','invalid-bytes.xml']);
      for(const [name,reason] of [['malformed.xml',/malformed XML near line 3: Opening and ending tag mismatch: "Metadata" != "Unit"/],
        ['recoverable.xml',/attribute "legacy" missed quot/]]){
        assert.deepEqual(Object.keys(malformed[name]),['error']);
        assert.equal(malformed[name].error.length,1);
        assert.match(malformed[name].error[0],reason);
      }
      assert.deepEqual(Object.keys(malformed['invalid-bytes.xml']),['error']);
      const encodingAndSyntax=malformed['invalid-bytes.xml'].error;
      assert.equal(encodingAndSyntax.length,2);
      assert.match(encodingAndSyntax[0],/invalid byte sequence for XML encoding 'UTF-8'/);
      assert.match(encodingAndSyntax[1],/malformed XML near line 1: Opening and ending tag mismatch: "Metadata" != "Unit"/);
      assert.deepEqual(await api(scoped+'/files'),beforeMalformed);
      const mixed=await send([
        ['booklet.xml',fixtures[1][1]],['unit.xml',unit],['custom-player.html',player],...good,
        ['invalid.xml','<unknown/>'],['../outside.bin',raw]
      ],207);
      assert.deepEqual(Object.keys(mixed),['custom-player.html','raw.bin','../outside.bin','unit.xml','booklet.xml','invalid.xml']);
      assert.ok(mixed['invalid.xml'].error.length);
      assert.ok(mixed['../outside.bin'].error.length);
      for(const name of ['custom-player.html','raw.bin','unit.xml','booklet.xml'])assert.ok(!mixed[name].error,name);
      assert.equal((await api(scoped+'/files')).totalCount,4);
      const download=async(type,name,actor=writer)=>{
        const response=await fetch(base+workspace+'/file/'+type+'/'+name,{headers:{AuthToken:actor}});
        assert.equal(response.status,200);return Buffer.from(await response.arrayBuffer());
      };
      assert.deepEqual(await download('Resource','raw.bin'),raw);
      assert.deepEqual(await download('Unit','unit.xml'),unit);
      // Resource names in native Unit references retain whitespace, even on replacement.
      const padded=xml('Unit','UNIT','<DefinitionRef player="catalog-player@1.2.9"> raw.bin </DefinitionRef>');
      const refused=await send([['unit.xml',padded]],207);
      assert.deepEqual(refused['unit.xml'].error,['Resource ` raw.bin ` not found']);
      assert.deepEqual(await download('Unit','unit.xml'),unit);
      assert.equal((await api(scoped+'/files')).totalCount,4);
      const releases=await api(scoped+'/content-releases?limit=500');
      assert.ok(releases.items.length>0,'The accepted Booklet produces a runtime from the earlier batch members.');
      const paths=await api(scoped+'/files');
      const old=paths.items.find(row=>row.fileName==='Resource/raw.bin').sourcePackageId;
      assert.ok((await send([['raw.bin','earlier'],['raw.bin','later']],201))['raw.bin'].warning.some(x=>x.includes('overwritten')));
      assert.equal((await download('Resource','raw.bin')).toString(),'later');
      const historical=await fetch(base+scoped+'/source-packages/'+old+'/download',{headers:{Authorization:'Bearer '+token}});
      assert.equal(historical.status,200);assert.deepEqual(Buffer.from(await historical.arrayBuffer()),raw);
      assert.deepEqual(await send([['single.bin',raw,'fileforvo']],201),{'single.bin':{warning:['Resource is never used']}});
      const sourceFixture=resolve('test-fixtures/original-testcenter/source-workspace-results/native-resource-catalog-http');
      const archiveInput=JSON.parse(readFileSync(join(sourceFixture,'inputs.json'))).find(row=>row.label==='current-translation');
      const archive=Buffer.from(readFileSync(join(sourceFixture,archiveInput.label+'.zip.base64'),'utf8').trim(),'base64');
      assert.equal(createHash('sha256').update(archive).digest('hex'),archiveInput.archiveSha256);
      const original=JSON.parse(readFileSync(join(sourceFixture,'observations.json'))).rows.find(row=>row.label===archiveInput.label);
      assert.deepEqual(await send([[archiveInput.name,archive]],201),original.value);

      await t.test('SysCheck prologs preserve catalog identity and uploaded bytes in loose files and ZIPs',async()=>{
        const check=id=>Buffer.from('<?style href="page?theme"?> <!-- note --><?data <Metadata><Id>FAKE</Id></Metadata>?>'+
          xml('SysCheck',id,'<Config skipnetwork="true"/>','<Label>Check</Label>'));
        const loose=check('CHECK.LOOSE'),packed=check('CHECK.PACKED');
        await send([['loose-check.xml',loose],['checks.zip',workspaceZip([['packed-check.xml',packed]])]],201);
        const catalog=await fetch(base+workspace+'/files',{headers:{AuthToken:reader}});
        const checks=(await catalog.json()).SysCheck;
        for(const [name,id,bytes] of [['loose-check.xml','CHECK.LOOSE',loose],['packed-check.xml','CHECK.PACKED',packed]]){
          assert.equal(checks.find(row=>row.name===name)?.id,id);
          assert.deepEqual(await download('SysCheck',name),bytes);
        }
      });

      await t.test('original multipart accepts BOM-less UTF-32BE and rejects conflicting signatures before replacement',async()=>{
        for(const declared of [false,true]){
          const name=declared?'declared-big.xml':'bare-big.xml';
          const bytes=utf32(declared?'CHECK.BIG.DECLARED':'CHECK.BIG.BARE',true,false,declared);
          await send([[name,bytes]],201);
          const before=await api(scoped+'/files');
          assert.deepEqual(await send([[name,utf32('CHECK.CONFLICT',true,true)]],207),{[name]:emptyDocument});
          assert.deepEqual(await api(scoped+'/files'),before);
          assert.deepEqual(await download('SysCheck',name),bytes);
        }
      });

      await t.test('original multipart reports unsigned wide XML with leading whitespace without replacing a file',async()=>{
        const name='bare-big.xml', prior=await download('SysCheck',name);
        const before=await api(scoped+'/files');
        const text=xml('SysCheck','CHECK.LEADING');
        const le=Buffer.from(' '+text,'utf16le');
        const wide=Buffer.concat([Buffer.from([10,0,0,0]),utf32('CHECK.LEADING')]);
        const missingTag=line=>({error:["Error [4] in line "+line+": Start tag expected, '<' not found"]});
        assert.deepEqual(await send([
          [name,le],['spaces.zip',workspaceZip([
            ['be.xml',Buffer.from(le).swap16()],['le32.xml',wide],['be32.xml',Buffer.from(wide).swap32()],
            ['crlf.xml',Buffer.from('\r\n'+text,'utf16le')],['tab.xml',Buffer.from('\t'+text,'utf16le')]
          ])]
        ],207),{
          [name]:missingTag(1),'spaces.zip_Extract/be.xml':emptyDocument,
          'spaces.zip_Extract/le32.xml':missingTag(2),'spaces.zip_Extract/be32.xml':emptyDocument,
          'spaces.zip_Extract/crlf.xml':missingTag(1),'spaces.zip_Extract/tab.xml':missingTag(1)
        });
        assert.deepEqual(await api(scoped+'/files'),before);
        assert.deepEqual(await download('SysCheck',name),prior);
      });

      await t.test('original multipart reports unsupported declaration labels on rejected XML before replacement',async()=>{
        const name='declared-big.xml', prior=await download('SysCheck',name);
        const before=await api(scoped+'/files');
        const declared=encoding=>'<?xml version="1.0" encoding="'+encoding+'"?>'+xml('SysCheck','CHECK.DECLARATION');
        const unsupported=encoding=>({error:['Error [32] in line 1: Unsupported encoding '+encoding]});
        assert.deepEqual(await send([
          [name,declared('ISO-6937')],['labels.zip',workspaceZip([
            ['other.xml',declared('UTF-9')],['lower.xml',declared('iso-6937')]
          ])]
        ],207),{
          [name]:unsupported('ISO-6937'),'labels.zip_Extract/other.xml':unsupported('UTF-9'),
          'labels.zip_Extract/lower.xml':unsupported('iso-6937')
        });
        assert.deepEqual(await api(scoped+'/files'),before);
        assert.deepEqual(await download('SysCheck',name),prior);
      });

      await t.test('declaration errors retain the reference line and never expose malformed or unbounded labels',async()=>{
        const before=await api(scoped+'/files');
        const doc=xml('SysCheck','CHECK.UNSUPPORTED');
        const rejected=await send([
          ['lines.xml','<?xml\r\nversion="1.0"\r\nencoding="UTF-9"?>'+doc],
          ['value.xml',"<?xml version='1.0' encoding=\n'ISO-6937'?>"+doc],
          ['path.xml','<?xml version="1.0" encoding="synthetic/private.xml"?>'+doc],
          ['long.xml','<?xml version="1.0" encoding="'+'SYNTHETIC'.repeat(10)+'"?>'+doc]
        ],207);
        assert.deepEqual(rejected['lines.xml'],{error:['Error [32] in line 3: Unsupported encoding UTF-9']});
        assert.deepEqual(rejected['value.xml'],{error:['Error [32] in line 2: Unsupported encoding ISO-6937']});
        assert.deepEqual(rejected['path.xml'],{error:['Unsupported XML encoding.',
          "Source package 'path.xml' contained malformed XML near line 1: xml declaration is not well-formed"]});
        assert.deepEqual(rejected['long.xml'],{error:['Unsupported XML encoding.']});
        assert.deepEqual(await api(scoped+'/files'),before);
      });

      await t.test('original multipart preserves whitespace and bytes for UTF-8 and signed UTF-16',async()=>{
        const utf8=Buffer.from(' \t\n'+xml('SysCheck','CHECK.UTF8.SPACE'));
        const utf16=Buffer.from('\uFEFF '+xml('SysCheck','CHECK.UTF16.SPACE'),'utf16le');
        await send([['space-utf8.xml',utf8],['space-utf16.xml',utf16]],201);
        assert.deepEqual(await download('SysCheck','space-utf8.xml'),utf8);
        assert.deepEqual(await download('SysCheck','space-utf16.xml'),utf16);
      });

      await t.test('file lists and dependency reads retain the report shape from the upload batch',async()=>{
        const definition=(id,name)=>xml('Unit',id,'<DefinitionRef player="catalog-player@1.2.9">'+name+'</DefinitionRef>');
        const paired='same-batch.voud',earlier='earlier.voud';
        await send([[earlier,'before']],201);
        const upload=await send([[paired,'with'],['paired.xml',definition('SAME.BATCH',paired)],
          ['earlier.xml',definition('LATER.BATCH',earlier)]],201);
        assert.deepEqual(upload[paired],[]);
        const expected={
          'loose-check.xml':[],'bare-big.xml':[],'single.bin':{warning:[]},
          'raw.bin':{warning:['File of name `raw.bin` did already exist and was overwritten.']},
          [paired]:[],[earlier]:{warning:[]},'paired.xml':{warning:[]},'earlier.xml':{warning:[]}
        };
        for(const graph of [false,true]){
          const response=await fetch(base+workspace+(graph?'/files-dependencies':'/files'),{
            method:graph?'POST':'GET',headers:{AuthToken:reader,'Content-Type':'application/json'},
            ...(graph?{body:JSON.stringify({body:Object.keys(expected)})}:{})
          });
          assert.equal(response.status,200);
          const files=Object.values(await response.json()).flat().filter(row=>Object.hasOwn(expected,row.name));
          assert.deepEqual(Object.fromEntries(files.map(row=>[row.name,row.report])),expected);
          for(const [name,target] of [['paired.xml',paired],['earlier.xml',earlier]]){
            const refs=files.find(row=>row.name===name).dependencies;
            assert.equal(refs.some(row=>row.relationship_type==='isDefinedBy'&&row.object_name===target),graph);
          }
        }
        assert.deepEqual(await download('Resource',paired,reader),Buffer.from('with'));
        assert.deepEqual(await download('Resource',earlier,reader),Buffer.from('before'));
        const canonical=await api(scoped+'/files',undefined,'GET',200,reader);
        assert.ok(canonical.items.every(file=>!Object.hasOwn(file,'originalUnusedWarning')));
      });

      await t.test('native removal after Unit replacement preserves the previous Booklet source and its canonical guard',async()=>{
        const oldPath='Resource/before.voud',currentPath='Resource/after.voud';
        const revision=name=>xml('Unit','SWITCH','<DefinitionRef player="catalog-player@1.2.9">'+name+'</DefinitionRef>');
        const book=xml('Booklet','SWITCH.BOOK','<Units><Unit id="SWITCH"/></Units>');
        const remove=async(path,actor=writer)=>{
          const response=await fetch(base+workspace+'/files',{method:'DELETE',headers:{AuthToken:actor,
            'Content-Type':'application/json'},body:JSON.stringify({f:[path]})});
          assert.equal(response.status,actor===reader?403:207);
          if(actor!==reader)return response.json();
        };
        await send([['before.voud','first'],['after.voud','second'],['switch.xml',revision('before.voud')],['switch-book.xml',book]],201);
        const current=async()=> (await api(scoped+'/files')).items.find(row=>row.fileName===oldPath);
        const originalId=(await current()).sourcePackageId;
        const history=scoped+'/source-packages/'+originalId;
        const readiness=async()=> (await api(history+'/deletion-readiness')).deletionReadiness;
        assert.deepEqual((await remove(oldPath)).was_used,[oldPath]);
        // The saved Booklet refers to the first revision, not the direct predecessor.
        await send([['switch.xml',revision('after.voud')]],201);
        await send([['switch.xml',revision('after.voud').replace('</Metadata>','<Label>Final</Label></Metadata>')]],201);
        await remove(oldPath,reader);
        assert.equal((await current()).sourcePackageId,originalId);
        const blockers=(await readiness()).blockingDependencies;
        assert.ok(blockers.length);
        await api(history,{confirmation:oldPath},'DELETE',409);
        assert.deepEqual((await remove(oldPath)).deleted,[oldPath]);
        assert.equal(await current(),undefined);
        const removals=await api(scoped+'/activity-events?eventType=workspace_file_removed');
        assert.equal(removals.items.length,1);
        assert.equal(removals.items[0].activityEvent.subjectId,originalId);
        assert.equal(removals.items[0].activityEvent.details.retainedAssemblyIds.length,1);
        assert.deepEqual((await remove(oldPath)).did_not_exist,[oldPath]);
        assert.deepEqual((await remove(currentPath)).was_used,[currentPath]);
        const activeId=(await api(scoped+'/files')).items.find(row=>row.fileName===currentPath).sourcePackageId;
        const repeat=async(expectedSourcePackageIds,status,accept='*/*')=>{
          const response=await fetch(base+workspace+'/files',{method:'DELETE',headers:{AuthToken:writer,
            Accept:accept,'Content-Type':'application/json'},body:JSON.stringify({f:[oldPath,currentPath],expectedSourcePackageIds})});
          assert.equal(response.status,status);
          return status===207||accept==='application/json'?response.json():response.text();
        };
        assert.deepEqual((await repeat([null,activeId],207)).was_used,[currentPath]);
        await repeat([null],400);
        assert.equal(await repeat([null,originalId],409),'The file selection has changed.');
        assert.deepEqual(await repeat([null,originalId],409,'application/json'),{
          error:'original_workspace_file_selection_stale',message:'The file selection has changed.'
        });
        assert.deepEqual((await readiness()).blockingDependencies,blockers);
        await api(history,{confirmation:oldPath},'DELETE',409);
        await send([['before.voud','third']],201);
        assert.notEqual((await current()).sourcePackageId,originalId);
        await repeat([null,activeId],409);
        await repeat([(await current()).sourcePackageId,originalId],409);
        assert.equal((await download('Resource','before.voud')).toString(),'third');
        const archived=await fetch(base+history+'/download',{headers:{Authorization:'Bearer '+token}});
        assert.equal(archived.status,200);
        assert.equal(await archived.text(),'first');
      });

      await t.test('deleting a reuploaded SysCheck never binds its earlier revision to the current Unit',async()=>{
        const unitPath='Unit/repeated.xml',checkPath='SysCheck/repeated-check.xml';
        const pair=[
          ['repeated.xml',xml('Unit','REPEATED','<Definition player="catalog-player@1.2.9">same</Definition>')],
          ['repeated-check.xml',xml('SysCheck','REPEATED.CHECK','<Config unit="REPEATED"/>')]
        ];
        const current=async()=>Object.fromEntries((await api(scoped+'/files')).items.map(file=>[file.fileName,file.sourcePackageId]));
        const readiness=async id=>(await api(scoped+'/source-packages/'+id+'/deletion-readiness')).deletionReadiness;
        const remove=async path=>{
          const response=await fetch(base+workspace+'/files',{method:'DELETE',headers:{AuthToken:writer,
            'Content-Type':'application/json'},body:JSON.stringify({f:[path]})});
          assert.equal(response.status,207);
          return response.json();
        };
        await send(pair,201);
        const first=await current();
        await send(pair,201);
        const second=await current();
        for(const path of [unitPath,checkPath]){
          assert.ok(first[path]&&second[path]);
          assert.notEqual(first[path],second[path]);
        }
        assert.deepEqual((await remove(unitPath)).was_used,[unitPath]);
        assert.deepEqual((await remove(checkPath)).deleted,[checkPath]);
        assert.equal((await current())[checkPath],undefined);
        const historical=await readiness(first[unitPath]);
        assert.equal(historical.canDelete,false);
        assert.ok(historical.blockingDependencies.some(row=>row.dependencyId===first[checkPath]));
        assert.deepEqual((await readiness(second[unitPath])).blockingDependencies,[]);
        assert.deepEqual((await remove(unitPath)).deleted,[unitPath]);
        assert.equal((await current())[unitPath],undefined);
        await api(scoped+'/source-packages/'+first[unitPath],{confirmation:unitPath},'DELETE',409);
      });

      await t.test('same-basename ZIP Units keep one overwrite warning on the current catalog revision',async()=>{
        const fileName='bestand.xml';
        const unitId='ZIP.UNIT';
        const unitRevision=(label,id=unitId)=>Buffer.from(xml('Unit',id,
          '<Definition player="catalog-player@1.2.9">owned</Definition>',`<Label>${label}</Label>`));
        const catalogUnits=async()=>{
          const response=await fetch(base+workspace+'/files',{headers:{AuthToken:reader}});
          assert.equal(response.status,200);
          assert.equal(response.headers.get('cache-control'),'private, no-store');
          return (await response.json()).Unit.filter(row=>row.name===fileName);
        };
        const hoverWarnings=async()=>{
          const catalog=await api(scoped+'/files',undefined,'GET',200,reader);
          const unit=catalog.items.find(row=>row.fileName==='Unit/'+fileName);
          return unit?.validationDiagnostics?.filter(row=>row.severity==='warning').map(row=>row.message)??[];
        };
        const first=['z-alpha/'+fileName,unitRevision('Alpha')];
        const second=['a-beta/'+fileName,unitRevision('Beta')];
        const seed=unitRevision('Initial');
        assert.deepEqual(await send([[fileName,seed]],201),{[fileName]:{warning:['Unit is never used']}});
        assert.deepEqual((await catalogUnits()).map(row=>row.report.warning),[[]]);
        assert.deepEqual(await hoverWarnings(),[]);
        assert.deepEqual(await download('Unit',fileName,reader),seed);

        const actualReports=[],expectedReports=[];
        const overwritten='File of name `'+fileName+'` did already exist and was overwritten.';
        for(const [zipName,members,activeLabel] of [['first.zip',[first,second],'Beta'],['reverse.zip',[second,first],'Alpha']]){
          const upload=[[zipName,workspaceZip(members,{deflate:true})]];
          await send(upload,403,reader);
          actualReports.push(await send(upload,201));
          expectedReports.push(Object.fromEntries(members.map(([path],index)=>[
            zipName+'_Extract/'+path,{warning:index===0?[overwritten]:['Unit is never used',overwritten]}
          ])));

          const events=await api(scoped+'/activity-events?limit=500&eventType=source_package_replaced');
          const replacements=events.items.map(row=>row.activityEvent.details).filter(row=>row.archiveFileName===zipName);
          assert.deepEqual(replacements.map(row=>row.archiveEntryName).sort(),members.map(([path])=>path).sort());
          for(const [path,bytes] of members){
            const id=replacements.find(row=>row.archiveEntryName===path).replacementSourcePackageId;
            const saved=await fetch(base+scoped+'/source-packages/'+id+'/download',{headers:{Authorization:'Bearer '+token}});
            assert.equal(saved.status,200);
            assert.deepEqual(Buffer.from(await saved.arrayBuffer()),bytes);
          }
          assert.deepEqual(await download('Unit',fileName),members[1][1]);
          assert.deepEqual(await download('Unit',fileName,reader),members[1][1]);

          const current=await catalogUnits();
          assert.deepEqual(current.map(row=>[row.id,row.info.label,row.report.warning]),[[unitId,activeLabel,[overwritten]]]);
          assert.deepEqual(await hoverWarnings(),[overwritten]);
          if(zipName==='first.zip'){
            assert.deepEqual(await send(upload,201),actualReports.at(-1));
            assert.deepEqual(await catalogUnits(),current);
            assert.deepEqual(await hoverWarnings(),[overwritten]);
            assert.deepEqual(await download('Unit',fileName,reader),members[1][1]);
          }
        }
        assert.deepEqual(actualReports,expectedReports);

        const otherId='ZIP.OTHER';
        const otherBytes=unitRevision('Other',otherId);
        const otherPath='new/'+fileName;
        const otherUpload=[['other.zip',workspaceZip([[otherPath,otherBytes]],{deflate:true})]];
        const current=await catalogUnits();
        const otherReportPath='other.zip_Extract/'+otherPath;
        const rejected=(await send(otherUpload,207))[otherReportPath];
        assert.match(rejected.error[0],/new file's ID .* differs from old one/);
        assert.deepEqual(rejected.warning,['Unit is never used']);
        assert.deepEqual(await catalogUnits(),current);
        assert.deepEqual(await hoverWarnings(),[overwritten]);
        assert.deepEqual(await download('Unit',fileName,reader),first[1]);

        const path='Unit/'+fileName;
        const deleted=await fetch(base+workspace+'/files',{method:'DELETE',
          headers:{AuthToken:writer,'Content-Type':'application/json'},body:JSON.stringify({f:[path]})});
        assert.equal(deleted.status,207);
        assert.deepEqual((await deleted.json()).deleted,[path]);
        assert.deepEqual(await catalogUnits(),[]);
        assert.deepEqual(await send(otherUpload,201),{[otherReportPath]:{warning:['Unit is never used']}});
        assert.deepEqual((await catalogUnits()).map(row=>[row.id,row.info.label,row.report.warning]),[[otherId,'Other',[]]]);
        assert.deepEqual(await hoverWarnings(),[]);
        assert.deepEqual(await download('Unit',fileName,reader),otherBytes);
      });
    });
    await t.test('a native Testtakers upload uses the saved choice for the repaired Booklet',async()=>{
      const workspaceKey='owned-guided-choice';
      await api('/api/v1/tenants/demo-tenant/workspaces',{workspaceKey,displayName:'Owned guided choice'},'POST',201);
      const scoped='/api/v1/tenants/demo-tenant/workspaces/'+workspaceKey;
      const writer=await user('owned-guided-writer','workspace_admin','read_write',workspaceKey);
      const native=async(method,path,status,body)=>{
        const headers={AuthToken:writer};
        if(body!==undefined && !(body instanceof FormData))headers['Content-Type']='application/json';
        const response=await fetch(base+path,{method,headers,
          body:body===undefined||body instanceof FormData?body:JSON.stringify(body)});
        const text=await response.text();
        assert.equal(response.status,status,method+' '+path+' '+text);
        return text;
      };
      const {workspaceId}=JSON.parse(await native('GET',scoped+'/original-administration',200));
      const workspace='/workspace/'+workspaceId;
      const upload=async(rows,status)=>{
        const form=new FormData();
        for(const [name,bytes] of rows)form.append('fileforvo[]',new Blob([bytes]),name);
        return JSON.parse(await native('POST',workspace+'/file',status,form));
      };
      const booklet=id=>xml('Booklet',id,'<Units><Unit id="GUIDE.UNIT"/></Units>');
      await upload([
        ['chosen.html',player],
        ['guide-unit.xml',xml('Unit','GUIDE.UNIT','<Definition player="catalog-player-1.2">Owned guide</Definition>')],
        ['origin.xml',booklet('GUIDE.ORIGIN')]
      ],201);
      const releases=await api(scoped+'/content-releases');
      const origin=releases.items.map(item=>item.contentRelease).find(release=>release.status==='active');
      assert.ok(origin);
      const {contentReleaseDetail}=await api(scoped+'/content-releases/'+origin.contentReleaseId);
      assert.ok(contentReleaseDetail.contentRelease.runtimeSnapshot.workspaceFilePublication);
      // The loose resolver sees the filename stem, while the Original catalog
      // uses the declared Player ID. Keep both files through the roster import.
      const alias=player.replace('"catalog-player"','"unrelated-player"').replace('"1.2.9"','"3.1.0"');
      await upload([['catalog-player-1.2.html',alias]],201);
      const repairedBooklet=booklet('GUIDE.REPAIRED');
      const report=await upload([['repair.xml',repairedBooklet]],207);
      assert.ok(report['repair.xml'].error.some(message=>message.includes('matches multiple uploaded files')));
      const guide=workspace+'/dependency-choices';
      const {choices}=JSON.parse(await native('GET',guide,200));
      assert.equal(choices.length,1);
      const {rootSourcePackageId,rootFileName,importJobId,revision,candidates}=choices[0];
      assert.equal(rootFileName,'Booklet/repair.xml');
      assert.deepEqual(candidates.map(({fileName,compatible})=>[fileName,compatible]).sort(),[
        ['Resource/catalog-player-1.2.html',false],['Resource/chosen.html',true]
      ]);
      const draft={rootSourcePackageId,importJobId,revision};
      const choice=fileName=>candidates.find(candidate=>candidate.fileName===fileName).sourcePackageId;
      await native('POST',guide,409,{...draft,selectedSourcePackageId:choice('Resource/catalog-player-1.2.html')});
      const repair=JSON.parse(await native('POST',guide,200,{...draft,selectedSourcePackageId:choice('Resource/chosen.html')}));
      assert.equal(repair.rootSourcePackageId,rootSourcePackageId);
      assert.equal(repair.contentReleaseId,origin.contentReleaseId);
      assert.deepEqual(await api(scoped+'/content-releases'),releases);
      assert.equal(await native('GET',workspace+'/file/Resource/catalog-player-1.2.html',200),alias);

      const password='Owned-guide-password-9!';
      await upload([['guide-people.xml','<Testtakers xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" '+
        'xsi:noNamespaceSchemaLocation="https://w3id.org/iqb/spec/testcenter-testtaker-xml/18.0">'+
        '<Metadata/><Group id="owned-guide" label="Owned guide">'+
        `<Login name="guide-person" pw="${password}" mode="run-hot-return"><Booklet>GUIDE.REPAIRED</Booklet></Login></Group></Testtakers>`]],201);
      const rosterActivity=await api(scoped+'/activity-events?eventType=participant_roster_imported');
      assert.equal(rosterActivity.items.length,1);
      const {importedCount,importJobId:rosterJobId,sourcePackageId:rosterPackageId}=rosterActivity.items[0].activityEvent.details;
      assert.equal(importedCount,1);
      const {importJobDetail}=await api(scoped+'/import-jobs/'+rosterJobId);
      assert.equal(importJobDetail.importJob.status,'completed');
      const assemblyEvents=await api(scoped+'/activity-events?eventType=source_package_assembled');
      const rosterAssembly=assemblyEvents.items.map(item=>item.activityEvent).find(event=>event.subjectId===rosterPackageId);
      assert.ok(rosterAssembly);
      assert.deepEqual(rosterAssembly.details.sourcePackages.map(member=>member.fileName).sort(),[
        'Booklet/repair.xml','Resource/chosen.html','Testtakers/guide-people.xml','Unit/guide-unit.xml'
      ]);
    });
    const replacement=await api(scope+'/source-packages/'+created[1].sourcePackageId+'/replacements',{
      fileName:'booklet.xml',mediaType:'application/xml',
      sourceDocument:xml('Booklet','BOOKLET','<Units><Unit id="UNIT"/></Units>','<Label>Geändert Ω</Label>')
    },'POST',201);
    assert.equal(replacement.importJob.status,'completed',JSON.stringify(replacement.importJob.diagnostics));
    assert.equal(replacement.stagedContentRelease?.runtimeSnapshot?.playerEntries?.find(
      entry=>entry.playerKey==='catalog-player@1.2.9')?.html,player,
      'A completed import must actually bind the requested Player HTML into the immutable runtime.');
    const current=await api(scope+'/files');
    assert.equal(current.totalCount,6,'Generated dependency assemblies and replaced revisions are not current loose files');
    assert.ok(!current.items.some(item=>item.sourcePackageId===created[1].sourcePackageId));
    assert.equal(current.items.find(item=>item.fileName==='booklet.xml').metadata.label,'Geändert Ω');
    const oldDownload=await fetch(base+scope+'/source-packages/'+created[1].sourcePackageId+'/download',{
      headers:{authorization:'Bearer '+token}});
    assert.equal(oldDownload.status,200);assert.equal(await oldDownload.text(),fixtures[1][1]);
    // The dedicated loose-file preflight retains the stored filename and
    // Source identity. The canonical replacement API above remains available.
    const replaceFile=id=>scope+'/files/'+id+'/replacements';
    let latest=replacement.replacementSourcePackage;
    const validDocument=xml('Booklet','booklet','<Units><Unit id="UNIT"/></Units>','<Label>Geschützt Ω</Label>');
    const replacementBytes=Buffer.concat([Buffer.from([255,254]),Buffer.from('<?xml version="1.0" encoding="UTF-16"?>'+validDocument,'utf16le')]);
    const validBody={mediaType:'application/xml',sourceDocument:'data:application/xml;base64,'+replacementBytes.toString('base64')};
    const snapshot=async()=>({files:await api(scope+'/files'),sources:await api(scope+'/source-packages?limit=500'),
      activity:await api(scope+'/activity-events?limit=500'),imports:await api(scope+'/import-jobs?limit=500'),
      releases:await api(scope+'/content-releases?limit=500')});
    const retained=await snapshot();
    await api(scope+'/files',{fileName:'readonly.txt',mediaType:'text/plain',sourceDocument:'x'},'POST',403,readOnly);
    await api(replaceFile(latest.sourcePackageId),validBody,'POST',401,null);
    await api(replaceFile(latest.sourcePackageId),validBody,'POST',403,readOnly);
    await api(replaceFile(latest.sourcePackageId),validBody,'POST',403,monitor);
    await api('/api/v1/tenants/demo-tenant/workspaces/demo-workspace/files/'+latest.sourcePackageId+'/replacements',validBody,'POST',404);
    for(const sourceDocument of [xml('Booklet','OTHER','<Units><Unit id="UNIT"/></Units>'),
      xml('Unit','BOOKLET','<Definition player="catalog-player@1.2.9"/>')]) {
      await api(replaceFile(latest.sourcePackageId),{...validBody,sourceDocument},'POST',409);
    }
    for(const body of [null,[],{...validBody,fileName:'renamed.xml'},
      {...validBody,contentStructure:{bookletEntries:[]}}, {...validBody,sourceDocument:null}, {...validBody,mediaType:7}]) {
      await api(replaceFile(latest.sourcePackageId),body,'POST',400);
    }
    const malformed=await api(replaceFile(latest.sourcePackageId),{...validBody,sourceDocument:'<Booklet><Metadata>'},'POST',400);
    assert.equal(malformed.error,'workspace_file_validation_failed');
    const entity=await api(replaceFile(latest.sourcePackageId),{...validBody,sourceDocument:
      '<!DOCTYPE Booklet [<!ENTITY private SYSTEM "file:///OWNED_PRIVATE_PATH">]><Booklet><Metadata><Id>BOOKLET</Id></Metadata></Booklet>'},'POST',400);
    assert.equal(entity.error,'workspace_file_validation_failed');
    const changedModule=player.replace('"catalog-player"','"Catalog-player"');
    const moduleProblem=await api(replaceFile(created[4].sourcePackageId),{mediaType:'text/html',sourceDocument:changedModule},'POST',409);
    assert.equal(moduleProblem.error,'workspace_file_module_id_mismatch');
    const invalidBytes=await api(replaceFile(created[5].sourcePackageId),{mediaType:'application/octet-stream',sourceDocument:'data:application/octet-stream;base64,%%%'},'POST',400);
    assert.equal(invalidBytes.error,'workspace_file_document_invalid');
    assert.deepEqual(await snapshot(),retained,'Rejected preflight must not reserve files, lineage, jobs or releases.');
    const protectedReplacement=await api(replaceFile(latest.sourcePackageId),validBody,'POST',201);
    assert.equal(protectedReplacement.importJob.status,'completed',JSON.stringify(protectedReplacement.importJob.diagnostics));
    assert.equal(protectedReplacement.replacementSourcePackage.fileName,'booklet.xml');
    const replacedDownload=await fetch(base+scope+'/source-packages/'+protectedReplacement.replacementSourcePackage.sourcePackageId+'/download',{headers:{authorization:'Bearer '+token}});
    assert.equal(replacedDownload.status,200);assert.deepEqual(Buffer.from(await replacedDownload.arrayBuffer()),replacementBytes);
    assert.equal(protectedReplacement.stagedContentRelease.runtimeSnapshot.playerEntries.find(
      item=>item.playerKey==='catalog-player@1.2.9')?.html,player);
    assert.equal((await api(scope+'/files')).items.find(item=>item.fileName==='booklet.xml').metadata.label,'Geschützt Ω');
    const superseded=await snapshot();
    await api(replaceFile(latest.sourcePackageId),validBody,'POST',409);
    assert.deepEqual(await snapshot(),superseded,'An obsolete file ID must not create a second replacement branch.');
    const historical=await fetch(base+scope+'/source-packages/'+latest.sourcePackageId+'/download',{headers:{authorization:'Bearer '+token}});
    assert.equal(historical.status,200);assert.equal(await historical.text(),replacement.replacementSourcePackage.sourceDocument);
    const importsBeforeIndependent=await api(scope+'/import-jobs?limit=500');
    const releasesBeforeIndependent=await api(scope+'/content-releases?limit=500');
    const emptyResource=await api(replaceFile(created[5].sourcePackageId),{mediaType:'application/octet-stream',sourceDocument:'data:application/octet-stream;base64,'},'POST',201);
    assert.equal(emptyResource.replacementSourcePackage.status,'accepted');assert.equal(emptyResource.importJob,null);
    const emptyDownload=await fetch(base+scope+'/source-packages/'+emptyResource.replacementSourcePackage.sourcePackageId+'/download',{headers:{authorization:'Bearer '+token}});
    assert.equal(emptyDownload.status,200);assert.equal((await emptyDownload.arrayBuffer()).byteLength,0);
    const changedPlayer=player.replace('"1.2.9"','"1.2.10"');
    const independentPlayer=await api(replaceFile(created[4].sourcePackageId),{mediaType:'text/html',sourceDocument:changedPlayer},'POST',201);
    assert.equal(independentPlayer.replacementSourcePackage.status,'accepted');
    assert.equal(independentPlayer.importJob,null);assert.equal(independentPlayer.stagedContentRelease,null);
    const changedUnit=Buffer.from(unit.toString('utf16le').replace('private-unit-body','private-unit-body-replaced'),'utf16le');
    const independentUnit=await api(replaceFile(created[2].sourcePackageId),{
      mediaType:'application/xml',sourceDocument:'data:application/xml;base64,'+changedUnit.toString('base64')
    },'POST',201);
    assert.equal(independentUnit.replacementSourcePackage.status,'accepted');
    assert.equal(independentUnit.importJob,null);assert.equal(independentUnit.stagedContentRelease,null);
    assert.deepEqual(await api(scope+'/import-jobs?limit=500'),importsBeforeIndependent,'Independent valid files must not manufacture a failed Booklet import.');
    assert.deepEqual(await api(scope+'/content-releases?limit=500'),releasesBeforeIndependent,'Immutable prior releases must not be rewritten by a loose-file replacement.');
    for(const [source,bytes]of[[independentPlayer.replacementSourcePackage,Buffer.from(changedPlayer)],
      [independentUnit.replacementSourcePackage,changedUnit]]){
      const response=await fetch(base+scope+'/source-packages/'+source.sourcePackageId+'/download',{headers:{authorization:'Bearer '+token}});
      assert.equal(response.status,200);assert.deepEqual(Buffer.from(await response.arrayBuffer()),bytes);
    }
    const beforeMissingDependency=await snapshot();
    const missingUnit=changedUnit.toString('utf16le').replace('catalog-player@1.2.9','catalog-player@9.8.7');
    const missingDependency=await api(replaceFile(independentUnit.replacementSourcePackage.sourcePackageId),{
      mediaType:'application/xml',sourceDocument:'data:application/xml;base64,'+Buffer.from(missingUnit,'utf16le').toString('base64')
    },'POST',409);
    assert.equal(missingDependency.error,'workspace_file_dependencies_unresolved');
    assert.deepEqual(await snapshot(),beforeMissingDependency);
    const recompiled=await api(replaceFile(protectedReplacement.replacementSourcePackage.sourcePackageId),validBody,'POST',201);
    assert.equal(recompiled.importJob.status,'completed',JSON.stringify(recompiled.importJob.diagnostics));
    assert.equal(recompiled.stagedContentRelease.runtimeSnapshot.playerEntries.find(item=>item.playerKey==='catalog-player@1.2.9')?.html,changedPlayer,
      'A subsequent Booklet snapshot must bind the actual new independently accepted Player.');
    assert.ok(JSON.stringify(recompiled.stagedContentRelease.runtimeSnapshot).includes('private-unit-body-replaced'),
      'A subsequent Booklet snapshot must hydrate the actual new independently accepted Unit.');
    // The canonical console still offers valid loose drafts whose Booklet
    // import failed. Source-file compilation uses only current accepted files.
    await api('/api/v1/tenants/demo-tenant/workspaces',{workspaceKey:'owned-candidate-review',displayName:'Candidate review'},'POST',201);
    const reviewScope='/api/v1/tenants/demo-tenant/workspaces/owned-candidate-review';
    const reviewCreate=async(fileName,mediaType,sourceDocument)=>(await api(reviewScope+'/source-packages',{
      fileName,mediaType,sourceDocument
    },'POST',201)).sourcePackage;
    const reviewBook=await reviewCreate('Booklet.xml','application/xml',fixtures[1][1]);
    const reviewUnit=await reviewCreate('Unit.xml','application/xml',fixtures[2][1]);
    await reviewCreate('Player.html','text/html',player);
    const copyBody='data:application/xml;base64,'+Buffer.from(unit.toString('utf16le').replace('private-unit-body','CANONICAL_CHOSEN'),'utf16le').toString('base64');
    const newestBody='data:application/xml;base64,'+Buffer.from(unit.toString('utf16le').replace('private-unit-body','CANONICAL_NEWEST'),'utf16le').toString('base64');
    const copied=await api(reviewScope+'/source-packages/'+reviewUnit.sourcePackageId+'/replacements',{
      fileName:'Unit-copy.xml',mediaType:'application/xml',sourceDocument:copyBody
    },'POST',201);
    assert.equal(copied.importJob.status,'failed','A canonical standalone Unit has no Booklet runtime; its valid source remains reviewable.');
    const firstReview=await api(reviewScope+'/import-jobs',{sourcePackageId:reviewBook.sourcePackageId},'POST',201);
    const firstChoice=firstReview.importJob.diagnostics.find(item=>item.code==='source_document_workspace_dependency_ambiguous');
    assert.ok(firstChoice,JSON.stringify(firstReview.importJob));
    assert.deepEqual(firstChoice.details.candidateSourcePackages.map(item=>item.sourcePackageId).sort(),
      [reviewUnit.sourcePackageId,copied.replacementSourcePackage.sourcePackageId].sort());
    const newest=await api(reviewScope+'/source-packages/'+copied.replacementSourcePackage.sourcePackageId+'/replacements',{
      fileName:'Unit-newest.xml',mediaType:'application/xml',sourceDocument:newestBody
    },'POST',201);
    assert.equal(newest.importJob.status,'failed');
    const stale=await api(reviewScope+'/import-jobs',{sourcePackageId:reviewBook.sourcePackageId,
      dependencySourcePackageIds:[copied.replacementSourcePackage.sourcePackageId],
      dependencySelectionRevision:firstChoice.details.dependencySelectionRevision
    },'POST',201);
    assert.ok(stale.importJob.diagnostics.some(item=>item.code==='source_document_workspace_dependency_selection_stale'));
    const refreshed=await api(reviewScope+'/import-jobs',{sourcePackageId:reviewBook.sourcePackageId},'POST',201);
    const refreshedChoice=refreshed.importJob.diagnostics.find(item=>item.code==='source_document_workspace_dependency_ambiguous');
    assert.equal(refreshedChoice.details.candidateSourcePackages.length,3);
    const guided=await api(reviewScope+'/import-jobs',{sourcePackageId:reviewBook.sourcePackageId,
      dependencySourcePackageIds:[copied.replacementSourcePackage.sourcePackageId],
      dependencySelectionRevision:refreshedChoice.details.dependencySelectionRevision
    },'POST',201);
    assert.equal(guided.importJob.status,'completed',JSON.stringify(guided.importJob.diagnostics));
    assert.ok(JSON.stringify(guided.stagedContentRelease.runtimeSnapshot).includes('CANONICAL_CHOSEN'));
    assert.ok(!JSON.stringify(guided.stagedContentRelease.runtimeSnapshot).includes('CANONICAL_NEWEST'));
    const sourceMode=await api(reviewScope+'/files/'+reviewBook.sourcePackageId+'/replacements',{
      mediaType:'application/xml',sourceDocument:fixtures[1][1]
    },'POST',201);
    assert.equal(sourceMode.importJob.status,'completed',JSON.stringify(sourceMode.importJob.diagnostics));
    assert.ok(JSON.stringify(sourceMode.stagedContentRelease.runtimeSnapshot).includes('private-unit-body'));
    assert.ok(!JSON.stringify(sourceMode.stagedContentRelease.runtimeSnapshot).includes('CANONICAL_CHOSEN'));
    assert.ok(!JSON.stringify(sourceMode.stagedContentRelease.runtimeSnapshot).includes('CANONICAL_NEWEST'));
    for(const [key,reference,fileName,expected]of[
      ['owned-patch-version','catalog-player@1.2.8','custom-player.html','completed'],
      ['owned-wrong-version','catalog-player@1.3.0','catalog-player-1.3.html','failed']
    ]){
      await api('/api/v1/tenants/demo-tenant/workspaces',{workspaceKey:key,displayName:key},'POST',201);
      const otherScope='/api/v1/tenants/demo-tenant/workspaces/'+key;
      const changedUnit=Buffer.from(unit.toString('utf16le').replace('catalog-player@1.2.9',reference),'utf16le');
      let rootId;
      for(const [name,mediaType,sourceDocument]of[
        ['booklet.xml','application/xml',fixtures[1][1]],
        ['unit.xml','application/xml','data:application/xml;base64,'+changedUnit.toString('base64')],
        [fileName,'text/html',player]
      ]){
        const source=await api(otherScope+'/source-packages',{fileName:name,mediaType,sourceDocument},'POST',201);
        if(name==='booklet.xml')rootId=source.sourcePackage.sourcePackageId;
      }
      const imported=await api(otherScope+'/import-jobs',{sourcePackageId:rootId},'POST',201);
      assert.equal(imported.importJob.status,expected,JSON.stringify(imported.importJob.diagnostics));
      if(expected==='completed')assert.equal(imported.stagedContentRelease?.runtimeSnapshot?.playerEntries?.find(
        entry=>entry.playerKey===reference)?.html,player);
      if(expected==='failed')assert.ok(imported.importJob.diagnostics.some(item=>item.code==='source_document_player_version_mismatch'),
        'A matching filename cannot bypass the real Player metadata version check.');
    }
    // Source first upload: typed folders, actual bytes and immutable runtime.
    await api('/api/v1/tenants/demo-tenant/workspaces',{workspaceKey:'owned-upload',displayName:'First upload'},'POST',201);
    const uploadScope='/api/v1/tenants/demo-tenant/workspaces/owned-upload';
    const upload=(fileName,mediaType,sourceDocument,status=201,credential=token)=>
      api(uploadScope+'/files',{fileName,mediaType,sourceDocument},'POST',status,credential);
    const uploadSnapshot=async()=>({files:await api(uploadScope+'/files'),sources:await api(uploadScope+'/source-packages?limit=500'),
      activity:await api(uploadScope+'/activity-events?limit=500'),imports:await api(uploadScope+'/import-jobs?limit=500'),
      releases:await api(uploadScope+'/content-releases?limit=500')});
    const emptyUpload=await uploadSnapshot();
    await upload('shared.xml','application/xml',fixtures[2][1],401,null);
    await upload('shared.xml','application/xml',fixtures[2][1],403,readOnly);
    await upload('shared.xml','application/xml',fixtures[2][1],403,monitor);
    await upload('shared.xml','application/xml',fixtures[2][1],409);
    for(const name of ['../bad.txt','nested/bad.txt','nested\\bad.txt','bad\u0000.txt','bad\n.txt','..','', 'ä'.repeat(61)])
      await upload(name,'text/plain','x',400);
    for(const body of [null,[],{fileName:'x.txt',mediaType:7,sourceDocument:'x'},
      {fileName:'x.txt',mediaType:'text/plain',sourceDocument:{}},
      {fileName:'x.txt',mediaType:'text/plain',sourceDocument:'x',contentStructure:{}},
      {fileName:'x.txt',mediaType:'text/plain'}]) await api(uploadScope+'/files',body,'POST',400);
    for(const sourceDocument of ['<unknown/>','<Unit>','<!DOCTYPE Unit><Unit/>','data:application/xml;base64,%%%'])
      await upload('bad.xml','application/xml',sourceDocument,400);
    await upload('members.zip','application/zip','data:application/zip;base64,UEsDBA==',400);
    assert.deepEqual(await uploadSnapshot(),emptyUpload,'Rejected uploads leave no files, jobs, releases or activity.');
    const uploadedPlayer=await upload('custom-player.html','text/html',player);
    assert.equal(uploadedPlayer.sourcePackage.fileName,'Resource/custom-player.html');
    assert.equal(uploadedPlayer.sourcePackage.status,'accepted');assert.equal(uploadedPlayer.importJob,null);
    const uploadedUnit=await upload('shared.xml','application/zip',fixtures[2][1]);
    assert.equal(uploadedUnit.sourcePackage.fileName,'Unit/shared.xml','XML root overrides an untrusted ZIP MIME hint.');
    assert.equal(uploadedUnit.sourcePackage.status,'accepted');assert.equal(uploadedUnit.importJob,null);
    const uploadedBook=await upload('shared.xml','application/xml',fixtures[1][1]);
    assert.equal(uploadedBook.sourcePackage.fileName,'Booklet/shared.xml');
    assert.equal(uploadedBook.sourcePackage.status,'accepted');
    assert.equal(uploadedBook.importJob.status,'completed',JSON.stringify(uploadedBook.importJob.diagnostics));
    assert.equal(uploadedBook.stagedContentRelease.status,'staged');
    assert.equal(uploadedBook.stagedContentRelease.runtimeSnapshot.playerEntries.find(value=>value.playerKey==='catalog-player@1.2.9')?.html,player);
    assert.ok(JSON.stringify(uploadedBook.stagedContentRelease.runtimeSnapshot).includes('private-unit-body'));
    const uploadedCheck=await upload('check.xml','application/xml',fixtures[3][1]);
    assert.equal(uploadedCheck.sourcePackage.status,'accepted');
    assert.equal(uploadedCheck.importJob.status,'completed',JSON.stringify(uploadedCheck.importJob.diagnostics));
    const uploadedPeople=await upload('people.xml','application/xml',xml('Testtakers','UPLOAD-PEOPLE',
      '<Group id="upload-group"><Login name="upload-user" pw="upload-password"><Booklet>BOOKLET</Booklet></Login></Group>'));
    assert.equal(uploadedPeople.sourcePackage.status,'accepted');
    assert.equal(uploadedPeople.importJob.status,'completed',JSON.stringify(uploadedPeople.importJob.diagnostics));
    assert.ok(uploadedPeople.participantRosterImport);
    const beforeDuplicate=await uploadSnapshot();
    await upload('different.xml','application/xml',fixtures[2][1],409);
    await upload('shared.xml','application/xml',xml('Unit','DIFFERENT','<Definition player="catalog-player@1.2.9">changed-id</Definition>'),409);
    assert.deepEqual(await uploadSnapshot(),beforeDuplicate);
    const uploadedEmpty=await upload('empty.bin','application/octet-stream','');
    const authoredName='  '+'ä'.repeat(56)+'.txt  ';
    assert.equal(Buffer.byteLength(authoredName),120);
    const uploadedSpaces=await upload(authoredName,'text/plain','  \n  ');
    assert.equal(uploadedSpaces.sourcePackage.fileName,'Resource/'+authoredName);
    const overwritten=await upload('shared.xml','application/xml','data:application/xml;base64,'+changedUnit.toString('base64'));
    assert.equal(overwritten.replacedSourcePackageId,uploadedUnit.sourcePackage.sourcePackageId);
    assert.equal(overwritten.sourcePackage.fileName,'Unit/shared.xml');assert.equal(overwritten.importJob,null);
    const reuploadedBook=await upload('shared.xml','application/zip',fixtures[1][1]);
    assert.equal(reuploadedBook.replacedSourcePackageId,uploadedBook.sourcePackage.sourcePackageId);
    assert.equal(reuploadedBook.importJob.status,'completed',JSON.stringify(reuploadedBook.importJob.diagnostics));
    assert.ok(JSON.stringify(reuploadedBook.stagedContentRelease.runtimeSnapshot).includes('private-unit-body-replaced'));
    for(const [source,bytes,name]of[[uploadedUnit.sourcePackage,unit,'shared.xml'],
      [overwritten.sourcePackage,changedUnit,'shared.xml'],[uploadedEmpty.sourcePackage,Buffer.alloc(0),'empty.bin'],
      [uploadedSpaces.sourcePackage,Buffer.from('  \n  '),authoredName]]) {
      const route=uploadScope+'/files/'+source.sourcePackageId+'/download';
      await api(route,undefined,'GET',401,null);
      const response=await fetch(base+route,{headers:{authorization:'Bearer '+token}});
      assert.equal(response.status,200);assert.deepEqual(Buffer.from(await response.arrayBuffer()),bytes);
      const disposition=response.headers.get('content-disposition');
      assert.ok(disposition.includes(encodeURIComponent(name)) || disposition.includes('"'+name+'"'),disposition);
      assert.ok(!disposition.includes('Unit/'));
      await api(scope+'/files/'+source.sourcePackageId+'/download',undefined,'GET',404);
    }
    const uploadCatalog=await api(uploadScope+'/files');
    assert.equal(uploadCatalog.totalCount,7);assert.ok(!uploadCatalog.items.some(value=>value.sourcePackageId===uploadedUnit.sourcePackage.sourcePackageId));
    const raceBefore=await uploadSnapshot();
    const raceDocument=xml('Unit','ATOMIC-RACE','<Definition player="catalog-player@1.2.9">atomic-race</Definition>');
    const raceResults=await Promise.all(Array.from({length:8},(_,i)=>fetch(base+uploadScope+'/files',{
      method:'POST',headers:{authorization:'Bearer '+token,'content-type':'application/json'},
      body:JSON.stringify({fileName:'race-'+i+'.xml',mediaType:'application/xml',sourceDocument:raceDocument})
    }).then(async response=>({status:response.status,body:await response.json()}))));
    assert.equal(raceResults.filter(value=>value.status===201).length,1,JSON.stringify(raceResults));
    assert.ok(raceResults.every(value=>[201,409].includes(value.status)),JSON.stringify(raceResults));
    const raced=await uploadSnapshot();assert.equal(raced.files.totalCount,8);
    const winner=raceResults.find(value=>value.status===201).body.sourcePackage;
    assert.equal(raced.activity.items.length,raceBefore.activity.items.length+1);
    assert.equal(raced.activity.items.filter(({activityEvent:value})=>value.eventType==='source_package_created' && value.subjectId===winner.sourcePackageId).length,1);
    assert.deepEqual(raced.imports,raceBefore.imports);assert.deepEqual(raced.releases,raceBefore.releases);
    assert.ok(!JSON.stringify(raced.files).includes('upload-password'));

    // Catalog validity is independent from a canonical runtime import status.
    // Parser excerpts and private XML content must never enter the metadata API.
    await api('/api/v1/tenants/demo-tenant/workspaces',{workspaceKey:'owned-catalog-reports',displayName:'Catalog validation'},'POST',201);
    const reportScope='/api/v1/tenants/demo-tenant/workspaces/owned-catalog-reports';
    const malformedReportFile=await api(reportScope+'/source-packages',{fileName:'broken.xml',mediaType:'application/xml',
      sourceDocument:'<Unit><Metadata><Id>REPORT</Id></Metadata><Definition player="missing">PRIVATE-REPORT-SECRET<bad></Definition></Unit>'},'POST',201);
    const reportSources=await api(reportScope+'/source-packages?limit=500'),reportEvents=await api(reportScope+'/activity-events?limit=500');
    const reported=await api(reportScope+'/files');
    const validation=reported.items.find(value=>value.sourcePackageId===malformedReportFile.sourcePackage.sourcePackageId).validationDiagnostics;
    assert.ok(validation.some(value=>value.code==='source_document_xml_malformed' && value.severity==='error'),JSON.stringify(validation));
    assert.ok(!JSON.stringify(reported).includes('PRIVATE-REPORT-SECRET'));
    assert.ok(!JSON.stringify(reported).includes('sourceDocument'));
    assert.deepEqual(await api(reportScope+'/source-packages?limit=500'),reportSources);
    assert.deepEqual(await api(reportScope+'/activity-events?limit=500'),reportEvents);
    assert.equal((await api(reportScope+'/import-jobs?limit=500')).items.length,0);
    assert.equal((await api(reportScope+'/content-releases?limit=500')).items.length,0);

    for(const fixture of ['native-resource-catalog-http','native-resource-encoding-http','native-resource-translation-http','native-resource-version-fallback-http']){
      const fixtureRoot=resolve('test-fixtures/original-testcenter/source-workspace-results',fixture);
      const load=name=>readFileSync(join(fixtureRoot,name));
      const manifest=JSON.parse(load('manifest.json'));
      assert.equal(manifest.sourceCommit,'eedae41840cbe90e5547c0211da818bdf620f5aa');
      assert.equal(manifest.sourceRuntimeFilesVerifiedBeforeAndAfter,137);
      assert.equal(manifest.composerPackages,19);
      assert.equal(manifest.xmlSchemaValidation,true);assert.equal(manifest.allowTestMode,false);
      for(const [name,sha]of Object.entries(manifest.files))assert.equal(createHash('sha256').update(load(name)).digest('hex'),sha,name);
      const inputs=JSON.parse(load('inputs.json')),observations=JSON.parse(load('observations.json'));
      for(const input of inputs)await t.test(fixture+': '+input.label,async()=>{
        const key='metadata-'+input.label;
        await api('/api/v1/tenants/demo-tenant/workspaces',{workspaceKey:key,displayName:key},'POST',201);
        const caseScope='/api/v1/tenants/demo-tenant/workspaces/'+key;
        const observed=observations.rows.find(row=>row.label===input.label);
        const expectedFiles=observations.rows.find(row=>row.label===input.label+'-files').value;
        const archive=Buffer.from(load(input.label+'.zip.base64').toString().trim(),'base64');
        assert.equal(archive.length,input.archiveBytes);
        assert.equal(createHash('sha256').update(archive).digest('hex'),input.archiveSha256);
        if(observed.status===500){
          // Source crashes on a numeric typed module field, without installing
          // a file. Reject the same bytes explicitly before reserving state.
          assert.deepEqual(expectedFiles,[]);
          const entry=input.entries[0];
          const routes=['source-packages','activity-events','import-jobs','content-releases'];
          const before=await Promise.all(routes.map(route=>api(caseScope+'/'+route+'?limit=500')));
          const rejected=await api(caseScope+'/files',{fileName:entry.name,mediaType:'text/html',
            sourceDocument:'data:text/html;base64,'+entry.base64},'POST',400);
          assert.equal(rejected.error,'workspace_file_validation_failed');
          assert.equal((await api(caseScope+'/files')).totalCount,0);
          assert.deepEqual(await Promise.all(routes.map(route=>api(caseScope+'/'+route+'?limit=500'))),before,
            'Rejected metadata must not create sources, activity events, jobs or releases.');
          return;
        }
        assert.equal(observed.status,201);
        const uploaded=await api(caseScope+'/files',{fileName:input.name,mediaType:'application/zip',
          sourceDocument:'data:application/zip;base64,'+archive.toString('base64')},'POST',201);
        assert.equal(uploaded.sourcePackage,null);
        assert.equal(uploaded.archiveReport.importedCount,1);assert.equal(uploaded.archiveReport.rejectedCount,0);
        const originalReport=Object.values(observed.value)[0];
        assert.deepEqual(uploaded.archiveReport.entries[0].validationReport,originalReport);
        const catalog=await api(caseScope+'/files');assert.equal(catalog.totalCount,1);
        const file=catalog.items[0],expected=expectedFiles.Resource[0];
        assert.deepEqual(file.metadata,{identifier:expected.id,label:expected.info.label,description:expected.info.description,
          participantCount:null,veronaVersion:expected.info.veronaVersion??null,moduleVersion:expected.info.version??null});
        for(const level of ['info','warning']){
          const notices=file.validationDiagnostics?.filter(row=>row.severity===level).map(row=>row.message)??[];
          const originalNotices=expected.report[level]??[];
          // Public metadata never echoes an arbitrary unsupported schema.
          const safeNotices=originalNotices.map(message=>message.startsWith('Wrong metadata-schema: ')?'Die Metadaten verwenden kein unterstütztes Schema.':message);
          assert.deepEqual(notices,safeNotices,level);
        }
        const raw=JSON.stringify(catalog);
        for(const privateField of ['sourceBytes','sourceText','sourceDocument','base64','owned-schema-marker','owned-schema-object-marker'])
          assert.ok(!raw.includes(privateField),privateField);
        const downloaded=await fetch(base+caseScope+'/source-packages/'+file.sourcePackageId+'/download',{headers:{authorization:'Bearer '+token}});
        assert.equal(downloaded.status,200);
        assert.deepEqual(Buffer.from(await downloaded.arrayBuffer()),Buffer.from(input.entries[0].base64,'base64'));
        await api(caseScope+'/files',undefined,'GET',401,null);
        await api(caseScope+'/files',undefined,'GET',403,readOnly);
      });
    }

    if(kind==='memory'){
      for(let i=0;i<1001;i++)await api(scope+'/source-packages',{
        fileName:'owned-resource-'+i+'.txt',mediaType:'text/plain',sourceDocument:'x'
      },'POST',201);
      const bounded=await api(scope+'/source-packages?limit=500');assert.equal(bounded.items.length,500);
      const complete=await api(scope+'/files');assert.equal(complete.totalCount,1007);assert.equal(complete.items.length,1007);
      assert.equal(complete.dependencySizesCalculated,false);assert.ok(complete.items.every(item=>item.totalSizeBytes===null));
    }
  }));
