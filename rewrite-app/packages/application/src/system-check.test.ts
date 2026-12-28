import assert from "node:assert/strict";
import test from "node:test";
import { createSystemCheck } from "./system-check.js";
import { createSystemCheckCatalog } from "./system-check-catalog.js";

const scope = { tenantKey: "study", workspaceKey: "group" };
const unexpected = (): never => assert.fail("Unexpected file read, report write or activity");

function fixture() {
  const calls: string[] = [];
  const common = { tenantId: "tenant", displayName: "label", createdAt: "2026-03-01T10:00:00.000Z" };
  const tenant = { ...common, tenantKey: scope.tenantKey, status: "active" as const };
  const workspace = { ...common, workspaceKey: scope.workspaceKey, workspaceId: "space", status: "active" as const };
  const repository = {
    async listTenants() {
      calls.push("tenants");
      return [tenant, { ...tenant, tenantId: "other", status: "suspended" as const }];
    },
    async listWorkspacesByTenantId(tenantId: string) {
      calls.push("workspaces " + tenantId);
      return [workspace, { ...workspace, workspaceKey: "old", status: "archived" as const }];
    },
    async getTenantByKey(key: string) { calls.push("tenant " + key); return tenant; },
    async getWorkspaceByScope(tenantKey: string, key: string) {
      calls.push("workspace " + key);
      assert.equal(tenantKey, scope.tenantKey);
      return workspace;
    },
    async listSourcePackagesByWorkspace() { calls.push("packages"); return []; },
    async listWorkspaceActivityEventsByWorkspace() { calls.push("events"); return []; },
    async listContentReleasesByWorkspace() { calls.push("releases"); return []; },
    getSourcePackageById: unexpected
  };
  const systemCheckCatalog = createSystemCheckCatalog({
    repository,
    workspaceFiles: { read: unexpected },
    listRuntimeContentReleases: repository.listContentReleasesByWorkspace,
    projectWorkspaceFile: unexpected
  });
  const service = createSystemCheck({
    repository,
    systemCheckCatalog,
    now: () => common.createdAt,
    idGenerator: unexpected,
    formatLegacySystemCheckDate: unexpected,
    normalizeSystemCheckReportEntries: unexpected,
    recordWorkspaceActivity: unexpected
  });
  return { calls, service };
}

test("an explicit empty system check scope does not enumerate all workspaces", async () => {
  const { calls, service } = fixture();
  assert.deepEqual(await service.listSystemCheckChoices({ scopes: [] }), []);
  assert.deepEqual(calls, []);
});

test("automatic system check scope skips suspended tenants and archived workspaces", async () => {
  const { calls, service } = fixture();
  assert.deepEqual(await service.listSystemCheckChoices({}), []);
  assert.deepEqual(calls, [
    "tenants", "workspaces tenant", "tenant study", "workspace group", "packages", "events"
  ]);
});

test("a missing system check is rejected after looking at both files and releases", async () => {
  const { calls, service } = fixture();
  await assert.rejects(service.getSystemCheck({ ...scope, checkId: "unknown" }),
    { statusCode: 404, errorCode: "system_check_not_found" });
  assert.deepEqual(calls, ["tenant study", "workspace group", "packages", "events", "releases"]);
});
