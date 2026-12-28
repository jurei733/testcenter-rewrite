import assert from "node:assert/strict";
import type { IntegrationHttp } from "../http.js";

export async function checkXmlAliases(
  { requestJson }: Pick<IntegrationHttp, "requestJson">
): Promise<void> {
  const tenantKey = "integration-tenant-xml-aliases";
  const workspaceKey = "integration-workspace-xml-aliases";

  await requestJson("/api/v1/platform/tenants", {
    method: "POST",
    body: { tenantKey, displayName: tenantKey }
  });
  await requestJson(`/api/v1/tenants/${tenantKey}/workspaces`, {
    method: "POST",
    body: { workspaceKey, displayName: workspaceKey }
  });

  const sourcePackage = await requestJson<{
    sourcePackage: { sourcePackageId: string };
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages`, {
    method: "POST",
    body: {
      fileName: "testcenter-style.imsmanifest",
      mediaType: "application/octet-stream",
      sourceDocument: `
        <assessment xmlns:tc="https://example.testcenter.local/schema">
          <tc:test tc:identifier="test:wrapper">
            <tc:testlet tc:key="booklet:alias">
              <tc:title>Alias<em marker=">">Booklet</em><![CDATA[<literal>]]>&amp; &quot;title&quot; &apos;name&apos; &#65; &#x03A9; Book<!--metadata-->let</tc:title>
              <tc:unitRef tc:ref="unit-alpha" tc:label="Alpha Unit" />
              <unitDefinition alias="unit-beta" displayName="Beta Unit" />
              <tc:item code="unit-beta" label="Duplicate Beta Unit" />
              <item href="unit-gamma" />
            </tc:testlet>
            <tc:assessmentTest tc:identifier="booklet:qti" tc:title="QTI Booklet">
              <tc:assessmentItemRef tc:identifier="unit-reading" tc:title="Reading Unit" />
              <tc:assessmentItemRef tc:identifierref="unit-listening" tc:title="Listening Unit" />
              <item-ref identifier="unit-speaking">
                <title>Speaking Unit</title>
              </item-ref>
              <item-ref identifier="unit-writing" title="Writing Unit" />
            </tc:assessmentTest>
          </tc:test>
        </assessment>
      `
    }
  });

  const importResult = await requestJson<{
    importJob: { status: string; diagnostics: Array<{ code: string }> };
    stagedContentRelease: { contentReleaseId: string } | null;
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/import-jobs`, {
    method: "POST",
    body: {
      sourcePackageId: sourcePackage.body.sourcePackage.sourcePackageId
    }
  });

  assert.equal(importResult.status, 201);
  assert.equal(importResult.body.importJob.status, "completed");
  assert.deepEqual(importResult.body.importJob.diagnostics, []);
  assert.ok(importResult.body.stagedContentRelease?.contentReleaseId);

  const contentRelease = await requestJson<{
    contentReleaseDetail: {
      contentRelease: {
        runtimeSnapshot: {
          bookletEntries: Array<{
            bookletKey: string;
            displayLabel: string;
            unitEntries: Array<{ unitKey: string; displayLabel: string }>;
          }>;
        };
      };
    };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/content-releases/${importResult.body.stagedContentRelease.contentReleaseId}`
  );

  assert.equal(contentRelease.status, 200);
  assert.deepEqual(
    contentRelease.body.contentReleaseDetail.contentRelease.runtimeSnapshot,
    {
      bookletEntries: [
        {
          bookletKey: "booklet:alias",
          displayLabel: "Alias Booklet <literal>& \"title\" 'name' &#65; &#x03A9; Book let",
          unitEntries: [
            { unitKey: "unit-alpha", displayLabel: "Alpha Unit" },
            { unitKey: "unit-beta", displayLabel: "Beta Unit" },
            { unitKey: "unit-gamma", displayLabel: "Unit unit gamma" }
          ]
        },
        {
          bookletKey: "booklet:qti",
          displayLabel: "QTI Booklet",
          unitEntries: [
            { unitKey: "unit-reading", displayLabel: "Reading Unit" },
            { unitKey: "unit-listening", displayLabel: "Listening Unit" },
            { unitKey: "unit-speaking", displayLabel: "Speaking Unit" },
            { unitKey: "unit-writing", displayLabel: "Writing Unit" }
          ]
        }
      ]
    }
  );
}

export async function checkUnitAliases(
  { requestJson }: Pick<IntegrationHttp, "requestJson">
): Promise<void> {
  const tenantKey = "integration-tenant-testcenter-aliases";
  const workspaceKey = "integration-workspace-testcenter-aliases";

  await requestJson("/api/v1/platform/tenants", {
    method: "POST",
    body: { tenantKey, displayName: tenantKey }
  });
  await requestJson(`/api/v1/tenants/${tenantKey}/workspaces`, {
    method: "POST",
    body: { workspaceKey, displayName: workspaceKey }
  });

  const sourcePackage = await requestJson<{
    sourcePackage: { sourcePackageId: string };
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages`, {
    method: "POST",
    body: {
      fileName: "Booklet.xml",
      mediaType: "application/xml",
      sourceDocument: `
        <Booklet>
          <Metadata>
            <Id>BOOKLET.SAMPLE-1</Id>
            <Label>Sample booklet</Label>
            <Description>This a sample booklet for testing/development/showcase purposes.</Description>
          </Metadata>
          <Units>
            <Unit id="UNIT.SAMPLE" label="A Sample Unit to demonstrate the SamplePlayer2" labelshort="Sample Unit" />
            <Testlet id="a_testlet_with_restrictions" label="First Block">
              <Unit id="UNIT.SAMPLE-2" label="A very Simple Sample Unit" labelshort="2nd Sample Unit" />
            </Testlet>
            <Testlet id="another_testlet" label="Second Block">
              <Unit id="UNIT.SAMPLE" label="Sample Unit again, with Alias" labelshort="Sample Unit Again" alias="an_alias" />
            </Testlet>
            <Unit id="UNIT.INLINE" label="Inline definition unit">
              <Definition><![CDATA[
                <section>Loaded direct Testcenter definition payload.</section>
              ]]></Definition>
            </Unit>
          </Units>
        </Booklet>
      `
    }
  });

  const importResult = await requestJson<{
    importJob: { status: string; diagnostics: Array<{ code: string }> };
    stagedContentRelease: { contentReleaseId: string } | null;
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/import-jobs`, {
    method: "POST",
    body: {
      sourcePackageId: sourcePackage.body.sourcePackage.sourcePackageId
    }
  });

  assert.equal(importResult.status, 201);
  assert.equal(importResult.body.importJob.status, "completed");
  assert.deepEqual(importResult.body.importJob.diagnostics, []);
  assert.ok(importResult.body.stagedContentRelease?.contentReleaseId);

  const contentRelease = await requestJson<{
    contentReleaseDetail: {
      contentRelease: {
        runtimeSnapshot: {
          bookletEntries: Array<{
            bookletKey: string;
            displayLabel: string;
            unitEntries: Array<{
              unitKey: string;
              displayLabel: string;
              shortLabel?: string;
              content?: string;
            }>;
          }>;
        };
      };
    };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/content-releases/${importResult.body.stagedContentRelease.contentReleaseId}`
  );

  assert.equal(contentRelease.status, 200);
  assert.deepEqual(
    contentRelease.body.contentReleaseDetail.contentRelease.runtimeSnapshot,
    {
      bookletEntries: [
        {
          bookletKey: "BOOKLET.SAMPLE-1",
          displayLabel: "Sample booklet",
          testletEntries: [
            {
              testletKey: "a_testlet_with_restrictions",
              displayLabel: "First Block",
              parentTestletKey: null
            },
            {
              testletKey: "another_testlet",
              displayLabel: "Second Block",
              parentTestletKey: null
            }
          ],
          unitEntries: [
            {
              unitKey: "UNIT.SAMPLE",
              displayLabel: "A Sample Unit to demonstrate the SamplePlayer2",
              shortLabel: "Sample Unit"
            },
            {
              unitKey: "UNIT.SAMPLE-2",
              displayLabel: "A very Simple Sample Unit",
              shortLabel: "2nd Sample Unit",
              testletPath: ["a_testlet_with_restrictions"]
            },
            {
              unitKey: "an_alias",
              originalUnitId: "UNIT.SAMPLE",
              displayLabel: "Sample Unit again, with Alias",
              shortLabel: "Sample Unit Again",
              testletPath: ["another_testlet"]
            },
            {
              unitKey: "UNIT.INLINE",
              displayLabel: "Inline definition unit",
              content: "Loaded direct Testcenter definition payload."
            }
          ]
        }
      ]
    }
  );
}

export async function checkXmlAssessmentSections(
  { requestJson }: Pick<IntegrationHttp, "requestJson">
): Promise<void> {
  const tenantKey = "integration-tenant-qti-sections";
  const workspaceKey = "integration-workspace-qti-sections";

  await requestJson("/api/v1/platform/tenants", {
    method: "POST",
    body: { tenantKey, displayName: tenantKey }
  });
  await requestJson(`/api/v1/tenants/${tenantKey}/workspaces`, {
    method: "POST",
    body: { workspaceKey, displayName: workspaceKey }
  });

  const sourcePackage = await requestJson<{
    sourcePackage: { sourcePackageId: string };
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages`, {
    method: "POST",
    body: {
      fileName: "qti-assessment-section.xml",
      mediaType: "application/xml",
      sourceDocument: `
        <assessmentTest identifier="test:qti-sections" title="QTI Section Test">
          <testPart identifier="part-1">
            <assessmentSection>
              <identifier>section:reading</identifier>
              <title>Reading Section</title>
              <assessmentItemRef identifier="unit-reading-a" title="Reading Item A" />
              <assessmentItemRef title="Reading Item B">
                <identifier>unit-reading-b</identifier>
                <body><![CDATA[<p>Read the passage and answer the question.</p>]]></body>
              </assessmentItemRef>
              <assessmentItem identifier="unit-reading-c">
                <title>Reading Item C</title>
                <itemBody>Use the embedded item body.</itemBody>
              </assessmentItem>
            </assessmentSection>
          </testPart>
        </assessmentTest>
      `
    }
  });

  const importResult = await requestJson<{
    importJob: { status: string; diagnostics: Array<{ code: string }> };
    stagedContentRelease: { contentReleaseId: string } | null;
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/import-jobs`, {
    method: "POST",
    body: {
      sourcePackageId: sourcePackage.body.sourcePackage.sourcePackageId
    }
  });

  assert.equal(importResult.status, 201);
  assert.equal(importResult.body.importJob.status, "completed");
  assert.deepEqual(importResult.body.importJob.diagnostics, []);
  assert.ok(importResult.body.stagedContentRelease?.contentReleaseId);

  const contentRelease = await requestJson<{
    contentReleaseDetail: {
      contentRelease: {
        runtimeSnapshot: {
          bookletEntries: Array<{
            bookletKey: string;
            displayLabel: string;
            unitEntries: Array<{ unitKey: string; displayLabel: string }>;
          }>;
        };
      };
    };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/content-releases/${importResult.body.stagedContentRelease.contentReleaseId}`
  );

  assert.equal(contentRelease.status, 200);
  assert.deepEqual(
    contentRelease.body.contentReleaseDetail.contentRelease.runtimeSnapshot,
    {
      bookletEntries: [
        {
          bookletKey: "section:reading",
          displayLabel: "Reading Section",
          unitEntries: [
            { unitKey: "unit-reading-a", displayLabel: "Reading Item A" },
            {
              unitKey: "unit-reading-b",
              displayLabel: "Reading Item B",
              content: "Read the passage and answer the question."
            },
            {
              unitKey: "unit-reading-c",
              displayLabel: "Reading Item C",
              content: "Use the embedded item body."
            }
          ]
        }
      ]
    }
  );
}

export async function checkImsOrganizationItems(
  { requestJson }: Pick<IntegrationHttp, "requestJson">
): Promise<void> {
  const tenantKey = "integration-tenant-ims-organization";
  const workspaceKey = "integration-workspace-ims-organization";

  await requestJson("/api/v1/platform/tenants", {
    method: "POST",
    body: { tenantKey, displayName: tenantKey }
  });
  await requestJson(`/api/v1/tenants/${tenantKey}/workspaces`, {
    method: "POST",
    body: { workspaceKey, displayName: workspaceKey }
  });

  const sourcePackage = await requestJson<{
    sourcePackage: { sourcePackageId: string };
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages`, {
    method: "POST",
    body: {
      fileName: "imsmanifest.xml",
      mediaType: "application/xml",
      sourceDocument: `
        <manifest xmlns="http://www.imsglobal.org/xsd/imscp_v1p1">
          <organizations default="ORG-1">
            <organization identifier="ORG-1">
              <item identifier="BOOKLET-ITEM" identifierref="RES-BOOKLET-A">
                <title>Booklet A</title>
                <item identifier="UNIT-ITEM-1" identifierref="RES-UNIT-1">
                  <title>Item One</title>
                </item>
                <item identifier="UNIT-ITEM-2" identifierref="RES-UNIT-2" />
              </item>
            </organization>
          </organizations>
          <resources>
            <resource identifier="RES-BOOKLET-A" type="imsqti_test_xmlv2p1" href="booklets/booklet-a.xml" />
            <resource identifier="RES-UNIT-1" type="imsqti_item_xmlv2p1" href="units/unit-1.xml" />
            <resource identifier="RES-UNIT-2" type="imsqti_item_xmlv2p1" title="Item Two">
              <file href="units/unit-2.xml" />
            </resource>
          </resources>
        </manifest>
      `
    }
  });

  const importResult = await requestJson<{
    importJob: { status: string; diagnostics: Array<{ code: string }> };
    stagedContentRelease: { contentReleaseId: string } | null;
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/import-jobs`, {
    method: "POST",
    body: {
      sourcePackageId: sourcePackage.body.sourcePackage.sourcePackageId
    }
  });

  assert.equal(importResult.status, 201);
  assert.equal(importResult.body.importJob.status, "completed");
  assert.deepEqual(importResult.body.importJob.diagnostics, []);
  assert.ok(importResult.body.stagedContentRelease?.contentReleaseId);

  const contentRelease = await requestJson<{
    contentReleaseDetail: {
      contentRelease: {
        runtimeSnapshot: {
          bookletEntries: Array<{
            bookletKey: string;
            displayLabel: string;
            unitEntries: Array<{ unitKey: string; displayLabel: string }>;
          }>;
        };
      };
    };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/content-releases/${importResult.body.stagedContentRelease.contentReleaseId}`
  );

  assert.equal(contentRelease.status, 200);
  assert.deepEqual(
    contentRelease.body.contentReleaseDetail.contentRelease.runtimeSnapshot,
    {
      bookletEntries: [
        {
          bookletKey: "booklets/booklet-a.xml",
          displayLabel: "Booklet A",
          unitEntries: [
            { unitKey: "units/unit-1.xml", displayLabel: "Item One" },
            { unitKey: "units/unit-2.xml", displayLabel: "Item Two" }
          ]
        }
      ]
    }
  );
}

export async function checkXmlDefaultOrganization(
  { requestJson }: Pick<IntegrationHttp, "requestJson">
): Promise<void> {
  const tenantKey = "integration-tenant-ims-default-organization";
  const workspaceKey = "integration-workspace-ims-default-organization";

  await requestJson("/api/v1/platform/tenants", {
    method: "POST",
    body: { tenantKey, displayName: tenantKey }
  });
  await requestJson(`/api/v1/tenants/${tenantKey}/workspaces`, {
    method: "POST",
    body: { workspaceKey, displayName: workspaceKey }
  });

  const sourcePackage = await requestJson<{
    sourcePackage: { sourcePackageId: string };
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages`, {
    method: "POST",
    body: {
      fileName: "imsmanifest-default-organization.xml",
      mediaType: "application/xml",
      sourceDocument: `
        <manifest xmlns="http://www.imsglobal.org/xsd/imscp_v1p1">
          <organizations default="ORG-DEFAULT">
            <organization identifier="ORG-DISTRACTOR">
              <item identifierref="RES-BOOKLET-DISTRACTOR">
                <title>Distractor Booklet</title>
                <item identifierref="RES-UNIT-DISTRACTOR" />
              </item>
            </organization>
            <organization identifier="ORG-DEFAULT">
              <item identifierref="RES-BOOKLET-DEFAULT">
                <title>Default Booklet</title>
                <item identifierref="RES-UNIT-DEFAULT">
                  <title>Default Unit</title>
                </item>
              </item>
            </organization>
          </organizations>
          <resources>
            <resource identifier="RES-BOOKLET-DISTRACTOR" href="booklets/distractor.xml" />
            <resource identifier="RES-UNIT-DISTRACTOR" href="items/distractor.xml" />
            <resource identifier="RES-BOOKLET-DEFAULT" href="booklets/default.xml" />
            <resource identifier="RES-UNIT-DEFAULT" href="items/default.xml" />
          </resources>
        </manifest>
      `
    }
  });

  const importResult = await requestJson<{
    importJob: { status: string; diagnostics: Array<{ code: string }> };
    stagedContentRelease: { contentReleaseId: string } | null;
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/import-jobs`, {
    method: "POST",
    body: {
      sourcePackageId: sourcePackage.body.sourcePackage.sourcePackageId
    }
  });

  assert.equal(importResult.status, 201);
  assert.equal(importResult.body.importJob.status, "completed");
  assert.deepEqual(importResult.body.importJob.diagnostics, []);
  assert.ok(importResult.body.stagedContentRelease?.contentReleaseId);

  const contentRelease = await requestJson<{
    contentReleaseDetail: {
      contentRelease: {
        runtimeSnapshot: {
          bookletEntries: Array<{
            bookletKey: string;
            displayLabel: string;
            unitEntries: Array<{ unitKey: string; displayLabel: string }>;
          }>;
        };
      };
    };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/content-releases/${importResult.body.stagedContentRelease.contentReleaseId}`
  );

  assert.equal(contentRelease.status, 200);
  assert.deepEqual(
    contentRelease.body.contentReleaseDetail.contentRelease.runtimeSnapshot,
    {
      bookletEntries: [
        {
          bookletKey: "booklets/default.xml",
          displayLabel: "Default Booklet",
          unitEntries: [
            { unitKey: "items/default.xml", displayLabel: "Default Unit" }
          ]
        }
      ]
    }
  );
}

export async function checkManifestMediaType(
  { requestJson }: Pick<IntegrationHttp, "requestJson">
): Promise<void> {
  const tenantKey = "integration-tenant-package-sniffing";
  const workspaceKey = "integration-workspace-package-sniffing";

  await requestJson("/api/v1/platform/tenants", {
    method: "POST",
    body: { tenantKey, displayName: tenantKey }
  });
  await requestJson(`/api/v1/tenants/${tenantKey}/workspaces`, {
    method: "POST",
    body: { workspaceKey, displayName: workspaceKey }
  });

  const sourcePackage = await requestJson<{
    sourcePackage: { sourcePackageId: string };
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages`, {
    method: "POST",
    body: {
      fileName: "testcenter-export.zip",
      mediaType: "application/zip",
      sourceDocument: `
        <manifest xmlns="http://www.imsglobal.org/xsd/imscp_v1p1">
          <organizations default="ORG-1">
            <organization identifier="ORG-1">
              <item identifier="BOOKLET-ITEM" identifierref="RES-BOOKLET">
                <title>Sniffed Booklet</title>
                <item identifier="UNIT-ITEM" identifierref="RES-UNIT">
                  <title>Sniffed Unit</title>
                </item>
              </item>
            </organization>
          </organizations>
          <resources>
            <resource identifier="RES-BOOKLET" type="imsqti_test_xmlv2p1" href="booklets/sniffed.xml" />
            <resource identifier="RES-UNIT" type="imsqti_item_xmlv2p1" href="units/sniffed-item.xml" />
          </resources>
        </manifest>
      `
    }
  });

  const importResult = await requestJson<{
    importJob: { status: string; diagnostics: Array<{ code: string }> };
    stagedContentRelease: { contentReleaseId: string } | null;
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/import-jobs`, {
    method: "POST",
    body: {
      sourcePackageId: sourcePackage.body.sourcePackage.sourcePackageId
    }
  });

  assert.equal(importResult.status, 201);
  assert.equal(importResult.body.importJob.status, "completed");
  assert.deepEqual(importResult.body.importJob.diagnostics, []);
  assert.ok(importResult.body.stagedContentRelease?.contentReleaseId);

  const contentRelease = await requestJson<{
    contentReleaseDetail: {
      contentRelease: {
        runtimeSnapshot: {
          bookletEntries: Array<{
            bookletKey: string;
            displayLabel: string;
            unitEntries: Array<{ unitKey: string; displayLabel: string }>;
          }>;
        };
      };
    };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/content-releases/${importResult.body.stagedContentRelease.contentReleaseId}`
  );

  assert.equal(contentRelease.status, 200);
  assert.deepEqual(
    contentRelease.body.contentReleaseDetail.contentRelease.runtimeSnapshot,
    {
      bookletEntries: [
        {
          bookletKey: "booklets/sniffed.xml",
          displayLabel: "Sniffed Booklet",
          unitEntries: [
            { unitKey: "units/sniffed-item.xml", displayLabel: "Sniffed Unit" }
          ]
        }
      ]
    }
  );
}
