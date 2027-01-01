import assert from "node:assert/strict";
import test from "node:test";
import { serializeVeronaUnitResponse } from "@testcenter-rewrite-app/contracts";
import {
  legacyReportAnswer, nativeDataParts, nativeReportAnswer, nativeReportState, nativeResponseType
} from "./reporting/unit-response.js";

test("native downloads sort copies while the Player keeps stored order, type and part clocks", () => {
  const first = {id: "z", content: null, ts: 9, responseType: "first"};
  const last = {id: "a", content: "Ω", ts: 3, responseType: "last"};
  const unit = {parts: [first, last]};
  const result = nativeReportAnswer(unit, null, (a, b) => a.localeCompare(b));
  assert.deepEqual(result, {responses: [last, first], laststate: null});
  result.responses[0].content = "changed";
  assert.deepEqual(nativeDataParts(unit), [["z", null], ["a", "Ω"]]);
  assert.equal(nativeResponseType(unit), "last");
});

test("unknown history, absent state and initialized empty state remain distinguishable", () => {
  const empty = {state: {}, stateClocks: {}};
  assert.equal(nativeReportState(empty), undefined);
  assert.equal(nativeReportState({...empty, stateInitialized: false}), null);
  assert.equal(nativeReportState({...empty, stateInitialized: true}), "{}");
  assert.equal(nativeReportState({...empty, stateClocks: {PLAYER: 1}}), "{}");
});

test("legacy archive preserves absent, raw and structured answers with the run timestamp", () => {
  assert.deepEqual(legacyReportAnswer(undefined, 10), {responses: [], laststate: null});
  assert.deepEqual(legacyReportAnswer("plain", 10), {
    responses: [{id: "all", content: "plain", ts: 10, responseType: ""}], laststate: ""
  });
  const response = serializeVeronaUnitResponse({unitState: {dataParts: {a: "Ω"}, unitStateDataType: "type"}});
  assert.deepEqual(legacyReportAnswer(response, 10), {
    responses: [{id: "a", content: "Ω", responseType: "type", ts: 10}],
    laststate: '{"unitStateDataType":"type"}'
  });
});
