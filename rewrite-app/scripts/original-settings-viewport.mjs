import assert from 'node:assert/strict';

export function settingsTabClipped({activeTab}) {
  const {label, left, right, viewport} = activeTab;
  assert.equal(label, 'Einstellungen');
  assert.ok(left < right && viewport.left < viewport.right);
  return left < viewport.left || right > viewport.right;
}

// Keep the initial comparison even when Source needs one press on its
// pagination arrow to show the selected tab. No Rewrite pixels in the
// navigation bar are exempt from the comparison with the visible Source.
export function qualifySettingsViewport(comparison) {
  const {source, rewrite} = comparison.geometry;
  if (comparison.width !== 390) {
    assert.equal(comparison.differingPixels, 0, 'The full settings viewport must match Source at desktop width.');
    return {mode: 'exact'};
  }
  const before = source.readability, after = rewrite.readability;
  assert.equal(settingsTabClipped(after), false, 'The selected settings label must fit in the tab strip.');
  assert.deepEqual(after.content, before.content, 'Responsive settings must preserve text, controls and saved values.');
  assert.equal(after.pageWidth, comparison.width, 'Responsive settings must not scroll horizontally.');
  assert.deepEqual(after.clipped, [], 'Every label, control and header title must fit on narrow screens.');
  if (!comparison.differingPixels) return {mode: 'exact'};
  assert.ok(before.clipped.length, 'A responsive difference requires actual clipping in the Original.');

  const clipped = settingsTabClipped(before);
  if (clipped) {
    const paged = comparison.pagedSource;
    assert.ok(paged, 'A clipped label requires another actual Source capture after paging.');
    assert.deepEqual(paged.geometry.readability.activeTab, after.activeTab);
    // At the bottom the inner tabs move with the reflowed form. Only the
    // outer navigation strip has a fixed position above the panel.
    const navigation = view => view.tabs.filter(tab => tab.inNav);
    assert.equal(navigation(rewrite).length, 3);
    assert.deepEqual(navigation(paged.geometry), navigation(rewrite), 'The top tabs must match the paged Original.');
    assert.deepEqual(paged.geometry.readability.content, before.content);
    assert.equal(paged.fromInitial.outsideExpectedRegions, 0, 'Paging must change only the Original tab bar.');
    assert.equal(paged.fromInitial.differingPixels, comparison.outsideExpectedRegions,
      'Every extra difference must be accounted for by paging the Original.');
    assert.equal(paged.toRewrite.outsideExpectedRegions, 0,
      'The visible Original tab bar and all other pixels outside the title and panel must match.');
  } else {
    assert.equal(comparison.outsideExpectedRegions, 0, 'Settings must preserve pixels outside the adjusted title and panel.');
  }
  return {mode: 'responsive', originalClipping: before.clipped, originalTabClipped: clipped};
}
