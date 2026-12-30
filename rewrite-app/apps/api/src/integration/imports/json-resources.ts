import assert from "node:assert/strict";
import type { IntegrationHttp } from "../http.js";

export async function checkJsonDependencies(
  { requestJson }: Pick<IntegrationHttp, "requestJson">
): Promise<void> {
  const tenantKey = "integration-tenant-json-dependencies";
  const workspaceKey = "integration-workspace-json-dependencies";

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
      fileName: "imsmanifest-dependencies.json",
      mediaType: "application/json",
      sourceDocument: JSON.stringify({
        manifest: {
          resources: [
            {
              identifier: "RES-TEST",
              href: "tests/json-booklet.xml",
              title: "JSON Dependency Booklet",
              dependencies: [
                { identifierref: "RES-ITEM-1" },
                { ref: "RES-ITEM-2" }
              ]
            },
            {
              identifier: "RES-ITEM-1",
              href: "items/json-item-one.xml"
            },
            {
              identifier: "RES-ITEM-2",
              title: "JSON Item Two",
              files: [{ href: "items/json-item-two.xml" }]
            }
          ]
        }
      })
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
          bookletKey: "tests/json-booklet.xml",
          displayLabel: "JSON Dependency Booklet",
          unitEntries: [
            {
              unitKey: "items/json-item-one.xml",
              displayLabel: "Resource items/json item one.xml"
            },
            {
              unitKey: "items/json-item-two.xml",
              displayLabel: "JSON Item Two"
            }
          ]
        }
      ]
    }
  );
}

export async function checkKeyedDependencies(
  { requestJson }: Pick<IntegrationHttp, "requestJson">
): Promise<void> {
  const tenantKey = "integration-tenant-json-keyed-dependencies";
  const workspaceKey = "integration-workspace-json-keyed-dependencies";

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
      fileName: "imsmanifest-keyed-dependencies.json",
      mediaType: "application/json",
      sourceDocument: JSON.stringify({
        manifest: {
          resources: {
            "RES-TEST": {
              href: "tests/keyed-dependency-booklet.xml",
              title: "Keyed Dependency Booklet",
              dependencies: {
                "RES-ITEM-A": {},
                "RES-ITEM-B": {}
              }
            },
            "RES-ITEM-A": {
              href: "items/keyed-dependency-a.xml",
              title: "Keyed Dependency A"
            },
            "RES-ITEM-B": {
              files: [{ href: "items/keyed-dependency-b.xml" }],
              title: "Keyed Dependency B"
            }
          }
        }
      })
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
          bookletKey: "tests/keyed-dependency-booklet.xml",
          displayLabel: "Keyed Dependency Booklet",
          unitEntries: [
            {
              unitKey: "items/keyed-dependency-a.xml",
              displayLabel: "Keyed Dependency A"
            },
            {
              unitKey: "items/keyed-dependency-b.xml",
              displayLabel: "Keyed Dependency B"
            }
          ]
        }
      ]
    }
  );
}

export async function checkJsonBasePaths(
  { requestJson }: Pick<IntegrationHttp, "requestJson">
): Promise<void> {
  const tenantKey = "integration-tenant-json-base-dependencies";
  const workspaceKey = "integration-workspace-json-base-dependencies";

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
      fileName: "imsmanifest-base-dependencies.json",
      mediaType: "application/json",
      sourceDocument: JSON.stringify({
        manifest: {
          "xml:base": "content/",
          resources: [
            {
              identifier: "RES-TEST",
              base: "booklets/",
              href: "json-base-booklet.xml",
              title: "JSON Base Dependency Booklet",
              dependencies: [{ identifierref: "RES-ITEM" }]
            },
            {
              identifier: "RES-ITEM",
              title: "JSON Base Item",
              files: [{ base: "items/", href: "json-base-item.xml" }]
            }
          ]
        }
      })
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
          bookletKey: "content/booklets/json-base-booklet.xml",
          displayLabel: "JSON Base Dependency Booklet",
          unitEntries: [
            {
              unitKey: "content/items/json-base-item.xml",
              displayLabel: "JSON Base Item"
            }
          ]
        }
      ]
    }
  );
}

export async function checkJsonAssessmentSections(
  { requestJson }: Pick<IntegrationHttp, "requestJson">
): Promise<void> {
  const tenantKey = "integration-tenant-json-qti-sections";
  const workspaceKey = "integration-workspace-json-qti-sections";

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
      fileName: "qti-assessment-section.json",
      mediaType: "application/json",
      sourceDocument: JSON.stringify({
        assessmentTests: [
          {
            identifier: "test:qti-json-sections",
            title: "QTI JSON Section Test",
            assessmentSections: [
              {
                identifier: "section:listening",
                title: "Listening Section",
                assessmentItemRefs: [
                  {
                    identifier: "unit-listening-a",
                    title: "Listening Item A"
                  },
                  {
                    identifier: "unit-listening-b",
                    title: "Listening Item B"
                  },
                  {
                    identifierRef: "unit-listening-c",
                    title: "Listening Item C"
                  }
                ],
                assessmentItems: [
                  {
                    identifier: "unit-listening-d",
                    title: "Listening Item D",
                    itemBody: "Use the JSON embedded item body."
                  }
                ]
              }
            ]
          }
        ]
      })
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
            testletEntries?: Array<{
              testletKey: string;
              displayLabel: string;
              parentTestletKey: string | null;
            }>;
            unitEntries: Array<{
              unitKey: string;
              displayLabel: string;
              content?: string;
              testletPath?: string[];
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
          bookletKey: "section:listening",
          displayLabel: "Listening Section",
          unitEntries: [
            { unitKey: "unit-listening-a", displayLabel: "Listening Item A" },
            { unitKey: "unit-listening-b", displayLabel: "Listening Item B" },
            { unitKey: "unit-listening-c", displayLabel: "Listening Item C" },
            {
              unitKey: "unit-listening-d",
              displayLabel: "Listening Item D",
              content: "Use the JSON embedded item body."
            }
          ]
        }
      ]
    }
  );
}
