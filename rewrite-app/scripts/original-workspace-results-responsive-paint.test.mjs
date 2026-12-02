import assert from 'node:assert/strict';
import test from 'node:test';
import {inspectResponsiveResultsPaint} from './original-workspace-results-responsive-paint.mjs';

const box = (left, top, right, bottom) => ({left, top, right, bottom});
const width = 12;
const height = 96;
const materialShadow = 'rgba(0, 0, 0, 0.2) 0px 2px 1px -1px, rgba(0, 0, 0, 0.14) 0px 1px 1px 0px, rgba(0, 0, 0, 0.12) 0px 1px 3px 0px';
const actionNames = ['download-responses','download-logs','download-comments-newFormat','download-comments','delete-files'];
const actionSet = top => actionNames.map((action,index) => ({action,box:box(3+index*4,top,6+index*4,top+4),shadow:'none',content:[]}));
const panel = (left,top,right) => ({...box(left,top,right,height),overflowX:'auto',overflowY:'auto'});
const scrollArea = (client,innerBottom=client.bottom,scrollWidth=client.right-client.left) =>
 ({client,innerBottom,scrollWidth,overflowX:'auto'});
function frame() {
 return {width, height, data:Buffer.alloc(width * height * 4, 255)};
}
function ink(frame, x, y) {
 frame.data[(y * width + x) * 4] = 100;
}
function pair() {
 const source = frame(), candidate = frame();
 // Same account paint, moved four rows within the taller title bar.
 ink(source, 1, 8);
 ink(candidate, 1, 12);
 // Same tab paint, moved eight rows below that bar.
 ink(source, 1, 59);
 ink(candidate, 1, 67);
 // Distinct title and Results table paint in the measured regions.
 ink(source, 0, 29);
 ink(candidate, 4, 48);
 ink(source, 4, 73);
 ink(candidate, 6, 82);
 const inputs = {
  source, candidate,
  sourceLayout: {
   header:box(0,0,width,56), title:box(-1,15,13,39), titleText:'Workspace results',
   account:box(0,6,2,14), logo:box(9,8,11,16), toolbar:box(3,63,9,71), table:box(3,71,9,79),
   panelClip:panel(0,62,width), actions:actionSet(65),
  },
  rewriteLayout: {
   header:box(0,0,width,64), title:box(3,8,8,56), titleText:'Workspace results',
   account:box(0,10,2,18), logo:box(9,12,11,20), toolbar:box(3,71,9,79), table:box(3,79,9,85),
   panelClip:panel(0,70,width), actions:actionSet(73),
  },
 };
 for (const layout of [inputs.sourceLayout,inputs.rewriteLayout]) {
  layout.horizontalScrollAreas={panel:scrollArea(layout.panelClip),table:null};
 }
 inputs.rewriteLayout.horizontalScrollAreas.table=scrollArea(inputs.rewriteLayout.table,85,20);
 return inputs;
}

test('known taller workspace title aligns the protected paint and retains the measured widget rectangles', async () => {
 const result = await inspectResponsiveResultsPaint(pair());
 assert.equal(result.qualified, true);
 assert.equal(result.knownTitleImprovement, true);
 assert.equal(result.offset, 8);
 assert.equal(result.outsideWidgets.differingPixels, 0);
 assert.deepEqual(result.rewriteWidgets.at(-1), box(3,79,9,85));
});

test('one unexpected pixel in an account control, tab, widget margin, or either edge still differs', async () => {
 for (const [image, x, y] of [
  ['candidate',0,10], ['candidate',1,68], ['candidate',2,82], ['candidate',0,0], ['source',1,height-1],
 ]) {
  const inputs = pair();
  ink(inputs[image],x,y);
  const result = await inspectResponsiveResultsPaint(inputs);
  assert.ok(result.outsideWidgets.differingPixels > 0, JSON.stringify({image,x,y}));
 }
});

test('the narrow Tests title permits no widget exceptions below the header', async () => {
 const inputs=pair();
 inputs.headerOnly=true;
 const result=await inspectResponsiveResultsPaint(inputs);
 assert.equal(result.knownTitleImprovement,true);
 assert.deepEqual(result.sourceWidgets,[]);
 assert.deepEqual(result.rewriteWidgets,[]);
 assert.equal(result.outsideWidgets.differingPixels,2);
});

test('an arbitrary header height, clipped title, or larger table slot cannot authorize alignment', async () => {
 for (const change of [
  layout => {layout.header.bottom = 66;},
  layout => {layout.title.right = layout.logo.right;},
  layout => {layout.table.left = 0;},
 ]) {
  const inputs = pair();
  change(inputs.rewriteLayout);
  assert.equal((await inspectResponsiveResultsPaint(inputs)).qualified, false);
 }
});

test('equal toolbar heights require exact title paint', async () => {
 const inputs = pair();
 Object.assign(inputs, {candidate:frame(), source:frame(), rewriteLayout:structuredClone(inputs.sourceLayout)});
 ink(inputs.candidate,4,29);
 const result = await inspectResponsiveResultsPaint(inputs);
 assert.equal(result.knownTitleImprovement, false);
 assert.equal(result.outsideWidgets.differingPixels, 1);
});

function clippedActions() {
 const inputs = pair();
 const {source, candidate, sourceLayout, rewriteLayout} = inputs;
 sourceLayout.panelClip = panel(0,62,10);
 rewriteLayout.panelClip = panel(2,69,11);
 sourceLayout.horizontalScrollAreas.panel=scrollArea(sourceLayout.panelClip);
 rewriteLayout.horizontalScrollAreas.panel=scrollArea(rewriteLayout.panelClip);
 sourceLayout.actions.forEach(control => {control.box=box(15,65,18,69);});
 rewriteLayout.actions.forEach(control => {control.box=box(15,73,18,77);});
 Object.assign(sourceLayout.actions[3], {box:box(8,65,13,69), shadow:materialShadow, content:[box(8,63,11,66)]});
 Object.assign(rewriteLayout.actions[3], {box:box(4,73,7,77), shadow:materialShadow, content:[box(4,70,7,74)]});
 ink(source,9,64); // Original label rises beyond the shadow and is visible in the panel.
 ink(candidate,2,74); // Wrapped action elevation extends left of the table.
 ink(candidate,5,70); // A measured label fragment can paint outside its own button.
 return inputs;
}

test('known Material elevation and measured labels are clipped to each renderer’s own panel', async () => {
 const result = await inspectResponsiveResultsPaint(clippedActions());
 assert.equal(result.outsideWidgets.differingPixels, 0);
 assert.ok(result.sourceWidgets.some(rect => rect.left === 5 && rect.right === 10));
 assert.ok(result.rewriteWidgets.some(rect => rect.left === 2 && rect.right === 10));
});

test('pixels just beyond either clip or the action fringe remain exact', async () => {
 for (const [image,x,y] of [['source',10,64], ['candidate',1,74], ['candidate',2,81], ['candidate',6,69]]) {
  const inputs = clippedActions();
  ink(inputs[image],x,y);
  assert.equal((await inspectResponsiveResultsPaint(inputs)).outsideWidgets.differingPixels, 1, JSON.stringify({image,x,y}));
 }
});

test('unknown elevation or a non-clipping panel cannot qualify action paint', async () => {
 const unverifiedShadow = clippedActions();
 unverifiedShadow.rewriteLayout.actions[3].shadow = 'rgba(0, 0, 0, 0.2) 0px 1px 6px 0px';
 assert.equal((await inspectResponsiveResultsPaint(unverifiedShadow)).qualified, false);
 const unverifiedClip = clippedActions();
 unverifiedClip.sourceLayout.panelClip.overflowX = 'visible';
 assert.equal((await inspectResponsiveResultsPaint(unverifiedClip)).qualified, false);
});

function classicScrollbars() {
 const inputs=pair();
 const {source,sourceLayout,candidate,rewriteLayout}=inputs;
 sourceLayout.panelClip={...sourceLayout.panelClip,bottom:85};
 sourceLayout.horizontalScrollAreas.panel=scrollArea(sourceLayout.panelClip,95,20);
 rewriteLayout.horizontalScrollAreas.table=scrollArea(rewriteLayout.table,90,20);
 ink(source,1,86);
 ink(candidate,6,89);
 return inputs;
}

test('classic horizontal scrollbar paint is limited to the measured panel and table rails', async () => {
 const result=await inspectResponsiveResultsPaint(classicScrollbars());
 assert.equal(result.qualified,true);
 assert.equal(result.outsideWidgets.differingPixels,0);
 assert.ok(result.sourceWidgets.some(rect=>rect.top===85 && rect.bottom===95));
 assert.ok(result.rewriteWidgets.some(rect=>rect.top===85 && rect.bottom===90));
 for (const [side,x,y] of [['source',1,84],['candidate',2,89],['candidate',6,90]]) {
  const inputs=classicScrollbars();
  ink(inputs[side],x,y);
  assert.equal((await inspectResponsiveResultsPaint(inputs)).outsideWidgets.differingPixels,1);
 }
});

test('a scrollbar rail must belong to a measured clipping box with real horizontal overflow', async () => {
 for (const tamper of [
  inputs=>{inputs.sourceLayout.horizontalScrollAreas.panel.scrollWidth=width;},
  inputs=>{inputs.rewriteLayout.horizontalScrollAreas.table.overflowX='hidden';},
  inputs=>{inputs.sourceLayout.horizontalScrollAreas.panel.client={...inputs.sourceLayout.panelClip,bottom:84};},
  inputs=>{delete inputs.rewriteLayout.horizontalScrollAreas.table;},
 ]) {
  const inputs=classicScrollbars();
  tamper(inputs);
  assert.equal((await inspectResponsiveResultsPaint(inputs)).qualified,false);
 }
});
