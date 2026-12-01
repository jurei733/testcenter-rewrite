import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {withWorkspaceZipFileInput} from './workspace-zip-fixture.mjs';

const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const filesReady = page => page.locator('#originalWorkspaceFiles[aria-busy=false]');

export async function openNativeZipWorkspace({browser, base, out, fixture, credentials, contexts, errors, wire}) {
  const context = await browser.newContext({viewport:{width:1280,height:900},locale:'de-DE',timezoneId:'Europe/Berlin'});
  contexts.push(context);
  const page = await context.newPage();
  page.setDefaultTimeout(25_000);
  page.on('pageerror', error => errors.push(String(error)));
  await page.goto(base+'/app/ops?ui=original');
  await page.locator('#adminUsername').fill(credentials.username);
  await page.locator('#adminPassword').fill(credentials.password);
  const signed = page.waitForResponse(response => response.request().method()==='POST' &&
    new URL(response.url()).pathname==='/api/v1/admin/auth/sign-in');
  void signed.catch(() => {});
  await page.locator('#adminSignInButton').click();
  const session = await signed;
  assert.equal(session.status(), 200);
  const {sessionToken:token} = await session.json();
  assert.ok(token);
  await page.waitForURL(url => url.pathname==='/app/operator-start');
  await page.locator('[data-cy="workspace-card-'+fixture.workspaceLabel+'"] button').click();
  await filesReady(page).waitFor();
  const matched = /^\/app\/admin\/([1-9][0-9]*)\/files$/.exec(new URL(page.url()).pathname);
  assert.ok(matched, 'The Starter opens the native numeric workspace.');
  const number = matched[1];
  const path = '/workspace/'+number+'/file';
  const catalogPath = '/api/v1/tenants/'+fixture.scope.tenantKey+'/workspaces/'+fixture.scope.workspaceKey+'/files';
  const catalog = async () => {
    const reply = await context.request.get(base+catalogPath,{headers:{Authorization:'Bearer '+token}});
    assert.equal(reply.status(), 200);
    return reply.json();
  };
  const upload = (name, bytes, status) => withWorkspaceZipFileInput(out, name, bytes, async file => {
    const started = Date.now();
    const pending = page.waitForResponse(reply => new URL(reply.url()).pathname===path &&
      reply.request().method()==='POST', {timeout:90_000});
    void pending.catch(() => {});
    await page.locator('[data-cy=upload-file-select]').setInputFiles(file);
    const reply = await pending;
    assert.equal(reply.status(), status);
    const request = reply.request();
    assert.equal(await request.headerValue('AuthToken'), token);
    assert.match(await request.headerValue('content-type'), /^multipart\/form-data; boundary=/);
    wire.push({method:'POST',path,name,status,elapsedMs:Date.now()-started,archiveBytes:bytes.length,archiveSha256:hash(bytes)});
    await filesReady(page).waitFor();
    await page.locator('[data-cy=close-upload-report]').waitFor();
    return status>=400 ? reply.text() : reply.json();
  });
  return {context,page,number,token,catalog,upload};
}

export function attemptNativeZipUpload(session, base, {number=session.number, authenticated=true, bytes}) {
  return session.context.request.post(base+'/workspace/'+number+'/file',{
    headers:authenticated ? {AuthToken:session.token} : {},
    multipart:{'fileforvo[]':{name:'forbidden.zip',mimeType:'application/zip',buffer:bytes},ws:'workspace'}
  });
}
