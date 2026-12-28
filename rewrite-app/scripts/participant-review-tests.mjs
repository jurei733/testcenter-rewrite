import assert from "node:assert/strict";
import { test } from "node:test";
import { loadWebModule } from "./test-web-module.mjs";

const editor = await loadWebModule(new URL("../apps/web/src/app/", import.meta.url), "participant-review-editor");

test("editing a participant review keeps page zero and changes a local copy of the categories", () => {
  const draft = {};
  const review = {
    reviewId: "review", reviewerId: "reader", categories: ["content"], comment: "note",
    unitKey: "page", page: 0, pageLabel: "", priority: 2
  };
  editor.beginReviewEdit(draft, review);
  assert.equal(draft.reviewTarget, "task");
  assert.equal(draft.editingReviewPage, 0);
  assert.equal(draft.reviewPriority, 2);
  assert.notEqual(draft.reviewCategories, review.categories);
  editor.setReviewCategory(draft, "tech", true);
  editor.setReviewCategory(draft, "tech", true);
  editor.setReviewCategory(draft, "content", false);
  assert.deepEqual(draft.reviewCategories, ["tech"]);
  assert.deepEqual(review.categories, ["content"]);
  assert.equal(editor.reviewTargetLabel(review), "Task · page · Page 0");
  editor.resetReviewEditor(draft);
  assert.equal(draft.reviewComment, "");
  assert.equal(draft.editingReviewPage, null);
  assert.deepEqual(draft.reviewCategories, []);
});

test("whole-test and unit comments retain their labels and optional values", () => {
  const note = { reviewId: "test", reviewerId: "reader", comment: "note", unitKey: null };
  const draft = {};
  editor.beginReviewEdit(draft, note);
  assert.equal(draft.reviewTarget, "test");
  assert.equal(draft.reviewPriority, 0);
  assert.equal(editor.reviewTargetLabel(note), "Whole test");
  editor.beginReviewEdit(draft, { ...note, unitKey: "A" });
  assert.equal(draft.reviewTarget, "unit");
  assert.equal(editor.reviewTargetLabel({ unitKey: "A" }), "Unit · A");
  assert.equal(editor.reviewCategoriesLabel({ category: "code, tech" }), "code, tech");
});
