import assert from 'node:assert/strict';
import {tmpdir} from 'node:os';
import {createHash} from 'node:crypto';
import {mkdir,readFile,writeFile,mkdtemp} from 'node:fs/promises';
import {basename,join,resolve} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {fileURLToPath} from 'node:url';
import {nativeFixtureXml as xml, launchOwnedNativeParticipant, withOwnedNativeParticipantBrowser} from './native-participant-browser-fixture.mjs';
import {workspaceZip} from './workspace-zip-fixture.mjs';
import {brotliDecompressSync} from 'node:zlib';

const app=fileURLToPath(new URL('../',import.meta.url));
const output=process.env.UI_SMOKE_ARTIFACT_DIR ? join(resolve(process.env.UI_SMOKE_ARTIFACT_DIR),'publisher-players') : await mkdtemp(join(tmpdir(),'publisher-players-'));
const fixtureRoot=join(app,'test-fixtures/original-testcenter');
const source=JSON.parse(await readFile(join(fixtureRoot,'corpus.json')));
const candidate=process.env.APP_BUILD_SHA;
const mainBundle=await readFile(join(app,'dist/apps/web/browser/index.html'));
const digest=value=>createHash('sha256').update(value).digest('hex');
const report={candidate, buildHtmlSha256:digest(mainBundle), driverSha256:digest(await readFile(fileURLToPath(import.meta.url))), scope:
  'Geschützte native Chrome-Strecken mit bytegenau gepinnten Publisher-Playern und dem normalen Upload-Katalog.', cases:[]};
const tenantKey='native-publisher-proof';
const book='BOOKLET.PUBLISHER';
const genericUnit='PUBLISHER.UNIT';
const lottieSecondUnit='PUBLISHER.LOTTIE.SECOND';
const xmlSafe=s=>s.replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const CDATA=s=>'<![CDATA['+s.replaceAll(']]>',']]]]><![CDATA[>')+']]>';
const data=async(file,encoding='utf8')=>{
  const contents=await readFile(join(fixtureRoot,file));
  if(encoding==='utf8')return contents;
  assert.ok(['brotli-base64','base64'].includes(encoding));
  const binary=Buffer.from(contents.toString().trim(),'base64');
  return encoding==='brotli-base64'?brotliDecompressSync(binary):binary;
};
// The IB package runs in its dedicated browser harness immediately after this cohort.
const fixtures=source.veronaPlayerFamilyPackages.map((fixture,index)=>({fixture,index:index+1}))
  .filter(({fixture})=>fixture.playerModuleId!=='verona-player-ib');
assert.equal(fixtures.length,11);
await mkdir(output,{recursive:true});
process.env.UI_SMOKE_FRONTEND_ROOT=app;
process.env.FIRST_SLICE_XML_SCHEMA_CACHE??=join(app,'.data/original-xml-schemas');
const save=()=>writeFile(join(output,'evidence.json'),JSON.stringify(report,null,2)+'\n');

async function seed({services,password}) {
  await services.platform.createTenant({tenantKey,displayName:'Owned native publisher cohort'});
  for(const item of fixtures){
    const {fixture,index}=item,workspaceKey='case-'+index;
    const row={index, family:fixture.family, api:fixture.playerApiVersion, publisher:fixture.sourceCommit, import:[]};
    item.row=row;
    report.cases.push(row);
    try {
      await services.platform.createWorkspace({tenantKey,workspaceKey,displayName:fixture.family});
      const upload=async(fileName,bytes,mediaType='application/xml')=>{
        const sourceDocument=mediaType==='application/zip'?
          'data:application/zip;base64,'+bytes.toString('base64'):bytes.toString('utf8');
        const result=await services.contentIntake.uploadWorkspaceFile({tenantKey,workspaceKey,fileName,sourceDocument,mediaType});
        row.import.push({name:fileName, status:result.sourcePackage?.status, availability:result.workspaceAvailability?.status,
          archive:result.archiveReport&&{imported:result.archiveReport.importedCount,rejected:result.archiveReport.rejectedCount},
          diagnostics:result.importJob?.diagnostics?.map(({severity,code,message})=>({severity,code,message}))});
        if(result.sourcePackage)assert.equal(result.sourcePackage.status,'accepted',fileName);
        if(result.archiveReport)assert.equal(result.archiveReport.rejectedCount,0,fileName);
      };
      item.actor='owned-publisher-'+index;
      item.password=password;
      const player=await data(fixture.playerFixture,fixture.playerEncoding);
      const definition=await data(fixture.definitionFixture,fixture.definitionEncoding);
      assert.equal(digest(player),fixture.playerSha256);
      assert.equal(digest(definition),fixture.definitionSha256);
      row.fixtureBytes={player:fixture.playerSha256,definition:fixture.definitionSha256};
      const playerName=index===2?'iqb-player-abi-5.0.0.html':basename(fixture.playerSourcePath).replace(/@/u,'-');
      await upload(playerName,player,'text/html');
      let dependency='';
      if(fixture.requiredResourceId==='avatar.itcr.zip'){
        const archive=workspaceZip([['avatar.itcr.zip',workspaceZip([['avatar.json',Buffer.from('{"animations":[]}')]])]]);
        await upload('resources.zip',archive,'application/zip');
        dependency='<Dependencies><File for="player">avatar.itcr.zip</File></Dependencies>';
      }
      item.unit=genericUnit;
      const type=fixture.unitDefinitionType?` type="${xmlSafe(fixture.unitDefinitionType)}"`:'';
      const metadata='<Metadata><Id>'+genericUnit+'</Id><Label>Publisher Unit</Label></Metadata>';
      const unit=xml('Unit','unit-xml/17.6',metadata+
        `<Definition player="${xmlSafe(fixture.playerKey)}"${type}>${CDATA(definition.toString('utf8'))}</Definition>`+dependency);
      await upload('Publisher.xml',Buffer.from(unit));
      let second='';
      if(index===11) {
        const secondDefinition=JSON.parse(definition);
        secondDefinition.scenes[0].scene='tool-choice';
        secondDefinition.scenes[0].interactionParameters={sharedId:'tool',options:[
          {imageSrc:'',label:'Calculator',value:'calculator'},{imageSrc:'',label:'Dictionary',value:'dictionary'}]};
        await upload('PublisherSecond.xml',Buffer.from(xml('Unit','unit-xml/17.6',
          `<Metadata><Id>${lottieSecondUnit}</Id><Label>Tool choice</Label></Metadata>
          <Definition player="${xmlSafe(fixture.playerKey)}">${CDATA(JSON.stringify(secondDefinition))}</Definition>`+dependency)));
        second=`<Unit id="${lottieSecondUnit}" label="Tool choice"/>`;
      }
      const booklet=xml('Booklet','testcenter-booklet-xml/18.0',
        `<Metadata><Id>${book}</Id><Label>Publisher ${index}</Label></Metadata><Units><Unit id="${item.unit}" label="Publisher Unit"/>${second}</Units>`);
      await upload('Booklet.xml',Buffer.from(booklet));
      await upload('Testtakers.xml',Buffer.from(xml('Testtakers','testcenter-testtaker-xml/18.0',
        `<Metadata/><Group id="OWNED.PUBLISHER.${index}" label="Owned Publisher"><Login name="${item.actor}" pw="${password}" mode="run-hot-return"><Booklet>${book}</Booklet></Login></Group>`)));
      item.ready=true;
    }catch(error){row.seedError=String(error).slice(0,800);}
    await save();
  }
}

const actions = new Map([
  [1,['input:not([type])','text','allResponses']],
  [2,['input[autocomplete="off"]','text','allData']],
  [3,['input','text','elementCodes']],
  [4,['#canvasElement4_textbox','keys','all']],
  [5,['#canvasElement4_textbox','keys','all']],
  [6,['input[autocomplete="off"]:not([type="number"])','text','allResponses']],
  [7,['[data-cy="button-0"] input','choice','responses']],
  [8,['[data-cy="button-0"] input','choice','']],
  [9,['[value="A"]','legacy-speed','main']],
  [10,['button','speed','']],
  [11,['[value="blue"]','shared','']]
]);
async function checkLottie(page,frame,read,actor,row) {
  const secondPath='/app/native-test/'+actor.id+'/u/2';
  const avatar={key:'avatar',value:'blue'};
  const tool=value=>({key:'tool',value});
  const test=()=>read('/test/'+actor.id,actor.token);
  const expectState=async expected=>{
    for(let attempt=0;attempt<48;attempt++){
      const current=JSON.parse((await test()).laststate?.SHARED_PARAMETERS??'[]');
      if(JSON.stringify(current)===JSON.stringify(expected))return current;
      await delay(200);
    }
    throw Error('Published shared parameters did not persist on the owned test');
  };
  const expectPlayerStart=async expected=>{
    const element = await page.locator('iframe.unitHost').elementHandle();
    const current = await element.contentFrame();
    await current.waitForFunction(parameters=>JSON.stringify(window.f13StartSharedParameters)===JSON.stringify(parameters),expected);
    return current.evaluate(()=>window.f13StartSharedParameters);
  };
  await frame.locator('[value="blue"]').press('Space');
  await page.waitForURL(url=>url.pathname===secondPath);
  await expectState([avatar]);
  await frame.locator('[value="calculator"]').press('Space');
  row.persisted={sharedParameters:await expectState([avatar,tool('calculator')])};
  await page.reload();
  await page.waitForURL(url=>url.pathname===secondPath);
  await frame.locator('[value="dictionary"]').waitFor();
  row.playerStartAfterReload=await expectPlayerStart([avatar,tool('calculator')]);
  await frame.locator('[value="dictionary"]').press('Space');
  row.restoredSharedParameters=await expectState([avatar,tool('dictionary')]);
  await page.reload();
  await frame.locator('[value="dictionary"]').waitFor();
  row.playerStartAfterSecondReload=await expectPlayerStart([avatar,tool('dictionary')]);
  row.sameRun=true;
}
async function run({browser,base,read}) {
  report.chrome=browser.version();
  for(const item of fixtures.filter(item=>item.ready)){
    const {row,fixture,index}=item;
    const [selector,kind,part]=actions.get(index);
    const context=await browser.newContext({viewport:{width:1280,height:850},locale:'de-DE'});
    const page=await context.newPage();
    page.setDefaultTimeout(13_000);
    row.errors=[];
    page.on('pageerror',error=>row.errors.push(error.message.slice(0,250)));
    try{
      const answer=index===1?'ABI-42-OK':'Owned publisher answer '+index;
      await page.addInitScript(marker=>{
        window.f13PlayerPackets=[];
        window.addEventListener('message',event=>{
          if(self!==parent&&event.source===parent&&event.data?.type==='vopStartCommand') {
            window.f13StartSharedParameters=event.data.playerConfig?.sharedParameters;
            return;
          }
          const current=document.querySelector('iframe.unitHost');
          const data=event.data;
          if(!current||current.contentWindow!==event.source||typeof data?.type!=='string')return;
          if(window.f13PlayerPackets.length>80)return;
          const dataParts=data.unitState?.dataParts??data.dataParts??data.unitStateData;
          window.f13PlayerPackets.push({type:data.type,parts:Object.keys(dataParts??{}),
            hasSyntheticText:JSON.stringify(data).includes(marker)});
        },true);
      },answer);
      const actor=await launchOwnedNativeParticipant(page,base,item.actor,item.password,book);
      const route='/app/native-test/'+actor.id+'/u/1';
      await page.waitForURL(url=>url.pathname===route);
      const unitPath='/test/'+actor.id+'/unit/'+item.unit+'/alias/'+item.unit;
      const unit=()=>read(unitPath,actor.token);
      const frame=page.frameLocator('iframe.unitHost');
      const input=kind==='speed'?frame.getByRole('button',{name:'falsch',exact:true}):frame.locator(selector).first();
      const control=kind==='legacy-speed'?frame.getByText('richtig',{exact:true}):input;
      await control.waitFor();
      row.rendered=true;
      if(index===11) {
        await checkLottie(page,frame,read,actor,row);
        continue;
      }
      const before=await unit();
      if(kind==='text'){await input.fill(answer);await input.press('Tab');}
      if(kind==='keys'){await input.pressSequentially(answer);await input.press('Tab');}
      if(index===1)await frame.getByText('Sekundar I',{exact:true}).click();
      if(index===2)await frame.getByRole('radio',{name:'Choice2',exact:true}).click();
      if(index===6)await frame.getByText('EVA compatibility survey',{exact:true}).click();
      if(kind==='choice'||kind==='shared')await input.press('Space');
      if(kind==='speed'){await input.click();await frame.getByText('Frage 2',{exact:true}).waitFor();}
      if(kind==='legacy-speed')await control.click();
      let lastState;
      const changed=async()=>{
        for(let attempt=0;attempt<48;attempt++){
          const current=await unit();
          lastState=current;
          const scoped=part?current.dataParts?.[part]:JSON.stringify(current.dataParts);
          const original=part?before.dataParts?.[part]:JSON.stringify(before.dataParts);
          if(scoped&&scoped!==original&&(kind!=='text'&&kind!=='keys'||scoped.includes(answer)))return current;
          await delay(200);
        }
        return null;
      };
      const saved=await changed();
      row.lastReturned={type:lastState.unitResponseType,partKeys:Object.keys(lastState.dataParts).sort(),
        containsSyntheticText:JSON.stringify(lastState.dataParts).includes(answer)};
      row.messages=await page.evaluate(()=>window.f13PlayerPackets);
      if(saved){
        row.persisted={type:saved.unitResponseType, partKeys:Object.keys(saved.dataParts).sort(),
          sha256:digest(JSON.stringify(saved.dataParts)),
          expectedType:fixture.unitStateType,matchingType:fixture.unitStateType===undefined||fixture.unitStateType===saved.unitResponseType};
      }
      await page.reload();
      await page.waitForURL(url=>url.pathname===route);
      if(kind==='speed'){
        await frame.getByText('Frage 2',{exact:true}).waitFor();
        row.visibleRestore=true;
      }else{
        await input.waitFor({state:kind==='legacy-speed'?'attached':'visible'});
        row.visibleRestore=kind==='text'||kind==='keys'?await input.inputValue()===answer:
          (await input.getAttribute('type')==='radio'||await input.getAttribute('type')==='checkbox')?await input.isChecked():null;
      }
      row.sameRun=true;
    }catch(error){row.browserError=String(error).replace(/http:\/\/127\.0\.0\.1:\d+/g,'[localOrigin]').slice(0,1200);}
    finally{
      await page.screenshot({path:join(output,'publisher-'+index+'.png')}).catch(()=>{});
      await context.close();
      await save();
      console.log(index,fixture.family,row.browserError??{rendered:row.rendered,saved:Boolean(row.persisted),restored:row.visibleRestore});
    }
  }
}
await withOwnedNativeParticipantBrowser({scenario:'f13-native-publisher-players',seed,run});
report.completed=true;
await save();
for (const {row,index} of fixtures) {
  assert.ifError(row.seedError || row.browserError || null);
  assert.deepEqual(row.errors, [], row.family);
  assert.ok(row.rendered && row.persisted && row.sameRun, row.family);
  if (index !== 11) assert.equal(row.visibleRestore, true, row.family);
}
console.log('PASS all eleven publisher fixtures rendered and persisted in their original run');
