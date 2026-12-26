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
      const viewport = link.closest('.mat-mdc-tab-link-container');
      const area = viewport.getBoundingClientRect();
      const label = link.querySelector('h2').getBoundingClientRect();
      const hit = document.elementFromPoint(label.left+label.width/2,label.top+label.height/2);
      return viewport.scrollLeft === 0 && label.width > 0 && label.left >= area.left-1 && label.right <= area.right+1 &&
        label.top >= area.top-1 && label.bottom <= area.bottom+1 && link.contains(hit);
    });
    assert.ok(visible,target + ' must be readable at width ' + width);
    assert.equal(await tab(selected).getAttribute('aria-selected'),'true');
    assert.equal(page.url(),address);
  };
  try {
    await page.evaluate(() => document.fonts.ready);
    await measure(selected,1280);
    await measure(selected,320);
    // A replacement font can widen a preceding tab after pagination.
    // Vary its text metrics independently of the viewport and selection.
    const first = bar.getByRole('tab').first();
    const before = await first.boundingBox();
    const spacing = await page.addStyleTag({content:
      'nav[appKeepTabVisible] a[mat-tab-link]:first-child h2 { letter-spacing: 8px; }'
    });
    try {
      await settle();
      assert.ok((await first.boundingBox()).width > before.width + 30);
      await measure(selected,320);
    } finally {
      await spacing.evaluate(node => node.remove());
    }
    await measure(selected,320);
    for (const width of [320,390,568,768,1280]) await measure(selected,width);
    await tab(selected).focus();
    await page.keyboard.press('ArrowLeft');
    for (const width of [320,390,1280]) {
      await measure(previous,width);
      assert.ok(await tab(previous).evaluate(link => link === document.activeElement));
    }
    // Keep the viewport narrow throughout. Resizing between key presses
    // could mask a second scroll triggered by native keyboard focus.
    await measure(previous,320);
    const labels = await bar.getByRole('tab').allTextContents();
    assert.equal(labels.at(-1).trim(),selected);
    for (const [index,label] of labels.entries()) {
      await page.keyboard.press(index === 0 ? 'Home' : 'ArrowRight');
      await measure(label.trim(),320);
      assert.ok(await tab(label.trim()).evaluate(link => link === document.activeElement));
    }
  } finally {
    await page.setViewportSize(size);
    await settle();
  }
}
