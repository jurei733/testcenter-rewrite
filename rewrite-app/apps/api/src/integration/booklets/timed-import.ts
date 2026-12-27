import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { originalTestcenterCorpusRoot } from "../fixtures/corpus.js";
import type { BookletWorkspace } from "./workspace.js";

export async function checkTimedImport(workspace: BookletWorkspace): Promise<void> {
  const {
    tenantKey,
    createValidationWorkspace,
    requestJson,
    uploadMinimalOriginalUnitDependencies
  } = workspace;
  const version15TimedBookletXml = readFileSync(
    resolve(
      originalTestcenterCorpusRoot,
      "booklets/Booklet_sameBookletID.xml"
    ),
    "utf8"
  )
    .replace("/14.3.0/definitions/", "/15.1.6/definitions/")
    .replace('minutes="1"', 'minutes="1" leave="forbidden"');
  const version15TimedBookletWorkspaceKey = await createValidationWorkspace(
    "booklet-15-1-6-time-max-leave.xml"
  );
  await uploadMinimalOriginalUnitDependencies(
    tenantKey,
    version15TimedBookletWorkspaceKey,
    ["UNIT.SAMPLE", "UNIT.SAMPLE-2"]
  );
  const version15TimedBookletPackage = await requestJson<{
    sourcePackage: { sourcePackageId: string };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${version15TimedBookletWorkspaceKey}/source-packages`,
    {
      method: "POST",
      body: {
        fileName: "booklet-15-1-6-time-max-leave.xml",
        mediaType: "application/xml",
        sourceDocument: version15TimedBookletXml
      }
    }
  );
  assert.equal(version15TimedBookletPackage.status, 201);
  const version15TimedBookletImport = await requestJson<{
    importJob: { status: string; diagnostics: Array<{ code: string }> };
    stagedContentRelease: {
      runtimeSnapshot: {
        bookletEntries: Array<{
          testletEntries?: Array<{
            testletKey: string;
            restrictions?: { timeMax?: { minutes: number; leave: string } };
          }>;
        }>;
      };
    } | null;
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${version15TimedBookletWorkspaceKey}/import-jobs`,
    {
      method: "POST",
      body: {
        sourcePackageId:
          version15TimedBookletPackage.body.sourcePackage.sourcePackageId
      }
    }
  );
  assert.equal(
    version15TimedBookletImport.body.importJob.status,
    "completed",
    JSON.stringify(version15TimedBookletImport.body.importJob.diagnostics)
  );
  assert.deepEqual(version15TimedBookletImport.body.importJob.diagnostics, []);
  assert.deepEqual(
    version15TimedBookletImport.body.stagedContentRelease?.runtimeSnapshot
      .bookletEntries[0]?.testletEntries?.find(
        testlet => testlet.testletKey === "a_testlet_with_restrictions_100"
      )?.restrictions?.timeMax,
    { minutes: 1, leave: "forbidden" }
  );
}
