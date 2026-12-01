import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { launchOwnedNativeParticipant, nativeBrowserReply, nativeFixtureXml, withOwnedNativeParticipantBrowser } from './native-participant-browser-fixture.mjs';

const tenantKey = 'owned-activation-roster';
const workspaceKey = 'owned';
const scope = { tenantKey, workspaceKey };
const workspace = `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}`;
const operator = 'owned-activation-admin';
const login = 'owned-activation-participant';
const group = 'owned-activation-group';
const booklet = 'OWNED.ACTIVE';
const replacementBooklet = 'OWNED.REPLACEMENT';
const unit = 'OWNED.UNIT';
let replacementId;

await withOwnedNativeParticipantBrowser({
  scenario: 'native-activation-roster',
  async seed({ services, password }) {
    await services.adminAuth.bootstrapAdminUser({ username: operator, password });
    await services.platform.createTenant({ tenantKey, displayName: 'Owned activation' });
    await services.platform.createWorkspace({ ...scope, displayName: 'Eigener Arbeitsbereich' });
    const upload = (fileName, sourceDocument, mediaType = 'application/xml') =>
      services.contentIntake.uploadWorkspaceFile({ ...scope, fileName, sourceDocument, mediaType });
    const metadata = JSON.stringify({
      $schema: 'https://raw.githubusercontent.com/verona-interfaces/metadata/master/verona-module-metadata.json',
      id: 'owned-activation-player', version: '6.0.4', specVersion: '6.0', metadataVersion: '2.0', type: 'player',
      name: [{ lang: 'de', value: 'Eigener Player' }]
    });
    const player = `<!doctype html><script type="application/ld+json">${metadata}</script><main>Eigene Aufgabe</main><script>
      addEventListener('message', event => {
        if (event.source === parent && event.data?.type === 'vopStartCommand') document.querySelector('main').textContent = 'Aufgabe ist gestartet';
      });
      parent.postMessage({type:'vopReadyNotification',metadata:{specVersion:'6.0'}}, '*');
    </script>`;
    await upload('owned-activation-player-6.0.html', player, 'text/html');
    await upload('owned-unit.xml', nativeFixtureXml('Unit', 'unit-xml/17.6',
      `<Metadata><Id>${unit}</Id><Label>Eigene Aufgabe</Label></Metadata><Definition player="owned-activation-player@6.0.4">Aufgabe</Definition>`));
    const initial = await upload('owned-active.xml', nativeFixtureXml('Booklet', 'testcenter-booklet-xml/18.0',
      `<Metadata><Id>${booklet}</Id><Label>Aktives Testheft</Label></Metadata>` +
      '<BookletConfig><Config key="toolbar_show_unit_list">TRUE</Config><Config key="lock_test_on_termination">ON</Config></BookletConfig>' +
      `<Units><Unit id="${unit}" label="Eigene Aufgabe"/></Units>`));
    assert.equal(initial.workspaceAvailability.status, 'available');
    const roster = await upload('owned-roster.xml', nativeFixtureXml('Testtakers', 'testcenter-testtaker-xml/18.0', '<Metadata/>' +
      `<Group id="${group}" label="Eigene Gruppe"><Login name="${login}" pw="${password}" mode="run-hot-return"><Booklet>${booklet}</Booklet></Login></Group>`));
    assert.equal(roster.participantRosterImport.importedCount, 1);

    const source = await services.contentIntake.createSourcePackage({ ...scope, fileName: 'owned-candidate.json', mediaType: 'application/json',
      sourceDocument: JSON.stringify({ booklets: [{ bookletKey: replacementBooklet, displayLabel: 'Anderes Testheft',
        unitEntries: [{ unitKey: 'replacement-unit', displayLabel: 'Andere Aufgabe' }] }] }) });
    const imported = await services.createImportJobWithRelease({ ...scope, sourcePackageId: source.sourcePackageId });
    assert.equal(imported.importJob.status, 'completed', JSON.stringify(imported.importJob.diagnostics));
    replacementId = imported.stagedContentRelease.contentReleaseId;
  },
  async run({ browser, base, password, output, read }) {
    const signed = await fetch(base + '/api/v1/admin/auth/sign-in', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: operator, password }) });
    assert.equal(signed.status, 200);
    const { sessionToken } = await signed.json();
    const releasePath = `${workspace}/content-releases/${replacementId}`;
    const readinessPath = releasePath + '/activation-readiness';
    const request = async (path, status, body) => {
      const response = await fetch(base + path, { method: body === undefined ? 'GET' : 'POST', headers: { Authorization: 'Bearer ' + sessionToken,
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
      assert.equal(response.status, status, path);
      return response.json();
    };
    assert.equal((await fetch(base + readinessPath)).status, 401);
    const readiness = () => request(readinessPath, 200).then(result => result.activationReadiness);
    const before = await readiness();
    assert.ok(before.activeContentReleaseId && before.activeContentReleaseId !== replacementId);
    assert.equal(before.canActivate, true);
    assert.deepEqual(before.blockingOpenRuns, []);
    assert.deepEqual(before.contentRelease.runtimeSnapshot.bookletEntries.map(entry => entry.bookletKey), [replacementBooklet]);
    const [warning] = before.participantRosterWarnings;
    assert.equal(before.participantRosterWarnings.length, 1);
    assert.deepEqual([warning.loginKey, warning.groupKey, warning.bookletKey], [login, group, booklet]);
    assert.deepEqual(warning.validationWarnings, [{ code: 'booklet_not_found_in_active_release',
      message: `Booklet '${booklet}' is not part of the active content release.` }]);
    assert.equal(Object.hasOwn(warning, 'password'), false);

    const page = await browser.newPage({ viewport: { width: 1280, height: 844 }, locale: 'de-DE' });
    const errors = [];
    page.on('pageerror', error => errors.push(String(error)));
    const { id, token } = await launchOwnedNativeParticipant(page, base, login, password, booklet);
    await page.frameLocator('iframe.unitHost').getByText('Aufgabe ist gestartet', { exact: true }).waitFor();
    const running = await readiness();
    assert.equal(running.activeContentReleaseId, before.activeContentReleaseId);
    assert.equal(running.canActivate, false);
    assert.equal(running.blockingOpenRuns.length, 1);
    const [openRun] = running.blockingOpenRuns;
    assert.deepEqual([openRun.loginKey, openRun.groupKey, openRun.bookletKey], [login, group, booklet]);
    assert.deepEqual(running.participantRosterWarnings, before.participantRosterWarnings);
    const rejected = await request(releasePath + '/activate', 409, { activatedByActorId: 'owned-activation-check' });
    assert.equal(rejected.error, 'active_content_release_has_open_runs');
    const unchanged = await readiness();
    assert.equal(unchanged.activeContentReleaseId, before.activeContentReleaseId);
    assert.deepEqual(unchanged.participantRosterWarnings, before.participantRosterWarnings);
    assert.equal((await read('/test/' + id, token)).laststate.CONTROLLER, 'RUNNING');
    await page.screenshot({ path: join(output, 'owned-active-booklet.png') });

    const lock = nativeBrowserReply(page, 'PATCH', '/test/' + id + '/lock');
    await page.locator('[data-cy="unit-menu"]').click();
    await page.locator('[data-cy="endTest"]').click();
    assert.equal((await lock).status(), 200);
    const finishedCard = page.locator('[data-cy="booklet-' + booklet + '"]');
    await finishedCard.getByText('Fertig', { exact: true }).waitFor();
    assert.equal(await finishedCard.getByRole('button').isDisabled(), true);
    await read('/test/' + id, token, 423);
    // Lock-on-termination retains a run that a monitor can reopen. It stays
    // part of release protection even though the participant sees Fertig.
    const locked = await readiness();
    assert.equal(locked.canActivate, false);
    assert.equal(locked.activeContentReleaseId, before.activeContentReleaseId);
    assert.deepEqual(locked.blockingOpenRuns.map(run => [run.testRunId, run.locked]), [[openRun.testRunId, true]]);
    assert.deepEqual(locked.participantRosterWarnings, before.participantRosterWarnings);
    const stillBlocked = await request(releasePath + '/activate', 409, { activatedByActorId: 'owned-activation-check' });
    assert.equal(stillBlocked.error, rejected.error);
    assert.deepEqual(errors, []);
    await writeFile(join(output, 'result.json'), JSON.stringify({ browser: browser.version(), passed: true,
      warning: warning.validationWarnings, participant: [login, group, booklet], canActivateBeforeRun: before.canActivate,
      canActivateDuringRun: running.canActivate, rejected: rejected.error, canActivateAfterLock: locked.canActivate, errors }, null, 2) + '\n');
    console.log('native_activation_roster=exact-warning,scoped-native-player,blocked-activation,locked-run-protection:passed');
  }
});
