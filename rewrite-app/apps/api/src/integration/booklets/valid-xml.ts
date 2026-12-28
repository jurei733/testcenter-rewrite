import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { originalTestcenterCorpusRoot } from "../fixtures/corpus.js";
import type { BookletWorkspace } from "./workspace.js";

export async function checkValidXml(workspace: BookletWorkspace): Promise<void> {
  const {
    corpus,
    tenantKey,
    workspaceKey,
    requestJson,
    uploadMinimalOriginalUnitDependencies
  } = workspace;
  for (const [expectationIndex, expectation] of corpus.validXml.entries()) {
    const validWorkspaceKey = `${workspaceKey}-valid-${expectationIndex + 1}`;
    const validWorkspace = await requestJson(
      `/api/v1/tenants/${tenantKey}/workspaces`,
      {
        method: "POST",
        body: {
          workspaceKey: validWorkspaceKey,
          displayName: validWorkspaceKey
        }
      }
    );
    assert.equal(validWorkspace.status, 201, expectation.sourcePath);
    const validSourceDocument = readFileSync(
      resolve(originalTestcenterCorpusRoot, expectation.fixture),
      "utf8"
    );
    const referencedUnitIds = [
      ...new Set(
        [...validSourceDocument.matchAll(/<Unit\b[^>]*\bid\s*=\s*"([^"]+)"/g)]
          .map(match => match[1]?.trim() ?? "")
          .filter(Boolean)
      )
    ];
    await uploadMinimalOriginalUnitDependencies(
      tenantKey,
      validWorkspaceKey,
      referencedUnitIds
    );
    const validSourcePackage = await requestJson<{
      sourcePackage: { sourcePackageId: string };
    }>(`/api/v1/tenants/${tenantKey}/workspaces/${validWorkspaceKey}/source-packages`, {
      method: "POST",
      body: {
        fileName: expectation.fixture.split("/").at(-1),
        mediaType: "application/xml",
        sourceDocument: validSourceDocument
      }
    });
    assert.equal(validSourcePackage.status, 201, expectation.sourcePath);
    const validImport = await requestJson<{
      importJob: { status: string; diagnostics: Array<{ code: string }> };
      stagedContentRelease: {
        runtimeSnapshot: {
          bookletEntries: Array<{
            bookletKey: string;
            unitEntries: Array<{ unitKey: string }>;
          }>;
        };
      } | null;
    }>(`/api/v1/tenants/${tenantKey}/workspaces/${validWorkspaceKey}/import-jobs`, {
      method: "POST",
      body: {
        sourcePackageId: validSourcePackage.body.sourcePackage.sourcePackageId
      }
    });
    assert.equal(validImport.status, 201, expectation.sourcePath);
    assert.equal(
      validImport.body.importJob.status,
      "completed",
      `${expectation.sourcePath}: ${JSON.stringify(validImport.body.importJob.diagnostics)}`
    );
    assert.deepEqual(validImport.body.importJob.diagnostics, [], expectation.sourcePath);
    const booklet = validImport.body.stagedContentRelease?.runtimeSnapshot.bookletEntries.find(
      candidate => candidate.bookletKey === expectation.bookletKey
    );
    assert.ok(booklet, expectation.sourcePath);
    assert.deepEqual(
      booklet.unitEntries.map(unit => unit.unitKey),
      expectation.unitKeys,
      expectation.sourcePath
    );
  }
}
