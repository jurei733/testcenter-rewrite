import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {access,mkdtemp,mkdir,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {pathToFileURL} from 'node:url';
import {chromium} from 'playwright';
import {createFirstSliceServices} from '@testcenter-rewrite-app/application';
import {createSqliteFirstSliceStorage} from '@testcenter-rewrite-app/sqlite-store';
import {prepareOriginalXmlSchemaValidator} from '../packages/application/dist/packages/application/src/original-xml-schema.js';
import {populateWorkspace} from './native-workspace-deletion-fixture.mjs';
import {runWorkspaceDeletion,signInNativeAdmin} from './original-workspace-deletion-smoke.mjs';
import {bindNativeSmokeServerOwner,stopNativeSmokeServer} from './native-monitor-smoke-io.mjs';
import {raceWithSmokeDeadline} from './smoke-deadline.mjs';

const frontendRoot=resolve(process.env.UI_SMOKE_FRONTEND_ROOT||'.');
await access(join(frontendRoot,'dist/apps/web/browser/index.html'));
const scratch=await mkdtemp(join(tmpdir(),'owned-native-workspace-delete-'));
const failureArtifacts=process.env.UI_SMOKE_ARTIFACT_DIR?resolve(process.env.UI_SMOKE_ARTIFACT_DIR):scratch;
const artifacts=process.env.UI_SMOKE_ARTIFACT_DIR?join(failureArtifacts,'native-workspace-delete'):scratch;
await mkdir(artifacts,{recursive:true});
console.log(`owned_artifacts=${artifacts}`);
const file=join(scratch,'owned.sqlite');
const schemaCache=resolve(process.env.FIRST_SLICE_XML_SCHEMA_CACHE||'.data/original-xml-schemas');
const validator=await prepareOriginalXmlSchemaValidator(schemaCache,false);
const storage=createSqliteFirstSliceStorage(file);
const repository=storage.repository;
const clock={value:Date.now()},now=()=>new Date(clock.value).toISOString();
const services=createFirstSliceServices({repository,now,originalXmlSchemaValidator:validator,xmlSchemaProfile:'original-19'});
const password='Owned-workspace-delete-9!',wrongPassword='Owned-workspace-wrong-9!';
const rootUsername='owned-workspace-root',readerUsername='owned-workspace-reader';
const markers=[],errors=[];
const mark=key=>{markers.push(key);console.log(`native_workspace_delete=${key}:passed`);};
let server,browser,page,base,rootToken;

const workspacePath=scope=>`/api/v1/tenants/${scope.tenantKey}/workspaces/${scope.workspaceKey}`;
const nativePath=scope=>`/workspace/${scope.number}`;
const quote=value=>'"'+value.replaceAll('"','""')+'"';
const order=rows=>rows.sort((left,right)=>JSON.stringify(left).localeCompare(JSON.stringify(right)));
// Read only the disposable owned store. Discover the actual schema so the proof
// also detects persisted orphan rows outside the visible directory projections.
function scopedRows(scopes){
 const database=new DatabaseSync(file,{readOnly:true});
 try{
  database.exec('PRAGMA busy_timeout=1000');
  const tables=database.prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name").all().map(row=>row.name).filter(name=>{
   const columns=database.prepare('PRAGMA table_info('+quote(name)+')').all().map(column=>column.name);
   return columns.includes('tenant_id')&&columns.includes('workspace_id');
  });
  assert.ok(tables.length>=24);
  return scopes.map(scope=>{
   const rows=Object.fromEntries(tables.map(table=>[table,order(database.prepare(`SELECT * FROM ${quote(table)} WHERE tenant_id=? AND workspace_id=?`).all(scope.tenantId,scope.workspaceId))]));
   rows.participant_access_credentials=database.prepare('SELECT * FROM participant_access_credentials WHERE participant_session_id=?').all(scope.participantSessionId);
   rows.participant_connection_presence=database.prepare('SELECT * FROM participant_connection_presence WHERE test_run_id=?').all(scope.testRunId);
   return rows;
  });
 }finally{database.close();}
}
async function request(path,{token=rootToken,native=false,method='GET',body,status=200,accept='application/json'}={}){
 const reply=await fetch(base+path,{method,signal:AbortSignal.timeout(15000),headers:{Accept:accept,
  ...token?{[native?'AuthToken':'Authorization']:native?token:'Bearer '+token}:{},...body===undefined?{}:{'Content-Type':'application/json'}},
  ...body===undefined?{}:{body:JSON.stringify(body)}});
 assert.equal(reply.status,status,method+' '+path);
 return reply;
}
const json=async(path,options)=>(await request(path,options)).json();
const nativeDelete=(ids,token,status)=>request('/workspaces',{method:'DELETE',native:true,token,status,body:{ws:ids,p:password}});
const audits=async()=> (await json('/api/v1/admin/audit-events?eventType=workspace_deleted&limit=100')).items;
const card=(view,displayName)=>view.locator(`[data-cy="workspace-card-${displayName}"] button`);
async function createOperator(username,scopes,accessMode){
 const initialPassword='Owned-workspace-initial-9!';
 const {adminUser}=await services.adminDirectory.createAdminUser({sessionToken:rootToken,username,password:initialPassword,
  roleAssignments:scopes.map(({tenantKey,workspaceKey})=>({role:'workspace_admin',tenantKey,workspaceKey,accessMode}))});
 const first=(await services.adminAuth.signIn({username,password:initialPassword})).adminSession.token;
 await services.adminAuth.changeOwnPassword({sessionToken:first,password});
 return {id:adminUser.adminUserId,token:(await services.adminAuth.signIn({username,password})).adminSession.token};
}
async function seed(tenant,workspaceKey,displayName,label){
 const workspace=await services.platform.createWorkspace({tenantKey:tenant.tenantKey,workspaceKey,displayName});
 const fixture=await populateWorkspace({repository,clock,now,tenant,kind:'sqlite'},workspace,label,validator);
 const attachmentId='att-'+Buffer.from(JSON.stringify([fixture.testRunId,'OWNED.WS.DELETE.UNIT','owned-photo'])).toString('base64url');
 await repository.saveAttachmentFile({attachmentFileId:randomUUID(),attachmentId,tenantId:workspace.tenantId,workspaceId:workspace.workspaceId,
  fileName:'owned-photo.png',mediaType:'image/png',dataBase64:'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jgR0AAAAASUVORK5CYII=',createdAt:now()});
 return {...fixture,displayName,number:await repository.getOrCreateOriginalWorkspaceNumber(workspace)};
}
const nativeFile=async(scope,token)=>Buffer.from(await (await request(nativePath(scope)+'/file/Unit/unit.xml',{native:true,token})).arrayBuffer());
const fileList=async scope=> (await json(workspacePath(scope)+'/source-packages')).items;

try{
 const tenant=await services.platform.createTenant({tenantKey:'workspace-delete-owned',displayName:'Eigener Mandant'});
 const foreignTenant=await services.platform.createTenant({tenantKey:'workspace-delete-peer',displayName:'Anderer Mandant'});
 const target=await seed(tenant,'disposable-study','Entbehrlicher Arbeitsbereich Ω','target');
 const retained=await seed(tenant,'retained-study','Weiterführende Studie Ω','keep');
 const foreign=await seed(foreignTenant,target.workspaceKey,target.displayName,'foreign');
 const scopes=[target,retained,foreign];
 const {adminUser:root}=await services.adminAuth.bootstrapAdminUser({username:rootUsername,password});
 rootToken=(await services.adminAuth.signIn({username:rootUsername,password})).adminSession.token;
 const reader=await createOperator(readerUsername,scopes,'read_only');
 const writer=await createOperator('owned-workspace-writer',[target],'read_write');
 assert.ok(scopes.every(scope=>/^[1-9][0-9]*$/u.test(scope.number)));
 assert.equal(new Set(scopes.map(scope=>scope.number)).size,scopes.length);
 await storage.shutdown();

 const api=pathToFileURL(resolve('apps/api/dist/apps/api/src/index.js')).href;
 const owner=new URL('./native-monitor-smoke-io.mjs',import.meta.url).href;
 server=spawn(process.execPath,['--input-type=module','-e',`
  import {createProductionApiServer} from ${JSON.stringify(api)};
  import {bindNativeSmokeServerOwner} from ${JSON.stringify(owner)};
  const server=await createProductionApiServer();bindNativeSmokeServerOwner(server);
  server.listen(0,'127.0.0.1',()=>process.send({port:server.address().port}));
 `],{cwd:frontendRoot,stdio:['ignore','ignore','inherit','ipc'],env:{...process.env,FIRST_SLICE_STORE:'sqlite',FIRST_SLICE_SQLITE_FILE:file,
  FIRST_SLICE_BOOTSTRAP_DEMO:'false',FIRST_SLICE_OPERATOR_AUTH_REQUIRED:'true',FIRST_SLICE_PROOF_OF_WORK_SCOPES:'',
  FIRST_SLICE_XML_SCHEMA_PROFILE:'original-19',FIRST_SLICE_XML_SCHEMA_CACHE:schemaCache,FIRST_SLICE_XML_SCHEMA_DOWNLOAD:'false'}});
 const port=await raceWithSmokeDeadline(new Promise((done,reject)=>{
  server.once('message',message=>done(message.port));server.once('error',reject);server.once('exit',()=>reject(Error('Owned API exited before readiness.')));
 }),20000,()=>{throw Error('Owned workspace API startup timed out.');});
 base='http://127.0.0.1:'+port;

 const sourceFiles=await Promise.all(scopes.map(fileList));
 const originalUnitFiles=await Promise.all(scopes.map(scope=>nativeFile(scope,reader.token)));
 for(const source of sourceFiles)assert.ok(source.length>=3);
 for(const bytes of originalUnitFiles)assert.ok(bytes.includes(Buffer.from('Owned deletion Unit')));
 const saved=scopedRows(scopes);
 const erasedRows=Object.fromEntries(Object.entries(saved[0]).filter(([,rows])=>rows.length).map(([table,rows])=>[table,rows.length]));
 for(const name of ['workspaces','original_workspace_numbers','source_packages','participant_roster_entries','participant_sessions',
  'test_runs','original_test_numbers','original_native_units','workspace_reviews','participant_test_logs','attachment_files',
  'admin_role_assignments','participant_connection_presence','participant_login_attempts','original_login_bindings','original_native_commands']){
  assert.ok(erasedRows[name]>0,`Expected populated owned table ${name}.`);
 }
 const originalAudits=await audits();
 const assertWorkspaceRetained=async()=>{
  assert.deepEqual(scopedRows(scopes),saved);
  assert.deepEqual(await fileList(target),sourceFiles[0]);
  assert.deepEqual(await audits(),originalAudits);
 };
 await nativeDelete([target.number],null,401);
 await nativeDelete([target.number],reader.token,403);
 await nativeDelete([target.number],writer.token,403);
 await request(nativePath(foreign)+'/files',{native:true,token:writer.token,status:404});
 await request(workspacePath(foreign),{token:writer.token,status:403});
 await assertWorkspaceRetained();
 mark('real-denials-preserve-all-scoped-data-and-audit');

 const headful=['1','true','yes','on'].includes(String(process.env.UI_SMOKE_HEADFUL||'').toLowerCase());
 browser=await chromium.launch({headless:process.env.CI==='true'&&!headful,
  ...process.env.UI_SMOKE_BROWSER_CHANNEL?{channel:process.env.UI_SMOKE_BROWSER_CHANNEL}:{}});
 const browserContext=await browser.newContext({viewport:{width:1280,height:844},locale:'de-DE'});
 const readerContext=await browser.newContext({viewport:{width:390,height:844},locale:'de-DE'});
 page=await browserContext.newPage();
 const readerPage=await readerContext.newPage();
 for(const current of [page,readerPage])current.on('pageerror',error=>errors.push(String(error)));
 const deletions=[];
 page.on('response',reply=>{if(reply.request().method()==='DELETE')deletions.push(reply);});
 await signInNativeAdmin(readerPage,base,readerUsername,password);
 assert.equal(await readerPage.locator('[data-cy="goto-superadmin-settings"]').count(),0);
 const browserToken=await signInNativeAdmin(page,base,rootUsername,password);
 await page.locator('[data-cy="goto-superadmin-settings"]').click();
 const nativeResult=await runWorkspaceDeletion({page,workspaceId:target.number,workspaceLabel:target.displayName,
  screen:'desktop',browserToken,deletions,password,wrongPassword,artifacts,assertWorkspaceRetained,
  assertWorkspaceDeleted:async()=>{
   await request(workspacePath(target),{status:404});
   const directory=await json('/workspaces',{native:true});
   assert.equal(directory.some(row=>String(row.id)===target.number),false);
   assert.ok(directory.some(row=>String(row.id)===foreign.number&&row.name===target.displayName));
  }});
 mark('keyboard-cancel-wrong-password-and-one-real-native-delete');

 const after=scopedRows(scopes);
 assert.ok(Object.values(after[0]).every(rows=>rows.length===0));
 assert.deepEqual(after.slice(1),saved.slice(1));
 await request(nativePath(target)+'/files',{native:true,token:reader.token,status:404});
 await request('/test/'+target.testNumber,{native:true,token:target.person.token,status:403});
 for(const [index,scope] of scopes.entries()){
  const directory=await json(`/api/v1/tenants/${scope.tenantKey}/workspaces`);
  assert.equal(directory.items.some(row=>row.workspaceId===scope.workspaceId),index!==0);
  if(index===0)continue;
  assert.deepEqual(await fileList(scope),sourceFiles[index]);
  assert.deepEqual(await nativeFile(scope,reader.token),originalUnitFiles[index]);
  await request(`/test/${scope.testNumber}/unit/OWNED.WS.DELETE.UNIT`,{native:true,token:scope.person.token});
 }
 mark('complete-aggregate-gone-and-exact-same-tenant-and-foreign-data-retained');

 const events=await audits();
 assert.equal(events.length,originalAudits.length+1);
 const eventsAdded=events.filter(event=>!originalAudits.some(previous=>previous.adminAuditEventId===event.adminAuditEventId));
 assert.equal(eventsAdded.length,1);
 const event=eventsAdded[0];
 assert.equal(event.eventType,'workspace_deleted');assert.equal(event.actorAdminUserId,root.adminUserId);
 assert.equal(event.subjectAdminUserId,null);assert.equal(event.summary,'Native workspace deleted');
 assert.deepEqual(event.details,{native:true,tenantId:target.tenantId,workspaceId:target.workspaceId,workspaceNumber:target.number});
 assert.ok(!JSON.stringify(event).includes(password)&&!JSON.stringify(event).includes(wrongPassword));
 const users=await json('/api/v1/admin/users?limit=100');
 for(const id of [reader.id,writer.id]){
  const user=users.items.find(item=>item.adminUser.adminUserId===id);assert.ok(user);
  assert.ok(user.roleAssignments.every(assignment=>assignment.workspaceId!==target.workspaceId));
 }
 mark('one-scoped-native-audit-and-only-target-role-removal');

 await readerPage.reload({waitUntil:'domcontentloaded'});
 await readerPage.locator('#originalOperatorStarterHeader').waitFor();
 await card(readerPage,retained.displayName).click();
 await readerPage.locator('#originalWorkspaceFiles[aria-busy="false"]').waitFor();
 await readerPage.getByRole('heading',{name:`Verwaltung "${retained.displayName}" (RO)`}).waitFor();
 assert.equal(new URL(readerPage.url()).pathname,`/app/admin/${retained.number}/files`);
 assert.deepEqual(errors,[]);
 await readerPage.screenshot({path:join(artifacts,'retained-native-files.png')});
 mark('existing-reader-opens-preserved-native-files-after-reload');
 await writeFile(join(artifacts,'results.json'),JSON.stringify({verified:true,markers,requests:nativeResult.workspaceRequests,
  target:{tenantKey:target.tenantKey,workspaceKey:target.workspaceKey,number:target.number,erasedRows},
  retained:scopes.slice(1).map(scope=>({tenantKey:scope.tenantKey,workspaceKey:scope.workspaceKey,number:scope.number})),
  audit:{eventType:event.eventType,details:event.details},fullOriginalParityProven:false},null,2));
}catch(error){
 await page?.screenshot({path:join(failureArtifacts,'failure.png')}).catch(()=>{});
 await writeFile(join(failureArtifacts,'failure.json'),JSON.stringify({error:String(error),markers,url:page?.url(),pageErrors:errors},null,2)).catch(()=>{});
 throw error;
}finally{
 await browser?.close();
 await storage.shutdown().catch(()=>{});
 if(server)await stopNativeSmokeServer(server);
}
