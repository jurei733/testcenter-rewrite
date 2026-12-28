import assert from "node:assert/strict";
import { makeSchemaFacetCases } from "./schema-facets.js";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { originalTestcenterCorpusRoot } from "../fixtures/corpus.js";
import type { BookletWorkspace } from "./workspace.js";
import type { BookletDocuments } from "./schema-fallback.js";

export async function checkSchemaFacets(
  workspace: BookletWorkspace,
  { validBookletXml, schemaLessBookletXml }: BookletDocuments
) {
  const {
    tenantKey,
    createValidationWorkspace,
    requestJson,
    uploadOriginalAdaptiveUnitDependencies,
    uploadMinimalOriginalUnitDependencies
  } = workspace;
  const validUnitXml = readFileSync(
    resolve(originalTestcenterCorpusRoot, "units/Unit2.xml"),
    "utf8"
  );
  const validW3idBookletXml = readFileSync(
    resolve(
      originalTestcenterCorpusRoot,
      "booklets/system-test/CY_Bklt_BkltConfig_19.xml"
    ),
    "utf8"
  );
  const validSystemCheckXml = readFileSync(
    resolve(originalTestcenterCorpusRoot, "system-checks/SysCheck.xml"),
    "utf8"
  );
  const validAdaptiveBookletXml = readFileSync(
    resolve(originalTestcenterCorpusRoot, "booklets/Booklet2.xml"),
    "utf8"
  );
  const validLegacyBookletXml = readFileSync(
    resolve(originalTestcenterCorpusRoot, "booklets/Booklet_sameBookletID.xml"),
    "utf8"
  );
  const version133CustomTextBookletXml = validLegacyBookletXml
    .replace("/14.3.0/definitions/", "/13.3.0/definitions/")
    .replace(
      "  <BookletConfig>",
      '  <CustomTexts><CustomText key="legacyText">Legacy text</CustomText></CustomTexts>\n\n  <BookletConfig>'
    );
  const version133CustomTextWorkspaceKey = await createValidationWorkspace(
    "booklet-13-3-custom-texts.xml"
  );
  await uploadMinimalOriginalUnitDependencies(
    tenantKey,
    version133CustomTextWorkspaceKey,
    ["UNIT.SAMPLE", "UNIT.SAMPLE-2"]
  );
  const version133CustomTextPackage = await requestJson<{
    sourcePackage: { sourcePackageId: string };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${version133CustomTextWorkspaceKey}/source-packages`,
    {
      method: "POST",
      body: {
        fileName: "booklet-13-3-custom-texts.xml",
        mediaType: "application/xml",
        sourceDocument: version133CustomTextBookletXml
      }
    }
  );
  assert.equal(version133CustomTextPackage.status, 201);
  const version133CustomTextImport = await requestJson<{
    importJob: { status: string; diagnostics: Array<{ code: string }> };
    stagedContentRelease: {
      runtimeSnapshot: {
        bookletEntries: Array<{ customTexts?: Record<string, string> }>;
      };
    } | null;
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${version133CustomTextWorkspaceKey}/import-jobs`,
    {
      method: "POST",
      body: {
        sourcePackageId:
          version133CustomTextPackage.body.sourcePackage.sourcePackageId
      }
    }
  );
  assert.equal(
    version133CustomTextImport.body.importJob.status,
    "completed",
    JSON.stringify(version133CustomTextImport.body.importJob.diagnostics)
  );
  assert.deepEqual(version133CustomTextImport.body.importJob.diagnostics, []);
  assert.deepEqual(
    version133CustomTextImport.body.stagedContentRelease?.runtimeSnapshot
      .bookletEntries[0]?.customTexts,
    { legacyText: "Legacy text" }
  );
  const maximumUnicodeVariableId = "🧪".repeat(50);
  const schemaValidUnorderedBookletXml = validBookletXml.replace(
    /(\s*<Metadata>[\s\S]*?<\/Metadata>)(\s*<BookletConfig>[\s\S]*?<\/BookletConfig>)/,
    "$2$1"
  );
  const emptyLabelWorkspaceKey = await createValidationWorkspace(
    "schema-valid-empty-display-labels"
  );
  await uploadOriginalAdaptiveUnitDependencies(
    tenantKey,
    emptyLabelWorkspaceKey,
    validUnitXml.replace("<Label>A sample unit</Label>", "<Label />")
  );
  const emptyLabelBookletPackage = await requestJson<{
    sourcePackage: { sourcePackageId: string };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${emptyLabelWorkspaceKey}/source-packages`,
    {
      method: "POST",
      body: {
        fileName: "booklet-empty-display-labels.xml",
        mediaType: "application/xml",
        sourceDocument: validAdaptiveBookletXml
          .replace("<Label>Adaptive Booklet</Label>", "<Label />")
          .replace('label="Decision Unit"', 'label=""')
      }
    }
  );
  assert.equal(emptyLabelBookletPackage.status, 201);
  const emptyLabelBookletImport = await requestJson<{
    importJob: { status: string; diagnostics: Array<{ code: string }> };
    stagedContentRelease: {
      runtimeSnapshot: {
        bookletEntries: Array<{
          displayLabel: string;
          unitEntries: Array<{ unitKey: string; displayLabel: string }>;
        }>;
      };
    } | null;
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${emptyLabelWorkspaceKey}/import-jobs`,
    {
      method: "POST",
      body: {
        sourcePackageId:
          emptyLabelBookletPackage.body.sourcePackage.sourcePackageId
      }
    }
  );
  assert.equal(
    emptyLabelBookletImport.body.importJob.status,
    "completed",
    JSON.stringify(emptyLabelBookletImport.body.importJob.diagnostics)
  );
  assert.deepEqual(emptyLabelBookletImport.body.importJob.diagnostics, []);
  const emptyLabelBooklet =
    emptyLabelBookletImport.body.stagedContentRelease?.runtimeSnapshot
      .bookletEntries[0];
  assert.equal(emptyLabelBooklet?.displayLabel, "");
  assert.equal(
    emptyLabelBooklet?.unitEntries.find(
      unit => unit.unitKey === "decision-unit"
    )?.displayLabel,
    ""
  );

  const emptySystemCheckLabelWorkspaceKey = await createValidationWorkspace(
    "schema-valid-empty-system-check-label"
  );
  await uploadMinimalOriginalUnitDependencies(
    tenantKey,
    emptySystemCheckLabelWorkspaceKey,
    ["UNIT.SAMPLE"]
  );
  const emptySystemCheckLabelPackage = await requestJson<{
    sourcePackage: { sourcePackageId: string };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${emptySystemCheckLabelWorkspaceKey}/source-packages`,
    {
      method: "POST",
      body: {
        fileName: "syscheck-empty-display-label.xml",
        mediaType: "application/xml",
        sourceDocument: validSystemCheckXml.replace(
          "<Label>System-Check Beispiel</Label>",
          "<Label />"
        )
      }
    }
  );
  assert.equal(emptySystemCheckLabelPackage.status, 201);
  const emptySystemCheckLabelImport = await requestJson<{
    importJob: { status: string; diagnostics: Array<{ code: string }> };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${emptySystemCheckLabelWorkspaceKey}/import-jobs`,
    {
      method: "POST",
      body: {
        sourcePackageId:
          emptySystemCheckLabelPackage.body.sourcePackage.sourcePackageId
      }
    }
  );
  assert.equal(
    emptySystemCheckLabelImport.body.importJob.status,
    "completed",
    JSON.stringify(emptySystemCheckLabelImport.body.importJob.diagnostics)
  );
  assert.deepEqual(emptySystemCheckLabelImport.body.importJob.diagnostics, []);

  const emptyRosterGroupLabel = await requestJson<{
    importedCount: number;
    operationalLoginCandidates: Array<{ loginKey: string; groupKey: string }>;
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${emptySystemCheckLabelWorkspaceKey}/participant-roster`,
    {
      method: "POST",
      body: {
        rosterText: [
          '<?xml version="1.0" encoding="utf-8"?>',
          '<Testtakers xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:noNamespaceSchemaLocation="https://raw.githubusercontent.com/iqb-berlin/testcenter/17.6.0/definitions/vo_Testtakers.xsd">',
          "  <Metadata />",
          '  <Group id="empty-label-group" label="">',
          '    <Login mode="monitor-group" name="empty-label-monitor" />',
          "  </Group>",
          "</Testtakers>"
        ].join("\n")
      }
    }
  );
  assert.equal(emptyRosterGroupLabel.status, 201);
  assert.equal(emptyRosterGroupLabel.body.importedCount, 0);
  assert.equal(emptyRosterGroupLabel.body.operationalLoginCandidates.length, 1);
  assert.equal(
    emptyRosterGroupLabel.body.operationalLoginCandidates[0]?.loginKey,
    "empty-label-monitor"
  );
  assert.equal(
    emptyRosterGroupLabel.body.operationalLoginCandidates[0]?.groupKey,
    "empty-label-group"
  );
  const invalidAdaptiveStatusAggregateXml = validAdaptiveBookletXml
    .replace(
      '<Value of="var3" from="decision-unit" />',
      '<Status of="var3" from="decision-unit" />'
    )
    .replace(
      '<Value of="var4" from="decision-unit" />',
      '<Status of="var4" from="decision-unit" />'
    )
    .replace(
      '<Value of="var5" from="decision-unit" />',
      '<Status of="var5" from="decision-unit" />'
    );
  const schemaFacetCases = makeSchemaFacetCases({
    validBookletXml,
    validW3idBookletXml,
    validUnitXml,
    validSystemCheckXml,
    schemaLessBookletXml,
    validAdaptiveBookletXml,
    validLegacyBookletXml,
    invalidAdaptiveStatusAggregateXml,
    maximumUnicodeVariableId
  });
  for (const facetCase of schemaFacetCases) {
    const validationWorkspaceKey = await createValidationWorkspace(
      facetCase.fileName
    );
    const sourcePackage = await requestJson<{
      sourcePackage: { sourcePackageId: string };
    }>(`/api/v1/tenants/${tenantKey}/workspaces/${validationWorkspaceKey}/source-packages`, {
      method: "POST",
      body: {
        fileName: facetCase.fileName,
        mediaType: "application/xml",
        sourceDocument: facetCase.sourceDocument
      }
    });
    const importResult = await requestJson<{
      importJob: { status: string; diagnostics: Array<{ code: string }> };
      stagedContentRelease: null;
    }>(`/api/v1/tenants/${tenantKey}/workspaces/${validationWorkspaceKey}/import-jobs`, {
      method: "POST",
      body: { sourcePackageId: sourcePackage.body.sourcePackage.sourcePackageId }
    });
    assert.equal(importResult.body.importJob.status, "failed", facetCase.fileName);
    assert.ok(
      importResult.body.importJob.diagnostics.some(
        diagnostic => diagnostic.code === facetCase.diagnosticCode
      ),
      facetCase.fileName
    );
    if (facetCase.forbiddenDiagnosticCode) {
      assert.ok(
        importResult.body.importJob.diagnostics.every(
          diagnostic => diagnostic.code !== facetCase.forbiddenDiagnosticCode
        ),
        facetCase.fileName
      );
    }
    assert.equal(importResult.body.stagedContentRelease, null);
  }

  return {
    validUnitXml,
    validAdaptiveBookletXml,
    schemaValidUnorderedBookletXml,
    maximumUnicodeVariableId,
    validSystemCheckXml,
    invalidAdaptiveStatusAggregateXml
  };
}

export type SchemaExamples = Awaited<ReturnType<typeof checkSchemaFacets>>;
