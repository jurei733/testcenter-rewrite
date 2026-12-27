import assert from 'node:assert/strict';
import {launchOwnedNativeParticipant, nativeBrowserReply} from './native-participant-browser-fixture.mjs';

// Hold only the outgoing write. Both reads and the eventual receipt come
// from the real server. Release the request even if a UI assertion fails.
async function saveWhile(page, path, duringSave) {
  const release = Promise.withResolvers();
  const matches = url => url.pathname === path;
  await page.route(matches, async route => {
    await release.promise;
    await route.continue();
  }, {times: 1});
  const receipt = nativeBrowserReply(page, 'PUT', path);
  try {
    await Promise.all([
      page.waitForRequest(r => r.method() === 'PUT' && matches(new URL(r.url()))),
      page.locator('[data-cy=comment-diag-submit]').click()
    ]);
    await page.locator('tc-review-panel').waitFor({state: 'hidden'});
    await page.locator('[data-cy=send-comments]').click();
    await duringSave();
  } finally {
    release.resolve();
  }
  const response = await receipt;
  assert.equal(response.status(), 201);
  return response.request().postDataJSON();
}

// Only this failure control substitutes HTTP 503 replies. Reopening the
// editor before releasing the first attempt makes both draft states explicit.
async function checkUnconfirmedSave(page, path, newer) {
  const text = page.locator('[data-cy=comment-diag-comment]');
  const submit = page.locator('[data-cy=comment-diag-submit]');
  const original = 'Unbestätigter Text <A> Ω';
  const release = Promise.withResolvers();
  const attempts = [];
  const matches = url => url.pathname === path;
  const reject = async route => {
    attempts.push(route.request().postDataJSON().entry);
    await release.promise;
    await route.fulfill({status: 503, contentType: 'application/json', body: '{}'});
  };
  await page.route(matches, reject);
  try {
    await text.fill(original);
    await submit.click();
    await page.locator('tc-review-panel').waitFor({state: 'hidden'});
    await page.locator('[data-cy=send-comments]').click();
    await text.waitFor();
    if (newer) await text.fill(newer);
    release.resolve();
    const notice = page.getByRole('dialog', {name: 'Speicherung nicht bestätigt'});
    await notice.waitFor();
    assert.deepEqual(attempts, Array(5).fill(original));
    if (newer) assert.ok((await notice.innerText()).includes(original));
    await notice.getByRole('button', {name: 'Schließen'}).click();
    await notice.waitFor({state: 'detached'});
    assert.equal(await page.locator('app-error').count(), 0);
    assert.equal(await text.inputValue(), newer || original);
    assert.ok(await submit.isEnabled());
  } finally {
    release.resolve();
    await page.unroute(matches, reject);
  }
}

// A radio can change and the form can submit within a single frame.
// Check the browser state on reopening as well as the actual stored values.
async function checkImmediateSave(page, base, unit, token) {
  const text = page.locator('[data-cy=comment-diag-comment]');
  const priority = page.locator('[data-cy=comment-diag-priority1] input');
  const category = page.locator('[data-cy=comment-diag-cat-tech] input');
  await page.locator('tc-review-panel').evaluate(panel => {
    panel.querySelector('[data-cy=comment-diag-priority1] input').click();
    panel.querySelector('[data-cy=comment-toolbar-new-comment]').click();
  });
  for (const [index, value] of [1, 1, 0].entries()) {
    const entry = 'Direkt gespeichert ' + index;
    await text.fill(entry);
    assert.equal(await priority.isChecked(), false);
    assert.equal(await category.isChecked(), false);
    const [reply] = await Promise.all([
      nativeBrowserReply(page, 'PUT', unit + '/review'),
      page.locator('tc-review-form').evaluate((form, select) => {
        if (select) {
          form.querySelector('[data-cy=comment-diag-cat-tech] input').click();
          form.querySelector('[data-cy=comment-diag-priority1] input').click();
        }
        form.querySelector('[data-cy=comment-diag-submit]').click();
      }, value)
    ]);
    assert.equal(reply.status(), 201);
    assert.equal(reply.request().postDataJSON().priority, value);
    const list = await page.request.get(base + unit + '/reviews', {headers: {AuthToken: token}});
    assert.equal(list.status(), 200);
    const saved = (await list.json()).filter(row => row.entry === entry);
    assert.deepEqual(saved.map(row => [row.priority, row.categories]), [[value, value ? 'tech' : '']]);
    await page.locator('tc-review-panel').waitFor({state: 'hidden'});
    assert.equal(await page.locator('tc-review-panel :focus').count(), 0);
    // Deliberately allow the next save to race the opening transition.
    if (index < 2) await page.locator('[data-cy=send-comments]').click();
  }
}

export async function checkReviewSaveOrder({browser, base, password, errors, mark}) {
  const page = await browser.newPage({viewport: {width: 1280, height: 840}, locale: 'de-DE'});
  page.setDefaultTimeout(20000);
  page.on('pageerror', error => errors.push(String(error)));
  try {
    const {id, token} = await launchOwnedNativeParticipant(page, base, 'review-order', password, 'OWNED.BROWSER');
    const test = '/test/' + id;
    const unit = test + '/unit/OWNED.UNIT';
    const reviewer = page.locator('[data-cy=comment-diag-reviewer]');
    const text = page.locator('[data-cy=comment-diag-comment]');
    const booklet = page.locator('[data-cy=comment-diag-currentBklt] input[type=radio]');
    const priority = page.locator('[data-cy=comment-diag-priority1] input[type=radio]');
    const first = 'Eintrag zur Aufgabe Ω';
    const next = 'Nächster Eintrag zum Heft';
    await page.frameLocator('iframe').getByRole('textbox', {name: 'Owned answer'}).waitFor();
    await page.locator('[data-cy=send-comments]').click();
    await reviewer.fill('Erster');
    await text.fill(first);
    const original = await saveWhile(page, unit + '/review', async () => {
      await text.waitFor();
      assert.equal(await text.inputValue(), '');
      assert.equal(await reviewer.inputValue(), 'Erster');
      await reviewer.fill('Zweiter');
      await booklet.check();
      await priority.check();
      await text.fill(next);
    });
    assert.deepEqual([original.entry, original.reviewer], [first, 'Erster']);
    await page.locator('.snackbar-comment-saved').first().waitFor();
    assert.deepEqual([await text.inputValue(), await reviewer.inputValue()], [next, 'Zweiter']);
    assert.ok(await priority.isChecked() && await booklet.isChecked());
    mark('earlier-save-keeps-the-next-draft-and-target');

    const unitItem = page.locator('[data-cy=comment-list-unit-comments]').filter({hasText: first});
    const bookItem = page.locator('[data-cy=comment-list-booklet-comments]').filter({hasText: next});
    const second = await saveWhile(page, test + '/review', async () => {
      const empty = nativeBrowserReply(page, 'GET', test + '/reviews');
      await page.locator('[data-cy=comment-toolbar-show-list]').click();
      assert.deepEqual(await (await empty).json(), []);
      await unitItem.waitFor();
      assert.equal(await bookItem.count(), 0);
    });
    assert.deepEqual([second.entry, second.reviewer, second.priority], [next, 'Zweiter', 1]);
    await bookItem.waitFor();
    assert.equal(await bookItem.count(), 1);
    assert.equal(await unitItem.count(), 1);
    mark('open-list-includes-late-save-without-reopening');

    await page.locator('[data-cy=comment-toolbar-new-comment]').click();
    await checkUnconfirmedSave(page, unit + '/review', '');
    await checkUnconfirmedSave(page, unit + '/review', 'Aktueller Entwurf');
    mark('unconfirmed-save-preserves-the-current-editor-without-reload');

    await checkImmediateSave(page, base, unit, token);
    mark('immediate-save-clears-priority-and-category-before-reuse');
  } finally {
    await page.close();
  }
}
