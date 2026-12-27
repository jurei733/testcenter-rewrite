import type { WorkspaceReview } from "@testcenter-rewrite-app/domain";
import { FirstSliceError } from "../first-slice-error.js";
import type { FirstSliceRepository } from "../ports/repository-contracts.js";
import type { ParticipantRuntimePort } from "../ports/participant-contracts.js";
import { resolveParticipantExecutionMode } from "../participant-run-projection.js";
import { requireRuntimeUnitForBooklet } from "../participant-scope.js";
import { normalizeParticipantSessionId } from "./delivery-input.js";
import type { ParticipantReviewAccess } from "./participant-review-access.js";
import { formatParticipantReviewReport } from "./participant-review-report.js";
import type { ParticipantSessions } from "./participant-sessions.js";
import {
  normalizeOptionalReviewPage,
  normalizeOptionalReviewPageLabel,
  normalizeOptionalUnitKey,
  normalizeReviewCategories,
  normalizeReviewPriority,
  normalizeReviewText,
  normalizeReviewUserAgent,
  normalizeWorkspaceReview
} from "../review-input.js";
import type { WorkspaceActivity } from "../workspace-activity.js";

export type ParticipantReviewsDependencies = {
  repository: Pick<FirstSliceRepository,
    | "deleteWorkspaceReview"
    | "listContentReleasesByWorkspace"
    | "listParticipantRosterEntriesByWorkspace"
    | "listTestRunsByParticipantSessionId"
    | "listWorkspaceReviewsByWorkspace"
    | "saveWorkspaceReview"
  >;
  idGenerator: () => string;
  now: () => string;
  recordWorkspaceActivity: WorkspaceActivity["recordWorkspaceActivity"];
  requireAccessibleParticipantSession: ParticipantSessions["requireAccessibleParticipantSession"];
  requireParticipantReviewContext: ParticipantReviewAccess["requireParticipantReviewContext"];
  requireParticipantOwnedReview: ParticipantReviewAccess["requireParticipantOwnedReview"];
  resolveParticipantReviewReviewerId: ParticipantReviewAccess["resolveParticipantReviewReviewerId"];
};

type ParticipantReviews = Pick<ParticipantRuntimePort,
  | "listReviews"
  | "exportReviewsCsv"
  | "exportReviews"
  | "createReview"
  | "updateReview"
  | "deleteReview"
>;

export function createParticipantReviews(dependencies: ParticipantReviewsDependencies): ParticipantReviews {
  const {
    repository,
    idGenerator,
    now,
    recordWorkspaceActivity,
    requireAccessibleParticipantSession,
    requireParticipantReviewContext,
    requireParticipantOwnedReview,
    resolveParticipantReviewReviewerId
  } = dependencies;

  return {
    async listReviews(input) {
      const { testRun } = await requireParticipantReviewContext(input.testRunId);
      return (
        await repository.listWorkspaceReviewsByWorkspace(
          testRun.tenantId,
          testRun.workspaceId
        )
      )
        .map(normalizeWorkspaceReview)
        .filter(
          review =>
            review.testRunId === testRun.testRunId &&
            review.participantSessionId === testRun.participantSessionId
        )
        .sort(
          (left, right) =>
            right.updatedAt.localeCompare(left.updatedAt) ||
            right.reviewId.localeCompare(left.reviewId)
        );
    },
    async exportReviewsCsv(input) {
      return this.exportReviews({ ...input, format: "csv" });
    },
    async exportReviews(input) {
      const participantSessionId = normalizeParticipantSessionId(
        input.participantSessionId
      );
      const participantSession = await requireAccessibleParticipantSession(
        participantSessionId
      );
      const executionMode = resolveParticipantExecutionMode(
        participantSession.executionMode
      );
      if (!executionMode.canReview) {
        throw new FirstSliceError(
          403,
          "participant_review_not_allowed",
          `Execution mode '${executionMode.mode}' does not allow participant reviews.`
        );
      }
      const [workspaceReviews, participantRosterEntries, testRuns, contentReleases] =
        await Promise.all([
          repository.listWorkspaceReviewsByWorkspace(
            participantSession.tenantId,
            participantSession.workspaceId
          ),
          repository.listParticipantRosterEntriesByWorkspace(
            participantSession.tenantId,
            participantSession.workspaceId
          ),
          repository.listTestRunsByParticipantSessionId(participantSessionId),
          repository.listContentReleasesByWorkspace(
            participantSession.tenantId,
            participantSession.workspaceId
          )
        ]);
      const sessionTestRunIds = new Set(testRuns.map(testRun => testRun.testRunId));
      const reviews = workspaceReviews.filter(
        review =>
          review.participantSessionId === participantSessionId &&
          sessionTestRunIds.has(review.testRunId)
      );
      return formatParticipantReviewReport({
        format: input.format,
        participantSession,
        participantRosterEntries: participantRosterEntries.filter(
          entry => entry.loginKey === participantSession.loginKey
        ),
        testRuns,
        reviews,
        contentReleases
      });
    },
    async createReview(input) {
      const { participantSession, testRun, contentRelease } =
        await requireParticipantReviewContext(input.testRunId);
      const unitKey = normalizeOptionalUnitKey(input.unitKey);
      let originalUnitId: string | null = null;
      if (unitKey) {
        const unitEntry = requireRuntimeUnitForBooklet(
          contentRelease,
          testRun.bookletKey,
          unitKey
        );
        originalUnitId = unitEntry.originalUnitId ?? unitEntry.unitKey;
      }
      const categories = normalizeReviewCategories(
        input.categories,
        input.category
      );
      const page = normalizeOptionalReviewPage(input.page);
      const pageLabel = normalizeOptionalReviewPageLabel(input.pageLabel);
      if (!unitKey && (page !== null || pageLabel !== null)) {
        throw new FirstSliceError(
          400,
          "review_page_requires_unit",
          "Task-page metadata requires a unitKey."
        );
      }
      const timestamp = now();
      const review: WorkspaceReview = {
        reviewId: idGenerator(),
        tenantId: testRun.tenantId,
        workspaceId: testRun.workspaceId,
        participantSessionId: participantSession.participantSessionId,
        testRunId: testRun.testRunId,
        unitKey,
        originalUnitId,
        page,
        pageLabel,
        userAgent: normalizeReviewUserAgent(input.userAgent),
        reviewerId: resolveParticipantReviewReviewerId(
          input.reviewerId,
          participantSession.loginKey
        ),
        category: categories.join(" "),
        categories,
        priority: normalizeReviewPriority(input.priority),
        comment: normalizeReviewText(
          input.comment,
          "comment",
          "review_comment_required"
        ),
        createdAt: timestamp,
        updatedAt: timestamp
      };
      await repository.saveWorkspaceReview(review);
      await recordWorkspaceActivity({
        tenantId: testRun.tenantId,
        workspaceId: testRun.workspaceId,
        eventType: "review_created",
        actorId: review.reviewerId,
        subjectType: "test_run",
        subjectId: testRun.testRunId,
        summary: `Participant review '${review.reviewId}' created for test run '${testRun.testRunId}'.`,
        details: {
          reviewId: review.reviewId,
          participantSessionId: review.participantSessionId,
          unitKey: review.unitKey,
          originalUnitId: review.originalUnitId,
          page: review.page,
          pageLabel: review.pageLabel,
          userAgent: review.userAgent,
          category: review.category,
          categories: review.categories,
          priority: review.priority,
          participantAuthored: true
        }
      });
      return review;
    },
    async updateReview(input) {
      const { participantSession, testRun, contentRelease } =
        await requireParticipantReviewContext(input.testRunId);
      const existingReview = normalizeWorkspaceReview(
        await requireParticipantOwnedReview({
          testRun,
          reviewId: input.reviewId
        })
      );
      const unitKey =
        input.unitKey === undefined
          ? existingReview.unitKey
          : normalizeOptionalUnitKey(input.unitKey);
      if (unitKey) {
        requireRuntimeUnitForBooklet(
          contentRelease,
          testRun.bookletKey,
          unitKey
        );
      }
      const categories =
        input.categories === undefined && input.category === undefined
          ? existingReview.categories
          : normalizeReviewCategories(input.categories, input.category);
      const page = unitKey
        ? input.page === undefined
          ? existingReview.page
          : normalizeOptionalReviewPage(input.page)
        : null;
      const pageLabel = unitKey
        ? input.pageLabel === undefined
          ? existingReview.pageLabel
          : normalizeOptionalReviewPageLabel(input.pageLabel)
        : null;
      const review: WorkspaceReview = {
        ...existingReview,
        unitKey,
        page,
        pageLabel,
        reviewerId:
          input.reviewerId === undefined
            ? existingReview.reviewerId
            : resolveParticipantReviewReviewerId(
                input.reviewerId,
                participantSession.loginKey
              ),
        category: categories.join(" "),
        categories,
        priority:
          input.priority === undefined
            ? existingReview.priority
            : normalizeReviewPriority(input.priority),
        comment:
          input.comment === undefined
            ? existingReview.comment
            : normalizeReviewText(
                input.comment,
                "comment",
                "review_comment_required"
              ),
        updatedAt: now()
      };
      await repository.saveWorkspaceReview(review);
      await recordWorkspaceActivity({
        tenantId: testRun.tenantId,
        workspaceId: testRun.workspaceId,
        eventType: "review_updated",
        actorId: review.reviewerId,
        subjectType: "test_run",
        subjectId: testRun.testRunId,
        summary: `Participant review '${review.reviewId}' updated.`,
        details: {
          reviewId: review.reviewId,
          participantSessionId: review.participantSessionId,
          unitKey: review.unitKey,
          page: review.page,
          pageLabel: review.pageLabel,
          category: review.category,
          categories: review.categories,
          priority: review.priority,
          participantAuthored: true
        }
      });
      return review;
    },
    async deleteReview(input) {
      const { testRun } = await requireParticipantReviewContext(input.testRunId);
      const review = await requireParticipantOwnedReview({
        testRun,
        reviewId: input.reviewId
      });
      await repository.deleteWorkspaceReview(review.reviewId);
      await recordWorkspaceActivity({
        tenantId: testRun.tenantId,
        workspaceId: testRun.workspaceId,
        eventType: "review_deleted",
        actorId: review.reviewerId,
        subjectType: "test_run",
        subjectId: testRun.testRunId,
        summary: `Participant review '${review.reviewId}' deleted.`,
        details: {
          reviewId: review.reviewId,
          participantSessionId: review.participantSessionId,
          unitKey: review.unitKey,
          page: review.page,
          pageLabel: review.pageLabel,
          category: review.category,
          categories: review.categories,
          priority: review.priority,
          participantAuthored: true
        }
      });
      return review.reviewId;
    }
  };
}
