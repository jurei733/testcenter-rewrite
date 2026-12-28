import assert from "node:assert/strict";
import test from "node:test";
import type { Workspace } from "@testcenter-rewrite-app/domain";
import { createParticipantLogin } from "./participant/participant-login.js";

const current = "2026-03-01T10:00:00.000Z";
const workspace: Workspace = {
  tenantId: "tenant", workspaceId: "space", workspaceKey: "study",
  displayName: "Study", status: "active", createdAt: current
};
const participant = {
  loginKey: "p1", groupKey: "class", groupLabel: "", passwordRequired: true,
  validTo: "2026-03-01T09:59:59.999Z"
};
const unexpected = (): never => assert.fail("Unexpected credential check, group binding or session change");

function fixture() {
  const calls: string[][] = [];
  const login = createParticipantLogin({
    repository: {
      async getParticipantLoginAttempt(tenantId, workspaceId, loginKey) {
        calls.push([tenantId, workspaceId, loginKey]);
        return {
          tenantId, workspaceId, loginKey, failedAttempts: 3,
          updatedAt: current, expiresAt: "2026-03-01T10:00:01.001Z"
        };
      },
      bindOriginalLoginGroup: unexpected,
      getOrCreateOriginalParticipantGroup: unexpected,
      getParticipantRosterPasswordHash: unexpected,
      getTenantByKey: unexpected,
      getWorkspaceByScope: unexpected,
      listContentReleasesByWorkspace: unexpected,
      listOperationalLoginMigrationCandidatesByWorkspace: unexpected,
      listParticipantRosterEntriesByWorkspace: unexpected,
      listParticipantSessionsByWorkspace: unexpected,
      listTenants: unexpected,
      listWorkspacesByTenantId: unexpected,
      recordParticipantLoginFailure: unexpected,
      resetParticipantLoginAttempts: unexpected,
      resolveOriginalParticipantSession: unexpected,
      saveParticipantSession: unexpected
    },
    now: () => current,
    idGenerator: unexpected,
    recordWorkspaceActivity: unexpected,
    participantLoginMaxFailures: 3,
    participantLoginFailureWindowMs: 60000,
    requireLoginPassword: true
  });
  return { calls, authenticate: login.authenticateParticipantCredentials };
}

test("native participant login observes the failure cache before expired access and an empty group label", async () => {
  const { calls, authenticate } = fixture();
  await assert.rejects(authenticate(workspace, participant, participant.loginKey, {}, true), {
    statusCode: 429, errorCode: "participant_login_rate_limited", details: { retryAfterSeconds: 2, maxFailures: 3 }
  });
  assert.deepEqual(calls, [["tenant", "space", "p1"]]);
});

test("canonical login checks the access window of an invalid group before checking the password", async () => {
  const { calls, authenticate } = fixture();
  await assert.rejects(authenticate(workspace, participant, participant.loginKey, {}), {
    statusCode: 410, errorCode: "participant_access_expired"
  });
  await assert.rejects(authenticate(workspace, { ...participant, validTo: current }, participant.loginKey, {}), {
    statusCode: 500, errorCode: "original_group_label_invalid"
  });
  assert.deepEqual(calls, []);
});
