import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createServer} from 'node:http';
import {mkdtemp,mkdir,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {extname,join,relative,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {chromium} from 'playwright';
import {originalBrowserSource,verifyOriginalBuild} from './original-browser-reference.mjs';
import {raceWithSmokeDeadline} from './smoke-deadline.mjs';
import {captureStableViewport} from './stable-viewport-capture.mjs';
import {measureStarterHorizontalLayout, prepareMixedStarterReference, qualifyStarterViewport,
  starterReferenceBooklet, uploadStarterReferenceBooklets} from './native-starter-reference-fixture.mjs';
import {compareScreenshots} from './exact-rgba-comparison.mjs';
import {waitForStarterScrollReadiness} from './starter-scroll-ready.mjs';

// Unchanged Source frontend with owned UI DTOs; real protected candidate API.
// These images are not evidence of Source backend authentication.
assert.equal(process.env.UI_SMOKE_HEADFUL,'true');
assert.ok(!process.env.UI_SMOKE_BROWSER_CHANNEL);
assert.equal(process.env.ORIGINAL_PLAYER_REFERENCE_COMMIT,originalBrowserSource.commit);
const root=resolve(process.env.ORIGINAL_PLAYER_REFERENCE_ROOT),artifacts=resolve(process.env.UI_SMOKE_ARTIFACT_DIR);
const manifest=await verifyOriginalBuild(root);
await mkdir(artifacts,{recursive:true});
const scratch=await mkdtemp(join(tmpdir(),'original-starter-assets-'));
// Reuse immutable pinned PNGs with deliberately different aspect ratios and Unicode names.
const ownedAssets={
  'global wide Ω.png':'IQB-Logo-2025.png',
  'global done.png':'login-illustration.png',
  'group companion.png':'code-input-illustration-kids.png',
  'login done ä.png':'bird-character-cool.png'
};
const profiles={
  global:{},
  group:{group:{starterCompanion:'group companion.png'}},
  login:{group:{starterCompanion:'group companion.png'},login:{starterCardDone:'login done ä.png'}},
  cleared:{}
};
const globalAssignments={starterCompanion:'global wide Ω.png',starterCardDone:'global done.png'};
const effective=profile=>({...globalAssignments,...profile.group,...profile.login});
const assetReads=[],imageFacts=[];
const sourceServer=createServer(async(request,response)=>{
  try {
    const pathname=decodeURIComponent(new URL(request.url,'http://localhost').pathname);
    if(pathname.startsWith('/fs/owned-starter-assets/')) {
      const name=pathname.slice('/fs/owned-starter-assets/'.length),file=ownedAssets[name];
      assert.ok(file,'Only owned immutable image fixtures may be served.');
      assetReads.push(name);response.setHeader('content-type','image/png');
      return response.end(await readFile(join(root,'assets/images',file)));
    }
    const file=resolve(root,extname(pathname)?'.'+pathname:'index.html');
    if(relative(root,file).startsWith('..'))return response.writeHead(404).end();
    response.setHeader('content-type',({'.html':'text/html','.js':'text/javascript','.css':'text/css',
      '.woff2':'font/woff2','.svg':'image/svg+xml','.png':'image/png'})[extname(file)]||'application/octet-stream');
    response.end(await readFile(file));
  }catch{response.writeHead(404).end();}
});
await new Promise(done=>sourceServer.listen(0,'127.0.0.1',done));
const sourceBase='http://127.0.0.1:'+sourceServer.address().port;
const module=pathToFileURL(resolve('apps/api/dist/apps/api/src/index.js')).href;
const apiServer=spawn(process.execPath,['--input-type=module','-e',
  'import{createProductionApiServer}from '+JSON.stringify(module)+';const server=await createProductionApiServer();'+
  "server.listen(0,'127.0.0.1',()=>process.send({port:server.address().port}));"+
  "process.once('SIGTERM',()=>server.close(()=>process.exit(0)));"],{
  stdio:['ignore','ignore','inherit','ipc'],env:{...process.env,PORT:'4310',FIRST_SLICE_STORE:'sqlite',
    FIRST_SLICE_SQLITE_FILE:join(scratch,'owned.sqlite'),FIRST_SLICE_BOOTSTRAP_DEMO:'true',
    FIRST_SLICE_OPERATOR_AUTH_REQUIRED:'true',FIRST_SLICE_PROOF_OF_WORK_SCOPES:''}
});
const apiClosed=new Promise(done=>apiServer.once('close',done));
const labels=['Alpha Booklet','Beta Booklet','Gamma Booklet'];
const defaultImages={starterCompanion:'bird-character-cool.png',starterCardDone:'bird-character-done.png'};
const actionTexts={booklet_starterStartTestButtonLabel:'Los geht’s',booklet_starterContinueTestButtonLabel:'Jetzt fortsetzen',
  booklet_starterLockedTestButtonLabel:'Teil abgeschlossen'};
const comparisons={},referenceReproducibility={},diagnostics=[],faultControls=[],errors=[],unknown=[],sourceWrites=[],candidateWrites=[];
let browser;
try {
  const port=await raceWithSmokeDeadline(new Promise((done,reject)=>{
    apiServer.once('message',message=>done(message.port));apiServer.once('error',reject);
    apiServer.once('exit',()=>reject(Error('Owned API exited before listening.')));
  }),20_000,()=>{throw Error('Owned API startup timed out.');});
  const base='http://127.0.0.1:'+port;let token;
  const api=async(path,body,method=body===undefined?'GET':'POST')=>{
    const response=await fetch(base+path,{method,headers:{...(token?{authorization:'Bearer '+token}:{}),
      ...(body===undefined?{}:{'content-type':'application/json'})},...(body===undefined?{}:{body:JSON.stringify(body)})});
    assert.ok(response.ok,'Owned setup HTTP '+response.status+': '+method+' '+path+(response.ok?'':': '+(await response.text()).slice(0,1200)));
    return response.status===204?null:response.json();
  };
  token=(await api('/api/v1/admin/auth/sign-in',{username:'demo-admin',password:'demo-admin-password'})).sessionToken;
  const operatorToken=token,fixtures={};
  for(const [originalName,file]of Object.entries(ownedAssets)) {
    const bytes=await readFile(join(root,'assets/images',file));
    const uploaded=await api('/api/v1/admin/application-assets',{originalName,mediaType:'image/png',dataBase64:bytes.toString('base64')});
    assert.equal(uploaded.applicationAsset.originalName,originalName);
    const downloaded=await fetch(base+'/api/v1/system/application-assets?originalName='+encodeURIComponent(originalName));
    assert.equal(downloaded.status,200);
    assert.match(downloaded.headers.get('content-disposition')??'',/^inline; filename="[\x20-\x21\x23-\x5b\x5d-\x7e]+"; filename\*=UTF-8''[^\s]+$/);
    assert.equal(decodeURIComponent(downloaded.headers.get('content-disposition').split("filename*=UTF-8''")[1]),originalName);
    assert.deepEqual(Buffer.from(await downloaded.arrayBuffer()),bytes);
  }
  for(const [state,profile]of Object.entries(profiles)) {
    const workspaceKey='paired-starter-assets-'+state,names=labels;
    await api('/api/v1/tenants/demo-tenant/workspaces',{workspaceKey,displayName:'Owned starter '+state});
    const workspace='/api/v1/tenants/demo-tenant/workspaces/'+workspaceKey;
    const loginName=workspaceKey;
    await uploadStarterReferenceBooklets(api,workspace,names);
    const texts=actionTexts;
    const assignments=values=>values?'<AssetAssignments>'+Object.entries(values).map(([slot,name])=>'<Asset slot="'+slot+'">'+name+'</Asset>').join('')+'</AssetAssignments>':'';
    await api(workspace+'/participant-roster',{rosterText:'<Testtakers xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:noNamespaceSchemaLocation="https://w3id.org/iqb/spec/testcenter-testtaker-xml/18.0"><Metadata/>'+
      (Object.keys(texts).length?'<CustomTexts>'+Object.entries(texts).map(([key,value])=>'<CustomText key="'+key+'">'+value+'</CustomText>').join('')+'</CustomTexts>':'')+
      '<Group id="reference" label="Reference">'+assignments(profile.group)+'<Login mode="run-hot-return" name="'+loginName+'">'+
      names.map((_,index)=>'<Booklet>'+starterReferenceBooklet(index)+'</Booklet>').join('')+assignments(profile.login)+'</Login></Group></Testtakers>'});
    const roster=await api(workspace+'/participant-roster');
    assert.deepEqual(roster.items.find(item=>item.loginKey===loginName).assetAssignments??{}, {...profile.group,...profile.login});
    await prepareMixedStarterReference(base,loginName);
    fixtures[state]={loginName,names,profile};
  }
  browser=await chromium.launch({headless:false});
  for(const theme of ['Primar','Sekundar','Erwachsene']) {
    await api('/api/v1/admin/application-settings',{themeName:theme},'PATCH');
    for(const [state,fixture]of Object.entries(fixtures))for(const [screen,width,height]of
      [['desktop',1280,720],['mobile',390,844],['toolbar-small',599,844],['toolbar-large',600,844]]) {
      const key=theme+'-'+state+'-'+screen,captures={};
      const expected=state==='cleared'?{}:effective(fixture.profile);
      await api('/api/v1/admin/application-settings',{assetAssignments:state==='cleared'?{}:globalAssignments},'PATCH');
      assert.deepEqual((await api('/api/v1/system/application-settings')).applicationSettings.assetAssignments,state==='cleared'?{}:globalAssignments);
      for(const kind of ['source','rewrite','source-repeat']) {
        const source=kind!=='rewrite';
        const context=await browser.newContext({viewport:{width,height},deviceScaleFactor:1,locale:'de-DE',timezoneId:'Europe/Berlin',serviceWorkers:'block'});
        const page=await context.newPage();await page.bringToFront();
        page.on('pageerror',error=>errors.push({key,kind,error:String(error)}));
        const auth={token:'owned-source-starter',displayName:'Reference/'+fixture.loginName,loginName:fixture.loginName,groupLabel:'Reference',flags:[],
          customTexts:actionTexts,viewSettings:{theme},claims:{test:fixture.names.map((label,index)=>({
            id:'reference-'+index,label,workspaceId:'1',description:'',type:'test',flags:{running:index===0,locked:index===1}})),
}};
        if(source)await context.route(sourceBase+'/api/**',async route=>{
          const request=route.request(),path=new URL(request.url()).pathname;let body;
          if(path==='/api/system/config')body={version:'Rewrite',customTexts:{},appConfig:{themeName:theme,appTitle:'IQB-Testcenter'},
            veronaPlayerApiVersionMin:2,veronaPlayerApiVersionMax:6,iqbStandardResponseTypeMin:1,iqbStandardResponseTypeMax:5,
            xmlSchemaVersions:{},bruteForceProtection:[],broadcastingServiceUri:'',fileServiceUri:'',passwordMinLength:0,passwordPattern:''};
          else if(path==='/api/sys-check-mode')body=false;
          else if(path==='/api/asset-assignments')body=Object.fromEntries(Object.entries(expected).map(([slot,name],index)=>[slot,{assetID:index+1,url:'owned-starter-assets/'+encodeURIComponent(name)}]));
          else if(path==='/api/assets')body=[];
          else if(path==='/api/session'&&request.method()==='GET')body=auth;
          else if(path==='/api/session/login'&&request.method()==='PUT'){
            assert.deepEqual(request.postDataJSON(),{name:fixture.loginName,password:''});sourceWrites.push({key,kind,path});body=auth;
          }else{unknown.push({key,kind,path,method:request.method()});return route.fulfill({status:404,body:'{}'});}
          await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(body)});
        });
        else page.on('request',request=>{
          const path=new URL(request.url()).pathname;
          if(request.method()!=='GET'&&(path.startsWith('/api/')||path.startsWith('/session')))candidateWrites.push({key,path,method:request.method()});
        });
        await page.goto(source?sourceBase+'/#/r/login':base+'/app/native-start/login',{waitUntil:'networkidle'});
        await page.locator(source?'input[formcontrolname=name]':'input[name=name]').fill(fixture.loginName);
        const signedIn=page.waitForResponse(response=>response.request().method()==='PUT'&&
          new URL(response.url()).pathname===(source?'/api/session/login':'/session/login'));
        await page.getByRole('button',{name:'Weiter',exact:true}).click();const response=await signedIn;
        assert.equal(response.status(),200,response.ok()?undefined:(await response.text()).slice(0,360));
        const nativeAssetUrls={};
        if(!source){
          const access=await response.json();
          assert.equal(access.loginName,fixture.loginName);
          assert.ok(access.token);assert.notEqual(access.token,operatorToken);
          const assignments=await fetch(base+'/asset-assignments',{headers:{AuthToken:access.token}});
          assert.equal(assignments.status,200);
          const nativeAssignments=await assignments.json();
          for(const [slot,name]of Object.entries(expected)) {
            const url=nativeAssignments[slot]?.url;
            assert.match(url,/^public\/uploaded_assets\/asset_[a-f0-9]{32}\.png$/);
            nativeAssetUrls[slot]=base+'/'+url;
            const bytes=await fetch(nativeAssetUrls[slot]);
            assert.equal(bytes.status,200);
            assert.deepEqual(Buffer.from(await bytes.arrayBuffer()),await readFile(join(root,'assets/images',ownedAssets[name])));
          }
          for(const slot of ['starterCompanion','starterCardDone']) {
            if(!expected[slot])assert.equal(nativeAssignments[slot],undefined);
          }
        }
        const starter=page.locator(source?'tc-starter':'app-native-starter');
        await starter.locator('mat-card').nth(2).waitFor();
        assert.deepEqual(await starter.locator('mat-card-header p').allTextContents(),fixture.names);
        assert.deepEqual(await starter.locator('mat-card button').evaluateAll(buttons=>buttons.map(button=>button.disabled)),
          [false,true,false]);
        assert.equal(await starter.locator('[data-cy="review-download"]').count(),0);
        const measure=()=>page.evaluate(()=>({viewport:[innerWidth,innerHeight],dpr:devicePixelRatio,windowScroll:[scrollX,scrollY],documentFocused:document.hasFocus(),
          active:[document.activeElement.tagName,document.activeElement.id],hover:[...document.querySelectorAll(':hover')].map(element=>[element.tagName,element.id]),
          layout:[...document.querySelectorAll('.intro,.cards,mat-card,.sentinel,.button-box,.scroll-button')].map(element=>({
            box:element.getBoundingClientRect().toJSON(),scroll:[element.scrollLeft,element.scrollTop]}))}));
        for(const phase of ['initial']) {
          console.log('starter_viewport_capture='+key+'/'+kind+'/'+phase);
          await page.bringToFront();await page.waitForFunction(()=>document.hasFocus());
          if(phase==='initial')await page.mouse.move(0,0);
          await page.evaluate(()=>document.fonts.ready);
          await page.waitForFunction(()=>[...document.images].every(image=>image.complete&&image.naturalWidth>0));
          const requiredImages=[['starterCompanion','companion-image'],['starterCardDone','done-image']].map(([slot,className])=>({className,
            url:expected[slot]?(source?sourceBase+'/fs/owned-starter-assets/'+encodeURIComponent(expected[slot]):nativeAssetUrls[slot]):
              new URL('assets/images/'+defaultImages[slot],source?sourceBase+'/':base+'/app/').href}));
          await page.waitForFunction(({selector,images})=>images.every(({className,url})=>{
            const image=document.querySelector(selector+' img.'+className);return image?.currentSrc===url&&image.complete&&image.naturalWidth>0;
          }),{selector:source?'tc-starter':'app-native-starter',images:requiredImages});
          const images=await starter.locator('img.companion-image, img.done-image').evaluateAll(images=>images.map(image=>({className:image.className,src:image.currentSrc,width:image.naturalWidth,height:image.naturalHeight})));
          assert.equal(images.length,2,'Companion and the locked-card decoration must both render.');
          for(const [slot,className]of [['starterCompanion','companion-image'],['starterCardDone','done-image']]) {
            const image=images.find(image=>image.className===className);assert.ok(image&&image.width>0&&image.height>0);
            if(expected[slot]) {
              const url=source?sourceBase+'/fs/owned-starter-assets/'+encodeURIComponent(expected[slot]):nativeAssetUrls[slot];
              assert.equal(image.src,url,'Render the effective scoped asset, including encoded Unicode names.');
            } else {
              assert.equal(image.src,new URL('assets/images/'+defaultImages[slot],source?sourceBase+'/':base+'/app/').href,
                'Clearing a global assignment must restore the actual default image.');
            }
          }
          imageFacts.push({key,kind,expected,images});
          let scrollReady;
          try{scrollReady=await waitForStarterScrollReadiness(page,source?'tc-starter':'app-native-starter');}
          catch(error){
            await writeFile(join(artifacts,key+'-'+kind+'-scroll-readiness-failure.json'),JSON.stringify({key,kind,evidence:error.starterScrollEvidence??null},null,2)).catch(()=>{});
            throw error;
          }
          const sentinelIntersecting=scrollReady.sentinelIntersecting;
          await page.waitForFunction(()=>!document.querySelector('.mat-ripple-element:not(.mat-radio-persistent-ripple)')&&
            document.getAnimations().filter(animation=>animation.effect?.getComputedTiming().iterations!==Infinity)
              .every(animation=>!animation.pending&&(animation.playState==='finished'||animation.playState==='idle')));
          await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
          const result=await captureStableViewport(page,measure,join(artifacts,key+'-'+phase+'-'+kind+'.png'));
          diagnostics.push({key,phase,kind,readiness:{sentinelIntersecting,scrollReady},geometry:result.geometry,paint:result.paintDiagnostics});
          if(kind==='source')captures[phase]={bytes:result.bytes,layout:await measureStarterHorizontalLayout(starter)};
          else if(kind==='rewrite'){
            const comparison=await compareScreenshots(page,captures[phase].bytes,result.bytes);
            const qualification=qualifyStarterViewport(comparison,captures[phase].layout,await measureStarterHorizontalLayout(starter));
            comparisons[key+'-'+phase]={...comparison,qualification};
          }else referenceReproducibility[key+'-'+phase]=await compareScreenshots(page,captures[phase].bytes,result.bytes);
          if(kind==='rewrite'&&state==='global'&&screen==='desktop') {
            for(const[fault,selector,css]of[
              ['companion-paint','app-native-starter .companion-image','opacity:0.5!important'],
              ['done-position','app-native-starter .done-image','transform:translateX(1px)!important']
            ]) {
              assert.equal(await page.locator(selector).count(),1);
              const style=await page.addStyleTag({content:selector+'{'+css+'}'});let mutation;
              try{
                const changed=await captureStableViewport(page,measure,join(artifacts,key+'-fault-'+fault+'.png'));
                mutation=await compareScreenshots(page,result.bytes,changed.bytes);
                assert.ok(mutation.differingPixels>0,'An actual '+fault+' defect must fail the complete comparison.');
              }finally{await style.evaluate(element=>element.remove());}
              const restored=await captureStableViewport(page,measure,join(artifacts,key+'-restored-'+fault+'.png'));
              const recovery=await compareScreenshots(page,result.bytes,restored.bytes);
              assert.equal(recovery.differingPixels,0);faultControls.push({key,fault,mutation,recovery});
            }
          }
        }
        await context.close();
      }
      console.log('paired_starter_assets='+key+':captured');
    }
  }
  assert.equal(Object.keys(comparisons).length,48);assert.equal(Object.keys(referenceReproducibility).length,48);
  assert.equal(imageFacts.length,144);assert.ok(assetReads.length>0);
  assert.equal(faultControls.length,6);
  assert.equal(sourceWrites.length,96);assert.equal(candidateWrites.length,48);
  assert.ok(candidateWrites.every(request=>request.path==='/session/login'&&request.method==='PUT'));
  assert.deepEqual(errors,[]);assert.deepEqual(unknown,[]);
  assert.deepEqual(Object.entries(referenceReproducibility).filter(([,v])=>v.differingPixels),[],'Source must reproduce every complete starter viewport.');
}finally{
  await writeFile(join(artifacts,'starter-asset-viewports.json'),JSON.stringify({source:originalBrowserSource,manifest,
    browserMode:'visible',browserVersion:browser?.version()??null,
    scope:'Unchanged Source frontend on owned UI DTOs; real protected candidate API. Source backend authorization not established.',
    comparisons,referenceReproducibility,diagnostics,faultControls,errors,unknown,sourceWrites,candidateWrites,assetReads,imageFacts},null,2));
  await browser?.close();apiServer.kill('SIGTERM');
  await raceWithSmokeDeadline(apiClosed,10_000,()=>{apiServer.kill('SIGKILL');throw Error('Owned API shutdown timed out.');});
  await rm(scratch,{recursive:true,force:true});await new Promise(done=>sourceServer.close(done));await verifyOriginalBuild(root);
}
