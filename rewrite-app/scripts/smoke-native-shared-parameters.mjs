import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {launchOwnedNativeParticipant, nativeBrowserReply, nativeFixtureXml as xml, withOwnedNativeParticipantBrowser} from './native-participant-browser-fixture.mjs';

const tenantKey = 'owned-shared-parameters';
const workspaceKey = 'parameters';
const booklet = 'OWNED.SHARED';
const first = 'OWNED.PUBLISHER';
const second = 'OWNED.CONSUMER';
const ownerName = 'owned-parameter-actor';
const peerName = 'same-group-peer';
const ownerAnswer = 'Owned response Ω with exact bytes';
const peerAnswer = 'Unrelated peer response β';
const initial = [{key:'avatar',value:'blue'}, {key:'language',value:'de'}];
const update = [{key:'avatar',value:'red'}, {key:'tool',value:'calculator'}];
const merged = [update[0], initial[1], update[1]];
const clearTool = {key:'tool',value:''};
const cleared = [update[0], initial[1], clearTool];
const iframeSelector = 'iframe.unitHost';
const unit = (id, name) => '/test/' + id + '/unit/' + name;

async function seed({services, password}) {
  await services.platform.createTenant({tenantKey,displayName:'Owned Shared Parameters'});
  await services.platform.createWorkspace({tenantKey,workspaceKey,displayName:'Parameters'});
  const put = (fileName, sourceDocument, mediaType = 'application/xml') =>
    services.contentIntake.uploadWorkspaceFile({tenantKey,workspaceKey,fileName,sourceDocument,mediaType});
  await put('parameter-player.html', `<!doctype html><html>
    <script type="application/ld+json">{"$schema":"https://raw.githubusercontent.com/verona-interfaces/metadata/master/verona-module-metadata.json","id":"owned-parameter-player","version":"1.0.0","specVersion":"6.0","metadataVersion":"2.0","type":"player","name":[{"lang":"de","value":"Owned Parameter Player"}]}</script>
    <body><p id="unit"></p><pre id="parameters"></pre><pre id="trusted-clicks">[]</pre>
    <label>Owned answer <input id="answer" disabled></label>
    <button id="publish" disabled>Publish parameters</button><button id="clear" disabled>Clear tool</button>
    <button id="next" disabled>Next unit</button>
    <script>
      let sessionId, definition;
      const answer=document.querySelector('#answer'), clicks=[];
      const send=(type, fields)=>parent.postMessage({type,sessionId,...fields},'*');
      addEventListener('message',event=>{
        const packet=event.data;
        if(event.source!==parent) return;
        if(packet?.type==='vopStartCommand'){
          sessionId=packet.sessionId;
          definition=packet.unitDefinition;
          document.body.dataset.playerSession=sessionId;
          document.querySelector('#unit').textContent=definition;
          answer.value=packet.unitState?.dataParts?.answer||'';
          for(const input of document.querySelectorAll('button,input')) input.disabled=false;
        }else if(packet?.type!=='vopPlayerConfigChangedNotification'||packet.sessionId!==sessionId){
          return;
        }
        document.querySelector('#parameters').textContent=JSON.stringify(packet.playerConfig?.sharedParameters||[]);
      });
      answer.addEventListener('input',()=>send('vopStateChangedNotification',{
        unitState:{dataParts:{answer:answer.value},presentationProgress:'complete',responseProgress:'complete'}
      }));
      function publish(event,sharedParameters) {
        clicks.push({trusted:event.isTrusted,definition,sessionId});
        document.querySelector('#trusted-clicks').textContent=JSON.stringify(clicks);
        send('vopStateChangedNotification',{playerState:{
          validPages:[{id:'one',label:'One'}],currentPage:'one',
          sharedParameters
        }});
      }
      document.querySelector('#publish').addEventListener('click',event=>
        publish(event,definition==='publisher'?${JSON.stringify(initial)}:${JSON.stringify(update)}));
      document.querySelector('#clear').addEventListener('click',event=>publish(event,[${JSON.stringify(clearTool)}]));
      document.querySelector('#next').addEventListener('click',()=>send('vopUnitNavigationRequestedNotification',{target:'next'}));
      parent.postMessage({type:'vopReadyNotification',metadata:{specVersion:'6.0'}},'*');
    </script></body></html>`, 'text/html');
  for (const [fileName, id, label] of [['Publisher.xml',first,'publisher'],['Consumer.xml',second,'consumer']]) {
    await put(fileName, xml('Unit','unit-xml/17.6',
      '<Metadata><Id>' + id + '</Id><Label>' + label + '</Label></Metadata>' +
      '<Definition player="owned-parameter-player@1.0.0">' + label + '</Definition>'));
  }
  const published = await put('Booklet.xml', xml('Booklet','testcenter-booklet-xml/18.0',
    '<Metadata><Id>' + booklet + '</Id><Label>Shared Parameters</Label></Metadata>' +
    '<BookletConfig><Config key="unit_navibuttons">FULL</Config><Config key="unit_responses_buffer_time">100</Config></BookletConfig>' +
    '<Units><Unit id="' + first + '" label="Publisher"/><Unit id="' + second + '" label="Consumer"/></Units>'));
  assert.equal(published.workspaceAvailability.status,'available');
  const logins = [ownerName,peerName].map(name =>
    '<Login name="' + name + '" pw="' + password + '" mode="run-hot-return"><Booklet>' + booklet + '</Booklet></Login>');
  await put('Testtakers.xml', xml('Testtakers','testcenter-testtaker-xml/18.0',
    '<Metadata/><Group id="OWNED.SHARED.GROUP" label="Shared Parameters">' + logins.join('') + '</Group>'));
}

const player = page => page.frameLocator(iframeSelector);

async function expectConfig(frame, expected) {
  const panel = frame.locator('#parameters');
  const content = JSON.stringify(expected);
  await panel.filter({hasText:content}).waitFor();
  assert.equal(await panel.textContent(),content);
}

async function expectUnit(page, id, index, definition, parameters) {
  await page.waitForURL(url => url.pathname === '/app/native-test/' + id + '/u/' + index);
  await page.locator(iframeSelector + ':not([inert])').waitFor();
  const frame = player(page);
  const unitTitle = frame.locator('#unit');
  await unitTitle.filter({hasText:definition}).waitFor();
  assert.equal(await unitTitle.textContent(),definition);
  await expectConfig(frame,parameters);
  return frame;
}

async function save(page, frame, actor, value) {
  const saved = nativeBrowserReply(page,'PUT',unit(actor.id,first) + '/response',201);
  await frame.getByRole('textbox',{name:'Owned answer'}).fill(value);
  assert.ok(await (await saved).request().headerValue('authtoken')===actor.token);
}

async function publish(page, frame, actor, definition, expected, action = 'Publish parameters') {
  const notice = page.waitForResponse(response => {
    const request = response.request();
    return new URL(response.url()).pathname === '/test/' + actor.id + '/state' && request.method()==='PATCH' &&
      request.postDataJSON()?.some(row=>row.key==='SHARED_PARAMETERS'&&row.content===JSON.stringify(expected));
  });
  void notice.catch(()=>{});
  const button = frame.getByRole('button',{name:action,exact:true});
  const frameStamp = () => button.evaluate(element=>({
    timeOrigin:element.ownerDocument.defaultView.performance.timeOrigin,
    sessionId:element.ownerDocument.body.dataset.playerSession
  }));
  const started = await frameStamp();
  assert.match(started.sessionId,/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/);
  await button.click();
  const acknowledgement = await notice;
  assert.equal(acknowledgement.status(),200);
  assert.ok(await acknowledgement.request().headerValue('authtoken')===actor.token);
  assert.deepEqual(await frameStamp(),started);
  assert.deepEqual(JSON.parse(await frame.locator('#trusted-clicks').textContent()),[{trusted:true,definition,sessionId:started.sessionId}]);
  await expectConfig(frame,expected);
  return {patchStatus:acknowledgement.status(), parameters:expected, ownCurrentFrameConfig:true, trustedClicks:1};
}

async function verifyLogs(sqliteFile, owner, peer) {
  const db = new DatabaseSync(sqliteFile,{readOnly:true});
  try {
    const rows = db.prepare(`SELECT CAST(n.test_number AS TEXT) number, l.unit_key unit, l.log_content content
      FROM participant_test_logs l JOIN original_test_numbers n ON n.test_run_id = l.test_run_id
      WHERE l.log_key = 'SHARED_PARAMETERS' ORDER BY l.rowid`).all();
    assert.deepEqual(rows.map(row=>({number:row.number,unit:row.unit,content:JSON.parse(row.content)})),[
      {number:owner,unit:null,content:JSON.stringify(initial)}, {number:owner,unit:null,content:JSON.stringify(merged)},
      {number:owner,unit:null,content:JSON.stringify(cleared)}
    ]);
    assert.ok(!rows.some(row=>row.number===peer));
    return {ownedEntries:rows.length, peerEntries:0, testLevel:true};
  } finally { db.close(); }
}

await withOwnedNativeParticipantBrowser({scenario:'native-shared-parameters',seed,originalUiVersion:'19.2',
  async run({browser, base, password, output, read, sqliteFile}) {
    const result = {browser:browser.version(), browserErrors:[], phases:{}};
    const pages = [];
    const open = async (name, width) => {
      const page = await browser.newPage({viewport:{width,height:844},locale:'de-DE'});
      pages.push(page);
      page.on('pageerror',error=>result.browserErrors.push(String(error)));
      const actor = await launchOwnedNativeParticipant(page,base,name,password,booklet);
      return {page,actor};
    };
    const parameters = async actor => JSON.parse((await read('/test/'+actor.id,actor.token)).laststate.SHARED_PARAMETERS || '[]');
    try {
      const peer = await open(peerName,1280);
      const peerFrame = await expectUnit(peer.page,peer.actor.id,1,'publisher',[]);
      await save(peer.page,peerFrame,peer.actor,peerAnswer);

      const owner = await open(ownerName,1280);
      assert.notEqual(owner.actor.id,peer.actor.id);
      const sourceFrame = await expectUnit(owner.page,owner.actor.id,1,'publisher',[]);
      await save(owner.page,sourceFrame,owner.actor,ownerAnswer);
      result.phases.publish = await publish(owner.page,sourceFrame,owner.actor,'publisher',initial);
      assert.deepEqual(await parameters(owner.actor),initial);
      await sourceFrame.getByRole('button',{name:'Next unit',exact:true}).click();
      const receiver = await expectUnit(owner.page,owner.actor.id,2,'consumer',initial);
      result.phases.update = await publish(owner.page,receiver,owner.actor,'consumer',merged);
      assert.deepEqual(await parameters(owner.actor),merged);

      await read('/test/'+owner.actor.id,peer.actor.token,403);
      await expectConfig(peerFrame,[]);
      assert.deepEqual(await parameters(peer.actor),[]);
      assert.equal((await read(unit(peer.actor.id,first),peer.actor.token)).dataParts.answer,peerAnswer);
      assert.equal((await read(unit(owner.actor.id,first),owner.actor.token)).dataParts.answer,ownerAnswer);
      result.phases.isolation = {sameGroupDifferentRun:true, nativeReadDenied:403, bothUnrelatedResponsesPreserved:true};
      await owner.page.screenshot({path:join(output,'consumer-exact-shared-parameters.png')});
      await owner.page.context().close();

      const fresh = await open(ownerName,390);
      assert.equal(fresh.actor.id,owner.actor.id);
      assert.ok(fresh.actor.token!==owner.actor.token);
      const resumed = await expectUnit(fresh.page,fresh.actor.id,2,'consumer',merged);
      assert.deepEqual(await parameters(fresh.actor),merged);
      result.phases.freshResume = {sameNativeTest:true,freshContext:true,parameters:merged};
      await fresh.page.screenshot({path:join(output,'resumed-shared-parameters.png')});
      result.phases.clear = await publish(fresh.page,resumed,fresh.actor,'consumer',cleared,'Clear tool');
      assert.deepEqual(await parameters(fresh.actor),cleared);
      await fresh.page.reload();
      await expectUnit(fresh.page,fresh.actor.id,2,'consumer',cleared);
      assert.deepEqual(await parameters(peer.actor),[]);
      result.phases.audit = await verifyLogs(sqliteFile,owner.actor.id,peer.actor.id);
      assert.deepEqual(result.browserErrors,[]);
      console.log('native_shared_parameters=trusted-publish-merge-log-and-isolate:passed');
      console.log('native_shared_parameters=clear-one-key-and-reload:passed');
    } finally {
      await writeFile(join(output,'result.json'),JSON.stringify(result,null,2)+'\n');
      for (const page of pages) await page.context().close();
    }
  }
});
