import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile, writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {attemptNativeZipUpload,openNativeZipWorkspace} from './native-workspace-zip-browser.mjs';
import {workspaceZip} from './workspace-zip-fixture.mjs';

const hash = value => createHash('sha256').update(value).digest('hex');

/** Every assessment file, including the roster, first enters this workspace
 * through real administration file selection and the protected upload route. */
export async function runNativeWorkspaceZipSmoke({browser, base, out, fixture, mark}) {
  const contexts = [], errors = [], wire = [];
  let page;
  const open = credentials => openNativeZipWorkspace({browser,base,out,fixture,credentials,contexts,errors,wire});
  const report = () => page.locator('[data-cy=upload-report]');
  try {
    const writer = await open(fixture.resourceUpload.writer); page = writer.page;
    assert.equal((await writer.catalog()).totalCount,0,'No assessment file was seeded in the root ZIP workspace');
    const result = await writer.upload('native-assessment.zip',fixture.rootArchive.bytes,201);
    const members = fixture.rootArchive.entries.map(([path])=>'native-assessment.zip_Extract/'+path).sort();
    assert.deepEqual(Object.keys(result).sort(),members);
    assert.deepEqual(await report().locator('.subheading-2').allTextContents().then(rows=>rows.map(value=>value.trim())),
      members.map(name=>name+' - Erfolgreich hochgeladen'));
    assert.equal(await report().locator('.subheading-2.error').count(),0);
    assert.ok((await report().innerText()).includes(`Contains ${fixture.manifest.runtime.entries} files.`));
    assert.match(await report().innerText(),/Verona-Version:/);
    assert.ok(await report().locator('.alert-info').count()>=2);
    assert.ok(await report().locator('.alert-warning').count()>=4);
    await page.mouse.move(1180,80);await page.getByRole('tooltip').waitFor({state:'hidden'});
    await page.locator('[data-cy=upload-report]').scrollIntoViewIfNeeded();
    await page.screenshot({path:join(out,'native-root-zip-complete-report.png'),fullPage:true});
    await page.locator('[data-cy=close-upload-report]').click();
    const published = await writer.catalog(); assert.equal(published.totalCount,6);
    assert.ok(published.items.every(file=>file.fileType!=='Package'));
    const downloads = [];
    for (const entry of fixture.rootArchive.entries) {
      const file = published.items.find(file=>file.fileName.endsWith('/'+entry[0].split('/').at(-1))); assert.ok(file);
      const row = page.locator('mat-row').filter({has:page.getByText(entry[0].split('/').at(-1),{exact:true})});
      const pending = page.waitForEvent('download'); await row.getByRole('button',{name:entry[0].split('/').at(-1),exact:true}).click(); const download = await pending;
      assert.equal(download.suggestedFilename(),entry[0].split('/').at(-1));
      const bytes = await readFile(await download.path()); assert.equal(hash(bytes),hash(entry[1]));
      await download.delete();
      downloads.push({fileName:file.fileName,bytes:bytes.length,sha256:hash(bytes)});
    }
    mark('whole-ZIP-multipart-upload-materializes-all-six-assessment-files-and-downloads-exact-bytes');
    const opaque = workspaceZip([['inside.txt','opaque nested ZIP']]);
    const partialBytes = workspaceZip([['notes.txt','independent retained'],['bad.xml','<Unit/>'],['plain.zip',opaque],
      ['geometry.xml',fixture.rootArchive.entries.find(([name])=>name.endsWith('/geometry.xml'))[1].toString().replace('NATIVE.GEOMETRY','OTHER.GEOMETRY')]]);
    const partial = await writer.upload('partial.zip',partialBytes,207);
    assert.equal(Object.keys(partial).length,4);
    assert.equal(Object.values(partial).filter(row=>row.error?.length).length,2);
    assert.deepEqual(partial['partial.zip_Extract/bad.xml'],{warning:['Unit is never used'],error:['File has no link to XSD-schema. Expected a schema URL like `https://w3id.org/iqb/spec/unit-xml/<version>` with major version 17 to 17.']});
    assert.match(partial['partial.zip_Extract/geometry.xml'].error[0],/^File of name `geometry\.xml`/);
    assert.equal(await report().locator('.subheading-2').count(),4);
    assert.equal(await report().locator('.subheading-2.error').count(),2);
    assert.equal(await report().locator('.alert-error').count(),2);
    const schemaHighlight=report().locator('.highlight').filter({hasText:'https://w3id.org/iqb/spec/unit-xml/'});
    assert.equal(await schemaHighlight.textContent(),'https://w3id.org/iqb/spec/unit-xml/<version>');
    assert.equal(await schemaHighlight.locator('*').count(),0,'Schema placeholders must stay literal text, never parsed markup.');
    assert.equal(await report().locator('.highlight').filter({hasText:'geometry.xml'}).count(),1);
    await page.mouse.move(1180,80);await page.getByRole('tooltip').waitFor({state:'hidden'});
    await page.locator('[data-cy=upload-report]').scrollIntoViewIfNeeded();
    await page.screenshot({path:join(out,'native-root-zip-partial-report.png'),fullPage:true});
    await page.locator('[data-cy=close-upload-report]').click(); const current = await writer.catalog();
    assert.equal(current.totalCount,8); assert.ok(!current.items.some(file=>file.fileName.endsWith('/bad.xml')));
    for (const file of published.items) assert.deepEqual(current.items.find(row=>row.sourcePackageId===file.sourcePackageId),file);
    assert.equal(current.items.find(file=>file.fileName==='Resource/plain.zip').fileType,'Resource');
    mark('partial-ZIP-207-reports-errors-retains-valid-siblings-and-preserves-the-original-Unit');
    const broken = workspaceZip([['first.txt','must not publish'],['late.txt','bad',{checksum:0}]]);
    const invalid = await writer.upload('corrupt.zip',broken,400); assert.match(invalid,/zip/i);
    await page.locator('[data-cy=close-upload-report]').click(); assert.deepEqual(await writer.catalog(),current);
    mark('late-corrupt-ZIP-member-rejects-the-complete-container-before-any-write');
    const reader = await open(fixture.resourceUpload.reader); page = reader.page;
    assert.equal(await page.locator('[data-cy=upload-files]').isDisabled(),true);
    assert.equal(await page.locator('[data-cy=upload-file-select]').isDisabled(),true);
    const attempted=workspaceZip([['forbidden.txt','private']]);
    const forbidden = await attemptNativeZipUpload(reader,base,{bytes:attempted}); assert.equal(forbidden.status(),403);
    const anonymous = await attemptNativeZipUpload(reader,base,{bytes:attempted,authenticated:false}); assert.equal(anonymous.status(),401);
    const foreign = await attemptNativeZipUpload(writer,base,{bytes:attempted,number:fixture.rootArchive.foreignWorkspaceNumber});
    assert.equal(foreign.status(),404);
    assert.equal(await foreign.text(),'Workspace `'+fixture.rootArchive.foreignWorkspaceNumber+'` not found.');
    const canonicalForeignPath = '/api/v1/tenants/'+fixture.scope.tenantKey+'/workspaces/'+fixture.rootArchive.foreignWorkspaceKey+'/files';
    const canonicalForeign = await writer.context.request.post(base+canonicalForeignPath,{
      headers:{Authorization:'Bearer '+writer.token},
      data:{fileName:'forbidden.zip',mediaType:'application/zip',sourceDocument:'data:application/zip;base64,'+attempted.toString('base64')}
    });
    assert.equal(canonicalForeign.status(),403);
    assert.deepEqual(await writer.catalog(),current); assert.deepEqual(errors,[]);
    mark('root-ZIP-upload-denies-readonly-anonymous-and-foreign-workspace-writers');
    await writeFile(join(out,'native-root-zip-browser-upload.json'),JSON.stringify({success:true,actualMultipart:true,actualProtectedHttp:true,
      noAssessmentFilesSeeded:true,noVisibleRootContainer:true,nativeWarningAndInfoChannelsRendered:true,originalMissingSchemaAndOverwriteReportsVerified:true,nativeSourceHeadingsAndLexicalUiOrderVerified:true,pairedTicksRenderedAsSafeTextSpans:true,allFiles:downloads,partial,invalidStatus:400,
      readOnlyStatus:403,anonymousStatus:401,foreignNativeStatus:404,foreignCanonicalStatus:403,originalPublicationPreserved:true,wire,errors},null,2));
  } catch(error) {
    await page?.screenshot({path:join(out,'native-root-zip-failure.png'),fullPage:true}).catch(()=>{});
    await writeFile(join(out,'native-root-zip-failure.json'),JSON.stringify({error:String(error),wire,errors,body:await page?.locator('body').innerText().catch(()=>'')},null,2)); throw error;
  } finally {for (const context of contexts) await context.close();}
}
