import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { originalTestcenterCorpusRoot } from "../fixtures/corpus.js";
import type { BookletWorkspace } from "./workspace.js";

export async function checkInvalidXml(workspace: BookletWorkspace): Promise<void> {
  const { corpus, tenantKey, workspaceKey, createValidationWorkspace, requestJson } = workspace;
  for (const expectation of corpus.invalidXml) {
    const fixtureText = readFileSync(
      resolve(originalTestcenterCorpusRoot, expectation.fixture),
      "utf8"
    );
    if (expectation.kind === "source-package") {
      const validationWorkspaceKey = await createValidationWorkspace(
        expectation.sourcePath
      );
      const invalidSourcePackage = await requestJson<{
        sourcePackage: { sourcePackageId: string };
      }>(`/api/v1/tenants/${tenantKey}/workspaces/${validationWorkspaceKey}/source-packages`, {
        method: "POST",
        body: {
          fileName: expectation.fixture.split("/").at(-1),
          mediaType: "application/xml",
          sourceDocument: fixtureText
        }
      });
      assert.equal(invalidSourcePackage.status, 201, expectation.sourcePath);
      const invalidImport = await requestJson<{
        importJob: {
          status: string;
          diagnostics: Array<{ code: string; severity: string }>;
        };
        stagedContentRelease: null;
      }>(`/api/v1/tenants/${tenantKey}/workspaces/${validationWorkspaceKey}/import-jobs`, {
        method: "POST",
        body: {
          sourcePackageId:
            invalidSourcePackage.body.sourcePackage.sourcePackageId
        }
      });
      assert.equal(invalidImport.status, 201, expectation.sourcePath);
      assert.equal(invalidImport.body.importJob.status, "failed", expectation.sourcePath);
      assert.ok(
        invalidImport.body.importJob.diagnostics.some(
          diagnostic =>
            diagnostic.code === expectation.diagnosticCode &&
            diagnostic.severity === "error"
        ),
        expectation.sourcePath
      );
      assert.equal(invalidImport.body.stagedContentRelease, null);
      continue;
    }

    const invalidRoster = await requestJson<{
      error: string;
      details: { diagnostics: Array<{ code: string; severity: string }> };
    }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/participant-roster`, {
      method: "POST",
      body: { rosterText: fixtureText }
    });
    assert.equal(invalidRoster.status, 400, expectation.sourcePath);
    assert.equal(invalidRoster.body.error, "participant_roster_xml_invalid");
    assert.ok(
      invalidRoster.body.details.diagnostics.some(
        diagnostic =>
          diagnostic.code === expectation.diagnosticCode &&
          diagnostic.severity === "error"
      ),
      expectation.sourcePath
    );
  }
}
