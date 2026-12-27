/** Self-contained so the same checked function runs in Node and Chromium. */
export async function compareExactRgba({source, candidate, expectedDifferenceRegions, closedStarter}) {
  const decode = async input => {
    if (typeof input !== 'string') return input;
    const image = new Image(); image.src = 'data:image/png;base64,' + input; await image.decode();
    const canvas = document.createElement('canvas'); canvas.width = image.width; canvas.height = image.height;
    const context = canvas.getContext('2d'); context.drawImage(image, 0, 0);
    return {width: canvas.width, height: canvas.height,
      data: context.getImageData(0, 0, canvas.width, canvas.height).data};
  };
  source = await decode(source); candidate = await decode(candidate);
  const images = [source, candidate];
  let accountPaint, menu;
  if (closedStarter) {
    menu = closedStarter.menu;
    const {left, top, right, bottom, radius} = menu;
    if (![left, top, right, bottom, radius].every(Number.isSafeInteger) || left < 0 || top < 0 ||
      right > source.width || bottom > source.height || radius < 0 || Math.min(right - left, bottom - top) <= 2 * radius) {
      throw Error('The measured account menu needs a complete, opaque body inside the viewport.');
    }
    images.push(await decode(closedStarter.source), await decode(closedStarter.candidate));
    accountPaint = {interior: 0, corner: 0, outside: 0, unexpected: 0};
  }
  for (const image of images) {
    if (!Number.isSafeInteger(image.width) || image.width <= 0 || !Number.isSafeInteger(image.height) || image.height <= 0 ||
      image.data.length !== image.width * image.height * 4) throw Error('A complete, nonempty RGBA viewport is required.');
    if (source.width !== image.width || source.height !== image.height) throw Error('The complete viewport dimensions must match Source.');
  }
  let differingPixels = 0, outsideExpectedRegions = 0, left = source.width, top = source.height, right = -1, bottom = -1;
  for (let index = 0; index < source.data.length; index += 4) {
    if (source.data[index] !== candidate.data[index] || source.data[index + 1] !== candidate.data[index + 1] ||
      source.data[index + 2] !== candidate.data[index + 2] || source.data[index + 3] !== candidate.data[index + 3]) {
      differingPixels++;
      const pixel = index / 4, x = pixel % source.width, y = Math.floor(pixel / source.width);
      if (accountPaint) {
        // A rounded corner is opaque only if the entire pixel lies inside
        // the radius. Keep all differences in the ordinary full-frame count.
        const dx = Math.max(0, menu.left + menu.radius - x, x + 1 - menu.right + menu.radius);
        const dy = Math.max(0, menu.top + menu.radius - y, y + 1 - menu.bottom + menu.radius);
        const location = x < menu.left || x >= menu.right || y < menu.top || y >= menu.bottom ? 'outside'
          : dx * dx + dy * dy > menu.radius * menu.radius ? 'corner' : 'interior';
        accountPaint[location]++;
        let unexpected = location === 'interior';
        // An identical translucent layer can attenuate an existing channel
        // difference but cannot create, reverse or amplify it.
        for (let channel = index; channel < index + 4; channel++) {
          const closed = images[2].data[channel] - images[3].data[channel];
          const open = source.data[channel] - candidate.data[channel];
          if (open < Math.min(0, closed) || open > Math.max(0, closed)) unexpected = true;
        }
        if (unexpected) accountPaint.unexpected++;
      }
      if (expectedDifferenceRegions && !expectedDifferenceRegions.some(region =>
        x >= region.left && x < region.right && y >= region.top && y < region.bottom)) outsideExpectedRegions++;
      left = Math.min(left, x); top = Math.min(top, y); right = Math.max(right, x); bottom = Math.max(bottom, y);
    }
  }
  const digest = async data => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new Uint8Array(data)))]
    .map(value => value.toString(16).padStart(2, '0')).join('');
  return {width: source.width, height: source.height, differingPixels,
    bounds: differingPixels ? {left, top, right: right + 1, bottom: bottom + 1} : null,
    sourcePixelSha256: await digest(source.data), rewritePixelSha256: await digest(candidate.data),
    ...(expectedDifferenceRegions ? {outsideExpectedRegions} : {}), ...(accountPaint ? {accountPaint} : {})};
}

/** Decode and compare in Chromium without copying full RGBA pages through IPC. */
export async function compareScreenshots(page, source, candidate, expectedDifferenceRegions, closedStarter) {
  return page.evaluate(compareExactRgba, {source: source.toString('base64'), candidate: candidate.toString('base64'),
    expectedDifferenceRegions, closedStarter});
}
