import assert from "node:assert/strict";
import { createZipBase64 } from "../fixtures/zip.js";
import type { IntegrationHttp } from "../http.js";

export async function checkZipUriComposition(
  { requestJson }: Pick<IntegrationHttp, "requestJson">
): Promise<void> {
  const tenantKey = "integration-tenant-zip-xml-base";
  const workspaceKey = "integration-workspace-zip-xml-base";

  await requestJson("/api/v1/platform/tenants", {
    method: "POST",
    body: { tenantKey, displayName: tenantKey }
  });
  await requestJson(`/api/v1/tenants/${tenantKey}/workspaces`, {
    method: "POST",
    body: { workspaceKey, displayName: workspaceKey }
  });

  const zipPayload = createZipBase64([
    {
      fileName: "export/imsmanifest.xml",
      content: `
        <manifest xmlns="http://www.imsglobal.org/xsd/imscp_v1p1" xml:base="content/">
          <organizations default="ORG-ZIP-BASE">
            <organization identifier="ORG-ZIP-BASE">
              <item identifierref="RES-ZIP-BASE-BOOKLET">
                <title>ZIP Base Booklet</title>
                <item identifierref="RES-ZIP-BASE-UNIT">
                  <title>ZIP Base Unit</title>
                </item>
              </item>
            </organization>
          </organizations>
          <resources xml:base="assessments/">
            <resource identifier="RES-ZIP-BASE-BOOKLET" xml:base="booklets/" href="zip-base-booklet.xml" />
            <resource identifier="RES-ZIP-BASE-UNIT" xml:base="items/">
              <file xml:base="forms/" href="../zip%20base%20%C3%BCnit.xml#entry" />
            </resource>
          </resources>
        </manifest>
      `
    },
    {
      fileName: "export/content/assessments/items/zip base ünit.xml",
      content: `
        <assessmentItem>
          <title>ZIP Base Unit Description</title>
          <itemBody>
            <p>Use xml base paths to find this unit.</p>
          </itemBody>
        </assessmentItem>
      `
    }
  ]);

  const sourcePackage = await requestJson<{
    sourcePackage: { sourcePackageId: string };
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages`, {
    method: "POST",
    body: {
      fileName: "testcenter-zip-xml-base-export.zip",
      mediaType: "application/zip",
      sourceDocument: `data:application/zip;base64,${zipPayload}`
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
              description?: string;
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
          bookletKey: "content/assessments/booklets/zip-base-booklet.xml",
          displayLabel: "ZIP Base Booklet",
          unitEntries: [
            {
              unitKey: "content/assessments/items/zip base ünit.xml",
              displayLabel: "ZIP Base Unit",
              description: "ZIP Base Unit Description",
              content: "Use xml base paths to find this unit."
            }
          ]
        }
      ]
    }
  );
}

export async function checkZipDependencyContent(
  { requestJson }: Pick<IntegrationHttp, "requestJson">
): Promise<void> {
  const tenantKey = "integration-tenant-zip-dependency-content";
  const workspaceKey = "integration-workspace-zip-dependency-content";

  await requestJson("/api/v1/platform/tenants", {
    method: "POST",
    body: { tenantKey, displayName: tenantKey }
  });
  await requestJson(`/api/v1/tenants/${tenantKey}/workspaces`, {
    method: "POST",
    body: { workspaceKey, displayName: workspaceKey }
  });

  const zipPayload = createZipBase64([
    {
      fileName: "export/imsmanifest.xml",
      content: `
        <manifest xmlns="http://www.imsglobal.org/xsd/imscp_v1p1">
          <organizations default="ORG-ZIP-DEPENDENCY">
            <organization identifier="ORG-ZIP-DEPENDENCY">
              <item identifierref="RES-ZIP-DEPENDENCY-BOOKLET">
                <title>ZIP Dependency Booklet</title>
                <item identifierref="RES-ZIP-DEPENDENCY-UNIT">
                  <title>ZIP Dependency Unit</title>
                </item>
              </item>
            </organization>
          </organizations>
          <resources>
            <resource identifier="RES-ZIP-DEPENDENCY-BOOKLET" href="booklets/dependency-booklet.xml" />
            <resource identifier="RES-ZIP-DEPENDENCY-UNIT" href="units/dependency-wrapper.xml">
              <dependency identifierref="RES-ZIP-DEPENDENCY-SECTION" />
            </resource>
            <resource identifier="RES-ZIP-DEPENDENCY-SECTION" href="sections/dependency-section.xml">
              <dependency identifierref="RES-ZIP-DEPENDENCY-ITEM" />
            </resource>
            <resource identifier="RES-ZIP-DEPENDENCY-ITEM" href="items/dependency-item.xml" />
          </resources>
        </manifest>
      `
    },
    {
      fileName: "export/items/dependency-item.xml",
      content: `
        <assessmentItem>
          <title>Dependency Item Description</title>
          <itemBody>
            <p>Resolved from a dependent item file.</p>
          </itemBody>
        </assessmentItem>
      `
    }
  ]);

  const sourcePackage = await requestJson<{
    sourcePackage: { sourcePackageId: string };
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages`, {
    method: "POST",
    body: {
      fileName: "testcenter-zip-dependency-content-export.zip",
      mediaType: "application/zip",
      sourceDocument: `data:application/zip;base64,${zipPayload}`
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
              description?: string;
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
          bookletKey: "booklets/dependency-booklet.xml",
          displayLabel: "ZIP Dependency Booklet",
          unitEntries: [
            {
              unitKey: "units/dependency-wrapper.xml",
              displayLabel: "ZIP Dependency Unit",
              description: "Dependency Item Description",
              content: "Resolved from a dependent item file."
            }
          ]
        }
      ]
    }
  );
}

export async function checkInvalidZip(
  { requestJson }: Pick<IntegrationHttp, "requestJson">
): Promise<void> {
  const tenantKey = "integration-tenant-invalid-zip";
  const workspaceKey = "integration-workspace-invalid-zip";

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
      fileName: "broken-export.zip",
      mediaType: "application/zip",
      sourceDocument: "data:application/zip;base64,this-is-not-a-zip-package"
    }
  });

  const importResult = await requestJson<{
    importJob: { status: string; diagnostics: Array<{ code: string }> };
    stagedContentRelease: null;
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/import-jobs`, {
    method: "POST",
    body: {
      sourcePackageId: sourcePackage.body.sourcePackage.sourcePackageId
    }
  });

  assert.equal(importResult.status, 201);
  assert.equal(importResult.body.importJob.status, "failed");
  assert.equal(
    importResult.body.importJob.diagnostics[0]?.code,
    "source_document_zip_invalid"
  );
  assert.equal(importResult.body.stagedContentRelease, null);
}

export async function checkZipDirectoryIntegrity(
  { requestJson }: Pick<IntegrationHttp, "requestJson">
): Promise<void> {
  const tenantKey = "integration-tenant-invalid-zip-directory";
  const workspaceKey = "integration-workspace-invalid-zip-directory";

  await requestJson("/api/v1/platform/tenants", {
    method: "POST",
    body: { tenantKey, displayName: tenantKey }
  });
  await requestJson(`/api/v1/tenants/${tenantKey}/workspaces`, {
    method: "POST",
    body: { workspaceKey, displayName: workspaceKey }
  });

  const validZip = Buffer.from(
    createZipBase64([
      {
        fileName: "imsmanifest.xml",
        content:
          '<manifest xmlns="http://www.imsglobal.org/xsd/imscp_v1p1"><resources /></manifest>'
      }
    ]),
    "base64"
  );
  const endOfCentralDirectoryOffset = validZip.length - 22;
  const multiDiskZip = Buffer.from(validZip);
  multiDiskZip.writeUInt16LE(1, endOfCentralDirectoryOffset + 4);
  const inconsistentCentralSizeZip = Buffer.from(validZip);
  inconsistentCentralSizeZip.writeUInt32LE(
    inconsistentCentralSizeZip.readUInt32LE(endOfCentralDirectoryOffset + 12) +
      1,
    endOfCentralDirectoryOffset + 12
  );
  const inconsistentZip64 = Buffer.from(
    createZipBase64(
      [
        {
          fileName: "imsmanifest.xml",
          content:
            '<manifest xmlns="http://www.imsglobal.org/xsd/imscp_v1p1"><resources /></manifest>'
        }
      ],
      { zip64: true }
    ),
    "base64"
  );
  inconsistentZip64.writeUInt32LE(2, inconsistentZip64.length - 22 - 20 + 16);
  const invalidUtf8FileNameZip = Buffer.from(
    createZipBase64([
      {
        fileName: "imsmanifest.xml",
        content:
          '<manifest xmlns="http://www.imsglobal.org/xsd/imscp_v1p1"><resources /></manifest>'
      },
      {
        fileName: "assets/invalid.bin",
        fileNameBytes: Buffer.concat([
          Buffer.from("assets/", "ascii"),
          Buffer.from([0xc3, 0x28]),
          Buffer.from(".bin", "ascii")
        ]),
        content: "invalid UTF-8 filename"
      }
    ]),
    "base64"
  );

  for (const [fileName, zipPayload] of [
    ["multi-disk.zip", multiDiskZip],
    ["inconsistent-central-size.zip", inconsistentCentralSizeZip],
    ["inconsistent-zip64-locator.zip", inconsistentZip64],
    ["invalid-utf8-file-name.zip", invalidUtf8FileNameZip]
  ] as const) {
    const sourcePackage = await requestJson<{
      sourcePackage: { sourcePackageId: string };
    }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages`, {
      method: "POST",
      body: {
        fileName,
        mediaType: "application/zip",
        sourceDocument: `data:application/zip;base64,${zipPayload.toString("base64")}`
      }
    });

    const importResult = await requestJson<{
      importJob: { status: string; diagnostics: Array<{ code: string }> };
      stagedContentRelease: null;
    }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/import-jobs`, {
      method: "POST",
      body: {
        sourcePackageId: sourcePackage.body.sourcePackage.sourcePackageId
      }
    });

    assert.equal(importResult.status, 201);
    assert.equal(importResult.body.importJob.status, "failed");
    assert.equal(
      importResult.body.importJob.diagnostics[0]?.code,
      "source_document_zip_invalid"
    );
    assert.equal(importResult.body.stagedContentRelease, null);
  }
}

export async function checkUnreadableDeflate(
  { requestJson }: Pick<IntegrationHttp, "requestJson">
): Promise<void> {
  const tenantKey = "integration-tenant-unreadable-zip-manifest";
  const workspaceKey = "integration-workspace-unreadable-zip-manifest";

  await requestJson("/api/v1/platform/tenants", {
    method: "POST",
    body: { tenantKey, displayName: tenantKey }
  });
  await requestJson(`/api/v1/tenants/${tenantKey}/workspaces`, {
    method: "POST",
    body: { workspaceKey, displayName: workspaceKey }
  });

  const zipPayload = createZipBase64([
    {
      fileName: "imsmanifest.xml",
      content: "<manifest />",
      compressionMethod: 8,
      compressedContent: Buffer.from("not raw deflate data", "utf8")
    }
  ]);

  const sourcePackage = await requestJson<{
    sourcePackage: { sourcePackageId: string };
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages`, {
    method: "POST",
    body: {
      fileName: "unreadable-manifest.zip",
      mediaType: "application/zip",
      sourceDocument: `data:application/zip;base64,${zipPayload}`
    }
  });

  const importResult = await requestJson<{
    importJob: { status: string; diagnostics: Array<{ code: string }> };
    stagedContentRelease: null;
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/import-jobs`, {
    method: "POST",
    body: {
      sourcePackageId: sourcePackage.body.sourcePackage.sourcePackageId
    }
  });

  assert.equal(importResult.status, 201);
  assert.equal(importResult.body.importJob.status, "failed");
  assert.equal(
    importResult.body.importJob.diagnostics[0]?.code,
    "source_document_zip_manifest_unreadable"
  );
  assert.equal(importResult.body.stagedContentRelease, null);
}

export async function checkDataDescriptors(
  { requestJson }: Pick<IntegrationHttp, "requestJson">
): Promise<void> {
  const tenantKey = "integration-tenant-zip-data-descriptor";
  const workspaceKey = "integration-workspace-zip-data-descriptor";

  await requestJson("/api/v1/platform/tenants", {
    method: "POST",
    body: { tenantKey, displayName: tenantKey }
  });
  await requestJson(`/api/v1/tenants/${tenantKey}/workspaces`, {
    method: "POST",
    body: { workspaceKey, displayName: workspaceKey }
  });

  const zipPayload = createZipBase64(
    [
      {
        fileName: "export/imsmanifest.xml",
        content: `
          <manifest xmlns="http://www.imsglobal.org/xsd/imscp_v1p1">
            <resources>
              <resource identifier="descriptor-booklet" href="booklets/Booklet.xml" />
              <resource identifier="descriptor-unit" href="units/Unit.xml" />
            </resources>
          </manifest>
        `,
        usesDataDescriptor: true
      },
      {
        fileName: "export/booklets/Booklet.xml",
        content: `
          <Booklet>
            <Metadata><Id>descriptor-booklet</Id><Label>Descriptor Booklet</Label></Metadata>
            <Units><Unit id="descriptor-unit" /></Units>
          </Booklet>
        `,
        usesDataDescriptor: true
      },
      {
        fileName: "export/units/Unit.xml",
        content: `
          <Unit>
            <Metadata><Id>descriptor-unit</Id><Label>Descriptor Unit</Label></Metadata>
          </Unit>
        `,
        usesDataDescriptor: true
      }
    ],
    { compressionMethod: 8 }
  );

  const sourcePackage = await requestJson<{
    sourcePackage: { sourcePackageId: string };
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages`, {
    method: "POST",
    body: {
      fileName: "data-descriptor-export.zip",
      mediaType: "application/zip",
      sourceDocument: `data:application/zip;base64,${zipPayload}`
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
}

export async function checkZip64({ requestJson }: Pick<IntegrationHttp, "requestJson">): Promise<void> {
  const tenantKey = "integration-tenant-zip64";
  const workspaceKey = "integration-workspace-zip64";

  await requestJson("/api/v1/platform/tenants", {
    method: "POST",
    body: { tenantKey, displayName: tenantKey }
  });
  await requestJson(`/api/v1/tenants/${tenantKey}/workspaces`, {
    method: "POST",
    body: { workspaceKey, displayName: workspaceKey }
  });

  const zipPayload = createZipBase64(
    [
      {
        fileName: "export/imsmanifest.xml",
        content: `
          <manifest xmlns="http://www.imsglobal.org/xsd/imscp_v1p1">
            <resources>
              <resource identifier="zip64-booklet" href="booklets/Booklet.xml" />
              <resource identifier="zip64-unit" href="units/Unit.xml" />
            </resources>
          </manifest>
        `
      },
      {
        fileName: "export/booklets/Booklet.xml",
        content: `
          <Booklet>
            <Metadata><Id>zip64-booklet</Id><Label>ZIP64 Booklet</Label></Metadata>
            <Units><Unit id="zip64-unit" /></Units>
          </Booklet>
        `
      },
      {
        fileName: "export/units/Unit.xml",
        content: `
          <Unit>
            <Metadata><Id>zip64-unit</Id><Label>ZIP64 Unit</Label></Metadata>
          </Unit>
        `
      }
    ],
    { compressionMethod: 8, zip64: true }
  );

  const sourcePackage = await requestJson<{
    sourcePackage: { sourcePackageId: string };
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages`, {
    method: "POST",
    body: {
      fileName: "single-disk-zip64-export.zip",
      mediaType: "application/zip",
      sourceDocument: `data:application/zip;base64,${zipPayload}`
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
}

export async function checkZipComments(
  { requestJson }: Pick<IntegrationHttp, "requestJson">
): Promise<void> {
  const tenantKey = "integration-tenant-zip-eocd-comment";
  const workspaceKey = "integration-workspace-zip-eocd-comment";

  await requestJson("/api/v1/platform/tenants", {
    method: "POST",
    body: { tenantKey, displayName: tenantKey }
  });
  await requestJson(`/api/v1/tenants/${tenantKey}/workspaces`, {
    method: "POST",
    body: { workspaceKey, displayName: workspaceKey }
  });

  const zipPayload = createZipBase64(
    [
      {
        fileName: "export/imsmanifest.xml",
        content: `
          <manifest xmlns="http://www.imsglobal.org/xsd/imscp_v1p1">
            <resources>
              <resource identifier="comment-booklet" href="booklets/Booklet.xml" />
              <resource identifier="comment-unit" href="units/Unit.xml" />
            </resources>
          </manifest>
        `
      },
      {
        fileName: "export/booklets/Booklet.xml",
        content: `
          <Booklet>
            <Metadata><Id>comment-booklet</Id><Label>Comment Booklet</Label></Metadata>
            <Units><Unit id="comment-unit" /></Units>
          </Booklet>
        `
      },
      {
        fileName: "export/units/Unit.xml",
        content: `
          <Unit>
            <Metadata><Id>comment-unit</Id><Label>Comment Unit</Label></Metadata>
          </Unit>
        `
      }
    ],
    {
      archiveComment: Buffer.concat([
        Buffer.from("release-comment-", "ascii"),
        Buffer.from([0x50, 0x4b, 0x05, 0x06]),
        Buffer.alloc(24, 0x41)
      ])
    }
  );

  const sourcePackage = await requestJson<{
    sourcePackage: { sourcePackageId: string };
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages`, {
    method: "POST",
    body: {
      fileName: "commented-export.zip",
      mediaType: "application/zip",
      sourceDocument: `data:application/zip;base64,${zipPayload}`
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
}
