import assert from "node:assert/strict";
import test from "node:test";
import type { ContentRelease, TestRun } from "@testcenter-rewrite-app/domain";
import { createMonitorRead } from "./monitor-read.js";

const stamp = "2026-01-03T00:00:00.000Z";
const keys = { tenantKey: "study", workspaceKey: "group" };
const scope = { tenantId: "tenant-1", workspaceId: "workspace-1" };

function run(testRunId: string, changes: Partial<TestRun> = {}): TestRun {
  return {
    ...scope,
    testRunId,
    participantSessionId: "session-" + testRunId,
    contentReleaseId: "release-1",
    bookletKey: 'example "B"',
    currentUnitKey: null,
    unitResponses: {},
    status: "running",
    createdAt: stamp,
    updatedAt: stamp,
    completedAt: null,
    ...changes
  };
}

function fixture(runs: TestRun[] = []) {
  const calls: string[] = [];
  const release: ContentRelease = {
    ...scope, contentReleaseId: "release-1", importJobId: "import", releaseLabel: "demo",
    runtimeSnapshot: { bookletEntries: [] }, status: "active", createdAt: stamp, activatedAt: stamp
  };
  const shared = { displayName: "example", status: "active" as const, createdAt: stamp };
  const service = createMonitorRead({
    repository: {
      async getTenantByKey(key) {
        calls.push("tenant");
        return key === keys.tenantKey ? { ...shared, tenantKey: key, tenantId: scope.tenantId } : null;
      },
      async getWorkspaceByScope(tenantKey, workspaceKey) {
        calls.push("workspace");
        assert.equal(tenantKey, keys.tenantKey);
        return workspaceKey === keys.workspaceKey ? { ...shared, ...scope, workspaceKey } : null;
      },
      async listTestRunsByWorkspace(tenantId, workspaceId) {
        calls.push("runs");
        assert.deepEqual({ tenantId, workspaceId }, scope);
        return runs;
      },
      async listParticipantSessionsByWorkspace() { calls.push("sessions"); return []; },
      async listParticipantRosterEntriesByWorkspace() { calls.push("roster"); return []; },
      async listLatestParticipantTestStateLogsByWorkspace() { calls.push("logs"); return []; }
    },
    now: () => { calls.push("clock"); return stamp; },
    async listRuntimeContentReleases(tenantId, workspaceId) {
      calls.push("releases");
      assert.deepEqual({ tenantId, workspaceId }, scope);
      return [release];
    },
    async persistEffectiveTestletTimerState({ testRun, timestamp, contentRelease }) {
      calls.push("timer " + testRun.testRunId);
      assert.equal(timestamp, stamp);
      assert.equal(contentRelease, release);
      return { ...testRun, locked: true };
    }
  });
  return { calls, service };
}

test("monitor scope checks tenant first, then workspace, before reading any runs", async () => {
  const { calls, service } = fixture();
  await assert.rejects(service.listOpenRuns({ ...keys, tenantKey: "other" }), {
    statusCode: 404, errorCode: "tenant_not_found"
  });
  await assert.rejects(service.listOpenRuns({ ...keys, workspaceKey: "other" }), {
    statusCode: 404, errorCode: "workspace_not_found"
  });
  assert.deepEqual(calls, ["tenant", "tenant", "workspace"]);
});

test("monitor reads advance only live timers in storage order, before sorting and filtering", async () => {
  const { calls, service } = fixture([
    run("new"),
    run("finished", { status: "completed", completedAt: stamp }),
    run("old", { updatedAt: "2026-01-01T00:00:00.000Z" }),
    run("orphan", { contentReleaseId: "removed", updatedAt: "2026-01-02T00:00:00.000Z" })
  ]);
  const items = await service.listOpenRuns({ ...keys, limit: 2 });
  assert.deepEqual(items.map(item => [item.testRunId, item.locked]), [["old", true], ["orphan", false]]);
  assert.deepEqual(calls, [
    "tenant", "workspace", "runs", "releases", "clock", "timer new", "timer old",
    "sessions", "roster", "logs"
  ]);
});

test("monitor CSV keeps the run filter, quotes inside labels and the final newline", async () => {
  const { service } = fixture([run("first"), run("second")]);
  const csv = await service.exportOpenRunsCsv({ ...keys, testRunId: "second" });
  const [header, record, end, extra] = csv.split("\n");
  assert.ok(header.startsWith("tenantKey,workspaceKey,participantSessionId,testRunId,"));
  assert.ok(record.startsWith('"study","group","session-second","second",'));
  assert.ok(record.includes('"example ""B"""'));
  assert.equal(end, "");
  assert.equal(extra, undefined);
});
