const lottie122DownloadBase = 'new URL(t,parent.location.origin)';
const lottie122Sha256 = '6a46febd83579359d943788c9eea3634ec46b55b04507f19448ffa0ca54d43a0';
const eva100ReadyVersion = 'apiVersion:this.playerMetadata.get("version")';
const eva100Sha256 = '609f2d1fda73e85b78b950d637e7d82239637627e159d169dc3793147efd8387';
const simple101LegacyAll = 'const all = dataParts.all || {};';
const simple101LegacyPage = 'this._setPlayerState(data["playerState"] || {});';
const simple101Sha256 = '08b1c6baca5e2f6e03964fc31253d4ad61028b34e09cd50310b1f449dc748526';

export async function prepareNativePlayerHtml(html: string): Promise<string> {
  const knownCode = html.includes(lottie122DownloadBase) || html.includes(eva100ReadyVersion) ||
    html.includes(simple101LegacyPage);
  if (!knownCode || !globalThis.crypto?.subtle) {
    return html;
  }
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(html));
  const sha256 = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');

  if (sha256 === lottie122Sha256) {
    // Lottie 1.2.2 reads its parent's origin before fetching avatar.json.
    // The host sends an absolute download URL, so the sandboxed Player needs no base.
    return html.replace(lottie122DownloadBase, 'new URL(t)');
  }
  if (sha256 === eva100Sha256) {
    // EVA 1.0.0 sends its module version in the ready message's Verona API field.
    return html.replace(eva100ReadyVersion, 'apiVersion:this.playerMetadata.get("api-version")');
  }
  if (sha256 === simple101Sha256) {
    // Simple 1.0.1 expects structured all data and the Verona 2 page field.
    // Keep the native stored string parts and adapt this release in its iframe.
    return html.replace(simple101LegacyAll, [
      'let all = dataParts.all || {};',
      'if (typeof all === "string") {',
      '    try { all = JSON.parse(all) || {}; } catch { all = {}; }',
      '}'
    ].join('\n            ')).replace(simple101LegacyPage,
      'this._setPlayerState(data["playerState"] || { currentPage: data.playerConfig && data.playerConfig.startPage });');
  }
  return html;
}
