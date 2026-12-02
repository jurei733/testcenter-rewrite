import assert from 'node:assert/strict';
import test from 'node:test';
import {inspectResponsiveResultsPaint} from './original-workspace-results-responsive-paint.mjs';

const box = (left, top, right, bottom) => ({left, top, right, bottom});
const width = 12;
const height = 88;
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
 return {
  source, candidate,
  sourceLayout: {
   header:box(0,0,width,56), title:box(-1,15,13,39), titleText:'Workspace results',
   account:box(0,6,2,14), logo:box(9,8,11,16), toolbar:box(3,63,9,71), table:box(3,71,9,79),
  },
  rewriteLayout: {
   header:box(0,0,width,64), title:box(3,8,8,56), titleText:'Workspace results',
   account:box(0,10,2,18), logo:box(9,12,11,20), toolbar:box(3,71,9,79), table:box(3,79,9,85),
  },
 };
}

test('known taller workspace title aligns the protected paint and retains the measured widget rectangles', async () => {
 const result = await inspectResponsiveResultsPaint(pair());
 assert.equal(result.qualified, true);
 assert.equal(result.knownTitleImprovement, true);
 assert.equal(result.offset, 8);
 assert.equal(result.outsideWidgets.differingPixels, 0);
 assert.deepEqual(result.rewriteWidgets[1], box(3,79,9,85));
});

test('one unexpected pixel in an account control, tab, widget margin, or either edge still differs', async () => {
 for (const [image, x, y] of [
  ['candidate',0,10], ['candidate',1,68], ['candidate',2,82], ['candidate',0,0], ['source',1,87],
 ]) {
  const inputs = pair();
  ink(inputs[image],x,y);
  const result = await inspectResponsiveResultsPaint(inputs);
  assert.ok(result.outsideWidgets.differingPixels > 0, JSON.stringify({image,x,y}));
 }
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
