import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createHash} from 'node:crypto';
import {access,mkdtemp,mkdir,readFile,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {chromium} from 'playwright';
import {PDFDocument} from 'pdf-lib';
import QRCode from 'qrcode';
import {bindNativeSmokeServerOwner,stopNativeSmokeServer} from './native-monitor-smoke-io.mjs';
import {raceWithSmokeDeadline} from './smoke-deadline.mjs';
import {createSmokeRouteFailureGate} from './smoke-route-failure-gate.mjs';
import {checkSortedAttachments} from './native-attachment-sort-smoke.mjs';
import {scopePath,pathFor,listPath,matchRow,seedAttachmentWorkspace,onWire,signInAttachmentActor,storedAttachmentFile} from './native-attachment-smoke-fixture.mjs';

const frontendRoot=resolve(process.env.UI_SMOKE_FRONTEND_ROOT||'.');
await access(join(frontendRoot,'dist/apps/web/browser/index.html'));
const scratch=await mkdtemp(join(tmpdir(),'owned-native-attachments-'));
const databaseFile=join(scratch,'owned.sqlite');
const failureArtifacts=process.env.UI_SMOKE_ARTIFACT_DIR?resolve(process.env.UI_SMOKE_ARTIFACT_DIR):scratch;
const artifacts=process.env.UI_SMOKE_ARTIFACT_DIR?join(failureArtifacts,'native-attachment-manager'):scratch;
await mkdir(artifacts,{recursive:true});
console.log(`owned_artifacts=${artifacts}`);
const schemaCache=resolve(process.env.FIRST_SLICE_XML_SCHEMA_CACHE||'.data/original-xml-schemas');
const password='Owned attachment monitor and participant password';
const ownedGroup='experimental-attachment-owned';
const manager={tenant:'demo-tenant',workspace:'owned-attachment',group:ownedGroup,label:'Eigene Gruppe Ω',person:'attach-own-person',login:'attach-own-manager'};
const reader={tenant:manager.tenant,workspace:manager.workspace,group:'owned-attachment-read',label:'Lesegruppe Ω',person:'attach-reader-person',login:'attach-reader-monitor'};
const foreign={tenant:'other-attachment-tenant',workspace:manager.workspace,group:ownedGroup,label:'Fremder Mandant Ω',person:'attach-foreign-person',login:'attach-foreign-manager'};
const routeBase=target=>'/app/attachment-manager/'+encodeURIComponent(target.group);
const overviewRoute=target=>routeBase(target)+'/attachment-overview';
const captureRoute=target=>routeBase(target)+'/capture-image';
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const overview=view=>view.locator('app-native-attachment-overview');
const sidebar=view=>overview(view).locator('mat-sidenav');
const markers=[],errors=[];
const mark=key=>{markers.push(key);console.log(`native_attachment_manager=${key}:passed`);};
let server,browser,base,rootToken,page;

async function request(path,{method='GET',token=rootToken,native=false,body,status=200}={}){
 const multiple=body instanceof FormData;
 const reply=await fetch(base+path,{method,signal:AbortSignal.timeout(15000),headers:{
  ...token?{[native?'AuthToken':'Authorization']:native?token:'Bearer '+token}:{},
  ...body===undefined||multiple?{}:{'Content-Type':'application/json'}},...body===undefined?{}:{body:multiple?body:JSON.stringify(body)}});
 assert.equal(reply.status,status,method+' '+path);
 return reply;
}
const json=async(path,options)=>(await request(path,options)).json();
const native=(path,token,options={})=>request(path,{...options,native:true,token});
const rows=target=>json(listPath(target),{native:true,token:target.token});
const canManage=target=>target!==reader;
const seed=scopes=>seedAttachmentWorkspace(scopes,{request,json,native,rows,password,canManage});
const signIn=(view,target)=>signInAttachmentActor(view,target,password,canManage);
const storedFile=id=>storedAttachmentFile(databaseFile,id);
const multipart=(bytes,fileName)=>{
 const body=new FormData();body.set('type','image');body.set('attachment',new Blob([bytes],{type:'image/png'}),fileName);
 return body;
};
async function seedReadOnlyPreview(target,bytes,fileName){
 const index=await json(scopePath(target)+'/attachments');
 const attachment=index.items.find(row=>row.groupKey===target.group&&row.variableId==='own-photo');assert.ok(attachment);
 await request(`${scopePath(target)}/attachments/${encodeURIComponent(attachment.attachmentId)}/files`,{method:'POST',status:201,body:{fileName,mediaType:'image/png',dataBase64:bytes.toString('base64')}});
}
async function goOverview(view,target,fromStarter=false){
 const loaded=onWire(view,'GET','/attachments/list');
 if(fromStarter&&canManage(target))await view.getByRole('button',{name:/Anhänge verwalten/iu}).click();
 else await view.goto(base+overviewRoute(target),{waitUntil:'domcontentloaded'});
 await view.waitForURL(url=>url.pathname===overviewRoute(target));
 assert.equal((await loaded).status(),200);
 await overview(view).locator('tr[mat-row]').last().waitFor();
 assert.equal(await overview(view).locator('tr[mat-row]').count(),3);
 assert.deepEqual(new Set(await overview(view).locator('.attachment-person').allTextContents()),new Set([target.personLabel]));
}
async function select(view,target,variable='own-photo'){
 await overview(view).locator('tr[mat-row]').filter({has:view.getByText(variable,{exact:true})}).getByRole('button',{name:target.personLabel,exact:true}).click();
 await sidebar(view).locator('tr').filter({hasText:'Variable:'}).getByText(variable,{exact:true}).waitFor();
}
async function verifyFile(target,fileId,token,expected){
 const reply=await native(pathFor(target.photo,'file')+'/'+encodeURIComponent(fileId),token);
 assert.match(reply.headers.get('cache-control'),/private, no-store/u);
 assert.equal(reply.headers.get('content-type'),'image/png');
 assert.deepEqual(Buffer.from(await reply.arrayBuffer()),expected);
 const persisted=storedFile(fileId);
 assert.equal(persisted?.media_type,'image/png');
 assert.deepEqual(Buffer.from(persisted.data_base64,'base64'),expected);
}
async function downloadFile(view,expected,fileName){
 const downloaded=view.waitForEvent('download');void downloaded.catch(()=>{});
 await sidebar(view).getByRole('link',{name:'Datei herunterladen',exact:true}).click();
 const file=await downloaded;
 if(fileName instanceof RegExp)assert.match(file.suggestedFilename(),fileName);
 else assert.equal(file.suggestedFilename(),fileName);
 assert.deepEqual(await readFile(await file.path()),expected);
}
async function verifyTemplate(view,token,item,all=false){
 const pending=onWire(view,'GET',all?'/attachments/pages':pathFor(item,'page'));
 const download=view.waitForEvent('download');void download.catch(()=>{});
 await sidebar(view).getByRole('button',{name:all?'Alle Seitenvorlagen herunterladen':'Seitenvorlage',exact:true}).click();
 const [reply,saved]=await Promise.all([pending,download]);
 assert.equal(reply.status(),200);assert.equal(reply.headers()['content-type'],'application/pdf');
 assert.match(reply.headers()['content-disposition'],all?/pages\.pdf/u:/pages\.zip/u);
 assert.match(reply.headers()['cache-control'],/private, no-store/u);
 assert.equal(new URL(reply.url()).searchParams.has('layout'),false);
 assert.equal(await reply.request().headerValue('AuthToken'),token);
 assert.equal(await reply.request().headerValue('Authorization'),null);
 assert.equal(saved.suggestedFilename(),'Anhänge.pdf');
 const bytes=await readFile(await saved.path());
 const pdf=await PDFDocument.load(bytes);assert.equal(pdf.getPageCount(),all?2:1);assert.equal(pdf.getCreator(),'IQB-Testcenter');
 await writeFile(join(artifacts,all?'all-templates.pdf':'selected-template.pdf'),bytes);
}

async function goCapture(view){
 await sidebar(view).getByRole('link',{name:'Seite aufnehmen',exact:true}).click();
 await view.waitForURL(url=>url.pathname===captureRoute(manager));
 await view.locator('#startAttachmentCameraButton').waitFor();
}
async function showOptions(view){
 const summary=view.getByText('Weitere Aufnahmeoptionen',{exact:true});
 if(!(await summary.evaluate(element=>element.parentElement.open)))await summary.click();
 await view.locator('#attachmentCaptureCode').waitFor();
}
async function resolveTarget(view,id,status){
 const pending=onWire(view,'GET','/attachment/'+encodeURIComponent(id)+'/data');
 await view.locator('#attachmentCaptureCode').fill(id);
 await view.locator('#resolveAttachmentCodeButton:enabled').click();
 assert.equal((await pending).status(),status);
}
async function scan(view,bytes,id){
 const pending=onWire(view,'GET','/attachment/'+encodeURIComponent(id)+'/data');
 await view.locator('#attachmentQrImageInput').setInputFiles({name:'owned-code.png',mimeType:'image/png',buffer:bytes});
 assert.equal((await pending).status(),200);
 await view.locator('#attachmentCaptureTarget').getByText(manager.personLabel,{exact:false}).waitFor();
 await view.locator('#attachmentQrImageInput:enabled').waitFor();
}
async function upload(view,token,item){
 const pending=onWire(view,'POST',pathFor(item,'file'));
 await view.locator('#uploadCapturedAttachmentButton:enabled').click();
 const reply=await pending;assert.equal(reply.status(),201);
 assert.equal(await reply.request().headerValue('AuthToken'),token);
 assert.match((await reply.request().headerValue('Content-Type'))??'',/^multipart\/form-data; boundary=/u);
 await view.getByText('Anhang hochgeladen.',{exact:true}).waitFor();
 assert.equal(await view.locator('#attachmentCapturePreview,#attachmentCaptureTarget').count(),0);
}
async function backToOverview(view){
 await view.locator('#backToAttachmentManager').click();
 await view.waitForURL(url=>url.pathname===overviewRoute(manager));
 await overview(view).locator('tr[mat-row]').last().waitFor();
}
async function waitForOwnedCamera(view){
 await view.waitForFunction(()=>{
  const video=document.querySelector('#attachmentCaptureVideo');
  return video?.videoWidth>0&&video.srcObject?.getVideoTracks().some(track=>track.readyState==='live');
 });
}
async function verifyEncodingTeardown(view,qr){
 await goCapture(view);await showOptions(view);await scan(view,qr,manager.photo.attachmentId);
 await view.locator('#startAttachmentCameraButton:enabled').click();await waitForOwnedCamera(view);
 const stream=await view.locator('#attachmentCaptureVideo').evaluateHandle(video=>video.srcObject);
 try{
  await view.evaluate(()=>{
   const canvas=document.querySelector('app-native-attachment-capture canvas');
   const encode=canvas.toBlob;
   canvas.toBlob=function(callback,...args){
    encode.call(this,blob=>{
     window.releaseOwnedAttachmentEncoding=()=>{
      canvas.toBlob=encode;callback(blob);delete window.releaseOwnedAttachmentEncoding;
     };
    },...args);
   };
  });
  await view.locator('#captureAttachmentFrameButton:enabled').click();
  await view.waitForFunction(()=>typeof window.releaseOwnedAttachmentEncoding==='function');
  await backToOverview(view);
  assert.ok(await stream.evaluate(media=>media.getTracks().every(track=>track.readyState==='ended')));
  await view.evaluate(()=>window.releaseOwnedAttachmentEncoding());
  await goCapture(view);
  assert.equal(await view.locator('#attachmentCaptureTarget,#attachmentCapturePreview').count(),0);
  await backToOverview(view);
 }finally{await stream.dispose();}
}

try{
 const api=pathToFileURL(resolve('apps/api/dist/apps/api/src/index.js')).href;
 const owner=new URL('./native-monitor-smoke-io.mjs',import.meta.url).href;
 server=spawn(process.execPath,['--input-type=module','-e',`
  import {createProductionApiServer} from ${JSON.stringify(api)};
  import {bindNativeSmokeServerOwner} from ${JSON.stringify(owner)};
  const server=await createProductionApiServer();bindNativeSmokeServerOwner(server);
  server.listen(0,'127.0.0.1',()=>process.send({port:server.address().port}));
 `],{cwd:frontendRoot,stdio:['ignore','ignore','inherit','ipc'],env:{...process.env,FIRST_SLICE_STORE:'sqlite',FIRST_SLICE_SQLITE_FILE:databaseFile,
  FIRST_SLICE_BOOTSTRAP_DEMO:'true',FIRST_SLICE_OPERATOR_AUTH_REQUIRED:'true',FIRST_SLICE_PROOF_OF_WORK_SCOPES:'',
  FIRST_SLICE_XML_SCHEMA_PROFILE:'original-19',FIRST_SLICE_XML_SCHEMA_CACHE:schemaCache,FIRST_SLICE_XML_SCHEMA_DOWNLOAD:'false',REQUIRE_LOGIN_PASSWORD:'false'}});
 const port=await raceWithSmokeDeadline(new Promise((done,reject)=>{
  server.once('message',message=>done(message.port));server.once('error',reject);server.once('exit',()=>reject(Error('Owned API exited before readiness.')));
 }),20000,()=>{throw Error('Owned attachment API startup timed out.');});
 base='http://127.0.0.1:'+port;
 rootToken=(await json('/api/v1/admin/auth/sign-in',{token:null,method:'POST',body:{username:'demo-admin',password:'demo-admin-password'}})).sessionToken;
 await request('/api/v1/platform/tenants',{method:'POST',status:201,body:{tenantKey:foreign.tenant,displayName:'Owned peer tenant'}});
 await seed([manager,reader]);await seed([foreign]);
 const originalUnit=await QRCode.toBuffer('owned uploaded page Ω',{width:224});
 const plainPhoto=await QRCode.toBuffer('owned read-only page Ω',{width:196});
 const foreignPhoto=await QRCode.toBuffer('owned foreign page Ω',{width:168});
 const fileName='Eigene Aufnahme Ω.png',readOnlyName='Lesedatei Ω.png';
 await seedReadOnlyPreview(reader,plainPhoto,readOnlyName);
 await native(pathFor(foreign.photo,'file'),foreign.token,{method:'POST',status:201,body:multipart(foreignPhoto,'Peer Ω.png')});
 const readOnlyOriginal=await rows(reader),foreignOriginal=await rows(foreign);
 const readOnlyFile=matchRow(readOnlyOriginal,'own-photo').attachmentFileIds[0],foreignFile=matchRow(foreignOriginal,'own-photo').attachmentFileIds[0];
 assert.ok(readOnlyFile&&foreignFile);
 await verifyFile(reader,readOnlyFile,reader.token,plainPhoto);
 await native(listPath(manager),null,{status:401});
 await native(listPath(manager),manager.personToken,{status:403});
 await native(listPath(manager),reader.token,{status:404});
 await native(pathFor(foreign.photo,'data'),manager.token,{status:404});
 await native(pathFor(foreign.photo,'file')+'/'+foreignFile,manager.token,{status:404});
 await native(pathFor(foreign.photo,'file')+'/'+foreignFile,manager.token,{method:'DELETE',status:404});
 await native(pathFor(reader.photo,'file'),reader.token,{method:'POST',status:403,body:multipart(plainPhoto,'denied.png')});
 await native(pathFor(reader.photo,'file')+'/'+readOnlyFile,reader.token,{method:'DELETE',status:403});
 await native('/attachments/pages',reader.token,{status:403});
 mark('real-person-role-and-same-group-other-tenant-denials');

 const headful=['1','true','yes','on'].includes(String(process.env.UI_SMOKE_HEADFUL||'').toLowerCase());
 browser=await chromium.launch({headless:process.env.CI==='true'&&!headful,
  ...process.env.UI_SMOKE_BROWSER_CHANNEL?{channel:process.env.UI_SMOKE_BROWSER_CHANNEL}:{},
  args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']});
 const context=await browser.newContext({viewport:{width:1280,height:844},permissions:['camera'],locale:'de-DE'});
 page=await context.newPage();page.setDefaultTimeout(15000);
 page.on('pageerror',error=>errors.push(String(error)));
 await page.goto(base+'/app/native-start/login',{waitUntil:'domcontentloaded'});
 const token=manager.token=await signIn(page,manager);
 await goOverview(page,manager,true);
 await select(page,manager,'source-audio');
 await sidebar(page).getByText('Dieser Anhang muss noch hinzugefügt werden.',{exact:true}).waitFor();
 assert.equal(await sidebar(page).getByRole('button',{name:'Seitenvorlage',exact:true}).count(),0);
 assert.equal(await sidebar(page).getByRole('link',{name:'Datei herunterladen',exact:true}).count(),0);
 await select(page,manager);
 await verifyTemplate(page,token,manager.photo);await verifyTemplate(page,token,manager.photo,true);
 mark('native-missing-audio-and-selected-all-pdf-templates');

 const workers=[];
 const watchWorker=worker=>workers.push(new Promise(done=>worker.once('close',done)));
 page.on('worker',watchWorker);
 await goCapture(page);await showOptions(page);
 await resolveTarget(page,manager.photo.attachmentId.replace(/^\d+/, '99999999'),404);
 await page.getByText('Der Anhang wurde nicht gefunden.',{exact:true}).waitFor();
 assert.equal(await page.locator('#attachmentCaptureTarget').count(),0);
 await resolveTarget(page,manager.audio.attachmentId,200);
 await page.getByText(/no camera-capture workflow/u).waitFor();
 assert.equal(await page.locator('#attachmentCaptureFileInput,#uploadCapturedAttachmentButton').count(),0);
 await page.locator('#attachmentQrImageInput').setInputFiles({name:'blank.png',mimeType:'image/png',buffer:await QRCode.toBuffer('blank',{width:224,color:{dark:'#ffffffff',light:'#ffffffff'}})});
 await page.getByText('No QR code was found in that image.',{exact:true}).waitFor();
 assert.equal(await page.locator('#attachmentCaptureTarget').count(),0);
 assert.equal(await page.locator('#attachmentCaptureCode').inputValue(),'');
 assert.equal(await page.locator('#resolveAttachmentCodeButton').isDisabled(),true);
 await page.locator('#attachmentQrImageInput:enabled').setInputFiles({name:'invalid.png',mimeType:'image/png',buffer:Buffer.from('not an image')});
 await page.waitForFunction(()=>{
  const notice=document.querySelector('#attachmentCaptureStatus[role="alert"]');
  return Boolean(notice?.textContent.trim())&&!notice.textContent.includes('No QR code was found in that image.');
 });
 assert.equal(await page.locator('#attachmentCaptureTarget').count(),0);
 const invert=await QRCode.toBuffer(manager.photo.attachmentId,{width:256,color:{dark:'#ffffffff',light:'#000000ff'}});
 await scan(page,invert,manager.photo.attachmentId);
 mark('unknown-unsupported-and-invalid-qr-recover-with-real-inverted-code');

 const manualCode=page.locator('#attachmentCaptureCode');
 await page.locator('#attachmentCaptureFileInput:enabled').waitFor();
 await manualCode.fill(matchRow(await rows(manager),'second-photo').attachmentId);
 await page.locator('#attachmentCaptureTarget').waitFor({state:'detached'});
 assert.equal(await page.locator('#attachmentCaptureFileInput,#uploadCapturedAttachmentButton').count(),0);
 await scan(page,invert,manager.photo.attachmentId);
 assert.equal(await manualCode.inputValue(),manager.photo.attachmentId);
 mark('editing-or-failing-to-scan-a-code-retires-previous-target');

 await page.locator('#attachmentCaptureFileInput:enabled').setInputFiles({name:fileName,mimeType:'image/png',buffer:originalUnit});
 await page.waitForFunction(()=>document.querySelector('#attachmentCapturePreview')?.naturalWidth===224);
 await upload(page,token,manager.photo);
 let selected=matchRow(await rows(manager),'own-photo');
 assert.equal(selected.attachmentFileIds.length,1);
 const uploadedId=selected.attachmentFileIds[0];
 await verifyFile(manager,uploadedId,token,originalUnit);
 mark('real-browser-file-upload-preserves-exact-stored-png');

 const qr=await QRCode.toBuffer(manager.photo.attachmentId,{width:256});
 await showOptions(page);await scan(page,qr,manager.photo.attachmentId);
 await page.locator('#startAttachmentCameraButton:enabled').click();
 await waitForOwnedCamera(page);
 const frame=page.locator('#captureAttachmentFrameButton:enabled');
 await frame.click();
 const preview=page.locator('#attachmentCapturePreview');await preview.waitFor();
 await page.waitForFunction(()=>document.querySelector('#attachmentCapturePreview')?.naturalWidth>0&&document.querySelector('#attachmentCaptureVideo')?.srcObject===null);
 const dimensions=await preview.evaluate(image=>({width:image.naturalWidth,height:image.naturalHeight}));
 assert.ok(Math.abs(dimensions.width-dimensions.height*210/297)<=1);
 assert.equal(await page.locator('#attachmentQrImageInput').count(),0);
 await page.locator('#retakeAttachmentCaptureButton').click();
 await page.waitForFunction(()=>!document.querySelector('#attachmentCapturePreview,#attachmentCaptureTarget')&&document.querySelector('#attachmentCaptureVideo')?.srcObject instanceof MediaStream);
 await showOptions(page);await scan(page,qr,manager.photo.attachmentId);await frame.click();
 await page.waitForFunction(()=>document.querySelector('#attachmentCapturePreview')?.naturalWidth>0);
 const cameraBytes=await preview.evaluate(async image=>[...new Uint8Array(await (await fetch(image.src)).arrayBuffer())]);
 const cameraPng=Buffer.from(cameraBytes);assert.equal(cameraPng.subarray(1,4).toString('ascii'),'PNG');
 await page.screenshot({path:join(artifacts,'camera-preview.png')});
 await upload(page,token,manager.photo);
 selected=matchRow(await rows(manager),'own-photo');
 assert.equal(selected.attachmentFileIds.length,2);
 const cameraId=selected.attachmentFileIds.find(id=>id!==uploadedId);assert.ok(cameraId);
 await verifyFile(manager,cameraId,token,cameraPng);
 mark('manual-camera-a4-retake-and-exact-stored-capture');

 await backToOverview(page);await verifyEncodingTeardown(page,qr);
 page.off('worker',watchWorker);
 await raceWithSmokeDeadline(Promise.all(workers),5000,()=>{throw Error('Owned capture workers survived leaving the route.');});
 assert.deepEqual(matchRow(await rows(manager),'own-photo').attachmentFileIds,selected.attachmentFileIds);
 mark('late-camera-encoding-and-stream-retire-with-capture-route');
 await page.reload({waitUntil:'domcontentloaded'});
 await overview(page).locator('tr[mat-row]').last().waitFor();await select(page,manager);
 const currentImage=sidebar(page).getByRole('img',{name:'Vorschau des Aufgabenanhangs'});
 await currentImage.waitFor();
 const fileOrder=selected.attachmentFileIds;
 const cameraFileName=/^attachment-capture-[0-9]+\.png$/u;
 const verifyDownloadFor=id=>id===uploadedId?downloadFile(page,originalUnit,fileName):downloadFile(page,cameraPng,cameraFileName);
 await verifyDownloadFor(fileOrder[0]);
 await sidebar(page).getByRole('button',{name:'Next instance from this image-attachment'}).click();
 await currentImage.waitFor();
 await verifyDownloadFor(fileOrder[1]);
 // Select the persisted file by position, then verify only that native file ID is deleted.
 if(fileOrder[1]!==uploadedId){
  await sidebar(page).getByRole('button',{name:'Previous instance from this image-attachment'}).click();
  await currentImage.waitFor();
 }
 const deletePath=pathFor(manager.photo,'file')+'/'+encodeURIComponent(uploadedId);
 const removed=onWire(page,'DELETE',deletePath);
 await sidebar(page).getByRole('button',{name:/Anhang löschen/iu}).click();
 const deleted=await removed;assert.equal(deleted.status(),200);
 assert.equal(await deleted.request().headerValue('AuthToken'),token);
 await page.getByText('Anhang gelöscht!',{exact:true}).waitFor();
 assert.equal((await native(deletePath,token,{status:404})).status,404);
 assert.equal(storedFile(uploadedId),undefined);
 assert.deepEqual(matchRow(await rows(manager),'own-photo').attachmentFileIds,[cameraId]);
 await verifyFile(manager,cameraId,token,cameraPng);
 mark('reload-preview-download-and-selected-file-delete-persist');

 const remainingPath=pathFor(manager.photo,'file')+'/'+encodeURIComponent(cameraId);
 const matchPreview=url=>url.pathname===remainingPath;
 const arrived=Promise.withResolvers(),release=Promise.withResolvers();
 const gate=createSmokeRouteFailureGate();
 const handler=gate.wrap('retired-attachment-preview',async route=>{
  const reply=await route.fetch();
  try{assert.equal(reply.status(),200);assert.deepEqual(await reply.body(),cameraPng);arrived.resolve();
   await release.promise;await route.fulfill({response:reply});
  }finally{await reply.dispose();}
 });
 let primary;
 await page.route(matchPreview,handler);
 const document=await page.evaluateHandle(()=>window.document);
 try{
  await select(page,manager);
  await raceWithSmokeDeadline(arrived.promise,10000,()=>{throw Error('Expected real held preview.');});
  await page.getByRole('link',{name:'Gehe zur Startseite',exact:true}).click();
  await page.waitForURL(url=>url.pathname==='/app/native-start/starter');
  await page.locator('app-native-account-menu button.account-button').click();
  await page.locator('[data-cy="logout-button"]').click();
  await page.getByRole('dialog').getByRole('button',{name:'Abmelden',exact:true}).click();
  foreign.token=await signIn(page,foreign);
  await goOverview(page,foreign,true);
  assert.equal(await document.evaluate(original=>original===window.document),true);
  await select(page,foreign);
  await sidebar(page).getByRole('img',{name:'Vorschau des Aufgabenanhangs'}).waitFor();
  await downloadFile(page,foreignPhoto,'Peer Ω.png');
  await native(remainingPath,foreign.token,{status:404});
  release.resolve();await gate.settle();gate.assertHealthy();
  assert.equal(await overview(page).getByText(manager.personLabel,{exact:true}).count(),0);
  assert.equal(await overview(page).getByRole('alert').count(),0);
  await downloadFile(page,foreignPhoto,'Peer Ω.png');
 }catch(error){primary=error;}
 finally{gate.beginCleanup();release.resolve();await gate.settle();await page.unroute(matchPreview,handler);await document.dispose();}
 const failure=gate.failure(primary);if(failure)throw failure;
 const readerContext=await browser.newContext({viewport:{width:390,height:844},locale:'de-DE'});
 page=await readerContext.newPage();page.setDefaultTimeout(15000);
 page.on('pageerror',error=>errors.push(String(error)));
 await page.goto(base+'/app/native-start/login',{waitUntil:'domcontentloaded'});
 reader.token=await signIn(page,reader);
 await goOverview(page,reader);
 const rowButton=overview(page).locator('tr[mat-row]').filter({has:page.getByText('own-photo',{exact:true})})
  .getByRole('button',{name:reader.personLabel,exact:true});
 await rowButton.waitFor();
 for(let tab=0;tab<24&&!await rowButton.evaluate(node=>document.activeElement===node);tab++){
  await page.keyboard.press('Tab');
 }
 assert.equal(await rowButton.evaluate(node=>document.activeElement===node),true);
 const tableViewport=overview(page).locator('.adminbackground');
 const tableBox=await tableViewport.boundingBox();
 const rowBox=await rowButton.boundingBox();
 assert.ok(tableBox&&rowBox&&rowBox.x>=tableBox.x);
 const initialX=await tableViewport.evaluate(node=>node.scrollLeft);
 const wheelDelta=Math.ceil(rowBox.x-tableBox.x+32);
 await page.mouse.move(tableBox.x+tableBox.width/2,tableBox.y+Math.min(150,tableBox.height/2));
 await page.mouse.wheel(wheelDelta,0);
 await page.waitForFunction(({start,delta})=>document.querySelector('.adminbackground').scrollLeft>=start+delta-2,
  {start:initialX,delta:wheelDelta});
 const scrolledX=await tableViewport.evaluate(node=>node.scrollLeft);
 const clippedLeft=(await rowButton.boundingBox()).x;
 const viewportInnerLeft=await tableViewport.evaluate(node=>node.getBoundingClientRect().left+node.clientLeft);
 assert.ok(clippedLeft<viewportInnerLeft);
 assert.equal(await rowButton.evaluate(node=>document.activeElement===node),true);
 const documentScroll=await page.evaluate(()=>[scrollX,scrollY]);
 await page.keyboard.press('Enter');
 await sidebar(page).getByRole('img',{name:'Vorschau des Aufgabenanhangs'}).waitFor();
 await downloadFile(page,plainPhoto,readOnlyName);
 assert.equal(await sidebar(page).getByRole('button',{name:/Anhang löschen/iu}).count(),0);
 assert.equal(await sidebar(page).getByRole('link',{name:'Seite aufnehmen',exact:true}).count(),0);
 assert.equal(await sidebar(page).getByRole('button',{name:'Seitenvorlage',exact:true}).count(),0);
 await native(remainingPath,reader.token,{status:404});
 await page.screenshot({path:join(artifacts,'read-only-preview-mobile.png')});
 const closePreview=sidebar(page).getByRole('button',{name:'Seiteleiste',exact:true});
 await closePreview.focus();
 await page.keyboard.press('Enter');
 await page.waitForFunction(()=>{
  const overview=document.querySelector('app-native-attachment-overview');
  const drawer=overview?.querySelector('mat-sidenav');
  const openedRow=overview?.querySelector('tr[aria-selected="true"] button.attachment-person');
  return openedRow===document.activeElement&&drawer&&!drawer.classList.contains('mat-drawer-animating')&&
   !drawer.classList.contains('mat-drawer-opened');
 });
 const focusedBox=await rowButton.boundingBox();
 const settledX=await tableViewport.evaluate(node=>node.scrollLeft);
 assert.ok(focusedBox.x>=tableBox.x+3&&focusedBox.x+focusedBox.width<=tableBox.x+tableBox.width-3,
  'Restored attachment label and focus outline should be visible inside the table viewport');
 const expectedX=scrolledX+clippedLeft-(viewportInnerLeft+4);
 assert.ok(settledX>0&&Math.abs(settledX-expectedX)<=2,
  'Only the necessary horizontal table distance should be restored');
 assert.deepEqual(await page.evaluate(()=>[scrollX,scrollY]),documentScroll);
 await page.screenshot({path:join(artifacts,'read-only-focus-restored-mobile.png')});
 mark('scrolled-mobile-attachment-restores-visible-keyboard-focus');
 await page.goto(base+captureRoute(reader),{waitUntil:'domcontentloaded'});
 await page.waitForURL(url=>url.pathname==='/app/native-start/dispatch'||url.pathname==='/app/native-start/starter');
 assert.equal(await page.locator('app-native-attachment-capture').count(),0);
 await verifyFile(foreign,foreignFile,foreign.token,foreignPhoto);
 assert.deepEqual(await rows(foreign),foreignOriginal);assert.deepEqual(await rows(reader),readOnlyOriginal);
 assert.deepEqual(errors,[]);
 mark('retired-actor-preview-and-mobile-read-only-remain-isolated');
 page=await browser.newPage({viewport:{width:1450,height:950},locale:'de-DE'});
 page.setDefaultTimeout(15000);
 page.on('pageerror',error=>errors.push(String(error)));
 await checkSortedAttachments(page,{base,seed,native,multipart,rows,signIn,photos:[plainPhoto,foreignPhoto,originalUnit],downloadFile,mark});
 assert.deepEqual(errors,[]);
 await writeFile(join(artifacts,'results.json'),JSON.stringify({verified:true,markers,ownedPng:{bytes:originalUnit.length,sha256:digest(originalUnit)},
  cameraPng:{bytes:cameraPng.length,sha256:digest(cameraPng),dimensions},retiredWorkers:workers.length,scopedFileDelete:{deletedFileId:uploadedId,retainedFileId:cameraId},
  fullLiveFacingOrOsVisibilityProven:false,fullOriginalParityProven:false},null,2));
}catch(error){
 await page?.screenshot({path:join(failureArtifacts,'failure.png')}).catch(()=>{});
 await writeFile(join(failureArtifacts,'failure.json'),JSON.stringify({error:String(error),markers,url:page?.url(),pageErrors:errors},null,2)).catch(()=>{});
 throw error;
}finally{
 await browser?.close();
 if(server)await stopNativeSmokeServer(server);
}
