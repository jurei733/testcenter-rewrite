import assert from 'node:assert/strict';
import {systemCheckXml} from './native-system-check-fixture.mjs';

const replaceFile = async (request, workspace, token, fileName, xml) => {
  const form = new FormData();
  form.set('fileforvo', new Blob([xml], {type: 'application/xml'}), fileName);
  const response = await request(workspace + '/file', {method: 'POST', body: form, token});
  assert.equal(response.status, 201, await response.text());
  return response.status;
};

export async function proveSystemCheckMediaRelease({
  browser, appOrigin, settings, services, repository, setup, controlId, unitId, definition, request, disableMedia
}) {
  const checkId = settings.checkId;
  const workspace = '/workspace/' + settings.workspaceNumber;
  const path = workspace + '/sys-check/' + checkId;
  const controlPath = workspace + '/sys-check/' + controlId;
  const credentials = {username: 'owned-media-release-writer', password: 'Owned V06 writer password!'};
  await services.adminAuth.bootstrapAdminUser(credentials);
  const signIn = await request('/session/admin', {method: 'PUT', body: {name: credentials.username, password: credentials.password}});
  assert.equal(signIn.status, 200);
  const admin = await signIn.json();
  const grant = await request('/user/' + admin.id + '/workspaces', {
    method: 'PATCH', token: admin.token, body: {ws: [{id: Number(settings.workspaceNumber), role: 'RW'}]}
  });
  assert.equal(grant.status, 200);

  const context = await browser.newContext();
  try {
    await context.grantPermissions(['camera', 'microphone'], {origin: appOrigin});
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    const next = page.locator('#syscheck-next-step');
    const feedback = page.locator('#feedback');
    const notice = page.locator('#systemCheckMediaChanged');
    const save = page.locator('#saveSystemCheckReportButton');
    const frame = page.frameLocator('#originalSystemCheckUnit iframe');
    const measure = async device => {
      const results = frame.locator('#v06-results');
      await page.locator('[data-cy="page-navigation-6"] button:enabled').press('Space');
      await frame.locator('#v06-' + device).waitFor();
      assert.equal(await results.textContent(), '');
      await frame.locator('#v06-' + device).click();
      await results.filter({hasText: '"status":"sampled"'}).waitFor();
      const value = JSON.parse(await results.innerText());
      assert.deepEqual(Object.keys(value), [device]);
      await next.click();
      await feedback.waitFor();
      return value;
    };
    const waitForSave = () => page.waitForResponse(response =>
      new URL(response.url()).pathname === path + '/report' && response.request().method() === 'PUT');
    const readEvents = () => repository.listWorkspaceActivityEventsByWorkspace(setup.ids.tenantId, setup.ids.workspaceId);
    const reports = async () => (await readEvents()).filter(event => event.eventType === 'system_check_report_saved');
    const loadUnit = async (route, token) => {
      const response = await request(route + '/unit-and-player', {token});
      assert.equal(response.status, 200);
      return response.json();
    };

    await page.goto(appOrigin + '/app/native-start');
    await page.locator('[name="name"]').fill('r98-syscheck');
    await page.locator('[data-cy="login-user"]').click();
    await page.locator('[name="password"]').fill('owned-r98-theme-password');
    await page.locator('[data-cy="login-user"]').click();
    await page.locator('[data-cy="syscheck-' + checkId + '"]').click();
    await next.click();
    const token = await page.evaluate(() => localStorage.getItem('testcenter-native-monitor-session'));
    assert.ok(token);
    const write = (route, body, actor = token) => request(route + '/report', {method: 'PUT', body, token: actor});
    const body = (identity, value) => ({
      ...(identity === undefined ? {} : {mediaIdentity: identity}),
      responses: [{id: 'v06Media', content: JSON.stringify(value), ts: Date.now(), responseType: 'iqb-standard@1.3'}]
    });

    const first = await loadUnit(path, token);
    const original = await measure('camera');
    await feedback.fill('Questionnaire survives the media change');
    await page.reload();
    await feedback.waitFor();
    assert.equal(await feedback.inputValue(), 'Questionnaire survives the media change');
    assert.match(page.url(), /\/q$/u);
    assert.equal(await notice.count(), 0);

    const initialReport = body(first.mediaPlayer.identity, original);
    const originalSaved = await write(path, initialReport);
    assert.equal(originalSaved.status, 201);
    assert.equal(await originalSaved.text(), '');
    const originalSavedReport = (await reports()).find(event => event.details.report.checkId === checkId).details.report;
    const verifyRejection = async (name, operation, status) => {
      const before = await reports();
      const response = await operation();
      assert.equal(response.status, status, name);
      await response.text();
      assert.deepEqual(await reports(), before, name);
      return status;
    };

    const unitUpload = await replaceFile(request, workspace, admin.token, 'v06-unit.xml',
      systemCheckXml('Unit', '<Metadata><Id>' + unitId
        + '</Id><Label>V06 Unit replacement, same Definition and Player</Label></Metadata>'
        + '<DefinitionRef player="verona-player-simple-6.0">v06-media.htm</DefinitionRef>'));
    const second = await loadUnit(path, token);
    assert.equal(second.def, definition.toString('utf8'));
    assert.equal(first.def, second.def);
    assert.equal(first.player, second.player);
    assert.equal(first.mediaPlayer.url, second.mediaPlayer.url);
    assert.notEqual(first.mediaPlayer.identity, second.mediaPlayer.identity);

    const staleIdentity = await verifyRejection('old Unit identity', () => write(path, initialReport), 409);
    const missingIdentity = await verifyRejection('missing Unit identity', () => write(path, body(undefined, original)), 409);
    const wrongActor = await verifyRejection('non-Systemcheck actor', () => write(path, initialReport, setup.monitor.token), 403);
    await page.reload();
    await page.waitForURL('**/u');
    await notice.getByText('Bitte führen Sie die Prüfung erneut durch.').waitFor();
    await frame.locator('#player-info').waitFor();
    assert.ok(await notice.evaluate(element => {
      const {x, y, width, height} = element.getBoundingClientRect();
      return element.contains(document.elementFromPoint(x + width / 2, y + height / 2));
    }));
    assert.equal(await save.count(), 0);
    const newMeasurement = await measure('microphone');
    assert.equal(await feedback.inputValue(), 'Questionnaire survives the media change');
    await next.click();
    await page.waitForURL('**/r');
    await page.reload();
    await save.waitFor();
    assert.match(page.url(), /\/r$/u);
    assert.equal(await notice.count(), 0);
    const latestReport = body(second.mediaPlayer.identity, newMeasurement);
    const fresh = await write(path, latestReport);
    assert.equal(fresh.status, 201);
    const freshSavedReport = (await reports()).find(event => event.details.report.responses.some(
      part => part.content === latestReport.responses[0].content)).details.report;
    assert.equal(freshSavedReport.sourcePackageId, originalSavedReport.sourcePackageId);
    assert.deepEqual(freshSavedReport.responses, latestReport.responses);
    assert.equal(freshSavedReport.mediaIdentity, undefined);

    // The report is still open in Chrome while the media configuration is removed.
    await disableMedia();
    const demotedUnit = await loadUnit(path, token);
    assert.deepEqual(Object.keys(demotedUnit), ['player_id', 'def', 'player']);
    assert.equal(demotedUnit.def, second.def);
    const reportBeforeConflict = await reports();
    const conflict = waitForSave();
    await save.click();
    const rejected = await conflict;
    assert.equal(rejected.status(), 409);
    const submitted = rejected.request().postDataJSON();
    assert.equal(submitted.mediaIdentity, second.mediaPlayer.identity);
    assert.deepEqual(JSON.parse(submitted.responses.find(part => part.id === 'v06Media').content), newMeasurement);
    await notice.getByRole('button', {name: 'Systemcheck neu laden'}).waitFor();
    assert.equal(await save.isDisabled(), true);
    assert.equal(await page.locator('#globalConfirmationTitle').count(), 0);
    assert.deepEqual(await reports(), reportBeforeConflict);

    // Removing the Unit under the same SysCheck ID also replaces the package to
    // which an accepted report is attributed.
    const checkUpload = await replaceFile(request, workspace, admin.token, checkId.toLowerCase() + '.xml',
      systemCheckXml('SysCheck', '<Metadata><Id>' + checkId
        + '</Id><Label>V06 replacement without Unit</Label></Metadata><Config skipnetwork="true" savekey="owned-key">'
        + '<Q id="feedback" type="string" prompt="Synthetic feedback"/></Config>'));
    const removedIdentity = await verifyRejection('stale identity after removal', () => write(path, latestReport), 409);
    await notice.getByRole('button', {name: 'Systemcheck neu laden'}).click();
    await page.getByRole('heading', {name: 'Systemcheck: V06 replacement without Unit'}).waitFor();
    await save.waitFor();
    assert.match(page.url(), /\/r$/u);
    await notice.waitFor();
    const clean = waitForSave();
    await save.click();
    const cleanSave = await clean;
    assert.equal(cleanSave.status(), 201);
    assert.deepEqual(cleanSave.request().postDataJSON().responses, []);
    assert.equal(cleanSave.request().postDataJSON().mediaIdentity, undefined);
    await page.locator('#globalConfirmationTitle').waitFor();
    const events = await readEvents();
    const replacement = events.find(event => event.eventType === 'source_package_replaced' && event.subjectId === originalSavedReport.sourcePackageId);
    assert.ok(replacement);
    const cleanReport = (await reports()).find(event => event.details.report.sourcePackageId === replacement.details.replacementSourcePackageId).details.report;
    assert.equal(cleanReport.responses, '');
    assert.equal(cleanReport.questionnaire[0].value, 'Questionnaire survives the media change');

    const opaque = await loadUnit(controlPath, token);
    assert.deepEqual(Object.keys(opaque), ['player_id', 'def', 'player']);
    const ordinaryReport = {responses: [{id: 'v06Media', content: 'uninterpreted'}]};
    const opaqueSaved = await write(controlPath, ordinaryReport);
    assert.equal(opaqueSaved.status, 201);
    assert.equal(await opaqueSaved.text(), '');
    const opaqueStored = (await reports()).find(event => event.details.report.checkId === controlId).details.report;
    assert.deepEqual(opaqueStored.responses, ordinaryReport.responses);

    return {
      unitUpload, checkUpload, samePinnedBytesAcrossUnitReplacement: true,
      identities: {before: first.mediaPlayer.identity, after: second.mediaPlayer.identity},
      before: {restoredPath: '/q', camera: original.camera, saveStatus: originalSaved.status},
      after: {staleIdentity, missingIdentity, wrongActor, restoreFrom: '/q', returnedTo: '/u', notice: true,
        emptyPlayerBeforeFreshMeasurement: true, restoredPathWithFreshMeasurement: '/r',
        microphone: newMeasurement.microphone, saveStatus: fresh.status},
      afterMediaDisabled: {alreadyOpenReportStatus: rejected.status(), saveDisabled: true, persistedRows: 0},
      afterUnitRemoved: {removedIdentity, restoredPath: '/r', notice: true, saveStatus: cleanSave.status(),
        oldSourcePackageId: originalSavedReport.sourcePackageId, newSourcePackageId: cleanReport.sourcePackageId, storedResponses: cleanReport.responses},
      opaque: {wire: Object.keys(opaque), saveStatus: opaqueSaved.status, storedResponse: opaqueStored.responses[0]}
    };
  } finally {
    await context.close();
  }
}
