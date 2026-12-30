import type { FirstSliceServices } from "@testcenter-rewrite-app/application";
import type {
  CreateReviewRequest,
  DeleteReviewResponse,
  ListReviewsResponse,
  ReviewResponse,
  UpdateReviewRequest
} from "@testcenter-rewrite-app/contracts";
import { decodeRouteGroup } from "./query.js";
import type { HttpRequest } from "./request.js";
import { sendError, sendJson } from "./responses.js";
import { parseWorkspaceReviewListQuery } from "./result-query.js";

type WorkspaceReviewsRequest = HttpRequest & {
  services: { workspaceReview: Pick<FirstSliceServices["workspaceReview"],
    | "createReview"
    | "deleteReview"
    | "listReviews"
    | "updateReview"
  > };
  readRequestJsonBody: <T>() => Promise<T>;
  requestUserAgent: string | null;
  reviewListMatch: RegExpExecArray | null;
  reviewDetailMatch: RegExpExecArray | null;
};

export async function handleWorkspaceReviewsHttp(input: WorkspaceReviewsRequest): Promise<boolean> {
  const {
    request,
    response,
    url,
    services,
    readRequestJsonBody,
    requestUserAgent,
    reviewListMatch,
    reviewDetailMatch
  } = input;

  if (request.method === "GET" && reviewListMatch?.groups) {
    const tenantKey = decodeRouteGroup(reviewListMatch.groups.tenantKey);
    const workspaceKey = decodeRouteGroup(reviewListMatch.groups.workspaceKey);
    if (!tenantKey || !workspaceKey) {
      sendError(
        response,
        400,
        "invalid_workspace_scope",
        "tenantKey and workspaceKey are required."
      );
      return true;
    }

    const query = parseWorkspaceReviewListQuery(url, response);
    if (!query) {
      return true;
    }

    const items = await services.workspaceReview.listReviews({
      tenantKey,
      workspaceKey,
      ...query
    });
    sendJson<ListReviewsResponse>(response, 200, { items });
    return true;
  }

  if (request.method === "POST" && reviewListMatch?.groups) {
    const tenantKey = decodeRouteGroup(reviewListMatch.groups.tenantKey);
    const workspaceKey = decodeRouteGroup(reviewListMatch.groups.workspaceKey);
    if (!tenantKey || !workspaceKey) {
      sendError(
        response,
        400,
        "invalid_workspace_scope",
        "tenantKey and workspaceKey are required."
      );
      return true;
    }

    const body = await readRequestJsonBody<CreateReviewRequest>();
    const item = await services.workspaceReview.createReview({
      tenantKey,
      workspaceKey,
      participantSessionId: body.participantSessionId,
      testRunId: body.testRunId,
      unitKey: body.unitKey,
      page: body.page,
      pageLabel: body.pageLabel,
      reviewerId: body.reviewerId,
      category: body.category,
      categories: body.categories,
      priority: body.priority,
      comment: body.comment,
      userAgent: requestUserAgent
    });
    sendJson<ReviewResponse>(response, 201, { item });
    return true;
  }

  if (request.method === "PATCH" && reviewDetailMatch?.groups) {
    const tenantKey = decodeRouteGroup(reviewDetailMatch.groups.tenantKey);
    const workspaceKey = decodeRouteGroup(reviewDetailMatch.groups.workspaceKey);
    const reviewId = decodeRouteGroup(reviewDetailMatch.groups.reviewId);
    if (!tenantKey || !workspaceKey || !reviewId) {
      sendError(
        response,
        400,
        "invalid_review_scope",
        "tenantKey, workspaceKey, and reviewId are required."
      );
      return true;
    }

    const body = await readRequestJsonBody<UpdateReviewRequest>();
    const item = await services.workspaceReview.updateReview({
      tenantKey,
      workspaceKey,
      reviewId,
      unitKey: body.unitKey,
      page: body.page,
      pageLabel: body.pageLabel,
      reviewerId: body.reviewerId,
      category: body.category,
      categories: body.categories,
      priority: body.priority,
      comment: body.comment
    });
    sendJson<ReviewResponse>(response, 200, { item });
    return true;
  }

  if (request.method === "DELETE" && reviewDetailMatch?.groups) {
    const tenantKey = decodeRouteGroup(reviewDetailMatch.groups.tenantKey);
    const workspaceKey = decodeRouteGroup(reviewDetailMatch.groups.workspaceKey);
    const reviewId = decodeRouteGroup(reviewDetailMatch.groups.reviewId);
    if (!tenantKey || !workspaceKey || !reviewId) {
      sendError(
        response,
        400,
        "invalid_review_scope",
        "tenantKey, workspaceKey, and reviewId are required."
      );
      return true;
    }

    const deletedReviewId = await services.workspaceReview.deleteReview({
      tenantKey,
      workspaceKey,
      reviewId
    });
    sendJson<DeleteReviewResponse>(response, 200, { deletedReviewId });
    return true;
  }
  return false;
}
