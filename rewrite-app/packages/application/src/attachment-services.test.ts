import assert from "node:assert/strict";
import test from "node:test";
import { adminReader, adminStamp } from "./admin-access.fixture.js";
import { createAttachmentServices } from "./attachment-services.js";

const scope = { tenantKey: "study", workspaceKey: "group", sessionToken: "token" };
const accessCalls = ["session", "user", "roles", "tenant", "workspace"];
const targetCalls = ["files", "runs", "sessions", "roster", "releases"];
const unexpected = (): never => assert.fail("Unexpected file, participant or audit operation");

function fixture(now = adminStamp) {
  const calls: string[] = [];
  const common = { tenantId: "tenant", displayName: "label", createdAt: adminStamp };
  const { attachments } = createAttachmentServices({
    repository: {
      ...adminReader(calls, {
        role: "group_monitor", accessMode: "read_only", groupKey: "A", workspaceId: "space"
      }),
      async getTenantByKey(tenantKey) {
        calls.push("tenant");
        return { ...common, tenantKey, status: "active" };
      },
      async getWorkspaceByScope(tenantKey, workspaceKey) {
        calls.push("workspace");
        assert.equal(tenantKey, scope.tenantKey);
        return { ...common, workspaceId: "space", workspaceKey, status: "active" };
      },
      async listAttachmentFilesByWorkspace() { calls.push("files"); return []; },
      async listTestRunsByWorkspace() { calls.push("runs"); return []; },
      async listParticipantSessionsByWorkspace() { calls.push("sessions"); return []; },
      async listParticipantRosterEntriesByWorkspace() { calls.push("roster"); return []; },
      async listContentReleasesByWorkspace() { calls.push("releases"); return []; },
      deleteAttachmentFile: unexpected,
      getAttachmentFileById: unexpected,
      getOriginalTestAdministrationInventory: unexpected,
      listOriginalPersonTestIdentities: unexpected,
      listOriginalUnitsByWorkspace: unexpected,
      listTenants: unexpected,
      mutateOriginalAttachment: unexpected,
      saveAttachmentFile: unexpected
    },
    now: () => now,
    idGenerator: unexpected,
    originalAuthentication: { read: unexpected },
    activeNativeWorkspace: unexpected,
    recordWorkspaceActivity: unexpected
  });
  return { calls, attachments };
}

test("a session expires at its exact end before resolving the workspace", async () => {
  const { calls, attachments } = fixture("2026-03-01T11:00:00.000Z");
  await assert.rejects(attachments.listAttachments(scope), { statusCode: 401, errorCode: "admin_session_invalid" });
  assert.deepEqual(calls, ["session"]);
});

test("attachment listings trim the assigned group and reject other groups before reading files", async () => {
  const { calls, attachments } = fixture();
  assert.deepEqual(await attachments.listAttachments({ ...scope, groupKey: " A " }), []);
  assert.deepEqual(calls, [...accessCalls, ...targetCalls]);
  calls.length = 0;
  await assert.rejects(attachments.listAttachments({ ...scope, groupKey: "B" }),
    { statusCode: 403, errorCode: "attachment_group_scope_forbidden" });
  assert.deepEqual(calls, accessCalls);
});

test("attachment lookup reports a missing target only after access and target resolution", async () => {
  const { calls, attachments } = fixture();
  await assert.rejects(attachments.getAttachment({ ...scope, attachmentId: "missing" }),
    { statusCode: 404, errorCode: "attachment_not_found" });
  assert.deepEqual(calls, [...accessCalls, ...targetCalls]);
});

test("read-only monitors cannot delete files even when the attachment is missing", async () => {
  const { calls, attachments } = fixture();
  await assert.rejects(attachments.deleteAttachmentFile({
    ...scope, attachmentId: "missing", attachmentFileId: "file"
  }), { statusCode: 403, errorCode: "attachment_management_write_role_required" });
  assert.deepEqual(calls, accessCalls);
});
