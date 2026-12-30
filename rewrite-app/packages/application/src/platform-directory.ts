import type { Tenant, WorkspaceDirectoryItem } from "@testcenter-rewrite-app/domain";
import { escapeCsvCell } from "./csv-escape.js";
import { FirstSliceError } from "./first-slice-error.js";

export const normalizeWorkspaceDisplayName = (value: unknown): string => {
  if (typeof value !== "string") {
    throw new FirstSliceError(
      400,
      "workspace_display_name_invalid",
      "Workspace display name must be a string between 3 and 200 characters."
    );
  }

  const displayName = value.trim();
  const characterCount = Array.from(displayName).length;
  if (
    characterCount < 3 ||
    characterCount > 200 ||
    /[\u0000-\u001F\u007F]/u.test(displayName)
  ) {
    throw new FirstSliceError(
      400,
      "workspace_display_name_invalid",
      "Workspace display name must be between 3 and 200 characters and cannot contain control characters."
    );
  }

  return displayName;
};

export const formatTenantsCsv = (items: Tenant[]): string => {
  const header = ["tenantKey", "displayName", "status", "tenantId", "createdAt"];

  return [
    header.join(","),
    ...items.map(tenant =>
      [
        tenant.tenantKey,
        tenant.displayName,
        tenant.status,
        tenant.tenantId,
        tenant.createdAt
      ]
        .map(escapeCsvCell)
        .join(",")
    )
  ].join("\n") + "\n";
};

export const formatWorkspacesCsv = (input: {
  tenantKey: string;
  items: WorkspaceDirectoryItem[];
}): string => {
  const header = [
    "tenantKey",
    "workspaceKey",
    "displayName",
    "status",
    "workspaceId",
    "createdAt",
    "latestFileModificationAt"
  ];

  return [
    header.join(","),
    ...input.items.map(workspace =>
      [
        input.tenantKey,
        workspace.workspaceKey,
        workspace.displayName,
        workspace.status,
        workspace.workspaceId,
        workspace.createdAt,
        workspace.latestFileModificationAt ?? ""
      ]
        .map(escapeCsvCell)
        .join(",")
    )
  ].join("\n") + "\n";
};
