import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {nativeBrowserReply, nativeFixtureXml as xml} from './native-participant-browser-fixture.mjs';
import {waitForViewportPaint} from './smoke-deadline.mjs';

const keypads = [
  ['keypad-numbers', '12345', '1'],
  ['keypad-symbols', '12345', 'Stern'],
  ['keypad-symbols-alt', '123', 'Apfel']
];
const textField = ['text-field', 'Beta'];
// A participant's login keypad can be a poor fit for a particular booklet's release word.
const blocks = ['sample', '12345', '123', '789', '12340', 'Z'];
const customTitle = 'Bitte Eingabe prüfen';
const customBody = 'Vergleiche den Code auf deiner Karte mit deiner Eingabe und versuche es noch einmal.';
const viewports = [[1280,800],[900,650],[768,1024],[667,375],[390,844],[320,568]];

export async function seedKeypads(upload, password) {
  await upload('locks.xml', xml('Booklet', 'testcenter-booklet-xml/18.0',
    '<Metadata><Id>ENTRY.LOCKS</Id><Label>Freigaben</Label></Metadata>' +
    '<Units><Unit id="ENTRY.UNIT" label="Start"/>' + blocks.map((word, i) =>
      '<Testlet id="block' + i + '" label="Abschnitt ' + i + '"><Restrictions>' +
      '<CodeToEnter code="' + word + '">Bitte Karte ' + i + ' verwenden.</CodeToEnter></Restrictions>' +
      '<Unit id="ENTRY.UNIT" alias="NEXT' + i + '" label="Aufgabe ' + i + '"/></Testlet>'
    ).join('') + '</Units>'));
  const member = ([type, code]) =>
    '<Login name="entry-' + type + '" pw="' + password + '" mode="run-hot-return">' +
    ['FIRST', 'NEXT', 'LOCKS'].map(id => '<Booklet codes="' + code + '">ENTRY.' + id + '</Booklet>').join('') +
    (type === 'text-field' ? '' : '<ViewSettings><codeInput><type>' + type + '</type><length>' + code.length +
    '</length></codeInput></ViewSettings>') + '</Login>';
  await upload('keypads.xml', xml('Testtakers', 'testcenter-testtaker-xml/18.0',
    '<Metadata/><Group id="ENTRY.KEYPADS" label="Codes">' + keypads.map(member).join('') + '</Group>'));
  await upload('textfield.xml', xml('Testtakers', 'testcenter-testtaker-xml/18.0',
    '<Metadata/><CustomTexts><CustomText key="login_codeInputErrorTitle">' + customTitle + '</CustomText>' +
    '<CustomText key="login_codeInputErrorBody">' + customBody + '</CustomText></CustomTexts>' +
    '<Group id="ENTRY.FIELD" label="Text">' + member(textField) + '</Group>'));
}

async function exerciseLocks(page, type, output) {
  const task = page.frameLocator('iframe.unitHost').getByText('Testaufgabe');
  const lock = page.locator('tc-code-input.unit-lock-code');
  const pictures = type === 'keypad-symbols-alt';
  await setViewport(page, 1280, 800);
  await page.locator('[data-cy="booklet-ENTRY.LOCKS"] button').first().click();
  await task.waitFor();
  for (const [i, word] of blocks.entries()) {
    await page.locator('[data-cy="unit-navigation-forward"]').click();
    await lock.getByText('Bitte Karte ' + i + ' verwenden.', {exact: true}).waitFor();
    const keypad = pictures ? word === '123' : ['12345', '123', '789'].includes(word);
    const field = lock.locator('input[data-cy="code-input"]');
    const keys = lock.locator('button[data-cy^="code-btn-"]');
    const evidence = type + ' block ' + i;
    if (i === 0 || keypad) {
      await setViewport(page, 320, 568);
    }
    await page.screenshot({path:join(output,type + '-block-' + i + '.png')});
    if (i === 0 || keypad) {
      const bounds = await lock.evaluate(root => {
        const panel = root.closest('.lock-overlay');
        const outside = [];
        for (const element of root.querySelectorAll('button, input, p, h2')) {
          const rect = element.getBoundingClientRect();
          if (rect.left < -0.5 || rect.right > innerWidth + 0.5) {
            outside.push([element.dataset.cy ?? element.tagName, rect.left, rect.right]);
          }
        }
        return {overflow:panel.scrollWidth - panel.clientWidth, outside};
      });
      assert.deepEqual(bounds, {overflow:0, outside:[]}, evidence + ' fits at 320px');
    }
    assert.equal(await field.isVisible(), !keypad, evidence + ' text field');
    assert.equal(await keys.count(), keypad ? (pictures ? 6 : 9) : 0, evidence + ' keys');
    if (keypad) {
      assert.equal(await lock.locator('fieldset button').count(), word.length);
      for (const [position, digit] of Array.from(word).entries()) {
        await lock.locator('[data-cy="code-btn-' + digit + '"]').click();
        if (position + 1 < word.length) {
          await lock.locator('fieldset .filled').nth(position).waitFor();
          assert.equal(await lock.locator('fieldset .filled').count(), position + 1, evidence);
        }
      }
    } else {
      const next = lock.getByRole('button', {name:'Weiter', exact:true});
      assert.equal(await next.isDisabled(), true);
      await field.fill(word);
      await next.click();
    }
    await lock.waitFor({state:'detached'});
    await page.locator('[data-cy="unit-title"]').filter({hasText:'Aufgabe ' + i}).waitFor();
    await task.waitFor();
    if (i === 0 || keypad) await setViewport(page, 1280, 800);
  }
}

async function openField(page, base, type, password) {
  await page.goto(base + '/app/');
  await page.getByRole('textbox', {name:'Anmeldename', exact:true}).fill('entry-' + type);
  const login = page.locator('[data-cy="login-user"]');
  await login.click();
  await page.getByLabel('Kennwort', {exact:true}).fill(password);
  await login.click();
  await page.locator('app-native-code-login').waitFor();
}

async function setViewport(page, width, height) {
  await page.setViewportSize({width,height});
  await waitForViewportPaint(page);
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
      await openField(page, base, type, password);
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
      for (const [width, height] of viewports) {
        await setViewport(page, width, height);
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
      await exerciseLocks(page, type, output);
      assert.equal(attempts.length, 1);
    } finally {
      await writeFile(join(output,'keypads.json'), JSON.stringify({version, evidence, problems}, null, 2) + '\n');
      await page.close();
    }
  }
  assert.deepEqual(problems, []);
  console.log('starter_access=' + version + '-numeric-symbol-and-picture-keypads:passed');
  console.log('starter_access=' + version + '-booklet-words-with-login-keypads:passed');
  console.log('starter_access=' + version + '-shorter-block-word-submits-on-its-final-key:passed');
}

// Render a controlled rejection for a valid fixture value. This part tests the
// layout of feedback independently from the real sign-in above.
export async function exerciseCodeFeedback({browser, base, password, output}, version) {
  const layouts = [];
  const problems = [];
  for (const [type, code] of [...keypads, textField]) {
    const page = await browser.newPage({locale:'de-DE', serviceWorkers:'block'});
    page.on('pageerror', error => problems.push(type + ' ' + error.name));
    try {
      await openField(page, base, type, password);
      const host = page.locator('app-native-code-login');
      const field = host.getByRole('textbox', {name:'Code', exact:true});
      const text = type === 'text-field';
      if (text) {
        await field.fill(code[0]);
        assert.equal(await host.locator('[data-cy="continue"]').isDisabled(), true);
        await field.fill(code);
        const clear = host.getByRole('button', {name:'Code löschen', exact:true});
        if (await clear.count() === 1) {
          await clear.click();
          assert.equal(await field.inputValue(), '');
          await field.fill(code);
        } else problems.push('Missing text clear name');
      }
      await setViewport(page, 900, 650);
      const form = host.locator('.form');
      const initial = await form.boundingBox();
      await page.route(base + '/session/person', route => route.fulfill({status:400, json:{}}), {times:1});
      const submit = async () => {
        if (text) await field.press('Enter');
        else for (const digit of code) await host.locator('[data-cy="code-btn-' + digit + '"]').click();
      };
      const rejected = nativeBrowserReply(page, 'PUT', '/session/person', 400);
      await submit();
      await rejected;
      const bubble = host.getByRole('alert').filter({has:page.locator('[data-cy="login-code-problem"]')});
      await bubble.waitFor();
      const current = await form.boundingBox();
      if (Math.abs(current.width - initial.width) > 1 || Math.abs(current.x - initial.x) > 1) {
        problems.push(type + ' feedback resized form from ' + initial.width + ' to ' + current.width);
      }
      const title = await bubble.locator('[data-cy="login-code-problem"]').innerText();
      const body = await bubble.locator('[data-cy="login-code-problem-instruction"]').innerText();
      if (title.trim() !== (text ? customTitle : 'Ups, falscher Code!')) problems.push(type + ' unexpected heading');
      assert.equal(body.trim(), text ? customBody : 'Versuche es noch einmal.');
      if (await page.getByRole('main').count() !== 1 || await host.getByRole('main').count() !== 1) {
        problems.push(type + ' missing or duplicate main');
      }
      for (const [width, height] of viewports) {
        await setViewport(page, width, height);
        await bubble.scrollIntoViewIfNeeded();
        const layout = await bubble.evaluate(alert => {
          const root = alert.closest('.form');
          const bounds = root.getBoundingClientRect();
          const outside = [];
          for (const node of root.querySelectorAll('button, input, mat-form-field, .intro-text, [role=alert], [role=alert] p')) {
            const rect = node.getBoundingClientRect();
            if (rect.left < Math.max(0, bounds.left) - .5 || rect.right > Math.min(innerWidth, bounds.right) + .5) {
              outside.push(node.dataset.cy ?? node.tagName);
            }
          }
          const style = getComputedStyle(alert);
          const box = alert.getBoundingClientRect();
          const visible = box.top >= -.5 && box.bottom <= innerHeight + .5 &&
            alert.contains(document.elementFromPoint(box.left + box.width/2, box.top + box.height/2));
          const arrow = alert.querySelector('svg');
          const tail = getComputedStyle(arrow);
          const paint = style.backgroundColor === 'rgb(255, 255, 255)' && style.borderWidth === '3px' &&
            (tail.display === 'none' || (tail.fill === style.backgroundColor &&
              tail.stroke === style.borderColor && tail.strokeWidth === style.borderWidth));
          const outlet = root.closest('.native-login-outlet');
          const overflow = Math.max(outlet.scrollWidth - outlet.clientWidth,
            document.documentElement.scrollWidth - innerWidth);
          return {outside, visible, paint, overflow};
        });
        layouts.push({type, width, height, ...layout});
        if (!layout.visible || !layout.paint || layout.outside.length || layout.overflow > 0) {
          problems.push(type + ' ' + width + ' ' + JSON.stringify(layout));
        }
        if ([1280,320].includes(width)) {
          await page.screenshot({path:join(output,type + '-feedback-' + width + '.png'),fullPage:true});
        }
      }
      if (text) await field.fill(code);
      const accepted = nativeBrowserReply(page, 'PUT', '/session/person', 200);
      await submit();
      await accepted;
      await page.locator('[data-cy="booklet-ENTRY.FIRST"]').waitFor();
      await page.locator('[data-cy="booklet-ENTRY.NEXT"]').waitFor();
    } finally {
      await writeFile(join(output,'code-feedback.json'), JSON.stringify({version, layouts, problems}, null, 2) + '\n');
      await page.close();
    }
  }
  assert.deepEqual(problems, []);
  console.log('starter_access=' + version + '-code-feedback-and-resubmission:passed');
}
