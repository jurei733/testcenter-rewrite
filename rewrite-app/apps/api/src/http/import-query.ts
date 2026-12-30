import type {
  ContentReleaseListQuery,
  ImportJobListQuery,
  SourcePackageListQuery
} from "@testcenter-rewrite-app/contracts";
import {
  contentReleaseStatuses,
  importJobStatuses,
  sourcePackageStatuses,
  workspaceFileTypes
} from "@testcenter-rewrite-app/domain";
import type {
  ContentReleaseStatus,
  ImportJobStatus,
  SourcePackageStatus,
  WorkspaceFileType
} from "@testcenter-rewrite-app/domain";
import type { ServerResponse } from "node:http";
import { URL } from "node:url";
import { parseOperatorReadLimit, readOptionalQueryValue } from "./query.js";
import { sendError } from "./responses.js";

export const parseSourcePackageListQuery = (
  url: URL,
  response: ServerResponse
): SourcePackageListQuery | null => {
  const status = readOptionalQueryValue(url, "status");
  if (status && !sourcePackageStatuses.includes(status as SourcePackageStatus)) {
    sendError(
      response,
      400,
      "source_package_status_invalid",
      `Source package status '${status}' is not supported.`
    );
    return null;
  }

  const latestImportStatus = readOptionalQueryValue(url, "latestImportStatus");
  if (
    latestImportStatus &&
    !importJobStatuses.includes(latestImportStatus as ImportJobStatus)
  ) {
    sendError(
      response,
      400,
      "source_package_latest_import_status_invalid",
      `Latest import status '${latestImportStatus}' is not supported.`
    );
    return null;
  }

  const fileType = readOptionalQueryValue(url, "fileType");
  if (fileType && !workspaceFileTypes.includes(fileType as WorkspaceFileType)) {
    sendError(
      response,
      400,
      "source_package_file_type_invalid",
      `Workspace file type '${fileType}' is not supported.`
    );
    return null;
  }

  const sortBy = readOptionalQueryValue(url, "sortBy");
  if (sortBy && !["fileName", "fileSize", "uploadedAt"].includes(sortBy)) {
    sendError(
      response,
      400,
      "source_package_sort_field_invalid",
      `Source package sort field '${sortBy}' is not supported.`
    );
    return null;
  }

  const sortDirection = readOptionalQueryValue(url, "sortDirection");
  if (sortDirection && !["asc", "desc"].includes(sortDirection)) {
    sendError(
      response,
      400,
      "source_package_sort_direction_invalid",
      `Source package sort direction '${sortDirection}' is not supported.`
    );
    return null;
  }

  const limit = parseOperatorReadLimit(
    url,
    response,
    "source_package_limit_invalid",
    "Source package limit must be an integer between 1 and 500."
  );
  if (!limit.ok) {
    return null;
  }

  return {
    status: status as SourcePackageStatus | undefined,
    fileType: fileType as WorkspaceFileType | undefined,
    mediaType: readOptionalQueryValue(url, "mediaType"),
    fileName: readOptionalQueryValue(url, "fileName"),
    latestImportStatus: latestImportStatus as ImportJobStatus | undefined,
    sortBy: sortBy as "fileName" | "fileSize" | "uploadedAt" | undefined,
    sortDirection: sortDirection as "asc" | "desc" | undefined,
    limit: limit.limit
  };
};

export const parseImportJobListQuery = (
  url: URL,
  response: ServerResponse
): ImportJobListQuery | null => {
  const status = readOptionalQueryValue(url, "status");
  if (status && !importJobStatuses.includes(status as ImportJobStatus)) {
    sendError(
      response,
      400,
      "import_job_status_invalid",
      `Import job status '${status}' is not supported.`
    );
    return null;
  }

  const limit = parseOperatorReadLimit(
    url,
    response,
    "import_job_limit_invalid",
    "Import job limit must be an integer between 1 and 500."
  );
  if (!limit.ok) {
    return null;
  }

  return {
    status: status as ImportJobStatus | undefined,
    sourcePackageId: readOptionalQueryValue(url, "sourcePackageId"),
    limit: limit.limit
  };
};

export const parseContentReleaseListQuery = (
  url: URL,
  response: ServerResponse
): ContentReleaseListQuery | null => {
  const status = readOptionalQueryValue(url, "status");
  if (status && !contentReleaseStatuses.includes(status as ContentReleaseStatus)) {
    sendError(
      response,
      400,
      "content_release_status_invalid",
      `Content release status '${status}' is not supported.`
    );
    return null;
  }

  const limit = parseOperatorReadLimit(
    url,
    response,
    "content_release_limit_invalid",
    "Content release limit must be an integer between 1 and 500."
  );
  if (!limit.ok) {
    return null;
  }

  return {
    status: status as ContentReleaseStatus | undefined,
    importJobId: readOptionalQueryValue(url, "importJobId"),
    sourcePackageId: readOptionalQueryValue(url, "sourcePackageId"),
    limit: limit.limit
  };
};
