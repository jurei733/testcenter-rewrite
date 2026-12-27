import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile, writeFile} from 'node:fs/promises';
import {basename, join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {brotliDecompressSync} from 'node:zlib';
import {DOMParser} from '@xmldom/xmldom';
import {launchOwnedNativeParticipant, withOwnedNativeParticipantBrowser} from './native-participant-browser-fixture.mjs';
import {workspaceZip} from './workspace-zip-fixture.mjs';

const root = new URL('../test-fixtures/original-testcenter/', import.meta.url);
const {currentOriginalSpeedPackage: speed} = JSON.parse(await readFile(new URL('corpus.json',root)));
const {booklet,player,roster,units} = speed;
// The earlier package-import corpus predates the supported schema URLs.
// Both release tags use these two XML documents with the same definitions.
const releaseUnits = [
  '040ab9cc2c25503d21eac52e9d26578ce54e714f8e1c10282733fec707e80250',
  'e0f7f68ca1612cb42d608a0822bb740a941f62e9e3d5d492ae6c8769e7038c54'
];
const scope = {tenantKey:'native-speed',workspaceKey:'original-speed'};
const files = [];
async function include({fixture,encoding,sha256,sourcePath}) {
  const raw = await readFile(new URL(fixture,root));
  let bytes = raw;
  if (encoding) {
    assert.ok(['brotli-base64','base64'].includes(encoding));
    bytes = Buffer.from(raw.toString().trim(),'base64');
    if (encoding === 'brotli-base64') bytes = brotliDecompressSync(bytes);
  }
  assert.equal(createHash('sha256').update(bytes).digest('hex'), sha256);
  files.push([basename(sourcePath),bytes]);
  return bytes;
}

await include(player);
for (const [index,unit] of units.entries()) {
  await include({fixture:'units/19.0.0/' + basename(unit.sourcePath),
    sha256:releaseUnits[index],sourcePath:unit.sourcePath});
  await include({fixture:unit.definitionFixture,encoding:unit.definitionEncoding,
    sha256:unit.definitionSha256,sourcePath:unit.definitionSourcePath});
}
await include(booklet);
const logins = new DOMParser().parseFromString((await include(roster)).toString(),'application/xml');
const login = logins.getElementsByTagName('Login')[0];
assert.deepEqual([[login.getAttribute('name'),login.getAttribute('mode')]],roster.participantLogins);
assert.equal(files.length,7);
assert.equal(booklet.testletIds.length,3);
assert.equal(booklet.timedUnitKeys.length,3);
assert.equal(booklet.timeMaxMinutes,10);

async function seed({services}) {
  await services.platform.createTenant({tenantKey:scope.tenantKey,displayName:'Speedtest'});
  await services.platform.createWorkspace({...scope,displayName:'Drei Zeitblöcke'});
  const result = await services.contentIntake.uploadWorkspaceFile({
    ...scope, fileName:'speed.zip',mediaType:'application/zip',
    sourceDocument:'data:application/zip;base64,' + workspaceZip(files).toString('base64')
  });
  assert.deepEqual(result.archiveReport.entries.filter(e => e.status!=='imported')
    .map(({fileName,status,message}) => ({fileName,status,message})), []);
  assert.equal(result.archiveReport?.importedCount, files.length);
}

const digit = (block,question) => (block * 3 + question) % 10;
const by = (owner,name) => owner.locator('[data-cy="' + name + '"]');

async function checkTimer(readState,block,running) {
  const expected = booklet.unitKeys[block * 2 + (running ? 1 : 2)];
  const id = booklet.testletIds[block];
  const until = Date.now() + 10_000;
  for (;;) {
    const state = await readState();
    const timers = JSON.parse(state.TESTLETS_TIMELEFT ?? '{}');
    const remaining = timers[id];
    if (state.CURRENT_UNIT_ID === expected &&
        (running ? remaining > 0 && remaining <= booklet.timeMaxMinutes : remaining === 0)) {
      for (const previous of booklet.testletIds.slice(0,block)) assert.equal(timers[previous],0);
      return remaining;
    }
    if (Date.now() > until) assert.fail('Expected ' + expected + ' and ' + (running ? 'running ' : 'closed ') + id);
    await delay(100);
  }
}

function checkAnswers(unit,block) {
  assert.equal(unit.unitResponseType,player.unitStateType);
  const parts = unit.dataParts;
  assert.equal(Object.keys(parts).filter(key => key.startsWith('question_')).length,7);
  const answers = [];
  for (let index = 0; index < 7; index++) {
    const values = JSON.parse(parts['question_' + index]);
    const response = values.find(value => value.id === 'value');
    assert.equal(response.status,'CODING_COMPLETE');
    assert.equal(response.value,digit(block,index));
    assert.ok([0,1].includes(response.code));
    assert.equal(response.score,response.code);
    const time = values.find(value => value.id === 'time');
    assert.ok(Number.isFinite(time.value) && time.value >= 0);
    answers.push(response.value);
  }
  const sums = JSON.parse(parts.sums);
  const correct = [0,1,1][block];
  assert.equal(sums.find(value => value.id === 'total_correct').value,correct);
  assert.equal(sums.find(value => value.id === 'total_wrong').value,7 - correct);
  return {answers,correct,wrong:7 - correct};
}

async function run({browser, base, read, output}, version) {
  const page = await browser.newPage({viewport:{width:1280,height:900},locale:'de-DE'});
  page.setDefaultTimeout(15_000);
  const errors = [], verified = [];
  page.on('pageerror', error => errors.push(error.name));
  try {
    const actor = await launchOwnedNativeParticipant(page,base,login.getAttribute('name'),
      login.getAttribute('pw'),booklet.bookletKey.toUpperCase());
    const path = '/test/' + actor.id;
    const frame = page.frameLocator('iframe.unitHost');
    const onUnit = position => page.waitForURL(url =>
      url.pathname === '/app/native-test/' + actor.id + '/u/' + position);
    const instruction = async position => {
      await onUnit(position);
      await by(frame,'question-text').filter({hasText:'Instruktionen'}).waitFor();
    };
    const getState = async () => (await read(path,actor.token)).laststate;
    for (const [block,id] of booklet.testletIds.entries()) {
      const position = block * 2 + 1;
      const alias = booklet.timedUnitKeys[block];
      await instruction(position);
      await by(frame,'answer-button-' + (block === 0 ? 0 : 1)).click();
      await onUnit(position + 1);
      const question = by(frame,'image-question-text');
      await question.filter({hasText:'Frage 1'}).waitFor();
      const minutes = await checkTimer(getState,block,true);
      assert.ok(minutes > booklet.timeMaxMinutes - 1);
      for (let index = 0; index < 7; index++) {
        await question.filter({hasText:'Frage ' + (index + 1)}).waitFor();
        await by(frame,'math-input-button-' + digit(block,index)).click();
        await by(frame,'unit-next-button').click();
      }
      const dialog = page.getByRole('dialog').filter({hasText:'Aufgabenabschnitt verlassen?'});
      await dialog.getByRole('button',{name:'Trotzdem weiter',exact:true}).click();
      await instruction(position + 2);
      await checkTimer(getState,block,false);
      await page.reload();
      await instruction(position + 2);
      await checkTimer(getState,block,false);
      // The same Unit occurs three times. Re-read all earlier answers
      // after each reload to detect alias collisions in either direction.
      for (let previous = 0; previous <= block; previous++) {
        const key = booklet.originalUnitIds[previous * 2 + 1];
        const unit = await read(path + '/unit/' + key + '/alias/' + booklet.timedUnitKeys[previous],actor.token);
        const result = checkAnswers(unit,previous);
        if (previous === block) verified.push({id,alias,minutes,...result});
      }
    }
    assert.deepEqual(errors,[]);
    await writeFile(join(output,'speed.json'),JSON.stringify({version,verified},null,2) + '\n');
    console.log('native_speedtest=' + version + '-three-timed-blocks-21-answers-and-restored-instructions:passed');
  } finally {
    await page.close();
  }
}

for (const originalUiVersion of ['19.0','19.2']) {
  await withOwnedNativeParticipantBrowser({scenario:'speed-' + originalUiVersion,seed,originalUiVersion,
    run:fixture => run(fixture,originalUiVersion)});
}
