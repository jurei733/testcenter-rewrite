import assert from "node:assert/strict";
import test from "node:test";
import { createSystemCheckReports } from "./system-check-reports.js";
import { createWorkspaceResults } from "./workspace-results.js";

const scope = { tenantKey: "study", workspaceKey: "group" };
const unexpected = (): never => assert.fail("Unexpected write or unrelated lookup");

function fixture() {
  const calls: string[] = [];
  const shared = { tenantId: "tenant", displayName: "label", createdAt: "2026-03-01T10:00:00.000Z" };
  const repository = {
    async getTenantByKey(key: string) {
      calls.push("tenant");
      return { ...shared, tenantKey: key, status: "active" as const };
    },
    async getWorkspaceByScope(tenantKey: string, workspaceKey: string) {
      calls.push("workspace");
      return { ...shared, workspaceId: "space", workspaceKey, status: "active" as const };
    },
    async listWorkspaceActivityEventsByWorkspace(tenantId: string, workspaceId: string) {
      calls.push("events");
      assert.deepEqual([tenantId, workspaceId], ["tenant", "space"]);
      return [];
    },
    saveSystemCheckReportImport: unexpected,
    deleteWorkspaceActivityEventsByIds: unexpected,
    deleteOriginalSystemCheckReportEvents: unexpected,
    deleteGroupResultsAggregate: unexpected,
    getOriginalGroupResultInventory: unexpected
  };
  const reports = createSystemCheckReports({ repository, participantAccessTimeZone: "Europe/Berlin" });
  const results = createWorkspaceResults({
    repository,
    systemCheckReports: reports,
    workspaceActivity: { buildWorkspaceActivity: unexpected, recordWorkspaceActivity: unexpected },
    now: () => shared.createdAt,
    idGenerator: unexpected,
    requireWorkspaceSystemCheck: unexpected
  });
  return { calls, reports, results };
}

test("group deletion checks confirmation before lookup, system check deletion checks scope first", async () => {
  const { calls, results } = fixture();
  await assert.rejects(results.deleteGroupResultsBulk({ ...scope, confirmation: "", groupKeys: [] }),
    { statusCode: 400, errorCode: "group_result_delete_confirmation_mismatch" });
  assert.deepEqual(calls, []);
  await assert.rejects(results.deleteSystemCheckReports({ ...scope, confirmation: "", checkIds: [] }),
    { statusCode: 400, errorCode: "system_check_report_delete_confirmation_mismatch" });
  assert.deepEqual(calls, ["tenant", "workspace"]);
});

test("a blank report ID fails before any event read", async () => {
  const { calls, reports } = fixture();
  await assert.rejects(reports.exportSystemCheckReportsJson({ ...scope, checkIds: [" "] }),
    { statusCode: 400, errorCode: "system_check_report_check_ids_invalid" });
  assert.deepEqual(calls, ["tenant", "workspace"]);
});

test("an empty system check export retains the BOM, exact CSV header and JSON newline", async () => {
  const { calls, reports } = fixture();
  assert.equal(await reports.exportSystemCheckReportsCsv(scope),
    '\uFEFF"Titel";"SysCheck-Id";"SysCheck";"Responses";"DatumTS";"Datum";"FileName"');
  assert.equal(await reports.exportSystemCheckReportsJson(scope), "[]\n");
  assert.deepEqual(calls, ["tenant", "workspace", "events", "tenant", "workspace", "events"]);
});
