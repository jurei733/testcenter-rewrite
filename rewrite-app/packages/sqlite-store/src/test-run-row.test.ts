import assert from "node:assert/strict";
import test from "node:test";
import { testRunFromRow, booleanFlag, integerFlag } from "../../store-shared/src/test-run.js";
import { readJsonText, readJsonValue } from "../../store-shared/src/json-columns.js";

const textColumns = { readJson: readJsonText, readFlag: integerFlag };
const nativeColumns = { readJson: readJsonValue, readFlag: booleanFlag };

test("test runs retain distinct boolean and integer flags and JSON column formats", () => {
  const values = { locked: 1, monitor_navigation_unlocked: "true", shared_parameters_json: [{ name: "test" }] };
  const text = testRunFromRow(values, textColumns);
  const native = testRunFromRow(values, nativeColumns);
  assert.equal(text?.locked, true);
  assert.equal(native?.locked, false);
  assert.equal(text?.monitorNavigationUnlocked, false);
  assert.equal(native?.monitorNavigationUnlocked, true);
  assert.deepEqual(text?.sharedParameters, []);
  assert.equal(native?.sharedParameters, values.shared_parameters_json);
  const entry = { input: "anything" };
  assert.equal(testRunFromRow({ controller_entry_json: entry }, nativeColumns)?.controllerEntry, entry);
  assert.throws(() => testRunFromRow({ controller_entry_json: entry }, textColumns), SyntaxError);
});

test("test runs preserve timestamp maps and reject damaged responses while optional lists recover", () => {
  for (const columns of [textColumns, nativeColumns]) {
    const run = testRunFromRow({
      response_field_timestamps_json: '{"A":{"field":50}}',
      shared_parameter_timestamps_json: "{}",
      unlocked_testlet_keys_json: '["B",2,"B"]',
      locked_unit_keys_json: "[",
      testlet_timers_json: "[]"
    }, columns);
    assert.ok(run);
    assert.deepEqual(run.unitResponseFieldTimestamps, { A: { field: 50 } });
    assert.equal(Object.hasOwn(run, "sharedParameterTimestamps"), false);
    assert.deepEqual(run.unlockedTestletKeys, ["B", "B"]);
    assert.deepEqual(run.lockedUnitKeys, []);
    assert.deepEqual(run.testletTimers, {});
    assert.throws(() => testRunFromRow({ unit_responses_json: "{" }, columns), SyntaxError);
    assert.throws(() => testRunFromRow({ response_field_timestamps_json: "null" }, columns), TypeError);
  }
});
