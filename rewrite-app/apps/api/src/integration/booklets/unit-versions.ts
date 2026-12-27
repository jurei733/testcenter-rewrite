import assert from "node:assert/strict";
import type { BookletWorkspace } from "./workspace.js";
import type { SchemaExamples } from "./schema.js";

export async function checkUnitVersions(
  workspace: BookletWorkspace,
  { validUnitXml, validAdaptiveBookletXml }: SchemaExamples
): Promise<void> {
  const {
    tenantKey,
    createValidationWorkspace,
    requestJson,
    uploadOriginalAdaptiveUnitDependencies
  } = workspace;
  for (const historicalUnitCase of [
    {
      fileName: "unit-valid-14-9-transcript-reference.xml",
      sourceDocument: validUnitXml
        .replace("/17.6.0/definitions/", "/14.9.0/definitions/")
        .replace(
          "    <Description>This is an Unit</Description>",
          "    <Description>This is an Unit</Description>\n    <Transcript>Transcript</Transcript>\n    <Reference />"
        )
    },
    {
      fileName: "unit-valid-14-10-variable-id-page.xml",
      sourceDocument: validUnitXml
        .replace("/17.6.0/definitions/", "/14.10.0/definitions/")
        .replace(
          'id="var6" type="string"',
          'id="1 variable id allowed in schema 14.10" type="string" page="page_1"'
        )
    },
    {
      fileName: "unit-valid-14-10-metadata-variable-id.xml",
      sourceDocument: validUnitXml
        .replace("/17.6.0/definitions/", "/14.10.0/definitions/")
        .replace(
          '<Variable id="var6"',
          '<Variable id="UNIT.SAMPLE-2"'
        )
    },
    {
      fileName: "unit-valid-15-1-6-value-position-labels.xml",
      sourceDocument: validUnitXml
        .replace("/17.6.0/definitions/", "/15.1.6/definitions/")
        .replace(
          '<Variable id="var6" type="string" />',
          '<Variable id="var6" type="string"><ValuePositionLabels><ValuePositionLabel>Position</ValuePositionLabel></ValuePositionLabels></Variable>'
        )
    },
    {
      fileName: "unit-valid-15-3-variable-alias.xml",
      sourceDocument: validUnitXml
        .replace("/17.6.0/definitions/", "/15.3.0/definitions/")
        .replace(
          'id="var6" type="string"',
          'id="var6" type="string" alias="six"'
        )
    },
    {
      fileName: "unit-valid-15-5-json-no-value.xml",
      sourceDocument: validUnitXml
        .replace("/17.6.0/definitions/", "/15.5.0/definitions/")
        .replace('id="var6" type="string"', 'id="var6" type="json"')
        .replace(
          "  </DerivedVariables>",
          '    <Variable id="no_value" type="no-value" />\n  </DerivedVariables>'
        )
    }
  ] as const) {
    const validationWorkspaceKey = await createValidationWorkspace(
      historicalUnitCase.fileName
    );
    await uploadOriginalAdaptiveUnitDependencies(
      tenantKey,
      validationWorkspaceKey,
      historicalUnitCase.sourceDocument
    );
    const sourcePackage = await requestJson<{
      sourcePackage: { sourcePackageId: string };
    }>(
      `/api/v1/tenants/${tenantKey}/workspaces/${validationWorkspaceKey}/source-packages`,
      {
        method: "POST",
        body: {
          fileName: historicalUnitCase.fileName.replace("unit-", "booklet-"),
          mediaType: "application/xml",
          sourceDocument: validAdaptiveBookletXml
        }
      }
    );
    assert.equal(sourcePackage.status, 201, historicalUnitCase.fileName);
    const importResult = await requestJson<{
      importJob: { status: string; diagnostics: Array<{ code: string }> };
      stagedContentRelease: { contentReleaseId: string } | null;
    }>(
      `/api/v1/tenants/${tenantKey}/workspaces/${validationWorkspaceKey}/import-jobs`,
      {
        method: "POST",
        body: {
          sourcePackageId: sourcePackage.body.sourcePackage.sourcePackageId
        }
      }
    );
    assert.equal(
      importResult.body.importJob.status,
      "completed",
      `${historicalUnitCase.fileName}: ${JSON.stringify(importResult.body.importJob.diagnostics)}`
    );
    assert.deepEqual(
      importResult.body.importJob.diagnostics,
      [],
      historicalUnitCase.fileName
    );
    assert.ok(
      importResult.body.stagedContentRelease?.contentReleaseId,
      historicalUnitCase.fileName
    );
  }
}
