import assert from "node:assert/strict";
import type { IntegrationHttp } from "../http.js";

export async function checkFallbackLabels(
  { requestJson }: Pick<IntegrationHttp, "requestJson">
): Promise<void> {
  const tenantKey = "integration-tenant-manifest-normalization";
  const workspaceKey = "integration-workspace-manifest-normalization";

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
      fileName: "normalization.json",
      mediaType: "application/json",
      sourceDocument: JSON.stringify({
        manifest: {
          testlets: [
            {
              bookletId: " booklet:alpha ",
              unitRefs: [
                {
                  unitId: " unit-alpha ",
                  title: " Alpha Unit ",
                  description: "Alpha setup",
                  prompt: "Solve the alpha prompt."
                },
                { unitId: "unit-alpha", title: "Duplicate Alpha Unit" },
                { ref: "unit-beta" }
              ]
            },
            {
              id: "booklet:alpha",
              title: "Duplicate Booklet",
              unit: { id: "unit-gamma", name: "Gamma Unit" }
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
          bookletKey: "booklet:alpha",
          displayLabel: "Booklet booklet alpha",
          unitEntries: [
            {
              unitKey: "unit-alpha",
              displayLabel: "Alpha Unit",
              description: "Alpha setup",
              content: "Solve the alpha prompt."
            },
            { unitKey: "unit-beta", displayLabel: "Unit unit beta" },
            { unitKey: "unit-gamma", displayLabel: "Gamma Unit" }
          ]
        }
      ]
    }
  );
}

export async function checkNativeJson(
  { requestJson }: Pick<IntegrationHttp, "requestJson">
): Promise<void> {
  const tenantKey = "integration-tenant-json-maps";
  const workspaceKey = "integration-workspace-json-maps";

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
      fileName: "json-mapped-manifest.json",
      mediaType: "application/json",
      sourceDocument: {
        contentStructure: {
          booklets: {
            "booklet:mapped": {
              title: "Mapped Booklet",
              units: {
                "unit:mapped-a": {
                  title: "Mapped Unit A",
                  body: "Use mapped body A."
                },
                "unit:mapped-b": "Mapped Unit B",
                "unit:mapped-c": {
                  displayName: "Mapped Unit C",
                  description: "Mapped setup C",
                  definition: "Use mapped definition C."
                }
              }
            }
          }
        }
      }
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
              originalUnitId?: string;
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
          bookletKey: "booklet:mapped",
          displayLabel: "Mapped Booklet",
          unitEntries: [
            {
              unitKey: "unit:mapped-a",
              displayLabel: "Mapped Unit A",
              content: "Use mapped body A."
            },
            { unitKey: "unit:mapped-b", displayLabel: "Mapped Unit B" },
            {
              unitKey: "unit:mapped-c",
              displayLabel: "Mapped Unit C",
              description: "Mapped setup C",
              content: "Use mapped definition C."
            }
          ]
        }
      ]
    }
  );
}

export async function checkNestedJsonManifest(
  { requestJson }: Pick<IntegrationHttp, "requestJson">
): Promise<void> {
  const tenantKey = "integration-tenant-package-manifest";
  const workspaceKey = "integration-workspace-package-manifest";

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
      fileName: "testcenter-package-manifest.json",
      mediaType: "application/json",
      sourceDocument: JSON.stringify({
        testcenter: {
          package: {
            tests: [
              {
                identifier: "test:math",
                booklets: [
                  {
                    identifier: "booklet:math-a",
                    label: "Math A",
                    resources: [
                      { path: "units/addition.xml", title: "Addition" },
                      { fileName: "units/subtraction.xml", displayName: "Subtraction" },
                      "units/multiplication.xml"
                    ]
                  }
                ]
              },
              {
                assessment: {
                  testlet: {
                    assessmentTestId: "booklet:reading",
                    displayName: "Reading",
                    module: { moduleId: "unit-reading", label: "Reading Unit" }
                  }
                }
              }
            ]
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
          bookletKey: "booklet:math-a",
          displayLabel: "Math A",
          unitEntries: [
            { unitKey: "units/addition.xml", displayLabel: "Addition" },
            { unitKey: "units/subtraction.xml", displayLabel: "Subtraction" },
            {
              unitKey: "units/multiplication.xml",
              displayLabel: "Unit units/multiplication.xml"
            }
          ]
        },
        {
          bookletKey: "booklet:reading",
          displayLabel: "Reading",
          unitEntries: [
            { unitKey: "unit-reading", displayLabel: "Reading Unit" }
          ]
        }
      ]
    }
  );
}

export async function checkDelimitedReferences(
  { requestJson }: Pick<IntegrationHttp, "requestJson">
): Promise<void> {
  const tenantKey = "integration-tenant-json-unit-ref-strings";
  const workspaceKey = "integration-workspace-json-unit-ref-strings";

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
      fileName: "unit-ref-strings.json",
      mediaType: "application/json",
      sourceDocument: JSON.stringify({
        manifest: {
          booklets: [
            {
              bookletKey: "booklet:string-refs",
              title: "String Ref Booklet",
              unitRefs: "unit:string-a, unit:string-b; unit:string-c\nunit:string-d"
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
    contentRelease.body.contentReleaseDetail.contentRelease.runtimeSnapshot
      .bookletEntries,
    [
      {
        bookletKey: "booklet:string-refs",
        displayLabel: "String Ref Booklet",
        unitEntries: [
          { unitKey: "unit:string-a", displayLabel: "Unit unit string a" },
          { unitKey: "unit:string-b", displayLabel: "Unit unit string b" },
          { unitKey: "unit:string-c", displayLabel: "Unit unit string c" },
          { unitKey: "unit:string-d", displayLabel: "Unit unit string d" }
        ]
      }
    ]
  );
}

export async function checkOrganizationItems(
  { requestJson }: Pick<IntegrationHttp, "requestJson">
): Promise<void> {
  const tenantKey = "integration-tenant-json-organization";
  const workspaceKey = "integration-workspace-json-organization";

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
      fileName: "imsmanifest.json",
      mediaType: "application/json",
      sourceDocument: JSON.stringify({
        manifest: {
          organizations: [
            {
              identifier: "ORG-1",
              items: [
                {
                  identifier: "BOOKLET-ITEM",
                  identifierref: "RES-BOOKLET-A",
                  title: "Booklet A",
                  items: [
                    {
                      identifier: "UNIT-ITEM-1",
                      identifierref: "RES-UNIT-1",
                      title: "Item One"
                    },
                    {
                      identifier: "UNIT-ITEM-2",
                      identifierref: "RES-UNIT-2"
                    }
                  ]
                }
              ]
            }
          ],
          resources: [
            {
              identifier: "RES-BOOKLET-A",
              href: "booklets/booklet-a.xml"
            },
            {
              identifier: "RES-UNIT-1",
              href: "units/unit-1.xml"
            },
            {
              identifier: "RES-UNIT-2",
              title: "Item Two",
              files: [{ href: "units/unit-2.xml" }]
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

export async function checkKeyedManifests(
  { requestJson }: Pick<IntegrationHttp, "requestJson">
): Promise<void> {
  const tenantKey = "integration-tenant-json-keyed-ims";
  const workspaceKey = "integration-workspace-json-keyed-ims";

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
      fileName: "imsmanifest-keyed.json",
      mediaType: "application/json",
      sourceDocument: JSON.stringify({
        manifest: {
          defaultOrganization: "ORG-1",
          organizations: {
            "ORG-1": {
              title: "Default Organization",
              items: [
                {
                  identifierref: "RES-BOOKLET-KEYED",
                  title: "Keyed Booklet",
                  item: {
                    identifierref: "RES-UNIT-KEYED",
                    title: "Keyed Unit"
                  }
                }
              ]
            }
          },
          resources: {
            "RES-BOOKLET-KEYED": {
              href: "booklets/keyed-booklet.xml",
              title: "Resource Booklet"
            },
            "RES-UNIT-KEYED": {
              files: [{ href: "items/keyed-unit.xml" }],
              title: "Resource Unit"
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
          bookletKey: "booklets/keyed-booklet.xml",
          displayLabel: "Keyed Booklet",
          unitEntries: [
            { unitKey: "items/keyed-unit.xml", displayLabel: "Keyed Unit" }
          ]
        }
      ]
    }
  );
}

export async function checkDefaultOrganization(
  { requestJson }: Pick<IntegrationHttp, "requestJson">
): Promise<void> {
  const tenantKey = "integration-tenant-json-default-organization";
  const workspaceKey = "integration-workspace-json-default-organization";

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
      fileName: "imsmanifest-default-organization.json",
      mediaType: "application/json",
      sourceDocument: JSON.stringify({
        manifest: {
          defaultOrganization: "ORG-DEFAULT",
          organizations: [
            {
              identifier: "ORG-DISTRACTOR",
              items: [
                {
                  identifierref: "RES-BOOKLET-DISTRACTOR",
                  title: "Distractor Booklet",
                  items: [{ identifierref: "RES-UNIT-DISTRACTOR" }]
                }
              ]
            },
            {
              identifier: "ORG-DEFAULT",
              items: [
                {
                  identifierref: "RES-BOOKLET-DEFAULT",
                  title: "Default Booklet",
                  items: [
                    {
                      identifierref: "RES-UNIT-DEFAULT",
                      title: "Default Unit"
                    }
                  ]
                }
              ]
            }
          ],
          resources: [
            {
              identifier: "RES-BOOKLET-DISTRACTOR",
              href: "booklets/distractor.xml"
            },
            {
              identifier: "RES-UNIT-DISTRACTOR",
              href: "items/distractor.xml"
            },
            {
              identifier: "RES-BOOKLET-DEFAULT",
              href: "booklets/default.xml"
            },
            {
              identifier: "RES-UNIT-DEFAULT",
              href: "items/default.xml"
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
