import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {nativeBrowserReply, nativeFixtureXml as xml, withOwnedNativeParticipantBrowser}
  from './native-participant-browser-fixture.mjs';

const suffix = 'VergleichsarbeitmitlangemNamenohneTrennstellen'.repeat(2);
const scope = {tenantKey:'starter-owner', workspaceKey:'starter-workspace'};
const roles = [
  {mode:'monitor-group', search:'Lerngruppe', button:'Gruppen-Monitor Starten', path:'/app/group-monitor/'},
  {mode:'monitor-study', search:'Erhebung', button:'Studien-Monitor Starten', path:'/app/study-monitor/'},
  {mode:'sys-check-login', search:'Gerät', button:'Gerät' + suffix, path:'/app/check/'}
];

async function seed({services, password}) {
  await services.platform.createTenant({tenantKey:scope.tenantKey,displayName:'Owned starter'});
  await services.platform.createWorkspace({...scope,displayName:'Erhebung' + suffix});
  const upload = (fileName, sourceDocument) => services.contentIntake.uploadWorkspaceFile({
    ...scope, fileName, sourceDocument, mediaType:'application/xml'});
  for (const [id,label] of [['FIRST','Gerät' + suffix],['SECOND','Kamera']]) {
    await upload(id + '.xml', xml('SysCheck', 'testcenter-syscheck-xml/18.0',
      '<Metadata><Id>' + id + '</Id><Label>' + label + '</Label></Metadata>' +
      '<Config skipnetwork="true"><Q type="string" id="device" prompt="Gerätename" required="true"/></Config>'));
  }
  const logins = roles.map(({mode}) => '<Login name="owned-' + mode + '" pw="' + password + '" mode="' + mode + '"/>');
  await upload('people.xml', xml('Testtakers','testcenter-testtaker-xml/18.0',
    '<Metadata/><Group id="STARTER.A" label="Lerngruppe' + suffix + '">' + logins.join('') + '</Group>'));
}

async function geometry(starter) {
  return starter.evaluate(element => {
    const outlet = element.closest('.native-login-outlet');
    const buttons = [...element.querySelectorAll('.intro, .intro p, .cards, .cards input, .cards button, mat-card-header p')];
    const visible = buttons.map(node => {
      const {left,right,top,bottom,width,height} = node.getBoundingClientRect();
      // Material's touch target is deliberately taller than the painted
      // button. Check the actual label rectangles against its bounds.
      const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
      const range = document.createRange();
      let clippedLines = 0;
      while (walker.nextNode()) {
        if (!walker.currentNode.textContent.trim()) continue;
        range.selectNodeContents(walker.currentNode);
        for (const rect of range.getClientRects()) {
          if (rect.left < left - 0.5 || rect.right > right + 0.5 || rect.top < top - 0.5 || rect.bottom > bottom + 0.5) clippedLines++;
        }
      }
      return {tag:node.tagName, left,right,top,bottom,width,height, clientWidth:node.clientWidth,
        scrollWidth:node.scrollWidth, clippedLines};
    }).filter(row => row.width > 0 && row.height > 0);
    return {visible, width:outlet.clientWidth, scroll:outlet.scrollWidth};
  });
}

async function run({browser, base, password, output}, version) {
  const viewports = [320,390,599,600,715,720,1280];
  const evidence = [], errors = [];
  for (const {mode,search,button,path} of roles) {
    const page = await browser.newPage({viewport:{width:390,height:844},locale:'de-DE'});
    page.setDefaultTimeout(12_000);
    page.on('pageerror', error => errors.push(error.name));
    try {
      await page.goto(base + '/app/');
      await page.getByRole('textbox',{name:'Anmeldename', exact:true}).fill('owned-' + mode);
      const submit = page.locator('[data-cy=login-user]');
      await submit.click();
      await page.getByLabel('Kennwort',{exact:true}).fill(password);
      const signed = nativeBrowserReply(page, 'PUT', '/session', 200);
      await submit.click();
      await signed;
      const starter = page.locator('app-native-starter');
      const action = starter.getByRole('button',{name:button, exact:true});
      await action.waitFor();
      const filter = starter.getByRole('searchbox');
      if (version === '19.2') {
        await filter.fill('KeineTreffer');
        await starter.getByRole('status').filter({hasText:'Keine passenden Einträge'}).waitFor();
        assert.equal(await action.count(), 0);
        await filter.fill(search.toLowerCase());
        await action.waitFor();
        if (mode === 'sys-check-login') assert.equal(await starter.locator('.cards button').count(), 1);
        await filter.clear();
      } else {
        assert.equal(await filter.count(),0);
      }
      await page.evaluate(() => document.fonts.ready);
      for (const width of viewports) {
        await page.setViewportSize({width,height:844});
        await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
        const layout = await geometry(starter);
        evidence.push({mode, width, ...layout});
        if ([320,390,1280].includes(width)) await page.screenshot({path:join(output,mode+'-'+width+'.png')});
        assert.equal(layout.scroll, layout.width, mode + ' must not require sideways scrolling at ' + width);
        assert.ok(layout.visible.length >= 5);
        for (const box of layout.visible) {
          assert.ok(box.left >= -0.5 && box.right <= layout.width + 0.5 && box.scrollWidth <= box.clientWidth + 1 &&
            box.clippedLines === 0, mode + ' at ' + width + ' ' + JSON.stringify(box));
        }
      }
      await page.setViewportSize({width:320,height:844});
      await action.click();
      await page.waitForURL(url => url.pathname.startsWith(path));
      if (mode === 'monitor-group') await page.locator('tc-group-monitor').waitFor();
      if (mode === 'monitor-study') {
        const title = page.getByRole('heading', {name:'Studienmonitor', exact:true});
        await title.waitFor();
        const logo = page.getByRole('link', {name:'Gehe zur Startseite'}).locator('img');
        await logo.evaluate(image => image.decode());
        await page.evaluate(() => document.fonts.ready);
        for (const width of viewports) {
          await page.setViewportSize({width,height:844});
          const label = await title.boundingBox();
          const image = await logo.boundingBox();
          const bar = await page.locator('app-native-study-monitor mat-toolbar').boundingBox();
          assert.ok(label.x >= 0 && label.x + label.width <= image.x && image.x + image.width <= width &&
            image.y >= bar.y && image.y + image.height <= bar.y + bar.height,
            'The study heading and home link must fit without overlapping at ' + width + 'px');
          assert.equal(await title.evaluate(node => node.scrollWidth <= node.clientWidth + 1),true);
          if (width >= 390) assert.ok(Math.abs(label.x + label.width / 2 - width / 2) <= 1,
            'Center the study heading at ' + width + 'px ' + JSON.stringify({label,image}));
        }
        console.log('role_starter=' + version + '-study-heading-and-home-link:passed');
      }
      if (mode === 'sys-check-login') {
        const next = page.locator('#syscheck-next-step:enabled');
        await next.waitFor();
        const welcome = page.locator('app-original-system-check-content');
        const label = welcome.locator('#originalSystemCheckWelcome mat-card-title').first();
        assert.equal(await label.innerText(), button);
        assert.ok(await welcome.evaluate(el => el.scrollWidth === el.clientWidth),
          'A long check name must fit on the welcome page');
        await next.click();
        await page.waitForURL(/\/q$/);
        await page.getByText('Gerätename', {exact:false}).first().waitFor();
      }
      console.log('role_starter=' + version + '-' + mode + '-readable-and-operable:passed');
    } catch (error) {
      await page.screenshot({path:join(output, mode + '-failure.png')}).catch(() => {});
      throw error;
    } finally {
      await writeFile(join(output,'measurements.json'),JSON.stringify({version, evidence, errors},null,2) + '\n');
      await page.close();
    }
  }
  assert.deepEqual(errors, []);
}

for (const originalUiVersion of ['19.0','19.2']) {
  await withOwnedNativeParticipantBrowser({scenario:'role-starters-' + originalUiVersion, seed, originalUiVersion,
    run:fixture => run(fixture, originalUiVersion)});
}
