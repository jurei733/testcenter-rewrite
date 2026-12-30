const lottie122DownloadBase = 'new URL(t,parent.location.origin)';
const lottie122Sha256 = '6a46febd83579359d943788c9eea3634ec46b55b04507f19448ffa0ca54d43a0';
const eva100ReadyVersion = 'apiVersion:this.playerMetadata.get("version")';
const eva100Sha256 = '609f2d1fda73e85b78b950d637e7d82239637627e159d169dc3793147efd8387';
const simpleLegacyAll = 'const all = dataParts.all || {};';
const simple101LegacyPage = 'this._setPlayerState(data["playerState"] || {});';
const simple101StartPage = 'Pages.goto(playerState.currentPage || 1);';
const simple101Sha256 = '08b1c6baca5e2f6e03964fc31253d4ad61028b34e09cd50310b1f449dc748526';
const simpleStartPage = 'Pages.goto(playerConfig.startPage || 1);';
const simple210Sha256 = '95343e3c9a9855da177f805b81a3b1a43136b4c9ca6f7a1c87a43cd34fb70770';
const simple400Sha256 = '3d7023bc70bbaf1996480ba24feecb0fe5394dcf58a325da6b9c3e07cac35f6b';
const simple520Sha256 = '23177baf0020355e04c52841b61e872c62aed7c536dfa93155783d3ae1bf0727';
const simple605Sha256 = 'bece3e969e4267a5690620b4a9b056c5245c02697628b1306dca630423a7b2d3';
const aspectCheckState = 'this.mediaPlayerService.mediaStatusChanged,this.unitStateService.pagePresented';
const aspectCheckInitializers = new Map([
  ['9a65e1cfbeddbea1222d3f88afe57d69d075189809b80a5dcff26bbc710a1dd5', 'Pn'], // 2.12.3
  ['147563ed3129f03aa6d204b2a8195c0da9caa2c5f6a2fc6581abdc1b76403bb8', 'Pn'], // 2.12.6
  ['0572e1e302ba465a1ad03514bd8c38201903b9934ce70d1656bc790af86ed27d', 'Un'] // 3.1.2
]);
const externalSampleSha256 = '532310b1f4bf1eab6eaaa1603962a39566919b5669974f7b1a7dc2de4316d202';
const externalSampleAppend = 'document.querySelector("#unit").innerHTML += await res.text();';

export type PreparedNativePlayerDocument = {
  html: string;
  restoresAuthoredPageIds: boolean;
  inlineCheckSnapshot?: true;
  flushSimpleInput?: true;
};

export async function prepareNativePlayerHtml(html: string): Promise<string> {
  return (await preparePlayerDocument(html, 'standard')).html;
}

export function prepareInlineSystemCheck(html: string): Promise<PreparedNativePlayerDocument> {
  return preparePlayerDocument(html, 'system-check');
}

export function prepareNativePlayerDocument(html: string, definition?: string): Promise<PreparedNativePlayerDocument> {
  return preparePlayerDocument(html, 'participant', definition);
}

async function digestText(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
}

async function preparePlayerDocument(
  html: string, context: 'standard' | 'system-check' | 'participant', definition?: string
): Promise<PreparedNativePlayerDocument> {
  const boundRestoredPage = context === 'participant';
  const ordinary = {html, restoresAuthoredPageIds: false};
  const knownCode = html.includes(lottie122DownloadBase) || html.includes(eva100ReadyVersion) ||
    html.includes(simple101LegacyPage) || html.includes(simpleStartPage) ||
    (context === 'system-check' && html.includes(aspectCheckState));
  if (!knownCode || !globalThis.crypto?.subtle) {
    return ordinary;
  }
  const sha256 = await digestText(html);
  const aspectInit = context === 'system-check' && aspectCheckInitializers.get(sha256);
  if (aspectInit) {
    const prepared = withAspectCheckSnapshot(html, aspectInit);
    return prepared === html ? ordinary : {...ordinary, html: prepared, inlineCheckSnapshot: true};
  }

  if (sha256 === lottie122Sha256) {
    // Lottie 1.2.2 reads its parent's origin before fetching avatar.json.
    // The host sends an absolute download URL, so the sandboxed Player needs no base.
    return {...ordinary, html: html.replace(lottie122DownloadBase, 'new URL(t)')};
  }
  if (sha256 === eva100Sha256) {
    // EVA 1.0.0 sends its module version in the ready message's Verona API field.
    return {...ordinary, html: html.replace(eva100ReadyVersion, 'apiVersion:this.playerMetadata.get("api-version")')};
  }
  if (sha256 === simple101Sha256) {
    // Simple 1.0.1 expects structured all data and the Verona 2 page field.
    // Keep the native stored string parts and adapt this release in its iframe.
    const restored = withSimpleAllState(html).replace(simple101LegacyPage,
      'this._setPlayerState(data["playerState"] || { currentPage: data.playerConfig && data.playerConfig.startPage });');
    return boundRestoredPage
      ? simpleParticipant(withSimplePageBounds(restored, simple101StartPage, 'playerState.currentPage'))
      : {html: restored, restoresAuthoredPageIds: true};
  }
  if (sha256 === simple210Sha256 && boundRestoredPage) {
    // Verona 3 expects an object in all and a one-based startPage in its native iframe.
    return simpleParticipant(withSimplePageBounds(withSimpleAllState(html), simpleStartPage, 'playerConfig.startPage'));
  }
  if (sha256 === simple400Sha256 || sha256 === simple520Sha256 || sha256 === simple605Sha256) {
    if (sha256 === simple605Sha256 && context === 'system-check') {
      return { html: withSimpleCheckSnapshot(html), restoresAuthoredPageIds: true, inlineCheckSnapshot: true };
    }
    let runtime = html;
    if (boundRestoredPage && (sha256 === simple520Sha256 || sha256 === simple605Sha256)) {
      runtime = withSimplePageReport(runtime);
    }
    if (sha256 === simple605Sha256 && boundRestoredPage) {
      runtime = withSimpleCommitOnChange(runtime);
      if (definition?.includes(externalSampleAppend) && await digestText(definition) === externalSampleSha256) {
        runtime = withSimpleSampleAppend(runtime);
      }
    }
    return boundRestoredPage
      ? simpleParticipant(withSimplePageBounds(runtime, simpleStartPage, 'playerConfig.startPage'))
      : {html, restoresAuthoredPageIds: true};
  }
  return ordinary;
}

function withAspectCheckSnapshot(html: string, initializer: string): string {
  // The ASPECT UnitStateDirective defers its notifications by 100 ms.
  // Read the same three stores before navigation can destroy the Unit.
  const binding = initializer + '(' + aspectCheckState;
  return html.replace('ngOnInit(){' + binding, `ngOnInit(){
    const checkSnapshot = event => {
      const request = event.data;
      const sessionId = this.veronaPostService.sessionID;
      if (event.source !== window.parent || !sessionId || request?.type !== 'tcInlineCheckGetState' ||
          request.sessionId !== sessionId || typeof request.requestId !== 'string' || event.ports.length !== 1) return;
      const port = event.ports[0];
      try {
        const dataParts = {
          stateVariableCodes: JSON.stringify(this.stateVariableStateService.getResponses()),
          elementCodes: JSON.stringify(this.unitStateService.getResponses()),
          geometryVariableCodes: JSON.stringify(this.geometryVariableStateService.getResponses())
        };
        port.postMessage({sessionId, requestId: request.requestId, dataParts, unitStateDataType: 'iqb-standard@1.0'});
      } finally {
        port.close();
      }
    };
    window.addEventListener('message', checkSnapshot);
    this.ngUnsubscribe.subscribe(() => window.removeEventListener('message', checkSnapshot));
    ${binding}`);
}

function withSimpleCheckSnapshot(html: string): string {
  // The published player collects form values synchronously but defers
  // notifications. Answer a single request on the port supplied by the
  // parent, without giving the opaque frame any additional permissions.
  return html.replace(simpleMessageBinding, `${simpleMessageBinding}
  window.addEventListener('message', event => {
    const request = event.data;
    if (event.source !== window.parent || !sessionId || request?.type !== 'tcInlineCheckGetState' ||
        request.sessionId !== sessionId || typeof request.requestId !== 'string' || event.ports.length !== 1) return;
    const port = event.ports[0];
    try {
      port.postMessage({sessionId, requestId: request.requestId, dataParts: Unit.getData(), unitStateDataType});
    } finally {
      port.close();
    }
  });`);
}

function withSimpleSampleAppend(html: string): string {
  // The IQB example fetches one extra resource after the form is live.
  // Replacing the whole unit drops focus, listeners and unsaved form values.
  // Adapt just this pair at render time, keeping both source files and the
  // Verona start message intact.
  const append = 'document.querySelector("#unit").insertAdjacentHTML("beforeend", await res.text());';
  return html.replace('createContextualFragment(unitDef)',
    'createContextualFragment(unitDef.replace(' + JSON.stringify(externalSampleAppend) + ', ' + JSON.stringify(append) + '))');
}

const simpleMessageBinding = "window.addEventListener('message', event => {Message.receive(event.data.type, event.data)}, false);";
const simpleReportDelta = [
  '    const message = Message.send._createStateMsg();',
  '    if (message.playerState || message.unitState || message.log) Message.send._send(message);'
].join('\n');

function simpleParticipant(html: string): PreparedNativePlayerDocument {
  // Blurring a field and clicking Next can happen in the same browser task.
  // Reply on the same postMessage queue as the player's previous changes,
  // after letting the player report any delta still in its debounce window.
  // A reload only needs the earlier messages from the input listener. A new
  // snapshot after restoring a unit can change untouched fields and progress.
  const runtime = html.replace(simpleMessageBinding, `${simpleMessageBinding}
  window.addEventListener('message', event => {
    const request = event.data;
    if (event.source !== window.parent || !sessionId || request?.type !== 'tcSimpleFlushInput' ||
        request.sessionId !== sessionId || typeof request.requestId !== 'string') return;
    if (!request.queuedOnly) {
${simpleReportDelta}
    }
    window.parent.postMessage({type: 'tcSimpleInputFlushed', sessionId, requestId: request.requestId}, '*');
  });`);
  return {html: withSimpleTextInput(runtime), restoresAuthoredPageIds: true, flushSimpleInput: true};
}

function withSimpleTextInput(html: string): string {
  // Reload can replace a focused frame before a keyup or the keyboard
  // debounce. Let the host journal the player's own delta on input. Keep
  // the normal trailing report for any later state or log changes. Simple's
  // snapshot comparison suppresses repeated data in that report.
  const keyup = /PlayerUI\.addEventListener\('keyup', PlayerUI\.itemElements,\s+(Time\.debounce\(Message\.send\.vopStateChangedNotification, parseInt\(playerSettings\.debounceKeyboardEvents\), 10\))\s+\);/;
  return html.replace(keyup, `const reportTextEdit = $1;
  PlayerUI.addEventListener('keyup', PlayerUI.itemElements, reportTextEdit);
  PlayerUI.addEventListener('input', PlayerUI.itemElements, event => {
    if (!event.isTrusted || event.isComposing || typeof event.inputType !== 'string') return;
    Answers.setStatusChanged?.(event);
    PlayerUI.markElementTouched?.(event.target);
${simpleReportDelta}
    reportTextEdit();
  });`);
}

function withSimplePageReport(html: string): string {
  // An immediate reload can retire the frame during Simple's debounce.
  // Send only the delta observed by the player after it opens the page.
  const command = 'document.addEventListener("vopPageNavigationCommand", event => Pages.goto(event.detail.target));';
  return html.replace(command, [
    'document.addEventListener("vopPageNavigationCommand", event => {',
    '    Pages.goto(event.detail.target);',
    simpleReportDelta,
    '  });'
  ].join('\n'));
}

function withSimpleCommitOnChange(html: string): string {
  // Simple 6.0.5 debounces even the final change on blur. The iframe can
  // disappear before the adaptive rule sees that answer. Flush the player's
  // own delta after it marks the field changed. Its queued callback still
  // handles subsequent edits and suppresses already reported values.
  const binding = "PlayerUI.addEventListener('change', PlayerUI.itemElements, Answers.setStatusChanged);";
  return html.replace(binding, [
    binding,
    "  PlayerUI.addEventListener('change', PlayerUI.itemElements, () => {",
    simpleReportDelta,
    '  });'
  ].join('\n'));
}

function withSimpleAllState(html: string): string {
  return html.replace(simpleLegacyAll, [
    'let all = dataParts.all || {};',
    'if (typeof all === "string") {',
    '    try { all = JSON.parse(all) || {}; } catch { all = {}; }',
    '}'
  ].join('\n            '));
}

function withSimplePageBounds(html: string, startCall: string, savedPage: string): string {
  // These releases have loaded the Unit and enumerated its fieldsets before restoring.
  return html.replace(startCall, [
    'const restoredPage = Number(' + savedPage + ');',
    'const pageExists = Number.isSafeInteger(restoredPage) && restoredPage > 0 && restoredPage <= Pages.pageCount &&',
    '  document.querySelector("fieldset:nth-of-type(" + restoredPage + ")");',
    'Pages.goto(pageExists ? restoredPage : 1);'
  ].join('\n      '));
}
