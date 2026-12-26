import assert from 'node:assert/strict';
import test from 'node:test';
import {compareExactRgba} from './exact-rgba-comparison.mjs';
const fixture = () => ({width: 2, height: 2, data: Buffer.from([
  0, 0, 0, 255, 20, 30, 40, 255,
  0, 0, 0, 255, 20, 30, 40, 255
])});
test('exact whole-viewport comparison accepts identical decoded pixels', async () => {
  const result = await compareExactRgba({source: fixture(), candidate: fixture()});
  assert.equal(result.differingPixels, 0); assert.equal(result.bounds, null);
  assert.equal(result.sourcePixelSha256, result.rewritePixelSha256);
});
test('a changed pixel fails even when its RGB difference is only one', async () => {
  const candidate = fixture(); candidate.data[4]++;
  const result = await compareExactRgba({source: fixture(), candidate});
  assert.equal(result.differingPixels, 1); assert.deepEqual(result.bounds, {left: 1, top: 0, right: 2, bottom: 1});
  assert.notEqual(result.sourcePixelSha256, result.rewritePixelSha256);
});
test('alpha and multiple changed channels count every affected pixel once', async () => {
  const candidate = fixture(); candidate.data[3]--; candidate.data[12]++; candidate.data[13]++;
  const result = await compareExactRgba({source: fixture(), candidate});
  assert.equal(result.differingPixels, 2); assert.deepEqual(result.bounds, {left: 0, top: 0, right: 2, bottom: 2});
});
test('disjoint expected regions retain the full pixel count and catch a difference between them', async () => {
  const candidate = fixture(); candidate.data[0]++; candidate.data[4]++; candidate.data[12]++;
  const result = await compareExactRgba({source: fixture(), candidate, expectedDifferenceRegions: [
    {left: 0, top: 0, right: 1, bottom: 1}, {left: 1, top: 1, right: 2, bottom: 2}
  ]});
  assert.equal(result.differingPixels, 3);
  assert.equal(result.outsideExpectedRegions, 1);
  assert.deepEqual(result.bounds, {left: 0, top: 0, right: 2, bottom: 2});
  assert.notEqual(result.sourcePixelSha256, result.rewritePixelSha256);
});
test('empty, truncated and differently sized viewports cannot report an identical page', async () => {
  for (const candidate of [{width: 0, height: 0, data: []}, {...fixture(), data: []}, {...fixture(), width: 1, height: 4}]) {
    await assert.rejects(compareExactRgba({source: fixture(), candidate}));
  }
});

function account() {
  const view = () => ({width: 8, height: 8, data: Buffer.alloc(8 * 8 * 4, 120)});
  const menu = {left: 1, top: 1, right: 7, bottom: 7, radius: 1};
  return {source: view(), candidate: view(), closedStarter: {source: view(), candidate: view(), menu}};
}

test('open menu comparison keeps every difference and counts only same-direction backdrop changes separately', async () => {
  const pair = account();
  // Part of the original background remains visible through the shadow
  // and at the anti-aliased corner. Count both in the raw comparison.
  for (const i of [0, (8 + 1) * 4]) {
    pair.closedStarter.source.data[i] -= 20;
    pair.source.data[i] -= 10;
  }
  const exact = await compareExactRgba({source: pair.source, candidate: pair.candidate});
  const {accountPaint, ...comparison} = await compareExactRgba(pair);
  assert.deepEqual(comparison, exact);
  assert.equal(exact.differingPixels, 2);
  assert.deepEqual(accountPaint, {interior: 0, corner: 1, outside: 1, unexpected: 0});
});

test('one unexpected channel fails even where a different backdrop colour was already present', async () => {
  for (const [channel, amount] of [[0, -1], [0, 3], [1, 1], [3, 1]]) {
    const pair = account();
    pair.closedStarter.candidate.data[0] += 2;
    pair.candidate.data[channel] += amount;
    const {accountPaint} = await compareExactRgba(pair);
    assert.deepEqual(accountPaint, {interior: 0, corner: 0, outside: 1, unexpected: 1});
  }
});

test('a difference inside the opaque menu always fails, even when present on the closed starter', async () => {
  const pair = account();
  for (const i of [(8 + 2) * 4, (4 * 8 + 6) * 4, (5 * 8 + 4) * 4]) {
    pair.closedStarter.candidate.data[i] += 2;
    pair.candidate.data[i]++;
  }
  const {accountPaint} = await compareExactRgba(pair);
  assert.deepEqual(accountPaint, {interior: 3, corner: 0, outside: 0, unexpected: 3});
});

test('closed starter comparisons require two complete frames and an in-bounds menu with an opaque body', async () => {
  for (const change of [{left: -1}, {top: 2.5}, {right: 9}, {bottom: 1}, {radius: 3}, {radius: -1}, {radius: NaN}]) {
    const pair = account();
    Object.assign(pair.closedStarter.menu, change);
    await assert.rejects(compareExactRgba(pair), /menu/);
  }
  for (const side of ['source', 'candidate']) {
    const pair = account();
    pair.closedStarter[side] = fixture();
    await assert.rejects(compareExactRgba(pair), /dimensions/);
  }
});

test('only a measured responsive starter can account for an existing background difference at each phase', async () => {
  const {checkAccountPaint} = await import('./native-account-reference.mjs');
  const observations = mode => ({closed: {qualification: {mode}}});
  const evidence = {desktop: observations('exact'), mobile: observations('responsive')};
  const frames = outside => Object.fromEntries([0, 1250, 2500, 3750].map(phase => [phase,
    {differingPixels: outside, accountPaint: {corner: 0, interior: 0, outside, unexpected: 0}}]));
  const views = {desktop: frames(0), mobile: frames(2)};
  checkAccountPaint(views, evidence, false);
  assert.throws(() => checkAccountPaint(views, evidence, true), /self-control/);
  assert.throws(() => checkAccountPaint(views, {...evidence, mobile: evidence.desktop}, false), /Identical/);
  assert.throws(() => checkAccountPaint(views, {...evidence, mobile: observations('unknown')}, false));
  const paint = views.mobile[2500].accountPaint;
  paint.unexpected++;
  assert.throws(() => checkAccountPaint(views, evidence, false), /amplify/);
  paint.unexpected--;
  paint.interior++;
  paint.outside--;
  assert.throws(() => checkAccountPaint(views, evidence, false), /opaque/);
  delete views.mobile[2500];
  assert.throws(() => checkAccountPaint(views, evidence, false));
});
