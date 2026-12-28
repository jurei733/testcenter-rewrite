import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { PDFDocument } from 'pdf-lib';
import { onWire, pathFor } from './native-attachment-smoke-fixture.mjs';
import { sidebar } from './attachment-manager-view.mjs';

export function attachmentFileChecks({ native, storedFile, artifacts }) {
  async function verifyFile(target, fileId, token, expected) {
    const reply = await native(pathFor(target.photo, 'file') + '/' + encodeURIComponent(fileId), token);
    assert.match(reply.headers.get('cache-control'), /private, no-store/u);
    assert.equal(reply.headers.get('content-type'), 'image/png');
    assert.deepEqual(Buffer.from(await reply.arrayBuffer()), expected);
    const persisted = storedFile(fileId);
    assert.equal(persisted?.media_type, 'image/png');
    assert.deepEqual(Buffer.from(persisted.data_base64, 'base64'), expected);
  }
  async function downloadFile(view, expected, fileName) {
    const downloaded = view.waitForEvent('download');
    void downloaded.catch(() => {});
    await sidebar(view).getByRole('link', { name: 'Datei herunterladen', exact: true }).click();
    const file = await downloaded;
    if (fileName instanceof RegExp) assert.match(file.suggestedFilename(), fileName);
    else assert.equal(file.suggestedFilename(), fileName);
    assert.deepEqual(await readFile(await file.path()), expected);
  }
  async function verifyTemplate(view, token, item, all = false) {
    const pending = onWire(view, 'GET', all ? '/attachments/pages' : pathFor(item, 'page'));
    const download = view.waitForEvent('download');
    void download.catch(() => {});
    await sidebar(view)
      .getByRole('button', {
        name: all ? 'Alle Seitenvorlagen herunterladen' : 'Seitenvorlage',
        exact: true
      })
      .click();
    const [reply, saved] = await Promise.all([pending, download]);
    assert.equal(reply.status(), 200);
    assert.equal(reply.headers()['content-type'], 'application/pdf');
    assert.match(reply.headers()['content-disposition'], all ? /pages\.pdf/u : /pages\.zip/u);
    assert.match(reply.headers()['cache-control'], /private, no-store/u);
    assert.equal(new URL(reply.url()).searchParams.has('layout'), false);
    assert.equal(await reply.request().headerValue('AuthToken'), token);
    assert.equal(await reply.request().headerValue('Authorization'), null);
    assert.equal(saved.suggestedFilename(), 'Anhänge.pdf');
    const bytes = await readFile(await saved.path());
    const pdf = await PDFDocument.load(bytes);
    assert.equal(pdf.getPageCount(), all ? 2 : 1);
    assert.equal(pdf.getCreator(), 'IQB-Testcenter');
    await writeFile(join(artifacts, all ? 'all-templates.pdf' : 'selected-template.pdf'), bytes);
  }

  return { verifyFile, downloadFile, verifyTemplate };
}
