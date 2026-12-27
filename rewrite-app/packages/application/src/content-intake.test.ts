import assert from "node:assert/strict";
import test from "node:test";
import type { SourcePackage, WorkspaceActivityEvent } from "@testcenter-rewrite-app/domain";
import { createContentIntake } from "./content-intake.js";
import { createSourceIdentityChecks } from "./source-identity-checks.js";
import { createWorkspaceActivity } from "./workspace-activity.js";

const input = { tenantKey: "study", workspaceKey: "workspace", fileName: "  demo.txt ", mediaType: " text/plain " };
const unexpected = (): never => assert.fail("Unexpected import, release or file operation");

function fixture(failWrite = false) {
  const calls: string[] = [];
  const events: WorkspaceActivityEvent[] = [];
  const common = { tenantId: "tenant", displayName: "label", createdAt: "2026-03-01T10:00:00.000Z" };
  let clock = Date.parse(common.createdAt);
  let nextId = 0;
  const dependencies = {
    now: () => new Date(clock++).toISOString(),
    idGenerator: () => "id-" + ++nextId,
    repository: {
      async getTenantByKey(tenantKey: string) {
        return { ...common, tenantKey, status: "active" as const };
      },
      async getWorkspaceByScope(tenantKey: string, workspaceKey: string) {
        assert.equal(tenantKey, input.tenantKey);
        return { ...common, workspaceId: "space", workspaceKey, status: "active" as const };
      },
      async saveSourcePackage(source: SourcePackage) {
        calls.push("save " + source.fileName);
        if (failWrite) throw new Error("storage unavailable");
      },
      async saveWorkspaceActivityEvent(event: WorkspaceActivityEvent) {
        calls.push("activity " + event.subjectId);
        events.push(event);
      },
      async listSourcePackagesByWorkspace() { return []; },
      async listWorkspaceActivityEventsByWorkspace() { return []; },
      async listWorkspacesByTenantId() { return []; },
      commitContentReleaseActivation: unexpected,
      deleteSourcePackageAggregate: unexpected,
      getContentReleaseActivationRevision: unexpected,
      getContentReleaseById: unexpected,
      getSourcePackageById: unexpected,
      listContentReleasesByWorkspace: unexpected,
      listImportJobsByWorkspace: unexpected,
      listLatestParticipantTestStateLogsByWorkspace: unexpected,
      listParticipantRosterEntriesByWorkspace: unexpected,
      listParticipantSessionsByWorkspace: unexpected,
      listTestRunsByWorkspace: unexpected,
      reserveSourcePackageAssembly: unexpected
    }
  };
  const intake = createContentIntake({
    ...dependencies,
    workspaceActivity: createWorkspaceActivity(dependencies),
    sourceIdentityChecks: createSourceIdentityChecks(dependencies),
    xmlValidationContext: { profile: "original-19" },
    workspaceFiles: { projectRelease: unexpected },
    uploads: { uploadWorkspaceFile: unexpected, uploadOriginalWorkspaceFiles: unexpected },
    fileChanges: { replaceSourcePackageInternal: unexpected, importRosterOnlyWorkspaceFile: unexpected },
    importJobs: {
      readSourcePackageImportDraft: unexpected,
      startSourcePackageImport: unexpected,
      createImportJobWithRelease: unexpected
    },
    dependencyChoices: {
      retainedResourceAssemblies: unexpected,
      readOriginalWorkspaceDependencyChoices: unexpected,
      resolveOriginalWorkspaceDependencyChoice: unexpected
    }
  });
  return { calls, events, intake };
}

test("a package and its activity share one monotonic clock and one id sequence", async () => {
  const { calls, events, intake } = fixture();
  const result = await intake.createSourcePackage(input);
  assert.deepEqual(result, {
    sourcePackageId: "id-1", tenantId: "tenant", workspaceId: "space", fileName: "demo.txt", mediaType: "text/plain",
    contentStructure: null, sourceDocument: null, status: "uploaded", uploadedAt: "2026-03-01T10:00:00.000Z"
  });
  assert.deepEqual(calls, ["save demo.txt", "activity id-1"]);
  assert.deepEqual(events, [{
    activityEventId: "id-2", tenantId: "tenant", workspaceId: "space", actorId: null,
    eventType: "source_package_created", subjectType: "source_package", subjectId: "id-1",
    summary: "Source package 'demo.txt' uploaded.", occurredAt: "2026-03-01T10:00:00.001Z",
    details: { fileName: "demo.txt", mediaType: "text/plain" }
  }]);
});

test("a failed package write produces no upload activity", async () => {
  const { calls, events, intake } = fixture(true);
  await assert.rejects(intake.createSourcePackage(input), /storage unavailable/);
  assert.deepEqual(calls, ["save demo.txt"]);
  assert.deepEqual(events, []);
});
