import assert from "node:assert/strict";
import {spawn} from "node:child_process";
import {access,mkdir,mkdtemp,rm,writeFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join,resolve} from "node:path";
import {DatabaseSync} from "node:sqlite";
import {chromium} from "playwright";
import {localDemoSourcePackage} from "../apps/api/dist/apps/api/src/local-demo-bootstrap.js";
import {loadOriginalVisualReference,assertOriginalVisualBrowser,assertOriginalVisualCase} from "./qualified-original-visuals.mjs";
import {raceWithSmokeDeadline} from "./smoke-deadline.mjs";
import {readNativeSmokeResponse,stopNativeSmokeServer} from "./native-monitor-smoke-io.mjs";
import {createServerRequestFailureGate} from "./server-request-failure-gate.mjs";
import {createSmokeRouteFailureGate} from "./smoke-route-failure-gate.mjs";

const root=resolve(process.env.UI_SMOKE_FRONTEND_ROOT||".");
await access(join(root,"dist/apps/web/browser/index.html"));
const reference=await loadOriginalVisualReference("original-player-exit");
assert.equal(reference.referenceRevision,"ee2ab9ab64bd91209ef8534bbe6005838024e46d");
const requestedCases=process.env.UI_SMOKE_ONLY_CASE?.split(",");
const cases=Object.keys(reference.measurements).filter(key=>!requestedCases||requestedCases.includes(key));
if(requestedCases)assert.deepEqual([...cases].sort(),[...requestedCases].sort());
const scratch=await mkdtemp(join(tmpdir(),"testcenter-native-player-exit-"));
const artifacts=resolve(process.env.UI_SMOKE_ARTIFACT_DIR||scratch,"original-player-exit");
await mkdir(artifacts,{recursive:true});
console.log("owned_artifacts="+artifacts);
const sqliteFile=join(scratch,"owner.sqlite");
const server=spawn(process.execPath,["--input-type=module","-e",`
 import {createProductionApiServer} from ${JSON.stringify(new URL("../apps/api/dist/apps/api/src/index.js",import.meta.url).href)};
 import {bindNativeSmokeServerOwner} from ${JSON.stringify(new URL("./native-monitor-smoke-io.mjs",import.meta.url).href)};
 const server=await createProductionApiServer();
 bindNativeSmokeServerOwner(server);
 server.listen(0,"127.0.0.1",()=>process.send({port:server.address().port}));
`],{cwd:root,env:{
 ...process.env,FIRST_SLICE_STORE:"sqlite",FIRST_SLICE_SQLITE_FILE:sqliteFile,FIRST_SLICE_BOOTSTRAP_DEMO:"true",
 FIRST_SLICE_OPERATOR_AUTH_REQUIRED:"true",FIRST_SLICE_PROOF_OF_WORK_SCOPES:"",REQUIRE_LOGIN_PASSWORD:"false",
 FIRST_SLICE_XML_SCHEMA_PROFILE:"original-19",FIRST_SLICE_XML_SCHEMA_DOWNLOAD:"false",
 FIRST_SLICE_XML_SCHEMA_CACHE:process.env.FIRST_SLICE_XML_SCHEMA_CACHE||join(root,".data/original-xml-schemas")
},stdio:["ignore","pipe","pipe","ipc"]});
const failureGate=createServerRequestFailureGate();
failureGate.observeStream(server.stdout);
failureGate.observeStream(server.stderr);
const baseWorkspace="/api/v1/tenants/demo-tenant/workspaces";
const operatorPassword="demo-admin-password";
const demo=JSON.parse(localDemoSourcePackage.sourceDocument);
const player=demo.playerEntries[0].html;
const sessionKey="testcenter-native-monitor-session";
const pathOf=message=>new URL(message.url()).pathname;
const states={},errors=[];
let browser,operator,base;

async function request(method,path,body,{token,admin=false,status=200}={}){
 const response=await readNativeSmokeResponse(base+path,{method,headers:{
  ...(token?{AuthToken:token}:{}),...(admin?{Authorization:"Bearer "+operator}:{}),
  ...(body===undefined?{}:{"Content-Type":"application/json"})
 },...(body===undefined?{}:{body:JSON.stringify(body)})});
 assert.equal(response.status,status,method+" "+path+" returned "+response.status+" "+response.text);
 return response.text;
}

function xml(type,schema,body){
 return `<${type} xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:noNamespaceSchemaLocation="https://w3id.org/iqb/spec/${schema}">${body}</${type}>`;
}

async function setup(key,theme,hidden,restriction){
 const workspaceKey="player-exit-"+key.toLowerCase(),workspace=baseWorkspace+"/"+workspaceKey;
 await request("POST",baseWorkspace,{workspaceKey,displayName:workspaceKey},{admin:true,status:201});
 const upload=async(fileName,sourceDocument,mediaType="application/xml")=>{
  const {importJob}=JSON.parse(await request("POST",workspace+"/files",{fileName,sourceDocument,mediaType},{admin:true,status:201}));
  assert.notEqual(importJob?.status,"failed",fileName+": "+JSON.stringify(importJob?.diagnostics));
 };
 await upload("testcenter-demo-player-1.0.html",player,"text/html");
 await upload("Unit.xml",xml("Unit","unit-xml/17.6",
  '<Metadata><Id>UNIT-INTRO</Id><Label>Logo Aufgabe</Label></Metadata>'+
  '<Definition player="testcenter-demo-player@1.0.0">'+demo.bookletEntries[0].unitEntries[0].unitDefinition+'</Definition>'));
 const config={header_hidden:hidden?"TRUE":"FALSE",toolbar_show_unit_list:"FALSE",toolbar_show_fullscreen_button:"FALSE",
  toolbar_show_reload_button:"FALSE",navbar_unit_label:"HIDDEN",navbar_page_label:"HIDDEN",lock_test_on_termination:"OFF"};
 const unit='<Unit id="UNIT-INTRO" label="Logo Aufgabe"/>';
 const units=restriction==="none"?unit:`<Testlet id="timed" label="Zeitblock"><Restrictions><TimeMax minutes="5" leave="${restriction}"/></Restrictions>${unit}</Testlet>`;
 await upload("Booklet.xml",xml("Booklet","testcenter-booklet-xml/18.0",
  "<Metadata><Id>OWNED-EXIT</Id><Label>Logo Testheft</Label></Metadata><BookletConfig>"+
  Object.entries(config).map(([field,value])=>`<Config key="${field}">${value}</Config>`).join("")+
  "</BookletConfig><Units>"+units+"</Units>"));
 await request("POST",workspace+"/participant-roster",{rosterText:xml("Testtakers","testcenter-testtaker-xml/18.0",
  '<Metadata/><Group id="OWNED.EXIT" label="Exit Group"><Login mode="run-hot-return" name="exit-person">'+
  '<Booklet>OWNED-EXIT</Booklet></Login></Group>')},{admin:true,status:201});
 await request("PATCH","/api/v1/admin/application-settings",{themeName:theme},{admin:true});
 return {workspace,workspaceKey};
}

function waitResponse(page,method,path,condition=()=>true){
 const response=page.waitForResponse(item=>item.request().method()===method&&pathOf(item)===path&&condition(item));
 void response.catch(()=>{});
 return response;
}

async function login(page){
 await page.goto(base+"/app/native-start/login");
 await page.getByRole("textbox",{name:"Anmeldename",exact:true}).fill("exit-person");
 const created=waitResponse(page,"PUT","/test");
 const signed=waitResponse(page,"PUT","/session/login");
 await page.locator("[data-cy=login-user]").click();
 assert.equal((await signed).status(),200);
 const start=await created;
 assert.equal(start.status(),201);
 assert.deepEqual(start.request().postDataJSON(),{bookletName:"OWNED-EXIT"});
 const id=(await start.text()).trim();
 assert.match(id,/^[1-9]\d*$/);
 await page.waitForURL(new RegExp("/app/native-test/"+id+"/u/1(?:[?#]|$)"));
 const token=await page.evaluate(key=>localStorage.getItem(key),sessionKey);
 assert.ok(token);
 return {id,token};
}

function durable(id){
 const db=new DatabaseSync(sqliteFile,{readOnly:true});
 try {
  db.exec("PRAGMA busy_timeout=1000");
  const row=db.prepare(`SELECT t.original_test_state_json controller,
    json_extract(t.original_result_state_json,'$.nativeTestletTimers') timers,
    u.unit_json unit, t.locked
   FROM original_test_numbers n JOIN test_runs t ON t.test_run_id=n.test_run_id
   JOIN original_native_units u ON u.test_run_id=t.test_run_id
   WHERE n.test_number=? AND u.unit_name='UNIT-INTRO'`).get(id);
  assert.ok(row);
  return {...row,controller:JSON.parse(row.controller),timers:JSON.parse(row.timers||"{}")};
 } finally {db.close();}
}

async function holdUnitStart(page) {
 const path=/\/test\/\d+\/unit\/UNIT-INTRO\/(state|log|response)$/;
 const release=Promise.withResolvers(),gate=createSmokeRouteFailureGate();
 const writes=[];
 let held=0,established=false,expected=[];
 const onResponse=reply=>{
  if(path.test(reply.url())&&reply.request().method()==="PATCH"&&reply.status()===200)established=true;
 };
 const onRequest=request=>{
  if(path.test(request.url())&&request.method()==="PUT")
   writes.push({id:request.headers()["x-native-delivery-id"],established});
 };
 const hold=gate.wrap("initial Unit state held until early answer and log are both ready",async route=>{
  if(route.request().method()==="PATCH"){
   held++;
   await release.promise;
  }
  await route.continue();
 });
 page.on("response",onResponse);
 page.on("request",onRequest);
 await page.route(path,hold);
 return {
  async checkQueued(){
   // Wait for the real buffer to expire. Do not rely on a guessed delay.
   const ready=await page.waitForFunction(()=>{
    const packets=Object.keys(localStorage).filter(key=>key.startsWith("testcenter-native-unit-journal:v1:"))
     .flatMap(key=>JSON.parse(localStorage.getItem(key)).entries)
     .filter(p=>p.unitAlias==="UNIT-INTRO"&&p.phase==="ready"&&p.kind!=="state");
    return packets.some(p=>p.kind==="response")&&packets.some(p=>p.kind==="log")&&packets.map(p=>p.id);
   });
   expected=await ready.jsonValue();
   await ready.dispose();
   assert.ok(held>0);
   assert.deepEqual(writes,[]);
   release.resolve();
  },
  async checkDelivered(){
   await page.waitForFunction(ids=>Object.keys(localStorage)
    .filter(key=>key.startsWith("testcenter-native-unit-journal:v1:"))
    .every(key=>JSON.parse(localStorage.getItem(key)).entries.every(p=>!ids.includes(p.id))),expected);
   assert.ok(expected.length>=2&&writes.every(row=>row.established));
   assert.deepEqual(writes.map(row=>row.id).sort(),expected.sort());
   console.log("original_player_exit_unit_start=early-logs-and-response-after-receipt:passed");
  },
  async clean(){
   release.resolve();
   await gate.settle();
   await page.unroute(path,hold);
   page.off("response",onResponse);
   page.off("request",onRequest);
   gate.assertHealthy();
  }
 };
}

async function saveAnswer(page,field,unitPath,answer,token,holdFirst,unitStart){
 const responsePath=unitPath+"/response";
 const bufferMatch=value=>response=>response.request().postDataJSON()?.dataParts?.answer===value;
 const stateSaved=waitResponse(page,"PATCH",unitPath+"/state",response=>
  response.request().postDataJSON()?.newState?.some(row=>row.key==="RESPONSE_PROGRESS"&&row.content==="complete"));
 await field.evaluate(input=>{
  window.ownedExitInputs=[];
  input.addEventListener("input",event=>window.ownedExitInputs.push({trusted:event.isTrusted,value:input.value}));
 });
 await page.evaluate(()=>{
  window.ownedExitPlayerValues=[];
  addEventListener("message",event=>{
   if(event.source===document.querySelector("iframe")?.contentWindow&&event.data?.type==="vopStateChangedNotification"){
    window.ownedExitPlayerValues.push(event.data.unitState?.dataParts?.answer);
   }
  });
 });
 let firstDelivery;
 const deliveryOf=response=>response.request().headers()["x-native-delivery-id"];
 const saved=waitResponse(page,"PUT",responsePath,response=>bufferMatch(answer)(response)&&
  (!holdFirst||firstDelivery&&deliveryOf(response)!==firstDelivery));
 const receiptIds=[];
 const accept=async response=>{
  const reply=await response;
  assert.equal(reply.status(),201);
  await reply.finished();
  const id=deliveryOf(reply);
  assert.match(id,/^[\da-f-]{36}$/);
  receiptIds.push(id);
  return reply.request().postDataJSON().timeStamp;
 };
 const inputs=[answer];
 if(holdFirst){
  inputs.push(answer+" ",answer);
  const acknowledged=waitResponse(page,"PUT",responsePath,response=>bufferMatch(answer)(response)&&
   firstDelivery&&deliveryOf(response)===firstDelivery);
  const committed=Promise.withResolvers(),release=Promise.withResolvers();
  void committed.promise.catch(()=>{});
  const routeGate=createSmokeRouteFailureGate();
  let parked=false,delivered=false, failure;
  void acknowledged.then(()=>{delivered=true;},()=>{});
  const handler=routeGate.wrap("first owned answer committed before delivery acknowledgement",async route=>{
   if(parked||route.request().postDataJSON()?.dataParts?.answer!==answer)return route.continue();
   parked=true;
   firstDelivery=route.request().headers()["x-native-delivery-id"];
   try {
    const upstream=await route.fetch();
    assert.equal(upstream.status(),201);
    committed.resolve();
    await release.promise;
    await route.fulfill({response:upstream});
   }catch(error){committed.reject(error);throw error;}
  });
  const url=base+responsePath;
  await page.route(url,handler);
  try{
   await field.fill(answer);
   await raceWithSmokeDeadline(committed.promise,12_000,()=>{throw Error("First native answer did not commit");});
   assert.equal(JSON.parse(await request("GET",unitPath,undefined,{token})).dataParts.answer,answer);
   assert.equal(delivered,false);
   // The final bytes are unchanged but must have their own newer delivery.
   await field.press("End");
   await field.press("Space");
   await field.press("Backspace");
   assert.equal(await field.inputValue(),answer);
   release.resolve();
   const firstClock=await accept(acknowledged);
   const laterClock=await accept(saved);
   assert.notEqual(receiptIds[0],receiptIds[1]);
   assert.ok(Number(laterClock)>Number(firstClock));
  }catch(error){failure=error;}
  finally{
   release.resolve();
   await routeGate.settle();
   await page.unroute(url,handler);
  }
  const routeFailure=routeGate.failure(failure);
  if(routeFailure)throw routeFailure;
 }else{
  await field.fill(answer);
  await unitStart?.checkQueued();
  await accept(saved);
 }
 assert.equal((await stateSaved).status(),200);
 const observed=await field.evaluate(()=>window.ownedExitInputs);
 assert.ok(observed.length&&observed.every(event=>event.trusted));
 const values=observed.map(event=>event.value);
 assert.deepEqual(values.filter((value,index)=>index===0||values[index-1]!==value),inputs);
 await page.waitForFunction(count=>window.ownedExitPlayerValues.length>=count,values.length);
 assert.deepEqual(await page.evaluate(()=>window.ownedExitPlayerValues),values);
 assert.equal(JSON.parse(await request("GET",unitPath,undefined,{token})).dataParts.answer,answer);
 await unitStart?.checkDelivered();
 return receiptIds;
}

async function settled(page){
 await page.waitForFunction(()=>document.getAnimations().filter(animation=>
  animation.effect?.getComputedTiming().iterations!==Infinity).every(animation=>!animation.pending&&animation.playState!=="running"));
}

async function capture(page,logo){
 const dimensions=node=>{
  const b=node.getBoundingClientRect(),s=getComputedStyle(node);
  return {x:b.x,y:b.y,width:b.width,height:b.height,font:s.font,color:s.color,
   background:s.backgroundColor,padding:s.padding,borderRadius:s.borderRadius};
 };
 const player={logo:await logo.evaluate(dimensions),logoImage:await logo.locator("img").evaluate(dimensions)};
 const dialog=page.locator("mat-dialog-container");
 if(!await dialog.count())return {player};
 const title=dialog.locator('[data-cy="dialog-title"],mat-dialog-title,[mat-dialog-title]');
 const content=dialog.locator('[data-cy="dialog-content"],mat-dialog-content');
 return {player,dialog:{role:await dialog.getAttribute("role"),box:await dialog.evaluate(dimensions),
  title:await title.textContent(),content:await content.textContent(),
  buttons:await Promise.all((await dialog.getByRole("button").all()).map(async button=>
   ({text:(await button.innerText()).trim(),box:await button.evaluate(dimensions)})))},
  activeTag:await page.evaluate(()=>document.activeElement?.tagName)};
}

async function checkResumedUnitGap(page,starterCard,logo,field,dialog,id,writes,answer){
 const path="/test/"+id;
 const readUnit=base+path+"/unit/UNIT-INTRO/alias/UNIT-INTRO";
 const blocked=Promise.withResolvers(),release=Promise.withResolvers();
 const routeGate=createSmokeRouteFailureGate();
 let parked=false,failure;
 const hold=routeGate.wrap("resumed Unit response remains pending at logo activation",async route=>{
  if(parked||route.request().method()!=="GET")return route.continue();
  parked=true;
  blocked.resolve();
  await release.promise;
  await route.continue();
 });
 await page.route(readUnit,hold);
 try{
  const priorWrites=writes.length;
  const start=waitResponse(page,"PUT","/test");
  await starterCard.getByRole("button",{name:"Weiter",exact:true}).click();
  assert.equal((await (await start).text()).trim(),id);
  await raceWithSmokeDeadline(blocked.promise,12_000,()=>{throw Error("Resumed native Unit response was not held");});
  await logo.waitFor();
  await logo.click();
  // Source returns from the loading view without letting an unready Unit
  // produce a termination or a confirmation against a stale frame.
  await page.waitForURL(/\/app\/native-start(?:\/starter)?(?:[?#]|$)/);
  assert.equal(await dialog.count(),0);
  assert.equal(await page.locator("iframe").count(),0);
  assert.equal(writes.length,priorWrites);
  release.resolve();
  await routeGate.settle();
  const reopened=waitResponse(page,"PUT","/test");
  await starterCard.getByRole("button",{name:"Weiter",exact:true}).click();
  assert.equal((await (await reopened).text()).trim(),id);
  await page.waitForURL(new RegExp("/app/native-test/"+id+"/u/1(?:[?#]|$)"));
  await field.waitFor();
  await page.waitForFunction(()=>document.querySelector("iframe")?.inert===false);
  assert.equal(await field.inputValue(),answer);
  assert.equal(writes.length,priorWrites);
  await logo.click();
  await dialog.waitFor();
  await settled(page);
  const terminated=waitResponse(page,"PATCH",path+"/state",response=>response.request().postDataJSON()?.some(row=>
   row.key==="CONTROLLER"&&row.content==="TERMINATED"));
  await dialog.getByRole("button",{name:"Bestätigen",exact:true}).click();
  assert.equal((await terminated).status(),200);
  await starterCard.waitFor();
  assert.equal(writes.length,priorWrites+1);
 }catch(error){failure=error;}
 finally{
  release.resolve();
  await routeGate.settle();
  await page.unroute(readUnit,hold);
 }
 const routeFailure=routeGate.failure(failure);
 if(routeFailure)throw routeFailure;
}

function sourcePlayerGeometry(visual, hidden, screen, width){
 if(!hidden||screen!=="mobile")return visual.player;
 // Julian's 8304d35 keeps the hidden-header logo in normal mobile flow so
 // it cannot cover test controls. All other visual fields remain exact.
 const {logo,logoImage}=visual.player;
 const imageHeight=40, rightGap=16;
 const imageWidth=Math.round(logoImage.width*imageHeight/logoImage.height*64)/64;
 const x=width-rightGap-imageWidth;
 return {logo:{...logo,x,width:imageWidth,y:logo.y+imageHeight-logoImage.height},
  logoImage:{...logoImage,x,width:imageWidth,height:imageHeight}};
}

async function checkHiddenMobileSpace(logo){
 const controls=await logo.evaluate(link=>{
  const image=link.querySelector("img"),toolbar=document.querySelector('[data-cy="unit-screenheader"]');
  const player=document.querySelector("iframe");
  const box=image.getBoundingClientRect();
  const hit=document.elementFromPoint(box.x+box.width/2,box.y+box.height/2);
  return {logoBottom:box.bottom,toolbarTop:toolbar.getBoundingClientRect().top,playerTop:player.getBoundingClientRect().top,
   hitsLogo:hit?.closest('a')===link};
 });
 assert.equal(controls.hitsLogo,true);
 assert.ok(controls.toolbarTop-controls.logoBottom>=8,"The logo must leave space ahead of the Player toolbar.");
 assert.ok(controls.playerTop-controls.logoBottom>=8,"The logo must leave space ahead of the live Player.");
 return controls;
}

async function checkCase(key){
 const [,theme,screen,header,restriction]=key.match(/^(Primar|Sekundar|Erwachsene)-(desktop|mobile)-(header|hidden)-(none|confirm|forbidden)$/);
 const hidden=header==="hidden";
 const visual=reference.measurements[key];
 assertOriginalVisualCase(reference,key);
 const {workspace,workspaceKey}=await setup(key,theme,hidden,restriction);
 const viewport=screen==="desktop"?{width:1280,height:720}:{width:390,height:844};
 const context=await browser.newContext({viewport,locale:"de-DE"}),page=await context.newPage();
 page.setDefaultTimeout(18_000);
 page.on("pageerror",error=>errors.push({key,error:String(error)}));
 const state=states[key]={};
 const unitStart=key==="Primar-desktop-hidden-forbidden"?await holdUnitStart(page):undefined;
 try {
  const {id,token}=await login(page);
  const path="/test/"+id;
  const logo=page.locator('app-native-run-host a[aria-label="Gehe zur Startseite"]');
  const field=page.frameLocator("iframe").locator("#demoPlayerAnswer");
  await logo.waitFor();
  assert.equal(await logo.getAttribute("href"),"/app/native-start");
  await field.waitFor();
  await page.evaluate(()=>document.fonts.ready);
  await settled(page);
  state.player=(await capture(page,logo)).player;
  assert.equal(await page.locator("app-native-run-host .standalone-logo").count(),hidden?1:0);
  assert.equal(await logo.evaluate(n=>n.tagName),"A");
  if(hidden&&screen==="mobile")state.hiddenMobile=await checkHiddenMobileSpace(logo);
  const writes=[];
  page.on("request",r=>{
   if(r.method()!=="PATCH")return;
   const body=r.postDataJSON();
   if(pathOf(r)===path+"/timer"||pathOf(r)===path+"/lock"||
      pathOf(r)===path+"/state"&&body.some?.(row=>row.key==="CONTROLLER"&&row.content.startsWith("TERMINATED"))){
    writes.push({path:pathOf(r),body});
   }
  });
  const selected=page.url();
  const popups=[];
  context.on("page",popup=>popups.push(popup));
  await logo.evaluate(link=>link.addEventListener("click",event=>setTimeout(()=>{
   (window.ownedLogoClicks??=[]).push({defaultPrevented:event.defaultPrevented,ctrl:event.ctrlKey,meta:event.metaKey});
  },0),{once:true}));
  await logo.click({modifiers:["ControlOrMeta"]});
  await page.waitForFunction(()=>window.ownedLogoClicks?.length===1);
  state.modified={events:await page.evaluate(()=>window.ownedLogoClicks),popups:popups.length};
  for(const popup of popups)await popup.close();
  assert.equal(page.url(),selected);
  assert.deepEqual(writes,[]);

  const answer=`Own ${key}\n Ω  exact whitespace  `;
  const receiptIds=await saveAnswer(page,field,path+"/unit/UNIT-INTRO",answer,token,key==="Primar-desktop-header-forbidden",unitStart);
  state.answerDeliveries=receiptIds.length;
  const before=durable(id);
  assert.equal(before.controller.CONTROLLER,"RUNNING");
  const retained=()=>{
   const stateAfter=durable(id);
   assert.equal(stateAfter.controller.CONTROLLER,"RUNNING");
   assert.equal(stateAfter.unit,before.unit);
   assert.deepEqual(stateAfter.timers,before.timers);
  };
  if(restriction!=="none")assert.equal(before.timers.timed.status,"running");
  await field.evaluate(()=>{
   window.ownedUnchangedPlayer=true;
   window.ownedPlayerPointerEvents=0;
   for(const type of ["pointerdown","click"])document.addEventListener(type,()=>window.ownedPlayerPointerEvents++,true);
  });
  await logo.click();
  const dialog=page.getByRole("dialog",{name:"Sicher, dass du den Test beenden möchtest?",exact:true});
  if(restriction==="forbidden"){
   const toast=page.locator('[data-cy^="toast-text-"]').getByText(reference.forbiddenToast,{exact:true});
   await toast.waitFor();
   assert.equal(await dialog.count(),0);
   assert.deepEqual(writes,[]);
   assert.equal(page.url(),selected);
   retained();
   assert.equal(await field.evaluate(()=>window.ownedUnchangedPlayer),true);
   state.native={trustedAnswer:true,forbidden:true,timerRetained:true};
  }else{
   await dialog.waitFor();
   await settled(page);
   const screenshot=await capture(page,logo);
   state.confirmation={dialog:screenshot.dialog,activeTag:screenshot.activeTag};
   await page.screenshot({path:join(artifacts,key+"-confirmation.png")});
   assert.equal(screenshot.activeTag,"MAT-DIALOG-CONTAINER");
   assert.equal(await page.locator("iframe").evaluate(node=>node.inert),true);
   await page.keyboard.press("Shift+Tab");
   assert.equal(await page.evaluate(()=>!!document.activeElement.closest("mat-dialog-container")),true);
   await page.keyboard.press("Tab");
   assert.equal(await page.evaluate(()=>!!document.activeElement.closest("mat-dialog-container")),true);
   await page.keyboard.press("Escape");
   await dialog.waitFor({state:"detached"});
   assert.equal(page.url(),selected);
   assert.equal(await logo.evaluate(n=>n===document.activeElement),true);
   assert.equal(await page.locator("iframe").evaluate(node=>node.inert),false);
   assert.deepEqual(writes,[]);
   await logo.click();
   await dialog.waitFor();
   await settled(page);
   await page.locator(".cdk-overlay-backdrop").click({position:{x:5,y:5}});
   await dialog.waitFor({state:"detached"});
   assert.deepEqual(writes,[]);
   await logo.click();
   await dialog.waitFor();
   await settled(page);
   await dialog.getByRole("button",{name:restriction==="confirm"?"Hier bleiben":"Abbrechen",exact:true}).click();
   await dialog.waitFor({state:"detached"});
   assert.equal(await field.evaluate(()=>window.ownedUnchangedPlayer),true);
   assert.equal(await field.evaluate(()=>window.ownedPlayerPointerEvents),0);
   assert.equal(await field.inputValue(),answer);
   assert.deepEqual(writes,[]);
   retained();
   await logo.focus();
   await page.keyboard.press("Enter");
   await dialog.waitFor();
   await settled(page);
   const finished=waitResponse(page,"PATCH",path+"/state",response=>response.request().postDataJSON()?.some(row=>
    row.key==="CONTROLLER"&&row.content==="TERMINATED"));
   await dialog.getByRole("button",{name:restriction==="confirm"?"Trotzdem weiter":"Bestätigen",exact:true}).click();
   assert.equal((await finished).status(),200);
   await page.waitForURL(/\/app\/(?:native-start(?:\/starter)?|r\/starter)(?:[?#]|$)/);
   const starterCard=page.locator('[data-cy="booklet-OWNED-EXIT"]');
   await starterCard.waitFor();
   const after=durable(id);
   assert.equal(after.controller.CONTROLLER,"TERMINATED");
   assert.equal(after.unit,before.unit);
   assert.equal(after.locked,0);
   assert.equal(writes.filter(row=>row.path===path+"/state").length,1);
   assert.equal(writes.filter(row=>row.path===path+"/lock").length,0);
   if(restriction==="confirm"){
    assert.equal(writes.filter(row=>row.path===path+"/timer").length,1);
    assert.equal(after.timers.timed.status,"cancelled");
    assert.equal(after.timers.timed.expiresAt,null);
    assert.equal(after.timers.timed.remainingSeconds,0);
   }else assert.deepEqual(after.timers,before.timers);
   state.native={trustedAnswer:true,cancelledWithoutWrite:true,terminatedExactlyOnce:true,timerCancelled:restriction==="confirm"};
   if(key==="Primar-desktop-header-none"){
    await checkResumedUnitGap(page,starterCard,logo,field,dialog,id,writes,answer);
    state.native.resumedUnitHeldBeforeLogo=true;
   }
  }
  await request("DELETE","/session",undefined,{token,status:205});
  await request("DELETE",workspace,{confirmation:workspaceKey,confirmationPassword:operatorPassword},{admin:true});
  assert.deepEqual(state.player,sourcePlayerGeometry(visual,hidden,screen,viewport.width));
  if(visual.confirmation)assert.deepEqual(state.confirmation.dialog,visual.confirmation.dialog);
  assert.equal(popups.length,0);
  assert.ok(state.modified.events.every(event=>event.defaultPrevented),"The native Run logo must cancel the modified activation.");
  console.log("original_player_exit="+key+":passed");
 }catch(error){
  state.error=error.message;
  state.pagePath=new URL(page.url()).pathname;
  await page.screenshot({path:join(artifacts,key+"-failure.png")}).catch(()=>{});
  throw error;
 }finally{
  try{await unitStart?.clean();}finally{await context.close();}
 }
}

try{
 const started=new Promise((done,reject)=>{
  server.once("error",reject);
  server.once("exit",()=>reject(Error("Owned API exited before startup")));
  server.once("message",({port})=>done(port));
 });
 const port=await raceWithSmokeDeadline(started,20_000,()=>{throw Error("Owned API startup timed out");});
 base="http://127.0.0.1:"+port;
 const admin=JSON.parse(await request("POST","/api/v1/admin/auth/sign-in",{username:"demo-admin",password:operatorPassword}));
 operator=admin.sessionToken;
 browser=await chromium.launch({headless:process.env.CI==="true"&&process.env.UI_SMOKE_HEADFUL!=="true",
  channel:process.env.UI_SMOKE_BROWSER_CHANNEL||undefined});
 assertOriginalVisualBrowser(browser,reference);
 for(const key of cases)await checkCase(key);
 assert.deepEqual(errors,[]);
 failureGate.assertHealthy();
}finally{
 await writeFile(join(artifacts,"player-exit.json"),JSON.stringify({states,errors},null,2));
 await browser?.close();
 await stopNativeSmokeServer(server);
 if(process.env.UI_SMOKE_ARTIFACT_DIR)await rm(scratch,{recursive:true,force:true});
 failureGate.assertHealthy();
 console.log("owned_api=shutdown");
}
