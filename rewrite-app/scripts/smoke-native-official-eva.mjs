import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile, writeFile} from 'node:fs/promises';
import {join, resolve} from 'node:path';
import {brotliDecompressSync} from 'node:zlib';
import {launchOwnedNativeParticipant, nativeBrowserReply, nativeFixtureXml as xml,
  withOwnedNativeParticipantBrowser} from './native-participant-browser-fixture.mjs';
import {readNativeSmokeResponse} from './native-monitor-smoke-io.mjs';

const corpusRoot = resolve('test-fixtures/original-testcenter');
const corpus = JSON.parse(await readFile(join(corpusRoot, 'corpus.json'), 'utf8'));
const fixture = corpus.veronaPlayerFamilyPackages.find(entry => entry.family === 'EVA scripted survey');
assert.ok(fixture, 'Expected the pinned official EVA Player.');
const sha256 = value => createHash('sha256').update(value).digest('hex');
const player = brotliDecompressSync(Buffer.from(await readFile(join(corpusRoot, fixture.playerFixture), 'utf8'), 'base64'));
const definition = await readFile(join(corpusRoot, fixture.definitionFixture));
assert.equal(sha256(player), fixture.playerSha256);
assert.equal(sha256(definition), fixture.definitionSha256);
const alteredPlayer = process.argv.includes('--altered-player');
const playerDocument = player.toString('utf8') + (alteredPlayer ? '<!-- local edition -->' : '');

const tenantKey = 'official-eva', workspaceKey = 'owned';
const booklet = 'BOOKLET.OFFICIAL.EVA-1.0', unit = 'UNIT.OFFICIAL.EVA-1.0', alias = 'official-eva';
const title = 'EVA survey', user = 'student-official-eva';
const answers = {comment: 'Historische EVA-Antwort', score: 7, approved: 'true'};

async function seed({services, password}) {
  await services.platform.createTenant({tenantKey, displayName: 'Official EVA Player'});
  await services.platform.createWorkspace({tenantKey, workspaceKey, displayName: 'Official EVA Player'});
  const upload = async (fileName, sourceDocument, mediaType = 'application/xml') => {
    const {sourcePackage, importJob} = await services.contentIntake.uploadWorkspaceFile({
      tenantKey, workspaceKey, fileName, sourceDocument, mediaType
    });
    assert.equal(sourcePackage.status, 'accepted', JSON.stringify(importJob?.diagnostics));
    if (importJob) {
      assert.equal(importJob.status, 'completed');
      assert.deepEqual(importJob.diagnostics, []);
    }
  };
  await upload(fixture.playerSourcePath, playerDocument, 'text/html');
  await upload('official-eva.voud', definition.toString('utf8'), 'text/plain');
  await upload('eva-unit.xml', xml('Unit', 'unit-xml/17.6',
    '<Metadata><Id>' + unit + '</Id><Label>' + title + '</Label></Metadata>' +
    '<DefinitionRef player="' + fixture.playerKey + '" type="' + fixture.unitDefinitionType + '">official-eva.voud</DefinitionRef>'));
  await upload('eva-booklet.xml', xml('Booklet', 'testcenter-booklet-xml/18.0',
    '<Metadata><Id>' + booklet + '</Id><Label>Official EVA scripted survey</Label></Metadata>' +
    '<Units><Unit id="' + unit + '" alias="' + alias + '" label="' + title + '"/></Units>'));
  await services.workspaceAdminRead.importParticipantRoster({tenantKey, workspaceKey,
    rosterText: xml('Testtakers', 'testcenter-testtaker-xml/18.0',
      '<Metadata/><Group id="OFFICIAL.EVA" label="Official EVA">' +
      '<Login name="' + user + '" pw="' + password + '" mode="run-hot-return"><Booklet>' + booklet + '</Booklet></Login></Group>')});
}

const summary = frame => frame.getByText('EVA compatibility survey', {exact: true});
const comment = frame => frame.locator('input[autocomplete="off"]:not([type="number"])').first();
const score = frame => frame.locator('input[type="number"]');
const approval = frame => frame.getByRole('checkbox');

async function readOwnedUnit(base, own) {
  const path = '/test/' + own.id + '/unit/' + unit + '/alias/' + alias;
  const response = await readNativeSmokeResponse(base + path, {headers: {
    AuthToken: own.token, 'X-Native-Unit-Protocol': '1'
  }});
  assert.equal(response.status, 200);
  const state = JSON.parse(response.text);
  assert.equal(state.nativeClocks.version, 1);
  assert.equal(state.definitionType, 'verona-player-eva-1.0');
  assert.equal(sha256(state.definition), fixture.definitionSha256);
  return state;
}

await withOwnedNativeParticipantBrowser({scenario: alteredPlayer ? 'native-altered-eva' : 'native-official-eva', seed,
  async run({browser, base, password, output}) {
    const page = await browser.newPage({viewport: {width: 1280, height: 900}, locale: 'de-DE'});
    const errors = [];
    const sentResponses = [];
    let proof, loadedPlayerSha256, observedReady, versionWindow, failure;
    try {
      page.on('pageerror', error => errors.push(error.message));
      await page.addInitScript(() => {
        window.ownedEvaReady = [];
        window.addEventListener('message', event => {
          const frame = document.querySelector('iframe.unitHost');
          if (frame && event.source === frame.contentWindow && event.data?.type === 'vopReadyNotification') {
            window.ownedEvaReady.push({apiVersion: event.data.apiVersion, trusted: event.isTrusted});
          }
        });
      });
      const asset = nativeBrowserReply(page, 'GET', path => path.startsWith('/file/') &&
        decodeURIComponent(path.split('/').at(-1)).toLowerCase() === fixture.playerSourcePath.toLowerCase(), 200);
      const own = await launchOwnedNativeParticipant(page, base, user, password, booklet);
      const path = '/app/native-test/' + own.id + '/u/1';
      const frame = page.frameLocator('iframe.unitHost');
      const readReady = async () => {
        await page.waitForURL(url => url.pathname === path);
        const ready = await page.waitForFunction(() => window.ownedEvaReady.find(event => event.trusted));
        observedReady = await ready.jsonValue();
      };
      const waitForPlayer = async () => {
        await readReady();
        assert.equal(observedReady.apiVersion, fixture.playerApiVersion);
        await summary(frame).waitFor();
        await comment(frame).waitFor();
      };
      loadedPlayerSha256 = sha256(await (await asset).body());
      assert.equal(loadedPlayerSha256, sha256(playerDocument));
      versionWindow = await page.evaluate(async () => {
        const {veronaPlayerApiVersionMin, veronaPlayerApiVersionMax} = await fetch('/system/config').then(response => response.json());
        return {minimum: veronaPlayerApiVersionMin, maximum: veronaPlayerApiVersionMax};
      });
      if (alteredPlayer) {
        await readReady();
        assert.equal(observedReady.apiVersion, fixture.playerModuleVersion);
        const dialog = page.locator('mat-dialog-container');
        await dialog.getByText('Unpassende Verona-Version', {exact: true}).first().waitFor();
        assert.equal(await comment(frame).count(), 0);
        assert.deepEqual(errors, []);
        await page.screenshot({path: join(output, 'rejected-eva.png')});
        proof = {test: own.id, trustedReadyVersion: observedReady.apiVersion, nativeVersionError: true};
        console.log('PASS altered EVA retains its unsupported ready version and receives the native version error');
        return;
      }
      await waitForPlayer();
      const fixtureDiagnostic = 'Scriptfehler Zeile 1: Schlüssel nicht erkannt';
      await frame.getByText(fixtureDiagnostic, {exact: true}).waitFor();

      const pathToResponse = '/test/' + own.id + '/unit/' + alias + '/response';
      page.on('request', request => {
        if (request.method() === 'PUT' && new URL(request.url()).pathname === pathToResponse) {
          sentResponses.push(request.postDataJSON());
        }
      });
      const saved = page.waitForResponse(response => {
        const request = response.request();
        if (request.method() !== 'PUT' || new URL(response.url()).pathname !== pathToResponse) return false;
        const values = JSON.parse(request.postDataJSON().dataParts.allResponses ?? '{}');
        return values.comment === answers.comment && values.score === answers.score && values.approved === answers.approved;
      });
      void saved.catch(() => {});
      await comment(frame).fill(answers.comment);
      await score(frame).fill(String(answers.score));
      await frame.getByText('Freigabe', {exact: true}).waitFor();
      await approval(frame).press('Space');
      assert.equal(await approval(frame).isChecked(), true);
      await summary(frame).click();
      const reply = await saved;
      assert.equal(reply.status(), 201);
      assert.equal(await reply.request().headerValue('authtoken'), own.token);
      const packet = reply.request().postDataJSON();
      assert.equal(packet.originalUnitId, unit);
      assert.deepEqual(JSON.parse(packet.dataParts.allResponses), answers);
      // EVA advertises a type and emits unitStateType. The Verona 2
      // Original consumes unitStateDataType, so this packet's type is empty.
      assert.equal(packet.responseType, '');
      const before = await readOwnedUnit(base, own);
      assert.deepEqual(before.dataParts, packet.dataParts);
      assert.equal(before.unitResponseType, packet.responseType);
      assert.equal(before.nativeClocks.partClocks.allResponses, packet.timeStamp);
      assert.ok(Number.isSafeInteger(packet.timeStamp) && packet.timeStamp > 0);

      await page.reload();
      await waitForPlayer();
      assert.equal(await comment(frame).inputValue(), answers.comment);
      assert.equal(await score(frame).inputValue(), String(answers.score));
      assert.equal(await approval(frame).isChecked(), true);
      const restored = await readOwnedUnit(base, own);
      assert.deepEqual(restored.dataParts, before.dataParts);
      assert.equal(restored.unitResponseType, before.unitResponseType);
      assert.equal(restored.nativeClocks.partClocks.allResponses, before.nativeClocks.partClocks.allResponses);
      assert.deepEqual(errors, []);
      await page.screenshot({path: join(output, 'restored-eva.png')});
      proof = {test: own.id, trustedReadyVersion: fixture.playerApiVersion, answers, responseType: packet.responseType,
        savedStatus: reply.status(), storedClock: packet.timeStamp, sameOwnedTestAndResponseAfterReload: true,
        fixtureDiagnostic};
      console.log('PASS native official EVA text, number, checkbox, exact save and owned reload');
    } catch (error) {
      failure = {message: String(error), dialog: await page.locator('mat-dialog-container').allTextContents(), sentResponses};
      await page.screenshot({path: join(output, 'failed-eva.png')}).catch(() => {});
      throw error;
    } finally {
      await page.context().close();
      await writeFile(join(output, 'result.json'), JSON.stringify({passed: Boolean(proof), browser: browser.version(),
        playerSha256: fixture.playerSha256, definitionSha256: fixture.definitionSha256, loadedPlayerSha256, alteredPlayer,
        declaredProtocol: fixture.playerApiVersion, observedReady, versionWindow, proof, failure, errors}, null, 2) + '\n');
    }
  }
});
