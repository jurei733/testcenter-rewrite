import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { brotliDecompressSync } from "node:zlib";
import { originalTestcenterCorpusRoot } from "../fixtures/corpus.js";
import { createZipBase64 } from "../fixtures/zip.js";
import type { IntegrationHttp } from "../http.js";

export async function checkRootSample(
  { baseUrl, requestJson }: Pick<IntegrationHttp, "baseUrl" | "requestJson">
): Promise<void> {
  type PinnedFixture = {
    fixture: string;
    sourcePath: string;
    sha256: string;
    encoding?: "base64" | "brotli-base64";
  };
  type SamplePackage = {
    booklet: PinnedFixture & {
      bookletKey: string;
      unitKeys: string[];
    };
    additionalBooklets: Array<
      [fixture: string, bookletKey: string, sha256: string]
    >;
    units: Array<PinnedFixture & { unitKey: string; playerKey: string }>;
    definition: PinnedFixture;
    codingScheme: PinnedFixture & { encoding: "base64" };
    player: PinnedFixture & {
      encoding: "brotli-base64";
      playerKey: string;
    };
    resourcePackage: PinnedFixture & { encoding: "base64" };
    roster: PinnedFixture & {
      encoding: "base64";
      participantLoginKeys: string[];
      operationalLoginKeys: string[];
    };
  };
  const corpus = JSON.parse(
    readFileSync(resolve(originalTestcenterCorpusRoot, "corpus.json"), "utf8")
  ) as { currentOriginalSamplePackage: SamplePackage };
  const expectation = corpus.currentOriginalSamplePackage;
  assert.ok(expectation);
  const readPinnedFixture = (fixture: PinnedFixture): Buffer => {
    const stored = readFileSync(
      resolve(originalTestcenterCorpusRoot, fixture.fixture)
    );
    const decoded =
      fixture.encoding === "base64" || fixture.encoding === "brotli-base64"
        ? Buffer.from(stored.toString("utf8").trim(), "base64")
        : stored;
    const source =
      fixture.encoding === "brotli-base64"
        ? brotliDecompressSync(decoded)
        : decoded;
    assert.equal(
      createHash("sha256").update(source).digest("hex"),
      fixture.sha256,
      fixture.sourcePath
    );
    return source;
  };

  const tenantKey = "integration-tenant-original-sample-package";
  const workspaceKey = "integration-workspace-original-sample-package";
  await requestJson("/api/v1/platform/tenants", {
    method: "POST",
    body: { tenantKey, displayName: tenantKey }
  });
  await requestJson(`/api/v1/tenants/${tenantKey}/workspaces`, {
    method: "POST",
    body: { workspaceKey, displayName: workspaceKey }
  });

  const files = [
    {
      fileName: "Booklet.xml",
      mediaType: "application/xml",
      fixture: expectation.booklet
    },
    {
      fileName: "Unit.xml",
      mediaType: "application/xml",
      fixture: expectation.units[0]!
    },
    {
      fileName: "Unit2.xml",
      mediaType: "application/xml",
      fixture: expectation.units[1]!
    },
    {
      fileName: "SAMPLE_UNITCONTENTS.HTM",
      mediaType: "text/html",
      fixture: expectation.definition
    },
    {
      fileName: "verona-player-simple-6.0.html",
      mediaType: "text/html",
      fixture: expectation.player
    },
    {
      fileName: "coding-scheme.vocs.json",
      mediaType: "application/json",
      fixture: expectation.codingScheme
    },
    {
      fileName: "sample_resource_package.itcr.zip",
      mediaType: "application/zip",
      fixture: expectation.resourcePackage
    }
  ];
  const sourcePackages: Array<{
    sourcePackageId: string;
    fileName: string;
  }> = [];
  for (const file of files) {
    const source = readPinnedFixture(file.fixture);
    const upload = await requestJson<{
      sourcePackage: { sourcePackageId: string; fileName: string };
    }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages`, {
      method: "POST",
      body: {
        fileName: file.fileName,
        mediaType: file.mediaType,
        sourceDocument:
          file.fixture.encoding === "base64"
            ? `data:${file.mediaType};base64,${source.toString("base64")}`
            : source.toString("utf8")
      }
    });
    assert.equal(upload.status, 201, file.fileName);
    sourcePackages.push(upload.body.sourcePackage);
  }

  const imported = await requestJson<{
    importJob: {
      sourcePackageId: string;
      status: string;
      diagnostics: Array<{ code: string; severity: string }>;
    };
    stagedContentRelease: { contentReleaseId: string } | null;
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/import-jobs`, {
    method: "POST",
    body: { sourcePackageId: sourcePackages[0]!.sourcePackageId }
  });
  assert.equal(imported.status, 201);
  assert.equal(
    imported.body.importJob.status,
    "completed",
    JSON.stringify(imported.body.importJob.diagnostics)
  );
  assert.equal(
    imported.body.importJob.diagnostics.some(
      diagnostic => diagnostic.severity === "error"
    ),
    false,
    JSON.stringify(imported.body.importJob.diagnostics)
  );
  assert.notEqual(
    imported.body.importJob.sourcePackageId,
    sourcePackages[0]!.sourcePackageId
  );
  const contentReleaseId = imported.body.stagedContentRelease?.contentReleaseId;
  assert.ok(contentReleaseId);

  const assembledDetail = await requestJson<{
    sourcePackageDetail: {
      sourcePackage: { fileName: string };
      dependencyGraph: {
        edges: Array<{ relationshipType: string }>;
      };
    };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}` +
      `/source-packages/${imported.body.importJob.sourcePackageId}`
  );
  assert.equal(
    assembledDetail.body.sourcePackageDetail.sourcePackage.fileName,
    "Booklet.workspace-dependencies.zip"
  );
  assert.equal(
    assembledDetail.body.sourcePackageDetail.dependencyGraph.edges.filter(
      edge => edge.relationshipType === "assembled_from"
    ).length,
    files.length
  );

  const release = await requestJson<{
    contentReleaseDetail: {
      contentRelease: {
        runtimeSnapshot: {
          bookletEntries: Array<{
            bookletKey: string;
            unitEntries: Array<{
              unitKey: string;
              originalUnitId?: string;
              playerKey?: string;
              unitDefinition?: string;
              codingScheme?: { variableCodings: Array<Record<string, unknown>> };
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
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}` +
      `/content-releases/${contentReleaseId}`
  );
  assert.equal(release.status, 200);
  const snapshot =
    release.body.contentReleaseDetail.contentRelease.runtimeSnapshot;
  const booklet = snapshot.bookletEntries.find(
    candidate => candidate.bookletKey === expectation.booklet.bookletKey
  );
  assert.ok(booklet);
  assert.deepEqual(
    booklet.unitEntries.map(unit => unit.unitKey),
    expectation.booklet.unitKeys
  );
  const firstUnit = booklet.unitEntries[0];
  const secondUnit = booklet.unitEntries[1];
  const repeatedUnit = booklet.unitEntries[2];
  assert.equal(firstUnit?.playerKey, expectation.units[0]?.playerKey);
  assert.equal(
    firstUnit?.unitDefinition,
    readPinnedFixture(expectation.definition).toString("utf8").trim()
  );
  assert.equal(secondUnit?.playerKey, expectation.units[1]?.playerKey);
  assert.ok((secondUnit?.codingScheme?.variableCodings.length ?? 0) > 0);
  assert.equal(repeatedUnit?.originalUnitId, expectation.units[0]?.unitKey);
  assert.equal(repeatedUnit?.unitDefinition, firstUnit?.unitDefinition);
  assert.deepEqual(
    new Set(snapshot.playerEntries?.map(player => player.playerKey)),
    new Set(expectation.units.map(unit => unit.playerKey))
  );
  assert.ok(
    snapshot.playerEntries?.every(
      player =>
        player.html ===
        readPinnedFixture(expectation.player).toString("utf8")
    )
  );
  const resource = snapshot.resourceEntries?.find(
    entry => entry.resourcePath === "sample_resource_package/file.text"
  );
  assert.ok(resource);
  assert.equal(
    Buffer.from(resource.dataBase64, "base64").toString("utf8"),
    'This content was fetched dynamically by the player via directDownloadUrl from resource-package "sample_resource_package".\n'
  );

  for (const [index, [fixture, bookletKey, sha256]] of
    expectation.additionalBooklets.entries()) {
    const document = Buffer.from(
      readFileSync(
        resolve(originalTestcenterCorpusRoot, fixture),
        "utf8"
      ).trim(),
      "base64"
    );
    assert.equal(createHash("sha256").update(document).digest("hex"), sha256);
    const additionalSource = await requestJson<{
      sourcePackage: { sourcePackageId: string };
    }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages`, {
      method: "POST",
      body: {
        fileName: `Booklet${index + 2}.xml`,
        mediaType: "application/xml",
        sourceDocument: document.toString("utf8")
      }
    });
    assert.equal(additionalSource.status, 201, bookletKey);
    const additionalImport = await requestJson<{
      importJob: {
        status: string;
        diagnostics: Array<{ code: string; severity: string }>;
      };
      stagedContentRelease: {
        runtimeSnapshot: {
          bookletEntries: Array<{ bookletKey: string }>;
        };
      } | null;
    }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/import-jobs`, {
      method: "POST",
      body: {
        sourcePackageId: additionalSource.body.sourcePackage.sourcePackageId
      }
    });
    assert.equal(
      additionalImport.body.importJob.status,
      "completed",
      JSON.stringify(additionalImport.body.importJob.diagnostics)
    );
    assert.equal(
      additionalImport.body.stagedContentRelease?.runtimeSnapshot.bookletEntries[0]
        ?.bookletKey,
      bookletKey
    );
  }

  const activation = await requestJson(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}` +
      `/content-releases/${contentReleaseId}/activate`,
    { method: "POST", body: {} }
  );
  assert.equal(activation.status, 200);
  const originalRoster = readPinnedFixture(expectation.roster).toString("utf8");
  const rosterImport = await requestJson<{
    items: Array<{
      loginKey: string;
      validationWarnings: Array<{ code: string }>;
      viewSettings?: {
        theme?: string;
        codeInput?: { type: string; length?: number };
      };
    }>;
    operationalLoginCandidates: Array<{
      loginKey: string;
      monitorBookletVisibility: "visible" | "collapsed" | "hidden";
    }>;
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/participant-roster`,
    {
      method: "POST",
      body: { rosterText: originalRoster }
    }
  );
  assert.equal(rosterImport.status, 201);
  assert.deepEqual(
    rosterImport.body.items.map(item => item.loginKey).sort(),
    [...expectation.roster.participantLoginKeys].sort()
  );
  assert.deepEqual(
    rosterImport.body.items.find(item => item.loginKey === "test2")
      ?.viewSettings,
    { theme: "Sekundar", codeInput: { type: "keypad-numbers", length: 3 } }
  );
  assert.deepEqual(
    rosterImport.body.operationalLoginCandidates.map(item => item.loginKey).sort(),
    [...expectation.roster.operationalLoginKeys].sort()
  );
  assert.equal(
    rosterImport.body.operationalLoginCandidates.find(
      item => item.loginKey === "test-group-monitor-2"
    )?.monitorBookletVisibility,
    "hidden"
  );
  assert.deepEqual(
    rosterImport.body.items.find(item => item.loginKey === "test-no-pw")
      ?.validationWarnings,
    []
  );
  const signIn = await requestJson<{
    participantSession: { participantSessionId: string; executionMode?: string };
  }>("/api/v1/participant/auth/sign-in", {
    method: "POST",
    body: { tenantKey, workspaceKey, loginKey: "test-no-pw" }
  });
  assert.equal(signIn.status, 200);
  assert.equal(signIn.body.participantSession.executionMode, "run-hot-restart");
  const participantSessionId =
    signIn.body.participantSession.participantSessionId;
  const resumed = await requestJson<{
    testRun: { testRunId: string; currentUnitKey: string | null };
  }>(`/api/v1/participant/sessions/${participantSessionId}/resume`, {
    method: "POST",
    body: { bookletKey: expectation.booklet.bookletKey }
  });
  assert.equal(resumed.status, 200);
  assert.equal(
    resumed.body.testRun.currentUnitKey,
    expectation.units[0]?.unitKey
  );
  const currentState = await requestJson<{
    currentRunState: {
      currentUnit: {
        unitKey: string | null;
        player?: { playerKey: string; html: string } | null;
        unitDefinition?: string | null;
      };
      resourceBasePath?: string;
    };
  }>(`/api/v1/participant/sessions/${participantSessionId}/current-state`);
  assert.equal(
    currentState.body.currentRunState.currentUnit.unitKey,
    expectation.units[0]?.unitKey
  );
  assert.equal(
    currentState.body.currentRunState.currentUnit.player?.playerKey,
    expectation.units[0]?.playerKey
  );
  assert.equal(
    currentState.body.currentRunState.currentUnit.unitDefinition,
    firstUnit?.unitDefinition
  );
  const resourceResponse = await fetch(
    `${baseUrl}${currentState.body.currentRunState.resourceBasePath}` +
      "/sample_resource_package/file.text"
  );
  assert.equal(resourceResponse.status, 200);
  assert.equal(
    await resourceResponse.text(),
    'This content was fetched dynamically by the player via directDownloadUrl from resource-package "sample_resource_package".\n'
  );
}

export async function checkRosterDependencies(
  { requestJson }: Pick<IntegrationHttp, "requestJson">
): Promise<void> {
  const tenantKey = "integration-tenant-testtakers-booklet-dependencies";
  const workspaceKey = "integration-workspace-testtakers-booklet-dependencies";
  await requestJson("/api/v1/platform/tenants", {
    method: "POST",
    body: { tenantKey, displayName: tenantKey }
  });
  await requestJson(`/api/v1/tenants/${tenantKey}/workspaces`, {
    method: "POST",
    body: { workspaceKey, displayName: workspaceKey }
  });

  const bookletKey = "BOOKLET.ROSTER-GRAPH";
  const unitKey = "UNIT.ROSTER-GRAPH";
  const looseFiles = [
    {
      fileName: "Unit-roster-graph.xml",
      sourceDocument: [
        "<Unit>",
        `  <Metadata><Id>${unitKey}</Id><Label>Roster graph unit</Label></Metadata>`,
        "  <Definition>Roster graph definition</Definition>",
        "</Unit>"
      ].join("\n")
    },
    {
      fileName: "Booklet-roster-graph.xml",
      sourceDocument: [
        "<Booklet>",
        `  <Metadata><Id>${bookletKey}</Id><Label>Roster graph booklet</Label></Metadata>`,
        `  <Units><Unit id="${unitKey}" label="Roster graph unit" /></Units>`,
        "</Booklet>"
      ].join("\n")
    },
    {
      fileName: "Testtakers-roster-graph.json",
      mediaType: "application/json",
      sourceDocument: JSON.stringify({
        metadata: { description: "Roster dependency graph" },
        groups: [
          {
            id: "roster-graph",
            label: "Roster graph",
            logins: [
              {
                name: "roster-graph-login",
                mode: "run-hot-return",
                booklets: [
                  {
                    id: bookletKey,
                    codes: "code-a",
                    state: "variant:one"
                  }
                ]
              }
            ]
          }
        ]
      })
    }
  ];
  const uploadedSourcePackages: Array<{ sourcePackageId: string }> = [];
  for (const file of looseFiles) {
    const upload = await requestJson<{
      sourcePackage: { sourcePackageId: string };
    }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages`, {
      method: "POST",
      body: { mediaType: "application/xml", ...file }
    });
    assert.equal(upload.status, 201, file.fileName);
    uploadedSourcePackages.push(upload.body.sourcePackage);
  }

  const automaticImport = await requestJson<{
    importJob: {
      sourcePackageId: string;
      status: string;
      diagnostics: Array<{ code: string }>;
    };
    stagedContentRelease: { contentReleaseId: string } | null;
    participantRosterImport?: {
      importedCount: number;
      updatedCount: number;
      operationalLoginCandidateCount: number;
      sourceFileNames: string[];
    };
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/import-jobs`, {
    method: "POST",
    body: {
      sourcePackageId: uploadedSourcePackages[2]!.sourcePackageId
    }
  });
  assert.equal(
    automaticImport.body.importJob.status,
    "completed",
    JSON.stringify(automaticImport.body.importJob.diagnostics)
  );
  assert.deepEqual(automaticImport.body.importJob.diagnostics, []);
  assert.notEqual(
    automaticImport.body.importJob.sourcePackageId,
    uploadedSourcePackages[2]!.sourcePackageId
  );
  assert.ok(automaticImport.body.stagedContentRelease?.contentReleaseId);
  assert.deepEqual(automaticImport.body.participantRosterImport, {
    sourceFileNames: ["Testtakers-roster-graph.json"],
    importedCount: 1,
    updatedCount: 0,
    operationalLoginCandidateCount: 0
  });
  const importedRoster = await requestJson<{
    items: Array<{
      loginKey: string;
      bookletAssignments: Array<{
        assignmentKey: string;
        bookletKey: string;
        statePreset: Record<string, string>;
        accessCodes?: string[];
      }>;
    }>;
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/participant-roster`);
  assert.deepEqual(importedRoster.body.items, [
    {
      ...importedRoster.body.items[0],
      loginKey: "roster-graph-login",
      bookletAssignments: [
        {
          assignmentKey: `${bookletKey}#variant:one`,
          bookletKey,
          statePreset: { variant: "one" },
          accessCodes: ["code-a"]
        }
      ]
    }
  ]);

  const assembledDetail = await requestJson<{
    sourcePackageDetail: {
      sourcePackage: { fileName: string };
      dependencyGraph: { edges: Array<{ relationshipType: string }> };
    };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}` +
      `/source-packages/${automaticImport.body.importJob.sourcePackageId}`
  );
  assert.equal(
    assembledDetail.body.sourcePackageDetail.sourcePackage.fileName,
    "Testtakers-roster-graph.workspace-dependencies.zip"
  );
  assert.equal(
    assembledDetail.body.sourcePackageDetail.dependencyGraph.edges.filter(
      edge => edge.relationshipType === "assembled_from"
    ).length,
    3
  );

  const missingLooseRosterUpload = await requestJson<{
    sourcePackage: { sourcePackageId: string };
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages`, {
    method: "POST",
    body: {
      fileName: "Testtakers-missing-booklet.xml",
      mediaType: "application/xml",
      sourceDocument: [
        "<Testtakers>",
        '  <Group id="missing-booklet" label="Missing booklet">',
        '    <Login name="missing-booklet-login">',
        "      <Booklet>BOOKLET.DOES-NOT-EXIST</Booklet>",
        "    </Login>",
        "  </Group>",
        "</Testtakers>"
      ].join("\n")
    }
  });
  assert.equal(missingLooseRosterUpload.status, 201);
  const missingLooseRosterImport = await requestJson<{
    importJob: { status: string; diagnostics: Array<{ code: string }> };
    stagedContentRelease: null;
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/import-jobs`, {
    method: "POST",
    body: {
      sourcePackageId:
        missingLooseRosterUpload.body.sourcePackage.sourcePackageId
    }
  });
  assert.equal(missingLooseRosterImport.body.importJob.status, "failed");
  assert.deepEqual(
    missingLooseRosterImport.body.importJob.diagnostics.map(
      diagnostic => diagnostic.code
    ),
    ["source_document_testtakers_booklet_missing"]
  );
  assert.equal(missingLooseRosterImport.body.stagedContentRelease, null);

  const missingZipPayload = createZipBase64([
    {
      fileName: "imsmanifest.xml",
      content: [
        '<manifest identifier="missing-testtakers-booklet">',
        "  <resources>",
        '    <resource identifier="ROSTER.MISSING" href="Testtakers.json" />',
        "  </resources>",
        "</manifest>"
      ].join("\n")
    },
    {
      fileName: "Testtakers.json",
      content: JSON.stringify({
        metadata: { description: "Missing ZIP booklet" },
        groups: [
          {
            id: "missing-zip-booklet",
            label: "Missing ZIP booklet",
            logins: [
              {
                name: "missing-zip-booklet-login",
                mode: "run-hot-return",
                booklets: [{ id: "BOOKLET.NOT-IN-ZIP" }]
              }
            ]
          }
        ]
      })
    }
  ]);
  const missingZipUpload = await requestJson<{
    sourcePackage: { sourcePackageId: string };
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages`, {
    method: "POST",
    body: {
      fileName: "missing-testtakers-booklet.zip",
      mediaType: "application/zip",
      sourceDocument: `data:application/zip;base64,${missingZipPayload}`
    }
  });
  assert.equal(missingZipUpload.status, 201);
  const missingZipImport = await requestJson<{
    importJob: { status: string; diagnostics: Array<{ code: string }> };
    stagedContentRelease: null;
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/import-jobs`, {
    method: "POST",
    body: { sourcePackageId: missingZipUpload.body.sourcePackage.sourcePackageId }
  });
  assert.equal(missingZipImport.body.importJob.status, "failed");
  assert.ok(
    missingZipImport.body.importJob.diagnostics.some(
      diagnostic =>
        diagnostic.code === "source_document_testtakers_booklet_missing"
    )
  );
  assert.equal(missingZipImport.body.stagedContentRelease, null);
}

export async function checkInvalidRosterJson(
  { requestJson }: Pick<IntegrationHttp, "requestJson">
): Promise<void> {
  const tenantKey = "integration-tenant-invalid-testtakers-json";
  await requestJson("/api/v1/platform/tenants", {
    method: "POST",
    body: { tenantKey, displayName: tenantKey }
  });

  const malformedPackageCases = [
    {
      workspaceKey: "invalid-testtakers-json-standalone",
      fileName: "Testtakers-invalid-booklet.json",
      mediaType: "application/json",
      sourceDocument: JSON.stringify({
        metadata: { description: "Invalid booklet assignment" },
        groups: [
          {
            id: "invalid-booklet-group",
            label: "Invalid booklet group",
            logins: [
              {
                name: "invalid-booklet-login",
                mode: "run-hot-return",
                booklets: [{}]
              }
            ]
          }
        ]
      }),
      expectedReason: "$.groups[0].logins[0].booklets[0].id"
    },
    {
      workspaceKey: "invalid-testtakers-json-zip",
      fileName: "invalid-testtakers-json.zip",
      mediaType: "application/zip",
      sourceDocument: `data:application/zip;base64,${createZipBase64([
        {
          fileName: "imsmanifest.xml",
          content: [
            '<manifest identifier="invalid-testtakers-json">',
            "  <resources>",
            '    <resource identifier="BOOKLET.INVALID-ROSTER" href="Booklet.xml" />',
            '    <resource identifier="ROSTER.INVALID" href="config/Participants.json" />',
            "  </resources>",
            "</manifest>"
          ].join("\n")
        },
        {
          fileName: "Booklet.xml",
          content: [
            "<Booklet>",
            "  <Metadata><Id>BOOKLET.INVALID-ROSTER</Id><Label>Invalid roster</Label></Metadata>",
            "  <Units />",
            "</Booklet>"
          ].join("\n")
        },
        {
          fileName: "config/Participants.json",
          content: JSON.stringify({
            metadata: { description: "Unsupported login mode" },
            groups: [
              {
                id: "unsupported-mode-group",
                label: "Unsupported mode group",
                logins: [
                  {
                    name: "unsupported-mode-login",
                    mode: "run-unknown",
                    booklets: [{ id: "BOOKLET.INVALID-ROSTER" }]
                  }
                ]
              }
            ]
          })
        }
      ])}`,
      expectedReason: "$.groups[0].logins[0].mode"
    },
    {
      workspaceKey: "invalid-testtakers-json-view-settings",
      fileName: "Testtakers-invalid-view-settings.json",
      mediaType: "application/json",
      sourceDocument: JSON.stringify({
        metadata: { description: "Invalid view settings" },
        groups: [
          {
            id: "invalid-view-settings-group",
            label: "Invalid view settings group",
            logins: [
              {
                name: "invalid-view-settings-login",
                mode: "run-hot-return",
                viewSettings: {
                  codeInput: { type: "keypad-numbers", length: 2 }
                }
              }
            ]
          }
        ]
      }),
      expectedReason: "$.groups[0].logins[0].viewSettings.codeInput.length"
    },
    {
      workspaceKey: "invalid-testtakers-json-profile-reference",
      fileName: "Testtakers-invalid-profile-reference.json",
      mediaType: "application/json",
      sourceDocument: JSON.stringify({
        metadata: { description: "Unknown monitor profile reference" },
        profiles: { groupMonitor: [{ id: "known-profile" }] },
        groups: [
          {
            id: "invalid-profile-reference-group",
            label: "Invalid profile reference group",
            logins: [
              {
                name: "invalid-profile-reference-login",
                mode: "monitor-group",
                profiles: [{ id: "missing-profile" }]
              }
            ]
          }
        ]
      }),
      expectedReason:
        "$.groups[0].logins[0].profiles[0].id references unknown monitor profile 'missing-profile'"
    },
    {
      workspaceKey: "invalid-testtakers-json-state-preset",
      fileName: "Testtakers-invalid-state-preset.json",
      mediaType: "application/json",
      sourceDocument: JSON.stringify({
        metadata: { description: "Invalid Booklet state preset" },
        groups: [
          {
            id: "invalid-state-preset-group",
            label: "Invalid state preset group",
            logins: [
              {
                name: "invalid-state-preset-login",
                mode: "run-hot-return",
                booklets: [
                  { id: "BOOKLET.INVALID-STATE", state: "Language:de" }
                ]
              }
            ]
          }
        ]
      }),
      expectedReason:
        "$.groups[0].logins[0].booklets[0].state must use state-id:option-id pairs"
    }
  ];

  for (const malformedCase of malformedPackageCases) {
    await requestJson(`/api/v1/tenants/${tenantKey}/workspaces`, {
      method: "POST",
      body: {
        workspaceKey: malformedCase.workspaceKey,
        displayName: malformedCase.workspaceKey
      }
    });
    const upload = await requestJson<{
      sourcePackage: { sourcePackageId: string };
    }>(
      `/api/v1/tenants/${tenantKey}/workspaces/${malformedCase.workspaceKey}/source-packages`,
      {
        method: "POST",
        body: {
          fileName: malformedCase.fileName,
          mediaType: malformedCase.mediaType,
          sourceDocument: malformedCase.sourceDocument
        }
      }
    );
    assert.equal(upload.status, 201, malformedCase.fileName);

    const importResult = await requestJson<{
      importJob: {
        status: string;
        diagnostics: Array<{ code: string; message: string }>;
      };
      stagedContentRelease: null;
    }>(
      `/api/v1/tenants/${tenantKey}/workspaces/${malformedCase.workspaceKey}/import-jobs`,
      {
        method: "POST",
        body: { sourcePackageId: upload.body.sourcePackage.sourcePackageId }
      }
    );
    assert.equal(importResult.status, 201, malformedCase.fileName);
    assert.equal(importResult.body.importJob.status, "failed", malformedCase.fileName);
    assert.ok(
      importResult.body.importJob.diagnostics.some(
        diagnostic =>
          diagnostic.code === "source_document_testtakers_json_invalid" &&
          diagnostic.message.includes(malformedCase.expectedReason)
      ),
      JSON.stringify(importResult.body.importJob.diagnostics)
    );
    assert.equal(importResult.body.stagedContentRelease, null);

    const roster = await requestJson<{
      items: unknown[];
      operationalLoginCandidates: unknown[];
    }>(
      `/api/v1/tenants/${tenantKey}/workspaces/${malformedCase.workspaceKey}/participant-roster`
    );
    assert.deepEqual(roster.body.items, []);
    assert.deepEqual(roster.body.operationalLoginCandidates, []);

    const activities = await requestJson<{ items: unknown[] }>(
      `/api/v1/tenants/${tenantKey}/workspaces/${malformedCase.workspaceKey}/activity-events?eventType=participant_roster_imported`
    );
    assert.deepEqual(activities.body.items, []);
  }

  const directWorkspaceKey = "invalid-testtakers-json-direct";
  await requestJson(`/api/v1/tenants/${tenantKey}/workspaces`, {
    method: "POST",
    body: { workspaceKey: directWorkspaceKey, displayName: directWorkspaceKey }
  });
  const directCases: Array<{
    rosterText: Record<string, unknown>;
    expectedReason: string;
  }> = [
    {
      rosterText: {
        groups: [
          {
            id: "direct-missing-metadata-group",
            label: "Direct missing metadata group",
            logins: [
              { name: "direct-missing-metadata", mode: "run-hot-return" }
            ]
          }
        ]
      },
      expectedReason: "$.metadata must be an object"
    },
    {
      rosterText: {
        metadata: { description: "Invalid login mode" },
        groups: [
          {
            id: "direct-invalid-mode-group",
            label: "Direct invalid mode group",
            logins: [{ name: "direct-invalid-mode", mode: "run-unknown" }]
          }
        ]
      },
      expectedReason:
        "$.groups[0].logins[0].mode must be a supported Testtakers login mode"
    },
    {
      rosterText: {
        metadata: { description: "Invalid access window" },
        groups: [
          {
            id: "direct-invalid-window-group",
            label: "Direct invalid window group",
            validFor: 0,
            logins: [
              { name: "direct-invalid-window", mode: "run-hot-return" }
            ]
          }
        ]
      },
      expectedReason:
        "$.groups[0].validFor must be a safe integer of at least 1"
    },
    {
      rosterText: {
        metadata: { description: "Unsafe access duration" },
        groups: [
          {
            id: "direct-unsafe-duration-group",
            label: "Direct unsafe duration group",
            validFor: Number.MAX_SAFE_INTEGER + 1,
            logins: [
              { name: "direct-unsafe-duration", mode: "run-hot-return" }
            ]
          }
        ]
      },
      expectedReason:
        "$.groups[0].validFor must be a safe integer of at least 1"
    },
    {
      rosterText: {
        metadata: { description: "Impossible access date" },
        groups: [
          {
            id: "direct-impossible-date-group",
            label: "Direct impossible date group",
            validFrom: "31/2/2026 08:00",
            logins: [
              { name: "direct-impossible-date", mode: "run-hot-return" }
            ]
          }
        ]
      },
      expectedReason:
        "$.groups[0].validFrom must be a valid dd/mm/yyyy hh:mm timestamp"
    },
    {
      rosterText: {
        metadata: { description: "Reversed access window" },
        groups: [
          {
            id: "direct-reversed-window-group",
            label: "Direct reversed window group",
            validFrom: "2/9/2026 08:00",
            validTo: "1/9/2026 08:00",
            logins: [
              { name: "direct-reversed-window", mode: "run-hot-return" }
            ]
          }
        ]
      },
      expectedReason: "$.groups[0].validFrom must not be after validTo"
    },
    {
      rosterText: {
        metadata: { description: "Duplicate asset assignment" },
        groups: [
          {
            id: "direct-duplicate-asset-group",
            label: "Direct duplicate asset group",
            assetAssignment: [
              { slot: "logo", value: "first.png" },
              { slot: "logo", value: "second.png" }
            ],
            logins: [
              { name: "direct-duplicate-asset", mode: "run-hot-return" }
            ]
          }
        ]
      },
      expectedReason:
        "$.groups[0].assetAssignment must not assign slot 'logo' more than once"
    },
    {
      rosterText: {
        metadata: { description: "Empty asset filename" },
        groups: [
          {
            id: "direct-empty-asset-group",
            label: "Direct empty asset group",
            assetAssignment: [{ slot: "logo", value: "  " }],
            logins: [
              { name: "direct-empty-asset", mode: "run-hot-return" }
            ]
          }
        ]
      },
      expectedReason:
        "$.groups[0].assetAssignment[0].value must be a non-empty string"
    },
    {
      rosterText: {
        metadata: { description: "Invalid monitor profile" },
        profiles: {
          groupMonitor: [
            {
              id: "invalid-filter-profile",
              filters: [{ field: "groupName", not: "yes" }]
            }
          ]
        },
        groups: [
          {
            id: "direct-invalid-profile-group",
            label: "Direct invalid profile group",
            logins: [
              {
                name: "direct-invalid-profile",
                mode: "monitor-group",
                profiles: [{ id: "invalid-filter-profile" }]
              }
            ]
          }
        ]
      },
      expectedReason:
        "$.profiles.groupMonitor[0].filters[0].not must be a boolean when present"
    },
    {
      rosterText: {
        metadata: { description: "Invalid monitor profile setting type" },
        profiles: {
          groupMonitor: [
            { id: "invalid-column-profile", blockColumn: ["show"] }
          ]
        },
        groups: [
          {
            id: "direct-invalid-profile-setting-group",
            label: "Direct invalid profile setting group",
            logins: [
              {
                name: "direct-invalid-profile-setting",
                mode: "monitor-group",
                profiles: [{ id: "invalid-column-profile" }]
              }
            ]
          }
        ]
      },
      expectedReason:
        "$.profiles.groupMonitor[0].blockColumn must be show or hide"
    },
    {
      rosterText: {
        metadata: { description: "Unknown monitor profile reference" },
        profiles: { groupMonitor: [{ id: "known-direct-profile" }] },
        groups: [
          {
            id: "direct-unknown-profile-group",
            label: "Direct unknown profile group",
            logins: [
              {
                name: "direct-unknown-profile",
                mode: "monitor-group",
                profiles: [{ id: "missing-direct-profile" }]
              }
            ]
          }
        ]
      },
      expectedReason:
        "$.groups[0].logins[0].profiles[0].id references unknown monitor profile 'missing-direct-profile'"
    },
    {
      rosterText: {
        metadata: { description: "Conflicting login assignment" },
        groups: [
          {
            id: "direct-conflicting-assignment-group",
            label: "Direct conflicting assignment group",
            logins: [
              {
                name: "direct-conflicting-assignment",
                mode: "run-hot-return",
                booklets: [{ id: "BOOKLET.DIRECT" }],
                profiles: [{ id: "unexpected-profile" }]
              }
            ]
          }
        ]
      },
      expectedReason:
        "$.groups[0].logins[0] must not define both booklets and profiles"
    }
  ];
  for (const directCase of directCases) {
    const directImport = await requestJson<{
      error: string;
      details: { reason: string };
    }>(
      `/api/v1/tenants/${tenantKey}/workspaces/${directWorkspaceKey}/participant-roster`,
      {
        method: "POST",
        body: { rosterText: directCase.rosterText }
      }
    );
    assert.equal(directImport.status, 400);
    assert.equal(directImport.body.error, "participant_roster_json_invalid");
    assert.equal(directImport.body.details.reason, directCase.expectedReason);
  }

  const directRoster = await requestJson<{
    items: unknown[];
    operationalLoginCandidates: unknown[];
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${directWorkspaceKey}/participant-roster`
  );
  assert.deepEqual(directRoster.body.items, []);
  assert.deepEqual(directRoster.body.operationalLoginCandidates, []);
  const directActivities = await requestJson<{ items: unknown[] }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${directWorkspaceKey}/activity-events?eventType=participant_roster_imported`
  );
  assert.deepEqual(directActivities.body.items, []);
}
