import type { ContentRelease, WorkspaceReview } from "@testcenter-rewrite-app/domain";
import { FirstSliceError } from "./first-slice-error.js";
import type { FirstSliceRepository } from "./ports/repository-contracts.js";
import type { WorkspaceReviewPort } from "./ports/workspace-write-contracts.js";
import { normalizeTestRun, toPublicParticipantRosterEntry } from "./participant-run-projection.js";
import { requireParticipantSession, requireRuntimeUnitForBooklet } from "./participant-scope.js";
import { resultExportReadLimit } from "./result-export-limit.js";
import { buildWorkspaceReviewListItems, formatReviewCsv } from "./review-export.js";
import {
  normalizeOptionalReviewPage,
  normalizeOptionalReviewPageLabel,
  normalizeOptionalUnitKey,
  normalizeReviewCategories,
  normalizeReviewPriority,
  normalizeReviewText,
  normalizeReviewUserAgent,
  normalizeWorkspaceReview
} from "./review-input.js";
import type { WorkspaceActivity } from "./workspace-activity.js";
import { requireWorkspace } from "./workspace-scope.js";

type WorkspaceReviewDependencies = {
  repository: Pick<FirstSliceRepository,
    | "deleteWorkspaceReview"
    | "getContentReleaseById"
    | "getParticipantSessionById"
    | "getTenantByKey"
    | "getTestRunById"
    | "getWorkspaceByScope"
    | "getWorkspaceReviewById"
    | "listParticipantRosterEntriesByWorkspace"
    | "listParticipantSessionsByWorkspace"
    | "listTestRunsByWorkspace"
    | "listWorkspaceReviewsByWorkspace"
    | "saveWorkspaceReview"
  >;
  now: () => string;
  idGenerator: () => string;
  requireRuntimeContentRelease: (
    repository: Pick<FirstSliceRepository, "getContentReleaseById">,
    releaseId: string
  ) => Promise<ContentRelease>;
  recordWorkspaceActivity: WorkspaceActivity["recordWorkspaceActivity"];
};

export function createWorkspaceReview(dependencies: WorkspaceReviewDependencies): WorkspaceReviewPort {
  const {
    repository,
    now,
    idGenerator,
    requireRuntimeContentRelease,
    recordWorkspaceActivity
  } = dependencies;

  return {
    async listReviews(input) {
      const workspace = await requireWorkspace(
        repository,
        input.tenantKey,
        input.workspaceKey
      );
      const [reviews, participantSessions, participantRosterEntries, testRuns] =
        await Promise.all([
          repository.listWorkspaceReviewsByWorkspace(
            workspace.tenantId,
            workspace.workspaceId
          ),
          repository.listParticipantSessionsByWorkspace(
            workspace.tenantId,
            workspace.workspaceId
          ),
          repository.listParticipantRosterEntriesByWorkspace(
            workspace.tenantId,
            workspace.workspaceId
          ),
          repository.listTestRunsByWorkspace(
            workspace.tenantId,
            workspace.workspaceId
          )
        ]);

      return buildWorkspaceReviewListItems({
        reviews,
        participantSessions,
        participantRosterEntries,
        testRuns,
        loginKey: input.loginKey,
        groupKey: input.groupKey,
        groupKeys: input.groupKeys,
        bookletKey: input.bookletKey,
        participantSessionId: input.participantSessionId,
        testRunId: input.testRunId,
        unitKey: input.unitKey,
        reviewerId: input.reviewerId,
        category: input.category,
        limit: input.limit
      });
    },
    async createReview(input) {
      const workspace = await requireWorkspace(
        repository,
        input.tenantKey,
        input.workspaceKey
      );
      const participantSession = await requireParticipantSession(
        repository,
        input.participantSessionId
      );
      const testRun = await repository.getTestRunById(input.testRunId);

      if (
        participantSession.tenantId !== workspace.tenantId ||
        participantSession.workspaceId !== workspace.workspaceId
      ) {
        throw new FirstSliceError(
          404,
          "participant_session_not_found",
          `Participant session '${input.participantSessionId}' was not found in workspace '${input.workspaceKey}'.`
        );
      }

      if (
        !testRun ||
        testRun.tenantId !== workspace.tenantId ||
        testRun.workspaceId !== workspace.workspaceId ||
        testRun.participantSessionId !== participantSession.participantSessionId
      ) {
        throw new FirstSliceError(
          404,
          "test_run_not_found",
          `Test run '${input.testRunId}' was not found in workspace '${input.workspaceKey}'.`
        );
      }

      const normalizedUnitKey = normalizeOptionalUnitKey(input.unitKey);
      let originalUnitId: string | null = null;
      if (normalizedUnitKey) {
        const contentRelease = await requireRuntimeContentRelease(
          repository,
          testRun.contentReleaseId
        );
        const unitEntry = requireRuntimeUnitForBooklet(
          contentRelease,
          testRun.bookletKey,
          normalizedUnitKey
        );
        originalUnitId = unitEntry.originalUnitId ?? unitEntry.unitKey;
      }

      const categories = normalizeReviewCategories(
        input.categories,
        input.category
      );
      const page = normalizeOptionalReviewPage(input.page);
      const pageLabel = normalizeOptionalReviewPageLabel(input.pageLabel);
      if (!normalizedUnitKey && (page !== null || pageLabel !== null)) {
        throw new FirstSliceError(
          400,
          "review_page_requires_unit",
          "Task-page metadata requires a unitKey."
        );
      }
      const timestamp = now();
      const review: WorkspaceReview = {
        reviewId: idGenerator(),
        tenantId: workspace.tenantId,
        workspaceId: workspace.workspaceId,
        participantSessionId: participantSession.participantSessionId,
        testRunId: testRun.testRunId,
        unitKey: normalizedUnitKey,
        originalUnitId,
        page,
        pageLabel,
        userAgent: normalizeReviewUserAgent(input.userAgent),
        reviewerId: normalizeReviewText(
          input.reviewerId,
          "reviewerId",
          "review_reviewer_required"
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
        tenantId: workspace.tenantId,
        workspaceId: workspace.workspaceId,
        eventType: "review_created",
        actorId: review.reviewerId,
        subjectType: "test_run",
        subjectId: review.testRunId,
        summary: `Review '${review.reviewId}' created for test run '${review.testRunId}'.`,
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
          priority: review.priority
        }
      });
      const participantRosterEntries =
        await repository.listParticipantRosterEntriesByWorkspace(
          workspace.tenantId,
          workspace.workspaceId
        );

      return {
        review,
        participantSession,
        participantRosterEntry: toPublicParticipantRosterEntry(
          participantRosterEntries.find(
            entry => entry.loginKey === participantSession.loginKey
          )
        ),
        testRun: normalizeTestRun(testRun)
      };
    },
    async updateReview(input) {
      const workspace = await requireWorkspace(
        repository,
        input.tenantKey,
        input.workspaceKey
      );
      const storedExistingReview = await repository.getWorkspaceReviewById(
        input.reviewId
      );

      if (
        !storedExistingReview ||
        storedExistingReview.tenantId !== workspace.tenantId ||
        storedExistingReview.workspaceId !== workspace.workspaceId
      ) {
        throw new FirstSliceError(
          404,
          "review_not_found",
          `Review '${input.reviewId}' was not found in workspace '${input.workspaceKey}'.`
        );
      }
      const existingReview = normalizeWorkspaceReview(storedExistingReview);

      const nextUnitKey =
        input.unitKey === undefined
          ? existingReview.unitKey
          : normalizeOptionalUnitKey(input.unitKey);

      if (nextUnitKey) {
        const testRun = await repository.getTestRunById(existingReview.testRunId);

        if (
          !testRun ||
          testRun.tenantId !== workspace.tenantId ||
          testRun.workspaceId !== workspace.workspaceId
        ) {
          throw new FirstSliceError(
            404,
            "test_run_not_found",
            `Test run '${existingReview.testRunId}' was not found in workspace '${input.workspaceKey}'.`
          );
        }

        const contentRelease = await requireRuntimeContentRelease(
          repository,
          testRun.contentReleaseId
        );
        requireRuntimeUnitForBooklet(
          contentRelease,
          testRun.bookletKey,
          nextUnitKey
        );
      }

      const categories =
        input.categories === undefined && input.category === undefined
          ? existingReview.categories
          : normalizeReviewCategories(input.categories, input.category);
      const page = nextUnitKey
        ? input.page === undefined
          ? existingReview.page
          : normalizeOptionalReviewPage(input.page)
        : null;
      const pageLabel = nextUnitKey
        ? input.pageLabel === undefined
          ? existingReview.pageLabel
          : normalizeOptionalReviewPageLabel(input.pageLabel)
        : null;
      const review: WorkspaceReview = {
        ...existingReview,
        unitKey: nextUnitKey,
        page,
        pageLabel,
        reviewerId:
          input.reviewerId === undefined
            ? existingReview.reviewerId
            : normalizeReviewText(
                input.reviewerId,
                "reviewerId",
                "review_reviewer_required"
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
        tenantId: workspace.tenantId,
        workspaceId: workspace.workspaceId,
        eventType: "review_updated",
        actorId: review.reviewerId,
        subjectType: "test_run",
        subjectId: review.testRunId,
        summary: `Review '${review.reviewId}' updated.`,
        details: {
          reviewId: review.reviewId,
          participantSessionId: review.participantSessionId,
          unitKey: review.unitKey,
          page: review.page,
          pageLabel: review.pageLabel,
          category: review.category,
          categories: review.categories,
          priority: review.priority
        }
      });

      const [participantSession, testRun, participantRosterEntries] =
        await Promise.all([
          repository.getParticipantSessionById(review.participantSessionId),
          repository.getTestRunById(review.testRunId),
          repository.listParticipantRosterEntriesByWorkspace(
            workspace.tenantId,
            workspace.workspaceId
          )
        ]);

      return {
        review,
        participantSession,
        participantRosterEntry: toPublicParticipantRosterEntry(
          participantSession ? participantRosterEntries.find(
            entry => entry.loginKey === participantSession.loginKey
          ) : null
        ),
        testRun: testRun ? normalizeTestRun(testRun) : null
      };
    },
    async deleteReview(input) {
      const workspace = await requireWorkspace(
        repository,
        input.tenantKey,
        input.workspaceKey
      );
      const review = await repository.getWorkspaceReviewById(input.reviewId);

      if (
        !review ||
        review.tenantId !== workspace.tenantId ||
        review.workspaceId !== workspace.workspaceId
      ) {
        throw new FirstSliceError(
          404,
          "review_not_found",
          `Review '${input.reviewId}' was not found in workspace '${input.workspaceKey}'.`
        );
      }

      await repository.deleteWorkspaceReview(review.reviewId);
      await recordWorkspaceActivity({
        tenantId: workspace.tenantId,
        workspaceId: workspace.workspaceId,
        eventType: "review_deleted",
        actorId: review.reviewerId,
        subjectType: "test_run",
        subjectId: review.testRunId,
        summary: `Review '${review.reviewId}' deleted.`,
        details: {
          reviewId: review.reviewId,
          participantSessionId: review.participantSessionId,
          unitKey: review.unitKey,
          page: review.page,
          pageLabel: review.pageLabel,
          category: review.category,
          categories: review.categories,
          priority: review.priority
        }
      });

      return review.reviewId;
    },
    async exportReviewCsv(input) {
      const workspace = await requireWorkspace(
        repository,
        input.tenantKey,
        input.workspaceKey
      );
      const [reviews, participantSessions, participantRosterEntries, testRuns] =
        await Promise.all([
          repository.listWorkspaceReviewsByWorkspace(
            workspace.tenantId,
            workspace.workspaceId
          ),
          repository.listParticipantSessionsByWorkspace(
            workspace.tenantId,
            workspace.workspaceId
          ),
          repository.listParticipantRosterEntriesByWorkspace(
            workspace.tenantId,
            workspace.workspaceId
          ),
          repository.listTestRunsByWorkspace(
            workspace.tenantId,
            workspace.workspaceId
          )
        ]);

      const maximum = resultExportReadLimit(input.completeSelection);
      const csv = formatReviewCsv({
        ...input,
        reviews,
        participantSessions,
        participantRosterEntries,
        testRuns,
        limit: input.completeSelection ? maximum : input.limit ?? maximum,
        limitMaximum: maximum
      });
      await input.verifyCurrentAccess?.({ tenantId: workspace.tenantId, workspaceId: workspace.workspaceId });
      return csv;
    }
  };
}
