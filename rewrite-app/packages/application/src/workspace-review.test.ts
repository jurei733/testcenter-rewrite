import assert from "node:assert/strict";
import test from "node:test";
import { createWorkspaceReview } from "./workspace-review.js";

const scope = { tenantKey: "study", workspaceKey: "group" };
const unexpected = (): never => assert.fail("Unexpected write or unrelated lookup");

function fixture() {
  const calls: string[] = [];
  const common = { tenantId: "tenant", displayName: "label", createdAt: "2026-03-01T10:00:00.000Z" };
  const reviews = createWorkspaceReview({
    repository: {
      async getTenantByKey(tenantKey) {
        calls.push("tenant");
        return { ...common, tenantKey, status: "active" };
      },
      async getWorkspaceByScope(tenantKey, workspaceKey) {
        calls.push("workspace");
        assert.equal(tenantKey, scope.tenantKey);
        return { ...common, workspaceId: "space", workspaceKey, status: "active" };
      },
      async listWorkspaceReviewsByWorkspace() { calls.push("reviews"); return []; },
      async listParticipantSessionsByWorkspace() { calls.push("sessions"); return []; },
      async listParticipantRosterEntriesByWorkspace() { calls.push("roster"); return []; },
      async listTestRunsByWorkspace() { calls.push("runs"); return []; },
      async getParticipantSessionById(participantSessionId) {
        calls.push("session " + participantSessionId);
        return {
          ...common, workspaceId: "other", participantSessionId, contentReleaseId: "content",
          status: "launched", loginKey: "login", groupKey: "team"
        };
      },
      async getTestRunById(id) { calls.push("run " + id); return null; },
      async getWorkspaceReviewById(id) { calls.push("review " + id); return null; },
      getContentReleaseById: unexpected,
      deleteWorkspaceReview: unexpected,
      saveWorkspaceReview: unexpected
    },
    requireRuntimeContentRelease: unexpected,
    idGenerator: unexpected,
    now: () => common.createdAt,
    recordWorkspaceActivity: unexpected
  });
  return { calls, reviews };
}

test("review listing loads all four collections after workspace resolution", async () => {
  const { calls, reviews } = fixture();
  assert.deepEqual(await reviews.listReviews(scope), []);
  assert.deepEqual(calls, ["tenant", "workspace", "reviews", "sessions", "roster", "runs"]);
});

test("a foreign participant takes precedence over a missing run when creating a review", async () => {
  const { calls, reviews } = fixture();
  await assert.rejects(reviews.createReview({
    ...scope, participantSessionId: "foreign", testRunId: "missing", reviewerId: "author", comment: "example"
  }), { statusCode: 404, errorCode: "participant_session_not_found" });
  assert.deepEqual(calls, ["tenant", "workspace", "session foreign", "run missing"]);
});

test("deleting an unknown review stops before any mutation or activity event", async () => {
  const { calls, reviews } = fixture();
  await assert.rejects(reviews.deleteReview({ ...scope, reviewId: "none" }),
    { statusCode: 404, errorCode: "review_not_found" });
  assert.deepEqual(calls, ["tenant", "workspace", "review none"]);
});
