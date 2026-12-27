import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {compareStarterViewport, measureStarterHorizontalLayout} from './native-starter-reference-fixture.mjs';
import {captureStableViewport} from './stable-viewport-capture.mjs';

async function settle(page) {
  await page.mouse.move(1, 1);
  await page.waitForFunction(() => document.getAnimations().every(animation =>
    !Number.isFinite(animation.effect?.getTiming().iterations) || animation.playState === 'finished'),
  {}, {timeout: 2000});
}

// Opening the account menu must leave the real starter underneath unchanged.
// Use a closed measurement from the same page, with focus already restored.
export async function reopenMeasuredAccount({page, account, menu, original, path}) {
  const starter = page.locator(original ? 'tc-starter' : 'app-native-starter');
  const measure = () => measureStarterHorizontalLayout(starter);
  await settle(page);
  const closed = await captureStableViewport(page, measure, path + '-closed.png');
  await account.click();
  await menu.waitFor();
  await settle(page);
  const menuLayout = await menu.evaluate(panel => {
    const node = element => ({
      box: element.getBoundingClientRect().toJSON(),
      radius: getComputedStyle(element).borderRadius,
      background: getComputedStyle(element).backgroundColor
    });
    return {menu: node(panel), items: [...panel.querySelectorAll('button,dt,dd')].map(node)};
  });
  const open = await measure();
  await writeFile(path + '-account-details.json', JSON.stringify({closed: closed.geometry, open, menuLayout}, null, 2));
  assert.deepEqual(open, closed.geometry, 'Opening the account menu must not reflow the starter');
  return {closed, menuLayout};
}

export async function compareAccountStarters(page, {source, rewrite}) {
  assert.deepEqual(rewrite.menuLayout, source.menuLayout, 'Account panel and item geometry must match');
  const {box, radius, background} = source.menuLayout.menu;
  assert.match(radius, /^\d+px$/u);
  assert.match(background, /^rgb\(/u, 'The menu must have a solid background');
  const menu = {...box, radius: parseInt(radius, 10)};
  const original = source.closed, candidate = rewrite.closed;
  assert.ok(original.geometry.measures.length > 0 && candidate.geometry.measures.length > 0);
  assert.ok(original.geometry.text.length > 0);
  assert.equal(candidate.geometry.text, original.geometry.text);
  const closed = await compareStarterViewport(page, original.bytes, candidate.bytes, original.geometry, candidate.geometry);
  return {
    observation: {closed, menuLayout: source.menuLayout},
    backdrop: {menu, source: original.bytes.toString('base64'), candidate: candidate.bytes.toString('base64')}
  };
}

export function checkAccountPaint(views, observations, selfControl) {
  for (const screen of ['desktop', 'mobile']) {
    assert.ok(observations[screen], 'Both measured account viewports are required');
    const mode = observations[screen].closed.qualification.mode;
    assert.ok(['exact', 'responsive'].includes(mode));
    const exact = mode === 'exact';
    if (screen === 'desktop' || selfControl) assert.ok(exact, 'Desktop and self-control starters must remain pixel-identical');
    assert.deepEqual(Object.keys(views[screen]), ['0', '1250', '2500', '3750']);
    for (const frame of Object.values(views[screen])) {
      if (exact) assert.equal(frame.differingPixels, 0, 'Identical starters require identical open account menus');
      const {interior, corner, outside, unexpected} = frame.accountPaint;
      assert.equal(interior + corner + outside, frame.differingPixels);
      assert.equal(interior, 0, 'Every opaque pixel in the account menu must match');
      assert.equal(unexpected, 0, 'Opening the menu must not introduce, reverse or amplify a single channel difference');
    }
  }
}
