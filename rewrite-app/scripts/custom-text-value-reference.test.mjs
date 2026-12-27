import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import * as compiledContracts from "@testcenter-rewrite-app/contracts/system-check-custom-texts";
import { BehaviorSubject, firstValueFrom, of } from "rxjs";
import { map, switchMap } from "rxjs/operators";
import ts from "typescript";

const fixtureRoot = new URL("../test-fixtures/original-testcenter/", import.meta.url);
const reference = JSON.parse(readFileSync(new URL("current-custom-text-value-reference.json", fixtureRoot), "utf8"));
assert.equal(reference.originalCommit, "eedae41840cbe90e5547c0211da818bdf620f5aa");
for (const file of reference.files) assert.equal(createHash("sha256").update(file.source).digest("hex"), file.sha256);
const catalogFixture = JSON.parse(readFileSync(new URL(reference.catalogFixture, fixtureRoot), "utf8"));
const catalog = JSON.parse(catalogFixture.files.find(file => file.path.endsWith("custom-texts.json")).source);
function classMembers(filename, source, className, names) {
  const ast = ts.createSourceFile(filename, source, ts.ScriptTarget.Latest, true);
  const declaration = ast.statements.find(node => ts.isClassDeclaration(node) && node.name?.text === className);
  assert.ok(declaration);
  return declaration.members.filter(node => names.includes(node.name?.getText(ast)) || names.includes("constructor") && ts.isConstructorDeclaration(node)).map(node => node.getText(ast)).join("\n");
}
function members(suffix, className, names) {
  const file = reference.files.find(file => file.path.endsWith(suffix));
  return classMembers(suffix, file.source, className, names);
}
const actualSource = `export class ReferenceService { ${members("customtext.service.ts", "CustomtextService", ["customTexts", "addCustomTexts", "addCustomTextsFromDefs", "addCustomText", "getCustomText$", "getCustomText"])} }
export class ReferencePipe { ${members("customtext.pipe.ts", "CustomtextPipe", ["constructor", "transform"])} }
export class ReferenceConfig { constructor(private cts: any) {} ${members("app.config.ts", "AppConfig", ["setCustomTexts"])} }`;
const exports = {};
new Function("exports", "BehaviorSubject", "of", "map", "switchMap", "environment", "customTextsDefault", ts.transpileModule(actualSource, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS }
}).outputText)(exports, BehaviorSubject, of, map, switchMap, { production: true }, catalog);
const moduleUrl = source => `data:text/javascript;base64,${Buffer.from(ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext }
}).outputText).toString("base64")}`;
const participantUrl = moduleUrl(readFileSync(new URL("../packages/contracts/src/participant-custom-texts.ts", import.meta.url), "utf8"));
const participant = await import(participantUrl);
const monitor = await import(moduleUrl(readFileSync(new URL("../packages/contracts/src/monitor-custom-texts.ts", import.meta.url), "utf8")
  .replace('"./participant-custom-texts.js"', JSON.stringify(participantUrl))));
const cases = [
  { name: "defaults precede a template fallback", scopes: [{}] },
  { name: "configured global text", scopes: [{ value: "Global" }] },
  { name: "empty login overrides configured global text", scopes: [{ value: "Global" }, { value: "" }] },
  { name: "whitespace is authored text", scopes: [{ value: " \t " }] },
  { name: "surrounding spaces and line breaks survive", scopes: [{ value: "  Authored\ntext  " }] },
  { name: "zero is text", scopes: [{ value: "0" }] },
  { name: "latest scope remains exact", scopes: [{ value: "Global" }, { value: "Login" }, { value: "\n Booklet\t" }] }
];
for (const [label, key, helpers] of [["participant", "login_subtitle", participant], ["monitor", "gm_headline", monitor]]) for (const item of cases) {
  const scopes = item.scopes.map(scope => Object.hasOwn(scope, "value") ? { [key]: scope.value } : {});
  const effective = Object.assign({}, ...scopes);
  const service = new exports.ReferenceService(); new exports.ReferenceConfig(service).setCustomTexts(scopes[0]);
  for (const scope of scopes.slice(1)) service.addCustomTexts(scope);
  const resolve = label === "participant" ? helpers.resolveParticipantCustomText : helpers.resolveMonitorCustomText;
  const value = label === "participant" ? helpers.resolveParticipantCustomTextValue : helpers.resolveMonitorCustomTextValue;
  test(`${label} template resolution matches actual Original: ${item.name}`, async () => {
    const expected = await firstValueFrom(new exports.ReferencePipe(service).transform("Template fallback", key));
    assert.equal(resolve(effective, key, "Template fallback"), expected);
  });
  test(`${label} direct value matches actual Original: ${item.name}`, () => {
    // Earlier consumers used the template resolver for direct reads as well.
    assert.equal((value ?? resolve)(effective, key), service.getCustomText(key));
  });
}

assert.equal(createHash("sha256").update(reference.timer.getter).digest("hex"), reference.timer.getterSha256);
assert.equal(createHash("sha256").update(reference.timer.expression).digest("hex"), reference.timer.expressionSha256);
const participantFacadeSource = readFileSync(new URL("../apps/web/src/app/participant-view.facade.ts", import.meta.url), "utf8");
const participantAst = ts.createSourceFile("facade.ts", participantFacadeSource, ts.ScriptTarget.Latest, true);
const facade = participantAst.statements.find(node => ts.isClassDeclaration(node) && node.name?.text === "ParticipantViewFacade");
const lifecycleMethod = facade.members.find(node => ts.isMethodDeclaration(node) && node.name.getText(participantAst) === "getTimerLifecycleEvent");
assert.ok(lifecycleMethod);
const timerExports = {};
new Function("exports", ts.transpileModule(`export class ActualLifecycle { ${lifecycleMethod.getText(participantAst)} }
export class OriginalTimer { timeLeftSeconds = 0; ${reference.timer.getter} }
export class OriginalNotice { constructor(private cts: any) {} message(timer: any) { return ${reference.timer.expression}; } }`, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS }
}).outputText)(timerExports);
for (const prefix of ["", "  Started  ", "\nReady:\t"]) for (const duration of [3, 29, 30, 62, 90, 125]) test(`actual timer notice matches Original prefix and minute formatter: ${JSON.stringify(prefix)}/${duration}s`, () => {
  const key = "booklet_msgTimerStarted", customTexts = { [key]: prefix };
  const service = new exports.ReferenceService(); new exports.ReferenceConfig(service).setCustomTexts(customTexts);
  const originalTimer = Object.assign(new timerExports.OriginalTimer(), { timeLeftSeconds: duration });
  const expected = new timerExports.OriginalNotice(service).message(originalTimer);
  const view = Object.assign(new timerExports.ActualLifecycle(), {
    activeTimerLifecycleEvent: () => ({ kind: "started", durationSeconds: duration, visibleUntilMs: 10000 }), timerTick: () => 0,
    customTextValue: field => participant.resolveParticipantCustomTextValue(customTexts, field)
  });
  assert.equal(view.getTimerLifecycleEvent().message, expected);
});

// Execute the real Angular component method without constructing its injected UI.
const systemSource = readFileSync(new URL("../apps/web/src/app/system-check-view.component.ts", import.meta.url), "utf8");
const systemAst = ts.createSourceFile("system.ts", systemSource, ts.ScriptTarget.Latest, true);
const systemClass = systemAst.statements.find(node => ts.isClassDeclaration(node) && node.name?.text === "SystemCheckViewComponent");
const systemMethod = systemClass.members.find(node => node.name?.getText(systemAst) === "customText");
const systemExports = {};
new Function("exports", "resolveSystemCheckCustomText", ts.transpileModule(`export class ActualSystemCheck { ${systemMethod.getText(systemAst)} }`, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS }
}).outputText)(systemExports, compiledContracts.resolveSystemCheckCustomText);
const systemDefaults = Object.fromEntries(Object.entries(catalog).filter(([key]) => key.startsWith("syscheck_")).map(([key, entry]) => [key, entry.defaultvalue]));
test("all seven system-check defaults match the complete actual Original catalog", () => {
  assert.equal(Object.keys(systemDefaults).length, 7);
  assert.deepEqual(compiledContracts.originalSystemCheckCustomTextDefaults, systemDefaults);
});
for (const key of [...Object.keys(systemDefaults), "login_pagesNaviPrompt"]) for (const item of cases) test(`actual system-check method matches the Original pipe: ${key}/${item.name}`, async () => {
  const scopes = item.scopes.map(scope => Object.hasOwn(scope, "value") ? { [key]: scope.value } : {});
  const global = scopes[0], local = Object.assign({}, ...scopes.slice(1));
  const service = new exports.ReferenceService(); new exports.ReferenceConfig(service).setCustomTexts(global);
  service.addCustomTexts(local);
  const view = Object.assign(new systemExports.ActualSystemCheck(), { applicationSettings: { settings: () => ({ customTexts: global }) }, systemCheck: { customTexts: local } });
  const expected = await firstValueFrom(new exports.ReferencePipe(service).transform("Template fallback", key));
  assert.equal(view.customText(key, "Template fallback"), expected);
});

test("native Systemcheck gives current Testtakers texts priority over global and below check texts", async () => {
  const key = "syscheck_questionsintro";
  const texts = value => ({ [key]: value });
  const global = texts("Global");
  const binding = { authenticated: true, token: "current" };
  for (const [roster, check] of [
    [texts("Gruppe Ω"), {}],
    [texts("Gruppe Ω"), texts("Systemcheck")],
    [texts("Gruppe Ω"), texts("")],
    [texts(""), {}]
  ]) {
    const service = new exports.ReferenceService();
    new exports.ReferenceConfig(service).setCustomTexts(global);
    service.addCustomTexts(roster);
    service.addCustomTexts(check);
    const view = Object.assign(new systemExports.ActualSystemCheck(), {
      nativeBinding: binding,
      native: { current: actor => actor === binding, session: { access: () => ({ token: binding.token, customTexts: roster }) } },
      applicationSettings: { settings: () => ({ customTexts: global }) },
      systemCheck: { customTexts: check }
    });
    const expected = await firstValueFrom(new exports.ReferencePipe(service).transform("Template fallback", key));
    assert.equal(view.customText(key, "Template fallback"), expected);
  }
});

test("native Systemcheck reads refreshed current texts and ignores other or retired sessions", () => {
  const key = "syscheck_intro";
  const binding = { authenticated: true, token: "current" };
  let current = true;
  let access = { token: binding.token, customTexts: { [key]: "Original actor" } };
  const view = Object.assign(new systemExports.ActualSystemCheck(), {
    nativeBinding: binding,
    native: { current: () => current, session: { access: () => access } },
    applicationSettings: { settings: () => ({ customTexts: { [key]: "Global" } }) },
    systemCheck: { customTexts: {} }
  });
  assert.equal(view.customText(key, "Template fallback"), "Original actor");
  access = { ...access, customTexts: { [key]: "Refreshed current actor" } };
  assert.equal(view.customText(key, "Template fallback"), "Refreshed current actor");
  current = false;
  assert.equal(view.customText(key, "Template fallback"), "Global");
  current = true;
  access = { ...access, token: "replacement" };
  assert.equal(view.customText(key, "Template fallback"), "Global");
  access = { token: "", customTexts: { [key]: "Anonymous custom text" } };
  view.nativeBinding = { ...binding, authenticated: false, token: "" };
  assert.equal(view.customText(key, "Template fallback"), "Global");
});

const templateFallbacks = {};
for (const file of reference.files.filter(file => file.path.endsWith(".html"))) {
  for (const [, expression, key] of file.source.matchAll(/((?:'(?:\\.|[^'\\])*'\s*(?:\+\s*)?)+)\|\s*customtext\s*:\s*'([^']+)'/g)) {
    templateFallbacks[key] = new Function(`return (${expression});`)();
  }
}
assert.equal(templateFallbacks.gm_add_custom_filter, "Eigenen Filter hinzufügen");
for (const item of cases) test(`runtime-only filter text matches the actual Original template: ${item.name}`, async () => {
  const key = "gm_add_custom_filter", scopes = item.scopes.map(scope => Object.hasOwn(scope, "value") ? { [key]: scope.value } : {});
  const service = new exports.ReferenceService(); new exports.ReferenceConfig(service).setCustomTexts(scopes[0]);
  for (const scope of scopes.slice(1)) service.addCustomTexts(scope);
  const expected = await firstValueFrom(new exports.ReferencePipe(service).transform(templateFallbacks[key], key));
  assert.equal(monitor.resolveMonitorCustomText(Object.assign({}, ...scopes), key), expected);
  assert.ok(!monitor.originalMonitorCustomTextKeys.includes(key));
});
for (const key of Object.keys(systemDefaults)) test(`Original system-check fallback or documented word spacing is retained: ${key}`, () => {
  const files = ["original-system-check-content.component.ts", "original-system-check-questionnaire.component.ts", "original-system-check-unit.component.ts", "original-system-check-report.component.ts"];
  const expressions = files.flatMap(file => {
    const source = readFileSync(new URL(`../apps/web/src/app/${file}`, import.meta.url), "utf8");
    return [...source.matchAll(/view\.customText\('([^']+)', ('(?:\\.|[^'\\])*')\)/g)].filter(([, field]) => field === key).map(([, , text]) => new Function(`return (${text});`)());
  });
  assert.equal(expressions.length, 1, key);
  // The source joins "das" + "Sie" without a space in this one fallback.
  // Keep the correctly spaced wording from the Original catalog in the UI.
  const expected = key === "syscheck_report_aboutPassword" ? systemDefaults[key] : templateFallbacks[key];
  assert.equal(expressions[0], expected, key);
});

// Run the actual Original controller consumers as well as its resolver: direct
// reads deliberately do not share the template pipe's empty-value fallback.
const directExports = {};
const directSource = `export class OriginalController {
 ${members("test-controller.service.ts", "TestControllerService", ["setUnitNavigationRequest", "checkAndSolveTimer", "checkAndSolveCompleteness", "checkAndSolveLeaveLocks"])}
}
export class OriginalComponent {
 ${members("test-controller.component.ts", "TestControllerComponent", ["handleTimer", "requestFullScreen"])}
}
export class ActualParticipant {
 ${facade.members.filter(node => ["veronaErrorText", "controllerErrorText", "leaveLockConfirmationTitle", "leaveLockConfirmationText", "completeRunWithConfirmation", "describeNavigationReasons", "presentNavigationDenial"].includes(node.name?.getText(participantAst))).map(node => node.getText(participantAst)).join("\n")}
}`;
new Function("exports", "of", "UnitNavigationTarget", "MaxTimerEvent", ts.transpileModule(directSource, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS }
}).outputText)(directExports, of, { ERROR: "error" }, { STEP: "step" });

test("native rest-time warnings follow the displayed tick and preserve the saved balance", async () => {
  const nativeRoot = new URL("../apps/web/src/app/native-participant/test-controller/", import.meta.url);
  const readMembers = (file, className, names) =>
    classMembers(file, readFileSync(new URL(file, nativeRoot), "utf8"), className, names);
  const { TimerData, NativeController } = await import(moduleUrl(`
const MaxTimerEvent = { STEP: "STEP" };
export class TimerData {
  ${readMembers("classes/test-controller.classes.ts", "TimerData",
    ["timeLeftSeconds", "id", "type", "constructor", "displayedSeconds", "timeLeftString"])}
}
export class NativeController {
  ${readMembers("components/test-controller/test-controller.component.ts", "TestControllerComponent", ["handleTimer"])}
}`));
  const notices = [], writes = [];
  const controller = Object.assign(new NativeController(), {
    tcs: {
      timers: {}, timerWarningPoints: [1, 0], shouldShowConfirmationUI: () => true,
      addToTestStateBuffer: (key, payload) => writes.push([key, JSON.parse(payload)])
    },
    cts: { getCustomText: () => "Noch %s Minuten" },
    snackBar: { open: text => notices.push(text) }
  });
  const tick = async (seconds, visible, expectedNotices, displayBalance) => {
    await controller.handleTimer(new TimerData(seconds, "block", "STEP", displayBalance));
    assert.equal(controller.timerValue.timeLeftSeconds, seconds);
    assert.equal(controller.timerValue.timeLeftString, visible);
    assert.equal(controller.tcs.timers.block, seconds / 60);
    assert.deepEqual(notices, expectedNotices);
  };
  await tick(62, "1:01", []);
  await tick(61, "1:00", ["Noch 1 Minuten"]);
  // The stored clock can still have 62 seconds when the paused display was 1:00.
  await tick(62, "0:59", ["Noch 1 Minuten"], 60);
  await tick(60, "0:59", ["Noch 1 Minuten"]);
  await tick(1, "0:00", ["Noch 1 Minuten", "Noch 0 Minuten"]);
  assert.deepEqual(writes, [["TESTLETS_TIMELEFT", { block: 1 }]]);
});

function directFixture(item, keys) {
  const scopes = item.scopes.map(scope => Object.hasOwn(scope, "value") ? Object.fromEntries(keys.map(key => [key, scope.value])) : {});
  const service = new exports.ReferenceService(); new exports.ReferenceConfig(service).setCustomTexts(scopes[0]);
  for (const scope of scopes.slice(1)) service.addCustomTexts(scope);
  const effective = Object.assign({}, ...scopes);
  const actual = Object.assign(new directExports.ActualParticipant(), {
    // Bind the shipped resolvers, including their different empty semantics.
    customText: (key, fallback) => participant.resolveParticipantCustomText(effective, key, fallback),
    customTextValue: key => participant.resolveParticipantCustomTextValue(effective, key),
    customTextFormat: (key, fallback, ...values) => participant.resolveAndFormatParticipantCustomText(effective, key, values, fallback)
  });
  const original = Object.assign(new directExports.OriginalController(), { cts: service });
  return { actual, original, service };
}
for (const item of cases) {
  test(`both actual error surfaces match the Original direct error dialog: ${item.name}`, async () => {
    const { actual, original } = directFixture(item, ["booklet_errormessage"]);
    let message;
    Object.assign(original, { booklet: {}, closeAllBuffers: async () => ({}), messageService: { showErrorDialog: text => { message = text; } } });
    assert.equal(await original.setUnitNavigationRequest("error"), false);
    assert.equal(actual.veronaErrorText, message);
    assert.equal(actual.controllerErrorText, message);
  });
  for (const scope of ["unit", "testlet"]) test(`actual ${scope} leave dialog matches Original authored values: ${item.name}`, async () => {
    const { actual, original } = directFixture(item, [`booklet_warningLeaveTitle-${scope}`, `booklet_warningLeaveTextPrompt-${scope}`]);
    const parent = { id: "old-block", restrictions: { lockAfterLeaving: { scope, confirm: true } } };
    const expected = await firstValueFrom(original.checkAndSolveLeaveLocks({ parent }, { parent: { id: "new-block" } }));
    assert.equal(expected.kind, "confirm");
    const lock = { scope, confirm: true, detail: "Rewrite detail must not replace authored empty text" };
    assert.equal(actual.leaveLockConfirmationTitle(lock), expected.title);
    assert.equal(actual.leaveLockConfirmationText(lock), expected.content);
  });
  test(`actual timed completion confirmation matches Original: ${item.name}`, async () => {
    const { actual, original } = directFixture(item, ["booklet_warningLeaveTimerBlockTitle", "booklet_warningLeaveTimerBlockTextPrompt"]);
    Object.assign(original, { currentTimerId: "timer", testlets: { timer: { restrictions: { timeMax: { leave: "confirm" } } } }, testMode: { forceTimeRestrictions: true } });
    const expected = await firstValueFrom(original.checkAndSolveTimer({}, null));
    let confirmation;
    Object.assign(actual, { player: { testletTimer: { leave: "confirm", displayLabel: "Own block" } }, readCurrentRunState: () => ({ executionMode: { forceTimeRestrictions: true } }), requestConfirmation: async value => { confirmation = value; return false; } });
    await actual.completeRunWithConfirmation();
    assert.equal(confirmation.title, expected.title);
    assert.equal(confirmation.message, expected.content);
  });
  for (const reasons of [["presentationIncomplete"], ["responsesIncomplete"], ["presentationIncomplete", "responsesIncomplete"]]) test(`actual navigation denial matches Original direct reasons ${reasons.join("+")}: ${item.name}`, async () => {
    const keys = ["booklet_msgNavigationDeniedTitle", ...reasons.map(reason => `booklet_msgNavigationDeniedText_${reason}`)];
    const { actual, original } = directFixture(item, keys);
    Object.assign(original, { checkCompleteness: () => reasons, testMode: { forceNaviRestrictions: true }, _navigationDenial$: { next() {} } });
    const expected = await firstValueFrom(original.checkAndSolveCompleteness({ sequenceId: 1 }, { sequenceId: 2 }));
    const rewriteReasons = reasons.map(reason => reason === "presentationIncomplete" ? "presentation_incomplete" : "response_incomplete");
    assert.equal(actual.describeNavigationReasons(rewriteReasons), expected.infoDialog.content);
    let advisory;
    Object.assign(actual, { clearNavigationAdvisory() {}, readCurrentRunState: () => ({ booklet: { policy: { display: { silentMode: false } } }, navigation: { forwardDeniedReasons: rewriteReasons } }), navigationAdvisory: { set: value => { advisory = value; } }, uiState: { renderVersion: { update() {} } } });
    actual.presentNavigationDenial("forward");
    if (expected.infoDialog.content) assert.deepEqual(advisory, { title: expected.infoDialog.title, message: expected.infoDialog.content });
  });
}

const playerMember = facade.members.find(node => node.name?.getText(participantAst) === "player");
let warningExpression;
function findWarning(node) {
  if (ts.isPropertyAssignment(node) && node.name.getText(participantAst) === "warningMessage") {
    assert.ok(ts.isConditionalExpression(node.initializer));
    warningExpression = node.initializer.whenTrue.getText(participantAst);
  }
  ts.forEachChild(node, findWarning);
}
findWarning(playerMember);
assert.ok(warningExpression);
const actualTimerWarning = new Function("activeWarning", `return ${warningExpression};`);
const nativeController = new URL("../apps/web/src/app/native-participant/test-controller/components/test-controller/test-controller.component", import.meta.url);
const controllerTemplate = readFileSync(new URL(nativeController.href + ".html"), "utf8");
assert.match(controllerTemplate, /\{\{\s*fullscreenPromptText\$\s*\|\s*async\s*\}\}/u);
const controllerSource = ts.createSourceFile("controller.ts", readFileSync(new URL(nativeController.href + ".ts"), "utf8"), ts.ScriptTarget.Latest, true);
const controller = controllerSource.statements.find(node => ts.isClassDeclaration(node) && node.name?.text === "TestControllerComponent");
const fullscreenField = controller.members.find(node => ts.isPropertyDeclaration(node) && node.name?.getText(controllerSource) === "fullscreenPromptText$");
const actualFullscreenText = new Function(`return ${fullscreenField.initializer.getText(controllerSource)};`);
for (const text of [undefined, "", " \t ", "  Own text  ", "%s / %s", "%%s", "0"]) {
  test(`actual timer warning keeps raw text and replaces only the first token: ${JSON.stringify(text)}`, async () => {
    const item = { scopes: [text === undefined ? {} : { value: text }] };
    const { actual, service } = directFixture(item, ["booklet_msgSoonTimeOver"]);
    let expected;
    const original = Object.assign(new directExports.OriginalComponent(), {
      cts: service, tcs: { timers: {}, timerWarningPoints: [2], shouldShowConfirmationUI: () => true, addToTestStateBuffer() {} },
      snackBar: { open: value => { expected = value; } }
    });
    await original.handleTimer({ type: "step", id: "timer", timeLeftSeconds: 120 });
    assert.equal(actualTimerWarning.call(actual, { minutes: 2 }), expected);
  });
  test(`actual fullscreen prompt matches Original direct service read: ${JSON.stringify(text)}`, async () => {
    const item = { scopes: [text === undefined ? {} : { value: text }] };
    const { service } = directFixture(item, ["booklet_requestFullscreen"]);
    let expected;
    const original = Object.assign(new directExports.OriginalComponent(), {
      cts: service, mainDataService: { isFullScreen: false },
      messageService: { showConfirmDialog: value => { expected = value.content; return of(false); } }
    });
    await original.requestFullScreen();
    assert.equal(await firstValueFrom(actualFullscreenText.call({ cts: service })), expected);
  });
}

const runtimeSource = readFileSync(new URL("../apps/web/src/app/runtime-view.facade.ts", import.meta.url), "utf8");
const runtimeAst = ts.createSourceFile("runtime.ts", runtimeSource, ts.ScriptTarget.Latest, true);
const runtimeClass = runtimeAst.statements.find(node => ts.isClassDeclaration(node) && node.name?.text === "RuntimeViewFacade");
const runtimeVariables = runtimeAst.statements.filter(ts.isVariableStatement).flatMap(node => node.declarationList.declarations);
const filterMaps = Object.fromEntries(["monitorFilterTargetTextKeys", "monitorFilterTypeTextKeys"].map(name => {
  const declaration = runtimeVariables.find(node => node.name.getText(runtimeAst) === name);
  return [name, new Function(`return (${declaration.initializer.getText(runtimeAst)});`)()];
}));
const monitorExports = {};
const runtimeMembers = ["monitorValue", "monitorText", "monitorProfileFilterLabel", "monitorCustomFilterTargetOptions", "monitorCustomFilterTypeOptions", "monitorGotoRestorationMessage", "issueMonitorGoto", "issueMonitorUnlockTest"];
new Function("exports", "of", "resolveMonitorCustomText", "resolveMonitorCustomTextValue", ...Object.keys(filterMaps), ts.transpileModule(`
export class ActualMonitor { ${runtimeClass.members.filter(node => runtimeMembers.includes(node.name?.getText(runtimeAst))).map(node => node.getText(runtimeAst)).join("\n")} }
export class OriginalFilter { ${members("add-filter-dialog.component.ts", "AddFilterDialogComponent", ["updateFilterId", "isStringArray"])} }
export class OriginalMonitor { ${members("group-monitor.component.ts", "GroupMonitorComponent", ["commandResponseToMessage"])} }
`, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText)(monitorExports, of, monitor.resolveMonitorCustomText, monitor.resolveMonitorCustomTextValue, ...Object.values(filterMaps));

function monitorFixture(overrides, scopes = [overrides]) {
  const service = new exports.ReferenceService(); new exports.ReferenceConfig(service).setCustomTexts(scopes[0]);
  for (const scope of scopes.slice(1)) service.addCustomTexts(scope);
  return { service, actual: Object.assign(new monitorExports.ActualMonitor(), { effectiveMonitorCustomTexts: overrides }) };
}
const filterTargets = Object.keys(filterMaps.monitorFilterTargetTextKeys), filterTypes = Object.keys(filterMaps.monitorFilterTypeTextKeys);
const filterInterfaces = reference.files.find(file => file.path.endsWith("group-monitor.interfaces.ts")).source;
const interfacesAst = ts.createSourceFile("interfaces.ts", filterInterfaces, ts.ScriptTarget.Latest, true);
const originalLists = interfacesAst.statements.filter(ts.isVariableStatement).flatMap(node => node.declarationList.declarations);
for (const [name, values] of [["testSessionFilterTargetLists", filterTargets], ["testSessionFilterTypeLists", filterTypes]]) {
  const literal = originalLists.find(node => node.name.getText(interfacesAst) === name).initializer;
  const parsed = new Function(ts.transpileModule(`return ${literal.getText(interfacesAst)};`, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText)();
  test(`all actual Original ${name} are represented in the text comparison`, () => assert.deepEqual([...values].sort(), [...parsed.basic, ...parsed.advanced].sort()));
}
const targetTextKeys = filterTargets.map(target => `gm_filter_target_${target}`), columnTextKeys = filterTargets.map(target => `gm_col_${target}`), typeTextKeys = filterTypes.map(type => `gm_filter_type_${type}`);
for (const [name, value] of [["default", undefined], ["empty", ""], ["padded", "  Authored\ntext  "], ["custom", "CUSTOM"]]) for (const target of filterTargets) for (const type of filterTypes) for (const not of [false, true]) test(`actual generated filter label matches Original ${name}/${target}/${type}/${not}`, () => {
  const overrides = value === undefined ? {} : Object.fromEntries([...targetTextKeys, ...typeTextKeys, "gm_filter_not"].map(key => [key, value]));
  const { service, actual } = monitorFixture(overrides);
  const filter = { id: "", label: "", target, type, not, value: target === "state" ? ["VALUE"] : "VALUE" };
  const expected = Object.assign(new monitorExports.OriginalFilter(), { cts: service, filter: structuredClone(filter) });
  expected.updateFilterId();
  assert.equal(actual.monitorProfileFilterLabel(filter), expected.filter.label);
});

const filterTemplate = reference.files.find(file => file.path.endsWith("add-filter-dialog.component.html")).source;
assert.ok(filterTemplate.includes("('' | customtext : 'gm_col_' + target | async) || (target | customtext : 'gm_filter_target_' + target | async)"));
assert.ok(filterTemplate.includes("type | customtext : 'gm_filter_type_' + type | async"));
assert.ok(filterTemplate.includes("'Nicht' | customtext : 'gm_filter_not' | async"));
const nativeMonitorRoot = new URL("../apps/web/src/app/native-monitor/", import.meta.url);
const nativeFilterTemplate = readFileSync(new URL("group-monitor/components/add-filter-dialog/add-filter-dialog.component.html", nativeMonitorRoot), "utf8");
const negationExpression = nativeFilterTemplate.match(/\{\{\s*(customtext\([^}]*'gm_filter_not'[^}]+)\s*\}\}/u)[1].trim();
const actualNegationToggle = new Function("customtext", `return ${negationExpression};`);
const nativePipeFile = "shared/pipes/customtext/customtext.pipe.ts";
const { NativeMonitorText } = await import(moduleUrl(`
export class NativeMonitorText {
  constructor(private cts) {}
  ${classMembers(nativePipeFile, readFileSync(new URL(nativePipeFile, nativeMonitorRoot), "utf8"), "CustomtextPipe", ["transform"])}
}
`));
for (const item of cases) test(`actual negation toggle keeps its distinct Original template fallback: ${item.name}`, async () => {
  const scopes = item.scopes.map(scope => Object.hasOwn(scope, "value") ? { gm_filter_not: scope.value } : {});
  const { service } = monitorFixture(Object.assign({}, ...scopes), scopes);
  const expected = await firstValueFrom(new exports.ReferencePipe(service).transform("Nicht", "gm_filter_not"));
  const nativePipe = new NativeMonitorText(service);
  assert.equal(actualNegationToggle(nativePipe.transform.bind(nativePipe)), expected);
});
const dropdownCases = [
  ["defaults", {}],
  ["filter-only", Object.fromEntries(targetTextKeys.map(key => [key, "FILTER"]))],
  ["column-only", Object.fromEntries(columnTextKeys.map(key => [key, "COLUMN"]))],
  ["empty-columns", Object.fromEntries([...columnTextKeys.map(key => [key, ""]), ...targetTextKeys.map(key => [key, "FILTER"])])],
  ["empty-all", Object.fromEntries([...columnTextKeys, ...targetTextKeys, ...typeTextKeys].map(key => [key, ""]))],
  ["padded", Object.fromEntries([...columnTextKeys, ...targetTextKeys, ...typeTextKeys].map(key => [key, "  Authored\ntext  "]))]
];
for (const [name, overrides] of dropdownCases) {
  for (const target of filterTargets) test(`actual filter target option follows both Original pipes: ${name}/${target}`, async () => {
    const { service, actual } = monitorFixture(overrides), pipe = new exports.ReferencePipe(service);
    const expected = await firstValueFrom(pipe.transform("", `gm_col_${target}`)) || await firstValueFrom(pipe.transform(target, `gm_filter_target_${target}`));
    assert.equal(actual.monitorCustomFilterTargetOptions.find(option => option.value === target).label, expected);
  });
  for (const type of filterTypes) test(`actual filter type option follows Original template fallback: ${name}/${type}`, async () => {
    const { service, actual } = monitorFixture(overrides);
    const expected = await firstValueFrom(new exports.ReferencePipe(service).transform(type, `gm_filter_type_${type}`));
    assert.equal(actual.monitorCustomFilterTypeOptions.find(option => option.value === type).label, expected);
  });
}
for (const item of cases) {
  const keys = ["gm_control_goto_unlock_blocks_confirm_headline", "gm_control_goto_unlock_blocks_confirm_text", "gm_control_unlock_success_warning"];
  const scopes = item.scopes.map(scope => Object.hasOwn(scope, "value") ? Object.fromEntries(keys.map(key => [key, scope.value])) : {});
  test(`actual monitor go-to confirmation retains Original direct values: ${item.name}`, async () => {
    const { service, actual } = monitorFixture(Object.assign({}, ...scopes), scopes);
    let confirmation;
    Object.assign(actual, { canIssueMonitorGoto: true, monitorBlockNavigationTargets: [], selectedOpenMonitorRun: null,
      monitorGotoRestoration: () => ({ affectedCount: 1, remainingSeconds: 120 }), formatMonitorMinutes: () => "2",
      monitorFormattedText: (key, replacements) => monitor.formatMonitorCustomText({}, key, replacements),
      confirmation: { confirm: async value => { confirmation = value; return false; } } });
    await actual.issueMonitorGoto();
    assert.equal(confirmation.title, service.getCustomText(keys[0]));
    assert.equal(confirmation.message, `${service.getCustomText(keys[1])}\n\nZeitgesteuerter Block: 2 Minute(n) · 1 run`);
  });
  test(`actual monitor unlock notice matches Original command-response consumer: ${item.name}`, () => {
    const { service, actual } = monitorFixture(Object.assign({}, ...scopes), scopes);
    const sourceMonitor = Object.assign(new monitorExports.OriginalMonitor(), { cts: service });
    const expected = sourceMonitor.commandResponseToMessage({ commandType: "unlock", testIds: ["owned-run"] });
    Object.assign(actual, { canUseMonitorRunActions: true, runtime: {}, viewState: { onActionAsync: action => action() },
      runtimeService: { issueMonitorRunCommand: (type, payload, accepted) => { assert.equal(type, "unlock_test"); accepted(); } } });
    actual.issueMonitorUnlockTest();
    assert.equal(actual.runtime.monitorCommandNotice, expected.replacements[2]);
  });
}

for (const configuredTarget of [false, true]) test(`authored profile name keeps column and generated target text independent: explicit target ${configuredTarget}`, () => {
  const overrides = { gm_col_personLabel: "UI Candidate", gm_filter_type_substring: "UI Contains", gm_filter_not: "UI Excluding",
    ...(configuredTarget ? { gm_filter_target_personLabel: "UI Filter Target" } : {}) };
  const { actual } = monitorFixture(overrides);
  const filter = { id: "owned", label: "Current participant", target: "personLabel", type: "substring", not: true, value: "student-ui", subValue: null };
  assert.equal(actual.monitorCustomFilterTargetOptions.find(option => option.value === "personLabel").label, "UI Candidate");
  assert.equal(actual.monitorProfileFilterLabel(filter), `Current participant — ${configuredTarget ? "UI Filter Target" : "personLabel"} UI Contains UI Excluding student-ui`);
});
