import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {launchOwnedNativeParticipant,withOwnedNativeParticipantBrowser} from './native-participant-browser-fixture.mjs';
import {loadCurrentOriginalBookletConfigFixture as load} from './current-original-booklet-config-smoke.mjs';
import {checkNumberedNavigation} from './native-numbered-navigation-smoke.mjs';
import {checkReviewToolbar} from './native-review-toolbar-smoke.mjs';
const readJson=async url=>JSON.parse(await readFile(new URL(url,import.meta.url),'utf8'));
const manifest=await readJson('../test-fixtures/original-testcenter/corpus.json');
const expected=await readJson('./fixtures/original-booklet-browser-options.json');
const source=manifest.currentOriginalBookletConfigPackage;
const originalView=index=>({...expected.defaultView,...expected.views[index]});
assert.equal(source.sourceCommit,expected.original);
const booklets=new Map([...manifest.booklets,...manifest.systemBooklets,...source.currentBookletOverrides].map(row=>[row.bookletKey,row]));
const selected=await Promise.all(source.bookletKeys.map(async (key,i)=>({number:i+1,key,bytes:await load(booklets.get(key))})));
assert.equal(selected.length,56);
const tenantKey='replay-f22-original-options';
const workspaceKey='native';
async function inputs() {
  const files=[['verona-player-simple-6.0.html',await load(source.player),'text/html']];
  for(const [index,[fixture,,sha256]] of source.units.entries()) files.push([`CY_Unit${100+index}.xml`,await load({fixture,sha256,encoding:'base64'}),'application/xml']);
  for(const row of selected)files.push([`CY_Bklt_BkltConfig_${row.number}.xml`,row.bytes,'application/xml']);
  const roster=(await load(source.roster)).toString('utf8');
  files.push(['CY_Logins_BkltConfig.xml',Buffer.from(roster),'application/xml']);
  return files;
}
async function seed({services}) {
  const scope={tenantKey,workspaceKey};
  await services.platform.createTenant({tenantKey,displayName:'Owned official config replay'});
  await services.platform.createWorkspace({...scope,displayName:'Owned native config'});
  for(const [fileName,bytes,mediaType] of await inputs()){
    await services.contentIntake.uploadWorkspaceFile({...scope,fileName,sourceDocument:bytes.toString('utf8'),mediaType});
  }
}
const viewSelectors={header:'[data-cy=header]',unitHeader:'[data-cy=unit-screenheader]',toolbarLabel:'[data-cy=unit-title]',unitMenu:'[data-cy=unit-menu]',unitBackward:'[data-cy=unit-navigation-backward]',unitForward:'[data-cy=unit-navigation-forward]',unitLabel:'[data-cy=unit-navigation-label]',pageBackward:'[data-cy=page-navigation-backward]',pageForward:'[data-cy=page-navigation-forward]',pageLabel:'[data-cy=page-navigation-label]',timer:'[data-cy=time-value]',menu:'[data-cy=toolbar-right] .menu-button',player:'iframe.unitHost',locked:'[data-cy=info-blocktime-is-up]'};
function describe(page){
  return page.evaluate(selectors=>Object.fromEntries(Object.entries(selectors).map(([field,selector])=>{
    const el=document.querySelector(selector);
    if(!el)return [field,{present:false}];
    const rect=el.getBoundingClientRect();
    const visible=!!(rect.width&&rect.height)&&getComputedStyle(el).visibility!=='hidden';
    return [field,{present:true,visible,disabled:!!(el.disabled||el.getAttribute('aria-disabled')==='true'),
      text:(field==='player'?el.title:el.innerText)?.trim().replace(/\s+/gu,' ').replace(/\b\d+:\d\d\b/gu,'[Zeit]')??'',links:[...el.querySelectorAll('mat-icon')].map(icon=>icon.getAttribute('data-mat-icon-name')).filter(Boolean)}];
  })),viewSelectors);
}
async function optionMenu(page) {
  const button=page.locator(viewSelectors.menu);
  if(!await button.isVisible())return {fullscreen:false,reload:false};
  await button.click();
  const value={fullscreen:await page.locator('[data-cy=fullscreen]').isVisible(),reload:await page.locator('[data-cy=reloadPage]').isVisible()};
  await page.keyboard.press('Escape');
  return value;
}

// The rewrite also labels the unit iframe for assistive technology.
function viewWithoutFrameTitle(view) {
  const {text, ...player}=view.player;
  return {...view,player};
}
async function run({browser,base}) {
  for(const {number,key} of selected){
    const context=await browser.newContext({viewport:{width:1280,height:900},locale:'de-DE'});
    try {
      const page=await context.newPage();
      await page.addInitScript(()=>window.addEventListener('message',({source,data})=>{
        if(source===document.querySelector('iframe.unitHost')?.contentWindow && data?.type==='vopStateChangedNotification' && Array.isArray(data.playerState?.validPages))
          window.bookletPageState={pages:data.playerState.validPages.map(({id,label})=>({id,label})),currentPage:data.playerState.currentPage};
      }));
      const actor=await launchOwnedNativeParticipant(page,base,source.roster.loginPrefix+number,source.roster.password,key.toUpperCase());
      const prefix='/app/native-test/'+actor.id+'/u/';
      await page.waitForURL(url=>url.pathname===prefix+'1');
      if(number===2) {
        await page.locator('[data-cy=dialog-title]').filter({hasText:'Vollbild'}).waitFor();
        await page.getByRole('button',{name:'Nein',exact:true}).click();
      }
      await page.waitForFunction(()=>window.bookletPageState);
      await page.locator('.loading-overlay').waitFor({state:'hidden'});
      if(number===1)assert.equal(await page.getByRole('dialog').count(),0);
      if(number===3||number===4){
        await page.locator(viewSelectors.unitForward).click();
        await page.waitForURL(url=>url.pathname===prefix+'2');
        await page.goBack();
        await page.waitForURL(url=>url.pathname===prefix+(number===3?'1':'2'));
      }
      const reference=expected.cases[number];
      if(reference){
        assert.deepEqual(await page.evaluate(()=>window.bookletPageState),reference.firstPlayerState);
        for(const [i,width] of [1280,390].entries()){
          await page.setViewportSize({width,height:900});
          const observed={...await describe(page),menuControls:await optionMenu(page)};
          assert.deepEqual(viewWithoutFrameTitle(observed),originalView(reference.views[i]),'Booklet '+number+' at '+width);
        }
        const forward=page.locator(viewSelectors.unitForward);
        assert.equal(await forward.isVisible() && await forward.isEnabled(),reference.sameUnit!==null);
        if(reference.sameUnit!==null){
          await forward.click();
          if(!reference.sameUnit) await page.waitForURL(url=>url.pathname===prefix+'2');
          else await page.locator('[data-cy=deny-navigation-message]').waitFor();
          assert.equal(new URL(page.url()).pathname===prefix+'1',reference.sameUnit);
          if(number===36){
            // LIST is populated by the newly loaded player after its page notification.
            await page.locator(viewSelectors.pageLabel).filter({hasText:'Teilaufgabe'}).waitFor();
            await page.locator(viewSelectors.pageForward).waitFor();
            assert.ok(await page.locator(viewSelectors.pageForward).isEnabled());
          }
          if(reference.afterForward!==undefined){
            await page.frameLocator('iframe.unitHost').locator('[data-cy="TestController-radio1-Aufg1"]').waitFor();
            await page.locator(viewSelectors.pageLabel).filter({hasText:'Teilaufgabe 1/2'}).waitFor();
            assert.deepEqual(viewWithoutFrameTitle({sameUnit:false,...await describe(page)}),originalView(reference.afterForward));
          }
        }
      }
      console.log('Original booklet '+number+' passed');
    } finally {await context.close();}
  }
}
await withOwnedNativeParticipantBrowser({scenario:'original-booklet-options',seed,run});
const publishedPlayer = await load(source.player);
await checkNumberedNavigation(publishedPlayer);
await checkReviewToolbar(publishedPlayer);
