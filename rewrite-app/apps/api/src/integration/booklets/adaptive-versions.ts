import assert from "node:assert/strict";
import type { BookletWorkspace } from "./workspace.js";
import type { SchemaExamples } from "./schema.js";

export async function checkAdaptiveVersions(
  workspace: BookletWorkspace,
  {
    validAdaptiveBookletXml,
    schemaValidUnorderedBookletXml,
    validUnitXml,
    maximumUnicodeVariableId
  }: SchemaExamples
): Promise<void> {
  const {
    tenantKey,
    createValidationWorkspace,
    requestJson,
    uploadOriginalAdaptiveUnitDependencies,
    uploadMinimalOriginalUnitDependencies
  } = workspace;
  for (const historicalAdaptiveCase of [
    {
      fileName: "booklet-valid-15-4-adaptive-states.xml",
      sourceDocument: validAdaptiveBookletXml.replace(
        "/17.6.0/definitions/",
        "/15.4.0/definitions/"
      ),
      expectedTimeMax: null
    },
    {
      fileName: "booklet-valid-16-3-fractional-time-max.xml",
      sourceDocument: validAdaptiveBookletXml
        .replace("/17.6.0/definitions/", "/16.3.0/definitions/")
        .replace(
          '<Show if="level" is="professional" />',
          '<TimeMax minutes="0.5" leave="allowed" />\n          <Show if="level" is="professional" />'
        ),
      expectedTimeMax: { minutes: 0.5, leave: "allowed" }
    }
  ] as const) {
    const validationWorkspaceKey = await createValidationWorkspace(
      historicalAdaptiveCase.fileName
    );
    await uploadOriginalAdaptiveUnitDependencies(
      tenantKey,
      validationWorkspaceKey
    );
    const sourcePackage = await requestJson<{
      sourcePackage: { sourcePackageId: string };
    }>(
      `/api/v1/tenants/${tenantKey}/workspaces/${validationWorkspaceKey}/source-packages`,
      {
        method: "POST",
        body: {
          fileName: historicalAdaptiveCase.fileName,
          mediaType: "application/xml",
          sourceDocument: historicalAdaptiveCase.sourceDocument
        }
      }
    );
    const importResult = await requestJson<{
      importJob: { status: string; diagnostics: Array<{ code: string }> };
      stagedContentRelease: {
        runtimeSnapshot: {
          bookletEntries: Array<{
            stateEntries?: Array<{ stateKey: string }>;
            testletEntries?: Array<{
              testletKey: string;
              restrictions?: {
                timeMax?: { minutes: number; leave: string };
              };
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
      `${historicalAdaptiveCase.fileName}: ${JSON.stringify(importResult.body.importJob.diagnostics)}`
    );
    assert.deepEqual(importResult.body.importJob.diagnostics, []);
    const booklet =
      importResult.body.stagedContentRelease?.runtimeSnapshot.bookletEntries[0];
    assert.deepEqual(
      booklet?.stateEntries?.map(state => state.stateKey),
      ["level", "bonus"],
      historicalAdaptiveCase.fileName
    );
    if (historicalAdaptiveCase.expectedTimeMax) {
      assert.deepEqual(
        booklet?.testletEntries?.find(
          testlet => testlet.testletKey === "stage1-professional"
        )?.restrictions?.timeMax,
        historicalAdaptiveCase.expectedTimeMax,
        historicalAdaptiveCase.fileName
      );
    }
  }

  const unorderedBookletFileName = "booklet-valid-unordered-root.xml";
  const unorderedBookletWorkspaceKey = await createValidationWorkspace(
    unorderedBookletFileName
  );
  await uploadMinimalOriginalUnitDependencies(
    tenantKey,
    unorderedBookletWorkspaceKey,
    ["UNIT.SAMPLE", "UNIT.SAMPLE-2"]
  );
  const unorderedBookletPackage = await requestJson<{
    sourcePackage: { sourcePackageId: string };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${unorderedBookletWorkspaceKey}/source-packages`,
    {
      method: "POST",
      body: {
        fileName: unorderedBookletFileName,
        mediaType: "application/xml",
        sourceDocument: schemaValidUnorderedBookletXml
      }
    }
  );
  assert.equal(unorderedBookletPackage.status, 201);
  const unorderedBookletImport = await requestJson<{
    importJob: { status: string; diagnostics: Array<{ code: string }> };
    stagedContentRelease: { contentReleaseId: string } | null;
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${unorderedBookletWorkspaceKey}/import-jobs`,
    {
      method: "POST",
      body: {
        sourcePackageId:
          unorderedBookletPackage.body.sourcePackage.sourcePackageId
      }
    }
  );
  assert.equal(
    unorderedBookletImport.body.importJob.status,
    "completed",
    JSON.stringify(unorderedBookletImport.body.importJob.diagnostics)
  );
  assert.deepEqual(unorderedBookletImport.body.importJob.diagnostics, []);
  assert.ok(unorderedBookletImport.body.stagedContentRelease);

  const unicodeFacetWorkspaceKey = await createValidationWorkspace(
    "unicode-schema-decimal-digits"
  );
  const unicodeStateKey = "level١";
  const unicodeOptionKey = "advanced٢";
  const unicodeVariableFormat = "custom-٣";
  await uploadOriginalAdaptiveUnitDependencies(
    tenantKey,
    unicodeFacetWorkspaceKey,
    validUnitXml.replace(
      'id="var1" type="string"',
      `id="${maximumUnicodeVariableId}" type="string" format="${unicodeVariableFormat}"`
    )
  );
  const unicodeBookletSourceDocument = validAdaptiveBookletXml
    .replace('id="level"', `id="${unicodeStateKey}"`)
    .replaceAll('if="level"', `if="${unicodeStateKey}"`)
    .replace('id="advanced"', `id="${unicodeOptionKey}"`)
    .replaceAll('is="advanced"', `is="${unicodeOptionKey}"`);
  const unicodeBookletPackage = await requestJson<{
    sourcePackage: { sourcePackageId: string };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${unicodeFacetWorkspaceKey}/source-packages`,
    {
      method: "POST",
      body: {
        fileName: "booklet-unicode-schema-digits.xml",
        mediaType: "application/xml",
        sourceDocument: unicodeBookletSourceDocument
      }
    }
  );
  assert.equal(unicodeBookletPackage.status, 201);
  const unicodeBookletImport = await requestJson<{
    importJob: { status: string; diagnostics: Array<{ code: string }> };
    stagedContentRelease: {
      contentReleaseId: string;
      runtimeSnapshot: {
        bookletEntries: Array<{
          bookletKey: string;
          stateEntries?: Array<{
            stateKey: string;
            options: Array<{ optionKey: string }>;
          }>;
        }>;
      };
    } | null;
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${unicodeFacetWorkspaceKey}/import-jobs`,
    {
      method: "POST",
      body: {
        sourcePackageId: unicodeBookletPackage.body.sourcePackage.sourcePackageId
      }
    }
  );
  assert.equal(
    unicodeBookletImport.body.importJob.status,
    "completed",
    JSON.stringify(unicodeBookletImport.body.importJob.diagnostics)
  );
  assert.deepEqual(unicodeBookletImport.body.importJob.diagnostics, []);
  const unicodeContentRelease = unicodeBookletImport.body.stagedContentRelease;
  assert.ok(unicodeContentRelease);
  const unicodeState = unicodeContentRelease.runtimeSnapshot.bookletEntries[0]
    ?.stateEntries?.find(state => state.stateKey === unicodeStateKey);
  assert.ok(unicodeState);
  assert.ok(
    unicodeState.options.some(option => option.optionKey === unicodeOptionKey)
  );
  const unicodeActivation = await requestJson(
    `/api/v1/tenants/${tenantKey}/workspaces/${unicodeFacetWorkspaceKey}/content-releases/${unicodeContentRelease.contentReleaseId}/activate`,
    { method: "POST", body: {} }
  );
  assert.equal(unicodeActivation.status, 200);
  const unicodeRosterImport = await requestJson<{
    items: Array<{
      loginKey: string;
      bookletStatePresets?: Record<string, Record<string, string>>;
      validFrom?: string | null;
      validTo?: string | null;
    }>;
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${unicodeFacetWorkspaceKey}/participant-roster`,
    {
      method: "POST",
      body: {
        rosterText: [
          '<?xml version="1.0" encoding="utf-8"?>',
          '<Testtakers xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:noNamespaceSchemaLocation="https://raw.githubusercontent.com/iqb-berlin/testcenter/17.6.0/definitions/vo_Testtakers.xsd">',
          "  <Metadata />",
          '  <Group id="unicode-digits" label="Unicode digits" validFrom="١/١/٢٠٣٠_٠:٠٠" validTo="٣١/١/٢٠٣٠ ٢٣:٥٩">',
          '    <Login mode="run-hot-return" name="unicode-digit-participant">',
          `      <Booklet state="${unicodeStateKey}:${unicodeOptionKey};bonus:yes">BOOKLET.SAMPLE-2</Booklet>`,
          "    </Login>",
          "  </Group>",
          "</Testtakers>"
        ].join("\n")
      }
    }
  );
  assert.equal(unicodeRosterImport.status, 201);
  const unicodeRosterEntry = unicodeRosterImport.body.items.find(
    item => item.loginKey === "unicode-digit-participant"
  );
  assert.equal(unicodeRosterEntry?.validFrom, "2029-12-31T23:00:00.000Z");
  assert.equal(unicodeRosterEntry?.validTo, "2030-01-31T22:59:00.000Z");
  assert.deepEqual(
    unicodeRosterEntry?.bookletStatePresets,
    {
      "BOOKLET.SAMPLE-2": {
        [unicodeStateKey]: unicodeOptionKey,
        bonus: "yes"
      }
    }
  );

  const emptyAdaptiveExpressionFileName =
    "booklet-valid-empty-adaptive-expression.xml";
  const emptyAdaptiveExpressionWorkspaceKey = await createValidationWorkspace(
    emptyAdaptiveExpressionFileName
  );
  await uploadOriginalAdaptiveUnitDependencies(
    tenantKey,
    emptyAdaptiveExpressionWorkspaceKey
  );
  const emptyAdaptiveExpressionSourceDocument = validAdaptiveBookletXml.replace(
    '<If><Value of="derived_var" from="decision-unit" /><Is greaterThan="99" /></If>',
    '<If><Value of="derived_var" from="decision-unit" /><Is /></If>'
  );
  const emptyAdaptiveExpressionPackage = await requestJson<{
    sourcePackage: { sourcePackageId: string };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${emptyAdaptiveExpressionWorkspaceKey}/source-packages`,
    {
      method: "POST",
      body: {
        fileName: emptyAdaptiveExpressionFileName,
        mediaType: "application/xml",
        sourceDocument: emptyAdaptiveExpressionSourceDocument
      }
    }
  );
  const emptyAdaptiveExpressionImport = await requestJson<{
    importJob: { status: string; diagnostics: Array<{ code: string }> };
    stagedContentRelease: {
      runtimeSnapshot: {
        bookletEntries: Array<{
          stateEntries?: Array<{
            stateKey: string;
            options: Array<{
              optionKey: string;
              conditions: unknown[];
            }>;
          }>;
        }>;
      };
    } | null;
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${emptyAdaptiveExpressionWorkspaceKey}/import-jobs`,
    {
      method: "POST",
      body: {
        sourcePackageId:
          emptyAdaptiveExpressionPackage.body.sourcePackage.sourcePackageId
      }
    }
  );
  assert.equal(
    emptyAdaptiveExpressionImport.body.importJob.status,
    "completed",
    JSON.stringify(emptyAdaptiveExpressionImport.body.importJob.diagnostics)
  );
  assert.deepEqual(
    emptyAdaptiveExpressionImport.body.importJob.diagnostics,
    []
  );
  const emptyAdaptiveExpressionOption =
    emptyAdaptiveExpressionImport.body.stagedContentRelease?.runtimeSnapshot
      .bookletEntries[0]?.stateEntries?.find(state => state.stateKey === "level")
      ?.options.find(option => option.optionKey === "advanced");
  assert.deepEqual(
    emptyAdaptiveExpressionOption?.conditions,
    [],
    "The Original parser drops an Is expression that declares no comparison."
  );
}
