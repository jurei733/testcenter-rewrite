import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { nativeBrowserReply, nativeFixtureXml as xml,
  withOwnedNativeParticipantBrowser } from "./native-participant-browser-fixture.mjs";

const reference = JSON.parse(await readFile(new URL("./fixtures/original-starter-advisories.json", import.meta.url), "utf8"));
assert.equal(reference.referenceRevision, "ee2ab9ab64bd91209ef8534bbe6005838024e46d");
const modes = ["run-demo", "run-review", "run-trial"];
const cases = [];
for (const leave of ["allowed", "confirm", "forbidden"]) {
  for (const scope of ["unit", "testlet"]) {
    for (const confirm of [false, true]) {
      const suffix = `${leave}-${scope}-${confirm}`;
      const booklet = "OWNED.ADVISORY." + cases.length;
      cases.push({ leave, scope, confirm, suffix, booklet });
    }
  }
}

const scenario = "original-starter-advisories";
const unit = "OWNED.ADVISORY.UNIT";
const block = "owned-timed";
const playerId = "owned-advisory-player";
const player = `<!doctype html>
<script type="application/ld+json">${JSON.stringify({
  $schema: "https://raw.githubusercontent.com/verona-interfaces/metadata/master/verona-module-metadata.json",
  id: playerId, version: "6.0.4", specVersion: "6.0", metadataVersion: "2.0",
  type: "player", name: [{ lang: "de", value: "Eigener Beratungs-Player" }]
})}</script>
<label>Eigene Antwort <input disabled></label>
<script>
  const answer = document.querySelector('input');
  let sessionId;
  addEventListener('message', event => {
    if (event.source !== parent || event.data?.type !== 'vopStartCommand') return;
    sessionId = event.data.sessionId;
    answer.disabled = false;
  });
  answer.addEventListener('input', () => parent.postMessage({
    type: 'vopStateChangedNotification', sessionId,
    unitState: { dataParts: { owned: answer.value }, presentationProgress: 'some', responseProgress: 'none',
      unitStateDataType: 'owned-advisory@1.0' },
  }, '*'));
  parent.postMessage({ type: 'vopReadyNotification', metadata: { specVersion: '6.0' } }, '*');
</script>`;

async function seed({ services, password }) {
  const tenantKey = scenario;
  const workspaceKey = scenario;
  await services.platform.createTenant({ tenantKey, displayName: "Eigene Starter-Hinweise" });
  await services.platform.createWorkspace({ tenantKey, workspaceKey, displayName: "Eigene Starter-Hinweise" });
  const upload = async (fileName, sourceDocument, mediaType = "application/xml") => {
    const result = await services.contentIntake.uploadWorkspaceFile({ tenantKey, workspaceKey, fileName, sourceDocument, mediaType });
    assert.equal(result.sourcePackage?.status, "accepted", JSON.stringify(result.importJob?.diagnostics));
  };
  await upload(playerId + "-6.0.html", player, "text/html");
  await upload("unit.xml", xml("Unit", "unit-xml/17.6",
    `<Metadata><Id>${unit}</Id><Label>Eigene Aufgabe</Label></Metadata><Definition player="${playerId}@6.0.4">Own</Definition>`));
  for (const { leave, scope, confirm, suffix, booklet } of cases) {
    await upload(booklet + ".xml", xml("Booklet", "testcenter-booklet-xml/18.0",
      `<Metadata><Id>${booklet}</Id><Label>Eigenes Testheft ${suffix}</Label></Metadata>
      <BookletConfig><Config key="force_presentation_complete">ALWAYS</Config><Config key="force_response_complete">ALWAYS</Config>
      <Config key="lock_test_on_termination">OFF</Config><Config key="toolbar_show_time_left">TRUE</Config>
      <Config key="unit_responses_buffer_time">250</Config></BookletConfig>
      <Units><Testlet id="${block}" label="Zeitblock"><Restrictions><TimeMax minutes="5" leave="${leave}"/>
      <LockAfterLeaving scope="${scope}" confirm="${confirm}"/></Restrictions><Unit id="${unit}" label="Eigene Aufgabe"/></Testlet></Units>`));
  }
  const logins = cases.flatMap(({ suffix, booklet }) => modes.map(mode =>
    `<Login mode="${mode}" name="${mode}-${suffix}" pw="${password}"><Booklet>${booklet}</Booklet></Login>`));
  await upload("roster.xml", xml("Testtakers", "testcenter-testtaker-xml/18.0",
    `<Metadata/><Group id="OWNED.ADVISORY" label="Exit Group">${logins.join("")}</Group>`));
}

async function openAdvisoryBooklet(page, base, mode, name, password, booklet) {
  const opened = nativeBrowserReply(page, "PUT", "/test");
  await page.goto(base + "/app/");
  await page.getByRole("textbox", { name: "Anmeldename", exact: true }).fill(name);
  const submit = page.locator('[data-cy="login-user"]');
  await submit.click();
  await page.getByLabel("Kennwort", { exact: true }).fill(password);
  const challenge = nativeBrowserReply(page, "POST", "/session/challenge", 200);
  const authenticated = nativeBrowserReply(page, "PUT", "/session", 200);
  await submit.click();
  await challenge;
  const { token, loginName, claims } = await (await authenticated).json();
  assert.equal(loginName, name);
  assert.deepEqual(claims.test.map(claim => claim.id), [booklet]);
  if (mode === "run-review") {
    await page.locator(`[data-cy="booklet-${booklet}"]`).getByRole("button").click();
  }
  const response = await opened;
  assert.equal(response.status(), 201);
  assert.equal(await response.request().headerValue("authtoken"), token);
  assert.deepEqual(response.request().postDataJSON(), { bookletName: booklet });
  const id = (await response.text()).trim();
  assert.match(id, /^[1-9][0-9]*$/u);
  return { id, token };
}

await withOwnedNativeParticipantBrowser({ scenario, seed, async run({ browser, base, password, output, read }) {
  const states = {};
  const errors = [];
  for (const mode of modes) {
    for (const { leave, confirm, suffix, booklet } of cases) {
      const key = `${mode}-${suffix}`;
      const expected = reference.cases[key];
      assert.ok(expected, key);
      const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, locale: "de-DE" });
      page.setDefaultTimeout(15_000);
      page.on("pageerror", error => errors.push({ key, error: String(error) }));
      await page.addInitScript(() => {
        window.ownedAdvisories = [];
        const seen = new WeakSet();
        const collect = () => {
          for (const toast of document.querySelectorAll('tc-toast-container [data-cy^="toast-text-"]')) {
            if (seen.has(toast) || !toast.textContent) continue;
            seen.add(toast);
            window.ownedAdvisories.push(toast.textContent);
          }
        };
        new MutationObserver(collect).observe(document, { childList: true, subtree: true, characterData: true });
        window.ownedVeronaProgress = [];
        window.addEventListener("message", event => {
          if (event.data?.type === "vopStateChangedNotification") window.ownedVeronaProgress.push(event.data.unitState);
        });
      });
      try {
        const { id, token } = await openAdvisoryBooklet(page, base, mode, key, password, booklet);
        const runningUrl = new URL(`/app/native-test/${id}/u/1`, base).href;
        await page.waitForURL(runningUrl);
        const input = page.frameLocator("iframe.unitHost").getByRole("textbox", { name: "Eigene Antwort" });
        await input.waitFor();
        const unitPath = `/test/${id}/unit/${unit}`;
        const answer = `Exact ${key} Ω  whitespace`;
        const saved = mode === "run-trial" ? nativeBrowserReply(page, "PUT", unitPath + "/response", 201) : null;
        await input.fill(answer);
        await page.waitForFunction(() => window.ownedVeronaProgress.some(report =>
          report.presentationProgress === "some" && report.responseProgress === "none"));
        if (saved) {
          const response = await saved;
          assert.equal(await response.request().headerValue("authtoken"), token);
          assert.deepEqual(response.request().postDataJSON().dataParts, { owned: answer });
        }
        const readUnit = () => read(unitPath + "/alias/" + unit, token);
        const draft = mode === "run-trial" ? { owned: answer } : {};
        assert.deepEqual((await readUnit()).dataParts, draft);
        const calls = [];
        page.on("request", request => {
          const path = new URL(request.url()).pathname;
          if (request.method() === "PATCH" && (path === `/test/${id}/timer` || path === `/test/${id}/lock`)) {
            calls.push({ path, data: request.postDataJSON() });
          }
        });
        const seen = () => page.evaluate(() => window.ownedAdvisories);
        const logo = page.getByRole("link", { name: "Gehe zur Startseite" });
        const dialog = page.getByRole("dialog");
        const dialogState = async () => ({ dialog: {
          title: (await dialog.locator('[data-cy="dialog-title"]').textContent()).trim(),
          message: (await dialog.locator('[data-cy="dialog-content"]').textContent()).trim()
        }, notices: await seen() });
        const observed = {};
        await logo.click();
        if (expected.beforeConsent) {
          await dialog.waitFor();
          observed.beforeConsent = await dialogState();
          assert.deepEqual(observed.beforeConsent, expected.beforeConsent, key + " first confirmation");
          await dialog.getByRole("button", { name: confirm ? "Hier bleiben" : "Abbrechen", exact: true }).click();
          await dialog.waitFor({ state: "hidden" });
          assert.equal(page.url(), runningUrl);
          assert.equal(await input.inputValue(), answer);
          assert.deepEqual((await readUnit()).dataParts, draft);
          observed.stayed = { notices: await seen() };
          assert.deepEqual(observed.stayed, expected.stayed, key + " cancel");
          await logo.click();
          await dialog.waitFor();
          observed.secondConsent = await dialogState();
          assert.deepEqual(observed.secondConsent, expected.secondConsent, key + " second confirmation");
          await dialog.getByRole("button", { name: confirm ? "Trotzdem weiter" : "Bestätigen", exact: true }).click();
        }
        await page.locator("app-native-starter mat-card").first().waitFor();
        assert.equal(await page.locator("iframe.unitHost").count(), 0);
        observed.left = { notices: await seen() };
        assert.deepEqual(observed.left, expected.left, key + " completed advisory sequence");
        assert.deepEqual((await readUnit()).dataParts, draft);
        assert.equal(calls.some(call => call.path.endsWith("/lock")), false);
        const timerExits = calls.filter(call => ["cancel", "interrupt"].includes(call.data?.action));
        assert.deepEqual(timerExits.map(call => call.data.action), [leave === "allowed" ? "cancel" : "interrupt"]);
        const state = (await read(`/test/${id}`, token)).laststate;
        for (const lock of ["UNITS_LOCKED_AFTER_LEAVE", "TESTLETS_LOCKED_AFTER_LEAVE"]) {
          assert.ok(!state[lock] || state[lock] === "[]", key + " advisory must not lock anything");
        }
        states[key] = { ...observed, responsesRetained: mode === "run-trial", timerExits };
        console.log(`original_starter_advisory=${key}:passed`);
      } catch (error) {
        await page.screenshot({ path: join(output, key + "-failure.png") }).catch(() => undefined);
        throw error;
      } finally {
        await writeFile(join(output, "advisories.json"), JSON.stringify({ states, errors }, null, 2));
        await page.context().close();
      }
    }
  }
  assert.equal(Object.keys(states).length, Object.keys(reference.cases).length);
  assert.deepEqual(errors, []);
} });
