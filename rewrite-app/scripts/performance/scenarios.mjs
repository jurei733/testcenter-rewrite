import assert from 'node:assert/strict';
import {isDeepStrictEqual} from 'node:util';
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
  return {result, metrics: {ms, ...('calls' in before ? {calls: delta('calls'), rows: delta('rows')} : {}),
    ...('sqlExecMs' in before ? {sqlExecMs: delta('sqlExecMs')} : {}),
    cpuMs: delta('cpuMs'), busyMs: delta('busyMs'), peakKiB: after.peakKiB,
    loopP99Ms: after.loopP99Ms, loopMaxMs: after.loopMaxMs, loopSamples: after.loopSamples}};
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

async function observeBrowser(page) {
  await page.addInitScript(() => {
    for (const event of ['click', 'input']) {
      addEventListener(event, () => {window['last' + event] = performance.timeOrigin + performance.now();}, true);
    }
    if (window !== top) return;
    let blockedMs = 0;
    const record = entries => {
      for (const entry of entries) blockedMs += Math.max(0, entry.duration - 50);
    };
    const observer = new PerformanceObserver(list => record(list.getEntries()));
    observer.observe({type: 'longtask', buffered: true});
    window.readBlockingTime = () => {
      record(observer.takeRecords());
      return blockedMs;
    };
  });
}

function browserLoad(page) {
  return page.evaluate(() => {
    if (!PerformanceObserver.supportedEntryTypes.includes('longtask')) throw Error('Long task observation required');
    const bytes = [...performance.getEntriesByType('resource'),
      ...performance.getEntriesByType('navigation')].reduce((n, item) => n + item.transferSize, 0);
    return {bytes, blockedMs: window.readBlockingTime()};
  });
}

export async function browserSession(api, code, browser) {
  const start = performance.now();
  const context = await browser.newContext({locale: 'de-DE', viewport: {width: 1366, height: 900}, serviceWorkers: 'block'});
  try {
    const page = await context.newPage();
    let requests = 0, writes = 0, reads = 0;
    page.on('request', item => {
      requests++;
      if (item.method() === 'PUT' && item.url().endsWith('/response')) writes++;
      if (item.method() === 'GET' && /\/test\/\d+\/unit\//.test(item.url())) reads++;
    });
    await observeBrowser(page);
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
    const signedIn = await page.evaluate(() => window.lastclick);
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
    const loginMs = await page.evaluate(start => performance.timeOrigin + performance.now() - start, signedIn);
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
    const {startTime, requestStart, responseEnd} = saved.request().timing();
    const queueMs = startTime - await input.evaluate(() => window.lastinput);
    await delay(350);
    await page.locator('[data-cy="unit-navigation-forward"]').click();
    await field('var1').waitFor({state: 'visible'});
    const nextMs = await fromClick();
    await delay(350);
    const restored = page.waitForResponse(item => item.request().method() === 'PATCH' &&
      /\/test\/\d+\/state$/.test(item.url()) && item.request().postDataJSON().some(
        entry => entry.key === 'CURRENT_UNIT_ID' && entry.content === 'UNIT.SAMPLE'));
    void restored.catch(() => {}); // Navigation itself may fail before the receipt.
    await page.locator('[data-cy="unit-navigation-backward"]').click();
    await input.waitFor({state: 'attached'});
    const backMs = await fromClick();
    assert.equal(await input.inputValue(), value);
    const {bytes, blockedMs} = await browserLoad(page);
    const sessionMs = performance.now() - start;
    // Keep teardown out of the interaction timings. Immediate close has its own test.
    const receipt = await restored;
    assert.equal(receipt.status(), 200);
    assert.equal(await receipt.finished(), null);
    return {code, value, coldMs, loginMs, startMs, pageMs, saveMs, nextMs, backMs, putMs: responseEnd - requestStart,
      requests, writes, reads, bytes, blockedMs, queueMs, sessionMs};
  } finally {await context.close();}
}

export async function sessions(api, codes, browser) {
  const trial = browser ? browserSession : httpSession;
  const {metrics, result} = await measure(api, () => Promise.all(codes.map(code => trial(api, code, browser))));
  // A parallel group is one observation. Keep individual timings for diagnosis.
  const timings = result.map(({code, value, ...times}) => times);
  const worst = Object.fromEntries(Object.keys(timings[0]).map(key => [key, Math.max(...timings.map(row => row[key]))]));
  // The slowest visible interaction ends a browser group. Waiting for the
  // final state receipt and releasing contexts are outside that duration.
  if (browser) metrics.ms = worst.sessionMs;
  metrics.sessionsPerSecond = codes.length * 1000 / metrics.ms;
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

/** Seeded actors are synthetic. Compare identities and order, never include the token or volatile times. */
export async function browserMonitor(api, browser) {
  const page = await browser.newPage({locale: 'de-DE', viewport: {width: 1366, height: 900}, serviceWorkers: 'block'});
  try {
    let requests = 0;
    page.on('request', () => requests++);
    await observeBrowser(page);
    await page.goto(api.base + '/app/group-monitor/' + group + '?ui=original');
    const submit = page.locator('[data-cy=login-user]');
    await page.locator('input[name=name]').fill('lab-test-group-monitor');
    await submit.click();
    await page.locator('input[name=password]').fill(login.password);
    await submit.click();
    const card = page.locator('[data-cy=gm-card-0]').getByRole('button', {name: 'Gruppen-Monitor Starten', exact: true});
    await card.waitFor();
    const column = page.locator('th[mat-sort-header="personLabel"]');
    const rows = page.locator('tc-test-session[data-test-id]');
    const {metrics, result} = await measure(api, async () => {
      const [reply] = await Promise.all([
        page.waitForResponse(item => item.url().endsWith('/monitor/group/' + group + '/test-sessions')),
        card.click()
      ]);
      assert.equal(reply.status(), 200);
      const data = await reply.json();
      assert.ok(data.length > 0);
      await rows.nth(data.length - 1).waitFor({state: 'attached'});
      return data;
    });
    const byId = new Map(result.map(row => [String(row.testId), row]));
    assert.equal(byId.size, result.length);
    assert.ok(result.every(row => Object.hasOwn(row, 'loginName') && Object.hasOwn(row, 'code')));
    const readOrder = async () => {
      const ids = await rows.evaluateAll(items => items.map(item => item.dataset.testId));
      assert.equal(ids.length, byId.size);
      assert.equal(new Set(ids).size, byId.size);
      return ids.map(id => {
        const {loginName, code, nameSuffix} = byId.get(id);
        return [loginName, code ?? '', nameSuffix ?? ''];
      });
    };
    const before = await readOrder();
    assert.equal(await column.getAttribute('aria-sort'), 'ascending');
    const startRequests = requests;
    const sort = async direction => {
      await column.click();
      await column.and(page.locator('[aria-sort=' + direction + ']')).waitFor();
      const elapsed = await page.evaluate(() => performance.timeOrigin + performance.now() - window.lastclick);
      return {elapsed, identities: await readOrder()};
    };
    const descending = await sort('descending');
    const cleared = await sort('none');
    const ascending = await sort('ascending');
    // The table ignores an empty direction and retains the most recent row order.
    assert.deepEqual(cleared.identities, descending.identities);
    assert.deepEqual(ascending.identities, before);
    for (const [direction, rows] of [[1, before], [-1, descending.identities]]) {
      const sorted = before.slice().sort(([a, x, u], [b, y, v]) =>
        a.localeCompare(b) * direction || x.localeCompare(y) || u.localeCompare(v));
      assert.deepEqual(rows, sorted, 'Monitor lost or reordered a participant');
    }
    const {bytes, blockedMs} = await browserLoad(page);
    return {metrics: {...metrics, requests, sortRequests: requests - startRequests, bytes, blockedMs,
      descendingMs: descending.elapsed, clearMs: cleared.elapsed, ascendingMs: ascending.elapsed},
      count: result.length, digest: sha256(Buffer.from(JSON.stringify([before, descending.identities])))};
  } finally {await page.close();}
}

// Compare the entire stable row outside the timing window. Local identifiers may
// differ across installations, but a Test and its participant must be unambiguous.
export function monitorSnapshot(rows) {
  const tests = new Set(), people = new Map(), actors = new Map(), snapshot = new Map();
  assert.ok(rows.length, 'Empty monitor');
  for (const {timestamp, testId, personId, ...row} of rows) {
    assert.ok(Number.isFinite(timestamp) && testId && personId && row.loginName && row.code);
    assert.ok(!tests.has(testId), 'Duplicate monitor test');
    tests.add(testId);
    const actor = JSON.stringify([row.groupName, row.loginName, row.code, row.nameSuffix]);
    const key = JSON.stringify([actor, row.bookletName]);
    assert.ok(!snapshot.has(key), 'Duplicate monitor participant and booklet');
    if (people.has(personId)) assert.equal(people.get(personId), actor);
    if (actors.has(actor)) assert.equal(actors.get(actor), personId);
    people.set(personId, actor);
    actors.set(actor, personId);
    snapshot.set(key, row);
  }
  return snapshot;
}

// The local identity checks in monitorSnapshot guarantee one row per key.
// Store the sorted reference once per pair and every difference before failing.
export async function compareMonitorRows(reference, candidate, save) {
  const rows = [], differences = [];
  for (const key of [...new Set([...reference.keys(), ...candidate.keys()])].sort()) {
    const before = reference.get(key), after = candidate.get(key);
    if (before) rows.push(before);
    if (!before || !after) {
      differences.push({key, field: 'row', reference: before ?? null, candidate: after ?? null});
      continue;
    }
    const fields = new Set([...Object.keys(before), ...Object.keys(after)]);
    for (const field of fields) {
      if (!isDeepStrictEqual(before[field], after[field])) {
        differences.push({key, field, reference: before[field], candidate: after[field]});
      }
    }
  }
  await save({rows, differences});
  assert.deepEqual(differences, [], 'Monitor participant or state mismatch');
}

export async function monitorSession(api) {
  const {token} = (await request(api, 'PUT', '/session/login', null, {name: 'lab-test-group-monitor', password: login.password})).json();
  const path = '/monitor/group/' + group;
  await request(api, 'GET', path, token);
  return async () => {
    const {metrics, result} = await measure(api, () => request(api, 'GET', path + '/test-sessions', token));
    const rows = result.json();
    return {metrics: {...metrics, bytes: result.bytes.length}, count: rows.length, snapshot: monitorSnapshot(rows)};
  };
}
