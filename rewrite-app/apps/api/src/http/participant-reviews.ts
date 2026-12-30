import type { FirstSliceServices } from "@testcenter-rewrite-app/application";
import { selectOriginalReportFormat } from "@testcenter-rewrite-app/contracts";
import type {
  CreateParticipantReviewRequest,
  DeleteParticipantReviewResponse,
  ListParticipantReviewsResponse,
  ParticipantReviewResponse,
  UpdateParticipantReviewRequest
} from "@testcenter-rewrite-app/contracts";
import { decodeRouteGroup } from "./query.js";
import type { HttpRequest } from "./request.js";
import { endResponse, securityHeaders, sendAsset, sendCsv, sendError, sendJson } from "./responses.js";
import {
  participantReviewCsvExportPattern,
  participantReviewDetailPattern,
  participantReviewExportPattern,
  participantReviewListPattern
} from "./route-patterns.js";

type ParticipantReviewsRequest = HttpRequest & {
  services: { participantRuntime: Pick<FirstSliceServices["participantRuntime"],
    | "createReview"
    | "deleteReview"
    | "exportReviews"
    | "listReviews"
    | "updateReview"
  > };
  readRequestJsonBody: <T>() => Promise<T>;
  requestUserAgent: string | null;
};

export async function handleParticipantReviewsHttp(input: ParticipantReviewsRequest): Promise<boolean> {
  const {
    request,
    response,
    pathname,
    services,
    readRequestJsonBody,
    requestUserAgent
  } = input;

  const participantReviewListMatch =
    participantReviewListPattern.exec(pathname);
  const participantReviewCsvExportMatch =
    participantReviewCsvExportPattern.exec(pathname);
  const participantReviewExportMatch = participantReviewExportPattern.exec(pathname);
  if (
    request.method === "GET" &&
    (participantReviewCsvExportMatch?.groups || participantReviewExportMatch?.groups)
  ) {
    const participantSessionId = decodeRouteGroup(
      (participantReviewCsvExportMatch?.groups ?? participantReviewExportMatch?.groups)?.participantSessionId
    );
    if (!participantSessionId) {
      sendError(
        response,
        400,
        "invalid_participant_session_id",
        "participantSessionId is required."
      );
      return true;
    }
    const format = participantReviewCsvExportMatch?.groups ? "csv" :
      selectOriginalReportFormat(request.headers.accept, "csv");
    const report = await services.participantRuntime.exportReviews({
      participantSessionId, format
    });
    if (report === null) {
      response.writeHead(204, {
        ...securityHeaders,
        "cache-control": "private, no-store",
        "content-length": "0"
      });
      endResponse(response);
      return true;
    }
    if (format === "json") {
      sendAsset(response, 200, "application/json; charset=utf-8", Buffer.from(report, "utf8"), {
        "cache-control": "private, no-store"
      });
    } else {
      sendCsv(response, 200, "testcenter-reviews.csv", report);
    }
    return true;
  }
  if (request.method === "GET" && participantReviewListMatch?.groups) {
    const testRunId = decodeRouteGroup(
      participantReviewListMatch.groups.testRunId
    );
    if (!testRunId) {
      sendError(response, 400, "invalid_test_run_id", "testRunId is required.");
      return true;
    }
    const items = await services.participantRuntime.listReviews({ testRunId });
    sendJson<ListParticipantReviewsResponse>(response, 200, { items });
    return true;
  }

  if (request.method === "POST" && participantReviewListMatch?.groups) {
    const testRunId = decodeRouteGroup(
      participantReviewListMatch.groups.testRunId
    );
    if (!testRunId) {
      sendError(response, 400, "invalid_test_run_id", "testRunId is required.");
      return true;
    }
    const body =
      await readRequestJsonBody<CreateParticipantReviewRequest>();
    const review = await services.participantRuntime.createReview({
      testRunId,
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
    sendJson<ParticipantReviewResponse>(response, 201, { review });
    return true;
  }

  const participantReviewDetailMatch =
    participantReviewDetailPattern.exec(pathname);
  if (
    (request.method === "PATCH" || request.method === "DELETE") &&
    participantReviewDetailMatch?.groups
  ) {
    const testRunId = decodeRouteGroup(
      participantReviewDetailMatch.groups.testRunId
    );
    const reviewId = decodeRouteGroup(
      participantReviewDetailMatch.groups.reviewId
    );
    if (!testRunId || !reviewId) {
      sendError(
        response,
        400,
        "invalid_participant_review_scope",
        "testRunId and reviewId are required."
      );
      return true;
    }
    if (request.method === "DELETE") {
      const deletedReviewId =
        await services.participantRuntime.deleteReview({
          testRunId,
          reviewId
        });
      sendJson<DeleteParticipantReviewResponse>(response, 200, {
        deletedReviewId
      });
      return true;
    }
    const body =
      await readRequestJsonBody<UpdateParticipantReviewRequest>();
    const review = await services.participantRuntime.updateReview({
      testRunId,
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
    sendJson<ParticipantReviewResponse>(response, 200, { review });
    return true;
  }
  return false;
}
