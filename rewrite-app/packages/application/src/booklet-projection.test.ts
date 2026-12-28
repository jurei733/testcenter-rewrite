import assert from "node:assert/strict";
import test from "node:test";
import { compileBookletRuntimePolicy } from "@testcenter-rewrite-app/contracts";
import type { ContentRelease } from "@testcenter-rewrite-app/domain";
import { resolveRuntimeBooklet } from "./participant/booklet-projection.js";

function release(bookletEntries: ContentRelease["runtimeSnapshot"]["bookletEntries"]): ContentRelease {
  const stamp = "2026-03-01T10:00:00.000Z";
  return {
    contentReleaseId: "release", tenantId: "tenant", workspaceId: "space", importJobId: "import",
    releaseLabel: "Example", runtimeSnapshot: { bookletEntries }, status: "active", createdAt: stamp, activatedAt: stamp
  };
}

test("an empty snapshot projects the requested booklet with its default label and policy", () => {
  assert.deepEqual(resolveRuntimeBooklet(release([]), "A_3"), {
    bookletKey: "A_3", displayLabel: "Booklet A 3", policy: compileBookletRuntimePolicy({}), testlets: []
  });
});

test("a missing booklet falls back to the first entry without updating older snapshot policies", () => {
  const policy = compileBookletRuntimePolicy({});
  policy.display.unitTitle = false;
  Reflect.deleteProperty(policy.display, "toolbarUnitLabel");
  const source = release([
    { bookletKey: "first", displayLabel: "First", unitEntries: [], policy },
    { bookletKey: "second", displayLabel: "Next", unitEntries: [] }
  ]);
  const before = structuredClone(source);
  const fallback = resolveRuntimeBooklet(source, "missing");
  assert.equal(fallback.bookletKey, "first");
  assert.equal(fallback.policy.display.toolbarUnitLabel, "hidden");
  assert.equal(resolveRuntimeBooklet(source, "second").displayLabel, "Next");
  assert.deepEqual(source, before);
});
