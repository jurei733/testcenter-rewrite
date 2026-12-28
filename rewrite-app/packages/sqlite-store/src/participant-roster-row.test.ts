import assert from "node:assert/strict";
import test from "node:test";
import { rosterEntryFromRow } from "../../store-shared/src/participant-roster.js";
import { readJsonText, readJsonValue } from "../../store-shared/src/json-columns.js";

test("roster rows deduplicate booklet keys in order and omit empty optional properties", () => {
  for (const read of [readJsonText, readJsonValue]) {
    const row = { booklet_keys_json: '["B","A",2,"B"," ","C "]', password_hash: "" };
    const roster = rosterEntryFromRow(row, read);
    assert.deepEqual(roster?.bookletKeys, ["B", "A", "C "]);
    assert.equal(roster?.passwordRequired, true);
    const single = rosterEntryFromRow({ booklet_keys_json: '["B","B"]' }, read);
    assert.ok(single);
    for (const key of ["bookletKeys", "bookletAssignments", "bookletStatePresets", "assetAssignments"]) {
      assert.equal(Object.hasOwn(single, key), false, key);
    }
    assert.throws(() => rosterEntryFromRow({ original_study_monitor_membership_json: "[" }, read), SyntaxError);
    assert.throws(() => rosterEntryFromRow({ original_asset_assignment_layers_json: "{}" }, read), {
      statusCode: 409,
      errorCode: "original_asset_layers_unknown",
      message: "The native asset assignment layers are unavailable.",
      details: null
    });
  }
});

test("only typed roster columns accept decoded values and only strings become custom texts or assignments", () => {
  const values = { name: "value", other: 2 };
  const row = { custom_texts_json: values, view_settings_json: values, asset_assignments_json: values };
  const text = rosterEntryFromRow(row, readJsonText);
  assert.deepEqual(text?.customTexts, {});
  assert.deepEqual(text?.viewSettings, {});
  assert.equal(text?.assetAssignments, undefined);
  const typed = rosterEntryFromRow(row, readJsonValue);
  assert.deepEqual(typed?.customTexts, { name: "value" });
  assert.equal(typed?.viewSettings, values);
  assert.deepEqual(typed?.assetAssignments, { name: "value" });
});
