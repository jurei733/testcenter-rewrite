import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp,mkdir,readFile,readdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {chromium} from 'playwright';
import {raceWithSmokeDeadline} from './smoke-deadline.mjs';
import {waitForMaterialDialog} from './material-dialog-ready.mjs';
import {checkOriginalAccountKeyboardFocus} from './original-account-keyboard-focus.mjs';
import {checkTabRotation} from './original-administration-tab-visibility.mjs';
import {stopNativeSmokeServer} from './native-monitor-smoke-io.mjs';
import {createSmokeRouteFailureGate} from './smoke-route-failure-gate.mjs';

const options=process.argv.slice(2);
if(options.length>1||options.length===1&&options[0]!=='--postgres')throw Error('Usage: smoke-original-workspace-files.mjs [--postgres]');
const postgresUrl=options.length?process.env.FIRST_SLICE_POSTGRES_URL:undefined;
if(options.length&&!postgresUrl)throw Error('FIRST_SLICE_POSTGRES_URL is required for native Workspace Files in PostgreSQL mode.');

const frontendRoot=resolve(process.env.UI_SMOKE_FRONTEND_ROOT||'.');
let browser,base,token,page;
const api=async(path,body,method=body===undefined?'GET':'POST',status=200,credential=token)=>{
 const response=await fetch(base+path,{method,headers:{...(credential?{authorization:'Bearer '+credential}:{}),
  ...(body===undefined?{}:{'content-type':'application/json'})},...(body===undefined?{}:{body:JSON.stringify(body)})});
 const value=await response.json();assert.equal(response.status,status,method+' '+path+': '+JSON.stringify(value));return value;
};
const xml=(type,repo,version,body)=>`<${type} xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:noNamespaceSchemaLocation="https://w3id.org/iqb/spec/${repo}/${version}">${body}</${type}>`;
const player='<!doctype html><html><script type="application/ld+json">'+JSON.stringify({
 $schema:'https://raw.githubusercontent.com/verona-interfaces/metadata/master/verona-module-metadata.json',id:'native-files-player',version:'6.0.4',
 specVersion:'6.0',metadataVersion:'2.0',type:'player',name:[{lang:'de',value:'Eigener Player'}],description:[{lang:'de',value:'Eigener Player'}]
})+'</script><script>globalThis.OWNED_FILES_SCRIPT_EXECUTED=true</script><main>private-player-bytes</main></html>';
const unitSource=xml('Unit','unit-xml','17.6','<Metadata><Id>NATIVE.UNIT</Id><Label>Aufgabe Ω</Label></Metadata><Definition player="native-files-player@6.0.4">private-unit-bytes</Definition>');
const utf16=Buffer.concat([Buffer.from([255,254]),Buffer.from('<?xml version="1.0" encoding="UTF-16"?>'+unitSource,'utf16le')]);
const booklet=xml('Booklet','testcenter-booklet-xml','18.0','<Metadata><Id>NATIVE.BOOK</Id><Label>Testheft Ω</Label></Metadata><Units><Unit id="NATIVE.UNIT" label="Aufgabe"/></Units>');
const check=xml('SysCheck','testcenter-syscheck-xml','18.0','<Metadata><Id>NATIVE.CHECK</Id><Label>Systemcheck Ω</Label></Metadata><Config unit="NATIVE.UNIT" skipnetwork="true"/>');
const filesReady=page=>page.locator('#originalWorkspaceFiles[aria-busy="false"]');
const nativeFile=(workspace,type,name)=>workspace+'/file/'+encodeURIComponent(type)+'/'+encodeURIComponent(name);
const responseFor=(page,method,path)=>{
 const pending=page.waitForResponse(response=>response.request().method()===method && new URL(response.url()).pathname===path);
 void pending.catch(()=>{});
 return pending;
};
const workspaceCard=(page,label)=>page.locator('[data-cy="workspace-card-'+label+'"] button');
async function createOperator(key,username,accessMode) {
 const initialPassword='Owned-files-password-9!',password='Changed-files-password-9!';
 await api('/api/v1/admin/users',{username,password:initialPassword,roleAssignments:[{
  role:'workspace_admin',tenantKey:'demo-tenant',workspaceKey:key,accessMode}]},'POST',201);
 const first=(await api('/api/v1/admin/auth/sign-in',{username,password:initialPassword})).sessionToken;
 await api('/api/v1/admin/auth/password',{password},'POST',200,first);
 return {username,password};
}
async function signIn(context,label,{username,password},waitFiles=true) {
 const page=await context.newPage();await page.goto(base+'/app/ops?ui=original',{waitUntil:'domcontentloaded'});
 await page.locator('#adminUsername').fill(username);await page.locator('#adminPassword').fill(password);
 const signed=responseFor(page,'POST','/api/v1/admin/auth/sign-in');
 await page.locator('#adminSignInButton').click();
 const reply=await signed;assert.equal(reply.status(),200);
 const browserToken=(await reply.json()).sessionToken;
 await page.waitForURL(url=>url.pathname==='/app/operator-start');
 const card=workspaceCard(page,label);await card.waitFor();
 await card.click();
 if(!waitFiles)return {page,browserToken};
 await filesReady(page).waitFor();
 const route=/^\/app\/admin\/([1-9][0-9]*)\/files$/u.exec(new URL(page.url()).pathname);
 assert.ok(route,'The actual Starter card must open the native numeric workspace');
 return {page,browserToken,number:route[1],workspace:'/workspace/'+route[1]};
}
async function checkStarterAccountMenu(page, trigger, menu) {
  for (const key of ['Enter', 'Space']) {
    const opening = await trigger.evaluateHandle(button => {
      let firstVisible;
      const observer = new MutationObserver(() => {
        const panel = document.querySelector('.original-native-account-menu');
        if (!firstVisible && panel?.getClientRects().length) {
          firstVisible = {
            expanded: button.getAttribute('aria-expanded'),
            controlsMenu: button.getAttribute('aria-controls') === panel.id
          };
        }
      });
      observer.observe(document.body, {childList: true, subtree: true});
      return {read: () => firstVisible, stop: () => observer.disconnect()};
    });
    try {
      await trigger.press(key);
      await menu.waitFor();
      assert.deepEqual(await opening.evaluate(observed => observed.read()), {expanded: 'true', controlsMenu: true});
      const dialog=page.getByRole('dialog',{name:'Nutzerinformationen',exact:true});
      await dialog.waitFor();
      assert.equal(await trigger.getAttribute('aria-haspopup'),'dialog');
      assert.ok(await dialog.evaluate(panel => panel === document.activeElement));
      for (const [step,label] of [['Tab','Nutzerinformationen schließen'],['Tab','Abmelden'],['Shift+Tab','Nutzerinformationen schließen']]) {
        await page.keyboard.press(step);
        const control=dialog.getByRole('button',{name:label,exact:true});
        assert.ok(await control.evaluate(button => button === document.activeElement),label);
      }
      await page.keyboard.press('Escape');
      await menu.waitFor({state: 'detached'});
      assert.equal(await trigger.getAttribute('aria-expanded'), 'false');
      assert.equal(await trigger.getAttribute('aria-controls'), null);
      assert.ok(await trigger.evaluate(button => button === document.activeElement));
    } finally {
      await opening.evaluate(observed => observed.stop());
      await opening.dispose();
    }
  }
}
async function upload(page,{workspace,browserToken},files,status=201) {
 const pending=responseFor(page,'POST',workspace+'/file');
 await page.locator('[data-cy="upload-file-select"]').setInputFiles(files.map(file=>({name:file.name,mimeType:file.type,buffer:file.bytes})));
 const response=await pending,report=await response.json();
 assert.equal(response.status(),status,JSON.stringify(report));
 assert.equal(await response.request().headerValue('AuthToken'),browserToken);
 assert.match(await response.request().headerValue('content-type'),/^multipart\/form-data; boundary=/u);
 assert.deepEqual(Object.keys(report).sort(),files.map(file=>file.name).sort());
 await filesReady(page).waitFor();await page.locator('[data-cy="close-upload-report"]').waitFor();
 assert.equal(await page.locator('[data-cy="upload-report"] .subheading-2').count(),files.length);
 return report;
}

async function readUnusedFileDiagnostics(page, fileName, input) {
 const file=page.locator('[data-cy="'+fileName+'"]');
 const row=page.locator('mat-row').filter({has:file});
 const trigger=row.getByRole('button',{name:'Dateihinweise zu '+fileName,exact:true});
 const dialog=page.getByRole('dialog',{name:'Dateihinweise',exact:true});
 if(input==='keyboard'){
  await page.mouse.move(0,0);
  await file.focus();assert.equal(await row.locator('.full-file-report').isVisible(),false);
  await page.keyboard.press('Tab');
  await trigger.and(page.locator(':focus-visible')).waitFor();
  assert.equal(await dialog.count(),0);
  await page.keyboard.press('Enter');
 }else{
  const {width,height}=await trigger.boundingBox();
  assert.ok(width>=44 && height>=44);
  await trigger.tap();
 }
 await waitForMaterialDialog(page);
 await dialog.getByText(fileName,{exact:true}).waitFor();
 await dialog.getByText('Resource is never used.',{exact:true}).waitFor();
 const fits=await dialog.locator('mat-dialog-content').evaluate(content=>{
  const bounds=content.getBoundingClientRect();
  return bounds.left>=0 && bounds.right<=window.innerWidth && content.scrollWidth===content.clientWidth;
 });
 assert.equal(fits,true);
 if(input==='keyboard'){
  await page.keyboard.press('Escape');
 }else{
  await dialog.getByRole('button',{name:'Schließen',exact:true}).tap();
 }
 await dialog.waitFor({state:'detached'});
 if(input==='keyboard')await trigger.and(page.locator(':focus-visible')).waitFor();
}

// Two different operators can see the same name even though the bytes
// changed after one of them opened the confirmation dialog.
async function checkFirstDeletionAfterReplacement(){
 const key='native-files-first-confirmation',label='Geteilte Dateiliste';
 const scope='/api/v1/tenants/demo-tenant/workspaces/'+key;
 await api('/api/v1/tenants/demo-tenant/workspaces',{workspaceKey:key,displayName:label},'POST',201);
 const first=await browser.newContext({locale:'de-DE'});
 const second=await browser.newContext({locale:'de-DE'});
 try {
  const a=await signIn(first,label,await createOperator(key,'first-'+key,'read_write'));
  const {page}=a;
  const file=(name,text)=>({name,type:'text/plain',bytes:Buffer.from(text)});
  const fixed=file('keep.txt','unchanged'),original=file('replace.txt','first version');
  await upload(page,a,[fixed,original]);
  await page.locator('[data-cy="close-upload-report"]').click();
  const catalog=async()=>Object.fromEntries((await api(scope+'/files')).items.map(item=>[item.fileName,item.sourcePackageId]));
  const before=await catalog();
  assert.deepEqual(Object.keys(before).sort(),['Resource/keep.txt','Resource/replace.txt']);
  const check=async name=>page.locator('[data-cy="files-checkbox-'+name.toUpperCase()+'"] input').check();
  await check(fixed.name);
  await check(original.name);
  await page.locator('[data-cy="delete-files"]').click();
  const confirm=page.locator('mat-dialog-container [data-cy="dialog-confirm"]');
  await confirm.waitFor();
  const b=await signIn(second,label,await createOperator(key,'second-'+key,'read_write'));
  assert.equal(a.workspace,b.workspace);
  assert.notEqual(a.browserToken,b.browserToken);
  await upload(b.page,b,[file(original.name,'second version')]);
  const changed=await catalog();
  assert.equal(changed['Resource/keep.txt'],before['Resource/keep.txt']);
  assert.ok(changed['Resource/replace.txt'] && changed['Resource/replace.txt']!==before['Resource/replace.txt']);
  const deletion=responseFor(page,'DELETE',a.workspace+'/files');
  await confirm.click();
  const reply=await deletion;
  const remaining=await catalog();
  console.log('native_workspace_files_first_confirmation_http='+reply.status()+' retained='+Object.keys(remaining).length);
  assert.equal(reply.status(),409);
  assert.equal((await reply.json()).error,'original_workspace_file_selection_stale');
  assert.deepEqual(remaining,changed);
  const request=reply.request().postDataJSON();
  assert.deepEqual([...request.f].sort(),Object.keys(before).sort());
  assert.deepEqual(request.expectedSourcePackageIds,request.f.map(path=>before[path]));
  await page.getByRole('alert').filter({hasText:'Es wurde keine Datei gelöscht.'}).waitFor();
  const remove=page.locator('[data-cy="delete-files"]');
  assert.equal(await remove.isDisabled(),true);
  assert.equal(await page.locator('#originalWorkspaceFiles mat-row').count(),0);
  const refreshed=responseFor(page,'GET',scope+'/files');
  await page.getByRole('button',{name:'Erneut laden',exact:true}).click();
  assert.equal((await refreshed).status(),200);
  await page.locator('[data-cy="files-checkbox-REPLACE.TXT"]').waitFor();
  await filesReady(page).waitFor();
  assert.equal(await page.locator('#originalWorkspaceFiles mat-row').count(),2);
  assert.equal(await page.locator('#originalWorkspaceFiles input:checked').count(),0);
  assert.equal(await remove.isDisabled(),true);
  for(const [name,text] of [[fixed.name,'unchanged'],[original.name,'second version']]){
   const bytes=await b.page.request.get(base+nativeFile(b.workspace,'Resource',name),{headers:{AuthToken:b.browserToken}});
   assert.equal(bytes.status(),200);
   assert.equal(await bytes.text(),text);
  }
  await check(fixed.name);
  await remove.click();
  const retry=responseFor(page,'DELETE',a.workspace+'/files');
  await confirm.click();
  const again=await retry;
  assert.equal(again.status(),207);
  assert.deepEqual((await again.json()).deleted,['Resource/keep.txt']);
  await filesReady(page).waitFor();
  assert.deepEqual(await catalog(),{'Resource/replace.txt':changed['Resource/replace.txt']});
  console.log('native_workspace_files=first-confirmation-keeps-a-concurrent-replacement-and-its-batch:passed');
  await checkEmptyTestsBookmark(page,a.number);
 } finally {
  await Promise.all([first.close(),second.close()]);
 }
}

async function checkEmptyTestsBookmark(page,number){
 await page.setViewportSize({width:320,height:844});
 await page.goto(base+'/#/admin/'+number+'/tests',{waitUntil:'domcontentloaded'});
 const notice=page.getByText('Keine Test-Sessions gefunden.',{exact:true});
 await notice.waitFor();
 await page.getByRole('tab',{name:'Tests löschen',selected:true,exact:true}).waitFor();
 assert.equal(new URL(page.url()).pathname,'/app/admin/'+number+'/tests');
 for(const width of [320,390,568,1280]){
  await page.setViewportSize({width,height:844});
  await page.evaluate(()=>document.fonts.ready);
  const visible=await notice.evaluate(text=>{
    const panel=text.closest('mat-tab-nav-panel');
    const rect=text.getBoundingClientRect(),clip=panel.getBoundingClientRect();
    return rect.width>0 && rect.left>=clip.left && rect.right<=clip.right &&
      panel.scrollWidth<=panel.clientWidth+1;
  });
  assert.ok(visible,'The empty tests notice must fit the tab panel at '+width+'px');
 }
 console.log('native_workspace_files=empty-tests-bookmark-fits-at-four-widths:passed');
}

async function checkNextFileChoice(page,scope,writable,failRefresh){
 const name='follow-up.txt',fileSelector='[data-cy="files-checkbox-FOLLOW-UP.TXT"]';
 const close=page.locator('[data-cy="close-upload-report"]');
 const button=page.locator('[data-cy="upload-files"]');
 const remove=async()=>{
  await page.locator(fileSelector+' input').check();
  const result=responseFor(page,'DELETE',writable.workspace+'/files');
  await page.locator('[data-cy="delete-files"]').click();
  await page.locator('mat-dialog-container [data-cy="dialog-confirm"]').click();
  assert.deepEqual((await (await result).json()).deleted,['Resource/'+name]);
 };
 await upload(page,writable,[{name,type:'text/plain',bytes:Buffer.from('original')}]);
 await close.click();
 await page.locator('mat-snack-bar-container').waitFor({state:'detached'});
 // The failed refresh has only one queued upload. The user's retry must
 // reach the server rather than waiting on a second, unused test barrier.
 const reads=Array.from({length:failRefresh?1:2},()=>Promise.withResolvers());
 const overview=url=>url.origin===base && url.pathname===scope;
 const routeFailures=createSmokeRouteFailureGate();
 let count=0;
 const hold=routeFailures.wrap('file selection during refresh',async route=>{
  const barrier=reads[count++];
  if(barrier)await barrier.promise;
  if(barrier && failRefresh)await route.fulfill({status:503,json:{message:'Offline'}});
  else await route.continue();
 });
 const writes=[];
 const record=request=>{
  if(request.method()==='POST' && new URL(request.url()).pathname===writable.workspace+'/file')writes.push(request);
 };
 const select=async text=>{
  const chooser=page.waitForEvent('filechooser');
  await button.click();
  await (await chooser).setFiles({name,mimeType:'text/plain',buffer:Buffer.from(text)});
  await page.getByRole('status').filter({hasText:'Der Upload startet danach.'}).waitFor();
  assert.equal(await button.isDisabled(),true);
  assert.equal(await close.count(),0);
 };
 page.on('request',record);
 await page.route(overview,hold);
 try{
  await remove();
  await page.locator('mat-snack-bar-container').filter({hasText:'erfolgreich gelöscht'}).waitFor();
  for(let i=0;i<reads.length;i++){
   await select('replacement '+i);
   assert.equal(writes.length,i);
   const next=failRefresh?null:responseFor(page,'POST',writable.workspace+'/file');
   const refreshed=responseFor(page,'GET',scope);
   reads[i].resolve();
   assert.equal((await refreshed).status(),failRefresh?503:200);
   if(!next){
    await page.getByText(/Datei nicht hochgeladen/).waitFor();
    await close.click();
    assert.equal(await button.isDisabled(),true);
    const retry=responseFor(page,'GET',scope);
    await page.getByRole('button',{name:'Erneut laden',exact:true}).click();
    assert.equal((await retry).status(),200);
    await filesReady(page).waitFor();
    assert.equal(await button.isEnabled(),true);
    assert.equal(await page.getByRole('alert').count(),0);
    assert.equal(writes.length,0);
    assert.equal(await page.locator(fileSelector).count(),0);
    break;
   }
   const reply=await next;
   assert.equal(reply.status(),201);
   assert.equal(await reply.request().headerValue('AuthToken'),writable.browserToken);
   assert.deepEqual(Object.keys(await reply.json()),[name]);
   await page.getByText(name+' - Erfolgreich hochgeladen',{exact:true}).waitFor();
   await close.click();
   assert.equal(writes.length,i+1);
  }
  await filesReady(page).waitFor();
  if(!failRefresh){
   const response=await page.request.get(base+nativeFile(writable.workspace,'Resource',name),{headers:{AuthToken:writable.browserToken}});
   assert.equal(response.status(),200);
   assert.equal(await response.text(),'replacement 1');
   await remove();
   await filesReady(page).waitFor();
  }
  assert.equal(writes.length,failRefresh?0:2);
 }catch(error){throw routeFailures.failure(error);}
 finally{
  for(const barrier of reads)barrier.resolve();
  await page.unroute(overview,hold);
  page.off('request',record);
 }
}

async function checkDeletionRefresh(page,scope,writable,failRefresh){
 const routeFailures=createSmokeRouteFailureGate();
 const release=Promise.withResolvers();
 const overview=url=>url.origin===base && url.pathname===scope;
 const deletions=[];
 const record=request=>{
  if(request.method()==='DELETE' && new URL(request.url()).pathname===writable.workspace+'/files')deletions.push(request);
 };
 page.on('request',record);
 const hold=routeFailures.wrap('workspace overview after deletion',async route=>{
  assert.equal(route.request().method(),'GET');
  await release.promise;
  if(failRefresh)await route.fulfill({status:503,json:{message:'Overview temporarily unavailable'}});
  else await route.continue();
 });
 await page.route(overview,hold);
 try {
  const deleted=responseFor(page,'DELETE',writable.workspace+'/files');
  await page.locator('[data-cy="delete-files"]').click();
  await page.locator('mat-dialog-container [data-cy="dialog-confirm"]').click();
  const deletion=await deleted;assert.equal(deletion.status(),207);
  assert.equal(await deletion.request().headerValue('AuthToken'),writable.browserToken);
  assert.deepEqual(deletion.request().postDataJSON().f.sort(),['Resource/unused.txt','Unit/shared.xml']);
  const report=await deletion.json();
  assert.deepEqual(report.deleted,['Resource/unused.txt']);assert.deepEqual(report.was_used,['Unit/shared.xml']);
  assert.deepEqual(report.not_allowed,[]);
  const notice=page.locator('mat-snack-bar-container').filter({hasText:'1 Dateien erfolgreich gelöscht.'});
  await notice.waitFor({timeout:5000});
  assert.match(await notice.innerText(),/1 Dateien werden von anderen verwendet/);
  assert.equal(await page.locator('#originalWorkspaceFiles').getAttribute('aria-busy'),'true');
  assert.equal(await page.locator('[data-cy=delete-files]').isDisabled(),true);
  const refreshed=responseFor(page,'GET',scope);
  release.resolve();
  assert.equal((await refreshed).status(),failRefresh?503:200);
  await filesReady(page).waitFor();
  await page.unroute(overview,hold);
  if(failRefresh){
   await page.getByRole('alert').filter({hasText:'Dateiliste konnte nicht aktualisiert werden'}).waitFor();
   assert.equal(await page.locator('[data-cy=upload-files]').isDisabled(),true);
   assert.equal(await page.locator('[data-cy=delete-files]').isDisabled(),true);
   assert.equal(await page.locator('[data-cy="files-checkbox-UNUSED.TXT"]').count(),0);
   const retryOverview=responseFor(page,'GET',scope);
   const retryCatalog=responseFor(page,'GET',scope+'/files');
   await page.getByRole('button',{name:'Erneut laden',exact:true}).click();
   for(const reply of await Promise.all([retryOverview,retryCatalog]))assert.equal(reply.status(),200);
  }
  await page.locator('[data-cy="files-checkbox-NATIVE.UNIT"]').waitFor();
  await filesReady(page).waitFor();
  if(failRefresh){
   assert.equal(await page.locator('#originalWorkspaceFiles [role=alert]').count(),0);
   assert.equal(await page.locator('[data-cy=upload-files]').isEnabled(),true);
  }
  assert.equal(await page.locator('[data-cy="files-checkbox-UNUSED.TXT"]').count(),0);
  assert.equal(deletions.length,1);
 }catch(error){throw routeFailures.failure(error);}
 finally{
  release.resolve();
  routeFailures.beginCleanup();
  await page.unroute(overview,hold);
  await routeFailures.settle();
  page.off('request',record);
 }
 routeFailures.assertHealthy();
}

async function checkNativeWorkspaceFiles(server, artifacts) {
 const port=await raceWithSmokeDeadline(new Promise((done,reject)=>{server.once('message',message=>done(message.port));server.once('error',reject);
  server.once('exit',()=>reject(Error('Owned native-files API exited before readiness.')));}),20000,()=>{throw Error('Owned native-files API did not start.');});
 base='http://127.0.0.1:'+port;token=(await api('/api/v1/admin/auth/sign-in',{username:'demo-admin',password:'demo-admin-password'})).sessionToken;
 browser=await chromium.launch({
  headless:process.env.CI==='true' && process.env.UI_SMOKE_HEADFUL!=='true',
  ...(process.env.UI_SMOKE_BROWSER_CHANNEL?{channel:process.env.UI_SMOKE_BROWSER_CHANNEL}:{})
 });
 const unauthenticated=await browser.newContext();
 try {
   const directStarter=await unauthenticated.newPage();
   await directStarter.goto(base+'/app/operator-start?ui=original');
   await directStarter.locator('#adminSignInButton').waitFor();
   assert.equal(new URL(directStarter.url()).searchParams.get('returnUrl'),'/operator-start?ui=original');
   assert.equal(await directStarter.locator('[data-cy^="workspace-card-"]').count(),0);
   const response=await unauthenticated.request.get(base+'/api/v1/admin/auth/current-session?view=original-workspace-starter');
   assert.equal(response.status(),401);
 } finally {await unauthenticated.close();}
 await checkFirstDeletionAfterReplacement();
 for(const theme of ['Primar','Sekundar','Erwachsene'])for(const width of [1280,390]) {
  const key='native-files-'+theme.toLowerCase()+'-'+width,scope='/api/v1/tenants/demo-tenant/workspaces/'+key;
  const label='Eigener Arbeitsbereich '+width;
  await api('/api/v1/admin/original-interface/application-settings',{themeName:theme},'PATCH');
  await api('/api/v1/tenants/demo-tenant/workspaces',{workspaceKey:key,displayName:label},'POST',201);
  const writer=await createOperator(key,'writer-'+key,'read_write');
  const context=await browser.newContext({viewport:{width,height:844},locale:'de-DE',timezoneId:'Europe/Berlin'}),errors=[];
  try {
   const writable=await signIn(context,label,writer);
   page=writable.page;page.on('pageerror',error=>errors.push(String(error)));
   await page.getByText('Dieser Arbeitsbereich enthält noch keine Dateien!',{exact:true}).waitFor();assert.equal(await page.locator('[data-cy="delete-files"]').isDisabled(),true);
   const roster=xml('Testtakers','testcenter-testtaker-xml','18.0',`<Metadata/><Group id="${key}" label="Eigene Gruppe"><Login name="${key}-participant" pw="private-participant-password"><Booklet>NATIVE.BOOK</Booklet></Login></Group>`);
   const initial=[{name:'player.html',type:'text/html',bytes:Buffer.from(player)},{name:'shared.xml',type:'application/xml',bytes:utf16},
    {name:'shared.xml',type:'application/xml',bytes:Buffer.from(booklet)},{name:'check.xml',type:'application/xml',bytes:Buffer.from(check)},
    {name:'people.xml',type:'application/xml',bytes:Buffer.from(roster)},{name:'empty.bin',type:'application/octet-stream',bytes:Buffer.alloc(0)}];
   for(const file of initial){
    const uploaded=await upload(page,writable,[file]);
    assert.equal(Object.values(uploaded).flatMap(info=>info.error??[]).length,0);
    await page.locator('[data-cy="close-upload-report"]').click();
   }
   // Native upload activates the original content and roster without a staged release action.
   const selectors=page.locator('mat-header-cell.checkboxcell');
   await selectors.first().waitFor();
   const names=await selectors.evaluateAll(headers=>headers.map(header=>({
    heading:header.getAttribute('aria-label'),
    action:header.querySelector('input[type=checkbox]')?.getAttribute('aria-label')
   })));
   assert.ok(names.length>=2);
   assert.equal(new Set(names.map(x=>x.action)).size,names.length);
   for(const {heading,action} of names) {
    assert.match(heading,/^Auswahl für .+/);
    assert.equal(action,'Alle Dateien der Kategorie „'+heading.slice('Auswahl für '.length)+'“ auswählen');
   }
   if(theme==='Primar' && width===1280)console.log('native_workspace_files=each-column-selects-its-named-file-category:passed');
   const initialCatalog=await api(scope+'/files');
   assert.deepEqual(initialCatalog.items.map(item=>item.fileName).sort(),
    ['Booklet/shared.xml','Resource/empty.bin','Resource/player.html','SysCheck/check.xml','Testtakers/people.xml','Unit/shared.xml']);
   const identity=await api('/api/v1/participant/auth/sign-in',{tenantKey:'demo-tenant',workspaceKey:key,
    loginKey:key+'-participant',password:'private-participant-password'},'POST',200,'');
   const participantToken=identity.sessionToken,sessionId=identity.participantSession.participantSessionId;
   const entered=await api('/api/v1/participant/starter:launch',{participantSessionId:sessionId,bookletKey:'NATIVE.BOOK'},'POST',200,participantToken);
   const currentPath='/api/v1/participant/sessions/'+sessionId+'/current-state?includeBookletAssets=true';
   const original=(await api(currentPath,undefined,'GET',200,participantToken)).currentRunState;
   assert.equal(original.currentUnit.unitDefinition,'private-unit-bytes');
   const activePlayer=original.bookletAssets.players.find(entry=>entry.playerKey==='native-files-player@6.0.4');
   assert.equal(activePlayer?.html,player);
   assert.equal(original.testRun.testRunId,entered.testRun.testRunId);
   await api(currentPath,undefined,'GET',401,'');
   await api('/api/v1/participant/test-runs/'+entered.testRun.testRunId+'/save-progress',{
    status:'paused',unitResponse:' Exact live-file answer Ω\n '},'POST',200,participantToken);
   const saved=(await api(currentPath,undefined,'GET',200,participantToken)).currentRunState;
   await api('/api/v1/participant/sessions/'+sessionId+'/resources/Testtakers/people.xml',undefined,'GET',404,participantToken);
   assert.equal(await page.locator('#originalWorkspaceFiles mat-row').count(),6);
   for(const label of ['Teilnehmerlisten','Testhefte','Systemcheck-Definitionen','Units','Ressourcen'])await page.locator('mat-panel-title').getByText(label,{exact:true}).waitFor();
   for(const [category,fileName] of [['SysCheck','check.xml'],['Testtakers','people.xml']]){
    const row=page.locator('mat-row').filter({has:page.locator('[data-cy="'+fileName+'"]')});
    await row.locator('mat-icon.report-warning').waitFor();
    assert.equal(await row.getByText(category+' is never used.',{exact:true}).count(),0);
   }
   const unusedRow=page.locator('mat-row').filter({has:page.locator('[data-cy="empty.bin"]')});
   await unusedRow.locator('mat-icon.report-warning').waitFor();
   assert.equal(await unusedRow.getByText('Resource is never used.',{exact:true}).count(),1);
   if(theme==='Primar' && width===390){
    await readUnusedFileDiagnostics(page,'empty.bin','keyboard');
    console.log('native_workspace_files_keyboard_diagnostics_390=passed');
   }
   const unitRow=page.locator('mat-row').filter({has:page.locator('[data-cy="files-checkbox-NATIVE.UNIT"]')});
   assert.equal(await unitRow.locator('mat-icon.report-warning').count(),0);
   await unitRow.locator('mat-cell').last().click();
   await page.locator('mat-row.selected-row').filter({has:page.locator('[data-cy="files-checkbox-NATIVE.UNIT"]')}).waitFor();
   assert.ok((await unitRow.getAttribute('class')).includes('selected-row'));
   assert.ok(await page.locator('mat-row.isDependency').filter({hasText:'shared.xml'}).count());
   for(const [index,type,bytes] of [[1,'Unit',utf16],[5,'Resource',Buffer.alloc(0)]]) {
    const file=initial[index], identifier=index===1?'NATIVE.UNIT':'EMPTY.BIN';
    const row=page.locator('mat-row').filter({has:page.locator(`[data-cy="files-checkbox-${identifier}"]`)});
    const response=responseFor(page,'GET',nativeFile(writable.workspace,type,file.name));
    const received=page.waitForEvent('download');await row.locator('[data-cy='+JSON.stringify(file.name)+']').click();
    const [download,reply]=await Promise.all([received,response]);
    assert.equal(reply.status(),200);assert.equal(await reply.request().headerValue('AuthToken'),writable.browserToken);
    assert.equal(download.suggestedFilename(),file.name);const saved=join(artifacts,key+'-'+index+'.bin');
    await download.saveAs(saved);assert.deepEqual(await readFile(saved),bytes);
   }
   assert.equal(await page.evaluate(()=>globalThis.OWNED_FILES_SCRIPT_EXECUTED),undefined);
   const before=await api(scope+'/files');
   const failed=await upload(page,writable,[{name:'invalid.xml',type:'application/xml',bytes:Buffer.from('<SysCheck/>')}],207);
   assert.ok(Object.values(failed).flatMap(info=>info.error??[]).length);
   assert.ok(await page.locator('[data-cy="upload-report"] .subheading-2.error').count());
   await page.locator('[data-cy="close-upload-report"]').press('Enter');
   await page.locator('[data-cy="upload-files"]:focus').waitFor();
   assert.deepEqual(await api(scope+'/files'),before);
   const changed=Buffer.concat([Buffer.from([255,254]),Buffer.from('<?xml version="1.0" encoding="UTF-16"?>'+unitSource.replace('private-unit-bytes','new-private-unit-bytes'),'utf16le')]);
   const overwritten=await upload(page,writable,[{name:'shared.xml',type:'application/xml',bytes:changed}]);
   assert.equal(Object.values(overwritten).flatMap(info=>info.error??[]).length,0);
   const findNamed=(catalog,name)=>catalog.items.find(item=>item.fileName===name)?.sourcePackageId;
   const afterOverwrite=await api(scope+'/files');
   const replacedUnit=findNamed(initialCatalog,'Unit/shared.xml'),currentUnit=findNamed(afterOverwrite,'Unit/shared.xml');
   assert.ok(replacedUnit && currentUnit && replacedUnit!==currentUnit);
   assert.equal(findNamed(afterOverwrite,'Booklet/shared.xml'),findNamed(initialCatalog,'Booklet/shared.xml'));
   const updated=(await api(currentPath,undefined,'GET',200,participantToken)).currentRunState;
   assert.equal(updated.currentUnit.unitDefinition,'new-private-unit-bytes');
   assert.equal(updated.testRun.testRunId,saved.testRun.testRunId);
   assert.deepEqual(updated.testRun.unitResponses,saved.testRun.unitResponses);
   await page.locator('[data-cy="close-upload-report"]').click();assert.equal((await api(scope+'/files')).totalCount,6);
   await upload(page,writable,[{name:'unused.txt',type:'text/plain',bytes:Buffer.from('unused')}]);
   await page.locator('[data-cy="close-upload-report"]').click();
   await page.locator('[data-cy="files-checkbox-NATIVE.UNIT"] input').check();await page.locator('[data-cy="files-checkbox-UNUSED.TXT"] input').check();
   const deleteFiles=page.locator('[data-cy="delete-files"]');
   await deleteFiles.and(page.locator(':enabled')).press('Enter');
   await waitForMaterialDialog(page);
   const dialog=page.getByRole('dialog');
   await page.waitForFunction(()=>document.activeElement===document.querySelector('mat-dialog-container'));
   assert.deepEqual(await dialog.locator('mat-dialog-actions button').allTextContents(),['Löschen','Abbrechen']);
   assert.ok(await dialog.locator('mat-dialog-actions button').evaluateAll(buttons=>buttons.every(button=>button.classList.contains('mat-mdc-outlined-button'))));
   await dialog.getByText('Sie haben 2 Dateien ausgewählt. Sollen diese gelöscht werden?',{exact:true}).waitFor();
   await page.keyboard.press('Escape');
   await dialog.waitFor({state:'detached'});
   assert.ok(await deleteFiles.evaluate(button=>button===document.activeElement));
   assert.equal(await page.locator('#originalWorkspaceFiles input:checked').count(),2);
   await checkDeletionRefresh(page,scope,writable,width===390);
   await filesReady(page).waitFor();assert.equal((await api(scope+'/files')).totalCount,6);
   console.log('native_workspace_files='+theme+'-'+width+'-delete-notice-before-refresh-and-single-write:passed');
   if(theme==='Primar'){
    await checkNextFileChoice(page,scope,writable,width===390);
    assert.equal((await api(scope+'/files')).totalCount,6);
    console.log('native_workspace_files='+width+'-keep-next-selection-during-refresh:passed');
   }
   await page.screenshot({path:join(artifacts,key+'.png'),fullPage:true});assert.deepEqual(errors,[]);console.log('native_workspace_files='+theme+'-'+width+':passed');
  }catch(error){await page?.screenshot({path:join(artifacts,key+'-failure.png'),fullPage:true}).catch(()=>{});throw error;}
  finally{await context.close();}
  if(theme==='Primar' && width===390){
   const touchContext=await browser.newContext({viewport:{width:320,height:740},isMobile:true,hasTouch:true,locale:'de-DE'});
   try {
    const {page:touchPage}=await signIn(touchContext,label,writer);
    await readUnusedFileDiagnostics(touchPage,'empty.bin','touch');
    const chooser=touchPage.waitForEvent('filechooser');
    await touchPage.locator('[data-cy="upload-files"]').tap();
    await (await chooser).setFiles([]);
    assert.equal(await touchPage.locator('[data-cy="upload-report"]').count(),0);
    console.log('native_workspace_files_touch_diagnostics_and_upload_320=passed');
   }finally{await touchContext.close();}
  }
  const username='reader-'+key;
  const readOperator=await createOperator(key,username,'read_only');
  const readContext=await browser.newContext({viewport:{width,height:844},locale:'de-DE',timezoneId:'Europe/Berlin'});
  const routeFailures=createSmokeRouteFailureGate();
  let releaseDownload;try {
    const readable=await signIn(readContext,label,readOperator),readPage=readable.page;
    assert.equal(await readPage.locator('[data-cy="upload-files"]').isDisabled(),true);
    assert.equal(await readPage.locator('[data-cy="upload-file-select"]').isDisabled(),true);
    const accountTrigger=readPage.locator('[data-cy="account-button"]');
    await accountTrigger.click();
    const account=readPage.locator('.original-native-account-menu');await account.waitFor();
    const [loginName,group,right,version]=await account.locator('dd').allTextContents();
    assert.equal(await account.locator('dd').count(),4);
    assert.deepEqual([loginName,group,right],[username,'','Verwaltung von Testinhalten']);
    assert.match(version,/^Rewrite(?: \([a-f0-9]{12}\))?$/);
    await account.getByRole('button',{name:'Nutzerinformationen schließen'}).click();
    await account.waitFor({state:'detached'});
    assert.equal(await accountTrigger.evaluate(element=>document.activeElement===element),true);
    console.log('native_workspace_files_account='+theme+'-'+width+':passed');
    await checkOriginalAccountKeyboardFocus(readPage,accountTrigger);
    console.log('native_workspace_files_keyboard_account='+theme+'-'+width+':passed');
    if(theme==='Primar' && width===1280) {
      await readPage.reload({waitUntil:'domcontentloaded'});
      await readPage.locator('#originalWorkspaceFiles[aria-busy="false"]').waitFor();
      assert.equal(await readPage.locator('[data-cy="upload-files"]').isDisabled(),true);
      await accountTrigger.click();await account.waitFor();
      const restoredDetails=await account.locator('dd').allTextContents();
      assert.equal(restoredDetails.length,4);
      assert.deepEqual(restoredDetails.slice(0,-1),[username,'','Verwaltung von Testinhalten']);
      await account.getByRole('button',{name:'Nutzerinformationen schließen'}).click();
      await account.waitFor({state:'detached'});
      const workspaceRefresh=readPage.waitForResponse(response=>{
        const url=new URL(response.url());
        return url.pathname==='/api/v1/admin/auth/current-session' && url.searchParams.get('view')==='original-workspace-starter';
      });
      await readPage.locator('#originalWorkspaceFileHeader a:has([data-cy="logo"])').press('Enter');
      const starterSession=await workspaceRefresh;
      assert.equal(starterSession.status(),200);
      const {originalWorkspaceChoices}=await starterSession.json();
      assert.deepEqual(originalWorkspaceChoices.map(({tenantKey,workspaceKey,label,mode})=>({tenantKey,workspaceKey,label,mode})),
        [{tenantKey:'demo-tenant',workspaceKey:key,label:'Eigener Arbeitsbereich '+width,mode:'RO'}]);
      await readPage.setViewportSize({width:390,height:844});
      const starter=readPage.locator('app-original-operator-starter');
      await starter.locator('tc-test-card mat-card-header').waitFor();
      assert.deepEqual(await starter.evaluate(host=>{
        const {left,right}=host.getBoundingClientRect();
        return Array.from(host.querySelectorAll('.intro-text p, tc-test-card mat-card-header, tc-test-card button'))
          .filter(element=>{
            const box=element.getBoundingClientRect();
            return box.left<left||box.right>right;
          }).map(element=>element.textContent.trim());
      }),[],'The narrow workspace overview must show the introduction, card title and action in full.');
      await checkStarterAccountMenu(readPage,accountTrigger,account);
      console.log('native_workspace_starter_keyboard_account_state=passed');
      // At short heights the Original scrolls the overview beneath its fixed header.
      await readPage.setViewportSize({width:390,height:320});
      const card=readPage.locator('[data-cy="workspace-card-Eigener Arbeitsbereich '+width+'"] button');
      const scrollAction=readPage.getByRole('button',{name:'Unten geht es weiter'});
      await scrollAction.waitFor();
      const previousTop=(await card.boundingBox()).y;
      await scrollAction.press('Enter');
      await scrollAction.waitFor({state:'detached'});
      assert.ok((await card.boundingBox()).y<previousTop-30);
      assert.equal((await readPage.locator('#originalOperatorStarterHeader').boundingBox()).y,0);
      assert.equal(await readPage.evaluate(()=>window.scrollY),0);
      await readPage.setViewportSize({width,height:844});
      await readPage.locator('[data-cy=change-password]').press('Enter');
      const passwordDialog=readPage.getByRole('dialog',{name:'Kennwort ändern für Benutzer: '+username});
      await passwordDialog.waitFor();
      await passwordDialog.getByRole('button',{name:'Abbrechen',exact:true}).click();
      await passwordDialog.waitFor({state:'detached'});
      const nativeNumber=originalWorkspaceChoices[0].workspaceNumber;
      assert.equal(nativeNumber,readable.number);
      assert.match(nativeNumber,/^[1-9][0-9]*$/);
      await card.press('Enter');
      await readPage.locator('#originalWorkspaceFiles[aria-busy="false"]').waitFor();
      const nativeFilesPath='/admin/'+nativeNumber+'/files';
      assert.equal(new URL(readPage.url()).pathname,'/app'+nativeFilesPath);
      await readPage.goto(base+'/#'+nativeFilesPath);
      await readPage.locator('#originalWorkspaceFiles[aria-busy="false"]').waitFor();
      assert.equal(new URL(readPage.url()).pathname,'/app'+nativeFilesPath);
      assert.equal(await readPage.locator('[data-cy="upload-files"]').isDisabled(),true);
      // Reloaded numeric routes verify and publish the operator's account rights
      // before the file view opens.
      await accountTrigger.click();await account.waitFor();
      assert.deepEqual((await account.locator('dd').allTextContents()).slice(0,-1),[username,'','Verwaltung von Testinhalten']);
      await account.getByRole('button',{name:'Nutzerinformationen schließen'}).click();
      await account.waitFor({state:'detached'});
      console.log('native_workspace_files_account_restored_session=passed');
      const deniedRequests=[];
      const observeDenied=request=>{
        const path=new URL(request.url()).pathname;
        if(path.startsWith('/api/v1/tenants/') || path.startsWith('/workspace/9223372036854775808/'))deniedRequests.push(path);
      };
      readPage.on('request',observeDenied);
      await readPage.goto(base+'/app/admin/9223372036854775808/files?ui=original');
      const denied=readPage.getByRole('dialog',{name:'Daten/Objekt nicht gefunden.'});
      await waitForMaterialDialog(readPage);
      await denied.waitFor();
      await readPage.keyboard.press('Escape');
      await denied.waitFor();
      assert.equal(await readPage.locator('#originalWorkspaceFileFrame,[data-cy="upload-files"]').count(),0);
      assert.deepEqual(deniedRequests,[]);
      readPage.off('request',observeDenied);
      const details=denied.getByRole('button',{name:'Fehlerdetails'});
      assert.equal(await details.getAttribute('aria-expanded'),'false');
      await details.press('Enter');
      await denied.getByText('Dieser Arbeitsbereich ist für Sie nicht freigegeben.',{exact:true}).waitFor();
      await denied.locator('[data-cy="close"]').press('Enter');
      await readPage.locator('#originalOperatorStarterHeader').waitFor();
      await card.press('Enter');
      await readPage.locator('#originalWorkspaceFiles[aria-busy="false"]').waitFor();
      console.log('native_workspace_files_denied_dialog_returns_to_overview=passed');
    }
    await readPage.locator('[data-cy="files-checkAll-Unit"] input').check();
    assert.equal(await readPage.locator('[data-cy="delete-files"]').isDisabled(),true);
    const readRow=readPage.locator('mat-row').filter({has:readPage.locator('[data-cy="files-checkbox-NATIVE.UNIT"]')});
    const readFileButton=readRow.getByRole('button',{name:'shared.xml',exact:true});
    const path=nativeFile(readable.workspace,'Unit','shared.xml');
    const downloadReply=responseFor(readPage,'GET',path);
    const received=readPage.waitForEvent('download');await readFileButton.click();const downloaded=await received;
    const reply=await downloadReply;assert.equal(reply.status(),200);
    assert.equal(await reply.request().headerValue('AuthToken'),readable.browserToken);
    const saved=join(artifacts,key+'-readonly.bin');await downloaded.saveAs(saved);
    const expected=Buffer.concat([Buffer.from([255,254]),Buffer.from('<?xml version="1.0" encoding="UTF-16"?>'+unitSource.replace('private-unit-bytes','new-private-unit-bytes'),'utf16le')]);
    assert.deepEqual(await readFile(saved),expected);
    const deniedWrite=await readContext.request.delete(base+readable.workspace+'/files',{
      headers:{AuthToken:readable.browserToken},data:{f:['Unit/shared.xml']}});
    assert.equal(deniedWrite.status(),403);await deniedWrite.dispose();
    console.log('native_workspace_files_readonly_wire='+theme+'-'+width+':passed');
    if(theme==='Primar' && width===1280) {
      const started=Promise.withResolvers();
      const held=Promise.withResolvers();releaseDownload=held.resolve;
      let afterLogoutDownloads=0;
      readPage.on('download',()=>afterLogoutDownloads++);
      await readContext.route(base+path,routeFailures.wrap('held native file download',async route=>{
        assert.equal(await route.request().headerValue('AuthToken'),readable.browserToken);
        started.resolve();
        await held.promise;
        await route.continue();
      }));
      await readFileButton.click();
      await raceWithSmokeDeadline(started.promise,10000,()=>{throw Error('Owned held download did not start.');});
      await accountTrigger.click();
      await account.locator('#globalAdminSignOutButton.mat-tonal-button').click();
      await readPage.locator('#originalParticipantLogoutConfirmButton').click();
      await readPage.locator('#originalWorkspaceFiles').waitFor({state:'detached'});
      const rejected=responseFor(readPage,'GET',path);
      releaseDownload();const rejectedResponse=await rejected;
      assert.equal(rejectedResponse.status(),403);
      assert.equal(await rejectedResponse.text(),'Invalid admin token.');
      await readPage.waitForLoadState('domcontentloaded');assert.equal(afterLogoutDownloads,0);
      console.log('native_workspace_files_held_download_logout=passed');
    }
    if(theme==='Primar' && width===390) {
      const openTab=tab=>readPage.goto(base+'/app/admin/'+readable.number+'/'+tab,{waitUntil:'domcontentloaded'});
      const selectedTab=name=>readPage.getByRole('tab',{name,selected:true,exact:true});
      await openTab('unknown?tab=results');
      await filesReady(readPage).waitFor();
      assert.equal(await readPage.getByRole('tab',{selected:true}).count(),0,'The Original wildcard renders Files without selecting a tab');
      await openTab('results?tab=tests');
      await selectedTab('Ergebnisse/Antworten').waitFor();
      await readPage.locator('#originalWorkspaceResults[aria-busy="false"]').waitFor();
      const testsTab=readPage.getByRole('tab',{name:'Tests löschen',exact:true});
      await testsTab.press('Enter');
      await readPage.waitForURL(url=>url.pathname==='/app/admin/'+readable.number+'/tests');
      await selectedTab('Tests löschen').waitFor();
      await readPage.locator('#originalWorkspaceTests[aria-busy="false"]').waitFor();
      await checkTabRotation(readPage,'Tests löschen','Ergebnisse/Antworten');
      console.log('native_workspace_files=preceding-label-width-keeps-active-tests-tab-visible:passed');
      console.log('native_workspace_files=active-and-focused-workspace-labels-survive-resize:passed');
      await readPage.goBack();
      await selectedTab('Ergebnisse/Antworten').waitFor();
      await readPage.locator('#originalWorkspaceResults[aria-busy="false"]').waitFor();
      console.log('native_workspace_files_direct_tabs_and_history=passed');
    }
    console.log('native_workspace_files_readonly='+theme+'-'+width+':passed');
  }catch(error){throw routeFailures.failure(error);}
  finally{
    releaseDownload?.();routeFailures.beginCleanup();
    try {await routeFailures.settle();routeFailures.assertHealthy();}
    finally {await readContext.close();}
  }
 }
 const longTitleKey='native-files-long-title',longTitle='V04 Prüfmaterial mit langem Titel Nachweis 1280';
 await api('/api/v1/tenants/demo-tenant/workspaces',{workspaceKey:longTitleKey,displayName:longTitle},'POST',201);
 const longTitleWriter=await createOperator(longTitleKey,'writer-'+longTitleKey,'read_write');
 const assertTitleLayout=async (toolbar,width)=>{
   const layout=await toolbar.evaluate(async header=>{
    const logo=header.querySelector('img');
    const account=header.querySelector('[data-cy="account-button"]');
    await Promise.all([document.fonts.ready,logo.decode()]);
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    const range=document.createRange();range.selectNodeContents(header.querySelector('h1'));
    const lines=[...range.getClientRects()];
    const pointerReaches=element=>{
     const {x,y,width,height}=element.getBoundingClientRect();
     return element.contains(document.elementFromPoint(x+width/2,y+height/2));
    };
    const {right:accountRight}=account.getBoundingClientRect();
    const {left:logoLeft}=logo.getBoundingClientRect();
    return {documentWidth:document.documentElement.scrollWidth,lineCount:lines.length,
     fitsBetweenControls:lines.every(line=>line.left>=accountRight && line.right<=logoLeft),
     accountReachable:pointerReaches(account),logoReachable:pointerReaches(logo)};
   });
   const {lineCount,...reachableLayout}=layout;
   assert.ok(width===1280 ? lineCount===1 : lineCount>1, `Unexpected title line count at ${width}px: ${lineCount}`);
   assert.deepEqual(reachableLayout,{documentWidth:width,fitsBetweenControls:true,accountReachable:true,logoReachable:true});
 };
 for (const [width,height] of [[1280,900],[390,844]]) {
  const context=await browser.newContext({viewport:{width,height},locale:'de-DE'});
  try {
   const writable=await signIn(context,longTitle,longTitleWriter);
   const titlePage=writable.page;
   const toolbar=titlePage.locator('#originalWorkspaceFileHeader');
   await toolbar.getByRole('heading',{name:`Verwaltung "${longTitle}" (RW)`}).waitFor();
   await assertTitleLayout(toolbar,width);
   await titlePage.screenshot({path:join(artifacts,'long-title-'+width+'.png')});
   console.log('native_workspace_files_long_title='+width+':passed');
   if(width===390){
    const errors=[];
    titlePage.on('pageerror',error=>errors.push(String(error)));
    const initialDocument=await titlePage.evaluate(()=>performance.timeOrigin);
    await upload(titlePage,writable,[{name:'resize-control.xml',type:'application/xml',bytes:Buffer.from('<SysCheck/>')}],207);
    const closeReport=titlePage.locator('[data-cy="close-upload-report"]');
    const errorDialogs=titlePage.locator('#bugReportDialog, .original-native-login-error-dialog');
    for (const resizedWidth of [1280,390]) {
     await titlePage.setViewportSize({width:resizedWidth,height});
     await titlePage.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
     assert.deepEqual(errors,[],`Unexpected page error after resizing the workspace to ${resizedWidth}px`);
     assert.equal(await errorDialogs.count(),0,`Unexpected error dialog after resizing to ${resizedWidth}px`);
     assert.equal(await titlePage.evaluate(()=>performance.timeOrigin),initialDocument);
     assert.equal(await closeReport.isVisible(),true);
     await assertTitleLayout(toolbar,resizedWidth);
    }
    await closeReport.press('Enter');
    await closeReport.waitFor({state:'hidden'});
    assert.deepEqual(errors,[]);
    assert.equal(await errorDialogs.count(),0);
    console.log('native_workspace_files_long_title_resize_with_report=passed');
   }
  } finally {await context.close();}
 }
 // The native route's cold component must fail closed if its exact bundle is
 // unavailable. A fresh document and the genuine Starter card retry the route.
 const browserRoot=join(frontendRoot,'dist/apps/web/browser'),candidates=[];
 for(const name of await readdir(browserRoot))if(name.endsWith('.js')){
   const text=await readFile(join(browserRoot,name),'utf8');
   if(text.includes('app-original-numeric-workspace'))candidates.push(name);
 }
 assert.equal(candidates.length,1,'Expected the native numeric workspace route bundle.');
 const missingKey='native-files-missing-chunk',missingLabel='Owned missing file bundle';
 await api('/api/v1/tenants/demo-tenant/workspaces',{workspaceKey:missingKey,displayName:missingLabel},'POST',201);
 const missingOperator=await createOperator(missingKey,'writer-'+missingKey,'read_write');
 const missingContext=await browser.newContext({viewport:{width:1280,height:844},serviceWorkers:'block'});
 try {
   const blocked=Promise.withResolvers(), route=base+'/app/'+candidates[0], mutations=[];
   await missingContext.route(route,async request=>{await request.abort('failed');blocked.resolve();});
   missingContext.on('request',request=>{
     if(new URL(request.url()).pathname.startsWith('/workspace/')&&['POST','DELETE'].includes(request.method()))mutations.push(request.method());
   });
   const {page:missingPage}=await signIn(missingContext,missingLabel,missingOperator,false);
   await raceWithSmokeDeadline(blocked.promise,10000,()=>{throw Error('The native workspace bundle request did not occur.');});
   await missingPage.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
   assert.equal(await missingPage.locator('#originalWorkspaceFiles').count(),0);
   assert.equal(await missingPage.locator('[data-cy="upload-files"]').count(),0);
   assert.equal(await missingPage.locator('#createSourcePackageButton').count(),0);
   assert.deepEqual(mutations,[]);
   await missingContext.unroute(route);
   await missingPage.goto(base+'/app/operator-start',{waitUntil:'domcontentloaded'});
   await workspaceCard(missingPage,missingLabel).click();await filesReady(missingPage).waitFor();
   await missingPage.getByText('Dieser Arbeitsbereich enthält noch keine Dateien!',{exact:true}).waitFor();
   assert.deepEqual(mutations,[]);
   console.log('native_workspace_files_missing_bundle_recovery=passed');
 }finally{await missingContext.close();}
}

async function runNativeWorkspaceFiles(scopedPostgresUrl) {
 const scratch=await mkdtemp(join(tmpdir(),'owned-original-files-'));
 let server;
 try {
  const artifacts=process.env.UI_SMOKE_ARTIFACT_DIR?resolve(process.env.UI_SMOKE_ARTIFACT_DIR,'original-workspace-files'):await mkdtemp(join(tmpdir(),'original-workspace-files-results-'));
  await mkdir(artifacts,{recursive:true});console.log('owned_artifacts='+artifacts);
  const module=pathToFileURL(resolve('apps/api/dist/apps/api/src/index.js')).href;
  const ownership=new URL('./native-monitor-smoke-io.mjs',import.meta.url).href;
  const storageEnvironment=scopedPostgresUrl
   ?{FIRST_SLICE_STORE:'postgres',FIRST_SLICE_POSTGRES_URL:scopedPostgresUrl}
   :{FIRST_SLICE_STORE:'sqlite',FIRST_SLICE_SQLITE_FILE:join(scratch,'owned.sqlite')};
  server=spawn(process.execPath,['--input-type=module','-e',`
   import{createProductionApiServer}from ${JSON.stringify(module)};
   import{bindNativeSmokeServerOwner}from ${JSON.stringify(ownership)};
   const server=await createProductionApiServer();bindNativeSmokeServerOwner(server);
   server.listen(0,'127.0.0.1',()=>process.send({port:server.address().port}));
  `],{cwd:frontendRoot,stdio:['ignore','ignore','inherit','ipc'],env:{...process.env,...storageEnvironment,
   FIRST_SLICE_BOOTSTRAP_DEMO:'true',FIRST_SLICE_OPERATOR_AUTH_REQUIRED:'true',
   FIRST_SLICE_PROOF_OF_WORK_SCOPES:'',FIRST_SLICE_XML_SCHEMA_PROFILE:'original-19',FIRST_SLICE_XML_SCHEMA_DOWNLOAD:'false',
   FIRST_SLICE_XML_SCHEMA_CACHE:resolve(process.env.FIRST_SLICE_XML_SCHEMA_CACHE||'.data/original-xml-schemas')}});
  await checkNativeWorkspaceFiles(server, artifacts);
 } finally {
  try {await browser?.close();}
  finally {
   try {
    if(server){await stopNativeSmokeServer(server);console.log('owned_native_files_api_stopped=true');}
   } finally {await rm(scratch,{recursive:true,force:true});}
  }
 }
}

if(postgresUrl){
 const {withPostgresTestScope}=await import('./postgres-test-scope.mjs');
 await withPostgresTestScope(postgresUrl,runNativeWorkspaceFiles);
 console.log('native_workspace_files_postgres_scope=cleaned');
}else{
 await runNativeWorkspaceFiles();
}
