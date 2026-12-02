import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {nativeBrowserReply, nativeFixtureXml as xml, launchOwnedNativeParticipant,
  withOwnedNativeParticipantBrowser} from './native-participant-browser-fixture.mjs';
import {createSmokeRouteFailureGate} from './smoke-route-failure-gate.mjs';
import {raceWithSmokeDeadline} from './smoke-deadline.mjs';

const booklet = 'OWNED.NAVIGATION';
const originalUnit = 'OWNED.NAVIGATION.UNIT';
const first = 'owned-first', second = 'owned-second';
const actor = width => width === 1280 ? 'owned-navigation-desktop' : 'owned-navigation-mobile';
const controlActor = 'owned-navigation-control';
const field = page => page.frameLocator('iframe.unitHost').locator('textarea:not([disabled])');
const position = (page, id, index) => page.waitForURL(new RegExp(`/native-test/${id}/u/${index}(?:\\?|$)`));
const unit = (id, alias) => `/test/${id}/unit/${originalUnit}/alias/${alias}`;
const answerAt = (width, alias) => `Eigene Antwort ${width} ${alias}\n ä🙂 trailing  `;

async function seed({services, password}) {
  const tenantKey = 'owned-navigation', workspaceKey = 'own';
  await services.platform.createTenant({tenantKey, displayName: 'Owned navigation'});
  await services.platform.createWorkspace({tenantKey, workspaceKey, displayName: 'Owned navigation'});
  const upload = (fileName, sourceDocument, mediaType = 'application/xml') =>
    services.contentIntake.uploadWorkspaceFile({tenantKey, workspaceKey, fileName, sourceDocument, mediaType});
  await upload('owned-navigation-player.html', `<!doctype html><html>
<script type="application/ld+json">{"$schema":"https://raw.githubusercontent.com/verona-interfaces/metadata/master/verona-module-metadata.json","id":"owned-navigation-player","version":"1.2.3","specVersion":"6.0","metadataVersion":"2.0","type":"player","name":[{"lang":"de","value":"Owned navigation player"}]}</script>
<body><label>Eigene Antwort <textarea disabled></textarea></label><script>
const answer = document.querySelector('textarea');
let sessionId;
function report() {
  const progress = answer.value ? 'complete' : 'none';
  parent.postMessage({type:'vopStateChangedNotification', sessionId,
    unitState:{dataParts:{answer:answer.value}, presentationProgress:progress, responseProgress:progress}}, '*');
}
addEventListener('message', event => {
  if (event.source !== parent || event.data?.type !== 'vopStartCommand') return;
  sessionId = event.data.sessionId;
  answer.value = event.data.unitState?.dataParts?.answer || '';
  answer.disabled = false;
  if (!answer.value) report();
});
answer.addEventListener('input', event => {answer.dataset.trusted = String(event.isTrusted); report();});
parent.postMessage({type:'vopReadyNotification', metadata:{specVersion:'6.0'}}, '*');
</script></body></html>`, 'text/html');
  await upload('own-unit.xml', xml('Unit', 'unit-xml/17.6',
    `<Metadata><Id>${originalUnit}</Id><Label>Owned navigation unit</Label></Metadata><Definition player="owned-navigation-player@1.2.3">Owned</Definition>`));
  const config = {force_presentation_complete:'ALWAYS', force_response_complete:'ALWAYS',
    navbar_unit_label:'INDEX', navbar_unit_controls_hidden:'FALSE', navbar_page_label:'HIDDEN',
    unit_responses_buffer_time:'60000', unit_state_buffer_time:'60000'};
  await upload('own-booklet.xml', xml('Booklet', 'testcenter-booklet-xml/18.0',
    `<Metadata><Id>${booklet}</Id><Label>Owned navigation</Label></Metadata><BookletConfig>${Object.entries(config)
      .map(([key, value]) => `<Config key="${key}">${value}</Config>`).join('')}</BookletConfig><Units><Unit id="${originalUnit}" alias="${first}" label="Erste Aufgabe"/><Unit id="${originalUnit}" alias="${second}" label="Zweite Aufgabe"/></Units>`));
  await services.workspaceAdminRead.importParticipantRoster({tenantKey, workspaceKey, rosterText:
    xml('Testtakers', 'testcenter-testtaker-xml/18.0', `<Metadata/><Group id="OWNED.NAVIGATION.GROUP" label="Owned navigation">${[actor(1280), actor(390), controlActor]
      .map(name => `<Login name="${name}" pw="${password}" mode="run-hot-return"><Booklet>${booklet}</Booklet></Login>`).join('')}</Group>`)});
}

await withOwnedNativeParticipantBrowser({scenario: 'native-navigation-completeness', seed, async run({browser, base, password, output, read}) {
  const cases = [], errors = [];
  let passed = false;
  const open = async width => {
    const page = await browser.newPage({viewport:{width,height:width===1280?720:844}, locale:'de-DE'});
    page.setDefaultTimeout(18_000);
    page.on('pageerror', error => errors.push(error.message));
    return page;
  };
  const control = await open(1280);
  try {
    const other = await launchOwnedNativeParticipant(control, base, controlActor, password, booklet);
    await position(control, other.id, 1);
    await field(control).waitFor();
    await control.context().close();
    const otherBefore = await read(unit(other.id, first), other.token);
    for (const width of [1280,390]) {
      const page = await open(width);
      const routeGate = createSmokeRouteFailureGate();
      let releaseHeld;
      try {
        await page.addInitScript(() => {
          window.trustedUnitNavigation = [];
          addEventListener('click', event => {
            const key = event.target?.closest('[data-cy]')?.getAttribute('data-cy');
            if (key === 'unit-navigation-forward' || key === 'unit-navigation-backward') window.trustedUnitNavigation.push({key, trusted:event.isTrusted});
          }, true);
        });
        const own = await launchOwnedNativeParticipant(page, base, actor(width), password, booklet);
        assert.notEqual(own.id, other.id);
        await position(page, own.id, 1);
        await field(page).waitFor();
        const observed = {width, test:own.id, directions:[]};
        for (const [direction, source, target] of [['forward',first,2],['backward',second,1]]) {
          const button = page.locator(`[data-cy=unit-navigation-${direction}]`);
          const player = page.frameLocator('iframe.unitHost');
          await button.click();
          const denied = page.getByRole('dialog');
          await denied.getByText('Aufgabe darf nicht verlassen werden', {exact:true}).waitFor();
          const notices = await denied.innerText();
          assert.match(notices, /Audio-Dateien vollständig abgespielt/u);
          assert.match(notices, /alle Teilaufgaben bearbeitet/u);
          await denied.getByRole('button').click();
          await denied.waitFor({state:'hidden'});
          assert.equal(await field(page).inputValue(), '');

          const answer = answerAt(width, source);
          const responsePath = `/test/${own.id}/unit/${source}/response`;
          const progressPath = `/test/${own.id}/unit/${source}/state`;
          const sent = Promise.withResolvers();
          const sentProgress = Promise.withResolvers();
          const release = Promise.withResolvers();
          releaseHeld = release.resolve;
          await page.route(base + responsePath, routeGate.wrap('owned response before persistence', async route => {
            sent.resolve(route.request());
            await release.promise;
            await route.continue();
          }));
          await page.route(base + progressPath, routeGate.wrap('owned completion progress before persistence', async route => {
            const progress = route.request().postDataJSON().newState;
            if (progress.some(row => row.content === 'complete')) {
              sentProgress.resolve(progress);
              await release.promise;
            }
            await route.continue();
          }));
          await field(page).fill(answer);
          assert.equal(await player.locator('textarea').getAttribute('data-trusted'), 'true');
          const journal = await page.waitForFunction(({id, source, answer}) => {
            for (const key of Object.keys(localStorage)) {
              if (!key.startsWith('testcenter-native-unit-journal:v1:')) continue;
              const doc = JSON.parse(localStorage.getItem(key));
              if (doc.testId !== id) continue;
              const row = doc.entries.find(entry => entry.unitAlias === source && entry.kind === 'response' && entry.phase === 'staged' && JSON.parse(entry.payload).dataParts.answer === answer);
              if (row) return {id:row.id, payload:JSON.parse(row.payload)};
            }
            return false;
          }, {id:own.id, source, answer}).then(handle => handle.jsonValue());
          const delivered = nativeBrowserReply(page, 'PUT', responsePath);
          const deliveredProgress = nativeBrowserReply(page, 'PATCH', progressPath);
          await button.click();
          const [outgoing, progress] = await raceWithSmokeDeadline(Promise.all([sent.promise, sentProgress.promise]), 15_000,
            () => {throw Error('Owned draft and progress were never queued during navigation');});
          const beforeDelivery = await read(unit(own.id, source), own.token);
          assert.equal(beforeDelivery.dataParts?.answer || '', '');
          assert.notEqual(beforeDelivery.state?.PRESENTATION_PROGRESS, 'complete');
          assert.notEqual(beforeDelivery.state?.RESPONSE_PROGRESS, 'complete');
          assert.deepEqual(progress.filter(row => row.content === 'complete').map(row => row.key).sort(),
            ['PRESENTATION_PROGRESS', 'RESPONSE_PROGRESS']);
          await position(page, own.id, target);
          await field(page).waitFor();
          assert.equal(await denied.count(), 0);
          const trusted = await page.evaluate(key => window.trustedUnitNavigation.findLast(event => event.key === key)?.trusted,
            'unit-navigation-' + direction);
          assert.equal(trusted, true);
          assert.equal(await outgoing.headerValue('x-native-delivery-id'), journal.id);
          const transmitted = outgoing.postDataJSON();
          assert.deepEqual(transmitted.dataParts, journal.payload.dataParts);
          assert.equal(transmitted.responseType, journal.payload.responseType);
          assert.equal(transmitted.originalUnitId, originalUnit);
          release.resolve();
          releaseHeld = undefined;
          const [accepted, acceptedProgress] = await Promise.all([delivered, deliveredProgress]);
          assert.equal(accepted.status(), 201);
          assert.equal(acceptedProgress.status(), 200);
          await page.unroute(base + responsePath);
          await page.unroute(base + progressPath);
          const stored = await read(unit(own.id, source), own.token);
          assert.deepEqual([stored.dataParts.answer, stored.state.PRESENTATION_PROGRESS, stored.state.RESPONSE_PROGRESS],
            [answer, 'complete', 'complete']);
          observed.directions.push({direction, incompleteBlocked:true, responseAndProgressPendingOnTransition:true, trusted,
            responseStatus:accepted.status(), progressStatus:acceptedProgress.status()});
          console.log(`native_navigation=${width}:${direction}:incomplete-blocked:pending-owned-answer-accepted`);
        }
        await page.reload();
        await position(page, own.id, 1);
        await field(page).waitFor();
        assert.equal(await field(page).inputValue(), answerAt(width, first));
        for (const alias of [first,second]) assert.equal((await read(unit(own.id, alias), own.token)).dataParts.answer, answerAt(width, alias));
        observed.reloadedSameTestWithBothAnswers = true;
        await page.screenshot({path:join(output, `restored-${width}.png`)});
        cases.push(observed);
      } catch (error) {
        await page.screenshot({path:join(output, `failed-${width}.png`)}).catch(() => {});
        throw routeGate.failure(error);
      } finally {
        releaseHeld?.();
        routeGate.beginCleanup();
        await page.unrouteAll({behavior:'wait'});
        await routeGate.settle();
        await page.context().close();
        routeGate.assertHealthy();
      }
    }
    assert.deepEqual(await read(unit(other.id, first), other.token),otherBefore);
    assert.deepEqual(errors,[]);
    passed = true;
  } finally {
    if (!control.isClosed()) await control.context().close();
    await writeFile(join(output,'result.json'),JSON.stringify({passed,browserVersion:browser.version(),cases,errors},null,2)+'\n');
  }
}});
