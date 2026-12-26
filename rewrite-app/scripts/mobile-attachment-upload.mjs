import assert from 'node:assert/strict';
import { join } from 'node:path';
import { matchRow, onWire, pathFor } from './native-attachment-smoke-fixture.mjs';

async function inView(page, selector) {
  await page.waitForFunction(query => {
    const element = document.querySelector(query);
    if (!element) return false;
    const rect = element.getBoundingClientRect();
    const center = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
    return rect.left >= 0 && rect.right <= innerWidth && rect.top >= 0 && rect.bottom <= innerHeight &&
      rect.width > 0 && rect.height > 0 && element.contains(center);
  }, selector, { timeout: 5000 });
}

// The desktop upload and reload have already proved the original file.
// Scan it again from the same real device and require a separate confirmation.
export async function verifyMobileAttachmentUpload({ page, base, route, target, readRows, artifacts }) {
  const before = await readRows();
  const old = matchRow(before, target.variableId);
  assert.equal(old.attachmentFileIds.length, 1);
  const uploadPath = pathFor(target, 'file');
  const posts = [];
  const countPost = request => {
    if (request.method() === 'POST' && new URL(request.url()).pathname === uploadPath) posts.push(request);
  };
  page.on('request', countPost);
  await page.setViewportSize({width: 390, height: 844});
  await page.goto(base + route + '/capture-image', {waitUntil: 'domcontentloaded'});
  const lookup = onWire(page, 'GET', pathFor(target, 'data'));
  await page.locator('#startAttachmentCameraButton').click();
  assert.equal((await lookup).status(), 200);
  const preview = page.locator('#attachmentCapturePreview');
  await preview.waitFor();
  const review = page.getByRole('button', {name: 'Aufnahme prüfen', exact: true});
  await review.waitFor({timeout: 5000});
  const widths = [];
  for (const [width, height] of [[320,760],[667,375],[768,960],[900,640],[390,844]]) {
    await page.setViewportSize({width, height});
    await inView(page, '#reviewAttachmentCaptureButton');
    await inView(page, '#attachmentCapturePreview');
    const action = await review.boundingBox();
    const frame = await preview.boundingBox();
    assert.ok(action.y + action.height <= frame.y, 'The review button must not cover the image');
    widths.push(width);
  }
  await page.screenshot({path:join(artifacts,'mobile-review.png')});
  await review.press('Enter');
  const uploadSelector = '#uploadCapturedAttachmentButton';
  const upload = page.locator(uploadSelector);
  await inView(page, uploadSelector);
  assert.equal(posts.length, 0, 'Reviewing the photo cannot submit it');
  const original = await preview.getAttribute('src');
  assert.ok(original);
  const expected = Buffer.from(await preview.evaluate(async image =>
    [...new Uint8Array(await (await fetch(image.src)).arrayBuffer())]));
  // Only the first POST fails. Both the retry and the subsequent download
  // use the actual API and the unmodified SQLite workspace.
  const failed = onWire(page, 'POST', uploadPath);
  await page.route(base + uploadPath, handler => handler.fulfill({status:503,body:''}), {times:1});
  await upload.click();
  assert.equal((await failed).status(), 503);
  const errorSelector = 'mat-sidenav [role="alert"]';
  await inView(page, errorSelector);
  assert.match(await page.locator(errorSelector).innerText(), /Anhangsanfrage ist fehlgeschlagen/u);
  await inView(page, uploadSelector);
  assert.equal(await preview.getAttribute('src'), original);
  assert.equal(posts.length, 1);
  assert.deepEqual(await readRows(), before);
  await page.screenshot({path:join(artifacts,'mobile-upload-failed.png')});

  const success = onWire(page, 'POST', uploadPath);
  await upload.click();
  assert.equal((await success).status(), 201);
  await inView(page, '#attachmentCaptureUploadStatus');
  assert.equal(await page.locator('#attachmentCaptureUploadStatus').innerText(), 'Anhang hochgeladen.');
  await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === 'Einstellungen');
  assert.equal(await page.locator(errorSelector).count(), 0);
  assert.equal(await upload.isVisible(), false);
  await page.screenshot({path:join(artifacts,'mobile-upload-receipt.png')});
  const after = await readRows();
  const saved = matchRow(after, target.variableId);
  assert.equal(saved.attachmentId, old.attachmentId);
  assert.equal(saved.attachmentFileIds.length, 2);
  assert.ok(saved.attachmentFileIds.includes(old.attachmentFileIds[0]));
  const id = saved.attachmentFileIds.find(file => !old.attachmentFileIds.includes(file));
  assert.ok(id);
  assert.deepEqual(after.filter(r => r.attachmentId !== saved.attachmentId),
    before.filter(r => r.attachmentId !== saved.attachmentId));
  await page.getByRole('button', {name:'Einstellungen',exact:true}).press('Enter');
  await page.locator('#backToAttachmentManager').click();
  await page.waitForURL(url => url.pathname === route + '/attachment-overview');
  page.off('request', countPost);
  assert.equal(posts.length, 2, 'Only the failed request and explicit retry are allowed');
  return {id, expected, widths};
}
