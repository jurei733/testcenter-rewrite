import assert from "node:assert/strict";
import { test } from "node:test";
import { loadWebModule } from "./test-web-module.mjs";

const monitor = await loadWebModule(new URL("../apps/web/src/app/", import.meta.url), "study-monitor-responses");

test("review and runtime links preserve an explicit run identifier and refuse incomplete targets", () => {
  assert.deepEqual(monitor.reviewResponseActions({ participantSessionId: "session" }), []);
  assert.deepEqual(monitor.openRuntimeActions({ testRunId: "run", participantSessionId: " " }), []);
  const actions = monitor.reviewResponseActions({ testRunId: " run ", participantSessionId: " session " });
  assert.deepEqual(actions.map(action => action.payload.participantCommand), ["reviewResponse", "openRuntime"]);
  assert.equal(actions[1].payload.subjectId, "run");
  assert.equal(actions[1].payload.participantSessionId, "session");
});

test("the review queue prioritizes unreviewed answers, breaks ties by activity and retains its limit", () => {
  const row = { answered: true, unitKey: "A", bookletKey: "B", testRunId: "run", participantSessionId: "session" };
  const rows = [
    { ...row, loginKey: "hidden", answered: false, reviewCount: 0 },
    { ...row, loginKey: "older", reviewCount: 0, latestActivityAt: "2026-03-01" },
    { ...row, loginKey: "newer", reviewCount: 0, latestActivityAt: "2026-03-02" },
    ...Array.from({ length: 12 }, (_, i) => ({ ...row, loginKey: String(i), reviewCount: 1 }))
  ];
  const cards = monitor.studyMonitorReviewQueueItems(JSON.stringify({ studyMonitorParticipantMatrix: { rows } }), x => x);
  assert.equal(cards.length, 12);
  assert.deepEqual(cards.slice(0, 2).map(item => item.headline), ["newer", "older"]);
  assert.deepEqual(monitor.studyMonitorRunItems("{}", x => x), []);
});
