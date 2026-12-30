import assert from "node:assert/strict";
import { zipFixtureCrc32, createZipBase64 } from "../fixtures/zip.js";
import type { IntegrationHttp } from "../http.js";

export async function checkLegacyZipNames(
  { requestJson }: Pick<IntegrationHttp, "requestJson">
): Promise<void> {
  const tenantKey = "integration-tenant-zip-cp437";
  const workspaceKey = "integration-workspace-zip-cp437";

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
          <resources>
            <resource identifier="legacy-cp437-booklet" href="booklets/Booklet.xml" />
            <resource identifier="legacy-cp437-unit" href="units/Größe.xml" />
          </resources>
        </manifest>
      `
    },
    {
      fileName: "export/booklets/Booklet.xml",
      content: `
        <Booklet>
          <Metadata><Id>legacy-cp437-booklet</Id><Label>Legacy CP437 Booklet</Label></Metadata>
          <Units><Unit id="legacy-cp437-unit" /></Units>
        </Booklet>
      `
    },
    {
      fileName: "export/units/Größe.xml",
      fileNameBytes: Buffer.concat([
        Buffer.from("export/units/Gr", "ascii"),
        Buffer.from([0x94, 0xe1]),
        Buffer.from("e.xml", "ascii")
      ]),
      usesUtf8FileName: false,
      unicodePathExtra: "export/units/ignored.xml",
      unicodePathChecksum: 0,
      content: `
        <Unit>
          <Metadata><Id>legacy-cp437-unit</Id><Label>Legacy CP437 Unit</Label></Metadata>
        </Unit>
      `
    }
  ]);

  const sourcePackage = await requestJson<{
    sourcePackage: { sourcePackageId: string };
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages`, {
    method: "POST",
    body: {
      fileName: "legacy-cp437-export.zip",
      mediaType: "application/zip",
      sourceDocument: `data:application/zip;base64,${zipPayload}`
    }
  });

  const importResult = await requestJson<{
    importJob: { status: string; diagnostics: Array<{ code: string }> };
    stagedContentRelease: {
      runtimeSnapshot: {
        bookletEntries: Array<{
          unitEntries: Array<{ unitKey: string; content?: string }>;
        }>;
      };
    } | null;
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/import-jobs`, {
    method: "POST",
    body: {
      sourcePackageId: sourcePackage.body.sourcePackage.sourcePackageId
    }
  });

  assert.equal(importResult.status, 201);
  assert.equal(importResult.body.importJob.status, "completed");
  assert.deepEqual(importResult.body.importJob.diagnostics, []);
  const importedUnit =
    importResult.body.stagedContentRelease?.runtimeSnapshot.bookletEntries[0]
      ?.unitEntries[0];
  assert.equal(importedUnit?.unitKey, "legacy-cp437-unit");
  assert.match(
    importedUnit?.content ?? "",
    /<Label>Legacy CP437 Unit<\/Label>/
  );
}

export async function checkUnicodePaths(
  { requestJson }: Pick<IntegrationHttp, "requestJson">
): Promise<void> {
  const tenantKey = "integration-tenant-zip-unicode-path";
  const workspaceKey = "integration-workspace-zip-unicode-path";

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
          <resources>
            <resource identifier="unicode-path-booklet" href="booklets/Booklet.xml" />
            <resource identifier="unicode-path-unit" href="units/測定.xml" />
          </resources>
        </manifest>
      `
    },
    {
      fileName: "export/booklets/Booklet.xml",
      content: `
        <Booklet>
          <Metadata><Id>unicode-path-booklet</Id><Label>Unicode Path Booklet</Label></Metadata>
          <Units><Unit id="unicode-path-unit" /></Units>
        </Booklet>
      `
    },
    {
      fileName: "export/units/unit.xml",
      usesUtf8FileName: false,
      unicodePathExtra: "export/units/測定.xml",
      content: `
        <Unit>
          <Metadata><Id>unicode-path-unit</Id><Label>Unicode Path Unit</Label></Metadata>
        </Unit>
      `
    }
  ]);

  const sourcePackage = await requestJson<{
    sourcePackage: { sourcePackageId: string };
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages`, {
    method: "POST",
    body: {
      fileName: "unicode-path-export.zip",
      mediaType: "application/zip",
      sourceDocument: `data:application/zip;base64,${zipPayload}`
    }
  });

  const importResult = await requestJson<{
    importJob: { status: string; diagnostics: Array<{ code: string }> };
    stagedContentRelease: {
      runtimeSnapshot: {
        bookletEntries: Array<{
          unitEntries: Array<{ unitKey: string; content?: string }>;
        }>;
      };
    } | null;
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/import-jobs`, {
    method: "POST",
    body: {
      sourcePackageId: sourcePackage.body.sourcePackage.sourcePackageId
    }
  });

  assert.equal(importResult.status, 201);
  assert.equal(importResult.body.importJob.status, "completed");
  assert.deepEqual(importResult.body.importJob.diagnostics, []);
  const importedUnit =
    importResult.body.stagedContentRelease?.runtimeSnapshot.bookletEntries[0]
      ?.unitEntries[0];
  assert.equal(importedUnit?.unitKey, "unicode-path-unit");
  assert.match(importedUnit?.content ?? "", /<Label>Unicode Path Unit<\/Label>/);
}

export async function checkOversizedManifest(
  { requestJson }: Pick<IntegrationHttp, "requestJson">
): Promise<void> {
  const tenantKey = "integration-tenant-oversized-zip-manifest";
  const workspaceKey = "integration-workspace-oversized-zip-manifest";

  await requestJson("/api/v1/platform/tenants", {
    method: "POST",
    body: { tenantKey, displayName: tenantKey }
  });
  await requestJson(`/api/v1/tenants/${tenantKey}/workspaces`, {
    method: "POST",
    body: { workspaceKey, displayName: workspaceKey }
  });

  const oversizedManifest = `<manifest>${"x".repeat(5 * 1024 * 1024 + 2)}</manifest>`;
  const zipPayload = createZipBase64([
    {
      fileName: "imsmanifest.xml",
      content: oversizedManifest,
      compressionMethod: 8,
      uncompressedSize: 1
    }
  ]);

  const sourcePackage = await requestJson<{
    sourcePackage: { sourcePackageId: string };
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages`, {
    method: "POST",
    body: {
      fileName: "oversized-manifest.zip",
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

export async function checkXmlIntegrity(
  { requestJson }: Pick<IntegrationHttp, "requestJson">
): Promise<void> {
  const tenantKey = "integration-tenant-unreadable-zip-xml";
  const workspaceKey = "integration-workspace-unreadable-zip-xml";

  await requestJson("/api/v1/platform/tenants", {
    method: "POST",
    body: { tenantKey, displayName: tenantKey }
  });
  await requestJson(`/api/v1/tenants/${tenantKey}/workspaces`, {
    method: "POST",
    body: { workspaceKey, displayName: workspaceKey }
  });

  const sizeMismatchedBooklet = "<Booklet />";
  const localCompressedSizeMismatchedUnit = "<Unit />";
  const localUncompressedSizeMismatchedBooklet = "<Booklet />";
  const zipPayload = createZipBase64([
    {
      fileName: "imsmanifest.xml",
      content:
        '<manifest xmlns="http://www.imsglobal.org/xsd/imscp_v1p1"><resources /></manifest>'
    },
    {
      fileName: "units/checksum-damaged.xml",
      content: "<Unit />",
      checksum: 0
    },
    {
      fileName: "booklets/size-mismatched.xml",
      content: sizeMismatchedBooklet,
      uncompressedSize: Buffer.byteLength(sizeMismatchedBooklet) + 1
    },
    {
      fileName: "units/local-checksum-mismatched.xml",
      content: "<Unit />",
      localChecksum: 0
    },
    {
      fileName: "units/local-compressed-size-mismatched.xml",
      content: localCompressedSizeMismatchedUnit,
      localCompressedSize:
        Buffer.byteLength(localCompressedSizeMismatchedUnit) + 1
    },
    {
      fileName: "booklets/local-uncompressed-size-mismatched.xml",
      content: localUncompressedSizeMismatchedBooklet,
      localUncompressedSize:
        Buffer.byteLength(localUncompressedSizeMismatchedBooklet) + 1
    }
  ]);

  const sourcePackage = await requestJson<{
    sourcePackage: { sourcePackageId: string };
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages`, {
    method: "POST",
    body: {
      fileName: "unreadable-xml-entries.zip",
      mediaType: "application/zip",
      sourceDocument: `data:application/zip;base64,${zipPayload}`
    }
  });

  const importResult = await requestJson<{
    importJob: {
      status: string;
      diagnostics: Array<{ code: string; message: string }>;
    };
    stagedContentRelease: null;
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/import-jobs`, {
    method: "POST",
    body: {
      sourcePackageId: sourcePackage.body.sourcePackage.sourcePackageId
    }
  });

  assert.equal(importResult.status, 201);
  assert.equal(importResult.body.importJob.status, "failed");
  assert.deepEqual(
    importResult.body.importJob.diagnostics.map(diagnostic => diagnostic.code),
    [
      "source_document_zip_xml_unreadable",
      "source_document_zip_xml_unreadable",
      "source_document_zip_xml_unreadable",
      "source_document_zip_xml_unreadable",
      "source_document_zip_xml_unreadable"
    ]
  );
  assert.deepEqual(
    importResult.body.importJob.diagnostics.map(
      diagnostic => diagnostic.message.match(/'([^']+)'/)?.[1]
    ),
    [
      "units/checksum-damaged.xml",
      "booklets/size-mismatched.xml",
      "units/local-checksum-mismatched.xml",
      "units/local-compressed-size-mismatched.xml",
      "booklets/local-uncompressed-size-mismatched.xml"
    ]
  );
  assert.equal(importResult.body.stagedContentRelease, null);
}

export async function checkNestedResourcePaths(
  { requestJson }: Pick<IntegrationHttp, "requestJson">
): Promise<void> {
  const tenantKey = "integration-tenant-unsafe-nested-resource";
  const workspaceKey = "integration-workspace-unsafe-nested-resource";

  await requestJson("/api/v1/platform/tenants", {
    method: "POST",
    body: { tenantKey, displayName: tenantKey }
  });
  await requestJson(`/api/v1/tenants/${tenantKey}/workspaces`, {
    method: "POST",
    body: { workspaceKey, displayName: workspaceKey }
  });

  const unsafeEntryNames = [
    "../escape.bin",
    "/absolute.bin",
    "C:/drive.bin",
    "folder\\backslash.bin",
    "folder/../normalized.bin"
  ];
  const nestedPackage = Buffer.from(
    createZipBase64([
      { fileName: "safe.bin", content: "safe" },
      ...unsafeEntryNames.map(fileName => ({ fileName, content: "unsafe" }))
    ]),
    "base64"
  );
  const zipPayload = createZipBase64([
    {
      fileName: "imsmanifest.xml",
      content:
        '<manifest xmlns="http://www.imsglobal.org/xsd/imscp_v1p1"><resources /></manifest>'
    },
    {
      fileName: "resources/runtime-assets.itcr.zip",
      content: "",
      compressedContent: nestedPackage,
      uncompressedSize: nestedPackage.length,
      checksum: zipFixtureCrc32(nestedPackage)
    }
  ]);

  const sourcePackage = await requestJson<{
    sourcePackage: { sourcePackageId: string };
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages`, {
    method: "POST",
    body: {
      fileName: "unsafe-nested-resource.zip",
      mediaType: "application/zip",
      sourceDocument: `data:application/zip;base64,${zipPayload}`
    }
  });
  const importResult = await requestJson<{
    importJob: {
      status: string;
      diagnostics: Array<{ code: string; message: string }>;
    };
    stagedContentRelease: null;
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/import-jobs`, {
    method: "POST",
    body: {
      sourcePackageId: sourcePackage.body.sourcePackage.sourcePackageId
    }
  });

  assert.equal(importResult.status, 201);
  assert.equal(importResult.body.importJob.status, "failed");
  assert.deepEqual(
    importResult.body.importJob.diagnostics.map(diagnostic => diagnostic.code),
    unsafeEntryNames.map(() => "source_document_resource_path_invalid")
  );
  assert.deepEqual(
    importResult.body.importJob.diagnostics.map(
      diagnostic => diagnostic.message.match(/entry '([^']+)'/)?.[1]
    ),
    unsafeEntryNames
  );
  assert.equal(importResult.body.stagedContentRelease, null);
}

export async function checkImsDependencies(
  { requestJson }: Pick<IntegrationHttp, "requestJson">
): Promise<void> {
  const tenantKey = "integration-tenant-ims-dependencies";
  const workspaceKey = "integration-workspace-ims-dependencies";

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
      fileName: "imsmanifest-dependencies.xml",
      mediaType: "application/xml",
      sourceDocument: `
        <manifest xmlns="http://www.imsglobal.org/xsd/imscp_v1p1">
          <resources>
            <resource identifier="RES-TEST" type="imsqti_test_xmlv2p1" href="tests/booklet-dep.xml" title="Dependency Booklet">
              <dependency identifierref="RES-ITEM-1" />
              <dependency identifierref="RES-ITEM-2" />
            </resource>
            <resource identifier="RES-ITEM-1" type="imsqti_item_xmlv2p1" href="items/item-one.xml" />
            <resource identifier="RES-ITEM-2" type="imsqti_item_xmlv2p1" title="Item Two">
              <file href="items/item-two.xml" />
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
          bookletKey: "tests/booklet-dep.xml",
          displayLabel: "Dependency Booklet",
          unitEntries: [
            {
              unitKey: "items/item-one.xml",
              displayLabel: "Resource items/item one.xml"
            },
            { unitKey: "items/item-two.xml", displayLabel: "Item Two" }
          ]
        }
      ]
    }
  );
}

export async function checkXmlResourceAliases(
  { requestJson }: Pick<IntegrationHttp, "requestJson">
): Promise<void> {
  const tenantKey = "integration-tenant-xml-dependency-aliases";
  const workspaceKey = "integration-workspace-xml-dependency-aliases";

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
      fileName: "imsmanifest-alias-dependencies.xml",
      mediaType: "application/xml",
      sourceDocument: `
        <manifest xmlns="http://www.imsglobal.org/xsd/imscp_v1p1">
          <resources>
            <resource resourceId="RES-TEST" fileName="tests/alias-booklet.xml">
              <title>Alias Dependency Booklet</title>
              <dependency>
                <resourceIdentifier>RES-ITEM-1</resourceIdentifier>
              </dependency>
              <dependency id="RES-ITEM-2" />
            </resource>
            <resource resourceIdentifier="RES-ITEM-1" fileName="items/alias-item-one.xml" />
            <resource resourceId="RES-ITEM-2">
              <title>Alias Item Two</title>
              <file fileName="items/alias-item-two.xml" />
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
          bookletKey: "tests/alias-booklet.xml",
          displayLabel: "Alias Dependency Booklet",
          unitEntries: [
            {
              unitKey: "items/alias-item-one.xml",
              displayLabel: "Resource items/alias item one.xml"
            },
            {
              unitKey: "items/alias-item-two.xml",
              displayLabel: "Alias Item Two"
            }
          ]
        }
      ]
    }
  );
}
