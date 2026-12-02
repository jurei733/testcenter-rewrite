/** Measure only the named Results surfaces. Keep the unaligned viewport comparison separately. */
export async function inspectResponsiveResultsPaint({source, candidate, sourceLayout, rewriteLayout}) {
 const decode = async input => {
  if (typeof input !== 'string') return input;
  const image = new Image();
  image.src = 'data:image/png;base64,' + input;
  await image.decode();
  const canvas = document.createElement('canvas');
  canvas.width = image.width;
  canvas.height = image.height;
  const context = canvas.getContext('2d');
  context.drawImage(image, 0, 0);
  return {width:canvas.width, height:canvas.height,
   data:context.getImageData(0, 0, canvas.width, canvas.height).data};
 };
 [source, candidate] = await Promise.all([decode(source), decode(candidate)]);
 const {width, height} = source;
 const valid = image => image.width === width && image.height === height && image.data.length === width * height * 4;
 if (width <= 0 || height <= 0 || !valid(source) || !valid(candidate)) throw Error('Complete equal-sized Results viewports required.');

 const inside = (box, x, y) => x >= Math.floor(box.left) && x < Math.ceil(box.right) &&
  y >= Math.floor(box.top) && y < Math.ceil(box.bottom);
 const layouts = [sourceLayout, rewriteLayout];
 const boundsArePresent = box => box && ['left','right','top','bottom'].every(key => Number.isFinite(box[key])) &&
  box.left < box.right && box.top < box.bottom;
 if (!layouts.every(layout => layout && ['header','title','account','logo','toolbar','table'].every(key => boundsArePresent(layout[key])))) {
  return {qualified:false, reason:'Missing rendered header, Results toolbar or table geometry'};
 }
 const [original, rewrite] = layouts;
 if (original.table.left !== rewrite.table.left || original.table.right !== rewrite.table.right ||
     !layouts.every(layout => layout.table.left >= 0 && layout.table.right <= width &&
      layout.table.top >= layout.header.bottom && layout.table.bottom <= height &&
      layout.toolbar.top >= layout.header.bottom && layout.toolbar.bottom <= layout.table.top)) {
  return {qualified:false, reason:'Results toolbar and table do not occupy the same bounded content slot'};
 }
 const oldHeaderBottom = original.header.bottom;
 const newHeaderBottom = rewrite.header.bottom;
 const offset = newHeaderBottom - oldHeaderBottom;
 const titleMisfit = original.title.left < original.account.right || original.title.right > original.logo.left;
 const titleFits = rewrite.title.left >= rewrite.account.right && rewrite.title.right <= rewrite.logo.left &&
  rewrite.title.top >= rewrite.header.top && rewrite.title.bottom <= rewrite.header.bottom;
 const knownTitleImprovement = oldHeaderBottom === 56 && newHeaderBottom === 64 &&
  original.header.top === 0 && rewrite.header.top === 0 &&
  original.header.left === 0 && rewrite.header.left === 0 && original.header.right === width && rewrite.header.right === width &&
  original.titleText === rewrite.titleText && titleMisfit && titleFits;
 if (offset !== 0 && !knownTitleImprovement) {
  return {qualified:false, reason:'Workspace header height does not match the known mobile title improvement', offset};
 }

 function widgetRegions(layout) {
  // Keep the Material action shadows with the toolbar. The table scrollport clips its descendants.
  return [{left:layout.table.left, right:layout.table.right, top:layout.toolbar.top - 3, bottom:layout.toolbar.bottom + 3},
   layout.table];
 }
 const sourceWidgets = widgetRegions(original);
 const rewriteWidgets = widgetRegions(rewrite);
 const exact = {comparedPixels:0, differingPixels:0, bounds:null};
 function compare(x, sourceY, rewriteY, reportY = sourceY) {
  exact.comparedPixels++;
  const left = (sourceY * width + x) * 4;
  const right = (rewriteY * width + x) * 4;
  if (source.data[left] === candidate.data[right] && source.data[left + 1] === candidate.data[right + 1] &&
      source.data[left + 2] === candidate.data[right + 2] && source.data[left + 3] === candidate.data[right + 3]) return;
  exact.differingPixels++;
  const box = exact.bounds;
  exact.bounds = box ? {left:Math.min(box.left,x), top:Math.min(box.top,reportY),
   right:Math.max(box.right,x+1), bottom:Math.max(box.bottom,reportY+1)} :
   {left:x, top:reportY, right:x+1, bottom:reportY+1};
 }
 for (let y = 0; y < height; y++) {
  for (let x = 0; x < width; x++) {
   if (knownTitleImprovement && y < oldHeaderBottom) {
    // Both toolbar controls are vertically centered in the taller toolbar. Exclude only the title glyph area.
    const translated = y + offset / 2;
    if (!inside(original.title,x,y) && !inside(rewrite.title,x,translated)) compare(x,y,translated);
    continue;
   }
   // The final Source rows have no translated counterpart. Require those rows to match the unshifted tail.
   const translated = y + offset < height ? y + offset : y;
   if (!sourceWidgets.some(box => inside(box,x,y)) && !rewriteWidgets.some(box => inside(box,x,translated))) {
    compare(x,y,translated);
   }
  }
 }
 if (knownTitleImprovement) {
  // Compare the new top and bottom padding to the existing edge paint, without dropping any new row.
  for (let x = 0; x < width; x++) for (let y = 0; y < offset / 2; y++) {
   compare(x,0,y,y);
   compare(x,oldHeaderBottom-1,newHeaderBottom-1-y,newHeaderBottom-1-y);
  }
 }
 return {qualified:true, offset, knownTitleImprovement, sourceWidgets, rewriteWidgets, outsideWidgets:exact};
}
