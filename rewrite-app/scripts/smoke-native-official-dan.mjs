import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile, writeFile} from 'node:fs/promises';
import {basename, join} from 'node:path';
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
    answer: 'Heute ging ich früher, um meinen Hunger zu stillen.'}],
  ['--testbed', {version: '2.99.2', family: 'DAN visual assessment', historical: true,
    answer: 'Historischer Testbed-Player stellt diese Antwort wieder her.'}]
]);
const release = releases.get(process.argv[2] ?? '--release-3.1');
assert.ok(release && process.argv.length <= 3, 'Expected DAN release 3.1, 3.0, or --testbed.');
const {version, answer} = release;
const fixture = corpus.veronaPlayerFamilyPackages.find(entry => entry.family === release.family);
assert.ok(fixture, 'Expected the pinned official DAN release.');
const archive = release.historical ? fixture.legacyTestbedPackage : undefined;
if (release.historical) assert.ok(archive, 'Expected the pinned Testbed archive.');
const playerArtifact = archive ?? fixture;
const playerFile = basename(playerArtifact.playerSourcePath);
const sha256 = value => createHash('sha256').update(value).digest('hex');
const player = brotliDecompressSync(Buffer.from(await readFile(sourceFile(playerArtifact.playerFixture), 'utf8'), 'base64'));
const definition = Buffer.from(await readFile(sourceFile(fixture.definitionFixture), 'utf8'), 'base64');
assert.equal(sha256(player), playerArtifact.playerSha256);
assert.equal(sha256(definition), fixture.definitionSha256);

const scope = {tenantKey: 'official-dan', workspaceKey: 'owned'};
const booklet = 'BOOKLET.OFFICIAL.DAN-' + (archive ? 'TESTBED' : version);
const unit = archive ? 'G231mm' : 'UNIT.OFFICIAL.DAN-' + version;
const alias = 'DAN.SELECTED';
const user = 'student-official-dan';
const unrelatedUser = 'student-unrelated-dan';
const exercise = 'Verbinde die vier folgenden Sätze zu einem Satz.';
const definitionType = archive ? 'iqb verona player dan-2.99' : 'iqb-player-dan-' + version;
const unitPath = actor => '/test/' + actor.id + '/unit/' + unit + '/alias/' + alias;
const scenario = archive ? 'native-official-dan-testbed' : version === '3.1' ? 'native-official-dan' : 'native-official-dan-3-0';

async function sourceCompatibleUnit() {
  const raw = await readFile(sourceFile(archive.unitFixture));
  assert.equal(sha256(raw), archive.unitSha256);
  // The archival ZIP resolved the old player key using an explicit manifest
  // alias. The Original Workspace uses the Module ID from the legacy HTML meta
  // tag and validates the Unit against its declared schema.
  const carrier = raw.toString('utf8')
    .replace('<Unit>', xml('Unit', 'unit-xml/17.6', '').replace('</Unit>', ''))
    .replace(/^\s*<Owner>[^<]*<\/Owner>\r?\n/gm, '')
    .replace(/^\s*<Project>[^<]*<\/Project>\r?\n/gm, '')
    .replace('player="' + archive.playerKey + '"', 'player="' + definitionType + '"');
  assert.equal(sha256(carrier), '94f7a97b2ffb09eadd7e54a62b86753694e86ce68c3bb2e17ad3fb8bb1b9181e');
  return carrier;
}

async function uploadHistoricalWorkspace(services, password, files) {
  const username = 'owned-testbed-editor';
  const initialPassword = password + ' initial';
  await services.adminAuth.bootstrapAdminUser({username: 'owned-testbed-root', password});
  const root = (await services.adminAuth.signIn({username: 'owned-testbed-root', password})).adminSession;
  await services.adminDirectory.createAdminUser({sessionToken: root.token, username, password: initialPassword,
    roleAssignments: [{role: 'workspace_admin', ...scope, accessMode: 'read_write'}]});
  const initial = (await services.adminAuth.signIn({username, password: initialPassword})).adminSession;
  await services.adminAuth.changeOwnPassword({sessionToken: initial.token, password});
  const {token} = (await services.adminAuth.signIn({username, password})).adminSession;
  const admin = services.originalWorkspaceAdministration;
  const location = await admin.context({token, ...scope});
  assert.equal(location.role, 'RW');
  const write = await admin.authorizeWrite({token, workspacePathSegment: location.workspaceId});
  const lock = await admin.acquireFileMutation({...write, token});
  try {
    const result = await services.contentIntake.uploadOriginalWorkspaceFiles({
      ...write, authority: {...write.authority, fileMutationId: lock.id},
      files: files.map(([fileName, sourceDocument]) => ({fileName, bytes: Buffer.from(sourceDocument, 'utf8')}))
    });
    assert.equal(result.containsErrors, false, JSON.stringify(result.report));
    assert.ok(result.report[playerFile]?.warning?.includes('Metadata in meta-tag is deprecated!'));
  } finally { await lock.release(); }
}

async function seed({services, password}) {
  await services.platform.createTenant({tenantKey: scope.tenantKey, displayName: 'Official DAN Player'});
  await services.platform.createWorkspace({...scope, displayName: 'Official DAN Player'});
  const unitDocument = archive ? await sourceCompatibleUnit() : xml('Unit', 'unit-xml/17.6',
    '<Metadata><Id>' + unit + '</Id><Label>DAN visual assessment</Label></Metadata>' +
    '<DefinitionRef player="' + fixture.playerKey + '" type="' + fixture.unitDefinitionType + '">G231mm.voud</DefinitionRef>');
  const bookletDocument = xml('Booklet', 'testcenter-booklet-xml/18.0',
    '<Metadata><Id>' + booklet + '</Id><Label>Official DAN visual assessment</Label></Metadata>' +
    '<BookletConfig><Config key="unit_responses_buffer_time">250</Config></BookletConfig>' +
    '<Units><Unit id="' + unit + '" alias="' + alias + '" label="Sprachliche Mittel MM"/></Units>');
  const roster = xml('Testtakers', 'testcenter-testtaker-xml/18.0',
    '<Metadata/><Group id="OFFICIAL.DAN" label="Official DAN">' +
    (archive ? [user, unrelatedUser] : [user]).map(name =>
      '<Login name="' + name + '" pw="' + password + '" mode="run-hot-return"><Booklet>' +
      booklet + '</Booklet></Login>').join('') + '</Group>');
  const files = [
    [playerFile, player.toString('utf8'), 'text/html'],
    ['G231mm.voud', definition.toString('utf8'), 'text/plain'],
    [archive ? 'G231mm.xml' : 'dan-unit.xml', unitDocument],
    ['dan-booklet.xml', bookletDocument]
  ];
  if (archive) {
    await uploadHistoricalWorkspace(services, password, [...files, ['Testtakers.xml', roster]]);
    return;
  }
  const upload = async (fileName, sourceDocument, mediaType = 'application/xml') => {
    const result = await services.contentIntake.uploadWorkspaceFile({...scope, fileName, sourceDocument, mediaType});
    assert.equal(result.sourcePackage.status, 'accepted', JSON.stringify(result.importJob?.diagnostics));
    if (result.importJob) {
      assert.equal(result.importJob.status, 'completed');
      assert.deepEqual(result.importJob.diagnostics, []);
    }
    return result;
  };
  for (const file of files) {
    const result = await upload(...file);
    if (file[0] === 'dan-booklet.xml') assert.equal(result.workspaceAvailability.status, 'available');
  }
  await services.workspaceAdminRead.importParticipantRoster({...scope, rosterText: roster});
}

async function readOwnedUnit(base, actor) {
  const reply = await readNativeSmokeResponse(base + unitPath(actor), {headers: {
    AuthToken: actor.token, 'X-Native-Unit-Protocol': '1'
  }});
  assert.equal(reply.status, 200);
  const data = JSON.parse(reply.text);
  assert.equal(data.definitionType, definitionType);
  assert.equal(sha256(data.definition), fixture.definitionSha256);
  assert.equal(data.nativeClocks.version, 1);
  return data;
}

async function assertUnrelatedCandidateDenied(browser, base, password, actor) {
  const page = await browser.newPage();
  try {
    const unrelated = await launchOwnedNativeParticipant(page, base, unrelatedUser, password, booklet);
    assert.notEqual(unrelated.id, actor.id);
    const denied = await readNativeSmokeResponse(base + unitPath(actor), {headers: {AuthToken: unrelated.token}});
    assert.equal(denied.status, 403);
    const message = 'Access to test ' + actor.id + ' is not provided.';
    assert.equal(JSON.parse(denied.text), message);
    assert.deepEqual((await readOwnedUnit(base, unrelated)).dataParts, {});
    return {unrelatedTest: unrelated.id, status: denied.status, message};
  } finally { await page.context().close(); }
}

await withOwnedNativeParticipantBrowser({scenario, seed,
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
        decodeURIComponent(path.split('/').at(-1)).toLowerCase() === playerFile.toLowerCase(), 200);
      const actor = await launchOwnedNativeParticipant(page, base, user, password, booklet);
      loadedPlayerSha256 = sha256(await (await asset).body());
      assert.equal(loadedPlayerSha256, playerArtifact.playerSha256);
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
        assert.equal(ready.version, playerArtifact.playerApiVersion);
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
      const unrelatedDenial = archive ? await assertUnrelatedCandidateDenied(browser, base, password, actor) : undefined;
      assert.deepEqual(errors, []);
      await page.screenshot({path: join(output, 'restored-dan.png')});
      proof = {test: actor.id, unit, alias, trustedReadyVersion: ready.version, definitionType, answer, checked: true,
        savedStatus: reply.status(), storedResponseType: stored.unitResponseType, partClock: packet.timeStamp,
        selectedChoice, sameOwnedTestAndResponseAfterReload: true, unrelatedDenial};
      console.log('PASS official DAN ' + version + ' Verona ' + ready.version + ' ready, typed text and choice save, and native reload');
    } catch (error) {
      failure = {message: String(error), dialog: await page.locator('mat-dialog-container').allTextContents(), sentResponses,
        choice: await inspectChoice?.().catch(() => undefined)};
      await page.screenshot({path: join(output, 'failed-dan.png')}).catch(() => {});
      throw error;
    } finally {
      await page.context().close();
      await writeFile(join(output, 'result.json'), JSON.stringify({passed: Boolean(proof), browser: browser.version(),
        version, playerSha256: playerArtifact.playerSha256, definitionSha256: fixture.definitionSha256, loadedPlayerSha256,
        historicalCanonicalArchive: archive ? {unitSha256: archive.unitSha256, manifestAlias: archive.playerKey} : undefined,
        ready, proof, failure, errors}, null, 2) + '\n');
    }
  }
});
