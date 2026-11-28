import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createFirstSliceServices } from "@testcenter-rewrite-app/application";
import { createSqliteFirstSliceStorage } from "@testcenter-rewrite-app/sqlite-store";
import { prepareOriginalXmlSchemaValidator } from "../packages/application/dist/packages/application/src/original-xml-schema.js";
import { localDemoSourcePackage } from "../apps/api/dist/apps/api/src/local-demo-bootstrap.js";

const sessionKey = "testcenter-native-monitor-session";
const loginName = "ui-native-direct-login";
const codedLoginName = "ui-native-direct-code";
const code = "642";
const bookletName = "OWNED.DIRECT";
const unitName = "OWNED.DIRECT.UNIT";
const wire = (response, method, path) =>
  response.request().method() === method && new URL(response.url()).pathname === path;

async function seedOriginalRoster(file, schemaCache, rejectedLoginName) {
  const originalXmlSchemaValidator = await prepareOriginalXmlSchemaValidator(schemaCache, false);
  const storage = createSqliteFirstSliceStorage(file);
  try {
    const services = createFirstSliceServices({
      repository: storage.repository, xmlSchemaProfile: "original-19", originalXmlSchemaValidator
    });
    const scope = { tenantKey: "owned-original-hash", workspaceKey: "owned-direct-login" };
    await services.platform.createTenant({ tenantKey: scope.tenantKey, displayName: "Owned hash tenant" });
    await services.platform.createWorkspace({ ...scope, displayName: "Owned direct login" });
    const xml = (tag, schema, body) => `<${tag} xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:noNamespaceSchemaLocation="https://w3id.org/iqb/spec/${schema}">${body}</${tag}>`;
    const upload = (fileName, sourceDocument, mediaType = "application/xml") =>
      services.contentIntake.uploadWorkspaceFile({ ...scope, fileName, sourceDocument, mediaType });
    const [{ playerKey, html }] = JSON.parse(localDemoSourcePackage.sourceDocument).playerEntries;
    await upload("testcenter-demo-player-1.0.html", html, "text/html");
    await upload("owned-direct-unit.xml", xml("Unit", "unit-xml/17.6",
      `<Metadata><Id>${unitName}</Id><Label>Owned direct unit</Label></Metadata><Definition player="${playerKey}">Owned direct task</Definition>`));
    await upload("owned-direct-booklet.xml", xml("Booklet", "testcenter-booklet-xml/18.0",
      `<Metadata><Id>${bookletName}</Id><Label>Owned direct booklet</Label></Metadata><Units><Unit id="${unitName}" label="Owned direct unit"/></Units>`));
    await services.workspaceAdminRead.importParticipantRoster({ ...scope, rosterText: xml("Testtakers", "testcenter-testtaker-xml/18.0",
      `<Metadata/><Group id="OWNED.DIRECT.ROSTER" label="Owned Direct Roster">
        <Login name="${loginName}" mode="run-hot-return"><Booklet>${bookletName}</Booklet></Login>
        <Login name="${codedLoginName}" mode="run-hot-return"><Booklet codes="${code}">${bookletName}</Booklet></Login>
      </Group>`) });
    await services.workspaceAdminRead.importParticipantRoster({ ...scope,
      rosterText: `loginKey,groupKey,displayName\n${rejectedLoginName},group:canonical,Canonical-only participant` });
  } finally {
    await storage.shutdown();
  }
}

export async function runOriginalHashDirectLoginSmoke({ browser, frontendRoot, rejectedLoginName, protectCode, logStep }) {
  const root = await mkdtemp(join(tmpdir(), "testcenter-owned-original-hash-"));
  const file = join(root, "smoke.sqlite");
  const schemaCache = resolve(process.env.FIRST_SLICE_XML_SCHEMA_CACHE || ".data/original-xml-schemas");
  let server;
  try {
    await seedOriginalRoster(file, schemaCache, rejectedLoginName);
    const environment = {
      FIRST_SLICE_STORE: "sqlite", FIRST_SLICE_SQLITE_FILE: file,
      FIRST_SLICE_XML_SCHEMA_PROFILE: "original-19", FIRST_SLICE_XML_SCHEMA_CACHE: schemaCache,
      FIRST_SLICE_XML_SCHEMA_DOWNLOAD: "false", FIRST_SLICE_BOOTSTRAP_DEMO: "false",
      REQUIRE_LOGIN_PASSWORD: "false"
    };
    const previous = new Map(Object.keys(environment).map(key => [key, process.env[key]]));
    const cwd = process.cwd();
    try {
      // The production API resolves its web bundle relative to the startup directory.
      if (frontendRoot) process.chdir(frontendRoot);
      const { createProductionApiServer } = await import("../apps/api/dist/apps/api/src/index.js");
      Object.assign(process.env, environment);
      server = await createProductionApiServer();
    } finally {
      if (frontendRoot) process.chdir(cwd);
      for (const [key, value] of previous) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    }
    await new Promise((ready, reject) => server.once("error", reject).listen(0, "127.0.0.1", ready));
    const baseUrl = `http://127.0.0.1:${server.address().port}`;
    await exerciseOriginalHashLogin({ browser, baseUrl, rejectedLoginName, protectCode, logStep });
  } finally {
    if (server) {
      await new Promise((done, reject) => {
        server.close(error => error ? reject(error) : done());
        server.closeAllConnections();
      });
    }
    await rm(root, { recursive: true, force: true });
  }
}

async function exerciseOriginalHashLogin({ browser, baseUrl, rejectedLoginName, protectCode, logStep }) {
  const context = await browser.newContext();
  const page = await context.newPage();
  const canonicalSignIns = [];
  const testStarts = [];
  page.on("request", request => {
    const path = new URL(request.url()).pathname;
    if (path === "/api/v1/participant/auth/sign-in") canonicalSignIns.push(request);
    if (path === "/test" && request.method() === "PUT") testStarts.push(request);
  });
  const directLogin = async name => {
    const [response] = await Promise.all([
      page.waitForResponse(result => wire(result, "PUT", "/session/login")),
      page.goto(`${baseUrl}/#/${encodeURIComponent(name)}`, { waitUntil: "domcontentloaded" })
    ]);
    assert.deepEqual(response.request().postDataJSON(), { name });
    assert.equal(await response.request().headerValue("AuthToken"), null);
    return response;
  };
  const startResponse = () => page.waitForResponse(response => wire(response, "PUT", "/test"));
  const expectTest = async (response, actor) => {
    assert.equal(response.status(), 201);
    assert.deepEqual(response.request().postDataJSON(), { bookletName });
    assert.ok((await response.request().headerValue("AuthToken")) === actor.token);
    const testNumber = await response.text();
    assert.match(testNumber, /^[1-9]\d*$/);
    await page.waitForURL(url => url.pathname.startsWith(`/app/native-test/${testNumber}/`) &&
      url.search === "" && url.hash === "");
    return testNumber;
  };
  try {
    logStep("original-hash-direct-login");
    const plainStart = startResponse();
    void plainStart.catch(() => {});
    const plainLogin = await directLogin(loginName);
    assert.equal(plainLogin.status(), 200);
    const plainActor = await plainLogin.json();
    assert.equal(plainActor.loginName, loginName);
    assert.deepEqual(plainActor.flags, []);
    assert.deepEqual(plainActor.access.test, [bookletName]);
    const plainTest = await expectTest(await plainStart, plainActor);
    assert.ok(await page.evaluate(key => localStorage.getItem(key), sessionKey) === plainActor.token);
    logStep("original-hash-direct-login-passed");

    logStep("original-hash-direct-code");
    const codedLogin = await directLogin(codedLoginName);
    assert.equal(codedLogin.status(), 200);
    const loginActor = await codedLogin.json();
    assert.equal(loginActor.loginName, codedLoginName);
    assert.deepEqual(loginActor.flags, ["codeRequired"]);
    assert.deepEqual(loginActor.claims, {});
    const input = page.getByRole("textbox", { name: "Code", exact: true });
    await input.waitFor();
    await page.waitForURL(url => url.pathname === "/app/native-start" && url.search === "" && url.hash === "");
    assert.equal(testStarts.length, 1, "The direct code link must wait for the participant code before opening a test.");

    // The old Person and the new pre-code Login have distinct native roles.
    const preCodeStart = await context.request.put(`${baseUrl}/test`, {
      headers: { AuthToken: loginActor.token }, data: { bookletName }
    });
    assert.equal(preCodeStart.status(), 403);
    const priorPersonAsLogin = await context.request.put(`${baseUrl}/session/person`, {
      headers: { AuthToken: plainActor.token }, data: { code }
    });
    assert.equal(priorPersonAsLogin.status(), 403);

    await input.fill(code);
    const [codeRequest, personResponse, codedStart] = await Promise.all([
      page.waitForResponse(response => wire(response, "PUT", "/session/person")),
      page.waitForResponse(response => wire(response, "PUT", protectCode ? "/session" : "/session/person")),
      startResponse(),
      page.getByRole("button", { name: "Anmelden", exact: true }).click()
    ]);
    assert.equal(personResponse.status(), 200);
    assert.equal(codeRequest.status(), protectCode ? 400 : 200);
    assert.deepEqual(codeRequest.request().postDataJSON(), { code });
    assert.ok((await codeRequest.request().headerValue("AuthToken")) === loginActor.token);
    assert.ok((await personResponse.request().headerValue("AuthToken")) === loginActor.token);
    const codedActor = await personResponse.json();
    assert.equal(codedActor.loginName, codedLoginName);
    assert.deepEqual(codedActor.access.test, [bookletName]);
    assert.ok(codedActor.token !== plainActor.token && codedActor.token !== loginActor.token);
    const codedTest = await expectTest(codedStart, codedActor);
    assert.notEqual(codedTest, plainTest);
    const priorTest = await context.request.get(`${baseUrl}/test/${plainTest}`, {
      headers: { AuthToken: codedActor.token }
    });
    assert.equal(priorTest.status(), 403);
    assert.equal(canonicalSignIns.length, 0);
    logStep("original-hash-direct-code-and-role-boundaries-passed");

    logStep("original-hash-direct-error");
    await page.evaluate(key => localStorage.removeItem(key), sessionKey);
    const rejectedLogin = await directLogin(rejectedLoginName);
    assert.equal(rejectedLogin.status(), 400);
    assert.match(await rejectedLogin.text(), /No Login for .* with this password\./);
    const errorId = rejectedLogin.headers()["error-id"];
    assert.match(errorId, /^error-/);
    await page.waitForURL(url => url.pathname === "/app/native-start/direct" &&
      url.searchParams.get("name") === rejectedLoginName && url.hash === "");
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("heading", { name: "Fehlerhafte Daten", exact: true }).waitFor();
    await dialog.getByText(errorId, { exact: false }).first().waitFor();
    await Promise.all([
      page.waitForURL(url => url.pathname === "/app/native-start" && url.search === "" && url.hash === ""),
      dialog.getByRole("button", { name: "Schließen und neu laden" }).click()
    ]);
    await page.getByRole("textbox", { name: "Anmeldename", exact: true }).waitFor();
    assert.equal(await page.evaluate(key => localStorage.getItem(key), sessionKey), null);
    assert.equal(canonicalSignIns.length, 0);
    logStep("original-hash-direct-error-passed");
  } finally {
    await context.close();
  }
}
