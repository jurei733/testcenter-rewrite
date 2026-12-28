import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createProductionApiServer } from "../../index.js";
import type { IntegrationHttp } from "../http.js";
import { createIsolatedServer, closeServer } from "../servers.js";
import { assertPostgresLocationRedacted, assertSecurityHeaders } from "../assertions.js";

export async function checkJsonLimits(
  { requestJsonAt }: Pick<IntegrationHttp, "requestJsonAt">
): Promise<void> {
  const isolated = await createIsolatedServer({
    FIRST_SLICE_STORE: "memory",
    FIRST_SLICE_MAX_JSON_BODY_BYTES: "96",
    FIRST_SLICE_MAX_SOURCE_PACKAGE_JSON_BODY_BYTES: "512",
    FIRST_SLICE_MAX_PARTICIPANT_PROGRESS_JSON_BODY_BYTES: "384"
  });

  try {
    const config = await requestJsonAt<{
      runtimeConfig: {
        maxJsonBodyBytes: number;
        maxSourcePackageJsonBodyBytes: number;
        maxParticipantProgressJsonBodyBytes: number;
        environment: { firstSliceMaxJsonBodyBytesPresent: boolean };
      };
    }>(isolated.baseUrl, "/diagnostics/config");

    assert.equal(config.status, 200);
    assert.equal(config.body.runtimeConfig.maxJsonBodyBytes, 96);
    assert.equal(config.body.runtimeConfig.maxSourcePackageJsonBodyBytes, 512);
    assert.equal(
      config.body.runtimeConfig.maxParticipantProgressJsonBodyBytes,
      384
    );
    assert.equal(
      config.body.runtimeConfig.environment.firstSliceMaxJsonBodyBytesPresent,
      true
    );

    const oversizedResponse = await fetch(
      `${isolated.baseUrl}/api/v1/admin/auth/bootstrap`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          username: "large-body-admin",
          displayName: "Large Body Admin",
          password: "x".repeat(128)
        })
      }
    );
    const oversizedBody = (await oversizedResponse.json()) as {
      error: string;
      details: { maxJsonBodyBytes: number };
    };

    assert.equal(oversizedResponse.status, 413);
    assert.equal(oversizedBody.error, "request_body_too_large");
    assert.equal(oversizedBody.details.maxJsonBodyBytes, 96);

    const tenant = await requestJsonAt<{ tenant: { tenantKey: string } }>(
      isolated.baseUrl,
      "/api/v1/platform/tenants",
      {
        method: "POST",
        body: { tenantKey: "body-limit", displayName: "Body Limit" }
      }
    );
    assert.equal(tenant.status, 201);
    const workspace = await requestJsonAt(
      isolated.baseUrl,
      "/api/v1/tenants/body-limit/workspaces",
      {
        method: "POST",
        body: { workspaceKey: "uploads", displayName: "Uploads" }
      }
    );
    assert.equal(workspace.status, 201);
    const sourcePackageWithinUploadLimit = await requestJsonAt(
      isolated.baseUrl,
      "/api/v1/tenants/body-limit/workspaces/uploads/source-packages",
      {
        method: "POST",
        body: {
          fileName: "above-command-limit.txt",
          mediaType: "text/plain",
          sourceDocument: "x".repeat(128)
        }
      }
    );
    assert.equal(sourcePackageWithinUploadLimit.status, 201);

    const sourcePackageAboveUploadLimit = await requestJsonAt<{
      error: string;
      details: { maxJsonBodyBytes: number };
    }>(
      isolated.baseUrl,
      "/api/v1/tenants/body-limit/workspaces/uploads/source-packages",
      {
        method: "POST",
        body: {
          fileName: "above-upload-limit.txt",
          mediaType: "text/plain",
          sourceDocument: "x".repeat(512)
        }
      }
    );
    assert.equal(sourcePackageAboveUploadLimit.status, 413);
    assert.equal(sourcePackageAboveUploadLimit.body.error, "request_body_too_large");
    assert.equal(
      sourcePackageAboveUploadLimit.body.details.maxJsonBodyBytes,
      512
    );
  } finally {
    await closeServer(isolated.server);
  }
}

export async function checkHttpTimeouts(
  { requestJsonAt }: Pick<IntegrationHttp, "requestJsonAt">
): Promise<void> {
  const isolated = await createIsolatedServer({
    FIRST_SLICE_STORE: "memory",
    HTTP_HEADERS_TIMEOUT_MS: "7000",
    HTTP_REQUEST_TIMEOUT_MS: "11000",
    HTTP_KEEP_ALIVE_TIMEOUT_MS: "3000"
  });

  try {
    assert.equal(isolated.server.headersTimeout, 7000);
    assert.equal(isolated.server.requestTimeout, 11000);
    assert.equal(isolated.server.keepAliveTimeout, 3000);

    const config = await requestJsonAt<{
      runtimeConfig: {
        httpTimeouts: {
          headersTimeoutMs: number;
          requestTimeoutMs: number;
          keepAliveTimeoutMs: number;
        };
        environment: {
          httpHeadersTimeoutMsPresent: boolean;
          httpRequestTimeoutMsPresent: boolean;
          httpKeepAliveTimeoutMsPresent: boolean;
        };
      };
    }>(isolated.baseUrl, "/diagnostics/config");

    assert.equal(config.status, 200);
    assert.deepEqual(config.body.runtimeConfig.httpTimeouts, {
      headersTimeoutMs: 7000,
      requestTimeoutMs: 11000,
      keepAliveTimeoutMs: 3000
    });
    assert.equal(
      config.body.runtimeConfig.environment.httpHeadersTimeoutMsPresent,
      true
    );
    assert.equal(
      config.body.runtimeConfig.environment.httpRequestTimeoutMsPresent,
      true
    );
    assert.equal(
      config.body.runtimeConfig.environment.httpKeepAliveTimeoutMsPresent,
      true
    );
  } finally {
    await closeServer(isolated.server);
  }
}

export async function checkProductionTransport(
  { requestJsonAt }: Pick<IntegrationHttp, "requestJsonAt">
): Promise<void> {
  const secretDirectory = mkdtempSync(
    join(tmpdir(), "testcenter-rewrite-bootstrap-")
  );
  const secretFile = join(secretDirectory, "admin-password");
  const storeFile = join(secretDirectory, "bootstrap-store.json");
  const bootstrapPassword = "Production-Bootstrap-Secret-42";
  writeFileSync(secretFile, `${bootstrapPassword}\n`, {
    encoding: "utf8",
    mode: 0o600
  });
  const isolatedEnvironment = {
    FIRST_SLICE_STORE: "file",
    FIRST_SLICE_FILE: storeFile,
    FIRST_SLICE_OPERATOR_AUTH_REQUIRED: "true",
    FIRST_SLICE_HSTS_ENABLED: "true",
    FIRST_SLICE_BOOTSTRAP_ADMIN_USERNAME: "release.admin",
    FIRST_SLICE_BOOTSTRAP_ADMIN_DISPLAY_NAME: "Release Administrator",
    FIRST_SLICE_BOOTSTRAP_ADMIN_PASSWORD_FILE: secretFile
  };
  let activeServer: Awaited<ReturnType<typeof createProductionApiServer>> | null =
    null;

  const verifyBootstrappedRuntime = async (targetBaseUrl: string) => {
    const readiness = await fetch(`${targetBaseUrl}/readyz`);
    assert.equal(readiness.status, 200);
    assert.equal(
      readiness.headers.get("strict-transport-security"),
      "max-age=31536000; includeSubDomains"
    );

    const config = await requestJsonAt<{
      runtimeConfig: {
        transportSecurity: { hstsEnabled: boolean };
        bootstrapAdmin: { configured: boolean };
        environment: {
          firstSliceHstsEnabled: boolean;
          firstSliceBootstrapAdminUsernamePresent: boolean;
          firstSliceBootstrapAdminDisplayNamePresent: boolean;
          firstSliceBootstrapAdminPasswordFilePresent: boolean;
        };
      };
    }>(targetBaseUrl, "/diagnostics/config");
    assert.equal(config.status, 200);
    assert.deepEqual(config.body.runtimeConfig.transportSecurity, {
      hstsEnabled: true
    });
    assert.deepEqual(config.body.runtimeConfig.bootstrapAdmin, {
      configured: true
    });
    assert.equal(
      config.body.runtimeConfig.environment.firstSliceHstsEnabled,
      true
    );
    assert.equal(
      config.body.runtimeConfig.environment
        .firstSliceBootstrapAdminUsernamePresent,
      true
    );
    assert.equal(
      config.body.runtimeConfig.environment
        .firstSliceBootstrapAdminDisplayNamePresent,
      true
    );
    assert.equal(
      config.body.runtimeConfig.environment
        .firstSliceBootstrapAdminPasswordFilePresent,
      true
    );
    assert.equal(JSON.stringify(config.body).includes(bootstrapPassword), false);
    assert.equal(JSON.stringify(config.body).includes(secretFile), false);

    const signIn = await requestJsonAt<{
      adminUser: { username: string; displayName: string };
      roleAssignments: Array<{ role: string }>;
    }>(targetBaseUrl, "/api/v1/admin/auth/sign-in", {
      method: "POST",
      body: {
        username: "release.admin",
        password: bootstrapPassword
      }
    });
    assert.equal(signIn.status, 200);
    assert.equal(signIn.body.adminUser.username, "release.admin");
    assert.equal(
      signIn.body.adminUser.displayName,
      "Release Administrator"
    );
    assert.equal(signIn.body.roleAssignments[0]?.role, "platform_admin");

    const duplicateBootstrap = await requestJsonAt<{ error: string }>(
      targetBaseUrl,
      "/api/v1/admin/auth/bootstrap",
      {
        method: "POST",
        body: {
          username: "second.admin",
          password: "Second-Administrator-Secret-43"
        }
      }
    );
    assert.equal(duplicateBootstrap.status, 409);
    assert.equal(
      duplicateBootstrap.body.error,
      "admin_bootstrap_already_completed"
    );
  };

  try {
    const initial = await createIsolatedServer(isolatedEnvironment);
    activeServer = initial.server;
    await verifyBootstrappedRuntime(initial.baseUrl);
    await closeServer(activeServer);
    activeServer = null;

    const restarted = await createIsolatedServer(isolatedEnvironment);
    activeServer = restarted.server;
    await verifyBootstrappedRuntime(restarted.baseUrl);

    const hstsDisabled = await createIsolatedServer({
      FIRST_SLICE_STORE: "memory",
      FIRST_SLICE_HSTS_ENABLED: "false"
    });
    try {
      const response = await fetch(`${hstsDisabled.baseUrl}/healthz`);
      assert.equal(response.status, 200);
      assert.equal(response.headers.get("strict-transport-security"), null);
    } finally {
      await closeServer(hstsDisabled.server);
    }
  } finally {
    if (activeServer) {
      await closeServer(activeServer);
    }
    rmSync(secretDirectory, { recursive: true, force: true });
  }
}

export async function checkShutdownSettings(
  { requestJsonAt }: Pick<IntegrationHttp, "requestJsonAt">
): Promise<void> {
  const isolated = await createIsolatedServer({
    FIRST_SLICE_STORE: "memory",
    PORT: "4510",
    SHUTDOWN_DRAIN_DELAY_MS: "250"
  });

  try {
    const config = await requestJsonAt<{
      runtimeConfig: {
        port: number;
        shutdownDrainDelayMs: number;
      };
    }>(isolated.baseUrl, "/diagnostics/config");

    assert.equal(config.status, 200);
    assert.equal(config.body.runtimeConfig.port, 4510);
    assert.equal(config.body.runtimeConfig.shutdownDrainDelayMs, 250);
  } finally {
    await closeServer(isolated.server);
  }

  await assert.rejects(
    () =>
      createIsolatedServer({
        FIRST_SLICE_STORE: "memory",
        PORT: "0"
      }),
    /PORT must be a positive integer/
  );

  await assert.rejects(
    () =>
      createIsolatedServer({
        FIRST_SLICE_STORE: "memory",
        PORT: "70000"
      }),
    /PORT must be between 1 and 65535/
  );

  await assert.rejects(
    () =>
      createIsolatedServer({
        FIRST_SLICE_STORE: "memory",
        SHUTDOWN_DRAIN_DELAY_MS: "250ms"
      }),
    /SHUTDOWN_DRAIN_DELAY_MS must be a non-negative integer/
  );

  await assert.rejects(
    () =>
      createIsolatedServer({
        FIRST_SLICE_STORE: "memory",
        FIRST_SLICE_PARTICIPANT_LOGIN_MAX_FAILURES: "0"
      }),
    /FIRST_SLICE_PARTICIPANT_LOGIN_MAX_FAILURES must be a positive integer/
  );

  await assert.rejects(
    () =>
      createIsolatedServer({
        FIRST_SLICE_STORE: "memory",
        FIRST_SLICE_PARTICIPANT_LOGIN_FAILURE_WINDOW_MS: "1.5"
      }),
    /FIRST_SLICE_PARTICIPANT_LOGIN_FAILURE_WINDOW_MS must be a non-negative integer/
  );

  await assert.rejects(
    () =>
      createIsolatedServer({
        FIRST_SLICE_STORE: "memory",
        FIRST_SLICE_ADMIN_PASSWORD_MIN_LENGTH: "61"
      }),
    /FIRST_SLICE_ADMIN_PASSWORD_MIN_LENGTH must be between 1 and 60/
  );

  await assert.rejects(
    () =>
      createIsolatedServer({
        FIRST_SLICE_STORE: "memory",
        FIRST_SLICE_ADMIN_PASSWORD_PATTERN: "["
      }),
    /FIRST_SLICE_ADMIN_PASSWORD_PATTERN must be a valid JavaScript regular expression/
  );

  await assert.rejects(
    () =>
      createIsolatedServer({
        FIRST_SLICE_STORE: "memory",
        FIRST_SLICE_HSTS_ENABLED: "sometimes"
      }),
    /FIRST_SLICE_HSTS_ENABLED must be a boolean flag/
  );

  await assert.rejects(
    () =>
      createIsolatedServer({
        FIRST_SLICE_STORE: "memory",
        FIRST_SLICE_BOOTSTRAP_ADMIN_USERNAME: "incomplete.admin"
      }),
    /FIRST_SLICE_BOOTSTRAP_ADMIN_USERNAME and FIRST_SLICE_BOOTSTRAP_ADMIN_PASSWORD_FILE must be configured together/
  );

  await assert.rejects(
    () =>
      createIsolatedServer({
        FIRST_SLICE_STORE: "memory",
        FIRST_SLICE_PROOF_OF_WORK_SCOPES: "admin,unknown",
        FIRST_SLICE_PROOF_OF_WORK_SECRET:
          "startup-proof-of-work-secret-1234567890"
      }),
    /FIRST_SLICE_PROOF_OF_WORK_SCOPES contains unsupported scope 'unknown'/
  );

  await assert.rejects(
    () =>
      createIsolatedServer({
        FIRST_SLICE_STORE: "memory",
        FIRST_SLICE_PROOF_OF_WORK_SCOPES: "admin",
        FIRST_SLICE_PROOF_OF_WORK_SECRET: ""
      }),
    /FIRST_SLICE_PROOF_OF_WORK_SECRET is required when proof-of-work scopes are enabled/
  );

  await assert.rejects(
    () =>
      createIsolatedServer({
        FIRST_SLICE_STORE: "memory",
        FIRST_SLICE_PROOF_OF_WORK_SECRET: "short-secret"
      }),
    /FIRST_SLICE_PROOF_OF_WORK_SECRET must contain at least 32 characters/
  );

  await assert.rejects(
    () =>
      createIsolatedServer({
        FIRST_SLICE_STORE: "memory",
        FIRST_SLICE_PROOF_OF_WORK_SECRET:
          "same-proof-of-work-secret-1234567890",
        FIRST_SLICE_PROOF_OF_WORK_PREVIOUS_SECRET:
          "same-proof-of-work-secret-1234567890"
      }),
    /FIRST_SLICE_PROOF_OF_WORK_PREVIOUS_SECRET must differ/
  );

  await assert.rejects(
    () =>
      createIsolatedServer({
        FIRST_SLICE_STORE: "memory",
        FIRST_SLICE_PROOF_OF_WORK_MAX_NUMBER: "10000001"
      }),
    /FIRST_SLICE_PROOF_OF_WORK_MAX_NUMBER must be between 1 and 10000000/
  );

  await assert.rejects(
    () =>
      createIsolatedServer({
        FIRST_SLICE_STORE: "memory",
        FIRST_SLICE_PROOF_OF_WORK_TTL_MS: "999"
      }),
    /FIRST_SLICE_PROOF_OF_WORK_TTL_MS must be between 1000 and 600000/
  );
}

export async function checkMetrics({ baseUrl }: Pick<IntegrationHttp, "baseUrl">): Promise<void> {
  const healthResponse = await fetch(`${baseUrl}/healthz`);
  assert.equal(healthResponse.status, 200);
  assert.ok(healthResponse.headers.get("x-request-id"));
  assertSecurityHeaders(healthResponse);

  const headHealthResponse = await fetch(`${baseUrl}/healthz`, { method: "HEAD" });
  assert.equal(headHealthResponse.status, 200);
  assert.ok(headHealthResponse.headers.get("x-request-id"));
  assertSecurityHeaders(headHealthResponse);
  assert.equal(await headHealthResponse.text(), "");

  const metricsResponse = await fetch(`${baseUrl}/metrics`);
  assert.equal(metricsResponse.status, 200);
  assert.ok(metricsResponse.headers.get("x-request-id"));
  assertSecurityHeaders(metricsResponse);

  const metrics = (await metricsResponse.json()) as {
    phase: string;
    runtime: {
      activeRequests: number;
      totalRequests: number;
      completedRequests: number;
    };
    memory: {
      rssBytes: number;
      heapTotalBytes: number;
      heapUsedBytes: number;
      externalBytes: number;
      arrayBuffersBytes: number;
    };
    requestCountsByMethod: Record<string, number>;
    requestCountsByRoute: Record<string, number>;
    responseCountsByStatusCode: Record<string, number>;
    requestLatencyByRoute: Record<
      string,
      { count: number; totalMs: number; maxMs: number; bucketCounts: Record<string, number> }
    >;
    errorCounts: {
      firstSlice: number;
      invalidJson: number;
      routeNotFound: number;
      storageNotReady: number;
      internal: number;
    };
  };

  assert.equal(metrics.phase, "production-baseline");
  assert.ok(metrics.runtime.totalRequests >= 3);
  assert.ok(metrics.runtime.completedRequests >= 1);
  assert.ok(metrics.requestCountsByMethod.GET >= 2);
  assert.ok(metrics.requestCountsByMethod.HEAD >= 1);
  assert.ok(metrics.requestCountsByRoute["GET /healthz"] >= 2);
  assert.ok(metrics.requestCountsByRoute["GET /metrics"] >= 1);
  assert.ok(metrics.responseCountsByStatusCode["200"] >= 1);
  assert.equal(typeof metrics.memory.rssBytes, "number");
  assert.ok(metrics.memory.rssBytes > 0);
  assert.ok(metrics.requestLatencyByRoute["GET /healthz"]?.count >= 1);
  assert.ok(
    typeof metrics.requestLatencyByRoute["GET /healthz"]?.bucketCounts["+Inf"] ===
      "number"
  );
  assert.equal(typeof metrics.errorCounts.internal, "number");

  const prometheusResponse = await fetch(`${baseUrl}/metrics/prometheus`);
  assert.equal(prometheusResponse.status, 200);
  assertSecurityHeaders(prometheusResponse);
  assert.match(
    prometheusResponse.headers.get("content-type") ?? "",
    /text\/plain/
  );

  const prometheusBody = await prometheusResponse.text();
  assert.match(prometheusBody, /rewrite_app_total_requests /);
  assert.match(prometheusBody, /rewrite_app_build_info\{/);
  assert.match(prometheusBody, /rewrite_app_request_count_by_route\{route="GET \/healthz"\}/);
  assert.match(prometheusBody, /rewrite_app_request_duration_ms_bucket\{route="GET \/healthz",le="\+Inf"\}/);
  assert.match(prometheusBody, /rewrite_app_process_resident_memory_bytes /);

  const diagnosticsResponse = await fetch(`${baseUrl}/diagnostics/runtime`);
  assert.equal(diagnosticsResponse.status, 200);
  assertSecurityHeaders(diagnosticsResponse);
  const diagnostics = (await diagnosticsResponse.json()) as {
    storage: { kind: string; location: string | null };
    recentEvents: Array<{ event: string; details: { route?: string } }>;
  };

  assert.equal(typeof diagnostics.storage.kind, "string");
  assertPostgresLocationRedacted(
    "diagnostics.storage.location",
    diagnostics.storage.location
  );
  assert.equal(Array.isArray(diagnostics.recentEvents), true);
  assert.equal(
    diagnostics.recentEvents.some(
      event =>
        event.event === "http_request_completed" &&
        event.details.route === "GET /healthz"
    ),
    true
  );

  const configResponse = await fetch(`${baseUrl}/diagnostics/config`);
  assert.equal(configResponse.status, 200);
  const config = (await configResponse.json()) as {
    runtimeConfig: {
      port: number;
      shutdownDrainDelayMs: number;
      maxJsonBodyBytes: number;
      maxSourcePackageJsonBodyBytes: number;
      maxParticipantProgressJsonBodyBytes: number;
      httpTimeouts: {
        headersTimeoutMs: number;
        requestTimeoutMs: number;
        keepAliveTimeoutMs: number;
      };
      storage: { kind: string; location: string | null };
      environment: {
        firstSliceStore: string;
        firstSlicePostgresUrlPresent: boolean;
        firstSliceMaxSourcePackageJsonBodyBytesPresent: boolean;
        firstSliceMaxParticipantProgressJsonBodyBytesPresent: boolean;
      };
    };
  };

  assert.equal(typeof config.runtimeConfig.port, "number");
  assert.equal(typeof config.runtimeConfig.shutdownDrainDelayMs, "number");
  assert.equal(typeof config.runtimeConfig.maxJsonBodyBytes, "number");
  assert.equal(
    typeof config.runtimeConfig.maxSourcePackageJsonBodyBytes,
    "number"
  );
  assert.equal(
    typeof config.runtimeConfig.maxParticipantProgressJsonBodyBytes,
    "number"
  );
  assert.equal(typeof config.runtimeConfig.httpTimeouts.headersTimeoutMs, "number");
  assert.equal(typeof config.runtimeConfig.httpTimeouts.requestTimeoutMs, "number");
  assert.equal(
    typeof config.runtimeConfig.httpTimeouts.keepAliveTimeoutMs,
    "number"
  );
  assert.equal(config.runtimeConfig.storage.kind, diagnostics.storage.kind);
  assert.equal(
    typeof config.runtimeConfig.environment.firstSliceStore,
    "string"
  );
  assert.equal(
    typeof config.runtimeConfig.environment.firstSlicePostgresUrlPresent,
    "boolean"
  );
  assert.equal(
    typeof config.runtimeConfig.environment
      .firstSliceMaxSourcePackageJsonBodyBytesPresent,
    "boolean"
  );
  assert.equal(
    typeof config.runtimeConfig.environment
      .firstSliceMaxParticipantProgressJsonBodyBytesPresent,
    "boolean"
  );
  assertPostgresLocationRedacted(
    "runtimeConfig.storage.location",
    config.runtimeConfig.storage.location
  );

  const manifestResponse = await fetch(`${baseUrl}/manifest`);
  assert.equal(manifestResponse.status, 200);
  const manifest = (await manifestResponse.json()) as {
    storage: { kind: string; location: string | null };
    capabilities: string[];
    routes: {
      platform: {
        exportTenantsCsv: string;
      };
      workspace: {
        exportWorkspacesCsv: string;
        exportWorkspaceOverviewCsv: string;
        deleteWorkspace: string;
        importParticipantRoster: string;
        listParticipantRoster: string;
        exportParticipantRosterCsv: string;
        exportParticipantSessionsCsv: string;
        exportSourcePackagesCsv: string;
        exportImportJobsCsv: string;
        exportContentReleasesCsv: string;
        listDetailedResponses: string;
        listGroupResults: string;
        exportStudyMonitorCsv: string;
        getStudyMonitorParticipantMatrix: string;
        getStudyMonitorParticipant: string;
        exportStudyMonitorParticipantMatrixCsv: string;
        exportStudyMonitorRunCsv: string;
        exportOpenRunsCsv: string;
        exportResponseCsv: string;
        exportOriginalResultArchive: string;
        exportLogCsv: string;
        exportReviewCsv: string;
        downloadSourcePackage: string;
        getSourcePackageDeletionReadiness: string;
        deleteSourcePackage: string;
        deleteSourcePackages: string;
        replaceSourcePackage: string;
        listReviews: string;
        deleteGroupResults: string;
        deleteGroupResultsBulk: string;
        getContentReleaseActivationReadiness: string;
      };
      system: {
        getRuntimeDiagnostics: string;
        getRuntimeConfig: string;
      };
      admin: {
        listSessions: string;
        revokeSessions: string;
        revokeSession: string;
        exportSessionsCsv: string;
        exportUsersCsv: string;
        exportAuditEventsCsv: string;
      };
      monitor: {
        openRuns: string;
        eventStream: string;
        issueRunCommand: string;
      };
      participant: {
        exportReviewsCsv: string;
      };
    };
  };

  assertPostgresLocationRedacted("manifest.storage.location", manifest.storage.location);

  for (const capability of [
    "admin_session_read",
    "admin_user_directory",
    "admin_session_revoke",
    "admin_session_csv_export",
    "admin_user_csv_export",
    "admin_audit_read",
    "admin_audit_csv_export",
    "tenant_directory_csv_export",
    "workspace_directory_csv_export",
    "workspace_overview_csv_export",
    "source_package_read",
    "source_package_download",
    "source_package_delete",
    "source_package_replace",
    "source_package_csv_export",
    "source_package_retry",
    "import_job_read",
    "import_job_csv_export",
    "content_release_read",
    "content_release_csv_export",
    "content_release_readiness",
    "participant_roster_import",
    "participant_roster_read",
    "participant_roster_csv_export",
    "participant_session_read",
    "participant_session_csv_export",
    "detailed_response_read",
    "response_csv_export",
    "original_result_archive_export",
    "result_group_read",
    "review_workflow",
    "review_csv_export",
    "log_csv_export",
    "study_monitor_csv_export",
    "study_monitor_participant_matrix_csv_export",
    "study_monitor_run_csv_export",
    "result_deletion",
    "study_monitor_read",
    "study_monitor_attention",
    "monitor_open_runs_csv_export",
    "monitor_event_stream",
    "monitor_run_control",
    "system_diagnostics",
    "frontend_shell"
  ]) {
    assert.ok(
      manifest.capabilities.includes(capability),
      `Expected manifest capability ${capability}`
    );
  }

  assert.match(manifest.routes.platform.exportTenantsCsv, /tenants\.csv/);
  assert.match(manifest.routes.workspace.exportWorkspacesCsv, /workspaces\.csv/);
  assert.match(manifest.routes.workspace.importParticipantRoster, /participant-roster/);
  assert.match(
    manifest.routes.workspace.exportWorkspaceOverviewCsv,
    /workspace-overview\.csv/
  );
  assert.match(manifest.routes.workspace.listParticipantRoster, /participant-roster/);
  assert.match(
    manifest.routes.workspace.deleteWorkspace,
    /workspaces\/:workspaceKey/
  );
  assert.match(
    manifest.routes.workspace.downloadSourcePackage,
    /source-packages\/.+\/download/
  );
  assert.match(
    manifest.routes.workspace.getSourcePackageDeletionReadiness,
    /source-packages\/.+\/deletion-readiness/
  );
  assert.match(
    manifest.routes.workspace.deleteSourcePackage,
    /source-packages\/.+/
  );
  assert.match(
    manifest.routes.workspace.deleteSourcePackages,
    /source-package-deletions/
  );
  assert.match(
    manifest.routes.workspace.replaceSourcePackage,
    /source-packages\/.+\/replacements/
  );
  assert.match(
    manifest.routes.workspace.exportParticipantRosterCsv,
    /participant-roster\.csv/
  );
  assert.match(
    manifest.routes.workspace.exportParticipantSessionsCsv,
    /participant-sessions\.csv/
  );
  assert.match(
    manifest.routes.workspace.exportSourcePackagesCsv,
    /source-packages\.csv/
  );
  assert.match(
    manifest.routes.workspace.exportImportJobsCsv,
    /import-jobs\.csv/
  );
  assert.match(
    manifest.routes.workspace.exportContentReleasesCsv,
    /content-releases\.csv/
  );
  assert.match(manifest.routes.workspace.listDetailedResponses, /responses\/detailed/);
  assert.match(manifest.routes.workspace.listGroupResults, /results\/groups/);
  assert.match(manifest.routes.workspace.exportStudyMonitorCsv, /study-monitor\.csv/);
  assert.match(
    manifest.routes.workspace.getStudyMonitorParticipantMatrix,
    /study-monitor\/participants/
  );
  assert.match(
    manifest.routes.workspace.getStudyMonitorParticipant,
    /study-monitor\/participants\/:loginKey/
  );
  assert.match(
    manifest.routes.workspace.exportStudyMonitorParticipantMatrixCsv,
    /study-monitor-participants\.csv/
  );
  assert.match(
    manifest.routes.workspace.exportStudyMonitorRunCsv,
    /study-monitor-runs\/:testRunId\.csv/
  );
  assert.match(manifest.routes.workspace.exportOpenRunsCsv, /open-runs\.csv/);
  assert.match(manifest.routes.workspace.exportResponseCsv, /responses\.csv/);
  assert.match(
    manifest.routes.workspace.exportOriginalResultArchive,
    /original-results\.zip/
  );
  assert.match(manifest.routes.workspace.exportLogCsv, /logs\.csv/);
  assert.match(manifest.routes.workspace.exportReviewCsv, /reviews\.csv/);
  assert.match(manifest.routes.participant.exportReviewsCsv, /reviews\.csv/);
  assert.match(manifest.routes.workspace.listReviews, /reviews/);
  assert.match(manifest.routes.workspace.deleteGroupResults, /results\/groups/);
  assert.equal(
    manifest.routes.workspace.deleteGroupResultsBulk,
    manifest.routes.workspace.listGroupResults
  );
  assert.match(
    manifest.routes.workspace.getContentReleaseActivationReadiness,
    /activation-readiness/
  );
  assert.match(manifest.routes.admin.listSessions, /auth\/sessions/);
  assert.match(manifest.routes.admin.revokeSession, /auth\/sessions\/:adminSessionId/);
  assert.match(manifest.routes.admin.revokeSessions, /auth\/sessions:revoke/);
  assert.match(manifest.routes.admin.exportSessionsCsv, /sessions\.csv/);
  assert.match(manifest.routes.admin.exportUsersCsv, /users\.csv/);
  assert.match(manifest.routes.admin.exportAuditEventsCsv, /audit-events\.csv/);
  assert.match(manifest.routes.monitor.openRuns, /monitor\/open-runs/);
  assert.match(manifest.routes.monitor.eventStream, /monitor\/events/);
  assert.match(
    manifest.routes.monitor.issueRunCommand,
    /monitor\/open-runs\/:testRunId\/commands/
  );
  assert.equal(manifest.routes.system.getRuntimeDiagnostics, "/diagnostics/runtime");
  assert.equal(manifest.routes.system.getRuntimeConfig, "/diagnostics/config");
}

export async function checkShellEntryPoints(
  { baseUrl, requestText }: Pick<IntegrationHttp, "baseUrl" | "requestText">
): Promise<void> {
  const appHeadResponse = await requestText("/app", { method: "HEAD" });
  assert.equal(appHeadResponse.status, 200);
  assert.match(appHeadResponse.contentType ?? "", /text\/html/);
  assert.equal(appHeadResponse.body, "");
  const appHeadFetchResponse = await fetch(`${baseUrl}/app`, { method: "HEAD" });
  assertSecurityHeaders(appHeadFetchResponse);

  const appResponse = await requestText("/app");

  assert.equal(appResponse.status, 200);
  assert.match(appResponse.contentType ?? "", /text\/html/);
  assert.match(appResponse.body, /<app-root><\/app-root>/);
  assert.match(appResponse.body, /<base href="\/app\/"\s*\/?>/);
  assert.match(appResponse.body, /<title>Testcenter Rewrite App<\/title>/);
  const appFetchResponse = await fetch(`${baseUrl}/app`);
  assertSecurityHeaders(appFetchResponse);
  assert.match(appFetchResponse.headers.get("cache-control") ?? "", /no-cache/);

  for (const path of [
    "/app/group-monitor/OWNED.UI.GROUP/full",
    "/app/group-monitor/OWNED.UI.GROUP/profile.7",
    "/app/group-monitor/owned%2Fgroup/profile.7",
    "/app/check/1/R99.UNITCHECK",
    ...["w", "n", "u", "q", "r"].map(step => `/app/check/1/R99.UNITCHECK/${step}`)
  ]) {
    for (const method of ["GET", "HEAD"]) {
      const nativeEntry = await fetch(baseUrl + path, { method });
      assert.equal(nativeEntry.status, 200);
      assert.match(nativeEntry.headers.get("content-type") ?? "", /text\/html/);
      assertSecurityHeaders(nativeEntry);
      assert.match(nativeEntry.headers.get("cache-control") ?? "", /no-cache/);
      if (method === "HEAD") assert.equal(await nativeEntry.text(), "");
      else assert.match(await nativeEntry.text(), /<app-root><\/app-root>/);
    }
  }
  for (const path of [
    "/app/missing-native-test.js",
    "/app/group-monitor/owned/profile/unknown.js",
    "/app/check/1/R99.UNITCHECK/unknown.js"
  ]) {
    const missingAsset = await fetch(baseUrl + path);
    assert.equal(missingAsset.status, 404);
    assert.match(missingAsset.headers.get("content-type") ?? "", /application\/json/);
  }

  const participantEntryResponse = await fetch(
    `${baseUrl}/participant?workspaceKey=demo-workspace`,
    { redirect: "manual" }
  );
  assert.equal(participantEntryResponse.status, 302);
  assertSecurityHeaders(participantEntryResponse);
  assert.equal(
    participantEntryResponse.headers.get("location"),
    "/app/participant?workspaceKey=demo-workspace"
  );

  const participantEntryHeadResponse = await fetch(
    `${baseUrl}/participant?workspaceKey=demo-workspace`,
    { method: "HEAD", redirect: "manual" }
  );
  assert.equal(participantEntryHeadResponse.status, 302);
  assertSecurityHeaders(participantEntryHeadResponse);
  assert.equal(
    participantEntryHeadResponse.headers.get("location"),
    "/app/participant?workspaceKey=demo-workspace"
  );
  assert.equal(await participantEntryHeadResponse.text(), "");

  const systemCheckEntryResponse = await fetch(
    `${baseUrl}/system-check?tenantKey=demo-tenant&workspaceKey=demo-workspace`,
    { redirect: "manual" }
  );
  assert.equal(systemCheckEntryResponse.status, 302);
  assertSecurityHeaders(systemCheckEntryResponse);
  assert.equal(
    systemCheckEntryResponse.headers.get("location"),
    "/app/system-check?tenantKey=demo-tenant&workspaceKey=demo-workspace"
  );

  const scriptMatch = appResponse.body.match(
    /<script src="([^"]*main[^"]*\.js)" type="module"><\/script>/
  );
  assert.ok(scriptMatch, "Expected Angular app shell to reference a main bundle.");

  const stylesheetMatch = appResponse.body.match(
    /<link rel="stylesheet" href="([^"]*styles[^"]*\.css)"/
  );
  assert.ok(
    stylesheetMatch,
    "Expected Angular app shell to reference a stylesheet bundle."
  );

  const scriptResponse = await fetch(`${baseUrl}/app/${scriptMatch[1]}`);
  assert.equal(scriptResponse.status, 200);
  assertSecurityHeaders(scriptResponse);
  assert.match(scriptResponse.headers.get("content-type") ?? "", /javascript/);
  assert.match(
    scriptResponse.headers.get("cache-control") ?? "",
    /(?:^|\/)(?:chunk|main)-[a-z0-9]+\.js$/i.test(scriptMatch[1])
      ? /immutable/
      : /no-cache/
  );

  const stylesheetResponse = await fetch(`${baseUrl}/app/${stylesheetMatch[1]}`);
  assert.equal(stylesheetResponse.status, 200);
  assertSecurityHeaders(stylesheetResponse);
  assert.match(stylesheetResponse.headers.get("content-type") ?? "", /text\/css/);
  assert.match(
    stylesheetResponse.headers.get("cache-control") ?? "",
    /(?:^|\/)styles-[a-z0-9]+\.css$/i.test(stylesheetMatch[1])
      ? /immutable/
      : /no-cache/
  );

  const serviceWorkerResponse = await fetch(`${baseUrl}/app/service-worker.js`);
  assert.equal(serviceWorkerResponse.status, 200);
  assertSecurityHeaders(serviceWorkerResponse);
  assert.match(
    serviceWorkerResponse.headers.get("content-type") ?? "",
    /javascript/
  );
  assert.match(
    serviceWorkerResponse.headers.get("cache-control") ?? "",
    /no-cache/
  );
  assert.equal(
    serviceWorkerResponse.headers.get("service-worker-allowed"),
    "/app/"
  );
  assert.match(await serviceWorkerResponse.text(), /APP_SHELL_URL/);

  const webManifestResponse = await fetch(`${baseUrl}/app/manifest.webmanifest`);
  assert.equal(webManifestResponse.status, 200);
  assertSecurityHeaders(webManifestResponse);
  assert.match(
    webManifestResponse.headers.get("content-type") ?? "",
    /application\/manifest\+json/
  );
  const webManifest = (await webManifestResponse.json()) as {
    start_url: string;
    scope: string;
    display: string;
  };
  assert.equal(webManifest.start_url, "/app/native-start/dispatch");
  assert.equal(webManifest.scope, "/app/");
  assert.equal(webManifest.display, "standalone");
}
