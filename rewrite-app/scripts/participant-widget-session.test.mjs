import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import test from 'node:test';
import {Subject} from 'rxjs';
import ts from 'typescript';

const controller = new URL('../apps/web/src/app/native-participant/test-controller/', import.meta.url);
function load(url) {
  const {outputText} = ts.transpileModule(readFileSync(url, 'utf8'), {
    compilerOptions: {target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS}
  });
  const external = createRequire(url);
  const local = id => id.startsWith('.') ? load(new URL(id + '.ts', url)) : external(id);
  const exports = {};
  new Function('require', 'exports', outputText)(local, exports);
  return exports;
}
const {WidgetSession} = load(new URL('classes/widget-session.class.ts', controller));

function open(t, state) {
  const messages = new Subject();
  const updates = [], returns = [];
  let start;
  const window = {postMessage: command => { start = command; }};
  const widget = new WidgetSession({
    window, messages, state, parameters: [], sharedParameters: [],
    onReady() {}, onError: assert.fail,
    onStateChanged: (value, shared) => updates.push([value, shared]),
    onReturn: (value, save) => returns.push([value, save])
  });
  t.after(() => widget.close());
  messages.next({source: window, data: {type: 'vowReadyNotification'}});
  const send = (type, payload) => messages.next({source: window, data: {
    type, sessionId: start.sessionId, timeStamp: '2026-11-06T12:00:02Z', ...payload
  }});
  return {start, updates, returns, send};
}

test('discarded widget returns never publish state to the toolbar or calculator journal', t => {
  const run = open(t, 'initial');
  run.send('vowStateChangedNotification', {state: 'saved'});
  run.send('vowReturnRequested', {state: 'discarded', saveState: false});
  run.send('vowStateChangedNotification', {state: 'after close'});
  assert.deepEqual(run.returns, [['discarded', false]]);
  assert.deepEqual(run.updates, [['saved', undefined]]);
  assert.equal(open(t, run.updates.at(-1)[0]).start.state, 'saved');
});

test('returning without saving state still forwards shared parameters', t => {
  const run = open(t);
  const sharedParameters = [{key: 'value', value: 'shared'}];
  run.send('vowReturnRequested', {state: 'private', saveState: false, sharedParameters});
  assert.deepEqual(run.updates, [[undefined, sharedParameters]]);
  assert.deepEqual(run.returns, [['private', false]]);
});

test('explicit and default saving keep fresh widget returns and reject older updates', t => {
  for (const options of [{}, {saveState: true}]) {
    const run = open(t);
    run.send('vowReturnRequested', {state: 'latest', ...options});
    assert.deepEqual(run.updates, [['latest', undefined]]);
    assert.deepEqual(run.returns, [['latest', true]]);
  }
  const run = open(t);
  run.send('vowStateChangedNotification', {state: 'latest'});
  run.send('vowReturnRequested', {state: 'old', timeStamp: '2026-11-06T12:00:01Z'});
  assert.deepEqual(run.updates, [['latest', undefined]]);
  assert.deepEqual(run.returns, [['latest', true]]);
});
