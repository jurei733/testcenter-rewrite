import { nativeFixtureXml as xml } from './native-participant-browser-fixture.mjs';

export const endCases = [
  { key: 'on', policy: 'ON' },
  { key: 'last', policy: 'LAST_UNIT' },
  { key: 'off', policy: 'OFF' },
  { key: 'default' },
  { key: 'simulation', policy: 'LAST_UNIT', mode: 'run-simulation' }
].map(item => ({ mode: 'run-hot-return', ...item, booklet: 'EXIT.' + item.key.toUpperCase() }));

// The controls obey the navigation targets published by the host. A browser
// click goes through the real iframe instead of calling the controller.
const player = `<!doctype html><html lang="de">
  <head><meta charset="utf-8"><title>Aufgabenwechsel</title>
  <script type="application/ld+json">{"$schema":"https://raw.githubusercontent.com/verona-interfaces/metadata/master/verona-module-metadata.json","id":"owned-exit-player","version":"1.0.0","specVersion":"6.0","metadataVersion":"2.0","type":"player","name":[{"lang":"de","value":"Aufgabenwechsel"}]}</script></head>
  <body><h1></h1><label>Antwort <input disabled></label>
  <button id="next" disabled>Weiter</button><button id="end" disabled>Test beenden</button>
  <output id="targets"></output><output id="denied"></output>
  <script>
    let sessionId;
    const input = document.querySelector('input');
    const send = (type, fields) => parent.postMessage({type,sessionId,...fields}, '*');
    const publish = () => send('vopStateChangedNotification', {unitState:{
      dataParts: {answer:input.value}, presentationProgress:'complete',
      responseProgress: input.value.length >= 5 ? 'complete' : input.value ? 'some' : 'none'
    }});
    addEventListener('message', event => {
      if (event.source !== parent) return;
      const packet = event.data;
      if (packet?.type === 'vopStartCommand') {
        sessionId = packet.sessionId;
        document.querySelector('h1').textContent = packet.unitDefinition;
        input.value = packet.unitState?.dataParts?.answer || '';
        input.disabled = false;
      } else if (!sessionId || packet?.sessionId !== sessionId) return;
      if (packet.type === 'vopNavigationDeniedNotification') {
        document.querySelector('#denied').textContent = JSON.stringify(packet.reason);
      }
      if (!packet.playerConfig?.enabledNavigationTargets) return;
      const targets = packet.playerConfig.enabledNavigationTargets;
      document.querySelector('#targets').textContent = JSON.stringify(targets);
      for (const button of document.querySelectorAll('button')) button.disabled = !targets.includes(button.id);
    });
    input.addEventListener('input', publish);
    for (const button of document.querySelectorAll('button')) {
      button.addEventListener('click', event => {
        if (event.isTrusted) send('vopUnitNavigationRequestedNotification',{target:button.id});
      });
    }
    parent.postMessage({type:'vopReadyNotification',metadata:{specVersion:'6.0'}}, '*');
  </script></body></html>`;

export function endFixture(prefix, password) {
  const files = {'exit-player.html':player};
  for (const unit of ['A','B']) {
    files['exit-' + unit + '.xml'] = xml('Unit', 'unit-xml/17.6',
      '<Metadata><Id>EXIT.' + unit + '</Id><Label>Aufgabe ' + unit + '</Label></Metadata>' +
      '<Definition player="owned-exit-player@1.0.0">Aufgabe ' + unit + '</Definition>');
  }
  for (const {key, policy, booklet, mode} of endCases) {
    const simulation = mode === 'run-simulation';
    const last = '<Unit id="EXIT.B" label="Aufgabe B"/>';
    const config = [
      ['unit_navibuttons', 'FULL'], ['unit_responses_buffer_time', '100'],
      ['lock_test_on_termination', 'ON'], ['force_response_complete', simulation ? 'ALWAYS' : 'OFF']
    ];
    if (policy) config.push(['allow_player_to_terminate_test', policy]);
    const settings = config.map(([name,value]) => '<Config key="' + name + '">' + value + '</Config>');
    files['exit-book-' + key + '.xml'] = xml('Booklet', 'testcenter-booklet-xml/18.0',
      '<Metadata><Id>' + booklet + '</Id><Label>Wechsel ' + key + '</Label></Metadata>' +
      '<BookletConfig>' + settings.join('') + '</BookletConfig><Units><Unit id="EXIT.A" label="Aufgabe A"/>' +
      (simulation ? '<Testlet id="zweiter" label="Zweiter Block"><Restrictions>' +
        '<CodeToEnter code="START">Freigabe erteilen</CodeToEnter></Restrictions>' + last + '</Testlet>' : last) +
      '</Units>');
  }
  files['exit-roster.xml'] = xml('Testtakers','testcenter-testtaker-xml/18.0',
    '<Metadata/><Group id="' + prefix + '" label="Aufgabenwechsel">' +
    endCases.map(({key,booklet,mode}) => '<Login name="' + prefix + '-' + key + '" pw="' + password +
      '" mode="' + mode + '"><Booklet>' + booklet + '</Booklet></Login>').join('') + '</Group>');
  return files;
}
