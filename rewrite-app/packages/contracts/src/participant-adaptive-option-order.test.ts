import assert from "node:assert/strict";
import test from "node:test";
import type { ContentReleaseBookletEntry, SourcePackageBookletStateEntry, TestRun } from "@testcenter-rewrite-app/domain";
import { evaluateAdaptiveStates } from "./participant-debug-runtime.js";

type Option = SourcePackageBookletStateEntry["options"][number];

const option = (optionKey: string, threshold?: string): Option => ({
  optionKey,
  displayLabel: optionKey,
  conditions: threshold === undefined ? [] : [{
    source: { type: "Value", unitKey: "decision", variableKey: "answer", defaultValue: "" },
    expression: { type: "greaterThan", value: threshold }
  }]
});

const timestamp = "2026-11-28T00:00:00.000Z";
const selection = (options: Option[], answer?: string): string => {
  const booklet: ContentReleaseBookletEntry = {
    bookletKey: "adaptive",
    displayLabel: "Adaptive",
    unitEntries: [{ unitKey: "decision", displayLabel: "Decision" }],
    stateEntries: [{ stateKey: "level", displayLabel: "Level", options }]
  };
  const unitResponses: Record<string, string> = answer === undefined ? {} : {
    decision: JSON.stringify({
      kind: "verona_unit_state",
      version: 1,
      unitState: {
        unitStateDataType: "iqb-standard@1.0",
        dataParts: {
          responses: JSON.stringify([{ id: "answer", status: "VALUE_CHANGED", value: answer }])
        }
      }
    })
  };
  const run: TestRun = {
    testRunId: "run",
    participantSessionId: "session",
    tenantId: "tenant",
    workspaceId: "workspace",
    contentReleaseId: "release",
    bookletKey: booklet.bookletKey,
    status: "running",
    currentUnitKey: "decision",
    unitResponses,
    createdAt: timestamp,
    updatedAt: timestamp,
    completedAt: null
  };
  return evaluateAdaptiveStates(booklet, run)[0].optionKey;
};

test("adaptive first match uses Original option key order before the fallback", () => {
  const options = [option("20", "2"), option("10", "4"), option("fallback")];
  assert.equal(selection(options), "fallback");
  assert.equal(selection(options, "3"), "20");
  assert.equal(selection(options, "5"), "10");
  assert.deepEqual(options.map(item => item.optionKey), ["20", "10", "fallback"]);
});

test("non-index adaptive option IDs retain XML order", () => {
  const options = [option("01", "4"), option("4294967295", "4"), option("a", "4"), option("fallback")];
  assert.equal(selection(options, "5"), "01");
  assert.equal(selection(options.slice(1), "5"), "4294967295");
});
