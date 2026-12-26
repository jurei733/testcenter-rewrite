import assert from 'node:assert/strict';
import {join} from 'node:path';
import {launchOwnedNativeParticipant, nativeFixtureXml as xml, withOwnedNativeParticipantBrowser}
  from './native-participant-browser-fixture.mjs';

const scope = {tenantKey:'page-list',workspaceKey:'exercise'};
const book = 'PAGES.EXERCISE';
const unit = 'NUMBERED.PAGES';
const actor = 'numbered-pages';
const label = 'AufgabenübersichtmitmehrerenTeilaufgabenohneTrennstellen';

async function seed({services,password},player) {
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
  const published = await put('Exercise.xml',xml('Booklet','testcenter-booklet-xml/18.0',
    '<Metadata><Id>' + book + '</Id><Label>Seitenliste</Label></Metadata>' +
    '<BookletConfig><Config key="navbar_page_label">LIST</Config><Config key="paging_mode">separate</Config>' +
    '<Config key="navbar_unit_label">LABEL</Config><Config key="toolbar_unit_label">LABEL_SHORT</Config></BookletConfig>' +
    '<Units><Unit id="' + unit + '" label="' + label + '" labelshort="Start"/>' +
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

export function checkNumberedNavigation(player) {
  return withOwnedNativeParticipantBrowser({scenario:'numbered-pages',seed:fixture => seed(fixture,player),run});
}
