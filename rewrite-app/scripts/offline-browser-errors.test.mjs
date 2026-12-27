import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import test from 'node:test';
import {observeOfflineErrors} from './offline-browser-errors.mjs';

const origin = 'http://127.0.0.1:49100';
const result = '/test/2/unit/result/';
const state = result + 'state';
const response = result + 'response';
function fixture(browserName = 'webkit') {
  const page = Object.assign(new EventEmitter(), {url: () => origin + '/app/native-test/2'});
  const monitor = observeOfflineErrors(page, browserName);
  return {
    ...monitor,
    fail(method, path, host = origin) {
      page.emit('requestfailed', {method: () => method, url: () => host + path});
    },
    diagnostic(path, name = 'Fetch API cannot load http') {
      const error = new Error('/127.0.0.1:49100' + path + ' due to access control checks.');
      error.name = name;
      page.emit('pageerror', error);
      return error;
    }
  };
}

test('disconnected WebKit writes match the exact failed response and state in either event order', () => {
  const monitor = fixture();
  monitor.begin(2);
  monitor.fail('PUT', response);
  monitor.diagnostic(response);
  monitor.diagnostic(state);
  monitor.fail('PATCH', state);
  monitor.end();
  assert.deepEqual(monitor.errors, []);
});

test('each failed write explains at most one matching diagnostic in its own interruption', () => {
  const monitor = fixture();
  const before = monitor.diagnostic(state);
  monitor.begin(2);
  monitor.fail('PATCH', state);
  monitor.diagnostic(state);
  const duplicate = monitor.diagnostic(state);
  monitor.fail('PUT', response);
  monitor.end();
  const after = monitor.diagnostic(response);
  monitor.begin(2);
  const later = monitor.diagnostic(response);
  monitor.end();
  assert.deepEqual(monitor.errors, [before, duplicate, after, later]);
});

test('another unit, origin, test, method, asset, log or JavaScript error remains visible', () => {
  const monitor = fixture();
  const expected = [];
  for (const [method, path, host] of [
    ['PUT', '/test/2/unit/other/response'], ['PUT', '/test/3/unit/result/response'],
    ['PUT', response, 'http://127.0.0.1:9000'], ['PUT', state], ['GET', '/app/main.js'],
    ['PUT', result + 'log'], ['PATCH', state + '?other']
  ]) {
    monitor.begin(2);
    monitor.fail(method, path, host);
    expected.push(monitor.diagnostic(path));
    monitor.end();
  }
  monitor.begin(2);
  monitor.fail('PATCH', state);
  expected.push(monitor.diagnostic(state, 'TypeError'));
  monitor.end();
  assert.deepEqual(monitor.errors, expected);
});

test('an error outside a deliberate interruption or in a different engine always fails the smoke', () => {
  for (const name of ['webkit', 'firefox', 'chromium']) {
    const monitor = fixture(name);
    monitor.fail('PUT', response);
    const expected = [monitor.diagnostic(response)];
    monitor.begin(2);
    expected.push(monitor.diagnostic(response));
    if (name !== 'webkit') monitor.fail('PUT', response);
    monitor.end();
    assert.deepEqual(monitor.errors, expected);
  }
});
