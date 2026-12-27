import assert from "node:assert/strict";
import test from "node:test";
import { defaultApplicationSettings } from "@testcenter-rewrite-app/domain";
import { adminReader, adminStamp as stamp, adminUserId } from "./admin-access.fixture.js";
import { createApplicationSettings } from "./application-settings.js";

const unexpected = async (): Promise<never> => assert.fail("Unexpected settings write");

function fixture(platformAdmin = false) {
  const calls: string[] = [];
  let tick = Date.parse(stamp);
  const { applicationSettings } = createApplicationSettings({
    now: () => new Date(tick++).toISOString(),
    idGenerator: () => "audit-1",
    participantAccessTimeZone: "Europe/Berlin",
    recordAdminAuditEvent: unexpected,
    repository: {
      async getApplicationSettings() { return null; },
      ...adminReader(calls, platformAdmin ? { role: "platform_admin", accessMode: "read_write" } : undefined),
      async getOriginalApplicationAssets() {
        calls.push("original");
        return { assets: [], scopedAssignments: {}, settings: null };
      },
      async listApplicationAssets() { calls.push("assets"); return []; },
      async getApplicationAssetById(id) { calls.push("id " + id); return null; },
      async getApplicationAssetByOriginalName(name) { calls.push("name " + name); return null; },
      async mutateApplicationAssetDeletion({ applicationAssetId, cascadeAssignments, auditEvent }) {
        calls.push("delete " + applicationAssetId);
        assert.equal(cascadeAssignments, false);
        assert.equal(auditEvent.adminAuditEventId, "audit-1");
        assert.equal(auditEvent.actorAdminUserId, adminUserId);
        assert.equal(auditEvent.eventType, "application_asset_deleted");
        assert.equal(auditEvent.occurredAt, "2026-03-01T10:00:00.001Z");
        return null;
      },
      saveApplicationAsset: unexpected,
      mutateApplicationSettings: unexpected
    }
  });
  return { calls, applicationSettings };
}

test("unconfigured settings return the existing defaults in a fresh object", async () => {
  const { applicationSettings } = fixture();
  const first = await applicationSettings.getApplicationSettings();
  assert.deepEqual(first, defaultApplicationSettings);
  assert.notEqual(first, await applicationSettings.getApplicationSettings());
});

test("asset lookup prefers a trimmed ID and only falls back to the name for a blank ID", async () => {
  const { applicationSettings, calls } = fixture();
  for (const applicationAssetId of [" asset ", " "]) {
    await assert.rejects(applicationSettings.getApplicationAsset({ applicationAssetId, originalName: "logo" }),
      { statusCode: 404, errorCode: "application_asset_not_found" });
  }
  assert.deepEqual(calls, ["id asset", "name logo"]);
});

test("asset access checks session and role before it reads the catalog", async () => {
  const { applicationSettings, calls } = fixture();
  await assert.rejects(applicationSettings.listApplicationAssets({ sessionToken: " " }),
    { statusCode: 401, errorCode: "admin_session_missing" });
  await assert.rejects(applicationSettings.listApplicationAssets({ sessionToken: "valid" }),
    { statusCode: 403, errorCode: "admin_role_required" });
  assert.deepEqual(calls, ["session", "user", "roles"]);
});

test("asset deletion supplies the audit record to the same mutation even when the asset is missing", async () => {
  const { applicationSettings, calls } = fixture(true);
  await assert.rejects(applicationSettings.deleteApplicationAsset({
    sessionToken: "valid", applicationAssetId: " deleted "
  }), { statusCode: 404, errorCode: "application_asset_not_found" });
  assert.deepEqual(calls, ["session", "user", "roles", "delete deleted"]);
});
