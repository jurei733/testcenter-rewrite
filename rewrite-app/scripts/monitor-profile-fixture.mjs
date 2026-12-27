import {nativeFixtureXml as xml} from './native-participant-browser-fixture.mjs';

// The same user, group and profile IDs are used for both generations.
// IQB 19.0 ships the 18.0 example. The 18.3 example adds hiddenControls.
export function monitorProfileFixture(version, password, prefix = '') {
  const modern = version === '19.2';
  const schema = modern ? '18.3' : '18.0';
  const login = id => prefix + 'raum-' + id.toLowerCase();
  const groupId = prefix + 'ROOM';
  const variants = [
    {label:'Heft 1', view:'small', group:'hide', omit:'NEXT', keep:'FIRST', hide:modern ? 'finish' : ''},
    {label:'Heft 2', view:'medium', group:'show', omit:'FIRST', keep:'NEXT', hide:modern ? 'pause' : ''}
  ];
  const booklets = prefix ? {
    FIRST: {id:'BOOKLET.SAMPLE-1', label:'Sample booklet'},
    NEXT: {id:'BOOKLET.SAMPLE-3', label:'Similar Booklet to Sample 1'}
  } : {
    FIRST: {id:'ENTRY.FIRST', label:'Heft FIRST'},
    NEXT: {id:'ENTRY.NEXT', label:'Heft NEXT'}
  };
  function roster({label, view, group, omit, hide}) {
    const controls = hide ? 'hiddenControls="' + hide + '" ' : '';
    return Buffer.from(xml('Testtakers','testcenter-testtaker-xml/' + schema,
      '<Metadata/><Profiles><GroupMonitor>' +
      '<Profile id="all" label="Alle anzeigen" view="full" filterPending="no"/>' +
      '<Profile id="focus" label="' + label + '" view="' + view + '" groupColumn="' + group + '" ' +
      controls + 'filterPending="no" filterLocked="no">' +
      '<Filter label="Ein Heft" field="bookletLabel" type="equal" value="' + booklets[omit].label + '"/>' +
      '<Filter label="Rote Karte" field="state" type="equal" value="locked"/>' +
      '</Profile></GroupMonitor></Profiles><Group id="' + groupId + '" label="Raum 2">' +
      Object.entries(booklets).map(([id, booklet]) => '<Login name="' + login(id) + '" pw="' + password +
        '" mode="run-hot-return"><Booklet>' + booklet.id + '</Booklet></Login>').join('') +
      '<Login mode="monitor-group" name="' + login('leitung') + '" pw="' + password + '">' +
      '<Profile id="all"/><Profile id="focus"/></Login></Group>'));
  }
  return {login, groupId, variants, booklets, roster};
}
