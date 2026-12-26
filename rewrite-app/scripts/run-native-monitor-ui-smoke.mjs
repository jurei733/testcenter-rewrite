import {verifyNativeFinishBusy} from './native-monitor-finish-busy-smoke.mjs';
import {openAccountLogout} from './original-account-keyboard-focus.mjs';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdir,mkdtemp,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {pathToFileURL,fileURLToPath} from 'node:url';
import {isSupervisedSmokeChild,runSupervisedSmoke,reportSmokePhase} from './supervised-smoke.mjs';
import {readNativeSmokeResponse,stopNativeSmokeServer} from './native-monitor-smoke-io.mjs';
import {DatabaseSync} from 'node:sqlite';
import {chromium} from 'playwright';
import {productionApiRoutes} from '@testcenter-rewrite-app/contracts';
import {createSqliteFirstSliceStorage} from '@testcenter-rewrite-app/sqlite-store';
import {createFirstSliceServices} from '@testcenter-rewrite-app/application';
import {prepareOriginalXmlSchemaValidator} from '../packages/application/dist/packages/application/src/original-xml-schema.js';
const artifactRoot=process.env.UI_SMOKE_ARTIFACT_DIR?resolve(process.env.UI_SMOKE_ARTIFACT_DIR):await mkdtemp(join(tmpdir(),'owned-native-monitor-ui-'));
if(!isSupervisedSmokeChild(import.meta.url)){
 process.exitCode=await runSupervisedSmoke({entry:fileURLToPath(import.meta.url),artifactDirectory:join(artifactRoot,'native-monitor-ui-supervision'),env:{...process.env,UI_SMOKE_ARTIFACT_DIR:artifactRoot},phaseTimeoutMs:60000,totalTimeoutMs:480000});
}else{
reportSmokePhase('prepare-owned-native-fixtures');
const artifacts=join(artifactRoot,'native-monitor');await mkdir(artifacts,{recursive:true});
console.log('owned_artifacts='+artifacts);
const file=join(artifacts,'store.sqlite'),storage=createSqliteFirstSliceStorage(file),validator=await prepareOriginalXmlSchemaValidator(resolve(process.env.FIRST_SLICE_XML_SCHEMA_CACHE||'.data/original-xml-schemas'),false),services=createFirstSliceServices({repository:storage.repository,originalXmlSchemaValidator:validator,xmlSchemaProfile:'original-19'});
const password='Owned native monitor browser password',monitorName='owned-ui-monitor',one='owned-ui-alpha',two='owned-ui-beta',group='OWNED.UI.GROUP',firstId='9007199254740993',secondId='9007199254740994';
const xml=(type,body)=>`<${type} xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:noNamespaceSchemaLocation="https://w3id.org/iqb/spec/${type==='Unit'?'unit-xml/17.6':type==='Booklet'?'testcenter-booklet-xml/18.0':'testcenter-testtaker-xml/18.0'}">${body}</${type}>`;
let browser,server,page;const errors=[],wire=[],markers=[],chooserDiagnostics=[];
const chooseMonitor=async target=>{
 const diagnostic={path:new URL(target.url()).pathname,samples:[]};chooserDiagnostics.push(diagnostic);
 let pending=false,finished=false;
 const timer=setInterval(()=>{if(pending||finished||diagnostic.samples.length>=800)return;pending=true;
  void target.evaluate(()=>{
   const button=document.querySelector('tc-test-card[data-cy^="gm-card-"] button');
   const box=element=>{const b=element?.getBoundingClientRect();return b?{x:b.x,y:b.y,width:b.width,height:b.height}:null;};
   const parents=[];for(let node=button?.parentElement;node&&parents.length<6;node=node.parentElement)parents.push({tag:node.tagName,classes:node.className,box:box(node),scrollTop:node.scrollTop});
   const css=button?getComputedStyle(button):null;
   return{time:performance.now(),online:navigator.onLine,scroll:[scrollX,scrollY],button:box(button),hovered:button?.matches(':hover'),transform:css?.transform,transition:css?.transition,
    parents,animations:document.getAnimations().map(a=>({name:a.animationName,state:a.playState,currentTime:typeof a.currentTime==='number'?a.currentTime:null})),offlineBanner:document.body.innerText.startsWith('Offline mode')};
  }).then(sample=>diagnostic.samples.push(sample),error=>diagnostic.samples.push({error:String(error)})).finally(()=>{pending=false;});
 },50);
 try{await target.locator('tc-test-card[data-cy^="gm-card-"]').first().getByRole('button',{name:'Gruppen-Monitor Starten',exact:true}).click();}
 finally{finished=true;clearInterval(timer);}
};
 const openLogoutFromStarter=async()=>{
  assert.equal(await page.locator('[data-cy=account-button]').count(),0);
  const refreshed=page.waitForResponse(r=>new URL(r.url()).pathname==='/session'&&r.request().method()==='GET');void refreshed.catch(()=>{});
  await page.getByRole('link',{name:'Gehe zur Startseite',exact:true}).click();
  const response=await refreshed;assert.equal(response.status(),200);await response.finished();
  await page.locator('tc-test-card[data-cy^="gm-card-"]').first().waitFor();
  assert.equal(await page.locator('[data-cy=header] h1').innerText(),'Übersicht');
  await openAccountLogout(page);
 };
 const check=name=>{markers.push(name);console.log('native_monitor_ui='+name+':passed');reportSmokePhase(name);};
try{
 const tenant=await services.platform.createTenant({tenantKey:'owned-ui',displayName:'Owned UI'}),workspace=await services.platform.createWorkspace({tenantKey:tenant.tenantKey,workspaceKey:'owned',displayName:'Owned UI'}),scope={tenantKey:tenant.tenantKey,workspaceKey:workspace.workspaceKey};
 const upload=(fileName,sourceDocument,mediaType='application/xml')=>services.contentIntake.uploadWorkspaceFile({...scope,fileName,sourceDocument,mediaType});
 await upload('player.html','<html><script type="application/ld+json">'+JSON.stringify({$schema:'https://raw.githubusercontent.com/verona-interfaces/metadata/master/verona-module-metadata.json',id:'owned-ui-player',version:'1.2.3',specVersion:'6.0',metadataVersion:'2.0',type:'player',name:[{lang:'de',value:'Owned Player'}]})+'</script><main>Owned</main></html>','text/html');
 await upload('unit.xml',xml('Unit','<Metadata><Id>OWNED.UI.UNIT</Id><Label>Owned Unit</Label></Metadata><Definition player="owned-ui-player@1.2.3">Owned</Definition>'));
 await upload('booklet.xml',xml('Booklet','<Metadata><Id>OWNED.UI.BOOK</Id><Label>Owned Monitor Booklet</Label></Metadata><States><State id="route" label="Owned Route"><Option id="a" label="Alpha"/><Option id="b" label="Beta"/></State></States><Units><Testlet id="B1" label="Owned Block"><Restrictions><TimeMax minutes="10"/></Restrictions><Unit id="OWNED.UI.UNIT" label="Owned Unit"/></Testlet></Units>'));
 const presetBooklet='OWNED.UI.BOOK#route:b';
 const earlyCases=['snapshot','material','recovery'].map(mode=>({mode,group:'OWNED.UI.EARLY.'+mode.toUpperCase(),monitor:'owned-ui-early-'+mode+'-monitor',names:[0,1,2].map(n=>'owned-ui-early-'+mode+'-'+n),tests:[]}));
 const earlyRoster=earlyCases.map(item=>`<Group id="${item.group}" label="Owned early ${item.mode}"><Login name="${item.monitor}" pw="${password}" mode="monitor-group"/>`+item.names.map(name=>`<Login name="${name}" pw="${password}" mode="run-hot-return"><Booklet>OWNED.UI.BOOK</Booklet></Login>`).join('')+'</Group>').join('');
 const initialRoster=xml('Testtakers','<Metadata/><CustomTexts><CustomText key="gm_message_command_sent_n_sessions">Owned feedback: %s / %s</CustomText><CustomText key="gm_control_pause">Owned Pause</CustomText></CustomTexts><Profiles><GroupMonitor><Profile id="full" label="Vollständig" view="full" groupColumn="show"/><Profile id="small" label="Kurz" view="small"/></GroupMonitor></Profiles>'+earlyRoster+`<Group id="${group}" label="Owned Monitor Group"><Login name="${monitorName}" pw="${password}" mode="monitor-group"><Profile id="full"/><Profile id="small"/></Login>`+[one,two].map(name=>`<Login name="${name}" pw="${password}" mode="run-hot-return"><Booklet>${name===one?presetBooklet:'OWNED.UI.BOOK'}</Booklet></Login>`).join('')+'</Group>');
 await services.workspaceAdminRead.importParticipantRoster({...scope,rosterText:initialRoster});
 const people=[];
 for(const name of[one,two]){
  const access=await services.originalSession.login({name,password}),person=(await services.originalAuthentication.read({token:access.token})).participantSession,id=await services.originalTest.create({token:access.token,bookletName:name===one?presetBooklet:'OWNED.UI.BOOK'});
  await services.originalTest.read({token:access.token,testNumber:id});await services.originalTest.patchState({token:access.token,testNumber:id,patch:[{key:'CURRENT_UNIT_ID',content:'OWNED.UI.UNIT',timeStamp:100},{key:'CONTROLLER',content:'RUNNING',timeStamp:101},{key:'CONNECTION',content:'POLLING',timeStamp:102}]});
  await services.originalUnit.patchState({token:access.token,testNumber:id,unitName:'OWNED.UI.UNIT',body:{newState:[{key:'PRESENTATION_PROGRESS',content:'some',timeStamp:103}]}});people.push({token:access.token,person,id});
 }

 for(const item of earlyCases)for(const [index,name]of item.names.entries()){
  const access=await services.originalSession.login({name,password}),id=await services.originalTest.create({token:access.token,bookletName:'OWNED.UI.BOOK'});
  if(index<2||item.mode==='recovery'){await services.originalTest.read({token:access.token,testNumber:id});await services.originalTest.patchState({token:access.token,testNumber:id,patch:[{key:'CONTROLLER',content:'RUNNING',timeStamp:100},{key:'CONNECTION',content:'POLLING',timeStamp:101}]});}
  item.tests.push({id,token:access.token});
 }
 // A second real workspace deliberately uses the same physical Booklet ID.
 const peerName='owned-ui-peer-monitor',peerPerson='owned-ui-peer-person',peerGroup='OWNED.UI.PEER';
 const peerWorkspace=await services.platform.createWorkspace({tenantKey:tenant.tenantKey,workspaceKey:'peer',displayName:'Owned peer'}),peerScope={tenantKey:tenant.tenantKey,workspaceKey:peerWorkspace.workspaceKey};
 const peerUpload=(fileName,sourceDocument,mediaType='application/xml')=>services.contentIntake.uploadWorkspaceFile({...peerScope,fileName,sourceDocument,mediaType});
 await peerUpload('player.html','<html><script type="application/ld+json">'+JSON.stringify({$schema:'https://raw.githubusercontent.com/verona-interfaces/metadata/master/verona-module-metadata.json',id:'owned-ui-player',version:'1.2.3',specVersion:'6.0',metadataVersion:'2.0',type:'player',name:[{lang:'de',value:'Owned Peer Player'}]})+'</script><main>Owned peer</main></html>','text/html');
 await peerUpload('unit.xml',xml('Unit','<Metadata><Id>OWNED.UI.UNIT</Id><Label>Owned Peer Unit</Label></Metadata><Definition player="owned-ui-player@1.2.3">Owned peer</Definition>'));
 await peerUpload('booklet.xml',xml('Booklet','<Metadata><Id>OWNED.UI.BOOK</Id><Label>Owned Peer Booklet</Label></Metadata><Units><Unit id="OWNED.UI.UNIT" label="Owned Peer Unit"/></Units>'));
 const peerRoster=(withPerson=true,mode='monitor-group')=>xml('Testtakers','<Metadata/>'+`<Group id="${peerGroup}" label="Owned Peer Group"><Login name="${peerName}" pw="${password}" mode="${mode}"/>`+(withPerson?`<Login name="${peerPerson}" pw="${password}" mode="run-hot-return"><Booklet>OWNED.UI.BOOK</Booklet></Login>`:'')+'</Group>');
 await services.workspaceAdminRead.importParticipantRoster({...peerScope,rosterText:peerRoster()});
 const peerAccess=await services.originalSession.login({name:peerPerson,password}),peerTestId=await services.originalTest.create({token:peerAccess.token,bookletName:'OWNED.UI.BOOK'});await services.originalTest.read({token:peerAccess.token,testNumber:peerTestId});
 await storage.shutdown();
 // Rewrite-only precision fixture: actual SQL identities, no Source database edits.
 const sql=new DatabaseSync(file);sql.prepare('UPDATE original_test_numbers SET test_number=? WHERE test_number=?').run(firstId,people[0].id);sql.prepare('UPDATE original_test_numbers SET test_number=? WHERE test_number=?').run(secondId,people[1].id);sql.prepare('UPDATE original_test_number_counter SET last_number=? WHERE singleton=1').run(secondId);sql.close();
 const serverModule=pathToFileURL(resolve('apps/api/dist/apps/api/src/index.js')).href;
 const ownerModule=pathToFileURL(resolve('scripts/native-monitor-smoke-io.mjs')).href;
 server=spawn(process.execPath,['--input-type=module','-e',`import {createProductionApiServer} from ${JSON.stringify(serverModule)};import {bindNativeSmokeServerOwner} from ${JSON.stringify(ownerModule)};const server=await createProductionApiServer();bindNativeSmokeServerOwner(server);server.listen(0,'127.0.0.1',()=>process.send({port:server.address().port}));`],{cwd:process.cwd(),stdio:['ignore','ignore','inherit','ipc'],env:{...process.env,FIRST_SLICE_STORE:'sqlite',FIRST_SLICE_SQLITE_FILE:file,FIRST_SLICE_BOOTSTRAP_DEMO:'false',FIRST_SLICE_OPERATOR_AUTH_REQUIRED:'true',FIRST_SLICE_XML_SCHEMA_PROFILE:'original-19',REQUIRE_LOGIN_PASSWORD:'false',FIRST_SLICE_PROOF_OF_WORK_SCOPES:'participant,second_code',FIRST_SLICE_PROOF_OF_WORK_SECRET:'owned-monitor-browser-challenge-secret-not-production',FIRST_SLICE_PROOF_OF_WORK_PREVIOUS_SECRET:'',FIRST_SLICE_PROOF_OF_WORK_MAX_NUMBER:'128'}});
 const port=await new Promise((done,reject)=>{const timeout=setTimeout(()=>reject(Error('Owned server readiness timeout')),20000);server.once('message',m=>{clearTimeout(timeout);done(m.port);});server.once('exit',()=>{clearTimeout(timeout);reject(Error('Owned server exited'));});});const base='http://127.0.0.1:'+port;
 const native=async(method,path,token,body)=>{const r=await readNativeSmokeResponse(base+path,{method,headers:{AuthToken:token,...(body===undefined?{}:{'Content-Type':'application/json'})},...(body===undefined?{}:{body:JSON.stringify(body)})});assert.ok(r.ok,method+' '+path+': '+r.status);return r.text?JSON.parse(r.text):null;};
 // The pinned Original LoginComponent sets this public title on entry (lines 85/91).
 // Revocation must retire the private group title and restore the real login title.
 const publicTitle='Anmelden';
 const channel=process.env.UI_SMOKE_BROWSER_CHANNEL||(process.env.CI==='true'?undefined:'chrome');browser=await chromium.launch({...(channel?{channel}:{}),headless:process.env.CI==='true'&&process.env.UI_SMOKE_HEADFUL!=='true'});const context=await browser.newContext({viewport:{width:1280,height:850},serviceWorkers:'block'});page=await context.newPage();await page.bringToFront();
 page.on('pageerror',error=>errors.push(String(error)));page.on('console',m=>{if(m.type()==='error'&&/NG\d{4}|TypeError|ReferenceError|SyntaxError|Error retrieving icon/.test(m.text()))errors.push(m.text());});
 page.on('request',r=>{const url=new URL(r.url());if(/^\/(?:session|monitor|booklet|test)(?:\/|$)/.test(url.pathname)){assert.equal(r.headers()['authorization'],undefined);wire.push({method:r.method(),path:url.pathname,body:r.postData(),hasNativeToken:!!r.headers()['authtoken']});}});
 // Owned fault injection: keep one real snapshot in flight past a poll tick,
 // then fail one material response. Successful retries still read the real API.
 let slowSnapshot=false,materialFailure=false,bookletRequests=0,firstSnapshot,slowMaterial;
 await page.route('**/monitor/group/*/test-sessions',async route=>{
  if(!slowSnapshot){slowSnapshot=true;firstSnapshot=route.request();await new Promise(done=>setTimeout(done,6000));}
  await route.continue();
 });
 await page.route('**/booklet/OWNED.UI.BOOK',async route=>{
  bookletRequests++;if(!materialFailure){materialFailure=true;await route.fulfill({status:503,contentType:'text/plain',body:'Owned transient material failure'});}else{if(bookletRequests===2){slowMaterial=route.request();await new Promise(done=>setTimeout(done,6000));}await route.continue();}
 });
 await page.goto(base+'/app/group-monitor/'+encodeURIComponent(group)+'?ui=original',{waitUntil:'networkidle'});await page.locator('input[name=name]').fill(monitorName);await page.locator('[data-cy=login-user]').click();await page.locator('input[name=password]').waitFor();await page.locator('input[name=password]').fill(password);await page.locator('[data-cy=login-user]').click();
 await page.locator('tc-test-card[data-cy^="gm-card-"]').first().waitFor();assert.equal(await page.locator('tc-test-card[data-cy^="gm-card-"]').count(),2);assert.ok(wire.some(r=>r.path==='/session/challenge'));assert.ok(wire.some(r=>r.path==='/session'&&r.method==='PUT'));check('real-native-protected-login-and-profile-choice');
 assert.equal(await page.locator('tc-test-session').count(),0);assert.ok(!wire.some(r=>r.path.endsWith('/test-sessions')));check('profiled-login-on-bare-group-requires-claim-choice');
 const logo=page.locator('[data-cy=header] [data-cy=logo]');
 await logo.hover();
 const logoTooltip=page.locator('.mat-mdc-tooltip').filter({hasText:'Zur Startseite'});
 await logoTooltip.waitFor();
 await page.mouse.move(0,0);
 await logoTooltip.waitFor({state:'hidden'});
 check('native-monitor-chooser-logo-shows-and-retires-source-tooltip');
 const beforeInvalidProfile=wire.length;
 await page.goto(base+'/app/group-monitor/'+encodeURIComponent(group)+'/not-owned?ui=original',{waitUntil:'networkidle'});await page.locator('tc-test-card[data-cy^="gm-card-"]').first().waitFor();assert.equal(await page.locator('tc-test-card[data-cy^="gm-card-"]').count(),2);assert.equal(await page.locator('tc-test-session').count(),0);assert.ok(!wire.slice(beforeInvalidProfile).some(r=>r.path.startsWith('/monitor/profile/')||r.path.endsWith('/test-sessions')));check('restored-unclaimed-profile-shows-chooser-without-monitor-reads');
 await page.goto(base+'/app/group-monitor/'+encodeURIComponent(group)+'?ui=original',{waitUntil:'networkidle'});await page.locator('tc-test-card[data-cy^="gm-card-"]').first().waitFor();assert.equal(await page.locator('tc-test-card[data-cy^="gm-card-"]').count(),2);assert.equal(await page.locator('tc-test-session').count(),0);check('restored-bare-profiled-group-cannot-skip-chooser');
 await page.locator('tc-test-card[data-cy^="gm-card-"]').filter({hasText:'Vollständig'}).getByRole('button',{name:'Gruppen-Monitor Starten',exact:true}).click();await page.locator('tc-test-session').first().waitFor();assert.equal(await page.locator('tc-test-session').count(),2);assert.equal(firstSnapshot.failure(),null);check('slow-native-snapshot-survives-poll-interval');await page.getByText('Owned Monitor Booklet',{exact:true}).first().waitFor();assert.ok(materialFailure&&bookletRequests>=2);check('transient-private-booklet-failure-recovers-without-relogin');assert.equal(slowMaterial.failure(),null);assert.equal(bookletRequests,2);check('slow-private-booklet-enrichment-survives-new-snapshot');assert.deepEqual(await page.locator('tc-test-session').evaluateAll(rows=>rows.map(r=>r.getAttribute('data-test-id')).sort()),[firstId,secondId]);assert.ok((await page.locator('tc-test-session').first().innerText()).includes('Owned Monitor Booklet'));assert.ok(wire.some(r=>r.path==='/monitor/profile/full'));assert.ok(wire.some(r=>r.path==='/booklet/OWNED.UI.BOOK'));check('literal-int64-snapshots-real-booklet-and-profile-rendering');
 const presetRows=await native('GET','/monitor/group/'+encodeURIComponent(group)+'/test-sessions',await page.evaluate(()=>localStorage.getItem('testcenter-native-monitor-session')));assert.ok(presetRows.some(row=>row.bookletName===presetBooklet));assert.ok(!wire.some(r=>r.path.startsWith('/booklet/')&&r.path.includes('%23')));assert.equal(await page.locator('tc-test-session[data-test-id="'+firstId+'"] [data-cy=gm-testlet-select]').count()>0,true);check('preset-test-name-retained-with-physical-material-cache-and-block-controls');
 await writeFile(join(artifacts,'before-pause-controls.json'),JSON.stringify(await page.evaluate(()=>({buttons:[...document.querySelectorAll('button.control')].map(e=>({text:e.textContent,disabled:e.disabled})),switches:[...document.querySelectorAll('[role=switch]')].map(e=>({checked:e.getAttribute('aria-checked'),disabled:e.getAttribute('aria-disabled')})),checkboxes:[...document.querySelectorAll('input[type=checkbox]')].map(e=>({checked:e.checked,disabled:e.disabled})),text:document.body.innerText})),null,2));
 const beforePause=wire.length,pause=page.waitForResponse(r=>new URL(r.url()).pathname==='/monitor/command'&&r.request().method()==='PUT');void pause.catch(()=>{});await page.locator('[data-cy=GM_pause_button]').click();assert.equal((await pause).status(),201);const command=wire.slice(beforePause).find(r=>r.path==='/monitor/command');assert.ok(command.body.includes('"testIds":['+firstId+','+secondId+']'));assert.equal(command.hasNativeToken,true);
 for(let i=0;i<2;i++){const commands=await native('GET','/test/'+[firstId,secondId][i]+'/commands',people[i].token);assert.equal(commands.at(-1).keyword,'pause');}
 check('native-pause-delivery-preserves-both-int64-recipients');
 await page.getByText('Owned feedback: Owned Pause / 2',{exact:true}).waitFor();check('configured-native-command-feedback-uses-live-key-and-replacements');
 await native('PATCH','/test/'+firstId+'/state',people[0].token,[{key:'CONTROLLER',content:'PAUSED',timeStamp:200}]);await page.locator('tc-test-session.paused').first().waitFor({timeout:15000});check('actual-owner-native-state-write-reaches-polled-monitor');
 const pausedIcon=page.locator('tc-test-session[data-test-id="'+firstId+'"] .super-state mat-icon');
 const activeBeforeTooltip=await page.evaluateHandle(()=>document.activeElement);
 await pausedIcon.hover();
 const pausedTooltip=page.locator('.cdk-overlay-container .mat-mdc-tooltip-surface').filter({hasText:/^Test pausiert$/u});
 await pausedTooltip.waitFor();
 const tooltipStyle=await pausedTooltip.evaluate(surface=>{
  const {backgroundColor,color,fontSize,lineHeight}=getComputedStyle(surface);
  return {backgroundColor,color,fontSize,lineHeight};
 });
 assert.deepEqual(tooltipStyle,{backgroundColor:'rgb(46, 49, 50)',color:'rgb(239, 241, 242)',fontSize:'12px',lineHeight:'16px'});
 assert.equal(await activeBeforeTooltip.evaluate(element=>document.activeElement===element),true);
 await activeBeforeTooltip.dispose();
 assert.deepEqual(await page.locator('tc-test-session').evaluateAll(rows=>rows.map(row=>row.getAttribute('data-test-id')).sort()),[firstId,secondId]);
 await page.mouse.move(0,0);
 await pausedTooltip.waitFor({state:'hidden'});
 check('native-monitor-status-tooltip-uses-readable-material-surface');
 const resumed=page.waitForResponse(r=>new URL(r.url()).pathname==='/monitor/command'&&r.request().method()==='PUT');await page.locator('[data-cy=GM_forward_button]').click();assert.equal((await resumed).status(),201);assert.equal((await native('GET','/test/'+firstId+'/commands',people[0].token)).at(-1).keyword,'resume');check('native-resume-delivery');
 await native('PATCH','/test/'+firstId+'/lock',people[0].token,{timeStamp:250,message:'Owned browser lock'});await page.locator('tc-test-session.locked').first().waitFor({timeout:15000});const unlocked=page.waitForResponse(r=>new URL(r.url()).pathname.endsWith('/tests/unlock'));await page.locator('[data-cy=GM_lock_button]').click();assert.equal((await unlocked).status(),200);await page.locator('tc-test-session.locked').waitFor({state:'detached',timeout:15000});check('native-selected-unlock-without-canonical-session');
 const quick=page.getByRole('searchbox');await quick.fill('alpha');await page.waitForFunction(()=>document.querySelectorAll('tc-test-session').length===1);assert.equal(await page.locator('tc-test-session').getAttribute('data-test-id'),firstId);await quick.fill('');await page.waitForFunction(()=>document.querySelectorAll('tc-test-session').length===2);check('original-quick-filter-preserves-numeric-identity');
 const settings=page.locator('[data-cy=GM_setting_button]');
 const sessionRows=[firstId,secondId].map(id=>page.locator('tc-test-session[data-test-id="'+id+'"]'));
 // A scaling menu can move the requested item between pointer down and
 // release. Observe the actual buttons during opening and at each press.
 const hitAreas=await page.evaluateHandle(()=>{
  const owner=new AbortController();
  const samples=[];
  const observe=event=>{
   const panel=event.target.closest('.original-native-monitor-menu .mat-mdc-menu-panel');
   if(!panel)return;
   const button=event.type==='pointerdown'?event.target.closest('button[data-cy]'):panel.querySelector('button[data-cy]');
   if(!button)return;
   const rect=button.getBoundingClientRect();
   samples.push({event:event.type,name:button.dataset.cy,width:rect.width,height:rect.height,
    layoutWidth:button.offsetWidth,layoutHeight:button.offsetHeight});
  };
  for(const type of ['animationstart','pointerdown'])document.addEventListener(type,observe,{capture:true,signal:owner.signal});
  return ()=>{owner.abort();return samples;};
 });
 const chooseSetting=async (submenu,item)=>{
  await settings.click();
  await page.locator('[data-cy=GM_'+submenu+'_button]').click();
  await page.locator('[data-cy=GM_'+item+']').click();
  await page.locator('[data-cy=GM_'+submenu+'_button]').waitFor({state:'detached'});
 };
 for(const [option,view] of [['short','small'],['medium','medium'],['full','full']]){
  await chooseSetting('activity','display_option_'+option);
  for(const row of sessionRows){
   await row.locator('.units.'+view).waitFor();
   assert.equal(await row.locator('.units').count(),1);
  }
 }
 check('activity-menu-switches-both-real-rows-between-small-medium-and-full');
 for(const row of sessionRows)assert.equal(await row.locator('td.group').innerText(),'Owned Monitor Group');
 await chooseSetting('columns','column_group_button');
 for(const row of sessionRows)await row.locator('td.group').waitFor({state:'detached'});
 await chooseSetting('columns','column_group_button');
 for(const row of sessionRows)assert.equal(await row.locator('td.group').innerText(),'Owned Monitor Group');
 check('columns-menu-hides-and-restores-the-profile-group-on-both-real-rows');
 const samples=await hitAreas.evaluate(finish=>finish());
 await hitAreas.dispose();
 assert.deepEqual(samples.filter(item=>item.event==='pointerdown').map(item=>item.name),[
  'GM_activity_button','GM_display_option_short','GM_activity_button','GM_display_option_medium',
  'GM_activity_button','GM_display_option_full','GM_columns_button','GM_column_group_button',
  'GM_columns_button','GM_column_group_button'
 ]);
 for(const item of samples){
  assert.ok(item.width>0&&item.height>0&&Math.abs(item.width-item.layoutWidth)<1&&
   Math.abs(item.height-item.layoutHeight)<1,'Monitor menu hit area changed: '+JSON.stringify(item));
 }
 check('menu-hit-areas-stay-at-layout-size-through-opening-and-pointer-down');
 const addFilter=page.locator('[data-cy=GM_add_filter_button]');
 const openFilters=async()=>{if(!await page.locator('[data-cy=GM_filter_button]').isVisible())await settings.click();await page.locator('[data-cy=GM_filter_button]').hover();await addFilter.waitFor();};
 let filterDialog=page.getByRole('dialog');
 const settingsFocused=()=>page.waitForFunction(()=>document.activeElement?.getAttribute('data-cy')==='GM_setting_button');
 const openNewFilterByKeyboard=async()=>{
  await openFilters();
  await addFilter.focus();
  await page.keyboard.press('Enter');
  await filterDialog.waitFor();
  await page.waitForFunction(()=>document.activeElement?.getAttribute('data-cy')==='GM_filtersetting_field');
 };
 await openNewFilterByKeyboard();
 await page.keyboard.press('Escape');
 await filterDialog.waitFor({state:'detached'});
 await settingsFocused();
 await openNewFilterByKeyboard();
 await page.keyboard.press('Tab');
 await page.keyboard.press('Tab');
 await page.keyboard.press('Tab');
 const cancelFilter=filterDialog.getByRole('button',{name:'Abbrechen',exact:true});
 assert.equal(await cancelFilter.evaluate(node=>document.activeElement===node),true);
 await page.keyboard.press('Enter');
 await filterDialog.waitFor({state:'detached'});
 await settingsFocused();
 assert.equal(await page.locator('tc-test-session').count(),2);
 check('filter-dialog-escape-and-keyboard-cancel-return-to-settings');
 const selectLoginFilterValue = async loginName => {
  await filterDialog.locator('[data-cy=comment-diag-value]').fill(loginName);
  await page.getByRole('option', {name: loginName, exact: true}).click();
  await page.getByRole('listbox').waitFor({state: 'hidden'});
 };
 await openFilters();await addFilter.click();await selectLoginFilterValue(one);await filterDialog.locator('[data-cy=comment-diag-submit]').click();await page.locator('mat-dialog-container').waitFor({state:'detached'});await settingsFocused();await page.waitForFunction(()=>document.querySelectorAll('tc-test-session').length===1);assert.equal(await page.locator('tc-test-session').getAttribute('data-test-id'),secondId);check('real-scoped-filter-dialog-adds-and-applies-custom-filter');
 const filterRow=text=>page.locator('.filter-menu-row').filter({has:page.getByRole('menuitemcheckbox').filter({hasText:text})});
 const focusFilterByKeyboard=async text=>{
  const settings=page.locator('[data-cy=GM_setting_button]'),filterButton=page.locator('[data-cy=GM_filter_button]');
  if(await settings.getAttribute('aria-expanded')==='true'){
   await settings.press('Enter');
   await filterButton.waitFor({state:'hidden'});
  }
  await settings.press('Enter');
  await page.waitForFunction(()=>document.activeElement?.getAttribute('data-cy')==='GM_filter_button');
  await page.keyboard.press('ArrowRight');
  await page.waitForFunction(()=>!!document.activeElement?.closest('[role=menu]')?.querySelector('[data-cy=GM_add_filter_button]'));
  const toggle=filterRow(text).getByRole('menuitemcheckbox');
  const submenu=page.getByRole('menu').filter({has:toggle});
  const optionCount=await submenu.locator('[role=menuitem],[role=menuitemcheckbox]').count();
  const focused=()=>toggle.evaluate(element=>element===document.activeElement);
  for(let index=0;index<optionCount&&!await focused();index++)await page.keyboard.press('ArrowDown');
  assert.equal(await focused(),true);
  return toggle;
 };
 await openFilters();await filterRow(one).getByRole('menuitem',{name:/^Filter „.+“ bearbeiten$/}).click();filterDialog=page.getByRole('dialog');await selectLoginFilterValue(two);await filterDialog.getByRole('button',{name:'Abbrechen',exact:true}).click();await page.locator('mat-dialog-container').waitFor({state:'detached'});
 const toggle=await focusFilterByKeyboard(one),edit=filterRow(one).getByRole('menuitem',{name:/^Filter „.+“ bearbeiten$/});
 assert.equal(await toggle.getAttribute('aria-checked'),'true');
 await page.keyboard.press('ArrowDown');assert.equal(await edit.evaluate(element=>element===document.activeElement),true);
 await page.keyboard.press('Enter');filterDialog=page.getByRole('dialog');assert.equal(await filterDialog.locator('[data-cy=comment-diag-value]').inputValue(),one);assert.equal(await page.locator('tc-test-session').getAttribute('data-test-id'),secondId);check('filter-edit-cancel-preserves-original-definition');
 await selectLoginFilterValue(two);await filterDialog.locator('[data-cy=comment-diag-submit]').click();await page.locator('mat-dialog-container').waitFor({state:'detached'});await page.waitForFunction(id=>document.querySelectorAll('tc-test-session').length===1&&document.querySelector('tc-test-session').getAttribute('data-test-id')===id,firstId);check('real-scoped-filter-dialog-edits-and-reapplies-custom-filter');
 await focusFilterByKeyboard(two);await page.keyboard.press('Enter');await page.waitForFunction(()=>document.querySelectorAll('tc-test-session').length===2);
 await page.locator('[data-cy=GM_filter_button]').waitFor({state:'detached'});
 await openNewFilterByKeyboard();
 await page.getByRole('menu').first().waitFor({state:'detached'});
 await settings.evaluate(node=>{
  window.retiredFilterFocusCount=0;
  node.addEventListener('focus',()=>{window.retiredFilterFocusCount++;});
 });
 await page.goBack();
 await page.locator('tc-test-card[data-cy^="gm-card-"]').first().waitFor();
 await filterDialog.waitFor({state:'detached'});
 assert.equal(await page.evaluate(()=>window.retiredFilterFocusCount),0);
 await settings.waitFor({state:'detached'});
 check('leaving-the-monitor-with-a-filter-dialog-open-does-not-refocus-the-old-settings');
 // Release the failed profile only after the initial zoneless view has painted.
 // No subsequent user event or successful poll may supply the missing update.
 let failProfile;const failedProfileGate=new Promise(done=>{failProfile=done;});
 const failedProfile=async route=>{await failedProfileGate;await route.fulfill({status:503,contentType:'text/plain',body:'Owned profile unavailable'});};
 await page.route('**/monitor/profile/small',failedProfile);
 try{
  await page.goto(base+'/app/group-monitor/'+encodeURIComponent(group)+'/small?ui=original',{waitUntil:'domcontentloaded'});
  await page.locator('tc-group-monitor').waitFor();
  await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
  failProfile();
  await page.getByText('Das Monitorprofil konnte nicht geladen werden.',{exact:true}).waitFor({timeout:5000});
  assert.equal(await page.locator('tc-test-session').count(),0);
  check('asynchronous-profile-failure-renders-without-user-event-or-poll');
 }finally{failProfile();await page.unroute('**/monitor/profile/small',failedProfile);}
 const beforeSmall=wire.length;await page.goto(base+'/app/group-monitor/'+encodeURIComponent(group)+'/small?ui=original',{waitUntil:'domcontentloaded'});await page.locator('tc-test-session').first().waitFor();assert.equal(await page.locator('tc-test-session').count(),2);assert.ok(wire.slice(beforeSmall).some(r=>r.path==='/monitor/profile/small'));await page.goto(base+'/app/group-monitor/'+encodeURIComponent(group)+'/full?ui=original',{waitUntil:'domcontentloaded'});await page.locator('tc-test-session').first().waitFor();assert.equal(await page.locator('tc-test-session').count(),2);check('both-claimed-profiles-open-through-restored-direct-routes');
 await page.evaluate(()=>document.fonts.ready);await page.screenshot({path:join(artifacts,'native-monitor-desktop.png'),fullPage:false});await page.reload({waitUntil:'domcontentloaded'});await page.locator('tc-test-session').first().waitFor();assert.equal(await page.locator('tc-test-session').count(),2);check('native-bearer-restores-on-reload');
 const monitorToolbar=page.locator('[data-cy=header]');
 const fullHeading=await monitorToolbar.locator('h1').innerText();
 assert.ok(fullHeading.includes('Owned Monitor Group'));
 const desktopViewport=page.viewportSize();
 await page.setViewportSize({width:390,height:desktopViewport.height});
 const namedHeading=monitorToolbar.getByRole('heading',{name:fullHeading,exact:true});
 await monitorToolbar.locator('.center h1[aria-label]').waitFor();
 assert.equal(await namedHeading.innerText(),'Owned Monitor Group');
 assert.ok(await namedHeading.evaluate(node=>{
  const logo=node.closest('mat-toolbar').querySelector('[data-cy=logo]');
  const image=logo.getBoundingClientRect(),range=document.createRange();
  range.selectNodeContents(node);
  const hit=document.elementFromPoint((image.left+image.right)/2,(image.top+image.bottom)/2);
  return [...range.getClientRects()].every(line=>line.left>=0&&line.right<=image.left)&&logo.closest('a').contains(hit);
 }));
 await page.setViewportSize(desktopViewport);
 await monitorToolbar.locator('.center h1:not([aria-label])').waitFor();
 assert.equal(await namedHeading.innerText(),fullHeading);
 check('native-monitor-long-heading-wraps-without-covering-logo-and-restores-on-resize');
 // Exercise the real time confirmation and native Goto producer.
 await page.evaluate(()=>{window.__ownedTimerEvents=[];for(const type of ['input','change','focus','blur','click'])document.addEventListener(type,event=>{const element=event.target;if(element?.id!=='setTimer'&&!element?.closest?.('time-restriction-dialog'))return;const input=document.querySelector('#setTimer');window.__ownedTimerEvents.push({type,trusted:event.isTrusted,target:element.tagName,value:input?.value,classes:input?.className,at:performance.now()});if(window.__ownedTimerEvents.length>200)window.__ownedTimerEvents.shift();},true);});
 for(const [index,id] of [firstId,secondId].entries()){
  await native('PATCH','/test/'+id+'/state',people[index].token,[{key:'TESTLETS_TIMELEFT',content:JSON.stringify({B1:0}),timeStamp:260}]);
 }
 for(const id of [firstId,secondId]){
  await page.locator('tc-test-session[data-test-id="'+id+'"] mat-icon[data-mat-icon-name=timer_off] svg').first().waitFor({timeout:15000});
 }
 await page.locator('tc-test-session[data-test-id="'+firstId+'"] [data-cy=gm-testlet-select]').first().click();
 const beforeGoto=wire.length;await page.locator('[data-cy=GM_jump_button]').click();await page.locator('#setTimer').waitFor();await page.getByRole('dialog').getByRole('button',{name:'Abbrechen',exact:true}).click();await page.locator('mat-dialog-container').waitFor({state:'detached'});assert.ok(!wire.slice(beforeGoto).some(r=>r.method==='PUT'&&r.path==='/monitor/command'));check('native-goto-time-confirmation-cancel-sends-no-command');
 const wentTo=page.waitForResponse(r=>new URL(r.url()).pathname==='/monitor/command'&&r.request().method()==='PUT');void wentTo.catch(()=>{});await page.locator('[data-cy=GM_jump_button]').click();await page.locator('#setTimer').fill('5');assert.equal(await page.locator('#setTimer').inputValue(),'5');await page.getByRole('dialog').getByRole('button',{name:'OK',exact:true}).click();assert.equal((await wentTo).status(),201);
 for(let i=0;i<2;i++){const command=(await native('GET','/test/'+[firstId,secondId][i]+'/commands',people[i].token)).at(-1);assert.equal(command.keyword,'goto');assert.equal(command.arguments[1],'OWNED.UI.UNIT');assert.ok(command.arguments[2].includes('new remaining time 5'));}check('native-goto-confirmation-sends-original-int64-targets');
 // An obsolete saved value is valid native history, not a UI crash.
 await page.locator('[data-cy=GM_setting_button]').click();await page.locator('[data-cy=GM_columns_button]').click();await page.locator('[data-cy=GM_columns_state_button-0]').click();
 await native('PATCH','/test/'+firstId+'/state',people[0].token,[{key:'BOOKLET_STATES',content:JSON.stringify({route:'obsolete'}),timeStamp:261}]);
 await page.waitForFunction(id=>document.querySelector('tc-test-session[data-test-id="'+id+'"] .booklet-states')?.textContent.trim()==='',firstId);
 assert.equal((await page.locator('tc-test-session[data-test-id="'+secondId+'"] .booklet-states').innerText()).trim(),'Alpha');await page.getByText('Owned Route',{exact:true}).click();await page.waitForFunction(id=>document.querySelector('tc-test-session')?.getAttribute('data-test-id')===id,secondId);check('obsolete-booklet-state-renders-and-sorts-with-live-defaults');
 const beforeCancel=wire.length;await page.locator('[data-cy=GM_end_button]').click();await page.locator('[data-cy=dialog-cancel]').click();assert.ok(!wire.slice(beforeCancel).some(r=>r.path.endsWith('/tests/lock')));check('native-finish-cancel-has-no-side-effects');
 await verifyNativeFinishBusy({page,base,wire,directory:join(artifactRoot,'native-monitor')});check('finish-shield-and-single-flight-appear-without-poll-and-retire-safely');
 // Materialize a real unopened Test, leaving lastOpenedAt null. Its pending
 // row must remain eligible for first entry after the group Finish.
 const pendingName='owned-ui-pending';let pendingAccess,pendingId;
 const pendingStore=createSqliteFirstSliceStorage(file);
 try{
  const current=createFirstSliceServices({repository:pendingStore.repository,originalXmlSchemaValidator:validator,xmlSchemaProfile:'original-19'});
  await current.workspaceAdminRead.importParticipantRoster({...scope,rosterText:initialRoster.replace('</Group></Testtakers>',`<Login name="${pendingName}" pw="${password}" mode="run-hot-return"><Booklet>OWNED.UI.BOOK</Booklet></Login></Group></Testtakers>`)});
  pendingAccess=await current.originalSession.login({name:pendingName,password});pendingId=await current.originalTest.create({token:pendingAccess.token,bookletName:'OWNED.UI.BOOK'});
 }finally{await pendingStore.shutdown();}
 assert.ok(BigInt(pendingId)>0n);await page.locator('tc-test-session.pending').waitFor({timeout:15000});assert.equal(await page.locator('tc-test-session').count(),3);assert.equal(await page.locator('tc-test-session.pending').getAttribute('data-test-id'),pendingId);
 const lockedAll=page.waitForResponse(r=>new URL(r.url()).pathname.endsWith('/tests/lock'));
 const terminatedAll=page.waitForResponse(r=>new URL(r.url()).pathname==='/monitor/command'&&r.request().method()==='PUT');
 await page.locator('[data-cy=GM_end_button]').click();await page.locator('[data-cy=dialog-confirm]').click();assert.equal((await lockedAll).status(),200);assert.equal((await terminatedAll).status(),201);
 const finishBody=wire.filter(r=>r.path==='/monitor/command'&&r.method==='PUT').at(-1).body;
 assert.ok(finishBody.includes(firstId)&&finishBody.includes(secondId));
 assert.ok(!finishBody.includes(pendingId));
 const lockBody=wire.filter(r=>r.path.endsWith('/tests/lock')).at(-1).body;
 assert.ok(lockBody.includes(firstId)&&lockBody.includes(secondId));
 assert.ok(!lockBody.includes(pendingId));
 const monitorToken=await page.evaluate(()=>localStorage.getItem('testcenter-native-monitor-session'));
 const finalSnapshot=await native('GET','/monitor/group/'+encodeURIComponent(group)+'/test-sessions',monitorToken);
 assert.equal(finalSnapshot.length,3);
 const unopened=finalSnapshot.find(row=>row.personLabel===pendingName);
 assert.equal(unopened?.testState.status,'pending');
 assert.ok(finalSnapshot.filter(row=>row!==unopened).every(row=>row.testState.status==='locked'));
 assert.deepEqual(await native('GET','/test/'+pendingId+'/commands',pendingAccess.token),[]);
 assert.equal((await native('GET','/test/'+pendingId,pendingAccess.token)).firstStart,true);
 check('finish-leaves-real-positive-id-pending-test-available-for-first-entry');
 for(let i=0;i<2;i++){const command=(await native('GET','/test/'+[firstId,secondId][i]+'/commands',people[i].token)).at(-1);assert.equal(command.keyword,'terminate');assert.deepEqual(command.arguments,['lock']);}
 await page.waitForURL(url=>url.pathname==='/app/group-monitor');await page.locator('tc-test-card[data-cy^="gm-card-"]').first().waitFor();assert.equal(await page.locator('tc-test-card[data-cy^="gm-card-"]').count(),2);assert.ok(await page.evaluate(()=>localStorage.getItem('testcenter-native-monitor-session')));check('native-finish-locks-original-targets-and-returns-to-native-chooser');
 await page.locator('tc-test-card[data-cy^="gm-card-"]').filter({hasText:'Vollständig'}).getByRole('button',{name:'Gruppen-Monitor Starten',exact:true}).click();await page.locator('tc-test-session').first().waitFor();assert.equal(await page.locator('tc-test-session').count(),3);
 // Remove the owned extra login after verifying its first entry.
 const removePending=createSqliteFirstSliceStorage(file);try{const current=createFirstSliceServices({repository:removePending.repository,originalXmlSchemaValidator:validator,xmlSchemaProfile:'original-19'});await current.workspaceAdminRead.importParticipantRoster({...scope,rosterText:initialRoster.replace('</Testtakers>',`<Group id="OWNED.UI.RETIRED" label="Retired"><Login name="${pendingName}" pw="${password}" mode="run-hot-return"><Booklet>OWNED.UI.BOOK</Booklet></Login></Group></Testtakers>`)} );}finally{await removePending.shutdown();}await page.waitForFunction(()=>document.querySelectorAll('tc-test-session').length===2);

 await openLogoutFromStarter();await page.locator('[data-cy=dialog-cancel]').click();await page.locator('mat-dialog-container').waitFor({state:'detached'});await page.locator('tc-test-card[data-cy^="gm-card-"]').filter({hasText:'Vollständig'}).getByRole('button',{name:'Gruppen-Monitor Starten',exact:true}).click();await page.locator('tc-test-session').first().waitFor();assert.equal(await page.locator('tc-test-session').count(),2);await openLogoutFromStarter();const loggedOut=page.waitForResponse(r=>new URL(r.url()).pathname==='/session'&&r.request().method()==='DELETE');void loggedOut.catch(()=>{});await page.locator('[data-cy=dialog-confirm]').click();assert.equal((await loggedOut).status(),205);await page.locator('input[name=name]').waitFor();assert.equal(await page.locator('tc-test-session').count(),0);check('real-native-logout-stay-confirm-and-view-cleanup');
 await page.locator('input[name=name]').fill(peerName);await page.locator('[data-cy=login-user]').click();await page.locator('input[name=password]').waitFor();await page.locator('input[name=password]').fill(password);const peerRequests=wire.length;await page.locator('[data-cy=login-user]').click();await chooseMonitor(page);await page.locator('tc-test-session').first().waitFor();assert.equal(await page.locator('tc-test-session').count(),1);assert.ok((await page.locator('tc-test-session').innerText()).includes('Owned Peer Booklet'));assert.ok(!(await page.locator('tc-test-session').innerText()).includes('Owned Monitor Booklet'));assert.ok(wire.slice(peerRequests).some(r=>r.path==='/booklet/OWNED.UI.BOOK'));assert.equal(await page.locator('tc-test-session').getAttribute('data-test-id'),peerTestId);check('same-browser-workspace-switch-does-not-reuse-private-booklet-or-selection');
 const reimport=async roster=>{const changed=createSqliteFirstSliceStorage(file);try{const current=createFirstSliceServices({repository:changed.repository,originalXmlSchemaValidator:validator,xmlSchemaProfile:'original-19'});await current.workspaceAdminRead.importParticipantRoster({...peerScope,rosterText:roster});}finally{await changed.shutdown();}};
 // A live protected poll must retire the actual finish overlay as well as its command subscription.
 const beforeRetiredFinish=wire.length;
 await page.getByRole('button',{name:'Testung beenden',exact:true}).click();
 const finishConfirmation=page.getByRole('button',{name:'Ja, ich möchte die Testdurchführung beenden',exact:true});
 await finishConfirmation.waitFor();
 await reimport(peerRoster(true,'run-hot-return'));
 await finishConfirmation.waitFor({state:'detached',timeout:15000});
 const rejectedDialog=page.getByRole('dialog').filter({has:page.getByRole('heading',{name:/Bitte für diese Aktion erst anmelden!|Sitzung nicht mehr gültig\./})});
 await rejectedDialog.waitFor();
 assert.equal(await page.locator('tc-test-session').count(),0);
 assert.equal(await page.evaluate(()=>localStorage.getItem('testcenter-native-monitor-session')),null);
 assert.equal(await page.locator('[data-cy=header] h1').innerText(),publicTitle);
 assert.ok(!wire.slice(beforeRetiredFinish).some(r=>r.method==='PUT'&&r.path==='/monitor/command'));
 check('revoked-access-closes-finish-overlay-without-a-stale-command');
 await reimport(peerRoster(true));
 await rejectedDialog.getByRole('button',{name:'Schließen und neu laden',exact:true}).click();
 await page.waitForURL(url=>url.pathname==='/app/native-start');
 await page.locator('input[name=name]').fill(peerName);await page.locator('[data-cy=login-user]').click();await page.locator('input[name=password]').waitFor();await page.locator('input[name=password]').fill(password);await page.locator('[data-cy=login-user]').click();await chooseMonitor(page);await page.locator('tc-test-session').first().waitFor();assert.equal(await page.locator('tc-test-session').count(),1);check('native-monitor-regrant-relogin-recovers-through-public-reload');
 assert.ok((await page.locator('[data-cy=header] h1').innerText()).includes('Owned Peer Group'));check('private-header-retires-on-access-loss-and-rebinds-after-regrant');
 // The following revocation check owns a dedicated monitor grant. Public
 // sign-in can retain an independently valid participant grant after removal.
 await openLogoutFromStarter();
 await page.locator('[data-cy=dialog-confirm]').click();
 await page.locator('input[name=name]').waitFor();
 await page.goto(base+'/app/group-monitor?ui=original',{waitUntil:'domcontentloaded'});
 await page.locator('input[name=name]').fill(peerName);
 await page.locator('[data-cy=login-user]').click();
 await page.locator('input[name=password]').fill(password);
 await page.locator('[data-cy=login-user]').click();
 await chooseMonitor(page);
 await page.locator('tc-test-session').first().waitFor();
 assert.equal(await page.evaluate(()=>localStorage.getItem('testcenter-native-monitor-session-purpose')),null);
 // Standalone roster imports merge existing entries. Explicitly move this real
 // participant to another group, then prove the native API snapshot is empty.
 const movedRoster=peerRoster(false).replace('</Testtakers>',`<Group id="OWNED.UI.MOVED" label="Owned moved"><Login name="${peerPerson}" pw="${password}" mode="run-hot-return"><Booklet>OWNED.UI.BOOK</Booklet></Login></Group></Testtakers>`);
 await reimport(movedRoster);
 assert.equal(await page.evaluate(async group=>{const r=await fetch('/monitor/group/'+encodeURIComponent(group)+'/test-sessions',{headers:{AuthToken:localStorage.getItem('testcenter-native-monitor-session')},cache:'no-store',signal:AbortSignal.timeout(20000)});if(!r.ok)throw Error('Native snapshot returned '+r.status);return (await r.json()).length;},peerGroup),0);
 await page.locator('tc-test-session').waitFor({state:'detached',timeout:15000});check('real-empty-native-snapshot-clears-previous-rows');
 await openLogoutFromStarter();await page.locator('[data-cy=dialog-confirm]').waitFor();const beforeRevokedDialog=wire.length;
 await reimport(peerRoster(false,'run-hot-return'));await page.locator('input[name=name]').waitFor({timeout:15000});assert.equal(await page.locator('tc-test-session').count(),0);assert.equal(await page.evaluate(()=>localStorage.getItem('testcenter-native-monitor-session')),null);assert.equal(await page.locator('[data-cy=header] h1').innerText(),publicTitle);check('current-native-role-revocation-clears-monitor-and-local-bearer');
 await page.locator('[data-cy=dialog-confirm]').waitFor({state:'detached'});assert.ok(!wire.slice(beforeRevokedDialog).some(r=>r.method==='DELETE'&&r.path==='/session'));check('revoked-access-retires-open-logout-confirmation-without-deleting-a-session');

 // Separate real groups exercise completion before the first rendered rows.
 // Keep either the first poll or its private material pending. A failed fresh
 // read must leave every owner queue untouched; a retry claims every started Test.
 for(const item of earlyCases.filter(item=>item.mode!=='recovery')){
  const earlyContext=await browser.newContext({viewport:{width:1280,height:850},serviceWorkers:'block'}),earlyPage=await earlyContext.newPage(),requests=[];
  let phase='initial',first=true,closing=false,releaseHeld,heldStarted;const held=new Promise(done=>{releaseHeld=done;}),started=new Promise(done=>{heldStarted=done;});
  earlyPage.on('pageerror',error=>errors.push(String(error)));earlyPage.on('console',m=>{if(m.type()==='error'&&/NG\d{4}|TypeError|ReferenceError|SyntaxError|Error retrieving icon/.test(m.text()))errors.push(m.text());});
  earlyPage.on('request',r=>{const path=new URL(r.url()).pathname;if(path.startsWith('/monitor/')){assert.equal(r.headers()['authorization'],undefined);requests.push({method:r.method(),path,body:r.postData()});}});
  await earlyPage.route('**/monitor/group/*/test-sessions',async route=>{
   if(first){first=false;if(item.mode==='snapshot'){heldStarted();await held;if(closing)return;}await route.continue();return;}
   if(phase==='failure'){await route.fulfill({status:503,contentType:'text/plain',body:'Owned fresh snapshot failure'});return;}
   await route.continue();
  });
  if(item.mode==='material')await earlyPage.route('**/booklet/OWNED.UI.BOOK',async route=>{heldStarted();await held;if(!closing)await route.continue();});
  try{
   await earlyPage.goto(base+'/app/group-monitor?ui=original',{waitUntil:'domcontentloaded'});await earlyPage.locator('input[name=name]').fill(item.monitor);await earlyPage.locator('[data-cy=login-user]').click();await earlyPage.locator('input[name=password]').waitFor();await earlyPage.locator('input[name=password]').fill(password);await earlyPage.locator('[data-cy=login-user]').click();await chooseMonitor(earlyPage);
   await earlyPage.locator('[data-cy=GM_end_button]').waitFor();await started;assert.equal(await earlyPage.locator('tc-test-session').count(),0);
   phase='failure';await earlyPage.locator('[data-cy=GM_end_button]').click();await earlyPage.locator('[data-cy=dialog-confirm]').click();await earlyPage.getByText('Die Testdurchführung konnte nicht beendet werden.',{exact:true}).waitFor();assert.ok(!requests.some(r=>r.method==='POST'||r.method==='PUT'));assert.ok(new URL(earlyPage.url()).pathname.includes(item.group));
   for(const owner of item.tests)assert.deepEqual(await native('GET','/test/'+owner.id+'/commands',owner.token),[]);check('finish-'+item.mode+'-loading-read-failure-sends-no-command');
   phase='success';const beforeRetry=requests.length,locked=earlyPage.waitForResponse(r=>new URL(r.url()).pathname.endsWith('/tests/lock')),terminated=earlyPage.waitForResponse(r=>new URL(r.url()).pathname==='/monitor/command'&&r.request().method()==='PUT');void locked.catch(()=>{});void terminated.catch(()=>{});
   await earlyPage.locator('[data-cy=GM_end_button]').click();await earlyPage.locator('[data-cy=dialog-confirm]').click();assert.equal((await locked).status(),200);assert.ok(requests.slice(beforeRetry).some(r=>r.method==='GET'&&r.path.endsWith('/test-sessions')));releaseHeld();assert.equal((await terminated).status(),201);await earlyPage.waitForURL(url=>url.pathname==='/app/group-monitor');
   const startedTests=item.tests.slice(0,2),unopenedTest=item.tests[2];
   const lockBody=JSON.parse(requests.find(r=>r.path.endsWith('/tests/lock')).body);
   assert.deepEqual(lockBody.testIds.map(String).sort(),startedTests.map(owner=>owner.id).sort());
   const token=await earlyPage.evaluate(()=>localStorage.getItem('testcenter-native-monitor-session'));
   const snapshot=await native('GET','/monitor/group/'+encodeURIComponent(item.group)+'/test-sessions',token);
   assert.equal(snapshot.length,3);
   const pendingRow=snapshot.find(row=>row.personLabel===item.names[2]);
   assert.equal(pendingRow?.testState.status,'pending');
   assert.ok(snapshot.filter(row=>row!==pendingRow).every(row=>row.testState.status==='locked'));
   for(const owner of startedTests){
    const command=(await native('GET','/test/'+owner.id+'/commands',owner.token)).at(-1);
    assert.equal(command.keyword,'terminate');
    assert.deepEqual(command.arguments,['lock']);
   }
   assert.deepEqual(await native('GET','/test/'+unopenedTest.id+'/commands',unopenedTest.token),[]);
   assert.equal((await native('GET','/test/'+unopenedTest.id,unopenedTest.token)).firstStart,true);
   check('finish-'+item.mode+'-loading-locks-complete-fresh-native-targets');
  }finally{closing=true;releaseHeld();await earlyContext.close();}
 }

 // A committed lock followed by a failed terminate must remain recoverable.
 // The third owner was already locked and must never enter the retry targets.
 const recovery=earlyCases.find(item=>item.mode==='recovery');
 await native('PATCH','/test/'+recovery.tests[2].id+'/lock',recovery.tests[2].token,{timeStamp:150,message:'Owned unrelated existing lock'});
 const recoveryContext=await browser.newContext({viewport:{width:1280,height:850},serviceWorkers:'block'}),recoveryPage=await recoveryContext.newPage();
 recoveryPage.on('pageerror',error=>errors.push(String(error)));
 let failTermination=true;
 await recoveryPage.route('**/monitor/command',async route=>{
  if(failTermination&&JSON.parse(route.request().postData()).keyword==='terminate'){failTermination=false;await route.fulfill({status:503,contentType:'text/plain',body:'Owned terminate failure after committed lock'});}
  else await route.continue();
 });
 try{
  await recoveryPage.goto(base+'/app/group-monitor?ui=original',{waitUntil:'domcontentloaded'});await recoveryPage.locator('input[name=name]').fill(recovery.monitor);await recoveryPage.locator('[data-cy=login-user]').click();await recoveryPage.locator('input[name=password]').waitFor();await recoveryPage.locator('input[name=password]').fill(password);await recoveryPage.locator('[data-cy=login-user]').click();await chooseMonitor(recoveryPage);
  await recoveryPage.waitForFunction(()=>document.querySelectorAll('tc-test-session').length===3);
  await recoveryPage.locator('[data-cy=GM_end_button]').click();await recoveryPage.locator('[data-cy=dialog-confirm]').click();await recoveryPage.getByText('Die Testdurchführung konnte nicht beendet werden.',{exact:true}).waitFor();
  const token=await recoveryPage.evaluate(()=>localStorage.getItem('testcenter-native-monitor-session')),snapshot=await native('GET','/monitor/group/'+encodeURIComponent(recovery.group)+'/test-sessions',token);
  assert.equal(snapshot.length,3);assert.ok(snapshot.every(row=>row.testState.status==='locked'));assert.ok(new URL(recoveryPage.url()).pathname.includes(recovery.group));
  for(const owner of recovery.tests)assert.deepEqual(await native('GET','/test/'+owner.id+'/commands',owner.token),[]);check('failed-finish-terminate-preserves-committed-locks-without-false-completion');
  await recoveryPage.reload({waitUntil:'domcontentloaded'});await recoveryPage.waitForFunction(()=>document.querySelectorAll('tc-test-session').length===3);for(const owner of recovery.tests)assert.deepEqual(await native('GET','/test/'+owner.id+'/commands',owner.token),[]);check('unfinished-finish-survives-reload-without-automatic-command');
  await recoveryPage.locator('[data-cy=GM_end_button]').click();await recoveryPage.locator('[data-cy=dialog-confirm]').click();await recoveryPage.waitForURL(url=>url.pathname==='/app/group-monitor');
  for(const owner of recovery.tests.slice(0,2)){const commands=await native('GET','/test/'+owner.id+'/commands',owner.token);assert.equal(commands.length,1);assert.equal(commands[0].keyword,'terminate');assert.deepEqual(commands[0].arguments,['lock']);}
  assert.deepEqual(await native('GET','/test/'+recovery.tests[2].id+'/commands',recovery.tests[2].token),[]);check('finish-retry-terminates-only-original-owned-targets-after-lock');
 }finally{await recoveryContext.close();}
 assert.deepEqual(errors,[]);await writeFile(join(artifacts,'result.json'),JSON.stringify({success:true,browser:browser.version(),markers,chooserDiagnostics,nativeRequests:wire.map(({body,...r})=>r),timerEvents:await page.evaluate(()=>window.__ownedTimerEvents??[]),nativeGotoArguments:wire.filter(r=>r.path==='/monitor/command'&&r.method==='PUT').map(r=>JSON.parse(r.body)).filter(body=>body.keyword==='goto').map(body=>body.arguments),privateCredentialBodiesOmitted:true,sourceVisualParityClaimed:false},null,2));console.log('native_monitor_ui_success=true');
}catch(error){if(page){await page.screenshot({path:join(artifacts,'failure.png'),fullPage:false}).catch(()=>{});await writeFile(join(artifacts,'failure.json'),JSON.stringify({error:String(error),browserErrors:errors,markers,chooserDiagnostics,timerEvents:await page.evaluate(()=>window.__ownedTimerEvents??[]),nativeGotoArguments:wire.filter(r=>r.path==='/monitor/command'&&r.method==='PUT').map(r=>JSON.parse(r.body)).filter(body=>body.keyword==='goto').map(body=>body.arguments),requests:wire.map(({body,...r})=>r)},null,2));}throw error;}finally{try{await browser?.close();}finally{if(server)await stopNativeSmokeServer(server);}}

}
