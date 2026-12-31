import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
import '@angular/compiler';
import {ChangeDetectorRef, Injector, runInInjectionContext} from '@angular/core';
import {MAT_DIALOG_DATA} from '@angular/material/dialog';
import {loadWebModule} from './test-web-module.mjs';

const compile=path=>ts.transpileModule(readFileSync(new URL('../apps/web/src/app/'+path,import.meta.url),'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,experimentalDecorators:true}}).outputText;
const routing={};new Function('exports',compile('owned-error-routing.ts'))(routing);
const {ownAsyncError,dispatchOwnedError}=routing;
function fixture(t){
 const captures=[],logs=[],exports={};t.mock.method(console,'error',error=>logs.push(error));
 new Function('exports','require',compile('global-error-handler.ts'))(exports,name=>name==='@angular/core'?{Injectable:()=>value=>value,inject:()=>({capture:error=>captures.push(error)})}:routing);
 return {handler:new exports.GlobalErrorHandler(),captures,logs};
}
test('an owned async error reaches its original handler once, including Angular promise wrappers',t=>{
 const f=fixture(t),received=[],error=ownAsyncError(Error('owned'),()=>received.push('actor A'));
 f.handler.handleError({promise:Promise.resolve(),rejection:error});f.handler.handleError(error);
 assert.deepEqual(received,['actor A']);assert.deepEqual(f.captures,[]);assert.deepEqual(f.logs,[]);
});
test('a late retired-owner error cannot reach a replacement owner or the canonical bug-report buffer',t=>{
 const f=fixture(t),received=[];let current=true;
 const error=ownAsyncError(Error('private old actor context'),()=>{if(current)received.push('old actor');});
 current=false;f.handler.handleError(error);assert.deepEqual(received,[]);assert.deepEqual(f.captures,[]);assert.deepEqual(f.logs,[]);
});
test('unowned canonical errors retain their existing capture and console path',t=>{
 const f=fixture(t),error=Error('canonical');f.handler.handleError(error);assert.deepEqual(f.captures,[error]);assert.deepEqual(f.logs,[error]);
});
test('cyclic foreign rejection wrappers are not treated as owned errors',()=>{
 const a={},b={rejection:a};a.rejection=b;assert.equal(dispatchOwnedError(a),false);
});

test('native run diagnostics keep the original stack and retire with the owner', () => {
  const appErrors = {};
  new Function('exports', compile('native-participant/app.interfaces.ts'))(appErrors);
  const { AppError } = appErrors;
  const runtimePath = new URL('../apps/web/src/app/native-participant/native-run-runtime.service.ts', import.meta.url);
  const source = ts.createSourceFile(runtimePath.pathname, readFileSync(runtimePath, 'utf8'), ts.ScriptTarget.ES2022, true);
  function findReport(node) {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.name.text === 'report') {
      return node.initializer;
    }
    return ts.forEachChild(node, findReport);
  }
  const reportDeclaration = findReport(source);
  assert.ok(reportDeclaration && ts.isArrowFunction(reportDeclaration));
  const { outputText } = ts.transpileModule(`exports.report = ${reportDeclaration.getText(source)};`, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS }
  });
  const data = { appError: null };
  const MainDataService = Symbol('run data');
  let notifications = 0;
  const ctx = {
    current: true,
    injector: { get(token) { assert.equal(token, MainDataService); return data; } },
    notify() { notifications++; }
  };
  const fixture = {};
  new Function('exports', 'ctx', 'AppError', 'MainDataService', outputText)(fixture, ctx, AppError, MainDataService);

  const runtimeError = new TypeError('Synthetic run failure');
  fixture.report(runtimeError);
  assert.equal(data.appError.stack, runtimeError.stack);
  assert.equal(data.appError.details, runtimeError.stack);

  const authored = new AppError({ label: 'Synthetic load failure', description: 'Test details', details: 'Owned diagnostic' });
  fixture.report(authored);
  assert.equal(data.appError, authored);
  assert.equal(data.appError.details, 'Owned diagnostic');

  ctx.current = false;
  fixture.report(new Error('Retired diagnostic'));
  assert.equal(data.appError, authored);
  assert.equal(notifications, 2);
});

const web = new URL('../apps/web/src/app/', import.meta.url);
const participant = name => loadWebModule(web, 'native-participant/' + name);
const {nativeControllerProviders} = await participant('native-run-runtime.service');
const {TestControllerService} = await participant('test-controller/services/test-controller.service');
const {ErrorDialogComponent} = await participant('shared/components/dialog/error-dialog.component');
const {MainDataService} = await participant('shared/services/maindata/maindata.service');
const {NATIVE_ERROR_DIALOG_CONTROLLER} = await participant('native-tokens');
const detector = {provide: ChangeDetectorRef, useValue: {markForCheck() {}}};

test('a live error dialog retries on its one run controller and waits for pending answers before closing', async () => {
  const submitted = Promise.withResolvers();
  let created = 0, retries = 0, reloads = 0;
  const http = {isCurrent: true, hasUnsecuredUnitWrites: true};
  const injector = Injector.create({providers: [
    nativeControllerProviders,
    {provide: TestControllerService, useFactory: () => {
      created++;
      return {
        booklet: {metadata: {id: 'B', label: 'Booklet B'}}, testMode: {modeLabel: 'Demo'},
        retryPendingAnswers: () => { retries++; return submitted.promise; }
      };
    }},
    {provide: MainDataService, useValue: {
      ownerScope: new AbortController().signal, http, getAuthData: () => null,
      appError: {type: 'verona_player_runtime_error'}, reloadPage: () => reloads++
    }},
    {provide: MAT_DIALOG_DATA, useValue: 'Owned error'}, detector
  ]});
  const dialog = runInInjectionContext(injector, () => new ErrorDialogComponent());
  try {
    const controller = injector.get(TestControllerService);
    assert.equal(injector.get(NATIVE_ERROR_DIALOG_CONTROLLER), controller);
    assert.equal(created, 1);
    assert.equal(dialog.bookletName, 'Booklet B');
    assert.equal(dialog.modeLabel, 'Demo');
    controller.booklet.metadata.label = '';
    assert.equal(dialog.bookletName, 'B');
    const pending = dialog.retryAnswer();
    await dialog.retryAnswer();
    dialog.onClose();
    assert.equal(retries, 1);
    assert.equal(reloads, 0);
    http.hasUnsecuredUnitWrites = false;
    submitted.resolve();
    await pending;
    await dialog.retryAnswer();
    assert.equal(retries, 1);
    dialog.onClose();
    assert.equal(reloads, 1);
  } finally {
    dialog.ngOnDestroy();
    injector.destroy();
  }
});

test('a terminal dialog can use its handoff and reload after all run providers have retired', async () => {
  let reloads = 0;
  const notice = {booklet: 'Previous test', mode: 'Run', message: 'Stopped', timestamp: 't',
    error: {type: 'script', label: 'Stopped', description: 'No longer running'}};
  const injector = Injector.create({providers: [
    {provide: MAT_DIALOG_DATA, useValue: {notice, reload: () => reloads++}}, detector
  ]});
  const dialog = runInInjectionContext(injector, () => new ErrorDialogComponent());
  try {
    dialog.ngOnInit();
    assert.equal(dialog.bookletName, notice.booklet);
    assert.equal(dialog.modeLabel, notice.mode);
    assert.equal(dialog.error, notice.error);
    await dialog.retryAnswer();
    assert.equal(reloads, 0);
    dialog.onClose();
    assert.equal(reloads, 1);
  } finally {
    dialog.ngOnDestroy();
    injector.destroy();
  }
});
