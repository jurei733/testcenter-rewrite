import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {attemptNativeZipUpload,openNativeZipWorkspace} from './native-workspace-zip-browser.mjs';
import {workspaceZip} from './workspace-zip-fixture.mjs';

const hash=bytes=>createHash('sha256').update(bytes).digest('hex');

/** Real file selection, protected production HTTP, native file UI and downloads.
 * The fixture has never installed this resource through a service or DB seed. */
export async function runNativeResourceUploadSmoke({browser,base,out,fixture,mark}) {
  const contexts=[],errors=[],wire=[];
  const open=credentials=>openNativeZipWorkspace({browser,base,out,fixture,credentials,contexts,errors,wire});
  const download=async page=>{
    const row=page.locator('mat-row').filter({has:page.getByText('GeoGebra.itcr.zip',{exact:true})});await row.waitFor();
    const pending=page.waitForEvent('download');await row.getByRole('button',{name:'GeoGebra.itcr.zip',exact:true}).click();const file=await pending;
    assert.equal(file.suggestedFilename(),'GeoGebra.itcr.zip');
    const bytes=await readFile(await file.path());assert.equal(bytes.length,fixture.manifest.runtime.bytes);assert.equal(hash(bytes),fixture.manifest.runtime.sha256);
    await file.delete();
    return{bytes:bytes.length,sha256:hash(bytes)};
  };
  let page;
  try {
    const writer=await open(fixture.resourceUpload.writer);page=writer.page;
    const before=await writer.catalog();assert.ok(!before.items.some(file=>/GeoGebra\.itcr\.zip$/.test(file.fileName)));
    assert.equal(await page.locator('[data-cy=upload-files]').isDisabled(),false);
    const bytes=fixture.resourceUpload.bytes;assert.equal(hash(bytes),fixture.manifest.runtime.sha256);
    const uploaded=await writer.upload('GeoGebra.itcr.zip',bytes,201);
    assert.ok(uploaded['GeoGebra.itcr.zip'].info.includes(`Contains ${fixture.manifest.runtime.entries} files.`));
    assert.equal(await page.locator('[data-cy=upload-report] .subheading-2.error').count(),0);
    await page.locator('[data-cy=close-upload-report]').click();const published=await writer.catalog();
    const resource=published.items.find(file=>file.fileName==='Resource/GeoGebra.itcr.zip');assert.ok(resource);assert.equal(resource.fileType,'Resource');assert.equal(resource.fileSizeBytes,bytes.length);
    assert.equal(published.totalCount,before.totalCount+1);const identity=file=>[file.sourcePackageId,file.fileName,file.fileType,file.fileSizeBytes,file.uploadedAt];
    assert.deepEqual(published.items.filter(file=>file.sourcePackageId!==resource.sourcePackageId).map(identity),before.items.map(identity));
    mark('native-RW-administrator-uploads-real-33MB-GeoGebra-package-through-protected-multipart');
    const writerDownload=await download(page);
    mark('native-administration-download-preserves-exact-upstream-resource-archive-bytes');
    await page.mouse.move(1180,80);await page.getByRole('tooltip').waitFor({state:'hidden'});
    await page.screenshot({path:join(out,'native-resource-uploaded.png'),fullPage:true});
    const invalid=await writer.upload('broken.itcr.zip',Buffer.from('PK\x03\x04broken'),207);
    assert.ok(invalid['broken.itcr.zip'].error.length);assert.equal(await page.locator('[data-cy=upload-report] .subheading-2.error').count(),1);
    await page.locator('[data-cy=close-upload-report]').click();assert.deepEqual(await writer.catalog(),published);
    mark('native-resource-package-invalid-browser-upload-fails-without-changing-the-current-publication');
    const reader=await open(fixture.resourceUpload.reader);page=reader.page;
    assert.equal(await page.locator('[data-cy=upload-files]').isDisabled(),true);assert.equal(await page.locator('[data-cy=upload-file-select]').isDisabled(),true);
    const readerDownload=await download(page);
    const attempted=workspaceZip([['forbidden.txt','private']]);
    const forged=await attemptNativeZipUpload(reader,base,{bytes:attempted});assert.equal(forged.status(),403);
    const anonymous=await attemptNativeZipUpload(reader,base,{bytes:attempted,authenticated:false});assert.equal(anonymous.status(),401);
    assert.deepEqual(await writer.catalog(),published);assert.deepEqual(errors,[]);
    mark('native-read-only-resource-administration-keeps-download-and-denies-upload-in-UI-and-HTTP');
    await page.mouse.move(1180,80);await page.getByRole('tooltip').waitFor({state:'hidden'});
    await page.screenshot({path:join(out,'native-resource-read-only.png'),fullPage:true});
    await writeFile(join(out,'native-resource-browser-upload.json'),JSON.stringify({success:true,sourcePackageId:resource.sourcePackageId,sourceFileName:resource.fileName,resourceBytes:bytes.length,runtimeSha256:fixture.manifest.runtime.sha256,
      preparedThroughService:false,actualMultipart:true,actualProtectedHttp:true,operatorScopes:['read_write','read_only'],writerDownload,readerDownload,invalidUploadStatus:207,readerForgedUploadStatus:403,anonymousUploadStatus:401,
      existingFileIdentitiesAndSizesPreserved:true,invalidPublicationUnchanged:true,wire,errors},null,2));
  }catch(error){
    await page?.screenshot({path:join(out,'native-resource-upload-failure.png'),fullPage:true}).catch(()=>{});
    await writeFile(join(out,'native-resource-upload-failure.json'),JSON.stringify({error:String(error),errors,wire,body:await page?.locator('body').innerText().catch(()=>'')},null,2));throw error;
  }finally{for(const context of contexts)await context.close();}
}
