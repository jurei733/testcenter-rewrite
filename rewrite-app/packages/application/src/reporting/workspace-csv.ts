import type {
  WorkspaceContentReleaseListItem,
  WorkspaceImportJobListItem,
  WorkspaceOverview,
  WorkspaceSourcePackageListItem
} from "@testcenter-rewrite-app/domain";
import { escapeCsvCell } from "../csv-escape.js";

export const formatSourcePackagesCsv = (input: {
  tenantKey: string;
  workspaceKey: string;
  items: WorkspaceSourcePackageListItem[];
}): string => {
  const header = [
    "tenantKey",
    "workspaceKey",
    "sourcePackageId",
    "fileName",
    "fileType",
    "mediaType",
    "status",
    "uploadedAt",
    "bookletCount",
    "unitCount",
    "hasSourceDocument",
    "fileSizeBytes",
    "downloadAvailable",
    "importJobCount",
    "contentReleaseCount",
    "canDelete",
    "blockingDependencyCount",
    "latestImportJobId",
    "latestImportStatus",
    "latestImportCreatedAt",
    "latestImportFinishedAt",
    "latestImportDiagnosticCount"
  ];

  return [
    header.join(","),
    ...input.items.map(item => {
      const sourcePackage = item.sourcePackage;
      const bookletEntries = sourcePackage.contentStructure?.bookletEntries ?? [];
      const unitCount = bookletEntries.reduce(
        (total, booklet) => total + booklet.unitEntries.length,
        0
      );

      return [
        input.tenantKey,
        input.workspaceKey,
        sourcePackage.sourcePackageId,
        sourcePackage.fileName,
        item.fileType,
        sourcePackage.mediaType,
        sourcePackage.status,
        sourcePackage.uploadedAt,
        String(bookletEntries.length),
        String(unitCount),
        String(item.downloadAvailable),
        item.fileSizeBytes === null ? "" : String(item.fileSizeBytes),
        String(item.downloadAvailable),
        String(item.importJobCount),
        String(item.contentReleaseCount),
        String(item.canDelete),
        String(item.blockingDependencyCount),
        item.latestImportJob?.importJobId ?? "",
        item.latestImportJob?.status ?? "",
        item.latestImportJob?.createdAt ?? "",
        item.latestImportJob?.finishedAt ?? "",
        String(item.latestImportJob?.diagnostics.length ?? 0)
      ]
        .map(escapeCsvCell)
        .join(",");
    })
  ].join("\n") + "\n";
};

export const formatWorkspaceOverviewCsv = (input: {
  tenantKey: string;
  workspaceKey: string;
  overview: WorkspaceOverview;
}): string => {
  const header = [
    "tenantKey",
    "workspaceKey",
    "tenantDisplayName",
    "workspaceDisplayName",
    "sourcePackageCount",
    "importJobCount",
    "contentReleaseCount",
    "activeContentReleaseId",
    "latestImportJobAt",
    "participantSessionCount",
    "openTestRunCount"
  ];

  return [
    header.join(","),
    [
      input.tenantKey,
      input.workspaceKey,
      input.overview.tenant.displayName,
      input.overview.workspace.displayName,
      String(input.overview.sourcePackageCount),
      String(input.overview.importJobCount),
      String(input.overview.contentReleaseCount),
      input.overview.activeContentReleaseId ?? "",
      input.overview.latestImportJobAt ?? "",
      String(input.overview.participantSessionCount),
      String(input.overview.openTestRunCount)
    ]
      .map(escapeCsvCell)
      .join(",")
  ].join("\n") + "\n";
};

export const formatImportJobsCsv = (input: {
  tenantKey: string;
  workspaceKey: string;
  items: WorkspaceImportJobListItem[];
}): string => {
  const header = [
    "tenantKey",
    "workspaceKey",
    "importJobId",
    "sourcePackageId",
    "sourceFileName",
    "sourceMediaType",
    "status",
    "createdAt",
    "finishedAt",
    "diagnosticCount",
    "diagnosticSeverities",
    "diagnosticCodes",
    "diagnosticMessages"
  ];

  return [
    header.join(","),
    ...input.items.map(item =>
      [
        input.tenantKey,
        input.workspaceKey,
        item.importJob.importJobId,
        item.importJob.sourcePackageId,
        item.sourcePackage?.fileName ?? "",
        item.sourcePackage?.mediaType ?? "",
        item.importJob.status,
        item.importJob.createdAt,
        item.importJob.finishedAt ?? "",
        String(item.importJob.diagnostics.length),
        item.importJob.diagnostics.map(diagnostic => diagnostic.severity).join("|"),
        item.importJob.diagnostics.map(diagnostic => diagnostic.code).join("|"),
        item.importJob.diagnostics.map(diagnostic => diagnostic.message).join("|")
      ]
        .map(escapeCsvCell)
        .join(",")
    )
  ].join("\n") + "\n";
};

export const formatContentReleasesCsv = (input: {
  tenantKey: string;
  workspaceKey: string;
  items: WorkspaceContentReleaseListItem[];
}): string => {
  const header = [
    "tenantKey",
    "workspaceKey",
    "contentReleaseId",
    "releaseLabel",
    "status",
    "createdAt",
    "activatedAt",
    "importJobId",
    "importJobStatus",
    "sourcePackageId",
    "sourceFileName",
    "sourceMediaType",
    "bookletCount",
    "unitCount",
    "participantSessionCount",
    "openTestRunCount"
  ];

  return [
    header.join(","),
    ...input.items.map(item => {
      const { bookletCount, unitCount } = item.contentRelease;

      return [
        input.tenantKey,
        input.workspaceKey,
        item.contentRelease.contentReleaseId,
        item.contentRelease.releaseLabel,
        item.contentRelease.status,
        item.contentRelease.createdAt,
        item.contentRelease.activatedAt ?? "",
        item.contentRelease.importJobId,
        item.importJob?.status ?? "",
        item.sourcePackage?.sourcePackageId ?? "",
        item.sourcePackage?.fileName ?? "",
        item.sourcePackage?.mediaType ?? "",
        String(bookletCount),
        String(unitCount),
        String(item.participantSessionCount),
        String(item.openTestRunCount)
      ]
        .map(escapeCsvCell)
        .join(",");
    })
  ].join("\n") + "\n";
};
