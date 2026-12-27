import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {launchOwnedNativeParticipant, nativeBrowserReply, withOwnedNativeParticipantBrowser}
  from './native-participant-browser-fixture.mjs';
import {endCases, endFixture} from './native-player-end-fixture.mjs';

const scope = {tenantKey:'exit-policy', workspaceKey:'exit-booklets'};
const prefix = 'owned-exit';

async function seed({services, password}) {
  await services.platform.createTenant({tenantKey:scope.tenantKey,displayName:'Player'});
  await services.platform.createWorkspace({...scope,displayName:'Aufgabenwechsel'});
  for (const [fileName,sourceDocument] of Object.entries(endFixture(prefix, password))) {
    await services.contentIntake.uploadWorkspaceFile({
      ...scope, fileName, sourceDocument, mediaType:fileName.endsWith('.html') ? 'text/html' : 'application/xml'
    });
  }
}

async function currentPlayer(page, name, targets) {
  const frame = page.locator('iframe.unitHost:visible').contentFrame();
  await frame.getByRole('heading', {name:'Aufgabe ' + name, exact:true}).waitFor();
  await frame.locator('#targets').filter({hasText:'['}).waitFor();
  assert.deepEqual(JSON.parse(await frame.locator('#targets').textContent()), targets);
  for (const target of ['next','end']) {
    assert.equal(await frame.locator('#' + target).isEnabled(), targets.includes(target));
  }
  assert.equal(await frame.getByRole('textbox').inputValue(), '');
  return frame;
}

async function checkSimulation(page, first, actor, read) {
  const input = first.getByRole('textbox');
  await input.fill('abc');
  await first.locator('#next').click();
  const dialog = page.getByRole('dialog');
  await dialog.getByText('Es müssen erst alle Teilaufgaben bearbeitet werden.', {exact:true}).waitFor();
  await first.locator('#denied').filter({hasText:'responsesIncomplete'}).waitFor();
  assert.deepEqual(JSON.parse(await first.locator('#denied').textContent()), ['responsesIncomplete']);
  const gate = page.locator('tc-code-input.unit-lock-code');
  assert.equal(await gate.count(), 0);
  await dialog.getByRole('button').click();
  await dialog.waitFor({state:'detached'});
  assert.equal(await input.inputValue(), 'abc');
  await input.fill('Probe A');
  await first.locator('#next').click();
  await gate.getByText('Freigabe erteilen', {exact:true}).waitFor();
  const unlock = gate.getByRole('button', {name:'Weiter',exact:true});
  assert.equal(await unlock.isEnabled(), false);
  await gate.locator('input').fill('START');
  await unlock.click();
  const second = await currentPlayer(page, 'B', ['previous','first','end']);
  await second.getByRole('textbox').fill('Probe B');
  await page.reload({waitUntil:'domcontentloaded'});
  await currentPlayer(page, 'A', ['next','last']);
  for (const unit of ['A','B']) {
    const saved = await read('/test/' + actor.id + '/unit/EXIT.' + unit, actor.token);
    assert.deepEqual(Object.keys(saved.dataParts ?? {}), []);
  }
}

async function checkHotRun(page, first, actor, read, option, version) {
  async function answer(player, name) {
    const path = '/test/' + actor.id + '/unit/EXIT.' + name;
    const saved = nativeBrowserReply(page, 'PUT', path + '/response', 201);
    await player.getByRole('textbox').fill('Probe ' + name);
    assert.equal((await saved).request().postDataJSON().dataParts.answer, 'Probe ' + name);
    assert.equal((await read(path, actor.token)).dataParts.answer, 'Probe ' + name);
  }
  await answer(first, 'A');
  let active = first;
  if (option.policy === 'OFF' || option.policy === 'LAST_UNIT') {
    await first.locator('#next').click();
    const targets = option.policy === 'OFF' ? ['previous','first'] : ['previous','first','end'];
    active = await currentPlayer(page, 'B', targets);
    await answer(active, 'B');
  }
  if (option.policy === 'OFF') return;
  const end = active.locator('#end');
  const dialog = page.getByRole('dialog');
  const lock = nativeBrowserReply(page, 'PATCH', '/test/' + actor.id + '/lock');
  if (version === '19.2') {
    await end.click();
    await dialog.getByText('Sicher, dass du den Test beenden möchtest?', {exact:true}).waitFor();
    await dialog.locator('[data-cy="dialog-cancel"]').click();
    await dialog.waitFor({state:'detached'});
    assert.equal(await active.getByRole('textbox').inputValue(), option.policy === 'LAST_UNIT' ? 'Probe B' : 'Probe A');
  }
  await end.click();
  if (version === '19.2') await dialog.locator('[data-cy="dialog-confirm"]').click();
  assert.equal((await lock).status(), 200);
  const card = page.locator('[data-cy="booklet-' + option.booklet + '"]');
  await card.getByText('Fertig', {exact:true}).waitFor();
  assert.equal(await page.locator('iframe.unitHost').count(), 0);
  assert.equal(await card.getByRole('button').isDisabled(), true);
}

for (const version of ['19.0','19.2']) {
  await withOwnedNativeParticipantBrowser({
    scenario:'native-player-end-' + version,
    seed, originalUiVersion:version,
    async run({browser, base, password, read, output}) {
      const evidence = [];
      for (const option of endCases) {
        const page = await browser.newPage({viewport:{width:1200,height:840},locale:'de-DE'});
        page.setDefaultTimeout(15_000);
        const errors = [], writes = [];
        page.on('pageerror', error => errors.push(error.name));
        page.on('request', request => {
          const path = new URL(request.url()).pathname;
          if (/^\/test\/[0-9]+\//.test(path) && !['GET','OPTIONS'].includes(request.method())) {
            writes.push(request.method() + ' ' + path.replace(/^\/test\/[0-9]+\//,''));
          }
        });
        try {
          const actor = await launchOwnedNativeParticipant(page,base,prefix + '-' + option.key,password,option.booklet);
          const targets = ['next','last'];
          if (!option.policy || option.policy === 'ON') targets.push('end');
          const first = await currentPlayer(page, 'A', targets);
          if (option.mode === 'run-simulation') {
            await checkSimulation(page,first,actor,read);
            assert.deepEqual(writes, []);
          } else {
            await checkHotRun(page,first,actor,read,option,version);
            assert.equal(writes.filter(request => request === 'PATCH lock').length, option.policy === 'OFF' ? 0 : 1);
          }
          assert.deepEqual(errors, []);
          evidence.push({key:option.key, mode:option.mode, firstTargets:targets, writes});
          console.log('native_player_end=' + version + ':' + option.key + ':passed');
        } catch (error) {
          await page.screenshot({path:join(output,option.key + '-failure.png')}).catch(() => {});
          throw error;
        } finally {
          await page.context().close();
        }
      }
      await writeFile(join(output,'results.json'), JSON.stringify({version, evidence}, null, 2));
    }
  });
}
