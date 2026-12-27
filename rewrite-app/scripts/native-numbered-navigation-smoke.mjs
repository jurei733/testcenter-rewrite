import assert from 'node:assert/strict';
import {join} from 'node:path';
import {launchOwnedNativeParticipant, nativeFixtureXml as xml, withOwnedNativeParticipantBrowser}
  from './native-participant-browser-fixture.mjs';

const scope = {tenantKey:'page-list',workspaceKey:'exercise'};
const book = 'PAGES.EXERCISE';
const unit = 'NUMBERED.PAGES';
const actor = 'numbered-pages';
const label = 'AufgabenübersichtmitmehrerenTeilaufgabenohneTrennstellen';
const repeatedTitle = label + 'Proportionalitätsberechnung'.repeat(3);

async function seed({services,password},player,repeat = false) {
  await services.platform.createTenant({tenantKey:scope.tenantKey,displayName:'Übung'});
  await services.platform.createWorkspace({...scope,displayName:'Seitenliste'});
  const put = (fileName,sourceDocument,mediaType='application/xml') =>
    services.contentIntake.uploadWorkspaceFile({...scope,fileName,sourceDocument,mediaType});
  await put('verona-player-simple-6.0.html',player.toString('utf8'),'text/html');
  const pages = Array.from({length:16}, (_,i) =>
    '<fieldset><legend>Teil ' + (i + 1) + '</legend><p>Aufgabe ' + (i + 1) + '</p></fieldset>').join('');
  await put('Numbered.xml',xml('Unit','unit-xml/17.6',
    '<Metadata><Id>' + unit + '</Id><Label>Übung</Label></Metadata>' +
    '<Definition player="verona-player-simple@6.0" type="verona-player-simple-6.0"><![CDATA[' +
    pages + ']]></Definition>'));
  const captions = repeat ?
    '<Config key="header_content">UNIT_LABEL</Config><Config key="toolbar_unit_label">LABEL</Config>' +
    '<Config key="toolbar_show_unit_list">TRUE</Config>' :
    '<Config key="toolbar_unit_label">LABEL_SHORT</Config>';
  const published = await put('Exercise.xml',xml('Booklet','testcenter-booklet-xml/18.0',
    '<Metadata><Id>' + book + '</Id><Label>Seitenliste</Label></Metadata>' +
    '<BookletConfig><Config key="navbar_page_label">LIST</Config><Config key="paging_mode">separate</Config>' +
    '<Config key="navbar_unit_label">LABEL</Config>' + captions + '</BookletConfig>' +
    '<Units><Unit id="' + unit + '" label="' + (repeat ? repeatedTitle : label) + '" labelshort="Start"/>' +
    '<Unit id="' + unit + '" label="Ende" alias="NEXT"/></Units>'));
  assert.equal(published.workspaceAvailability.status,'available');
  await put('People.xml',xml('Testtakers','testcenter-testtaker-xml/18.0',
    '<Metadata/><Group id="PAGES.A" label="Gruppe">' +
    '<Login mode="run-hot-return" name="' + actor + '" pw="' + password + '"><Booklet>' +
    book + '</Booklet></Login></Group>'));
}

async function expectLayout(page, number) {
  const selector = '[data-cy="page-navigation-list-' + (number - 1) + '"].selected';
  await page.locator(selector).waitFor();
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const measured = await page.locator('.nav-header').evaluate(header => {
    const buttons = [...header.querySelectorAll('button')];
    const current = header.querySelector('.selected');
    const strip = current.parentElement.getBoundingClientRect();
    const active = current.getBoundingClientRect();
    const clipped = [...current.parentElement.children].filter(child => {
      const {left,right} = child.getBoundingClientRect();
      return left < strip.right - 1 && right > strip.left + 1 &&
        (left < strip.left - 1 || right > strip.right + 1);
    }).map(child => child.textContent.trim());
    const frame = document.querySelector('iframe.unitHost').getBoundingClientRect();
    const issue = buttons.filter(button => {
      const box = button.getBoundingClientRect();
      return box.left < -0.5 || box.right > innerWidth + 0.5 || box.top < 0 || box.bottom > frame.top + 0.5 ||
        box.width < 36 || box.height < 36;
    }).map(button => button.dataset.cy);
    return {issue,clipped,count:buttons.length,number:current.textContent.trim(),aria:current.getAttribute('aria-current'),
      inside:active.left >= strip.left - 1 && active.right <= strip.right + 1 &&
        active.left >= 0 && active.right <= innerWidth + 0.5,
      visible:frame.height > 100 && frame.bottom <= innerHeight + 1,
      fits:document.documentElement.scrollWidth <= innerWidth};
  });
  assert.deepEqual(measured,{issue:[],clipped:[],count:4,number:String(number),aria:'page',inside:true,visible:true,fits:true},
    'Both arrow pairs, the selected page and the Player must fit at ' + JSON.stringify(page.viewportSize()));
}

async function run({browser,base,password,output}) {
  const page = await browser.newPage({viewport:{width:320,height:568},locale:'de-DE'});
  page.setDefaultTimeout(12_000);
  const errors = [];
  page.on('pageerror',error => errors.push(error.name));
  const by = name => page.locator('[data-cy="' + name + '"]');
  try {
    await launchOwnedNativeParticipant(page,base,actor,password,book);
    await by('page-navigation-list-15').waitFor();
    assert.equal((await by('unit-navigation-label').innerText()).trim(),label);
    const main = page.getByRole('main');
    assert.equal(await main.count(),1);
    for (const [name,control] of [
      ['Zurück zur vorherigen Aufgabe','unit-navigation-backward'],
      ['Weiter zur nächsten Aufgabe','unit-navigation-forward'],
      ['Zurück zur vorherigen Teilaufgabe','page-navigation-backward'],
      ['Weiter zur nächsten Teilaufgabe','page-navigation-forward']
    ]) {
      const arrow = main.getByRole('button',{name,exact:true});
      assert.equal(await arrow.count(),1,name);
      assert.equal(await arrow.getAttribute('data-cy'),control);
    }
    console.log('native_booklet_options=named-directions-distinguish-unit-and-page-in-the-main-landmark:passed');
    await page.evaluate(() => document.fonts.ready);
    await expectLayout(page,1);
    for (let n = 2; n <= 16; n++) {
      await by('page-navigation-forward').click();
      await expectLayout(page,n);
    }
    assert.ok(await by('page-navigation-forward').isDisabled());
    await page.screenshot({path:join(output,'numbered-320.png')});
    for (const [width,height] of [[1280,900],[640,320],[568,320],[601,760],[390,844],[320,568]]) {
      await page.setViewportSize({width,height});
      await expectLayout(page,16);
    }
    for (let n = 15; n >= 1; n--) {
      await by('page-navigation-backward').click();
      await expectLayout(page,n);
    }
    assert.ok(await by('page-navigation-backward').isDisabled());
    await by('unit-navigation-forward').click();
    await by('unit-title').filter({hasText:'Ende'}).waitFor();
    assert.deepEqual(errors,[]);
    console.log('native_booklet_options=long-unit-title-and-sixteen-page-list-keep-arrows-and-active-page-visible:passed');
  } finally {
    await page.close();
  }
}

async function checkTitles({browser,base,password,output}) {
  const page = await browser.newPage({viewport:{width:320,height:568}});
  const by = id => page.locator('[data-cy="' + id + '"]');
  const labels = [page.locator('header h1'), by('unit-navigation-label'), by('unit-title')];
  const errors = [];
  page.on('pageerror',error => errors.push(error.message));
  try {
    await launchOwnedNativeParticipant(page,base,actor,password,book);
    await by('page-navigation-list-15').waitFor();
    await page.evaluate(() => document.fonts.ready);
    for (const [width,height] of [[320,568],[1280,900],[601,760],[568,320],[640,320]]) {
      await page.setViewportSize({width,height});
      await expectLayout(page,1);
      const menu = await by('unit-menu').boundingBox();
      assert.ok(menu && menu.x >= 0 && menu.x + menu.width <= width + 0.5 && menu.y + menu.height <= height);
      for (const caption of labels) {
        assert.equal((await caption.textContent()).trim(),repeatedTitle);
        const info = await caption.evaluate(e => ({
          readable:e.scrollWidth <= e.clientWidth + 1 && e.clientWidth > 0,
          scrolls:e.scrollHeight > e.clientHeight + 1,
          tab:e.getAttribute('tabindex'),title:e.title
        }));
        assert.ok(info.readable);
        assert.equal(info.tab,info.scrolls ? '0' : null);
        assert.equal(info.title,info.scrolls ? repeatedTitle : '');
        if (width === 640) {
          assert.ok(info.scrolls);
          await caption.focus();
          // A single visible line must not skip the next line of text.
          const handle = await caption.elementHandle();
          await page.keyboard.press('ArrowDown');
          await page.waitForFunction(e => e.scrollTop > 0,handle,{timeout:3000});
          assert.ok(await caption.evaluate(e => Math.abs(e.scrollTop - e.clientHeight) <= 1));
          await page.keyboard.press('ArrowUp');
          await page.waitForFunction(e => e.scrollTop === 0,handle,{timeout:3000});
          await page.keyboard.press('End');
          await page.waitForFunction(e => e.scrollTop > 0 && e.scrollTop + e.clientHeight >= e.scrollHeight - 1,
            handle,{timeout:3000});
          await page.keyboard.press('Home');
          await page.waitForFunction(e => e.scrollTop === 0,handle,{timeout:3000});
          await handle.dispose();
        }
      }
    }
    await page.screenshot({path:join(output,'long-titles-640.png')});
    await page.setViewportSize({width:320,height:568});
    await by('unit-menu').click();
    const first = by('unit-menu-unitbutton-' + repeatedTitle);
    await page.mouse.move(4,4);
    await first.scrollIntoViewIfNeeded();
    const menuItem = await first.evaluate(e => {
      const {left,right,top,bottom} = e.getBoundingClientRect();
      const fits = left >= 0 && right <= innerWidth && top >= 0 && bottom <= innerHeight &&
        e.scrollWidth <= e.clientWidth + 1 && e.scrollHeight <= e.clientHeight + 1;
      const range = document.createRange();
      range.selectNodeContents(e.querySelector('.mdc-button__label'));
      const lines = [...range.getClientRects()].filter(line => line.width > 1);
      // The touch target extends into the cutouts of the rounded button.
      // Check the painted outline at each line, independently of hit testing.
      const radius = Math.min(parseFloat(getComputedStyle(e).borderTopLeftRadius),
        (right - left) / 2,(bottom - top) / 2);
      const corners = lines.length > 1 && lines.every(line => {
        const x = Math.min(line.left - left,right - line.right);
        const y = Math.min(line.top - top,bottom - line.bottom);
        return Math.hypot(Math.max(0,radius - x),Math.max(0,radius - y)) <= radius + 0.5;
      });
      return {text:e.textContent.trim(),fits,corners};
    });
    assert.deepEqual(menuItem,{text:repeatedTitle,fits:true,corners:true},'The full task name must fit inside the menu item');
    await page.screenshot({path:join(output,'long-titles-menu.png')});
    await by('unit-menu-unitbutton-Ende').click();
    await by('unit-title').filter({hasText:'Ende'}).waitFor();
    await expectLayout(page,1);
    for (const caption of labels) {
      assert.equal((await caption.textContent()).trim(),'Ende');
      assert.equal(await caption.getAttribute('tabindex'),null);
      assert.equal(await caption.getAttribute('title'),null);
    }
    assert.deepEqual(errors,[]);
    console.log('native_booklet_options=repeated-unit-title-scrolls-by-keyboard-with-menu-and-player-in-view:passed');
    console.log('native_booklet_options=long-unit-menu-label-wraps-and-next-unit-is-selectable:passed');
  } finally {
    await page.close();
  }
}

export async function checkNumberedNavigation(player) {
  await withOwnedNativeParticipantBrowser({scenario:'numbered-pages',seed:fixture => seed(fixture,player),run});
  await withOwnedNativeParticipantBrowser({scenario:'long-titles',seed:fixture => seed(fixture,player,true),run:checkTitles});
}
