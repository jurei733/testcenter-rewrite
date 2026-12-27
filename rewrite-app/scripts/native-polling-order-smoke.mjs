import assert from 'node:assert/strict';

// Keep both real fetch calls pending at the new page. This controls their
// order even if a service worker owns the requests. Neither packet, response
// nor connection lease is supplied by the test.
export async function recoverPolling({page, url, test, first, session, pollingLog}) {
  await page.addInitScript(testPath => {
    if (self !== top) return;
    const send = window.fetch.bind(window);
    const order = {release:{}, completed:{}};
    window.__presenceOrder = order;
    window.fetch = async (target, options) => {
      const url = new URL(target instanceof Request ? target.url : target, location.href);
      const sendRequest = () => send(target, options);
      if (url.origin !== location.origin) return sendRequest();
      let kind;
      if (url.pathname === testPath + '/commands' && options?.method === 'GET') {
        kind = 'commands';
      } else if (url.pathname === testPath + '/state' && options?.method === 'PATCH' &&
        JSON.parse(options.body).some(row => row.key === 'CONNECTION' && row.content === 'POLLING')) {
        kind = 'state';
      }
      if (!kind || order.release[kind]) return sendRequest();
      await new Promise(resolve => { order.release[kind] = resolve; });
      const response = await sendRequest();
      const receipt = response.headers.get('x-native-state-result');
      order.completed[kind] = {status:response.status, confirmed:receipt && JSON.parse(receipt).pollingConfirmed === true};
      return response;
    };
  }, test);

  const before = pollingLog();
  await page.bringToFront();
  await page.goto(url, {waitUntil:'domcontentloaded'});
  await page.waitForFunction(() => {
    const order = window.__presenceOrder;
    return !!(order?.release.commands && order.release.state);
  });
  const deliver = async kind => {
    await page.evaluate(key => window.__presenceOrder.release[key](), kind);
    await page.waitForFunction(key => !!window.__presenceOrder.completed[key], kind);
    const result = await page.evaluate(key => window.__presenceOrder.completed[key], kind);
    assert.equal(result.status, 200);
    if (kind === 'state') assert.equal(result.confirmed, first === 'commands');
  };
  await deliver(first);
  assert.equal((await session()).testState.CONNECTION, 'POLLING');
  await deliver(first === 'state' ? 'commands' : 'state');
  // When the page has already announced POLLING the server must not add
  // a second transition. A poll that actually recovers LOST logs time zero.
  const after = pollingLog();
  assert.deepEqual(after, first === 'commands' ? [...before, 0] : before);
  return {first, serverTransitions:after.length - before.length};
}
