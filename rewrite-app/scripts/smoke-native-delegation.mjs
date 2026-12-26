// Isolated directory only. Every actor uses the visible operator sign-in.
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {nativeBrowserReply, withOwnedNativeParticipantBrowser} from './native-participant-browser-fixture.mjs';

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

async function run({browser, base, password, output}) {
  const pages = [];
  const problems = [];
  const open = async (width, username) => {
    const page = await browser.newPage({locale:'de-DE',viewport:{width,height:844}});
    page.setDefaultTimeout(9000);
    page.on('pageerror', error => problems.push(error.name));
    pages.push(page);
    await signIn(page,base,username,password);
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
    await button(root,directory[0]).click();
    await root.getByRole('heading',{name:directory[0],exact:true}).waitFor();
    assert.equal(await root.getByText('sued-konto',{exact:true}).count(),0);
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
