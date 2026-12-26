import assert from 'node:assert/strict';
import {join} from 'node:path';
import {waitForFiniteDocumentAnimations} from './finite-animation-ready.mjs';
import {launchOwnedNativeParticipant, nativeBrowserReply, nativeFixtureXml as xml, withOwnedNativeParticipantBrowser}
  from './native-participant-browser-fixture.mjs';
import {uploadCalculator} from './native-toolbar-widget.mjs';

const scope = {tenantKey:'tools',workspaceKey:'trial'};
const actor = 'toolbar-trial';
const book = 'TOOLBAR.TRIAL';
const title = 'Station 12 – Lesen und Schreiben, Unterschiede zwischen den beiden Textsorten';

async function seed({services,password},player) {
  await services.platform.createTenant({tenantKey:scope.tenantKey,displayName:'Übung'});
  await services.platform.createWorkspace({...scope,displayName:'Aufgaben'});
  const put = (fileName,sourceDocument,mediaType='application/xml') =>
    services.contentIntake.uploadWorkspaceFile({...scope,fileName,sourceDocument,mediaType});
  await put('verona-player-simple-6.0.html',player.toString('utf8'),'text/html');
  await uploadCalculator(put);
  const pages = Array.from({length:6}, (_,i) =>
    '<fieldset><legend>Teil ' + (i + 1) + '</legend><p>Aufgabe ' + (i + 1) + '</p></fieldset>').join('');
  await put('Pages.xml',xml('Unit','unit-xml/17.6',
    '<Metadata><Id>PAGES</Id><Label>Übung</Label></Metadata>' +
    '<Definition player="verona-player-simple@6.0" type="verona-player-simple-6.0"><![CDATA[' +
    pages + ']]></Definition>'));
  const published = await put('Trial.xml',xml('Booklet','testcenter-booklet-xml/18.1',
    '<Metadata><Id>' + book + '</Id><Label>Erprobung</Label></Metadata>' +
    '<BookletConfig><Config key="navbar_page_label">LIST</Config><Config key="navbar_unit_label">INDEX</Config>' +
    '<Config key="navbar_forward_button">DYNAMIC</Config><Config key="navbar_backward_button">DYNAMIC</Config>' +
    '<Config key="toolbar_show_reload_button">TRUE</Config><Config key="toolbar_show_fullscreen_button">TRUE</Config>' +
    '<Config key="toolbar_unit_label">LABEL</Config><Config key="toolbar_show_time_left">TRUE</Config>' +
    '<Config key="toolbar_show_unit_list">TRUE</Config></BookletConfig>' +
    '<Widgets><Widget id="calc" model="CALCULATOR"><Parameter key="JOURNAL_LINES">2</Parameter></Widget></Widgets>' +
    '<Units widgets="calc"><Testlet id="clock" label="Bereich"><Restrictions>' +
    '<TimeMax minutes="10" leave="confirm"/></Restrictions><Unit id="PAGES" label="' + title + '"/>' +
    '<Unit id="PAGES" label="Letzte" alias="NEXT"/></Testlet></Units>'));
  assert.equal(published.workspaceAvailability.status,'available');
  await put('People.xml',xml('Testtakers','testcenter-testtaker-xml/18.3',
    '<Metadata/><Group id="TRIALS" label="Gruppe">' +
    '<Login mode="run-trial" name="' + actor + '" pw="' + password + '"><Booklet>' +
    book + '</Booklet></Login></Group>'));
}

async function run({browser,base,password,output}) {
  const page = await browser.newPage({viewport:{width:1280,height:900}});
  page.setDefaultTimeout(12000);
  const by = id => page.locator('[data-cy="' + id + '"]');
  const errors = [];
  page.on('pageerror',error => errors.push(error.message));
  const nextFrame = () => page.evaluate(() => new Promise(resolve =>
    requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const settle = async opened => {
    await page.waitForFunction(show => !!document.querySelector('mat-sidenav.mat-drawer-opened') === show,opened);
    await waitForFiniteDocumentAnimations(page);
    await nextFrame();
  };
  const open = async () => {
    await by('send-comments').click();
    await settle(true);
  };
  const reviewerInView = async action => {
    const position = await by('comment-diag-reviewer').evaluate(field => {
      const box = field.getBoundingClientRect();
      const scroller = field.closest('.scrollable-area').getBoundingClientRect();
      return {
        visible: box.top >= scroller.top && box.bottom <= scroller.bottom,
        reachable: document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2) === field
      };
    });
    assert.deepEqual(position, { visible: true, reachable: true }, 'Reviewer field after ' + action);
  };
  try {
    const {id} = await launchOwnedNativeParticipant(page,base,actor,password,book);
    await by('time-value').waitFor();
    await by('page-navigation-list-5').waitFor();
    await by('toolbar-widget').waitFor();
    await page.evaluate(() => document.fonts.ready);
    for (const [width,height] of [[1280,900],[768,844],[640,320],[601,844],[600,844],[568,320],[390,844],[320,568]]) {
      await page.setViewportSize({width,height});
      await nextFrame();
      const bounds = await by('unit-screenheader').evaluate(el => {
        const elements = [...el.querySelectorAll('p,button')];
        const player = document.querySelector('iframe.unitHost').getBoundingClientRect();
        const problems = elements.filter(node => {
          const box = node.getBoundingClientRect();
          return box.width < (node.dataset.cy === 'unit-title' ? 65 : 35) || box.height < 15 ||
            box.left < -0.5 || box.right > innerWidth + 0.5 || box.bottom > player.top + 0.5 ||
            box.top < 0 || node.scrollWidth > node.clientWidth + 1 && node.tagName === 'P';
        }).map(node => node.dataset.cy ?? node.className);
        return {count:elements.length,problems,
          visible:player.height >= 90 && player.bottom <= innerHeight+1 && document.documentElement.scrollWidth <= innerWidth};
      });
      assert.deepEqual(bounds,{count:6,problems:[],visible:true},'Timed toolbar at ' + width + ' × ' + height);
    }
    console.log('native_booklet_options=trial-title-time-calculator-comments-progress-and-menu-fit-together:passed');
    await page.locator('.toolbar-header .menu-button').click();
    await by('reloadPage').waitFor();
    await by('fullscreen').waitFor();
    await page.keyboard.press('Escape');
    await by('fullscreen').waitFor({state:'hidden'});
    await by('toolbar-widget').click();
    await page.frameLocator('.widget-window iframe').getByText('2 / leer',{exact:true}).waitFor();
    await page.locator('.widget-window button[mat-dialog-close]').click();
    await page.locator('.widget-window').waitFor({state:'detached'});

    await open();
    const comment = by('comment-diag-comment');
    const text = 'Kleine Ansicht Ω';
    await by('comment-diag-reviewer').fill('Redaktion');
    await by('comment-diag-currentUnit').locator('input[type=radio]').check();
    await by('comment-diag-currentUnit').hover();
    const tip = page.locator('.mat-mdc-tooltip').filter({hasText:'PAGES'});
    await tip.waitFor();
    await waitForFiniteDocumentAnimations(page);
    // Sample on the actual change of state. Waiting for the animation to
    // finish first would miss the short interval in which the hint can
    // intercept clicks in the textarea after scrolling or rotating.
    const hiding = await tip.evaluateHandle(el => {
      const state = {observed:false,covered:false};
      const observer = new MutationObserver(() => {
        if (!el.classList.contains('mat-mdc-tooltip-hide')) return;
        observer.disconnect();
        state.observed = true;
        const box = el.getBoundingClientRect();
        const at = document.elementFromPoint(box.x + box.width/2, box.y + box.height/2);
        state.covered = !!at?.closest('.mat-mdc-tooltip-panel');
      });
      observer.observe(el,{attributes:true,attributeFilter:['class']});
      return state;
    });
    await page.mouse.move(1,1);
    await tip.waitFor({state:'detached'});
    assert.deepEqual(await hiding.jsonValue(),{observed:true,covered:false},'A disappearing Unit hint must release the pointer');
    await hiding.dispose();
    console.log('native_booklet_options=closing-review-target-hint-releases-the-pointer-before-removal:passed');
    let entered = false;
    for (const [width,height] of [[320,568],[568,320],[1280,900],[320,568]]) {
      await page.setViewportSize({width,height});
      await nextFrame();
      await comment.scrollIntoViewIfNeeded();
      const area = await comment.evaluate(el => {
        const scroll = el.closest('.scrollable-area').getBoundingClientRect();
        const field = el.getBoundingClientRect();
        const drawer = el.closest('mat-sidenav').getBoundingClientRect();
        const frame = document.querySelector('iframe.unitHost').getBoundingClientRect();
        const backdrop = document.querySelector('.mat-drawer-backdrop').getBoundingClientRect();
        return {
          fits:scroll.height >= field.height && field.top >= scroll.top - 1 && field.bottom <= scroll.bottom + 1,
          aligned:Math.abs(drawer.top - (innerWidth === 1280 ? frame.top : 0)) <= 1 &&
            Math.abs(drawer.top - backdrop.top) <= 1 && drawer.bottom <= innerHeight + 1
        };
      });
      assert.deepEqual(area,{fits:true,aligned:true},'Readable review form at ' + width + ' × ' + height);
      await comment.click();
      if (!entered) {
        await page.keyboard.insertText(text);
        entered = true;
      }
      assert.equal(await comment.inputValue(),text);
      await page.screenshot({path:join(output,'trial-comment-' + width + '.png')});
    }
    await by('comment-diag-priority1').locator('input').check();
    const saved = nativeBrowserReply(page,'PUT','/test/' + id + '/unit/PAGES/review');
    await by('comment-diag-submit').click();
    assert.equal((await saved).status(),201);
    await settle(false);
    const notice = page.locator('.snackbar-comment-saved');
    await notice.waitFor();
    await open();
    await reviewerInView('reopening a scrolled form');
    assert.equal(await comment.inputValue(),'');
    await comment.fill('Weiterer Entwurf');
    await nextFrame();
    const clear = await notice.evaluate(message => {
      const top = message.getBoundingClientRect().top;
      return ['comment-diag-close','comment-diag-submit'].map(id => {
        const button = document.querySelector('[data-cy="' + id + '"]');
        const box = button.getBoundingClientRect();
        return !button.disabled && box.bottom <= top && button.contains(document.elementFromPoint(
          box.x + box.width / 2, box.y + box.height / 2));
      });
    });
    assert.deepEqual(clear,[true,true],'Review actions stay above the save notification');
    await comment.fill('');
    console.log('native_booklet_options=immediate-comment-reopen-keeps-actions-above-save-notice:passed');
    await by('comment-toolbar-show-list').click();
    const listed = by('comment-list-unit-comments').filter({hasText:text});
    await listed.waitFor();
    await page.keyboard.press('Tab');
    assert.ok(await listed.evaluate(el => document.activeElement?.contains(el)),
      'Tab after the toolbar reaches the stored Unit comment');
    await page.keyboard.press('Enter');
    await by('comment-diag-delete').waitFor();
    assert.equal(await comment.inputValue(),text);
    for (const [width,height] of [[320,772],[320,834],[320,866],[360,740],[480,320],[568,320],[320,568]]) {
      await page.setViewportSize({width,height});
      await nextFrame();
      await comment.scrollIntoViewIfNeeded();
      const readable = await comment.evaluate(el => {
        const area = el.closest('.scrollable-area').getBoundingClientRect();
        const field = el.getBoundingClientRect();
        return field.top >= area.top - 1 && field.bottom <= area.bottom + 1;
      });
      assert.ok(readable,'All lines stay in view when the Delete button appears at ' + width + ' × ' + height);
    }
    console.log('native_booklet_options=listed-comment-opens-by-keyboard-with-edit-and-delete-controls:passed');
    await by('comment-toolbar-show-list').click();
    await listed.waitFor();
    await by('comment-toolbar-back-to').click();
    await nextFrame();
    await reviewerInView('returning from the list');
    assert.equal(await comment.inputValue(), text);
    await comment.scrollIntoViewIfNeeded();
    await by('comment-toolbar-new-comment').click();
    await nextFrame();
    await reviewerInView('starting a new comment');
    assert.equal(await comment.inputValue(), '');
    assert.equal(await by('comment-diag-delete').count(), 0);
    console.log('native_booklet_options=reviewer-in-view-on-reopen-back-and-new:passed');
    await page.keyboard.press('Escape');
    await settle(false);
    await by('time-value').waitFor();
    assert.equal(await by('unit-title').textContent(), title);
    assert.deepEqual(errors,[]);
    console.log('native_booklet_options=trial-comment-survives-rotation-saves-and-reopens-while-timer-runs:passed');
  } finally {
    await page.close();
  }
}

export function checkReviewToolbar(player) {
  return withOwnedNativeParticipantBrowser({scenario:'trial-toolbar',originalUiVersion:'19.2',
    seed:fixture => seed(fixture,player),run});
}
