import assert from "node:assert/strict";
import test from "node:test";
import { createParticipantConnections } from "./participant/participant-connections.js";

const unexpected = (): never => assert.fail("Unexpected session or run access");

test("expired connections are updated in order at the same wall clock time", async () => {
  const calls: unknown[] = [];
  const expired = [
    { testRunId: "one", participantSessionId: "a" },
    { testRunId: "two", participantSessionId: "b" }
  ];
  const wallTime = "2026-03-01T10:00:00.123Z";
  const timestamp = Date.parse(wallTime);
  const channel = createParticipantConnections({
    rawNow() { calls.push("clock"); return wallTime; },
    requireAccessibleParticipantSession: unexpected,
    repository: {
      getTestRunById: unexpected,
      async listExpiredParticipantPresence(time, limit) {
        calls.push({ time, limit });
        return expired;
      },
      async updateParticipantPresence(input) {
        calls.push(input);
        return { accepted: false, testLog: null, presence: null };
      }
    }
  });
  await channel.expireConnections();
  assert.deepEqual(calls, [
    "clock", { time: timestamp, limit: 500 },
    { ...expired[0], action: "expire", timestamp },
    { ...expired[1], action: "expire", timestamp }
  ]);
});

test("inaccessible connections fail before parsing a run ID or checking the clock", async () => {
  const denied = new Error("session unavailable");
  const channel = createParticipantConnections({
    rawNow: unexpected,
    async requireAccessibleParticipantSession(id) {
      assert.equal(id, "owner");
      throw denied;
    },
    repository: {
      getTestRunById: unexpected,
      listExpiredParticipantPresence: unexpected,
      updateParticipantPresence: unexpected
    }
  });
  await assert.rejects(channel.updateConnection({
    testRunId: "", participantSessionId: " owner ", action: "poll"
  }), denied);
});
