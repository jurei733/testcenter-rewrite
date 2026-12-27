import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {access,mkdtemp,mkdir,readFile,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {chromium} from 'playwright';
import {createSqliteFirstSliceStorage} from '@testcenter-rewrite-app/sqlite-store';
import {createFirstSliceServices} from '@testcenter-rewrite-app/application';
import {prepareOriginalXmlSchemaValidator} from '../packages/application/dist/packages/application/src/original-xml-schema.js';
import {bindNativeSmokeServerOwner,stopNativeSmokeServer} from './native-monitor-smoke-io.mjs';
import {waitForMaterialDialog} from './material-dialog-ready.mjs';
import {waitForFiniteDocumentAnimations} from './finite-animation-ready.mjs';
import {raceWithSmokeDeadline} from './smoke-deadline.mjs';
const frontendRoot=resolve(process.env.UI_SMOKE_FRONTEND_ROOT||'.');
await access(join(frontendRoot,'dist/apps/web/browser/index.html'));
const scratch=await mkdtemp(join(tmpdir(),'owned-native-results-'));
const artifacts=process.env.UI_SMOKE_ARTIFACT_DIR?resolve(process.env.UI_SMOKE_ARTIFACT_DIR,'original-workspace-results'):scratch;
await mkdir(artifacts,{recursive:true});console.log('owned_artifacts='+artifacts);
const schemaCache=resolve(process.env.FIRST_SLICE_XML_SCHEMA_CACHE||'.data/original-xml-schemas');
const file=join(scratch,'owned.sqlite'),storage=createSqliteFirstSliceStorage(file),services=createFirstSliceServices({repository:storage.repository,
 originalXmlSchemaValidator:await prepareOriginalXmlSchemaValidator(schemaCache,false),xmlSchemaProfile:'original-19'});
const password='Owned-native-results-password-9!',key='owned-results',scope={tenantKey:'owned-results',workspaceKey:key};
const workspaceLabel='Eigene Ergebnisse Ω';
let visual;
let browser,server,page,base,rootToken,writerToken,readerToken,workspaceId,ownedPersonToken;const markers=[],errors=[],wire=[];
const xml=(type,body)=>`<${type} xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:noNamespaceSchemaLocation="https://w3id.org/iqb/spec/${type==='Unit'?'unit-xml/17.6':type==='Booklet'?'testcenter-booklet-xml/18.0':'testcenter-testtaker-xml/18.0'}">${body}</${type}>`;
const mark=name=>{markers.push(name);console.log('native_workspace_results='+name+':passed');};
const native=async(path,token=writerToken,method='GET',body,accept='application/json')=>{
 const r=await fetch(base+path,{method,headers:{AuthToken:token,Accept:accept,...body===undefined?{}:{'Content-Type':'application/json'}},...body===undefined?{}:{body:JSON.stringify(body)},signal:AbortSignal.timeout(15000)});
 return {status:r.status,headers:r.headers,bytes:Buffer.from(await r.arrayBuffer())};
};
async function tab(label){
 const link=page.locator('[data-cy="'+label+'"]');
 // Real keyboard activation also exercises narrow-view tab navigation; the
 // Material tab bar owns scrolling the newly active link into view.
 await link.focus();await link.press('Enter');
 await page.locator(label==='Tests löschen'?'#originalWorkspaceTests[aria-busy="false"]':'#originalWorkspaceResults[aria-busy="false"]').waitFor();
 assert.equal(new URL(page.url()).pathname,'/app/admin/'+workspaceId+(label==='Tests löschen'?'/tests':'/results'));
}

async function open(context,username='owned-results-writer',view='results'){
 page=await context.newPage();page.setDefaultTimeout(15000);page.on('pageerror',e=>errors.push(String(e)));
 page.on('request',r=>{const path=new URL(r.url()).pathname;if(/^\/workspace\//.test(path))wire.push({path,method:r.method(),native:!!r.headers().authtoken,canonical:!!r.headers().authorization});});
 await page.goto(base+'/app/ops?ui=original',{waitUntil:'domcontentloaded'});
 await page.locator('#adminUsername').fill(username);await page.locator('#adminPassword').fill(password);await page.locator('#adminSignInButton').click();
 await page.waitForURL(url=>url.pathname==='/app/operator-start');
 await page.locator('[data-cy="workspace-card-'+workspaceLabel+'"] button').click();
 await page.locator('#originalWorkspaceFiles[aria-busy="false"]').waitFor();
 assert.match(String(workspaceId),/^[1-9][0-9]*$/u);
 assert.equal(new URL(page.url()).pathname,'/app/admin/'+workspaceId+'/files');
 await tab(view==='tests'?'Tests löschen':'Ergebnisse/Antworten');return page;
}
async function cancelDeletion(trigger,confirmLabel,message){
 await trigger.and(page.locator(':enabled')).press('Enter');
 await waitForMaterialDialog(page);
 const dialog=page.getByRole('dialog');
 await page.waitForFunction(()=>document.activeElement===document.querySelector('mat-dialog-container'));
 assert.deepEqual(await dialog.locator('mat-dialog-actions button').allTextContents(),[confirmLabel,'Abbrechen']);
 assert.ok(await dialog.locator('mat-dialog-actions button').evaluateAll(buttons=>buttons.every(button=>button.classList.contains('mat-mdc-outlined-button'))));
 await dialog.getByText(message,{exact:true}).waitFor();
 await page.keyboard.press('Escape');
 await dialog.waitFor({state:'detached'});
 assert.ok(await trigger.evaluate(button=>button===document.activeElement));
}
const selectGroup=async(label)=>{await page.locator('#originalWorkspaceResults mat-row').filter({hasText:label}).locator('input[type=checkbox]').check();await page.locator('[data-cy="download-responses"]:enabled').waitFor();};
async function checkLiteralGroupDownloads(){
 const groups=['North','South','North,South'];
 const names=['result-north','result-south','result-both'];
 const roster=xml('Testtakers','<Metadata/>'+groups.map((id,i)=>
  '<Group id="'+id+'" label="Auswahl '+i+'"><Login name="'+names[i]+
  '" mode="run-trial"><Booklet>OWNED.RESULT.A</Booklet></Login></Group>').join(''));
 const data=new FormData();
 data.append('fileforvo',new Blob([roster],{type:'application/xml'}),'Report-Groups.xml');
 const uploaded=await fetch(base+'/workspace/'+workspaceId+'/file',{method:'POST',headers:{AuthToken:writerToken},body:data});
 assert.equal(uploaded.status,201);
 await uploaded.arrayBuffer();
 for(const [index,name]of names.entries()){
  const signed=await fetch(base+'/session/login',{method:'PUT',headers:{'Content-Type':'application/json'},
   body:JSON.stringify({name,password:''})});
  assert.equal(signed.status,200);
  const {token}=await signed.json();
  try{
   const run=await native('/test',token,'PUT',{bookletName:'OWNED.RESULT.A'});
   assert.equal(run.status,201);
   const path='/test/'+JSON.parse(run.bytes);
   const unit=path+'/unit/OWNED.RESULT.UNIT';
   assert.equal((await native(path,token)).status,200);
   const send=async(method,url,value)=>{
    const reply=await native(url,token,method,value);
    assert.ok([200,201,204].includes(reply.status),method+' '+url+' returned '+reply.status);
   };
   const timeStamp=1793782820000+index;
   await send('PATCH',unit+'/state',{originalUnitId:'OWNED.RESULT.UNIT',newState:[{key:'PLAYER',content:'RUNNING',timeStamp}]});
   await send('PUT',unit+'/response',{originalUnitId:'OWNED.RESULT.UNIT',timeStamp,dataParts:{text:name},responseType:'owned'});
   await send('PUT',path+'/log',[{key:'LOADCOMPLETE',content:name,timeStamp}]);
   await send('PUT',unit+'/review',{originalUnitId:'OWNED.RESULT.UNIT',entry:name,priority:2,categories:'content',
    reviewer:'Review',userAgent:'Test',page:1,pagelabel:'Seite 1'});
  }finally{await native('/session',token,'DELETE');}
 }
 await page.reload({waitUntil:'domcontentloaded'});
 const list=page.locator('#originalWorkspaceResults[aria-busy="false"]');
 await list.getByText('Auswahl 2',{exact:true}).waitFor();
 assert.equal(await list.locator('mat-row').count(),3);
 for(const [label,type,enhanced]of [['responses','response',false],['logs','log',false],['comments','review',false],['comments-newFormat','review',true]]){
  await selectGroup('Auswahl 2');
  const request=page.waitForRequest(r=>new URL(r.url()).pathname==='/workspace/'+workspaceId+'/report/'+type);
  const pending=page.waitForEvent('download');
  await list.locator('[data-cy="download-'+label+'"]').click();
  const [sent,file]=await Promise.all([request,pending]);
  assert.equal(sent.method(),'POST');
  assert.deepEqual(sent.postDataJSON(),{groupKeys:['North,South'],useNewVersion:enhanced});
  const text=await readFile(await file.path(),'utf8');
  assert.match(text,/North,South/);
  assert.match(text,/result-both/);
  assert.doesNotMatch(text,/result-north|result-south/);
  await file.delete();
  assert.equal(await list.locator('mat-row input:checked').count(),0);
 }
 mark('literal-comma-in-one-group-keeps-the-other-two-out-of-four-downloads');
}
async function assertResultsIconSpacing(target,expectedMargin){
 const icons=target.locator('#originalWorkspaceResults button[data-cy] mat-icon');
 await icons.first().waitFor();
 const margins=await icons.evaluateAll(elements=>elements.map(icon=>getComputedStyle(icon).marginRight));
 assert.deepEqual(margins,Array(5).fill(expectedMargin));
}

const resultColumns = [
 ['bookletsStarted', 'Testhefte gestartet', ['2', '1']],
 ['numUnitsMin', 'Aufgaben min', ['1', '1']],
 ['numUnitsMax', 'Aufgaben max', ['1', '1']],
 ['numUnitsAvg', 'Aufgaben Mittelwert', ['1.0', '1.0']],
 ['lastChange', 'Letzte Testzeit', null],
];

async function assertResultActions(results, role, selected, width) {
 const controls = await results.locator('.flex-row button[data-cy]').evaluateAll(buttons => buttons.map(button => {
  const box = button.getBoundingClientRect();
  const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
  const range = document.createRange();
  range.selectNodeContents(button.querySelector('.mdc-button__label'));
  const text = [...range.getClientRects()].filter(rect => rect.width && rect.height);
  return {action:button.dataset.cy, disabled:button.disabled,
   reachable:box.left >= 0 && box.right <= innerWidth && box.top >= 0 && box.bottom <= innerHeight &&
    (button.disabled || button.contains(hit)),
   fits:text.length > 0 && text.every(rect => rect.left >= box.left - 1 && rect.right <= box.right + 1 &&
    rect.top >= box.top - 1 && rect.bottom <= box.bottom + 1)};
 }));
 assert.deepEqual(controls, ['download-responses','download-logs','download-comments-newFormat','download-comments','delete-files']
  .map(action => ({action, disabled:!selected || (role === 'RO' && action === 'delete-files'), reachable:true, fits:true})),
  width+'px: all export and deletion actions');
}

async function focusResultColumn(page, list, column, width) {
 await page.keyboard.press('Tab');
 await page.waitForFunction(column => {
  const region = document.querySelector('#originalWorkspaceResults .results-table-scroll');
  const header = region.querySelector('mat-header-cell.mat-column-' + column);
  const left = region.querySelector('mat-header-cell.mat-column-' + (column === 'groupName' ? 'selectCheckbox' : 'groupName'));
  const box = header.getBoundingClientRect();
  const viewport = region.clientWidth ? region : region.querySelector('mat-table');
  return header.contains(document.activeElement) && document.activeElement.matches(':focus-visible') &&
   box.left >= left.getBoundingClientRect().right - 1 && box.right <= viewport.getBoundingClientRect().left + viewport.clientWidth + 1;
 }, column);
 const cells = await list.locator(':is(mat-header-cell, mat-cell).mat-column-' + column).evaluateAll(elements => elements.map(cell => {
  const box = cell.getBoundingClientRect();
  const text = document.createRange();
  text.selectNodeContents(cell);
  const pieces = [...text.getClientRects()].filter(rect => rect.width && rect.height);
  return {text:cell.textContent.trim(), fullyVisible:pieces.length > 0 && pieces.every(rect =>
   rect.left >= box.left - 1 && rect.right <= box.right + 1 && rect.top >= box.top - 1 && rect.bottom <= box.bottom + 1)};
 }));
 assert.ok(cells.length && cells.every(cell => cell.fullyVisible), width+'px: '+column+' is clipped');
 return cells.map(cell => cell.text);
}

async function assertResultsWidths(page, rowCount, widths) {
 const results = page.locator('#originalWorkspaceResults[aria-busy="false"]');
 const list = results.getByRole('region', {name:'Ergebnisgruppen'});
 await results.waitFor();
 assert.equal(await results.locator('mat-row').count(), rowCount);
 for (const width of widths) {
  await page.setViewportSize({width,height:844});
  await page.evaluate(() => document.fonts.ready);
  await assertResultActions(results, 'RW', false, width);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
  await list.locator('mat-header-cell input[type="checkbox"]').focus();
  await focusResultColumn(page, list, 'groupName', width);
  for (const [column,label] of resultColumns) {
   const cells = await focusResultColumn(page, list, column, width);
   assert.equal(cells.length, rowCount + 1);
   assert.equal(cells[0], label);
  }
 }
}

async function assertMobileResultsLayout(browser, expected) {
 for (const [width, role] of [[320, 'RW'], [390, 'RO']]) {
  const context = await browser.newContext({viewport:{width,height:844}, locale:'de-DE', timezoneId:'Europe/Berlin'});
  const evidence = 'mobile-results-' + width + '-' + role;
  try {
   const mobile = await open(context, role === 'RW' ? 'owned-results-writer' : 'owned-results-reader');
   await mobile.mouse.move(0,0);
   const results = mobile.locator('#originalWorkspaceResults');
   assert.equal(await results.locator('mat-row').count(), 2);
   const list = results.getByRole('region', {name:'Ergebnisgruppen'});
   const identity = list.locator('mat-row :is(.mat-column-selectCheckbox, .mat-column-groupName)');
   const identityPositions = () => identity.evaluateAll(cells => cells.map(cell => cell.getBoundingClientRect().left));
   const atStart = await identityPositions();
   assert.equal(atStart.length, 4);
   assert.ok(await list.evaluate(node => node.scrollWidth > node.clientWidth));
   assert.equal(await mobile.evaluate(() => document.documentElement.scrollWidth), width);

   await list.focus();
   await mobile.keyboard.press('Tab');
   await focusResultColumn(mobile, list, 'groupName', width);
   for (const [column, label, values] of resultColumns) {
    const [header,...data] = await focusResultColumn(mobile, list, column, width);
    assert.equal(header, label);
    assert.equal(data.length, 2);
    if (values) assert.deepEqual(data, values);
    else for (const time of data) assert.match(time, /^\d{2}\.\d{2}\.\d{4} \d{2}:\d{2}$/);
    assert.deepEqual(await identityPositions(), atStart, `${width}px: the group and selection columns must stay visible`);
   }
   assert.ok(await list.evaluate(node => node.scrollLeft > 0));
   await mobile.screenshot({path:join(artifacts,evidence+'-last-statistic.png')});

   const group = results.locator('mat-row').filter({hasText:'Ergebnisgruppe A'}).getByRole('checkbox');
   await group.press('Space');
   const lastExport = results.locator('[data-cy="download-comments"]');
   await lastExport.and(mobile.locator(':enabled')).waitFor();
   assert.equal(await group.isChecked(), true);
   await assertResultActions(results, role, true, width);
   await mobile.screenshot({path:join(artifacts,evidence+'-selected.png')});
   const downloaded = mobile.waitForEvent('download');
   await lastExport.press('Enter');
   const download = await downloaded;
   assert.equal(download.suggestedFilename(), 'iqb-testcenter-reviews.csv');
   const destination = join(artifacts,evidence+'-comments.csv');
   await download.saveAs(destination);
   assert.deepEqual(await readFile(destination), expected.comments);
   mark(evidence+'-sticky-columns-full-statistics-and-reachable-exports');
  } finally { await context.close(); }
 }
}

try{
 await services.platform.createTenant({tenantKey:scope.tenantKey,displayName:'Owned results'});
 await services.platform.createWorkspace({...scope,displayName:workspaceLabel});
 const upload=(fileName,sourceDocument,mediaType='application/xml')=>services.contentIntake.uploadWorkspaceFile({...scope,fileName,sourceDocument,mediaType});
 await upload('player.html','<html><script type="application/ld+json">'+JSON.stringify({$schema:'https://raw.githubusercontent.com/verona-interfaces/metadata/master/verona-module-metadata.json',id:'owned-results-player',version:'1.0.0',specVersion:'6.0',metadataVersion:'2.0',type:'player',name:[{lang:'de',value:'Owned Player'}]})+'</script></html>','text/html');
 await upload('unit.xml',xml('Unit','<Metadata><Id>OWNED.RESULT.UNIT</Id><Label>Owned result Unit</Label></Metadata><Definition player="owned-results-player@1.0.0">Owned</Definition>'));
 for(const id of ['A','B','C'])await upload(id+'.xml',xml('Booklet','<Metadata><Id>OWNED.RESULT.'+id+'</Id><Label>Testheft '+id+' Ω</Label></Metadata><Units><Unit id="OWNED.RESULT.UNIT" label="Owned result Unit"/></Units>'));
 await services.workspaceAdminRead.importParticipantRoster({...scope,rosterText:xml('Testtakers','<Metadata/>'+['A','B'].map(id=>`<Group id="OWNED.RESULT.${id}" label="Ergebnisgruppe ${id}"><Login name="owned-result-${id.toLowerCase()}" mode="run-trial"><Booklet>OWNED.RESULT.A</Booklet><Booklet>OWNED.RESULT.B</Booklet><Booklet>OWNED.RESULT.C</Booklet></Login></Group>`).join(''))});
 const reviewFixture=JSON.parse(await readFile(new URL('../test-fixtures/original-testcenter/source-workspace-results/native-result-report-http/observations.json',import.meta.url),'utf8'));
 let clock=1793782800000;
 for(const group of ['A','B']){
  const actor=await services.originalSession.login({name:'owned-result-'+group.toLowerCase(),password:''});if(group==='A')ownedPersonToken=actor.token;
  for(const id of group==='A'?['A','B']:['A']){
   const testNumber=await services.originalTest.create({token:actor.token,bookletName:'OWNED.RESULT.'+id});
   await services.originalTest.read({token:actor.token,testNumber});
   await services.originalTest.patchState({token:actor.token,testNumber,patch:[{key:'CONTROLLER',content:'RUNNING',timeStamp:++clock}]});
   const unit={token:actor.token,testNumber,unitName:'OWNED.RESULT.UNIT'};
   await services.originalUnit.patchState({...unit,body:{newState:[{key:'PRESENTATION_PROGRESS',content:'some',timeStamp:++clock}]}});
   await services.originalUnit.putResponse({...unit,body:{timeStamp:++clock,dataParts:{owned:JSON.stringify({answer:'Private selected '+group+id+' Ω'})},responseType:'owned'}});
   await services.originalTest.putLog({token:actor.token,testNumber,body:[{key:'LOADCOMPLETE',content:'Owned '+group+id,timeStamp:++clock}]});
   await services.originalReview.create({...unit,body:JSON.parse(reviewFixture.rows.find(r=>r.label==='unit-create').requestBodyText)});
  }
 }
 await services.adminAuth.bootstrapAdminUser({username:'owned-results-root',password});
 rootToken=(await services.adminAuth.signIn({username:'owned-results-root',password})).adminSession.token;
 for(const [username,accessMode]of [['owned-results-writer','read_write'],['owned-results-reader','read_only']]){
  await services.adminDirectory.createAdminUser({sessionToken:rootToken,username,password:password+'initial',roleAssignments:[{role:'workspace_admin',...scope,accessMode}]});
  const first=(await services.adminAuth.signIn({username,password:password+'initial'})).adminSession.token;
  await services.adminAuth.changeOwnPassword({sessionToken:first,password});
 }
 writerToken=(await services.adminAuth.signIn({username:'owned-results-writer',password})).adminSession.token;
 readerToken=(await services.adminAuth.signIn({username:'owned-results-reader',password})).adminSession.token;
 const expectedGroups=await services.originalGroupResults.list(scope);assert.equal(expectedGroups.length,2);
 workspaceId=(await services.originalWorkspaceAdministration.context({...scope,token:writerToken})).workspaceId;
 await storage.shutdown();
 const module=pathToFileURL(resolve('apps/api/dist/apps/api/src/index.js')).href,owner=pathToFileURL(resolve('scripts/native-monitor-smoke-io.mjs')).href;
 server=spawn(process.execPath,['--input-type=module','-e',`import{createProductionApiServer}from ${JSON.stringify(module)};import{bindNativeSmokeServerOwner}from ${JSON.stringify(owner)};const server=await createProductionApiServer();bindNativeSmokeServerOwner(server);server.listen(0,'127.0.0.1',()=>process.send({port:server.address().port}));`],{cwd:frontendRoot,stdio:['ignore','ignore','inherit','ipc'],env:{...process.env,
  FIRST_SLICE_STORE:'sqlite',FIRST_SLICE_SQLITE_FILE:file,FIRST_SLICE_BOOTSTRAP_DEMO:'false',FIRST_SLICE_OPERATOR_AUTH_REQUIRED:'true',FIRST_SLICE_PROOF_OF_WORK_SCOPES:'',FIRST_SLICE_XML_SCHEMA_PROFILE:'original-19',FIRST_SLICE_XML_SCHEMA_DOWNLOAD:'false',FIRST_SLICE_XML_SCHEMA_CACHE:schemaCache}});
 const port=await raceWithSmokeDeadline(new Promise((yes,no)=>{server.once('message',m=>yes(m.port));server.once('error',no);server.once('exit',()=>no(Error('Owned API exited before readiness.')));}),20000,()=>{throw Error('Owned API startup timeout');});base='http://127.0.0.1:'+port;
 const bridge='/api/v1/tenants/'+scope.tenantKey+'/workspaces/'+scope.workspaceKey+'/original-administration';
 assert.equal((await native(bridge,rootToken)).status,404,'Root does not inherit an explicit native workspace grant.');
 assert.equal(JSON.parse((await native(bridge,readerToken)).bytes).role,'RO');
 assert.equal((await native('/workspace/'+workspaceId+'/responses',readerToken,'DELETE',{groups:['OWNED.RESULT.A']})).status,403);
 mark('native-context-and-read-only-authorization');
 const expected={};for(const [label,type,enhanced]of [['responses','response',false],['logs','log',false],['comments','review',false],['comments-newFormat','review',true]]){
  const r=await native('/workspace/'+workspaceId+'/report/'+type+'?dataIds=OWNED.RESULT.A&useNewVersion='+enhanced,writerToken,'GET',undefined,'text/csv');assert.equal(r.status,200);assert.ok(r.bytes.length>0);expected[label]=r.bytes;
 }
 browser=await chromium.launch({channel:process.env.UI_SMOKE_BROWSER_CHANNEL||(process.env.CI==='true'?undefined:'chrome'),headless:process.env.CI==='true'&&process.env.UI_SMOKE_HEADFUL!=='true'});
 await assertMobileResultsLayout(browser, expected);
 for(const theme of ['Primar','Sekundar','Erwachsene'])for(const width of [1280,390])for(const role of process.env.ORIGINAL_BROWSER_REFERENCE_ROOT?['RW','RO']:['RW']){
  const settings=await fetch(base+'/api/v1/admin/original-interface/application-settings',{method:'PATCH',headers:{authorization:'Bearer '+rootToken,'Content-Type':'application/json'},body:JSON.stringify({themeName:theme})});assert.equal(settings.status,200);
  if(process.env.ORIGINAL_BROWSER_REFERENCE_ROOT&&!visual){const {createOriginalResultsVisualReference}=await import('./original-workspace-results-visual.mjs');visual=await createOriginalResultsVisualReference({browser,root:process.env.ORIGINAL_BROWSER_REFERENCE_ROOT,sourceRoot:process.env.ORIGINAL_SOURCE_ROOT,artifacts:join(artifacts,'visual')});}
  const context=await browser.newContext({viewport:{width,height:844},locale:'de-DE',timezoneId:'Europe/Berlin'});
  try{
   await open(context,role==='RW'?'owned-results-writer':'owned-results-reader');const visualInput={page,theme,width,role,workspaceId,groups:JSON.parse((await native('/workspace/'+workspaceId+'/results')).bytes),tests:JSON.parse((await native('/workspace/'+workspaceId+'/responses/detailed')).bytes)};
   await assertResultsIconSpacing(page,'5px');
   if(theme==='Primar'&&width===1280&&role==='RW'){
    const reopened=await context.newPage();
    try{
     await reopened.goto(page.url(),{waitUntil:'domcontentloaded'});
     await assertResultsIconSpacing(reopened,'8px');
     const files=reopened.locator('[data-cy="Dateien"]');
     await files.focus();await files.press('Enter');
     await reopened.locator('#originalWorkspaceFiles[aria-busy="false"]').waitFor();
     const results=reopened.locator('[data-cy="Ergebnisse/Antworten"]');
     await results.focus();await results.press('Enter');
     await assertResultsIconSpacing(reopened,'5px');
    }finally{await reopened.close();await page.bringToFront();}
    mark('results-toolbar-navigation-and-direct-entry-spacing');
   }
   if(visual)await visual.compare({...visualInput,view:'results',selected:false});
   assert.equal(await page.locator('#originalWorkspaceResults mat-row').count(),2);
   await page.locator('#originalWorkspaceFileHeader h1').getByText('Verwaltung "Eigene Ergebnisse Ω" ('+role+')',{exact:true}).waitFor();
   assert.equal(await page.locator('[data-cy="download-responses"]').isDisabled(),true);
   for(const label of ['responses','logs','comments','comments-newFormat']){
    await selectGroup('Ergebnisgruppe A');const downloaded=page.waitForEvent('download');await page.locator('[data-cy="download-'+label+'"]').click();const download=await downloaded;
    assert.equal(download.suggestedFilename(),'iqb-testcenter-'+(label==='responses'?'responses':label==='logs'?'logs':'reviews')+'.csv');
    const destination=join(artifacts,theme+'-'+width+'-'+role+'-'+label+'.csv');await download.saveAs(destination);assert.deepEqual(await readFile(destination),expected[label]);
    assert.equal(await page.locator('#originalWorkspaceResults mat-row input:checked').count(),0);
   }
   await selectGroup('Ergebnisgruppe A');await page.waitForFunction(()=>document.querySelector('#originalWorkspaceResults mat-header-cell input')?.indeterminate===true);
   const deleteGroups=page.locator('[data-cy="delete-files"]');
   if(role==='RW')await cancelDeletion(deleteGroups,'Gruppendaten löschen',
    'Es werden alle Antwort- und Logdaten in der Datenbank für diese Gruppe "OWNED.RESULT.A" gelöscht. Fortsetzen?');
   else assert.equal(await deleteGroups.isDisabled(),true);
   assert.equal(await page.locator('#originalWorkspaceResults mat-row input:checked').count(),1);
   if(visual)await visual.compare({...visualInput,view:'results',selected:true});
   await waitForFiniteDocumentAnimations(page);await page.screenshot({path:join(artifacts,theme+'-'+width+'-'+role+'-results-selected.png'),fullPage:true});
   await tab('Tests löschen');assert.equal(await page.locator('#originalWorkspaceTests mat-row').count(),3);
   if(visual)await visual.compare({...visualInput,view:'tests',selected:false});
   await page.locator('#originalWorkspaceTests mat-row input').first().check();await page.getByText('1 Test-Session(s) zum Löschen ausgewählt',{exact:true}).waitFor();
   const deleteTests=page.locator('#originalWorkspaceTests .sidebar button');
   if(role==='RW')await cancelDeletion(deleteTests,'Löschen','Sie haben eine Test-Session ausgewählt. Soll diese gelöscht werden?');
   else assert.equal(await deleteTests.isDisabled(),true);
   assert.equal(await page.locator('#originalWorkspaceTests mat-row input:checked').count(),1);
   if(visual)await visual.compare({...visualInput,view:'tests',selected:true});
   await page.screenshot({path:join(artifacts,theme+'-'+width+'-'+role+'-tests-selected.png'),fullPage:true});
   await page.reload({waitUntil:'domcontentloaded'});await page.locator('#originalWorkspaceTests[aria-busy="false"]').waitFor();
   assert.equal(await page.locator('#originalWorkspaceTests mat-row input:checked').count(),0);mark('four-downloads-two-tabs-cancel-reload-'+theme+'-'+width+'-'+role);
  }catch(e){await page?.screenshot({path:join(artifacts,theme+'-'+width+'-'+role+'-failure.png'),fullPage:true});throw e;}finally{await context.close();}
 }
 const ro=await browser.newContext({viewport:{width:1280,height:844}});
 try{
  await open(ro,'owned-results-reader');await selectGroup('Ergebnisgruppe A');assert.equal(await page.locator('[data-cy="delete-files"]').isDisabled(),true);
  assert.equal(await page.locator('[data-cy="download-responses"]').isEnabled(),true);
  await tab('Tests löschen');await page.locator('#originalWorkspaceTests mat-row input').first().check();assert.equal(await page.locator('#originalWorkspaceTests .sidebar button').isDisabled(),true);mark('readonly-controls');
 }finally{await ro.close();}
 // Add a third real Test only after the fixed visual cohort is captured.
 // Deleting the highest sorted booklet then leaves B,A, distinguishable from
 // the native A,B creation order and proving post-delete sort reapplication.
 const extra=await native('/test',ownedPersonToken,'PUT',{bookletName:'OWNED.RESULT.C'});assert.equal(extra.status,201);
 const extraId=extra.bytes.toString();assert.match(extraId,/^[1-9][0-9]*$/);
 const readGroupSummaries=async()=>{
  const response=await fetch(base+`/api/v1/tenants/${scope.tenantKey}/workspaces/${scope.workspaceKey}/results/groups`,{
   headers:{Authorization:'Bearer '+readerToken},signal:AbortSignal.timeout(15000)
  });
  assert.equal(response.status,200);
  return (await response.json()).items;
 };
 const compareGroupA=async expected=>{
  const response=await native('/workspace/'+workspaceId+'/results',readerToken);
  assert.equal(response.status,200);
  const original=JSON.parse(response.bytes).find(row=>row.groupName==='OWNED.RESULT.A');
  assert.equal(original.bookletsStarted,expected);
  const summary=(await readGroupSummaries()).find(row=>row.groupKey===original.groupName);
  for(const field of ['bookletsStarted','numUnitsMin','numUnitsMax','numUnitsTotal','numUnitsAvg']){
   assert.equal(summary[field],original[field],field+' must follow Original Test and Unit history');
  }
  assert.equal(Date.parse(summary.lastChangeAt),original.lastChange*1000);
 };
 await compareGroupA(2);
 assert.equal((await native('/test/'+extraId,ownedPersonToken)).status,200);
 assert.equal((await native('/test/'+extraId+'/state',ownedPersonToken,'PATCH',[{key:'CONTROLLER',content:'RUNNING',timeStamp:++clock}])).status,200);
 const extraUnit=await native('/test/'+extraId+'/unit/OWNED.RESULT.UNIT/state',ownedPersonToken,'PATCH',{
  newState:[{key:'PRESENTATION_PROGRESS',content:'some',timeStamp:++clock}]
 });
 assert.equal(extraUnit.status,200);
 await compareGroupA(3);
 mark('workspace-group-summary-uses-started-tests-and-saved-units');
 const write=await browser.newContext({viewport:{width:1280,height:844}});
 try{
  await open(write,'owned-results-writer','tests');const before=JSON.parse((await native('/workspace/'+workspaceId+'/responses/detailed')).bytes);
  const retained=await native('/workspace/'+workspaceId+'/report/response?dataIds=OWNED.RESULT.B',writerToken,'GET',undefined,'text/csv');
  const bookletHeader=page.locator('#originalWorkspaceTests mat-header-cell').filter({hasText:'Booklet'}).first();
  await bookletHeader.click();await bookletHeader.click();
  await page.locator('#originalWorkspaceTests mat-row').first().getByText('Testheft C Ω',{exact:false}).waitFor();
  await page.locator('#originalWorkspaceTests mat-row input').first().check();await page.locator('#originalWorkspaceTests .sidebar button').click();await waitForMaterialDialog(page);
  await page.locator('[data-cy="dialog-confirm"]').click();await page.locator('#originalWorkspaceTests[aria-busy="false"]').waitFor();
  await page.waitForFunction(()=>document.querySelectorAll('#originalWorkspaceTests mat-row').length===3);
  await page.locator('#originalWorkspaceTests mat-row').first().getByText('Testheft B Ω',{exact:false}).waitFor();
  mark('last-sort-reapplied-after-actual-test-deletion');
  const after=JSON.parse((await native('/workspace/'+workspaceId+'/responses/detailed')).bytes);assert.equal(Object.values(after).flat().length,Object.values(before).flat().length-1);
  assert.deepEqual((await native('/workspace/'+workspaceId+'/report/response?dataIds=OWNED.RESULT.B',writerToken,'GET',undefined,'text/csv')).bytes,retained.bytes);
  await page.reload({waitUntil:'domcontentloaded'});await page.locator('#originalWorkspaceTests[aria-busy="false"]').waitFor();assert.equal(await page.locator('#originalWorkspaceTests mat-row').count(),3);
  mark('actual-selected-test-delete-retains-other-group-and-survives-reload');
  // Return to the starter without waiting for the dialog animation or
  // the server. Reopen the tab only after the actual deletion response.
  async function confirmAndReturn(suffix,view) {
    const endpoint=base+'/workspace/'+workspaceId+suffix;
    const gate=Promise.withResolvers();
    const pause=async route=>{
      if(route.request().method()==='DELETE')await gate.promise;
      await route.continue();
    };
    await page.route(endpoint,pause);
    const deleted=page.waitForResponse(r=>r.request().method()==='DELETE'&&r.url()===endpoint);
    const finished=page.waitForEvent('requestfinished',r=>r.method()==='DELETE'&&r.url()===endpoint);
    void deleted.catch(()=>{});
    void finished.catch(()=>{});
    try{
      await page.locator('[data-cy="dialog-confirm"]').click();
      await page.locator('[data-cy="logo"]').click();
      await page.waitForURL(url=>url.pathname==='/app/operator-start');
    }finally{gate.resolve();}
    const reply=await deleted;
    assert.equal(reply.status(),200);
    assert.equal(await finished,reply.request());
    await page.unroute(endpoint,pause);
    await page.locator('[data-cy="workspace-card-'+workspaceLabel+'"] button').click();
    await page.locator('#originalWorkspaceFiles[aria-busy="false"]').waitFor();
    await tab(view);
  }
  await page.locator('#originalWorkspaceTests mat-row').filter({hasText:'Testheft B Ω'}).locator('input').check();
  await page.locator('#originalWorkspaceTests .sidebar button').click();
  await waitForMaterialDialog(page);
  await confirmAndReturn('/responses/detailed','Tests löschen');
  assert.equal(await page.locator('#originalWorkspaceTests mat-row').count(),2);
  assert.equal(await page.locator('#originalWorkspaceTests mat-row').filter({hasText:'Testheft B Ω'}).count(),0);
  assert.deepEqual((await native('/workspace/'+workspaceId+'/report/response?dataIds=OWNED.RESULT.B',writerToken,'GET',undefined,'text/csv')).bytes,retained.bytes);
  mark('confirmed-test-deletion-survives-immediate-return-to-starter');
  await tab('Ergebnisse/Antworten');await selectGroup('Ergebnisgruppe B');await page.locator('[data-cy="delete-files"]').click();await waitForMaterialDialog(page);
  await page.locator('[data-cy="dialog-confirm"]').click();await page.waitForFunction(()=>document.querySelectorAll('#originalWorkspaceResults mat-row').length===1);
  const remaining=JSON.parse((await native('/workspace/'+workspaceId+'/results')).bytes);assert.deepEqual(remaining.map(r=>r.groupName),['OWNED.RESULT.A']);mark('actual-selected-group-delete');
  await assertResultsWidths(page, 1, [600,667,719,720,768,900,1280]);
  await selectGroup('Ergebnisgruppe A');
  await page.locator('[data-cy="delete-files"]').click();
  await waitForMaterialDialog(page);
  await confirmAndReturn('/responses','Ergebnisse/Antworten');
  await page.locator('#originalWorkspaceResults mat-row').waitFor({state:'detached'});
  assert.deepEqual(JSON.parse((await native('/workspace/'+workspaceId+'/results')).bytes),[]);
  mark('confirmed-group-deletion-survives-immediate-return-to-starter');
  await assertResultsWidths(page, 0, [320,390,599,600,667,719,720,768,900,1280]);
  mark('empty-results-exports-and-keyboard-sort-after-last-group-delete');
  await checkLiteralGroupDownloads();
 }finally{await write.close();}
 assert.deepEqual(errors,[]);assert.ok(wire.length>0);assert.ok(wire.every(r=>r.native&&!r.canonical));
 await writeFile(join(artifacts,'results.json'),JSON.stringify({verified:true,markers,nativeRequests:wire,sourceOfData:'real application services and native HTTP; owned SQLite; no route DTO stubs',fullOriginalParityProven:false},null,2));
}finally{
 await visual?.close();await browser?.close();await storage.shutdown().catch(()=>{});if(server)await stopNativeSmokeServer(server);
}
