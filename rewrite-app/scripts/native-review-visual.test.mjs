import assert from 'node:assert/strict';
import test from 'node:test';
import {checkReviewState} from './native-review-visual.mjs';

function example(width, list = false) {
  const hidden = {x: 0, y: 0, width: 0, height: 0};
  const drawer = {x: width === 390 ? 39 : 580, y: 165, width: width === 390 ? 351 : 700,
    height: width === 390 ? 679 : 555};
  const actions = ['Neuer Kommentar', 'Kommentarübersicht'];
  if (list) actions.unshift('Zurück zum Kommentar');
  const field = list ? hidden : {x: drawer.x + 10, y: 240, width: 300, height: 48};
  const reference = {
    caption: list ? 'Kommentarübersicht' : 'Kommentar bearbeiten',
    header: {box: {width, height: 56}, logo: {x: width - 113}, title: {x: 70, width: 134}},
    labels: [{text: 'Kategorie'}], fields: [{type: 'text', value: 'Review Person'}],
    drawer, panel: {...drawer, width: 700},
    toolbarNames: actions.map(() => null),
    toolbarButtons: actions.map(() => ({disabled: false, icon: {}, host: {}})),
    playerToolbarButtons: [],
    controls: [{tag: 'MAT-FORM-FIELD', rect: field}],
    buttons: [{text: 'Schließen', rect: field}],
    fit: {area: 0, panel: 0, reachable: [{action: 'comment-toolbar-new-comment',
      text: '', disabled: false, visible: width === 1280}]}
  };
  const candidate = structuredClone(reference);
  candidate.panel = {...drawer};
  candidate.toolbarNames = actions;
  candidate.fit.reachable[0].visible = true;
  return {reference, candidate};
}

test('Review requires identical desktop measurements including fractional header placement', () => {
  const {reference, candidate} = example(1280);
  assert.equal(checkReviewState(reference, candidate, 1280), 'exact-measurements');
  candidate.header.title.x += 1 / 128;
  assert.throws(() => checkReviewState(reference, candidate, 1280), /Desktop review/);
});

test('Review keeps the inactive form hidden on the list and requires visible controls on the form', () => {
  const list = example(390, true);
  assert.equal(checkReviewState(list.reference, list.candidate, 390), 'responsive');
  const form = example(390);
  assert.equal(checkReviewState(form.reference, form.candidate, 390), 'responsive');
  const hidden = list.candidate.controls[0].rect;
  list.candidate.controls[0].rect = form.candidate.controls[0].rect;
  form.candidate.controls[0].rect = hidden;
  assert.throws(() => checkReviewState(list.reference, list.candidate, 390), /Inactive/);
  assert.throws(() => checkReviewState(form.reference, form.candidate, 390), /entire width/);
});

test('Responsive Review must preserve content, values, controls, action targets and names', () => {
  const {reference, candidate} = example(390);
  for (const change of [
    row => { row.labels[0].text = 'Other'; },
    row => { row.fields[0].value = ''; },
    row => { row.buttons[0].text = 'New'; },
    row => { row.toolbarNames[0] = null; },
    row => { row.fit.reachable[0].action = 'unknown'; },
    row => { row.fit.reachable[0].disabled = true; },
    row => { row.fit.reachable[0].visible = false; },
    row => { row.controls = []; },
    row => { row.controls[0].rect.x = 38.99; },
    row => { row.buttons[0].rect.width = 342; },
    row => { row.fit.area = 1; },
    row => { row.fit.panel = 1; },
    row => { row.header.title.width = 280; },
    row => { row.drawer.height -= 1; }
  ]) {
    const changed = structuredClone(candidate);
    change(changed);
    assert.throws(() => checkReviewState(reference, changed, 390), assert.AssertionError, change.toString());
  }
});
