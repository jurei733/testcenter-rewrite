import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {access,mkdtemp,mkdir,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {chromium} from 'playwright';
import {bindNativeSmokeServerOwner,stopNativeSmokeServer} from './native-monitor-smoke-io.mjs';
import {waitForMaterialDialog} from './material-dialog-ready.mjs';
import {raceWithSmokeDeadline} from './smoke-deadline.mjs';
import {signInNativeAdmin} from './original-workspace-deletion-smoke.mjs';

const options=process.argv.slice(2);
if(options.length>1||options.length===1&&options[0]!=='--postgres')throw Error('Usage: smoke-native-operator-auth.mjs [--postgres]');
const postgresUrl=options.length?process.env.FIRST_SLICE_POSTGRES_URL:undefined;
if(options.length&&!postgresUrl)throw Error('FIRST_SLICE_POSTGRES_URL is required for native Operator Auth in PostgreSQL mode.');

const frontendRoot=resolve(process.env.UI_SMOKE_FRONTEND_ROOT||'.');
await access(join(frontendRoot,'dist/apps/web/browser/index.html'));
const scratch=await mkdtemp(join(tmpdir(),'owned-native-operator-auth-'));
const failureArtifacts=process.env.UI_SMOKE_ARTIFACT_DIR?resolve(process.env.UI_SMOKE_ARTIFACT_DIR):scratch;
const artifacts=process.env.UI_SMOKE_ARTIFACT_DIR?join(failureArtifacts,'native-operator-auth'):scratch;
await mkdir(artifacts,{recursive:true});
console.log(`owned_artifacts=${artifacts}`);
const schemaCache=resolve(process.env.FIRST_SLICE_XML_SCHEMA_CACHE||'.data/original-xml-schemas');
const password='Owned-operator-auth-current-9!',firstPassword='Owned-operator-auth-initial-9!';
const rootName='owned-operator-root',operatorName='owned-scoped-operator';
const rw={tenantKey:'operator-auth-owned',workspaceKey:'shared-study',displayName:'Freigegebene Schreibstudie Ω'};
const ro={tenantKey:rw.tenantKey,workspaceKey:'read-only-study',displayName:'Freigegebene Lesestudie Ω'};
const foreign={tenantKey:'operator-auth-other',workspaceKey:rw.workspaceKey,displayName:'Studie im anderen Mandanten Ω'};
const scopes=[rw,ro,foreign];
const workspacePath=scope=>`/api/v1/tenants/${scope.tenantKey}/workspaces/${scope.workspaceKey}`;
const scopedRole=(scope,role,accessMode)=>({role,tenantKey:scope.tenantKey,workspaceKey:scope.workspaceKey,
 ...(accessMode?{accessMode}:{})});
const nativePath=scope=>`/workspace/${scope.number}`;
const filesRoute=scope=>`/app/admin/${scope.number}/files`;
const currentSession='/api/v1/admin/auth/current-session';
const authSessions='/api/v1/admin/auth/sessions';
const browserLogout='/api/v1/admin/auth/sign-out';
const card=(view,scope)=>view.locator(`[data-cy="workspace-card-${scope.displayName}"] button`);
const starter=view=>view.locator('app-original-operator-starter .cards[aria-busy="false"]');
const markers=[],errors=[];
const mark=key=>{markers.push(key);console.log(`native_operator_auth=${key}:passed`);};
let server,browser,base,rootToken,page;

async function request(path,{method='GET',token=rootToken,native=false,body,status=200}={}){
 const reply=await fetch(base+path,{method,signal:AbortSignal.timeout(15000),headers:{
  ...token?{[native?'AuthToken':'Authorization']:native?token:'Bearer '+token}:{},...body===undefined?{}:{'Content-Type':'application/json'}},
  ...body===undefined?{}:{body:JSON.stringify(body)}});
 assert.equal(reply.status,status,method+' '+path);
 return reply;
}
const json=async(path,options)=>(await request(path,options)).json();
const state=token=>json(currentSession+'?view=original-workspace-starter',{token});
const signIn=(username,secret)=>json('/api/v1/admin/auth/sign-in',{token:null,method:'POST',body:{username,password:secret}});
const unitFile=(scope,{fileName='owned-scope.xml',unitId='OWNED.SCOPE.UNIT'}={})=>({fileName,mediaType:'application/xml',sourceDocument:
 `<Unit xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:noNamespaceSchemaLocation="https://w3id.org/iqb/spec/unit-xml/17.6"><Metadata><Id>${unitId}</Id><Label>${scope.displayName}</Label></Metadata><Definition player="owned-player@1.0.0">Owned definition</Definition></Unit>`});
async function openWorkspace(view,scope,mode){
 await card(view,scope).click();
 await view.locator('#originalWorkspaceFiles[aria-busy="false"]').waitFor();
 assert.equal(new URL(view.url()).pathname,filesRoute(scope));
 await view.getByRole('heading',{name:`Verwaltung "${scope.displayName}" (${mode})`,exact:true}).waitFor();
}
async function deniedWorkspace(view,scope){
 const nativeReads=[];
 const observe=req=>{if(new URL(req.url()).pathname.startsWith(nativePath(scope)+'/'))nativeReads.push(req);};
 view.on('request',observe);
 try{
  await view.goto(base+filesRoute(scope),{waitUntil:'domcontentloaded'});
  const dialog=view.getByRole('dialog',{name:'Daten/Objekt nicht gefunden.'});
  await waitForMaterialDialog(view);
  const details=dialog.getByText('Dieser Arbeitsbereich ist für Sie nicht freigegeben.',{exact:true});
  await details.waitFor({state:'hidden'});
  await dialog.getByRole('button',{name:'Fehlerdetails',exact:true}).click();
  await details.waitFor();
  assert.equal(await view.locator('#originalWorkspaceFiles').count(),0);
  assert.equal(nativeReads.length,0);
  await dialog.getByRole('button',{name:'Schließen und neu laden',exact:true}).click();
 }finally{view.off('request',observe);}
 await view.waitForURL(url=>url.pathname==='/app/operator-start');
 await starter(view).waitFor();
}
async function assertNoSession(token,scope=rw){
 const failure=await json(currentSession,{token,status:401});
 assert.equal(failure.error,'admin_session_invalid');
 await request(nativePath(scope)+'/files',{token,native:true,status:403});
}
async function confirmStaleBrowser(view,token){
 await view.reload({waitUntil:'domcontentloaded'});
 await view.locator('#originalAdminLogin').waitFor();
 assert.equal(new URL(view.url()).pathname,'/app/ops');
 assert.equal(await view.locator('#originalWorkspaceFiles,#originalSystemAdministration').count(),0);
 assert.equal(await view.evaluate(old=>Object.values(localStorage).some(value=>value.includes(old)),token),false);
}
async function assertRoleChoices(token,expected){
 const active=await state(token);
 assert.deepEqual(active.originalWorkspaceChoices.map(choice=>({number:choice.workspaceNumber,mode:choice.mode})).sort((a,b)=>a.number.localeCompare(b.number)),
  expected.map(([scope,mode])=>({number:scope.number,mode})).sort((a,b)=>a.number.localeCompare(b.number)));
 return active;
}

async function runNativeOperatorAuth(scopedPostgresUrl){
 const api=pathToFileURL(resolve(frontendRoot,'apps/api/dist/apps/api/src/index.js')).href;
 const owner=new URL('./native-monitor-smoke-io.mjs',import.meta.url).href;
 const storeEnvironment=scopedPostgresUrl
  ?{FIRST_SLICE_STORE:'postgres',FIRST_SLICE_POSTGRES_URL:scopedPostgresUrl}
  :{FIRST_SLICE_STORE:'sqlite',FIRST_SLICE_SQLITE_FILE:join(scratch,'owned.sqlite')};
 server=spawn(process.execPath,['--input-type=module','-e',`
  import {createProductionApiServer} from ${JSON.stringify(api)};
  import {bindNativeSmokeServerOwner} from ${JSON.stringify(owner)};
  const server=await createProductionApiServer();bindNativeSmokeServerOwner(server);
  server.listen(0,'127.0.0.1',()=>process.send({port:server.address().port}));
 `],{cwd:frontendRoot,stdio:['ignore','ignore','inherit','ipc'],env:{...process.env,...storeEnvironment,
  FIRST_SLICE_BOOTSTRAP_DEMO:'false',FIRST_SLICE_OPERATOR_AUTH_REQUIRED:'true',FIRST_SLICE_PROOF_OF_WORK_SCOPES:'',
  FIRST_SLICE_XML_SCHEMA_PROFILE:'original-19',FIRST_SLICE_XML_SCHEMA_CACHE:schemaCache,FIRST_SLICE_XML_SCHEMA_DOWNLOAD:'false'}});
 const port=await raceWithSmokeDeadline(new Promise((done,reject)=>{
  server.once('message',message=>done(message.port));server.once('error',reject);server.once('exit',()=>reject(Error('Owned API exited before readiness.')));
 }),20000,()=>{throw Error('Owned operator API startup timed out.');});
 base='http://127.0.0.1:'+port;

 const bootstrap='/api/v1/admin/auth/bootstrap',rootCredentials={username:rootName,displayName:'Eigene Systemverwaltung',password};
 const root=await json(bootstrap,{method:'POST',token:null,body:rootCredentials,status:201});
 const already=await json(bootstrap,{method:'POST',token:null,body:rootCredentials,status:409});
 assert.equal(already.error,'admin_bootstrap_already_completed');
 rootToken=(await signIn(rootName,password)).sessionToken;
 for(const tenantKey of new Set(scopes.map(scope=>scope.tenantKey))){
  await request('/api/v1/platform/tenants',{method:'POST',body:{tenantKey,displayName:tenantKey},status:201});
 }
 for(const scope of scopes){
  const {workspace}=await json(`/api/v1/tenants/${scope.tenantKey}/workspaces`,{
   method:'POST',body:{workspaceKey:scope.workspaceKey,displayName:scope.displayName},status:201});
  scope.tenantId=workspace.tenantId;scope.workspaceId=workspace.workspaceId;
  await request(workspacePath(scope)+'/source-packages',{method:'POST',body:unitFile(scope),status:201});
 }
 const directory=await json('/workspaces',{native:true});
 for(const scope of scopes){
  const matches=directory.filter(item=>item.name===scope.displayName);assert.equal(matches.length,1);
  scope.number=String(matches[0].id);assert.match(scope.number,/^[1-9][0-9]*$/u);
 }
 const operator=await json('/api/v1/admin/users',{method:'POST',status:201,body:{username:operatorName,password:firstPassword,
  roleAssignments:[scopedRole(rw,'workspace_admin','read_write'),scopedRole(ro,'workspace_admin','read_only')]}});
 const initial=await signIn(operatorName,firstPassword);
 await request('/api/v1/admin/auth/password',{method:'POST',token:initial.sessionToken,body:{password}});
 await request(currentSession,{token:null,status:401});
 await request('/api/v1/admin/users',{token:null,status:401});
 await request(nativePath(rw)+'/files',{token:null,native:true,status:401});
 mark('real-first-deployment-and-anonymous-apis-fail-closed');

 const headful=['1','true','yes','on'].includes(String(process.env.UI_SMOKE_HEADFUL||'').toLowerCase());
 browser=await chromium.launch({headless:process.env.CI==='true'&&!headful,
  ...process.env.UI_SMOKE_BROWSER_CHANNEL?{channel:process.env.UI_SMOKE_BROWSER_CHANNEL}:{}});
 const fresh=async width=>{
  const context=await browser.newContext({viewport:{width,height:844},locale:'de-DE'});
  const view=await context.newPage();view.setDefaultTimeout(15000);
  view.on('pageerror',error=>errors.push(String(error)));
  return view;
 };
 page=await fresh(1280);
 const protectedBookmark=filesRoute(rw)+'?ui=original';
 await page.goto(base+protectedBookmark,{waitUntil:'domcontentloaded'});
 await page.locator('#originalAdminLogin').waitFor();
 const redirected=new URL(page.url());assert.equal(redirected.pathname,'/app/ops');
 assert.equal(redirected.searchParams.get('returnUrl'),protectedBookmark.replace(/^\/app/,''));
 assert.equal(await page.locator('#originalWorkspaceFiles,#originalSystemAdministration').count(),0);
 const browserRoot=await signInNativeAdmin(page,base,rootName,password);
 await starter(page).waitFor();
 assert.equal(await page.locator('[data-cy="goto-superadmin-settings"]').count(),1);
 assert.equal(await page.locator('[data-cy^="workspace-card-"]').count(),0);
 const rootState=await assertRoleChoices(browserRoot,[]);
 assert.equal(rootState.adminUser.adminUserId,root.adminUser.adminUserId);
 assert.ok(rootState.roleAssignments.some(role=>role.role==='platform_admin'));
 await request(nativePath(rw)+'/files',{token:browserRoot,native:true,status:404});
 await page.locator('[data-cy="goto-superadmin-settings"]').click();
 await page.locator('#originalSystemAdministration[aria-busy="false"]').waitFor();
 mark('anonymous-bookmark-and-root-has-no-implicit-native-workspace');

 const first=await fresh(1280),second=await fresh(390);
 page=first;
 let tokenA=await signInNativeAdmin(first,base,operatorName,password);
 let tokenB=await signInNativeAdmin(second,base,operatorName,password);
 assert.notEqual(tokenA,tokenB);
 const identityA=await assertRoleChoices(tokenA,[[rw,'RW'],[ro,'RO']]);
 const identityB=await assertRoleChoices(tokenB,[[rw,'RW'],[ro,'RO']]);
 assert.equal(identityA.adminUser.adminUserId,operator.adminUser.adminUserId);
 assert.equal(identityB.adminUser.adminUserId,operator.adminUser.adminUserId);
 await starter(first).waitFor();await starter(second).waitFor();
 assert.equal(await first.locator('[data-cy="goto-superadmin-settings"]').count(),0);
 await first.goto(base+'/app/ops?ui=original&adminSection=users',{waitUntil:'domcontentloaded'});
 await starter(first).waitFor();assert.equal(new URL(first.url()).pathname,'/app/operator-start');
 assert.equal(await first.locator('#originalSystemAdministration').count(),0);
 assert.equal(await card(first,foreign).count(),0);
 await deniedWorkspace(first,foreign);
 await request(nativePath(foreign)+'/files',{token:tokenA,native:true,status:404});
 await request(workspacePath(foreign)+'/source-packages',{token:tokenA,status:403});
 await openWorkspace(first,rw,'RW');await openWorkspace(second,ro,'RO');
 const good=unitFile(rw,{fileName:'allowed-scope.xml',unitId:'OWNED.SCOPE.WRITE'});
 const denied=unitFile(ro,{fileName:'denied-scope.xml',unitId:'OWNED.SCOPE.DENIED'});
 const canaries=await Promise.all([ro,foreign].map(scope=>json(workspacePath(scope)+'/source-packages')));
 await request(workspacePath(rw)+'/source-packages',{method:'POST',token:tokenA,body:good,status:201});
 const refusal=await json(workspacePath(ro)+'/source-packages',{method:'POST',token:tokenB,body:denied,status:403});
 assert.equal(refusal.error,'admin_write_role_required');
 await request(nativePath(ro)+'/files',{method:'DELETE',token:tokenB,native:true,body:{},status:403});
 assert.deepEqual(await Promise.all([ro,foreign].map(scope=>json(workspacePath(scope)+'/source-packages'))),canaries);
 mark('real-scoped-browser-ro-rw-and-cross-tenant-boundaries');

 const readerName='owned-pure-reader';
 const readerIdentity=await json('/api/v1/admin/users',{method:'POST',status:201,body:{username:readerName,
  password:firstPassword,roleAssignments:[scopedRole(ro,'workspace_admin','read_only')]}});
 const readerInitial=await signIn(readerName,firstPassword);
 await request('/api/v1/admin/auth/password',{method:'POST',token:readerInitial.sessionToken,body:{password}});
 const reader=await fresh(1280);
 page=reader;
 const readerToken=await signInNativeAdmin(reader,base,readerName,password);
 const readerState=await assertRoleChoices(readerToken,[[ro,'RO']]);
 assert.equal(readerState.adminUser.adminUserId,readerIdentity.adminUser.adminUserId);
 await starter(reader).waitFor();
 assert.equal(await card(reader,rw).count(),0);
 await openWorkspace(reader,ro,'RO');
 for(const control of ['upload-files','upload-file-select','delete-files']){
  assert.equal(await reader.locator('[data-cy="'+control+'"]').isDisabled(),true);
 }
 await request(nativePath(ro)+'/files',{token:readerToken,native:true});
 assert.equal((await json('/api/v1/admin/users',{token:readerToken,status:403})).error,'admin_role_required');
 assert.equal((await json('/api/v1/admin/auth/sessions',{token:readerToken,status:403})).error,'admin_role_required');
 await request('/users',{token:readerToken,native:true,status:403});

 const localName='owned-local-system-check';
 const delegate=(scope,username,{token=tokenA,status=201}={})=>json('/api/v1/admin/users',{
  method:'POST',token,status,
  body:{username,password:firstPassword,roleAssignments:[scopedRole(scope,'system_check')]}});
 const delegated=await delegate(rw,localName);
 assert.equal(delegated.adminUser.username,localName);
 assert.equal(delegated.adminUser.passwordChangeRequired,true);
 assert.deepEqual(delegated.roleAssignments.map(role=>[role.role,role.tenantId,role.workspaceId]),[['system_check',rw.tenantId,rw.workspaceId]]);
 for(const [scope,name] of [[ro,'denied-ro-system-check'],[foreign,'denied-cross-tenant-system-check']]){
  assert.equal((await delegate(scope,name,{status:403})).error,'admin_delegation_scope_required');
  assert.deepEqual((await json('/api/v1/admin/users?username='+name)).items,[]);
 }
 await request('/users',{token:tokenA,native:true,status:403});
 await request('/user',{method:'PUT',token:tokenA,native:true,status:403,body:{n:'denied-native-root',p:firstPassword}});
 assert.equal((await delegate(rw,'denied-reader-system-check',{token:readerToken,status:403})).error,'admin_role_required');
 assert.deepEqual((await json('/api/v1/admin/users?username=denied-reader-system-check')).items,[]);
 const scopedUsers=await json('/api/v1/admin/users',{token:tokenA});
 assert.deepEqual(scopedUsers.items.map(item=>item.adminUser.username).sort(),[localName,operatorName].sort());
 await reader.context().close();
 page=first;
 mark('pure-ro-and-local-delegation-preserve-native-system-authority');


 const matrixPath=nativePath(ro)+'/users';
 const matrix=await json(matrixPath,{token:browserRoot,native:true});
 assert.equal(matrix.find(user=>user.name===operatorName)?.role,'RO');
 const u=matrix.map(user=>({id:String(user.id),role:user.name===operatorName?'':user.role}));
 await request(matrixPath,{method:'PATCH',token:browserRoot,native:true,body:{u}});
 await assertRoleChoices(tokenA,[[rw,'RW']]);await assertRoleChoices(tokenB,[[rw,'RW']]);
 await request(nativePath(ro)+'/files',{token:tokenB,native:true,status:404});
 page=second;
 await deniedWorkspace(second,ro);
 assert.equal(await card(second,ro).count(),0);
 await openWorkspace(second,rw,'RW');
 assert.deepEqual(await Promise.all([ro,foreign].map(scope=>json(workspacePath(scope)+'/source-packages'))),canaries);
 mark('live-role-revocation-rejects-bookmark-and-retains-other-grant');

 const sessionId=identity=>identity.adminSession.adminSessionId;
 const revoke=(id,token,status=200)=>json(`${authSessions}/${id}`,{method:'DELETE',token,status});
 const rootId=sessionId(rootState),originalA=sessionId(identityA),originalB=sessionId(identityB);
 await revoke(rootId,tokenA,403);
 const self=await revoke(rootId,browserRoot,409);
 assert.equal(self.error,'admin_self_session_revoke_forbidden');
 const revoked=(await revoke(originalA,browserRoot)).adminSession;
 assert.equal(revoked.adminSessionId,originalA);assert.ok(revoked.revokedAt);
 page=first;
 await assertNoSession(tokenA);await confirmStaleBrowser(first,tokenA);
 await assertRoleChoices(tokenB,[[rw,'RW']]);await state(browserRoot);
 mark('single-session-revocation-rejects-browser-and-preserves-peer-session');

 tokenA=await signInNativeAdmin(first,base,operatorName,password);
 await starter(first).waitFor();await openWorkspace(first,rw,'RW');
 const replacedA=sessionId(await state(tokenA));
 const batch=await json(authSessions+':revoke',{method:'POST',token:browserRoot,body:{adminSessionIds:[replacedA,originalB,rootId]}});
 assert.equal(batch.requestedCount,3);
 assert.deepEqual(batch.adminSessions.map(session=>session.adminSessionId).sort(),[replacedA,originalB].sort());
 assert.ok(batch.adminSessions.every(session=>session.revokedAt));
 assert.deepEqual(batch.failures.map(failure=>[failure.adminSessionId,failure.statusCode,failure.error]),[[rootId,409,'admin_self_session_revoke_forbidden']]);
 for(const [view,token] of [[first,tokenA],[second,tokenB]]){
  page=view;
  await assertNoSession(token);await confirmStaleBrowser(view,token);
 }
 await state(browserRoot);
 const audit=(await json('/api/v1/admin/audit-events?eventType=admin_session_revoked&limit=100',{token:browserRoot})).items;
 assert.deepEqual(audit.map(event=>event.details.targetAdminSessionId).sort(),[originalA,replacedA,originalB].sort());
 assert.ok(audit.every(event=>event.actorAdminUserId===root.adminUser.adminUserId&&event.subjectAdminUserId===operator.adminUser.adminUserId));
 for(const secret of [password,firstPassword,tokenA,tokenB,browserRoot])assert.ok(!JSON.stringify(audit).includes(secret));
 mark('bulk-revocation-and-exact-audit-preserve-active-root');

 tokenB=await signInNativeAdmin(second,base,operatorName,password);
 await starter(second).waitFor();await openWorkspace(second,rw,'RW');
 const native=await json('/session/admin',{method:'PUT',token:null,native:true,body:{name:operatorName,password}});
 assert.notEqual(native.token,tokenB);
 await assertNoSession(tokenB);await confirmStaleBrowser(second,tokenB);
 await assertRoleChoices(native.token,[[rw,'RW']]);
 await request(nativePath(rw)+'/files',{token:native.token,native:true});
 mark('source-native-login-rotation-clears-stale-browser-session');

 const logoutToken=await signInNativeAdmin(second,base,operatorName,password);
 await starter(second).waitFor();await openWorkspace(second,rw,'RW');
 const logoutRequests=[];
 const isBrowserLogout=req=>new URL(req.url()).pathname===browserLogout&&req.method()==='POST';
 second.on('request',req=>{
  if(isBrowserLogout(req)||(new URL(req.url()).pathname==='/session'&&req.method()==='DELETE'))logoutRequests.push(req);
 });
 const openLogout=async()=>{
  await second.locator('[data-cy="account-button"]').click();
  await second.locator('#globalAdminSignOutButton').click();await waitForMaterialDialog(second);
 };
 await openLogout();await second.locator('#originalParticipantLogoutCancelButton').click();
 await second.locator('mat-dialog-container').waitFor({state:'detached'});
 assert.equal(logoutRequests.length,0);await state(logoutToken);
 await openLogout();
 const signedOut=second.waitForResponse(reply=>isBrowserLogout(reply.request()));void signedOut.catch(()=>{});
 await second.locator('#originalParticipantLogoutConfirmButton').click();
 const reply=await signedOut;assert.equal(reply.status(),200);
 assert.equal(await reply.request().headerValue('Authorization'),'Bearer '+logoutToken);
 assert.equal(await reply.request().headerValue('AuthToken'),null);
 assert.equal(logoutRequests.length,1);
 await second.waitForURL(url=>url.pathname==='/app/native-start/login');
 await assertNoSession(logoutToken);await state(native.token);await state(browserRoot);
 assert.equal(await second.evaluate(value=>Object.values(localStorage).some(item=>item.includes(value)),logoutToken),false);
 await request('/session',{native:true,method:'DELETE',token:native.token,status:205});
 await assertNoSession(native.token);await state(browserRoot);
 assert.deepEqual(errors,[]);
 await second.screenshot({path:join(artifacts,'signed-out.png')});
 mark('native-logout-cancel-and-confirm-isolate-other-valid-sessions');
 const voluntary=await fresh(390);
 page=voluntary;
 const ownToken=await signInNativeAdmin(voluntary,base,operatorName,password);
 await starter(voluntary).waitFor();
 const by=key=>voluntary.locator('[data-cy="'+key+'"]');
 await by('change-password').click();
 await by('newPasswordForm-used-pw').fill(password);
 const changedPassword='Updated-voluntary-password-4!';
 // Start typing before the transition ends. A late autofocus must not
 // redirect the rest of the new password into the current password input.
 await voluntary.keyboard.press('Tab');
 await voluntary.keyboard.type(changedPassword[0]);
 await waitForMaterialDialog(voluntary);
 assert.ok(await by('newPasswordForm-new-pw').evaluate(input=>input===document.activeElement));
 await voluntary.keyboard.insertText(changedPassword.slice(1));
 await by('newPasswordForm-confirm-pw').fill(changedPassword);
 const change=voluntary.waitForResponse(r=>r.request().method()==='POST'&&new URL(r.url()).pathname==='/api/v1/admin/auth/password');
 void change.catch(()=>{});
 await by('newPasswordForm-submit').click();
 assert.equal((await change).status(),200);
 await assertNoSession(ownToken);await state(browserRoot);
 await by('toast-text-0').filter({hasText:'Kennwort erfolgreich geändert. Sie werden abgemeldet.'}).waitFor();
 await by('toast-action-0').click();
 await by('login-admin-form').waitFor();
 assert.equal(new URL(voluntary.url()).pathname,'/app/native-start/login');
 await voluntary.reload({waitUntil:'domcontentloaded'});await by('login-admin-form').waitFor();
 assert.equal(await by('toast-text-0').count(),0);
 const freshToken=await signInNativeAdmin(voluntary,base,operatorName,changedPassword);
 await starter(voluntary).waitFor();await state(freshToken);
 assert.deepEqual(errors,[]);
 mark('voluntary-password-change-confirms-once-and-returns-to-login');
 await writeFile(join(artifacts,'results.json'),JSON.stringify({verified:true,browserVersion:browser.version(),markers,roleScopes:scopes.map(scope=>({tenant:scope.tenantKey,workspace:scope.workspaceKey,number:scope.number})),
  singleRevocation:true,successfulBulkRevocations:batch.adminSessions.length,exactAuditEvents:audit.length,rootExclusionStatus:409,
  scopedCanonicalWriteDenial:refusal.error,logoutTransports:{browserCanonical:200,sourceNative:205},
  preservedUnrelatedSessions:true,scopedOperatorAuthGateQualified:true,fullHistoricalGateReplaced:false,
  ...(scopedPostgresUrl?{storageKind:'postgres'}:{})},null,2));
}

async function qualifyOperatorAuth(scopedPostgresUrl){
 try{
  await runNativeOperatorAuth(scopedPostgresUrl);
 }catch(error){
  await page?.screenshot({path:join(failureArtifacts,'failure.png')}).catch(()=>{});
  await writeFile(join(failureArtifacts,'failure.json'),JSON.stringify({error:String(error),markers,url:page?.url(),pageErrors:errors},null,2)).catch(()=>{});
  throw error;
 }finally{
  try{
   await browser?.close();
  }finally{
   try{
    if(server)await stopNativeSmokeServer(server);
   }finally{
    if(failureArtifacts!==scratch)await rm(scratch,{force:true,recursive:true});
   }
  }
 }
}

if(postgresUrl){
 const {withPostgresTestScope}=await import('./postgres-test-scope.mjs');
 await withPostgresTestScope(postgresUrl,qualifyOperatorAuth);
 console.log('native_operator_auth_postgres_scope=cleaned');
}else{
 await qualifyOperatorAuth();
}
