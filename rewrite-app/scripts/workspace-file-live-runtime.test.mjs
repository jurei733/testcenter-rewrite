import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createCheckedWorkspaceRoots} from '../packages/application/dist/packages/application/src/workspace-upload-batch.js';
import {createWorkspaceFileRuntime} from '../packages/application/dist/packages/application/src/workspace-file-runtime.js';
import {projectOriginalWorkspaceFile} from '../packages/application/dist/packages/application/src/source/workspace-file-projection.js';
import {workspaceZip} from './workspace-zip-fixture.mjs';
import test from 'node:test';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {prepareOriginalXmlSchemaValidator} from '../packages/application/dist/packages/application/src/original-xml-schema.js';
const originalXmlSchemaValidator=await prepareOriginalXmlSchemaValidator(resolve(process.env.FIRST_SLICE_XML_SCHEMA_CACHE || '.data/original-xml-schemas'),process.env.FIRST_SLICE_XML_SCHEMA_DOWNLOAD !== 'false');
import {Pool} from 'pg';
import {createFirstSliceServices} from '@testcenter-rewrite-app/application';
import {createInMemoryFirstSliceRepository} from '@testcenter-rewrite-app/memory-store';
import {createFileFirstSliceRepository} from '@testcenter-rewrite-app/file-store';
import {createSqliteFirstSliceStorage} from '@testcenter-rewrite-app/sqlite-store';
import {createPostgresFirstSliceStorage} from '@testcenter-rewrite-app/postgres-store';

const metadata={
 $schema:'https://raw.githubusercontent.com/verona-interfaces/metadata/master/verona-module-metadata.json',
 id:'live-player',version:'1.2.9',specVersion:'6.0',metadataVersion:'2.0',type:'player',
 name:[{lang:'de',value:'Owned live player'}]
};
const player=body=>'<html><script type="application/ld+json">'+JSON.stringify(metadata)+'</script><main>'+body+'</main></html>';
const schemas={Unit:['unit-xml','17.6'],Booklet:['testcenter-booklet-xml','18.0'],Testtakers:['testcenter-testtaker-xml','18.0'],SysCheck:['testcenter-syscheck-xml','18.0']};
const xml=(type,id,body)=>`<${type} xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:noNamespaceSchemaLocation="https://w3id.org/iqb/spec/${schemas[type].join('/')}"><Metadata>${type==='Testtakers'?'':`<Id>${id}</Id><Label>${id}</Label>`}</Metadata>${body}</${type}>`;
const unit=body=>xml('Unit','LIVE.UNIT',`<Definition player="live-player@1.2.9"><![CDATA[${body}]]></Definition>`);
const booklet=id=>xml('Booklet',id,'<Units><Testlet id="TIMER"><Restrictions><TimeMax minutes="5" leave="allowed"/></Restrictions><Unit id="LIVE.UNIT" label="Live Unit"/></Testlet></Units>');
const roster=ids=>xml('Testtakers','LIVE.PEOPLE','<Group id="owned" label="Owned"><Login name="live-person" mode="run-hot-return">'+ids.map(id=>'<Booklet>'+id+'</Booklet>').join('')+'</Login></Group>');

test('an upload skips only proven roots and still validates the combined archive', async () => {
 const scope = {tenantId:'tenant', workspaceId:'workspace'};
 const sources = [
  ['a.xml', booklet('ZIP.FIRST')], ['b.xml', booklet('ZIP.SECOND')],
  ['u.xml', unit('Original')], ['player.html', player('Initial')]
 ].map(([fileName, sourceDocument]) => ({
  ...scope, fileName, sourcePackageId:fileName, sourceDocument, status:'accepted',
  uploadedAt:'2026-10-19T00:00:00.000Z', contentStructure:null,
  mediaType:fileName.endsWith('.html') ? 'text/html' : 'application/xml'
 }));
 const calls = [];
 const runtime = createWorkspaceFileRuntime({
  repository:{}, project:projectOriginalWorkspaceFile, compile(members) {
   calls.push(members);
   return {runtimeSnapshot:{bookletEntries:[]}, diagnostics:[], members:[], sourcePackage:members[0]};
  }
 });
 const read = checked => runtime.read(scope, false, {sources:structuredClone(sources), activityEvents:[]}, checked);
 const checked = createCheckedWorkspaceRoots();
 await read();
 assert.equal(calls.length, 3);
 const [first, second, combined] = calls.splice(0);
 assert.deepEqual(combined.map(s => s.fileName), ['a.xml','u.xml','player.html','b.xml']);
 checked.add(first);
 checked.add(second);
 await read(checked);
 assert.deepEqual(calls.splice(0), [combined]);
 assert.equal(checked.has([first[0], ...first.slice(1).reverse()]), false);
 for (const field of ['workspaceId','tenantId','sourcePackageId','mediaType','fileName','sourceDocument']) {
  const changed = structuredClone(first);
  changed[1][field] += '!';
  assert.equal(checked.has(changed), false, field);
 }
 sources[2].sourceDocument = unit('Modified');
 await read(checked);
 assert.equal(calls.length, 3);
});
const kinds=process.env.FIRST_SLICE_STORE==='postgres'?['postgres']:['memory','file','sqlite'];
for(const kind of kinds)test(kind+': Source files become live without manual activation and retain test identities across current definitions',async t=>{
 const folder=await mkdtemp(join(tmpdir(),'owned-live-files-'));
 const schema='owned_live_'+randomUUID().replaceAll('-','');
 let pool,storage;
 const pg=kind==='postgres'?new URL(process.env.FIRST_SLICE_POSTGRES_URL):null;
 pg?.searchParams.set('options','-c search_path='+schema);
 try{
 if(pg){pool=new Pool({connectionString:process.env.FIRST_SLICE_POSTGRES_URL});await pool.query('CREATE SCHEMA \"'+schema+'\"');}
 const repository=kind==='memory'?createInMemoryFirstSliceRepository():kind==='file'?createFileFirstSliceRepository(join(folder,'owned.json')):
  (storage=kind==='sqlite'?createSqliteFirstSliceStorage(join(folder,'owned.sqlite')):await createPostgresFirstSliceStorage(pg.toString())).repository;
 const services=createFirstSliceServices({repository,xmlSchemaProfile:'original-19',originalXmlSchemaValidator,now:()=> '2026-10-23T12:00:00.000Z'});
 const tenant=await services.platform.createTenant({tenantKey:'live-'+randomUUID(),displayName:'Owned live'});
 const workspace=await services.platform.createWorkspace({tenantKey:tenant.tenantKey,workspaceKey:'live',displayName:'Owned live'});
 const scope={tenantKey:tenant.tenantKey,workspaceKey:workspace.workspaceKey};
 const upload=(fileName,sourceDocument,mediaType='application/xml')=>services.contentIntake.uploadWorkspaceFile({...scope,fileName,sourceDocument,mediaType}).catch(error=>assert.fail(JSON.stringify({fileName,code:error.errorCode,details:error.details})));
 let parent,run,initialOrigin,protectedFields;
 if (repository.getWorkspaceFileVersion) {
  const zip = (target, key, members) => target.contentIntake.uploadWorkspaceFile({
   tenantKey: tenant.tenantKey, workspaceKey: key, fileName: 'batch.zip', mediaType: 'application/zip',
   sourceDocument: 'data:application/zip;base64,' + workspaceZip(members).toString('base64')
  });
  const forRepository = overrides => createFirstSliceServices({
   repository: {...repository, ...overrides}, xmlSchemaProfile: 'original-19', originalXmlSchemaValidator
  });
  await t.test('a shuffled ZIP reuses its snapshot and preserves the per-file reports, dependencies and bytes', async () => {
   const members = [
    ['first.xml', booklet('ZIP.FIRST')], ['second.xml', booklet('ZIP.SECOND')],
    ['unit.xml', unit('Exact ZIP definition Ω')], ['player.html', player('ZIP player')], ['bytes.bin', Buffer.from([0, 255, 19])]
   ];
   async function load(key, fast) {
    await services.platform.createWorkspace({tenantKey: tenant.tenantKey, workspaceKey: key, displayName: key});
    let snapshots = 0, unfiltered = 0;
    const candidate = forRepository({
     ...(!fast ? {getWorkspaceFileVersion: undefined} : {}),
     async readWorkspaceFileSnapshot(...args) {
      snapshots++;
      return repository.readWorkspaceFileSnapshot(...args);
     },
     async listSourcePackagesByWorkspace(...args) {
      unfiltered++;
      return repository.listSourcePackagesByWorkspace(...args);
     }
    });
    const {archiveReport} = await zip(candidate, key, members);
    assert.equal(archiveReport.importedCount, members.length, JSON.stringify(archiveReport));
    if (fast) {
     assert.equal(unfiltered, 0);
     assert.equal(snapshots, 2, 'One catalog for the batch, one for the resulting publication');
    }
    const {items} = await services.workspaceAdminRead.getWorkspaceFileCatalog({tenantKey: tenant.tenantKey, workspaceKey: key});
    const names = new Map(items.map(item => [item.sourcePackageId, item.fileName]));
    const files = await Promise.all(items.map(async ({sourcePackageId, uploadedAt, dependencies, ...file}) => ({
     ...file, sourceDocument: (await repository.getSourcePackageById(sourcePackageId)).sourceDocument,
     dependencies: dependencies.map(({sourcePackageId: id, ...edge}) => ({...edge, target: names.get(id)}))
    })));
    assert.equal(files.length, members.length);
    return {files, report: {...archiveReport, entries: archiveReport.entries.map(({sourcePackageId, ...entry}) =>
      ({...entry, target: names.get(sourcePackageId)}))}};
   }
   assert.deepEqual(await load('batched', true), await load('reference', false));
  });
  await t.test('roster checks reuse only the complete current workspace and reject local and external duplicates', async () => {
   const people = (group, login) => xml('Testtakers','', '<Group id="' + group + '" label="Batch">' +
    '<Login name="' + login + '" mode="monitor-study"/></Group>');
   const make = key => services.platform.createWorkspace({tenantKey:tenant.tenantKey, workspaceKey:key, displayName:key});
   const other = await make('other-logins');
   const target = await make('zip-logins');
   const source = await zip(services, other.workspaceKey, [['other.xml', people('ZIP.OTHER','external-zip')]]);
   assert.equal(source.archiveReport.importedCount, 1);
   const reads = [];
   const candidate = forRepository({
    async readWorkspaceFileSnapshot(tenantId, workspaceId, documents) {
     if (documents === 'identity-checks') reads.push(workspaceId);
     return repository.readWorkspaceFileSnapshot(tenantId, workspaceId, documents);
    }
   });
   const {archiveReport} = await zip(candidate, target.workspaceKey, [
    ['one.xml', people('ZIP.ONE','zip-first')], ['two.xml', people('ZIP.TWO','zip-second')],
    ['local.xml', people('ZIP.LOCAL','ZIP-FIRST')], ['other.xml', people('ZIP.FOREIGN','EXTERNAL-ZIP')]
   ]);
   assert.deepEqual(archiveReport.entries.map(item => item.status), ['imported','imported','rejected','rejected']);
   assert.deepEqual(archiveReport.entries.slice(2).map(item => item.errorCode),
     ['source_package_testtakers_login_duplicate','source_package_testtakers_login_duplicate']);
   assert.ok(reads.includes(other.workspaceId));
   assert.ok(!reads.includes(target.workspaceId));
  });
  await t.test('original downloads reuse only their own catalog until the next publication', async () => {
   const key = 'batched';
   const reads = [];
   const candidate = forRepository({
    async readWorkspaceFileSnapshot(...args) {
     reads.push(args[2]);
     return repository.readWorkspaceFileSnapshot(...args);
    },
    async getContentReleaseActivationRevision() { assert.fail('an active live publication needs no activation'); },
    async listContentReleasesByWorkspace(...args) {
     assert.equal(args[2], 'active', 'no draft snapshots for a live publication');
     return repository.listContentReleasesByWorkspace(...args);
    }
   });
   const list = workspaceKey => candidate.workspaceAdminRead.getWorkspaceFileCatalog({
    tenantKey: tenant.tenantKey, workspaceKey, original: {includeDependencies: false}
   });
   const original = await list(key);
   const count = original.items.length;
   assert.ok(count > 0);
   original.items.splice(0);
   assert.equal((await list(key)).items.length, count);
   assert.deepEqual(reads, ['runtime']);
   assert.equal((await list('reference')).items.length, count);
   assert.deepEqual(reads, ['runtime', 'runtime']);
   const {archiveReport} = await zip(candidate, key, [['alpha.txt', 'one'], ['beta.txt', 'two']]);
   assert.equal(archiveReport.importedCount, 2);
   assert.equal((await list(key)).items.length, count + 2);
   assert.equal((await list('reference')).items.length, count);
  });
  await t.test('a competing catalog write rejects the stale reservation but keeps the committed prefix', async () => {
   const key = 'concurrent-archive';
   await services.platform.createWorkspace({tenantKey: tenant.tenantKey, workspaceKey: key, displayName: key});
   const target = {tenantKey: tenant.tenantKey, workspaceKey: key};
   let attempts = 0;
   const candidate = forRepository({
    async reserveWorkspaceFileUpload(input) {
     if (++attempts === 2) {
      await services.contentIntake.uploadWorkspaceFile({...target, fileName: 'peer.txt',
        mediaType: 'text/plain', sourceDocument: 'other writer'});
     }
     return repository.reserveWorkspaceFileUpload(input);
    }
   });
   await assert.rejects(zip(candidate, key, [['first.txt','one'], ['stale.txt','two'], ['last.txt','three']]),
    error => error.statusCode === 409 && error.errorCode === 'workspace_file_upload_conflict');
   assert.equal(attempts, 2);
   const current = await services.workspaceAdminRead.getWorkspaceFileCatalog(target);
   assert.deepEqual(current.items.map(file => file.fileName).sort(), ['Resource/first.txt', 'Resource/peer.txt']);
  });
 }
 await t.test('Source filename-derived Player IDs resolve through actual live publication and participant resources',async()=>{
  const fallbackScope={tenantKey:tenant.tenantKey,workspaceKey:'filename-player'};
  await services.platform.createWorkspace({...fallbackScope,displayName:'Owned filename Player'});
  const html='<html><title>Owned filename Player</title><main>Exact fallback Player bytes</main></html>';
  const put=(fileName,sourceDocument,mediaType='application/xml')=>services.contentIntake.uploadWorkspaceFile({...fallbackScope,fileName,sourceDocument,mediaType});
  await put('unvers.html',html,'text/html');
  await put('unit.xml',xml('Unit','FALLBACK.UNIT','<Definition player="unversioned">Owned fallback definition</Definition>'));
  const uploaded=await put('booklet.xml',xml('Booklet','FALLBACK.BOOK','<Units><Unit id="FALLBACK.UNIT" label="Fallback"/></Units>'));
  assert.equal(uploaded.importJob.status,'completed',JSON.stringify(uploaded.importJob.diagnostics));
  assert.equal(uploaded.workspaceAvailability.status,'available',JSON.stringify(uploaded.workspaceAvailability));
  await put('people.xml',xml('Testtakers','',
   '<Group id="fallback" label="Owned fallback"><Login name="fallback-person" mode="run-hot-return"><Booklet>FALLBACK.BOOK</Booklet></Login></Group>'));
  const person=await services.participantRuntime.signIn({...fallbackScope,loginKey:'fallback-person'});
  const run=await services.participantRuntime.launch({participantSessionId:person.participantSessionId,bookletKey:'FALLBACK.BOOK'});
  const state=await services.participantRuntime.getCurrentRunState({participantSessionId:person.participantSessionId,testRunId:run.testRunId,includeBookletAssets:true});
  assert.ok(JSON.stringify(state.bookletAssets).includes(html),'The actual live snapshot must contain the selected Player bytes.');
  const resource=await services.participantRuntime.getResource({participantSessionId:person.participantSessionId,resourcePath:'unvers.html'});
  assert.equal(Buffer.from(resource.dataBase64,'base64').toString(),html);
 });
 await t.test('a normal Source upload makes the whole workspace available without calling activateContentRelease',async()=>{
  await upload('player.html',player('Player version one'),'text/html');
  await upload('unit.xml',unit('Definition version one'));
  const result=await upload('a.xml',booklet('LIVE.A'));
  assert.equal(result.workspaceAvailability?.status,'available',JSON.stringify(result));
  await upload('people.xml',roster(['LIVE.A']));
  parent=await services.participantRuntime.signIn({...scope,loginKey:'live-person'});
  initialOrigin=structuredClone(await repository.getContentReleaseById(parent.contentReleaseId));
  assert.ok(initialOrigin.runtimeSnapshot.workspaceFilePublication);
  const state=await services.participantRuntime.getRuntimeState({participantSessionId:parent.participantSessionId});
  assert.deepEqual(state.booklets.map(row=>row.sourceBookletKey),['LIVE.A']);
  run=await services.participantRuntime.launch({participantSessionId:parent.participantSessionId,bookletKey:'LIVE.A'});
  await services.participantRuntime.saveProgress({testRunId:run.testRunId,unitResponse:'  Saved answer Ω\n  ',status:'paused'});
  const current=await services.participantRuntime.getCurrentRunState({participantSessionId:parent.participantSessionId,testRunId:run.testRunId,includeBookletAssets:true});
  assert.match(JSON.stringify(current.bookletAssets),/Definition version one/);assert.match(JSON.stringify(current.bookletAssets),/Player version one/);
  const persisted=await repository.getTestRunById(run.testRunId);
  assert.ok(Object.keys(persisted.testletTimers).length,'The real authored TimeMax must have a stored clock.');
  protectedFields=Object.fromEntries(['unitResponses','unitResponseFieldTimestamps','testletTimers','bookletAssignmentKey','currentUnitKey'].map(key=>[key,persisted[key]]));
 });
 await t.test('a Syscheck resolves current definitions while its choices retain metadata only',async()=>{
  await upload('check.xml',xml('SysCheck','LIVE.CHECK','<Config unit="LIVE.UNIT" savekey="private-live-key" skipnetwork="true"/>'));
  const check=await services.systemCheck.getSystemCheck({...scope,checkId:'LIVE.CHECK'});
  assert.equal(check.canSave,true);assert.match(check.unit.unitDefinition,/Definition version one/);assert.match(check.unit.playerHtml,/Player version one/);
  const choices=await services.systemCheck.listSystemCheckChoices({scopes:[scope]});assert.equal(choices.length,1);
  for(const secret of ['private-live-key','Definition version one','Player version one','saveKey','unitEntry','playerHtml'])assert.ok(!JSON.stringify(choices).includes(secret),secret);
 });
 await t.test('Unit, Player and free resource replacements use current exact bytes without publishing replacement test identities',async()=>{
  const releaseCount=(await repository.listContentReleasesByWorkspace(tenant.tenantId,workspace.workspaceId)).length;
  const beforeCount=(await repository.listImportJobsByWorkspace(tenant.tenantId,workspace.workspaceId)).length;
  await upload('unit.xml',unit('Definition version two Ω'));
  await upload('player.html',player('Player version two Ω'),'text/html');
  await upload('extra.txt',' exact resource one Ω\n','text/plain');
  await upload('extra.txt',' exact resource two Ω\n','text/plain');
  const current=await services.participantRuntime.getCurrentRunState({participantSessionId:parent.participantSessionId,testRunId:run.testRunId,includeBookletAssets:true});
  const bytes=JSON.stringify(current.bookletAssets);assert.match(bytes,/Definition version two Ω/);assert.match(bytes,/Player version two Ω/);
  assert.ok(!bytes.includes('Definition version one'));assert.ok(!bytes.includes('Player version one'));
  const resource=await services.participantRuntime.getResource({participantSessionId:parent.participantSessionId,resourcePath:'extra.txt'});
  assert.equal(Buffer.from(resource.dataBase64,'base64').toString(),' exact resource two Ω\n');
  await assert.rejects(services.participantRuntime.getResource({participantSessionId:parent.participantSessionId,resourcePath:'Testtakers/people.xml'}),error=>error.errorCode==='participant_resource_not_found');
  await repository.saveSourcePackage({sourcePackageId:randomUUID(),tenantId:tenant.tenantId,workspaceId:workspace.workspaceId,
   fileName:'private-roster.json',mediaType:'application/json',sourceDocument:'{"groups":[{"logins":[{"name":"secret","password":"private-roster-password"}]}]}',contentStructure:null,status:'accepted',uploadedAt:'2026-10-23T12:00:00.000Z'});
  await assert.rejects(services.participantRuntime.getResource({participantSessionId:parent.participantSessionId,resourcePath:'private-roster.json'}),error=>error.errorCode==='participant_resource_not_found');
  const check=await services.systemCheck.getSystemCheck({...scope,checkId:'LIVE.CHECK'});
  assert.match(check.unit.unitDefinition,/Definition version two Ω/);assert.match(check.unit.playerHtml,/Player version two Ω/);
  const report={...scope,checkId:'LIVE.CHECK',environment:[],network:[],questionnaire:[],unit:[],responses:'Owned report'};
  await assert.rejects(services.systemCheck.saveSystemCheckReport({...report,keyPhrase:'wrong'}),error=>error.errorCode==='system_check_save_key_invalid');
  const saved=await services.systemCheck.saveSystemCheckReport({...report,keyPhrase:'private-live-key'});assert.equal(saved.checkId,'LIVE.CHECK');

  const after=await repository.getTestRunById(run.testRunId);
  assert.deepEqual(Object.fromEntries(Object.keys(protectedFields).map(key=>[key,after[key]])),protectedFields);
  assert.deepEqual(await repository.getContentReleaseById(initialOrigin.contentReleaseId),initialOrigin,'The live view must not rewrite the historical release artifact.');
  assert.equal((await repository.listContentReleasesByWorkspace(tenant.tenantId,workspace.workspaceId)).length,releaseCount);
  assert.equal((await repository.listImportJobsByWorkspace(tenant.tenantId,workspace.workspaceId)).length,beforeCount);
 });
 if (repository.getWorkspaceFileVersion) await t.test('a live read only fetches the requested document and observes a concurrent replacement', async () => {
  const version = () => repository.getWorkspaceFileVersion(tenant.tenantId, workspace.workspaceId);
  const stamp = await version();
  assert.ok(stamp);
  assert.equal(await repository.getWorkspaceFileVersion('another-tenant', workspace.workspaceId), null);
  const other = kind === 'sqlite' ? createSqliteFirstSliceStorage(join(folder, 'owned.sqlite'))
    : await createPostgresFirstSliceStorage(pg.toString());
  try {
   const writer = createFirstSliceServices({repository: other.repository, xmlSchemaProfile: 'original-19', originalXmlSchemaValidator});
   let changed, reads = [], snapshots = [];
   const reader = createFirstSliceServices({xmlSchemaProfile: 'original-19', originalXmlSchemaValidator, repository: {
    ...repository,
    async listSourcePackagesByWorkspace() { assert.fail('Unexpected full workspace read'); },
    async readWorkspaceFileSnapshot(...args) {
     snapshots.push(args[2]);
     return repository.readWorkspaceFileSnapshot(...args);
    },
    async getSourcePackageById(id) {
     const source = await repository.getSourcePackageById(id);
     reads.push(source.fileName);
     if (changed) {
      const replacement = changed;
      changed = undefined;
      await writer.contentIntake.uploadWorkspaceFile({...scope, fileName: 'extra.txt', mediaType: 'text/plain', sourceDocument: replacement});
     }
     return source;
    }
   }});
   const read = async () => Buffer.from((await reader.participantRuntime.getResource({
    participantSessionId: parent.participantSessionId, resourcePath: 'extra.txt'
   })).dataBase64, 'base64').toString();
   assert.equal(await read(), ' exact resource two Ω\n');
   snapshots = [];
   reads = [];
   await other.repository.saveWorkspaceActivityEvent({
    activityEventId: randomUUID(), tenantId: tenant.tenantId, workspaceId: workspace.workspaceId,
    subjectId: parent.participantSessionId, subjectType: 'participant_session', actorId: null,
    eventType: 'participant_session_resumed', occurredAt: '2026-10-23T12:00:00.000Z', summary: 'Session resumed', details: {}
   });
   assert.equal(await version(), stamp, 'Participant activity does not change file membership');
   assert.equal(await read(), ' exact resource two Ω\n');
   assert.deepEqual(reads, ['Resource/extra.txt']);
   assert.deepEqual(snapshots, []);
   changed = 'new bytes from another connection';
   assert.equal(await read(), 'new bytes from another connection');
   assert.notEqual(await version(), stamp);
   assert.equal(await read(), 'new bytes from another connection');
   assert.deepEqual(await repository.getContentReleaseById(initialOrigin.contentReleaseId), initialOrigin);
  } finally { await other.shutdown(); }
 });
 await t.test('a later Booklet joins the same workspace and the same participant session',async()=>{
  await upload('b.xml',booklet('LIVE.B'));await upload('people.xml',roster(['LIVE.A','LIVE.B']));
  const reentered=await services.participantRuntime.signIn({...scope,loginKey:'live-person'});assert.equal(reentered.participantSessionId,parent.participantSessionId);
  const state=await services.participantRuntime.getRuntimeState({participantSessionId:parent.participantSessionId});
  assert.deepEqual(state.booklets.map(row=>row.sourceBookletKey).sort(),['LIVE.A','LIVE.B']);
  const beforeRuns=await repository.listTestRunsByParticipantSessionId(parent.participantSessionId);
  const summary=await services.workspaceAdminRead.getStudyMonitorSummary(scope);
  const expected=summary.bookletProgress.find(row=>row.bookletKey==='LIVE.B');
  assert.equal(expected.expectedParticipantCount,1);assert.equal(expected.notStartedCount,1);
  const beforeStart=await services.workspaceAdminRead.getStudyMonitorBookletDetail({...scope,bookletKey:'LIVE.B'});
  assert.equal(beforeStart.expectedParticipantCount,expected.expectedParticipantCount);
  assert.equal(beforeStart.notStartedCount,1);assert.equal(beforeStart.rosterEntryCount,1);
  assert.equal(beforeStart.testRunCount,0);assert.equal(beforeStart.participantSessionCount,0);
  assert.equal(beforeStart.unitProgress[0].rosterExpectedCount,1);
  assert.equal(beforeStart.unitProgress[0].missingResponseCount,1);
  assert.equal(beforeStart.rosterEntries[0].loginKey,'live-person');
  assert.deepEqual(await repository.listTestRunsByParticipantSessionId(parent.participantSessionId),beforeRuns);
  const second=await services.participantRuntime.launch({participantSessionId:parent.participantSessionId,bookletKey:'LIVE.B'});
  assert.notEqual(second.testRunId,run.testRunId);assert.equal(second.contentReleaseId,run.contentReleaseId);
  const monitor=await services.workspaceAdminRead.getStudyMonitorBookletDetail({...scope,bookletKey:state.booklets.find(row=>row.sourceBookletKey==='LIVE.B').bookletKey});
  assert.equal(monitor.displayLabel,'LIVE.B');assert.equal(monitor.expectedParticipantCount,1);
  assert.equal(monitor.notStartedCount,0);assert.equal(monitor.rosterEntryCount,1);
  assert.equal(monitor.participantSessionCount,1);assert.equal(monitor.testRunCount,1);
  await services.participantRuntime.saveProgress({testRunId:second.testRunId,unitResponse:'Saved B',status:'running'});
  await services.participantRuntime.completeRun({testRunId:second.testRunId,confirmTestletTimeLeave:true,confirmTestletLeaveLock:true});
  await services.participantRuntime.resumeRun({testRunId:run.testRunId});
  await services.participantRuntime.completeRun({testRunId:run.testRunId,confirmTestletTimeLeave:true,confirmTestletLeaveLock:true});
 });
 await t.test('finishing and signing in again retains the same completed tests and saved answers',async()=>{
  const before=structuredClone(await repository.listTestRunsByParticipantSessionId(parent.participantSessionId));
  assert.ok(before.every(row=>row.status==='completed'));
  const reentered=await services.participantRuntime.signIn({...scope,loginKey:'live-person'});assert.equal(reentered.participantSessionId,parent.participantSessionId);
  assert.deepEqual(await repository.listTestRunsByParticipantSessionId(parent.participantSessionId),before);
  assert.equal((await repository.listParticipantSessionsByWorkspace(tenant.tenantId,workspace.workspaceId)).length,1);
  assert.deepEqual(await repository.getContentReleaseById(initialOrigin.contentReleaseId),initialOrigin);
 });
 await t.test('canonical sessions stay pinned when later native edits restore the fixed Source origin',async()=>{
  const canonical={...structuredClone(initialOrigin),contentReleaseId:randomUUID(),releaseLabel:'Owned canonical snapshot',status:'staged',activatedAt:null};
  delete canonical.runtimeSnapshot.workspaceFilePublication;
  await repository.saveContentRelease(canonical);
  await services.contentIntake.activateContentRelease({...scope,contentReleaseId:canonical.contentReleaseId});
  // An active release is not part of native person identity. Establish the
  // separate canonical contract through an actual canonical roster account.
  const nativeUnderCanonical=await services.participantRuntime.signIn({...scope,loginKey:'live-person'});
  assert.equal(nativeUnderCanonical.participantSessionId,parent.participantSessionId);
  assert.equal(nativeUnderCanonical.contentReleaseId,initialOrigin.contentReleaseId);
  await services.workspaceAdminRead.importParticipantRoster({...scope,rosterText:JSON.stringify([{loginKey:'canonical-person',groupKey:'owned',booklets:[{id:'LIVE.A'}]}])});
  const pinned=await services.participantRuntime.signIn({...scope,loginKey:'canonical-person'});
  assert.equal(pinned.originalLoginKey,undefined);assert.equal(pinned.contentReleaseId,canonical.contentReleaseId);
  assert.notEqual(pinned.participantSessionId,parent.participantSessionId);
  const pinnedRun=await services.participantRuntime.launch({participantSessionId:pinned.participantSessionId,bookletKey:'LIVE.A'});
  await services.participantRuntime.saveProgress({testRunId:pinnedRun.testRunId,status:'paused',unitResponse:'Pinned canonical answer Ω'});
  const before=await repository.getTestRunById(pinnedRun.testRunId);
  const changed=await upload('unit.xml',unit('Definition version three Ω'));
  assert.equal(changed.workspaceAvailability.status,'available');assert.equal(changed.workspaceAvailability.contentReleaseId,initialOrigin.contentReleaseId);
  const pinnedState=await services.participantRuntime.getCurrentRunState({participantSessionId:pinned.participantSessionId,testRunId:pinnedRun.testRunId,includeBookletAssets:true});
  assert.match(JSON.stringify(pinnedState.bookletAssets),/Definition version one/);
  assert.ok(!JSON.stringify(pinnedState.bookletAssets).includes('Definition version three'));
  assert.deepEqual(await repository.getTestRunById(pinnedRun.testRunId),before);
  const returned=await services.participantRuntime.signIn({...scope,loginKey:'live-person'});
  assert.equal(returned.participantSessionId,parent.participantSessionId);
  const liveState=await services.participantRuntime.getCurrentRunState({participantSessionId:parent.participantSessionId,testRunId:run.testRunId,includeBookletAssets:true});
  assert.match(JSON.stringify(liveState.bookletAssets),/Definition version three Ω/);
  assert.deepEqual((await repository.getContentReleaseById(initialOrigin.contentReleaseId)).runtimeSnapshot,initialOrigin.runtimeSnapshot);
 });
 await t.test('a replaced Syscheck save key takes effect without exposing it in choices',async()=>{
  await upload('check.xml',xml('SysCheck','LIVE.CHECK','<Config unit="LIVE.UNIT" savekey="private-replaced-key" skipnetwork="true"/>'));
  const report={...scope,checkId:'LIVE.CHECK',environment:[],network:[],questionnaire:[],unit:[],responses:'Replacement key report'};
  await assert.rejects(services.systemCheck.saveSystemCheckReport({...report,keyPhrase:'private-live-key'}),error=>error.errorCode==='system_check_save_key_invalid');
  assert.equal((await services.systemCheck.saveSystemCheckReport({...report,keyPhrase:'private-replaced-key'})).checkId,'LIVE.CHECK');
  const choices=await services.systemCheck.listSystemCheckChoices({scopes:[scope]});assert.equal(choices.length,1);
  assert.ok(!JSON.stringify(choices).includes('private-replaced-key'));
 });
 await t.test('canonical Syschecks retain their imported identity and definition alongside native current files',async()=>{
  await services.platform.createWorkspace({tenantKey:scope.tenantKey,workspaceKey:'canonical',displayName:'Owned canonical checks'});
  const other={tenantKey:scope.tenantKey,workspaceKey:'canonical'};
  for(const [fileName,sourceDocument,mediaType]of [['player.html',player('Pinned canonical Player'),'text/html'],
   ['unit.xml',unit('Pinned canonical Unit'),'application/xml']]){
    await services.contentIntake.createSourcePackage({...other,fileName,sourceDocument,mediaType});
  }
  const source=await services.contentIntake.createSourcePackage({...other,fileName:'canonical.xml',mediaType:'application/xml',
   sourceDocument:xml('SysCheck','CANONICAL.CHECK','<Config unit="LIVE.UNIT" savekey="canonical-private-key" skipnetwork="true"/>')});
  const imported=await services.contentIntake.createImportJob({...other,sourcePackageId:source.sourcePackageId});
  assert.equal(imported.status,'completed');assert.notEqual(imported.sourcePackageId,source.sourcePackageId);
  const pinned=await services.systemCheck.getSystemCheck({...other,checkId:'CANONICAL.CHECK'});
  assert.equal(pinned.sourcePackageId,imported.sourcePackageId);assert.equal(pinned.unit.unitDefinition,'Pinned canonical Unit');
  const native=await services.contentIntake.uploadWorkspaceFile({...other,fileName:'native.xml',mediaType:'application/xml',
   sourceDocument:xml('SysCheck','NATIVE.OTHER','<Config unit="LIVE.UNIT" savekey="native-private-key" skipnetwork="true"/>')});
  assert.equal(native.workspaceAvailability.status,'available');
  await services.contentIntake.uploadWorkspaceFile({...other,fileName:'unit.xml',mediaType:'application/xml',sourceDocument:unit('Current native Unit')});
  assert.deepEqual(await services.systemCheck.getSystemCheck({...other,checkId:'CANONICAL.CHECK'}),pinned);
  const current=await services.systemCheck.getSystemCheck({...other,checkId:'NATIVE.OTHER'});
  assert.equal(current.sourcePackageId,native.sourcePackage.sourcePackageId);assert.equal(current.unit.unitDefinition,'Current native Unit');
 });
 await t.test('dependency snapshots retain published edges and see unpublished same-ID edits without timestamp changes',async()=>{
  const other={tenantKey:tenant.tenantKey,workspaceKey:'reference-snapshots'};
  await services.platform.createWorkspace({...other,displayName:'Owned dependency snapshots'});
  const put=(fileName,sourceDocument,mediaType='application/xml')=>services.contentIntake.uploadWorkspaceFile({...other,fileName,sourceDocument,mediaType});
  await put('player.html',player('Owned reference Player'),'text/html');
  const one=await put('one.xml',unit('Owned first').replaceAll('LIVE.UNIT','REF.ONE'));
  const two=await put('two.xml',unit('Owned second').replaceAll('LIVE.UNIT','REF.TWO'));
  const book=await put('book.xml',booklet('REF.BOOK').replaceAll('LIVE.UNIT','REF.ONE'));
  const references=async asset=>(await services.workspaceAdminRead.getSourcePackageDeletionReadiness({...other,sourcePackageId:asset.sourcePackage.sourcePackageId})).blockingDependencies.filter(row=>row.dependencyType==='workspace_source_package_reference').map(row=>row.dependencyId).sort();
  const original=await repository.getSourcePackageById(book.sourcePackage.sourcePackageId);
  const before=[await references(one),await references(two)];assert.ok(before[0].includes(original.sourcePackageId));assert.ok(!before[1].includes(original.sourcePackageId));
  assert.deepEqual([await references(one),await references(two)],before);
  await repository.saveSourcePackage({...original,sourceDocument:original.sourceDocument.replaceAll('REF.ONE','REF.TWO')});
  assert.ok((await references(one)).includes(original.sourcePackageId),'The recorded published dependency remains protected.');assert.ok((await references(two)).includes(original.sourcePackageId),'The new live body also contributes its current dependency.');
  assert.equal((await repository.getSourcePackageById(original.sourcePackageId)).uploadedAt,original.uploadedAt);
  await repository.saveSourcePackage(original);assert.deepEqual([await references(one),await references(two)],before);
  // This root has no recorded assembly. It exercises canonical and native
  // FileID modes together without weakening protection for published history.
  const unpublished={...original,sourcePackageId:randomUUID(),fileName:'unpublished.xml',sourceDocument:original.sourceDocument.replace('<Id>REF.BOOK</Id>','<Id>REF.UNPUBLISHED</Id>')};
  await repository.saveSourcePackage(unpublished);
  const localBefore=[await references(one),await references(two)];assert.ok(localBefore[0].includes(unpublished.sourcePackageId));assert.ok(!localBefore[1].includes(unpublished.sourcePackageId));
  await repository.saveSourcePackage({...unpublished,sourceDocument:unpublished.sourceDocument.replaceAll('REF.ONE','REF.TWO')});
  assert.ok(!(await references(one)).includes(unpublished.sourcePackageId));assert.ok((await references(two)).includes(unpublished.sourcePackageId));
  assert.equal((await repository.getSourcePackageById(unpublished.sourcePackageId)).uploadedAt,unpublished.uploadedAt);
  await repository.saveSourcePackage(unpublished);assert.deepEqual([await references(one),await references(two)],localBefore);
 });
 await t.test('native roster uploads distinguish Group ID spelling and reject an exact duplicate before replacing a file',async t=>{
  const username='owned-live-group-admin',password='Owned-Live-Group-Secret!';
  const {adminUser}=await services.adminAuth.bootstrapAdminUser({username,password});
  const {adminSession}=await services.adminAuth.signIn({username,password});
  const scopes=[];
  for(const workspaceKey of ['native-group-one','native-group-two']){
   const scope={tenantKey:tenant.tenantKey,workspaceKey};
   const workspace=await services.platform.createWorkspace({...scope,displayName:workspaceKey});
   const {tenantId,workspaceId}=workspace;
   await repository.saveAdminRoleAssignment({roleAssignmentId:randomUUID(),adminUserId:adminUser.adminUserId,
    role:'workspace_admin',accessMode:'read_write',tenantId,workspaceId,groupKey:null,monitorProfiles:[],
    monitorBookletVisibility:'visible',createdAt:'2026-10-23T12:00:00.000Z'});
   const workspacePathSegment=await repository.getOrCreateOriginalWorkspaceNumber({tenantId,workspaceId});
   scopes.push(await services.originalWorkspaceAdministration.authorizeWrite({token:adminSession.token,workspacePathSegment}));
  }
  const fileName='people.xml';
  const people=(group,name)=>xml('Testtakers','',`<Group id="${group}" label="Owned"><Login name="${name}" mode="monitor-study"/></Group>`);
  const send=(scope,source)=>services.contentIntake.uploadOriginalWorkspaceFiles({...scope,files:[{fileName,bytes:Buffer.from(source)}]});
  const [first,second]=scopes;
  const uppercase=people('OWNED.SHARED','owned-native-group-first');
  const lowercase=people('owned.shared','owned-native-group-second');
  const exact=people('OWNED.SHARED','owned-native-group-second');
  assert.equal((await send(first,uppercase)).containsErrors,false);
  const expected={error:['Duplicate group: `OWNED.SHARED` - also on workspace `native-group-one` in file `people.xml`']};
  assert.deepEqual((await send(second,exact)).report[fileName],expected);
  await assert.rejects(services.contentIntake.uploadWorkspaceFile({...second,fileName,mediaType:'application/xml',sourceDocument:lowercase}),
   error=>error.errorCode==='source_package_testtakers_group_duplicate');
  assert.equal((await send(second,lowercase)).containsErrors,false);
  const rosterId=async()=> (await services.workspaceAdminRead.getWorkspaceFileCatalog(second)).items.find(file=>file.fileType==='Testtakers').sourcePackageId;
  const previous=await rosterId();
  assert.deepEqual((await send(second,exact)).report[fileName],expected);
  assert.equal(await rosterId(),previous);
  assert.equal((await send(first,people('OWNED.RETIRED','owned-native-group-first'))).containsErrors,false);
  assert.equal((await send(second,exact)).containsErrors,false);
  assert.notEqual(await rosterId(),previous);
  const name='roster.xml';
  const logins=Array.from({length:6},(_,i)=>'roster-login-'+i);
  const list=xml('Testtakers','',`<Group id="ROSTER.ONE" label="Roster">${logins.map(login=>
    `<Login name="${login}" mode="monitor-study"/>`).join('')}</Group>`);
  const upload=(scope,fileName)=>services.contentIntake.uploadOriginalWorkspaceFiles({
    ...scope,files:[{fileName,bytes:Buffer.from(list)}]
  });
  assert.equal((await upload(first,name)).containsErrors,false);
  await t.test('native duplicate reports include login order, location and the count of other logins and groups',async()=>{
    for (const [scope,where] of [[first,''],[second,'on workspace `native-group-one` ']]) {
      const report=await upload(scope,'other.xml');
      assert.equal(report.containsErrors,true);
      assert.deepEqual(report.report['other.xml'],{error:[
        ...logins.slice(0,4).map(login=>'Duplicate login: `'+login+'` - also '+where+'in file `roster.xml`'),
        '3 more errors.'
      ]});
    }
  });
  await t.test('deleting a replacement frees all active roster names without reactivating historical files',async()=>{
    const current=async()=> (await services.workspaceAdminRead.getWorkspaceFileCatalog(first)).items
      .find(file=>file.fileName==='Testtakers/'+name);
    const before=await current();
    assert.ok(before);
    assert.equal((await upload(first,name)).containsErrors,false);
    const latest=await current();
    assert.notEqual(latest.sourcePackageId,before.sourcePackageId);
    await services.contentIntake.deleteSourcePackage({...first,sourcePackageId:latest.sourcePackageId,confirmation:latest.fileName});
    assert.equal(await current(),undefined);
    assert.equal((await upload(first,name)).containsErrors,false);
    const restored=await current();
    assert.notEqual(restored.sourcePackageId,before.sourcePackageId);
    await services.contentIntake.deleteSourcePackage({...first,sourcePackageId:restored.sourcePackageId,confirmation:restored.fileName});
    assert.equal((await upload(second,'other.xml')).containsErrors,false);
    assert.equal((await upload(first,name)).containsErrors,true);
    assert.equal(await current(),undefined);
  });
 });
 }finally{if(storage)await storage.shutdown();if(pool){await pool.query('DROP SCHEMA \"'+schema+'\" CASCADE');await pool.end();}await rm(folder,{recursive:true,force:true});}
});
