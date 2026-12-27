import assert from 'node:assert/strict';

export async function openAccountLogout(page) {
  await page.locator('[data-cy=account-button]').click();
  await page.getByRole('dialog', {name: 'Nutzerinformationen', exact: true}).waitFor();
  // Sampling only after an action can miss the outgoing panel's exit animation.
  const observer = await page.evaluateHandle(() => {
    const seen = new Set();
    let overlap = false;
    const sample = () => {
      const buttons = [...document.querySelectorAll('[data-cy=logout-button], [data-cy=dialog-confirm]')]
        .filter(button => button.getClientRects().length && getComputedStyle(button).visibility !== 'hidden'
          && !button.closest('[inert], [aria-hidden=true]'));
      for (const button of buttons) seen.add(button.dataset.cy);
      if (buttons.length > 1) overlap = true;
    };
    const changes = new MutationObserver(sample);
    changes.observe(document.body, {subtree: true, childList: true, attributes: true});
    sample();
    return () => {
      changes.disconnect();
      sample();
      return {seen: [...seen], overlap};
    };
  });
  let transition;
  try {
    await page.locator('[data-cy=logout-button]').click();
    await page.locator('[data-cy=dialog-confirm]').waitFor();
  } finally {
    transition = await observer.evaluate(stop => stop()).catch(() => null);
    await observer.dispose();
  }
  assert.deepEqual(transition, {seen: ['logout-button', 'dialog-confirm'], overlap: false});
  assert.equal(await page.getByRole('dialog').count(), 1);
}

export async function checkOriginalAccountKeyboardFocus(page, trigger) {
  const dialog = page.getByRole('dialog',{name:'Nutzerinformationen',exact:true});
  await page.keyboard.press('Tab');
  await trigger.focus();
  const focusLayer = () => trigger.evaluate(element => {
    const layer = element.querySelector('.mat-mdc-button-persistent-ripple');
    return {
      focused: element.matches(':focus-visible'),
      buttonRadius: getComputedStyle(element).borderRadius,
      rippleRadius: getComputedStyle(layer).borderRadius,
      opacity: getComputedStyle(layer, '::before').opacity
    };
  });
  const expected = {focused: true, buttonRadius: '12px', rippleRadius: '12px', opacity: '0.12'};
  assert.deepEqual(await focusLayer(), expected);
  await trigger.press('Enter');
  await dialog.waitFor();
  assert.ok(await dialog.evaluate(panel => panel === document.activeElement));
  await page.keyboard.press('Tab');
  const close = dialog.getByRole('button', {name: 'Nutzerinformationen schließen'});
  assert.ok(await close.evaluate(button => button === document.activeElement));
  await page.keyboard.press('Enter');
  await dialog.waitFor({state: 'detached'});
  assert.equal(await trigger.evaluate(element => document.activeElement === element), true);
  assert.deepEqual(await focusLayer(), expected);
}
