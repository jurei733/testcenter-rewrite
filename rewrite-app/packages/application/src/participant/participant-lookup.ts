import type { ParticipantRosterEntry, Tenant, Workspace } from "@testcenter-rewrite-app/domain";
import { FirstSliceError } from "../first-slice-error.js";
import type { FirstSliceRepository } from "../ports/repository-contracts.js";

export const resolveUniqueWorkspaceByWorkspaceKey = async (
  repository: Pick<FirstSliceRepository, "listTenants" | "listWorkspacesByTenantId">,
  workspaceKey: string
): Promise<Workspace | null> => {
  const tenants = await repository.listTenants();
  const workspaces = (
    await Promise.all(
      tenants.map(tenant => repository.listWorkspacesByTenantId(tenant.tenantId))
    )
  )
    .flat()
    .filter(workspace => workspace.workspaceKey === workspaceKey);

  if (workspaces.length > 1) {
    throw new FirstSliceError(
      409,
      "participant_workspace_ambiguous",
      `Workspace key '${workspaceKey}' exists in multiple tenants. Provide tenantKey when signing in as a participant.`,
      {
        workspaceKey,
        matchingWorkspaceCount: workspaces.length
      }
    );
  }

  return workspaces[0] ?? null;
};

export const resolveUniqueWorkspaceByParticipantLoginKey = async (
  repository: Pick<FirstSliceRepository,
    | "getTenantByKey"
    | "listParticipantRosterEntriesByWorkspace"
    | "listTenants"
    | "listWorkspacesByTenantId"
  >,
  loginKey: string,
  tenantKey: string | null
): Promise<Workspace> => {
  const tenants = tenantKey
    ? [await repository.getTenantByKey(tenantKey)].filter(
        (tenant): tenant is Tenant => tenant !== null
      )
    : await repository.listTenants();
  const workspaces = (
    await Promise.all(
      tenants.map(tenant => repository.listWorkspacesByTenantId(tenant.tenantId))
    )
  ).flat();
  const matchingWorkspaces: Workspace[] = [];
  for (const workspace of workspaces) {
    const matches = (
      await repository.listParticipantRosterEntriesByWorkspace(
        workspace.tenantId,
        workspace.workspaceId,
        loginKey
      )
    ).some(entry => entry.loginKey === loginKey);
    if (matches) {
      matchingWorkspaces.push(workspace);
    }
  }

  if (matchingWorkspaces.length !== 1) {
    throw new FirstSliceError(
      matchingWorkspaces.length === 0 ? 401 : 409,
      matchingWorkspaces.length === 0
        ? "participant_login_invalid"
        : "participant_login_ambiguous",
      matchingWorkspaces.length === 0
        ? "Participant login is invalid."
        : `Participant login '${loginKey}' exists in multiple workspaces. Use the complete participant entry link.`,
      matchingWorkspaces.length === 0
        ? undefined
        : {
            matchingWorkspaceCount: matchingWorkspaces.length
          }
    );
  }

  return matchingWorkspaces[0]!;
};

export const findParticipantRosterEntryByLoginKey = async (
  repository: Pick<FirstSliceRepository, "listParticipantRosterEntriesByWorkspace">,
  tenantId: string,
  workspaceId: string,
  loginKey: string
): Promise<ParticipantRosterEntry | null> => {
  const entries = await repository.listParticipantRosterEntriesByWorkspace(
    tenantId,
    workspaceId,
    loginKey
  );
  return entries.find(entry => entry.loginKey === loginKey) ?? null;
};
