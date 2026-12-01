export function readLoginFooterVersion(page) {
  return page.locator('footer').evaluate(footer => {
    const label = footer.querySelector('.version-label');
    const range = document.createRange();
    range.selectNodeContents(label);
    const footerRect = footer.getBoundingClientRect();
    const text = range.getBoundingClientRect();
    return { value: label.textContent.trim(), bounds: text.toJSON(), footerBottom: footerRect.bottom,
      visible: text.width > 0 && text.left >= 0 && text.right <= innerWidth &&
        text.top >= footerRect.top && text.bottom <= footerRect.bottom };
  });
}

export function narrowLoginPaintRegions(source, rewrite, width) {
  const regions = [{left: 0, top: rewrite.headerBottom, right: width, bottom: rewrite.footerTop}];
  if (!rewrite.footerVersion) return regions;
  const oldVersion = source.footerVersion;
  const newVersion = rewrite.footerVersion;
  const before = oldVersion.bounds;
  const after = newVersion.bounds;
  // Only an upward move of the same clipped short label is allowed. Its glyph
  // can extend one pixel left of the measured text range in the pinned font.
  if (oldVersion.value === 'Version Rewrite' && oldVersion.value === newVersion.value &&
    before.bottom > oldVersion.footerBottom && newVersion.visible &&
    after.left === before.left && after.right === before.right && after.height === before.height && after.top < before.top) {
    regions.push({left: Math.floor(after.left) - 1, top: Math.floor(after.top),
      right: Math.ceil(after.right), bottom: Math.min(Math.ceil(before.bottom), newVersion.footerBottom)});
  }
  return regions;
}
