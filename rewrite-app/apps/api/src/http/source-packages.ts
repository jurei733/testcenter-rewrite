import type { FirstSliceServices } from "@testcenter-rewrite-app/application";
import type {
  AssembleSourcePackagesRequest,
  AssembleSourcePackagesResponse,
  CreateSourcePackageRequest,
  CreateSourcePackageResponse,
  DeleteSourcePackageRequest,
  DeleteSourcePackageResponse,
  DeleteSourcePackagesRequest,
  DeleteSourcePackagesResponse,
  GetSourcePackageDeletionReadinessResponse,
  GetSourcePackageResponse,
  ListSourcePackagesResponse,
  ReplaceSourcePackageRequest,
  ReplaceSourcePackageResponse,
  RetrySourcePackageImportRequest,
  RetrySourcePackageImportResponse
} from "@testcenter-rewrite-app/contracts";
import { isFirstSliceError } from "./application-error.js";
import { parseSourcePackageListQuery } from "./import-query.js";
import { decodeRouteGroup } from "./query.js";
import type { HttpRequest } from "./request.js";
import {
  buildAttachmentContentDisposition,
  sendAsset,
  sendCsv,
  sendError,
  sendJson
} from "./responses.js";
import {
  sourcePackageAssemblyPattern,
  sourcePackageBatchDeletePattern,
  sourcePackageCreatePattern,
  sourcePackageCsvExportPattern,
  sourcePackageDeletePattern,
  sourcePackageDeletionReadinessPattern,
  sourcePackageDetailPattern,
  sourcePackageDownloadPattern,
  sourcePackageListPattern,
  sourcePackageReplacePattern,
  sourcePackageRetryImportPattern,
  workspaceFileDownloadPattern
} from "./route-patterns.js";

type SourcePackagesRequest = HttpRequest & {
  services: Pick<FirstSliceServices, "contentIntake" | "workspaceAdminRead">;
  readRequestJsonBody: <T>() => Promise<T>;
  readSourcePackageRequestJsonBody: <T>() => Promise<T>;
};

export async function handleSourcePackagesHttp(input: SourcePackagesRequest): Promise<boolean> {
  const {
    request,
    response,
    pathname,
    url,
    services,
    readRequestJsonBody,
    readSourcePackageRequestJsonBody
  } = input;

  const sourcePackageCreateMatch = sourcePackageCreatePattern.exec(pathname);
  const sourcePackageAssemblyMatch = sourcePackageAssemblyPattern.exec(pathname);
  const sourcePackageListMatch = sourcePackageListPattern.exec(pathname);
  const sourcePackageDetailMatch = sourcePackageDetailPattern.exec(pathname);
  const workspaceFileDownloadMatch = workspaceFileDownloadPattern.exec(pathname);
  const sourcePackageDownloadMatch = workspaceFileDownloadMatch ?? sourcePackageDownloadPattern.exec(pathname);
  const sourcePackageDeletionReadinessMatch =
    sourcePackageDeletionReadinessPattern.exec(pathname);
  const sourcePackageDeleteMatch = sourcePackageDeletePattern.exec(pathname);
  const sourcePackageBatchDeleteMatch =
    sourcePackageBatchDeletePattern.exec(pathname);
  const sourcePackageReplaceMatch = sourcePackageReplacePattern.exec(pathname);
  const sourcePackageCsvExportMatch =
    sourcePackageCsvExportPattern.exec(pathname);
  const sourcePackageRetryImportMatch =
    sourcePackageRetryImportPattern.exec(pathname);
  if (request.method === "GET" && sourcePackageListMatch?.groups) {
    const tenantKey = decodeRouteGroup(sourcePackageListMatch.groups.tenantKey);
    const workspaceKey = decodeRouteGroup(
      sourcePackageListMatch.groups.workspaceKey
    );
    if (!tenantKey || !workspaceKey) {
      sendError(
        response,
        400,
        "invalid_workspace_scope",
        "tenantKey and workspaceKey are required."
      );
      return true;
    }

    const query = parseSourcePackageListQuery(url, response);
    if (!query) {
      return true;
    }

    const result = await services.workspaceAdminRead.listSourcePackages({
      tenantKey,
      workspaceKey,
      ...query
    });
    sendJson<ListSourcePackagesResponse>(response, 200, result);
    return true;
  }

  if (request.method === "GET" && sourcePackageCsvExportMatch?.groups) {
    const tenantKey = decodeRouteGroup(
      sourcePackageCsvExportMatch.groups.tenantKey
    );
    const workspaceKey = decodeRouteGroup(
      sourcePackageCsvExportMatch.groups.workspaceKey
    );
    if (!tenantKey || !workspaceKey) {
      sendError(
        response,
        400,
        "invalid_workspace_scope",
        "tenantKey and workspaceKey are required."
      );
      return true;
    }

    const query = parseSourcePackageListQuery(url, response);
    if (!query) {
      return true;
    }

    const csv = await services.workspaceAdminRead.exportSourcePackagesCsv({
      tenantKey,
      workspaceKey,
      ...query
    });
    sendCsv(response, 200, `${workspaceKey}-source-packages.csv`, csv);
    return true;
  }

  if (request.method === "GET" && sourcePackageDownloadMatch?.groups) {
    const tenantKey = decodeRouteGroup(
      sourcePackageDownloadMatch.groups.tenantKey
    );
    const workspaceKey = decodeRouteGroup(
      sourcePackageDownloadMatch.groups.workspaceKey
    );
    const sourcePackageId = decodeRouteGroup(
      sourcePackageDownloadMatch.groups.sourcePackageId
    );
    if (!tenantKey || !workspaceKey || !sourcePackageId) {
      sendError(
        response,
        400,
        "invalid_workspace_scope",
        "tenantKey, workspaceKey, and sourcePackageId are required."
      );
      return true;
    }

    const download = await services.workspaceAdminRead.downloadSourcePackage({
      tenantKey,
      workspaceKey,
      sourcePackageId
    });
    const body = Buffer.from(download.dataBase64, "base64");
    sendAsset(response, 200, download.mediaType, body, {
      "content-disposition": buildAttachmentContentDisposition(workspaceFileDownloadMatch
        ? download.fileName.split(/[\\/]/).at(-1) ?? download.fileName : download.fileName,
        Boolean(workspaceFileDownloadMatch)),
      "cache-control": "private, no-store",
      "content-length": String(body.byteLength)
    });
    return true;
  }

  if (
    request.method === "GET" &&
    sourcePackageDeletionReadinessMatch?.groups
  ) {
    const tenantKey = decodeRouteGroup(
      sourcePackageDeletionReadinessMatch.groups.tenantKey
    );
    const workspaceKey = decodeRouteGroup(
      sourcePackageDeletionReadinessMatch.groups.workspaceKey
    );
    const sourcePackageId = decodeRouteGroup(
      sourcePackageDeletionReadinessMatch.groups.sourcePackageId
    );
    if (!tenantKey || !workspaceKey || !sourcePackageId) {
      sendError(
        response,
        400,
        "invalid_workspace_scope",
        "tenantKey, workspaceKey, and sourcePackageId are required."
      );
      return true;
    }

    const deletionReadiness =
      await services.workspaceAdminRead.getSourcePackageDeletionReadiness({
        tenantKey,
        workspaceKey,
        sourcePackageId
      });
    sendJson<GetSourcePackageDeletionReadinessResponse>(response, 200, {
      deletionReadiness
    });
    return true;
  }

  if (request.method === "DELETE" && sourcePackageDeleteMatch?.groups) {
    const tenantKey = decodeRouteGroup(sourcePackageDeleteMatch.groups.tenantKey);
    const workspaceKey = decodeRouteGroup(
      sourcePackageDeleteMatch.groups.workspaceKey
    );
    const sourcePackageId = decodeRouteGroup(
      sourcePackageDeleteMatch.groups.sourcePackageId
    );
    if (!tenantKey || !workspaceKey || !sourcePackageId) {
      sendError(
        response,
        400,
        "invalid_workspace_scope",
        "tenantKey, workspaceKey, and sourcePackageId are required."
      );
      return true;
    }

    const body = await readRequestJsonBody<DeleteSourcePackageRequest>();
    const deletion = await services.contentIntake.deleteSourcePackage({
      tenantKey,
      workspaceKey,
      sourcePackageId,
      confirmation: body.confirmation
    });
    sendJson<DeleteSourcePackageResponse>(response, 200, { deletion });
    return true;
  }

  if (
    request.method === "POST" &&
    sourcePackageBatchDeleteMatch?.groups
  ) {
    const tenantKey = decodeRouteGroup(
      sourcePackageBatchDeleteMatch.groups.tenantKey
    );
    const workspaceKey = decodeRouteGroup(
      sourcePackageBatchDeleteMatch.groups.workspaceKey
    );
    if (!tenantKey || !workspaceKey) {
      sendError(
        response,
        400,
        "invalid_workspace_scope",
        "tenantKey and workspaceKey are required."
      );
      return true;
    }

    const body = await readRequestJsonBody<DeleteSourcePackagesRequest>();
    if (!Array.isArray(body.items) || body.items.length < 1 || body.items.length > 200) {
      sendError(
        response,
        400,
        "source_package_delete_batch_invalid",
        "Batch deletion requires between 1 and 200 source-package items."
      );
      return true;
    }
    const normalizedItems = body.items.map(item => ({
      sourcePackageId:
        typeof item?.sourcePackageId === "string"
          ? item.sourcePackageId.trim()
          : "",
      confirmation:
        typeof item?.confirmation === "string" ? item.confirmation : ""
    }));
    if (
      normalizedItems.some(item => !item.sourcePackageId) ||
      new Set(normalizedItems.map(item => item.sourcePackageId)).size !==
        normalizedItems.length
    ) {
      sendError(
        response,
        400,
        "source_package_delete_batch_invalid",
        "Every batch item requires a unique sourcePackageId."
      );
      return true;
    }

    const report: DeleteSourcePackagesResponse["report"] = {
      requestedCount: normalizedItems.length,
      deleted: [],
      didNotExist: [],
      notAllowed: [],
      wasUsed: [],
      errors: []
    };
    type BatchDeleteIssue =
      | DeleteSourcePackagesResponse["report"]["didNotExist"][number]
      | DeleteSourcePackagesResponse["report"]["notAllowed"][number]
      | DeleteSourcePackagesResponse["report"]["wasUsed"][number]
      | DeleteSourcePackagesResponse["report"]["errors"][number];
    const classifyIssue = (issue: BatchDeleteIssue): void => {
      if (issue.error === "source_package_not_found") {
        report.didNotExist.push(issue);
      } else if (
        issue.error === "source_package_delete_confirmation_mismatch"
      ) {
        report.notAllowed.push(issue);
      } else if (issue.error === "source_package_delete_blocked") {
        report.wasUsed.push(issue);
      } else {
        report.errors.push(issue);
      }
    };
    const selectedSourcePackageIds = new Set(
      normalizedItems.map(item => item.sourcePackageId)
    );
    const unresolvedSourcePackageIds = new Set(selectedSourcePackageIds);
    let pendingItems = [...normalizedItems];
    while (pendingItems.length > 0) {
      const deferredItems: typeof pendingItems = [];
      const deferredIssues = new Map<string, BatchDeleteIssue>();
      let deletedInRound = 0;
      for (const item of pendingItems) {
        try {
          report.deleted.push(
            await services.contentIntake.deleteSourcePackage({
              tenantKey,
              workspaceKey,
              sourcePackageId: item.sourcePackageId,
              confirmation: item.confirmation
            })
          );
          unresolvedSourcePackageIds.delete(item.sourcePackageId);
          deletedInRound += 1;
        } catch (error) {
          const issue: BatchDeleteIssue = isFirstSliceError(error)
            ? {
                sourcePackageId: item.sourcePackageId,
                fileName: item.confirmation || null,
                error: String(error.errorCode),
                message: error.message,
                ...(error.details === undefined
                  ? {}
                  : { details: error.details })
              }
            : {
                sourcePackageId: item.sourcePackageId,
                fileName: item.confirmation || null,
                error: "unexpected_error",
                message: "Source package deletion failed unexpectedly."
              };
          const blockingDependencies =
            issue.error === "source_package_delete_blocked" &&
            issue.details &&
            typeof issue.details === "object" &&
            "blockingDependencies" in issue.details &&
            Array.isArray(issue.details.blockingDependencies)
              ? issue.details.blockingDependencies
              : [];
          const waitsForSelectedReferences =
            blockingDependencies.length > 0 &&
            blockingDependencies.every(
              blocker =>
                blocker &&
                typeof blocker === "object" &&
                "dependencyType" in blocker &&
                blocker.dependencyType ===
                  "workspace_source_package_reference" &&
                "dependencyId" in blocker &&
                typeof blocker.dependencyId === "string" &&
                blocker.dependencyId !== item.sourcePackageId &&
                selectedSourcePackageIds.has(blocker.dependencyId) &&
                unresolvedSourcePackageIds.has(blocker.dependencyId)
            );
          if (waitsForSelectedReferences) {
            deferredItems.push(item);
            deferredIssues.set(item.sourcePackageId, issue);
            continue;
          }
          unresolvedSourcePackageIds.delete(item.sourcePackageId);
          classifyIssue(issue);
        }
      }
      if (deferredItems.length === 0) {
        break;
      }
      if (deletedInRound === 0) {
        for (const item of deferredItems) {
          unresolvedSourcePackageIds.delete(item.sourcePackageId);
          const issue = deferredIssues.get(item.sourcePackageId);
          if (issue) {
            classifyIssue(issue);
          }
        }
        break;
      }
      pendingItems = deferredItems;
    }
    const selectionOrder = new Map(
      normalizedItems.map((item, index) => [item.sourcePackageId, index])
    );
    const sortBySelection = <T extends { sourcePackageId: string }>(
      items: T[]
    ): void => {
      items.sort(
        (left, right) =>
          (selectionOrder.get(left.sourcePackageId) ?? Number.MAX_SAFE_INTEGER) -
          (selectionOrder.get(right.sourcePackageId) ?? Number.MAX_SAFE_INTEGER)
      );
    };
    sortBySelection(report.deleted);
    sortBySelection(report.didNotExist);
    sortBySelection(report.notAllowed);
    sortBySelection(report.wasUsed);
    sortBySelection(report.errors);
    sendJson<DeleteSourcePackagesResponse>(response, 200, { report });
    return true;
  }

  if (request.method === "POST" && sourcePackageReplaceMatch?.groups) {
    const tenantKey = decodeRouteGroup(sourcePackageReplaceMatch.groups.tenantKey);
    const workspaceKey = decodeRouteGroup(
      sourcePackageReplaceMatch.groups.workspaceKey
    );
    const sourcePackageId = decodeRouteGroup(
      sourcePackageReplaceMatch.groups.sourcePackageId
    );
    if (!tenantKey || !workspaceKey || !sourcePackageId) {
      sendError(
        response,
        400,
        "invalid_workspace_scope",
        "tenantKey, workspaceKey, and sourcePackageId are required."
      );
      return true;
    }

    const body =
      await readSourcePackageRequestJsonBody<ReplaceSourcePackageRequest>();
    const replacement = await services.contentIntake.replaceSourcePackage({
      tenantKey,
      workspaceKey,
      sourcePackageId,
      fileName: body.fileName,
      mediaType: body.mediaType,
      contentStructure: body.contentStructure,
      sourceDocument: body.sourceDocument
    });
    sendJson<ReplaceSourcePackageResponse>(response, 201, replacement);
    return true;
  }

  if (request.method === "GET" && sourcePackageDetailMatch?.groups) {
    const tenantKey = decodeRouteGroup(sourcePackageDetailMatch.groups.tenantKey);
    const workspaceKey = decodeRouteGroup(
      sourcePackageDetailMatch.groups.workspaceKey
    );
    const sourcePackageId = decodeRouteGroup(
      sourcePackageDetailMatch.groups.sourcePackageId
    );
    if (!tenantKey || !workspaceKey || !sourcePackageId) {
      sendError(
        response,
        400,
        "invalid_workspace_scope",
        "tenantKey, workspaceKey, and sourcePackageId are required."
      );
      return true;
    }

    const sourcePackageDetail =
      await services.workspaceAdminRead.getSourcePackageDetail({
        tenantKey,
        workspaceKey,
        sourcePackageId
      });
    sendJson<GetSourcePackageResponse>(response, 200, { sourcePackageDetail });
    return true;
  }

  if (request.method === "POST" && sourcePackageRetryImportMatch?.groups) {
    const tenantKey = decodeRouteGroup(sourcePackageRetryImportMatch.groups.tenantKey);
    const workspaceKey = decodeRouteGroup(
      sourcePackageRetryImportMatch.groups.workspaceKey
    );
    const sourcePackageId = decodeRouteGroup(
      sourcePackageRetryImportMatch.groups.sourcePackageId
    );
    if (!tenantKey || !workspaceKey || !sourcePackageId) {
      sendError(
        response,
        400,
        "invalid_workspace_scope",
        "tenantKey, workspaceKey, and sourcePackageId are required."
      );
      return true;
    }

    const body =
      await readSourcePackageRequestJsonBody<RetrySourcePackageImportRequest>();
    const result = await services.contentIntake.retrySourcePackageImport({
      tenantKey,
      workspaceKey,
      sourcePackageId,
      fileName: body.fileName,
      mediaType: body.mediaType,
      contentStructure: body.contentStructure,
      sourceDocument: body.sourceDocument
    });
    sendJson<RetrySourcePackageImportResponse>(response, 200, result);
    return true;
  }

  if (request.method === "POST" && sourcePackageCreateMatch?.groups) {
    const tenantKey = decodeRouteGroup(sourcePackageCreateMatch.groups.tenantKey);
    const workspaceKey = decodeRouteGroup(
      sourcePackageCreateMatch.groups.workspaceKey
    );
    if (!tenantKey || !workspaceKey) {
      sendError(
        response,
        400,
        "invalid_workspace_scope",
        "tenantKey and workspaceKey are required."
      );
      return true;
    }

    const body =
      await readSourcePackageRequestJsonBody<CreateSourcePackageRequest>();
    const sourcePackage = await services.contentIntake.createSourcePackage({
      tenantKey,
      workspaceKey,
      fileName: body.fileName,
      mediaType: body.mediaType,
      contentStructure: body.contentStructure,
      sourceDocument: body.sourceDocument
    });
    sendJson<CreateSourcePackageResponse>(response, 201, { sourcePackage });
    return true;
  }

  if (request.method === "POST" && sourcePackageAssemblyMatch?.groups) {
    const tenantKey = decodeRouteGroup(sourcePackageAssemblyMatch.groups.tenantKey);
    const workspaceKey = decodeRouteGroup(
      sourcePackageAssemblyMatch.groups.workspaceKey
    );
    if (!tenantKey || !workspaceKey) {
      sendError(
        response,
        400,
        "invalid_workspace_scope",
        "tenantKey and workspaceKey are required."
      );
      return true;
    }

    const body = await readRequestJsonBody<AssembleSourcePackagesRequest>();
    const result = await services.contentIntake.assembleSourcePackages({
      tenantKey,
      workspaceKey,
      fileName: body.fileName,
      sourcePackageIds: body.sourcePackageIds
    });
    sendJson<AssembleSourcePackagesResponse>(response, 201, result);
    return true;
  }
  return false;
}
