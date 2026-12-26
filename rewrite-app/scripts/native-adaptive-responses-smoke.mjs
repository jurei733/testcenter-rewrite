import assert from 'node:assert/strict';
import {localDemoSourcePackage} from '../apps/api/dist/apps/api/src/local-demo-bootstrap.js';
import {
  launchOwnedNativeParticipant, nativeBrowserReply, nativeFixtureXml as xml, withOwnedNativeParticipantBrowser
} from './native-participant-browser-fixture.mjs';

const booklet = 'FORMATTED.BRANCH';
const actor = 'adaptive-forms';
const unit = 'FORMATTED.UNIT';

// Exercise JSON produced by two different serializers. The input field
// shows the exact wire format again on return to the decision Unit.
const examples = [
  ['[{ "id" : "points", "status" : "VALUE_CHANGED", "value" : 8 }]', 'Bonus'],
  ['[{"id":"poi\\u006ets","status":"VALUE_CHANGED","value":2}]', 'Basis']
];

async function seed({services, password}) {
  const scope = {tenantKey: 'formatting', workspaceKey: 'adaptive'};
  await services.platform.createTenant({tenantKey: scope.tenantKey, displayName: 'Test'});
  await services.platform.createWorkspace({...scope, displayName: 'Verzweigung'});
  const put = (fileName, sourceDocument, mediaType = 'application/xml') =>
    services.contentIntake.uploadWorkspaceFile({...scope, fileName, sourceDocument, mediaType});
  const [{playerKey, html}] = JSON.parse(localDemoSourcePackage.sourceDocument).playerEntries;
  // IQB 19.0 and 19.2 recognise version 2 module metadata by its schema URL.
  const moduleHtml = html.replace('"metadataVersion": "2.0"',
    '"$schema": "https://raw.githubusercontent.com/verona-interfaces/metadata/master/verona-module-metadata.json", ' +
    '"metadataVersion": "2.0"');
  assert.notEqual(moduleHtml, html);
  const player = moduleHtml.replace('dataParts: { answer: answer.value }',
    'unitStateDataType: "iqb-standard@1.0", dataParts: { answer: answer.value }');
  assert.notEqual(player, moduleHtml);
  await put('testcenter-demo-player-1.0.html', player, 'text/html');
  await put('Format.xml', xml('Unit', 'unit-xml/17.6',
    '<Metadata><Id>' + unit + '</Id><Label>Wert</Label></Metadata>' +
    '<Definition player="' + playerKey + '">Antwort</Definition>' +
    '<BaseVariables><Variable id="points" type="number"/></BaseVariables>'));
  const block = id => '<Testlet id="block-' + id + '"><Restrictions>' +
    '<Show if="route" is="' + id.toLowerCase() + '"/></Restrictions><Unit id="' + unit +
    '" alias="choice-' + id + '" label="' + id + '"/></Testlet>';
  const book = await put('Branch.xml', xml('Booklet', 'testcenter-booklet-xml/18.0',
    '<Metadata><Id>' + booklet + '</Id><Label>Verzweigung</Label></Metadata>' +
    '<BookletConfig><Config key="unit_responses_buffer_time">250</Config></BookletConfig>' +
    '<States><State id="route" label="Weg"><Option id="bonus" label="Bonus">' +
    '<If><Value of="points" from="result"/><Is greaterThan="5"/></If>' +
    '</Option><Option id="basis" label="Basis"/></State></States>' +
    '<Units><Unit id="' + unit + '" alias="result" label="Entscheidung"/>' +
    block('Bonus') + block('Basis') + '</Units>'));
  assert.equal(book.workspaceAvailability.status, 'available', JSON.stringify(book.workspaceAvailability));
  await put('Group.xml', xml('Testtakers', 'testcenter-testtaker-xml/18.0',
    '<Metadata/><Group id="format" label="Gruppe">' +
    '<Login mode="run-hot-return" name="' + actor + '" pw="' + password + '"><Booklet>' +
    booklet + '</Booklet></Login></Group>'));
}

export async function checkAdaptiveResponses(originalUiVersion, browserName = 'chromium', postgresUrl) {
  await withOwnedNativeParticipantBrowser({
    scenario: 'adaptive-formats', seed, originalUiVersion, browserName, postgresUrl,
    async run({browser, base, password}) {
      const page = await browser.newPage();
      page.setDefaultTimeout(15000);
      try {
        const {id} = await launchOwnedNativeParticipant(page, base, actor, password, booklet);
        assert.equal(await page.locator('meta[name="testcenter-original-ui-version"]').getAttribute('content'),
          originalUiVersion);
        const decision = page.frameLocator('iframe.unitHost[title="Entscheidung"]').locator('#demoPlayerAnswer:enabled');
        for (const [content, title] of examples) {
          const pending = nativeBrowserReply(page, 'PUT', '/test/' + id + '/unit/result/response');
          await decision.fill(content);
          const saved = await pending;
          assert.equal(saved.status(), 201);
          assert.equal(saved.request().postDataJSON().dataParts.answer, content);
          await page.locator('[data-cy="unit-navigation-forward"]').click();
          await page.locator('iframe.unitHost:not([title="Entscheidung"])').waitFor();
          assert.equal(await page.locator('iframe.unitHost').getAttribute('title'), title);
          await page.locator('[data-cy="unit-navigation-backward"]').click();
          await decision.waitFor();
          assert.equal(await decision.inputValue(), content);
          await page.reload();
          await decision.waitFor();
          assert.equal(await decision.inputValue(), content);
        }
      } finally {
        await page.close();
      }
    }
  });
  console.log('adaptive_native=' + originalUiVersion + ':formatted-responses-branch-and-return:passed');
}
