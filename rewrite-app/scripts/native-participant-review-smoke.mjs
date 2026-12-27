import assert from 'node:assert/strict';
import {join} from 'node:path';
import {writeFile} from 'node:fs/promises';
import {waitForFiniteDocumentAnimations} from './finite-animation-ready.mjs';

// Participant CSV uses a column for each category still present. A missing
// page is an unquoted null. An empty Unit for a booklet is a quoted string.
function checkReviewBytes(csv, records, categories) {
 const columns = ['groupname','loginname','code','bookletname','unitname','priority',
  ...categories.map(key => 'category_' + key), 'reviewtime','page','pagelabel',
  'originalUnitId','userAgent','reviewer','entry','unitlabel','bookletlabel'];
 const quoted = value => value == null ? '' : '"' + String(value).replaceAll('"','""') + '"';
 const lines = [columns.map(quoted).join(';')];
 for (const record of records) {
  assert.deepEqual(Object.keys(record), columns);
  lines.push(columns.map(key => quoted(typeof record[key] === 'boolean' ?
   String(record[key]).toUpperCase() : record[key])).join(';'));
 }
 assert.equal(csv, '\uFEFF' + lines.join('\n'));
}

/** Actual native Trial/Review entry, original components and production API.
 * No intercepted responses, component state assignment or forced clicks. */
export async function runNativeParticipantReviewSmoke({browser,base,password,out,mark,errors}){
 const evidence=[];
 for(const [mode,width]of [['trial',1280],['review',390]]){
  const context=await browser.newContext({viewport:{width,height:width===1280?850:844},locale:'de-DE'}),page=await context.newPage();
  page.setDefaultTimeout(20000);page.on('pageerror',error=>errors.push(String(error)));
  const prefix='native-review-'+mode+'-'+width;
  const panel=page.locator('tc-review-panel'),comment=panel.locator('[data-cy=comment-diag-comment]');
  const settled=async()=>{await page.waitForFunction(()=>!document.querySelector('mat-sidenav.mat-drawer-animating'));await waitForFiniteDocumentAnimations(page);};
  const closed=async()=>{await page.waitForFunction(()=>!document.querySelector('mat-sidenav.mat-drawer-opened'));await settled();};
  const open=async()=>{await page.locator('[data-cy=send-comments]').click();await page.locator('mat-sidenav.mat-drawer-opened').waitFor();await panel.waitFor();await settled();};
  const shownList=()=>panel.getByRole('heading',{name:'Kommentarübersicht',exact:true}).waitFor();
  const showList=async()=>{
   if(!await panel.getByRole('heading',{name:'Kommentarübersicht',exact:true}).isVisible()){
    await panel.locator('[data-cy=comment-toolbar-show-list]').click();
    assert.equal(await panel.getByRole('button',{name:'Neuer Kommentar',exact:true})
      .evaluate(button=>button===document.activeElement),true,'Switching the panel view keeps focus on an enabled action.');
   }
   await shownList();
  };
  const chooseClassification=async()=>{
   await panel.locator('[data-cy=comment-diag-priority1] input[type=radio]').check();
   await panel.locator('[data-cy=comment-diag-cat-tech] input[type=checkbox]').check();
   await panel.locator('[data-cy=comment-diag-cat-content] input[type=checkbox]').check();
  };
  const listReply=async(path,token)=>{
   const response=await page.request.get(base+path,{headers:{AuthToken:token}});assert.equal(response.status(),200);return response.text();
  };
  try{
   await page.goto(base+'/app/native-start?ui=original');await page.getByRole('textbox',{name:'Anmeldename',exact:true}).fill('native-review-'+mode);await page.locator('[data-cy=login-user]').click();
   await page.getByLabel('Kennwort',{exact:true}).fill(password);
   const challenge=page.waitForResponse(response=>new URL(response.url()).pathname==='/session/challenge'&&response.request().method()==='POST');void challenge.catch(()=>{});
   const signed=page.waitForResponse(response=>new URL(response.url()).pathname==='/session'&&response.request().method()==='PUT');void signed.catch(()=>{});
   await page.locator('[data-cy=login-user]').click();
   const [issued,accepted]=await Promise.all([challenge,signed]);assert.equal(issued.status(),200);assert.equal(accepted.status(),200);
   const identity=await accepted.json();assert.ok(identity.token);assert.equal(identity.loginName,'native-review-'+mode);
   assert.equal(identity.claims.test.find(claim=>claim.id==='OWNED.BROWSER')?.flags.locked,false,'The isolated Review actor must have an unlocked native assignment');
   if(mode==='trial')assert.equal(await page.locator('[data-cy=review-download]').count(),0);
   await page.locator('[data-cy="booklet-OWNED.BROWSER"]').getByRole('button',{name:'Starten',exact:true}).click();await page.waitForURL(/\/native-test\/[0-9]+(?:\/|$)/);
   await page.frameLocator('iframe').getByRole('textbox',{name:'Owned answer'}).waitFor();
   const test=/\/native-test\/([0-9]+)/.exec(new URL(page.url()).pathname)?.[1];assert.ok(test);const root='/test/'+test,unit=root+'/unit/OWNED.UNIT';
   const trigger=page.locator('[data-cy=send-comments]');
   const reviewer=panel.locator('[data-cy=comment-diag-reviewer]');
   // Material skips the opening transition during the first render. Exercise
   // real typing across its end once the drawer supports animated entry.
   await page.locator('mat-sidenav-container.mat-drawer-transition').waitFor();
   await trigger.click();
   await comment.waitFor({state:'attached'});
   const authorBefore='Frueh';
   await reviewer.pressSequentially(authorBefore,{delay:14});
   const early='Kommentar beim Oeffnen vollstaendig';
   await comment.pressSequentially(early,{delay:16});
   await settled();
   assert.equal(await comment.inputValue(),early,'Opening the drawer must not redirect typed text into the reviewer name.');
   assert.equal(await reviewer.inputValue(),authorBefore);
   assert.ok(await comment.evaluate(node=>node===document.activeElement));
   await comment.fill('');await reviewer.fill('');
   await page.keyboard.press('Escape');
   await closed();
   await trigger.and(page.locator(':focus')).waitFor();
   await open();
   await reviewer.and(page.locator(':focus')).waitFor();
   mark(prefix+'-early-comment-keeps-focus-and-complete-text');
   await page.evaluate(()=>document.fonts.ready);
   if(width===390){
    for(const label of ['Neuer Kommentar','Kommentarübersicht']){
     const button=panel.getByRole('button',{name:label,exact:true});
     const reachable=await button.evaluate(element=>{
      const {left,right,top,bottom,width,height}=element.getBoundingClientRect();
      return left>=0&&right<=innerWidth&&top>=0&&bottom<=innerHeight&&
        element.contains(document.elementFromPoint(left+width/2,top+height/2));
     });
     assert.equal(reachable,true,label+' is immediately hittable after opening the mobile review panel.');
    }
    mark(prefix+'-mobile-comment-toolbar-actions-are-visible-without-scrolling');
   }
   const controls=await panel.evaluate(node=>{const textarea=node.querySelector('textarea'),reviewer=node.querySelector('[data-cy=comment-diag-reviewer]');return {textareaHeight:textarea.getBoundingClientRect().height,reviewerHeight:reviewer.getBoundingClientRect().height,labelDisplay:getComputedStyle(node.querySelector('mat-radio-group > label')).display};});
   assert.equal(controls.reviewerHeight,24);assert.notEqual(controls.labelDisplay,'grid');
   // Source CDK caches a native row height, which differs between macOS and
   // Linux. Exercise real autosizing instead of pinning one platform's pixels.
   // The leaked Rewrite minimum makes a six-line edit remain stuck at560px.
   await comment.fill('Owned line1\nOwned line2\nOwned line3\nOwned line4\nOwned line5\nOwned line6');
   await page.waitForFunction(height=>document.querySelector('tc-review-panel textarea').getBoundingClientRect().height>height,controls.textareaHeight);
   await comment.fill('');await page.waitForFunction(height=>document.querySelector('tc-review-panel textarea').getBoundingClientRect().height===height,controls.textareaHeight);
   await page.screenshot({path:join(out,'review-'+mode+'-'+width+'-form.png')});mark(prefix+'-real-actor-enters-the-native-review-form');mark(prefix+'-Source-editor-autosizes-and-restores-its-platform-native-minimum');
   await panel.locator('[data-cy=comment-diag-reviewer]').fill('Owned native reviewer');
   await panel.locator('[data-cy=comment-diag-currentPage] input[type=radio]').check();await panel.locator('input[formControlName=targetLabel]').fill('Owned page Ω');
   const first='Native '+mode+' comment Ω';await comment.fill(first);await chooseClassification();
   const save=page.waitForResponse(response=>new URL(response.url()).pathname===unit+'/review'&&response.request().method()==='PUT');void save.catch(()=>{});
   await panel.locator('[data-cy=comment-diag-submit]').click();const saved=await save;assert.equal(saved.status(),201);assert.equal(saved.request().postDataJSON().pagelabel,'Owned page Ω');await closed();
   if(mode==='review'){
    const notice=page.locator('.snackbar-comment-saved .mdc-snackbar__surface');
    await notice.getByText('Kommentar gespeichert',{exact:true}).waitFor();
    const appearance=await notice.evaluate(surface=>{
     const label=surface.querySelector('.mdc-snackbar__label');
     const {backgroundColor,borderRadius}=getComputedStyle(surface);
     const {color,fontSize,lineHeight}=getComputedStyle(label);
     return {backgroundColor,borderRadius,color,fontSize,lineHeight};
    });
    assert.deepEqual(appearance,{backgroundColor:'rgb(46, 49, 50)',borderRadius:'4px',
     color:'rgb(239, 241, 242)',fontSize:'14px',lineHeight:'20px'});
    mark(prefix+'-saved-comment-notice-uses-the-Original-overlay-theme');
   }
   const raw=await listReply(unit+'/reviews',identity.token),id=/"id":([0-9]+)/.exec(raw)?.[1];assert.ok(id&&BigInt(id)>9007199254740991n);
   const firstSaved=JSON.parse(raw)[0];
   assert.deepEqual([firstSaved.pagelabel,firstSaved.priority,firstSaved.categories,firstSaved.reviewer],['Owned page Ω',1,'tech content','Owned native reviewer']);
   assert.ok(firstSaved.userAgent.length>0);
   mark(prefix+'-task-comment-persists-on-the-exact-native-int64-review-id');
   await open();await showList();const item=panel.locator('[data-cy=comment-list-unit-comments]').filter({hasText:first});await item.waitFor();await page.evaluate(()=>document.fonts.ready);await page.screenshot({path:join(out,'review-'+mode+'-'+width+'-populated-list.png')});await item.click();await comment.waitFor();
   assert.equal(await panel.locator('[data-cy=comment-diag-currentBklt] input[type=radio]').isDisabled(),true);
   const edited=first+' edited';await comment.fill(edited);const patch=page.waitForResponse(response=>new URL(response.url()).pathname===unit+'/review/'+id&&response.request().method()==='PATCH');void patch.catch(()=>{});
   await panel.locator('[data-cy=comment-diag-submit]').click();assert.equal((await patch).status(),200);await closed();
   const updated=JSON.parse(await listReply(unit+'/reviews',identity.token))[0];
   assert.deepEqual([updated.entry,updated.originalUnitId,updated.pagelabel,updated.priority,updated.categories],[edited,'OWNED.UNIT','Owned page Ω',1,'tech content']);
   mark(prefix+'-editor-patches-the-unrounded-id-and-keeps-first-unit-provenance');
   await open();await page.locator('[data-cy=unit-navigation-forward]').click();await page.waitForURL(/\/u\/2(?:\?|$)/);await closed();
   await open();await page.waitForFunction(()=>document.querySelector('tc-review-panel [data-cy=comment-diag-comment]')?.value==='');assert.equal(await comment.inputValue(),'');await showList();assert.equal(await panel.locator('[data-cy=comment-list-unit-comments]').count(),0);
   await panel.locator('[data-cy=comment-toolbar-new-comment]').click();await comment.waitFor();
   mark(prefix+'-trusted-unit-change-retires-the-form-and-keeps-the-second-unit-clean');
   await panel.locator('[data-cy=comment-diag-currentBklt] input[type=radio]').check();const whole='Native '+mode+' booklet Ω';await comment.fill(whole);await chooseClassification();
   const wholeSaved=page.waitForResponse(response=>new URL(response.url()).pathname===root+'/review'&&response.request().method()==='PUT');void wholeSaved.catch(()=>{});await panel.locator('[data-cy=comment-diag-submit]').click();assert.equal((await wholeSaved).status(),201);await closed();
   const wholeRaw=await listReply(root+'/reviews',identity.token),wholeId=/"id":([0-9]+)/.exec(wholeRaw)?.[1];assert.ok(wholeId&&BigInt(wholeId)>9007199254740991n);
   const json=await page.request.get(base+'/reviews/export',{headers:{AuthToken:identity.token,Accept:'application/json'}});assert.equal(json.status(),200);const exported=await json.json();
   assert.equal(exported.length,2);
   for(const [entry,unitname] of [[edited,'OWNED.UNIT'],[whole,'']]){
    const row=exported.find(item=>item.entry===entry&&item.unitname===unitname);assert.ok(row);
    assert.deepEqual([row.loginname,row.priority,row.category_tech,row.category_content],[identity.loginName,1,true,true]);
   }
   const csv=await page.request.get(base+'/reviews/export',{headers:{AuthToken:identity.token,Accept:'text/csv'}});assert.equal(csv.status(),200);
   const csvText=await csv.text();
   checkReviewBytes(csvText, exported, ['content','tech']);
   const originalUnit=exported.find(row => row.unitname==='OWNED.UNIT');
   const changedText=whole+' edited; "zweite Fassung"\nZeile 2';
   const checkRevision = async present => {
    const report = async accept => {
     const response=await page.request.get(base+'/reviews/export',{headers:{AuthToken:identity.token,Accept:accept}});
     assert.equal(response.status(),200);
     return accept==='text/csv' ? response.text() : response.json();
    };
    const records=await report('application/json');
    assert.equal(records.length,present ? 2 : 1);
    checkReviewBytes(await report('text/csv'),records,present ? ['content','design','tech'] : ['content','tech']);
    const first=records.find(row=>row.unitname==='OWNED.UNIT');
    assert.deepEqual(first, present ? {...originalUnit,category_design:false} : originalUnit);
    if (present) {
     const book=records.find(row=>row.unitname==='');
     assert.deepEqual([book.loginname,book.entry,book.priority,book.category_content,book.category_design,book.category_tech],
      [identity.loginName,changedText,3,true,true,false]);
    }
   };
   assert.match(csvText,/^\uFEFF"groupname";"loginname";"code";/u);assert.ok(csvText.includes('"'+identity.loginName+'"'));
   assert.ok(csvText.includes('"'+whole+'"'));assert.match(csvText,/"category_content"/u);assert.match(csvText,/"category_tech"/u);
   if(mode==='review'){
    await page.goto(base+'/app/native-start?ui=original');const button=page.locator('[data-cy=review-download]');await button.waitFor();
    const download=page.waitForEvent('download');void download.catch(()=>{});await button.click();const result=await download;assert.equal(result.suggestedFilename(),'testcenter-reviews.csv');
    const {readFile}=await import('node:fs/promises');assert.equal(await readFile(await result.path(),'utf8'),csvText);
    mark(prefix+'-Source-Starter-download-delivers-the-actual-protected-csv');
    await page.locator('[data-cy="booklet-OWNED.BROWSER"]').getByRole('button',{name:'Weiter',exact:true}).click();await page.waitForURL(url=>url.pathname.endsWith('/native-test/'+test+'/u/1'));await page.frameLocator('iframe').getByRole('textbox',{name:'Owned answer'}).waitFor();
    // Original run-review does not save Test/Unit navigation state. Resume at
    // its first Unit, then select the second Unit with the actual UI.
    await page.locator('[data-cy=unit-navigation-forward]').click();await page.waitForURL(url=>url.pathname.endsWith('/native-test/'+test+'/u/2'));await page.frameLocator('iframe').getByRole('textbox',{name:'Owned answer'}).waitFor();
   }
   await open();await showList();await panel.locator('[data-cy=comment-list-booklet-comments]').filter({hasText:whole}).click();await comment.waitFor();
   assert.equal(await panel.locator('[data-cy=comment-diag-currentUnit] input[type=radio]').isDisabled(),true);
   await panel.locator('[data-cy=comment-diag-priority3] input[type=radio]').check();
   await panel.locator('[data-cy=comment-diag-cat-tech] input[type=checkbox]').uncheck();
   await panel.locator('[data-cy=comment-diag-cat-design] input[type=checkbox]').check();
   await comment.fill(changedText);
   const wholePatch=page.waitForResponse(response=>new URL(response.url()).pathname===root+'/review/'+wholeId&&response.request().method()==='PATCH');void wholePatch.catch(()=>{});await panel.locator('[data-cy=comment-diag-submit]').click();assert.equal((await wholePatch).status(),200);await closed();
   await checkRevision(true);
   await open();await showList();await panel.locator('[data-cy=comment-list-booklet-comments]').filter({hasText:changedText}).click();
   const deleteButton=panel.locator('[data-cy=comment-diag-delete]');
   const confirmation=page.getByRole('dialog',{name:'Kommentar löschen?'});
   const deleteRequests=[];
   const watchDelete=request=>{if(request.method()==='DELETE'&&new URL(request.url()).pathname===root+'/review/'+wholeId)deleteRequests.push(request);};
   page.on('request',watchDelete);
   await panel.getByRole('heading',{name:'Kommentar bearbeiten',exact:true}).waitFor();
   assert.equal(await comment.inputValue(),changedText);
   await deleteButton.press('Enter');
   await confirmation.waitFor();
   await confirmation.getByRole('button',{name:'Kommentar behalten',exact:true}).click();
   await confirmation.waitFor({state:'hidden'});
   await page.waitForFunction(()=>document.activeElement?.getAttribute('data-cy')==='comment-diag-delete');
   assert.equal(await comment.inputValue(),changedText);
   assert.deepEqual(deleteRequests,[]);
   page.off('request',watchDelete);
   const wholeDelete=page.waitForResponse(response=>new URL(response.url()).pathname===root+'/review/'+wholeId&&response.request().method()==='DELETE');
   void wholeDelete.catch(()=>{});
   await deleteButton.click();
   await confirmation.getByRole('button',{name:'Kommentar löschen',exact:true}).click();
   assert.equal((await wholeDelete).status(),204);
   await shownList();await page.waitForFunction(()=>document.querySelectorAll('tc-review-panel [data-cy=comment-list-booklet-comments]').length===0);assert.equal(await panel.locator('[data-cy=comment-list-booklet-comments]').count(),0);
   // The deletion notice may still be replacing the saved notice. A press
   // that begins on Close must reach the same control on release.
   const closeList = panel.getByRole('button', {name:'Schließen', exact:true});
   const hit = () => closeList.evaluate(button => {
    const {x,y,width,height} = button.getBoundingClientRect();
    const point = {x:x+width/2,y:y+height/2};
    return {...point, reachable:button.contains(document.elementFromPoint(point.x,point.y))};
   });
   const pressed = await hit();
   assert.ok(pressed.reachable, 'Close must be reachable as soon as the deleted comment leaves the list.');
   await page.mouse.move(pressed.x,pressed.y);
   await page.mouse.down();
   try {
    await page.locator('.snackbar-comment-deleted').waitFor();
    await waitForFiniteDocumentAnimations(page);
    assert.deepEqual(await hit(),pressed,'Replacing a review notice must not move Close under the pointer.');
   } finally {await page.mouse.up();}
   await closed();
   mark(prefix+'-close-stays-reachable-through-deletion-notice');
   await checkRevision(false);
   mark(prefix+'-booklet-review-revisions-keep-unit-and-export-current-categories');
   mark(prefix+'-booklet-create-edit-delete-and-protected-json-csv-export-complete');
   await page.locator('[data-cy=unit-navigation-backward]').click();await page.waitForURL(/\/u\/1(?:\?|$)/);
   await open();await showList();await panel.locator('[data-cy=comment-list-unit-comments]').filter({hasText:edited}).click();
   const deleted=page.waitForResponse(response=>new URL(response.url()).pathname===unit+'/review/'+id&&response.request().method()==='DELETE');
   void deleted.catch(()=>{});
   await deleteButton.click();
   await confirmation.getByRole('button',{name:'Kommentar löschen',exact:true}).click();
   assert.equal((await deleted).status(),204);
   await shownList();await page.waitForFunction(()=>document.querySelectorAll('tc-review-panel [data-cy=comment-list-unit-comments]').length===0);assert.equal(await panel.locator('[data-cy=comment-list-unit-comments]').count(),0);assert.equal(await listReply(unit+'/reviews',identity.token),'[]');
   await page.screenshot({path:join(out,'review-'+mode+'-'+width+'.png')});
   mark(prefix+'-delete-removes-only-the-owned-native-unit-comment');
   if(mode==='review'){
    await page.goto(base+'/app/native-start?ui=original');let downloads=0;const onDownload=()=>downloads++;page.on('download',onDownload);
    const downloadButton=page.locator('[data-cy=review-download]');
    await downloadButton.hover();
    const downloadStyle=await downloadButton.evaluate(button=>{
     const style=getComputedStyle(button);
     return {borderWidth:style.borderTopWidth,borderStyle:style.borderTopStyle,transform:style.transform};
    });
    assert.deepEqual(downloadStyle,{borderWidth:'1px',borderStyle:'solid',transform:'none'});
    const empty=page.waitForResponse(response=>new URL(response.url()).pathname==='/reviews/export'&&response.request().method()==='GET');void empty.catch(()=>{});
    await downloadButton.click();assert.equal((await empty).status(),204);await page.getByText('Keine Kommentare verfügbar.',{exact:true}).waitFor();assert.equal(downloads,0);page.off('download',onDownload);
    mark(prefix+'-empty-Source-Starter-export-shows-feedback-without-a-download');
   }
   evidence.push({mode,width,realTrustedUi:true,unitReviewId:id,bookletReviewId:wholeId,unsafeIdsPreserved:true,actualProtectedJsonAndCsv:true});
  }catch(error){await page.screenshot({path:join(out,'review-'+mode+'-'+width+'-failure.png')}).catch(()=>{});await writeFile(join(out,'review-'+mode+'-'+width+'-failure.json'),JSON.stringify({error:String(error),body:await page.locator('body').innerText().catch(()=> '')},null,2));throw error;}
  finally{await context.close();}
 }
 await writeFile(join(out,'review-evidence.json'),JSON.stringify(evidence,null,2)+'\n');
}
