import { localDemoSourcePackage } from "./local-demo-bootstrap.js";
import { runtimeErrorDetails } from "./runtime-error-details.js";
import { recordRuntimeOperationalEvent } from "./runtime-metrics.js";
import { type FirstSliceRepository, type FirstSliceServices } from "@testcenter-rewrite-app/application";
import { type RuntimeOperationalEvent } from "@testcenter-rewrite-app/contracts";
import { createFileFirstSliceStorage } from "@testcenter-rewrite-app/file-store";
import { createInMemoryFirstSliceRepository } from "@testcenter-rewrite-app/memory-store";
import {
  createPostgresFirstSliceStorage,
  POSTGRES_FIRST_SLICE_SCHEMA_VERSION
} from "@testcenter-rewrite-app/postgres-store";
import {
  createSqliteFirstSliceStorage,
  SQLITE_FIRST_SLICE_SCHEMA_VERSION
} from "@testcenter-rewrite-app/sqlite-store";
import { fileURLToPath, URL } from "node:url";

type RuntimeStoreKind = "memory" | "file" | "sqlite" | "postgres";
export const resolveStoreKind = (): RuntimeStoreKind => {
  const store = process.env.FIRST_SLICE_STORE ?? "memory";
  if (store === "memory" || store === "file" || store === "sqlite" || store === "postgres") {
    return store;
  }
  throw new Error(
    `Unsupported FIRST_SLICE_STORE '${store}'. Supported values are memory, file, sqlite, postgres.`
  );
};

const localDemoBootstrap = {
  adminUsername: "demo-admin",
  adminPassword: "demo-admin-password",
  tenantKey: "demo-tenant",
  workspaceKey: "demo-workspace",
  participantLoginKey: "student-demo",
  sourceFileName: localDemoSourcePackage.fileName,
  sourceMediaType: localDemoSourcePackage.mediaType,
  sourceDocument: localDemoSourcePackage.sourceDocument
} as const;

export const bootstrapLocalDemoState = async (input: {
  repository: FirstSliceRepository;
  services: FirstSliceServices;
}): Promise<void> => {
  const { repository, services } = input;
  const existingAdminUsers = await repository.listAdminUsers();
  if (existingAdminUsers.length === 0) {
    await services.adminAuth.bootstrapAdminUser({
      username: localDemoBootstrap.adminUsername,
      displayName: "Demo Platform Admin",
      password: localDemoBootstrap.adminPassword
    });
  }

  let tenant = await repository.getTenantByKey(localDemoBootstrap.tenantKey);
  if (!tenant) {
    tenant = await services.platform.createTenant({
      tenantKey: localDemoBootstrap.tenantKey,
      displayName: "Demo Tenant"
    });
  }

  let workspace = await repository.getWorkspaceByScope(
    localDemoBootstrap.tenantKey,
    localDemoBootstrap.workspaceKey
  );
  if (!workspace) {
    workspace = await services.platform.createWorkspace({
      tenantKey: localDemoBootstrap.tenantKey,
      workspaceKey: localDemoBootstrap.workspaceKey,
      displayName: "Demo Workspace"
    });
  }

  const existingParticipantRosterEntries =
    await repository.listParticipantRosterEntriesByWorkspace(
      tenant.tenantId,
      workspace.workspaceId
    );
  if (
    !existingParticipantRosterEntries.some(
      entry =>
        entry.loginKey.toLocaleLowerCase("en-US") ===
        localDemoBootstrap.participantLoginKey.toLocaleLowerCase("en-US")
    )
  ) {
    await services.workspaceAdminRead.importParticipantRoster({
      tenantKey: localDemoBootstrap.tenantKey,
      workspaceKey: localDemoBootstrap.workspaceKey,
      rosterText: [
        "loginKey,groupKey,groupLabel,bookletKey,displayName",
        `${localDemoBootstrap.participantLoginKey},group:student-demo,Demo Group,booklet:demo,Demo Student`
      ].join("\n")
    });
  }

  const existingReleases = await repository.listContentReleasesByWorkspace(
    tenant.tenantId,
    workspace.workspaceId
  );
  if (existingReleases.some(contentRelease => contentRelease.status === "active")) {
    return;
  }

  const sourcePackage = await services.contentIntake.createSourcePackage({
    tenantKey: localDemoBootstrap.tenantKey,
    workspaceKey: localDemoBootstrap.workspaceKey,
    fileName: localDemoBootstrap.sourceFileName,
    mediaType: localDemoBootstrap.sourceMediaType,
    sourceDocument: localDemoBootstrap.sourceDocument
  });
  const result = await services.createImportJobWithRelease({
    tenantKey: localDemoBootstrap.tenantKey,
    workspaceKey: localDemoBootstrap.workspaceKey,
    sourcePackageId: sourcePackage.sourcePackageId
  });

  if (result.stagedContentRelease) {
    await services.contentIntake.activateContentRelease({
      tenantKey: localDemoBootstrap.tenantKey,
      workspaceKey: localDemoBootstrap.workspaceKey,
      contentReleaseId: result.stagedContentRelease.contentReleaseId,
      activatedByActorId: "local-demo-bootstrap"
    });
  }
};

export const createRepositoryFromEnvironment = async (
  operationalEvents: { recentOperationalEvents: RuntimeOperationalEvent[] }
) => {
  const store = resolveStoreKind();

  if (store === "file") {
    const filePath =
      process.env.FIRST_SLICE_FILE ??
      fileURLToPath(new URL("../../../../.data/first-slice.json", import.meta.url));
    const storage = await createFileFirstSliceStorage(filePath);
    return {
      kind: "file" as const,
      repository: storage.repository,
      location: filePath,
      schemaVersion: null,
      readinessCheck: storage.readinessCheck,
      shutdown: storage.shutdown
    };
  }

  if (store === "sqlite") {
    const filePath =
      process.env.FIRST_SLICE_SQLITE_FILE ??
      fileURLToPath(
        new URL("../../../../.data/first-slice.sqlite", import.meta.url)
      );
    const storage = createSqliteFirstSliceStorage(filePath);
    return {
      kind: "sqlite" as const,
      repository: storage.repository,
      location: filePath,
      schemaVersion: SQLITE_FIRST_SLICE_SCHEMA_VERSION,
      readinessCheck: storage.readinessCheck,
      shutdown: storage.shutdown
    };
  }

  if (store === "postgres") {
    const connectionString = process.env.FIRST_SLICE_POSTGRES_URL;
    if (!connectionString) {
      throw new Error(
        "FIRST_SLICE_POSTGRES_URL is required when FIRST_SLICE_STORE=postgres."
      );
    }
    const storage = await createPostgresFirstSliceStorage(connectionString, (error, clientState) => {
      recordRuntimeOperationalEvent(operationalEvents, "error", "postgres_pool_connection_error", {
        storageKind: "postgres",
        clientState,
        code: runtimeErrorDetails(error, true).code ?? null
      });
    });
    return {
      kind: "postgres" as const,
      repository: storage.repository,
      location: connectionString,
      schemaVersion: POSTGRES_FIRST_SLICE_SCHEMA_VERSION,
      readinessCheck: storage.readinessCheck,
      shutdown: storage.shutdown
    };
  }

  return {
    kind: "memory" as const,
    repository: createInMemoryFirstSliceRepository(),
    location: null,
    schemaVersion: null,
    readinessCheck: async () => undefined,
    shutdown: async () => undefined
  };
};
export const redactStorageLocation = (input: string | null): string | null => {
  if (!input) {
    return input;
  }

  if (!/^postgres(?:ql)?:\/\//.test(input)) {
    return input;
  }

  try {
    const url = new URL(input);
    if (url.username) {
      url.username = "REDACTED";
    }
    if (url.password) {
      url.password = "REDACTED";
    }
    return url.toString();
  } catch {
    return input.replace(/\/\/([^:@/]+)(?::[^@/]+)?@/, "//REDACTED:REDACTED@");
  }
};
