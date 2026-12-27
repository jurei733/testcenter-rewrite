import type {
  ContentRelease,
  ParticipantSession,
  TestRun,
  WorkspaceReview
} from "@testcenter-rewrite-app/domain";
import { FirstSliceError } from "../first-slice-error.js";
import type { FirstSliceRepository } from "../ports/repository-contracts.js";
import { normalizeTestRun, resolveParticipantExecutionMode } from "../participant-run-projection.js";
import type { ParticipantSessions } from "./participant-sessions.js";
import { normalizeTestRunId } from "./delivery-input.js";
import { requireParticipantTestRunUnlocked } from "./run-access.js";
import type { RuntimeReleases } from "./runtime-releases.js";
import { normalizeReviewText } from "../review-input.js";

type ParticipantReviewAccessDependencies = {
  repository: Pick<FirstSliceRepository,
    | "getContentReleaseById"
    | "getTestRunById"
    | "getWorkspaceReviewById"
  >;
  requireAccessibleParticipantSession: ParticipantSessions["requireAccessibleParticipantSession"];
  requireRuntimeContentRelease: RuntimeReleases["requireRuntimeContentRelease"];
};

export function createParticipantReviewAccess(dependencies: ParticipantReviewAccessDependencies) {
  const {
    repository,
    requireAccessibleParticipantSession,
    requireRuntimeContentRelease
  } = dependencies;

  const requireParticipantReviewContext = async (
    rawTestRunId: string
  ): Promise<{
    participantSession: ParticipantSession;
    testRun: TestRun;
    contentRelease: ContentRelease;
  }> => {
    const testRunId = normalizeTestRunId(rawTestRunId);
    const storedTestRun = await repository.getTestRunById(testRunId);
    if (!storedTestRun) {
      throw new FirstSliceError(
        404,
        "test_run_not_found",
        `Test run '${testRunId}' was not found.`
      );
    }
    const testRun = normalizeTestRun(storedTestRun);
    requireParticipantTestRunUnlocked(testRun);
    const participantSession = await requireAccessibleParticipantSession(
      testRun.participantSessionId
    );
    const executionMode = resolveParticipantExecutionMode(
      testRun.executionMode ?? participantSession.executionMode
    );
    if (!executionMode.canReview) {
      throw new FirstSliceError(
        403,
        "participant_review_not_allowed",
        `Execution mode '${executionMode.mode}' does not allow participant reviews.`
      );
    }
    const contentRelease = await requireRuntimeContentRelease(
      repository,
      testRun.contentReleaseId
    );
    return { participantSession, testRun, contentRelease };
  };

  const requireParticipantOwnedReview = async (input: {
    testRun: TestRun;
    reviewId: string;
  }): Promise<WorkspaceReview> => {
    const reviewId = String(input.reviewId ?? "").trim();
    const review = reviewId
      ? await repository.getWorkspaceReviewById(reviewId)
      : null;
    if (
      !review ||
      review.testRunId !== input.testRun.testRunId ||
      review.participantSessionId !== input.testRun.participantSessionId
    ) {
      throw new FirstSliceError(
        404,
        "participant_review_not_found",
        `Participant review '${reviewId}' was not found for test run '${input.testRun.testRunId}'.`
      );
    }
    return review;
  };

  const resolveParticipantReviewReviewerId = (
    value: unknown,
    fallbackLoginKey: string
  ): string => {
    if (value == null || (typeof value === "string" && !value.trim())) {
      return fallbackLoginKey;
    }
    return normalizeReviewText(
      value,
      "reviewerId",
      "review_reviewer_required"
    );
  };

  return {
    requireParticipantReviewContext,
    requireParticipantOwnedReview,
    resolveParticipantReviewReviewerId
  };
}

export type ParticipantReviewAccess = ReturnType<typeof createParticipantReviewAccess>;
