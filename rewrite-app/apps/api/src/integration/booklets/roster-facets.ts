export const historicalRosterXml = ({
  schemaVersion,
  groupId,
  loginName,
  mode,
  customTextKey,
  bookletId
}: {
  schemaVersion: string;
  groupId: string;
  loginName: string;
  mode: string;
  customTextKey?: string;
  bookletId?: string;
}): string =>
  [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<Testtakers xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:noNamespaceSchemaLocation="https://raw.githubusercontent.com/iqb-berlin/testcenter/${schemaVersion}/definitions/vo_Testtakers.xsd">`,
    "  <Metadata />",
    ...(customTextKey
      ? [
          "  <CustomTexts>",
          `    <CustomText key="${customTextKey}">historical</CustomText>`,
          "  </CustomTexts>"
        ]
      : []),
    `  <Group id="${groupId}" label="Historical boundary">`,
    `    <Login mode="${mode}" name="${loginName}">`,
    ...(bookletId ? [`      <Booklet>${bookletId}</Booklet>`] : []),
    "    </Login>",
    "  </Group>",
    "</Testtakers>"
  ].join("\n");

type RosterFacet = {
  label: string;
  rosterText: string;
  diagnosticCode: string;
  forbiddenDiagnosticCode?: string;
};

type Sources = {
  validRosterXml: string;
  currentRosterXml: string;
};

export function makeInvalidRosterFacetCases({
  validRosterXml,
  currentRosterXml
}: Sources): RosterFacet[] {
  return [
    {
      label: "future Testtakers schema version",
      rosterText: validRosterXml.replace(
        /\/\d+\.\d+(?:\.\d+)?\/definitions\//,
        "/19.0.0/definitions/"
      ),
      diagnosticCode: "testcenter_xml_schema_version_unsupported"
    },
    {
      label: "missing Testtakers schema fallback",
      rosterText: validRosterXml
        .replace(/\s+xsi:noNamespaceSchemaLocation=(?:"[^"]*"|'[^']*')/, "")
        .replace("<Testtakers ", '<Testtakers ignored="true" '),
      diagnosticCode: "testcenter_xml_root_attribute_invalid"
    },
    {
      label: "legacy Testtakers schema file name",
      rosterText: validRosterXml
        .replace("vo_Testtakers.xsd", "_Testtakers.xsd")
        .replace("<Testtakers ", '<Testtakers ignored="true" '),
      diagnosticCode: "testcenter_xml_root_attribute_invalid",
      forbiddenDiagnosticCode: "testcenter_xml_schema_reference_invalid"
    },
    {
      label: "namespaced Testtakers metadata",
      rosterText: validRosterXml
        .replace(
          "<Metadata>",
          '<tc:Metadata xmlns:tc="urn:testcenter:unexpected">'
        )
        .replace("</Metadata>", "</tc:Metadata>"),
      diagnosticCode: "testcenter_xml_element_namespace_invalid"
    },
    {
      label: "namespaced Testtakers root",
      rosterText: validRosterXml
        .replace(
          "<Testtakers ",
          '<tc:Testtakers xmlns:tc="urn:testcenter:unexpected" '
        )
        .replace("</Testtakers>", "</tc:Testtakers>"),
      diagnosticCode: "testcenter_xml_root_namespace_invalid"
    },
    {
      label: "unsupported Testtakers root attribute",
      rosterText: validRosterXml.replace(
        "<Testtakers ",
        '<Testtakers ignored="true" '
      ),
      diagnosticCode: "testcenter_xml_root_attribute_invalid"
    },
    {
      label: "whitespace-padded login mode",
      rosterText: validRosterXml.replace(
        'mode="run-hot-return"',
        'mode=" run-hot-return "'
      ),
      diagnosticCode: "testcenter_xml_login_mode_invalid"
    },
    {
      label: "monitor-study before schema 14.7",
      rosterText: historicalRosterXml({
        schemaVersion: "14.6.0",
        groupId: "schema-14-6-study",
        loginName: "study-monitor-14-6",
        mode: "monitor-study"
      }),
      diagnosticCode: "testcenter_xml_login_mode_invalid"
    },
    {
      label: "run-simulation before schema 15.1",
      rosterText: historicalRosterXml({
        schemaVersion: "15.0.0",
        groupId: "schema-15-0-simulation",
        loginName: "simulation-15-0",
        mode: "run-simulation",
        bookletId: "BOOKLET.SAMPLE-1"
      }),
      diagnosticCode: "testcenter_xml_login_mode_invalid"
    },
    {
      label: "sys-check-login before schema 15.2",
      rosterText: historicalRosterXml({
        schemaVersion: "15.1.0",
        groupId: "schema-15-1-system-check",
        loginName: "system-check-15-1",
        mode: "sys-check-login"
      }),
      diagnosticCode: "testcenter_xml_login_mode_invalid"
    },
    {
      label: "non-XML-ID login name before schema 15.1",
      rosterText: historicalRosterXml({
        schemaVersion: "15.0.0",
        groupId: "schema-15-0-login-id",
        loginName: "1login",
        mode: "monitor-group"
      }),
      diagnosticCode: "testcenter_xml_login_name_invalid"
    },
    {
      label: "non-XML-ID custom-text key before schema 15.1",
      rosterText: historicalRosterXml({
        schemaVersion: "15.0.0",
        groupId: "schema-15-0-custom-text-id",
        loginName: "monitor-15-0",
        mode: "monitor-group",
        customTextKey: "1custom"
      }),
      diagnosticCode: "testcenter_xml_custom_text_key_invalid"
    },
    {
      label: "document-wide XML-ID collision before schema 15.1",
      rosterText: historicalRosterXml({
        schemaVersion: "15.0.0",
        groupId: "schema-15-0-id-collision",
        loginName: "shared-id",
        mode: "monitor-group",
        customTextKey: "shared-id"
      }),
      diagnosticCode: "testcenter_xml_testtakers_schema_id_duplicate"
    },
    {
      label: "monitor profiles before schema 15.3",
      rosterText: validRosterXml.replace(
        "/17.6.0/definitions/vo_Testtakers.xsd",
        "/15.2.0/definitions/vo_Testtakers.xsd"
      ),
      diagnosticCode: "testcenter_xml_monitor_profiles_version_invalid"
    },
    {
      label: "booklet state presets before schema 15.4",
      rosterText: validRosterXml.replace(
        "/17.6.0/definitions/vo_Testtakers.xsd",
        "/15.3.0/definitions/vo_Testtakers.xsd"
      ),
      diagnosticCode: "testcenter_xml_booklet_state_version_invalid"
    },
    {
      label: "extended monitor profile settings before schema 15.4",
      rosterText: validRosterXml.replace(
        "/17.6.0/definitions/vo_Testtakers.xsd",
        "/15.3.0/definitions/vo_Testtakers.xsd"
      ),
      diagnosticCode: "testcenter_xml_monitor_profile_version_invalid"
    },
    {
      label: "login view settings before schema 17.6",
      rosterText: validRosterXml
        .replace(
          "/17.6.0/definitions/vo_Testtakers.xsd",
          "/17.5.3/definitions/vo_Testtakers.xsd"
        )
        .replace(
          '<Login mode="monitor-group" name="test-group-monitor" pw="user123"/>',
          '<Login mode="monitor-group" name="test-group-monitor" pw="user123"><ViewSettings monitorBookletVisibility="visible" /></Login>'
        ),
      diagnosticCode: "testcenter_xml_login_view_settings_version_invalid"
    },
    {
      label: "asset assignments before schema 18.0",
      rosterText: validRosterXml.replace(
        '<Group id="sample_group"',
        '<Group id="sample_group"'
      ).replace(
        ">\n    <Login",
        '><AssetAssignments><Asset slot="logo">school.png</Asset></AssetAssignments>\n    <Login'
      ),
      diagnosticCode: "testcenter_xml_asset_assignments_version_invalid"
    },
    {
      label: "legacy ViewSettings attribute at schema 18.0",
      rosterText: currentRosterXml.replace(
        '<Profile id="small" />',
        '<Profile id="small" /><ViewSettings monitorBookletVisibility="collapsed" />'
      ),
      diagnosticCode: "testcenter_xml_testtakers_attribute_invalid"
    },
    {
      label: "duplicate Testtakers metadata container",
      rosterText: validRosterXml.replace(
        "</Metadata>",
        "</Metadata><Metadata><Description>duplicate</Description></Metadata>"
      ),
      diagnosticCode: "testcenter_xml_testtakers_child_cardinality_invalid"
    },
    {
      label: "Testtakers children outside schema order",
      rosterText: validRosterXml.replace(
        "</Profiles>",
        '</Profiles><CustomTexts><CustomText key="late">late</CustomText></CustomTexts>'
      ),
      diagnosticCode: "testcenter_xml_testtakers_sequence_invalid"
    },
    {
      label: "unsupported Testtakers direct child",
      rosterText: validRosterXml.replace(
        '<Group id="sample_group"',
        '<Unexpected /><Group id="sample_group"'
      ),
      diagnosticCode: "testcenter_xml_testtakers_child_invalid"
    },
    {
      label: "empty Testtakers custom text container",
      rosterText: validRosterXml.replace(
        '<CustomText key="somestr">string</CustomText>',
        ""
      ),
      diagnosticCode: "testcenter_xml_custom_texts_cardinality_invalid"
    },
    {
      label: "Testtakers group without login",
      rosterText: validRosterXml.replace(
        "</Testtakers>",
        '<Group id="empty" label="Empty"></Group></Testtakers>'
      ),
      diagnosticCode: "testcenter_xml_group_logins_missing"
    },
    {
      label: "login assignment after view settings",
      rosterText: validRosterXml.replace(
        '<Login mode="monitor-group" name="test-group-monitor" pw="user123"/>',
        '<Login mode="monitor-group" name="test-group-monitor" pw="user123"><ViewSettings /><Profile id="all" /></Login>'
      ),
      diagnosticCode: "testcenter_xml_login_sequence_invalid"
    },
    {
      label: "unqualified schema hint on Booklet assignment",
      rosterText: validRosterXml.replace(
        "<Booklet",
        '<Booklet noNamespaceSchemaLocation="ignored"'
      ),
      diagnosticCode: "testcenter_xml_testtakers_attribute_invalid"
    },
    {
      label: "Booklet assignment with a schema hint in the wrong namespace",
      rosterText: validRosterXml.replace(
        "<Booklet",
        '<Booklet xmlns:other="urn:other" other:noNamespaceSchemaLocation="ignored"'
      ),
      diagnosticCode: "testcenter_xml_testtakers_attribute_invalid"
    },
    {
      label: "unsupported Testtakers element attribute",
      rosterText: validRosterXml.replace(
        '<Group id="sample_group"',
        '<Group ignored="sample_group" id="sample_group"'
      ),
      diagnosticCode: "testcenter_xml_testtakers_attribute_invalid"
    },
    {
      label: "repeated Testtakers metadata description",
      rosterText: validRosterXml.replace(
        "</Description>",
        "</Description><Description>duplicate</Description>"
      ),
      diagnosticCode: "testcenter_xml_metadata_description_cardinality_invalid"
    },
    {
      label: "unsupported monitor profile child",
      rosterText: validRosterXml.replace(
        '<Filter label="Reduced Booklet"',
        '<Unexpected /><Filter label="Reduced Booklet"'
      ),
      diagnosticCode: "testcenter_xml_monitor_profile_child_invalid"
    },
    {
      label: "character data in element-only monitor profile",
      rosterText: validRosterXml.replace(
        '<Filter label="Reduced Booklet"',
        'unexpected<Filter label="Reduced Booklet"'
      ),
      diagnosticCode: "testcenter_xml_testtakers_element_content_invalid"
    },
    {
      label: "character data in element-only login view settings",
      rosterText: validRosterXml.replace(
        '<Login mode="monitor-group" name="test-group-monitor" pw="user123"/>',
        '<Login mode="monitor-group" name="test-group-monitor" pw="user123"><ViewSettings>unexpected</ViewSettings></Login>'
      ),
      diagnosticCode: "testcenter_xml_testtakers_element_content_invalid"
    },
    {
      label: "nested element in text-only booklet assignment",
      rosterText: validRosterXml.replace(
        ">BOOKLET.SAMPLE-1</Booklet>",
        "><Unexpected />BOOKLET.SAMPLE-1</Booklet>"
      ),
      diagnosticCode: "testcenter_xml_testtakers_simple_content_invalid"
    },
    {
      label: "missing monitor profile",
      rosterText: validRosterXml.replace(
        '<Profile id="small" />',
        '<Profile id="missing" />'
      ),
      diagnosticCode: "testcenter_xml_monitor_profile_reference_missing"
    },
    {
      label: "duplicate monitor profile id",
      rosterText: validRosterXml.replace('id="all"', 'id="small"'),
      diagnosticCode: "testcenter_xml_monitor_profile_id_duplicate"
    },
    {
      label: "invalid monitor profile setting",
      rosterText: validRosterXml.replace('view="small"', 'view="wide"'),
      diagnosticCode: "testcenter_xml_monitor_profile_setting_invalid"
    },
    {
      label: "invalid monitor filter field",
      rosterText: validRosterXml.replace(
        'field="bookletLabel"',
        'field="bookletUnknown"'
      ),
      diagnosticCode: "testcenter_xml_monitor_filter_field_invalid"
    },
    {
      label: "invalid monitor filter type",
      rosterText: validRosterXml.replace('type="equal"', 'type="contains"'),
      diagnosticCode: "testcenter_xml_monitor_filter_type_invalid"
    },
    {
      label: "invalid monitor filter negation",
      rosterText: validRosterXml.replace(
        'field="bookletLabel"',
        'field="bookletLabel" not="yes"'
      ),
      diagnosticCode: "testcenter_xml_monitor_filter_not_invalid"
    },
    {
      label: "mixed login assignment types",
      rosterText: validRosterXml.replace(
        '<Profile id="all" />',
        '<Booklet>BOOKLET.SAMPLE-1</Booklet><Profile id="all" />'
      ),
      diagnosticCode: "testcenter_xml_login_assignment_choice_invalid"
    },
    {
      label: "invalid booklet state preset",
      rosterText: validRosterXml.replace(
        'state="bonus:yes"',
        'state="Bonus:yes"'
      ),
      diagnosticCode: "testcenter_xml_booklet_state_preset_invalid"
    },
    {
      label: "invalid monitor booklet visibility",
      rosterText: validRosterXml.replace(
        '<Profile id="small" />',
        '<Profile id="small" /><ViewSettings monitorBookletVisibility="expanded" />'
      ),
      diagnosticCode: "testcenter_xml_login_booklet_visibility_invalid"
    },
    {
      label: "unsupported login view-settings child",
      rosterText: currentRosterXml.replace(
        '<Profile id="small" />',
        '<Profile id="small" /><ViewSettings><Unexpected /></ViewSettings>'
      ),
      diagnosticCode: "testcenter_xml_login_view_settings_child_invalid"
    },
    {
      label: "invalid login code-input type",
      rosterText: currentRosterXml.replace(
        '<Profile id="small" />',
        '<Profile id="small" /><ViewSettings><codeInput><type>keyboard</type><length>3</length></codeInput></ViewSettings>'
      ),
      diagnosticCode: "testcenter_xml_login_code_input_type_invalid"
    },
    {
      label: "whitespace-padded login code-input type",
      rosterText: currentRosterXml.replace(
        '<Profile id="small" />',
        '<Profile id="small" /><ViewSettings><codeInput><type> keypad-numbers </type><length>3</length></codeInput></ViewSettings>'
      ),
      diagnosticCode: "testcenter_xml_login_code_input_type_invalid"
    },
    {
      label: "whitespace-padded login booklet visibility",
      rosterText: currentRosterXml.replace(
        '<Profile id="small" />',
        '<Profile id="small" /><ViewSettings><monitorBookletVisibility> collapsed </monitorBookletVisibility></ViewSettings>'
      ),
      diagnosticCode: "testcenter_xml_login_booklet_visibility_invalid"
    },
    {
      label: "invalid login code-input length",
      rosterText: currentRosterXml.replace(
        '<Profile id="small" />',
        '<Profile id="small" /><ViewSettings><codeInput><type>keypad-numbers</type><length>2</length></codeInput></ViewSettings>'
      ),
      diagnosticCode: "testcenter_xml_login_code_input_length_invalid"
    },
    {
      label: "unsafe login code-input length",
      rosterText: currentRosterXml.replace(
        '<Profile id="small" />',
        '<Profile id="small" /><ViewSettings><codeInput><type>keypad-numbers</type><length>9007199254740992</length></codeInput></ViewSettings>'
      ),
      diagnosticCode: "testcenter_xml_login_code_input_length_invalid"
    },
    {
      label: "duplicate custom text key",
      rosterText: validRosterXml.replace(
        '<CustomText key="somestr">string</CustomText>',
        '<CustomText key="somestr">string</CustomText><CustomText key="somestr">duplicate</CustomText>'
      ),
      diagnosticCode: "testcenter_xml_custom_text_key_duplicate"
    },
    {
      label: "invalid group access boundary",
      rosterText: validRosterXml.replace(
        'validFrom="1/3/2020 10:00"',
        'validFrom="31/2/2020 10:00"'
      ),
      diagnosticCode: "testcenter_xml_group_access_boundary_invalid"
    },
    {
      label: "invalid XML Schema access-boundary separator",
      rosterText: validRosterXml.replace(
        'validFrom="1/3/2020 10:00"',
        'validFrom="1/3/2020€10:00"'
      ),
      diagnosticCode: "testcenter_xml_group_access_boundary_invalid"
    },
    {
      label: "inverted group access window",
      rosterText: validRosterXml.replace(
        'validFrom="1/3/2020 10:00"',
        'validFrom="2/3/2020 10:00" validTo="1/3/2020 10:00"'
      ),
      diagnosticCode: "testcenter_xml_group_access_window_invalid"
    },
    {
      label: "non-integer group relative lifetime",
      rosterText: validRosterXml.replace('validFor="45"', 'validFor="1.5"'),
      diagnosticCode: "testcenter_xml_group_valid_for_invalid"
    }
  ];
}
