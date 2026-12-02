import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {chromium} from 'playwright';
import {compareScreenshots} from './exact-rgba-comparison.mjs';
import {verifyOriginalBuild} from './original-browser-reference.mjs';
import {inspectResponsiveResultsPaint} from './original-workspace-results-responsive-paint.mjs';
import {assertWorkspaceResultsMatrix,assertWorkspaceResultsNativeEvidence,assertWorkspaceResultsScene,verifyWorkspaceResultsMeasurements} from './original-workspace-results-acceptance.mjs';
assert.equal(process.env.UI_SMOKE_HEADFUL,'true');
assert.ok(!process.env.UI_SMOKE_BROWSER_CHANNEL,'The paired Source gate must use the lockfile Chromium.');
assert.equal(process.env.ORIGINAL_REFERENCE_CAPTURE_ONLY,'true');
assert.ok(process.env.ORIGINAL_PLAYER_REFERENCE_ROOT);
process.env.ORIGINAL_BROWSER_REFERENCE_ROOT=process.env.ORIGINAL_PLAYER_REFERENCE_ROOT;
await import('./smoke-original-workspace-results.mjs');
const output=resolve(process.env.UI_SMOKE_ARTIFACT_DIR),root=join(output,'original-workspace-results');
const functional=JSON.parse(await readFile(join(root,'results.json'),'utf8'));
const folder=join(root,'visual');
const visual=JSON.parse(await readFile(join(folder,'visuals.json'),'utf8'));
assert.equal(visual.manifest.appCommit,process.env.GITHUB_SHA);
assert.deepEqual(visual.manifest,await verifyOriginalBuild(process.env.ORIGINAL_PLAYER_REFERENCE_ROOT));
assert.deepEqual(visual.source,visual.manifest.source);
assert.equal(visual.fullOriginalParityProven,false);
assertWorkspaceResultsMatrix(visual.results);
assertWorkspaceResultsNativeEvidence(functional);

async function readFrame(side,key,expectedGeometry) {
 const path=join(folder,side+'-'+key+'.png');
 const bytes=await readFile(path);
 const capture=JSON.parse(await readFile(path+'.json','utf8'));
 assert.deepEqual(capture.geometry,expectedGeometry,side+' '+key+' capture geometry');
 const finalHash=createHash('sha256').update(bytes).digest('hex');
 assert.deepEqual(capture.paintDiagnostics.pngFrameSha256.slice(-3),Array(3).fill(finalHash),
  side+' '+key+' must have three identical final capture hashes');
 return bytes;
}

let exactComparisons=0,responsiveResultsComparisons=0,mobileTestsHeaderComparisons=0;
const decoder=await chromium.launch({headless:true});
try {
 const page=await decoder.newPage();
 const replayUrl='http://127.0.0.1/results-pixel-replay';
 await page.route(replayUrl,route=>route.fulfill({contentType:'text/html',body:'<!doctype html>'}));
 await page.goto(replayUrl);
 assert.equal(await page.evaluate(()=>globalThis.isSecureContext && !!crypto.subtle),true);
 for (const row of visual.results) {
  const {key,sourceGeometry,rewriteGeometry}=row;
  assert.equal(row.candidate,visual.manifest.appCommit,key);
  assert.equal(row.sourceCommit,visual.source.commit,key);
  assert.deepEqual(JSON.parse(await readFile(join(folder,key+'.json'),'utf8')),row,key+' individual receipt');
  const intended=assertWorkspaceResultsScene(row);
  const [source,repeat,rewrite]=await Promise.all([
   readFrame('source',key,sourceGeometry),readFrame('source-repeat',key,sourceGeometry),readFrame('rewrite',key,rewriteGeometry),
  ]);
  const sourceSelfControl=await compareScreenshots(page,source,repeat);
  const comparison=await compareScreenshots(page,source,rewrite);
  let mobileResultsDiagnostic,mobileTestsHeaderDiagnostic;
  if (intended==='responsive-results') {
   mobileResultsDiagnostic=await page.evaluate(inspectResponsiveResultsPaint,{
    source:source.toString('base64'),candidate:rewrite.toString('base64'),
    sourceLayout:sourceGeometry.resultsLayout,rewriteLayout:rewriteGeometry.resultsLayout,
   });
   if (key.endsWith('-results-selected')) {
    const actor=key.slice(0,-'-results-selected'.length);
    for (const label of ['responses','logs','comments','comments-newFormat']) {
     assert.ok((await readFile(join(root,actor+'-'+label+'.csv'))).length>0,key+' '+label+' real browser CSV');
    }
   }
  } else if (intended==='mobile-tests-header') {
   mobileTestsHeaderDiagnostic=await page.evaluate(inspectResponsiveResultsPaint,{
    source:source.toString('base64'),candidate:rewrite.toString('base64'),headerOnly:true,
    sourceLayout:sourceGeometry.workspaceHeaderLayout,rewriteLayout:rewriteGeometry.workspaceHeaderLayout,
   });
  }
  const verified=verifyWorkspaceResultsMeasurements(row,{comparison,sourceSelfControl,mobileResultsDiagnostic,mobileTestsHeaderDiagnostic});
  if (verified==='exact') exactComparisons++;
  else if (verified==='responsive-results') responsiveResultsComparisons++;
  else mobileTestsHeaderComparisons++;
 }
} finally { await decoder.close(); }
assert.equal(exactComparisons,24);
assert.equal(responsiveResultsComparisons,12);
assert.equal(mobileTestsHeaderComparisons,12);
await writeFile(join(output,'workspace-results.json'),JSON.stringify({...functional,visualProof:{manifest:visual.manifest,source:visual.source,provenance:visual.provenance,
 comparisons:visual.results.length,sourceSelfControls:visual.results.length,exactComparisons,responsiveResultsComparisons,mobileTestsHeaderComparisons,
 differingPixels:visual.results.reduce((sum,row)=>sum+row.comparison.differingPixels,0),outsideQualifiedRegionsDifferingPixels:0,scope:visual.scope}},null,2));
