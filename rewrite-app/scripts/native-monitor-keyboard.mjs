import assert from 'node:assert/strict';

async function focused(control) {
  await control.page().waitForFunction(element => document.activeElement === element, await control.elementHandle());
  assert.equal(await control.evaluate(element => {
    const rect = element.getBoundingClientRect();
    const hit = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
    return rect.width > 0 && rect.height > 0 && element.contains(hit);
  }), true, 'Keyboard focus must be visible and unobstructed');
}

export async function checkMonitorKeyboard(page, version, login) {
  const desktop = page.viewportSize();
  const split = version === '19.2';
  const trigger = page.locator('[data-cy=GM_search_button]');
  const search = page.locator('.adminbackground input[type=text]');
  const settings = page.locator('[data-cy=GM_setting_button]');
  const first = split ? search : trigger;
  const rows = page.locator('tc-test-session');
  const drawer = page.locator('mat-drawer');
  const toggle = expanded => page.getByRole('button', {
    name: expanded ? 'Test-Steuerung verbergen' : 'Test-Steuerung einblenden', exact: true
  });
  const settle = async expanded => {
    await page.waitForFunction(expanded => {
      const drawer = document.querySelector('mat-drawer');
      const table = document.querySelector('.test-session-table-wrapper');
      return drawer.classList.contains('mat-drawer-opened') === expanded &&
        (expanded ? drawer.getBoundingClientRect().x === 0 : table.clientWidth >= innerWidth - 60) &&
        getComputedStyle(drawer).visibility === (expanded ? 'visible' : 'hidden');
    }, expanded);
  };
  const filter = async () => {
    if (!split) await trigger.press('Enter');
    else await search.focus();
    await focused(search);
    await search.fill(login);
    await page.waitForFunction(() => document.querySelectorAll('tc-test-session').length === 1);
    assert.equal((await rows.locator('td.user h1').innerText()).trim(), login);
    await page.keyboard.press('Tab');
    await focused(split ? settings : trigger);
    if (!split) {
      await page.keyboard.press('Tab');
      await focused(settings);
    }
    assert.equal(await search.inputValue(), login);
    assert.equal(await rows.count(), 1);
    await search.clear();
    await page.waitForFunction(() => document.querySelectorAll('tc-test-session').length === 2);
    await page.keyboard.press('Tab');
    await focused(split ? settings : trigger);
  };

  await filter();
  await page.keyboard.press('Tab');
  await first.focus();
  assert.equal(await drawer.isVisible(), true);
  console.log('monitor_profile_upload=' + version + '-leave-quick-search-and-keep-filter:passed');

  for (const width of [320, 390]) {
    await page.setViewportSize({width, height: 844});
    await page.getByRole('link', {name:'Gehe zur Startseite', exact:true}).focus();
    await page.keyboard.press('Tab');
    await focused(toggle(true));
    await page.keyboard.press('Enter');
    await settle(false);
    await focused(toggle(false));
    await page.keyboard.press('Tab');
    await focused(first);
    await filter();
    await toggle(false).press('Space');
    await settle(true);
    await focused(toggle(true));
    // Tab directly out of the last command, even without using the toggle.
    await page.locator('[data-cy=GM_end_button]').press('Tab');
    await settle(false);
    await focused(first);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
    await toggle(false).press('Enter');
    await settle(true);
  }
  await page.setViewportSize(desktop);
  await page.locator('[data-cy=GM_end_button]').press('Tab');
  await focused(first);
  assert.equal(await drawer.isVisible(), true);
  console.log('monitor_profile_upload=' + version + '-visible-table-and-controls-by-keyboard:passed');
}
