import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {nativeBrowserReply, nativeFixtureXml as xml, withOwnedNativeParticipantBrowser}
  from './native-participant-browser-fixture.mjs';

const suffix = 'VergleichsarbeitmitlangemNamenohneTrennstellen'.repeat(2);
const scope = {tenantKey:'starter-owner', workspaceKey:'starter-workspace'};
const studyOnly = {tenantKey:scope.tenantKey, workspaceKey:'study-only'};
const studyLogin = 'owned-study-only';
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

  await services.platform.createWorkspace({...studyOnly, displayName:'Nur Studienübersicht'});
  const rosterText = xml('Testtakers','testcenter-testtaker-xml/18.0',
    '<Metadata/><CustomTexts><CustomText key="gm_headline">Eigene Übersicht</CustomText></CustomTexts>' +
    '<Profiles><GroupMonitor><Profile id="all" label="Alle Tests" view="small"/></GroupMonitor></Profiles>' +
    '<Group id="OPERATORS" label="Aufsicht" validFor="30">' +
    '<Login mode="monitor-study" name="' + studyLogin + '" pw="' + password + '"><Profile id="all"/></Login>' +
    '</Group>');
  const imported = await services.workspaceAdminRead.importParticipantRoster({...studyOnly, rosterText});
  assert.equal(imported.importedCount, 0);
  assert.equal(imported.updatedCount, 0);
  for (const result of [imported, await services.workspaceAdminRead.listParticipantRoster(studyOnly)]) {
    assert.equal(JSON.stringify(result).includes(password), false);
    assert.deepEqual(result.items, []);
    assert.equal(result.operationalLoginCandidates.length, 1);
    const [candidate] = result.operationalLoginCandidates;
    assert.equal(candidate.loginKey, studyLogin);
    assert.equal(candidate.loginMode, 'monitor-study');
    assert.equal(candidate.passwordRequired, true);
    assert.equal(candidate.validForMinutes, 30);
    assert.equal(candidate.groupKey, 'OPERATORS');
    assert.deepEqual(candidate.profileIds, ['all']);
    assert.deepEqual(candidate.monitorProfiles.map(profile => profile.profileId), ['all']);
    assert.equal(candidate.customTexts.gm_headline, 'Eigene Übersicht');
  }
}

async function checkLoginSurfaces({browser, base}, version) {
  const page = await browser.newPage({colorScheme:'dark'});
  const errors = [];
  page.on('pageerror', error => errors.push(error.name));
  try {
    for (const path of ['native-start/login', 'group-monitor']) {
      await page.goto(base + '/app/' + path + '?ui=original');
      await page.getByRole('textbox', {name:'Anmeldename', exact:true}).waitFor();
      const style = await page.evaluate(() => ({
        scheme: getComputedStyle(document.body).colorScheme,
        background: getComputedStyle(document.body).backgroundColor,
        overflow: [document.documentElement, document.body].map(element => getComputedStyle(element).overflow)
      }));
      assert.deepEqual(style, {scheme:'light', background:'rgb(255, 255, 255)', overflow:['hidden', 'hidden']}, path);
    }
    assert.deepEqual(errors, []);
    console.log('role_starter=' + version + '-participant-and-monitor-login-on-dark-system:passed');
  } finally {
    await page.close();
  }
}

async function signIn(page, base, login, password) {
  await page.goto(base + '/app/');
  await page.getByRole('textbox',{name:'Anmeldename', exact:true}).fill(login);
  const submit = page.locator('[data-cy=login-user]');
  await submit.click();
  await page.getByLabel('Kennwort',{exact:true}).fill(password);
  const signed = nativeBrowserReply(page, 'PUT', '/session', 200);
  await submit.click();
  await signed;
  const starter = page.locator('app-native-starter');
  await starter.waitFor();
  assert.equal(await page.getByRole('main').count(), 1);
  assert.equal(await starter.getAttribute('role'), 'main');
  return starter;
}

async function studyOnlyStarter({browser, base, password}, version) {
  const page = await browser.newPage({viewport:{width:320,height:568},locale:'de-DE'});
  const errors = [];
  page.setDefaultTimeout(12_000);
  page.on('pageerror', error => errors.push(error.name));
  try {
    const starter = await signIn(page, base, studyLogin, password);
    const action = starter.getByRole('button',{name:'Studien-Monitor Starten',exact:true});
    await action.waitFor();
    assert.equal(await starter.locator('tc-test-card').count(), 1);
    assert.match(await starter.innerText(), /Nur Studienübersicht/);
    await action.click();
    await page.waitForURL(url => url.pathname.startsWith('/app/study-monitor/'));
    await page.getByRole('heading', {name:'Studienmonitor', exact:true}).waitFor();
    assert.equal(await page.evaluate(secret => [localStorage,sessionStorage].some(storage =>
      Object.values(storage).some(value => value.includes(secret))), password), false);
    assert.deepEqual(errors, []);
    console.log('role_starter=' + version + '-study-only-roster-preserves-profile-and-starts-without-participants:passed');
  } finally {
    await page.close();
  }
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

async function checkGroupLogout(page, base, action, token, version) {
  assert.ok(typeof token === 'string' && token.length > 0);
  const sessionStatus = async () => {
    const response = await page.request.get(base + '/session', {headers: {AuthToken:token}});
    try { return response.status(); } finally { await response.dispose(); }
  };
  const logoutRequests = [];
  page.on('request', request => {
    if (new URL(request.url()).pathname === '/session' && request.method() === 'DELETE') {
      logoutRequests.push(request.headers().authtoken === token);
    }
  });
  await page.setViewportSize({width:1280, height:844});
  for (const confirm of [false, true]) {
    // The second monitor entry uses the already loaded route. Its navigation
    // can finish before the closing dialog's animation ends.
    await page.goBack();
    await action.waitFor();
    assert.equal(await sessionStatus(), 200);
    await page.locator('[data-cy=header] button.account-button').click();
    await page.locator('[data-cy=logout-button]').click();
    const decision = page.locator(confirm ? '[data-cy=dialog-confirm]' : '[data-cy=dialog-cancel]');
    const gone = confirm ? nativeBrowserReply(page, 'DELETE', '/session') : undefined;
    const reopen = await action.elementHandle();
    await decision.click();
    await reopen.evaluate(button => button.click());
    await reopen.dispose();
    if (!confirm) {
      await page.locator('tc-group-monitor').waitFor();
      assert.equal(await sessionStatus(), 200);
      assert.deepEqual(logoutRequests, []);
    } else {
      assert.equal((await gone).status(), 205);
      await page.locator('[data-cy=login-user]').waitFor();
      await page.reload();
      await page.locator('[data-cy=login-user]').waitFor();
      assert.equal(await sessionStatus(), 403);
      assert.deepEqual(logoutRequests, [true]);
    }
  }
  console.log('role_starter=' + version + '-logout-survives-immediate-monitor-reopen:passed');
}

async function run({browser, base, password, output}, version) {
  const viewports = [320,390,599,600,715,720,1280];
  const evidence = [], errors = [];
  for (const {mode,search,button,path} of roles) {
    const page = await browser.newPage({viewport:{width:390,height:844},locale:'de-DE'});
    page.setDefaultTimeout(12_000);
    page.on('pageerror', error => errors.push(error.name));
    try {
      const login = mode === 'monitor-group' ? nativeBrowserReply(page, 'PUT', '/session', 200) : undefined;
      const starter = await signIn(page, base, 'owned-' + mode, password);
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
      if (mode === 'monitor-group') {
        await page.locator('tc-group-monitor').waitFor();
        await checkGroupLogout(page, base, action, (await (await login).json()).token, version);
      }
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
    run:async fixture => {
      await checkLoginSurfaces(fixture, originalUiVersion);
      await studyOnlyStarter(fixture, originalUiVersion);
      await run(fixture, originalUiVersion);
    }});
}
