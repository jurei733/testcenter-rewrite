import assert from 'node:assert/strict';
import {join} from 'node:path';

const button = (root, name) => root.getByRole('button', {name,exact:true});
const field = (root, name) => root.getByLabel(name, {exact:true});
const actor = 'north-monitor';
const writesProfile = request => request.method() === 'PATCH' &&
  /^\/api\/v1\/admin\/users\/[^/]+$/u.test(new URL(request.url()).pathname);

async function edit(root) {
  await button(root,actor).click();
  const editor = root.locator('app-native-delegated-profile');
  await editor.locator('summary').click();
  await field(editor,'Anzeigename').waitFor();
  return editor;
}

async function save(page, expected) {
  const response = page.waitForResponse(item => writesProfile(item.request()));
  await button(page.getByRole('alertdialog'), 'Speichern').click();
  const result = await response;
  assert.equal(result.status(),200);
  assert.deepEqual(result.request().postDataJSON(), expected);
  const {adminUser} = await result.json();
  assert.equal(adminUser.username, actor);
  assert.equal(adminUser.status, 'active');
  await page.getByText('Kontoprofil gespeichert.', {exact:true}).waitFor();
  return adminUser;
}

export async function checkDelegatedProfile({page, root, open, openDirectory, output}) {
  const writes = [];
  page.on('request', request => {if(writesProfile(request)) writes.push(request.method());});
  const editor = await edit(root);
  const name = field(editor,'Anzeigename'), submit = button(editor,'Profil speichern');
  const first = field(editor,'Text 1'), second = field(editor,'Text 2');
  const displayName = 'Studienleitung Ω';
  const labels = {gm_headline:'  Eigene Überschrift\n  ', gm_control_pause:''};
  await name.fill('  ' + displayName + ' ');
  await submit.click();
  await button(page.getByRole('alertdialog'), 'Abbrechen').click();
  await button(editor,'Text hinzufügen').click();
  await field(editor,'Kennung 1').fill('Unzulässige Kennung');
  assert.ok(await submit.isDisabled());
  await field(editor,'Kennung 1').fill(' gm_headline ');
  await first.fill(labels.gm_headline);
  await button(editor,'Text hinzufügen').click();
  await field(editor,'Kennung 2').fill('gm_headline');
  assert.ok(await submit.isDisabled());
  await field(editor,'Kennung 2').fill('gm_control_pause');
  assert.deepEqual(writes, []);
  await page.setViewportSize({width:320,height:650});
  await editor.locator('summary').scrollIntoViewIfNeeded();
  await page.screenshot({path:join(output,'profile-editor-320.png')});
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  await submit.click();
  const initial = await save(page, {displayName, customTexts:labels});
  assert.deepEqual(initial.customTexts, labels);
  await page.reload();
  await edit(root);
  assert.equal(await name.inputValue(), displayName);
  assert.equal(await first.inputValue(), labels.gm_headline);
  assert.equal(await second.inputValue(), '');
  console.log('native_delegation=cancel-validate-and-save-display-name-and-exact-account-texts:passed');

  // A second operator commits a change while the first is reviewing the draft.
  await first.fill('Erster Entwurf');
  await submit.click();
  await page.getByRole('alertdialog').waitFor();
  const other = await open(1280, 'nord-verwaltung');
  const parallel = await edit(await openDirectory(other));
  const latest = {...labels, gm_control_pause:'Unterbrechen'};
  await field(parallel,'Text 2').fill(latest.gm_control_pause);
  await button(parallel,'Profil speichern').click();
  const concurrent = await save(other,{customTexts:latest});
  assert.equal(concurrent.displayName,displayName);
  await page.bringToFront();
  await button(page.getByRole('alertdialog'),'Speichern').click();
  await root.getByRole('alert').filter({hasText:'Das Konto hat sich geändert.'}).waitFor();
  assert.equal(await first.inputValue(),'Erster Entwurf');
  assert.deepEqual(writes, ['PATCH']);
  await page.reload();
  await edit(root);
  assert.equal(await first.inputValue(),latest.gm_headline);
  assert.equal(await second.inputValue(),latest.gm_control_pause);
  await name.fill(actor);
  await submit.click();
  const named = await save(page,{displayName:actor});
  assert.deepEqual(named.customTexts,latest);
  await edit(root);
  await button(editor,'Text 1 entfernen').click();
  await button(editor,'Text 1 entfernen').click();
  await submit.click();
  await page.getByText(/Alle eigenen Texte entfernen/).waitFor();
  const cleared = await save(page,{customTexts:{}});
  assert.deepEqual(cleared.customTexts,{});
  assert.equal(cleared.displayName,actor);
  assert.deepEqual(writes, ['PATCH','PATCH','PATCH']);
  await page.setViewportSize({width:390,height:844});
  console.log('native_delegation=concurrent-profile-change-preserved-unrelated-fields-and-explicit-clear:passed');
}
