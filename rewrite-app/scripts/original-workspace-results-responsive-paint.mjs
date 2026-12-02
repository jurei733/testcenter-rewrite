/** Align the known title change and, for Results only, account for its measured widgets. */
export async function inspectResponsiveResultsPaint({source, candidate, sourceLayout, rewriteLayout, headerOnly=false}) {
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
 if (width <= 0 || height <= 0 || !valid(source) || !valid(candidate)) throw Error('Complete equal-sized workspace viewports required.');

 const inside = (box, x, y) => x >= Math.floor(box.left) && x < Math.ceil(box.right) &&
  y >= Math.floor(box.top) && y < Math.ceil(box.bottom);
 const layouts = [sourceLayout, rewriteLayout];
 const boundsArePresent = box => box && ['left','right','top','bottom'].every(key => Number.isFinite(box[key])) &&
  box.left < box.right && box.top < box.bottom;
 if (!layouts.every(layout => layout && ['header','title','account','logo'].every(key => boundsArePresent(layout[key])))) {
  return {qualified:false, reason:'Missing rendered workspace header geometry'};
 }
 const [original, rewrite] = layouts;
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

 const expectedActions = ['download-responses','download-logs','download-comments-newFormat','download-comments','delete-files'];
 function actionElevation(shadow) {
  if (shadow === 'none') return {horizontal:0, above:0, below:0};
  if (typeof shadow !== 'string') return null;
  const lengths = shadow.replace(/rgba?\([^)]*\)/g,'').split(',')
   .map(layer => layer.trim().replace(/\s+/g,' ')).join(',');
  if (lengths === '0px 0px 0px 0px,0px 0px 0px 0px,0px 0px 0px 0px') return {horizontal:0, above:0, below:0};
  // Angular Material M3 level-one raised button. The ambient layer extends 3px sideways and 2px/4px vertically.
  if (lengths === '0px 2px 1px -1px,0px 1px 1px 0px,0px 1px 3px 0px') return {horizontal:3, above:2, below:4};
  return null;
 }
 function actionRegions(layout) {
  const clip = layout.panelClip;
  const overflowClips = value => ['auto','scroll','hidden','clip'].includes(value);
  if (!boundsArePresent(clip) || !overflowClips(clip.overflowX) || !overflowClips(clip.overflowY) ||
      !Array.isArray(layout.actions) || layout.actions.length !== expectedActions.length) return null;
  const regions = [];
  for (const [index, control] of layout.actions.entries()) {
   const {box, content} = control;
   const elevation = actionElevation(control.shadow);
   if (control.action !== expectedActions[index] || !boundsArePresent(box) || !elevation ||
       box.top < layout.toolbar.top || box.bottom > layout.toolbar.bottom ||
       !Array.isArray(content) || !content.every(boundsArePresent)) return null;
   // The Original label can wrap above the raised button. Include its measured text and icon separately.
   const raised = {left:box.left-elevation.horizontal, right:box.right+elevation.horizontal,
    top:box.top-elevation.above, bottom:box.bottom+elevation.below};
   for (const paint of [raised,...content]) {
    const visible = {left:Math.max(paint.left,clip.left), right:Math.min(paint.right,clip.right),
     top:Math.max(paint.top,clip.top), bottom:Math.min(paint.bottom,clip.bottom)};
    if (boundsArePresent(visible)) regions.push(visible);
   }
  }
  return regions;
 }
 function scrollbarRegions(layout) {
  const areas = layout.horizontalScrollAreas;
  if (!areas?.panel || !('table' in areas)) return null;
  const regions = [];
  for (const [area, slot] of [[areas.panel,layout.panelClip],[areas.table,layout.table]]) {
   if (area === null) continue;
   if (!area) return null;
   const {client,innerBottom,overflowX,scrollWidth} = area;
   if (!boundsArePresent(client) || !['left','right','top','bottom'].every(key => client[key] === slot[key]) ||
       !Number.isFinite(innerBottom) || innerBottom < client.bottom || innerBottom > height ||
       !Number.isInteger(scrollWidth) || scrollWidth < client.right-client.left) return null;
   // Classic scrollbars take their own space between the client edge and the
   // inner border. Overlay scrollbars leave no separate strip in this capture.
   if (innerBottom === client.bottom) continue;
   if (!['auto','scroll'].includes(overflowX) || scrollWidth <= client.right-client.left) return null;
   regions.push({left:client.left,right:client.right,top:client.bottom,bottom:innerBottom});
  }
  return regions;
 }
 let sourceWidgets=[],rewriteWidgets=[];
 if (!headerOnly) {
  if (!layouts.every(layout => boundsArePresent(layout.table) && boundsArePresent(layout.toolbar) &&
       layout.table.left >= 0 && layout.table.right <= width && layout.table.top >= layout.header.bottom &&
       layout.table.bottom <= height && layout.toolbar.top >= layout.header.bottom && layout.toolbar.bottom <= layout.table.top) ||
      original.table.left !== rewrite.table.left || original.table.right !== rewrite.table.right) {
   return {qualified:false, reason:'Results toolbar and table do not occupy the same bounded content slot'};
  }
  const [sourceActions,rewriteActions] = layouts.map(actionRegions);
  if (!sourceActions || !rewriteActions) {
   return {qualified:false, reason:'Missing verified Results action bounds, clipping or Material elevation'};
  }
  const [sourceScrollbars,rewriteScrollbars] = layouts.map(scrollbarRegions);
  if (!sourceScrollbars || !rewriteScrollbars) {
   return {qualified:false, reason:'Missing verified native horizontal scrollbar geometry'};
  }
  sourceWidgets = [...sourceActions,...sourceScrollbars,original.table];
  rewriteWidgets = [...rewriteActions,...rewriteScrollbars,rewrite.table];
 }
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
