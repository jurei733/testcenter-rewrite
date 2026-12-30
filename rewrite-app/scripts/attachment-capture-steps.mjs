import assert from 'node:assert/strict';
import { onWire, pathFor } from './native-attachment-smoke-fixture.mjs';
import { captureRoute, overview, overviewRoute, sidebar } from './attachment-manager-view.mjs';

export function attachmentCaptureSteps(manager) {
  async function goCapture(view) {
    await sidebar(view).getByRole('link', { name: 'Seite aufnehmen', exact: true }).click();
    await view.waitForURL((url) => url.pathname === captureRoute(manager));
    await view.locator('#startAttachmentCameraButton').waitFor();
  }
  async function showOptions(view) {
    const summary = view.getByText('Weitere Aufnahmeoptionen', { exact: true });
    if (!(await summary.evaluate((element) => element.parentElement.open))) await summary.click();
    await view.locator('#attachmentCaptureCode').waitFor();
  }
  async function resolveTarget(view, id, status) {
    const pending = onWire(view, 'GET', '/attachment/' + encodeURIComponent(id) + '/data');
    await view.locator('#attachmentCaptureCode').fill(id);
    await view.locator('#resolveAttachmentCodeButton:enabled').click();
    assert.equal((await pending).status(), status);
  }
  async function scan(view, bytes, id) {
    const pending = onWire(view, 'GET', '/attachment/' + encodeURIComponent(id) + '/data');
    await view
      .locator('#attachmentQrImageInput')
      .setInputFiles({ name: 'owned-code.png', mimeType: 'image/png', buffer: bytes });
    assert.equal((await pending).status(), 200);
    await view
      .locator('#attachmentCaptureTarget')
      .getByText(manager.personLabel, { exact: false })
      .waitFor();
    await view.locator('#attachmentQrImageInput:enabled').waitFor();
  }
  async function upload(view, token, item) {
    const pending = onWire(view, 'POST', pathFor(item, 'file'));
    await view.locator('#uploadCapturedAttachmentButton:enabled').click();
    const reply = await pending;
    assert.equal(reply.status(), 201);
    assert.equal(await reply.request().headerValue('AuthToken'), token);
    assert.match(
      (await reply.request().headerValue('Content-Type')) ?? '',
      /^multipart\/form-data; boundary=/u
    );
    await view.getByText('Anhang hochgeladen.', { exact: true }).waitFor();
    assert.equal(await view.locator('#attachmentCapturePreview,#attachmentCaptureTarget').count(), 0);
  }
  async function backToOverview(view) {
    await view.locator('#backToAttachmentManager').click();
    await view.waitForURL((url) => url.pathname === overviewRoute(manager));
    await overview(view).locator('tr[mat-row]').last().waitFor();
  }
  async function waitForOwnedCamera(view) {
    await view.waitForFunction(() => {
      const video = document.querySelector('#attachmentCaptureVideo');
      return (
        video?.videoWidth > 0 &&
        video.srcObject?.getVideoTracks().some((track) => track.readyState === 'live')
      );
    });
  }
  async function verifyEncodingTeardown(view, qr) {
    await goCapture(view);
    await showOptions(view);
    await scan(view, qr, manager.photo.attachmentId);
    await view.locator('#startAttachmentCameraButton:enabled').click();
    await waitForOwnedCamera(view);
    const stream = await view
      .locator('#attachmentCaptureVideo')
      .evaluateHandle((video) => video.srcObject);
    try {
      await view.evaluate(() => {
        const canvas = document.querySelector('app-native-attachment-capture canvas');
        const encode = canvas.toBlob;
        canvas.toBlob = function (callback, ...args) {
          encode.call(
            this,
            (blob) => {
              window.releaseOwnedAttachmentEncoding = () => {
                canvas.toBlob = encode;
                callback(blob);
                delete window.releaseOwnedAttachmentEncoding;
              };
            },
            ...args
          );
        };
      });
      await view.locator('#captureAttachmentFrameButton:enabled').click();
      await view.waitForFunction(() => typeof window.releaseOwnedAttachmentEncoding === 'function');
      await backToOverview(view);
      assert.ok(
        await stream.evaluate((media) =>
          media.getTracks().every((track) => track.readyState === 'ended')
        )
      );
      await view.evaluate(() => window.releaseOwnedAttachmentEncoding());
      await goCapture(view);
      assert.equal(await view.locator('#attachmentCaptureTarget,#attachmentCapturePreview').count(), 0);
      await backToOverview(view);
    } finally {
      await stream.dispose();
    }
  }

  return {
    goCapture,
    showOptions,
    resolveTarget,
    scan,
    upload,
    backToOverview,
    waitForOwnedCamera,
    verifyEncodingTeardown
  };
}
