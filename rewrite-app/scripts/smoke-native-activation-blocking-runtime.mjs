import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {launchOwnedNativeParticipant, nativeBrowserReply, nativeFixtureXml as xml,
  withOwnedNativeParticipantBrowser} from './native-participant-browser-fixture.mjs';

const tenantKey = 'owned-activation-monitor';
const workspaceKey = 'owned';
const scope = {tenantKey, workspaceKey};
const workspace = `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}`;
const operator = 'owned-activation-operator';
const blocker = 'owned-blocker';
const decoy = 'owned-decoy';
const group = 'OWNED.BLOCKERS';
const foreignGroup = 'OWNED.FOREIGN';
const monitorLogin = 'owned-monitor';
const foreignLogin = 'owned-foreign-monitor';
const booklet = 'OWNED.ACTIVE';
const unit = 'OWNED.UNIT';
const replacementBooklet = 'OWNED.REPLACEMENT';
const playerKey = 'owned-activation-player';
let replacementId;

function nativeIdentity(sqliteFile, number) {
  const db = new DatabaseSync(sqliteFile, {readOnly: true});
  try {
    db.exec('PRAGMA busy_timeout=1000');
    const identity = db.prepare(`SELECT test_run_id AS testRunId, participant_session_id AS participantSessionId,
      content_release_id AS contentReleaseId FROM original_test_numbers WHERE test_number = ?`).get(number);
    assert.ok(identity, 'Native Test must retain its exact canonical run and session');
    return {...identity};
  } finally {db.close();}
}

async function seed({services, password}) {
  await services.adminAuth.bootstrapAdminUser({username: operator, password});
  await services.platform.createTenant({tenantKey, displayName: 'Owned activation'});
  await services.platform.createWorkspace({...scope, displayName: 'Owned activation workspace'});
  const upload = (fileName, sourceDocument, mediaType = 'application/xml') =>
    services.contentIntake.uploadWorkspaceFile({...scope, fileName, sourceDocument, mediaType});
  const metadata = JSON.stringify({
    $schema: 'https://raw.githubusercontent.com/verona-interfaces/metadata/master/verona-module-metadata.json',
    id: playerKey, version: '6.0.4', specVersion: '6.0', metadataVersion: '2.0', type: 'player',
    name: [{lang: 'de', value: 'Eigener Player'}]
  });
  const player = `<!doctype html><script type="application/ld+json">${metadata}</script><main>Eigene Aufgabe</main><script>
    addEventListener('message', event => {
      if (event.source === parent && event.data?.type === 'vopStartCommand') document.querySelector('main').textContent = 'Aufgabe ist gestartet';
    });
    parent.postMessage({type:'vopReadyNotification',metadata:{specVersion:'6.0'}}, '*');
  </script>`;
  await upload(playerKey + '-6.0.html', player, 'text/html');
  await upload('owned-unit.xml', xml('Unit', 'unit-xml/17.6',
    `<Metadata><Id>${unit}</Id><Label>Eigene Aufgabe</Label></Metadata><Definition player="${playerKey}@6.0.4">Aufgabe</Definition>`));
  const active = await upload('owned-active.xml', xml('Booklet', 'testcenter-booklet-xml/18.0',
    `<Metadata><Id>${booklet}</Id><Label>Aktives Testheft</Label></Metadata><Units><Unit id="${unit}" label="Eigene Aufgabe"/></Units>`));
  assert.equal(active.workspaceAvailability.status, 'available');
  const participant = name => `<Login name="${name}" pw="${password}" mode="run-hot-return"><Booklet>${booklet}</Booklet></Login>`;
  const monitor = name => `<Login name="${name}" pw="${password}" mode="monitor-group"><Profile id="full"/></Login>`;
  await upload('owned-roster.xml', xml('Testtakers', 'testcenter-testtaker-xml/18.0',
    '<Metadata/><Profiles><GroupMonitor><Profile id="full" label="Vollständig" view="full" groupColumn="show" bookletColumn="show" unitColumn="show"/></GroupMonitor></Profiles>' +
    `<Group id="${group}" label="Eigene Gruppe">${participant(blocker)}${participant(decoy)}${monitor(monitorLogin)}</Group>` +
    `<Group id="${foreignGroup}" label="Fremde Gruppe">${monitor(foreignLogin)}</Group>`));
  const source = await services.contentIntake.createSourcePackage({...scope, fileName: 'owned-candidate.json', mediaType: 'application/json',
    sourceDocument: JSON.stringify({booklets: [{bookletKey: replacementBooklet, displayLabel: 'Anderes Testheft',
      unitEntries: [{unitKey: 'replacement-unit', displayLabel: 'Andere Aufgabe'}]}]})});
  const imported = await services.createImportJobWithRelease({...scope, sourcePackageId: source.sourcePackageId});
  assert.equal(imported.importJob.status, 'completed', JSON.stringify(imported.importJob.diagnostics));
  replacementId = imported.stagedContentRelease.contentReleaseId;
}

await withOwnedNativeParticipantBrowser({scenario: 'native-activation-blocking-runtime', seed,
  async run({browser, base, password, output, sqliteFile, read}) {
    const errors = [];
    const page = async () => {
      const tab = await browser.newPage({viewport: {width: 1280, height: 844}, locale: 'de-DE'});
      tab.setDefaultTimeout(15000);
      tab.on('pageerror', error => errors.push(String(error)));
      return tab;
    };
    const start = async (tab, login) => {
      const actor = await launchOwnedNativeParticipant(tab, base, login, password, booklet);
      await tab.frameLocator('iframe.unitHost').getByText('Aufgabe ist gestartet', {exact: true}).waitFor();
      await tab.waitForURL(new RegExp(`/native-test/${actor.id}/u/1(?:\\?|$)`));
      return {...actor, ...nativeIdentity(sqliteFile, actor.id), bookmark: tab.url()};
    };
    const ownerPage = await page();
    const owner = await start(ownerPage, blocker);
    const otherPage = await page();
    const other = await start(otherPage, decoy);
    assert.notEqual(owner.id, other.id);
    assert.notEqual(owner.testRunId, other.testRunId);
    assert.notEqual(owner.participantSessionId, other.participantSessionId);

    const signed = await fetch(base + '/api/v1/admin/auth/sign-in', {method: 'POST', headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({username: operator, password})});
    assert.equal(signed.status, 200);
    const {sessionToken} = await signed.json();
    const releasePath = `${workspace}/content-releases/${replacementId}`;
    const request = async (path, status, token, body) => {
      const response = await fetch(base + path, {method: body === undefined ? 'GET' : 'POST', headers: {
        ...(token ? {Authorization: 'Bearer ' + token} : {}), ...(body === undefined ? {} : {'Content-Type': 'application/json'})
      }, ...(body === undefined ? {} : {body: JSON.stringify(body)})});
      assert.equal(response.status, status, path);
      return response.json();
    };
    await request(releasePath + '/activation-readiness', 401);
    const readiness = () => request(releasePath + '/activation-readiness', 200, sessionToken).then(value => value.activationReadiness);
    const before = await readiness();
    assert.equal(before.activeContentReleaseId, owner.contentReleaseId);
    assert.equal(before.canActivate, false);
    assert.deepEqual(before.blockingOpenRuns.map(run => run.testRunId).sort(), [owner.testRunId, other.testRunId].sort());
    const target = before.blockingOpenRuns.find(run => run.testRunId === owner.testRunId);
    assert.deepEqual([target.participantSessionId, target.loginKey, target.groupKey, target.bookletKey],
      [owner.participantSessionId, blocker, group, booklet]);

    const monitorSignIn = async (tab, login, scope) => {
      await tab.goto(base + '/app/group-monitor/' + scope + '?ui=original');
      await tab.locator('input[name=name]').fill(login);
      const submit = tab.locator('[data-cy=login-user]');
      await submit.click();
      await tab.locator('input[name=password]').fill(password);
      const accepted = nativeBrowserReply(tab, 'PUT', path => path === '/session/login' || path === '/session', 200);
      await submit.click();
      const identity = await (await accepted).json();
      assert.equal(identity.loginName, login);
      return identity.token;
    };
    const monitorPage = await page();
    const monitorToken = await monitorSignIn(monitorPage, monitorLogin, group);
    const listPath = '/monitor/group/' + group + '/test-sessions';
    const snapshot = nativeBrowserReply(monitorPage, 'GET', listPath, 200);
    await monitorPage.locator('[data-cy=gm-card-0]').getByRole('button', {name: 'Gruppen-Monitor Starten', exact: true}).click();
    await monitorPage.waitForURL(new RegExp(`/group-monitor/${group}/full(?:\\?|$)`));
    const list = await (await snapshot).json();
    assert.deepEqual(list.map(row => String(row.testId)).sort(), [owner.id, other.id].sort());
    const row = id => monitorPage.locator('tc-test-session[data-test-id="' + id + '"]');
    const ownerRow = row(owner.id);
    const otherRow = row(other.id);
    await ownerRow.locator('.user').getByText(blocker, {exact: true}).waitFor();
    await ownerRow.locator('.group').getByText('Eigene Gruppe', {exact: true}).waitFor();
    await ownerRow.locator('.booklet').getByText('Aktives Testheft', {exact: true}).waitFor();
    await ownerRow.locator('.current-unit').getByText(unit, {exact: true}).waitFor();
    await otherRow.locator('.user').getByText(decoy, {exact: true}).waitFor();
    const toggle = monitorPage.locator('[data-cy=GM_control_all_tests]').getByRole('switch');
    if (await toggle.getAttribute('aria-checked') === 'true') await toggle.click();
    const selected = ownerRow.getByRole('checkbox');
    const unselected = otherRow.getByRole('checkbox');
    assert.equal(await unselected.isChecked(), false);
    await selected.check();
    assert.equal(await selected.isChecked(), true);
    const produced = nativeBrowserReply(monitorPage, 'PUT', '/monitor/command');
    const acknowledged = nativeBrowserReply(ownerPage, 'PATCH', path => path.startsWith('/test/' + owner.id + '/command/') && path.endsWith('/executed'));
    await monitorPage.locator('[data-cy=GM_pause_button]').click();
    const pause = await produced;
    assert.equal(pause.status(), 201);
    assert.equal(await pause.request().headerValue('authtoken'), monitorToken);
    const payload = pause.request().postDataJSON();
    assert.equal(payload.keyword, 'pause');
    assert.deepEqual(payload.testIds.map(String), [owner.id]);
    assert.equal((await acknowledged).status(), 200);
    await monitorPage.locator('tc-test-session.paused[data-test-id="' + owner.id + '"]').waitFor();
    assert.equal(await selected.isChecked(), true);
    assert.equal(await unselected.isChecked(), false);
    assert.equal((await read('/test/' + owner.id, owner.token)).laststate.CONTROLLER, 'PAUSED');
    assert.equal((await read('/test/' + other.id, other.token)).laststate.CONTROLLER, 'RUNNING');

    const rejected = await request(releasePath + '/activate', 409, sessionToken, {activatedByActorId: operator});
    assert.equal(rejected.error, 'active_content_release_has_open_runs');
    const blockedRun = (await readiness()).blockingOpenRuns.find(run => run.testRunId === owner.testRunId);
    assert.equal(blockedRun.participantSessionId, owner.participantSessionId);
    assert.equal(blockedRun.testState.CONTROLLER, 'PAUSED');
    assert.equal((await fetch(base + listPath)).status, 401);
    await read(listPath, owner.token, 403);
    const foreignPage = await page();
    const foreignToken = await monitorSignIn(foreignPage, foreignLogin, foreignGroup);
    await read(listPath, foreignToken, 403);
    await read('/test/' + owner.id, other.token, 403);
    await read('/test/' + owner.id, monitorToken, 403);

    const deniedPlayerRequests = [];
    otherPage.on('request', request => {
      const {pathname} = new URL(request.url());
      if (pathname.startsWith('/test/' + owner.id + '/unit/') || pathname.startsWith('/file/')) deniedPlayerRequests.push(pathname);
    });
    const foreignBookmark = nativeBrowserReply(otherPage, 'GET', '/test/' + owner.id);
    await otherPage.goto(owner.bookmark);
    const deniedBookmark = await foreignBookmark;
    assert.equal(deniedBookmark.status(), 403);
    assert.equal(await deniedBookmark.request().headerValue('authtoken'), other.token);
    await otherPage.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    assert.equal(await otherPage.locator('iframe.unitHost').count(), 0);
    assert.deepEqual(deniedPlayerRequests, []);
    const ownedBookmark = nativeBrowserReply(ownerPage, 'GET', '/test/' + owner.id);
    await ownerPage.goto(owner.bookmark);
    const resumedBookmark = await ownedBookmark;
    assert.equal(resumedBookmark.status(), 200);
    assert.equal(await resumedBookmark.request().headerValue('authtoken'), owner.token);
    await ownerPage.getByText('Angemeldet als "Eigene Gruppe/' + blocker + '"', {exact: true}).waitFor();
    assert.equal(await ownerPage.locator('iframe.unitHost').count(), 0);
    assert.equal((await read('/test/' + owner.id, owner.token)).laststate.CURRENT_UNIT_ID, unit);
    const after = await readiness();
    assert.equal(after.activeContentReleaseId, before.activeContentReleaseId);
    assert.equal(after.canActivate, false);
    assert.deepEqual(errors, []);
    await monitorPage.screenshot({path: join(output, 'selected-blocking-run.png')});
    await writeFile(join(output, 'result.json'), JSON.stringify({browser: browser.version(), passed: true,
      exactBlocker: {id: owner.id, testRunId: owner.testRunId, participantSessionId: owner.participantSessionId,
        loginKey: blocker, groupKey: group, bookletKey: booklet, unitKey: unit},
      otherNativeId: other.id, selectedIds: payload.testIds.map(String), state: blockedRun.testState.CONTROLLER,
      activationError: rejected.error, unauthorizedScopesRejected: true, ownerBookmarkRetained: true,
      errors}, null, 2) + '\n');
    console.log('native_activation_runtime=exact-blocker,owned-monitor-selection,paused-actor,blocked-release,bookmark-scope:passed');
  }
});
