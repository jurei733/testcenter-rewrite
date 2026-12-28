import assert from "node:assert/strict";
import test from "node:test";
import { createImportJobs } from "./import-jobs.js";

const scope = { tenantKey: "study", workspaceKey: "workspace", sourcePackageId: "selection" };
const unexpected = (): never => assert.fail("Import must stop before reservation, publication and roster updates");

function fixture() {
  const calls: string[] = [];
  const common = { tenantId: "tenant", displayName: "label", createdAt: "2026-03-01T10:00:00.000Z" };
  const { createImportJobWithRelease } = createImportJobs({
    repository: {
      async getTenantByKey(tenantKey) {
        calls.push("tenant");
        return tenantKey === scope.tenantKey ? { ...common, tenantKey, status: "active" } : null;
      },
      async getWorkspaceByScope(tenantKey, workspaceKey) {
        calls.push("workspace");
        assert.equal(tenantKey, scope.tenantKey);
        return { ...common, workspaceId: "space", workspaceKey, status: "active" };
      },
      async listWorkspaceActivityEventsByWorkspace(tenantId, workspaceId) {
        calls.push("history " + tenantId + "/" + workspaceId);
        return [];
      },
      async getSourcePackageById(id) { calls.push("source " + id); return null; },
      listSourcePackagesByWorkspace: unexpected,
      mutateSourcePackageImport: unexpected,
      reserveSourcePackageAssembly: unexpected
    },
    xmlValidationContext: { profile: "original-19" },
    now: () => common.createdAt,
    idGenerator: unexpected,
    buildWorkspaceActivity: unexpected,
    readPhysicalRoster: unexpected,
    physicalRosterConflict: unexpected,
    importParticipantRosterDocumentsForWorkspace: unexpected
  });
  return { calls, createImportJobWithRelease };
}

test("an unknown tenant prevents import history and source reads", async () => {
  const { calls, createImportJobWithRelease } = fixture();
  await assert.rejects(createImportJobWithRelease({ ...scope, tenantKey: "missing" }),
    { statusCode: 404, errorCode: "tenant_not_found" });
  assert.deepEqual(calls, ["tenant"]);
});

test("import history is captured before a missing source is reported", async () => {
  const { calls, createImportJobWithRelease } = fixture();
  await assert.rejects(createImportJobWithRelease(scope), { statusCode: 404, errorCode: "source_package_not_found" });
  assert.deepEqual(calls, ["tenant", "workspace", "history tenant/space", "source selection"]);
});
