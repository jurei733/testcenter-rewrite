import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {nativeBrowserReply, nativeFixtureXml as xml} from './native-participant-browser-fixture.mjs';

const keypads = [
  ['keypad-numbers', '12345', '1'],
  ['keypad-symbols', '12345', 'Stern'],
  ['keypad-symbols-alt', '123', 'Apfel']
];

export async function seedKeypads(upload, password) {
  const members = keypads.map(([type, code]) =>
    '<Login name="entry-' + type + '" pw="' + password + '" mode="run-hot-return">' +
    ['FIRST', 'NEXT'].map(id => '<Booklet codes="' + code + '">ENTRY.' + id + '</Booklet>').join('') +
    '<ViewSettings><codeInput><type>' + type + '</type><length>' + code.length +
    '</length></codeInput></ViewSettings></Login>').join('');
  await upload('keypads.xml', xml('Testtakers', 'testcenter-testtaker-xml/18.0',
    '<Metadata/><Group id="ENTRY.KEYPADS" label="Codes">' + members + '</Group>'));
}

export async function exerciseKeypads({browser, base, password, output}, version) {
  const evidence = [];
  const problems = [];
  for (const [type, code, name] of keypads) {
    const page = await browser.newPage({viewport: {width: 1280, height: 800}, locale: 'de-DE'});
    const cy = key => page.locator('[data-cy="' + key + '"]');
    const keypad = page.locator('tc-code-keypad-form');
    const key = value => cy('code-btn-' + value);
    const clear = keypad.locator('button.delete-button');
    const attempts = [];
    page.on('pageerror', error => problems.push(type + ' ' + error.name));
    page.on('request', request => {
      if (request.method() === 'PUT' && new URL(request.url()).pathname === '/session/person') attempts.push(request);
    });
    try {
      await page.goto(base + '/app/');
      await page.getByRole('textbox', {name:'Anmeldename', exact:true}).fill('entry-' + type);
      await cy('login-user').click();
      await page.getByLabel('Kennwort', {exact:true}).fill(password);
      await cy('login-user').click();
      await key(1).waitFor();
      assert.equal(await keypad.locator('fieldset button').count(), code.length);
      const grid = keypad.locator('.button-grid');
      assert.equal(await grid.locator('button').count(), type === 'keypad-symbols-alt' ? 6 : 9);
      if (await grid.getByRole('button', {name, exact:true}).count() !== 1) problems.push(type + ' first key name');
      if (await keypad.getByRole('button', {name:'Letztes Zeichen löschen', exact:true}).count() !== 1) {
        problems.push(type + ' delete name');
      }
      await key(1).press('Enter');
      await keypad.locator('fieldset .filled').waitFor();
      await keypad.evaluate(root => Promise.all(Array.from(root.querySelectorAll('img'), img => img.decode())));
      for (const [width, height] of [[1280,800],[900,650],[768,1024],[667,375],[390,844],[320,568]]) {
        await page.setViewportSize({width,height});
        await page.evaluate(async () => {
          await document.fonts.ready;
          await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
        });
        const layout = await keypad.evaluate(root => {
          const outside = [];
          const covered = [];
          const offCenter = [];
          const form = root.closest('.form').getBoundingClientRect();
          const title = document.querySelector('[data-cy="header"] h1').getBoundingClientRect();
          const logo = document.querySelector('[data-cy="header"] .logo img').getBoundingClientRect();
          if (logo.left - title.right < 7.5) covered.push('header');
          for (const button of root.querySelectorAll('button')) {
            const rect = button.getBoundingClientRect();
            const id = button.dataset.cy ?? (button.classList.contains('delete-button') ? 'delete' : 'selection');
            if (rect.left < Math.max(0, form.left) - 0.5 || rect.right > Math.min(innerWidth, form.right) + 0.5 ||
              rect.width < 40 || rect.height < 40) outside.push(id);
            const x = rect.left + rect.width / 2, y = rect.top + rect.height / 2;
            if (y >= 0 && y < innerHeight && !button.contains(document.elementFromPoint(x, y))) covered.push(id);
            const image = button.querySelector('img');
            if (image) {
              const box = image.getBoundingClientRect();
              if (!image.complete || !image.naturalWidth || box.width < 32 ||
                Math.abs(box.left + box.width / 2 - rect.left - rect.width / 2) > 1 ||
                Math.abs(box.top + box.height / 2 - rect.top - rect.height / 2) > 1) offCenter.push(id);
            }
          }
          const instructions = root.querySelector('.intro-text')?.getBoundingClientRect();
          if (instructions && (instructions.left < form.left - 0.5 || instructions.right > form.right + 0.5)) {
            outside.push('instructions');
          }
          return {outside, covered, offCenter, overflow: document.documentElement.scrollWidth - innerWidth};
        });
        evidence.push({type, width, height, ...layout});
        if (layout.outside.length || layout.covered.length || layout.offCenter.length || layout.overflow > 0) {
          problems.push(type + ' ' + width + ' ' + JSON.stringify(layout));
        }
        if ([1280,320,390].includes(width)) {
          await page.screenshot({path:join(output,type + '-' + width + '.png'),fullPage:true});
        }
      }
      await clear.press('Enter');
      await keypad.locator('fieldset .filled').waitFor({state:'detached'});
      for (const value of code.slice(0, -1)) await key(value).click();
      assert.equal(attempts.length, 0);
      const session = nativeBrowserReply(page, 'PUT', '/session/person', 200);
      await key(code.at(-1)).press('Space');
      await session;
      await cy('booklet-ENTRY.FIRST').waitFor();
      await cy('booklet-ENTRY.NEXT').waitFor();
      assert.equal(attempts.length, 1);
    } finally {
      await writeFile(join(output,'keypads.json'), JSON.stringify({version, evidence, problems}, null, 2) + '\n');
      await page.close();
    }
  }
  assert.deepEqual(problems, []);
  console.log('starter_access=' + version + '-numeric-symbol-and-picture-keypads:passed');
}
