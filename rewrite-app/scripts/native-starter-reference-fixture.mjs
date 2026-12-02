import assert from 'node:assert/strict';
import {nativeFixtureXml} from './native-participant-browser-fixture.mjs';
import {waitForStarterScrollReadiness} from './starter-scroll-ready.mjs';
import {compareScreenshots} from './exact-rgba-comparison.mjs';

const xmlText = value => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
export const starterReferenceBooklet = index => 'REFERENCE-' + index;

export async function uploadStarterReferenceBooklets(api, workspace, labels) {
  const upload = async (fileName, sourceDocument, mediaType = 'application/xml') => {
    const result = await api(workspace + '/files', {fileName, sourceDocument, mediaType});
    assert.equal(result.sourcePackage?.status, 'accepted', JSON.stringify(result.importJob?.diagnostics));
  };
  await upload('reference-player-1.2.html', `<!doctype html><html>
    <script type="application/ld+json">{"$schema":"https://raw.githubusercontent.com/verona-interfaces/metadata/master/verona-module-metadata.json","id":"reference-player","version":"1.2.3","specVersion":"6.0","metadataVersion":"2.0","type":"player","name":[{"lang":"en","value":"Owned reference player"}]}</script>
    <body>Owned reference player</body></html>`, 'text/html');
  await upload('reference-unit.xml', nativeFixtureXml('Unit', 'unit-xml/17.6',
    '<Metadata><Id>REFERENCE-UNIT</Id><Label>Owned reference unit</Label></Metadata>' +
    '<Definition player="reference-player@1.2.3">Owned reference definition</Definition>'));
  for (const [index, label] of labels.entries()) {
    const id = starterReferenceBooklet(index);
    await upload(id + '.xml', nativeFixtureXml('Booklet', 'testcenter-booklet-xml/18.0',
      '<Metadata><Id>' + id + '</Id><Label>' + xmlText(label) + '</Label></Metadata>' +
      '<Units><Unit id="REFERENCE-UNIT" label="Owned reference unit"/></Units>'));
  }
}

export async function prepareMixedStarterReference(base, loginName) {
  const request = async (method, path, status, token, body) => {
    const response = await fetch(base + path, {method, headers: {
      ...(token ? {AuthToken: token} : {}),
      ...(body === undefined ? {} : {'Content-Type': 'application/json'}),
    }, ...(body === undefined ? {} : {body: JSON.stringify(body)})});
    const text = await response.text();
    assert.equal(response.status, status, method + ' ' + path + ': ' + text.slice(0, 360));
    return text;
  };
  const identity = JSON.parse(await request('PUT', '/session/login', 200, '', {name: loginName, password: ''}));
  assert.equal(identity.loginName, loginName);
  for (const index of [1, 0]) {
    const id = await request('PUT', '/test', 201, identity.token, {bookletName: starterReferenceBooklet(index)});
    assert.match(id, /^[1-9][0-9]*$/u);
    await request('GET', '/test/' + id, 200, identity.token);
    if (index === 1) {
      await request('PATCH', '/test/' + id + '/lock', 200, identity.token,
        {timeStamp: 1, message: 'Owned reference completion'});
    }
  }
}

export function measureStarterHorizontalLayout(starter) {
  return starter.evaluate(element => {
    const active = '.intro, .cards, mat-card, mat-card-header, .intro img, tc-alert, button';
    const measures = [...element.querySelectorAll(active)].map(node => {
      const {left, right, top, width, height} = node.getBoundingClientRect();
      return {tag: node.tagName, left, right, top, width, height,
        clientWidth: node.clientWidth, scrollWidth: node.scrollWidth};
    }).filter(node => node.width > 0 && node.height > 0);
    const outlet = element.closest('.native-login-outlet');
    let verticalScrollbar = null;
    if (outlet) {
      const box = outlet.getBoundingClientRect(), style = getComputedStyle(outlet);
      verticalScrollbar = {
        left: box.left + outlet.clientLeft + outlet.clientWidth,
        right: box.right - parseFloat(style.borderRightWidth),
        top: box.top + outlet.clientTop,
        bottom: box.top + outlet.clientTop + outlet.clientHeight,
        overflowY: style.overflowY,
        clientHeight: outlet.clientHeight,
        scrollHeight: outlet.scrollHeight,
      };
    }
    return {
      viewportWidth: innerWidth,
      viewportHeight: innerHeight,
      pageWidth: document.documentElement.scrollWidth,
      headerBottom: document.querySelector('[data-cy="header"]')?.getBoundingClientRect().bottom,
      verticalScrollbar,
      text: [...element.querySelectorAll('.intro, .cards, tc-alert, .button-box')]
        .map(node => node.innerText).join(' ').replace(/\s+/gu, ' ').trim(),
      measures,
    };
  });
}

export async function settlePairedStarterScroll(page, selector) {
  try {
    return await waitForStarterScrollReadiness(page, selector, {timeout: 3000});
  } catch (error) {
    const sample = error.starterScrollEvidence?.observation?.last;
    const viewport = page.viewportSize();
    if (error.name !== 'TimeoutError' || !sample?.sentinelPresent || !viewport) throw error;
    // The Original sometimes retains its initial pre-claims intersection. A
    // reversible viewport change asks its real observer to sample both states.
    const height = sample.sentinelIntersecting
      ? Math.max(50, Math.min(viewport.height - 32, Math.floor(sample.box.top) - 16))
      : Math.max(viewport.height + 32, Math.ceil(sample.box.bottom) + 16);
    if (height === viewport.height || height > 4096) throw error;
    try {
      await page.setViewportSize({...viewport,height});
      await waitForStarterScrollReadiness(page, selector);
    } finally {
      await page.setViewportSize(viewport);
    }
    return waitForStarterScrollReadiness(page, selector);
  }
}

export function starterResponsiveRegions(source, rewrite) {
  const {viewportWidth:width,viewportHeight:height} = source;
  const headerBottom = Math.ceil(Math.max(source.headerBottom,rewrite.headerBottom));
  const contentTop = Math.floor(Math.min(...source.measures.map(node => node.top), ...rewrite.measures.map(node => node.top)));
  const regions = [{left:0,top:Math.max(headerBottom,contentTop),right:width,bottom:height}];
  const rail = rewrite.verticalScrollbar;
  // The classic vertical scrollbar reserves space only after the actual header.
  // The surrounding margin and the entire header still compare pixel-for-pixel.
  if (rail && ['auto','scroll'].includes(rail.overflowY) && rail.scrollHeight>rail.clientHeight &&
      [rail.left,rail.right,rail.top,rail.bottom].every(Number.isFinite) &&
      rail.right===width && rail.left>=0 && rail.left<rail.right && rail.top>=headerBottom && rail.bottom>rail.top) {
    regions.push({left:Math.ceil(rail.left),right:rail.right,top:Math.ceil(rail.top),bottom:Math.min(height,Math.floor(rail.bottom))});
  }
  return regions;
}

export async function compareStarterViewport(page, sourceBytes, rewriteBytes, source, rewrite) {
  const comparison = await compareScreenshots(page,sourceBytes,rewriteBytes,starterResponsiveRegions(source,rewrite));
  return {...comparison,qualification:qualifyStarterViewport(comparison,source,rewrite)};
}

export function qualifyStarterViewport(comparison, source, rewrite) {
  if (comparison.differingPixels === 0) return {mode: 'exact'};
  const outsideViewport = (node, width) => node.left < -0.5 || node.right > width + 0.5;
  assert.equal(rewrite.viewportWidth, source.viewportWidth);
  assert.equal(rewrite.viewportHeight, source.viewportHeight);
  assert.ok(source.viewportWidth < 684 &&
    source.measures.some(node => outsideViewport(node, source.viewportWidth)),
    'Starter pixels may differ only where the Original clips content on a narrow viewport.');
  assert.equal(rewrite.pageWidth, rewrite.viewportWidth, 'The narrow Starter must not scroll horizontally.');
  assert.equal(rewrite.text, source.text, 'The responsive layout must retain every Starter label and control.');
  for (const node of rewrite.measures) {
    assert.ok(!outsideViewport(node, rewrite.viewportWidth) && node.scrollWidth <= node.clientWidth + 1,
      'The responsive Starter must fit each visible control and text region: ' + JSON.stringify(node));
  }
  assert.ok(source.headerBottom>0 && source.headerBottom===rewrite.headerBottom,
    'The responsive change must not alter the header geometry.');
  assert.equal(comparison.outsideExpectedRegions,0,'The responsive change must not alter the header or paint outside the measured content and scrollbar.');
  return {mode: 'responsive', source, rewrite};
}
