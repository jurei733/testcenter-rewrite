import assert from 'node:assert/strict';
import {setTimeout as delay} from 'node:timers/promises';
import {bookletName, group, login, participant, request, verifyTargets} from './fixture.mjs';
import {sha256} from '../iqb-sample-files.mjs';

export async function measure(api, operation) {
  const before = await api.snapshot();
  const start = performance.now();
  const result = await operation();
  const ms = performance.now() - start;
  const after = await api.snapshot();
  const delta = key => after[key] - before[key];
  return {result, metrics: {ms, calls: delta('calls'), rows: delta('rows'),
    cpuMs: delta('cpuMs'), busyMs: delta('busyMs'), peakKiB: after.peakKiB}};
}

export async function httpSession(api, code) {
  const started = performance.now();
  const {token, test} = await participant(api, code);
  const testInfo = (await request(api, 'GET', test, token)).json();
  assert.ok(testInfo.workspaceId);
  const unit = test + '/unit/UNIT.SAMPLE';
  await request(api, 'GET', unit, token);
  const startMs = performance.now() - started;
  const stamp = 1800000000000 + 100 * Number(code);
  const originalUnitId = 'UNIT.SAMPLE';
  await request(api, 'PATCH', test + '/state', token, [{key: 'CONTROLLER', content: 'RUNNING', timeStamp: stamp}]);
  await request(api, 'PATCH', unit + '/state', token, {originalUnitId,
    newState: [{key: 'PLAYER', content: 'RUNNING', timeStamp: stamp + 1}]});
  const times = [];
  let value;
  for (const i of [0, 1]) {
    value = 'Antwort Ω ' + code + '-' + i;
    const dataParts = {a: JSON.stringify([{id: 'text', value, status: 'VALUE_CHANGED'}])};
    const t = performance.now();
    await request(api, 'PUT', unit + '/response', token, {originalUnitId, timeStamp: stamp + 2 + i,
      dataParts, responseType: 'iqb-standard@1.0'}, 201);
    times.push(performance.now() - t);
    assert.deepEqual((await request(api, 'GET', unit, token)).json().dataParts, dataParts);
  }
  await request(api, 'GET', unit + '-2', token);
  await request(api, 'DELETE', '/session', token, undefined, 205);
  return {code, value, startMs, saveMs: times[0], updateMs: times[1], sessionMs: performance.now() - started};
}

export async function browserSession(api, code, browser) {
  const start = performance.now();
  const context = await browser.newContext({locale: 'de-DE', viewport: {width: 1366, height: 900}, serviceWorkers: 'block'});
  try {
    const page = await context.newPage();
    let requests = 0;
    page.on('request', () => requests++);
    await page.addInitScript(() => {
      for (const event of ['click', 'input']) {
        addEventListener(event, () => {window['last' + event] = performance.timeOrigin + performance.now();}, true);
      }
    });
    const fromClick = () => page.evaluate(() => performance.timeOrigin + performance.now() - window.lastclick);
    const field = name => page.frameLocator('iframe.unitHost').locator('input[name="' + name + '"]');
    await page.goto(api.base + '/app/native-start/login', {waitUntil: 'commit'});
    await page.locator('input[name="name"]').waitFor({state: 'visible'});
    const coldMs = await page.evaluate(() => performance.now());
    await page.locator('input[name="name"]').fill(login.name);
    const submit = page.locator('[data-cy="login-user"]');
    await submit.click();
    await page.locator('input[name="password"]').fill(login.password);
    await submit.click();
    const box = page.locator('tc-code-input input');
    await box.fill(code);
    await box.press('Enter');
    const [opened] = await Promise.all([
      page.waitForResponse(item => item.url().endsWith('/test') && item.request().method() === 'PUT'),
      page.locator('[data-cy="booklet-' + bookletName + '"] button').click()
    ]);
    assert.equal(opened.status(), 201);
    await page.frameLocator('iframe.unitHost').locator('[data-cy=legend-about]').waitFor({state: 'visible'});
    const startMs = await fromClick();
    await page.locator('[data-cy="page-navigation-forward"]').click();
    const input = field('required-text-field');
    await input.waitFor({state: 'visible'});
    const pageMs = await fromClick();
    assert.equal(await input.inputValue(), '');
    const value = 'Antwort ' + code;
    const [saved] = await Promise.all([
      page.waitForResponse(item => item.url().endsWith('/response') && item.request().method() === 'PUT' &&
        item.request().postData()?.includes(value)),
      input.fill(value).then(() => input.press('Tab'))
    ]);
    assert.equal(saved.status(), 201);
    assert.equal(await saved.finished(), null);
    const saveMs = await input.evaluate(() => performance.timeOrigin + performance.now() - window.lastinput);
    const {requestStart, responseEnd} = saved.request().timing();
    await delay(350);
    await page.locator('[data-cy="unit-navigation-forward"]').click();
    await field('var1').waitFor({state: 'visible'});
    const nextMs = await fromClick();
    await delay(350);
    await page.locator('[data-cy="unit-navigation-backward"]').click();
    await input.waitFor({state: 'attached'});
    const backMs = await fromClick();
    assert.equal(await input.inputValue(), value);
    const bytes = await page.evaluate(() => [...performance.getEntriesByType('resource'),
      ...performance.getEntriesByType('navigation')].reduce((n, item) => n + item.transferSize, 0));
    return {code, value, coldMs, startMs, pageMs, saveMs, nextMs, backMs, putMs: responseEnd - requestStart,
      requests, bytes, sessionMs: performance.now() - start};
  } finally {await context.close();}
}

export async function sessions(api, codes, browser) {
  const trial = browser ? browserSession : httpSession;
  const {metrics, result} = await measure(api, () => Promise.all(codes.map(code => trial(api, code, browser))));
  // A parallel group is one observation. Keep individual timings for diagnosis.
  const timings = result.map(({code, value, ...times}) => times);
  metrics.sessionsPerSecond = codes.length * 1000 / metrics.ms;
  const worst = Object.fromEntries(Object.keys(timings[0]).map(key => [key, Math.max(...timings.map(row => row[key]))]));
  return {metrics: {...metrics, ...worst}, timings, answers: result.map(({code, value}) => [code, value])};
}

export async function exportReport(api, workspace, expected, overview, accept) {
  const {token, path} = workspace;
  if (overview) await request(api, 'GET', path + '/results', token);
  const url = path + '/report/response?dataIds=' + group;
  const {metrics, result} = await measure(api, () => request(api, 'GET', url, token, undefined, 200, accept));
  if (accept === 'application/json') verifyTargets(result.json(), expected);
  else assert.ok(result.bytes.toString().startsWith('\uFEFF"groupname"'));
  return {metrics: {...metrics, bytes: result.bytes.length}, digest: sha256(result.bytes)};
}

export async function monitorSession(api) {
  const {token} = (await request(api, 'PUT', '/session/login', null, {name: 'lab-test-group-monitor', password: login.password})).json();
  const path = '/monitor/group/' + group;
  await request(api, 'GET', path, token);
  return async () => {
    const {metrics, result} = await measure(api, () => request(api, 'GET', path + '/test-sessions', token));
    const rows = result.json();
    assert.ok(rows.length && rows.every(row => Object.hasOwn(row, 'loginName') && Object.hasOwn(row, 'code')));
    return {metrics: {...metrics, bytes: result.bytes.length}, count: rows.length};
  };
}
