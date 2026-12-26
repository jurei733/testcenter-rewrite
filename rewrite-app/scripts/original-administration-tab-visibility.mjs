import assert from 'node:assert/strict';
import {waitForFiniteDocumentAnimations} from './finite-animation-ready.mjs';

/** Exercise both an active selection and unconfirmed keyboard focus.
 * A resize must reveal the label without navigating or stealing focus. */
export async function checkTabRotation(page, selected, previous) {
  const size = page.viewportSize();
  const bar = page.locator('nav[mat-tab-nav-bar]');
  const tab = name => bar.getByRole('tab',{name,exact:true});
  const address = page.url();
  const settle = async () => {
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    await waitForFiniteDocumentAnimations(page);
  };
  const measure = async (target,width) => {
    await page.setViewportSize({width,height:width===568 ? 320 : 844});
    await settle();
    const visible = await tab(target).evaluate(link => {
      const area = link.closest('.mat-mdc-tab-link-container').getBoundingClientRect();
      const label = link.querySelector('h2').getBoundingClientRect();
      const hit = document.elementFromPoint(label.left+label.width/2,label.top+label.height/2);
      return label.width > 0 && label.left >= area.left-1 && label.right <= area.right+1 &&
        label.top >= area.top-1 && label.bottom <= area.bottom+1 && link.contains(hit);
    });
    assert.ok(visible,target + ' must be readable at width ' + width);
    assert.equal(await tab(selected).getAttribute('aria-selected'),'true');
    assert.equal(page.url(),address);
  };
  try {
    await page.evaluate(() => document.fonts.ready);
    await measure(selected,1280);
    for (const width of [320,390,568,768,1280]) await measure(selected,width);
    await tab(selected).focus();
    await page.keyboard.press('ArrowLeft');
    for (const width of [320,390,1280]) {
      await measure(previous,width);
      assert.ok(await tab(previous).evaluate(link => link === document.activeElement));
    }
    await tab(selected).focus();
  } finally {
    await page.setViewportSize(size);
    await settle();
  }
}
