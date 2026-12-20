import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {inflateRawSync} from 'node:zlib';
import {FirstSliceError} from '@testcenter-rewrite-app/application';
import {originalResourceDelivery} from '../apps/api/dist/apps/api/src/original-resource-delivery.js';
import {applyParticipantResourceCompatibility} from '../apps/api/dist/apps/api/src/participant-resource-compatibility.js';
import {handleOriginalTestHttp} from '../apps/api/dist/apps/api/src/original-test-http.js';

const root=new URL('../test-fixtures/original-testcenter/native-geogebra/',import.meta.url);
const manifest=JSON.parse(await readFile(new URL('manifest.json',root),'utf8'));
const source=Buffer.from(await readFile(new URL('web3d.nocache.js.base64',root),'utf8'),'base64');
const path='Resource/GeoGebra/GeoGebra/HTML5/5.0/web3d/web3d.nocache.js';

test('only the pinned browser script representation uses the own opaque document',()=>{
  assert.equal(createHash('sha256').update(source).digest('hex'),manifest.runtime.bootstrap.sha256);
  const before=Buffer.from(source),result=originalResourceDelivery(path,source,'script');
  assert.equal(result.adapter,'geogebra-gwt-opaque-v1');assert.equal(result.varyByDestination,true);
  const code=Buffer.from(result.bytes).toString();
  assert.ok(code.startsWith('var $wnd=window;\n'));
  assert.ok(!code.includes('t=a.contentWindow.document'));
  assert.ok(!code.includes('allow-same-origin'));assert.deepEqual(source,before);
});
test('the 5.4.940 linker differs only by its pinned cache name and retains strict script delivery',()=>{
  const cacheId=runtime=>runtime.gwtCache.sourcePath.split('/').pop().split('.')[0];
  const next=Buffer.from(source.toString().replaceAll(cacheId(manifest.runtime),cacheId(manifest.runtime940)));
  assert.equal(createHash('sha256').update(next).digest('hex'),manifest.runtime940.bootstrap.sha256);
  const served=originalResourceDelivery(path,next,'script');
  assert.equal(served.adapter,'geogebra-gwt-opaque-v1');
  assert.equal(served.varyByDestination,true);
  assert.ok(!Buffer.from(served.bytes).toString().includes('t=a.contentWindow.document'));
  assert.deepEqual(originalResourceDelivery(path,next,'empty'),{bytes:next,varyByDestination:true});
  const cache='Resource/GeoGebra/'+manifest.runtime940.gwtCache.sourcePath;
  assert.deepEqual(originalResourceDelivery(cache,next,'script'),{bytes:next});
});
for(const destination of [undefined,'empty','document',['script']])test('ordinary '+String(destination)+' delivery preserves the exact upstream bytes and varies the representation',()=>{
  const result=originalResourceDelivery(path,source,destination);
  assert.deepEqual(result.bytes,source);assert.equal(result.adapter,undefined);assert.equal(result.varyByDestination,true);
});
test('unknown asset bytes or unrelated paths never activate the compatibility adapter',()=>{
  for(const [name,bytes] of [[path,Buffer.concat([source,Buffer.from('\n/* different release */')])],['Resource/other.js',source],
    ['Resource/GeoGebra/GeoGebra/HTML5/5.0/web3d/89EAAC7096ECFDF6F8E851E8D8B0340A.cache.js',Buffer.from('unknown GWT code')]]){
    assert.deepEqual(originalResourceDelivery(name,bytes,'script'),{bytes});
  }
});

test('pinned IB document and script use the same narrow adapter while the native downloads and nonmatching files retain their bytes', async () => {
  const fixture = new URL('../test-fixtures/original-testcenter/resources/IB_SAMPLE_2025.itcr.zip.base64', import.meta.url);
  const archive = Buffer.from(await readFile(fixture, 'utf8'), 'base64');
  assert.equal(createHash('sha256').update(archive).digest('hex'), 'e1d27bb1f475ab01b6a7a134ba4279206951adb2a20480bb9cf9c6e10f091e13');
  const files = new Map();
  for (let offset = 0; archive.readUInt32LE(offset) === 0x04034b50;) {
    const compressedSize = archive.readUInt32LE(offset + 18);
    const nameSize = archive.readUInt16LE(offset + 26);
    const start = offset + 30 + nameSize + archive.readUInt16LE(offset + 28);
    assert.equal(archive.readUInt16LE(offset + 6) & 8, 0, 'Pinned ZIP local headers must identify byte ranges.');
    const name = archive.subarray(offset + 30, offset + 30 + nameSize).toString();
    files.set(name, { method: archive.readUInt16LE(offset + 8), compressed: archive.subarray(start, start + compressedSize) });
    offset = start + compressedSize;
  }
  for (const [member, mediaType, destination] of [
    ['runtimes/ib-runtime.9.9.0.html', 'text/html', 'iframe'],
    ['runtimes/9.9.0/main.220e1b93.js', 'text/javascript', 'script']
  ]) {
    const pinned = files.get(member);
    assert.equal(pinned.method, 8);
    const raw = inflateRawSync(pinned.compressed);
    const nativePath = 'Resource/IB_SAMPLE_2025/' + member;
    const canonical = applyParticipantResourceCompatibility(mediaType, raw);
    assert.notDeepEqual(canonical, raw);
    assert.deepEqual(originalResourceDelivery(nativePath, raw, destination), {
      bytes: canonical, varyByDestination: true, adapter: 'ib-opaque-parent-origin-v1'
    });
    for (const direct of [undefined, 'empty', 'document']) {
      assert.deepEqual(originalResourceDelivery(nativePath, raw, direct), { bytes: raw, varyByDestination: true });
    }
    const otherBytes = Buffer.concat([raw, Buffer.from('\n')]);
    assert.equal(applyParticipantResourceCompatibility(mediaType, otherBytes), otherBytes);
    assert.equal(applyParticipantResourceCompatibility('text/plain', raw), raw);
    assert.deepEqual(originalResourceDelivery(nativePath, otherBytes, destination), { bytes: otherBytes });
    assert.deepEqual(originalResourceDelivery('Resource/other/' + member, raw, destination), { bytes: raw });
  }
});

for(const method of ['GET','POST'])test('native file '+method+' denial cannot emit adapted code or an adapter header',async()=>{
  const headers={},responses=[];let authorized=0;
  const handled=await handleOriginalTestHttp({request:{method,headers:{'sec-fetch-dest':'script'}},
    pathname:'/file/owned-invalid-cap/ws_1/'+path,
    services:{originalTest:{resource:async()=>{authorized++;throw new FirstSliceError(403,'original_group_token_invalid','Group-Token not valid');}}},
    readBody:()=>assert.fail('A file request must not read a body'),send:(status,value)=>responses.push({status,value}),
    raw:(status,value)=>responses.push({status,value}),binary:()=>assert.fail('Denied resource bytes must not be emitted'),
    header:(name,value)=>{headers[name.toLowerCase()]=value;},reason:()=>{}});
  assert.equal(handled,true);assert.equal(responses[0].status,method==='GET'?403:405);
  assert.equal(authorized,method==='GET'?1:0);assert.equal(headers['x-testcenter-resource-adapter'],undefined);assert.equal(headers.vary,undefined);
});
