import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile, writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {brotliDecompressSync} from 'node:zlib';
import {readNativeSmokeResponse} from './native-monitor-smoke-io.mjs';
import {launchOwnedNativeParticipant, nativeBrowserReply, nativeFixtureXml as xml,
  withOwnedNativeParticipantBrowser} from './native-participant-browser-fixture.mjs';

const sourceFile = file => new URL('../test-fixtures/original-testcenter/' + file, import.meta.url);
const corpus = JSON.parse(await readFile(sourceFile('corpus.json'), 'utf8'));
const releases = new Map([
  ['--release-3.1', {version: '3.1', family: 'DAN current-release visual assessment',
    answer: 'Der aktuelle DAN-Player stellt diese Antwort wieder her.'}],
  ['--release-3.0', {version: '3.0', family: 'DAN visual assessment',
    answer: 'Heute ging ich früher, um meinen Hunger zu stillen.'}]
]);
const release = releases.get(process.argv[2] ?? '--release-3.1');
assert.ok(release && process.argv.length <= 3, 'Expected DAN release 3.1 or 3.0.');
const {version, answer} = release;
const fixture = corpus.veronaPlayerFamilyPackages.find(entry => entry.family === release.family);
assert.ok(fixture, 'Expected the pinned official DAN release.');
const sha256 = value => createHash('sha256').update(value).digest('hex');
const player = brotliDecompressSync(Buffer.from(await readFile(sourceFile(fixture.playerFixture), 'utf8'), 'base64'));
const definition = Buffer.from(await readFile(sourceFile(fixture.definitionFixture), 'utf8'), 'base64');
assert.equal(sha256(player), fixture.playerSha256);
assert.equal(sha256(definition), fixture.definitionSha256);

const scope = {tenantKey: 'official-dan', workspaceKey: 'owned'};
const booklet = 'BOOKLET.OFFICIAL.DAN-' + version;
const unit = 'UNIT.OFFICIAL.DAN-' + version;
const alias = 'DAN.SELECTED';
const user = 'student-official-dan';
const exercise = 'Verbinde die vier folgenden Sätze zu einem Satz.';
const definitionType = 'iqb-player-dan-' + version;

async function seed({services, password}) {
  await services.platform.createTenant({tenantKey: scope.tenantKey, displayName: 'Official DAN Player'});
  await services.platform.createWorkspace({...scope, displayName: 'Official DAN Player'});
  const upload = async (fileName, sourceDocument, mediaType = 'application/xml') => {
    const result = await services.contentIntake.uploadWorkspaceFile({...scope, fileName, sourceDocument, mediaType});
    assert.equal(result.sourcePackage.status, 'accepted', JSON.stringify(result.importJob?.diagnostics));
    if (result.importJob) {
      assert.equal(result.importJob.status, 'completed');
      assert.deepEqual(result.importJob.diagnostics, []);
    }
    return result;
  };
  await upload(fixture.playerSourcePath, player.toString('utf8'), 'text/html');
  await upload('G231mm.voud', definition.toString('utf8'), 'text/plain');
  await upload('dan-unit.xml', xml('Unit', 'unit-xml/17.6',
    '<Metadata><Id>' + unit + '</Id><Label>DAN visual assessment</Label></Metadata>' +
    '<DefinitionRef player="' + fixture.playerKey + '" type="' + fixture.unitDefinitionType + '">G231mm.voud</DefinitionRef>'));
  const bookletUpload = await upload('dan-booklet.xml', xml('Booklet', 'testcenter-booklet-xml/18.0',
    '<Metadata><Id>' + booklet + '</Id><Label>Official DAN visual assessment</Label></Metadata>' +
    '<BookletConfig><Config key="unit_responses_buffer_time">250</Config></BookletConfig>' +
    '<Units><Unit id="' + unit + '" alias="' + alias + '" label="Sprachliche Mittel MM"/></Units>'));
  assert.equal(bookletUpload.workspaceAvailability.status, 'available');
  await services.workspaceAdminRead.importParticipantRoster({...scope, rosterText: xml('Testtakers',
    'testcenter-testtaker-xml/18.0', '<Metadata/><Group id="OFFICIAL.DAN" label="Official DAN">' +
    '<Login name="' + user + '" pw="' + password + '" mode="run-hot-return"><Booklet>' +
    booklet + '</Booklet></Login></Group>')});
}

async function readOwnedUnit(base, actor) {
  const resource = base + '/test/' + actor.id + '/unit/' + unit + '/alias/' + alias;
  const reply = await readNativeSmokeResponse(resource, {headers: {
    AuthToken: actor.token, 'X-Native-Unit-Protocol': '1'
  }});
  assert.equal(reply.status, 200);
  const data = JSON.parse(reply.text);
  assert.equal(data.definitionType, definitionType);
  assert.equal(sha256(data.definition), fixture.definitionSha256);
  assert.equal(data.nativeClocks.version, 1);
  return data;
}

await withOwnedNativeParticipantBrowser({scenario: version === '3.1' ? 'native-official-dan' : 'native-official-dan-3-0', seed,
  async run({browser, base, password, output}) {
    const page = await browser.newPage({viewport: {width: 1280, height: 960}, locale: 'de-DE'});
    const errors = [];
    const sentResponses = [];
    let loadedPlayerSha256, ready, proof, failure, inspectChoice;
    page.on('pageerror', error => errors.push(error.message));
    try {
      await page.addInitScript(() => {
        window.ownedDanReady = [];
        window.addEventListener('message', event => {
          const frame = document.querySelector('iframe.unitHost');
          if (frame && event.source === frame.contentWindow && event.data?.type === 'vopReadyNotification') {
            window.ownedDanReady.push({version: event.data.apiVersion || event.data.metadata?.specVersion,
              trusted: event.isTrusted});
          }
        });
      });
      const asset = nativeBrowserReply(page, 'GET', path => path.startsWith('/file/') &&
        decodeURIComponent(path.split('/').at(-1)).toLowerCase() === fixture.playerSourcePath.toLowerCase(), 200);
      const actor = await launchOwnedNativeParticipant(page, base, user, password, booklet);
      loadedPlayerSha256 = sha256(await (await asset).body());
      assert.equal(loadedPlayerSha256, fixture.playerSha256);
      const frame = page.frameLocator('iframe.unitHost');
      const text = frame.locator('#canvasElement4_textbox');
      const responseChoice = frame.locator('#canvasElement14_multipleChoice');
      inspectChoice = () => responseChoice.evaluate(element => {
        const {x, y, width, height} = element.getBoundingClientRect();
        return {x, y, width, height, checked: element.checked, events: window.ownedDanChoiceEvents};
      }, undefined, {timeout: 2000});
      const path = '/app/native-test/' + actor.id + '/u/1';
      const waitForPlayer = async () => {
        await page.waitForURL(url => url.pathname === path);
        const event = await page.waitForFunction(() => window.ownedDanReady.find(notification => notification.trusted));
        ready = await event.jsonValue();
        assert.equal(ready.version, fixture.playerApiVersion);
        await frame.getByText(exercise, {exact: false}).first().waitFor();
        await text.waitFor();
        await responseChoice.waitFor();
      };
      await waitForPlayer();
      const responsePath = '/test/' + actor.id + '/unit/' + alias + '/response';
      const isUnitResponse = request =>
        request.method() === 'PUT' && new URL(request.url()).pathname === responsePath;
      page.on('request', request => {
        if (isUnitResponse(request)) sentResponses.push(request.postDataJSON());
      });
      const observedAnswer = choice => {
        const reply = page.waitForResponse(response => {
          if (!isUnitResponse(response.request())) return false;
          const values = JSON.parse(response.request().postDataJSON().dataParts.all ?? '{}');
          return values.canvasElement4 === answer && values.canvasElement14 === choice;
        });
        void reply.catch(() => {});
        return reply;
      };
      const typed = observedAnswer('false');
      await text.pressSequentially(answer);
      await text.press('Tab');
      assert.equal((await typed).status(), 201);
      const saved = observedAnswer('true');
      await responseChoice.evaluate(element => {
        window.ownedDanChoiceEvents = [];
        for (const type of ['pointerdown', 'pointerup', 'click', 'input', 'change']) {
          element.addEventListener(type, event => {
            window.ownedDanChoiceEvents.push({type, trusted: event.isTrusted, checked: element.checked});
          });
        }
      });
      await responseChoice.click();
      const reply = await saved;
      const selectedChoice = await inspectChoice();
      assert.equal(selectedChoice.checked, true);
      assert.ok(selectedChoice.events.some(event => event.type === 'click' && event.trusted && event.checked),
        'The authored radio must record a trusted checked pointer click.');
      assert.equal(reply.status(), 201);
      assert.equal(await reply.request().headerValue('authtoken'), actor.token);
      const packet = reply.request().postDataJSON();
      assert.equal(packet.originalUnitId, unit);
      assert.equal(packet.responseType, fixture.unitStateType);
      assert.ok(Number.isSafeInteger(packet.timeStamp) && packet.timeStamp > 0);
      const stored = await readOwnedUnit(base, actor);
      assert.deepEqual(stored.dataParts, packet.dataParts);
      assert.equal(stored.unitResponseType, fixture.unitStateType);
      assert.equal(stored.nativeClocks.partClocks.all, packet.timeStamp);

      await page.reload();
      await waitForPlayer();
      assert.equal(await text.inputValue(), answer);
      assert.equal(await responseChoice.isChecked(), true);
      const restored = await readOwnedUnit(base, actor);
      assert.deepEqual(restored.dataParts, stored.dataParts);
      assert.equal(restored.unitResponseType, stored.unitResponseType);
      assert.equal(restored.nativeClocks.partClocks.all, stored.nativeClocks.partClocks.all);
      assert.deepEqual(errors, []);
      await page.screenshot({path: join(output, 'restored-dan.png')});
      proof = {test: actor.id, unit, alias, trustedReadyVersion: ready.version, definitionType, answer, checked: true,
        savedStatus: reply.status(), storedResponseType: stored.unitResponseType, partClock: packet.timeStamp,
        selectedChoice, sameOwnedTestAndResponseAfterReload: true};
      console.log('PASS official DAN ' + version + ' Verona ' + ready.version + ' ready, typed text and choice save, and native reload');
    } catch (error) {
      failure = {message: String(error), dialog: await page.locator('mat-dialog-container').allTextContents(), sentResponses,
        choice: await inspectChoice?.().catch(() => undefined)};
      await page.screenshot({path: join(output, 'failed-dan.png')}).catch(() => {});
      throw error;
    } finally {
      await page.context().close();
      await writeFile(join(output, 'result.json'), JSON.stringify({passed: Boolean(proof), browser: browser.version(),
        version, playerSha256: fixture.playerSha256, definitionSha256: fixture.definitionSha256, loadedPlayerSha256,
        ready, proof, failure, errors}, null, 2) + '\n');
    }
  }
});
