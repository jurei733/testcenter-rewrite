import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {setTimeout as delay} from 'node:timers/promises';
import {launchOwnedNativeParticipant, nativeBrowserReply, nativeFixtureXml as xml,
  withOwnedNativeParticipantBrowser} from './native-participant-browser-fixture.mjs';

const tenantKey = 'owned-stale-goto';
const workspaceKey = 'owned';
const group = 'OWNED.TIMED';
const snapshotPath = '/monitor/group/' + group + '/test-sessions';
const inner = 'inner-clock';
const first = 'inner-first';
const targetBooklet = 'TIMED.TARGET';
const controlBooklet = 'TIMED.CONTROL';
const targetLogin = 'owned-timed-target';
const controlLogin = 'owned-timed-control';
const monitorLogin = 'owned-timed-monitor';
const unitKey = 'TIMED.UNIT';
const commandPath = '/monitor/command';
const player = `<!doctype html><script type="application/ld+json">${JSON.stringify({
  $schema:'https://raw.githubusercontent.com/verona-interfaces/metadata/master/verona-module-metadata.json',
  id:'owned-timed-player',version:'6.0.4',specVersion:'6.0',metadataVersion:'1.0',type:'player',
  name:[{lang:'de',value:'Eigener Player'}]
})}</script><main>Eigene Aufgabe</main><script>
  addEventListener('message', event => {
    if (event.source === parent && event.data?.type === 'vopStartCommand') document.querySelector('main').textContent = 'Aufgabe läuft';
  });
  parent.postMessage({type:'vopReadyNotification',metadata:{specVersion:'6.0'}}, '*');
</script>`;
const unitReference = (alias, label, short) => `<Unit id="${unitKey}" alias="${alias}" label="${label}" labelshort="${short}"/>`;

async function seed({services, password}) {
  await services.platform.createTenant({tenantKey,displayName:'Eigener Monitor'});
  await services.platform.createWorkspace({tenantKey,workspaceKey,displayName:'Eigener Arbeitsbereich'});
  const upload = (fileName, sourceDocument, mediaType = 'application/xml') =>
    services.contentIntake.uploadWorkspaceFile({tenantKey,workspaceKey,fileName,sourceDocument,mediaType});
  await upload('owned-timed-player-6.0.html',player,'text/html');
  await upload('owned-unit.xml',xml('Unit','unit-xml/17.6',
    `<Metadata><Id>${unitKey}</Id><Label>Eigene Aufgabe</Label></Metadata>`+
    '<Definition player="owned-timed-player@6.0.4">Aufgabe</Definition>'));
  for(const booklet of [targetBooklet,controlBooklet]){
    const visibility = booklet === controlBooklet ? '<Show if="route" is="yes"/>' : '';
    await upload(booklet+'.xml',xml('Booklet','testcenter-booklet-xml/18.0',
      `<Metadata><Id>${booklet}</Id><Label>${booklet}</Label></Metadata>`+
      '<BookletConfig><Config key="test_state_buffer_time">100</Config><Config key="toolbar_show_time_left">TRUE</Config></BookletConfig>'+
      '<States><State id="route" label="Eignung"><Option id="no" label="Nein"/><Option id="yes" label="Ja"/></State></States>'+
      '<Units><Testlet id="start" label="Vorbereitung">'+unitReference('start','Startaufgabe','S')+'</Testlet>'+
      `<Testlet id="outer" label="Äußerer Zielblock"><Testlet id="${inner}" label="Innerer Zeitblock">`+
      '<Restrictions><TimeMax minutes="1.15" leave="allowed"/>'+visibility+'</Restrictions>'+
      unitReference(first,'Innere Startaufgabe','I1')+unitReference('inner-second','Innere Folgeaufgabe','I2')+
      '</Testlet></Testlet><Testlet id="following" label="Folgeblock">'+unitReference('far','Folgeaufgabe','F')+'</Testlet></Units>'));
  }
  await upload('owned-roster.xml',xml('Testtakers','testcenter-testtaker-xml/18.0',
    '<Metadata/><Profiles><GroupMonitor><Profile id="full" label="Vollständig" filterLocked="no" filterPending="no" view="full" autoselectNextBlock="no"/></GroupMonitor></Profiles>'+
    `<Group id="${group}" label="Eigene Gruppe"><Login name="${targetLogin}" pw="${password}" mode="run-hot-return"><Booklet>${targetBooklet}</Booklet></Login>`+
    `<Login name="${controlLogin}" pw="${password}" mode="run-hot-return"><Booklet>${controlBooklet}</Booklet></Login>`+
    `<Login name="${monitorLogin}" pw="${password}" mode="monitor-group"><Profile id="full"/></Login></Group>`));
}

const timer = state => JSON.parse(state?.TESTLETS_TIMELEFT ?? '{}')[inner];
const title = page => page.locator('[data-cy="unit-title"]');
function persisted(database) {
  const db = new DatabaseSync(database,{readOnly:true});
  try {
    db.exec('PRAGMA busy_timeout=1000');
    const tests = db.prepare(`SELECT n.test_number AS id, r.original_test_state_json AS state,
      r.original_result_state_json AS result FROM original_test_numbers n JOIN test_runs r USING(test_run_id)`)
      .all().map(row=>({...row,state:JSON.parse(row.state),result:JSON.parse(row.result)}));
    const commands = db.prepare(`SELECT c.test_number AS testId, c.command_number AS commandId, c.keyword,
      c.executed, c.arguments_json AS args, p.original_login_key AS actor FROM original_native_commands c
      JOIN original_person_numbers p ON p.participant_session_id=c.commander_participant_session_id`)
      .all().map(row=>({...row,args:JSON.parse(row.args)}));
    return {tests,commands};
  } finally { db.close(); }
}

await withOwnedNativeParticipantBrowser({scenario:'native-monitor-timed-goto',seed,
  async run({browser, base, password, output, sqliteFile, read}) {
    const held = Promise.withResolvers();
    const release = Promise.withResolvers();
    const report={passed:false,browser:browser.version(),normalPollHeld:false,preflightReads:[],writes:[]};
    let phase='open the owned tests and authenticated monitor';
    const page = async () => {
      const tab=await browser.newPage({locale:'de-DE',viewport:{width:1280,height:850}});
      tab.setDefaultTimeout(20000);
      return tab;
    };
    try {
      const [targetTab,controlTab,monitor]=await Promise.all([page(),page(),page()]);
      const [target,control]=await Promise.all([
        launchOwnedNativeParticipant(targetTab,base,targetLogin,password,targetBooklet),
        launchOwnedNativeParticipant(controlTab,base,controlLogin,password,controlBooklet)
      ]);
      await title(targetTab).getByText('Startaufgabe',{exact:true}).waitFor();
      await title(controlTab).getByText('Startaufgabe',{exact:true}).waitFor();
      await targetTab.locator('[data-cy="unit-navigation-forward"]').click();
      await title(targetTab).getByText('Innere Startaufgabe',{exact:true}).waitFor();
      await targetTab.locator('[data-cy="time-value"]').waitFor();
      const firstTimer=timer((await read('/test/'+target.id,target.token)).laststate);
      assert.ok(firstTimer>0);
      const previousControl=(await read('/test/'+control.id,control.token)).laststate;
      assert.equal(JSON.parse(previousControl.BOOKLET_STATES).route,'no');

      let monitorToken;
      await monitor.route(url=>url.pathname===snapshotPath,async route=>{
        const response=await route.fetch();
        if(response.status()!==200){await route.fulfill({response});return;}
        const rows=await response.json();
        const observed=rows.find(row=>String(row.testId)===target.id);
        if(timer(observed?.testState)===0&&!report.normalPollHeld){
          report.normalPollHeld=true;
          held.resolve({status:response.status(),timer:0});
          // Hold a real server response the ordinary polling loop has requested.
          // A separate read triggered by GOTO can complete while that loop waits.
          await release.promise;
        }else if(report.normalPollHeld){
          report.preflightReads.push({status:response.status(),timer:timer(observed?.testState),
            sameOwner:await route.request().headerValue('authtoken')===monitorToken});
        }
        await route.fulfill({response}).catch(error=>{if(!monitor.isClosed())throw error;});
      });
      monitor.on('request',request=>{
        if(new URL(request.url()).pathname===commandPath&&request.method()==='PUT')report.writes.push(request.postDataJSON());
      });
      await monitor.goto(base+'/app/group-monitor/'+group+'?ui=original');
      const login=monitor.locator('[data-cy="login-user"]');
      await monitor.getByRole('textbox',{name:'Anmeldename',exact:true}).fill(monitorLogin);
      await login.click();
      await monitor.getByLabel('Kennwort',{exact:true}).fill(password);
      const auth=nativeBrowserReply(monitor,'PUT',path=>path==='/session/login'||path==='/session',200);
      await login.click();
      const actor=await (await auth).json();monitorToken=actor.token;
      const listed=nativeBrowserReply(monitor,'GET',snapshotPath,200);
      await monitor.getByRole('button',{name:'Gruppen-Monitor Starten',exact:true}).click();
      const received=await listed;
      assert.equal(await received.request().headerValue('authtoken'),monitorToken);
      const sampled=(await received.json()).find(row=>String(row.testId)===target.id);
      assert.ok(timer(sampled.testState)>0,'the Monitor first renders a still-running clock');
      const row=actor=>monitor.locator('tc-test-session[data-test-id="'+actor.id+'"]');
      const autoAll=monitor.locator('[data-cy="GM_control_all_tests"]').getByRole('switch');
      if(await autoAll.isEnabled()&&await autoAll.getAttribute('aria-checked')==='true')await autoAll.click();
      for(const owned of [target,control]){
        const check=row(owned).getByRole('checkbox');
        if(!await check.isChecked())await check.check();
      }
      const firstUnit=row(target).locator('.unit').getByText('I1',{exact:true});
      await firstUnit.click();
      await row(target).locator('.testlet.selected').getByText('I1',{exact:true}).waitFor();
      assert.equal(await row(control).locator('.unit').getByText('I1',{exact:true}).count(),0);
      assert.equal(await row(control).getByRole('checkbox').isChecked(),true);

      phase='early GOTO after server expiry and before the browser sees its held poll';
      await Promise.race([held.promise,delay(85000,undefined,{ref:false}).then(()=>{throw Error('The expired Monitor poll did not arrive');})]);
      const expired=(await read('/test/'+target.id,target.token)).laststate;
      assert.equal(timer(expired),0);
      await title(targetTab).getByText('Folgeaufgabe',{exact:true}).waitFor();
      const before=persisted(sqliteFile);
      assert.equal(before.tests.find(test=>test.id===target.id).result.nativeTestletTimers[inner].status,'expired');
      assert.deepEqual(before.commands,[]);
      // The clock is bound dynamically. Angular reflects its current value on the rendered icon.
      assert.equal(await row(target).locator('mat-icon[data-mat-icon-name=timer] svg').first().isVisible(),true,
        'the last visible clock is still running while the ordinary poll is held');
      assert.equal(await row(target).locator('mat-icon[data-mat-icon-name=timer_off]').count(),0,
        'the browser has not applied the held ordinary poll');
      const dialog=monitor.getByRole('dialog');
      const timerInput=dialog.locator('#setTimer');
      const issued=nativeBrowserReply(monitor,'PUT',commandPath);
      await monitor.locator('[data-cy="GM_jump_button"]').click();
      const earlyOutcome=await Promise.race([timerInput.waitFor().then(()=> 'dialog'),issued.then(()=> 'command')]);
      report.earlyOutcome=earlyOutcome;
      assert.equal(earlyOutcome,'dialog','a stale enabled GOTO queues a command before showing the time choice');
      report.clockWasExpiredBeforeClick=true;
      assert.deepEqual(report.writes,[]);
      assert.deepEqual(report.preflightReads,[{status:200,timer:0,sameOwner:true}]);
      assert.equal(await timerInput.inputValue(),'1.15');
      await timerInput.fill('1');
      const ack=nativeBrowserReply(targetTab,'PATCH',path=>path.startsWith('/test/'+target.id+'/command/')&&path.endsWith('/executed'),200);
      await dialog.getByRole('button',{name:'OK',exact:true}).click();
      const [command,receipt]=await Promise.all([issued,ack]);
      assert.equal(command.status(),201);
      assert.deepEqual(command.request().postDataJSON().testIds.map(String),[target.id]);
      assert.deepEqual(command.request().postDataJSON().arguments,['id',first,'| closed timeblock reopened - new remaining time 1']);
      await title(targetTab).getByText('Innere Startaufgabe',{exact:true}).waitFor();
      await targetTab.frameLocator('iframe.unitHost').getByText('Aufgabe läuft',{exact:true}).waitFor();
      const observed=persisted(sqliteFile);
      const clock=observed.tests.find(test=>test.id===target.id).result.nativeTestletTimers[inner];
      assert.equal(clock.remainingSeconds,60);
      assert.equal(Date.parse(clock.expiresAt)-Date.parse(clock.startedAt),60000);
      assert.equal(observed.commands.length,1);
      assert.equal(observed.commands[0].actor,monitorLogin);
      assert.equal(observed.commands[0].executed,1);
      assert.equal(String(observed.commands[0].commandId),new URL(receipt.url()).pathname.split('/').at(-2));
      const freshControl=(await read('/test/'+control.id,control.token)).laststate;
      assert.equal(freshControl.CURRENT_UNIT_ID,'start');
      assert.equal(freshControl.BOOKLET_STATES,previousControl.BOOKLET_STATES);
      assert.deepEqual(report.preflightReads,[{status:200,timer:0,sameOwner:true},{status:200,timer:0,sameOwner:true}]);
      report.clock={authorSeconds:clock.durationSeconds,replacementSeconds:clock.remainingSeconds};
      report.controlUnchanged=true;
      report.passed=true;
      console.log('native_monitor_timed_goto=expired-before-poll-reopens-only-the-visible-target-for-sixty-seconds:passed');
    } catch (error) {
      report.phase=phase;
      report.error=String(error).replaceAll(password,'[credential]');
      throw error;
    } finally {
      release.resolve();
      // Requests carry synthetic IDs and command arguments, never credentials.
      await writeFile(join(output,'result.json'),JSON.stringify(report,null,2)+'\n');
    }
  }});
