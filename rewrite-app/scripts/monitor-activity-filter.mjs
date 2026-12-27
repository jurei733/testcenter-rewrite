import assert from 'node:assert/strict';

// IQB sends a scalar for type="equal" in Testtakers XML. The multi-select
// must make its own draft and preserve the original when dismissed.
export async function inspectActivityFilter(page) {
  const cy = id => page.locator('[data-cy="' + id + '"]');
  const dialog = page.getByRole('dialog');
  const select = dialog.locator('mat-select[multiple]');
  const open = async label => {
    const row = page.getByText(label, {exact:true}).first();
    if (!await cy('GM_filter_button').isVisible()) await cy('GM_setting_button').click();
    if (!await row.isVisible()) await cy('GM_filter_button').hover();
    await row.waitFor();
    // IQB uses the pencil within the menu option. The Rewrite has
    // a separate keyboard-accessible edit button next to the toggle.
    const pencil = page.locator('.filter-menu-row').filter({has:row}).locator('.filter-menu-edit')
      .or(page.locator('button').filter({has:row}).locator('[svgicon="edit"]'));
    await pencil.click();
    await select.waitFor();
    return (await select.innerText()).trim();
  };
  const cancel = async () => {
    await dialog.getByRole('button', {name:'Abbrechen', exact:true}).click();
    await dialog.waitFor({state:'hidden'});
  };
  const addPending = async () => {
    await select.click();
    const pending = page.getByRole('option', {name:'Test noch nicht gestartet', exact:true});
    await pending.click();
    await page.keyboard.press('Escape');
    await pending.waitFor({state:'hidden'});
    assert.equal((await select.innerText()).trim(), 'Test gesperrt, Test noch nicht gestartet');
  };
  const label = 'Rote Karte';
  const original = await open(label);
  assert.equal(original, 'Test gesperrt');
  await addPending();
  await cancel();
  assert.equal(await open(label), original);
  await addPending();
  await dialog.getByRole('button', {name:'Speichern', exact:true}).click();
  await dialog.waitFor({state:'hidden'});
  const saved = await open('Aktivität gleicht locked, pending');
  assert.equal(saved, 'Test gesperrt, Test noch nicht gestartet');
  await cancel();
  return {original, saved};
}
