import assert from "node:assert/strict";
import { makeTimeFacetCases } from "./time-facets.js";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { originalTestcenterCorpusRoot } from "../fixtures/corpus.js";
import type { BookletWorkspace } from "./workspace.js";

export async function checkRestrictions(workspace: BookletWorkspace): Promise<void> {
  const {
    tenantKey,
    createValidationWorkspace,
    requestJson,
    uploadMinimalOriginalUnitDependencies
  } = workspace;
  const timedSystemBookletXml = readFileSync(
    resolve(
      originalTestcenterCorpusRoot,
      "booklets/system-test/CY_Bklt_TC-6.xml"
    ),
    "utf8"
  );
  const allowedLeaveSystemBookletXml = readFileSync(
    resolve(
      originalTestcenterCorpusRoot,
      "booklets/system-test/CY_Bklt_TC-7.xml"
    ),
    "utf8"
  );
  const completionSystemBookletXml = readFileSync(
    resolve(
      originalTestcenterCorpusRoot,
      "booklets/system-test/CY_Bklt_TC-10.xml"
    ),
    "utf8"
  );
  const lockSystemBookletXml = readFileSync(
    resolve(
      originalTestcenterCorpusRoot,
      "booklets/system-test/CY_Bklt_TC-12.xml"
    ),
    "utf8"
  );
  const xsdFacetCases = makeTimeFacetCases({
    timedSystemBookletXml,
    allowedLeaveSystemBookletXml,
    completionSystemBookletXml,
    lockSystemBookletXml
  });
  for (const xsdFacetCase of xsdFacetCases) {
    const validationWorkspaceKey = await createValidationWorkspace(
      xsdFacetCase.name
    );
    const sourcePackage = await requestJson<{
      sourcePackage: { sourcePackageId: string };
    }>(`/api/v1/tenants/${tenantKey}/workspaces/${validationWorkspaceKey}/source-packages`, {
      method: "POST",
      body: {
        fileName: `invalid-original-${xsdFacetCase.name}.xml`,
        mediaType: "application/xml",
        sourceDocument: xsdFacetCase.sourceDocument
      }
    });
    const importResult = await requestJson<{
      importJob: { status: string; diagnostics: Array<{ code: string }> };
      stagedContentRelease: null;
    }>(`/api/v1/tenants/${tenantKey}/workspaces/${validationWorkspaceKey}/import-jobs`, {
      method: "POST",
      body: { sourcePackageId: sourcePackage.body.sourcePackage.sourcePackageId }
    });
    assert.equal(importResult.body.importJob.status, "failed", xsdFacetCase.name);
    assert.ok(
      importResult.body.importJob.diagnostics.some(
        diagnostic => diagnostic.code === xsdFacetCase.diagnosticCode
      ),
      xsdFacetCase.name
    );
    assert.equal(importResult.body.stagedContentRelease, null);
  }

  const numericBooleanWorkspaceKey = await createValidationWorkspace(
    "valid-original-lock-boolean.xml"
  );
  await uploadMinimalOriginalUnitDependencies(
    tenantKey,
    numericBooleanWorkspaceKey,
    ["CY-Unit.Sample-101", "CY-Unit.Sample-102", "CY-Unit.Sample-104"]
  );
  const numericBooleanPackage = await requestJson<{
    sourcePackage: { sourcePackageId: string };
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${numericBooleanWorkspaceKey}/source-packages`, {
    method: "POST",
    body: {
      fileName: "valid-original-lock-boolean.xml",
      mediaType: "application/xml",
      sourceDocument: lockSystemBookletXml.replace('confirm="true"', 'confirm="1"')
    }
  });
  const numericBooleanImport = await requestJson<{
    importJob: { status: string; diagnostics: Array<{ code: string }> };
    stagedContentRelease: { contentReleaseId: string };
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${numericBooleanWorkspaceKey}/import-jobs`, {
    method: "POST",
    body: {
      sourcePackageId: numericBooleanPackage.body.sourcePackage.sourcePackageId
    }
  });
  assert.equal(numericBooleanImport.body.importJob.status, "completed");
  assert.deepEqual(numericBooleanImport.body.importJob.diagnostics, []);
  const numericBooleanRelease = await requestJson<{
    contentReleaseDetail: {
      contentRelease: {
        runtimeSnapshot: {
          bookletEntries: Array<{
            testletEntries?: Array<{
              testletKey: string;
              restrictions?: { lockAfterLeaving?: { confirm: boolean } };
            }>;
          }>;
        };
      };
    };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${numericBooleanWorkspaceKey}/content-releases/${numericBooleanImport.body.stagedContentRelease.contentReleaseId}`
  );
  assert.equal(
    numericBooleanRelease.body.contentReleaseDetail.contentRelease.runtimeSnapshot
      .bookletEntries[0]?.testletEntries?.[0]?.restrictions?.lockAfterLeaving
      ?.confirm,
    true
  );
}
