import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import { spawn } from "node:child_process";
import { mkdtemp, mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";
import { raceWithSmokeDeadline, waitForViewportPaint } from "./smoke-deadline.mjs";
import { holdGeneralSettingsReply, runOriginalApplicationSettingsSmoke } from "./original-application-settings-smoke.mjs";
import { waitForMaterialDialog } from "./material-dialog-ready.mjs";
import { checkOriginalAccountKeyboardFocus } from "./original-account-keyboard-focus.mjs";
import {checkNativeNameInputBoundary,checkNativePasswordInputBoundary,selectAfterNativeMatrixFailure} from './original-administration-boundary-smoke.mjs';

// Real protected API, native Original controls and an owned SQLite database.
// Setup credentials never pre-authenticate the browser or enter UI fixtures.
const scratch=await mkdtemp(join(tmpdir(),"original-administration-"));
const artifacts=process.env.UI_SMOKE_ARTIFACT_DIR?resolve(process.env.UI_SMOKE_ARTIFACT_DIR,"original-administration"):scratch;
await mkdir(artifacts,{recursive:true});console.log(`owned_artifacts=${artifacts}`);
const frontendRoot=resolve(process.env.UI_SMOKE_FRONTEND_ROOT||".");
const module=pathToFileURL(resolve("apps/api/dist/apps/api/src/index.js")).href;
const server=spawn(process.execPath,["--input-type=module","-e",`
  import{createProductionApiServer}from ${JSON.stringify(module)};
  const server=await createProductionApiServer();
  server.listen(0,'127.0.0.1',()=>process.send({port:server.address().port}));
  process.once('SIGTERM',()=>server.close(()=>process.exit(0)));
`],{cwd:frontendRoot,stdio:["ignore","ignore","inherit","ipc"],env:{...process.env,PORT:"4310",FIRST_SLICE_STORE:"sqlite",
  FIRST_SLICE_SQLITE_FILE:join(scratch,"store.sqlite"),FIRST_SLICE_BOOTSTRAP_DEMO:"true",FIRST_SLICE_OPERATOR_AUTH_REQUIRED:"true",FIRST_SLICE_PROOF_OF_WORK_SCOPES:""}});
const closed=new Promise(done=>server.once("close",done));
let browser,page,token,nativeIndex;
try{
  const port=await raceWithSmokeDeadline(new Promise((done,reject)=>{
    server.once("message",message=>done(message.port));server.once("error",reject);server.once("exit",()=>reject(Error("Owned API exited during startup.")));
  }),20000,()=>{throw Error("Owned API startup timed out.");});
  const base=`http://127.0.0.1:${port}`;
  const api=async(path,body,method=body===undefined?"GET":"POST",expected)=>{
    const response=await fetch(base+path,{method,headers:{...(token?{authorization:`Bearer ${token}`}:{ }),
      ...(body===undefined?{}:{"content-type":"application/json"})},...(body===undefined?{}:{body:JSON.stringify(body)})});
    assert.ok(expected===undefined?response.ok:response.status===expected,`${method} ${path}: ${response.status}`);
    return response.status===204?null:response.json();
  };
  await api("/api/v1/admin/users",undefined,"GET",401);
  const operator=await api("/api/v1/admin/auth/sign-in",{username:"demo-admin",password:"demo-admin-password"});
  token=operator.sessionToken;
  const users=[];
  for(const name of ["owned-admin-a","owned-admin-b","owned-admin-c"]){
    users.push(await api("/api/v1/admin/users",{username:name,password:"Owned-admin-password-9!",roleAssignments:[]}));
  }
  await api("/api/v1/platform/tenants",{tenantKey:"owned-other-tenant",displayName:"Owned other tenant"});
  const alpha=(await api("/api/v1/tenants/demo-tenant/workspaces",{workspaceKey:"owned-alpha",displayName:"Alpha Arbeitsbereich"})).workspace;
  const beta=(await api("/api/v1/tenants/owned-other-tenant/workspaces",{workspaceKey:"owned-beta",displayName:"Beta Arbeitsbereich"})).workspace;
  const adminId=users[0].adminUser.adminUserId,secondId=users[1].adminUser.adminUserId;
  const native=async path=>{const r=await fetch(base+path,{headers:{AuthToken:token}});assert.equal(r.status,200);return r.json();};
  await native("/users");await native("/workspaces");
  // Read the exact persisted identity indexes of this owned database. Never
  // recover native IDs from labels, names, directory order or UUID casts.
  nativeIndex=new DatabaseSync(join(scratch,"store.sqlite"),{readOnly:true});
  const exactNumber=(table,column,key,id)=>{const statement=nativeIndex.prepare("SELECT "+column+" FROM "+table+" WHERE "+key+"=?");statement.setReadBigInts(true);const row=statement.get(id);assert.ok(row);return String(row[column]);};
  const adminNumber=id=>exactNumber("original_admin_numbers","admin_number","admin_user_id",id);
  const workspaceNumber=id=>exactNumber("original_workspace_numbers","workspace_number","workspace_id",id);
  const adminNativeId=adminNumber(adminId),rootNativeId=adminNumber(operator.adminUser.adminUserId),alphaNativeId=workspaceNumber(alpha.workspaceId),betaNativeId=workspaceNumber(beta.workspaceId);
  const headful=process.env.CI!=="true"||process.env.UI_SMOKE_HEADFUL==="true";
  browser=await chromium.launch({headless:!headful,...process.env.UI_SMOKE_BROWSER_CHANNEL?{channel:process.env.UI_SMOKE_BROWSER_CHANNEL}:{}});
  const context=await browser.newContext({viewport:{width:1280,height:844},locale:"de-DE",timezoneId:"Europe/Berlin"});
  page=await context.newPage();await page.bringToFront();const errors=[];
  page.on("pageerror",error=>errors.push(String(error)));
  await page.goto(base+"/app/ops?ui=original",{waitUntil:"networkidle"});
  await page.locator("#adminUsername").fill("demo-admin");await page.locator("#adminPassword").fill("demo-admin-password");
  // Hold the real post-login read. The account button must belong to the
  // destination, even when the administrator has full system privileges.
  const pendingAssets=Promise.withResolvers();
  const resumeAssets=Promise.withResolvers();
  await page.route(base+"/api/v1/admin/application-assets",async route=>{
    pendingAssets.resolve();
    await resumeAssets.promise;
    await route.continue();
  },{times:1});
  const browserSignedIn=page.waitForResponse(response=>new URL(response.url()).pathname==="/api/v1/admin/auth/sign-in"&&response.ok());
  let browserToken;
  try{
    await page.locator("#adminSignInButton").click();
    browserToken=(await(await browserSignedIn).json()).sessionToken;
    await raceWithSmokeDeadline(pendingAssets.promise,15000,()=>{throw Error("Missing post-login asset request.");});
    await waitForViewportPaint(page);
    assert.ok(await page.locator("#adminSignInButton").isVisible(),"The pending sign-in must not display system administration.");
    assert.ok(await page.locator("#adminSignInButton").isDisabled());
    assert.equal(await page.locator('[data-cy="account-button"]').count(),0);
  }finally{resumeAssets.resolve();}
  assert.notEqual(browserToken,token,"The browser must own its actual sign-in session, separate from setup.");
  await page.locator('[data-cy="account-button"]').click();
  await page.waitForURL(url=>url.pathname==="/app/operator-start");
  await page.locator(".original-native-account-menu").getByText("demo-admin",{exact:true}).waitFor();
  await page.keyboard.press("Escape");
  await page.locator(".original-native-account-menu").waitFor({state:"hidden"});
  console.log("original_administration_account=first-open-after-delayed-sign-in:passed");
  await page.locator('[data-cy="goto-superadmin-settings"]').click();
  const surface=page.locator('#originalSystemAdministration[aria-busy="false"]');await surface.waitFor();
  const accountTrigger=page.locator("#originalAdministrationAccountButton");
  const account=page.locator(".original-native-account-menu");
  const systemRights=[
    "Verwaltung von Testinhalten",
    "Verwaltung von Nutzerrechten und von grundsätzlichen Systemeinstellungen"
  ];
  const checkAccountDetails=async expectedRights=>{
    await accountTrigger.click();await account.waitFor();
    const [name,group,...rightsAndVersion]=await account.locator("dd").allTextContents();
    assert.deepEqual([name,group],["demo-admin",""]);
    assert.deepEqual(rightsAndVersion.slice(0,-1),expectedRights);
    assert.match(rightsAndVersion.at(-1),/^Rewrite(?: \([a-f0-9]{12}\))?$/);
    await account.getByRole("button",{name:"Nutzerinformationen schließen"}).click();
    await account.waitFor({state:"detached"});
    assert.equal(await accountTrigger.evaluate(element=>document.activeElement===element),true);
  };
  await checkAccountDetails(systemRights);
  assert.equal(await page.locator("#originalAdministrationHeader h1").textContent(),"Systemverwaltung");
  assert.equal(await page.locator(".hero:visible,.view-nav:visible,.app-layout:visible").count(),0);
  assert.equal(await page.locator("#adminSessionToken").count(),0);
  await selectAfterNativeMatrixFailure(page,`[data-admin-id="${adminNativeId}"]`,'/user/'+adminNativeId+'/workspaces');
  const ro=page.locator(`[data-cy="workspace-${alphaNativeId}-role-ro"] input`);
  const rw=page.locator(`[data-cy="workspace-${alphaNativeId}-role-rw"] input`);
  const originalCheckbox=await ro.elementHandle();
  await ro.check();await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
  assert.equal(await originalCheckbox.evaluate(element=>element.isConnected),true,"Editing a permission must retain the actual focused checkbox row.");
  assert.equal(await ro.evaluate(element=>element===document.activeElement),true);
  assert.equal(await rw.isChecked(),false);await page.locator('[data-cy="save"]').click();await surface.waitFor();
  let directory=await api("/api/v1/admin/users");
  assert.equal(directory.items.find(item=>item.adminUser.adminUserId===adminId).roleAssignments.find(role=>role.workspaceId===alpha.workspaceId).accessMode,"read_only");
  console.log("original_administration=users-real-read-only-grant:passed");
  await page.locator('[data-cy="superadmin-tabs:workspaces"]').click();
  await selectAfterNativeMatrixFailure(page,`[data-workspace-id="${betaNativeId}"]`,'/workspace/'+betaNativeId+'/users');
  const row=page.locator(".directory-permissions mat-row").filter({hasText:"owned-admin-b"});
  await row.getByRole("checkbox",{name:"Lesen und Schreiben",exact:true}).check();
  await page.locator('[data-cy="save"]').click();await surface.waitFor();
  directory=await api("/api/v1/admin/users");const assigned=directory.items.find(item=>item.adminUser.adminUserId===secondId).roleAssignments.find(role=>role.workspaceId===beta.workspaceId);
  assert.equal(assigned.accessMode,"read_write");assert.equal(assigned.tenantId,beta.tenantId);
  console.log("original_administration=workspace-exact-cross-tenant-write-grant:passed");
  await row.getByRole("checkbox",{name:"Nur Lesen",exact:true}).uncheck();
  await page.locator('[data-cy="save"]:enabled').waitFor();
  assert.equal(await page.locator('[data-cy="save"]').isEnabled(),true);
  await page.locator('[data-cy="rename-workspace"]').click();await waitForMaterialDialog(page);
  assert.equal(await page.locator('#originalAdministrationName').inputValue(),'');
  await page.locator('#originalAdministrationName').fill('ab');
  await page.locator('#originalAdministrationEditorSave:disabled').waitFor();
  await page.locator("#originalAdministrationName").fill("ZZZ Beta geändert");
  await checkNativeNameInputBoundary(page,'rename-workspace');await page.locator("#originalAdministrationEditorSave").click();
  await page.locator("mat-dialog-container").waitFor({state:"detached"});
  assert.equal((await api("/api/v1/tenants/owned-other-tenant/workspaces")).items.find(item=>item.workspaceId===beta.workspaceId).displayName,"ZZZ Beta geändert");
  assert.equal(await page.locator('.directory-list [data-workspace-id]').last().getAttribute('data-workspace-id'),betaNativeId,
    "Renaming must move the actual workspace to its new global name position.");
  assert.equal(await page.locator('[data-cy="rename-workspace"]').isDisabled(),true);
  assert.equal(await page.locator('[data-cy="delete-workspace"]').isDisabled(),true);
  assert.equal(await page.locator('.directory-permissions [data-cy="save"]').count(),0);
  assert.equal((await api("/api/v1/admin/users")).items.find(item=>item.adminUser.adminUserId===secondId)
    .roleAssignments.find(role=>role.workspaceId===beta.workspaceId).accessMode,"read_write",
    "Renaming discards the unsaved checkbox draft without submitting it.");
  const retainedRead=row.getByRole('checkbox',{name:'Nur Lesen',exact:true});
  const retainedInput=await retainedRead.elementHandle();
  assert.equal(await retainedRead.isChecked(),false,'Source retains the unsaved visual row after clearing selection.');
  await retainedRead.check();
  assert.equal(await page.locator('.directory-permissions [data-cy="save"]').count(),0);
  assert.equal((await api('/api/v1/admin/users')).items.find(item=>item.adminUser.adminUserId===secondId)
    .roleAssignments.find(role=>role.workspaceId===beta.workspaceId).accessMode,'read_write');
  await page.locator(`[data-workspace-id="${betaNativeId}"]`).click();
  await page.waitForFunction(element=>!element.isConnected,retainedInput);
  await row.locator('input[type="checkbox"]:checked').nth(1).waitFor();
  assert.equal(await row.getByRole("checkbox",{name:"Lesen und Schreiben",exact:true}).isChecked(),true);
  await page.locator('[data-cy="delete-workspace"]').click();
  const password=page.locator("#globalConfirmationPasswordInput");await password.waitFor();
  assert.equal((await page.locator('#globalConfirmationMessage > p').first().textContent()).trim(),'Arbeitsbereich "ZZZ Beta geändert" löschen?');
  assert.equal((await page.locator('#globalConfirmationConfirmButton').textContent()).trim(),'Arbeitsbereich(e) löschen');
  await password.fill('123456');await page.locator('#globalConfirmationConfirmButton:disabled').waitFor();
  await password.fill('1234567');await page.locator('#globalConfirmationConfirmButton:enabled').waitFor();
  await page.locator('#globalConfirmationCancelButton').click();await page.locator('mat-dialog-container').waitFor({state:'detached'});
  assert.equal((await api('/api/v1/tenants/owned-other-tenant/workspaces')).items.some(item=>item.workspaceId===beta.workspaceId),true);
  await page.locator('[data-cy="delete-workspace"]').click();await password.waitFor();
  await password.fill("wrong-password");await page.locator("#globalConfirmationConfirmButton").click();
  await page.getByText("Falsches Kennwort.",{exact:true}).waitFor();
  assert.equal((await api("/api/v1/tenants/owned-other-tenant/workspaces")).items.some(item=>item.workspaceId===beta.workspaceId),true);
  await page.locator("#globalConfirmationCancelButton").click();await page.locator("mat-dialog-container").waitFor({state:"detached"});
  console.log("original_administration=rename-and-wrong-delete-password-preserved:passed");
  await page.locator('[data-cy="delete-workspace"]').click();await page.locator("#globalConfirmationPasswordInput").fill("demo-admin-password");
  await page.locator("#globalConfirmationConfirmButton").click();await page.locator("mat-dialog-container").waitFor({state:"detached"});
  assert.equal((await api("/api/v1/tenants/owned-other-tenant/workspaces")).items.some(item=>item.workspaceId===beta.workspaceId),false);
  assert.equal((await api("/api/v1/admin/users")).items.find(item=>item.adminUser.adminUserId===secondId).roleAssignments.some(role=>role.workspaceId===beta.workspaceId),false);
  console.log("original_administration=confirmed-workspace-delete-cascades-membership:passed");
  await page.locator('[data-cy="add-workspace"]').click();await waitForMaterialDialog(page);
  await page.locator('#originalAdministrationName').fill('ab');
  await page.locator('#originalAdministrationEditorSave:disabled').waitFor();
  await page.locator("#originalAdministrationName").fill("AAA Neuer Original-Bereich");
  await checkNativeNameInputBoundary(page,'create-workspace');await page.locator("#originalAdministrationEditorSave").click();
  const creationNotice=page.locator('.mat-mdc-snackbar-surface').filter({hasText:'Arbeitsbereich hinzugefügt'});
  await creationNotice.waitFor();
  const noticeStyle=await creationNotice.evaluate(surface=>{
    const {backgroundColor,borderRadius}=getComputedStyle(surface);
    return {backgroundColor,borderRadius,color:getComputedStyle(surface.querySelector('.mat-mdc-snack-bar-label')).color};
  });
  assert.deepEqual(noticeStyle,{backgroundColor:'rgb(46, 49, 50)',borderRadius:'4px',color:'rgb(239, 241, 242)'});
  console.log("original_administration=workspace-creation-uses-readable-material-surface:passed");
  await page.locator("mat-dialog-container").waitFor({state:"detached"});
  const tenants=await api("/api/v1/platform/tenants");assert.ok(tenants.items.some(item=>item.tenantKey==="original-interface"));
  const originalWorkspaces=(await api("/api/v1/tenants/original-interface/workspaces")).items;
  assert.deepEqual(originalWorkspaces.map(item=>item.displayName),["AAA Neuer Original-Bereich"]);
  assert.equal(await page.locator('.directory-list [data-workspace-id]').first().getAttribute('data-workspace-id'),workspaceNumber(originalWorkspaces[0].workspaceId),
    "The flat directory must insert a new name before existing entries in other tenants.");
  console.log("original_administration=workspace-name-only-create-in-owned-container:passed");
  await page.locator('[data-cy="superadmin-tabs:users"]').click();
  await page.locator('[data-cy="add-user"]').click();await waitForMaterialDialog(page);
  const createdName="aaa-New-Original-Admin";
  await page.locator("#originalAdministrationName").fill(createdName);
  await page.locator("#originalAdministrationPassword").fill("New-original-password-9!");
  await checkNativeNameInputBoundary(page,'create-user');await checkNativePasswordInputBoundary(page,'create-user');
  await page.locator("#originalAdministrationEditorSave").click();await page.locator("mat-dialog-container").waitFor({state:"detached"});
  const created=(await api("/api/v1/admin/users")).items.find(item=>item.adminUser.username===createdName);assert.ok(created);
  const createdNativeId=adminNumber(created.adminUser.adminUserId);
  assert.equal(await page.locator('.directory-list [data-admin-id]').first().getAttribute('data-admin-id'),createdNativeId,
    "The new administrator must precede the signed-in operator by Source name order.");
  const newcomer=await browser.newContext({serviceWorkers:"block"});
  try {
    const form=await newcomer.newPage();
    await form.goto(base+"/app/ops?ui=original");
    await form.locator("#adminUsername").fill(createdName.toLowerCase());
    await form.locator("#adminPassword").fill("New-original-password-9!");
    const signingIn=form.waitForResponse(response=>new URL(response.url()).pathname==="/api/v1/admin/auth/sign-in");
    await form.locator("#adminSignInButton").click();
    const response=await signingIn;
    assert.equal(response.status(),200);
    const {adminUser,roleAssignments}=await response.json();
    assert.equal(adminUser.adminUserId,created.adminUser.adminUserId);
    assert.equal(adminUser.username,createdName);
    assert.deepEqual(roleAssignments,[]);
    const prompt=form.getByRole("dialog").filter({hasText:"Ihr Kennwort wurde vom Administrator zurückgesetzt"});
    await prompt.waitFor();
    const signOut=form.waitForResponse(r=>r.request().method()==="DELETE"&&new URL(r.url()).pathname==="/session");
    await prompt.locator('[data-cy="dialog-cancel"]').click();
    assert.equal((await signOut).status(),205);
    await form.locator('[data-cy="login-admin-form"]').waitFor();
    console.log("original_administration=mixed-case-account-sign-in-and-required-change-cancellation:passed");
  } finally {
    await newcomer.close();
    await page.bringToFront();
  }
  await page.locator(`[data-admin-id="${createdNativeId}"]`).click();
  const unsavedCreatedAccess=page.locator(`[data-cy="workspace-${alphaNativeId}-role-ro"] input`);
  await unsavedCreatedAccess.check();
  await page.locator('[data-cy="change-superadmin"]').click();await page.locator("#globalConfirmationPasswordInput").fill("wrong-confirmation");
  assert.equal((await page.locator('#globalConfirmationTitle').textContent()).trim(),'Superadmin-Status setzen');
  await page.locator("#globalConfirmationConfirmButton").click();await page.getByText("Falsches Kennwort.",{exact:true}).waitFor();
  assert.equal(await unsavedCreatedAccess.isChecked(),true,"Rejected status changes retain the selected user's draft.");
  await page.locator("#globalConfirmationPasswordInput").fill("demo-admin-password");
  await page.locator("#globalConfirmationConfirmButton").click();await page.locator("mat-dialog-container").waitFor({state:"detached"});
  await page.locator('[data-cy="add-user"]:focus').waitFor();
  console.log("original_administration=superadmin-focus-restored:passed");
  const promoted=(await api("/api/v1/admin/users")).items.find(item=>item.adminUser.adminUserId===created.adminUser.adminUserId);
  assert.ok(promoted.roleAssignments.some(role=>role.role==="platform_admin"));
  assert.equal(promoted.roleAssignments.some(role=>role.workspaceId===alpha.workspaceId),false);
  assert.equal(await page.locator('[data-cy="delete-user"]').isDisabled(),true);
  assert.equal(await page.locator('[data-cy="change-superadmin"]').isDisabled(),true);
  assert.equal(await page.locator('.directory-permissions [data-cy="save"]').count(),0);
  assert.equal(await unsavedCreatedAccess.isChecked(),true);
  await unsavedCreatedAccess.uncheck();
  assert.equal(await page.locator('.directory-permissions [data-cy="save"]').count(),0);
  assert.equal((await api('/api/v1/admin/users')).items.find(item=>item.adminUser.adminUserId===created.adminUser.adminUserId)
    .roleAssignments.some(role=>role.workspaceId===alpha.workspaceId),false,'Editing a retained row has no save owner.');
  await page.locator(`[data-admin-id="${createdNativeId}"]`).click();
  assert.equal(await unsavedCreatedAccess.isChecked(),false);
  await page.locator('[data-cy="change-superadmin"]').click();
  await page.locator('#globalConfirmationPasswordInput').waitFor();
  assert.equal((await page.locator('#globalConfirmationTitle').textContent()).trim(),'Superadmin-Status entziehen');
  await page.locator('#globalConfirmationCancelButton').click();await page.locator('mat-dialog-container').waitFor({state:'detached'});
  assert.ok((await api('/api/v1/admin/users')).items.find(item=>item.adminUser.adminUserId===created.adminUser.adminUserId)
    .roleAssignments.some(role=>role.role==='platform_admin'),'Cancelling the revoke dialog must preserve the acknowledged role.');
  // Follow the cancelled action with an actual revoke. Read the stored role
  // before selecting the user again, so stale dialog text cannot satisfy it.
  for (const [title, expectedAdmin] of [['Superadmin-Status entziehen', false], ['Superadmin-Status setzen', true]]) {
    await page.locator('[data-cy="change-superadmin"]').click();
    await page.locator('#globalConfirmationPasswordInput').waitFor();
    assert.equal((await page.locator('#globalConfirmationTitle').textContent()).trim(), title);
    await page.locator('#globalConfirmationPasswordInput').fill('demo-admin-password');
    await page.locator('#globalConfirmationConfirmButton').click();
    await page.locator('mat-dialog-container').waitFor({state:'detached'});
    await page.locator('[data-cy="add-user"]:focus').waitFor();
    const stored = (await api('/api/v1/admin/users')).items.find(item =>
      item.adminUser.adminUserId === created.adminUser.adminUserId);
    assert.ok(stored);
    assert.equal(stored.roleAssignments.some(role => role.role === 'platform_admin'), expectedAdmin);
    assert.ok(!stored.roleAssignments.some(role => role.workspaceId === alpha.workspaceId));
    assert.ok(await page.locator('[data-cy="change-superadmin"]').isDisabled());
    await page.locator(`[data-admin-id="${createdNativeId}"]`).click();
  }
  console.log('original_administration=cancel-revoke-confirm-revoke-and-restore-platform-role:passed');
  await page.locator('[data-cy="delete-user"]').click();await page.locator("#globalConfirmationPasswordInput").fill("demo-admin-password");
  await page.locator("#globalConfirmationConfirmButton").click();await page.locator("mat-dialog-container").waitFor({state:"detached"});
  assert.equal((await api("/api/v1/admin/users")).items.some(item=>item.adminUser.adminUserId===created.adminUser.adminUserId),false);
  console.log("original_administration=real-user-create-step-up-promotion-and-delete:passed");
  await runOriginalApplicationSettingsSmoke(page,api,{artifacts});
  const resetInOriginal=async password=>{
    await page.locator(`[data-admin-id="${adminNativeId}"]`).click();await page.locator('[data-cy="change-password"]').click();await waitForMaterialDialog(page);
    await page.locator("#originalAdministrationPassword").fill(password);await page.locator("#originalAdministrationPasswordConfirmation").fill(password);
    await checkNativePasswordInputBoundary(page,'reset-other');await page.locator("#originalAdministrationEditorSave").click();
    await page.locator("mat-dialog-container").waitFor({state:"detached"});
  };
  await resetInOriginal("Reset-original-password-9!");
  assert.equal((await api("/api/v1/admin/users")).items.find(item=>item.adminUser.adminUserId===adminId).adminUser.passwordChangeRequired,true);
  const guest=await browser.newContext({serviceWorkers:"block"}),guestPage=await guest.newPage();await guestPage.bringToFront();
  await guestPage.goto(base+"/app/ops?ui=original",{waitUntil:"networkidle"});
  await guestPage.locator("#adminUsername").fill("owned-admin-a");await guestPage.locator("#adminPassword").fill("Reset-original-password-9!");
  const signedIn=guestPage.waitForResponse(response=>new URL(response.url()).pathname==="/api/v1/admin/auth/sign-in"&&response.ok());
  await guestPage.locator("#adminSignInButton").click();const guestToken=(await(await signedIn).json()).sessionToken;
  await guestPage.waitForURL(url=>url.pathname==='/app/operator-start');
  const requiredNotice=guestPage.getByRole("dialog").filter({hasText:"Ihr Kennwort wurde vom Administrator zurückgesetzt"});
  await requiredNotice.waitFor();
  await guestPage.waitForFunction(()=>document.activeElement?.tagName==="MAT-DIALOG-CONTAINER");
  assert.equal(await guestPage.locator('[data-cy^="workspace-card-"]').count(),0);
  const lockedChoices=await fetch(base+"/api/v1/admin/auth/current-session?view=original-workspace-starter",{
    headers:{authorization:`Bearer ${guestToken}`}
  });
  assert.equal(lockedChoices.status,200);
  assert.deepEqual((await lockedChoices.json()).originalWorkspaceChoices,[]);
  await requiredNotice.locator('[data-cy="dialog-confirm"]').click();
  const currentPassword=guestPage.locator('[data-cy="newPasswordForm-used-pw"]');
  await guestPage.waitForFunction(()=>document.activeElement?.getAttribute("data-cy")==="newPasswordForm-used-pw");
  await currentPassword.fill("Reset-original-password-9!");
  await guestPage.locator('[data-cy="newPasswordForm-new-pw"]').fill("Own-original-password-9!");
  await guestPage.locator('[data-cy="newPasswordForm-confirm-pw"]').fill("Own-original-password-9!");
  const change=guestPage.waitForResponse(response=>response.request().method()==="PATCH"&&
    new URL(response.url()).pathname==="/user/"+adminNativeId+"/password");
  await guestPage.locator('[data-cy="newPasswordForm-submit"]').click();
  assert.equal((await change).status(),200);
  await guestPage.getByText("Kennwort erfolgreich geändert. Sie werden abgemeldet.",{exact:true}).waitFor();
  const logout=guestPage.waitForResponse(response=>response.request().method()==="DELETE"&&new URL(response.url()).pathname==="/session");
  await guestPage.locator("app-original-required-password-flow").getByRole("button",{name:"Schließen",exact:true}).click();
  assert.equal((await logout).status(),205);
  await guestPage.waitForURL(url=>url.pathname==="/app/native-start/login");
  assert.equal((await fetch(base+"/api/v1/admin/auth/current-session",{headers:{authorization:`Bearer ${guestToken}`}})).status,401);
  await guest.close();await page.bringToFront();
  console.log("original_administration=reset-real-login-lazy-required-password-change-revokes-session:passed");
  await resetInOriginal("Reset-original-again-9!");
  const assets=await readdir(resolve(frontendRoot,"dist/apps/web/browser"));const passwordChunks=[];
  for(const name of assets.filter(name=>name.endsWith('.js'))){
    if(/selectors:\s*\[\s*\[\s*"app-original-required-password-flow"/.test(await readFile(resolve(frontendRoot,"dist/apps/web/browser",name),"utf8")))passwordChunks.push(name);
  }
  assert.equal(passwordChunks.length,1,"The actual lazy password renderer must be unambiguous.");
  const failedGuest=await browser.newContext({serviceWorkers:"block"});
  await failedGuest.route(`**/${passwordChunks[0]}`,route=>route.abort("failed"));
  const failedPage=await failedGuest.newPage();await failedPage.bringToFront();
  await failedPage.goto(base+"/app/ops?ui=original",{waitUntil:"networkidle"});
  await failedPage.locator("#adminUsername").fill("owned-admin-a");await failedPage.locator("#adminPassword").fill("Reset-original-again-9!");
  const failedLogin=failedPage.waitForResponse(response=>new URL(response.url()).pathname==="/api/v1/admin/auth/sign-in"&&response.ok());
  await failedPage.locator("#adminSignInButton").click();const failedToken=(await(await failedLogin).json()).sessionToken;
  const fallback=failedPage.getByRole("alertdialog",{name:"Kennwortformular nicht verfügbar"});await fallback.waitFor();
  const denied=await fetch(base+"/api/v1/admin/users",{headers:{authorization:`Bearer ${failedToken}`}});
  assert.equal(denied.status,403);assert.equal((await denied.json()).error,"admin_password_change_required");
  await fallback.getByRole("button",{name:"Abmelden",exact:true}).click();
  await fallback.waitFor({state:"detached"});
  assert.equal((await fetch(base+"/api/v1/admin/auth/current-session",{headers:{authorization:`Bearer ${failedToken}`}})).status,401);
  await failedGuest.close();await page.bringToFront();
  console.log("original_administration=missing-password-renderer-keeps-server-gate-and-safe-signout:passed");
  await page.locator(`[data-admin-id="${rootNativeId}"]`).click();
  // Selection and its asynchronous matrix must be rendered before inspecting
  // self-action guards; locator.isDisabled() itself does not wait for a render.
  await page.waitForFunction(id=>document.querySelector('[data-admin-id="'+id+'"]')?.style.backgroundColor==='lightblue',rootNativeId);
  await surface.waitFor();
  assert.equal(await page.locator('[data-cy="delete-user"]').isDisabled(),true);
  assert.equal(await page.locator('[data-cy="change-superadmin"]').isDisabled(),true);
  await page.locator('[data-cy="change-password"]').click();await waitForMaterialDialog(page);
  await page.locator("#originalAdministrationCurrentPassword").fill("wrong-current-password");
  await page.locator("#originalAdministrationPassword").fill("Own-root-updated-password-9!");
  await page.locator("#originalAdministrationPasswordConfirmation").fill("Own-root-updated-password-9!");
  await checkNativePasswordInputBoundary(page,'reset-self');
  await page.locator("#originalAdministrationEditorSave").click();await page.getByText("Falsches Kennwort.",{exact:true}).waitFor();
  const previousBrowserToken=browserToken;
  await page.locator("#originalAdministrationCurrentPassword").fill("demo-admin-password");
  const nativeRotation=page.waitForResponse(response=>new URL(response.url()).pathname==="/user/"+rootNativeId+"/password"&&response.ok());
  await page.locator("#originalAdministrationEditorSave").click();
  const renewed=(await nativeRotation).headers()["authtoken"];assert.ok(renewed);assert.notEqual(renewed,previousBrowserToken);browserToken=renewed;
  await page.locator("mat-dialog-container").waitFor({state:"detached"});
  assert.equal((await fetch(base+"/session",{headers:{AuthToken:previousBrowserToken}})).status,403);
  assert.equal((await fetch(base+"/session",{headers:{AuthToken:browserToken}})).status,200);
  // The setup session was revoked as well. Reauthenticate independently; never
  // substitute the browser's capability into the setup client.
  token=(await api("/api/v1/admin/auth/sign-in",{username:"demo-admin",password:"Own-root-updated-password-9!"})).sessionToken;
  assert.notEqual(token,browserToken);
  assert.equal((await api("/api/v1/admin/users")).items.find(item=>item.adminUser.adminUserId===operator.adminUser.adminUserId).adminUser.passwordChangeRequired,true);
  assert.equal(await page.locator("#requiredAdminPasswordChangeDialog").count(),0);
  assert.equal(await page.evaluate(secret=>JSON.stringify({...localStorage,...sessionStorage}).includes(secret),"Own-root-updated-password-9!"),false);
  console.log("original_administration=own-existing-password-reset-and-secret-not-persisted:passed");
  for(const theme of ["Primar","Sekundar","Erwachsene"]){
    await api("/api/v1/admin/application-settings",{themeName:theme},"PATCH");
    await page.reload({waitUntil:"domcontentloaded"});await surface.waitFor();
    for(const [label,width,height]of [["desktop",1280,844],["mobile",390,844]]){
      await page.setViewportSize({width,height});await page.bringToFront();
      await page.evaluate(()=>document.fonts.ready);await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
      await page.locator(`[data-admin-id="${adminNativeId}"]`).click();
      await page.screenshot({path:join(artifacts,`${theme}-${label}-users.png`),fullPage:false});
      await page.locator('[data-cy="superadmin-tabs:workspaces"]').click();
      await page.locator(`[data-workspace-id="${alphaNativeId}"]`).click();
      await page.screenshot({path:join(artifacts,`${theme}-${label}-workspaces.png`),fullPage:false});
      await page.locator('[data-cy="superadmin-tabs:users"]').click();
      await checkOriginalAccountKeyboardFocus(page,accountTrigger);
      console.log(`original_administration_keyboard_account=${theme}-${label}:passed`);
    }
  }
  await page.setViewportSize({width:1280,height:844});
  await checkAccountDetails(systemRights);
  const currentSessionPath="/api/v1/admin/auth/current-session";
  const restoredSession=await fetch(base+currentSessionPath,{headers:{authorization:`Bearer ${browserToken}`}});
  assert.equal(restoredSession.status,200);
  assert.ok((await restoredSession.json()).roleAssignments.some(({role})=>role==="platform_admin"));
  const workspaceRefresh=page.waitForResponse(response=>{
    const url=new URL(response.url());
    return url.pathname===currentSessionPath && url.searchParams.get('view')==='original-workspace-starter';
  });
  await page.locator('#originalAdministrationHeader [data-cy="logo"]').click();
  const starterSession=await workspaceRefresh;
  assert.equal(starterSession.status(),200);
  assert.deepEqual((await starterSession.json()).originalWorkspaceChoices,[]);
  await page.locator('[data-cy=goto-superadmin-settings]').click();
  await page.locator('[data-cy="superadmin-tabs:users"]').click();await surface.waitFor();
  await checkAccountDetails(systemRights);
  console.log("original_administration_account=restored-session-and-workspace-publication:passed");
  console.log("original_administration_account=source-rights-and-focus:passed");
  await accountTrigger.click();
  await page.locator("#globalAdminSignOutButton").click();await waitForMaterialDialog(page);
  assert.deepEqual((await page.locator("mat-dialog-container mat-dialog-actions button").allTextContents()).map(text=>text.trim()),
    ["Abmelden","Hier bleiben"]);
  const starterLogo=page.locator('#originalAdministrationHeader [data-cy="logo"]');
  const signOutUrl=base+"/api/v1/admin/auth/sign-out";
  const signOutRequests=[];
  page.on("request",request=>{
    if(request.method()==="POST"&&request.url()===signOutUrl)signOutRequests.push(request);
  });
  await page.locator("#originalParticipantLogoutCancelButton").click();
  await starterLogo.click();
  await page.locator('[data-cy="goto-superadmin-settings"]').click();
  await surface.waitFor();
  assert.equal(signOutRequests.length,0);
  assert.equal((await fetch(base+"/api/v1/admin/auth/current-session",{headers:{authorization:`Bearer ${browserToken}`}})).status,200);
  console.log("original_administration_account=cancelled-logout-keeps-session-after-immediate-return:passed");
  const checkPublicWarning=await holdGeneralSettingsReply(page,api);
  await page.locator("#originalAdministrationAccountButton").click();await page.locator("#globalAdminSignOutButton").click();
  await waitForMaterialDialog(page);
  const release=Promise.withResolvers();
  await page.route(signOutUrl,async route=>{await release.promise;await route.continue();});
  const signedOut=page.waitForResponse(response=>response.url()===signOutUrl&&response.request().method()==="POST",{timeout:15000});
  void signedOut.catch(()=>{});
  try{
    await page.locator("#originalParticipantLogoutConfirmButton").click();
    await starterLogo.click();
    await page.waitForURL(url=>url.pathname==="/app/operator-start");
  }finally{release.resolve();}
  assert.equal((await signedOut).status(),200);
  await page.waitForURL(/\/native-start\/login$/);
  await page.locator('[data-cy="login-user"]').waitFor();
  await page.locator('[data-cy="login-admin-form"]').waitFor();
  await checkPublicWarning();
  await page.reload();
  await page.locator('[data-cy="login-admin-form"]').waitFor();
  assert.equal(signOutRequests.length,1);
  assert.equal((await fetch(base+"/api/v1/admin/auth/current-session",{headers:{authorization:`Bearer ${browserToken}`}})).status,401);
  assert.equal((await api("/api/v1/admin/auth/current-session")).adminUser.adminUserId,operator.adminUser.adminUserId);
  console.log("original_administration_account=confirmed-logout-survives-immediate-return-and-reload:passed");
  assert.deepEqual(errors,[]);await context.close();console.log("original_administration=all-real-api-actions-safe-logout-and-twelve-theme-captures:passed");
}catch(error){
  try{await page?.screenshot({path:join(artifacts,"failure.png"),fullPage:false});await writeFile(join(artifacts,"failure.html"),await page.content());}catch{}
  throw error;
}finally{
  nativeIndex?.close();await browser?.close();server.kill("SIGTERM");
  await raceWithSmokeDeadline(closed,10000,()=>{server.kill("SIGKILL");throw Error("Owned API shutdown timed out.");});
  console.log("owned_api=shutdown");
}
