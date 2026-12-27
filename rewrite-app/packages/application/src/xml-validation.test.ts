import assert from "node:assert/strict";
import test from "node:test";
import { DOMParser } from "@xmldom/xmldom";
import { validateTesttakersDocument } from "./xml/testtakers/document.js";
import type { XmlValidationInput } from "./xml/validation-input.js";

function documentInput(source: string, schema: string): XmlValidationInput {
  const root = new DOMParser().parseFromString(source, "application/xml").documentElement;
  assert.ok(root);
  return {
    root,
    schemaLocation: "https://w3id.org/iqb/spec/" + schema,
    sourceFileName: root.nodeName + ".xml",
    diagnostics: []
  };
}

const roster = `<Testtakers>
  <Metadata/>
  <Profiles><GroupMonitor>
    <Profile id="all" view="small" hiddenControls="pause">
      <Filter label="test" type="equal" field="code" value="g1"/>
    </Profile>
  </GroupMonitor></Profiles>
  <Group id="G" label="Group">
    <Login mode="monitor-group" name="monitor"><Profile id="all"/></Login>
  </Group>
</Testtakers>`;

test("roster validation admits code filters in 18.2 and hidden controls in 18.3", () => {
  for (const [version, expected] of [
    ["18.0", ["testcenter_xml_testtakers_attribute_invalid", "testcenter_xml_monitor_filter_field_invalid"]],
    ["18.2", ["testcenter_xml_testtakers_attribute_invalid"]],
    ["18.3", []]
  ] as const) {
    const input = documentInput(roster, "testcenter-testtaker-xml/" + version);
    validateTesttakersDocument(input, () => assert.fail("No access dates authored"));
    assert.deepEqual(input.diagnostics.map(item => item.code), expected, version);
  }
});

test("profile, group and login reference errors are reported in that order", () => {
  const invalid = roster
    .replace('view="small"', 'view="wide"')
    .replace('id="G"', 'id="G" validFrom="wrong"')
    .replace('<Profile id="all"/>', '<Profile id="absent"/>');
  const input = documentInput(invalid, "testcenter-testtaker-xml/18.3");
  const dates: Array<string | null> = [];
  validateTesttakersDocument(input, value => {
    dates.push(value);
    return null;
  });
  assert.deepEqual(dates, ["wrong"]);
  assert.deepEqual(input.diagnostics.map(item => item.code), [
    "testcenter_xml_monitor_profile_setting_invalid",
    "testcenter_xml_group_access_boundary_invalid",
    "testcenter_xml_monitor_profile_reference_missing"
  ]);
});
