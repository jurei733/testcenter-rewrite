import assert from 'node:assert/strict';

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
