import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';

const booklet='OWNED.ATTACH.BOOK',unit='OWNED.ATTACH.UNIT',code='own-code';
export const scopePath=target=>`/api/v1/tenants/${target.tenant}/workspaces/${target.workspace}`;
export const pathFor=(item,operation)=>'/attachment/'+encodeURIComponent(item.attachmentId)+'/'+operation;
export const listPath=target=>'/attachments/list?'+new URLSearchParams({group:target.group});
const xml=(kind,schema,body)=>`<${kind} xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:noNamespaceSchemaLocation="https://w3id.org/iqb/spec/${schema}">${body}</${kind}>`;

export function matchRow(items,variableId){
 const row=items.find(item=>item.variableId===variableId);
 assert.ok(row,`Expected owned attachment ${variableId}.`);
 return row;
}

export async function seedAttachmentWorkspace(scopes,{request,json,native,rows,password,canManage}){
 const scope=scopes[0];
 await request(`/api/v1/tenants/${scope.tenant}/workspaces`,{method:'POST',status:201,body:{workspaceKey:scope.workspace,displayName:scope.label}});
 const player={$schema:'https://raw.githubusercontent.com/verona-interfaces/metadata/master/verona-module-metadata.json',id:'owned-attach-player',
  version:'1.0.0',specVersion:'6.0',metadataVersion:'2.0',type:'player',name:[{lang:'de',value:'Eigener Player'}]};
 const variables=['<Variable id="own-photo" type="attachment" format="capture-image"/>','<Variable id="second-photo" type="attachment" format="capture-image"/>',
  '<Variable id="source-audio" type="attachment" format="audio"/>'].join('');
 const unitXml=xml('Unit','unit-xml/17.6',`<Metadata><Id>${unit}</Id><Label>Eigene Aufgabe Ω</Label></Metadata><Definition player="owned-attach-player@1.0.0">Eigene Definition</Definition><BaseVariables>${variables}</BaseVariables>`);
 const bookXml=xml('Booklet','testcenter-booklet-xml/18.0',`<Metadata><Id>${booklet}</Id><Label>Eigener Test Ω</Label></Metadata><Units><Unit id="${unit}" alias="first" label="Eigene Aufgabe Ω"/></Units>`);
 const people=target=>[target.person,...(target.peers??[])];
 const participant=name=>`<Login name="${name}" pw="${password}" mode="run-hot-return"><Booklet codes="${code}">${booklet}</Booklet></Login>`;
 const roster=xml('Testtakers','testcenter-testtaker-xml/18.0','<Metadata/>'+scopes.map(target=>
  `<Group id="${target.group}" label="${target.label}">${people(target).map(participant).join('')}<Login name="${target.login}" pw="${password}" mode="monitor-group"/></Group>`).join(''));
 for(const [fileName,sourceDocument,mediaType] of [['owned-attach-player-1.0.html','<!doctype html><script type="application/ld+json">'+JSON.stringify(player)+'</script><main>Eigener Player</main>','text/html'],
  ['unit.xml',unitXml,'application/xml'],['booklet.xml',bookXml,'application/xml'],['roster.xml',roster,'application/xml']]){
  const uploaded=await json(scopePath(scope)+'/files',{method:'POST',status:201,body:{fileName,sourceDocument,mediaType}});
  assert.equal(uploaded.sourcePackage.status,'accepted',JSON.stringify(uploaded.importJob?.diagnostics));
 }
 async function startTest(name){
  const login=await json('/session/login',{native:true,token:null,method:'PUT',body:{name,password}});
  const person=await json('/session/person',{native:true,token:login.token,method:'PUT',body:{code}});
  const testNumber=await (await native('/test',person.token,{method:'PUT',status:201,body:{bookletName:booklet}})).text();
  assert.match(testNumber,/^[1-9][0-9]*$/u);
  await native('/test/'+testNumber,person.token);
  await native(`/test/${testNumber}/unit/first/state`,person.token,{method:'PATCH',body:{originalUnitId:unit,newState:[]}});
  await native(`/test/${testNumber}/unit/first/response`,person.token,{method:'PUT',status:201,body:{originalUnitId:unit,timeStamp:10,dataParts:{owned:'Antwort Ω'},responseType:'owned'}});
  return {testNumber,personToken:person.token};
 }
 for(const target of scopes){
  const participants=[];
  for(const name of people(target)){
   participants.push({...await startTest(name),personLabel:`${target.label}/${name}/${code}`});
  }
  const monitor=await json('/session/login',{native:true,token:null,method:'PUT',body:{name:target.login,password}});
  assert.deepEqual(monitor.claims.attachmentManager?.map(claim=>claim.id)??[],canManage(target)?[target.group]:[]);
  Object.assign(target,participants[0],{token:monitor.token});
  const items=await rows(target);
  assert.equal(items.length,participants.length*3);
  for(const {testNumber,personLabel} of participants){
   const own=items.filter(item=>item.personLabel===personLabel);
   assert.equal(own.length,3);
   assert.ok(own.every(item=>item.attachmentId.startsWith(testNumber+':')&&item.dataType==='missing'));
  }
  const primary=items.filter(item=>item.personLabel===target.personLabel);
  target.photo=matchRow(primary,'own-photo');
  target.audio=matchRow(primary,'source-audio');
  assert.equal(target.photo.attachmentType,'capture-image');assert.equal(target.audio.attachmentType,'audio');
 }
}

export function onWire(view,method,path){
 const pending=view.waitForResponse(reply=>reply.request().method()===method&&new URL(reply.url()).pathname===path);
 void pending.catch(()=>{});return pending;
}

export async function signInAttachmentActor(view,target,password,canManage){
 await view.getByRole('textbox',{name:'Anmeldename',exact:true}).fill(target.login);
 const button=view.locator('[data-cy="login-user"]');await button.click();
 await view.getByLabel('Kennwort',{exact:true}).fill(password);
 const pending=onWire(view,'PUT','/session/login');await button.click();
 const reply=await pending;assert.equal(reply.status(),200);
 const identity=await reply.json();assert.equal(identity.loginName,target.login);
 assert.deepEqual(identity.claims.attachmentManager?.map(claim=>claim.id)??[],canManage(target)?[target.group]:[]);
 await view.waitForURL(url=>url.pathname==='/app/native-start'||url.pathname==='/app/native-start/starter');
 return identity.token;
}

export function storedAttachmentFile(databaseFile,id){
 const connection=new DatabaseSync(databaseFile,{readOnly:true});
 try{
  connection.exec('PRAGMA busy_timeout=1000');
  return connection.prepare('SELECT media_type,data_base64 FROM attachment_files WHERE attachment_file_id=?').get(id);
 }finally{connection.close();}
}
