import assert from "node:assert/strict";
import type { IntegrationHttp } from "../http.js";

export async function checkBatchDeletion(
  { requestJson }: Pick<IntegrationHttp, "requestJson">
): Promise<void> {
  const tenantKey = "integration-tenant-source-batch-delete";
  const workspaceKey = "integration-workspace-source-batch-delete";
  const workspaceUrl =
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}`;
  const createSourcePackage = async (fileName: string) => {
    const created = await requestJson<{
      sourcePackage: { sourcePackageId: string; fileName: string };
    }>(`${workspaceUrl}/source-packages`, {
      method: "POST",
      body: {
        fileName,
        mediaType: "application/xml",
        sourceDocument: `<assessment><booklet key="${fileName}"><unit key="unit:${fileName}" /></booklet></assessment>`
      }
    });
    assert.equal(created.status, 201);
    return created.body.sourcePackage;
  };

  await requestJson("/api/v1/platform/tenants", {
    method: "POST",
    body: { tenantKey, displayName: tenantKey }
  });
  await requestJson(`/api/v1/tenants/${tenantKey}/workspaces`, {
    method: "POST",
    body: { workspaceKey, displayName: workspaceKey }
  });

  const disposable = await createSourcePackage("batch-disposable.xml");
  const wrongConfirmation = await createSourcePackage("batch-confirmation.xml");
  const used = await createSourcePackage("batch-used.xml");
  const usedImport = await requestJson<{
    stagedContentRelease: { contentReleaseId: string };
  }>(`${workspaceUrl}/import-jobs`, {
    method: "POST",
    body: { sourcePackageId: used.sourcePackageId }
  });
  assert.ok(usedImport.body.stagedContentRelease.contentReleaseId);
  const activation = await requestJson(
    `${workspaceUrl}/content-releases/${usedImport.body.stagedContentRelease.contentReleaseId}/activate`,
    { method: "POST", body: { activatedByActorId: "batch-delete-test" } }
  );
  assert.equal(activation.status, 200);

  const deletedBatch = await requestJson<{
    report: {
      requestedCount: number;
      deleted: Array<{ sourcePackageId: string; fileName: string }>;
      didNotExist: Array<{ sourcePackageId: string; error: string }>;
      notAllowed: Array<{ sourcePackageId: string; error: string }>;
      wasUsed: Array<{ sourcePackageId: string; error: string }>;
      errors: unknown[];
    };
  }>(`${workspaceUrl}/source-package-deletions`, {
    method: "POST",
    body: {
      items: [
        {
          sourcePackageId: disposable.sourcePackageId,
          confirmation: disposable.fileName
        },
        {
          sourcePackageId: wrongConfirmation.sourcePackageId,
          confirmation: "not-the-file-name.xml"
        },
        { sourcePackageId: used.sourcePackageId, confirmation: used.fileName },
        {
          sourcePackageId: "source-package-does-not-exist",
          confirmation: "missing.xml"
        }
      ]
    }
  });
  assert.equal(deletedBatch.status, 200);
  assert.equal(deletedBatch.body.report.requestedCount, 4);
  assert.deepEqual(
    deletedBatch.body.report.deleted.map(item => item.sourcePackageId),
    [disposable.sourcePackageId]
  );
  assert.deepEqual(
    deletedBatch.body.report.notAllowed.map(item => [item.sourcePackageId, item.error]),
    [[wrongConfirmation.sourcePackageId, "source_package_delete_confirmation_mismatch"]]
  );
  assert.deepEqual(
    deletedBatch.body.report.wasUsed.map(item => [item.sourcePackageId, item.error]),
    [[used.sourcePackageId, "source_package_delete_blocked"]]
  );
  assert.deepEqual(
    deletedBatch.body.report.didNotExist.map(item => [item.sourcePackageId, item.error]),
    [["source-package-does-not-exist", "source_package_not_found"]]
  );
  assert.deepEqual(deletedBatch.body.report.errors, []);

  const packagesAfterPartialDeletion = await requestJson<{
    items: Array<{ sourcePackage: { sourcePackageId: string } }>;
  }>(`${workspaceUrl}/source-packages`);
  assert.equal(
    packagesAfterPartialDeletion.body.items.some(
      item => item.sourcePackage.sourcePackageId === disposable.sourcePackageId
    ),
    false
  );
  assert.equal(
    packagesAfterPartialDeletion.body.items.some(
      item => item.sourcePackage.sourcePackageId === wrongConfirmation.sourcePackageId
    ),
    true
  );
  assert.equal(
    packagesAfterPartialDeletion.body.items.some(
      item => item.sourcePackage.sourcePackageId === used.sourcePackageId
    ),
    true
  );

  const retryWithExactConfirmation = await requestJson<{
    report: { deleted: Array<{ sourcePackageId: string }> };
  }>(`${workspaceUrl}/source-package-deletions`, {
    method: "POST",
    body: {
      items: [
        {
          sourcePackageId: wrongConfirmation.sourcePackageId,
          confirmation: wrongConfirmation.fileName
        }
      ]
    }
  });
  assert.deepEqual(
    retryWithExactConfirmation.body.report.deleted.map(item => item.sourcePackageId),
    [wrongConfirmation.sourcePackageId]
  );

  const duplicateSelection = await requestJson<{ error: string }>(
    `${workspaceUrl}/source-package-deletions`,
    {
      method: "POST",
      body: {
        items: [
          { sourcePackageId: used.sourcePackageId, confirmation: used.fileName },
          { sourcePackageId: used.sourcePackageId, confirmation: used.fileName }
        ]
      }
    }
  );
  assert.equal(duplicateSelection.status, 400);
  assert.equal(
    duplicateSelection.body.error,
    "source_package_delete_batch_invalid"
  );
}

export async function checkLooseFileDependency(
  { requestJson }: Pick<IntegrationHttp, "requestJson">
): Promise<void> {
  const tenantKey = "integration-tenant-source-dependency-delete";
  const workspaceKey = "integration-workspace-source-dependency-delete";
  const workspaceUrl =
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}`;
  await requestJson("/api/v1/platform/tenants", {
    method: "POST",
    body: { tenantKey, displayName: tenantKey }
  });
  await requestJson(`/api/v1/tenants/${tenantKey}/workspaces`, {
    method: "POST",
    body: { workspaceKey, displayName: workspaceKey }
  });

  const createSourcePackage = async (input: {
    fileName: string;
    sourceDocument: string;
  }) => {
    const created = await requestJson<{
      sourcePackage: { sourcePackageId: string; fileName: string };
    }>(`${workspaceUrl}/source-packages`, {
      method: "POST",
      body: { ...input, mediaType: "application/xml" }
    });
    assert.equal(created.status, 201);
    return created.body.sourcePackage;
  };
  const unit = await createSourcePackage({
    fileName: "Unit-dependency-delete.xml",
    sourceDocument: `
      <Unit>
        <Metadata>
          <Id>UNIT.DEPENDENCY-DELETE</Id>
          <Label>Dependency delete unit</Label>
        </Metadata>
        <Definition player="">Dependency delete content</Definition>
      </Unit>
    `
  });
  const booklet = await createSourcePackage({
    fileName: "Booklet-dependency-delete.xml",
    sourceDocument: `
      <Booklet xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
        xsi:noNamespaceSchemaLocation="https://raw.githubusercontent.com/iqb-berlin/testcenter/17.6.0/definitions/vo_Booklet.xsd">
        <Metadata>
          <Id>BOOKLET.DEPENDENCY-DELETE</Id>
          <Label>Dependency delete booklet</Label>
        </Metadata>
        <Units>
          <Unit id="UNIT.DEPENDENCY-DELETE" label="Dependency delete unit" />
        </Units>
      </Booklet>
    `
  });

  const unitReadiness = await requestJson<{
    deletionReadiness: {
      canDelete: boolean;
      blockingDependencies: Array<{
        dependencyType: string;
        dependencyId: string;
        status: string;
      }>;
    };
  }>(
    `${workspaceUrl}/source-packages/${unit.sourcePackageId}/deletion-readiness`
  );
  assert.equal(unitReadiness.status, 200);
  assert.equal(unitReadiness.body.deletionReadiness.canDelete, false);
  assert.deepEqual(
    unitReadiness.body.deletionReadiness.blockingDependencies,
    [
      {
        dependencyType: "workspace_source_package_reference",
        dependencyId: booklet.sourcePackageId,
        status: "referenced"
      }
    ]
  );

  const blockedUnitDelete = await requestJson<{
    error: string;
    details: { blockingDependencies: Array<{ dependencyType: string }> };
  }>(`${workspaceUrl}/source-packages/${unit.sourcePackageId}`, {
    method: "DELETE",
    body: { confirmation: unit.fileName }
  });
  assert.equal(blockedUnitDelete.status, 409);
  assert.equal(blockedUnitDelete.body.error, "source_package_delete_blocked");
  assert.equal(
    blockedUnitDelete.body.details.blockingDependencies[0]?.dependencyType,
    "workspace_source_package_reference"
  );

  const deletedBooklet = await requestJson<{
    deletion: { sourcePackageId: string };
  }>(`${workspaceUrl}/source-packages/${booklet.sourcePackageId}`, {
    method: "DELETE",
    body: { confirmation: booklet.fileName }
  });
  assert.equal(deletedBooklet.status, 200);
  assert.equal(
    deletedBooklet.body.deletion.sourcePackageId,
    booklet.sourcePackageId
  );

  const deletedUnit = await requestJson<{
    deletion: { sourcePackageId: string };
  }>(`${workspaceUrl}/source-packages/${unit.sourcePackageId}`, {
    method: "DELETE",
    body: { confirmation: unit.fileName }
  });
  assert.equal(deletedUnit.status, 200);
  assert.equal(deletedUnit.body.deletion.sourcePackageId, unit.sourcePackageId);
}

export async function checkBatchDependencyGraph(
  { requestJson }: Pick<IntegrationHttp, "requestJson">
): Promise<void> {
  const tenantKey = "integration-tenant-source-dependency-batch-delete";
  const workspaceKey = "integration-workspace-source-dependency-batch-delete";
  const workspaceUrl =
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}`;
  await requestJson("/api/v1/platform/tenants", {
    method: "POST",
    body: { tenantKey, displayName: tenantKey }
  });
  await requestJson(`/api/v1/tenants/${tenantKey}/workspaces`, {
    method: "POST",
    body: { workspaceKey, displayName: workspaceKey }
  });

  const createSourcePackage = async (input: {
    fileName: string;
    sourceDocument: string;
    mediaType?: string;
  }) => {
    const created = await requestJson<{
      sourcePackage: { sourcePackageId: string; fileName: string };
    }>(`${workspaceUrl}/source-packages`, {
      method: "POST",
      body: {
        ...input,
        mediaType: input.mediaType ?? "application/xml"
      }
    });
    assert.equal(created.status, 201);
    return created.body.sourcePackage;
  };
  const createDependencyPair = async (suffix: string) => {
    const unitId = `UNIT.DEPENDENCY-BATCH-${suffix}`;
    const unit = await createSourcePackage({
      fileName: `Unit-dependency-batch-${suffix}.xml`,
      sourceDocument: `
        <Unit>
          <Metadata><Id>${unitId}</Id><Label>${suffix} unit</Label></Metadata>
          <Definition player="">${suffix} content</Definition>
        </Unit>
      `
    });
    const booklet = await createSourcePackage({
      fileName: `Booklet-dependency-batch-${suffix}.xml`,
      sourceDocument: `
        <Booklet xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
          xsi:noNamespaceSchemaLocation="https://raw.githubusercontent.com/iqb-berlin/testcenter/17.6.0/definitions/vo_Booklet.xsd">
          <Metadata>
            <Id>BOOKLET.DEPENDENCY-BATCH-${suffix}</Id>
            <Label>${suffix} booklet</Label>
          </Metadata>
          <Units><Unit id="${unitId}" label="${suffix} unit" /></Units>
        </Booklet>
      `
    });
    return { unit, booklet };
  };
  type BatchReport = {
    requestedCount: number;
    deleted: Array<{ sourcePackageId: string }>;
    didNotExist: Array<{ sourcePackageId: string; error: string }>;
    notAllowed: Array<{ sourcePackageId: string; error: string }>;
    wasUsed: Array<{ sourcePackageId: string; error: string }>;
    errors: Array<{ sourcePackageId: string; error: string }>;
  };
  const deleteBatch = (
    items: Array<{ sourcePackageId: string; confirmation: string }>
  ) =>
    requestJson<{ report: BatchReport }>(
      `${workspaceUrl}/source-package-deletions`,
      { method: "POST", body: { items } }
    );

  const successfulPair = await createDependencyPair("SUCCESS");
  const successfulBatch = await deleteBatch([
    {
      sourcePackageId: successfulPair.unit.sourcePackageId,
      confirmation: successfulPair.unit.fileName
    },
    {
      sourcePackageId: successfulPair.booklet.sourcePackageId,
      confirmation: successfulPair.booklet.fileName
    }
  ]);
  assert.equal(successfulBatch.status, 200);
  assert.deepEqual(
    successfulBatch.body.report.deleted.map(item => item.sourcePackageId),
    [
      successfulPair.unit.sourcePackageId,
      successfulPair.booklet.sourcePackageId
    ]
  );
  assert.deepEqual(successfulBatch.body.report.didNotExist, []);
  assert.deepEqual(successfulBatch.body.report.notAllowed, []);
  assert.deepEqual(successfulBatch.body.report.wasUsed, []);
  assert.deepEqual(successfulBatch.body.report.errors, []);

  const chainDefinition = await createSourcePackage({
    fileName: "dependency-batch-chain-definition.html",
    mediaType: "text/html",
    sourceDocument: "<main>Dependency batch chain</main>"
  });
  const chainUnit = await createSourcePackage({
    fileName: "Unit-dependency-batch-CHAIN.xml",
    sourceDocument: `
      <Unit>
        <Metadata>
          <Id>UNIT.DEPENDENCY-BATCH-CHAIN</Id>
          <Label>Chain unit</Label>
        </Metadata>
        <DefinitionRef player="">dependency-batch-chain-definition.html</DefinitionRef>
      </Unit>
    `
  });
  const chainBooklet = await createSourcePackage({
    fileName: "Booklet-dependency-batch-CHAIN.xml",
    sourceDocument: `
      <Booklet xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
        xsi:noNamespaceSchemaLocation="https://raw.githubusercontent.com/iqb-berlin/testcenter/17.6.0/definitions/vo_Booklet.xsd">
        <Metadata>
          <Id>BOOKLET.DEPENDENCY-BATCH-CHAIN</Id>
          <Label>Chain booklet</Label>
        </Metadata>
        <Units>
          <Unit id="UNIT.DEPENDENCY-BATCH-CHAIN" label="Chain unit" />
        </Units>
      </Booklet>
    `
  });
  const chainBatch = await deleteBatch([
    {
      sourcePackageId: chainDefinition.sourcePackageId,
      confirmation: chainDefinition.fileName
    },
    {
      sourcePackageId: chainUnit.sourcePackageId,
      confirmation: chainUnit.fileName
    },
    {
      sourcePackageId: chainBooklet.sourcePackageId,
      confirmation: chainBooklet.fileName
    }
  ]);
  assert.deepEqual(
    chainBatch.body.report.deleted.map(item => item.sourcePackageId),
    [
      chainDefinition.sourcePackageId,
      chainUnit.sourcePackageId,
      chainBooklet.sourcePackageId
    ]
  );
  assert.deepEqual(chainBatch.body.report.wasUsed, []);
  assert.deepEqual(chainBatch.body.report.errors, []);

  const guardedPair = await createDependencyPair("GUARDED");
  const guardedBatch = await deleteBatch([
    {
      sourcePackageId: guardedPair.unit.sourcePackageId,
      confirmation: guardedPair.unit.fileName
    },
    {
      sourcePackageId: guardedPair.booklet.sourcePackageId,
      confirmation: "wrong-booklet-confirmation.xml"
    }
  ]);
  assert.equal(guardedBatch.status, 200);
  assert.deepEqual(guardedBatch.body.report.deleted, []);
  assert.deepEqual(
    guardedBatch.body.report.notAllowed.map(item => [
      item.sourcePackageId,
      item.error
    ]),
    [
      [
        guardedPair.booklet.sourcePackageId,
        "source_package_delete_confirmation_mismatch"
      ]
    ]
  );
  assert.deepEqual(
    guardedBatch.body.report.wasUsed.map(item => [
      item.sourcePackageId,
      item.error
    ]),
    [
      [guardedPair.unit.sourcePackageId, "source_package_delete_blocked"]
    ]
  );
  assert.deepEqual(guardedBatch.body.report.didNotExist, []);
  assert.deepEqual(guardedBatch.body.report.errors, []);

  const packagesAfterGuardedBatch = await requestJson<{
    items: Array<{ sourcePackage: { sourcePackageId: string } }>;
  }>(`${workspaceUrl}/source-packages`);
  assert.equal(
    packagesAfterGuardedBatch.body.items.some(
      item =>
        item.sourcePackage.sourcePackageId === guardedPair.unit.sourcePackageId
    ),
    true
  );
  assert.equal(
    packagesAfterGuardedBatch.body.items.some(
      item =>
        item.sourcePackage.sourcePackageId ===
        guardedPair.booklet.sourcePackageId
    ),
    true
  );

  const guardedRetry = await deleteBatch([
    {
      sourcePackageId: guardedPair.unit.sourcePackageId,
      confirmation: guardedPair.unit.fileName
    },
    {
      sourcePackageId: guardedPair.booklet.sourcePackageId,
      confirmation: guardedPair.booklet.fileName
    }
  ]);
  assert.deepEqual(
    guardedRetry.body.report.deleted.map(item => item.sourcePackageId),
    [guardedPair.unit.sourcePackageId, guardedPair.booklet.sourcePackageId]
  );
  assert.deepEqual(guardedRetry.body.report.wasUsed, []);
}

export async function checkMetadataValidation(
  { requestJson }: Pick<IntegrationHttp, "requestJson">
): Promise<void> {
  const tenantKey = "integration-tenant-source-validation";
  const workspaceKey = "integration-workspace-source-validation";

  await requestJson("/api/v1/platform/tenants", {
    method: "POST",
    body: { tenantKey, displayName: tenantKey }
  });
  await requestJson(`/api/v1/tenants/${tenantKey}/workspaces`, {
    method: "POST",
    body: { workspaceKey, displayName: workspaceKey }
  });

  const blankFileName = await requestJson<{ error: string }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages`,
    {
      method: "POST",
      body: {
        fileName: " ",
        mediaType: "application/xml",
        sourceDocument:
          "<assessment><booklet key=\"booklet:valid\"><unit key=\"unit-valid\" /></booklet></assessment>"
      }
    }
  );

  assert.equal(blankFileName.status, 400);
  assert.equal(blankFileName.body.error, "source_package_file_name_required");

  const maxAsciiFileName = `${"a".repeat(116)}.txt`;
  assert.equal(Buffer.byteLength(maxAsciiFileName, "utf8"), 120);
  const maxAsciiFileNameUpload = await requestJson<{
    sourcePackage: { sourcePackageId: string };
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages`, {
    method: "POST",
    body: {
      fileName: maxAsciiFileName,
      mediaType: "text/plain",
      sourceDocument: "ASCII filename boundary"
    }
  });
  assert.equal(maxAsciiFileNameUpload.status, 201);

  const maxMultibyteFileName = `nested/${"ä".repeat(58)}.txt`;
  assert.equal(
    Buffer.byteLength(maxMultibyteFileName.split("/").at(-1)!, "utf8"),
    120
  );
  const maxMultibyteFileNameUpload = await requestJson<{
    sourcePackage: { sourcePackageId: string };
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages`, {
    method: "POST",
    body: {
      fileName: maxMultibyteFileName,
      mediaType: "text/plain",
      sourceDocument: "Multibyte filename boundary"
    }
  });
  assert.equal(maxMultibyteFileNameUpload.status, 201);

  for (const fileName of [
    `${"a".repeat(117)}.txt`,
    `nested/${"ä".repeat(59)}.txt`
  ]) {
    const tooLongFileName = await requestJson<{
      error: string;
      details: { maximumBytes: number; actualBytes: number };
    }>(
      `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages`,
      {
        method: "POST",
        body: {
          fileName,
          mediaType: "text/plain",
          sourceDocument: "Rejected filename boundary"
        }
      }
    );
    assert.equal(tooLongFileName.status, 400);
    assert.equal(
      tooLongFileName.body.error,
      "source_package_file_name_too_long"
    );
    assert.equal(tooLongFileName.body.details.maximumBytes, 120);
    assert.ok(tooLongFileName.body.details.actualBytes > 120);
  }

  const blankMediaType = await requestJson<{ error: string }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages`,
    {
      method: "POST",
      body: {
        fileName: "valid.xml",
        mediaType: " ",
        sourceDocument:
          "<assessment><booklet key=\"booklet:valid\"><unit key=\"unit-valid\" /></booklet></assessment>"
      }
    }
  );

  assert.equal(blankMediaType.status, 400);
  assert.equal(blankMediaType.body.error, "source_package_media_type_required");

  const invalidSourceDocument = await requestJson<{ error: string }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages`,
    {
      method: "POST",
      body: {
        fileName: "valid.xml",
        mediaType: "application/xml",
        sourceDocument: true
      }
    }
  );

  assert.equal(invalidSourceDocument.status, 400);
  assert.equal(invalidSourceDocument.body.error, "source_document_invalid");

  const validSourcePackage = await requestJson<{
    sourcePackage: { sourcePackageId: string };
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages`, {
    method: "POST",
    body: {
      fileName: "valid.xml",
      mediaType: "application/xml",
      sourceDocument:
        "<assessment><booklet key=\"booklet:valid\"><unit key=\"unit-valid\" /></booklet></assessment>"
    }
  });

  assert.equal(validSourcePackage.status, 201);

  const metadataOnlySourcePackage = await requestJson<{
    sourcePackage: { sourcePackageId: string };
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages`, {
    method: "POST",
    body: {
      fileName: "metadata-only.json",
      mediaType: "application/json",
      contentStructure: {
        bookletEntries: [
          {
            bookletKey: "booklet:metadata-only",
            displayLabel: "Metadata only",
            unitEntries: []
          }
        ]
      }
    }
  });
  assert.equal(metadataOnlySourcePackage.status, 201);

  const tooLongRetryFileName = await requestJson<{ error: string }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages/${validSourcePackage.body.sourcePackage.sourcePackageId}/retry-import`,
    {
      method: "POST",
      body: { fileName: `${"r".repeat(117)}.xml` }
    }
  );
  assert.equal(tooLongRetryFileName.status, 400);
  assert.equal(
    tooLongRetryFileName.body.error,
    "source_package_file_name_too_long"
  );

  const tooLongReplacementFileName = await requestJson<{ error: string }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages/${validSourcePackage.body.sourcePackage.sourcePackageId}/replacements`,
    {
      method: "POST",
      body: {
        fileName: `${"p".repeat(117)}.xml`,
        mediaType: "application/xml",
        sourceDocument:
          "<assessment><booklet key=\"booklet:replacement\"><unit key=\"unit-replacement\" /></booklet></assessment>"
      }
    }
  );
  assert.equal(tooLongReplacementFileName.status, 400);
  assert.equal(
    tooLongReplacementFileName.body.error,
    "source_package_file_name_too_long"
  );

  const tooLongAssemblyFileName = await requestJson<{ error: string }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-package-assemblies`,
    {
      method: "POST",
      body: {
        fileName: "z".repeat(117),
        sourcePackageIds: [
          maxAsciiFileNameUpload.body.sourcePackage.sourcePackageId,
          maxMultibyteFileNameUpload.body.sourcePackage.sourcePackageId
        ]
      }
    }
  );
  assert.equal(tooLongAssemblyFileName.status, 400);
  assert.equal(
    tooLongAssemblyFileName.body.error,
    "source_package_file_name_too_long"
  );
  const unavailableDownload = await requestJson<{ error: string }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages/${metadataOnlySourcePackage.body.sourcePackage.sourcePackageId}/download`
  );
  assert.equal(unavailableDownload.status, 409);
  assert.equal(
    unavailableDownload.body.error,
    "source_package_download_unavailable"
  );

  const invalidRetryMediaType = await requestJson<{ error: string }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages/${validSourcePackage.body.sourcePackage.sourcePackageId}/retry-import`,
    {
      method: "POST",
      body: {
        mediaType: ""
      }
    }
  );

  assert.equal(invalidRetryMediaType.status, 400);
  assert.equal(
    invalidRetryMediaType.body.error,
    "source_package_media_type_required"
  );

  const invalidRetrySourceDocument = await requestJson<{ error: string }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages/${validSourcePackage.body.sourcePackage.sourcePackageId}/retry-import`,
    {
      method: "POST",
      body: {
        sourceDocument: true
      }
    }
  );

  assert.equal(invalidRetrySourceDocument.status, 400);
  assert.equal(invalidRetrySourceDocument.body.error, "source_document_invalid");
}
