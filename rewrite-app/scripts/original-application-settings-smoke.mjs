import {raceWithSmokeDeadline} from './smoke-deadline.mjs';
import {waitForFiniteDocumentAnimations} from './finite-animation-ready.mjs';
import {waitForMaterialTabs} from './material-tab-ready.mjs';
import {checkTabRotation} from './original-administration-tab-visibility.mjs';
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';

const welcomeTitle = 'Willkommen im Testraum';
const welcomeText = 'Bitte den Anmeldenamen von der Karte eingeben.';

async function checkPublicSettings(editor, bytes, artifacts) {
 const origin = new URL(editor.url()).origin;
 const page = await editor.context().browser().newPage({locale:'de-DE'});
 const problems = [];
 page.on('pageerror', error => problems.push(error.name));
 page.setDefaultTimeout(10_000);
 try {
  for (const width of [1280, 390]) {
   await page.setViewportSize({width, height:844});
   await page.goto(origin + '/app/native-start/login');
   const welcome = page.locator('.welcome-section');
   await welcome.getByText(welcomeTitle,{exact:true}).waitFor();
   await welcome.getByText(welcomeText,{exact:true}).waitFor();
   await page.getByText('Owned future warning',{exact:true}).waitFor();
   assert.equal(await page.title(), 'Original Einstellungsprüfung | Anmelden');
   assert.equal(await page.locator('html').getAttribute('data-application-theme'), 'Sekundar');
   for (const selector of ['header .logo img', '.welcome-section img']) {
    const url = await page.locator(selector).evaluate(async image => {
     await image.decode();
     return image.currentSrc;
    });
    assert.equal(new URL(url).origin, origin);
    const image = await page.request.get(url,{maxRedirects:0});
    assert.equal(image.status(),200);
    assert.ok(bytes.equals(await image.body()), 'The public page must serve the assigned image');
   }
   await page.screenshot({path:join(artifacts,'settings-login-' + width + '.png')});
   for (const [label, path, text] of [
    ['Impressum','legal-notice','Eigenes Impressum'],
    ['Datenschutz','privacy','Eigener Datenschutz'],
    ['Barrierefreiheit','accessibility','Eigene Barrierefreiheit']
   ]) {
    await page.getByRole('link',{name:label,exact:true}).click();
    await page.waitForURL(origin + '/app/native-info/' + path);
    await page.locator('main').getByText(text,{exact:true}).waitFor();
    await page.goBack();
    await welcome.getByText(welcomeTitle,{exact:true}).waitFor();
   }
  }
  assert.deepEqual(problems,[]);
  console.log('original_settings=public-sign-in-receives-intro-logo-theme-warning-and-three-notices:passed');
 } finally {await page.close();}
}

// Native Source-shaped controls with real protected settings/assets endpoints.
export async function runOriginalApplicationSettingsSmoke(page,api,{artifacts}){
 const before=(await api('/api/v1/system/application-settings')).applicationSettings;
 await page.locator('[data-cy="superadmin-tabs:settings"]').click();
 const root=page.locator('#originalApplicationSettings[aria-busy="false"]');await root.waitFor();
 await checkTabRotation(page,'Einstellungen','Arbeitsbereiche');
 console.log('original_settings=preceding-label-width-keeps-active-settings-tab-visible:passed');
 console.log('original_settings=active-and-focused-administration-labels-survive-resize:passed');
 const initialSize=page.viewportSize();
 try {
  await page.setViewportSize({width:320,height:568});
  await waitForMaterialTabs(page);
  await waitForFiniteDocumentAnimations(page);
  for(const name of ['Allgemein','Bildersetzungen']){
   const tab=root.getByRole('tab',{name,exact:true});
   const complete=await tab.evaluate(el=>{
    const clip=el.closest('.mat-mdc-tab-label-container').getBoundingClientRect();
    const label=el.querySelector('h3').getBoundingClientRect();
    return label.left>=clip.left-1 && label.right<=clip.right+1 && label.width>0;
   });
   assert.ok(complete,'Both settings tabs need to be readable at width 320: '+name);
  }
 } finally {await page.setViewportSize(initialSize);}
 console.log('original_settings=both-settings-labels-fit-at-320:passed');
 for (const [notice,name] of [['data-protect','Datenschutz'],['accessibility','Barrierefreiheit'],['imprint','Impressum']]) {
  const field=root.getByRole('textbox',{name,exact:true});
  assert.equal(await field.count(),1,name+' must name a single field');
  assert.equal(await field.getAttribute('data-cy'),'admin-setting-'+notice);
 }
 console.log('original_settings=legal-notices-have-distinct-accessible-names:passed');
 const saveSettings=async (button,key)=>{
  await page.bringToFront();await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
  const response=page.waitForResponse(response=>new URL(response.url()).pathname==='/api/v1/admin/original-interface/application-settings'&&response.request().method()==='PATCH');
  if(key)await button.press(key);else await button.click();
  assert.equal((await response).status(),200);await root.waitFor();
 };
 const captures={};
 for(const theme of ['Primar','Sekundar','Erwachsene']){
  await api('/api/v1/admin/application-settings',{...before,themeName:theme,privacyNotice:'Eigener Datenschutz aus dem Bestand',accessibilityNotice:'Bestand Barrierefreiheit',legalNoticeHtml:'Bestand Impressum'},'PATCH');await page.reload({waitUntil:'domcontentloaded'});await root.waitFor();
  for(const width of [1280,390]){
   await page.setViewportSize({width,height:844});await page.bringToFront();
   await page.reload({waitUntil:'domcontentloaded'});await root.waitFor();
   for(const tab of ['Allgemein','Bildersetzungen']){
    await root.getByRole('tab',{name:tab,exact:true}).click();await waitForMaterialTabs(page);await page.evaluate(()=>document.fonts.ready);
    await waitForFiniteDocumentAnimations(page);
    await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
    captures[theme+'-'+width+'-'+tab]=await root.evaluate(root=>{
     const measure=e=>{const r=e.getBoundingClientRect(),s=getComputedStyle(e);return{text:e.textContent.trim(),x:r.x,y:r.y,width:r.width,height:r.height,font:s.font,gap:s.gap,padding:s.padding,boxSizing:s.boxSizing}};
     return{tabs:[...document.querySelectorAll('[role="tab"]')].map(measure),grids:[...root.querySelectorAll('.form-grid')].map(measure),fields:[...root.querySelectorAll('mat-form-field')].map(measure),headings:[...root.querySelectorAll('h4')].map(measure)};
    });
    await page.locator('#originalAdministrationHeader h1').click();await page.mouse.move(0,0);
    await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
    await page.screenshot({path:join(artifacts,'settings-'+theme+'-'+width+'-'+tab+'.png'),fullPage:false});
   }
   await root.getByRole('tab',{name:'Allgemein',exact:true}).click();
  }
 }
 await writeFile(join(artifacts,'settings-measurements.json'),JSON.stringify(captures,null,2));
 await api('/api/v1/admin/application-settings',before,'PATCH');await page.setViewportSize({width:1280,height:844});await page.reload({waitUntil:'domcontentloaded'});await root.waitFor();
 assert.equal(await root.locator('[data-original-text-group]').count(),4);
 const profile190 = process.env.FIRST_SLICE_ORIGINAL_UI_VERSION?.trim() === '19.0';
 const expectedCount = profile190 ? 102 : 127;
 assert.equal(await root.locator('textarea[data-custom-text-key]').count(),expectedCount);
 const warning = root.locator('[data-custom-text-key="gm_control_unlock_success_warning"]');
 assert.equal(await warning.count(),profile190 ? 1 : 0);
 assert.equal(await page.locator('#applicationSettingsCard').count(),0,'Original settings must render the German controls.');
 const audit = async () => {
  const {items} = await api('/api/v1/admin/audit-events?eventType=application_settings_updated');
  assert.ok(items.every(event => event.eventType === 'application_settings_updated' && event.actorAdminUserId));
  return items.length;
 };
 const prior = await audit();
 const save=page.locator('#originalGeneralSettingsSave'),reset=page.locator('#originalGeneralSettingsReset');
 const title=root.locator('[data-cy="admin-setting-app-name"]');assert.equal(await save.isDisabled(),true);
 await title.fill('Ungespeicherter Titel');assert.equal(await reset.isEnabled(),true);await reset.click();await page.waitForFunction(expected=>document.querySelector('[data-cy="admin-setting-app-name"]').value===expected,before.appTitle);
 await title.fill('Original Einstellungsprüfung');
 await root.locator('[data-cy="admin-setting-data-protect"]').fill('<p>Eigener Datenschutz</p>');
 await root.locator('[data-cy="admin-setting-accessibility"]').fill('<p>Eigene Barrierefreiheit</p>');
 await root.locator('[data-cy="admin-setting-imprint"]').fill('<p>Eigenes Impressum</p>');
 await root.locator('[data-cy="admin-setting-warningfield"]').fill('Owned future warning');
 const dayInput=root.locator('[data-cy="admin-setting-set-date"]');
 await dayInput.fill('31.02.2050');await dayInput.blur();
 assert.equal(await save.isDisabled(),true,'An impossible calendar date must not be saved.');
 await dayInput.fill('29.12.2050');await dayInput.blur();
 assert.equal(await save.isEnabled(),true,'Day 29 is valid in December.');
 await dayInput.fill('03.11.2050');await dayInput.blur();
 assert.match(await dayInput.inputValue(),/^0?3\.11\.2050$/);
 await dayInput.fill('2099-07-12');await page.keyboard.press('Tab');
 await root.getByRole('combobox',{name:'Uhrzeit',exact:true}).click();await page.getByRole('option',{name:'13:00 Uhr',exact:true}).click();
 await root.locator('[data-cy="admin-setting-theme-Sekundar"] input').check();
 await page.setViewportSize({width:390,height:844});
 await saveSettings(save,'Enter');await page.waitForFunction(()=>document.querySelector('#originalGeneralSettingsSave').disabled);
 const toast=page.locator('[data-cy^="toast-item-"]').filter({hasText:'Konfigurationsdaten der Anwendung gespeichert'});
 const close=toast.getByRole('button',{name:'Schließen',exact:true});
 await close.waitFor();
 await page.keyboard.press('Tab');
 assert.equal(await close.evaluate(button=>document.activeElement===button && button.matches(':focus-visible')),true,
  'The first Tab after the confirmed save must reach the visible close action.');
 await page.keyboard.press('Enter');
 await toast.waitFor({state:'detached'});
 await page.setViewportSize({width:1280,height:844});
 let settings=(await api('/api/v1/system/application-settings')).applicationSettings;
 assert.equal(settings.appTitle,'Original Einstellungsprüfung');assert.equal(settings.themeName,'Sekundar');
 assert.equal(settings.privacyNotice,'<p>Eigener Datenschutz</p>');assert.equal(settings.accessibilityNotice,'<p>Eigene Barrierefreiheit</p>');assert.equal(settings.legalNoticeHtml,'<p>Eigenes Impressum</p>');
 assert.equal(settings.globalWarningText,'Owned future warning');assert.equal(new Date(settings.globalWarningExpiresAt).getFullYear(),2099);assert.equal(await page.evaluate(stamp=>new Date(stamp).getHours(),settings.globalWarningExpiresAt),13);
 assert.equal(await page.title(),'Original Einstellungsprüfung');assert.equal(await page.locator('html').getAttribute('data-application-theme'),'Sekundar');
 console.log('original_settings=general-reset-save-policy-local-expiration-and-live-theme:passed');
 await root.locator('[data-original-text-group="login"] mat-expansion-panel-header').click();
 const login=root.locator('[data-original-text-group="login"]'),field=login.locator('[data-custom-text-key="login_subtitle"]');
 await login.locator('[data-custom-text-key="login_sidepanel_title"]').fill(welcomeTitle);
 await login.locator('[data-custom-text-key="login_sidepanel_subtitle"]').fill(welcomeText);
 await field.fill('  Eigene Auswahl  ');await saveSettings(login.getByRole('button',{name:'Speichern',exact:true}));
 settings=(await api('/api/v1/system/application-settings')).applicationSettings;assert.equal(settings.customTexts.login_subtitle,'  Eigene Auswahl  ');assert.equal(settings.globalWarningText,'Owned future warning');
 await field.fill('');assert.equal(await field.inputValue(),'Testauswahl');await saveSettings(login.getByRole('button',{name:'Speichern',exact:true}));
 assert.equal((await api('/api/v1/system/application-settings')).applicationSettings.customTexts.login_subtitle,'Testauswahl');
 const monitor = root.locator('[data-original-text-group="gm"]');
 await monitor.locator('mat-expansion-panel-header').click();
 const longKey = profile190 ? warning : monitor.locator('[data-custom-text-key="gm_control_goto_unlock_blocks_confirm_headline"]');
 await longKey.waitFor();
 await waitForFiniteDocumentAnimations(page);
 const desktop = page.viewportSize();
 try {
  for (const width of [390,320]) {
   await page.setViewportSize({width,height:844});
   await longKey.focus();
   await longKey.scrollIntoViewIfNeeded();
   await page.evaluate(() => document.fonts.ready);
   const usable = await longKey.evaluate(field => {
    const row = field.closest('.custom-text-row');
    const name = row.querySelector('em');
    const label = name.getBoundingClientRect();
    const value = field.getBoundingClientRect();
    const reset = row.querySelector('button').getBoundingClientRect();
    return document.activeElement === field && name.scrollWidth <= name.clientWidth + 1 &&
      label.bottom <= value.top && value.width >= 90 && value.left >= 0 &&
      value.right <= reset.left && reset.width >= 40 && reset.right <= innerWidth;
   });
   assert.ok(usable,'The long monitor key, text area and reset action fit at ' + width);
  }
 } finally { await page.setViewportSize(desktop); }
 console.log('original_settings=monitor-text-label-field-and-reset-fit-at-390-and-320:passed');
 if (profile190) await warning.fill('Nach der Freigabe prüfen Ω.\nDie Aufgabe erneut öffnen.');
 await monitor.locator('[data-custom-text-key="gm_menu_filter"]').fill('Ansicht in Raum 2 filtern');
 await saveSettings(monitor.getByRole('button',{name:'Speichern',exact:true}));
 const savedTexts = (await api('/api/v1/system/application-settings')).applicationSettings.customTexts;
 assert.equal(savedTexts.gm_menu_filter,'Ansicht in Raum 2 filtern');
 if (profile190) assert.equal(savedTexts.gm_control_unlock_success_warning,'Nach der Freigabe prüfen Ω.\nDie Aufgabe erneut öffnen.');
 assert.equal(savedTexts.login_sidepanel_title,welcomeTitle);
 assert.equal(savedTexts.login_sidepanel_subtitle,welcomeText);
 assert.equal(await audit(), prior + 4);
 console.log('original_settings=reset-and-four-distinct-settings-saves-have-four-audit-events:passed');
 console.log('original_settings=all-'+expectedCount+'-source-fields-authored-whitespace-empty-default-and-separate-save:passed');
 await root.getByRole('tab',{name:'Bildersetzungen',exact:true}).click();
 const filename='original-owned-settings.png',bytes=await readFile(resolve('dist/apps/web/browser/assets/images/bird-character.png'));
 await root.locator('#originalSettingsAssetFile').setInputFiles({name:filename,mimeType:'image/png',buffer:bytes});
 await root.locator('mat-card-title').filter({hasText:filename}).waitFor();await root.waitFor();
 const card=root.locator('mat-card').filter({has:page.locator('mat-card-title').filter({hasText:filename})});
 await page.waitForFunction(name=>[...document.images].some(image=>image.alt===name&&image.complete&&image.naturalWidth>0),filename);
 assert.equal(await card.locator('img').evaluate(image=>image.complete&&image.naturalWidth>0),true);
 const slots=root.locator('mat-select[data-asset-slot]');assert.equal(await slots.count(),8);
 await root.locator('mat-select[data-asset-slot="logo"]').click();await page.getByRole('option',{name:filename,exact:true}).click();
 await root.locator('mat-select[data-asset-slot="loginIllustration"]').click();await page.getByRole('option',{name:filename,exact:true}).click();
 await saveSettings(page.locator('#originalSettingsSaveAssignments'));
 settings=(await api('/api/v1/system/application-settings')).applicationSettings;assert.equal(settings.assetAssignments.loginIllustration,filename);assert.equal(settings.globalWarningText,'Owned future warning');
 await checkPublicSettings(page,bytes,artifacts);
 await page.bringToFront();
 await root.locator('mat-select[data-asset-slot="logo"]').click();await page.getByRole('option',{name:'Keines',exact:true}).click();
 await root.locator('mat-select[data-asset-slot="loginIllustration"]').click();await page.getByRole('option',{name:'Keines',exact:true}).click();
 await saveSettings(page.locator('#originalSettingsSaveAssignments'));
 assert.equal((await api('/api/v1/system/application-settings')).applicationSettings.assetAssignments.loginIllustration,undefined);
 await root.locator('mat-select[data-asset-slot="loginIllustration"]').click();await page.getByRole('option',{name:filename,exact:true}).click();
 await saveSettings(page.locator('#originalSettingsSaveAssignments'));
 const originalAsset=(await api('/api/v1/admin/application-assets')).items.find(asset=>asset.originalName===filename);
 const legacy=await api('/api/v1/admin/application-assets?applicationAssetId='+encodeURIComponent(originalAsset.applicationAssetId),undefined,'DELETE',409);
 assert.equal(legacy.error,'application_asset_in_use');
 const removeImage=card.getByRole('button',{name:'Bild entfernen',exact:true});
 for (const width of [320,390]) {
  await page.setViewportSize({width,height:844});
  await removeImage.scrollIntoViewIfNeeded();
  const fits=await removeImage.evaluate(button=>{
   const card=button.closest('mat-card');
   const cardBounds=card.getBoundingClientRect();
   const title=card.querySelector('mat-card-title');
   const bounds=button.getBoundingClientRect();
   const hit=document.elementFromPoint(bounds.left+bounds.width/2,bounds.top+bounds.height/2);
   return bounds.height>=44 && bounds.left>=cardBounds.left && bounds.right<=cardBounds.right &&
    title.scrollWidth<=title.clientWidth && title.getBoundingClientRect().bottom<=bounds.top &&
    button.contains(hit);
  });
  assert.equal(fits,true,'The file name and its remove button must fit the image card at '+width+'px.');
 }
 const deletion=page.waitForResponse(response=>new URL(response.url()).pathname==='/api/v1/admin/application-assets'&&response.request().method()==='DELETE');
 await removeImage.press('Enter');assert.equal((await deletion).status(),200);await card.waitFor({state:'detached'});await root.waitFor();
 await page.setViewportSize({width:1280,height:844});
 settings=(await api('/api/v1/system/application-settings')).applicationSettings;assert.equal(settings.assetAssignments.loginIllustration,undefined);assert.equal(settings.globalWarningText,'Owned future warning');
 await root.locator('#originalSettingsAssetFile').setInputFiles({name:filename,mimeType:'image/png',buffer:bytes});await card.waitFor();await root.waitFor();
 const reuploaded=(await api('/api/v1/admin/application-assets')).items.find(asset=>asset.originalName===filename);assert.notEqual(reuploaded.applicationAssetId,originalAsset.applicationAssetId);
 assert.equal((await api('/api/v1/system/application-settings')).applicationSettings.assetAssignments.loginIllustration,undefined);
 assert.ok((await card.locator('img').getAttribute('src')).includes(encodeURIComponent(reuploaded.applicationAssetId+':'+reuploaded.updatedAt)));
 const patchPath='/api/v1/admin/original-interface/application-settings';
 const remoteAssignments={loginIllustration:reuploaded.applicationAssetId};
 await root.locator('mat-select[data-asset-slot="logo"]').click();
 await page.getByRole('option',{name:filename,exact:true}).click();
 await api(patchPath,{assetAssignmentIds:remoteAssignments},'PATCH');
 const collision=page.waitForResponse(response=>new URL(response.url()).pathname===patchPath&&response.request().method()==='PATCH');
 await page.locator('#originalSettingsSaveAssignments').click();
 assert.equal((await collision).status(),409);
 await root.locator('#originalSettingsError').filter({hasText:'Zuordnungen wurden inzwischen geändert'}).waitFor();
 const snapshot=await api('/api/v1/admin/application-assets?includeAssignments=true');
 assert.deepEqual(snapshot.assetAssignmentIds,remoteAssignments);
 await page.reload({waitUntil:'domcontentloaded'});await root.waitFor();
 await root.getByRole('tab',{name:'Bildersetzungen',exact:true}).click();await waitForMaterialTabs(page);
 assert.ok((await root.locator('mat-select[data-asset-slot="loginIllustration"]').innerText()).includes(filename));
 console.log('original_settings=assignment-conflict-keeps-remote-selection-across-reload:passed');
 await card.getByRole('button',{name:'Bild entfernen',exact:true}).click();await card.waitFor({state:'detached'});
 assert.equal((await api('/api/v1/admin/application-assets')).items.some(asset=>asset.originalName===filename),false);
 console.log('original_settings=real-image-upload-eight-slots-legacy-guard-native-cascade-and-no-reupload-resurrection:passed');

 const longestName='aa'+'W'.repeat(249)+'.png';
 const galleryNames=[longestName,...Array.from({length:5},(_,index)=>'owned-gallery-row-'+index+'.png')];
 const upload=root.locator('#originalSettingsAssetFile');
 for(const name of galleryNames){
  await upload.setInputFiles({name,mimeType:'image/png',buffer:bytes});
  await root.getByText(name,{exact:true}).waitFor();
  await root.waitFor();
 }
 const longCard=root.locator('mat-card').filter({has:page.getByText(longestName,{exact:true})});
 const longRemove=longCard.getByRole('button',{name:'Bild entfernen',exact:true});
 const assignment=root.locator('mat-select[data-asset-slot="loginIllustration"]');
 for(const width of [1101,1280,320,390]){
  await page.setViewportSize({width,height:844});
  await longRemove.click({trial:true});
  const layout=await longCard.evaluate(card=>{
   const bounds=card.getBoundingClientRect();
   const title=card.querySelector('mat-card-title').getBoundingClientRect();
   const remove=card.querySelector('mat-card-actions button').getBoundingClientRect();
   const gallery=card.closest('.asset-container');
   const rows=new Set([...gallery.querySelectorAll('mat-card')].map(item=>item.getBoundingClientRect().top));
   return {rows:rows.size,titleBeforeRemove:title.bottom<=remove.top,removeWithinCard:remove.bottom<=bounds.bottom};
  });
  assert.ok(layout.rows>=2,'The gallery should span at least two rows at '+width+'px.');
  assert.equal(layout.titleBeforeRemove&&layout.removeWithinCard,true,'The longest valid file name and its remove button must stay within the card at '+width+'px.');
  await assignment.click();
  await page.getByRole('option',{name:longestName,exact:true}).waitFor();
  await page.keyboard.press('Escape');
 }
 const longestRemoval=page.waitForResponse(response=>new URL(response.url()).pathname==='/api/v1/admin/application-assets'&&response.request().method()==='DELETE');
 await longRemove.press('Enter');
 assert.equal((await longestRemoval).status(),200);
 await longCard.waitFor({state:'detached'});
 await root.waitFor();
 const remaining=(await api('/api/v1/admin/application-assets')).items;
 for(const name of galleryNames.slice(1)){
  const asset=remaining.find(value=>value.originalName===name);
  await api('/api/v1/admin/application-assets?applicationAssetId='+encodeURIComponent(asset.applicationAssetId),undefined,'DELETE',200);
 }
 await page.setViewportSize({width:1280,height:844});
 console.log('original_settings=longest-image-name-keeps-removal-and-assignment-reachable-at-four-widths:passed');
 await root.getByRole('tab',{name:'Allgemein',exact:true}).click();
 await waitForMaterialTabs(page);
 await title.fill('Titel der offenen Sitzung');
 const other={themeName:'Erwachsene',globalWarningText:'Hinweis aus zweiter Sitzung',globalWarningExpiresAt:'2099-12-23T12:43:35.123Z'};
 await api('/api/v1/admin/original-interface/application-settings',other,'PATCH');
 await saveSettings(save);
 const merged=(await api('/api/v1/system/application-settings')).applicationSettings;
 assert.equal(merged.appTitle,'Titel der offenen Sitzung');
 for(const [key,value] of Object.entries(other))assert.equal(merged[key],value,key);
 await page.reload({waitUntil:'domcontentloaded'});await root.waitFor();
 assert.equal(await title.inputValue(),merged.appTitle);
 assert.equal(await page.locator('html').getAttribute('data-application-theme'),other.themeName);
 console.log('original_settings=title-edit-keeps-concurrent-theme-warning-and-deadline:passed');
 await api('/api/v1/admin/application-settings',before,'PATCH');await page.reload({waitUntil:'domcontentloaded'});await root.waitFor();
 await page.locator('[data-cy="superadmin-tabs:users"]').click();await page.locator('#originalSystemAdministration[aria-busy="false"]').waitFor();
}

export async function holdGeneralSettingsReply(page, api) {
  const endpoint = '/api/v1/admin/original-interface/application-settings';
  const warning = 'Maintenance after logout';
  const title = 'Updated public title';
  const held = Promise.withResolvers();
  const release = Promise.withResolvers();
  const delivered = Promise.withResolvers();
  const pattern = '**' + endpoint;
  const handler = async route => {
    try {
      assert.equal(route.request().method(), 'PATCH');
      const response = await route.fetch();
      try {
        assert.equal(response.status(), 200);
        const saved = (await api('/api/v1/system/application-settings')).applicationSettings;
        assert.equal(saved.globalWarningText, warning);
        assert.equal(saved.appTitle, title);
        assert.deepEqual(await page.evaluate(value => {
          const day = new Date(value);
          return [day.getFullYear(), day.getMonth() + 1, day.getDate()];
        }, saved.globalWarningExpiresAt), [2050, 11, 3]);
        held.resolve();
        await release.promise;
        await route.fulfill({response});
        delivered.resolve();
      } finally {
        await response.dispose();
      }
    } catch (error) {
      held.reject(error);
      delivered.reject(error);
      await route.abort().catch(() => undefined);
    }
  };
  void held.promise.catch(() => undefined);
  void delivered.promise.catch(() => undefined);
  await page.locator('[data-cy="superadmin-tabs:settings"]').click();
  const root = page.locator('#originalApplicationSettings[aria-busy="false"]');
  await root.waitFor();
  await root.locator('[data-cy="admin-setting-warningfield"]').fill(warning);
  await root.locator('[data-cy="admin-setting-set-date"]').fill('03.11.2050');
  await root.locator('[data-cy="admin-setting-app-name"]').fill(title);
  await page.route(pattern, handler, {times: 1});
  await root.locator('[data-cy="admin-setting-submit"]').click();
  await raceWithSmokeDeadline(held.promise, 15000, () => {
    release.resolve();
    throw Error('Timed out waiting for the accepted settings update');
  });
  return async () => {
    release.resolve();
    await raceWithSmokeDeadline(delivered.promise, 15000, () => {
      throw Error('Timed out delivering the settings update to the closed editor');
    });
    await page.getByText(warning, {exact: true}).first().waitFor();
    assert.ok((await page.title()).includes(title));
    console.log('original_settings=day-first-local-warning-date-and-validation:passed');
    console.log('original_settings=late-save-refreshes-public-warning-and-title-on-logout:passed');
  };
}
