import assert from "node:assert/strict";
import test from "node:test";
import { normalizeRosterFilters, normalizeRunFilters } from "./operator-filters.js";

test("roster filters preserve absent, empty and repeated group selections", () => {
  assert.equal(normalizeRosterFilters({}).groupKeys, undefined);
  assert.deepEqual(normalizeRosterFilters({ groupKeys: ["", "  "] }).groupKeys, []);
  const groupKeys = [" b ", "", "ä", " b ", "B"];
  const query = { groupKeys, loginKey: " L ", groupKey: " ", bookletKey: "\tB" };
  assert.deepEqual(normalizeRosterFilters(query), {
    loginKey: "L", groupKey: undefined, groupKeys: ["b", "ä", "b", "B"], bookletKey: "B"
  });
  assert.deepEqual(groupKeys, [" b ", "", "ä", " b ", "B"]);
});

test("run filters preserve case and leave endpoint-specific options alone", () => {
  const request = {
    participantSessionId: " P2 ", testRunId: "   ", unitKey: "b-01",
    get status(): never { throw new Error("status belongs to the caller"); }
  };
  assert.deepEqual(normalizeRunFilters(request), {
    participantSessionId: "P2", testRunId: undefined, unitKey: "b-01"
  });
});
