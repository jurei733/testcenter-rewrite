import type { ListAdminUsersResponse, ListWorkspacesResponse } from "@testcenter-rewrite-app/contracts";
import type { RecordCollectionItem } from "./record-collection";
import { parseJsonDocument } from "./rewrite-app-shell.readers";
import type { RewriteAppUiStateService } from "./rewrite-app-ui-state.service";

export function workspaceAdminAccessMatrixItems(
  opsState: RewriteAppUiStateService["ops"],
  workspaceState: RewriteAppUiStateService["workspace"],
  workspaceAdminMatrixTenantKey: string,
  workspaceAdminMatrixWorkspaceKey: string,
  currentAdminUserId: string
): RecordCollectionItem[] {
  const adminUsers = parseJsonDocument<ListAdminUsersResponse>(
    opsState.adminUsersView
  );
  const workspaces = parseJsonDocument<ListWorkspacesResponse>(
    workspaceState.workspacesView
  );
  const tenantKey = workspaceAdminMatrixTenantKey;
  const workspaceKey = workspaceAdminMatrixWorkspaceKey;
  if (
    tenantKey !== workspaceState.tenantKey.trim() ||
    workspaceKey !== workspaceState.workspaceKey.trim()
  ) {
    return [];
  }
  const workspace = workspaces?.items.find(
    candidate => candidate.workspaceKey === workspaceKey
  );
  if (!adminUsers || !workspace) {
    return [];
  }

  const userItems: RecordCollectionItem[] = adminUsers.items.map(item => {
    const platformAssignment = item.roleAssignments.find(
      roleAssignment => roleAssignment.role === "platform_admin"
    );
    const tenantAssignment = item.roleAssignments.find(
      roleAssignment =>
        roleAssignment.role === "tenant_admin" &&
        roleAssignment.tenantId === workspace.tenantId
    );
    const workspaceAssignment = item.roleAssignments.find(
      roleAssignment =>
        roleAssignment.role === "workspace_admin" &&
        roleAssignment.workspaceId === workspace.workspaceId
    );
    const inheritedAssignment = platformAssignment ?? tenantAssignment;
    const accessMode = inheritedAssignment
      ? "read_write"
      : workspaceAssignment?.accessMode ?? "none";
    const inheritedLabel = platformAssignment
      ? "platform admin"
      : tenantAssignment
        ? "tenant admin"
        : "";
    const isCurrentUser =
      item.adminUser.adminUserId === currentAdminUserId;
    const actions = inheritedAssignment
      ? []
      : workspaceAssignment
        ? [
            ...(isCurrentUser
              ? []
              : [
                  {
                    label: "Revoke Access",
                    payload: {
                      workspaceAdminAccessCommand: "revoke",
                      adminUserId: item.adminUser.adminUserId,
                      roleAssignmentId: workspaceAssignment.roleAssignmentId
                    }
                  }
                ])
          ]
        : [
            {
              label: "Grant Read Write",
              payload: {
                workspaceAdminAccessCommand: "read_write",
                adminUserId: item.adminUser.adminUserId
              }
            }
          ];
    return {
      headline: item.adminUser.username,
      subline: item.adminUser.displayName,
      badges: [
        item.adminUser.status,
        accessMode === "none" ? "no access" : accessMode,
        ...(inheritedLabel ? [`inherited ${inheritedLabel}`] : []),
        ...(isCurrentUser ? ["current session"] : [])
      ],
      rows: [
        { label: "Admin User ID", value: item.adminUser.adminUserId },
        {
          label: "Effective Access",
          value:
            accessMode === "read_write"
              ? "Read and write (RW)"
              : accessMode === "read_only"
                ? "Read only (RO)"
                : "No workspace access"
        },
        {
          label: "Access Source",
          value: inheritedLabel || (workspaceAssignment ? "workspace role" : "none")
        },
        {
          label: "Role Assignment ID",
          value:
            inheritedAssignment?.roleAssignmentId ??
            workspaceAssignment?.roleAssignmentId ??
            "none"
        }
      ],
      ...(inheritedAssignment
        ? {}
        : {
            actionLabel:
              accessMode === "read_only"
                ? "Set Read Write"
                : accessMode === "read_write"
                  ? "Set Read Only"
                  : "Grant Read Only",
            actionPayload: {
              workspaceAdminAccessCommand:
                accessMode === "read_only" ? "read_write" : "read_only",
              adminUserId: item.adminUser.adminUserId,
              roleAssignmentId: workspaceAssignment?.roleAssignmentId ?? ""
            },
            actions
          })
    };
  });

  return [
    {
      headline: workspace.displayName,
      subline: `${tenantKey} / ${workspaceKey}`,
      badges: [workspace.status, `${userItems.length} account(s)`],
      rows: [
        { label: "Workspace ID", value: workspace.workspaceId },
        { label: "Tenant ID", value: workspace.tenantId },
        {
          label: "Read Write",
          value: String(
            userItems.filter(item => item.badges.includes("read_write")).length
          )
        },
        {
          label: "Read Only",
          value: String(
            userItems.filter(item => item.badges.includes("read_only")).length
          )
        },
        {
          label: "No Access",
          value: String(
            userItems.filter(item => item.badges.includes("no access")).length
          )
        }
      ]
    },
    ...userItems
  ];
}

export function adminWorkspaceAccessMatrixItems(
  opsState: RewriteAppUiStateService["ops"],
  workspaceState: RewriteAppUiStateService["workspace"],
  adminWorkspaceMatrixTenantKey: string,
  adminWorkspaceMatrixUserId: string
): RecordCollectionItem[] {
  const adminUsers = parseJsonDocument<ListAdminUsersResponse>(
    opsState.adminUsersView
  );
  const workspaces = parseJsonDocument<ListWorkspacesResponse>(
    workspaceState.workspacesView
  );
  const tenantKey = adminWorkspaceMatrixTenantKey;
  const adminUserId = adminWorkspaceMatrixUserId;
  if (
    tenantKey !== workspaceState.tenantKey.trim() ||
    adminUserId !== opsState.adminRoleTargetUserId.trim()
  ) {
    return [];
  }
  const adminUser = adminUsers?.items.find(
    item => item.adminUser.adminUserId === adminUserId
  );
  if (!adminUser || !workspaces) {
    return [];
  }

  const workspaceItems: RecordCollectionItem[] = [...workspaces.items]
    .sort((left, right) => left.displayName.localeCompare(right.displayName))
    .map(workspace => {
      const platformAssignment = adminUser.roleAssignments.find(
        roleAssignment => roleAssignment.role === "platform_admin"
      );
      const tenantAssignment = adminUser.roleAssignments.find(
        roleAssignment =>
          roleAssignment.role === "tenant_admin" &&
          roleAssignment.tenantId === workspace.tenantId
      );
      const workspaceAssignment = adminUser.roleAssignments.find(
        roleAssignment =>
          roleAssignment.role === "workspace_admin" &&
          roleAssignment.workspaceId === workspace.workspaceId
      );
      const inheritedAssignment = platformAssignment ?? tenantAssignment;
      const accessMode = inheritedAssignment
        ? "read_write"
        : workspaceAssignment?.accessMode ?? "none";
      const inheritedLabel = platformAssignment
        ? "platform admin"
        : tenantAssignment
          ? "tenant admin"
          : "";
      const actions = inheritedAssignment
        ? []
        : workspaceAssignment
          ? [
              {
                label: "Revoke Access",
                payload: {
                  adminWorkspaceAccessCommand: "revoke",
                  workspaceKey: workspace.workspaceKey,
                  roleAssignmentId: workspaceAssignment.roleAssignmentId
                }
              }
            ]
          : [
              {
                label: "Grant Read Write",
                payload: {
                  adminWorkspaceAccessCommand: "read_write",
                  workspaceKey: workspace.workspaceKey
                }
              }
            ];
      return {
        headline: workspace.displayName,
        subline: workspace.workspaceKey,
        badges: [
          workspace.status,
          accessMode === "none" ? "no access" : accessMode,
          ...(inheritedLabel ? [`inherited ${inheritedLabel}`] : [])
        ],
        rows: [
          { label: "Workspace ID", value: workspace.workspaceId },
          {
            label: "Effective Access",
            value:
              accessMode === "read_write"
                ? "Read and write (RW)"
                : accessMode === "read_only"
                  ? "Read only (RO)"
                  : "No workspace access"
          },
          {
            label: "Access Source",
            value:
              inheritedLabel || (workspaceAssignment ? "workspace role" : "none")
          },
          {
            label: "Role Assignment ID",
            value:
              inheritedAssignment?.roleAssignmentId ??
              workspaceAssignment?.roleAssignmentId ??
              "none"
          }
        ],
        ...(inheritedAssignment
          ? {}
          : {
              actionLabel:
                accessMode === "read_only"
                  ? "Set Read Write"
                  : accessMode === "read_write"
                    ? "Set Read Only"
                    : "Grant Read Only",
              actionPayload: {
                adminWorkspaceAccessCommand:
                  accessMode === "read_only" ? "read_write" : "read_only",
                workspaceKey: workspace.workspaceKey,
                roleAssignmentId: workspaceAssignment?.roleAssignmentId ?? ""
              },
              actions
            })
      } satisfies RecordCollectionItem;
    });

  return [
    {
      headline: adminUser.adminUser.username,
      subline: adminUser.adminUser.displayName,
      badges: [adminUser.adminUser.status, `${workspaceItems.length} workspace(s)`],
      rows: [
        { label: "Admin User ID", value: adminUser.adminUser.adminUserId },
        { label: "Tenant Key", value: tenantKey },
        {
          label: "Read Write",
          value: String(
            workspaceItems.filter(item => item.badges.includes("read_write")).length
          )
        },
        {
          label: "Read Only",
          value: String(
            workspaceItems.filter(item => item.badges.includes("read_only")).length
          )
        },
        {
          label: "No Access",
          value: String(
            workspaceItems.filter(item => item.badges.includes("no access")).length
          )
        }
      ]
    },
    ...workspaceItems
  ];
}
