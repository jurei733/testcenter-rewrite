import {createHash} from 'node:crypto';
import {applyParticipantResourceCompatibility} from './participant-resource-compatibility.js';

const bootstrapSha256 = new Set([
  '59d5c0d479f30f75a586df86fb76449ec96e68079cf352803c910fc86b1d8e2b',
  'c69e749b7df5954606856e1628c99276cca8f960dace2b02cc0bbc0065d2fbe9'
]);
const gwtCaches = [
  {path: '/GeoGebra/HTML5/5.0/web3d/89EAAC7096ECFDF6F8E851E8D8B0340A.cache.js',
    cookie: '(uqd(),qqd).cookie', replacement: '(uqd(),__testcenterOpaqueGeoGebraCookie).value',
    sha256: '440cd572322de7876a1a6eb4b140d3b47b5335e77f9afc72ec623098df6304a9'},
  {path: '/GeoGebra/HTML5/5.0/web3d/4899577D4FB835C31D518AAB886097CE.cache.js',
    cookie: '(wtd(),std).cookie', replacement: '(wtd(),__testcenterOpaqueGeoGebraCookie).value',
    sha256: '77c8218afa4284c37c409298f2c20d9c437aacb7da5ebcc2001aca8b67a7dfca'}
];
const legacyDocument = 'function v(){if(t){return}var a=o.createElement(Q);a.id=L;a.style.cssText=R+S;a.tabIndex=-1;o.body.appendChild(a);t=a.contentWindow.document;if(navigator.userAgent.indexOf(T)==-1){t.open();var b=document.compatMode==U?V:W;t.write(b+X);t.close()}}';

/** The GWT linker in GeoGebra 5.4.934 and 5.4.940 uses a same-origin hidden iframe as an
 * execution container. Run that exact bootstrap in the already isolated
 * Player document instead. No application/ancestor document is exposed.
 * Ordinary downloads and stored archive bytes retain the upstream content. */
export function originalResourceDelivery(path: string, bytes: Uint8Array, destination: unknown): {
  bytes: Uint8Array; varyByDestination?: true; adapter?: string;
} {
  const ibDocument = path.endsWith('/IB_SAMPLE_2025/runtimes/ib-runtime.9.9.0.html');
  const ibScript = path.endsWith('/IB_SAMPLE_2025/runtimes/9.9.0/main.220e1b93.js');
  if (ibDocument || ibScript) {
    const raw = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const adapted = applyParticipantResourceCompatibility(ibDocument ? 'text/html' : 'text/javascript', raw);
    if (adapted === raw) return {bytes};
    if (destination !== (ibDocument ? 'iframe' : 'script')) return {bytes, varyByDestination: true};
    return {bytes: adapted, varyByDestination: true, adapter: 'ib-opaque-parent-origin-v1'};
  }
  const bootstrap = path.endsWith('/GeoGebra/HTML5/5.0/web3d/web3d.nocache.js');
  const cache = gwtCaches.find(entry => path.endsWith(entry.path));
  if (!bootstrap && !cache) return {bytes};
  const digest = createHash('sha256').update(bytes).digest('hex');
  if (cache ? cache.sha256 !== digest : !bootstrapSha256.has(digest)) return {bytes};
  if (destination !== 'script') return {bytes, varyByDestination: true};
  const source = Buffer.from(bytes).toString('utf8');
  let adapted: string;
  if (!cache) {
    if (source.split(legacyDocument).length !== 2) throw Error('Pinned GeoGebra bootstrap does not match its delivery adapter');
    adapted = 'var $wnd=window;\n'+source.replace(legacyDocument, 'function v(){if(t){return}t=o}');
  } else {
    // GWT's cookie helper assumes every document can read cookies. The opaque
    // Player cannot. Replace only these three pinned GWT references with an
    // empty, non-persistent value; document.cookie itself stays inaccessible.
    const cookie = cache.cookie;
    if (source.split(cookie).length !== 4) throw Error('Pinned GeoGebra cookie helper does not match its delivery adapter');
    adapted = "var __testcenterOpaqueGeoGebraCookie=Object.defineProperty({},'value',{get:function(){return ''},set:function(){}});\n"+
      source.split(cookie).join(cache.replacement);
  }
  return {bytes: Buffer.from(adapted),
    varyByDestination: true, adapter: 'geogebra-gwt-opaque-v1'};
}
