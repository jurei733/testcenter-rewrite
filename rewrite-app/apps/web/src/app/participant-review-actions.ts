import type {
  CreateParticipantReviewRequest,
  DeleteParticipantReviewResponse,
  ListParticipantReviewsResponse,
  ParticipantCurrentRunStateResponse,
  ParticipantReviewResponse,
  UpdateParticipantReviewRequest
} from "@testcenter-rewrite-app/contracts";
import { productionApiRoutes, resolveRoutePath } from "@testcenter-rewrite-app/contracts";
import type { WorkspaceReview } from "@testcenter-rewrite-app/domain";
import type { ReviewDraft } from "./participant-review-editor";
import type { RewriteAppShellRequestService } from "./rewrite-app-shell-request.service";

type CurrentRun = ParticipantCurrentRunStateResponse["currentRunState"];

interface ReviewState extends ReviewDraft {
  readonly canSubmitReview: boolean;
  readonly player: { canReview: boolean; unitKey: string };
  readonly runtime: { testRunId: string };
  readonly currentReviewPage: number | null;
  participantReviews: WorkspaceReview[];
  reviewDownloadFeedback: string;
}

interface ReviewOperations {
  readRun(): CurrentRun | null;
  requests(): Pick<RewriteAppShellRequestService, "request">;
  confirm(dialog: { title: string; message: string; cancelLabel: string; confirmLabel: string }): Promise<boolean>;
  schedule(action: () => Promise<unknown>): void;
  resetEditor(): void;
  disableReview(): void;
}

export class ParticipantReviewActions {
  private readSequence = 0;

  constructor(
    private readonly state: ReviewState,
    private readonly operations: ReviewOperations
  ) {}

  save(
    onSaved?: () => void,
    onSettled?: () => void,
    ownsEditor: () => boolean = () => true
  ): void {
    if (!this.state.canSubmitReview) {
      onSettled?.();
      return;
    }
    const runId = this.state.runtime.testRunId;
    const unitKey = this.state.player.unitKey;
    const isCurrent = () =>
      ownsEditor() && this.state.runtime.testRunId === runId && this.state.player.unitKey === unitKey;
    if (!isCurrent()) {
      onSettled?.();
      return;
    }
    this.operations.schedule(() => this.write(isCurrent)
      .then(() => { if (isCurrent()) onSaved?.(); })
      .finally(() => onSettled?.())
    );
  }

  async delete(
    review: WorkspaceReview,
    onDeleted?: () => void,
    onSettled?: () => void,
    ownsEditor: () => boolean = () => true
  ): Promise<void> {
    if (!this.state.player.canReview) {
      onSettled?.();
      return;
    }
    const runId = this.state.runtime.testRunId;
    const unitKey = this.state.player.unitKey;
    const isCurrent = () =>
      ownsEditor() && this.state.runtime.testRunId === runId && this.state.player.unitKey === unitKey;
    const accepted = await this.operations.confirm({
      title: "Delete comment?",
      message: "Delete this participant comment permanently?",
      cancelLabel: "Keep comment",
      confirmLabel: "Delete comment"
    });
    if (!accepted || !this.state.player.canReview || !isCurrent()) {
      onSettled?.();
      return;
    }
    this.operations.schedule(() =>
      this.remove(review.reviewId, isCurrent)
        .then(() => { if (isCurrent()) onDeleted?.(); })
        .finally(() => onSettled?.())
    );
  }

  async refresh(
    currentState: CurrentRun,
    quiet: boolean,
    isCurrent: () => boolean
  ): Promise<void> {
    if (!isCurrent()) return;
    const sequence = ++this.readSequence;
    if (!currentState.executionMode.canReview) {
      this.state.participantReviews = [];
      this.operations.resetEditor();
      this.state.reviewFeedback = "";
      this.state.reviewDownloadFeedback = "";
      this.operations.disableReview();
      return;
    }
    const payload =
      await this.operations.requests().request<ListParticipantReviewsResponse>(
        "Participant Review Comments",
        "GET",
        resolveRoutePath(productionApiRoutes.participant.listReviews, {
          testRunId: currentState.testRun.testRunId
        }),
        undefined,
        { quiet }
      );
    if (sequence === this.readSequence && isCurrent()) this.state.participantReviews = payload.items;
  }

  private commentBody(unitKey: string | null, page: number | null, pageLabel: string | null) {
    return {
      unitKey,
      page,
      pageLabel,
      reviewerId: this.state.reviewerId.trim() || undefined,
      categories: this.state.reviewCategories,
      priority: this.state.reviewPriority,
      comment: this.state.reviewComment
    };
  }

  private async write(isCurrent: () => boolean): Promise<void> {
    const currentState = this.operations.readRun();
    if (!currentState || !currentState.executionMode.canReview) {
      return;
    }
    const unitKey =
      this.state.reviewTarget !== "test"
        ? this.state.editingReviewUnitKey ?? currentState.currentUnit.unitKey
        : null;
    const page =
      this.state.reviewTarget === "task"
        ? this.state.editingReviewId
          ? this.state.editingReviewPage
          : this.state.currentReviewPage
        : null;
    const pageLabel =
      this.state.reviewTarget === "task" ? this.state.reviewPageLabel.trim() || null : null;
    const reviewId = this.state.editingReviewId;
    if (reviewId) {
      await this.operations.requests().request<ParticipantReviewResponse>(
        "Update Participant Comment",
        "PATCH",
        resolveRoutePath(productionApiRoutes.participant.updateReview, {
          testRunId: currentState.testRun.testRunId,
          reviewId
        }),
        this.commentBody(unitKey, page, pageLabel) satisfies UpdateParticipantReviewRequest
      );
      if (!isCurrent()) return;
      this.state.reviewFeedback = "Comment updated.";
    } else {
      await this.operations.requests().request<ParticipantReviewResponse>(
        "Create Participant Comment",
        "POST",
        resolveRoutePath(productionApiRoutes.participant.createReview, {
          testRunId: currentState.testRun.testRunId
        }),
        this.commentBody(unitKey, page, pageLabel) satisfies CreateParticipantReviewRequest
      );
      if (!isCurrent()) return;
      this.state.reviewFeedback = "Comment saved.";
    }
    this.operations.resetEditor();
    await this.refresh(currentState, true, isCurrent);
  }

  private async remove(reviewId: string, isCurrent: () => boolean): Promise<void> {
    const currentState = this.operations.readRun();
    if (!currentState || !currentState.executionMode.canReview) {
      return;
    }
    await this.operations.requests().request<DeleteParticipantReviewResponse>(
      "Delete Participant Comment",
      "DELETE",
      resolveRoutePath(productionApiRoutes.participant.deleteReview, {
        testRunId: currentState.testRun.testRunId,
        reviewId
      })
    );
    if (!isCurrent()) return;
    if (this.state.editingReviewId === reviewId) {
      this.operations.resetEditor();
    }
    this.state.reviewFeedback = "Comment deleted.";
    await this.refresh(currentState, true, isCurrent);
  }
}
