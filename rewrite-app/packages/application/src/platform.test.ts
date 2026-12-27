import assert from "node:assert/strict";
import test from "node:test";
import type { Tenant } from "@testcenter-rewrite-app/domain";
import { adminReader, adminStamp } from "./admin-access.fixture.js";
import { createPlatform } from "./platform.js";

const unexpected = (): never => assert.fail("Unexpected workspace or tenant operation");

function fixture() {
  const calls: string[] = [];
  const tenant = (tenantKey: string): Tenant => ({
    tenantKey, tenantId: "id-" + tenantKey, displayName: "Team, " + tenantKey, status: "active", createdAt: adminStamp
  });
  const platform = createPlatform({
    repository: {
      ...adminReader(calls),
      async listTenants() { calls.push("tenants"); return [tenant("b"), tenant("a")]; },
      async getTenantByKey(key) { calls.push("tenant " + key); return key === "a" ? tenant("a") : null; },
      deleteWorkspaceAggregate: unexpected,
      getWorkspaceByScope: unexpected,
      listSourcePackagesByWorkspace: unexpected,
      listWorkspacesByTenantId: unexpected,
      saveTenant: unexpected,
      saveWorkspace: unexpected
    },
    now: () => adminStamp,
    idGenerator: unexpected,
    recordWorkspaceActivity: unexpected
  });
  return { calls, platform };
}

test("tenant CSV uses the listing order, quoted cells and a final line break", async () => {
  const { calls, platform } = fixture();
  assert.equal(await platform.exportTenantsCsv(), [
    "tenantKey,displayName,status,tenantId,createdAt",
    '"a","Team, a","active","id-a","' + adminStamp + '"',
    '"b","Team, b","active","id-b","' + adminStamp + '"',
    ""
  ].join("\n"));
  assert.deepEqual(calls, ["tenants"]);
});

test("a conflicting tenant fails before id generation or persistence", async () => {
  const { calls, platform } = fixture();
  await assert.rejects(platform.createTenant({ tenantKey: "a", displayName: "New" }),
    { statusCode: 409, errorCode: "tenant_key_conflict" });
  assert.deepEqual(calls, ["tenant a"]);
});
