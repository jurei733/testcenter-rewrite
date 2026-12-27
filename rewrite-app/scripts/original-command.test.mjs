import {workspaceFileMutationRollbackSql} from './original-workspace-migration-fixture.mjs';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {request as nodeRequest} from 'node:http';
import {mkdtemp,rm,readFile,writeFile,rename,mkdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import test from 'node:test';
import {DatabaseSync} from 'node:sqlite';
import {Pool} from 'pg';
import {originalGotoKeepInheritedTimer} from '@testcenter-rewrite-app/contracts';
import {createFirstSliceServices,decodeOriginalTestLogJson,formatOriginalTestLogEntry} from '@testcenter-rewrite-app/application';
import {createInMemoryFirstSliceRepository} from '@testcenter-rewrite-app/memory-store';
import {createFileFirstSliceStorage} from '@testcenter-rewrite-app/file-store';
import {createSqliteFirstSliceStorage} from '@testcenter-rewrite-app/sqlite-store';
import {createPostgresFirstSliceStorage} from '@testcenter-rewrite-app/postgres-store';
import {createProductionApiServer} from '../apps/api/dist/apps/api/src/index.js';
import {prepareOriginalXmlSchemaValidator} from '../packages/application/dist/packages/application/src/original-xml-schema.js';
const validator=await prepareOriginalXmlSchemaValidator(resolve(process.env.FIRST_SLICE_XML_SCHEMA_CACHE||'.data/original-xml-schemas'),process.env.FIRST_SLICE_XML_SCHEMA_DOWNLOAD!=='false');
const source=new URL('../test-fixtures/original-testcenter/source-workspace-results/native-test-command/',import.meta.url),edges=new URL('../test-fixtures/original-testcenter/source-workspace-results/native-test-command-boundaries/',import.meta.url);
const initial=await readFile(new URL('command-initial.json',source),'utf8'),peerInitial=await readFile(new URL('command-peer.json',source),'utf8'),polling=JSON.parse(await readFile(new URL('command-polling.json',source),'utf8')),vectors=JSON.parse(await readFile(new URL('command-producer-boundaries.json',edges),'utf8'));
const schemas={Unit:'unit-xml/17.6',Booklet:'testcenter-booklet-xml/18.0',Testtakers:'testcenter-testtaker-xml/18.0'},xml=(type,body)=>`<${type} xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:noNamespaceSchemaLocation="https://w3id.org/iqb/spec/${schemas[type]}">${body}</${type}>`;
const password='Owned command producer secret',one='owned-native-command-one',two='owned-native-command-two',monitorName='owned-native-command-monitor',clock=1793158800;
const kinds=['memory','file','sqlite'];if(process.env.FIRST_SLICE_STORE==='postgres'){assert.ok(process.env.FIRST_SLICE_POSTGRES_URL);kinds.push('postgres');}
for(const kind of kinds)test(`${kind}: real native command producer, queue and ACK retain Source65/67 packets and reservation stages`,async t=>{
 const dir=await mkdtemp(join(tmpdir(),'owned-native-command-')),file=join(dir,kind==='file'?'state.json':'state.sqlite'),schema='owned_command_'+randomUUID().replaceAll('-',''),url=kind==='postgres'?new URL(process.env.FIRST_SLICE_POSTGRES_URL):null;url?.searchParams.set('options','-c search_path='+schema);
 let storage,repository,services,pool,created=false;
 const open=async()=>{storage=kind==='memory'?storage??{repository:createInMemoryFirstSliceRepository(),shutdown:async()=>{}}:kind==='file'?await createFileFirstSliceStorage(file):kind==='sqlite'?createSqliteFirstSliceStorage(file):await createPostgresFirstSliceStorage(url.toString());repository=storage.repository;services=createFirstSliceServices({repository,originalXmlSchemaValidator:validator,xmlSchemaProfile:'original-19'});};
 const close=async()=>{const own=storage;if(kind!=='memory')storage=undefined;await own?.shutdown();};
 try{
  if(url){pool=new Pool({connectionString:process.env.FIRST_SLICE_POSTGRES_URL});await pool.query(`CREATE SCHEMA "${schema}"`);created=true;}
  await open();const tenant=await services.platform.createTenant({tenantKey:'owned-'+randomUUID(),displayName:'Owned commands'}),workspace=await services.platform.createWorkspace({tenantKey:tenant.tenantKey,workspaceKey:'owned',displayName:'Owned commands'}),scope={tenantKey:tenant.tenantKey,workspaceKey:workspace.workspaceKey},ids={tenantId:tenant.tenantId,workspaceId:workspace.workspaceId};
  const upload=(fileName,sourceDocument,mediaType='application/xml')=>services.contentIntake.uploadWorkspaceFile({...scope,fileName,sourceDocument,mediaType});
  await upload('player.html','<html><script type="application/ld+json">'+JSON.stringify({$schema:'https://raw.githubusercontent.com/verona-interfaces/metadata/master/verona-module-metadata.json',id:'owned-command-player',version:'1.2.3',specVersion:'6.0',metadataVersion:'2.0',type:'player',name:[{lang:'en',value:'Owned Player'}]})+'</script><main>Owned</main></html>','text/html');
  await upload('unit.xml',xml('Unit','<Metadata><Id>ORACLE.POW.UNIT</Id><Label>Owned Unit</Label></Metadata><Definition player="owned-command-player@1.2.3">Owned definition</Definition>'));
  await upload('booklet.xml',xml('Booklet','<Metadata><Id>ORACLE.POW.BOOK</Id><Label>  Current Booklet Ω\n  </Label></Metadata><Units><Unit id="ORACLE.POW.UNIT" label="Owned Unit"/></Units>'));
  await services.workspaceAdminRead.importParticipantRoster({...scope,rosterText:xml('Testtakers','<Metadata/><Group id="ORACLE.COMMAND" label="Owned native commands">'+[[one,'run-review'],[two,'run-review'],['owned-command-canonical','run-hot-return'],['owned-command-trial','run-trial']].map(([name,mode])=>`<Login name="${name}" pw="${password}" mode="${mode}"><Booklet codes="Shared">ORACLE.POW.BOOK</Booklet></Login>`).join('')+`<Login name="${monitorName}" pw="${password}" mode="monitor-group"/></Group><Group id="OTHER.COMMAND" label="Other group"><Login name="owned-other-command" pw="${password}" mode="run-review"><Booklet codes="Shared">ORACLE.POW.BOOK</Booklet></Login></Group>`)});
  const authenticate=async name=>{const login=await services.originalAuthentication.login({name,password});return login.kind==='login'?{login,person:await services.originalAuthentication.person({loginToken:login.token,code:'Shared'})}:{person:login};};
  const owner=await authenticate(one),peer=await authenticate(two),foreign=await authenticate('owned-other-command'),monitor=await authenticate(monitorName);
  const create=(suffix,person=owner.person)=>services.originalTest.create({token:person.token,bookletName:'ORACLE.POW.BOOK#'+suffix});
  const id=await create('command:one'),peerId=await create('command:two',peer.person),foreignId=await create('command:foreign',foreign.person);
  const poll=(testNumber=id,body={},token=owner.person.token)=>services.originalCommand.poll({token,testNumber,body:typeof body==='string'?decodeOriginalTestLogJson(body):body});
  const send=(body,token=monitor.person.token)=>services.originalCommand.send({token,body:typeof body==='string'?decodeOriginalTestLogJson(body):body});
  const ack=(commandNumber,testNumber=id,token=owner.person.token)=>services.originalCommand.acknowledge({token,testNumber,commandNumber:String(commandNumber)});
  const current=async(testNumber=id,person=owner.person)=>repository.findOriginalTestNumber({...ids,participantSessionId:person.participantSession.participantSessionId,testNumber});
  const run=async(testNumber=id,person=owner.person)=>repository.getTestRunById((await current(testNumber,person)).testRunId);
  if(kind==='sqlite'||kind==='postgres')await t.test('upgrade from actual previous schema is atomic and never backfills canonical commands into a native queue',async()=>{
   const before=await run();await close();const control=kind==='sqlite'?new DatabaseSync(file):new Pool({connectionString:url.toString()}),exec=async sql=>kind==='sqlite'?control.exec(sql):control.query(sql),version=kind==='sqlite'?78:72;
   const exists=async()=>kind==='sqlite'?Boolean(control.prepare("SELECT 1 FROM sqlite_master WHERE name='original_native_commands'").get()):Boolean((await control.query("SELECT 1 FROM information_schema.tables WHERE table_schema=current_schema() AND table_name='original_native_commands'")).rowCount);
   try{await exec(workspaceFileMutationRollbackSql + `DROP INDEX IF EXISTS original_workspace_content_type; ALTER TABLE workspaces DROP COLUMN original_content_type; DROP TABLE IF EXISTS original_application_assets; DROP TABLE IF EXISTS original_application_asset_counter; ALTER TABLE participant_roster_entries DROP COLUMN original_asset_assignment_layers_json; DROP TABLE IF EXISTS original_admin_numbers; DROP TABLE IF EXISTS original_admin_number_counter; DROP TABLE IF EXISTS original_native_reviews; DROP TABLE IF EXISTS original_native_review_counters; DROP TABLE IF EXISTS original_person_numbers; DROP TABLE IF EXISTS original_person_number_counter; DROP INDEX IF EXISTS original_person_number_parent_scope; DROP TABLE original_native_commands; DROP TABLE IF EXISTS original_native_command_counter; DELETE FROM schema_migrations WHERE version>=${version}`);
    await exec(kind==='sqlite'?`CREATE TRIGGER owned_native_queue_failure BEFORE INSERT ON schema_migrations WHEN NEW.version=${version} BEGIN SELECT RAISE(ABORT,'owned native queue failure'); END`:`CREATE FUNCTION owned_native_queue_failure() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'owned native queue failure'; END $$; CREATE TRIGGER owned_native_queue_failure BEFORE INSERT ON schema_migrations FOR EACH ROW WHEN (NEW.version=${version}) EXECUTE FUNCTION owned_native_queue_failure()`);
    await assert.rejects(open(),/owned native queue failure/);assert.equal(await exists(),false);
    await exec(kind==='sqlite'?'DROP TRIGGER owned_native_queue_failure':'DROP TRIGGER owned_native_queue_failure ON schema_migrations; DROP FUNCTION owned_native_queue_failure()');
   }finally{if(kind==='sqlite')control.close();else await control.end();}
   await open();assert.deepEqual(await run(),before);assert.equal(await poll(),'[]');
  });
  await t.test('exact Source65 initial and peer packets share one ID across deduplicated recipients and never open or rewrite a Test',async()=>{
   const before=await run();assert.equal(await poll(),'[]');assert.deepEqual(await run(),before);
   await send({keyword:'owned.command.first',arguments:['Ω/x',0,false,true,null,42,1.5],timestamp:clock+10,testIds:[Number(id),Number(peerId),Number(id)]});
   await send({keyword:'owned.command.second',arguments:['second'],timestamp:clock+20,testIds:[Number(id)]});
   await send({keyword:'owned.command.equal',arguments:['equal timestamp'],timestamp:clock+20,testIds:[Number(id)]});
   assert.equal(await poll(),initial);assert.equal(await poll(peerId,{},peer.person.token),peerInitial);assert.deepEqual(await run(),before);assert.equal((await run()).originalResultState.lastOpenedAt,null);
  });
  await t.test('strict body filtering retains executed lookup rows and excludes every equal-clock command',async()=>{
   assert.deepEqual(JSON.parse(await poll(id,{lastCommandId:1})).map(row=>row.id),[2,3]);assert.equal(await poll(id,{lastCommandId:2}),'[]');assert.equal(await poll(id,{lastCommandId:999999999}),'[]');assert.equal(await poll(id,{lastCommandId:0}),initial);
   const before=await run();await assert.rejects(poll(id,{lastCommandId:'1'}),e=>e.statusCode===500);assert.deepEqual(await run(),before);
  });
  await t.test('ACK is scoped, idempotent, preserves Test state and leaves the other recipient of a shared command untouched',async()=>{
   const before=await run();assert.equal(await ack(1),'OK');assert.equal(await ack(1),'OK, was already marked as executed');assert.equal(await poll(peerId,{},peer.person.token),peerInitial);
   await assert.rejects(ack(999999999),e=>e.statusCode===404);await assert.rejects(ack(2,peerId,peer.person.token),e=>e.statusCode===404);
   assert.deepEqual(JSON.parse(await poll(id,{lastCommandId:1})).map(row=>row.id),[2,3]);assert.equal(await ack('0002','000'+id),'OK');assert.equal(await ack(3),'OK');assert.equal(await poll(),'[]');assert.deepEqual(await run(),before);
  });
  await t.test('actual Source65 LOST polling retains state, appends each raw quoted-key zero-clock event and stays available while locked',async()=>{
   await services.originalTest.patchState({token:owner.person.token,testNumber:id,patch:[{key:'CONNECTION',content:'LOST',timeStamp:777}]});const before=await run();
   await poll();await poll();const after=await run();assert.deepEqual(after.originalTestState,before.originalTestState);assert.deepEqual(after.unitResponses,before.unitResponses);assert.equal(after.originalResultState.lastOpenedAt,null);assert.ok(after.originalResultState.lastTestModifiedAt>=before.originalResultState.lastTestModifiedAt);
   assert.equal((await services.originalTest.read({token:owner.person.token,testNumber:id})).firstStart,true);
   await services.originalTest.patchLock({token:owner.person.token,testNumber:id,body:{timeStamp:clock+50,message:'Owned command locked polling'}});
   await send({keyword:'owned.command.locked',arguments:['still queued'],timestamp:clock+30,testIds:[Number(id)]});const queued=JSON.parse(await poll());assert.equal(queued[0].id,4);assert.equal(await ack(4),'OK');await poll();await assert.rejects(services.originalTest.read({token:owner.person.token,testNumber:id}),e=>e.statusCode===423);
   const loggedRunId=(await current()).testRunId;const logs=(await repository.listParticipantTestLogsByWorkspace(ids.tenantId,ids.workspaceId)).filter(log=>log.testRunId===loggedRunId).sort((a,b)=>a.recordedAt.localeCompare(b.recordedAt)).map(log=>({timestamp:log.timestamp,logentry:formatOriginalTestLogEntry(log)}));assert.deepEqual(logs,polling.map(row=>({timestamp:row.timestamp,logentry:row.logentry})));assert.equal((await run()).originalTestState.CONNECTION,'LOST');
  });
  await t.test('WebSocket reads stay read-only and final-connection cleanup retains Source zero-clock log semantics',async()=>{
   const token=owner.person.token,testNumber=id;
   await services.originalTest.patchState({token,testNumber,patch:[{key:'CONNECTION',content:'WEBSOCKET',timeStamp:888}]});
   const before=await run(),logs=await repository.listParticipantTestLogsByWorkspace(ids.tenantId,ids.workspaceId);
   assert.equal(await services.originalCommand.pending({token,testNumber}),'[]');assert.deepEqual(await run(),before);
   await services.originalCommand.connectionLost({token,testNumber,stillDisconnected:()=>false});assert.deepEqual(await run(),before);assert.deepEqual(await repository.listParticipantTestLogsByWorkspace(ids.tenantId,ids.workspaceId),logs);
   await services.originalCommand.connectionLost({token,testNumber,stillDisconnected:()=>true});const after=await run(),nextLogs=await repository.listParticipantTestLogsByWorkspace(ids.tenantId,ids.workspaceId);
   assert.deepEqual(after.originalTestState,before.originalTestState);assert.equal(after.locked,before.locked);assert.equal(after.originalResultState.lastOpenedAt,before.originalResultState.lastOpenedAt);assert.equal(nextLogs.length,logs.length+1);
   const added=nextLogs.find(log=>!logs.some(old=>old.participantTestLogId===log.participantTestLogId));assert.equal(added.logKey,'"CONNECTION"');assert.equal(added.logContent,'LOST');assert.equal(added.timestamp,0);
   await assert.rejects(services.originalCommand.connectionLost({token:peer.person.token,testNumber,stillDisconnected:()=>true}),e=>e.statusCode===403);assert.deepEqual(await run(),after);
   await services.originalTest.patchState({token,testNumber,patch:[{key:'CONNECTION',content:'LOST',timeStamp:889}]});const already=await run(),alreadyLogs=await repository.listParticipantTestLogsByWorkspace(ids.tenantId,ids.workspaceId);
   await services.originalCommand.connectionLost({token,testNumber,stillDisconnected:()=>true});assert.deepEqual(await run(),already);assert.deepEqual(await repository.listParticipantTestLogsByWorkspace(ids.tenantId,ids.workspaceId),alreadyLogs);
  });
  await t.test('only the current authenticated polling page can record one Source connection-loss event', async () => {
   const {person} = await authenticate('owned-command-canonical');
   const testNumber = await create('connection-page', person);
   const access = {token: person.token, testNumber};
   const testRun = () => run(testNumber, person);
   const {testRunId} = await current(testNumber, person);
   const lossLogs = async () => (await repository.listParticipantTestLogsByWorkspace(ids.tenantId, ids.workspaceId))
     .filter(log => log.testRunId === testRunId && log.logKey === '"CONNECTION"' && log.logContent === 'LOST');
   const read = {...access, nativeStateProtocol: '1'};
   const claim = async () => {
    const {nativeConnectionPage} = await services.originalTest.read({...read, nativeConnectionPage: '1'});
    assert.match(nativeConnectionPage, /^[a-f0-9-]{36}$/);
    return nativeConnectionPage;
   };
   const depart = pageId => services.originalCommand.pageConnectionLost({...access, pageId});

   await services.originalTest.patchState({
    ...access, patch: [{key: 'CONNECTION', content: 'POLLING', timeStamp: 900}]
   });
   const oldPage = await claim();
   const currentPage = await claim();
   assert.notEqual(currentPage, oldPage);
   const before = await testRun();
   assert.equal((await services.originalTest.read(read)).nativeConnectionPage, undefined);
   await depart(oldPage);
   await assert.rejects(services.originalCommand.pageConnectionLost({
    ...access, token: peer.person.token, pageId: currentPage
   }), error => error.statusCode === 403);
   assert.deepEqual(await testRun(), before);
   assert.deepEqual(await lossLogs(), []);

   await Promise.all([depart(currentPage), depart(currentPage)]);
   const after = await testRun();
   assert.deepEqual(after.originalTestState, before.originalTestState);
   assert.deepEqual(after.originalResultState.nativeWriteGuard, before.originalResultState.nativeWriteGuard);
   assert.equal(after.originalResultState.nativeConnectionPageHash, undefined);
   const logs = await lossLogs();
   assert.deepEqual(logs.map(log => log.timestamp), [0]);

   const revokedPage = await claim();
   const beforeRevocation = await testRun();
   const reachedMutation = Promise.withResolvers();
   const releaseMutation = Promise.withResolvers();
   const held = createFirstSliceServices({repository: {
    ...repository,
    async mutateParticipantRun(scope, transform) {
     reachedMutation.resolve();
     await releaseMutation.promise;
     return repository.mutateParticipantRun(scope, transform);
    }
   }, originalXmlSchemaValidator: validator, xmlSchemaProfile: 'original-19'});
   const pending = held.originalCommand.pageConnectionLost({...access, pageId: revokedPage});
   try {
    await Promise.race([reachedMutation.promise, pending]);
    await services.originalAuthentication.logout({token: person.token});
   } finally {
    releaseMutation.resolve();
   }
   await assert.rejects(pending, error => error.statusCode === 403);
   assert.deepEqual(await testRun(), beforeRevocation);
   assert.deepEqual(await lossLogs(), logs);
  });
  await t.test('all52 production Source67 producer vectors retain their real allocation gap, packet values and insert-failure atomicity across restart',async()=>{
   const fresh=label=>create('command-edge:'+label);
   const marker=async label=>{const target=await fresh('marker-'+label);await send({keyword:'edge.marker',timestamp:clock+100,testIds:[Number(target)]});const packet=JSON.parse(await poll(target));assert.equal(packet.length,1);return packet[0].id;};
   for(const source of vectors){
    const before=await marker(source.label+'-before'),target=await fresh(source.label);let body=source.body;const start=body.lastIndexOf('"testIds":');
    if(start>=0){const head=body.slice(0,start),tail=body.slice(start);const old=String(source.targetTestId),regex=new RegExp('"0*'+old+'"|(?<![0-9])'+old+'(?=[,.\\]])','g');body=head+tail.replace(regex,value=>value.startsWith('"')?value.replace(old,target):target);}
    let status=201;try{await send(body);}catch(error){if(typeof error.statusCode!=='number')throw error;status=error.statusCode;}assert.equal(status,source.produced.status,source.label+' producer');
    let reply,pollStatus=200;try{reply=JSON.parse(await poll(target));}catch(error){pollStatus=error.statusCode;}assert.equal(pollStatus,source.polled.status,source.label+' poll');
    const after=await marker(source.label+'-after');assert.equal(after-before,source.sequenceDelta,source.label+' allocation');assert.equal(before,source.sequenceBefore,source.label+' independent marker identity');
    if(pollStatus===200)assert.deepEqual(reply,source.polled.value,source.label+' exact packet');
   }
   await close();await open();assert.equal(await poll(peerId,{},peer.person.token),peerInitial);
  });
  await t.test('canonical controller entry with unknown native state cannot block delivery or fabricate polling state and logs',async()=>{
   const canonical=(await authenticate('owned-command-canonical')).person,target=await services.originalTest.create({token:canonical.token,bookletName:'ORACLE.POW.BOOK'});
   const entered=await services.participantRuntime.launch({participantSessionId:canonical.participantSession.participantSessionId,bookletKey:'ORACLE.POW.BOOK'});
   assert.equal(entered.testRunId,(await current(target,canonical)).testRunId);assert.equal(entered.status,'running');assert.equal(entered.controllerEntry.active,true);
   const saved=await services.participantRuntime.saveProgress({testRunId:entered.testRunId,status:'running',currentUnitKey:'ORACLE.POW.UNIT'});assert.equal(saved.originalTestState,undefined);assert.equal(saved.originalResultState.hasTestState,true);
   await send({keyword:'owned.canonical.entry',timestamp:clock+250,testIds:[Number(target)]});const before=await run(target,canonical),logs=await repository.listParticipantTestLogsByWorkspace(ids.tenantId,ids.workspaceId);
   const rows=JSON.parse(await poll(target,{},canonical.token));assert.equal(rows.length,1);assert.equal(rows[0].keyword,'owned.canonical.entry');assert.equal(await ack(rows[0].id,target,canonical.token),'OK');assert.equal(await poll(target,{},canonical.token),'[]');
   assert.deepEqual(await run(target,canonical),before);assert.deepEqual(await repository.listParticipantTestLogsByWorkspace(ids.tenantId,ids.workspaceId),logs);
  });
  await t.test('monitor, ordinary-person, Login and foreign-group boundaries reject before command fields and never reserve or mutate another scope',async()=>{
   const before=await repository.listOriginalCommands(await current(peerId,peer.person),null);
   for(const token of [owner.person.token,owner.login.token])await assert.rejects(send({keyword:7,timestamp:null},token),e=>e.statusCode===403);
   await assert.rejects(send({keyword:'cross-group',timestamp:clock+200,testIds:[Number(foreignId)]}),e=>e.statusCode===404);
   await assert.rejects(poll(id,{lastCommandId:'bad'},peer.person.token),e=>e.statusCode===403);await assert.rejects(poll(id,{},monitor.person.token),e=>e.statusCode===403);await assert.rejects(ack(1,id,peer.person.token),e=>e.statusCode===403);
   assert.deepEqual(await repository.listOriginalCommands(await current(peerId,peer.person),null),before);
  });
  if(kind==='sqlite'||kind==='postgres')await t.test('actual production HTTP retains native body/query distinction, role-before-decoding and exact empty ACK reason',async()=>{
   const env={FIRST_SLICE_STORE:kind,FIRST_SLICE_SQLITE_FILE:file,FIRST_SLICE_BOOTSTRAP_DEMO:'false',FIRST_SLICE_OPERATOR_AUTH_REQUIRED:'true',FIRST_SLICE_XML_SCHEMA_PROFILE:'original-19',FIRST_SLICE_PROOF_OF_WORK_SCOPES:'participant,second_code',FIRST_SLICE_PROOF_OF_WORK_SECRET:'owned-command-http-work-secret-not-production',FIRST_SLICE_PROOF_OF_WORK_MAX_NUMBER:'12',...(url?{FIRST_SLICE_POSTGRES_URL:url.toString()}:{})},previous=new Map(Object.keys(env).map(key=>[key,process.env[key]]));let server;
   try{
    try{Object.assign(process.env,env);server=await createProductionApiServer();}finally{for(const[key,value]of previous)if(value===undefined)delete process.env[key];else process.env[key]=value;}
    await new Promise(done=>server.listen(0,'127.0.0.1',done));const base='http://127.0.0.1:'+server.address().port;
    const request=(method,path,token,body,status=200)=>new Promise((resolve,reject)=>{
     const bytes=body===undefined?null:Buffer.from(body),pending=nodeRequest(base+path,{method,headers:{...(token?{AuthToken:token}:{}),...(bytes?{'content-type':'application/json','content-length':String(bytes.length)}:{})}},response=>{
      const chunks=[];response.on('data',chunk=>chunks.push(chunk));response.on('error',reject);response.on('end',()=>{try{const buffer=Buffer.concat(chunks),text=buffer.toString('utf8');assert.equal(response.statusCode,status,method+' '+path);assert.equal(response.headers['cache-control'],'private, no-store');resolve({bytes:buffer,text,reason:response.statusMessage,headers:response.headers});}catch(error){reject(error);}});
     });pending.setTimeout(15000,()=>pending.destroy(Error('Owned native command HTTP timed out')));pending.on('error',reject);pending.end(bytes);
    });
    const path='/test/'+id+'/commands';
    await request('GET',path,undefined,'{',401);
    for(const token of[owner.login.token,peer.person.token,monitor.person.token])await request('GET',path,token,'{',403);
    await request('PUT','/monitor/command',undefined,'{',401);for(const token of[owner.person.token,owner.login.token])await request('PUT','/monitor/command',token,'{',403);
    const method=await request('POST',path,undefined,'{',405);assert.equal(method.headers.allow,'GET');
    const before=await run(),packet={keyword:'owned.http.command',arguments:['Ω/x',0,false,true,null,42,1.5],timestamp:clock+300,testIds:[Number(id),Number(peerId),Number(id)]};
    const sent=await request('PUT','/monitor/command',monitor.person.token,JSON.stringify(packet),201);assert.equal(sent.bytes.length,0);assert.equal(sent.headers['content-type'],'text/html; charset=UTF-8');assert.deepEqual(await run(),before);
    const delivered=await request('GET',path,owner.person.token),rows=JSON.parse(delivered.text);assert.equal(rows.length,1);assert.equal(rows[0].keyword,packet.keyword);assert.deepEqual(rows[0].arguments,['Ω/x','0','','1','','42','1.5']);assert.equal(rows[0].timestamp,packet.timestamp);const number=String(rows[0].id);
    assert.equal((await request('GET',path+'?lastCommandId='+number,owner.person.token)).text,delivered.text);
    assert.equal((await request('GET',path,owner.person.token,'{"lastCommandId":'+number+'}')).text,'[]');
    const allLogs=await repository.listParticipantTestLogsByWorkspace(ids.tenantId,ids.workspaceId),state=await run();const strict=await request('GET',path,owner.person.token,JSON.stringify({lastCommandId:number}),500);assert.equal(strict.text,'Internal error.');assert.equal(strict.headers['test-mode'],'NO');assert.ok(strict.headers['error-id']);assert.deepEqual(await repository.listParticipantTestLogsByWorkspace(ids.tenantId,ids.workspaceId),allLogs);assert.deepEqual(await run(),state);
    const first=await request('PATCH','/test/000'+id+'/command/000'+number+'/executed',owner.person.token,'{');assert.equal(first.bytes.length,0);assert.equal(first.reason,'OK');
    const again=await request('PATCH','/test/'+id+'/command/'+number+'/executed',owner.person.token);assert.equal(again.bytes.length,0);assert.equal(again.reason,'OK, was already marked as executed');
    const peerRows=JSON.parse((await request('GET','/test/'+peerId+'/commands',peer.person.token)).text);assert.ok(peerRows.some(row=>String(row.id)===number));await request('PATCH','/test/'+id+'/command/999999999/executed',owner.person.token,undefined,404);
    const result=await run();assert.deepEqual(result.originalTestState,state.originalTestState);assert.deepEqual(result.unitResponses,state.unitResponses);assert.equal(result.stateRevision,state.stateRevision);
   }finally{if(server)await new Promise((done,reject)=>server.close(error=>error?reject(error):done()));}
  });
  await t.test('a stale final target rejects the complete native batch after reservation without modifying Test evidence',async()=>{
   const a=await create('atomic:scope-a'),b=await create('atomic:scope-b'),sa=await current(a),sb=await current(b),number=await repository.reserveOriginalCommandNumber(),actor=monitor.person.participantSession;
   await assert.rejects(repository.appendOriginalCommand(actor,{id:number,keyword:'owned.atomic.scope',arguments:['preserved'],timestamp:String(clock+300)},[sa,{...sb,contentReleaseId:'foreign-release'}]));
   assert.deepEqual(await repository.listOriginalCommands(sa,null),[]);assert.deepEqual(await repository.listOriginalCommands(sb,null),[]);
   assert.equal(await repository.reserveOriginalCommandNumber(),(BigInt(number)+1n).toString());
  });
  if(kind==='sqlite'||kind==='postgres')await t.test('late SQL failure rolls back every recipient row and preserves the independently reserved command sequence',async()=>{
   const a=await create('atomic:sql-a'),b=await create('atomic:sql-b'),sa=await current(a),sb=await current(b),number=await repository.reserveOriginalCommandNumber(),actor=monitor.person.participantSession;
   const control=kind==='sqlite'?new DatabaseSync(file):new Pool({connectionString:url.toString()}),exec=async sql=>kind==='sqlite'?control.exec(sql):control.query(sql);
   try{
    await exec(kind==='sqlite'?`CREATE TRIGGER owned_command_insert_failure BEFORE INSERT ON original_native_commands WHEN NEW.test_number='${b}' BEGIN SELECT RAISE(ABORT,'owned command insert failure'); END`:`CREATE FUNCTION owned_command_insert_failure() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'owned command insert failure'; END $$; CREATE TRIGGER owned_command_insert_failure BEFORE INSERT ON original_native_commands FOR EACH ROW WHEN (NEW.test_number='${b}') EXECUTE FUNCTION owned_command_insert_failure()`);
    await assert.rejects(repository.appendOriginalCommand(actor,{id:number,keyword:'owned.atomic.sql',arguments:['exact'],timestamp:String(clock+300)},[sa,sb]),/owned command insert failure/);
    assert.deepEqual(await repository.listOriginalCommands(sa,null),[]);assert.deepEqual(await repository.listOriginalCommands(sb,null),[]);
    await exec(kind==='sqlite'?'DROP TRIGGER owned_command_insert_failure':'DROP TRIGGER owned_command_insert_failure ON original_native_commands; DROP FUNCTION owned_command_insert_failure()');
   }finally{if(kind==='sqlite')control.close();else await control.end();}
   await close();await open();assert.deepEqual(await repository.listOriginalCommands(sa,null),[]);assert.deepEqual(await repository.listOriginalCommands(sb,null),[]);assert.equal(await repository.reserveOriginalCommandNumber(),(BigInt(number)+1n).toString());
  });
  if(kind==='file')await t.test('a failed File publication cannot publish native deliveries or refund its already durable number',async()=>{
   const a=await create('atomic:file-a'),b=await create('atomic:file-b'),sa=await current(a),sb=await current(b),number=await repository.reserveOriginalCommandNumber(),actor=monitor.person.participantSession,backup=file+'.owned-backup';
   await rename(file,backup);await mkdir(file);
   try{await assert.rejects(repository.appendOriginalCommand(actor,{id:number,keyword:'owned.atomic.file',arguments:['exact'],timestamp:String(clock+300)},[sa,sb]));}
   finally{await rm(file,{recursive:true});await rename(backup,file);}
   await close();await open();assert.deepEqual(await repository.listOriginalCommands(sa,null),[]);assert.deepEqual(await repository.listOriginalCommands(sb,null),[]);assert.equal(await repository.reserveOriginalCommandNumber(),(BigInt(number)+1n).toString());
  });
  if(kind!=='memory')await t.test('native packet and ACK retain exact numeric command IDs beyond JS safe integers in real durable stores',async()=>{
   if(kind==='file'){
    await close();const state=JSON.parse(await readFile(file,'utf8'));state.originalNativeCommandCounter='9007199254740991';await writeFile(file,JSON.stringify(state));await open();
   }else if(kind==='sqlite'){
    const control=new DatabaseSync(file);try{control.prepare('UPDATE original_native_command_counter SET last_number=? WHERE singleton=1').run('9007199254740991');}finally{control.close();}
   }else{
    const control=new Pool({connectionString:url.toString()});try{await control.query("SELECT setval(pg_get_serial_sequence('original_native_commands','command_number'),'9007199254740991'::bigint,true)");}finally{await control.end();}
   }
   const target=await create('wide:command');await send({keyword:'wide-first',timestamp:clock+400,testIds:[Number(target)]});await send({keyword:'wide-second',timestamp:clock+401,testIds:[Number(target)]});
   const wire=await poll(target);assert.match(wire,/"id":9007199254740992,/);assert.match(wire,/"id":9007199254740993,/);assert.equal(wire.includes('"9007199254740993"'),false);
   const after=await poll(target,'{"lastCommandId":9007199254740992}');assert.match(after,/^\[\{"id":9007199254740993,/);assert.equal(await ack('9007199254740993',target),'OK');assert.equal(await ack('9007199254740993',target),'OK, was already marked as executed');
   await close();await open();assert.equal(await poll(target,'{"lastCommandId":9007199254740992}'),'[]');
  });
  await t.test('only scoped monitor acknowledgements can pause and reopen a server deadline',async()=>{
   await upload('timed.xml',xml('Booklet','<Metadata><Id>ORACLE.POW.TIMED</Id><Label>Timed</Label></Metadata><Units><Testlet id="timed" label="Timed block"><Restrictions><TimeMax minutes="1" leave="forbidden"/></Restrictions><Unit id="ORACLE.POW.UNIT" label="Owned Unit"/></Testlet><Unit id="ORACLE.POW.UNIT" alias="OUTSIDE" label="Outside the timed block"/></Units>'));
   const {person}=await authenticate('owned-command-canonical');
   const testNumber=await services.originalTest.create({token:person.token,bookletName:'ORACLE.POW.TIMED'});
   const scope=await current(testNumber,person);
   let now=Date.now();
   const clockService=()=>createFirstSliceServices({repository,now:()=>new Date(now).toISOString(),originalXmlSchemaValidator:validator,xmlSchemaProfile:'original-19'});
   let timed=clockService();
   const read={token:person.token,testNumber,nativeStateProtocol:'1'},unitAlias='ORACLE.POW.UNIT';
   const enter=(action='enter')=>timed.originalTest.enterTimer({...read,body:{unitAlias,action}});
   const writeController=async content=>{
    const {nativeStateBase}=await timed.originalTest.read(read);
    await timed.originalTest.patchState({token:person.token,testNumber,deliveryId:randomUUID(),
     stateBase:nativeStateBase,patch:[{key:'CONTROLLER',content,timeStamp:now}]});
   };
   const control=async(keyword,args=[])=>{
    await send({keyword,arguments:args,timestamp:Math.floor(now/1000),testIds:[Number(testNumber)]});
    const [pending]=await repository.listOriginalCommands(scope,null);
    assert.equal(pending.keyword,keyword);
    const acknowledged=await timed.originalCommand.acknowledge({...read,commandNumber:pending.id});
    assert.equal(acknowledged.reason,'OK');
    return pending.id;
   };
   await timed.originalTest.read(read);
   const initial=await enter();
   assert.equal(initial.remainingMilliseconds,60000);
   for(const action of ['interrupt','cancel']){
    await assert.rejects(enter(action),error=>error.errorCode==='native_timer_exit_forbidden');
    await assert.rejects(timed.originalTest.enterTimer({...read,body:{unitAlias,action,expectedExitPhase:initial.exitPhase}}),
     error=>error.errorCode==='native_timer_exit_forbidden');
   }

   now=Date.parse(initial.startedAt)+5000;
   const pauseId=await control('pause');
   const paused=await enter();
   assert.equal(paused.status,'paused');
   const pauseTimestamp=(await run(testNumber,person)).originalResultState.nativeTestletTimers.timed.updatedAt;
   assert.equal(paused.remainingMilliseconds,Date.parse(initial.expiresAt)-Date.parse(pauseTimestamp));
   assert.ok(paused.remainingMilliseconds>=54990&&paused.remainingMilliseconds<=55000);
   now+=30000;
   await close();await open();timed=clockService();
   assert.deepEqual(await enter(),paused);
   await writeController('PAUSED');
   assert.equal((await timed.originalTest.read(read)).nativeResumePending,undefined);
   const resumeId=await control('resume');
   await close();await open();timed=clockService();
   const recovery=await timed.originalTest.read(read);
   assert.equal(recovery.laststate.CONTROLLER,'PAUSED');
   assert.equal(recovery.nativeResumePending,true);
   assert.equal((await timed.originalTest.read({token:person.token,testNumber})).nativeResumePending,undefined);
   await writeController('PAUSED');
   assert.equal((await timed.originalTest.read(read)).nativeResumePending,undefined,
    'A controller snapshot accepted after Resume takes precedence');
   assert.equal((await timed.originalCommand.acknowledge({...read,commandNumber:resumeId})).reason,
    'OK, was already marked as executed');
   assert.equal((await timed.originalTest.read(read)).nativeResumePending,undefined);
   await control('resume');
   assert.equal((await timed.originalTest.read(read)).nativeResumePending,true);
   const resumed=await enter();
   await writeController('RUNNING');
   assert.equal((await timed.originalTest.read(read)).nativeResumePending,undefined);
   assert.equal(resumed.status,'running');
   assert.equal(resumed.remainingMilliseconds,paused.remainingMilliseconds);
   const repeated=await timed.originalCommand.acknowledge({...read,commandNumber:pauseId});
   assert.equal(repeated.reason,'OK, was already marked as executed');
   assert.equal((await enter()).expiresAt,resumed.expiresAt);

   now=Date.parse(resumed.expiresAt)+1;
   assert.equal((await enter('expire')).status,'expired');
   await control('goto',['id',unitAlias,'| closed timeblock reopened - new remaining time 7']);
   const reopened=await enter();
   assert.equal(reopened.remainingMilliseconds,60000,'A monitor grant is capped at the authored minute');
   now+=500;
   assert.equal((await enter()).expiresAt,reopened.expiresAt);
   assert.ok((await enter()).remainingMilliseconds<reopened.remainingMilliseconds);
   await control('goto',['id','OUTSIDE','']);
   const cancelled=await enter();
   assert.equal(cancelled.status,'cancelled');
   assert.equal(cancelled.remainingMilliseconds,0);
  });
  for(const [action,login,leave] of [['cancel','owned-command-canonical','allowed'],['interrupt','owned-command-trial','forbidden']]){
   await t.test(`a delayed ${action} leaves the reopened timer phase unchanged`,async()=>{
    const bookletName='ORACLE.POW.PHASE.'+action.toUpperCase(),unitAlias='TIMED';
    await upload('phase-'+action+'.xml',xml('Booklet',`<Metadata><Id>${bookletName}</Id><Label>Timer phase</Label></Metadata><Units><Testlet id="phase" label="Timed block"><Restrictions><TimeMax minutes="1" leave="${leave}"/></Restrictions><Unit id="ORACLE.POW.UNIT" alias="${unitAlias}" label="Timed Unit"/></Testlet></Units>`));
    const {person}=await authenticate(login);
    const testNumber=await services.originalTest.create({token:person.token,bookletName});
    const read={token:person.token,testNumber,nativeStateProtocol:'1'};
    const scope=await current(testNumber,person);
    let now=Date.now(),sampled=0;
    const clockService=()=>createFirstSliceServices({repository,now:()=>new Date(sampled=Math.max(now,sampled+1)).toISOString(),originalXmlSchemaValidator:validator,xmlSchemaProfile:'original-19'});
    let timed=clockService();
    const timer=(body={action:'enter'},token=person.token)=>timed.originalTest.enterTimer({token,testNumber,body:{unitAlias,...body}});
    const leaveRequest=clock=>({action,...(clock.exitPhase===undefined?{}:{expectedExitPhase:clock.exitPhase})});
    const control=async(keyword,args=[])=>{
     await send({keyword,arguments:args,timestamp:Math.floor(now/1000),testIds:[Number(testNumber)]});
     const [pending]=await repository.listOriginalCommands(scope,null);
     assert.equal((await timed.originalCommand.acknowledge({...read,commandNumber:pending.id})).reason,'OK');
    };
    const goto=()=>control('goto',['id',unitAlias,'| closed timeblock reopened - new remaining time 1']);
    const snapshot=()=>run(testNumber,person);
    const assertUnchanged=async(request)=>{
     const before=await snapshot();
     const persisted=before.originalResultState.nativeTestletTimers.phase;
     const result=await timer(request);
     const after=await snapshot();
     assert.deepEqual(after.originalResultState.nativeTestletTimers,before.originalResultState.nativeTestletTimers,
      new Date(now).toISOString()+' must preserve the complete timer inventory');
     assert.deepEqual(after,before);
     assert.equal(result.status,'running');
     assert.equal(result.startedAt,persisted.startedAt);
     assert.equal(result.expiresAt,persisted.expiresAt);
     assert.equal(result.remainingMilliseconds,Date.parse(persisted.expiresAt)-sampled);
     assert.equal(result.exitSuperseded,true);
     t.diagnostic(JSON.stringify({action,unchanged:true,startedAt:persisted.startedAt,expiresAt:persisted.expiresAt,
      storedRemainingSeconds:persisted.remainingSeconds,remainingMilliseconds:result.remainingMilliseconds}));
    };
    await timed.originalTest.read(read);
    const initial=await timer();
    const delayed=leaveRequest(initial);
    now=Date.parse(initial.expiresAt)+1;
    assert.equal((await timer({action:'expire'})).status,'expired');
    await goto();
    const reopened=await timer();
    assert.equal(reopened.expiresAt,new Date(Date.parse(reopened.startedAt)+60000).toISOString());
    now=Date.parse(reopened.startedAt)+750;
    await close();await open();timed=clockService();
    await assertUnchanged(delayed);
    assert.notEqual(reopened.exitPhase,initial.exitPhase);

    const fresh=leaveRequest(reopened);
    await assert.rejects(timer(fresh,peer.person.token),error=>error.statusCode===403);
    const exited=await timer(fresh);
    const stopped=(await snapshot()).originalResultState.nativeTestletTimers.phase;
    assert.equal(exited.status,action==='cancel'?'cancelled':'paused');
    assert.equal(stopped.status,exited.status);
    assert.equal(exited.expiresAt,null);
    assert.equal(stopped.expiresAt,null);
    assert.equal(exited.remainingMilliseconds,action==='cancel'?0:Date.parse(reopened.expiresAt)-Date.parse(stopped.updatedAt));
    assert.equal(stopped.remainingSeconds,exited.remainingMilliseconds/1000);
    assert.equal(stopped.pausedFromExpiresAt,action==='cancel'?undefined:reopened.expiresAt);
    t.diagnostic(JSON.stringify({action,applied:true,status:stopped.status,expiresAt:stopped.expiresAt,remainingSeconds:stopped.remainingSeconds}));

    await (action==='cancel'?goto():control('resume'));
    const restored=await timer();
    if(action==='interrupt')assert.equal(restored.startedAt,reopened.startedAt);
    assert.notEqual(restored.exitPhase,reopened.exitPhase);
    await assertUnchanged(fresh);
    if(action==='cancel'){
     const saved=await snapshot();
     const {exitPhase:_,...legacyTimer}=saved.originalResultState.nativeTestletTimers.phase;
     await repository.mutateParticipantRun(saved,({testRun})=>({
      testRun,originalNativeTestletTimers:{phase:legacyTimer},testLogs:[],activityEvents:[]
     }));
     const legacyRun=await snapshot(),legacyClock=await timer();
     assert.match(legacyClock.exitPhase,/^[a-f0-9]{64}$/);
     assert.equal((await timer()).exitPhase,legacyClock.exitPhase);
     assert.deepEqual(await snapshot(),legacyRun);
     assert.equal((await timer(leaveRequest(legacyClock))).status,exited.status);
    }else{
     assert.equal((await timer({action})).status,exited.status,'Older clients can still perform an authorized exit');
    }
   });
  }
  await t.test('an accepted native Resume can finish after reopening an untimed Test',async()=>{
   const {person}=await authenticate('owned-command-canonical');
   const testNumber=await create('untimed:resume-recovery',person);
   const read={token:person.token,testNumber,nativeStateProtocol:'1'};
   const scope=()=>current(testNumber,person);
   const project=async(content)=>{
    const {nativeStateBase}=await services.originalTest.read(read);
    await services.originalTest.patchState({...read,stateBase:nativeStateBase,deliveryId:randomUUID(),
     patch:[{key:'CONTROLLER',content,timeStamp:Date.now()}]});
   };
   const sendControl=keyword=>send({keyword,arguments:[],timestamp:clock+949,testIds:[Number(testNumber)]});
   const acknowledge=command=>services.originalCommand.acknowledge({...read,commandNumber:command.id});
   await project('PAUSED');
   await sendControl('resume');
   await sendControl('pause');
   const [earlierResume,laterPause]=await repository.listOriginalCommands(await scope(),null);
   assert.equal(earlierResume.keyword,'resume');
   assert.equal(laterPause.keyword,'pause');
   assert.equal((await acknowledge(laterPause)).reason,'OK');
   assert.equal((await acknowledge(earlierResume)).reason,'OK');
   assert.equal((await services.originalTest.read(read)).nativeResumePending,undefined);
   assert.equal((await run(testNumber,person)).originalResultState.nativeTestletTimers,undefined);

   await sendControl('resume');
   const [resume]=await repository.listOriginalCommands(await scope(),null);
   assert.equal((await acknowledge(resume)).reason,'OK');
   await close();await open();
   const recovered=await services.originalTest.read(read);
   assert.equal(recovered.laststate.CONTROLLER,'PAUSED');
   assert.equal(recovered.nativeResumePending,true);
   assert.equal((await services.originalTest.read({token:person.token,testNumber})).nativeResumePending,undefined);
   assert.equal(await services.originalCommand.pending({token:person.token,testNumber}),'[]');
   await project('RUNNING');
   assert.equal((await services.originalTest.read(read)).nativeResumePending,undefined);
   await project('PAUSED');
   assert.equal((await acknowledge(resume)).reason,'OK, was already marked as executed');
   assert.equal((await services.originalTest.read(read)).nativeResumePending,undefined);
  });
  await t.test('an accepted native jump can finish after reopening an untimed Test',async()=>{
   await upload('jump-recovery.xml',xml('Booklet','<Metadata><Id>ORACLE.POW.GOTO</Id><Label>Jump recovery</Label></Metadata><Units>'+
    '<Unit id="ORACLE.POW.UNIT" alias="START" label="Start"/><Unit id="ORACLE.POW.UNIT" alias="NEXT" label="Next"/></Units>'));
   const {person}=await authenticate('owned-command-canonical');
   const testNumber=await services.originalTest.create({token:person.token,bookletName:'ORACLE.POW.GOTO'});
   const read={token:person.token,testNumber,nativeStateProtocol:'1'};
   const project=async(state)=>{
    const {nativeStateBase}=await services.originalTest.read(read);
    await services.originalTest.patchState({...read,stateBase:nativeStateBase,deliveryId:randomUUID(),
     patch:Object.entries(state).map(([key,content])=>({key,content,timeStamp:Date.now()}))});
   };
   const command=async(keyword,args=[])=>{
    await send({keyword,arguments:args,timestamp:clock+950,testIds:[Number(testNumber)]});
    const [pending]=await repository.listOriginalCommands(await current(testNumber,person),null);
    const acknowledgement=await services.originalCommand.acknowledge({...read,commandNumber:pending.id});
    assert.equal(acknowledgement.reason,'OK');
    return pending.id;
   };
   await project({CONTROLLER:'PAUSED',CURRENT_UNIT_ID:'START'});
   const jump=await command('goto',['id','next','']);
   await close();await open();
   const recovered=await services.originalTest.read(read);
   assert.deepEqual(recovered.nativeGotoPending,{unitAlias:'NEXT'});
   assert.equal(recovered.laststate.CURRENT_UNIT_ID,'START');
   assert.equal(recovered.laststate.CONTROLLER,'PAUSED');
   assert.equal((await services.originalTest.read({token:person.token,testNumber})).nativeGotoPending,undefined);
   assert.equal(await services.originalCommand.pending({token:person.token,testNumber}),'[]');
   await project({CONTROLLER:'RUNNING'});
   assert.deepEqual((await services.originalTest.read(read)).nativeGotoPending,{unitAlias:'NEXT'});
   await project({CURRENT_UNIT_ID:'NEXT'});
   assert.equal((await services.originalTest.read(read)).nativeGotoPending,undefined);
   assert.equal((await services.originalCommand.acknowledge({...read,commandNumber:jump})).reason,'OK, was already marked as executed');
   assert.equal((await services.originalTest.read(read)).nativeGotoPending,undefined);
   await command('goto',['id','START','']);
   assert.deepEqual((await services.originalTest.read(read)).nativeGotoPending,{unitAlias:'START'});
   await command('pause');
   assert.equal((await services.originalTest.read(read)).nativeGotoPending,undefined);
   await command('goto',['id','REMOVED','']);
   assert.equal((await services.originalTest.read(read)).nativeGotoPending,undefined);
  });
  await t.test('a jump from Pause parks the old balance until the monitor jumps back to it',async()=>{
   const block=(id,minutes)=>`<Testlet id="${id}" label="${id}"><Restrictions><TimeMax minutes="${minutes}" leave="forbidden"/></Restrictions><Unit id="ORACLE.POW.UNIT" alias="${id}" label="Owned Unit"/></Testlet>`;
   await upload('parked-timers.xml',xml('Booklet','<Metadata><Id>ORACLE.POW.PARKED</Id><Label>Parked timers</Label></Metadata><Units>'+block('ALPHA',2)+block('BRAVO',1.5)+'</Units>'));
   const {person}=await authenticate('owned-command-canonical');
   const testNumber=await services.originalTest.create({token:person.token,bookletName:'ORACLE.POW.PARKED'});
   const read={token:person.token,testNumber,nativeStateProtocol:'1'};
   let now=Date.now();
   const clockService=()=>createFirstSliceServices({repository,now:()=>new Date(now).toISOString(),originalXmlSchemaValidator:validator,xmlSchemaProfile:'original-19'});
   let timed=clockService();
   const enter=(unitAlias,gotoCommandId,pausedDisplay)=>timed.originalTest.enterTimer({...read,body:{unitAlias,action:'enter',gotoCommandId,pausedDisplay}});
   const control=async(keyword,args=[])=>{
    await send({keyword,arguments:args,timestamp:Math.floor(now/1000),testIds:[Number(testNumber)]});
    const [pending]=await repository.listOriginalCommands(await current(testNumber,person),null);
    assert.equal((await timed.originalCommand.acknowledge({...read,commandNumber:pending.id})).reason,'OK');
    return pending.id;
   };
   const goto=(alias,description='')=>control('goto',['id',alias,description]);
   const clocks=async()=>(await run(testNumber,person)).originalResultState.nativeTestletTimers;
   await timed.originalTest.read(read);
   const alpha=await enter('ALPHA');
   now+=10000;
   await control('pause');
   const alphaPaused=await enter('ALPHA');
   assert.equal(alphaPaused.status,'paused');
   await goto('BRAVO');
   assert.equal((await clocks()).ALPHA.parkedByGoto,true);
   assert.deepEqual(await enter('ALPHA'),alphaPaused);
   const bravo=await enter('BRAVO');
   assert.equal(bravo.remainingMilliseconds,90000);
   now+=12000;
   await control('pause');
   const bravoPaused=await enter('BRAVO');
   const jumpBack=await goto('ALPHA','| closed timeblock reopened - new remaining time 1');
   await close();await open();timed=clockService();
   const alphaResumed=await enter('ALPHA',jumpBack,{startedAt:alpha.startedAt,expiresAt:bravo.expiresAt,displayedSeconds:1});
   assert.equal(alphaResumed.status,'running');
   assert.equal(alphaResumed.startedAt,alpha.startedAt);
   assert.equal(alphaResumed.remainingMilliseconds,alphaPaused.remainingMilliseconds);
   assert.equal(alphaResumed.displayCeilingSeconds,undefined);
   assert.equal((await clocks()).ALPHA.parkedByGoto,undefined);
   assert.equal((await clocks()).BRAVO.parkedByGoto,true);
   assert.deepEqual(await enter('BRAVO'),bravoPaused);
   assert.equal((await timed.originalCommand.acknowledge({...read,commandNumber:jumpBack})).reason,'OK, was already marked as executed');
   assert.equal((await enter('ALPHA')).expiresAt,alphaResumed.expiresAt);
   await goto('BRAVO');
   assert.equal((await enter('BRAVO')).remainingMilliseconds,bravoPaused.remainingMilliseconds);
   assert.equal((await clocks()).ALPHA.status,'cancelled');
   await control('terminate');
   assert.equal((await clocks()).BRAVO.status,'cancelled');

   // Reopen Alpha, park it, then accept both jumps before executing the earlier one.
   await goto('ALPHA','| closed timeblock reopened - new remaining time 1');
   const reopened=await enter('ALPHA');
   now+=1000;
   await control('pause');
   const parked=await enter('ALPHA');
   await goto('BRAVO','| closed timeblock reopened - new remaining time 1');
   await enter('BRAVO');
   const earlier=await goto('ALPHA');
   const newer=await goto('BRAVO','| closed timeblock reopened - new remaining time 1');
   assert.ok(BigInt(earlier)<BigInt(newer));
   await close();await open();timed=clockService();
   assert.equal((await enter('BRAVO',newer)).status,'running');
   assert.equal((await enter('ALPHA',jumpBack)).status,'paused','Previously executed entry grants cannot be replayed');
   assert.equal((await enter('ALPHA',newer)).status,'paused','A different destination has no grant');
   const resumedDisplay={startedAt:reopened.startedAt,expiresAt:reopened.expiresAt,displayedSeconds:Math.ceil(parked.remainingMilliseconds/1000)-1};
   const late=await enter('ALPHA',earlier,resumedDisplay);
   assert.equal(late.startedAt,reopened.startedAt);
   assert.equal(late.remainingMilliseconds,parked.remainingMilliseconds);
   assert.equal(late.status,'running');
   assert.equal(late.displayCeilingSeconds,resumedDisplay.displayedSeconds);
   const clocksAfterLate=await clocks();
   assert.equal(Date.parse(late.expiresAt),Date.parse(clocksAfterLate.ALPHA.updatedAt)+parked.remainingMilliseconds);
   assert.equal(clocksAfterLate.BRAVO.status,'cancelled');
   assert.equal((await run(testNumber,person)).originalResultState.nativeTimerControl.commandId,newer);
   assert.equal((await timed.originalCommand.acknowledge({...read,commandNumber:earlier})).reason,'OK, was already marked as executed');
   await close();await open();timed=clockService();
   for(const clock of [await enter('ALPHA'),await enter('ALPHA',earlier,{...resumedDisplay,displayedSeconds:0})]){
    assert.equal(clock.status,'running');
    assert.equal(clock.startedAt,late.startedAt);
    assert.equal(clock.expiresAt,late.expiresAt);
    assert.equal(clock.displayCeilingSeconds,late.displayCeilingSeconds);
   }
   await control('pause');
   assert.equal((await clocks()).ALPHA.displayCeilingSeconds,undefined);
   await goto('BRAVO','| closed timeblock reopened - new remaining time 1');
   await enter('BRAVO');
   assert.equal((await enter('ALPHA',earlier)).status,'paused');
   const withheld=await goto('ALPHA');
   await goto('BRAVO','| closed timeblock reopened - new remaining time 1');
   await enter('BRAVO');
   await control('pause');
   assert.equal((await enter('ALPHA',withheld)).status,'paused');
   assert.equal((await clocks()).ALPHA.pendingGotoEntries,undefined);
   await control('resume');
   assert.equal((await enter('ALPHA',withheld)).status,'paused');
   const beforeTerminate=await goto('ALPHA');
   await goto('BRAVO');
   await control('terminate');
   assert.equal((await enter('ALPHA',beforeTerminate,resumedDisplay)).status,'cancelled');
  });
  await t.test('server expiry restores only the first accessible parked successor and survives a restart',async()=>{
   const unit=alias=>`<Unit id="ORACLE.POW.UNIT" alias="${alias}" label="${alias}"/>`;
   const block=id=>`<Testlet id="${id}" label="${id}"><Restrictions><TimeMax minutes="2" leave="forbidden"/></Restrictions>${unit(id)}</Testlet>`;
   await upload('parked-successor.xml',xml('Booklet','<Metadata><Id>ORACLE.POW.SUCCESSOR</Id><Label>Parked successors</Label></Metadata><Units>'+block('ALPHA')+unit('GAP')+block('BRAVO')+block('CHARLIE')+'</Units>'));
   const {person}=await authenticate('owned-command-canonical');
   for(const invalidated of [false,true]){
    const testNumber=await services.originalTest.create({token:person.token,bookletName:'ORACLE.POW.SUCCESSOR#scenario:'+String(invalidated)});
    const read={token:person.token,testNumber,nativeStateProtocol:'1'};
    let now=Date.now();
    const clockService=()=>createFirstSliceServices({repository,now:()=>new Date(now).toISOString(),originalXmlSchemaValidator:validator,xmlSchemaProfile:'original-19'});
    let timed=clockService();
    const timer=(unitAlias,action='enter')=>timed.originalTest.enterTimer({...read,body:{unitAlias,action}});
    const control=async(keyword,args=[])=>{
     await send({keyword,arguments:args,timestamp:Math.floor(now/1000),testIds:[Number(testNumber)]});
     const [pending]=await repository.listOriginalCommands(await current(testNumber,person),null);
     assert.equal((await timed.originalCommand.acknowledge({...read,commandNumber:pending.id})).reason,'OK');
     return pending.id;
    };
    const clocks=async()=>(await run(testNumber,person)).originalResultState.nativeTestletTimers;
    const project=async(state)=>{
     const {nativeStateBase}=await timed.originalTest.read(read);
     await timed.originalTest.patchState({...read,deliveryId:randomUUID(),stateBase:nativeStateBase,
      patch:Object.entries(state).map(([key,content])=>({key,content,timeStamp:now}))});
    };
    await timed.originalTest.read(read);
    await timer('ALPHA');
    for(const alias of ['CHARLIE','BRAVO','ALPHA']){
     now+=5000;
     await control('pause');
     await control('goto',['id',alias,'']);
     await timer(alias);
    }
    await project({CONTROLLER:'RUNNING',CURRENT_UNIT_ID:'ALPHA',UNITS_LOCKED_AFTER_LEAVING:'[2]'});
    const bravoPaused=await timer('BRAVO');
    assert.equal(bravoPaused.status,'paused');
    const active=await timer('ALPHA','expire');
    assert.equal(active.status,'running');
    assert.equal((await clocks()).ALPHA.expirySuccessor,undefined);
    now=Date.parse(active.expiresAt)+1;
    assert.equal((await timer('ALPHA','expire')).status,'expired');
    assert.equal((await clocks()).ALPHA.expirySuccessor.unitAlias,'BRAVO','The saved locked position is skipped');
    assert.equal((await timer('CHARLIE')).status,'paused');
    if(invalidated){
     await control('pause');
     await control('resume');
     assert.deepEqual(await timer('BRAVO'),bravoPaused,'New Monitor commands invalidate the previous transition');
    }else{
     await close();await open();timed=clockService();
     await project({CURRENT_UNIT_ID:'BRAVO',UNITS_LOCKED_AFTER_LEAVING:'[2,3]'});
     assert.deepEqual(await timer('BRAVO'),bravoPaused,'The destination must still be accessible');
     await project({UNITS_LOCKED_AFTER_LEAVING:'[2]'});
     const resumed=await timer('BRAVO');
     assert.equal(resumed.status,'running');
     assert.equal(resumed.remainingMilliseconds,bravoPaused.remainingMilliseconds);
     assert.equal(resumed.startedAt,bravoPaused.startedAt);
     assert.equal((await clocks()).ALPHA.expirySuccessor,undefined);
     assert.equal((await timer('BRAVO')).expiresAt,resumed.expiresAt);
     assert.equal((await timer('CHARLIE')).status,'paused');
    }
   }
  });
  await t.test('a monitor can reopen an inherited deadline only at the commanded destination',async()=>{
   const unit=alias=>`<Unit id="ORACLE.POW.UNIT" alias="${alias}" label="${alias}"/>`;
   await upload('nested-timer.xml',xml('Booklet',
    '<Metadata><Id>ORACLE.POW.NESTED</Id><Label>Nested timing</Label></Metadata><Units>'+
    '<Testlet id="outer" label="Outer"><Restrictions><TimeMax minutes="2" leave="forbidden"/></Restrictions>'+
    '<Testlet id="inner-a" label="A"><Restrictions><TimeMax minutes="0.5"/></Restrictions>'+unit('A')+'</Testlet>'+
    '<Testlet id="inner-b" label="B">'+unit('B')+'</Testlet></Testlet>'+unit('OUTSIDE')+'</Units>'));
   const {person}=await authenticate('owned-command-canonical');
   const testNumber=await services.originalTest.create({token:person.token,bookletName:'ORACLE.POW.NESTED'});
   const read={token:person.token,testNumber,nativeStateProtocol:'1'},scope=await current(testNumber,person);
   let now=Date.now();
   const clockService=()=>createFirstSliceServices({
    repository,now:()=>new Date(now).toISOString(),originalXmlSchemaValidator:validator,xmlSchemaProfile:'original-19'
   });
   let timed=clockService();
   const enter=(unitAlias,action='enter')=>timed.originalTest.enterTimer({...read,body:{unitAlias,action}});
   const goto=async(alias,description)=>{
    await send({keyword:'goto',arguments:['id',alias,description],timestamp:Math.floor(now/1000),testIds:[Number(testNumber)]});
    const [pending]=await repository.listOriginalCommands(scope,null);
    assert.equal(pending.keyword,'goto');
    const result=await timed.originalCommand.acknowledge({...read,commandNumber:pending.id});
    assert.equal(result.reason,'OK');
    return pending.id;
   };
   await timed.originalTest.read(read);
   const first=await enter('A');
   assert.equal(first.testletKey,'outer');
   assert.equal(first.remainingMilliseconds,120000);
   now=Date.parse(first.startedAt)+5000;
   await goto('B','| closed timeblock reopened - new remaining time 1');
   assert.equal((await enter('B')).expiresAt,first.expiresAt,'A running inherited clock keeps its deadline');
   await send({keyword:'goto',arguments:['id','B','| closed timeblock reopened - new remaining time 1',originalGotoKeepInheritedTimer],
    timestamp:Math.floor(now/1000),testIds:[Number(testNumber)]});
   const [unconfirmed]=await repository.listOriginalCommands(scope,null);
   now=Date.parse(first.expiresAt)+1;
   assert.equal((await timed.originalCommand.acknowledge({...read,commandNumber:unconfirmed.id})).reason,'OK');
   assert.equal((await enter('B')).status,'expired','A jump issued while the clock was running cannot reopen it later');

   const reopenId=await goto('B','');
   assert.equal((await enter('A')).status,'expired','Only the selected alias can consume the monitor command');
   await close();await open();timed=clockService();
   const reopened=await enter('B');
   assert.equal(reopened.remainingMilliseconds,120000);
   assert.notEqual(reopened.startedAt,first.startedAt);
   assert.equal((await enter('A')).expiresAt,reopened.expiresAt);
   now=Date.parse(reopened.expiresAt)+1;
   assert.equal((await enter('B','expire')).status,'expired');
   const duplicate=await timed.originalCommand.acknowledge({...read,commandNumber:reopenId});
   assert.equal(duplicate.reason,'OK, was already marked as executed');
   assert.equal((await enter('B')).status,'expired','A consumed monitor command cannot start another clock');
   const secondId=await goto('A','| closed timeblock reopened - new remaining time 1.5');
   assert.notEqual(secondId,reopenId);
   const restarted=await enter('A');
   assert.equal(restarted.testletKey,'outer');
   assert.equal(restarted.remainingMilliseconds,120000);
   now+=5000;
   await goto('OUTSIDE','');
   assert.equal((await enter('B')).status,'cancelled');
  });
  await t.test('19.2 reports polling exactly once per real transition in either reload order', async () => {
   const {originalCommand: command, originalTest: test} = createFirstSliceServices({
    repository, originalXmlSchemaValidator: validator, xmlSchemaProfile: 'original-19', originalUiVersion: '19.2'
   });
   const {person} = await authenticate('owned-command-canonical');
   const testNumber = await create('connection-order', person);
   const access = {token: person.token, testNumber};
   const open = () => test.read({...access, nativeStateProtocol:'1', nativeConnectionPage:'1'});
   const {testRunId} = await current(testNumber, person);
   const serverEvents = async () => (await repository.listParticipantTestLogsByWorkspace(ids.tenantId, ids.workspaceId))
    .filter(log => log.testRunId===testRunId && log.logKey==='"CONNECTION"' && log.timestamp===0)
    .map(log=>log.logContent).sort();
   const inspect = () => run(testNumber, person);
   const lose = () => command.connectionLost({...access,stillDisconnected:()=>true});
   const poll = page => command.poll({...access,body:{},nativeConnectionPage:page.nativeConnectionPage});
   const change = (content,timeStamp=40) => ({key:'CONNECTION',content,timeStamp});
   const packet = (page,patch=[change('POLLING')]) => ({
    ...access,patch,deliveryId:randomUUID(),stateBase:page.nativeStateBase,nativeConnectionPage:page.nativeConnectionPage
   });
   await test.patchState({...access,patch:[change('WEBSOCKET',1)]});
   await lose();
   const first=await open();
   assert.equal(first.laststate.CONNECTION,'LOST');
   const saved=await test.patchState(packet(first));
   assert.deepEqual(saved.appliedKeys,['CONNECTION']);
   assert.equal(saved.pollingConfirmed,undefined);
   await poll(first);
   assert.deepEqual(await serverEvents(),['LOST']);
   assert.equal((await inspect()).originalTestState.CONNECTION,'POLLING');

   await lose();
   const next=await open();
   await poll(next);
   assert.deepEqual(await serverEvents(),['LOST','LOST','POLLING']);
   const guard=(await inspect()).originalResultState.nativeWriteGuard;
   const pending=packet(next);
   const raced=await test.patchState(pending);
   assert.equal(raced.pollingConfirmed,true);
   assert.deepEqual(raced.appliedKeys,[]);
   assert.deepEqual(raced.supersededKeys,['CONNECTION']);
   assert.equal(raced.fieldBases.CONNECTION,undefined);
   assert.deepEqual(await test.patchState(pending),raced);
   assert.deepEqual((await inspect()).originalResultState.nativeWriteGuard,guard);
   for(const invalid of [
    {...packet(next),nativeConnectionPage:undefined}, {...packet(next),nativeConnectionPage:first.nativeConnectionPage},
    packet(next,[change('WEBSOCKET')]), packet(next,[change('POLLING'),change('POLLING',41)])
   ]){
    const stale=await test.patchState(invalid);
    assert.deepEqual(stale.supersededKeys,['CONNECTION']);
    assert.equal(stale.pollingConfirmed,undefined);
   }
   const companion={key:'CURRENT_UNIT_ID',content:'FRESH',timeStamp:49};
   const group=await test.patchState(packet(next,[change('POLLING'),companion]));
   assert.equal(group.pollingConfirmed,true);
   assert.deepEqual(group.appliedKeys,['CURRENT_UNIT_ID']);
   assert.deepEqual(group.supersededKeys,['CONNECTION']);
   const outdated=await test.patchState(packet(next,[change('POLLING'),{...companion,content:'OLD'}]));
   assert.deepEqual(outdated.supersededKeys,['CONNECTION','CURRENT_UNIT_ID']);
   assert.equal(outdated.pollingConfirmed,undefined);
   assert.equal((await inspect()).originalTestState.CURRENT_UNIT_ID,'FRESH');
   await lose();
   assert.equal((await test.patchState(packet(next))).pollingConfirmed,undefined);
   assert.equal((await inspect()).originalTestState.CONNECTION,'LOST');
   assert.deepEqual(await serverEvents(),['LOST','LOST','LOST','POLLING']);
  });
  await t.test('19.2 advances only the connection field and records one zero-clock row per loss and recovery', async () => {
   const currentServices = createFirstSliceServices({
    repository, originalXmlSchemaValidator: validator, xmlSchemaProfile: 'original-19', originalUiVersion: '19.2'
   });
   const {person} = await authenticate('owned-command-canonical');
   const testNumber = await create('connection-192', person);
   const access = {token: person.token, testNumber};
   const read = {...access, nativeStateProtocol: '1', nativeConnectionPage: '1'};
   const {originalCommand: command, originalTest: test} = currentServices;
   const inspect = () => run(testNumber, person);
   const {testRunId} = await current(testNumber, person);
   const events = async () => (await repository.listParticipantTestLogsByWorkspace(ids.tenantId, ids.workspaceId))
    .filter(row => row.testRunId === testRunId && row.logKey === '"CONNECTION"')
    .map(row => [row.logContent, row.timestamp]).sort();
   const expectState = async (before, mode) => {
    const after = await inspect();
    assert.deepEqual(after.originalTestState, {...before.originalTestState, CONNECTION: mode});
    assert.deepEqual(after.unitResponses, before.unitResponses);
    const prior = before.originalResultState.nativeWriteGuard;
    const revision = prior.revision + 1;
    assert.deepEqual(after.originalResultState.nativeWriteGuard,
     {...prior, revision, fields: {...prior.fields, CONNECTION: revision}});
   };
   await test.patchState({...access, patch: [
    {key: 'CONNECTION', content: 'WEBSOCKET', timeStamp: 10},
    {key: 'CURRENT_UNIT_ID', content: 'ORACLE.POW.UNIT', timeStamp: 11}
   ]});
   const old = await test.read(read);
   const page = await test.read(read);
   const before = await inspect();
   await command.connectionLost({...access, stillDisconnected: () => false});
   await command.pageConnectionLost({...access, pageId: old.nativeConnectionPage});
   await assert.rejects(command.pageConnectionLost({...access, pageId: undefined}), error => error.statusCode === 400);
   assert.deepEqual(await inspect(), before);
   const depart = () => command.pageConnectionLost({...access, pageId: page.nativeConnectionPage});
   await Promise.all([depart(), depart()]);
   await expectState(before, 'LOST');
   assert.deepEqual(await events(), [['LOST', 0]]);
   const stale = await test.patchState({...access, stateBase: page.nativeStateBase, deliveryId: randomUUID(),
    patch: [{key: 'CONNECTION', content: 'WEBSOCKET', timeStamp: 12}]});
   assert.deepEqual(stale.supersededKeys, ['CONNECTION']);
   assert.equal((await inspect()).originalTestState.CONNECTION, 'LOST');
   const next = await test.read(read);
   const lost = await inspect();
   assert.equal(await command.pending(access), '[]');
   await assert.rejects(command.poll({...access, body: {lastCommandId: 'bad'}}), error => error.statusCode === 500);
   await assert.rejects(command.poll({...access, token: peer.person.token, body: {}}), error => error.statusCode === 403);
   assert.deepEqual(await inspect(), lost);
   const bases = [];
   await assert.rejects(command.poll({...access, body: {}, nativeConnectionPage: old.nativeConnectionPage,
    acceptConnectionRevision: value => bases.push(value)}), error => error.statusCode === 403);
   assert.deepEqual(await inspect(), lost);
   assert.deepEqual(bases, []);
   const resume = () => command.poll({...access, body: {}, nativeConnectionPage: next.nativeConnectionPage,
    acceptConnectionRevision: value => bases.push(value)});
   await Promise.all([resume(), resume()]);
   await expectState(lost, 'POLLING');
   const expectedBase = {...next.nativeStateBase, revision: next.nativeStateBase.revision + 1};
   assert.deepEqual(bases, [expectedBase.revision, expectedBase.revision]);
   assert.deepEqual(await events(), [['LOST', 0], ['POLLING', 0]]);
   const recovered = await inspect();
   await depart();
   await resume();
   assert.deepEqual(await inspect(), recovered);
   const write = await test.patchState({...access, stateBase: expectedBase, deliveryId: randomUUID(),
    patch: [{key: 'CONNECTION', content: 'WEBSOCKET', timeStamp: 19}]});
   assert.deepEqual(write.appliedKeys, ['CONNECTION']);
   const online = await inspect();
   assert.equal(online.originalTestState.CONNECTION, 'WEBSOCKET');
   // A global broadcaster cleanup closes retained sockets without logging LOST.
   // Only the current authenticated page can resume from that unchanged state.
   const rowsBeforeCleanup = await events();
   await command.poll({...access, body:{}, acceptConnectionRevision:value=>bases.push(value)});
   await assert.rejects(command.poll({...access, body:{}, nativeConnectionPage:old.nativeConnectionPage,
    acceptConnectionRevision:value=>bases.push(value)}), error=>error.statusCode===403);
   assert.equal(bases.length, 3);
   await resume();
   assert.equal(bases.length, 4);
   assert.equal(bases[3], online.originalResultState.nativeWriteGuard.fields.CONNECTION);
   assert.deepEqual(await inspect(), online);
   assert.deepEqual(await events(), rowsBeforeCleanup);
   await command.connectionLost({...access, stillDisconnected: () => true});
   await expectState(online, 'LOST');
   await command.connectionLost({...access, stillDisconnected: () => true});
   assert.deepEqual(await events(), [['LOST', 0], ['LOST', 0], ['POLLING', 0]]);
   const pageAfterDrop = await test.read(read);
   const untouched = pageAfterDrop.nativeStateBase;
   await test.patchState({...access, patch: [{key:'CURRENT_UNIT_ID', content:'NEWER', timeStamp:24}]});
   let revision;
   await command.poll({...access, body:{}, nativeConnectionPage:pageAfterDrop.nativeConnectionPage,
    acceptConnectionRevision:value=>{revision=value;}});
   assert.equal(revision, untouched.revision + 2);
   const grouped = await test.patchState({...access, deliveryId:randomUUID(),
    stateBase:{...untouched, segments:[
     {start:1, revision, controlEpoch:untouched.controlEpoch},
     {start:2, revision:untouched.revision, controlEpoch:untouched.controlEpoch}
    ]}, patch:[
     {key:'CURRENT_UNIT_ID', content:'OLD', timeStamp:25},
     {key:'CONNECTION', content:'WEBSOCKET', timeStamp:26},
     {key:'CURRENT_UNIT_ID', content:'OLD', timeStamp:27}
    ]});
   assert.deepEqual(grouped.appliedKeys, ['CONNECTION']);
   assert.deepEqual(grouped.supersededKeys, ['CURRENT_UNIT_ID']);
   assert.equal(grouped.currentSuperseded,true);
   assert.deepEqual((await inspect()).originalTestState, {CURRENT_UNIT_ID:'NEWER', CONNECTION:'WEBSOCKET'});
   await command.connectionLost({...access, stillDisconnected: () => true});
   const loss = await inspect(), savedRows = await events();
   const reached = Promise.withResolvers(), release = Promise.withResolvers();
   const delayed = createFirstSliceServices({
    repository: {...repository, async mutateParticipantRun(scope, transform) {
     reached.resolve();await release.promise;
     return repository.mutateParticipantRun(scope, transform);
    }},
    originalXmlSchemaValidator:validator, xmlSchemaProfile:'original-19', originalUiVersion:'19.2'
   });
   const pending = delayed.originalCommand.poll({...access, body:{}, nativeConnectionPage:pageAfterDrop.nativeConnectionPage});
   try {
    await Promise.race([reached.promise, pending]);
    await services.originalAuthentication.logout({token: person.token});
   } finally {release.resolve();}
   await assert.rejects(pending, error=>error.statusCode===403);
   assert.deepEqual(await inspect(), loss);
   assert.deepEqual(await events(), savedRows);
  });
  await t.test('deleting only the commander retains recipient commands and clears its private creator reference',async()=>{
   const group='ORACLE.RETIRED.COMMANDER',now=new Date().toISOString();await repository.getOrCreateOriginalParticipantGroup({...ids,groupKey:group,groupLabel:'Retired commander',createdAt:now});
   await repository.bindOriginalLoginGroup({...ids,loginKey:monitorName,groupKey:group,groupSnapshotKey:group,authenticatedAt:now});
   const recipient=await current(peerId,peer.person),before=await repository.listOriginalCommands(recipient,null),deleted=await repository.deleteOriginalGroupResults({...ids,groups:[group]});assert.equal(deleted.deletedPersonCount,1);assert.deepEqual(await repository.listOriginalCommands(recipient,null),before);
   await assert.rejects(send({keyword:'stale commander',timestamp:clock,testIds:[Number(peerId)]}),e=>[401,410].includes(e.statusCode));
   if(kind==='file'){const state=JSON.parse(await readFile(file,'utf8'));assert.ok(Object.values(state.originalNativeCommands).some(row=>row.testNumber===peerId));for(const row of Object.values(state.originalNativeCommands).filter(row=>row.testNumber===peerId))assert.equal(row.commanderParticipantSessionId,null);}
   if(kind==='sqlite'){const control=new DatabaseSync(file);try{const rows=control.prepare('SELECT commander_participant_session_id FROM original_native_commands WHERE test_number=?').all(peerId);assert.ok(rows.length);assert.ok(rows.every(row=>row.commander_participant_session_id===null));}finally{control.close();}}
   if(kind==='postgres'){const control=new Pool({connectionString:url.toString()});try{const rows=(await control.query('SELECT commander_participant_session_id FROM original_native_commands WHERE test_number=$1',[peerId])).rows;assert.ok(rows.length);assert.ok(rows.every(row=>row.commander_participant_session_id===null));}finally{await control.end();}}
  });
  await t.test('generic Test deletion physically retires native deliveries and never resets the global command counter',async()=>{
   const testScope=await current(peerId,peer.person),before=await repository.reserveOriginalCommandNumber();await repository.deleteTestRunsByIds([testScope.testRunId]);await assert.rejects(repository.listOriginalCommands(testScope,null));const after=await repository.reserveOriginalCommandNumber();assert.equal(BigInt(after),BigInt(before)+1n);
  });
 }finally{await close();if(created)await pool.query(`DROP SCHEMA "${schema}" CASCADE`);await pool?.end();await rm(dir,{recursive:true,force:true});}
});
