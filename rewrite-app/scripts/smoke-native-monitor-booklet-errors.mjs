import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {randomUUID} from 'node:crypto';
import {launchOwnedNativeParticipant, nativeBrowserReply, nativeFixtureXml as xml,
  withOwnedNativeParticipantBrowser} from './native-participant-browser-fixture.mjs';

const tenantKey = 'owned-monitor-booklet-errors';
const owned = {workspaceKey: 'owned', group: 'OWNED.BOOKERR', monitor: 'bookerr-monitor'};
const foreign = {workspaceKey: 'foreign', group: 'FOREIGN.BOOKERR', monitor: 'bookerr-foreign-monitor'};
const unit = 'BOOKERR.UNIT';
const second = 'BOOKERR.SECOND';
const healthy = {kind: 'healthy', scope: owned, name: 'bookerr-healthy', booklet: 'BOOKERR.GOOD'};
const outsider = {kind: 'foreign', scope: foreign, name: 'bookerr-foreign', booklet: healthy.booklet};
const errors = [
  {kind: 'missing-id', booklet: 'BOOKERR.NO-ID', copy: 'Fehler beim Lesen der Testheft-Datei: Kein Testheft zugeordnet.',
    custom: 'UI No Booklet Assigned'},
  {kind: 'missing-file', booklet: 'BOOKERR.MISSING', status: 404, copy: 'Fehler beim Lesen der Testheft-Datei: Datei nicht gefunden.',
    custom: 'UI Missing Booklet File'},
  {kind: 'xml', booklet: 'BOOKERR.XML', status: 200, copy: 'Fehler beim Lesen der Testheft-Datei: Invalides XML-Format.',
    custom: 'UI Broken Booklet XML'},
  {kind: 'general', booklet: 'BOOKERR.CONFLICT', status: 409, copy: 'Fehler beim Lesen der Testheft-Datei.',
    custom: 'UI Booklet Access Error'}
].map(item => ({...item, scope: owned, name: 'bookerr-' + item.kind}));
const people = [healthy, ...errors, outsider];
const fixtures = new Map();
const ids = values => values.map(String).sort();
const bookletPath = person => '/booklet/' + person.booklet;
const snapshotPath = scope => '/monitor/group/' + scope.group + '/test-sessions';
const commandPath = '/monitor/command';
const lockPath = '/monitor/group/' + owned.group + '/tests/lock';
const unlockPath = '/monitor/group/' + owned.group + '/tests/unlock';
const incompleteXml = '<Booklet><Metadata><Id>BOOKERR.XML</Id><Label>Altes Testheft</Label></Metadata></Booklet>';
let foreignToken;

async function seed({services, password}) {
  await services.platform.createTenant({tenantKey, displayName: 'Owned booklet error controls'});
  const metadata = JSON.stringify({
    $schema: 'https://raw.githubusercontent.com/verona-interfaces/metadata/master/verona-module-metadata.json',
    id: 'owned-bookerr-player', version: '6.0.4', specVersion: '6.0', metadataVersion: '2.0', type: 'player',
    name: [{lang: 'de', value: 'Eigener Player'}]
  });
  const player = `<!doctype html><script type="application/ld+json">${metadata}</script><main>Eigene Aufgabe</main><script>
    addEventListener('message', event => {
      if (event.source === parent && event.data?.type === 'vopStartCommand') document.querySelector('main').textContent = 'Aufgabe läuft';
    });
    parent.postMessage({type:'vopReadyNotification',metadata:{specVersion:'6.0'}}, '*');
  </script>`;
  for (const scope of [owned, foreign]) {
    const {workspaceKey, group, monitor} = scope;
    await services.platform.createWorkspace({tenantKey, workspaceKey, displayName: 'Arbeitsbereich ' + workspaceKey});
    const upload = (fileName, sourceDocument, mediaType = 'application/xml') =>
      services.contentIntake.uploadWorkspaceFile({tenantKey, workspaceKey, fileName, sourceDocument, mediaType});
    await upload('owned-bookerr-player-6.0.html', player, 'text/html');
    await upload('owned-unit.xml', xml('Unit', 'unit-xml/17.6',
      '<Metadata><Id>' + unit + '</Id><Label>Eigene Aufgabe</Label></Metadata>' +
      '<Definition player="owned-bookerr-player@6.0.4">Aufgabe</Definition>'));
    const entries = people.filter(person => person.scope === scope);
    for (const person of entries) {
      const label = scope === owned ? 'Eigenes Testheft ' + person.kind : 'Fremder Arbeitsbereich';
      const assembled = await upload(person.booklet + '.xml', xml('Booklet', 'testcenter-booklet-xml/18.0',
        '<Metadata><Id>' + person.booklet + '</Id><Label>' + label + '</Label></Metadata>' +
        '<BookletConfig><Config key="test_state_buffer_time">250</Config></BookletConfig>' +
        '<Units><Testlet id="BOOKERR.FIRST" label="Erster Block"><Unit id="' + unit + '" label="Erste Aufgabe"/></Testlet>' +
        '<Testlet id="BOOKERR.LAST" label="Zweiter Block"><Unit id="' + unit + '" alias="' + second + '" label="Zweite Aufgabe"/></Testlet></Units>'));
      assert.equal(assembled.workspaceAvailability.status, 'available');
      fixtures.set(person.kind, {source: assembled.sourcePackage.sourcePackageId});
    }
    const logins = entries.map(person => '<Login name="' + person.name + '" pw="' + password +
      '" mode="run-hot-return"><Booklet>' + person.booklet + '</Booklet></Login>');
    const legacyCustom = errors.map(item => '<CustomText key="gm_booklet_error_' + item.kind.replace('-', '_') +
      '">' + item.custom + '</CustomText>').join('');
    await upload('owned-roster.xml', xml('Testtakers', 'testcenter-testtaker-xml/18.0',
      '<Metadata/><CustomTexts>' + legacyCustom + '</CustomTexts>' +
      '<Profiles><GroupMonitor><Profile id="full" label="Diagnose" view="full" groupColumn="show" ' +
      'bookletColumn="show" blockColumn="show" unitColumn="show"/></GroupMonitor></Profiles>' +
      '<Group id="' + group + '" label="Eigene Gruppe">' + logins.join('') +
      '<Login name="' + monitor + '" pw="' + password + '" mode="monitor-group"><Profile id="full"/></Login></Group>'));
  }
  for (const person of [...errors, outsider]) {
    const {token} = await services.originalSession.login({name: person.name, password});
    const testNumber = await services.originalTest.create({token, bookletName: person.booklet});
    await services.originalTest.read({token, testNumber});
    await services.originalTest.patchState({token, testNumber, patch: [
      {key: 'CURRENT_UNIT_ID', content: unit, timeStamp: 100},
      {key: 'CONTROLLER', content: 'RUNNING', timeStamp: 101}
    ]});
    fixtures.get(person.kind).number = testNumber;
  }
  ({token: foreignToken} = await services.originalSession.login({name: foreign.monitor, password}));
}

function fixtureTransaction(sqliteFile, alter) {
  const db = new DatabaseSync(sqliteFile);
  try {
    db.exec('PRAGMA busy_timeout=1000');
    db.exec('BEGIN IMMEDIATE');
    try { alter(db); db.exec('COMMIT'); }
    catch (error) { db.exec('ROLLBACK'); throw error; }
  } finally {db.close();}
}

function alterBookletFixtures(sqliteFile) {
  // Modern upload/admission validates these cases before persisting them.
  // Only the disposable SQLite fixture is altered to represent saved history.
  const blank = fixtures.get('missing-id');
  const missing = fixtures.get('missing-file');
  const invalid = fixtures.get('xml');
  const ambiguous = fixtures.get('general');
  const duplicate = 'legacy-' + randomUUID();
  const setName = (db, name) => db.prepare(`UPDATE test_runs SET original_result_state_json=
    json_set(original_result_state_json,'$.bookletName',?) WHERE test_run_id=
    (SELECT test_run_id FROM original_test_numbers WHERE test_number=?)`).run(name, blank.number);
  const setFileStatus = (db, status) => db.prepare('UPDATE source_packages SET status=? WHERE source_package_id=?').run(status, missing.source);
  const setXml = (db, document) => db.prepare('UPDATE source_packages SET source_document_text=? WHERE source_package_id=?')
    .run(document, invalid.source);
  let previousXml;
  fixtureTransaction(sqliteFile, db => {
    previousXml = db.prepare('SELECT source_document_text AS document FROM source_packages WHERE source_package_id=?')
      .get(invalid.source).document;
    assert.equal(setName(db, '').changes, 1);
    assert.equal(setFileStatus(db, 'rejected').changes, 1);
    assert.equal(setXml(db, incompleteXml).changes, 1);
    assert.equal(db.prepare(`INSERT INTO source_packages(source_package_id,tenant_id,workspace_id,file_name,media_type,
      content_structure_json,source_document_text,status,uploaded_at) SELECT ?,tenant_id,workspace_id,?,media_type,
      content_structure_json,source_document_text,status,uploaded_at FROM source_packages WHERE source_package_id=?`)
      .run(duplicate, 'Booklet/legacy-conflict.xml', ambiguous.source).changes, 1);
  });
  return {
    restoreIdentity: () => fixtureTransaction(sqliteFile, db => {
      assert.equal(setName(db, errors[0].booklet).changes, 1);
    }),
    restoreFiles: () => fixtureTransaction(sqliteFile, db => {
      assert.equal(setFileStatus(db, 'accepted').changes, 1);
      assert.equal(setXml(db, previousXml).changes, 1);
      assert.equal(db.prepare('DELETE FROM source_packages WHERE source_package_id=?').run(duplicate).changes, 1);
    })
  };
}

function persisted(sqliteFile) {
  const db = new DatabaseSync(sqliteFile, {readOnly: true});
  try {
    db.exec('PRAGMA busy_timeout=1000');
    const runs = db.prepare(`SELECT n.test_number AS number, n.test_run_id AS runId, n.participant_session_id AS person,
      n.workspace_id AS workspace, r.locked, json_extract(r.original_result_state_json,'$.bookletName') AS booklet,
      json_extract(r.original_test_state_json,'$.CONTROLLER') AS controller
      FROM original_test_numbers n JOIN test_runs r ON n.test_run_id=r.test_run_id ORDER BY n.test_number`)
      .all().map(row => ({...row}));
    const commands = db.prepare(`SELECT command_number AS command, test_number AS number, test_run_id AS runId,
      participant_session_id AS person, commander_participant_session_id AS actor, keyword, executed
      FROM original_native_commands ORDER BY command_number, test_number`).all().map(row => ({...row}));
    const locks = db.prepare(`SELECT n.test_number AS number, l.log_content AS actor, l.timestamp, l.original_timestamp AS original
      FROM participant_test_logs l JOIN original_test_numbers n ON n.test_run_id=l.test_run_id
      WHERE l.log_key='locked by monitor' ORDER BY n.test_number`).all().map(row => ({...row}));
    const actor = db.prepare('SELECT participant_session_id AS id, person_number AS number FROM original_person_numbers WHERE original_login_key=?')
      .get(owned.monitor);
    return {runs, commands, locks, actor};
  } finally {db.close();}
}

async function monitorLogin(page, base, password) {
  await page.goto(base + '/app/group-monitor/' + owned.group + '?ui=original');
  const submit = page.locator('[data-cy=login-user]');
  await page.getByRole('textbox', {name: 'Anmeldename', exact: true}).fill(owned.monitor);
  await submit.click();
  await page.getByLabel('Kennwort', {exact: true}).fill(password);
  const authorization = nativeBrowserReply(page, 'PUT', path => path === '/session/login' || path === '/session', 200);
  await submit.click();
  const identity = await (await authorization).json();
  assert.equal(identity.loginName, owned.monitor);
  await page.locator('[data-cy=gm-card-0]').waitFor();
  return identity;
}

await withOwnedNativeParticipantBrowser({scenario: 'native-monitor-booklet-errors', seed,
  async run({browser, base, password, output, sqliteFile, read}) {
    const browserErrors = [];
    const wire = [];
    const report = {passed: false, browser: browser.version()};
    let activePage;
    let stage = 'native healthy participant and historic errors';
    const page = async (width = 1280) => {
      activePage = await browser.newPage({viewport: {width, height: 844}, locale: 'de-DE'});
      activePage.setDefaultTimeout(20000);
      activePage.on('pageerror', error => browserErrors.push(String(error)));
      return activePage;
    };
    const file = (person, token) => fetch(base + bookletPath(person), {headers: {AuthToken: token}});
    const changeLock = async (path, token, testIds, status) => {
      const reply = await fetch(base + path, {method: 'POST', headers: {
        AuthToken: token, 'Content-Type': 'application/json'
      }, body: JSON.stringify({testIds: testIds.map(Number)})});
      const message = await reply.text();
      assert.equal(reply.status, status, path + ' ' + message);
    };
    try {
      const participant = await page(390);
      const actor = await launchOwnedNativeParticipant(participant, base, healthy.name, password, healthy.booklet);
      const player = participant.frameLocator('iframe.unitHost').getByText('Aufgabe läuft', {exact: true});
      await player.waitFor();
      const brokenIds = ids(errors.map(item => fixtures.get(item.kind).number));
      const ownIds = ids([...brokenIds, actor.id]);
      const foreignId = fixtures.get(outsider.kind).number;
      assert.equal(new Set([...ownIds, foreignId]).size, 6);

      stage = 'four exact native diagnostics and workspace-scoped real material';
      const monitor = await page();
      monitor.on('request', request => {
        const path = new URL(request.url()).pathname;
        if (path.startsWith('/booklet/') || [commandPath, lockPath].includes(path)) wire.push({path, method: request.method()});
      });
      const operator = await monitorLogin(monitor, base, password);
      // Source revalidates physical files at monitor sign-in. These faults
      // arrive after authorization, before the next monitor snapshot loads them.
      const {restoreIdentity, restoreFiles} = alterBookletFixtures(sqliteFile);
      const fetchedFiles = errors.filter(item => item.status);
      const requested = fetchedFiles.map(item => nativeBrowserReply(monitor, 'GET', bookletPath(item)));
      const listed = nativeBrowserReply(monitor, 'GET', snapshotPath(owned), 200);
      await monitor.locator('[data-cy=gm-card-0]').getByRole('button', {name: 'Gruppen-Monitor Starten', exact: true}).click();
      await monitor.waitForURL(url => url.pathname === '/app/group-monitor/' + owned.group + '/full');
      const reply = await listed;
      assert.equal(await reply.request().headerValue('authtoken'), operator.token);
      const list = await reply.json();
      assert.deepEqual(ids(list.map(item => item.testId)), ownIds);
      const packet = id => list.find(item => String(item.testId) === id);
      assert.equal(Object.hasOwn(packet(fixtures.get('missing-id').number), 'bookletName'), false);
      assert.equal(packet(fixtures.get('missing-id').number).testState.status, 'running');
      await read(snapshotPath(owned), foreignToken, 403);
      await read(snapshotPath(foreign), operator.token, 403);
      const foreignFile = await file(outsider, foreignToken);
      assert.equal(foreignFile.status, 200);
      assert.match(await foreignFile.text(), /Fremder Arbeitsbereich/u);
      const foreignMissing = await file(errors.find(item => item.kind === 'xml'), foreignToken);
      assert.equal(foreignMissing.status, 404);
      await foreignMissing.text();
      const ownFile = await file(healthy, operator.token);
      assert.equal(ownFile.status, 200);
      assert.match(await ownFile.text(), /Eigenes Testheft healthy/u);

      const row = id => monitor.locator('tc-test-session[data-test-id="' + id + '"]');
      const live = row(actor.id);
      const rendered = await Promise.all(requested);
      for (const [index, response] of rendered.entries()) {
        const item = fetchedFiles[index];
        assert.equal(response.status(), item.status);
        assert.equal(await response.request().headerValue('authtoken'), operator.token);
        if (item.kind === 'xml') assert.equal(await response.text(), incompleteXml);
      }
      for (const item of errors) {
        const target = row(fixtures.get(item.kind).number);
        await target.getByText(item.copy, {exact: true}).waitFor();
        assert.equal(await target.locator('[data-cy=gm-testlet-select]').count(), 0);
        assert.equal(await target.getByText(item.custom, {exact: true}).count(), 0);
      }
      assert.equal(wire.some(item => item.path === bookletPath(errors[0]) || item.path === '/booklet/'), false);
      assert.equal(await row(foreignId).count(), 0);
      await live.locator('[data-cy=gm-testlet-select]').nth(1).waitFor();
      await monitor.screenshot({path: join(output, 'fixed-native-booklet-diagnostics.png')});
      const baseline = persisted(sqliteFile);
      const saved = (snapshot, id) => snapshot.runs.find(item => item.number === id);
      assert.deepEqual(baseline.commands, []);
      assert.deepEqual(baseline.locks, []);
      assert.notEqual(saved(baseline, actor.id).workspace, saved(baseline, foreignId).workspace);

      stage = 'no invalid navigation or cross-actor writes';
      await changeLock(lockPath, foreignToken, brokenIds, 403);
      const select = monitor.locator('[data-cy=GM_control_all_tests]').getByRole('switch');
      if (await select.getAttribute('aria-checked') === 'true' && await select.isEnabled()) await select.click();
      const writes = () => wire.filter(item => [commandPath, lockPath].includes(item.path));
      for (const id of brokenIds) await row(id).getByRole('checkbox').check();
      const jump = monitor.locator('[data-cy=GM_jump_button]');
      await jump.click();
      await monitor.getByText('Kein Zielblock ausgewählt', {exact: true}).waitFor();
      assert.equal(await monitor.locator('[data-cy=GM_pause_button]').isEnabled(), true);
      assert.equal(await monitor.locator('[data-cy=GM_end_button]').isEnabled(), true);
      assert.deepEqual(writes(), []);
      assert.deepEqual(persisted(sqliteFile), baseline);

      const selectedGoto = nativeBrowserReply(monitor, 'PUT', commandPath);
      const ack = () => nativeBrowserReply(participant, 'PATCH',
        path => path.startsWith('/test/' + actor.id + '/command/') && path.endsWith('/executed'));
      const gotoAck = ack();
      await live.locator('[data-cy=gm-testlet-select]').nth(1).click();
      await jump.getByText('Block 2', {exact: true}).waitFor();
      for (const id of brokenIds) assert.equal(await row(id).getByRole('checkbox').isChecked(), true);
      await jump.click();
      const goto = await selectedGoto;
      assert.equal(goto.status(), 201);
      assert.equal(await goto.request().headerValue('authtoken'), operator.token);
      const command = goto.request().postDataJSON();
      assert.equal(command.keyword, 'goto');
      assert.deepEqual(command.arguments, ['id', second, '']);
      assert.deepEqual(ids(command.testIds), [actor.id]);
      assert.equal((await gotoAck).status(), 200);
      await participant.waitForURL(url => url.pathname === '/app/native-test/' + actor.id + '/u/2');
      await player.waitFor();
      const afterGoto = persisted(sqliteFile);
      assert.deepEqual(afterGoto.commands.map(item => [item.number, item.actor, item.keyword, item.executed]),
        [[actor.id, afterGoto.actor.id, 'goto', 1]]);
      for (const id of [...brokenIds, foreignId]) assert.deepEqual(saved(afterGoto, id), saved(baseline, id));

      stage = 'numeric target authorization and sequential lock effects';
      const blankId = fixtures.get('missing-id').number;
      await changeLock(lockPath, operator.token, [foreignId, blankId], 404);
      assert.deepEqual(persisted(sqliteFile), afterGoto);
      await changeLock(lockPath, operator.token, [blankId, foreignId], 404);
      const partial = persisted(sqliteFile);
      assert.deepEqual(saved(partial, blankId), {...saved(afterGoto, blankId), locked: 1});
      assert.deepEqual(saved(partial, foreignId), saved(afterGoto, foreignId));
      assert.deepEqual(partial.commands, afterGoto.commands);
      assert.deepEqual(partial.locks, [{number: blankId, actor: partial.actor.number, timestamp: 0, original: 0}]);
      await changeLock(unlockPath, operator.token, [blankId], 200);
      assert.deepEqual(persisted(sqliteFile), {...afterGoto, locks: partial.locks});

      stage = 'explicit owned finish locks all four diagnostic rows';
      const end = monitor.locator('[data-cy=GM_end_button]');
      const confirm = monitor.locator('[data-cy=dialog-confirm]');
      const lockReply = nativeBrowserReply(monitor, 'POST', lockPath);
      const terminateReply = nativeBrowserReply(monitor, 'PUT', commandPath);
      const terminateAck = ack();
      await end.click();
      await confirm.click();
      const locked = await lockReply;
      assert.equal(locked.status(), 200);
      assert.equal(await locked.request().headerValue('authtoken'), operator.token);
      assert.deepEqual(ids(locked.request().postDataJSON().testIds), ownIds);
      const terminated = await terminateReply;
      assert.equal(terminated.status(), 201);
      const ending = terminated.request().postDataJSON();
      assert.equal(ending.keyword, 'terminate');
      assert.deepEqual(ending.arguments, ['lock']);
      assert.deepEqual(ids(ending.testIds), [actor.id]);
      assert.equal((await terminateAck).status(), 200);
      await monitor.waitForURL(url => url.pathname === '/app/group-monitor');
      const card = participant.locator('[data-cy="booklet-' + healthy.booklet + '"]').getByRole('button');
      await card.getByText('Fertig', {exact: true}).waitFor();
      assert.equal(await card.isDisabled(), true);
      const finished = persisted(sqliteFile);
      assert.deepEqual(ids(finished.locks.map(item => item.number)), ids([...ownIds, blankId]));
      for (const lock of finished.locks) assert.deepEqual([lock.actor, lock.timestamp, lock.original], [finished.actor.number, 0, 0]);
      for (const id of ownIds) assert.equal(saved(finished, id).locked, 1);
      for (const id of brokenIds) assert.deepEqual(saved(finished, id), {...saved(baseline, id), locked: 1});
      assert.equal(saved(finished, blankId).booklet, '');
      assert.deepEqual(saved(finished, foreignId), saved(baseline, foreignId));
      assert.deepEqual(finished.commands.map(item => [item.number, item.actor, item.keyword, item.executed]),
        [[actor.id, finished.actor.id, 'goto', 1], [actor.id, finished.actor.id, 'terminate', 1]]);

      stage = 'repair historic material and reopen exact native scoped rows';
      const retry = monitor.getByRole('button', {name: 'Übersicht erneut laden', exact: true});
      await monitor.getByText('An assigned Booklet is unavailable.', {exact: true}).waitFor();
      await retry.waitFor();
      restoreIdentity();
      restoreFiles();
      const refreshed = nativeBrowserReply(monitor, 'GET', '/session', 200);
      await retry.click();
      assert.equal((await (await refreshed).json()).loginName, owned.monitor);
      await monitor.locator('[data-cy=gm-card-0]').getByRole('button', {name: 'Gruppen-Monitor Starten', exact: true}).click();
      for (const item of errors) {
        const target = row(fixtures.get(item.kind).number);
        await target.locator('[data-cy=gm-testlet-select]').first().waitFor();
        assert.equal(await target.getByText(item.copy, {exact: true}).count(), 0);
      }
      await live.locator('[data-cy=gm-testlet-select]').first().waitFor();
      assert.equal(await row(foreignId).count(), 0);
      assert.deepEqual(writes(), [{method: 'PUT', path: commandPath}, {method: 'POST', path: lockPath},
        {method: 'PUT', path: commandPath}]);
      assert.deepEqual(browserErrors, []);
      await monitor.screenshot({path: join(output, 'repaired-native-booklets.png')});
      Object.assign(report, {passed: true, healthy: actor.id, foreign: foreignId, errors: errors.map(item =>
        ({kind: item.kind, status: item.status ?? null, id: fixtures.get(item.kind).number})),
      locked: ownIds, retainedBlankIdentity: true, boundedMixedLock: {firstDenied: foreignId, firstCommitted: blankId, status: 404},
      durableCommands: finished.commands});
      console.log('native-monitor-booklet-errors passed ' + output);
    } catch (error) {
      Object.assign(report, {stage, error: String(error), url: activePage?.url(), browserErrors});
      if (activePage) await activePage.screenshot({path: join(output, 'failure.png')}).catch(() => {});
      throw error;
    } finally {await writeFile(join(output, 'result.json'), JSON.stringify({...report, wire}, null, 2) + '\n');}
  }
});
