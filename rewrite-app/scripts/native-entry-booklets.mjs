import {nativeFixtureXml as xml} from './native-participant-browser-fixture.mjs';

export async function seedEntryBooklets(upload) {
  const metadata = {$schema: 'https://raw.githubusercontent.com/verona-interfaces/metadata/master/verona-module-metadata.json',
    id: 'entry-player', version: '1.0.0', specVersion: '6.0', metadataVersion: '2.0', type: 'player',
    name: [{lang: 'de', value: 'Testaufgabe'}]};
  await upload('entry-player-1.0.html', '<!doctype html><html><script type="application/ld+json">' + JSON.stringify(metadata) +
    '</script><body><main></main><script>addEventListener("message",e=>{' +
    'if(e.source===parent&&e.data?.type==="vopStartCommand") document.querySelector("main").textContent="Testaufgabe";});' +
    'parent.postMessage({type:"vopReadyNotification",metadata:{specVersion:"6.0"}},"*");</script></body></html>', 'text/html');
  await upload('unit.xml', xml('Unit', 'unit-xml/17.6', '<Metadata><Id>ENTRY.UNIT</Id><Label>Testaufgabe</Label></Metadata>' +
    '<Definition player="entry-player@1.0.0">Test</Definition>'));
  for (const id of ['FIRST', 'NEXT']) {
    await upload(id + '.xml', xml('Booklet', 'testcenter-booklet-xml/18.0',
      '<Metadata><Id>ENTRY.' + id + '</Id><Label>Heft ' + id + '</Label></Metadata>' +
      '<Units><Unit id="ENTRY.UNIT" label="Testaufgabe"/></Units>'));
  }
}
