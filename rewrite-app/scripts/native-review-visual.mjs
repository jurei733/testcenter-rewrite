import assert from 'node:assert/strict';
import {readFile, writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {compareScreenshots} from './exact-rgba-comparison.mjs';
import {captureReviewStates} from './review-visual-states.mjs';
import {nativeBrowserReply, nativeFixtureXml as xml, withOwnedNativeParticipantBrowser}
  from './native-participant-browser-fixture.mjs';

const themes = ['Primar', 'Sekundar', 'Erwachsene'];
const widths = [1280, 390];
const states = ['form', 'filled', 'list', 'edit'];

async function seed({services, password}, themeName, demo, booklet) {
  const admin = {username: 'review-setup', password};
  await services.adminAuth.bootstrapAdminUser(admin);
  const {adminSession} = await services.adminAuth.signIn(admin);
  await services.applicationSettings.patchOriginalApplicationSettings({sessionToken: adminSession.token, themeName});
  const scope = {tenantKey: 'review-theme', workspaceKey: 'review-probe'};
  await services.platform.createTenant({tenantKey: scope.tenantKey, displayName: 'Owned review'});
  await services.platform.createWorkspace({...scope, displayName: 'Owned review'});
  const upload = (fileName, sourceDocument, mediaType = 'application/xml') =>
    services.contentIntake.uploadWorkspaceFile({...scope, fileName, sourceDocument, mediaType});
  const definition = demo.bookletEntries[0].unitEntries[0].unitDefinition;
  await upload('testcenter-demo-player-1.0.html', demo.playerEntries[0].html, 'text/html');
  await upload('unit.xml', xml('Unit', 'unit-xml/17.6',
    '<Metadata><Id>unit-intro</Id><Label>Review Aufgabe</Label></Metadata>' +
    '<Definition player="testcenter-demo-player@1.0.0" type="application/vnd.testcenter.demo+json"><![CDATA[' +
    definition + ']]></Definition>'));
  await upload('booklet.xml', xml('Booklet', 'testcenter-booklet-xml/18.0',
    booklet.slice('<Booklet>'.length, -'</Booklet>'.length)));
  const logins = widths.map(width => '<Login name="review-synthetic-' + width +
    '" mode="run-trial"><Booklet>owned-review</Booklet></Login>').join('');
  await upload('roster.xml', xml('Testtakers', 'testcenter-testtaker-xml/18.0',
    '<Metadata/><Group id="OWNED.REVIEW" label="Review Gruppe">' + logins + '</Group>'));
}

function sameControls(reference, candidate) {
  // Mobile controls wrap. Check their sequence, names, states, typography
  // and colours independently of the resulting coordinates.
  const content = row => ({
    caption: row.caption, toolbarBackground: row.toolbarBackground, toolbarColor: row.toolbarColor,
    labels: row.labels, fields: row.fields, textarea: row.textarea,
    backdropColor: row.backdropColor, unitTitle: row.unitTitle,
    headings: row.headings?.map(({height, ...label}) => label),
    controls: row.controls.map(control => control.tag),
    actions: row.fit.reachable.map(({visible, ...action}) => action),
    buttons: row.buttons.map(({rect, ...button}) => button),
    toolbarButtons: row.toolbarButtons.map(({icon, host, ...button}) => button),
    playerToolbarButtons: row.playerToolbarButtons.map(({icon, host, ...button}) => button)
  });
  assert.deepEqual(content(candidate), content(reference));
}

export function checkReviewState(reference, candidate, width) {
  assert.ok(reference && candidate);
  const {toolbarNames: originalNames, ...original} = reference;
  const {toolbarNames: candidateNames, ...measured} = candidate;
  const actions = ['Neuer Kommentar', 'Kommentarübersicht'];
  if (candidate.caption === 'Kommentarübersicht') actions.unshift('Zurück zum Kommentar');
  assert.deepEqual(candidateNames, actions, 'All icon buttons must have an accessible name');
  assert.equal(originalNames.length, actions.length);
  originalNames.forEach((name, index) => {
    if (name) assert.equal(name, actions[index]);
  });
  assert.ok(candidate.caption && candidate.fit.reachable.length > 0);
  assert.ok(candidate.fit.reachable.every(action => action.visible), 'An enabled review action is not reachable');
  assert.equal(candidate.fit.panel, 0, 'No horizontal scroll in the panel');
  assert.equal(candidate.fit.area, 0, 'No horizontal scroll in the review content');
  if (width === 1280) {
    assert.deepEqual(measured, original, 'Desktop review measurements must match');
    return 'exact-measurements';
  }
  assert.equal(width, 390);
  assert.ok(reference.panel.width > reference.drawer.width, 'Responsive comparison requires actual clipping in IQB');
  assert.deepEqual(candidate.drawer, candidate.panel);
  assert.equal(candidate.drawer.x, reference.drawer.x);
  assert.equal(candidate.drawer.width, reference.drawer.width);
  assert.deepEqual(candidate.header.box, reference.header.box);
  assert.deepEqual(candidate.header.logo, reference.header.logo);
  assert.ok(candidate.header.title.x + candidate.header.title.width <= candidate.header.logo.x);
  const {x, y, height} = candidate.drawer;
  assert.ok(height > 0 && y + height === 844);
  const expectedControls = [...reference.controls, ...reference.buttons];
  const controls = [...candidate.controls, ...candidate.buttons];
  assert.equal(controls.length, expectedControls.length);
  for (const [index, {rect}] of controls.entries()) {
    // The list keeps the inactive form mounted but hidden in both applications.
    const expected = expectedControls[index].rect;
    if (expected.width === 0 && expected.height === 0) {
      assert.deepEqual(rect, expected, 'Inactive fields must remain hidden in the list');
      continue;
    }
    assert.ok(rect.x >= x && rect.width > 0 && rect.height > 0 && rect.x + rect.width <= width,
      'The entire width of each field and button must fit inside the drawer');
  }
  sameControls(reference, candidate);
  return 'responsive';
}

export async function compareNativeReview({metrics: reference, artifacts, demo, xml: booklet}) {
  const metrics = {}, paint = {}, errors = [], comparisons = {};
  async function run({browser, base, output}, theme) {
    for (const width of widths) {
      const page = await browser.newPage({viewport: {width, height: width === 1280 ? 720 : 844}, locale: 'de-DE'});
      page.setDefaultTimeout(15_000);
      page.on('pageerror', error => errors.push(error.name));
      try {
        await page.goto(base + '/app/native-start/login');
        const user = 'review-synthetic-' + width;
        await page.getByRole('textbox', {name: 'Anmeldename', exact: true}).fill(user);
        const signed = nativeBrowserReply(page, 'PUT', '/session/login');
        await page.locator('[data-cy=login-user]').click();
        const response = await signed;
        assert.equal(response.status(), 200);
        assert.equal((await response.json()).loginName, user);
        const saved = nativeBrowserReply(page, 'PUT', path => path.endsWith('/review'));
        await captureReviewStates({page, theme, width, metrics, artifacts: output});
        const receipt = await saved;
        assert.equal(receipt.status(), 201);
        const comment = receipt.request().postDataJSON();
        assert.equal(comment.entry, 'Eigener synthetischer Kommentar');
        assert.equal(comment.reviewer, 'Review Person');
        assert.equal(comment.priority, 1);
        assert.equal(comment.categories, 'tech');
        for (const state of states) {
          const key = theme + '-' + width + '-' + state;
          const files = await Promise.all([artifacts, output].map(folder => readFile(join(folder, key + '.png'))));
          paint[key] = await compareScreenshots(page, ...files);
          comparisons[key] = checkReviewState(reference[key], metrics[key], width);
          console.log('native_review_comparison=' + key + ':' + comparisons[key]);
        }
      } catch (error) {
        await page.screenshot({path: join(output, width + '-failure.png')}).catch(() => {});
        throw error;
      } finally {
        await page.close();
      }
    }
  }
  let passed = false;
  try {
    for (const theme of themes) {
      await withOwnedNativeParticipantBrowser({scenario: 'review-' + theme, originalUiVersion: '19.0',
        seed: fixture => seed(fixture, theme, demo, booklet), run: fixture => run(fixture, theme)});
    }
    assert.deepEqual(errors, []);
    assert.deepEqual(Object.keys(comparisons), Object.keys(reference));
    assert.equal(Object.keys(comparisons).length, 24);
    passed = true;
  } finally {
    await writeFile(join(artifacts, 'native-review-comparison.json'), JSON.stringify({
      passed, metrics, paint, errors, comparisons, exactPixels: Object.values(paint).filter(frame => !frame.differingPixels).length
    }, null, 2) + '\n');
  }
}
