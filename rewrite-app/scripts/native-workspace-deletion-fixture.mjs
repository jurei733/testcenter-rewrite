import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createFirstSliceServices} from '@testcenter-rewrite-app/application';

const schemas={Unit:'unit-xml/17.6',Booklet:'testcenter-booklet-xml/18.0',Testtakers:'testcenter-testtaker-xml/18.0'};
const xml=(kind,body)=>`<${kind} xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:noNamespaceSchemaLocation="https://w3id.org/iqb/spec/${schemas[kind]}">${body}</${kind}>`;
export async function populateWorkspace(f,w,label,validator){
 const services=createFirstSliceServices({repository:f.repository,now:f.now,originalXmlSchemaValidator:validator,xmlSchemaProfile:'original-19'}),scope={tenantKey:f.tenant.tenantKey,workspaceKey:w.workspaceKey};
 const upload=(fileName,sourceDocument,mediaType='application/xml')=>services.contentIntake.uploadWorkspaceFile({...scope,fileName,sourceDocument,mediaType});
 await upload('owned-ws-delete-player-1.0.html','<html><script type="application/ld+json">'+JSON.stringify({id:'owned-ws-delete-player',version:'1.0.0',specVersion:'6.0',metadataVersion:'2.0',type:'player',name:[{lang:'de',value:'Owned deletion Player'}],description:[{lang:'de',value:'Owned fixture'}]})+'</script><main>Owned Player</main></html>','text/html');
 const unit='OWNED.WS.DELETE.UNIT',booklet='OWNED.WS.DELETE.'+label.toUpperCase(),group='OWNED.DELETE.'+label.toUpperCase(),name='owned-delete-'+label+'-'+f.kind;
 await upload('unit.xml',xml('Unit','<Metadata><Id>'+unit+'</Id><Label>Owned deletion Unit</Label></Metadata><Definition player="owned-ws-delete-player@1.0.0">Owned '+label+' definition</Definition>'));
 await upload('booklet.xml',xml('Booklet','<Metadata><Id>'+booklet+'</Id><Label>Owned '+label+' Booklet Ω</Label></Metadata><Units><Unit id="'+unit+'" label="Owned deletion Unit"/></Units>'));
 await services.workspaceAdminRead.importParticipantRoster({...scope,rosterText:xml('Testtakers','<Metadata/><Group id="'+group+'" label="Owned '+label+' group Ω"><Login name="'+name+'" mode="run-trial"><Booklet>'+booklet+'</Booklet></Login><Login name="'+name+'-m" mode="monitor-group"/></Group>')});
 const person=await services.originalSession.login({name,password:''}),monitor=await services.originalSession.login({name:name+'-m',password:''}),testNumber=await services.originalTest.create({token:person.token,bookletName:booklet});
 await services.originalTest.read({token:person.token,testNumber});
 await services.originalTest.patchState({token:person.token,testNumber,patch:[{key:'OWNED.STORED',content:'Owned '+label+' state Ω',timeStamp:1793796000010}]});
 const request={token:person.token,testNumber,unitName:unit};
 await services.originalUnit.patchState({...request,body:{originalUnitId:'OWNED.ORIGINAL.'+label,newState:[{key:'PRESENTATION_PROGRESS',content:'some',timeStamp:1793796000011}]}});
 await services.originalUnit.putResponse({...request,body:{timeStamp:1793796000012,dataParts:{owned:JSON.stringify({answer:'Owned '+label+' answer Ω'})},responseType:'owned'}});
 await services.originalUnit.putLog({...request,body:{logEntries:[{key:'OWNED_UNIT',content:'Owned '+label+' unit log',timeStamp:1793796000013}]}});
 await services.originalTest.putLog({token:person.token,testNumber,body:[{key:'OWNED_TEST',content:'Owned '+label+' test log',timeStamp:1793796000014}]});
 for(const unitName of [unit,null])await services.originalReview.create({token:person.token,testNumber,unitName,body:{priority:2,categories:'tech design',entry:'Owned '+label+' review Ω\n  line two',reviewer:'Reviewer Ä',userAgent:'Owned deletion probe',originalUnitId:'OWNED.ORIGINAL.'+label,page:3,pagelabel:'Teilaufgabe β'}});
 await services.originalCommand.send({token:monitor.token,body:{keyword:'pause',arguments:[],timestamp:1793796000,testIds:[Number(testNumber)]}});
 await services.originalCommand.pending({token:person.token,testNumber});await services.originalMonitor.sessions({token:monitor.token,groupKey:group});
 const native=await f.repository.findOriginalTestNumber({tenantId:w.tenantId,workspaceId:w.workspaceId,participantSessionId:(await services.originalAuthentication.read({token:person.token})).participantSession.participantSessionId,testNumber});
 const parent=await f.repository.getParticipantSessionById(native.participantSessionId),run=await f.repository.getTestRunById(native.testRunId);
 await f.repository.saveParticipantSession({...parent,status:'launched'});await f.repository.saveTestRun({...run,status:'running',controllerEntry:undefined});
 assert.equal((await f.repository.updateParticipantPresence({testRunId:native.testRunId,participantSessionId:native.participantSessionId,action:'open',connectionId:randomUUID(),timestamp:f.clock.value})).accepted,true);
 await f.repository.recordParticipantLoginFailure({tenantId:w.tenantId,workspaceId:w.workspaceId,loginKey:name,attemptedAt:f.now(),expiresAt:new Date(f.clock.value+60000).toISOString()});
 return{...scope,tenantId:w.tenantId,workspaceId:w.workspaceId,person,monitor,testNumber,testRunId:native.testRunId,participantSessionId:native.participantSessionId,contentReleaseId:native.contentReleaseId,group,services,loginKey:name};
}
