import assert from "node:assert/strict";
import test from "node:test";
import { createWorkspaceResponseRead } from "./workspace-response-read.js";

const scope = { tenantKey: "study", workspaceKey: "workspace" };
const unexpected = (): never => assert.fail("Unexpected history or release lookup");

function fixture() {
  const calls: string[] = [];
  const common = { tenantId: "tenant", displayName: "label", createdAt: "2026-03-01T10:00:00.000Z" };
  const reports = createWorkspaceResponseRead({
    repository: {
      async getTenantByKey(tenantKey) {
        calls.push("tenant");
        return { ...common, tenantKey, status: "active" };
      },
      async getWorkspaceByScope(tenantKey, workspaceKey) {
        calls.push("workspace " + workspaceKey);
        assert.equal(tenantKey, scope.tenantKey);
        return workspaceKey === scope.workspaceKey ? { ...common, workspaceId: "space", workspaceKey, status: "active" } : null;
      },
      async getOriginalGroupResultInventory(tenantId, workspaceId) {
        calls.push("inventory " + tenantId + "/" + workspaceId);
        return { people: [], bindings: [], groups: [], runs: [], reviews: [], events: [] };
      },
      getOriginalWorkspaceReportSnapshot: unexpected,
      listContentReleasesByWorkspace: unexpected,
      listWorkspaceActivityEventsByWorkspace: unexpected,
      listWorkspaceReviewsByWorkspace: unexpected,
      listParticipantRosterEntriesByWorkspace: unexpected,
      listParticipantTestLogsByWorkspace: unexpected,
      listParticipantSessionsByWorkspace: unexpected,
      listTestRunsByWorkspace: unexpected,
      getContentReleaseById: unexpected,
      listOriginalUnitsByWorkspace: unexpected
    },
    now: unexpected,
    participantAccessTimeZone: "Europe/Berlin",
    originalTestFiles: { reviewLabels: unexpected },
    workspaceFiles: { projectRelease: unexpected }
  });
  return { calls, reports };
}

test("group results stop before reading the inventory for a missing workspace", async () => {
  const { calls, reports } = fixture();
  await assert.rejects(reports.listCompleteGroupResults({ ...scope, workspaceKey: "missing" }),
    { statusCode: 404, errorCode: "workspace_not_found" });
  assert.deepEqual(calls, ["tenant", "workspace missing"]);
});

test("an empty inventory needs no participant history or release", async () => {
  const { calls, reports } = fixture();
  assert.deepEqual(await reports.listCompleteGroupResults(scope), { includesCanonical: false, items: [] });
  assert.deepEqual(calls, ["tenant", "workspace workspace", "inventory tenant/space"]);
});
