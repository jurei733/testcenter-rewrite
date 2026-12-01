import assert from "node:assert/strict";
import {spawn} from "node:child_process";
import {createHash} from "node:crypto";
import {access,mkdir,mkdtemp,rm,writeFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join,resolve} from "node:path";
import {DatabaseSync} from "node:sqlite";
import {setTimeout as delay} from "node:timers/promises";
import {chromium} from "playwright";
import {localDemoSourcePackage} from "../apps/api/dist/apps/api/src/local-demo-bootstrap.js";
import {loadOriginalVisualReference,assertOriginalVisualBrowser,assertOriginalVisualCase} from "./qualified-original-visuals.mjs";
import {raceWithSmokeDeadline} from "./smoke-deadline.mjs";
import {readNativeSmokeResponse,stopNativeSmokeServer} from "./native-monitor-smoke-io.mjs";
import {createServerRequestFailureGate} from "./server-request-failure-gate.mjs";
import {completenessCases,completenessPlayer,legacyCompletenessCase,closeIconMetrics} from "./exit-completeness-fixture.mjs";
import {waitForMaterialDialog} from "./material-dialog-ready.mjs";
import {createExitCompletenessDiagnostics} from "./exit-completeness-diagnostics.mjs";

const root=resolve(process.env.UI_SMOKE_FRONTEND_ROOT||".");
await access(join(root,"dist/apps/web/browser/index.html"));
const reference=await loadOriginalVisualReference("original-exit-completeness");
assert.equal(reference.referenceRevision,"ee2ab9ab64bd91209ef8534bbe6005838024e46d");
const requestedCases=process.env.UI_SMOKE_ONLY_CASE?.split(",");
const themes=process.env.EXIT_COMPLETENESS_SINGLE==="true"?["Primar"]:["Primar","Sekundar","Erwachsene"];
const viewports=process.env.EXIT_COMPLETENESS_SINGLE==="true"?[["desktop",1280,720]]:[["desktop",1280,720],["mobile",390,844]];
const cases=themes.flatMap(theme=>viewports.flatMap(([screen,width,height])=>
  ["none","confirm","forbidden"].flatMap(leave=>{
    const standard=process.env.EXIT_COMPLETENESS_LEGACY==="true"?{}:completenessCases;
    const values=theme==="Primar"&&screen==="desktop"?{...standard,legacy:legacyCompletenessCase}:standard;
    return Object.entries(values).map(([progress,expected])=>
      ({theme,screen,width,height,leave,progress,expected,key:`${theme}-${screen}-header-${leave}-${progress}`}));
  })
)).filter(item=>!requestedCases||requestedCases.includes(item.key));
if(requestedCases)assert.deepEqual(cases.map(item=>item.key).sort(),[...requestedCases].sort());

const scratch=await mkdtemp(join(tmpdir(),"testcenter-native-exit-completeness-"));
const artifacts=resolve(process.env.UI_SMOKE_ARTIFACT_DIR||scratch,"original-exit-completeness");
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
const demo=JSON.parse(localDemoSourcePackage.sourceDocument);
const player=completenessPlayer(demo.playerEntries[0].html);
const booklet="OWNED-EXIT";
const unit="UNIT-INTRO";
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

async function setup(leave,actors){
 const workspaceKey=`complete-exit-${leave}`,workspace=baseWorkspace+"/"+workspaceKey;
 await request("POST",baseWorkspace,{workspaceKey,displayName:workspaceKey},{admin:true,status:201});
 const upload=async(fileName,sourceDocument,mediaType="application/xml")=>{
  const {importJob}=JSON.parse(await request("POST",workspace+"/files",{fileName,sourceDocument,mediaType},{admin:true,status:201}));
  assert.notEqual(importJob?.status,"failed",fileName+": "+JSON.stringify(importJob?.diagnostics));
 };
 await upload("testcenter-demo-player-1.0.html",player,"text/html");
 await upload("Unit.xml",xml("Unit","unit-xml/17.6",
  `<Metadata><Id>${unit}</Id><Label>Logo Aufgabe</Label></Metadata>`+
  '<Definition player="testcenter-demo-player@1.0.0">'+demo.bookletEntries[0].unitEntries[0].unitDefinition+'</Definition>'));
 const config={force_presentation_complete:"ALWAYS",force_response_complete:"ALWAYS",toolbar_show_unit_list:"FALSE",
  toolbar_show_fullscreen_button:"FALSE",toolbar_show_reload_button:"FALSE",navbar_unit_label:"HIDDEN",
  navbar_page_label:"HIDDEN",lock_test_on_termination:"OFF",unit_state_buffer_time:"100",unit_responses_buffer_time:"100"};
 const authoredUnit=`<Unit id="${unit}" label="Logo Aufgabe"/>`;
 const units=leave==="none"?authoredUnit:`<Testlet id="timed" label="Zeitblock"><Restrictions><TimeMax minutes="5" leave="${leave}"/></Restrictions>${authoredUnit}</Testlet>`;
 await upload("Booklet.xml",xml("Booklet","testcenter-booklet-xml/18.0",
  `<Metadata><Id>${booklet}</Id><Label>Logo Testheft</Label></Metadata><BookletConfig>`+
  Object.entries(config).map(([field,value])=>`<Config key="${field}">${value}</Config>`).join("")+
  "</BookletConfig><Units>"+units+"</Units>"));
 await request("POST",workspace+"/participant-roster",{rosterText:xml("Testtakers","testcenter-testtaker-xml/18.0",
  `<Metadata/><Group id="OWNED.EXIT.${leave.toUpperCase()}" label="Exit Group">`+
  [...actors,`foreign-${leave}`].map(name=>`<Login mode="run-hot-return" name="${name}"><Booklet>${booklet}</Booklet></Login>`).join("")+
  "</Group>")},{admin:true,status:201});
}

function waitResponse(page,method,path,predicate=()=>true){
 const response=page.waitForResponse(item=>item.request().method()===method&&pathOf(item)===path&&predicate(item));
 void response.catch(()=>{});
 return response;
}

async function login(page,actor){
 await page.goto(base+"/app/native-start/login");
 await page.getByRole("textbox",{name:"Anmeldename",exact:true}).fill(actor);
 const created=waitResponse(page,"PUT","/test"),signed=waitResponse(page,"PUT","/session/login");
 await page.locator('[data-cy="login-user"]').click();
 const identity=await signed;
 assert.equal(identity.status(),200);
 const {token,loginName}=await identity.json();
 assert.equal(loginName,actor);
 assert.ok(token);
 const start=await created;
 assert.equal(start.status(),201);
 assert.equal(await start.request().headerValue("authtoken"),token);
 assert.deepEqual(start.request().postDataJSON(),{bookletName:booklet});
 const id=(await start.text()).trim();
 assert.match(id,/^[1-9]\d*$/);
 await page.waitForURL(new RegExp("/app/native-test/"+id+"/u/1(?:[?#]|$)"));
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
   WHERE n.test_number=? AND u.unit_name=?`).get(id,unit);
  assert.ok(row);
  const controller=JSON.parse(row.controller);
  // The dialog can record browser focus without leaving the test.
  delete controller.FOCUS;
  return {...row,controller,timers:JSON.parse(row.timers||"{}")};
 } finally {db.close();}
}

async function ownUnit(id,token){
 return JSON.parse(await request("GET",`/test/${id}/unit/${unit}/alias/${unit}`,undefined,{token}));
}

async function savedUnit(id,token,matches,description){
 let state=await ownUnit(id,token);
 for(let attempt=0;!matches(state)&&attempt<100;attempt++) {
  await delay(100);
  state=await ownUnit(id,token);
 }
 assert.ok(matches(state),description);
 return state;
}

function savedProgress(id,token,{presentation,response},answer){
 return savedUnit(id,token,state=>state.state.PRESENTATION_PROGRESS===presentation&&
  state.state.RESPONSE_PROGRESS===response&&state.dataParts.answer===answer,
  "Native Unit did not persist the authored progress and exact answer.");
}

async function readInformation(page,key){
 await waitForMaterialDialog(page);
 await page.waitForFunction(()=>document.getAnimations().filter(animation=>
  animation.effect?.getComputedTiming().iterations!==Infinity).every(animation=>!animation.pending&&animation.playState!=="running"));
 await page.evaluate(()=>document.fonts.ready);
 await page.screenshot({path:join(artifacts,`${key}-information.png`),fullPage:true});
 return page.locator("mat-dialog-container").evaluate(dialog=>{
  const rect=element=>{
   const box=element.getBoundingClientRect(),style=getComputedStyle(element);
   return {x:box.x,y:box.y,width:box.width,height:box.height,font:style.font,color:style.color,
    background:style.backgroundColor,padding:style.padding,borderRadius:style.borderRadius};
  };
  return {role:dialog.getAttribute("role"),box:rect(dialog),title:dialog.querySelector("[mat-dialog-title]").textContent,
   content:dialog.querySelector('[data-cy="deny-navigation-message"]').textContent,
   buttons:[...dialog.querySelectorAll("button")].map(element=>({text:element.textContent.trim(),box:rect(element)}))};
 });
}

async function closeButtonDigest(page,close,key){
 const screenshot=await close.screenshot({path:join(artifacts,`${key}-close.png`)});
 const pixels=await page.evaluate(async png=>{
  const image=new Image();
  image.src="data:image/png;base64,"+png;
  await image.decode();
  const canvas=document.createElement("canvas");
  canvas.width=image.width;
  canvas.height=image.height;
  const context=canvas.getContext("2d");
  context.drawImage(image,0,0);
  return [...context.getImageData(0,0,canvas.width,canvas.height).data];
 },screenshot.toString("base64"));
 return createHash("sha256").update(Buffer.from(pixels)).digest("hex");
}

async function assertMobileInformation(dialog,info,source,width,height){
 assert.equal(info.buttons.length,1);
 const button=info.buttons[0], sourceButton=source.buttons[0];
 assert.ok(sourceButton.box.x>=width,"Original measured the close button outside the mobile viewport.");
 assert.deepEqual({
  ...info,
  box:{...info.box,y:source.box.y,height:source.box.height},
  buttons:[{...button,box:{...button.box,x:sourceButton.box.x,y:sourceButton.box.y}}]
 },source);
 assert.equal(info.box.y*2+info.box.height,height,"The taller dialog stays centered.");
 assert.equal(info.box.x+info.box.width-button.box.x-button.box.width,25);
 const layout=await dialog.evaluate(container=>{
  const title=container.querySelector("[mat-dialog-title]");
  const close=container.querySelector('[data-cy="close-deny-navigation-message"]');
  const glyph=close.querySelector("svg").getBoundingClientRect();
  const titleBox=title.getBoundingClientRect(), closeBox=close.getBoundingClientRect();
  const centerY=closeBox.y+closeBox.height/2;
  const hit=document.elementFromPoint(closeBox.x+closeBox.width/2,centerY);
  return {
   titleIsContained:title.scrollWidth<=title.clientWidth&&titleBox.right<=closeBox.left,
   buttonIsContained:closeBox.left>=0&&closeBox.right<=innerWidth&&closeBox.top>=0&&closeBox.bottom<=innerHeight,
   buttonAlignedWithTitle:Math.abs(centerY-(titleBox.y+titleBox.height/2))<=1,
   glyphSize:[glyph.width,glyph.height],
   scrollWidth:document.documentElement.scrollWidth,
   pointerHitsButton:close.contains(hit)
  };
 });
 assert.deepEqual(layout,{titleIsContained:true,buttonIsContained:true,buttonAlignedWithTitle:true,
  glyphSize:[24,24],scrollWidth:width,pointerHitsButton:true});
 return layout;
}

async function checkCase({theme,screen,width,height,leave,progress,expected,key},actor){
 const context=await browser.newContext({viewport:{width,height},locale:"de-DE"}),page=await context.newPage();
 const diagnostic=createExitCompletenessDiagnostics({page,key,artifactRoot:resolve(process.env.UI_SMOKE_ARTIFACT_DIR||artifacts,"public-failure")});
 await diagnostic.install();
 page.on("pageerror",error=>errors.push({key,error:String(error)}));
 try {
  diagnostic.mark("sign-in");
  await page.bringToFront();
  const {id,token}=await login(page,actor),runningUrl=page.url();
  const frame=page.frameLocator("iframe.unitHost");
  const field=frame.locator("#demoPlayerAnswer"),presentation=frame.locator("#exitPresentation"),response=frame.locator("#exitResponse");
  await presentation.waitFor();
  // The synthetic Player logs each input. A native Unit log requires a saved
  // Unit parent, so wait for the real registration before editing this fixture.
  await savedUnit(id,token,state=>state.state.PLAYER==="RUNNING","Native Unit registration did not finish.");
  const answer=`Own ${key}\n Ω exact whitespace  `;
  diagnostic.mark("save-incomplete");
  await field.fill(answer);
  await presentation.selectOption(expected.presentation);
  await response.selectOption(expected.response);
  const original=await savedProgress(id,token,expected,answer);
  const before=durable(id);
  assert.equal(before.controller.CONTROLLER,"RUNNING");
  assert.equal(before.locked,0);
  if(leave!=="none")assert.equal(before.timers.timed.status,"running");
  const testPath="/test/"+id;
  if(theme==="Primar"&&screen==="desktop"&&progress==="both"){
   const foreign=JSON.parse(await request("PUT","/session/login",{name:`foreign-${leave}`,password:""}));
   const patch=[{key:"CONTROLLER",content:"TERMINATED",timeStamp:Date.now()}];
   await request("PATCH",testPath+"/state",patch,{status:401});
   await request("PATCH",testPath+"/state",patch,{token:foreign.token,status:403});
   assert.deepEqual(durable(id),before);
  }
  const transitions=[];
  page.on("request",request=>{
   if(request.method()!=="PATCH")return;
   const path=pathOf(request), body=request.postDataJSON();
   if(path===testPath+"/lock"||path===testPath+"/timer"||
      path===testPath+"/state"&&body?.some(row=>row.key==="CONTROLLER")){
    transitions.push({path,body});
   }
  });
  const logo=page.getByRole("link",{name:"Gehe zur Startseite"});
  const dialog=page.locator("mat-dialog-container");
  const close=dialog.getByRole("button",{name:"Schließen",exact:true});
  diagnostic.mark("denial-visuals");
  await logo.click();
  await close.waitFor();
  const info=await readInformation(page,key);
  const visualKey=`${theme}-${screen}-${progress}`;
  assertOriginalVisualCase(reference,visualKey);
  const source=reference.information[visualKey];
  // The original mobile measurements remain recorded as captured. The narrow
  // layout intentionally moves the close button into the viewport.
  const mobileLayout=screen==="mobile"?await assertMobileInformation(dialog,info,source,width,height):null;
  if(screen==="desktop")assert.deepEqual(info,source);
  const digest=await closeButtonDigest(page,close,key);
  const icon=await close.evaluate(closeIconMetrics);
  states[key]={id,information:info,closeIconMetrics:icon,closeButtonPixelSha256:digest,mobileLayout};
  if(screen==="desktop")assert.equal(digest,reference.closeButtonPixelSha256[visualKey]);
  assert.equal(await dialog.locator('[data-cy="dialog-confirm"]').count(),0);
  assert.deepEqual(transitions,[]);
  diagnostic.mark("escape-and-focus");
  await page.keyboard.press("Shift+Tab");
  assert.equal(await close.evaluate(node=>node===document.activeElement),true);
  await page.keyboard.press("Escape");
  await dialog.waitFor({state:"detached"});
  assert.equal(await logo.evaluate(node=>node===document.activeElement),true);
  assert.equal(page.url(),runningUrl);
  await logo.click();
  await waitForMaterialDialog(page);
  await close.click();
  await dialog.waitFor({state:"detached"});
  assert.equal(page.url(),runningUrl);
  assert.deepEqual(transitions,[]);
  assert.deepEqual(await ownUnit(id,token),original);
  assert.deepEqual(durable(id),before);
  diagnostic.mark("save-complete");
  await presentation.selectOption("complete");
  await response.selectOption("complete");
  const completed=await savedProgress(id,token,{presentation:"complete",response:"complete"},answer);
  const beforeExit=durable(id);
  assert.deepEqual(transitions,[]);
  await logo.click();
  if(leave==="forbidden"){
   await page.locator('[data-cy^="toast-text-"]').filter({hasText:"Es darf erst weiter geblättert werden, wenn die Zeit abgelaufen ist."}).waitFor();
   assert.equal(await dialog.count(),0);
   assert.equal(page.url(),runningUrl);
   assert.deepEqual(transitions,[]);
   assert.deepEqual(durable(id),beforeExit);
  } else {
   diagnostic.mark("complete-dialog");
   await waitForMaterialDialog(page);
   assert.deepEqual(transitions,[]);
   const finished=waitResponse(page,"PATCH",testPath+"/state",response=>response.request().postDataJSON()?.some(row=>
    row.key==="CONTROLLER"&&row.content==="TERMINATED"));
   await dialog.getByRole("button",{name:leave==="confirm"?"Trotzdem weiter":"Bestätigen",exact:true}).click();
   assert.equal((await finished).status(),200);
   await page.locator('[data-cy="booklet-OWNED-EXIT"]').waitFor();
   await page.locator("iframe.unitHost").waitFor({state:"detached"});
   const after=durable(id);
   assert.equal(after.controller.CONTROLLER,"TERMINATED");
   assert.equal(after.locked,0);
   assert.equal(after.unit,beforeExit.unit);
   const terminating=transitions.filter(item=>item.path===testPath+"/state");
   assert.equal(terminating.length,1);
   assert.equal(terminating[0].body.filter(row=>row.key==="CONTROLLER"&&row.content==="TERMINATED").length,1);
   assert.equal(transitions.filter(item=>item.path===testPath+"/lock").length,0);
   assert.equal(transitions.filter(item=>item.path===testPath+"/timer").length,leave==="confirm"?1:0);
   if(leave==="confirm"){
    const timer=after.timers.timed;
    assert.equal(timer.status,"cancelled");
    assert.equal(timer.expiresAt,null);
    assert.equal(timer.remainingSeconds,0);
   }else assert.deepEqual(after.timers,beforeExit.timers);
   assert.deepEqual(await ownUnit(id,token),completed);
  }
  states[key].proof={deniedStatePreserved:true,answer,leave,transitions};
  console.log(`original_exit_completeness=${key}:passed`);
 }catch(error){
  await diagnostic.capture(error).catch(()=>console.log("exit_completeness_diagnostics=unavailable"));
  throw error;
 }finally{await context.close();}
}

try {
 const port=await raceWithSmokeDeadline(new Promise((done,reject)=>{
  server.once("message",({port})=>done(port));server.once("error",reject);
  server.once("exit",()=>reject(Error("Owned API exited before startup")));
 }),20_000,()=>{throw Error("Owned API did not start");});
 base=`http://127.0.0.1:${port}`;
 operator=JSON.parse(await request("POST","/api/v1/admin/auth/sign-in",{username:"demo-admin",password:"demo-admin-password"})).sessionToken;
 const actor=item=>item.key.toLowerCase();
 for(const leave of new Set(cases.map(item=>item.leave)))await setup(leave,cases.filter(item=>item.leave===leave).map(actor));
 browser=await chromium.launch({headless:process.env.CI==="true"&&process.env.UI_SMOKE_HEADFUL!=="true"});
 assertOriginalVisualBrowser(browser,reference);
 for(const theme of new Set(cases.map(item=>item.theme))){
  await request("PATCH","/api/v1/admin/application-settings",{themeName:theme},{admin:true});
  for(const item of cases.filter(item=>item.theme===theme))await checkCase(item,actor(item));
 }
 assert.deepEqual(errors,[]);
 failureGate.assertHealthy();
}finally{
 await writeFile(join(artifacts,"completeness.json"),JSON.stringify({states,errors},null,2)+"\n");
 try{await browser?.close();}
 finally{
  await stopNativeSmokeServer(server);
  if(process.env.UI_SMOKE_ARTIFACT_DIR)await rm(scratch,{recursive:true,force:true});
 }
}
