import type { WorkspaceReview } from "@testcenter-rewrite-app/domain";
import { FirstSliceError } from "./first-slice-error.js";

export const normalizeReviewText = (
  value: unknown,
  fieldName: string,
  errorCode: string
): string => {
  if (typeof value !== "string" || value.trim() === "") {
    throw new FirstSliceError(
      400,
      errorCode,
      `${fieldName} is required.`
    );
  }

  return value.trim();
};

const parseReviewCategoryText = (value: string): string[] =>
  Array.from(
    new Set(
      value
        .split(/[\s,]+/)
        .map(category => category.trim().toLowerCase())
        .filter(Boolean)
    )
  );

export const normalizeReviewCategories = (
  categories: unknown,
  legacyCategory: unknown
): string[] => {
  const values =
    categories === undefined
      ? typeof legacyCategory === "string"
        ? parseReviewCategoryText(legacyCategory)
        : []
      : Array.isArray(categories)
        ? categories
        : null;
  if (!values) {
    throw new FirstSliceError(
      400,
      "review_categories_invalid",
      "categories must be an array when provided."
    );
  }
  if (values.some(value => typeof value !== "string")) {
    throw new FirstSliceError(
      400,
      "review_categories_invalid",
      "Every review category must be a string."
    );
  }
  const normalized = Array.from(
    new Set(
      values.map(value => String(value).trim().toLowerCase())
    )
  ).filter(Boolean);
  if (
    normalized.length > 10 ||
    normalized.some(category => category.length > 64)
  ) {
    throw new FirstSliceError(
      400,
      "review_categories_invalid",
      "At most 10 categories with up to 64 characters each are allowed."
    );
  }
  return normalized;
};

export const normalizeReviewPriority = (value: unknown): 0 | 1 | 2 | 3 => {
  const priority = value === undefined ? 0 : value;
  if (
    typeof priority !== "number" ||
    !Number.isInteger(priority) ||
    priority < 0 ||
    priority > 3
  ) {
    throw new FirstSliceError(
      400,
      "review_priority_invalid",
      "priority must be one of 0, 1, 2, or 3."
    );
  }
  return priority as 0 | 1 | 2 | 3;
};

export const normalizeWorkspaceReview = (review: WorkspaceReview): WorkspaceReview => {
  const categories = Array.isArray(review.categories)
    ? Array.from(
        new Set(
          review.categories
            .filter(category => typeof category === "string")
            .map(category => category.trim().toLowerCase())
            .filter(Boolean)
        )
      )
    : parseReviewCategoryText(String(review.category ?? ""));
  const priority = Number(review.priority);
  return {
    ...review,
    originalUnitId:
      typeof review.originalUnitId === "string" && review.originalUnitId.trim()
        ? review.originalUnitId.trim()
        : null,
    page:
      review.page !== null &&
      review.page !== undefined &&
      Number.isInteger(Number(review.page)) &&
      Number(review.page) >= 0
        ? Number(review.page)
        : null,
    pageLabel:
      typeof review.pageLabel === "string" && review.pageLabel.trim()
        ? review.pageLabel.trim()
        : null,
    userAgent:
      typeof review.userAgent === "string" && review.userAgent.trim()
        ? review.userAgent.trim()
        : null,
    category: categories.join(" "),
    categories,
    priority:
      Number.isInteger(priority) && priority >= 0 && priority <= 3
        ? (priority as 0 | 1 | 2 | 3)
        : 0
  };
};

export const normalizeReviewUserAgent = (value: unknown): string | null =>
  typeof value === "string" && value.trim()
    ? value.trim().slice(0, 1024)
    : null;

export const normalizeOptionalUnitKey = (value: unknown): string | null => {
  if (value === undefined || value === null) {
    return null;
  }

  if (typeof value !== "string") {
    throw new FirstSliceError(
      400,
      "review_unit_key_invalid",
      "unitKey must be a string when provided."
    );
  }

  return value.trim() || null;
};

export const normalizeOptionalReviewPage = (value: unknown): number | null => {
  if (value === undefined || value === null) {
    return null;
  }
  if (
    typeof value !== "number" ||
    !Number.isInteger(value) ||
    value < 0 ||
    value > 100_000
  ) {
    throw new FirstSliceError(
      400,
      "review_page_invalid",
      "page must be a non-negative integer when provided."
    );
  }
  return value;
};

export const normalizeOptionalReviewPageLabel = (value: unknown): string | null => {
  if (value === undefined || value === null) {
    return null;
  }
  if (typeof value !== "string" || value.trim().length > 256) {
    throw new FirstSliceError(
      400,
      "review_page_label_invalid",
      "pageLabel must be a string with up to 256 characters when provided."
    );
  }
  return value.trim() || null;
};
