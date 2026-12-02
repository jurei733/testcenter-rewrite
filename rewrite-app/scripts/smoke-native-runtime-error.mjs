import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { setTimeout as delay } from "node:timers/promises";
import { localDemoSourcePackage } from "../apps/api/dist/apps/api/src/local-demo-bootstrap.js";
import { launchOwnedNativeParticipant, nativeBrowserReply, nativeFixtureXml as xml, withOwnedNativeParticipantBrowser } from "./native-participant-browser-fixture.mjs";
import { readNativeSmokeResponse } from "./native-monitor-smoke-io.mjs";
import { armEagerProof, capture, compare, converge, openStateDatabase } from "./native-runtime-error-smoke-support.mjs";
import { assertOriginalVisualBrowser, loadOriginalVisualReference } from "./qualified-original-visuals.mjs";
import { runtimeErrorPlayer } from "./runtime-error-fixture.mjs";
import { raceWithSmokeDeadline } from "./smoke-deadline.mjs";

const reference = await loadOriginalVisualReference("original-runtime-error");
const overlap = JSON.parse(await readFile(new URL("./fixtures/original-runtime-command-overlap.json", import.meta.url), "utf8"));
assert.equal(overlap.referenceRevision, reference.referenceRevision);
const chosen = process.env.UI_SMOKE_ONLY_CASE;
const variants = Object.entries(reference.cases).filter(([key]) => !chosen || key === chosen);
assert.ok(variants.length);
const casePattern = /^run-hot-return-(Primar|Sekundar|Erwachsene)-(desktop|mobile)-forbidden-false$/;
const eagerMode = process.env.UI_SMOKE_RUNTIME_DIALOG_FAILURE === "true";
const saveFailure = process.env.UI_SMOKE_RUNTIME_SAVE_FAILURE;
const replacement = process.env.UI_SMOKE_RUNTIME_REPLACEMENT;
const laterCommand = process.env.UI_SMOKE_RUNTIME_LATE_COMMAND;
const logBeforeLatePause = process.env.UI_SMOKE_RUNTIME_LATE_SAVE_PAUSE === "true";
const oldSaveBeforePause = process.env.UI_SMOKE_RUNTIME_RECEIVED_PAUSE_OLD_SAVE === "true";
const ownerRetirement = process.env.UI_SMOKE_RUNTIME_OWNER_RETIREMENT === "true";
const received = [
  ["pause", oldSaveBeforePause || process.env.UI_SMOKE_RUNTIME_RECEIVED_PAUSE === "true"],
  ["resume", process.env.UI_SMOKE_RUNTIME_RECEIVED_RESUME === "true"],
  ["terminate", process.env.UI_SMOKE_RUNTIME_RECEIVED_TERMINATE === "true"]
].filter(([,enabled]) => enabled).map(([keyword]) => keyword);
assert.ok(received.length<=1);
assert.ok(!ownerRetirement || received[0] === "terminate");
assert.equal([received.length>0, Boolean(laterCommand), logBeforeLatePause, Boolean(saveFailure), Boolean(replacement)].filter(Boolean).length<=1,true);
assert.ok(!laterCommand || laterCommand === "pause");
assert.ok(!saveFailure || ["delay","reject"].includes(saveFailure));
assert.ok(!replacement || ["success","reject"].includes(replacement));
const mode = process.env.UI_SMOKE_NATIVE_RUNTIME_VARIANT || "native";
assert.match(mode,/^[a-z-]+$/);
const scenario = "native-runtime-error-" + mode;

const tenantKey = "native-runtime-error";
const workspaceKey = "runtime";
const bookletName = "OWNED-EXIT";
const unitName = "UNIT-INTRO";
const recoveryUnit = "UNIT-RECOVERY";
const recoveryLabel = "Fortsetzungsaufgabe";
const monitorName = "owned-runtime-monitor";
const replacementActor = "new-runtime-actor";
const actor = key => `runtime-${key.toLowerCase()}`;
const demo = JSON.parse(localDemoSourcePackage.sourceDocument);
const firstMessage = "Owned incomplete runtime Ω";
const secondMessage = "Second owned runtime Ω";
const thirdMessage = "Third owned runtime log during replacement Ω";
let monitorToken;

async function seed({services,password}) {
  await services.platform.createTenant({tenantKey,displayName:"Owned runtime errors"});
  await services.platform.createWorkspace({tenantKey,workspaceKey,displayName:workspaceKey});
  const upload = (fileName,sourceDocument,mediaType="application/xml") => services.contentIntake.uploadWorkspaceFile({tenantKey,workspaceKey,fileName,sourceDocument,mediaType});
  await upload("testcenter-demo-player-1.0.html",runtimeErrorPlayer(demo.playerEntries[0].html),"text/html");
  await upload("unit.xml",xml("Unit","unit-xml/17.6",`<Metadata><Id>${unitName}</Id><Label>Logo Aufgabe</Label></Metadata>` +
    '<Definition player="testcenter-demo-player@1.0.0">' + demo.bookletEntries[0].unitEntries[0].unitDefinition + '</Definition>'));
  const withRecovery = received[0] === "terminate" && !ownerRetirement;
  if(withRecovery)await upload("recovery-unit.xml",xml("Unit","unit-xml/17.6",
    `<Metadata><Id>${recoveryUnit}</Id><Label>${recoveryLabel}</Label></Metadata>`+
    '<Definition player="testcenter-demo-player@1.0.0">' + demo.bookletEntries[0].unitEntries[0].unitDefinition + '</Definition>'));
  const config = {silent_mode:"FALSE", force_presentation_complete:"ALWAYS", force_response_complete:"ALWAYS", header_hidden:"FALSE",
    toolbar_show_unit_list:"FALSE", toolbar_show_fullscreen_button:"FALSE", toolbar_show_reload_button:"FALSE", navbar_unit_label:"HIDDEN",
    navbar_page_label:"HIDDEN", lock_test_on_termination:"OFF", unit_state_buffer_time:"100", unit_responses_buffer_time:"100"};
  const fields = Object.entries(config).map(([key,value])=>`<Config key="${key}">${value}</Config>`).join("");
  const result = await upload("Booklet.xml",xml("Booklet","testcenter-booklet-xml/18.0",
    `<Metadata><Id>${bookletName}</Id><Label>Logo Testheft</Label></Metadata><BookletConfig>${fields}</BookletConfig>`+
    '<Units><Testlet id="timed" label="Zeitblock"><Restrictions><TimeMax minutes="5" leave="forbidden"/>' +
    `<LockAfterLeaving scope="unit" confirm="true"/></Restrictions><Unit id="${unitName}" label="Logo Aufgabe"/></Testlet>`+
    (withRecovery?`<Unit id="${recoveryUnit}" label="${recoveryLabel}"/>`:"")+'</Units>'));
  assert.equal(result.workspaceAvailability.status,"available");
  const logins = variants.map(([key])=>{
    const [,theme] = key.match(casePattern);
    return `<Login name="${actor(key)}" pw="${password}" mode="run-hot-return"><Booklet>${bookletName}</Booklet>`+
      `<ViewSettings><theme>${theme}</theme></ViewSettings></Login>`;
  });
  if(ownerRetirement)logins.push(`<Login name="${replacementActor}" pw="${password}" mode="run-hot-return"><Booklet>${bookletName}</Booklet></Login>`);
  await upload("roster.xml",xml("Testtakers","testcenter-testtaker-xml/18.0",'<Metadata/>'+
    '<Profiles><GroupMonitor><Profile id="full" label="Vollständig" view="full"/></GroupMonitor></Profiles>'+
    `<Group id="OWNED.RUNTIME" label="Exit Group"><Login name="${monitorName}" pw="${password}" mode="monitor-group">`+
    `<Profile id="full"/></Login>${logins.join("")}</Group>`));
  monitorToken=(await services.originalSession.login({name:monitorName,password})).token;
  assert.ok(monitorToken);
}

const requestPath = request => new URL(request.url()).pathname;
const next = (promise,label) => raceWithSmokeDeadline(promise,16_000,()=>{throw Error(`${label} did not arrive.`);});
const controllerSuffix = states => states.slice(states.indexOf("ERROR"));

function commandPort(base, db, id) {
  const commands = () => db.prepare('SELECT command_number number,keyword,executed FROM original_native_commands WHERE test_number=? ORDER BY command_number').all(id);
  return {commands,async issue(keyword,args=[]) {
    const previous = commands().map(command=>command.number);
    const response = await readNativeSmokeResponse(base+"/monitor/command", {method:"PUT",headers:{AuthToken:monitorToken,"Content-Type":"application/json"},
      body:JSON.stringify({keyword,arguments:args,timestamp:Math.floor(Date.now()/1000),testIds:[Number(id)]})});
    assert.equal(response.status,201);
    const issued = commands().filter(command=>!previous.includes(command.number));
    assert.equal(issued.length,1);
    assert.equal(issued[0].keyword,keyword);
    return issued[0].number;
  }};
}

async function holdAcks(context,id) {
  const holds = new Map();
  const matcher = new RegExp(`/test/${id}/command/\\d+/executed$`);
  const handle = async route=>{
    if(route.request().method()!=="PATCH")return route.continue();
    const number = requestPath(route.request()).split("/").at(-2);
    const response = await route.fetch();
    assert.equal(response.status(),200);
    const allow = Promise.withResolvers();
    holds.set(number,allow.resolve);
    await allow.promise;
    await route.fulfill({response}).catch(error=>{if(!/closed|aborted|intercepted/i.test(String(error)))throw error;});
  };
  await context.route(matcher,handle);
  return {async await(number) {await converge(()=>holds.has(number),Boolean,`Native ACK ${number}`);},
    release(number) {assert.ok(holds.has(number));holds.get(number)();}, releaseAll() {for(const release of holds.values())release();},
    async stop() {await context.unroute(matcher,handle);}};
}

async function holdPut(context,url,match,{commitBefore=false,finalStatus}={}) {
  const started=Promise.withResolvers(),unblock=Promise.withResolvers();
  const attempts=[];
  let first=true;
  await context.route(candidate=>candidate.pathname===url,async route=>{
    const request=route.request();
    if(request.method()!=="PUT"||!match(request.postDataJSON()))return route.continue();
    const attempt={delivery:await request.headerValue("x-native-delivery-id"),body:request.postDataJSON()};
    assert.match(attempt.delivery,/^[a-f0-9-]{36}$/);
    attempts.push(attempt);
    if(!first){
      const response=await route.fetch();attempt.status=response.status();return route.fulfill({response});
    }
    first=false;
    const committed=commitBefore ? await route.fetch() : undefined;
    if(committed){attempt.backendStatus=committed.status();assert.equal(attempt.backendStatus,201);}
    started.resolve(attempt);
    await unblock.promise;
    try {
      if(finalStatus===503){attempt.status=503;return await route.fulfill({status:503,body:'{"error":"owned_transport_unavailable"}',contentType:"application/json"});}
      if(finalStatus===0){await route.abort("failed");attempt.aborted=true;return;}
      const response=committed||await route.fetch();attempt.status=response.status();await route.fulfill({response});
    } catch (error) {
      if(!/closed|aborted|intercepted/i.test(String(error)))throw error;
      attempt.aborted=true;
    }
  });
  return {started:started.promise,release:unblock.resolve,attempts};
}

async function proofDescription(dialog) {
  const details=dialog.getByRole("button",{name:"Fehlerdetails",exact:true});
  await details.press("Enter");
  await dialog.locator("mat-expansion-panel h3").first().waitFor();
  return () => dialog.locator("mat-expansion-panel h3 + p").first().evaluate(p=>({html:p.innerHTML,text:p.textContent}));
}

async function reload(page,dialog,path,token,afterNavigation) {
  const origin=await page.evaluate(()=>performance.timeOrigin);
  const loaded=nativeBrowserReply(page,"GET",path,200);
  const navigation=page.waitForNavigation({waitUntil:"commit"});
  await dialog.getByRole("button",{name:"Schließen und neu laden",exact:true}).click();
  await navigation;
  afterNavigation?.();
  assert.notEqual(await page.evaluate(()=>performance.timeOrigin),origin);
  assert.equal(await (await loaded).request().headerValue("authtoken"),token);
}

async function frameError(trigger,message) {
  await trigger.evaluate((button,value)=>{button.dataset.message=value;button.click();},message);
}
async function updateFromOwnedFrame(frame,answer) {
  await frame.locator("#demoPlayerAnswer").evaluate((input,value)=>{input.value=value;input.dispatchEvent(new Event("input",{bubbles:true}));},answer);
}

async function waitForJournaledAnswer(page,answer) {
  await page.waitForFunction(value=>Object.keys(localStorage).some(key=>
    key.startsWith("testcenter-native-unit-journal:v1:") && localStorage.getItem(key).includes(value)),answer);
}

async function blockAnswer(context,url,answer,fault) {
  const first=Promise.withResolvers(),unblock=Promise.withResolvers();
  const attempts=[],requests=new WeakMap();
  let armed=true;
  context.on("requestfailed",request=>{
    const attempt=requests.get(request);
    if(attempt)attempt.failure=request.failure()?.errorText;
  });
  await context.route(candidate=>candidate.pathname===url,async route=>{
    const request=route.request(),body=request.postDataJSON();
    if(request.method()!=="PUT"||body?.dataParts?.answer!==answer)return route.continue();
    const attempt={delivery:await request.headerValue("x-native-delivery-id"),body,phase:armed?"fault":"recovery"};
    assert.match(attempt.delivery,/^[0-9a-f-]{36}$/);
    requests.set(request,attempt);attempts.push(attempt);
    first.resolve(attempt);
    if(!armed){
      const response=await route.fetch();attempt.status=response.status();return route.fulfill({response});
    }
    if(fault==="reject"){
      await route.fulfill({status:503,contentType:"application/json",body:'{"error":"owned_response_unavailable"}'});
      attempt.status=503;
      return;
    }
    await unblock.promise;
    await route.abort("failed").catch(()=>{});
  });
  return {attempts,started:first.promise,release(){armed=false;unblock.resolve();}};
}

async function revokeFromAnotherTab(context, page, dialog, base, password, token, testId) {
  const peer=await context.newPage();
  try{
    await peer.goto(base+"/app/native-start");
    await peer.getByRole("button",{name:"Nutzerinformationen",exact:true}).click();
    await peer.locator('[data-cy="logout-button"]').click();
    const sent=nativeBrowserReply(peer,"DELETE","/session",205);
    await peer.locator('[data-cy="dialog-confirm"]').click();
    assert.equal(await (await sent).request().headerValue("authtoken"),token);
    await dialog.waitFor({state:"detached"});
    await page.getByRole("textbox",{name:"Anmeldename",exact:true}).waitFor();
    const replacement=await launchOwnedNativeParticipant(page,base,replacementActor,password,bookletName);
    assert.notEqual(replacement.token,token);
    assert.notEqual(replacement.id,testId);
    const frame=page.frameLocator("iframe.unitHost");
    await frame.locator("#demoPlayerAnswer:enabled").waitFor();
    assert.equal(await frame.locator("#demoPlayerAnswer").inputValue(),"");
    assert.equal(await dialog.count(),0);
    assert.equal(await page.locator("iframe.unitHost").evaluate(node=>node.inert),false);
    assert.equal(await page.getByText(firstMessage,{exact:true}).count(),0);
  }finally{await peer.close();}
}

async function observeTerminalDialog(page) {
  await page.evaluate(()=>{
    const source=document.querySelector("mat-dialog-container");
    const wrapper=source.closest(".cdk-global-overlay-wrapper"), backdrop=wrapper.previousElementSibling;
    const samples=[];
    let active=true;
    const sample=()=>{
      const dialogs=[...document.querySelectorAll("mat-dialog-container")];
      const current={
        mounted:dialogs.length,
        visible:dialogs.filter(node=>node.checkVisibility({opacityProperty:true,visibilityProperty:true})).length,
        accessible:dialogs.filter(node=>node.getAttribute("role")==="dialog"&&!node.closest('[aria-hidden="true"],[inert]')).length,
        sourceMounted:source.isConnected,
        sourceBackdropMounted:backdrop.classList.contains("cdk-overlay-backdrop")&&backdrop.isConnected
      };
      if(JSON.stringify(samples.at(-1))!==JSON.stringify(current))samples.push(current);
    };
    const observer=new MutationObserver(sample);
    observer.observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:["class","aria-hidden","inert"]});
    const beforePaint=()=>{if(active){sample();requestAnimationFrame(beforePaint);}};
    beforePaint();
    globalThis.readOwnedTerminalDialog=()=>{
      sample();observer.disconnect();active=false;
      return samples;
    };
  });
  return ()=>page.evaluate(()=>globalThis.readOwnedTerminalDialog());
}

await withOwnedNativeParticipantBrowser({scenario,seed,async run({browser,base,password,output,read,sqliteFile}) {
  assertOriginalVisualBrowser(browser,reference);
  const db=new DatabaseSync(sqliteFile,{readOnly:true}), {durable,logs}=openStateDatabase(db,unitName);
  const states={},errors=[];
  try{
    for(const [key,expected] of variants){
      const [,,screen]=key.match(casePattern);
      const context=await browser.newContext({viewport:screen==="desktop"?{width:1280,height:720}:{width:390,height:844},locale:"de-DE"});
      const page=await context.newPage();
      page.on("pageerror",error=>errors.push({key,error:String(error)}));
      const releases=[];
      try{
        const {id,token}=await launchOwnedNativeParticipant(page,base,actor(key),password,bookletName);
        assert.notEqual(monitorToken,token);
        const path=`/test/${id}`, unitPath=`${path}/unit/${unitName}`;
        await page.waitForURL(new RegExp(`/app/native-test/${id}/u/1(?:[?#]|$)`));
        const address=page.url();
        const iframe=page.locator("iframe.unitHost"), frame=page.frameLocator("iframe.unitHost"), dialog=page.locator("mat-dialog-container");
        const firstFrame=await iframe.elementHandle(), trigger=frame.locator("#ownedRuntimeError"), field=frame.locator("#demoPlayerAnswer:enabled");
        await field.waitFor();
        const unit=()=>read(`${unitPath}/alias/${unitName}`,token);
        await converge(unit,row=>row.state.PLAYER==="RUNNING","Native Unit registration");
        let answer=`Own incomplete ${key} Ω  whitespace`;
        await field.fill(answer);await frame.locator("#exitPresentation").selectOption("some");await frame.locator("#exitResponse").selectOption("none");
        const saved=()=>converge(unit,row=>row.dataParts.answer===answer&&row.state.PRESENTATION_PROGRESS==="some"&&row.state.RESPONSE_PROGRESS==="none","Native Unit progress");
        await saved();
        let before=durable(id);
        assert.equal(before.controller.CONTROLLER,"RUNNING");assert.equal(before.timers.timed.status,"running");assert.equal(before.locked,0);
        const runtimeLogs=()=>logs(before.runId,"Runtime Error: runtime-error"), controllerLogs=()=>logs(before.runId,"CONTROLLER");
        assert.deepEqual(runtimeLogs(),[]);assert.ok(!controllerLogs().includes("ERROR"));
        let oldSave, delayedLog;
        if(oldSaveBeforePause){
          answer+=" before pause";
          oldSave=await holdPut(context,unitPath+"/response",body=>body.dataParts?.answer===answer,{commitBefore:true});
          releases.push(oldSave.release);await field.fill(answer);await next(oldSave.started,"Committed pre-pause save");
          await saved();before=durable(id);
        }
        if(logBeforeLatePause){
          delayedLog=await holdPut(context,unitPath+"/log",body=>body.logEntries?.some(row=>row.content===firstMessage));
          releases.push(delayedLog.release);
        }
        const port=commandPort(base,db,id);
        let acks,command,staleResume;
        if(received.length){
          acks=await holdAcks(context,id);releases.push(acks.releaseAll);
          command=await port.issue(received[0]);
          if(received[0]==="terminate")staleResume=await port.issue("resume");
          await acks.await(command);
          if(staleResume)await acks.await(staleResume);
          assert.equal(durable(id).controller.CONTROLLER,"RUNNING");
        }
        await page.evaluate(()=>window.postMessage({type:"vopRuntimeErrorNotification",sessionId:"ambient",code:"runtime-error",message:"Unowned"},"*"));
        await trigger.evaluate(button=>{button.dataset.wrongSession="true";button.click();delete button.dataset.wrongSession;});
        await delay(100);assert.equal(await dialog.count(),0);assert.deepEqual(runtimeLogs(),[]);
        const eagerProof=await armEagerProof(context,page,eagerMode);
        await trigger.click();await dialog.waitFor();
        const eagerDialog=await eagerProof?.();
        await converge(controllerLogs,rows=>rows.filter(value=>value==="ERROR").length===1,"Persisted native ERROR");
        assert.equal(await firstFrame.evaluate(node=>node.isConnected),true);
        assert.equal(await iframe.evaluate(node=>node.inert),true);
        assert.deepEqual(durable(id).progress,before.progress);
        const visual=await capture(page,dialog,output,key);
        const state=states[key]={visual,eagerDialog};
        compare(visual,{...expected,introWhiteSpace:"pre-wrap"},key);
        await page.keyboard.press("Escape");assert.equal(await dialog.count(),1);
        await page.locator(".cdk-overlay-backdrop").click({position:{x:5,y:5}});assert.equal(await dialog.count(),1);
        if(acks){
          const keyword=received[0],source=overlap.cases[`queued-${keyword}`];
          const terminalObservation=keyword==="terminate"?await observeTerminalDialog(page):undefined;
          acks.release(command);
          if(keyword==="terminate"){
            await page.locator(`[data-cy="booklet-${bookletName}"]`).waitFor();
            await iframe.waitFor({state:"detached"});
            await converge(controllerLogs,rows=>controllerSuffix(rows).includes("TERMINATED"),"Native terminate execution");
          } else {
            const status=keyword==="pause"?"PAUSED":"RUNNING";
            await converge(controllerLogs,rows=>controllerSuffix(rows).includes(status),`Native ${keyword} execution`);
            if(keyword==="pause")await iframe.waitFor({state:"detached"});
            else {
              await converge(()=>firstFrame.evaluate(node=>!node.isConnected).catch(()=>true),Boolean,"Replaced Player on resume");
              await field.waitFor();
            }
          }
          await dialog.locator("[mat-dialog-title]").waitFor();
          if(keyword==="resume")assert.equal(await iframe.evaluate(node=>node.inert),true);
          if(terminalObservation){
            state.terminalOverlays=await terminalObservation();
            console.log("native_runtime_terminal_overlays="+JSON.stringify(state.terminalOverlays));
          }
          state.overlap={command:keyword,dialogCount:await dialog.count(),iframeCount:await iframe.count(),
            cardCount:await page.locator("mat-card").count(),
            sameFrame:await firstFrame.evaluate(node=>node.isConnected).catch(()=>false),controllerStates:controllerSuffix(controllerLogs())};
          console.log("native_runtime_overlap="+JSON.stringify(state.overlap));
          assert.equal(state.overlap.dialogCount,Number(source.dialogRetained));
          if(state.terminalOverlays){
            assert.ok(state.terminalOverlays.every(sample=>sample.mounted<=1&&sample.visible<=1&&sample.accessible<=1));
            assert.equal(state.terminalOverlays[0].sourceMounted,true);
            assert.deepEqual(state.terminalOverlays.at(-1),{
              mounted:1,visible:1,accessible:1,sourceMounted:false,sourceBackdropMounted:false
            });
          }
          assert.equal(state.overlap.iframeCount,Number(source.iframePreserved));
          assert.equal(state.overlap.cardCount,source.cardCount);
          assert.equal(state.overlap.sameFrame,source.samePlayerFrameAsBeforeError);
          assert.deepEqual(state.overlap.controllerStates,controllerSuffix(source.controllerStates));
          const retainedDescription=await proofDescription(dialog);
          assert.deepEqual(await retainedDescription(),{html:expected.errorDescription,text:expected.errorDescription});
          if(staleResume){
            assert.equal(await dialog.getByRole("button",{name:"Fehlerbericht anzeigen",exact:true}).count(),0);
            acks.release(staleResume);
            await converge(()=>logs(before.runId,"command executed"),rows=>rows.includes("terminate"),"Terminal execution log");
            assert.deepEqual(logs(before.runId,"command executed"),["terminate"]);
          }
          if(oldSave){
            await page.evaluate(()=>{
              globalThis.ownedRuntimeFrameAdds=0;
              globalThis.ownedRuntimeFrameObserver=new MutationObserver(records=>{
                for(const record of records)for(const node of record.addedNodes)
                  if(node instanceof Element&&(node.matches("iframe")||node.querySelector("iframe")))globalThis.ownedRuntimeFrameAdds++;
              });
              globalThis.ownedRuntimeFrameObserver.observe(document.body,{childList:true,subtree:true});
            });
            oldSave.release();
            await converge(()=>oldSave.attempts[0].status,value=>value===201,"Late old answer receipt");
            await delay(700);
            assert.equal(await iframe.count(),0);
            assert.equal(await page.evaluate(()=>{globalThis.ownedRuntimeFrameObserver.disconnect();return globalThis.ownedRuntimeFrameAdds;}),0);
          }
          await converge(runtimeLogs,rows=>rows.length===1,"Runtime log after command");
          assert.deepEqual(runtimeLogs(),[firstMessage]);
          assert.deepEqual(durable(id).progress,before.progress);
          assert.equal(durable(id).locked,0);
          if(keyword==="pause"){
            await page.locator("mat-card.mat-card-box").waitFor();
            await reload(page,dialog,path,token);await page.locator("mat-card.mat-card-box").waitFor();
            assert.equal(durable(id).timers.timed.status,"paused");
          }else if(keyword==="resume"){
            assert.equal(await field.inputValue(),answer);
            await reload(page,dialog,path,token);
            await dialog.waitFor({state:"detached"});await field.waitFor();
            assert.equal(await field.inputValue(),answer);
            assert.equal(durable(id).timers.timed.status,"running");
          }else if(!ownerRetirement){
            const navigation=page.waitForNavigation({waitUntil:"commit"});
            await dialog.getByRole("button",{name:"Schließen und neu laden",exact:true}).click();
            await navigation;
            await dialog.waitFor({state:"detached"});
            const open=nativeBrowserReply(page,"PUT","/test",201);
            await page.locator(`[data-cy="booklet-${bookletName}"]`).getByRole("button").click();
            assert.equal((await (await open).text()).trim(),id);
            await page.waitForFunction(label=>document.body.innerText.includes("Aufgabenzeit ist abgelaufen")||
              document.querySelector(`iframe[title="${label}"]`),recoveryLabel);
            assert.equal(await page.locator('iframe[title="Logo Aufgabe"]').count(),0);
            assert.equal(durable(id).timers.timed.status,"cancelled");
            assert.equal((await unit()).dataParts.answer,answer);
            assert.deepEqual(logs(before.runId,"command executed"),["terminate"]);
            await acks.stop();
            const leaveClosed=["id",recoveryUnit,""];
            const exitClosed=await port.issue("goto",leaveClosed);
            await page.locator(`iframe[title="${recoveryLabel}"]`).waitFor();
            const hop=["goto",...leaveClosed].join(" ");
            await converge(()=>logs(before.runId,"command executed"),rows=>rows.includes(hop),"Authorized GOTO out of closed block");
            assert.equal(port.commands().find(row=>row.number===exitClosed).executed,1);
            const args=["id",unitName,"| closed timeblock reopened - new remaining time 3"];
            const reopen=await port.issue("goto",args);
            await page.locator('iframe[title="Logo Aufgabe"]').waitFor();
            await field.waitFor();assert.equal(await field.inputValue(),answer);
            assert.equal(durable(id).timers.timed.status,"running");
            assert.equal(port.commands().find(row=>row.number===reopen).executed,1);
            const execution=["goto",...args].join(" ");
            await converge(()=>logs(before.runId,"command executed"),rows=>rows.includes(execution),"Authorized timed reopening");
            assert.deepEqual(logs(before.runId,"command executed"),["terminate",hop,execution]);
            state.terminalFence={keptCancelledUntilMonitorGoto:true,exactAnswerBeforeReopen:true,exactAnswerAfterReopen:true};
          }
        } else {
          const description=await proofDescription(dialog);
          assert.deepEqual(await description(),{html:expected.errorDescription,text:expected.errorDescription});
          if(delayedLog){await next(delayedLog.started,"Held runtime log");command=await port.issue("pause");delayedLog.release();}
          else await frameError(trigger,secondMessage);
          let records=await converge(runtimeLogs,rows=>rows.length===(delayedLog?1:2),"Native runtime logs");
          assert.deepEqual(records,delayedLog?[firstMessage]:[firstMessage,secondMessage]);
          assert.deepEqual(await description(),{html:expected.errorDescription,text:expected.errorDescription});
          assert.equal(await dialog.count(),expected.repeatedDialogCount);
          for(let index=0;index<5;index++){await page.keyboard.press("Tab");assert.equal(await dialog.evaluate(node=>node.contains(document.activeElement)),true);}
          if(laterCommand)command=await port.issue(laterCommand);
          if(command){
            await delay(700);
            assert.equal(port.commands().find(row=>row.number===command).executed,0);
            assert.equal(await firstFrame.evaluate(node=>node.isConnected),overlap.cases["pending-pause"].samePlayerFrameAsBeforeError);
            assert.equal(durable(id).controller.CONTROLLER,"ERROR");
          }
          const afterError=durable(id);assert.equal(afterError.locked,before.locked);assert.deepEqual(afterError.progress,before.progress);
          assert.deepEqual(afterError.timers,before.timers);
          let answerFault,oldLog;
          if(saveFailure){
            answer+=" late save Ω";
            answerFault=await blockAnswer(context,unitPath+"/response",answer,saveFailure);
            releases.push(answerFault.release);
            await updateFromOwnedFrame(frame,answer);
            await next(answerFault.started,"Held answer delivery");
            await waitForJournaledAnswer(page,answer);
            assert.deepEqual(durable(id).progress,before.progress);
            if(saveFailure==="reject")await converge(()=>answerFault.attempts.filter(attempt=>attempt.status===503).length,
              value=>value>=3,"Rejected native delivery retries");
          }else if(replacement){
            oldLog=await holdPut(context,unitPath+"/log",body=>body.logEntries?.some(row=>row.content===thirdMessage),
              {finalStatus:replacement==="reject"?503:undefined});
            releases.push(oldLog.release);
            await frameError(trigger,thirdMessage);
            const firstLog=await next(oldLog.started,"Third runtime log");
            answer+=" newer packet Ω";
            // Hold the newer response as well, so the two independent native
            // journals must keep both packets while the old request settles.
            const newer=await holdPut(context,unitPath+"/response",body=>body.dataParts?.answer===answer);
            releases.push(newer.release);
            await updateFromOwnedFrame(frame,answer);
            const response=await next(newer.started,"Replacement native response");
            assert.notEqual(firstLog.delivery,response.delivery);
            await waitForJournaledAnswer(page,answer);
            assert.deepEqual(durable(id).progress,before.progress);
            oldLog.release();newer.release();
            await converge(()=>firstLog.status,value=>value===(replacement==="reject"?503:201),"Old log transport outcome");
            await saved();
            records=await converge(runtimeLogs,rows=>rows.length===3,"Replacement retains old runtime log once");
            assert.deepEqual(records,[firstMessage,secondMessage,thirdMessage]);
            assert.ok(oldLog.attempts.every(attempt=>attempt.delivery===firstLog.delivery));
            assert.ok(oldLog.attempts.every(attempt=>JSON.stringify(attempt.body)===JSON.stringify(firstLog.body)));
            state.replacement={olderFailure:replacement==="reject",olderDelivery:firstLog.delivery,newerDelivery:response.delivery};
          }
          await reload(page,dialog,path,token,answerFault?.release);
          await dialog.waitFor({state:"detached"});
          if(command){
            await page.locator("mat-card.mat-card-box").waitFor();await converge(()=>durable(id),row=>row.controller.CONTROLLER==="PAUSED","Monitor pause after reload");
            assert.equal(port.commands().find(row=>row.number===command).executed,1);
          }else{
            await page.waitForURL(address);await field.waitFor();
            assert.equal(await field.inputValue(),answer);
            assert.equal(await frame.locator("#exitPresentation").inputValue(),"some");assert.equal(await frame.locator("#exitResponse").inputValue(),"none");
            const reloaded=await converge(()=>durable(id),row=>row.controller.CONTROLLER==="RUNNING","Native Run recovery");
            assert.deepEqual(reloaded.timers,before.timers);
          }
          if(answerFault){
            const attempts=answerFault.attempts;
            await converge(()=>attempts.some(attempt=>attempt.phase==="recovery"&&attempt.status===201),Boolean,"Replayed native answer");
            assert.ok(attempts.every(attempt=>attempt.delivery===attempts[0].delivery));
            assert.ok(attempts.every(attempt=>JSON.stringify(attempt.body)===JSON.stringify(attempts[0].body)));
            if(saveFailure==="delay")assert.ok(attempts.find(attempt=>attempt.phase==="fault")?.failure);
            state.fault=attempts;
          }
          assert.equal(await firstFrame.evaluate(node=>node.isConnected).catch(()=>false),false);
          assert.deepEqual(runtimeLogs(),records);
        }
        assert.equal(controllerLogs().filter(value=>value==="ERROR").length,1);
        assert.equal(durable(id).runId,before.runId);
        assert.equal((await unit()).dataParts.answer,answer);
        Object.assign(state,{sameRun:true,answerRestored:true,controllerStates:controllerLogs(),runtimeLogs:runtimeLogs(),commands:port.commands()});
        if(ownerRetirement){
          await revokeFromAnotherTab(context,page,dialog,base,password,token,id);
          state.noticeRemovedOnLogoutAndNewActor=true;
        }
        console.log(`original_runtime_error=${key}:passed`);
      } catch(error){await page.screenshot({path:join(output,`${key}-failure.png`),timeout:3000}).catch(()=>{});throw error;}
      finally{for(const release of releases)release();await context.close();}
    }
    assert.deepEqual(errors,[]);
  }finally{db.close();await writeFile(join(output,"runtime-error.json"),JSON.stringify({states,errors},null,2)+"\n");}
}});
