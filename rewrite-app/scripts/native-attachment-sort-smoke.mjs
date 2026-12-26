import assert from 'node:assert/strict';
import {onWire, pathFor} from './native-attachment-smoke-fixture.mjs';
import {raceWithSmokeDeadline, waitForViewportPaint} from './smoke-deadline.mjs';
import {createSmokeRouteFailureGate} from './smoke-route-failure-gate.mjs';

const filePath = row => pathFor(row, 'file') + '/' + encodeURIComponent(row.attachmentFileIds[0]);

/** Use two different, identifiable images for the same variable in one group. */
export async function checkSortedAttachments(page, {base, seed, native, multipart, rows, signIn, photos, downloadFile, mark}) {
  const target = {
    tenant: 'demo-tenant', workspace: 'ordered-attachments', group: 'experimental-attachment-order',
    label: 'Reihenfolge', person: 'attach-order-b', peers: ['attach-order-a'], login: 'attach-order-manager'
  };
  await seed([target]);
  const imageRows = async () => (await rows(target)).filter(row => row.variableId === 'own-photo');
  const originals = await imageRows();
  assert.equal(originals.length, 2);
  assert.notDeepEqual(photos[0], photos[1]);
  const byPerson = new Map();
  for (const [index, row] of originals.entries()) {
    const photo = photos[index];
    await native(pathFor(row, 'file'), target.token, {
      method: 'POST', status: 201, body: multipart(photo, 'Bild-' + index + '.png')
    });
    byPerson.set(row.personLabel, {photo, name: 'Bild-' + index + '.png'});
  }
  assert.equal(byPerson.size, 2);
  await page.goto(base + '/app/native-start/login', {waitUntil: 'domcontentloaded'});
  target.token = await signIn(page, target);
  const loaded = onWire(page, 'GET', '/attachments/list');
  await page.getByRole('button', {name: /Anhänge verwalten/iu}).click();
  assert.equal((await loaded).status(), 200);
  const view = page.locator('app-native-attachment-overview');
  const table = view.locator('tr[mat-row]');
  const sidebar = view.locator('mat-sidenav');
  const preview = sidebar.locator('img.preview');
  const download = sidebar.getByRole('link', {name: 'Datei herunterladen'});
  const remove = sidebar.getByRole('button', {name: /Anhang löschen/iu});
  const header = view.locator('th.mat-column-personLabel');
  const rowFor = item => table.filter({has: page.getByText(item.variableId, {exact: true})})
    .filter({has: page.getByRole('button', {name: item.personLabel, exact: true})});
  const select = async row => {
    await row.locator('.attachment-person').click();
    await row.and(page.locator('[aria-selected="true"]')).waitFor();
    assert.equal(await table.and(page.locator('[aria-selected="true"]')).count(), 1);
    const detail = key => sidebar.locator('tr').filter({hasText: key}).locator('td').last().innerText();
    assert.equal(await detail('Testperson:'), await row.locator('.attachment-person').innerText());
    assert.equal(await detail('Variable:'), await row.locator('.mat-column-variableId').innerText());
  };
  const checkSelected = async expected => {
    if (!expected) {
      await sidebar.getByText('Dieser Anhang muss noch hinzugefügt werden.', {exact: true}).waitFor();
      for (const control of [preview, download, remove]) assert.equal(await control.count(), 0);
      return;
    }
    // On a file change the old Blob URL is revoked immediately. Wait for
    // the new preview and its matching link before reading the image bytes.
    await download.and(page.locator('[download="' + expected.name + '"]')).waitFor();
    await preview.waitFor();
    const bytes = await preview.evaluate(async image => {
      await image.decode();
      return Array.from(new Uint8Array(await (await fetch(image.src)).arrayBuffer()));
    });
    assert.deepEqual(Buffer.from(bytes), expected.photo);
    assert.equal(await download.getAttribute('download'), expected.name);
    await remove.waitFor();
  };
  await table.nth(5).waitFor();
  const labels = [...byPerson.keys()].sort();
  for (const order of ['ascending', 'descending']) {
    await header.click();
    await header.and(page.locator('[aria-sort="' + order + '"]')).waitFor();
    const names = order === 'ascending' ? labels : labels.toReversed();
    assert.deepEqual(await table.locator('.attachment-person').allTextContents(), names.flatMap(name => Array(3).fill(name)));
    for (const row of await table.all()) {
      await select(row);
      const photo = (await row.locator('.mat-column-variableId').innerText()) === 'own-photo';
      await checkSelected(photo ? byPerson.get(await row.locator('.attachment-person').innerText()) : undefined);
    }
  }
  mark('person-sort-binds-details-and-displayed-bytes-in-both-directions');

  const items = await imageRows();
  assert.ok(items.every(item => item.attachmentFileIds.length === 1));
  const [first, second] = items.toSorted((a, b) => a.personLabel.localeCompare(b.personLabel));
  const deletedRow = rowFor(first);
  await select(deletedRow);
  await checkSelected(byPerson.get(first.personLabel));
  const requests = [];
  page.on('request', request => {
    if (new URL(request.url()).pathname === filePath(first)) requests.push(request.method());
  });
  const held = Promise.withResolvers(), release = Promise.withResolvers();
  const gate = createSmokeRouteFailureGate();
  const matchList = url => url.pathname === '/attachments/list';
  const handler = gate.wrap('held-list-after-attachment-delete', async route => {
    const response = await route.fetch();
    try {
      assert.equal(response.status(), 200);
      held.resolve();
      await release.promise;
      await route.fulfill({response});
    } finally { await response.dispose(); }
  });
  let primary;
  await page.route(matchList, handler);
  try {
    const deleted = onWire(page, 'DELETE', filePath(first));
    await remove.click();
    assert.equal((await deleted).status(), 200);
    await raceWithSmokeDeadline(held.promise, 10000, () => { throw Error('Expected list after deleting sorted image.'); });
    // Reopen the very same row while the application still awaits the new list.
    await select(deletedRow);
    const countWhilePending = await deletedRow.locator('.mat-column-status span').innerText();
    release.resolve();
    await page.getByText('Anhang gelöscht!', {exact: true}).waitFor();
    assert.deepEqual(requests, ['DELETE']);
    assert.equal(countWhilePending, '0');
    await checkSelected(undefined);
    assert.equal(await view.getByRole('alert').count(), 0);
  } catch (error) { primary = error; }
  finally {
    gate.beginCleanup();
    release.resolve();
    await gate.settle();
    await page.unroute(matchList, handler);
  }
  const failure = gate.failure(primary);
  if (failure) throw failure;
  await native(filePath(first), target.token, {status: 404});
  const retained = await native(filePath(second), target.token);
  assert.deepEqual(Buffer.from(await retained.arrayBuffer()), byPerson.get(second.personLabel).photo);
  await select(rowFor(second));
  await checkSelected(byPerson.get(second.personLabel));
  mark('sorted-delete-retires-removed-file-before-refresh-and-preserves-peer');

  // A failed preview must not leave the previous file visible or deletable.
  await select(deletedRow);
  const reject = route => route.fulfill({status: 503, body: ''});
  await page.route(url => url.pathname === filePath(second), reject, {times: 1});
  await select(rowFor(second));
  await sidebar.getByRole('alert').waitFor();
  assert.equal(await remove.isDisabled(), true);
  assert.equal(await download.count(), 0);
  assert.equal(await preview.count(), 0);
  await sidebar.getByRole('button', {name: 'Vorschau erneut laden'}).click();
  await checkSelected(byPerson.get(second.personLabel));
  assert.equal(await remove.isEnabled(), true);
  assert.equal(await sidebar.getByRole('alert').count(), 0);
  mark('failed-preview-disables-delete-until-correct-bytes-return');

  // The write succeeds. Only the subsequent list read fails.
  await page.route(matchList, reject, {times: 1});
  const removed = onWire(page, 'DELETE', filePath(second));
  await remove.click();
  assert.equal((await removed).status(), 200);
  const retry = view.getByRole('button', {name: 'Liste erneut laden'});
  await retry.waitFor();
  await select(rowFor(second));
  await checkSelected(undefined);
  assert.equal(await rowFor(second).locator('.mat-column-status span').innerText(), '0');
  await native(filePath(second), target.token, {status: 404});
  assert.ok((await imageRows()).every(row => row.attachmentFileIds.length === 0));
  // A new upload while the old list is open must rebind the active row on retry.
  const fresh = {photo: byPerson.get(first.personLabel).photo, name: 'Ersatz.png'};
  await native(pathFor(second, 'file'), target.token, {
    method: 'POST', status: 201, body: multipart(fresh.photo, fresh.name)
  });
  const reloaded = onWire(page, 'GET', '/attachments/list');
  await retry.click();
  assert.equal((await reloaded).status(), 200);
  await checkSelected(fresh);
  assert.equal(await view.getByRole('alert').count(), 0);
  assert.equal(await rowFor(second).getAttribute('aria-selected'), 'true');
  assert.equal(await rowFor(second).locator('.mat-column-status span').innerText(), '1');
  assert.equal(await deletedRow.locator('.mat-column-status span').innerText(), '0');
  assert.equal(await header.getAttribute('aria-sort'), 'descending');
  mark('failed-refresh-retains-confirmed-delete-and-rebinds-new-file-on-retry');

  // Use the now empty first row. Keep the replacement in the second row
  // as an independent check that navigation and deletion stay in scope.
  const sequence = photos.map((photo, index) => ({photo, name: 'Seite-' + index + '.png'}));
  assert.equal(sequence.length, 3);
  for (const {photo, name} of sequence) {
    await native(pathFor(first, 'file'), target.token, {method: 'POST', status: 201, body: multipart(photo, name)});
  }
  const currentRow = async () => (await imageRows()).find(item => item.attachmentId === first.attachmentId);
  const ids = (await currentRow()).attachmentFileIds;
  assert.equal(ids.length, 3);
  assert.equal(new Set(ids).size, 3);
  const path = index => pathFor(first, 'file') + '/' + encodeURIComponent(ids[index]);
  // Derive the order from the server. Nothing here depends on the IDs
  // sorting the same way when two images share a timestamp.
  const ordered = [];
  for (const index of ids.keys()) {
    const response = await native(path(index), target.token);
    const bytes = Buffer.from(await response.arrayBuffer());
    const match = sequence.find(file => file.photo.equals(bytes));
    assert.ok(match);
    ordered.push(match);
  }
  assert.equal(new Set(ordered).size, 3);
  await page.reload({waitUntil: 'domcontentloaded'});
  await select(rowFor(first));
  await checkSelected(ordered[0]);
  mark('back-to-back-uploads-preserve-all-three-images-after-reload');

  const next = sidebar.getByRole('button', {name: 'Next instance from this image-attachment'});
  const previous = sidebar.getByRole('button', {name: 'Previous instance from this image-attachment'});
  await checkLatePreview(page, path(1), ordered[1].photo, async held => {
    await next.click();
    await held.waitForArrival();
    await sidebar.getByText('2 / 3', {exact: true}).waitFor();
    assert.ok(await remove.isDisabled());
    assert.equal(await download.count(), 0);
    assert.equal(await preview.count(), 0);
    await next.click();
    await checkSelected(ordered[2]);
    await held.deliver();
    await sidebar.getByText('3 / 3', {exact: true}).waitFor();
    await checkSelected(ordered[2]);
    await downloadFile(page, ordered[2].photo, ordered[2].name);
    assert.ok(await remove.isEnabled());
  });
  mark('late-middle-image-cannot-replace-third-preview-or-enable-delete-while-loading');

  await previous.click();
  await checkSelected(ordered[1]);
  await downloadFile(page, ordered[1].photo, ordered[1].name);
  const middle = onWire(page, 'DELETE', path(1));
  const refreshed = onWire(page, 'GET', '/attachments/list');
  await remove.click();
  assert.equal((await middle).status(), 200);
  assert.equal((await refreshed).status(), 200);
  assert.deepEqual((await currentRow()).attachmentFileIds, [ids[0], ids[2]]);
  await native(path(1), target.token, {status: 404});
  await page.reload({waitUntil: 'domcontentloaded'});
  await select(rowFor(first));
  await checkSelected(ordered[0]);
  await next.click();
  await checkSelected(ordered[2]);
  await select(rowFor(second));
  await checkSelected(fresh);
  mark('middle-file-delete-keeps-both-neighbours-and-peer-after-reload');
}

async function checkLatePreview(page, path, expected, exercise) {
  const arrived = Promise.withResolvers(), release = Promise.withResolvers();
  const gate = createSmokeRouteFailureGate();
  const match = url => url.pathname === path;
  const handler = gate.wrap('held-middle-preview', async route => {
    const response = await route.fetch();
    try {
      assert.equal(response.status(), 200);
      assert.deepEqual(await response.body(), expected);
      arrived.resolve();
      await release.promise;
      await route.fulfill({response});
    } finally { await response.dispose(); }
  });
  let primary;
  await page.route(match, handler);
  try {
    const received = onWire(page, 'GET', path);
    await exercise({
      waitForArrival: () => raceWithSmokeDeadline(arrived.promise, 10000, () => { throw Error('Expected the middle preview.'); }),
      async deliver() {
        release.resolve();
        assert.equal(await (await received).finished(), null);
        await waitForViewportPaint(page);
      }
    });
  } catch (error) { primary = error; }
  finally {
    gate.beginCleanup();
    release.resolve();
    await gate.settle();
    await page.unroute(match, handler);
  }
  const failure = gate.failure(primary);
  if (failure) throw failure;
}
