import assert from "node:assert/strict";
import test from "node:test";

import { attachmentGroupKeys } from "./attachment-group-scope.js";

const assignments = [
  { groupKey: "group-b", accessMode: "read_write" },
  { groupKey: "group-a", accessMode: "read_only" },
  { groupKey: "group-b", accessMode: "read_only" },
  { groupKey: "group-b", accessMode: "read_write" }
] as const;

test("attachment reads include distinct groups with either access mode", () => {
  assert.deepEqual(attachmentGroupKeys(assignments, false), ["group-a", "group-b"]);
});

test("attachment writes include only groups that have explicit write access", () => {
  assert.deepEqual(attachmentGroupKeys(assignments, true), ["group-b"]);
  assert.deepEqual(attachmentGroupKeys([assignments[1]], true), []);
});
