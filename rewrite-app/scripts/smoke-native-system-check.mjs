import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdir, mkdtemp, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright';
import {createSqliteFirstSliceStorage} from '@testcenter-rewrite-app/sqlite-store';
import {createFirstSliceServices} from '@testcenter-rewrite-app/application';
import {prepareOriginalXmlSchemaValidator} from '../packages/application/dist/packages/application/src/original-xml-schema.js';
import {setupNativeSystemCheck, systemCheckXml, systemCheckRoster} from './native-system-check-fixture.mjs';
import {prepareNativeNetworkChecks, runNativeNetworkChecks, sourceNetwork} from './native-system-check-network-smoke.mjs';
import {isSupervisedSmokeChild, runSupervisedSmoke, reportSmokePhase} from './supervised-smoke.mjs';
import {raceWithSmokeDeadline} from './smoke-deadline.mjs';
import {runNativeAnonymousSystemChecks} from './native-system-check-anonymous-smoke.mjs';
import {runNativeSystemCheckUploadChecks} from './native-system-check-upload-smoke.mjs';
import {runNativeSystemCheckHeaderChecks} from './native-system-check-header-smoke.mjs';
import {runNativeSystemCheckOfflineChecks} from './native-system-check-offline-smoke.mjs';
import {stopNativeSmokeServer} from './native-monitor-smoke-io.mjs';

const root = process.env.UI_SMOKE_ARTIFACT_DIR ? resolve(process.env.UI_SMOKE_ARTIFACT_DIR) : await mkdtemp(join(tmpdir(), 'owned-native-syscheck-ui-'));
if (!isSupervisedSmokeChild(import.meta.url)) {
  process.exitCode = await runSupervisedSmoke({entry: fileURLToPath(import.meta.url), artifactDirectory: join(root, 'native-system-check-supervision'),
    env: {...process.env, UI_SMOKE_ARTIFACT_DIR: root}, phaseTimeoutMs: 60000, totalTimeoutMs: 240000});
} else {
  const out = join(root, 'native-system-check'); await mkdir(out, {recursive: true});
  const checks = [], errors = [], wire = [], reportBodies = [], lifecycleReceipts = [];
  let browser, server, storage, page;
  const mark = label => {checks.push(label); reportSmokePhase(label);};
  try {
    reportSmokePhase('native-system-check-owned-fixture');
    const file = join(await mkdtemp(join(out, 'runtime-')), 'owned.sqlite');
    storage = createSqliteFirstSliceStorage(file);
    const validator = await prepareOriginalXmlSchemaValidator(resolve(process.env.FIRST_SLICE_XML_SCHEMA_CACHE || '.data/original-xml-schemas'), false);
    const repository = storage.repository, services = createFirstSliceServices({repository, originalXmlSchemaValidator: validator, xmlSchemaProfile: 'original-19'});
    const setup = await setupNativeSystemCheck(services, repository);
    await setup.upload('people.xml',systemCheckRoster());
    await prepareNativeNetworkChecks(setup);
    const metadata = {$schema: 'https://raw.githubusercontent.com/verona-interfaces/metadata/master/verona-module-metadata.json', id: 'owned-native-syscheck-player', version: '1.0.0', specVersion: '6.0', metadataVersion: '2.0', type: 'player', name: [{lang: 'de', value: 'Owned native Systemcheck Player'}]};
    const player = `<!doctype html>
      <html><script type="application/ld+json">${JSON.stringify(metadata)}</script>
      <body>
        <label>Owned Systemcheck answer<input aria-label="Owned Systemcheck answer" disabled></label>
        <button type="button" disabled>Keep only the current answer</button>
        <script>
          let sessionId;
          const input = document.querySelector("input");
          const keep = document.querySelector("button");
          addEventListener("message", event => {
            if (event.data?.type !== "vopStartCommand") return;
            window.ownedSystemCheckPlayerConfig = event.data.playerConfig;
            sessionId = event.data.sessionId;
            document.body.dataset.definitionType = event.data.unitDefinitionType ?? "unspecified";
            input.disabled = false;
            keep.disabled = false;
            document.body.dataset.started = "true";
          });
          const send = unitState => parent.postMessage({type:"vopStateChangedNotification", sessionId, unitState}, "*");
          input.addEventListener("input", () => send({
            dataParts: {answer: input.value, preview: "Temporary response"},
            unitStateDataType: "owned-syscheck-preview",
            responseProgress: "complete",
            presentationProgress: "complete"
          }));
          keep.addEventListener("click", () => send({
            dataParts: {answer: input.value},
            unitStateDataType: "owned-syscheck-response"
          }));
          parent.postMessage({type:"vopReadyNotification", metadata:{specVersion:"6.0"}}, "*");
        </script>
      </body></html>`;
    await setup.upload('owned-native-syscheck-player-1.0.html', player, 'text/html');
    await setup.upload('flow-unit.xml', systemCheckXml('Unit', '<Metadata><Id>R101.UNIT</Id><Label>Owned Systemcheck Unit</Label></Metadata><Definition player="owned-native-syscheck-player-1.0">{"owned":true}</Definition>'));
    const questions = '<Q id="heading" type="header" prompt="Owned questions"/><Q id="answer" type="string" prompt="Owned required answer" required="true"/><Q id="agree" type="check" prompt="Owned required agreement" required="true"/><Q id="choice" type="select" prompt="Owned selection">A#B</Q><Q id="radio" type="radio" prompt="Owned radio">C#D</Q><Q id="notes" type="text" prompt="Owned notes"/>';
    await setup.upload('flow-check.xml', systemCheckXml('SysCheck', '<Metadata><Id>R101.FLOW</Id><Label>Owned native flow</Label><Description>Owned native flow description</Description></Metadata><Config unit="R101.UNIT" savekey="owned-key"><UploadSpeed min="1" good="2" maxSequenceRepetitions="1">64,128</UploadSpeed><DownloadSpeed min="1" good="2" maxSequenceRepetitions="1">64,128</DownloadSpeed>' + questions + '</Config>'));
    const singleWorkspace = await services.platform.createWorkspace({tenantKey: setup.scope.tenantKey, workspaceKey: 'single', displayName: 'Owned single Systemcheck'});
    const singleScope = {tenantKey: setup.scope.tenantKey, workspaceKey: singleWorkspace.workspaceKey};
    await services.contentIntake.uploadWorkspaceFile({...singleScope, fileName: 'single.xml', mediaType: 'application/xml', sourceDocument: systemCheckXml('SysCheck', '<Metadata><Id>R101.SINGLE</Id><Label>Owned single check</Label></Metadata><Config skipnetwork="true" savekey="owned-key"><Q id="single" type="string" prompt="Owned single answer"/></Config>')});
    await services.workspaceAdminRead.importParticipantRoster({...singleScope, rosterText: systemCheckXml('Testtakers', '<Metadata/><Group id="R101.SINGLE.GROUP" label="Owned single group"><Login name="r101-single" pw="owned-r98-theme-password" mode="sys-check-login"/></Group>')});
    const reports = async () => (await repository.listWorkspaceActivityEventsByWorkspace(setup.ids.tenantId, setup.ids.workspaceId)).filter(event => event.eventType === 'system_check_report_saved');
    server = spawn(process.execPath, [resolve('scripts/native-system-check-server.mjs')], {
      stdio: ['ignore', 'ignore', 'inherit', 'ipc'], env: {...process.env, FIRST_SLICE_STORE: 'sqlite', FIRST_SLICE_SQLITE_FILE: file,
        FIRST_SLICE_BOOTSTRAP_DEMO: 'false', FIRST_SLICE_OPERATOR_AUTH_REQUIRED: 'true', FIRST_SLICE_XML_SCHEMA_PROFILE: 'original-19', REQUIRE_LOGIN_PASSWORD: 'false',
        FIRST_SLICE_PROOF_OF_WORK_SCOPES: 'participant,second_code', FIRST_SLICE_PROOF_OF_WORK_SECRET: 'owned-native-system-check-smoke-secret', FIRST_SLICE_PROOF_OF_WORK_PREVIOUS_SECRET: '', FIRST_SLICE_PROOF_OF_WORK_MAX_NUMBER: '12', FIRST_SLICE_PROOF_OF_WORK_TTL_MS: '60000'}
    });
    const port = await raceWithSmokeDeadline(new Promise((done, reject) => {server.once('message', message => done(message.port)); server.once('error', reject); server.once('exit', () => reject(Error('Owned Systemcheck API exited.')));}), 20000, () => {throw Error('Owned Systemcheck API startup timed out.');});
    const base = 'http://127.0.0.1:' + port, flow = '/app/check/' + setup.workspaceNumber + '/R101.FLOW/w';
    const ci = process.env.CI === 'true';
    const headful = ['1', 'true', 'yes', 'on'].includes((process.env.UI_SMOKE_HEADFUL ?? '').toLowerCase());
    browser = await chromium.launch({
      headless: ci && !headful,
      channel: process.env.UI_SMOKE_BROWSER_CHANNEL || (ci ? undefined : 'chrome')
    });
    page = await browser.newPage({viewport: {width: 1280, height: 850}}); page.setDefaultTimeout(20000);
    // IQB's CDK autosize measures one row with integer clientHeight and
    // multiplies by minRows. At 15.5 CSS px per row this is 64 px, not 62.
    const initialNotesHeight = await page.evaluate(() => {
      const field = document.createElement('textarea');
      field.rows = 1;
      field.style.cssText = 'padding: 0; border: 0';
      document.body.appendChild(field);
      const height = field.clientHeight;
      field.remove();
      return 4 * height;
    });
    assert.ok(initialNotesHeight > 0);
    page.on('pageerror', error => errors.push(String(error)));
    page.on('request', request => {
      const path = new URL(request.url()).pathname, headers = request.headers();
      if (path.includes('/sys-check/') || path === '/session' || path === '/system/time' || path.startsWith('/speed-test/')) {
        wire.push({method: request.method(), path, nativeToken: !!headers.authtoken, canonicalToken: !!headers.authorization});
        if (path.endsWith('/report') && request.method() === 'PUT') reportBodies.push(request.postDataJSON());
      }
    });
    const login = async name => {
      await page.goto(base + '/app/native-start'); await page.locator('input[name="name"]').fill(name);
      await page.locator('[data-cy="login-user"]').click(); await page.locator('input[name="password"]').fill('owned-r98-theme-password');
      if (name === 'r101-single') await page.evaluate(() => {
        let offered = false;
        const observer = new MutationObserver(() => {
          if (document.querySelector('[data-cy="syscheck-R101.SINGLE"]')) offered = true;
        });
        observer.observe(document.documentElement, {subtree: true, childList: true, attributes: true, attributeFilter: ['data-cy']});
        Reflect.set(window, 'finishSingleCheckObservation', () => { observer.disconnect(); return offered; });
      });
      await page.locator('[data-cy="login-user"]').click();
    };
    const openFlow = async () => {
      await page.locator('[data-cy="syscheck-R101.FLOW"]').click();
      await page.locator('#syscheck-next-step:not([disabled])').waitFor();
    };
    const next = async letter => {
      await page.locator('#syscheck-next-step').click(); await page.waitForURL(new RegExp('/' + letter + '$'));
      // The URL changes before the report and its required prompts are painted.
      if (letter === 'r') await page.locator('#saveSystemCheckReportButton').waitFor();
    };
    const fillQuestions = async () => {
      await page.locator('#answer').fill('Owned native answer'); await page.locator('#agree input').check();
      await page.locator('#choice').click(); await page.getByRole('option', {name: 'B', exact: true}).click();
      await page.locator('#radio').getByLabel('D', {exact: true}).check(); await page.locator('#notes').fill('Owned multiline notes');
    };
    const directoryResponse = await page.request.get(base + '/sys-checks');
    assert.equal(directoryResponse.status(), 200);
    const expectedChoices = (await directoryResponse.json())
      .filter(row => String(row.workspaceId) === String(setup.workspaceNumber))
      .map(row => row.name);
    // flow-check.xml, syscheck-unit.xml, syscheck.xml in the IQB directory.
    // They were uploaded in reverse order and their IDs sort differently.
    const sampleChoices = ['R101.FLOW', 'R99.UNITCHECK', 'R98.CHECK'];
    assert.deepEqual(expectedChoices.filter(id => sampleChoices.includes(id)), sampleChoices);
    await login('r98-syscheck');
    await page.locator('[data-cy="syscheck-R101.FLOW"]').waitFor();
    await page.waitForFunction(() => document.title === 'IQB-Testcenter | Anmelden');
    // Three flow fixtures, one restart scenario and the seven recorded IQB network cases.
    assert.equal(await page.locator('[data-cy^="syscheck-"]').count(), 4 + sourceNetwork.networkCases.length);
    assert.equal(await page.getByText('Für diese Anmeldung wurde kein Test gefunden.', {exact: true}).count(), 0);
    mark('native-system-check-source-starter-selection');
    const assertChoiceOrder = async () => {
      const shown = await page.locator('[data-cy^="syscheck-"]').evaluateAll(buttons =>
        buttons.map(button => button.getAttribute('data-cy').slice('syscheck-'.length)));
      assert.deepEqual(shown, expectedChoices);
    };
    await assertChoiceOrder();
    const [restored] = await Promise.all([
      page.waitForResponse(response => response.request().method() === 'GET' &&
        new URL(response.url()).pathname === '/session' && response.status() === 200),
      page.reload()
    ]);
    await page.locator('[data-cy="syscheck-R101.FLOW"]').waitFor();
    const session = await restored.json();
    assert.deepEqual(session.access.sysCheck, expectedChoices);
    assert.deepEqual(session.claims.sysCheck.map(row => row.id), expectedChoices);
    await assertChoiceOrder();
    mark('native-system-check-starter-file-order-after-login-and-reload');
    await openFlow();
    await page.screenshot({path: join(out, 'welcome.png')});
    assert.equal(await page.locator('.system-check-login').count(), 0);
    await next('n'); await page.locator('#systemCheckNetworkStatus').filter({hasText: 'Die folgenden Netzwerkeigenschaften wurden festgestellt:'}).waitFor();
    await page.locator('#syscheck-next-step:not([disabled])').waitFor();
    assert.ok(wire.some(row => row.path.startsWith('/speed-test/random-package/64&uid=')));
    mark('native-system-check-real-time-and-network');
    await next('u');
    const playerFrame = page.frameLocator('app-original-system-check-unit iframe');
    const answer = playerFrame.getByLabel('Owned Systemcheck answer');
    await answer.fill('Owned opaque Player answer');
    const playerBody = playerFrame.locator('body');
    assert.equal(await playerBody.getAttribute('data-definition-type'), 'unspecified');
    assert.deepEqual(await playerBody.evaluate(() => window.ownedSystemCheckPlayerConfig), {logPolicy: 'disabled'});
    const sandbox = await page.locator('app-original-system-check-unit iframe').getAttribute('sandbox');
    assert.ok(sandbox.includes('allow-scripts')); assert.ok(!sandbox.includes('allow-same-origin'));
    const viewport = page.viewportSize();
    const fitsBeforeResize = await page.locator('#originalSystemCheckUnit iframe').evaluate(frame => {
      const box = frame.getBoundingClientRect();
      const nav = document.querySelector('#originalSystemCheckPageNavigation').getBoundingClientRect();
      return {
        right: box.right - innerWidth,
        bottom: box.bottom - nav.top
      };
    });
    assert.ok(fitsBeforeResize.right <= 1 && fitsBeforeResize.bottom <= 1,
      'Initial Player frame overflow in pixels ' + JSON.stringify(fitsBeforeResize));
    mark('native-system-check-first-frame-fits-above-page-navigation-before-resizing');
    await page.setViewportSize({width: 390, height: 844});
    await page.waitForFunction(() => {
      const host = document.querySelector('#originalSystemCheckUnit');
      const title = document.querySelector('#originalSystemCheckUnitTitle');
      const iframe = host?.querySelector('iframe');
      return iframe && title && iframe.clientHeight === host.clientHeight - 5 &&
        title.getBoundingClientRect().bottom <= iframe.getBoundingClientRect().top;
    });
    await page.setViewportSize(viewport);
    await playerBody.evaluate(() => {
      const shortPages = [{id: '1', label: 'First page'}, {id: '2', label: 'Second page'}];
      const publishPage = (currentPage, validPages = shortPages) => window.parent.postMessage({
        type: 'vopStateChangedNotification', sessionId, playerState: {currentPage, validPages}
      }, '*');
      window.addEventListener('message', ({data}) => {
        if (data?.type === 'vopPageNavigationCommand') document.body.dataset.requestedPage = data.target;
      });
      window.publishOwnedPage = publishPage;
      window.publishLongPage = currentPage => publishPage(currentPage, Array.from({length: 24}, (_, index) =>
        ({id: String(index + 1), label: 'Page ' + (index + 1)})));
      publishPage('1');
    });
    const forward = page.locator('[data-cy="page-navigation-forward"]');
    const backward = page.locator('[data-cy="page-navigation-backward"]');
    const pageButton = index => page.locator(`[data-cy="page-navigation-${index}"] button`);
    await pageButton(0).and(page.locator('[aria-checked="true"]')).waitFor();
    await forward.click();
    await playerFrame.locator('body[data-requested-page="2"]').waitFor();
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(resolve)));
    assert.equal(await pageButton(0).getAttribute('aria-checked'), 'true');
    assert.ok(await backward.isDisabled());
    assert.ok(await forward.isEnabled());
    await playerBody.evaluate(() => window.publishOwnedPage('2'));
    await pageButton(1).and(page.locator('[aria-checked="true"]')).waitFor();
    assert.ok(await backward.isEnabled());
    assert.ok(await forward.isDisabled());
    await playerBody.evaluate(() => window.publishLongPage('19'));
    await pageButton(18).and(page.locator('[aria-checked="true"]')).waitFor();
    const expectPageVisible = async index => {
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      const controls = await page.locator('#originalSystemCheckPageNavigation').evaluate((nav, index) => {
        const hit = el => {
          const box = el.getBoundingClientRect();
          return box.left >= 0 && box.right <= innerWidth && box.top >= 0 && box.bottom <= innerHeight &&
            el.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2));
        };
        const strip = nav.querySelector('mat-button-toggle-group').getBoundingClientRect();
        const selected = nav.querySelector('[data-cy="page-navigation-' + index + '"]');
        const box = selected.getBoundingClientRect();
        const prev = nav.querySelector('[data-cy="page-navigation-backward"]');
        const next = nav.querySelector('[data-cy="page-navigation-forward"]');
        const fullyVisible = [...nav.querySelectorAll('mat-button-toggle')].every(button => {
          const b = button.getBoundingClientRect();
          return b.right <= strip.left + 2 || b.left >= strip.right - 2 ||
            (b.left >= strip.left - 1 && b.right <= strip.right + 1);
        });
        return {
          previous: hit(prev), next: hit(next),
          current: hit(selected) && box.left >= strip.left - 1 && box.right <= strip.right + 1,
          wholeNumbers: fullyVisible,
          // A hovered action is lifted by one pixel in the shared button theme.
          oneRow: Math.abs(prev.getBoundingClientRect().top - next.getBoundingClientRect().top) <= 1,
          clear: document.querySelector('#originalSystemCheckUnit iframe').getBoundingClientRect().bottom <=
            nav.getBoundingClientRect().top + 1,
          wide: document.documentElement.scrollWidth > innerWidth
        };
      }, index);
      assert.deepEqual(controls, {previous: true, next: true, current: true, wholeNumbers: true, oneRow: true, clear: true, wide: false},
        'The acknowledged page and both arrows must be reachable at ' + page.viewportSize().width + 'px');
    };
    for (const width of [721, 1280, 320, 667, 390]) {
      await page.setViewportSize({width, height: width === 667 ? 375 : 700});
      await expectPageVisible(18);
    }
    await forward.click();
    await playerFrame.locator('body[data-requested-page="20"]').waitFor();
    assert.equal(await pageButton(18).getAttribute('aria-checked'), 'true');
    await playerBody.evaluate(() => window.publishLongPage('20'));
    await pageButton(19).and(page.locator('[aria-checked="true"]')).waitFor();
    await expectPageVisible(19);
    await playerBody.evaluate(() => window.publishLongPage('2'));
    await pageButton(1).and(page.locator('[aria-checked="true"]')).waitFor();
    await expectPageVisible(1);
    await playerBody.evaluate(() => window.publishOwnedPage('2'));
    await pageButton(23).waitFor({state: 'detached'});
    assert.ok(await forward.isDisabled());
    await page.setViewportSize(viewport);
    mark('native-system-check-long-page-list-keeps-arrows-and-confirmed-page-visible-on-rotation');
    await playerFrame.getByRole('button', {name: 'Keep only the current answer'}).click();
    mark('native-system-check-opaque-player-handshake-response');
    await next('q'); await fillQuestions(); await page.screenshot({path: join(out, 'questionnaire.png')});
    const notes = page.locator('textarea#notes');
    assert.equal(await notes.evaluate(field => getComputedStyle(field).minHeight), initialNotesHeight + 'px');
    assert.equal(await notes.evaluate(field => field.getBoundingClientRect().height), initialNotesHeight);
    const arrowHeights = () => page.locator('#syscheck-previous-step > mat-icon, #syscheck-next-step > mat-icon')
      .evaluateAll(icons => icons.map(icon => icon.getBoundingClientRect().height));
    assert.deepEqual(await arrowHeights(), [24, 24]);
    await page.setViewportSize({width: viewport.width + 2, height: viewport.height});
    await page.waitForFunction(() => getComputedStyle(document.querySelector('textarea#notes')).minHeight === '96px');
    await page.setViewportSize(viewport);
    await next('r');
    await page.locator('#syscheck-previous-step').click(); await page.waitForURL(/\/q$/);
    assert.equal(await page.locator('#answer').inputValue(), 'Owned native answer');
    assert.equal(await page.locator('#agree input').isChecked(), true);
    await page.locator('#syscheck-previous-step').click(); await page.waitForURL(/\/u$/);
    await page.locator('#syscheck-previous-step').click(); await page.waitForURL(/\/n$/);
    await page.locator('#syscheck-previous-step').click(); await page.waitForURL(/\/w$/);
    await next('n'); await next('u'); await next('q');
    assert.equal(await page.locator('#answer').inputValue(), '');
    assert.equal(await page.locator('#agree input').isChecked(), false);
    await next('r');
    const reportButton = page.locator('#saveSystemCheckReportButton');
    const warnings = page.locator('#systemCheckQuestionnaireWarnings');
    const missingPrompts = async () => {
      await warnings.waitFor();
      return warnings.locator('li').allTextContents();
    };
    assert.deepEqual(await missingPrompts(), ['Owned required answer', 'Owned required agreement']);
    assert.ok(await reportButton.isDisabled());
    assert.equal(await reportButton.evaluate(button => getComputedStyle(button).opacity), '1',
      'Use the Material disabled colors without an additional opacity reduction');
    await page.locator('#syscheck-previous-step').click(); await page.waitForURL(/\/q$/);
    await page.locator('#answer').fill('Owned native answer');
    await next('r');
    assert.deepEqual(await missingPrompts(), ['Owned required agreement']);
    assert.ok(await reportButton.isDisabled());
    await page.locator('#syscheck-previous-step').click(); await page.waitForURL(/\/q$/);
    assert.equal(await page.locator('#answer').inputValue(), 'Owned native answer');
    await page.locator('#agree input').check();
    await page.locator('#answer').clear();
    await next('r');
    assert.deepEqual(await missingPrompts(), ['Owned required answer']);
    assert.ok(await reportButton.isDisabled());
    await page.locator('#syscheck-previous-step').click(); await page.waitForURL(/\/q$/);
    assert.ok(await page.locator('#agree input').isChecked());
    await fillQuestions();
    await next('r'); await page.screenshot({path: join(out, 'report.png')});
    assert.equal(await warnings.count(), 0);
    assert.ok(await reportButton.isEnabled());
    mark('native-system-check-lists-only-unanswered-required-prompts-after-each-return');
    await page.locator('#saveSystemCheckReportButton').click(); await page.locator('#globalConfirmationTitle').waitFor();
    assert.equal(await page.locator('#systemCheckSaveReportBackdrop').count(), 0);
    for (const id of ['syscheck-previous-step', 'saveSystemCheckReportButton', 'cancelSystemCheckReportButton']) {
      assert.ok(await page.locator('#' + id).evaluate(button => !button.disabled && button.closest('[inert]') !== null));
    }
    const saved = await reports(); assert.equal(saved.length, 1);
    assert.equal(saved[0].details.report.title, 'r98-syscheck');
    assert.deepEqual(saved[0].details.report.responses.map(({id, content, responseType}) => ({id, content, responseType})), [
      {id: 'answer', content: 'Owned opaque Player answer', responseType: 'owned-syscheck-response'}
    ]);
    assert.ok(saved[0].details.report.questionnaire.some(row => row.id === 'agree' && row.value === true));
    assert.ok(!Object.hasOwn(reportBodies[0], 'keyPhrase')); assert.ok(!Object.hasOwn(reportBodies[0], 'title'));
    await page.screenshot({path: join(out, 'saved-dialog.png')});
    await page.locator('#globalConfirmationCancelButton').click(); await page.waitForURL(/\/native-start$/);
    await page.waitForFunction(() => document.title === 'IQB-Testcenter | Systemcheck Owned native flow');
    mark('native-system-check-questionnaire-report-native-put-persistence');
    assert.ok(wire.every(row => !row.canonicalToken));
    assert.ok(wire.filter(row => row.path.includes('/sys-check/')).every(row => row.nativeToken));
    mark('native-system-check-no-canonical-bearer-or-admin-promotion');
    await runNativeNetworkChecks({page, base, server, mark, reportBodies});
    await page.goto(base + flow.replace(/\/w$/, '/q')); await page.waitForURL(/\/native-start$/);
    await page.goto(base + flow); await page.locator('#syscheck-next-step:not([disabled])').waitFor();
    mark('native-system-check-direct-welcome-and-fresh-child-route-guard');
    await next('n'); await page.locator('#syscheck-next-step:not([disabled])').waitFor();
    await next('u');
    const activePlayerBody = playerFrame.locator('body[data-started="true"]');
    await activePlayerBody.waitFor();
    const unitArrows = await arrowHeights();
    assert.equal(unitArrows.length, 2);
    await activePlayerBody.evaluate(() => parent.postMessage({
      type: 'vopRuntimeErrorNotification', sessionId,
      code: 'owned-systemcheck-error', message: 'Owned Systemcheck Player failure'
    }, '*'));
    const errorCard = page.locator('#originalSystemCheckUnitError');
    await errorCard.getByText('Fehler!', {exact: true}).waitFor();
    const publicMessage = 'Beim Abspielen der Unit ist folgender Laufzeitfehler aufgetreten: Owned Systemcheck Player failure';
    await errorCard.getByText(publicMessage, {exact: true}).waitFor();
    assert.deepEqual(await arrowHeights(), unitArrows);
    const errorIcon = errorCard.locator('mat-icon[data-mat-icon-name="error"]');
    assert.ok(await errorIcon.isVisible());
    assert.equal(await errorIcon.getAttribute('aria-hidden'), 'true');
    assert.equal(await page.locator('#participantVeronaPlayerErrorDetail').textContent(),
      'owned-systemcheck-error: Owned Systemcheck Player failure');
    assert.equal(await page.locator('#originalSystemCheckPageNavigation').count(), 0);
    assert.equal(await page.locator('#originalSystemCheckUnit .verona-player-content').isVisible(), false);
    await next('q');
    await page.locator('#syscheck-previous-step').click(); await page.waitForURL(/\/u$/);
    await activePlayerBody.waitFor();
    assert.equal(await errorCard.count(), 0);
    assert.deepEqual(await arrowHeights(), unitArrows);
    mark('native-system-check-player-error-card-and-recovery');
    let release; const held = new Promise(resolve => {release = resolve;}); let observed;
    const intercepted = new Promise(resolve => {observed = resolve;});
    await page.goto(base + '/app/native-start');
    const configPattern = '**/workspace/' + setup.workspaceNumber + '/sys-check/R101.FLOW';
    await page.route(configPattern, async route => {const response = await route.fetch(); observed(); await held; try {await route.fulfill({response});} catch { /* Browser canceled this owned request. */ }});
    await page.locator('[data-cy="syscheck-R101.FLOW"]').click(); await intercepted;
    await page.getByRole('link', {name: 'Gehe zur Startseite'}).click(); await page.waitForURL(/\/native-start$/);
    release(); await page.unroute(configPattern);
    assert.equal(await page.locator('app-original-system-check-content').count(), 0);
    mark('native-system-check-delayed-config-navigation-retirement');
    const token = await page.evaluate(() => localStorage.getItem('testcenter-native-monitor-session'));
    await page.goto(base + flow); await page.locator('#syscheck-next-step:not([disabled])').waitFor();
    const logout = await fetch(base + '/session', {method: 'DELETE', headers: {AuthToken: token}}); assert.equal(logout.status, 205);
    await page.waitForURL(/\/native-start$/);
    assert.equal(await page.locator('app-original-system-check-content').count(), 0);
    await page.waitForFunction(() => document.title === 'IQB-Testcenter | Anmelden');
    mark('native-system-check-revoked-person-retires-view');
    await login('r98-syscheck'); await page.locator('[data-cy="syscheck-R101.FLOW"]').waitFor();
    await openFlow(); await next('n');
    await page.locator('#systemCheckNetworkStatus').filter({hasText: 'Die folgenden Netzwerkeigenschaften wurden festgestellt:'}).waitFor();
    await next('u'); await page.frameLocator('app-original-system-check-unit iframe').getByLabel('Owned Systemcheck answer').fill('Owned private answer before expiry');
    const expiringToken = await page.evaluate(() => localStorage.getItem('testcenter-native-monitor-session'));
    const expiringPerson = (await services.originalAuthentication.read({token: expiringToken})).participantSession;
    await repository.updateParticipantSessionValidity({...expiringPerson, validUntil: new Date(Date.now() - 1000).toISOString()});
    const expired = await fetch(base + '/session', {headers: {AuthToken: expiringToken}});
    lifecycleReceipts.push({kind: 'server-confirmed-expired-person', status: expired.status}); assert.equal(expired.status, 410);
    await page.waitForURL(/\/native-start$/);
    assert.equal(await page.locator('app-original-system-check-content,app-verona-player-host iframe').count(), 0);
    assert.equal(await page.evaluate(() => localStorage.getItem('testcenter-native-monitor-session')), null);
    mark('native-system-check-real-expiry-retires-private-player-and-token');

    await login('r101-single'); await page.waitForURL(/\/R101\.SINGLE\/w$/);
    await page.locator('#syscheck-next-step:not([disabled])').waitFor();
    assert.equal(await page.evaluate(() => Reflect.get(window, 'finishSingleCheckObservation')()), false,
      'Direct opening must not offer a transient system check selection');
    mark('native-system-check-single-claim-login-autostart');
    await page.getByRole('link', {name: 'Gehe zur Startseite'}).click(); await page.waitForURL(/\/native-start$/);
    await page.locator('[data-cy="syscheck-R101.SINGLE"]').waitFor();
    await page.reload(); await page.waitForURL(/\/R101\.SINGLE\/w$/); await page.locator('#syscheck-next-step:not([disabled])').waitFor();
    mark('native-system-check-single-claim-fresh-restoration-shortcut-without-return-loop');
    const anonymous=await runNativeAnonymousSystemChecks({browser,out:join(out,'anonymous'),validator,mark});
    const administrativeUploads=await runNativeSystemCheckUploadChecks({browser,out:join(out,'upload-mode'),mark});
    const publicHeaders=await runNativeSystemCheckHeaderChecks({browser,out:join(out,'public-header'),mark});
    const offlineErrors=await runNativeSystemCheckOfflineChecks({browser,out:join(out,'offline-error'),mark});
    assert.deepEqual(errors, []);
    await writeFile(join(out, 'result.json'), JSON.stringify({success: true, browser: browser.version(), checks, wire, reportBodies,
      reportsPersisted: (await reports()).length, anonymous, administrativeUploads, publicHeaders, offlineErrors, lifecycleReceipts, errors, actualSourceFrontendReference: false, visualParityProven: false}, null, 2) + '\n');
  } catch (error) {
    errors.push(String(error));
    if (page) await page.screenshot({path: join(out, 'failure.png')}).catch(() => {});
    await writeFile(join(out, 'result.json'), JSON.stringify({success: false, checks, wire, lifecycleReceipts, errors, visualParityProven: false}, null, 2) + '\n');
    throw error;
  } finally {
    await browser?.close(); if (server) await stopNativeSmokeServer(server); await storage?.shutdown();
  }
}
