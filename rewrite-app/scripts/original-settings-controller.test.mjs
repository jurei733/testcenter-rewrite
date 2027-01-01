import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {loadWebModule, withWebImports} from './test-web-module.mjs';
import {productionApiRoutes} from '@testcenter-rewrite-app/contracts';
import {defaultApplicationSettings} from '@testcenter-rewrite-app/domain';
import {nativeAppConfigPatch} from '../packages/application/dist/packages/application/src/native-app-config.js';
const web = new URL('../apps/web/src/app/', import.meta.url);
const {nativeMonitorDefaultTexts} = await loadWebModule(web, 'native-monitor/native-monitor-default-texts');
const {originalNoticeDefaults} = await loadWebModule(web, 'original-notice-defaults');
const {OriginalApplicationSettingsController: Controller, originalWarningExpiration,
  originalWarningDay, parseOriginalWarningDate} = await loadWebModule(web, 'original-application-settings-controller');
const {originalSettingsCustomTextCatalog: catalog} = await loadWebModule(web, 'original-settings-catalog');
const textBytes = readFileSync(new URL('native-participant/shared/objects/custom-texts.json', web));
const customTextDefaults = JSON.parse(textBytes);

// Load each document profile separately, as the shipped page does. Leave the
// actual catalog, version lookup and warning expiration imports intact.
async function catalogFor(version) {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'document');
  const head = {querySelector: selector => selector === 'meta[name="testcenter-original-ui-version"]' ? {content: version} : null};
  Object.defineProperty(globalThis, 'document', {value: {head}, configurable: true});
  try {
    const url = new URL('original-settings-catalog.ts?version=' + version, web);
    return (await withWebImports(web, () => import(url.href))).originalSettingsCustomTextCatalog;
  } finally {
    if (descriptor) Object.defineProperty(globalThis, 'document', descriptor);
    else delete globalThis.document;
  }
}
const clone=v=>structuredClone(v),defer=()=>{let resolve;const promise=new Promise(done=>resolve=done);return{resolve,promise};};
const assignmentEditorPath=productionApiRoutes.admin.applicationAssets+'?includeAssignments=true';
const assignmentSnapshot=server=>({items:[],applicationSettings:clone(server),assetAssignmentIds:{}});
const fixture=(handler)=>{
 const session={token:'owned'},calls=[],accepted=[],refreshes=[],server={...clone(defaultApplicationSettings),customTexts:{gm_headline:'Stored title',unknown:'  retained  '},globalWarningText:'warning',globalWarningExpiresAt:'2099-12-23T14:00:00.000Z'};
 const controller=new Controller(async(method,path,body,token)=>{
  const call={method,path,body,token};calls.push(call);if(handler)return handler(call,server);
  if(method==='PATCH'){assert.equal(path,productionApiRoutes.admin.patchOriginalApplicationSettings);const texts=body.customTexts?{...server.customTexts,...body.customTexts}:server.customTexts;Object.assign(server,body,{customTexts:texts});return{applicationSettings:clone(server)};}
  if(path===assignmentEditorPath)return assignmentSnapshot(server);
  return path===productionApiRoutes.admin.applicationAssets?{items:[]}:{applicationSettings:clone(server)};
 },()=>session.token,value=>accepted.push(value),()=>{},(...args)=>refreshes.push(args));return{controller,session,calls,accepted,server,refreshes};
};
test('the 19.2 settings editor retains all 127 upstream labels, defaults and their order',async()=>{
 // definitions/testtaker/custom-texts.json at iqb-berlin/testcenter b6a9777.
 assert.equal(createHash('sha256').update(textBytes).digest('hex'),'d21bb253a789c48d1964578a37daa465fcb2bc3ffb336193c021d9ec72f87235');
 assert.equal(catalog.length,127);
 assert.deepEqual(await catalogFor(undefined),catalog);
 assert.deepEqual(catalog,Object.entries(customTextDefaults).map(([key,value])=>({key,label:value.label,defaultValue:value.defaultvalue,group:key.split('_')[0]})));
});
test('the 19.0 settings editor retains all 102 labels, defaults and the unlock warning in source order',async()=>{
 const entries=await catalogFor('19.0');
 // JSON of the projected entries in definitions/testtaker/custom-texts.json
 // at iqb-berlin/testcenter 19.0.0 (c35cff81383949b4664e0fdffa3ba1154d144d9d).
 assert.equal(entries.length,102);
 assert.equal(createHash('sha256').update(JSON.stringify(entries)).digest('hex'),
  '397273e513d3d8c2f202ec291c8a9af897ffead6e259d754b4e0a4fd47c48aca');
 const key='gm_control_unlock_success_warning';
 assert.equal(entries.find(entry=>entry.key===key).defaultValue,nativeMonitorDefaultTexts[key]);
 assert.equal(entries.find(entry=>entry.key==='gm_col_personLabel').defaultValue,'Teilnehmer');
 assert.equal(catalog.some(entry=>entry.key===key),false);
 assert.equal(catalog.find(entry=>entry.key==='gm_col_personLabel').defaultValue,'Login');
 assert.deepEqual(await catalogFor('19.2'),catalog);
});
test('separate custom-text save preserves the latest title, warning, unknown overrides and unsaved general fields',async()=>{
 const f=fixture();await f.controller.connect('owned');f.controller.general.appTitle='Unsaved local';
 f.server.appTitle='Changed elsewhere';f.server.customTexts.newer='Newer override';
 f.controller.setCustomText('gm_headline','  Authored\n title ');assert.equal(await f.controller.saveCustomTexts(),true);
 assert.equal(f.server.appTitle,'Changed elsewhere');assert.equal(f.server.globalWarningText,'warning');assert.equal(f.server.globalWarningExpiresAt,'2099-12-23T14:00:00.000Z');
 assert.deepEqual(f.server.customTexts,{gm_headline:'  Authored\n title ',unknown:'  retained  ',newer:'Newer override'});
 assert.equal(f.controller.general.appTitle,'Unsaved local');assert.equal(f.controller.generalDirty,true);assert.equal(f.controller.customTextChanges.size,0);
 const mutations=f.calls.filter(c=>c.method==='PATCH');assert.equal(mutations.length,1);assert.deepEqual(mutations[0].body,{customTexts:{gm_headline:'  Authored\n title '}});
 assert.equal(f.calls.filter(c=>c.method==='GET').length,2,'Saving must not first read a whole map that can become stale.');
});
test('the Source editor turns an empty edit into its default while keeping whitespace authored',async()=>{
 const f=fixture();await f.controller.connect('owned');f.controller.setCustomText('gm_headline','');
 assert.equal(f.controller.customTextValues.gm_headline,catalog.find(item=>item.key==='gm_headline').defaultValue);
 f.controller.setCustomText('gm_headline',' \t ');assert.equal(f.controller.customTextChanges.get('gm_headline'),' \t ');
 f.controller.setCustomText('gm_headline','Stored title');assert.equal(f.controller.customTextChanges.size,0);
});
test('general reset never discards a separately edited custom text or asset assignment',async()=>{
 const f=fixture();await f.controller.connect('owned');f.controller.setCustomText('gm_headline','Pending');f.controller.setAssignment('logo','asset:owned');
 f.controller.general.appTitle='changed';f.controller.resetGeneral();assert.equal(f.controller.generalDirty,false);
 assert.equal(f.controller.customTextChanges.get('gm_headline'),'Pending');assert.equal(f.controller.assignmentIds.logo,'asset:owned');
});
test('the general editor displays Original notice defaults and preserves raw configuration',async()=>{
 const f=fixture();
 const raw=clone(f.server);
 await f.controller.connect('owned');
 for(const [key,text] of Object.entries(originalNoticeDefaults))assert.equal(f.controller.general[key],text);
 assert.equal(f.controller.generalDirty,false);
 assert.deepEqual(f.server,raw);
 assert.deepEqual(f.accepted,[raw]);
 assert.equal(await f.controller.saveGeneral(),false);

 // An independent writer may add notices after the editor was opened.
 f.server.privacyNotice='External configured notice';
 f.controller.general.appTitle='Edited title';
 assert.equal(await f.controller.saveGeneral(),true);
 const save=f.calls.find(call=>call.method==='PATCH').body;
 assert.ok(Object.keys(originalNoticeDefaults).every(key=>!Object.hasOwn(save,key)));
 assert.equal(f.server.privacyNotice,'External configured notice');
 assert.equal(f.controller.general.privacyNotice,'External configured notice');
 assert.equal(f.controller.generalDirty,false);
});
test('a title change preserves the current theme and the full precision of another editor’s warning',async()=>{
 const f=fixture();
 await f.controller.connect('owned');
 const other={themeName:'Sekundar',globalWarningText:'Other warning',globalWarningExpiresAt:'2099-12-23T12:43:35.123Z'};
 Object.assign(f.server,other);
 f.controller.general.appTitle='New title';
 assert.equal(await f.controller.saveGeneral(),true);
 assert.deepEqual(f.calls.find(call=>call.method==='PATCH').body,{appTitle:'New title'});
 for(const [key,value] of Object.entries(other))assert.equal(f.server[key],value);
 assert.equal(f.controller.general.themeName,'Sekundar');
 assert.equal(f.controller.general.globalWarningText,other.globalWarningText);
 assert.equal(f.controller.generalDirty,false);
});
test('a warning text edit keeps the stored minute and second, and only an edited expiry rounds to the hour',async()=>{
 const f=fixture();
 const precise='2099-12-23T14:43:35.123Z';
 f.server.globalWarningExpiresAt=precise;
 await f.controller.connect('owned');
 f.server.appTitle='Remote title';
 f.controller.general.globalWarningText='';
 assert.equal(await f.controller.saveGeneral(),true);
 assert.deepEqual(f.calls.at(-1).body,{globalWarningText:''});
 assert.equal(f.server.globalWarningExpiresAt,precise);
 assert.equal(f.controller.general.appTitle,'Remote title');
 f.controller.general.warningDay='2099-12-28';
 f.controller.general.warningHour='10';
 f.server.globalWarningText='Remote warning';
 assert.equal(await f.controller.saveGeneral(),true);
 assert.deepEqual(f.calls.at(-1).body,{globalWarningExpiresAt:new Date(2099,11,28,10).toISOString()});
 assert.equal(f.server.globalWarningText,'Remote warning');
 f.controller.general.warningDay='';
 assert.equal(await f.controller.saveGeneral(),true);
 assert.deepEqual(f.calls.at(-1).body,{globalWarningExpiresAt:null});
});
test('saving the real form sends midnight for an empty hour and keeps explicit 00 and 23 local', async () => {
  for (const [hour, expected] of [['', 0], ['00', 0], ['23', 23]]) {
    const f = fixture();
    await f.controller.connect('owned');
    f.controller.general.warningDay = '2099-12-28';
    f.controller.general.warningHour = hour;
    assert.equal(await f.controller.saveGeneral(), true);
    assert.deepEqual(f.calls.filter(call => call.method === 'PATCH').map(call => call.body),
      [{globalWarningExpiresAt: new Date(2099, 11, 28, expected).toISOString()}]);
    assert.equal(f.controller.general.warningHour, String(expected).padStart(2, '0'));
    assert.equal(f.controller.generalDirty, false);
  }
});

test('native warning hour distinguishes omission, empty input, clearing, DST and precise echoes', () => {
  const expiry = (day, hour, previous = null) =>
    nativeAppConfigPatch({globalWarningExpiredDay: day, globalWarningExpiredHour: hour},
      {...defaultApplicationSettings, globalWarningExpiresAt: previous}, 'Europe/Berlin').globalWarningExpiresAt;
  const previous = '2026-10-25T00:31:14.123Z';
  assert.equal(expiry(undefined, undefined, previous), undefined);
  assert.equal(expiry('2026-10-25T00:00:00', '02', previous), undefined);
  assert.equal(expiry('2026-11-02', undefined, previous), '2026-11-02T01:00:00.000Z');
  for (const h of [null, '', '0', '00']) {
    assert.equal(expiry('2026-11-02', h, previous), '2026-11-01T23:00:00.000Z');
  }
  assert.equal(expiry('2026-11-02', ''), '2026-11-01T23:00:00.000Z');
  assert.equal(expiry('2026-11-02', undefined), '2026-11-01T23:00:00.000Z');
  assert.equal(expiry('2026-07-12', '23'), '2026-07-12T21:00:00.000Z');
  assert.equal(expiry('', '13', previous), null);
  assert.equal(expiry(null, undefined, previous), null);
  const invalid = {statusCode: 400, errorCode: 'application_warning_expiration_invalid'};
  assert.throws(() => expiry('2026-03-29', '02'), invalid);
  for (const hour of ['24', ' ', -1, 0, '00:00']) assert.throws(() => expiry('2026-11-02', hour), invalid);
});

test('editing a configured notice and clearing it are explicit patch operations',async()=>{
 const f=fixture();
 f.server.legalNoticeHtml='<p>Owned notice</p>';
 await f.controller.connect('owned');
 assert.equal(f.controller.general.legalNoticeHtml,'<p>Owned notice</p>');
 f.controller.general.legalNoticeHtml='';
 assert.equal(await f.controller.saveGeneral(),true);
 const clear=f.calls.find(call=>call.method==='PATCH').body;
 assert.equal(clear.legalNoticeHtml,'');
 assert.equal(f.server.legalNoticeHtml,'');
 assert.equal(f.controller.general.legalNoticeHtml,originalNoticeDefaults.legalNoticeHtml);
 assert.equal(f.controller.generalDirty,false);
});
test('general and assignment writes leave the other editor maps out of their replacement payload',async()=>{
 const f=fixture();await f.controller.connect('owned');f.controller.general.appTitle='Saved';assert.equal(await f.controller.saveGeneral(),true);
 const general=f.calls.find(c=>c.method==='PATCH').body;assert.equal(Object.hasOwn(general,'customTexts'),false);assert.equal(Object.hasOwn(general,'assetAssignments'),false);
 f.controller.setAssignment('logo','asset:owned');await f.controller.saveAssignments();const body=f.calls.filter(c=>c.method==='PATCH').at(-1).body;
 assert.deepEqual(body,{assetAssignmentIds:{logo:'asset:owned'},expectedAssetAssignmentIds:{}});
 f.controller.setAssignment('logo',undefined);
 assert.equal(await f.controller.saveAssignments(),true);
 assert.deepEqual(f.calls.at(-1).body,{assetAssignmentIds:{},expectedAssetAssignmentIds:{logo:'asset:owned'}});
});
test('a same-name catalog refresh keeps the selected asset ID and a stale save requires a new selection',async()=>{
 const previous={applicationAssetId:'asset:old',originalName:'shared.png'};
 const replacement={applicationAssetId:'asset:new',originalName:'shared.png'};
 const illustration={applicationAssetId:'asset:illustration',originalName:'illustration.png'};
 let refreshed=false;
 const f=fixture((call,server)=>{
  if(call.path===assignmentEditorPath)return {...assignmentSnapshot(server),items:refreshed?[replacement,illustration]:[previous,illustration],
   assetAssignmentIds:refreshed?{}:{logo:previous.applicationAssetId}};
  if(call.method==='PATCH'){
   if(call.body.assetAssignmentIds.logo===previous.applicationAssetId)throw {error:'application_asset_assignment_stale'};
   return {applicationSettings:clone(server)};
  }
  if(call.method==='POST'){refreshed=true;return {applicationAsset:replacement};}
  if(call.path===productionApiRoutes.admin.applicationAssets)return {items:[replacement,illustration]};
  return {applicationSettings:clone(server)};
 });
 assert.equal(await f.controller.connect('owned'),true);
 assert.equal(await f.controller.uploadAsset(async()=>replacement),true);
 f.controller.setAssignment('loginIllustration',illustration.applicationAssetId);
 assert.equal(await f.controller.saveAssignments(),false);
 assert.match(f.controller.problem,/inzwischen entfernt/);
 assert.deepEqual(f.calls.filter(call=>call.method==='PATCH').map(call=>call.body),[
  {assetAssignmentIds:{logo:previous.applicationAssetId,loginIllustration:illustration.applicationAssetId},
   expectedAssetAssignmentIds:{logo:previous.applicationAssetId}}
 ]);
 assert.equal(await f.controller.connect('owned'),true);
 assert.deepEqual(f.controller.assignmentIds,{});
 f.controller.setAssignment('logo',replacement.applicationAssetId);
 assert.equal(await f.controller.saveAssignments(),true);
 assert.deepEqual(f.calls.at(-1).body,{assetAssignmentIds:{logo:replacement.applicationAssetId},expectedAssetAssignmentIds:{}});
});
test('a failed assignment snapshot never allows an empty replacement save',async()=>{
 const f=fixture((call,server)=>{
  if(call.path===assignmentEditorPath)throw {error:'owned_refresh_failure'};
  return {applicationSettings:clone(server)};
 });
 assert.equal(await f.controller.connect('owned'),false);
 assert.equal(f.controller.ready,true);
 assert.equal(await f.controller.saveAssignments(),false);
 assert.equal(f.calls.some(call=>call.method==='PATCH'),false);
});
test('a retired save acknowledgement cannot apply settings or replace the current editor',async()=>{
 const held=defer();const f=fixture((call,server)=>call.method==='PATCH'?held.promise:call.path===assignmentEditorPath?assignmentSnapshot(server):{applicationSettings:clone(server)});
 await f.controller.connect('owned');f.controller.general.appTitle='changed';const save=f.controller.saveGeneral();f.session.token='replacement';f.controller.destroy();held.resolve({applicationSettings:{...clone(f.server),appTitle:'retired acknowledgement'}});
 assert.equal(await save,false);assert.equal(f.calls.filter(c=>c.method==='PATCH').length,1);assert.equal(f.accepted.length,1);assert.equal(f.controller.settings.appTitle,defaultApplicationSettings.appTitle);
});
test('a file read owns its original session and cannot upload under a replacement login',async()=>{
 const held=defer(),f=fixture();await f.controller.connect('owned');const upload=f.controller.uploadAsset(()=>held.promise);
 f.session.token='replacement';f.controller.destroy();held.resolve({originalName:'owned.png',mediaType:'image/png',dataBase64:'owned'});
 assert.equal(await upload,false);assert.equal(f.calls.some(c=>c.method==='POST'),false);assert.deepEqual(f.controller.assets,[]);
});
test('a failed settings response retains the exact pending custom edit for an explicit retry',async()=>{
 let fail=true;const f=fixture((call,server)=>{if(call.method==='PATCH'){if(fail)throw{error:'owned'};return{applicationSettings:{...clone(server),...call.body}};}return call.path===assignmentEditorPath?assignmentSnapshot(server):{applicationSettings:clone(server)};});
 await f.controller.connect('owned');f.controller.setCustomText('gm_headline','Pending');assert.equal(await f.controller.saveCustomTexts(),false);
 assert.equal(f.controller.customTextChanges.get('gm_headline'),'Pending');fail=false;assert.equal(await f.controller.saveCustomTexts(),true);assert.equal(f.controller.customTextChanges.size,0);
});
test('local calendar day/hour conversion uses the selected local date and validates real days',()=>{
 const stamp=originalWarningExpiration('2099-07-12','13'),date=new Date(stamp);assert.equal(originalWarningDay(date),'2099-07-12');assert.equal(date.getHours(),13);
 assert.equal(new Date(originalWarningExpiration('2099-07-12','')).getHours(),0);assert.equal(originalWarningExpiration('','13'),null);
 assert.throws(()=>originalWarningExpiration('2099-02-31','13'));
});

test('Source deletion requests the explicit cascade and refreshes accepted assignments without replay after a read failure',async()=>{
 let deleted=false,reads=0;const f=fixture((call,server)=>{
  if(call.method==='DELETE'){assert.deepEqual(call.body,{cascadeAssignments:true});deleted=true;return{};}
  if(call.path===assignmentEditorPath){
   if(deleted){reads++;throw{error:'owned_refresh_failure'};}
   return assignmentSnapshot(server);
  }
  return{applicationSettings:clone(server)};
 });
 await f.controller.connect('owned');f.controller.assets=[{applicationAssetId:'owned',originalName:'owned.png'}];
 assert.equal(await f.controller.deleteAsset('owned'),false);assert.equal(reads,1);assert.deepEqual(f.controller.assets,[]);
 assert.equal(await f.controller.saveAssignments(),false);
 assert.equal(f.calls.filter(call=>call.method==='DELETE').length,1);
});

test('a late successful settings write refreshes public data without publishing the retired editor snapshot',async()=>{
 for(const phase of ['home','logout','new session','failed','current']){
  const held=Promise.withResolvers();
  const f=fixture((call,server)=>call.method==='PATCH'?held.promise:
   call.path===assignmentEditorPath?assignmentSnapshot(server):{applicationSettings:clone(server)});
  await f.controller.connect('owned');
  const before=clone(f.server);
  f.controller.general.globalWarningText='Maintenance works';
  f.controller.general.appTitle='Updated title';
  const save=f.controller.saveGeneral();
  if(phase==='home'||phase==='failed')f.controller.destroy();
  if(phase==='logout')f.session.token='';
  if(phase==='new session'){
   f.session.token='next';
   await f.controller.connect('next');
   f.controller.general.appTitle='Unsaved current title';
  }
  if(phase==='failed')held.reject(Error('not saved'));
  else held.resolve({applicationSettings:{...before,appTitle:'Updated title',globalWarningText:'Maintenance works'}});
  assert.equal(await save,phase==='current');
  assert.equal(f.calls.filter(call=>call.method==='PATCH').length,1);
  assert.deepEqual(f.refreshes,phase==='failed'||phase==='current'?[]:[[]]);
  assert.equal(f.accepted.at(-1).appTitle,phase==='current'?'Updated title':before.appTitle);
  if(phase==='new session')assert.equal(f.controller.general.appTitle,'Unsaved current title');
 }
});

test('warning dates keep the local calendar day for German and ISO input and reject invalid dates',()=>{
 for (const [value,day] of [['03.11.2050','2050-11-03'],[' 29.12.2050 ','2050-12-29'],['3.1.2050','2050-01-03'],
   ['29.02.2048','2048-02-29'],['2050-01-02','2050-01-02']]) {
   const input=parseOriginalWarningDate(value);
   assert.equal(originalWarningDay(input), day);
   const expires=new Date(originalWarningExpiration(originalWarningDay(input),'13'));
   assert.equal(originalWarningDay(expires),day);
   assert.equal(expires.getHours(),13);
 }
 for (const value of ['31.02.2050','12.13.2050','00.12.2050','29.02.2050','2050-02-29','01.01.01','03.11.']) {
   assert.equal(Number.isNaN(parseOriginalWarningDate(value).getTime()),true,value);
 }
 for (const value of [null,undefined,'','12/12/2050','2050-01-02T13:00:00.000Z',new Date(2050,0,2)]) {
   assert.equal(parseOriginalWarningDate(value),undefined);
 }
});
