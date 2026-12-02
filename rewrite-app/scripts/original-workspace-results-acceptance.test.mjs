import assert from 'node:assert/strict';
import test from 'node:test';
import {assertWorkspaceResultsMatrix,assertWorkspaceResultsScene,verifyWorkspaceResultsMeasurements} from './original-workspace-results-acceptance.mjs';

const box = (left,top,right,bottom) => ({left,top,right,bottom,width:right-left,height:bottom-top});
const firstHash='1'.repeat(64),secondHash='2'.repeat(64);
function proof(width,differingPixels=0) {
 return {width,height:844,differingPixels,sourcePixelSha256:firstHash,rewritePixelSha256:differingPixels?secondHash:firstHash,
  bounds:differingPixels?box(2,2,3,3):null};
}
function responsive() {
 const ids=['download-responses','download-logs','download-comments-newFormat','download-comments','delete-files'];
 function geometry(mobile) {
  const top=mobile?180:100;
  return {
   viewport:{width:390,height:844,dpr:1},scroll:[0,0],heading:[{text:'Verwaltung "Eigene Ergebnisse Ω" (RO)'}],
   rows:[
    {text:'Login-GruppeTesthefte gestartetAufgaben minAufgaben maxAufgaben MittelwertLetzte Testzeit',x:30,y:top,height:56,width:mobile?680:330},
    {text:'Ergebnisgruppe A 2 1 1 1.0 02.12.2026 04:08',x:30,y:top+56,height:52,width:mobile?680:330},
    {text:'Ergebnisgruppe B 1 1 1 1.0 02.12.2026 04:08',x:30,y:top+108,height:52,width:mobile?680:330},
   ],
   checks:[
    {checked:false,indeterminate:true,disabled:false},
    {checked:true,indeterminate:false,disabled:false},
    {checked:false,indeterminate:false,disabled:false},
   ],
   buttons:['Antworten','Logs','Kommentare (neues Format)','Kommentare','Löschen'].map((text,index)=>({text,disabled:index===4})),
   resultsLayout:{
    table:box(30,top,360,top+160),toolbar:box(30,mobile?90:56,360,top),panelClip:box(25,56,365,844),
    actions:ids.map((action,index)=>{
     const x=mobile?32+(index%3)*70:32+index*102;
     const y=mobile?92+Math.floor(index/3)*44:58;
     return {action,box:box(x,y,x+64,y+40),content:[box(x+2,y+2,x+10,y+10)],shadow:'none'};
    }),
   },
  };
 }
 return {
  key:'Primar-390-RO-results-selected',comparison:proof(390,20),sourceSelfControl:proof(390),
  sourceGeometry:geometry(false),rewriteGeometry:geometry(true),
  mobileResultsDiagnostic:{qualified:true,knownTitleImprovement:true,offset:8,
   outsideWidgets:{comparedPixels:250000,differingPixels:0,bounds:null}},
 };
}

test('all 48 case identities are required even if a duplicate keeps their count',()=>{
 const rows=[];
 for(const theme of ['Primar','Sekundar','Erwachsene']) for(const width of [1280,390]) for(const role of ['RW','RO']) {
  for(const view of ['results','tests']) for(const selection of ['selected','empty-selection']) {
   rows.push({key:[theme,width,role,view,selection].join('-')});
  }
 }
 assertWorkspaceResultsMatrix(rows);
 assert.throws(()=>assertWorkspaceResultsMatrix([...rows.slice(0,-1),rows[0]]),/48 owned scenes/);
});

test('a responsive Results declaration cannot excuse any desktop pixel difference',()=>{
 for(const [key,width] of [['Primar-1280-RW-results-selected',1280],['Primar-1280-RW-tests-selected',1280]]) {
  assert.throws(()=>assertWorkspaceResultsScene({key,comparison:proof(width,1),sourceSelfControl:proof(width),
   mobileResultsDiagnostic:responsive().mobileResultsDiagnostic}),/whole viewport/);
 }
});

function narrowTestsHeader() {
 const geometry=y=>({
  viewport:{width:390,height:844,dpr:1},scroll:[0,0],heading:[{text:'Verwaltung "Eigene Ergebnisse Ω" (RO)'}],
  rows:[{text:'Testheft',y}],panels:[{text:'Gruppe A',y:y-56}],buttons:[{text:'Löschen',disabled:true,y:y+96}],
  checks:[{checked:true,indeterminate:false,disabled:false}],
 });
 return {key:'Primar-390-RO-tests-selected',comparison:proof(390,20),sourceSelfControl:proof(390),
  sourceGeometry:geometry(174),rewriteGeometry:geometry(182),
  mobileTestsHeaderDiagnostic:{qualified:true,knownTitleImprovement:true,offset:8,sourceWidgets:[],rewriteWidgets:[],
   outsideWidgets:{comparedPixels:307320,differingPixels:0,bounds:null}},
 };
}

test('narrow Tests accepts a readable title with exact translated geometry and body paint only',()=>{
 const receipt = narrowTestsHeader();
 assert.equal(assertWorkspaceResultsScene(receipt),'mobile-tests-header');
 const actual = structuredClone(receipt);
 assert.equal(verifyWorkspaceResultsMeasurements(receipt,actual),'mobile-tests-header');
 actual.mobileTestsHeaderDiagnostic.outsideWidgets.differingPixels=1;
 assert.throws(()=>verifyWorkspaceResultsMeasurements(receipt,actual),/actual narrow Tests title comparison/);
 for(const tamper of [
  row=>{row.mobileResultsDiagnostic=responsive().mobileResultsDiagnostic;},
  row=>{row.mobileTestsHeaderDiagnostic.sourceWidgets=[box(0,200,390,800)];},
  row=>{row.mobileTestsHeaderDiagnostic.outsideWidgets.differingPixels=1;},
  row=>{row.rewriteGeometry.rows[0].y++;},
  row=>{row.rewriteGeometry.buttons[0].disabled=false;},
 ]) {
  const row=narrowTestsHeader();
  tamper(row);
  assert.throws(()=>assertWorkspaceResultsScene(row));
 }
});

test('mobile Results cannot qualify with changed text, selection, authorization or clipped controls',()=>{
 assert.equal(assertWorkspaceResultsScene(responsive()),'responsive-results');
 for(const tamper of [
  row=>{row.rewriteGeometry.rows[2].text=row.rewriteGeometry.rows[1].text;},
  row=>{row.rewriteGeometry.checks[1].checked=false;},
  row=>{row.rewriteGeometry.buttons[4].disabled=false;},
  row=>{row.rewriteGeometry.resultsLayout.actions[0].box.right=370;},
  row=>{row.mobileResultsDiagnostic=undefined;},
 ]) {
  const row=responsive();
  tamper(row);
  assert.throws(()=>assertWorkspaceResultsScene(row));
 }
});

test('recorded zero differences cannot replace the independent raw, repeat or bounded pixel comparisons',()=>{
 const row=responsive();
 const actual=structuredClone(row);
 assert.equal(verifyWorkspaceResultsMeasurements(row,actual),'responsive-results');
 for(const [patch,label] of [
  [{sourceSelfControl:proof(390,1)},'actual Source repetition'],
  [{comparison:proof(390,21)},'actual raw viewport comparison'],
  [{mobileResultsDiagnostic:{...row.mobileResultsDiagnostic,outsideWidgets:{comparedPixels:250000,differingPixels:1}}},'actual scoped comparison'],
 ]) assert.throws(()=>verifyWorkspaceResultsMeasurements(row,{...actual,...patch}),new RegExp(label));
});
