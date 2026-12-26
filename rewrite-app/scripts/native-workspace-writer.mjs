import assert from 'node:assert/strict';
import {nativeBrowserReply} from './native-participant-browser-fixture.mjs';

export async function seedWorkspaceWriter({services, password}, {scope, label, username}) {
  await services.platform.createTenant({tenantKey: scope.tenantKey, displayName: label});
  await services.platform.createWorkspace({...scope, displayName: label});
  const owner = {username: 'workspace-owner', password};
  await services.adminAuth.bootstrapAdminUser(owner);
  const root = (await services.adminAuth.signIn(owner)).adminSession;
  await services.adminDirectory.createAdminUser({sessionToken: root.token, username, password: password + ' initial',
    roleAssignments: [{role: 'workspace_admin', ...scope, accessMode: 'read_write'}]});
  const initial = (await services.adminAuth.signIn({username, password: password + ' initial'})).adminSession;
  await services.adminAuth.changeOwnPassword({sessionToken: initial.token, password});
}

export async function openWorkspaceFiles(page, base, password, {label, username}) {
  await page.goto(base + '/app/ops?ui=original');
  await page.locator('#adminUsername').fill(username);
  await page.locator('#adminPassword').fill(password);
  const signed = nativeBrowserReply(page, 'POST', '/api/v1/admin/auth/sign-in', 200);
  await page.locator('#adminSignInButton').click();
  const {sessionToken} = await (await signed).json();
  await page.locator('[data-cy="workspace-card-' + label + '"] button').click();
  await page.waitForURL(url => url.origin === new URL(base).origin && /^\/app\/admin\/[1-9]\d*\/files$/.test(url.pathname));
  await page.locator('#originalWorkspaceFiles[aria-busy="false"]').waitFor();
  const numeric = new URL(page.url()).pathname.match(/\/admin\/(\d+)\/files$/)?.[1];
  assert.ok(numeric);
  return {numeric, sessionToken};
}
