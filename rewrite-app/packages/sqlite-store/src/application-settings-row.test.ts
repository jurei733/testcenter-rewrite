import assert from "node:assert/strict";
import test from "node:test";
import { applicationSettingsFromRow } from "../../store-shared/src/application-settings.js";
import { readJsonText, readJsonValue } from "../../store-shared/src/json-columns.js";

test("application settings retain format-specific assignments and text-only custom messages", () => {
  const logo = { mainLogo: "logo.svg" };
  const row = { asset_assignments_json: logo, custom_texts_json: { confirm: "OK" } };
  assert.deepEqual(applicationSettingsFromRow(row, readJsonText)?.assetAssignments, {});
  const decoded = applicationSettingsFromRow(row, readJsonValue);
  assert.equal(decoded?.assetAssignments, logo);
  assert.deepEqual(decoded?.customTexts, {});
  for (const read of [readJsonText, readJsonValue]) {
    const settings = applicationSettingsFromRow({
      theme_name: "Sekundar",
      asset_assignments_json: '{"icon":"file","unknown":42}',
      custom_texts_json: '{"button":"OK","unrelated":12}'
    }, read);
    assert.deepEqual(settings?.assetAssignments, { icon: "file", unknown: 42 });
    assert.deepEqual(settings?.customTexts, { button: "OK" });
    assert.equal(settings?.themeName, "Sekundar");
  }
});

test("missing and damaged settings keep the old defaults", () => {
  for (const read of [readJsonText, readJsonValue]) {
    assert.equal(applicationSettingsFromRow(undefined, read), null);
    assert.deepEqual(applicationSettingsFromRow({
      app_title: "Test", theme_name: "unknown", custom_texts_json: "[", asset_assignments_json: "[]"
    }, read), {
      appTitle: "Test", mainLogo: "app-icon.svg", themeName: "Primar", introHtml: "",
      legalNoticeHtml: "", privacyNotice: "", accessibilityNotice: "", customTexts: {},
      assetAssignments: {}, globalWarningText: null, globalWarningExpiresAt: null,
      updatedAt: null, updatedByAdminUserId: null
    });
  }
});
