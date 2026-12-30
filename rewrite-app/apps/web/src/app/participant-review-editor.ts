import { parseVeronaUnitResponse } from "@testcenter-rewrite-app/contracts";
import type { WorkspaceReview } from "@testcenter-rewrite-app/domain";

export interface ReviewDraft {
  editingReviewId: string;
  editingReviewUnitKey: string | null;
  editingReviewPage: number | null;
  reviewTarget: "unit" | "test" | "task";
  reviewPageLabel: string;
  reviewerId: string;
  reviewPriority: 0 | 1 | 2 | 3;
  reviewCategories: string[];
  reviewComment: string;
  reviewFeedback: string;
}

export function beginReviewEdit(editor: ReviewDraft, review: WorkspaceReview): void {
  editor.editingReviewId = review.reviewId;
  editor.editingReviewUnitKey = review.unitKey;
  editor.editingReviewPage = review.page;
  editor.reviewTarget = review.unitKey
    ? review.page != null || review.pageLabel
      ? "task"
      : "unit"
    : "test";
  editor.reviewPageLabel = review.pageLabel ?? "";
  editor.reviewerId = review.reviewerId;
  editor.reviewPriority = review.priority ?? 0;
  editor.reviewCategories = [...(review.categories ?? [])];
  editor.reviewComment = review.comment;
  editor.reviewFeedback = `Editing comment from ${review.reviewerId}.`;
}

export function resetReviewEditor(editor: ReviewDraft): void {
  editor.editingReviewId = "";
  editor.editingReviewUnitKey = null;
  editor.editingReviewPage = null;
  editor.reviewTarget = "unit";
  editor.reviewPageLabel = "";
  editor.reviewerId = "";
  editor.reviewPriority = 0;
  editor.reviewCategories = [];
  editor.reviewComment = "";
}

export function reviewTargetLabel(review: WorkspaceReview): string {
  if (!review.unitKey) {
    return "Whole test";
  }
  if (review.page != null || review.pageLabel) {
    const pageReference = [
      review.page == null ? "" : `Page ${review.page}`,
      review.pageLabel ?? ""
    ].filter(Boolean).join(" · ");
    return `Task · ${review.unitKey}${pageReference ? ` · ${pageReference}` : ""}`;
  }
  return `Unit · ${review.unitKey}`;
}

export function currentReviewPage(response: string): number | null {
  const currentPage = parseVeronaUnitResponse(response)?.playerState?.currentPage;
  if (
    typeof currentPage === "number" &&
    Number.isInteger(currentPage) &&
    currentPage >= 0
  ) {
    return currentPage;
  }
  if (
    typeof currentPage === "string" &&
    currentPage.trim() &&
    Number.isInteger(Number(currentPage)) &&
    Number(currentPage) >= 0
  ) {
    return Number(currentPage);
  }
  return null;
}

export function currentReviewPageReference(response: string): string {
  const currentPage = parseVeronaUnitResponse(response)?.playerState?.currentPage;
  return currentPage === undefined ? "Player page unavailable" : `Player page ${currentPage}`;
}

export function reviewCategoriesLabel(review: WorkspaceReview): string {
  const categories = review.categories?.length
    ? review.categories
    : review.category
        .split(/[\s,]+/)
        .map(category => category.trim())
        .filter(Boolean);
  return categories.length > 0 ? categories.join(", ") : "No category";
}

export function reviewBrowserLabel(review: WorkspaceReview): string {
  if (!review.userAgent) {
    return "unavailable";
  }
  return review.userAgent.length > 80
    ? `${review.userAgent.slice(0, 77)}...`
    : review.userAgent;
}

export function setReviewCategory(
  editor: Pick<ReviewDraft, "reviewCategories">,
  category: string,
  selected: boolean
): void {
  editor.reviewCategories = selected
    ? Array.from(new Set([...editor.reviewCategories, category]))
    : editor.reviewCategories.filter(candidate => candidate !== category);
}
