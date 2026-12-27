import assert from 'node:assert/strict';
import test from 'node:test';
import {createHash,randomUUID} from 'node:crypto';
import {mkdtemp,rm} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {request as httpRequest} from 'node:http';
import {Pool} from 'pg';
import {createFirstSliceServices} from '@testcenter-rewrite-app/application';
import {createSqliteFirstSliceStorage} from '@testcenter-rewrite-app/sqlite-store';
import {createPostgresFirstSliceStorage} from '@testcenter-rewrite-app/postgres-store';
import {prepareOriginalXmlSchemaValidator} from '../packages/application/dist/packages/application/src/original-xml-schema.js';
import {createProductionApiServer} from '../apps/api/dist/apps/api/src/index.js';
import {setupNativeSystemCheck,sourceReply,sourceWireReply,systemCheckRoster,systemCheckXml} from './native-system-check-fixture.mjs';
import {raceWithSmokeDeadline} from './smoke-deadline.mjs';
const validator=await prepareOriginalXmlSchemaValidator(resolve(process.env.FIRST_SLICE_XML_SCHEMA_CACHE||'.data/original-xml-schemas'),process.env.FIRST_SLICE_XML_SCHEMA_DOWNLOAD!=='false');
const kinds=['sqlite',...(process.env.FIRST_SLICE_STORE==='postgres'?['postgres']:[])];
const solve=challenge=>{for(let number=0;number<=challenge.maxNumber;number++)if(createHash('sha256').update(challenge.salt+number).digest('hex')===challenge.challenge)return{algorithm:challenge.algorithm,challenge:challenge.challenge,salt:challenge.salt,signature:challenge.signature,number};assert.fail('Unsolvable native challenge.');};
for(const kind of kinds)test(kind+': actual protected native Systemcheck HTTP, persistence and body-wait authorization',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'owned-system-check-http-')),namespace='owned_syscheck_http_'+randomUUID().replaceAll('-',''),pg=kind==='postgres'?new URL(process.env.FIRST_SLICE_POSTGRES_URL):null;
 pg?.searchParams.set('options','-c search_path='+namespace);pg?.searchParams.set('application_name',namespace);
 let server,storage,pool,repository,services,base,importReadBarrier,reverseReportRead;
 const environment={FIRST_SLICE_STORE:kind,FIRST_SLICE_SQLITE_FILE:join(dir,'owned.sqlite'),FIRST_SLICE_BOOTSTRAP_DEMO:'false',FIRST_SLICE_OPERATOR_AUTH_REQUIRED:'true',FIRST_SLICE_XML_SCHEMA_PROFILE:'original-19',FIRST_SLICE_PARTICIPANT_TIME_ZONE:'Europe/Berlin',REQUIRE_LOGIN_PASSWORD:'false',
  FIRST_SLICE_PROOF_OF_WORK_SCOPES:'participant,second_code',FIRST_SLICE_PROOF_OF_WORK_SECRET:'owned-native-syscheck-http-proof-secret-2026-11-09',FIRST_SLICE_PROOF_OF_WORK_PREVIOUS_SECRET:'',FIRST_SLICE_PROOF_OF_WORK_MAX_NUMBER:'12',FIRST_SLICE_PROOF_OF_WORK_TTL_MS:'60000',...(pg?{FIRST_SLICE_POSTGRES_URL:pg.toString()}:{})};
 const start=async()=>{const previous=new Map(Object.keys(environment).map(key=>[key,process.env[key]]));try{Object.assign(process.env,environment);server=await createProductionApiServer({decorateRepository: repo => ({
   ...repo,
   async listWorkspaceActivityEventsByWorkspace(...args) {
    const rows=await repo.listWorkspaceActivityEventsByWorkspace(...args);
    if (args[2]?.includes('system_check_report_saved')) {
     await importReadBarrier?.();
     if (reverseReportRead) return rows.toReversed();
    }
    return rows;
   }
  })});}finally{for(const[key,value]of previous)if(value===undefined)delete process.env[key];else process.env[key]=value;}
  await new Promise(done=>server.listen(0,'127.0.0.1',done));base='http://127.0.0.1:'+server.address().port;};
 const close=async()=>{const current=server;server=undefined;if(current)await new Promise((done,reject)=>current.close(error=>error?reject(error):done()));};
 try{
  if(pg){pool=new Pool({connectionString:process.env.FIRST_SLICE_POSTGRES_URL});await pool.query('CREATE SCHEMA "'+namespace+'"');}
  storage=pg?await createPostgresFirstSliceStorage(pg.toString()):createSqliteFirstSliceStorage(environment.FIRST_SLICE_SQLITE_FILE);repository=storage.repository;services=createFirstSliceServices({repository,originalXmlSchemaValidator:validator,xmlSchemaProfile:'original-19'});
  const setup=await setupNativeSystemCheck(services,repository),{scope,ids,workspaceNumber}=setup;
  const adminCredentials={username:'owned-http-syscheck-root',password:'Owned HTTP syscheck root password'};
  const records=async()=>(await repository.listWorkspaceActivityEventsByWorkspace(ids.tenantId,ids.workspaceId)).filter(event=>event.eventType==='system_check_report_saved');
  const http=async(method,path,{token,bearer,body,status=200}={})=>{
   const response=await fetch(base+path,{method,headers:{...(token!==undefined?{AuthToken:token}:{}),...(bearer?{Authorization:'Bearer '+bearer}:{}),...(body!==undefined?{'content-type':'application/json'}:{})},...(body!==undefined?{body:JSON.stringify(body)}:{})});
   const text=await response.text();let value;try{value=JSON.parse(text);}catch{value=text;}assert.equal(response.status,status,method+' '+path+': '+text);if(!path.startsWith('/api/v1/'))assert.equal(response.headers.get('cache-control'),'private, no-store');return{response,text,value};
  };
  const login=async()=>{const challenge=(await http('POST','/session/challenge',{body:{loginType:'login',name:'r98-syscheck',password:'owned-r98-theme-password'}})).value;return(await http('PUT','/session',{body:solve(challenge)})).value;};
  const path='/workspace/'+workspaceNumber+'/sys-check/R99.UNITCHECK',body={keyPhrase:'owned-wrong-key',title:'Must not become actor title',environment:[],network:[],questionnaire:[],unit:[],responses:[]};
  await start();let actor;
  await t.test('public native mode and directory use persisted files and Source empty-body/method semantics',async()=>{
   assert.equal((await http('GET','/sys-check-mode',{token:'owned-irrelevant-token'})).value,false);
   assert.equal((await http('HEAD','/sys-check-mode')).text,'');
   const listing=(await http('GET','/sys-checks')).value;
   assert.deepEqual(listing.map(row=>row.name),['R99.UNITCHECK','R98.CHECK']);
   assert.ok(listing.every(row=>String(row.workspaceId)===workspaceNumber));
   assert.ok(listing.every(row=>Object.keys(row).join(',')==='workspaceId,name,label,description'));
   assert.equal((await http('HEAD','/sys-checks')).text,'');
   for(const route of ['/sys-check-mode','/sys-checks']){const rejected=await http('POST',route,{status:405});assert.equal(rejected.response.headers.get('allow'),'GET');}

  });
  await t.test('native time and Source download cache-buster work over real HTTP',async()=>{
   const time=await fetch(base+'/system/time');assert.equal(time.status,200);assert.equal(time.headers.get('cache-control'),'no-store');const payload=await time.json();assert.ok(Number.isFinite(payload.timestamp));assert.equal(typeof payload.timezone,'string');
   const head=await fetch(base+'/system/time',{method:'HEAD'});assert.equal(head.status,200);assert.equal(await head.text(),'');
   for(const method of ['GET','HEAD']){const download=await fetch(base+'/speed-test/random-package/64&uid=1794240000000',{method});assert.equal(download.status,200);assert.equal((await download.arrayBuffer()).byteLength,method==='HEAD'?0:64);}
   const bad=await fetch(base+'/speed-test/random-package/64&uid=invalid');assert.equal(bad.status,406);
  });

  await t.test('the native client must solve configured first-factor work and receives only Systemcheck claims',async()=>{
   await http('PUT','/session/login',{body:{name:'r98-syscheck',password:'owned-r98-theme-password'},status:400});actor=await login();
   assert.deepEqual(actor.access.sysCheck.slice().sort(),['R98.CHECK','R99.UNITCHECK']);assert.equal(actor.claims.test,undefined);assert.equal(actor.claims.workspaceAdmin,undefined);assert.equal(actor.claims.testGroupMonitor,undefined);
  });
  await t.test('actual HTTP config and Unit/Player bodies match captured production Source',async()=>{
   for(const token of [undefined,'',actor.token]){
    assert.deepEqual((await http('GET',path,{token})).value,sourceReply('config-with-unit').value);
    assert.deepEqual((await http('GET',path+'/unit-and-player',{token})).value,sourceReply('unit-with-player').value);
   }
   const missing=await http('GET','/workspace/'+workspaceNumber+'/sys-check/MISSING',{token:actor.token,status:404});assert.equal(missing.text,sourceReply('config-missing').value);assert.ok(missing.response.headers.get('error-id'));assert.equal(missing.response.headers.get('test-mode'),'NO');
   const wrong=await http('POST',path,{token:actor.token,status:405});assert.equal(wrong.response.headers.get('allow'),'GET');
   for(const suffix of ['','/unit-and-player'])assert.equal((await http('HEAD',path+suffix,{token:actor.token,status:sourceWireReply(suffix?'unit-head':'config-head').status})).text,'');
   await http('GET',path,{token:'owned-invalid-token',status:403});await http('GET',path,{token:setup.monitor.token,status:403});
  });
  await t.test('successful native PUT has empty201, persists the server-owned report and keeps canonical/no-save-key gates',async()=>{
   assert.equal((await http('PUT',path+'/report',{token:actor.token,body,status:201})).text,'');const [event]=await records();assert.equal(event.details.report.title,'r98-syscheck');assert.equal(event.details.report.checkId,'R99.UNITCHECK');
   const before=await records();await http('PUT','/workspace/'+workspaceNumber+'/sys-check/R98.CHECK/report',{token:actor.token,body,status:409});await http('PUT',path+'/report',{token:setup.monitor.token,body,status:403});assert.deepEqual(await records(),before);
   await http('PUT',path+'/report',{body:{...body,keyPhrase:'owned-key',title:'Owned anonymous'},status:201});assert.equal((await records()).length,2);
   const wrong=await http('PUT',path+'/report',{body:{...body,keyPhrase:' OWNED-KEY '},status:403});assert.equal(wrong.text,sourceWireReply('save-key-space-anonymous').rawText);
  });
  await t.test('native Systemcheck report overview and exports use current workspace rights and hide the save key',async()=>{
   await services.adminAuth.bootstrapAdminUser(adminCredentials);
   const admin=(await http('PUT','/session/admin',{body:{name:adminCredentials.username,password:adminCredentials.password}})).value;
   await http('PATCH','/user/'+admin.id+'/workspaces',{token:admin.token,body:{ws:[{id:Number(workspaceNumber),role:'RW'}]}});
   const reports='/workspace/'+workspaceNumber+'/report/sys-check';
   const overview='/workspace/'+workspaceNumber+'/sys-check/reports/overview';
   await http('GET',reports,{status:401});
   await http('GET',overview,{token:actor.token,status:403});
   const exported=(await http('GET',reports+'?dataIds=R99.UNITCHECK',{token:admin.token})).value;
   assert.equal(exported.length,2);
   assert.ok(exported.every(report=>report.keyPhrase===''&&report.fileData.length===3));
   assert.deepEqual(new Set(exported.map(report=>report.title)),new Set(['r98-syscheck','Owned anonymous']));
   assert.equal((await http('GET',reports+'?dataIds=r99.unitcheck',{token:admin.token})).text,'');
   const csv=await fetch(base+reports,{headers:{AuthToken:admin.token,Accept:'text/csv, application/json'}});
   assert.equal(csv.status,200);
   assert.equal(csv.headers.get('content-type'),'text/csv;charset=UTF-8');
   assert.match(await csv.text(),/^"Titel";"SysCheck-Id";"SysCheck";"Responses";"DatumTS";"Datum";"FileName"/);
   const items=(await http('GET',overview,{token:admin.token})).value;
   assert.equal(items.length,1);
   assert.deepEqual({id:items[0].id,count:items[0].count,details:items[0].details},{
    id:'R99.UNITCHECK',count:2,details:{os:{' ':2},browser:{' ':2}}
   });
   const input={...scope,fileName:'report_old.json',report:{
    checkId:'R98.CHECK',title:'Imported legacy report',
    envData:[{id:'browser',label:'Browser',value:'Legacy'}],
    questData:[{id:'legacy',label:'Historical question',value:'A previous answer'}]
   }};
   const imported=await services.workspaceResults.importSystemCheckReport(input);
   assert.equal(imported.report.environment[0].value,'Legacy');
   const [old]=(await http('GET',reports+'?dataIds=R98.CHECK',{token:admin.token})).value;
   assert.equal(old.title,'Imported legacy report');
   assert.equal(old.envData[0].value,'Legacy');
   assert.equal(Object.hasOwn(old,'environment'),false);
   assert.equal(Object.hasOwn(old,'keyPhrase'),false);
   const list={checkIds:['R98.CHECK',...Array.from({length:200},(_,i)=>'STATION.'+'MEDIENRAUM.'.repeat(9)+i)]};
   assert.deepEqual((await http('POST',reports,{token:admin.token,body:list})).value,[old]);
   assert.equal((await http('POST',reports,{token:admin.token,body:{checkIds:['r98.check']}})).text,'');
   await http('POST',reports,{body:list,status:401});
   await http('POST',reports,{token:actor.token,body:list,status:403});
   for(const body of [{},{checkIds:[]},{checkIds:'R98.CHECK'},{checkIds:['R98.CHECK',' ']},
    {checkIds:[false]},{checkIds:['R98.CHECK'],unknown:true}]){
    await http('POST',reports,{token:admin.token,body,status:400});
   }
   await http('POST',reports+'?dataIds=R99.UNITCHECK',{token:admin.token,body:list,status:400});
   const posted=await fetch(base+reports,{method:'POST',headers:{AuthToken:admin.token,Accept:'text/csv','Content-Type':'application/json'},
    body:JSON.stringify(list)});
   assert.equal(posted.status,200);
   const selectedCsv=await fetch(base+reports+'?dataIds=R98.CHECK',{headers:{AuthToken:admin.token,Accept:'text/csv'}});
   assert.equal(selectedCsv.status,200);
   assert.deepEqual(Buffer.from(await posted.arrayBuffer()),Buffer.from(await selectedCsv.arrayBuffer()));
   const variants=(await http('GET',overview,{token:admin.token})).value.find(row=>row.id==='R98.CHECK');
   assert.deepEqual(variants.details.browser,{' ':1});
   const mixed={...input,fileName:'mixed.json',report:{...input.report,keyPhrase:'owned-secret',
    date:'',environment:[{id:'browser',label:'Browser',value:'Modern'}],
    questionnaire:[{id:'current',label:'Historical question',value:'A current answer'}],
    fileData:[{id:'remark',label:'Historical file column',value:'Retained'}]}};
   const revision=await services.workspaceResults.importSystemCheckReport(mixed);
   const repeat=await services.workspaceResults.importSystemCheckReport({...mixed,report:{...mixed.report,keyPhrase:'changed-secret'}});
   assert.equal(repeat.disposition,'already_imported');
   assert.equal(repeat.report.systemCheckReportId,revision.report.systemCheckReportId);
   const revised={...mixed,report:{...mixed.report,envData:[{id:'browser',label:'Browser',value:'Another version'}]}};
   const changed=await services.workspaceResults.importSystemCheckReport(revised);
   assert.equal(changed.disposition,'imported');
   assert.notEqual(changed.report.systemCheckReportId,revision.report.systemCheckReportId);
   const raw=(await http('GET',reports+'?dataIds=R98.CHECK',{token:admin.token})).value;
   const preserved=raw.find(report=>report.envData[0].value==='Another version');
   assert.equal(preserved.date,'');
   assert.equal(preserved.keyPhrase,'');
   assert.equal(preserved.environment[0].value,'Modern');
   assert.equal(preserved.fileData[0].value,'Retained');
   const mixedCsv=await selectedDownload();
   assert.match(mixedCsv,/"A current answer"/);
   assert.match(mixedCsv,/"Historical file column"/);

   const deletion='/workspace/'+workspaceNumber+'/sys-check/reports';
   const saved=await services.workspaceResults.importSystemCheckReport({...input,fileName:'protected..json'});
   await http('DELETE',deletion,{body:{checkIds:['R98.CHECK']},status:401});
   await http('DELETE',deletion,{token:actor.token,body:{checkIds:['R98.CHECK']},status:403});
   await http('DELETE',deletion,{token:admin.token,body:{checkIds:'R98.CHECK'},status:500});
   const noEffect={deleted:[],did_not_exist:[],not_allowed:[],was_used:[],incorrect_path:[],error:[]};
   for(const body of [undefined,{checkIds:null},{checkIds:['r98.check']},{checkIds:[true]}]){
    assert.deepEqual((await http('DELETE',deletion,{token:admin.token,body,status:207})).value,noEffect);
   }
   const selection={token:admin.token,body:{checkIds:['R98.CHECK','R98.CHECK']},status:207};
   const retained={...noEffect,not_allowed:['R98.CHECK']};
   assert.deepEqual((await http('DELETE',deletion,selection)).value,{...retained,deleted:Array(3).fill('R98.CHECK')});
   assert.deepEqual((await http('DELETE',deletion,selection)).value,retained);
   const remaining=(await records()).map(row=>row.details.report);
   assert.deepEqual(remaining.map(report=>report.checkId).sort(),['R98.CHECK','R99.UNITCHECK','R99.UNITCHECK']);
   assert.ok(remaining.some(report=>report.systemCheckReportId===saved.report.systemCheckReportId));
   await http('GET',deletion,{status:404});
   const stored=(await records()).find(event=>event.details.nativeImportDocument);
   const commaId='R98.CHECK,R99.UNITCHECK',eventId=randomUUID(),reportId=randomUUID();
   await repository.saveWorkspaceActivityEvent({...stored,activityEventId:eventId,subjectId:reportId,details:{
    ...stored.details,report:{...stored.details.report,systemCheckReportId:reportId},
    nativeImportDocument:{...stored.details.nativeImportDocument,checkId:commaId,title:'Exact archived comma ID'}
   }});
   const selected=(await http('GET',reports+'?'+new URLSearchParams({checkId:commaId}),{token:admin.token})).value;
   assert.deepEqual(selected.map(row=>row.title),['Exact archived comma ID']);
   await http('GET',reports+'?'+new URLSearchParams({checkId:commaId}),{token:actor.token,status:403});

   async function selectedDownload(){
    const response=await fetch(base+reports+'?dataIds=R98.CHECK',{headers:{AuthToken:admin.token,Accept:'text/csv'}});
    assert.equal(response.status,200);
    return response.text();
   }
  });
  await t.test('F44: native overview and selected exports agree across timestamps, equal times and reversed reads',async()=>{
   const orderedScope={...scope,workspaceKey:'f44-order'};
   const {tenantId,workspaceId}=await services.platform.createWorkspace({...orderedScope,displayName:'F44 order'});
   const number=await repository.getOrCreateOriginalWorkspaceNumber({tenantId,workspaceId});
   const admin=(await http('PUT','/session/admin',{body:{name:adminCredentials.username,password:adminCredentials.password}})).value;
   await http('PATCH','/user/'+admin.id+'/workspaces',{token:admin.token,body:{ws:[
    {id:Number(workspaceNumber),role:'RW'},{id:Number(number),role:'RO'}
   ]}});
   await services.contentIntake.uploadWorkspaceFile({...orderedScope,fileName:'f44-order.xml',mediaType:'application/xml',
    sourceDocument:systemCheckXml('SysCheck','<Metadata><Id>F44.MIXED</Id><Label>Aktueller Check</Label></Metadata><Config savekey="owned-key" skipnetwork="true"><Q id="answer" type="string" prompt="Owned answer"/></Config>')});

   const at='2020-02-17T11:01:31.000Z',modifiedAt='2019-01-01T12:00:00.000Z';
   const entry=(label,value)=>({id:'answer',type:'string',label,value,warning:false});
   // The import reads the workspace compilation before allocating its report and event.
   const ids=['f44-compilation','a-history-report','activity-a-history','z-live-report','activity-B-live'];
   const writer=()=>createFirstSliceServices({repository,originalXmlSchemaValidator:validator,now:()=>at,idGenerator:()=>{
    const id=ids.shift();assert.ok(id,'Unexpected fixture ID allocation');return id;
   }});
   const imported=await writer().workspaceResults.importSystemCheckReport({...orderedScope,fileName:'00-history.json',modifiedAt,
    report:{checkId:'F44.MIXED',checkLabel:'Historischer Check',title:'Importierter Bericht',date:at,
     keyPhrase:'owned-history-key',responses:'',envData:[entry('Historische Spalte','Alt Ω')],
     questionnaire:[entry('Zusatzspalte','Zusatzwert')]}});
   await writer().originalSystemCheck.saveReport({workspaceNumber:number,checkName:'F44.MIXED',
    body:{keyPhrase:'owned-key',title:'Aktueller Bericht',responses:'',questionnaire:[entry('Aktuelle Spalte','Neu; "Ω"')]}});
   const events=await repository.listWorkspaceActivityEventsByWorkspace(tenantId,workspaceId,['system_check_report_saved']);
   const current=events.find(event=>event.activityEventId==='activity-B-live').details.report;
   assert.equal(imported.disposition,'imported');
   assert.equal(imported.report.createdAt,at);assert.equal(current.createdAt,at);
   assert.deepEqual(ids,[]);

   const saved=async(activityEventId,checkId,checkLabel,title,extra={})=>{
    const systemCheckReportId='report-'+activityEventId;
    await repository.saveWorkspaceActivityEvent({tenantId,workspaceId,activityEventId,
     eventType:'system_check_report_saved',actorId:null,subjectType:'system_check_report',subjectId:systemCheckReportId,
     occurredAt:at,summary:'Synthetic order fixture',details:{report:{systemCheckReportId,tenantId,workspaceId,
      sourcePackageId:'f44-fixture',checkId,checkLabel,title,responses:'',environment:[],network:[],questionnaire:[],unit:[],...extra}}});
   };
   await saved('01-archive','F44.ARCHIVE','Zweites Archivlabel','Zweiter Archivbericht',{originalFileName:'00-second.json'});
   await saved('00-archive','F44.ARCHIVE','Erstes Archivlabel','Erster Archivbericht',{originalFileName:'99-first.json'});
   // Later native files sort after earlier ones, even with a smaller event ID.
   await saved('00-later','F44.CONTROL','Neues Label','Folgebericht',{
    createdAt:'2020-02-17T11:01:33.000Z',originalFileName:'later.json',questionnaire:[entry('Folgespalte','Folgewert')]
   });
   await saved('activity-A-control','F44.CONTROL','Kontrolllabel','Kontrollbericht',{
    createdAt:at,originalFileName:'control.json',questionnaire:[entry('Kontrollspalte','Kontrollwert')]
   });

   const prefix='/workspace/'+number,reportPath=prefix+'/report/sys-check';
   const headers=['Titel','SysCheck-Id','SysCheck','Responses','DatumTS','Datum','FileName'];
   const archive={headers:[],reports:[
    ['Erster Archivbericht','F44.ARCHIVE','Erstes Archivlabel','','0','1970-01-01 01:00:00','99-first.json'],
    ['Zweiter Archivbericht','F44.ARCHIVE','Zweites Archivlabel','','0','1970-01-01 01:00:00','00-second.json']
   ]};
   const mixed={headers:['Aktuelle Spalte','Historische Spalte','Zusatzspalte'],reports:[
    ['Aktueller Bericht','F44.MIXED','Aktueller Check','','1581937291','2020-02-17 12:01:31','report_z-live-report.json','Neu; "Ω"'],
    ['Importierter Bericht','F44.MIXED','Historischer Check','','1546344000','2019-01-01 13:00:00','00-history.json',undefined,'Alt Ω','Zusatzwert']
   ]};
   const control={headers:['Kontrollspalte'],reports:[
    ['Kontrollbericht','F44.CONTROL','Kontrolllabel','','1581937291','2020-02-17 12:01:31','control.json','Kontrollwert']
   ]};
   const later={headers:['Folgespalte'],reports:[
    ['Folgebericht','F44.CONTROL','Neues Label','','1581937293','2020-02-17 12:01:33','later.json','Folgewert']
   ]};
   const selections=[['einzeln',[mixed]],['mehrere',[mixed,archive]],['alle',[control,mixed,later,archive]]];
   const orderGroups=(await http('GET',prefix+'/sys-check/reports/overview',{token:admin.token})).value;
   const observations=[];
   try {
    for (const reversed of [false,true]) {
     reverseReportRead=reversed;
     for (const [selection,groups] of reversed?selections.toReversed():selections) {
      const checkIds=[...new Set(groups.map(group=>group.reports[0][1]))];
      if (reversed) checkIds.reverse();
      const query=new URLSearchParams({dataIds:checkIds.join(','),useNewVersion:'false'});
      const url=reportPath+'?'+query;
      const response=await fetch(base+url,{headers:{AuthToken:admin.token,Accept:'text/csv'}});
      assert.equal(response.status,200);
      assert.equal(response.headers.get('content-type'),'text/csv;charset=UTF-8');
      const csv=Buffer.from(await response.arrayBuffer()).toString('utf8');
      const json=(await http('GET',url,{token:admin.token})).value;
      observations.push({selection,groups,checkIds,csv,json,reversed});
     }
    }
    const reversedGroups=(await http('GET',prefix+'/sys-check/reports/overview',{token:admin.token})).value;
    const summarize=rows=>rows.map(({id,label,count})=>[id,label,count]);
    t.diagnostic(JSON.stringify({overview:summarize(orderGroups),reversedOverview:summarize(reversedGroups)}));
    assert.deepEqual(reversedGroups,orderGroups);
   } finally { reverseReportRead=false; }

   assert.deepEqual(orderGroups.map(({id,label,count})=>[id,label,count]),[
    ['F44.CONTROL','Kontrolllabel',2],['F44.MIXED','Aktueller Check',2],['F44.ARCHIVE','Erstes Archivlabel',2]
   ]);
   const csvLine=cells=>cells.map(value=>value===undefined?'':'"'+value.replaceAll('"','""')+'"').join(';');
   for (const {selection,groups,checkIds,csv,json,reversed} of observations) {
    const columns=[...headers,...groups.flatMap(group=>group.headers)];
    const rows=groups.flatMap(group=>group.reports);
    const lines=groups.flatMap(group=>{
     const groupColumns=[...headers,...group.headers];
     return group.reports.map(row=>csvLine(columns.map(column=>row[groupColumns.indexOf(column)])));
    });
    assert.equal(csv,'\uFEFF'+[csvLine(columns),...lines].join('\n'));
    assert.deepEqual(json.map(({title,checkId,checkLabel})=>[title,checkId,checkLabel]),rows.map(row=>row.slice(0,3)));
    assert.deepEqual(json,observations.find(row=>row.selection===selection).json);
    t.diagnostic(JSON.stringify({selection,reversed,checkIds,columns,titles:json.map(row=>row.title),
     csvSha256:createHash('sha256').update(csv).digest('hex')}));
   }
  });
  const workspacePath='/api/v1/tenants/'+scope.tenantKey+'/workspaces/'+scope.workspaceKey;
  const importPath=workspacePath+'/system-check-reports/import';
  const exportPath=workspacePath+'/exports/system-check-reports.json?checkId=R98.CHECK';
  const historicalReport={checkId:'R98.CHECK',title:'Owned historical report',keyPhrase:'owned-old-save-key',
   responses:{answer:'A',revision:1},envData:[{id:'browser',label:'Browser',value:'Legacy'}]};
  const signIn=async (username,password)=>(await http('POST','/api/v1/admin/auth/sign-in',{body:{username,password}})).value.sessionToken;
  const importReport=async (bearer,body,status)=>(await http('POST',importPath,{bearer,body,status})).value;
  const postImport=async (bearer,body)=>{
   const response=await fetch(base+importPath,{method:'POST',headers:{Authorization:'Bearer '+bearer,'content-type':'application/json'},
    body:JSON.stringify(body),signal:AbortSignal.timeout(10000)});
   return {status:response.status,body:await response.json()};
  };

  await t.test('F44: protected historical import is stable after the clock advances and preserves historical dates',async t=>{
   // Anchor the staged clock after existing reports, including those created earlier by this server.
   const previousReportTimes=(await records()).map(event=>Date.parse(event.details.report.createdAt));
   const initialSecond=Math.floor(Math.max(Date.now(), ...previousReportTimes.filter(Number.isFinite))/1000)+1;
   const initialTime=new Date(initialSecond*1000).toISOString();
   const laterTime=new Date(initialSecond*1000+1200).toISOString();
   const initialSourceDate=new Intl.DateTimeFormat('sv-SE',{
    timeZone:'Europe/Berlin',dateStyle:'short',timeStyle:'medium'
   }).format(new Date(initialTime));
   t.mock.timers.enable({apis:['Date'],now:new Date(initialTime)});
   await close();
   await start();
   const admin=await signIn(adminCredentials.username,adminCredentials.password);
   const scopedOperator=async (username,accessMode)=>{
    const password='Owned initial import password!9',replacement='Owned changed import password!9';
    await http('POST','/api/v1/admin/users',{bearer:admin,body:{username,password,roleAssignments:[
     {...scope,role:'workspace_admin',accessMode}
    ]},status:201});
    const initial=await signIn(username,password);
    await http('POST','/api/v1/admin/auth/password',{bearer:initial,body:{password:replacement}});
    return signIn(username,replacement);
   };
   const writer=await scopedOperator('owned-import-writer','read_write');
   const reader=await scopedOperator('owned-import-reader','read_only');
   const check=(await fetch(base+'/diagnostics/config',{headers:{Authorization:'Bearer '+admin}}));
   assert.equal(check.status,200);
   const {profile,validatedByXsd}=(await check.json()).runtimeConfig.xmlSchema;
   assert.equal(profile,'original-19');
   assert.equal(validatedByXsd,true);

   const withoutDate={fileName:'f44-no-date.json',report:historicalReport};
   const blankDate={fileName:'f44-blank-date.json',report:{...historicalReport,date:''}};
   const withoutKey={...historicalReport};
   delete withoutKey.keyPhrase;
   for(const [credential,status,error] of [[undefined,401,'admin_session_missing'],[reader,403,'admin_write_role_required']]){
    assert.equal((await importReport(credential,withoutDate,status)).error,error);
   }
   const legacyRows=await records();
   assert.equal(legacyRows.some(event=>event.details.report.originalFileName===withoutDate.fileName),false);

   const withFileDate={...blankDate,fileName:'f44-file-date.json',modifiedAt:'2024-02-03T10:00:00.000Z'};
   const withReportDate={...withFileDate,fileName:'f44-report-date.json',report:{...historicalReport,date:'2024-02-01 12:00:00'}};
   const inputs=[withoutDate,blankDate,withFileDate,withReportDate];
   const first=[];
   for(const input of inputs) first.push((await importReport(writer,input,201)).report);
   const assertClockSecond=(report,time)=>{
    assert.equal(Math.floor(Date.parse(report.createdAt)/1000),Math.floor(Date.parse(time)/1000));
   };
   for (const report of first.slice(0,2)){
    assertClockSecond(report,initialTime);
    assert.equal(report.createdAt,report.fileModifiedAt);
   }
   assert.deepEqual(first.slice(2).map(report=>report.createdAt),[withFileDate.modifiedAt,'2024-02-01T11:00:00.000Z']);
   assert.deepEqual(first.map(report=>report.sourceDate),[initialSourceDate,initialSourceDate,'2024-02-03 11:00:00',withReportDate.report.date]);

   // The historical writer used the display date as the digest input. Keep
   // fixtures for both generations of archived rows, with and without the wire document.
   const archived=[];
   for (const [index,fileName,keepWire] of [[0,'f44-archived-wire.json',true],[1,'f44-archived-pre-wire.json',false],[2,'f44-archived-file-date.json',true],[3,'f44-archived-report-date.json',false]]) {
    const event=structuredClone((await records()).find(row=>row.subjectId===first[index].systemCheckReportId));
    const stored=event.details.report;
    event.activityEventId=randomUUID();
    event.subjectId=stored.systemCheckReportId=randomUUID();
    stored.originalFileName=fileName;
    event.details={report:stored,importFormat:'original_testcenter_json',importedAt:event.details.importedAt,
     ...(keepWire?{nativeImportDocument:event.details.nativeImportDocument}:{})};
    const {sourceDate,checkId,checkLabel,title,responses,environment,network,questionnaire,unit}=first[index];
    stored.sourceDigest=createHash('sha256').update(JSON.stringify({date:sourceDate,checkId,checkLabel,title,responses,environment,network,questionnaire,unit})).digest('hex');
    await repository.saveWorkspaceActivityEvent(event);
    archived.push({input:{...inputs[index],fileName},stored});
   }

   t.mock.timers.setTime(Date.parse(laterTime));
   await close();
   await start();
   const beforeRetry=await records();
   const replays=[];
   for(const [index,input] of inputs.entries()){
    replays.push(await postImport(writer,{...input,report:{...input.report,keyPhrase:'owned-rotated-save-key'},
     ...(index===3?{modifiedAt:'2025-02-04T10:00:00.000Z'}:{})}));
   }
   t.diagnostic(JSON.stringify(inputs.map(({fileName},index)=>({fileName,status:replays[index].status,
    sameId:replays[index].body.report?.systemCheckReportId===first[index].systemCheckReportId}))));
   assert.deepEqual(replays.map(({status})=>status),[200,200,200,200]);
   for (const [index,{body}] of replays.entries()){
    assert.equal(body.disposition,'already_imported');
    assert.deepEqual(body.report,first[index]);
   }
   assert.deepEqual((await importReport(writer,{...withFileDate,modifiedAt:'2024-02-03T11:00:00+01:00'},200)).report,first[2]);
   const noKeyResult=await importReport(writer,{...withoutDate,report:withoutKey},200);
   assert.deepEqual(noKeyResult.report,first[0]);
   for (const {input,stored} of archived) assert.deepEqual((await importReport(writer,input,200)).report,stored);
   assert.deepEqual(await records(),beforeRetry);

   const revisions=[
    {...withoutDate,report:{...historicalReport,responses:{answer:'B',revision:2}}},
    {...withFileDate,modifiedAt:'2024-02-03T10:00:00.001Z'},
    {...withReportDate,report:{...withReportDate.report,date:'2024-02-02 12:00:00'}}
   ];
   const newReports=[];
   for (const [index,input] of revisions.entries()){
    const result=await importReport(writer,input,201);
    assert.equal(result.disposition,'imported');
    assert.notEqual(result.report.systemCheckReportId,first[[0,2,3][index]].systemCheckReportId);
    newReports.push(result.report);
   }
   const persisted=await records();
   assert.equal(persisted.length,beforeRetry.length+3);
   assert.doesNotMatch(JSON.stringify(persisted),/owned-(old|rotated)-save-key/);
   const listed=(await http('GET',workspacePath+'/system-check-reports?checkId=R98.CHECK',{bearer:reader})).value.items;
   assert.equal(listed[0].systemCheckReportId,newReports[0].systemCheckReportId);
   assertClockSecond(listed[0],laterTime);
   assert.ok(listed.every((report,index)=>index===0||listed[index-1].createdAt>=report.createdAt));
   const exported=await http('GET',exportPath,{bearer:reader});
   assert.doesNotMatch(exported.text,/owned-(old|rotated)-save-key/);
   const initialRow=exported.value.find(row=>row.responses?.answer==='A'&&row.fileData.some(field=>field.id==='filename'&&field.value===withoutDate.fileName));
   assert.equal(initialRow.date,initialSourceDate);
   assert.equal(initialRow.fileData.find(field=>field.id==='datestr').value,initialSourceDate);
  });

  await t.test('F44: parallel identical HTTP imports append one event with and without a file timestamp',async t=>{
   const writer=await signIn(adminCredentials.username,adminCredentials.password);
   const observed=[];
   for (const [fileName,modifiedAt] of [['f44-parallel-no-date.json',undefined],['f44-parallel-file-date.json','2024-02-03T10:00:00.000Z']]){
    const request={fileName,modifiedAt,report:historicalReport};
    const bothRead=Promise.withResolvers();
    let readers=0;
    importReadBarrier=()=>{
     // Force a stale snapshot in both requests if lookup is moved back outside the write boundary.
     if (++readers===2) bothRead.resolve();
     return raceWithSmokeDeadline(bothRead.promise,5000,()=>{throw Error('Both import lookups did not reach the read barrier.');});
    };
    try{
     const results=await Promise.all([postImport(writer,request),postImport(writer,request)]);
     const ids=results.map(result=>result.body.report?.systemCheckReportId);
     const saved=(await records()).filter(event=>event.details.report.originalFileName===fileName);
     observed.push({fileName,statuses:results.map(result=>result.status).sort(),sameId:ids[0]===ids[1],saved:saved.length});
     if (saved.length===1) assert.ok(ids.every(id=>id===saved[0].subjectId));
    }finally{
     importReadBarrier=undefined;
    }
   }
   t.diagnostic(JSON.stringify(observed));
   assert.deepEqual(observed.map(({statuses,sameId,saved})=>({statuses,sameId,saved})),
    Array(2).fill({statuses:[200,201],sameId:true,saved:1}));
  });
  await t.test('server restart retains the native credential and report evidence',async()=>{
   const before=await records();await close();await start();assert.deepEqual((await http('GET','/session',{token:actor.token})).value.claims,actor.claims);assert.deepEqual(await records(),before);
   assert.deepEqual((await http('GET',path+'/unit-and-player',{token:actor.token})).value,sourceReply('unit-with-player').value);
  });
  const delayed=async(action,expectedStatus,options={})=>{
   const token=Object.hasOwn(options,'token')?options.token:actor.token;
   const before=await records(),wire=JSON.stringify(options.body??body),reply=Promise.withResolvers(),started=Promise.withResolvers(),bodyReader=Promise.withResolvers();
   const observe=incoming=>{
    if(incoming.url!==path+'/report'||incoming.method!=='PUT')return;
    // The async body iterator attaches this listener only after the real
    // Systemcheck preflight has completed. Observing it does not consume data.
    const onNewListener=event=>{if(event==='readable'){incoming.off('newListener',onNewListener);queueMicrotask(()=>bodyReader.resolve(incoming));}};
    incoming.on('newListener',onNewListener);
   };
   server.on('request',observe);
   const request=httpRequest(base+path+'/report',{method:'PUT',headers:{...(token!==undefined?{AuthToken:token}:{}),'content-type':'application/json','content-length':Buffer.byteLength(wire),Expect:'100-continue'}},response=>{let text='';response.setEncoding('utf8');response.on('data',chunk=>text+=chunk);response.on('end',()=>reply.resolve({status:response.statusCode,text}));});
   request.on('error',reply.reject);request.on('continue',()=>{request.write(wire.slice(0,-1));started.resolve();});request.flushHeaders();
   try{
    await raceWithSmokeDeadline(Promise.race([started.promise,reply.promise.then(value=>{throw Error('Reply before body wait: '+JSON.stringify(value));})]),5000,()=>{throw Error('Native report body wait did not start.');});
    const incoming=await raceWithSmokeDeadline(Promise.race([bodyReader.promise,reply.promise.then(value=>{throw Error('Reply before post-auth body reader: '+JSON.stringify(value));})]),5000,()=>{throw Error('Post-auth body reader did not start.');});
    assert.equal(incoming.complete,false);assert.equal(incoming.readableEnded,false);assert.equal(incoming.destroyed,false);
    // The actual post-auth body reader now waits for the final byte while an
    // independently committed mutation changes the authority used at save time.
    await action();request.end(wire.slice(-1));const value=await raceWithSmokeDeadline(reply.promise,5000,()=>{throw Error('Native report did not finish after the final body byte.');});
    assert.equal(value.status,expectedStatus,value.text);assert.deepEqual(await records(),before);
   }finally{server.off('request',observe);request.destroy();}
  };
  await t.test('real partially sent HTTP report is rejected after native logout',async()=>{
   await delayed(()=>services.originalSession.logout({token:actor.token}),403);actor=await login();
  });
  await t.test('real partially sent HTTP report is rejected after native role replacement',async()=>{
   await delayed(()=>services.workspaceAdminRead.importParticipantRoster({...scope,rosterText:systemCheckRoster('monitor-group')}),403);
   await services.workspaceAdminRead.importParticipantRoster({...scope,rosterText:systemCheckRoster()});actor=await login();
  });
  await t.test('real partially sent HTTP report is rejected after person expiry',async()=>{
   const person=(await services.originalAuthentication.read({token:actor.token})).participantSession;
   await delayed(()=>repository.updateParticipantSessionValidity({...person,validUntil:new Date(Date.now()-1000).toISOString()}),410);
   await repository.updateParticipantSessionValidity({...person,validUntil:null});
  });
  await t.test('enabling dedicated login during a real anonymous body wait blocks the otherwise valid key',async()=>{
   const {adminUser}=await services.adminAuth.signIn(adminCredentials);
   await delayed(()=>repository.saveAdminRoleAssignment({roleAssignmentId:randomUUID(),adminUserId:adminUser.adminUserId,role:'system_check',accessMode:'read_write',tenantId:ids.tenantId,workspaceId:ids.workspaceId,groupKey:null,createdAt:new Date().toISOString()}),401,{token:undefined,body:{...body,keyPhrase:'OWNED-KEY'}});
   await http('PUT',path+'/report',{token:actor.token,body,status:201});
  });
  await t.test('physical Systemcheck mode is visible over HTTP and survives server restart',async()=>{
   await services.contentIntake.uploadWorkspaceFile({...scope,fileName:'owned-mode.xml',mediaType:'application/xml',sourceDocument:systemCheckXml('Testtakers','<Metadata/><Group id="OWNED.HTTP.MODE" label="Owned"><Login name="owned-http-mode" pw="owned-password" mode="sys-check-login"/></Group>')});
   assert.equal((await http('GET','/sys-check-mode')).value,true);
   await close();await start();assert.equal((await http('GET','/sys-check-mode')).value,true);
  });
  await t.test('the native password policy exempts only the imported passwordless Systemcheck',async()=>{
   const passwordlessCheck='r98-passwordless-check', passwordlessMonitor='r98-passwordless-monitor';
   const protectedCheck='r98-password-policy-check', configuredPassword='owned-native-password';
   const rosterText=systemCheckXml('Testtakers','<Metadata/><Group id="R98.POLICY" label="Owned password policy">'+
    `<Login name="${passwordlessCheck}" mode="sys-check-login"/>`+
    `<Login name="${passwordlessMonitor}" mode="monitor-group"/>`+
    `<Login name="${protectedCheck}" mode="sys-check-login" pw="${configuredPassword}"/></Group>`);
   await setup.upload('password-policy.xml',rosterText);
   const prove=async(name,password,status)=>{
    const challenge=(await http('POST','/session/challenge',{body:{loginType:'login',name,password}})).value;
    return(await http('PUT','/session',{body:solve(challenge),status})).value;
   };
   assert.ok((await prove(passwordlessMonitor,'',200)).claims.testGroupMonitor);
   assert.ok((await prove(passwordlessCheck,'',200)).claims.sysCheck);
   await close();
   environment.REQUIRE_LOGIN_PASSWORD='true';
   await start();

   const checked=await prove(passwordlessCheck,'',200);
   const probe=(await http('PUT','/session/login',{body:{name:passwordlessCheck,password:''}})).value;
   assert.deepEqual(probe.claims,checked.claims);
   assert.deepEqual(Object.keys(checked.claims),['sysCheck']);
   assert.deepEqual(checked.access.sysCheck.slice().sort(),['R98.CHECK','R99.UNITCHECK']);
   assert.deepEqual((await http('GET','/session',{token:checked.token})).value.claims,checked.claims);
   assert.deepEqual((await http('GET',path,{token:checked.token})).value,sourceReply('config-with-unit').value);

   await prove(passwordlessCheck,'wrong-synthetic-password',400);
   await prove(passwordlessMonitor,'',400);
   await prove(protectedCheck,'',400);
   await prove(protectedCheck,'wrong-synthetic-password',400);
   assert.deepEqual((await prove(protectedCheck,configuredPassword,200)).access.sysCheck,checked.access.sysCheck);
  });
 }finally{await close();await storage?.shutdown();if(pool){await pool.query('DROP SCHEMA "'+namespace+'" CASCADE');await pool.end();}await rm(dir,{recursive:true,force:true});}
});
