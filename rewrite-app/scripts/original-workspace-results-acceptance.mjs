import assert from 'node:assert/strict';

const themes = ['Primar','Sekundar','Erwachsene'];
const roles = ['RW','RO'];
const matrix = new Map();
for (const theme of themes) for (const width of [1280,390]) for (const role of roles) {
 for (const view of ['results','tests']) for (const selected of [false,true]) {
  const key = [theme,width,role,view,selected?'selected':'empty-selection'].join('-');
  matrix.set(key, {width,role,view,selected,responsive:width===390 && view==='results'});
 }
}

export function assertWorkspaceResultsMatrix(rows) {
 assert.deepEqual(rows.map(row=>row.key).sort(),[...matrix.keys()].sort(),'Workspace Results must retain each of its 48 owned scenes');
}

export function assertWorkspaceResultsNativeEvidence(functional) {
 assert.equal(functional.verified,true);
 assert.equal(functional.fullOriginalParityProven,false);
 const keys = new Set(functional.markers);
 for (const marker of [
  'native-context-and-read-only-authorization',
  'mobile-results-320-RW-sticky-columns-full-statistics-and-reachable-exports',
  'mobile-results-390-RO-sticky-columns-full-statistics-and-reachable-exports',
  ...themes.flatMap(theme=>roles.map(role=>'four-downloads-two-tabs-cancel-reload-'+theme+'-390-'+role)),
 ]) assert.ok(keys.has(marker), 'Missing scoped real native browser witness: '+marker);
 assert.ok(functional.nativeRequests.length>0 && functional.nativeRequests.every(request=>request.native && !request.canonical));
}

const actionLabels = ['Antworten','Logs','Kommentare (neues Format)','Kommentare','Löschen'];
const actionIds = ['download-responses','download-logs','download-comments-newFormat','download-comments','delete-files'];
const columnNames = 'Login-GruppeTesthefte gestartetAufgaben minAufgaben maxAufgaben MittelwertLetzte Testzeit';
const contains = (container, item) => item.left>=container.left && item.right<=container.right &&
 item.top>=container.top && item.bottom<=container.bottom;
const overlaps = (a,b) => a.left<b.right && a.right>b.left && a.top<b.bottom && a.bottom>b.top;

function assertResponsiveShape({sourceGeometry:source,rewriteGeometry:rewrite}, {role,selected}, key) {
 for (const geometry of [source,rewrite]) {
  assert.deepEqual(geometry.viewport,{width:390,height:844,dpr:1},key);
  assert.deepEqual(geometry.scroll,[0,0],key);
  assert.deepEqual(geometry.heading.map(item=>item.text),['Verwaltung "Eigene Ergebnisse Ω" ('+role+')'],key);
  assert.equal(geometry.rows.length,3,key);
  assert.equal(geometry.rows[0].text,columnNames,key);
  assert.match(geometry.rows[1].text,/^Ergebnisgruppe A 2 1 1 1\.0 \d{2}\.\d{2}\.\d{4} \d{2}:\d{2}$/,key);
  assert.match(geometry.rows[2].text,/^Ergebnisgruppe B 1 1 1 1\.0 \d{2}\.\d{2}\.\d{4} \d{2}:\d{2}$/,key);
  assert.deepEqual(geometry.checks,[
   {checked:false,indeterminate:selected,disabled:false},
   {checked:selected,indeterminate:false,disabled:false},
   {checked:false,indeterminate:false,disabled:false},
  ],key);
  assert.deepEqual(geometry.buttons.map(({text,disabled})=>({text,disabled})),actionLabels.map((text,index)=>({
   text,disabled:!selected || (role==='RO' && index===4),
  })),key);
  assert.deepEqual(geometry.resultsLayout.actions.map(control=>control.action),actionIds,key);
 }
 assert.deepEqual(rewrite.rows.map(({text,height})=>({text,height})),source.rows.map(({text,height})=>({text,height})),key);
 assert.deepEqual(rewrite.resultsLayout.actions.map(control=>control.shadow),source.resultsLayout.actions.map(control=>control.shadow),key);

 const {actions,toolbar,panelClip,table} = rewrite.resultsLayout;
 const {table:sourceTable,toolbar:sourceToolbar} = source.resultsLayout;
 assert.ok(contains(panelClip,toolbar) && contains(panelClip,table),key);
 assert.ok(toolbar.height>sourceToolbar.height && new Set(actions.map(control=>control.box.top)).size>1,key);
 assert.equal(table.left,sourceTable.left,key);
 assert.equal(table.right,sourceTable.right,key);
 assert.equal(table.height,sourceTable.height,key);
 for (const [index, control] of actions.entries()) {
  assert.ok(contains(toolbar,control.box) && control.content.length>0 &&
   control.content.every(item=>contains(control.box,item)),key);
  assert.ok(!actions.slice(0,index).some(other=>overlaps(control.box,other.box)),key);
 }
 const translation = table.top-sourceTable.top;
 for (const [index, row] of rewrite.rows.entries()) {
  assert.equal(row.x,table.left,key);
  assert.equal(row.y,source.rows[index].y+translation,key);
  assert.ok(row.width>table.width,key);
 }
}

function assertNarrowTestsHeader({sourceGeometry:source,rewriteGeometry:rewrite,mobileTestsHeaderDiagnostic:proof}, {role,selected}, key) {
 assert.equal(proof?.qualified,true,key);
 assert.equal(proof.knownTitleImprovement,true,key);
 assert.equal(proof.offset,8,key);
 assert.deepEqual(proof.sourceWidgets,[],key);
 assert.deepEqual(proof.rewriteWidgets,[],key);
 for (const geometry of [source,rewrite]) {
  assert.deepEqual(geometry.viewport,{width:390,height:844,dpr:1},key);
  assert.deepEqual(geometry.scroll,[0,0],key);
  assert.deepEqual(geometry.heading.map(item=>item.text),['Verwaltung "Eigene Ergebnisse Ω" ('+role+')'],key);
  assert.equal(geometry.checks.filter(item=>item.checked).length,selected?1:0,key);
  assert.deepEqual(geometry.buttons.map(({text,disabled})=>({text,disabled})),
   [{text:'Löschen',disabled:!selected || role==='RO'}],key);
 }
 assert.deepEqual(rewrite.checks,source.checks,key);
 for (const field of ['rows','panels','buttons']) {
  assert.deepEqual(rewrite[field].map(item=>({...item,y:item.y-proof.offset})),source[field],key);
 }
 assert.ok(proof.outsideWidgets.comparedPixels>=390*(844-56),key);
 assert.equal(proof.outsideWidgets.differingPixels,0,'Pixel difference outside the readable Tests title: '+key);
 assert.equal(proof.outsideWidgets.bounds,null,key);
}

/** Callers must compute the comparisons from the actual captures. */
export function assertWorkspaceResultsScene(row) {
 const {key,comparison,sourceSelfControl,mobileResultsDiagnostic,mobileTestsHeaderDiagnostic} = row;
 const scene = matrix.get(key);
 assert.ok(scene, 'Unexpected Workspace Results scene: '+key);
 for (const proof of [comparison,sourceSelfControl]) {
  assert.equal(proof.width,scene.width,key);
  assert.equal(proof.height,844,key);
  assert.ok(Number.isInteger(proof.differingPixels) && proof.differingPixels>=0 &&
   proof.differingPixels<=proof.width*proof.height,key);
  assert.match(proof.sourcePixelSha256,/^[a-f0-9]{64}$/,key);
  assert.match(proof.rewritePixelSha256,/^[a-f0-9]{64}$/,key);
 }
 assert.equal(sourceSelfControl.differingPixels,0,'Original self-control: '+key);
 assert.equal(sourceSelfControl.bounds,null,key);
 assert.equal(sourceSelfControl.sourcePixelSha256,sourceSelfControl.rewritePixelSha256,key);
 assert.equal(comparison.sourcePixelSha256,sourceSelfControl.sourcePixelSha256,key);
 if (scene.width===390 && scene.view==='tests') {
  assert.equal(mobileResultsDiagnostic,undefined,key);
  assertNarrowTestsHeader(row,scene,key);
  return 'mobile-tests-header';
 }
 assert.equal(mobileTestsHeaderDiagnostic,undefined,key);
 if (!scene.responsive) {
  assert.equal(comparison.differingPixels,0,'Actual Original-to-Rewrite whole viewport: '+key);
  assert.equal(comparison.bounds,null,key);
  assert.equal(comparison.rewritePixelSha256,comparison.sourcePixelSha256,key);
  assert.equal(mobileResultsDiagnostic,undefined,key);
  return 'exact';
 }
 assertResponsiveShape(row,scene,key);
 assert.equal(mobileResultsDiagnostic?.qualified,true,key);
 assert.equal(mobileResultsDiagnostic.knownTitleImprovement,true,key);
 assert.equal(mobileResultsDiagnostic.offset,8,key);
 assert.ok(mobileResultsDiagnostic.outsideWidgets.comparedPixels>0,key);
 assert.equal(mobileResultsDiagnostic.outsideWidgets.differingPixels,0,'Pixel difference outside mobile Results actions/table: '+key);
 assert.equal(mobileResultsDiagnostic.outsideWidgets.bounds,null,key);
 return 'responsive-results';
}

export function verifyWorkspaceResultsMeasurements(row,{comparison,sourceSelfControl,mobileResultsDiagnostic,mobileTestsHeaderDiagnostic}) {
 const {key}=row;
 assert.deepEqual(sourceSelfControl,row.sourceSelfControl,key+' actual Source repetition');
 assert.deepEqual(comparison,row.comparison,key+' actual raw viewport comparison');
 assert.deepEqual(mobileResultsDiagnostic,row.mobileResultsDiagnostic,key+' actual scoped comparison');
 assert.deepEqual(mobileTestsHeaderDiagnostic,row.mobileTestsHeaderDiagnostic,key+' actual narrow Tests title comparison');
 return assertWorkspaceResultsScene({...row,comparison,sourceSelfControl,mobileResultsDiagnostic,mobileTestsHeaderDiagnostic});
}
