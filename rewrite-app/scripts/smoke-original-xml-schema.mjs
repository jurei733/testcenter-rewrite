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
const api = async (path, body, method = body === undefined ? "GET" : "POST", credential = token) => {
  const response = await fetch(`${baseUrl}${path}`, { method,
    headers: { ...(body === undefined ? {} : { "content-type": "application/json" }),
      ...(credential ? { authorization: `Bearer ${credential}` } : {}) },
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
  const { runtimeConfig } = await api("/diagnostics/config");
  assert.equal(runtimeConfig.xmlSchema.profile, "original-19");
  assert.equal(runtimeConfig.xmlSchema.validatedByXsd, true);
  assert.equal(runtimeConfig.operatorAuthRequired, true);
  browser = await chromium.launch({ headless: process.env.CI === "true" && process.env.UI_SMOKE_HEADFUL !== "true" });
  for (const [fixture, width, height] of [["desktop", 1280, 720], ["mobile", 390, 844]]) {
    const workspaceKey = `xsd-${fixture}`;
    const displayName = `Owned XSD ${fixture}`;
    const path = `/api/v1/tenants/demo-tenant/workspaces/${workspaceKey}`;
    await api("/api/v1/tenants/demo-tenant/workspaces", { workspaceKey, displayName });
    const username = `xsd-writer-${fixture}`;
    const initialPassword = "Owned-initial-xsd-password-9!";
    const password = "Changed-owned-xsd-password-9!";
    await api("/api/v1/admin/users", { username, password: initialPassword, roleAssignments: [
      { role: "workspace_admin", tenantKey: "demo-tenant", workspaceKey, accessMode: "read_write" }
    ] });
    const operator = await api("/api/v1/admin/auth/sign-in", { username, password: initialPassword });
    await api("/api/v1/admin/auth/password", { password }, "POST", operator.sessionToken);

    const context = await browser.newContext({ viewport: { width, height }, locale: "de-DE" });
    const page = await context.newPage(); const errors = [];
    page.on("pageerror", error => errors.push(String(error)));
    await page.goto(`${baseUrl}/app/ops?ui=original`, { waitUntil: "domcontentloaded" });
    await page.locator("#adminUsername").fill(username);
    await page.locator("#adminPassword").fill(password);
    const signed = page.waitForResponse(response => response.request().method() === "POST" &&
      new URL(response.url()).pathname === "/api/v1/admin/auth/sign-in");
    await page.locator("#adminSignInButton").click();
    const session = await signed;
    assert.equal(session.status(), 200);
    const browserToken = (await session.json()).sessionToken;
    assert.ok(browserToken && browserToken !== token && browserToken !== operator.sessionToken);
    await page.waitForURL(url => url.pathname === "/app/operator-start");
    await page.locator(`[data-cy="workspace-card-${displayName}"] button`).click();
    const filesView = page.locator('#originalWorkspaceFiles[aria-busy="false"]');
    await filesView.waitFor();
    const route = /^\/app\/admin\/([1-9][0-9]*)\/files$/u.exec(new URL(page.url()).pathname);
    assert.ok(route, "The native workspace card must open its actual numeric Files route.");

    const schemaSource = (id, withSchema) => `<SysCheck xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" ${withSchema ? 'xsi:noNamespaceSchemaLocation="https://w3id.org/iqb/spec/testcenter-syscheck-xml/18.0"' : ""}><Metadata><Id>${id}</Id><Label>Owned strict browser check</Label></Metadata><Config skipnetwork="true"><Q id="feedback" type="string" prompt="Feedback"/></Config></SysCheck>`;
    const missingReference = "File has no link to XSD-schema. Expected a schema URL like `https://w3id.org/iqb/spec/testcenter-syscheck-xml/<version>` with major version 18 to 18.";
    const nativeUpload = async (name, source, status, expectedError = missingReference) => {
      const sent = page.waitForResponse(response => response.request().method() === "POST" &&
        new URL(response.url()).pathname === `/workspace/${route[1]}/file`);
      await filesView.locator('[data-cy="upload-file-select"]').setInputFiles({
        name, mimeType: "application/xml", buffer: Buffer.from(source)
      });
      const response = await sent;
      const report = await response.json();
      assert.equal(response.status(), status, JSON.stringify(report));
      assert.equal(await response.request().headerValue("AuthToken"), browserToken);
      assert.match(await response.request().headerValue("Content-Type"), /^multipart\/form-data; boundary=/u);
      assert.deepEqual(Object.keys(report), [name]);
      const dialog = page.locator('[data-cy="upload-report"]');
      const disposition = status === 207 ? "Abgelehnt" : "Erfolgreich hochgeladen";
      await dialog.getByText(`${name} - ${disposition}`, { exact: true }).waitFor();
      if (status === 207) {
        const messages = [expectedError].flat();
        assert.deepEqual(report[name].error, messages);
        for (const message of messages) {
          await dialog.getByText(message.replaceAll("`", "").trim(), { exact: true }).waitFor();
        }
      } else {
        assert.deepEqual(report[name].error ?? [], []);
      }
      await page.locator('[data-cy="close-upload-report"]').click();
      await dialog.waitFor({ state: "detached" });
    };
    const nativeBefore = await api(`${path}/files`);
    const nativeHistoryBefore = await api(`${path}/activity-events?limit=500`);
    await nativeUpload("MISSING.SCHEMA.xml", schemaSource("MISSING.SCHEMA", false), 207);
    await nativeUpload("VERSION.xml", schemaSource("VERSION", true).replace("/18.0", "/16.0"), 207,
      "XSD schema version `16.0` of `testcenter-syscheck-xml` is not supported. Supported major versions: 18 to 18.");
    await nativeUpload("TYPE.xml", schemaSource("TYPE", true).replace("testcenter-syscheck-xml/18.0", "unit-xml/17.6"), 207, [
      "Different xsd root-tag. Expected: `Unit` ",
      "Error [1845] in line 2: Element 'SysCheck': No matching global declaration available for the validation root."
    ]);
    await nativeUpload("REFERENCES.xml", '<Unit xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" ' +
      'xsi:noNamespaceSchemaLocation="legacy.xsd"><Metadata><Id>REFERENCES</Id></Metadata>' +
      '<DefinitionRef player="example@1.0">Missing.voud</DefinitionRef></Unit>', 207, [
      "XSD schema URL could not be resolved. Expected a schema URL like `https://w3id.org/iqb/spec/unit-xml/<version>` with major version 17 to 17.",
      "Resource `Missing.voud` not found"
    ]);
    await nativeUpload("STRUCTURE.xml", schemaSource("INVALID.SCHEMA", true)
      .replace("<Metadata>", "\n<private-marker>").replace("</Metadata>", "</private-marker>"), 207,
      "Error [1871] in line 2: This element is not expected. Expected is ( Metadata ).");
    await nativeUpload("DUPLICATE.xml", schemaSource("INVALID.SCHEMA", true)
      .replace("</Config>", '\n<Q id="feedback" type="string" prompt="Other"/></Config>'), 207,
      "Error [1877] in line 2: Element 'Q': Duplicate key-sequence in unique identity-constraint 'UniqueQuestionId'.");
    assert.deepEqual(await api(`${path}/files`), nativeBefore);
    assert.deepEqual(await api(`${path}/activity-events?limit=500`), nativeHistoryBefore);
    console.log(`strict_schema_reports=${fixture}:version-type-and-missing-definition:passed`);
    await nativeUpload("VALID.SCHEMA.xml", schemaSource("VALID.SCHEMA", true), 201);
    await filesView.locator("mat-row").filter({ hasText: "VALID.SCHEMA.xml" }).waitFor();
    const accepted = (await api(`${path}/files`)).items.find(item => item.fileName === "SysCheck/VALID.SCHEMA.xml");
    assert.ok(accepted, "The successful native upload must appear in this workspace's catalog.");
    const fileId = accepted.sourcePackageId;
    const { sourcePackageDetail: stored } = await api(`${path}/source-packages/${fileId}`);
    assert.equal(stored.sourcePackage.status, "accepted");
    assert.ok(stored.importJobs.some(item => item.status === "completed"));
    assert.deepEqual(stored.contentReleases, []);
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
    assert.equal(replaced.replacementSourcePackage.fileName,'SysCheck/VALID.SCHEMA.xml');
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
    assert.equal(firstUpload.stagedContentRelease,null);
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
} finally {
  await browser?.close(); server.kill("SIGTERM");
  await Promise.race([new Promise(done => server.once("exit", done)), delay(5_000)]);
  if (server.exitCode === null) server.kill("SIGKILL");
}
