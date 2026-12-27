import {prepareNativeGeoGebraFixture,runNativeGeoGebraSmoke} from './native-geogebra-smoke.mjs';
import {runNativeStarsClosedRunsSmoke} from './native-stars-closure-smoke.mjs';
import {runNativeLargeStateSmoke} from './native-large-state-smoke.mjs';
import {runNativeStarsCapacitySmoke} from './native-stars-capacity-smoke.mjs';
import {runNativeParticipantReviewSmoke} from './native-participant-review-smoke.mjs';
import {runNativeBackgroundLockedSmoke} from './native-background-locked-smoke.mjs';
import {runNativeStartupRecoverySmoke} from './native-startup-recovery-smoke.mjs';
import {prepareNativeStarsFixture,runNativeStarsRecoverySmoke} from './native-stars-recovery-smoke.mjs';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {spawn} from 'node:child_process';
import {mkdtemp,readFile,writeFile,mkdir,readdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {pathToFileURL,fileURLToPath} from 'node:url';
import {reportSmokePhase} from './supervised-smoke.mjs';
import {randomBytes,randomUUID,createHash} from 'node:crypto';
const app=fileURLToPath(new URL('..',import.meta.url));
export async function runNativeParticipantSmoke(artifactRoot,{backgroundOnly=false,starsOnly=false,capacityOnly=false,largeStateOnly=false,starsClosureOnly=false,geoGebraOnly=false,rootZipOnly=false,workerRestartOnly=false}={}){
const geometryOnly=geoGebraOnly||rootZipOnly||workerRestartOnly;
reportSmokePhase('prepare-owned-native-participant-fixtures');
const out=join(artifactRoot,'native-monitor','native-participant');await mkdir(out,{recursive:true});
const require=createRequire(join(app,'package.json')),{chromium}=require('playwright');
const collect=async path=>{const files=[];for(const entry of await readdir(join(app,path),{withFileTypes:true})){const next=path+'/'+entry.name;if(entry.isDirectory())files.push(...await collect(next));else files.push(next);}return files;};
const sourceFiles=await collect('apps/web/src');
const hashSources=async()=>Object.fromEntries(await Promise.all(sourceFiles.map(async path=>[path,createHash('sha256').update(await readFile(join(app,path))).digest('hex')])));
const sourceHashes=await hashSources();
const qualificationFiles=['scripts/smoke-native-participant.mjs','scripts/native-participant-review-smoke.mjs','scripts/native-background-locked-smoke.mjs','scripts/native-startup-recovery-smoke.mjs','scripts/native-participant-server.mjs','apps/api/src/index.ts','apps/api/dist/apps/api/src/index.js'];
qualificationFiles.push('scripts/native-journal-mirror-observation.mjs');
qualificationFiles.push('scripts/native-background-indexeddb.test.mjs','scripts/run-native-participant-smoke.mjs','scripts/run-native-background-locked-smoke.mjs','package.json','package-lock.json','angular.json');
for(const [name,files]of [['application',['index','original-group-deletion','original-test-files','original-workspace-report-wire','original-report-collation','original-report-collation-data','original-review-record','original-review-collections','original-review','original-review-report','original-test','original-test-log','original-native-delivery']],['memory-store',['index']],['file-store',['index']],['sqlite-store',['index','original-native-unit','original-native-review','original-test-log']],['postgres-store',['index','original-native-unit','original-native-review','original-test-log']]]){
 for(const file of files)qualificationFiles.push(`packages/${name}/src/${file}.ts`,`packages/${name}/dist/packages/${name}/src/${file}.js`);
}
qualificationFiles.push('apps/api/src/original-review-http.ts','apps/api/dist/apps/api/src/original-review-http.js');
for(const name of ['original-unit','original-unit-record','original-unit-collections','original-unit-delivery'])qualificationFiles.push(`packages/application/src/${name}.ts`,`packages/application/dist/packages/application/src/${name}.js`);
qualificationFiles.push('apps/api/src/original-test-http.ts','apps/api/dist/apps/api/src/original-test-http.js');
qualificationFiles.push('scripts/native-stars-closure-smoke.mjs','scripts/run-native-stars-closure-smoke.mjs');
qualificationFiles.push('scripts/native-geogebra-smoke.mjs','scripts/run-native-geogebra-smoke.mjs','scripts/original-resource-package.test.mjs');
qualificationFiles.push('scripts/native-worker-restart-smoke.mjs','scripts/run-native-worker-restart-smoke.mjs');
qualificationFiles.push('scripts/native-resource-upload-smoke.mjs','scripts/native-workspace-zip-browser.mjs');
qualificationFiles.push('scripts/run-native-workspace-zip-smoke.mjs','scripts/native-workspace-zip-smoke.mjs','scripts/workspace-zip-fixture.mjs','scripts/original-workspace-archive.test.mjs','packages/application/src/original-workspace-archive.ts','packages/application/dist/packages/application/src/original-workspace-archive.js');
qualificationFiles.push(...await collect('test-fixtures/original-testcenter/source-workspace-results/native-workspace-zip-http'));
qualificationFiles.push(...await collect('test-fixtures/original-testcenter/source-workspace-results/native-workspace-zip-reports-http'));
qualificationFiles.push('apps/api/src/original-resource-delivery.ts','apps/api/dist/apps/api/src/original-resource-delivery.js');
qualificationFiles.push('scripts/original-resource-delivery.test.mjs');
for(const name of ['original-resource-package','original-test-files','original-test-files.test','workspace-file-catalog','workspace-file-catalog.test'])qualificationFiles.push(`packages/application/src/${name}.ts`,`packages/application/dist/packages/application/src/${name}.js`);
qualificationFiles.push('scripts/native-large-state-smoke.mjs','scripts/run-native-large-state-smoke.mjs','scripts/original-native-large-state-checks.mjs','scripts/original-native-unit-capacity-checks.mjs');
qualificationFiles.push('scripts/finite-animation-ready.mjs','scripts/native-stars-capacity-smoke.mjs','scripts/run-native-stars-capacity-smoke.mjs');
qualificationFiles.push('scripts/native-unit-restore.test.mjs','scripts/native-unit-journal.test.mjs','scripts/native-background-runtime.test.mjs','scripts/native-participant-lifecycle.test.mjs','scripts/original-unit-delivery-checks.mjs','scripts/original-test-creation.test.mjs');
for(const file of ['original-native-write-state','original-result-state','original-test-state','original-test-lock','participant-run-mutation','original-command','original-command-queue'])qualificationFiles.push(`packages/application/src/${file}.ts`,`packages/application/dist/packages/application/src/${file}.js`);
for(const name of ['sqlite-store','postgres-store'])qualificationFiles.push(`packages/${name}/src/original-command-queue.ts`,`packages/${name}/dist/packages/${name}/src/original-command-queue.js`);
qualificationFiles.push('packages/domain/src/index.ts','packages/domain/dist/packages/domain/src/index.js');

const hashQualification=async()=>Object.fromEntries(await Promise.all([...new Set(qualificationFiles)].map(async path=>[path,createHash('sha256').update(await readFile(join(app,path))).digest('hex')])));
// Bind the served frontend bundles and all current backend source/JavaScript,
// including dependencies outside the original targeted qualification list.
qualificationFiles.push(...await collect('dist/apps/web'),...await collect('apps/api/src'));
qualificationFiles.push(...(await collect('apps/api/dist/apps/api/src')).filter(path=>path.endsWith('.js')));
for(const name of ['domain','contracts','application','memory-store','file-store','sqlite-store','postgres-store']){
 qualificationFiles.push(...await collect(`packages/${name}/src`));
 qualificationFiles.push(...(await collect(`packages/${name}/dist/packages/${name}/src`)).filter(path=>path.endsWith('.js')));
}
const loginThemeFixture='test-fixtures/original-testcenter/source-workspace-results/native-login-theme-http/';
qualificationFiles.push(loginThemeFixture+'manifest.json',loginThemeFixture+'observations.json');
const loginThemeManifest=JSON.parse(await readFile(join(app,loginThemeFixture,'manifest.json')));
assert.equal(createHash('sha256').update(await readFile(join(app,loginThemeFixture,'observations.json'))).digest('hex'),loginThemeManifest.files['observations.json']);
const sourceLoginTheme=JSON.parse(await readFile(join(app,loginThemeFixture,'observations.json')));
assert.equal(sourceLoginTheme.actualSourceFrontend,true);assert.equal(sourceLoginTheme.actualSourceBackend,true);
const sourceCodeHeader=sourceLoginTheme.ui.find(row=>row.initial?.headerTitle==='Anmelden'&&row.restored?.headerTitle===null);assert.ok(sourceCodeHeader);
let qualificationHashes=await hashQualification();
const mod=async name=>import(pathToFileURL(require.resolve(name)).href);
const {createFirstSliceServices}=await mod('@testcenter-rewrite-app/application');
const {createSqliteFirstSliceStorage}=await mod('@testcenter-rewrite-app/sqlite-store');
const {prepareOriginalXmlSchemaValidator}=await import(pathToFileURL(join(app,'packages/application/dist/packages/application/src/original-xml-schema.js')));
const {stopNativeSmokeServer}=await import(pathToFileURL(join(app,'scripts/native-monitor-smoke-io.mjs')));
const scratch=await mkdtemp(join(tmpdir(),'owned-native-auth-start-')),file=join(scratch,'owned.sqlite');
const storage=createSqliteFirstSliceStorage(file),validator=await prepareOriginalXmlSchemaValidator(resolve(process.env.FIRST_SLICE_XML_SCHEMA_CACHE||join(app,'.data/original-xml-schemas')),false);
const services=createFirstSliceServices({repository:storage.repository,originalXmlSchemaValidator:validator,xmlSchemaProfile:'original-19'});
const xml=(type,body)=>`<${type} xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:noNamespaceSchemaLocation="https://w3id.org/iqb/spec/${type==='Unit'?'unit-xml/17.6':type==='Booklet'?'testcenter-booklet-xml/18.0':'testcenter-testtaker-xml/18.0'}">${body}</${type}>`;
const tenant=await services.platform.createTenant({tenantKey:'owned-auth',displayName:'Owned auth'}),workspace=await services.platform.createWorkspace({tenantKey:tenant.tenantKey,workspaceKey:'owned',displayName:'Owned auth'}),scope={tenantKey:tenant.tenantKey,workspaceKey:workspace.workspaceKey};
const upload=(fileName,sourceDocument,mediaType='application/xml')=>services.contentIntake.uploadWorkspaceFile({...scope,fileName,sourceDocument,mediaType});
const playerDownloadName = 'verona-player-export.txt';
const playerDownloadContent = 'Verona player export';
await upload('player.html',`<!doctype html><html><script type="application/ld+json">{"$schema":"https://raw.githubusercontent.com/verona-interfaces/metadata/master/verona-module-metadata.json","id":"owned-player","version":"1.2.3","specVersion":"6.0","metadataVersion":"2.0","type":"player","name":[{"lang":"de","value":"Owned Player"}]}</script><body>
<label>Owned answer<input id="answer" aria-label="Owned answer" disabled></label>
<label>Shared key<input id="shared-key" aria-label="Shared key"></label><label>Shared value<input id="shared-value" aria-label="Shared value"></label><button id="share" disabled>Share parameter</button><output id="shared-start"></output>
<button id="resource" disabled>Load owned resources</button><output id="resource-result"></output><div id="widget"></div>
<button id="download" type="button" disabled>Download owned export</button>
<button id="popup" type="button" disabled>Open owned help window</button>
<script>
let sessionId, config;
const input = document.querySelector('#answer');
const downloadButton = document.querySelector('#download');
const popupButton = document.querySelector('#popup');
addEventListener('message', event => {
  const command = event.data;
  if (command?.type !== 'vopStartCommand') return;
  sessionId = command.sessionId;
  config = command.playerConfig;
  input.value = command.unitState?.dataParts?.owned || '';
  input.disabled = false;
  document.querySelector('#share').disabled = false;
  document.querySelector('#resource').disabled = false;
  downloadButton.disabled = false;
  popupButton.disabled = false;
  document.querySelector('#shared-start').textContent = JSON.stringify(config?.sharedParameters || []);
  document.body.dataset.started = 'true';
});
input.addEventListener('input',()=>parent.postMessage({type:'vopStateChangedNotification',sessionId,unitState:{dataParts:{owned:input.value},presentationProgress:'complete',responseProgress:'some'}},'*'));
document.querySelector('#share').addEventListener('click',()=>parent.postMessage({type:'vopStateChangedNotification',sessionId,playerState:{validPages:[{id:'owned',label:'Owned'}],currentPage:'owned',sharedParameters:[{key:document.querySelector('#shared-key').value,value:document.querySelector('#shared-value').value}]}},'*'));
document.querySelector('#resource').addEventListener('click',async()=>{try{const response=await fetch(config.directDownloadUrl+'/owned-data.bin',{credentials:'omit'});if(!response.ok)throw Error('Resource status');document.querySelector('#resource-result').textContent=String([...new Uint8Array(await response.arrayBuffer())]);const frame=document.createElement('iframe');frame.title='Owned nested widget';frame.src=config.directDownloadUrl+'/owned-widget.html';document.querySelector('#widget').replaceChildren(frame);}catch{document.querySelector('#resource-result').textContent='Resource fetch failed';}});
downloadButton.addEventListener('click', event => {
  if (!event.isTrusted) return;
  const file = new File([${JSON.stringify(playerDownloadContent)}], ${JSON.stringify(playerDownloadName)}, {type: 'text/plain'});
  const url = URL.createObjectURL(file);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = file.name;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
});
popupButton.addEventListener('click', event => {
  if (event.isTrusted) window.open('about:blank', 'verona-player-help');
});
parent.postMessage({type:'vopReadyNotification',metadata:{specVersion:'6.0'}},'*');
</script></body></html>`,'text/html');
const resourceBytes=Buffer.from([0,255,254,128,47,0,195,40]);
await upload('owned-data.bin','data:application/octet-stream;base64,'+resourceBytes.toString('base64'),'application/octet-stream');
await upload('owned-widget.html','<!doctype html><html><body><p>Owned nested resource Ω</p></body></html>','text/html');
await upload('unit.xml',xml('Unit','<Metadata><Id>OWNED.UNIT</Id><Label>Owned Unit</Label></Metadata><Definition player="owned-player@1.2.3">Owned</Definition>'));
await upload('booklet.xml',xml('Booklet','<Metadata><Id>OWNED.BROWSER</Id><Label>Owned Native Booklet</Label></Metadata><Units><Unit id="OWNED.UNIT" label="Owned Unit"/><Unit id="OWNED.UNIT" alias="OWNED.SECOND" label="Owned Second Unit"/></Units>'));
// The startup recovery probe must capture a staged write before closing its
// only actor page. Give that fixture time to arm the worker gate between ticks.
await upload('startup-booklet.xml',xml('Booklet','<Metadata><Id>OWNED.STARTUP.BOOK</Id><Label>Owned Native Startup Booklet</Label></Metadata><BookletConfig><Config key="test_state_buffer_time">30000</Config></BookletConfig><Units><Unit id="OWNED.UNIT" label="Owned Unit"/></Units>'));
await upload('other-booklet.xml',xml('Booklet','<Metadata><Id>OWNED.OTHER</Id><Label>Owned Other Booklet</Label></Metadata><BookletConfig><Config key="toolbar_show_time_left">TRUE</Config><Config key="toolbar_show_unit_list">TRUE</Config><Config key="header_hidden">TRUE</Config></BookletConfig><Units><Testlet id="OWNED.FIRST" label="Owned First Block"><Restrictions><TimeMax minutes="10"/></Restrictions><Unit id="OWNED.UNIT" label="Owned Other Unit"/></Testlet><Testlet id="OWNED.LAST" label="Owned Last Block"><Restrictions><TimeMax minutes="10"/></Restrictions><Unit id="OWNED.UNIT" alias="OWNED.OTHER.SECOND" label="Owned Other Second Unit"/></Testlet></Units>'));
const scrollBooklets=Array.from({length:16},(_,i)=>'OWNED.SCROLL.'+String(i+1).padStart(2,'0'));
for(const id of scrollBooklets)await upload(id+'.xml',xml('Booklet',`<Metadata><Id>${id}</Id><Label>Owned Scroll Booklet ${id}</Label></Metadata><Units><Unit id="OWNED.UNIT" label="Owned Scroll Unit"/></Units>`));
const scrollProfiles=scrollBooklets.map((_,i)=>'scroll'+(i+1));
const password='Owned native auth password';
await services.workspaceAdminRead.importParticipantRoster({...scope,rosterText:xml('Testtakers',`<Metadata/><CustomTexts><CustomText key="booklet_pausedmessage">Owned remote pause Ω</CustomText></CustomTexts><Profiles><GroupMonitor><Profile id="full" label="Vollständig" view="full" groupColumn="show"/>${scrollProfiles.map(id=>`<Profile id="${id}" label="Owned Monitor ${id}" view="full" groupColumn="show"/>`).join('')}</GroupMonitor></Profiles><Group id="OWNED.AUTH" label="Owned Native Group"><Login name="native-monitor" pw="${password}" mode="monitor-group"><Profile id="full"/></Login><Login name="native-code" pw="${password}" mode="run-hot-return"><Booklet codes="Shared">OWNED.BROWSER</Booklet></Login><Login name="native-direct" pw="${password}" mode="run-hot-return"><Booklet>OWNED.BROWSER</Booklet><Booklet>OWNED.OTHER</Booklet></Login><Login name="native-seed" mode="run-hot-return"><Booklet>OWNED.BROWSER</Booklet></Login></Group><Group id="OWNED.LARGE" label="Owned Large State"><Login name="native-large-state" pw="${password}" mode="run-hot-return"><Booklet>OWNED.BROWSER</Booklet></Login></Group><Group id="OWNED.BACKGROUND" label="Owned Native Background Group"><Login name="native-background" pw="${password}" mode="run-hot-return"><Booklet>OWNED.BROWSER</Booklet></Login></Group><Group id="OWNED.STARTUP" label="Owned Native Startup Group"><Login name="native-startup" pw="${password}" mode="run-hot-return"><Booklet>OWNED.STARTUP.BOOK</Booklet></Login></Group><Group id="OWNED.REVIEWS" label="Owned Native Review Group"><Login name="native-review-trial" pw="${password}" mode="run-trial"><Booklet>OWNED.BROWSER</Booklet><Booklet>OWNED.OTHER</Booklet></Login><Login name="native-review-review" pw="${password}" mode="run-review"><Booklet>OWNED.BROWSER</Booklet><Booklet>OWNED.OTHER</Booklet></Login></Group><Group id="OWNED.SCROLL" label="Owned Starter Scroll Group"><Login name="native-scroll" pw="${password}" mode="run-hot-return">${scrollBooklets.map(id=>`<Booklet>${id}</Booklet>`).join('')}</Login></Group><Group id="OWNED.SCROLL.MONITOR" label="Owned Monitor Scroll Group"><Login name="native-scroll-monitor" pw="${password}" mode="monitor-group">${scrollProfiles.map(id=>`<Profile id="${id}"/>`).join('')}</Login></Group>`)});
const starsFixture=!backgroundOnly&&!largeStateOnly&&!geometryOnly?await prepareNativeStarsFixture({services,tenantKey:tenant.tenantKey,app}):undefined;
if(starsFixture){qualificationFiles.push('scripts/native-stars-recovery-smoke.mjs','scripts/run-native-stars-recovery-smoke.mjs',...starsFixture.fixturePaths);qualificationHashes=await hashQualification();}
const fullCohort=!(backgroundOnly||starsOnly||capacityOnly||largeStateOnly||starsClosureOnly||geometryOnly);
const geoGebraFixture=geometryOnly||fullCohort?await prepareNativeGeoGebraFixture({services,repository:storage.repository,tenantKey:tenant.tenantKey,app,password}):undefined;
if(geoGebraFixture){qualificationFiles.push(...geoGebraFixture.fixturePaths);qualificationHashes=await hashQualification();}
const seed=await services.originalSession.login({name:'native-seed',password:''});await services.originalTest.create({token:seed.token,bookletName:'OWNED.BROWSER'});await storage.shutdown();
const {DatabaseSync}=await import('node:sqlite'),db=new DatabaseSync(file);assert.equal(db.prepare('UPDATE original_test_number_counter SET last_number=? WHERE singleton=1').run('9007199254740992').changes,1);assert.equal(db.prepare('UPDATE original_native_command_counter SET last_number=? WHERE singleton=1').run('9007199254740992').changes,1);assert.equal(db.prepare('UPDATE original_native_review_counters SET last_number=?').run('9007199254740992').changes,2);db.close();
const checks=[],errors=[],wire=[],consoleErrors=[],responseReceipts=[],commandReceipts=[],testWriteReceipts=[],resourceReceipts=[],monitorWire=[],serverMessages=[];let server,browser,page,monitor,completed=false;
// Preserve actual browser input evidence when a trusted click fails to reach
// the opaque Player; recording does not replay or synthesize any input.
const observeInputs=async()=>Promise.all((page?.frames()||[]).map(async frame=>({url:frame.url().replace(/(\/file\/)[^/]+/,'$1[resource-capability]'),observation:await frame.evaluate(()=>({events:window.__ownedInputEvents,focus:document.hasFocus(),visibility:document.visibilityState,active:document.activeElement?.tagName,resourceResult:document.querySelector('#resource-result')?.textContent,resourceButton:(()=>{const button=document.querySelector('#resource');if(!button)return null;const rect=button.getBoundingClientRect();return {disabled:button.disabled,x:rect.x,y:rect.y,width:rect.width,height:rect.height};})()})).catch(error=>({unavailable:String(error)}))})));
let resourceInputWitness;
const mark=name=>{checks.push(name);console.log('native_participant_ui='+name+':passed');reportSmokePhase(name);};
try{
 server=spawn(process.execPath,[join(app,'scripts/native-participant-server.mjs')],{cwd:app,stdio:['ignore','ignore','inherit','ipc'],env:{...process.env,FIRST_SLICE_STORE:'sqlite',FIRST_SLICE_SQLITE_FILE:file,FIRST_SLICE_BOOTSTRAP_DEMO:'false',FIRST_SLICE_OPERATOR_AUTH_REQUIRED:'true',FIRST_SLICE_XML_SCHEMA_PROFILE:'original-19',FIRST_SLICE_PROOF_OF_WORK_SCOPES:'participant,second_code',FIRST_SLICE_PROOF_OF_WORK_SECRET:randomBytes(32).toString('hex'),FIRST_SLICE_PROOF_OF_WORK_PREVIOUS_SECRET:'',FIRST_SLICE_PROOF_OF_WORK_MAX_NUMBER:'12',FIRST_SLICE_PROOF_OF_WORK_TTL_MS:'60000',REQUIRE_LOGIN_PASSWORD:'false'}});
 server.on('message',message=>{serverMessages.push(message);if(message?.nativeResponse)responseReceipts.push(message.nativeResponse);if(message?.nativeCommand)commandReceipts.push(message.nativeCommand);if(message?.nativeTestWrite)testWriteReceipts.push(message.nativeTestWrite);if(message?.nativeResource)resourceReceipts.push(message.nativeResource);});
 const serverEvent=async(key,value,after=0)=>{const end=Date.now()+20000;while(Date.now()<end){const found=serverMessages.slice(after).find(m=>m?.[key]===value);if(found)return found;await new Promise(done=>setTimeout(done,10));}throw Error('Owned server event deadline: '+key);};
 const configure=(phase,failures,target='response',matchDeliveryId,options={})=>new Promise((resolve,reject)=>{const listener=message=>{if(message?.faultReady===phase){clearTimeout(timer);server.removeListener('message',listener);resolve();}};const timer=setTimeout(()=>{server.removeListener('message',listener);reject(Error('Owned fault configuration deadline'));},20000);server.on('message',listener);server.send({nativeFault:{phase,failures,target,matchDeliveryId,...options}});});
 const receipts=async(phase,count)=>{const end=Date.now()+20000;while(Date.now()<end){const found=responseReceipts.filter(r=>r.phase===phase);if(found.length>=count)return found;await new Promise(done=>setTimeout(done,10));}throw Error('Native receipt observation deadline');};
 const testReceipts=async(phase,kind)=>{const end=Date.now()+20000;while(Date.now()<end){const found=testWriteReceipts.filter(row=>row.phase===phase&&row.probe&&row.path.endsWith('/'+kind));if(found.length>=2)return found;await new Promise(done=>setTimeout(done,10));}throw Error('Native Test delivery receipt deadline');};
 const logCount=(testNumber,key)=>{const own=new DatabaseSync(file,{readOnly:true});try{own.exec('PRAGMA busy_timeout=1000');return own.prepare('SELECT count(*) AS n FROM participant_test_logs WHERE test_run_id=(SELECT test_run_id FROM original_test_numbers WHERE test_number=?) AND log_key=?').get(testNumber,key).n;}finally{own.close();}};
 const port=await new Promise((done,reject)=>{const timer=setTimeout(()=>reject(Error('Native API startup deadline')),20000);server.once('message',m=>{clearTimeout(timer);done(m.port);});server.once('exit',()=>{clearTimeout(timer);reject(Error('Native API exited before ready'));});});
 const base='http://127.0.0.1:'+port;const headful=['1','true','yes','on'].includes(String(process.env.UI_SMOKE_HEADFUL||'').toLowerCase());browser=await chromium.launch({headless:process.env.CI==='true'&&!headful,...(process.env.UI_SMOKE_BROWSER_CHANNEL?{channel:process.env.UI_SMOKE_BROWSER_CHANNEL}:{})});page=await browser.newPage({viewport:{width:1280,height:850}});page.setDefaultTimeout(20000);
 await page.addInitScript(()=>{window.__ownedInputEvents=[];for(const type of ['pointerdown','pointerup','click','focus','blur'])addEventListener(type,event=>{const records=window.__ownedInputEvents;records.push({type,trusted:event.isTrusted,target:event.target?.tagName,id:event.target?.id,x:event.clientX,y:event.clientY,time:performance.now()});if(records.length>64)records.shift();},true);window.__ownedErrorEvents=[];addEventListener('error',event=>window.__ownedErrorEvents.push({code:event.error?.code,label:event.error?.label}));addEventListener('unhandledrejection',event=>window.__ownedErrorEvents.push({code:event.reason?.code,label:event.reason?.label}));});
 page.on('pageerror',error=>errors.push(String(error)));page.on('console',m=>{if(m.type()==='error')consoleErrors.push(m.text().replace(/(\/file\/)[^/]+/g,'$1[resource-capability]'));});
 page.on('request',r=>{const p=new URL(r.url()).pathname;if(/^\/(?:session|test|file)(?:\/|$)/.test(p))wire.push({method:r.method(),path:p.replace(/^(\/file\/)[^/]+/,'$1[resource-capability]')});});
 if(!backgroundOnly&&!starsOnly&&!capacityOnly&&!largeStateOnly&&!starsClosureOnly&&!geometryOnly){
 await page.goto(base+'/app/native-start?ui=original');await page.getByRole('textbox',{name:'Anmeldename',exact:true}).fill('native-code');await page.locator('[data-cy=login-user]').click();
 await page.getByLabel('Kennwort',{exact:true}).fill(password);await page.locator('[data-cy=login-user]').click();await page.locator('[data-cy=code-input]').waitFor();mark('actual-ui-password-work-to-native-code-input');
 assert.equal(await page.locator('[data-cy=header] .center').innerText(),sourceCodeHeader.initial.headerTitle);
 await page.reload();await page.locator('[data-cy=code-input]').waitFor();assert.equal(await page.locator('[data-cy=header] .center').innerText(),sourceCodeHeader.restored.headerTitle??'');mark('public-code-header-retains-the-login-title-and-full-reload-restores-the-Source-blank-header');
 const card=page.locator('[data-cy="booklet-OWNED.BROWSER"]');
 const starts=()=>wire.filter(({method,path})=>method==='PUT'&&path==='/test');
 assert.equal(starts().length,0,'No Test may start before the person code is accepted');
 const start=page.waitForResponse(response=>response.request().method()==='PUT'&&new URL(response.url()).pathname==='/test');
 await page.locator('[data-cy=code-input]').fill('sHaReD');await page.locator('[data-cy=continue]').click();
 const started=await start;assert.deepEqual(started.request().postDataJSON(),{bookletName:'OWNED.BROWSER'});
 await page.waitForURL(/\/native-test\/9007199254740993(?:\/|$)/);assert.equal(starts().length,1);mark('valid-code-auto-starts-one-source-test-with-unsafe-integer-native-route');
 const input=page.frameLocator('iframe').getByRole('textbox',{name:'Owned answer'});await input.waitFor();await page.frameLocator('iframe').locator('body[data-started=true]').waitFor();await page.waitForFunction(()=>document.querySelector('iframe')?.isConnected);await input.fill('Owned native UI Ω');mark('actual-source-controller-and-opaque-player-are-interactive');
 await page.waitForResponse(r=>/\/test\/9007199254740993\/unit\/OWNED.UNIT\/response$/.test(new URL(r.url()).pathname)&&r.request().method()==='PUT'&&r.status()===201);mark('actual-player-state-reaches-real-native-response-write');
 const player=page.frameLocator('iframe'),shared=[{key:'owned-locale',value:'Ä/β Ω'}];
 assert.equal(await player.locator('#shared-start').textContent(),'[]');
 const sharedBefore=logCount('9007199254740993','SHARED_PARAMETERS');await configure('lost-shared-state-ack',1,'test-state-lost-ack');
 const sharedSaved=page.waitForResponse(r=>/\/test\/9007199254740993\/state$/.test(new URL(r.url()).pathname)&&r.request().method()==='PATCH'&&r.status()===200&&r.request().postDataJSON()?.some(row=>row.key==='SHARED_PARAMETERS'&&row.content===JSON.stringify(shared)));
 await player.getByRole('textbox',{name:'Shared key',exact:true}).fill(shared[0].key);await player.getByRole('textbox',{name:'Shared value',exact:true}).fill(shared[0].value);await player.getByRole('button',{name:'Share parameter',exact:true}).click();await sharedSaved;mark('opaque-native-player-shared-parameters-reach-real-test-state-storage');
 const sharedAttempts=await testReceipts('lost-shared-state-ack','state');assert.deepEqual(sharedAttempts.map(row=>row.status),[503,200]);assert.equal(sharedAttempts[0].backendStatus,200);assert.equal(sharedAttempts[0].deliveryId,sharedAttempts[1].deliveryId);assert.match(sharedAttempts[0].deliveryId,/^[a-f0-9-]{36}$/);assert.equal(sharedAttempts[0].body,sharedAttempts[1].body);assert.equal(logCount('9007199254740993','SHARED_PARAMETERS'),sharedBefore+1);mark('real-committed-Test-state-lost-ack-retries-once-without-a-duplicate-state-log');
 assert.ok(sharedAttempts.every(row=>row.stateBase===sharedAttempts[0].stateBase));assert.equal(JSON.parse(sharedAttempts[1].stateResult).superseded,false);
 // Retire a real document before its next Test-state window. Another owned
 // client advances navigation in between; recovery must keep that control while
 // accepting the independent shared parameter and retaining both history rows.
 await configure('native-test-pre-buffer-recovery',0);
 const readTestState=()=>{const own=new DatabaseSync(file,{readOnly:true});try{own.exec('PRAGMA busy_timeout=1000');return JSON.parse(own.prepare('SELECT original_test_state_json FROM test_runs WHERE test_run_id=(SELECT test_run_id FROM original_test_numbers WHERE test_number=?)').get('9007199254740993').original_test_state_json);}finally{own.close();}};
 const sharedRecoveryLogBefore=logCount('9007199254740993','SHARED_PARAMETERS'),recoveredShared=[...shared,{key:'owned-reload',value:'pre-buffer Ω'}];
 await page.locator('[data-cy=unit-navigation-forward]').click();await page.waitForURL(/\/native-test\/9007199254740993\/u\/2(?:\?|$)/);await input.waitFor();await player.locator('body[data-started=true]').waitFor();
 await player.getByRole('textbox',{name:'Shared key',exact:true}).fill('owned-reload');await player.getByRole('textbox',{name:'Shared value',exact:true}).fill('pre-buffer Ω');await player.getByRole('button',{name:'Share parameter',exact:true}).click();
 const pendingState=await page.waitForFunction(expected=>{
  for(let i=0;i<localStorage.length;i++){const key=localStorage.key(i);if(!key?.startsWith('testcenter-native-test-journal:v1:'))continue;
   const doc=JSON.parse(localStorage.getItem(key));if(doc.testId!=='9007199254740993')continue;
   const entry=doc.entries.find(row=>row.kind==='state'&&row.phase==='staged'&&JSON.parse(row.payload).some(item=>item.key==='SHARED_PARAMETERS'&&item.content===expected));if(entry)return{id:entry.id,base:entry.base,containsNavigation:JSON.parse(entry.payload).some(item=>item.key==='CURRENT_UNIT_ID')};
  }return false;
 },JSON.stringify(recoveredShared)).then(handle=>handle.jsonValue());
 assert.ok(['OWNED.UNIT','OWNED.SECOND'].includes(readTestState().CURRENT_UNIT_ID));assert.equal(readTestState().SHARED_PARAMETERS,JSON.stringify(shared));mark('real-Test-state-and-independent-parameter-are-durable-before-the-Source-buffer-dispatches');
 const actorToken=await page.evaluate(()=>localStorage.getItem('testcenter-native-monitor-session'));
 const peerRead=await fetch(base+'/test/9007199254740993',{headers:{AuthToken:actorToken,'X-Native-State-Protocol':'1'}});assert.equal(peerRead.status,200);await peerRead.text();
 const peerState=await fetch(base+'/test/9007199254740993/state',{method:'PATCH',headers:{AuthToken:actorToken,'Content-Type':'application/json','X-Native-Delivery-Id':randomUUID(),'X-Native-State-Base':peerRead.headers.get('x-native-state-base')},body:JSON.stringify([{key:'CURRENT_UNIT_ID',content:'OWNED.UNIT',timeStamp:Date.now()}])});assert.equal(peerState.status,200);await peerState.text();
 await page.reload();await page.waitForURL(/\/native-test\/9007199254740993\/u\/1(?:\?|$)/);await input.waitFor();await player.locator('body[data-started=true]').waitFor();
 assert.equal(await player.locator('#shared-start').textContent(),JSON.stringify(recoveredShared));assert.equal(readTestState().CURRENT_UNIT_ID,'OWNED.UNIT');assert.equal(readTestState().SHARED_PARAMETERS,JSON.stringify(recoveredShared));
 const recoveredPacket=testWriteReceipts.find(row=>row.phase==='native-test-pre-buffer-recovery'&&row.deliveryId===pendingState.id);assert.ok(recoveredPacket);assert.deepEqual(JSON.parse(recoveredPacket.stateBase),pendingState.base);assert.equal(JSON.parse(recoveredPacket.stateResult).superseded,pendingState.containsNavigation);assert.equal(logCount('9007199254740993','SHARED_PARAMETERS'),sharedRecoveryLogBefore+1);
 shared.push(recoveredShared[1]);mark('hard-reload-recovers-independent-Test-state-and-history-without-rewinding-newer-peer-navigation');
 const binaryLoaded=page.waitForResponse(r=>new URL(r.url()).pathname.endsWith('/Resource/owned-data.bin'));void binaryLoaded.catch(()=>{});
 await player.getByRole('button',{name:'Load owned resources',exact:true}).click();
 await player.locator('#resource-result').getByText(String([...resourceBytes]),{exact:true}).waitFor();
 const binaryReply=await binaryLoaded;assert.equal(binaryReply.status(),200);assert.equal(await binaryReply.headerValue('access-control-allow-origin'),'*');assert.equal(await binaryReply.headerValue('access-control-allow-credentials'),null);assert.equal(await binaryReply.headerValue('x-frame-options'),null);assert.equal((await binaryReply.request().allHeaders()).origin,'null');assert.equal((await binaryReply.request().allHeaders()).authtoken,undefined);assert.deepEqual(await binaryReply.body(),resourceBytes);
 await player.frameLocator('iframe[title="Owned nested widget"]').getByText('Owned nested resource Ω',{exact:true}).waitFor();assert.equal(await player.frameLocator('iframe[title="Owned nested widget"]').locator('body').evaluate(()=>{try{void parent.document.body;return true;}catch{return false;}}),false);assert.equal(await page.locator('iframe').getAttribute('sandbox'),'allow-scripts allow-forms allow-modals allow-downloads allow-popups');resourceInputWitness=await observeInputs();mark('opaque-native-player-loads-exact-private-binary-and-embedded-resource-without-parent-origin-access');

 const [download] = await Promise.all([
   page.waitForEvent('download'),
   player.getByRole('button', {name: 'Download owned export', exact: true}).click()
 ]);
 assert.equal(download.suggestedFilename(), playerDownloadName);
 assert.deepEqual(await readFile(await download.path()), Buffer.from(playerDownloadContent));
 mark('opaque-native-player-downloads-the-exact-owned-blob-by-trusted-click');

 const participantUrl = page.url();
 const [popup] = await Promise.all([
   page.waitForEvent('popup'),
   player.getByRole('button', {name: 'Open owned help window', exact: true}).click()
 ]);
 try {
   assert.equal(popup.url(), 'about:blank');
   assert.equal(await popup.opener(), page);
 } finally {
   await popup.close();
 }
 await page.bringToFront();
 assert.equal(page.url(), participantUrl);
 mark('opaque-native-player-opens-a-user-requested-popup-without-navigating-the-test');

 assert.equal(await input.inputValue(),'Owned native UI Ω');await page.screenshot({path:join(out,'participant.png')});
 await page.evaluate(()=>{window.__ownedIframe=document.querySelector('iframe');});
 await page.getByRole('link',{name:'Gehe zur Startseite',exact:true}).click();await page.locator('[data-cy=dialog-cancel]').waitFor();
 assert.equal(await page.evaluate(()=>document.querySelector('iframe')===window.__ownedIframe&&window.__ownedIframe.isConnected&&window.__ownedIframe.inert),true);assert.equal(await input.inputValue(),'Owned native UI Ω');mark('actual-source-exit-dialog-holds-the-same-live-player');
 await page.locator('[data-cy=dialog-cancel]').click();await page.locator('[data-cy=dialog-cancel]').waitFor({state:'hidden'});await page.waitForFunction(()=>document.querySelector('iframe')===window.__ownedIframe&&!window.__ownedIframe.inert);
 assert.equal(await input.inputValue(),'Owned native UI Ω');
 await page.goto(page.url().split('#')[0]+'#/t/9007199254740993/u/4',{waitUntil:'commit'});
 await page.locator('[data-cy="toast-text-0"]').filter({hasText:'Navigation zu Aufgabe 4 nicht möglich'}).waitFor();
 assert.equal(await page.evaluate(()=>document.querySelector('iframe')===window.__ownedIframe&&window.__ownedIframe.isConnected),true);
 assert.equal(await input.inputValue(),'Owned native UI Ω');
 mark('active-iqb-hash-link-checks-the-unit-without-resetting-the-player');
 const savedAfterCancel=page.waitForResponse(r=>/\/test\/9007199254740993\/unit\/OWNED.UNIT\/response$/.test(new URL(r.url()).pathname)&&r.request().method()==='PUT'&&r.status()===201);
 await input.fill('Owned retained after Stay Ω');await savedAfterCancel;mark('actual-source-cancel-preserves-iframe-input-and-next-native-save');
 await page.locator('[data-cy=unit-navigation-forward]').click();await page.waitForURL(/\/native-test\/9007199254740993\/u\/2(?:\?|$)/);await input.waitFor();await page.frameLocator('iframe').locator('body[data-started=true]').waitFor();assert.equal(await page.locator('[data-cy=dialog-confirm]').count(),0);mark('actual-source-unit-navigation-does-not-end-the-owned-run');
 assert.deepEqual(JSON.parse(await player.locator('#shared-start').textContent()),shared);mark('native-unit-navigation-passes-shared-parameters-to-the-next-owned-player');
 await page.locator('[data-cy=unit-navigation-backward]').click();await page.waitForURL(/\/native-test\/9007199254740993\/u\/1(?:\?|$)/);await input.waitFor();await page.frameLocator('iframe').locator('body[data-started=true]').waitFor();await page.waitForFunction(()=>document.querySelector('iframe')?.isConnected);assert.equal(await input.inputValue(),'Owned retained after Stay Ω');mark('actual-source-unit-return-restores-native-saved-answer');
 await page.reload();await page.waitForURL(/\/native-test\/9007199254740993\/u\/1(?:\?|$)/);await input.waitFor();await page.frameLocator('iframe').locator('body[data-started=true]').waitFor();await page.waitForFunction(()=>document.querySelector('iframe')?.isConnected);assert.equal(await input.inputValue(),'Owned retained after Stay Ω');mark('actual-native-deep-link-reload-restores-session-and-saved-answer');
 assert.deepEqual(JSON.parse(await player.locator('#shared-start').textContent()),shared);mark('native-deep-link-reload-restores-shared-parameters-from-real-storage');
 const beforeDraftWrites=wire.filter(row=>row.method==='PUT'&&row.path.endsWith('/response')).length,draftAt=Date.now(),preBufferDraft='Owned secured before buffer expiry Ω';
 await page.evaluate(value=>{window.__ownedPreBufferEvent=false;addEventListener('message',event=>{if(event.source===document.querySelector('iframe')?.contentWindow&&event.data?.type==='vopStateChangedNotification'&&event.data?.unitState?.dataParts?.owned===value)window.__ownedPreBufferEvent=true;});},preBufferDraft);
 await input.fill(preBufferDraft);await page.waitForFunction(()=>window.__ownedPreBufferEvent===true);
 await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
 assert.ok(Date.now()-draftAt<5000);assert.equal(wire.filter(row=>row.method==='PUT'&&row.path.endsWith('/response')).length,beforeDraftWrites,'Normal response buffering must remain intact');
 await page.reload();await input.waitFor();await page.frameLocator('iframe').locator('body[data-started=true]').waitFor();assert.equal(await input.inputValue(),preBufferDraft);
 await page.reload();await input.waitFor();await page.frameLocator('iframe').locator('body[data-started=true]').waitFor();assert.equal(await input.inputValue(),preBufferDraft);mark('hard-reload-before-native-buffer-flush-recovers-and-acknowledges-the-exact-player-draft');
 await configure('transient-save',2);await page.evaluate(()=>{window.__retryIframe=document.querySelector('iframe');});
 const recovered=page.waitForResponse(r=>/\/test\/9007199254740993\/unit\/OWNED.UNIT\/response$/.test(new URL(r.url()).pathname)&&r.request().method()==='PUT'&&r.status()===201);
 await input.fill('Owned retry durable Ω');await recovered;const attempts=await receipts('transient-save',3);assert.deepEqual(attempts.map(r=>r.status),[503,503,201]);assert.equal(new Set(attempts.map(r=>r.body)).size,1);assert.ok(attempts.every(r=>r.hasNativeToken));assert.equal(await page.evaluate(()=>document.querySelector('iframe')===window.__retryIframe&&!window.__retryIframe.inert),true);assert.equal(await page.locator('app-error').count(),0);mark('real-transient-response-failures-retry-frozen-bytes-with-the-same-live-player');
 await page.reload();await page.waitForURL(/\/native-test\/9007199254740993\/u\/1(?:\?|$)/);await input.waitFor();await page.frameLocator('iframe').locator('body[data-started=true]').waitFor();assert.equal(await input.inputValue(),'Owned retry durable Ω');mark('retried-response-is-durable-after-real-deep-link-reload');
 await configure('overlapping-responses',1,'overlap');await input.fill('Owned older pending Ω');await serverEvent('nativeHeld','overlapping-responses');
 const savedNewer=page.waitForResponse(r=>/\/test\/9007199254740993\/unit\/OWNED.UNIT\/response$/.test(new URL(r.url()).pathname)&&r.request().method()==='PUT'&&r.status()===201&&r.request().postDataJSON()?.dataParts?.owned==='Owned newer committed Ω');
 await input.fill('Owned newer committed Ω');await savedNewer;server.send({nativeRelease:'overlapping-responses'});assert.equal((await serverEvent('nativeReleased','overlapping-responses')).released,true);const overlap=await receipts('overlapping-responses',3);assert.deepEqual(overlap.map(r=>r.status),[503,201,201]);assert.equal(overlap[0].body,overlap[2].body);assert.ok(JSON.parse(overlap[1].body).timeStamp>JSON.parse(overlap[0].body).timeStamp);assert.equal(await input.inputValue(),'Owned newer committed Ω');mark('a-late-older-native-retry-cannot-replace-the-newer-live-answer');
 await page.reload();await page.waitForURL(/\/native-test\/9007199254740993\/u\/1(?:\?|$)/);await input.waitFor();await page.frameLocator('iframe').locator('body[data-started=true]').waitFor();assert.equal(await input.inputValue(),'Owned newer committed Ω');mark('real-native-storage-retains-the-newest-answer-after-out-of-order-retry-completion');
 assert.deepEqual(errors,[]);await configure('exhausted-save',5);await input.fill('Owned failed save is not acknowledged');await page.locator('app-error').waitFor();const exhausted=await receipts('exhausted-save',5);assert.deepEqual(exhausted.map(r=>r.status),[503,503,503,503,503]);assert.equal(new Set(exhausted.map(r=>r.body)).size,1);
 await page.locator('app-error').getByText('Fehlerdetails',{exact:true}).click();await page.locator('app-error').getByText('Fehlerbericht: Der Server ist augenblicklich nicht erreichbar',{exact:true}).waitFor();assert.ok((await page.locator('app-error').innerText()).includes('Owned Native Booklet'));assert.equal(await page.locator('iframe').evaluate(frame=>frame.inert),true);const ownedErrorEvents=await page.evaluate(()=>window.__ownedErrorEvents);assert.ok(ownedErrorEvents.length>=1);assert.ok(ownedErrorEvents.every(e=>e.code===503&&e.label==='Der Server ist augenblicklich nicht erreichbar'));mark('exhausted-real-response-failures-open-only-the-scoped-Source-error-dialog');
 await configure('recovered-after-exhaustion',0);await page.locator('app-error [data-cy=close]').click();await page.waitForURL(/\/native-test\/9007199254740993\/u\/1(?:\?|$)/);await input.waitFor();await page.frameLocator('iframe').locator('body[data-started=true]').waitFor();assert.equal(await input.inputValue(),'Owned failed save is not acknowledged');assert.equal(await page.locator('app-error').count(),0);mark('error-reload-recovers-and-acknowledges-the-retained-failed-delivery');
 await configure('unavailable-test-read',5,'test-read');
 await page.reload();
 const loadError = page.locator('app-error');
 const unavailableLabel = 'Der Server ist augenblicklich nicht erreichbar';
 await loadError.locator('h2').filter({hasText:unavailableLabel}).waitFor();
 const unavailable = await receipts('unavailable-test-read',5);
 assert.deepEqual(unavailable.map(r=>[r.method,r.status]),Array.from({length:5},()=>['GET',503]));
 await loadError.getByText('Fehlerdetails', {exact:true}).click();
 await loadError.getByText('Fehlerbericht: ' + unavailableLabel, {exact:true}).waitFor();
 assert.doesNotMatch(await loadError.innerText(), /Weitere Fehler:|MissingBookletError/);
 assert.equal(await loadError.count(),1);
 // Load failures go directly to the owning run's ErrorHandler. A rejected
 // subscriber promise would now report the same error a second time.
 assert.deepEqual(await page.evaluate(()=>window.__ownedErrorEvents), []);
 mark('failed-real-test-load-shows-owned-error-without-a-secondary-missing-booklet-error');
 await configure('test-read-recovered',0,'test-read');await page.locator('app-error [data-cy=close]').click();await page.waitForURL(/\/native-test\/9007199254740993\/u\/1(?:\?|$)/);await input.waitFor();await page.frameLocator('iframe').locator('body[data-started=true]').waitFor();assert.equal(await input.inputValue(),'Owned failed save is not acknowledged');mark('failed-test-load-recovery-preserves-the-real-saved-response');
 await configure('actor-retirement',1,'overlap');await page.evaluate(()=>{window.__actorAIframe=document.querySelector('iframe');});await input.fill('Actor A pending private Ω');await serverEvent('nativeHeld','actor-retirement');
 const actorAToken=await page.evaluate(()=>localStorage.getItem('testcenter-native-monitor-session'));assert.ok(actorAToken);const revoked=await fetch(base+'/session',{method:'DELETE',headers:{AuthToken:actorAToken}});assert.ok(revoked.ok);await page.getByRole('button',{name:'Anmelden',exact:true}).waitFor();await serverEvent('nativeHeldCancelled','actor-retirement');assert.equal(await page.locator('iframe').count(),0);assert.equal(await page.evaluate(()=>window.__actorAIframe.isConnected),false);mark('real-actor-revocation-aborts-the-old-retry-and-removes-its-private-player');
 await page.getByRole('button',{name:'Anmelden',exact:true}).click();await page.getByRole('textbox',{name:'Anmeldename',exact:true}).fill('native-direct');await page.locator('[data-cy=login-user]').click();await page.getByLabel('Kennwort',{exact:true}).fill(password);await page.locator('[data-cy=login-user]').click();await card.waitFor();await card.getByRole('button',{name:'Starten',exact:true}).click();await page.waitForURL(/\/native-test\/9007199254740994(?:\/|$)/);await input.waitFor();await page.frameLocator('iframe').locator('body[data-started=true]').waitFor();assert.equal(await input.inputValue(),'');assert.equal(await page.evaluate(()=>document.querySelector('iframe')!==window.__actorAIframe),true);const actorBToken=await page.evaluate(()=>localStorage.getItem('testcenter-native-monitor-session'));assert.ok(actorBToken&&actorBToken!==actorAToken);
 const actorBSaved=page.waitForResponse(r=>/\/test\/9007199254740994\/unit\/OWNED.UNIT\/response$/.test(new URL(r.url()).pathname)&&r.request().method()==='PUT'&&r.status()===201);await input.fill('Actor B fresh private Ω');await actorBSaved;server.send({nativeRelease:'actor-retirement'});assert.equal((await serverEvent('nativeReleased','actor-retirement')).released,false);assert.equal(await input.inputValue(),'Actor B fresh private Ω');assert.equal(await page.locator('app-error').count(),0);assert.equal(await page.evaluate(()=>localStorage.getItem('testcenter-native-monitor-session')),actorBToken);mark('replacement-actor-keeps-its-fresh-run-after-old-held-work-is-released');
 assert.equal(await player.locator('#shared-start').textContent(),'[]');mark('replacement-actor-and-run-do-not-inherit-private-shared-parameters');
 await page.reload();await page.waitForURL(/\/native-test\/9007199254740994\/u\/1(?:\?|$)/);await input.waitFor();await page.frameLocator('iframe').locator('body[data-started=true]').waitFor();assert.equal(await input.inputValue(),'Actor B fresh private Ω');mark('replacement-actor-response-is-durable-and-isolated-from-the-retired-run');
 // Independent browser storage keeps the monitor capability out of the participant.
 monitor=await browser.newPage({viewport:{width:1280,height:850}});monitor.setDefaultTimeout(20000);
 monitor.on('pageerror',error=>errors.push('monitor: '+String(error)));
 monitor.on('request',r=>{if(new URL(r.url()).pathname==='/monitor/command')monitorWire.push({method:r.method(),body:r.postData(),hasNativeToken:!!r.headers().authtoken});});
 await monitor.goto(base+'/app/group-monitor/OWNED.AUTH?ui=original');
 await monitor.locator('input[name=name]').fill('native-monitor');await monitor.locator('[data-cy=login-user]').click();
 await monitor.locator('input[name=password]').fill(password);await monitor.locator('[data-cy=login-user]').click();await monitor.locator('[data-cy=gm-card-0]').getByRole('button',{name:'Gruppen-Monitor Starten',exact:true}).click();
 await monitor.waitForURL(/\/group-monitor\/OWNED.AUTH\/full(?:\?|$)/);await monitor.locator('tc-test-session[data-test-id="9007199254740994"]').waitFor();
 await monitor.getByRole('searchbox').fill('native-direct');
 await monitor.waitForFunction(()=>{const rows=[...document.querySelectorAll('tc-test-session')];return rows.length===2&&rows.some(row=>row.getAttribute('data-test-id')==='9007199254740994')&&rows.every(row=>row.getAttribute('data-test-id')==='9007199254740994'||row.classList.contains('pending'));});
 assert.equal(await page.evaluate(()=>localStorage.getItem('testcenter-native-monitor-session')),actorBToken);
 await monitor.locator('tc-test-session[data-test-id="9007199254740994"]').getByRole('checkbox').check();
 mark('independent-monitor-ui-signs-in-and-selects-the-live-raw-int64-participant');
 const storedCommands=()=>{const db=new DatabaseSync(file,{readOnly:true});try{db.exec('PRAGMA busy_timeout=1000');return db.prepare('SELECT command_number,keyword,executed FROM original_native_commands WHERE test_number=? ORDER BY command_number').all('9007199254740994');}finally{db.close();}};
 const issue=async(control,keyword)=>{const sent=monitor.waitForResponse(r=>new URL(r.url()).pathname==='/monitor/command'&&r.request().method()==='PUT');void sent.catch(()=>{});await monitor.locator('[data-cy='+control+']').click();assert.equal((await sent).status(),201);const packet=monitorWire.at(-1);assert.ok(packet.hasNativeToken);assert.equal(packet.method,'PUT');assert.equal(JSON.parse(packet.body).keyword,keyword);assert.ok(packet.body.includes('"testIds":[9007199254740994]'));};
 await configure('held-pause-ack',0,'command-ack');await page.evaluate(()=>{window.__beforePauseIframe=document.querySelector('iframe');});
 await issue('GM_pause_button','pause');await serverEvent('nativeHeld','held-pause-ack');
 const repoll=page.waitForResponse(r=>/\/test\/9007199254740994\/commands$/.test(new URL(r.url()).pathname)&&r.request().method()==='GET');await repoll;
 assert.equal(serverMessages.filter(m=>m.nativeHeld==='held-pause-ack').length,1);
 assert.deepEqual(storedCommands().map(r=>[r.command_number,r.keyword,r.executed]),[['9007199254740993','pause',0]]);
 assert.equal(await input.inputValue(),'Actor B fresh private Ω');assert.equal(await page.getByText('Owned remote pause Ω',{exact:true}).count(),0);
 assert.equal(await page.evaluate(()=>document.querySelector('iframe')===window.__beforePauseIframe&&window.__beforePauseIframe.isConnected&&!window.__beforePauseIframe.inert),true);
 mark('held-real-pause-ack-has-no-effect-and-a-natural-repoll-does-not-duplicate-it');
 const pauseAck=page.waitForResponse(r=>/\/test\/9007199254740994\/command\/9007199254740993\/executed$/.test(new URL(r.url()).pathname)&&r.request().method()==='PATCH'&&r.status()===200);
 const pauseLogBefore=logCount('9007199254740994','command executed');await configure('lost-pause-log-ack',1,'test-log-lost-ack');
 server.send({nativeRelease:'held-pause-ack'});await pauseAck;await page.getByText('Owned remote pause Ω',{exact:true}).waitFor();await page.getByText('Angemeldet als \"Owned Native Group/native-direct\"',{exact:true}).waitFor();
 const pauseLogAttempts=await testReceipts('lost-pause-log-ack','log');assert.deepEqual(pauseLogAttempts.map(row=>row.status),[503,201]);assert.equal(pauseLogAttempts[0].backendStatus,201);assert.equal(pauseLogAttempts[0].deliveryId,pauseLogAttempts[1].deliveryId);assert.match(pauseLogAttempts[0].deliveryId,/^[a-f0-9-]{36}$/);assert.equal(pauseLogAttempts[0].body,pauseLogAttempts[1].body);assert.equal(logCount('9007199254740994','command executed'),pauseLogBefore+1);mark('real-committed-native-Test-log-lost-ack-retries-without-a-duplicate-command-log');
 await monitor.locator('tc-test-session[data-test-id="9007199254740994"].paused').waitFor();
 assert.equal(await page.locator('iframe').count(),0);assert.equal(await page.evaluate(()=>window.__beforePauseIframe.isConnected),false);assert.equal(storedCommands()[0].executed,1);
 mark('real-int64-ack-applies-Source-pause-removes-the-player-and-updates-the-monitor');
 await page.screenshot({path:join(out,'remote-paused.png')});
 await configure('retry-resume-ack',5,'command-ack');await issue('GM_forward_button','resume');await serverEvent('nativeHeld','retry-resume-ack');
 const failedAcks=commandReceipts.filter(r=>r.phase==='retry-resume-ack');assert.equal(failedAcks.length,5);assert.deepEqual(failedAcks.map(r=>r.status),[503,503,503,503,503]);
 assert.ok(failedAcks.every(r=>r.path==='/test/9007199254740994/command/9007199254740994/executed'&&r.body==='{}'&&r.hasNativeToken));
 assert.equal(storedCommands()[1].executed,0);await page.getByText('Owned remote pause Ω',{exact:true}).waitFor();assert.equal(await page.locator('iframe').count(),0);assert.equal(await page.locator('app-error').count(),0);
 mark('exhausted-real-resume-acks-have-no-effect-and-a-later-natural-poll-retries-the-command');
 const monitorRunning=monitor.waitForResponse(async r=>{if(!new URL(r.url()).pathname.endsWith('/test-sessions')||r.status()!==200)return false;const text=await r.text();return text.includes('9007199254740994')&&JSON.parse(text).some(row=>row.personLabel==='native-direct'&&row.testState?.CONTROLLER==='RUNNING');});void monitorRunning.catch(()=>{});
 const resumeAck=page.waitForResponse(r=>/\/test\/9007199254740994\/command\/9007199254740994\/executed$/.test(new URL(r.url()).pathname)&&r.request().method()==='PATCH'&&r.status()===200);
 server.send({nativeRelease:'retry-resume-ack'});await resumeAck;await input.waitFor();await page.frameLocator('iframe').locator('body[data-started=true]').waitFor();
 assert.equal(await input.inputValue(),'Actor B fresh private Ω');assert.equal(await page.evaluate(()=>document.querySelector('iframe')!==window.__beforePauseIframe),true);assert.equal(await page.getByText('Owned remote pause Ω',{exact:true}).count(),0);
 await monitorRunning;await monitor.waitForFunction(()=>{const row=document.querySelector('tc-test-session[data-test-id="9007199254740994"]');return row&&!['paused','locked','error','controller_terminated','pending'].some(state=>row.classList.contains(state));});
 assert.deepEqual(storedCommands().map(r=>[r.command_number,r.keyword,r.executed]),[['9007199254740993','pause',1],['9007199254740994','resume',1]]);
 assert.ok(commandReceipts.every(r=>r.body==='{}'&&r.hasNativeToken));assert.equal(commandReceipts.filter(r=>r.phase==='held-pause-ack'&&r.status===200).length,1);assert.equal(commandReceipts.filter(r=>r.phase==='retry-resume-ack'&&r.status===200).length,1);
 mark('real-resume-ack-restores-the-saved-answer-in-a-fresh-player-and-the-monitor-observes-running');
 await configure('retired-run-pause-ack',0,'command-ack');await page.evaluate(()=>{window.__beforeRunSwitchIframe=document.querySelector('iframe');});await issue('GM_pause_button','pause');await serverEvent('nativeHeld','retired-run-pause-ack');assert.equal(storedCommands()[2].executed,0);
 await monitor.close();monitor=undefined;await configure('failed-starter-refresh',1,'session-read');
 await page.getByRole('link',{name:'Gehe zur Startseite',exact:true}).click();await page.locator('[data-cy=dialog-confirm]').waitFor();await page.locator('[data-cy=dialog-confirm]').click();await page.waitForURL(/\/native-start(?:\?|$)/);
 await page.getByRole('button',{name:'Übersicht erneut laden',exact:true}).waitFor();assert.equal(await page.locator('tc-test-card').count(),0);assert.equal(await page.evaluate(()=>localStorage.getItem('testcenter-native-monitor-session')),actorBToken);await configure('starter-refresh-recovered',0,'session-read');await page.getByRole('button',{name:'Übersicht erneut laden',exact:true}).click();await card.waitFor();mark('failed-Starter-refresh-hides-stale-actions-and-recovers-with-the-same-real-actor');assert.equal(await page.locator('iframe').count(),0);mark('actual-source-confirmed-exit-saves-and-retires-the-player');
 await serverEvent('nativeHeldCancelled','retired-run-pause-ack');assert.equal(await page.evaluate(()=>window.__beforeRunSwitchIframe.isConnected),false);assert.equal(storedCommands()[2].executed,0);
 mark('confirmed-run-exit-aborts-an-unacknowledged-real-command-without-clearing-the-actor');
 const nativeOther=async(method,path,body)=>{const r=await fetch(base+path,{method,headers:{AuthToken:actorBToken,...(body===undefined?{}:{'Content-Type':'application/json'})},...(body===undefined?{}:{body:JSON.stringify(body)})});assert.ok(r.ok,method+' '+path+': '+r.status);return r;};
 assert.equal((await (await nativeOther('PUT','/test',{bookletName:'OWNED.OTHER'})).text()).trim(),'9007199254740995');
 await nativeOther('PATCH','/test/9007199254740995/state',[{key:'TESTLETS_TIMELEFT',content:JSON.stringify({'OWNED.FIRST':10,'OWNED.LAST':0}),timeStamp:Date.now()}]);
 const otherCard=page.locator('[data-cy="booklet-OWNED.OTHER"]');await otherCard.getByRole('button',{name:'Starten',exact:true}).click();await page.waitForURL(/\/native-test\/9007199254740995(?:\/|$)/);
 await input.waitFor();await page.frameLocator('iframe').locator('body[data-started=true]').waitFor();assert.equal(await input.inputValue(),'');assert.equal(await page.evaluate(()=>localStorage.getItem('testcenter-native-monitor-session')),actorBToken);assert.equal(await page.evaluate(()=>document.querySelector('iframe')!==window.__beforeRunSwitchIframe),true);
 assert.equal(await page.locator('app-native-run-host header').count(),0);assert.equal(await page.locator('.standalone-logo').isVisible(),true);
 await page.evaluate(()=>{window.__hiddenHeaderFrame=document.querySelector('iframe');});await page.getByRole('link',{name:'Gehe zur Startseite',exact:true}).click();await page.getByRole('button',{name:'Hier bleiben',exact:true}).click();await page.getByRole('button',{name:'Hier bleiben',exact:true}).waitFor({state:'hidden'});await page.waitForFunction(()=>document.querySelector('iframe')===window.__hiddenHeaderFrame&&!window.__hiddenHeaderFrame.inert);
 assert.equal(await input.inputValue(),'');mark('Source-hidden-header-keeps-a-working-logo-and-cancel-retains-the-same-private-player');
 const savedOther=page.waitForResponse(r=>/\/test\/9007199254740995\/unit\/OWNED.UNIT\/response$/.test(new URL(r.url()).pathname)&&r.request().method()==='PUT'&&r.status()===201);await input.fill('Same actor other run Ω');await savedOther;
 server.send({nativeRelease:'retired-run-pause-ack'});assert.equal((await serverEvent('nativeReleased','retired-run-pause-ack')).released,false);assert.equal(await page.getByText('Owned remote pause Ω',{exact:true}).count(),0);assert.equal(await input.inputValue(),'Same actor other run Ω');assert.equal(await page.locator('app-error').count(),0);assert.equal(storedCommands()[2].executed,0);assert.equal(commandReceipts.filter(r=>r.phase==='retired-run-pause-ack').length,0);
 mark('another-booklet-of-the-same-actor-keeps-its-fresh-run-and-answer-after-retired-command-release');
 await page.reload();await page.waitForURL(/\/native-test\/9007199254740995\/u\/1(?:\?|$)/);await input.waitFor();await page.frameLocator('iframe').locator('body[data-started=true]').waitFor();assert.equal(await input.inputValue(),'Same actor other run Ω');assert.equal(await page.getByText('Owned remote pause Ω',{exact:true}).count(),0);assert.equal(await page.evaluate(()=>localStorage.getItem('testcenter-native-monitor-session')),actorBToken);
 mark('same-actor-replacement-run-restores-only-its-own-durable-answer');
 const commandErrorStart=errors.length;await configure('native-goto',0);
 monitor=await browser.newPage({viewport:{width:1280,height:850}});monitor.setDefaultTimeout(20000);monitor.on('pageerror',error=>errors.push('monitor: '+String(error)));
 monitor.on('request',r=>{if(new URL(r.url()).pathname==='/monitor/command')monitorWire.push({method:r.method(),body:r.postData(),hasNativeToken:!!r.headers().authtoken});});
 await monitor.goto(base+'/app/group-monitor/OWNED.AUTH?ui=original');await monitor.locator('input[name=name]').fill('native-monitor');await monitor.locator('[data-cy=login-user]').click();await monitor.locator('input[name=password]').fill(password);await monitor.locator('[data-cy=login-user]').click();await monitor.locator('[data-cy=gm-card-0]').getByRole('button',{name:'Gruppen-Monitor Starten',exact:true}).click();await monitor.waitForURL(/\/group-monitor\/OWNED.AUTH\/full(?:\?|$)/);
 const timedRow=monitor.locator('tc-test-session[data-test-id="9007199254740995"]');await timedRow.locator('mat-icon[data-mat-icon-name=timer_off] svg').waitFor();
 const allToggle=monitor.locator('[data-cy=GM_control_all_tests]').getByRole('switch');await allToggle.waitFor();if(await allToggle.getAttribute('aria-checked')==='true'&&await allToggle.isEnabled())await allToggle.click();
 for(const box of await monitor.locator('[data-cy=GM-tt-checkbox] input').all())if(await box.isEnabled())await box.uncheck();await timedRow.getByRole('checkbox').check();
 assert.equal(await timedRow.locator('[data-cy=gm-testlet-select]').count(),2);await timedRow.locator('[data-cy=gm-testlet-select]').nth(1).click();
 const beforeCancel=monitorWire.length;await monitor.locator('[data-cy=GM_jump_button]').click();await monitor.locator('#setTimer').waitFor();await monitor.getByRole('dialog').getByRole('button',{name:'Abbrechen',exact:true}).click();await monitor.locator('mat-dialog-container').waitFor({state:'detached'});assert.equal(monitorWire.length,beforeCancel);assert.equal(await input.inputValue(),'Same actor other run Ω');
 mark('real-goto-time-confirmation-cancel-preserves-the-running-player-and-sends-no-command');
 const gotoProduced=monitor.waitForResponse(r=>new URL(r.url()).pathname==='/monitor/command'&&r.request().method()==='PUT');await monitor.locator('[data-cy=GM_jump_button]').click();await monitor.locator('#setTimer').fill('5');await monitor.getByRole('dialog').getByRole('button',{name:'OK',exact:true}).click();assert.equal((await gotoProduced).status(),201);
 const gotoPacket=monitorWire.at(-1);assert.ok(gotoPacket.hasNativeToken);assert.ok(gotoPacket.body.includes('"testIds":[9007199254740995]'));const gotoBody=JSON.parse(gotoPacket.body);assert.equal(gotoBody.keyword,'goto');assert.deepEqual(gotoBody.arguments,['id','OWNED.OTHER.SECOND','| closed timeblock reopened - new remaining time 5']);
 await page.waitForURL(/\/native-test\/9007199254740995\/u\/2(?:\?|$)/);await input.waitFor();await page.frameLocator('iframe').locator('body[data-started=true]').waitFor();assert.equal(await input.inputValue(),'');
 const timer=page.locator('[data-cy=time-value]');await timer.waitFor();assert.match(await timer.innerText(),/Verbleibende Zeit: (?:4|5):[0-5]\d/);
 mark('real-native-goto-ack-opens-the-closed-target-block-with-the-authored-five-minute-reset');
 const desktopViewport = page.viewportSize();
 await page.setViewportSize({ width: 390, height: 844 });
 try {
   await page.evaluate(() => document.fonts.ready);
   const mobileToolbar = await page.locator('[data-cy=unit-screenheader]').evaluate(header => {
     const timer = header.querySelector('[data-cy=time-value]').getBoundingClientRect();
     const menu = header.querySelector('[data-cy=unit-menu]');
     const {left, right, top, height} = menu.getBoundingClientRect();
     const fullyVisible = timer.left >= 0 && timer.right <= innerWidth && left >= 0 && right <= innerWidth;
     return fullyVisible && [left + 3, right - 3].every(x => menu.contains(document.elementFromPoint(x, top + height / 2)));
   });
   assert.equal(mobileToolbar, true, 'The timer and progress button fit the mobile toolbar and both edges accept a pointer.');
 } finally {
   await page.setViewportSize(desktopViewport);
 }
 mark('timed-native-progress-control-fits-and-is-hittable-on-mobile');
 const saveGoto=page.waitForResponse(r=>/\/test\/9007199254740995\/unit\/OWNED.OTHER.SECOND\/response$/.test(new URL(r.url()).pathname)&&r.request().method()==='PUT'&&r.status()===201);await input.fill('Owned timed goto answer Ω');await saveGoto;
 const firstAnswer=await (await nativeOther('GET','/test/9007199254740995/unit/OWNED.UNIT/alias/OWNED.UNIT')).json();assert.equal(firstAnswer.dataParts.owned,'Same actor other run Ω');
 await page.reload();await page.waitForURL(/\/native-test\/9007199254740995\/u\/2(?:\?|$)/);await input.waitFor();await page.frameLocator('iframe').locator('body[data-started=true]').waitFor();assert.equal(await input.inputValue(),'Owned timed goto answer Ω');await timer.waitFor();assert.match(await timer.innerText(),/Verbleibende Zeit: (?:4|5):[0-5]\d/);
 mark('remote-goto-answer-and-restored-time-survive-reload-without-changing-the-other-unit');
 const terminalLogBefore=logCount('9007199254740995','command executed');await configure('native-remote-termination',1,'terminal-log-lost-ack');await page.evaluate(()=>{window.__remoteTerminatedFrame=document.querySelector('iframe');});
 const terminalLog=page.waitForResponse(r=>/\/test\/9007199254740995\/log$/.test(new URL(r.url()).pathname)&&r.request().method()==='PUT'&&r.status()===201&&r.request().postDataJSON()?.some(entry=>entry.key==='command executed'&&entry.content==='terminate lock'));void terminalLog.catch(()=>{});
 const terminateProduced=monitor.waitForResponse(r=>new URL(r.url()).pathname==='/monitor/command'&&r.request().method()==='PUT'&&r.request().postDataJSON()?.keyword==='terminate');await monitor.locator('[data-cy=GM_end_button]').click();await monitor.locator('[data-cy=dialog-confirm]').click();assert.equal((await terminateProduced).status(),201);
 await page.waitForURL(/\/native-start(?:\?|$)/);await otherCard.waitFor();assert.equal(await page.locator('iframe').count(),0);assert.equal(await page.evaluate(()=>window.__remoteTerminatedFrame.isConnected),false);assert.equal(await otherCard.getByRole('button').isDisabled(),true);
 mark('actual-monitor-finish-locks-the-running-native-test-and-returns-to-Source-starter');
 const starterViewport=page.viewportSize();
 try {
   await page.setViewportSize({width:390,height:844});
   const fits=await page.locator('app-native-starter').evaluate(starter=>{
     const width=document.documentElement.clientWidth;
     const cards=[...starter.querySelectorAll('tc-test-card')];
     return cards.length>=2 && cards.every(card=>
       ['mat-card','mat-card-header p','.number','mat-card-actions button'].every(selector=>{
         const bounds=card.querySelector(selector)?.getBoundingClientRect();
         return bounds && bounds.width>0 && bounds.left>=0 && bounds.right<=width;
       }));
   });
   assert.equal(fits,true,'Native booklet titles, numbers and buttons fit the narrow Starter.');
   assert.equal(await otherCard.getByRole('button').isDisabled(),true);
 } finally {
   await page.setViewportSize(starterViewport);
 }
 mark('native-starter-cards-and-disabled-action-fit-at-390-pixels');
 const starterLogo=page.getByRole('link',{name:'Gehe zur Startseite',exact:true}).locator('[data-cy=logo]');
 const logoTooltip=page.locator('.mat-mdc-tooltip.original-application-logo-tooltip');
 await starterLogo.hover();
 await logoTooltip.waitFor();
 assert.equal(await logoTooltip.innerText(),'Zur Startseite');
 await otherCard.hover();
 await logoTooltip.waitFor({state:'hidden'});
 mark('native-starter-logo-shows-and-dismisses-the-source-tooltip');
 assert.equal((await terminalLog).status(),201);assert.deepEqual(errors.slice(commandErrorStart),[]);
 const terminalAttempts=await testReceipts('native-remote-termination','log');assert.deepEqual(terminalAttempts.map(row=>row.status),[503,201]);assert.equal(terminalAttempts[0].backendStatus,201);assert.equal(terminalAttempts[0].deliveryId,terminalAttempts[1].deliveryId);assert.match(terminalAttempts[0].deliveryId,/^[a-f0-9-]{36}$/);assert.equal(terminalAttempts[0].body,terminalAttempts[1].body);assert.equal(logCount('9007199254740995','command executed'),terminalLogBefore+1);mark('real-terminal-log-lost-ack-retries-once-after-native-run-retirement-without-a-duplicate');
 mark('remote-termination-persists-its-command-executed-log-after-the-owned-starter-navigation');
 await monitor.close();monitor=undefined;
 await runNativeParticipantReviewSmoke({browser,base,password,out,mark,errors});
 await configure('starter-scroll',0);
 let scrollTest;
 for(const mode of ['participant','monitor']){
 const prefix=mode==='participant'?'native-starter':'native-monitor-starter';
 const entry=mode==='participant'?'native-start':'group-monitor',login=mode==='participant'?'native-scroll':'native-scroll-monitor',capture=mode==='participant'?'starter-scroll':'monitor-starter-scroll';
 const scrollPage=await browser.newPage({viewport:{width:1280,height:720}});scrollPage.setDefaultTimeout(20000);
 try{
  scrollPage.on('pageerror',error=>errors.push(String(error)));
  await scrollPage.bringToFront();await scrollPage.goto(base+'/app/'+entry+'?ui=original');await scrollPage.getByRole('textbox',{name:'Anmeldename',exact:true}).fill(login);await scrollPage.locator('[data-cy=login-user]').click();
  await scrollPage.getByLabel('Kennwort',{exact:true}).fill(password);await scrollPage.locator('[data-cy=login-user]').click();await scrollPage.locator('tc-test-card').last().waitFor();await scrollPage.evaluate(()=>document.fonts.ready);assert.equal(await scrollPage.locator('tc-test-card').count(),16);
  const scrollPosition=()=>scrollPage.locator('app-native-starter').evaluate(host=>{let outlet=host.parentElement;while(outlet&&!(outlet.scrollHeight>outlet.clientHeight&&/^(auto|scroll)$/.test(getComputedStyle(outlet).overflowY)))outlet=outlet.parentElement;const header=document.querySelector('[data-cy=header]').getBoundingClientRect();return {owned:!!outlet&&outlet!==document.body&&outlet!==document.documentElement,top:outlet?.scrollTop,documentTop:document.scrollingElement.scrollTop,headerTop:header.top,headerBottom:header.bottom};});
  const beforeScroll=await scrollPosition();assert.equal(beforeScroll.owned,true);assert.equal(beforeScroll.top,0);assert.equal(beforeScroll.documentTop,0);
  const down=scrollPage.getByRole('button',{name:'Unten geht es weiter'});await down.waitFor();await down.evaluate(button=>{button.addEventListener('click',event=>{window.__ownedStarterScrollTrusted=event.isTrusted;},{once:true});const outlet=document.querySelector('app-native-starter').parentElement;window.__ownedStarterScrollEnds=0;outlet.addEventListener('scrollend',()=>window.__ownedStarterScrollEnds++);});await scrollPage.screenshot({path:join(out,capture+'-before.png')});await down.click();
  await scrollPage.waitForFunction(()=>{let parent=document.querySelector('app-native-starter')?.parentElement;while(parent&&!(parent.scrollHeight>parent.clientHeight&&/^(auto|scroll)$/.test(getComputedStyle(parent).overflowY)))parent=parent.parentElement;return !!parent&&Math.abs(parent.scrollTop-300)<=1&&window.__ownedStarterScrollEnds>0;});
  const afterScroll=await scrollPosition();assert.equal(await scrollPage.evaluate(()=>window.__ownedStarterScrollTrusted),true);assert.ok(Math.abs(afterScroll.top-beforeScroll.top-300)<=1);assert.equal(afterScroll.documentTop,0);assert.equal(afterScroll.headerTop,beforeScroll.headerTop);assert.equal(afterScroll.headerBottom,beforeScroll.headerBottom);await scrollPage.screenshot({path:join(out,capture+'-after-300.png')});
  mark(prefix+'-real-scroll-button-moves-its-owned-list-300px-with-fixed-header');
  await scrollPage.mouse.move(800,500);await scrollPage.mouse.wheel(0,10000);await down.waitFor({state:'detached'});
  const lastScrollCard=scrollPage.locator(mode==='participant'?'[data-cy="booklet-OWNED.SCROLL.16"]':'[data-cy=gm-card-15]');const lastBox=await lastScrollCard.boundingBox();assert.ok(lastBox&&lastBox.y>=beforeScroll.headerBottom&&lastBox.y+lastBox.height<=720);assert.equal((await scrollPosition()).documentTop,0);await scrollPage.screenshot({path:join(out,capture+'-bottom.png')});
  mark(prefix+'-wheel-reaches-last-booklet-and-retires-the-bottom-hint');
  if(mode==='participant'){
  const scrollCreated=scrollPage.waitForResponse(r=>new URL(r.url()).pathname==='/test'&&r.request().method()==='PUT');await lastScrollCard.getByRole('button',{name:'Starten',exact:true}).click();const scrollReply=await scrollCreated;assert.equal(scrollReply.status(),201);scrollTest=(await scrollReply.text()).trim();assert.match(scrollTest,/^[1-9]\d*$/);assert.ok(BigInt(scrollTest)>9007199254740991n);await scrollPage.waitForURL(new RegExp('/native-test/'+scrollTest+'(?:/|$)'));
  const scrollPlayer=scrollPage.frameLocator('iframe');await scrollPlayer.locator('body[data-started=true]').waitFor();const scrollSaved=scrollPage.waitForResponse(r=>new URL(r.url()).pathname==='/test/'+scrollTest+'/unit/OWNED.UNIT/response'&&r.request().method()==='PUT'&&r.status()===201);await scrollPlayer.getByRole('textbox',{name:'Owned answer'}).fill('Owned last Starter booklet Ω');await scrollSaved;
  await writeFile(join(out,'starter-scroll.json'),JSON.stringify({before:beforeScroll,after:afterScroll,lastCard:lastBox,testId:scrollTest,trustedClick:true,answerSaved:true},null,2));
  mark(prefix+'-below-fold-last-booklet-starts-and-saves-through-the-real-player');
  }else{
   const snapshot=scrollPage.waitForResponse(r=>new URL(r.url()).pathname==='/monitor/group/OWNED.SCROLL.MONITOR/test-sessions'&&r.request().method()==='GET');await lastScrollCard.getByRole('button',{name:'Gruppen-Monitor Starten',exact:true}).click();await scrollPage.waitForURL(/\/group-monitor\/OWNED\.SCROLL\.MONITOR\/scroll16(?:\?|$)/);assert.equal((await snapshot).status(),200);assert.equal(await(await snapshot).text(),'[]',"The isolated Monitor group must not inherit the other group's Test");await scrollPage.locator('tc-group-monitor').waitFor();
   await writeFile(join(out,'monitor-starter-scroll.json'),JSON.stringify({before:beforeScroll,after:afterScroll,lastCard:lastBox,profile:'scroll16',realSessions:true,isolatedEmptyGroup:true},null,2));mark(prefix+'-below-fold-last-profile-opens-the-real-owned-monitor');
  }

 }catch(error){await scrollPage.screenshot({path:join(out,capture+'-failure.png')}).catch(()=>{});throw error;}finally{await scrollPage.close();}
 }


 }
 if(!starsOnly&&!capacityOnly&&!largeStateOnly&&!starsClosureOnly&&!geometryOnly){
 await runNativeBackgroundLockedSmoke({browser,base,file,out,password,mark,configure,release:async phase=>{server.send({nativeRelease:phase});return(await serverEvent('nativeReleased',phase)).released;},responseReceipts,serverMessages});
 await runNativeStartupRecoverySmoke({browser,base,file,out,password,mark,configure,release:async phase=>{server.send({nativeRelease:phase});return(await serverEvent('nativeReleased',phase)).released;},responseReceipts,serverMessages});
 }
 if(capacityOnly)await runNativeStarsCapacitySmoke({browser,base,file,out,mark,fixture:starsFixture,responseReceipts,configure});
 else if(starsFixture&&!starsClosureOnly){await runNativeStarsRecoverySmoke({browser,base,file,out,mark,fixture:starsFixture,responseReceipts,configure});await runNativeStarsCapacitySmoke({browser,base,file,out,mark,fixture:starsFixture,responseReceipts,configure});}
 if(largeStateOnly||!backgroundOnly&&!starsOnly&&!capacityOnly&&!starsClosureOnly&&!geometryOnly)await runNativeLargeStateSmoke({browser,base,out,password,mark,configure,responseReceipts});
 if(starsClosureOnly||!backgroundOnly&&!starsOnly&&!capacityOnly&&!largeStateOnly&&!geometryOnly)await runNativeStarsClosedRunsSmoke({browser,base,file,out,fixture:starsFixture,mark,configure,release:async phase=>{server.send({nativeRelease:phase});return(await serverEvent('nativeReleased',phase)).released;},responseReceipts,testWriteReceipts,serverMessages});
 if(geoGebraFixture){
   const geometryControls={browser,base,configure,responseReceipts,resourceReceipts,release:async phase=>{
     const after=serverMessages.length;
     server.send({nativeRelease:phase});
     return(await serverEvent('nativeReleased',phase,after)).released;
   },serverMessages};
   if(!rootZipOnly)await runNativeGeoGebraSmoke({...geometryControls,out,fixture:geoGebraFixture,mark,workerRestart:workerRestartOnly});
   if(!workerRestartOnly){
     const archiveOut=join(out,'root-zip');await mkdir(archiveOut,{recursive:true});
     await runNativeGeoGebraSmoke({...geometryControls,out:archiveOut,fixture:geoGebraFixture.rootZipFixture,mark:name=>mark('native-root-zip-'+name.replace(/^native-/,''))});
   }
 }
 assert.deepEqual(consoleErrors.filter(x=>/NG\d{4}|TypeError|ReferenceError|SyntaxError|Error retrieving icon/.test(x)),[]);
 assert.deepEqual(await hashSources(),sourceHashes);assert.deepEqual(await hashQualification(),qualificationHashes,'Participant harness and actual API build must remain unchanged during qualification');
 await writeFile(join(out,'result.json'),JSON.stringify({success:true,diagnosticOnly:backgroundOnly||starsOnly||capacityOnly||largeStateOnly||starsClosureOnly||geometryOnly,browser:browser.version(),checks,errors,resourceInputWitness,responseReceipts,commandReceipts,testWriteReceipts,resourceReceipts,monitorWire,wire,sourceHashes,qualificationHashes,scope:workerRestartOnly?'Targeted actual GeoGebra worker termination and automatic retry; excludes the full118native cohort and whole-project/visual qualification.':rootZipOnly?'Diagnostic11wholeZIPadministration+actualAspect/GeoGebra controls; excludes the other full native controls.':geometryOnly?'Diagnostic22geometryandwholeZIPcontrols; excludes the other full cohort controls.':starsClosureOnly?'Only official STARS56 closed-worker case; excludes existing92native cases.':largeStateOnly?'Diagnostic opaque native Verona large state and pressure controls; not an executed GeoGebra application.':capacityOnly?'Diagnostic native Original STARS capacity case only; excludes the prior82native cases.':starsOnly?'Diagnostic native Original STARS fixture; excludes the existing76native cases.':backgroundOnly?'Only background closure and startup recovery controls against owned production SQLite; excludes the prior70native cases.':'Local uncommitted full native UI path including official Original STARS56/28-to21/200-to201 against owned production native SQLite API, actual Source Starter card/controller/unit host; not whole-project/visual qualification.'},null,2));
completed=true;
}catch(error){await writeFile(join(out,'browser-input-diagnostic.json'),JSON.stringify({frames:await observeInputs()},null,2));if(monitor){await monitor.screenshot({path:join(out,'monitor-failure.png')}).catch(()=>{});await writeFile(join(out,'monitor-failure.html'),await monitor.content().catch(()=>''));}await page?.screenshot({path:join(out,'failure.png')}).catch(()=>{});const dom=await page?.content().catch(()=>'');if(dom)await writeFile(join(out,'failure.html'),dom);await writeFile(join(out,'failure.json'),JSON.stringify({error:String(error),checks,errors,consoleErrors,responseReceipts,commandReceipts,testWriteReceipts,resourceReceipts,monitorWire,wire,url:page?.url(),monitorUrl:monitor?.url()},null,2));throw error;}
finally{await browser?.close();if(server)await stopNativeSmokeServer(server);if(completed)await rm(scratch,{recursive:true,force:true});}

}
