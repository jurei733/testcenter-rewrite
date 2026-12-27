import assert from "node:assert/strict";
import test from "node:test";
import { workspaceLookup } from "./workspace-lookup.fixture.js";
import { createMonitorControl } from "./monitor-control.js";

const scope = { tenantKey: "study", workspaceKey: "workspace" };
const unexpected = (): never => assert.fail("Unexpected run change, receipt or log");

function fixture() {
  const calls: string[] = [];
  const monitor = createMonitorControl({
    repository: {
      ...workspaceLookup(scope, calls),
      async getTestRunById(testRunId) {
        calls.push("run " + testRunId);
        return null;
      }
    },
    idGenerator: unexpected,
    mutateRuntimeRun: unexpected,
    projectCompletedParticipantSession: unexpected,
    buildParticipantTestLogs: unexpected,
    buildWorkspaceActivity: unexpected
  });
  return { calls, monitor };
}

test("a monitor command checks its workspace before validating debug arguments", async () => {
  const { calls, monitor } = fixture();
  await assert.rejects(monitor.issueRunCommand({
    ...scope, workspaceKey: "missing", commandType: "lock_test", testRunId: "one", debugArguments: []
  }), { statusCode: 404, errorCode: "workspace_not_found" });
  assert.deepEqual(calls, ["tenant", "workspace missing"]);
});

test("batch commands keep the order and multiplicity of missing runs without writing receipts", async () => {
  const { calls, monitor } = fixture();
  const testRunIds = ["second", "first", "second"];
  assert.deepEqual(await monitor.issueRunCommands({ ...scope, testRunIds, commandType: "lock_test" }), {
    commands: [],
    failures: testRunIds.map(testRunId => ({
      testRunId, statusCode: 404, error: "test_run_not_found", details: null,
      message: "Test run '" + testRunId + "' was not found."
    }))
  });
  assert.deepEqual(calls, testRunIds.flatMap(id => ["tenant", "workspace workspace", "run " + id]));
});
