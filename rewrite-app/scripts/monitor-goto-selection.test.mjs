import assert from "node:assert/strict";
import test from "node:test";
import "@angular/compiler";
import { loadWebModule } from "./test-web-module.mjs";

const { RuntimeViewFacade } = await loadWebModule(new URL("../apps/web/src/app/", import.meta.url), "runtime-view.facade");

const targets = prefix => ["first", "second"].map(blockKey => ({ blockKey, blockLabel: blockKey,
  targetUnitKey: `${prefix}-${blockKey}`, unitKeys: [`${prefix}-${blockKey}`, `${prefix}-${blockKey}-alias`] }));
const run = prefix => ({ testRunId: prefix, currentUnitKey: `${prefix}-second`, status: "running", blockNavigationTargets: targets(prefix) });
const deferred = () => { let resolve; const promise = new Promise(done => { resolve = done; }); return { promise, resolve }; };

function fixture({ automatic = true, accepted = ["a", "b"] } = {}) {
  const runs = [run("a"), run("b")], pending = deferred(), requests = [], actions = [];
  // Supply the view state without instantiating Angular services. All methods
  // (including private helpers) come from the production prototype.
  const view = Object.create(RuntimeViewFacade.prototype, Object.getOwnPropertyDescriptors({
    runtime: { monitorTargetUnitKey: "a-first", monitorTimeSeconds: "120", openRunUnitFilter: "a-second",
      openRunsView: JSON.stringify({ items: runs }) },
    activeMonitorProfile: { settings: { autoselectNextBlock: automatic ? "yes" : "no" } },
    selectedOpenMonitorRun: runs[0], monitorBlockNavigationTargets: targets("a"),
    monitorBatchRunIds: ["a", "b"], monitorBatchSelection: new Set(["a", "b"]),
    canIssueMonitorGoto: true, canIssueMonitorBatchGoto: true, isMonitorOnlySession: true,
    confirmation: { confirm: async () => true }, persistState() {}, monitorText: value => value,
    uiState: { renderVersion: { update() {} } }, viewState: { onActionAsync: action => { actions.push(action()); } },
    runtimeService: {
      issueMonitorRunCommand: async commandType => {
        requests.push({ commandType, targetUnitKey: view.runtime.monitorTargetUnitKey });
        await pending.promise;
        return { command: { testRun: runs[0] } };
      },
      issueMonitorRunCommands: async (testRunIds, commandType, options) => {
        requests.push({ commandType, testRunIds, ...options });
        await pending.promise;
        const commands = testRunIds.filter(id => accepted.includes(id)).map(id => ({ testRun: runs.find(run => run.testRunId === id) }));
        return { requestedCount: testRunIds.length, succeededCount: commands.length,
          failedCount: testRunIds.length - commands.length, commands,
          failures: testRunIds.filter(id => !accepted.includes(id)).map(testRunId => ({ testRunId })) };
      }
    }
  }));
  return { view, pending, requests, actions };
}

test("single Goto advances from the requested block while its receipt still reports the old last Unit", async () => {
  const f = fixture();
  await f.view.issueMonitorGoto();
  assert.equal(f.view.runtime.monitorTargetUnitKey, "a-first");
  assert.deepEqual(f.requests, [{ commandType: "goto", targetUnitKey: "a-first" }]);
  f.pending.resolve(); await Promise.all(f.actions);
  assert.equal(f.view.runtime.monitorTargetUnitKey, "a-second");
  assert.equal(f.view.runtime.openRunUnitFilter, "");
});

test("single Goto to the last block clears the suggestion even if the receipt reports the first Unit", async () => {
  const f = fixture();
  f.view.runtime.monitorTargetUnitKey = "a-second";
  f.view.selectedOpenMonitorRun.currentUnitKey = "a-first";
  await f.view.issueMonitorGoto(); f.pending.resolve(); await Promise.all(f.actions);
  assert.equal(f.view.runtime.monitorTargetUnitKey, "");
});

test("manual next-block mode retains the requested selection after a deferred single receipt", async () => {
  const f = fixture({ automatic: false });
  await f.view.issueMonitorGoto(); f.pending.resolve(); await Promise.all(f.actions);
  assert.equal(f.view.runtime.monitorTargetUnitKey, "a-first");
});

test("batch Goto maps a successful variant to its requested block instead of its stale current Unit", async () => {
  const f = fixture({ accepted: ["b"] });
  await f.view.issueMonitorBatchCommand("goto");
  assert.deepEqual(f.requests.map(request => [request.testRunIds, request.targetUnitKey]), [[["a"], "a-first"], [["b"], "b-first"]]);
  assert.equal(f.view.runtime.monitorTargetUnitKey, "a-first");
  f.pending.resolve(); await Promise.all(f.actions);
  assert.equal(f.view.runtime.monitorTargetUnitKey, "b-second");
  assert.deepEqual([...f.view.monitorBatchSelection], ["a"]);
});

test("a fully failed batch leaves its selection intact", async () => {
  const f = fixture({ accepted: [] });
  await f.view.issueMonitorBatchCommand("goto"); f.pending.resolve(); await Promise.all(f.actions);
  assert.equal(f.view.runtime.monitorTargetUnitKey, "a-first");
  assert.deepEqual([...f.view.monitorBatchSelection], ["a", "b"]);
});

test("manual next-block mode retains the common selection after variant batch receipts", async () => {
  const f = fixture({ automatic: false });
  await f.view.issueMonitorBatchCommand("goto"); f.pending.resolve(); await Promise.all(f.actions);
  assert.equal(f.view.runtime.monitorTargetUnitKey, "a-first");
  assert.deepEqual([...f.view.monitorBatchSelection], []);
});
