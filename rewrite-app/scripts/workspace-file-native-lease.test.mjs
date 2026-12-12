import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdtemp, readFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import test from 'node:test';
import {createFirstSliceServices, originalWorkspaceFileMutationLifetimeMs} from '@testcenter-rewrite-app/application';
import {createInMemoryFirstSliceRepository} from '@testcenter-rewrite-app/memory-store';
import {createFileFirstSliceStorage} from '@testcenter-rewrite-app/file-store';
import {createSqliteFirstSliceStorage} from '@testcenter-rewrite-app/sqlite-store';
import {createPostgresFirstSliceStorage} from '@testcenter-rewrite-app/postgres-store';
import {prepareOriginalXmlSchemaValidator} from '../packages/application/dist/packages/application/src/original-xml-schema.js';
import {withPostgresTestScope} from './postgres-test-scope.mjs';

const validator = await prepareOriginalXmlSchemaValidator(
  resolve(process.env.FIRST_SLICE_XML_SCHEMA_CACHE || '.data/original-xml-schemas'),
  process.env.FIRST_SLICE_XML_SCHEMA_DOWNLOAD !== 'false'
);
const data = path => readFile(new URL('../test-fixtures/original-testcenter/' + path, import.meta.url));
const unit = Buffer.from((await data('units/current-CY_Unit100.xml.base64')).toString(),'base64');
const player = await data('players/verona-player-simple-6.0.html');
const bookletId = 'OWNED.LEASE.BOOK';
const password = 'Owned-Native-Lease-Only-2026!';
const xml = (type, spec, text) => Buffer.from(
  `<${type} xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:noNamespaceSchemaLocation="https://w3id.org/iqb/spec/${spec}/18.0">${text}</${type}>`
);
const authored = [
  {fileName:'verona-player-simple-6.0.html',bytes:player},
  {fileName:'lease-unit.xml',bytes:unit},
  {fileName:'lease-booklet.xml',bytes:xml('Booklet','testcenter-booklet-xml',
    '<Metadata><Id>'+bookletId+'</Id><Label>Owned lease booklet</Label></Metadata><Units><Unit id="CY-UNIT.SAMPLE-100" label="Question"/></Units>')}
];
const roster = login => ({fileName:'lease-roster.xml', bytes:xml('Testtakers','testcenter-testtaker-xml',
  `<Metadata/><Group id="OWNED.LEASE" label="Owned"><Login name="${login}" pw="${password}" mode="run-hot-return"><Booklet>${bookletId}</Booklet></Login></Group>`)});
const oldPerson='lease-retired-writer-person', newPerson='lease-current-writer-person';
const rejected = error => error?.statusCode === 409 && error.errorCode === 'original_workspace_file_mutation_blocked';
const archiveJobCode='source_package_retry_in_progress';

async function verify(t, repository, phase) {
  let at=Date.now();
  const now=()=>new Date(at).toISOString();
  const baseServices=createFirstSliceServices({repository,now,originalXmlSchemaValidator:validator,requireLoginPassword:true});
  const tenant=await baseServices.platform.createTenant({tenantKey:'lease-owned-'+phase,displayName:'Owned file lease'});
  const workspace=await baseServices.platform.createWorkspace({tenantKey:tenant.tenantKey,workspaceKey:'primary',displayName:'Lease workspace'});
  const foreign=await baseServices.platform.createWorkspace({tenantKey:tenant.tenantKey,workspaceKey:'foreign',displayName:'Other workspace'});
  const ids={tenantId:tenant.tenantId,workspaceId:workspace.workspaceId};
  const scope={tenantKey:tenant.tenantKey,workspaceKey:workspace.workspaceKey};
  const owner=await baseServices.adminAuth.bootstrapAdminUser({username:'owned-lease-'+phase,password});
  const ownerId=owner.adminUser.adminUserId;
  await repository.saveAdminRoleAssignment({roleAssignmentId:randomUUID(),adminUserId:ownerId,role:'workspace_admin',
    accessMode:'read_write',nativeWorkspaceRole:'RW',...ids,groupKey:null,monitorProfiles:[],monitorBookletVisibility:'visible',createdAt:now()});
  const token=(await baseServices.adminAuth.signIn({username:'owned-lease-'+phase,password})).adminSession.token;
  const native=baseServices.originalWorkspaceAdministration;
  const access={token,workspacePathSegment:String(await repository.getOrCreateOriginalWorkspaceNumber(ids))};
  const {authority}=await native.authorizeWrite(access);
  const old=await native.acquireFileMutation({...ids,token});
  const oldAuthority={...authority,fileMutationId:old.id};
  const arrived=Promise.withResolvers(), resume=Promise.withResolvers();
  let called=false, second;
  const decorated={...repository,
    async saveParticipantRosterEntry(entry,hash,writeAuthority) {
      if(phase==='roster' && entry.loginKey===oldPerson && !called){
        called=true;arrived.resolve();await resume.promise;
      }
      return repository.saveParticipantRosterEntry(entry,hash,writeAuthority);
    },
    async publishWorkspaceFiles(input,writeAuthority) {
      if(phase==='origin' && !called){
        called=true;arrived.resolve();await resume.promise;
      }
      return repository.publishWorkspaceFiles(input,writeAuthority);
    }
  };
  const oldServices=createFirstSliceServices({repository:decorated,now,originalXmlSchemaValidator:validator,requireLoginPassword:true});
  const pending=oldServices.contentIntake.uploadOriginalWorkspaceFiles({
    ...scope,authority:oldAuthority,files:[...authored,roster(oldPerson)]
  });
  const result=pending.then(response=>({response}),error=>({error}));
  try {
    await Promise.race([arrived.promise,result.then(({error,response})=>{throw error??Error('Old native operation did not pause: '+JSON.stringify(response));})]);
    const jobs=await repository.listImportJobsByWorkspace(ids.tenantId,ids.workspaceId);
    const oldJob=jobs.find(job=>job.status==='running');
    if(phase==='roster'){
      assert.ok(oldJob);
      assert.equal(oldJob.diagnostics[0].code,archiveJobCode);
      const oldSource=await repository.getSourcePackageById(oldJob.sourcePackageId);
      assert.equal(oldSource.fileName,'Testtakers/lease-roster.xml');
      const legacy={...oldJob,importJobId:randomUUID(),sourcePackageId:randomUUID(),
        diagnostics:[{code:archiveJobCode,severity:'warning',message:'Unmarked historical or canonical reservation.'}]};
      const otherLease={...oldJob,importJobId:randomUUID(),sourcePackageId:randomUUID(),
        diagnostics:[{...oldJob.diagnostics[0],details:{nativeFileMutationLeaseDigest:'0'.repeat(64)}}]};
      const peer={...oldJob,importJobId:randomUUID(),workspaceId:foreign.workspaceId,sourcePackageId:randomUUID()};
      await repository.saveSourcePackage({...oldSource,sourcePackageId:legacy.sourcePackageId,fileName:'Resource/legacy-reservation.txt',
        mediaType:'text/plain',sourceDocument:'Owned unrelated source'});
      for(const row of [legacy,otherLease,peer])await repository.saveImportJob(row);
      assert.equal((await baseServices.workspaceAdminRead.getSourcePackageDeletionReadiness({...scope,sourcePackageId:oldSource.sourcePackageId})).canDelete,false);
      await assert.rejects(native.acquireFileMutation({...ids,token}),rejected);
      assert.equal((await repository.getImportJobById(oldJob.importJobId)).status,'running');
      at+=originalWorkspaceFileMutationLifetimeMs+100;
      await old.release();
      second=await native.acquireFileMutation({...ids,token});
      await old.release();
      await assert.rejects(native.acquireFileMutation({...ids,token}),rejected);
      const reaped=await repository.getImportJobById(oldJob.importJobId);
      assert.equal(reaped.status,'failed','a dead native reservation becomes terminal when its exact lease is taken over');
      assert.ok(reaped.finishedAt);
      assert.equal(reaped.diagnostics[0].code,'original_workspace_file_import_interrupted');
      for(const row of [legacy,otherLease,peer])assert.deepEqual(await repository.getImportJobById(row.importJobId),row);
      assert.equal((await baseServices.workspaceAdminRead.getSourcePackageDeletionReadiness({...scope,sourcePackageId:legacy.sourcePackageId})).canDelete,false);
      assert.equal((await baseServices.workspaceAdminRead.getSourcePackageDeletionReadiness({...scope,sourcePackageId:oldSource.sourcePackageId})).canDelete,true);
      assert.deepEqual(await repository.listParticipantRosterEntriesByWorkspace(ids.tenantId,ids.workspaceId),[]);
      assert.equal((await repository.listContentReleasesByWorkspace(ids.tenantId,ids.workspaceId)).some(release=>release.status==='active'),false);
      resume.resolve();
      const {error}=await result;
      assert.ok(rejected(error),'late old roster write hits the durable lease check');
      assert.deepEqual(await repository.getImportJobById(oldJob.importJobId),reaped);
      assert.deepEqual(await repository.listParticipantRosterEntriesByWorkspace(ids.tenantId,ids.workspaceId),[]);
      const writeAuthority={...authority,fileMutationId:second.id};
      const corrected=await baseServices.contentIntake.uploadOriginalWorkspaceFiles({...scope,authority:writeAuthority,files:[roster(newPerson)]});
      assert.equal(corrected.containsErrors,false,JSON.stringify(corrected.report));
      const currentRoster=await repository.listParticipantRosterEntriesByWorkspace(ids.tenantId,ids.workspaceId);
      assert.deepEqual(currentRoster.map(row=>row.loginKey),[newPerson]);
      const login=await baseServices.originalSession.login({name:newPerson,password});
      assert.deepEqual(login.claims.test.map(row=>row.id),[bookletId]);
      const deleted=await baseServices.contentIntake.deleteSourcePackage({...scope,sourcePackageId:oldSource.sourcePackageId,
        confirmation:oldSource.fileName});
      assert.equal(deleted.sourcePackageId,oldSource.sourcePackageId);
      assert.equal(await repository.getSourcePackageById(oldSource.sourcePackageId),null);
      assert.deepEqual((await repository.listParticipantRosterEntriesByWorkspace(ids.tenantId,ids.workspaceId)).map(row=>row.loginKey),[newPerson]);
      t.diagnostic('reclaim, canonical deletion readiness, old writer rejection, new roster publication and historical source deletion');
    } else {
      assert.equal(oldJob,undefined);
      assert.deepEqual((await repository.listParticipantRosterEntriesByWorkspace(ids.tenantId,ids.workspaceId)).map(row=>row.loginKey),[oldPerson]);
      at+=originalWorkspaceFileMutationLifetimeMs+100;
      second=await native.acquireFileMutation({...ids,token});
      resume.resolve();
      const {error}=await result;
      assert.ok(rejected(error),'late Origin publication is refused even when the file revision is unchanged');
      assert.equal((await repository.listContentReleasesByWorkspace(ids.tenantId,ids.workspaceId)).some(release=>release.status==='active'),false);
      assert.equal((await repository.listWorkspaceActivityEventsByWorkspace(ids.tenantId,ids.workspaceId)).some(event=>event.eventType==='content_release_activated'),false);
      const corrected=await baseServices.contentIntake.uploadOriginalWorkspaceFiles({...scope,
        authority:{...authority,fileMutationId:second.id},files:[roster(oldPerson)]});
      assert.equal(corrected.containsErrors,false,JSON.stringify(corrected.report));
      const active=(await repository.listContentReleasesByWorkspace(ids.tenantId,ids.workspaceId)).filter(release=>release.status==='active');
      assert.equal(active.length,1);
      assert.ok(active[0].runtimeSnapshot.workspaceFilePublication);
      t.diagnostic('late Origin refused by lease while the authorized successor publishes exactly one Origin');
    }
  }finally{
    resume.resolve();await result;
    await old.release();
    await second?.release();
  }
  const next=await native.acquireFileMutation({...ids,token});
  await next.release();
  const afterNormalRelease=await native.acquireFileMutation({...ids,token});
  await afterNormalRelease.release();
}

const kinds=process.env.FIRST_SLICE_STORE==='postgres'?['postgres']:['memory','file','sqlite'];
for(const kind of kinds)for(const phase of ['roster','origin']){
  test(`${kind}: native file lease takeover fences a live old ${phase} writer`,{timeout:20000},async t=>{
    const folder=await mkdtemp(join(tmpdir(),'owned-native-file-lease-'));
    const run=async connection=>{
      const storage=kind==='postgres'?await createPostgresFirstSliceStorage(connection)
        :kind==='sqlite'?createSqliteFirstSliceStorage(join(folder,'owned.sqlite'))
        :kind==='file'?await createFileFirstSliceStorage(join(folder,'owned.json'))
        :{repository:createInMemoryFirstSliceRepository(),shutdown:async()=>{}};
      try{await verify(t,storage.repository,phase);}
      finally{await storage.shutdown();}
    };
    try{
      if(kind==='postgres')await withPostgresTestScope(process.env.FIRST_SLICE_POSTGRES_URL,run);
      else await run();
    }finally{await rm(folder,{recursive:true,force:true});}
  });
}
