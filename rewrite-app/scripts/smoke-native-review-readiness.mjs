import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {dirname, join} from 'node:path';
import {waitForFiniteDocumentAnimations} from './finite-animation-ready.mjs';
import {readNativeSmokeResponse} from './native-monitor-smoke-io.mjs';
import {launchOwnedNativeParticipant, nativeBrowserReply, nativeFixtureXml as xml,
  withOwnedNativeParticipantBrowser} from './native-participant-browser-fixture.mjs';

const options = process.argv.slice(2);
const usePostgres = options[0] === '--postgres';
if (options.length && (options.length !== 1 || !usePostgres)) {
  throw Error('Usage: smoke-native-review-readiness.mjs [--postgres]');
}
const postgresUrl = usePostgres ? process.env.FIRST_SLICE_POSTGRES_URL : undefined;
if (usePostgres && !postgresUrl) throw Error('FIRST_SLICE_POSTGRES_URL is required in PostgreSQL mode.');

const group = 'OWNED.READINESS';
const otherGroup = 'OTHER.READINESS';
const booklet = 'READINESS.BOOKLET';
const unit = 'READINESS.UNIT';
const alias = 'READINESS.SELECTED';
const monitorName = 'readiness-monitor';
const trialName = 'readiness-trial';
const otherTrial = 'readiness-foreign';
const hotName = 'readiness-paused';
const decoyName = 'readiness-unselected';
const type = 'owned-readiness-typed-answer@1.0';
const reviewText = 'Eigener Review-Kommentar Ω';
const unrelatedReview = 'Anderer Review-Kommentar Ω';
const reviewer = 'Eigene Review-Prüfung';
const playerId = 'owned-readiness-player';
const answerLabel = 'Eigene Review-Antwort';
const snapshot = name => '/monitor/group/' + name + '/test-sessions';
const testPath = actor => '/test/' + actor.id;
const selectedPath = actor => testPath(actor) + '/unit/' + alias;
const unitPath = actor => testPath(actor) + '/unit/' + unit + '/alias/' + alias;
const reviewPath = actor => selectedPath(actor) + '/reviews';

async function seed({services, password}) {
  const scope = {tenantKey: 'owned-review-readiness', workspaceKey: 'owned'};
  await services.platform.createTenant({tenantKey: scope.tenantKey, displayName: 'Eigene Review-Bereitschaft'});
  await services.platform.createWorkspace({...scope, displayName: 'Eigene Review-Bereitschaft'});
  const upload = (fileName, sourceDocument, mediaType = 'application/xml') =>
    services.contentIntake.uploadWorkspaceFile({...scope, fileName, sourceDocument, mediaType});
  const metadata = JSON.stringify({
    $schema: 'https://raw.githubusercontent.com/verona-interfaces/metadata/master/verona-module-metadata.json',
    id: playerId, version: '6.0.4', specVersion: '6.0', metadataVersion: '2.0',
    type: 'player', name: [{lang: 'de', value: 'Eigener Review-Player'}]
  });
  const player = `<!doctype html><meta charset="utf-8"><script type="application/ld+json">${metadata}</script>
    <label>${answerLabel}<input disabled></label><script>
      const input = document.querySelector('input');
      let sessionId;
      addEventListener('message', event => {
        if (event.source !== parent || event.data?.type !== 'vopStartCommand') return;
        sessionId = event.data.sessionId;
        input.value = event.data.unitState?.dataParts?.answer || '';
        input.disabled = false;
      });
      input.addEventListener('input', event => {
        window.ownedInputTrusted = event.isTrusted;
        parent.postMessage({type:'vopStateChangedNotification', sessionId, unitState:{
          dataParts:{answer:input.value}, unitStateDataType:${JSON.stringify(type)},
          presentationProgress:'complete', responseProgress:'complete'
        }}, '*');
      });
      parent.postMessage({type:'vopReadyNotification',metadata:{specVersion:'6.0'}}, '*');
    </script>`;
  await upload(playerId + '-6.0.html', player, 'text/html');
  await upload('readiness-unit.xml', xml('Unit', 'unit-xml/17.6',
    '<Metadata><Id>' + unit + '</Id><Label>Review-Aufgabe</Label></Metadata>' +
    '<Definition player="' + playerId + '@6.0.4">Aufgabe</Definition>'));
  const assembly = await upload('readiness-booklet.xml', xml('Booklet', 'testcenter-booklet-xml/18.0',
    '<Metadata><Id>' + booklet + '</Id><Label>Eigene Review-Bereitschaft</Label></Metadata>' +
    '<BookletConfig><Config key="unit_responses_buffer_time">250</Config>' +
    '<Config key="test_state_buffer_time">250</Config></BookletConfig>' +
    '<Units><Unit id="' + unit + '" alias="' + alias + '" label="Ausgewählte Aufgabe"/></Units>'));
  assert.equal(assembly.workspaceAvailability.status, 'available');
  const login = (name, mode, selection) => '<Login name="' + name + '" pw="' + password +
    '" mode="' + mode + '">' + selection + '</Login>';
  const assignment = '<Booklet>' + booklet + '</Booklet>';
  await services.workspaceAdminRead.importParticipantRoster({...scope, rosterText:
    xml('Testtakers', 'testcenter-testtaker-xml/18.0',
      '<Metadata/><Profiles><GroupMonitor><Profile id="full" label="Vollständig" view="full" ' +
      'groupColumn="show" bookletColumn="show" unitColumn="show"/></GroupMonitor></Profiles>' +
      '<Group id="' + group + '" label="Eigene Review-Gruppe">' +
      login(hotName, 'run-hot-return', assignment) + login(decoyName, 'run-hot-return', assignment) +
      login(trialName, 'run-trial', assignment) +
      login(monitorName, 'monitor-group', '<Profile id="full"/>') +
      '</Group><Group id="' + otherGroup + '" label="Andere Review-Gruppe">' +
      login(otherTrial, 'run-trial', assignment) + '</Group>')});
}

async function signIn(page, base, name, password) {
  await page.goto(base + '/app/');
  const submit = page.locator('[data-cy=login-user]');
  await page.getByRole('textbox', {name: 'Anmeldename', exact: true}).fill(name);
  await submit.click();
  await page.getByLabel('Kennwort', {exact: true}).fill(password);
  const challenge = nativeBrowserReply(page, 'POST', '/session/challenge');
  const signed = nativeBrowserReply(page, 'PUT', '/session');
  await submit.click();
  assert.equal((await challenge).status(), 200);
  const response = await signed;
  assert.equal(response.status(), 200);
  const identity = await response.json();
  assert.equal(identity.loginName, name);
  assert.ok(identity.token);
  return identity;
}

async function typedUnit(base, actor) {
  const reply = await readNativeSmokeResponse(base + unitPath(actor), {headers: {
    AuthToken: actor.token, 'X-Native-Unit-Protocol': '1'
  }});
  assert.equal(reply.status, 200);
  const {dataParts, unitResponseType, nativeClocks} = JSON.parse(reply.text);
  assert.equal(nativeClocks.version, 1);
  return {answer: dataParts.answer, type: unitResponseType, partClock: nativeClocks.partClocks.answer};
}

async function saveAnswer(base, actor, answer) {
  const {page, id, token} = actor;
  await page.waitForURL(url => url.pathname === '/app/native-test/' + id + '/u/1');
  const input = page.frameLocator('iframe.unitHost').getByRole('textbox', {name: answerLabel, exact: true});
  const pending = nativeBrowserReply(page, 'PUT', selectedPath(actor) + '/response');
  await input.fill(answer);
  assert.equal(await input.evaluate(() => window.ownedInputTrusted), true);
  const response = await pending;
  assert.equal(response.status(), 201);
  assert.equal(await response.request().headerValue('authtoken'), token);
  const packet = response.request().postDataJSON();
  assert.ok(Number.isSafeInteger(packet.timeStamp) && packet.timeStamp > 0);
  assert.deepEqual(packet, {timeStamp: packet.timeStamp, dataParts: {answer}, originalUnitId: unit, responseType: type});
  const stored = {answer, type, partClock: packet.timeStamp};
  assert.deepEqual(await typedUnit(base, actor), stored);
  return stored;
}

async function saveReview(actor, entry, read) {
  const {page, token} = actor;
  const panel = page.locator('mat-sidenav.mat-drawer-opened tc-review-panel');
  await page.locator('[data-cy=send-comments]').click();
  await panel.waitFor();
  await page.waitForFunction(() => !document.querySelector('mat-sidenav.mat-drawer-animating'));
  await waitForFiniteDocumentAnimations(page);
  await panel.locator('[data-cy=comment-toolbar-new-comment]').click();
  await panel.locator('[data-cy=comment-diag-currentUnit] input').check();
  await panel.locator('[data-cy=comment-diag-reviewer]').fill(reviewer);
  await panel.locator('[data-cy=comment-diag-comment]').fill(entry);
  await panel.locator('[data-cy=comment-diag-priority1] input').check();
  await panel.locator('[data-cy=comment-diag-cat-content] input').check();
  const saved = nativeBrowserReply(page, 'PUT', selectedPath(actor) + '/review');
  await panel.locator('[data-cy=comment-diag-submit]').click();
  const response = await saved;
  assert.equal(response.status(), 201);
  assert.equal(await response.request().headerValue('authtoken'), token);
  const {categories, priority, originalUnitId, reviewer: owner, entry: stored} = response.request().postDataJSON();
  assert.deepEqual([stored, categories, priority, originalUnitId, owner], [entry, 'content', 1, unit, reviewer]);
  await panel.waitFor({state: 'detached'});
  const persisted = await read(reviewPath(actor), token);
  assert.deepEqual(persisted.map(record => [record.entry, record.categories, record.priority, record.originalUnitId,
    record.reviewer]), [[entry, 'content', 1, unit, reviewer]]);
  return {entry, categories, priority, originalUnitId, reviewer};
}

await withOwnedNativeParticipantBrowser({scenario: 'native-review-readiness', seed, postgresUrl,
  async run({browser, base, output, password, read, storageKind}) {
    const errors = [];
    let activePage, stage, scope, paused, review, failure;
    const page = async () => {
      activePage = await browser.newPage({viewport: {width: 1280, height: 850}, locale: 'de-DE'});
      activePage.setDefaultTimeout(20_000);
      activePage.on('pageerror', error => errors.push(String(error)));
      return activePage;
    };
    const startParticipant = async name => {
      const tab = await page();
      return {...await launchOwnedNativeParticipant(tab, base, name, password, booklet), page: tab};
    };
    try {
      stage = 'typed answers in actual Original Hot and Trial roles';
      const hot = await startParticipant(hotName);
      const decoy = await startParticipant(decoyName);
      const trial = await startParticipant(trialName);
      const foreign = await startParticipant(otherTrial);
      const hotAnswer = await saveAnswer(base, hot, 'Pausierte eigene Antwort Ω  ');
      const decoyAnswer = await saveAnswer(base, decoy, 'Nicht ausgewählte Antwort Ω');
      const trialAnswer = await saveAnswer(base, trial, 'Typisierte Review-Antwort Ω  ');
      const foreignAnswer = await saveAnswer(base, foreign, 'Andere private Antwort Ω');
      assert.equal(new Set([hot.id, decoy.id, trial.id, foreign.id]).size, 4);
      assert.equal(await hot.page.locator('[data-cy=send-comments]').count(), 0);

      stage = 'selected Group Monitor pause and candidate exclusion';
      const monitor = await page();
      const operator = await signIn(monitor, base, monitorName, password);
      const listed = nativeBrowserReply(monitor, 'GET', snapshot(group));
      await monitor.getByRole('button', {name: 'Gruppen-Monitor Starten', exact: true}).click();
      await monitor.waitForURL(url => url.pathname === '/app/group-monitor/' + group + '/full');
      const reply = await listed;
      assert.equal(reply.status(), 200);
      assert.equal(await reply.request().headerValue('authtoken'), operator.token);
      const packet = await reply.json();
      const listedIds = packet.map(row => String(row.testId)).sort();
      assert.deepEqual(listedIds, [hot.id, decoy.id, trial.id].sort());
      assert.doesNotMatch(JSON.stringify(packet), /readiness-foreign|Typisierte Review-Antwort Ω|Andere private Antwort Ω/u);
      const row = actor => monitor.locator('tc-test-session[data-test-id="' + actor.id + '"]');
      assert.equal(await row(foreign).count(), 0);
      const all = monitor.locator('[data-cy=GM_control_all_tests]').getByRole('switch');
      if (await all.getAttribute('aria-checked') === 'true') await all.click();
      await row(hot).getByRole('checkbox').check();
      assert.equal(await row(decoy).getByRole('checkbox').isChecked(), false);
      assert.equal(await row(trial).getByRole('checkbox').isChecked(), false);
      const sent = nativeBrowserReply(monitor, 'PUT', '/monitor/command');
      const acknowledged = nativeBrowserReply(hot.page, 'PATCH', path =>
        path.startsWith(testPath(hot) + '/command/') && path.endsWith('/executed'));
      const stateSaved = hot.page.waitForResponse(response => response.request().method() === 'PATCH' &&
        new URL(response.url()).pathname === testPath(hot) + '/state' &&
        response.request().postDataJSON()?.some(row => row.key === 'CONTROLLER' && row.content === 'PAUSED'));
      void stateSaved.catch(() => {});
      await monitor.locator('[data-cy=GM_pause_button]').click();
      const issued = await sent;
      assert.equal(issued.status(), 201);
      assert.equal(await issued.request().headerValue('authtoken'), operator.token);
      const command = issued.request().postDataJSON();
      assert.deepEqual([command.keyword, command.arguments, command.testIds.map(String)], ['pause', [], [hot.id]]);
      const settled = await acknowledged;
      assert.equal(settled.status(), 200);
      assert.equal(await settled.request().headerValue('authtoken'), hot.token);
      assert.equal((await stateSaved).status(), 200);
      await row(hot).and(monitor.locator('.paused')).waitFor();
      activePage = hot.page;
      await hot.page.getByText('Der Test wurde kurz angehalten.', {exact: true}).waitFor();
      await hot.page.locator('iframe.unitHost').waitFor({state: 'detached'});
      assert.equal((await read(testPath(hot), hot.token)).laststate.CONTROLLER, 'PAUSED');
      assert.equal((await read(testPath(decoy), decoy.token)).laststate.CONTROLLER, 'RUNNING');
      assert.equal((await read(testPath(trial), trial.token)).laststate.CONTROLLER, 'RUNNING');
      assert.deepEqual(await typedUnit(base, hot), hotAnswer);
      assert.deepEqual(await typedUnit(base, decoy), decoyAnswer);
      await monitor.screenshot({path: join(output, 'selected-paused-row.png')});
      await hot.page.screenshot({path: join(output, 'paused-participant.png')});
      paused = {selected: hot.id, unrelated: decoy.id, affected: command.testIds.map(String), hotAnswer};

      stage = 'owned native reviews and distinct Trial candidates';
      activePage = trial.page;
      const saved = await saveReview(trial, reviewText, read);
      activePage = foreign.page;
      await saveReview(foreign, unrelatedReview, read);
      activePage = trial.page;
      for (const actor of [hot, decoy, foreign, operator]) {
        await read(reviewPath(trial), actor.token, 403);
        await read(unitPath(trial), actor.token, 403);
      }
      await read(snapshot(otherGroup), operator.token, 403);
      await read(reviewPath(foreign), trial.token, 403);
      assert.deepEqual(await typedUnit(base, trial), trialAnswer);
      assert.deepEqual(await typedUnit(base, foreign), foreignAnswer);
      const panel = trial.page.locator('mat-sidenav.mat-drawer-opened tc-review-panel');
      await trial.page.locator('[data-cy=send-comments]').click();
      await panel.waitFor();
      await trial.page.waitForFunction(() => !document.querySelector('mat-sidenav.mat-drawer-animating'));
      await waitForFiniteDocumentAnimations(trial.page);
      const list = panel.getByRole('heading', {name: 'Kommentarübersicht', exact: true});
      if (!await list.isVisible()) await panel.locator('[data-cy=comment-toolbar-show-list]').click();
      await list.waitFor();
      await panel.getByText(reviewText, {exact: true}).waitFor();
      assert.equal(await panel.getByText(unrelatedReview, {exact: true}).count(), 0);
      assert.deepEqual(errors, []);
      await trial.page.screenshot({path: join(output, 'owned-typed-answer-and-review.png')});
      scope = {ownMonitorGroup: group, listedIds, excludedTest: foreign.id, unitAlias: alias, originalUnit: unit};
      review = {owner: trial.id, foreign: foreign.id, typedAnswer: trialAnswer, saved};
      stage = 'passed';
      console.log('PASS native selected pause, unrelated exclusion, scoped typed answer and Trial review');
    } catch (error) {
      failure = String(error);
      const artifacts = process.env.UI_SMOKE_ARTIFACT_DIR ? dirname(output) : output;
      await activePage?.screenshot({path: join(artifacts, 'failure.png')}).catch(() => {});
      await writeFile(join(artifacts, 'failure.json'), JSON.stringify({stage, failure, errors}, null, 2) + '\n');
      throw error;
    } finally {
      await writeFile(join(output, 'result.json'), JSON.stringify({passed: stage === 'passed',
        browser: browser.version(), storageKind, stage, scope, paused, review, failure, errors}, null, 2) + '\n');
    }
  }
});
