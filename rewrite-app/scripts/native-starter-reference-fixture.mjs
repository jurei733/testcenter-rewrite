import assert from 'node:assert/strict';
import {nativeFixtureXml} from './native-participant-browser-fixture.mjs';

const xmlText = value => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
export const starterReferenceBooklet = index => 'REFERENCE-' + index;

export async function uploadStarterReferenceBooklets(api, workspace, labels) {
  const upload = async (fileName, sourceDocument, mediaType = 'application/xml') => {
    const result = await api(workspace + '/files', {fileName, sourceDocument, mediaType});
    assert.equal(result.sourcePackage?.status, 'accepted', JSON.stringify(result.importJob?.diagnostics));
  };
  await upload('reference-player-1.2.html', `<!doctype html><html>
    <script type="application/ld+json">{"$schema":"https://raw.githubusercontent.com/verona-interfaces/metadata/master/verona-module-metadata.json","id":"reference-player","version":"1.2.3","specVersion":"6.0","metadataVersion":"2.0","type":"player","name":[{"lang":"en","value":"Owned reference player"}]}</script>
    <body>Owned reference player</body></html>`, 'text/html');
  await upload('reference-unit.xml', nativeFixtureXml('Unit', 'unit-xml/17.6',
    '<Metadata><Id>REFERENCE-UNIT</Id><Label>Owned reference unit</Label></Metadata>' +
    '<Definition player="reference-player@1.2.3">Owned reference definition</Definition>'));
  for (const [index, label] of labels.entries()) {
    const id = starterReferenceBooklet(index);
    await upload(id + '.xml', nativeFixtureXml('Booklet', 'testcenter-booklet-xml/18.0',
      '<Metadata><Id>' + id + '</Id><Label>' + xmlText(label) + '</Label></Metadata>' +
      '<Units><Unit id="REFERENCE-UNIT" label="Owned reference unit"/></Units>'));
  }
}

export async function prepareMixedStarterReference(base, loginName) {
  const request = async (method, path, status, token, body) => {
    const response = await fetch(base + path, {method, headers: {
      ...(token ? {AuthToken: token} : {}),
      ...(body === undefined ? {} : {'Content-Type': 'application/json'}),
    }, ...(body === undefined ? {} : {body: JSON.stringify(body)})});
    const text = await response.text();
    assert.equal(response.status, status, method + ' ' + path + ': ' + text.slice(0, 360));
    return text;
  };
  const identity = JSON.parse(await request('PUT', '/session/login', 200, '', {name: loginName, password: ''}));
  assert.equal(identity.loginName, loginName);
  for (const index of [1, 0]) {
    const id = await request('PUT', '/test', 201, identity.token, {bookletName: starterReferenceBooklet(index)});
    assert.match(id, /^[1-9][0-9]*$/u);
    await request('GET', '/test/' + id, 200, identity.token);
    if (index === 1) {
      await request('PATCH', '/test/' + id + '/lock', 200, identity.token,
        {timeStamp: 1, message: 'Owned reference completion'});
    }
  }
}
