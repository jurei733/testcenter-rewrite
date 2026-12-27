import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {constants} from 'node:fs';
import {access, readFile, writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {join, resolve} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {stopNativeSmokeServer} from './native-monitor-smoke-io.mjs';

export async function waitForBrowserObservation(read, accepts, description, timeout = 15_000) {
  const end = performance.now() + timeout;
  do {
    const value = await read();
    if (accepts(value)) return value;
    await delay(100);
  } while (performance.now() < end);
  throw Error('Timed out waiting for ' + description);
}

function browserExecutable(frontendRoot) {
  const override = process.env.UI_SMOKE_BROWSER_EXECUTABLE;
  if (override) return resolve(override);
  const channel = process.env.UI_SMOKE_BROWSER_CHANNEL;
  if (!channel || channel === 'chromium') {
    // Use the lockfile's browser location only. The Playwright client must
    // never attach to this window or modify foreground/visibility behavior.
    const require = createRequire(join(frontendRoot, 'package.json'));
    return require('playwright').chromium.executablePath();
  }
  if (channel === 'chrome' && process.platform === 'darwin') {
    return '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
  }
  if (channel === 'chrome' && process.platform === 'linux') return '/opt/google/chrome/chrome';
  throw Error('Set UI_SMOKE_BROWSER_EXECUTABLE for browser channel ' + channel);
}

async function connectToPage(endpoint) {
  assert.equal(new URL(endpoint).hostname, '127.0.0.1');
  const ws = new WebSocket(endpoint);
  const pending = new Map(), listeners = new Map();
  let nextId = 0;
  ws.addEventListener('message', event => {
    const message = JSON.parse(event.data);
    if (message.method) {
      for (const listener of listeners.get(message.method) ?? []) listener(message.params);
      return;
    }
    const request = pending.get(message.id);
    if (!request) return;
    pending.delete(message.id);
    clearTimeout(request.timer);
    if (message.error) request.reject(Error(request.method + ': ' + message.error.message));
    else request.resolve(message.result);
  });
  ws.addEventListener('close', () => {
    for (const request of pending.values()) {
      clearTimeout(request.timer);
      request.reject(Error('Browser connection closed during ' + request.method));
    }
    pending.clear();
  });
  try {
    await once(ws, 'open', {signal: AbortSignal.timeout(5000)});
  } catch (error) {
    ws.close();
    throw error;
  }
  return {
    close: () => ws.close(),
    on(method, listener) {
      if (!listeners.has(method)) listeners.set(method, []);
      listeners.get(method).push(listener);
    },
    call(method, params = {}) {
      return new Promise((resolve, reject) => {
        if (ws.readyState !== WebSocket.OPEN) {
          reject(Error('Browser connection is closed'));
          return;
        }
        const id = ++nextId;
        const timer = setTimeout(() => {
          pending.delete(id);
          reject(Error('Browser response timed out for ' + method));
        }, 4000);
        pending.set(id, {method, timer, reject, resolve});
        ws.send(JSON.stringify({id, method, params}));
      });
    }
  };
}

export async function launchAttachmentVisibilityBrowser({frontendRoot, profile, film}) {
  const executable = browserExecutable(frontendRoot);
  await access(executable, constants.X_OK);
  const child = spawn(executable, [
    '--remote-debugging-address=127.0.0.1', '--remote-debugging-port=0',
    '--user-data-dir=' + profile, '--no-first-run', '--no-default-browser-check',
    // Keep the disposable browser independent of the macOS login keychain.
    ...(process.platform === 'darwin' ? ['--use-mock-keychain'] : []),
    '--disable-background-networking', '--disable-component-update',
    '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream',
    '--use-file-for-fake-video-capture=' + film, 'about:blank'
  ], {stdio: 'ignore'});
  let session;
  try {
    await once(child, 'spawn');
    const port = await waitForBrowserObservation(async () => {
      if (child.exitCode !== null || child.signalCode !== null) throw Error('Owned Chrome exited before startup.');
      return (await readFile(join(profile, 'DevToolsActivePort'), 'utf8').catch(error => {
        if (error.code !== 'ENOENT') throw error;
        return '';
      })).split('\n')[0];
    }, value => /^\d+$/u.test(value), 'the owned Chrome debugging port');
    const localJson = async path => {
      const response = await fetch('http://127.0.0.1:' + port + path, {signal: AbortSignal.timeout(2500)});
      assert.equal(response.status, 200);
      return response.json();
    };
    const {Browser: version} = await localJson('/json/version');
    const target = await waitForBrowserObservation(
      async () => (await localJson('/json/list')).find(tab => tab.type === 'page' && tab.url === 'about:blank'),
      value => Boolean(value?.webSocketDebuggerUrl), 'the owned Chrome page', 5000
    );
    session = await connectToPage(target.webSocketDebuggerUrl);
    const evaluate = async (fn, ...args) => {
      const expression = '(' + fn.toString() + ')(...' + JSON.stringify(args) + ')';
      const reply = await session.call('Runtime.evaluate', {expression, awaitPromise: true, returnByValue: true});
      if (reply.exceptionDetails) throw Error(reply.exceptionDetails.exception?.description ?? reply.exceptionDetails.text);
      return reply.result.value;
    };
    const click = async (selector, textPattern) => {
      const point = await waitForBrowserObservation(() => evaluate((selector, textPattern) => {
        const node = [...document.querySelectorAll(selector)].find(element =>
          !textPattern || new RegExp(textPattern, 'iu').test(element.textContent));
        if (!node || node.matches(':disabled,[aria-disabled="true"]')) return null;
        node.scrollIntoView({block: 'nearest', inline: 'nearest', behavior: 'instant'});
        const bounds = node.getBoundingClientRect();
        const x = bounds.x + bounds.width / 2, y = bounds.y + bounds.height / 2;
        if (!node.contains(document.elementFromPoint(x, y))) return null;
        return {x, y};
      }, selector, textPattern), Boolean, 'enabled visible control ' + selector);
      await session.call('Input.dispatchMouseEvent', {...point, type: 'mousePressed', button: 'left', clickCount: 1});
      await session.call('Input.dispatchMouseEvent', {...point, type: 'mouseReleased', button: 'left', clickCount: 1});
    };
    return {
      evaluate, click, version, call: session.call, on: session.on, targetId: target.id,
      async screenshot(path) {
        const {data} = await session.call('Page.captureScreenshot', {format: 'png'});
        await writeFile(path, Buffer.from(data, 'base64'));
      },
      async close() {
        session.close();
        await stopNativeSmokeServer(child);
      }
    };
  } catch (error) {
    session?.close();
    try { await stopNativeSmokeServer(child); }
    catch (cleanup) { throw new AggregateError([error, cleanup], 'Owned Chrome startup and cleanup failed.'); }
    throw error;
  }
}
