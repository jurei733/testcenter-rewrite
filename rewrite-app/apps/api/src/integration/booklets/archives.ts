import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { originalTestcenterCorpusRoot } from "../fixtures/corpus.js";
import { createZipBase64 } from "../fixtures/zip.js";
import type { BookletWorkspace } from "./workspace.js";
import type { BookletDocuments } from "./schema-fallback.js";
import type { SchemaExamples } from "./schema.js";

export async function checkNestedArchives(
  workspace: BookletWorkspace,
  { validBookletXml, schemaLessBookletXml }: BookletDocuments,
  { validUnitXml, validSystemCheckXml, invalidAdaptiveStatusAggregateXml }: SchemaExamples
): Promise<void> {
  const { corpus, tenantKey, workspaceKey, requestJson } = workspace;
  const invalidNestedBookletExpectation = corpus.invalidXml.find(
    expectation =>
      expectation.kind === "source-package" &&
      expectation.fixture.endsWith("Booklet_error.xml")
  );
  assert.ok(invalidNestedBookletExpectation);
  for (const nestedXmlCase of [
    {
      fileName: "original-invalid-booklet.zip",
      entryFileName: "export/booklets/Booklet_error.xml",
      entryDocument: readFileSync(
        resolve(
          originalTestcenterCorpusRoot,
          invalidNestedBookletExpectation.fixture
        ),
        "utf8"
      ),
      diagnosticCode: invalidNestedBookletExpectation.diagnosticCode
    },
    {
      fileName: "malformed-xml-dependency.zip",
      entryFileName: "export/items/malformed.xml",
      entryDocument: "<item><prompt>Malformed dependency</item>",
      diagnosticCode: "source_document_xml_malformed"
    },
    {
      fileName: "invalid-root-attribute-dependency.zip",
      entryFileName: "export/booklets/Booklet_error.xml",
      entryDocument: validBookletXml
        .replace("xmlns:xsi=", "xmlns:schema=")
        .replace(
          "xsi:noNamespaceSchemaLocation=",
          "schema:noNamespaceSchemaLocation="
        )
        .replace("<Booklet ", '<Booklet ignored="true" '),
      diagnosticCode: "testcenter_xml_root_attribute_invalid"
    },
    {
      fileName: "invalid-root-namespace-dependency.zip",
      entryFileName: "export/booklets/Booklet_error.xml",
      entryDocument: validBookletXml
        .replace(
          "<Booklet ",
          '<tc:Booklet xmlns:tc="urn:testcenter:unexpected" '
        )
        .replace("</Booklet>", "</tc:Booklet>"),
      diagnosticCode: "testcenter_xml_root_namespace_invalid"
    },
    {
      fileName: "invalid-element-namespace-dependency.zip",
      entryFileName: "export/booklets/Booklet_error.xml",
      entryDocument: validBookletXml
        .replace(
          "<Metadata>",
          '<tc:Metadata xmlns:tc="urn:testcenter:unexpected">'
        )
        .replace("</Metadata>", "</tc:Metadata>"),
      diagnosticCode: "testcenter_xml_element_namespace_invalid"
    },
    {
      fileName: "future-schema-dependency.zip",
      entryFileName: "export/booklets/Booklet_error.xml",
      entryDocument: validBookletXml.replace(
        /\/\d+\.\d+(?:\.\d+)?\/definitions\//,
        "/18.1.0/definitions/"
      ),
      diagnosticCode: "testcenter_xml_schema_version_unsupported"
    },
    {
      fileName: "missing-schema-fallback-dependency.zip",
      entryFileName: "export/booklets/Booklet_error.xml",
      entryDocument: schemaLessBookletXml.replace(
        "<Booklet ",
        '<Booklet ignored="true" '
      ),
      diagnosticCode: "testcenter_xml_root_attribute_invalid"
    },
    {
      fileName: "duplicate-schema-id-dependency.zip",
      entryFileName: "export/booklets/Booklet_error.xml",
      entryDocument: validBookletXml.replace(
        'key="pagingMode"',
        'key="logPolicy"'
      ),
      diagnosticCode: "testcenter_xml_booklet_schema_id_duplicate"
    },
    {
      fileName: "booklet-metadata-schema-id-dependency.zip",
      entryFileName: "export/booklets/Booklet_error.xml",
      entryDocument: validBookletXml.replace(
        'key="pagingMode"',
        'key="BOOKLET.SAMPLE-1"'
      ),
      diagnosticCode: "testcenter_xml_booklet_schema_id_duplicate"
    },
    {
      fileName: "unit-metadata-schema-id-dependency.zip",
      entryFileName: "export/items/Unit_error.xml",
      entryDocument: validUnitXml
        .replace("/17.6.0/definitions/", "/14.3.0/definitions/")
        .replace(
          '<Variable id="var1"',
          '<Variable id="UNIT.SAMPLE-2"'
        ),
      diagnosticCode: "testcenter_xml_unit_schema_id_duplicate"
    },
    {
      fileName: "syscheck-metadata-schema-id-dependency.zip",
      entryFileName: "export/system-checks/SysCheck_error.xml",
      entryDocument: validSystemCheckXml.replace(
        '    <Q id="1"',
        '    <CustomText key="SYSCHECK.SAMPLE">Collision</CustomText>\n    <Q id="1"'
      ),
      diagnosticCode: "testcenter_xml_syscheck_schema_id_duplicate"
    },
    {
      fileName: "invalid-status-aggregate-dependency.zip",
      entryFileName: "export/booklets/Booklet_error.xml",
      entryDocument: invalidAdaptiveStatusAggregateXml,
      diagnosticCode: "testcenter_xml_state_condition_aggregation_invalid"
    },
    {
      fileName: "legacy-schema-file-name-dependency.zip",
      entryFileName: "export/booklets/Booklet_error.xml",
      entryDocument: validBookletXml
        .replace("vo_Booklet.xsd", "Booklet.xsd")
        .replace("<Booklet ", '<Booklet ignored="true" '),
      diagnosticCode: "testcenter_xml_root_attribute_invalid",
      forbiddenDiagnosticCode: "testcenter_xml_schema_reference_invalid"
    }
  ]) {
    const zipPayload = createZipBase64([
      {
        fileName: "export/imsmanifest.xml",
        content: `
          <manifest xmlns="http://www.imsglobal.org/xsd/imscp_v1p1">
            <resources>
              <resource identifier="BOOKLET.INVALID" href="booklets/Booklet_error.xml" />
              <resource identifier="UNIT.INVALID" href="items/malformed.xml" />
            </resources>
          </manifest>
        `
      },
      {
        fileName: nestedXmlCase.entryFileName,
        content: nestedXmlCase.entryDocument
      }
    ]);
    const sourcePackage = await requestJson<{
      sourcePackage: { sourcePackageId: string };
    }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages`, {
      method: "POST",
      body: {
        fileName: nestedXmlCase.fileName,
        mediaType: "application/zip",
        sourceDocument: `data:application/zip;base64,${zipPayload}`
      }
    });
    const importResult = await requestJson<{
      importJob: { status: string; diagnostics: Array<{ code: string }> };
      stagedContentRelease: null;
    }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/import-jobs`, {
      method: "POST",
      body: { sourcePackageId: sourcePackage.body.sourcePackage.sourcePackageId }
    });
    assert.equal(importResult.body.importJob.status, "failed", nestedXmlCase.fileName);
    assert.ok(
      importResult.body.importJob.diagnostics.some(
        diagnostic => diagnostic.code === nestedXmlCase.diagnosticCode
      ),
      nestedXmlCase.fileName
    );
    if (nestedXmlCase.forbiddenDiagnosticCode) {
      assert.ok(
        importResult.body.importJob.diagnostics.every(
          diagnostic => diagnostic.code !== nestedXmlCase.forbiddenDiagnosticCode
        ),
        nestedXmlCase.fileName
      );
    }
    assert.equal(importResult.body.stagedContentRelease, null);
  }

  const unsupportedModeRoster = await requestJson<{
    error: string;
    details: { diagnostics: Array<{ code: string }> };
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/participant-roster`, {
    method: "POST",
    body: {
      rosterText: readFileSync(
        resolve(originalTestcenterCorpusRoot, corpus.roster.fixture),
        "utf8"
      ).replace('mode="run-hot-return"', 'mode="run-unknown"')
    }
  });
  assert.equal(unsupportedModeRoster.status, 400);
  assert.equal(unsupportedModeRoster.body.error, "participant_roster_xml_invalid");
  assert.ok(
    unsupportedModeRoster.body.details.diagnostics.some(
      diagnostic => diagnostic.code === "testcenter_xml_login_mode_invalid"
    )
  );
}
