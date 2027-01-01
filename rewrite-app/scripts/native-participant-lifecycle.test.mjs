import test from 'node:test';
import {nativeUnitJournalFixture} from './native-unit-journal.test.mjs';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import {resolve,dirname} from 'node:path';
import {pathToFileURL,fileURLToPath} from 'node:url';
import {brotliDecompressSync} from 'node:zlib';
const app=fileURLToPath(new URL('..',import.meta.url));
const root=resolve(app,'apps/web/src/app/native-participant');
const require=createRequire(resolve(app,'package.json')),ts=require('typescript'),rx=require('rxjs'),ops=require('rxjs/operators');
await import(pathToFileURL(require.resolve('@angular/compiler')).href);
const {signal}=await import(pathToFileURL(require.resolve('@angular/core')).href);
const http=await import(pathToFileURL(require.resolve('@angular/common/http')).href);
class MaterialDialog{}class CdkDialog{}class MaterialSnack{}class OwnedEnvironment{}class OwnedDocument{}
const bindings=new Map(),cache=new Map();class Session{}class Settings{}class Tcs{}class HttpError extends Error{constructor(status,body){super(body);this.status=status;this.body=body;}}
const navigationTypes={Router:class{},NavigationEnd:class{constructor(id){this.id=id;}},NavigationCancel:class{constructor(id){this.id=id;}},NavigationError:class{constructor(id){this.id=id;}}};
let publishSettings;
const angular={signal,effect:callback=>{publishSettings=callback;},untracked:callback=>callback(),EnvironmentInjector:OwnedEnvironment,Injectable:()=>value=>value,InjectionToken:class{constructor(name){this.name=name;}},inject:key=>{assert.ok(bindings.has(key),'missing '+String(key?.name));return bindings.get(key);}};
function load(file){
 file=resolve(root,file);if(file.endsWith('.js'))return require(file);if(cache.has(file))return cache.get(file);const exports={};cache.set(file,exports);
 const source=file.endsWith('/native-owned-router.ts')&&process.env.NATIVE_PARTICIPANT_ROUTER_SOURCE_FILE?readFileSync(process.env.NATIVE_PARTICIPANT_ROUTER_SOURCE_FILE,'utf8'):readFileSync(file,'utf8');
 const code=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,experimentalDecorators:true}}).outputText;
 new Function('exports','require',code)(exports,spec=>{
  if(spec==='@angular/core')return angular;if(spec==='@angular/common')return {DOCUMENT:OwnedDocument};if(spec==='@angular/cdk/dialog')return {Dialog:CdkDialog};if(spec==='@angular/material/dialog')return {MatDialog:MaterialDialog};if(spec==='@angular/material/snack-bar')return {MatSnackBar:MaterialSnack};if(spec==='@angular/common/http')return http;if(spec==='@angular/router')return navigationTypes;if(spec.startsWith('@angular/'))return new Proxy({}, {get:()=>class{}});if(spec==='rxjs')return rx;if(spec==='rxjs/operators')return ops;
  if(spec.endsWith('application-settings.service'))return{ApplicationSettingsService:Settings};
  if(spec.endsWith('native-session.service'))return{NativeMonitorSessionService:Session,NativeMonitorHttpError:HttpError};
  if(spec.endsWith('test-controller.service'))return{TestControllerService:Tcs};
  if(spec.endsWith('code-input.component'))return{CodeInputComponent:class{}};
  if(spec.endsWith('unithost.component'))return{UnithostComponent:class{}};
  if(spec.endsWith('shared.module'))return{WebsocketBackendService:load('shared/services/websocket-backend.service.ts').WebsocketBackendService,TestMode:load('shared/classes/test-mode.class.ts').TestMode};
  if(spec.endsWith('worker.util'))return{createTicker:()=>{throw Error('Unexpected worker in buffer fixture');}};
  if(spec==='@iqb/responses')return require(spec);
  if(spec.startsWith('.')&&spec.endsWith('.json'))return {default:JSON.parse(readFileSync(resolve(dirname(file),spec),'utf8'))};
  if(spec.startsWith('.'))return load(resolve(dirname(file),spec.endsWith('.js')?spec:spec+'.ts'));return require(spec);
 });return exports;
}
const tokens=load('native-tokens.ts'),{NativeHttpClient}=load('native-http-client.ts'),{CommandService}=load('test-controller/services/command.service.ts');

test('a shared Booklet parser error keeps its XML diagnosis in the participant runtime', () => {
  const {AppError} = load('app.interfaces.ts');
  const {AppError: ParserError} = load('../native-monitor/app.interfaces.ts');
  const error = new ParserError({type: 'xml', label: 'Invalid XML', description: 'wrong root-tag'});
  assert.ok(error instanceof AppError);
  assert.equal(error.description, 'wrong root-tag');
});

const memberFrom = (path, className) => {
  const file = resolve(root, path);
  const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
  const controller = source.statements.find(node => ts.isClassDeclaration(node) && node.name.text === className);
  return name => controller.members.find(node => node.name?.getText() === name);
};

test('only the 19.2 group monitor preview forces the Unit menu in addition to review and trial', () => {
  const {TestMode} = load('shared/classes/test-mode.class.ts');
  const previous = globalThis.document;
  try {
    for (const profile of [undefined, '19.0', '19.2', '19.0', undefined]) {
      globalThis.document = {head: {querySelector: selector =>
        selector === 'meta[name="testcenter-original-ui-version"]' && profile ? {content: profile} : null}};
      const monitor = new TestMode('monitor-group');
      assert.equal(monitor.showUnitMenu, profile === '19.2');
      assert.equal(monitor.saveResponses, false);
      assert.equal(monitor.receiveRemoteCommands, false);
      for (const role of ['RUN-REVIEW', 'RUN-TRIAL']) assert.equal(new TestMode(role).showUnitMenu, true);
      for (const role of ['MONITOR-STUDY', 'SYS-CHECK-LOGIN', 'RUN-HOT-RETURN', 'RUN-HOT-RESTART',
        'RUN-DEMO', 'RUN-SIMULATION']) assert.equal(new TestMode(role).showUnitMenu, false);
    }
  } finally {
    if (previous === undefined) delete globalThis.document;
    else globalThis.document = previous;
  }
});

test('manual reload uses the current player report and save receipt only once and cancels on retirement', async () => {
  const member = memberFrom('test-controller/components/test-controller/test-controller.component.ts', 'TestControllerComponent');
  const code = ts.transpileModule('class Controller {' + member('reload').getText() + '}',
    {compilerOptions: {target:ts.ScriptTarget.ES2022}}).outputText;
  assert.match(member('ngOnDestroy').getText(), /this\.reloadScope\.abort\(\)/);
  for (const action of ['reload', 'replace', 'retire', 'destroy', 'unsecured', 'cancel', 'failure']) {
    const calls = [];
    const view = {location:{reload: () => calls.push('reload')}};
    const controller = new Function('window', code + '\nreturn new Controller();')(view);
    const save = Promise.withResolvers(), report = Promise.withResolvers(), cache = Promise.withResolvers();
    let player = {};
    const channel = {
      ownedLease: () => player,
      hold: () => { calls.push('hold'); return () => calls.push('release'); },
      prepareUnitMove: () => report.promise
    };
    Object.assign(controller, {
      reloadScope:new AbortController(), ownedTestId:'5', nativeHttp:{isCurrent:true},
      apiService:{channel}, sharedBs:{refreshShell: () => cache.promise},
      runErrors:{handleError: error => calls.push(error.message)},
      tcs:{testId:'5', closeAllBuffers: (reason, state) => { calls.push([reason, state]); return save.promise; }}
    });
    const result = controller.reload();
    await controller.reload();
    assert.deepEqual(calls, ['hold']);
    report.resolve(action !== 'cancel');
    await Promise.resolve();
    if (action === 'cancel') {
      await result;
      assert.deepEqual(calls, ['hold','release']);
      continue;
    }
    assert.deepEqual(calls, ['hold', ['reload', 'saved']]);
    if (action === 'replace') player = {};
    if (action === 'retire') controller.nativeHttp.isCurrent = false;
    if (action === 'destroy') controller.reloadScope.abort();
    if (action === 'unsecured') controller.nativeHttp.hasUnsecuredUnitWrites = true;
    if (action === 'failure') save.reject(Error('save failed'));
    else save.resolve();
    await Promise.resolve();
    assert.equal(calls.includes('reload'), false);
    cache.resolve(false);
    await result;
    const outcome = action === 'reload' ? ['reload'] : action === 'failure' ? ['save failed'] : [];
    assert.deepEqual(calls, ['hold', ['reload', 'saved'], ...outcome, 'release']);
    assert.equal(controller.reloading, false);
  }
});

test('participant shell refresh accepts only its own worker and handles missing, retired and older workers', async () => {
  const refresh = memberFrom('native-shared-backend.service.ts', 'NativeSharedBackendService')('refreshShell');
  const code = ts.transpileModule('class Backend {' + refresh.getText() + '}',
    {compilerOptions: {target:ts.ScriptTarget.ES2022}}).outputText;
  const {appShellServiceWorkerScript} = load('../app-shell-service-worker.ts');
  const baseURI = 'https://testcenter.example/app/';
  const navigator = {serviceWorker:{controller:null}};
  let timeout;
  const backend = new Function('navigator','document','appShellServiceWorkerScript','setTimeout',
    code + '\nreturn new Backend();')(navigator,{baseURI},appShellServiceWorkerScript,callback => { timeout = callback; });
  const owner = new AbortController();
  assert.equal(await backend.refreshShell(owner.signal), false);
  let attempts = 0;
  const worker = {scriptURL:baseURI + 'other.js',postMessage: (data, [port]) => {
    attempts++;
    assert.deepEqual(data,{type:'testcenter-refresh-shell-v1'});
    port.postMessage(true);
  }};
  navigator.serviceWorker.controller = worker;
  assert.equal(await backend.refreshShell(owner.signal), false);
  assert.equal(attempts, 0);
  worker.scriptURL = new URL(appShellServiceWorkerScript, baseURI).href;
  assert.equal(await backend.refreshShell(owner.signal), true);
  assert.equal(attempts, 1);
  worker.postMessage = () => { throw Error('worker has stopped'); };
  assert.equal(await backend.refreshShell(owner.signal), false);
  worker.postMessage = () => { attempts++; };
  const obsolete = backend.refreshShell(owner.signal);
  timeout();
  assert.equal(await obsolete, false);
  const retired = backend.refreshShell(owner.signal);
  owner.abort();
  assert.equal(await retired, false);
  assert.equal(await backend.refreshShell(owner.signal), false);
  assert.equal(attempts, 3);
});

test('native pagehide preserves only the current saving Test polling disconnect notification', () => {
  const controller = memberFrom('test-controller/components/test-controller/test-controller.component.ts', 'TestControllerComponent');
  const httpClient = memberFrom('native-http-client.ts', 'NativeHttpClient');
  assert.match(controller('ngOnInit').getText(), /this\.nativeHttp\.onConnectionLoss\(this\.canReportConnectionLoss\)/u);
  assert.match(controller('ngOnDestroy').getText(), /this\.unregisterConnectionLoss\?\.\(\)/u);
  const invoke = node => new Function('event', ts.transpileModule(
    'const listener = ' + node.initializer.getText() + ';', {compilerOptions: {target: ts.ScriptTarget.ES2022}}
  ).outputText + '\nreturn listener(event);');
  const eligible = invoke(controller('canReportConnectionLoss'));
  const hide = invoke(httpClient('pageHide'));
  const events = [];
  const owned = '9007199254740993';
  let connection = 'polling';
  const current = {
    nativeHttp: {isCurrent: true}, ownedTestId: owned,
    tcs: {testId: owned, testMode: {saveResponses: true}},
    cmd: {connectionStatus$: {getValue: () => connection}}
  };
  const client = {
    shouldNotifyConnectionLoss: () => eligible.call(current),
    notifyConnectionLost: () => events.push('notify'),
    retire: () => events.push('retire')
  };
  hide.call(client, {persisted: true});
  assert.deepEqual(events, []);
  current.nativeHttp.isCurrent = false;
  hide.call(client, {persisted: false});
  current.nativeHttp.isCurrent = true;
  current.tcs.testId = '9007199254740992';
  hide.call(client, {persisted: false});
  current.tcs.testId = owned;
  current.tcs.testMode.saveResponses = false;
  hide.call(client, {persisted: false});
  current.tcs.testMode.saveResponses = true;
  connection = 'ws-online';
  hide.call(client, {persisted: false});
  assert.deepEqual(events, ['retire', 'retire', 'retire', 'retire']);
  events.length = 0;
  connection = 'polling';
  hide.call(client, {persisted: false});
  assert.deepEqual(events, ['notify', 'retire']);
});

test('only the current verified Simple Player receives its authored page when restoration is enabled', () => {
  const fromHost = memberFrom('test-controller/components/unithost/unithost.component.ts', 'UnithostComponent');
  const methods = ['simplePageId', 'getPlayerConfig', 'handleStateChangedNotification'].map(name => fromHost(name).getText());
  const code = ts.transpileModule('class Host { ' + methods.join('\n') + ' }',
    { compilerOptions: {target: ts.ScriptTarget.ES2022} }).outputText;
  const Host = new Function('window', 'isVeronaNavigationTarget', code +
    '\nreturn Host;')({location: {origin: 'http://127.0.0.1'}}, () => true);
  const simple = {restoresAuthoredPageIds: true};
  const ordinary = {restoresAuthoredPageIds: false};
  const stale = {restoresAuthoredPageIds: true};
  const unit = {sequenceId: 1, state: {}};
  const other = {sequenceId: 2, state: {}};
  const simplePlayerPages = new WeakMap();
  const host = Object.assign(new Host(), {
    playerLease: simple,
    tcs: {currentUnit: unit, unitAliasMap: {owned: 1, other: 2}, getUnit: index => index === 1 ? unit : other,
      simplePlayerPages, AddToUnitStateBuffer: () => {}, booklet: {config: {restore_current_page_on_return: 'ON'}}},
    mds: {getAuthData: () => ({groupToken: 'owned'})}, bs: {backendUrl: '/'},
    pageService: {updateValidPages: () => {}, currentPageIndex: 1, pages: [{id: '1'}, {id: '2'}]}
  });
  const startPage = (state, requested = host.playerLease) => {
    unit.state = state;
    return host.getPlayerConfig({targets: {}}, requested).startPage;
  };
  assert.equal(startPage({CURRENT_PAGE_NR: '2', CURRENT_PAGE_ID: '0'}), '2');
  assert.equal(startPage({CURRENT_PAGE_ID: '1'}), '2');
  assert.equal(startPage({CURRENT_PAGE_ID: '0'}), '1');
  assert.equal(startPage({CURRENT_PAGE_ID: '-1'}), undefined);
  assert.equal(startPage({CURRENT_PAGE_NR: 'undefined', CURRENT_PAGE_ID: '-1'}), undefined);
  assert.equal(startPage({CURRENT_PAGE_NR: 'null', CURRENT_PAGE_ID: '-1'}), undefined);
  assert.equal(startPage({}), undefined);
  host.handleStateChangedNotification({sessionId: 'owned', playerState: {currentPage: '3'}}, stale);
  host.handleStateChangedNotification({sessionId: 'other', playerState: {currentPage: '3'}}, simple);
  assert.equal(simplePlayerPages.has(unit), false);
  assert.equal(simplePlayerPages.has(other), false);
  host.tcs.AddToUnitStateBuffer = () => { throw new Error('page capture failed'); };
  assert.throws(() => host.handleStateChangedNotification({sessionId: 'owned', playerState: {currentPage: '3'}}, simple),
    /page capture failed/);
  assert.equal(simplePlayerPages.has(unit), false);
  host.tcs.AddToUnitStateBuffer = () => {};
  host.handleStateChangedNotification({sessionId: 'owned', playerState: {currentPage: '3'}}, simple);
  assert.equal(startPage({CURRENT_PAGE_NR: '2', CURRENT_PAGE_ID: '0'}), '3');
  assert.equal(startPage({CURRENT_PAGE_NR: '2', CURRENT_PAGE_ID: '0'}, stale), '0');
  host.playerLease = ordinary;
  host.handleStateChangedNotification({sessionId: 'owned', playerState: {currentPage: '4'}}, ordinary);
  assert.equal(simplePlayerPages.get(unit), '3');
  assert.equal(startPage({CURRENT_PAGE_NR: 'page-2', CURRENT_PAGE_ID: '1'}), '1');
  assert.equal(startPage({CURRENT_PAGE_ID: '-1'}), '-1');
  host.tcs.booklet.config.restore_current_page_on_return = 'OFF';
  assert.equal(startPage({CURRENT_PAGE_ID: '1'}), undefined);
  host.playerLease = simple;
  assert.equal(startPage({CURRENT_PAGE_NR: '2', CURRENT_PAGE_ID: '1'}), undefined);
});

test('only the exact Lottie 1.2.2 release resolves the download URL inside the opaque Player',async()=>{
 const {prepareNativePlayerHtml}=load('native-player-html.ts');
 const fixture=resolve(app,'test-fixtures/original-testcenter/players/iqb-player-lottie-1.2.2.html.br.base64');
 const published=brotliDecompressSync(Buffer.from(readFileSync(fixture,'utf8'),'base64')).toString('utf8');
 const previous='new URL(t,parent.location.origin)';
 const replacement='new URL(t)';
 assert.equal(published.split(previous).length,2);
 assert.equal(await prepareNativePlayerHtml(published),published.replace(previous,replacement));
 const alternate=published+'<!-- local edition -->';
 assert.equal(await prepareNativePlayerHtml(alternate),alternate);
 const other='<p>Another Player</p>';
 assert.equal(await prepareNativePlayerHtml(other),other);
});
test('only the exact EVA 1.0.0 release announces its declared Verona API version', async () => {
  const {prepareNativePlayerHtml} = load('native-player-html.ts');
  const fixture = resolve(app, 'test-fixtures/original-testcenter/players/verona-player-eva-1.0.0.html.br.base64');
  const published = brotliDecompressSync(Buffer.from(readFileSync(fixture, 'utf8'), 'base64')).toString('utf8');
  const previous = 'apiVersion:this.playerMetadata.get("version")';
  const replacement = 'apiVersion:this.playerMetadata.get("api-version")';
  assert.equal(published.split(previous).length, 2);
  assert.equal(await prepareNativePlayerHtml(published), published.replace(previous, replacement));
  const alternate = published + '<!-- local edition -->';
  assert.equal(await prepareNativePlayerHtml(alternate), alternate);
});
test('only the exact Simple 1.0.1 release restores native stored answers and the authored page', async () => {
  const {prepareNativePlayerDocument, prepareNativePlayerHtml} = load('native-player-html.ts');
  const filename = resolve(app, 'test-fixtures/original-testcenter/players/verona-simple-player-1.0.1.html.br.base64');
  const published = brotliDecompressSync(Buffer.from(readFileSync(filename, 'utf8'), 'base64')).toString('utf8');
  const {html: prepared, restoresAuthoredPageIds} = await prepareNativePlayerDocument(published);
  assert.equal(restoresAuthoredPageIds, true);
  const legacy = await prepareNativePlayerHtml(published);
  assert.ok(legacy.includes('Pages.goto(playerState.currentPage || 1);'));
  assert.notEqual(prepared, published);
  const marker = 'selectDataPartFromUnitState = ';
  const start = prepared.indexOf(marker) + marker.length;
  const end = prepared.indexOf('_setUnitData =', start);
  assert.ok(start >= marker.length && end > start);
  const selectPart = new Function('return (' + prepared.slice(start, end).trim() + ');')();
  const answers = {text: 'owned answer'};
  assert.deepEqual(selectPart({dataParts: {all: JSON.stringify({answers})}}, 'answers'), answers);
  assert.deepEqual(selectPart({dataParts: {all: {answers}}}, 'answers'), answers);
  assert.deepEqual(selectPart({dataParts: {all: 'invalid'}}, 'answers'), {});
  const page = prepared.split(/\r?\n/u).find(line => line.includes('this._setPlayerState(data["playerState"]'));
  assert.ok(page);
  const readPage = new Function('data', page);
  const pageValues = [];
  const receiver = {_setPlayerState: value => pageValues.push(value.currentPage)};
  readPage.call(receiver, {playerConfig: {startPage: '2'}});
  readPage.call(receiver, {playerConfig: {startPage: '2'}, playerState: {currentPage: '3'}});
  readPage.call(receiver, {});
  assert.deepEqual(pageValues, ['2', '3', undefined]);
  const nonPinned = published + '<!-- local edition -->';
  assert.equal(await prepareNativePlayerHtml(nonPinned), nonPinned);
  assert.deepEqual(await prepareNativePlayerDocument(nonPinned), {html: nonPinned, restoresAuthoredPageIds: false});
});

test('only the exact native Simple 2.1.0 release receives structured Verona 3 answers', async () => {
  const {prepareNativePlayerDocument, prepareNativePlayerHtml} = load('native-player-html.ts');
  const filename = resolve(app, 'test-fixtures/original-testcenter/players/verona-simple-player-2.1.0.html.br.base64');
  const published = brotliDecompressSync(Buffer.from(readFileSync(filename, 'utf8'), 'base64')).toString('utf8');
  const {html, restoresAuthoredPageIds} = await prepareNativePlayerDocument(published);
  assert.equal(restoresAuthoredPageIds, true);
  assert.equal(await prepareNativePlayerHtml(published), published);
  const marker = 'selectDataPartFromUnitState = ';
  const start = html.indexOf(marker) + marker.length;
  const end = html.indexOf('elementIsRequired =', start);
  assert.ok(start >= marker.length && end > start);
  const selectPart = new Function('return (' + html.slice(start, end).trim() + ');')();
  const answers = {text: 'owned answer'};
  assert.deepEqual(selectPart({dataParts: {all: JSON.stringify({answers})}}, 'answers'), answers);
  assert.deepEqual(selectPart({dataParts: {all: {answers}}}, 'answers'), answers);
  assert.deepEqual(selectPart({dataParts: {all: 'invalid'}}, 'answers'), {});
});

const simpleVersions = ['1.0.1', '2.1.0', '4.0.0', '5.2.0', '6.0.5'];
function publishedSimple(version) {
  const prefix = version === '6.0.5' ? 'verona-player-simple-' : 'verona-simple-player-';
  const path = resolve(app, 'test-fixtures/original-testcenter/players/' + prefix + version + '.html.br.base64');
  return brotliDecompressSync(Buffer.from(readFileSync(path, 'utf8'), 'base64')).toString('utf8');
}

test('only the exact native Simple releases fall back when a saved authored page is missing', async () => {
  const {prepareNativePlayerDocument, prepareNativePlayerHtml} = load('native-player-html.ts');
  const players = resolve(app, 'test-fixtures/original-testcenter/players');
  const previous = readFileSync(resolve(players, 'verona-player-simple-6.0.html'), 'utf8');
  assert.deepEqual(await prepareNativePlayerDocument(previous), {html: previous, restoresAuthoredPageIds: false});
  for (const version of simpleVersions) {
    const html = publishedSimple(version);
    const prepared = await prepareNativePlayerDocument(html);
    assert.equal(prepared.restoresAuthoredPageIds, true);
    const start = prepared.html.indexOf('const restoredPage = Number(');
    const goto = 'Pages.goto(pageExists ? restoredPage : 1);';
    const end = prepared.html.indexOf(goto, start);
    assert.ok(start >= 0 && end > start, version);
    const restore = new Function('Pages', 'document', 'playerState', 'playerConfig', prepared.html.slice(start, end + goto.length));
    const pages = [];
    const document = {querySelector: selector => ['fieldset:nth-of-type(1)', 'fieldset:nth-of-type(2)'].includes(selector)};
    const player = {pageCount: 3, goto: page => pages.push(page)};
    for (const savedPage of ['2', '3', '4', '0', undefined]) {
      restore(player, document, {currentPage: savedPage}, {startPage: savedPage});
    }
    assert.deepEqual(pages, [2, 1, 1, 1, 1], version);
    if (version !== '1.0.1') {
      assert.equal(await prepareNativePlayerHtml(html), html);
    }
    const altered = html + '<!-- local edition -->';
    assert.deepEqual(await prepareNativePlayerDocument(altered), {html: altered, restoresAuthoredPageIds: false});
  }
});

test('only the pinned Simple 6.0.5 and IQB sample definition preserve live inputs on external append', async () => {
  const {prepareNativePlayerDocument, prepareInlineSystemCheck} = load('native-player-html.ts');
  const fixture = resolve(app, 'test-fixtures/original-testcenter');
  const file = resolve(fixture, 'players/verona-player-simple-6.0.5.html.br.base64');
  const player = brotliDecompressSync(Buffer.from(readFileSync(file, 'utf8'), 'base64')).toString('utf8');
  const definition = readFileSync(resolve(fixture, 'definitions/SAMPLE_UNITCONTENTS.HTM'), 'utf8');
  const original = 'document.querySelector("#unit").innerHTML += await res.text();';
  const append = 'document.querySelector("#unit").insertAdjacentHTML("beforeend", await res.text());';
  assert.ok(definition.includes(original));
  const {html} = await prepareNativePlayerDocument(player, definition);
  const setUnit = html.slice(html.indexOf('_setUnit = unitDef =>'), html.indexOf('_setPlayerConfig = newPlayerConfig =>'));
  let actual;
  const document = {querySelector: () => ({append: content => {actual = content;}}),
    createRange: () => ({createContextualFragment: content => content})};
  new Function('document', 'Pages', 'definition', 'let ' + setUnit + '\n_setUnit(definition);')(
    document, {get() {}}, definition);
  assert.equal(actual === definition.replace(original, append), true);
  const standard = await prepareNativePlayerDocument(player);
  assert.deepEqual(await prepareNativePlayerDocument(player, definition + ' '), standard);
  assert.deepEqual(await prepareNativePlayerDocument(player, definition.replace(original, '')), standard);
  assert.equal((await prepareNativePlayerDocument(player + ' ', definition)).html, player + ' ');
  assert.equal((await prepareInlineSystemCheck(player)).html.includes('unitDef.replace('), false);
});

test('only the pinned Simple 5.2 and 6.0.5 participant documents report a page command immediately after navigation', async () => {
  const {prepareNativePlayerDocument, prepareNativePlayerHtml, prepareInlineSystemCheck} = load('native-player-html.ts');
  for (const filename of ['verona-simple-player-5.2.0', 'verona-player-simple-6.0.5']) {
    const path = resolve(app, 'test-fixtures/original-testcenter/players/' + filename + '.html.br.base64');
    const source = brotliDecompressSync(Buffer.from(readFileSync(path, 'utf8'), 'base64')).toString('utf8');
    const {html} = await prepareNativePlayerDocument(source);
    const start = html.indexOf('document.addEventListener("vopPageNavigationCommand"');
    const end = html.indexOf('document.addEventListener("vopNavigationDeniedNotification"', start);
    assert.ok(start >= 0 && end > start);
    const events = [], callbacks = [], delta = {playerState: {currentPage: '2'}};
    let message = delta;
    const register = new Function('document', 'Pages', 'Message', html.slice(start, end));
    register({addEventListener: (type, listener) => {
      assert.equal(type, 'vopPageNavigationCommand');
      callbacks.push(listener);
    }}, {goto: page => events.push(page)}, {
      send: {_createStateMsg: () => message, _send: value => events.push(value)}
    });
    for (const listener of callbacks) listener({detail: {target: '2'}});
    assert.deepEqual(events, ['2', delta]);
    message = {};
    for (const listener of callbacks) listener({detail: {target: '2'}});
    assert.deepEqual(events, ['2', delta, '2']);
    assert.equal(await prepareNativePlayerHtml(source), source);
    assert.equal((await prepareNativePlayerDocument(source + ' ')).html, source + ' ');
    assert.equal((await prepareInlineSystemCheck(source)).html.split('document.addEventListener("vopPageNavigationCommand"').length, 2);
  }
});

test('only the five verified Simple participant releases report their own delta before confirming navigation', async () => {
  const {prepareNativePlayerDocument, prepareNativePlayerHtml, prepareInlineSystemCheck} = load('native-player-html.ts');
  for (const version of simpleVersions) {
    const source = publishedSimple(version);
    const doc = await prepareNativePlayerDocument(source);
    assert.equal(doc.flushSimpleInput, true, version);
    const start = doc.html.indexOf("window.addEventListener('message', event => {\n    const request = event.data;");
    const end = doc.html.indexOf('\n  });', start);
    assert.ok(start >= 0 && end > start, version);
    const sent = [], parent = {postMessage: (m, origin) => {assert.equal(origin, '*'); sent.push(m);}};
    let receive, snapshots = 0, delta = {unitState: {dataParts: {answers: 'last'}}};
    const install = new Function('window', 'Message', 'sessionId', doc.html.slice(start, end + 6));
    install({parent, addEventListener: (type, f) => {assert.equal(type, 'message'); receive = f;}},
      {send: {_createStateMsg: () => { snapshots++; return delta; }, _send: msg => sent.push(msg)}}, 'current');
    const request = {type: 'tcSimpleFlushInput', sessionId: 'current', requestId: 'request'};
    const reply = {type: 'tcSimpleInputFlushed', sessionId: 'current', requestId: 'request'};
    receive({source: {}, data: request});
    for (const change of [{sessionId: 'old'}, {requestId: 7}, {type: 'vopStartCommand'}]) {
      receive({source: parent, data: {...request, ...change}});
    }
    assert.deepEqual(sent, []);
    receive({source: parent, data: request});
    assert.deepEqual(sent, [delta, reply]);
    delta = {};
    receive({source: parent, data: request});
    assert.deepEqual(sent.slice(2), [reply]);
    // At re-entry the player may calculate a different status for an untouched
    // field. A browser reload must drain the queue without taking a new snapshot.
    delta = {playerState: {currentPage: '0'}, unitState: {dataParts: {answers: 'untouched'}}};
    receive({source: parent, data: {...request, queuedOnly: true}});
    assert.deepEqual(sent.slice(3), [reply], version);
    assert.equal(snapshots, 2, version);
    for (const other of [await prepareNativePlayerHtml(source), (await prepareInlineSystemCheck(source)).html,
      (await prepareNativePlayerDocument(source + ' ')).html]) assert.doesNotMatch(other, /tcSimpleFlushInput/);
  }
});

test('Simple text input without a keyup uses the same debounced report as keyboard edits', async () => {
  const {prepareNativePlayerDocument, prepareNativePlayerHtml, prepareInlineSystemCheck} = load('native-player-html.ts');
  for (const version of simpleVersions) {
    const source = publishedSimple(version);
    const {html} = await prepareNativePlayerDocument(source);
    const start = html.indexOf('const reportTextEdit = Time.debounce(');
    const end = html.indexOf('\n  });', start);
    assert.ok(start >= 0 && end > start, version);
    const calls = [], handlers = {};
    const install = new Function('PlayerUI', 'Answers', 'Time', 'Message', 'playerSettings', html.slice(start, end + 6));
    const send = () => calls.push('report');
    const ui = {itemElements: 'items', addEventListener(type, selector, fn) {
      assert.equal(selector, 'items');
      handlers[type] = fn;
    }};
    const answers = {};
    if (version === '1.0.1') ui.markElementTouched = el => calls.push(el.id);
    if (['5.2.0', '6.0.5'].includes(version)) answers.setStatusChanged = e => calls.push(e.target.id);
    let registrations = 0;
    const sent = [], delta = {unitState: {dataParts: {answers: '["β"]'}}};
    let current = delta;
    install(ui, answers, {debounce(fn, timeout) {
      assert.equal(fn, send);
      assert.equal(timeout, 100);
      registrations += 1;
      return send;
    }}, {send: {vopStateChangedNotification: send, _createStateMsg: () => current,
      _send: message => sent.push(message)}}, {debounceKeyboardEvents: 100});
    assert.equal(registrations, 1);
    const input = {isTrusted: true, inputType: 'insertText', target: {id: 'item'}};
    for (const other of [{isTrusted: false}, {isComposing: true}, {inputType: undefined}]) {
      handlers.input({...input, ...other});
    }
    assert.deepEqual(calls, []);
    assert.deepEqual(sent, []);
    handlers.input(input);
    assert.deepEqual(sent, [delta], version);
    handlers.keyup({});
    assert.deepEqual(calls, ['2.1.0', '4.0.0'].includes(version) ? ['report', 'report'] : ['item', 'report', 'report']);
    current = {};
    handlers.input(input);
    assert.deepEqual(sent, [delta], version);
    for (const other of [await prepareNativePlayerHtml(source), (await prepareInlineSystemCheck(source)).html,
      (await prepareNativePlayerDocument(source + ' ')).html]) assert.doesNotMatch(other, /reportTextEdit/);
  }
});

test('the published Simple 6.0.5 flushes a changed value before immediate adaptive navigation', async () => {
  const {prepareNativePlayerDocument, prepareNativePlayerHtml} = load('native-player-html.ts');
  const filename = resolve(app, 'test-fixtures/original-testcenter/players/verona-player-simple-6.0.5.html.br.base64');
  const source = brotliDecompressSync(Buffer.from(readFileSync(filename, 'utf8'), 'base64')).toString('utf8');
  const {html} = await prepareNativePlayerDocument(source);
  const start = html.indexOf("PlayerUI.addEventListener('change', PlayerUI.itemElements, Answers.setStatusChanged);");
  const end = html.indexOf("PlayerUI.addEventListener('programmaticallyChange'", start);
  assert.ok(start >= 0 && end > start);
  const callbacks = [], events = [], changed = {unitState: {dataParts: {all: 'a'}}};
  let state = changed;
  const binding = new Function('PlayerUI', 'Answers', 'Message', html.slice(start, end));
  binding({
    itemElements: 'fields',
    addEventListener(type, selector, fn) {
      assert.equal(type, 'change');
      assert.equal(selector, 'fields');
      callbacks.push(fn);
    }
  }, {setStatusChanged: () => events.push('changed')}, {
    send: {_createStateMsg: () => state, _send: value => events.push(value)}
  });
  callbacks.forEach(callback => callback());
  assert.deepEqual(events, ['changed', changed]);
  state = {};
  callbacks.forEach(callback => callback());
  assert.deepEqual(events, ['changed', changed, 'changed']);
  assert.equal(await prepareNativePlayerHtml(source), source);
  assert.equal((await prepareNativePlayerDocument(source + ' ')).html, source + ' ');
});

for (const version of ['2.12.3', '2.12.6']) {
  test('the ASPECT ' + version + ' system check reads current answers only from its mounted Unit', async () => {
    const {prepareNativePlayerDocument, prepareNativePlayerHtml, prepareInlineSystemCheck} = load('native-player-html.ts');
    const filename = resolve(app, 'test-fixtures/original-testcenter/players/iqb-player-aspect-' + version + '.html.br.base64');
    const source = brotliDecompressSync(Buffer.from(readFileSync(filename, 'utf8'), 'base64')).toString('utf8');
    const prepared = await prepareInlineSystemCheck(source);
    assert.equal(prepared.inlineCheckSnapshot, true);
    assert.equal((await prepareNativePlayerDocument(source)).html, source);
    assert.equal(await prepareNativePlayerHtml(source), source);
    const altered = await prepareInlineSystemCheck(source + ' ');
    assert.equal(altered.inlineCheckSnapshot, undefined);
    assert.equal(altered.html, source + ' ');

    const start = prepared.html.indexOf('const checkSnapshot =');
    const end = prepared.html.indexOf('this.mediaPlayerService.mediaStatusChanged', start);
    assert.ok(start >= 0 && end > start);
    const injected = prepared.html.slice(start, prepared.html.lastIndexOf(';', end) + 1);
    const parent = {}, replies = [];
    let destroy, handler;
    const frame = {
      parent,
      addEventListener(type, cb) { assert.equal(type, 'message'); handler = cb; },
      removeEventListener(type, cb) { assert.equal(type, 'message'); assert.equal(handler, cb); handler = null; }
    };
    const responses = [];
    new Function('window', injected).call({
      ngUnsubscribe: {subscribe: cb => {destroy = cb;}},
      veronaPostService: {sessionID: 'active'},
      stateVariableStateService: {getResponses: () => []},
      geometryVariableStateService: {getResponses: () => [{id: 'point'}]},
      unitStateService: {getResponses: () => responses}
    }, frame);
    const ports = [{postMessage: value => replies.push(value), close: () => replies.push('closed')}];
    const data = {type: 'tcInlineCheckGetState', sessionId: 'active', requestId: 'capture'};
    handler({source: {}, data, ports});
    handler({source: parent, data: {...data, sessionId: 'previous'}, ports});
    handler({source: parent, data: {...data, type: 'tcSystemCheckGetState'}, ports});
    handler({source: parent, data, ports: []});
    assert.deepEqual(replies, []);
    responses.push({value: 'latest'});
    handler({source: parent, data, ports});
    assert.deepEqual(replies, [{
      sessionId: 'active', requestId: 'capture', unitStateDataType: 'iqb-standard@1.0',
      dataParts: {stateVariableCodes: '[]', elementCodes: JSON.stringify(responses), geometryVariableCodes: '[{"id":"point"}]'}
    }, 'closed']);
    destroy();
    assert.equal(handler, null);
  });
}

test('only an inline system check with the published Simple 6.0.5 answers its parent on the supplied port', async () => {
  const {prepareNativePlayerDocument, prepareInlineSystemCheck} = load('native-player-html.ts');
  const filename = resolve(app, 'test-fixtures/original-testcenter/players/verona-player-simple-6.0.5.html.br.base64');
  const source = brotliDecompressSync(Buffer.from(readFileSync(filename, 'utf8'), 'base64')).toString('utf8');
  const prepared = await prepareInlineSystemCheck(source);
  assert.equal(prepared.inlineCheckSnapshot, true);
  assert.equal((await prepareInlineSystemCheck(source + ' ')).html, source + ' ');
  assert.equal((await prepareInlineSystemCheck(source + ' ')).inlineCheckSnapshot, undefined);
  assert.doesNotMatch((await prepareNativePlayerDocument(source)).html, /tcInlineCheckGetState/);

  const start = prepared.html.lastIndexOf("window.addEventListener('message'", prepared.html.indexOf('tcInlineCheckGetState'));
  const end = prepared.html.indexOf('\n  });', start);
  assert.ok(start >= 0 && end > start);
  const replies = [], parent = {}, ports = [{postMessage: value => replies.push(value), close: () => replies.push('closed')}];
  const data = {type: 'tcInlineCheckGetState', sessionId: 'unit', requestId: 'one'};
  const dataParts = {answers: 'value', audio: '[]'};
  let handler;
  const install = new Function('window', 'sessionId', 'Unit', 'unitStateDataType', prepared.html.slice(start, end + 6));
  install({parent, addEventListener(type, cb) { assert.equal(type, 'message'); handler = cb; }},
    'unit', {getData: () => dataParts}, 'verona');
  handler({source: {}, data, ports});
  handler({source: parent, data: {...data, sessionId: 'retired'}, ports});
  handler({source: parent, data: {...data, type: 'tcSystemCheckGetState'}, ports});
  handler({source: parent, data, ports: []});
  assert.deepEqual(replies, []);
  handler({source: parent, data, ports});
  assert.deepEqual(replies, [{sessionId: 'unit', requestId: 'one', dataParts, unitStateDataType: 'verona'}, 'closed']);
});

test('destroying the actual owned injector retires only its Router adapter and preserves global navigation',async()=>{
 const core=await import(pathToFileURL(require.resolve('@angular/core')).href),{nativeOwnedRouter}=load('native-owned-router.ts');
 const {DefaultUrlSerializer}=await import(pathToFileURL(require.resolve('@angular/router')).href);const serializer=new DefaultUrlSerializer();
 const signal=new AbortController(),events=new rx.Subject(),calls=[];let destroyed=0,completed=0;
 const globalRouter={events,parseUrl:url=>serializer.parse(url),createUrlTree:commands=>serializer.parse(commands[0]),navigate:async commands=>{calls.push(commands);return true;},currentNavigation:()=>({id:3}),ngOnDestroy(){destroyed++;},dispose(){destroyed++;}};
 const context={current:true,signal:signal.signal,testId:'9007199254740993'};
 const token=new core.InjectionToken('owned router fixture'),env=core.createEnvironmentInjector([{provide:token,useFactory:()=>nativeOwnedRouter(globalRouter,()=>context)}],core.Injector.NULL);
 const proxy=env.get(token);proxy.events.subscribe({complete:()=>completed++});
 assert.equal(await proxy.navigate(['/native-test/9007199254740993/u/1']),true);env.destroy();assert.equal(destroyed,0);assert.equal(completed,1);
 assert.equal(await proxy.navigate(['/native-start']),false);assert.equal(proxy.currentNavigation(),null);assert.equal(await globalRouter.navigate(['/native-start']),true);assert.equal(calls.length,2);
 let lateCompleted=false;proxy.events.subscribe({complete:()=>lateCompleted=true});assert.equal(lateCompleted,true);
});
bindings.set(tokens.NATIVE_RENDER_NOTIFY,()=>{});
bindings.set(tokens.NATIVE_ERROR_RECEIVER,null);
const {CustomtextService:NativeTexts}=load('shared/services/customtext/customtext.service.ts');
const globalSettings=signal({customTexts:{}});
bindings.set(Settings,{settings:globalSettings});
test('native code feedback accepts the settings title and keeps the original heading within each text scope',()=>{
 session();
 const title='login_codeInputErrorTitle';
 const heading='login_codeInputErrorHeading';
 globalSettings.set({customTexts:{[title]:'Global title'}});
 const texts=new NativeTexts();
 const observed=texts.getCustomText$(heading);
 assert.equal(observed.value,'Global title');
 globalSettings.set({customTexts:{[title]:'Global title',[heading]:'Global heading'}});
 publishSettings();
 assert.equal(observed.value,'Global heading');
 texts.addCustomTexts({[title]:'Login title'});
 assert.equal(observed.value,'Login title');
 texts.addCustomTexts({[heading]:'Legacy login'});
 assert.equal(observed.value,'Legacy login');
 texts.setBookletTexts({[title]:'Block title'});
 assert.equal(observed.value,'Block title');
 texts.setBookletTexts({[title]:''});
 assert.equal(observed.value,'');
 texts.restoreDefault(false);
 assert.equal(observed.value,'Legacy login');
 texts.restoreDefault(true);
 assert.equal(observed.value,'Global heading');
 globalSettings.set({customTexts:{}});
 publishSettings();
 assert.equal(observed.value,null);
 texts.ngOnDestroy();
});
test('native custom text follows global, login and active Booklet scopes on the same subscription',()=>{
 session();
 globalSettings.set({customTexts:{}});
 const texts=new NativeTexts();
 const key='login_testEndButtonLabel';
 const defaultText=texts.getCustomText(key);
 const observed=texts.getCustomText$(key);
 assert.equal(observed.value,defaultText);
 globalSettings.set({customTexts:{[key]:'Global'}});
 publishSettings();
 assert.equal(observed.value,'Global');
 texts.addCustomTexts({[key]:'Login'});
 texts.setBookletTexts({[key]:'Booklet'});
 assert.equal(observed.value,'Booklet');
 globalSettings.set({customTexts:{[key]:'New global'}});
 publishSettings();
 assert.equal(observed.value,'Booklet');
 texts.setBookletTexts({[key]:''});
 assert.equal(observed.value,'');
 texts.restoreDefault(false);
 assert.equal(observed.value,'Login');
 texts.restoreDefault(true);
 assert.equal(observed.value,'New global');
 globalSettings.set({customTexts:{}});
 publishSettings();
 assert.equal(observed.value,defaultText);
 texts.ngOnDestroy();
});
test('native custom text reset clears existing unknown-key subscribers and retirement clears retained subjects',()=>{
 session();const texts=new NativeTexts();texts.addCustomTexts({'owned-private-key':'Actor A private'});const retained=texts.getCustomText$('owned-private-key');assert.equal(retained.value,'Actor A private');
 texts.restoreDefault(true);assert.equal(retained.value,null);assert.equal(texts.getCustomText$('owned-private-key'),retained);texts.addCustomTexts({'owned-private-key':'Actor B private'});assert.equal(retained.value,'Actor B private');
 texts.ngOnDestroy();assert.equal(retained.value,null);assert.equal(retained.isStopped,true);
});
const settle=()=>new Promise(done=>setImmediate(done));globalThis.window={};globalThis.location={origin:'https://native.invalid'};
function session(){let scope=new AbortController(),token='actor-A';const value={access:()=>token?{token}:null,get accessSignal(){return scope.signal;},clear(){scope.abort();scope=new AbortController();token=null;},replace(){scope.abort();scope=new AbortController();token='actor-B';}};bindings.set(Session,value);bindings.set(tokens.NATIVE_RUN_TEST_ID,'1');return value;}
test('native MainDataService separates Verona iframe focus from document visibility and retires both listeners', t => {
 const window = new EventTarget();
 const previousWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
 const previousDocument = Object.getOwnPropertyDescriptor(globalThis, 'document');
 const previousHttp = bindings.get(NativeHttpClient);
 const sessionOwner = session();
 const owner = new AbortController();
 let documentFocused = true;
 let focusSamples = 0;
 let documentHidden = false;
 let visibilitySamples = 0;
 const document = new EventTarget();
 document.hasFocus = () => {
  focusSamples++;
  return documentFocused;
 };
 Object.defineProperty(document, 'hidden', {get() {
  visibilitySamples++;
  return documentHidden;
 }});
 Object.defineProperty(globalThis, 'window', {configurable:true, value:window});
 Object.defineProperty(globalThis, 'document', {configurable:true, value:document});
 bindings.set(NativeHttpClient, {accessSignal:owner.signal});
 const {MainDataService} = load('shared/services/maindata/maindata.service.ts');
 const service = new MainDataService();
 t.after(() => {
  service.ngOnDestroy();
  Object.defineProperty(globalThis, 'window', previousWindow);
  if (previousDocument) Object.defineProperty(globalThis, 'document', previousDocument);
  else delete globalThis.document;
  if (previousHttp) bindings.set(NativeHttpClient, previousHttp);
  else bindings.delete(NativeHttpClient);
  sessionOwner.clear();
 });
 const values = [];
 let completed = false;
 service.appWindowHasFocus$.subscribe({
  next: value => values.push(value),
  complete: () => { completed = true; }
 });

 // Focus moved into the iframe, so the parent receives blur and still owns focus.
 window.dispatchEvent(new Event('blur'));
 assert.deepEqual(values, [true, true]);

 documentFocused = false;
 window.dispatchEvent(new Event('blur'));
 assert.deepEqual(values, [true, true, false]);

 documentFocused = true;
 window.dispatchEvent(new Event('focus'));
 assert.deepEqual(values, [true, true, false, true]);

 // With the iframe still active, the top-level browser emits only visibility changes.
 documentFocused = false;
 documentHidden = true;
 document.dispatchEvent(new Event('visibilitychange'));
 assert.deepEqual(values, [true, true, false, true, false]);

 documentFocused = true;
 documentHidden = false;
 document.dispatchEvent(new Event('visibilitychange'));
 assert.deepEqual(values, [true, true, false, true, false, true]);

 owner.abort();
 assert.equal(completed, true);
 const samplesAtRetirement = [focusSamples, visibilitySamples];
 window.dispatchEvent(new Event('blur'));
 window.dispatchEvent(new Event('focus'));
 document.dispatchEvent(new Event('visibilitychange'));
 assert.deepEqual([focusSamples, visibilitySamples], samplesAtRetirement);
 assert.deepEqual(values, [true, true, false, true, false, true]);
});
test('native HTTP sends only the captured AuthToken and rejects foreign, canonical and other-test paths',async()=>{
 const owner=session(),client=new NativeHttpClient(),requests=[];globalThis.fetch=async(url,options)=>{requests.push({url:String(url),options});return new Response('');};
 assert.equal(await rx.firstValueFrom(client.patch('/test/1/command/9223372036854775807/executed',{})),null);
 assert.equal(requests[0].options.headers.AuthToken,'actor-A');assert.equal(requests[0].options.headers.Authorization,undefined);assert.equal(requests[0].options.credentials,'omit');assert.equal(requests[0].options.redirect,'error');assert.equal(requests[0].options.body,'{}');
 for(const path of ['https://foreign.invalid/test/1','/api/participant/1','/test/2/commands'])await assert.rejects(rx.firstValueFrom(client.get(path)));
 owner.replace();await assert.rejects(rx.firstValueFrom(client.get('/test/1/commands')));assert.equal(requests.length,1);assert.equal(client.isCurrent,false);
});
test('retiring native HTTP completes subscribers and aborts the owned pending request',async()=>{
 const owner=session(),client=new NativeHttpClient();let signal,complete=0,values=0;
 globalThis.fetch=(_url,options)=>{signal=options.signal;return new Promise((_resolve,reject)=>signal.addEventListener('abort',()=>reject(Error('aborted')),{once:true}));};
 client.get('/test/1/commands').subscribe({next:()=>values++,complete:()=>complete++});owner.replace();await settle();assert.equal(signal.aborted,true);assert.equal(complete,1);assert.equal(values,0);
});
test('native resource progress counts actual UTF8 bytes and returns unmodified text',async()=>{
 session();const client=new NativeHttpClient(),events=[];globalThis.fetch=async()=>new Response(new ReadableStream({start(c){c.enqueue(Uint8Array.from([195]));c.enqueue(Uint8Array.from([164,120]));c.close();}}),{headers:{'Content-Length':'3'}});
 await new Promise((done,reject)=>client.get('/file/cap/ws_1/resource',{observe:'events',reportProgress:true,responseType:'text'}).subscribe({next:v=>events.push(v),error:reject,complete:done}));
 assert.deepEqual(events.slice(0,-1).map(v=>[v.type,v.loaded,v.total]),[[3,1,3],[3,3,3]]);assert.equal(events.at(-1).body,'äx');assert.equal(events.at(-1).type,4);
});
test('IQB 19.2 Test errors choose the current participant text or operator guidance by claim', () => {
  const {nativeRunErrorHelp} = load('native-run-error-help.ts');
  for (const expired of [true, false]) {
    const key = expired ? 'booklet_sessionerrormessage' : 'booklet_errormessage';
    const claims = {test: []};
    assert.equal(nativeRunErrorHelp(claims, expired, text => text), key);
    for (const role of ['workspaceAdmin', 'superAdmin', 'testGroupMonitor', 'studyMonitor', 'attachmentManager']) {
      const operator = {...claims, [role]: []};
      const help = nativeRunErrorHelp(operator, expired, () => assert.fail('Operator used a participant text'));
      assert.match(help, expired ? /Die Sitzung ist nicht mehr gültig/ : /unterbrochene Internetverbindung/);
      assert.equal(nativeRunErrorHelp(undefined, expired, () => assert.fail('Anonymous actor used a participant text')), help);
    }
  }
});

test('native Test rejection reports only the status to its active view before retiring the actor', async t => {
  const owner = session(), client = new NativeHttpClient();
  t.after(() => client.ngOnDestroy());
  const notices = [];
  client.sessionRejected$.subscribe({
    next: status => notices.push([status, client.isCurrent]),
    complete: () => notices.push('complete')
  });
  globalThis.fetch = async () => new Response('Do not pass through a private payload', {status: 403});
  client.get('/test/1').subscribe();
  await settle();
  assert.deepEqual(notices, [[403, true], 'complete']);
  assert.equal(owner.access(), null);
});

test('a late native Test rejection cannot replace the next actor with an expired-session dialog', async t => {
  const owner = session(), client = new NativeHttpClient();
  t.after(() => client.ngOnDestroy());
  const notices = [];
  client.sessionRejected$.subscribe(status => notices.push(status));
  let release;
  globalThis.fetch = () => new Promise(resolve => { release = resolve; });
  client.get('/test/1').subscribe();
  owner.replace();
  release(new Response('', {status: 403}));
  await settle();
  assert.deepEqual(notices, []);
  assert.equal(owner.access().token, 'actor-B');
});

test('native 401 retires the actor even with an empty response body',async()=>{
 const owner=session(),client=new NativeHttpClient();globalThis.fetch=async()=>new Response('',{status:401});let completed=false;client.get('/test/1/commands').subscribe({complete:()=>completed=true});await settle();await settle();assert.equal(owner.access(),null);assert.equal(completed,true);
});
test('actual native transport keeps a newer pre-buffer draft when an older write is acknowledged, then recovers it with durable IDs',async t=>{
 const f=nativeUnitJournalFixture();t.after(()=>f.close());const priorStorage=Object.getOwnPropertyDescriptor(globalThis,'localStorage'),priorNavigator=Object.getOwnPropertyDescriptor(globalThis,'navigator');
 Object.defineProperty(globalThis,'localStorage',{configurable:true,value:f.storage});Object.defineProperty(globalThis,'navigator',{configurable:true,value:{locks:f.manager}});
 t.after(()=>{if(priorStorage)Object.defineProperty(globalThis,'localStorage',priorStorage);else delete globalThis.localStorage;if(priorNavigator)Object.defineProperty(globalThis,'navigator',priorNavigator);else delete globalThis.navigator;});
 session();const client=new NativeHttpClient();await client.prepareUnitJournal(true);let release;const requests=[];
 await openSavedUnit(client,'UNIT_A');
 globalThis.fetch=async(url,options)=>{requests.push({url:String(url),headers:options.headers,payload:options.body});return new Promise(done=>{release=done;});};
 client.captureUnitResponse('UNIT_A','ORIGINAL',{answer:'old'},'owned');
 const done=rx.firstValueFrom(client.unitWrite('response','1','UNIT_A',{timeStamp:111,dataParts:{answer:'old'},responseType:'owned',originalUnitId:'ORIGINAL'}));await turn();
 assert.equal(requests.length,1);assert.match(requests[0].headers['X-Native-Delivery-Id'],/^[a-f0-9-]{36}$/);assert.equal(requests[0].headers.AuthToken,'actor-A');
 client.captureUnitResponse('UNIT_A','ORIGINAL',{answer:'new before buffer'},'owned');release(new Response('',{status:201}));await done;client.ngOnDestroy();await turn();
 const resumed=new NativeHttpClient();t.after(()=>resumed.ngOnDestroy());globalThis.fetch=async(url,options)=>{requests.push({url:String(url),headers:options.headers,payload:options.body});return new Response('',{status:201});};
 await resumed.prepareUnitJournal(true);await resumed.retryPendingUnits();assert.equal(requests.length,3);assert.ok(requests[1].url.endsWith('/state'));assert.ok(requests[2].url.endsWith('/response'));
 assert.equal(JSON.parse(requests[2].payload).dataParts.answer,'new before buffer');assert.notEqual(requests[2].headers['X-Native-Delivery-Id'],requests[0].headers['X-Native-Delivery-Id']);
 assert.equal(requests[1].headers['X-Native-Delivery-Id'],requests[2].headers['X-Native-Delivery-Id']);assert.equal(f.storage.length,0);
});
test('native durable writes reject a mutable foreign Run before creating a delivery or sending it',async t=>{
 session();const client=new NativeHttpClient();t.after(()=>client.ngOnDestroy());let requests=0;globalThis.fetch=async()=>{requests++;return new Response('');};
 await assert.rejects(rx.firstValueFrom(client.unitWrite('response','2','UNIT_A',{timeStamp:1,dataParts:{answer:'foreign'},responseType:'owned',originalUnitId:'ORIGINAL'})));assert.equal(requests,0);
});
function testJournalStorage(t){
 const f=nativeUnitJournalFixture(),priorStorage=Object.getOwnPropertyDescriptor(globalThis,'localStorage'),priorNavigator=Object.getOwnPropertyDescriptor(globalThis,'navigator');
 Object.defineProperty(globalThis,'localStorage',{configurable:true,value:f.storage});Object.defineProperty(globalThis,'navigator',{configurable:true,value:{locks:f.manager}});
 t.after(()=>{f.close();if(priorStorage)Object.defineProperty(globalThis,'localStorage',priorStorage);else delete globalThis.localStorage;if(priorNavigator)Object.defineProperty(globalThis,'navigator',priorNavigator);else delete globalThis.navigator;});return f;
}
const openingState = {newState:[{key:'PLAYER',content:'LOADING',timeStamp:1}],originalUnitId:'ORIGINAL'};
// Set up an already open Unit for controls that hold a response itself.
async function openSavedUnit(client,alias){
 let opened=0;
 globalThis.fetch=async (url,options)=>{
  assert.equal(new URL(url).pathname,'/test/1/unit/'+alias+'/state');
  assert.equal(options.method,'PATCH');
  assert.deepEqual(JSON.parse(options.body),openingState);
  opened++;
  return new Response('',{status:200});
 };
 await rx.firstValueFrom(client.unitWrite('state','1',alias,openingState));
 assert.equal(opened,1);
}
const earlyPlayerLog = {logEntries:[{key:'DEMO_ANSWER_CHANGED',content:'typed',timeStamp:2}],originalUnitId:'ORIGINAL'};
const earlyPlayerAnswer = {timeStamp:3,dataParts:{answer:'erste Antwort Ω'},responseType:'owned',originalUnitId:'ORIGINAL'};

async function heldUnitStart(t) {
 const f=testJournalStorage(t),owner=session(),client=new NativeHttpClient();
 t.after(()=>client.ngOnDestroy());
 await client.prepareUnitJournal(true);
 await client.retryPendingUnits();
 const first=Promise.withResolvers(),sent=[];
 globalThis.fetch=async (url,options)=>{
  const path=new URL(url).pathname;
  sent.push({path,body:JSON.parse(options.body),id:options.headers['X-Native-Delivery-Id'],token:options.headers.AuthToken});
  if(sent.length===1)return first.promise;
  return new Response('',{status:options.method==='PATCH'?200:201});
 };
 const send=(kind,body,alias='A')=>client.unitWrite(kind,'1',alias,body);
 const deliver=(...args)=>rx.firstValueFrom(send(...args));
 const paths=()=>sent.map(p=>p.path.replace('/test/1/unit/',''));
 return {f,client,owner,first,sent,send,deliver,paths};
}

test('a first Unit state receipt precedes early Player logs and answers without serializing other Units or later edits',async t=>{
 const {f,first,sent,deliver,paths}=await heldUnitStart(t);
 const opening=deliver('state',openingState);
 const log=deliver('log',earlyPlayerLog),answer=deliver('response',earlyPlayerAnswer);
 await deliver('state',openingState,'B');
 await deliver('log',earlyPlayerLog,'B');
 assert.deepEqual(paths(),['A/state','B/state','B/log']);
 assert.notEqual(f.storage.length,0);
 first.resolve(new Response('',{status:200}));
 await Promise.all([opening,log,answer]);
 assert.deepEqual(paths(),['A/state','B/state','B/log','A/log','A/response']);
 assert.deepEqual(sent[3].body,earlyPlayerLog);
 assert.deepEqual(sent[4].body,earlyPlayerAnswer);
 assert.equal(new Set(sent.map(p=>p.id)).size,5);
 assert.equal(f.storage.length,0);
 const next=Promise.withResolvers(),fetchNow=globalThis.fetch;
 globalThis.fetch=(url,options)=>options.method==='PATCH'?next.promise:fetchNow(url,options);
 const pending=deliver('state',{...openingState,newState:[]});
 await deliver('log',earlyPlayerLog);
 assert.equal(paths().at(-1),'A/log');
 next.resolve(new Response('',{status:200}));
 await pending;
});

for(const head of ['log','response'])test('a Player '+head+' before any Unit state safely initializes the target once',async t=>{
 const {f,first,sent,deliver,paths}=await heldUnitStart(t);
 const next=head==='log'?'response':'log';
 const body=kind=>kind==='log'?earlyPlayerLog:earlyPlayerAnswer;
 const started=deliver(head,body(head));
 const joined=deliver(next,body(next));
 await turn();
 assert.deepEqual(paths(),['A/state']);
 assert.deepEqual(sent[0].body,{newState:[],originalUnitId:'ORIGINAL'});
 first.resolve(new Response('',{status:200}));
 await Promise.all([started,joined]);
 assert.deepEqual(paths().slice(1).sort(),['A/log','A/response']);
 const packet=sent.find(p=>p.path.endsWith('/'+head));
 assert.equal(packet.id,sent[0].id);
 assert.deepEqual(packet.body,body(head));
 assert.equal(f.storage.length,0);
});

test('a cancelled first Unit request releases an independent log without acknowledging the cancelled state',async t=>{
 const {f,first,sent,send,deliver,paths,client}=await heldUnitStart(t);
 const opening=send('state',openingState).subscribe();
 const log=deliver('log',earlyPlayerLog);
 await turn();
 assert.deepEqual(paths(),['A/state']);
 opening.unsubscribe();
 await log;
 assert.deepEqual(paths(),['A/state','A/state','A/log']);
 assert.deepEqual(sent[1].body,{newState:[],originalUnitId:'ORIGINAL'});
 assert.equal(sent[1].id,sent[2].id);
 assert.notEqual(sent[0].id,sent[2].id);
 first.resolve(new Response('',{status:200}));
 await turn();
 assert.notEqual(f.storage.length,0);
 await client.retryPendingUnits();
 assert.equal(paths().at(-1),'A/state');
 assert.equal(sent.at(-1).id,sent[0].id);
 assert.equal(f.storage.length,0);
});

test('a failed Unit start cannot release early writes until an explicit retry saves the target',async t=>{
 const {f,first,sent,send,paths,client}=await heldUnitStart(t);
 t.mock.timers.enable({apis:['setTimeout']});
 f.storage.failing=true;
 let completed=0,failed=0;
 const recorded={complete:()=>completed++,error:()=>failed++};
 let online=false;
 const transport=globalThis.fetch;
 globalThis.fetch=async (url,options)=>{
  const firstTry=!sent.length;
  const result=transport(url,options);
  return online||firstTry?result:new Response('',{status:503});
 };
 send('state',openingState).subscribe(recorded);
 send('log',earlyPlayerLog).subscribe(recorded);
 send('response',earlyPlayerAnswer).subscribe(recorded);
 first.resolve(new Response('',{status:503}));
 await turn();
 for(const delay of [50,500,1000,2000]){t.mock.timers.tick(delay);await turn();}
 assert.deepEqual(paths(),Array(5).fill('A/state'));
 assert.equal(completed,0);
 assert.equal(failed,0);
 assert.equal(client.hasUnsecuredUnitWrites,true);
 f.storage.failing=false;
 online=true;
 await client.retryPendingUnits();
 assert.equal(sent[5].id,sent[0].id);
 assert.deepEqual(sent[5].body,openingState);
 assert.equal(paths().slice(5).filter(p=>p.endsWith('/state')).length,2,'Only the saved state and the original response preflight are needed');
 assert.deepEqual(paths().filter(p=>!p.endsWith('/state')).sort(),['A/log','A/response']);
 assert.equal(completed,3);
 assert.equal(failed,0);
 assert.equal(client.hasUnsecuredUnitWrites,false);
 assert.equal(f.storage.length,0);
});

test('a retired actor cancels waiting Player writes and a fresh client restores the still-pending log',async t=>{
 const {f,first,sent,send,paths,owner}=await heldUnitStart(t);
 send('log',earlyPlayerLog).subscribe();
 const unready=send('response',earlyPlayerAnswer).subscribe();
 unready.unsubscribe();
 await turn();
 assert.deepEqual(paths(),['A/state']);
 owner.replace();
 first.resolve(new Response('',{status:200}));
 await turn();
 assert.deepEqual(paths(),['A/state']);
 assert.notEqual(f.storage.length,0);
 session();
 const resumed=new NativeHttpClient();
 t.after(()=>resumed.ngOnDestroy());
 await resumed.prepareUnitJournal(true);
 await resumed.retryPendingUnits();
 const retained=sent.find(p=>p.path.endsWith('/log'));
 assert.equal(retained.id,sent[0].id);
 assert.deepEqual(retained.body,earlyPlayerLog);
 assert.ok(sent.slice(1,sent.indexOf(retained)).some(p=>p.path.endsWith('/state')&&p.id===retained.id));
 assert.ok(sent.every(p=>p.token==='actor-A'));
 assert.equal(f.storage.length,0);
});
const nativeBase={version:1,revision:0,controlEpoch:0};
const stateAck=(superseded=false)=>new Response('',{headers:{'X-Native-State-Result':JSON.stringify({version:1,revision:1,controlEpoch:1,superseded})}});
async function heldTestState(t) {
 const f=testJournalStorage(t);session();
 const client=new NativeHttpClient();
 t.after(()=>client.ngOnDestroy());
 const sent=[],replies=[],logs=[],attempts=new rx.Subject();
 globalThis.fetch=async (url,options)=>{
  if (options.method==='GET') return new Response('{"workspaceId":1}',{headers:{'X-Native-State-Base':JSON.stringify(nativeBase)}});
  if (String(url).endsWith('/log')) { logs.push(options.body);return new Response(''); }
  assert.equal(options.method,'PATCH');
  sent.push({body:JSON.parse(options.body),id:options.headers['X-Native-Delivery-Id'],base:JSON.parse(options.headers['X-Native-State-Base'])});
  return new Promise(resolve=>{replies.push(resolve);attempts.next(sent.length);});
 };
 await rx.firstValueFrom(client.get('/test/1',{nativeStateProtocol:true}));
 await client.prepareJournals(true);
 const write=(n,dispatch='ordered')=>{
  const entries=[{key:'CURRENT_UNIT_ID',content:'Unit '+n,timeStamp:n}];
  client.captureTestState(entries);
  return client.testWrite('state','1',entries,false,dispatch);
 };
 return {client,storage:f.storage,sent,replies,logs,write,attempts};
}
async function tabTestFixture(t) {
 const tab = nativeUnitJournalFixture();
 const main = globalThis.window;
 t.after(() => { tab.close(); globalThis.window = main; });
 globalThis.window = Object.assign(new EventTarget(), {sessionStorage:tab.storage});
 const fixture = await heldTestState(t);
 fixture.storage.setItem = () => { throw new DOMException('Full','QuotaExceededError'); };
 const guarded = () => {
  const event = new Event('beforeunload',{cancelable:true});
  Object.defineProperty(event,'returnValue',{writable:true,value:true});
  return !window.dispatchEvent(event);
 };
 return {...fixture,tab:tab.storage,guarded};
}

test('tab checkpoints protect the page and retry the exact failed state before its successor',async t=>{
 const {client,tab,sent,replies,write,guarded} = await tabTestFixture(t);
 assert.equal(guarded(),false);
 const staged = write(1);
 assert.equal(guarded(),true);
 assert.equal(client.hasPendingTabTestWrites,true);
 const first = staged.subscribe();
 const second = write(2).subscribe();
 await turn();
 assert.equal(sent.length,1);
 await client.retryPendingUnits();
 assert.equal(sent.length,1,'an active send owns its retry schedule');
 second.unsubscribe();
 first.unsubscribe();
 await turn();
 const retry = client.retryPendingUnits();
 await turn();
 assert.equal(sent.length,2);
 assert.deepEqual(sent[1],sent[0]);
 assert.equal(guarded(),true);
 replies[1](stateAck());
 await turn();
 assert.equal(sent.length,3);
 assert.equal(sent[2].base.previousDeliveryId,sent[1].id);
 assert.equal(sent[2].body[0].content,'Unit 2');
 assert.equal(guarded(),true);
 replies[2](stateAck());
 await retry;
 assert.equal(guarded(),false);
 assert.equal(client.hasPendingTabTestWrites,false);
 assert.equal(tab.length,0);
 replies[0](stateAck());
});

test('a tab checkpoint stays guarded after another outage and never crosses a retired view',async t=>{
 const {client,tab,sent,replies,write,guarded} = await tabTestFixture(t);
 const first = write(1).subscribe();
 await turn();
 first.unsubscribe();
 const before = [...tab.values];
 const retry = client.retryPendingUnits();
 await turn();
 assert.equal(sent.length,2);
 replies[1](new Response('',{status:503}));
 await retry;
 assert.equal(sent.length,2);
 assert.equal(guarded(),true);
 assert.deepEqual([...tab.values],before);
 client.ngOnDestroy();
 assert.equal(guarded(),false);
 await client.retryPendingUnits();
 assert.equal(sent.length,2);
 replies[0](stateAck());
 await turn();
 assert.deepEqual([...tab.values],before);
});

test('a damaged tab checkpoint leaves the original bytes intact and does not block Unit recovery',async t=>{
 const {client,tab,sent,replies,write,guarded} = await tabTestFixture(t);
 const first = write(1).subscribe();
 await turn();
 first.unsubscribe();
 const [key] = tab.values.keys();
 tab.setItem(key,'not a checkpoint');
 const errors=[];
 client.receiveError=error=>errors.push(error);
 let restored=0;
 const retry=client.unitJournal.retryPersistence.bind(client.unitJournal);
 client.unitJournal.retryPersistence=()=>{restored++;retry();};
 await client.retryPendingUnits();
 assert.equal(restored,1);
 assert.equal(errors.length,1);
 assert.doesNotMatch(errors[0].message,/not a checkpoint/);
 assert.equal(sent.length,1);
 assert.equal(guarded(),true);
 assert.equal(tab.getItem(key),'not a checkpoint');
 replies[0](stateAck());
});

test('dependent native Test state waits for the previous receipt while independent logs continue',async t=>{
 const {client,storage,sent,replies,logs,write}=await heldTestState(t);
 const complete=[1,2,3].map(n=>rx.firstValueFrom(write(n),{defaultValue:null}));
 await rx.firstValueFrom(client.testWrite('log','1',[{key:'FOCUS',content:'HAS',timeStamp:4}]));
 await turn();
 assert.equal(logs.length,1);
 for (let i=0;i<3;i++) {
  assert.equal(sent.length,i+1,'A successor must not exhaust its retries while its predecessor is still in flight.');
  assert.deepEqual(sent[i].body,[{key:'CURRENT_UNIT_ID',content:'Unit '+(i+1),timeStamp:i+1}]);
  assert.equal(sent[i].base.previousDeliveryId,sent[i-1]?.id);
  replies[i](stateAck());await complete[i];await turn();
 }
 assert.equal(new Set(sent.map(x=>x.id)).size,3);
 assert.equal(storage.length,0);
});
test('a transient retry keeps the original Test-state delivery ahead of its successor',async t=>{
 const {storage,sent,replies,write,attempts}=await heldTestState(t);
 const first=rx.firstValueFrom(write(1),{defaultValue:null});
 const second=rx.firstValueFrom(write(2),{defaultValue:null});
 await turn();
 const retry=rx.firstValueFrom(attempts.pipe(ops.timeout(3000)));
 replies[0](new Response('',{status:503}));
 assert.equal(await retry,2);
 assert.equal(sent.length,2);
 assert.deepEqual(sent[0],sent[1]);
 replies[1](stateAck());await first;await turn();
 assert.equal(sent.length,3);
 assert.equal(sent[2].base.previousDeliveryId,sent[1].id);
 replies[2](stateAck());await second;
 assert.equal(storage.length,0);
});
test('retiring a native Test leaves a queued successor unsent and recoverable',async t=>{
 const {client,storage,sent,replies,write,attempts}=await heldTestState(t);
 const first=write(1).subscribe(),next=write(2).subscribe();
 await turn();
 client.ngOnDestroy();
 assert.ok(first.closed&&next.closed);
 replies[0](stateAck());await turn();
 assert.equal(sent.length,1);
 assert.ok(storage.length>0);
 const resumed=new NativeHttpClient();t.after(()=>resumed.ngOnDestroy());
 await rx.firstValueFrom(resumed.get('/test/1',{nativeStateProtocol:true}));
 // Reopening acquires the previous journal asynchronously. Observe the
 // actual requests instead of estimating how many event-loop turns it takes.
 const restored=rx.firstValueFrom(attempts.pipe(ops.timeout(3000)));
 const recovery=resumed.prepareJournals(true);
 assert.equal(await restored,2);
 assert.equal(sent.length,2);
 assert.deepEqual(sent[1],sent[0]);
 const successor=rx.firstValueFrom(attempts.pipe(ops.timeout(3000)));
 replies[1](stateAck());
 assert.equal(await successor,3);
 assert.equal(sent.length,3);
 assert.equal(sent[2].base.previousDeliveryId,sent[1].id);
 assert.equal(sent[2].body[0].content,'Unit 2');
 replies[2](stateAck());assert.equal(await recovery,true);
 assert.equal(storage.length,0);
});
test('actual native transport recovers pre-buffer Test state with the original base and predecessor before accepting new input',async t=>{
 const f=testJournalStorage(t);session();let currentBase=nativeBase;const calls=[];
 globalThis.fetch=async(url,options)=>{calls.push({url:String(url),headers:options.headers,body:options.body});return options.method==='GET'?new Response('{"workspaceId":1}',{headers:{'X-Native-State-Base':JSON.stringify(currentBase)}}):stateAck();};
 const first=new NativeHttpClient();await rx.firstValueFrom(first.get('/test/1',{nativeStateProtocol:true}));assert.equal(calls[0].headers['X-Native-State-Protocol'],'1');assert.equal(await first.prepareJournals(true),false);
 first.captureTestState([{key:'CURRENT_UNIT_ID',content:'first',timeStamp:1}]);await rx.firstValueFrom(first.testWrite('state','1',[{key:'CURRENT_UNIT_ID',content:'first',timeStamp:1}]));
 const sent=calls.at(-1);first.captureTestState([{key:'CURRENT_UNIT_ID',content:'pre-buffer',timeStamp:2}]);first.ngOnDestroy();await turn();
 const resumed=new NativeHttpClient();t.after(()=>resumed.ngOnDestroy());currentBase={version:1,revision:7,controlEpoch:3};await rx.firstValueFrom(resumed.get('/test/1',{nativeStateProtocol:true}));
 assert.equal(await resumed.prepareJournals(true),true);const recovered=calls.at(-1);assert.equal(JSON.parse(recovered.body)[0].content,'pre-buffer');assert.deepEqual(JSON.parse(recovered.headers['X-Native-State-Base']),{...nativeBase,previousDeliveryId:sent.headers['X-Native-Delivery-Id']});
 await rx.firstValueFrom(resumed.get('/test/1',{nativeStateProtocol:true}));resumed.captureTestState([{key:'FOCUS',content:'HAS',timeStamp:3}]);await rx.firstValueFrom(resumed.testWrite('state','1',[{key:'FOCUS',content:'HAS',timeStamp:3}]));
 assert.deepEqual(JSON.parse(calls.at(-1).headers['X-Native-State-Base']),currentBase);assert.equal(f.storage.length,0);
});
test('a superseded normal state is acknowledged locally and raises one reload error without retrying an accepted packet',async t=>{
 const f=testJournalStorage(t);session();let writes=0;globalThis.fetch=async(_url,options)=>options.method==='GET'?new Response('{"workspaceId":1}',{headers:{'X-Native-State-Base':JSON.stringify(nativeBase)}}):(writes++,stateAck(true));
 const client=new NativeHttpClient();t.after(()=>client.ngOnDestroy());await rx.firstValueFrom(client.get('/test/1',{nativeStateProtocol:true}));await client.prepareJournals(true);
 client.captureTestState([{key:'CONTROLLER',content:'RUNNING',timeStamp:1}]);await assert.rejects(rx.firstValueFrom(client.testWrite('state','1',[{key:'CONTROLLER',content:'RUNNING',timeStamp:1}])),error=>error.code===409&&error.description.includes('neu laden'));assert.equal(writes,1);assert.equal(f.storage.length,0);
});
async function openDisconnectedPage(t, confirmed) {
 testJournalStorage(t);session();
 const previous=globalThis.document;
 globalThis.document={head:{querySelector:name=>name==='meta[name="testcenter-original-ui-version"]'?{content:'19.2'}:null}};
 t.after(()=>{globalThis.document=previous;});
 const client=new NativeHttpClient(),page='3805bb3d-a6aa-46e7-9c19-f98025ade003';
 t.after(()=>client.ngOnDestroy());
 const requests=[],arrived=Promise.withResolvers(),release=Promise.withResolvers();
 t.after(()=>release.resolve());
 globalThis.fetch=async (url,options)=>{
  const path=new URL(url).pathname;
  requests.push({path,headers:options.headers});
  if(path==='/test/1')return new Response('{"workspaceId":1,"laststate":{"CONNECTION":"LOST"}}',{headers:{
   'X-Native-State-Base':JSON.stringify(nativeBase),'X-Native-Connection-Page':page}});
  if(path==='/test/1/commands'){
   arrived.resolve();await release.promise;
   return new Response('[]',{headers:{'X-Native-Connection-Revision':'1'}});
  }
  assert.equal(path,'/test/1/state');
  return new Response('',{headers:{'X-Native-State-Result':JSON.stringify({
   ...nativeBase,revision:1,superseded:true,...(confirmed?{pollingConfirmed:true}:{})})}});
 };
 await rx.firstValueFrom(client.get('/test/1',{nativeStateProtocol:true,nativeConnectionPage:true}));
 await client.prepareJournals(true);
 return {client,page,requests,arrived,release};
}
test('a 19.2 reload can announce polling before a slow command read without changing other field revisions',async t=>{
 const {client,page,requests,arrived,release}=await openDisconnectedPage(t,true);
 const status=new rx.BehaviorSubject('polling'),seen=[];
 const subscription=client.afterConnectionRecovery(status).subscribe(x=>seen.push(x));t.after(()=>subscription.unsubscribe());
 assert.deepEqual(seen,['polling']);
 const poll=rx.firstValueFrom(client.get('/test/1/commands'));await arrived.promise;
 assert.equal(requests.at(-1).headers['X-Native-Connection-Page'],page);
 const packet=[{key:'CONNECTION',content:'POLLING',timeStamp:20},{key:'CURRENT_UNIT_ID',content:'1',timeStamp:21}];
 client.captureTestState(packet);
 status.next('ws-online');
 assert.deepEqual(seen,['polling']);
 release.resolve();await poll;
 assert.deepEqual(seen,['polling','ws-online']);
 await rx.firstValueFrom(client.testWrite('state','1',packet));
 assert.equal(requests.at(-1).headers['X-Native-Connection-Page'],page);
 assert.deepEqual(JSON.parse(requests.at(-1).headers['X-Native-State-Base']),nativeBase);
 // A later stale event remains an error even if the same confirmation is repeated.
 const later=[{key:'CURRENT_UNIT_ID',content:'2',timeStamp:22}];
 client.captureTestState(later);
 await assert.rejects(rx.firstValueFrom(client.testWrite('state','1',later)),error=>error.code===409);
 assert.equal(requests.at(-1).headers['X-Native-Connection-Page'],undefined);
 status.next('ws-offline');
 assert.deepEqual(seen,['polling','ws-online'],'an in-page disconnect must still wait for the next command read');
});
test('a 19.2 polling packet with another superseded field still asks for a reload',async t=>{
 const {client,page,requests}=await openDisconnectedPage(t,false);
 const packet=[{key:'CONNECTION',content:'POLLING',timeStamp:20},{key:'CURRENT_UNIT_ID',content:'old',timeStamp:21}];
 client.captureTestState(packet);
 await assert.rejects(rx.firstValueFrom(client.testWrite('state','1',packet)),error=>error.code===409);
 assert.equal(requests.at(-1).headers['X-Native-Connection-Page'],page);
});
test('a real command ACK changes only future event contexts and obsolete earlier entries do not block command completion',async t=>{
 const f=testJournalStorage(t);session();const calls=[],newBase={version:1,revision:7,controlEpoch:5};
 globalThis.fetch=async(url,options)=>{calls.push({path:new URL(url).pathname,options});
  if(options.method==='GET')return new Response('{"workspaceId":1}',{headers:{'X-Native-State-Base':JSON.stringify(nativeBase)}});
  if(String(url).endsWith('/executed'))return new Response('',{headers:{'X-Native-State-Base':JSON.stringify(newBase)}});
  return new Response('',{headers:{'X-Native-State-Result':JSON.stringify({...newBase,revision:8,controlEpoch:6,superseded:true,currentSuperseded:false})}});
 };
 const client=new NativeHttpClient();t.after(()=>client.ngOnDestroy());await rx.firstValueFrom(client.get('/test/1',{nativeStateProtocol:true}));await client.prepareJournals(true);
 const old={key:'CURRENT_UNIT_ID',content:'old',timeStamp:1},fresh={key:'CONTROLLER',content:'TERMINATED',timeStamp:2};client.captureTestState([old]);
 await rx.firstValueFrom(client.patch('/test/1/command/9007199254740993/executed',{}));assert.equal(calls.at(-1).options.headers['X-Native-State-Protocol'],'1');client.captureTestState([fresh]);
 await rx.firstValueFrom(client.testWrite('state','1',[old,fresh]));assert.deepEqual(JSON.parse(calls.at(-1).options.headers['X-Native-State-Base']),{...nativeBase,segments:[{start:1,revision:7,controlEpoch:5}]});assert.equal(f.storage.length,0);
});
function commands(t){
 t.mock.timers.enable({apis:['setTimeout','setInterval','Date']});const scope=new AbortController(),started=[],tcs={testId:'1',state$:new rx.BehaviorSubject('INIT'),testMode:{receiveRemoteCommands:false}};
 const client={accessSignal:scope.signal,get isCurrent(){return !scope.signal.aborted;},patch(path,body){const response=new rx.Subject();started.push({path,body,response,time:Date.now()});return response;}};
 for(const [key,value]of [[NativeHttpClient,client],[Tcs,tcs],[tokens.NATIVE_RUN_TEST_ID,'1'],[tokens.NATIVE_PRODUCTION,true],[tokens.NATIVE_BACKEND_URL,'/'],[tokens.NATIVE_BROADCASTER_URL,'']])bindings.set(key,value);
 const service=new CommandService(),effects=[];service.command$.subscribe(cmd=>effects.push(cmd));const send=id=>service.commandReceived$.next({id,keyword:'pause',arguments:[],timestamp:'9223372036854775807'});t.after(()=>service.ngOnDestroy());return{service,scope,started,tcs,effects,send};
}
test('native ACK starts one second apart, overlaps, deduplicates pending packets and dispatches in completion order',t=>{
 const f=commands(t),one='9223372036854775806',two='9223372036854775807';f.send(one);f.send(one);f.send(two);assert.equal(f.started.length,1);assert.deepEqual(f.effects,[]);t.mock.timers.tick(999);assert.equal(f.started.length,1);t.mock.timers.tick(1);assert.equal(f.started.length,2);assert.equal(f.started[1].time-f.started[0].time,1000);assert.ok(f.started[0].path.endsWith('/'+one+'/executed'));assert.deepEqual(f.started[0].body,{});
 f.started[1].response.next(null);f.started[1].response.complete();assert.deepEqual(f.effects.map(x=>x.id),[two]);f.started[0].response.next(null);f.started[0].response.complete();assert.deepEqual(f.effects.map(x=>x.id),[two,one]);f.send(one);t.mock.timers.tick(5000);assert.equal(f.started.length,2);assert.equal(window.tc,undefined);
});
test('a failed native ACK produces no effect and a later poll can retry it',t=>{
 const f=commands(t);f.send('1');f.started[0].response.error(Error('HTTP500'));assert.deepEqual(f.effects,[]);f.send('1');t.mock.timers.tick(1000);assert.equal(f.started.length,2);f.started[1].response.next(null);f.started[1].response.complete();assert.deepEqual(f.effects.map(x=>x.id),['1']);
});
for(const [code,retry] of [[0,true],[503,true],[404,false]])test(`native ACK recovery after HTTP ${code} waits for the command transport to recover`,t=>{
 const f=commands(t),packets=new rx.Subject(),{AppError}=load('app.interfaces.ts');
 f.service.observeEndpointAndChannel=()=>packets;
 f.tcs.testMode.receiveRemoteCommands=true;f.tcs.state$.next('RUNNING');
 const command={id:'1',keyword:'pause',arguments:[],timestamp:'1'};
 packets.next([command]);
 f.started[0].response.error(new AppError({code,label:'Owned failure',description:''}));
 t.mock.timers.tick(20000);
 assert.equal(f.started.length,1);assert.deepEqual(f.effects,[]);
 // The persisted ACK has already removed this command from the queue.
 packets.next([]);
 assert.equal(f.started.length,retry?2:1);
 if(!retry)return;
 assert.equal(f.started[1].path,f.started[0].path);
 packets.next([command]);
 t.mock.timers.tick(10000);assert.equal(f.started.length,2);assert.deepEqual(f.effects,[]);
 f.started[1].response.next(null);f.started[1].response.complete();
 packets.next([]);packets.next([command]);
 t.mock.timers.tick(10000);assert.equal(f.started.length,2);
 assert.deepEqual(f.effects.map(value=>value.id),['1']);
});
for (const [older, newer, expected] of [
  ['pause', 'resume', ['resume']],
  ['resume', 'pause', ['pause']],
  ['pause', 'terminate', ['terminate']],
  ['terminate', 'resume', ['resume']],
  ['pause', 'goto', ['goto']],
  ['goto', 'pause', ['pause']],
  ['goto', 'goto', ['goto']],
  ['pause', 'debug', ['debug', 'pause']]
]) {
  test(`native recovery of ${older} ACK after a newer ${newer} ACK`, t => {
    const f = commands(t);
    const packets = new rx.Subject();
    const {AppError} = load('app.interfaces.ts');
    const first = {id: '9223372036854775806', keyword: older, arguments: [], timestamp: '1'};
    const second = {id: '9223372036854775807', keyword: newer, arguments: [], timestamp: '2'};
    f.service.observeEndpointAndChannel = () => packets;
    f.tcs.testMode.receiveRemoteCommands = true;
    f.tcs.state$.next('RUNNING');

    packets.next([first, second]);
    f.started[0].response.error(new AppError({code: 0, label: 'Owned failure', description: ''}));
    t.mock.timers.tick(1000);
    f.started[1].response.next(null);
    f.started[1].response.complete();
    assert.deepEqual(f.effects, [second]);

    // Both first-time ACKs were committed. The recovered snapshot has neither.
    packets.next([]);
    t.mock.timers.tick(1000);
    assert.equal(f.started.length, 3);
    assert.equal(f.started[2].path, f.started[0].path);
    packets.next([]);
    f.started[2].response.next(null);
    f.started[2].response.complete();
    packets.next([]);
    t.mock.timers.tick(1000);
    assert.equal(f.started.length, 3);
    assert.deepEqual(f.effects.map(command => command.keyword), expected);
  });
}
test('access retirement drops an ambiguous ACK before the next command snapshot',t=>{
 const f=commands(t),packets=new rx.Subject(),{AppError}=load('app.interfaces.ts');
 f.service.observeEndpointAndChannel=()=>packets;
 f.tcs.testMode.receiveRemoteCommands=true;f.tcs.state$.next('RUNNING');
 f.send('1');f.started[0].response.error(new AppError({code:0,label:'Owned failure',description:''}));
 f.scope.abort();packets.next([]);t.mock.timers.tick(10000);
 assert.equal(f.started.length,1);assert.deepEqual(f.effects,[]);
});
test('access retirement cancels pending native ACKs and queued starts',t=>{
 const f=commands(t);f.send('1');f.send('2');f.scope.abort();f.started[0].response.next(null);t.mock.timers.tick(10000);assert.equal(f.started.length,1);assert.deepEqual(f.effects,[]);
});
test('a retired test cannot redirect delayed ACKs or effects to another test in the same actor',t=>{
 const f=commands(t);f.send('1');f.send('2');f.tcs.testId='2';f.started[0].response.next(null);f.started[0].response.complete();t.mock.timers.tick(2000);f.send('3');t.mock.timers.tick(2000);assert.equal(f.started.length,1);assert.deepEqual(f.effects,[]);
});
test('destroying a native run aborts its requests while preserving the actor session',async()=>{
 const owner=session(),client=new NativeHttpClient();let signal,complete=0;globalThis.fetch=(_url,options)=>{signal=options.signal;return new Promise((_resolve,reject)=>signal.addEventListener('abort',()=>reject(Error('run destroyed')),{once:true}));};
 client.get('/test/1/commands').subscribe({complete:()=>complete++});client.ngOnDestroy();await settle();assert.equal(signal.aborted,true);assert.equal(client.accessSignal.aborted,true);assert.equal(complete,1);assert.equal(owner.access().token,'actor-A');await assert.rejects(rx.firstValueFrom(client.get('/test/1/commands')));
});
const {NativePlayerChannel}=load('native-player-channel.ts');
function playerChannel(){const owner=new AbortController(),sent=[];let current=true;const channel=new NativePlayerChannel(owner.signal,()=>current);const source={postMessage:(data,origin)=>sent.push({data,origin})},frame={contentWindow:source,isConnected:true,remove(){this.isConnected=false;}},lease=channel.bind(frame,'UNIT_A',()=>true);const event=(data,options={})=>({data,source,origin:'null',...options});return{owner,sent,channel,source,frame,lease,event,retire:()=>current=false};}
test('native player accepts only its connected opaque frame and nonce, never public aliases or ambient windows',()=>{
 const f=playerChannel(),ready={type:'vopReadyNotification',metadata:{specVersion:'6.0'}};
 for(const options of[{source:{}},{origin:'https://foreign.invalid'}])assert.equal(f.channel.receive(f.event(ready,options)),undefined);
 assert.equal(f.channel.receive(f.event(null)),undefined);assert.equal(f.channel.receive(f.event([])),undefined);assert.equal(f.channel.receive(f.event({type:'vopStateChangedNotification',sessionId:f.lease.nonce})),undefined);
 assert.ok(f.channel.receive(f.event(ready)));assert.equal(f.channel.beginReady(f.lease),true);assert.equal(f.channel.receive(f.event(ready)),undefined);assert.equal(f.channel.completeReady(f.lease),true);
 assert.equal(f.channel.receive(f.event({type:'vopStateChangedNotification',sessionId:'UNIT_A'})),undefined);
 assert.equal(f.channel.receive(f.event({type:'vopStateChangedNotification',sessionId:'old-nonce'})),undefined);
 const packet=f.channel.receive(f.event({type:'vopStateChangedNotification',sessionId:f.lease.nonce,unitState:{dataParts:{a:'{"raw":true}'}}}));assert.equal(packet.message.sessionId,'UNIT_A');assert.deepEqual(packet.message.unitState,{dataParts:{a:'{"raw":true}'}});
 f.channel.send({type:'vopStartCommand',sessionId:'UNIT_A',unitDefinition:'raw XML'});assert.equal(f.sent.length,1);assert.equal(f.sent[0].data.sessionId,f.lease.nonce);assert.equal(f.sent[0].origin,'*');f.channel.send({type:'vopStartCommand',sessionId:'UNIT_B'});assert.equal(f.sent.length,1);f.channel.destroy();
});
test('replacing a native frame with the same unit alias retires its nonce and target',()=>{
 const f=playerChannel();f.channel.beginReady(f.lease);const second={contentWindow:{postMessage(){}},isConnected:true,remove(){this.isConnected=false;}},next=f.channel.bind(second,'UNIT_A',()=>true);assert.notEqual(next.nonce,f.lease.nonce);assert.equal(f.frame.isConnected,false);assert.equal(f.channel.completeReady(f.lease),false);assert.equal(f.channel.receive(f.event({type:'vopReadyNotification'})),undefined);f.channel.send({sessionId:'UNIT_A',type:'vopStartCommand'});assert.deepEqual(f.sent,[]);f.channel.destroy();
});
test('native frame retirement physically detaches on run/actor loss and suppresses delayed ready or output',()=>{
 const f=playerChannel();f.channel.beginReady(f.lease);f.owner.abort();assert.equal(f.frame.isConnected,false);assert.equal(f.channel.completeReady(f.lease),false);assert.equal(f.channel.receive(f.event({type:'vopReadyNotification'})),undefined);f.channel.send({sessionId:'UNIT_A',type:'vopStartCommand'});assert.deepEqual(f.sent,[]);
 const g=playerChannel();g.channel.beginReady(g.lease);g.retire();assert.equal(g.channel.completeReady(g.lease),false);assert.equal(g.channel.receive(g.event({type:'vopReadyNotification'})),undefined);g.channel.destroy();
});
test('a delayed old native view cleanup cannot retire the replacement frame lease',()=>{
 const f=playerChannel(),nextFrame={contentWindow:{postMessage(){}},isConnected:true,remove(){this.isConnected=false;}},next=f.channel.bind(nextFrame,'UNIT_B',()=>true);f.channel.clear(f.lease);assert.equal(nextFrame.isConnected,true);assert.equal(f.channel.beginReady(next),true);assert.equal(f.channel.completeReady(next),true);f.channel.destroy();
});
angular.Component=()=>value=>value;angular.ViewChild=()=>()=>{};
const {VeronaAPIService}=load('test-controller/services/verona-api.service.ts'),{UnithostComponent}=load('test-controller/components/unithost/unithost.component.ts');
test('block release words use the login keypad only when every position can be entered', () => {
  const {blockInputMode} = load('shared/components/code-input/code-keypad.ts');
  for (const [mode, word] of [
    ['keypad-numbers', '987654321'],
    ['keypad-symbols', '123456789'],
    ['keypad-symbols-alt', '654321']
  ]) {
    assert.equal(blockInputMode(mode, word.length, word), mode);
    for (const length of [undefined, word.length - 1]) {
      assert.equal(blockInputMode(mode, length, word), 'text-field');
    }
    for (const prompt of ['sample', 'Ö', '901', 'a123', '1 2', '1.2']) {
      assert.equal(blockInputMode(mode, prompt.length, prompt), 'text-field');
    }
  }
  assert.equal(blockInputMode('text-field', 3, '123'), 'text-field');
  assert.equal(blockInputMode('keypad-symbols-alt', 3, '127'), 'text-field');
  assert.equal(blockInputMode('keypad-symbols', 3, '127'), 'keypad-symbols');
});

test('a shorter release word keeps the configured keys with exactly one slot per required symbol', () => {
  const {blockInputMode} = load('shared/components/code-input/code-keypad.ts');
  for (const mode of ['keypad-numbers', 'keypad-symbols', 'keypad-symbols-alt']) {
    assert.equal(blockInputMode(mode, 4, '123'), mode);
    assert.equal(blockInputMode(mode, 5, '2'), mode);
    assert.equal(blockInputMode(mode, 4, '120'), 'text-field');
    assert.equal(blockInputMode(mode, 4, ''), 'text-field');
    const host = Object.create(UnithostComponent.prototype);
    host.tcs = { currentUnit: { parent: { locked: { through: { restrictions: { codeToEnter: { code: '123' } } } } } } };
    host.loginInputMode = mode;
    host.loginInputLength = 4;
    assert.equal(host.codeInputMode, mode);
    assert.equal(host.codeInputLength, 3);
    host.tcs.currentUnit.parent.locked.through.restrictions.codeToEnter.code = '1234';
    assert.equal(host.codeInputLength, 4);
    host.tcs.currentUnit.parent.locked.through.restrictions.codeToEnter.code = 'sample';
    assert.equal(host.codeInputMode, 'text-field');
  }
});

function unitHost(){
 bindings.set(navigationTypes.Router,{currentNavigation:()=>null,lastSuccessfulNavigation:()=>null});
 const owner=new AbortController(),client={accessSignal:owner.signal,get isCurrent(){return !owner.signal.aborted;}},sent=[];bindings.set(NativeHttpClient,client);bindings.set(tokens.NATIVE_FILE_SERVER_URL,'/');const api=new VeronaAPIService();
 const unit={alias:'UNIT_A',sequenceId:1,label:'Private A',definition:'<Unit>A raw Ω</Unit>',unitDefinitionType:'unit.test',dataParts:{a:'{"raw":true}'},state:{}},tcs={currentUnit:unit,currentUnitSequenceId:1,workspaceId:'9223372036854775807',booklet:{config:{}},sharedParameters:[],AddToUnitStateBuffer(){},testMode:{saveResponses:true}};let resolve,reject;const barrier=new Promise((a,b)=>{resolve=a;reject=b;});tcs.closeAllBuffers=()=>barrier;
 const mds={http:client,appConfig:{veronaPlayerApiVersionMin:2,veronaPlayerApiVersionMax:6},getAuthData:()=>({groupToken:'cap-A',viewSettings:{}})},host=new UnithostComponent(tcs,mds,{},api,{}, {},{backendUrl:'/'},{}),source={postMessage:(data,origin)=>sent.push({data,origin})},frame={contentWindow:source,isConnected:true,remove(){this.isConnected=false;}},lease=api.channel.bind(frame,unit.alias,()=>tcs.currentUnit===unit);host.playerLease=lease;
 return{owner,api,unit,tcs,mds,host,source,frame,lease,sent,resolve,reject,event:{source,origin:'null',data:{type:'vopReadyNotification',metadata:{specVersion:'6.0'}}}};
}
test('only an uninitialized capture Unit in a saving Test waits for its initial state receipt before showing the Player',async t=>{
 const oldWindow=Object.getOwnPropertyDescriptor(globalThis,'window');
 Object.defineProperty(globalThis,'window',{configurable:true,value:{location:{origin:'https://owned.invalid'}}});
 t.after(()=>{if(oldWindow)Object.defineProperty(globalThis,'window',oldWindow);else delete globalThis.window;});
 for(const [pending,saving,retire] of [[true,true,false],[true,true,true],[false,true,false],[true,false,false]]){
  const f=unitHost(),events=[],wait=pending&&saving;
  try{
   f.tcs.testMode.saveResponses=saving;
   if(pending)f.unit.nativeAttachmentPending=true;
   f.tcs.unitContentReady$={next:value=>events.push(value)};
   f.frame.style={visibility:wait?'hidden':''};
   f.host.iFrameItemplayer=f.frame;
   const flush=f.tcs.closeAllBuffers;
   f.tcs.closeAllBuffers=(name,kind='closed')=>{events.push([name,kind]);return flush();};
   const starting=f.host.handleIncomingMessage(f.event);
   const request=['handleReadyNotification',wait?'saved':'closed'];
   assert.deepEqual(events,[request]);
   assert.equal(f.sent.length,0);
   if(retire)f.owner.abort();
   f.resolve({targets:{}});
   await starting;
   assert.equal(f.sent.length,retire?0:1);
   assert.deepEqual(events,wait&&!retire?[request,true]:[request]);
   assert.equal(f.frame.style.visibility,retire?'hidden':'');
   if(wait&&!retire)assert.equal(Boolean(f.unit.nativeAttachmentPending),false);
  }finally{f.host.ngOnDestroy();f.api.ngOnDestroy();}
 }
});

test('the initial native capture frame is mounted sandboxed and revealed only on a successful receipt',async t=>{
 const oldDoc=Object.getOwnPropertyDescriptor(globalThis,'document');
 const oldWindow=Object.getOwnPropertyDescriptor(globalThis,'window');
 Object.defineProperty(globalThis,'window',{configurable:true,value:{location:{origin:'https://owned.invalid'}}});
 t.after(()=>{
  if(oldDoc)Object.defineProperty(globalThis,'document',oldDoc);else delete globalThis.document;
  if(oldWindow)Object.defineProperty(globalThis,'window',oldWindow);else delete globalThis.window;
 });
 for(const failure of [false,true]){
  const f=unitHost(),events=[],attrs={};
  try{
   f.unit.nativeAttachmentPending=true;
   f.tcs.unitContentReady$={next:value=>events.push(value)};
   const frame={contentWindow:f.source,style:{visibility:''},srcdoc:'',isConnected:false,
    setAttribute:(name,value)=>{attrs[name]=value;},remove(){this.isConnected=false;}};
   Object.defineProperty(globalThis,'document',{configurable:true,value:{createElement:name=>{assert.equal(name,'iframe');return frame;}}});
   f.host.iFrameHostElement={nativeElement:{appendChild:node=>{
    assert.equal(node,frame);
    assert.equal(attrs.srcdoc,'<main>Capture</main>');
    assert.equal(attrs.referrerpolicy,'no-referrer');
    assert.doesNotMatch(attrs.sandbox,/allow-same-origin/u);
    node.isConnected=true;
   }}};
   f.host.prepareIframe({html:'<main>Capture</main>',restoresAuthoredPageIds:false});
   assert.equal(attrs.srcdoc,'<main>Capture</main>');
   assert.match(attrs.sandbox,/allow-scripts/u);assert.doesNotMatch(attrs.sandbox,/allow-same-origin/u);
   assert.equal(frame.style.visibility,'hidden');assert.equal(frame.isConnected,true);
   const started=f.host.handleIncomingMessage(f.event);
   assert.deepEqual(events,[false]);
   if(failure)f.reject(new Error('initial capture state not saved'));
   else f.resolve({targets:{}});
   await started;
   assert.equal(f.sent.length,failure?0:1);
   assert.equal(frame.style.visibility,failure?'hidden':'');
   assert.deepEqual(events,failure?[false]:[false,true]);
   if(failure)assert.ok(f.mds.appError);
  }finally{f.host.ngOnDestroy();f.api.ngOnDestroy();}
 }
});

test('the actual Source Unit host starts only its own ready frame with opaque session and unchanged definition/state',async t=>{
 const browserOrigin='https://owned.invalid';
 const previousWindow=Object.getOwnPropertyDescriptor(globalThis,'window');
 Object.defineProperty(globalThis,'window',{configurable:true,value:{location:{origin:browserOrigin}}});
 t.after(()=>{if(previousWindow)Object.defineProperty(globalThis,'window',previousWindow);else delete globalThis.window;});
 const f=unitHost(),pending=f.host.handleIncomingMessage(f.event);assert.equal(f.sent.length,0);f.resolve({targets:{}});await pending;
 assert.equal(f.sent.length,1);
 const {data}=f.sent[0];
 assert.equal(data.sessionId,f.lease.nonce);assert.equal(data.unitDefinition,f.unit.definition);
 assert.deepEqual(data.unitState.dataParts,f.unit.dataParts);
 assert.equal(data.playerConfig.directDownloadUrl,browserOrigin+'/file/cap-A/ws_9223372036854775807/Resource');
 f.host.ngOnDestroy();f.api.ngOnDestroy();
});
test('the native Unit host validates Verona major versions and build metadata from its own frame', async t => {
 const previousWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
 Object.defineProperty(globalThis, 'window', {configurable:true, value:{location:{origin:'https://owned.invalid'}}});
 t.after(() => {
  if (previousWindow) Object.defineProperty(globalThis, 'window', previousWindow);
  else delete globalThis.window;
 });
 for(const declaration of [{apiVersion:'4'},{apiVersion:'5.2.1+build.9'},{metadata:{specVersion:'6.0.0-rc.3+build.2'}}]){
  const f = unitHost();
  try{
   const ready = {...f.event, data:{type:'vopReadyNotification', ...declaration}};
   const started = f.host.handleIncomingMessage(ready);
   f.resolve({targets:{}});
   await started;
   assert.equal(f.mds.appError,undefined);
   assert.equal(f.sent.length,1);
   assert.equal(f.sent[0].data.type,'vopStartCommand');
   assert.equal(f.sent[0].data.sessionId,f.lease.nonce);
  }finally{f.host.ngOnDestroy();f.api.ngOnDestroy();}
 }
 for (const apiVersion of ['1','7','4bad','4-beta','4.1.2.3','unknown','4x','1.0.0+build.9','7.0.0+local',
  '4+build','4.1.2+','4.1.2++a','4.1.2+a..b','4.1.2+name with spaces','4.1.2-rc..4+build']) {
  const invalid = unitHost();
  try {
   const pending = invalid.host.handleIncomingMessage({...invalid.event, data:{type:'vopReadyNotification', apiVersion}});
   invalid.resolve({targets:{}});
   await pending;
   assert.equal(invalid.mds.appError?.label,'Unpassende Verona-Version',apiVersion);
   assert.deepEqual(invalid.sent,[]);
  } finally {invalid.host.ngOnDestroy();invalid.api.ngOnDestroy();}
 }
});
for(const failure of [false,true])test('the actual Unit host drops late '+(failure?'failed':'successful')+' ready work after unit replacement',async()=>{
 const f=unitHost(),pending=f.host.handleIncomingMessage(f.event);f.tcs.currentUnit={...f.unit,alias:'UNIT_B',sequenceId:2,definition:'B secret'};const nextFrame={contentWindow:{postMessage(){}},isConnected:true,remove(){this.isConnected=false;}};f.api.channel.bind(nextFrame,'UNIT_B',()=>true);
 if(failure)f.reject(Error('A private failure'));else f.resolve({targets:{}});await pending;assert.deepEqual(f.sent,[]);assert.equal(f.mds.appError,undefined);f.host.ngOnDestroy();assert.equal(nextFrame.isConnected,true,'old view destruction cannot detach B');f.api.ngOnDestroy();
});
test('destroying the actual Unit host before its deferred initialization prevents late subscriptions',async()=>{
 const f=unitHost();f.host.ngOnInit();f.host.ngOnDestroy();await settle();assert.deepEqual(f.host.subscriptions,{});assert.equal(f.frame.isConnected,false);f.api.ngOnDestroy();
});
const {UnitDeactivateGuard}=load('test-controller/routing/unit-deactivate.guard.ts');
function leaving(){const f=playerChannel(),pending=new rx.Subject(),events=new rx.Subject();let id=7;const client={ownError:error=>error,accessSignal:f.owner.signal,get isCurrent(){return !f.owner.signal.aborted;}},tcs={booklet:{config:{}},getUnitDeactivationCheck:()=>pending},router={currentNavigation:()=>({id,trigger:'imperative'}),events};bindings.set(NativeHttpClient,client);return{...f,pending,events,tcs,router,guard:new UnitDeactivateGuard(tcs,router),component:{holdPlayer:()=>f.channel.hold()},nextNavigation:()=>id++};}
test('native unit deactivation without a mounted outlet still performs the leave check', async () => {
 for (const allow of [false, true]) {
  const f = leaving();
  const targets = [];
  f.tcs.getUnitDeactivationCheck = url => { targets.push(url); return rx.of(allow); };
  const result = f.guard.canDeactivate(null, {}, {}, {url: '/native-test/1/status'});
  assert.equal(await rx.firstValueFrom(result), allow);
  assert.deepEqual(targets, ['/native-test/1/status']);
  f.events.next(new navigationTypes.NavigationEnd(7));
  assert.equal(f.events.observers.length, 0);
  f.channel.destroy();
 }
});
test('actual native leave guard retains the frame inert through saving and restores it unchanged on Stay',()=>{
 const f=leaving(),before=f.frame;let result;f.guard.canDeactivate(f.component,{}, {},{url:'/native-test/1/u/2'}).subscribe(v=>result=v);assert.equal(f.frame.inert,true);assert.equal(f.frame.isConnected,true);assert.equal(result,undefined);f.pending.next(false);assert.equal(result,false);assert.equal(f.frame,before);assert.equal(f.frame.inert,false);assert.equal(f.frame.isConnected,true);assert.equal(f.events.observers.length,0);f.channel.destroy();
});
test('actual native leave guard holds the same frame until a successful guard navigation settles',()=>{
 const f=leaving();f.guard.canDeactivate(f.component,{}, {},{url:'/native-test/1/u/2'}).subscribe();f.pending.next(true);assert.equal(f.frame.inert,true);f.events.next(new navigationTypes.NavigationCancel(7));assert.equal(f.frame.inert,false);assert.equal(f.frame.isConnected,true);f.channel.destroy();
});
test('native leave retirement cancels pending work, detaches the frame and cannot block actor replacement',()=>{
 const f=leaving();let result;f.guard.canDeactivate(f.component,{}, {},{url:'/native-test/1/u/2'}).subscribe(v=>result=v);f.owner.abort();assert.equal(result,true);assert.equal(f.frame.isConnected,false);assert.equal(f.pending.observers.length,0);assert.equal(f.events.observers.length,0);f.pending.next(false);assert.equal(result,true);
});
test('overlapping native navigation holds cannot release each other early',()=>{
 const f=leaving(),first=new rx.Subject(),second=new rx.Subject();let count=0;f.tcs.getUnitDeactivationCheck=()=>++count===1?first:second;f.guard.canDeactivate(f.component,{}, {},{url:'/native-test/1/u/2'}).subscribe();f.nextNavigation();f.guard.canDeactivate(f.component,{}, {},{url:'/native-test/1/u/3'}).subscribe();first.next(false);assert.equal(f.frame.inert,true);second.next(true);f.events.next(new navigationTypes.NavigationEnd(8));assert.equal(f.frame.inert,false);f.channel.destroy();
});
const {UnitActivateGuard}=load('test-controller/routing/unit-activate.guard.ts');
test('actual native unit guard preserves the complete signed-int64 test route',async()=>{
 const id='9223372036854775807';bindings.set(tokens.NATIVE_RUN_TEST_ID,id);const guard=new UnitActivateGuard({booklet:null},{parseUrl:path=>path},{});assert.equal(await guard.canActivate({parent:{params:{t:id}},params:{u:'1'}}),'/native-test/'+id);
});
test('actual native unit guard rejects a different run before reading its unit or booklet',async()=>{
 bindings.set(tokens.NATIVE_RUN_TEST_ID,'1');const guard=new UnitActivateGuard({booklet:{},getUnit(){throw Error('must not read another run');}},{parseUrl:path=>path},{});assert.equal(await guard.canActivate({parent:{params:{t:'2'}},params:{u:'1'}}),'/native-test');
});
test('actual native unit guard applies GOTO admission only to its exact, still owned target', async () => {
 bindings.set(tokens.NATIVE_RUN_TEST_ID, '1');
 Tcs.unitIsInaccessible = unit => unit.lockedAfterLeaving;
 const locked = {sequenceId: 2, lockedAfterLeaving: true};
 const next = {sequenceId: 3, lockedAfterLeaving: false};
 let owned = true, canEnter = true, fallback = 3;
 let checked = 0;
 const info = {
  unitSequenceId: 2,
  ownsGoto: () => owned,
  canEnterGoto(unit) { assert.equal(unit, locked); checked++; return canEnter; }
 };
 const guard = new UnitActivateGuard({
  testId: '1', booklet: {},
  getUnit: sequence => sequence === 2 ? locked : next,
  getNavigationState: () => ({targets: {next: fallback}})
 }, {currentNavigation: () => ({extras: {info}}), parseUrl: path => path}, {});
 const navigate = u => guard.canActivate({parent: {params: {t: '1'}}, params: {u}});
 assert.equal(await navigate('2'), true);
 canEnter = false;
 assert.equal(await navigate('2'), '/native-test/1/u/3');
 assert.equal(await navigate('3'), true);
 fallback = null;
 assert.equal(await navigate('2'), false);
 owned = false;
 assert.equal(await navigate('2'), false);
 assert.equal(checked, 3);
});
angular.signal=(await import(pathToFileURL(require.resolve('@angular/core')).href)).signal;
const {HeaderService:NativeParticipantHeader}=load('shared/services/header.service.ts');
test('native participant header physically clears its title at retirement and ignores late old-view writes',()=>{
 const a=new AbortController();bindings.set(NativeHttpClient,{accessSignal:a.signal});const old=new NativeParticipantHeader();old.title='A private';old.isHeaderHidden=true;assert.equal(old.title,'A private');a.abort();assert.equal(old.title,'');assert.equal(old.state().title,'');
 const b=new AbortController();bindings.set(NativeHttpClient,{accessSignal:b.signal});const current=new NativeParticipantHeader();current.title='B private';old.title='late A';assert.equal(old.title,'');assert.equal(current.title,'B private');old.ngOnDestroy();assert.equal(current.title,'B private');b.abort();assert.equal(current.title,'');current.ngOnDestroy();
});

const {NativeOwnedDialog,NativeOwnedSnackBar}=load('native-owned-overlays.ts');
function overlayUi(){
 const dialogs=[],snacks=[],nodes=new Map();
 const parentDialog={open(component,config){const closed=new rx.Subject(),element={removed:false,remove(){this.removed=true;}},ref={id:dialogs.length,config,element,closes:0,disposes:0,detects:0,afterClosed:()=>closed,close(value){this.closes++;closed.next(value);closed.complete();},componentRef:{location:{nativeElement:element},changeDetectorRef:{detectChanges(){ref.detects++;}}}};dialogs.push(ref);return ref;}};
 const cdkDialog={getDialogById(id){const ref=dialogs[id];return ref&&{overlayRef:{dispose(){ref.disposes++;ref.element.remove();ref.close();}}};}};
 const parentSnack={
  open(message,action,config){
   const opened=new rx.Subject(),dismissed=new rx.Subject(),panel=config.panelClass.at(-1);
   const element={
    classList:{contains:name=>config.panelClass.includes(name)},removed:false,
    remove(){this.removed=true;nodes.delete(panel);}
   };
   const ref={
    message,config,element,dismisses:0,afterOpened:()=>opened,afterDismissed:()=>dismissed,
    show(){opened.next();opened.complete();},
    dismiss(){this.dismisses++;dismissed.next();dismissed.complete();}
   };
   snacks.push(ref);nodes.set(panel,element);return ref;
  },
  dismiss(){throw Error('Unowned global dismissal');}
 };
 return{dialogs,snacks,parentDialog,cdkDialog,parentSnack,document:{
  querySelector(selector){return nodes.get(selector.slice(1))??null;},
  querySelectorAll(selector){return nodes.has(selector.slice(1))?[nodes.get(selector.slice(1))]:[];}
 }};
}
function overlays(ui=overlayUi()){
 const f=playerChannel(),client={ownError:error=>error,accessSignal:f.owner.signal,get isCurrent(){return !f.owner.signal.aborted;}},injector={owned:true};
 for(const[key,value]of[[NativeHttpClient,client],[VeronaAPIService,{channel:f.channel}],[MaterialDialog,ui.parentDialog],[CdkDialog,ui.cdkDialog],[MaterialSnack,ui.parentSnack],[OwnedEnvironment,injector],[OwnedDocument,ui.document]])bindings.set(key,value);
 return{...f,ui,client,injector,dialog:new NativeOwnedDialog(),snack:new NativeOwnedSnackBar()};
}
test('native dialog Stay releases only its own hold and preserves the navigation hold',()=>{
 const f=overlays(),release=f.channel.hold(),values=[];f.dialog.open(class{}).afterClosed().subscribe(v=>values.push(v));const ref=f.ui.dialogs[0];assert.equal(ref.detects,1);assert.equal(ref.config.injector,f.injector);assert.equal(f.frame.inert,true);
 ref.close(false);assert.deepEqual(values,[false]);assert.equal(f.frame.inert,true);assert.equal(f.frame.isConnected,true);release();assert.equal(f.frame.inert,false);f.dialog.ngOnDestroy();
});
test('unit replacement cancels and physically removes only its owned dialog without a fabricated decision',()=>{
 const f=overlays(),values=[];f.dialog.open(class{}).afterClosed().subscribe(v=>values.push(v));const ref=f.ui.dialogs[0],next={isConnected:true,inert:false,contentWindow:{postMessage(){}},remove(){this.isConnected=false;}};
 f.channel.bind(next,'UNIT_B',()=>true);assert.equal(ref.closes,1);assert.equal(ref.element.removed,true);assert.equal(f.frame.isConnected,false);assert.equal(next.inert,false);assert.deepEqual(values,[]);
 f.dialog.open(class{}).afterClosed().subscribe(v=>values.push(v));assert.equal(next.inert,true);f.ui.dialogs[1].close(true);assert.deepEqual(values,[true]);assert.equal(next.inert,false);f.dialog.ngOnDestroy();
});
test('a Run-owned error keeps replacement Players inert and disappears when its owner retires',()=>{
 const f=overlays(),values=[];
 f.dialog.open(class{}, {}, 'run').afterClosed().subscribe(value=>values.push(value));
 const ref=f.ui.dialogs[0],next={isConnected:true,inert:false,contentWindow:{postMessage(){}},remove(){this.isConnected=false;}};
 assert.equal(f.frame.inert,true);
 f.channel.bind(next,'UNIT_A',()=>true);
 assert.equal(ref.closes,0);assert.equal(f.frame.isConnected,false);assert.equal(next.inert,true);
 f.owner.abort();
 assert.equal(ref.closes,1);assert.equal(ref.element.removed,true);assert.equal(next.isConnected,false);
 assert.deepEqual(values,[]);f.dialog.ngOnDestroy();
});
test('transferring a Run error disposes only its owned overlay immediately and only once',()=>{
 const f=overlays(),values=[];
 const notice=f.dialog.open(class{}, {}, 'run');
 notice.afterClosed().subscribe(value=>values.push(value));
 f.dialog.open(class{});
 const [old,other]=f.ui.dialogs;
 notice.retire();
 assert.equal(old.disposes,1);assert.equal(old.element.removed,true);assert.deepEqual(values,[]);
 assert.equal(other.disposes,0);assert.equal(other.element.removed,false);assert.equal(f.frame.inert,true);
 notice.retire();f.dialog.ngOnDestroy();
 assert.equal(old.disposes,1);assert.equal(other.closes,1);
});
test('actor retirement cannot close or release a replacement dialog and drops late opens',()=>{
 const ui=overlayUi(),a=overlays(ui),values=[];a.dialog.open(class{}).afterClosed().subscribe(v=>values.push(v));const b=overlays(ui);b.dialog.open(class{});a.owner.abort();assert.equal(ui.dialogs[0].element.removed,true);assert.equal(ui.dialogs[0].closes,1);assert.equal(ui.dialogs[1].element.removed,false);assert.equal(ui.dialogs[1].closes,0);assert.equal(b.frame.inert,true);assert.deepEqual(values,[]);
 a.dialog.open(class{}).afterClosed().subscribe(v=>values.push(v));assert.equal(ui.dialogs.length,2);assert.deepEqual(values,[]);a.dialog.ngOnDestroy();b.owner.abort();b.dialog.ngOnDestroy();
});
test('native snackbar retirement removes only its private panel and never dismisses globally',()=>{
 const ui=overlayUi(),a=overlays(ui);a.snack.open('A private','',{panelClass:'source-class'});const b=overlays(ui);b.snack.open('B private');a.owner.abort();assert.equal(ui.snacks[0].element.removed,true);assert.equal(ui.snacks[0].dismisses,1);assert.equal(ui.snacks[1].element.removed,false);assert.equal(ui.snacks[1].dismisses,0);assert.ok(ui.snacks[0].config.panelClass.includes('source-class'));assert.equal(a.snack.open('late'),undefined);assert.equal(ui.snacks.length,2);a.snack.ngOnDestroy();b.owner.abort();b.snack.ngOnDestroy();
});
test('review layout reserves the incoming snackbar before the previous notice releases its space',()=>{
 const f=overlays(),notice=f.snack;
 const first=notice.open('Timer');
 assert.deepEqual(notice.noticePanels(),[first.element]);
 first.show();
 assert.deepEqual(notice.noticePanels(),[first.element]);
 const saved=notice.open('Saved');
 assert.deepEqual(notice.noticePanels(),[first.element,saved.element]);
 first.dismiss();
 assert.deepEqual(notice.noticePanels(),[saved.element]);
 saved.show();
 assert.deepEqual(notice.noticePanels(),[saved.element]);
 saved.dismiss();
 assert.deepEqual(notice.noticePanels(),[]);
 const pending=notice.open('Pending');
 f.owner.abort();
 pending.show();
 assert.deepEqual(notice.noticePanels(),[]);
 assert.equal(pending.dismisses,1);
 notice.ngOnDestroy();
});
const {ToastService}=load('shared/services/toast.service.ts');
test('native Source toast stacking keeps independent dismissals and retires without a fake user action',t=>{
 t.mock.timers.enable({apis:['setTimeout']});const f=overlays(),toast=new ToastService(),values=[],completed=[];toast.showSnackbar('A one','close',100).subscribe({next:()=>values.push(1),complete:()=>completed.push(1)});toast.showSnackbar('A two','close',200).subscribe({next:()=>values.push(2),complete:()=>completed.push(2)});assert.equal(toast.toasts().length,2);
 toast.dismissToast(toast.toasts()[0].id);toast.dismissToast(1);assert.deepEqual(values,[1]);assert.equal(toast.toasts().length,1);f.owner.abort();assert.equal(toast.toasts().length,0);assert.deepEqual(values,[1]);assert.deepEqual(completed,[1,2]);toast.showSnackbar('late').subscribe(()=>values.push(3));t.mock.timers.tick(500);assert.deepEqual(values,[1]);toast.ngOnDestroy();f.dialog.ngOnDestroy();f.snack.ngOnDestroy();
});

const {TestControllerService:NativeController}=load('test-controller/services/test-controller.service.ts');

test('returning to the originally restored page persists its number, index and changed page count together', () => {
  const saved = {CURRENT_PAGE_NR: '2', CURRENT_PAGE_ID: '1', PAGE_COUNT: '2'};
  const unit = {id: 'first', alias: 'A', state: {...saved}};
  const captured = [], buffered = [];
  const controller = Object.assign(Object.create(NativeController.prototype), {
    getUnit: () => unit, testMode: {saveResponses: true},
    nativeHttp: {captureUnitState: (_alias, _id, state) => captured.push(state)},
    unitStateBuffer$: {next: entry => buffered.push(entry.state)}
  });
  const report = state => controller.AddToUnitStateBuffer(1, Object.entries(state).map(
    ([key, content]) => ({key, content, timeStamp: 100 + captured.length})
  ));
  const newer = {CURRENT_PAGE_NR: 'summary', CURRENT_PAGE_ID: '0', PAGE_COUNT: '3'};
  report(newer);
  report(newer);
  report(saved);
  assert.deepEqual(captured.map(entries => Object.fromEntries(entries.map(({key, content}) => [key, content]))),
    [newer, saved]);
  assert.deepEqual(buffered, captured);
  assert.deepEqual(unit.state, saved);
});

function pageBeforeUnit(t, simple = false) {
  t.mock.timers.enable({apis: ['setTimeout']});
  const f = playerChannel(), calls = [];
  if (simple) {
    f.lease = f.channel.bind({...f.frame}, f.lease.alias, () => true,
      {restoresAuthoredPageIds: true, flushSimpleInput: true});
  }
  assert.ok(f.channel.beginReady(f.lease));
  assert.ok(f.channel.completeReady(f.lease));
  const controller = Object.assign(Object.create(NativeController.prototype), {
    nativePlayer: {channel: f.channel}, nativeHttp: {isCurrent: true},
    booklet: {config: {restore_current_page_on_return: 'ON'}},
    closeAllBuffers: async () => { calls.push('flush'); return {targets: {next: 2, previous: 1}}; },
    router: {navigate: async ([target]) => { calls.push(target.split('/').at(-1)); return true; }}
  });
  const page = target => f.channel.send({type: 'vopPageNavigationCommand', sessionId: f.lease.alias, target});
  const report = (currentPage, sessionId = f.lease.nonce) => f.channel.receive(f.event({
    type: 'vopStateChangedNotification', sessionId, playerState: {currentPage}
  }));
  const move = (target = '#next', force = false) => controller.setUnitNavigationRequest(target, force);
  return {...f, page, report, move, calls};
}

function inputReply(f, request, changes = {}, envelope = {}) {
  assert.equal(request.type, 'tcSimpleFlushInput');
  assert.equal(request.sessionId, f.lease.nonce);
  assert.equal(typeof request.requestId, 'string');
  const reply = {...request, type: 'tcSimpleInputFlushed', ...changes};
  assert.equal(f.channel.receive(f.event(reply, envelope)), undefined);
}

test('a browser reload shares the active Simple input request without cancelling a unit switch', async t => {
  const f = pageBeforeUnit(t, true);
  const move = f.move();
  const request = f.sent.at(-1).data;
  assert.notEqual(request.queuedOnly, true);
  const sent = f.sent.length;
  const reload = f.channel.prepareReload();
  assert.equal(f.sent.length, sent);
  inputReply(f, request);
  assert.equal(await reload, true);
  assert.equal(await move, true);
  assert.deepEqual(f.calls, ['flush', '2']);
  const next = f.channel.prepareReload();
  assert.equal(f.sent.length, sent + 1);
  assert.equal(f.sent.at(-1).data.queuedOnly, true);
  f.channel.clear();
  assert.equal(await next, false);
  assert.equal(f.channel.prepareReload(), undefined);
  const other = playerChannel();
  other.channel.beginReady(other.lease);
  other.channel.completeReady(other.lease);
  assert.equal(other.channel.prepareReload(), undefined);
  assert.deepEqual(other.sent, []);
});

test('a Simple unit switch waits for the final input even if the click precedes its message', async t => {
  const f = pageBeforeUnit(t, true);
  const next = f.move();
  const request = f.sent.at(-1).data;
  for (const envelope of [{source: {}}, {origin: 'https://other.invalid'}]) inputReply(f, request, {}, envelope);
  for (const changes of [{sessionId: 'old'}, {requestId: 'stale'}]) inputReply(f, request, changes);
  const response = f.channel.receive(f.event({type: 'vopStateChangedNotification', sessionId: f.lease.nonce,
    unitState: {dataParts: {answers: 'second edit'}}}));
  assert.equal(response.message.unitState.dataParts.answers, 'second edit');
  await Promise.resolve();
  assert.deepEqual(f.calls, []);
  inputReply(f, request);
  assert.equal(await next, true);
  assert.deepEqual(f.calls, ['flush', '2']);
  const previous = f.move('#previous');
  inputReply(f, request);
  await Promise.resolve();
  assert.deepEqual(f.calls, ['flush', '2']);
  inputReply(f, f.sent.at(-1).data);
  assert.equal(await previous, true);
  assert.deepEqual(f.calls, ['flush', '2', 'flush', '1']);
});

test('a Simple unit switch needs both the page report and the final input from the same frame', async t => {
  const f = pageBeforeUnit(t, true);
  f.page('2');
  const first = f.move();
  inputReply(f, f.sent.at(-1).data);
  await Promise.resolve();
  assert.deepEqual(f.calls, []);
  f.report('2');
  assert.equal(await first, true);
  const stale = f.move();
  const current = f.move('#previous');
  inputReply(f, f.sent.at(-1).data);
  assert.deepEqual(await Promise.all([stale, current]), [false, true]);
  const retired = f.move();
  f.channel.clear();
  assert.equal(await retired, false);
  assert.deepEqual(f.calls, ['flush', '2', 'flush', '1']);
});

test('a forced move supersedes an input request and a silent frame cannot trap the participant', async t => {
  const f = pageBeforeUnit(t, true);
  const next = f.move();
  assert.equal(await f.move('#previous', true), true);
  assert.equal(f.sent.length, 1);
  inputReply(f, f.sent[0].data);
  assert.equal(await next, false);
  const silent = f.move();
  t.mock.timers.tick(1_249);
  await Promise.resolve();
  assert.deepEqual(f.calls, ['flush', '1']);
  t.mock.timers.tick(1);
  assert.equal(await silent, true);
  assert.deepEqual(f.calls, ['flush', '1', 'flush', '2']);
});

test('a quick unit switch flushes after the current player reports its requested page', async t => {
  const f = pageBeforeUnit(t);
  f.page('2');
  const next = f.move();
  f.report('1');
  f.report('2', 'other');
  await Promise.resolve();
  assert.deepEqual(f.calls, []);
  f.report('2');
  assert.equal(await next, true);
  assert.deepEqual(f.calls, ['flush', '2']);
  assert.equal(await f.move('#previous'), true);
  assert.deepEqual(f.calls, ['flush', '2', 'flush', '1']);
});

test('a silent player cannot indefinitely hold unit navigation or supply an assumed page', async t => {
  const f = pageBeforeUnit(t);
  f.page('next-section');
  const next = f.move();
  t.mock.timers.tick(1_249);
  await Promise.resolve();
  assert.deepEqual(f.calls, []);
  t.mock.timers.tick(1);
  assert.equal(await next, true);
  assert.deepEqual(f.calls, ['flush', '2']);
  assert.equal(f.sent.length, 1);
});

test('a newer page, unit request or forced move supersedes an unconfirmed unit switch', async t => {
  const f = pageBeforeUnit(t);
  f.page('2');
  const supersededPage = f.move();
  f.page('3');
  assert.equal(await supersededPage, false);
  const first = f.move(), second = f.move('#previous');
  f.report('3');
  assert.deepEqual(await Promise.all([first, second]), [false, true]);
  assert.deepEqual(f.calls, ['flush', '1']);
  f.page('4');
  const pending = f.move();
  assert.equal(await f.move('#previous', true), true);
  f.report('4');
  assert.equal(await pending, false);
  assert.deepEqual(f.calls, ['flush', '1', 'flush', '1']);
});

test('retiring a frame during a page change cancels its pending move even if the alias is reused', async t => {
  const f = pageBeforeUnit(t);
  f.page('2');
  const pending = f.move();
  f.channel.bind({...f.frame}, f.lease.alias, () => true);
  assert.equal(await pending, false);
  assert.deepEqual(f.calls, []);
});

test('only an unforced IQB 19.2 player end enters the regular guarded return to the starter',async()=>{
 const oldDocument=globalThis.document;
 try{
  for(const [content,force,ask]of [[undefined,false,false],['19.0',false,false],['19.2',false,true],['19.2',true,false]]){
   globalThis.document={head:{querySelector:selector=>selector==='meta[name="testcenter-original-ui-version"]'&&content?{content}:null}};
   const calls=[];
   const controller=Object.assign(Object.create(NativeController.prototype),{
    booklet:{config:{lock_test_on_termination:'ON'}},nativePlayer:{channel:{prepareUnitMove: () => undefined}},
    router:{navigate(...args){calls.push(['navigate',...args]);return Promise.resolve(false);}},
    terminateTest(...args){calls.push(['terminate',...args]);return Promise.resolve(true);}
   });
   assert.equal(await controller.setUnitNavigationRequest('#end',force),!ask);
   assert.deepEqual(calls,ask?[['navigate',['/r/starter']]]:[['terminate',force?'BOOKLETLOCKEDforced':'BOOKLETLOCKEDbyTESTEE',force,true]]);
  }
 }finally{if(oldDocument===undefined)delete globalThis.document;else globalThis.document=oldDocument;}
});
test('IQB 19.2 uses authored end and leave labels for both exit dialogs without changing the decision',async()=>{
 const previous=globalThis.document;
 try{
  for(const version of ['19.0','19.2']){
   globalThis.document={head:{querySelector:()=>({content:version})}};
   const labels={booklet_warningEndTestTitle:'Befragung beenden?',booklet_stayButtonLabel:'Weiterarbeiten',
    booklet_warningLeaveCancelButtonLabel:'Abschnitt verlassen'};
   const dialogs=[];
   const controller=Object.assign(Object.create(NativeController.prototype),{
    state$:new rx.BehaviorSubject('RUNNING'),testMode:{saveResponses:true},booklet:{config:{}},
    cts:{getCustomText:key=>labels[key]},
    messageService:{showConfirmDialog(dialog){dialogs.push(dialog);return rx.of(!!dialog.confirmText);}}
   });
   assert.equal(await controller.confirmEndTestIfNeeded(),false);
   const leave={kind:'confirm',title:'Abschnitt wechseln?',content:'Dieser Abschnitt wird gesperrt.'};
   for(const endsTest of [true,false]){
    assert.equal(await rx.firstValueFrom(controller.resolveLeaveCheckResult(leave,endsTest)),false);
   }
   const authored=version==='19.2';
   const title=authored?labels.booklet_warningEndTestTitle:'Sicher, dass du den Test beenden möchtest?';
   const buttons={confirmText:authored?'Weiterarbeiten':'Hier bleiben',cancelText:authored?'Abschnitt verlassen':'Trotzdem weiter'};
   assert.deepEqual(dialogs,[{title,content:''},{title,content:leave.content,...buttons},
    {title:leave.title,content:leave.content,...buttons}]);
  }
 }finally{if(previous===undefined)delete globalThis.document;else globalThis.document=previous;}
});
test('only re-enterable silent IQB 19.2 tests skip the final exit prompt and still flush first',async()=>{
 const oldDocument=globalThis.document;
 try{
  for(const [profile,silent,lock,force,ask]of [
   [undefined,'TRUE','OFF',true,true],['19.0','TRUE','OFF',true,true],
   ['19.2','FALSE','OFF',true,true],['19.2','TRUE','ON',true,true],
   ['19.2','TRUE',undefined,true,true],['19.2','TRUE','OFF',false,true],
   ['19.2','TRUE','OFF',true,false]
  ]){
   globalThis.document={head:{querySelector:name=>name==='meta[name="testcenter-original-ui-version"]'&&profile?{content:profile}:null}};
   const calls=[];
   const controller=Object.assign(Object.create(NativeController.prototype),{
    state$:new rx.BehaviorSubject('RUNNING'),
    testMode:{saveResponses:true,forceTimeRestrictions:force,forceNaviRestrictions:false},
    booklet:{config:{silent_mode:silent,lock_test_on_termination:lock}},
    router:{getCurrentNavigation:()=>null},
    messageService:{showConfirmDialog(){calls.push('ask');return rx.of(false);}},
    async closeAllBuffers(){calls.push('flush');},
    async terminateTest(reason,force,locked){calls.push([reason,force,locked]);},
    cts:{getCustomText:key=>key,restoreDefault(){calls.push('restore');}}
   });
   assert.equal(await controller.confirmEndTestIfNeeded(),!ask,JSON.stringify([profile,silent,lock,force]));
   assert.deepEqual(calls,ask?['ask']:['flush',['BOOKLETLOCKEDbyTESTEE',true,false],'restore']);
   if(!ask){
    calls.length=0;
    controller.testMode={saveResponses:true,forceTimeRestrictions:false,forceNaviRestrictions:true};
    controller.closeAllBuffers=async()=>{calls.push('flush');throw Error('save failed');};
    await assert.rejects(controller.confirmEndTestIfNeeded(),/save failed/);
    assert.deepEqual(calls,['flush']);
   }
  }
 }finally{if(oldDocument===undefined)delete globalThis.document;else globalThis.document=oldDocument;}
});
test('a paused native Test follows its profile for exit confirmation, cancellation and lock', async () => {
  const oldDocument = globalThis.document;
  try {
    for (const profile of ['19.0', '19.2']) for (const silent of [false, true]) for (const locked of [false, true]) {
      globalThis.document = {head: {querySelector: () => ({content: profile})}};
      const actions = [];
      let accepted = false;
      const controller = Object.assign(Object.create(NativeController.prototype), {
        state$: new rx.BehaviorSubject('PAUSED'),
        testMode: {saveResponses: true, forceTimeRestrictions: true},
        booklet: {config: {silent_mode: silent ? 'TRUE' : 'FALSE', lock_test_on_termination: locked ? 'ON' : 'OFF'}},
        router: {parseUrl: () => ({root: {children: {}}}), getCurrentNavigation: () => null},
        messageService: {showConfirmDialog() { actions.push('ask'); return rx.of(accepted); }},
        async closeAllBuffers() { actions.push('flush'); },
        async terminateTest(reason, force, lock) { actions.push([reason, force, lock]); },
        cts: {getCustomText: key => key, restoreDefault() { actions.push('restore'); }}
      });
      const end = profile === '19.2' || silent;
      const ask = profile === '19.2' ? !silent || locked : silent;
      assert.equal(controller.willAlsoEndTest('/native-start'), end);
      if (ask) {
        assert.equal(await controller.confirmEndTestIfNeeded(), false);
        assert.deepEqual(actions, ['ask']);
        assert.equal(controller.state$.value, 'PAUSED');
        actions.length = 0;
      }
      accepted = true;
      assert.equal(await controller.confirmEndTestIfNeeded(), true);
      assert.deepEqual(actions, end ? [
        ...(ask ? ['ask'] : []), 'flush', ['BOOKLETLOCKEDbyTESTEE', true, locked], 'restore'
      ] : []);
    }
  } finally {
    if (oldDocument === undefined) delete globalThis.document; else globalThis.document = oldDocument;
  }
});
test('only the 19.0 toolbar ignores booklet widgets on initial load and unit changes',()=>{
 const field=memberFrom('test-controller/services/toolbar-widget.service.ts','ToolbarWidgetService')('widgets');
 const code=ts.transpileModule('return '+field.initializer.getText()+';',{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText;
 const widgets=new Function('combineLatest','map','originalUiVersion','getWidgetTitle','getWidgetIcon',code);
 const oldDocument=globalThis.document;
 try{
  for(const content of [undefined,'19.2','19.0']){
   globalThis.document={head:{querySelector:selector=>selector==='meta[name="testcenter-original-ui-version"]'&&content?{content}:null}};
   const tcs={state$:new rx.BehaviorSubject('LOADING'),currentUnitSequenceId$:new rx.BehaviorSubject(1),
    currentUnit:{widgets:[{model:'CALCULATOR'}]}};
   const seen=[],delivery={findWidget:model=>model==='CALCULATOR'?{title:'Rechner'}:undefined};
   const sub=widgets.call({tcs,delivery},rx.combineLatest,ops.map,load('original-participant-bookmark.ts').originalUiVersion,
    (model,label)=>label??model,model=>model).subscribe(items=>seen.push(items.map(item=>item.title)));
   tcs.state$.next('RUNNING');
   tcs.currentUnit={widgets:[]};tcs.currentUnitSequenceId$.next(2);
   tcs.currentUnit={widgets:[{model:'PERIODIC_TABLE'}]};tcs.currentUnitSequenceId$.next(3);
   tcs.state$.next('PAUSED');sub.unsubscribe();
   assert.deepEqual(seen,content==='19.0'?[[],[],[],[],[]]:[[],['Rechner'],[],['PERIODIC_TABLE'],[]],String(content));
  }
 }finally{if(oldDocument===undefined)delete globalThis.document;else globalThis.document=oldDocument;}
});

test('the IQB 19.2 unit menu delegates to the same guarded end request and keeps custom text during cancellation',async()=>{
 const method=memberFrom('test-controller/components/unit-menu/unit-menu.component.ts','UnitMenuComponent')('terminateTest');
 const code=ts.transpileModule('class Menu { '+method.getText()+' }',{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText;
 const UnitMenuComponent=new Function('originalUiVersion','UnitNavigationTarget',code+'\nreturn Menu;')(
  load('original-participant-bookmark.ts').originalUiVersion,load('test-controller/interfaces/test-controller.interfaces.ts').UnitNavigationTarget
 );
 const oldDocument=globalThis.document;
 try{
  for(const content of [undefined,'19.0','19.2']){
   globalThis.document={head:{querySelector:selector=>selector==='meta[name="testcenter-original-ui-version"]'&&content?{content}:null}};
   const calls=[];
   const menu=Object.assign(Object.create(UnitMenuComponent.prototype),{
    tcs:{booklet:{config:{lock_test_on_termination:'ON'}},setUnitNavigationRequest(target){calls.push(target);return Promise.resolve(false);},
     terminateTest(...args){calls.push(args);return Promise.resolve(true);}},
    cts:{restoreDefault(value){calls.push(value);}}
   });
   menu.terminateTest();
   assert.deepEqual(calls,content==='19.2'?['#end']:[['BOOKLETLOCKEDbyTESTEE',false,true],false]);
  }
 }finally{if(oldDocument===undefined)delete globalThis.document;else globalThis.document=oldDocument;}
});
test('native shared parameters persist a changed value and leave unchanged values alone', () => {
  const writes = [];
  let configChanges = 0;
  const controller = Object.assign(Object.create(NativeController.prototype), {
    sharedParameters: [{key: 'avatar', value: 'blue'}, {key: 'tool', value: 'calculator'}],
    addToTestStateBuffer(key, value) { writes.push([key, JSON.parse(value)]); },
    configChanged$: {next() { configChanges++; }}
  });

  controller.addSharedParameters([{key: 'tool', value: 'calculator'}]);
  assert.deepEqual(writes, []);
  assert.equal(configChanges, 0);

  controller.addSharedParameters([{key: 'tool', value: 'dictionary'}]);
  const expected = [{key: 'avatar', value: 'blue'}, {key: 'tool', value: 'dictionary'}];
  assert.deepEqual(controller.sharedParameters, expected);
  assert.deepEqual(writes, [['SHARED_PARAMETERS', expected]]);
  assert.equal(configChanges, 1);
});
test('IQB 19.2 lets a Verona Player clear a shared value without clearing other keys', () => {
  const oldDocument = globalThis.document;
  try {
    for (const profile of ['19.0', '19.2', undefined]) {
      globalThis.document = {head: {querySelector: () => ({content: profile})}};
      const events = [];
      const controller = Object.assign(Object.create(NativeController.prototype), {
        sharedParameters: [{key:'avatar',value:'blue'}, {key:'selection',value:'Wörterbuch'}],
        addToTestStateBuffer(key, value) { events.push([key, JSON.parse(value)]); },
        configChanged$: {next() { events.push('config'); }}
      });
      controller.addSharedParameters([{key: 'selection'}, {key: '', value: 'ignored'}, {key: 'selection', value: 123}]);
      assert.deepEqual(events, []);
      controller.addSharedParameters([{key: 'selection', value: ''}]);
      controller.addSharedParameters([{key: 'selection', value: ''}]);
      const expected = [{key:'avatar',value:'blue'}, {key:'selection',value:profile === '19.0' ? 'Wörterbuch' : ''}];
      assert.deepEqual(controller.sharedParameters, expected);
      assert.deepEqual(events, profile === '19.0' ? [] : [['SHARED_PARAMETERS', expected], 'config']);
    }
  } finally {
    if (oldDocument === undefined) delete globalThis.document; else globalThis.document = oldDocument;
  }
});
function nativeBuffers(){
 bindings.set(tokens.NATIVE_RUN_TEST_ID,'9223372036854775807');
 const f=overlays(),requests={unitData:new rx.Subject(),unitState:new rx.Subject(),testState:new rx.Subject()},calls=[];
 bindings.get(NativeHttpClient).unitRecoveryPending$=rx.EMPTY;bindings.get(NativeHttpClient).unitStorageUnsecured$=rx.of(false);
 const capturedTestStates=[];bindings.get(NativeHttpClient).captureTestState=state=>capturedTestStates.push(structuredClone(state));
 const backend={updateDataParts:(...args)=>{calls.push(['unitData',...args]);return requests.unitData;},patchUnitState:(...args)=>{calls.push(['unitState',...args]);return requests.unitState;},patchTestState:(...args)=>{calls.push(['testState',...args]);return requests.testState;}};
 const controller=new NativeController({},backend,{}, {},{}, {},{});controller.testId='9223372036854775807';controller.testMode={saveResponses:true};controller.units={1:{id:'original-unit',alias:'UNIT_A'}};controller.unitAliasMap={UNIT_A:1};controller.updateVariables=()=>false;
 const finish=()=>{controller.ngOnDestroy();f.owner.abort();f.dialog.ngOnDestroy();f.snack.ngOnDestroy();};
 return{...f,controller,requests,calls,capturedTestStates,finish,enqueue(){controller.unitDataPartsBuffer$.next({unitAlias:'UNIT_A',dataParts:{answer:'raw Ω'},unitStateDataType:'native'});controller.unitStateBuffer$.next({testId:controller.testId,unitAlias:'UNIT_A',state:[{key:'PRESENTATION',content:'complete',timeStamp:11}]});controller.addToTestStateBuffer('FOCUS','HAS');}};
}
test('a failed branch checkpoint still sends the original answer and waits for its receipt', async () => {
  const {controller, calls, requests, finish} = nativeBuffers();
  const checkpoint = new Error('test state quota');
  const previous = rx.config.onUnhandledError;
  const errors = [];
  rx.config.onUnhandledError = error => errors.push(error);
  const events = [];
  const subscription = controller.bufferFlushEventsOnClose$.subscribe(event => {
    if (event.type === 'unitData') events.push([event.id, event.event]);
  });
  try {
    controller.updateVariables = () => true;
    controller.evaluateConditions = () => { throw checkpoint; };
    const dataParts = {answer: '[{"id":"points","status":"VALUE_CHANGED","value":8}]'};
    controller.unitDataPartsBuffer$.next({
      testId: controller.testId, unitAlias: 'UNIT_A', dataParts, unitStateDataType: 'iqb-standard@1.0'
    });
    controller.bufferClosed$.next('answer');
    await new Promise(done => setTimeout(done, 10));
    assert.deepEqual(errors, [checkpoint], 'the checkpoint error must still reach the run');
    assert.deepEqual(calls, [['unitData', controller.testId, 'UNIT_A', 'original-unit', dataParts, 'iqb-standard@1.0']]);
    assert.deepEqual(events, [['answer', 'closed']]);
    requests.unitData.next(null);
    requests.unitData.complete();
    assert.deepEqual(events, [['answer', 'closed'], ['answer', 'saved']]);
  } finally {
    rx.config.onUnhandledError = previous;
    subscription.unsubscribe();
    finish();
  }
});
for(const status of ['RUNNING','PAUSED'])for(const outcome of ['saved','failed','retired']){
 test(`19.2 stops accepting commands but retains the connection until the ${status} terminal save is ${outcome}`,async()=>{
  const previous=globalThis.document,scope=new AbortController(),events=[];
  globalThis.document={head:{querySelector:()=>({content:'19.2'})}};
  let release;
  const receipt=new Promise(done=>{release=done;});
  const controller=Object.assign(Object.create(NativeController.prototype),{
   testId:'1',state$:new rx.BehaviorSubject('INIT'),testMode:{saveResponses:true,receiveRemoteCommands:true},
   canDeactivateUnit:()=>rx.of(true),
   async closeAllBuffers(reason,stage){
    events.push(stage);await receipt;
    if(outcome!=='saved')throw Error('no receipt');
   },
   bs:{lockTest(){events.push('lock');return rx.of(true);}},
   router:{navigate(){events.push('starter');return true;}}
  });
  const client={accessSignal:scope.signal,get isCurrent(){return !scope.signal.aborted;},
   patch(){events.push('ack');return rx.of(null);}};
  for(const [key,value]of [[NativeHttpClient,client],[Tcs,controller],[tokens.NATIVE_RUN_TEST_ID,'1'],
   [tokens.NATIVE_PRODUCTION,true],[tokens.NATIVE_BACKEND_URL,'/'],[tokens.NATIVE_BROADCASTER_URL,'']])bindings.set(key,value);
  const service=new CommandService(),packets=new rx.Subject();
  service.observeEndpointAndChannel=()=>packets;
  service.cutConnection=()=>events.push('disconnect');
  try{
   controller.state$.next(status);
   const end=controller.terminateTest('BOOKLETLOCKEDbyTESTEE',true,true);
   await settle();
   packets.next([{id:'1',keyword:'pause',arguments:[],timestamp:1}]);
   assert.deepEqual(events,['saved']);
   assert.equal(controller.state$.value,status==='RUNNING'?'TERMINATED':'TERMINATED_PAUSED');
   if(outcome==='retired'){scope.abort();assert.ok(events.includes('disconnect'));}
   release();
   if(outcome==='saved'){
    assert.equal(await end,true);
    assert.deepEqual(events,['saved','disconnect','lock','starter']);
   }else{
    await assert.rejects(end,/no receipt/);
    assert.ok(events.includes('disconnect'));
    assert.ok(!events.some(step=>['lock','starter','ack'].includes(step)));
   }
  }finally{
   service.ngOnDestroy();
   if(previous===undefined)delete globalThis.document;else globalThis.document=previous;
  }
 });
}
test('a failed pre-buffer capture leaves the actual controller cache and Subject unchanged',()=>{
 const f=nativeBuffers();try{const before=structuredClone(f.controller.testState),events=[];f.controller.testStateBuffer$.subscribe(event=>events.push(event));
  bindings.get(NativeHttpClient).captureTestState=()=>{throw Error('owned persistence failure');};
  assert.throws(()=>f.controller.addToTestStateBuffer('CURRENT_UNIT_ID','2'),/owned persistence failure/);assert.deepEqual(f.controller.testState,before);assert.deepEqual(events,[]);
 }finally{f.finish();}
});
test('native internal navigation preserves only the immutable owned run, including unsafe integer IDs',async()=>{
 const {DefaultUrlSerializer}=await import(pathToFileURL(require.resolve('@angular/router')).href);
 navigationTypes.PRIMARY_OUTLET='primary';
 const f=nativeBuffers();try{
  const parser=new DefaultUrlSerializer();f.controller.router={parseUrl:url=>parser.parse(url)};f.controller.state$.next('RUNNING');
  for(const path of ['/native-test/9223372036854775807/u/2','/native-test/9223372036854775807/status','/native-test/9223372036854775807/u/1?mode=test'])assert.equal(f.controller.willAlsoEndTest(path),false,path);
  f.controller.testId='9223372036854775806';
  for(const path of ['/native-start','/native-test/9223372036854775806/u/1','/native-test/9223372036854775808/u/1','/t/9223372036854775807/u/1'])assert.equal(f.controller.willAlsoEndTest(path),true,path);
 }finally{f.finish();}
});
test('native resume after a paused reload returns to the stored Unit before a player is mounted',async()=>{
 const f=nativeBuffers();
 try{
  const {controller}=f, paths=[];
  const setup=()=>{
   controller.booklet={config:{}};
   controller.units={
    1:{sequenceId:1,parent:{locked:null}},
    2:{sequenceId:2,parent:{locked:null}}
   };
  };
  setup();
  controller.closeAllBuffers=async()=>controller.navigation$.getValue();
  controller.router={navigate:async([path],options)=>{paths.push([path,options.state.force]);return true;}};
  await controller.restorePausedTest(2);
  assert.equal(controller.state$.getValue(),'PAUSED');
  assert.equal(controller.currentUnitSequenceId,-Infinity);
  assert.equal(await controller.resume(),true);
  assert.deepEqual(paths,[['/native-test/9223372036854775807/status',false],['/native-test/9223372036854775807/u/2',true]]);
  controller.reset();
  setup();
  await controller.restorePausedTest(99);
  assert.equal(await controller.resume(),true);
  assert.deepEqual(paths.at(-1),['/native-test/9223372036854775807/u/1',true]);
  await controller.restorePausedTest(99);
  controller.units={};
  assert.equal(await controller.resume(),false);
  assert.equal(controller.state$.getValue(),'PAUSED');
 }finally{f.finish();}
});
test('starter notices belong to one navigation and participant and expire with the original toast', () => {
  const {rememberStarterNotice, takeStarterNotices} = load('native-starter-notices.ts');
  const first = new AbortController(), other = new AbortController();
  rememberStarterNotice(first.signal, 5, 'first', 100);
  rememberStarterNotice(first.signal, 5, 'second', 200);
  assert.deepEqual(takeStarterNotices(other.signal, 5, 400), []);
  assert.deepEqual(takeStarterNotices(first.signal, 5, 400), [
    {text: 'first', remaining: 4700}, {text: 'second', remaining: 4800}
  ]);
  assert.deepEqual(takeStarterNotices(first.signal, 5, 400), []);
  rememberStarterNotice(first.signal, 6, 'cancelled', 500);
  assert.deepEqual(takeStarterNotices(first.signal, 7, 510), []);
  rememberStarterNotice(first.signal, 8, 'expired', 1000);
  assert.deepEqual(takeStarterNotices(first.signal, 8, 6000), []);
  rememberStarterNotice(first.signal, 9, 'retired', 1000);
  first.abort();
  assert.deepEqual(takeStarterNotices(first.signal, 9, 1001), []);
});
test('the demo timed-block preview survives run disposal on return to the same starter', async () => {
  const {DefaultUrlSerializer} = await import(pathToFileURL(require.resolve('@angular/router')).href);
  const {takeStarterNotices} = load('native-starter-notices.ts');
  navigationTypes.PRIMARY_OUTLET = 'primary';
  const f = nativeBuffers(), participant = new AbortController();
  try {
    const parser = new DefaultUrlSerializer(), notices = [];
    f.controller.router = {parseUrl: url => parser.parse(url), getCurrentNavigation: () => ({id: 44})};
    f.controller.nativeHttp.ownerScope = participant.signal;
    f.controller.ms = {showSnackbar: text => notices.push(text)};
    f.controller.testMode = {saveResponses: false, forceTimeRestrictions: false};
    const timed = {id: 'timed', timerId: 'timed', locked: null, restrictions: {timeMax: {minutes: 1}}};
    f.controller.testlets = {timed};
    f.controller.units = {1: {sequenceId: 1, parent: timed, state: {}}};
    f.controller.currentUnitSequenceId = 1;
    f.controller.currentTimerId = 'timed';
    f.controller.prepareTimedBlockExit = action => async () => action === 'interrupt';
    f.controller.state$.next('RUNNING');
    assert.equal(await rx.firstValueFrom(f.controller.getUnitDeactivationCheck('/native-start')), true);
    assert.equal(await rx.firstValueFrom(f.controller.getUnitDeactivationCheck('/native-start')), true);
    assert.equal(notices.length, 1);
    assert.match(notices[0], /zeitbegrenzten Blocks/);
    f.owner.abort();
    assert.deepEqual(takeStarterNotices(participant.signal, 44).map(value => value.text), notices);
  } finally { f.finish(); }
});
test('native TimeMax permits movement inside its block and refuses to leave through another run',async()=>{
 const {DefaultUrlSerializer}=await import(pathToFileURL(require.resolve('@angular/router')).href);
 navigationTypes.PRIMARY_OUTLET='primary';
 const f=nativeBuffers();
 try{
  const parser=new DefaultUrlSerializer(),notices=[];
  f.controller.router={parseUrl:url=>parser.parse(url)};
  f.controller.ms={showSnackbar:text=>notices.push(text)};
  f.controller.testMode={saveResponses:true,forceTimeRestrictions:true};
  const timed={id:'timed',timerId:'timed',locked:null,restrictions:{timeMax:{minutes:2,leave:'forbidden'}}};
  const untimed={id:'untimed',timerId:null,locked:null,restrictions:{}};
  f.controller.testlets={timed};
  f.controller.units={
   1:{sequenceId:1,parent:timed,state:{}},
   2:{sequenceId:2,parent:timed,state:{}},
   3:{sequenceId:3,parent:untimed,state:{}}
  };
  f.controller.currentUnitSequenceId=1;
  f.controller.currentTimerId='timed';
  f.controller.state$.next('RUNNING');
  const canLeave=url=>rx.firstValueFrom(f.controller.canDeactivateUnit(url,false));
  assert.equal(await canLeave('/native-test/9223372036854775807/u/2?reload=42'),true);
  assert.equal(f.controller.currentTimerId,'timed');
  assert.deepEqual(notices,[]);
  assert.equal(await canLeave('/native-test/9223372036854775807/u/3'),false);
  assert.equal(await canLeave('/native-test/9223372036854775806/u/2'),false);
  assert.equal(await canLeave('/t/9223372036854775807/u/2'),false);
  assert.equal(notices.length,3);
 }finally{f.finish();}
});
test('leaving waits for already closed response batches even when the final flush is empty',async t=>{
 t.mock.timers.enable({apis:['setTimeout','setInterval']});
 const f=nativeBuffers();
 try{
  f.enqueue();
  const drained=f.controller.closeAllBuffers('confirmed leave');
  t.mock.timers.tick(1);
  assert.equal(await drained,f.controller.navigation$.getValue());
  assert.equal(f.calls.length,3);
  let left=false;
  const finish=f.controller.closeAllBuffers('terminate','saved').then(()=>{left=true;});
  t.mock.timers.tick(1);
  f.requests.testState.next(null);f.requests.testState.complete();
  f.requests.unitState.next(null);f.requests.unitState.complete();
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(left,false,'a second, empty close must not retire an outstanding answer');
  f.requests.unitData.next(null);f.requests.unitData.complete();
  await finish;
  assert.equal(left,true);
  assert.equal(f.calls.length,3);
 }finally{f.finish();}
});

test('overlapping periodic answer batches retain distinct receipts and later writes cannot starve the barrier',async t=>{
 t.mock.timers.enable({apis:['setTimeout','setInterval']});
 const f=nativeBuffers();
 try{
  const sent=[];
  f.controller.booklet={config:{unit_responses_buffer_time:100}};
  f.controller.bs.updateDataParts=()=>{const r=new rx.Subject();sent.push(r);return r;};
  f.controller.setupUnitDataPartsBuffer();
  const save=answer=>f.controller.unitDataPartsBuffer$.next({unitAlias:'UNIT_A',dataParts:{answer},unitStateDataType:'native'});
  save('one');t.mock.timers.tick(100);
  save('two');t.mock.timers.tick(100);
  assert.equal(sent.length,2);
  const finish=f.controller.closeAllBuffers('close while saving','saved');
  let done=false;void finish.then(()=>{done=true;});
  t.mock.timers.tick(1);
  save('three');t.mock.timers.tick(100);
  assert.equal(sent.length,3);
  sent[1].next(null);sent[1].complete();
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(done,false);
  sent[0].next(null);sent[0].complete();
  await finish;
  assert.equal(done,true);
  assert.equal(sent[2].observed,true);
  sent[2].next(null);sent[2].complete();
 }finally{f.finish();}
});

for(const action of ['retire','timeout'])test(`prior writes remain protected on ${action} during a final saved close`,async t=>{
 t.mock.timers.enable({apis:['setTimeout','setInterval']});
 const f=nativeBuffers();
 try{
  f.enqueue();
  const drained=f.controller.closeAllBuffers('navigate');
  t.mock.timers.tick(1);
  await drained;
  const closing=f.controller.closeAllBuffers('terminate','saved');
  const rejected=assert.rejects(closing);
  t.mock.timers.tick(1);
  if(action==='retire')f.owner.abort();
  else t.mock.timers.tick(20000);
  await rejected;
  if(action==='retire')assert.ok(Object.values(f.requests).every(r=>!r.observed));
  else{
   for(const r of Object.values(f.requests)){r.next(null);r.complete();}
   const retry=f.controller.closeAllBuffers('retry after delayed receipts','saved');
   t.mock.timers.tick(1);
   assert.equal(await retry,f.controller.navigation$.getValue());
  }
 }finally{f.finish();}
});

test('native Source empty saved-buffer close requires all three distinct buffer kinds',async t=>{
 t.mock.timers.enable({apis:['setTimeout','setInterval']});const f=nativeBuffers();try{const nav=f.controller.navigation$.getValue(),p=f.controller.closeAllBuffers('empty','saved');t.mock.timers.tick(1);assert.equal(await p,nav);}finally{f.finish();}
});
test('duplicate saved events from one buffer cannot qualify the native close barrier',async t=>{
 t.mock.timers.enable({apis:['setTimeout','setInterval']});const f=nativeBuffers();try{
 for(const name of['unitDataPartsBuffer','unitStateBuffer','testStateBuffer'])f.controller.destroySubscription(name);
 let id,done=false;const sub=f.controller.bufferClosed$.subscribe(value=>{id=value;for(let i=0;i<3;i++)f.controller.bufferFlushEventsOnClose$.next({type:'unitData',event:'saved',id});});
 const p=f.controller.closeAllBuffers('duplicate','saved');p.then(()=>done=true);t.mock.timers.tick(1);await Promise.resolve();assert.equal(done,false);
 f.controller.bufferFlushEventsOnClose$.next({type:'unitState',event:'saved',id});await Promise.resolve();assert.equal(done,false);
 f.controller.bufferFlushEventsOnClose$.next({type:'testState',event:'saved',id});await p;sub.unsubscribe();
 }finally{f.finish();}
});
test('retiring a partly saved native run cancels owned saves and cannot fabricate a saved receipt',async t=>{
 t.mock.timers.enable({apis:['setTimeout','setInterval']});const f=nativeBuffers();try{f.enqueue();const events=[];const sub=f.controller.bufferFlushEventsOnClose$.subscribe(event=>events.push(event));const p=f.controller.closeAllBuffers('pending','saved');t.mock.timers.tick(1);assert.equal(f.calls.length,3);assert.ok(Object.values(f.requests).every(subject=>subject.observed));
 f.requests.unitData.next(null);f.requests.unitData.complete();assert.equal(events.filter(e=>e.event==='saved').length,1);
 const rejected=assert.rejects(p);f.owner.abort();await rejected;assert.ok(Object.values(f.requests).every(subject=>!subject.observed));
 f.requests.unitState.next(null);f.requests.unitState.complete();f.requests.testState.next(null);f.requests.testState.complete();t.mock.timers.tick(100000);assert.equal(events.filter(e=>e.event==='saved').length,1);assert.equal(f.calls.length,3);await assert.rejects(f.controller.closeAllBuffers('late','saved'),{name:'AbortError'});sub.unsubscribe();
 }finally{f.finish();}
});
test('an unacknowledged native saved-buffer wait retains its finite20s deadline',async t=>{
 t.mock.timers.enable({apis:['setTimeout','setInterval']});const f=nativeBuffers();try{f.enqueue();const p=f.controller.closeAllBuffers('deadline','saved'),rejected=assert.rejects(p,{name:'TimeoutError'});t.mock.timers.tick(1);t.mock.timers.tick(20000);await rejected;}finally{f.finish();}
});

test('queued native buffers wait for all three owned null receipts and retain the opaque run ID',async t=>{
 t.mock.timers.enable({apis:['setTimeout','setInterval']});const f=nativeBuffers();try{f.enqueue();let done=false;const p=f.controller.closeAllBuffers('all-receipts','saved');p.then(()=>done=true);t.mock.timers.tick(1);assert.equal(f.calls.length,3);assert.equal(f.calls[0][1],'9223372036854775807');assert.equal(f.calls[1][1].testId,'9223372036854775807');assert.equal(f.calls[2][1].testId,'9223372036854775807');
 f.requests.unitData.next(null);f.requests.unitData.complete();f.requests.unitState.next(null);f.requests.unitState.complete();await Promise.resolve();assert.equal(done,false);
 f.requests.testState.next(null);f.requests.testState.complete();assert.equal(await p,f.controller.navigation$.getValue());
 }finally{f.finish();}
});

const {NativeTestStarterService}=load('native-test-starter.service.ts');
function nativeStarter(text){
 let actor=new AbortController();const access={token:'owned',flags:[],claims:{test:[{id:'BOOKLET#exact native name',flags:{locked:false,running:false}}]}};
 const session={access:()=>access,get accessSignal(){return actor.signal;},text};bindings.set(Session,session);
 return {service:new NativeTestStarterService(),access,replace(){actor.abort();actor=new AbortController();}};
}
test('native card start sends the exact Booklet and accepts only lossless positive int64 receipts',async()=>{
 let raw='9223372036854775807',calls=[];const f=nativeStarter(async(...args)=>{calls.push(args);return raw;});
 assert.equal(await f.service.start('BOOKLET#exact native name',new AbortController().signal),'9223372036854775807');assert.deepEqual(calls[0].slice(0,4),['PUT','/test',{bookletName:'BOOKLET#exact native name'},'owned']);
 for(raw of ['0','01','-1','"9007199254740993"','9223372036854775808','1e3','NaN',''])await assert.rejects(f.service.start('BOOKLET#exact native name',new AbortController().signal),/Test-ID/);
 assert.equal(f.service.pendingBooklet(),'');
});
test('native card start checks current grants and locks before creating a Test',async()=>{
 let calls=0;const f=nativeStarter(async()=>{calls++;return '1';});
 await assert.rejects(f.service.start('another Booklet',new AbortController().signal),/nicht freigegeben/);f.access.claims.test[0].flags.locked=true;await assert.rejects(f.service.start('BOOKLET#exact native name',new AbortController().signal),/nicht freigegeben/);assert.equal(calls,0);
});
test('retired card owners cannot block or clear replacement starts in the same actor',async()=>{
 const responses=[];const f=nativeStarter(()=>new Promise(resolve=>responses.push(resolve))),owner=new AbortController();
 const old=f.service.start('BOOKLET#exact native name',owner.signal),rejected=assert.rejects(old,{name:'AbortError'});await assert.rejects(f.service.start('BOOKLET#exact native name',new AbortController().signal),/bereits geöffnet/);assert.equal(responses.length,1);
 owner.abort();const replacement=f.service.start('BOOKLET#exact native name',new AbortController().signal);assert.equal(responses.length,2);responses[0]('1');await rejected;assert.equal(f.service.pendingBooklet(),'BOOKLET#exact native name');responses[1]('9007199254740993');assert.equal(await replacement,'9007199254740993');assert.equal(f.service.pendingBooklet(),'');
});
test('destroying or replacing the native starter scope rejects a late accepted create response',async()=>{
 for(const retire of ['destroy','replace']){
  let resolve,signal;const f=nativeStarter((...args)=>{signal=args[5];return new Promise(done=>resolve=done);}),start=f.service.start('BOOKLET#exact native name',new AbortController().signal),rejected=assert.rejects(start,{name:'AbortError'});
  if(retire==='destroy'){f.service.ngOnDestroy();assert.equal(signal.aborted,true);await assert.rejects(f.service.start('BOOKLET#exact native name',new AbortController().signal),{name:'AbortError'});}else f.replace();assert.equal(f.service.pendingBooklet(),'');resolve('9007199254740993');await rejected;assert.equal(f.service.pendingBooklet(),'');
 }
});

const {dispatchOwnedError}=load('../owned-error-routing.ts');
const turn=async()=>{await settle();await settle();};
test('native service-status reads use the owned transport without allowing unrelated system endpoints',async()=>{
 session();const client=new NativeHttpClient(),calls=[];globalThis.fetch=async url=>{calls.push(String(url));return new Response('{"fileService":"ok","cacheService":"ok","broadcastingService":"ok"}');};
 assert.equal((await rx.firstValueFrom(client.get('/system/status'))).fileService,'ok');await assert.rejects(rx.firstValueFrom(client.get('/system/config')));assert.equal(calls.length,1);client.ngOnDestroy();
});
test('native retries use the Original finite delays and frozen response bytes before a real receipt',async t=>{
 t.mock.timers.enable({apis:['setTimeout','Date']});session();const client=new NativeHttpClient(),calls=[],body={timeStamp:123,dataParts:{answer:'original Ω'}};
 t.after(()=>client.ngOnDestroy());globalThis.fetch=async(_url,options)=>{calls.push({at:Date.now(),body:options.body});return new Response(calls.length<5?'Temporary':'',{status:calls.length<5?503:201});};
 const start=Date.now(),done=rx.firstValueFrom(client.put('/test/1/unit/OWNED/response',body));await turn();assert.equal(calls.length,1);body.dataParts.answer='later edit';
 for(const delay of[50,500,1000,2000]){t.mock.timers.tick(delay-1);await turn();const before=calls.length;t.mock.timers.tick(1);await turn();assert.equal(calls.length,before+1);}
 assert.equal(await done,null);assert.deepEqual(calls.map(c=>c.at-start),[0,50,550,1550,3550]);assert.equal(new Set(calls.map(c=>c.body)).size,1);assert.equal(JSON.parse(calls[4].body).dataParts.answer,'original Ω');
});
for(const kind of ['state','log'])test('native Test '+kind+' retries retain one delivery identity and frozen bytes, while a new packet gets its own identity',async t=>{
 t.mock.timers.enable({apis:['setTimeout','Date']});session();const client=new NativeHttpClient(),calls=[],body=[{key:'OWNED',content:'first Ω',timeStamp:111}];t.after(()=>client.ngOnDestroy());
 globalThis.fetch=async(url,options)=>{calls.push({url:String(url),headers:options.headers,body:options.body});return new Response(calls.length<5?'Temporary':'',{status:calls.length<5?503:kind==='state'?200:201});};
 const send=()=>rx.firstValueFrom(kind==='state'?client.patch('/test/1/state',body):client.put('/test/1/log',body)),done=send();await turn();body[0].content='later edit';
 for(const delay of[50,500,1000,2000]){t.mock.timers.tick(delay);await turn();}await done;
 const id=calls[0].headers['X-Native-Delivery-Id'];assert.match(id,/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/);
 assert.equal(calls.length,5);assert.ok(calls.every(row=>row.headers['X-Native-Delivery-Id']===id&&row.headers.AuthToken==='actor-A'));assert.equal(new Set(calls.map(row=>row.body)).size,1);assert.equal(JSON.parse(calls[4].body)[0].content,'first Ω');
 await send();assert.notEqual(calls[5].headers['X-Native-Delivery-Id'],id);assert.equal(JSON.parse(calls[5].body)[0].content,'later edit');
});
test('exhausted native retries retain status/error metadata and route only to their original owner',async t=>{
 t.mock.timers.enable({apis:['setTimeout','Date']});session();const delivered=[];bindings.set(tokens.NATIVE_ERROR_RECEIVER,error=>delivered.push(error));const client=new NativeHttpClient();let calls=0;
 t.after(()=>{client.ngOnDestroy();bindings.set(tokens.NATIVE_ERROR_RECEIVER,null);});
 globalThis.fetch=async()=>{calls++;return new Response('Owned '+ 'actor-A'+' unavailable',{status:503,headers:{'error-id':'OWNED-ID','test-mode':'integration'}});};
 const done=rx.firstValueFrom(client.put('/test/1/unit/OWNED/response',{})).then(()=>{throw Error('Unexpected successful write');},error=>error);await turn();
 for(const delay of[50,500,1000,2000]){t.mock.timers.tick(delay);await turn();}
 const error=await done;assert.equal(calls,5);assert.equal(error.code,503);assert.equal(error.type,'network_temporally');assert.equal(error.errorId,'owned-id');assert.equal(error.testMode,'integration');assert.equal(error.description,'Owned [redacted] unavailable');assert.deepEqual(delivered,[]);
 assert.equal(dispatchOwnedError(error),true);assert.deepEqual(delivered,[error]);assert.equal(dispatchOwnedError(error),true);assert.equal(delivered.length,1);
});
test('retiring an actor during native retry delay cancels all remaining attempts and error delivery',async t=>{
 t.mock.timers.enable({apis:['setTimeout','Date']});const owner=session(),client=new NativeHttpClient();let calls=0,complete=0,errors=0;
 globalThis.fetch=async()=>{calls++;return new Response('Temporary',{status:503});};
 client.put('/test/1/unit/OWNED/response',{}).subscribe({complete:()=>complete++,error:()=>errors++});await turn();owner.replace();t.mock.timers.tick(10000);await turn();assert.equal(calls,1);assert.equal(complete,1);assert.equal(errors,0);client.ngOnDestroy();
});
test('native forbidden responses retire the actor without retrying',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});const owner=session(),client=new NativeHttpClient();let calls=0,completed=false;
 globalThis.fetch=async()=>{calls++;return new Response('Forbidden',{status:403});};client.get('/test/1').subscribe({complete:()=>completed=true});await turn();t.mock.timers.tick(10000);await turn();assert.equal(calls,1);assert.equal(completed,true);assert.equal(owner.access(),null);client.ngOnDestroy();
});
test('the native20s logical-request deadline also ends a hanging retry attempt',async t=>{
 const deadline=new AbortController();t.mock.method(AbortSignal,'timeout',ms=>{assert.equal(ms,20000);return deadline.signal;});session();const client=new NativeHttpClient();let calls=0;
 globalThis.fetch=(_url,options)=>{calls++;return new Promise((_resolve,reject)=>options.signal.addEventListener('abort',()=>reject(options.signal.reason),{once:true}));};
 const done=rx.firstValueFrom(client.get('/test/1')).then(()=>{throw Error('Unexpected success');},error=>error);await turn();deadline.abort(new DOMException('Owned deadline','TimeoutError'));const error=await done;assert.equal(calls,1);assert.equal(error.type,'network');assert.equal(error.code,0);client.ngOnDestroy();
});

const {NativeTerminalCompletionService}=load('native-terminal-completion.service.ts');
function terminalCompletions(t){
 let scope=new AbortController(),token='actor-A';const calls=[];
 const session={get accessSignal(){return scope.signal;},access:()=>({token}),text:async(...args)=>{calls.push(args);return '';},replace(){scope.abort();scope=new AbortController();token='actor-B';}};
 bindings.set(Session,session);const service=new NativeTerminalCompletionService();t.after(()=>service.ngOnDestroy());return{session,service,calls};
}
test('a captured terminal log waits for its own navigation completion and settles before Starter claim refresh',async t=>{
 const f=terminalCompletions(t),scope=f.session.accessSignal,lease=f.service.begin('9007199254740995','terminate lock');let settled=false;
 const waiting=f.service.whenSettled(scope).then(()=>{settled=true;});await settle();assert.equal(settled,false);assert.equal(f.calls.length,0);
 await lease.complete();await waiting;assert.equal(settled,true);assert.equal(f.calls.length,1);
 assert.equal(f.calls[0][0],'PUT');assert.equal(f.calls[0][1],'/test/9007199254740995/log');assert.equal(f.calls[0][3],'actor-A');
 assert.equal(f.calls[0][2][0].key,'command executed');assert.equal(f.calls[0][2][0].content,'terminate lock');assert.ok(Number.isSafeInteger(f.calls[0][2][0].timeStamp));
 await lease.complete();assert.equal(f.calls.length,1);
});
test('terminal completion cannot follow a replacement actor or a retired grant into another request',async t=>{
 const f=terminalCompletions(t),scope=f.session.accessSignal,lease=f.service.begin('9007199254740995','terminate');f.session.replace();
 await lease.complete();await f.service.whenSettled(scope);assert.equal(f.calls.length,0);
});
test('actor retirement aborts an in-flight terminal log and releases the old Starter wait',async t=>{
 const f=terminalCompletions(t);let signal;
 f.session.text=(_method,_path,_body,_token,_raw,operation)=>{signal=operation;return new Promise((_resolve,reject)=>operation.addEventListener('abort',()=>reject(operation.reason),{once:true}));};
 const scope=f.session.accessSignal,lease=f.service.begin('9007199254740995','terminate'),pending=lease.complete();await settle();assert.equal(signal.aborted,false);f.session.replace();await pending;await f.service.whenSettled(scope);assert.equal(signal.aborted,true);
});
test('terminal log retries retain the captured test, actor, bytes and one logical deadline',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});const f=terminalCompletions(t),attempts=[];
 f.session.text=async(...args)=>{attempts.push(args);if(attempts.length<3)throw new HttpError(503,'temporary');return '';};
 const lease=f.service.begin('9007199254740995','terminate lock'),done=lease.complete();await settle();t.mock.timers.tick(50);await settle();t.mock.timers.tick(500);await done;
 assert.equal(attempts.length,3);assert.equal(new Set(attempts.map(a=>JSON.stringify(a[2]))).size,1);assert.equal(new Set(attempts.map(a=>a[5])).size,1);
 assert.ok(attempts.every(a=>a[1]==='/test/9007199254740995/log'&&a[3]==='actor-A'));
 assert.match(attempts[0][7],/^[a-f0-9-]{36}$/);assert.equal(new Set(attempts.map(a=>a[7])).size,1);
 await f.service.begin('9007199254740995','terminate lock').complete();assert.notEqual(attempts[3][7],attempts[0][7]);
});
test('cancelled or invalid terminal completion leases cannot send a log',async t=>{
 const f=terminalCompletions(t),lease=f.service.begin('9007199254740995','terminate');lease.cancel();await lease.complete();
 await f.service.begin('9223372036854775808','terminate').complete();await f.service.begin('another/run','terminate').complete();assert.equal(f.calls.length,0);
});
test('retirement during terminal-log backoff cancels the retry without an unhandled old-actor error',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});const f=terminalCompletions(t);let requests=0;
 f.session.text=async()=>{requests++;throw new HttpError(503,'temporary');};
 const lease=f.service.begin('9007199254740995','terminate'),done=lease.complete();await settle();f.session.replace();await done;t.mock.timers.tick(5000);await settle();assert.equal(requests,1);
});
test('terminal completion retains the real journal after view destruction and recovers an exhausted log with exact identity and bytes',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});const f=testJournalStorage(t),owner=session(),attempts=[];
 globalThis.fetch=async()=>new Response('{"workspaceId":1}',{headers:{'X-Native-State-Base':JSON.stringify(nativeBase)}});
 const client=new NativeHttpClient();await rx.firstValueFrom(client.get('/test/1',{nativeStateProtocol:true}));await client.prepareJournals(true);
 owner.text=async(...args)=>{attempts.push(args);assert.equal(f.storage.length,1);throw new HttpError(503,'temporary');};
 const service=new NativeTerminalCompletionService();t.after(()=>service.ngOnDestroy());const completion=service.begin('1','terminate lock',client.retainTestJournal());
 client.ngOnDestroy();assert.equal(f.storage.length,0);const pending=completion.complete().then(()=>assert.fail('Unexpected success'),error=>error);
 await turn();for(const delay of[50,500,1000,2000]){t.mock.timers.tick(delay);await turn();}assert.equal((await pending).status,503);await service.whenSettled(owner.accessSignal);
 assert.equal(attempts.length,5);assert.equal(f.manager.active.size,0);assert.equal(f.storage.length,1);
 const calls=[];globalThis.fetch=async(url,options)=>{calls.push({url:String(url),options});return options.method==='GET'?new Response('{"workspaceId":1}',{headers:{'X-Native-State-Base':JSON.stringify(nativeBase)}}):new Response('',{status:201});};
 const resumed=new NativeHttpClient();t.after(()=>resumed.ngOnDestroy());await rx.firstValueFrom(resumed.get('/test/1',{nativeStateProtocol:true}));assert.equal(await resumed.prepareJournals(true),false);
 assert.equal(calls[1].options.headers['X-Native-Delivery-Id'],attempts[0][7]);assert.equal(calls[1].options.body,JSON.stringify(attempts[0][2]));assert.equal(f.storage.length,0);
});

test('a Unit GET captured before recovery ACK still restores its pending answer; newer remote clocks win on the next GET',async t=>{
 const f=nativeUnitJournalFixture();t.after(()=>f.close());const priorStorage=Object.getOwnPropertyDescriptor(globalThis,'localStorage'),priorNavigator=Object.getOwnPropertyDescriptor(globalThis,'navigator');
 Object.defineProperty(globalThis,'localStorage',{configurable:true,value:f.storage});Object.defineProperty(globalThis,'navigator',{configurable:true,value:{locks:f.manager}});
 t.after(()=>{if(priorStorage)Object.defineProperty(globalThis,'localStorage',priorStorage);else delete globalThis.localStorage;if(priorNavigator)Object.defineProperty(globalThis,'navigator',priorNavigator);else delete globalThis.navigator;});
 const old=await f.open('actor-A','1');old.freeze('response','A',{originalUnitId:'ORIGINAL',timeStamp:200,dataParts:{answer:'pending Ω'},responseType:'pending/type'});old.close();await settle();
 session();let putEntered,releasePut,readEntered,releaseRead;const putStarted=new Promise(done=>{putEntered=done;}),putGate=new Promise(done=>{releasePut=done;}),readStarted=new Promise(done=>{readEntered=done;}),readGate=new Promise(done=>{releaseRead=done;});let reads=0;
 const value=(answer,clock)=>({state:{},dataParts:{answer},unitResponseType:'remote/type',definition:'opaque definition',definitionType:'owned',nativeClocks:{version:1,stateClocks:{},partClocks:{answer:clock}}});
 globalThis.fetch=async(_url,options)=>{
  if(options.method==='PUT'){putEntered();await putGate;return new Response('',{status:201});}
  if(options.method==='PATCH')return new Response('',{status:200});
  assert.equal(options.headers['X-Native-Unit-Protocol'],'1');if(reads++===0){readEntered();await readGate;return new Response(JSON.stringify(value('old snapshot',100)));}return new Response(JSON.stringify(value('newer remote',300)));
 };
 const client=new NativeHttpClient();t.after(()=>{releasePut();releaseRead();client.ngOnDestroy();});await client.prepareUnitJournal(true);await putStarted;
 const pendingRead=rx.firstValueFrom(client.get('/test/1/unit/ORIGINAL/alias/A',{nativeUnitRead:{alias:'A',originalUnitId:'ORIGINAL'}}));await readStarted;releasePut();await client.retryPendingUnits();assert.equal(f.storage.length,0);
 releaseRead();const first=await pendingRead;assert.equal(first.dataParts.answer,'pending Ω');assert.equal(first.unitResponseType,'pending/type');assert.equal(Object.hasOwn(first,'nativeClocks'),false);
 const next=await rx.firstValueFrom(client.get('/test/1/unit/ORIGINAL/alias/A',{nativeUnitRead:{alias:'A',originalUnitId:'ORIGINAL'}}));assert.equal(next.dataParts.answer,'newer remote');assert.equal(next.unitResponseType,'remote/type');
});

for (const outcome of ['confirmed','new-navigation','new-input','cancelled','retired']) {
 test('a navigation during an in-flight tab-only Unit save waits for its own receipt: '+outcome,async t=>{
  const f = testJournalStorage(t);
  session();
  const client = new NativeHttpClient();
  t.after(()=>client.ngOnDestroy());
  await client.prepareUnitJournal(true);
  await openSavedUnit(client,'A');
  f.storage.setItem=()=>{throw new DOMException('Full','QuotaExceededError');};
  const dataParts={answer:'new'};
  client.captureUnitResponse('A','ORIGINAL',dataParts,'owned/type');
  let release, navigationId=9;
  const checks=[];
  globalThis.fetch=()=>new Promise(resolve=>{release=resolve;});
  const controller=Object.assign(Object.create(NativeController.prototype),{
   nativeHttp:client,units:{1:{alias:'A'}},_currentUnitSequenceId:1,
   router:{getCurrentNavigation:()=>({id:navigationId})},
   canDeactivateUnit:target=>{checks.push(target);return rx.of(true);}
  });
  const to='/native-test/1/u/2';
  assert.equal(await rx.firstValueFrom(controller.getUnitDeactivationCheck(to)),false,'staged input must stay put');
  navigationId++;
  const active=client.unitWrite('response','1','A',{
   originalUnitId:'ORIGINAL',timeStamp:20,dataParts,responseType:'owned/type'
  }).subscribe();
  await turn();
  assert.equal(typeof release,'function');
  const observed=[];
  const guard=controller.getUnitDeactivationCheck(to).subscribe(v=>observed.push(v));
  const other=controller.getUnitDeactivationCheck(to).subscribe(v=>observed.push(v));
  assert.deepEqual(observed,[]);
  if(outcome==='cancelled'){guard.unsubscribe();other.unsubscribe();}
  if(outcome==='new-navigation')navigationId++;
  if(outcome==='retired')client.ngOnDestroy();
  if(outcome==='new-input')client.captureUnitResponse('A','ORIGINAL',{answer:'later'},'owned/type');
  release(new Response('',{status:201}));
  await turn();
  assert.deepEqual(observed,outcome==='cancelled'?[]:[outcome==='confirmed',outcome==='confirmed']);
  assert.deepEqual(checks,outcome==='confirmed'?[to]:[]);
  active.unsubscribe();
 });
}

test('the real native transport keeps an unsecured failed packet pending until explicit retry ACK and storage cleanup',async t=>{
 const f=nativeUnitJournalFixture();t.after(()=>f.close());const priorStorage=Object.getOwnPropertyDescriptor(globalThis,'localStorage'),priorNavigator=Object.getOwnPropertyDescriptor(globalThis,'navigator');
 Object.defineProperty(globalThis,'localStorage',{configurable:true,value:f.storage});Object.defineProperty(globalThis,'navigator',{configurable:true,value:{locks:f.manager}});
 t.after(()=>{if(priorStorage)Object.defineProperty(globalThis,'localStorage',priorStorage);else delete globalThis.localStorage;if(priorNavigator)Object.defineProperty(globalThis,'navigator',priorNavigator);else delete globalThis.navigator;});
 t.mock.timers.enable({apis:['setTimeout']});session();const client=new NativeHttpClient();t.after(()=>client.ngOnDestroy());await client.prepareUnitJournal(true);let offline=true,completed=0,failed=0;const sent=[];
 await openSavedUnit(client,'A');
 globalThis.fetch=async(url,options)=>{sent.push({url:String(url),options});return new Response('',{status:options.method==='PATCH'?200:offline?503:201});};
 f.storage.failing=true;client.captureUnitResponse('A','ORIGINAL',{answer:'keep current Ω'},'owned/type');assert.equal(client.hasUnsecuredUnitWrites,true);
 const body={originalUnitId:'ORIGINAL',timeStamp:200,dataParts:{answer:'keep current Ω'},responseType:'owned/type'};client.unitWrite('response','1','A',body).subscribe({complete:()=>completed++,error:()=>failed++});await settle();
 for(const delay of [50,500,1000,2000]){t.mock.timers.tick(delay);await settle();await settle();}
 assert.equal(sent.length,5);assert.equal(completed,0,'A failed unsecured save must not emit the Source saved event');assert.equal(failed,0,'Storage capacity must not become a fatal Player error');assert.equal(f.storage.length,0);assert.equal(client.hasUnsecuredUnitWrites,true);
 const id=sent[0].options.headers['X-Native-Delivery-Id'];assert.ok(sent.every(row=>row.options.headers['X-Native-Delivery-Id']===id&&row.options.body===JSON.stringify(body)));
 offline=false;await client.retryPendingUnits();assert.equal(completed,1);assert.equal(failed,0);assert.equal(client.hasUnsecuredUnitWrites,true,'A server ACK cannot claim local cleanup when storage is still unavailable');assert.equal(sent.filter(row=>row.options.method==='PUT').length,6);assert.equal(sent.at(-1).options.body,JSON.stringify(body));assert.equal(sent.at(-1).options.headers['X-Native-Delivery-Id'],id);
 f.storage.failing=false;await client.retryPendingUnits();assert.equal(client.hasUnsecuredUnitWrites,false);assert.equal(completed,1);assert.equal(sent.filter(row=>row.options.method==='PUT').length,6,'Cleanup must not invent another server delivery');
});

test('restored local storage before retry must still deliver the previously unsecured ready packet',async t=>{
 const f=nativeUnitJournalFixture();t.after(()=>f.close());const priorStorage=Object.getOwnPropertyDescriptor(globalThis,'localStorage'),priorNavigator=Object.getOwnPropertyDescriptor(globalThis,'navigator');
 Object.defineProperty(globalThis,'localStorage',{configurable:true,value:f.storage});Object.defineProperty(globalThis,'navigator',{configurable:true,value:{locks:f.manager}});
 t.after(()=>{if(priorStorage)Object.defineProperty(globalThis,'localStorage',priorStorage);else delete globalThis.localStorage;if(priorNavigator)Object.defineProperty(globalThis,'navigator',priorNavigator);else delete globalThis.navigator;});
 t.mock.timers.enable({apis:['setTimeout']});session();const client=new NativeHttpClient();t.after(()=>client.ngOnDestroy());await client.prepareUnitJournal(true);let offline=true,completed=0;const sent=[];
 await openSavedUnit(client,'A');
 globalThis.fetch=async(url,options)=>{sent.push({url:String(url),options});return new Response('',{status:options.method==='PATCH'?200:offline?503:201});};f.storage.failing=true;
 client.captureUnitResponse('A','ORIGINAL',{answer:'still deliver'},'owned');client.unitWrite('response','1','A',{originalUnitId:'ORIGINAL',timeStamp:200,dataParts:{answer:'still deliver'},responseType:'owned'}).subscribe({complete:()=>completed++});await settle();for(const delay of [50,500,1000,2000]){t.mock.timers.tick(delay);await settle();await settle();}assert.equal(completed,0);
 offline=false;f.storage.failing=false;await client.retryPendingUnits();assert.equal(completed,1,'Persisting a ready packet must not remove it from the explicit retry');assert.equal(sent.filter(row=>row.options.method==='PUT').length,6);assert.equal(f.storage.length,0);
});

for(const storageRestored of [false,true])test(`an unsecured current Unit retries before abandoned Units, storage restored=${storageRestored}`,async t=>{
 const f=nativeUnitJournalFixture();t.after(()=>f.close());const priorStorage=Object.getOwnPropertyDescriptor(globalThis,'localStorage'),priorNavigator=Object.getOwnPropertyDescriptor(globalThis,'navigator');
 Object.defineProperty(globalThis,'localStorage',{configurable:true,value:f.storage});Object.defineProperty(globalThis,'navigator',{configurable:true,value:{locks:f.manager}});
 t.after(()=>{if(priorStorage)Object.defineProperty(globalThis,'localStorage',priorStorage);else delete globalThis.localStorage;if(priorNavigator)Object.defineProperty(globalThis,'navigator',priorNavigator);else delete globalThis.navigator;});
 const old=await f.open('actor-A','1');for(const alias of ['OLDER_A','OLDER_B'])old.captureResponse(alias,'ORIGINAL',{answer:alias},'owned',1);old.close();await settle();
 session();let offline=true,completed=0;const sent=[];globalThis.fetch=async(url,options)=>{sent.push({url:String(url),options});if(options.method==='GET')return new Response('{"workspaceId":1,"laststate":{"CURRENT_UNIT_ID":"LIVE"}}',{headers:{'X-Native-State-Base':'{"version":1,"revision":0,"controlEpoch":0}'}});return new Response('',{status:options.method==='PATCH'?200:offline?503:201});};
 const client=new NativeHttpClient();t.after(()=>client.ngOnDestroy());await rx.firstValueFrom(client.get('/test/1',{nativeStateProtocol:true}));await client.prepareUnitJournal(true);await client.retryPendingUnits();const before=[...f.storage.values];
 t.mock.timers.enable({apis:['setTimeout']});f.storage.failing=true;client.captureUnitResponse('LIVE','ORIGINAL',{answer:'current'},'owned');client.unitWrite('response','1','LIVE',{originalUnitId:'ORIGINAL',timeStamp:200,dataParts:{answer:'current'},responseType:'owned'}).subscribe({complete:()=>completed++});await settle();for(const delay of [50,500,1000,2000]){t.mock.timers.tick(delay);await settle();await settle();}assert.equal(completed,0);
 const offset=sent.length;offline=false;f.storage.failing=!storageRestored;await client.retryPendingUnits();assert.equal(completed,1);const delivered=sent.slice(offset).filter(row=>row.options.method==='PUT');assert.ok(delivered[0].url.endsWith('/unit/LIVE/response'));
 if(storageRestored){assert.deepEqual(delivered.map(row=>row.url.split('/').at(-2)),['LIVE','OLDER_A','OLDER_B']);assert.equal(f.storage.length,0);}
 else{assert.deepEqual([...f.storage.values],before,'An unrelated storage failure must preserve every abandoned packet');f.storage.failing=false;await client.retryPendingUnits();assert.equal(f.storage.length,0);}
});

test('a later untracked Unit in the same response buffer cannot cancel an adaptive branch', () => {
  const {controller, calls, finish} = nativeBuffers();
  try {
    delete controller.updateVariables;
    const unfilled = {id: 'var1', status: 'UNSET', value: null};
    const state = {
      current: 'base',
      options: [
        {id: 'advanced', conditions: [{
          source: {type: 'Value', unitAlias: 'UNIT_A', variable: 'var1', default: ''},
          expression: {type: 'equal', value: 'ready'}
        }]},
        {id: 'base', conditions: []}
      ]
    };
    controller.booklet = {states: {branch: state}, config: {}};
    controller.units = {
      1: {id: 'A', alias: 'UNIT_A', variables: {var1: unfilled}, scheme: []},
      2: {id: 'B', alias: 'UNIT_B', variables: {var2: {...unfilled, id: 'var2'}}, scheme: []},
      3: {id: 'C', alias: 'UNIT_C', variables: {}, scheme: []}
    };
    controller.unitAliasMap = {UNIT_A: 1, UNIT_B: 2, UNIT_C: 3};
    const branches = [];
    controller.onStateOptionChanged = () => branches.push(state.current);
    const send = (unitAlias, id, value) => controller.unitDataPartsBuffer$.next({
      testId: controller.testId, unitAlias, unitStateDataType: 'iqb-standard@1.0',
      dataParts: {page: JSON.stringify([{id, status: 'VALUE_CHANGED', value}])}
    });
    send('UNIT_A', 'var1', 'ready');
    send('UNIT_B', 'var2', 'also updated');
    send('UNIT_C', 'other', 'ordinary text');
    controller.bufferClosed$.next('first');
    assert.equal(controller.units[2].variables.var2.value, 'also updated');
    assert.deepEqual(branches, ['advanced']);
    assert.deepEqual(calls.filter(([kind]) => kind === 'unitData').map(call => call[2]), ['UNIT_A', 'UNIT_B', 'UNIT_C']);
    send('UNIT_A', 'var1', 'ready');
    send('UNIT_B', 'var2', 'also updated');
    controller.bufferClosed$.next('unchanged');
    assert.deepEqual(branches, ['advanced']);
    send('UNIT_A', 'var1', 'back');
    controller.bufferClosed$.next('last');
    assert.deepEqual(branches, ['advanced', 'base']);
  } finally {
    finish();
  }
});

test('adaptive variables accept equivalent IQB JSON formatting and escaped identifiers', () => {
  const {controller, finish} = nativeBuffers();
  try {
    delete controller.updateVariables;
    controller.mds = {appConfig: {iqbStandardResponseTypeMin: 1, iqbStandardResponseTypeMax: 5}};
    const variable = {id: 'var1', status: 'UNSET', value: null};
    controller.units[1] = {variables: {var1: variable}, scheme: []};
    const report = (page, version = 'iqb-standard@1.0') => controller.updateVariables(1, version, {page});
    const spaced = '[{ "id" : "var1", "status" : "VALUE_CHANGED", "value" : "a" }]';
    const escaped = '[{"id":"var\\u0031","status":"VALUE_CHANGED","value":"b"}]';
    assert.equal(report(spaced, 'iqb-standard@6.0'), false);
    assert.equal(controller.updateVariables(1, 'iqb-standard@1.0', {
      label: '[page 1]', help: '[null]', page: spaced
    }), true);
    assert.equal(controller.units[1].variables.var1.value, 'a');
    assert.equal(report(escaped), true);
    assert.equal(controller.units[1].variables.var1.value, 'b');
    assert.equal(report(escaped), false);
    assert.equal(report('{"id":"var1","status":"VALUE_CHANGED","value":"x"}'), false);
    assert.equal(report('[{"id":"other","status":"VALUE_CHANGED","value":"x"}]'), false);
    assert.deepEqual(Object.keys(controller.units[1].variables), ['var1']);
  } finally {
    finish();
  }
});

test('navigation starts an ordered Test-state save before the next mount without flushing answers', () => {
  const {controller, calls, capturedTestStates, requests, finish} = nativeBuffers();
  try {
    controller.addToTestStateBuffer('CURRENT_UNIT_ID', 'A');
    assert.equal(calls.length, 0);
    controller.bufferClosed$.next('departure');
    controller.addToTestStateBuffer('FOCUS', 'HAS');
    controller.addToTestStateBuffer('CURRENT_UNIT_ID', 'B');
    controller.addToTestStateBuffer('CURRENT_UNIT_ID', 'B');
    controller.addToTestStateBuffer('CURRENT_UNIT_ID', 'A');
    assert.deepEqual(calls.map(([kind, patch]) => [kind, patch.state.map(row => row.content)]),
      [['testState', ['A']], ['testState', ['HAS', 'B']], ['testState', ['A']]]);
    assert.deepEqual(calls.flatMap(([, patch]) => patch.state), capturedTestStates.flat());
    assert.equal(controller.pendingSaves.size, 3);
    requests.testState.next(null);
    requests.testState.complete();
    assert.equal(controller.pendingSaves.size, 0);
  } finally { finish(); }
});

test('navigation observes synchronous receipts without a timer while saved barriers keep their turn', async t => {
  t.mock.timers.enable({apis: ['setTimeout', 'setInterval']});
  const f = nativeBuffers();
  try {
    const emitted = [];
    const subscription = f.controller.bufferClosed$.subscribe(id => emitted.push(id.split(':')[0]));
    const move = f.controller.closeAllBuffers('navigate');
    assert.deepEqual(emitted, []);
    assert.equal(await move, f.controller.navigation$.getValue());
    assert.deepEqual(emitted, ['navigate']);
    const save = f.controller.closeAllBuffers('terminate', 'saved');
    await Promise.resolve();
    assert.deepEqual(emitted, ['navigate']);
    t.mock.timers.tick(1);
    await save;
    assert.deepEqual(emitted, ['navigate', 'terminate']);
    subscription.unsubscribe();
  } finally { f.finish(); }
});

test('a fast return sends the next position while its committed predecessor receipt is delayed', async t => {
  const {storage, sent, replies, write} = await heldTestState(t);
  const first = rx.firstValueFrom(write(1, 'position'));
  const second = rx.firstValueFrom(write(2, 'position'));
  await turn();
  assert.equal(sent.length, 2);
  assert.equal(sent[1].base.previousDeliveryId, sent[0].id);
  replies[1](stateAck());
  await second;
  assert.ok(storage.length, 'the earlier position must retain its own receipt');
  replies[0](stateAck());
  await first;
  assert.equal(storage.length, 0);
});

test('a position sent before its dependency commits waits before retrying the same packet', async t => {
  const {storage, sent, replies, write, attempts} = await heldTestState(t);
  const first = rx.firstValueFrom(write(1, 'position'));
  const second = rx.firstValueFrom(write(2, 'position'));
  await turn();
  replies[1](new Response('', {status: 425}));
  await new Promise(resolve => setTimeout(resolve, 120));
  assert.equal(sent.length, 2);
  const retry = rx.firstValueFrom(attempts.pipe(ops.timeout(3000)));
  replies[0](stateAck());
  await first;
  assert.equal(await retry, 3);
  assert.deepEqual(sent[2], sent[1]);
  replies[2](stateAck());
  await second;
  assert.equal(storage.length, 0);
});

test('mixed controller state stays ordered alongside in-flight positions', async t => {
  const {client, sent, replies, write} = await heldTestState(t);
  const first = rx.firstValueFrom(write(1, 'position'));
  const entries = [{key: 'CURRENT_UNIT_ID', content: 'next', timeStamp: 2},
    {key: 'FOCUS', content: 'HAS', timeStamp: 3}];
  client.captureTestState(entries);
  const second = rx.firstValueFrom(client.testWrite('state', '1', entries, false, 'position'));
  await turn();
  assert.equal(sent.length, 1);
  replies[0](stateAck());
  await first;
  await turn();
  assert.deepEqual(sent[1].body, entries);
  replies[1](stateAck());
  await second;
});
