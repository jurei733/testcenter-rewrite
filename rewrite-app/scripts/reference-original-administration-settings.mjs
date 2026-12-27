import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createServer} from 'node:http';
import {mkdtemp, mkdir, readFile, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {extname, join, relative, resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {chromium} from 'playwright';
import {originalBrowserSource, verifyOriginalBuild} from './original-browser-reference.mjs';
import {waitForMaterialTabs} from './material-tab-ready.mjs';
import {qualifySettingsViewport, settingsTabClipped} from './original-settings-viewport.mjs';
import {raceWithSmokeDeadline} from './smoke-deadline.mjs';
import {compareScreenshots} from './exact-rgba-comparison.mjs';
import {captureStableViewport} from './stable-viewport-capture.mjs';
import {captureViewportRepaintDiagnostic,readHeadingPaintEvidence,captureSurfaceBackgroundDiagnostic} from './viewport-repaint-diagnostic.mjs';

assert.equal(process.env.UI_SMOKE_HEADFUL, 'true');
assert.ok(!process.env.UI_SMOKE_BROWSER_CHANNEL, 'Source and Rewrite use the lockfile Chromium.');
assert.equal(process.env.ORIGINAL_PLAYER_REFERENCE_COMMIT, originalBrowserSource.commit);
const root = resolve(process.env.ORIGINAL_PLAYER_REFERENCE_ROOT);
const artifacts = resolve(process.env.UI_SMOKE_ARTIFACT_DIR);
const manifest = await verifyOriginalBuild(root);
const scratch = await mkdtemp(join(tmpdir(), 'original-settings-paired-'));
await mkdir(artifacts, {recursive: true});
const notices = {privacyNotice: 'Eigener Datenschutz aus dem Bestand',
  accessibilityNotice: 'Bestand Barrierefreiheit', legalNoticeHtml: 'Bestand Impressum'};
const sourceServer = createServer(async (request, response) => {
  try {
    const pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
    const file = resolve(root, '.' + (pathname === '/' ? '/index.html' : pathname));
    if (relative(root, file).startsWith('..')) return response.writeHead(404).end();
    response.setHeader('content-type', ({'.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css',
      '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.png': 'image/png'})[extname(file)] || 'application/octet-stream');
    response.end(await readFile(file));
  } catch { response.writeHead(404).end(); }
});
await new Promise(done => sourceServer.listen(0, '127.0.0.1', done));
const sourceBase = 'http://127.0.0.1:' + sourceServer.address().port;
const module = pathToFileURL(resolve('apps/api/dist/apps/api/src/index.js')).href;
const apiServer = spawn(process.execPath, ['--input-type=module', '-e',
  'import{createProductionApiServer}from ' + JSON.stringify(module) + ';const server=await createProductionApiServer();' +
  "server.listen(0,'127.0.0.1',()=>process.send({port:server.address().port}));" +
  "process.once('SIGTERM',()=>server.close(()=>process.exit(0)));"], {
  stdio: ['ignore', 'ignore', 'inherit', 'ipc'], env: {...process.env, PORT: '4310', FIRST_SLICE_STORE: 'sqlite',
    FIRST_SLICE_SQLITE_FILE: join(scratch, 'owned.sqlite'), FIRST_SLICE_BOOTSTRAP_DEMO: 'true',
    FIRST_SLICE_OPERATOR_AUTH_REQUIRED: 'true', FIRST_SLICE_PROOF_OF_WORK_SCOPES: ''}
});
const apiClosed = new Promise(done => apiServer.once('close', done));
let browser;
const states = {}, comparisons = {}, referenceReproducibility = {}, documentDiagnostics = [], errors = [], unknown = [];
const repaintImages={}, repaintComparisons={}, sourcePaintEvidence={};
const options = width => ({viewport: {width, height: 844}, deviceScaleFactor: 1,
  locale: 'de-DE', timezoneId: 'Europe/Berlin', colorScheme: 'light'});

async function capture(page, kind, theme, width) {
  await page.locator('[data-cy="admin-setting-app-name"]').waitFor();
  for (const [name, tab] of [['general', 'Allgemein'], ['images', 'Bildersetzungen']]) {
    // Initial states start in a fresh document, without a preceding wheel's native scrollbar fade.
    if (name === 'images') {
      await page.reload({waitUntil: 'networkidle'}); await page.locator('[data-cy="admin-setting-app-name"]').waitFor();
    }
    await page.getByRole('tab', {name: tab, exact: true}).click(); await waitForMaterialTabs(page);
    if (kind === 'source-paged') {
      await page.evaluate(() => document.fonts.ready);
      const arrow = page.locator('nav.mat-mdc-tab-header .mat-mdc-tab-header-pagination-after');
      await arrow.click();
    }
    for (const position of ['initial', 'bottom']) {
    if (position === 'bottom') {
      const panel = page.locator('mat-tab-nav-panel'); await panel.hover({position: {x: 1, y: 1}}); await page.mouse.wheel(0, 10000);
      await page.waitForFunction(() => {
        const panel = document.querySelector('mat-tab-nav-panel');
        return panel.scrollTop + panel.clientHeight >= panel.scrollHeight - 1;
      });
      // Overlay scrollbars on macOS stay fully painted for several frames
      // before fading. They have no DOM animation or scrollend event for
      // the fade. Keep all pixels and the normal stable-frame checks.
      if (await panel.evaluate(el => el.scrollHeight > el.clientHeight && el.clientWidth === el.offsetWidth)) {
        await page.waitForTimeout(1500);
      }
    }
    await page.evaluate(() => document.fonts.ready);
    await page.waitForFunction(() => document.getAnimations()
      .filter(animation => animation.effect?.getComputedTiming().iterations !== Infinity)
      .every(animation => !animation.pending && animation.playState !== 'running'));
    await page.locator('[data-cy="header"] h1').click(); await page.mouse.move(0, 0);
    try {
      await page.waitForFunction(() => !document.querySelector('.mat-ripple-element:not(.mat-radio-persistent-ripple)') && document.getAnimations()
        .filter(animation => animation.effect?.getComputedTiming().iterations !== Infinity)
        .every(animation => !animation.pending && animation.playState !== 'running'), null, {timeout: 5000});
    } catch (error) {
      await writeFile(join(artifacts, 'neutral-state-failure.json'), JSON.stringify(await page.evaluate(() => ({
        focused: {tag: document.activeElement.tagName, id: document.activeElement.id},
        ripples: [...document.querySelectorAll('.mat-ripple-element')].map(element => ({classes: element.className,
          parent: element.parentElement.className, opacity: getComputedStyle(element).opacity, transform: getComputedStyle(element).transform})),
        animations: document.getAnimations().map(animation => ({state: animation.playState, pending: animation.pending,
          iterations: animation.effect?.getComputedTiming().iterations,
          target: animation.effect?.target?.className}))
      })), null, 2));
      throw error;
    }
    await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
    const key = theme + '-' + width + '-' + name + '-' + position;
    const measure = () => page.evaluate(() => {
      const read = element => {if (!element) return null; const rect = element.getBoundingClientRect(), style = getComputedStyle(element);
        return {text: element.textContent, x: rect.x, y: rect.y, width: rect.width, height: rect.height,
          font: style.font, padding: style.padding, margin: style.margin, display: style.display, boxSizing: style.boxSizing, flex: style.flex, minWidth: style.minWidth, letterSpacing: style.letterSpacing};};
      const upload = document.querySelector('.image-gallery-panel button');
      const dateInput = document.querySelector('[data-cy="admin-setting-set-date"]');
      const dateField = dateInput?.closest('mat-form-field');
      const measureReadability = () => {
        const panel = document.querySelector('mat-tab-nav-panel');
        const body = panel.querySelector('.mat-mdc-tab-body-active');
        const header = document.querySelector('[data-cy="header"]');
        const title = header.querySelector('h1'), logo = header.querySelector('img');
        const text = node => node.textContent.replace(/\s+/gu, ' ').trim();
        const readText = node => {
          const range = document.createRange();
          range.selectNodeContents(node);
          return range.getBoundingClientRect();
        };
        const outside = (rect, outer) => rect.left < outer.left - 1 || rect.right > outer.right + 1;
        const overlap = (a, b) => a.left < b.right - 1 && a.right > b.left + 1 &&
          a.top < b.bottom - 1 && a.bottom > b.top + 1;
        const titleText = readText(title), panelBounds = panel.getBoundingClientRect();
        const region = (rect, padding = 0) => ({
          left: Math.floor(rect.left) - padding, top: Math.floor(rect.top) - padding,
          right: Math.ceil(rect.right) + padding, bottom: Math.ceil(rect.bottom) + padding,
        });
        const headings = [...body.querySelectorAll('.form-grid > h4')];
        const radios = [...body.querySelectorAll('.theme-config mat-radio-button')];
        const selectors = [...body.querySelectorAll('mat-select')];
        const assetLabels = selectors.map(select => select.closest('mat-form-field').previousElementSibling)
          .filter(label => label?.tagName === 'P');
        const fields = [...body.querySelectorAll('input[data-cy], textarea[data-cy]')];
        const buttons = [...body.querySelectorAll('button .mdc-button__label')];
        const clipped = [];
        if (outside(titleText, header.getBoundingClientRect()) || overlap(titleText, logo.getBoundingClientRect())) {
          clipped.push('header: ' + text(title));
        }
        for (const label of [...headings, ...assetLabels]) {
          const labelText = readText(label);
          if (outside(labelText, label.getBoundingClientRect()) || outside(labelText, panelBounds) ||
              (label.nextElementSibling && overlap(labelText, label.nextElementSibling.getBoundingClientRect()))) {
            clipped.push('label: ' + text(label));
          }
        }
        for (const control of [...fields.map(field => field.closest('mat-form-field')),
          ...selectors.map(select => select.closest('mat-form-field')), ...buttons]) {
          if (outside(control.getBoundingClientRect(), panelBounds)) clipped.push('control: ' + text(control));
        }
        for (const select of selectors) {
          const label = select.closest('mat-form-field').querySelector('.mdc-floating-label');
          if (label && outside(readText(label), label.getBoundingClientRect())) clipped.push('select: ' + text(label));
        }
        const nav = document.querySelector('nav.mat-mdc-tab-header');
        const viewport = nav.querySelector('.mat-mdc-tab-link-container').getBoundingClientRect();
        const selected = nav.querySelector('[aria-selected="true"] h2');
        const {left, right} = readText(selected);
        const activeTab = {label: text(selected), left, right, viewport: {left: viewport.left, right: viewport.right}};
        return {pageWidth: document.documentElement.scrollWidth, clipped, activeTab, nav: region(nav.getBoundingClientRect()),
          responsiveRegions: [region(titleText, 2), region(panelBounds)], content: {
          title: text(title), headings: headings.map(text), assetLabels: assetLabels.map(text),
          expandableLabels: [...body.querySelectorAll('mat-panel-title')].map(text),
          fields: fields.map(field => [field.dataset.cy, field.value]),
          radios: radios.map(radio => [text(radio), radio.querySelector('input').checked]),
          selectors: selectors.map(select => text(select)),
          buttons: buttons.map(text),
        }};
      };
      return {viewport: {width: innerWidth, height: innerHeight, dpr: devicePixelRatio},
        readability: innerWidth < 600 ? measureReadability() : null,
        dateDiagnostics: dateField ? [dateInput, dateField, dateField.parentElement,
          dateField.querySelector('.mat-mdc-text-field-wrapper'), dateField.querySelector('.mat-mdc-form-field-infix')].map(read) : [],
        headingDiagnostics: [...document.querySelectorAll('h2,h4')].map(element => {
          const range = document.createRange(); range.selectNodeContents(element);
          const style = getComputedStyle(element);
          return {...read(element), textRange: range.getBoundingClientRect().toJSON(),
            parentBoxes: (() => {
              const parents = []; let parent = element.parentElement;
              for (let depth = 0; parent && depth < 5; depth++, parent = parent.parentElement) {
                parents.push({tag: parent.tagName, classes: parent.className,
                  boxSizing: getComputedStyle(parent).boxSizing});
              }
              return parents;
            })(),
            styles: Object.fromEntries(['font', 'line-height', 'letter-spacing', 'box-sizing', 'overflow',
              'white-space', 'word-spacing', 'text-rendering', 'font-kerning', 'color-scheme']
              .map(key => [key, style.getPropertyValue(key)]))};
        }),
        themes: [...document.querySelectorAll('.theme-config,.theme-config mat-radio-button,.theme-config label,.theme-config .theme-preview,.theme-config p')].map(read),
        tabs: [...document.querySelectorAll('[role="tab"]')].map(element => {
          const rect = element.getBoundingClientRect(); return {text: element.textContent.trim(), inNav: !!element.closest('nav.mat-mdc-tab-header'),
            selected: element.getAttribute('aria-selected'), x: rect.x, y: rect.y, width: rect.width, height: rect.height};
        }), upload: upload ? {button: read(upload), icon: read(upload.querySelector('mat-icon')),
          label: read(upload.querySelector('.mdc-button__label'))} : null};
    });
    const {geometry, bytes, paintDiagnostics} = await captureStableViewport(page, measure,
      join(artifacts, kind + '-' + key + '.png'));
    await writeFile(join(artifacts, kind + '-' + key + '.json'), JSON.stringify({...geometry, paintDiagnostics}, null, 2));
    (states[key] ??= {})[kind] = {geometry, bytes};
    if (kind === 'source-paged') {
      const {source, rewrite} = states[key];
      const before = source.geometry.readability;
      assert.deepEqual(geometry.readability.nav, before.nav);
      comparisons[key].pagedSource = {geometry,
        fromInitial: await compareScreenshots(page, source.bytes, bytes, [before.nav]),
        toRewrite: await compareScreenshots(page, bytes, rewrite.bytes,
          [...before.responsiveRegions, ...rewrite.geometry.readability.responsiveRegions])};
    }
    if (kind === 'rewrite') {
      assert.ok(states[key].source, 'A real Source screenshot is required first.');
      const source = states[key].source;
      const allowedRegions = geometry.readability ?
        [...source.geometry.readability.responsiveRegions, ...geometry.readability.responsiveRegions] : undefined;
      comparisons[key] = {geometry: {source: source.geometry, rewrite: geometry},
        ...await compareScreenshots(page, source.bytes, bytes, allowedRegions)};
      console.log('paired_original_settings=' + key + ': ' + comparisons[key].differingPixels + ' differing pixels');
      // Run diagnostics after the General series; Images starts in a fresh document.
      // A diagnostic repaint must not affect a subsequent baseline in this document.
      if (comparisons[key].differingPixels && theme === 'Primar' && name === 'general' && position === 'bottom') {
        const originals = await page.evaluate(parents => {
          const changed = new Map();
          [...document.querySelectorAll('h2,h4')].forEach((heading, index) => {
            let parent = heading.parentElement;
            parents[index].parentBoxes.forEach(source => {
              if (!parent) return;
              const target = parent; parent = parent.parentElement;
              if (target.tagName !== source.tag) return;
              if (!changed.has(target)) changed.set(target, target.getAttribute('style'));
              target.style.boxSizing = source.boxSizing;
            });
          });
          window.__ownedHeadingDiagnosticRestore = () => changed.forEach((style, element) => {
            if (style === null) element.removeAttribute('style'); else element.setAttribute('style', style);
          });
          return changed.size;
        }, states[key].source.geometry.headingDiagnostics);
        try {
          const {bytes: image, paintDiagnostics} = await captureStableViewport(page, measure,
            join(artifacts, 'diagnostic-parent-boxes-' + key + '.png'));
          await writeFile(join(artifacts, 'diagnostic-parent-boxes-' + key + '.json'), JSON.stringify({
            diagnosticOnly: true, changedContainers: originals, paintDiagnostics,
            ...await compareScreenshots(page, states[key].source.bytes, image)
          }, null, 2));
        } finally {
          await page.evaluate(() => { window.__ownedHeadingDiagnosticRestore(); delete window.__ownedHeadingDiagnosticRestore; });
          assert.deepEqual(await measure(), geometry, 'Diagnostic rendering must restore the actual baseline layout.');
        }
      }
    }
    // Preserve every baseline first. The next Images state starts in a new
    // document, so a diagnostic repaint never prepares another baseline here.
    if(theme==='Primar'&&width===1280&&name==='general'&&position==='bottom'){
      const evidence=await readHeadingPaintEvidence(page);
      if(kind==='source')sourcePaintEvidence[key]=evidence;
      const sourceRoot=sourcePaintEvidence[key].headings[0].chain.find(item=>item.tag==='TC-ROOT');
      assert.ok(sourceRoot,'The actual Source root background owner is required.');
      const background=await captureSurfaceBackgroundDiagnostic(page,measure,
        kind==='rewrite'?'app-original-system-administration':'tc-root',sourceRoot.styles['background-color'],
        join(artifacts,'diagnostic-background-'+kind+'-'+key));
      await writeFile(join(artifacts,'diagnostic-background-'+kind+'-'+key+'.json'),JSON.stringify({diagnosticOnly:true,
        initialBackground:background.initialBackground,sourceBackground:background.sourceBackground,
        changed:await compareScreenshots(page,bytes,background.changed.bytes),
        restored:await compareScreenshots(page,bytes,background.restored.bytes),
        originalSourceToChanged:await compareScreenshots(page,states[key].source.bytes,background.changed.bytes),
        originalSourceToRestored:await compareScreenshots(page,states[key].source.bytes,background.restored.bytes)
      },null,2));
      const diagnostic=await captureViewportRepaintDiagnostic(page,measure,join(artifacts,'diagnostic-repaint-'+kind+'-'+key));
      (repaintImages[key]??={})[kind]=diagnostic.bytes;
      await writeFile(join(artifacts,'diagnostic-repaint-'+kind+'-'+key+'.json'),JSON.stringify({diagnosticOnly:true,
        evidence,hiddenFrame:diagnostic.hiddenFrame,rootStyleRestored:diagnostic.rootStyleRestored,paintDiagnostics:diagnostic.paintDiagnostics,
        baselineToRepaint:await compareScreenshots(page,bytes,diagnostic.bytes),
        originalSourceToRepaint:await compareScreenshots(page,states[key].source.bytes,diagnostic.bytes)
      },null,2));
      assert.deepEqual(await measure(),geometry,'Diagnostic rendering must leave the baseline layout intact.');
    }
    }
  }
}
try {
  const port = await raceWithSmokeDeadline(new Promise((done, reject) => {
    apiServer.once('message', message => done(message.port)); apiServer.once('error', reject);
    apiServer.once('exit', () => reject(Error('Owned API exited before listening.')));
  }), 20000, () => { throw Error('Owned API startup timed out.'); });
  const base = 'http://127.0.0.1:' + port;
  let token;
  const api = async (path, body, method = body === undefined ? 'GET' : 'POST') => {
    const response = await fetch(base + path, {method, headers: {...(token ? {authorization: 'Bearer ' + token} : {}),
      ...(body === undefined ? {} : {'content-type': 'application/json'})}, ...(body === undefined ? {} : {body: JSON.stringify(body)})});
    assert.ok(response.ok, 'Owned setup HTTP ' + response.status + ': ' + method + ' ' + path); return response.json();
  };
  token = (await api('/api/v1/admin/auth/sign-in', {username: 'demo-admin', password: 'demo-admin-password'})).sessionToken;
  const before = (await api('/api/v1/system/application-settings')).applicationSettings;
  browser = await chromium.launch({headless: false});
  for (const theme of ['Primar', 'Sekundar', 'Erwachsene']) {
    await api('/api/v1/admin/application-settings', {...before, ...notices, themeName: theme}, 'PATCH');
    // The visual contexts receive only state created by this actual protected UI sign-in.
    const login = await browser.newContext(options(1280)), page = await login.newPage(); await page.bringToFront();
    page.on('pageerror', error => errors.push({kind: 'real-login', theme, error: String(error)}));
    await page.goto(base + '/app/ops?ui=original', {waitUntil: 'networkidle'});
    await page.locator('#adminUsername').fill('demo-admin'); await page.locator('#adminPassword').fill('demo-admin-password');
    const signedIn = page.waitForResponse(response => new URL(response.url()).pathname === '/api/v1/admin/auth/sign-in' && response.ok());
    await page.locator('#adminSignInButton').click(); const browserToken = (await (await signedIn).json()).sessionToken;
    assert.notEqual(browserToken, token); await page.locator('[data-cy="goto-superadmin-settings"]').click();
    await page.locator('#originalSystemAdministration[aria-busy="false"]').waitFor();
    const storageState = await login.storageState(); await login.close();
    for (const width of [1280, 390]) {
      // Render both builds in the same native window/surface and viewport.
      // The real Rewrite sign-in belongs to its origin; Source gets only its own fixture key.
      const context = await browser.newContext({...options(width), storageState});
      await context.addInitScript(({theme, sourceOrigin}) => {
        if (location.origin !== sourceOrigin) return;
        localStorage.setItem('iqb-tc-a', JSON.stringify({token: 'owned-settings-reference',
        displayName: 'Owned Admin', loginName: 'demo-admin', groupLabel: '', id: 1, flags: [], customTexts: {},
        claims: {superAdmin: [{id: '1', label: 'Systemverwaltung', type: 'superAdmin', flags: {}, workspaceId: '', description: ''}]},
        viewSettings: {theme}}));
      }, {theme, sourceOrigin: sourceBase});
      await context.route(sourceBase + '/api/**', async route => {
        const method = route.request().method(), path = new URL(route.request().url()).pathname; let body;
        if (method !== 'GET') { unknown.push({method, path}); return route.fulfill({status: 403, body: '{}'}); }
        if (path === '/api/system/config') body = {version: 'Owned settings reference', customTexts: {},
          appConfig: {appTitle: before.appTitle, themeName: theme, ...notices}, veronaPlayerApiVersionMin: 2,
          veronaPlayerApiVersionMax: 6, iqbStandardResponseTypeMin: 1, iqbStandardResponseTypeMax: 5, xmlSchemaVersions: {},
          bruteForceProtection: [], broadcastingServiceUri: '', fileServiceUri: '', passwordMinLength: 0, passwordPattern: ''};
        else if (path === '/api/sys-check-mode') body = false;
        else if (path === '/api/asset-assignments') body = {};
        else if (path === '/api/assets') body = [];
        else { unknown.push({method, path}); return route.fulfill({status: 404, body: '{}'}); }
        await route.fulfill({status: 200, contentType: 'application/json', body: JSON.stringify(body)});
      });
      const current = await context.newPage(); await current.bringToFront();
      current.on('pageerror', error => errors.push({url: current.url(), theme, width, error: String(error)}));
      for (const kind of ['source', 'rewrite', 'source-repeat', 'source-paged']) {
        if (kind === 'source-paged' && (width !== 390 ||
            !settingsTabClipped(states[theme + '-390-general-initial'].source.geometry.readability))) continue;
        const previousOrigin = await current.evaluate(() => performance.timeOrigin);
        // The extra Source capture follows its repeat at the same hash.
        // A hash navigation alone would reuse the previous document.
        if (kind === 'source-paged') await current.reload({waitUntil: 'networkidle'});
        else await current.goto(kind === 'rewrite' ? base + '/app/ops?ui=original&adminSection=settings' : sourceBase + '/#/superadmin/settings', {waitUntil: 'networkidle'});
        const actualOrigin = await current.evaluate(() => performance.timeOrigin);
        assert.notEqual(actualOrigin, previousOrigin, 'Each build/repeated Source phase requires an actual new document.');
        documentDiagnostics.push({theme, width, kind, previousOrigin, actualOrigin});
        if (kind === 'rewrite') assert.equal(await current.evaluate(() => localStorage.getItem('iqb-tc-a')), null,
          'Source fixture authentication must never be installed at the protected Rewrite origin.');
        await capture(current, kind, theme, width);
      }
      // Compare repeated Source only after its complete series. The original
      // Source/Rewrite verdict and screenshots have already been recorded.
      for (const [key, state] of Object.entries(states)) {
        if (!key.startsWith(theme + '-' + width + '-')) continue;
        assert.ok(state['source-repeat'], 'An independent repeated Source document is required.');
        referenceReproducibility[key] = await compareScreenshots(current, state.source.bytes, state['source-repeat'].bytes);
        console.log('source_settings_reproducibility=' + key + ': ' + referenceReproducibility[key].differingPixels + ' differing pixels');
      }
      await context.close();
    }
  }
  const decoder=await browser.newPage();
  await decoder.goto(base+'/api/v1/system/application-settings',{waitUntil:'domcontentloaded'});
  for(const[key,images]of Object.entries(repaintImages)){
    repaintComparisons[key]={diagnosticOnly:true,
      sourceToRewrite:await compareScreenshots(decoder,images.source,images.rewrite),
      sourceToRepeat:await compareScreenshots(decoder,images.source,images['source-repeat'])};
  }
  await decoder.close();
  assert.equal(Object.keys(states).length, 24);
  for (const [key, state] of Object.entries(states)) {
    assert.ok(state.source && state.rewrite, 'Every case requires actual Source and actual Rewrite screenshots.');
    assert.ok(comparisons[key], 'Every Source pair must be compared.');
    comparisons[key].qualification = qualifySettingsViewport(comparisons[key]);
  }
  assert.deepEqual(errors, []); assert.deepEqual(unknown, []);
  assert.deepEqual(Object.entries(referenceReproducibility).filter(([, value]) => value.differingPixels).map(([key, value]) => ({key, ...value})), [],
    'The unchanged Source reference must reproduce its own complete viewports across independent documents.');
} finally {
  await writeFile(join(artifacts, 'settings.json'), JSON.stringify({source: originalBrowserSource, manifest,
    scope: 'Unchanged Source frontend on read-only API fixtures versus Rewrite with a real protected SQLite session; no Source backend authorization proof.',
    states: comparisons, referenceReproducibility, documentDiagnostics, repaintDiagnostics:repaintComparisons, errors, unknown}, null, 2));
  await browser?.close(); apiServer.kill('SIGTERM');
  await raceWithSmokeDeadline(apiClosed, 10000, () => { apiServer.kill('SIGKILL'); throw Error('Owned API shutdown timed out.'); });
  await new Promise(done => sourceServer.close(done));
  await verifyOriginalBuild(root);
}
