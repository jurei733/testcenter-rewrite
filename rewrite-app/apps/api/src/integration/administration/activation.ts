import assert from "node:assert/strict";
import {
  productionApiRoutes,
  resolveRoutePath,
  type ListSourcePackagesResponse,
  type ListImportJobsResponse,
  type ListContentReleasesResponse,
  type ListParticipantSessionsResponse,
  type GetContentReleaseResponse,
  type GetSourcePackageResponse
} from "@testcenter-rewrite-app/contracts";
import type { IntegrationHttp } from "../http.js";

export async function checkActivationWithOpenRuns(
  { requestJson }: Pick<IntegrationHttp, "requestJson">
): Promise<void> {
  const tenantKey = "integration-tenant-activation";
  const workspaceKey = "integration-workspace-activation";

  await requestJson("/api/v1/platform/tenants", {
    method: "POST",
    body: { tenantKey, displayName: tenantKey }
  });
  await requestJson(`/api/v1/tenants/${tenantKey}/workspaces`, {
    method: "POST",
    body: { workspaceKey, displayName: workspaceKey }
  });

  const firstPackage = await requestJson<{
    sourcePackage: { sourcePackageId: string };
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages`, {
    method: "POST",
    body: {
      fileName: "alpha.xml",
      mediaType: "application/xml",
      sourceDocument:
        "<assessment><booklet key=\"booklet:alpha\" label=\"Alpha\"><unit key=\"unit-alpha\" label=\"Alpha Unit\" /></booklet></assessment>"
    }
  });
  const firstImport = await requestJson<{
    stagedContentRelease: { contentReleaseId: string };
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/import-jobs`, {
    method: "POST",
    body: {
      sourcePackageId: firstPackage.body.sourcePackage.sourcePackageId
    }
  });

  const firstReleaseId = firstImport.body.stagedContentRelease.contentReleaseId;
  await requestJson(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/content-releases/${firstReleaseId}/activate`,
    {
      method: "POST",
      body: { activatedByActorId: "integration-test" }
    }
  );

  const signIn = await requestJson<{
    participantSession: { participantSessionId: string };
  }>("/api/v1/participant/auth/sign-in", {
    method: "POST",
    body: {
      workspaceKey,
      loginKey: "activation-student"
    }
  });

  await requestJson(
    `/api/v1/participant/sessions/${signIn.body.participantSession.participantSessionId}/resume`,
    { method: "POST" }
  );
  await requestJson(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/participant-roster`,
    {
      method: "POST",
      body: {
        rosterText:
          "activation-student,group:activation,booklet:alpha,Activation Student"
      }
    }
  );

  const secondPackage = await requestJson<{
    sourcePackage: { sourcePackageId: string };
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages`, {
    method: "POST",
    body: {
      fileName: "beta.xml",
      mediaType: "application/xml",
      sourceDocument:
        "<assessment><booklet key=\"booklet:beta\" label=\"Beta\"><unit key=\"unit-beta\" label=\"Beta Unit\" /></booklet></assessment>"
    }
  });
  const secondImport = await requestJson<{
    stagedContentRelease: { contentReleaseId: string };
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/import-jobs`, {
    method: "POST",
    body: {
      sourcePackageId: secondPackage.body.sourcePackage.sourcePackageId
    }
  });

  const readiness = await requestJson<{
    activationReadiness: {
      canActivate: boolean;
      activeContentReleaseId: string | null;
      blockingOpenRuns: Array<{
        status: string;
        participantRosterEntry: { displayName: string | null } | null;
      }>;
      participantRosterWarnings: Array<{
        loginKey: string;
        validationWarnings: Array<{ code: string }>;
      }>;
    };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/content-releases/${secondImport.body.stagedContentRelease.contentReleaseId}/activation-readiness`
  );

  assert.equal(readiness.status, 200);
  assert.equal(readiness.body.activationReadiness.canActivate, false);
  assert.equal(
    readiness.body.activationReadiness.activeContentReleaseId,
    firstReleaseId
  );
  assert.equal(readiness.body.activationReadiness.blockingOpenRuns.length, 1);
  assert.equal(
    readiness.body.activationReadiness.blockingOpenRuns[0]?.status,
    "running"
  );
  assert.equal(
    readiness.body.activationReadiness.blockingOpenRuns[0]?.participantRosterEntry
      ?.displayName,
    "Activation Student"
  );
  assert.equal(
    readiness.body.activationReadiness.participantRosterWarnings[0]?.loginKey,
    "activation-student"
  );
  assert.deepEqual(
    readiness.body.activationReadiness.participantRosterWarnings[0]?.validationWarnings.map(
      warning => warning.code
    ),
    ["booklet_not_found_in_active_release"]
  );

  const blockedActivation = await requestJson<{
    error: string;
    message: string;
    details: {
      activeContentReleaseId: string;
      openRuns: Array<{
        participantSessionId: string;
        status: string;
        loginKey: string;
        participantRosterEntry: { displayName: string | null } | null;
      }>;
    };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/content-releases/${secondImport.body.stagedContentRelease.contentReleaseId}/activate`,
    {
      method: "POST",
      body: { activatedByActorId: "integration-test" }
    }
  );

  assert.equal(blockedActivation.status, 409);
  assert.equal(blockedActivation.body.error, "active_content_release_has_open_runs");
  assert.equal(
    blockedActivation.body.details.activeContentReleaseId,
    firstReleaseId
  );
  assert.equal(blockedActivation.body.details.openRuns.length, 1);
  assert.equal(blockedActivation.body.details.openRuns[0]?.status, "running");
  assert.equal(
    blockedActivation.body.details.openRuns[0]?.loginKey,
    "activation-student"
  );
  assert.equal(
    blockedActivation.body.details.openRuns[0]?.participantSessionId,
    signIn.body.participantSession.participantSessionId
  );
  assert.equal(
    blockedActivation.body.details.openRuns[0]?.participantRosterEntry?.displayName,
    "Activation Student"
  );

  const activityEvents = await requestJson<{
    items: Array<{
      activityEvent: { eventType: string; details: { activeContentReleaseId?: string } };
    }>;
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/activity-events`
  );

  assert.equal(activityEvents.status, 200);
  assert.equal(
    activityEvents.body.items.some(
      item =>
        item.activityEvent.eventType === "content_release_activation_blocked" &&
        item.activityEvent.details.activeContentReleaseId === firstReleaseId
    ),
    true
  );

  const forcedActivation = await requestJson<{
    contentRelease: {
      contentReleaseId: string;
      status: string;
    };
    activation: {
      forced: boolean;
      previousActiveContentReleaseId: string | null;
      supersededOpenRunCount: number;
      supersededOpenRuns: Array<{
        loginKey: string;
        participantRosterEntry: { displayName: string | null } | null;
      }>;
    };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/content-releases/${secondImport.body.stagedContentRelease.contentReleaseId}/activate`,
    {
      method: "POST",
      body: {
        activatedByActorId: "integration-test",
        forceActivation: true
      }
    }
  );

  assert.equal(forcedActivation.status, 200);
  assert.equal(
    forcedActivation.body.contentRelease.contentReleaseId,
    secondImport.body.stagedContentRelease.contentReleaseId
  );
  assert.equal(forcedActivation.body.contentRelease.status, "active");
  assert.equal(forcedActivation.body.activation.forced, true);
  assert.equal(
    forcedActivation.body.activation.previousActiveContentReleaseId,
    firstReleaseId
  );
  assert.equal(forcedActivation.body.activation.supersededOpenRunCount, 1);
  assert.equal(
    forcedActivation.body.activation.supersededOpenRuns[0]?.loginKey,
    "activation-student"
  );
  assert.equal(
    forcedActivation.body.activation.supersededOpenRuns[0]?.participantRosterEntry
      ?.displayName,
    "Activation Student"
  );

  const firstReleaseAfterForce = await requestJson<{
    contentReleaseDetail: {
      contentRelease: { status: string };
    };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/content-releases/${firstReleaseId}`
  );
  assert.equal(firstReleaseAfterForce.status, 200);
  assert.equal(
    firstReleaseAfterForce.body.contentReleaseDetail.contentRelease.status,
    "superseded"
  );

  const forcedActivityEvents = await requestJson<{
    items: Array<{
      activityEvent: {
        eventType: string;
        subjectId: string;
        details: {
          forced?: boolean;
          previousActiveContentReleaseId?: string | null;
          supersededOpenRunCount?: number;
          supersededOpenRuns?: Array<{
            loginKey: string;
            participantRosterEntry: { displayName: string | null } | null;
          }>;
        };
      };
    }>;
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/activity-events?eventType=content_release_activated&limit=1`
  );

  assert.equal(forcedActivityEvents.status, 200);
  assert.equal(
    forcedActivityEvents.body.items[0]?.activityEvent.subjectId,
    secondImport.body.stagedContentRelease.contentReleaseId
  );
  assert.equal(
    forcedActivityEvents.body.items[0]?.activityEvent.details.forced,
    true
  );
  assert.equal(
    forcedActivityEvents.body.items[0]?.activityEvent.details
      .previousActiveContentReleaseId,
    firstReleaseId
  );
  assert.equal(
    forcedActivityEvents.body.items[0]?.activityEvent.details
      .supersededOpenRunCount,
    1
  );
  assert.equal(
    forcedActivityEvents.body.items[0]?.activityEvent.details.supersededOpenRuns?.[0]
      ?.loginKey,
    "activation-student"
  );
  assert.equal(
    forcedActivityEvents.body.items[0]?.activityEvent.details.supersededOpenRuns?.[0]
      ?.participantRosterEntry?.displayName,
    "Activation Student"
  );
}

export async function checkActivationAfterTermination(
  { requestJson, issueMonitorCommandAndExecute }: Pick<IntegrationHttp, "requestJson" | "issueMonitorCommandAndExecute">
): Promise<void> {
  const tenantKey = "integration-tenant-activation-monitor";
  const workspaceKey = "integration-workspace-activation-monitor";

  await requestJson("/api/v1/platform/tenants", {
    method: "POST",
    body: { tenantKey, displayName: tenantKey }
  });
  await requestJson(`/api/v1/tenants/${tenantKey}/workspaces`, {
    method: "POST",
    body: { workspaceKey, displayName: workspaceKey }
  });

  const firstPackage = await requestJson<{
    sourcePackage: { sourcePackageId: string };
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages`, {
    method: "POST",
    body: {
      fileName: "alpha-monitor.xml",
      mediaType: "application/xml",
      sourceDocument:
        "<assessment><booklet key=\"booklet:alpha\" label=\"Alpha\"><unit key=\"unit-alpha\" label=\"Alpha Unit\" /></booklet></assessment>"
    }
  });
  const firstImport = await requestJson<{
    stagedContentRelease: { contentReleaseId: string };
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/import-jobs`, {
    method: "POST",
    body: {
      sourcePackageId: firstPackage.body.sourcePackage.sourcePackageId
    }
  });
  const firstReleaseId = firstImport.body.stagedContentRelease.contentReleaseId;

  await requestJson(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/content-releases/${firstReleaseId}/activate`,
    {
      method: "POST",
      body: { activatedByActorId: "integration-test" }
    }
  );

  const signIn = await requestJson<{
    participantSession: { participantSessionId: string };
  }>("/api/v1/participant/auth/sign-in", {
    method: "POST",
    body: {
      workspaceKey,
      loginKey: "activation-monitor-student"
    }
  });
  const resumed = await requestJson<{
    testRun: { testRunId: string; status: string };
  }>(
    `/api/v1/participant/sessions/${signIn.body.participantSession.participantSessionId}/resume`,
    { method: "POST" }
  );

  assert.equal(resumed.status, 200);
  assert.equal(resumed.body.testRun.status, "running");

  const secondPackage = await requestJson<{
    sourcePackage: { sourcePackageId: string };
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages`, {
    method: "POST",
    body: {
      fileName: "beta-monitor.xml",
      mediaType: "application/xml",
      sourceDocument:
        "<assessment><booklet key=\"booklet:beta\" label=\"Beta\"><unit key=\"unit-beta\" label=\"Beta Unit\" /></booklet></assessment>"
    }
  });
  const secondImport = await requestJson<{
    stagedContentRelease: { contentReleaseId: string };
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/import-jobs`, {
    method: "POST",
    body: {
      sourcePackageId: secondPackage.body.sourcePackage.sourcePackageId
    }
  });
  const secondReleaseId = secondImport.body.stagedContentRelease.contentReleaseId;

  const blockedReadiness = await requestJson<{
    activationReadiness: {
      canActivate: boolean;
      blockingOpenRuns: Array<{ testRunId: string; status: string }>;
    };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/content-releases/${secondReleaseId}/activation-readiness`
  );

  assert.equal(blockedReadiness.status, 200);
  assert.equal(blockedReadiness.body.activationReadiness.canActivate, false);
  assert.equal(
    blockedReadiness.body.activationReadiness.blockingOpenRuns[0]?.testRunId,
    resumed.body.testRun.testRunId
  );

  const completeCommand = await issueMonitorCommandAndExecute<{
    command: {
      commandType: string;
      testRun: { status: string; completedAt: string | null };
      participantSession: { status: string };
    };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/monitor/open-runs/${resumed.body.testRun.testRunId}/commands`,
    {
      method: "POST",
      body: {
        commandType: "complete",
        actorId: "activation-operator"
      }
    }
  );

  assert.equal(completeCommand.status, 200);
  assert.equal(completeCommand.body.command.commandType, "complete");
  assert.equal(completeCommand.body.command.testRun.status, "paused");
  assert.equal(completeCommand.body.command.testRun.completedAt, null);
  assert.equal(completeCommand.body.command.participantSession.status, "signed_in");

  const terminatedReadiness = await requestJson<{ activationReadiness: { canActivate: boolean } }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/content-releases/${secondReleaseId}/activation-readiness`);
  assert.equal(terminatedReadiness.body.activationReadiness.canActivate, false, "A resumable Run still protects its content release.");
  assert.equal((await requestJson(`/api/v1/participant/test-runs/${resumed.body.testRun.testRunId}/complete`, { method: "POST" })).status, 200);

  const clearReadiness = await requestJson<{
    activationReadiness: {
      canActivate: boolean;
      blockingOpenRuns: Array<unknown>;
    };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/content-releases/${secondReleaseId}/activation-readiness`
  );

  assert.equal(clearReadiness.status, 200);
  assert.equal(clearReadiness.body.activationReadiness.canActivate, true);
  assert.equal(clearReadiness.body.activationReadiness.blockingOpenRuns.length, 0);

  const activation = await requestJson<{
    contentRelease: { contentReleaseId: string; status: string };
    activation: {
      forced: boolean;
      previousActiveContentReleaseId: string | null;
      supersededOpenRunCount: number;
    };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/content-releases/${secondReleaseId}/activate`,
    {
      method: "POST",
      body: { activatedByActorId: "activation-operator" }
    }
  );

  assert.equal(activation.status, 200);
  assert.equal(activation.body.contentRelease.contentReleaseId, secondReleaseId);
  assert.equal(activation.body.contentRelease.status, "active");
  assert.equal(activation.body.activation.forced, false);
  assert.equal(activation.body.activation.previousActiveContentReleaseId, firstReleaseId);
  assert.equal(activation.body.activation.supersededOpenRunCount, 0);
}

export async function checkWorkspaceList(
  { baseUrl, requestJson }: Pick<IntegrationHttp, "baseUrl" | "requestJson">
): Promise<void> {
  const tenantKey = `compact-list-${process.pid}-${Date.now()}`;
  const workspaceKey = "compact-content";
  await requestJson("/api/v1/platform/tenants", {
    method: "POST", body: { tenantKey, displayName: tenantKey }
  });
  await requestJson(`/api/v1/tenants/${tenantKey}/workspaces`, {
    method: "POST", body: { workspaceKey, displayName: workspaceKey }
  });
  const scope = `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}`;
  const prompt = `exact-large-content-${"x".repeat(512 * 1024)}`;
  const contentStructure = {
    bookletEntries: [
      { bookletKey: "compact-a", displayLabel: "First", unitEntries: [
        { unitKey: "compact-a-1", displayLabel: "One", content: prompt },
        { unitKey: "compact-a-2", displayLabel: "Two", content: prompt }
      ] },
      { bookletKey: "compact-b", displayLabel: "Second", unitEntries: [
        { unitKey: "compact-b-1", displayLabel: "Three", content: prompt }
      ] }
    ]
  };
  const sourceDocument = JSON.stringify(contentStructure);
  const uploaded = await requestJson<{ sourcePackage: { sourcePackageId: string } }>(`${scope}/source-packages`, {
    method: "POST", body: {
      fileName: "compact.json", mediaType: "application/json", sourceDocument, contentStructure
    }
  });
  assert.equal(uploaded.status, 201);
  const sourcePackageId = uploaded.body.sourcePackage.sourcePackageId;
  const imported = await requestJson<{
    importJob: { status: string };
    stagedContentRelease: { contentReleaseId: string } | null;
  }>(`${scope}/import-jobs`, { method: "POST", body: { sourcePackageId } });
  assert.equal(imported.status, 201);
  assert.equal(imported.body.importJob.status, "completed");
  const contentReleaseId = imported.body.stagedContentRelease?.contentReleaseId;
  assert.ok(contentReleaseId);
  await requestJson(`${scope}/content-releases/${contentReleaseId}/activate`, {
    method: "POST", body: { activatedByActorId: "compact-list-test" }
  });
  for (let index = 0; index < 4; index += 1) {
    const signedIn = await requestJson<{ participantSession: { participantSessionId: string } }>(
      "/api/v1/participant/auth/sign-in", {
        method: "POST", body: { tenantKey, workspaceKey, loginKey: `compact-reader-${index}` }
      }
    );
    assert.equal(signedIn.status, 200);
    const resumed = await requestJson(
      `/api/v1/participant/sessions/${signedIn.body.participantSession.participantSessionId}/resume`,
      { method: "POST", body: { bookletKey: "compact-a" } }
    );
    assert.equal(resumed.status, 200);
  }
  const files = await requestJson<ListSourcePackagesResponse>(`${scope}/source-packages`);
  const imports = await requestJson<ListImportJobsResponse>(`${scope}/import-jobs`);
  const releases = await requestJson<ListContentReleasesResponse>(`${scope}/content-releases`);
  const sessions = await requestJson<ListParticipantSessionsResponse>(`${scope}/participant-sessions`);
  for (const result of [files, imports, releases, sessions]) {
    assert.equal(result.status, 200);
    assert.ok(Buffer.byteLength(JSON.stringify(result.body)) < 40_000,
      "List payload must not grow with inline media or duplicate it for each participant.");
    assert.equal(JSON.stringify(result.body).includes("exact-large-content-"), false);
  }
  assert.equal(files.body.items[0]?.fileSizeBytes, Buffer.byteLength(sourceDocument));
  assert.equal(files.body.items[0]?.downloadAvailable, true);
  for (const sourcePackage of [files.body.items[0]?.sourcePackage, imports.body.items[0]?.sourcePackage,
    releases.body.items[0]?.sourcePackage]) {
    assert.equal(sourcePackage?.sourceDocument, null);
    assert.equal(sourcePackage?.contentStructure, null);
    assert.equal(sourcePackage?.sourcePackageId, sourcePackageId);
  }
  assert.equal(releases.body.items[0]?.contentRelease.bookletCount, 2);
  assert.equal(releases.body.items[0]?.contentRelease.unitCount, 3);
  assert.equal("runtimeSnapshot" in releases.body.items[0]!.contentRelease, false);
  assert.equal(releases.body.items[0]?.participantSessionCount, 4);
  assert.equal(releases.body.items[0]?.openTestRunCount, 4);
  assert.equal(sessions.body.items.length, 4);
  for (const session of sessions.body.items) {
    assert.equal(session.latestTestRun?.bookletKey, "compact-a");
    assert.equal(session.contentRelease?.contentReleaseId, contentReleaseId);
    assert.equal(session.contentRelease?.bookletCount, 2);
    assert.equal("runtimeSnapshot" in session.contentRelease!, false);
  }
  const releaseDetail = await requestJson<GetContentReleaseResponse>(`${scope}/content-releases/${contentReleaseId}`);
  assert.equal(releaseDetail.status, 200);
  assert.equal(releaseDetail.body.contentReleaseDetail.contentRelease.runtimeSnapshot.bookletEntries[0]?.unitEntries[0]?.content, prompt);
  assert.equal(releaseDetail.body.contentReleaseDetail.sourcePackage?.sourceDocument, sourceDocument);
  const sourceDetail = await requestJson<GetSourcePackageResponse>(`${scope}/source-packages/${sourcePackageId}`);
  assert.equal(sourceDetail.status, 200);
  assert.equal(sourceDetail.body.sourcePackageDetail.sourcePackage.sourceDocument, sourceDocument);
  assert.equal(sourceDetail.body.sourcePackageDetail.sourcePackage.contentStructure?.bookletEntries[0]?.unitEntries[0]?.content, prompt);
  const downloadPath = resolveRoutePath(productionApiRoutes.workspace.downloadSourcePackage, {
    tenantKey, workspaceKey, sourcePackageId
  });
  const downloaded = await fetch(`${baseUrl}${downloadPath}`);
  assert.equal(downloaded.status, 200);
  assert.equal(downloaded.headers.get("cache-control"), "private, no-store");
  assert.equal(await downloaded.text(), sourceDocument);
  const csv = await fetch(`${baseUrl}${resolveRoutePath(productionApiRoutes.workspace.exportContentReleasesCsv, {
    tenantKey, workspaceKey
  })}`);
  assert.equal(csv.status, 200);
  assert.equal(csv.headers.get("cache-control"), "private, no-store");
  const csvLines = (await csv.text()).trim().split("\n");
  const columns = csvLines[0]!.split(",");
  const values = csvLines[1]!.split(",").map(value => value.replace(/^"|"$/g, ""));
  assert.equal(values[columns.indexOf("bookletCount")], "2");
  assert.equal(values[columns.indexOf("unitCount")], "3");
}
