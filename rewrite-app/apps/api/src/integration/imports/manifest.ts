import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { originalTestcenterCorpusRoot } from "../fixtures/corpus.js";
import { encodeUtf32, encodeIbm1141 } from "../fixtures/encodings.js";
import { zipFixtureCrc32, createZipBase64 } from "../fixtures/zip.js";
import type { IntegrationHttp } from "../http.js";
import { createVeronaPlayerMetadataV2 } from "../fixtures/verona.js";

export async function checkEncodedManifest(
  { requestJson }: Pick<IntegrationHttp, "requestJson">
): Promise<void> {
  const tenantKey = "integration-tenant-zip-manifest";
  const workspaceKey = "integration-workspace-zip-manifest";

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
      fileName: "README.txt",
      content: "not the manifest"
    },
    {
      fileName: "export/imsmanifest.xml",
      content: Buffer.concat([
        Buffer.from([0x00, 0x00, 0xfe, 0xff]),
        encodeUtf32(
          `<?xml version="1.0" encoding="ISO-10646-UCS-4"?>
          <manifest xmlns="http://www.imsglobal.org/xsd/imscp_v1p1">
            <organizations default="ORG-ZIP">
              <organization identifier="ORG-ZIP">
                <item identifierref="RES-ZIP-BOOKLET">
                  <title>ZIP Booklet</title>
                  <item identifierref="RES-ZIP-UNIT">
                    <title>ZIP Unit</title>
                  </item>
                </item>
              </organization>
            </organizations>
            <resources>
              <resource identifier="RES-ZIP-BOOKLET" href="booklets/zip-booklet.xml" />
              <resource identifier="RES-ZIP-UNIT" href="items/zip-unit.xml" />
            </resources>
          </manifest>`,
          "big-endian"
        )
      ])
    }
  ]);

  const sourcePackage = await requestJson<{
    sourcePackage: { sourcePackageId: string };
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages`, {
    method: "POST",
    body: {
      fileName: "testcenter-export.zip",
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
          bookletKey: "booklets/zip-booklet.xml",
          displayLabel: "ZIP Booklet",
          unitEntries: [{ unitKey: "items/zip-unit.xml", displayLabel: "ZIP Unit" }]
        }
      ]
    }
  );

  const ebcdicZipPayload = createZipBase64([
    {
      fileName: "export/imsmanifest.xml",
      content: encodeIbm1141(
        `<?xml version="1.0" encoding="IBM01141"?>
        <manifest xmlns="http://www.imsglobal.org/xsd/imscp_v1p1">
          <organizations default="ORG-EBCDIC">
            <organization identifier="ORG-EBCDIC">
              <item identifierref="RES-EBCDIC-BOOKLET">
                <title>Prüfung Köln</title>
                <item identifierref="RES-EBCDIC-UNIT">
                  <title>Einheit Köln</title>
                </item>
              </item>
            </organization>
          </organizations>
          <resources>
            <resource identifier="RES-EBCDIC-BOOKLET" href="booklets/ebcdic-booklet.xml" />
            <resource identifier="RES-EBCDIC-UNIT" href="items/ebcdic-unit.xml" />
          </resources>
        </manifest>`
      )
    }
  ]);
  const ebcdicSourcePackage = await requestJson<{
    sourcePackage: { sourcePackageId: string };
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages`, {
    method: "POST",
    body: {
      fileName: "ebcdic-testcenter-export.zip",
      mediaType: "application/zip",
      sourceDocument: `data:application/zip;base64,${ebcdicZipPayload}`
    }
  });
  assert.equal(ebcdicSourcePackage.status, 201);
  const ebcdicImport = await requestJson<{
    importJob: { status: string; diagnostics: Array<{ code: string }> };
    stagedContentRelease: { contentReleaseId: string } | null;
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/import-jobs`, {
    method: "POST",
    body: {
      sourcePackageId: ebcdicSourcePackage.body.sourcePackage.sourcePackageId
    }
  });
  assert.equal(ebcdicImport.status, 201);
  assert.equal(ebcdicImport.body.importJob.status, "completed");
  assert.deepEqual(ebcdicImport.body.importJob.diagnostics, []);
  assert.ok(ebcdicImport.body.stagedContentRelease?.contentReleaseId);
  const ebcdicContentRelease = await requestJson<{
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
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/content-releases/${ebcdicImport.body.stagedContentRelease.contentReleaseId}`
  );
  assert.equal(ebcdicContentRelease.status, 200);
  assert.deepEqual(
    ebcdicContentRelease.body.contentReleaseDetail.contentRelease.runtimeSnapshot,
    {
      bookletEntries: [
        {
          bookletKey: "booklets/ebcdic-booklet.xml",
          displayLabel: "Prüfung Köln",
          unitEntries: [
            { unitKey: "items/ebcdic-unit.xml", displayLabel: "Einheit Köln" }
          ]
        }
      ]
    }
  );

  const mismatchedZipPayload = createZipBase64([
    {
      fileName: "imsmanifest.xml",
      content: Buffer.concat([
        Buffer.from([0x00, 0x00, 0xfe, 0xff]),
        encodeUtf32(
          `<?xml version="1.0" encoding="UTF-16"?>
          <manifest xmlns="http://www.imsglobal.org/xsd/imscp_v1p1">
            <organizations default="ORG-ZIP">
              <organization identifier="ORG-ZIP">
                <item identifierref="RES-ZIP-BOOKLET">
                  <title>ZIP Booklet</title>
                  <item identifierref="RES-ZIP-UNIT">
                    <title>ZIP Unit</title>
                  </item>
                </item>
              </organization>
            </organizations>
            <resources>
              <resource identifier="RES-ZIP-BOOKLET" href="booklets/zip-booklet.xml" />
              <resource identifier="RES-ZIP-UNIT" href="items/zip-unit.xml" />
            </resources>
          </manifest>`,
          "big-endian"
        )
      ])
    }
  ]);
  const mismatchedSourcePackage = await requestJson<{
    sourcePackage: { sourcePackageId: string };
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages`, {
    method: "POST",
    body: {
      fileName: "mismatched-testcenter-export.zip",
      mediaType: "application/zip",
      sourceDocument: `data:application/zip;base64,${mismatchedZipPayload}`
    }
  });
  assert.equal(mismatchedSourcePackage.status, 201);
  const mismatchedImport = await requestJson<{
    importJob: { status: string; diagnostics: Array<{ code: string }> };
    stagedContentRelease: null;
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/import-jobs`, {
    method: "POST",
    body: {
      sourcePackageId:
        mismatchedSourcePackage.body.sourcePackage.sourcePackageId
    }
  });
  assert.equal(mismatchedImport.status, 201);
  assert.equal(mismatchedImport.body.importJob.status, "failed");
  assert.ok(
    mismatchedImport.body.importJob.diagnostics.some(
      diagnostic => diagnostic.code === "source_document_xml_encoding_mismatch"
    )
  );
  assert.equal(mismatchedImport.body.stagedContentRelease, null);
}

export async function checkDeflatedManifest(
  { requestJson }: Pick<IntegrationHttp, "requestJson">
): Promise<void> {
  const tenantKey = "integration-tenant-deflated-zip-manifest";
  const workspaceKey = "integration-workspace-deflated-zip-manifest";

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
            <organizations default="ORG-DEFLATED-ZIP">
              <organization identifier="ORG-DEFLATED-ZIP">
                <item identifierref="RES-DEFLATED-ZIP-BOOKLET">
                  <title>Deflated ZIP Booklet</title>
                  <item identifierref="RES-DEFLATED-ZIP-UNIT">
                    <title>Deflated ZIP Unit</title>
                  </item>
                </item>
              </organization>
            </organizations>
            <resources>
              <resource identifier="RES-DEFLATED-ZIP-BOOKLET" href="booklets/deflated-zip-booklet.xml" />
              <resource identifier="RES-DEFLATED-ZIP-UNIT" href="items/deflated-zip-unit.xml" />
            </resources>
          </manifest>
        `
      }
    ],
    { compressionMethod: 8 }
  );

  const sourcePackage = await requestJson<{
    sourcePackage: { sourcePackageId: string };
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages`, {
    method: "POST",
    body: {
      fileName: "testcenter-deflated-export.zip",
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
          bookletKey: "booklets/deflated-zip-booklet.xml",
          displayLabel: "Deflated ZIP Booklet",
          unitEntries: [
            {
              unitKey: "items/deflated-zip-unit.xml",
              displayLabel: "Deflated ZIP Unit"
            }
          ]
        }
      ]
    }
  );
}

export async function checkReferencedZipContent(
  { requestJson }: Pick<IntegrationHttp, "requestJson">
): Promise<void> {
  const tenantKey = "integration-tenant-zip-unit-content";
  const workspaceKey = "integration-workspace-zip-unit-content";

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
          <organizations default="ORG-ZIP-CONTENT">
            <organization identifier="ORG-ZIP-CONTENT">
              <item identifierref="RES-ZIP-CONTENT-BOOKLET">
                <title>ZIP Content Booklet</title>
                <item identifierref="RES-ZIP-CONTENT-UNIT">
                  <title>ZIP Content Unit</title>
                </item>
              </item>
            </organization>
          </organizations>
          <resources>
            <resource identifier="RES-ZIP-CONTENT-BOOKLET" href="booklets/zip-content-booklet.xml" />
            <resource identifier="RES-ZIP-CONTENT-UNIT" href="items/zip-content-unit.xml" />
          </resources>
        </manifest>
      `
    },
    {
      fileName: "export/items/zip-content-unit.xml",
      content: `
        <assessmentItem>
          <title>Extracted ZIP Unit Description</title>
          <itemBody>
            <p>Read the extracted ZIP unit body.</p>
            <p>Answer the question.</p>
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
      fileName: "testcenter-zip-content-export.zip",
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
          bookletKey: "booklets/zip-content-booklet.xml",
          displayLabel: "ZIP Content Booklet",
          unitEntries: [
            {
              unitKey: "items/zip-content-unit.xml",
              displayLabel: "ZIP Content Unit",
              description: "Extracted ZIP Unit Description",
              content: "Read the extracted ZIP unit body. Answer the question."
            }
          ]
        }
      ]
    }
  );
}

export async function checkZipRuntimeStructure(
  { requestJson }: Pick<IntegrationHttp, "requestJson">
): Promise<void> {
  const tenantKey = "integration-tenant-zip-booklet-file";
  const workspaceKey = "integration-workspace-zip-booklet-file";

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
            <resource identifier="RES-REFERENCED-BOOKLET" href="booklets/referenced-booklet.xml" />
          </resources>
        </manifest>
      `
    },
    {
      fileName: "export/booklets/referenced-booklet.xml",
      content: `
        <Booklet id="booklet:zip-referenced" label="Referenced ZIP Booklet">
          <Unit id="unit:zip-referenced-a" label="Referenced Unit A" href="../items/referenced-unit-a.xml" />
          <Unit id="unit:zip-referenced-b" label="Referenced Unit B">
            <content>Loaded from the referenced booklet file.</content>
          </Unit>
        </Booklet>
      `
    },
    {
      fileName: "export/items/referenced-unit-a.xml",
      content: `
        <assessmentItem>
          <title>Referenced Unit A Description</title>
          <itemBody>
            <p>Loaded from the booklet-relative unit file.</p>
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
      fileName: "testcenter-zip-booklet-file-export.zip",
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
          bookletKey: "booklet:zip-referenced",
          displayLabel: "Referenced ZIP Booklet",
          unitEntries: [
            {
              unitKey: "unit:zip-referenced-a",
              displayLabel: "Referenced Unit A",
              content: "Loaded from the booklet-relative unit file.",
              description: "Referenced Unit A Description"
            },
            {
              unitKey: "unit:zip-referenced-b",
              displayLabel: "Referenced Unit B",
              content: "Loaded from the referenced booklet file."
            }
          ]
        }
      ]
    }
  );
}

export async function checkManifestlessUriPaths(
  { requestJson }: Pick<IntegrationHttp, "requestJson">
): Promise<void> {
  const tenantKey = "integration-tenant-manifestless-root-zip";
  const workspaceKey = "integration-workspace-manifestless-root-zip";
  const expectedResourceContent =
    'This content was fetched dynamically by the player via directDownloadUrl from resource-package "sample_resource_package".\n';

  await requestJson("/api/v1/platform/tenants", {
    method: "POST",
    body: { tenantKey, displayName: tenantKey }
  });
  await requestJson(`/api/v1/tenants/${tenantKey}/workspaces`, {
    method: "POST",
    body: { workspaceKey, displayName: workspaceKey }
  });

  const originalResourcePackage = Buffer.from(
    readFileSync(
      resolve(
        originalTestcenterCorpusRoot,
        "resources/sample_resource_package.itcr.zip.base64"
      ),
      "utf8"
    ).trim(),
    "base64"
  );
  const playerDocument = `<!doctype html><script type="application/ld+json">${createVeronaPlayerMetadataV2()}</script><main>Manifestless player</main>`;
  const zipPayload = createZipBase64([
    {
      fileName: "nested/booklets/Booklet.xml",
      content: `
        <Booklet>
          <Metadata>
            <Id>MANIFESTLESS.BOOKLET</Id>
            <Label>Manifestless root archive</Label>
          </Metadata>
          <Units>
            <Unit id="MANIFESTLESS.UNIT" label="Manifestless unit" />
          </Units>
        </Booklet>
      `
    },
    {
      fileName: "nested/content/Unit.xml",
      content: `
        <Unit xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
              xsi:noNamespaceSchemaLocation="https://raw.githubusercontent.com/iqb-berlin/testcenter/17.6.0/definitions/vo_Unit.xsd">
          <Metadata>
            <Id>MANIFESTLESS.UNIT</Id>
            <Label>Manifestless unit</Label>
          </Metadata>
          <DefinitionRef player="verona-player-simple@6.0">definition/Unit%20Definition.html#entry</DefinitionRef>
          <Dependencies><File for="player">sample_resource_package.itcr.zip</File></Dependencies>
        </Unit>
      `
    },
    {
      fileName: "nested/content/definition/Unit Definition.html",
      content: "<main>Manifestless external definition</main>"
    },
    {
      fileName: "nested/resources/player.html",
      content: playerDocument
    },
    {
      fileName: "nested/resources/sample_resource_package.itcr.zip",
      content: "",
      compressedContent: originalResourcePackage,
      uncompressedSize: originalResourcePackage.length,
      checksum: zipFixtureCrc32(originalResourcePackage)
    },
    {
      fileName: "nested/rosters/Participants-A.xml",
      content: [
        "<Testtakers>",
        '  <Group id="manifestless-participants-a">',
        '    <Login mode="run-hot-return" name="manifestless-participant-a" pw="participant-a-secret">',
        "      <Booklet>MANIFESTLESS.BOOKLET</Booklet>",
        "    </Login>",
        '    <Login mode="monitor-study" name="manifestless-study-monitor" pw="monitor-secret" />',
        "  </Group>",
        "</Testtakers>"
      ].join("\n")
    },
    {
      fileName: "nested/rosters/Participants-B.json",
      content: JSON.stringify({
        metadata: { description: "Manifestless JSON participants" },
        groups: [
          {
            id: "manifestless-participants-b",
            label: "Manifestless JSON participants",
            logins: [
              {
                name: "manifestless-participant-b",
                mode: "run-hot-return",
                pw: "participant-b-secret",
                booklets: [{ id: "MANIFESTLESS.BOOKLET" }]
              },
              {
                name: "manifestless-system-check",
                mode: "sys-check-login",
                pw: "system-check-secret"
              }
            ]
          }
        ]
      })
    }
  ]);

  const sourcePackage = await requestJson<{
    sourcePackage: { sourcePackageId: string };
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages`, {
    method: "POST",
    body: {
      fileName: "original-workspace-export.zip",
      mediaType: "application/zip",
      sourceDocument: `data:application/zip;base64,${zipPayload}`
    }
  });
  const importResult = await requestJson<{
    importJob: {
      importJobId: string;
      status: string;
      diagnostics: Array<{ code: string }>;
    };
    stagedContentRelease: { contentReleaseId: string } | null;
    participantRosterImport?: {
      sourceFileNames: string[];
      importedCount: number;
      updatedCount: number;
      operationalLoginCandidateCount: number;
    };
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/import-jobs`, {
    method: "POST",
    body: { sourcePackageId: sourcePackage.body.sourcePackage.sourcePackageId }
  });

  assert.equal(importResult.status, 201);
  assert.equal(
    importResult.body.importJob.status,
    "completed",
    JSON.stringify(importResult.body.importJob.diagnostics)
  );
  assert.deepEqual(importResult.body.importJob.diagnostics, []);
  assert.deepEqual(importResult.body.participantRosterImport, {
    sourceFileNames: [
      "nested/rosters/Participants-A.xml",
      "nested/rosters/Participants-B.json"
    ],
    importedCount: 2,
    updatedCount: 0,
    operationalLoginCandidateCount: 2
  });
  assert.equal(JSON.stringify(importResult.body).includes("participant-a-secret"), false);
  assert.equal(JSON.stringify(importResult.body).includes("monitor-secret"), false);
  const contentReleaseId = importResult.body.stagedContentRelease?.contentReleaseId;
  assert.ok(contentReleaseId);

  const release = await requestJson<{
    contentReleaseDetail: {
      contentRelease: {
        runtimeSnapshot: {
          bookletEntries: Array<{
            bookletKey: string;
            displayLabel: string;
            unitEntries: Array<{
              unitKey: string;
              displayLabel: string;
              playerKey?: string;
              unitDefinition?: string;
            }>;
          }>;
          playerEntries?: Array<{ playerKey: string; html: string }>;
          resourceEntries?: Array<{
            resourcePath: string;
            dataBase64: string;
          }>;
        };
      };
    };
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/content-releases/${contentReleaseId}`);
  const snapshot =
    release.body.contentReleaseDetail.contentRelease.runtimeSnapshot;
  assert.equal(snapshot.bookletEntries.length, 1);
  assert.equal(snapshot.bookletEntries[0]?.bookletKey, "MANIFESTLESS.BOOKLET");
  assert.equal(
    snapshot.bookletEntries[0]?.displayLabel,
    "Manifestless root archive"
  );
  assert.equal(snapshot.bookletEntries[0]?.unitEntries.length, 1);
  const unitEntry = snapshot.bookletEntries[0]?.unitEntries[0];
  assert.equal(unitEntry?.unitKey, "MANIFESTLESS.UNIT");
  assert.equal(unitEntry?.displayLabel, "Manifestless unit");
  assert.equal(unitEntry?.playerKey, "verona-player-simple@6.0");
  assert.equal(
    unitEntry?.unitDefinition,
    "<main>Manifestless external definition</main>"
  );
  assert.deepEqual(snapshot.playerEntries, [
    {
      playerKey: "verona-player-simple@6.0",
      html: playerDocument
    }
  ]);
  const resourceEntry = snapshot.resourceEntries?.find(
    entry => entry.resourcePath === "sample_resource_package/file.text"
  );
  assert.ok(resourceEntry);
  assert.equal(
    Buffer.from(resourceEntry.dataBase64, "base64").toString("utf8"),
    expectedResourceContent
  );

  const roster = await requestJson<{
    items: Array<{
      loginKey: string;
      bookletKey: string | null;
      passwordRequired: boolean;
    }>;
    operationalLoginCandidates: Array<{
      loginKey: string;
      loginMode: string;
      passwordRequired: boolean;
    }>;
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/participant-roster`);
  assert.deepEqual(
    roster.body.items.map(item => ({
      loginKey: item.loginKey,
      bookletKey: item.bookletKey,
      passwordRequired: item.passwordRequired
    })),
    [
      {
        loginKey: "manifestless-participant-a",
        bookletKey: "MANIFESTLESS.BOOKLET",
        passwordRequired: true
      },
      {
        loginKey: "manifestless-participant-b",
        bookletKey: "MANIFESTLESS.BOOKLET",
        passwordRequired: true
      }
    ]
  );
  assert.deepEqual(
    roster.body.operationalLoginCandidates.map(candidate => ({
      loginKey: candidate.loginKey,
      loginMode: candidate.loginMode,
      passwordRequired: candidate.passwordRequired
    })),
    [
      {
        loginKey: "manifestless-study-monitor",
        loginMode: "monitor-study",
        passwordRequired: true
      },
      {
        loginKey: "manifestless-system-check",
        loginMode: "sys-check-login",
        passwordRequired: true
      }
    ]
  );
  assert.equal(JSON.stringify(roster.body).includes("participant-b-secret"), false);
  assert.equal(JSON.stringify(roster.body).includes("system-check-secret"), false);

  const rosterActivities = await requestJson<{
    items: Array<{
      activityEvent: {
        details: Record<string, unknown>;
      };
    }>;
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/activity-events?eventType=participant_roster_imported`
  );
  assert.equal(rosterActivities.body.items.length, 1);
  assert.deepEqual(rosterActivities.body.items[0]?.activityEvent.details, {
    importedCount: 2,
    updatedCount: 0,
    parsedCount: 2,
    migrationOnly: false,
    operationalLoginCandidateCount: 2,
    sourcePackageId: sourcePackage.body.sourcePackage.sourcePackageId,
    importJobId: importResult.body.importJob.importJobId,
    sourceFileNames: [
      "nested/rosters/Participants-A.xml",
      "nested/rosters/Participants-B.json"
    ]
  });
  assert.equal(JSON.stringify(rosterActivities.body).includes("monitor-secret"), false);

  const importJobDetail = await requestJson<{
    importJobDetail: {
      participantRosterImport: typeof importResult.body.participantRosterImport;
    };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/import-jobs/${importResult.body.importJob.importJobId}`
  );
  assert.equal(importJobDetail.status, 200);
  assert.deepEqual(
    importJobDetail.body.importJobDetail.participantRosterImport,
    importResult.body.participantRosterImport
  );
  assert.equal(JSON.stringify(importJobDetail.body).includes("participant-a-secret"), false);

  await requestJson(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/content-releases/${contentReleaseId}/activate`,
    { method: "POST", body: { activatedByActorId: "manifestless-import-test" } }
  );
  const rejectedSignIn = await requestJson<{ error: string }>(
    "/api/v1/participant/auth/sign-in",
    {
      method: "POST",
      body: {
        tenantKey,
        workspaceKey,
        loginKey: "manifestless-participant-a",
        password: "incorrect"
      }
    }
  );
  assert.equal(rejectedSignIn.status, 401);
  const acceptedSignIn = await requestJson<{
    participantSession: { loginKey: string };
  }>("/api/v1/participant/auth/sign-in", {
    method: "POST",
    body: {
      tenantKey,
      workspaceKey,
      loginKey: "manifestless-participant-a",
      password: "participant-a-secret"
    }
  });
  assert.equal(acceptedSignIn.status, 200);
  assert.equal(
    acceptedSignIn.body.participantSession.loginKey,
    "manifestless-participant-a"
  );

  const repeatedImport = await requestJson<typeof importResult.body>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/import-jobs`,
    {
      method: "POST",
      body: { sourcePackageId: sourcePackage.body.sourcePackage.sourcePackageId }
    }
  );
  assert.equal(repeatedImport.status, 201);
  assert.deepEqual(repeatedImport.body.participantRosterImport, {
    sourceFileNames: [
      "nested/rosters/Participants-A.xml",
      "nested/rosters/Participants-B.json"
    ],
    importedCount: 0,
    updatedCount: 2,
    operationalLoginCandidateCount: 2
  });
}

export async function checkManifestlessRejection(
  { requestJson }: Pick<IntegrationHttp, "requestJson">
): Promise<void> {
  const tenantKey = "integration-tenant-arbitrary-manifestless-zip";
  const workspaceKey = "integration-workspace-arbitrary-manifestless-zip";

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
      fileName: "notes.zip",
      mediaType: "application/zip",
      sourceDocument: `data:application/zip;base64,${createZipBase64([
        { fileName: "notes.xml", content: "<Notes><Text>Not test content</Text></Notes>" }
      ])}`
    }
  });
  const importResult = await requestJson<{
    importJob: { status: string; diagnostics: Array<{ code: string }> };
    stagedContentRelease: null;
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/import-jobs`, {
    method: "POST",
    body: { sourcePackageId: sourcePackage.body.sourcePackage.sourcePackageId }
  });

  assert.equal(importResult.status, 201);
  assert.equal(importResult.body.importJob.status, "failed");
  assert.equal(
    importResult.body.importJob.diagnostics[0]?.code,
    "source_document_zip_manifest_missing"
  );
  assert.equal(importResult.body.stagedContentRelease, null);
}
