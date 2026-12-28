import assert from "node:assert/strict";
import test from "node:test";
import type { TestRun } from "@testcenter-rewrite-app/domain";
import { FirstSliceError } from "./first-slice-error.js";
import { requireStoredTestRun } from "./participant/run-access.js";

test("the existence check does not normalize or mutate a stored run", () => {
  const stamp = "2024-01-03T11:22:33.000Z";
  const run: TestRun = {
    tenantId: "tenant", workspaceId: "workspace", participantSessionId: "session",
    testRunId: "R-9", contentReleaseId: "version-1", bookletKey: "A", currentUnitKey: null,
    unitResponses: {}, status: "running", createdAt: stamp, updatedAt: stamp, completedAt: null
  };
  Object.freeze(run);
  const snapshot = structuredClone(run);
  requireStoredTestRun(run, "R-9");
  assert.deepEqual(run, snapshot);
});

test("the participant run lookup reports its original 404 without extra details", () => {
  assert.throws(() => requireStoredTestRun(null, "R-9"), (error: unknown) => {
    assert.ok(error instanceof FirstSliceError);
    assert.equal(error.statusCode, 404);
    assert.equal(error.errorCode, "test_run_not_found");
    assert.equal(error.message, "Test run 'R-9' was not found.");
    assert.equal(error.details, null);
    return true;
  });
});
