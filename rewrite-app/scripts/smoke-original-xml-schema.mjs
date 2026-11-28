import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { access, mkdtemp } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { chromium } from "playwright";

const frontendRoot = resolve(process.env.UI_SMOKE_FRONTEND_ROOT || ".");
await access(join(frontendRoot, "dist/apps/web/browser/index.html"));
const root = await mkdtemp(join(tmpdir(), "testcenter-original-xsd-browser-"));
console.log(`owned_artifacts=${root}`);
const serverModule = pathToFileURL(resolve("apps/api/dist/apps/api/src/index.js")).href;
// The child binds port zero itself; closing a temporary allocator first races
// Chromium/parallel gates for that ephemeral port. Keep the real API factory.
const server = spawn(process.execPath, ["--input-type=module", "-e", `
  import { createProductionApiServer } from ${JSON.stringify(serverModule)};
  const server = await createProductionApiServer();
  server.listen(0, "127.0.0.1", () => process.send({ port: server.address().port }));
  process.once("SIGTERM", () => server.close(() => process.exit(0)));
`], {
  cwd: frontendRoot, stdio: ["ignore", "ignore", "inherit", "ipc"],
  env: { ...process.env, PORT: "4310", FIRST_SLICE_STORE: "sqlite",
    FIRST_SLICE_SQLITE_FILE: join(root, "store.sqlite"), FIRST_SLICE_BOOTSTRAP_DEMO: "true",
    FIRST_SLICE_OPERATOR_AUTH_REQUIRED: "true", FIRST_SLICE_XML_SCHEMA_PROFILE: "original-19",
    FIRST_SLICE_XML_SCHEMA_CACHE: resolve(process.env.FIRST_SLICE_XML_SCHEMA_CACHE || ".data/original-xml-schemas"),
    FIRST_SLICE_XML_SCHEMA_DOWNLOAD: "false" }
});
let browser, token, baseUrl;
const api = async (path, body, method = body === undefined ? "GET" : "POST") => {
  const response = await fetch(`${baseUrl}${path}`, { method,
    headers: { ...(body === undefined ? {} : { "content-type": "application/json" }),
      ...(token ? { authorization: `Bearer ${token}` } : {}) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  assert.ok(response.ok, `${method} ${path}: ${response.status}`);
  return response.json();
};
try {
  const port = await new Promise((done, reject) => {
    const timeout = setTimeout(() => reject(Error("Owned strict-XSD API did not become ready.")), 20_000);
    server.once("error", error => { clearTimeout(timeout); reject(error); });
    server.once("exit", () => { clearTimeout(timeout); reject(Error("Owned strict-XSD API exited before readiness.")); });
    server.once("message", message => {
      clearTimeout(timeout);
      if (!Number.isInteger(message?.port) || message.port < 1) reject(Error("Invalid owned API address."));
      else done(message.port);
    });
  });
  baseUrl = `http://127.0.0.1:${port}`;
  assert.equal((await fetch(`${baseUrl}/readyz`)).status, 200);
  token = (await api("/api/v1/admin/auth/sign-in", { username: "demo-admin", password: "demo-admin-password" })).sessionToken;
  browser = await chromium.launch({ headless: process.env.CI === "true" && process.env.UI_SMOKE_HEADFUL !== "true" });
  for (const ui of ["rewrite", "original"]) {
    for (const [screen, width, height] of [["desktop", 1280, 720], ["mobile", 390, 844]]) {
      const fixture = `${ui}-${screen}`;
      const workspaceKey = `xsd-${fixture}`;
      const path = `/api/v1/tenants/demo-tenant/workspaces/${workspaceKey}`;
      await api("/api/v1/tenants/demo-tenant/workspaces", { workspaceKey, displayName: `Owned XSD ${fixture}` });
      const context = await browser.newContext({ viewport: { width, height } });
      const page = await context.newPage(); const errors = [];
      page.on("pageerror", error => errors.push(String(error)));
      await page.goto(`${baseUrl}/app/ops?ui=${ui}`, { waitUntil: "networkidle" });
      await page.locator("#adminUsername").fill("demo-admin");
      await page.locator("#adminPassword").fill("demo-admin-password");
      await page.locator("#adminSignInButton").click();
      if (ui === "original") {
        await page.waitForURL(url => url.pathname === "/app/operator-start");
        const restoredSession = page.waitForResponse(response =>
          new URL(response.url()).pathname === "/api/v1/admin/auth/current-session"
        );
        await page.goto(`${baseUrl}/app/workspace?ui=original`, { waitUntil: "domcontentloaded" });
        assert.equal((await restoredSession).status(), 200);
      } else {
        await page.locator("#adminSignOutButton").waitFor();
        await page.locator('[data-view-nav="workspace"]').click();
      }
      await page.locator("#tenantKey").fill("demo-tenant"); await page.locator("#tenantKey").dispatchEvent("change");
      await page.locator("#workspaceKey").fill(workspaceKey); await page.locator("#workspaceKey").dispatchEvent("change");
      await page.locator('[data-view-nav="content"]').click();
      if(ui==='rewrite') await page.locator("#xmlSchemaProfileSummary").filter({hasText:"Original Testcenter 19: XSD reference and schema validation required"}).waitFor();
      else await page.locator('#originalWorkspaceFiles[aria-busy="false"]').waitFor();
      assert.equal(await page.locator("html").getAttribute("data-interface-mode"), ui);
      const schemaSource = (id, withSchema) => `<SysCheck xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" ${withSchema ? 'xsi:noNamespaceSchemaLocation="https://w3id.org/iqb/spec/testcenter-syscheck-xml/18.0"' : ""}><Metadata><Id>${id}</Id><Label>Owned strict browser check</Label></Metadata><Config skipnetwork="true"><Q id="feedback" type="string" prompt="Feedback"/></Config></SysCheck>`;
      const uploadFromUi = async (name, source) => {
        await page.locator("#sourceFileName").fill(name); await page.locator("#sourceFileName").dispatchEvent("change");
        await page.locator("#sourceMediaType").fill("application/xml"); await page.locator("#sourceMediaType").dispatchEvent("change");
        await page.locator("#sourceDocument").fill(source); await page.locator("#sourceDocument").dispatchEvent("change");
        const created = page.waitForResponse(response => response.url().endsWith(`${path}/source-packages`) && response.request().method() === "POST");
        await page.locator("#createSourcePackageButton").click();
        const upload = await created; assert.equal(upload.status(), 201);
        const id = (await upload.json()).sourcePackage.sourcePackageId;
        await page.waitForFunction(expected => document.querySelector("#sourcePackageId")?.value === expected, id);
        const imported = page.waitForResponse(response => response.url().endsWith(`${path}/import-jobs`) && response.request().method() === "POST");
        await page.locator("#createImportJobButton").click();
        const result = await imported; assert.equal(result.status(), 201);
        return result.json();
      };
      let accepted;
      if(ui==='rewrite') {
        const rejected = await uploadFromUi("MISSING.SCHEMA.xml",schemaSource("MISSING.SCHEMA",false));
        assert.equal(rejected.importJob.status,"failed");assert.equal(rejected.stagedContentRelease,null);
        assert.ok(rejected.importJob.diagnostics.some(item=>item.code==="testcenter_xml_schema_reference_missing"));
        await page.getByText("Original Testcenter SysCheck requires an XSD reference.",{exact:true}).first().waitFor();
        accepted=await uploadFromUi("VALID.SCHEMA.xml",schemaSource("VALID.SCHEMA",true));
        const rejectedStored=await api(`${path}/source-packages/${rejected.importJob.sourcePackageId}`);
        assert.equal(rejectedStored.sourcePackageDetail.sourcePackage.status,"rejected");
      } else {
        const nativeUpload=async(name,source,status)=>{
          const sent=page.waitForResponse(response=>response.url().endsWith(`${path}/files`) && response.request().method()==='POST');
          await page.locator('[data-cy="upload-file-select"]').setInputFiles({name,mimeType:'application/xml',buffer:Buffer.from(source)});
          const response=await sent;assert.equal(response.status(),status);
          await page.locator('[data-cy="close-upload-report"]').waitFor();
          const result=await response.json();
          await page.locator('[data-cy="upload-report"]').getByText(name,{exact:true}).waitFor();
          if(status>=400)await page.locator('[data-cy="upload-report"]').getByText('Original Testcenter SysCheck requires an XSD reference.',{exact:true}).waitFor();
          await page.locator('[data-cy="close-upload-report"]').click();return result;
        };
        const nativeBefore=await api(`${path}/files`),nativeHistoryBefore=await api(`${path}/activity-events?limit=500`);
        const invalid=await nativeUpload('MISSING.SCHEMA.xml',schemaSource('MISSING.SCHEMA',false),400);
        assert.equal(invalid.error,'workspace_file_validation_failed');
        assert.ok(invalid.details.diagnostics.some(item=>item.code==='testcenter_xml_schema_reference_missing'));
        assert.deepEqual(await api(`${path}/files`),nativeBefore);assert.deepEqual(await api(`${path}/activity-events?limit=500`),nativeHistoryBefore);
        accepted=await nativeUpload('VALID.SCHEMA.xml',schemaSource('VALID.SCHEMA',true),201);
        assert.equal(accepted.sourcePackage.fileName,'SysCheck/VALID.SCHEMA.xml');
        await page.locator('mat-row').filter({hasText:'VALID.SCHEMA.xml'}).waitFor();
      }
      assert.equal(accepted.importJob.status,'completed',JSON.stringify(accepted.importJob.diagnostics));
      assert.equal(accepted.stagedContentRelease,null);
      const stored=await api(`${path}/source-packages/${accepted.importJob.sourcePackageId}`);
      assert.equal(stored.sourcePackageDetail.sourcePackage.status,'accepted');
      const fileId = accepted.importJob.sourcePackageId;
      const fileRoute = `${path}/files/${fileId}/replacements`;
      const catalogBefore = await api(`${path}/files`);
      const historyBefore = await api(`${path}/activity-events?limit=500`);
      const invalidReplacement = await fetch(`${baseUrl}${fileRoute}`, {method:"POST",
        headers:{authorization:`Bearer ${token}`,"content-type":"application/json"},
        body:JSON.stringify({mediaType:"application/xml",sourceDocument:schemaSource("VALID.SCHEMA",false)})});
      assert.equal(invalidReplacement.status,400);
      const invalidBody = await invalidReplacement.json();
      assert.equal(invalidBody.error,"workspace_file_validation_failed");
      assert.ok(invalidBody.details.diagnostics.some(item=>item.code==="testcenter_xml_schema_reference_missing"));
      assert.deepEqual(await api(`${path}/files`),catalogBefore);
      assert.deepEqual(await api(`${path}/activity-events?limit=500`),historyBefore);
      const replacementSource = schemaSource("VALID.SCHEMA",true).replace("Owned strict browser check","Protected replacement Ω");
      const replacementBytes = Buffer.concat([Buffer.from([255,254]),
        Buffer.from('<?xml version="1.0" encoding="UTF-16"?>'+replacementSource,'utf16le')]);
      const replaced = await api(fileRoute,{mediaType:"application/xml",sourceDocument:'data:application/xml;base64,'+replacementBytes.toString('base64')});
      assert.equal(replaced.importJob.status,"completed",JSON.stringify(replaced.importJob.diagnostics));
      assert.equal(replaced.replacementSourcePackage.fileName,ui==='original'?'SysCheck/VALID.SCHEMA.xml':'VALID.SCHEMA.xml');
      assert.equal((await api(`${path}/files`)).items.find(item=>item.sourcePackageId===replaced.replacementSourcePackage.sourcePackageId).metadata.label,"Protected replacement Ω");
      const currentDownload = await fetch(`${baseUrl}${path}/source-packages/${replaced.replacementSourcePackage.sourcePackageId}/download`,{headers:{authorization:`Bearer ${token}`}});
      assert.equal(currentDownload.status,200);assert.deepEqual(Buffer.from(await currentDownload.arrayBuffer()),replacementBytes);
      const historical = await fetch(`${baseUrl}${path}/source-packages/${fileId}/download`,{headers:{authorization:`Bearer ${token}`}});
      assert.equal(historical.status,200);assert.equal(await historical.text(),schemaSource("VALID.SCHEMA",true));
      const beforeUpload = await api(`${path}/files`), beforeUploadHistory = await api(`${path}/activity-events?limit=500`);
      const invalidUpload = await fetch(`${baseUrl}${path}/files`,{method:'POST',
        headers:{authorization:`Bearer ${token}`,'content-type':'application/json'},
        body:JSON.stringify({fileName:'FIRST.SCHEMA.xml',mediaType:'application/xml',sourceDocument:schemaSource('FIRST.SCHEMA',false)})});
      assert.equal(invalidUpload.status,400);
      assert.ok((await invalidUpload.json()).details.diagnostics.some(item=>item.code==='testcenter_xml_schema_reference_missing'));
      assert.deepEqual(await api(`${path}/files`),beforeUpload);assert.deepEqual(await api(`${path}/activity-events?limit=500`),beforeUploadHistory);
      const firstBytes = Buffer.concat([Buffer.from([255,254]),Buffer.from('<?xml version="1.0" encoding="UTF-16"?>'+schemaSource('FIRST.SCHEMA',true),'utf16le')]);
      const firstBody = {fileName:'FIRST.SCHEMA.xml',mediaType:'application/xml',sourceDocument:'data:application/xml;base64,'+firstBytes.toString('base64')};
      const firstUpload = await api(`${path}/files`,firstBody);
      assert.equal(firstUpload.replacedSourcePackageId,null);assert.equal(firstUpload.sourcePackage.fileName,'SysCheck/FIRST.SCHEMA.xml');
      assert.equal(firstUpload.importJob.status,'completed',JSON.stringify(firstUpload.importJob.diagnostics));
      const sameName = await api(`${path}/files`,firstBody);
      assert.equal(sameName.replacedSourcePackageId,firstUpload.sourcePackage.sourcePackageId);assert.equal(sameName.importJob.status,'completed');
      for(const id of [firstUpload.sourcePackage.sourcePackageId,sameName.sourcePackage.sourcePackageId]) {
        const bytes = await fetch(`${baseUrl}${path}/files/${id}/download`,{headers:{authorization:`Bearer ${token}`}});
        assert.equal(bytes.status,200);assert.deepEqual(Buffer.from(await bytes.arrayBuffer()),firstBytes);
        assert.ok(bytes.headers.get('content-disposition').includes('FIRST.SCHEMA.xml'));
      }
      console.log(`strict_first_upload=${fixture}:passed`);
      console.log(`strict_file_replacement=${fixture}:passed`);
      await page.screenshot({ path: join(root, `strict-xsd-${fixture}.png`), fullPage: true });
      assert.deepEqual(errors, []); await context.close();
      console.log(`strict_xsd=${fixture}:passed`);
    }
  }
} finally {
  await browser?.close(); server.kill("SIGTERM");
  await Promise.race([new Promise(done => server.once("exit", done)), delay(5_000)]);
  if (server.exitCode === null) server.kill("SIGKILL");
}
