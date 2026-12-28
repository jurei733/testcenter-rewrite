import assert from 'node:assert/strict';
import QRCode from 'qrcode';

export async function observeRealCamera(view) {
  // Read native video events and the rendered scan frame without substituting a
  // device, affecting the scanner or delaying a decoded frame.
  await view.evaluate(() => {
    const video = document.querySelector('#attachmentCaptureVideo');
    const probe = (window.ownedAttachmentCamera = { streams: [], frames: [] });
    video.addEventListener('loadedmetadata', () => {
      const stream = video.srcObject;
      if (!(stream instanceof MediaStream)) return;
      probe.streams.push({
        stream,
        width: video.videoWidth,
        height: video.videoHeight,
        labels: stream.getVideoTracks().map((track) => track.label)
      });
    });
    const cameraStage = video.closest('.camera-stage');
    const record = () => {
      const frame = cameraStage.querySelector('.scan-frame');
      if (!frame?.style.left) return;
      const current = { left: frame.style.left, videoTransform: video.style.transform };
      if (
        !probe.frames.some(
          (item) => item.left === current.left && item.videoTransform === current.videoTransform
        )
      )
        probe.frames.push(current);
    };
    const changes = new MutationObserver(record);
    changes.observe(cameraStage, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['style', 'class']
    });
    probe.finish = () => {
      record();
      changes.disconnect();
      return {
        streams: probe.streams.map(({ stream, width, height, labels }) => ({
          width,
          height,
          labels,
          stopped: stream.getTracks().every((track) => track.readyState === 'ended')
        })),
        scanFramePositions: probe.frames
      };
    };
  });
}
export async function verifyCapturedPrintedQr(preview, code) {
  const { modules } = QRCode.create(code, { errorCorrectionLevel: 'M' });
  const samples = await preview.evaluate(
    ({ naturalWidth: width, naturalHeight: height }, pattern) => {
      const image = document.querySelector('#attachmentCapturePreview');
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext('2d');
      context.drawImage(image, 0, 0);
      const pixels = context.getImageData(0, 0, width, height).data;
      const offset = Math.round((20 * height) / 297),
        square = Math.round((40 * height) / 297),
        margin = 4;
      let errors = 0;
      for (let row = 0; row < pattern.size; row++)
        for (let column = 0; column < pattern.size; column++) {
          const x =
            offset + Math.floor(((column + margin + 0.5) * square) / (pattern.size + margin * 2));
          const y = offset + Math.floor(((row + margin + 0.5) * square) / (pattern.size + margin * 2));
          const pixel = (y * width + x) * 4;
          const dark = pixels[pixel] + pixels[pixel + 1] + pixels[pixel + 2] < 3 * 128;
          if (dark !== Boolean(pattern.data[row * pattern.size + column])) errors++;
        }
      return { width, height, qrModules: pattern.size ** 2, mismatches: errors };
    },
    { size: modules.size, data: Array.from(modules.data) }
  );
  assert.ok(
    samples.height > 0 && Math.abs(samples.width - (samples.height * 210) / 297) <= 1,
    'The captured camera frame must use the A4 page crop.'
  );
  assert.equal(
    samples.mismatches,
    0,
    'The real camera canvas must contain the printed target QR at the expected side of the crop.'
  );
  return samples;
}
