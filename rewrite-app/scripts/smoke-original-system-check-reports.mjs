import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp,mkdir,readFile,readdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {chromium} from 'playwright';
import {raceWithSmokeDeadline} from './smoke-deadline.mjs';
import {waitForMaterialDialog} from './material-dialog-ready.mjs';
import {waitForFiniteDocumentAnimations} from './finite-animation-ready.mjs';
import {captureStableViewport} from './stable-viewport-capture.mjs';
import {stopNativeSmokeServer} from './native-monitor-smoke-io.mjs';
import {createSmokeRouteFailureGate} from './smoke-route-failure-gate.mjs';

const scratch=await mkdtemp(join(tmpdir(),'owned-native-reports-'));
const artifacts=process.env.UI_SMOKE_ARTIFACT_DIR?resolve(process.env.UI_SMOKE_ARTIFACT_DIR,'original-system-check-reports'):
 await mkdtemp(join(tmpdir(),'original-system-check-reports-results-'));
await mkdir(artifacts,{recursive:true});console.log('owned_artifacts='+artifacts);
const frontendRoot=resolve(process.env.UI_SMOKE_FRONTEND_ROOT||'.');
const module=pathToFileURL(resolve('apps/api/dist/apps/api/src/index.js')).href;
const ownership=new URL('./native-monitor-smoke-io.mjs',import.meta.url).href;
const server=spawn(process.execPath,['--input-type=module','-e',`
 import{createProductionApiServer}from ${JSON.stringify(module)};
 import{bindNativeSmokeServerOwner}from ${JSON.stringify(ownership)};
 const server=await createProductionApiServer();bindNativeSmokeServerOwner(server);
 server.listen(0,'127.0.0.1',()=>process.send({port:server.address().port}));
`],{cwd:frontendRoot,stdio:['ignore','ignore','inherit','ipc'],env:{...process.env,FIRST_SLICE_STORE:'sqlite',
 FIRST_SLICE_SQLITE_FILE:join(scratch,'owned.sqlite'),FIRST_SLICE_BOOTSTRAP_DEMO:'true',FIRST_SLICE_OPERATOR_AUTH_REQUIRED:'true',
 FIRST_SLICE_PROOF_OF_WORK_SCOPES:'',FIRST_SLICE_XML_SCHEMA_PROFILE:'original-19',FIRST_SLICE_XML_SCHEMA_DOWNLOAD:'false',
 FIRST_SLICE_XML_SCHEMA_CACHE:resolve(process.env.FIRST_SLICE_XML_SCHEMA_CACHE||'.data/original-xml-schemas')}});
let browser,base,token,page;
const key='owned-native-reports',scope='/api/v1/tenants/demo-tenant/workspaces/'+key;
const label='Eigene Berichte Ω',emptyLabel='Leere Berichte';
const api=async(path,body,method=body===undefined?'GET':'POST',status=200,credential=token)=>{
 const response=await fetch(base+path,{method,headers:{...(credential?{authorization:'Bearer '+credential}:{}),
  ...(body===undefined?{}:{'content-type':'application/json'})},...(body===undefined?{}:{body:JSON.stringify(body)}),signal:AbortSignal.timeout(15000)});
 const value=(response.headers.get('content-type')??'').includes('application/json')?await response.json():Buffer.from(await response.arrayBuffer());
 assert.equal(response.status,status,method+' '+path+': '+(Buffer.isBuffer(value)?'binary':JSON.stringify(value)));return value;
};
const surface=page=>page.locator('#originalSystemCheckReports[aria-busy="false"]');
const responseFor=(page,method,endpoint)=>{
 const pending=page.waitForResponse(response=>response.request().method()===method && new URL(response.url()).pathname===endpoint);
 void pending.catch(()=>{});
 return pending;
};
const reportPaths=number=>({number,overview:'/workspace/'+number+'/sys-check/reports/overview',
 download:'/workspace/'+number+'/report/sys-check',delete:'/workspace/'+number+'/sys-check/reports'});
const selectedIds=['CHECK.A','CHECK.B'];
const queryFor=ids=>new URLSearchParams({dataIds:ids.join(','),useNewVersion:'false'});
async function nativeResponse(path,auth,{method='GET',accept='application/json',body}={}){
 return fetch(base+path,{method,signal:AbortSignal.timeout(15000),headers:{AuthToken:auth,Accept:accept,
  ...(body===undefined?{}:{'content-type':'application/json'})},...(body===undefined?{}:{body:JSON.stringify(body)})});
}
async function downloadSelected(page,paths,auth,ids,destination,method='GET'){
 const requested=responseFor(page,method,paths.download),received=page.waitForEvent('download');
 void received.catch(()=>{});
 await page.locator('[data-cy="download-button"]').click();
 const [reply,download]=await Promise.all([requested,received]);
 assert.equal(reply.status(),200);
 assert.equal(await reply.request().headerValue('AuthToken'),auth);
 assert.equal(await reply.request().headerValue('Accept'),'text/csv');
 assert.equal(await reply.headerValue('content-type'),'text/csv;charset=UTF-8');
 const query=new URL(reply.url()).searchParams;
 if(method==='POST'){
  assert.equal(query.size,0);
  assert.equal(await reply.request().headerValue('content-type'),'application/json');
  assert.deepEqual(reply.request().postDataJSON().checkIds.sort(),ids.toSorted());
 }else{
  assert.deepEqual([...query.keys()],['dataIds','useNewVersion']);
  assert.equal(query.get('useNewVersion'),'false');
  assert.deepEqual(query.get('dataIds').split(',').sort(),ids.toSorted());
 }
 assert.equal(download.suggestedFilename(),'iqb-testcenter-syscheckreports.csv');
 await download.saveAs(destination);
 const bytes=await readFile(destination);
 // Compare the delivered file with a second authorized native GET. The
 // browser can discard the inspected response body after the Blob download.
 const native=await nativeResponse(paths.download+'?'+queryFor(ids),auth,{accept:'text/csv'});
 assert.equal(native.status,200);
 assert.deepEqual(bytes,Buffer.from(await native.arrayBuffer()));
 return bytes;
}
async function chooseTab(page,label){
 const direction=label==='Dateien'?'before':'after';
 const pagination=page.locator('.mat-mdc-tab-header-pagination-'+direction+':not(.mat-mdc-tab-header-pagination-disabled)');
 if(await pagination.isVisible())await pagination.click();
 await page.locator('[data-cy="'+label+'"]').click();
}
async function open(context,username='owned-reports-writer'){
 const page=await context.newPage();page.setDefaultTimeout(15000);
 await page.goto(base+'/app/ops?ui=original',{waitUntil:'domcontentloaded'});
 const auth=responseFor(page,'POST','/api/v1/admin/auth/sign-in');
 await page.locator('#adminUsername').fill(username);await page.locator('#adminPassword').fill('Changed-native-reports-9!');
 await page.locator('#adminSignInButton').click();
 const signed=await auth;assert.equal(signed.status(),200);
 await page.waitForURL(url=>url.pathname==='/app/operator-start');
 return {page,auth:(await signed.json()).sessionToken};
}
async function visitWorkspace(page,workspaceLabel){
 assert.equal(new URL(page.url()).pathname,'/app/operator-start');
 await page.locator('[data-cy="workspace-card-'+workspaceLabel+'"] button').click();
 await page.locator('#originalWorkspaceFiles[aria-busy="false"]').waitFor();
 const route=/^\/app\/admin\/([1-9][0-9]*)\/files$/u.exec(new URL(page.url()).pathname);
 assert.ok(route,'The Starter card must use the actual numeric native workspace.');
 return reportPaths(route[1]);
}
async function openReports(page,paths,auth){
 const response=responseFor(page,'GET',paths.overview);
 await chooseTab(page,'Systemcheck Berichte');await surface(page).waitFor();
 assert.equal(new URL(page.url()).pathname,'/app/admin/'+paths.number+'/syscheck');
 const overview=await response;
 assert.equal(overview.status(),200);assert.equal(await overview.request().headerValue('AuthToken'),auth);
 return overview.json();
}
const select=async(page,label)=>page.locator('mat-row').filter({hasText:label}).locator('[data-cy="systemcheck-checkbox"] input').check();
try{
 const port=await raceWithSmokeDeadline(new Promise((done,reject)=>{server.once('message',message=>done(message.port));server.once('error',reject);
  server.once('exit',()=>reject(Error('Owned native-reports API exited before readiness.')));}),20000,()=>{throw Error('Owned native-reports API did not start.');});
 base='http://127.0.0.1:'+port;token=(await api('/api/v1/admin/auth/sign-in',{username:'demo-admin',password:'demo-admin-password'})).sessionToken;
 await api('/api/v1/tenants/demo-tenant/workspaces',{workspaceKey:key,displayName:label},'POST',201);
 await api('/api/v1/tenants/demo-tenant/workspaces',{workspaceKey:key+'-empty',displayName:emptyLabel},'POST',201);
 async function createCheck(id,label){
  const xml=`<SysCheck xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:noNamespaceSchemaLocation="https://w3id.org/iqb/spec/testcenter-syscheck-xml/18.0"><Metadata><Id>${id}</Id><Label>${label}</Label></Metadata><Config savekey="owned-native-reports-key" skipnetwork="true"/></SysCheck>`;
  const uploaded=await api(scope+'/files',{fileName:id+'.xml',mediaType:'application/xml',sourceDocument:xml},'POST',201);
  assert.equal(uploaded.sourcePackage.status,'accepted');
 }
 for(const [id,label]of [['CHECK.A','Alpha Ω'],['CHECK.B','Beta'],['CHECK.C','Gamma']]){
  await createCheck(id,label);
 }
 for(let i=0;i<505;i++){
  const id=i<501?'CHECK.A':i<504?'CHECK.B':'CHECK.C';
  await api(scope+'/system-checks/'+id+'/reports',{keyPhrase:'owned-native-reports-key',title:'owned-title-'+i,responses:{exact:'Ω\n";value'},
   environment:[{id:'os',label:'Betriebssystem',type:'environment',value:i%2?'Linux':'Windows',warning:false},
    {id:'os-version',label:'Betriebssystemversion',type:'environment',value:i%2?'6':'10',warning:false},
    {id:'browser',label:'Browser',type:'environment',value:'Chromium',warning:false},
    {id:'browser-version',label:'Browserversion',type:'environment',value:'130',warning:false}],network:[],unit:[],
   questionnaire:[{id:'question',type:'string',label:id==='CHECK.C'?'Private unselected column':'Selected question',value:'exact selected answer',warning:false}]},'POST',201,'');
 }
 for(const [username,accessMode]of [['owned-reports-writer','read_write'],['owned-reports-reader','read_only']]){
  await api('/api/v1/admin/users',{username,password:'Initial-native-reports-9!',roleAssignments:[{role:'workspace_admin',tenantKey:'demo-tenant',workspaceKey:key,accessMode},
   {role:'workspace_admin',tenantKey:'demo-tenant',workspaceKey:key+'-empty',accessMode}]},'POST',201);
  const first=(await api('/api/v1/admin/auth/sign-in',{username,password:'Initial-native-reports-9!'})).sessionToken;
  await api('/api/v1/admin/auth/password',{password:'Changed-native-reports-9!'},'POST',200,first);
 }
 let expected;
 browser=await chromium.launch({channel:process.env.UI_SMOKE_BROWSER_CHANNEL||undefined,headless:process.env.CI==='true' && process.env.UI_SMOKE_HEADFUL!=='true'});
 console.log('native_syscheck_reports_browser='+browser.version());
 for(const theme of ['Primar','Sekundar','Erwachsene'])for(const width of [1280,390]){
  await api('/api/v1/admin/original-interface/application-settings',{themeName:theme},'PATCH');
  const context=await browser.newContext({viewport:{width,height:844},locale:'de-DE',timezoneId:'Europe/Berlin'}),errors=[];
  try{
   const signed=await open(context);page=signed.page;page.on('pageerror',error=>errors.push(String(error)));
   const paths=await visitWorkspace(page,label);
   const overview=await openReports(page,paths,signed.auth);
   assert.deepEqual(overview.map(({id,count})=>[id,count]).sort(),[['CHECK.A',501],['CHECK.B',3],['CHECK.C',1]]);
   assert.equal(await page.locator('#originalWorkspaceFileHeader h1').textContent(),'Verwaltung "Eigene Berichte Ω" (RW)');
   assert.equal(await page.locator('#createSourcePackageButton,#originalWorkspaceFiles').count(),0);
   assert.equal(await surface(page).locator('mat-row').count(),3);
   const alpha=surface(page).locator('mat-row').filter({hasText:'Alpha Ω'});
   await alpha.getByText('Linux 6: 250',{exact:true}).waitFor();await alpha.getByText('Windows 10: 251',{exact:true}).waitFor();
   await alpha.getByText('Chromium 130: 501',{exact:true}).waitFor();
   assert.equal(await page.locator('[data-cy="download-button"]').isDisabled(),true);
   assert.equal(await page.locator('[data-cy="delete-systemcheck-reports"]').isDisabled(),true);
   await select(page,'Alpha Ω');await select(page,'Beta');
   assert.equal(await page.locator('mat-header-cell input').evaluate(input=>input.indeterminate),true);
   await waitForFiniteDocumentAnimations(page);
   const measure=()=>page.evaluate(()=>({width:innerWidth,height:innerHeight,header:document.querySelector('#originalWorkspaceFileHeader').getBoundingClientRect().toJSON(),
    table:document.querySelector('#originalSystemCheckReports mat-table').getBoundingClientRect().toJSON(),scrollY}));
   await captureStableViewport(page,measure,join(artifacts,theme+'-'+width+'.png'));
   const bytes=await downloadSelected(page,paths,signed.auth,selectedIds,join(artifacts,theme+'-'+width+'.csv'));
   if(!expected){
    expected=bytes;
    const csv=bytes.toString('utf8');
    assert.ok(csv.startsWith('\uFEFF"Titel";"SysCheck-Id";"SysCheck";"Responses"'));
    assert.deepEqual([...csv.matchAll(/"owned-title-(\d+)"/g)].map(([,id])=>Number(id)).sort((a,b)=>a-b),
      Array.from({length:504},(_,index)=>index));
    assert.match(csv,/Selected question/u);assert.match(csv,/exact selected answer/u);
    assert.doesNotMatch(csv,/Private unselected column|CHECK\.C|owned-title-504/u);
    const request=await nativeResponse(paths.download+'?'+queryFor(selectedIds),signed.auth);
    assert.equal(request.status,200);
    const reports=await request.json();assert.equal(reports.length,504);
    assert.deepEqual(reports.find(report=>report.title==='owned-title-3').responses,{exact:'Ω\n";value'});
   }else assert.deepEqual(bytes,expected);
   assert.equal(await page.locator('[data-cy="systemcheck-checkbox"] input:checked').count(),0);
   await select(page,'Beta');
   const deleteReports=page.locator('[data-cy="delete-systemcheck-reports"]');
   await deleteReports.and(page.locator(':enabled')).press('Enter');
   await waitForMaterialDialog(page);
   await page.waitForFunction(()=>document.activeElement===document.querySelector('mat-dialog-container'));
   assert.deepEqual(await page.locator('mat-dialog-actions button').allTextContents(),['Berichtsdaten löschen','Abbrechen']);
   assert.equal(await page.locator('[data-cy="dialog-cancel"]').evaluate(button=>button.classList.contains('mat-mdc-outlined-button')),true);
   await page.locator('[data-cy="dialog-content"]').getByText('Es werden alle Berichte für diesen Systemcheck "CHECK.B" gelöscht. Fortsetzen?',{exact:true}).waitFor();
   await page.keyboard.press('Escape');
   await page.locator('mat-dialog-container').waitFor({state:'detached'});
   assert.equal(await deleteReports.evaluate(button=>document.activeElement===button),true);
   assert.equal(await page.locator('[data-cy="systemcheck-checkbox"] input:checked').count(),1);
   await chooseTab(page,'Dateien');await page.locator('#originalWorkspaceFiles[aria-busy="false"]').waitFor();
   await openReports(page,paths,signed.auth);
   assert.equal(await page.locator('[data-cy="systemcheck-checkbox"] input:checked').count(),0,'Changing tabs destroys the old report selection.');
   await page.reload({waitUntil:'domcontentloaded'});await surface(page).waitFor();assert.equal(await page.locator('mat-row').count(),3);
   assert.deepEqual(errors,[]);console.log('native_syscheck_reports='+theme+'-'+width+':passed');
  }catch(error){await page?.screenshot({path:join(artifacts,theme+'-'+width+'-failure.png'),fullPage:true}).catch(()=>{});throw error;}
  finally{await context.close();}
 }
 const readonly=await browser.newContext({viewport:{width:1280,height:844}}),routeFailures=createSmokeRouteFailureGate();
 let release;
 try{
  const signed=await open(readonly,'owned-reports-reader');page=signed.page;
  const paths=await visitWorkspace(page,label);
  await openReports(page,paths,signed.auth);await select(page,'Alpha Ω');await select(page,'Beta');
  assert.equal(await page.locator('[data-cy="delete-systemcheck-reports"]').isEnabled(),true);
  await page.screenshot({path:join(artifacts,'readonly-selected.png'),fullPage:true});
  const beforeReports=await api(scope+'/exports/system-check-reports.json'),beforeAudit=await api(scope+'/activity-events?limit=500');
  const refused=responseFor(page,'DELETE',paths.delete);
  await page.locator('[data-cy="delete-systemcheck-reports"]').click();await waitForMaterialDialog(page);
  await page.locator('[data-cy="dialog-content"]').getByText('Es werden alle Berichte für diese 2 Systemchecks gelöscht. Fortsetzen?',{exact:true}).waitFor();
  await page.locator('[data-cy="dialog-confirm"]').click();const refusal=await refused;
  assert.equal(refusal.status(),403);assert.equal(await refusal.request().headerValue('AuthToken'),signed.auth);
  assert.deepEqual(refusal.request().postDataJSON().checkIds.sort(),selectedIds);
  assert.match(await refusal.text(),/Access Denied: Role `RW`.*Only `RO` provided\./u);
  const sessionError=page.getByRole('dialog',{name:'Sitzung nicht mehr gültig.'});
  await sessionError.waitFor();await surface(page).waitFor();
  assert.equal(await page.locator('#originalSystemCheckReports [role="alert"]').count(),0);
  assert.equal(await page.locator('mat-row').count(),3);assert.equal(await page.locator('[data-cy="systemcheck-checkbox"] input:checked').count(),2);
  assert.deepEqual(await api(scope+'/exports/system-check-reports.json'),beforeReports);
  assert.deepEqual(await api(scope+'/activity-events?limit=500'),beforeAudit);
  await page.screenshot({path:join(artifacts,'readonly-refused.png'),fullPage:true});
  await sessionError.locator('[data-cy="close"]').click();
  await page.waitForURL(url=>url.pathname==='/app/native-start/login');
  const renewed=await open(readonly,'owned-reports-reader');page=renewed.page;
  const renewedPaths=await visitWorkspace(page,label);assert.deepEqual(renewedPaths,paths);
  await openReports(page,paths,renewed.auth);
  await select(page,'Alpha Ω');await select(page,'Beta');
  assert.deepEqual(await downloadSelected(page,paths,renewed.auth,selectedIds,join(artifacts,'readonly.csv')),expected);
  const alsoDenied=await nativeResponse(paths.delete,renewed.auth,{method:'DELETE',body:{checkIds:['CHECK.A']}});
  assert.equal(alsoDenied.status,403);await alsoDenied.text();
  await select(page,'Alpha Ω');
  const started=Promise.withResolvers(),wait=Promise.withResolvers();release=wait.resolve;
  let downloads=0;page.on('download',()=>downloads++);
  await readonly.route(url=>url.pathname===paths.download,routeFailures.wrap('held native report export',async route=>{
    assert.equal(await route.request().headerValue('AuthToken'),renewed.auth);
    assert.deepEqual(new URL(route.request().url()).searchParams,queryFor(['CHECK.A']));
    started.resolve();await wait.promise;await route.continue();
  }));
  await page.locator('[data-cy="download-button"]').click();
  await raceWithSmokeDeadline(started.promise,10000,()=>{throw Error('Held report download did not start.');});
  await page.locator('[data-cy="account-button"]').click();await page.locator('#globalAdminSignOutButton').click();
  await page.locator('#originalParticipantLogoutConfirmButton').click();await page.locator('#originalSystemCheckReports').waitFor({state:'detached'});
  const rejected=responseFor(page,'GET',paths.download);release();const reply=await rejected;
  assert.equal(reply.status(),403);assert.equal(await reply.text(),'Invalid admin token.');
  assert.equal(downloads,0);console.log('native_syscheck_reports_readonly_and_held_logout=passed');
 }catch(error){throw routeFailures.failure(error);}
 finally{
  release?.();routeFailures.beginCleanup();
  try {await routeFailures.settle();routeFailures.assertHealthy();}
  finally {await readonly.close();}
 }
 const writer=await browser.newContext({viewport:{width:1280,height:844}});
 try{
  const signed=await open(writer);page=signed.page;
  const paths=await visitWorkspace(page,label);await openReports(page,paths,signed.auth);
  await select(page,'Beta');const result=responseFor(page,'DELETE',paths.delete);
  await page.locator('[data-cy="delete-systemcheck-reports"]').click();await waitForMaterialDialog(page);await page.locator('[data-cy="dialog-confirm"]').click();
  const response=await result;assert.equal(response.status(),207);
  assert.equal(await response.request().headerValue('AuthToken'),signed.auth);
  assert.deepEqual(response.request().postDataJSON(),{checkIds:['CHECK.B']});
  const report=await response.json();assert.deepEqual(report.deleted,['CHECK.B','CHECK.B','CHECK.B']);
  assert.deepEqual(report.not_allowed,[]);
  await surface(page).waitFor();assert.equal(await page.locator('mat-row').count(),2);
  const stats=await api(scope+'/system-check-reports/statistics');assert.deepEqual(stats.items.map(row=>[row.checkId,row.reportCount]),[['CHECK.A',501],['CHECK.C',1]]);
  await page.locator('#originalWorkspaceFileHeader a:has([data-cy="logo"])').click();
  await page.waitForURL(url=>url.pathname==='/app/operator-start');
  const emptyPaths=await visitWorkspace(page,emptyLabel);assert.notEqual(emptyPaths.number,paths.number);
  assert.deepEqual(await openReports(page,emptyPaths,signed.auth),[]);
  assert.equal(await page.locator('mat-row').count(),0);
  assert.equal(await page.locator('[data-cy="download-button"]').isDisabled(),true);assert.equal(await page.locator('[data-cy="delete-systemcheck-reports"]').isDisabled(),true);
  console.log('native_syscheck_reports_real_selected_delete_and_empty=passed');
 }finally{await writer.close();}
 // Exercise the actual deferred report bundle's error state and explicit reload.
 const bundles=[];const root=join(frontendRoot,'dist/apps/web/browser');
 for(const name of await readdir(root))if(name.endsWith('.js')){
  const bytes=await readFile(join(root,name),'utf8');if(bytes.includes('app-original-system-check-reports') && bytes.includes('originalSystemCheckReports'))bundles.push(name);
 }
 assert.equal(bundles.length,1,'Native reports must stay in a separately identifiable deferred feature bundle.');
 const missing=await browser.newContext({serviceWorkers:'block',viewport:{width:1280,height:844}});
 try{
  const route=base+'/app/'+bundles[0];let blocked=0;
  await missing.route(route,request=>{blocked++;return request.abort('failed');});
  const signed=await open(missing);page=signed.page;
  const paths=await visitWorkspace(page,label);
  const requests=[];page.on('request',request=>{
   const path=new URL(request.url()).pathname;
   if([paths.overview,paths.download,paths.delete].includes(path))requests.push(path);
  });
  await chooseTab(page,'Systemcheck Berichte');
  const lazyError=page.getByRole('alert').getByText('Die Berichtsverwaltung konnte nicht geladen werden.',{exact:true});
  await lazyError.waitFor();assert.ok(blocked);
  assert.equal(new URL(page.url()).pathname,'/app/admin/'+paths.number+'/syscheck');
  assert.equal(await page.locator('#originalSystemCheckReports,#createSourcePackageButton').count(),0);
  assert.equal(await page.getByRole('dialog').count(),0);assert.deepEqual(requests,[]);
  await missing.unroute(route);
  const recovered=responseFor(page,'GET',paths.overview);
  await page.getByRole('button',{name:'Erneut laden',exact:true}).click();await surface(page).waitFor();
  const overview=await recovered;assert.equal(overview.status(),200);
  assert.equal(await overview.request().headerValue('AuthToken'),signed.auth);
  assert.equal(await page.locator('mat-row').count(),2);
  assert.deepEqual(requests,[paths.overview]);
  console.log('native_syscheck_reports_missing_bundle_recovery=passed');
 }finally{await missing.close();}
 // Make the selection too long for the browser's normal query budget but
 // short enough to independently reproduce the same CSV with one local GET.
 const many=Array.from({length:44},(_,i)=>'CHECK.'+'MEDIENRAUM.'.repeat(9)+i);
 assert.ok(queryFor(many).toString().length>4096);
 for(const [i,checkId] of many.entries()){
  await createCheck(checkId,'Messplatz '+i);
  await api(scope+'/system-check-reports/import',{fileName:'station-'+i+'.json',
   report:{checkId,checkLabel:'Messplatz '+i,title:'station-title-'+i,responses:{answer:'Messung '+i}}},'POST',201);
 }
 const bulk=await browser.newContext({viewport:{width:390,height:844}});
 try{
  const signed=await open(bulk,'owned-reports-reader');page=signed.page;
  const paths=await visitWorkspace(page,label);
  assert.equal((await openReports(page,paths,signed.auth)).length,many.length+2);
  const panel=surface(page);
  await panel.locator('mat-header-row input[type=checkbox]').check();
  // The header updates before Angular renders the row selection. An early
  // uncheck() can silently skip a row whose checkbox is still unchecked.
  const checkedRows=panel.locator('mat-row input[type=checkbox]:checked');
  await checkedRows.nth(many.length+1).waitFor({state:'attached'});
  assert.equal(await checkedRows.count(),many.length+2);
  for(const name of ['Alpha Ω','Gamma']){
   await panel.locator('mat-row').filter({hasText:name}).locator('input[type=checkbox]').uncheck();
  }
  assert.equal(await checkedRows.count(),many.length);
  const csv=(await downloadSelected(page,paths,signed.auth,many,join(artifacts,'long-selection.csv'),'POST')).toString('utf8');
  assert.ok(!csv.includes('owned-title-')&&!csv.includes('Private unselected column'));
  for(const i of many.keys())assert.ok(csv.includes('"station-title-'+i+'"'));
  assert.equal(await checkedRows.count(),0);
  console.log('native_syscheck_reports_long_read_only_selection=passed');
 }finally{await bulk.close();}
 const leaving=await browser.newContext({viewport:{width:1280,height:844}});
 try{
  const signed=await open(leaving);page=signed.page;
  const paths=await visitWorkspace(page,label);
  const previous=await openReports(page,paths,signed.auth);
  await select(page,'Gamma');
  await page.locator('[data-cy="delete-systemcheck-reports"]').click();
  await waitForMaterialDialog(page);
  // Hold a real delete across navigation. Signing out must not revoke
  // the current operator's permission while the request is in flight.
  const gate=Promise.withResolvers();
  const exit='/api/v1/admin/auth/sign-out';
  const order=[];
  page.on('request',r=>{if(r.method()==='POST'&&new URL(r.url()).pathname===exit)order.push('sign-out');});
  page.on('response',r=>{if(r.request().method()==='DELETE'&&new URL(r.url()).pathname===paths.delete)order.push('deleted');});
  await page.route(base+paths.delete,async route=>{
   if(route.request().method()==='DELETE')await gate.promise;
   await route.continue();
  });
  const deleted=responseFor(page,'DELETE',paths.delete);
  const leavingSession=responseFor(page,'POST',exit);
  try{
   await page.locator('[data-cy="dialog-confirm"]').click();
   await page.locator('[data-cy="logo"]').click();
   await page.waitForURL(url=>url.pathname==='/app/operator-start');
   await page.locator('[data-cy="account-button"]').click();
   await page.locator('[data-cy="logout-button"]').click();
   await waitForMaterialDialog(page);
   await page.locator('#originalParticipantLogoutConfirmButton').click();
   await Promise.race([page.locator('#originalOperatorStarterHeader[aria-busy="true"]').waitFor(),leavingSession]);
  }finally{gate.resolve();}
  const reply=await deleted;
  assert.equal(reply.status(),207);
  assert.deepEqual((await reply.json()).deleted,['CHECK.C']);
  assert.equal((await leavingSession).status(),200);
  assert.deepEqual(order,['deleted','sign-out']);
  await page.waitForURL(url=>url.pathname==='/app/native-start/login');
  await page.close();
  const renewed=await open(leaving);page=renewed.page;
  const reopened=await visitWorkspace(page,label);
  const remaining=await openReports(page,reopened,renewed.auth);
  assert.equal(remaining.length,previous.length-1);
  assert.deepEqual(remaining,previous.filter(item=>item.id!=='CHECK.C'));
  console.log('native_syscheck_reports_confirmed_delete_survives_immediate_return_to_starter=passed');
 }finally{await leaving.close();}
}finally{
 try {await browser?.close();}
 finally {
  try {await stopNativeSmokeServer(server);console.log('owned_native_reports_api_stopped=true');}
  finally {await rm(scratch,{recursive:true,force:true});}
 }
}
