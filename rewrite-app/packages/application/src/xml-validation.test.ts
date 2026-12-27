import assert from "node:assert/strict";
import test from "node:test";
import { DOMParser } from "@xmldom/xmldom";
import { validateSysCheckDocument } from "./xml/system-check.js";
import { validateUnitDocument } from "./xml/unit.js";
import { validateBookletDocument } from "./xml/booklet/document.js";
import { validateTesttakersDocument } from "./xml/testtakers/document.js";
import type { XmlValidationInput, XmlValidationWithMetadata } from "./xml/validation-input.js";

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

function withMetadata(tag: string, schema: string, content: string): XmlValidationWithMetadata {
  const metadataId = "MAINT." + tag.toUpperCase();
  const header = "<Metadata><Id>" + metadataId + "</Id><Label>Owned Ω</Label></Metadata>";
  const input = documentInput("<" + tag + ">" + header + content + "</" + tag + ">", schema);
  const metadata = input.root.getElementsByTagName("Metadata").item(0);
  assert.ok(metadata);
  return { ...input, metadata, metadataId };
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

test("system checks validate the configuration before its questions", () => {
  const validate = (config: string) => {
    const input = withMetadata("SysCheck", "testcenter-syscheck-xml/18.0", config);
    validateSysCheckDocument(input);
    return input.diagnostics.map(item => item.code);
  };
  const config = '<Config skipnetwork="true"><Q id="owned" type="string" prompt="Owned"/></Config>';
  assert.deepEqual(validate(config), []);
  assert.deepEqual(validate(config.replace("true", "maybe").replace('type="string"', 'type="none" extra="x"')), [
    "testcenter_xml_syscheck_skip_network_invalid",
    "testcenter_xml_syscheck_attribute_invalid",
    "testcenter_xml_syscheck_question_type_invalid"
  ]);
});

test("unit definitions and variable diagnostics stay in document order without a server", () => {
  const validate = (content: string) => {
    const input = withMetadata("Unit", "unit-xml/17.6", content);
    validateUnitDocument(input);
    return input.diagnostics.map(item => item.code);
  };
  const definition = '<Definition player="maintenance-player@1.2.3">Owned</Definition>';
  assert.deepEqual(validate(definition), []);
  const invalidDefinition = '<Definition invalid="bad">Owned</Definition>';
  const variables = '<BaseVariables><Variable id="A" type="BAD"/><Variable id="A" type="string"/></BaseVariables>';
  assert.deepEqual(validate(invalidDefinition + variables), [
    "testcenter_xml_definition_invalid",
    "testcenter_xml_unit_attribute_invalid",
    "testcenter_xml_variable_type_invalid",
    "testcenter_xml_variable_id_duplicate"
  ]);
});

test("booklets check state expressions before references to units and their runtime keys", () => {
  const validate = (content: string) => {
    const input = withMetadata("Booklet", "testcenter-booklet-xml/18.0", content);
    validateBookletDocument(input);
    return input.diagnostics.map(item => item.code);
  };
  const unit = '<Unit id="MAINT.UNIT" label="Owned"/>';
  assert.deepEqual(validate("<Units>" + unit + "</Units>"), []);
  assert.deepEqual(validate("<Units>" + unit + unit + "</Units>"), ["testcenter_xml_unit_key_duplicate"]);
  const states = '<States><State id="s"><Option id="o"><If><Code from="unknown" variable="A"/>' +
    '<Is greaterThan="BAD"/></If></Option></State></States>';
  assert.deepEqual(validate(states + "<Units>" + unit + "</Units>"), [
    "testcenter_xml_booklet_attribute_invalid",
    "testcenter_xml_state_condition_number_invalid",
    "testcenter_xml_state_fallback_option_missing",
    "testcenter_xml_state_condition_unit_reference_invalid"
  ]);
});

test("condition attributes retain the enclosing option and state in the error message", () => {
  const states = '<States><State id="s"><Option id="o"><If><Code from="unknown" variable="A"/>' +
    '<Is greaterThan="BAD"/></If></Option></State></States>';
  const content = states + '<Units><Unit id="MAINT.UNIT" label="Owned"/></Units>';
  const input = withMetadata("Booklet", "testcenter-booklet-xml/18.0", content);
  validateBookletDocument(input);
  assert.deepEqual(input.diagnostics[0], {
    severity: "error",
    code: "testcenter_xml_booklet_attribute_invalid",
    message: "Original Testcenter booklet 'Booklet.xml' contains unsupported attribute 'variable' on Code " +
      "for Option 'o' in State 's'."
  });
});
