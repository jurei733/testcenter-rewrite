// Isolated directory only. Every actor uses the visible operator sign-in.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {nativeBrowserReply, withOwnedNativeParticipantBrowser} from './native-participant-browser-fixture.mjs';
import {checkDelegatedProfile} from './native-delegated-profile-smoke.mjs';

const tenant = 'Nord';
const label = 'Raum A';
const directory = ['raum-lesen','raum-leitung'];
const button = (owner, name) => owner.getByRole('button', {name,exact:true});
const field = (owner, name) => owner.getByLabel(name, {exact:true});

async function seed({services, password}) {
  const owner = {username:'institut', password};
  await services.adminAuth.bootstrapAdminUser(owner);
  const {adminSession} = await services.adminAuth.signIn(owner);
  const create = async (username, role) => {
    const initial = password + ' one';
    await services.adminDirectory.createAdminUser({sessionToken:adminSession.token, username,
      password:initial, roleAssignments:[role].flat()});
    const login = await services.adminAuth.signIn({username,password:initial});
    await services.adminAuth.changeOwnPassword({sessionToken:login.adminSession.token,password});
  };
  for (const tenantKey of ['north','south']) {
    const scope = {tenantKey, workspaceKey:'room'};
    await services.platform.createTenant({tenantKey, displayName:tenant});
    await services.platform.createWorkspace({...scope, displayName:label});
    await create(tenantKey + '-monitor',{role:'study_monitor', ...scope});
    if (tenantKey === 'north') await create('nord-verwaltung',{role:'tenant_admin',tenantKey});
    else await create('sued-konto',{role:'workspace_admin', ...scope, accessMode:'read_only'});
  }
  await create('beide-verwaltungen', ['north','south'].map(tenantKey => ({role:'tenant_admin',tenantKey})));
  await create('beide-archive', ['north','south'].map(tenantKey =>
    ({role:'workspace_admin',tenantKey,workspaceKey:'room',accessMode:'read_write'})));
}

async function distinguishRooms(open,output) {
  const rooms = ['Raum A (north / room)','Raum A (south / room)'];
  for (const [user, cards] of [['beide-archive',true],['beide-verwaltungen',false]]) {
    const page = await open(390,user);
    if (cards) {
      const entries = page.locator('tc-test-card[data-cy^="workspace-card-"]');
      await entries.nth(1).waitFor();
      await page.screenshot({path:join(output, 'workspace-cards.png')});
      assert.equal(await entries.count(),2);
      for (const room of rooms) {
        await entries.filter({hasText:room}).getByRole('button').click();
        await page.getByRole('heading',{name:'Verwaltung "' + room + '" (RW)',exact:true}).waitFor();
        await page.goBack();
      }
    } else {
      await button(page,'Mandantenrollen verwalten').click();
      const tenants = page.getByRole('menuitem');
      await tenants.nth(1).waitFor();
      assert.deepEqual((await tenants.allInnerTexts()).map(s=>s.trim()).sort(),['Nord (north)','Nord (south)']);
      await tenants.filter({hasText:'Nord (north)'}).click();
      await page.getByRole('heading',{name:'Nord (north)',exact:true}).waitFor();
      await button(page,'Mandantenrolle entziehen: nord-vertretung').waitFor();
      await page.getByRole('link',{name:'Zurück zur Auswahl'}).click();
    }
    for (const [index,room] of rooms.entries()) {
      await button(page,'Konten verwalten').click();
      const items = page.getByRole('menuitem');
      await items.nth(1).waitFor();
      assert.deepEqual((await items.allInnerTexts()).map(s=>s.trim()).sort(),rooms);
      if (!index) await page.screenshot({path:join(output,user + '-destinations.png')});
      await items.filter({hasText:room}).click();
      const root = page.locator('app-native-delegated-administration');
      await root.getByRole('heading',{name:room,exact:true}).waitFor();
      await button(root,index?'south-monitor':'north-monitor').waitFor();
      assert.equal(await button(root,index?'north-monitor':'south-monitor').count(),0);
      assert.equal(await button(root,'sued-konto').count(),!cards && index ? 1 : 0);
      assert.equal(await button(root,directory[0]).count(),!cards && !index ? 1 : 0);
      await root.getByRole('link',{name:'Zur Übersicht'}).click();
    }
  }
  console.log('native_delegation=duplicate-tenant-and-workspace-names-open-distinct-directories:passed');
}

async function signIn(page, base, username, password) {
  await page.goto(base + '/app/ops?ui=original');
  await page.locator('#adminUsername').fill(username);
  await page.locator('#adminPassword').fill(password);
  const signed = nativeBrowserReply(page, 'POST', '/api/v1/admin/auth/sign-in');
  await page.locator('#adminSignInButton').click();
  assert.equal((await signed).status(),200);
}

async function confirm(page, name) {
  const dialog = page.getByRole('alertdialog');
  await button(dialog,name).click();
  await dialog.waitFor({state:'hidden'});
}

async function tenantDirectory(page,password) {
  await button(page, 'Mandantenrollen verwalten').click();
  const menu = page.getByRole('menu');
  await menu.getByText(tenant,{exact:true}).waitFor();
  assert.equal(await menu.getByRole('menuitem').count(),1);
  await menu.getByText(tenant,{exact:true}).click();
  const root = page.locator('app-native-tenant-administration');
  await root.getByRole('heading',{name:tenant,exact:true}).waitFor();
  await field(root,'Anmeldename').fill('nord-vertretung');
  await field(root,'Startkennwort').fill(password + ' initial');
  await button(root,'Konto anlegen').click();
  const granted = button(root,'Mandantenrolle entziehen: nord-vertretung');
  await granted.waitFor();
  await page.reload();
  await granted.waitFor();
  await field(root,'Anmeldename suchen').fill('nord-vertretung');
  await button(root,'Suchen').click();
  await root.locator('[data-tenant-role-user]').nth(1).waitFor({state:'detached'});
  await root.locator('main[aria-busy="false"]').waitFor();
  assert.equal(await root.locator('[data-tenant-role-user]').count(),1);
  await granted.click();
  await confirm(page,'Abbrechen');
  await granted.waitFor();
  console.log('native_delegation=tenant-selection-create-reload-search-and-cancel:passed');
}

async function openDirectory(page) {
  await button(page,'Konten verwalten').click();
  const menu = page.getByRole('menu');
  await menu.getByText(label,{exact:true}).waitFor();
  assert.equal(await menu.getByRole('menuitem').count(),1);
  await menu.getByText(label,{exact:true}).click();
  const root = page.locator('app-native-delegated-administration');
  await root.locator('#delegatedWorkspace').filter({hasText:label}).waitFor();
  await root.locator('.directory[aria-busy="false"]').waitFor();
  assert.equal(await root.getByText('sued-konto',{exact:true}).count(),0);
  return root;
}

async function createAccounts(root,password) {
  for (const [index, name] of directory.entries()) {
    await button(root,'Konto hinzufügen').click();
    const form = root.getByRole('form',{name:'Konto hinzufügen'});
    await field(form,'Anmeldename').fill(name);
    await field(form,'Erstes Kennwort').fill(password + ' start');
    await form.locator('#delegatedNewRole').selectOption('workspace_admin');
    await form.locator('#delegatedNewAccess').selectOption(index ? 'read_write':'read_only');
    await button(form,'Konto anlegen').click();
    await button(root,name).click();
    await root.getByRole('heading',{name,exact:true}).waitFor();
    await root.getByText(index ? /Arbeitsbereichsverwaltung.*RW/ : /Arbeitsbereichsverwaltung.*RO/).waitFor();
  }
  console.log('native_delegation=one-workspace-same-label-in-two-tenants-two-account-grants:passed');
}

async function selectAccount(root,name) {
  await button(root,name).click();
  await root.getByRole('heading',{name,exact:true}).waitFor();
}

async function accessAndRoles(page,root) {
  const saved = ['2025-03-19T13:15','2040-06-20T14:45','45'];
  const ids = ['#delegatedAccessStart','#delegatedAccessEnd','#delegatedAccessMinutes'];
  const toggle = root.locator('.account-actions summary');
  await toggle.click();
  for (const [i,id] of ids.entries()) await root.locator(id).fill(saved[i]);
  await button(root,'Zugangsfenster speichern').click();
  await confirm(page,'Ändern');
  await root.getByText('Zugangsfenster gespeichert.',{exact:true}).waitFor();
  await page.reload();
  await selectAccount(root,directory[0]);
  await toggle.click();
  for (const [i,id] of ids.entries()) assert.equal(await root.locator(id).inputValue(),saved[i]);
  await root.locator('#delegatedAssignedRole').selectOption('group_monitor');
  await root.locator('#delegatedAssignedGroup').fill('ROOM');
  await button(root,'Rolle zuweisen').click();
  await confirm(page,'Zuweisen');
  await root.getByText('Rolle zugewiesen.',{exact:true}).waitFor();
  await page.reload();
  await selectAccount(root,directory[0]);
  const role = root.locator('li.row').filter({hasText:'Gruppenmonitor (ROOM)'});
  await button(role,'Entziehen').click();
  await confirm(page,'Entziehen');
  await root.getByText('Rolle entzogen.',{exact:true}).waitFor();
  await page.reload();
  await selectAccount(root,directory[0]);
  await root.getByText(/Arbeitsbereichsverwaltung.*RO/).waitFor();
  assert.equal(await role.count(),0);
  console.log('native_delegation=access-window-assign-remove-and-retain-original-role:passed');
}

async function batch(page,root) {
  const details = root.locator('.batch-details');
  for (const [action,title,expected] of [
    ['disable','Konten sperren','Kontostatus: Gesperrt'],
    ['enable','Konten aktivieren','Kontostatus: Aktiv'],
    ['role','Rolle zuweisen','Studienmonitor']
  ]) {
    await details.locator('summary').click();
    for (const name of directory) await details.getByRole('checkbox',{name,exact:true}).check();
    await details.locator('#delegatedBatchAction').selectOption(action);
    if (action === 'role') await details.locator('#delegatedBatchRole').selectOption('study_monitor');
    await button(details,'Vorschau öffnen').click();
    const text = await page.getByRole('alertdialog').innerText();
    for (const name of directory) assert.ok(text.includes(name));
    assert.doesNotMatch(text,/north-monitor|sued-konto|south-monitor/);
    await confirm(page,title);
    await details.getByText('2 von 2 Kontoaktionen bestätigt.',{exact:true}).waitFor();
    await page.reload();
    for (const name of directory) {
      await selectAccount(root,name);
      const current = action === 'role' ? root.locator('li.row') : root;
      await current.getByText(expected,{exact:true}).waitFor();
    }
    await selectAccount(root,'north-monitor');
    await root.getByText('Kontostatus: Aktiv',{exact:true}).waitFor();
  }
  console.log('native_delegation=disable-enable-and-assign-in-batches-with-excluded-account:passed');
}

async function exportsForDirectory(page,root) {
  await root.getByRole('link',{name:'Aktivität und Exporte'}).click();
  const activity = page.locator('main.activity-page');
  const account = activity.locator('#activity-account');
  await account.selectOption({label:directory[0]});
  await activity.locator('section[aria-labelledby="account-audit"][aria-busy="false"]').waitFor();
  const download = async (label,file,header) => {
    const started = page.waitForEvent('download');
    await button(activity,label+' als CSV').click();
    const result = await started;
    assert.equal(result.suggestedFilename(),file+'.csv');
    const contents = (await readFile(await result.path(),'utf8')).trim();
    await result.delete();
    assert.doesNotMatch(contents,/sued-konto|south-monitor|passwordHash|sessionToken/);
    const [first,...rows] = contents.split(/\r?\n/);
    assert.ok(first.startsWith(header),label);
    return rows;
  };
  const users = await download('Konten','admin-users','"adminUserId","username"');
  assert.equal(users.length,3);
  for (const name of ['north-monitor',...directory]) {
    assert.equal(users.filter(row => row.includes(',"'+name+'",')).length,1);
  }
  const selected = await account.inputValue();
  const row = users.find(line=>line.startsWith('"'+selected+'","'+directory[0]+'",'));
  assert.ok(row && row.includes(',"active",') && row.includes(',"45",') && row.includes('study_monitor'));
  const audit = await download('Kontoprotokoll','admin-audit-events','"adminAuditEventId","eventType"');
  // Only creation and roles are specific to this workspace. Other activity is account-wide.
  assert.deepEqual(audit.map(event=>event.split(',')[1]).sort(),
    ['"admin_role_assigned"','"admin_role_assigned"','"admin_role_revoked"','"admin_user_created"']);
  assert.ok(audit.every(event=>event.split(',')[4] === '"'+selected+'"'));
  // The account was just created and has never signed in.
  const sessions = await download('Kontositzungen','admin-sessions','"adminSessionId","adminUserId"');
  assert.equal(sessions.length,0);
  const events = await download('Arbeitsbereichsaktivität','room-activity-events','tenantKey,workspaceKey,activityEventId,');
  assert.ok(events.some(event=>event.includes(',"workspace_created",')));
  assert.ok(events.every(event=>event.startsWith('"north","room",')));
  console.log('native_delegation=workspace-directory-account-audit-and-empty-session-exports:passed');
}

async function batchSessionsAndPasswords(page, root, open, initial) {
  // Both accounts belong to the disposable directory created above.
  for (const username of directory) await open(1280, username, initial);
  await page.bringToFront();
  await page.goBack();
  await root.locator('.directory[aria-busy="false"]').waitFor();
  const details = root.locator('.batch-details');
  if (!await details.evaluate(node => node.open)) await details.locator('summary').click();
  const activate = async action => {
    for (const name of directory) await details.getByRole('checkbox', {name, exact:true}).check();
    await details.locator('#delegatedBatchAction').selectOption(action);
  };
  await activate('sessions');
  const show = button(details, 'Aktive Sitzungen anzeigen');
  await show.click();
  const active = details.getByRole('group', {name:'Aktive Sitzungen auswählen'});
  const sessions = active.getByRole('checkbox');
  await sessions.nth(1).waitFor();
  assert.equal(await sessions.count(), directory.length);
  for (const username of directory) {
    await active.getByRole('checkbox', {name:new RegExp('^' + username + ' ')}).check();
  }
  await button(active, 'Sitzungsvorschau öffnen').click();
  const dialog = page.getByRole('alertdialog');
  for (const name of directory) await dialog.getByText(name, {exact:false}).first().waitFor();
  await confirm(page, 'Sitzungen widerrufen');
  await details.getByText('2 von 2 Sitzungen widerrufen.', {exact:true}).waitFor();
  await page.reload();
  await root.locator('.directory[aria-busy="false"]').waitFor();
  await details.locator('summary').click();
  await activate('sessions');
  await show.click();
  await active.getByText('Keine aktiven Sitzungen gefunden.', {exact:true}).waitFor();
  assert.equal(await sessions.count(), 0);
  console.log('native_delegation=preview-and-revoke-two-selected-workspace-sessions:passed');

  await activate('password');
  const preview = button(details, 'Vorschau öffnen');
  await preview.click();
  const reset = 'Kennwörter zurücksetzen';
  await confirm(page, 'Abbrechen');
  const handoff = button(details, 'Kennwörter als CSV herunterladen');
  assert.equal(await handoff.count(), 0);
  await preview.click();
  const text = await dialog.innerText();
  assert.doesNotMatch(text,/north-monitor|sued-konto|south-monitor/);
  for (const name of directory) assert.ok(text.includes(name));
  await confirm(page, reset);
  await details.getByText('2 erzeugte Kennwörter stehen einmalig zur Übergabe bereit.', {exact:true}).waitFor();
  const [file] = await Promise.all([page.waitForEvent('download'), handoff.click()]);
  try {
    assert.equal(file.suggestedFilename(), 'admin-generated-passwords.csv');
    // Keep only account names and a structural check. Never include a
    // generated password in an assertion message or persistent artefact.
    const [header, ...records] = (await readFile(await file.path(), 'utf8')).trim().split(/\r?\n/u);
    assert.equal(header, 'adminUserId,username,generatedPassword');
    assert.equal(records.length, directory.length);
    assert.ok(records.every(row => /^"[^"]+","[^"]+","(?:[^"]|"")+"$/u.test(row)));
    assert.deepEqual(records.map(row => row.split('","')[1]).sort(), [...directory].sort());
  } finally {await file.delete();}
  await handoff.waitFor({state:'detached'});
  await page.reload();
  await root.locator('.directory[aria-busy="false"]').waitFor();
  assert.equal(await handoff.count(), 0);
  await button(root,'north-monitor').waitFor();
  console.log('native_delegation=cancel-and-confirm-two-password-resets-with-single-csv-handoff:passed');
}

async function filteredExports(page, root) {
  const year = new Date().getFullYear();
  for (const [index, boundary] of ['Start', 'End'].entries()) {
    await selectAccount(root, directory[index]);
    await root.locator('.account-actions summary').click();
    const time = String(year + (index ? -1 : 1)) + '-01-01T10:00';
    await root.locator('#delegatedAccess' + boundary).fill(time);
    await button(root, 'Zugangsfenster speichern').click();
    await confirm(page, 'Ändern');
    await root.getByText('Zugangsfenster gespeichert.', {exact:true}).waitFor();
  }
  await root.getByRole('link', {name:'Aktivität und Exporte'}).click();
  const activity = page.locator('main.activity-page');
  const account = activity.locator('#activity-account');
  await account.selectOption({label:directory[0]});
  const select = async (control, value) => {
    const read = page.waitForResponse(r => r.request().method() === 'GET' &&
      new URL(r.url()).pathname === '/api/v1/admin/users');
    if (control) await field(activity,control).selectOption(value);
    else await button(activity,'Filter zurücksetzen').click();
    assert.equal((await read).status(), 200);
    await activity.locator('section[aria-labelledby="account-audit"][aria-busy="false"]').waitFor();
    assert.equal(await account.inputValue(), '');
    assert.ok(await button(activity,'Kontoprotokoll als CSV').isDisabled());
  };
  const compare = async (names, access, change) => {
    const expected = [...names].sort();
    assert.deepEqual((await account.locator('option').allTextContents()).slice(1).sort(), expected);
    const [download, request] = await Promise.all([
      page.waitForEvent('download'),
      page.waitForRequest(r => new URL(r.url()).pathname === '/api/v1/admin/users.csv'),
      button(activity,'Konten als CSV').click()
    ]);
    try {
      const filters = new URL(request.url()).searchParams;
      assert.equal(filters.get('accessStatus'), access || null);
      assert.equal(filters.get('passwordChangeRequired'), change || null);
      assert.equal(filters.get('tenantKey'), 'north');
      assert.equal(filters.get('workspaceKey'), 'room');
      const csv = (await readFile(await download.path(),'utf8')).trim().split(/\r?\n/u);
      assert.equal(csv[0].startsWith('"adminUserId","username"'), true);
      assert.deepEqual(csv.slice(1).map(row => row.split('","')[1]).sort(), expected);
    } finally {await download.delete();}
    assert.equal(await field(activity,'Zugangsfenster').inputValue(), access);
    assert.equal(await field(activity,'Kennwortwechsel').inputValue(), change);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  };
  await select('Zugangsfenster', 'scheduled');
  await select('Kennwortwechsel', 'true');
  await compare([directory[0]], 'scheduled', 'true');
  await select('Zugangsfenster', 'expired');
  await compare([directory[1]], 'expired', 'true');
  await select('Kennwortwechsel', 'false');
  await compare([], 'expired', 'false');
  await select('Zugangsfenster', 'available');
  await compare(['north-monitor'], 'available', 'false');
  const failed = url => url.pathname === '/api/v1/admin/users' && url.searchParams.get('accessStatus') === 'scheduled';
  await page.route(failed, route => route.fulfill({status:503, json:{error:'unavailable'}}));
  await field(activity,'Zugangsfenster').selectOption('scheduled');
  await activity.getByRole('alert').waitFor();
  assert.ok(await button(activity,'Konten als CSV').isDisabled());
  assert.equal(await account.locator('option').count(), 1);
  await page.unroute(failed);
  await select();
  await compare([...directory,'north-monitor'], '', '');
  console.log('native_delegation=scheduled-expired-available-and-pending-password-filter-the-same-directory-csv:passed');
}

async function run({browser, base, password, output}) {
  const pages = [];
  const problems = [];
  const open = async (width, username, credential = password) => {
    const page = await browser.newPage({locale:'de-DE',viewport:{width,height:844}});
    page.setDefaultTimeout(9000);
    page.on('pageerror', error => problems.push(error.name));
    pages.push(page);
    await signIn(page,base,username,credential);
    return page;
  };
  try {
    const main = await open(1280,'nord-verwaltung');
    await tenantDirectory(main,password);
    await main.getByRole('link',{name:'Zurück zur Auswahl'}).click();
    const page = main;
    await page.setViewportSize({width:390,height:844});
    const root = await openDirectory(page);
    await createAccounts(root,password);
    await page.reload();
    await selectAccount(root,directory[0]);
    assert.equal(await root.getByText('sued-konto',{exact:true}).count(),0);
    await accessAndRoles(page,root);
    await batch(page,root);
    await exportsForDirectory(page,root);
    await batchSessionsAndPasswords(page,root,open,password + ' start');
    await checkDelegatedProfile({page,root,open,openDirectory,output});
    await filteredExports(page,root);
    await distinguishRooms(open,output);
    assert.deepEqual(problems,[]);
  } catch (error) {
    for (const [i,page] of pages.entries()) {
      if (page.isClosed()) continue;
      await page.screenshot({path:join(output, 'stage-' + i + '.png'),mask:[page.locator('input')]});
    }
    throw error;
  } finally {await Promise.all(pages.map(page => page.close()));}
}

await withOwnedNativeParticipantBrowser({scenario:'delegation',seed,run});
