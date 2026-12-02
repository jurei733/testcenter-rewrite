import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createServer} from 'node:http';
import {mkdtemp, mkdir, readFile, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {extname, join, relative, resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {chromium} from 'playwright';
import {originalBrowserSource, verifyOriginalBuild} from './original-browser-reference.mjs';
import {raceWithSmokeDeadline} from './smoke-deadline.mjs';
import {captureStableViewport} from './stable-viewport-capture.mjs';
import {compareScreenshots} from './exact-rgba-comparison.mjs';
import {narrowLoginPaintRegions,readLoginFooterVersion} from './native-login-footer-paint.mjs';

const readNarrowEntryLayout = page => page.evaluate(() => {
  const header = document.querySelector('[data-cy="header"], tc-header mat-toolbar').getBoundingClientRect();
  const footer = document.querySelector('footer').getBoundingClientRect();
  const welcome = document.querySelector('.welcome-section');
  const form = document.querySelector('.login-section form').getBoundingClientRect();
  const input = document.querySelector('.login-section form input');
  const field = input.getBoundingClientRect();
  const hit = document.elementFromPoint(field.left + field.width / 2, field.top + field.height / 2);
  const panel = welcome.getBoundingClientRect();
  const paragraphs = [...welcome.querySelectorAll('p')];
  const fragments = paragraphs.flatMap(paragraph => {
    const text = document.createRange();
    text.selectNodeContents(paragraph);
    return [...text.getClientRects()];
  });
  const outlet = document.querySelector('.native-login-outlet');
  return {
    headerBottom: header.bottom, footerTop: footer.top,
    formBeforeWelcome: form.bottom <= panel.top,
    fieldTop: field.top, fieldWidth: field.width,
    fieldVisible: field.left >= 0 && field.right <= innerWidth && field.top >= header.bottom && field.bottom <= footer.top,
    fieldHit: hit?.closest('mat-form-field') === input.closest('mat-form-field'),
    welcomeText: paragraphs.map(paragraph => paragraph.textContent.trim()),
    textFragments: fragments.length,
    clippedFragments: fragments.filter(rect => rect.left < panel.left - .5 || rect.right > panel.right + .5).length,
    horizontalOverflow: document.documentElement.scrollWidth > innerWidth || !!outlet && outlet.scrollWidth > outlet.clientWidth
  };
});

// Complete native viewports. Source is unchanged, with owned UI DTOs; the
// candidate uses its real protected API. This is no Source backend auth proof.
assert.equal(process.env.UI_SMOKE_HEADFUL, 'true');
assert.ok(!process.env.UI_SMOKE_BROWSER_CHANNEL);
assert.equal(process.env.ORIGINAL_PLAYER_REFERENCE_COMMIT, originalBrowserSource.commit);
const root = resolve(process.env.ORIGINAL_PLAYER_REFERENCE_ROOT);
const artifacts = resolve(process.env.UI_SMOKE_ARTIFACT_DIR);
const manifest = await verifyOriginalBuild(root);
await mkdir(artifacts, {recursive:true});
const scratch = await mkdtemp(join(tmpdir(), 'original-entry-paired-'));
const sourceServer = createServer(async (request, response) => {
  try {
    const pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
    const file = resolve(root, extname(pathname) ? '.'+pathname : 'index.html');
    if (relative(root,file).startsWith('..')) return response.writeHead(404).end();
    response.setHeader('content-type', ({'.html':'text/html','.js':'text/javascript','.css':'text/css',
      '.woff2':'font/woff2','.svg':'image/svg+xml','.png':'image/png'})[extname(file)]||'application/octet-stream');
    response.end(await readFile(file));
  } catch {response.writeHead(404).end();}
});
await new Promise(done=>sourceServer.listen(0,'127.0.0.1',done));
const sourceBase = 'http://127.0.0.1:'+sourceServer.address().port;
const module = pathToFileURL(resolve('apps/api/dist/apps/api/src/index.js')).href;
const apiServer = spawn(process.execPath,['--input-type=module','-e',
  'import{createProductionApiServer}from '+JSON.stringify(module)+';const server=await createProductionApiServer();'+
  "server.listen(0,'127.0.0.1',()=>process.send({port:server.address().port}));"+
  "process.once('SIGTERM',()=>server.close(()=>process.exit(0)));"],{
  stdio:['ignore','ignore','inherit','ipc'],env:{...process.env,PORT:'4310',FIRST_SLICE_STORE:'sqlite',
    FIRST_SLICE_SQLITE_FILE:join(scratch,'owned.sqlite'),FIRST_SLICE_BOOTSTRAP_DEMO:'true',
    FIRST_SLICE_OPERATOR_AUTH_REQUIRED:'true',FIRST_SLICE_PROOF_OF_WORK_SCOPES:''}
});
const apiClosed = new Promise(done=>apiServer.once('close',done));
const comparisons = {}, referenceReproducibility = {}, narrowLayout = {}, diagnostics = [], faultControls = [], errors = [], unknown = [], sourceWrites = [], candidateWrites = [];
let browser;
try {
  const port = await raceWithSmokeDeadline(new Promise((done,reject)=>{
    apiServer.once('message',message=>done(message.port));apiServer.once('error',reject);
    apiServer.once('exit',()=>reject(Error('Owned API exited before listening.')));
  }),20_000,()=>{throw Error('Owned API startup timed out.');});
  const base = 'http://127.0.0.1:'+port;
  const signIn = await fetch(base+'/api/v1/admin/auth/sign-in',{method:'POST',headers:{'content-type':'application/json'},
    body:JSON.stringify({username:'demo-admin',password:'demo-admin-password'})});
  assert.equal(signIn.status,200);const token = (await signIn.json()).sessionToken;
  browser = await chromium.launch({headless:false});
  for (const theme of ['Primar','Sekundar','Erwachsene']) {
    const settings = await fetch(base+'/api/v1/admin/application-settings',{method:'PATCH',
      headers:{authorization:'Bearer '+token,'content-type':'application/json'},body:JSON.stringify({themeName:theme})});
    assert.equal(settings.status,200);
    for (const [screen,width,height] of [['desktop',1280,720],['mobile',390,844],['toolbar-small',599,844],['toolbar-large',600,844]]) {
      const key = theme+'-'+screen;
      const captures = {};
      for (const kind of ['source','rewrite','source-repeat']) {
        const source = kind!=='rewrite';
        const context = await browser.newContext({viewport:{width,height},deviceScaleFactor:1,locale:'de-DE',timezoneId:'Europe/Berlin',serviceWorkers:'block'});
        const page = await context.newPage();await page.bringToFront();
        page.on('pageerror',error=>errors.push({key,kind,error:String(error)}));
        if (source) await context.route(sourceBase+'/api/**',async route=>{
          const request = route.request(), path = new URL(request.url()).pathname;
          let body;
          if (path==='/api/system/config') body={version:'Rewrite',customTexts:{},appConfig:{themeName:theme,appTitle:'IQB-Testcenter'},
            veronaPlayerApiVersionMin:2,veronaPlayerApiVersionMax:6,iqbStandardResponseTypeMin:1,iqbStandardResponseTypeMax:5,
            xmlSchemaVersions:{},bruteForceProtection:[],broadcastingServiceUri:'',fileServiceUri:'',passwordMinLength:0,passwordPattern:''};
          else if (path==='/api/sys-check-mode') body=false;
          else if (path==='/api/asset-assignments') body={};
          else if (path==='/api/assets') body=[];
          else if (path==='/api/session/login' && request.method()==='PUT') {
            sourceWrites.push({key,kind,path,body:request.postDataJSON()});
            return route.fulfill({status:400,contentType:'application/json',body:JSON.stringify({message:'Owned invalid credentials'})});
          } else {
            unknown.push({key,kind,path,method:request.method()});
            return route.fulfill({status:404,body:'{}'});
          }
          await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(body)});
        });
        else page.on('request',request=>{
          if(request.method()==='PUT'&&new URL(request.url()).pathname==='/session/login')
            candidateWrites.push({key,path:new URL(request.url()).pathname,body:request.postDataJSON()});
        });
        await page.goto(source?sourceBase+'/#/r/login':base+'/app/native-start/login',{waitUntil:'networkidle'});
        const login = source ? page : page.locator('app-native-participant-entry');
        const name = login.locator(source ? 'input[formcontrolname=name]' : 'input[name=name]');
        await name.waitFor();
        assert.equal(await name.inputValue(),'');
        assert.equal(await page.getByRole('button',{name:'Weiter',exact:true}).isDisabled(),true);
        const measure=()=>page.evaluate(()=>({viewport:[innerWidth,innerHeight],scroll:[scrollX,scrollY],
          document:[document.documentElement.scrollWidth,document.documentElement.scrollHeight],documentFocused:document.hasFocus(),
          active:[document.activeElement.tagName,document.activeElement.id,document.activeElement.getAttribute('type')],
          hover:[...document.querySelectorAll(':hover')].map(element=>[element.tagName,element.id]),
          inputs:[...document.querySelectorAll('input')].map(input=>[input.type,input.value.length,input.selectionStart,input.selectionEnd]),
          layout:[...document.querySelectorAll('.login-page,.login-section,.welcome-section,.help-box,form')]
            .map(element=>({box:element.getBoundingClientRect().toJSON(),scroll:[element.scrollLeft,element.scrollTop]}))}));
        const capture = async (phase,{hover}={})=>{
          console.log('entry_viewport_capture='+key+'/'+kind+'/'+phase);
          await page.bringToFront();await page.waitForFunction(()=>document.hasFocus());
          // Use the same trusted neutral pointer position in both documents.
          // Explicit hover cases move to their actual control after layout.
          await page.mouse.move(0,0);
          await page.evaluate(()=>document.fonts.ready);
          await page.waitForFunction(()=>[...document.images].every(image=>image.complete&&image.naturalWidth>0));
          await page.waitForFunction(()=>!document.querySelector('.mat-ripple-element:not(.mat-radio-persistent-ripple)')&&
            document.getAnimations().filter(animation=>animation.effect?.getComputedTiming().iterations!==Infinity)
              .every(animation=>!animation.pending&&(animation.playState==='finished'||animation.playState==='idle')));
          if(hover) {
            await page.locator(hover).hover();
            await page.waitForFunction(()=>document.getAnimations().filter(animation=>animation.effect?.getComputedTiming().iterations!==Infinity)
              .every(animation=>!animation.pending&&(animation.playState==='finished'||animation.playState==='idle')));
          }
          await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
          const result = await captureStableViewport(page,measure,join(artifacts,key+'-'+phase+'-'+kind+'.png'));
          const controls=await page.evaluate(()=>[...document.querySelectorAll('form button,mat-form-field,.mat-mdc-form-field-subscript-wrapper,.help-box,form,.login-section')].map(element=>{
            const rect=element.getBoundingClientRect(),style=getComputedStyle(element);
            return{tag:element.tagName,classes:element.className,text:element.textContent.trim(),
              bounds:[rect.x,rect.y,rect.width,rect.height],font:style.font,lineHeight:style.lineHeight,
              padding:style.padding,margin:style.margin,display:style.display,transform:style.transform,
              border:style.border,boxShadow:style.boxShadow,active:element===document.activeElement};
          }));
          diagnostics.push({key,phase,kind,geometry:result.geometry,controls,paint:result.paintDiagnostics});
          const id=key+'-'+phase;
          if(screen!=='desktop' && kind!=='source-repeat') {
            narrowLayout[id] ??= {};
            narrowLayout[id][kind] = {...await readNarrowEntryLayout(page), footerVersion:await readLoginFooterVersion(page)};
          }
          if(kind==='source') captures[phase]=result.bytes;
          else if(kind==='rewrite') {
            const layout = narrowLayout[id];
            const regions = layout ? narrowLoginPaintRegions(layout.source,layout.rewrite,width) : undefined;
            comparisons[id]=await compareScreenshots(page,captures[phase],result.bytes,regions);
          }
          else referenceReproducibility[id]=await compareScreenshots(page,captures[phase],result.bytes);
        };
        await capture('initial');
        if(kind==='rewrite' && (screen==='desktop' || screen==='mobile')) {
          const initial=await readFile(join(artifacts,key+'-initial-rewrite.png'));
          const layout = narrowLayout[key+'-initial'];
          const regions = layout ? narrowLoginPaintRegions(layout.source,layout.rewrite,width) : undefined;
          for(const [fault,selector,css] of layout ? [
            ['footer-link','#applicationPrivacyNoticeLink','transform:translateX(1px)!important']
          ] : [
            ['footer','#originalApplicationFooter','transform:translateY(-1px)!important'],
            ['welcome','.welcome-section','background:#ffd0ab!important'],
            ['submit','.login-submit','transform:translateX(1px)!important']
          ]) {
            assert.equal(await page.locator(selector).count(),1);
            const style=await page.addStyleTag({content:selector+'{'+css+'}'});
            let mutated;
            try {
              const result=await captureStableViewport(page,measure,join(artifacts,key+'-fault-'+fault+'.png'));
              mutated=await compareScreenshots(page,initial,result.bytes,regions);
              assert.ok(mutated.differingPixels>0,'A real '+fault+' paint defect must fail the complete viewport comparison.');
              if(regions) assert.ok(mutated.outsideExpectedRegions>0,'A footer link shift must fail outside the login and version text regions.');
            } finally {await style.evaluate(element=>element.remove());}
            const restored=await captureStableViewport(page,measure,join(artifacts,key+'-restored-'+fault+'.png'));
            const recovery=await compareScreenshots(page,initial,restored.bytes);
            assert.equal(recovery.differingPixels,0,'Removing the owned defect must restore the real candidate paint.');
            faultControls.push({key,fault,mutated,recovery});
          }
        }
        await page.keyboard.press('Tab');
        assert.equal(await page.evaluate(()=>document.activeElement.closest('a')?.getAttribute('aria-label')),
          'Gehe zur Startseite');
        await capture('logo-focus');
        await page.keyboard.press('Tab');
        // The narrow native layout places the input before the welcome section.
        if (source || width >= 900) await page.keyboard.press('Tab');
        assert.equal(await name.evaluate(element=>element===document.activeElement),true);
        await page.locator('.mat-mdc-tooltip-surface').waitFor({state:'detached'});
        await capture('name-focus');
        const missing='owned-missing-'+key.toLowerCase();
        const passwordSelector = source ? 'input[formcontrolname=pw]' : 'input[name=password]';
        const password = login.locator(passwordSelector);
        const submitName=async({keyboard=false}={})=>{
          const previous=await name.evaluateHandle(element=>element.closest('form'));
          const next = page.getByRole('button',{name:'Weiter',exact:true});
          await name.fill(missing);
          if(keyboard) {
            await next.click({trial:true});
            await name.press('Enter');
          } else await next.click();
          await password.waitFor();
          assert.equal(await previous.evaluate(element=>element.isConnected),false,
            'Name and password steps must use independent native forms, as the Original does.');
          await previous.dispose();
        };
        await submitName({keyboard:kind==='rewrite' && screen!=='desktop'});await capture('password');
        await capture('password-submit-hover',{hover:'form > button'});
        await password.evaluate(input=>input.dispatchEvent(new KeyboardEvent('keyup',{key:'A',modifierCapsLock:true,bubbles:true})));
        await page.getByText('Feststelltaste ist aktiviert!',{exact:true}).waitFor();
        await capture('caps-lock');
        await password.evaluate(input=>input.dispatchEvent(new KeyboardEvent('keyup',{key:'a',modifierCapsLock:false,bubbles:true})));
        await page.getByText('Feststelltaste ist aktiviert!',{exact:true}).waitFor({state:'detached'});
        await page.locator('mat-form-field button').click();
        await page.waitForFunction(selector=>document.querySelector(selector)?.getAttribute('type')==='text',
          passwordSelector);
        await capture('visibility');
        await capture('visibility-hover',{hover:'mat-form-field button'});
        const previousPasswordForm=await password.evaluateHandle(element=>element.closest('form'));
        await page.locator('.password-headline button').click();await name.waitFor();
        assert.equal(await previousPasswordForm.evaluate(element=>element.isConnected),false);
        await previousPasswordForm.dispose();
        assert.equal(await name.inputValue(),missing);await capture('back');
        await submitName();await password.fill('owned-invalid-password');
        await page.getByRole('button',{name:'Anmelden',exact:true}).click();await name.waitFor();
        await page.getByText('Anmeldedaten sind nicht gültig. Bitte noch einmal versuchen!',{exact:true}).waitFor();
        assert.equal(await name.inputValue(),'');await capture('invalid');
        await context.close();
      }
      console.log('paired_entry='+key+':captured');
    }
  }
  assert.equal(Object.keys(comparisons).length,120);assert.equal(Object.keys(referenceReproducibility).length,120);
  assert.equal(faultControls.length,12);
  assert.deepEqual(errors,[]);assert.deepEqual(unknown,[]);
  assert.equal(sourceWrites.length,72);assert.equal(candidateWrites.length,36);
  for(const key of new Set(candidateWrites.map(entry=>entry.key))) {
    const loginKey='owned-missing-'+key.toLowerCase();
    const expected = [{name:loginKey,password:''},{name:loginKey,password:''},{name:loginKey,password:'owned-invalid-password'}];
    assert.deepEqual(candidateWrites.filter(entry=>entry.key===key).map(entry=>entry.body), expected);
    for(const kind of ['source','source-repeat']) assert.deepEqual(sourceWrites.filter(entry=>entry.key===key&&entry.kind===kind).map(entry=>entry.body), expected);
  }
  assert.deepEqual(Object.entries(referenceReproducibility).filter(([,value])=>value.differingPixels),[],'Source must reproduce each complete entry viewport.');
  assert.equal(Object.keys(narrowLayout).length,90);
  const unexpectedPaint = [];
  for(const [id,pixels] of Object.entries(comparisons)) {
    const layout = narrowLayout[id];
    if(!layout) {
      if(pixels.differingPixels) unexpectedPaint.push({id, reason:'desktop', pixels});
      continue;
    }
    const {source,rewrite} = layout;
    assert.deepEqual(rewrite.welcomeText,source.welcomeText,`${id}: the welcome text must remain intact.`);
    assert.ok(rewrite.textFragments>0 && rewrite.clippedFragments===0 && source.clippedFragments>0 && !rewrite.horizontalOverflow,
      `${id}: narrow welcome text must fit without clipping or horizontal scrolling.`);
    assert.ok(rewrite.formBeforeWelcome && rewrite.fieldVisible && rewrite.fieldHit &&
      rewrite.fieldWidth>=source.fieldWidth && rewrite.fieldTop<=source.fieldTop,
      `${id}: the first credential field must remain reachable ahead of the welcome panel.`);
    assert.ok(rewrite.footerVersion.visible,`${id}: the entire version label must fit in the footer.`);
    if(rewrite.headerBottom!==source.headerBottom || rewrite.footerTop!==source.footerTop ||
      pixels.outsideExpectedRegions!==0) {
      unexpectedPaint.push({id, reason:'narrow header or footer', pixels});
    }
  }
  assert.deepEqual(unexpectedPaint,[], 'Desktop and narrow paint outside the responsive login and corrected short version must match Original exactly.');
} finally {
  await writeFile(join(artifacts,'entry-viewports.json'),JSON.stringify({source:originalBrowserSource,manifest,
    scope:'Unchanged Source frontend with owned UI DTOs; native candidate entry and real native session API. No Source backend authentication proof.',
    comparisons,referenceReproducibility,narrowLayout,diagnostics,faultControls,errors,unknown,sourceWrites,candidateWrites},null,2));
  await browser?.close();apiServer.kill('SIGTERM');
  await raceWithSmokeDeadline(apiClosed,10_000,()=>{apiServer.kill('SIGKILL');throw Error('Owned API shutdown timed out.');});
  await rm(scratch,{recursive:true,force:true});
  await new Promise(done=>sourceServer.close(done));await verifyOriginalBuild(root);
}
