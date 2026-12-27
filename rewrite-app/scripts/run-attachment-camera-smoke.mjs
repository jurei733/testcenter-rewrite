import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createHash} from 'node:crypto';
import {access,mkdtemp,mkdir,readFile,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {basename,join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {chromium} from 'playwright';
import QRCode from 'qrcode';
import {createAttachmentQrCameraVideo} from './attachment-camera-fixture.mjs';
import {verifyMobileAttachmentUpload} from './mobile-attachment-upload.mjs';
import {listPath,matchRow,onWire,pathFor,seedAttachmentWorkspace,signInAttachmentActor,storedAttachmentFile} from './native-attachment-smoke-fixture.mjs';
import {bindNativeSmokeServerOwner,stopNativeSmokeServer} from './native-monitor-smoke-io.mjs';
import {raceWithSmokeDeadline} from './smoke-deadline.mjs';

const facing=process.env.UI_SMOKE_ATTACHMENT_CAMERA_FACING?.trim()||'rear';
assert.ok(['rear','front'].includes(facing),'Attachment camera facing must be rear or front.');
const frontendRoot=resolve(process.env.UI_SMOKE_FRONTEND_ROOT||'.');
await access(join(frontendRoot,'dist/apps/web/browser/index.html'));
const scratch=await mkdtemp(join(tmpdir(),`owned-native-attachment-${facing}-`));
const failureArtifacts=process.env.UI_SMOKE_ARTIFACT_DIR?resolve(process.env.UI_SMOKE_ARTIFACT_DIR):scratch;
const artifacts=join(failureArtifacts,`native-attachment-live-${facing}`);
await mkdir(artifacts,{recursive:true});
console.log(`owned_artifacts=${artifacts}`);
const database=join(scratch,'owned.sqlite');
const filmName=facing==='front'?'owned-front-camera.y4m':'owned-camera.y4m';
const film=join(scratch,filmName);
const schemaCache=resolve(process.env.FIRST_SLICE_XML_SCHEMA_CACHE||'.data/original-xml-schemas');
const password='Owned native attachment live monitor password';
const manager={tenant:'demo-tenant',workspace:'owned-live-attachment',group:'experimental-live-attachment',label:'Eigene Kamera-Gruppe Ω',
 person:'owned-live-photo-person',login:'owned-live-photo-monitor'};
const route='/app/attachment-manager/'+encodeURIComponent(manager.group);
const markers=[],errors=[];
const mark=key=>{markers.push(key);console.log(`native_attachment_live=${facing}/${key}:passed`);};
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
let server,browser,base,rootToken,page;

async function request(path,{method='GET',token=rootToken,native=false,body,status=200}={}){
 const reply=await fetch(base+path,{method,signal:AbortSignal.timeout(15000),headers:{
  ...token?{[native?'AuthToken':'Authorization']:native?token:'Bearer '+token}:{},...body===undefined?{}:{'Content-Type':'application/json'}},
  ...body===undefined?{}:{body:JSON.stringify(body)}});
 assert.equal(reply.status,status,method+' '+path);
 return reply;
}
const json=async(path,options)=>(await request(path,options)).json();
const native=(path,token,options={})=>request(path,{...options,native:true,token});
const rows=target=>json(listPath(target),{native:true,token:target.token});

async function observeRealCamera(view){
 // Read native video events and the rendered scan frame without substituting a
 // device, affecting the scanner or delaying a decoded frame.
 await view.evaluate(()=>{
  const video=document.querySelector('#attachmentCaptureVideo');
  const probe=window.ownedAttachmentCamera={streams:[],frames:[]};
  video.addEventListener('loadedmetadata',()=>{
   const stream=video.srcObject;
   if(!(stream instanceof MediaStream))return;
   probe.streams.push({stream,width:video.videoWidth,height:video.videoHeight,
    labels:stream.getVideoTracks().map(track=>track.label)});
  });
  const cameraStage=video.closest('.camera-stage');
  const record=()=>{
   const frame=cameraStage.querySelector('.scan-frame');
   if(!frame?.style.left)return;
   const current={left:frame.style.left,videoTransform:video.style.transform};
   if(!probe.frames.some(item=>item.left===current.left&&item.videoTransform===current.videoTransform))probe.frames.push(current);
  };
  const changes=new MutationObserver(record);
  changes.observe(cameraStage,{childList:true,subtree:true,attributes:true,attributeFilter:['style','class']});
  probe.finish=()=>{
   record();changes.disconnect();
   return {streams:probe.streams.map(({stream,width,height,labels})=>({width,height,labels,stopped:stream.getTracks().every(track=>track.readyState==='ended')})),
    scanFramePositions:probe.frames};
  };
 });
}
async function verifyCapturedPrintedQr(preview,code){
 const {modules}=QRCode.create(code,{errorCorrectionLevel:'M'});
 const samples=await preview.evaluate(({naturalWidth:width,naturalHeight:height},pattern)=>{
  const image=document.querySelector('#attachmentCapturePreview');
  const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
  const context=canvas.getContext('2d');context.drawImage(image,0,0);
  const pixels=context.getImageData(0,0,width,height).data;
  const offset=Math.round(20*height/297),square=Math.round(40*height/297),margin=4;
  let errors=0;
  for(let row=0;row<pattern.size;row++)for(let column=0;column<pattern.size;column++){
   const x=offset+Math.floor((column+margin+.5)*square/(pattern.size+margin*2));
   const y=offset+Math.floor((row+margin+.5)*square/(pattern.size+margin*2));
   const pixel=(y*width+x)*4;
   const dark=pixels[pixel]+pixels[pixel+1]+pixels[pixel+2]<3*128;
   if(dark!==Boolean(pattern.data[row*pattern.size+column]))errors++;
  }
  return {width,height,qrModules:pattern.size**2,mismatches:errors};
 },{size:modules.size,data:Array.from(modules.data)});
 assert.ok(samples.height>0&&Math.abs(samples.width-samples.height*210/297)<=1,'The captured camera frame must use the A4 page crop.');
 assert.equal(samples.mismatches,0,'The real camera canvas must contain the printed target QR at the expected side of the crop.');
 return samples;
}

try{
 const api=pathToFileURL(resolve('apps/api/dist/apps/api/src/index.js')).href;
 const owner=new URL('./native-monitor-smoke-io.mjs',import.meta.url).href;
 server=spawn(process.execPath,['--input-type=module','-e',`
  import {createProductionApiServer} from ${JSON.stringify(api)};
  import {bindNativeSmokeServerOwner} from ${JSON.stringify(owner)};
  const server=await createProductionApiServer();bindNativeSmokeServerOwner(server);
  server.listen(0,'127.0.0.1',()=>process.send({port:server.address().port}));
 `],{cwd:frontendRoot,stdio:['ignore','ignore','inherit','ipc'],env:{...process.env,FIRST_SLICE_STORE:'sqlite',FIRST_SLICE_SQLITE_FILE:database,
  FIRST_SLICE_BOOTSTRAP_DEMO:'true',FIRST_SLICE_OPERATOR_AUTH_REQUIRED:'true',FIRST_SLICE_PROOF_OF_WORK_SCOPES:'',
  FIRST_SLICE_XML_SCHEMA_PROFILE:'original-19',FIRST_SLICE_XML_SCHEMA_CACHE:schemaCache,FIRST_SLICE_XML_SCHEMA_DOWNLOAD:'false',REQUIRE_LOGIN_PASSWORD:'false'}});
 const port=await raceWithSmokeDeadline(new Promise((done,reject)=>{
  server.once('message',message=>done(message.port));server.once('error',reject);server.once('exit',()=>reject(Error('Owned API exited before readiness.')));
 }),20000,()=>{throw Error('Owned attachment API startup timed out.');});
 base='http://127.0.0.1:'+port;
 rootToken=(await json('/api/v1/admin/auth/sign-in',{token:null,method:'POST',body:{username:'demo-admin',password:'demo-admin-password'}})).sessionToken;
 const canManage=()=>true;
 await seedAttachmentWorkspace([manager],{request,json,native,rows,password,canManage});
 const target=manager.photo;
 const before=await rows(manager);
 const fixture=createAttachmentQrCameraVideo(target.attachmentId,{position:facing==='front'?'printed-front':'printed'});
 await writeFile(film,fixture,{flag:'wx'});
 mark('owned-native-attachment-address-and-deterministic-y4m');

 const headful=['1','true','yes','on'].includes(String(process.env.UI_SMOKE_HEADFUL||'').toLowerCase());
 browser=await chromium.launch({headless:process.env.CI==='true'&&!headful,
  ...process.env.UI_SMOKE_BROWSER_CHANNEL?{channel:process.env.UI_SMOKE_BROWSER_CHANNEL}:{},
  args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream',`--use-file-for-fake-video-capture=${film}`]});
 const context=await browser.newContext({viewport:{width:1280,height:844},permissions:['camera'],locale:'de-DE'});
 page=await context.newPage();page.setDefaultTimeout(15000);
 page.on('pageerror',error=>errors.push(String(error)));
 await page.goto(base+'/app/native-start/login',{waitUntil:'domcontentloaded'});
 const token=manager.token=await signInAttachmentActor(page,manager,password,canManage);
 const workers=[];
 const watchWorker=worker=>workers.push(new Promise(done=>worker.once('close',done)));
 page.on('worker',watchWorker);
 await page.getByRole('button',{name:/Anhänge verwalten/iu}).click();
 await page.waitForURL(url=>url.pathname===route+'/attachment-overview');
 await page.locator('app-native-attachment-overview tr[mat-row]').last().waitFor();
 await page.getByRole('link',{name:'Seite aufnehmen',exact:true}).click();
 await page.waitForURL(url=>url.pathname===route+'/capture-image');
 await page.locator('#startAttachmentCameraButton').waitFor();
 assert.equal(new URL(page.url()).search,'');
 assert.equal(await page.locator('#attachmentCaptureTarget,#attachmentCapturePreview').count(),0);
 await observeRealCamera(page);
 const lookupPath=pathFor(target,'data'),readRequests=[];
 page.on('request',req=>{
  const path=new URL(req.url()).pathname;
  if(req.method()==='GET'&&/^\/attachment\/[^/]+\/data$/u.test(path))readRequests.push(path);
 });
 const ownedLookup=onWire(page,'GET',lookupPath);
 await page.locator('#startAttachmentCameraButton').click();
 const lookedUp=await ownedLookup;
 assert.equal(lookedUp.status(),200);
 assert.equal(await lookedUp.request().headerValue('AuthToken'),token);
 assert.equal(await lookedUp.request().headerValue('Authorization'),null);
 await page.locator('#attachmentCaptureTarget').getByText(manager.personLabel,{exact:false}).waitFor();
 const preview=page.locator('#attachmentCapturePreview');
 await page.waitForFunction(()=>document.querySelector('#attachmentCapturePreview')?.naturalWidth>0&&document.querySelector('#attachmentCaptureVideo')?.srcObject===null);
 assert.deepEqual(readRequests,[lookupPath]);
 const camera=await page.evaluate(()=>window.ownedAttachmentCamera.finish());
 assert.ok(camera.streams.length>0&&camera.streams.every(stream=>stream.stopped));
 assert.ok(camera.streams.some(stream=>stream.width===1280&&stream.height===720&&stream.labels.some(label=>label.includes(filmName))),
  'Use Chromium’s real selected Y4M device, not the default fake video source.');
 const expectedScanLeft=(facing==='front'?210-18-44:18)/210*100;
 assert.ok(camera.scanFramePositions.some(frame=>Math.abs(parseFloat(frame.left)-expectedScanLeft)<.01&&
  frame.videoTransform===(facing==='front'?'scaleX(-1)':'')),
  `Expected ${facing} scan frame at ${expectedScanLeft}%, observed ${JSON.stringify(camera.scanFramePositions)}.`);
 const geometry=await verifyCapturedPrintedQr(preview,target.attachmentId);
 const captured=Buffer.from(await preview.evaluate(async image=>[...new Uint8Array(await (await fetch(image.src)).arrayBuffer())]));
 assert.equal(captured.subarray(1,4).toString('ascii'),'PNG');
 assert.equal(await page.locator('#attachmentQrImageInput').count(),0);
 await page.screenshot({path:join(artifacts,'automatic-capture-desktop.png')});
 await page.setViewportSize({width:390,height:844});
 await preview.waitFor();
 await page.screenshot({path:join(artifacts,'automatic-capture-mobile.png')});
 await page.setViewportSize({width:1280,height:844});
 mark('selected-device-corner-and-automatic-qr-to-a4-capture');

 const uploadPath=pathFor(target,'file');
 const upload=onWire(page,'POST',uploadPath);
 await page.locator('#uploadCapturedAttachmentButton:enabled').click();
 const uploaded=await upload;assert.equal(uploaded.status(),201);
 assert.equal(await uploaded.request().headerValue('AuthToken'),token);
 assert.equal(await uploaded.request().headerValue('Authorization'),null);
 assert.match(await uploaded.request().headerValue('Content-Type'),/^multipart\/form-data; boundary=/u);
 await page.getByText('Anhang hochgeladen.',{exact:true}).waitFor();
 assert.equal(await preview.count(),0);
 const after=await rows(manager),saved=matchRow(after,'own-photo');
 assert.equal(saved.attachmentId,target.attachmentId);assert.equal(saved.attachmentFileIds.length,1);
 assert.deepEqual(after.filter(row=>row.attachmentId!==target.attachmentId),before.filter(row=>row.attachmentId!==target.attachmentId));
 const id=saved.attachmentFileIds[0],filePath=uploadPath+'/'+encodeURIComponent(id);
 const stored=storedAttachmentFile(database,id);assert.equal(stored?.media_type,'image/png');
 assert.deepEqual(Buffer.from(stored.data_base64,'base64'),captured);
 const retrieved=await native(filePath,token);
 assert.equal(retrieved.headers.get('content-type'),'image/png');assert.match(retrieved.headers.get('cache-control'),/private, no-store/u);
 assert.deepEqual(Buffer.from(await retrieved.arrayBuffer()),captured);
 mark('only-scanned-target-performs-multipart-upload-and-exact-sqlite-write');

 await page.locator('#backToAttachmentManager').click();
 await page.waitForURL(url=>url.pathname===route+'/attachment-overview');
 page.off('worker',watchWorker);
 assert.ok(workers.length>0,'The actual live QR scanner must start an owned worker.');
 await raceWithSmokeDeadline(Promise.all(workers),5000,()=>{throw Error('Live QR workers survived leaving the capture route.');});
 await page.reload({waitUntil:'domcontentloaded'});
 const visibleRow=page.locator('app-native-attachment-overview tr[mat-row]').filter({has:page.getByText('own-photo',{exact:true})});
 const fileRead=onWire(page,'GET',filePath);
 await visibleRow.getByRole('button',{name:manager.personLabel,exact:true}).click();
 const previewRead=await fileRead;assert.equal(previewRead.status(),200);
 assert.equal(await previewRead.request().headerValue('AuthToken'),token);
 await page.getByRole('img',{name:'Vorschau des Aufgabenanhangs',exact:true}).waitFor();
 const downloadable=page.waitForEvent('download');void downloadable.catch(()=>{});
 await page.getByRole('link',{name:'Datei herunterladen',exact:true}).click();
 const downloaded=await downloadable;assert.match(downloaded.suggestedFilename(),/^attachment-capture-[0-9]+\.png$/u);
 assert.deepEqual(await readFile(await downloaded.path()),captured);
 assert.deepEqual(errors,[]);
 mark('same-owned-image-download-after-overview-reload');
 page.on('worker',watchWorker);
 const mobile=await verifyMobileAttachmentUpload({page,base,route,target,readRows:()=>rows(manager),artifacts});
 const retried=await native(uploadPath+'/'+encodeURIComponent(mobile.id),token);
 assert.deepEqual(Buffer.from(await retried.arrayBuffer()),mobile.expected);
 page.off('worker',watchWorker);
 await raceWithSmokeDeadline(Promise.all(workers),5000,()=>{throw Error('Mobile QR workers survived leaving the capture route.');});
 assert.deepEqual(errors,[]);
 mark('mobile-review-failed-upload-retry-and-visible-receipt');
 await writeFile(join(artifacts,'results.json'),JSON.stringify({verified:true,facing,markers,fixture:{name:filmName,bytes:fixture.length,sha256:sha(fixture)},
  actualSelectedDevices:camera.streams.map(({labels,...stream})=>({...stream,labels:labels.map(label=>basename(label))})),scanFramePositions:camera.scanFramePositions,
  geometry,image:{bytes:captured.length,sha256:sha(captured)},retiredWorkers:workers.length,onlyOwnedAttachmentId:target.attachmentId,
  mobileWidths:mobile.widths,oldOsVisibilityGateReplaced:false},null,2));
}catch(error){
 await page?.screenshot({path:join(failureArtifacts,'failure.png')}).catch(()=>{});
 await writeFile(join(failureArtifacts,'failure.json'),JSON.stringify({error:String(error),facing,markers,url:page?.url(),pageErrors:errors},null,2)).catch(()=>{});
 throw error;
}finally{
 await browser?.close();
 if(server)await stopNativeSmokeServer(server);
}
