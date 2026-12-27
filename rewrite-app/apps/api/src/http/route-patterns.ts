import { productionApiRoutes } from "@testcenter-rewrite-app/contracts";

export const createRoutePattern = (template: string): RegExp =>
  new RegExp(
    `^${template
      .replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
      .replace(/:([A-Za-z0-9_]+)/g, "(?<$1>[^/]+)")}$`
  );

export const adminUserUpdatePattern = createRoutePattern(
  productionApiRoutes.admin.updateUser
);

export const adminUserResetPasswordPattern = createRoutePattern(
  productionApiRoutes.admin.resetPassword
);

export const adminUserAssignRolePattern = createRoutePattern(
  productionApiRoutes.admin.assignRole
);

export const adminUserRevokeRolePattern = createRoutePattern(
  productionApiRoutes.admin.revokeRole
);

export const adminSessionRevokePattern = createRoutePattern(
  productionApiRoutes.admin.revokeSession
);

export const workspaceCreatePattern = createRoutePattern(
  productionApiRoutes.workspace.createWorkspace
);

export const workspaceDirectoryCsvExportPattern = createRoutePattern(
  productionApiRoutes.workspace.exportWorkspacesCsv
);

export const workspaceActivityEventListPattern = createRoutePattern(
  productionApiRoutes.workspace.listWorkspaceActivityEvents
);

const responseCsvExportPattern = createRoutePattern(
  productionApiRoutes.workspace.exportResponseCsv
);

const originalResultArchiveExportPattern = createRoutePattern(
  productionApiRoutes.workspace.exportOriginalResultArchive
);

const logCsvExportPattern = createRoutePattern(
  productionApiRoutes.workspace.exportLogCsv
);

const reviewCsvExportPattern = createRoutePattern(
  productionApiRoutes.workspace.exportReviewCsv
);

export const resultExportRoutes = [
  ["responses.csv", responseCsvExportPattern, productionApiRoutes.workspace.exportResponseCsv],
  ["logs.csv", logCsvExportPattern, productionApiRoutes.workspace.exportLogCsv],
  ["reviews.csv", reviewCsvExportPattern, productionApiRoutes.workspace.exportReviewCsv],
  ["original-results.zip", originalResultArchiveExportPattern, productionApiRoutes.workspace.exportOriginalResultArchive]
] as const;

export const originalGroupResultsPattern = createRoutePattern(productionApiRoutes.workspace.listOriginalGroupResults);

export const originalTestSessionsPattern = createRoutePattern(productionApiRoutes.workspace.listOriginalTestSessions);

export const participantReviewListPattern = createRoutePattern(
  productionApiRoutes.participant.listReviews
);

export const participantReviewCsvExportPattern = createRoutePattern(
  productionApiRoutes.participant.exportReviewsCsv
);

export const participantReviewExportPattern = createRoutePattern(
  productionApiRoutes.participant.exportReviews
);

export const participantReviewDetailPattern = createRoutePattern(
  productionApiRoutes.participant.updateReview
);
