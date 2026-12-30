import assert from "node:assert/strict";
import type {
  AdminSignInResponse,
  ListWorkspaceActivityEventsResponse,
  UploadWorkspaceFileResponse
} from "@testcenter-rewrite-app/contracts";
import type { IntegrationHttp } from "../http.js";
import { createVeronaPlayerMetadataV2 } from "../fixtures/verona.js";
import { createIsolatedServer, closeServer } from "../servers.js";

export async function checkVersionHistory(
  { requestJson }: Pick<IntegrationHttp, "requestJson">
): Promise<void> {
  const tenantKey = "integration-tenant-source-lifecycle";
  const workspaceKey = "integration-workspace-source-lifecycle";
  const sourceDocument = (bookletKey: string, unitKey: string): string =>
    `<assessment><booklet key="${bookletKey}" label="${bookletKey}"><unit key="${unitKey}" label="${unitKey}" /></booklet></assessment>`;

  await requestJson("/api/v1/platform/tenants", {
    method: "POST",
    body: { tenantKey, displayName: tenantKey }
  });
  await requestJson(`/api/v1/tenants/${tenantKey}/workspaces`, {
    method: "POST",
    body: { workspaceKey, displayName: workspaceKey }
  });

  const original = await requestJson<{
    sourcePackage: { sourcePackageId: string; fileName: string };
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages`, {
    method: "POST",
    body: {
      fileName: "lifecycle-v1.xml",
      mediaType: "application/xml",
      sourceDocument: sourceDocument("booklet:lifecycle-v1", "unit:lifecycle-v1")
    }
  });
  const originalImport = await requestJson<{
    importJob: { importJobId: string; status: string };
    stagedContentRelease: { contentReleaseId: string };
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/import-jobs`, {
    method: "POST",
    body: { sourcePackageId: original.body.sourcePackage.sourcePackageId }
  });
  assert.equal(originalImport.body.importJob.status, "completed");

  const rejectedInPlaceRetry = await requestJson<{ error: string }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages/${original.body.sourcePackage.sourcePackageId}/retry-import`,
    {
      method: "POST",
      body: {
        fileName: "lifecycle-v2.xml",
        mediaType: "application/xml",
        sourceDocument: sourceDocument(
          "booklet:lifecycle-v2",
          "unit:lifecycle-v2"
        )
      }
    }
  );
  assert.equal(rejectedInPlaceRetry.status, 409);
  assert.equal(rejectedInPlaceRetry.body.error, "source_package_retry_not_allowed");

  const replacement = await requestJson<{
    replacedSourcePackage: { sourcePackageId: string; fileName: string };
    replacementSourcePackage: {
      sourcePackageId: string;
      fileName: string;
      status: string;
    };
    importJob: { importJobId: string; status: string };
    stagedContentRelease: { contentReleaseId: string };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages/${original.body.sourcePackage.sourcePackageId}/replacements`,
    {
      method: "POST",
      body: {
        fileName: "lifecycle-v2.xml",
        mediaType: "application/xml",
        sourceDocument: sourceDocument(
          "booklet:lifecycle-v2",
          "unit:lifecycle-v2"
        )
      }
    }
  );
  assert.equal(replacement.status, 201);
  assert.equal(
    replacement.body.replacedSourcePackage.sourcePackageId,
    original.body.sourcePackage.sourcePackageId
  );
  assert.notEqual(
    replacement.body.replacementSourcePackage.sourcePackageId,
    original.body.sourcePackage.sourcePackageId
  );
  assert.equal(replacement.body.replacementSourcePackage.status, "accepted");
  assert.equal(replacement.body.importJob.status, "completed");

  const packagesAfterReplacement = await requestJson<{
    items: Array<{ sourcePackage: { sourcePackageId: string } }>;
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages`);
  assert.deepEqual(
    new Set(
      packagesAfterReplacement.body.items.map(
        item => item.sourcePackage.sourcePackageId
      )
    ),
    new Set([
      original.body.sourcePackage.sourcePackageId,
      replacement.body.replacementSourcePackage.sourcePackageId
    ])
  );

  const activateOriginal = await requestJson<{
    contentRelease: { status: string };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/content-releases/${originalImport.body.stagedContentRelease.contentReleaseId}/activate`,
    {
      method: "POST",
      body: { activatedByActorId: "source-lifecycle-test" }
    }
  );
  assert.equal(activateOriginal.status, 200);
  assert.equal(activateOriginal.body.contentRelease.status, "active");

  const participantSignIn = await requestJson<{
    participantSession: { participantSessionId: string; contentReleaseId: string };
  }>("/api/v1/participant/auth/sign-in", {
    method: "POST",
    body: {
      tenantKey,
      workspaceKey,
      loginKey: "source-lifecycle-student"
    }
  });
  assert.equal(participantSignIn.status, 200);
  assert.equal(
    participantSignIn.body.participantSession.contentReleaseId,
    originalImport.body.stagedContentRelease.contentReleaseId
  );

  const activateReplacement = await requestJson<{
    contentRelease: { status: string };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/content-releases/${replacement.body.stagedContentRelease.contentReleaseId}/activate`,
    {
      method: "POST",
      body: { activatedByActorId: "source-lifecycle-test" }
    }
  );
  assert.equal(activateReplacement.status, 200);

  const originalReadiness = await requestJson<{
    deletionReadiness: {
      canDelete: boolean;
      blockingDependencies: Array<{
        dependencyType: string;
        dependencyId: string;
      }>;
    };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages/${original.body.sourcePackage.sourcePackageId}/deletion-readiness`
  );
  assert.equal(originalReadiness.status, 200);
  assert.equal(originalReadiness.body.deletionReadiness.canDelete, false);
  assert.deepEqual(
    originalReadiness.body.deletionReadiness.blockingDependencies.map(
      blocker => [blocker.dependencyType, blocker.dependencyId]
    ),
    [["participant_session", participantSignIn.body.participantSession.participantSessionId]]
  );

  const blockedDelete = await requestJson<{ error: string }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages/${original.body.sourcePackage.sourcePackageId}`,
    {
      method: "DELETE",
      body: { confirmation: "lifecycle-v1.xml" }
    }
  );
  assert.equal(blockedDelete.status, 409);
  assert.equal(blockedDelete.body.error, "source_package_delete_blocked");

  const replacementReadiness = await requestJson<{
    deletionReadiness: {
      canDelete: boolean;
      blockingDependencies: Array<{ dependencyType: string }>;
    };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages/${replacement.body.replacementSourcePackage.sourcePackageId}/deletion-readiness`
  );
  assert.equal(replacementReadiness.body.deletionReadiness.canDelete, false);
  assert.equal(
    replacementReadiness.body.deletionReadiness.blockingDependencies[0]
      ?.dependencyType,
    "active_content_release"
  );

  const disposable = await requestJson<{
    sourcePackage: { sourcePackageId: string; fileName: string };
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages`, {
    method: "POST",
    body: {
      fileName: "disposable.xml",
      mediaType: "application/xml",
      sourceDocument: sourceDocument("booklet:disposable", "unit:disposable")
    }
  });
  const disposableImport = await requestJson<{
    importJob: { importJobId: string };
    stagedContentRelease: { contentReleaseId: string };
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/import-jobs`, {
    method: "POST",
    body: { sourcePackageId: disposable.body.sourcePackage.sourcePackageId }
  });
  const disposableReadiness = await requestJson<{
    deletionReadiness: {
      canDelete: boolean;
      importJobs: unknown[];
      contentReleases: unknown[];
      blockingDependencies: unknown[];
    };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages/${disposable.body.sourcePackage.sourcePackageId}/deletion-readiness`
  );
  assert.equal(disposableReadiness.body.deletionReadiness.canDelete, true);
  assert.equal(disposableReadiness.body.deletionReadiness.importJobs.length, 1);
  assert.equal(disposableReadiness.body.deletionReadiness.contentReleases.length, 1);
  assert.equal(
    disposableReadiness.body.deletionReadiness.blockingDependencies.length,
    0
  );

  const mismatchedConfirmation = await requestJson<{ error: string }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages/${disposable.body.sourcePackage.sourcePackageId}`,
    { method: "DELETE", body: { confirmation: "wrong.xml" } }
  );
  assert.equal(mismatchedConfirmation.status, 400);
  assert.equal(
    mismatchedConfirmation.body.error,
    "source_package_delete_confirmation_mismatch"
  );

  const deleted = await requestJson<{
    deletion: {
      sourcePackageId: string;
      deletedImportJobCount: number;
      deletedContentReleaseCount: number;
    };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages/${disposable.body.sourcePackage.sourcePackageId}`,
    {
      method: "DELETE",
      body: { confirmation: disposable.body.sourcePackage.fileName }
    }
  );
  assert.equal(deleted.status, 200);
  assert.equal(
    deleted.body.deletion.sourcePackageId,
    disposable.body.sourcePackage.sourcePackageId
  );
  assert.equal(deleted.body.deletion.deletedImportJobCount, 1);
  assert.equal(deleted.body.deletion.deletedContentReleaseCount, 1);

  const deletedPackage = await requestJson<{ error: string }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages/${disposable.body.sourcePackage.sourcePackageId}`
  );
  assert.equal(deletedPackage.status, 404);
  const deletedImport = await requestJson<{ error: string }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/import-jobs/${disposableImport.body.importJob.importJobId}`
  );
  assert.equal(deletedImport.status, 404);
  const deletedRelease = await requestJson<{ error: string }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/content-releases/${disposableImport.body.stagedContentRelease.contentReleaseId}`
  );
  assert.equal(deletedRelease.status, 404);

  const deletionActivity = await requestJson<{
    items: Array<{
      activityEvent: { eventType: string; details: Record<string, unknown> };
    }>;
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/activity-events?eventType=source_package_deleted&subjectId=${disposable.body.sourcePackage.sourcePackageId}`
  );
  assert.equal(deletionActivity.body.items.length, 1);
  assert.equal(deletionActivity.body.items[0]?.activityEvent.eventType, "source_package_deleted");
  assert.equal(
    deletionActivity.body.items[0]?.activityEvent.details.deletedContentReleaseCount,
    1
  );
}

export async function checkDeletionAuditCsv(
  { requestJsonAt }: Pick<IntegrationHttp, "requestJsonAt">
): Promise<void> {
  const isolated = await createIsolatedServer({
    FIRST_SLICE_STORE: "memory",
    FIRST_SLICE_BOOTSTRAP_DEMO: "true",
    FIRST_SLICE_OPERATOR_AUTH_REQUIRED: "true",
    FIRST_SLICE_XML_SCHEMA_PROFILE: "original-19"
  });
  try {
    const signedIn = await requestJsonAt<AdminSignInResponse>(isolated.baseUrl, "/api/v1/admin/auth/sign-in", {
      method: "POST", body: { username: "demo-admin", password: "demo-admin-password" }
    });
    assert.equal(signedIn.status, 200);
    const headers = { authorization: `Bearer ${signedIn.body.sessionToken}` };
    const workspaces = "/api/v1/tenants/demo-tenant/workspaces";
    assert.equal((await requestJsonAt(isolated.baseUrl, workspaces, {
      method: "POST", headers, body: { workspaceKey: "activity-provenance", displayName: "Activity provenance" }
    })).status, 201);
    const workspace = `${workspaces}/activity-provenance`;
    const uploaded = await requestJsonAt<UploadWorkspaceFileResponse>(isolated.baseUrl, `${workspace}/files`, {
      method: "POST", headers, body: {
        fileName: "provenance.xml", mediaType: "application/xml",
        sourceDocument: '<Testtakers xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:noNamespaceSchemaLocation="https://w3id.org/iqb/spec/testcenter-testtaker-xml/18.0"><Metadata/><Group id="OPERATORS" label="Operators"><Login name="activity-provenance-monitor" pw="Synthetic-Activity-Password" mode="monitor-study"/></Group></Testtakers>'
      }
    });
    assert.equal(uploaded.status, 201, JSON.stringify(uploaded.body));
    assert.ok(uploaded.body.sourcePackage);
    const {sourcePackageId, fileName} = uploaded.body.sourcePackage;
    assert.equal((await requestJsonAt(isolated.baseUrl, `${workspace}/source-packages/${sourcePackageId}`, {
      method: "DELETE", headers, body: { confirmation: fileName }
    })).status, 200);
    const activity = await requestJsonAt<ListWorkspaceActivityEventsResponse>(isolated.baseUrl,
      `${workspace}/activity-events?eventType=source_package_deleted&subjectId=${sourcePackageId}`, {headers});
    assert.equal(activity.status, 200);
    assert.deepEqual(activity.body.items.map(({activityEvent}) => activityEvent.details), [{
      fileName, mediaType: "application/xml", deletedImportJobCount: 0, deletedContentReleaseCount: 0
    }]);
    const csv = await fetch(`${isolated.baseUrl}${workspace}/exports/activity-events.csv`, {headers});
    assert.equal(csv.status, 200);
    const csvText = await csv.text();
    assert.match(csvText, /source_package_deleted/);
    assert.doesNotMatch(csvText, /studyMonitorLegacyMembershipRecorded/);
  } finally {
    await closeServer(isolated.server);
  }
}

export async function checkRejectedVersionDeletion(
  { requestJson }: Pick<IntegrationHttp, "requestJson">
): Promise<void> {
  const tenantKey = "integration-tenant-rejected-replacement-deletion";
  const workspaceKey = "integration-workspace-rejected-replacement-deletion";
  const workspaceUrl =
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}`;
  const validSourceDocument = (bookletKey: string): string =>
    `<assessment><booklet key="${bookletKey}"><unit key="unit:${bookletKey}" /></booklet></assessment>`;

  await requestJson("/api/v1/platform/tenants", {
    method: "POST",
    body: { tenantKey, displayName: tenantKey }
  });
  await requestJson(`/api/v1/tenants/${tenantKey}/workspaces`, {
    method: "POST",
    body: { workspaceKey, displayName: workspaceKey }
  });

  const original = await requestJson<{
    sourcePackage: { sourcePackageId: string; fileName: string };
  }>(`${workspaceUrl}/source-packages`, {
    method: "POST",
    body: {
      fileName: "replacement-predecessor.xml",
      mediaType: "application/xml",
      sourceDocument: validSourceDocument("booklet:replacement-predecessor")
    }
  });
  assert.equal(original.status, 201, JSON.stringify(original.body));
  const originalImport = await requestJson<{
    importJob: { status: string };
  }>(`${workspaceUrl}/import-jobs`, {
    method: "POST",
    body: { sourcePackageId: original.body.sourcePackage.sourcePackageId }
  });
  assert.equal(originalImport.body.importJob.status, "completed");

  const rejectedReplacement = await requestJson<{
    replacementSourcePackage: {
      sourcePackageId: string;
      fileName: string;
      status: string;
    };
    importJob: { status: string };
  }>(
    `${workspaceUrl}/source-packages/${original.body.sourcePackage.sourcePackageId}/replacements`,
    {
      method: "POST",
      body: {
        fileName: "replacement-rejected.xml",
        mediaType: "application/xml",
        sourceDocument: "<Booklet>"
      }
    }
  );
  assert.equal(
    rejectedReplacement.status,
    201,
    JSON.stringify(rejectedReplacement.body)
  );
  assert.equal(rejectedReplacement.body.importJob.status, "failed");
  assert.equal(rejectedReplacement.body.replacementSourcePackage.status, "rejected");

  const deletedReplacement = await requestJson<{
    deletion: { sourcePackageId: string; deletedImportJobCount: number };
  }>(
    `${workspaceUrl}/source-packages/${rejectedReplacement.body.replacementSourcePackage.sourcePackageId}`,
    {
      method: "DELETE",
      body: {
        confirmation: rejectedReplacement.body.replacementSourcePackage.fileName
      }
    }
  );
  assert.equal(
    deletedReplacement.status,
    200,
    JSON.stringify(deletedReplacement.body)
  );
  assert.equal(
    deletedReplacement.body.deletion.sourcePackageId,
    rejectedReplacement.body.replacementSourcePackage.sourcePackageId
  );
  assert.equal(deletedReplacement.body.deletion.deletedImportJobCount, 1);

  const retainedReplacementAudit = await requestJson<{
    items: Array<{
      activityEvent: {
        details: { replacementSourcePackageId?: string };
      };
    }>;
  }>(
    `${workspaceUrl}/activity-events?eventType=source_package_replaced&subjectId=${original.body.sourcePackage.sourcePackageId}`
  );
  assert.equal(retainedReplacementAudit.status, 200);
  assert.equal(retainedReplacementAudit.body.items.length, 1);
  assert.equal(
    retainedReplacementAudit.body.items[0]?.activityEvent.details
      .replacementSourcePackageId,
    rejectedReplacement.body.replacementSourcePackage.sourcePackageId
  );

  const acceptedReplacement = await requestJson<{
    replacementSourcePackage: { status: string };
    importJob: { status: string };
  }>(
    `${workspaceUrl}/source-packages/${original.body.sourcePackage.sourcePackageId}/replacements`,
    {
      method: "POST",
      body: {
        fileName: "replacement-accepted.xml",
        mediaType: "application/xml",
        sourceDocument: validSourceDocument("booklet:replacement-accepted")
      }
    }
  );
  assert.equal(acceptedReplacement.status, 201, JSON.stringify(acceptedReplacement.body));
  assert.equal(acceptedReplacement.body.importJob.status, "completed");
  assert.equal(acceptedReplacement.body.replacementSourcePackage.status, "accepted");
}

export async function checkReplacementTipDeletion(
  { requestJson }: Pick<IntegrationHttp, "requestJson">
): Promise<void> {
  const tenantKey = "integration-tenant-replacement-chain-rollback";
  const workspaceKey = "integration-workspace-replacement-chain-rollback";
  const workspaceUrl = `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}`;
  const sourceDocument = (bookletKey: string): string =>
    `<assessment><booklet key="${bookletKey}"><unit key="unit:${bookletKey}" /></booklet></assessment>`;

  await requestJson("/api/v1/platform/tenants", {
    method: "POST",
    body: { tenantKey, displayName: tenantKey }
  });
  await requestJson(`/api/v1/tenants/${tenantKey}/workspaces`, {
    method: "POST",
    body: { workspaceKey, displayName: workspaceKey }
  });

  const original = await requestJson<{
    sourcePackage: { sourcePackageId: string };
  }>(`${workspaceUrl}/source-packages`, {
    method: "POST",
    body: {
      fileName: "replacement-chain-a.xml",
      mediaType: "application/xml",
      sourceDocument: sourceDocument("booklet:replacement-chain-a")
    }
  });
  assert.equal(original.status, 201, JSON.stringify(original.body));

  const replace = async (
    sourcePackageId: string,
    generation: string
  ): Promise<{ sourcePackageId: string; fileName: string }> => {
    const replacement = await requestJson<{
      replacementSourcePackage: {
        sourcePackageId: string;
        fileName: string;
        status: string;
      };
      importJob: { status: string };
    }>(`${workspaceUrl}/source-packages/${sourcePackageId}/replacements`, {
      method: "POST",
      body: {
        fileName: `replacement-chain-${generation}.xml`,
        mediaType: "application/xml",
        sourceDocument: sourceDocument(`booklet:replacement-chain-${generation}`)
      }
    });
    assert.equal(replacement.status, 201, JSON.stringify(replacement.body));
    assert.equal(replacement.body.importJob.status, "completed");
    assert.equal(replacement.body.replacementSourcePackage.status, "accepted");
    return replacement.body.replacementSourcePackage;
  };

  const generationB = await replace(original.body.sourcePackage.sourcePackageId, "b");
  const generationC = await replace(generationB.sourcePackageId, "c");

  const deletedTip = await requestJson<{
    deletion: {
      sourcePackageId: string;
      deletedImportJobCount: number;
      deletedContentReleaseCount: number;
    };
  }>(`${workspaceUrl}/source-packages/${generationC.sourcePackageId}`, {
    method: "DELETE",
    body: { confirmation: generationC.fileName }
  });
  assert.equal(deletedTip.status, 200, JSON.stringify(deletedTip.body));
  assert.equal(deletedTip.body.deletion.sourcePackageId, generationC.sourcePackageId);
  assert.equal(deletedTip.body.deletion.deletedImportJobCount, 1);
  assert.equal(deletedTip.body.deletion.deletedContentReleaseCount, 1);

  const generationD = await replace(generationB.sourcePackageId, "d");
  assert.notEqual(generationD.sourcePackageId, generationC.sourcePackageId);

  const stillSupersededOriginal = await requestJson<{ error: string }>(
    `${workspaceUrl}/source-packages/${original.body.sourcePackage.sourcePackageId}/replacements`,
    {
      method: "POST",
      body: {
        fileName: "replacement-chain-invalid-branch.xml",
        mediaType: "application/xml",
        sourceDocument: sourceDocument("booklet:replacement-chain-invalid-branch")
      }
    }
  );
  assert.equal(stillSupersededOriginal.status, 409);
  assert.equal(
    stillSupersededOriginal.body.error,
    "source_package_replacement_superseded"
  );
}

export async function checkRetryIdentity(
  { requestJson }: Pick<IntegrationHttp, "requestJson">
): Promise<void> {
  const tenantKey = "integration-tenant-source-mutation-identities";
  const workspaceKey = "integration-workspace-source-mutation-identities";
  const workspaceUrl =
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}`;
  const sourceDocument = (bookletKey: string): string =>
    [
      "<Booklet>",
      `  <Metadata><Id>${bookletKey}</Id><Label>${bookletKey}</Label></Metadata>`,
      '  <Units><Unit id="UNIT.IDENTITY-GUARD" label="Identity guard" /></Units>',
      "</Booklet>"
    ].join("\n");
  const createSourcePackage = async (fileName: string, bookletKey: string) => {
    const created = await requestJson<{
      sourcePackage: { sourcePackageId: string; fileName: string };
    }>(`${workspaceUrl}/source-packages`, {
      method: "POST",
      body: {
        fileName,
        mediaType: "application/xml",
        sourceDocument: sourceDocument(bookletKey)
      }
    });
    assert.equal(created.status, 201, JSON.stringify(created.body));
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

  const collisionOwner = await createSourcePackage(
    "identity-owner.xml",
    "booklet:identity-owner"
  );
  const replacementTarget = await createSourcePackage(
    "replacement-target.xml",
    "booklet:replacement-target"
  );
  const legitimateReplacement = await requestJson<{
    replacementSourcePackage: { sourcePackageId: string };
  }>(
    `${workspaceUrl}/source-packages/${replacementTarget.sourcePackageId}/replacements`,
    {
      method: "POST",
      body: {
        fileName: replacementTarget.fileName,
        mediaType: "application/xml",
        sourceDocument: sourceDocument("booklet:replacement-target")
      }
    }
  );
  assert.equal(
    legitimateReplacement.status,
    201,
    JSON.stringify(legitimateReplacement.body)
  );

  const supersededReplacement = await requestJson<{ error: string }>(
    `${workspaceUrl}/source-packages/${replacementTarget.sourcePackageId}/replacements`,
    {
      method: "POST",
      body: {
        fileName: "replacement-branch.xml",
        mediaType: "application/xml",
        sourceDocument: sourceDocument("booklet:replacement-branch")
      }
    }
  );
  assert.equal(supersededReplacement.status, 409);
  assert.equal(
    supersededReplacement.body.error,
    "source_package_replacement_superseded"
  );

  const replacementFileNameCollision = await requestJson<{ error: string }>(
    `${workspaceUrl}/source-packages/${legitimateReplacement.body.replacementSourcePackage.sourcePackageId}/replacements`,
    {
      method: "POST",
      body: {
        fileName: "IDENTITY-OWNER.XML",
        mediaType: "application/xml",
        sourceDocument: sourceDocument("booklet:replacement-unique")
      }
    }
  );
  assert.equal(replacementFileNameCollision.status, 409);
  assert.equal(
    replacementFileNameCollision.body.error,
    "source_package_file_name_duplicate"
  );

  const replacementIdentityCollision = await requestJson<{ error: string }>(
    `${workspaceUrl}/source-packages/${legitimateReplacement.body.replacementSourcePackage.sourcePackageId}/replacements`,
    {
      method: "POST",
      body: {
        fileName: "replacement-identity-collision.xml",
        mediaType: "application/xml",
        sourceDocument: sourceDocument("BOOKLET:IDENTITY-OWNER")
      }
    }
  );
  assert.equal(
    replacementIdentityCollision.status,
    409,
    JSON.stringify(replacementIdentityCollision.body)
  );
  assert.equal(
    replacementIdentityCollision.body.error,
    "source_package_booklet_id_duplicate"
  );

  const chainedReplacement = await requestJson<{
    replacementSourcePackage: { sourcePackageId: string };
  }>(
    `${workspaceUrl}/source-packages/${legitimateReplacement.body.replacementSourcePackage.sourcePackageId}/replacements`,
    {
      method: "POST",
      body: {
        fileName: replacementTarget.fileName,
        mediaType: "application/xml",
        sourceDocument: sourceDocument("booklet:replacement-target")
      }
    }
  );
  assert.equal(
    chainedReplacement.status,
    201,
    JSON.stringify(chainedReplacement.body)
  );

  const playerDocument =
    `<!doctype html><script type="application/ld+json">${createVeronaPlayerMetadataV2(
      { id: "workspace-identity-guard-player" }
    )}</script><main>Workspace identity guard player</main>`;
  const playerOwner = await requestJson<{
    sourcePackage: { sourcePackageId: string };
  }>(`${workspaceUrl}/source-packages`, {
    method: "POST",
    body: {
      fileName: "workspace-identity-guard-player-6.0.html",
      mediaType: "text/html",
      sourceDocument: playerDocument
    }
  });
  assert.equal(playerOwner.status, 201, JSON.stringify(playerOwner.body));
  const playerReplacementTarget = await createSourcePackage(
    "player-replacement-target.xml",
    "booklet:player-replacement-target"
  );
  const replacementPlayerIdentityCollision = await requestJson<{
    error: string;
  }>(
    `${workspaceUrl}/source-packages/${playerReplacementTarget.sourcePackageId}/replacements`,
    {
      method: "POST",
      body: {
        fileName: "workspace-identity-guard-player-copy.html",
        mediaType: "text/html",
        sourceDocument: playerDocument
      }
    }
  );
  assert.equal(replacementPlayerIdentityCollision.status, 409);
  assert.equal(
    replacementPlayerIdentityCollision.body.error,
    "source_package_resource_id_duplicate"
  );

  const retryTarget = await createSourcePackage(
    "retry-target.xml",
    "booklet:retry-target"
  );
  const retryFileNameCollision = await requestJson<{ error: string }>(
    `${workspaceUrl}/source-packages/${retryTarget.sourcePackageId}/retry-import`,
    {
      method: "POST",
      body: {
        fileName: "IDENTITY-OWNER.XML",
        mediaType: "application/xml",
        sourceDocument: sourceDocument("booklet:retry-unique")
      }
    }
  );
  assert.equal(retryFileNameCollision.status, 409);
  assert.equal(
    retryFileNameCollision.body.error,
    "source_package_file_name_duplicate"
  );

  const retryIdentityCollision = await requestJson<{ error: string }>(
    `${workspaceUrl}/source-packages/${retryTarget.sourcePackageId}/retry-import`,
    {
      method: "POST",
      body: {
        fileName: "retry-identity-collision.xml",
        mediaType: "application/xml",
        sourceDocument: sourceDocument("BOOKLET:IDENTITY-OWNER")
      }
    }
  );
  assert.equal(
    retryIdentityCollision.status,
    409,
    JSON.stringify(retryIdentityCollision.body)
  );
  assert.equal(
    retryIdentityCollision.body.error,
    "source_package_booklet_id_duplicate"
  );

  const packagesAfterRejectedMutations = await requestJson<{
    items: Array<{
      sourcePackage: {
        sourcePackageId: string;
        fileName: string;
        status: string;
      };
    }>;
  }>(`${workspaceUrl}/source-packages`);
  const persistedRetryTarget = packagesAfterRejectedMutations.body.items.find(
    item => item.sourcePackage.sourcePackageId === retryTarget.sourcePackageId
  )?.sourcePackage;
  assert.equal(persistedRetryTarget?.fileName, retryTarget.fileName);
  assert.equal(persistedRetryTarget?.status, "uploaded");
  assert.equal(
    packagesAfterRejectedMutations.body.items.some(item =>
      [
        "replacement-identity-collision.xml",
        "workspace-identity-guard-player-copy.html",
        "retry-identity-collision.xml"
      ].includes(item.sourcePackage.fileName)
    ),
    false
  );
  assert.ok(
    packagesAfterRejectedMutations.body.items.some(
      item => item.sourcePackage.sourcePackageId === collisionOwner.sourcePackageId
    )
  );
}
