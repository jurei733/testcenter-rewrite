type SchemaFacet = {
  fileName: string;
  sourceDocument: string;
  diagnosticCode: string;
  forbiddenDiagnosticCode?: string;
};

type Sources = {
  validBookletXml: string;
  validW3idBookletXml: string;
  validUnitXml: string;
  validSystemCheckXml: string;
  schemaLessBookletXml: string;
  validAdaptiveBookletXml: string;
  validLegacyBookletXml: string;
  invalidAdaptiveStatusAggregateXml: string;
  maximumUnicodeVariableId: string;
};

export function makeSchemaFacetCases({
  validBookletXml,
  validW3idBookletXml,
  validUnitXml,
  validSystemCheckXml,
  schemaLessBookletXml,
  validAdaptiveBookletXml,
  validLegacyBookletXml,
  invalidAdaptiveStatusAggregateXml,
  maximumUnicodeVariableId
}: Sources): SchemaFacet[] {
  return [
    {
      fileName: "booklet-future-schema.xml",
      sourceDocument: validBookletXml.replace(
        /\/\d+\.\d+(?:\.\d+)?\/definitions\//,
        "/19.0.0/definitions/"
      ),
      diagnosticCode: "testcenter_xml_schema_version_unsupported"
    },
    {
      fileName: "booklet-future-w3id-schema.xml",
      sourceDocument: validW3idBookletXml.replace(
        "/testcenter-booklet-xml/18.0",
        "/testcenter-booklet-xml/18.2"
      ),
      diagnosticCode: "testcenter_xml_schema_version_unsupported"
    },
    {
      fileName: "booklet-wrong-w3id-schema.xml",
      sourceDocument: validW3idBookletXml.replace(
        "/testcenter-booklet-xml/",
        "/testcenter-unit-xml/"
      ),
      diagnosticCode: "testcenter_xml_schema_reference_invalid"
    },
    {
      fileName: "unit-future-minor-schema.xml",
      sourceDocument: validUnitXml.replace(
        /\/\d+\.\d+(?:\.\d+)?\/definitions\//,
        "/18.1.0/definitions/"
      ),
      diagnosticCode: "testcenter_xml_schema_version_unsupported"
    },
    {
      fileName: "syscheck-future-schema.xml",
      sourceDocument: validSystemCheckXml.replace(
        /\/\d+\.\d+(?:\.\d+)?\/definitions\//,
        "/99.0.0/definitions/"
      ),
      diagnosticCode: "testcenter_xml_schema_version_unsupported"
    },
    {
      fileName: "booklet-missing-schema-fallback.xml",
      sourceDocument: schemaLessBookletXml.replace(
        "<Booklet ",
        '<Booklet ignored="true" '
      ),
      diagnosticCode: "testcenter_xml_root_attribute_invalid"
    },
    {
      fileName: "unit-missing-schema-fallback.xml",
      sourceDocument: validUnitXml
        .replace(/\s+xsi:noNamespaceSchemaLocation=(?:"[^"]*"|'[^']*')/, "")
        .replace("<Unit ", '<Unit ignored="true" '),
      diagnosticCode: "testcenter_xml_root_attribute_invalid"
    },
    {
      fileName: "syscheck-missing-schema-fallback.xml",
      sourceDocument: validSystemCheckXml
        .replace(/\s+xsi:noNamespaceSchemaLocation=(?:"[^"]*"|'[^']*')/, "")
        .replace("<SysCheck ", '<SysCheck ignored="true" '),
      diagnosticCode: "testcenter_xml_root_attribute_invalid"
    },
    {
      fileName: "booklet-legacy-schema-file-name.xml",
      sourceDocument: validBookletXml
        .replace("vo_Booklet.xsd", "Booklet.xsd")
        .replace("<Booklet ", '<Booklet ignored="true" '),
      diagnosticCode: "testcenter_xml_root_attribute_invalid",
      forbiddenDiagnosticCode: "testcenter_xml_schema_reference_invalid"
    },
    {
      fileName: "unit-legacy-schema-file-name.xml",
      sourceDocument: validUnitXml
        .replace("vo_Unit.xsd", "v_Unit.xsd")
        .replace("<Unit ", '<Unit ignored="true" '),
      diagnosticCode: "testcenter_xml_root_attribute_invalid",
      forbiddenDiagnosticCode: "testcenter_xml_schema_reference_invalid"
    },
    {
      fileName: "syscheck-legacy-schema-file-name.xml",
      sourceDocument: validSystemCheckXml
        .replace("vo_SysCheck.xsd", "o_SysCheck.xsd")
        .replace("<SysCheck ", '<SysCheck ignored="true" '),
      diagnosticCode: "testcenter_xml_root_attribute_invalid",
      forbiddenDiagnosticCode: "testcenter_xml_schema_reference_invalid"
    },
    {
      fileName: "booklet-schema-file-name-case.xml",
      sourceDocument: validBookletXml.replace(
        "vo_Booklet.xsd",
        "vo_booklet.xsd"
      ),
      diagnosticCode: "testcenter_xml_schema_reference_invalid"
    },
    {
      fileName: "booklet-namespaced-metadata.xml",
      sourceDocument: validBookletXml
        .replace(
          "<Metadata>",
          '<tc:Metadata xmlns:tc="urn:testcenter:unexpected">'
        )
        .replace("</Metadata>", "</tc:Metadata>"),
      diagnosticCode: "testcenter_xml_element_namespace_invalid"
    },
    {
      fileName: "unit-namespaced-metadata.xml",
      sourceDocument: validUnitXml
        .replace(
          "<Metadata>",
          '<tc:Metadata xmlns:tc="urn:testcenter:unexpected">'
        )
        .replace("</Metadata>", "</tc:Metadata>"),
      diagnosticCode: "testcenter_xml_element_namespace_invalid"
    },
    {
      fileName: "syscheck-namespaced-metadata.xml",
      sourceDocument: validSystemCheckXml
        .replace(
          "<Metadata>",
          '<tc:Metadata xmlns:tc="urn:testcenter:unexpected">'
        )
        .replace("</Metadata>", "</tc:Metadata>"),
      diagnosticCode: "testcenter_xml_element_namespace_invalid"
    },
    {
      fileName: "unit-untyped-value-payload-namespace.xml",
      sourceDocument: validUnitXml
        .replace("<Unit ", '<Unit ignored="true" ')
        .replace(
          '<Variable id="var1" type="string" />',
          '<Variable id="var1" type="string"><Values><Value><label><payload:text xmlns:payload="urn:testcenter:payload">Label</payload:text></label><value>value</value></Value></Values></Variable>'
        ),
      diagnosticCode: "testcenter_xml_root_attribute_invalid",
      forbiddenDiagnosticCode: "testcenter_xml_element_namespace_invalid"
    },
    {
      fileName: "booklet-namespaced-root.xml",
      sourceDocument: validBookletXml
        .replace(
          "<Booklet ",
          '<tc:Booklet xmlns:tc="urn:testcenter:unexpected" '
        )
        .replace("</Booklet>", "</tc:Booklet>"),
      diagnosticCode: "testcenter_xml_root_namespace_invalid"
    },
    {
      fileName: "unit-namespaced-root.xml",
      sourceDocument: validUnitXml
        .replace("<Unit ", '<tc:Unit xmlns:tc="urn:testcenter:unexpected" ')
        .replace("</Unit>", "</tc:Unit>"),
      diagnosticCode: "testcenter_xml_root_namespace_invalid"
    },
    {
      fileName: "syscheck-namespaced-root.xml",
      sourceDocument: validSystemCheckXml
        .replace(
          "<SysCheck ",
          '<tc:SysCheck xmlns:tc="urn:testcenter:unexpected" '
        )
        .replace("</SysCheck>", "</tc:SysCheck>"),
      diagnosticCode: "testcenter_xml_root_namespace_invalid"
    },
    {
      fileName: "booklet-unsupported-root-attribute.xml",
      sourceDocument: validBookletXml.replace(
        "<Booklet ",
        '<Booklet ignored="true" '
      ),
      diagnosticCode: "testcenter_xml_root_attribute_invalid"
    },
    {
      fileName: "unit-unsupported-root-attribute.xml",
      sourceDocument: validUnitXml.replace(
        "<Unit ",
        '<Unit ignored="true" '
      ),
      diagnosticCode: "testcenter_xml_root_attribute_invalid"
    },
    {
      fileName: "syscheck-unsupported-root-attribute.xml",
      sourceDocument: validSystemCheckXml.replace(
        "<SysCheck ",
        '<SysCheck ignored="true" '
      ),
      diagnosticCode: "testcenter_xml_root_attribute_invalid"
    },
    {
      fileName: "booklet-root-character-data.xml",
      sourceDocument: validBookletXml.replace(
        "  <Metadata>",
        "  unexpected<Metadata>"
      ),
      diagnosticCode: "testcenter_xml_booklet_element_content_invalid"
    },
    {
      fileName: "booklet-condition-character-data.xml",
      sourceDocument: validAdaptiveBookletXml.replace(
        "        <If>",
        "        <If>unexpected"
      ),
      diagnosticCode: "testcenter_xml_booklet_element_content_invalid"
    },
    {
      fileName: "unit-root-character-data.xml",
      sourceDocument: validUnitXml.replace(
        "  <Metadata>",
        "  unexpected<Metadata>"
      ),
      diagnosticCode: "testcenter_xml_unit_element_content_invalid"
    },
    {
      fileName: "unit-variable-character-data.xml",
      sourceDocument: validUnitXml.replace(
        '<Variable id="var1" type="string" />',
        '<Variable id="var1" type="string">unexpected</Variable>'
      ),
      diagnosticCode: "testcenter_xml_unit_element_content_invalid"
    },
    {
      fileName: "syscheck-root-character-data.xml",
      sourceDocument: validSystemCheckXml.replace(
        "  <Metadata>",
        "  unexpected<Metadata>"
      ),
      diagnosticCode: "testcenter_xml_syscheck_element_content_invalid"
    },
    {
      fileName: "syscheck-config-character-data.xml",
      sourceDocument: validSystemCheckXml.replace(
        'skipnetwork="false">',
        'skipnetwork="false">unexpected'
      ),
      diagnosticCode: "testcenter_xml_syscheck_element_content_invalid"
    },
    {
      fileName: "booklet-invalid-metadata-id.xml",
      sourceDocument: validBookletXml.replace(
        "<Id>BOOKLET.SAMPLE-1</Id>",
        "<Id>1BOOKLET.SAMPLE-1</Id>"
      ),
      diagnosticCode: "testcenter_xml_metadata_id_invalid"
    },
    {
      fileName: "booklet-metadata-config-schema-id.xml",
      sourceDocument: validBookletXml.replace(
        'key="pagingMode"',
        'key="BOOKLET.SAMPLE-1"'
      ),
      diagnosticCode: "testcenter_xml_booklet_schema_id_duplicate"
    },
    {
      fileName: "booklet-unsupported-direct-child.xml",
      sourceDocument: validBookletXml.replace(
        "  <Units>",
        "  <Unexpected />\n\n  <Units>"
      ),
      diagnosticCode: "testcenter_xml_booklet_child_invalid"
    },
    {
      fileName: "booklet-duplicate-metadata-label.xml",
      sourceDocument: validBookletXml.replace(
        "</Label>",
        "</Label><Label>Duplicate</Label>"
      ),
      diagnosticCode: "testcenter_xml_booklet_metadata_cardinality_invalid"
    },
    {
      fileName: "booklet-invalid-config-key.xml",
      sourceDocument: validBookletXml.replace(
        'key="pagingMode"',
        'key="1 invalid"'
      ),
      diagnosticCode: "testcenter_xml_booklet_config_key_invalid"
    },
    {
      fileName: "booklet-duplicate-config-schema-id.xml",
      sourceDocument: validBookletXml.replace(
        'key="pagingMode"',
        'key="logPolicy"'
      ),
      diagnosticCode: "testcenter_xml_booklet_schema_id_duplicate"
    },
    {
      fileName: "booklet-cross-section-schema-id.xml",
      sourceDocument: validBookletXml.replace(
        "  <BookletConfig>",
        '  <CustomTexts><CustomText key="logPolicy">Collision</CustomText></CustomTexts>\n\n  <BookletConfig>'
      ),
      diagnosticCode: "testcenter_xml_booklet_schema_id_duplicate"
    },
    {
      fileName: "booklet-nested-config-content.xml",
      sourceDocument: validBookletXml.replace(
        '<Config key="pagingMode">',
        '<Config key="pagingMode"><Unexpected />'
      ),
      diagnosticCode: "testcenter_xml_booklet_simple_content_invalid"
    },
    {
      fileName: "booklet-unknown-config-attribute.xml",
      sourceDocument: validBookletXml.replace(
        'key="pagingMode"',
        'key="pagingMode" ignored="true"'
      ),
      diagnosticCode: "testcenter_xml_booklet_attribute_invalid"
    },
    {
      fileName: "unit-invalid-metadata-id.xml",
      sourceDocument: validUnitXml.replace(
        "<Id>UNIT.SAMPLE-2</Id>",
        "<Id>UNIT:SAMPLE-2</Id>"
      ),
      diagnosticCode: "testcenter_xml_metadata_id_invalid"
    },
    {
      fileName: "unit-14-3-metadata-variable-schema-id.xml",
      sourceDocument: validUnitXml
        .replace("/17.6.0/definitions/", "/14.3.0/definitions/")
        .replace(
          '<Variable id="var1"',
          '<Variable id="UNIT.SAMPLE-2"'
        ),
      diagnosticCode: "testcenter_xml_unit_schema_id_duplicate"
    },
    {
      fileName: "unit-duplicate-metadata-label.xml",
      sourceDocument: validUnitXml.replace(
        "</Label>",
        "</Label><Label>Duplicate</Label>"
      ),
      diagnosticCode: "testcenter_xml_unit_metadata_cardinality_invalid"
    },
    {
      fileName: "unit-invalid-deprecated-last-change.xml",
      sourceDocument: validUnitXml.replace(
        "</Description>",
        "</Description><Lastchange>2024-13-99T25:61:00</Lastchange>"
      ),
      diagnosticCode: "testcenter_xml_unit_last_change_invalid"
    },
    {
      fileName: "unit-unknown-definition-attribute.xml",
      sourceDocument: validUnitXml.replace(
        'player="verona-player-simple@6.0"',
        'player="verona-player-simple@6.0" ignored="true"'
      ),
      diagnosticCode: "testcenter_xml_unit_attribute_invalid"
    },
    {
      fileName: "unit-nested-coding-reference.xml",
      sourceDocument: validUnitXml.replace(
        ">coding-scheme.vocs.json</CodingSchemeRef>",
        "><Unexpected />coding-scheme.vocs.json</CodingSchemeRef>"
      ),
      diagnosticCode: "testcenter_xml_unit_simple_content_invalid"
    },
    {
      fileName: "unit-unknown-variable-attribute.xml",
      sourceDocument: validUnitXml.replace(
        'id="var1" type="string"',
        'id="var1" type="string" ignored="true"'
      ),
      diagnosticCode: "testcenter_xml_unit_attribute_invalid"
    },
    {
      fileName: "unit-whitespace-padded-variable-type.xml",
      sourceDocument: validUnitXml.replace(
        'id="var1" type="string"',
        'id="var1" type=" string "'
      ),
      diagnosticCode: "testcenter_xml_variable_type_invalid"
    },
    {
      fileName: "unit-whitespace-padded-dependency-target.xml",
      sourceDocument: validUnitXml.replace(
        "  <BaseVariables>",
        '  <Dependencies><File for=" player ">resource.bin</File></Dependencies>\n\n  <BaseVariables>'
      ),
      diagnosticCode: "testcenter_xml_dependency_target_invalid"
    },
    {
      fileName: "unit-14-metadata-transcript.xml",
      sourceDocument: validUnitXml
        .replace("/17.6.0/definitions/", "/14.3.0/definitions/")
        .replace("</Description>", "</Description><Transcript>legacy</Transcript>"),
      diagnosticCode: "testcenter_xml_unit_metadata_child_version_invalid"
    },
    {
      fileName: "syscheck-invalid-metadata-id.xml",
      sourceDocument: validSystemCheckXml.replace(
        "<Id>SYSCHECK.SAMPLE</Id>",
        "<Id>SYSCHECK SAMPLE</Id>"
      ),
      diagnosticCode: "testcenter_xml_metadata_id_invalid"
    },
    {
      fileName: "syscheck-metadata-custom-text-schema-id.xml",
      sourceDocument: validSystemCheckXml.replace(
        '    <Q id="1"',
        '    <CustomText key="SYSCHECK.SAMPLE">Collision</CustomText>\n    <Q id="1"'
      ),
      diagnosticCode: "testcenter_xml_syscheck_schema_id_duplicate"
    },
    {
      fileName: "booklet-invalid-state-id.xml",
      sourceDocument: validAdaptiveBookletXml.replace(
        '<State id="level"',
        '<State id="Level"'
      ),
      diagnosticCode: "testcenter_xml_state_id_invalid"
    },
    {
      fileName: "booklet-14-time-max-leave.xml",
      sourceDocument: validLegacyBookletXml.replace(
        'minutes="1"',
        'minutes="1" leave="confirm"'
      ),
      diagnosticCode: "testcenter_xml_booklet_attribute_invalid"
    },
    {
      fileName: "booklet-13-2-custom-texts.xml",
      sourceDocument: validLegacyBookletXml
        .replace("/14.3.0/definitions/", "/13.2.2/definitions/")
        .replace(
          "  <BookletConfig>",
          '  <CustomTexts><CustomText key="legacyText">Too early</CustomText></CustomTexts>\n\n  <BookletConfig>'
        ),
      diagnosticCode: "testcenter_xml_booklet_child_invalid"
    },
    {
      fileName: "booklet-15-1-5-time-max-leave.xml",
      sourceDocument: validLegacyBookletXml
        .replace("/14.3.0/definitions/", "/15.1.5/definitions/")
        .replace('minutes="1"', 'minutes="1" leave="confirm"'),
      diagnosticCode: "testcenter_xml_booklet_attribute_invalid"
    },
    {
      fileName: "booklet-15-invalid-time-max-leave.xml",
      sourceDocument: validLegacyBookletXml
        .replace("/14.3.0/definitions/", "/15.1.8/definitions/")
        .replace('minutes="1"', 'minutes="1" leave="allowed"'),
      diagnosticCode: "testcenter_xml_time_max_leave_invalid",
      forbiddenDiagnosticCode: "testcenter_xml_booklet_attribute_invalid"
    },
    {
      fileName: "booklet-missing-state-id.xml",
      sourceDocument: validAdaptiveBookletXml.replace(
        '<State id="level"',
        "<State"
      ),
      diagnosticCode: "testcenter_xml_state_id_missing"
    },
    {
      fileName: "booklet-duplicate-state-id.xml",
      sourceDocument: validAdaptiveBookletXml.replace(
        '<State id="bonus"',
        '<State id="level"'
      ),
      diagnosticCode: "testcenter_xml_state_id_duplicate"
    },
    {
      fileName: "booklet-duplicate-states-container.xml",
      sourceDocument: validAdaptiveBookletXml.replace(
        "  <States>",
        "  <States />\n  <States>"
      ),
      diagnosticCode: "testcenter_xml_states_cardinality_invalid"
    },
    {
      fileName: "booklet-missing-state-options.xml",
      sourceDocument: validAdaptiveBookletXml.replace(
        /<State id="bonus"[\s\S]*?<\/State>/,
        '<State id="bonus" label="Bonusmaterial" />'
      ),
      diagnosticCode: "testcenter_xml_state_options_missing"
    },
    {
      fileName: "booklet-missing-state-fallback-option.xml",
      sourceDocument: validAdaptiveBookletXml.replace(
        '<Option id="beginner" label="leicht "/>',
        '<Option id="beginner" label="leicht"><If><Value of="var3" from="decision-unit"/><Is equal="fallback"/></If></Option>'
      ),
      diagnosticCode: "testcenter_xml_state_fallback_option_missing"
    },
    {
      fileName: "booklet-unknown-states-attribute.xml",
      sourceDocument: validAdaptiveBookletXml.replace(
        "  <States>",
        '  <States ignored="true">'
      ),
      diagnosticCode: "testcenter_xml_booklet_attribute_invalid"
    },
    {
      fileName: "booklet-unknown-state-child.xml",
      sourceDocument: validAdaptiveBookletXml.replace(
        '    <State id="bonus"',
        '    <Unexpected />\n    <State id="bonus"'
      ),
      diagnosticCode: "testcenter_xml_state_structure_invalid"
    },
    {
      fileName: "booklet-obsolete-default-option.xml",
      sourceDocument: validAdaptiveBookletXml.replace(
        '<Option id="beginner" label="leicht "/>',
        '<DefaultOption id="beginner" label="leicht "/>'
      ),
      diagnosticCode: "testcenter_xml_state_structure_invalid"
    },
    {
      fileName: "booklet-unknown-state-attribute.xml",
      sourceDocument: validAdaptiveBookletXml.replace(
        '<State id="level"',
        '<State id="level" ignored="true"'
      ),
      diagnosticCode: "testcenter_xml_booklet_attribute_invalid"
    },
    {
      fileName: "booklet-unknown-state-option-attribute.xml",
      sourceDocument: validAdaptiveBookletXml.replace(
        '<Option id="professional"',
        '<Option id="professional" ignored="true"'
      ),
      diagnosticCode: "testcenter_xml_booklet_attribute_invalid"
    },
    {
      fileName: "booklet-unknown-condition-attribute.xml",
      sourceDocument: validAdaptiveBookletXml.replace(
        "        <If>",
        '        <If ignored="true">'
      ),
      diagnosticCode: "testcenter_xml_booklet_attribute_invalid"
    },
    {
      fileName: "booklet-unsupported-value-fallback.xml",
      sourceDocument: validAdaptiveBookletXml.replace(
        '<Value of="derived_var" from="decision-unit" />',
        '<Value of="derived_var" from="decision-unit" or="0" />'
      ),
      diagnosticCode: "testcenter_xml_booklet_attribute_invalid"
    },
    {
      fileName: "booklet-unknown-aggregation-attribute.xml",
      sourceDocument: validAdaptiveBookletXml.replace(
        "              <Sum>",
        '              <Sum ignored="true">'
      ),
      diagnosticCode: "testcenter_xml_booklet_attribute_invalid"
    },
    {
      fileName: "booklet-unknown-expression-attribute.xml",
      sourceDocument: validAdaptiveBookletXml.replace(
        '<Is greaterThan="150" />',
        '<Is greaterThan="150" ignored="true" />'
      ),
      diagnosticCode: "testcenter_xml_booklet_attribute_invalid"
    },
    {
      fileName: "booklet-nested-variable-source.xml",
      sourceDocument: validAdaptiveBookletXml.replace(
        '<Value of="derived_var" from="decision-unit" />',
        '<Value of="derived_var" from="decision-unit"><Unexpected /></Value>'
      ),
      diagnosticCode: "testcenter_xml_state_condition_structure_invalid"
    },
    {
      fileName: "booklet-nested-condition-expression.xml",
      sourceDocument: validAdaptiveBookletXml.replace(
        '<Is greaterThan="150" />',
        '<Is greaterThan="150"><Unexpected /></Is>'
      ),
      diagnosticCode: "testcenter_xml_state_condition_structure_invalid"
    },
    {
      fileName: "booklet-missing-state-option-id.xml",
      sourceDocument: validAdaptiveBookletXml.replace(
        '<Option id="professional"',
        "<Option"
      ),
      diagnosticCode: "testcenter_xml_state_option_id_missing"
    },
    {
      fileName: "booklet-invalid-state-option-id.xml",
      sourceDocument: validAdaptiveBookletXml.replace(
        '<Option id="professional"',
        '<Option id="Professional"'
      ),
      diagnosticCode: "testcenter_xml_state_option_id_invalid"
    },
    {
      fileName: "booklet-duplicate-state-option-id.xml",
      sourceDocument: validAdaptiveBookletXml.replace(
        '<Option id="advanced"',
        '<Option id="professional"'
      ),
      diagnosticCode: "testcenter_xml_state_option_id_duplicate"
    },
    {
      fileName: "booklet-invalid-show-state.xml",
      sourceDocument: validAdaptiveBookletXml.replace(
        '<Show if="level" is="professional"',
        '<Show if="unknown" is="professional"'
      ),
      diagnosticCode: "testcenter_xml_show_state_invalid"
    },
    {
      fileName: "booklet-invalid-show-option.xml",
      sourceDocument: validAdaptiveBookletXml.replace(
        '<Show if="level" is="professional"',
        '<Show if="level" is="unknown"'
      ),
      diagnosticCode: "testcenter_xml_show_option_invalid"
    },
    {
      fileName: "booklet-unknown-restrictions-attribute.xml",
      sourceDocument: validAdaptiveBookletXml.replace(
        "        <Restrictions>",
        '        <Restrictions ignored="true">'
      ),
      diagnosticCode: "testcenter_xml_booklet_attribute_invalid"
    },
    {
      fileName: "booklet-unknown-units-attribute.xml",
      sourceDocument: validAdaptiveBookletXml.replace(
        "  <Units>",
        '  <Units ignored="true">'
      ),
      diagnosticCode: "testcenter_xml_booklet_attribute_invalid"
    },
    {
      fileName: "booklet-unknown-restriction-child.xml",
      sourceDocument: validAdaptiveBookletXml.replace(
        '          <Show if="level" is="professional" />',
        '          <Show if="level" is="professional" />\n          <Unexpected />'
      ),
      diagnosticCode: "testcenter_xml_testlet_restrictions_structure_invalid"
    },
    {
      fileName: "booklet-duplicate-restriction.xml",
      sourceDocument: validAdaptiveBookletXml.replace(
        '          <Show if="level" is="professional" />',
        '          <TimeMax minutes="1" />\n          <TimeMax minutes="2" />\n          <Show if="level" is="professional" />'
      ),
      diagnosticCode: "testcenter_xml_testlet_restrictions_structure_invalid"
    },
    {
      fileName: "booklet-restriction-order.xml",
      sourceDocument: validAdaptiveBookletXml.replace(
        '          <Show if="level" is="professional" />',
        '          <DenyNavigationOnIncomplete presentation="OFF" />\n          <TimeMax minutes="1" />\n          <Show if="level" is="professional" />'
      ),
      diagnosticCode: "testcenter_xml_testlet_restrictions_structure_invalid"
    },
    {
      fileName: "booklet-unknown-show-attribute.xml",
      sourceDocument: validAdaptiveBookletXml.replace(
        '<Show if="level" is="professional"',
        '<Show if="level" is="professional" ignored="true"'
      ),
      diagnosticCode: "testcenter_xml_booklet_attribute_invalid"
    },
    {
      fileName: "booklet-unknown-time-max-attribute.xml",
      sourceDocument: validAdaptiveBookletXml.replace(
        '          <Show if="level" is="professional" />',
        '          <TimeMax minutes="1" ignored="true" />\n          <Show if="level" is="professional" />'
      ),
      diagnosticCode: "testcenter_xml_booklet_attribute_invalid"
    },
    {
      fileName: "booklet-unknown-code-attribute.xml",
      sourceDocument: validAdaptiveBookletXml.replace(
        '          <Show if="level" is="professional" />',
        '          <CodeToEnter code="sample" ignored="true" />\n          <Show if="level" is="professional" />'
      ),
      diagnosticCode: "testcenter_xml_booklet_attribute_invalid"
    },
    {
      fileName: "booklet-unknown-navigation-attribute.xml",
      sourceDocument: validAdaptiveBookletXml.replace(
        '          <Show if="level" is="professional" />',
        '          <Show if="level" is="professional" />\n          <DenyNavigationOnIncomplete presentation="OFF" ignored="true" />'
      ),
      diagnosticCode: "testcenter_xml_booklet_attribute_invalid"
    },
    {
      fileName: "booklet-unknown-leave-lock-attribute.xml",
      sourceDocument: validAdaptiveBookletXml.replace(
        '          <Show if="level" is="professional" />',
        '          <Show if="level" is="professional" />\n          <LockAfterLeaving confirm="false" scope="unit" ignored="true" />'
      ),
      diagnosticCode: "testcenter_xml_booklet_attribute_invalid"
    },
    {
      fileName: "booklet-nested-show-content.xml",
      sourceDocument: validAdaptiveBookletXml.replace(
        '<Show if="level" is="professional" />',
        '<Show if="level" is="professional"><Unexpected /></Show>'
      ),
      diagnosticCode: "testcenter_xml_booklet_simple_content_invalid"
    },
    {
      fileName: "booklet-unknown-testlet-attribute.xml",
      sourceDocument: validAdaptiveBookletXml.replace(
        '<Testlet id="stage1-professional" label="Stage ① Block Ⓒ"',
        '<Testlet id="stage1-professional" label="Stage ① Block Ⓒ" ignored="true"'
      ),
      diagnosticCode: "testcenter_xml_booklet_attribute_invalid"
    },
    {
      fileName: "booklet-unknown-unit-attribute.xml",
      sourceDocument: validAdaptiveBookletXml.replace(
        '<Unit id="UNIT.SAMPLE-2" label="Ⓒ Professional Unit" labelshort="Ⓒ" alias="professional-unit"',
        '<Unit id="UNIT.SAMPLE-2" label="Ⓒ Professional Unit" labelshort="Ⓒ" alias="professional-unit" ignored="true"'
      ),
      diagnosticCode: "testcenter_xml_booklet_attribute_invalid"
    },
    {
      fileName: "booklet-nested-unit-content.xml",
      sourceDocument: validAdaptiveBookletXml.replace(
        '<Unit id="UNIT.SAMPLE-2" label="Ⓒ Professional Unit" labelshort="Ⓒ" alias="professional-unit" />',
        '<Unit id="UNIT.SAMPLE-2" label="Ⓒ Professional Unit" labelshort="Ⓒ" alias="professional-unit"><Unexpected /></Unit>'
      ),
      diagnosticCode: "testcenter_xml_booklet_units_structure_invalid"
    },
    {
      fileName: "booklet-unknown-testlet-child.xml",
      sourceDocument: validAdaptiveBookletXml.replace(
        '        <Unit id="UNIT.SAMPLE-2" label="Ⓒ Professional Unit" labelshort="Ⓒ" alias="professional-unit" />',
        '        <Unexpected />\n        <Unit id="UNIT.SAMPLE-2" label="Ⓒ Professional Unit" labelshort="Ⓒ" alias="professional-unit" />'
      ),
      diagnosticCode: "testcenter_xml_booklet_units_structure_invalid"
    },
    {
      fileName: "booklet-restrictions-after-unit.xml",
      sourceDocument: validAdaptiveBookletXml.replace(
        /(<Restrictions>\s*<Show if="level" is="professional" \/>\s*<\/Restrictions>)(\s*<Unit id="UNIT\.SAMPLE-2" label="Ⓒ Professional Unit" labelshort="Ⓒ" alias="professional-unit" \/>)/,
        "$2\n$1"
      ),
      diagnosticCode: "testcenter_xml_booklet_units_structure_invalid"
    },
    {
      fileName: "booklet-legacy-fractional-time-max.xml",
      sourceDocument: validLegacyBookletXml.replace(
        '<TimeMax minutes="1" />',
        '<TimeMax minutes="0.5" />'
      ),
      diagnosticCode: "testcenter_xml_time_max_invalid"
    },
    {
      fileName: "booklet-legacy-time-max-leave.xml",
      sourceDocument: validLegacyBookletXml.replace(
        '<TimeMax minutes="1" />',
        '<TimeMax minutes="1" leave="confirm" />'
      ),
      diagnosticCode: "testcenter_xml_booklet_attribute_invalid"
    },
    {
      fileName: "booklet-legacy-show-restriction.xml",
      sourceDocument: validLegacyBookletXml.replace(
        '<TimeMax minutes="1" />',
        '<TimeMax minutes="1" />\n        <Show if="level" is="advanced" />'
      ),
      diagnosticCode: "testcenter_xml_testlet_restrictions_structure_invalid"
    },
    {
      fileName: "booklet-legacy-states.xml",
      sourceDocument: validLegacyBookletXml.replace(
        "  <Units>",
        '  <States />\n\n  <Units>'
      ),
      diagnosticCode: "testcenter_xml_booklet_child_invalid"
    },
    {
      fileName: "booklet-15-3-adaptive-states.xml",
      sourceDocument: validAdaptiveBookletXml.replace(
        "/17.6.0/definitions/",
        "/15.3.4/definitions/"
      ),
      diagnosticCode: "testcenter_xml_booklet_child_invalid"
    },
    {
      fileName: "booklet-16-2-fractional-time-max.xml",
      sourceDocument: validAdaptiveBookletXml
        .replace("/17.6.0/definitions/", "/16.2.0/definitions/")
        .replace(
          '<Show if="level" is="professional" />',
          '<TimeMax minutes="0.5" />\n          <Show if="level" is="professional" />'
        ),
      diagnosticCode: "testcenter_xml_time_max_invalid"
    },
    {
      fileName: "booklet-16-2-allowed-time-max-leave.xml",
      sourceDocument: validAdaptiveBookletXml
        .replace("/17.6.0/definitions/", "/16.2.0/definitions/")
        .replace(
          '<Show if="level" is="professional" />',
          '<TimeMax minutes="1" leave="allowed" />\n          <Show if="level" is="professional" />'
        ),
      diagnosticCode: "testcenter_xml_time_max_leave_invalid"
    },
    {
      fileName: "booklet-invalid-condition-structure.xml",
      sourceDocument: validAdaptiveBookletXml.replace(
        '<If><Value of="derived_var" from="decision-unit" /><Is greaterThan="99" /></If>',
        '<If><Value of="derived_var" from="decision-unit" /></If>'
      ),
      diagnosticCode: "testcenter_xml_state_condition_structure_invalid"
    },
    {
      fileName: "booklet-invalid-score-variable-reference.xml",
      sourceDocument: validAdaptiveBookletXml.replace(
        '<Value of="derived_var" from="decision-unit" />',
        '<Score from="decision-unit" />'
      ),
      diagnosticCode: "testcenter_xml_state_condition_variable_reference_invalid"
    },
    {
      fileName: "booklet-invalid-score-unit-reference.xml",
      sourceDocument: validAdaptiveBookletXml.replace(
        '<Value of="derived_var" from="decision-unit" />',
        '<Score of="derived_var" />'
      ),
      diagnosticCode: "testcenter_xml_state_condition_variable_reference_invalid"
    },
    {
      fileName: "booklet-invalid-condition-unit-reference.xml",
      sourceDocument: validAdaptiveBookletXml.replace(
        'from="decision-unit"',
        'from="missing-unit"'
      ),
      diagnosticCode: "testcenter_xml_state_condition_unit_reference_invalid"
    },
    {
      fileName: "booklet-invalid-condition-number.xml",
      sourceDocument: validAdaptiveBookletXml.replace(
        '<Is greaterThan="99" />',
        '<Is greaterThan="later" />'
      ),
      diagnosticCode: "testcenter_xml_state_condition_number_invalid"
    },
    {
      fileName: "booklet-invalid-condition-positive-infinity.xml",
      sourceDocument: validAdaptiveBookletXml.replace(
        '<Is greaterThan="99" />',
        '<Is greaterThan="+INF" />'
      ),
      diagnosticCode: "testcenter_xml_state_condition_number_invalid"
    },
    {
      fileName: "booklet-invalid-condition-sum.xml",
      sourceDocument: validAdaptiveBookletXml
        .replace('<Value of="var4" from="decision-unit" />', "")
        .replace('<Value of="var5" from="decision-unit" />', ""),
      diagnosticCode: "testcenter_xml_state_condition_aggregation_invalid"
    },
    {
      fileName: "booklet-invalid-status-aggregate.xml",
      sourceDocument: invalidAdaptiveStatusAggregateXml,
      diagnosticCode: "testcenter_xml_state_condition_aggregation_invalid"
    },
    {
      fileName: "booklet-invalid-condition-count.xml",
      sourceDocument: validAdaptiveBookletXml.replace(
        /<Count>[\s\S]*?<\/Count>/,
        '<Count><If><Value of="derived_var" from="decision-unit" /><Is greaterThan="150" /></If></Count>'
      ),
      diagnosticCode: "testcenter_xml_state_condition_aggregation_invalid"
    },
    {
      fileName: "unit-duplicate-variable.xml",
      sourceDocument: validUnitXml.replace(
        'id="derived_var" type="number"',
        'id="var1" type="number"'
      ),
      diagnosticCode: "testcenter_xml_variable_id_duplicate"
    },
    {
      fileName: "unit-invalid-variable-type.xml",
      sourceDocument: validUnitXml.replace(
        'id="var1" type="string"',
        'id="var1" type="decimal"'
      ),
      diagnosticCode: "testcenter_xml_variable_type_invalid"
    },
    {
      fileName: "unit-invalid-variable-boolean.xml",
      sourceDocument: validUnitXml.replace(
        'id="var1" type="string"',
        'id="var1" type="string" multiple="yes"'
      ),
      diagnosticCode: "testcenter_xml_variable_boolean_invalid"
    },
    {
      fileName: "unit-invalid-variable-format.xml",
      sourceDocument: validUnitXml.replace(
        'id="var1" type="string"',
        'id="var1" type="string" format="Upper Case"'
      ),
      diagnosticCode: "testcenter_xml_variable_format_invalid"
    },
    {
      fileName: "unit-missing-schemer.xml",
      sourceDocument: validUnitXml.replace(
        '    schemer="iqb-schemer@2.1"\n',
        ""
      ),
      diagnosticCode: "testcenter_xml_coding_scheme_schemer_missing"
    },
    {
      fileName: "unit-invalid-dependency-target.xml",
      sourceDocument: validUnitXml.replace(
        "  <BaseVariables>",
        '  <Dependencies><File for="renderer">asset.bin</File></Dependencies>\n\n  <BaseVariables>'
      ),
      diagnosticCode: "testcenter_xml_dependency_target_invalid"
    },
    {
      fileName: "unit-invalid-last-change.xml",
      sourceDocument: validUnitXml.replace(
        'lastChange="2024-10-02T09:30:00+00:00"',
        'lastChange="2024-13-99T25:61:00"'
      ),
      diagnosticCode: "testcenter_xml_unit_last_change_invalid"
    },
    {
      fileName: "unit-leading-zero-extended-year.xml",
      sourceDocument: validUnitXml.replace(
        'lastChange="2024-10-02T09:30:00+00:00"',
        'lastChange="02026-10-02T09:30:00+00:00"'
      ),
      diagnosticCode: "testcenter_xml_unit_last_change_invalid"
    },
    {
      fileName: "unit-valid-extended-year.xml",
      sourceDocument: validUnitXml
        .replace(
          'lastChange="2024-10-02T09:30:00+00:00"',
          'lastChange="12024-02-29T09:30:00+00:00"'
        )
        .replace("<Unit ", '<Unit ignored="true" '),
      diagnosticCode: "testcenter_xml_root_attribute_invalid",
      forbiddenDiagnosticCode: "testcenter_xml_unit_last_change_invalid"
    },
    {
      fileName: "unit-14-8-transcript.xml",
      sourceDocument: validUnitXml
        .replace("/17.6.0/definitions/", "/14.8.0/definitions/")
        .replace(
          "    <Description>This is an Unit</Description>",
          "    <Description>This is an Unit</Description>\n    <Transcript>Transcript</Transcript>"
        ),
      diagnosticCode: "testcenter_xml_unit_metadata_child_version_invalid"
    },
    {
      fileName: "unit-14-variable-id-too-long.xml",
      sourceDocument: validUnitXml
        .replace("/17.6.0/definitions/", "/14.9.0/definitions/")
        .replace('id="var1" type="string"', 'id="variable_identifier_x" type="string"'),
      diagnosticCode: "testcenter_xml_variable_id_invalid"
    },
    {
      fileName: "unit-17-variable-id-too-many-unicode-characters.xml",
      sourceDocument: validUnitXml.replace(
        'id="var1" type="string"',
        `id="${maximumUnicodeVariableId}🧪" type="string"`
      ),
      diagnosticCode: "testcenter_xml_variable_id_invalid"
    },
    {
      fileName: "unit-14-variable-id-not-xml-id.xml",
      sourceDocument: validUnitXml
        .replace("/17.6.0/definitions/", "/14.9.0/definitions/")
        .replace('id="var1" type="string"', 'id="1var" type="string"'),
      diagnosticCode: "testcenter_xml_variable_id_invalid"
    },
    {
      fileName: "unit-15-4-new-variable-type.xml",
      sourceDocument: validUnitXml
        .replace("/17.6.0/definitions/", "/15.4.0/definitions/")
        .replace('id="var1" type="string"', 'id="var1" type="json"'),
      diagnosticCode: "testcenter_xml_variable_type_invalid"
    },
    {
      fileName: "unit-15-1-5-value-position-labels.xml",
      sourceDocument: validUnitXml
        .replace("/17.6.0/definitions/", "/15.1.5/definitions/")
        .replace(
          '<Variable id="var6" type="string" />',
          '<Variable id="var6" type="string"><ValuePositionLabels><ValuePositionLabel>Position</ValuePositionLabel></ValuePositionLabels></Variable>'
        ),
      diagnosticCode: "testcenter_xml_variable_child_version_invalid"
    },
    {
      fileName: "unit-15-2-variable-alias.xml",
      sourceDocument: validUnitXml
        .replace("/17.6.0/definitions/", "/15.2.0/definitions/")
        .replace(
          'id="var6" type="string"',
          'id="var6" type="string" alias="six"'
        ),
      diagnosticCode: "testcenter_xml_variable_attribute_version_invalid"
    },
    {
      fileName: "unit-14-variables-ref.xml",
      sourceDocument: validUnitXml
        .replace("/17.6.0/definitions/", "/14.9.0/definitions/")
        .replace("  <BaseVariables>", "  <VariablesRef>variables.xml</VariablesRef>\n\n  <BaseVariables>"),
      diagnosticCode: "testcenter_xml_unit_child_version_invalid"
    },
    {
      fileName: "unit-14-10-variables-ref.xml",
      sourceDocument: validUnitXml
        .replace("/17.6.0/definitions/", "/14.10.0/definitions/")
        .replace(
          "  <BaseVariables>",
          "  <VariablesRef>variables.xml</VariablesRef>\n\n  <BaseVariables>"
        )
        .replace("<Unit ", '<Unit ignored="true" '),
      diagnosticCode: "testcenter_xml_root_attribute_invalid",
      forbiddenDiagnosticCode: "testcenter_xml_unit_child_version_invalid"
    },
    {
      fileName: "unit-empty-variables-ref.xml",
      sourceDocument: validUnitXml.replace(
        "  <BaseVariables>",
        "  <VariablesRef>  </VariablesRef>\n\n  <BaseVariables>"
      ),
      diagnosticCode: "source_document_variables_reference_invalid"
    },
    {
      fileName: "unit-14-page.xml",
      sourceDocument: validUnitXml
        .replace("/17.6.0/definitions/", "/14.9.0/definitions/")
        .replace('id="var1" type="string"', 'id="var1" type="string" page="p1"'),
      diagnosticCode: "testcenter_xml_variable_attribute_version_invalid"
    },
    {
      fileName: "unit-empty-values.xml",
      sourceDocument: validUnitXml.replace(
        '<Variable id="var1" type="string" />',
        '<Variable id="var1" type="string"><Values /></Variable>'
      ),
      diagnosticCode: "testcenter_xml_variable_value_structure_invalid"
    },
    {
      fileName: "syscheck-invalid-boolean.xml",
      sourceDocument: validSystemCheckXml.replace(
        'skipnetwork="false"',
        'skipnetwork="sometimes"'
      ),
      diagnosticCode: "testcenter_xml_syscheck_skip_network_invalid"
    },
    {
      fileName: "syscheck-invalid-root-order.xml",
      sourceDocument: validSystemCheckXml.replace(
        /(  <Metadata>[\s\S]*?<\/Metadata>)\n(  <Config[\s\S]*<\/Config>)/,
        "$2\n$1"
      ),
      diagnosticCode: "testcenter_xml_syscheck_sequence_invalid"
    },
    {
      fileName: "syscheck-duplicate-metadata-label.xml",
      sourceDocument: validSystemCheckXml.replace(
        "</Label>",
        "</Label><Label>Duplicate</Label>"
      ),
      diagnosticCode: "testcenter_xml_syscheck_metadata_cardinality_invalid"
    },
    {
      fileName: "syscheck-unknown-config-attribute.xml",
      sourceDocument: validSystemCheckXml.replace(
        'savekey="saveme"',
        'savekey="saveme" saveKeyTypo="ignored"'
      ),
      diagnosticCode: "testcenter_xml_syscheck_attribute_invalid"
    },
    {
      fileName: "syscheck-nested-question-content.xml",
      sourceDocument: validSystemCheckXml.replace(
        'prompt="Auswahl">Option A#Option B</Q>',
        'prompt="Auswahl"><Option />Option A#Option B</Q>'
      ),
      diagnosticCode: "testcenter_xml_syscheck_simple_content_invalid"
    },
    {
      fileName: "syscheck-invalid-custom-text-key.xml",
      sourceDocument: validSystemCheckXml.replace(
        '    <Q id="1"',
        '    <CustomText key="1 invalid">Invalid key</CustomText>\n    <Q id="1"'
      ),
      diagnosticCode: "testcenter_xml_syscheck_custom_text_key_invalid"
    },
    {
      fileName: "syscheck-invalid-speed.xml",
      sourceDocument: validSystemCheckXml.replace('min="1024"', 'min="1.5"'),
      diagnosticCode: "testcenter_xml_syscheck_speed_integer_invalid"
    },
    {
      fileName: "syscheck-invalid-question-type.xml",
      sourceDocument: validSystemCheckXml.replace(
        'type="header"',
        'type="rating"'
      ),
      diagnosticCode: "testcenter_xml_syscheck_question_type_invalid"
    },
    {
      fileName: "syscheck-whitespace-padded-question-type.xml",
      sourceDocument: validSystemCheckXml.replace(
        'type="header"',
        'type=" header "'
      ),
      diagnosticCode: "testcenter_xml_syscheck_question_type_invalid"
    },
    {
      fileName: "syscheck-invalid-question-required.xml",
      sourceDocument: validSystemCheckXml.replace(
        'required="true"',
        'required="yes"'
      ),
      diagnosticCode: "testcenter_xml_syscheck_question_required_invalid"
    },
    {
      fileName: "syscheck-duplicate-question.xml",
      sourceDocument: validSystemCheckXml.replace('id="2"', 'id="1"'),
      diagnosticCode: "testcenter_xml_syscheck_question_id_duplicate"
    },
    {
      fileName: "syscheck-missing-custom-text-key.xml",
      sourceDocument: validSystemCheckXml.replace(
        '    <Q id="1"',
        '    <CustomText>Missing key</CustomText>\n    <Q id="1"'
      ),
      diagnosticCode: "testcenter_xml_syscheck_custom_text_key_missing"
    },
    {
      fileName: "syscheck-invalid-config-order.xml",
      sourceDocument: validSystemCheckXml.replace(
        '    <Q id="2"',
        '    <CustomText key="late_text">Late</CustomText>\n    <Q id="2"'
      ),
      diagnosticCode: "testcenter_xml_syscheck_config_sequence_invalid"
    }
  ];
}
