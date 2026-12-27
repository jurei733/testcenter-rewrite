import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {setTimeout as wait} from 'node:timers/promises';
import {launchOwnedNativeParticipant, nativeBrowserReply, nativeFixtureXml as xml,
  withOwnedNativeParticipantBrowser} from './native-participant-browser-fixture.mjs';

const tenantKey = 'owned-monitor-auto-next';
const owned = {workspaceKey: 'owned', group: 'OWNED.NEXT', monitor: 'next-owned-monitor'};
const foreign = {workspaceKey: 'foreign', group: 'FOREIGN.NEXT', monitor: 'next-foreign-monitor'};
const intro = 'INTRO';
const middle = 'MIDDLE';
const timed = 'TIMED';
const unit = 'NEXT.UNIT';
const terms = ['Anfang', 'Ziel ohne Uhr', 'Zeitblock'];
const people = [
  {scope: owned, name: 'next-alpha', booklet: 'NEXT.A', minutes: 3},
  {scope: owned, name: 'next-beta', booklet: 'NEXT.B', minutes: 5},
  {scope: owned, name: 'next-decoy', booklet: 'NEXT.D'},
  {scope: foreign, name: 'next-foreign', booklet: 'NEXT.F', minutes: 3}
];
const alias = (person, step) => person.booklet + '.' + step;
const ids = values => values.map(String).sort();
const snapshotPath = scope => '/monitor/group/' + scope.group + '/test-sessions';
const commandPath = '/monitor/command';
const closed = new Map();
let foreignMonitorToken;

async function seed({services, password}) {
  await services.platform.createTenant({tenantKey, displayName: 'Owned automatic block selection'});
  const metadata = JSON.stringify({
    $schema: 'https://raw.githubusercontent.com/verona-interfaces/metadata/master/verona-module-metadata.json',
    id: 'owned-next-player', version: '6.0.4', specVersion: '6.0', metadataVersion: '2.0', type: 'player',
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
    await upload('owned-next-player-6.0.html', player, 'text/html');
    await upload('owned-unit.xml', xml('Unit', 'unit-xml/17.6',
      '<Metadata><Id>' + unit + '</Id><Label>Eigene Aufgabe</Label></Metadata>' +
      '<Definition player="owned-next-player@6.0.4">Aufgabe</Definition>'));
    const entries = people.filter(person => person.scope === scope);
    for (const person of entries) {
      const blocks = person.minutes ? [intro, middle, timed] : [intro, middle];
      const testlets = blocks.map((step, index) => {
        const timer = step === timed ? '<Restrictions><TimeMax minutes="' + person.minutes + '"/></Restrictions>' : '';
        return '<Testlet id="' + step + '" label="' + terms[index] + '">' + timer +
          '<Unit id="' + unit + '" alias="' + alias(person, step) + '" label="' + terms[index] + '"/></Testlet>';
      });
      const assembled = await upload(person.booklet + '.xml', xml('Booklet', 'testcenter-booklet-xml/18.0',
        '<Metadata><Id>' + person.booklet + '</Id><Label>Eigenes Testheft ' + person.name + '</Label></Metadata>' +
        '<BookletConfig><Config key="test_state_buffer_time">250</Config><Config key="toolbar_show_time_left">TRUE</Config></BookletConfig>' +
        '<Units>' + testlets.join('') + '</Units>'));
      assert.equal(assembled.workspaceAvailability.status, 'available');
    }
    const logins = entries.map(person => '<Login name="' + person.name + '" pw="' + password +
      '" mode="run-hot-return"><Booklet>' + person.booklet + '</Booklet></Login>');
    await upload('owned-roster.xml', xml('Testtakers', 'testcenter-testtaker-xml/18.0',
      '<Metadata/><Profiles><GroupMonitor><Profile id="full" label="Vollständig" view="full" groupColumn="show" ' +
      'bookletColumn="show" blockColumn="show" unitColumn="show" autoselectNextBlock="yes"/></GroupMonitor></Profiles>' +
      '<Group id="' + group + '" label="Eigene Gruppe">' + logins.join('') +
      '<Login name="' + monitor + '" pw="' + password + '" mode="monitor-group"><Profile id="full"/></Login></Group>'));
  }
  // Persist the Source-format closed clock before either participant opens its live Player.
  for (const person of people.slice(0, 2)) {
    const {token} = await services.originalSession.login({name: person.name, password});
    const testNumber = await services.originalTest.create({token, bookletName: person.booklet});
    await services.originalTest.read({token, testNumber});
    const fields = {CURRENT_UNIT_ID: alias(person, intro), TESTLETS_TIMELEFT: JSON.stringify({[timed]: 0})};
    await services.originalTest.patchState({token, testNumber, patch: Object.entries(fields).map(([key, content], index) =>
      ({key, content, timeStamp: 100 + index}))});
    closed.set(person.name, testNumber);
  }
  ({token: foreignMonitorToken} = await services.originalSession.login({name: foreign.monitor, password}));
}

function persisted(sqliteFile) {
  const db = new DatabaseSync(sqliteFile, {readOnly: true});
  try {
    db.exec('PRAGMA busy_timeout=1000');
    const runs = db.prepare(`SELECT n.test_number AS number, n.test_run_id AS runId, n.participant_session_id AS person,
      n.workspace_id AS workspace, r.locked, json_extract(r.original_test_state_json,'$.CURRENT_UNIT_ID') AS unit,
      json_extract(r.original_test_state_json,'$.CONTROLLER') AS controller,
      json_extract(r.original_result_state_json,'$.nativeTestletTimers') AS timers
      FROM original_test_numbers n JOIN test_runs r ON n.test_run_id=r.test_run_id ORDER BY n.test_number`)
      .all().map(row => ({...row, timers: row.timers ? JSON.parse(row.timers) : null}));
    const commands = db.prepare(`SELECT command_number AS command, test_number AS number, test_run_id AS runId,
      participant_session_id AS person, commander_participant_session_id AS actor, keyword, executed,
      arguments_json AS commandArgs FROM original_native_commands ORDER BY command_number, test_number`).all()
      .map(row => ({...row, commandArgs: JSON.parse(row.commandArgs)}));
    const actor = db.prepare('SELECT participant_session_id AS id FROM original_person_numbers WHERE original_login_key=?')
      .get(owned.monitor);
    return {runs, commands, actor};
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
  const listed = nativeBrowserReply(page, 'GET', snapshotPath(owned), 200);
  await page.locator('[data-cy=gm-card-0]').getByRole('button', {name: 'Gruppen-Monitor Starten', exact: true}).click();
  await page.waitForURL(url => url.pathname === '/app/group-monitor/' + owned.group + '/full');
  const reply = await listed;
  assert.equal(await reply.request().headerValue('authtoken'), identity.token);
  return {token: identity.token, list: await reply.json()};
}

async function waitForUnit(read, actor, unitAlias) {
  const deadline = Date.now() + 15_000;
  let state;
  do {
    state = (await read('/test/' + actor.id, actor.token)).laststate;
    if (state.CURRENT_UNIT_ID === unitAlias && state.CONTROLLER === 'RUNNING') return;
    await wait(100);
  } while (Date.now() < deadline);
  assert.deepEqual([state.CURRENT_UNIT_ID, state.CONTROLLER], [unitAlias, 'RUNNING']);
}

await withOwnedNativeParticipantBrowser({scenario: 'native-monitor-auto-next', seed,
  async run({browser, base, password, output, sqliteFile, read}) {
    const errors = [];
    const wire = [];
    const report = {passed: false, browser: browser.version(), jumps: []};
    let activePage;
    let stage = 'independent real native participant fixtures';
    const page = async (width = 1280) => {
      activePage = await browser.newPage({viewport: {width, height: 844}, locale: 'de-DE'});
      activePage.setDefaultTimeout(20000);
      activePage.on('pageerror', error => errors.push(String(error)));
      return activePage;
    };
    const open = async (person, width) => {
      const tab = await page(width);
      const identity = await launchOwnedNativeParticipant(tab, base, person.name, password, person.booklet);
      if (closed.has(person.name)) assert.equal(identity.id, closed.get(person.name));
      const player = tab.frameLocator('iframe.unitHost').getByText('Aufgabe läuft', {exact: true});
      await player.waitFor();
      const actor = {...identity, person, tab, player};
      await waitForUnit(read, actor, alias(person, intro));
      return actor;
    };
    const state = (persistedState, actor) => {
      const run = persistedState.runs.find(row => row.number === actor.id);
      assert.ok(run, 'Missing persisted native Test ' + actor.id);
      return run;
    };
    try {
      const a = await open(people[0], 390);
      const b = await open(people[1], 1280);
      const decoy = await open(people[2], 1280);
      const outsider = await open(people[3], 390);
      const selected = [a, b];
      const ownedIds = ids([a.id, b.id, decoy.id]);
      assert.equal(new Set([...ownedIds, outsider.id]).size, 4);
      const initial = persisted(sqliteFile);
      assert.notEqual(state(initial, a).workspace, state(initial, outsider).workspace);
      assert.deepEqual(initial.commands, []);

      stage = 'real species highlight and three-stage target selection';
      const monitor = await page();
      monitor.on('request', request => {
        if (new URL(request.url()).pathname === commandPath && request.method() === 'PUT') wire.push(request.postDataJSON());
      });
      const operator = await monitorLogin(monitor, base, password);
      assert.deepEqual(ids(operator.list.map(row => row.testId)), ownedIds);
      await read(snapshotPath(owned), foreignMonitorToken, 403);
      await read(snapshotPath(foreign), operator.token, 403);
      await read('/test/' + a.id, outsider.token, 403);
      const row = actor => monitor.locator('tc-test-session[data-test-id="' + actor.id + '"]');
      const block = (actor, ordinal) => row(actor).locator('[data-cy=gm-testlet-select]').nth(ordinal - 1);
      const jump = monitor.locator('[data-cy=GM_jump_button]');
      const autoAll = monitor.locator('[data-cy=GM_control_all_tests]').getByRole('switch');
      if (await autoAll.getAttribute('aria-checked') === 'true' && await autoAll.isEnabled()) await autoAll.click();
      for (const actor of [a, b, decoy]) await block(actor, 2).waitFor();
      for (const actor of selected) {
        await block(actor, 3).locator('mat-icon[data-mat-icon-name=timer_off] svg').waitFor();
        const box = row(actor).getByRole('checkbox');
        if (await box.isChecked()) await box.uncheck();
      }
      const decoyBox = row(decoy).getByRole('checkbox');
      if (await decoyBox.isChecked()) await decoyBox.uncheck();
      const cohort = ids(selected.map(actor => actor.id));
      const checkSelection = expected => monitor.waitForFunction(expectedIds => {
        const checked = [...document.querySelectorAll('tc-test-session')]
          .filter(row => row.querySelector('input[type=checkbox]:checked'))
          .map(row => row.getAttribute('data-test-id')).sort();
        return JSON.stringify(checked) === JSON.stringify(expectedIds);
      }, expected);
      const marker = async (className, ordinal) => (await Promise.all([a, b, decoy].map(async actor => {
        const target = block(actor, ordinal);
        const classes = await target.count() ? (await target.getAttribute('class')).split(/\s+/u) : [];
        return classes.includes(className) ? actor.id : null;
      }))).filter(Boolean);
      const colors = await Promise.all([a, b, decoy].map(actor => row(actor).evaluate(element =>
        getComputedStyle(element).backgroundColor)));
      assert.equal(colors[0], colors[1]);
      assert.notEqual(colors[0], colors[2]);
      await block(a, 2).hover();
      assert.deepEqual(await marker('marked', 2), [a.id, b.id]);
      await monitor.getByRole('heading', {name: 'Test-Steuerung', exact: true}).hover();
      assert.deepEqual(await marker('marked', 2), []);
      await block(a, 2).click();
      await checkSelection([a.id]);
      assert.deepEqual(await marker('selected', 2), [a.id]);
      await block(a, 2).click();
      await checkSelection(cohort);
      assert.deepEqual(await marker('selected', 2), [a.id, b.id]);
      await block(a, 2).click();
      await checkSelection([]);
      assert.deepEqual(await marker('selected', 2), []);
      assert.equal(await jump.isDisabled(), true);
      await block(a, 2).click();
      await block(a, 2).click();
      await jump.getByText('Block 2', {exact: true}).waitFor();
      const header = monitor.getByRole('columnheader',{name:'Auswahl',exact:true});
      const all = header.getByRole('checkbox',{name:'Alle Tests markieren',exact:true});
      const sort = header.getByRole('button',{name:'Nach Auswahl sortieren',exact:true});
      assert.equal(await monitor.getByRole('columnheader',{name:'Status',exact:true}).getByRole('button',{name:'Status',exact:true}).count(),1);
      assert.equal(await sort.getByRole('checkbox').count(),0);
      await all.focus();
      await monitor.keyboard.press('Tab');
      assert.ok(await sort.evaluate(button => button === document.activeElement));
      assert.deepEqual(await sort.evaluate(button => {
        const {left, right, top, width, height} = button.getBoundingClientRect();
        return {
          target: width >= 24 && height >= 24 ? 'ok' : [width, height],
          opacity: getComputedStyle(button.querySelector('svg')).opacity,
          hit: [left + 1, (left + right) / 2, right - 1].map(x => {
            const element = document.elementFromPoint(x, top + height / 2);
            return button.contains(element) ? 'button' : element?.className;
          })
        };
      }), {target:'ok', opacity:'1', hit:['button','button','button']},
      'The sort button stays visible on focus and clear of both adjacent controls.');
      const checkOrder = expected => monitor.waitForFunction(expectedIds =>
        JSON.stringify([...document.querySelectorAll('tc-test-session')].map(row => row.getAttribute('data-test-id'))) ===
        JSON.stringify(expectedIds), expected);
      await sort.press('Enter');
      // The initial name order can already match the first selection sort.
      // Wait for that sort to render before reading the order or sending Enter again.
      await header.and(monitor.locator('[aria-sort=ascending]')).waitFor();
      await checkOrder([a.id, b.id, decoy.id]);
      assert.equal(await header.getAttribute('aria-sort'),'ascending');
      await checkSelection(cohort);
      await sort.press('Enter');
      await header.and(monitor.locator('[aria-sort=descending]')).waitFor();
      await checkOrder([decoy.id, a.id, b.id]);
      assert.equal(await header.getAttribute('aria-sort'),'descending');
      await checkSelection(cohort);
      console.log('native_monitor_auto_next=selection-and-keyboard-sorting-are-independent:passed');

      const dispatch = async (step, description, click) => {
        const produced = selected.map(actor => monitor.waitForResponse(response => {
          if (new URL(response.url()).pathname !== commandPath || response.request().method() !== 'PUT') return false;
          return response.request().postDataJSON().arguments?.[1] === alias(actor.person, step);
        }));
        const received = selected.map(actor => nativeBrowserReply(actor.tab, 'PATCH',
          path => path.startsWith('/test/' + actor.id + '/command/') && path.endsWith('/executed')));
        for (const task of produced) void task.catch(() => {});
        await click();
        const [commands, acknowledgements] = await Promise.all([Promise.all(produced), Promise.all(received)]);
        for (const [index, actor] of selected.entries()) {
          assert.equal(commands[index].status(), 201);
          assert.equal(await commands[index].request().headerValue('authtoken'), operator.token);
          const body = commands[index].request().postDataJSON();
          assert.equal(body.keyword, 'goto');
          const expected = ['id', alias(actor.person, step), description];
          assert.deepEqual(body.arguments, expected);
          assert.deepEqual(ids(body.testIds), [actor.id]);
          assert.equal(acknowledgements[index].status(), 200);
          assert.equal(await acknowledgements[index].request().headerValue('authtoken'), actor.token);
          const commandId = new URL(acknowledgements[index].url()).pathname.split('/').at(-2);
          assert.match(commandId, /^[1-9][0-9]*$/u);
          report.jumps.push({step, number: actor.id, commandId, arguments: expected});
        }
      };

      stage = 'separate real first aliases and automatic selection of timed Block 3';
      await dispatch(middle, '', () => jump.click());
      await jump.getByText('Block 3', {exact: true}).waitFor();
      await checkSelection(cohort);
      assert.deepEqual(await marker('selected', 3), [a.id, b.id]);
      for (const actor of selected) {
        await actor.tab.waitForURL(url => url.pathname === '/app/native-test/' + actor.id + '/u/2');
        await actor.player.waitFor();
        await waitForUnit(read, actor, alias(actor.person, middle));
      }
      await monitor.screenshot({path: join(output, 'automatic-timed-target.png')});

      stage = 'tightest authored timer bound, cancel and real scoped two-minute reopen';
      const dialog = monitor.getByRole('dialog');
      const timerInput = dialog.locator('#setTimer');
      const confirm = dialog.getByRole('button', {name: 'OK', exact: true});
      const openDialog = async () => {
        await jump.click();
        await timerInput.waitFor();
        assert.equal(await timerInput.inputValue(), '3');
        assert.equal(await timerInput.getAttribute('max'), '3');
      };
      await openDialog();
      await monitor.screenshot({path: join(output, 'closed-timer-dialog.png')});
      await dialog.getByRole('button', {name: 'Abbrechen', exact: true}).click();
      await dialog.waitFor({state: 'detached'});
      assert.equal(wire.length, 2);
      await openDialog();
      await timerInput.fill('4');
      await confirm.click();
      await dialog.waitFor({state: 'detached'});
      assert.equal(wire.length, 2, 'An out-of-range time cannot send a native command');
      await openDialog();
      await timerInput.fill('2');
      const clocks = selected.map(actor => nativeBrowserReply(actor.tab, 'PATCH', '/test/' + actor.id + '/timer', 200));
      await dispatch(timed, '| closed timeblock reopened - new remaining time 2', () => confirm.click());
      await jump.getByText('Block 3', {exact: true}).waitFor({state: 'detached'});
      await checkSelection(cohort);
      assert.equal(await monitor.locator('[data-cy=gm-testlet-select].selected').count(), 0);
      await jump.click();
      await monitor.getByText('Kein Zielblock ausgewählt', {exact: true}).waitFor();
      for (const [index, actor] of selected.entries()) {
        const clock = await (await clocks[index]).json();
        assert.equal(clock.testletKey, timed);
        assert.equal(clock.status, 'running');
        assert.ok(clock.remainingMilliseconds > 0 && clock.remainingMilliseconds <= 120_000);
        await actor.tab.waitForURL(url => url.pathname === '/app/native-test/' + actor.id + '/u/3');
        await actor.player.waitFor();
        await waitForUnit(read, actor, alias(actor.person, timed));
        await actor.tab.locator('[data-cy=time-value]').waitFor();
      }

      stage = 'reload and durable recipient, actor, clock and decoy scope';
      await a.tab.reload();
      await a.tab.waitForURL(url => url.pathname === '/app/native-test/' + a.id + '/u/3');
      await a.player.waitFor();
      await a.tab.locator('[data-cy=time-value]').waitFor();
      await waitForUnit(read, a, alias(a.person, timed));
      await waitForUnit(read, decoy, alias(decoy.person, intro));
      await waitForUnit(read, outsider, alias(outsider.person, intro));
      const final = persisted(sqliteFile);
      assert.equal(wire.length, 4);
      assert.equal(final.commands.length, 4);
      assert.equal(new Set(report.jumps.map(command => command.commandId)).size, 4);
      for (const command of report.jumps) {
        const run = final.runs.find(row => row.number === command.number);
        const durable = final.commands.find(row => row.command === command.commandId);
        assert.deepEqual(durable, {command: command.commandId, number: run.number, runId: run.runId,
          person: run.person, actor: final.actor.id, keyword: 'goto', executed: 1, commandArgs: command.arguments});
      }
      for (const actor of selected) {
        const run = state(final, actor);
        const timer = run.timers[timed];
        assert.equal(run.person, state(initial, actor).person);
        assert.equal(run.runId, state(initial, actor).runId);
        assert.equal(run.unit, alias(actor.person, timed));
        assert.equal(run.controller, 'RUNNING');
        assert.equal(timer.reopenCommandId, report.jumps.find(command => command.step === timed && command.number === actor.id).commandId);
        assert.equal(timer.status, 'running');
        assert.equal(Date.parse(timer.expiresAt) - Date.parse(timer.startedAt), 120_000);
        assert.equal(timer.durationSeconds, actor.person.minutes * 60);
      }
      for (const actor of [decoy, outsider]) assert.deepEqual(state(final, actor), state(initial, actor));
      assert.deepEqual(errors, []);
      await monitor.screenshot({path: join(output, 'native-jump-completed.png')});
      Object.assign(report, {passed: true, steps: [middle, timed], sameSpecies: ids(selected.map(actor => actor.id)),
        differentSpecies: decoy.id, foreign: outsider.id, maxMinutes: 3, grantedSeconds: 120, durableGoTo: final.commands});
      console.log('native-monitor-auto-next passed ' + output);
      console.log('native_monitor_auto_next=accepted-targets-advance-with-a-durable-two-minute-grant:passed');
    } catch (error) {
      Object.assign(report, {stage, error: String(error), url: activePage?.url(), errors});
      if (activePage) await activePage.screenshot({path: join(output, 'failure.png')}).catch(() => {});
      throw error;
    } finally {await writeFile(join(output, 'result.json'), JSON.stringify({...report, wire}, null, 2) + '\n');}
  }
});
