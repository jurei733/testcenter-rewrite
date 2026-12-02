import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { overlayOriginalVisuals, validateOriginalVisualProfile, assertOriginalVisualBrowser, assertOriginalVisualCase } from "./qualified-original-visuals.mjs";
const read = async name => JSON.parse(await readFile(new URL(`./fixtures/${name}.json`, import.meta.url), "utf8"));
const profile = await read("original-linux-chromium147"), source = await read("original-browser-source");
const environment = { platform: "linux", architecture: "x64", nodeMajor: 22, browserPackage: "1.59.1", browserMode: "visible" };
test("the independent macOS Review toast capture qualifies all shared states", async () => {
  const name = "original-starter-review-toasts";
  const mac = await read("original-macos-arm64-starter-review-toasts");
  assert.deepEqual(mac.source, source);
  assert.deepEqual(Object.keys(mac.provenance.capturedSourceSha256), ["Primar", "Sekundar", "Erwachsene"]);
  for (const sha of Object.values(mac.provenance.capturedSourceSha256)) assert.match(sha, /^[a-f0-9]{64}$/);
  const { states } = overlayOriginalVisuals(await read(name), profile.fixtures[name]);
  assert.equal(Object.keys(states).length, 18);
  assert.equal(createHash("sha256").update(JSON.stringify(states)).digest("hex"), mac.referenceStatesSha256);
});
test("the macOS paused-exit profile binds all Source cases without changing exit behavior", async () => {
  const name = "original-paused-exit";
  const mac = await read("original-macos-arm64-paused-exit");
  const base = await read(name);
  assert.deepEqual(mac.source, source);
  assert.deepEqual([mac.platform, mac.architecture, mac.nodeVersion, mac.browserVersion, mac.browserPackage, mac.browserMode],
    ["darwin", "arm64", "22.23.4", "147.0.7727.15", "1.59.1", "headless"]);
  assert.deepEqual(Object.keys(mac.provenance.capturedSourceSha256), ["lane-1", "lane-2", "lane-3", "lane-4", "locked"]);
  for (const sha of [mac.provenance.sourceBuildManifestSha256, ...Object.values(mac.provenance.capturedSourceSha256)]) {
    assert.match(sha, /^[a-f0-9]{64}$/);
  }
  const { cases } = overlayOriginalVisuals(base, profile.fixtures[name]);
  assert.equal(Object.keys(cases).length, 44);
  assert.equal(Object.keys(cases).length, mac.referenceCaseCount);
  assert.deepEqual(Object.keys(cases), Object.keys(base.cases));
  for (const [key, tested] of Object.entries(cases)) {
    assert.deepEqual(tested.left, base.cases[key].left);
    assert.equal(tested.confirmation?.title, base.cases[key].confirmation?.title);
    assert.equal(tested.confirmation?.content, base.cases[key].confirmation?.content);
  }
  assert.equal(createHash("sha256").update(JSON.stringify(cases)).digest("hex"), mac.referenceCasesSha256);
});
test("the macOS Player exit profile binds all pinned Source visual measurements", async () => {
  const name = "original-player-exit";
  const mac = await read("original-macos-arm64-player-exit");
  assert.deepEqual(mac.source, source);
  assert.deepEqual([mac.platform, mac.architecture, mac.nodeVersion, mac.browserVersion, mac.browserPackage, mac.browserMode],
    ["darwin", "arm64", "22.23.4", "147.0.7727.15", "1.59.1", "headless"]);
  for (const sha of [mac.provenance.sourceBuildManifestSha256, mac.provenance.capturedSourceSha256]) {
    assert.match(sha, /^[a-f0-9]{64}$/);
  }
  const { measurements } = overlayOriginalVisuals(await read(name), profile.fixtures[name]);
  assert.equal(Object.keys(measurements).length, 36);
  assert.equal(Object.keys(measurements).length, mac.referenceMeasurementsCount);
  assert.equal(createHash("sha256").update(JSON.stringify(measurements)).digest("hex"), mac.referenceMeasurementsSha256);
});
test("the macOS exit-completeness profile preserves the measured Source dialog and close button", async () => {
  const name = "original-exit-completeness";
  const mac = await read("original-macos-arm64-exit-completeness");
  assert.deepEqual(mac.source, source);
  assert.deepEqual([mac.platform, mac.architecture, mac.nodeVersion, mac.browserVersion, mac.browserPackage, mac.browserMode],
    ["darwin", "arm64", "22.23.4", "147.0.7727.15", "1.59.1", "headless"]);
  for (const sha of [mac.provenance.sourceBuildManifestSha256, ...Object.values(mac.provenance.capturedSourceSha256)]) {
    assert.match(sha, /^[a-f0-9]{64}$/);
  }
  const linux = overlayOriginalVisuals(await read(name), profile.fixtures[name]);
  const { information, closeButtonPixelSha256 } = overlayOriginalVisuals(linux, mac.visualOverrides);
  assert.equal(Object.keys(information).length, 19);
  assert.equal(Object.keys(information).length, mac.referenceCaseCount);
  const mobile = Object.keys(mac.visualOverrides.information);
  assert.equal(mobile.length, 9);
  assert.deepEqual(mobile.sort(), Object.keys(information).filter(key => key.includes("-mobile-")).sort());
  for (const key of mobile) assert.ok(information[key].buttons[0].box.x >= 390);
  assert.ok(Object.keys(mac.visualOverrides.closeButtonPixelSha256).every(key => mobile.includes(key)));
  assert.equal(createHash("sha256").update(JSON.stringify(information)).digest("hex"), mac.referenceInformationSha256);
  assert.equal(createHash("sha256").update(JSON.stringify(closeButtonPixelSha256)).digest("hex"), mac.referenceCloseButtonPixelsSha256);
});
test("the macOS Player version error profile qualifies only the six measured mobile expansion widths", async () => {
  const name = "original-player-version-error";
  const mac = await read("original-macos-arm64-player-version-error");
  assert.deepEqual(mac.source, source);
  assert.deepEqual([mac.platform, mac.architecture, mac.nodeVersion, mac.browserVersion, mac.browserPackage, mac.browserMode],
    ["darwin", "arm64", "22.23.4", "147.0.7727.15", "1.59.1", "headless"]);
  const linux = overlayOriginalVisuals(await read(name), profile.fixtures[name]);
  const {cases} = overlayOriginalVisuals(linux, mac.visualOverrides);
  const mobile = Object.keys(linux.cases).filter(key => key.includes("-mobile-"));
  assert.equal(mobile.length, 6);
  assert.deepEqual(mac.visualOverrides.cases, Object.fromEntries(mobile.map(key =>
    [key, {collapsedDialog:{expansion:{width:310}}}])));
  assert.equal(Object.keys(cases).length, 12);
  assert.equal(Object.keys(cases).length, mac.referenceCaseCount);
  assert.equal(createHash("sha256").update(JSON.stringify(cases)).digest("hex"), mac.referenceCasesSha256);
});
test("the macOS runtime error contract binds all 28 independently measured Source cases", async () => {
  const name = "original-runtime-error-contract";
  const mac = await read("original-macos-arm64-runtime-error-contract");
  assert.deepEqual(mac.source, source);
  assert.deepEqual([mac.platform, mac.architecture, mac.nodeVersion, mac.browserVersion, mac.browserPackage, mac.browserMode],
    ["darwin", "arm64", "22.23.4", "147.0.7727.15", "1.59.1", "headless"]);
  const {cases} = overlayOriginalVisuals(await read(name), profile.fixtures[name]);
  assert.equal(Object.keys(cases).length, 28);
  assert.equal(Object.keys(cases).length, mac.referenceCaseCount);
  assert.equal(createHash("sha256").update(JSON.stringify(cases)).digest("hex"), mac.referenceCasesSha256);
  assert.match(mac.provenance.sourceBuildManifestSha256, /^[a-f0-9]{64}$/);
  assert.match(mac.provenance.capturedSourceSha256, /^[a-f0-9]{64}$/);
});
test("the macOS Player runtime error profile qualifies only the three mobile expansion widths", async () => {
  const name = "original-runtime-error";
  const mac = await read("original-macos-arm64-runtime-error");
  assert.deepEqual(mac.source, source);
  assert.deepEqual([mac.platform, mac.architecture, mac.nodeVersion, mac.browserVersion, mac.browserPackage, mac.browserMode],
    ["darwin", "arm64", "22.23.4", "147.0.7727.15", "1.59.1", "headless"]);
  const linux = overlayOriginalVisuals(await read(name), profile.fixtures[name]);
  const {cases} = overlayOriginalVisuals(linux, mac.visualOverrides);
  const mobile = Object.keys(linux.cases).filter(key => key.includes("-mobile-"));
  assert.equal(mobile.length, 3);
  assert.deepEqual(mac.visualOverrides.cases, Object.fromEntries(mobile.map(key =>
    [key, {collapsedDialog:{expansion:{width:310}}}])));
  assert.equal(Object.keys(cases).length, 6);
  assert.equal(Object.keys(cases).length, mac.referenceCaseCount);
  assert.equal(createHash("sha256").update(JSON.stringify(cases)).digest("hex"), mac.referenceCasesSha256);
});
test("the macOS headless Systemcheck capture qualifies only the small-toolbar logo", async () => {
  const base = await read("original-system-check-welcome");
  const mac = await read("original-macos-arm64-system-check-welcome");
  const themes = ["Primar", "Sekundar", "Erwachsene"];
  assert.deepEqual(mac.source, source);
  assert.equal(mac.browserVersion, "147.0.7727.15");
  assert.deepEqual(Object.keys(mac.provenance.capturedSourceSha256), themes);
  for (const sha of [...Object.values(mac.provenance.capturedSourceSha256), mac.provenance.pinnedAssetSha256]) {
    assert.match(sha, /^[a-f0-9]{64}$/);
  }
  const overrides = Object.fromEntries(themes.flatMap(theme => ["mobile", "toolbar-small"].map(screen =>
    [`${theme}-${screen}`, { logoSize: [92.859375, 40] }])));
  assert.deepEqual(mac.visualOverrides, { measurements: overrides });
  const { measurements } = overlayOriginalVisuals(base, mac.visualOverrides);
  assert.equal(createHash("sha256").update(JSON.stringify(measurements)).digest("hex"), mac.referenceMeasurementsSha256);
});
test("the verified Source capture qualifies the Linux renderer without relabeling its behavioral reference", async () => {
  validateOriginalVisualProfile(profile, source, environment);
  for (const [name, overlay] of Object.entries(profile.fixtures)) {
    const base = await read(name), qualified = overlayOriginalVisuals(base, overlay);
    assert.equal(qualified.referenceRevision, base.referenceRevision);
    if (base.cases) assert.deepEqual(Object.keys(qualified.cases), Object.keys(base.cases));
  }
  assert.deepEqual(profile.unqualifiedCases, []);
  assert.equal(profile.fixtures["original-system-check-welcome"].measurements["Primar-mobile"].width, 375);
  assert.ok(profile.fixtures["original-exit-completeness"].information["Primar-desktop-legacy"]);
  assert.equal(profile.fixtures["original-header-logo"].measurements["Primar-desktop"].width, 94.859375);
  assert.equal(profile.fixtures["original-login-notices"].measurements["Primar-mobile"].invalidCredentials.host.width, 180.953125,
    "The authored native scrollbar must survive Source capture.");
  assert.equal(profile.fixtures["original-login-notices"].measurements["Primar-desktop"].httpsParticipant.host.width, 719.078125);
  assert.equal(profile.fixtures["original-exit-completeness"].closeButtonPixelSha256["Primar-desktop-presentation"], "dd27c7238d2e37357752aab815449302d466e918fa6e798178ac7cad70cd44cf");
});
test("the macOS participant notice profiles use exact Source measurements for both captured browsers", async () => {
  const mac = await read("original-macos-arm64-participant-login-notices");
  const base = await read("original-login-notices");
  assert.deepEqual(mac.source, source);
  assert.deepEqual(mac.browserVersions, {lockfile: "147.0.7727.15", chrome: "158.0.8127.88"});
  const captures = mac.provenance.capturedSourceSha256;
  assert.match(captures.lockfile, /^[a-f0-9]{64}$/);
  assert.equal(captures.lockfile, captures.chrome);
  assert.match(mac.provenance.sourceBuildManifestSha256, /^[a-f0-9]{64}$/);
  const { measurements } = overlayOriginalVisuals(base, mac.visualOverrides);
  for (const [key, row] of Object.entries(mac.visualOverrides.measurements)) {
    assert.deepEqual(Object.keys(row).sort(), ["capsLock", "invalidCredentials"]);
    assert.equal(measurements[key].capsLock.text, base.measurements[key].capsLock.text);
    assert.equal(measurements[key].invalidCredentials.text, base.measurements[key].invalidCredentials.text);
    assert.deepEqual(measurements[key].httpsParticipant, base.measurements[key].httpsParticipant);
    assert.deepEqual(measurements[key].httpsAdmin, base.measurements[key].httpsAdmin);
  }
  assert.equal(Object.keys(mac.visualOverrides.measurements).length, 12);
  assert.equal(measurements["Primar-desktop"].capsLock.host.width, 728.09375);
  assert.equal(createHash("sha256").update(JSON.stringify(measurements)).digest("hex"), mac.referenceMeasurementsSha256);
});
test("the macOS Chrome HTTPS participant supplement qualifies only the measured desktop views", async () => {
  const mac = await read("original-macos-arm64-participant-login-notices");
  const base = await read("original-login-notices");
  const shared = overlayOriginalVisuals(base, mac.visualOverrides);
  const supplement = mac.chromeHttpsParticipant;
  const desktop = ["Primar-desktop", "Sekundar-desktop", "Erwachsene-desktop"];
  assert.deepEqual(Object.keys(supplement.visualOverrides), ["measurements"]);
  assert.deepEqual(Object.keys(supplement.visualOverrides.measurements), desktop);
  assert.deepEqual(supplement.provenance.viewport, { width: 1280, height: 720 });
  const builds = supplement.provenance.sourceBuildManifestSha256;
  assert.deepEqual(Object.keys(builds), ["pinned-reference", "pinned-independent"]);
  for (const sha256 of Object.values(builds)) assert.match(sha256, /^[a-f0-9]{64}$/);
  assert.notEqual(builds["pinned-reference"], builds["pinned-independent"]);
  assert.match(supplement.provenance.captureArtifactSha256, /^[a-f0-9]{64}$/);
  const { measurements } = overlayOriginalVisuals(shared, supplement.visualOverrides);
  const measured = Object.fromEntries(desktop.map(key => [key, measurements[key].httpsParticipant]));
  for (const [key, row] of Object.entries(measurements)) {
    if (desktop.includes(key)) {
      assert.deepEqual(Object.keys(supplement.visualOverrides.measurements[key]), ["httpsParticipant"]);
      assert.deepEqual(row, { ...shared.measurements[key], httpsParticipant: measured[key] });
      assert.equal(row.httpsParticipant.text, shared.measurements[key].httpsParticipant.text);
    } else {
      assert.deepEqual(row, shared.measurements[key]);
    }
  }
  assert.equal(createHash("sha256").update(JSON.stringify(measured)).digest("hex"), supplement.provenance.capturedSourceSha256);
});
for (const field of ["repository", "commit", "frontendLockSha256"]) test(`a foreign Source ${field} cannot qualify coordinates`, () => {
  assert.throws(() => validateOriginalVisualProfile({ ...profile, source: { ...source, [field]: "foreign" } }, source, environment));
});
for (const field of Object.keys(environment)) test(`a different ${field} cannot silently reuse the Linux visual reference`, () => {
  assert.throws(() => validateOriginalVisualProfile(profile, source, { ...environment, [field]: "foreign" }));
});
test("the launched browser version must match the actual Source capture", () => {
  const reference = { visualProfile: { browserVersion: profile.browserVersion } };
  assertOriginalVisualBrowser({ version: () => profile.browserVersion }, reference);
  assert.throws(() => assertOriginalVisualBrowser({ version: () => "foreign" }, reference));
});
test("visual overlays cannot remove controls, invent properties or rewrite behavior", () => {
  const base = { title: "Authored title", role: "dialog", boxes: [{ text: "Confirm", box: { width: 30, font: "16px" } }] };
  assert.throws(() => overlayOriginalVisuals(base, { title: "Different" }));
  assert.throws(() => overlayOriginalVisuals(base, { role: "different" }));
  assert.throws(() => overlayOriginalVisuals(base, { boxes: [] }));
  assert.throws(() => overlayOriginalVisuals(base, { invented: 2 }));
  assert.throws(() => overlayOriginalVisuals(base, { boxes: [{ text: "Different" }] }));
  const result = overlayOriginalVisuals(base, { boxes: [{ box: { width: 31 } }] });
  assert.equal(result.boxes[0].text, "Confirm"); assert.equal(result.boxes[0].box.width, 31);
});
test("an uncaptured visual case fails rather than falling back to Mac pixels", () => {
  const reference = { unqualifiedVisualCases: ["Primar-desktop-legacy"] };
  assert.throws(() => assertOriginalVisualCase(reference, "Primar-desktop-legacy"));
  assertOriginalVisualCase(reference, "Primar-desktop-presentation");
});
