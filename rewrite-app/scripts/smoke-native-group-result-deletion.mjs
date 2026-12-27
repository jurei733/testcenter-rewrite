import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {access,mkdtemp,mkdir,readFile,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {pathToFileURL} from 'node:url';
import {chromium} from 'playwright';
import {createFirstSliceServices} from '@testcenter-rewrite-app/application';
import {createSqliteFirstSliceStorage} from '@testcenter-rewrite-app/sqlite-store';
import {prepareOriginalXmlSchemaValidator} from '../packages/application/dist/packages/application/src/original-xml-schema.js';
import {captureResultGroupSnapshot,assertResultGroupRetained,readStoredZipTextEntries} from './group-result-deletion-check.mjs';
import {bindNativeSmokeServerOwner,stopNativeSmokeServer} from './native-monitor-smoke-io.mjs';
import {waitForMaterialDialog} from './material-dialog-ready.mjs';
import {raceWithSmokeDeadline} from './smoke-deadline.mjs';

const frontendRoot=resolve(process.env.UI_SMOKE_FRONTEND_ROOT||'.');
await access(join(frontendRoot,'dist/apps/web/browser/index.html'));
const scratch=await mkdtemp(join(tmpdir(),'owned-native-group-delete-'));
const failureArtifacts=process.env.UI_SMOKE_ARTIFACT_DIR?resolve(process.env.UI_SMOKE_ARTIFACT_DIR):scratch;
const artifacts=process.env.UI_SMOKE_ARTIFACT_DIR?join(failureArtifacts,'native-group-result-deletion'):scratch;
await mkdir(artifacts,{recursive:true});
console.log(`owned_artifacts=${artifacts}`);
const schemaCache=resolve(process.env.FIRST_SLICE_XML_SCHEMA_CACHE||'.data/original-xml-schemas');
const file=join(scratch,'owned.sqlite');
const storage=createSqliteFirstSliceStorage(file);
const services=createFirstSliceServices({repository:storage.repository,
 originalXmlSchemaValidator:await prepareOriginalXmlSchemaValidator(schemaCache,false),xmlSchemaProfile:'original-19'});
const password='Owned-group-delete-changed-9!';
const selected='OWNED.DELETE.SELECTED',retained='OWNED.DELETE.RETAINED';
const selectedLabel='Zu löschende Gruppe Ω',retainedLabel='Unberührte Gruppe Ω';
const selectedGroupLabel=index=>index===0?selectedLabel:'Andere Lerngruppe '+index+' Ω';
const target={tenantKey:'delete-group-a',workspaceKey:'shared-results',displayName:'Eigene Gruppenergebnisse Ω'};
const otherWorkspaces=[
 {tenantKey:target.tenantKey,workspaceKey:'other-results',displayName:'Andere Studie Ω'},
 {tenantKey:'delete-group-b',workspaceKey:target.workspaceKey,displayName:'Anderer Mandant Ω'}
];
const scopes=[target,...otherWorkspaces];
const workspacePath=scope=>`/api/v1/tenants/${scope.tenantKey}/workspaces/${scope.workspaceKey}`;
const nativePath=scope=>`/workspace/${scope.number}`;
const xml=(type,body)=>`<${type} xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:noNamespaceSchemaLocation="https://w3id.org/iqb/spec/${type==='Unit'?'unit-xml/17.6':type==='Booklet'?'testcenter-booklet-xml/18.0':'testcenter-testtaker-xml/18.0'}">${body}</${type}>`;
const markers=[],errors=[];
const mark=key=>{markers.push(key);console.log(`native_group_deletion=${key}:passed`);};
let server,browser,page,base,rootToken,writerToken,readerToken,foreignToken;
let stamp=1793782800000;

async function seed(scope,index,reviewBody){
 await services.platform.createWorkspace(scope);
 const upload=(fileName,sourceDocument,mediaType='application/xml')=>services.contentIntake.uploadWorkspaceFile({...scope,fileName,sourceDocument,mediaType});
 const player={$schema:'https://raw.githubusercontent.com/verona-interfaces/metadata/master/verona-module-metadata.json',
  id:'owned-group-player',version:'1.0.0',specVersion:'6.0',metadataVersion:'2.0',type:'player',name:[{lang:'de',value:'Owned Player'}]};
 await upload('player.html','<html><script type="application/ld+json">'+JSON.stringify(player)+'</script></html>','text/html');
 await upload('unit.xml',xml('Unit','<Metadata><Id>OWNED.DELETE.UNIT</Id><Label>Eigene Aufgabe</Label></Metadata><Definition player="owned-group-player@1.0.0">Owned</Definition>'));
 for(const id of ['A','B'])await upload(id+'.xml',xml('Booklet',`<Metadata><Id>OWNED.DELETE.${id}</Id><Label>Testheft ${id}</Label></Metadata><Units><Unit id="OWNED.DELETE.UNIT" label="Eigene Aufgabe"/></Units>`));
 const group=(id,label,logins)=>`<Group id="${id}" label="${label}">${logins.map(login=>`<Login name="${login}" mode="run-trial"><Booklet>OWNED.DELETE.A</Booklet><Booklet>OWNED.DELETE.B</Booklet></Login>`).join('')}</Group>`;
 const users=index===0?[`owned-delete-${index}-first`,`owned-delete-${index}-second`]:[`owned-delete-${index}-first`];
 const keep=`owned-delete-${index}-keep`;
 await services.workspaceAdminRead.importParticipantRoster({...scope,rosterText:xml('Testtakers','<Metadata/>'+group(selected,selectedGroupLabel(index),users)+(index===0?group(retained,retainedLabel,[keep]):''))});
 const run=async(login,booklets)=>{
  const actor=await services.originalSession.login({name:login,password:''});
  const testNumbers=[];
  for(const [id,answered] of booklets){
   const testNumber=await services.originalTest.create({token:actor.token,bookletName:'OWNED.DELETE.'+id});
   await services.originalTest.read({token:actor.token,testNumber});
   await services.originalTest.patchState({token:actor.token,testNumber,patch:[{key:'CONTROLLER',content:'RUNNING',timeStamp:++stamp}]});
   const unit={token:actor.token,testNumber,unitName:'OWNED.DELETE.UNIT'};
   if(answered){
    await services.originalUnit.patchState({...unit,body:{newState:[{key:'PRESENTATION_PROGRESS',content:'some',timeStamp:++stamp}]}});
    await services.originalUnit.putResponse({...unit,body:{timeStamp:++stamp,dataParts:{owned:JSON.stringify({answer:`Owned response ${login} ${id} Ω`})},responseType:'owned'}});
    await services.originalReview.create({...unit,body:reviewBody});
   }
   await services.originalTest.putLog({token:actor.token,testNumber,body:[{key:'LOADCOMPLETE',content:`Owned log ${login} ${id}`,timeStamp:++stamp}]});
   testNumbers.push(testNumber);
  }
  return {login,token:actor.token,testNumbers};
 };
 const cohort=[await run(users[0],index===0?[['A',true],['B',false]]:[['A',true]])];
 if(index===0)cohort.push(await run(users[1],[['A',true]]));
 const preserved=index===0?await run(keep,[['A',true]]):cohort[0];
 return {cohort,preserved};
}

async function createOperator(username,roles){
 const initialPassword='Owned-group-delete-initial-9!';
 await services.adminDirectory.createAdminUser({sessionToken:rootToken,username,password:initialPassword,roleAssignments:roles});
 const first=(await services.adminAuth.signIn({username,password:initialPassword})).adminSession.token;
 await services.adminAuth.changeOwnPassword({sessionToken:first,password});
 return (await services.adminAuth.signIn({username,password})).adminSession.token;
}
const role=(scope,accessMode)=>({role:'workspace_admin',tenantKey:scope.tenantKey,workspaceKey:scope.workspaceKey,accessMode});
async function request(path,{token=rootToken,method='GET',body,native=false,accept='application/json',status=200}={}){
 const reply=await fetch(base+path,{method,signal:AbortSignal.timeout(15000),headers:{Accept:accept,
  ...native?{AuthToken:token}:{Authorization:'Bearer '+token},...body===undefined?{}:{'Content-Type':'application/json'}},
  ...body===undefined?{}:{body:JSON.stringify(body)}});
 assert.equal(reply.status,status,method+' '+path);
 return reply;
}
const readJson=async path=>(await request(path)).json();
const snapshotOptions={nativeResponses:true};
const snapshotGroup=(scope,group)=>captureResultGroupSnapshot(readJson,workspacePath(scope),group,snapshotOptions);
const readNative=async(path,token)=> (await request(path,{token,native:true})).json();
const writeGroup=(scope,token,status)=>request(nativePath(scope)+'/responses',{token,native:true,method:'DELETE',body:{groups:[selected]},status});

async function nativeSelectedResults(index, cohort) {
 const path = nativePath(scopes[index]);
 const token = index === 0 ? readerToken : foreignToken;
 const get = suffix => readNative(path + suffix, token);
 const results = await get('/results');
 const details = await get('/responses/detailed');
 const groups = [...(index === 0 ? [retained] : []), ...(cohort.length ? [selected] : [])].sort();
 assert.deepEqual(results.map(row => row.groupName).sort(), groups);
 assert.deepEqual(Object.keys(details).sort(), groups);
 const summary = results.filter(row => row.groupName === selected);
 if (index === 0) {
  assert.deepEqual(details[retained].map(row => [row.loginName, row.groupLabel]), [['owned-delete-0-keep', retainedLabel]]);
 }
 if (!cohort.length) {
  assert.deepEqual(summary, []);
  assert.equal(details[selected], undefined);
  return;
 }
 const answers = await get('/report/response?dataIds=' + selected);
 const groupLabel = selectedGroupLabel(index);
 const bookletsStarted = cohort.reduce((sum, participant) => sum + participant.testNumbers.length, 0);
 const numUnitsTotal = cohort.length;
 assert.equal(summary.length, 1);
 const {lastChange, ...counts} = summary[0];
 assert.ok(Number.isSafeInteger(lastChange) && lastChange > 0);
 assert.deepEqual(counts, {groupName: selected, groupLabel, bookletsStarted,
  numUnitsMin: bookletsStarted === numUnitsTotal ? 1 : 0, numUnitsMax: 1,
  numUnitsTotal, numUnitsAvg: numUnitsTotal / bookletsStarted});
 const expected = cohort.flatMap(({login, testNumbers}) => testNumbers.map((_, n) =>
  [login, 'OWNED.DELETE.' + (n === 0 ? 'A' : 'B'), selected, groupLabel]));
 const actual = details[selected].map(row => [row.loginName, row.bookletName, row.groupName, row.groupLabel]);
 assert.deepEqual(actual.sort(), expected.sort(), 'Each test must have exactly one detail row with its own group label');
 assert.deepEqual(answers.map(row => [row.loginname, row.bookletname, row.groupname, row.responses[0].content]).sort(),
  cohort.map(({login}) => [login, 'OWNED.DELETE.A', selected, JSON.stringify({answer:'Owned response ' + login + ' A Ω'})]).sort());
 return {summary, details, answers};
}

async function openResults(context,username){
 const view=await context.newPage();view.setDefaultTimeout(15000);
 view.on('pageerror',error=>errors.push(String(error)));
 await view.goto(base+'/app/ops?ui=original',{waitUntil:'domcontentloaded'});
 await view.locator('#adminUsername').fill(username);await view.locator('#adminPassword').fill(password);
 const login=view.waitForResponse(reply=>reply.request().method()==='POST'&&new URL(reply.url()).pathname==='/api/v1/admin/auth/sign-in');
 void login.catch(()=>{});
 await view.locator('#adminSignInButton').click();
 const signed=await login;assert.equal(signed.status(),200);
 await view.waitForURL(url=>url.pathname==='/app/operator-start');
 await view.locator(`[data-cy="workspace-card-${target.displayName}"] button`).click();
 await view.locator('#originalWorkspaceFiles[aria-busy="false"]').waitFor();
 assert.equal(new URL(view.url()).pathname,`/app/admin/${target.number}/files`);
 const tab=view.locator('[data-cy="Ergebnisse/Antworten"]');
 await tab.focus();await tab.press('Enter');
 await view.locator('#originalWorkspaceResults[aria-busy="false"]').waitFor();
 assert.equal(new URL(view.url()).pathname,`/app/admin/${target.number}/results`);
 return {view,token:(await signed.json()).sessionToken};
}
const groupRow=(view,label)=>view.locator('#originalWorkspaceResults mat-row').filter({has:view.getByText(label,{exact:true})});
const selectGroup=async view=>groupRow(view,selectedLabel).locator('input[type="checkbox"]').check();

async function verifyExports(view,token){
 const csvs={};
 for(const [label,type,filename,enhanced] of [
  ['responses','response','responses',false],['logs','log','logs',false],['comments','review','reviews',false],['comments-newFormat','review','reviews',true]
 ]){
  await selectGroup(view);
  const path=nativePath(target)+`/report/${type}`;
  const query=new URLSearchParams({dataIds:selected,useNewVersion:String(enhanced)});
  const expected=Buffer.from(await (await request(path+'?'+query,{token,native:true,accept:'text/csv'})).arrayBuffer());
  const wire=view.waitForResponse(reply=>reply.request().method()==='GET'&&new URL(reply.url()).pathname===path);
  const downloaded=view.waitForEvent('download');
  void wire.catch(()=>{});void downloaded.catch(()=>{});
  await view.locator(`[data-cy="download-${label}"]`).click();
  const [reply,download]=await Promise.all([wire,downloaded]);
  assert.equal(reply.status(),200);
  assert.equal(new URL(reply.url()).searchParams.get('dataIds'),selected);
  assert.equal(new URL(reply.url()).searchParams.get('useNewVersion'),String(enhanced));
  assert.equal(await reply.request().headerValue('AuthToken'),token);
  assert.equal(await reply.request().headerValue('Authorization'),null);
  assert.equal(download.suggestedFilename(),`iqb-testcenter-${filename}.csv`);
  const saved=join(artifacts,label+'.csv');await download.saveAs(saved);
  assert.deepEqual(await readFile(saved),expected);
  assert.equal(await view.locator('#originalWorkspaceResults mat-row input:checked').count(),0);
  csvs[label]=expected.length;
 }
 const archivePath=workspacePath(target)+'/exports/original-results.zip';
 const archive=await request(archivePath,{token:readerToken,method:'POST',body:{groupKeys:[selected]}});
 assert.match(archive.headers.get('content-disposition'),/original-results\.zip/);
 const bytes=Buffer.from(await archive.arrayBuffer());
 const entries=readStoredZipTextEntries(bytes);
 assert.deepEqual([...entries.keys()],['manifest.json','responses.json','responses.csv','logs.json','logs.csv','reviews.json','reviews.csv']);
 const manifest=JSON.parse(entries.get('manifest.json'));
 assert.deepEqual(manifest.groupKeys,[selected]);
 for(const report of ['responses','logs','reviews']){
  const rows=JSON.parse(entries.get(report+'.json'));
  assert.equal(rows.length,manifest.counts[report]);assert.ok(rows.length>0);
  assert.ok(rows.every(row=>row.groupname===selected));
 }
 assert.match(entries.get('responses.csv'),/^\uFEFF"groupname";"loginname";"code";"bookletname";"unitname";"originalUnitId";"responses";"laststate"\n/);
 assert.match(entries.get('reviews.csv'),/category_/);
 await writeFile(join(artifacts,'selected-original-results.zip'),bytes);
 mark('four-browser-csvs-and-protected-selected-zip');
 return {csvs,archiveCounts:manifest.counts};
}

async function assertNativeGroupRemoved(snapshot,cohort){
 const {workspaceUrl,groupKey,sessionIds}=snapshot;
 const inventory=await readJson(workspaceUrl+'/results/groups');
 assert.ok(!inventory.items.some(item=>item.groupKey===groupKey));
 const query=new URLSearchParams({groupKey,limit:'1'});
 for(const path of ['responses/detailed','reviews','test-logs','participant-sessions']){
  assert.deepEqual((await readJson(`${workspaceUrl}/${path}?${query}`)).items,[]);
 }
 for(const sessionId of sessionIds){
  await request(`${workspaceUrl}/participant-sessions/${encodeURIComponent(sessionId)}`,{status:404});
 }
 const groups=await readNative(nativePath(target)+'/results',readerToken);
 assert.deepEqual(groups.map(row=>row.groupName),[retained]);
 for(const participant of cohort)for(const testNumber of participant.testNumbers){
  await request('/test/'+testNumber,{token:participant.token,native:true,status:403});
 }
}

async function verifyMixedDeletion(view,signedToken,retainedNativeRun){
 const workspace=workspacePath(target),path=workspace+'/results/groups';
 const members=[{loginKey:'owned-mixed-target',groupKey:retained},{loginKey:'owned-mixed-survivor',groupKey:selected}];
 const json=async(path,options)=>(await request(path,options)).json();
 await request(workspace+'/participant-roster',{method:'POST',status:201,body:{rosterText:members.map(member=>
  ({...member,bookletKey:'OWNED.DELETE.A',password}))}});
 for(const member of members){
  const access=await json('/api/v1/participant/auth/sign-in',{method:'POST',body:{...target,loginKey:member.loginKey,password}});
  const token=access.sessionToken,id=access.participantSession.participantSessionId;
  const {testRun}=await json(`/api/v1/participant/sessions/${id}/resume`,{token,method:'POST',body:{bookletKey:'OWNED.DELETE.A'}});
  member.runId=testRun.testRunId;
  const unitKey=testRun.currentUnitKey;
  await request(`/api/v1/participant/test-runs/${member.runId}/save-progress`,{token,method:'POST',body:{
   status:'running',currentUnitKey:unitKey,responseUnitKey:unitKey,unitResponse:'Owned mixed '+member.loginKey}});
 }
 const targetBefore=await snapshotGroup(target,retained);
 const survivor=await snapshotGroup(target,selected);
 assert.equal(targetBefore.testRunIds.length,2);
 assert.ok(targetBefore.testRunIds.includes(members[0].runId));
 assert.ok(!targetBefore.testRunIds.includes(members[1].runId));
 const audit=async()=>(await json(workspace+'/activity-events?eventType=group_results_deleted')).items;
 const auditsBefore=(await audit()).length;
 const body={groupKeys:[retained],confirmation:target.workspaceKey,originalWorkspaceId:target.number};
 for(const entry of [{token:readerToken,status:403,body},{token:foreignToken,status:403,body},
  {token:signedToken,status:400,body:{...body,confirmation:target.workspaceKey+' '}},
  {token:signedToken,status:400,body:{...body,groupKeys:[' '+retained]}},
  {token:signedToken,status:404,body:{...body,originalWorkspaceId:otherWorkspaces[0].number}}]){
  await request(path,{method:'DELETE',...entry});
 }
 assert.deepEqual(await snapshotGroup(target,retained),targetBefore);
 assert.equal((await audit()).length,auditsBefore);
 await view.reload({waitUntil:'domcontentloaded'});
 await view.locator('#originalWorkspaceResults[aria-busy="false"]').waitFor();
 await view.locator('[data-cy="download-results-archive"]').waitFor();
 const readerContext=await browser.newContext({viewport:{width:390,height:844},locale:'de-DE'});
 try{
  const {view:readOnly}=await openResults(readerContext,'owned-group-reader');
  await groupRow(readOnly,retainedLabel).locator('input[type="checkbox"]').check();
  assert.equal(await readOnly.locator('[data-cy="delete-files"]').isDisabled(),true);
  await readOnly.locator('[data-cy="download-results-archive"]:enabled').waitFor();
 }finally{await readerContext.close();}
 const deletions=[];
 view.on('request',req=>{if(req.method()==='DELETE'&&new URL(req.url()).pathname===path)deletions.push(req);});
 const trigger=view.locator('[data-cy="delete-files"]'),dialog=view.getByRole('dialog');
 const checkbox=groupRow(view,retainedLabel).locator('input[type="checkbox"]');
 const key=dialog.getByRole('textbox',{name:'Arbeitsbereichsschlüssel',exact:true});
 const confirm=dialog.getByRole('button',{name:'Gruppenergebnisse löschen',exact:true});
 const open=async()=>{
  await trigger.and(view.locator(':enabled')).press('Enter');
  await waitForMaterialDialog(view);
  await dialog.getByRole('heading',{name:'Löschen von Gruppenergebnissen',exact:true}).waitFor();
  await view.waitForFunction(()=>document.activeElement?.id==='mixed-results-workspace-key');
  assert.equal(await confirm.isDisabled(),true);
 };
 await checkbox.check();await open();
 await key.fill(target.workspaceKey+' ');assert.equal(await confirm.isDisabled(),true);
 await view.screenshot({path:join(artifacts,'mixed-confirmation.png')});
 await view.keyboard.press('Escape');await dialog.waitFor({state:'detached'});
 assert.ok(await trigger.evaluate(node=>document.activeElement===node));
 assert.equal(await checkbox.isChecked(),true);
 assert.equal(deletions.length,0);
 await open();await key.fill(target.workspaceKey);
 const appWorkspacePath=`/app/admin/${target.number}`;
 const resultsView=view.locator('#originalWorkspaceResults');
 await view.goBack();
 await view.waitForURL(url=>url.pathname===appWorkspacePath+'/files');
 // The dialog can close on popstate before Angular destroys the Results view.
 await view.locator('#originalWorkspaceFiles[aria-busy="false"]').waitFor();
 await resultsView.waitFor({state:'detached'});
 await dialog.waitFor({state:'detached'});
 assert.equal(deletions.length,0);
 await view.goForward();
 await view.waitForURL(url=>url.pathname===appWorkspacePath+'/results');
 await view.locator('#originalWorkspaceResults[aria-busy="false"]').waitFor();
 assert.equal(await checkbox.isChecked(),false);
 assert.equal(deletions.length,0);
 await checkbox.check();await open();await key.fill(target.workspaceKey);
 const deleted=view.waitForResponse(item=>item.request().method()==='DELETE'&&new URL(item.url()).pathname===path);
 await confirm.press('Enter');
 const reply=await deleted;assert.equal(reply.status(),200);
 const {deletion}=await reply.json();
 assert.deepEqual([...deletion.deletedTestRunIds].sort(),[...targetBefore.testRunIds].sort());
 assert.equal(deletions.length,1);
 assert.equal(await deletions[0].headerValue('Authorization'),'Bearer '+signedToken);
 assert.equal(await deletions[0].headerValue('AuthToken'),null);
 assert.deepEqual(deletions[0].postDataJSON(),body);
 await view.getByText('2 Testläufe wurden mit den zugehörigen Ergebnisdaten gelöscht. Login-Gruppen und Teilnehmenden-Zugänge bleiben bestehen.',{exact:true}).waitFor();
 await groupRow(view,retainedLabel).waitFor({state:'detached'});
 const shellCounts=storedGroupCounts(target,targetBefore);
 assert.deepEqual(shellCounts,{groups:1,logins:1,people:2,tests:0,testNumbers:0,nativeUnits:0,reviews:0,logs:0});
 await request('/test/'+retainedNativeRun.testNumbers[0],{token:retainedNativeRun.token,native:true,status:403});
 const activities=await audit();assert.equal(activities.length,auditsBefore+1);
 assert.deepEqual(activities[0].activityEvent.details.groupKeys,[retained]);
 await assertResultGroupRetained(readJson,survivor,snapshotOptions);
 await view.reload({waitUntil:'domcontentloaded'});
 await view.locator('#originalWorkspaceResults[aria-busy="false"]').waitFor();
 assert.equal(await groupRow(view,retainedLabel).count(),0);
 return {path,status:reply.status(),requests:deletions.length,exactAuditCount:1,shellCounts,deletedRunCount:deletion.deletedTestRunCount,
  staleDialogDispatched:false,wrongKeyDispatched:false,readOnlyLocked:true,survivorRetained:true};
}

function storedGroupCounts(scope,snapshot){
 const database=new DatabaseSync(file,{readOnly:true});
 try{
  database.exec('PRAGMA busy_timeout=1000');
  const identity=database.prepare('SELECT tenant_id,workspace_id FROM original_workspace_numbers WHERE workspace_number=?').get(scope.number);
  assert.ok(identity);
  const count=(table,column,value)=>database.prepare(`SELECT count(*) AS total FROM ${table} WHERE tenant_id=? AND workspace_id=? AND ${column}`).get(identity.tenant_id,identity.workspace_id,value).total;
  const runs=JSON.stringify(snapshot.testRunIds),people=JSON.stringify(snapshot.sessionIds);
  const runColumn='test_run_id IN (SELECT value FROM json_each(?))';
  return {
   groups:count('original_participant_groups','group_key=?',snapshot.groupKey),
   logins:count('original_login_bindings','group_snapshot_key=?',snapshot.groupKey),
   people:count('participant_sessions','participant_session_id IN (SELECT value FROM json_each(?))',people),
   tests:count('test_runs',runColumn,runs),testNumbers:count('original_test_numbers',runColumn,runs),
   nativeUnits:count('original_native_units',runColumn,runs),reviews:count('workspace_reviews',runColumn,runs),
   logs:count('participant_test_logs',runColumn,runs)
  };
 }finally{database.close();}
}

try{
 for(const tenantKey of new Set(scopes.map(scope=>scope.tenantKey))){await services.platform.createTenant({tenantKey,displayName:tenantKey});}
 const fixture=JSON.parse(await readFile(new URL('../test-fixtures/original-testcenter/source-workspace-results/native-result-report-http/observations.json',import.meta.url),'utf8'));
 const reviewBody=JSON.parse(fixture.rows.find(row=>row.label==='unit-create').requestBodyText);
 const seeded=[];
 for(const [index,scope] of scopes.entries())seeded.push(await seed(scope,index,reviewBody));
 await services.adminAuth.bootstrapAdminUser({username:'owned-group-root',password});
 rootToken=(await services.adminAuth.signIn({username:'owned-group-root',password})).adminSession.token;
 writerToken=await createOperator('owned-group-writer',[role(target,'read_write')]);
 readerToken=await createOperator('owned-group-reader',[role(target,'read_only')]);
 foreignToken=await createOperator('owned-group-foreign-reader',otherWorkspaces.map(scope=>role(scope,'read_only')));
 for(const scope of scopes){
  scope.number=String((await services.originalWorkspaceAdministration.context({...scope,token:scope===target?writerToken:foreignToken})).workspaceId);
  assert.match(scope.number,/^[1-9][0-9]*$/u);
 }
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
 }),20000,()=>{throw Error('Owned results API startup timed out.');});
 base='http://127.0.0.1:'+port;

 const selectedSnapshot=await snapshotGroup(target,selected);
 assert.equal(selectedSnapshot.sessionIds.length,2);
 assert.equal(selectedSnapshot.testRunIds.length,3);
 assert.equal(selectedSnapshot.testRunIds.filter(id=>!selectedSnapshot.responses.some(row=>row.testRunId===id)).length,1);
 assert.equal(selectedSnapshot.summary.responseCount,2);
 assert.equal(selectedSnapshot.summary.reviewCount,2);
 assert.ok(selectedSnapshot.summary.testLogCount>=3);
 const retainedSnapshots=await Promise.all([
  snapshotGroup(target,retained),...otherWorkspaces.map(scope=>snapshotGroup(scope,selected))
 ]);
 const storedBefore=storedGroupCounts(target,selectedSnapshot);
 assert.deepEqual(storedBefore,{groups:1,logins:2,people:2,tests:3,testNumbers:3,nativeUnits:2,reviews:2,logs:selectedSnapshot.summary.testLogCount});
 mark('snapshots-include-all-runs-and-foreign-same-group-names');
 const nativeBefore = await Promise.all(seeded.map(({cohort}, index) => nativeSelectedResults(index, cohort)));
 mark('same-name-groups-have-distinct-totals-details-and-answers');

 browser=await chromium.launch({channel:process.env.UI_SMOKE_BROWSER_CHANNEL||(process.env.CI==='true'?undefined:'chrome'),
  headless:process.env.CI==='true'&&process.env.UI_SMOKE_HEADFUL!=='true'});
 const context=await browser.newContext({viewport:{width:1280,height:844},locale:'de-DE'});
 const ro=await browser.newContext({viewport:{width:390,height:844},locale:'de-DE'});
 const reader=(await openResults(ro,'owned-group-reader')).view;
 await groupRow(reader,retainedLabel).getByText(retainedLabel,{exact:true}).hover();
 await reader.locator('mat-tooltip-component').filter({hasText:retained}).waitFor();
 await selectGroup(reader);
 await reader.locator('[data-cy="download-responses"]:enabled').waitFor();
 assert.equal(await reader.locator('[data-cy="delete-files"]').isDisabled(),true);
 assert.equal(await reader.locator('[data-cy="download-responses"]').isEnabled(),true);
 await ro.close();
 await writeGroup(target,readerToken,403);
 for(const scope of otherWorkspaces){
  await writeGroup(scope,writerToken,404);
  await request(nativePath(scope)+'/results',{token:writerToken,native:true,status:404});
  await request(workspacePath(scope)+'/exports/original-results.zip',{token:writerToken,status:403});
 }
 assert.deepEqual(await snapshotGroup(target,selected),selectedSnapshot);
 for(const snapshot of retainedSnapshots)await assertResultGroupRetained(readJson,snapshot,snapshotOptions);
 mark('read-only-and-exact-workspace-tenant-boundaries');

 const signed=await openResults(context,'owned-group-writer');page=signed.view;
 const headers=await page.locator('#originalWorkspaceResults mat-header-cell').allTextContents();
 for(const expected of ['Login-Gruppe','Testhefte gestartet','Aufgaben min','Aufgaben max','Aufgaben Mittelwert','Letzte Testzeit']){
  assert.ok(headers.some(label=>label.includes(expected)),expected);
 }
 const exportEvidence=await verifyExports(page,signed.token);

 const path=nativePath(target)+'/responses';
 const deletions=[];
 page.on('request',req=>{if(req.method()==='DELETE'&&new URL(req.url()).pathname===path)deletions.push(req);});
 const trigger=page.locator('[data-cy="delete-files"]');
 const dialog=page.getByRole('dialog');
 const open=async()=>{
  await trigger.and(page.locator(':enabled')).press('Enter');await waitForMaterialDialog(page);
  await dialog.getByRole('heading',{name:'Löschen von Gruppendaten',exact:true}).waitFor();
  await dialog.getByText(`Es werden alle Antwort- und Logdaten in der Datenbank für diese Gruppe "${selected}" gelöscht. Fortsetzen?`,{exact:true}).waitFor();
  await page.waitForFunction(()=>document.activeElement===document.querySelector('mat-dialog-container'));
 };
 await selectGroup(page);await open();
 await page.screenshot({path:join(artifacts,'confirmation.png')});
 await page.keyboard.press('Escape');await dialog.waitFor({state:'detached'});
 assert.equal(deletions.length,0);
 assert.ok(await trigger.evaluate(element=>element===document.activeElement));
 assert.equal(await groupRow(page,selectedLabel).locator('input').isChecked(),true);
 assert.deepEqual(await snapshotGroup(target,selected),selectedSnapshot);
 mark('keyboard-cancel-preserves-selection-and-data');

 const matchesDelete=url=>url.pathname===path;
 let release,observed;
 const blocked=new Promise(done=>{release=done;});
 const held=new Promise(done=>{observed=done;});
 await page.route(matchesDelete,async route=>{
  if(route.request().method()!=='DELETE')return route.continue();
  const reply=await route.fetch();observed(reply);await blocked;await route.fulfill({response:reply});
 });
 try{
  await open();await dialog.getByRole('button',{name:'Gruppendaten löschen',exact:true}).press('Enter');
  const reply=await raceWithSmokeDeadline(held,10000,()=>{throw Error('Expected real native DELETE reply.');});
  assert.equal(reply.status(),200);assert.equal((await reply.body()).length,0);
  await dialog.waitFor({state:'detached'});
  await page.locator('#originalWorkspaceResults[aria-busy="true"]').waitFor();
  assert.equal(await trigger.isDisabled(),true);
  assert.equal(await page.locator('[data-cy="download-responses"]').isDisabled(),true);
  await page.keyboard.press('Enter');await page.keyboard.press('Escape');
  assert.equal(deletions.length,1);
  await assertNativeGroupRemoved(selectedSnapshot,seeded[0].cohort);
  assert.ok(Object.values(storedGroupCounts(target,selectedSnapshot)).every(count=>count===0));
  await groupRow(page,selectedLabel).waitFor();
 }finally{release();}
 await groupRow(page,selectedLabel).waitFor({state:'detached'});
 await page.locator('#originalWorkspaceResults[aria-busy="false"]').waitFor();
 await page.unroute(matchesDelete);
 assert.equal(deletions.length,1);
 assert.equal(new URL(deletions[0].url()).pathname,path);
 assert.deepEqual(deletions[0].postDataJSON(),{groups:[selected]});
 assert.equal(await deletions[0].headerValue('AuthToken'),signed.token);
 assert.equal(await deletions[0].headerValue('Authorization'),null);
 await groupRow(page,retainedLabel).waitFor();
 mark('single-native-delete-pending-and-real-selected-cascade');

 await page.reload({waitUntil:'domcontentloaded'});
 await page.locator('#originalWorkspaceResults[aria-busy="false"]').waitFor();
 assert.equal(await groupRow(page,selectedLabel).count(),0);
 await groupRow(page,retainedLabel).waitFor();
 await nativeSelectedResults(0, []);
 for (let index = 1; index < scopes.length; index++) {
  assert.deepEqual(await nativeSelectedResults(index, seeded[index].cohort), nativeBefore[index]);
 }
 mark('same-name-groups-retain-exact-native-rows-after-deletion');
 for(const snapshot of retainedSnapshots)await assertResultGroupRetained(readJson,snapshot,snapshotOptions);
 for(const fixture of seeded){
  const keep=fixture.preserved;
  await request('/test/'+keep.testNumbers[0],{token:keep.token,native:true});
 }
 assert.deepEqual(errors,[]);
 await page.screenshot({path:join(artifacts,'after-reload.png')});
 mark('exact-retained-results-and-credentials-after-reload');
 const mixedDelete=await verifyMixedDeletion(page,signed.token,seeded[0].preserved);
 mark('mixed-versioned-aggregate-confirmation-and-scope');
 await writeFile(join(artifacts,'results.json'),JSON.stringify({verified:true,markers,exportEvidence,
  workspaceNumber:target.number,deletedGroup:selected,deletedRuns:selectedSnapshot.testRunIds,
  deletedStoreCounts:storedBefore,deletedResponseRows:selectedSnapshot.summary.responseCount,
  preservedGroups:retainedSnapshots.map(snapshot=>({scope:snapshot.workspaceUrl,group:snapshot.groupKey,runs:snapshot.testRunIds})),
  nativeDelete:{path,status:200,bodyBytes:0,requests:deletions.length},mixedDelete,fullOriginalParityProven:false},null,2));
}catch(error){
 await page?.screenshot({path:join(failureArtifacts,'failure.png')}).catch(()=>{});
 await writeFile(join(failureArtifacts,'failure.json'),JSON.stringify({error:String(error),markers,url:page?.url(),pageErrors:errors},null,2)).catch(()=>{});
 throw error;
}finally{
 await browser?.close();
 await storage.shutdown().catch(()=>{});
 if(server)await stopNativeSmokeServer(server);
}
