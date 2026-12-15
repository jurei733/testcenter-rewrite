import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
const read = async name => JSON.parse(await readFile(new URL(`./fixtures/${name}.json`, import.meta.url), "utf8"));
const qualifiedProvenance = await read("original-linux-chromium147-provenance");
const visualKeys = new Set(["x", "y", "width", "height", "font", "color", "background", "padding", "margin", "border",
  "borderRadius", "boxShadow", "transform", "gap", "radius", "cursor", "boxSizing", "lineHeight", "display", "verticalAlign", "overflow", "position"]);

/** Change only Source-measured visuals; behavioral values retain their original reference. */
export function overlayOriginalVisuals(base, overlay, path = []) {
  if (Array.isArray(overlay)) {
    assert.ok(Array.isArray(base)); assert.equal(overlay.length, base.length, `Lost reference elements at ${path.join("/")}`);
    return base.map((value, index) => overlayOriginalVisuals(value, overlay[index], [...path, String(index)]));
  }
  if (overlay && typeof overlay === "object") {
    assert.ok(base && typeof base === "object" && !Array.isArray(base));
    const result = structuredClone(base);
    for (const [key, value] of Object.entries(overlay)) {
      assert.ok(Object.hasOwn(base, key), `Unknown reference field ${[...path, key].join("/")}`);
      result[key] = overlayOriginalVisuals(base[key], value, [...path, key]);
    }
    return result;
  }
  const visualSize = ["logoSize", "iconSize"].includes(path.at(-2)) && typeof base === "number" && typeof overlay === "number";
  if (!visualKeys.has(path.at(-1)) && !visualSize && !path.includes("closeButtonPixelSha256")) {
    assert.deepEqual(overlay, base, `A visual profile cannot rewrite behavior at ${path.join("/")}`);
  }
  return overlay;
}
export function validateOriginalVisualProfile(profile, source, environment) {
  assert.equal(profile.version, 1); assert.deepEqual(profile.source, source);
  for (const [key, value] of Object.entries(environment)) assert.equal(profile[key], value, `Unqualified Original ${key}`);
  assert.deepEqual(profile.provenance, qualifiedProvenance);
  for (const family of ["entry", "dialogs", "starter"]) {
    assert.ok(Number.isSafeInteger(profile.provenance.archives[family].id));
    assert.match(profile.provenance.archives[family].sha256, /^[a-f0-9]{64}$/);
  }
}
export async function loadOriginalVisualReference(name, {macParticipantLogin = false} = {}) {
  assert.match(name, /^original-[a-z-]+$/);
  const base = await read(name);
  const headful = ["1", "true", "yes", "on"].includes(String(process.env.UI_SMOKE_HEADFUL || "").toLowerCase()) || process.env.CI !== "true";
  const browserChannel = process.env.UI_SMOKE_BROWSER_CHANNEL;
  const macArmHeadless = process.platform === "darwin" && process.arch === "arm64" && !headful;
  const macHeadless = macArmHeadless && !browserChannel;
  const macReviewToasts = macHeadless && name === "original-starter-review-toasts";
  const macPausedExit = macHeadless && name === "original-paused-exit";
  const macPlayerExit = macHeadless && name === "original-player-exit";
  const macExitCompleteness = macHeadless && name === "original-exit-completeness";
  const macPlayerVersionError = macHeadless && name === "original-player-version-error";
  const macRuntimeErrorContract = macHeadless && name === "original-runtime-error-contract";
  const macRuntimeError = macHeadless && name === "original-runtime-error";
  const macHeader = macHeadless && name === "original-header-logo";
  const macSystemCheck = macHeadless && name === "original-system-check-welcome";
  const macLoginNotices = macArmHeadless && macParticipantLogin && name === "original-login-notices" &&
    (!browserChannel || browserChannel === "chrome");
  const macQualification = macReviewToasts || macPausedExit || macPlayerExit || macExitCompleteness ||
    macPlayerVersionError || macRuntimeErrorContract || macRuntimeError || macHeader || macSystemCheck || macLoginNotices;
  if (process.platform !== "linux" && !macQualification) return base;
  const profile = await read("original-linux-chromium147");
  const source = await read("original-browser-source");
  const browserPackage = JSON.parse(await readFile(new URL("../node_modules/playwright/package.json", import.meta.url), "utf8"));
  const environment = { platform: process.platform, architecture: process.arch,
    nodeMajor: Number(process.versions.node.split(".")[0]), browserPackage: browserPackage.version, browserMode: headful ? "visible" : "headless" };
  assert.ok(!browserChannel || macLoginNotices, "The qualified reference uses the lockfile's Chromium, not an alternate browser channel.");
  assert.ok(Object.hasOwn(profile.fixtures, name), `No qualified Original visual fixture ${name}`);
  let qualification = profile;
  if (macQualification) {
    const profileName = macLoginNotices ? "original-macos-arm64-participant-login-notices" :
      name.replace("original-", "original-macos-arm64-");
    qualification = await read(profileName);
    assert.equal(qualification.version, 1);
    assert.deepEqual(qualification.source, source);
    assert.deepEqual(profile.source, source);
    for (const [key, value] of Object.entries(environment)) assert.equal(qualification[key], value, `Unqualified Original ${key}`);
  } else {
    validateOriginalVisualProfile(profile, source, environment);
  }
  let reference = overlayOriginalVisuals(base, macHeader || macSystemCheck || macLoginNotices ? qualification.visualOverrides : profile.fixtures[name]);
  if (macPausedExit || macRuntimeErrorContract) {
    assert.equal(process.versions.node, qualification.nodeVersion, "Unqualified Original Node version");
    // Independent Source captures match the existing visual values.
    assert.equal(Object.keys(reference.cases).length, qualification.referenceCaseCount);
    assert.equal(createHash("sha256").update(JSON.stringify(reference.cases)).digest("hex"), qualification.referenceCasesSha256);
  }
  if (macPlayerExit) {
    assert.equal(process.versions.node, qualification.nodeVersion, "Unqualified Original Node version");
    // All 36 independently measured cases match the existing visual values.
    assert.equal(Object.keys(reference.measurements).length, qualification.referenceMeasurementsCount);
    assert.equal(createHash("sha256").update(JSON.stringify(reference.measurements)).digest("hex"), qualification.referenceMeasurementsSha256);
  }
  if (macExitCompleteness) {
    assert.equal(process.versions.node, qualification.nodeVersion, "Unqualified Original Node version");
    reference = overlayOriginalVisuals(reference, qualification.visualOverrides);
    assert.equal(Object.keys(reference.information).length, qualification.referenceCaseCount);
    assert.equal(createHash("sha256").update(JSON.stringify(reference.information)).digest("hex"), qualification.referenceInformationSha256);
    assert.equal(createHash("sha256").update(JSON.stringify(reference.closeButtonPixelSha256)).digest("hex"), qualification.referenceCloseButtonPixelsSha256);
  }
  if (macPlayerVersionError || macRuntimeError) {
    assert.equal(process.versions.node, qualification.nodeVersion, "Unqualified Original Node version");
    reference = overlayOriginalVisuals(reference, qualification.visualOverrides);
    assert.equal(Object.keys(reference.cases).length, qualification.referenceCaseCount);
    assert.equal(createHash("sha256").update(JSON.stringify(reference.cases)).digest("hex"), qualification.referenceCasesSha256);
  }
  if (macReviewToasts) {
    // Independent captures of all 18 macOS states matched these shared values.
    const statesHash = createHash("sha256").update(JSON.stringify(reference.states)).digest("hex");
    assert.equal(statesHash, qualification.referenceStatesSha256);
  }
  if (macSystemCheck) assert.equal(reference.referenceRevision, source.commit);
  if (macHeader || macSystemCheck || macLoginNotices) {
    const measurementsHash = createHash("sha256").update(JSON.stringify(reference.measurements)).digest("hex");
    assert.equal(measurementsHash, qualification.referenceMeasurementsSha256);
  }
  let provenance = qualification.provenance;
  if (macLoginNotices && browserChannel === "chrome") {
    const supplement = qualification.chromeHttpsParticipant;
    reference = overlayOriginalVisuals(reference, supplement.visualOverrides);
    const measured = Object.fromEntries(Object.keys(supplement.visualOverrides.measurements)
      .map(key => [key, reference.measurements[key].httpsParticipant]));
    assert.equal(createHash("sha256").update(JSON.stringify(measured)).digest("hex"), supplement.provenance.capturedSourceSha256);
    provenance = { ...provenance, chromeHttpsParticipant: supplement.provenance };
  }
  const browserVersion = macLoginNotices ? qualification.browserVersions[browserChannel || "lockfile"] : qualification.browserVersion;
  reference.visualProfile = { source: qualification.source, platform: qualification.platform, browserVersion,
    browserMode: qualification.browserMode, provenance };
  reference.unqualifiedVisualCases = profile.unqualifiedCases.filter(key => key.startsWith(`${name}/`)).map(key => key.slice(name.length + 1));
  console.log(`original_visual_reference=${name}/${qualification.platform}/${browserVersion}/${qualification.source.commit}`);
  return reference;
}
export function assertOriginalVisualBrowser(browser, reference) {
  if (reference.visualProfile) assert.equal(browser.version(), reference.visualProfile.browserVersion, "The measured Source and rewrite must use the exact same Chromium version.");
}
export function assertOriginalVisualCase(reference, key) {
  assert.ok(!reference.unqualifiedVisualCases?.includes(key), `The Original visual case ${key} still needs platform qualification.`);
}
