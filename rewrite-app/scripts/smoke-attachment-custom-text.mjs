import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { access, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";
import { PDFDocument } from "pdf-lib";
import QRCode from "qrcode";
import ts from "typescript";
import { createSmokeRouteFailureGate } from "./smoke-route-failure-gate.mjs";
import { raceWithSmokeDeadline } from "./smoke-deadline.mjs";
import { stopNativeSmokeServer } from "./native-monitor-smoke-io.mjs";

// Own the normal Original XML intake, grants and attachment slots in isolated SQLite.
const frontend = resolve(process.env.UI_SMOKE_FRONTEND_ROOT || ".");
await access(join(frontend, "dist/apps/web/browser/index.html"));
const scratch = await mkdtemp(join(tmpdir(), "owned-native-attachment-text-"));
const artifacts = process.env.UI_SMOKE_ARTIFACT_DIR ? resolve(process.env.UI_SMOKE_ARTIFACT_DIR, "attachment-custom-text")
  : await mkdtemp(join(tmpdir(), "attachment-custom-text-results-"));
await mkdir(artifacts, { recursive: true });
console.log(`owned_artifacts=${artifacts}`);
const helpersSource = ts.transpileModule(await readFile(new URL("../apps/web/src/app/attachment-custom-texts.ts", import.meta.url), "utf8"), {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext }
}).outputText;
const { originalAttachmentTextFallbacks: defaults } = await import(`data:text/javascript;base64,${Buffer.from(helpersSource).toString("base64")}`);
const apiModule = pathToFileURL(resolve("apps/api/dist/apps/api/src/index.js")).href;
const serverOwner = new URL("./native-monitor-smoke-io.mjs", import.meta.url).href;
const server = spawn(process.execPath, ["--input-type=module", "-e", `
  import { createProductionApiServer } from ${JSON.stringify(apiModule)};
  import { bindNativeSmokeServerOwner } from ${JSON.stringify(serverOwner)};
  const server = await createProductionApiServer();
  bindNativeSmokeServerOwner(server);
  server.listen(0, '127.0.0.1', () => process.send({ port: server.address().port }));
`], { cwd: frontend, stdio: ["ignore", "ignore", "pipe", "ipc"], env: {
  ...process.env, FIRST_SLICE_STORE: "sqlite", FIRST_SLICE_SQLITE_FILE: join(scratch, "store.sqlite"),
  FIRST_SLICE_BOOTSTRAP_DEMO: "true", FIRST_SLICE_OPERATOR_AUTH_REQUIRED: "true",
  FIRST_SLICE_PROOF_OF_WORK_SCOPES: "", FIRST_SLICE_XML_SCHEMA_PROFILE: "original-19", REQUIRE_LOGIN_PASSWORD: "false"
} });
let serverLog = "";
server.stderr.on("data", value => { serverLog += value; });
const settlements = [], scopeTransitions = [], errors = [];
let browser, baseUrl, adminToken;
const participantPassword = "Owned attachment participant password";
const monitorPassword = "Owned attachment monitor password";
const book = "OWNED.ATTACH.BOOK";
const unit = "OWNED.ATTACH.UNIT";
const code = "own-suffix";
const tenant = "/api/v1/tenants/demo-tenant/workspaces";
const fillTexts = value => Object.fromEntries(Object.keys(defaults).map(key => [key, typeof value === "function" ? value(key) : value]));
const globalTexts = { ...fillTexts(key => "Global " + key), am_page_template_label: "Global %LOGIN%|%CODE%" };
const cases = [
  { name: "defaults", global: {}, local: {} },
  { name: "global", global: globalTexts, local: {} },
  { name: "empty-login", global: globalTexts, local: { ...fillTexts(""), am_page_template_label: "" } },
  { name: "padded-login", global: globalTexts, local: { ...fillTexts("  Eigene\nSeite Ω  "), am_page_template_label: "  %LOGIN%\n %CODE%  " } }
];
const peerCase = { name: "next-scope", local: { ...fillTexts(key => "Andere Gruppe " + key), am_page_template_label: "Andere Gruppe %LOGIN%" } };
const xml = (kind, schema, body) => `<${kind} xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:noNamespaceSchemaLocation="https://w3id.org/iqb/spec/${schema}">${body}</${kind}>`;
const escapeXml = text => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
const within = (work, message) => raceWithSmokeDeadline(work, 15000, () => { throw Error(message); });
const waitView = page => page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
const which = response => new URL(response.url());
const routeBase = group => "/app/attachment-manager/" + encodeURIComponent(group);
const targetPath = (row, action) => "/attachment/" + encodeURIComponent(row.attachmentId) + "/" + action;
const attachmentOverview = page => page.locator("app-native-attachment-overview");

async function jsonRequest(path, { method = "GET", body, headers = {}, status = 200 } = {}) {
  const response = await fetch(baseUrl + path, { method, headers: {
    ...(body === undefined ? {} : { "content-type": "application/json" }), ...headers
  }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  const data = await response.text();
  assert.equal(response.status, status, `${method} ${path}: ${data.slice(0, 1000)}`);
  return response.headers.get("content-type")?.includes("application/json") && data ? JSON.parse(data) : data;
}
const admin = (path, body, method = "POST", status = 200) => jsonRequest(path, {
  method, body, status, headers: adminToken ? { authorization: `Bearer ${adminToken}` } : {}
});
const native = (path, token, body, method = body === undefined ? "GET" : "PUT", status = 200) => jsonRequest(path, {
  method, body, status, headers: token ? { AuthToken: token } : {}
});

async function seed({ name, local }, withForeign = true) {
  const workspaceKey = "owned-attachment-text-" + name;
  const scope = tenant + "/" + workspaceKey;
  const group = "experimental-text-" + name;
  const foreignGroup = "experimental-foreign-text-" + name;
  const person = "owned-person-" + name, login = "owned-monitor-" + name;
  const foreignPerson = "foreign-person-" + name, foreignLogin = "foreign-monitor-" + name;
  const label = "Eigene Gruppe " + name, foreignLabel = "Fremde Testgruppe " + name;
  await admin(tenant, { workspaceKey, displayName: "Owned attachment text " + name }, "POST", 201);
  const upload = (fileName, sourceDocument, mediaType = "application/xml") => admin(scope + "/files", { fileName, sourceDocument, mediaType }, "POST", 201);
  const playerMetadata = {
    $schema: "https://raw.githubusercontent.com/verona-interfaces/metadata/master/verona-module-metadata.json",
    id: "owned-attachment-text-player", version: "1.0.0", specVersion: "6.0", metadataVersion: "2.0", type: "player",
    name: [{ lang: "de", value: "Eigener Player" }], description: [{ lang: "de", value: "Aufgabenanhänge" }]
  };
  const player = '<!doctype html><script type="application/ld+json">' + JSON.stringify(playerMetadata) + '</script><main>Eigener Player</main>';
  const unitXml = xml("Unit", "unit-xml/17.6", `<Metadata><Id>${unit}</Id><Label>Eigene Aufgabe</Label></Metadata>` +
    '<Definition player="owned-attachment-text-player@1.0.0">Eigene Definition</Definition><BaseVariables><Variable id="own-photo" type="attachment" format="capture-image"/></BaseVariables>');
  const booklet = xml("Booklet", "testcenter-booklet-xml/18.0", `<Metadata><Id>${book}</Id><Label>Eigener Test</Label></Metadata><Units><Unit id="${unit}" alias="first" label="Eigene Aufgabe"/></Units>`);
  for (const [fileName, sourceDocument, mediaType] of [["owned-attachment-text-player-1.0.html", player, "text/html"], ["unit.xml", unitXml], ["booklet.xml", booklet]]) {
    const result = await upload(fileName, sourceDocument, mediaType);
    assert.equal(result.sourcePackage.status, "accepted", JSON.stringify(result.importJob?.diagnostics));
  }
  const groupXml = (id, name, actor, monitor) => `<Group id="${id}" label="${name}">` +
    `<Login name="${actor}" pw="${participantPassword}" mode="run-hot-return"><Booklet codes="${code}">${book}</Booklet></Login>` +
    `<Login name="${monitor}" pw="${monitorPassword}" mode="monitor-group"/></Group>`;
  const customTexts = Object.keys(local).length ? "<CustomTexts>" + Object.entries(local).map(([key, value]) =>
    `<CustomText key="${key}">${escapeXml(value)}</CustomText>`).join("") + "</CustomTexts>" : "";
  const roster = xml("Testtakers", "testcenter-testtaker-xml/18.0", "<Metadata/>" + customTexts +
    groupXml(group, label, person, login) + (withForeign ? groupXml(foreignGroup, foreignLabel, foreignPerson, foreignLogin) : ""));
  const imported = await upload("people.xml", roster);
  assert.equal(imported.importJob?.status, "completed", JSON.stringify(imported.importJob?.diagnostics));
  assert.ok(imported.participantRosterImport);

  const createSlot = async (group, actor, monitor, groupLabel) => {
    const first = await native("/session/login", null, { name: actor, password: participantPassword });
    assert.ok(first.flags.includes("codeRequired"));
    const person = await native("/session/person", first.token, { code });
    assert.equal(person.loginName, actor);
    const id = await native("/test", person.token, { bookletName: book }, "PUT", 201);
    assert.ok(/^\d+$/u.test(String(id)));
    await native("/test/" + id, person.token);
    const assignedUnit = `/test/${id}/unit/first`;
    await native(assignedUnit + "/state", person.token, { originalUnitId: unit, newState: [] }, "PATCH");
    await native(assignedUnit + "/response", person.token, { originalUnitId: unit, timeStamp: 10,
      dataParts: { ownedAnswer: "Eigene Antwort" }, responseType: "owned-attachment-text" }, "PUT", 201);
    const identity = await native("/session/login", null, { name: monitor, password: monitorPassword });
    assert.deepEqual(identity.customTexts, local);
    assert.deepEqual(identity.claims.attachmentManager.map(claim => claim.id), [group]);
    const rows = await native("/attachments/list?" + new URLSearchParams({ group }), identity.token);
    assert.equal(rows.length, 1);
    const row = rows[0];
    assert.equal(row.personLabel, `${groupLabel}/${actor}/${code}`);
    assert.equal(row.attachmentType, "capture-image");
    assert.equal(row.variableId, "own-photo");
    return { row, identity };
  };
  const { row, identity } = await createSlot(group, person, login, label);
  const photo = new FormData();
  photo.set("type", "image");
  photo.set("attachment", new Blob([await QRCode.toBuffer("owned-photo")], { type: "image/png" }), "own.png");
  const uploadResponse = await fetch(baseUrl + targetPath(row, "file"), { method: "POST", headers: { AuthToken: identity.token }, body: photo });
  assert.equal(uploadResponse.status, 201, await uploadResponse.text());
  const foreign = withForeign ? (await createSlot(foreignGroup, foreignPerson, foreignLogin, foreignLabel)).row : null;
  return { group, label, row, login, person, foreign, local };
}

async function signIn(page, target) {
  const name = page.getByRole("textbox", { name: "Anmeldename", exact: true });
  await name.fill(target.login);
  const submit = page.locator('[data-cy="login-user"]');
  await submit.click();
  await page.getByLabel("Kennwort", { exact: true }).fill(monitorPassword);
  const authorized = page.waitForResponse(response => response.request().method() === "PUT" && which(response).pathname === "/session/login" && response.ok());
  await submit.click();
  const identity = await (await authorized).json();
  assert.deepEqual(identity.customTexts, target.local);
  assert.deepEqual(identity.claims.attachmentManager.map(claim => claim.id), [target.group]);
  return identity;
}

async function openOverview(page, target) {
  await page.getByRole("button", { name: /Anhänge verwalten/iu }).click();
  await page.waitForURL(url => url.pathname === routeBase(target.group) + "/attachment-overview");
  await attachmentOverview(page).waitFor({ state: "attached" });
}

async function checkRows(page, target) {
  const rows = attachmentOverview(page).locator(".attachment-person");
  await rows.filter({ hasText: target.row.personLabel }).waitFor();
  assert.deepEqual(await rows.allTextContents(), [target.row.personLabel]);
}

async function signOutFromOverview(page) {
  const logo = page.getByRole("link", { name: "Gehe zur Startseite", exact: true });
  await logo.waitFor();
  await waitView(page);
  const hitbox = await logo.evaluate(link => {
    const bounds = link.getBoundingClientRect();
    const hit = document.elementFromPoint(bounds.left + bounds.width / 2, bounds.top + bounds.height / 2);
    const overview = document.querySelector("app-native-attachment-overview");
    const tableTop = overview.querySelector("table").getBoundingClientRect().top;
    const groupBottom = document.querySelector("app-native-attachment-entry .group-label").getBoundingClientRect().bottom;
    const { position, flexGrow, minHeight } = getComputedStyle(overview);
    return { logoHit: link.contains(hit), tableTop, groupBottom, position, flexGrow, minHeight };
  });
  assert.ok(hitbox.logoHit, "The attachment table must leave the centre of the Logo link clickable");
  assert.ok(hitbox.tableTop >= hitbox.groupBottom, "The attachment table must start below the group label");
  await logo.click();
  await page.waitForURL(baseUrl + "/app/native-start/starter");
  await page.locator("app-native-account-menu button.account-button").click();
  await page.locator('[data-cy="logout-button"]').click();
  await page.getByRole("dialog").getByRole("button", { name: "Abmelden", exact: true }).click();
  return hitbox;
}

async function retireScope(page, target, peer) {
  const endpoint = baseUrl + "/attachments/list?" + new URLSearchParams({ group: target.group });
  const arrived = Promise.withResolvers(), release = Promise.withResolvers();
  const gate = createSmokeRouteFailureGate();
  const handler = gate.wrap("retired-group-list", async route => {
    if (route.request().method() !== "GET") return route.continue();
    const response = await route.fetch();
    try {
      assert.equal(response.status(), 200);
      assert.deepEqual((await response.json()).map(row => row.attachmentId), [target.row.attachmentId]);
      arrived.resolve();
      await release.promise;
      await route.fulfill({ response });
    } finally { await response.dispose(); }
  });
  let primary, hitbox;
  await page.route(endpoint, handler);
  try {
    const document = await page.evaluateHandle(() => window.document);
    await openOverview(page, target);
    await within(arrived.promise, "First group's native list never arrived");
    hitbox = await signOutFromOverview(page);
    await signIn(page, peer);
    await openOverview(page, peer);
    await checkRows(page, peer);
    release.resolve(); await gate.settle(); gate.assertHealthy(); await waitView(page);
    assert.equal(await document.evaluate(original => original === window.document), true);
    await document.dispose();
    await checkRows(page, peer);
    assert.equal(await attachmentOverview(page).getByText(peer.local["am_attachment_type_capture-image"], { exact: true }).count(), 1);
    assert.equal(await attachmentOverview(page).getByText(target.row.personLabel, { exact: true }).count(), 0);
    assert.equal(await attachmentOverview(page).getByRole("alert").count(), 0);
  } catch (error) { primary = error; }
  finally { gate.beginCleanup(); release.resolve(); await gate.settle(); await page.unroute(endpoint, handler); }
  const failure = gate.failure(primary); if (failure) throw failure;
  return hitbox;
}

try {
  const port = await within(new Promise((done, reject) => {
    server.once("message", message => done(message.port));
    server.once("error", reject);
    server.once("exit", () => reject(Error("Owned API exited before startup")));
  }), "Owned API startup timed out");
  baseUrl = `http://127.0.0.1:${port}`;
  adminToken = (await admin("/api/v1/admin/auth/sign-in", { username: "demo-admin", password: "demo-admin-password" })).sessionToken;
  const peer = await seed(peerCase, false);
  browser = await chromium.launch({ headless: process.env.UI_SMOKE_HEADFUL !== "true",
    ...(process.env.UI_SMOKE_BROWSER_CHANNEL ? { channel: process.env.UI_SMOKE_BROWSER_CHANNEL } : {}) });
  for (const item of cases) {
    await admin("/api/v1/admin/application-settings", { customTexts: item.global }, "PATCH");
    const target = await seed(item);
    const expected = key => (item.local[key] ?? item.global[key] ?? "") || defaults[key];
    const template = item.local.am_page_template_label ?? item.global.am_page_template_label ?? "";
    for (const width of [1280, 390]) {
      const context = await browser.newContext({ viewport: { width, height: 844 }, locale: "de-DE", serviceWorkers: "block" });
      try {
        const page = await context.newPage();
        page.on("pageerror", error => errors.push(String(error)));
        await page.goto(baseUrl + "/app/native-start/login", { waitUntil: "domcontentloaded" });
        let identity = await signIn(page, target);
        if (item.name === "defaults") {
          scopeTransitions.push({ width, ...await retireScope(page, target, peer) });
          console.log(`attachment_scope=native/${width}:passed`);
          await signOutFromOverview(page);
          identity = await signIn(page, target);
        }
        await openOverview(page, target); await checkRows(page, target);
        await attachmentOverview(page).getByRole("button", { name: target.row.personLabel, exact: true }).click();
        const sidebar = attachmentOverview(page).locator("mat-sidenav");
        const pageTemplate = sidebar.getByRole("button", { name: "Seitenvorlage", exact: true });
        await pageTemplate.waitFor();
        assert.equal((await sidebar.locator("tr").filter({ hasText: "Typ:" }).locator("td").last().textContent()).trim(), expected("am_attachment_type_capture-image").trim());
        const deleteFile = sidebar.getByRole("button", { name: expected("am_button_delete_attachment"), exact: true });
        await deleteFile.and(sidebar.locator("button.control")).waitFor();
        const capture = sidebar.getByRole("link", { name: expected("am_capture_image") });
        await capture.waitFor();
        const pdfResponse = page.waitForResponse(response => which(response).pathname === targetPath(target.row, "page"));
        const download = page.waitForEvent("download");
        await pageTemplate.click();
        const reply = await pdfResponse;
        assert.equal(reply.status(), 200);
        assert.match(reply.headers()["content-type"], /^application\/pdf\b/u);
        assert.equal(which(reply).searchParams.get("labelTemplate"), template || null);
        assert.equal(which(reply).searchParams.get("layout"), null);
        const saved = await download;
        assert.equal(saved.suggestedFilename(), "Anhänge.pdf");
        const document = await PDFDocument.load(await readFile(await saved.path()));
        assert.equal(document.getPages().length, 1); assert.equal(document.getCreator(), "IQB-Testcenter");
        const pdfTitle = template ? template.replaceAll("%LOGIN%", target.person).replaceAll("%CODE%", code)
          : [target.row.personLabel, book, target.row.unitLabel, target.row.variableId].join(" | ");
        assert.equal(document.getTitle(), pdfTitle);
        const wireToken = await reply.request().headerValue("AuthToken");
        assert.ok(wireToken); assert.equal(wireToken, identity.token);
        const denied = await context.request.get(baseUrl + targetPath(target.foreign, "page"), { headers: { AuthToken: wireToken } });
        assert.equal(denied.status(), 404, "The same group monitor cannot export another group's attachment");
        await denied.dispose();
        await capture.click();
        await page.waitForURL(url => url.pathname === routeBase(target.group) + "/capture-image");
        const panel = page.locator("#attachmentCaptureCard"); await panel.waitFor({ state: "attached" });
        await panel.locator(".capture-guide span").waitFor();
        if (width === 390) await panel.getByRole("button", { name: "Einstellungen", exact: true }).press("Enter");
        await panel.locator("mat-sidenav h2").waitFor();
        assert.equal(await panel.locator("h2").textContent(), expected("am_capture_image"));
        assert.equal(await panel.locator(".capture-guide span").textContent(), expected("am_capture_image_instructions"));
        assert.equal((await panel.locator("#backToAttachmentManager").textContent()).trim(), expected("am_goto_attachment_overview").trim());
        assert.equal((await panel.locator("#toggleAttachmentFlashButton").textContent()).trim(), expected("gm_flash_checkbox").trim());
        await page.screenshot({ path: join(artifacts, `${item.name}-native-${width}.png`), fullPage: true });
        assert.deepEqual(errors, []);
        settlements.push({ case: item.name, width, group: target.group, template: template || null, pdfTitle: document.getTitle(), foreignDenied: 404 });
        console.log(`attachment_text=${item.name}/native/${width}:passed`);
      } finally { await context.close(); }
    }
  }
  await writeFile(join(artifacts, "evidence.json"), JSON.stringify({ browser: browser.version(), settlements, scopeTransitions, errors }, null, 2) + "\n");
} finally {
  try { await browser?.close(); }
  finally {
    try { await stopNativeSmokeServer(server); }
    finally {
      await writeFile(join(artifacts, "api.log"), serverLog);
      await rm(scratch, { recursive: true, force: true });
    }
  }
}
