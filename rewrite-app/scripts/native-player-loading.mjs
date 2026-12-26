import assert from 'node:assert/strict';

// Keep the real Player request pending across viewport changes. The test
// must resume with the server's own Player and the same Test afterwards.
export async function checkPlayerLoading(page, start) {
  const original = page.viewportSize();
  const player = url => url.pathname.startsWith('/file/') && /\/owned-entry-player[^/]*\.html$/iu.test(url.pathname);
  const barrier = Promise.withResolvers();
  const overlay = page.locator('.loading-overlay');
  const progress = overlay.locator('tc-loading-progress');
  const heading = "Gleich geht's los!";
  const wait = async () => {
    try {
      await page.waitForRequest(request => player(new URL(request.url())));
      await progress.getByRole('heading', {name: heading, exact: true}).waitFor();
      assert.equal(await page.title(), 'IQB-Testcenter | Anmelden');
      assert.equal((await page.locator('[data-cy="header"] h1').innerText()).trim(), 'Anmelden');
      await progress.locator('img').evaluate(image => image.decode());
      await page.evaluate(() => document.fonts.ready.then(() => undefined));
      for (const [width, height] of [[1280, 800], [390, 844], [320, 568], [640, 320]]) {
        await page.setViewportSize({width, height});
        await progress.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
        const status = await progress.evaluate(element => {
          const viewport = element.parentElement.getBoundingClientRect();
          const bar = element.querySelector('[role=progressbar]');
          const outside = [...element.querySelectorAll('h2, img, mat-progress-bar, p')].filter(child => {
            const rect = child.getBoundingClientRect();
            return rect.width < 1 || rect.height < 1 || rect.top < viewport.top - 1 ||
              rect.bottom > viewport.bottom + 1 || rect.left < viewport.left - 1 || rect.right > viewport.right + 1;
          }).map(child => child.localName);
          return {
            outside,
            text: element.querySelector('p').textContent.trim(),
            value: bar.getAttribute('aria-valuenow')
          };
        });
        assert.deepEqual(status.outside, [], 'Loading content outside the visible area at ' + width + 'x' + height);
        assert.match(status.text, /^\d{1,2}%$/u);
        assert.equal(status.text, Math.round(Number(status.value)) + '%');
      }
      assert.equal(await progress.getByRole('progressbar', {name: heading, exact: true}).count(), 1);
    } finally {
      barrier.resolve();
      await page.setViewportSize(original);
    }
  };
  await page.route(player, async route => {
    await barrier.promise;
    await route.continue();
  }, {times: 1});
  const [, run] = await Promise.all([wait(), start()]);
  await overlay.waitFor({state: 'detached'});
  return run;
}
