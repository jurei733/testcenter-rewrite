import assert from 'node:assert/strict';
import {sampleStableViewport} from './stable-viewport-capture.mjs';

// Exercise the same rendered form, saved comment and edit action in both applications.
export async function captureReviewStates({page, theme, width, metrics, artifacts}) {
  await page.locator('[data-cy="send-comments"]').waitFor();
  await page.evaluate(() => document.fonts.ready);
  await page.locator('[data-cy="send-comments"]').click();
  await page.locator('[data-cy="comment-diag-comment"]').waitFor();
  await page.evaluate(() => document.fonts.ready);
  const id = theme + '-' + width;
  const capture = async (state) => {
    await page.evaluate(() => document.fonts.ready);
    await page.waitForFunction(() => {
      const el = document.querySelector('mat-sidenav');
      return el && Math.abs(el.getBoundingClientRect().right - innerWidth) < 0.01;
    });
    // Compare the same natural scroll endpoint in both renderers.
    // Trusted wheel input, never a DOM scroll setter or forced click.
    const drawerRect = await page.locator('mat-sidenav').boundingBox();
    const scrollArea = page.locator('tc-review-panel .scrollable-area').filter({visible: true});
    await scrollArea.waitFor();
    const area = await scrollArea.boundingBox();
    await page.mouse.move(drawerRect.x + 30, area.y + 5);
    const offset = await scrollArea.evaluate((el) => ({
      x: document.querySelector('.mat-drawer-inner-container').scrollLeft,
      y: el.scrollTop
    }));
    if (offset.x || offset.y) await page.mouse.wheel(-offset.x, -offset.y);
    await page.waitForFunction(
      () =>
        document.querySelector('.mat-drawer-inner-container').scrollLeft === 0 &&
        [...document.querySelectorAll('tc-review-panel .scrollable-area')]
          .filter((n) => n.getBoundingClientRect().height > 0)
          .every((n) => n.scrollTop === 0)
    );
    await page.mouse.move(0, 0);
    // Native Material ripples and drawer transitions must finish
    // before a screenshot is evidence of the settled interface.
    await page.waitForFunction(() =>
      document
        .getAnimations()
        .filter((animation) => animation.effect?.getTiming().iterations !== Infinity)
        .every((animation) => !animation.pending && animation.playState !== 'running')
    );
    // Let native wheel/focus updates reach a completed browser paint.
    await page.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    );
    const measure = () =>
      page.locator('tc-review-panel').evaluate((el) => {
        const rect = (n) => {
          const r = n.getBoundingClientRect();
          return {x: r.x, y: r.y, width: r.width, height: r.height};
        };
        const area = [...el.querySelectorAll('.scrollable-area')].find((item) => item.clientHeight > 0);
        const controls = [...el.querySelectorAll('mat-toolbar button,.action-buttons button,.close-button')].filter(
          (button) => button.getBoundingClientRect().height > 0
        );
        const reachable = controls.map((button) => {
          const {left, top, width, height} = button.getBoundingClientRect();
          const hit = document.elementFromPoint(left + width / 2, top + height / 2);
          return {
            action: button.getAttribute('data-cy'),
            text: button.textContent.trim(),
            disabled: button.disabled,
            visible:
              left >= 0 &&
              top >= 0 &&
              left + width <= innerWidth &&
              top + height <= innerHeight &&
              (button.disabled || button.contains(hit))
          };
        });
        return {
          caption: el.querySelector('h2').textContent,
          toolbarNames: [...el.querySelectorAll('mat-toolbar button')].map((button) =>
            button.getAttribute('aria-label')
          ),
          fit: {panel: el.scrollWidth - el.clientWidth, area: area.scrollWidth - area.clientWidth, reachable},
          textarea: {
            height: el.querySelector('textarea').getBoundingClientRect().height,
            font: getComputedStyle(el.querySelector('textarea')).font,
            lineHeight: getComputedStyle(el.querySelector('textarea')).lineHeight,
            inline: el.querySelector('textarea').getAttribute('style')
          },
          header: {
            box: rect(document.querySelector('[data-cy="header"]')),
            title: rect(document.querySelector('[data-cy="header"] h1')),
            logo: rect(document.querySelector('[data-cy="logo"]'))
          },
          playerToolbarButtons: [...document.querySelectorAll('[data-cy="toolbar-right"] button')].map((n) => ({
            cursor: getComputedStyle(n).cursor,
            opacity: getComputedStyle(n).opacity,
            transform: getComputedStyle(n).transform,
            icon: rect(n.querySelector('svg')),
            host: rect(n.querySelector('.mat-icon'))
          })),
          panel: rect(el),
          drawer: rect(el.closest('mat-sidenav')),
          toolbar: rect(el.querySelector('mat-toolbar')),
          toolbarBackground: getComputedStyle(el.querySelector('mat-toolbar')).backgroundColor,
          toolbarColor: getComputedStyle(el.querySelector('mat-toolbar')).color,
          toolbarButtons: [...el.querySelectorAll('mat-toolbar button')].map((n) => ({
            disabled: n.disabled,
            cursor: getComputedStyle(n).cursor,
            opacity: getComputedStyle(n).opacity,
            transform: getComputedStyle(n).transform,
            icon: rect(n.querySelector('svg')),
            host: rect(n.querySelector('.mat-icon'))
          })),
          buttons: [...el.querySelectorAll('.action-buttons button')].map((n) => ({
            text: n.textContent.trim(),
            rect: rect(n),
            font: getComputedStyle(n).font,
            color: getComputedStyle(n).color,
            background: getComputedStyle(n).backgroundColor,
            radius: getComputedStyle(n).borderRadius,
            opacity: getComputedStyle(n).opacity,
            cursor: getComputedStyle(n).cursor,
            transform: getComputedStyle(n).transform
          })),
          labels: [...el.querySelectorAll('label,mat-label')].map((n) => ({
            text: n.textContent.trim(),
            font: getComputedStyle(n).font,
            color: getComputedStyle(n).color
          })),
          fields: [...el.querySelectorAll('input,textarea')].map((field) => ({
            type: field.type,
            disabled: field.disabled,
            placeholder: field.placeholder,
            value: field.type === 'checkbox' || field.type === 'radio' ? field.checked : field.value
          })),
          controls: [
            ...el.querySelectorAll('mat-form-field,mat-radio-group,.action-buttons,mat-toolbar button')
          ].map((n) => ({tag: n.tagName, rect: rect(n)}))
        };
      });
    const sample = await sampleStableViewport(page, measure, `${artifacts}/${id}-${state}.png`);
    metrics[id + '-' + state] = sample.geometry;
  };
  await capture('form');
  await page.locator('[data-cy="comment-diag-reviewer"]').fill('Review Person');
  await page.locator('[data-cy="comment-diag-comment"]').fill('Eigener synthetischer Kommentar');
  await page.locator('[data-cy="comment-diag-priority1"] input').check();
  await page.locator('[data-cy="comment-diag-cat-tech"] input').check();
  assert.equal(await page.locator('[data-cy="comment-diag-submit"]').isEnabled(), true);
  await page.evaluate(() => document.fonts.ready);
  await capture('filled');
  await page.locator('[data-cy="comment-diag-submit"]').click();
  await page.locator('mat-sidenav').waitFor({state: 'hidden'});
  await page.locator('[data-cy="send-comments"]').click();
  await page.locator('mat-sidenav').waitFor();
  await page.locator('.mat-mdc-snack-bar-container').waitFor({state: 'hidden'});
  await page.locator('[data-cy="comment-toolbar-show-list"]').click();
  const intendedEntry = page
    .locator('[data-cy="comment-list-unit-comments"]')
    .filter({hasText: 'Eigener synthetischer Kommentar'});
  await intendedEntry.waitFor();
  assert.equal(await intendedEntry.isVisible(), true);
  assert.equal(await intendedEntry.textContent(), 'Eigener synthetischer Kommentar');
  await page.evaluate(() => document.fonts.ready);
  await capture('list');
  metrics[id + '-list'].backdropColor = await page
    .locator('.mat-drawer-backdrop')
    .evaluate((n) => getComputedStyle(n).backgroundColor);
  metrics[id + '-list'].unitTitle = await page
    .locator('[data-cy="unit-title"]')
    .evaluate((n) => ({font: getComputedStyle(n).font, color: getComputedStyle(n).color}));
  metrics[id + '-list'].headings = await page
    .locator('tc-review-panel h3')
    .evaluateAll((nodes) =>
      nodes.map((n) => ({
        text: n.textContent,
        font: getComputedStyle(n).font,
        color: getComputedStyle(n).color,
        margin: getComputedStyle(n).margin,
        height: n.getBoundingClientRect().height
      }))
    );
  await intendedEntry.click();
  await page.locator('[data-cy=comment-diag-title]').filter({hasText: 'Kommentar bearbeiten'}).waitFor();
  assert.equal(
    await page.locator('[data-cy="comment-diag-comment"]').inputValue(),
    'Eigener synthetischer Kommentar'
  );
  assert.equal(await page.locator('[data-cy="comment-diag-title"]').textContent(), 'Kommentar bearbeiten');
  await page.evaluate(() => document.fonts.ready);
  await capture('edit');
}
