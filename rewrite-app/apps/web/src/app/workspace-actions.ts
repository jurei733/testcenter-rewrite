import type { GetWorkspaceOverviewResponse } from "@testcenter-rewrite-app/contracts";
import { parseJsonDocument } from "./rewrite-app-shell.readers";
import type { RecordCollectionItem } from "./record-collection";
import type { RewriteAppUiStateService } from "./rewrite-app-ui-state.service";
import { formatStudyDate as formatDateTime } from "./study-date";

export function workspaceActionItems(workspace: RewriteAppUiStateService["workspace"]): RecordCollectionItem[] {
  const payload = parseJsonDocument<GetWorkspaceOverviewResponse>(
    workspace.workspaceOverviewView
  );
  const detail = payload?.workspaceOverview;
  const items: RecordCollectionItem[] = [];
  const tenantKey = workspace.tenantKey.trim();
  const workspaceKey = workspace.workspaceKey.trim();

  if (!detail) {
    items.push({
      headline: "Bootstrap workspace scope",
      subline: workspaceKey || "workspace key missing",
      badges: ["setup", tenantKey ? "tenant ready" : "tenant missing"],
      rows: [
        {
          label: "Tenant",
          value: tenantKey || "enter a tenant key first"
        },
        {
          label: "Workspace",
          value: workspaceKey || "enter a workspace key first"
        },
        {
          label: "Expected Result",
          value: "Create or reuse the tenant and workspace, then load the overview"
        }
      ],
      actionLabel: "Apply Suggestion",
      actionPayload: { workspaceCommand: "bootstrapWorkspace" }
    });
    return items;
  }

  if (detail.sourcePackageCount === 0) {
    items.push({
      headline: "Start content intake",
      subline: "No packages have been imported yet",
      badges: ["content", "empty"],
      rows: [
        {
          label: "Active Release",
          value: detail.activeContentReleaseId ?? "none"
        },
        {
          label: "Expected Result",
          value: "Open Content with the current scope and load its read models"
        }
      ],
      actionLabel: "Apply Suggestion",
      actionPayload: { workspaceCommand: "openContent" }
    });
  } else if (!detail.activeContentReleaseId) {
    items.push({
      headline: "Finish release activation",
      subline: `${detail.sourcePackageCount} package(s), ${detail.contentReleaseCount} release(s)`,
      badges: ["content", "activation"],
      rows: [
        {
          label: "Imports",
          value: String(detail.importJobCount)
        },
        {
          label: "Expected Result",
          value: "Open Content to check readiness or activate a staged release"
        }
      ],
      actionLabel: "Apply Suggestion",
      actionPayload: { workspaceCommand: "openContent" }
    });
  }

  if (detail.activeContentReleaseId && detail.participantSessionCount === 0) {
    items.push({
      headline: "Start participant runtime",
      subline: detail.activeContentReleaseId,
      badges: ["runtime", "no sessions"],
      rows: [
        {
          label: "Participant Sessions",
          value: "0"
        },
        {
          label: "Expected Result",
          value: "Open Runtime so a participant can sign in against the active release"
        }
      ],
      actionLabel: "Apply Suggestion",
      actionPayload: { workspaceCommand: "openRuntime" }
    });
  }

  if (detail.openTestRunCount > 0) {
    items.push({
      headline: "Review open runtime blockers",
      subline: `${detail.openTestRunCount} open run(s)`,
      badges: ["runtime", "activation guard"],
      rows: [
        {
          label: "Active Release",
          value: detail.activeContentReleaseId ?? "none"
        },
        {
          label: "Expected Result",
          value: "Open Runtime and refresh monitor state for active runs"
        }
      ],
      actionLabel: "Apply Suggestion",
      actionPayload: { workspaceCommand: "openRuntime" }
    });
  }

  items.push({
    headline: "Refresh workspace overview",
    subline: `${detail.sourcePackageCount} package(s), ${detail.participantSessionCount} participant session(s)`,
    badges: ["read model"],
    rows: [
      {
        label: "Latest Import",
        value: detail.latestImportJobAt
          ? formatDateTime(detail.latestImportJobAt)
          : "none"
      },
      {
        label: "Expected Result",
        value: "Reload release, import, participant, and open-run counters"
      }
    ],
    actionLabel: "Apply Suggestion",
    actionPayload: { workspaceCommand: "refreshWorkspaceOverview" }
  });

  return items;
}
