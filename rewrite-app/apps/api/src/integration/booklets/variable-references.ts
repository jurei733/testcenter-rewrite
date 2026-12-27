import assert from "node:assert/strict";
import type { BookletWorkspace } from "./workspace.js";
import type { SchemaExamples } from "./schema.js";

export async function checkVariableReferences(
  workspace: BookletWorkspace,
  { validAdaptiveBookletXml, validUnitXml }: SchemaExamples
): Promise<void> {
  const {
    tenantKey,
    createValidationWorkspace,
    requestJson,
    uploadOriginalAdaptiveUnitDependencies
  } = workspace;
  for (const optionalVariableReferenceCase of [
    {
      fileName: "booklet-value-without-of.xml",
      sourceElement: '<Value from="decision-unit" />',
      expectedSource: {
        type: "Value",
        variableKey: "",
        unitKey: "decision-unit",
        defaultValue: "0"
      }
    },
    {
      fileName: "booklet-value-without-from.xml",
      sourceElement: '<Value of="derived_var" />',
      expectedSource: {
        type: "Value",
        variableKey: "derived_var",
        unitKey: "",
        defaultValue: "0"
      }
    },
    {
      fileName: "booklet-value-without-reference.xml",
      sourceElement: "<Value />",
      expectedSource: {
        type: "Value",
        variableKey: "",
        unitKey: "",
        defaultValue: "0"
      }
    },
    {
      fileName: "booklet-code-without-reference.xml",
      sourceElement: "<Code />",
      expectedSource: {
        type: "Code",
        variableKey: "",
        unitKey: "",
        defaultValue: "0"
      }
    },
    {
      fileName: "booklet-status-without-reference.xml",
      sourceElement: "<Status />",
      expectedSource: {
        type: "Status",
        variableKey: "",
        unitKey: "",
        defaultValue: "0"
      }
    },
    {
      fileName: "booklet-score-with-empty-references.xml",
      sourceElement: '<Score of="" from="" />',
      expectedSource: {
        type: "Score",
        variableKey: "",
        unitKey: "",
        defaultValue: "0"
      }
    }
  ] as const) {
    const validationWorkspaceKey = await createValidationWorkspace(
      optionalVariableReferenceCase.fileName
    );
    await uploadOriginalAdaptiveUnitDependencies(
      tenantKey,
      validationWorkspaceKey
    );
    const sourceDocument = validAdaptiveBookletXml.replace(
      '<If><Value of="derived_var" from="decision-unit" /><Is greaterThan="99" /></If>',
      `<If>${optionalVariableReferenceCase.sourceElement}<Is greaterThan="99" /></If>`
    );
    const sourcePackage = await requestJson<{
      sourcePackage: { sourcePackageId: string };
    }>(
      `/api/v1/tenants/${tenantKey}/workspaces/${validationWorkspaceKey}/source-packages`,
      {
        method: "POST",
        body: {
          fileName: optionalVariableReferenceCase.fileName,
          mediaType: "application/xml",
          sourceDocument
        }
      }
    );
    const importResult = await requestJson<{
      importJob: { status: string; diagnostics: Array<{ code: string }> };
      stagedContentRelease: {
        runtimeSnapshot: {
          bookletEntries: Array<{
            stateEntries?: Array<{
              stateKey: string;
              options: Array<{
                optionKey: string;
                conditions: Array<{
                  source: {
                    type: string;
                    variableKey: string;
                    unitKey: string;
                    defaultValue: string;
                  };
                }>;
              }>;
            }>;
          }>;
        };
      } | null;
    }>(
      `/api/v1/tenants/${tenantKey}/workspaces/${validationWorkspaceKey}/import-jobs`,
      {
        method: "POST",
        body: { sourcePackageId: sourcePackage.body.sourcePackage.sourcePackageId }
      }
    );
    assert.equal(
      importResult.body.importJob.status,
      "completed",
      `${optionalVariableReferenceCase.fileName}: ${JSON.stringify(importResult.body.importJob.diagnostics)}`
    );
    assert.deepEqual(
      importResult.body.importJob.diagnostics,
      [],
      optionalVariableReferenceCase.fileName
    );
    const advancedOption = importResult.body.stagedContentRelease?.runtimeSnapshot
      .bookletEntries[0]?.stateEntries?.find(state => state.stateKey === "level")
      ?.options.find(option => option.optionKey === "advanced");
    assert.deepEqual(
      advancedOption?.conditions[0]?.source,
      optionalVariableReferenceCase.expectedSource,
      optionalVariableReferenceCase.fileName
    );
  }

  for (const floatLexeme of ["INF", "-INF", "NaN"]) {
    const fileName = `booklet-valid-float-${floatLexeme.toLowerCase()}.xml`;
    const validationWorkspaceKey = await createValidationWorkspace(fileName);
    await uploadOriginalAdaptiveUnitDependencies(
      tenantKey,
      validationWorkspaceKey
    );
    const sourceDocument = validAdaptiveBookletXml.replace(
      '<If><Value of="derived_var" from="decision-unit" /><Is greaterThan="99" /></If>',
      `<If><Score of="derived_var" from="decision-unit" or="${floatLexeme}" /><Is greaterThan="${floatLexeme}" /></If>`
    );
    assert.ok(sourceDocument.includes(`or="${floatLexeme}"`), fileName);
    const sourcePackage = await requestJson<{
      sourcePackage: { sourcePackageId: string };
    }>(
      `/api/v1/tenants/${tenantKey}/workspaces/${validationWorkspaceKey}/source-packages`,
      {
        method: "POST",
        body: {
          fileName,
          mediaType: "application/xml",
          sourceDocument
        }
      }
    );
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
      `${fileName}: ${JSON.stringify(importResult.body.importJob.diagnostics)}`
    );
    assert.deepEqual(importResult.body.importJob.diagnostics, [], fileName);
    assert.ok(importResult.body.stagedContentRelease, fileName);
  }

  const unicodeMetadataIdWorkspaceKey = await createValidationWorkspace(
    "unit-unicode-metadata-id.xml"
  );
  const unicodeMetadataIdPackage = await requestJson<{
    sourcePackage: { sourcePackageId: string };
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${unicodeMetadataIdWorkspaceKey}/source-packages`, {
    method: "POST",
    body: {
      fileName: "unit-unicode-metadata-id.xml",
      mediaType: "application/xml",
      sourceDocument: validUnitXml.replace(
        "<Id>UNIT.SAMPLE-2</Id>",
        "<Id>ÜNIT.Änderung_2·3</Id>"
      )
    }
  });
  const unicodeMetadataIdValidation = await requestJson<{
    importJob: { diagnostics: Array<{ code: string }> };
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${unicodeMetadataIdWorkspaceKey}/import-jobs`, {
    method: "POST",
    body: {
      sourcePackageId: unicodeMetadataIdPackage.body.sourcePackage.sourcePackageId
    }
  });
  assert.equal(
    unicodeMetadataIdValidation.body.importJob.diagnostics.some(
      diagnostic => diagnostic.code === "testcenter_xml_metadata_id_invalid"
    ),
    false,
    JSON.stringify(unicodeMetadataIdValidation.body.importJob.diagnostics)
  );

  const version16UnitWorkspaceKey = await createValidationWorkspace(
    "unit-16-extended-variable.xml"
  );
  const version16UnitPackage = await requestJson<{
    sourcePackage: { sourcePackageId: string };
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${version16UnitWorkspaceKey}/source-packages`, {
    method: "POST",
    body: {
      fileName: "unit-16-extended-variable.xml",
      mediaType: "application/xml",
      sourceDocument: validUnitXml
        .replace("/17.6.0/definitions/", "/16.0.0/definitions/")
        .replace(
          'id="var1" type="string"',
          'id="var1" alias="legacy_var1" type="json"'
        )
    }
  });
  const version16UnitValidation = await requestJson<{
    importJob: { status: string; diagnostics: Array<{ code: string }> };
    stagedContentRelease: { contentReleaseId: string } | null;
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${version16UnitWorkspaceKey}/import-jobs`, {
    method: "POST",
    body: {
      sourcePackageId: version16UnitPackage.body.sourcePackage.sourcePackageId
    }
  });
  assert.equal(
    version16UnitValidation.body.importJob.diagnostics.some(diagnostic =>
      [
        "testcenter_xml_variable_type_invalid",
        "testcenter_xml_variable_attribute_version_invalid"
      ].includes(diagnostic.code)
    ),
    false,
    JSON.stringify(version16UnitValidation.body.importJob.diagnostics)
  );
}
