import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { originalTestcenterCorpusRoot } from "../fixtures/corpus.js";
import type { BookletWorkspace } from "./workspace.js";

export async function checkSchemaFallback(workspace: BookletWorkspace) {
  const {
    corpus,
    tenantKey,
    createValidationWorkspace,
    requestJson,
    uploadMinimalOriginalUnitDependencies
  } = workspace;
  const validBookletXml = readFileSync(
    resolve(originalTestcenterCorpusRoot, corpus.booklets[0].fixture),
    "utf8"
  );
  const schemaLessBookletXml = validBookletXml.replace(
    /\s+xsi:noNamespaceSchemaLocation=(?:"[^"]*"|'[^']*')/,
    ""
  );
  const schemaLessWorkspaceKey = await createValidationWorkspace(
    "booklet-without-schema-reference.xml"
  );
  await uploadMinimalOriginalUnitDependencies(
    tenantKey,
    schemaLessWorkspaceKey,
    ["UNIT.SAMPLE", "UNIT.SAMPLE-2"]
  );
  const schemaLessPackage = await requestJson<{
    sourcePackage: { sourcePackageId: string };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${schemaLessWorkspaceKey}/source-packages`,
    {
      method: "POST",
      body: {
        fileName: "booklet-without-schema-reference.xml",
        mediaType: "application/xml",
        sourceDocument: schemaLessBookletXml
      }
    }
  );
  assert.equal(schemaLessPackage.status, 201);
  const schemaLessImport = await requestJson<{
    importJob: {
      status: string;
      diagnostics: Array<{ code: string; severity: string }>;
    };
    stagedContentRelease: { contentReleaseId: string } | null;
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${schemaLessWorkspaceKey}/import-jobs`,
    {
      method: "POST",
      body: {
        sourcePackageId: schemaLessPackage.body.sourcePackage.sourcePackageId
      }
    }
  );
  assert.equal(schemaLessImport.body.importJob.status, "completed");
  assert.deepEqual(
    schemaLessImport.body.importJob.diagnostics.map(diagnostic => ({
      severity: diagnostic.severity,
      code: diagnostic.code
    })),
    [
      {
        severity: "warning",
        code: "testcenter_xml_schema_reference_missing"
      }
    ],
    "schema-less Original XML should use the current compatibility profile"
  );
  assert.ok(schemaLessImport.body.stagedContentRelease);

  return { validBookletXml, schemaLessBookletXml };
}

export type BookletDocuments = Awaited<ReturnType<typeof checkSchemaFallback>>;
