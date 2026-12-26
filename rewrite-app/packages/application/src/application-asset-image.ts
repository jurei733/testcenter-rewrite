type BitmapMediaType = 'image/png' | 'image/jpeg' | 'image/webp';

// IQB checks the detected media type before asking for image dimensions.
// A recognizable container may still fail the subsequent header check.
function bitmapContainer(bytes: Buffer): BitmapMediaType | null {
  if (bytes.length >= 16 && bytes.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex')) &&
      bytes.readUInt32BE(8) === 13 && bytes.toString('latin1', 12, 16) === 'IHDR') return 'image/png';
  if (bytes.length >= 12 && bytes.toString('latin1', 0, 4) === 'RIFF' &&
      bytes.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
  if (bytes.length >= 4 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  return null;
}

/** Diagnostic for already rejected uploads on the original HTTP route.
 * The bounded sample covers the observed fileinfo cases. Only fixed labels
 * enter the response, independent of the client MIME header and filename.
 */
export function originalAssetRejectionMessage(bytes: Buffer): string {
  if (bitmapContainer(bytes)) return 'File is not a valid image';
  const type = rejectedFileType(bytes);
  return 'Invalid file type: `' + type + '`';
}

function rejectedFileType(bytes: Buffer): string {
  if (!bytes.length) return 'application/x-empty';
  if (bytes.length === 1) return 'application/octet-stream';
  const sample = bytes.subarray(0, 8192);
  const prefix = sample.toString('latin1');
  if (/^GIF8[79]a/.test(prefix)) return 'image/gif';
  if (prefix.startsWith('%PDF-')) return 'application/pdf';
  if (/[\x00-\x06\x0e-\x1a\x1c-\x1f\x7f]/.test(prefix)) return 'application/octet-stream';
  const text = sample.toString('utf8').trimStart();
  if (/^(?:<\?xml[^>]*>\s*)?<svg[\s/>]/i.test(text)) return 'image/svg+xml';
  if (/^<\?xml\s/i.test(text)) return 'text/xml';
  if (/^<(?:!doctype\s+html|html)[\s>]/i.test(text)) return 'text/html';
  if (sample.length === bytes.length && (text.startsWith('{') || text.startsWith('['))) {
    try { JSON.parse(text); return 'application/json'; } catch { /* ordinary text */ }
  }
  return 'text/plain';
}

/** Source uses fileinfo and getimagesize, rather than the client's MIME label.
 * Read only their bounded header surface; this is not whole-image decoding.
 * The actual PHP/HTTP counterexamples are pinned in native-application-asset-image-http.
 */
export function applicationAssetImageType(bytes: Buffer): BitmapMediaType | null {
  const container = bitmapContainer(bytes);
  if (container === 'image/png') return bytes.length >= 25 ? container : null;
  if (container === 'image/webp') {
    return bytes.length >= 30 && bytes.toString('latin1', 12, 15) === 'VP8' &&
      [0x20, 0x4c, 0x58].includes(bytes[15]!) ? container : null;
  }
  if (container !== 'image/jpeg') return null;
  let offset = 3;
  const frames = new Set([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf]);
  while (offset < bytes.length) {
    while (offset < bytes.length && bytes[offset] === 0xff) offset++;
    if (offset === bytes.length) return null;
    const marker = bytes[offset++]!;
    // Source's header reader acknowledges the first SOF even if later fields
    // are truncated or dimensions are zero. Do not substitute a full decoder.
    if (frames.has(marker)) return 'image/jpeg';
    if (marker === 0xda || marker === 0xd9 || offset + 2 > bytes.length) return null;
    const length = bytes.readUInt16BE(offset);
    if (length < 2) return null;
    offset += length;
    while (offset < bytes.length && bytes[offset] !== 0xff) offset++;
    offset++;
  }
  return null;
}
