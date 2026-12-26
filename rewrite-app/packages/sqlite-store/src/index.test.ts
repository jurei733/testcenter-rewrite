import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { once } from "node:events";
import { Worker } from "node:worker_threads";
import test from "node:test";

import { createWorkspaceSourcePackageReferenceRevision } from "@testcenter-rewrite-app/application";
import type {
  AdminLoginAttempt,
  AdminRoleAssignment,
  AdminUser,
  ApplicationAsset,
  OperationalLoginMigrationCandidate,
  ParticipantRosterEntry,
  SourcePackage,
  TestRun,
  WorkspaceActivityEvent,
  Workspace
} from "@testcenter-rewrite-app/domain";

import { createSqliteFirstSliceRepository, SQLITE_BUSY_TIMEOUT_MS } from "./index.js";
import { createHistoricalSqliteDatabase } from "./historical-migration.fixture.js";

const startExternalSqliteLock = (databasePath: string, lock: "reader" | "writer", durationMs: number) => {
  const worker = new Worker(`
    const { DatabaseSync } = require('node:sqlite');
    const { parentPort, workerData } = require('node:worker_threads');
    const database = new DatabaseSync(workerData.path);
    database.exec(workerData.lock === 'writer' ? 'BEGIN IMMEDIATE' : 'BEGIN');
    database.prepare('SELECT COUNT(*) FROM tenants').get();
    parentPort.postMessage('locked');
    setTimeout(() => { database.exec('ROLLBACK'); database.close(); }, workerData.durationMs);
  `, { eval: true, workerData: { path: databasePath, lock, durationMs } });
  return { ready: once(worker, "message"), finished: once(worker, "exit") };
};

for (const lock of ["reader", "writer"] as const) {
  test(`SQLite waits for a short external ${lock} lock instead of rejecting a durable write`, async () => {
    const directory = await mkdtemp(join(tmpdir(), "sqlite-contention-"));
    const databasePath = join(directory, "store.sqlite");
    const repository = createSqliteFirstSliceRepository(databasePath);
    const tenant = { tenantId: "contention-tenant", tenantKey: "contention-tenant", displayName: "Before lock",
      status: "active" as const, createdAt: "2026-10-04T00:00:00.000Z" };
    await repository.saveTenant(tenant);
    const worker = startExternalSqliteLock(databasePath, lock, 250);
    try {
      assert.deepEqual(await worker.ready, ["locked"]);
      const startedAt = performance.now();
      await assert.doesNotReject(repository.saveTenant({ ...tenant, displayName: "After lock" }));
      const elapsed = performance.now() - startedAt;
      assert.ok(elapsed >= 100 && elapsed < 5_000, `Expected bounded contention wait, received ${elapsed}ms.`);
      assert.equal((await repository.getTenantByKey(tenant.tenantKey))?.displayName, "After lock");
    } finally {
      await worker.finished;
      await rm(directory, { recursive: true, force: true });
    }
  });

  test(`SQLite bounds a persistent external ${lock} lock and preserves data for a later retry`, { timeout: 15_000 }, async () => {
    assert.equal(SQLITE_BUSY_TIMEOUT_MS, 5_000);
    const directory = await mkdtemp(join(tmpdir(), "sqlite-bounded-contention-"));
    const databasePath = join(directory, "store.sqlite");
    const repository = createSqliteFirstSliceRepository(databasePath);
    const tenant = { tenantId: "bounded-contention", tenantKey: "bounded-contention", displayName: "Before lock",
      status: "active" as const, createdAt: "2026-10-04T00:00:00.000Z" };
    await repository.saveTenant(tenant);
    const worker = startExternalSqliteLock(databasePath, lock, SQLITE_BUSY_TIMEOUT_MS + 1_000);
    try {
      assert.deepEqual(await worker.ready, ["locked"]);
      const startedAt = performance.now();
      await assert.rejects(repository.saveTenant({ ...tenant, displayName: "Rejected write" }), /database is locked/);
      const elapsed = performance.now() - startedAt;
      assert.ok(elapsed >= SQLITE_BUSY_TIMEOUT_MS - 250 && elapsed < SQLITE_BUSY_TIMEOUT_MS + 1_000,
        `Expected bounded failed write, received ${elapsed}ms.`);
      assert.deepEqual(await repository.getTenantByKey(tenant.tenantKey), tenant, "A failed write cannot leave partial data.");
      await worker.finished;
      const retried = { ...tenant, displayName: "After successful retry" };
      await repository.saveTenant(retried);
      assert.deepEqual(await repository.getTenantByKey(tenant.tenantKey), retried);
    } finally {
      await worker.finished;
      await rm(directory, { recursive: true, force: true });
    }
  });
}

test("SQLite reads live Testtakers bytes and lineage without unrelated or retired file contents", async () => {
  const directory = await mkdtemp(join(tmpdir(), "sqlite-roster-"));
  const scope = { tenantId: "tenant", workspaceId: "workspace" };
  const now = "2026-09-07T00:00:00.000Z";
  const source = (id: string, fileName: string, text: string): SourcePackage => ({
    ...scope, sourcePackageId: id, fileName, sourceDocument: text, status: "accepted",
    uploadedAt: now, mediaType: "application/xml", contentStructure: null
  });
  const event = (id: string, sourceId: string, eventType: WorkspaceActivityEvent["eventType"],
    details: WorkspaceActivityEvent["details"]): WorkspaceActivityEvent => ({
    ...scope, activityEventId: id, eventType, actorId: null, subjectType: "source_package",
    subjectId: sourceId, summary: id, occurredAt: now, details
  });
  try {
    const repository = createSqliteFirstSliceRepository(join(directory, "roster.sqlite"));
    const name = "Testtakers/roster.xml";
    const created = (id: string, fileName: string) => repository.saveWorkspaceActivityEvent(
      event("create-" + id, id, "source_package_created", {fileName, intakeMode: "workspace_file"}));
    const read = () => repository.readWorkspaceFileSnapshot!(scope.tenantId, scope.workspaceId, "testtakers");
    const contents = async () => Object.fromEntries((await read()).sourcePackages
      .map(row => [row.sourcePackageId, row.sourceDocument]));
    await repository.saveSourcePackage(source("asset", "Resource/player.html", "large-player".repeat(8192)));
    await created("asset", "Resource/player.html");
    await repository.saveSourcePackage(source("roster", name, "original"));
    await created("roster", name);
    await repository.saveSourcePackage({...source("elsewhere", name, "private"), workspaceId: "other"});
    assert.deepEqual(await contents(), {asset: null, roster: "original"});
    await repository.saveSourcePackage(source("roster", name, "edited"));
    assert.deepEqual(await contents(), {asset: null, roster: "edited"});
    await repository.saveSourcePackage(source("successor", name, "replacement"));
    await repository.saveWorkspaceActivityEvent(event("replace", "roster", "source_package_replaced",
      {replacementMode: "workspace_file", replacementSourcePackageId: "successor"}));
    assert.deepEqual(await contents(), {asset: null, roster: null, successor: "replacement"});
    await repository.saveWorkspaceActivityEvent(event("remove", "successor", "workspace_file_removed", {}));
    assert.deepEqual(await contents(), {asset: null, roster: null, successor: null});
    assert.equal((await read()).activityEvents.length, 4);
    assert.equal((await repository.getSourcePackageById("asset"))?.sourceDocument?.length, 12 * 8192);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("SQLite booklet labels follow mixed-case XML replacements without retaining historical bytes", async () => {
  const directory = await mkdtemp(join(tmpdir(), "sqlite-booklet-labels-"));
  const scope = { tenantId: "tenant", workspaceId: "workspace" };
  const now = "2026-09-07T00:00:00.000Z";
  try {
    const repository = createSqliteFirstSliceRepository(join(directory, "labels.sqlite"));
    const put = (id: string, text: string, status: SourcePackage["status"] = "accepted") =>
      repository.saveSourcePackage({...scope, sourcePackageId:id, uploadedAt:now, status,
        fileName:"standalone.XmL", mediaType:"application/xml", contentStructure:null, sourceDocument:text});
    const event = (id: string, subjectId: string, eventType: WorkspaceActivityEvent["eventType"],
      details: WorkspaceActivityEvent["details"] = {}) => repository.saveWorkspaceActivityEvent({
      ...scope, activityEventId:id, eventType, actorId:null, subjectType:"source_package",
      subjectId, summary:id, occurredAt:now, details
    });
    const read = async () => {
      const { sourcePackages } = await repository.readWorkspaceFileSnapshot!(scope.tenantId, scope.workspaceId, "booklet-labels");
      return Object.fromEntries(sourcePackages.map(s => [s.sourcePackageId, s.sourceDocument]));
    };
    await put("before", "original");
    await put("after", "attempt", "rejected");
    await event("change", "before", "source_package_replaced",
      {replacementMode:"workspace_file", replacementSourcePackageId:"after"});
    assert.deepEqual(await read(), {before:"original", after:null});
    await put("after", "changed");
    assert.deepEqual(await read(), {before:null, after:"changed"});
    await put("after", "updated");
    assert.deepEqual(await read(), {before:null, after:"updated"});
    await event("removed", "after", "workspace_file_removed");
    assert.deepEqual(await read(), {before:null, after:null});
  } finally {
    await rm(directory, { recursive:true, force:true });
  }
});

test("SQLite loads current runtime bytes from one snapshot and keeps retired and generated files as lineage only", async () => {
  const directory = await mkdtemp(join(tmpdir(), "sqlite-runtime-files-"));
  const scope = { tenantId: "tenant", workspaceId: "workspace" };
  const now = "2026-09-07T00:00:00.000Z";
  try {
    const repository = createSqliteFirstSliceRepository(join(directory, "runtime.sqlite"));
    const put = (id: string, text: string, status: SourcePackage["status"] = "accepted", workspaceId = scope.workspaceId) =>
      repository.saveSourcePackage({...scope, workspaceId, sourcePackageId:id, uploadedAt:now, status,
        fileName:"Resource/" + id + ".html", mediaType:"text/html", contentStructure:null, sourceDocument:text});
    const event = (id: string, subjectId: string, eventType: WorkspaceActivityEvent["eventType"],
      details: WorkspaceActivityEvent["details"] = {}) => repository.saveWorkspaceActivityEvent({
      ...scope, activityEventId:id, eventType, actorId:null, subjectType:"source_package",
      subjectId, summary:id, occurredAt:now, details
    });
    const read = async () => {
      const { sourcePackages } = await repository.readWorkspaceFileSnapshot!(scope.tenantId, scope.workspaceId, "runtime");
      return Object.fromEntries(sourcePackages.map(s => [s.sourcePackageId, s.sourceDocument]));
    };
    await put("foreign", "unrelated", "accepted", "other");
    await put("archive", "large".repeat(8192));
    await event("generated", "archive", "source_package_assembled");
    await put("before", "original");
    await put("after", "attempt", "rejected");
    await event("change", "before", "source_package_replaced",
      {replacementMode:"workspace_file", replacementSourcePackageId:"after"});
    assert.deepEqual(await read(), {archive:null, before:"original", after:"attempt"});
    await put("after", "changed");
    assert.deepEqual(await read(), {archive:null, before:null, after:"changed"});
    await put("after", "updated");
    assert.deepEqual(await read(), {archive:null, before:null, after:"updated"});
    await event("removed", "after", "workspace_file_removed");
    assert.deepEqual(await read(), {archive:null, before:null, after:null});
    assert.equal((await repository.getSourcePackageById("archive"))?.sourceDocument?.length, 5*8192);
  } finally {
    await rm(directory, { recursive:true, force:true });
  }
});

test("SQLite atomically reserves only one workspace dependency snapshot per revision", async () => {
  const tempDirectory = await mkdtemp(join(tmpdir(), "sqlite-snapshot-race-"));
  const databasePath = join(tempDirectory, "snapshot-race.sqlite");
  const rootSourcePackage: SourcePackage = {
    sourcePackageId: "sqlite-snapshot-root",
    tenantId: "sqlite-snapshot-tenant",
    workspaceId: "sqlite-snapshot-workspace",
    fileName: "Booklet.xml",
    mediaType: "application/xml",
    contentStructure: null,
    sourceDocument: "<Booklet />",
    status: "accepted",
    uploadedAt: "2026-09-07T00:00:00.000Z"
  };
  const revision = createWorkspaceSourcePackageReferenceRevision({
    sourcePackages: [rootSourcePackage],
    activityEvents: []
  });
  const dependencySnapshot = (suffix: string): SourcePackage => ({
    ...rootSourcePackage,
    sourcePackageId: `sqlite-dependency-snapshot-${suffix}`,
    fileName: `Booklet-${suffix}.workspace-dependencies.zip`,
    mediaType: "application/zip",
    status: "uploaded"
  });
  const assemblyActivityEvent = (
    snapshot: SourcePackage
  ): WorkspaceActivityEvent => ({
    activityEventId: `sqlite-snapshot-event-${snapshot.sourcePackageId}`,
    tenantId: snapshot.tenantId,
    workspaceId: snapshot.workspaceId,
    eventType: "source_package_assembled",
    actorId: null,
    subjectType: "source_package",
    subjectId: snapshot.sourcePackageId,
    occurredAt: "2026-09-07T00:01:00.000Z",
    summary: "Workspace dependency snapshot reserved.",
    details: { assemblyMode: "workspace_dependencies" }
  });

  try {
    const repository = createSqliteFirstSliceRepository(databasePath);
    await repository.saveSourcePackage(rootSourcePackage);
    const snapshots = [dependencySnapshot("first"), dependencySnapshot("second")];
    const results = await Promise.all(
      snapshots.map(snapshot =>
        repository.reserveSourcePackageAssembly({
          assembledSourcePackage: snapshot,
          assemblyActivityEvent: assemblyActivityEvent(snapshot),
          expectedWorkspaceSourcePackageReferenceRevision: revision
        })
      )
    );

    assert.deepEqual([...results].sort(), [false, true]);
    const persisted = await repository.listSourcePackagesByWorkspace(
      rootSourcePackage.tenantId,
      rootSourcePackage.workspaceId
    );
    assert.equal(persisted.length, 2);
    const events = await repository.listWorkspaceActivityEventsByWorkspace(
      rootSourcePackage.tenantId,
      rootSourcePackage.workspaceId
    );
    assert.equal(events.length, 1);
    assert.equal(
      events[0]?.subjectId,
      persisted.find(
        candidate =>
          candidate.sourcePackageId !== rootSourcePackage.sourcePackageId
      )?.sourcePackageId
    );
  } finally {
    await rm(tempDirectory, { recursive: true, force: true });
  }
});

test("SQLite atomically keeps concurrent source-package replacements linear", async () => {
  const tempDirectory = await mkdtemp(join(tmpdir(), "sqlite-replacement-race-"));
  const databasePath = join(tempDirectory, "replacement-race.sqlite");
  const sourcePackage: SourcePackage = {
    sourcePackageId: "sqlite-source-package-replacement-race",
    tenantId: "sqlite-tenant-replacement-race",
    workspaceId: "sqlite-workspace-replacement-race",
    fileName: "Booklet.xml",
    mediaType: "application/xml",
    contentStructure: null,
    sourceDocument: "<Booklet />",
    status: "accepted",
    uploadedAt: "2026-09-03T00:00:00.000Z"
  };
  const revision = createWorkspaceSourcePackageReferenceRevision({
    sourcePackages: [sourcePackage],
    activityEvents: []
  });
  const replacement = (suffix: string): SourcePackage => ({
    ...sourcePackage,
    sourcePackageId: `sqlite-source-package-replacement-${suffix}`,
    fileName: `Booklet-${suffix}.xml`,
    status: "uploaded"
  });
  const activityEvent = (
    replacementSourcePackage: SourcePackage
  ): WorkspaceActivityEvent => ({
    activityEventId: `sqlite-replacement-event-${replacementSourcePackage.sourcePackageId}`,
    tenantId: sourcePackage.tenantId,
    workspaceId: sourcePackage.workspaceId,
    eventType: "source_package_replaced",
    actorId: null,
    subjectType: "source_package",
    subjectId: sourcePackage.sourcePackageId,
    occurredAt: "2026-09-03T00:01:00.000Z",
    summary: "Replacement reserved.",
    details: {
      replacedSourcePackageId: sourcePackage.sourcePackageId,
      replacementSourcePackageId: replacementSourcePackage.sourcePackageId
    }
  });

  try {
    const repository = createSqliteFirstSliceRepository(databasePath);
    await repository.saveSourcePackage(sourcePackage);
    const replacements = [replacement("first"), replacement("second")];
    const results = await Promise.all(
      replacements.map(replacementSourcePackage =>
        repository.reserveSourcePackageReplacement({
          replacedSourcePackageId: sourcePackage.sourcePackageId,
          replacementSourcePackage,
          replacementActivityEvent: activityEvent(replacementSourcePackage),
          expectedWorkspaceSourcePackageReferenceRevision: revision
        })
      )
    );

    assert.deepEqual([...results].sort(), [false, true]);
    const persisted = await repository.listSourcePackagesByWorkspace(
      sourcePackage.tenantId,
      sourcePackage.workspaceId
    );
    assert.equal(persisted.length, 2);
    const events = await repository.listWorkspaceActivityEventsByWorkspace(
      sourcePackage.tenantId,
      sourcePackage.workspaceId
    );
    assert.equal(events.length, 1);
    assert.equal(
      events[0]?.details.replacementSourcePackageId,
      persisted.find(candidate => candidate.sourcePackageId !== sourcePackage.sourcePackageId)
        ?.sourcePackageId
    );
  } finally {
    await rm(tempDirectory, { recursive: true, force: true });
  }
});

test("SQLite rejects source-package deletion after a concurrent workspace mutation", async () => {
  const tempDirectory = await mkdtemp(join(tmpdir(), "sqlite-delete-race-"));
  const databasePath = join(tempDirectory, "delete-race.sqlite");
  const sourcePackage: SourcePackage = {
    sourcePackageId: "sqlite-source-package-delete-race",
    tenantId: "sqlite-tenant-delete-race",
    workspaceId: "sqlite-workspace-delete-race",
    fileName: "Unit.xml",
    mediaType: "application/xml",
    contentStructure: null,
    sourceDocument: "<Unit><Metadata><Id>UNIT.RACE</Id></Metadata></Unit>",
    status: "accepted",
    uploadedAt: "2026-08-30T00:00:00.000Z"
  };
  const concurrentRoot: SourcePackage = {
    ...sourcePackage,
    sourcePackageId: "sqlite-source-package-concurrent-root",
    fileName: "Booklet.xml",
    sourceDocument: "<Booklet><Units /></Booklet>"
  };
  const staleRevision = createWorkspaceSourcePackageReferenceRevision({
    sourcePackages: [sourcePackage, concurrentRoot],
    activityEvents: []
  });

  try {
    const repository = createSqliteFirstSliceRepository(databasePath);
    await repository.saveSourcePackage(sourcePackage);
    await repository.saveSourcePackage(concurrentRoot);
    await repository.saveSourcePackage({
      ...concurrentRoot,
      sourceDocument:
        '<Booklet><Units><Unit id="UNIT.RACE" /></Units></Booklet>'
    });

    assert.equal(
      await repository.deleteSourcePackageAggregate({
        tenantId: sourcePackage.tenantId,
        workspaceId: sourcePackage.workspaceId,
        sourcePackageId: sourcePackage.sourcePackageId,
        expectedImportJobIds: [],
        expectedContentReleaseIds: [],
        expectedWorkspaceSourcePackageReferenceRevision: staleRevision
      }),
      false
    );
    assert.deepEqual(
      await repository.getSourcePackageById(sourcePackage.sourcePackageId),
      sourcePackage
    );
  } finally {
    await rm(tempDirectory, { recursive: true, force: true });
  }
});

test("SQLite preserves global application assets across repository restarts", async () => {
  const tempDirectory = await mkdtemp(join(tmpdir(), "sqlite-app-assets-"));
  const databasePath = join(tempDirectory, "application-assets.sqlite");
  const applicationAsset: ApplicationAsset = {
    applicationAssetId: "asset:school-logo",
    originalName: "school.png",
    mediaType: "image/png",
    dataBase64: "iVBORw0KGgo=",
    byteLength: 8,
    createdAt: "2026-08-12T00:00:00.000Z",
    updatedAt: "2026-08-12T00:00:00.000Z"
  };
  try {
    await createSqliteFirstSliceRepository(databasePath).saveApplicationAsset(
      applicationAsset
    );
    const restarted = createSqliteFirstSliceRepository(databasePath);
    assert.deepEqual(await restarted.listApplicationAssets(), [applicationAsset]);
    assert.deepEqual(
      await restarted.getApplicationAssetByOriginalName("school.png"),
      applicationAsset
    );
    assert.equal(
      await restarted.deleteApplicationAsset(applicationAsset.applicationAssetId),
      true
    );
    assert.equal(
      await restarted.getApplicationAssetById(applicationAsset.applicationAssetId),
      null
    );
  } finally {
    await rm(tempDirectory, { recursive: true, force: true });
  }
});

test("SQLite persists a renamed workspace without changing its stable identity", async () => {
  const tempDirectory = await mkdtemp(join(tmpdir(), "sqlite-workspace-"));
  const databasePath = join(tempDirectory, "workspace.sqlite");
  const workspace: Workspace = {
    workspaceId: "workspace-stable-id",
    tenantId: "tenant-stable-id",
    workspaceKey: "stable-key",
    displayName: "Original Workspace",
    status: "active",
    createdAt: "2026-08-09T00:00:00.000Z"
  };

  try {
    const repository = createSqliteFirstSliceRepository(databasePath);
    await repository.saveWorkspace({
      tenantKey: "stable-tenant",
      workspaceKey: workspace.workspaceKey,
      workspace
    });
    await repository.saveWorkspace({
      tenantKey: "stable-tenant",
      workspaceKey: workspace.workspaceKey,
      workspace: { ...workspace, displayName: "Renamed Workspace" }
    });

    assert.deepEqual(
      await createSqliteFirstSliceRepository(databasePath).getWorkspaceByScope(
        "stable-tenant",
        workspace.workspaceKey
      ),
      { ...workspace, displayName: "Renamed Workspace" }
    );
  } finally {
    await rm(tempDirectory, { recursive: true, force: true });
  }
});

test("SQLite preserves whole-test locks and monitor pauses through every run lookup", async () => {
  const repository = createSqliteFirstSliceRepository(":memory:");
  const testRun: TestRun = {
    testRunId: "run-locked",
    participantSessionId: "session-locked",
    tenantId: "tenant-locked",
    workspaceId: "workspace-locked",
    contentReleaseId: "release-locked",
    bookletKey: "booklet-locked",
    executionMode: "run-hot-return",
    bookletAssignmentKey: "booklet-locked",
    status: "paused",
    pauseSource: "monitor",
    locked: true,
    currentUnitKey: "unit-locked",
    unitResponses: {},
    sharedParameters: [
      { key: "avatar", value: "green" },
      { key: "language", value: "de" }
    ],
    presetBookletStates: {},
    bookletStates: {},
    bookletStateOverrides: {},
    unlockedTestletKeys: [],
    monitorNavigationUnlocked: false,
    testletTimers: {},
    lockedTestletKeys: [],
    lockedUnitKeys: [],
    createdAt: "2026-08-03T00:00:00.000Z",
    updatedAt: "2026-08-03T00:00:00.000Z",
    completedAt: null
  };

  await repository.saveParticipantSession({tenantId:testRun.tenantId,workspaceId:testRun.workspaceId,participantSessionId:testRun.participantSessionId,contentReleaseId:testRun.contentReleaseId,loginKey:'owned-lock',groupKey:'owned-lock',status:'launched',createdAt:testRun.createdAt});
  await repository.saveTestRun(testRun);

  assert.equal((await repository.getTestRunById(testRun.testRunId))?.locked, true);
  assert.deepEqual(
    (await repository.getTestRunById(testRun.testRunId))?.sharedParameters,
    testRun.sharedParameters
  );
  assert.equal(
    (await repository.getTestRunById(testRun.testRunId))?.pauseSource,
    "monitor"
  );
  assert.equal(
    (await repository.listTestRunsByParticipantSessionId(testRun.participantSessionId))[0]
      ?.locked,
    true
  );
  assert.equal(
    (await repository.listTestRunsByParticipantSessionId(testRun.participantSessionId))[0]
      ?.pauseSource,
    "monitor"
  );
  assert.equal(
    (await repository.getOpenTestRunByParticipantSessionId(testRun.participantSessionId))
      ?.locked,
    true
  );
  assert.equal(
    (await repository.getOpenTestRunByParticipantSessionId(testRun.participantSessionId))
      ?.pauseSource,
    "monitor"
  );
  assert.equal(
    (await repository.listTestRunsByWorkspace(testRun.tenantId, testRun.workspaceId))[0]
      ?.locked,
    true
  );
  assert.equal(
    (await repository.listTestRunsByWorkspace(testRun.tenantId, testRun.workspaceId))[0]
      ?.pauseSource,
    "monitor"
  );
});

test("SQLite persists participant view settings and asset assignments across repository restarts", async () => {
  const tempDirectory = await mkdtemp(join(tmpdir(), "sqlite-participant-view-"));
  const databasePath = join(tempDirectory, "participant-view.sqlite");
  const rosterEntry: ParticipantRosterEntry = {
    participantRosterEntryId: "roster-view-settings",
    tenantId: "tenant-view-settings",
    workspaceId: "workspace-view-settings",
    loginKey: "participant-view-settings",
    executionMode: "run-hot-return",
    groupKey: "group:view-settings",
    groupLabel: "View Settings Group",
    bookletKey: "booklet:view-settings",
    displayName: "View Settings Participant",
    passwordRequired: false,
    validFrom: null,
    validTo: null,
    validForMinutes: null,
    customTexts: {},
    viewSettings: {
      theme: "Sekundar",
      codeInput: { type: "keypad-symbols-alt", length: 3 }
    },
    assetAssignments: {
      logo: "school.png",
      starterCompanion: "start.webp"
    },
    importedAt: "2026-08-12T00:00:00.000Z"
  };

  try {
    const repository = createSqliteFirstSliceRepository(databasePath);
    for (const originalName of Object.values(rosterEntry.assetAssignments ?? {})) {
      await repository.saveApplicationAsset({
        applicationAssetId: `asset:${originalName}`, originalName,
        mediaType: originalName.endsWith(".webp") ? "image/webp" : "image/png",
        dataBase64: "aW1hZ2U=", byteLength: 5,
        createdAt: rosterEntry.importedAt, updatedAt: rosterEntry.importedAt
      });
    }
    await repository.saveParticipantRosterEntry(rosterEntry, null);
    assert.deepEqual(
      await createSqliteFirstSliceRepository(
        databasePath
      ).listParticipantRosterEntriesByWorkspace(
        rosterEntry.tenantId,
        rosterEntry.workspaceId
      ),
      [rosterEntry]
    );
  } finally {
    await rm(tempDirectory, { recursive: true, force: true });
  }
});

test("SQLite persists and replaces operational login migration candidates", async () => {
  const tempDirectory = await mkdtemp(join(tmpdir(), "sqlite-operational-"));
  const databasePath = join(tempDirectory, "operational.sqlite");
  const candidate: OperationalLoginMigrationCandidate = {
    loginKey: "study-monitor-migration",
    loginMode: "monitor-study",
    groupKey: "group:operations",
    groupLabel: "Operations Group",
    passwordRequired: true,
    profileIds: [],
    monitorProfiles: [],
    monitorBookletVisibility: "collapsed",
    customTexts: { gm_headline: "Imported monitor" },
    unresolvedProfileIds: [],
    validForMinutes: 45
  };

  try {
    await createSqliteFirstSliceRepository(
      databasePath
    ).replaceOperationalLoginMigrationCandidatesByWorkspace(
      "tenant-operational",
      "workspace-operational",
      [candidate]
    );
    const restarted = createSqliteFirstSliceRepository(databasePath);
    assert.deepEqual(
      await restarted.listOperationalLoginMigrationCandidatesByWorkspace(
        "tenant-operational",
        "workspace-operational"
      ),
      [candidate]
    );
    await restarted.replaceOperationalLoginMigrationCandidatesByWorkspace(
      "tenant-operational",
      "workspace-operational",
      []
    );
    assert.deepEqual(
      await createSqliteFirstSliceRepository(
        databasePath
      ).listOperationalLoginMigrationCandidatesByWorkspace(
        "tenant-operational",
        "workspace-operational"
      ),
      []
    );
  } finally {
    await rm(tempDirectory, { recursive: true, force: true });
  }
});

test("SQLite persists and atomically advances admin login failures", async () => {
  const tempDirectory = await mkdtemp(join(tmpdir(), "sqlite-admin-login-"));
  const databasePath = join(tempDirectory, "admin-login.sqlite");

  try {
    const firstAttempt = await createSqliteFirstSliceRepository(
      databasePath
    ).recordAdminLoginFailure({
      username: "sink.admin",
      attemptedAt: "2026-01-01T00:00:00.000Z",
      expiresAt: "2026-01-01T00:30:00.000Z"
    });
    assert.equal(firstAttempt.failedAttempts, 1);

    const restarted = createSqliteFirstSliceRepository(databasePath);
    const secondAttempt = await restarted.recordAdminLoginFailure({
      username: "sink.admin",
      attemptedAt: "2026-01-01T00:01:00.000Z",
      expiresAt: "2026-01-01T00:31:00.000Z"
    });
    assert.equal(secondAttempt.failedAttempts, 2);
    assert.deepEqual(
      await createSqliteFirstSliceRepository(databasePath).getAdminLoginAttempt(
        "sink.admin"
      ),
      secondAttempt satisfies AdminLoginAttempt
    );

    const resetAttempt = await restarted.recordAdminLoginFailure({
      username: "sink.admin",
      attemptedAt: "2026-01-01T01:00:00.000Z",
      expiresAt: "2026-01-01T01:30:00.000Z"
    });
    assert.equal(resetAttempt.failedAttempts, 1);
  } finally {
    await rm(tempDirectory, { recursive: true, force: true });
  }
});

test("SQLite persists and atomically consumes proof-of-work challenges", async () => {
  const tempDirectory = await mkdtemp(join(tmpdir(), "sqlite-proof-"));
  const databasePath = join(tempDirectory, "proof.sqlite");
  try {
    const first = createSqliteFirstSliceRepository(databasePath);
    const second = createSqliteFirstSliceRepository(databasePath);
    const input = {
      challengeId: "challenge:sqlite-store",
      consumedAt: "2026-08-23T12:00:00.000Z",
      expiresAt: "2099-08-23T12:02:00.000Z"
    };
    assert.equal(await first.consumeProofOfWorkChallenge(input), true);
    assert.equal(await second.consumeProofOfWorkChallenge(input), false);

    const restarted = createSqliteFirstSliceRepository(databasePath);
    assert.equal(await restarted.consumeProofOfWorkChallenge(input), false);
  } finally {
    await rm(tempDirectory, { recursive: true, force: true });
  }
});

test("SQLite preserves workspace-admin access modes", async () => {
  const repository = createSqliteFirstSliceRepository(":memory:");
  const roleAssignment: AdminRoleAssignment = {
    roleAssignmentId: "role-read-only",
    adminUserId: "admin-read-only",
    role: "workspace_admin",
    accessMode: "read_only",
    tenantId: "tenant-read-only",
    workspaceId: "workspace-read-only",
    groupKey: null,
    monitorProfiles: [],
    monitorBookletVisibility: "visible",
    createdAt: "2026-08-03T00:00:00.000Z"
  };

  await repository.saveAdminRoleAssignment(roleAssignment);

  assert.equal(
    (await repository.listAdminRoleAssignmentsByUserId("admin-read-only"))[0]
      ?.accessMode,
    "read_only"
  );
  assert.equal(
    (await repository.listAdminRoleAssignmentsByUserId("admin-read-only"))[0]
      ?.monitorBookletVisibility,
    "visible"
  );
});

test("SQLite preserves global application settings", async () => {
  const repository = createSqliteFirstSliceRepository(":memory:");
  await repository.saveApplicationSettings({
    appTitle: "Assessment Portal",
    mainLogo: "data:image/png;base64,iVBORw0KGgo=",
    themeName: "Erwachsene",
    introHtml: "<p>Welcome to the assessment.</p>",
    legalNoticeHtml: "<p>Provider: Assessment Institute</p>",
    privacyNotice: "<p>Privacy contact</p>",
    accessibilityNotice: "<p>Accessibility statement</p>",
    customTexts: { login_subtitle: "Global start" },
    assetAssignments: {},
    globalWarningText: "Maintenance tonight",
    globalWarningExpiresAt: "2050-12-12T18:00:00.000Z",
    updatedAt: "2026-08-08T20:00:00.000Z",
    updatedByAdminUserId: "platform-admin"
  });

  assert.deepEqual(await repository.getApplicationSettings(), {
    appTitle: "Assessment Portal",
    mainLogo: "data:image/png;base64,iVBORw0KGgo=",
    themeName: "Erwachsene",
    introHtml: "<p>Welcome to the assessment.</p>",
    legalNoticeHtml: "<p>Provider: Assessment Institute</p>",
    privacyNotice: "<p>Privacy contact</p>",
    accessibilityNotice: "<p>Accessibility statement</p>",
    customTexts: { login_subtitle: "Global start" },
    assetAssignments: {},
    globalWarningText: "Maintenance tonight",
    globalWarningExpiresAt: "2050-12-12T18:00:00.000Z",
    updatedAt: "2026-08-08T20:00:00.000Z",
    updatedByAdminUserId: "platform-admin"
  });
});

test("SQLite preserves login-specific admin custom texts", async () => {
  const repository = createSqliteFirstSliceRepository(":memory:");
  const adminUser: AdminUser = {
    adminUserId: "monitor-custom-texts",
    username: "monitor.custom",
    displayName: "Monitor Custom",
    passwordHash: "stored-password-hash",
    passwordChangeRequired: true,
    status: "active",
    customTexts: {
      gm_headline: "Scoped monitor",
      gm_control_pause: "Hold"
    },
    validFrom: null,
    validTo: null,
    validForMinutes: null,
    firstSignedInAt: null,
    createdAt: "2026-08-09T00:00:00.000Z"
  };

  await repository.saveAdminUser(adminUser);

  assert.deepEqual(
    await repository.getAdminUserByUsername(adminUser.username),
    adminUser
  );
});

test("SQLite adds current defaults to legacy application settings", async () => {
  const tempDirectory = await mkdtemp(join(tmpdir(), "sqlite-branding-"));
  const databasePath = join(tempDirectory, "legacy.sqlite");
  const database = createHistoricalSqliteDatabase(databasePath, 39);
  try {
    database.exec(`
      INSERT INTO application_settings (
        settings_key, app_title, global_warning_text,
        global_warning_expires_at, updated_at, updated_by_admin_user_id
      ) VALUES (
        'global', 'Legacy Portal', NULL, NULL,
        '2026-08-08T20:00:00.000Z', 'legacy-admin'
      );
    `);
  } finally {
    database.close();
  }

  try {
    const settings = await createSqliteFirstSliceRepository(
      databasePath
    ).getApplicationSettings();
    assert.equal(settings?.appTitle, "Legacy Portal");
    assert.equal(settings?.mainLogo, "app-icon.svg");
    assert.equal(settings?.themeName, "Primar");
    assert.equal(settings?.introHtml, "");
    assert.equal(settings?.legalNoticeHtml, "");
    assert.equal(settings?.privacyNotice, "");
    assert.equal(settings?.accessibilityNotice, "");
    assert.deepEqual(settings?.customTexts, {});
  } finally {
    await rm(tempDirectory, { recursive: true, force: true });
  }
});

test("SQLite preserves and deletes attachment images", async () => {
  const repository = createSqliteFirstSliceRepository(":memory:");
  const attachmentFile = {
    attachmentFileId: "image:sqlite.png",
    attachmentId: "att-sqlite",
    tenantId: "tenant-sqlite",
    workspaceId: "workspace-sqlite",
    fileName: "capture.png",
    mediaType: "image/png" as const,
    dataBase64: "iVBORw0KGgo=",
    createdAt: "2026-08-08T20:00:00.000Z"
  };

  await repository.saveAttachmentFile(attachmentFile);
  assert.deepEqual(
    await repository.listAttachmentFilesByWorkspace(
      attachmentFile.tenantId,
      attachmentFile.workspaceId
    ),
    [attachmentFile]
  );
  assert.deepEqual(
    await repository.getAttachmentFileById(attachmentFile.attachmentFileId),
    attachmentFile
  );
  assert.equal(
    await repository.deleteAttachmentFile(attachmentFile.attachmentFileId),
    true
  );
  assert.equal(
    await repository.getAttachmentFileById(attachmentFile.attachmentFileId),
    null
  );
});

test("SQLite upgrades legacy admin roles to read-write access", async () => {
  const tempDirectory = await mkdtemp(join(tmpdir(), "sqlite-admin-mode-"));
  const databasePath = join(tempDirectory, "legacy.sqlite");
  const database = createHistoricalSqliteDatabase(databasePath, 36);
  try {
    database.exec(`
      INSERT INTO admin_role_assignments (
        role_assignment_id, admin_user_id, role, tenant_id, workspace_id,
        group_key, monitor_profiles_json, created_at
      ) VALUES (
        'legacy-role', 'legacy-admin', 'workspace_admin', 'legacy-tenant',
        'legacy-workspace', NULL, '[]', '2026-08-03T00:00:00.000Z'
      );
    `);
  } finally {
    database.close();
  }

  try {
    const repository = createSqliteFirstSliceRepository(databasePath);
    assert.equal(
      (await repository.listAdminRoleAssignmentsByUserId("legacy-admin"))[0]
        ?.accessMode,
      "read_write"
    );
  } finally {
    await rm(tempDirectory, { recursive: true, force: true });
  }
});
