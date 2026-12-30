import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { originalTestcenterCorpusRoot } from "../fixtures/corpus.js";
import type { IntegrationHttp } from "../http.js";

export async function checkLooseDependencies(
  { baseUrl, requestJson }: Pick<IntegrationHttp, "baseUrl" | "requestJson">
): Promise<void> {
  type AdaptiveDependencyPackage = {
    bookletFixture: string;
    unitFixture: string;
    codingSchemeFixture: string;
    playerFixture: string;
    bookletKey: string;
    playerKey: string;
  };
  const corpus = JSON.parse(
    readFileSync(resolve(originalTestcenterCorpusRoot, "corpus.json"), "utf8")
  ) as {
    adaptiveDependencyPackages: AdaptiveDependencyPackage[];
  };
  const expectation = corpus.adaptiveDependencyPackages[0];
  assert.ok(expectation);

  const tenantKey = "integration-tenant-original-loose-assembly";
  const workspaceKey = "integration-workspace-original-loose-assembly";
  await requestJson("/api/v1/platform/tenants", {
    method: "POST",
    body: { tenantKey, displayName: tenantKey }
  });
  await requestJson(`/api/v1/tenants/${tenantKey}/workspaces`, {
    method: "POST",
    body: { workspaceKey, displayName: workspaceKey }
  });

  const fixtures = [
    { fileName: "Booklet2.xml", fixture: expectation.bookletFixture },
    { fileName: "Unit2.xml", fixture: expectation.unitFixture },
    {
      fileName: "coding-scheme.vocs.json",
      fixture: expectation.codingSchemeFixture
    },
    {
      fileName: "verona-player-simple-6.0.html",
      fixture: expectation.playerFixture
    }
  ];
  const sourcePackages: Array<{ sourcePackageId: string; fileName: string }> = [];
  for (const fixture of fixtures) {
    const upload = await requestJson<{
      sourcePackage: { sourcePackageId: string; fileName: string };
    }>(
      `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages`,
      {
        method: "POST",
        body: {
          fileName: fixture.fileName,
          mediaType: fixture.fileName.endsWith(".json")
            ? "application/json"
            : fixture.fileName.endsWith(".html")
              ? "text/html"
              : "application/xml",
          sourceDocument: readFileSync(
            resolve(originalTestcenterCorpusRoot, fixture.fixture),
            "utf8"
          )
        }
      }
    );
    assert.equal(upload.status, 201);
    sourcePackages.push(upload.body.sourcePackage);
  }

  const automaticImport = await requestJson<{
    importJob: {
      sourcePackageId: string;
      status: string;
      diagnostics: Array<{ code: string }>;
    };
    stagedContentRelease: { contentReleaseId: string } | null;
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/import-jobs`,
    {
      method: "POST",
      body: { sourcePackageId: sourcePackages[0]!.sourcePackageId }
    }
  );
  assert.equal(automaticImport.status, 201);
  assert.equal(automaticImport.body.importJob.status, "completed");
  assert.deepEqual(automaticImport.body.importJob.diagnostics, []);
  assert.notEqual(
    automaticImport.body.importJob.sourcePackageId,
    sourcePackages[0]!.sourcePackageId
  );
  assert.ok(automaticImport.body.stagedContentRelease?.contentReleaseId);

  const automaticSnapshotDetail = await requestJson<{
    sourcePackageDetail: {
      sourcePackage: {
        fileName: string;
        mediaType: string;
        status: string;
      };
      dependencyGraph: {
        edges: Array<{
          relationshipType: string;
          toNodeId: string;
        }>;
      };
    };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}` +
      `/source-packages/${automaticImport.body.importJob.sourcePackageId}`
  );
  assert.equal(
    automaticSnapshotDetail.body.sourcePackageDetail.sourcePackage.fileName,
    "Booklet2.workspace-dependencies.zip"
  );
  assert.equal(
    automaticSnapshotDetail.body.sourcePackageDetail.sourcePackage.mediaType,
    "application/zip"
  );
  assert.equal(
    automaticSnapshotDetail.body.sourcePackageDetail.sourcePackage.status,
    "accepted"
  );
  assert.equal(
    automaticSnapshotDetail.body.sourcePackageDetail.dependencyGraph.edges.filter(
      edge => edge.relationshipType === "assembled_from"
    ).length,
    4
  );

  const automaticAssemblyActivity = await requestJson<{
    items: Array<{
      activityEvent: {
        details: {
          assemblyMode?: string;
          rootSourcePackageId?: string;
          sourcePackages?: Array<{ sourcePackageId: string }>;
        };
      };
    }>;
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}` +
      `/activity-events?eventType=source_package_assembled&subjectId=${automaticImport.body.importJob.sourcePackageId}`
  );
  assert.equal(automaticAssemblyActivity.body.items.length, 1);
  assert.equal(
    automaticAssemblyActivity.body.items[0]?.activityEvent.details.assemblyMode,
    "workspace_dependencies"
  );
  assert.equal(
    automaticAssemblyActivity.body.items[0]?.activityEvent.details
      .rootSourcePackageId,
    sourcePackages[0]!.sourcePackageId
  );
  const automaticallyResolvedSourcePackageIds =
    automaticAssemblyActivity.body.items[0]?.activityEvent.details.sourcePackages?.map(
      sourcePackage => sourcePackage.sourcePackageId
    ) ?? [];
  assert.equal(
    automaticallyResolvedSourcePackageIds[0],
    sourcePackages[0]!.sourcePackageId
  );
  assert.deepEqual(
    [...automaticallyResolvedSourcePackageIds].sort(),
    sourcePackages.map(sourcePackage => sourcePackage.sourcePackageId).sort()
  );

  const duplicateUnitReplacement = await requestJson<{
    replacementSourcePackage: { sourcePackageId: string };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages/${sourcePackages[1]!.sourcePackageId}/replacements`,
    {
      method: "POST",
      body: {
        fileName: "Unit2-copy.xml",
        mediaType: "application/xml",
        sourceDocument: readFileSync(
          resolve(originalTestcenterCorpusRoot, expectation.unitFixture),
          "utf8"
        )
      }
    }
  );
  assert.equal(duplicateUnitReplacement.status, 201);
  const dependencyReferenceIds = async (
    sourcePackageId: string
  ): Promise<string[]> => {
    const readiness = await requestJson<{
      deletionReadiness: {
        blockingDependencies: Array<{
          dependencyType: string;
          dependencyId: string;
        }>;
      };
    }>(
      `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}` +
        `/source-packages/${sourcePackageId}/deletion-readiness`
    );
    assert.equal(readiness.status, 200);
    return readiness.body.deletionReadiness.blockingDependencies
      .filter(
        blocker =>
          blocker.dependencyType === "workspace_source_package_reference"
      )
      .map(blocker => blocker.dependencyId);
  };
  assert.deepEqual(
    await dependencyReferenceIds(sourcePackages[1]!.sourcePackageId),
    [sourcePackages[0]!.sourcePackageId]
  );
  assert.deepEqual(
    await dependencyReferenceIds(
      duplicateUnitReplacement.body.replacementSourcePackage.sourcePackageId
    ),
    []
  );
  const ambiguousAutomaticImport = await requestJson<{
    importJob: {
      sourcePackageId: string;
      status: string;
      diagnostics: Array<{
        code: string;
        message: string;
        details?: {
          rootSourcePackageId?: string;
          dependencyReference?: string;
          dependencySelectionRevision?: string;
          selectedDependencySourcePackageIds?: string[];
          candidateSourcePackages?: Array<{
            sourcePackageId: string;
            fileName: string;
          }>;
        };
      }>;
    };
    stagedContentRelease: null;
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/import-jobs`,
    {
      method: "POST",
      body: { sourcePackageId: sourcePackages[0]!.sourcePackageId }
    }
  );
  assert.equal(ambiguousAutomaticImport.status, 201);
  assert.equal(ambiguousAutomaticImport.body.importJob.status, "failed");
  assert.equal(
    ambiguousAutomaticImport.body.importJob.sourcePackageId,
    sourcePackages[0]!.sourcePackageId
  );
  assert.deepEqual(
    ambiguousAutomaticImport.body.importJob.diagnostics.map(
      diagnostic => diagnostic.code
    ),
    ["source_document_workspace_dependency_ambiguous"]
  );
  assert.equal(ambiguousAutomaticImport.body.stagedContentRelease, null);
  const ambiguousDependencyMessage =
    ambiguousAutomaticImport.body.importJob.diagnostics[0]?.message ?? "";
  assert.match(ambiguousDependencyMessage, /'Unit2\.xml' \([^)]+\)/);
  assert.match(ambiguousDependencyMessage, /'Unit2-copy\.xml' \([^)]+\)/);
  const ambiguousDependencyDetails =
    ambiguousAutomaticImport.body.importJob.diagnostics[0]?.details;
  assert.equal(
    ambiguousDependencyDetails?.rootSourcePackageId,
    sourcePackages[0]!.sourcePackageId
  );
  assert.equal(
    ambiguousDependencyDetails?.dependencyReference,
    "UNIT.SAMPLE-2"
  );
  assert.deepEqual(
    ambiguousDependencyDetails?.selectedDependencySourcePackageIds,
    []
  );
  assert.match(
    ambiguousDependencyDetails?.dependencySelectionRevision ?? "",
    /^sha256:[a-f0-9]{64}$/
  );
  assert.deepEqual(
    ambiguousDependencyDetails?.candidateSourcePackages
      ?.map(candidate => ({
        sourcePackageId: candidate.sourcePackageId,
        fileName: candidate.fileName
      }))
      .sort((left, right) => left.fileName.localeCompare(right.fileName)),
    [
      {
        sourcePackageId:
          duplicateUnitReplacement.body.replacementSourcePackage.sourcePackageId,
        fileName: "Unit2-copy.xml"
      },
      {
        sourcePackageId: sourcePackages[1]!.sourcePackageId,
        fileName: "Unit2.xml"
      }
    ]
  );

  const duplicateGuidedSelection = await requestJson<{ error: string }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/import-jobs`,
    {
      method: "POST",
      body: {
        sourcePackageId: sourcePackages[0]!.sourcePackageId,
        dependencySourcePackageIds: [
          duplicateUnitReplacement.body.replacementSourcePackage.sourcePackageId,
          duplicateUnitReplacement.body.replacementSourcePackage.sourcePackageId
        ]
      }
    }
  );
  assert.equal(duplicateGuidedSelection.status, 400);
  assert.equal(
    duplicateGuidedSelection.body.error,
    "source_document_workspace_dependency_selection_duplicate"
  );

  const concurrentDependencyReplacement = await requestJson<{
    replacementSourcePackage: { sourcePackageId: string };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages/${duplicateUnitReplacement.body.replacementSourcePackage.sourcePackageId}/replacements`,
    {
      method: "POST",
      body: {
        fileName: "Unit2-newest.xml",
        mediaType: "application/xml",
        sourceDocument: readFileSync(
          resolve(originalTestcenterCorpusRoot, expectation.unitFixture),
          "utf8"
        )
      }
    }
  );
  assert.equal(concurrentDependencyReplacement.status, 201);

  const staleGuidedSelection = await requestJson<{
    importJob: {
      status: string;
      diagnostics: Array<{ code: string }>;
    };
    stagedContentRelease: null;
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/import-jobs`,
    {
      method: "POST",
      body: {
        sourcePackageId: sourcePackages[0]!.sourcePackageId,
        dependencySourcePackageIds: [
          duplicateUnitReplacement.body.replacementSourcePackage.sourcePackageId
        ],
        dependencySelectionRevision:
          ambiguousDependencyDetails?.dependencySelectionRevision
      }
    }
  );
  assert.equal(staleGuidedSelection.status, 201);
  assert.equal(staleGuidedSelection.body.importJob.status, "failed");
  assert.deepEqual(
    staleGuidedSelection.body.importJob.diagnostics.map(
      diagnostic => diagnostic.code
    ),
    ["source_document_workspace_dependency_selection_stale"]
  );
  assert.equal(staleGuidedSelection.body.stagedContentRelease, null);

  const refreshedAmbiguousImport = await requestJson<{
    importJob: {
      status: string;
      diagnostics: Array<{
        code: string;
        details?: {
          dependencySelectionRevision?: string;
          candidateSourcePackages?: Array<{ sourcePackageId: string }>;
        };
      }>;
    };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/import-jobs`,
    {
      method: "POST",
      body: { sourcePackageId: sourcePackages[0]!.sourcePackageId }
    }
  );
  assert.equal(refreshedAmbiguousImport.status, 201);
  assert.equal(refreshedAmbiguousImport.body.importJob.status, "failed");
  assert.equal(
    refreshedAmbiguousImport.body.importJob.diagnostics[0]?.code,
    "source_document_workspace_dependency_ambiguous"
  );
  assert.equal(
    refreshedAmbiguousImport.body.importJob.diagnostics[0]?.details
      ?.candidateSourcePackages?.length,
    3
  );
  const refreshedDependencySelectionRevision =
    refreshedAmbiguousImport.body.importJob.diagnostics[0]?.details
      ?.dependencySelectionRevision;
  assert.match(
    refreshedDependencySelectionRevision ?? "",
    /^sha256:[a-f0-9]{64}$/
  );
  assert.notEqual(
    refreshedDependencySelectionRevision,
    ambiguousDependencyDetails?.dependencySelectionRevision
  );

  const guidedAutomaticImport = await requestJson<{
    importJob: {
      sourcePackageId: string;
      status: string;
      diagnostics: Array<{ code: string }>;
    };
    stagedContentRelease: { contentReleaseId: string } | null;
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/import-jobs`,
    {
      method: "POST",
      body: {
        sourcePackageId: sourcePackages[0]!.sourcePackageId,
        dependencySourcePackageIds: [
          duplicateUnitReplacement.body.replacementSourcePackage.sourcePackageId
        ],
        dependencySelectionRevision: refreshedDependencySelectionRevision
      }
    }
  );
  assert.equal(guidedAutomaticImport.status, 201);
  assert.equal(guidedAutomaticImport.body.importJob.status, "completed");
  assert.deepEqual(guidedAutomaticImport.body.importJob.diagnostics, []);
  assert.notEqual(
    guidedAutomaticImport.body.importJob.sourcePackageId,
    sourcePackages[0]!.sourcePackageId
  );
  assert.ok(guidedAutomaticImport.body.stagedContentRelease?.contentReleaseId);

  const guidedAssemblyActivity = await requestJson<{
    items: Array<{
      activityEvent: {
        details: {
          assemblyMode?: string;
          dependencySourcePackageIds?: string[];
          sourcePackages?: Array<{
            sourcePackageId: string;
            fileName: string;
          }>;
        };
      };
    }>;
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}` +
      `/activity-events?eventType=source_package_assembled&subjectId=${guidedAutomaticImport.body.importJob.sourcePackageId}`
  );
  assert.deepEqual(
    guidedAssemblyActivity.body.items[0]?.activityEvent.details
      .dependencySourcePackageIds,
    [duplicateUnitReplacement.body.replacementSourcePackage.sourcePackageId]
  );
  const guidedAssemblyMembers =
    guidedAssemblyActivity.body.items[0]?.activityEvent.details.sourcePackages ??
    [];
  assert.equal(guidedAssemblyMembers.length, 4);
  assert.equal(
    guidedAssemblyMembers.some(
      member =>
        member.sourcePackageId ===
        duplicateUnitReplacement.body.replacementSourcePackage.sourcePackageId
    ),
    true
  );
  assert.equal(
    guidedAssemblyMembers.some(
      member => member.sourcePackageId === sourcePackages[1]!.sourcePackageId
    ),
    false
  );
  assert.deepEqual(
    await dependencyReferenceIds(sourcePackages[1]!.sourcePackageId),
    []
  );
  assert.deepEqual(
    await dependencyReferenceIds(
      duplicateUnitReplacement.body.replacementSourcePackage.sourcePackageId
    ),
    [sourcePackages[0]!.sourcePackageId]
  );

  const explicitFileReferenceSeed = await requestJson<{
    sourcePackage: { sourcePackageId: string };
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages`, {
    method: "POST",
    body: {
      fileName: "explicit-file-reference-seed.txt",
      mediaType: "text/plain",
      sourceDocument: "replacement seed"
    }
  });
  assert.equal(explicitFileReferenceSeed.status, 201);
  const explicitFileReferenceRoot = await requestJson<{
    replacementSourcePackage: { sourcePackageId: string };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages/${explicitFileReferenceSeed.body.sourcePackage.sourcePackageId}/replacements`,
    {
      method: "POST",
      body: {
        fileName: "Booklet2-explicit-file-reference.xml",
        mediaType: "application/xml",
        sourceDocument: readFileSync(
          resolve(originalTestcenterCorpusRoot, expectation.bookletFixture),
          "utf8"
        ).replaceAll('id="UNIT.SAMPLE-2"', 'id="Unit2.xml"')
      }
    }
  );
  assert.equal(explicitFileReferenceRoot.status, 201);
  const explicitFileReferenceImport = await requestJson<{
    importJob: {
      sourcePackageId: string;
      status: string;
      diagnostics: Array<{ code: string }>;
    };
    stagedContentRelease: { contentReleaseId: string } | null;
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/import-jobs`,
    {
      method: "POST",
      body: {
        sourcePackageId:
          explicitFileReferenceRoot.body.replacementSourcePackage.sourcePackageId
      }
    }
  );
  assert.equal(explicitFileReferenceImport.status, 201);
  assert.equal(explicitFileReferenceImport.body.importJob.status, "completed");
  assert.deepEqual(explicitFileReferenceImport.body.importJob.diagnostics, []);
  assert.notEqual(
    explicitFileReferenceImport.body.importJob.sourcePackageId,
    explicitFileReferenceRoot.body.replacementSourcePackage.sourcePackageId
  );
  assert.ok(explicitFileReferenceImport.body.stagedContentRelease?.contentReleaseId);

  const assemblyPath =
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}` +
    "/source-package-assemblies";
  const duplicateSelection = await requestJson<{ error: string }>(assemblyPath, {
    method: "POST",
    body: {
      fileName: "invalid.zip",
      sourcePackageIds: [
        sourcePackages[0]!.sourcePackageId,
        sourcePackages[0]!.sourcePackageId
      ]
    }
  });
  assert.equal(duplicateSelection.status, 400);
  assert.equal(
    duplicateSelection.body.error,
    "source_package_assembly_selection_duplicate"
  );

  const unsafePathSource = await requestJson<{
    sourcePackage: { sourcePackageId: string };
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages`, {
    method: "POST",
    body: {
      fileName: "../escape.xml",
      mediaType: "application/xml",
      sourceDocument: "<Unit><Metadata><Id>escape</Id><Label>Escape</Label></Metadata><Definition>escape</Definition></Unit>"
    }
  });
  const unsafePathAssembly = await requestJson<{ error: string }>(assemblyPath, {
    method: "POST",
    body: {
      fileName: "invalid-path.zip",
      sourcePackageIds: [
        sourcePackages[0]!.sourcePackageId,
        unsafePathSource.body.sourcePackage.sourcePackageId
      ]
    }
  });
  assert.equal(unsafePathAssembly.status, 400);
  assert.equal(
    unsafePathAssembly.body.error,
    "source_package_assembly_path_invalid"
  );

  const duplicatePathReplacement = await requestJson<{
    replacementSourcePackage: { sourcePackageId: string };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages/${sourcePackages[0]!.sourcePackageId}/replacements`,
    {
      method: "POST",
      body: {
        fileName: "booklet2.XML",
        mediaType: "application/xml",
        sourceDocument: "<Booklet><Metadata><Id>duplicate</Id><Label>Duplicate</Label></Metadata><Units><Unit id=\"unit\" label=\"Unit\" /></Units></Booklet>"
      }
    }
  );
  assert.equal(duplicatePathReplacement.status, 201);
  const duplicatePathAssembly = await requestJson<{ error: string }>(assemblyPath, {
    method: "POST",
    body: {
      fileName: "duplicate-path.zip",
      sourcePackageIds: [
        sourcePackages[0]!.sourcePackageId,
        duplicatePathReplacement.body.replacementSourcePackage.sourcePackageId
      ]
    }
  });
  assert.equal(duplicatePathAssembly.status, 409);
  assert.equal(
    duplicatePathAssembly.body.error,
    "source_package_assembly_file_name_duplicate"
  );

  const missingDocumentSource = await requestJson<{
    sourcePackage: { sourcePackageId: string };
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages`, {
    method: "POST",
    body: {
      fileName: "missing.xml",
      mediaType: "application/xml"
    }
  });
  const missingDocumentAssembly = await requestJson<{ error: string }>(
    assemblyPath,
    {
      method: "POST",
      body: {
        fileName: "missing-document.zip",
        sourcePackageIds: [
          sourcePackages[0]!.sourcePackageId,
          missingDocumentSource.body.sourcePackage.sourcePackageId
        ]
      }
    }
  );
  assert.equal(missingDocumentAssembly.status, 409);
  assert.equal(
    missingDocumentAssembly.body.error,
    "source_package_assembly_document_missing"
  );

  const assembly = await requestJson<{
    sourcePackage: {
      sourcePackageId: string;
      fileName: string;
      mediaType: string;
      status: string;
    };
    assembledFrom: Array<{
      sourcePackageId: string;
      fileName: string;
      sizeBytes: number;
    }>;
    importJob: { status: string; diagnostics: Array<{ code: string }> };
    stagedContentRelease: { contentReleaseId: string } | null;
  }>(assemblyPath, {
    method: "POST",
    body: {
      fileName: "original-loose-adaptive",
      sourcePackageIds: sourcePackages.map(
        sourcePackage => sourcePackage.sourcePackageId
      )
    }
  });
  assert.equal(assembly.status, 201);
  assert.equal(assembly.body.sourcePackage.fileName, "original-loose-adaptive.zip");
  assert.equal(assembly.body.sourcePackage.mediaType, "application/zip");
  assert.equal(assembly.body.sourcePackage.status, "accepted");
  assert.deepEqual(
    assembly.body.assembledFrom.map(member => ({
      sourcePackageId: member.sourcePackageId,
      fileName: member.fileName
    })),
    sourcePackages.map(sourcePackage => ({
      sourcePackageId: sourcePackage.sourcePackageId,
      fileName: sourcePackage.fileName
    }))
  );
  assert.ok(assembly.body.assembledFrom.every(member => member.sizeBytes > 0));
  assert.equal(assembly.body.importJob.status, "completed");
  assert.deepEqual(assembly.body.importJob.diagnostics, []);
  const contentReleaseId = assembly.body.stagedContentRelease?.contentReleaseId;
  assert.ok(contentReleaseId);

  const releaseDetail = await requestJson<{
    contentReleaseDetail: {
      contentRelease: {
        runtimeSnapshot: {
          bookletEntries: Array<{
            bookletKey: string;
            unitEntries: Array<{
              unitKey: string;
              playerKey?: string;
              codingScheme?: { version?: string; variableCodings: unknown[] };
            }>;
          }>;
          playerEntries?: Array<{ playerKey: string; html: string }>;
        };
      };
    };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/content-releases/${contentReleaseId}`
  );
  const snapshot =
    releaseDetail.body.contentReleaseDetail.contentRelease.runtimeSnapshot;
  const booklet = snapshot.bookletEntries.find(
    candidate => candidate.bookletKey === expectation.bookletKey
  );
  assert.ok(booklet);
  assert.equal(booklet.unitEntries.length, 5);
  assert.ok(
    booklet.unitEntries.every(
      unit =>
        unit.playerKey === expectation.playerKey &&
        unit.codingScheme?.version === "3.0" &&
        unit.codingScheme.variableCodings.length === 7
    )
  );
  assert.equal(snapshot.playerEntries?.[0]?.playerKey, expectation.playerKey);

  const download = await fetch(
    `${baseUrl}/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}` +
      `/source-packages/${assembly.body.sourcePackage.sourcePackageId}/download`
  );
  assert.equal(download.status, 200);
  assert.equal(download.headers.get("content-type"), "application/zip");
  assert.deepEqual(
    [...new Uint8Array((await download.arrayBuffer()).slice(0, 4))],
    [0x50, 0x4b, 0x03, 0x04]
  );

  const activity = await requestJson<{
    items: Array<{
      activityEvent: {
        eventType: string;
        details: { sourcePackages?: Array<{ sourcePackageId: string }> };
      };
    }>;
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}` +
      `/activity-events?eventType=source_package_assembled&subjectId=${assembly.body.sourcePackage.sourcePackageId}`
  );
  assert.equal(activity.body.items.length, 1);
  assert.deepEqual(
    activity.body.items[0]?.activityEvent.details.sourcePackages?.map(
      sourcePackage => sourcePackage.sourcePackageId
    ),
    sourcePackages.map(sourcePackage => sourcePackage.sourcePackageId)
  );

  const assembledDetail = await requestJson<{
    sourcePackageDetail: {
      dependencyGraph: {
        rootNodeId: string;
        nodes: Array<{
          nodeId: string;
          nodeType: string;
          key: string;
          label: string;
          sourcePackageId: string;
        }>;
        edges: Array<{
          fromNodeId: string;
          toNodeId: string;
          relationshipType: string;
        }>;
        directDependencyNodeIds: string[];
        transitiveDependencyNodeIds: string[];
        directDependentNodeIds: string[];
        transitiveDependentNodeIds: string[];
      };
    };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}` +
      `/source-packages/${assembly.body.sourcePackage.sourcePackageId}`
  );
  assert.equal(assembledDetail.status, 200);
  const assembledGraph = assembledDetail.body.sourcePackageDetail.dependencyGraph;
  assert.equal(
    assembledGraph.rootNodeId,
    `source-package:${assembly.body.sourcePackage.sourcePackageId}`
  );
  assert.equal(
    assembledGraph.edges.filter(
      edge =>
        edge.relationshipType === "assembled_from" &&
        edge.fromNodeId === assembledGraph.rootNodeId
    ).length,
    sourcePackages.length
  );
  for (const relationshipType of [
    "contains_booklet",
    "contains_unit",
    "uses_player",
    "uses_definition",
    "uses_coding_scheme"
  ]) {
    assert.ok(
      assembledGraph.edges.some(
        edge => edge.relationshipType === relationshipType
      ),
      `Expected dependency relationship '${relationshipType}'.`
    );
  }
  assert.ok(
    assembledGraph.directDependencyNodeIds.includes(
      `source-package:${sourcePackages[0]!.sourcePackageId}`
    )
  );
  assert.ok(
    assembledGraph.transitiveDependencyNodeIds.some(nodeId =>
      nodeId.includes(":unit:")
    )
  );
  assert.deepEqual(assembledGraph.directDependentNodeIds, []);
  assert.deepEqual(assembledGraph.transitiveDependentNodeIds, []);

  const memberDetail = await requestJson<{
    sourcePackageDetail: {
      dependencyGraph: {
        rootNodeId: string;
        nodes: Array<{ nodeId: string; label: string }>;
        directDependentNodeIds: string[];
      };
    };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}` +
      `/source-packages/${sourcePackages[0]!.sourcePackageId}`
  );
  const memberGraph = memberDetail.body.sourcePackageDetail.dependencyGraph;
  const automaticDependencySnapshotNodeId =
    `source-package:${automaticImport.body.importJob.sourcePackageId}`;
  const guidedDependencySnapshotNodeId =
    `source-package:${guidedAutomaticImport.body.importJob.sourcePackageId}`;
  assert.deepEqual(
    [...memberGraph.directDependentNodeIds].sort(),
    [
      assembledGraph.rootNodeId,
      automaticDependencySnapshotNodeId,
      guidedDependencySnapshotNodeId
    ].sort()
  );
  assert.ok(
    memberGraph.nodes.some(node => node.nodeId === assembledGraph.rootNodeId)
  );
  assert.ok(
    memberGraph.nodes.some(
      node => node.nodeId === automaticDependencySnapshotNodeId
    )
  );
  assert.ok(
    memberGraph.nodes.some(
      node => node.nodeId === guidedDependencySnapshotNodeId
    )
  );
}
